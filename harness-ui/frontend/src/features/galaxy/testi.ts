/*
 * Galaxy V2, le frasi di stato (bozzetto ufficiale `fraseStato` :2565, `testoMotivo` :2551, `durata` :2558, `frase` :3051): uguali in mappa,
 * coda, pannello e barra (Hermes `session-status-dot.tsx:117-119`). Funzioni pure: il traduttore arriva da chi chiama (`t` di lingua.js), così le
 * prove le leggono nelle due lingue senza pagina. ⛔ Niente numeri inventati: senza un'ora vera la frase dice lo stato e basta.
 */
import type { CorpoGalaxy } from './modello.ts';
import type { Motivo, StatoGalaxy } from './stati.ts';

export type Traduci = (chiave: string, valori?: Readonly<Record<string, string | number>>) => string;

const CHIAVE_STATO: Readonly<Record<StatoGalaxy, string>> = Object.freeze({
  serve: 'stServe', errore: 'stErrore', lavoro: 'stLavoro', agenti: 'stAgenti', muta: 'stMuta', pausa: 'stPausa', interrotta: 'stInterrotta',
  fermata: 'stFermata', nuova: 'stNuova', finita: 'stFinita', arrivo: 'stArrivo',
});
const CHIAVE_DESCR: Readonly<Record<StatoGalaxy, string>> = Object.freeze({
  serve: 'dsServe', errore: 'dsErrore', lavoro: 'dsLavoro', agenti: 'dsAgenti', muta: 'dsMuta', pausa: 'dsPausa', interrotta: 'dsInterrotta',
  fermata: 'dsFermata', nuova: 'dsNuova', finita: 'dsFinita', arrivo: 'dsArrivo',
});
const CHIAVE_MOTIVO: Readonly<Record<Motivo['tipo'], string>> = Object.freeze({ permesso: 'motPermesso', domanda: 'motDomanda', piano: 'motPiano', mcp: 'motMcp', agente: 'motAgente' });

export const tg = (t: Traduci): Traduci => (k, v) => t(`galaxy.${k}`, v);
export const nomeStato = (t: Traduci, st: StatoGalaxy): string => tg(t)(CHIAVE_STATO[st] ?? 'stFinita');
export const descrizioneStato = (t: Traduci, st: StatoGalaxy): string => tg(t)(CHIAVE_DESCR[st] ?? 'dsFinita');
export const breveMotivo = (t: Traduci, m: Motivo | null): string => (m ? tg(t)(CHIAVE_MOTIVO[m.tipo]) : '');

/** Una durata breve: secondi, minuti, ore (uguale nelle due lingue, come il bozzetto). */
export function durata(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000)); if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60); if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h`;
}

/** Il motivo in una riga: attrezzo e oggetto di un permesso, la frase di una domanda; per un agente, il suo nome e il motivo dentro. */
export function testoMotivo(t: Traduci, m: Motivo | null): string {
  if (!m) return '';
  if (m.tipo === 'permesso') return m.attrezzo && m.cosa ? tg(t)('permOn', { a: m.attrezzo, c: m.cosa }) : (m.attrezzo ?? m.cosa ?? '');
  if (m.tipo === 'domanda') return m.testo ?? '';
  if (m.tipo === 'agente') { const dentro = testoMotivo(t, m.dentro); return [m.figlia, dentro].filter(Boolean).join(', '); }
  return '';
}
/** Il motivo per intero: «Permesso: Bash su npm test». */
export const motivoIntero = (t: Traduci, m: Motivo | null): string => { const b = breveMotivo(t, m); const d = testoMotivo(t, m); return d ? `${b}: ${d}` : b; };

/** La frase di stato breve di un corpo. */
export function fraseStato(t: Traduci, c: Pick<CorpoGalaxy, 'stato' | 'motivo' | 'da' | 'figlie'>, ora: number): string {
  const T = tg(t); const st = c.stato; const da = c.da === null ? null : durata(ora - c.da);
  if (st === 'serve') { const b = breveMotivo(t, c.motivo); return b ? `${nomeStato(t, st)}: ${b.toLocaleLowerCase()}` : nomeStato(t, st); }
  if (st === 'lavoro') return da ? `${nomeStato(t, st)} ${T('sinceT', { t: da })}` : nomeStato(t, st);
  if (st === 'agenti') { const n = c.figlie.filter((f) => f.stato === 'lavoro' || f.stato === 'agenti' || f.stato === 'muta').length; return n ? (n === 1 ? T('agentsWorkingOne') : T('agentsWorkingMany', { n })) : nomeStato(t, st); }
  if (st === 'muta') return da ? T('silentFor', { t: da }) : nomeStato(t, st);
  return da ? `${nomeStato(t, st)}, ${T('agoT', { t: da })}` : nomeStato(t, st);
}

/** Il riassunto della barra in alto: chi ti serve, chi lavora, gli errori; «niente ti aspetta» solo se l'elenco ha risposto. */
export function riassunto(t: Traduci, conti: Partial<Record<StatoGalaxy, number>>, errore: boolean): string[] {
  const T = tg(t); if (errore) return [T('cantTell')];
  const parti: string[] = []; const serve = conti.serve ?? 0; const lav = (conti.lavoro ?? 0) + (conti.agenti ?? 0) + (conti.muta ?? 0); const err = conti.errore ?? 0;
  if (serve) parti.push(serve === 1 ? T('serveOne') : T('serveMany', { n: serve }));
  if (lav) parti.push(T('workingN', { n: lav }));
  if (err) parti.push(err === 1 ? T('errorOne') : T('errorMany', { n: err }));
  return parti.length ? parti : [T('nothingWaits')];
}
