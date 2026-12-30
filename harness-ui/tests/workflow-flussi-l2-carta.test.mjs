/*
 * G1 flussi, lotto L2, pezzo (d2) — `workflow_run` nel NUCLEO vero (`talosLavora`): giro a secco nel recinto, UNA carta dalla strada
 * che esiste già (`verificaAzioneAutomazione`), «sempre» legato a impronta + cartella + tetti approvati, avvio all'ospite finto.
 * Un caso per ognuna delle condizioni del giudice (DECISIONE-GIUDICE-2026-12-17-L2-FLUSSI): 1 «sempre», 2 i figli tengono le loro
 * carte, 3 un ciclo infinito finisce in un rifiuto, 4 il Piano rifiuta anche il rilancio; più il contratto §1 (cosa restituisce).
 * Il collegamento del server (creaHostDelegato/eseguiProgramma) e il registro che scrive il «sempre» sono del pezzo (d3).
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

import { CARTA_SEMPRE, talosLavora } from '../src/kernel/talosHarness.mjs';
import { chiaveSempreFlusso, sempreCopreFlusso } from '../src/workflow/flussi-sempre.mjs';
import { improntaProgramma } from '../src/workflow/flussi-prova.mjs';
import { FLUSSI_PER_IL_NUCLEO } from '../src/workflow/flussi-per-il-nucleo.mjs';

const TASK = { consegna: 'lancia il programma delle tre letture' };
const CONCLUSO = { role: 'assistant', content: 'fatto', tool_calls: [] };
const chiama = (argomenti, id = 'call_1') => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: 'workflow_run', arguments: JSON.stringify(argomenti) } }] });
const PROGRAMMA = "export const meta = { name: 'tre', description: 'tre letture', maxAgents: 3 }\nphase('Leggi')\nawait parallel([() => agent('a'), () => agent('b'), () => agent('c')])";
const CICLO = "export const meta = { name: 'giro', description: 'non finisce', maxAgents: 3 }\nwhile (true) {}";

function nuovaCartella(t) {
  const radice = mkdtempSync(join(tmpdir(), 'talos-fl2d-'));
  t.after(() => rimuoviCartellaDiProva(radice));
  return radice;
}
function rete(...risposte) {
  const chiamate = [];
  return {
    chiamate,
    fetch: async (_url, opzioni) => {
      const i = chiamate.length;
      chiamate.push({ corpo: JSON.parse(opzioni.body) });
      const corpo = { choices: [{ message: risposte[Math.min(i, risposte.length - 1)] }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
      return { ok: true, status: 200, json: async () => corpo, text: async () => JSON.stringify(corpo) };
    },
  };
}
const esitoDelTool = (r) => r.chiamate[1].corpo.messages.find((m) => m.role === 'tool')?.content ?? '';

/* L'ospite finto: anteprima che sa avviare, avvio che dà un runId. `prezzo` = la stima per agente dell'ospite (il modello che userà). */
function ospite({ prezzo = null, avvio = true } = {}) {
  const visti = [];
  const fn = async (richiesta) => {
    visti.push(richiesta);
    if (richiesta.fase === 'anteprima') {
      const p = typeof prezzo === 'function' ? prezzo(richiesta) : prezzo;
      return { ok: true, avvio, azione: { nome: richiesta.nome ?? 'tre' }, ...(p !== null ? { stimaPerAgenteUsd: p } : {}) };
    }
    if (richiesta.fase === 'avvio') return { ok: true, runId: `run-${visti.length}`, stato: 'avviato' };
    return { ok: false, messaggio: 'unexpected phase' };
  };
  return { visti, fn };
}
/* Il canale delle carte finto: «sempre» fa ciò che farà il registro (d3), scrive la chiave che la carta porta nei consensi. */
function carte(consensi, risposta = 'si') {
  const viste = [];
  const fn = async (azione) => {
    viste.push(azione);
    if (risposta === 'sempre' && typeof azione.sempreFlusso === 'string') consensi.flussiSempre = [...(consensi.flussiSempre ?? []), azione.sempreFlusso];
    return risposta !== 'no';
  };
  return { viste, fn };
}
async function lancia({ cartella, consensi, ospiteFn, chiediFn, argomenti = {}, opzioni = {} }) {
  const r = rete(chiama({ programma: PROGRAMMA, ...argomenti }), CONCLUSO);
  await talosLavora({ cartella, task: TASK, modello: 'm', chiave: 'k', fetchDiRete: r.fetch, strumentiEstesi: ['workflow_run', 'workflow_guide'],
    flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospiteFn, chiediApprovazioneFn: chiediFn, consensiSessione: consensi, ...opzioni });
  return r;
}

test('FL2-D-01 — condizione 3: giro a secco, UNA carta con fasi, agenti min/max, costo e impronta; un ciclo infinito è un rifiuto senza carta', async (t) => {
  const cartella = nuovaCartella(t);
  const consensi = {};
  const o = ospite();
  const c = carte(consensi);
  await lancia({ cartella, consensi, ospiteFn: o.fn, chiediFn: c.fn });
  assert.equal(c.viste.length, 1, 'one card per run');
  const carta = c.viste[0];
  assert.equal(carta.tipo, 'workflow_run');
  assert.equal(carta[CARTA_SEMPRE], true, 'an automatic yes never opens the program card');
  assert.deepEqual(carta.fasi, ['Leggi']);
  assert.equal(carta.agentiMin, 3);
  assert.equal(carta.agentiMax, 3);
  assert.ok(carta.costoStimato.maxUsd >= carta.costoStimato.minUsd && carta.costoStimato.maxUsd > 0, JSON.stringify(carta.costoStimato));
  assert.equal(carta.impronta, improntaProgramma(PROGRAMMA));

  const o2 = ospite();
  const c2 = carte(consensi);
  const r = rete(chiama({ programma: CICLO }), CONCLUSO);
  const inizio = Date.now();
  await talosLavora({ cartella, task: TASK, modello: 'm', chiave: 'k', fetchDiRete: r.fetch, strumentiEstesi: ['workflow_run', 'workflow_guide'],
    flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: o2.fn, chiediApprovazioneFn: c2.fn, consensiSessione: consensi });
  assert.ok(Date.now() - inizio < 30_000, 'the endless loop never holds the server');
  assert.match(esitoDelTool(r), /^REFUSED\. The dry run stopped the program \[[A-Z_]+\]/u);
  assert.equal(c2.viste.length, 0, 'no card');
  assert.equal(o2.visti.filter((v) => v.fase === 'avvio').length, 0, 'no launch');
});

test('FL2-D-02 — condizione 1: «sempre» = impronta + cartella + tetti; un byte, un altra cartella, un costo più alto fanno tornare la carta', async (t) => {
  const cartella = nuovaCartella(t);
  const consensi = {};
  const o = ospite({ prezzo: (rich) => (rich.argomenti?.modello === 'grande' ? 0.5 : 0.05) });
  const sempre = carte(consensi, 'sempre');
  await lancia({ cartella, consensi, ospiteFn: o.fn, chiediFn: sempre.fn });
  assert.equal(sempre.viste.length, 1);
  assert.equal(consensi.flussiSempre?.length, 1, 'the card carried the key of its «always»');

  const c = carte(consensi);
  const rilancio = await lancia({ cartella, consensi, ospiteFn: o.fn, chiediFn: c.fn });
  assert.equal(c.viste.length, 0, 'same program, same folder: 0 cards');
  assert.equal(JSON.parse(esitoDelTool(rilancio)).carta, 'sempre');

  const r1 = rete(chiama({ programma: `${PROGRAMMA} ` }), CONCLUSO);
  await talosLavora({ cartella, task: TASK, modello: 'm', chiave: 'k', fetchDiRete: r1.fetch, strumentiEstesi: ['workflow_run'],
    flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: o.fn, chiediApprovazioneFn: c.fn, consensiSessione: consensi });
  assert.equal(c.viste.length, 1, 'one byte changed: the card comes back');

  await lancia({ cartella: nuovaCartella(t), consensi, ospiteFn: o.fn, chiediFn: c.fn });
  assert.equal(c.viste.length, 2, 'another folder: the card comes back');

  await lancia({ cartella, consensi, ospiteFn: o.fn, chiediFn: c.fn, argomenti: { argomenti: { modello: 'grande' } } });
  assert.equal(c.viste.length, 3, 'new arguments raise the maximum cost above the approved one: the card comes back');

  /* agentiMax è letto staticamente da meta: lo stesso testo non lo cambia; la chiave lo confronta comunque */
  const base = { impronta: improntaProgramma(PROGRAMMA), cartella, agentiMax: 3, maxUsd: 0.15 };
  const elenco = { flussiSempre: [chiaveSempreFlusso(base)] };
  assert.equal(sempreCopreFlusso(elenco, base), true);
  assert.equal(sempreCopreFlusso(elenco, { ...base, agentiMax: 2, maxUsd: 0.1 }), true, 'lower caps stay covered');
  assert.equal(sempreCopreFlusso(elenco, { ...base, agentiMax: 4 }), false, 'more agents than approved');
  assert.equal(sempreCopreFlusso(elenco, { ...base, maxUsd: 0.16 }), false, 'more cost than approved');
  assert.equal(sempreCopreFlusso(elenco, { ...base, impronta: 'f'.repeat(64) }), false);
  assert.equal(sempreCopreFlusso({}, base), false);
});

test('FL2-D-03 — condizione 2: il sì alla carta del programma (anche «sempre») non entra nei consensi degli attrezzi dei figli', async (t) => {
  const cartella = nuovaCartella(t);
  const consensi = { comandiEsatti: ['x\ny'], cartelleFuori: [], segretiConsentiti: [] };
  const prima = structuredClone(consensi);
  const o = ospite();
  await lancia({ cartella, consensi, ospiteFn: o.fn, chiediFn: carte(consensi, 'sempre').fn });
  await lancia({ cartella, consensi, ospiteFn: o.fn, chiediFn: carte(consensi).fn });
  /* `segniDiSolaLetturaMcp` è la mappa che ogni giro del nucleo crea per i segni degli strumenti MCP: non è un consenso, resta vuota */
  const { flussiSempre, segniDiSolaLetturaMcp, ...resto } = consensi;
  assert.equal(flussiSempre.length, 1);
  assert.equal(segniDiSolaLetturaMcp?.size ?? 0, 0);
  assert.deepEqual(resto, prima, 'no write, shell or folder consent was added');
  const avvii = o.visti.filter((v) => v.fase === 'avvio');
  assert.equal(avvii.length, 2);
  for (const a of avvii) {
    assert.deepEqual(Object.keys(a).sort(), ['argomenti', 'carta', 'fase', 'impronta', 'nome', 'programma', 'stima', 'toolCallId'],
      'the launch carries no permission for the children');
  }
});

test('FL2-D-04 — condizione 4: in Piano si rifiuta anche il rilancio di un flusso salvato con «sempre», senza chiamare l ospite', async (t) => {
  const cartella = nuovaCartella(t);
  const consensi = {};
  const o = ospite();
  await lancia({ cartella, consensi, ospiteFn: o.fn, chiediFn: carte(consensi, 'sempre').fn });
  assert.equal(consensi.flussiSempre?.length, 1);
  const o2 = ospite();
  const c = carte(consensi);
  const r = await lancia({ cartella, consensi, ospiteFn: o2.fn, chiediFn: c.fn, opzioni: { modalitaOperativa: 'piano' } });
  assert.match(esitoDelTool(r), /^REFUSED\./u);
  assert.equal(o2.visti.length, 0, 'the host is never called in Plan');
  assert.equal(c.viste.length, 0);
});

test('FL2-D-05 — carta negata: nessun avvio; carta accettata: avvio con stima e impronta, e il risultato del contratto §1', async (t) => {
  const cartella = nuovaCartella(t);
  const consensi = {};
  const no = ospite();
  const negata = await lancia({ cartella, consensi, ospiteFn: no.fn, chiediFn: carte(consensi, 'no').fn });
  /* il no della persona il nucleo lo riscrive come DECLINED (non chiedere di nuovo), come per ogni altra carta */
  assert.match(esitoDelTool(negata), /^DECLINED\..*Nothing was started\.$/su);
  assert.equal(no.visti.filter((v) => v.fase === 'avvio').length, 0, 'no launch after a no');

  const si = ospite();
  const r = await lancia({ cartella, consensi, ospiteFn: si.fn, chiediFn: carte(consensi).fn, argomenti: { argomenti: { n: 3 }, nome: 'tre' } });
  const avvio = si.visti.find((v) => v.fase === 'avvio');
  assert.ok(avvio, 'the host launch was called');
  assert.equal(avvio.programma, PROGRAMMA);
  assert.deepEqual(avvio.argomenti, { n: 3 });
  assert.equal(avvio.impronta, improntaProgramma(PROGRAMMA));
  assert.equal(avvio.stima.agentiMax, 3);
  assert.equal(avvio.carta, 'persona');
  const esito = JSON.parse(esitoDelTool(r));
  assert.equal(esito.runId, avvio && 'run-2');
  assert.equal(esito.stato, 'avviato');
  assert.deepEqual(esito.fasi, ['Leggi']);
  assert.equal(esito.agentiMin, 3);
  assert.equal(esito.agentiMax, 3);
  assert.equal(typeof esito.costoStimato.maxUsd, 'number');
  assert.equal(esito.impronta, improntaProgramma(PROGRAMMA));

  /* senza ospite d'avvio resta il rifiuto «non ancora», dopo il giro a secco e senza carta */
  const senza = ospite({ avvio: false });
  const c = carte(consensi);
  const r2 = await lancia({ cartella, consensi, ospiteFn: senza.fn, chiediFn: c.fn });
  assert.match(esitoDelTool(r2), /WORKFLOW_RUN_NOT_AVAILABLE_YET/u);
  assert.equal(c.viste.length, 0);
});
