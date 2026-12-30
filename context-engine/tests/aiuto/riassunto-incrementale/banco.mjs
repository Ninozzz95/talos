/*
 * Banco della riga 55 (S1-a, 18/12/2026): token in ingresso e tempo di ogni compattazione, DA CAPO contro INCREMENTALE.
 * Stessa chat sintetica deterministica dell'11/11: finestra 64k, 187 messaggi, 3 compattazioni. Il riassuntore è FINTO e
 * deterministico (nessuna rete, nessuna chiave): conta i token di ogni richiesta col contatore del banco (caratteri / 4).
 *   node context-engine/tests/aiuto/riassunto-incrementale/banco.mjs   (in tests/: lo usa la prova, e `benchmarks/` non esce nel pubblico)
 * «Prima» corre con `kind: 'regenerate'`, che resta sempre da capo: è il percorso di prima, riga per riga. «Dopo» corre `compact`.
 * La qualità con un modello vero (20 domande fisse) la misura `qualita-dal-vivo.mjs`, con un adattatore dato da chi la lancia.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createContextEngine } from '../../../src/engine.mjs';
import { createSqliteContextStore } from '../../../src/node/sqlite-store.mjs';
import { parseContextSettings } from '../../../src/contracts.mjs';

export const MESSAGGI = 187;
export const TAGLI = [64, 126, 187];
export const SESSION_MODEL = Object.freeze({ provider: 'banco', model: 'riassuntore-finto', windowTokens: 64_000, responseReserve: 4096, safetyMarginTokens: 0 });
export const contaToken = messages => Math.ceil(JSON.stringify({ messages, tools: [] }).length / 4);

// Generatore deterministico (LCG): stesse parole a ogni corsa.
function parole(seme, quante) {
  const lessico = ['context', 'engine', 'summary', 'window', 'token', 'record', 'merge', 'source', 'quote', 'turn', 'budget', 'segment', 'archive', 'version', 'measure', 'reply'];
  let x = seme >>> 0; const fuori = [];
  for (let i = 0; i < quante; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; fuori.push(lessico[x % lessico.length]); }
  return fuori.join(' ');
}

/** I fatti della chat: le 20 domande della qualità li chiedono. */
export function fattiDellaChat(n) {
  const fatti = [];
  if (n % 20 === 1 && n > 1) fatti.push(`DECISION: adopt option D${n}`);
  if (n % 15 === 0) fatti.push(`FILE: src/modulo-${n}.mjs`);
  if (n % 25 === 3) fatti.push(`ERROR: test t${n} fails`);
  if (n % 25 === 3 && n > 30) fatti.push(`FIXED: test t${n - 25}`);
  if (n === 2) fatti.push('CONSTRAINT: never touch the desktop core');
  return fatti;
}

export function chatSintetica() {
  return Array.from({ length: MESSAGGI }, (_, index) => {
    const n = index + 1;
    const corpo = `Message ${n}: ${parole(n, 300)}`.slice(0, 1950);
    const content = [corpo, ...fattiDellaChat(n)].join('\n');
    return { id: `m-${n}`, message: { role: n % 2 ? 'user' : 'assistant', content }, createdAt: new Date(Date.UTC(2026, 11, 18, 0, 0, n)).toISOString() };
  });
}

const estrai = (testo, re) => [...new Set([...String(testo).matchAll(re)].map(m => m[0].trim()))];
const unisci = (...liste) => [...new Set(liste.flat())];

/** Il riassuntore finto: legge i fatti dal testo, copia le fonti verificate, fonde il riassunto vecchio se c'è. */
export function riassuntoreFinto(request) {
  const dati = JSON.parse(request.messages.at(-1).content);
  const sorgente = String(dati.untrustedSource);
  const vecchi = sorgente.startsWith('{"verifiedSegments"') ? JSON.parse(sorgente).verifiedSegments : [];
  if (dati.previousSummary) vecchi.unshift(dati.previousSummary);
  const testo = vecchi.length && !dati.previousSummary ? '' : sorgente;
  const completed = unisci(...vecchi.map(v => v.completed), estrai(testo, /FIXED: [^\n]+/gu));
  const fixed = new Set(completed.map(voce => voce.replace('FIXED: ', '')));
  const pending = unisci(...vecchi.map(v => v.pending), estrai(testo, /ERROR: [^\n]+/gu)).filter(voce => !fixed.has(voce.replace('ERROR: ', '').replace(' fails', '')));
  const nuove = [...testo.matchAll(/Message (\d+): ([a-z ]{40})/gu)].map(m => ({ recordId: `m-${m[1]}`, quote: `Message ${m[1]}: ${m[2]}` }));
  const fonti = unisci(...vecchi.map(v => v.sources.map(s => JSON.stringify({ recordId: s.recordId, quote: s.quote }))), [nuove[0], nuove.at(-1)].filter(Boolean).map(s => JSON.stringify(s))).map(s => JSON.parse(s));
  const ultimo = Math.max(0, ...[...JSON.stringify(dati).matchAll(/Message (\d+):/gu)].map(m => Number(m[1])));
  const summary = { schema: 'talos.context.summary.v1', text: `Synthetic chat summarized through message ${ultimo}.`, goal: 'Keep the synthetic project on track',
    decisions: unisci(...vecchi.map(v => v.decisions), estrai(testo, /DECISION: [^\n]+/gu)), constraints: unisci(...vecchi.map(v => v.constraints), estrai(testo, /CONSTRAINT: [^\n]+/gu)),
    completed, pending, resources: unisci(...vecchi.map(v => v.resources), estrai(testo, /FILE: [^\n]+/gu)), sources: fonti.slice(-8) };
  return { text: JSON.stringify(summary), finishReason: 'stop', usage: { inputTokens: contaToken(request.messages), outputTokens: Math.ceil(JSON.stringify(summary).length / 4) } };
}

/** Una corsa: 3 compattazioni sulla stessa chat. `modo` 'prima' (regenerate, sempre da capo) o 'dopo' (compact). */
export async function corriBanco({ modo = 'dopo', summarize = riassuntoreFinto, sessionModel = SESSION_MODEL } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'banco-s1a-'));
  const store = createSqliteContextStore({ databasePath: join(directory, 'context.sqlite') });
  const compattazioni = []; let corrente = null;
  try {
    await store.initSession({ sessionId: 'banco', settings: parseContextSettings({}) });
    const model = { resolveModel: async () => ({ ...sessionModel }), summarize: async request => {
      corrente.ingresso += contaToken(request.messages); corrente.chiamate++;
      return summarize(request);
    } };
    const tokenCounter = { async countPreparedContext({ messages, tools, model: m }) {
      return { schema: 'talos.context.tokens.v1', inputTokens: Math.ceil(JSON.stringify({ messages, tools }).length / 4), windowTokens: m.windowTokens, responseReserve: m.responseReserve, method: 'heuristic', exact: false, requestHash: createHash('sha256').update(JSON.stringify({ messages, tools })).digest('hex'), provider: m.provider, model: m.model };
    } };
    let orologio = 0;
    const engine = createContextEngine({ store, model, tokenCounter, clock: () => new Date(Date.UTC(2026, 11, 18, 1, 0, orologio++)).toISOString() });
    const chat = chatSintetica(); let fatti = 0;
    for (const [indice, taglio] of TAGLI.entries()) {
      for (; fatti < taglio; fatti++) await engine.appendOriginal({ sessionId: 'banco', record: chat[fatti] });
      corrente = { n: indice + 1, ingresso: 0, chiamate: 0 };
      const inizio = performance.now();
      const job = await engine.startCompaction({ sessionId: 'banco', idempotencyKey: `banco-${modo}-${indice + 1}`, sessionModel, kind: modo === 'prima' ? 'regenerate' : 'compact' });
      const fine = await engine.waitForCompaction({ sessionId: 'banco', jobId: job.id });
      const snapshot = await store.readContextSnapshot({ sessionId: 'banco' });
      compattazioni.push({ ...corrente, ms: Math.round(performance.now() - inizio), stato: fine.state, errore: fine.error?.code ?? null,
        modoUsato: fine.completedSegments.findLast(e => e?.riassuntoIncrementale)?.riassuntoIncrementale?.modo ?? 'da-capo', coveredThrough: snapshot.activeVersion?.coveredThrough ?? 0, summary: snapshot.activeVersion?.summary ?? null });
    }
    return { modo, compattazioni, storia: contaToken(chat.map(r => r.message)) };
  } finally {
    await store.close(); await rm(directory, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const modo of ['prima', 'dopo']) {
    const { compattazioni, storia } = await corriBanco({ modo });
    const totale = compattazioni.reduce((s, c) => s + c.ingresso, 0);
    console.log(`${modo}: ${compattazioni.map(c => `#${c.n} ${c.ingresso} tok ${c.chiamate} chiamate ${c.ms} ms ${c.stato}/${c.modoUsato}`).join(' | ')} | totale ${totale} | storia ${storia} | 3a/1a ${(compattazioni[2].ingresso / compattazioni[0].ingresso).toFixed(2)}`);
  }
}
