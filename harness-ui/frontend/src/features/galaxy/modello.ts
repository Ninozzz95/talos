/*
 * Galaxy V2, il modello (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 1): dall'elenco delle sessioni ai sistemi (progetti), ai corpi
 * (sessioni radice) e alle lune (discendenti). Funzione pura, niente tela: la disposizione è il lotto 3.
 * ⛔ «Niente funzioni finte» (`cielo-dati.js:5`): un dato che manca resta null (token, da quando), mai uno zero inventato.
 * ⛔ Posizioni ferme (`cielo-dati.js:6`): l'ordine dei sistemi si ricorda fra una lettura e l'altra (`ordinePrecedente`), così una
 *   sessione che nasce, o una che sparisce, non sposta i sistemi che ci sono già.
 * Gli ingressi (la classe di `statoBoard`, i token di `usageDellaSessione`) arrivano da fuori: gli stessi della Bacheca, e il file
 * resta tipato senza importare moduli JavaScript.
 */
import { motivoDa, statoDaChiave, statoMostrato } from './stati.ts';
import type { AttesaDellElenco, Motivo, StatoConMotivo, StatoDellaFiglia, StatoGalaxy } from './stati.ts';

/** I campi dell'elenco (`session-registry.mjs` `elenca`) che il modello legge; il resto passa com'è nel corpo. */
export interface SessioneElenco extends AttesaDellElenco {
  sessionId: string; nome?: string | null; taskId?: string | null; taskDelega?: string | null; padreId?: string | null;
  progetto?: string | null; cartella?: { nome?: string | null } | null; modello?: string | null;
  avviataAlle?: string | null; inizioGiroAlle?: string | null; fineGiroAlle?: string | null; ultimaRispostaAlle?: string | null;
  ultimoEventoAlle?: string | number | null; inAttesaApprovazioneDalle?: number | null; discendentiAlLavoro?: number;
}
export interface Ingressi {
  /** la classe di `statoBoard(s).chiave` (board.js) */
  chiaveDi(s: SessioneElenco): string;
  /** i token della conversazione (`usageDellaSessione`), null se non misurati */
  tokenDi(s: SessioneElenco): number | null;
}
export interface Automazione { nome?: string | null; titolo?: string | null; attiva?: boolean; prossimaEsecuzione?: string | null }
export interface OpzioniModello {
  adesso: number; automazioni?: readonly unknown[] | null; cartelle?: Readonly<Record<string, string | null>>;
  ordinePrecedente?: ReadonlyMap<string, number>;
}
export interface LunaGalaxy { id: string; nome: string | null; stato: StatoGalaxy; motivo: Motivo | null }
export interface CorpoGalaxy {
  id: string; titolo: string; stato: StatoGalaxy; motivo: Motivo | null; statoProprio: StatoGalaxy; token: number | null; fattore: number;
  nata: number | null; da: number | null; modello: string | null; figlie: LunaGalaxy[]; sessione: SessioneElenco;
}
export interface SistemaGalaxy {
  chiave: string; nome: string | null; libere: boolean; nata: number | null; ordine: number; corpi: CorpoGalaxy[]; token: number | null;
  conti: Partial<Record<StatoGalaxy, number>>;
}
export interface CometaGalaxy { nome: string; tra: number; verso: string; stato: 'arrivo' }
export interface ModelloGalaxy {
  sistemi: SistemaGalaxy[]; tiServe: CorpoGalaxy[]; comete: CometaGalaxy[]; conti: Partial<Record<StatoGalaxy, number>>;
  /** da ridare alla lettura dopo come `ordinePrecedente`: tiene anche i posti dei sistemi spariti */
  ordine: ReadonlyMap<string, number>;
}

/** La scala delle grandezze (bozzetto `TOK` :1210, `fattoreTok` :1212): mille token = la più piccola, un milione = la più grande. */
export const TOK = Object.freeze({ fMin: 0.5, fMax: 1.75 });
/** Ogni dieci volte un passo uguale. Senza misura la grandezza minima (aggancio B6); «ti serve» non scende sotto la media (aggancio B5). */
export function fattoreToken(tok: number | null | undefined, stato: StatoGalaxy): number {
  const k = typeof tok === 'number' && Number.isFinite(tok) ? Math.max(0, Math.min(1, (Math.log10(Math.max(1, tok)) - 3) / 3)) : 0;
  const f = TOK.fMin + (TOK.fMax - TOK.fMin) * k;
  return stato === 'serve' ? Math.max(1, f) : f;
}

const nomeDaPercorso = (p: string): string => p.split(/[\\/]/u).filter(Boolean).pop() ?? p;
/** Il sistema: il progetto, poi la cartella (come `cielo-dati.js` `stellaDi`). Senza niente, null = «Chat libere». */
export function sistemaDi(s: Partial<SessioneElenco>, cartelle: Readonly<Record<string, string | null>> = {}): string | null {
  if (typeof s.progetto === 'string' && s.progetto) return s.progetto;
  if (typeof s.cartella?.nome === 'string' && s.cartella.nome) return s.cartella.nome;
  const percorso = typeof s.sessionId === 'string' ? cartelle[s.sessionId] : null;
  return typeof percorso === 'string' && percorso ? nomeDaPercorso(percorso) : null;
}
const CHIAVE_LIBERE = '\u0000libere';
const chiaveDelSistema = (nome: string | null): string => (nome === null ? CHIAVE_LIBERE : `p:${nome}`);

const ora = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : Number.NaN;
  return Number.isFinite(n) ? n : null;
};
const VIVI: ReadonlySet<StatoGalaxy> = new Set(['lavoro', 'agenti', 'muta']);
const CHIUSI: ReadonlySet<StatoGalaxy> = new Set(['finita', 'errore', 'fermata', 'pausa', 'interrotta']);
/** Da quando la sessione è nello stato che si vede: solo da un'ora vera, altrimenti null. */
function daQuando(s: SessioneElenco, stato: StatoGalaxy): number | null {
  if (stato === 'serve') return ora(s.inAttesaApprovazioneDalle) ?? ora(s.ultimoEventoAlle);
  if (VIVI.has(stato)) return ora(s.inizioGiroAlle);
  if (CHIUSI.has(stato)) return ora(s.fineGiroAlle) ?? ora(s.ultimaRispostaAlle);
  if (stato === 'nuova') return ora(s.avviataAlle);
  return null;
}

const valida = (s: unknown): s is SessioneElenco => !!s && typeof s === 'object' && typeof (s as SessioneElenco).sessionId === 'string' && (s as SessioneElenco).sessionId.length > 0;
const contaStati = (corpi: readonly CorpoGalaxy[], conti: Partial<Record<StatoGalaxy, number>> = {}): Partial<Record<StatoGalaxy, number>> => {
  for (const c of corpi) conti[c.stato] = (conti[c.stato] ?? 0) + 1;
  return conti;
};

/** La radice di una discendente, risalendo i padri con un tetto di passi: una catena rotta o in tondo resta un pianeta. */
function radiceDi(s: SessioneElenco, perId: ReadonlyMap<string, SessioneElenco>): SessioneElenco {
  let radice = s; const visti = new Set<string>([s.sessionId]);
  for (let passi = 0; passi < 64 && typeof radice.padreId === 'string'; passi += 1) {
    const padre = perId.get(radice.padreId);
    if (!padre) return radice; // la catena finisce fuori dall'elenco: la radice è l'ultima che c'è
    if (visti.has(padre.sessionId)) return s; // in tondo: nessuna è radice, ognuna resta un pianeta
    visti.add(padre.sessionId); radice = padre;
  }
  return radice;
}

function comete(automazioni: readonly unknown[] | null | undefined, sistemi: readonly SistemaGalaxy[], adesso: number): CometaGalaxy[] {
  if (!Array.isArray(automazioni) || sistemi.length === 0) return [];
  return (automazioni as unknown[]).filter((a): a is Automazione => !!a && typeof a === 'object')
    .flatMap((a) => { const quando = ora(a.prossimaEsecuzione); return a.attiva !== false && quando !== null && quando > adesso ? [{ a, quando }] : []; })
    .slice(0, 8)
    .map(({ a, quando }, i) => ({ nome: a.nome || a.titolo || '', tra: quando - adesso, verso: sistemi[i % sistemi.length]?.chiave ?? '', stato: 'arrivo' as const }));
}

/** Dall'elenco al modello. `adesso` serve a «muta» e alle comete; nient'altro legge l'orologio. */
export function costruisciModello(sessioni: readonly unknown[] | null | undefined, ingressi: Ingressi, opzioni: OpzioniModello): ModelloGalaxy {
  const { adesso, cartelle = {}, ordinePrecedente } = opzioni;
  const elenco = Array.isArray(sessioni) ? (sessioni as unknown[]).filter(valida) : [];
  const perId = new Map(elenco.map((s) => [s.sessionId, s]));
  const propri = new Map<string, StatoConMotivo>();
  for (const s of elenco) propri.set(s.sessionId, { stato: statoDaChiave(ingressi.chiaveDi(s), { adesso, ultimoEventoAlle: ora(s.ultimoEventoAlle) }), motivo: motivoDa(s) });
  const lune = new Map<string, LunaGalaxy[]>();
  const radici: SessioneElenco[] = [];
  for (const s of elenco) {
    const radice = radiceDi(s, perId);
    if (radice === s) { radici.push(s); continue; }
    const proprio = propri.get(s.sessionId) as StatoConMotivo;
    const luna = { id: s.sessionId, nome: s.taskDelega || s.nome || null, stato: proprio.stato, motivo: proprio.motivo };
    const gia = lune.get(radice.sessionId);
    if (gia) gia.push(luna); else lune.set(radice.sessionId, [luna]);
  }
  const gruppi = new Map<string, { nome: string | null; corpi: CorpoGalaxy[] }>();
  for (const s of radici) {
    const figlie = lune.get(s.sessionId) ?? [];
    const proprio = propri.get(s.sessionId) as StatoConMotivo;
    const visto = statoMostrato(proprio, figlie as StatoDellaFiglia[], Number(s.discendentiAlLavoro) > 0);
    const token = ingressi.tokenDi(s);
    const misurato = typeof token === 'number' && Number.isFinite(token) ? token : null;
    const corpo: CorpoGalaxy = {
      id: s.sessionId, titolo: s.nome || s.taskId || '', stato: visto.stato, motivo: visto.motivo, statoProprio: proprio.stato, token: misurato,
      fattore: fattoreToken(misurato, visto.stato), nata: ora(s.avviataAlle), da: daQuando(s, visto.stato), modello: s.modello ?? null, figlie, sessione: s,
    };
    const nome = sistemaDi(s, cartelle); const chiave = chiaveDelSistema(nome);
    const gruppo = gruppi.get(chiave);
    if (gruppo) gruppo.corpi.push(corpo); else gruppi.set(chiave, { nome, corpi: [corpo] });
  }
  const nascita = (corpi: readonly CorpoGalaxy[]): number | null => corpi.reduce<number | null>((m, c) => (c.nata === null ? m : m === null ? c.nata : Math.min(m, c.nata)), null);
  const nuovi = [...gruppi.entries()].map(([chiave, g]) => ({ chiave, ...g, nata: nascita(g.corpi) }))
    .sort((a, b) => (a.nata ?? Infinity) - (b.nata ?? Infinity) || String(a.nome).localeCompare(String(b.nome)));
  const ordine = new Map(ordinePrecedente ?? []);
  let prossimo = ordine.size ? Math.max(...ordine.values()) + 1 : 0;
  for (const g of nuovi) if (!ordine.has(g.chiave)) ordine.set(g.chiave, prossimo++);
  const sistemi: SistemaGalaxy[] = nuovi.map((g) => ({
    chiave: g.chiave, nome: g.nome, libere: g.nome === null, nata: g.nata, ordine: ordine.get(g.chiave) as number, corpi: g.corpi,
    token: g.corpi.reduce<number | null>((n, c) => (c.token === null ? n : (n ?? 0) + c.token), null), conti: contaStati(g.corpi),
  })).sort((a, b) => a.ordine - b.ordine);
  const tutti = sistemi.flatMap((s) => s.corpi);
  const tiServe = tutti.filter((c) => c.stato === 'serve').sort((a, b) => (a.da ?? Infinity) - (b.da ?? Infinity) || a.id.localeCompare(b.id));
  return { sistemi, tiServe, comete: comete(opzioni.automazioni, sistemi, adesso), conti: contaStati(tutti), ordine };
}
