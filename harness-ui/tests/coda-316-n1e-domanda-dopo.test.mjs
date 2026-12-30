/*
 * Riga 316, lotto N1e-E2: una domanda rimandata resta rispondibile a giro finito e dopo un riavvio. Registro e disco veri, nucleo finto
 * pilotato a mano. Un riavvio è un registro nuovo sullo stesso disco di prova; una caduta è un disco che da un certo momento non scrive più.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { MASSIMO_DOMANDE_RIMANDATE } from '../src/session-registry-carte-aperte.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture, registraRiga, registraRigaSync } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
/** Aspetta un fatto, non un tempo: se non arriva mai, è il tetto della prova a fermarla. */
const finche = async (fatto) => { while (!await fatto()) await respiro(); };
const unPo = async () => { for (let i = 0; i < 30; i += 1) await respiro(); };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const ROTTO = { ok: false, erroreAvvio: 'rotto' };
const DOMANDE = [{ id: 'scelta', question: 'Quale strada?', why: 'Decide quale file cambia per primo.',
  options: [{ label: 'A', description: 'La breve', recommended: true }, { label: 'B', description: 'La lunga' }] }];
const A = { status: 'answered', answers: { scelta: 'A' } };
const B = { status: 'answered', answers: { scelta: 'B' } };

/** Un registro sullo stesso disco. `cade(record)` dice qual è la prima riga che non arriva più sul disco: da lì il processo «è morto». */
function registroSu(casa, { cade = () => false, opzioni = {} } = {}) {
  const giri = [];
  let caduto = false;
  const perso = ({ record }) => { caduto ||= Boolean(cade(record)); return caduto; };
  const registro = createSessionRegistry({
    cartellaStore: casa.store,
    registraRigaFn: (riga, ...resto) => (perso(riga) ? Promise.resolve() : registraRiga(riga, ...resto)),
    registraRigaSyncFn: (riga, ...resto) => (perso(riga) ? undefined : registraRigaSync(riga, ...resto)),
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: (tipo, esito) => { input.onEvento({ type: tipo, threadId: 't', runId: 'r', ...(tipo === 'RunError' ? { message: 'rotto' } : {}) }); concludi(esito); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: casa.progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
    ...opzioni,
  });
  return { registro, giri };
}

/** Una chat vista da una finestra: `aperte()` sono le carte che si possono ancora usare. */
function vista(b, sessionId) {
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e));
  const diTipo = (tipo) => eventi.filter((e) => e.type === tipo);
  return { ...b, sessionId, eventi, diTipo,
    aperte: () => diTipo('UserQuestionRequested').map((e) => e.requestId).filter((id) => !diTipo('UserQuestionResolved').some((r) => r.requestId === id)),
    chiusura: (id) => { const r = diTipo('UserQuestionResolved').filter((e) => e.requestId === id); return [r.length, r.at(-1)?.status, r.at(-1)?.motivo]; },
    rispondi: (requestId, resto) => b.registro.rispondiDomanda(sessionId, requestId, { requestId, ...resto }),
    coda: () => { const c = b.registro.statoCoda(sessionId); return [c.inPausa, c.voci.map((v) => v.origine ?? v.testo)]; } };
}
function chatNuova(t, impostazioni = {}, avvio = {}) {
  const casa = { store: cartellaDiProva('coda316e2-store-'), progetto: cartellaDiProva('coda316e2-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const b = registroSu(casa, impostazioni);
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', ...avvio });
  return { ...vista(b, sessionId), casa };
}
async function riavvia(s, impostazioni = {}) {
  await attendiScritture({ cartellaStore: s.casa.store });
  const b = registroSu(s.casa, impostazioni);
  assert.equal((await b.registro.ripristina()).ripristinate, 1, 'premessa: la chat si riapre');
  return { ...vista(b, s.sessionId), casa: s.casa };
}
const righe = (s) => readFileSync(join(s.casa.store, `${s.sessionId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r));

const chiamata = (id) => ({ role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name: 'ask_user_question', arguments: JSON.stringify({ questions: DOMANDE }) } }] });
/** Il nucleo chiede; `storia` sono i messaggi di quel momento. Torna l'esito, che arriva quando l'attesa si scioglie. */
const chiedi = (giro, toolCallId, storia = [{ role: 'user', content: 'fai il lavoro' }]) => giro.input
  .chiediDomandaFn(DOMANDE, { toolCallId, rimandabile: true, messaggi: [...storia, chiamata(toolCallId)] });
/** Una domanda che la persona ha lasciato aperta scrivendo altro; il giro ha letto il messaggio. Torna il `requestId`. */
async function rimanda(s, toolCallId = 'c1', { letto = true, giro = s.giri.at(-1), storia } = {}) {
  const prima = s.aperte();
  const attesa = chiedi(giro, toolCallId, storia);
  s.registro.accodaMessaggio(s.sessionId, `intanto ${toolCallId}`);
  assert.equal((await attesa).status, 'pending', 'premessa: la domanda è rimandata');
  if (letto) assert.equal(giro.input.codaMessaggiFn({ traIPassi: true })?.testo, `intanto ${toolCallId}`);
  return s.aperte().find((id) => !prima.includes(id)) ?? toolCallId;
}
async function finisci(s, tipo = 'RunFinished', esito = FINITO) {
  s.giri.at(-1).concludi(tipo, esito);
  await s.registro.attendiAssestamento(s.sessionId);
}
const consegnaDi = (giro) => JSON.stringify(giro.input.task);

for (const [nome, tipo, esito] of [['bene', 'RunFinished', FINITO], ['male', 'RunError', ROTTO]]) {
  test(`N1E2-1 — giro finito ${nome}: la domanda resta aperta; la risposta si salva, entra una volta e fa partire un giro solo`, async (t) => {
    const s = chatNuova(t);
    const id = await rimanda(s);
    await finisci(s, tipo, esito);
    assert.deepEqual(s.aperte(), [id]);
    assert.equal(s.registro.domandaInAttesa(s.sessionId)?.requestId, id, 'e si vede fra le chat che aspettano la persona');
    assert.deepEqual(await s.rispondi(id, B), { ok: true });
    await finche(() => s.giri.length === 2);
    assert.match(consegnaDi(s.giri[1]), /scelta/u);
    await finche(() => s.diTipo('RunStarted').length === 2);
    const partito = s.diTipo('RunStarted')[1].input;
    assert.deepEqual([partito.origine, partito.codaId], ['risposta-domanda', id]);
    const ricevuta = s.diTipo('UserQuestionResolved')[0];
    assert.deepEqual([ricevuta.status, ricevuta.tardiva], ['answered', true]);
    assert.deepEqual(await s.rispondi(id, B), { ok: true }, 'la stessa risposta, ripetuta, risponde come oggi');
    assert.equal((await s.rispondi(id, A)).code, 'QUESTION_NOT_PENDING', 'vince la prima');
    await unPo();
    assert.deepEqual([s.giri.length, s.diTipo('UserQuestionResolved').length, s.coda()], [2, 1, [false, []]]);
    await attendiScritture({ cartellaStore: s.casa.store });
    const sulDisco = righe(s);
    const salvata = sulDisco.findIndex((r) => r.type === 'UserQuestionResolved' && r.tardiva === true);
    const entrata = sulDisco.findIndex((r) => r.tipo === 'coda' && r.voci.some((v) => v.id === id));
    const partita = sulDisco.findIndex((r) => r.type === 'RunStarted' && r.input?.codaId === id);
    assert.ok(salvata >= 0 && salvata < entrata && entrata < partita, `prima si salva, poi la coda, poi il giro: ${salvata} ${entrata} ${partita}`);
  });
}

test('N1E2-2 — lo Stop chiude anche una domanda nata in un giro di prima; la chat chiusa la chiude a giro fermo', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  await finisci(s);
  s.registro.resume(s.sessionId, 'avanti');
  assert.deepEqual(s.aperte(), [id], 'un giro nuovo non la chiude');
  s.registro.ferma(s.sessionId);
  assert.deepEqual([s.aperte(), s.chiusura(id)], [[], [1, 'cancelled', 'fermato']]);
  assert.equal((await s.rispondi(id, A)).code, 'QUESTION_NOT_PENDING');

  const altra = chatNuova(t);
  const suo = await rimanda(altra);
  await finisci(altra);
  assert.equal(altra.registro.chiudiSessione(altra.sessionId).ok, true);
  assert.deepEqual(altra.chiusura(suo), [1, 'cancelled', 'fermato']);
  assert.equal((await altra.rispondi(suo, A)).code, 'QUESTION_NOT_PENDING');
  await unPo();
  assert.equal(altra.giri.length, 1);
});

test('N1E2-3 — riavvio: la domanda torna aperta, la risposta fa partire un giro; al riavvio dopo non torna più niente', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  await finisci(s);
  const dopo = await riavvia(s);
  assert.deepEqual([dopo.aperte(), dopo.giri.length], [[id], 0]);
  assert.deepEqual(await dopo.rispondi(id, B), { ok: true });
  await finche(() => dopo.giri.length === 1);
  assert.match(consegnaDi(dopo.giri[0]), /scelta/u);
  await finisci(dopo);
  const ancora = await riavvia(dopo);
  assert.deepEqual([ancora.aperte(), ancora.coda(), ancora.giri.length], [[], [false, []], 0]);
  assert.deepEqual(await ancora.rispondi(id, B), { ok: true }, 'la stessa risposta vale ancora');
  assert.equal((await ancora.rispondi(id, A)).code, 'QUESTION_NOT_PENDING');
  await unPo();
  assert.equal(ancora.giri.length, 0);
});

test('N1E2-3b — riavvio a metà giro: la domanda torna aperta e la storia ha un esito solo per la sua chiamata', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  const dopo = await riavvia(s);
  assert.deepEqual(dopo.aperte(), [id]);
  assert.deepEqual(await dopo.rispondi(id, B), { ok: true });
  await finche(() => dopo.giri.length === 1);
  const storia = dopo.giri[0].input.messaggiIniziali ?? [];
  assert.equal(storia.filter((m) => m.role === 'tool' && m.tool_call_id === 'c1').length, 1);
  assert.equal(storia.filter((m) => m.tool_calls?.some((c) => c.id === 'c1')).length, 1, 'la domanda è ancora nella storia');
});

test('N1E2-3c — caduta fra lo scioglimento e la consegna del messaggio: basta l’esito «ancora aperta» già nella storia', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s, 'c1', { letto: false });
  const attesa = JSON.stringify({ status: 'pending', reason: 'person_sent_message', message: 'still open' });
  const storia = [{ role: 'user', content: 'fai il lavoro' }, chiamata('c1'), { role: 'tool', tool_call_id: 'c1', content: attesa }];
  void chiedi(s.giri[0], 'c2', storia);
  await finche(() => s.diTipo('UserQuestionRequested').length === 2);
  assert.equal(s.diTipo('QueuedMessageDelivered').length, 0, 'premessa: nessuna consegna dice che era rimandata');
  const dopo = await riavvia(s);
  assert.ok(dopo.aperte().includes(id));
  assert.deepEqual(await dopo.rispondi(id, B), { ok: true });
  await finche(() => dopo.giri.length === 1);
  await unPo();
  assert.equal(dopo.giri.length, 1);
});

test('N1E2-3d — una riga rovinata si chiude «interrotta», come oggi', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  await finisci(s);
  await attendiScritture({ cartellaStore: s.casa.store });
  const file = join(s.casa.store, `${s.sessionId}.jsonl`);
  writeFileSync(file, `${righe(s).map((r) => JSON.stringify(r.type === 'UserQuestionRequested' ? { ...r, questions: 'rovinata' } : r)).join('\n')}\n`);
  const dopo = await riavvia(s);
  assert.deepEqual([dopo.aperte(), dopo.chiusura(id)], [[], [1, 'cancelled', 'interrotta']]);
  assert.equal((await dopo.rispondi(id, A)).code, 'QUESTION_NOT_PENDING');
});

test('N1E2-4 — caduta fra il salvataggio della risposta e quello della coda: la risposta rientra una volta sola', async (t) => {
  let id = null;
  const s = chatNuova(t, { cade: (r) => r?.tipo === 'coda' && r.voci.some((v) => v.id === id) });
  id = await rimanda(s);
  await finisci(s);
  assert.deepEqual(await s.rispondi(id, B), { ok: true });
  await finche(() => s.giri.length === 2);
  await attendiScritture({ cartellaStore: s.casa.store });
  assert.deepEqual([righe(s).some((r) => r.type === 'UserQuestionResolved'), righe(s).some((r) => r.tipo === 'coda' && r.voci.some((v) => v.id === id))], [true, false], 'premessa: salvata, mai in coda');
  const dopo = await riavvia(s);
  assert.deepEqual([dopo.aperte(), dopo.coda(), dopo.giri.length], [[], [true, ['risposta-domanda']], 0], 'aspetta la persona, come ogni coda ritrovata');
  const ancora = await riavvia(dopo);
  assert.deepEqual(ancora.coda(), [true, ['risposta-domanda']], 'già in coda: non raddoppia');
  assert.equal((await ancora.registro.inviaDallaCoda(s.sessionId, id)).ok, true);
  await finche(() => ancora.giri.length === 1);
  assert.match(consegnaDi(ancora.giri[0]), /scelta/u);
  await finisci(ancora);
  assert.deepEqual((await riavvia(ancora)).coda(), [false, []], 'già consegnata: niente');
});

test('N1E2-4b — la risposta già consegnata a giro vivo non rientra dopo la caduta', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  assert.deepEqual(await s.rispondi(id, B), { ok: true });
  await finche(() => s.coda()[1].length === 1);
  assert.match(s.giri[0].input.codaMessaggiFn({ traIPassi: true })?.testo ?? '', /scelta/u);
  assert.deepEqual((await riavvia(s)).coda(), [false, []]);
});

test('N1E2-5 — due risposte insieme alla stessa domanda: vince la prima, un giro solo', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  await finisci(s);
  const [prima, uguale, diversa] = await Promise.all([s.rispondi(id, A), s.rispondi(id, A), s.rispondi(id, B)]);
  assert.deepEqual([prima, uguale, diversa.code], [{ ok: true }, { ok: true }, 'QUESTION_NOT_PENDING']);
  await finche(() => s.giri.length === 2);
  await unPo();
  assert.deepEqual([s.giri.length, s.chiusura(id)[0], s.coda()], [2, 1, [false, []]]);
});

test('N1E2-6 — coda in pausa: la risposta parte, gli altri messaggi restano fermi e in pausa', async (t) => {
  const prima = chatNuova(t);
  const id = await rimanda(prima);
  prima.registro.accodaMessaggio(prima.sessionId, 'per dopo');
  await finisci(prima, 'RunError', ROTTO);
  const s = await riavvia(prima);
  assert.deepEqual([s.aperte(), s.coda()], [[id], [true, ['per dopo']]], 'premessa: la coda è in pausa');
  assert.deepEqual(await s.rispondi(id, B), { ok: true });
  await finche(() => s.giri.length === 1);
  assert.match(consegnaDi(s.giri[0]), /scelta/u);
  await finche(() => s.coda()[1].length === 1);
  assert.deepEqual(s.coda(), [true, ['per dopo']]);
  assert.equal(s.giri[0].input.codaMessaggiFn({ traIPassi: true }) ?? null, null, 'il giro nuovo non la legge');
  await finisci(s);
  await unPo();
  assert.deepEqual([s.giri.length, s.coda()], [1, [true, ['per dopo']]]);
});

test('N1E2-7 — due domande aperte: la risposta alla prima lascia aperta la seconda, che si risponde al giro nuovo', async (t) => {
  const s = chatNuova(t);
  const prima = await rimanda(s, 'c1');
  const seconda = await rimanda(s, 'c2');
  await finisci(s);
  assert.deepEqual(s.aperte(), [prima, seconda]);
  assert.deepEqual(await s.rispondi(prima, A), { ok: true });
  await finche(() => s.giri.length === 2);
  assert.deepEqual(s.aperte(), [seconda]);
  assert.deepEqual(await s.rispondi(seconda, B), { ok: true });
  let letta = null;
  await finche(() => { letta ??= s.giri[1].input.codaMessaggiFn({ traIPassi: true }); return letta; });
  assert.match(letta.testo, /"scelta":"B"/u);
  await unPo();
  assert.equal(s.giri.length, 2, 'nessun secondo avvio');
});

test('N1E2-8 — una figlia finita chiude la domanda, un’automazione non la rimanda nemmeno: nessuno riprenderebbe', async (t) => {
  const s = chatNuova(t, { opzioni: { domandeDeiFigli: true } });
  const { childId } = await s.giri[0].input.onDelega('controlla il contratto');
  const figlia = { ...vista(s, childId), casa: s.casa };
  const id = await rimanda(figlia, 'c1', { giro: s.giri[1] });
  assert.deepEqual(figlia.aperte(), [id]);
  s.giri[1].concludi('RunFinished', FINITO);
  await finche(() => figlia.aperte().length === 0);
  assert.deepEqual(figlia.chiusura(id), [1, 'cancelled', 'interrotta']);
  assert.equal((await figlia.rispondi(id, A)).code, 'QUESTION_NOT_PENDING');

  const sola = chatNuova(t, {}, { senzaInterfacciaNelGiro: true });
  assert.equal((await chiedi(sola.giri[0], 'c1')).status, 'unanswerable', 'senza nessuno davanti la domanda non arriva a essere rimandata');
  await finisci(sola);
  assert.deepEqual([sola.diTipo('UserQuestionResolved').length, sola.aperte()], [1, []]);
});

test('N1E2-9 — un ramo non eredita la carta aperta, nemmeno dopo un riavvio', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  await finisci(s);
  const ramo = s.registro.forka(s.sessionId);
  assert.equal(ramo.code, undefined, ramo.erroreAvvio);
  assert.deepEqual(vista(s, ramo.sessionId).aperte(), []);
  assert.equal((await s.registro.rispondiDomanda(ramo.sessionId, id, { requestId: id, ...A })).code, 'QUESTION_NOT_PENDING');
  await attendiScritture({ cartellaStore: s.casa.store });
  const dopo = registroSu(s.casa);
  await dopo.registro.ripristina();
  assert.deepEqual([vista(dopo, ramo.sessionId).aperte(), vista(dopo, s.sessionId).aperte()], [[], [id]]);
});

test('N1E2-10 — la storia torna a prima della domanda: la carta si chiude, e non torna dopo un riavvio', async (t) => {
  const s = chatNuova(t);
  const id = await rimanda(s);
  await finisci(s);
  const { _sequenza } = s.diTipo('RunStarted')[0];
  assert.equal((await s.registro.rimuoviMessaggio(s.sessionId, `giro:${_sequenza}`)).ok, true);
  assert.deepEqual(s.chiusura(id), [1, 'cancelled', 'interrotta']);
  assert.equal((await s.rispondi(id, A)).code, 'QUESTION_NOT_PENDING');
  const dopo = await riavvia(s);
  assert.deepEqual(dopo.aperte(), []);
  assert.equal((await dopo.rispondi(id, A)).code, 'QUESTION_NOT_PENDING');
  assert.equal(dopo.giri.length, 0);
});

test('N1E2-11 — oltre il tetto si chiude la più vecchia, e il tetto vale anche dopo un riavvio', async (t) => {
  const s = chatNuova(t);
  const ids = [];
  for (let i = 0; i <= MASSIMO_DOMANDE_RIMANDATE; i += 1) ids.push(await rimanda(s, `c${i}`));
  assert.deepEqual(s.chiusura(ids[0]), [1, 'cancelled', 'interrotta']);
  assert.deepEqual(s.aperte(), ids.slice(1));
  await finisci(s);
  assert.deepEqual((await riavvia(s)).aperte(), ids.slice(1));
});
