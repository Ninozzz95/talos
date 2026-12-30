/*
 * Riga 316, lotto G: la scelta su un piano rimandato, data a giro vivo con la coda in pausa, si legge in QUEL giro. Prima restava ferma, e un
 * piano presentato subito dopo la buttava via lasciando accesi i suoi permessi. I messaggi in pausa della persona non partono mai da soli.
 * Registro e disco veri, nucleo finto pilotato a mano. Un riavvio è un registro nuovo sullo stesso disco di prova.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import * as modificaDellaCoda from '../src/session-registry-modifica-coda.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture, registraRiga, registraRigaSync } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const unPo = async () => { for (let i = 0; i < 30; i += 1) await respiro(); };
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
const entroPoco = (attesa, cosa) => Promise.race([attesa, new Promise((_r, no) => { setTimeout(() => no(new assert.AssertionError({ message: `non è arrivato: ${cosa}` })), 1500).unref?.(); })]);
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const PIANO = '# Primo piano\n\n1. Cambiare a.txt\n2. Provare';
const ALTRO = '# Secondo piano\n\n1. Cambiare b.txt\n2. Provare';
const SI = 'procedi-accetta-modifiche';
const NO = 'continua-a-pianificare';
const SCELTA = 'risposta-piano';

function registroSu(casa, rifiuta = () => false) {
  const giri = [];
  const disco = ({ record }) => { if (rifiuta(record)) throw Object.assign(new Error('disco pieno'), { code: 'ENOSPC' }); };
  const registro = createSessionRegistry({
    cartellaStore: casa.store,
    registraRigaFn: async (riga, ...resto) => { disco(riga); return registraRiga(riga, ...resto); },
    registraRigaSyncFn: (riga, ...resto) => { disco(riga); return registraRigaSync(riga, ...resto); },
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: (tipo, esito) => { input.onEvento({ type: tipo, threadId: 't', runId: 'r', ...(tipo === 'RunError' ? { message: 'fermata', code: 'ABORTED' } : {}) }); concludi(esito); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: casa.progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
  });
  return { registro, giri };
}
function vista(b, sessionId, casa) {
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e));
  const piani = () => eventi.filter((e) => e.name === 'talos.plan').map((e) => e.value);
  return { ...b, sessionId, eventi, casa, proposte: () => piani().filter((v) => v.status === 'proposed'), stati: () => piani().map((v) => v.status),
    scegli: (piano, decisione, altro = {}) => b.registro.rispondiPiano(sessionId, { requestId: piano.requestId, decisione, hash: piano.hash, ...altro }),
    riga: () => { const { modalitaOperativa, permessi } = b.registro.elenca().find((s) => s.sessionId === sessionId); return [modalitaOperativa, permessi]; },
    coda: () => { const c = b.registro.statoCoda(sessionId); return [c.inPausa, c.voci.map((v) => v.origine ?? v.testo)]; },
    manda: async (testo) => { const id = b.registro.statoCoda(sessionId).voci.find((v) => (v.origine ?? v.testo) === testo).id; return b.registro.inviaDallaCoda(sessionId, id); } };
}
async function riavvia(s, rifiuta) {
  await attendiScritture({ cartellaStore: s.casa.store });
  const b = registroSu(s.casa, rifiuta);
  assert.ok((await b.registro.ripristina()).ripristinate >= 1, 'premessa: la chat si riapre');
  return vista(b, s.sessionId, s.casa);
}
const chiamata = (id, plan) => ({ role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name: 'present_plan', arguments: JSON.stringify({ plan }) } }] });
const presenta = (s, plan, toolCallId) => s.giri.at(-1).input.presentaPianoFn({ plan, toolCallId, rimandabile: true, messaggi: [{ role: 'user', content: 'prepara il lavoro' }, chiamata(toolCallId, plan)] });
const legge = (s, traIPassi = true) => s.giri.at(-1).input.codaMessaggiFn({ traIPassi }) ?? null;
async function finisci(s, tipo = 'RunFinished', esito = FINITO) {
  s.giri.at(-1).concludi(tipo, esito);
  await s.registro.attendiAssestamento(s.sessionId);
}

/** Un piano rimandato, un riavvio, e «Invia ora» su «uno»: il giro è vivo, «due» e «tre» restano in pausa, la scheda è ancora aperta. */
async function giroVivoInPausa(t, rifiuta) {
  const casa = { store: cartellaDiProva('coda316gp-store-'), progetto: cartellaDiProva('coda316gp-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const b = registroSu(casa);
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'prepara il lavoro', modalitaOperativa: 'piano', permessi: 'Read only' });
  const prima = vista(b, sessionId, casa);
  const attesa = presenta(prima, PIANO, 'p1');
  b.registro.accodaMessaggio(sessionId, 'intanto guarda c.txt');
  assert.equal((await entroPoco(attesa, 'lo scioglimento del piano')).status, 'pending');
  assert.equal(legge(prima)?.testo, 'intanto guarda c.txt');
  for (const testo of ['uno', 'due', 'tre']) b.registro.accodaMessaggio(sessionId, testo);
  const s = await riavvia(prima, rifiuta);
  assert.deepEqual(s.coda(), [true, ['uno', 'due', 'tre']], 'premessa: dopo il riavvio la coda è in pausa');
  assert.equal((await s.manda('uno')).ok, true);
  await finche(() => s.giri.length === 1, 'parte il giro di «uno»');
  assert.deepEqual([s.coda(), s.riga(), legge(s)], [[true, ['due', 'tre']], ['piano', 'Read only'], null], 'premessa: giro vivo, in Piano, il resto in pausa');
  return { s, proposta: s.proposte().at(-1) };
}

test('G-S2-01 — approvato A in pausa, il modello presenta B: prima legge il sì ad A, e B non si apre', async (t) => {
  const { s, proposta } = await giroVivoInPausa(t);
  assert.deepEqual(await s.scegli(proposta, SI), { ok: true });
  assert.deepEqual(s.riga(), ['normale', 'Workspace write']);
  const esito = await entroPoco(presenta(s, ALTRO, 'p2'), 'il rinvio');
  assert.deepEqual([esito.status, esito.sceltaInArrivo], ['pending', true]);
  assert.deepEqual([s.stati(), s.coda()], [['proposed', 'approved'], [true, ['due', 'tre', SCELTA]]], 'la scelta c’è ancora, nessun secondo piano');
  assert.deepEqual(legge(s)?.pianoDeciso, { decisione: SI, livelloAccesso: 'scrittura-progetto' });
  assert.deepEqual([legge(s), legge(s, false), s.coda()], [null, null, [true, ['due', 'tre']]], 'i messaggi in pausa non si leggono, né fra i passi né alla fine');
  await finisci(s);
  await unPo();
  assert.deepEqual([s.giri.length, s.coda()], [1, [true, ['due', 'tre']]], 'AL CONTRARIO: e non fanno partire un giro');
});

test('G-S2-02 — senza un altro piano il sì si legge nello stesso giro, anche solo all’ultimo sguardo, col permesso di quel momento', async (t) => {
  const { s, proposta } = await giroVivoInPausa(t);
  await s.scegli(proposta, SI);
  await s.registro.aggiornaImpostazioni(s.sessionId, { permessi: 'Read only' });
  assert.equal(legge(s, false)?.pianoDeciso?.livelloAccesso, 'lettura', 'vince la scelta a mano più recente');
  assert.deepEqual([legge(s, false), s.coda()], [null, [true, ['due', 'tre']]]);
});

test('G-S2-03 — «continua a pianificare» in pausa si legge, resta in Piano, e il piano nuovo si apre', async (t) => {
  const { s, proposta } = await giroVivoInPausa(t);
  assert.deepEqual(await s.scegli(proposta, NO, { feedback: 'prima le prove' }), { ok: true });
  const letta = legge(s);
  assert.match(JSON.stringify(letta), /prima le prove/u);
  assert.equal(letta?.pianoDeciso, undefined);
  void presenta(s, ALTRO, 'p2');
  assert.deepEqual([s.stati(), s.riga(), s.coda()], [['proposed', 'changes-requested', 'proposed'], ['piano', 'Read only'], [true, ['due', 'tre']]]);
});

test('G-S2-04 — il disco rifiuta la scelta: modo e permessi restano com’erano, e un piano nuovo prende il posto del vecchio', async (t) => {
  let rotto = false;
  const { s, proposta } = await giroVivoInPausa(t, (r) => rotto && r?.name === 'talos.plan' && r.value.status === 'approved');
  rotto = true;
  assert.equal((await s.scegli(proposta, SI)).code, 'PLAN_DECISION_NOT_SAVED');
  rotto = false;
  assert.deepEqual([s.riga(), s.coda(), legge(s)], [['piano', 'Read only'], [true, ['due', 'tre']], null]);
  void presenta(s, ALTRO, 'p2');
  /* Dal vivo «approved» passa prima che il disco rifiuti: è un difetto di prima, a parte. Conta che sul disco non ci sia. */
  assert.deepEqual([s.stati(), s.riga()], [['proposed', 'approved', 'cancelled', 'proposed'], ['piano', 'Read only']]);
  await attendiScritture({ cartellaStore: s.casa.store });
  const disco = readdirSync(s.casa.store, { recursive: true }).map((nome) => join(s.casa.store, nome)).filter((p) => statSync(p).isFile()).map((p) => readFileSync(p, 'utf8')).join('\n');
  assert.deepEqual(['proposed', 'cancelled', 'approved'].map((stato) => disco.includes(`"status":"${stato}"`)), [true, true, false], 'sul disco il piano rifiutato non è mai approvato');
});

test('G-S2-05 — dopo uno Stop il segno non vale più: il giro di un altro messaggio non legge la scelta, che resta a vista in pausa', async (t) => {
  const { s, proposta } = await giroVivoInPausa(t);
  await s.scegli(proposta, SI);
  s.registro.ferma(s.sessionId);
  await finisci(s, 'RunError', { ok: false, motivo: 'fermata' });
  await unPo();
  assert.deepEqual([s.giri.length, s.coda()], [1, [true, ['due', 'tre', SCELTA]]], 'niente riparte da solo');
  assert.equal((await s.manda('due')).ok, true);
  await finche(() => s.giri.length === 2, 'parte il giro di «due»');
  assert.deepEqual([legge(s), legge(s, false), s.coda()], [null, null, [true, ['tre', SCELTA]]]);
});

test('G-S2-06 — un riavvio prima che il modello la legga: la scelta torna in pausa e la manda la persona, fuori dal Piano', async (t) => {
  const { s, proposta } = await giroVivoInPausa(t);
  await s.scegli(proposta, SI);
  const dopo = await riavvia(s);
  assert.deepEqual([dopo.coda(), dopo.giri.length, dopo.riga()], [[true, ['due', 'tre', SCELTA]], 0, ['normale', 'Workspace write']]);
  assert.equal((await dopo.manda(SCELTA)).ok, true);
  await finche(() => dopo.giri.length === 1, 'parte il giro della scelta');
  assert.match(JSON.stringify(dopo.giri[0].input.task), /Primo piano/u);
  assert.deepEqual([legge(dopo), dopo.coda()], [null, [true, ['due', 'tre']]]);
});

test('G-S2-07 — il segno si confronta solo quando c’è: un giro senza id non sceglie i messaggi della persona', () => {
  const coda = [{ id: 'a', testo: 'uno' }, { id: 'b', testo: 'x', giroVivo: '2:x' }];
  assert.deepEqual([undefined, null, '', '1:y', '2:x'].map((giro) => modificaDellaCoda.indiceDelSiDelGiro(coda, giro)), [-1, -1, -1, -1, 1]);
});
