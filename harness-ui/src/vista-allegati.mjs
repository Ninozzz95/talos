/*
 * Riga 8 del registro dell owner (PC 0.2.7), forma `in-corso/FORMA-ALLEGATI-GRANDI-027-2026-12-05.md` punto 4, condizioni a e b del giudice
 * (v3214): la VISTA degli allegati di una chat, la cartella che la shell del modello vede come `$TALOS_ALLEGATI`.
 *
 * - Sta in `<sessioni>/viste-allegati/<sessionId>/` e contiene SOLO gli allegati legati a quella chat (o i soli scelti per una figlia).
 * - Ogni voce è un collegamento fisso al file dell archivio (stesso volume, niente amministratore); dove il collegamento non si fa (un altro
 *   volume) una copia. Nessuna copia di serie per i piccoli: il collegamento costa zero byte e zero tempo anche a 256 MiB.
 * - ⛔ Condizione a: il collegamento fisso È il file dell archivio, e l attributo di sola lettura è uno solo. Chi lo toglie (`attrib -r`) e
 *   scrive con un suo programma cambia l allegato originale, e il giudice della shell non lo vede. Per questo ogni voce porta l impronta
 *   sha256 scritta al caricamento (`voce.json`), e a OGNI ricostruzione l impronta si rifà: se non torna, l allegato esce dalla vista e
 *   l avviso «allegato cambiato» va al modello e alla persona. Un allegato vecchio senza impronta la riceve alla prima ricostruzione.
 * - ⛔ Condizione b: il nome originale si ripulisce prima di diventare un nome di file (`nomeNellaVista`).
 * - Doppioni (stesso nome, maiuscole comprese, come NTFS): il più RECENTE tiene il nome, i precedenti diventano «nome (2).ext», «nome (3).ext».
 *   Così la riga «file: $TALOS_ALLEGATI/nome» scritta col messaggio indica sempre il file appena allegato.
 *
 * Concorrenti: Anthropic Managed Agents monta i caricamenti in sola lettura in `/mnt/session/uploads` (platform.claude.com, Files API);
 *   Hermes pubblica in `<profilo>/uploads` un file nuovo 0600 con O_EXCL (`hermes_cli/staged_uploads.py:33,128,144-145`) e pota i vecchi (`:49`).
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, copyFile, link, lstat, mkdir, readdir, realpath, rm, rmdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { nomeNellaVista } from './nome-nella-vista.mjs';

const ID_SESSIONE = /^(?!\.+$)[A-Za-z0-9._-]{1,128}$/u; // mai `.` o `..`: la vista resta dentro la sua radice

/* Condizione b del giudice: il nome ripulito sta in `nome-nella-vista.mjs` (giro 2: la schermata usa lo stesso per la riga al modello) */
export { nomeNellaVista };

/** «nome (2).ext»: il numero prima dell estensione, come Esplora risorse. */
export function nomeNumerato(nome, n) {
  if (n <= 1) return nome;
  const punto = nome.lastIndexOf('.');
  return punto > 0 ? `${nome.slice(0, punto)} (${n})${nome.slice(punto)}` : `${nome} (${n})`;
}

/** I nomi della vista per un elenco nell ordine del legame (il più vecchio prima): il più recente tiene il nome pulito. */
export function nomiDellaVista(allegati) {
  const visti = new Map();
  const nomi = new Array(allegati.length);
  for (let i = allegati.length - 1; i >= 0; i -= 1) {
    const pulito = nomeNellaVista(allegati[i].nome);
    let n = 1;
    while (visti.has(nomeNumerato(pulito, n).toLowerCase())) n += 1;
    const scelto = nomeNumerato(pulito, n);
    visti.set(scelto.toLowerCase(), true);
    nomi[i] = scelto;
  }
  return nomi;
}

export async function impronta(percorso) {
  const hash = createHash('sha256');
  for await (const pezzo of createReadStream(percorso, { highWaterMark: 1024 * 1024 })) hash.update(pezzo);
  return hash.digest('hex');
}

/*
 * 22/12/2026, cura 0.2.10 — la shell del modello può scrivere nella vista. Un collegamento a una cartella (simbolico o giunzione) messo lì si
 * STACCA, mai si attraversa: né `chmod` né la cancellazione a cascata devono arrivare alla cartella puntata, che è della persona.
 */
/** Se `percorso` è un collegamento lo stacca e lo dice; mai un `chmod`, mai a cascata. Un percorso che non c'è non è un collegamento. */
async function staccaSeCollegamento(percorso) {
  const l = await lstat(percorso).catch((e) => { if (e?.code === 'ENOENT') return null; throw e; });
  if (!l?.isSymbolicLink()) return false;
  await unlink(percorso).catch(() => rmdir(percorso)); // `rmdir` su una giunzione toglie la giunzione, su una cartella piena fallisce
  return true;
}

/** La cartella è davvero lì dove il suo nome dice, dentro la radice vera delle viste? */
async function alSuoPosto(radiceViste, sessionId) {
  const vera = await realpath(join(radiceViste, sessionId));
  const attesa = join(await realpath(radiceViste), sessionId);
  return process.platform === 'win32' ? vera.toLowerCase() === attesa.toLowerCase() : vera === attesa;
}

/** Toglie una voce della vista: un collegamento si stacca, il resto si cancella (i collegamenti più in dentro `rm` li stacca da sé). */
async function togliVoce(dove) {
  if (await staccaSeCollegamento(dove)) return;
  await chmod(dove, 0o666).catch(() => {}); // l'attributo di sola lettura blocca la cancellazione su Windows
  await rm(dove, { force: true, recursive: true });
}

export const cartellaDelleViste = (cartellaStore) => (typeof cartellaStore === 'string' && cartellaStore !== '' ? join(cartellaStore, 'viste-allegati') : null);

/**
 * Ricostruisce la vista. `allegati`: `[{ allegatoId, nome, percorso, sha256? }]` nell ordine del legame. `registraImpronta(id, sha)` la salva
 * per un allegato vecchio che non l aveva. Ritorna `{ cartella, voci: [{ allegatoId, nome, bytes }], cambiati: [nome] }`.
 */
export async function costruisciVista({ radiceViste, sessionId, allegati, registraImpronta = async () => {}, improntaFn = impronta }) {
  if (typeof radiceViste !== 'string' || radiceViste === '' || !ID_SESSIONE.test(String(sessionId ?? ''))) return null;
  const cartella = join(radiceViste, sessionId);
  await staccaSeCollegamento(cartella);
  await mkdir(cartella, { recursive: true });
  if (!(await alSuoPosto(radiceViste, sessionId))) throw new Error('the attachments view folder is not where it should be');
  const elenco = (Array.isArray(allegati) ? allegati : []).filter((a) => typeof a?.percorso === 'string' && a.percorso !== '');
  const nomi = nomiDellaVista(elenco);
  const voluti = new Map();
  const cambiati = [];
  const voci = [];
  for (let i = 0; i < elenco.length; i += 1) {
    const a = elenco[i];
    let info;
    try { info = await stat(a.percorso); } catch { continue; }
    if (!info.isFile()) continue;
    const attuale = await improntaFn(a.percorso).catch(() => null);
    if (attuale === null) continue;
    if (typeof a.sha256 === 'string' && /^[0-9a-f]{64}$/u.test(a.sha256)) {
      if (attuale !== a.sha256) { cambiati.push(nomi[i]); continue; }
    } else {
      await registraImpronta(a.allegatoId, attuale);
    }
    voluti.set(nomi[i].toLowerCase(), { nome: nomi[i], a, info });
  }
  /* Ciò che c era e non serve più (o è cambiato) esce; chmod prima: l attributo di sola lettura blocca la cancellazione su Windows. */
  for (const presente of await readdir(cartella)) {
    const voluto = voluti.get(presente.toLowerCase());
    const dove = join(cartella, presente);
    let stessoFile = false;
    if (voluto && voluto.nome === presente) {
      try { const l = await lstat(dove); stessoFile = l.isFile() && l.ino === voluto.info.ino && l.dev === voluto.info.dev && l.size === voluto.info.size; } catch { /* si rifà */ }
    }
    if (stessoFile) { voluto.pronto = true; continue; }
    await togliVoce(dove);
  }
  for (const { nome, a, info, pronto } of voluti.values()) {
    const dove = join(cartella, nome);
    if (!pronto) {
      try { await link(a.percorso, dove); } catch { await copyFile(a.percorso, dove); }
    }
    await chmod(dove, 0o444).catch(() => {});
    voci.push({ allegatoId: a.allegatoId, nome, bytes: info.size });
  }
  return { cartella, voci, cambiati };
}

/**
 * Giro 3 (giudice v3320, punto 2): i collegamenti NOTI di un file d archivio, cioè la voce che `costruisciVista` gli dà nella vista di ogni chat
 * della sua famiglia (stesso filtro e stessa numerazione dei nomi uguali). `viste`: `[{ sessionId, allegati }]` con `allegati` come per
 * `costruisciVista`. Una chat senza quell allegato non dà niente; un id che non è una chat nemmeno.
 */
export function collegamentiNelleViste({ radiceViste, allegatoId, viste }) {
  if (typeof radiceViste !== 'string' || radiceViste === '' || typeof allegatoId !== 'string' || allegatoId === '') return [];
  const noti = [];
  for (const { sessionId, allegati } of Array.isArray(viste) ? viste : []) {
    if (!ID_SESSIONE.test(String(sessionId ?? ''))) continue;
    const elenco = (Array.isArray(allegati) ? allegati : []).filter((a) => typeof a?.percorso === 'string' && a.percorso !== '');
    const i = elenco.findIndex((a) => a.allegatoId === allegatoId);
    if (i >= 0) noti.push(join(radiceViste, sessionId, nomiDellaVista(elenco)[i]));
  }
  return noti;
}

/** La vista se ne va con la chat; i collegamenti tornano scrivibili prima (sola lettura condivisa col file dell archivio). */
export async function togliVista({ radiceViste, sessionId }) {
  if (typeof radiceViste !== 'string' || radiceViste === '' || !ID_SESSIONE.test(String(sessionId ?? ''))) return;
  const cartella = join(radiceViste, sessionId);
  if (await staccaSeCollegamento(cartella)) return;
  let nomi;
  try { nomi = await alSuoPosto(radiceViste, sessionId) ? await readdir(cartella) : null; } catch { return; }
  if (!nomi) return;
  for (const nome of nomi) await togliVoce(join(cartella, nome));
  await rm(cartella, { recursive: true, force: true });
}
