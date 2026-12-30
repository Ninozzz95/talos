/*
 * Riga 316, lotto N1e-E3: un messaggio mandato con un piano da approvare si legge, TALOS continua in Piano e il piano resta da approvare.
 * Registro e disco veri, nucleo finto pilotato a mano. Un riavvio è un registro nuovo sullo stesso disco di prova; una caduta è un disco che
 * da un certo momento non scrive più.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { creaPianoTardivo } from '../src/session-registry-piano-tardivo.mjs';
import { attendiScritture, registraRiga, registraRigaSync } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const finche = async (fatto) => { while (!await fatto()) await respiro(); };
const unPo = async () => { for (let i = 0; i < 30; i += 1) await respiro(); };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const PIANO = '# Primo piano\n\n1. Cambiare a.txt\n2. Provare';
const ALTRO = '# Secondo piano\n\n1. Cambiare b.txt\n2. Provare';
const ALTRA_IMPRONTA = `sha256:${'f'.repeat(64)}`;
const SI = 'procedi-accetta-modifiche';
const NO = 'continua-a-pianificare';

function registroSu(casa, { cade = () => false, rifiuta = () => false } = {}) {
  const giri = [];
  let caduto = false;
  const perso = ({ record }) => { caduto ||= Boolean(cade(record)); return caduto; };
  const discoRotto = ({ record }) => { if (rifiuta(record)) throw Object.assign(new Error('disco pieno'), { code: 'ENOSPC' }); };
  const registro = createSessionRegistry({
    cartellaStore: casa.store,
    registraRigaFn: async (riga, ...resto) => { discoRotto(riga); return perso(riga) ? undefined : registraRiga(riga, ...resto); },
    registraRigaSyncFn: (riga, ...resto) => { discoRotto(riga); return perso(riga) ? undefined : registraRigaSync(riga, ...resto); },
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: (tipo, esito) => { input.onEvento({ type: tipo, threadId: 't', runId: 'r' }); concludi(esito); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, cartellaLibera, consegna }) => ({ cartella: cartellaLibera ?? cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: casa.progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
  });
  return { registro, giri };
}

function vista(b, sessionId) {
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e));
  const piani = () => eventi.filter((e) => e.name === 'talos.plan').map((e) => e.value);
  const proposte = () => piani().filter((v) => v.status === 'proposed');
  return { ...b, sessionId, eventi, piani, proposte,
    stati: () => piani().map((v) => v.status),
    aperti: () => proposte().filter((p) => !piani().some((v) => v.requestId === p.requestId && v.status !== 'proposed')).map((v) => v.requestId),
    scegli: (piano, decisione, altro = {}) => b.registro.rispondiPiano(sessionId, { requestId: piano.requestId, decisione, hash: piano.hash, ...altro }),
    riga: () => b.registro.elenca().find((s) => s.sessionId === sessionId),
    coda: () => { const c = b.registro.statoCoda(sessionId); return [c.inPausa, c.voci.map((v) => v.origine ?? v.testo)]; } };
}
function chatNuova(t, impostazioni = {}, avvio = {}) {
  const casa = { store: cartellaDiProva('coda316e3-store-'), progetto: cartellaDiProva('coda316e3-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const b = registroSu(casa, impostazioni);
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'prepara il lavoro', modalitaOperativa: 'piano', permessi: 'Read only', ...avvio });
  return { ...vista(b, sessionId), casa };
}
async function riavvia(s, impostazioni = {}) {
  await attendiScritture({ cartellaStore: s.casa.store });
  const b = registroSu(s.casa, impostazioni);
  assert.ok((await b.registro.ripristina()).ripristinate >= 1, 'premessa: la chat si riapre');
  return { ...vista(b, s.sessionId), casa: s.casa };
}
const righe = (s) => readFileSync(join(s.casa.store, `${s.sessionId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r));

const chiamata = (id, plan) => ({ role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name: 'present_plan', arguments: JSON.stringify({ plan }) } }] });
const presenta = (s, plan = PIANO, toolCallId = 'p1', giro = s.giri.at(-1), storia = [{ role: 'user', content: 'prepara il lavoro' }]) => giro.input
  .presentaPianoFn({ plan, toolCallId, rimandabile: true, messaggi: [...storia, chiamata(toolCallId, plan)] });
const legge = (s) => s.giri.at(-1).input.codaMessaggiFn({ traIPassi: true }) ?? null;
/** Un'attesa che col codice di prima non finirebbe: si dice con un'asserzione, non col tempo massimo della prova. */
const entroPoco = (attesa, cosa) => Promise.race([attesa, new Promise((_r, no) => { setTimeout(() => no(new assert.AssertionError({ message: `non è arrivato: ${cosa}` })), 1500).unref?.(); })]);
/** Il piano proposto, il messaggio della persona salvato e letto. Torna la proposta ancora aperta. */
async function rimanda(s, { testo = 'intanto guarda c.txt', letto = true, plan, toolCallId, storia } = {}) {
  const attesa = presenta(s, plan, toolCallId, s.giri.at(-1), storia);
  s.registro.accodaMessaggio(s.sessionId, testo);
  const esito = await entroPoco(attesa, 'lo scioglimento del piano');
  assert.deepEqual([esito.status, esito.reason], ['pending', 'person_sent_message']);
  if (letto) assert.equal(legge(s)?.testo, testo);
  return s.proposte().at(-1);
}
async function finisci(s, tipo = 'RunFinished', esito = FINITO) {
  s.giri.at(-1).concludi(tipo, esito);
  await s.registro.attendiAssestamento(s.sessionId);
}
const chiuso = (s, piano) => s.piani().filter((v) => v.requestId === piano.requestId && v.status !== 'proposed').map((v) => [v.status, v.motivo, v.da]);

test('N1E3-0 — senza messaggi in mezzo la sequenza è quella di sempre, dichiarata rimandabile o no', async (t) => {
  for (const rimandabile of [true, undefined]) {
    const s = chatNuova(t);
    const attesa = s.giri[0].input.presentaPianoFn({ plan: PIANO, toolCallId: 'p1', messaggi: [{ role: 'user', content: 'c' }, chiamata('p1', PIANO)], ...(rimandabile ? { rimandabile } : {}) });
    const [proposta] = s.proposte();
    assert.deepEqual([s.riga().inAttesaPiano, s.aperti()], [true, [proposta.requestId]]);
    assert.deepEqual(Object.keys(proposta), ['schema', 'planId', 'sessionId', 'revision', 'status', 'content', 'model', 'at', 'requestId', 'hash', 'toolCallId', 'ripristinabile']);
    assert.deepEqual(await s.scegli(proposta, SI), { ok: true });
    assert.deepEqual(await attesa, { decisione: SI, revision: 1, hash: proposta.hash, livelloAccesso: 'scrittura-progetto' });
    assert.deepEqual(s.eventi.map((e) => e.name ?? e.type).filter((n) => n !== 'talos.contesto'), ['RunStarted', 'talos.plan', 'talos.plan', 'talos.impostazioni-sessione']);
    assert.deepEqual(Object.keys(s.piani()[1]), ['schema', 'planId', 'sessionId', 'revision', 'status', 'decisione', 'requestId', 'hash', 'toolCallId', 'da', 'at']);
    assert.deepEqual([s.riga().inAttesaPiano, s.coda(), s.giri.length], [false, [false, []], 1]);
  }
});

test('N1E3-1 — il messaggio scioglie il piano e si legge; la scheda resta aperta, e un «sì» in chat non la approva', async (t) => {
  const s = chatNuova(t);
  const attesa = presenta(s);
  const [proposta] = s.proposte();
  s.registro.accodaMessaggio(s.sessionId, 'sì, fallo');
  assert.deepEqual(await entroPoco(attesa, 'lo scioglimento'), { status: 'pending', reason: 'person_sent_message', revision: 1, hash: proposta.hash });
  assert.equal(legge(s)?.testo, 'sì, fallo');
  const consegnato = s.eventi.find((e) => e.type === 'QueuedMessageDelivered');
  assert.deepEqual(consegnato.carteAperte, [{ requestId: proposta.requestId, tipo: 'piano' }]);
  assert.deepEqual([s.stati(), s.aperti()], [['proposed'], [proposta.requestId]]);
  assert.deepEqual([s.riga().inAttesaPiano, s.riga().modalitaOperativa], [false, 'piano'], 'TALOS va avanti, in Piano');
  assert.equal(s.eventi.some((e) => e.name === 'talos.impostazioni-sessione'), false);
  await finisci(s);
  assert.deepEqual([s.aperti(), s.riga().inAttesaPiano], [[proposta.requestId], true], 'a giro finito la chat aspetta la persona');
});

test('N1E3-1b — un messaggio già in coda quando arriva il piano lo scioglie subito, nuovo o presentato di nuovo', async (t) => {
  const s = chatNuova(t);
  for (const [toolCallId, testo] of [['p1', 'prima guarda c.txt'], ['p2', 'e poi d.txt']]) {
    s.registro.accodaMessaggio(s.sessionId, testo);
    const esito = await entroPoco(presenta(s, PIANO, toolCallId), `lo scioglimento di ${toolCallId}`);
    assert.deepEqual([esito.status, esito.reason], ['pending', 'person_sent_message']);
    assert.equal(legge(s)?.testo, testo);
    assert.deepEqual([s.stati(), s.aperti()], [['proposed'], [s.proposte()[0].requestId]], 'una scheda sola, ancora aperta');
  }
});

test('N1E3-2 — il sì tardivo a giro vivo: si salva, entra una volta, porta modo e permesso; la doppia risposta è una consegna', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  assert.equal((await s.scegli({ ...proposta, hash: ALTRA_IMPRONTA }, SI)).code, 'PLAN_STALE');
  assert.deepEqual(s.stati(), ['proposed'], 'un sì a un altro testo non vale');
  const [una, due] = await Promise.all([s.scegli(proposta, SI), s.scegli(proposta, SI)]);
  assert.deepEqual([una, due], [{ ok: true }, { ok: true }]);
  assert.equal((await s.scegli(proposta, NO)).code, 'PLAN_NOT_PENDING', 'vince la prima');
  assert.deepEqual([s.stati(), s.riga().modalitaOperativa, s.riga().permessi], [['proposed', 'approved'], 'normale', 'Workspace write']);
  assert.deepEqual(s.coda(), [false, ['risposta-piano']]);
  const letta = legge(s);
  assert.deepEqual(letta.pianoDeciso, { decisione: SI, livelloAccesso: 'scrittura-progetto' });
  assert.match(letta.testo, /# Primo piano/u);
  assert.notEqual(letta.dallaPersona, true, 'un file nominato dal piano non diventa una richiesta della persona');
  assert.equal(legge(s), null);
  const consegna = s.eventi.filter((e) => e.type === 'QueuedMessageDelivered').at(-1);
  assert.deepEqual([consegna.codaId, consegna.origine, consegna.requestId, consegna.carteAperte ?? []], [proposta.requestId, 'risposta-piano', proposta.requestId, []]);
  assert.equal(s.giri.length, 1);
});

test('N1E3-2b — il permesso è quello del momento in cui si legge; a giro vivo il Piano non si rimette, e una chat in Piano resta in Piano', async (t) => {
  const s = chatNuova(t);
  await s.scegli(await rimanda(s), SI);
  await s.registro.aggiornaImpostazioni(s.sessionId, { permessi: 'Read only' });
  assert.equal(legge(s).pianoDeciso.livelloAccesso, 'lettura');
  assert.equal((await s.registro.aggiornaImpostazioni(s.sessionId, { modalitaOperativa: 'piano' })).code, 'SESSION_NOT_READY');
  const { comeLeggeLaScelta } = creaPianoTardivo({ livelloDaPermessi: () => 'accesso-pieno' });
  const letta = comeLeggeLaScelta({ decisione: SI }, 'Go ahead', { modalitaOperativa: 'piano', permessi: 'Full access' });
  assert.equal(letta?.pianoDeciso, undefined);
  assert.match(JSON.stringify(letta), /Plan mode again/u);
});

test('N1E3-3 — il sì tardivo a giro finito fa partire un giro solo, fuori dal Piano, col testo del piano', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  await finisci(s);
  assert.deepEqual(await s.scegli(proposta, 'procedi-con-conferma'), { ok: true });
  await finche(() => s.giri.length === 2);
  assert.match(JSON.stringify(s.giri[1].input.task), /Primo piano/u);
  assert.notEqual(s.giri[1].input.modalitaOperativa, 'piano');
  await finche(() => s.eventi.filter((e) => e.type === 'RunStarted').length === 2);
  const { input } = s.eventi.filter((e) => e.type === 'RunStarted')[1];
  assert.deepEqual([input.origine, input.codaId], ['risposta-piano', proposta.requestId]);
  assert.deepEqual(await s.scegli(proposta, 'procedi-con-conferma'), { ok: true });
  await unPo();
  assert.deepEqual([s.giri.length, s.coda(), s.riga().permessi], [2, [false, []], 'On request']);
});

test('N1E3-4 — il no tardivo porta la correzione e resta in Piano', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  assert.deepEqual(await s.scegli(proposta, NO, { feedback: 'prima le prove' }), { ok: true });
  const letta = legge(s);
  assert.match(JSON.stringify(letta), /prima le prove/u);
  assert.equal(letta?.pianoDeciso, undefined);
  assert.deepEqual([s.stati(), s.riga().modalitaOperativa, s.riga().permessi], [['proposed', 'changes-requested'], 'piano', 'Read only']);
});

test('N1E3-5 — un piano nuovo chiude il vecchio prima di proporsi; il sì al vecchio non vale più', async (t) => {
  const s = chatNuova(t);
  const vecchio = await rimanda(s);
  void presenta(s, ALTRO, 'p2');
  assert.deepEqual(s.piani().map((v) => [v.status, v.revision, v.motivo ?? null]), [['proposed', 1, null], ['cancelled', 1, 'interrotta'], ['proposed', 2, null]]);
  assert.equal((await s.scegli(vecchio, SI)).code, 'PLAN_NOT_PENDING');
  const nuovo = s.proposte().at(-1);
  assert.deepEqual([s.aperti(), nuovo.planId === vecchio.planId, s.riga().modalitaOperativa], [[nuovo.requestId], true, 'piano']);
});

test('N1E3-6 — lo stesso piano presentato di nuovo torna ad aspettare sulla stessa scheda', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  const attesa = presenta(s, PIANO, 'p2');
  assert.deepEqual([s.stati(), s.riga().inAttesaPiano], [['proposed'], true]);
  assert.deepEqual(await s.scegli(proposta, SI), { ok: true });
  assert.equal((await entroPoco(attesa, 'la scelta')).decisione, SI);
  assert.deepEqual([s.coda(), s.stati()], [[false, []], ['proposed', 'approved']], 'la scelta arriva come esito, non anche dalla coda');
});

test('N1E3-6b — un piano presentato mentre la scelta aspetta in coda: prima si legge la scelta', async (t) => {
  const s = chatNuova(t);
  await s.scegli(await rimanda(s), SI);
  const esito = await entroPoco(presenta(s, ALTRO, 'p2'), 'il rinvio');
  assert.deepEqual([esito.status, esito.sceltaInArrivo], ['pending', true]);
  assert.deepEqual(s.stati(), ['proposed', 'approved'], 'nessun secondo piano sulla scheda');
  assert.equal(legge(s).pianoDeciso.decisione, SI);
});

test('N1E3-7 — conversazione pulita tardiva a giro vivo: una chat nuova col piano, qui si resta in Piano', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  assert.deepEqual(await s.scegli(proposta, 'conversazione-pulita'), { ok: true });
  const altre = s.registro.elenca().filter((x) => x.sessionId !== s.sessionId);
  assert.deepEqual([altre.length, s.riga().modalitaOperativa, s.coda()], [1, 'piano', [false, ['risposta-piano']]]);
  assert.equal(s.piani().at(-1).nuovaSessionId, altre[0].sessionId);
  const letta = s.giri[0].input.codaMessaggiFn({ traIPassi: true });
  assert.equal(letta?.pianoDeciso, undefined);
  assert.equal(typeof letta === 'string' ? letta.trim() !== '' : Boolean(letta), true);
});

test('N1E3-8 — il disco rifiuta la scelta: il piano resta aperto, il modo non cambia, e si può riprovare', async (t) => {
  let rotto = false;
  const s = chatNuova(t, { rifiuta: (r) => rotto && r?.name === 'talos.plan' && r.value.status === 'approved' });
  const proposta = await rimanda(s);
  rotto = true;
  assert.equal((await s.scegli(proposta, SI)).code, 'PLAN_DECISION_NOT_SAVED');
  assert.deepEqual([s.riga().modalitaOperativa, s.riga().permessi, s.coda()], ['piano', 'Read only', [false, []]]);
  rotto = false;
  assert.deepEqual(await s.scegli(proposta, SI), { ok: true });
  assert.deepEqual([s.riga().modalitaOperativa, s.coda()], ['normale', [false, ['risposta-piano']]]);
});

test('N1E3-9 — Stop, chat chiusa e storia tornata indietro chiudono anche il piano rimandato', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  s.registro.ferma(s.sessionId);
  assert.deepEqual(chiuso(s, proposta), [['cancelled', 'fermato', 'persona']]);
  assert.equal((await s.scegli(proposta, SI)).code, 'PLAN_NOT_PENDING');
  assert.equal(s.riga().modalitaOperativa, 'piano');

  const altra = chatNuova(t);
  const suo = await rimanda(altra);
  await finisci(altra);
  assert.equal(altra.registro.chiudiSessione(altra.sessionId).ok, true);
  assert.deepEqual(chiuso(altra, suo), [['cancelled', 'fermato', 'persona']]);
  assert.equal((await altra.scegli(suo, SI)).code, 'PLAN_NOT_PENDING');

  const indietro = chatNuova(t);
  const tolto = await rimanda(indietro);
  await finisci(indietro);
  const { _sequenza } = indietro.eventi.find((e) => e.type === 'RunStarted');
  assert.equal((await indietro.registro.rimuoviMessaggio(indietro.sessionId, `giro:${_sequenza}`)).ok, true);
  assert.deepEqual(chiuso(indietro, tolto), [['cancelled', 'interrotta', 'sistema']]);
  assert.equal((await indietro.scegli(tolto, SI)).code, 'PLAN_NOT_PENDING');
  const dopo = await riavvia(indietro);
  assert.deepEqual([dopo.aperti(), (await dopo.scegli(tolto, SI)).code, dopo.giri.length], [[], 'PLAN_NOT_PENDING', 0]);
});

test('N1E3-10 — riavvio: il piano torna aperto sulla sua scheda; il sì fa partire un giro, e al riavvio dopo non rientra', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  await finisci(s);
  const dopo = await riavvia(s);
  assert.deepEqual([dopo.aperti(), dopo.giri.length, dopo.riga().inAttesaPiano, dopo.riga().modalitaOperativa], [[proposta.requestId], 0, true, 'piano']);
  assert.equal((await dopo.scegli({ ...proposta, hash: ALTRA_IMPRONTA }, SI)).code, 'PLAN_STALE');
  assert.deepEqual(await dopo.scegli(proposta, SI), { ok: true });
  await finche(() => dopo.giri.length === 1);
  assert.match(JSON.stringify(dopo.giri[0].input.task), /Primo piano/u);
  await finisci(dopo);
  const ancora = await riavvia(dopo);
  assert.deepEqual([ancora.aperti(), ancora.coda(), ancora.giri.length], [[], [false, []], 0]);
  assert.deepEqual(await ancora.scegli(proposta, SI), { ok: true }, 'la stessa scelta vale ancora');
  await unPo();
  assert.equal(ancora.giri.length, 0);
});

test('N1E3-10b — riavvio a metà giro: la storia ha un esito solo per la chiamata del piano, «ancora aperto»', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  const dopo = await riavvia(s);
  assert.deepEqual(dopo.aperti(), [proposta.requestId]);
  assert.deepEqual(await dopo.scegli(proposta, SI), { ok: true });
  await finche(() => dopo.giri.length === 1);
  const storia = JSON.stringify(dopo.giri[0].input);
  assert.equal(storia.split('person_sent_message').length - 1, 1);
});

test('N1E3-11 — caduta fra il salvataggio della scelta e quello della coda: la scelta rientra una volta, in pausa', async (t) => {
  let id = null;
  const s = chatNuova(t, { cade: (r) => r?.tipo === 'coda' && r.voci.some((v) => v.id === id) });
  const proposta = await rimanda(s);
  id = proposta.requestId;
  await finisci(s);
  assert.deepEqual(await s.scegli(proposta, SI), { ok: true });
  await finche(() => s.giri.length === 2);
  await attendiScritture({ cartellaStore: s.casa.store });
  assert.deepEqual([righe(s).some((r) => r.value?.status === 'approved'), righe(s).some((r) => r.tipo === 'coda' && r.voci.some((v) => v.id === id))], [true, false], 'premessa: salvata, mai in coda');
  const dopo = await riavvia(s);
  assert.deepEqual([dopo.aperti(), dopo.coda(), dopo.giri.length], [[], [true, ['risposta-piano']], 0]);
  const ancora = await riavvia(dopo);
  assert.deepEqual(ancora.coda(), [true, ['risposta-piano']], 'già in coda: non raddoppia');
  assert.equal((await ancora.registro.inviaDallaCoda(s.sessionId, id)).ok, true);
  await finche(() => ancora.giri.length === 1);
  await finisci(ancora);
  assert.deepEqual((await riavvia(ancora)).coda(), [false, []], 'già consegnata: niente');
});

test('N1E3-12 — rimandato, presentato di nuovo e deciso come esito: dopo un riavvio la scelta non rientra dalla coda', async (t) => {
  const s = chatNuova(t);
  const proposta = await rimanda(s);
  const storia = [{ role: 'user', content: 'prepara il lavoro' }, chiamata('p1', PIANO), { role: 'tool', tool_call_id: 'p1', content: JSON.stringify({ status: 'pending', reason: 'person_sent_message' }) }, { role: 'user', content: 'intanto' }];
  const attesa = presenta(s, PIANO, 'p2', s.giri[0], storia);
  await s.scegli(proposta, SI);
  await attesa;
  const dopo = await riavvia(s);
  assert.deepEqual([dopo.aperti(), dopo.coda()], [[], [false, []]]);
});
