/**
 * Fourth round (judge v2835): the two TEST-ONLY switches of the computer use, off by default and never in the product.
 *  A. `TALOS_PROVE_CATTURE_DIR`: every helper capture saved as a numbered image (the live runs of 28/11 had no photo at all);
 *  B. `TALOS_PROVE_PROFILO_CHROME`: every Chrome the task launches gets `--user-data-dir` (a separate Chrome, never the person's).
 * Same guards for both: an absolute folder under C:\T\ and a test data folder (TALOS_DESKTOP_DATA_DIR under C:\T\); otherwise ignored
 * with one line in the server log. Fake helper, fake model: no test touches the real screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { creaOspiteComputerUse, frenoFinto, NOME_COMPUTER_USE } from './freno-finto-029.mjs';
import { interruttoriDiProva, sottoCartellaDiProva } from '../src/computer-use/prove-dal-vivo.mjs';
import { porteDelComputerUse } from '../src/computer-use/interruttore.mjs';

const PNG = (() => { const b = Buffer.alloc(24); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); return b.toString('base64'); })();
const DATI = 'C:\\T\\talos-dati-di-prova';

function scena({ elementi = null } = {}) {
  const s = { finestre: [], lanci: [], azioni: [] };
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, a) {
      if (nome === 'list_windows') return { ok: true, dati: { windows: s.finestre.map((x) => ({ ...x })) } };
      if (nome === 'launch_app') {
        s.lanci.push(a);
        const app = /chrome/iu.test(String(a.path ?? a.name)) ? 'chrome.exe' : (/edge/iu.test(String(a.path ?? a.name)) ? 'msedge.exe' : 'Notepad.exe');
        s.finestre.push({ window_id: 801, pid: 8001, app_name: app, title: 'Nuova scheda', bounds: { x: 0, y: 0, width: 1280, height: 720 }, z_index: 5, is_on_screen: true, minimized: false });
        return { ok: true, dati: { pid: 8001, windows: [{ window_id: 801 }] } };
      }
      if (nome === 'get_window_state') {
        if (a.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG, mime: 'image/png' } };
        return { ok: true, dati: { window_title: 'Nuova scheda', app_name: s.finestre[0]?.app_name, screenshot_width: 1280,
          elements: elementi ?? [{ element_index: 1, element_token: 't1', role: 'Document', label: 'Editor di testo' }] }, immagine: { base64: PNG, mime: 'image/png' } };
      }
      if (nome === 'bring_to_front') return { ok: true, dati: { landed_on_target: true } };
      s.azioni.push({ nome, a });
      return { ok: true, dati: {} };
    },
  });
}
const sessione = (testo, extra = {}) => ({ testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione/prova:1', giroId: 'g',
  chiediModello: async () => ({ testo: JSON.stringify(extra.n++ > 0 ? { done: { success: true, note: 'ok' } } : { actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }) }),
  chiediDomanda: async (q) => ({ status: 'answered', answers: { [q[0].id]: q[0].options[0].label } }), emetti: () => {}, ...extra });
const corri = (fn, testo, extra = { n: 0 }) => fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: 'call_x', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione: sessione(testo, extra) });

test('PDV-1 the guards: only an absolute folder under C:\\T\\ (never C:\\T itself, never «..»), and only with a test data folder', () => {
  assert.equal(sottoCartellaDiProva('C:\\T\\cu-prova\\catture'), 'C:\\T\\cu-prova\\catture');
  assert.equal(sottoCartellaDiProva('c:/t/cu-prova/catture/'), 'c:\\t\\cu-prova\\catture');
  for (const no of ['C:\\T', 'C:\\T\\', 'C:\\Users\\Mario\\catture', 'C:\\T\\..\\Windows', 'C:\\Tmp\\x', 'catture', '\\\\server\\T\\x', '', 'C:\\T\\x\0y', null]) assert.equal(sottoCartellaDiProva(no), null, String(no));
  const righe = [];
  const registro = (r) => righe.push(r);
  assert.deepEqual(interruttoriDiProva({}, { registro }), { catture: null, profiloChrome: null });
  assert.equal(righe.length, 0); // the product: no variable, not a word in the log
  assert.deepEqual(interruttoriDiProva({ TALOS_PROVE_CATTURE_DIR: 'C:\\T\\a', TALOS_PROVE_PROFILO_CHROME: 'C:\\T\\b', TALOS_DESKTOP_DATA_DIR: DATI }, { registro }),
    { catture: 'C:\\T\\a', profiloChrome: 'C:\\T\\b' });
  assert.deepEqual(interruttoriDiProva({ TALOS_PROVE_CATTURE_DIR: 'C:\\T\\a', TALOS_DESKTOP_DATA_DIR: 'C:\\Users\\Mario\\AppData\\Roaming\\TALOS' }, { registro }), { catture: null, profiloChrome: null });
  assert.deepEqual(interruttoriDiProva({ TALOS_PROVE_PROFILO_CHROME: 'C:\\Users\\Mario\\Chrome', TALOS_DESKTOP_DATA_DIR: DATI }, { registro }), { catture: null, profiloChrome: null });
  assert.deepEqual(interruttoriDiProva({ TALOS_PROVE_CATTURE_DIR: 'C:\\T\\a' }, { registro }), { catture: null, profiloChrome: null }); // no data folder at all
  assert.equal(righe.length, 3, righe.join('\n'));
  assert.ok(righe.every((r) => /^\[computer-use\] TALOS_PROVE_\w+ ignored: .*Nothing is saved or changed\.$/u.test(r)), righe.join('\n'));
});

test('PDV-2 switch A on: every capture of the task saved, numbered, with the session id; off: never a write', async () => {
  const scritte = [];
  const salvaFile = async (cartella, nome, byte) => { scritte.push({ cartella, nome, png: byte.subarray(1, 4).toString('ascii') }); };
  const a = scena();
  const r = await corri(creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1], attesaFinestraNuova: [1],
    percorsoProgramma: () => null, prove: { catture: 'C:\\T\\catture' }, salvaFile }), 'apri Blocco note e scrivi ciao');
  assert.equal(r.outcome, 'unverified', r.testo);
  assert.ok(scritte.length >= 3, JSON.stringify(scritte)); // reading, before and after the typing, the reading after
  assert.ok(scritte.every((x) => x.cartella === 'C:\\T\\catture' && x.png === 'PNG'));
  assert.deepEqual(scritte.map((x) => x.nome.replace(/-a\d+-/u, '-a?-')), scritte.map((_, i) => `sessione-prova-1-call-x-${String(i + 1).padStart(3, '0')}-a?-${_.nome.split('-').at(-1)}`));
  assert.ok(scritte.some((x) => /-lettura\.png$/u.test(x.nome)) && scritte.some((x) => /-prima\.png$/u.test(x.nome)) && scritte.some((x) => /-dopo\.png$/u.test(x.nome)));
  const mai = [];
  const b = scena();
  await corri(creaOspiteComputerUse({ aiutante: b, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1], attesaFinestraNuova: [1],
    percorsoProgramma: () => null, salvaFile: async (...x) => { mai.push(x); } }), 'apri Blocco note e scrivi ciao');
  assert.equal(mai.length, 0);
});

test('PDV-3 switch A never saves a capture that shows one of the person\'s keys', async () => {
  const scritte = [];
  const CHIAVE = 'sk-or-v1-0123456789abcdef0123456789abcdef';
  const a = scena({ elementi: [{ element_index: 1, element_token: 't1', role: 'Document', label: 'Editor di testo', value: `la chiave è ${CHIAVE}` }] });
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1], attesaFinestraNuova: [1],
    percorsoProgramma: () => null, prove: { catture: 'C:\\T\\catture' }, salvaFile: async (c, nome) => { scritte.push(nome); } });
  await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: 'call_k', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto',
    sessione: sessione('apri Blocco note e scrivi ciao', { n: 0 }), valoriDelleChiaviFn: async () => new Set([CHIAVE]) });
  assert.deepEqual(scritte, []);
});

test('PDV-4 switch B: Chrome launched by the task gets its own --user-data-dir (and no first-run screens); Edge and Notepad do not; off: as before', async () => {
  const ospite = (prove) => { const a = scena(); return { a, fn: creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1], attesaFinestraNuova: [1], percorsoProgramma: () => null, ...(prove ? { prove } : {}) }) }; };
  const c = ospite({ profiloChrome: 'C:\\T\\profilo-chrome' });
  await corri(c.fn, 'apri Chrome su example.com');
  assert.deepEqual(c.a.lanci[0], { name: 'Google Chrome', additional_arguments: ['--new-window', '--user-data-dir=C:\\T\\profilo-chrome', '--no-first-run', '--no-default-browser-check', 'https://example.com/'] });
  const e = ospite({ profiloChrome: 'C:\\T\\profilo-chrome' });
  await corri(e.fn, 'apri Edge su example.com');
  assert.deepEqual(e.a.lanci[0], { name: 'Microsoft Edge', additional_arguments: ['--new-window', 'https://example.com/'] });
  const n = ospite(null);
  await corri(n.fn, 'apri Chrome su example.com');
  assert.deepEqual(n.a.lanci[0], { name: 'Google Chrome', additional_arguments: ['--new-window', 'https://example.com/'] });
});

const suWindows = process.platform === 'win32' && existsSync('C:\\T');
test('PDV-5 the product wiring (porteDelComputerUse): no variable ⇒ nothing on disk; the variables with a test data folder ⇒ the captures; outside ⇒ ignored, one log line', { skip: suWindows ? false : 'needs C:\\T on Windows' }, async () => {
  const dir = join(sottoCartellaDiProva(tmpdir()) ?? 'C:\\T', `talos-prova-catture-${process.pid}-${Date.now()}`);
  const conPorte = async (ambiente, righe) => {
    const p = porteDelComputerUse({ fileLuoghi: `${dir}-luoghi.json`, acceso: true, aiutante: scena(), ambiente, registro: (r) => righe.push(r),
      sensoreInput: frenoFinto() });
    return corri(p.perNucleo.ospiteComputerUseFn, 'apri Blocco note e scrivi ciao');
  };
  try {
    const righe = [];
    await conPorte({}, righe);
    await new Promise((ok) => { setTimeout(ok, 100); });
    assert.equal(existsSync(dir), false, 'the product saved a capture');
    await conPorte({ TALOS_PROVE_CATTURE_DIR: dir, TALOS_DESKTOP_DATA_DIR: 'C:\\Users\\Mario\\AppData\\Roaming\\TALOS' }, righe);
    await new Promise((ok) => { setTimeout(ok, 100); });
    assert.equal(existsSync(dir), false, 'a real data folder must switch A off');
    assert.equal(righe.length, 1, righe.join('\n'));
    await conPorte({ TALOS_PROVE_CATTURE_DIR: dir, TALOS_DESKTOP_DATA_DIR: DATI }, righe);
    await new Promise((ok) => { setTimeout(ok, 300); });
    assert.ok(existsSync(dir) && readdirSync(dir).filter((f) => f.endsWith('.png')).length >= 3, existsSync(dir) ? readdirSync(dir).join(',') : 'no folder');
  } finally {
    rimuoviCartellaDiProva(dir); // a folder this test made, never a junction
    rmSync(`${dir}-luoghi.json`, { force: true });
  }
});
