/*
 * ⛔⛔ TALOS Cyber, fase B4 (owner 15/12/2026, giudice/ricerche/PIANO-CYBER-B-KALI.md «B4» e DECISIONE-OWNER-2026-12-15-TALOS-CYBER.md)
 *   — il REGISTRO della Console Kali: ogni riga scritta dalla persona e ogni comando del modello diventa una voce JSONL
 *   `{chi, comando, bersaglio, esito, hashUscita, ora}` firmata Ed25519 con la chiave delle ricevute (`generaChiaviFirmaRicevute`,
 *   kernel/talosHarness.mjs) e legata alla precedente: ogni voce porta `prev`, l'hash sha256 della voce prima (la prima porta 64 zeri).
 *   · Manomettere una voce rompe la sua firma; togliere una voce in mezzo rompe `prev` della successiva; scambiarne due rompe `n`.
 *   · `verificaRegistroKali` è PURA: testo e chiave pubblica, niente rete, niente disco.
 * ⛔ Cura B4R2 (verifica 16/12): una catena da sola non vede una coda tagliata, un file svuotato o cancellato. Ora c'è l'ANCORA:
 *   un file a parte (`<registro>.ancora.json`), firmato con la stessa chiave, con il numero dell'ultima voce, il suo hash e i byte
 *   del registro. È lei la fonte di `n` e `prev`; a ogni scrittura si confronta col file (byte) e si riscrive dopo l'append con fsync.
 *   Due scrittori: un lucchetto `<registro>.lock` creato in esclusiva, con scadenza (10 s) e attesa al massimo 2 s, poi
 *   KALI_REGISTRO_OCCUPATO: la console non resta mai bloccata.
 * ⛔ Cura B4R3 (verifica 5, 16/12): un registro perso è un ERRORE, mai un registro nuovo a 0 voci in silenzio.
 *   · L'ancora (schema v2) porta l'id firmato del registro e lo sha256 del file intero: un registro di un altro (stessa chiave)
 *     copiato sopra non passa, e una voce cambiata a parità di byte si vede alla scrittura dopo (la scrittura si ferma).
 *   · Il CONTATORE: un terzo file firmato FUORI dalla cartella del registro (nel profilo dell'app) con l'id e il numero dell'ultima
 *     voce. Ancora vecchia + registro tagliato a lei, o registro e ancora cancellati: il contatore li smentisce ⇒ KALI_REGISTRO_PERSO.
 *     Si ricomincia solo col gesto della persona (`ricomincia: true`) e con una voce firmata «registro ricominciato».
 *   · Lucchetto: `pid token`; uno con la data nel futuro si ignora e si segnala (`avvisi`); uno scaduto si toglie solo se il suo
 *     processo è morto (o oltre 30 s); prima di OGNI voce lo scrittore controlla di averlo ancora.
 * ⛔ Cura B4R4 (verifica 7, 16/12): il contatore cancellato non spegne più il controllo.
 *   · Con l'ancora presente il contatore è OBBLIGATORIO: contatore assente ⇒ KALI_REGISTRO_PERSO (verifica: «contatore-assente»).
 *     Prima un contatore cancellato + un'ancora vecchia + la coda tagliata passavano (G1, G12). Il gesto della persona
 *     (`ricomincia: true`) rifà il contatore e lascia la voce firmata «registro ricominciato (contatore perso, N voci)».
 *   · Il contatore (schema v2) porta anche l'impronta dell'ultima voce: stesso numero e impronta diversa ⇒ «contatore-diverso».
 *   · Alla nascita si scrive PRIMA il contatore (0 voci), poi l'ancora: un arresto in mezzo lascia un contatore a 0 voci senza
 *     ancora, che si riapre (non c'è niente da perdere); mai un'ancora senza contatore.
 *   · Il TESTIMONE IN MEMORIA: per ogni registro il processo ricorda id, voci e impronta più alti visti; un ritorno indietro dei
 *     tre file insieme (copia vecchia di registro, ancora e contatore, G2) mentre TALOS gira ⇒ KALI_REGISTRO_PERSO.
 *   · LIMITE RESIDUO (esatto): chi, a TALOS spento, rimette insieme una copia vecchia e coerente dei TRE file (registro, ancora,
 *     contatore nel profilo) non si vede: al riavvio il testimone in memoria è vuoto e tutto ciò che resta sul disco è coerente.
 *     Chiuderlo serve un contatore che non torna indietro fuori dal disco (TPM, servizio remoto): non c'è in questa fase.
 */
import { KeyObject, createHash, createPrivateKey, randomBytes, createPublicKey, sign as firmaCrypto, verify as verificaCrypto } from 'node:crypto';
import { closeSync, existsSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { serializzaCanonica } from './ambito-firmato.mjs';
import { oscuraFormeDiSegreto } from '../forme-di-segreto.mjs';

export const SCHEMA_REGISTRO_KALI = 'talos.registro-kali.v1';
export const SCHEMA_ANCORA_KALI = 'talos.registro-kali.ancora.v2';
export const SCHEMA_CONTATORE_KALI = 'talos.registro-kali.contatore.v2';
export const HASH_INIZIALE = '0'.repeat(64);
export const CHI_AMMESSI = Object.freeze(['persona', 'modello']);
export const SCADENZA_LUCCHETTO_KALI_MS = 10_000;
export const ATTESA_LUCCHETTO_KALI_MS = 2_000;
/** Oltre questa età un lucchetto si toglie anche se il pid sembra vivo (pid riusato); nel futuro oltre la tolleranza: ignorato. */
export const LUCCHETTO_MASSIMO_MS = 30_000;
const FUTURO_TOLLERATO_MS = 2_000;
const CAMPI = Object.freeze(['schema', 'n', 'chi', 'via', 'comando', 'bersaglio', 'esito', 'hashUscita', 'ora', 'prev', 'keyId', 'signature']);
const CAMPI_ANCORA = Object.freeze(['schema', 'registro', 'voci', 'ultimoHash', 'byte', 'hashFile', 'keyId', 'signature']);
const CAMPI_CONTATORE = Object.freeze(['schema', 'registro', 'voci', 'ultimoHash', 'keyId', 'signature']);
const HEX64 = /^[0-9a-f]{64}$/u;
const ID_REGISTRO = /^[0-9a-f]{32}$/u;
export const ID_REGISTRO_PROVA = '0'.repeat(32);

const sha256 = (testo) => createHash('sha256').update(testo, 'utf8').digest('hex');
const errore = (code, messaggio) => Object.assign(new Error(messaggio), { code });

/** L'hash di una voce intera (firma compresa): è il `prev` della voce dopo. */
export function hashVoce(voce) {
  return sha256(serializzaCanonica(voce));
}

/** L'hash dell'uscita che si mette nella voce (mai l'uscita stessa: può contenere segreti del bersaglio). */
export function hashUscita(uscita) {
  return createHash('sha256').update(Buffer.isBuffer(uscita) ? uscita : Buffer.from(String(uscita ?? ''), 'utf8')).digest('hex');
}

function controllaDati({ chi, via = 'pc', comando, bersaglio = null, esito, hashUscita: h = null, ora }) {
  if (!CHI_AMMESSI.includes(chi)) throw new Error(`registro Kali: «chi» deve essere persona o modello, non ${chi}`);
  if (via !== 'pc' && via !== 'telefono') throw new Error(`registro Kali: «via» deve essere pc o telefono, non ${via}`);
  if (typeof comando !== 'string') throw new Error('registro Kali: il comando deve essere una stringa');
  if (bersaglio !== null && typeof bersaglio !== 'string') throw new Error('registro Kali: il bersaglio è una stringa o null');
  if (typeof esito !== 'string' || !esito) throw new Error('registro Kali: serve un esito');
  if (h !== null && !HEX64.test(h)) throw new Error('registro Kali: hashUscita è sha256 esadecimale o null');
  if (typeof ora !== 'string' || Number.isNaN(Date.parse(ora))) throw new Error('registro Kali: ora ISO');
  return { chi, via, comando, bersaglio, esito, hashUscita: h, ora };
}

/*
 * Giro 4 della Console Kali (verifica avversaria R2, 16/12/2026): il comando si oscura PRIMA della firma, con la regola di TALOS
 *   (`oscuraFormeDiSegreto`, forme-di-segreto.mjs). Perche prima: una voce firmata non si puo cambiare dopo senza rompere la catena, e il
 *   file firmato e proprio quello che si esporta e si porta altrove; una password non serve a provare chi ha fatto cosa. Un argv JSON
 *   (kali_run) resta un argv JSON: ogni pezzo si oscura col contesto dei pezzi prima (`-p` poi la password), i pezzi con spazi fra
 *   virgolette, cosi la regola li legge come una parola sola. Una riga scritta dalla persona (il terminale) si oscura come testo.
 */
const citaPezzo = (a) => (/[\s"'\\`^;&|$]/u.test(a) ? `'${a.replace(/'/gu, `'"'"'`)}'` : a);
function oscuraArgvKali(argv) {
  if (oscuraFormeDiSegreto(argv.map(citaPezzo).join(' ')) === argv.map(citaPezzo).join(' ')) return argv;
  return argv.map((a, i) => {
    const prima = argv.slice(0, i).map(citaPezzo).join(' ');
    const testa = i === 0 ? '' : `${prima} `;
    const tutto = oscuraFormeDiSegreto(`${testa}${citaPezzo(a)}`);
    const testaOscurata = i === 0 ? '' : `${oscuraFormeDiSegreto(prima)} `;
    let pezzo = tutto.startsWith(testaOscurata) ? tutto.slice(testaOscurata.length) : oscuraFormeDiSegreto(citaPezzo(a));
    if (pezzo === citaPezzo(a)) return a;
    if (citaPezzo(a) !== a && /^'.*'$/su.test(pezzo)) pezzo = pezzo.slice(1, -1);
    return pezzo;
  });
}
/** Il comando com'e scritto nel registro: senza password (vedi sopra). */
export function oscuraComandoKali(comando) {
  if (typeof comando !== 'string' || comando === '') return comando;
  try {
    const a = JSON.parse(comando);
    if (Array.isArray(a) && a.every((x) => typeof x === 'string')) return JSON.stringify(oscuraArgvKali(a));
  } catch { /* testo semplice */ }
  return oscuraFormeDiSegreto(comando);
}

/** Una voce firmata, legata a `prev`. Pura: la chiave arriva da fuori. */
export function creaVoceRegistroKali(dati, { n, prev, chiavePrivata, keyId }) {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('registro Kali: n parte da 1');
  if (!HEX64.test(prev)) throw new Error('registro Kali: prev è sha256 esadecimale');
  if (typeof keyId !== 'string' || !keyId) throw new Error('registro Kali: serve keyId');
  const pulita = controllaDati(dati);
  const senzaFirma = { schema: SCHEMA_REGISTRO_KALI, n, ...pulita, comando: oscuraComandoKali(pulita.comando), prev, keyId };
  const signature = firmaCrypto(null, Buffer.from(serializzaCanonica(senzaFirma), 'utf8'), createPrivateKey(chiavePrivata)).toString('base64');
  return { ...senzaFirma, signature };
}

/** L'ancora firmata: id del registro, l'ultima voce (numero e hash), i byte e lo sha256 del file, salvati a parte. */
export function creaAncoraKali({ voci, ultimoHash, byte, registro = ID_REGISTRO_PROVA, hashFile = HASH_INIZIALE }, { chiavePrivata, keyId }) {
  if (!Number.isSafeInteger(voci) || voci < 0 || !HEX64.test(ultimoHash) || !Number.isSafeInteger(byte) || byte < 0
    || !ID_REGISTRO.test(registro) || !HEX64.test(hashFile)) throw new Error('registro Kali: ancora non valida');
  const senzaFirma = { schema: SCHEMA_ANCORA_KALI, registro, voci, ultimoHash, byte, hashFile, keyId };
  const signature = firmaCrypto(null, Buffer.from(serializzaCanonica(senzaFirma), 'utf8'), createPrivateKey(chiavePrivata)).toString('base64');
  return { ...senzaFirma, signature };
}

function chiavePubblicaEd25519(chiavePubblica) {
  let chiave;
  try { chiave = chiavePubblica instanceof KeyObject && chiavePubblica.type === 'public' ? chiavePubblica : createPublicKey(chiavePubblica); } catch { return null; }
  return chiave.asymmetricKeyType === 'ed25519' ? chiave : null;
}

/** L'ancora è un oggetto coi campi esatti e la firma buona? */
export function verificaAncoraKali(ancora, chiavePubblica) {
  const chiave = chiavePubblicaEd25519(chiavePubblica);
  if (!chiave || !ancora || typeof ancora !== 'object' || Array.isArray(ancora)) return false;
  const chiavi = Object.keys(ancora);
  if (chiavi.length !== CAMPI_ANCORA.length || !CAMPI_ANCORA.every((c) => chiavi.includes(c))) return false;
  if (ancora.schema !== SCHEMA_ANCORA_KALI || !Number.isSafeInteger(ancora.voci) || ancora.voci < 0 || !HEX64.test(ancora.ultimoHash)
    || !Number.isSafeInteger(ancora.byte) || ancora.byte < 0 || typeof ancora.signature !== 'string'
    || typeof ancora.registro !== 'string' || !ID_REGISTRO.test(ancora.registro) || typeof ancora.hashFile !== 'string' || !HEX64.test(ancora.hashFile)) return false;
  const { signature, ...senzaFirma } = ancora;
  try { return verificaCrypto(null, Buffer.from(serializzaCanonica(senzaFirma), 'utf8'), chiave, Buffer.from(signature, 'base64')); } catch { return false; }
}

function rotto(riga, motivo, voci) {
  return { ok: false, voci: voci.length, errore: { riga, motivo }, ultimoHash: null };
}

/**
 * ⭐ Verifica PURA del registro intero: ogni riga JSON, campi esatti, firma Ed25519 con la chiave pubblica data, `n` di fila,
 *   `prev` uguale all'hash della voce prima. Mai un'eccezione: `{ok:false, errore:{riga, motivo}}` alla prima riga rotta.
 * @param {{ancora?: string|object|null}} [opzioni] l'ancora: l'ultimo hash (stringa) o l'ancora firmata (oggetto, consigliato:
 *   confronta anche il numero di voci). Senza ancora una coda tagliata NON si vede.
 */
export function verificaRegistroKali(testo, chiavePubblica, { ancora = null } = {}) {
  const chiave = chiavePubblicaEd25519(chiavePubblica);
  if (!chiave) return rotto(0, 'chiave-non-valida', []);
  const righe = String(testo ?? '').split(/\r?\n/u);
  if (righe.at(-1) === '') righe.pop();
  const voci = [];
  let prev = HASH_INIZIALE;
  for (let i = 0; i < righe.length; i += 1) {
    const riga = i + 1;
    let voce;
    try { voce = JSON.parse(righe[i]); } catch { return rotto(riga, 'json-non-valido', voci); }
    if (!voce || typeof voce !== 'object' || Array.isArray(voce)) return rotto(riga, 'voce-non-valida', voci);
    // Una riga che non e la forma canonica (chiavi doppie, spazi, ordine) non passa: la firma copre la voce, non il testo.
    if (righe[i] !== JSON.stringify(voce)) return rotto(riga, 'forma-non-canonica', voci);
    const chiavi = Object.keys(voce).sort();
    if (chiavi.length !== CAMPI.length || !CAMPI.every((c) => chiavi.includes(c))) return rotto(riga, 'campi-non-validi', voci);
    if (voce.schema !== SCHEMA_REGISTRO_KALI) return rotto(riga, 'schema-sconosciuto', voci);
    const { signature, ...senzaFirma } = voce;
    let firmaBuona = false;
    try {
      firmaBuona = typeof signature === 'string'
        && verificaCrypto(null, Buffer.from(serializzaCanonica(senzaFirma), 'utf8'), chiave, Buffer.from(signature, 'base64'));
    } catch { firmaBuona = false; }
    if (!firmaBuona) return rotto(riga, 'firma-non-valida', voci);
    try { controllaDati(voce); } catch { return rotto(riga, 'dati-non-validi', voci); }
    if (voce.n !== i + 1) return rotto(riga, 'numero-fuori-ordine', voci);
    if (voce.prev !== prev) return rotto(riga, 'catena-rotta', voci);
    prev = hashVoce(voce);
    voci.push(voce);
  }
  if (ancora !== null && typeof ancora === 'object') {
    if (!verificaAncoraKali(ancora, chiave)) return rotto(0, 'ancora-non-valida', voci);
    if (voci.length < ancora.voci) return rotto(righe.length, 'coda-tagliata', voci);
    if (voci.length > ancora.voci) return rotto(ancora.voci + 1, 'voci-oltre-ancora', voci);
    if (ancora.ultimoHash !== prev) return rotto(righe.length, 'coda-tagliata', voci);
  } else if (ancora !== null && ancora !== prev) return rotto(righe.length, 'coda-tagliata', voci);
  return { ok: true, voci: voci.length, errore: null, ultimoHash: prev };
}

export const percorsoAncoraKali = (percorso) => `${percorso}.ancora.json`;
/** Il contatore di serie: nel profilo, FUORI dalla cartella del registro (accanto a lei), un file per registro. */
export const percorsoContatoreKali = (percorso) => join(dirname(dirname(resolve(percorso))), 'kali-contatori',
  `${sha256(resolve(percorso)).slice(0, 24)}.json`);

function leggiAncora(percorsoAncora) {
  try { return JSON.parse(readFileSync(percorsoAncora, 'utf8')); } catch { return undefined; }
}

const hashFile = (percorso) => (existsSync(percorso) ? createHash('sha256').update(readFileSync(percorso)).digest('hex') : HASH_INIZIALE);

/** Il contatore firmato: id del registro, numero e impronta dell'ultima voce. */
export function creaContatoreKali({ registro, voci, ultimoHash }, { chiavePrivata, keyId }) {
  if (!ID_REGISTRO.test(registro) || !Number.isSafeInteger(voci) || voci < 0 || !HEX64.test(ultimoHash ?? '')) throw new Error('registro Kali: contatore non valido');
  const senzaFirma = { schema: SCHEMA_CONTATORE_KALI, registro, voci, ultimoHash, keyId };
  const signature = firmaCrypto(null, Buffer.from(serializzaCanonica(senzaFirma), 'utf8'), createPrivateKey(chiavePrivata)).toString('base64');
  return { ...senzaFirma, signature };
}

export function verificaContatoreKali(contatore, chiavePubblica) {
  const chiave = chiavePubblicaEd25519(chiavePubblica);
  if (!chiave || !contatore || typeof contatore !== 'object' || Array.isArray(contatore)) return false;
  const chiavi = Object.keys(contatore);
  if (chiavi.length !== CAMPI_CONTATORE.length || !CAMPI_CONTATORE.every((c) => chiavi.includes(c))) return false;
  if (contatore.schema !== SCHEMA_CONTATORE_KALI || typeof contatore.registro !== 'string' || !ID_REGISTRO.test(contatore.registro)
    || !Number.isSafeInteger(contatore.voci) || contatore.voci < 0 || typeof contatore.ultimoHash !== 'string' || !HEX64.test(contatore.ultimoHash)
    || typeof contatore.signature !== 'string') return false;
  const { signature, ...senzaFirma } = contatore;
  try { return verificaCrypto(null, Buffer.from(serializzaCanonica(senzaFirma), 'utf8'), chiave, Buffer.from(signature, 'base64')); } catch { return false; }
}

/** Ancora contro contatore: torna il motivo del guasto o null. `+1` sul contatore è un arresto fra ancora e contatore. */
function confrontaContatore(ancora, contatore) {
  if (ancora.registro !== contatore.registro) return 'registro-scambiato';
  if (ancora.voci < contatore.voci) return 'coda-tagliata';
  if (ancora.voci > contatore.voci + 1) return 'contatore-diverso';
  if (ancora.voci === contatore.voci && ancora.ultimoHash !== contatore.ultimoHash) return 'contatore-diverso';
  return null;
}

/** Il testimone in memoria (cura B4R4): per percorso, l'id, le voci e l'impronta più alti visti in questo processo. */
const testimoni = new Map();
function confrontaTestimone(percorso, ancora) {
  const t = testimoni.get(resolve(percorso));
  if (!t) return null;
  if (ancora.registro !== t.registro) return 'registro-scambiato';
  if (ancora.voci < t.voci) return 'coda-tagliata';
  if (ancora.voci === t.voci && ancora.ultimoHash !== t.ultimoHash) return 'contatore-diverso';
  return null;
}
function ricordaTestimone(percorso, { registro, voci, ultimoHash }) {
  const k = resolve(percorso); const t = testimoni.get(k);
  if (!t || t.registro !== registro || voci >= t.voci) testimoni.set(k, { registro, voci, ultimoHash });
}
/** Solo per le prove: simula un processo nuovo (testimone vuoto). */
export function dimenticaTestimoniKali() { testimoni.clear(); }

/**
 * ⭐ Verifica del registro SU DISCO con la sua ancora e il contatore: registro cancellato, svuotato, coda tagliata, ancora tolta,
 *   falsa o di un altro registro ⇒ ok:false.
 */
export function verificaRegistroKaliSuDisco(percorso, chiavePubblica, {
  percorsoAncora = percorsoAncoraKali(percorso), percorsoContatore = percorsoContatoreKali(percorso),
} = {}) {
  const contatore = existsSync(percorsoContatore) ? leggiAncora(percorsoContatore) : null;
  if (contatore !== null && !verificaContatoreKali(contatore, chiavePubblica)) return rotto(0, 'contatore-non-valido', []);
  const visto = testimoni.get(resolve(percorso));
  if (!existsSync(percorsoAncora)) return rotto(0, contatore !== null || visto?.voci > 0 ? 'registro-perso' : (existsSync(percorso) ? 'ancora-assente' : 'registro-assente'), []);
  const ancora = leggiAncora(percorsoAncora);
  if (!verificaAncoraKali(ancora, chiavePubblica)) return rotto(0, 'ancora-non-valida', []);
  if (contatore === null) return rotto(ancora.voci, 'contatore-assente', []);
  const guasto = contatore === null ? null : confrontaContatore(ancora, contatore);
  if (guasto) return rotto(ancora.voci, guasto, []);
  const guastoVisto = confrontaTestimone(percorso, ancora);
  if (guastoVisto) return rotto(ancora.voci, guastoVisto, []);
  if (!existsSync(percorso)) return ancora.voci === 0 ? { ok: true, voci: 0, errore: null, ultimoHash: HASH_INIZIALE } : rotto(0, 'registro-cancellato', []);
  const esito = verificaRegistroKali(readFileSync(percorso, 'utf8'), chiavePubblica, { ancora });
  if (esito.ok && statSync(percorso).size !== ancora.byte) return rotto(ancora.voci, 'byte-diversi-dall-ancora', []);
  if (esito.ok && hashFile(percorso) !== ancora.hashFile && ancora.byte > 0) return rotto(ancora.voci, 'file-diverso-dall-ancora', []);
  if (esito.ok) ricordaTestimone(percorso, ancora);
  return esito;
}

const dormi = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function pidVivo(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return true; // illeggibile: si tratta come vivo, decide l'età massima
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

/**
 * Il lucchetto fra scrittori: esclusivo, `pid token`; mai un'attesa senza fine. Uno nel futuro si ignora (e si segnala); uno
 *   scaduto si toglie solo se il suo processo è morto o oltre LUCCHETTO_MASSIMO_MS. Torna `{lascia, mio}`.
 */
function prendiLucchetto(percorsoLucchetto, { scadenzaMs, attesaMs, avviso = () => {} }) {
  const fine = Date.now() + attesaMs;
  const contenuto = `${process.pid} ${randomBytes(12).toString('hex')}\n`;
  const mio = () => { try { return readFileSync(percorsoLucchetto, 'utf8') === contenuto; } catch { return false; } };
  const togli = (visto) => {
    try { if (readFileSync(percorsoLucchetto, 'utf8') === visto) unlinkSync(percorsoLucchetto); } catch { /* l'ha tolto un altro */ }
  };
  for (;;) {
    try {
      const fd = openSync(percorsoLucchetto, 'wx');
      try { writeSync(fd, contenuto); } finally { closeSync(fd); }
      return { lascia: () => { if (mio()) { try { unlinkSync(percorsoLucchetto); } catch { /* già tolto */ } } }, mio };
    } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
      let eta = 0; let visto = '';
      try { visto = readFileSync(percorsoLucchetto, 'utf8'); eta = Date.now() - statSync(percorsoLucchetto).mtimeMs; } catch { continue; }
      if (eta < -FUTURO_TOLLERATO_MS) { avviso('lucchetto-nel-futuro'); togli(visto); continue; }
      if (eta > scadenzaMs) {
        if (eta > LUCCHETTO_MASSIMO_MS || !pidVivo(Number.parseInt(visto, 10))) { togli(visto); continue; }
      }
      if (Date.now() >= fine) throw errore('KALI_REGISTRO_OCCUPATO', 'The Kali log is locked by another writer: try again.');
      dormi(20);
    }
  }
}

function scriviConSync(percorsoFile, testo, flag) {
  const fd = openSync(percorsoFile, flag);
  try { writeSync(fd, testo); fsyncSync(fd); return fstatSync(fd).size; } finally { closeSync(fd); }
}

function scriviAncora(percorsoAncora, ancora) {
  const temporaneo = `${percorsoAncora}.${process.pid}.tmp`;
  scriviConSync(temporaneo, `${JSON.stringify(ancora)}\n`, 'w');
  renameSync(temporaneo, percorsoAncora);
}

const rottoErr = (motivo, riga = 0) => errore('KALI_REGISTRO_ROTTO', `The Kali log is broken at line ${riga} (${motivo}): TALOS does not write after it.`);
const persoErr = (motivo) => errore('KALI_REGISTRO_PERSO', `The Kali log is lost (registro perso: ${motivo}): TALOS does not start a new one by itself; the person can restart it, and the restart is a signed entry.`);

/**
 * Il registro su disco (JSONL, solo in coda) con l'ancora firmata a parte e il contatore nel profilo. All'apertura e a OGNI
 *   scrittura confronta registro, ancora e contatore: su un registro rotto non si scrive (KALI_REGISTRO_ROTTO), uno perso è un
 *   errore (KALI_REGISTRO_PERSO). Una voce in più dell'ancora con la catena giusta è un arresto a metà scrittura: si ripara.
 * @param {{ricomincia?: boolean, percorsoContatore?: string}} opzioni `ricomincia`: SOLO dal gesto della persona, solo se perso.
 */
export function creaRegistroKali({
  percorso, chiavePrivata, chiavePubblica, keyId, ora = () => new Date(), percorsoAncora = percorsoAncoraKali(percorso),
  percorsoContatore = percorsoContatoreKali(percorso), ricomincia = false,
  scadenzaLucchettoMs = SCADENZA_LUCCHETTO_KALI_MS, attesaLucchettoMs = ATTESA_LUCCHETTO_KALI_MS,
}) {
  if (typeof percorso !== 'string' || !percorso) throw new Error('registro Kali: serve il percorso');
  const pubblica = chiavePubblica ?? createPublicKey(createPrivateKey(chiavePrivata));
  const percorsoLucchetto = `${percorso}.lock`;
  const avvisi = [];
  let n = 0; let prev = HASH_INIZIALE; let aperto = false; let ricominciato = null;

  const leggiContatore = () => {
    if (!existsSync(percorsoContatore)) return null;
    const c = leggiAncora(percorsoContatore);
    if (!verificaContatoreKali(c, pubblica)) throw rottoErr('contatore-non-valido');
    return c;
  };
  const scriviContatore = (ancora) => {
    mkdirSync(dirname(percorsoContatore), { recursive: true });
    scriviAncora(percorsoContatore, creaContatoreKali({ registro: ancora.registro, voci: ancora.voci, ultimoHash: ancora.ultimoHash }, { chiavePrivata, keyId }));
  };
  const nuovaAncora = (dati) => creaAncoraKali({ ...dati, hashFile: hashFile(percorso) }, { chiavePrivata, keyId });

  /** Legge e controlla lo stato vero (ancora + file + contatore); ripara ancora e contatore dopo un arresto a metà. Sotto lucchetto. */
  function statoVerificato() {
    if (!existsSync(percorsoAncora)) {
      if (existsSync(percorso) && statSync(percorso).size > 0) throw rottoErr('ancora-assente');
      const contatore = leggiContatore();
      const visto = testimoni.get(resolve(percorso));
      // arresto alla nascita fra contatore e ancora: un contatore a 0 voci, niente da perdere ⇒ si riapre con lo stesso id
      const nascita = contatore !== null && contatore.voci === 0 && !(visto?.voci > 0) && !aperto;
      if ((contatore !== null && !nascita) || aperto || visto?.voci > 0) {
        if (!ricomincia || aperto) throw persoErr(contatore || visto ? `${contatore?.voci ?? visto.voci} entries counted, log and anchor gone` : 'anchor gone while open');
        ricominciato = { prima: contatore?.registro ?? visto.registro, voci: contatore?.voci ?? visto.voci };
      }
      const vuota = nuovaAncora({ voci: 0, ultimoHash: HASH_INIZIALE, byte: 0, registro: nascita ? contatore.registro : randomBytes(16).toString('hex') });
      scriviContatore(vuota); // PRIMA il contatore: mai un'ancora senza contatore
      scriviAncora(percorsoAncora, vuota);
      ricordaTestimone(percorso, vuota);
      return vuota;
    }
    let ancora = leggiAncora(percorsoAncora);
    if (!verificaAncoraKali(ancora, pubblica)) throw rottoErr('ancora-non-valida');
    const byte = existsSync(percorso) ? statSync(percorso).size : -1;
    if (byte === -1 && ancora.voci > 0) throw rottoErr('registro-cancellato');
    if (!((byte === Math.max(ancora.byte, 0) && (byte <= 0 || hashFile(percorso) === ancora.hashFile)) || (byte === -1 && ancora.voci === 0))) {
      const esito = verificaRegistroKali(byte === -1 ? '' : readFileSync(percorso, 'utf8'), pubblica);
      if (!esito.ok) throw rottoErr(esito.errore.motivo, esito.errore.riga);
      const prefisso = byte > ancora.byte ? readFileSync(percorso).subarray(0, ancora.byte) : null;
      const primaOk = prefisso !== null && esito.voci === ancora.voci + 1
        && createHash('sha256').update(prefisso).digest('hex') === ancora.hashFile
        && verificaRegistroKali(prefisso.toString('utf8'), pubblica, { ancora }).ok;
      if (!primaOk) throw rottoErr(esito.voci < ancora.voci || byte < ancora.byte ? 'coda-tagliata' : 'byte-diversi-dall-ancora', esito.voci);
      ancora = nuovaAncora({ voci: esito.voci, ultimoHash: esito.ultimoHash, byte, registro: ancora.registro });
      scriviAncora(percorsoAncora, ancora);
    }
    const contatore = leggiContatore();
    if (contatore === null) {
      // con l'ancora presente il contatore è obbligatorio: senza, una coda tagliata a un'ancora vecchia non si vedrebbe
      if (!ricomincia || aperto) throw persoErr(`the counter outside the log folder is gone (the anchor says ${ancora.voci} entries)`);
      if (!ricominciato) ricominciato = { prima: ancora.registro, voci: ancora.voci, contatorePerso: true };
    }
    const guasto = contatore === null ? null : confrontaContatore(ancora, contatore);
    if (guasto) throw (guasto === 'coda-tagliata' ? persoErr(`the counter says ${contatore.voci} entries, the log has ${ancora.voci}`) : rottoErr(guasto, ancora.voci));
    const guastoVisto = confrontaTestimone(percorso, ancora);
    if (guastoVisto) {
      throw (guastoVisto === 'coda-tagliata' ? persoErr(`TALOS saw ${testimoni.get(resolve(percorso)).voci} entries while running, the log has ${ancora.voci}`)
        : guastoVisto === 'registro-scambiato' ? persoErr('the log on disk is not the one TALOS was writing') : rottoErr(guastoVisto, ancora.voci));
    }
    if (contatore === null || contatore.voci !== ancora.voci) scriviContatore(ancora);
    ricordaTestimone(percorso, ancora);
    return ancora;
  }

  let lucchetto = null;
  function sottoLucchetto(fn) {
    mkdirSync(dirname(percorso), { recursive: true });
    lucchetto = prendiLucchetto(percorsoLucchetto, { scadenzaMs: scadenzaLucchettoMs, attesaMs: attesaLucchettoMs, avviso: (a) => avvisi.push(a) });
    try { return fn(); } finally { lucchetto.lascia(); lucchetto = null; }
  }

  function scriviVoce(dati) {
    const ancora = statoVerificato();
    const voce = creaVoceRegistroKali({ ...dati, ora: dati.ora ?? ora().toISOString() }, { n: ancora.voci + 1, prev: ancora.ultimoHash, chiavePrivata, keyId });
    if (!lucchetto?.mio()) throw errore('KALI_REGISTRO_OCCUPATO', 'The Kali log lock was taken by another writer: nothing written.');
    const byte = scriviConSync(percorso, `${JSON.stringify(voce)}\n`, 'a');
    const h = hashVoce(voce);
    const nuova = nuovaAncora({ voci: voce.n, ultimoHash: h, byte, registro: ancora.registro });
    scriviAncora(percorsoAncora, nuova);
    scriviContatore(nuova);
    ricordaTestimone(percorso, nuova);
    n = voce.n; prev = h;
    return voce;
  }

  sottoLucchetto(() => {
    const ancora = statoVerificato();
    if (existsSync(percorso)) {
      const esito = verificaRegistroKali(readFileSync(percorso, 'utf8'), pubblica, { ancora });
      if (!esito.ok) throw rottoErr(esito.errore.motivo, esito.errore.riga);
    }
    n = ancora.voci; prev = ancora.ultimoHash; aperto = true;
    if (ricominciato) {
      const comando = ricominciato.contatorePerso ? `registro ricominciato (contatore perso, ${ricominciato.voci} voci)`
        : `registro ricominciato (prima: ${ricominciato.prima}, ${ricominciato.voci} voci)`;
      scriviVoce({ chi: 'persona', via: 'pc', comando, bersaglio: null, esito: 'ricominciato', hashUscita: null });
    }
  });

  return {
    /** Scrive UNA voce e la porta su disco (fsync) prima di tornare; poi ancora e contatore. Lancia se il registro non è scrivibile. */
    registra(dati) { return sottoLucchetto(() => scriviVoce(dati)); },
    /** La verifica completa su disco (registro + ancora + contatore). */
    verifica() { return verificaRegistroKaliSuDisco(percorso, pubblica, { percorsoAncora, percorsoContatore }); },
    get ultimoHash() { return prev; },
    get voci() { return n; },
    get percorsoAncora() { return percorsoAncora; },
    get percorsoContatore() { return percorsoContatore; },
    /** Le cose strane viste (es. «lucchetto-nel-futuro»): si mostrano alla persona. */
    get avvisi() { return [...avvisi]; },
    get ricominciato() { return ricominciato; },
  };
}
