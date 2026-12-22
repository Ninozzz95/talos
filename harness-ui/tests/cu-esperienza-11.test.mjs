/**
 * P11: the send card reaches the person's screen (the floating bar) and their answer comes back to `chiedi`.
 * Only the authenticated person's browser session (session cookie, same origin, the `control` route) can answer; the answer must
 * match requestId, revision and fingerprint of the CURRENT card; a stale, replayed or late answer gives null; «Annulla tutto»
 * and «Faccio io» never send; the hidden state has no buttons; with the switch off (default) the card is never shown.
 * Local HTTP server on 127.0.0.1 only, no mail, no clicks on the PC.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { creaSupervisione } from '../src/computer-use/supervisione.mjs';
import { conEsperienza } from '../src/computer-use/esperienza-http.mjs';
import { portaRevisioneInvio } from '../src/computer-use/conferma-invio.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { NOME_COOKIE, valoreDelCookie } from '../src/gettone.mjs';
import { montaBarra } from '../frontend/src/components/computer-use/barra-supervisione.js';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { documento, clic } from '../frontend/tests/unit/aiuto-dom-blocchi.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const token = 'e'.repeat(64);
const flags = { approvedExperience: true, permissionCenter: true, floatingBar: true, privateHandoff: false, liveSteering: false, paymentReceipt: false };
const msg = (mod = {}) => ({ complete:true,bccReadable:true,from:'acquisti@studio.example',app:'Chrome',origin:'https://posta.example',
  recipients:[{ role:'to',name:'Marta Riva',address:'marta@onda.example' },{ role:'bcc',address:'ada@studio.example' }],
  subject:'Preventivo audio',body:'Buongiorno, in allegato la proposta.',attachments:[{ name:'Preventivo.pdf',size:148000,sha256:sha('a') }],...mod });
const finche = async (f,cosa) => {
  for (let i = 0; i < 300; i++) { if (await f()) return; await new Promise(r => setTimeout(r,10)); }
  assert.fail('timeout: ' + cosa);
};
const PENDENTE = Symbol('pendente');
const ancora = p => Promise.race([p,new Promise(r => setImmediate(() => r(PENDENTE)))]);

async function banco(t,{ sendReview = true,tettoMs = 120000 } = {}) {
  const s = creaSupervisione({ esp: { attiva: () => true, leggi: () => ({ ...flags, revision: 1, sendReview, alwaysConfirmSend: true }) },
    registro: { generazione: () => 1 }, modello: () => 'm', acceso: () => true, prepara: async () => ({ ready: true, model: { provider: 'x', local: false } }),
    pendente: () => null, rispondi: async () => ({ ok: true }), ferma: () => true,
    richiedi: async () => ({ ok: true, at: Date.now(), epoch: 1, fuoco: false, zone: [{ x: 0, y: 900, w: 400, h: 120 }] }) });
  let hud = null, fine;
  const giro = s.avvolgi(async (n,a,c) => { hud = c.sessione.hud; await new Promise(r => { fine = r; }); return { ok: true }; })('computer_use',{ task: 'Chrome' },
    { toolCallId: 't', segnale: new AbortController().signal, livelloAccesso: 'normale', sessione: { sessionId: 's', giroId: 'r', testoDellaPersona: 'x', emetti() {} } });
  await finche(() => hud,'hud');
  await hud.osserva({ app: 'Chrome', dominio: 'https://posta.example' });
  const server = createServer(conEsperienza((req,res) => res.writeHead(404).end(),{ token, esp: { attiva: () => true, leggi: () => flags },
    supervisione: s, acceso: () => true, prepara: async () => ({ ready: true }) }));
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => { fine?.(); await giro; server.closeAllConnections(); server.close(); });
  const call = (path,body,headers = {}) => fetch(origin + '/api/v1/computer-use/' + path,{ method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body), headers: { origin, 'content-type': 'application/json', cookie: NOME_COOKIE + '=' + valoreDelCookie(token), ...headers } });
  const porta = portaRevisioneInvio({ impostazioni: hud.impostazioniInvio, registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(),'cu-p11-')),'pending')),
    mostra: hud.mostraInvio, tettoMs });
  const stato = async () => (await (await call('supervision?sessionId=s' + (hud.istantanea()?.requestId ? '&requestId=' + hud.istantanea().requestId : ''))).json()).data;
  const risposta = (vista,mod = {},payload = {}) => ({ sessionId: 's', runId: 'r', toolCallId: 't', commandId: randomUUID(),
    expectedRevision: vista.revision, action: 'sendAnswer', ...mod,
    payload: { action: 'send', requestId: vista.send.requestId, revision: vista.send.revision, fingerprint: vista.send.fingerprint, ...payload } });
  return { s, hud, porta, call, stato, risposta, origin };
}
async function carta(b) {
  const r = b.porta.revisione.richiedi(msg());
  assert.equal(r.ok,true);
  const p = b.porta.chiedi({ card: { ...r.card,fullAccess: false },scena: '06',approvalToken: r.approvalToken });
  await finche(() => b.hud.istantanea()?.phase === 'send','card shown');
  return { r,p,vista: await b.stato() };
}

test('P11-01 · the right answer from the person goes through: the card comes back with the token kept on the host',async t => {
  const b = await banco(t);
  const { r,p,vista } = await carta(b);
  assert.equal(vista.phase,'send');
  assert.equal(vista.send.requestId,r.card.requestId);
  assert.equal(vista.send.fingerprint,r.card.fingerprint);
  assert.equal(JSON.stringify(vista).includes(r.approvalToken),false,'the token never reaches the screen');
  const res = await b.call('control',b.risposta(vista));
  assert.equal(res.status,200);
  const x = await p;
  assert.deepEqual({ ...x,approvalToken: undefined },{ action: 'send',requestId: r.card.requestId,revision: r.card.revision,fingerprint: r.card.fingerprint,approvalToken: undefined });
  assert.equal(x.approvalToken,r.approvalToken);
  assert.equal(b.porta.revisione.rispondi(x).status,'authorized');
  assert.notEqual(b.hud.istantanea().phase,'send','the card goes away after the answer');
});

test('P11-02 · wrong cookie, cross-origin, stale revision, wrong fingerprint: refused, chiedi still waits, nothing sent',async t => {
  const b = await banco(t);
  const { p,vista } = await carta(b);
  const pochi = [
    [b.risposta(vista),{ cookie: '' },401],
    [b.risposta(vista),{ cookie: NOME_COOKIE + '=' + valoreDelCookie('f'.repeat(64)) },401],
    [b.risposta(vista),{ origin: 'https://posta.example' },403],
    [b.risposta(vista),{ 'sec-fetch-site': 'cross-site' },403],
    [b.risposta(vista,{},{ revision: vista.send.revision - 1 }),{},409],
    [b.risposta(vista,{ expectedRevision: vista.revision - 1 }),{},409],
    [b.risposta(vista,{},{ fingerprint: '0'.repeat(64) }),{},409],
    [b.risposta(vista,{},{ requestId: randomUUID() }),{},409],
    [b.risposta(vista,{},{ action: 'approveAll' }),{},400],
    [b.risposta(vista,{},{ approvalToken: 'x' }),{},400],
  ];
  for (const [corpo,headers,atteso] of pochi) {
    const res = await b.call('control',corpo,headers);
    assert.equal(res.status,atteso,JSON.stringify(headers) + JSON.stringify(corpo.payload));
    assert.equal(await ancora(p),PENDENTE,'no answer reached chiedi');
  }
  assert.equal(b.porta.revisione.stato().status,'requested','nothing authorized');
  assert.equal(b.porta.revisione.primaDellInvio(msg()).ok,false);
  b.hud.chiudi();
  assert.equal(await p,null);
});

test('P11-03 · replay and a second answer to the same requestId are ignored',async t => {
  const b = await banco(t);
  const { p,vista } = await carta(b);
  const no = b.risposta(vista,{},{ action: 'deny' });
  assert.equal((await b.call('control',no)).status,200);
  const x = await p;
  assert.equal(x.action,'deny');
  assert.equal((await b.call('control',no)).status,409,'the same command again');
  assert.equal((await b.call('control',b.risposta(vista,{ expectedRevision: (await b.stato()).revision }))).status,409,'a new send for the old card');
  assert.equal(b.porta.revisione.rispondi(x).status,'cancelled');
  assert.equal(b.porta.revisione.primaDellInvio(msg()).ok,false,'nothing sent');
});

test('P11-04 · timeout: the card goes away, a late answer is refused and chiedi gives null',async t => {
  const b = await banco(t,{ tettoMs: 60 });
  const { p,vista } = await carta(b);
  assert.equal(await p,null);
  await finche(() => b.hud.istantanea()?.phase !== 'send','card removed');
  const res = await b.call('control',b.risposta(vista,{ expectedRevision: (await b.stato()).revision }));
  assert.equal(res.status,409);
  assert.equal(b.porta.revisione.stato().status,'requested');
  assert.equal(b.porta.revisione.primaDellInvio(msg()).ok,false);
});

test('P11-05 · «Annulla tutto» and «Faccio io» from the card never send',async t => {
  for (const action of ['cancelAll','deny','take']) {
    const b = await banco(t);
    const { p,vista } = await carta(b);
    assert.equal((await b.call('control',b.risposta(vista,{},{ action }))).status,200,action);
    const x = await p;
    assert.notEqual(x.action,'send',action);
    const e = b.porta.revisione.rispondi(x);
    assert.equal(e.status,'cancelled',action);
    assert.equal(b.porta.revisione.primaDellInvio(msg()).ok,false,action);
  }
});

test('P11-06 · end to end on the bar: the person clicks «Invia» in the card, the bar posts the answer with the cookie',async t => {
  impostaLingua('it');
  const b = await banco(t);
  const doc = documento(); doc.documentElement = doc.createElement('html');
  const inviati = [];
  const win = { crypto: globalThis.crypto, open() {}, addEventListener() {}, fetch: async (percorso,opts) => {
    inviati.push(JSON.parse(opts.body));
    return fetch(b.origin + percorso,{ ...opts,headers: { ...opts.headers,origin: b.origin,cookie: NOME_COOKIE + '=' + valoreDelCookie(token) } });
  } };
  montaBarra(doc,win);
  const { p } = await carta(b);
  assert.equal(win.talosHud({ tipo: 'cu-hud',stato: b.hud.istantanea() }),true,'the bar accepts the send phase');
  const invia = doc.body.querySelector('[data-a="approve"]');
  assert.ok(invia,'the card has the send button');
  clic(invia);
  const x = await p;
  assert.equal(x.action,'send');
  assert.equal(inviati.length,1);
  assert.equal(inviati[0].action,'sendAnswer');
  assert.equal(b.porta.revisione.rispondi(x).status,'authorized');
});

test('P11-07 · the hidden state has no buttons and cannot be answered',async t => {
  impostaLingua('it');
  const b = await banco(t);
  b.porta.leggi({ elementi: [] });
  b.porta.rifiuto('hidden');
  await finche(() => b.hud.istantanea()?.phase === 'send','hidden shown');
  const vista = await b.stato();
  assert.equal(vista.send.status,'cancelled');
  const doc = documento(); doc.documentElement = doc.createElement('html');
  const win = { crypto: globalThis.crypto, open() {}, addEventListener() {}, fetch: async () => assert.fail('no request') };
  montaBarra(doc,win);
  assert.equal(win.talosHud({ tipo: 'cu-hud',stato: b.hud.istantanea() }),true);
  const sezione = doc.body.querySelector('section[role="alert"]');
  assert.ok(sezione,'the hidden card is shown');
  assert.equal(sezione.querySelectorAll('button').length,0,'no buttons in the hidden card');
  for (const a of ['approve','send','deny','take']) assert.equal(doc.body.querySelector('[data-a="' + a + '"]'),null,a);
  const res = await b.call('control',{ sessionId: 's', runId: 'r', toolCallId: 't', commandId: randomUUID(), expectedRevision: vista.revision,
    action: 'sendAnswer', payload: { action: 'send', requestId: 'x', revision: 1, fingerprint: '0'.repeat(64) } });
  assert.equal(res.status,409);
});

test('P11-08 · the port is off by default: the card is never shown and chiedi gives null',async t => {
  const b = await banco(t,{ sendReview: false });
  assert.equal(b.hud.revisioneInvii,false);
  const r = b.porta.revisione.richiedi(msg());
  assert.equal(r.ok,false);
  assert.equal(await b.porta.chiedi({ card: r.card,approvalToken: r.approvalToken }),null);
  // Even a well formed card pushed straight to the bar is refused while the switch is off.
  const finta = { requestId: randomUUID(),revision: 1,status: 'requested',fingerprint: '1'.repeat(64),count: 1 };
  assert.equal(b.hud.mostraInvio({ app: 'Chrome',requestId: finta.requestId,send: finta }),null,'refused at once, no card waiting');
  assert.notEqual(b.hud.istantanea().phase,'send');
  const vista = await b.stato();
  assert.notEqual(vista.phase,'send');
  assert.equal(vista.send,undefined);
});
