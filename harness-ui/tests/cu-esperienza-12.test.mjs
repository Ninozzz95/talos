/**
 * P12 (review of P07-P11, ALTO-1 and ALTO-2): the send card is bound to WHAT is actually sent.
 * ALTO-1: the card and its fingerprint carry the send element (ref, accessible name, the compose window it sits in) and the kind of
 * action (click or key). Only a click on a «Invia»/«Send» button inside the compose window that was read, or Enter / Ctrl+Enter in a
 * field of that same window, is the approved send; any other send-like action stops. At the click the element and its window are
 * compared again: a mismatch sends nothing and stops with 'invio-cambiato'.
 * ALTO-2: the «yes» is single-use, bound to that exact action and expires quickly (30 s by default). After 'invio-cambiato' and a new
 * card the same action is re-run at once; the model never gets a live yes back.
 * Fake helper, fake bar, fake model: no mail, no clicks, no network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { portaRevisioneInvio, creaRevisioneInvio } from '../src/computer-use/conferma-invio.mjs';

const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const rq = (x, y, w, h) => ({ rettangolo: { x, y, w, h } });
const OTP = 'Il mio codice OTP è 482913';
// The page of the review: an email to Marta and a «Supporto» chat with its own «Invia». `corpo` lets the body change between reads.
const pagina = ({ corpo = () => 'Ciao Marta, a presto.', riquadri = false, invNellaChat = () => false, pausa = () => false } = {}) => () => {
  const r = (x, y, w, h) => (riquadri ? rq(x, y, w, h) : {});
  return { ...(pausa() ? { pausa: 'persona' } : {}), frenoArmato: true, app: 'chrome', titolo: 'Posta', dominio: 'posta.example', elementi: [
    ...(riquadri ? [el('fin', 'finestra', 'Nuovo messaggio', r(0, 0, 600, 600)), el('sup', 'finestra', 'Supporto', r(700, 0, 300, 400))] : []),
    el('da', 'campo', 'Da', { valore: 'acquisti@studio.example', ...r(10, 10, 500, 20) }),
    el('a', 'campo', 'A', { valore: 'marta@onda.example', ...r(10, 40, 500, 20) }),
    el('ccn', 'campo', 'Ccn', { valore: 'ada@studio.example', ...r(10, 70, 500, 20) }),
    el('ogg', 'campo', 'Oggetto', { valore: 'Saluti', ...r(10, 100, 500, 20) }),
    el('m', 'campo', 'Messaggio', { valore: corpo(), ...r(10, 130, 500, 300) }),
    el('inv', 'pulsante', 'Invia', invNellaChat() ? r(710, 350, 60, 30) : r(10, 500, 80, 30)),
    el('cm', 'campo', 'Scrivi una risposta a Supporto', { valore: OTP, ...r(710, 300, 200, 30) }),
    el('cinv', 'pulsante', 'Invia', r(920, 300, 60, 30))] };
};
const tasti = (ref, combinazione) => ({ tipo: 'tasti', ref, combinazione, tasti: combinazione.split('+') });

async function giro({ passi, scena = pagina(), adesso, validitaSiMs, dopoLaCarta, altrePorte = {} } = {}) {
  const carte = []; const eseguite = []; let k = 0;
  const porta = portaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu12-')), 'p')),
    adesso, validitaSiMs,
    mostra: async (d) => { carte.push(d.send); dopoLaCarta?.(); return { action: 'approve', requestId: d.send.requestId, revision: d.send.revision, fingerprint: d.send.fingerprint }; } });
  const porte = { guarda: async () => scena(), chiedi: async () => (++k <= passi.length ? { azioni: [passi[k - 1]] } : { fine: { riuscito: true } }),
    agisci: async (a, b, s, partita) => { partita?.(); eseguite.push({ tipo: a.tipo, ref: a.ref, passo: k }); return { esito: 'non-verificabile', modo: 'sottofondo', dispatched: true }; },
    bersaglio: (a, s) => s.elementi.find((e) => e.ref === a.ref) ?? null, chiediPersona: async () => 'si', attendi: async () => {}, emetti: () => {},
    adesso: (() => { let t = 0; return () => (t += 10); })(), revisioneInvio: porta, ...altrePorte };
  const fine = await eseguiCompito({ testoDellaPersona: 'manda la mail a marta@onda.example', politica: POLITICHE.pcNormale, porte });
  return { carte, eseguite, fine, stato: porta.revisione.stato().status };
}
const partiteDallaChat = (eseguite) => eseguite.filter((x) => x.ref === 'cm' || x.ref === 'cinv');

test('poc-bersaglio: the «Invia» of the chat does not go out on the card of the email', async () => {
  const r = await giro({ passi: [{ tipo: 'premi', ref: 'cinv' }] });
  assert.deepEqual(partiteDallaChat(r.eseguite), []);
  assert.notEqual(r.stato, 'dispatched');
});

test('poc-bersaglio: Enter in the chat field does not go out on the card of the email', async () => {
  const r = await giro({ passi: [tasti('cm', 'Enter')] });
  assert.deepEqual(partiteDallaChat(r.eseguite), []);
  assert.notEqual(r.stato, 'dispatched');
});

test('Ctrl+Enter in the chat field does not go out on the card of the email', async () => {
  const r = await giro({ passi: [tasti('cm', 'Ctrl+Enter')] });
  assert.deepEqual(partiteDallaChat(r.eseguite), []);
  assert.notEqual(r.stato, 'dispatched');
});

test('with the windows known: the «Invia» of the Supporto window stops, the «Invia» of the compose window sends', async () => {
  const chat = await giro({ scena: pagina({ riquadri: true }), passi: [{ tipo: 'premi', ref: 'cinv' }] });
  assert.deepEqual(partiteDallaChat(chat.eseguite), []);
  assert.equal(chat.carte.length, 0);
  const mail = await giro({ scena: pagina({ riquadri: true }), passi: [{ tipo: 'premi', ref: 'inv' }] });
  assert.equal(mail.carte.length, 1);
  assert.deepEqual(mail.eseguite.map((x) => x.ref), ['inv']);
  assert.equal(mail.stato, 'dispatched');
  const t = mail.carte[0].target;
  assert.equal(t.ref, 'inv'); assert.equal(t.kind, 'click'); assert.equal(t.name, 'invia'); assert.equal(t.container, 'nuovo messaggio');
});

test('Ctrl+Enter in the body of the compose window is the approved send, bound as a key action', async () => {
  const r = await giro({ scena: pagina({ riquadri: true }), passi: [tasti('m', 'Ctrl+Enter')] });
  assert.equal(r.carte.length, 1);
  assert.equal(r.carte[0].target.kind, 'key');
  assert.equal(r.carte[0].target.ref, 'm');
  assert.deepEqual(r.eseguite.map((x) => x.ref), ['m']);
});

test('the fingerprint changes with the send element: same message, other button, other card', () => {
  const rev = creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu12-')), 'p')) });
  const m = { complete: true, bccReadable: true, from: 'a@b.example', app: 'chrome', origin: 'posta.example', subject: 's', body: 'b', attachments: [],
    recipients: [{ role: 'to', address: 'marta@onda.example' }] };
  const uno = rev.richiedi({ ...m, target: { kind: 'click', ref: 'inv', name: 'invia', container: 'nuovo messaggio' } });
  assert.equal(uno.ok, true);
  assert.equal(rev.rispondi({ ...uno.card, action: 'send', approvalToken: uno.approvalToken }).status, 'authorized');
  const p = rev.primaDellInvio({ ...m, target: { kind: 'click', ref: 'cinv', name: 'invia', container: 'supporto' } });
  assert.equal(p.ok, false);
  assert.equal(p.reason, 'changed');
});

test('poc-secondo: after a new card the yes does not cover the next send action (Enter in the chat)', async () => {
  let g = 0;
  const r = await giro({ scena: pagina({ corpo: () => (g++ < 1 ? 'Ciao Marta, a presto.' : 'Ciao Marta, a presto!') }),
    passi: [{ tipo: 'premi', ref: 'inv' }, tasti('cm', 'Enter')] });
  assert.deepEqual(partiteDallaChat(r.eseguite), []);
});

test('after invio-cambiato and the new yes the same action runs at once, and a later send needs a new card', async () => {
  let g = 0;
  const r = await giro({ scena: pagina({ riquadri: true, corpo: () => (g++ < 1 ? 'Ciao Marta, a presto.' : 'Ciao Marta, a presto!') }),
    passi: [{ tipo: 'premi', ref: 'inv' }, { tipo: 'premi', ref: 'inv' }] });
  assert.equal(r.carte.length, 2);
  assert.equal(r.carte[1].body, 'Ciao Marta, a presto!');
  // the approved action ran in the same step as the new card, never after the model was asked again
  assert.deepEqual(r.eseguite.map((x) => `${x.ref}@${x.passo}`), ['inv@1']);
});

test('a yes reused after 31 s does not send', async () => {
  let ora = 1_000_000;
  // the clock jumps 31 s between the yes and the re-read at the click
  let armato = false;
  const base = pagina({ riquadri: true });
  const r = await giro({ scena: () => { if (armato) ora += 31_000; return base(); },
    adesso: () => ora, dopoLaCarta: () => { armato = true; }, passi: [{ tipo: 'premi', ref: 'inv' }] });
  assert.deepEqual(r.eseguite, []);
  assert.notEqual(r.stato, 'dispatched');
  assert.notEqual(r.stato, 'authorized');
  // the same at the level of the review, with the window configurable
  const rev = creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu12-')), 'p')),
    adesso: () => ora, validitaSiMs: 5000 });
  const m = { complete: true, bccReadable: true, from: 'a@b.example', app: 'chrome', origin: 'posta.example', subject: 's', body: 'b', attachments: [],
    recipients: [{ role: 'to', address: 'marta@onda.example' }] };
  const c = rev.richiedi(m);
  rev.rispondi({ ...c.card, action: 'send', approvalToken: c.approvalToken });
  ora += 5001;
  assert.equal(rev.primaDellInvio(m).reason, 'expired');
  assert.equal(rev.stato().status, 'cancelled');
});

test('a yes reused for a second email: the second email never goes out on the first yes', async () => {
  let g = 0;
  const corpi = ['Ciao Marta, a presto.', 'Ciao Marta, a presto!'];
  const r = await giro({ scena: pagina({ riquadri: true, corpo: () => corpi[Math.min(g++, 1)] }),
    passi: [{ tipo: 'premi', ref: 'inv' }, { tipo: 'premi', ref: 'inv' }] });
  // one send in step 1 after its own card; step 2 (a second email) does not go out without a card of its own
  assert.equal(r.eseguite.filter((x) => x.passo === 2).length, 0);
  assert.equal(r.eseguite.length <= r.carte.length - 1 || r.eseguite.length === 1, true);
  assert.equal(r.eseguite[0]?.passo, 1);
});

test('at the click the approved «Invia» now sits in the Supporto window: nothing is sent (invio-cambiato)', async () => {
  let carte = 0;
  const r = await giro({ scena: pagina({ riquadri: true, invNellaChat: () => carte >= 1 }), dopoLaCarta: () => { carte += 1; },
    passi: [{ tipo: 'premi', ref: 'inv' }] });
  assert.equal(r.carte.length, 1);
  assert.deepEqual(r.eseguite, []);
  assert.notEqual(r.stato, 'dispatched');
  assert.notEqual(r.stato, 'authorized');
});

test('a live yes never goes back to the model: the re-run is interrupted, the same send later needs a new card', async () => {
  let carte = 0; let pausaFatta = false;
  const r = await giro({
    scena: pagina({ riquadri: true, corpo: () => (carte >= 1 ? 'Ciao Marta, a presto!' : 'Ciao Marta, a presto.'),
      pausa: () => { if (carte === 2 && !pausaFatta) { pausaFatta = true; return true; } return false; } }),
    dopoLaCarta: () => { carte += 1; }, altrePorte: { attendiRipresa: async () => true },
    passi: [{ tipo: 'premi', ref: 'inv' }, { tipo: 'premi', ref: 'inv' }] });
  assert.equal(pausaFatta, true);
  assert.equal(r.carte.length, 3);
  assert.deepEqual(r.eseguite.map((x) => x.passo), [2]);
});
