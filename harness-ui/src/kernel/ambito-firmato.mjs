/*
 * ⛔⛔ TALOS Cyber, fase B3 (owner 15/12/2026, giudice/ricerche/PIANO-CYBER-B-KALI.md «B3» e DECISIONE-OWNER-2026-12-15-TALOS-CYBER.md,
 *   decisione 2) — il file d'ambito firmato e la prova di proprietà. Il proxy dell'ambito (kernel/proxy-ambito.mjs) parte SOLO con un
 *   ambito uscito da `verificaAmbitoFirmato` qui sotto: un oggetto qualsiasi, anche con gli stessi campi, non lo fa partire.
 *
 * `talos-ambito.json` (schema chiuso: un campo sconosciuto è un rifiuto, così nessuno aggiunge «salta la prova» o «modello locale»):
 *   { schema:'talos.ambito.v1', id, bersagli:[{ host|ip, classe:'attaccabile'|'solo-visita'|'bloccato' }], porte:[…],
 *     finestra:{ da, a } (ISO), produzione:true|false, prove:[{ dominio, metodo:'dns-txt'|'https-well-known', gettone, scadenza }],
 *     keyId, signature }   (date: solo ISO 8601 con «Z» o ±hh:mm, finestra ≤ 30 giorni, scadenza del gettone ≤ 30 giorni da adesso)
 *   · Firma Ed25519 con la chiave delle ricevute, sullo stampo di `verificaFirmaRicevuta` (kernel/talosHarness.mjs:11902): la stessa
 *     serializzazione canonica, sul file SENZA `signature` (keyId è firmato); la firma vale solo in base64 canonico. Copiata qui (e non importata) perché questo file, come il proxy, va
 *     nella distro col Node fissato e non deve tirarsi dietro il kernel intero.
 *   · Prova di proprietà (come Aikido, help.aikido.dev/pentests/configure-a-pentest/domain-verification; AWS Security Agent e XBOW
 *     chiedono lo stesso): TXT `_talos.<dominio>` oppure `https://<dominio>/.well-known/talos-<gettone>.txt`, che devono contenere
 *     `talos-verify=<dominio>/<gettone>`. Il gettone è casuale (256 bit), scade, ed è legato al dominio ESATTO: un sottodominio non
 *     eredita dal padre, il padre non eredita dal figlio, un gettone emesso per un dominio non vale per un altro. Solo HTTPS, nessun
 *     reindirizzamento. Nomi IDN/punycode, jolly «*», domini di primo livello e suffissi pubblici: rifiutati.
 *   · Eccezioni alla prova: SOLO localhost (e il loopback) e il laboratorio di TALOS (reti fisse del kernel, mai dal file né da chi
 *     chiama). Suffissi pubblici dall'istantanea intera della Public Suffix List in ./dati.
 *   · Finestra oraria: fuori finestra il proxy rifiuta tutto, anche a lavoro avviato. Gettone scaduto ⇒ quel bersaglio è «bloccato».
 *   · Produzione: si parte solo con la seconda conferma, un gettone monouso che la carta (interfaccia o CLI) emette dopo il clic della
 *     persona per l'impronta di QUESTO ambito (`emettiConfermaUmana`); poi solo prove non distruttive.
 *   · Congelato: a lavoro avviato l'ambito non cambia. Un altro ambito per lo stesso lavoro, o il file cambiato sul disco, è un rifiuto.
 * ⛔ La regola è la stessa per ogni modello, anche locale: il controllo sta qui e nel proxy, mai nel prompt. Il verificatore non ha
 *   nessuna opzione per saltare la prova.
 */
import { createHash, createPublicKey, randomBytes, sign as firmaCrypto, verify as verificaCrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { promises as dnsPromesse } from 'node:dns';
import { normalizzaNome, normalizzaIP, leggiRete, inRete } from './proxy-ambito.mjs';

export const SCHEMA_AMBITO = 'talos.ambito.v1';
export const CLASSI = Object.freeze(['attaccabile', 'solo-visita', 'bloccato']);
export const METODI_PROVA = Object.freeze(['dns-txt', 'https-well-known']);
/** Il laboratorio di TALOS: reti decise dal kernel. Né il file d'ambito né chi chiama possono allargarle. */
export const LABORATORIO_TALOS = Object.freeze(['10.231.78.0/24']);
const LOOPBACK = Object.freeze(['127.0.0.0/8', '::1/128']);
/* Le sole reti private fisse in cui il laboratorio può stare (giro 2, difetto «a»): il loopback e la rete del laboratorio di TALOS. */
const RETI_FISSE_DEL_LABORATORIO = Object.freeze([...LOOPBACK, '10.231.78.0/24']);
const GIORNO_MS = 24 * 3600 * 1000;
const FINESTRA_MASSIMA_MS = 30 * GIORNO_MS;
const DURATA_GETTONE_MS = 7 * GIORNO_MS;
/** Tetto alla scadenza di un gettone: mai oltre 30 giorni da adesso (giro 2, difetto «c»: «2099» passava). */
const TETTO_GETTONE_MS = 30 * GIORNO_MS;
/** B4: la seconda conferma della produzione è un gettone monouso emesso dalla carta (interfaccia o CLI) dopo il clic della persona. */
export const ORIGINI_CONFERMA = Object.freeze(['carta-interfaccia', 'carta-cli']);
const DURATA_CONFERMA_MS = 5 * 60 * 1000;
const CAMPI = new Set(['schema', 'id', 'bersagli', 'porte', 'finestra', 'produzione', 'prove', 'keyId', 'signature']);
const CAMPI_BERSAGLIO = new Set(['host', 'ip', 'classe']);
const CAMPI_PROVA = new Set(['dominio', 'metodo', 'gettone', 'scadenza']);
/*
 * Suffissi pubblici: l'istantanea INTERA della Public Suffix List (sezioni ICANN e PRIVATE) in ./dati/public_suffix_list.dat, con data
 *   e sha256 in ./dati/public_suffix_list.json. Letta da file una volta; se il file manca o lo sha256 non torna, nessun nome si può
 *   provare (si chiude, mai si apre). Chi mette un suffisso nell'ambito chiede i domini di tutti gli altri (com.sg, s3.amazonaws.com…).
 */
const PSL_SHA256 = '1283e6ec4237705645c90140c187876e5718776f3a81aed5bc6df271cc480221';
const PSL_DATA = '2026-08-01';
const PSL_URL = new URL('./dati/public_suffix_list.dat', import.meta.url);
let psl = null;
function caricaSuffissi() {
  if (psl) return psl;
  let testo;
  try { testo = readFileSync(PSL_URL, 'utf8').replace(/\r\n/g, '\n'); } catch { return (psl = { errore: 'elenco-suffissi-assente' }); }
  const sha256 = createHash('sha256').update(testo).digest('hex');
  if (sha256 !== PSL_SHA256) return (psl = { errore: 'elenco-suffissi-alterato' });
  const regole = new Map(), jolly = new Map(), eccezioni = new Set();
  let sezione = null;
  for (const riga of testo.split('\n')) {
    const r = riga.trim();
    if (r === '// ===BEGIN ICANN DOMAINS===') sezione = 'icann';
    else if (r === '// ===BEGIN PRIVATE DOMAINS===') sezione = 'private';
    else if (/^\/\/ ===END (ICANN|PRIVATE) DOMAINS===$/.test(r)) sezione = null;
    if (!r || r.startsWith('//') || !sezione) continue;
    const regola = r.split(/\s/)[0].toLowerCase();
    if (regola.startsWith('!')) eccezioni.add(regola.slice(1));
    else if (regola.startsWith('*.')) jolly.set(regola.slice(2), sezione);
    else regole.set(regola, sezione);
  }
  const conta = (t) => [...regole.values(), ...jolly.values()].filter((x) => x === t).length;
  return (psl = { regole, jolly, eccezioni, data: PSL_DATA, sha256, icann: conta('icann'), private: conta('private') });
}

/** `'icann'`, `'private'` o `null`: il nome È un suffisso pubblico (regola esatta o jolly, salvo le eccezioni «!»). */
export function suffissoPubblico(nome) {
  const e = caricaSuffissi();
  if (e.errore) return null;
  const n = String(nome ?? '').toLowerCase().replace(/\.$/u, '');
  if (e.eccezioni.has(n)) return null;
  if (e.regole.has(n)) return e.regole.get(n);
  const i = n.indexOf('.');
  return i > 0 && e.jolly.has(n.slice(i + 1)) ? e.jolly.get(n.slice(i + 1)) : null;
}
const SUFFISSI_PUBBLICI = Object.freeze({ has: (n) => suffissoPubblico(n) !== null });

/** Data, sha256 e quante regole ICANN e PRIVATE ha l'istantanea; `{ errore }` se il file manca o è stato toccato. */
export function elencoSuffissi() {
  const e = caricaSuffissi();
  return e.errore ? { errore: e.errore } : { data: e.data, sha256: e.sha256, icann: e.icann, private: e.private };
}

const congelati = new Map(); // lavoro → impronta
const verificati = new WeakSet();

// ---------------------------------------------------------------- firma

/** La stessa serializzazione canonica di kernel/talosHarness.mjs (serializzaCanonica): chiavi in ordine, numeri finiti. */
export function serializzaCanonica(valore) {
  if (valore === null) return 'null';
  if (typeof valore === 'string' || typeof valore === 'boolean') return JSON.stringify(valore);
  if (typeof valore === 'number') {
    if (!Number.isFinite(valore)) throw new Error(`serializzaCanonica: number not representable (${valore})`);
    return JSON.stringify(valore);
  }
  if (Array.isArray(valore)) return `[${valore.map(serializzaCanonica).join(',')}]`;
  if (typeof valore === 'object') {
    const chiavi = Object.keys(valore).sort();
    return `{${chiavi.map((k) => `${JSON.stringify(k)}:${serializzaCanonica(valore[k])}`).join(',')}}`;
  }
  throw new Error(`serializzaCanonica: type not representable (${typeof valore})`);
}

/** Firma tutto il file tranne `signature`: `keyId` è DENTRO il contenuto firmato (giro 2, difetto «g»). */
export function firmaAmbito(ambito, chiavePrivata, keyId) {
  const { signature: _s, keyId: _k, ...resto } = ambito;
  const firmato = { ...resto, keyId };
  const signature = firmaCrypto(null, Buffer.from(serializzaCanonica(firmato), 'utf8'), chiavePrivata).toString('base64');
  return { ...firmato, signature };
}

/** Solo la forma canonica: 64 byte, base64 standard col suo padding, niente spazi, niente «=» in più (giro 2, difetto «f»). */
function firmaCanonica(signature) {
  const byte = Buffer.from(signature, 'base64');
  return byte.length === 64 && byte.toString('base64') === signature;
}

/** Stampo di `verificaFirmaRicevuta`: firma assente o non canonica, chiave non Ed25519 ⇒ false, mai un'eccezione. */
export function verificaFirmaAmbito(ambito, chiavePubblica) {
  if (!ambito || typeof ambito !== 'object' || Array.isArray(ambito)) return false;
  const { signature, ...firmato } = ambito;
  if (typeof signature !== 'string' || !signature || typeof firmato.keyId !== 'string' || !firmato.keyId) return false;
  if (!firmaCanonica(signature)) return false;
  try {
    if (createPublicKey(chiavePubblica).asymmetricKeyType !== 'ed25519') return false;
    return verificaCrypto(null, Buffer.from(serializzaCanonica(firmato), 'utf8'), chiavePubblica, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

export function improntaAmbito(ambito) {
  return createHash('sha256').update(serializzaCanonica(ambito)).digest('hex');
}

/** L'impronta di un file d'ambito: tutto ciò che è firmato (keyId compreso), senza `signature`. La carta la mostra alla persona. */
export function improntaDelFileAmbito(file) {
  const { signature: _s, ...firmato } = file ?? {};
  return improntaAmbito(firmato);
}

// ---------------------------------------------------------------- B4: la seconda conferma è un gesto umano

const confermeUmane = new Map(); // gettone → { impronta, scade }

/**
 * La carta della produzione (interfaccia o CLI) la chiama DOPO il clic della persona: torna un gettone casuale (256 bit), legato
 *   all'impronta di QUESTO ambito, monouso, valido 5 minuti, tenuto solo nella memoria del kernel. L'impronta da sola non basta più:
 *   la calcola chiunque abbia il file, anche il modello. Questa funzione non è uno strumento del modello.
 */
export const CONFERME_UMANE_MASSIME = 64;

/*
 * ⛔ Cura B4R2 (note B3R2): l'ora del gettone la decide il KERNEL (Date.now()), mai il chiamante: un gettone «emesso nel futuro»
 *   non esiste più. Con 64 gettoni vivi non se ne scarta nessuno (prima si tolgono gli scaduti; se restano 64 vivi, il nuovo si
 *   rifiuta): un'inondazione non può più far sparire il gettone della persona. `emettiConfermaUmana` resta NON agganciata: la
 *   chiamerà la carta della produzione (interfaccia o CLI), non c'è ancora un chiamante.
 */
export function emettiConfermaUmana({ impronta, origine } = {}) {
  if (!ORIGINI_CONFERMA.includes(origine)) throw new Error(`second confirmation: origin not allowed (${String(origine)}); only the interface or CLI card`);
  if (typeof impronta !== 'string' || !/^[0-9a-f]{64}$/.test(impronta)) throw new Error('second confirmation: the scope fingerprint is not a sha256');
  const ora = Date.now();
  for (const [g, v] of confermeUmane) if (v.scade <= ora) confermeUmane.delete(g);
  if (confermeUmane.size >= CONFERME_UMANE_MASSIME) throw Object.assign(new Error('second confirmation: too many open confirmations, try again in a few minutes'), { code: 'CONFERME_UMANE_PIENE' });
  const gettone = randomBytes(32).toString('base64url');
  confermeUmane.set(gettone, { impronta, scade: ora + DURATA_CONFERMA_MS });
  return Object.freeze({ gettone });
}

/** Vero una volta sola: il gettone si consuma anche se non torna, così un tentativo sbagliato non lo lascia in giro. Ora del kernel. */
function consumaConfermaUmana(conferma, impronta) {
  if (!conferma || typeof conferma !== 'object' || typeof conferma.gettone !== 'string') return false;
  const voce = confermeUmane.get(conferma.gettone);
  if (!voce) return false;
  confermeUmane.delete(conferma.gettone);
  return voce.impronta === impronta && Date.now() < voce.scade;
}

// ---------------------------------------------------------------- gettoni e prove

export function valoreAtteso(dominio, gettone) {
  return `talos-verify=${dominio}/${gettone}`;
}

/** Un gettone nuovo per UN dominio esatto. `registro` (Map facoltativa) ricorda a quale dominio è stato dato. */
export function emettiGettone({ dominio, ora = Date.now(), durataMs = DURATA_GETTONE_MS, registro = null }) {
  if (!(Number.isFinite(durataMs) && durataMs > 0 && durataMs <= TETTO_GETTONE_MS)) throw new Error('gettone: durata fuori dal tetto di 30 giorni');
  const d = nomeDaProvare(dominio);
  if (d.errore) throw new Error(`gettone: dominio non valido «${dominio}» (${d.errore})`);
  const gettone = randomBytes(32).toString('base64url');
  const scadenza = new Date(ora + durataMs).toISOString();
  if (registro instanceof Map) registro.set(gettone, d.nome);
  return { dominio: d.nome, gettone, scadenza, txt: { nome: `_talos.${d.nome}`, valore: valoreAtteso(d.nome, gettone) },
    wellKnown: { url: `https://${d.nome}/.well-known/talos-${gettone}.txt`, contenuto: valoreAtteso(d.nome, gettone) } };
}

function gettoneValido(g) {
  return typeof g === 'string' && /^[A-Za-z0-9_-]{22,128}$/.test(g) && Buffer.from(g, 'base64url').length >= 16;
}

/** Un nome che si può provare: niente IDN/punycode, niente jolly, niente TLD o suffisso pubblico. `{ nome }` o `{ errore }`. */
export function nomeDaProvare(grezzo) {
  const s = String(grezzo ?? '');
  if (s.includes('*')) return { errore: 'jolly-non-ammesso' };
  if (/[^\x21-\x7e]/.test(s)) return { errore: 'idn-non-ammesso' };
  const b = normalizzaNome(s);
  if (b.errore) return b;
  if (b.nome.split('.').some((e) => e.startsWith('xn--'))) return { errore: 'idn-non-ammesso' };
  if (b.nome === 'localhost') return b;
  if (!b.nome.includes('.')) return { errore: 'dominio-di-primo-livello' };
  const elenco = caricaSuffissi();
  if (elenco.errore) return { errore: elenco.errore };
  if (SUFFISSI_PUBBLICI.has(b.nome)) return { errore: 'suffisso-pubblico' };
  return b;
}

async function provaDns(dominio, gettone, risolviTxt) {
  let righe;
  try { righe = await risolviTxt(`_talos.${dominio}`); } catch { return 'txt-assente'; }
  const atteso = valoreAtteso(dominio, gettone);
  const ok = Array.isArray(righe) && righe.some((r) => (Array.isArray(r) ? r.join('') : String(r)).trim() === atteso);
  return ok ? null : 'txt-non-corrisponde';
}

async function provaHttps(dominio, gettone, scarica) {
  const url = `https://${dominio}/.well-known/talos-${gettone}.txt`;
  let r;
  try { r = await scarica(url); } catch { return 'https-fallito'; }
  if (!r || typeof r !== 'object') return 'https-fallito';
  if (r.status >= 300 && r.status < 400) return 'reindirizzamento-non-ammesso';
  if (r.redirected) return 'reindirizzamento-non-ammesso';
  if (r.url !== undefined && r.url !== url) {
    let u;
    try { u = new URL(r.url); } catch { return 'https-fallito'; }
    if (u.protocol !== 'https:') return 'solo-https';
    return 'reindirizzamento-non-ammesso';
  }
  if (r.status !== 200) return `https-stato-${r.status}`;
  const testo = typeof r.text === 'function' ? await r.text() : r.body;
  return String(testo ?? '').slice(0, 4096).trim() === valoreAtteso(dominio, gettone) ? null : 'well-known-non-corrisponde';
}

/** Lo scaricatore di serie: solo https, nessun reindirizzamento seguito, tetto di tempo. Le prove ne iniettano uno finto. */
export async function scaricaDiSerie(url) {
  if (!url.startsWith('https://')) throw new Error('solo https');
  const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
  return { status: r.status, url: r.url || url, redirected: r.redirected, text: () => r.text() };
}

// ---------------------------------------------------------------- verifica

function dentroLaboratorio(rete, laboratorio) {
  return laboratorio.some((l) => l.fam === rete.fam && rete.prefisso >= l.prefisso && inRete({ fam: rete.fam, n: rete.n }, l));
}

/** Vero solo per una rete dentro le reti private fisse del laboratorio (127.0.0.0/8, ::1, 10.231.78.0/24). 0/0, ::/0, pubbliche: no. */
export function laboratorioAmmesso(rete) {
  try { return dentroLaboratorio(leggiRete(String(rete)), RETI_FISSE_DEL_LABORATORIO.map(leggiRete)); } catch { return false; }
}
for (const r of LABORATORIO_TALOS) if (!laboratorioAmmesso(r)) throw new Error(`TALOS lab range outside the fixed private ranges: ${r}`);

/* Solo ISO 8601 con «Z» o un fuso esplicito ±hh:mm; il conto è in UTC, mai nell'ora locale (giro 2, difetto «b»). 30 febbraio: no. */
const ISO_8601 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2}):(\d{2}))$/;
function tempo(s) {
  const m = typeof s === 'string' ? ISO_8601.exec(s) : null;
  if (!m) return null;
  const [anno, mese, giorno, ore, minuti] = m.slice(1, 6).map(Number);
  const secondi = Number(m[6] ?? 0), segno = m[9], fusoOre = Number(m[10] ?? 0), fusoMin = Number(m[11] ?? 0);
  if (mese < 1 || mese > 12 || ore > 23 || minuti > 59 || secondi > 59 || fusoOre > 23 || fusoMin > 59) return null;
  const ms = Number(`${m[7] ?? ''}000`.slice(0, 3));
  const t = Date.UTC(anno, mese - 1, giorno, ore, minuti, secondi, ms);
  const d = new Date(t);
  if (d.getUTCFullYear() !== anno || d.getUTCMonth() !== mese - 1 || d.getUTCDate() !== giorno) return null;
  return t - (segno === '-' ? -1 : segno === '+' ? 1 : 0) * (fusoOre * 60 + fusoMin) * 60000;
}

function rifiuto(motivo, dettaglio = '') {
  const e = new Error(`Signed scope refused: ${motivo}${dettaglio ? ` (${dettaglio})` : ''}. The scope proxy does not start.`);
  e.motivo = motivo;
  return e;
}

/**
 * Verifica un file d'ambito e torna l'ambito VERIFICATO, l'unico che il proxy accetta. Lancia (con `motivo`) se il file non va.
 * Opzioni del kernel, mai del file: `risolviTxt` e `scarica` (iniettati nelle prove), `ora`, `lavoro` (per il congelamento),
 * `secondaConferma` (`{ gettone }` da `emettiConfermaUmana`, obbligatoria in produzione), `registroGettoni` (Map gettone → dominio).
 * Non c'è un'opzione per saltare la prova, e nemmeno per allargare il laboratorio: `laboratorio` dal chiamante è un rifiuto.
 */
export async function verificaAmbitoFirmato({
  percorso = null, testo = null, chiavePubblica, laboratorio, risolviTxt = (n) => dnsPromesse.resolveTxt(n), scarica = scaricaDiSerie,
  ora = Date.now, lavoro = null, secondaConferma = null, registroGettoni = null,
} = {}) {
  if (laboratorio !== undefined) throw rifiuto('laboratorio-dal-chiamante');
  let grezzo = testo;
  if (grezzo === null && percorso) { try { grezzo = readFileSync(percorso, 'utf8'); } catch { throw rifiuto('file-assente'); } }
  let file;
  try { file = JSON.parse(String(grezzo ?? '')); } catch { throw rifiuto('file-non-valido'); }
  if (!file || typeof file !== 'object' || Array.isArray(file)) throw rifiuto('file-non-valido');
  if (typeof file.signature !== 'string' || !file.signature) throw rifiuto('firma-assente');
  if (!verificaFirmaAmbito(file, chiavePubblica)) throw rifiuto('firma-non-valida');
  const impronta = improntaDelFileAmbito(file);
  if (lavoro !== null) {
    const prima = congelati.get(String(lavoro));
    if (prima && prima !== impronta) throw rifiuto('ambito-cambiato-a-lavoro-avviato', String(lavoro));
  }

  for (const k of Object.keys(file)) if (!CAMPI.has(k)) throw rifiuto('campo-sconosciuto', k);
  if (file.schema !== SCHEMA_AMBITO) throw rifiuto('schema-non-valido');
  if (typeof file.id !== 'string' || !file.id) throw rifiuto('id-assente');
  if (typeof file.produzione !== 'boolean') throw rifiuto('produzione-non-dichiarata');
  if (!Array.isArray(file.porte) || !file.porte.length || !file.porte.every((p) => Number.isInteger(p) && p >= 1 && p <= 65535)) throw rifiuto('porte-non-valide');
  const da = tempo(file.finestra?.da), a = tempo(file.finestra?.a);
  if (da === null || a === null || a <= da || a - da > FINESTRA_MASSIMA_MS) throw rifiuto('finestra-non-valida');
  const adesso = ora();
  if (adesso < da || adesso >= a) throw rifiuto('fuori-finestra');
  if (file.produzione && !consumaConfermaUmana(secondaConferma, impronta)) throw rifiuto('produzione-senza-seconda-conferma');

  const lab = LABORATORIO_TALOS.map(leggiRete);
  const reteLoop = LOOPBACK.map(leggiRete);
  if (!Array.isArray(file.prove)) throw rifiuto('prove-non-valide');
  const prove = new Map();
  const gettoniVisti = new Set();
  for (const p of file.prove) {
    if (!p || typeof p !== 'object') throw rifiuto('prove-non-valide');
    for (const k of Object.keys(p)) if (!CAMPI_PROVA.has(k)) throw rifiuto('campo-sconosciuto', `prove.${k}`);
    const d = normalizzaIP(p.dominio) ? { nome: normalizzaIP(p.dominio).testo } : nomeDaProvare(p.dominio);
    if (d.errore) throw rifiuto(d.errore, String(p.dominio));
    if (!METODI_PROVA.includes(p.metodo)) throw rifiuto('metodo-non-ammesso', String(p.metodo));
    if (!gettoneValido(p.gettone)) throw rifiuto('gettone-non-valido');
    if (gettoniVisti.has(p.gettone)) throw rifiuto('gettone-riusato');
    if (tempo(p.scadenza) === null) throw rifiuto('scadenza-non-valida');
    if (tempo(p.scadenza) - adesso > TETTO_GETTONE_MS) throw rifiuto('scadenza-oltre-il-tetto', String(p.scadenza));
    gettoniVisti.add(p.gettone);
    if (prove.has(d.nome)) throw rifiuto('prova-doppia', d.nome);
    prove.set(d.nome, { ...p, dominio: d.nome, fine: tempo(p.scadenza) });
  }

  if (!Array.isArray(file.bersagli) || !file.bersagli.length) throw rifiuto('bersagli-assenti');
  const nomi = new Map(); // nome → { classe, motivo, prova }
  const reti = []; // { rete, testo, classe, motivo, prova }
  let serveLoopback = false;
  for (const b of file.bersagli) {
    if (!b || typeof b !== 'object') throw rifiuto('bersaglio-non-valido');
    for (const k of Object.keys(b)) if (!CAMPI_BERSAGLIO.has(k)) throw rifiuto('campo-sconosciuto', `bersagli.${k}`);
    if (!CLASSI.includes(b.classe)) throw rifiuto('classe-non-valida', String(b.classe));
    if ((b.host === undefined) === (b.ip === undefined)) throw rifiuto('bersaglio-non-valido', 'host oppure ip');
    if (b.host !== undefined) {
      const d = nomeDaProvare(b.host);
      if (d.errore) throw rifiuto(d.errore, String(b.host));
      if (nomi.has(d.nome)) throw rifiuto('bersaglio-doppio', d.nome);
      nomi.set(d.nome, { classe: b.classe, motivo: null, prova: null, esente: d.nome === 'localhost' });
      if (d.nome === 'localhost' && b.classe !== 'bloccato') serveLoopback = true;
    } else {
      if (String(b.ip).includes('*')) throw rifiuto('jolly-non-ammesso', String(b.ip));
      let rete;
      try { rete = leggiRete(b.ip); } catch { throw rifiuto('ip-non-valido', String(b.ip)); }
      const pieno = rete.fam === 4 ? 32 : 128;
      const inLab = dentroLaboratorio(rete, lab), inLoop = dentroLaboratorio(rete, reteLoop);
      if (rete.prefisso < pieno && !inLab && !inLoop) throw rifiuto(rete.prefisso === 0 ? 'rete-intera' : 'rete-senza-prova', String(b.ip));
      if (inLoop && b.classe !== 'bloccato') serveLoopback = true;
      const testoIP = normalizzaIP(String(b.ip).split('/')[0]).testo;
      /* giro 5 (K3): lo stesso IP (o la stessa rete) scritto in un'altra forma e un doppio, come per i nomi */
      if (reti.some((r) => r.testo === testoIP && r.rete.prefisso === rete.prefisso)) throw rifiuto('bersaglio-doppio', String(b.ip));
      reti.push({ rete, testo: testoIP, classe: b.classe, motivo: null, prova: null, esente: inLab || inLoop });
    }
  }

  // la prova: per ogni bersaglio raggiungibile e non esente, una prova del suo nome ESATTO; se manca o non torna ⇒ «bloccato»
  const controllaProva = async (chiave, voce) => {
    if (voce.classe === 'bloccato' || voce.esente) return;
    const p = prove.get(chiave);
    let motivo = null;
    if (!p) motivo = 'prova-assente';
    else if (registroGettoni instanceof Map && registroGettoni.has(p.gettone) && registroGettoni.get(p.gettone) !== chiave) motivo = 'gettone-di-altro-dominio';
    else if (p.fine <= adesso) motivo = 'gettone-scaduto';
    else motivo = p.metodo === 'dns-txt' ? await provaDns(chiave, p.gettone, risolviTxt) : await provaHttps(chiave, p.gettone, scarica);
    if (motivo) { voce.classe = 'bloccato'; voce.motivo = motivo; } else voce.prova = p;
  };
  for (const [nome, voce] of nomi) await controllaProva(nome, voce);
  for (const voce of reti) await controllaProva(voce.testo, voce);

  if (lavoro !== null) congelati.set(String(lavoro), impronta);
  let cambiato = false;
  const dalDisco = percorso && testo === null ? createHash('sha256').update(grezzo).digest('hex') : null;

  /** Il controllo a ogni richiesta del proxy: finestra, file cambiato, classe, gettone scaduto. `null` se si può andare. */
  function controlla({ nome = null, ip = null, ora: t = ora() } = {}) {
    if (cambiato) return 'ambito-cambiato-a-lavoro-avviato';
    if (dalDisco) {
      let ora2 = null;
      try { ora2 = createHash('sha256').update(readFileSync(percorso, 'utf8')).digest('hex'); } catch { /* sparito = cambiato */ }
      if (ora2 !== dalDisco) { cambiato = true; return 'ambito-cambiato-a-lavoro-avviato'; }
    }
    if (t < da || t >= a) return 'fuori-finestra';
    /* Console Kali giro 5 (verifica K3): TUTTE le voci che contengono l'IP, non la prima del file: un IP bloccato dentro una rete
       attaccabile resta bloccato in ogni ordine (e ::ffff:a.b.c.d arriva qui gia ricondotto all'IPv4) */
    const voci = nome !== null ? [nomi.get(nome)].filter(Boolean) : reti.filter((r) => inRete(ip, r.rete));
    if (!voci.length) return 'fuori-ambito';
    const bloccata = voci.find((v) => v.classe === 'bloccato');
    if (bloccata) return `bersaglio-bloccato${bloccata.motivo ? `:${bloccata.motivo}` : ''}`;
    if (voci.some((v) => v.prova && v.prova.fine <= t)) return 'bersaglio-bloccato:gettone-scaduto';
    return null;
  }

  const raggiungibili = [...nomi].filter(([, v]) => v.classe !== 'bloccato');
  const verificato = Object.freeze({
    id: file.id,
    impronta,
    keyId: file.keyId,
    produzione: file.produzione,
    soloNonDistruttive: file.produzione,
    finestra: Object.freeze({ da: new Date(da).toISOString(), a: new Date(a).toISOString() }),
    perProxy: Object.freeze({
      host: Object.freeze(raggiungibili.map(([n]) => n)),
      ip: Object.freeze(reti.filter((r) => r.classe !== 'bloccato').map((r) => `${r.testo}/${r.rete.prefisso}`)),
      porte: Object.freeze([...file.porte]),
    }),
    laboratorio: Object.freeze([...LABORATORIO_TALOS, ...(serveLoopback ? LOOPBACK : [])]),
    classi: Object.freeze(Object.fromEntries([...[...nomi].map(([n, v]) => [n, v.classe]), ...reti.map((r) => [`${r.testo}/${r.rete.prefisso}`, r.classe])])),
    bloccati: Object.freeze([...[...nomi].filter(([, v]) => v.motivo).map(([n, v]) => ({ bersaglio: n, motivo: v.motivo })),
      ...reti.filter((r) => r.motivo).map((r) => ({ bersaglio: r.testo, motivo: r.motivo }))]),
    classeDi(nome) { return nomi.get(nome)?.classe ?? null; },
    controlla,
  });
  verificati.add(verificato);
  return verificato;
}

/** Vero solo per un oggetto uscito da `verificaAmbitoFirmato` in questo processo. */
export function eAmbitoVerificato(x) {
  return x !== null && typeof x === 'object' && verificati.has(x);
}
