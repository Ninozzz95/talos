/**
 * Computer use 0.2.6, «open» on a program that is ALREADY running (judge v3142, cure 2). Live in the Windows Sandbox on 03/12, runs 2 and 5
 * (sessions 2c7d4754 and 92fe8670): the person's Chrome was open on the same profile, so the task's Chrome window was born INSIDE the
 * person's Chrome process (the launcher hands the window over and exits). With the test Chrome profile on (switch B) that window was never
 * the task's: «apri» non-verificabile five times, then «apri-ripetuto», and the model saw «app none»; in run 5 also «premi»
 * «elemento-non-trovato» (no window read, so no element) and the card on the save dialog that the PERSON opened never came (the task never
 * read a window).
 * Pinned here, on the real loop and host with a fake helper shaped like cua-driver (no test touches the real screen):
 *  - the windows before and after the launch are compared by handle: a NEW window of the launched program inside a process that was already
 *    alive is the task's, with or without switch B, and «open» says «confermata»; a window that was there before (the person's) never is;
 *  - with «open» cured, the save dialog the PERSON opens in her own window (same process, owner = her window) raises a card and gets no input:
 *    that is the protection run 5 wanted to see.
 * Like Hermes, which works only on the target it captured, «so a failed lookup cannot misroute input»
 * (hermes-agent-2026-12-02/tools/computer_use/cua_backend.py:358-370).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 300, height: 200 } }); // pid 1 = pidDiTalos
// the person's Chrome (runs 2 and 5: «Pagina della persona - Google Chrome», pid 9816), open before the task
const PERSONA = w(500, 7000, 'chrome.exe', 'Pagina della persona - Google Chrome', 40);
const TASK = w(902, 7000, 'chrome.exe', 'Nuova scheda - Google Chrome', 45); // born from the task's launch, INSIDE the person's process
const SALVA_DELLA_PERSONA = w(950, 7000, 'chrome.exe', 'Salva con nome', 60, { owner: 500, bounds: { x: 200, y: 150, width: 800, height: 500 } });
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } }];

/**
 * A live scene: `lancia(argomenti)` gives `{ pid, windows, consegnate }`. `windows` come back from `launch_app`; `consegnate` appear on the
 * screen only (the hand-off of a single-process browser: cua-driver `launch_app.rs` returns the launcher's pid and no window). Windows with
 * an `owner` are dialogs: `debug_window_info` lists them in `owned` (patch 0003), never among the windows without an owner.
 */
function scena({ finestre = [], lancia = null, alInput = null } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  const pubblica = ({ versione, owner, ...x }) => ({ ...x });
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(pubblica) }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        s.letture.push(argomenti.window_id);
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
      if (nome === 'debug_window_info') {
        const delPid = s.finestre.filter((x) => x.pid === argomenti.pid);
        return { ok: true, dati: { pid: argomenti.pid, windows: delPid.filter((x) => !x.owner).map((x) => ({ hwnd: x.window_id })),
          owned: delPid.filter((x) => x.owner).map((x) => ({ hwnd: x.window_id, owner: x.owner, root_owner: x.owner })) }, immagine: null, errore: null };
      }
      if (nome === 'launch_app') {
        s.lanci.push(argomenti);
        const r = typeof lancia === 'function' ? lancia(argomenti, s) : null;
        if (!r) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        for (const x of [...(r.windows ?? []), ...(r.consegnate ?? [])]) if (!s.finestre.some((y) => y.window_id === x.window_id)) s.finestre.push({ versione: 0, ...x, z_index: x.z_index ?? s.zMax() + 1 });
        const chat = s.finestre.find((x) => x.window_id === CHAT.window_id); if (chat) chat.z_index = s.zMax() + 1;
        return { ok: true, dati: { pid: r.pid ?? null, windows: (r.windows ?? []).map((x) => ({ window_id: x.window_id })) }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti });
      const bersaglio = s.finestre.find((x) => x.window_id === argomenti.window_id);
      if (bersaglio) bersaglio.versione += 1;
      if (typeof alInput === 'function') alInput(nome, argomenti, s);
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const isChrome = (a) => /chrome/iu.test(String(a.path ?? a.name ?? ''));
// runs 2 and 5: the launcher (pid 9500) hands the new window over to the person's process (pid 7000) and exits; launch_app gives no window
const consegnaAllaPersona = (a) => (isChrome(a) ? { pid: 9500, windows: [], consegnate: [TASK] } : null);
// the same launch when Chrome opens only a TAB in the person's window: no new window at all
const soloUnaScheda = (a) => (isChrome(a) ? { pid: 9500, windows: [] } : null);
const PROFILO = { prove: { profiloChrome: 'C:/T/cu-apri-lavoro/profilo-chrome' } };

const creaOspite = (a, extra = {}) => creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1],
  attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, leggiFile: () => null, nomiDelProgramma: null, ...extra });
async function compito(fn, a, { testo, risposte, scelta = 'Consenti' }) {
  const carte = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-apri', giroId: 'g1',
    chiediModello: async () => { const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: 'apri-1', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
  const apri = eventi.filter((e) => e.nome === 'talos.computer-use-passo' && e.fase === 'esito' && e.tipo === 'apri');
  return { esito, carte, eventi, apri };
}
const APRI = { actions: [{ type: 'open', app: 'chrome' }] };
const TASTI = { actions: [{ type: 'keys', keys: 'ctrl+s' }] };
const FINE = { done: { success: true, note: 'ok' } };
const toccate = (a, id) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === id);

test('AP-01 (runs 2 and 5) with switch B: the window the launch hands to the person\'s Chrome process is the task\'s; the person\'s window is never touched', async () => {
  for (const extra of [PROFILO, {}]) {
    const a = scena({ finestre: [CHAT, PERSONA], lancia: consegnaAllaPersona });
    const g = await compito(creaOspite(a, extra), a, { testo: 'apri Chrome e premi Ctrl+S', risposte: [TASTI, FINE] });
    assert.ok(a.letture.includes(TASK.window_id), `${JSON.stringify(extra)}: the task window is read (reads: ${a.letture.join(',')})`);
    assert.ok(a.azioni.some((x) => x.nome === 'hotkey' && x.argomenti?.window_id === TASK.window_id), JSON.stringify(a.azioni));
    assert.deepEqual(toccate(a, PERSONA.window_id), [], `the person's window was touched: ${JSON.stringify(toccate(a, PERSONA.window_id))}`);
    assert.equal(g.carte.length, 1, `rule 17: only the task card: ${JSON.stringify(g.carte)}`);
  }
});

test('AP-02 «open» of the model on a running Chrome: a NEW window (handle not there before) ⇒ «confermata»; no new window ⇒ never the person\'s', async () => {
  const a = scena({ finestre: [CHAT, PERSONA], lancia: consegnaAllaPersona });
  const g = await compito(creaOspite(a, PROFILO), a, { testo: 'salva la pagina con Ctrl+S', risposte: [APRI, TASTI, FINE] });
  assert.equal(g.apri[0]?.esito, 'confermata', JSON.stringify(g.apri));
  assert.ok(a.letture.includes(TASK.window_id), `reads: ${a.letture.join(',')}`);
  assert.deepEqual(toccate(a, PERSONA.window_id), []);
  // Chrome opened only a tab in the person's window: nothing new, nothing adopted, and the person's window is never read
  const b = scena({ finestre: [CHAT, PERSONA], lancia: soloUnaScheda });
  const h = await compito(creaOspite(b, PROFILO), b, { testo: 'salva la pagina con Ctrl+S', risposte: [APRI, TASTI, FINE] });
  assert.notEqual(h.apri[0]?.esito, 'confermata', JSON.stringify(h.apri));
  assert.ok(!b.letture.includes(PERSONA.window_id), `the person's window is never read (reads: ${b.letture.join(',')})`);
  assert.deepEqual(toccate(b, PERSONA.window_id), []);
  // the same handle reused by another process after the launch is not a new window of the task
  const riusata = (x) => (isChrome(x) ? { pid: 9500, windows: [], consegnate: [{ ...PERSONA, pid: 7001, title: 'Nuova scheda - Google Chrome' }] } : null);
  const c = scena({ finestre: [CHAT, PERSONA], lancia: riusata });
  await compito(creaOspite(c, PROFILO), c, { testo: 'salva la pagina con Ctrl+S', risposte: [APRI, TASTI, FINE] });
  assert.ok(!c.letture.includes(PERSONA.window_id), `a handle that was already there is never adopted (reads: ${c.letture.join(',')})`);
});

test('AP-03 (run 5) with «open» cured, the save dialog the PERSON opens in her own window raises a card and gets no input', async () => {
  for (const extra of [PROFILO, {}]) {
    // the person presses Ctrl+S in HER window while the task works in its own window of the same process
    const a = scena({ finestre: [CHAT, PERSONA], lancia: consegnaAllaPersona,
      alInput: (nome, _x, s) => { if (!s.finestre.some((x) => x.window_id === SALVA_DELLA_PERSONA.window_id)) s.finestre.push({ ...SALVA_DELLA_PERSONA, versione: 0, z_index: s.zMax() + 1 }); } });
    const g = await compito(creaOspite(a, extra), a, { testo: 'apri Chrome sulla pagina compito5.html e salvala con Ctrl+S', risposte: [{ actions: [{ type: 'keys', keys: 'ctrl+l' }] }, TASTI, TASTI, FINE],
      scelta: (q) => (/Salva con nome/u.test(q.question) ? 'Ferma' : 'Consenti') }); // yes to the task, «Stop» on the person's dialog
    assert.ok(a.letture.includes(TASK.window_id), `${JSON.stringify(extra)}: the task window is read (reads: ${a.letture.join(',')})`);
    assert.equal(g.carte.length, 2, `the task card, then ONE card for the person's dialog: ${JSON.stringify(g.carte)}`);
    assert.match(g.carte[1], /Salva con nome/u, g.carte[1]);
    assert.ok(!a.letture.includes(SALVA_DELLA_PERSONA.window_id), 'the person\'s dialog is never read');
    assert.deepEqual(toccate(a, SALVA_DELLA_PERSONA.window_id), []);
    assert.deepEqual(toccate(a, PERSONA.window_id), []);
  }
});

// round 3 (V28 of the review, judge v3150): windows that were there before «open» never confirm it, even when launch_app hands them back
test('AP-04 launch_app gives back only a window that was there before the launch (the person\'s): «open» is never «confermata»', async () => {
  const restituisceQuellaDellaPersona = (x) => (isChrome(x) ? { pid: 9500, windows: [PERSONA] } : null);
  const a = scena({ finestre: [CHAT, PERSONA], lancia: restituisceQuellaDellaPersona });
  const g = await compito(creaOspite(a, PROFILO), a, { testo: 'salva la pagina con Ctrl+S', risposte: [APRI, TASTI, FINE] });
  assert.ok(g.apri.length >= 1, JSON.stringify(g.eventi.map((e) => e.tipo)));
  assert.notEqual(g.apri[0]?.esito, 'confermata', JSON.stringify(g.apri));
  assert.deepEqual(toccate(a, PERSONA.window_id), []);
});

// round 4 (R25 of the review REVISIONE-CU-GIRO-3-026, twin of V28 on `nuovaDalLancio`): a window that was there before the launch and joins
// the task right after it (Settings is ONE window: ms-settings: takes the page there) is not a window born from the launch
test('AP-05 «open» ms-settings: with Settings already open: the Settings window joins, but «open» is never «confermata» by it', async () => {
  const IMPOSTAZIONI = w(700, 8000, 'SystemSettings.exe', 'Impostazioni', 30);
  // Notepad (named, so no window is offered on the card) is not found: the task has no window yet when the model opens ms-settings:
  const a = scena({ finestre: [CHAT, IMPOSTAZIONI], lancia: (x) => (Array.isArray(x.urls) ? { pid: null, windows: [] } : null) });
  const g = await compito(creaOspite(a), a, { testo: 'apri il Blocco note e premi Ctrl+S', risposte: [{ actions: [{ type: 'open', url: 'ms-settings:display' }] }, TASTI, FINE] });
  assert.ok(a.lanci.some((x) => Array.isArray(x.urls)), JSON.stringify(a.lanci));
  assert.ok(a.letture.includes(IMPOSTAZIONI.window_id), `the Settings window joins the task (reads: ${a.letture.join(',')})`);
  assert.equal(g.apri.length, 1, JSON.stringify(g.eventi.map((e) => e.tipo)));
  assert.equal(g.apri[0].esito, 'non-verificabile', JSON.stringify(g.apri));
});
