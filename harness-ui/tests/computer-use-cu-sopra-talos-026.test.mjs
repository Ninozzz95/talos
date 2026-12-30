/**
 * «Sopra-talos» (0.2.6, judge v3146 point b; diagnosis DIAGNOSI-SOPRA-TALOS-PROVA-3-2026-12-03.md), the server half.
 *  (a) A click by coordinates is refused only when a TALOS window that TAKES clicks stands IN FRONT of the task window at that point,
 *      read again after the task window was brought in front: the bar yes, the chat behind the task window no, the full-screen mark
 *      that lets clicks through (its windows named by the shell) no. An unknown stacking order counts as in front.
 *  (b) The host tells the shell to put the main window aside while the task works on the screen (`{ tipo: 'scansati', ridotta }`):
 *      from the first look of the screen, back for every card, and back at the end in every case (done, stopped, error, the person's
 *      Stop, the app closing).
 * Real loop and host, fake helper with a live scene, fake model: no test touches the real screen, mouse or windows of the PC.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as attrezzo from './freno-finto-029.mjs';
const { creaOspiteComputerUse, NOME_COMPUTER_USE } = attrezzo;
const scansaDelGuscio = (...a) => attrezzo.scansaDelGuscio(...a);
const finestreDelSegnoDi = (...a) => attrezzo.finestreDelSegnoDi(...a);
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

// a PNG header with the window size, and a trailing byte for the version
const PNG = (w, h, v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = v % 256; return b.toString('base64'); };
const w = (window_id, pid, app_name, title, z_index, bounds, extra = {}) => ({ window_id, pid, app_name, title, bounds, z_index, is_on_screen: true, minimized: false, ...extra });
const SCHERMO = { x: 0, y: 0, width: 2560, height: 1440 };
// prova 3 of 03/12 (session f0097b15, seq 63-274): the TALOS chat, 1440×900 centred on 2560×1440 (`desktop/window-state.mjs:5`)
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { x: 560, y: 270, width: 1440, height: 900 }); // pid 1 = the server
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, SCHERMO);
// the shell (pid 2): the bar (takes clicks, always on top) and the mark (full screen, always on top, lets clicks through)
const BOLLA = w(7100, 2, 'TALOS.exe', 'TALOS', 90, { x: 1400, y: 380, width: 200, height: 90 }, { sempreSopra: true });
const SEGNO = w(7001, 2, 'TALOS.exe', 'TALOS', 91, SCHERMO, { sempreSopra: true });
// the task window of prova 3: File Explorer at x689 y327 w1691 h953; the address bar at the screen point (1476.5, 424)
const ESPLORA = { x: 689, y: 327, width: 1691, height: 953 };
const BARRA = { x: Math.round(1476.5 - 689), y: 424 - 327 };
const ELEMENTI = (f) => [{ element_index: 1, element_token: `t${f.window_id}`, role: 'Edit', label: 'PART_AutoSuggestBox', frame: { x: 700, y: 80, w: 900, h: 30 } }];

function scena({ finestre = [], alzaLaChatAlLancio = false, chiamaFallisce = null, zIgnoto = [] } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x })), azioni: [], linea: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => Number(x.z_index) || 0));
  const sopraTutto = () => { for (const x of s.finestre.filter((y) => y.sempreSopra)) x.z_index = s.zMax() + 1; };
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome });
      if (typeof chiamaFallisce === 'function' && chiamaFallisce(nome, s)) return { ok: false, dati: null, immagine: null, errore: 'chiuso' };
      if (nome === 'list_windows') {
        return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(({ sempreSopra, ...x }) => ({ ...x, ...(zIgnoto.includes(x.window_id) ? { z_index: null } : {}) })) }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        const img = { base64: PNG(f.bounds.width, f.bounds.height, f.versione ?? 0), mime: 'image/png' };
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: img, errore: null };
        return { ok: true, dati: { window_title: f.title, app_name: f.app_name, window_bounds: f.bounds, screenshot_width: f.bounds.width, screenshot_height: f.bounds.height, elements: ELEMENTI(f) }, immagine: img, errore: null };
      }
      if (nome === 'bring_to_front') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (!f) return { ok: false, dati: { code: 'foreground_unavailable' }, immagine: null, errore: 'foreground activation failed' };
        Object.assign(f, { z_index: s.zMax() + 1, minimized: false, is_on_screen: true }); sopraTutto();
        return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'debug_window_info') return { ok: true, dati: { pid: argomenti.pid, windows: [] }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        if (!/explorer|notepad/iu.test(String(argomenti.path ?? argomenti.name ?? ''))) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        const f = w(801, 8001, 'explorer.exe', 'Download - Esplora file', s.zMax() + 1, ESPLORA, { versione: 0 });
        s.finestre.push(f);
        if (alzaLaChatAlLancio) { const c = s.finestre.find((x) => x.window_id === CHAT.window_id); if (c) c.z_index = s.zMax() + 1; } // TALOS took the front back
        sopraTutto();
        return { ok: true, dati: { pid: 8001, windows: [{ window_id: 801 }] }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti });
      const b = s.finestre.find((x) => x.window_id === argomenti.window_id); if (b) b.versione = (b.versione ?? 0) + 1;
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}

const FINE = { done: { success: true, note: 'ok' } };
const CLIC = (p = BARRA) => ({ actions: [{ type: 'click', x: p.x, y: p.y }] });

async function compito(a, { testo = 'apri Esplora file e clicca sulla barra dell indirizzo', risposte, scelta = 'Consenti', livello = 'scrittura-progetto', segno = [], segnale = new AbortController().signal, modelloLancia = null } = {}) {
  const carte = []; const eventi = []; const scansati = []; let n = 0;
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-st', giroId: 'run-st',
    chiediModello: async () => {
      if (typeof modelloLancia === 'function' && modelloLancia(n)) throw new Error('model unreachable');
      const x = risposte[Math.min(n, risposte.length - 1)]; n += 1;
      return { testo: JSON.stringify(typeof x === 'function' ? x(n) : x), usage: null };
    },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); a.linea.push({ carta: q[0].question }); scansati.push({ carta: true });
      const voluta = typeof scelta === 'function' ? scelta(q[0], carte.length) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: 2, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1, 1, 1],
    percorsoProgramma: () => null, ridimensiona: null, finestreDelSegno: () => segno, scansaTalos: (ridotta) => { scansati.push(ridotta); } });
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: 'st-1', segnale, livelloAccesso: livello, sessione });
  const esiti = eventi.filter((e) => e.fase === 'esito');
  return { esito, carte, esiti, scansati, clic: a.azioni.filter((x) => x.nome === 'click').map((x) => [x.argomenti.x, x.argomenti.y]) };
}
const motivoDelClic = (g) => g.esiti.find((e) => e.tipo === 'clic')?.motivo ?? null;

// ---------------------------------------------------------------- (a) the order of the windows, read after bring_to_front

test('ST-01 prova 3 rebuilt: the TALOS chat BEHIND File Explorer, a click on the address bar goes (it was refused «sopra-talos»)', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT] });
  const g = await compito(a, { risposte: [CLIC(), FINE] });
  assert.deepEqual(g.clic, [[BARRA.x, BARRA.y]], JSON.stringify(g.esiti));
  assert.notEqual(motivoDelClic(g), 'sopra-talos');
});

test('ST-02 the chat was in FRONT when the screen was read; the task window is brought in front first, so the click goes', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], alzaLaChatAlLancio: true });
  const g = await compito(a, { risposte: [CLIC(), FINE] });
  assert.deepEqual(g.clic, [[BARRA.x, BARRA.y]], JSON.stringify(g.esiti));
  assert.ok(a.linea.filter((x) => x.nome === 'list_windows').length >= 2, 'the order is read again before the click');
});

test('ST-03 the bar of TALOS (takes clicks, always on top) over the point: still refused «sopra-talos»; a point beside it goes', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT, BOLLA], alzaLaChatAlLancio: true });
  const sopraLaBolla = { x: 1500 - 689, y: 420 - 327 };
  const g = await compito(a, { risposte: [CLIC(sopraLaBolla), CLIC({ x: 100, y: 600 }), FINE], segno: [SEGNO.window_id] });
  assert.deepEqual(g.clic, [[100, 600]], JSON.stringify(g.esiti));
  assert.equal(motivoDelClic(g), 'sopra-talos');
});

/** The bar as the shell gives it from 0.2.10: it has a number and steps aside before the input; `zone` is what it is asked to leave free. */
function conLaBarraCheSiScansa({ rifiuti = 0 } = {}) {
  const a = scena({ finestre: [DESKTOP, CHAT, BOLLA], alzaLaChatAlLancio: true }); const vera = a.chiama; a.zone = [];
  a.barra = () => BOLLA.window_id;
  a.chiama = async (nome, argomenti, segnale, controlla, zona) => {
    if (zona) { a.zone.push([nome, zona]); if (a.zone.length <= rifiuti) return { ok: false, errore: 'barra-in-mezzo', dispatched: false, barra: true }; }
    return vera(nome, argomenti);
  };
  return a;
}

test('ST-03b (0.2.10) the bar that steps aside never refuses a click under it: the click goes, with the point in physical pixels given to the shell', async () => {
  const a = conLaBarraCheSiScansa();
  const g = await compito(a, { risposte: [CLIC({ x: 1500 - 689, y: 420 - 327 }), FINE], segno: [SEGNO.window_id] });
  assert.deepEqual(g.clic, [[1500 - 689, 420 - 327]], JSON.stringify(g.esiti));
  assert.deepEqual(a.zone, [['click', { x: 1500, y: 420, w: 0, h: 0 }]]);
  assert.notEqual(motivoDelClic(g), 'sopra-talos');
});

test('ST-03c (0.2.10) the shell answers late three times: no click is sent, none counts as a failure, and the task goes on to the fourth', async () => {
  const a = conLaBarraCheSiScansa({ rifiuti: 3 });
  const g = await compito(a, { risposte: [CLIC({ x: 1500 - 689, y: 420 - 327 }), CLIC({ x: 1501 - 689, y: 420 - 327 }), CLIC({ x: 1502 - 689, y: 420 - 327 }), CLIC({ x: 1503 - 689, y: 420 - 327 }), FINE], segno: [SEGNO.window_id] });
  assert.deepEqual(g.clic, [[1503 - 689, 420 - 327]], JSON.stringify(g.esiti));
  assert.equal(g.esiti.some((e) => e.tipo === 'clic' && e.esito === 'rifiutata'), false);
});

test('ST-04the full-screen mark, named by the shell, lets the click through; the same window NOT named by the shell still refuses', async () => {
  const conIlSegno = await compito(scena({ finestre: [DESKTOP, CHAT, SEGNO] }), { risposte: [CLIC(), FINE], segno: [SEGNO.window_id] });
  assert.deepEqual(conIlSegno.clic, [[BARRA.x, BARRA.y]], JSON.stringify(conIlSegno.esiti));
  const senzaNome = await compito(scena({ finestre: [DESKTOP, CHAT, SEGNO] }), { risposte: [CLIC(), FINE], segno: [] });
  assert.deepEqual(senzaNome.clic, []);
  assert.equal(motivoDelClic(senzaNome), 'sopra-talos');
  // a window of ANOTHER process with the same number is not the mark (the number is the shell's, the pid too)
  const altroPid = await compito(scena({ finestre: [DESKTOP, CHAT, { ...SEGNO, pid: 1 }] }), { risposte: [CLIC(), FINE], segno: [SEGNO.window_id] });
  assert.equal(motivoDelClic(altroPid), 'sopra-talos');
});

test('ST-05 an unknown stacking order (z_index null, cua: «callers must not treat null as zero») counts as in front: refused', async () => {
  const a = scena({ finestre: [DESKTOP, { ...CHAT, z_index: null }] });
  const g = await compito(a, { risposte: [CLIC(), FINE] });
  assert.deepEqual(g.clic, []);
  assert.equal(motivoDelClic(g), 'sopra-talos');
});

test('ST-08 the order of the TASK window unknown (z_index null): a TALOS window under the point still refuses, even the backmost one (z_index 0)', async () => {
  // cua: the backmost window is z_index 0 (`cua-driver-core/src/window_target.rs:384`); the task window's order may be null (`windows.rs:250`)
  const dietro = { ...CHAT, z_index: 0 };
  const ignoto = await compito(scena({ finestre: [DESKTOP, dietro], zIgnoto: [801] }), { risposte: [CLIC(), FINE] });
  assert.deepEqual(ignoto.clic, [], JSON.stringify(ignoto.esiti));
  assert.equal(motivoDelClic(ignoto), 'sopra-talos');
  // the other way round: the same scene with the order known lets the click through
  const noto = await compito(scena({ finestre: [DESKTOP, dietro] }), { risposte: [CLIC(), FINE] });
  assert.deepEqual(noto.clic, [[BARRA.x, BARRA.y]], JSON.stringify(noto.esiti));
});

test('ST-06 a minimized TALOS window never refuses a click', async () => {
  const a = scena({ finestre: [DESKTOP, { ...CHAT, z_index: 999, minimized: true }] });
  const g = await compito(a, { risposte: [CLIC(), FINE] });
  assert.deepEqual(g.clic, [[BARRA.x, BARRA.y]], JSON.stringify(g.esiti));
});

test('ST-07 the windows of the mark come from the shell as numbers; anything else is dropped, at most 16', () => {
  assert.deepEqual(finestreDelSegnoDi({ TALOS_SEGNO_FINESTRE: '7001,7002' }), [7001, 7002]);
  assert.deepEqual(finestreDelSegnoDi({ TALOS_SEGNO_FINESTRE: '7001,abc,-3,1.5,,9007199254740993' }), [7001]);
  assert.deepEqual(finestreDelSegnoDi({}), []);
  assert.equal(finestreDelSegnoDi({ TALOS_SEGNO_FINESTRE: Array.from({ length: 40 }, (_, i) => i + 1).join(',') }).length, 16);
});

// ---------------------------------------------------------------- (b) TALOS steps aside for the whole task, and comes back in every case

const ultimo = (g) => g.scansati.filter((x) => typeof x === 'boolean').at(-1);
const soloBool = (g) => g.scansati.filter((x) => typeof x === 'boolean');

test('ST-10 normal end: the window goes aside AFTER the task card (the card is seen), comes back at the end', async () => {
  const g = await compito(scena({ finestre: [DESKTOP, CHAT] }), { risposte: [CLIC(), FINE] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  assert.deepEqual(g.scansati, [{ carta: true }, true, false], 'card with the window in place, then aside, then back once');
});

test('ST-11 full access (no card): aside at the first look, back at the end', async () => {
  const g = await compito(scena({ finestre: [DESKTOP, CHAT] }), { livello: 'accesso-pieno', risposte: [CLIC(), FINE] });
  assert.deepEqual(g.scansati, [true, false]);
});

test('ST-12 a card in the middle of the task brings the window back BEFORE it is asked, and it goes aside again at the next look', async () => {
  // the second card: the model asks the person (ask_person ⇒ the same card channel)
  const risposte = [CLIC(), { actions: [{ type: 'ask_person', reason: 'Quale cartella?' }] }, FINE];
  const g = await compito(scena({ finestre: [DESKTOP, CHAT] }), { risposte, scelta: 'Fatto' });
  const seq = g.scansati;
  const seconda = seq.findIndex((x, i) => x?.carta && i > 0);
  assert.ok(seconda > 0, JSON.stringify(seq));
  {
    assert.equal(seq[seconda - 1], false, `back before the card: ${JSON.stringify(seq)}`);
    assert.equal(seq.slice(seconda + 1).includes(true), true, `aside again after it: ${JSON.stringify(seq)}`);
  }
  assert.equal(ultimo(g), false, JSON.stringify(seq));
});

test('ST-13 stopped (the turn is stopped while the task runs): the window comes back', async () => {
  const ferma = new AbortController();
  const a = scena({ finestre: [DESKTOP, CHAT] });
  const g = await compito(a, { segnale: ferma.signal, risposte: [(n) => { if (n >= 1) ferma.abort(); return CLIC(); }, CLIC(), FINE] });
  assert.equal(g.esito.ok, false);
  assert.ok(soloBool(g).includes(true), JSON.stringify(g.scansati));
  assert.equal(ultimo(g), false, JSON.stringify(g.scansati));
});

test('ST-14 error (the model cannot be reached after the first look): the window comes back', async () => {
  const g = await compito(scena({ finestre: [DESKTOP, CHAT] }), { risposte: [CLIC(), FINE], modelloLancia: (n) => n >= 1 });
  assert.ok(soloBool(g).includes(true), JSON.stringify(g.scansati));
  assert.equal(ultimo(g), false, JSON.stringify(g.scansati));
});

test('ST-15 the person presses Stop on a card in the middle: the window comes back and never goes aside again', async () => {
  const risposte = [CLIC(), { actions: [{ type: 'ask_person', reason: 'Continuo?' }] }, FINE];
  const g = await compito(scena({ finestre: [DESKTOP, CHAT] }), { risposte, scelta: (q, i) => (i === 1 ? 'Consenti' : 'Ferma') });
  const seq = g.scansati; const ultimaCarta = seq.map((x) => Boolean(x?.carta)).lastIndexOf(true);
  assert.equal(ultimo(g), false, JSON.stringify(seq));
  assert.equal(seq.slice(ultimaCarta).includes(true), false, `never aside after the Stop: ${JSON.stringify(seq)}`);
});

test('ST-16 the app closes during the task (every call of the helper answers «chiuso»): the window comes back', async () => {
  let dopo = false;
  const a = scena({ finestre: [DESKTOP, CHAT], chiamaFallisce: (nome) => { if (nome === 'click') dopo = true; return dopo && nome !== 'click'; } });
  const g = await compito(a, { risposte: [CLIC(), CLIC(), FINE] });
  assert.ok(soloBool(g).includes(true), JSON.stringify(g.scansati));
  assert.equal(ultimo(g), false, JSON.stringify(g.scansati));
});

test('ST-17 a task refused before it starts (screen busy, no helper) never moves the window', async () => {
  const g = await compito({ azioni: [], linea: [], async apri() { return { ok: false }; }, compito() { return () => {}; }, async chiama() { return { ok: false }; } }, { risposte: [FINE] });
  assert.deepEqual(soloBool(g), []);
});

test('ST-18 the message to the shell: only on the private channel, said once per change, never throws', () => {
  const mandati = [];
  const conCanale = { connected: true, send: (m, cb) => { mandati.push(m); cb?.(); } };
  const s = scansaDelGuscio(conCanale);
  s(true); s(false);
  assert.deepEqual(mandati, [{ tipo: 'scansati', ridotta: true }, { tipo: 'scansati', ridotta: false }]);
  assert.equal(scansaDelGuscio({}), null, 'no shell (CLI, a server by hand): nothing');
  assert.doesNotThrow(() => scansaDelGuscio({ connected: false, send: () => { throw new Error('gone'); } })(true));
  assert.doesNotThrow(() => scansaDelGuscio({ connected: true, send: () => { throw new Error('gone'); } })(true));
});
