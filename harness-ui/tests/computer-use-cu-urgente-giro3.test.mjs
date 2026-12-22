/**
 * Urgent computer use cure, THIRD round (judge v2830 with the owner's yes; list CU-URGENTE-TERZO-GIRO-ELENCO-2026-11-28.md).
 * Live (28/11 00:20-00:36): Windows denied the foreground to the person's Chrome (V1), «open Chrome» took the person's Chrome window (V2),
 * «open File Explorer» took «Program Manager» (V3), `ms-settings:` could not be opened (V4), 3-5 cards per task (V5), a task typed into a
 * window left by another task (V6). Reviewer of the second round (GIALLO): the TALOS chat counted as a person's window (rule 17), the
 * front was not re-checked right before `bring_to_front` (R3), and the BASSE / live mutants.
 * Real cycle, fake helper with a live scene (cua-driver shapes, pin 0cdcec94: `list_windows` `tools/list_windows.rs:114-125`, higher
 * z_index = closer to front; `launch_app` `tools/launch_app.rs:1090-1091` `{ pid, windows }`; `bring_to_front` `tools/bring_to_front.rs:
 * 157-195`), fake model: no test touches the real screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { creaOspiteComputerUse, frenoFinto, NOME_COMPUTER_USE, uriDiWindowsAmmesso, percorsoNotoDi } from './freno-finto-029.mjs';
import { porteDelComputerUse } from '../src/computer-use/interruttore.mjs';
import { creaRegistroLuoghi } from '../src/computer-use/luoghi-ricordati.mjs';
import { dominioCanonico, dominioSotto } from '../src/computer-use/protezioni.mjs';
import { pixelDaPng, schermateUguali } from '../src/computer-use/confronto-schermate.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const PNG = (() => { const b = Buffer.alloc(24); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); return b.toString('base64'); })();
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 900, height: 700 } }); // pid 1 = pidDiTalos
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const CHROME_DELLA_PERSONA = w(900, 31, 'chrome.exe', 'Chrome Remote Desktop - Google Chrome', 40, { barra: 'remotedesktop.google.com/access' });
const NOTE_DELLA_PERSONA = w(777, 55, 'Notepad.exe', 'appunti.txt - Blocco note', 45);
const BROWSER = new Set(['chrome', 'msedge', 'firefox']);
const app = (x) => String(x?.app_name ?? '').toLowerCase().replace(/\.exe$/u, '');

/**
 * A live scene. `lancia(argomenti, scena)` → the windows a `launch_app` opens ({ windows, pid, ritardo }): `ritardo` = the window shows up
 * only at the n-th `list_windows` after the launch (a browser that hands the window to its running process). `bring_to_front` brings the
 * window on top unless `primoPiano: 'no'`. The person's windows are never read: every read is recorded.
 */
function scena({ finestre = [], lancia = null, primoPiano = 'ok' } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x })), linea: [], letture: [], azioni: [], lanci: [], inArrivo: [] };
  const zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        for (const x of s.inArrivo) if (x.ritardo-- <= 0) s.finestre.push(x.finestra);
        s.inArrivo = s.inArrivo.filter((x) => x.ritardo >= 0);
        return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map((x) => ({ ...x })) }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG, mime: 'image/png' }, errore: null };
        s.letture.push(argomenti.window_id);
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        const elements = BROWSER.has(app(f))
          ? [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: f.barra ?? '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
            { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } },
            { element_index: 2, element_token: `p${f.window_id}`, role: 'Button', label: 'Cerca', in_web_content: true, actions: ['invoke'], frame: { x: 500, y: 300, w: 100, h: 40 } }]
          : [{ element_index: 1, element_token: `t${f.window_id}`, role: 'Document', label: 'Editor di testo', frame: { x: 10, y: 60, w: 1200, h: 600 } },
            { element_index: 2, element_token: `p${f.window_id}`, role: 'Button', label: 'OK', frame: { x: 500, y: 300, w: 100, h: 40 } }];
        return { ok: true, dati: { window_title: f.title, app_name: f.app_name, window_bounds: f.bounds, screenshot_width: 1280, screenshot_height: 720, elements },
          immagine: { base64: PNG, mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (!f || primoPiano === 'no') return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false }, immagine: null, errore: 'foreground activation failed' };
        Object.assign(f, { z_index: zMax() + 1, minimized: false, is_on_screen: true });
        return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'launch_app') {
        s.lanci.push(argomenti);
        const r = typeof lancia === 'function' ? lancia(argomenti, s) : null;
        if (!r) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        for (const x of r.windows ?? []) {
          const f = { ...x, z_index: x.z_index ?? zMax() + 1 };
          if (r.ritardo) s.inArrivo.push({ finestra: f, ritardo: r.ritardo }); else s.finestre.push(f);
        }
        // cua-driver gives the foreground back to the window the person was using (`launch_app.rs:93-118`): the chat stays on top
        const chat = s.finestre.find((x) => x.window_id === CHAT.window_id); if (chat) chat.z_index = zMax() + 1;
        return { ok: true, dati: { pid: r.pid ?? null, windows: r.ritardo ? [] : (r.windows ?? []).map((x) => ({ window_id: x.window_id })) }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti });
      if (nome === 'type_text' && argomenti.element_token?.startsWith('b')) { const f = s.finestre.find((x) => `b${x.window_id}` === argomenti.element_token); if (f) f.barra = String(argomenti.text).trim(); }
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
// the launches of the real programs: a NEW window each time
const lancia = (re) => (a) => re.test(String(a.path ?? a.name ?? ''));
const nuovaChrome = (id = 901, pid = 9001) => (a) => (lancia(/chrome/iu)(a) ? { pid, windows: [w(id, pid, 'chrome.exe', 'Nuova scheda - Google Chrome', undefined, { barra: String(a.additional_arguments?.at(-1) ?? '').replace(/^https:\/\//u, '') })] } : null);
const nuovoNotepad = (id = 801, pid = 8001) => (a) => (lancia(/notepad/iu)(a) ? { pid, windows: [w(id, pid, 'Notepad.exe', 'Senza titolo - Blocco note')] } : null);

async function compito(a, { testo, risposte, scelta = 'Consenti', livello = 'scrittura-progetto', giroId = 'run-1', ospite = null, sensoreInput = null, registroLuoghi = null }) {
  const carte = []; const prompt = []; let n = 0;
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-g3', giroId,
    chiediModello: async ({ contenuto }) => { prompt.push(contenuto?.[0]?.text ?? ''); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(typeof x === 'function' ? x(n) : x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push({ domanda: q[0].question, opzioni: q[0].options.map((o) => o.label) }); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: () => {} };
  const fn = ospite ?? creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1, 1, 1], sensoreInput, registroLuoghi, percorsoProgramma: () => null });
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `g3-${giroId}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  return { esito, carte, prompt, domande: carte.map((c) => c.domanda) };
}
const PREMI = { actions: [{ type: 'press', ref: 'e2' }] };
const SCRIVI = { actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] };
const FINE = { done: { success: true, note: 'ok' } };
const davanti = /non è più davanti/u;

// ---------------- V1-V2: TALOS opens a NEW window of the task and works only there ----------------
test('G3-V2 «apri Chrome e cerca gattini su youtube.com»: TALOS opens a NEW Chrome window (--new-window + the site) and never reads the person\'s Chrome', async () => {
  const a = scena({ finestre: [DESKTOP, CHROME_DELLA_PERSONA, CHAT], lancia: nuovaChrome() });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su youtube.com', risposte: [PREMI, FINE] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  // the exact Start menu name: «chrome» alone was the «Chrome Remote Desktop» app of the person (live, 28/11: cua-driver's prefix match)
  assert.deepEqual(a.lanci, [{ name: 'Google Chrome', additional_arguments: ['--new-window', 'https://youtube.com/'] }]);
  assert.ok(!a.letture.includes(900), `the person's Chrome was read: ${a.letture}`);
  assert.deepEqual([...new Set(a.letture)], [901]);
  assert.ok(a.linea.filter((x) => x.nome === 'bring_to_front').every((x) => x.argomenti.window_id === 901), 'another window was brought in front');
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['p901']);
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande)); // rule 17: the task card only (the TALOS chat on top is not the person's)
  assert.match(g.prompt[0], /TALOS opened a new "chrome" window for this task/u);
});

test('G3-V2 the person\'s Chrome MINIMIZED: still never brought back nor read; the new window is the task window', async () => {
  const a = scena({ finestre: [DESKTOP, { ...CHROME_DELLA_PERSONA, minimized: true, is_on_screen: false }, CHAT], lancia: nuovaChrome() });
  const g = await compito(a, { testo: 'apri chrome e cerca gattini su youtube.com', risposte: [PREMI, PREMI, FINE] });
  assert.ok(!a.linea.some((x) => x.nome === 'bring_to_front' && x.argomenti.window_id === 900));
  assert.ok(!a.letture.includes(900));
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
});

test('G3-V2 Chrome hands the new window to the browser already running (the pid of the launch exits): it is still the task window, the person\'s is not', async () => {
  const a = scena({ finestre: [CHROME_DELLA_PERSONA, CHAT], lancia: (x) => (lancia(/chrome/iu)(x) ? { pid: 9001, ritardo: 1, windows: [w(902, 31, 'chrome.exe', 'Nuova scheda - Google Chrome', undefined, { barra: 'youtube.com/' })] } : null) });
  const g = await compito(a, { testo: 'apri chrome e cerca gattini su youtube.com', risposte: [PREMI, FINE] });
  assert.deepEqual([...new Set(a.letture)], [902]);
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['p902']);
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
});

test('G3-V2 Notepad named, the person\'s Notepad open: a new Notepad, the person\'s one never read nor written', async () => {
  const a = scena({ finestre: [NOTE_DELLA_PERSONA, CHAT], lancia: nuovoNotepad() });
  const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [SCRIVI, FINE] });
  assert.deepEqual(a.lanci, [{ name: 'notepad' }]); // no executable on disk in this test: the name
  assert.ok(!a.letture.includes(777));
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['t801']);
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
});

test('G3-V2 the launch fails: no window of the person is taken; the model reads there is no window and nothing is typed', async () => {
  const a = scena({ finestre: [NOTE_DELLA_PERSONA, CHAT], lancia: null });
  const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [SCRIVI, FINE] });
  assert.deepEqual(a.letture, []);
  assert.deepEqual(a.azioni, []);
  assert.match(g.prompt[0], /Window: app "none"/u);
});

test('G3-V1 production wiring: the server\'s computer use (porteDelComputerUse) opens the task in a NEW window', async () => {
  const cartella = await mkdtemp(join(tmpdir(), 'cu-giro3-'));
  try {
    const a = scena({ finestre: [CHROME_DELLA_PERSONA, CHAT], lancia: nuovaChrome() });
    const porte = porteDelComputerUse({ fileLuoghi: join(cartella, 'luoghi.json'), acceso: true, aiutante: a, sensoreInput: frenoFinto() });
    const fn = porte.perNucleo.ospiteComputerUseFn;
    assert.equal(typeof fn, 'function');
    await compito(a, { testo: 'apri chrome e cerca gattini su youtube.com', risposte: [PREMI, FINE], ospite: fn });
    assert.equal(a.lanci[0]?.additional_arguments?.[0], '--new-window', JSON.stringify(a.lanci));
    assert.ok(!a.letture.includes(900));
  } finally { await rimuoviCartellaDiProvaAttesa(cartella); }
});

// ---------------- V3: the Windows desktop is never the task window ----------------
test('G3-V3 «apri Esplora file»: «Program Manager» (the desktop) is never the task window nor read; the new Explorer window is', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: (x) => (lancia(/explorer/iu)(x) ? { pid: 3000, windows: [w(20, 3000, 'explorer.exe', 'Esplora file')] } : null) });
  const g = await compito(a, { testo: 'apri esplora file', risposte: [PREMI, FINE] });
  assert.ok(!a.letture.includes(10), 'Program Manager was read');
  assert.deepEqual([...new Set(a.letture)], [20]);
  assert.equal(g.carte.length, 1);
});

test('G3-V3 the old path too (no new-window option): with no plan the desktop on top is never chosen', async () => {
  const a = scena({ finestre: [{ ...DESKTOP, z_index: 99 }] });
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, attesaVerifica: [1, 1] });
  await compito(a, { testo: 'premi OK', risposte: [PREMI, FINE], ospite: fn });
  assert.deepEqual(a.letture, []);
});

// ---------------- V4: Windows URIs through the system association, in a closed list ----------------
test('G3-V4 the closed list of Windows links: ms-settings pages only, no parameters, nothing else', () => {
  assert.equal(uriDiWindowsAmmesso('ms-settings:display'), 'ms-settings:display');
  assert.equal(uriDiWindowsAmmesso('MS-SETTINGS:Network-WiFi'), 'ms-settings:network-wifi');
  assert.equal(uriDiWindowsAmmesso('ms-settings:'), 'ms-settings:');
  for (const no of ['ms-settings:display?x=1', 'ms-settings:display&calc', 'search-ms:query=x', 'shell:startup', 'mailto:a@b.c', 'file:///C:/x', 'javascript:alert(1)', 'ms-settings:display\\..\\x', 'notepad', 'C:\\Windows\\notepad.exe', '']) {
    assert.equal(uriDiWindowsAmmesso(no), null, no);
  }
});

test('G3-V4 «open ms-settings:display» opens Settings with the system association (urls, no app name), and its window is the task window', async () => {
  const settings = w(70, 4400, 'ApplicationFrameHost.exe', 'Impostazioni', undefined);
  const a = scena({ finestre: [CHAT], lancia: (x) => (x.urls?.[0]?.startsWith('ms-settings:') ? { pid: null, ritardo: 1, windows: [settings] } : null) });
  const g = await compito(a, { testo: 'apri la pagina schermo delle impostazioni', risposte: [{ actions: [{ type: 'open', url: 'ms-settings:display' }] }, PREMI, FINE] });
  assert.deepEqual(a.lanci, [{ urls: ['ms-settings:display'] }]);
  assert.ok(a.letture.includes(70), `Settings was not read: ${a.letture}`);
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['p70']);
  assert.ok(!g.domande.some((d) => davanti.test(d) || /fuori dai luoghi/u.test(d)), JSON.stringify(g.domande)); // V5: one card: Settings is the task's own window
});

test('G3-V4 «apri le impostazioni di Windows»: TALOS opens Settings itself (ms-settings:), one card', async () => {
  const a = scena({ finestre: [CHAT], lancia: (x) => (x.urls?.[0] === 'ms-settings:' ? { pid: null, windows: [w(71, 4400, 'SystemSettings.exe', 'Impostazioni')] } : null) });
  const g = await compito(a, { testo: 'apri le impostazioni di Windows e vai alla pagina Schermo', risposte: [PREMI, FINE] });
  assert.deepEqual(a.lanci, [{ urls: ['ms-settings:'] }]);
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['p71']);
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
});

for (const link of ['search-ms:query=password', 'shell:startup', 'mailto:x@example.com', 'ms-settings:display?x=1']) {
  test(`G3-V4 «open ${link}» is refused with a readable reason, nothing is launched`, async () => {
    const a = scena({ finestre: [CHAT] });
    const g = await compito(a, { testo: 'apri le impostazioni', risposte: [{ actions: [{ type: 'open', url: link }] }, FINE] });
    assert.deepEqual(a.lanci, []);
    assert.match(g.prompt[1] ?? '', /TALOS does not open "[a-z-]+:" links/u, g.prompt[1]);
  });
}

// ---------------- V5: at most one card per normal task ----------------
test('G3-V5 a second start of the SAME task in the SAME turn: no second task card, and it goes on in the window the first start opened', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  const ospite = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1], percorsoProgramma: () => null });
  const testo = 'apri il blocco note e scrivi ciao';
  const g1 = await compito(a, { testo, risposte: [{ done: { success: false, note: 'stopped' } }], ospite });
  const g2 = await compito(a, { testo, risposte: [SCRIVI, FINE], ospite });
  assert.equal(g1.carte.length, 1);
  assert.equal(g2.carte.length, 0, JSON.stringify(g2.domande));
  assert.equal(a.lanci.length, 1, 'a second window was opened');
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['t801']);
  // a NEW turn (another run) is a new task: the card again, and the window left by the other task is not its own (V6)
  const g3 = await compito(a, { testo, risposte: [SCRIVI, FINE], ospite, giroId: 'run-2' });
  assert.equal(g3.carte.length, 1);
  assert.equal(a.lanci.length, 2, 'the new task did not open its own window');
  // other words in the same turn: the card again
  const g4 = await compito(a, { testo: 'apri il blocco note e scrivi addio', risposte: [FINE], ospite, giroId: 'run-2' });
  assert.equal(g4.carte.length, 1);
});

test('G3-V5 no turn id (CLI, old callers): every start asks its card, as before', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  const ospite = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1], percorsoProgramma: () => null });
  await compito(a, { testo: 'apri il blocco note', risposte: [FINE], ospite, giroId: null });
  const g = await compito(a, { testo: 'apri il blocco note', risposte: [FINE], ospite, giroId: null });
  assert.equal(g.carte.length, 1);
});

test('G3-V5 «ask_person» with no window of the task read: no «TALOS needs you» card, the model reads why', async () => {
  const a = scena({ finestre: [CHAT], lancia: null });
  const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'ask_person', reason: 'I cannot read the window' }] }, FINE] });
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
  assert.match(g.prompt[1] ?? '', /no window of this task is on the screen, so there is nothing to show the person/u);
});

test('G3-V5 «ask_person» on a window of the task that IS read still asks the person (a captcha, a login)', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'ask_person', reason: 'log in please' }] }, FINE] });
  assert.ok(g.domande.some((d) => /ha bisogno di te/u.test(d)), JSON.stringify(g.domande));
});

// ---------------- V6 / R8: only windows of this task, or the one the card gives ----------------
test('G3-V6 a task that names no program works only in the window the card names (and says so); nothing before the yes', async () => {
  const a = scena({ finestre: [CHAT, w(500, 77, 'calc.exe', 'Calcolatrice', 10)] });
  const g = await compito(a, { testo: 'premi il pulsante OK', risposte: [PREMI, FINE] });
  assert.equal(g.carte.length, 1);
  assert.match(g.domande[0], /Lavora solo nella finestra davanti: "Calcolatrice" \(calc\)\./u);
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['p500']);
  const b = scena({ finestre: [CHAT, w(500, 77, 'calc.exe', 'Calcolatrice', 10)] });
  await compito(b, { testo: 'premi il pulsante OK', risposte: [PREMI, FINE], scelta: 'Ferma' });
  assert.deepEqual(b.letture, []);
});

test('G3-V6 Full access (no card): a task with no program takes no window that was already there', async () => {
  const a = scena({ finestre: [CHAT, w(500, 77, 'explorer.exe', 'C:\\T\\prova', 10)] });
  await compito(a, { testo: 'scrivi ciao', risposte: [SCRIVI, FINE], livello: 'accesso-pieno' });
  assert.deepEqual(a.letture, []);
  assert.deepEqual(a.azioni, []);
});

// ---------------- R3: the front is checked again right before bring_to_front; the task window minimized ----------------
/* Giro 3b (v2877): Word della persona che compare subito dopo un'azione non si distingue da un Word aperto dal compito (compiti 21-23
   del banco): la carta lo nomina e ha tre scelte. Qui la persona l'ha aperto lei e sceglie «Torna alla finestra del compito»: la carta
   prima di ogni bring_to_front, poi il Blocco note del compito davanti e l'azione lì; Word mai letto, mai toccato. */
test('G3-R3 a person\'s window comes in front after the read: the card BEFORE any bring_to_front, then the action goes', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  let messa = false;
  const scelte = [];
  const torna = (q) => {
    if (!/si è aperta una finestra nuova/u.test(q.question)) return 'Consenti';
    scelte.push(q.options.map((o) => o.label));
    return 'Torna alla finestra del compito';
  };
  const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', scelta: torna, risposte: [() => { if (!messa) { messa = true; a.finestre.push(w(779, 57, 'winword.exe', 'Lettera - Word', 99, { bounds: { x: 600, y: 400, width: 300, height: 200 } })); } return SCRIVI; }, SCRIVI, SCRIVI, FINE] }); // the second answer meets the card, the third acts
  assert.equal(g.domande.filter((q) => /Lettera - Word/u.test(q)).length, 1, JSON.stringify(g.domande));
  assert.deepEqual(scelte, [['Consenti', 'Torna alla finestra del compito', 'Ferma']]);
  assert.ok(!a.letture.includes(779), `the person's Word was read: ${a.letture}`);
  assert.ok(!a.linea.some((x) => x.nome === 'bring_to_front' && x.argomenti.window_id === 779));
  const iFront = a.linea.findIndex((x) => x.nome === 'bring_to_front');
  const iCarta = a.linea.findIndex((x) => x.carta && davanti.test(x.carta));
  assert.ok(iCarta >= 0 && iCarta < iFront, `card ${iCarta}, front ${iFront}: ${JSON.stringify(g.domande)}`);
  assert.ok(!a.letture.includes(777));
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['t801']);
});

test('G3-R3 the task window minimized while the person works in another window: the card first, then it comes back and is read', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  let n = 0;
  const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [() => { n += 1; if (n === 1) { const f = a.finestre.find((x) => x.window_id === 801); Object.assign(f, { minimized: true, is_on_screen: false }); a.finestre.push(w(778, 56, 'winword.exe', 'Lettera - Word', 99)); } return SCRIVI; }, SCRIVI, SCRIVI, FINE] });
  const iFront = a.linea.findIndex((x) => x.nome === 'bring_to_front' && x.argomenti.window_id === 801);
  const iCarta = a.linea.findIndex((x) => x.carta && davanti.test(x.carta));
  assert.ok(iCarta >= 0 && iCarta < iFront, `card ${iCarta}, front ${iFront}: ${JSON.stringify(g.domande)}`);
  assert.ok(!a.letture.includes(778));
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['t801']);
});

test('G3-R3 «Ferma» on that card: the minimized task window is not brought back', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  let n = 0;
  await compito(a, { testo: 'apri il blocco note e scrivi ciao', scelta: (q) => (davanti.test(q.question) ? 'Ferma' : 'Consenti'),
    risposte: [() => { n += 1; if (n === 1) { Object.assign(a.finestre.find((x) => x.window_id === 801), { minimized: true, is_on_screen: false }); a.finestre.push(w(778, 56, 'winword.exe', 'Lettera - Word', 99)); } return SCRIVI; }, SCRIVI, FINE] });
  assert.ok(!a.linea.some((x) => x.nome === 'bring_to_front' && x.argomenti.window_id === 801));
  assert.deepEqual(a.azioni, []);
});

// ---------------- Full access: the hand stops the task while TALOS brings its window in front ----------------
test('G3-AP Full access: the person types in another window while TALOS brings its window in front ⇒ stop before any input', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  const vera = a.chiama.bind(a);
  let dopo = false;
  a.chiama = async (nome, argomenti) => { const r = await vera(nome, argomenti); if (nome === 'bring_to_front') dopo = true; return r; };
  // the simulated input of the person: a keystroke after bring_to_front, outside the helper's own 300 ms margin and the 1.5 s start margin
  const sensoreInput = { ultimoInput: async () => (dopo ? Date.now() + 2000 : 1) };
  const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [SCRIVI, FINE], livello: 'accesso-pieno', sensoreInput, scelta: 'Ferma' });
  assert.deepEqual(a.azioni, [], 'an input went after the person typed');
  assert.equal(g.carte.length, 1);
  assert.match(g.carte[0].domanda, /pausa/iu);
  assert.equal(g.esito.outcome, 'cancelled');
});

test('G3-AP Full access: the person already typing before TALOS acts ⇒ no bring_to_front at all', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
  let letto = false;
  const vera = a.chiama.bind(a);
  a.chiama = async (nome, argomenti) => { const r = await vera(nome, argomenti); if (nome === 'get_window_state' && argomenti.include_accessibility_tree !== false) letto = true; return r; };
  const sensoreInput = { ultimoInput: async () => (letto ? Date.now() + 5000 : 1) };
  await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [SCRIVI, FINE], livello: 'accesso-pieno', sensoreInput });
  assert.ok(!a.linea.some((x) => x.nome === 'bring_to_front'));
  assert.deepEqual(a.azioni, []);
});

// ---------------- BASSE: places with port and path, no «always» outside the web, the user folder, the bar after Enter ----------------
test('G3-RV2-4 the place names: port, path, literal comparison', () => {
  assert.equal(dominioCanonico('http://localhost:3000'), 'http://localhost:3000');
  assert.equal(dominioCanonico('http://192.168.1.1:8080'), 'http://192.168.1.1:8080');
  assert.equal(dominioCanonico('http://192.168.1.1'), null); // a dotted host has the scheme only with a port
  assert.equal(dominioCanonico('file:///c:/lavoro/report.html'), 'file:///c:/lavoro/report.html');
  assert.ok(!dominioSotto('http://localhost:8080', 'http://localhost:3000'));
  assert.ok(!dominioSotto('file:///c:/users/mario/appdata/local/google/chrome/user%20data/default/login%20data', 'file:///c:/lavoro/report.html'));
  assert.ok(!dominioSotto('chrome://settings/passwords', 'chrome://settings/appearance'));
});

test('G3-RV2-4 a file:// or chrome:// place: the card has no «Always allow», and nothing is saved even if asked', async () => {
  const cartella = await mkdtemp(join(tmpdir(), 'cu-giro3-'));
  try {
    const registro = creaRegistroLuoghi({ file: join(cartella, 'luoghi.json') });
    const a = scena({ finestre: [CHAT], lancia: nuovaChrome() });
    let n = 0;
    const g = await compito(a, { testo: 'apri chrome e cerca gattini su youtube.com', registroLuoghi: registro, scelta: 'Consenti sempre',
      risposte: [() => { n += 1; if (n === 1) a.finestre.find((x) => x.window_id === 901).barra = 'file:///C:/lavoro/(bozza) report.html'; return PREMI; }, PREMI, FINE] });
    const carta = g.carte.find((c) => /fuori dai luoghi/u.test(c.domanda));
    assert.ok(carta, JSON.stringify(g.domande));
    assert.match(carta.domanda, /"file:\/\/\/c:\/lavoro\/%28bozza%29%20report\.html"/u);
    assert.deepEqual(carta.opzioni, ['Consenti', 'Ferma']);
    assert.ok(!(await registro.perIlCiclo()).domini.some((d) => d.startsWith('file:')), 'file:// was remembered');
  } finally { await rimuoviCartellaDiProvaAttesa(cartella); }
});

test('G3-V5-mutant a dotless host with a port is a loaded place (intranet:8080)', async () => {
  const a = scena({ finestre: [CHAT], lancia: nuovaChrome() });
  let n = 0;
  const g = await compito(a, { testo: 'apri chrome e cerca gattini su youtube.com', risposte: [() => { n += 1; if (n === 1) a.finestre.find((x) => x.window_id === 901).barra = 'intranet:8080'; return PREMI; }, PREMI, FINE] });
  assert.ok(g.domande.some((d) => d.includes('"http://intranet:8080"')), JSON.stringify(g.domande));
});

for (const [nome, a_capo] of [['CR LF', '\r\n'], ['CR', '\r'], ['LF', '\n']]) {
  test(`G3-V4-mutant a type into the bar ending with ${nome} is an Enter: the next step reads the new site`, async () => {
    const a = scena({ finestre: [CHAT], lancia: (x) => (lancia(/chrome/iu)(x) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Esempio - Google Chrome', undefined, { barra: 'example.com/' })] } : null) });
    const g = await compito(a, { testo: 'apri chrome su example.com e poi youtube.com', risposte: [{ actions: [{ type: 'type', ref: 'e0', text: `youtube.com${a_capo}` }] }, FINE] });
    assert.match(g.prompt[1] ?? '', /site youtube\.com/u, g.prompt[1]);
  });
}

test('G3-RV2-5 the user folder: a space in the name, the end of the message, the forward slash', async () => {
  for (const messaggio of ['failed at C:\\Users\\Mario Rossi\\AppData\\x.dll', 'cannot open c:/users/Anna Maria De Luca/Desktop', 'no profile C:\\Users\\Rossi']) {
    const a = scena({ finestre: [CHAT], lancia: nuovoNotepad() });
    const vera = a.chiama.bind(a);
    a.chiama = async (nome, argomenti) => (nome === 'type_text' ? { ok: false, dati: { code: 'type_text_incomplete' }, immagine: null, errore: messaggio } : vera(nome, argomenti));
    const g = await compito(a, { testo: 'apri il blocco note e scrivi ciao', risposte: [SCRIVI, FINE] });
    assert.ok(!/Rossi|Anna|Luca|Mario/u.test(g.prompt[1] ?? ''), g.prompt[1]);
    assert.match(g.prompt[1] ?? '', /aiutante-errore type_text_incomplete/u);
  }
});

// ---------------- V12-V14: the PNG filters and sizes of the screenshot comparison ----------------
function pngFiltrato(larghezza, altezza, pixel, filtro) {
  const riga = larghezza * 3; const grezzi = Buffer.alloc(altezza * (riga + 1));
  for (let y = 0; y < altezza; y += 1) {
    grezzi[y * (riga + 1)] = filtro;
    for (let i = 0; i < riga; i += 1) {
      const x = pixel[y * riga + i];
      const a = i >= 3 ? pixel[y * riga + i - 3] : 0; const b = y > 0 ? pixel[(y - 1) * riga + i] : 0; const c = y > 0 && i >= 3 ? pixel[(y - 1) * riga + i - 3] : 0;
      let pred = 0;
      if (filtro === 1) pred = a; else if (filtro === 2) pred = b; else if (filtro === 3) pred = (a + b) >> 1;
      else if (filtro === 4) { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); pred = pa <= pb && pa <= pc ? a : (pb <= pc ? b : c); }
      grezzi[y * (riga + 1) + 1 + i] = (x - pred) & 0xff;
    }
  }
  const pezzo = (nome, dati) => { const l = Buffer.alloc(4); l.writeUInt32BE(dati.length); return Buffer.concat([l, Buffer.from(nome, 'latin1'), dati, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(larghezza, 0); ihdr.writeUInt32BE(altezza, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pezzo('IHDR', ihdr), pezzo('IDAT', deflateSync(grezzi)), pezzo('IEND', Buffer.alloc(0))]);
}
// pixels that make every Paeth tie and every Average rounding matter: a deterministic noise
const rumore = (larghezza, altezza) => { const p = Buffer.alloc(larghezza * altezza * 3); let s = 12345; for (let i = 0; i < p.length; i += 1) { s = (s * 1103515245 + 12345) & 0x7fffffff; p[i] = (s >> 16) & 0xff; } return p; };
for (const [nome, filtro] of [['None', 0], ['Sub', 1], ['Up', 2], ['Average', 3], ['Paeth', 4]]) {
  test(`G3-V12/V13 the PNG ${nome} filter decodes to the exact pixels`, () => {
    const pixel = rumore(40, 30);
    const d = pixelDaPng(pngFiltrato(40, 30, pixel, filtro));
    assert.ok(d, 'not decoded');
    assert.ok(d.dati.equals(pixel), `${nome}: wrong pixels`);
  });
}
test('G3-V12 Paeth ties: flat areas and steps (pa = pb = pc) decode exactly', () => {
  const pixel = Buffer.alloc(20 * 10 * 3);
  for (let y = 0; y < 10; y += 1) for (let x = 0; x < 20; x += 1) pixel.fill(x < 10 ? 50 : 200, (y * 20 + x) * 3, (y * 20 + x) * 3 + 3);
  pixel[(5 * 20 + 3) * 3] = 7;
  assert.ok(pixelDaPng(pngFiltrato(20, 10, pixel, 4)).dati.equals(pixel));
});
test('G3-V14 two screenshots of different sizes are never the same screen; the same pixels with another filter are', () => {
  const p = rumore(40, 30);
  const uno = pngFiltrato(40, 30, p, 4).toString('base64');
  assert.equal(schermateUguali(uno, pngFiltrato(40, 30, p, 3).toString('base64')), true);
  const largo = Buffer.alloc(41 * 30 * 3, 0xff); const stretto = Buffer.alloc(40 * 30 * 3, 0xff);
  assert.equal(schermateUguali(pngFiltrato(41, 30, largo, 0).toString('base64'), pngFiltrato(40, 30, stretto, 0).toString('base64')), false);
  assert.equal(schermateUguali(pngFiltrato(40, 31, Buffer.alloc(40 * 31 * 3, 0xff), 0).toString('base64'), pngFiltrato(40, 30, stretto, 0).toString('base64')), false);
});

// ---------------- Rule 17, measured: cards per task on 10 typical tasks ----------------
const TIPICI = [
  ['Chrome → YouTube → kittens', 'apri chrome e cerca gattini su youtube.com', nuovaChrome(), PREMI],
  ['a site only (no browser named)', 'cerca le previsioni su meteo.it', nuovaChrome(), PREMI],
  ['Notepad: write', 'apri il blocco note e scrivi ciao', nuovoNotepad(), SCRIVI],
  ['Notepad: write and save', 'apri il blocco note, scrivi prova e salva', nuovoNotepad(), { actions: [{ type: 'type', ref: 'e1', text: 'prova' }, { type: 'keys', ref: 'e1', keys: 'ctrl+s' }] }],
  ['File Explorer', 'apri esplora file', (x) => (lancia(/explorer/iu)(x) ? { pid: 3000, windows: [w(20, 3000, 'explorer.exe', 'Esplora file')] } : null), PREMI],
  ['Windows Settings', 'apri le impostazioni di windows e vai a schermo', (x) => (x.urls?.[0] === 'ms-settings:' ? { windows: [w(71, 4400, 'SystemSettings.exe', 'Impostazioni')] } : null), PREMI],
  ['Calculator', 'apri la calcolatrice e premi 7', (x) => (x.name === 'calculatorapp' ? { pid: 66, windows: [w(72, 66, 'CalculatorApp.exe', 'Calcolatrice')] } : null), PREMI],
  ['Edge on a site', 'apri edge su wikipedia.org', (x) => (lancia(/edge/iu)(x) ? { pid: 67, windows: [w(73, 67, 'msedge.exe', 'Wikipedia', undefined, { barra: 'wikipedia.org/' })] } : null), PREMI],
  ['Chrome, two steps', 'apri chrome e cerca gattini su youtube.com', nuovaChrome(), PREMI, PREMI],
  ['the window in front (no program named)', 'premi il pulsante OK', null, PREMI],
];
test('G3-R17 rule 17 measured on 10 typical tasks: 1 card each in Normal (the task card), 0 in Full access; a restart in the same turn 0', async () => {
  const tabella = [];
  for (const [nome, testo, lancia, ...passi] of TIPICI) {
    const riga = { nome };
    for (const livello of ['scrittura-progetto', 'accesso-pieno']) {
      const a = scena({ finestre: [DESKTOP, CHROME_DELLA_PERSONA, NOTE_DELLA_PERSONA, w(500, 77, 'calc.exe', 'Calcolatrice', 46), CHAT], lancia });
      const g = await compito(a, { testo, risposte: [...passi, FINE], livello });
      riga[livello === 'accesso-pieno' ? 'pieno' : 'normale'] = g.carte.length;
      if (livello !== 'accesso-pieno') riga.personaLetta = a.letture.some((id) => [900, 777].includes(id));
    }
    const a2 = scena({ finestre: [CHAT], lancia });
    const ospite = creaOspiteComputerUse({ aiutante: a2, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1], percorsoProgramma: () => null });
    await compito(a2, { testo, risposte: [{ done: { success: false, note: 'stop' } }], ospite });
    riga.riavvio = (await compito(a2, { testo, risposte: [...passi, FINE], ospite })).carte.length;
    tabella.push(riga);
  }
  console.log(`rule 17 table\n${tabella.map((r) => `${r.nome} | normal ${r.normale} | full ${r.pieno} | restart ${r.riavvio} | person's window read ${r.personaLetta}`).join('\n')}`);
  for (const r of tabella) {
    assert.equal(r.normale, 1, `${r.nome}: ${r.normale} cards`);
    assert.equal(r.pieno, 0, `${r.nome}: ${r.pieno} cards in full access`);
    assert.equal(r.riavvio, 0, `${r.nome}: ${r.riavvio} cards on the restart`);
    assert.equal(r.personaLetta, false, `${r.nome}: the person's window was read`);
  }
});

// Windows paths built from forward slashes (a backslash in this source would be an escape)
const win = (p) => p.split('/').join(String.fromCharCode(92));
const CHROME_EXE = win('C:/Program Files/Google/Chrome/Application/chrome.exe');
test('G3-V2 with the executable on disk the launch goes by full PATH (cua-driver then skips the Start menu lookup); the new-window flag and the site follow', async () => {
  const a = scena({ finestre: [CHROME_DELLA_PERSONA, CHAT], lancia: nuovaChrome() });
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1],
    percorsoProgramma: (nome) => (nome === 'chrome' ? CHROME_EXE : null) });
  await compito(a, { testo: 'apri chrome e cerca gattini su youtube.com', risposte: [PREMI, FINE], ospite: fn });
  assert.deepEqual(a.lanci, [{ path: CHROME_EXE, additional_arguments: ['--new-window', 'https://youtube.com/'] }]);
  assert.ok(!a.letture.includes(900));
});

test('G3-V2 the known executables: Program Files, then the other places; nothing outside a drive path', () => {
  const esiste = (p) => p === CHROME_EXE;
  assert.equal(percorsoNotoDi('chrome', { ambiente: { ProgramFiles: win('C:/Program Files/') }, esiste }), CHROME_EXE);
  assert.equal(percorsoNotoDi('chrome.exe', { ambiente: { ProgramFiles: win('C:/Program Files') }, esiste }), CHROME_EXE);
  assert.equal(percorsoNotoDi('chrome', { ambiente: { 'ProgramFiles(x86)': win('C:/Program Files (x86)'), LOCALAPPDATA: win('C:/Users/x/AppData/Local') },
    esiste: (p) => p === win('C:/Users/x/AppData/Local/Google/Chrome/Application/chrome.exe') }), win('C:/Users/x/AppData/Local/Google/Chrome/Application/chrome.exe'));
  assert.equal(percorsoNotoDi('notepad', { ambiente: { SystemRoot: win('C:/Windows') }, esiste: (p) => p === win('C:/Windows/System32/notepad.exe') }), win('C:/Windows/System32/notepad.exe'));
  assert.equal(percorsoNotoDi('chrome', { ambiente: { ProgramFiles: win('//server/share') }, esiste: () => true }), null);
  assert.equal(percorsoNotoDi('spotify', { ambiente: { ProgramFiles: win('C:/Program Files') }, esiste: () => true }), null);
  assert.equal(percorsoNotoDi('chrome', { ambiente: {}, esiste: () => true }), null);
  assert.equal(percorsoNotoDi('chrome', { ambiente: { ProgramFiles: win('C:/Program Files') }, esiste: () => { throw new Error('disk'); } }), null);
});

test('G3-V4 the Settings window shows up only after another action of the task: still the task window (a late window of a program the task opened)', async () => {
  const settings = w(70, 4400, 'ApplicationFrameHost.exe', 'Impostazioni');
  const a = scena({ finestre: [CHAT], lancia: (x, s) => {
    if (x.urls?.[0]?.startsWith('ms-settings:')) return { pid: null, windows: [] }; // the broker opens it later
    s.finestre.push({ ...settings, z_index: 60 }); return null; // a second, failed launch: meanwhile Settings appears
  } });
  const g = await compito(a, { testo: 'apri la pagina schermo delle impostazioni',
    risposte: [{ actions: [{ type: 'open', url: 'ms-settings:display' }] }, { actions: [{ type: 'open', app: 'notepad' }] }, PREMI, FINE] });
  assert.ok(a.letture.includes(70), `Settings was not read: ${a.letture}`);
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['p70']);
  assert.ok(!g.domande.some((d) => davanti.test(d) || /fuori dai luoghi/u.test(d)), JSON.stringify(g.domande));
});
