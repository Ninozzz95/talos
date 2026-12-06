/**
 * Judge v3181 (04/12/2026), round 3 of the foreground refusal cure. The reviewer of round 2 (C:/T/rev-rifiuto-pp2-lavoro, REV-2)
 * measured that a second refusal on ANOTHER app replaced the mark: after «chrome» then «winword», `start chrome` passed with no card
 * although no computer use run had succeeded. Now the registry adds the app to the list (no duplicates, case ignored) and only a run
 * that succeeds (the host passes null) clears it; a refusal whose app name is unknown leaves the list as it is.
 * Hermes keeps a denial count that grows at each denial and resets only on an approval (`approval/gate.py:81-95`) and adds a session
 * grant to a set (`approval/gate.py:319-322`); Codex compares Windows command names ignoring case (`windows_dangerous_commands.rs:205`).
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

const CARTELLA = mkdtempSync(join(tmpdir(), 'talos-pp3-progetto-'));
test.after(() => rimuoviCartellaDiProva(CARTELLA));

/** How many cards a shell command raises with the given session consents, in «Workspace write». */
async function carte(comando, consensiSessione) {
  const c = [];
  await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: CARTELLA, consensiSessione,
    chiediApprovazioneFn: async (x) => { c.push(x); return false; } });
  return c.length;
}
const consensiDi = (run) => (typeof run.consensiSessione === 'function' ? run.consensiSessione() : run.consensiSessione);

/** The real registry with a fake computer use host that only records the session it receives (the reviewer's REV-2 setup). */
function nuovoRegistro(t) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-pp3-store-'));
  const runs = []; const sessioni = []; const aperti = giriAperti();
  const registro = createSessionRegistry({ cartellaStore, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    avviaSessioneFn: (input) => { runs.push(input); input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` }); return aperti.resta(input, `t${runs.length}`); },
    preparaEsecuzioneFn: () => ({ cartella: CARTELLA, comandoProva: 'npm test', task: { id: 'task', consegna: 'delega un lavoro' } }),
    attrezziKernelFn: async () => ({ base: [], estesi: [NOME_COMPUTER_USE].map((nome) => ({ nome, descrizione: nome, tokenSchemaStimati: 1 })) }),
    ricercaWebFn: () => ({ ricercaWeb: null }), ospiteLuoghiFn: async () => ({ ok: true, testo: 'luoghi' }),
    ospiteComputerUseFn: async (_n, _a, opzioni) => { sessioni.push(opzioni.sessione); return { ok: true, testo: 'fatto' }; } });
  t.after(async () => { await aperti.chiudiTutti(registro); try { await attendiScritture({ cartellaStore }); } catch { /* */ } await rimuoviCartellaDiProva(cartellaStore); });
  registro.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' });
  const giro = async (id) => { await runs[0].onComputerUseFn(NOME_COMPUTER_USE, { task: id }, { fase: 'esegui', toolCallId: id, segnale: new AbortController().signal }); return sessioni.at(-1); };
  return { runs, giro };
}

const SHELL = ['start chrome', 'taskkill /IM chrome.exe /F', 'taskkill /IM winword.exe /F', 'start winword'];

test('PP3-01 (REV-2) a refusal on Chrome then one on Word: both apps ask; after a run that succeeds, none asks for the mark', async (t) => {
  const { runs, giro } = nuovoRegistro(t);
  (await giro('c1')).primoPianoNegato('chrome');
  assert.equal(await carte('start chrome', consensiDi(runs[0])), 1, 'premise: chrome marked');
  (await giro('c2')).primoPianoNegato('winword');
  for (const comando of SHELL) assert.equal(await carte(comando, consensiDi(runs[0])), 1, `${comando}: no run has succeeded, the mark stays`);
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, ['chrome', 'winword']);
  (await giro('c3')).primoPianoNegato(null); // the host passes null only when a run succeeds (attrezzo.mjs)
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, []);
  for (const comando of SHELL) assert.equal(await carte(comando, consensiDi(runs[0])), await carte(comando, {}), `${comando}: as with no mark at all`);
  assert.equal(await carte('start chrome', consensiDi(runs[0])), 0);
});

test('PP3-02 the same app refused again, in any case, is kept once', async (t) => {
  const { runs, giro } = nuovoRegistro(t);
  for (const app of ['chrome', 'Chrome', 'winword', 'CHROME', 'WinWord']) (await giro(`d-${app}`)).primoPianoNegato(app);
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, ['chrome', 'winword']);
});

test('PP3-03 a refusal whose app is unknown leaves the list as it is; only null (a run that succeeds) clears it', async (t) => {
  const { runs, giro } = nuovoRegistro(t);
  (await giro('u1')).primoPianoNegato('chrome');
  for (const app of ['', undefined, 42]) (await giro('u2')).primoPianoNegato(app);
  assert.deepEqual(consensiDi(runs[0]).appSenzaPrimoPiano, ['chrome']);
  assert.equal(await carte('start chrome', consensiDi(runs[0])), 1);
});

test('PP3-04 with the mark on, spps by name and by process id ask the card; without the mark the same commands do not', async () => {
  const segno = { appSenzaPrimoPiano: ['chrome'] };
  assert.equal(await carte('spps -Name chrome', segno), 1);
  assert.equal(await carte('spps -Id 4940', segno), 1);
  assert.equal(await carte('spps -Id 4940 -Force', segno), 1);
  assert.equal(await carte('spps -Id 4940', {}), 0);
  assert.equal(await carte('spps -Name chrome', {}), 0);
});

// ── the host: a refusal with no app name read never passes null (null means «a run succeeded») ─────────────────────────────────
const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS', 50, { bounds: { x: 0, y: 0, width: 900, height: 700 } });
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } },
  { element_index: 2, element_token: `p${f.window_id}`, role: 'Button', label: 'Cerca', in_web_content: true, actions: ['invoke'], frame: { x: 500, y: 300, w: 100, h: 40 } }];

/* The round 2 scene: from the first bring_to_front Windows answers cua-driver's `foreground_unavailable`; `nomeNelloStato` = the app name the window state reports («» = unreadable). */
function scena({ exe, titolo, nomeNelloStato }) {
  const s = { finestre: [DESKTOP, CHAT].map((x) => ({ ...x, versione: 0 })) };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, a) {
      if (nome === 'list_windows') return { ok: true, dati: { windows: s.finestre.map(({ versione, ...x }) => ({ ...x })) }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === a.window_id && x.pid === a.pid);
        if (a?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        return { ok: true, dati: { window_title: f.title, app_name: nomeNelloStato ?? f.app_name, window_bounds: f.bounds, screenshot_width: 1280, screenshot_height: 720, elements: PAGINA(f) },
          immagine: { base64: PNG(f.versione), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false, actual_foreground_window_id: 4444 }, immagine: null, errore: 'foreground activation failed' };
      if (nome === 'debug_window_info') return { ok: true, dati: { pid: a.pid, windows: s.finestre.filter((x) => x.pid === a.pid).map((x) => ({ hwnd: x.window_id })) }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        const id = 901 + 10 * s.finestre.filter((x) => x.pid === 9001).length;
        s.finestre.push({ ...w(id, 9001, exe, titolo, s.zMax() + 1), versione: 0 });
        s.finestre.find((x) => x.window_id === CHAT.window_id).z_index = s.zMax() + 1;
        return { ok: true, dati: { pid: 9001, windows: [{ window_id: id }] }, immagine: null, errore: null };
      }
      const f = s.finestre.find((x) => x.window_id === 901); if (f) f.versione += 1;
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const rif = (p, re) => { for (const riga of String(p).split('\n')) { const m = /^(e\d+) (\w+) "(.*?)"/u.exec(riga); if (m && re.test(`${m[2]} ${m[3]}`)) return m[1]; } return null; };

async function rifiutoSu({ exe, titolo, nomeNelloStato }) {
  const fn = creaOspiteComputerUse({ aiutante: scena({ exe, titolo, nomeNelloStato }), pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null });
  const negate = []; const eventi = []; let n = 0;
  const sessione = { testoDellaPersona: 'apri Chrome e premi Cerca', lingua: 'it', sessionId: 'sessione-pp3', giroId: 'run-pp3',
    chiediModello: async ({ contenuto }) => { const p = contenuto?.[0]?.text ?? ''; n += 1;
      return { testo: JSON.stringify(n > 1 ? { done: { success: true, note: 'ok' } } : { actions: [{ type: 'press', ref: rif(p, /^button Cerca$/u) }] }), usage: null }; },
    chiediDomanda: async (q) => { validaDomandeUtente(q); return { status: 'answered', answers: { [q[0].id]: 'Consenti' } }; },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); },
    primoPianoNegato: (app) => { negate.push(app); } };
  await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: 'pp3-h', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
  return { negate, fine: eventi.find((e) => e.nome === 'talos.computer-use-esito' || e.nome === 'talos.computer-use-fermato') };
}

test('PP3-05 the host: a refusal on a window with no app name never passes null, so it never clears the marks already there', async () => {
  const noto = await rifiutoSu({ exe: 'chrome.exe', titolo: 'Nuova scheda' });
  assert.equal(noto.fine?.motivo, 'primo-piano-negato', JSON.stringify(noto.fine));
  assert.deepEqual(noto.negate, ['chrome']);
  const ignoto = await rifiutoSu({ exe: 'chrome.exe', titolo: '', nomeNelloStato: '' });
  assert.equal(ignoto.fine?.motivo, 'primo-piano-negato', JSON.stringify(ignoto.fine));
  assert.equal(ignoto.negate.length, 1, JSON.stringify(ignoto.negate));
  assert.notEqual(ignoto.negate[0], null, 'null is kept for a run that succeeds');
});
