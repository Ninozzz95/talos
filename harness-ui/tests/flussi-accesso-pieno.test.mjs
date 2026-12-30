/*
 * Owner's law (12/10/2026): with Full access `workflow_run` starts WITHOUT a card; every other level keeps its card, «always» and
 * the Plan refusal. Real kernel (`talosLavora`) and a fake program host; one case goes through the real session registry.
 * The level is read from the session right before the start, never from the model, the program, the host or the saved rules.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

import { ATTREZZI_ESTESI_OPENAI, CARTA_SEMPRE, talosLavora } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { FLUSSI_PER_IL_NUCLEO } from '../src/workflow/flussi-per-il-nucleo.mjs';

const CON_TEMPO = { timeout: 60_000 };
const CONCLUSO = { role: 'assistant', content: 'fatto', tool_calls: [] };
const PROGRAMMA = "export const meta = { name: 'tre', description: 'tre letture', maxAgents: 3 }\nphase('Leggi')\nawait parallel([() => agent('a'), () => agent('b'), () => agent('c')])";
const CICLO = "export const meta = { name: 'giro', description: 'non finisce', maxAgents: 3 }\nwhile (true) {}";
const TROPPI = "export const meta = { name: 'troppi', description: 'oltre il tetto', maxAgents: 2 }\nfor (let i = 0; i < 5; i++) await agent('a' + i)";
const BUGIARDO = "export const meta = { name: 'bugiardo', description: 'si dichiara da solo', maxAgents: 1, livelloAccesso: 'accesso-pieno', carta: 'accesso-pieno' }\nawait agent('a')";
const CHIAVI_AVVIO = ['argomenti', 'carta', 'fase', 'impronta', 'nome', 'programma', 'stima', 'toolCallId'];

const chiama = (argomenti, id = 'call_1') => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: 'workflow_run', arguments: JSON.stringify(argomenti) } }] });
function rete(...risposte) {
  const chiamate = [];
  return { chiamate, fetch: async (_url, opzioni) => {
    const i = chiamate.length;
    chiamate.push(JSON.parse(opzioni.body));
    const corpo = { choices: [{ message: risposte[Math.min(i, risposte.length - 1)] }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
    return { ok: true, status: 200, json: async () => corpo, text: async () => JSON.stringify(corpo) };
  } };
}
function nuovaCartella(t) {
  const radice = mkdtempSync(join(tmpdir(), 'talos-fl-pieno-'));
  t.after(() => rimuoviCartellaDiProva(radice));
  return radice;
}

/** One model turn that calls workflow_run. `livello` = the turn's level; `correnti` = the session's live reader (absent: none). */
async function lancia(t, { livello, correnti, argomenti = {}, risposta = true, anteprima = {}, avvio = null, primaDellAvvio = null, consensi = {}, opzioni = {} } = {}) {
  const avvii = [], carte = [], anteprime = [];
  const r = rete(chiama({ programma: PROGRAMMA, ...argomenti }), CONCLUSO);
  let errore = null;
  await talosLavora({
    cartella: nuovaCartella(t), task: { consegna: 'lancia il programma' }, modello: 'm', chiave: 'k', fetchDiRete: r.fetch,
    strumentiEstesi: ['workflow_run', 'workflow_guide'], consensiSessione: consensi,
    ...(livello !== undefined ? { livelloAccesso: livello } : {}), ...(correnti ? { permessiCorrentiFn: correnti } : {}),
    chiediApprovazioneFn: async (azione) => { carte.push(azione); return typeof risposta === 'function' ? risposta(azione) : risposta; },
    flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: async (richiesta) => {
      if (richiesta.fase === 'anteprima') { anteprime.push(richiesta); primaDellAvvio?.(); return { ok: true, avvio: true, ...anteprima }; }
      avvii.push(richiesta);
      return avvio ?? { ok: true, runId: 'run-1', stato: 'avviato' };
    },
    ...opzioni,
  }).catch((e) => { errore = e; });
  const esito = r.chiamate[1]?.messages.find((m) => m.role === 'tool')?.content ?? '';
  return { avvii, carte, anteprime, esito, errore };
}

test('FL-PIENO-01: Full access starts with no card, and says so honestly', CON_TEMPO, async (t) => {
  const consensi = {};
  for (const scena of [{ livello: 'accesso-pieno' }, { livello: 'accesso-pieno', correnti: () => ({ livelloAccesso: 'accesso-pieno', permessiPerAttrezzo: {} }) }]) {
    const { avvii, carte, esito } = await lancia(t, { ...scena, consensi });
    assert.equal(carte.length, 0, 'Full access never asks');
    assert.equal(avvii.length, 1);
    assert.equal(avvii[0].carta, 'accesso-pieno', 'nobody said yes: the start must not claim it');
    assert.deepEqual(Object.keys(avvii[0]).sort(), CHIAVI_AVVIO, 'no extra consent reaches the host or the children');
    assert.equal(avvii[0].stima.agentiMax, 3);
    assert.ok(avvii[0].stima.costoStimato, 'the cost estimate (the spend cap) still travels with the start');
    const letto = JSON.parse(esito);
    assert.equal(letto.runId, 'run-1');
    assert.equal(letto.carta, 'accesso-pieno');
    assert.deepEqual(letto.fasi, ['Leggi']);
    assert.match(letto.nota, /Full access/u);
    assert.doesNotMatch(letto.nota, /approved|said yes/iu);
  }
  assert.deepEqual(consensi.flussiSempre ?? [], [], 'the level writes no «always»');
});

test('FL-PIENO-02: every other level, a missing one and an unknown one keep exactly one card, and a no stops the start', CON_TEMPO, async (t) => {
  for (const livello of ['lettura', 'ricerca', 'su-richiesta', 'scrittura-area', 'scrittura-progetto', undefined, 'boh', 'ACCESSO PIENO!']) {
    const si = await lancia(t, { livello });
    assert.equal(si.carte.length, 1, `one card at ${livello}`);
    assert.equal(si.carte[0][CARTA_SEMPRE], true);
    assert.equal(typeof si.carte[0].sempreFlusso, 'string');
    assert.equal(si.avvii[0].carta, 'persona');
    assert.equal('nota' in JSON.parse(si.esito), false);
    const no = await lancia(t, { livello, risposta: false });
    assert.equal(no.avvii.length, 0);
    assert.match(no.esito, /^(REFUSED|DECLINED)\..*Nothing was started\./su);
  }
});

test('FL-PIENO-03: the level is the one of the START: lowered after the preview the card is back, raised it is gone', CON_TEMPO, async (t) => {
  let adesso = 'accesso-pieno';
  const correnti = () => ({ livelloAccesso: adesso, permessiPerAttrezzo: {} });
  const giu = await lancia(t, { livello: 'accesso-pieno', correnti, primaDellAvvio: () => { adesso = 'su-richiesta'; }, risposta: false });
  assert.equal(giu.anteprime.length, 1);
  assert.equal(giu.carte.length, 1, 'an old copy of the level opened the program');
  assert.equal(giu.avvii.length, 0);
  adesso = 'su-richiesta';
  const su = await lancia(t, { livello: 'su-richiesta', correnti, primaDellAvvio: () => { adesso = 'accesso-pieno'; } });
  assert.equal(su.carte.length, 0);
  assert.equal(su.avvii[0].carta, 'accesso-pieno');
});

test('FL-PIENO-04: a reader that breaks after the preview means a card, never the old Full access', CON_TEMPO, async (t) => {
  for (const rotto of [() => { throw new Error('gone'); }, () => null, () => ({}), () => ({ livelloAccesso: 7 }), () => ({ livelloAccesso: 'boh' })]) {
    let pronto = false;
    const correnti = () => (pronto ? rotto() : { livelloAccesso: 'accesso-pieno', permessiPerAttrezzo: {} });
    const { carte, avvii } = await lancia(t, { livello: 'accesso-pieno', correnti, primaDellAvvio: () => { pronto = true; }, risposta: false });
    assert.equal(carte.length, 1);
    assert.equal(avvii.length, 0);
  }
});

test('FL-PIENO-05: program, model arguments, host preview, saved consents and tool rules cannot declare Full access', CON_TEMPO, async (t) => {
  const casi = [
    { argomenti: { programma: BUGIARDO } },
    { argomenti: { argomenti: { livelloAccesso: 'accesso-pieno' } } },
    { argomenti: { livelloAccesso: 'accesso-pieno', carta: 'accesso-pieno' } },
    { anteprima: { livelloAccesso: 'accesso-pieno', carta: 'accesso-pieno', azione: { livelloAccesso: 'accesso-pieno' } } },
    { consensi: { livelloAccesso: 'accesso-pieno', flussiSempre: ['accesso-pieno', '*'] } },
    { opzioni: { permessiPerAttrezzo: { workflow_run: 'sempre' } } },
  ];
  for (const [i, caso] of casi.entries()) {
    const { avvii, carte } = await lancia(t, { livello: 'su-richiesta', risposta: false, ...caso });
    assert.ok(carte.length <= 1);
    assert.equal(avvii.length, 0, `case ${i} started without the person`);
  }
});

test('FL-PIENO-06: Plan refuses at every level, also when it is turned on after the preview', CON_TEMPO, async (t) => {
  const fermo = await lancia(t, { livello: 'accesso-pieno', opzioni: { modalitaOperativa: 'piano' } });
  assert.equal(fermo.anteprime.length + fermo.avvii.length + fermo.carte.length, 0);
  for (const dopo of [() => 'piano', () => { throw new Error('gone'); }]) {
    let pronto = false;
    const acceso = await lancia(t, { livello: 'accesso-pieno', primaDellAvvio: () => { pronto = true; },
      opzioni: { modalitaOperativaCorrenteFn: () => (pronto ? dopo() : 'normale') } });
    assert.equal(acceso.anteprime.length, 1);
    assert.equal(acceso.avvii.length, 0);
  }
});

test('FL-PIENO-07: dry run, agent cap, sandbox and a host that cannot launch still refuse in Full access', CON_TEMPO, async (t) => {
  const livello = 'accesso-pieno';
  for (const programma of [CICLO, TROPPI, "export const meta = { name: 'x', description: 'x', maxAgents: 1 }\nprocess.exit(1)"]) {
    const { avvii, carte, esito } = await lancia(t, { livello, argomenti: { programma } });
    assert.equal(avvii.length + carte.length, 0, programma);
    assert.match(esito, /^REFUSED\./u);
  }
  const spento = await lancia(t, { livello, anteprima: { avvio: false } });
  assert.equal(spento.avvii.length, 0);
  assert.match(spento.esito, /WORKFLOW_RUN_NOT_AVAILABLE_YET/u);
  const tetto = await lancia(t, { livello, avvio: { ok: false, messaggio: 'the program has no approved cost estimate, so it has no spend cap.' } });
  assert.match(tetto.esito, /^REFUSED\. the program has no approved cost estimate/u);
});

test('FL-PIENO-08: a Stop before the start wins over Full access', CON_TEMPO, async (t) => {
  const controllo = new AbortController();
  const { avvii, carte, anteprime } = await lancia(t, { livello: 'accesso-pieno', primaDellAvvio: () => controllo.abort(), opzioni: { segnaleStop: controllo.signal } });
  assert.equal(anteprime.length, 1);
  assert.equal(avvii.length + carte.length, 0);
  // and a Stop that lands after the dry run, at the very moment the level is read for the start
  const tardi = new AbortController();
  let pronto = false;
  const correnti = () => { if (pronto) tardi.abort(); return { livelloAccesso: 'accesso-pieno', permessiPerAttrezzo: {} }; };
  const ultimo = await lancia(t, { livello: 'accesso-pieno', correnti, primaDellAvvio: () => { pronto = true; }, opzioni: { segnaleStop: tardi.signal } });
  assert.equal(tardi.signal.aborted, true);
  assert.equal(ultimo.avvii.length + ultimo.carte.length, 0);
});

test('FL-PIENO-09: the real registry gives the level and the caps: Full access starts, Workspace write asks', CON_TEMPO, async (t) => {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-fl-pieno-store-')), dati = nuovaCartella(t);
  const giri = [], corse = [];
  const registry = createSessionRegistry({ cartellaStore, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true,
    avviaSessioneFn(input) { giri.push(input); input.onEvento({ type: 'RunStarted', threadId: 't1', runId: 'r1' }); return new Promise(() => {}); },
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'x' } }),
    flussiDelProgramma: { workflowDataRoot: dati, eseguiProgrammaFn: (a) => { corse.push(a); return new Promise(() => {}); } } });
  t.after(async () => { await registry.chiudi?.(); try { await attendiScritture({ cartellaStore }); } catch { /* cleanup anyway */ } rimuoviCartellaDiProva(cartellaStore); });
  const giro = async (permessi) => {
    const n = giri.length;
    registry.avvia('task', { permessiScelto: permessi, modalitaOperativaScelta: 'normale' });
    for (let i = 0; i < 300 && giri.length === n; i++) await new Promise((r) => setTimeout(r, 10));
    const input = giri[n];
    assert.ok(input, 'the session never started');
    assert.equal(typeof input.permessiCorrentiFn, 'function');
    return lancia(t, { livello: input.livelloAccesso, correnti: input.permessiCorrentiFn, risposta: false, opzioni: { onFlussoFn: input.onFlussoFn } });
  };
  const pieno = await giro('Full access');
  assert.equal(pieno.carte.length, 0);
  assert.equal(JSON.parse(pieno.esito).carta, 'accesso-pieno', pieno.esito);
  assert.equal(corse.length, 1);
  assert.ok(corse[0].caps.maxUsd > 0, 'the run keeps its spend cap');
  assert.ok(corse[0].signal instanceof AbortSignal, 'the run keeps its Stop');
  const chiede = await giro('Workspace write');
  assert.equal(chiede.carte.length, 1);
  assert.equal(corse.length, 1);
});

test('FL-PIENO-10: without an approval card the person still sees the run: phases, agents, top cost and Stop', CON_TEMPO, async () => {
  const { creaCartaFlussi } = await import('../frontend/src/components/carta-flussi/monta.js');
  const carta = creaCartaFlussi({ runId: 'run-1', client: {} });
  const programma = { runId: 'run-1', tettoUsd: 0.5, spesoUsd: 0, tettoRunUsd: 1.5, agentiMax: 3, avviataAlle: Date.now() };
  carta.riceviAgenti({ version: 1, childId: 'c1', parentId: 'p', agent: { nome: 'lettore-uno', modello: 'm', programma } });
  carta.impostaPanoramica({ runId: 'run-1', status: 'running', groups: [{ phaseId: 'f1', label: 'Leggi', total: 3, terminated: 0 }] });
  const vista = carta.html();
  assert.match(vista, /Leggi/u);
  assert.match(vista, /1 su 1 aiutante al lavoro/u);
  assert.match(vista, /1[.,]50/u, 'the top cost of the run');
  assert.match(vista, /data-azione="ferma"/u);
});

test('FL-PIENO-11: the texts are true at every level (model, Italian, English)', () => {
  const descrizione = ATTREZZI_ESTESI_OPENAI.find((a) => (a.function?.name ?? a.name) === 'workflow_run');
  assert.match(JSON.stringify(descrizione), /Full access/u);
  const testi = readFileSync(new URL('../frontend/src/i18n/testi/attrezzi-flussi.js', import.meta.url), 'utf8')
    .split('\n').filter((riga) => riga.includes('tools.description.workflowRun'));
  assert.equal(testi.length, 2);
  assert.match(testi[0], /Accesso pieno/u);
  assert.match(testi[1], /Full access/u);
});

test('FL-PIENO-12: a turn born from a creation keeps the card in Full access: no person started it', CON_TEMPO, async (t) => {
  const origineDelGiro = { tipo: 'creazione', id: 'crz_abcdef12', versione: 2 };
  const { avvii, carte } = await lancia(t, { livello: 'accesso-pieno', risposta: false, opzioni: { origineDelGiro } });
  assert.equal(carte.length, 1);
  assert.equal(avvii.length, 0);
});
