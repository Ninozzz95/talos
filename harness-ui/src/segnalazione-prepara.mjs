/*
 * Riga 86, cura 1, pezzo 2 (giudice 16/12): la segnalazione PUBBLICA del PC la prepara il SERVER, non la finestra.
 *   Il motivo (verifica avversaria R1, R8): la finestra non conosce i valori delle chiavi della persona né TALOS_OFFLINE, quindi una
 *   chiave configurata di forma qualunque (una password usata come chiave di un fornitore) scritta nella descrizione o in un messaggio
 *   dell estratto usciva in chiaro nell indirizzo e nel file, e fuori linea si apriva comunque GitHub. Qui il nucleo comune
 *   (`preparaSegnalazione`) riceve i valori noti, i nomi del PC e lo stato fuori linea; la finestra mostra e usa SOLO ciò che torna.
 * ⛔ Il testo ricevuto non si scrive su disco né nei registri; la risposta non porta mai i valori delle chiavi (controllo finale qui sotto:
 *   se un valore noto comparisse comunque, la risposta è «bloccata», mai il testo).
 * Come Claude Code (CHANGELOG.md:3740, il mascheramento dei segreti nelle trascrizioni condivise) e pi (bug-report.ts:20-47), ma per
 *   VALORE della chiave configurata, non per nome o forma.
 */
import { preparaSegnalazione, TIPI_DI_SEGNALAZIONE, contieneValoreNoto } from './segnalazione-comune.mjs';

export const ROTTA_PREPARA_SEGNALAZIONE = '/api/v1/segnalazione/prepara';
/* titolo 120 e descrizione 4000 nella finestra, diagnostica qualche campo in forma */
export const TETTO_CORPO_SEGNALAZIONE = 256 * 1024;
/*
 * Riga 86, cura 3 (owner 17/12 09:26, «chat in un file sul PC»): la pagina pubblica NON porta più la conversazione. Un client vecchio che
 *   manda ancora `estratto`, `rivela`, `messaggi` o `sessionId` NON riceve un errore: quei campi sono IGNORATI (mai letti). Una
 *   `diagnostica` di testo (client vecchio) vale «nessuna diagnostica»: entra solo l oggetto, filtrato dalla lista chiusa del nucleo.
 */
const CHIAVI_DEL_CORPO = new Set(['tipo', 'titolo', 'descrizione', 'diagnostica']);
const CHIAVI_IGNORATE = new Set(['estratto', 'rivela', 'messaggi', 'sessionId']);
/* i nomi degli stati della finestra: il ripiego su file (troppo lunga per un link) e il fuori linea */
const STATI = Object.freeze({ pronta: 'pronta', bloccata: 'bloccata', 'troppo-lunga': 'ripiego-file', 'solo-file': 'fuori-linea' });

/** Il corpo ammesso; altrimenti QUERY_INVALID con un messaggio che non riporta mai il testo ricevuto. */
export function validaCorpoSegnalazione(corpo) {
  const no = () => { throw Object.assign(new Error('Invalid report body'), { code: 'QUERY_INVALID' }); };
  const testo = (v, max) => typeof v === 'string' && v.length <= max;
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) no();
  for (const k of Object.keys(corpo)) if (!CHIAVI_DEL_CORPO.has(k) && !CHIAVI_IGNORATE.has(k)) no();
  if (!TIPI_DI_SEGNALAZIONE.includes(corpo.tipo) || !testo(corpo.titolo, 500)) no();
  if (corpo.descrizione !== undefined && !testo(corpo.descrizione, 8000)) no();
  const d = corpo.diagnostica;
  const diagnostica = d && typeof d === 'object' && !Array.isArray(d) ? d : null;
  return { tipo: corpo.tipo, titolo: corpo.titolo, descrizione: corpo.descrizione ?? '', diagnostica };
}

/**
 * Ciò che la finestra mostra e usa: `stato` ('pronta' | 'bloccata' | 'ripiego-file' | 'fuori-linea'), `campo` (il NOME del campo
 *   bloccato), `titolo` e `anteprima` (il testo ESATTO che parte), `url` (l unico indirizzo da aprire; null fuori linea), `file`.
 * @param {object} corpo il corpo della richiesta
 * @param {{segretiNoti?:Iterable<string>, codiciNoti?:string[], offline?:boolean, adesso?:Date}} ambiente dal server
 */
export function preparaPerLaFinestra(corpo, { segretiNoti = [], codiciNoti = [], offline = false, adesso } = {}) {
  const c = validaCorpoSegnalazione(corpo);
  const noti = [...segretiNoti].filter((v) => typeof v === 'string' && v !== '');
  const p = preparaSegnalazione({ prodotto: 'desktop', ...c, codiciNoti, segretiNoti: noti, offline: offline === true, adesso });
  const stato = STATI[p.stato] ?? 'bloccata';
  const ferma = (campo) => ({ stato: 'bloccata', campo, titolo: null, anteprima: null, url: null, file: null, avvisi: p.avvisi });
  if (stato === 'bloccata') return { ...ferma(p.bloccoIn[0] ?? null), indice: p.bloccoDove?.[0]?.indice ?? null };
  const titolo = /^# (.*)$/mu.exec(p.anteprima ?? '')?.[1] ?? '';
  const risposta = {
    stato, campo: null, titolo, anteprima: p.anteprima,
    url: stato === 'fuori-linea' ? null : (stato === 'ripiego-file' ? p.urlVuoto : p.url) ?? null,
    file: p.file, avvisi: p.avvisi,
  };
  /* chiusura in difesa: un valore noto nella risposta (in chiaro o codificato nell indirizzo) ⇒ niente testo */
  const tutto = JSON.stringify(risposta);
  const dentro = contieneValoreNoto(tutto, noti) || noti.some((v) => tutto.includes(v) || tutto.includes(encodeURIComponent(v)));
  if (dentro) return ferma(titolo && noti.some((v) => titolo.includes(v)) ? 'titolo' : 'descrizione');
  return risposta;
}
