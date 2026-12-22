/**
 * P08-b: the production port `revisioneInvio`, built like `pagamento`. It exists ONLY when the switch sendReview is on (off by default);
 * alwaysConfirmSend maps to `sempre` of decisioneInvio; the review is creaRevisioneInvio with the settings and the delivery registry
 * already in the ports. Until the reader of the whole message exists, a lit port treats every message as unreadable: the run stops,
 * never a free send after a read. The approval token never leaves the port (it belongs to the person's route only).
 * Fake helper, fake hud, fake model: no mail, no clicks, no network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { creaOspiteComputerUse } from '../src/computer-use/attrezzo.mjs';
import { creaSupervisione } from '../src/computer-use/supervisione.mjs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { sensoreSimulato } from './attribuzione-finta-029.mjs';

const w = { pid: 4200, window_id: 300, title: 'Posta', app_name: 'chrome.exe', is_on_screen: true, minimized: false, z_index: 2, bounds: { x: 0, y: 0, width: 1200, height: 800 } };
const aiutante = () => ({ apri: async () => ({ ok: true }), stato: () => ({ vivo: true }), dimenticaPunto() {},
  async chiama(n) {
    if (n === 'debug_window_info') return { ok: true, dati: { exe_path: 'C:/Prova/chrome.exe' } };
    if (n === 'list_windows') return { ok: true, dati: { windows: [w] } };
    if (n === 'bring_to_front') return { ok: true, dati: { landed_on_target: true } };
    if (n === 'get_window_state') return { ok: true, dati: { app_name: w.app_name, window_title: w.title, window_bounds: w.bounds, elements: [] } };
    return { ok: true, dati: { verified: true, effect: 'confirmed' } };
  } });
const hudFinto = ({ sendReview, alwaysConfirmSend, ...extra } = {}) => {
  const h = { revisioneInvii: sendReview, impostazioniInvio: () => ({ sendReview, alwaysConfirmSend }), visti: [], segnale: () => new AbortController().signal, attesa: async () => {}, istantanea: () => null, osserva: async () => {},
    primaDiCatturare: async () => true, primaDiInviare: async () => true, collega() {}, restituisci() {}, mostraPagamento() {},
    evento: (...a) => { h.visti.push(a); }, ...extra };
  return h;
};
const msg = () => ({ complete: true, bccReadable: true, from: 'acquisti@studio.example', app: 'Chrome', origin: 'https://posta.example',
  recipients: [{ role: 'to', name: 'Marta Riva', address: 'marta@onda.example' }], subject: 'Preventivo', body: 'Buongiorno.', attachments: [] });

// The production ports of one run, caught at the executor (no real loop).
async function porteDi(t, { hud = hudFinto(), livello = 'normale', livelloOra = null } = {}) {
  let porte = null;
  const emessi = [];
  const host = creaOspiteComputerUse({ aiutante: aiutante(), attesaVerifica: [1], leggiFile: () => null, sensoreInput: sensoreSimulato(t),
    fileConsegna: join(mkdtempSync(join(tmpdir(), 'cu-p08b-')), 'pending'), sottosistemaGrafico: () => true, browserDiWindows: () => new Set(),
    esegui: async (x) => { porte = x.porte; return { esito: 'riuscito', passi: 0 }; } });
  const label = (q) => q?.[0]?.options?.[0]?.label;
  await host('computer_use', { task: 'Chrome' }, { toolCallId: 't', segnale: new AbortController().signal, livelloAccesso: livello,
    sessione: { sessionId: 's', giroId: 'r', lingua: 'it', motoRidotto: true, testoDellaPersona: 'manda la mail a marta@onda.example', hud,
      ...(livelloOra && { livelloAccessoOra: livelloOra }),
      emetti: (...a) => emessi.push(a), chiediDomanda: async (q) => ({ status: 'answered', answers: { [q[0].id ?? 'computer_use']: label(q) } }),
      chiediModello: async () => ({ testo: JSON.stringify({ done: { success: true, note: 'ok' } }) }) } });
  assert.ok(porte, 'the executor was reached');
  return { porte, emessi };
}

test('P08B-01 · the port exists only with sendReview === true; off by default and with no hud', async (t) => {
  for (const [n, hud] of [['no hud', null], ['default', hudFinto()], ['false', hudFinto({ sendReview: false })], ['string', hudFinto({ sendReview: 'true' })],
    ['one', hudFinto({ sendReview: 1 })], ['payment only', hudFinto({ paymentReceipt: true })]]) {
    const { porte } = await porteDi(t, { hud });
    assert.equal(Object.hasOwn(porte, 'revisioneInvio'), false, n);
  }
  const { porte } = await porteDi(t, { hud: hudFinto({ sendReview: true }) });
  assert.equal(typeof porte.revisioneInvio?.decidi, 'function');
  assert.equal(porte.revisioneInvio.revisione.stato().status, 'idle');
});

test('P08B-02 · alwaysConfirmSend maps to «sempre»; the live access level counts', async (t) => {
  const d = async (op, livello, livelloOra) => (await porteDi(t, { hud: hudFinto({ sendReview: true, ...op }), livello, livelloOra })).porte.revisioneInvio;
  const pienoSempre = await d({}, 'accesso-pieno');
  assert.deepEqual([pienoSempre.pieno, pienoSempre.decidi('procedi', { sospetto: false })], [true, 'chiedi'], 'absent = on');
  assert.equal((await d({ alwaysConfirmSend: true }, 'accesso-pieno')).decidi('procedi', { sospetto: false }), 'chiedi');
  assert.equal((await d({ alwaysConfirmSend: 'no' }, 'accesso-pieno')).decidi('procedi', { sospetto: false }), 'chiedi', 'only false turns it off');
  const spenta = await d({ alwaysConfirmSend: false }, 'accesso-pieno');
  assert.deepEqual([spenta.decidi('procedi', { sospetto: false }), spenta.decidi('procedi', { sospetto: true }), spenta.decidi('ferma', {})],
    ['procedi', 'ferma', 'ferma'], 'off counts only in full access; a suspicion or a stop stays');
  const normale = await d({ alwaysConfirmSend: false }, 'normale');
  assert.deepEqual([normale.pieno, normale.decidi('procedi', { sospetto: false })], [false, 'chiedi'], 'Normal always asks');
  const sceso = await d({ alwaysConfirmSend: false }, 'accesso-pieno', () => 'normale');
  assert.deepEqual([sceso.pieno, sceso.decidi('procedi', { sospetto: false })], [false, 'chiedi'], 'a level lowered during the run asks');
});

test('P08B-03 · the review uses the settings and the delivery registry already in the ports', async (t) => {
  const { porte } = await porteDi(t, { hud: hudFinto({ sendReview: true }) });
  const r = porte.revisioneInvio.revisione.richiedi(msg());
  assert.deepEqual([r.ok, typeof r.approvalToken, r.card.count], [true, 'string', 1], JSON.stringify(r));
  assert.equal(Object.hasOwn(r.card, 'approvalToken'), false, 'the token is never on the public card');
});

test('P08B-04 · no reader yet: a lit port never sends, the run stops on an unreadable message', async (t) => {
  for (const [livello, politica] of [['normale', POLITICHE.pcNormale], ['accesso-pieno', POLITICHE.pcAccessoPieno]]) {
    const hud = hudFinto({ sendReview: true });
    const { porte } = await porteDi(t, { hud, livello });
    const rev = porte.revisioneInvio;
    // P09: the reader exists; a scene with only «A» (no sender, no Bcc, no subject, no body) is read as incomplete
    assert.equal((await rev.leggi({ app: 'chrome', elementi: [{ ref: 'a', ruolo: 'campo', nome: 'A', valore: 'marta@onda.example' }] })).complete, false, 'unreadable');
    const eseguite = []; let k = 0;
    const fine = await eseguiCompito({ testoDellaPersona: 'manda la mail a marta@onda.example', politica, porte: {
      guarda: async () => ({ frenoArmato: true, app: 'outlook', titolo: 'Posta', elementi: [{ ref: 'h', ruolo: 'intestazione', nome: 'Nuovo messaggio' },
        { ref: 'a', ruolo: 'campo', nome: 'A', valore: 'marta@onda.example' }, { ref: 'inv', ruolo: 'pulsante', nome: 'Invia' }] }),
      chiedi: async () => (++k <= 1 ? { azioni: [{ tipo: 'premi', ref: 'inv' }] } : { fine: { riuscito: true } }),
      agisci: async (azione, b, s, partita) => { partita?.(); eseguite.push(azione.tipo); return { esito: 'non-verificabile', modo: 'sottofondo', dispatched: true }; },
      bersaglio: (azione, s) => s.elementi.find((e) => e.ref === azione.ref) ?? null,
      chiediPersona: async () => 'si', attendi: async () => {}, emetti: () => {}, adesso: (() => { let x = 0; return () => (x += 10); })(),
      revisioneInvio: rev } });
    assert.deepEqual([eseguite.length, fine.esito, fine.motivo ?? fine.reason], [0, 'fermato', 'invio-nascosto'], livello);
  }
});

test('P08B-05 · the approval token stays in the port: the card route without the person answers nothing and forwards nothing', async (t) => {
  const hud = hudFinto({ sendReview: true });
  const { porte, emessi } = await porteDi(t, { hud });
  const rev = porte.revisioneInvio;
  const r = rev.revisione.richiedi(msg());
  const x = await rev.chiedi({ card: r.card, scena: '06', approvalToken: r.approvalToken });
  assert.equal(x, null, 'no yes without the person\'s route');
  assert.notEqual(rev.revisione.stato().status, 'authorized');
  const visto = JSON.stringify([hud.visti, emessi]);
  assert.equal(visto.includes(r.approvalToken), false, 'the token never reaches the hud or the events');
});

test('P08B-06 · the switch reaches the hud from the settings (sendReview, alwaysConfirmSend)', async () => {
  const flags = { approvedExperience: true, permissionCenter: true, floatingBar: true, privateHandoff: true, liveSteering: true, paymentReceipt: true };
  for (const [op, atteso] of [[{}, [false, true]], [{ sendReview: true }, [true, true]], [{ sendReview: true, alwaysConfirmSend: false }, [true, false]]]) {
    const s = creaSupervisione({ esp: { attiva: () => true, leggi: () => ({ ...flags, revision: 1, sendReview: false, alwaysConfirmSend: true, ...op }) },
      registro: { generazione: () => 1 }, modello: () => 'm', acceso: () => true, prepara: async () => ({ ready: true }), pendente: () => null,
      rispondi: async () => ({ ok: true }), richiedi: async () => ({ ok: true, at: Date.now(), epoch: 1, fuoco: false, zone: [] }), ferma: () => true });
    let hud = null;
    await s.avvolgi((n, a, c) => { hud = c.sessione.hud; return { ok: true }; })('computer_use', { task: 'Chrome' }, { toolCallId: 't',
      segnale: new AbortController().signal, livelloAccesso: 'normale', sessione: { sessionId: 's', giroId: 'r', testoDellaPersona: 'x', emetti() {} } });
    assert.ok(hud, JSON.stringify(op));
    assert.deepEqual([hud.revisioneInvii, hud.impostazioniInvio().sendReview, hud.impostazioniInvio().alwaysConfirmSend], [atteso[0], ...atteso], JSON.stringify(op));
    hud.chiudi?.();
  }
});
