/*
 * Riga 86, cura 3, pezzo 3 (owner 17/12, «chat in un file sul PC»): la conversazione NON entra mai nella pagina pubblica. Su richiesta
 *   della finestra (un clic della persona; nessuno strumento del modello arriva qui) il server scrive la conversazione della sessione
 *   corrente in un file Markdown nella cartella «segnalazioni» dello store dei dati di TALOS, mai nel progetto; la persona lo rilegge e,
 *   se vuole, lo allega da sé alla issue.
 * Il file: nome con data e ora (mai il titolo della sessione né il nome dell utente), in testa l avviso che contiene la conversazione
 *   intera, tetto 5 MB con il troncamento DICHIARATO in testa (si tengono i messaggi più recenti).
 * Come gemini-cli (bugCommand.ts:85-93: la storia della chat esportata in un file locale, la persona la allega se vuole) e Hermes
 *   (debug_summary.py:5-7: il resoconto pubblico da una lista chiusa, il resto solo in un deposito privato).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { SEGRETO_OSCURATO } from './forme-di-segreto.mjs';
import { normalizzaTesto, ripulisciTestoComune } from './segnalazione-comune.mjs';
import { nomiPrivatiDellaMacchina } from './segnalazione-problema.mjs';

export const ROTTA_CONVERSAZIONE_SEGNALAZIONE = '/api/v1/segnalazione/conversazione';
export const TETTO_CORPO_CONVERSAZIONE = 1024;
export const TETTO_FILE_CONVERSAZIONE = 5 * 1024 * 1024;
export const CARTELLA_DELLE_SEGNALAZIONI = 'segnalazioni';
export const AVVISO_DEL_FILE = Object.freeze({
  it: 'Questo file contiene la tua conversazione per intero: può contenere dati riservati. Le chiavi riconosciute sono state coperte (anche email, telefoni e nomi del computer), ma non è una garanzia. Allegalo solo se vuoi, dopo averlo riletto.',
  en: 'This file contains your whole conversation: it may hold private data. The keys it recognised have been covered (emails, phone numbers and computer names too), but that is not a guarantee. Attach it only if you want to, after reading it again.',
});
const TESTI = Object.freeze({
  it: { titolo: 'Conversazione di TALOS', persona: 'Tu', modello: 'TALOS', troncata: (t, n) => `Troncata al tetto di 5 MB: tenuti gli ultimi ${t} messaggi su ${n}.`, vuota: '(nessun messaggio)' },
  en: { titolo: 'TALOS conversation', persona: 'You', modello: 'TALOS', troncata: (t, n) => `Truncated at the 5 MB cap: kept the last ${t} of ${n} messages.`, vuota: '(no messages)' },
});

/** Il corpo ammesso: `sessionId` (obbligatorio) e `lingua` ('it' | 'en'); qualunque altra chiave ⇒ QUERY_INVALID. */
export function validaCorpoConversazione(corpo) {
  const no = () => { throw Object.assign(new Error('Invalid conversation request'), { code: 'QUERY_INVALID' }); };
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) no();
  for (const k of Object.keys(corpo)) if (k !== 'sessionId' && k !== 'lingua') no();
  if (typeof corpo.sessionId !== 'string' || corpo.sessionId === '' || corpo.sessionId.length > 200) no();
  if (corpo.lingua !== undefined && corpo.lingua !== 'it' && corpo.lingua !== 'en') no();
  return { sessionId: corpo.sessionId, lingua: corpo.lingua === 'en' ? 'en' : 'it' };
}

/** Riga 137: la maschera della segnalazione pubblica, sul messaggio intero e prima del tetto; i percorsi restano, e un testo dove non trova
 *  nulla torna com'era. Una parola oltre i 2.000 caratteri si copre tutta: lì le forme costano il quadrato della lunghezza. */
function copri(testo) {
  const prima = normalizzaTesto(testo.replace(/[\p{L}\p{N}._%+-]{2000,}/gu, SEGRETO_OSCURATO));
  const dopo = ripulisciTestoComune(prima, { nomi: nomiPrivatiDellaMacchina(), percorsi: true });
  return dopo === normalizzaTesto(testo) ? testo : dopo;
}

/** I messaggi della persona e del modello, in ordine, dagli eventi della sessione esportata (stessa lettura del vecchio estratto). */
export function messaggiDellaConversazione(esportato) {
  const eventi = Array.isArray(esportato?.eventi) ? esportato.eventi : [];
  const messaggi = [];
  const inCorso = new Map();
  const persona = (input) => {
    if (!input || typeof input !== 'object' || input.autore !== 'persona') return null;
    if (typeof input.bolla?.testo === 'string') return input.bolla.testo;
    return typeof input.consegna === 'string' ? input.consegna : null;
  };
  for (const e of eventi) {
    if (e?.type === 'RunStarted' || e?.type === 'QueuedMessageDelivered') {
      const testo = e.type === 'RunStarted' ? persona(e.input) : (typeof e.testo === 'string' ? persona({ ...e, consegna: e.testo }) : null);
      if (typeof testo === 'string' && testo.trim()) messaggi.push({ ruolo: 'user', testo: testo.trim() });
    } else if (e?.type === 'TextMessageContent' && typeof e.delta === 'string' && !Object.hasOwn(e, 'deltaChiave')) {
      let m = inCorso.get(e.messageId);
      if (!m) { m = { ruolo: 'assistant', testo: '' }; inCorso.set(e.messageId, m); messaggi.push(m); }
      m.testo += e.delta;
    } else if (e?.type === 'TextMessageEnd') inCorso.delete(e.messageId);
  }
  return messaggi.map((m) => ({ ruolo: m.ruolo, testo: copri(m.testo.trim()) })).filter((m) => m.testo !== '');
}

const due = (n) => String(n).padStart(2, '0');
/** `talos-conversazione-AAAA-MM-GG-HHMMSS-mmm.md`: solo data e ora (coi millisecondi, cura 029), mai titolo né nome dell utente. */
export function nomeDelFileConversazione(adesso) {
  const d = adesso instanceof Date && !Number.isNaN(adesso.getTime()) ? adesso : new Date();
  return `talos-conversazione-${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}-${due(d.getHours())}${due(d.getMinutes())}${due(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}.md`;
}

/** Il testo del file, entro `tetto` byte: si tengono i messaggi più recenti e il taglio si dichiara in testa. */
export function componiFileConversazione(messaggi, { lingua = 'it', tetto = TETTO_FILE_CONVERSAZIONE } = {}) {
  const t = TESTI[lingua] ?? TESTI.it;
  const blocco = (m) => `## ${m.ruolo === 'user' ? t.persona : t.modello}\n\n${m.testo}\n`;
  const testa = (nota) => `# ${t.titolo}\n\n> ${AVVISO_DEL_FILE[lingua] ?? AVVISO_DEL_FILE.it}\n${nota ? `>\n> ${nota}\n` : ''}\n`;
  const byte = (s) => Buffer.byteLength(s, 'utf8');
  const blocchi = messaggi.map(blocco);
  const intero = testa('') + (blocchi.length ? blocchi.join('\n') : `${t.vuota}\n`);
  if (byte(intero) <= tetto) return { testo: intero, troncata: false, tenuti: messaggi.length, totali: messaggi.length };
  /* si tengono gli ultimi messaggi che entrano, con la nota del taglio (la nota più lunga possibile già contata) */
  const spazio = tetto - byte(testa(t.troncata(messaggi.length, messaggi.length)));
  const tenuti = [];
  let usati = 0;
  for (let i = blocchi.length - 1; i >= 0; i -= 1) {
    const b = byte(blocchi[i]) + 1;
    if (usati + b > spazio) {
      if (!tenuti.length) { // anche l ultimo da solo non entra: se ne tiene la coda, intera nei caratteri
        const ottetti = Buffer.from(blocchi[i], 'utf8');
        let da = Math.max(0, ottetti.length - Math.max(0, spazio - 1));
        while ((ottetti[da] & 0xC0) === 0x80) da += 1; // mai a metà di un carattere
        tenuti.unshift(ottetti.toString('utf8', da));
      }
      break;
    }
    tenuti.unshift(blocchi[i]);
    usati += b;
  }
  const testo = testa(t.troncata(tenuti.length, messaggi.length)) + tenuti.join('\n');
  return { testo, troncata: true, tenuti: tenuti.length, totali: messaggi.length };
}

/**
 * Scrive il file nella cartella delle segnalazioni e ne rende il percorso. Solo dentro `cartella` (controllo finale sul percorso).
 * @param {{cartella:string, esportato:object, lingua?:'it'|'en', adesso?:Date, tetto?:number}} ingresso
 */
export function scriviConversazione({ cartella, esportato, lingua = 'it', adesso, tetto = TETTO_FILE_CONVERSAZIONE }) {
  if (typeof cartella !== 'string' || cartella === '') throw Object.assign(new Error('Report folder not available'), { code: 'NOT_FOUND' });
  const radice = resolve(cartella);
  const messaggi = messaggiDellaConversazione(esportato);
  const { testo, troncata, tenuti, totali } = componiFileConversazione(messaggi, { lingua, tetto });
  const nome = nomeDelFileConversazione(adesso);
  mkdirSync(radice, { recursive: true });
  /* cura 029: mai sovrascrivere; se il nome c e gia (due clic nello stesso millisecondo) il suffisso -2, -3 */
  let percorso = null;
  for (let n = 1; n <= 100 && percorso === null; n += 1) {
    const candidato = resolve(radice, n === 1 ? nome : nome.replace(/\.md$/u, `-${n}.md`));
    if (!candidato.startsWith(radice + sep)) throw Object.assign(new Error('Report path outside the folder'), { code: 'QUERY_INVALID' });
    try { writeFileSync(candidato, testo, { encoding: 'utf8', mode: 0o600, flag: 'wx' }); percorso = candidato; } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  }
  if (percorso === null) throw Object.assign(new Error('Too many report files with the same name'), { code: 'QUERY_INVALID' });
  return { percorso, byte: Buffer.byteLength(testo, 'utf8'), troncata, messaggi: tenuti, totali };
}

/** La cartella delle segnalazioni nello store dei dati di TALOS; null senza store. */
export const cartellaDelleSegnalazioni = (cartellaStore) => (typeof cartellaStore === 'string' && cartellaStore !== '' ? join(cartellaStore, CARTELLA_DELLE_SEGNALAZIONI) : null);
