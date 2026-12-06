/**
 * Computer use, «never a window of the person»: the four mutants the correctness review left alive (C3, C4, C5, C6; review of 28/11,
 * BASSO 1-3), each pinned here by its own test on the second-round tip.
 *  - FA-M3 (C3): the loop obeys the host door. If `passaAllaFinestra` refuses the window the person just allowed, nothing runs there and
 *    the task stops with «finestra-cambiata» (on the real host the door and the proposal use the same rule, so the loop is tested alone).
 *  - FA-M4 (C4): test-only switch B on the first choice without `finestraNuova`: a Chrome whose pid does not come from the task's launch
 *    is never taken as the task window, even when the plan names Chrome.
 *  - FA-M5 (C5): switch B on the task card: a task that names no program and no site is never given the person's Chrome «Continue only
 *    here»; the card gives the person's next window instead (and without the switch, the product, the Chrome on top, as before).
 *  - FA-M6 (C6): the round memory keeps the pid of the first read: a window id of the first call that Windows gave to a NEW process
 *    before the second call is a new window (its «Continue there?» card), not «already there».
 * Like Hermes, which works only on the target it captured and clears it so «a failed lookup cannot misroute input»
 * (hermes-agent-2026-11-27/tools/computer_use/cua_backend.py:358-370).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE, pianoDallaFrase } from '../src/computer-use/attrezzo.mjs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 300, height: 200 } }); // pid 1 = pidDiTalos
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const ALTRUI = w(500, 7000, 'chrome.exe', 'Saccharine - Streaming - Google Chrome', 40, { bounds: { x: 0, y: 0, width: 2560, height: 1440 } });
const ID_ALTRUI = ALTRUI.window_id;
const DIARIO = w(102, 4343, 'Notepad.exe', 'Diario privato - Blocco note', 20);
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } }];
const PROFILO_B = 'C:/T/cu-mutanti-vivi/profilo-chrome'; // only a string for the fake helper: nothing is launched

/** The fake helper shaped like cua-driver of `computer-use-cu-finestra-altrui.test.mjs` (no test touches the real screen). */
function scena({ finestre = [], lancia = null, alInput = null } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [], alInput };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(({ versione, ...x }) => ({ ...x })) }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        s.letture.push(argomenti.window_id);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        return { ok: true, dati: { window_title: f.title, app_name: f.app_name, window_bounds: f.bounds, screenshot_width: 1280, screenshot_height: 720, elements: PAGINA(f) },
          immagine: { base64: PNG(f.versione), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (!f) return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false }, immagine: null, errore: 'foreground activation failed' };
        Object.assign(f, { z_index: s.zMax() + 1, minimized: false, is_on_screen: true });
        return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'debug_window_info') return { ok: true, dati: { pid: argomenti.pid, windows: s.finestre.filter((x) => x.pid === argomenti.pid).map((x) => ({ hwnd: x.window_id })) }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        s.lanci.push(argomenti);
        const r = typeof lancia === 'function' ? lancia(argomenti, s) : null;
        if (!r) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        for (const x of r.windows ?? []) s.finestre.push({ versione: 0, ...x, z_index: x.z_index ?? s.zMax() + 1 });
        const chat = s.finestre.find((x) => x.window_id === CHAT.window_id); if (chat) chat.z_index = s.zMax() + 1;
        return { ok: true, dati: { pid: r.pid ?? null, windows: (r.windows ?? []).map((x) => ({ window_id: x.window_id })) }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti });
      const bersaglio = s.finestre.find((x) => x.window_id === argomenti.window_id);
      if (bersaglio) bersaglio.versione += 1;
      if (typeof s.alInput === 'function') s.alInput(nome, argomenti, s);
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const isChrome = (a) => /chrome/iu.test(String(a.path ?? a.name ?? ''));
const chromeSopra = (a) => (isChrome(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null);
const NATI_DOPO = async (pids) => new Map(pids.map((p) => [p, Date.now() + 60_000]));
const creaOspite = (a, extra = {}) => creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1],
  attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, leggiFile: () => null, ...extra });
async function compito(fn, a, { testo = 'apri Chrome e cerca gattini su YouTube', risposte, scelta = 'Consenti', giroId = 'fm', livello = 'scrittura-progetto' }) {
  const carte = []; const prompt = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-fm', giroId,
    chiediModello: async ({ contenuto }) => { const p = contenuto?.[0]?.text ?? ''; prompt.push(p); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(typeof x === 'function' ? x(p, n) : x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `fm-${giroId}-${n}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const fine = eventi.find((e) => e.nome === 'talos.computer-use-fermato') ?? null;
  return { esito, carte, prompt, eventi, fine };
}
const TASTI = { actions: [{ type: 'keys', keys: 'ctrl+l' }] };
const CLIC = { actions: [{ type: 'click', x: 600, y: 400 }] };
const FINE = { done: { success: true, note: 'ok' } };
// every call of the helper that touched a window (a read, a capture, a bring-to-front, an input), by id, pid or element token
const toccate = (a, f) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info'
  && (x.argomenti?.window_id === f.window_id || x.argomenti?.pid === f.pid || String(x.argomenti?.element_token ?? '').endsWith(String(f.window_id))));
const CONTINUARE = /Continuare lì\?|Continue there\?/u;
const PORTARE_DAVANTI = /TALOS vuole portare davanti|TALOS wants to bring/u;

test('FA-M3 (mutant C3) the loop obeys the host door: the person allows the new window, the host refuses it ⇒ nothing runs, the task stops with «finestra-cambiata»', async () => {
  const cambio = { motivo: 'coperta', app: 'olk', titolo: 'Posta in arrivo - Outlook', pid: 7070, window_id: 303 };
  const letture = []; const eseguite = []; const consensi = []; const porta = [];
  const porte = {
    guarda: async () => { letture.push(letture.length); return { frenoArmato: true, elementi: [{ ref: 'b1', ruolo: 'pulsante', nome: 'Avanti' }], cambioFinestra: cambio }; },
    chiedi: async () => ({ azioni: [{ tipo: 'premi', ref: 'b1' }] }),
    agisci: async (azione) => { eseguite.push(azione); return { esito: 'confermata', modo: 'sottofondo' }; },
    bersaglio: (azione, s) => s.elementi.find((e) => e.ref === azione.ref) ?? null,
    chiediPersona: async () => 'si',
    consensoDelCompito: async (d) => { consensi.push(d); return 'si'; },
    passaAllaFinestra: (c) => { porta.push(c); return false; },
    emetti: () => {},
  };
  const r = await eseguiCompito({ testoDellaPersona: 'leggi la posta', politica: POLITICHE.pcNormale, porte });
  assert.equal(porta.length, 1, `the door is asked once, for the window on the card: ${JSON.stringify(porta)}`);
  assert.equal(porta[0].window_id, 303);
  assert.equal(consensi.filter((d) => d?.nuovo).length, 1, `one «new window» card, never a second one: ${JSON.stringify(consensi)}`);
  assert.equal(consensi.find((d) => d?.nuovo)?.nuovo?.finestra, 'Posta in arrivo - Outlook', 'the card names the window the host proposed');
  assert.deepEqual(eseguite, [], 'no action runs after the host refused the window');
  assert.equal(r.esito, 'fermato', JSON.stringify(r));
  assert.equal(r.motivo, 'finestra-cambiata', JSON.stringify(r));
  assert.equal(letture.length, 1, 'no new read of the screen after the refusal');
});

test('FA-M4 (mutant C4, switch B) the first choice without `finestraNuova`: the person\'s Chrome (a pid not launched by the task) is never the task window', async () => {
  assert.ok(pianoDallaFrase('apri Chrome e cerca gattini su YouTube').app.includes('chrome'), 'the plan names Chrome: the person\'s Chrome matches the plan');
  const a = scena({ finestre: [DESKTOP, CHAT, ALTRUI] });
  const g = await compito(creaOspite(a, { finestraNuova: false, prove: { profiloChrome: PROFILO_B } }), a, { risposte: [TASTI, CLIC, FINE] });
  assert.deepEqual(toccate(a, ALTRUI), [], `the person's Chrome was touched: ${JSON.stringify(toccate(a, ALTRUI))}`);
  assert.ok(!a.letture.includes(ID_ALTRUI), `never read (reads: ${a.letture.join(',')})`);
  assert.ok(!g.prompt.some((p) => p.includes('Saccharine')), 'its title never reaches the model');
  // the same scene without the switch (the product without `finestraNuova`, as before the cure): the Chrome on top is the task window
  const b = scena({ finestre: [DESKTOP, CHAT, ALTRUI] });
  await compito(creaOspite(b, { finestraNuova: false }), b, { risposte: [TASTI, FINE] });
  assert.ok(b.letture.includes(ID_ALTRUI), `without the switch the first choice takes it (reads: ${b.letture.join(',')}): the test is not empty`);
});

test('FA-M5 (mutant C5, switch B) the task card of a task with no program and no site never gives the person\'s Chrome; it gives the next window', async () => {
  const testo = 'rispondi con gentilezza al messaggio';
  const piano = pianoDallaFrase(testo);
  assert.deepEqual([piano.app, piano.domini], [[], []], `no program and no site in the plan: ${JSON.stringify(piano)}`);
  const a = scena({ finestre: [DESKTOP, DIARIO, CHAT, ALTRUI] });
  const g = await compito(creaOspite(a, { prove: { profiloChrome: PROFILO_B } }), a, { testo, risposte: [TASTI, FINE], scelta: 'Ferma' });
  assert.ok(g.carte.length >= 1, JSON.stringify(g.carte));
  assert.ok(!g.carte[0].includes('Saccharine'), `the task card never names the person's Chrome: ${g.carte[0]}`);
  assert.ok(g.carte[0].includes('Diario privato - Blocco note'), `the card gives the next window of the person, not the Chrome: ${g.carte[0]}`);
  assert.deepEqual(toccate(a, ALTRUI), [], JSON.stringify(toccate(a, ALTRUI)));
  // without the switch (the product, R8): the window the card gives is the person's window on top, the Chrome, named on the card
  const b = scena({ finestre: [DESKTOP, DIARIO, CHAT, ALTRUI] });
  const h = await compito(creaOspite(b), b, { testo, risposte: [TASTI, FINE], scelta: 'Ferma' });
  assert.ok(h.carte[0]?.includes('Saccharine'), `without the switch the card gives the Chrome on top: ${h.carte[0]}`);
});

test('FA-M6 (mutant C6) the round memory keeps the pid of the first read: an id of the first call reused by a NEW process before the second call gets «Continue there?»', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT, ALTRUI], lancia: chromeSopra });
  const fn = creaOspite(a, { nascitaDeiProcessi: NATI_DOPO });
  const g1 = await compito(fn, a, { risposte: [CLIC, FINE] });
  assert.ok(a.letture.includes(901), `first call: the task's own Chrome is read (reads: ${a.letture.join(',')})`);
  assert.deepEqual(toccate(a, ALTRUI), [], JSON.stringify(toccate(a, ALTRUI)));
  assert.deepEqual(g1.carte.filter((c) => CONTINUARE.test(c)), [], JSON.stringify(g1.carte));
  // between the calls the person's Chrome closes; in the second call, after a click, Windows gives its id 500 to a NEW Outlook (pid 7070)
  a.finestre = a.finestre.filter((x) => x.window_id !== ID_ALTRUI);
  const POSTA = w(ID_ALTRUI, 7070, 'olk.exe', 'Posta in arrivo - Outlook', 0, { bounds: { x: 0, y: 0, width: 2560, height: 1440 } });
  a.alInput = (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === ID_ALTRUI)) s.finestre.push({ ...POSTA, versione: 0, z_index: s.zMax() + 1 }); };
  a.linea.length = 0; a.letture.length = 0;
  let primaDellaCarta = null;
  const g2 = await compito(fn, a, { risposte: [CLIC, TASTI, FINE],
    scelta: (q) => { if (CONTINUARE.test(q.question)) primaDellaCarta = [...a.letture]; return CONTINUARE.test(q.question) ? 'Ferma' : 'Consenti'; } });
  assert.ok(g2.carte.some((c) => CONTINUARE.test(c) && c.includes('Posta in arrivo')), `second call: a NEW window, its «Continue there?» card: ${JSON.stringify(g2.carte)}`);
  assert.deepEqual(g2.carte.filter((c) => PORTARE_DAVANTI.test(c)), [], `not the «bring in front» card of a window that was already there: ${JSON.stringify(g2.carte)}`);
  assert.ok(primaDellaCarta && !primaDellaCarta.includes(ID_ALTRUI), 'not read before the card');
  assert.ok(!a.letture.includes(ID_ALTRUI), 'with «Stop» never read');
});
