/**
 * harness-receipt-keypair.mjs — la chiave Ed25519 che firma le ricevute del
 * kernel (`talosHarness.mjs`, `creaRicevutaOperazione`/`firma`).
 *
 * ⭐⭐⭐ 29/8, FASE D — il pezzo dichiarato aperto fin dal primo incremento
 * della firma: "decidere dove vivono le chiavi e chi verifica: una
 * decisione separata, non presa qui". Presa qui, ora.
 *
 * ⛔ Stesso disegno di `control-plane/scripts/browser-action-keypair.mjs`
 * (AVM, letto prima di scrivere questo file — REGOLA ZERO, cercato nel
 * proprio codebase prima di inventare un pattern nuovo): provisioning
 * persistito su un file `.env`, PEM codificato in base64, tre variabili
 * (privata/pubblica/id). NON lo stesso algoritmo — quello è EC P-256 per
 * un token JWT con scadenza; questo è Ed25519 per una ricevuta d'audit
 * permanente, lo stesso RFC 8032 già usato da `generaChiaviFirmaRicevute()`
 * nel kernel — e NON lo stesso file: due concetti diversi (una capability
 * che autorizza un'azione PRIMA che avvenga, contro una ricevuta che
 * attesta un'azione GIÀ avvenuta) restano due file, come `TalosDisco`/
 * `discoNode.ts`/`discoCapacitor.ts` restano tre file per lo stesso
 * concetto su runtime diversi — non una libreria condivisa forzata.
 *
 * ⛔ Perché una chiave PERSISTITA e non una generata a ogni avvio (come fa
 * `control-plane/scripts/dev-stack.mjs` per il suo token JWT effimero):
 * una ricevuta d'audit deve restare verificabile MOLTO dopo che il
 * processo che l'ha firmata è morto — un riavvio del server non deve
 * invalidare ogni firma emessa prima. Il token JWT del dev-stack vive
 * solo per la durata di una sessione locale fra due processi che
 * ripartono insieme; questa chiave no.
 */
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, linkSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { chmod, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import path from 'node:path';
import { radiceDiSistema } from './taskkill-di-sistema.mjs';
import { fileURLToPath } from 'node:url';

const PRIVATE_KEY_ENV = 'TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64';
const PUBLIC_KEY_ENV = 'TALOS_HARNESS_RECEIPT_PUBLIC_KEY_B64';
const KEY_ID_ENV = 'TALOS_HARNESS_RECEIPT_KEY_ID';
const RECEIPT_KEY_ENV_NAMES = [PRIVATE_KEY_ENV, PUBLIC_KEY_ENV, KEY_ID_ENV];
const KEY_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

export function generateHarnessReceiptKeypair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });
  const keypair = {
    keyId: `talos-harness-receipt-${randomUUID()}`,
    privateKeyBase64: Buffer.from(privateKey, 'utf8').toString('base64'),
    publicKeyBase64: Buffer.from(publicKey, 'utf8').toString('base64'),
  };

  assertValidHarnessReceiptKeypair(keypair);

  return keypair;
}

/* B5 giro 3 (16/12/2026): icacls per percorso pieno e con il solo SystemRoot, come `llama-router-supervisor.mjs` `icaclsDiSistema`. */
const icaclsDiSistema = (args) => execFileSync(path.win32.join(radiceDiSistema(process.env.SystemRoot), 'System32', 'icacls.exe'), args,
  { stdio: 'ignore', windowsHide: true, timeout: 5_000, env: { SystemRoot: radiceDiSistema(process.env.SystemRoot) } });

/**
 * B5 giro 3 (verifica-b5r2, difetto «0600 su Windows non protegge nulla»): il file delle chiavi vale solo per l'utente corrente.
 * Stesso stampo di `llama-router-supervisor.mjs` `scriviChiaveProtetta` (Atomic `config/windows-acl.ts:53-84`): `/inheritance:r
 * /grant:r <utente>:F`, una lettura di prova, `/reset` se ci ha chiusi fuori. Si chiama sul temporaneo VUOTO, prima della chiave.
 * Fuori da Windows vale il modo 0600. Al meglio: senza icacls il file tiene l'ACL della cartella. @returns {boolean} true se è solo nostro.
 */
export function proteggiSoloUtente(percorso, { piattaforma = process.platform, utente = () => userInfo().username,
  eseguiIcacls = icaclsDiSistema, leggi = readFileSync } = {}) {
  if (piattaforma !== 'win32') return true;
  let nome = '';
  try { nome = utente(); } catch { /* nessun database degli utenti */ }
  if (!nome) return false;
  let protetto = false;
  try { eseguiIcacls([percorso, '/inheritance:r', '/grant:r', `${nome}:F`]); protetto = true; } catch { /* resta l'ACL della cartella */ }
  try { leggi(percorso); } catch { protetto = false; try { eseguiIcacls([percorso, '/reset']); } catch { /* la scrittura dopo lo dirà */ } }
  return protetto;
}

export async function ensureHarnessReceiptKeypairEnvFile(envFile, { proteggi = proteggiSoloUtente } = {}) {
  const absolutePath = path.resolve(envFile);
  const contents = await readFile(absolutePath, 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return '';
    throw error;
  });
  const plan = planHarnessReceiptKeypairEnv(contents);
  if (!plan.updated) {
    await chmod(absolutePath, 0o600).catch((error) => {
      if (process.platform !== 'win32') throw error;
    });

    return { created: false, keypair: plan.keypair };
  }

  const temporaryPath = `${absolutePath}.tmp-${process.pid}-${randomUUID()}`;

  try {
    await writeFile(temporaryPath, '', { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    // B5 giro 3: l'ACL dell'utente prima che la chiave tocchi il disco; il rename la porta con sé. Giro 4 (I5): se manca, lo si dice.
    if (!proteggi(temporaryPath)) process.emitWarning('The receipt key file could not be restricted to the current user (icacls failed); it keeps the folder permissions.', { code: 'TALOS_CHIAVI_NON_PROTETTE' });
    await writeFile(temporaryPath, plan.updated, { encoding: 'utf8' });
    await rename(temporaryPath, absolutePath);
    await chmod(absolutePath, 0o600).catch((error) => {
      if (process.platform !== 'win32') throw error;
    });
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => {});
    throw error;
  }

  return { created: true, keypair: plan.keypair };
}

/*
 * TALOS Cyber B5 giro 2 (16/12/2026): la coppia per il server, che la prepara da solo alla prima domanda della Console Kali
 * (`kali-del-server.mjs`). Stesso file `.env`, stesse tre variabili, stessa validazione: nessun formato nuovo.
 * Giro 3 (verifica-b5r2, difetti A, B, C), file DEDICATO del server, quindi più severo di quello del lanciatore:
 *   - un file che c'è ma è vuoto, a byte nulli, parziale o non valido NON si riscrive mai: errore `KALI_CHIAVI_ROTTE` col motivo
 *     (`chiavi-vuote`, `chiavi-parziali`, `chiavi-non-valide`). Una chiave nuova sopra farebbe sembrare manomesso il registro già scritto
 *     (un crash su questo PC ha già azzerato file a byte nulli);
 *   - la creazione è esclusiva: temporaneo pieno (wx, ACL dell'utente da vuoto), poi `link` verso il nome finale, che fallisce con EEXIST
 *     se un altro avvio è arrivato prima; in quel caso, e sempre alla fine, si RILEGGE il file: tutti usano la coppia che c'è sul disco.
 *     Dove il link fisico non c'è, il nome finale si crea con `wx` (stesso «solo se manca»); se poi l'ACL dell'utente
 *     non si mette, quel file si toglie e vale `chiavi-non-protette` (giro 5).
 */
export const TETTO_FILE_CHIAVI = 64 * 1024;
const LINK_NON_SUPPORTATO = new Set(['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EOPNOTSUPP', 'EINVAL']);

function chiaviRotte(motivo, messaggio) {
  return Object.assign(new Error(messaggio), { code: 'KALI_CHIAVI_ROTTE', reason: motivo });
}

/** La coppia dal testo di un file che ESISTE già: valida, o un errore `KALI_CHIAVI_ROTTE` col motivo. Mai una coppia nuova. */
export function coppiaDalFileEsistente(contents) {
  if (contents.replace(/[\s\0]/gu, '') === '') throw chiaviRotte('chiavi-vuote', 'The Kali log key file is empty.');
  let parsed;
  try { parsed = parseEnv(contents); } catch { throw chiaviRotte('chiavi-non-valide', 'The Kali log key file has duplicate entries.'); }
  const configured = {
    keyId: parsed.get(KEY_ID_ENV)?.trim() ?? '',
    privateKeyBase64: parsed.get(PRIVATE_KEY_ENV)?.trim() ?? '',
    publicKeyBase64: parsed.get(PUBLIC_KEY_ENV)?.trim() ?? '',
  };
  const presentCount = Object.values(configured).filter((value) => value !== '').length;
  if (presentCount === 0) throw chiaviRotte('chiavi-non-valide', 'The Kali log key file has no key.');
  if (presentCount < 3) throw chiaviRotte('chiavi-parziali', 'The Kali log key file is partial.');
  try { assertValidHarnessReceiptKeypair(configured); } catch { throw chiaviRotte('chiavi-non-valide', 'The Kali log key file is not a valid pair.'); }
  return configured;
}

function leggiFileChiavi(absolutePath) {
  let s;
  try { s = lstatSync(absolutePath); } catch (error) { if (error?.code === 'ENOENT') return null; throw error; }
  if (!s.isFile() || s.isSymbolicLink()) throw chiaviRotte('chiavi-non-valide', 'The Kali log key file is not a regular file.');
  if (s.size > TETTO_FILE_CHIAVI) throw chiaviRotte('chiavi-non-valide', 'The Kali log key file is too large.');
  return readFileSync(absolutePath, 'utf8');
}

export function chiaviRicevuteDelServerSync(envFile, { proteggi = proteggiSoloUtente, collega = linkSync } = {}) {
  const absolutePath = path.resolve(envFile);
  const esistente = leggiFileChiavi(absolutePath);
  if (esistente !== null) return { created: false, keypair: coppiaDalFileEsistente(esistente) };
  const keypair = generateHarnessReceiptKeypair();
  const testo = setEnvValues('', new Map([
    [PRIVATE_KEY_ENV, keypair.privateKeyBase64],
    [PUBLIC_KEY_ENV, keypair.publicKeyBase64],
    [KEY_ID_ENV, keypair.keyId],
  ]));
  const temporaryPath = `${absolutePath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    writeFileSync(temporaryPath, '', { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    /* Giro 4 (verifica-b5r3, I5): senza l'ACL dell'utente le chiavi non nascono; il motivo arriva al 503, la chiave no. */
    if (!proteggi(temporaryPath)) throw chiaviRotte('chiavi-non-protette', 'The Kali log key file could not be restricted to the current user.');
    writeFileSync(temporaryPath, testo, { encoding: 'utf8' });
    try { collega(temporaryPath, absolutePath); } catch (error) {
      if (error?.code === 'EEXIST') { /* un altro avvio è arrivato prima: si rilegge sotto */ }
      else if (LINK_NON_SUPPORTATO.has(error?.code)) {
        let creato = false;
        try { writeFileSync(absolutePath, testo, { encoding: 'utf8', flag: 'wx', mode: 0o600 }); creato = true; }
        catch (secondo) { if (secondo?.code !== 'EEXIST') throw secondo; }
        /* Giro 5 (B5R4, I5 nel ripiego senza link): se l'ACL non si mette sul file finale, lo togliamo noi e niente chiavi. */
        if (creato && !proteggi(absolutePath)) {
          rmSync(absolutePath, { force: true });
          throw chiaviRotte('chiavi-non-protette', 'The Kali log key file could not be restricted to the current user.');
        }
      } else throw error;
    }
  } finally {
    rmSync(temporaryPath, { force: true });
  }
  try { chmodSync(absolutePath, 0o600); } catch (error) { if (process.platform !== 'win32') throw error; }
  const suDisco = coppiaDalFileEsistente(leggiFileChiavi(absolutePath) ?? '');
  return { created: suDisco.keyId === keypair.keyId, keypair: suDisco };
}

/** The shared decision: the valid pair already in `contents` (`updated: null`), or a new pair and the new file text. */
function planHarnessReceiptKeypairEnv(contents) {
  const parsed = parseEnv(contents);
  const configured = {
    keyId: parsed.get(KEY_ID_ENV)?.trim() ?? '',
    privateKeyBase64: parsed.get(PRIVATE_KEY_ENV)?.trim() ?? '',
    publicKeyBase64: parsed.get(PUBLIC_KEY_ENV)?.trim() ?? '',
  };
  const presentCount = Object.values(configured).filter((value) => value !== '').length;

  if (presentCount > 0 && presentCount < 3) {
    throw new Error('Refusing partial TALOS harness receipt keypair configuration.');
  }
  if (presentCount === 3) {
    assertValidHarnessReceiptKeypair(configured);
    return { keypair: configured, updated: null };
  }

  const keypair = generateHarnessReceiptKeypair();
  const updated = setEnvValues(contents, new Map([
    [PRIVATE_KEY_ENV, keypair.privateKeyBase64],
    [PUBLIC_KEY_ENV, keypair.publicKeyBase64],
    [KEY_ID_ENV, keypair.keyId],
  ]));
  return { keypair, updated };
}

function assertValidHarnessReceiptKeypair(keypair) {
  if (!KEY_ID_PATTERN.test(keypair.keyId)) throw configurationError();

  const privatePem = decodeCanonicalBase64(keypair.privateKeyBase64);
  const publicPem = decodeCanonicalBase64(keypair.publicKeyBase64);
  if (!privatePem.startsWith('-----BEGIN PRIVATE KEY-----\n')
    || !privatePem.trimEnd().endsWith('-----END PRIVATE KEY-----')
    || !publicPem.startsWith('-----BEGIN PUBLIC KEY-----\n')
    || !publicPem.trimEnd().endsWith('-----END PUBLIC KEY-----')) {
    throw configurationError();
  }

  try {
    const privateKey = createPrivateKey(privatePem);
    const publicKey = createPublicKey(publicPem);
    if (privateKey.asymmetricKeyType !== 'ed25519' || publicKey.asymmetricKeyType !== 'ed25519') {
      throw configurationError();
    }

    const expectedPublic = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
    const suppliedPublic = publicKey.export({ format: 'der', type: 'spki' });
    if (expectedPublic.length !== suppliedPublic.length
      || !timingSafeEqual(expectedPublic, suppliedPublic)) {
      throw configurationError();
    }
  } catch {
    throw configurationError();
  }
}

function decodeCanonicalBase64(value) {
  if (typeof value !== 'string'
    || value === ''
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value)) {
    throw configurationError();
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.toString('base64') !== value) throw configurationError();

  return decoded.toString('utf8');
}

function parseEnv(contents) {
  const values = new Map();
  const occurrences = new Map();
  for (const line of contents.split(/\r?\n/u)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/u.exec(line);
    if (!match) continue;
    const [, name, value] = match;
    occurrences.set(name, (occurrences.get(name) ?? 0) + 1);
    values.set(name, value);
  }
  for (const name of RECEIPT_KEY_ENV_NAMES) {
    if ((occurrences.get(name) ?? 0) > 1) {
      throw new Error(`Refusing duplicate ${name} entries in the environment file.`);
    }
  }

  return values;
}

function setEnvValues(contents, values) {
  const eol = contents.includes('\r\n') ? '\r\n' : '\n';
  const lines = contents === '' ? [] : contents.split(/\r?\n/u);
  if (lines.at(-1) === '') lines.pop();

  for (const [name, value] of values) {
    const index = lines.findIndex((line) => line.startsWith(`${name}=`));
    const replacement = `${name}=${value}`;
    if (index >= 0) lines[index] = replacement;
    else lines.push(replacement);
  }

  return `${lines.join(eol)}${eol}`;
}

function configurationError() {
  return new Error('TALOS harness receipt keypair must be a matching Ed25519 PKCS8/SPKI pair with a valid key id.');
}

async function runCli() {
  const [, , flag, target, ...rest] = process.argv;
  if (flag !== '--env-file' || typeof target !== 'string' || target.trim() === '' || rest.length > 0) {
    throw new Error('Usage: node src/harness-receipt-keypair.mjs --env-file <path>');
  }

  const result = await ensureHarnessReceiptKeypairEnvFile(target);
  process.stdout.write(`Harness receipt keypair is ready (${result.created ? 'created' : 'existing'}).\n`);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Harness receipt keypair provisioning failed.'}\n`);
    process.exitCode = 1;
  });
}
