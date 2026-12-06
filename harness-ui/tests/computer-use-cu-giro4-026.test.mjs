/**
 * Computer use 0.2.6, round 4 of the places cure (judge v3152, review REVISIONE-CU-GIRO-3-026 of 03/12/2026, G2bis):
 *  - the exclusion by family names let console programs and minor browsers in (WSL launchers ubuntu/debian/kali, ssh, telnet, «python 3»,
 *    whale, maxthon, DuckDuckGo…). The new class: a program of the plan joins ONLY when the file of its process has the Windows GUI
 *    subsystem in its PE header (IMAGE_SUBSYSTEM_WINDOWS_GUI = 2, Microsoft «PE Format», optional header offset 68); a header that cannot
 *    be read means no, the card. Browsers registered by Windows (StartMenuInternet, HKLM and HKCU) and msedgewebview2 never join. A short
 *    family list stays only for the GRAPHICAL programs that run scripts or commands (terminals, AutoHotkey, Rgui, taskmgr, control…).
 *  - R25 of the review (twin of V28 on `nuovaDalLancio`): a window that was there before «open» never confirms it, even when it joins the task.
 *  - an old one: the person's words full of quotes or backslashes pushed the task card past 600 characters with no program at all.
 * Fake helper and fake windows only: no test touches the real screen, mouse or keyboard. Fake PE files live in a folder of the test's own.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { programmiDelPiano, righeDeiProgrammi, sottosistemaGrafico, browserRegistrati } from '../src/computer-use/programmi-del-piano.mjs';
import { validaDomandeUtente, LIMITI_DOMANDA_UTENTE } from '../src/user-question-contract.mjs';

const FUORI = /fuori dai luoghi di questo compito|outside the places of this task/u;
const png = (segno = 0) => {
  const b = Buffer.alloc(28); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b.writeUInt32BE(segno >>> 0, 24);
  return b.toString('base64');
};
/** The fake helper of PP-01..PP-08: `programmi` is process name → { app_name, exe }; `launch_app` opens one window, `debug_window_info` gives exe_path. */
function aiutante(programmi) {
  const finestre = []; const chiamate = []; let prossimo = 70;
  const daAprire = (a) => { const k = String(a?.name ?? a?.path ?? '').split(/[\\/]/u).at(-1).toLowerCase().replace(/\.exe$/u, ''); return Object.hasOwn(programmi, k) ? k : null; };
  return {
    chiamate, async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      chiamate.push({ nome, argomenti });
      if (nome === 'list_windows') return { ok: true, dati: { windows: [...finestre] }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        const chiave = daAprire(argomenti);
        if (!chiave) return { ok: false, dati: null, immagine: null, errore: 'not found' };
        let w = finestre.find((x) => x.chiave === chiave);
        if (!w) {
          prossimo += 1;
          w = { window_id: prossimo, pid: 4000 + prossimo, app_name: programmi[chiave].app_name, title: `Finestra di ${chiave}`, bounds: { x: 0, y: 0, width: 1280, height: 720 },
            z_index: 100 + prossimo, is_on_screen: true, minimized: false, chiave };
          finestre.push(w);
        }
        return { ok: true, dati: { pid: w.pid, windows: [{ window_id: w.window_id }] }, immagine: null, errore: null };
      }
      if (nome === 'bring_to_front') return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      if (nome === 'debug_window_info') {
        const w = finestre.find((x) => x.pid === argomenti?.pid); const exe = w ? programmi[w.chiave].exe : undefined;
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
/** One computer_use call; `grafico(percorso)` and `browser()` stand in for the PE header and the registry. Every card goes through the channel check. */
async function compito({ testo, a, apps, risposte = SCRIVI_E_FINISCI, lingua = 'it', grafico = async () => true, browser = async () => new Set(['msedgewebview2']) }) {
  const carte = []; const anteprime = []; const modello = []; const alCompito = []; let n = 0;
  const o = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, attesaVerifica: [1, 1], finestraNuova: true, attesaFinestraNuova: [1, 1, 1],
    percorsoProgramma: () => null, scansaTalos: null, sottosistemaGrafico: grafico, browserDiWindows: browser,
    esegui: (x) => { alCompito.push(x.testoDellaPersona); return eseguiCompito(x); } });
  const s = { testoDellaPersona: testo, lingua, emetti: () => {},
    chiediModello: async ({ contenuto }) => { modello.push(contenuto?.[0]?.text ?? ''); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); anteprime.push(q[0].options[0].preview ?? null);
      return { status: 'answered', answers: { [q[0].id]: q[0].options[0].label } };
    } };
  const r = await o(NOME_COMPUTER_USE, { task: 'do it', ...(apps === undefined ? {} : { apps }) }, { fase: 'esegui', toolCallId: 'g4', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione: s });
  return { r, carte, anteprime, modello, alCompito, fuori: carte.filter((c) => FUORI.test(c)) };
}

// the names the review found passing (ZR-01 of REVISIONE-CU-GIRO-3-026): console programs, graphical programs that run things, minor browsers
const CONSOLE = ['ubuntu', 'ubuntu2204', 'debian', 'kali', 'ssh', 'plink', 'telnet', 'ftp', 'python 3', 'node 20', 'bash', 'cmd', 'python3.13', 'dotnet'];
const GRAFICI_CHE_ESEGUONO = ['taskmgr', 'control', 'msconfig', 'eventvwr', 'nircmd', 'AutoHotkeyU64', 'Rgui', 'msys2', 'mingw64', 'ucrt64', 'mmc', 'regedit',
  'WindowsTerminal', 'wt', 'mintty', 'wezterm-gui', 'alacritty', 'pythonw', 'wscript', 'mshta', 'javaw'];
const LETTURE = new Set(['list_windows', 'get_window_state', 'debug_window_info', 'launch_app', 'bring_to_front']);
const BROWSER_MINORI =['whale', 'maxthon', 'DuckDuckGo', 'iron', 'dragon', 'slimjet', 'falkon', 'midori', 'basilisk', 'k-meleon', 'min', 'sidekick'];

test('G4-01 (ZR-01) no console program, no graphical program that runs scripts or commands and no registered browser joins without a card', async () => {
  const passano = [];
  for (const nome of [...CONSOLE, ...GRAFICI_CHE_ESEGUONO, ...BROWSER_MINORI]) {
    const chiave = nome.toLowerCase();
    const a = aiutante({ [chiave]: { app_name: `${nome}.exe`, exe: `C:\\x\\${nome}.exe` } });
    const g = await compito({ testo: 'fai il lavoro', a, apps: [{ name: 'X', exe: `${nome}.exe` }], risposte: [apri(chiave), ...SCRIVI_E_FINISCI],
      grafico: async () => !CONSOLE.includes(nome), browser: async () => new Set(['msedgewebview2', ...BROWSER_MINORI.map((b) => b.toLowerCase())]) });
    // joined = TALOS acted in its window with no places card (cmd, wt, regedit… are windows the tool never works in: they never join)
    const agito = a.chiamate.some((c) => !LETTURE.has(c.nome));
    if (g.fuori.length === 0 && agito) passano.push(nome);
  }
  assert.deepEqual(passano, [], `joined with no places card: ${passano.join(', ')}`);
});

test('G4-02 a graphical program of the plan, by name or by path, joins with no card beyond the consent; it reads the file of the real process', async () => {
  const letti = [];
  const grafico = async (p) => { letti.push(p); return true; };
  const a = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' } });
  const g = await compito({ testo: 'scrivi ciao nel mio programma', a, apps: [{ name: 'Foo', exe: 'fooapp.exe' }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI], grafico });
  assert.equal(g.carte.length, 1, JSON.stringify(g.carte));
  assert.deepEqual(letti, ['C:\\Tools\\fooapp.exe']);
  assert.ok(a.chiamate.some((c) => !LETTURE.has(c.nome)), 'TALOS acted in its window');
  const b = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' } });
  assert.equal((await compito({ testo: 'scrivi', a: b, apps: [{ name: 'Foo', exe: 'C:\\Tools\\fooapp.exe' }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI] })).carte.length, 1);
});

test('G4-03 a header that is not GUI, cannot be read, or a helper without the path: the places card, by name and by path', async () => {
  for (const [exe, grafico] of [['fooapp.exe', async () => false], ['fooapp.exe', async () => { throw new Error('EACCES'); }], ['fooapp.exe', async () => 'si'],
    ['C:\\Tools\\fooapp.exe', async () => false], ['C:\\Tools\\fooapp.exe', async () => { throw new Error('EBUSY'); }]]) {
    const a = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' } });
    const g = await compito({ testo: 'scrivi', a, apps: [{ name: 'Foo', exe }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI], grafico });
    assert.equal(g.fuori.length, 1, `${exe}: ${JSON.stringify(g.carte)}`);
  }
  const senza = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: undefined } });
  assert.equal((await compito({ testo: 'scrivi', a: senza, apps: [{ name: 'Foo', exe: 'fooapp.exe' }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI] })).fuori.length, 1);
  // a registry that cannot be read is no browser in more, never a yes for a browser of the family list
  const c = aiutante({ fooapp: { app_name: 'fooapp.exe', exe: 'C:\\Tools\\fooapp.exe' } });
  assert.equal((await compito({ testo: 'scrivi', a: c, apps: [{ name: 'Foo', exe: 'fooapp.exe' }], risposte: [apri('fooapp'), ...SCRIVI_E_FINISCI],
    browser: async () => { throw new Error('reg'); } })).fuori.length, 1);
});

/** A fake PE file: DOS header, «PE\0\0» at e_lfanew, COFF header, optional header with Magic and Subsystem (offsets of Microsoft «PE Format»). */
const pe = ({ sottosistema = 2, mz = 'MZ', firma = 'PE\0\0', lfanew = 0x80, magic = 0x20b, lunghezza } = {}) => {
  const b = Buffer.alloc(lfanew + 24 + 240);
  b.write(mz, 0, 'latin1'); b.writeUInt32LE(lfanew, 0x3c); b.write(firma, lfanew, 'latin1');
  b.writeUInt16LE(magic, lfanew + 24); b.writeUInt16LE(sottosistema, lfanew + 24 + 68);
  return lunghezza === undefined ? b : b.subarray(0, lunghezza);
};

test('G4-04 the PE header: only the Windows GUI subsystem is yes; console, native, bad signatures, short files, folders and missing files are no', async () => {
  const cartella = mkdtempSync(join(tmpdir(), 'cu-g4-pe-'));
  const casi = [['gui64', pe(), true], ['gui32', pe({ magic: 0x10b }), true], ['lontano', pe({ lfanew: 0x400 }), true],
    ['console', pe({ sottosistema: 3 }), false], ['nativo', pe({ sottosistema: 1 }), false], ['ce', pe({ sottosistema: 9 }), false], ['efi', pe({ sottosistema: 10 }), false],
    ['mz', pe({ mz: 'ZM' }), false], ['firma', pe({ firma: 'PX\0\0' }), false], ['magic', pe({ magic: 0x107 }), false],
    ['corto', pe({ lunghezza: 0x80 + 24 + 69 }), false], ['dos', pe({ lunghezza: 63 }), false], ['vuoto', Buffer.alloc(0), false],
    ['oltre', (() => { const b = pe(); b.writeUInt32LE(0xfffffff0, 0x3c); return b; })(), false]];
  const scritti = [];
  try {
    for (const [nome, dati, atteso] of casi) {
      const p = join(cartella, `${nome}.exe`); writeFileSync(p, dati); scritti.push(p);
      assert.equal(await sottosistemaGrafico(p), atteso, nome);
    }
    assert.equal(await sottosistemaGrafico(join(cartella, 'assente.exe')), false);
    const dir = join(cartella, 'cartella.exe'); mkdirSync(dir);
    assert.equal(await sottosistemaGrafico(dir), false);
    rmdirSync(dir);
    for (const x of [null, undefined, '', 42]) assert.equal(await sottosistemaGrafico(x), false, String(x));
  } finally { for (const p of scritti) unlinkSync(p); rmdirSync(cartella); }
  // the real files of Windows, when there: Explorer is GUI, cmd is console
  if (process.platform === 'win32' && existsSync('C:\\Windows\\explorer.exe')) {
    assert.equal(await sottosistemaGrafico('C:\\Windows\\explorer.exe'), true);
    assert.equal(await sottosistemaGrafico('C:\\Windows\\System32\\cmd.exe'), false);
  }
});

test('G4-05 the browsers Windows registers (StartMenuInternet, HKLM and HKCU) plus msedgewebview2; a root that cannot be read adds nothing', async () => {
  const chiesti = [];
  const reg = async (exe, argomenti) => {
    chiesti.push([exe, ...argomenti].join(' '));
    if (argomenti[1].startsWith('HKCU')) throw new Error('ERROR: The system was unable to find the specified registry key or value.');
    return { stdout: 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Google Chrome\\shell\\open\\command\r\n'
      + '    (Default)    REG_SZ    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"\r\n'
      + 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\FIREFOX.EXE\r\n    (Predefinito)    REG_SZ    Mozilla Firefox\r\n'
      + 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Whale\\DefaultIcon\r\n    (Default)    REG_SZ    C:\\Program Files\\Naver\\Naver Whale\\Application\\whale.exe,0\r\n' };
  };
  const nomi = await browserRegistrati(reg);
  assert.deepEqual([...nomi].sort(), ['chrome', 'firefox', 'msedgewebview2', 'whale']);
  assert.deepEqual(chiesti.map((x) => x.split(' ').slice(0, 3).join(' ')), ['reg.exe query HKLM\\SOFTWARE\\Clients\\StartMenuInternet', 'reg.exe query HKCU\\SOFTWARE\\Clients\\StartMenuInternet']);
  assert.deepEqual([...(await browserRegistrati(async () => { throw new Error('no reg'); }))], ['msedgewebview2']);
});

test('G4-06 the family list holds only graphical programs that run scripts or commands, and browsers; ordinary programs stay on the card', () => {
  for (const nome of [...GRAFICI_CHE_ESEGUONO, 'AutoHotkey64', 'AutoHotkeyA32', 'powershell_ise', 'git-bash', 'msedgewebview2', 'chrome', 'TALOS', 'regedt32', 'rundll32', 'conhost', 'odbcconf', 'wusa']) {
    assert.deepEqual(programmiDelPiano([{ name: 'X', exe: `${nome}.exe` }]), [], nome);
  }
  for (const nome of ['notepad', 'explorer', 'msinfo32', 'CalculatorApp', 'WINWORD', 'Code', 'Spotify', 'mspaint', 'controlup', 'wtf', 'rgb-tool', 'shotcut']) {
    assert.equal(programmiDelPiano([{ name: 'X', exe: `${nome}.exe` }]).length, 1, nome);
  }
});

test('G4-07 (old) the person\'s words full of quotes or backslashes, with many sites and no program: the task card stays valid, it and en', async () => {
  const siti = Array.from({ length: 8 }, (_, i) => `www.sito-${i}-molto-lungo-davvero.example`).join(' ');
  for (const lingua of ['it', 'en']) {
    for (const testo of [`${'"'.repeat(200)} ${siti}`, `${'\\'.repeat(300)} ${siti}`, `${'"\\'.repeat(150)}`, `apri ${'"x" '.repeat(80)}`]) {
      const g = await compito({ testo, a: aiutante({}), lingua, risposte: [{ done: { success: true, note: 'ok' } }] });
      assert.ok(g.carte.length >= 1, `${lingua} ${testo.slice(0, 20)}: no card (${g.r.testo.slice(0, 120)})`);
      assert.ok(g.carte[0].length <= LIMITI_DOMANDA_UTENTE.domandaMax, String(g.carte[0].length));
    }
  }
  // ordinary words keep their 200 characters
  const g = await compito({ testo: `scrivi ${'a'.repeat(250)}`, a: aiutante({}), risposte: [{ done: { success: true, note: 'ok' } }] });
  assert.ok(g.carte[0].includes(`"scrivi ${'a'.repeat(193)}…"`), g.carte[0]);
});

/* Cut of the task card (judge, 04/12): the person's words shortened on the card end with «…», the card stays within 600 characters counting
   it, the lines of programs and sites never pass through the cut, and the task itself gets the words whole. */
const TAGLIO = '\u2026';
const parteMostrata = (carta) => { const m = /(?:computer for|computer per): ("(?:[^"\\]|\\.)*")\./u.exec(carta); return m ? JSON.parse(m[1]) : null; };
const PROGRAMMI_LUNGHI = Array.from({ length: 5 }, (_, i) => ({ name: `Programma "${i}" \\ di prova`, exe: `C:\\Program Files\\Ditta ${i}\\cartella\\prog${i}.exe` }));

test('G4-08 many sites, five programs and long words with quotes and backslashes: every program line and every site is whole on the card, it and en', async () => {
  const siti = Array.from({ length: 8 }, (_, i) => `www.sito-${i}-molto-lungo-davvero.example`);
  for (const lingua of ['it', 'en']) {
    for (const parole of [`${'"'.repeat(120)} ${'\\'.repeat(120)}`, `apri ${'"x\\y" '.repeat(60)}`]) {
      const testo = `${parole} ${siti.join(' ')}`;
      const g = await compito({ testo, a: aiutante({}), apps: PROGRAMMI_LUNGHI, lingua, risposte: [{ done: { success: true, note: 'ok' } }] });
      assert.ok(g.carte.length >= 1, `${lingua}: no card (${g.r.testo.slice(0, 120)})`);
      const carta = g.carte[0]; const accanto = g.anteprime[0] ?? '';
      assert.ok(carta.length <= LIMITI_DOMANDA_UTENTE.domandaMax, String(carta.length));
      for (const s of siti) assert.ok(carta.includes(s.replace(/^www\./u, '')), `${lingua}: site ${s} missing or cut: ${carta}`);
      for (const riga of righeDeiProgrammi(programmiDelPiano(PROGRAMMI_LUNGHI)).split('\n\n')) assert.ok(accanto.includes(riga), `${lingua}: program line ${riga} missing: ${accanto}`);
      const mostrata = parteMostrata(carta);
      assert.ok(mostrata !== null && mostrata.endsWith(TAGLIO) && testo.startsWith(mostrata.slice(0, -1).trimEnd()), `${lingua}: shortened words without «…»: ${carta}`);
    }
  }
});

test('G4-09 the words shortened on the card reach the task whole: the loop and the first message to the model carry the full text', async () => {
  const testo = `scrivi ${'"\\'.repeat(200)} fine-vera-del-testo`;
  const g = await compito({ testo, a: aiutante({}), risposte: [{ done: { success: true, note: 'ok' } }] });
  assert.ok(parteMostrata(g.carte[0]).length < testo.length, g.carte[0]);
  assert.deepEqual(g.alCompito, [testo]);
  assert.ok(g.modello.length >= 1, 'the model was never asked');
  assert.ok(g.modello[0].includes(`The person asked, in their own words: ${JSON.stringify(testo)}`), g.modello[0].slice(0, 400));
});

test('G4-10 «…» ends the words only when the card shortens them, within 600 characters counting it, it and en', async () => {
  for (const lingua of ['it', 'en']) {
    for (const testo of ['scrivi ciao nel blocco note', `scrivi ${'a'.repeat(193)}`]) {
      const g = await compito({ testo, a: aiutante({}), lingua, risposte: [{ done: { success: true, note: 'ok' } }] });
      assert.equal(parteMostrata(g.carte[0]), testo, `${lingua}: whole words changed: ${g.carte[0]}`);
      assert.ok(!g.carte[0].includes(TAGLIO), `${lingua}: «…» on whole words: ${g.carte[0]}`);
    }
    for (const testo of [`scrivi ${'a'.repeat(194)}`, `scrivi ${'b'.repeat(400)}`, `${'"'.repeat(300)}`]) {
      const g = await compito({ testo, a: aiutante({}), lingua, risposte: [{ done: { success: true, note: 'ok' } }] });
      const mostrata = parteMostrata(g.carte[0]);
      assert.ok(mostrata.endsWith(TAGLIO) && testo.startsWith(mostrata.slice(0, -1).trimEnd()), `${lingua}: ${g.carte[0]}`);
      assert.ok(g.carte[0].length <= LIMITI_DOMANDA_UTENTE.domandaMax, String(g.carte[0].length));
    }
    // the cut at 200 falls inside an emoji: never half of it on the card
    const g = await compito({ testo: `${'x'.repeat(199)}\u{1F600}${'y'.repeat(50)}`, a: aiutante({}), lingua, risposte: [{ done: { success: true, note: 'ok' } }] });
    assert.equal(parteMostrata(g.carte[0]), `${'x'.repeat(199)}${TAGLIO}`, g.carte[0]);
  }
});
