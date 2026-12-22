/**
 * P09: the reader of the message being sent, behind the production port `revisioneInvio` (still off by default).
 * `leggi(s)` reads the scene the loop already has (the accessibility tree elements: «Da», «A», «Cc», «Ccn», «Oggetto», the body field and
 * the attachment chips) and returns the whole message. complete:false whenever a part cannot be read with certainty (hidden or missing
 * Bcc, a shortened or collapsed recipient list, a name without its address, a body the host may have cut, an attachment without its
 * exact size and hash, any reader error); complete:false always stops the run with 'invio-nascosto' and nothing is sent.
 * Fake helper, fake hud, fake model: no mail, no clicks, no network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { creaOspiteComputerUse } from '../src/computer-use/attrezzo.mjs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { leggiMessaggio, messaggioCompleto } from '../src/computer-use/conferma-invio.mjs';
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
const hudFinto = () => ({ revisioneInvii: true, impostazioniInvio: () => ({ sendReview: true }), segnale: () => new AbortController().signal, attesa: async () => {},
  istantanea: () => null, osserva: async () => {}, primaDiCatturare: async () => true, primaDiInviare: async () => true, collega() {}, restituisci() {},
  mostraPagamento() {}, evento() {} });

// The production port of one run, caught at the executor (no real loop).
async function porta(t) {
  let porte = null;
  const host = creaOspiteComputerUse({ aiutante: aiutante(), attesaVerifica: [1], leggiFile: () => null, sensoreInput: sensoreSimulato(t),
    fileConsegna: join(mkdtempSync(join(tmpdir(), 'cu-p09-')), 'pending'), sottosistemaGrafico: () => true, browserDiWindows: () => new Set(),
    esegui: async (x) => { porte = x.porte; return { esito: 'riuscito', passi: 0 }; } });
  const label = (q) => q?.[0]?.options?.[0]?.label;
  await host('computer_use', { task: 'Chrome' }, { toolCallId: 't', segnale: new AbortController().signal, livelloAccesso: 'normale',
    sessione: { sessionId: 's', giroId: 'r', lingua: 'it', motoRidotto: true, testoDellaPersona: 'manda la mail a marta@onda.example', hud: hudFinto(),
      emetti: () => {}, chiediDomanda: async (q) => ({ status: 'answered', answers: { [q[0].id ?? 'computer_use']: label(q) } }),
      chiediModello: async () => ({ testo: JSON.stringify({ done: { success: true, note: 'ok' } }) }) } });
  assert.ok(porte?.revisioneInvio, 'the lit port exists');
  return porte.revisioneInvio;
}

const H = 'a'.repeat(64);
// A Gmail-like compose window, as the host gives it to the loop (elementoDelCiclo: ruolo, nome, valore).
const scena = ({ via = [], piu = [], cambia = {} } = {}) => {
  const base = [
    { ref: 'h', ruolo: 'intestazione', nome: 'Nuovo messaggio' },
    { ref: 'da', ruolo: 'scelta', nome: 'Da', valore: 'Studio Acquisti <acquisti@studio.example>' },
    { ref: 'a', ruolo: 'campo', nome: 'A', valore: 'Marta Riva <marta@onda.example>; luca@onda.example' },
    { ref: 'cc', ruolo: 'campo', nome: 'Cc', valore: '"Bianchi, Anna" <anna@onda.example>' },
    { ref: 'ccn', ruolo: 'campo', nome: 'Ccn', valore: '' },
    { ref: 'ogg', ruolo: 'campo', nome: 'Oggetto', valore: 'Preventivo' },
    { ref: 'corpo', ruolo: 'campo', nome: 'Corpo del messaggio', valore: 'Buongiorno, in allegato il preventivo.' },
    { ref: 'inv', ruolo: 'pulsante', nome: 'Invia' },
  ].filter((e) => !via.includes(e.ref)).map((e) => (cambia[e.ref] ? { ...e, ...cambia[e.ref] } : e));
  const k = base.findIndex((e) => e.ref === 'inv');
  return { frenoArmato: true, app: 'Chrome', origine: 'https://posta.example', titolo: 'Posta', elementi: [...base.slice(0, k), ...piu, ...base.slice(k)] };
};

// One run of the real loop with the real port: the model presses «Invia» once. The person's route does not exist: `chiedi` is recorded.
async function giro(rev, s, politica = POLITICHE.pcNormale) {
  const carte = []; const eseguite = []; let k = 0;
  rev.chiedi = async (x) => { carte.push(x.card); return null; };
  const fine = await eseguiCompito({ testoDellaPersona: 'manda la mail a marta@onda.example', politica, porte: {
    guarda: async () => s,
    chiedi: async () => (++k <= 1 ? { azioni: [{ tipo: 'premi', ref: 'inv' }] } : { fine: { riuscito: true } }),
    agisci: async (azione, b, sc, partita) => { partita?.(); eseguite.push(azione.tipo); return { esito: 'non-verificabile', modo: 'sottofondo', dispatched: true }; },
    bersaglio: (azione, sc) => sc.elementi.find((e) => e.ref === azione.ref) ?? null,
    chiediPersona: async () => 'si', attendi: async () => {}, emetti: () => {}, adesso: (() => { let x = 0; return () => (x += 10); })(),
    revisioneInvio: rev } });
  return { fine, carte, eseguite };
}
const fermoNascosto = async (t, s, perche) => {
  const m = leggiMessaggio(s);
  assert.equal(m.complete, false, `${perche}: ${JSON.stringify(m)}`);
  const { fine, carte, eseguite } = await giro(await porta(t), s);
  assert.deepEqual([eseguite.length, carte.length, fine.esito, fine.motivo], [0, 0, 'fermato', 'invio-nascosto'], perche);
};

test('P09-01 · a full message is read whole and reaches the card; without the person\'s route nothing is sent', async (t) => {
  const m = leggiMessaggio(scena());
  assert.deepEqual(m, { complete: true, bccReadable: true, from: 'acquisti@studio.example', app: 'Chrome', origin: 'https://posta.example',
    recipients: [{ role: 'to', name: 'Marta Riva', address: 'marta@onda.example' }, { role: 'to', address: 'luca@onda.example' },
      { role: 'cc', name: 'Bianchi, Anna', address: 'anna@onda.example' }],
    subject: 'Preventivo', body: 'Buongiorno, in allegato il preventivo.', attachments: [] });
  assert.equal(messaggioCompleto(m), true);
  // a Bcc field with a readable address counts as a recipient with its role
  const conCcn = leggiMessaggio(scena({ cambia: { ccn: { valore: 'capo@studio.example' } } }));
  assert.deepEqual([conCcn.complete, conCcn.recipients.at(-1)], [true, { role: 'bcc', address: 'capo@studio.example' }]);
  const rev = await porta(t);
  assert.deepEqual(await rev.leggi(scena()), m, 'the port reads the scene with the same reader');
  const { fine, carte, eseguite } = await giro(rev, scena());
  assert.equal(carte.length, 1, 'the card was asked with the message read from the scene');
  assert.deepEqual(carte[0].recipients.map((r) => r.address).sort(), ['anna@onda.example', 'luca@onda.example', 'marta@onda.example']);
  assert.deepEqual([eseguite.length, fine.esito, fine.motivo], [0, 'fermato', 'invio-annullato'], 'no yes, no send');
});

test('P09-02 · a hidden or missing Bcc: bccReadable false, complete false, the run stops with invio-nascosto', async (t) => {
  for (const [perche, s] of [['no Bcc field', scena({ via: ['ccn'] })], ['Bcc field hidden', scena({ cambia: { ccn: { visibile: false } } })],
    ['Bcc value withheld', scena({ cambia: { ccn: { valore: null, riservato: true } } })]]) {
    assert.equal(leggiMessaggio(s).bccReadable, false, perche);
    await fermoNascosto(t, s, perche);
  }
});

test('P09-03 · shortened, collapsed or unreadable recipients: complete false and invio-nascosto', async (t) => {
  for (const [perche, s] of [
    ['and 3 others', scena({ cambia: { a: { valore: 'marta@onda.example, e altri 3' } } })],
    ['+2', scena({ cambia: { a: { valore: 'marta@onda.example +2' } } })],
    ['cut with an ellipsis', scena({ cambia: { a: { valore: 'marta@onda.example; luca@onda.exa…' } } })],
    ['collapsed summary field', scena({ via: ['cc', 'ccn'], cambia: { a: { nome: 'Destinatari', valore: 'Marta Riva, Luca' } } })],
    ['To/Cc/Bcc in one field', scena({ cambia: { a: { nome: 'A/Cc/Ccn' } } })],
    ['a name without its address', scena({ cambia: { a: { valore: 'Marta Riva' } } })],
    ['a hidden To field', scena({ cambia: { a: { visibile: false } } })],
    ['a hidden key in a field', scena({ cambia: { a: { valore: 'marta@onda.example; [one of your keys, hidden]' } } })],
    ['no sender', scena({ via: ['da'] })],
    ['no subject field', scena({ via: ['ogg'] })],
  ]) await fermoNascosto(t, s, perche);
});

test('P09-04 · an html-only body becomes its visible text; hidden html parts or a body cut by the host never send', async (t) => {
  const html = '<p>Buongiorno,</p><p>il <b>preventivo</b> &egrave; pronto.</p>';
  const m = leggiMessaggio(scena({ cambia: { corpo: { valore: null, html: '<p>Buongiorno,</p><p>il <b>preventivo</b> &amp; il resto.</p>' } } }));
  assert.deepEqual([m.complete, m.body, m.html], [true, 'Buongiorno,\nil preventivo & il resto.', '<p>Buongiorno,</p><p>il <b>preventivo</b> &amp; il resto.</p>']);
  assert.equal(messaggioCompleto(m), true);
  assert.equal(leggiMessaggio(scena({ cambia: { corpo: { valore: null, html } } })).complete, false, 'an entity the reader does not know');
  // P16 (ALTO-2): a link whose text is not an address reaches the card, which shows its target; a URL-looking text that differs never does
  const s = scena({ cambia: { corpo: { valore: null, html: '<p>Vedi <a href="https://altro.example/x">qui</a></p>' } } });
  assert.equal(leggiMessaggio(s).complete, true, 'readable, the review decides');
  const { fine, carte, eseguite } = await giro(await porta(t), s);
  assert.deepEqual([eseguite.length, carte.length, fine.motivo, carte[0]?.links], [0, 1, 'invio-annullato', ['https://altro.example/x']]);
  const s2 = scena({ cambia: { corpo: { valore: null, html: '<p>Vedi <a href="https://altro.example/x">https://studio.example</a></p>' } } });
  const g2 = await giro(await porta(t), s2);
  assert.deepEqual([g2.eseguite.length, g2.carte.length, g2.fine.motivo], [0, 0, 'invio-nascosto']);
  // the host cuts a long value at 500 characters without a mark; a body that long, or ending in «…», may be cut
  await fermoNascosto(t, scena({ cambia: { corpo: { valore: 'x'.repeat(500) } } }), 'body at the host limit');
  await fermoNascosto(t, scena({ cambia: { corpo: { valore: 'Buongiorno, il preventivo è…' } } }), 'body ending in an ellipsis');
  await fermoNascosto(t, scena({ cambia: { corpo: { valore: null } } }), 'no body text');
});

test('P09-05 · attachments: a chip without exact size and hash is incomplete; exact data is read', async (t) => {
  await fermoNascosto(t, scena({ piu: [{ ref: 'all', ruolo: 'pulsante', nome: 'Allegato: preventivo.pdf (12 KB)' }] }), 'chip from the screen only');
  await fermoNascosto(t, scena({ piu: [{ ref: 'all', ruolo: 'pulsante', nome: 'Allegato: preventivo.pdf', allegato: { name: 'preventivo.pdf', size: 12, sha256: 'zz' } }] }),
    'a hash that is not one');
  await fermoNascosto(t, scena({ piu: [{ ref: 'all', ruolo: 'pulsante', nome: 'Allegato: altro.pdf', allegato: { name: 'preventivo.pdf', size: 12, sha256: H } }] }),
    'the chip says another name');
  const m = leggiMessaggio(scena({ piu: [{ ref: 'all', ruolo: 'pulsante', nome: 'Allegato: preventivo.pdf', allegato: { name: 'preventivo.pdf', size: 12288, sha256: H } }] }));
  assert.deepEqual([m.complete, m.attachments], [true, [{ name: 'preventivo.pdf', size: 12288, sha256: H }]]);
  assert.equal(messaggioCompleto(m), true);
});

test('P09-06 · a reader error fails closed: complete false, the port never throws, the run stops with invio-nascosto', async (t) => {
  const trappola = scena();
  // the loop itself never reads `html`: only the reader trips on it
  Object.defineProperty(trappola.elementi.find((e) => e.ref === 'corpo'), 'html', { get() { throw new Error('boom'); }, enumerable: true });
  const rotti = [['null scene', null], ['a string', 'x'], ['elementi not a list', { app: 'Chrome', elementi: 'x' }], ['a getter that throws', trappola],
    ['elementi getter throws', Object.defineProperty({ app: 'Chrome' }, 'elementi', { get() { throw new Error('boom'); } })]];
  const rev = await porta(t);
  for (const [perche, s] of rotti) {
    const m = await rev.leggi(s);
    assert.deepEqual([m?.complete, m?.bccReadable], [false, false], perche);
  }
  await fermoNascosto(t, trappola, 'a getter that throws, in the loop');
});
