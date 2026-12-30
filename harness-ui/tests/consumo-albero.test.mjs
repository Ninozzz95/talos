// Riga 89: one usage count for the list, the report, the foot and the goal, sub-agents included at every depth, each one once.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { attendiScritture } from '../src/session-store.mjs';
import * as statoObiettivo from '../src/obiettivo/stato.mjs';
import { conStore, passo, registroAGiri, riavvia, righeDelGiornale } from './aiuto/banco-obiettivo.mjs';

const albero = () => import('../src/consumo-albero.mjs'); // inside each test: the registry tests stay red on their own, not for the import
const fornitore = (ingresso, usciti) => ({ type: 'CUSTOM', name: 'consumo-fornitore', value: { tipo: 'consumo-fornitore', provider: 'anthropic', model: 'claude',
  usage: { prompt_tokens: ingresso, completion_tokens: usciti }, esito: 'completato' } });
const servizio = (ingresso, usciti) => ({ type: 'CUSTOM', name: 'consumo-di-servizio', value: { tipo: 'consumo-di-servizio', motivo: 'sommario', provider: 'anthropic', model: 'claude',
  usage: { prompt_tokens: ingresso, completion_tokens: usciti } } });
const totaleDelGiro = (ingresso, usciti, cached) => ({ type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: { prompt_tokens: ingresso, completion_tokens: usciti, cached_tokens: cached, giri: 1 } }] });
/** What a run leaves in the journal: the provider rows and the run total. */
const speso = (ingresso, usciti, cached = 0) => [fornitore(ingresso, usciti), totaleDelGiro(ingresso, usciti, cached)];

function salva(cartellaStore, sessionId, { padreId = null, livello = 0, minuto = 0, eventi = [], consegna = `Compito ${sessionId}`, taskId } = {}) {
  let sequenza = 0;
  const evento = (e) => ({ ...e, _sequenza: ++sequenza });
  const righe = [
    { tipo: 'intestazione', schema: 1, sessionId, taskId: taskId ?? (padreId ? `delega:${padreId}` : 'libero:consumo'), cartella: cartellaStore,
      task: { consegna, consegnaCorta: sessionId }, comandoProva: null, forkDa: null, avviataAlle: new Date(Date.UTC(2026, 0, 1, 9, minuto)).toISOString(),
      modello: 'z-ai/glm-5.3-flash', modelloPlanner: null, reasoning: 'medium', mobile: false, permessi: 'Full access', permessiPerAttrezzo: null, padreId,
      profonditaDelega: livello, provider: 'cloud', runtimeId: null, modelId: 'z-ai/glm-5.3-flash', fallbackConsent: false, cartellaGiaScelta: true },
    evento({ type: 'RunStarted', threadId: sessionId, runId: 'r1' }),
    ...eventi.map(evento),
    evento({ type: 'RunFinished', threadId: sessionId, runId: 'r1', result: { detto: 'fatto' } }),
  ];
  writeFileSync(join(cartellaStore, `${sessionId}.jsonl`), righe.map((r) => `${JSON.stringify(r)}\n`).join(''), 'utf8');
}
/** Mother 1010 + service 6, child 220 + service 3, grandchild 33: 1272 in all, 256 from two sub-agents. */
function famiglia(cartellaStore) {
  salva(cartellaStore, 'madre', { eventi: [...speso(1000, 10, 400), servizio(5, 1)] });
  salva(cartellaStore, 'figlia', { padreId: 'madre', livello: 1, minuto: 1, consegna: 'parola-segretissima', eventi: [...speso(200, 20, 50), servizio(2, 1)] });
  salva(cartellaStore, 'nipote', { padreId: 'figlia', livello: 2, minuto: 2, eventi: speso(30, 3, 7) });
}
const DISCENDENTI = { numero: 2, prompt: 232, completion: 24, cached: 57 };
const riga = (b, id) => b.registro.elenca().find((s) => s.sessionId === id);
const propria = (s) => (s.usageSessione?.prompt_tokens ?? 0) + (s.usageSessione?.completion_tokens ?? 0) + (s.servizio?.prompt_tokens ?? 0) + (s.servizio?.completion_tokens ?? 0);
const inTutto = (s) => propria(s) + s.discendenti.prompt + s.discendenti.completion;
const complessivo = (r) => r.complessivo.prompt + r.complessivo.completion;
const eliminate = (cartellaStore, id) => righeDelGiornale(cartellaStore, id).filter((r) => r.tipo === 'figlia-eliminata');
async function aspetta(condizione, cosa) {
  const fino = Date.now() + 60_000;
  while (Date.now() < fino) { if (condizione()) return; await new Promise((r) => setTimeout(r, 5)); }
  assert.fail(`never happened: ${cosa}`);
}

test('ALBERO-1: mother, child and grandchild: the list and the report give the same number, and the own usage is untouched', async (t) => conStore(t, async (cartellaStore) => {
  famiglia(cartellaStore);
  const b = await riavvia(cartellaStore);
  const madre = riga(b, 'madre');
  assert.deepEqual(madre.discendenti, DISCENDENTI);
  assert.deepEqual(riga(b, 'figlia').discendenti, { numero: 1, prompt: 30, completion: 3, cached: 7 });
  assert.deepEqual(riga(b, 'nipote').discendenti, { numero: 0, prompt: 0, completion: 0, cached: 0 });
  assert.equal(madre.usageSessione.prompt_tokens, 1000, 'own usage: Costs and Projects already sum every row');
  assert.equal(b.registro.elenca().reduce((n, s) => n + propria(s), 0), 1272, 'the sum of the rows stays the spend of the family');
  const r = b.registro.rapportoConsumo('madre');
  assert.equal(inTutto(madre), 1272);
  assert.equal(complessivo(r), 1272);
  assert.deepEqual(r.discendenti, DISCENDENTI);
}));

test('ALBERO-2: the deleted middle child leaves one row with ids and numbers only: same total, after a restart too', async (t) => conStore(t, async (cartellaStore) => {
  famiglia(cartellaStore);
  let b = await riavvia(cartellaStore);
  assert.equal((await b.registro.elimina('figlia')).ok, true);
  const uguale = (dove) => {
    assert.deepEqual(riga(b, 'madre').discendenti, DISCENDENTI, dove);
    assert.equal(complessivo(b.registro.rapportoConsumo('madre')), 1272, dove);
  };
  uguale('just deleted');
  assert.deepEqual(b.registro.rapportoConsumo('madre').sottoAgenti.elenco.map((f) => f.id), ['nipote'], 'the grandchild is still reached');
  b = await riavvia(cartellaStore);
  uguale('after a restart');
  const righe = eliminate(cartellaStore, 'madre');
  assert.equal(righe.length, 1);
  assert.deepEqual(Object.keys(righe[0]).sort(), ['consumo', 'id', 'padreId', 'tipo']);
  assert.deepEqual({ id: righe[0].id, padreId: righe[0].padreId }, { id: 'figlia', padreId: 'madre' });
  assert.ok(Object.values(righe[0].consumo).every(Number.isSafeInteger), 'numbers only');
  assert.ok(!readFileSync(join(cartellaStore, 'madre.jsonl'), 'utf8').includes('parola-segretissima'), 'no text of the deleted chat');
  // the grandchild, whose parent is already gone, leaves its usage to the nearest living session above
  assert.equal((await b.registro.elimina('nipote')).ok, true);
  uguale('grandchild deleted after its parent');
  b = await riavvia(cartellaStore);
  uguale('restart after both');
}));

test('ALBERO-3: grandchild first, then child: what the child held goes up to the mother', async (t) => conStore(t, async (cartellaStore) => {
  famiglia(cartellaStore);
  let b = await riavvia(cartellaStore);
  await b.registro.elimina('nipote');
  await b.registro.elimina('figlia');
  assert.deepEqual(riga(b, 'madre').discendenti, DISCENDENTI);
  b = await riavvia(cartellaStore);
  assert.deepEqual(riga(b, 'madre').discendenti, DISCENDENTI);
}));

test('ALBERO-4: a failed deletion leaves no row and the same total', async (t) => conStore(t, async (cartellaStore) => {
  famiglia(cartellaStore);
  const b = await riavvia(cartellaStore, { eliminaSessionePersistitaFn: async () => { throw new Error('disk busy'); } });
  await assert.rejects(b.registro.elimina('figlia'), /disk busy/u);
  await attendiScritture({ cartellaStore });
  assert.deepEqual(eliminate(cartellaStore, 'madre'), []);
  assert.deepEqual(riga(b, 'madre').discendenti, DISCENDENTI);
}));

test('ALBERO-5: parents in a loop end, in the list, the report and the goal count', async (t) => conStore(t, async (cartellaStore) => {
  salva(cartellaStore, 'a', { padreId: 'b', livello: 1, eventi: speso(10, 0) });
  salva(cartellaStore, 'b', { padreId: 'a', livello: 1, minuto: 1, eventi: speso(20, 0) });
  salva(cartellaStore, 'c', { padreId: 'b', livello: 2, minuto: 2, eventi: speso(5, 0) });
  const b = await riavvia(cartellaStore);
  assert.equal(riga(b, 'b').discendenti.prompt, 5, 'outside the loop everything is still counted');
  assert.equal(b.registro.rapportoConsumo('b').discendenti.prompt, 5, 'the same number in the report');
  const { tokenDeiDiscendenti } = await albero();
  const sessioni = new Map([['x', { padreId: 'y', eventi: [fornitore(1, 0)] }], ['y', { padreId: 'x', eventi: [fornitore(2, 0)] }], ['z', { padreId: 'z', eventi: [fornitore(4, 0)] }]]);
  assert.equal(tokenDeiDiscendenti(sessioni, 'x'), 2);
  assert.equal(tokenDeiDiscendenti(sessioni, 'z'), 0, 'its own parent');
}));

test('ALBERO-6: 500 children and a chain of 500: one pass over the list', async () => {
  const { conDiscendenti } = await albero();
  for (const padreDi of [() => 'madre', (i) => (i === 0 ? 'madre' : `f${i - 1}`)]) {
    let letture = 0;
    const sessioni = new Map([['madre', { eventi: [] }]]);
    for (let i = 0; i < 500; i += 1) sessioni.set(`f${i}`, { get padreId() { letture += 1; return padreDi(i); }, eventi: [] });
    const righe = [...sessioni.keys()].map((sessionId) => ({ sessionId, usageSessione: { prompt_tokens: 2, completion_tokens: 1, cached_tokens: null }, servizio: null }));
    const esito = righe.map(conDiscendenti(sessioni));
    assert.deepEqual(esito[0].discendenti, { numero: 500, prompt: 1000, completion: 500, cached: 0 });
    assert.ok(letture <= 1000, `one pass: ${letture} reads of the parent for 500 children`);
  }
});

test('ALBERO-7: the refuter is a sub-agent in the list, but never in the goal count (its tokens come back on their own)', async () => {
  const { conDiscendenti, tokenDeiDiscendenti, rigaFigliaEliminata } = await albero();
  const refuter = { padreId: 'm', taskId: 'confutatore:m', eventi: [fornitore(900, 9)] };
  const sessioni = new Map([['m', { eventi: [] }], ['f', { padreId: 'm', taskId: 'delega:m', eventi: [fornitore(40, 2)] }], ['r', refuter]]);
  assert.equal(tokenDeiDiscendenti(sessioni, 'm'), 42);
  const righe = [...sessioni.keys()].map((sessionId) => ({ sessionId, usageSessione: { prompt_tokens: 1, completion_tokens: 1 }, servizio: null }));
  assert.equal(righe.map(conDiscendenti(sessioni))[0].discendenti.numero, 2);
  assert.equal(rigaFigliaEliminata('r', refuter, () => null).consumo.token, 0, 'a deleted refuter does not enter the goal count');
});

test('ALBERO-8: a goal already active before this version starts from now, without the past spend', async () => {
  const { contoDelGiro, conSegnalibro } = await albero();
  const madre = { sessionId: 'm', eventi: [{ type: 'RunStarted' }, fornitore(10, 1)], obiettivo: { id: 'o', ciclo: { giri: 3, token: 99, senzaProgresso: 0 } } };
  const figlia = { padreId: 'm', eventi: [fornitore(5000, 0)] };
  const sessioni = new Map([['m', madre], ['f', figlia]]);
  assert.deepEqual(contoDelGiro(madre, sessioni), { token: 11, scritture: 0, discendenti: 5000 });
  madre.obiettivo = conSegnalibro(madre.obiettivo, sessioni, 'm');
  assert.equal(madre.obiettivo.tokenDiscendenti, 5000);
  figlia.eventi.push(fornitore(70, 0));
  assert.deepEqual(contoDelGiro(madre, sessioni), { token: 81, scritture: 0, discendenti: 5070 });
  assert.deepEqual(contoDelGiro(madre, sessioni, { ripresa: true }), { token: 0, scritture: 0, discendenti: undefined }, 'a resume leaves them to the next turn');
  assert.equal(conSegnalibro(null, sessioni, 'm'), null);
});

test('ALBERO-9: the bookmark is outside `ciclo` and checked; an old goal without it is still valid', () => {
  const adesso = '2026-12-23T00:00:00.000Z';
  const o = statoObiettivo.nuovoObiettivo({ testo: 'goal', id: 'ob-00000001', adesso, dallaPersona: true });
  const obiettivo = o.obiettivo ?? o;
  assert.doesNotThrow(() => statoObiettivo.rigaObiettivo(obiettivo), 'without the field');
  const con = statoObiettivo.conCiclo(obiettivo, { giri: 1, token: 7, senzaProgresso: 0 }, { adesso, discendenti: 7 }).obiettivo;
  assert.deepEqual(con.ciclo, { giri: 1, token: 7, senzaProgresso: 0 });
  assert.equal(con.tokenDiscendenti, 7);
  assert.equal(statoObiettivo.obiettivoValido(con), true);
  for (const guasto of [-1, 1.5, '7', null]) assert.equal(statoObiettivo.obiettivoValido({ ...con, tokenDiscendenti: guasto }), false, String(guasto));
});

const fine = [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }];
const CONTRATTO = { criteri: [{ testo: 'runs npm test', verifica: { tipo: 'comando', comando: 'npm test' } }] };
async function conObiettivo(cartellaStore, tetti) {
  famiglia(cartellaStore);
  const b = registroAGiri(cartellaStore, { permessoDelMotoreFn: async () => ({ consentito: true }), programmaTrovatoFn: async () => true,
    eseguiComandoDellaProvaFn: async () => ({ codice: 1, enforcement: 'none' }), ...(tetti ? { tettiCicloObiettivo: tetti } : {}) });
  await b.registro.ripristina();
  assert.equal((await b.registro.impostaObiettivo('madre', 'fix the tests', CONTRATTO)).ok, true);
  b.registro.resume('madre', 'lavora');
  await aspetta(() => b.giri.length === 1, 'the turn of the mother');
  b.registro.resume('figlia', 'aiuta');
  await aspetta(() => b.giri.length === 2, 'the turn of the child');
  return { ...b, stato: () => b.registro.statoObiettivo('madre').obiettivo, madre: b.giri[0], figlia: b.giri[1] };
}

/** The turns the goal started by itself. */
const delCiclo = (b) => b.giri.filter((g) => g !== b.madre && g !== b.figlia && g.input.task?.origine === 'obiettivo');

test('ALBERO-10:the goal counts its sub-agents from its start, and a child that ends after the turn once', async (t) => conStore(t, async (cartellaStore) => {
  const b = await conObiettivo(cartellaStore);
  b.madre.input.onEvento(fornitore(100, 0));
  b.madre.concludi(fine);
  await passo();
  assert.equal(b.stato().ciclo, undefined, 'a child still at work in the folder: the check waits (G3-REV-05)');
  b.figlia.input.onEvento(fornitore(700, 0)); // spent after the turn of the mother is over
  b.figlia.concludi(fine);
  await aspetta(() => delCiclo(b).length === 1, 'the goal starts again');
  assert.deepEqual(b.stato().ciclo, { giri: 1, token: 800, senzaProgresso: b.stato().ciclo.senzaProgresso }, 'the turn and its child, not what was spent before the goal');
  const prima = b.giri.length;
  b.registro.resume('figlia', 'ancora');
  await aspetta(() => b.giri.length === prima + 1, 'the second turn of the child');
  b.giri[prima].input.onEvento(fornitore(50, 0));
  b.giri[prima].concludi(fine);
  await passo();
  delCiclo(b)[0].concludi(fine);
  await aspetta(() => b.stato().ciclo.giri === 2, 'second turn');
  assert.equal(b.stato().ciclo.token, 850, 'only the new 50');
}));

test('ALBERO-11: with a token ceiling the goal stops on the spend of its sub-agents', async (t) => conStore(t, async (cartellaStore) => {
  const b = await conObiettivo(cartellaStore, { giri: 50, token: 500 });
  b.madre.input.onEvento(fornitore(100, 0));
  b.figlia.input.onEvento(fornitore(700, 0));
  b.madre.concludi(fine);
  await passo();
  b.figlia.concludi(fine);
  await aspetta(() => b.stato().stato === 'tetto' || delCiclo(b).length > 0, 'the decision after the turn');
  assert.equal(b.stato().stato, 'tetto');
  assert.deepEqual(b.stato().motivo, { tipo: 'token' });
}));

test('ALBERO-12: a journal with a row and a goal field the reader does not know still opens, as an older version opens ours', async (t) => conStore(t, async (cartellaStore) => {
  famiglia(cartellaStore);
  const { obiettivo } = statoObiettivo.nuovoObiettivo({ testo: 'goal', id: 'ob-00000001', adesso: '2026-12-23T00:00:00.000Z', dallaPersona: true });
  assert.equal(statoObiettivo.obiettivoValido({ ...obiettivo, campoDelFuturo: 9 }), true, 'an unknown field does not make the goal invalid');
  const righe = [{ tipo: 'riga-del-futuro', id: 'x', consumo: { prompt: 5 } }, { tipo: 'figlia-eliminata', id: 7, padreId: null, consumo: 'broken' },
    { tipo: 'obiettivo', obiettivo: { ...obiettivo, tokenDiscendenti: 256, campoDelFuturo: 9 } }];
  appendFileSync(join(cartellaStore, 'madre.jsonl'), righe.map((r) => `${JSON.stringify(r)}\n`).join(''), 'utf8');
  const b = await riavvia(cartellaStore);
  assert.deepEqual(riga(b, 'madre').discendenti, DISCENDENTI, 'neither the unknown row nor the broken one counts');
  assert.equal(complessivo(b.registro.rapportoConsumo('madre')), 1272);
  assert.equal(b.registro.statoObiettivo('madre').obiettivo.testo, 'goal');
  assert.equal(b.registro.statoObiettivo('madre').obiettivo.tokenDiscendenti, 256);
}));

test('ALBERO-13: a goal without a contract saves the bookmark too: a sub-agent is counted once', async (t) => conStore(t, async (cartellaStore) => {
  famiglia(cartellaStore);
  const b = registroAGiri(cartellaStore, { chiediAlModelloUnaVoltaFn: async () => JSON.stringify({ verdicts: [{ id: 'obiettivo', verdict: 'no', reason: 'not yet' }] }) });
  await b.registro.ripristina();
  await b.registro.impostaObiettivo('madre', 'fix the tests');
  const ciclo = () => b.registro.statoObiettivo('madre').obiettivo.ciclo;
  for (const id of ['madre', 'figlia']) b.registro.resume(id, 'lavora');
  await aspetta(() => b.giri.length === 2, 'both turns');
  for (const [i, token] of [[1, 700], [0, 100]]) { b.giri[i].input.onEvento(fornitore(token, 0)); b.giri[i].concludi(fine); await passo(); }
  await aspetta(() => b.giri.length === 3, 'the goal starts again');
  assert.equal(ciclo().token, 800);
  b.giri[2].concludi(fine);
  await aspetta(() => ciclo().giri === 2, 'second turn');
  assert.equal(ciclo().token, 800, 'the 700 of the child are not counted again');
}));
