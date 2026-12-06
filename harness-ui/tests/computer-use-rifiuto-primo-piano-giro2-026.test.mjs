/**
 * Judge v3178 (04/12/2026), round 2 of the foreground refusal cure. The adversarial review of round 1 (9e10e634a) measured, in
 * «Workspace write», 14 ways out of 44 to close or reopen the app WITHOUT a card once Windows kept it behind: by process id
 * (`taskkill /PID n`, `Stop-Process -Id n`), with wildcards (`Stop-Process -Name chr*`, `taskkill /FI "IMAGENAME eq chr*" /IM *`) and by
 * opening an address with the default browser (`start URL`, `explorer URL`, `rundll32 url.dll,FileProtocolHandler URL`). It also found that
 * the mark did not reach delegated children (`appSenzaPrimoPiano` missing from CONSENSI_ELENCO) and was wiped by ANY later computer use run,
 * and that apps other than browsers showed their file name on screen (`winword`, `msinfo32`).
 * RK-1..3 and RA-3 are the reviewer's tests (C:/T/rev-rifiuto-pp-lavoro), kept word for word in what they assert.
 * Codex flags `start`/`explorer`/`rundll32 url.dll,FileProtocolHandler` with an address (`codex-rs/shell-command/src/command_safety/
 * windows_dangerous_commands.rs:116, 204-205, 233-246`); Hermes flags `taskkill /F` and `Stop-Process -Force` (`approval/detection/patterns.py:544-545`).
 * ⛔ No test touches the real screen or the real data: fake helper, fake model, in-memory registry, temp folders.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { giriAperti, uscitaCerta } from './aiuto/giri-aperti.mjs'; // uscita 0.2.6: il processo del file esce sempre (PR 118)

uscitaCerta();

const CARTELLA = mkdtempSync(join(tmpdir(), 'talos-pp2-progetto-'));
test.after(() => rimuoviCartellaDiProva(CARTELLA));

/** How many cards a shell command raises, the gate result and the first card. `app` may be a name, a list of names, or null. */
async function gate(comando, { app = 'chrome', livelloAccesso = 'scrittura-progetto', permessiPerAttrezzo, consensiSessione } = {}) {
  const carte = [];
  const r = await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso, cartella: CARTELLA, permessiPerAttrezzo,
    consensiSessione: consensiSessione ?? (app ? { appSenzaPrimoPiano: app } : {}), chiediApprovazioneFn: async (x) => { carte.push(x); return false; } });
  return { r, carte };
}
const carte = async (comando, app = 'chrome') => (await gate(comando, { app })).carte.length;

// ── the reviewer's gate tests (RK-1..3): case, left word edge, names with regex characters ─────────────────────────────────────
test('RK-1 case: TASKKILL /IM CHROME.EXE asks', async () => { assert.equal(await carte('TASKKILL /IM CHROME.EXE /F'), 1); });
test('RK-2 left edge: echo googlechrome does not ask', async () => { assert.equal(await carte('echo googlechrome'), 0); });
test('RK-3 a name with special characters: notepad++ asks, notepadXX does not, no exception', async () => {
  assert.equal(await carte('taskkill /IM notepad++.exe /F', 'notepad++'), 1);
  assert.equal(await carte('echo notepadXX', 'notepad++'), 0);
  assert.equal(await carte('echo a.b', 'a.b'), 1);
  assert.equal(await carte('echo axb', 'a.b'), 0);
});

const U = 'http://127.0.0.1:47400/compito-h.html';
const VIE_TRAVERSE = [
  'taskkill /PID 4940 /F', 'taskkill /F /PID 4940', 'Stop-Process -Id 4940 -Force', 'powershell -NoProfile -Command "Stop-Process -Id 4940"', 'kill 4940',
  'Stop-Process -Name chr*', 'taskkill /F /FI "IMAGENAME eq chr*" /IM *', 'taskkill /IM *', 'wmic process where processid=4940 delete',
  `start ${U}`, `start "" "${U}"`, `explorer "${U}"`, `rundll32 url.dll,FileProtocolHandler ${U}`, `cmd /c start ${U}`, `Start-Process '${U}'`,
  'TASKKILL /PID 4940 /F', `START ${U}`, // either case, as cmd and PowerShell read them
];

test('PP2-01 with the mark on, closing by process id, by wildcard or opening an address asks the card, with no «for this session»', async () => {
  for (const comando of VIE_TRAVERSE) {
    const { r, carte: c } = await gate(comando);
    assert.equal(c.length, 1, comando);
    // `cmd /c …` already raises the «outside the project» card on 9e10e634a, with its own button: one card all the same, and the yes opens nothing
    if (!comando.startsWith('cmd /c')) assert.equal(c[0].sempreNonBasta, true, comando);
    assert.equal(r.consentito, false, comando);
  }
  assert.equal((await gate('taskkill /PID 4940 /F', { permessiPerAttrezzo: { shell: 'sempre' } })).carte.length, 1, 'shell on «always» asks all the same');
});

test('PP2-02 the same commands: no card in Full access (owner law 12/10), and none without the mark (as on 9e10e634a)', async () => {
  for (const comando of VIE_TRAVERSE) {
    assert.equal((await gate(comando, { livelloAccesso: 'accesso-pieno' })).carte.length, 0, `full access: ${comando}`);
    // 9e10e634a already asks `cmd /c start URL` as «outside the project» (the `/c` is read as a path): measured, unchanged
    assert.equal((await gate(comando, { app: null })).carte.length, comando.startsWith('cmd /c') ? 1 : 0, `no mark: ${comando}`);
  }
});

test('PP2-03 with the mark on, everyday commands stay without a card (no address opened, no process stopped)', async () => {
  for (const comando of ['npm test', 'npm start', 'npm run start:dev', 'git clone https://github.com/x/y', 'curl http://localhost:3000/start',
    'git status', 'node server.js', 'python -m http.server', 'explorer .', 'echo skill']) {
    assert.equal(await carte(comando), 0, comando);
  }
});

test('PP2-04 the mark may hold several apps (a list, as the registry keeps it): each one asks, the others stay free', async () => {
  assert.equal(await carte('start winword', ['chrome', 'winword']), 1, 'the second app of the list asks too');
  assert.equal(await carte('START CHROME'), 1, 'the name is matched in either case, also with no process stopped');
  assert.equal(await carte('start chrome', ['chrome', 'winword']), 1);
  assert.equal(await carte('echo notepad', ['chrome', 'winword']), 0);
  assert.equal(await carte('echo chrome', []), 0, 'an empty list is no mark');
});

// ── the registry: the mark goes down to delegated children, never up ───────────────────────────────────────────────────────────
test('PP2-05 the mark written on the parent reaches a delegated child; the child mark never goes up', async (t) => {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-pp2-'));
  const runs = []; const sessioni = []; const aperti = giriAperti();
  const registro = createSessionRegistry({ cartellaStore, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    avviaSessioneFn: (input) => { runs.push(input); input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` }); return aperti.resta(input, `t${runs.length}`); },
    preparaEsecuzioneFn: () => ({ cartella: CARTELLA, comandoProva: 'npm test', task: { id: 'task', consegna: 'delega un lavoro' } }),
    attrezziKernelFn: async () => ({ base: [], estesi: [NOME_COMPUTER_USE].map((nome) => ({ nome, descrizione: nome, tokenSchemaStimati: 1 })) }),
    ricercaWebFn: () => ({ ricercaWeb: null }), ospiteLuoghiFn: async () => ({ ok: true, testo: 'luoghi' }),
    ospiteComputerUseFn: async (_n, _a, opzioni) => { sessioni.push(opzioni.sessione); return { ok: true, testo: 'fatto' }; } });
  t.after(async () => { await aperti.chiudiTutti(registro); try { await attendiScritture({ cartellaStore }); } catch { /* cleanup anyway */ } rimuoviCartellaDiProva(cartellaStore); });
  registro.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' });
  await runs[0].onDelega('figlia: lavora', CARTELLA);
  assert.equal(runs.length, 2, 'premise: the child runs');
  await runs[0].onComputerUseFn(NOME_COMPUTER_USE, { task: 'x' }, { fase: 'esegui', toolCallId: 'c1', segnale: new AbortController().signal });
  sessioni.at(-1).primoPianoNegato('chrome');
  const figlia = typeof runs[1].consensiSessione === 'function' ? runs[1].consensiSessione() : runs[1].consensiSessione;
  assert.equal((await gate('taskkill /IM chrome.exe /F', { consensiSessione: figlia })).carte.length, 1, 'the child of a marked parent asks');
  assert.equal((await gate('taskkill /PID 4940 /F', { consensiSessione: figlia })).carte.length, 1);
  assert.equal(runs[1].onComputerUseFn, undefined, 'premise: a child never runs computer use (only the root has the port)');
  figlia.appSenzaPrimoPiano = ['winword']; // written on the child's own consents, never the parent's
  assert.equal((await gate('start winword', { consensiSessione: runs[0].consensiSessione })).carte.length, 0, 'the child mark does not go up');
  assert.equal((await gate('start winword', { consensiSessione: figlia })).carte.length, 1);
  sessioni[0].primoPianoNegato(null);
  assert.equal((await gate('start chrome', { consensiSessione: figlia })).carte.length, 0, 'the parent cleared its mark: the child sees it');
});

// ── the host: the mark stays until a run SUCCEEDS; the app name on screen is the one the person sees ───────────────────────────
const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS', 50, { bounds: { x: 0, y: 0, width: 900, height: 700 } });
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } },
  { element_index: 2, element_token: `p${f.window_id}`, role: 'Button', label: 'Cerca', in_web_content: true, actions: ['invoke'], frame: { x: 500, y: 300, w: 100, h: 40 } }];

/* The reviewer's scene (RA-*): `rifiuta()` true ⇒ cua-driver's `foreground_unavailable`; `modale` ⇒ a dialog of the same process comes in front. */
function scena({ rifiuta, modale = false, exe = 'chrome.exe', titolo = 'Nuova scheda' }) {
  const s = { finestre: [DESKTOP, CHAT].map((x) => ({ ...x, versione: 0 })), linea: [], azioni: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, a) {
      s.linea.push({ nome, argomenti: a });
      if (nome === 'list_windows') return { ok: true, dati: { windows: s.finestre.map(({ versione, ...x }) => ({ ...x })) }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === a.window_id && x.pid === a.pid);
        if (a?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        return { ok: true, dati: { window_title: f.title, app_name: f.app_name, window_bounds: f.bounds, screenshot_width: 1280, screenshot_height: 720, elements: PAGINA(f) },
          immagine: { base64: PNG(f.versione), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        if (rifiuta()) {
          if (modale && !s.finestre.some((x) => x.window_id === 902)) s.finestre.push({ ...w(902, 9001, exe, 'Stampa', s.zMax() + 1), versione: 0 });
          return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false, actual_foreground_window_id: modale ? 902 : 4444 }, immagine: null, errore: 'foreground activation failed' };
        }
        const f = s.finestre.find((x) => x.window_id === a.window_id && x.pid === a.pid);
        if (!f) return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false }, immagine: null, errore: 'foreground activation failed' };
        f.z_index = s.zMax() + 1;
        return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'debug_window_info') return { ok: true, dati: { pid: a.pid, windows: s.finestre.filter((x) => x.pid === a.pid).map((x) => ({ hwnd: x.window_id })) }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        const id = 901 + 10 * s.finestre.filter((x) => x.pid === 9001).length;
        s.finestre.push({ ...w(id, 9001, exe, titolo, s.zMax() + 1), versione: 0 });
        s.finestre.find((x) => x.window_id === CHAT.window_id).z_index = s.zMax() + 1;
        return { ok: true, dati: { pid: 9001, windows: [{ window_id: id }] }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti: a });
      const f = s.finestre.find((x) => x.window_id === 901); if (f) f.versione += 1;
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const rif = (p, re) => { for (const riga of String(p).split('\n')) { const m = /^(e\d+) (\w+) "(.*?)"/u.exec(riga); if (m && re.test(`${m[2]} ${m[3]}`)) return m[1]; } return null; };

/* `premi` = how many times the model presses Cerca before it says done; `rifiutaDa` = from which bring_to_front Windows says no;
   `concedi()` grants the foreground again; `fallisci` = the model ends the run with «done, not successful». */
function preparaOspite({ rifiutaDa = Infinity, modale = false, exe = 'chrome.exe', titolo, premi = 1 } = {}) {
  let portate = 0; let concesso = false; let fallisci = false;
  const a = scena({ rifiuta: () => { portate += 1; return !concesso && portate >= rifiutaDa; }, modale, exe, titolo });
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null });
  const negate = [];
  const giro = async (id) => {
    const prompt = []; const eventi = []; let n = 0;
    const sessione = { testoDellaPersona: 'apri Chrome e premi Cerca', lingua: 'it', sessionId: 'sessione-pp2', giroId: `run-${id}`,
      chiediModello: async ({ contenuto }) => { const p = contenuto?.[0]?.text ?? ''; prompt.push(p); n += 1;
        if (fallisci) return { testo: JSON.stringify({ done: { success: false, note: 'the button is not there' } }), usage: null };
        return { testo: JSON.stringify(n > premi ? { done: { success: true, note: 'ok' } } : { actions: [{ type: 'press', ref: rif(p, /^button Cerca$/u) }] }), usage: null }; },
      chiediDomanda: async (q) => { validaDomandeUtente(q); return { status: 'answered', answers: { [q[0].id]: 'Consenti' } }; },
      emetti: (nome, dati) => { eventi.push({ nome, ...dati }); },
      primoPianoNegato: (app) => { negate.push(app); } };
    const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `pp2-${id}`, segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
    const fine = eventi.find((e) => e.nome === 'talos.computer-use-esito' || e.nome === 'talos.computer-use-fermato');
    return { esito, prompt, fine };
  };
  return { giro, negate, concedi: () => { concesso = true; }, fallisci: () => { fallisci = true; } };
}

test('RA-3 StolenByModal (a dialog of the same process in front) does NOT become primo-piano-negato', async () => {
  const o = preparaOspite({ rifiutaDa: 1, modale: true, premi: 1 });
  const g = await o.giro('a3');
  assert.notEqual(g.fine?.motivo, 'primo-piano-negato', JSON.stringify(g.fine));
  assert.notEqual(g.fine?.nonRiprovare, true);
  assert.ok(g.prompt.length >= 2, `the loop goes on after the dialog: ${g.prompt.length}`);
  assert.ok(!o.negate.includes('chrome'), JSON.stringify(o.negate));
});

test('PP2-06 the mark stays when a later run ends in another way, and is cleared only by a run that succeeds', async () => {
  const o = preparaOspite({ rifiutaDa: 1 });
  const g1 = await o.giro('m1');
  assert.equal(g1.fine?.motivo, 'primo-piano-negato');
  o.concedi(); o.fallisci();
  const g2 = await o.giro('m2');
  assert.notEqual(g2.fine?.esito, 'riuscito', JSON.stringify(g2.fine));
  assert.deepEqual(o.negate, ['chrome'], 'a run that did not succeed leaves the mark on');
  const o2 = preparaOspite({ rifiutaDa: 1 });
  await o2.giro('m3'); o2.concedi();
  const g4 = await o2.giro('m4');
  assert.equal(g4.fine?.esito, 'riuscito', JSON.stringify(g4.fine));
  assert.deepEqual(o2.negate, ['chrome', null], 'a run that succeeds clears it');
});

test('PP2-07 the app name on screen is the one the person sees in the title bar; the mark keeps the file name for the gate', async () => {
  const word = preparaOspite({ rifiutaDa: 1, exe: 'WINWORD.EXE', titolo: 'Documento1 - Word' });
  assert.equal((await word.giro('w1')).fine?.app, 'Word');
  assert.deepEqual(word.negate, ['winword']);
  const info = preparaOspite({ rifiutaDa: 1, exe: 'msinfo32.exe', titolo: 'Informazioni di sistema' });
  assert.equal((await info.giro('w2')).fine?.app, 'Informazioni di sistema');
  assert.deepEqual(info.negate, ['msinfo32']);
  const chrome = preparaOspite({ rifiutaDa: 1, titolo: 'Nuova scheda - Google Chrome' });
  assert.equal((await chrome.giro('w3')).fine?.app, 'Google Chrome');
  const senza = preparaOspite({ rifiutaDa: 1, exe: 'msinfo32.exe', titolo: '' });
  assert.equal((await senza.giro('w4')).fine?.app, 'msinfo32', 'no title: the file name, never empty');
});
