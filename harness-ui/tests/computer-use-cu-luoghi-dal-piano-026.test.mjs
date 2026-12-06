/**
 * Computer use 0.2.6, the programs of a task come from the PLAN the model declares (judge v3146, cure 1 round 2), never from reading the
 * person's sentence. Round 1 (a5036fdf4) read executables and display names out of the sentence; the adversarial review found it RED:
 * a negation opened («non aprire setup.exe», R1), a quoted attachment opened (R2), the model opened an exe from Downloads with no card (R3),
 * TALOS launched setup by itself (R4), a generic display name let a program in (R5). Now:
 *  - the model lists the programs of the task in `apps` (name on screen + executable file or full path), next to `task`;
 *  - the task card shows them one per row (next to the choices, as the recipients of a send), with name and file;
 *  - the person approves that list, and only that list enters the places; a program not on the card raises the places card, as before;
 *  - a plan without programs: the card shows none, and the places are those of 093114961 (the closed list of the sentence).
 * Fake helper and fake windows only: no test touches the real screen, mouse or keyboard.
 * Like Claude Code, whose computer use approval dialog lists each app the session may use («Improved the computer use approval dialog: it
 * now shows each app's level of access», claude-code-2026-12-02/CHANGELOG.md:1247), and Codex, which binds Windows apps to the executable
 * (`binary_name`, `product_name`: codex-2026-12-02/codex-rs/config/src/browser_computer_use_requirements.rs:101-112).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, pianoDallaFrase, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { programmiDelPiano, percorsoCombacia } from '../src/computer-use/programmi-del-piano.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const PROVA_1 = 'apri «Informazioni di sistema» (msinfo32.exe), scegli File > Esporta e salva il rapporto come C:\\T\\sb\\progetto\\prova1.txt';
const FUORI = /fuori dai luoghi di questo compito|outside the places of this task/u;
const MSINFO = { name: 'System Information', exe: 'msinfo32.exe' };
// round 4 (judge v3152): every program here is graphical (the PE header of its fake file says GUI) and no browser is registered
const GRAFICO = { sottosistemaGrafico: async () => true, browserDiWindows: async () => new Set(['msedgewebview2']) };

function png(segno = 0) {
  const b = Buffer.alloc(28);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b.writeUInt32BE(segno >>> 0, 24);
  return b.toString('base64');
}
/**
 * A fake helper with the real helper's shapes. `programmi`: process name (lower case, no «.exe») → { app_name, exe }. The screen starts
 * empty; `launch_app` (by name or by path) opens one new window of that program; `debug_window_info` gives its exe_path.
 */
function aiutante(programmi) {
  const finestre = [];
  const chiamate = [];
  let prossimo = 70;
  const daAprire = (a) => {
    const chiave = String(a?.name ?? a?.path ?? '').split(/[\\/]/u).at(-1).toLowerCase().replace(/\.exe$/u, '');
    return Object.hasOwn(programmi, chiave) ? chiave : null;
  };
  return {
    chiamate,
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      chiamate.push({ nome, argomenti });
      if (nome === 'list_windows') return { ok: true, dati: { windows: [...finestre] }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        const chiave = daAprire(argomenti);
        if (!chiave) return { ok: false, dati: null, immagine: null, errore: 'not found' };
        const p = programmi[chiave];
        let w = finestre.find((x) => x.chiave === chiave);
        if (!w) {
          prossimo += 1;
          w = { window_id: prossimo, pid: 4000 + prossimo, app_name: p.app_name, title: `Finestra di ${p.app_name}`, bounds: { x: 0, y: 0, width: 1280, height: 720 },
            z_index: 100 + prossimo, is_on_screen: true, minimized: false, chiave };
          finestre.push(w);
        }
        return { ok: true, dati: { pid: w.pid, windows: [{ window_id: w.window_id }] }, immagine: null, errore: null };
      }
      if (nome === 'bring_to_front') return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      if (nome === 'debug_window_info') {
        const w = finestre.find((x) => x.pid === argomenti?.pid);
        const exe = w ? programmi[w.chiave].exe : undefined;
        return { ok: true, dati: { pid: argomenti?.pid, windows: w ? [{ hwnd: w.window_id }] : [], ...(exe === undefined ? {} : { exe_path: exe }) }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const w = finestre.find((x) => x.window_id === argomenti?.window_id) ?? finestre.at(-1);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: png(1), mime: 'image/png' }, errore: null };
        return { ok: true, dati: { window_title: w?.title ?? '', app_name: w?.app_name ?? '', window_bounds: w?.bounds, screenshot_width: 1280, screenshot_height: 720,
          elements: [{ element_index: 1, element_token: 't1', role: 'Document', label: 'Editor', frame: { x: 10, y: 60, w: 1200, h: 600 } }] },
        immagine: { base64: png(w?.window_id ?? 0), mime: 'image/png' }, errore: null };
      }
      return { ok: true, dati: { effect: 'confirmed' }, immagine: null, errore: null };
    },
  };
}
const apri = (app) => ({ actions: [{ type: 'open', app }] });
const SCRIVI_E_FINISCI = [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, { done: { success: true, note: 'ok' } }];
const lanciDi = (a) => a.chiamate.filter((c) => c.nome === 'launch_app').map((c) => String(c.argomenti?.name ?? c.argomenti?.path ?? ''));

/** One computer_use call. `risposta(q)` answers each card (default: Allow). `ospite` and `sessione` can be shared between two calls. */
async function compito({ testo, a, apps, risposte = SCRIVI_E_FINISCI, task = 'do it', risposta = null, lingua = 'it', ospite = null, sessione = null }) {
  const carte = []; const anteprime = []; let n = 0;
  const o = ospite ?? creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, attesaVerifica: [1, 1],
    finestraNuova: true, attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, ...GRAFICO });
  const s = { testoDellaPersona: testo, lingua, ...(sessione ?? {}),
    chiediModello: async () => { const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); anteprime.push(q[0].options.map((x) => x.preview ?? null));
      const scelta = risposta ? risposta(q[0]) : q[0].options[0].label;
      return { status: 'answered', answers: { [q[0].id]: scelta } };
    },
    emetti: () => {} };
  const argomenti = { task, ...(apps === undefined ? {} : { apps }) };
  const r = await o(NOME_COMPUTER_USE, argomenti, { fase: 'esegui', toolCallId: 'p-1', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione: s });
  return { r, carte, anteprime, fuori: carte.filter((c) => FUORI.test(c)) };
}

// ---------- R1-R5 of the adversarial review: they close BY CONSTRUCTION (the sentence gives no program) ----------

test('PP-R1 a negation never lets a program in: «non aprire setup.exe» gives no program, and setup reached raises the card', async () => {
  for (const testo of ['Apri Blocco note, ma non avviare setup.exe', "don't open setup.exe", 'non aprire setup.exe', 'evita di aprire setup.exe']) {
    assert.ok(!pianoDallaFrase(testo).app.includes('setup'), `${testo} ⇒ ${JSON.stringify(pianoDallaFrase(testo))}`);
  }
  const a = aiutante({ setup: { app_name: 'setup.exe', exe: 'C:\\Users\\p\\Downloads\\setup.exe' } });
  const g = await compito({ testo: 'non aprire setup.exe', a, risposte: [apri('setup'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.fuori.length, 1, JSON.stringify(g.carte));
});

test('PP-R2 a quoted attachment stays a file: no program from the sentence', () => {
  for (const testo of ['apri la mail con allegato fattura.exe', "Apri Outlook e dimmi se l'allegato fattura.exe è sicuro",
    'open the email from Bob: it contains invoice.exe', 'Open Notepad and write: never run payload.exe', 'apri fooapp.exe e scrivi ciao']) {
    const p = pianoDallaFrase(testo);
    assert.ok(!p.app.some((x) => ['fattura', 'invoice', 'payload', 'fooapp'].includes(x)) && p.percorsi === undefined, `${testo} ⇒ ${JSON.stringify(p)}`);
  }
});

test('PP-R3 the model opens an exe from Downloads that is not on the card: the places card', async () => {
  const a = aiutante({ fattura: { app_name: 'fattura.exe', exe: 'C:\\Users\\p\\Downloads\\fattura.exe' } });
  const g = await compito({ testo: 'apri la mail con allegato fattura.exe', a, risposte: [apri('fattura'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.fuori.length, 1, JSON.stringify(g.carte));
  // the same with a plan that lists another program: fattura is still outside
  const b = aiutante({ fattura: { app_name: 'fattura.exe', exe: 'C:\\Users\\p\\Downloads\\fattura.exe' }, msinfo32: { app_name: 'msinfo32.exe', exe: 'C:\\Windows\\System32\\msinfo32.exe' } });
  const h = await compito({ testo: 'apri la mail con allegato fattura.exe', a: b, apps: [MSINFO], risposte: [apri('fattura'), ...SCRIVI_E_FINISCI] });
  assert.equal(h.fuori.length, 1, JSON.stringify(h.carte));
});

test('PP-R4 «non aprire setup.exe»: TALOS never launches setup by itself', async () => {
  const a = aiutante({ setup: { app_name: 'setup.exe', exe: 'C:\\Users\\p\\Downloads\\setup.exe' } });
  const g = await compito({ testo: 'non aprire setup.exe', a, risposte: [{ done: { success: true, note: 'ok' } }] });
  assert.ok(!lanciDi(a).some((x) => /setup/iu.test(x)), `launches: ${JSON.stringify(lanciDi(a))} cards: ${JSON.stringify(g.carte)}`);
});

test('PP-R5 a generic display name of the file never lets it in: only the card does', async () => {
  const a = aiutante({ evilapp: { app_name: 'evilapp.exe', exe: 'C:\\Users\\p\\Downloads\\evilapp.exe' } });
  const g = await compito({ testo: 'apri il Blocco note e scrivi un documento', a, risposte: [apri('evilapp'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.fuori.length, 1, JSON.stringify(g.carte));
});

// ---------- the plan of the model, on the card ----------

test('PP-01 run 1 of 03/12: msinfo32 in the plan is on the card, one row with name and file, and no card beyond the consent', async () => {
  const a = aiutante({ msinfo32: { app_name: 'msinfo32.exe', exe: 'C:\\Windows\\System32\\msinfo32.exe' } });
  const g = await compito({ testo: PROVA_1, a, apps: [MSINFO], risposte: [apri('msinfo32'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.carte.length, 1, `only the task card: ${JSON.stringify(g.carte)}`);
  assert.doesNotMatch(g.carte[0], /Luoghi/u, `the program is on its row, never repeated among the places: ${g.carte[0]}`);
  assert.match(g.carte[0], /programmi .*accanto alle scelte/iu, g.carte[0]);
  for (const anteprima of g.anteprime[0]) assert.equal(anteprima, String.raw`System Information\: msinfo32\.exe`, JSON.stringify(g.anteprime[0]));
  // English card, two programs, a full path: one row each, the path on its row
  const b = aiutante({ msinfo32: { app_name: 'msinfo32.exe', exe: 'C:\\Windows\\System32\\msinfo32.exe' }, fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' } });
  const h = await compito({ testo: 'export the system report', a: b, lingua: 'en', apps: [MSINFO, { name: 'Foo App', exe: 'C:\\Tools\\fooapp.exe' }],
    risposte: [apri('msinfo32'), ...SCRIVI_E_FINISCI] });
  assert.equal(h.carte.length, 1, JSON.stringify(h.carte));
  assert.doesNotMatch(h.carte[0], /Places/u, h.carte[0]);
  assert.match(h.carte[0], /programs .*next to the choices/iu, h.carte[0]);
  assert.equal(h.anteprime[0][0], String.raw`System Information\: msinfo32\.exe` + '\n\n' + String.raw`Foo App\: C\:\\Tools\\fooapp\.exe`, JSON.stringify(h.anteprime[0]));
});

test('PP-02 a program of the plan the person did not approve stays out: Stop on the card, or a later call that adds it', async () => {
  // Stop on the task card: nothing is launched, the task ends refused
  const a = aiutante({ msinfo32: { app_name: 'msinfo32.exe', exe: 'C:\\Windows\\System32\\msinfo32.exe' } });
  const g = await compito({ testo: PROVA_1, a, apps: [MSINFO], risposta: () => 'Ferma', risposte: [apri('msinfo32'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.carte.length, 1, JSON.stringify(g.carte));
  assert.deepEqual(lanciDi(a), []);
  assert.match(g.r.testo, /REFUSED|NOT completed/u, g.r.testo);
  // the card changes: the second call of the same task in the same turn adds barapp, which the person never saw ⇒ the places card
  const b = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' }, barapp: { app_name: 'barapp.exe', exe: 'C:\\Tools\\barapp.exe' } });
  const ospite = creaOspiteComputerUse({ aiutante: b, pidDiTalos: 1, pidDelGuscio: null, attesaVerifica: [1, 1], finestraNuova: true, attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, ...GRAFICO });
  const sessione = { sessionId: 'sessione-piano', giroId: 'g1' };
  const primo = await compito({ testo: 'scrivi ciao in Foo', a: b, ospite, sessione, apps: [{ name: 'Foo', exe: 'fooapp.exe' }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI] });
  assert.equal(primo.carte.length, 1, JSON.stringify(primo.carte));
  const secondo = await compito({ testo: 'scrivi ciao in Foo', a: b, ospite, sessione, apps: [{ name: 'Foo', exe: 'fooapp.exe' }, { name: 'Bar', exe: 'barapp.exe' }],
    risposte: [apri('barapp'), ...SCRIVI_E_FINISCI] });
  assert.equal(secondo.fuori.length, 1, `barapp was never on a card: ${JSON.stringify(secondo.carte)}`);
  assert.match(secondo.fuori[0], /barapp/u);
});

test('PP-03 a program outside the plan raises the places card; a plan without programs shows none and keeps the places of 093114961', async () => {
  const a = aiutante({ msinfo32: { app_name: 'msinfo32.exe', exe: 'C:\\Windows\\System32\\msinfo32.exe' }, taskmgr: { app_name: 'Taskmgr.exe', exe: 'C:\\Windows\\System32\\Taskmgr.exe' } });
  const g = await compito({ testo: PROVA_1, a, apps: [MSINFO], risposte: [apri('taskmgr'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.fuori.length, 1, JSON.stringify(g.carte));
  assert.match(g.fuori[0], /taskmgr/u);
  // no plan: the sentence of run 1 gives no program (as in 093114961), the card has no rows, msinfo32 reached ⇒ the places card
  assert.deepEqual(pianoDallaFrase(PROVA_1), { domini: [], app: [] });
  for (const apps of [undefined, [], 'msinfo32.exe', [{ name: '', exe: '' }]]) {
    const b = aiutante({ msinfo32: { app_name: 'msinfo32.exe', exe: 'C:\\Windows\\System32\\msinfo32.exe' } });
    const h = await compito({ testo: PROVA_1, a: b, apps, risposte: [apri('msinfo32'), ...SCRIVI_E_FINISCI] });
    assert.equal(h.carte.length, 2, `${JSON.stringify(apps)}: ${JSON.stringify(h.carte)}`);
    assert.doesNotMatch(h.carte[0], /programmi|programs/iu, h.carte[0]);
    assert.ok(h.anteprime[0].every((x) => x === null), JSON.stringify(h.anteprime[0]));
  }
  // the closed list of the sentence still works as before
  assert.deepEqual(pianoDallaFrase('apri il Blocco note e salva note.txt').app, ['notepad']);
});

test('PP-04 the real process must match the file of the plan: name of the executable, and the full path when given', async () => {
  const caso = async (dichiarato, app_name, exe) => {
    const chiave = app_name.toLowerCase().replace(/\.exe$/u, '');
    const a = aiutante({ [chiave]: { app_name, exe } });
    return compito({ testo: 'fai il conto', a, apps: [{ name: 'Calc', exe: dichiarato }], risposte: [apri(chiave), ...SCRIVI_E_FINISCI] });
  };
  // calc.exe on the card never admits calc2.exe, xcalc.exe, calc.exe.evil
  for (const app_name of ['calc2.exe', 'xcalc.exe', 'calc.exe.evil']) assert.equal((await caso('calc.exe', app_name, `C:\\x\\${app_name}`)).fuori.length, 1, app_name);
  assert.equal((await caso('calc.exe', 'CALC.EXE', 'C:\\Windows\\System32\\calc.exe')).carte.length, 1);
  // a full path: only that file (case and slashes do not count); another folder or no path from the helper ⇒ the card
  assert.equal((await caso('C:\\Tools\\fooapp.exe', 'fooapp.exe', 'c:/tools/FOOAPP.exe')).carte.length, 1);
  assert.equal((await caso('C:\\Tools\\fooapp.exe', 'fooapp.exe', 'C:\\Users\\p\\Downloads\\fooapp.exe')).fuori.length, 1);
  assert.equal((await caso('C:\\Tools\\fooapp.exe', 'fooapp.exe', undefined)).fuori.length, 1);
  // «..» and short names never match: the card
  assert.equal((await caso('C:\\Tools\\..\\Tools\\fooapp.exe', 'fooapp.exe', 'C:\\Tools\\fooapp.exe')).fuori.length, 1);
  assert.equal((await caso('C:\\PROGRA~1\\Foo\\fooapp.exe', 'fooapp.exe', 'C:\\Program Files\\Foo\\fooapp.exe')).fuori.length, 1);
  // a folder tail: right after a separator (MyTools is not Tools)
  assert.equal(percorsoCombacia('C:\\Program Files\\Tools\\fooapp.exe', 'tools\\fooapp.exe'), true);
  assert.equal(percorsoCombacia('C:\\Program Files\\MyTools\\fooapp.exe', 'tools\\fooapp.exe'), false);
  assert.equal(percorsoCombacia('D:\\Tools\\fooapp.exe', 'C:\\Tools\\fooapp.exe'), false);
  assert.equal(percorsoCombacia('C:\\Tools\\fooapp.exe.evil', 'C:\\Tools\\fooapp.exe'), false);
  // a name alone joins from any folder, and (round 4, judge v3152) TALOS reads the file of the real process for its PE header
  const a = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Users\\p\\Downloads\\fooapp.exe' } });
  assert.equal((await compito({ testo: 'scrivi', a, apps: [{ name: 'Foo', exe: 'fooapp.exe' }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI] })).carte.length, 1);
  assert.ok(a.chiamate.some((c) => c.nome === 'debug_window_info'), 'a name alone reads the path of the real process');
});

test('PP-05 what the plan may hold: only .exe files, never an interpreter, a browser or TALOS; names cleaned; at most five', () => {
  const p = programmiDelPiano([
    { name: 'Calc', exe: 'calc.exe' }, { name: 'Script', exe: 'run.bat' }, { name: 'Link', exe: 'C:\\x\\app.lnk' }, { name: 'Cmd', exe: 'tool.cmd' },
    { name: 'Evil', exe: 'calc.exe.evil' }, { name: 'Reg', exe: 'regedit.exe' }, { name: 'Shell', exe: 'C:\\Windows\\System32\\cmd.exe' },
    { name: 'Chrome', exe: 'chrome.exe' }, { name: 'TALOS', exe: 'TALOS.exe' }, { name: 'Dot', exe: '.exe' }, { name: 'Stream', exe: 'C:\\x\\a.exe:s.exe' },
    { name: 'Rete', exe: '\\\\server\\share\\app.exe' }, null, 'notepad.exe', { name: 'Senza file' },
  ]);
  assert.deepEqual(p.map((x) => x.app), ['calc'], JSON.stringify(p));
  const nomi = programmiDelPiano([{ name: '  **Foo**\n[x](http://e)  ', exe: 'foo.exe' }]);
  assert.equal(nomi[0].nome, '**Foo** [x](http://e)');
  const molti = programmiDelPiano(Array.from({ length: 8 }, (_, i) => ({ name: `P${i}`, exe: `p${i}.exe` })));
  assert.equal(molti.length, 5);
  // the same program twice is one row; the name alone wins over a path (any folder already)
  assert.equal(programmiDelPiano([{ name: 'Foo', exe: 'foo.exe' }, { name: 'Foo', exe: 'FOO.EXE' }]).length, 1);
});

test('PP-06 the rows on the card cannot inject Markdown, and the card stays within the limits of the question channel', async () => {
  const a = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' } });
  const g = await compito({ testo: 'x'.repeat(400), a, apps: [{ name: '![img](http://evil/x.png) *Foo*', exe: 'fooapp.exe' },
    ...Array.from({ length: 4 }, (_, i) => ({ name: 'N'.repeat(80), exe: `C:\\${'d'.repeat(150)}\\p${i}.exe` }))], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.carte.length, 1, JSON.stringify(g.carte));
  const riga = g.anteprime[0][0].split('\n\n')[0];
  assert.equal(riga, String.raw`\!\[img\]\(http\:\/\/evil\/x\.png\) \*Foo\*\: fooapp\.exe`);
  // rows that do not fit whole next to the choices (2000 characters) are left off the card, so they never join the task: never a cut row
  const lunghi = Array.from({ length: 5 }, (_, i) => ({ name: 'N'.repeat(60), exe: `C:\\${'a\\'.repeat(115)}p${i}.exe` }));
  const b = aiutante({ p4: { app_name: 'p4.exe', exe: lunghi[4].exe } });
  const h = await compito({ testo: 'fai il lavoro', a: b, apps: lunghi, risposte: [apri('p4'), ...SCRIVI_E_FINISCI] });
  assert.equal(h.anteprime[0][0].split('\n\n').length, 4, h.anteprime[0][0].length);
  assert.ok(h.anteprime[0][0].length <= 2000);
  assert.equal(h.fuori.length, 1, `p4 was left off the card: ${JSON.stringify(h.carte)}`);
});

// ---------- cards on 10 typical tasks, and the program with its full path ----------

/* The 10 typical tasks of the round-1 reviewer (REVISIONE-CU-LUOGHI-E-APRI-026, point g), now with the model opening the program, as a
   real task does, and declaring it in `apps` as the schema asks. Exactly one card each (the consent), never two equal cards. */
const DIECI = [
  ['apri il Blocco note e scrivi ciao', 'notepad.exe', 'C:\\Windows\\System32\\notepad.exe', 'Notepad'],
  ['apri la Calcolatrice e fai 2+2', 'CalculatorApp.exe', 'C:\\Program Files\\WindowsApps\\calc\\CalculatorApp.exe', 'Calculator'],
  ['apri Paint e disegna un cerchio', 'mspaint.exe', 'C:\\Windows\\System32\\mspaint.exe', 'Paint'],
  ['apri Esplora file e vai su Documenti', 'explorer.exe', 'C:\\Windows\\explorer.exe', 'File Explorer'],
  ['apri Word e scrivi una lettera', 'WINWORD.EXE', 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE', 'Word'],
  ['apri Excel e somma A1 e A2', 'EXCEL.EXE', 'C:\\Program Files\\Microsoft Office\\root\\Office16\\EXCEL.EXE', 'Excel'],
  [PROVA_1, 'msinfo32.exe', 'C:\\Windows\\System32\\msinfo32.exe', 'System Information'],
  ['apri Visual Studio Code e crea un file', 'Code.exe', 'C:\\Users\\p\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe', 'Visual Studio Code'],
  ['apri Spotify e metti in pausa', 'Spotify.exe', 'C:\\Users\\p\\AppData\\Roaming\\Spotify\\Spotify.exe', 'Spotify'],
  ['apri Outlook e leggi la posta', 'OUTLOOK.EXE', 'C:\\Program Files\\Microsoft Office\\root\\Office16\\OUTLOOK.EXE', 'Outlook'],
];
test('PP-07 cards on 10 typical tasks: one card each, never a double, with or without the plan of the model', async () => {
  const righe = [];
  for (const conPiano of [true, false]) {
    for (const [testo, app_name, exe, nome] of DIECI) {
      const chiave = app_name.toLowerCase().replace(/\.exe$/u, '');
      const a = aiutante({ [chiave]: { app_name, exe } });
      const g = await compito({ testo, a, ...(conPiano ? { apps: [{ name: nome, exe: app_name }] } : {}), risposte: [apri(chiave), ...SCRIVI_E_FINISCI] });
      righe.push(`${conPiano ? 'piano' : 'frase'} ${app_name}: carte ${g.carte.length}, fuori ${g.fuori.length}, doppie ${g.carte.length - new Set(g.carte).size}`);
      assert.equal(g.carte.length - new Set(g.carte).size, 0, `${app_name}: ${JSON.stringify(g.carte)}`);
      // without the plan msinfo32 is not in the words (as in 093114961): the places card is the only one beyond the consent
      assert.equal(g.carte.length, conPiano || chiave !== 'msinfo32' ? 1 : 2, `${conPiano} ${app_name}: ${JSON.stringify(g.carte)}`);
    }
  }
  console.log(`CARTE10 ${righe.join(' | ')}`);
});

test('PP-08 a program already in the words is not repeated on a row; a full path on the card is the file TALOS launches', async () => {
  // «Blocco note» is in the words: the plan adds no row and the places line stays as before
  const a = aiutante({ notepad: { app_name: 'notepad.exe', exe: 'C:\\Windows\\System32\\notepad.exe' } });
  const g = await compito({ testo: 'apri il Blocco note e scrivi ciao', a, apps: [{ name: 'Notepad', exe: 'notepad.exe' }], risposte: [apri('notepad'), ...SCRIVI_E_FINISCI] });
  assert.equal(g.carte.length, 1, JSON.stringify(g.carte));
  assert.match(g.carte[0], /Luoghi: notepad\./u, g.carte[0]);
  assert.doesNotMatch(g.carte[0], /programmi/u, g.carte[0]);
  assert.ok(g.anteprime[0].every((x) => x === null), JSON.stringify(g.anteprime[0]));
  // a full path: TALOS opens that very file (never a same-name program found elsewhere), and no card beyond the consent
  const b = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' } });
  const h = await compito({ testo: 'scrivi ciao nel mio programma', a: b, apps: [{ name: 'Foo', exe: 'C:\\Tools\\fooapp.exe' }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI] });
  assert.equal(h.carte.length, 1, JSON.stringify(h.carte));
  assert.ok(lanciDi(b).length > 0 && lanciDi(b).every((x) => x === 'C:\\Tools\\fooapp.exe'), JSON.stringify(lanciDi(b)));
  // Full access: no card at all, as before (the plan changes nothing there)
  const c = aiutante({ msinfo32: { app_name: 'msinfo32.exe', exe: 'C:\\Windows\\System32\\msinfo32.exe' } });
  const o = creaOspiteComputerUse({ aiutante: c, pidDiTalos: 1, pidDelGuscio: null, attesaVerifica: [1, 1], finestraNuova: true, attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, ...GRAFICO });
  const carte = []; let n = 0; const risposte = [apri('msinfo32'), ...SCRIVI_E_FINISCI];
  await o(NOME_COMPUTER_USE, { task: 'x', apps: [MSINFO] }, { fase: 'esegui', toolCallId: 'p-2', segnale: new AbortController().signal, livelloAccesso: 'accesso-pieno',
    sessione: { testoDellaPersona: PROVA_1, lingua: 'it', emetti: () => {}, chiediDomanda: async (q) => { carte.push(q); return { status: 'answered', answers: {} }; },
      chiediModello: async () => { const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; } } });
  assert.equal(carte.length, 0);
});
