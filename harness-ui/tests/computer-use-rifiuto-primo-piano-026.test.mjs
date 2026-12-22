/**
 * Judge v3175 (04/12/2026): Windows refuses to bring the task window to the front (cua-driver `foreground_unavailable`, host code
 * `ForegroundRestricted`). The live run of the day (session a40b2c71, Chrome inside Windows Sandbox) closed every computer_use call as
 * «errori-di-fila» with `causa: null`; the model called computer_use 7 times in 18 turns, then killed Chrome with `taskkill /IM chrome.exe /F`
 * and started it again from the shell with no card (transcript rows 861, 1051, 1087), and the chat never said why.
 * Here: the FIRST refusal closes the task with the true reason «primo-piano-negato», the cause filled in and the «do not retry» sign; the
 * bubble says it in English and Italian with the app name; a shell command on the app of the task asks for the card afterwards.
 * Microsoft Learn, SetForegroundWindow (read 04/12/2026): the lock lifts when the person presses a key or acts, never by retrying.
 * Hermes returns the failed `bring_to_front` at once, with no retry (`hermes-agent-2026-11-27/tools/computer_use/cua_backend_input.py:82-83`).
 * ⛔ No test touches the real screen or the real data: fake helper, fake model, in-memory registry.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from './freno-finto-029.mjs';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';
import { fraseDiFine } from '../frontend/src/components/computer-use/parole.js';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { giriAperti, uscitaCerta } from './aiuto/giri-aperti.mjs'; // uscita 0.2.6: il processo del file esce sempre (PR 118)

uscitaCerta();

const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 900, height: 700 } });
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: f.barra ?? '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } },
  { element_index: 2, element_token: `p${f.window_id}`, role: 'Button', label: 'Cerca', in_web_content: true, actions: ['invoke'], frame: { x: 500, y: 300, w: 100, h: 40 } }];

/* The live scene of the part-2 tests, reduced to Chrome: every call is in `linea`, every input in `azioni`. `rifiuta()` true ⇒ `bring_to_front`
   answers like cua-driver when Windows says no (`tools/bring_to_front.rs:183-195`). */
function scena({ rifiuta }) {
  const s = { finestre: [DESKTOP, CHAT].map((x) => ({ ...x, versione: 0 })), linea: [], azioni: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, a) {
      s.linea.push({ nome, argomenti: a });
      if (nome === 'list_windows') return { ok: true, dati: { windows: s.finestre.map(({ versione, reagisce, ...x }) => ({ ...x })) }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === a.window_id && x.pid === a.pid);
        if (a?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        return { ok: true, dati: { window_title: f.title, app_name: f.app_name, window_bounds: f.bounds, screenshot_width: 1280, screenshot_height: 720, elements: PAGINA(f) },
          immagine: { base64: PNG(f.versione), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        if (rifiuta()) return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false, actual_foreground_window_id: 4444 }, immagine: null, errore: 'foreground activation failed' };
        const f = s.finestre.find((x) => x.window_id === a.window_id && x.pid === a.pid);
        if (!f) return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false }, immagine: null, errore: 'foreground activation failed' };
        f.z_index = s.zMax() + 1;
        return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'debug_window_info') return { ok: true, dati: { pid: a.pid, windows: s.finestre.filter((x) => x.pid === a.pid).map((x) => ({ hwnd: x.window_id })) }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        if (!/chrome/iu.test(String(a.path ?? a.name ?? ''))) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        s.finestre.push({ ...w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', s.zMax() + 1, { reagisce: true }), versione: 0 });
        s.finestre.find((x) => x.window_id === CHAT.window_id).z_index = s.zMax() + 1;
        return { ok: true, dati: { pid: 9001, windows: [{ window_id: 901 }] }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti: a });
      const f = s.finestre.find((x) => x.window_id === 901); if (f) f.versione += 1;
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const rif = (p, re) => { for (const riga of String(p).split('\n')) { const m = /^(e\d+) (\w+) "(.*?)"/u.exec(riga); if (m && re.test(`${m[2]} ${m[3]}`)) return m[1]; } return null; };
const FINE = { done: { success: true, note: 'ok' } };
const premiCerca = (p) => (/Last steps:[\s\S]*passo \d+: premi/u.test(p) ? FINE : { actions: [{ type: 'press', ref: rif(p, /^button Cerca$/u) }] });

async function compito({ rifiutaDopo = Infinity } = {}) {
  let chiamateAlModello = 0;
  const a = scena({ rifiuta: () => chiamateAlModello >= rifiutaDopo });
  const prompt = []; const eventi = []; const negate = [];
  const sessione = { testoDellaPersona: 'apri Chrome e premi Cerca', lingua: 'it', sessionId: 'sessione-pp', giroId: 'run-pp',
    chiediModello: async ({ contenuto }) => { const p = contenuto?.[0]?.text ?? ''; prompt.push(p); chiamateAlModello += 1; return { testo: JSON.stringify(premiCerca(p)), usage: null }; },
    chiediDomanda: async (q) => { validaDomandeUtente(q); return { status: 'answered', answers: { [q[0].id]: 'Consenti' } }; },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); },
    primoPianoNegato: (app) => { negate.push(app); } };
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null });
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: 'pp-1', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
  const fine = eventi.find((e) => e.nome === 'talos.computer-use-esito' || e.nome === 'talos.computer-use-fermato');
  return { a, esito, prompt, eventi, negate, fine };
}

test('PP-01 the first foreground refusal stops the task: one bring_to_front, no input, no second model turn, true reason, cause, «do not retry»', async () => {
  const g = await compito({ rifiutaDopo: 1 });
  assert.equal(g.a.linea.filter((x) => x.nome === 'bring_to_front').length, 1, JSON.stringify(g.a.linea.map((x) => x.nome)));
  assert.deepEqual(g.a.azioni, [], 'nothing reached the window');
  assert.equal(g.prompt.length, 1, 'no further turn of the loop after the refusal');
  assert.equal(g.fine?.motivo, 'primo-piano-negato', JSON.stringify(g.fine));
  assert.equal(g.fine?.esito, 'non-riuscito');
  assert.equal(g.fine?.causa, 'ForegroundRestricted');
  assert.equal(g.fine?.nonRiprovare, true);
  assert.equal(g.fine?.app, 'Google Chrome');
  assert.equal(g.esito.ok, false);
  assert.doesNotMatch(g.esito.testo, /too many failed steps|take another way/u, g.esito.testo);
  assert.match(g.esito.testo, /Do not call computer use again/u, g.esito.testo);
  assert.match(g.esito.testo, /do not close, kill or reopen the app from the shell/u, g.esito.testo);
  assert.ok(g.esito.testo.includes('Tell the person, in their language and with the name of the app in place of <app>: "Windows won\'t let me bring the <app> window to the front, so I\'m stopping. Bring it to the front yourself and tell me to try again."'), g.esito.testo);
  assert.deepEqual(g.negate, ['chrome'], 'the session learns which app Windows kept behind');
});

test('PP-02 the normal task (foreground granted) stays as it was: the click goes, the result stays unverified and cannot clear the mark', async () => {
  const g = await compito();
  assert.ok(g.a.linea.some((x) => x.nome === 'bring_to_front'));
  assert.equal(g.a.azioni.length, 1, JSON.stringify(g.a.azioni));
  assert.equal(g.prompt.length, 2);
  assert.equal(g.fine?.outcome, 'unverified', JSON.stringify(g.fine));
  assert.equal(g.fine?.motivo, 'non-verificato');
  assert.equal(g.fine?.nonRiprovare, false);
  assert.equal(g.esito.outcome, 'unverified');
  assert.deepEqual(g.negate, [], 'unverified results do not clear the mark');
});

test('PP-03 the bubble says it in English and Italian with the app name; without a name it still says why', () => {
  try {
    impostaLingua('en');
    assert.equal(fraseDiFine({ motivo: 'primo-piano-negato', causa: 'ForegroundRestricted', app: 'Google Chrome' }),
      'Windows won\'t let me bring the Google Chrome window to the front, so I\'m stopping. Bring it to the front yourself and tell me to try again.');
    assert.match(fraseDiFine({ motivo: 'primo-piano-negato' }), /^Windows won't let me bring the window of this task to the front/u);
    impostaLingua('it');
    assert.equal(fraseDiFine({ motivo: 'primo-piano-negato', causa: 'ForegroundRestricted', app: 'Google Chrome' }),
      'Windows non lascia portare davanti la finestra di Google Chrome: mi fermo. Portala davanti tu e dimmi di riprovare.');
    assert.match(fraseDiFine({ motivo: 'primo-piano-negato' }), /^Windows non lascia portare davanti la finestra di questo compito: mi fermo/u);
  } finally { impostaLingua('it'); }
});

const gate = (comando, { app = 'chrome', livelloAccesso = 'scrittura-progetto', permessiPerAttrezzo } = {}) => {
  const carte = [];
  return verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso, cartella: join(tmpdir(), 'pp-progetto-finto'), permessiPerAttrezzo,
    consensiSessione: app ? { appSenzaPrimoPiano: app } : {}, chiediApprovazioneFn: async (x) => { carte.push(x); return false; } }).then((r) => ({ r, carte }));
};

test('PP-04 after the refusal a shell command that kills, closes or reopens the app of the task asks for the card (the live commands)', async () => {
  for (const comando of ['taskkill /IM chrome.exe /F', 'start chrome --no-first-run --no-default-browser-check "http://127.0.0.1:47400/compito-h.html"',
    'start chrome "http://127.0.0.1:47400/compito-h.html"', 'powershell -NoProfile -Command "Stop-Process -Name chrome"']) {
    const { r, carte } = await gate(comando);
    assert.equal(carte.length, 1, comando);
    assert.equal(carte[0].sempreNonBasta, true, 'no «for this session» button: it would not hold');
    assert.equal(r.consentito, false, comando);
  }
  const sempre = await gate('taskkill /IM chrome.exe /F', { permessiPerAttrezzo: { shell: 'sempre' } });
  assert.equal(sempre.carte.length, 1, 'shell on «always» asks all the same');
});

test('PP-05 the card stays narrow: other commands, no refusal in the session, Full access (owner law 12/10) ⇒ no card, as before', async () => {
  // safe net (v3185): git that cannot answer in a missing folder asks outside Full access, so the folder exists here
  await mkdir(join(tmpdir(), 'pp-progetto-finto'), { recursive: true });
  assert.equal((await gate('npm test')).carte.length, 0);
  assert.equal((await gate('git status')).carte.length, 0);
  assert.equal((await gate('taskkill /IM chrome.exe /F', { app: null })).carte.length, 0);
  assert.equal((await gate('taskkill /IM chrome.exe /F', { livelloAccesso: 'accesso-pieno' })).carte.length, 0);
  assert.equal((await gate('echo chromebook', {})).carte.length, 0);
});

test('PP-06 the registry port writes the app on the session consents that the kernel gate reads, and clears it', async (t) => {
  const radice = await mkdtemp(join(tmpdir(), 'talos-cu-pp-'));
  const progetto = join(radice, 'progetto');
  await mkdir(progetto, { recursive: true });
  const giri = []; const sessioni = []; const aperti = giriAperti();
  const registro = createSessionRegistry({
    avviaSessioneFn: async (input) => { giri.push(input); input.onEvento({ type: 'RunStarted', threadId: 't1', runId: 'r1' }); return aperti.resta(input, 't1'); },
    modello: 'openai/gpt-x', chiave: 'k', guardaWorkspaceFn: () => () => {},
    preparaEsecuzioneFn: (taskId) => ({ cartella: progetto, comandoProva: 'npm test', task: { id: taskId, consegna: 'apri chrome' } }),
    attrezziKernelFn: async () => ({ base: [], estesi: [NOME_COMPUTER_USE].map((nome) => ({ nome, descrizione: nome, tokenSchemaStimati: 1 })) }),
    ricercaWebFn: () => ({ ricercaWeb: null }),
    ospiteLuoghiFn: async () => ({ ok: true, testo: 'luoghi' }),
    ospiteComputerUseFn: async (_nome, _argomenti, opzioni) => { sessioni.push(opzioni.sessione); return { ok: true, testo: 'fatto' }; },
  });
  registro.avvia('task-vero', {});
  t.after(async () => { await aperti.chiudiTutti(registro); await rimuoviCartellaDiProvaAttesa(radice); });
  await giri[0].onComputerUseFn(NOME_COMPUTER_USE, { task: 'x' }, { fase: 'esegui', toolCallId: 'c1', segnale: new AbortController().signal });
  const s = sessioni.at(-1);
  assert.equal(typeof s.primoPianoNegato, 'function');
  s.primoPianoNegato('chrome');
  const carte = [];
  const chiedi = (consensiSessione) => verificaPermessoScrittura({ tipo: 'shell', comando: 'taskkill /IM chrome.exe /F' }, { livelloAccesso: 'scrittura-progetto', cartella: progetto,
    consensiSessione, chiediApprovazioneFn: async (x) => { carte.push(x); return false; } });
  await chiedi(giri[0].consensiSessione);
  assert.equal(carte.length, 1, 'the gate of the same session sees the refusal');
  s.primoPianoNegato(null);
  await chiedi(giri[0].consensiSessione);
  assert.equal(carte.length, 1, 'cleared: back to no card');
});
