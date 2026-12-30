/*
 * Riga 316, lotto N1e-E1: una domanda aperta non ferma più TALOS mentre il giro è vivo. Un caso per ogni punto del brief (D1-D9), più la
 * voce che una finestra sta modificando (D10). Il registro gira col nucleo finto pilotato a mano; D4 usa il nucleo vero.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { cartellaDiProva as cartellaDelNucleo } from './aiuto/cartelle-di-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const unGiro = () => new Promise((r) => { setImmediate(r); });
const pochiGiri = async () => { for (let i = 0; i < 10; i += 1) await unGiro(); };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const FERMATO = { ok: false, esito: { detto: '', comeFinita: 'fermato', messaggiFinali: [{ role: 'user', content: 'c' }] } };
const DOMANDE = [{ id: 'scelta', question: 'Quale strada?', why: 'Decide quale file cambia per primo.',
  options: [{ label: 'A', description: 'La breve', recommended: true }, { label: 'B', description: 'La lunga' }] }];

const eCoda = ({ record }) => record?.tipo === 'coda';
const discoInMemoria = { registraRigaFn: () => Promise.resolve(), registraRigaSyncFn: () => {} };
/** Le righe della coda non si scrivono subito: la prova decide quando il disco le conferma o le rifiuta. */
function discoLento() {
  const attese = [];
  return {
    conferma: () => { for (const a of attese.splice(0)) a.si(); },
    rifiuta: () => { for (const a of attese.splice(0)) a.no(Object.assign(new Error('disco pieno'), { code: 'ENOSPC' })); },
    opzioni: {
      registraRigaSyncFn: (riga) => { if (eCoda(riga)) throw Object.assign(new Error('occupato'), { code: 'SESSION_STORE_BUSY' }); },
      registraRigaFn: (riga) => (eCoda(riga) ? new Promise((si, no) => { attese.push({ si, no }); }) : Promise.resolve()),
    },
  };
}

function banco(t, opzioni = discoInMemoria) {
  const store = cartellaDiProva('coda316e-store-');
  const progetto = cartellaDiProva('coda316e-progetto-');
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: store,
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: (tipo, esito) => { input.onEvento({ type: tipo, threadId: 't', runId: 'r' }); concludi(esito); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
    ...opzioni,
  });
  t.after(() => { rimuoviCartellaDiProva(store); rimuoviCartellaDiProva(progetto); });
  return { registro, giri };
}
async function avvia(b) {
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro' });
  await unGiro();
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e));
  const diTipo = (tipo) => eventi.filter((e) => e.type === tipo);
  return { sessionId, eventi, diTipo, leggi: () => b.giri[0].input.codaMessaggiFn({ traIPassi: true }), stato: () => b.registro.statoCoda(sessionId) };
}
/** La domanda come la fa il nucleo: `esito` resta `undefined` finché l'attesa non si scioglie. */
function chiedi(input, toolCallId = 'c1') {
  const d = { esito: undefined };
  d.fine = input.chiediDomandaFn(DOMANDE, { toolCallId, rimandabile: true, messaggi: [{ role: 'user', content: 'fai il lavoro' },
    { role: 'assistant', content: '', tool_calls: [{ id: toolCallId, type: 'function', function: { name: 'ask_user_question', arguments: JSON.stringify({ questions: DOMANDE }) } }] }] })
    .then((esito) => { d.esito = esito; });
  return d;
}
const rispondi = (b, sessionId, requestId, resto) => b.registro.rispondiDomanda(sessionId, requestId, { requestId, ...resto });
const aperte = (s) => s.diTipo('UserQuestionRequested').map((e) => e.requestId).filter((id) => !s.diTipo('UserQuestionResolved').some((r) => r.requestId === id));

test('N1E-D1 — un messaggio scioglie l’attesa solo DOPO il salvataggio; la carta resta aperta e la domanda non ha una risposta', async (t) => {
  const disco = discoLento();
  const b = banco(t, disco.opzioni);
  const s = await avvia(b);
  const d = chiedi(b.giri[0].input);
  await pochiGiri();
  assert.equal(d.esito, undefined, 'premessa: la domanda aspetta');
  b.registro.accodaMessaggio(s.sessionId, 'sì, fallo');
  await pochiGiri();
  assert.equal(d.esito, undefined, 'finché il disco non conferma la domanda aspetta');
  disco.conferma();
  await pochiGiri();
  assert.equal(d.esito?.status, 'pending');
  assert.equal('answers' in d.esito, false, 'un testo non risponde mai a una domanda');
  assert.equal(aperte(s).length, 1, 'la carta resta aperta');
  assert.equal(s.leggi()?.testo, 'sì, fallo');
  assert.equal(b.giri[0].input.segnaleStop.aborted, false);
});

test('N1E-D1b — la domanda di un sotto-agente si scioglie col messaggio scritto a lui', async (t) => {
  const b = banco(t, { ...discoInMemoria, domandeDeiFigli: true });
  const s = await avvia(b);
  const { childId } = await b.giri[0].input.onDelega('controlla il contratto');
  const d = chiedi(b.giri[1].input);
  b.registro.accodaMessaggio(s.sessionId, 'per il padre');
  await pochiGiri();
  assert.equal(d.esito, undefined, 'il messaggio al padre non tocca la domanda della figlia');
  b.registro.accodaMessaggio(childId, 'per te');
  await pochiGiri();
  assert.equal(d.esito?.status, 'pending');
  assert.equal(b.giri[1].input.codaMessaggiFn({ traIPassi: true })?.testo, 'per te');
});

test('N1E-D2 — il disco rifiuta, subito o tardi: il messaggio va in pausa e la domanda continua ad aspettare', async (t) => {
  for (const quando of ['subito', 'tardi']) {
    const disco = discoLento();
    const opzioni = quando === 'tardi' ? disco.opzioni
      : { ...discoInMemoria, registraRigaSyncFn: (riga) => { if (eCoda(riga)) throw Object.assign(new Error('disco pieno'), { code: 'ENOSPC' }); } };
    const b = banco(t, opzioni);
    const s = await avvia(b);
    const d = chiedi(b.giri[0].input);
    try { b.registro.accodaMessaggio(s.sessionId, 'non mi salvo'); } catch { /* il rifiuto detto subito è di oggi */ }
    await pochiGiri();
    disco.rifiuta();
    await pochiGiri();
    assert.equal(d.esito, undefined, quando);
    const requestId = aperte(s)[0];
    assert.deepEqual(await rispondi(b, s.sessionId, requestId, { status: 'answered', answers: { scelta: 'A' } }), { ok: true });
    await pochiGiri();
    assert.deepEqual([d.esito?.status, d.esito?.answers?.scelta], ['answered', 'A'], `${quando}: la domanda è rimasta quella di sempre`);
  }
});

test('N1E-D3 — «alla fine del lavoro»: un messaggio non scioglie niente; «Invia ora» sì, legge solo quella voce e non chiude la carta', async (t) => {
  const b = banco(t, { ...discoInMemoria, messageDuringRunFn: () => 'fine' });
  const s = await avvia(b);
  const d = chiedi(b.giri[0].input);
  const [, scelta] = ['aspetta la fine', 'questa ora'].map((testo) => b.registro.accodaMessaggio(s.sessionId, testo).coda.voci.at(-1).id);
  await pochiGiri();
  assert.equal(d.esito, undefined);
  const esito = await b.registro.inviaDallaCoda(s.sessionId, scelta);
  await pochiGiri();
  assert.deepEqual([esito.ok, esito.consegna], [true, 'ora']);
  assert.equal(d.esito?.status, 'pending');
  assert.equal(b.giri[0].input.segnaleStop.aborted, false, 'il giro non si ferma');
  assert.equal(aperte(s).length, 1, 'la carta resta aperta');
  assert.equal(s.leggi()?.testo, 'questa ora');
  assert.equal(s.leggi() ?? null, null, 'le altre aspettano la fine');
  assert.deepEqual(s.stato().voci.map((v) => v.testo), ['aspetta la fine']);
  assert.equal(b.giri.length, 1);
});

test('N1E-D4 — più chiamate nello stesso passo: un esito per id, nell’ordine, e il messaggio dopo tutti gli esiti', async () => {
  const chiama = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
  const passi = [
    { role: 'assistant', content: '', tool_calls: [chiama('prima', 'elenca', { percorso: '.' }), chiama('domanda', 'ask_user_question', { questions: DOMANDE }),
      chiama('dopo1', 'elenca', { percorso: 'a' }), chiama('dopo2', 'elenca', { percorso: 'b' })] }, // argomenti diversi: le copie identiche il nucleo le toglie già
    { role: 'assistant', content: '', tool_calls: [chiama('nuova', 'elenca', { percorso: '.' })] },
    { role: 'assistant', content: 'Fatto.' },
  ];
  const corpi = []; const aSchermo = []; const coda = []; const chieste = [];
  await talosLavora({ cartella: cartellaDelNucleo('talos-316-n1e-'), task: { consegna: 'scegli la strada' }, modello: 'x', chiave: 'y',
    codaMessaggiFn: () => coda.shift() ?? null, onGiro: (g) => { if (g.tipo === 'tool-esito') aSchermo.push(g.toolCallId); },
    chiediDomandaFn: async (_questions, ctx) => {
      chieste.push(ctx.rimandabile);
      coda.push({ testo: 'cambio idea', dallaPersona: true });
      return { status: 'pending', reason: 'person_sent_message', message: 'still open' };
    },
    fetchDiRete: async (_url, init) => { corpi.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ choices: [{ message: passi[corpi.length - 1] ?? passi.at(-1) }], usage: {} }) }; } });
  assert.deepEqual(chieste, [true], 'il nucleo dichiara che la domanda si può rimandare');
  const dopo = corpi[1].messages.slice(corpi[1].messages.findIndex((m) => m.tool_calls));
  const esiti = dopo.filter((m) => m.role === 'tool');
  assert.deepEqual(esiti.map((m) => m.tool_call_id), ['prima', 'domanda', 'dopo1', 'dopo2']);
  assert.doesNotMatch(esiti[0].content, /NOT RUN/u, 'quella già fatta tiene il suo esito');
  assert.match(esiti[1].content, /still open/u);
  for (const m of esiti.slice(2)) assert.match(m.content, /^NOT RUN\. The person sent a new message/u);
  assert.ok(dopo.findIndex((m) => m.role === 'user') > dopo.findLastIndex((m) => m.role === 'tool'), 'il messaggio entra dopo tutti gli esiti');
  assert.equal(aSchermo.filter((id) => id.startsWith('dopo')).length, 2, 'anche lo schermo sa che non sono partite');
  assert.doesNotMatch(corpi[2].messages.find((m) => m.tool_call_id === 'nuova').content, /NOT RUN/u, 'al passo dopo si lavora di nuovo');
});

test('N1E-D5 — la risposta tardiva entra UNA volta, con origine sua, e vale come parola della persona; conta la prima', async (t) => {
  const b = banco(t);
  const s = await avvia(b);
  const d = chiedi(b.giri[0].input);
  b.registro.accodaMessaggio(s.sessionId, 'intanto fai altro');
  await pochiGiri();
  assert.equal(d.esito?.status, 'pending');
  s.leggi();
  const [requestId] = aperte(s);
  const risposta = { status: 'answered', answers: { scelta: 'B' } };
  assert.deepEqual(await rispondi(b, s.sessionId, requestId, risposta), { ok: true });
  assert.deepEqual(await rispondi(b, s.sessionId, requestId, risposta), { ok: true }, 'la stessa due volte: un solo esito');
  assert.equal((await rispondi(b, s.sessionId, requestId, { status: 'answered', answers: { scelta: 'A' } })).code, 'QUESTION_NOT_PENDING', 'la seconda, diversa, è rifiutata');
  assert.equal(aperte(s).length, 0);
  const letta = s.leggi();
  assert.deepEqual([letta.dallaPersona, letta.rispostaAllaDomanda], [true, true]);
  assert.match(letta.testo, /"answers":\{"scelta":"B"\}/u);
  assert.equal(s.leggi() ?? null, null, 'una volta sola');
  const consegnata = s.diTipo('QueuedMessageDelivered').at(-1);
  assert.deepEqual([consegnata.origine, consegnata.requestId, 'autore' in consegnata], ['risposta-domanda', requestId, false], 'mai una bolla della persona');
  assert.equal(s.diTipo('UserQuestionResolved').length, 1);
});

test('N1E-D5b — la risposta arriva anche con «alla fine del lavoro», e una domanda saltata non vale come parola della persona', async (t) => {
  const b = banco(t, { ...discoInMemoria, messageDuringRunFn: () => 'fine' });
  const s = await avvia(b);
  chiedi(b.giri[0].input);
  const { id } = b.registro.accodaMessaggio(s.sessionId, 'questa ora').coda.voci.at(-1);
  await b.registro.inviaDallaCoda(s.sessionId, id);
  await pochiGiri();
  s.leggi();
  assert.deepEqual(await rispondi(b, s.sessionId, aperte(s)[0], { status: 'skipped' }), { ok: true });
  const letta = s.leggi();
  assert.equal(typeof letta, 'string');
  assert.match(letta, /"status":"skipped"/u);
});

test('N1E-D5c — la risposta che si salva mentre il giro finisce non si perde: parte il giro dopo', async (t) => {
  let lascia = null;
  const b = banco(t, { registraRigaSyncFn: () => {},
    registraRigaFn: ({ record }) => (record?.type === 'UserQuestionResolved' && record.status === 'answered' ? new Promise((si) => { lascia = si; }) : Promise.resolve()) });
  const s = await avvia(b);
  chiedi(b.giri[0].input);
  b.registro.accodaMessaggio(s.sessionId, 'intanto fai altro');
  await pochiGiri();
  s.leggi();
  const salvataggio = rispondi(b, s.sessionId, aperte(s)[0], { status: 'answered', answers: { scelta: 'B' } });
  await pochiGiri();
  assert.equal(typeof lascia, 'function', 'premessa: il salvataggio della risposta è in volo');
  b.giri[0].concludi('RunFinished', FINITO);
  await pochiGiri();
  lascia();
  assert.deepEqual(await salvataggio, { ok: true });
  for (let i = 0; i < 40 && b.giri.length < 2; i += 1) await unGiro();
  assert.equal(b.giri.length, 2, 'la risposta riparte da sé');
  assert.match(JSON.stringify(b.giri[1].input.task), /scelta/u);
});

test('N1E-D6 — due domande aperte insieme: ognuna risponde solo col suo id', async (t) => {
  const b = banco(t);
  const s = await avvia(b);
  chiedi(b.giri[0].input, 'c1');
  b.registro.accodaMessaggio(s.sessionId, 'intanto fai altro');
  await pochiGiri();
  s.leggi();
  const seconda = chiedi(b.giri[0].input, 'c2');
  await pochiGiri();
  const [prima, dopo] = aperte(s);
  assert.ok(prima && dopo && prima !== dopo, 'tutt’e due aperte');
  assert.deepEqual(await rispondi(b, s.sessionId, prima, { status: 'answered', answers: { scelta: 'A' } }), { ok: true });
  await pochiGiri();
  assert.equal(seconda.esito, undefined, 'la risposta alla prima non tocca la seconda, e non la scioglie');
  assert.deepEqual(await rispondi(b, s.sessionId, dopo, { status: 'answered', answers: { scelta: 'B' } }), { ok: true });
  await pochiGiri();
  assert.deepEqual([seconda.esito.status, seconda.esito.answers.scelta], ['answered', 'B']);
  assert.match(s.leggi().testo, /"scelta":"A"/u);
});

test('N1E-D7 — Stop vince: chiude ogni domanda, il messaggio resta in pausa, nessuna risposta tardiva riparte', async (t) => {
  const b = banco(t);
  const s = await avvia(b);
  chiedi(b.giri[0].input, 'c1');
  b.registro.accodaMessaggio(s.sessionId, 'letto');
  await pochiGiri();
  s.leggi();
  const requestId = aperte(s)[0];
  b.registro.accodaMessaggio(s.sessionId, 'non letto');
  b.registro.ferma(s.sessionId);
  assert.deepEqual(aperte(s), [], 'la carta si chiude con lo Stop, non alla fine del giro');
  b.giri[0].concludi('RunFinished', FERMATO);
  await pochiGiri();
  assert.equal((await rispondi(b, s.sessionId, requestId, { status: 'answered', answers: { scelta: 'A' } })).code, 'QUESTION_NOT_PENDING');
  await pochiGiri();
  assert.deepEqual([s.stato().inPausa, s.stato().voci.map((v) => v.testo)], [true, ['non letto']]);
  assert.equal(b.giri.length, 1);
});

test('N1E-D7b — a giro finito una domanda rimandata resta aperta e accetta la risposta: mai una carta che la butta via', async (t) => {
  const b = banco(t);
  const s = await avvia(b);
  chiedi(b.giri[0].input);
  b.registro.accodaMessaggio(s.sessionId, 'intanto fai altro');
  await pochiGiri();
  s.leggi();
  const requestId = aperte(s)[0];
  b.giri[0].concludi('RunFinished', FINITO);
  await pochiGiri();
  assert.deepEqual(aperte(s), [requestId]);
  assert.equal(s.diTipo('UserQuestionResolved').length, 0);
  assert.deepEqual(await rispondi(b, s.sessionId, requestId, { status: 'answered', answers: { scelta: 'A' } }), { ok: true });
});

test('N1E-D8 — permessi, uso del computer e una domanda che il nucleo non dichiara rimandabile restano bloccanti; «sì, fallo» non risponde', async (t) => {
  const b = banco(t, { ...discoInMemoria, computerUseAccesoFn: () => true, ospiteComputerUseFn: (_nome, _argomenti, { sessione }) => sessione.chiediDomanda(DOMANDE) });
  const s = await avvia(b);
  const { input } = b.giri[0];
  const visto = {};
  const segna = (nome, promessa) => { void Promise.resolve(promessa).then((v) => { visto[nome] = v ?? 'sciolta'; }, () => { visto[nome] = 'errore'; }); };
  segna('permesso', input.chiediApprovazioneFn({ tipo: 'shell', comando: 'ls', toolCallId: 'p1' }));
  b.registro.accodaMessaggio(s.sessionId, 'sì, fallo');
  await pochiGiri();
  assert.deepEqual(visto, {}, 'il permesso aspetta');
  segna('schermo', input.onComputerUseFn('computer_use', { task: 'demo' }, { toolCallId: 'u1' }));
  await pochiGiri();
  assert.deepEqual(visto, {}, 'l’uso del computer aspetta');
  assert.equal(aperte(s).length, 1);
  assert.equal(s.diTipo('ApprovalResolved').length, 0);

  const altro = banco(t);
  const s2 = await avvia(altro);
  let sciolta = false;
  void altro.giri[0].input.chiediDomandaFn(DOMANDE, { toolCallId: 'c1' }).then(() => { sciolta = true; });
  altro.registro.accodaMessaggio(s2.sessionId, 'sì, fallo');
  await pochiGiri();
  assert.equal(sciolta, false);
});

test('N1E-D9 — `carteAperte` viaggia con la consegna solo se serve; la coda dice quale carta blocca, si riannuncia e cresce la revisione', async (t) => {
  const b = banco(t, { ...discoInMemoria, computerUseAccesoFn: () => true, ospiteComputerUseFn: (_nome, _argomenti, { sessione }) => sessione.chiediDomanda(DOMANDE) });
  const s = await avvia(b);
  b.registro.accodaMessaggio(s.sessionId, 'senza carte');
  s.leggi();
  assert.equal('carteAperte' in s.diTipo('QueuedMessageDelivered').at(-1), false);
  chiedi(b.giri[0].input);
  await pochiGiri();
  const requestId = aperte(s)[0];
  b.registro.accodaMessaggio(s.sessionId, 'con la carta aperta');
  await pochiGiri();
  assert.equal('aspettaLaCarta' in s.stato(), false, 'una domanda della chat non trattiene niente');
  s.leggi();
  assert.deepEqual(s.diTipo('QueuedMessageDelivered').at(-1).carteAperte, [{ requestId, tipo: 'domanda' }]);

  b.registro.accodaMessaggio(s.sessionId, 'trattenuto');
  const prima = s.stato();
  assert.equal('aspettaLaCarta' in prima, false);
  void b.giri[0].input.onComputerUseFn('computer_use', { task: 'demo' }, { toolCallId: 'u1' });
  await pochiGiri();
  const durante = s.stato();
  assert.equal(durante.aspettaLaCarta, 'uso-del-computer');
  assert.ok(durante.revisione > prima.revisione, 'ciò che si vede è cambiato');
  const annunciate = s.eventi.filter((e) => e.value?.voci && Array.isArray(e.value.voci));
  assert.equal(annunciate.at(-1).value.aspettaLaCarta, 'uso-del-computer', 'la coda si riannuncia da sé');
  await rispondi(b, s.sessionId, aperte(s).find((id) => id !== requestId), { status: 'answered', answers: { scelta: 'A' } });
  await pochiGiri();
  assert.equal('aspettaLaCarta' in s.stato(), false, 'chiusa la carta, il motivo sparisce');
  assert.ok(s.stato().revisione > durante.revisione);

  const { motivoDellAttesa } = await import('../src/session-registry-carte-aperte.mjs');
  const viva = (carta, codaMessaggi = [{ id: 'm', testo: 'ciao' }]) => motivoDellAttesa({ conclusa: false, codaMessaggi, ...carta }, () => 'subito');
  assert.equal(viva({ elicitazionePendente: { requestId: 'e' } }), 'mcp');
  assert.equal(viva({ approvazionePendente: { azione: { tipo: 'abbonamento' } } }), 'abbonamento');
  assert.equal(viva({ approvazionePendente: { azione: { tipo: 'shell' } } }), 'permesso', 'F1b: chi non dice se si rimanda, trattiene');
  assert.equal(viva({ elicitazionePendente: { requestId: 'e' } }, []), null, 'senza un messaggio che aspetta non c’è motivo');
});

test('N1E-D10 — una voce che una finestra sta modificando non scioglie la domanda; liberata (salva o annulla) sì', async (t) => {
  for (const azione of ['salva', 'annulla']) {
    const b = banco(t);
    const s = await avvia(b);
    const { id } = b.registro.accodaMessaggio(s.sessionId, 'bozza').coda.voci.at(-1);
    const presa = await b.registro.modificaCoda(s.sessionId, { id, azione: 'apri', revisione: s.stato().revisione });
    assert.equal(presa.ok, true);
    const d = chiedi(b.giri[0].input);
    await pochiGiri();
    assert.equal(d.esito, undefined, `${azione}: trattenuta, non scioglie`);
    const esito = await b.registro.modificaCoda(s.sessionId, { id, azione, segno: presa.segno, revisione: s.stato().revisione, ...(azione === 'salva' ? { testo: 'definitiva' } : {}) });
    assert.equal(esito.ok, true);
    await pochiGiri();
    assert.equal(d.esito?.status, 'pending', `${azione}: liberata, scioglie`);
    assert.equal(s.leggi()?.testo, azione === 'salva' ? 'definitiva' : 'bozza');
  }
});
