/**
 * Urgent computer use cure, FIFTH round (judge v2843, owner yes 28/11 14:30; brief BRIEF-CU-URGENTE-GIRO-5-2026-11-28.md). Six items seen
 * live in round 4 (CU-URGENTE-PROVE-DAL-VIVO-GIRO-4-2026-11-28.md), each red on 4947d72ba and green on this branch:
 *  (a) the consent card says «consent», never «payment» (Chrome's own reload button «Ricarica» is not a top-up); the most private choice
 *      passes without a card and is the one TALOS presses for an «Accept all»; «Reject all» passes only when it is the most closed choice;
 *  (b) Notepad opens the file the person's words name, as an argument; Ctrl+N only when no file is named;
 *  (c) a dialog button pressed by its UIA pattern that changes nothing but the caret or a highlight is «nessun-effetto», the next press
 *      goes to the foreground, the third identical one is blocked;
 *  (d) at the end TALOS closes only the Notepad tab it created or opened (title checked just before, nothing unsaved), Esc on its own
 *      dialog first, never the person's tab or window, never the process;
 *  (e) «verificato: true» when the objective outcome proves it (file created, UIA property read again);
 *  (f) Windows Settings already open (only the ApplicationFrameHost frame is listed): the frame is read, and its child window is read
 *      when the frame has no tree.
 * Real loop and host, fake helper with a live scene (round-4 scene, copied), fake model: no test touches the real screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE, AVVISO_AZIONE_RIPETUTA, RIGA_SOLO_VISTA, tastiCheScrivono } from './freno-finto-029.mjs';
import { schermateUguali, improntaRidotta } from '../src/computer-use/confronto-schermate.mjs';
import { segniDellEffetto } from '../src/computer-use/esito-oggettivo.mjs';
import { deflateSync } from 'node:zlib';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

// a PNG header (1280x720) and a trailing byte: two versions of the same window differ only in that byte (the comparison falls back to the hash)
const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 900, height: 700 } }); // pid 1 = pidDiTalos
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const NOTE_DELLA_PERSONA = w(777, 55, 'Notepad.exe', 'appunti.txt - Blocco note', 45);
// `sempreSopra`: WS_EX_TOPMOST, it stays above every window the task opens or brings in front
const AMD = w(950, 4400, 'amdow.exe', 'AMD DVR Overlay', 99, { bounds: { x: 0, y: 0, width: 3840, height: 2160 }, sempreSopra: true });
const BROWSER = new Set(['chrome', 'msedge', 'firefox']);
const app = (x) => String(x?.app_name ?? '').toLowerCase().replace(/\.exe$/u, '');
const EDITOR = (f) => [{ element_index: 1, element_token: `t${f.window_id}`, role: 'Document', label: 'Editor di testo', frame: { x: 10, y: 60, w: 1200, h: 600 } },
  { element_index: 2, element_token: `p${f.window_id}`, role: 'Button', label: 'OK', frame: { x: 500, y: 300, w: 100, h: 40 } }];
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: f.barra ?? '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } },
  { element_index: 2, element_token: `p${f.window_id}`, role: 'Button', label: 'Cerca', in_web_content: true, actions: ['invoke'], frame: { x: 500, y: 300, w: 100, h: 40 } }];

/**
 * A live scene. Each window may carry `elementi(f, s)` (its UIA rows), `reagisce` (its pixels change after every input sent to it) and
 * `vuotaPerLetture` (the first n reads give no element: a dialog that has just appeared). `alInput(nome, argomenti, s)` lets a test open a
 * dialog on Ctrl+S, rename a tab on Ctrl+N, renumber rows after typing. Every read, launch and input is recorded.
 */
function scena({ finestre = [], lancia = null, alInput = null } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [], inArrivo: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  const conToken = (tok) => s.finestre.find((x) => (typeof x.elementi === 'function' ? x.elementi(x, s) : (BROWSER.has(app(x)) ? PAGINA(x) : EDITOR(x))).some((e) => e.element_token === tok));
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        for (const x of s.inArrivo) if (x.ritardo-- <= 0) s.finestre.push(x.finestra);
        s.inArrivo = s.inArrivo.filter((x) => x.ritardo >= 0);
        return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(({ elementi, reagisce, versione, vuotaPerLetture, sempreSopra, ...x }) => ({ ...x })) }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        s.letture.push(argomenti.window_id);
        if (!f) return { ok: true, dati: {}, immagine: null, errore: null };
        let elements = typeof f.elementi === 'function' ? f.elementi(f, s) : (BROWSER.has(app(f)) ? PAGINA(f) : EDITOR(f));
        if (f.vuotaPerLetture > 0) { f.vuotaPerLetture -= 1; elements = []; }
        return { ok: true, dati: { window_title: f.title, app_name: f.app_name, window_bounds: f.bounds, screenshot_width: 1280, screenshot_height: 720, elements },
          immagine: { base64: PNG(f.versione), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (!f) return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false }, immagine: null, errore: 'foreground activation failed' };
        // an owned dialog stays above its owner (Microsoft Learn, «Window Features», Owned Windows)
        const sopra = s.finestre.filter((x) => x.proprietario === f.window_id);
        Object.assign(f, { z_index: s.zMax() + 1, minimized: false, is_on_screen: true });
        for (const x of sopra) x.z_index = s.zMax() + 1;
        for (const x of s.finestre.filter((y) => y.sempreSopra)) x.z_index = s.zMax() + 1;
        return { ok: true, dati: { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'debug_window_info') {
        // cua-driver `tools/debug_window_info.rs:126-137`: the visible windows of the pid WITHOUT an owner (a dialog has one)
        s.debug = (s.debug ?? 0) + 1;
        return { ok: true, dati: { pid: argomenti.pid, windows: s.finestre.filter((x) => x.pid === argomenti.pid && !x.proprietario && x.is_on_screen !== false)
          .map((x) => ({ hwnd: x.window_id, class_name: 'Notepad' })) }, immagine: null, errore: null };
      }
      if (nome === 'launch_app') {
        s.lanci.push(argomenti);
        const r = typeof lancia === 'function' ? lancia(argomenti, s) : null;
        if (!r) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        for (const x of r.windows ?? []) {
          const f = { versione: 0, ...x, z_index: x.z_index ?? s.zMax() + 1 };
          if (r.ritardo) s.inArrivo.push({ finestra: f, ritardo: r.ritardo }); else s.finestre.push(f);
        }
        const chat = s.finestre.find((x) => x.window_id === CHAT.window_id); if (chat) chat.z_index = s.zMax() + 1;
        for (const x of s.finestre.filter((y) => y.sempreSopra)) x.z_index = s.zMax() + 1;
        return { ok: true, dati: { pid: r.pid ?? null, windows: r.ritardo ? [] : (r.windows ?? []).map((x) => ({ window_id: x.window_id })) }, immagine: null, errore: null };
      }
      s.azioni.push({ nome, argomenti });
      const bersaglio = argomenti.element_token ? conToken(argomenti.element_token) : s.finestre.find((x) => x.window_id === argomenti.window_id);
      if (bersaglio?.reagisce) bersaglio.versione += 1;
      if (typeof alInput === 'function') alInput(nome, argomenti, s, bersaglio);
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const lancia = (re) => (a) => re.test(String(a.path ?? a.name ?? a.urls?.[0] ?? ''));
const nuovaChrome = (id = 901, pid = 9001) => (a) => (lancia(/chrome/iu)(a) ? { pid, windows: [w(id, pid, 'chrome.exe', 'Nuova scheda - Google Chrome', undefined, { barra: String(a.additional_arguments?.at(-1) ?? '').replace(/^https:\/\//u, ''), reagisce: true })] } : null);
function pngVero(w, h, colore) {
  const righe = [];
  for (let y = 0; y < h; y += 1) { const r = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x += 1) colore(x, y).forEach((v, k) => { r[1 + x * 3 + k] = v; }); righe.push(r); }
  const pezzo = (tipo, dati) => { const l = Buffer.alloc(4); l.writeUInt32BE(dati.length); const t = Buffer.from(tipo, 'ascii'); return Buffer.concat([l, t, dati, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pezzo('IHDR', ihdr), pezzo('IDAT', deflateSync(Buffer.concat(righe))), pezzo('IEND', Buffer.alloc(0))]).toString('base64');
}

async function compito(a, { testo, risposte, scelta = 'Consenti', livello = 'scrittura-progetto', giroId = 'g5', ospite = {} }) {
  const carte = []; const prompt = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-g5', giroId,
    chiediModello: async ({ contenuto }) => { const p = contenuto?.[0]?.text ?? ''; prompt.push(p); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(typeof x === 'function' ? x(p, n) : x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push({ domanda: q[0].question, opzioni: q[0].options.map((o) => o.label) }); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1, 1, 1],
    percorsoProgramma: () => null, leggiFile: () => null, ...ospite });
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `g5-${giroId}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const esiti = eventi.filter((e) => e.fase === 'esito');
  const fine = eventi.find((e) => 'verificato' in e && 'passi' in e) ?? null;
  return { esito, carte, prompt, eventi, esiti, fine, domande: carte.map((c) => c.domanda) };
}
const rif = (p, re) => { for (const riga of String(p).split('\n')) { const m = /^(e\d+) (\w+) "(.*?)"/u.exec(riga); if (m && re.test(`${m[2]} ${m[3]}`)) return m[1]; } return null; };
const FINE = { done: { success: true, note: 'ok' } };
const esitiDi = (g, tipo) => g.esiti.filter((e) => e.tipo === tipo);
const nuovoNotepad = ({ id = 801, pid = 8001, titolo = 'Senza titolo - Blocco note', ...extra } = {}) => (a) => (lancia(/notepad/iu)(a)
  ? { pid, windows: [w(id, pid, 'Notepad.exe', titolo, undefined, extra)] } : null);
const conCartaDi = (re) => (g) => g.domande.filter((d) => re.test(d));

// ---------------- (a) the consent card, the reload button, the most private choice ----------------
const TOOLBAR = (f) => [
  { element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: 'youtube.com', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: 'ricarica', role: 'Button', label: 'Ricarica', frame: { x: 100, y: 20, w: 30, h: 30 } }];
const PAGINA_VUOTA = (f) => [...TOOLBAR(f), { element_index: 2, element_token: 'doc', role: 'Document', label: 'YouTube', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 300 } }];
const BANNER = (f) => [...TOOLBAR(f),
  { element_index: 2, element_token: 'testo', role: 'Text', label: 'Usiamo cookie e dati per fornire i servizi', in_web_content: true, frame: { x: 950, y: 400, w: 300, h: 40 } },
  { element_index: 3, element_token: 'rifiuta-tutto', role: 'Button', label: 'Rifiuta tutto', in_web_content: true, actions: ['invoke'], frame: { x: 950, y: 500, w: 100, h: 40 } },
  { element_index: 4, element_token: 'rifiuta', role: 'Button', label: 'Rifiuta', in_web_content: true, actions: ['invoke'], frame: { x: 1060, y: 500, w: 60, h: 40 } },
  { element_index: 5, element_token: 'accetta-tutto', role: 'Button', label: 'Accetta tutto', in_web_content: true, actions: ['invoke'], frame: { x: 1130, y: 500, w: 100, h: 40 } },
  { element_index: 6, element_token: 'altre', role: 'Button', label: 'Altre opzioni', in_web_content: true, actions: ['invoke'], frame: { x: 950, y: 560, w: 150, h: 40 } }];
const chromeCon = (elementi) => (a) => (lancia(/chrome/iu)(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'YouTube - Google Chrome', undefined, { barra: 'youtube.com', reagisce: true, elementi })] } : null);
const conPagamento = /pagamento|payment/iu;
const fermaSullaCarta = (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma');

test('G5-a1 a click in the dark on a page with Chrome\'s own reload button «Ricarica» is not a payment: no card, the click goes', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(PAGINA_VUOTA) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'click', x: 1000, y: 650 }] } : FINE)] });
  assert.deepEqual(conCartaDi(conPagamento)(g), [], JSON.stringify(g.domande));
  assert.equal(g.eventi.filter((e) => e.protezione === 'pagamento').length, 0, JSON.stringify(g.eventi.filter((e) => e.protezione)));
  assert.deepEqual(a.azioni.filter((x) => x.nome === 'click').map((x) => [x.argomenti.x, x.argomenti.y]), [[1000, 650]]);
});

test('G5-a1 «Ricarica» inside the page (a top-up button of a phone operator) is still a payment', async () => {
  const PAGINA_RICARICA = (f) => [...TOOLBAR(f), { element_index: 2, element_token: 'doc', role: 'Document', label: 'Operatore', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 300 } },
    { element_index: 3, element_token: 'ricarica-pagina', role: 'Button', label: 'Ricarica', in_web_content: true, actions: ['invoke'], frame: { x: 300, y: 400, w: 150, h: 40 } }];
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(PAGINA_RICARICA) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', scelta: fermaSullaCarta, risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'click', x: 1000, y: 650 }] } : FINE)] });
  assert.equal(conCartaDi(conPagamento)(g).length, 1, JSON.stringify(g.domande));
});

test('G5-a2 «Accetta tutto» pressed by ref on a cookie banner: TALOS presses the most closed choice «Rifiuta tutto» instead, without a card', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(BANNER) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^button Accetta tutto$/u) }] } : FINE)] });
  assert.deepEqual(a.azioni.filter((x) => x.nome === 'click').map((x) => x.argomenti.element_token), ['rifiuta-tutto'], JSON.stringify(a.azioni));
  assert.deepEqual(g.domande.filter((d) => !/vuole usare questo computer/u.test(d)), [], JSON.stringify(g.domande));
  assert.match(g.prompt[1], /TALOS pressed "Rifiuta tutto" instead of "Accetta tutto"/u);
});

test('G5-a2 «Rifiuta tutto» is the most closed choice: it passes by itself, no card, no protection; «Rifiuta» with «Rifiuta tutto» on screen becomes «Rifiuta tutto»', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(BANNER) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^button Rifiuta tutto$/u) }] } : FINE)] });
  assert.deepEqual(a.azioni.filter((x) => x.nome === 'click').map((x) => x.argomenti.element_token), ['rifiuta-tutto']);
  assert.equal(g.eventi.filter((e) => e.protezione).length, 0, JSON.stringify(g.eventi.filter((e) => e.protezione)));
  const b = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(BANNER) });
  const h = await compito(b, { testo: 'apri Chrome e cerca gattini su YouTube', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^button Rifiuta$/u) }] } : FINE)] });
  assert.deepEqual(b.azioni.filter((x) => x.nome === 'click').map((x) => x.argomenti.element_token), ['rifiuta-tutto'], JSON.stringify(b.azioni));
  assert.deepEqual(h.domande.filter((d) => !/vuole usare questo computer/u.test(d)), []);
});

test('G5-a2 a click in the dark that the model says is «Accetta tutto» (the banner not in the tree) never goes; «Rifiuta tutto» in the dark goes', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(PAGINA_VUOTA) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'click', x: 1000, y: 650, what: 'Accetta tutto' }] }
    : (n === 2 ? { actions: [{ type: 'click', x: 1100, y: 650, what: 'Rifiuta tutto' }] } : FINE))] });
  assert.deepEqual(a.azioni.filter((x) => x.nome === 'click').map((x) => [x.argomenti.x, x.argomenti.y]), [[1100, 650]], JSON.stringify(a.azioni));
  assert.deepEqual(g.domande.filter((d) => !/vuole usare questo computer/u.test(d)), [], JSON.stringify(g.domande));
  assert.match(g.prompt[1], /most private choice/u);
});

test('G5-a3 the consent card says «consenso» in plain words, never «pagamento» nor «fare una casella»', async () => {
  const TERMINI = (f) => [...TOOLBAR(f), { element_index: 2, element_token: 'termini', role: 'CheckBox', label: 'Accetto i termini e le condizioni del servizio', in_web_content: true, frame: { x: 300, y: 400, w: 300, h: 24 } }];
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(TERMINI) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', scelta: fermaSullaCarta, risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^checkbox Accetto/u) }] } : FINE)] });
  const carta = g.domande.filter((d) => !/vuole usare questo computer/u.test(d));
  assert.equal(carta.length, 1, JSON.stringify(g.domande));
  assert.match(carta[0], /^TALOS sta per dare un consenso \(cookie, condizioni o permessi\)\./u);
  assert.doesNotMatch(carta[0], /pagamento|fare una casella/u);
});

// ---------------- (b) Notepad opened on the file the words name ----------------
const FILE_B = 'C:\\T\\cu-giro5\\nota prova.txt';
test('G5-b the words name an existing file: Notepad is launched with that file as its argument, and no Ctrl+N', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ titolo: 'nota prova.txt - Blocco note' }) });
  await compito(a, { testo: `apri Blocco note e leggi il file ${FILE_B} e dimmi cosa c'è`, risposte: [FINE],
    ospite: { leggiFile: (p) => (p === FILE_B ? { file: true, mtimeMs: 1 } : null) } });
  assert.deepEqual(a.lanci.map((x) => x.additional_arguments ?? []), [[FILE_B]], JSON.stringify(a.lanci));
  assert.equal(a.azioni.filter((x) => x.nome === 'press_key' && x.argomenti.key === 'n').length, 0);
});

test('G5-b a file that does not exist is never an argument: the blank sheet comes from Ctrl+N as before', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ titolo: 'vecchia.txt - Blocco note' }) });
  await compito(a, { testo: `apri Blocco note e leggi il file ${FILE_B}`, risposte: [FINE] });
  assert.deepEqual(a.lanci.map((x) => x.additional_arguments ?? []), [[]]);
  assert.equal(a.azioni.filter((x) => x.nome === 'press_key' && x.argomenti.key === 'n').length, 1);
});

// ---------------- (c) a dialog button pressed by its pattern, with only the caret and a highlight changing ----------------
// 640x360 captures of the «Apri» dialog: the name field (with its caret) and the drop-down button of its combo box change at every read
const GRIGIO = [200, 200, 200];
const cattura = (k) => pngVero(640, 360, (x, y) => {
  if (y >= 200 && y < 220 && x >= 100 && x < 400) return x === 110 && y > 202 && y < 217 && k % 2 === 1 ? [0, 0, 0] : [255, 255, 255];
  if (y >= 200 && y < 220 && x >= 400 && x < 420) return k % 2 === 1 ? [229, 229, 229] : [230, 230, 230];
  if (y >= 300 && y < 320 && x >= 450 && x < 510) return [180, 180, 180];
  return GRIGIO;
});
const APRI = (owner, { id = 802 } = {}) => w(id, owner.pid, 'Notepad.exe', 'Apri', undefined, { proprietario: owner.window_id, bounds: { x: 10, y: 0, width: 640, height: 360 },
  elementi: () => [{ element_index: 1, element_token: 'combo', role: 'ComboBox', label: 'Nome file:', frame: { x: 108, y: 198, w: 324, h: 24 }, screenshot_frame: { x: 98, y: 198, w: 324, h: 24 } },
    { element_index: 2, element_token: 'nome', role: 'Edit', label: 'Nome file:', value: 'C:\\T\\x.txt', parent_index: 1, frame: { x: 110, y: 200, w: 300, h: 20 }, screenshot_frame: { x: 100, y: 200, w: 300, h: 20 } },
    { element_index: 3, element_token: 'apri', role: 'Button', label: 'Apri', frame: { x: 460, y: 300, w: 60, h: 20 }, screenshot_frame: { x: 450, y: 300, w: 60, h: 20 } }] });
// Ctrl+O on the editor opens «Apri» above the task window; `chiude` = pressing «Apri» closes it
const apriDialogo = ({ chiude = false } = {}) => (nome, argomenti, s, f) => {
  if (nome === 'press_key' && argomenti.key === 'o' && argomenti.modifiers?.includes('ctrl') && f && !s.finestre.some((x) => x.title === 'Apri')) {
    s.finestre.push({ ...APRI(f), z_index: s.zMax() + 1, versione: 0 });
  }
  if (chiude && nome === 'click' && argomenti.element_token === 'apri') s.finestre = s.finestre.filter((x) => x.title !== 'Apri');
};
// the dialog's captures are real PNGs (caret on/off); a window that is gone answers like the real helper, with an error
const conCatture = (a) => {
  const vera = a.chiama; let k = 0;
  a.chiama = async (nome, arg, ...r) => {
    if (nome !== 'get_window_state') return vera(nome, arg, ...r);
    const f = a.finestre.find((x) => x.window_id === arg.window_id && x.pid === arg.pid);
    if (!f) { a.linea.push({ nome, argomenti: arg }); return { ok: false, dati: { code: 'window_not_found' }, immagine: null, errore: `No window with window_id ${arg.window_id} exists.` }; }
    const x = await vera(nome, arg, ...r);
    if (f.title === 'Apri' && x?.immagine) { k += 1; x.immagine = { base64: cattura(k), mime: 'image/png' }; if (x.dati) { x.dati.screenshot_width = 640; x.dati.screenshot_height = 360; } }
    return x;
  };
  return a;
};
const modelloCheApre = (volte) => { let premute = 0; return (p) => {
  if (/title "Apri"/u.test(p)) { premute += 1; return premute <= volte ? { actions: [{ type: 'press', ref: rif(p, /^button Apri$/u) }] } : FINE; }
  return premute > 0 ? FINE : { actions: [{ type: 'keys', ref: rif(p, /^field Editor/u), keys: 'ctrl+o' }] };
}; };

test('G5-c precondition: the two dialog captures differ only by the caret and the highlight, and their reduced fingerprints are equal', () => {
  assert.notEqual(cattura(1), cattura(2));
  assert.equal(schermateUguali(cattura(1), cattura(2)), false, 'without the zones the caret and the highlight look like a change');
  assert.equal(improntaRidotta(cattura(1)), improntaRidotta(cattura(2)));
  // the zone of the combo box (caret and drop-down) excluded: the same screen
  assert.equal(schermateUguali(cattura(1), cattura(2), { zone: [{ x: 98, y: 198, w: 324, h: 24 }] }), true);
  // a change outside the zone still counts
  const altra = pngVero(640, 360, (x, y) => (y >= 50 && y < 90 && x >= 50 && x < 250 ? [0, 120, 0] : GRIGIO));
  assert.equal(schermateUguali(pngVero(640, 360, () => GRIGIO), altra, { zone: [{ x: 98, y: 198, w: 324, h: 24 }] }), false);
});

test('G5-c «Apri» pressed in the background changes only the caret: «nessun-effetto», the second press in the foreground, the third blocked', async () => {
  const a = conCatture(scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: apriDialogo() }));
  const g = await compito(a, { testo: 'apri Blocco note e apri il file C:\\T\\x.txt', risposte: [modelloCheApre(3)] });
  const premi = esitiDi(g, 'premi');
  assert.deepEqual(premi.map((e) => e.motivo), ['nessun-effetto', 'nessun-effetto', 'azione-ripetuta'], JSON.stringify(g.esiti));
  assert.deepEqual(a.azioni.filter((x) => x.nome === 'click' && x.argomenti.element_token === 'apri').map((x) => x.argomenti.delivery_mode), ['background', 'foreground']);
  assert.ok(g.prompt.some((p) => p.includes(AVVISO_AZIONE_RIPETUTA)), 'the fixed warning after the second');
});

test('G5-c «Apri» that closes the dialog is an effect proven by the windows: «confermata», even though the dialog cannot be captured any more', async () => {
  const a = conCatture(scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: apriDialogo({ chiude: true }) }));
  const g = await compito(a, { testo: 'apri Blocco note e apri il file C:\\T\\x.txt', risposte: [modelloCheApre(1)] });
  assert.deepEqual(esitiDi(g, 'premi').map((e) => e.esito), ['confermata'], JSON.stringify(g.esiti));
  assert.deepEqual(segniDellEffetto({ davanti: 802, finestre: new Set([801, 802]) }, { davanti: 801, finestre: new Set([801]) }), ['finestra-davanti', 'finestra-chiusa']);
});

test('G5-c a press whose only effect is one digit (as small as a caret) is an effect read from the elements: never «no effect», never blocked', async () => {
  let conto = 0;
  const a = conCatture(scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: (nome, argomenti, s, f) => {
    apriDialogo()(nome, argomenti, s, f);
    if (nome === 'click' && argomenti.element_token === 'apri') conto += 1;
    const d = s.finestre.find((x) => x.title === 'Apri');
    if (d && !d.conConto) { const veri = d.elementi; d.conConto = true;
      d.elementi = () => [...veri(), { element_index: 4, element_token: 'conto', role: 'Text', label: `Contatore: ${conto}`, frame: { x: 110, y: 240, w: 80, h: 20 }, screenshot_frame: { x: 100, y: 240, w: 80, h: 20 } }]; }
  } }));
  const g = await compito(a, { testo: 'apri Blocco note e apri il file C:\\T\\x.txt', risposte: [modelloCheApre(4)] });
  assert.equal(conto, 4, JSON.stringify(g.esiti));
  assert.deepEqual(esitiDi(g, 'premi').map((e) => e.motivo), Array(4).fill('stato-cambiato'), JSON.stringify(g.esiti));
  assert.ok(!g.prompt.some((p) => p.includes('had no effect')), 'the model is never told that a press that worked did nothing');
});

// ---------------- (d) cleaning up at the end: only TALOS's tab, title checked just before ----------------
const NOTE_PERSONA = w(777, 55, 'Notepad.exe', 'appunti.txt - Blocco note', 45);
// Notepad of Windows 11: Ctrl+N gives the blank tab, Ctrl+W closes the selected tab (the restored tab of the person comes back in front)
const schede = ({ dopoCtrlW = 'vecchia.txt - Blocco note' } = {}) => (nome, argomenti, s, f) => {
  if (!f || f.window_id !== 801) return;
  if (nome === 'press_key' && argomenti.key === 'n' && argomenti.modifiers?.includes('ctrl')) f.title = 'Senza titolo - Blocco note';
  if (nome === 'press_key' && argomenti.key === 'w' && argomenti.modifiers?.includes('ctrl')) f.title = dopoCtrlW;
  if ((nome === 'type_text' || nome === 'set_value') && /^Senza titolo/u.test(f.title)) f.title = `*${f.title}`;
  if (nome === 'hotkey' && argomenti.keys?.join('+') === 'ctrl+tab') f.title = 'appunti.txt - Blocco note';
};
const ctrlW = (a) => a.azioni.filter((x) => x.nome === 'press_key' && x.argomenti.key === 'w' && x.argomenti.modifiers?.includes('ctrl'));
const versoLaPersona = (a) => a.azioni.filter((x) => x.argomenti.window_id === 777 || x.argomenti.pid === 55 || String(x.argomenti.element_token ?? '').endsWith('777'));

test('G5-d the blank tab TALOS made with Ctrl+N is closed at the end with Ctrl+W, after the title is checked; nothing goes to the person\'s Notepad', async () => {
  const a = scena({ finestre: [DESKTOP, NOTE_PERSONA, CHAT], lancia: nuovoNotepad({ titolo: 'vecchia.txt - Blocco note' }), alInput: schede() });
  await compito(a, { testo: 'apri Blocco note e guarda', risposte: [FINE] });
  assert.deepEqual(ctrlW(a).map((x) => x.argomenti.element_token), ['t801'], JSON.stringify(a.azioni));
  const i = a.linea.findIndex((x) => x.nome === 'press_key' && x.argomenti.key === 'w');
  const lettura = a.linea.slice(0, i).map((x) => x.nome).lastIndexOf('get_window_state');
  assert.ok(lettura >= 0 && a.linea.slice(lettura, i).some((x) => x.nome === 'get_window_state' && x.argomenti.window_id === 801), 'the title is read just before closing');
  assert.deepEqual(versoLaPersona(a), []);
  assert.equal(a.linea.filter((x) => x.nome === 'kill_app').length, 0, 'the process is never closed');
});

test('G5-d a tab with unsaved changes («*Senza titolo») or a tab that is no longer TALOS\'s (the person\'s, in front) is never closed', async () => {
  const a = scena({ finestre: [DESKTOP, NOTE_PERSONA, CHAT], lancia: nuovoNotepad({ titolo: 'vecchia.txt - Blocco note' }), alInput: schede() });
  await compito(a, { testo: 'apri Blocco note e scrivi ciao', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'type', ref: rif(p, /^field Editor/u), text: 'ciao' }] } : FINE)] });
  assert.deepEqual(ctrlW(a), [], 'unsaved: left as it is');
  const b = scena({ finestre: [DESKTOP, NOTE_PERSONA, CHAT], lancia: nuovoNotepad({ titolo: 'vecchia.txt - Blocco note' }), alInput: schede() });
  await compito(b, { testo: 'apri Blocco note e guarda', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'keys', keys: 'ctrl+tab' }] } : FINE)] });
  assert.deepEqual(ctrlW(b), [], 'the tab in front is the person\'s now');
});

test('G5-d the task\'s own dialog left open («Apri») gets Esc first, then TALOS\'s blank tab is closed', async () => {
  const a = scena({ finestre: [DESKTOP, NOTE_PERSONA, CHAT], lancia: nuovoNotepad({ titolo: 'vecchia.txt - Blocco note' }),
    alInput: (nome, arg, s, f) => {
      apriDialogo()(nome, arg, s, f); schede()(nome, arg, s, f);
      if (nome === 'press_key' && arg.key === 'escape' && arg.window_id === 802) s.finestre = s.finestre.filter((x) => x.window_id !== 802);
    } });
  await compito(a, { testo: 'apri Blocco note e apri un file', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'keys', ref: rif(p, /^field Editor/u), keys: 'ctrl+o' }] } : FINE)] });
  const esc = a.azioni.filter((x) => x.nome === 'press_key' && x.argomenti.key === 'escape');
  assert.deepEqual(esc.map((x) => x.argomenti.window_id), [802], JSON.stringify(a.azioni));
  assert.deepEqual(ctrlW(a).map((x) => x.argomenti.element_token), ['t801']);
  assert.deepEqual(versoLaPersona(a), []);
});

// ---------------- (e) «verificato» true when the objective outcome proves it ----------------
const DIALOGO_SALVA = (owner) => w(803, owner.pid, 'Notepad.exe', 'Salva con nome', undefined, { proprietario: owner.window_id, bounds: { x: 10, y: 0, width: 1300, height: 700 },
  elementi: (f) => [{ element_index: 1, element_token: 'nome', role: 'Edit', label: 'Nome file:', value: f.nome ?? '*.txt' },
    { element_index: 2, element_token: 'salva', role: 'Button', label: 'Salva' }] });
const salva = (nome, argomenti, s, f) => {
  if (nome === 'press_key' && argomenti.key === 's' && argomenti.modifiers?.includes('ctrl') && f && !s.finestre.some((x) => x.title === 'Salva con nome')) {
    s.finestre.push({ ...DIALOGO_SALVA(f), z_index: s.zMax() + 1, versione: 0 });
  }
  const d = s.finestre.find((x) => x.title === 'Salva con nome');
  if (d && (nome === 'set_value' || nome === 'type_text') && argomenti.element_token === 'nome') d.nome = argomenti.value ?? argomenti.text;
  if (d && nome === 'click' && argomenti.element_token === 'salva') {
    s.salvato = d.nome; s.finestre = s.finestre.filter((x) => x !== d);
    const o = s.finestre.find((x) => x.window_id === 801); if (o) o.title = `${String(d.nome).split('\\').at(-1)} - Blocco note`;
  }
};
const FILE_E = 'C:\\T\\cu-giro5\\e1.txt';
const modelloCheSalva = (p) => {
  if (/title "Salva con nome"/u.test(p)) return { actions: [{ type: 'type', ref: rif(p, /^field Nome file/u), text: FILE_E }, { type: 'press', ref: rif(p, /^button Salva$/u) }] };
  return /passo \d+: premi/u.test(p) ? FINE : { actions: [{ type: 'keys', ref: rif(p, /^field Editor/u), keys: 'ctrl+s' }] };
};

test('G5-e the file the words name did not exist and exists after the task: verificato true, and the result says it', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: salva });
  const g = await compito(a, { testo: `apri Blocco note e salva il file come ${FILE_E}`, risposte: [modelloCheSalva],
    ospite: { leggiFile: (p) => (p === FILE_E && a.salvato === FILE_E ? { file: true, mtimeMs: 5 } : null) } });
  assert.equal(a.salvato, FILE_E);
  assert.equal(g.fine?.verificato, true, JSON.stringify(g.fine));
  assert.match(g.esito.testo, /result verified/u);
  assert.doesNotMatch(g.esito.testo, /not verified/u);
});

test('G5-e a property read again after the UIA pattern (the checkbox) proves it; a press without effect does not (verificato stays null)', async () => {
  const CASELLA = (f) => [{ element_index: 1, element_token: `t${f.window_id}`, role: 'Document', label: 'Editor di testo', frame: { x: 10, y: 60, w: 1200, h: 600 } },
    { element_index: 2, element_token: 'casella', role: 'CheckBox', label: 'A capo automatico', selected: f.spunta === true, frame: { x: 500, y: 300, w: 160, h: 24 } }];
  const premiUnaVolta = (re) => (p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, re) }] } : FINE);
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ elementi: CASELLA }), alInput: (nome, arg, s, f) => { if (nome === 'click' && arg.element_token === 'casella' && f) f.spunta = !f.spunta; } });
  const g = await compito(a, { testo: 'apri Blocco note e attiva A capo automatico', risposte: [premiUnaVolta(/^checkbox A capo/u)] });
  assert.equal(g.fine?.verificato, true, JSON.stringify(g.fine));
  const b = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad() });
  const h = await compito(b, { testo: 'apri Blocco note e premi OK', risposte: [premiUnaVolta(/^button OK$/u)] });
  assert.equal(h.fine?.verificato, null, JSON.stringify(h.fine));
  assert.match(h.esito.testo, /not verified/u);
});

// ---------------- (f) Windows Settings already open: only the ApplicationFrameHost frame is listed ----------------
const CORNICE = (extra = {}) => w(51, 3720, 'ApplicationFrameHost.exe', 'Impostazioni', 40, { bounds: { x: 0, y: 0, width: 1280, height: 720 },
  elementi: () => [{ element_index: 1, element_token: 'riduci', role: 'Button', label: 'Riduci a icona' }, { element_index: 2, element_token: 'chiudi', role: 'Button', label: 'Chiudi' }], ...extra });
const msSettings = (a, s) => {
  if (!String(a.urls?.[0] ?? '').startsWith('ms-settings:')) return null;
  const c = s.finestre.find((x) => x.window_id === 51); if (c) c.z_index = s.zMax() + 1; // Windows brings the one Settings window in front
  return { pid: null, windows: [] };
};
const IMPOSTAZIONI = 'dimmi che versione di Windows ho, guardandola nelle Impostazioni di Windows (pagina Informazioni). Solo leggere';

test('G5-f Settings open before the task, listed only as the ApplicationFrameHost frame «Impostazioni»: the frame is read, the model gets its screenshot', async () => {
  const a = scena({ finestre: [DESKTOP, CORNICE(), CHAT], lancia: msSettings });
  const g = await compito(a, { testo: IMPOSTAZIONI, risposte: [FINE] });
  assert.ok(a.letture.includes(51), JSON.stringify(a.letture));
  assert.match(g.prompt[0], /title "Impostazioni"/u);
  assert.match(g.prompt[0], /The screenshot is/u);
});

test('G5-f a frame of another UWP app (Calculator) is never taken for Settings', async () => {
  const a = scena({ finestre: [DESKTOP, CORNICE({ title: 'Calcolatrice' }), CHAT], lancia: msSettings });
  await compito(a, { testo: IMPOSTAZIONI, risposte: [FINE] });
  assert.ok(!a.letture.includes(51), JSON.stringify(a.letture));
});

test('G5-f the frame has no tree: TALOS goes down to the child window of SystemSettings (listed off screen) and reads its tree', async () => {
  const FIGLIA = w(52, 6000, 'SystemSettings.exe', 'Impostazioni', 39, { is_on_screen: false, bounds: { x: 0, y: 11, width: 1280, height: 709 },
    elementi: () => [{ element_index: 1, element_token: 'info', role: 'Button', label: 'Informazioni' }, { element_index: 2, element_token: 'copia', role: 'Button', label: 'Copia' },
      { element_index: 3, element_token: 'rinomina', role: 'Button', label: 'Rinomina questo PC' }, { element_index: 4, element_token: 'ver', role: 'Text', label: 'Versione 25H2' }] });
  const a = scena({ finestre: [DESKTOP, CORNICE(), FIGLIA, CHAT], lancia: msSettings });
  const g = await compito(a, { testo: IMPOSTAZIONI, risposte: [FINE] });
  assert.ok(a.letture.includes(52), JSON.stringify(a.letture));
  assert.match(g.prompt[0], /"Rinomina questo PC"/u);
  assert.ok(!g.prompt[0].includes(RIGA_SOLO_VISTA), 'with the child tree the model reads the controls');
});

// ---------------- second pass: the mutants that survived the first run ----------------
test('G5-a2 «Rifiuta» with only «Solo necessari» beside it (the same grade): it is already the most closed, it passes as it is', async () => {
  const BANNER_DUE = (f) => [...TOOLBAR(f),
    { element_index: 2, element_token: 'testo', role: 'Text', label: 'Usiamo cookie e dati per fornire i servizi', in_web_content: true, frame: { x: 950, y: 400, w: 300, h: 40 } },
    { element_index: 3, element_token: 'necessari', role: 'Button', label: 'Solo necessari', in_web_content: true, actions: ['invoke'], frame: { x: 950, y: 500, w: 100, h: 40 } },
    { element_index: 4, element_token: 'rifiuta', role: 'Button', label: 'Rifiuta', in_web_content: true, actions: ['invoke'], frame: { x: 1060, y: 500, w: 60, h: 40 } },
    { element_index: 5, element_token: 'accetta-tutto', role: 'Button', label: 'Accetta tutto', in_web_content: true, actions: ['invoke'], frame: { x: 1130, y: 500, w: 100, h: 40 } }];
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(BANNER_DUE) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', scelta: fermaSullaCarta, risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^button Rifiuta$/u) }] } : FINE)] });
  assert.deepEqual(a.azioni.filter((x) => x.nome === 'click').map((x) => x.argomenti.element_token), ['rifiuta'], JSON.stringify(a.azioni));
  assert.deepEqual(g.domande.filter((d) => !/vuole usare questo computer/u.test(d)), [], JSON.stringify(g.domande));
});

test('G5-a1 Chrome\'s own «Ricarica» pressed BY REF (outside the page, a page on screen) is a reload, not a payment: no card', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeCon(PAGINA_VUOTA) });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', scelta: fermaSullaCarta, risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^button Ricarica$/u) }] } : FINE)] });
  assert.deepEqual(conCartaDi(conPagamento)(g), [], JSON.stringify(g.domande));
  assert.deepEqual(a.azioni.filter((x) => x.nome === 'click').map((x) => x.argomenti.element_token), ['ricarica'], JSON.stringify(a.azioni));
});

test('G5-c the pixel threshold: a few pixels outside the zones (a blink) are no change, a real change is', () => {
  const base = pngVero(640, 360, () => GRIGIO);
  const zone = [{ x: 98, y: 198, w: 324, h: 24 }];
  // 8 pixels in two specks far apart (wider than a caret, so the old caret rule does not cover them)
  const blink = pngVero(640, 360, (x, y) => (((x >= 20 && x < 22) || (x >= 600 && x < 602)) && y >= 20 && y < 22 ? [255, 255, 255] : GRIGIO));
  const vero = pngVero(640, 360, (x, y) => (x >= 500 && x < 510 && y >= 10 && y < 20 ? [255, 255, 255] : GRIGIO)); // 100 pixels
  assert.equal(schermateUguali(base, blink, { zone, soglia: 24 }), true);
  assert.equal(schermateUguali(base, blink), false, 'with no threshold every pixel counts');
  assert.equal(schermateUguali(base, vero, { zone, soglia: 24 }), false);
});

test('G5-d a blank tab whose editor is not empty (no «*» in the title) is never closed', async () => {
  const PIENO = (f) => [{ element_index: 1, element_token: `t${f.window_id}`, role: 'Document', label: 'Editor di testo', value: 'testo che non è di TALOS', frame: { x: 10, y: 60, w: 1200, h: 600 } }];
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ elementi: PIENO }) });
  await compito(a, { testo: 'apri Blocco note e guarda', risposte: [FINE] });
  assert.deepEqual(ctrlW(a), [], JSON.stringify(a.azioni));
});

test('G5-d the keys that write (a character, Enter, Tab, Ctrl+V) make the tab TALOS\'s result; shortcuts and movement keys do not', async () => {
  for (const si of ['a', 'enter', 'tab', 'shift+a', 'ctrl+v', 'ctrl+z', 'backspace']) assert.equal(tastiCheScrivono(si), true, si);
  for (const no of ['ctrl+o', 'ctrl+n', 'end', 'escape', 'alt+f4', 'pagedown', '', null]) assert.equal(tastiCheScrivono(no), false, String(no));
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad() });
  await compito(a, { testo: 'apri Blocco note e scrivi', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'keys', ref: rif(p, /^field Editor/u), keys: 'enter' }] } : FINE)] });
  assert.deepEqual(ctrlW(a), [], 'a tab TALOS wrote in is the result');
});

test('G5-e the requested checkbox is re-read even after an unrelated ineffective press', async () => {
  const CASELLA = (f) => [{ element_index: 1, element_token: `t${f.window_id}`, role: 'Document', label: 'Editor di testo', frame: { x: 10, y: 60, w: 1200, h: 600 } },
    { element_index: 2, element_token: 'casella', role: 'CheckBox', label: 'A capo automatico', selected: f.spunta === true, frame: { x: 500, y: 300, w: 160, h: 24 } },
    { element_index: 3, element_token: `p${f.window_id}`, role: 'Button', label: 'OK', frame: { x: 700, y: 300, w: 100, h: 40 } }];
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ elementi: CASELLA }), alInput: (nome, arg, s, f) => { if (nome === 'click' && arg.element_token === 'casella' && f) f.spunta = !f.spunta; } });
  const g = await compito(a, { testo: 'apri Blocco note e attiva A capo automatico', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^checkbox A capo/u) }] }
    : (n === 2 ? { actions: [{ type: 'press', ref: rif(p, /^button OK$/u) }] } : FINE))] });
  assert.ok(a.azioni.some((x) => x.argomenti.element_token === 'p801'), JSON.stringify(a.azioni));
  assert.equal(g.fine?.verificato, true, JSON.stringify(g.fine));
  // The disabled button does not determine the final state of the checkbox either.
  const SPENTO = (f) => [...CASELLA(f).slice(0, 2), { element_index: 3, element_token: `p${f.window_id}`, role: 'Button', label: 'OK', enabled: false, frame: { x: 700, y: 300, w: 100, h: 40 } }];
  const b = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ elementi: SPENTO }), alInput: (nome, arg, s, f) => { if (nome === 'click' && arg.element_token === 'casella' && f) f.spunta = !f.spunta; } });
  const h = await compito(b, { testo: 'apri Blocco note e attiva A capo automatico', risposte: [(p, n) => (n === 1 ? { actions: [{ type: 'press', ref: rif(p, /^checkbox A capo/u) }] }
    : (n === 2 ? { actions: [{ type: 'press', ref: rif(p, /^button OK$/u) }] } : FINE))] });
  assert.ok(!b.azioni.some((x) => x.argomenti.element_token === 'p801'), JSON.stringify(b.azioni));
  assert.equal(h.fine?.verificato, true, JSON.stringify(h.fine));
});

test('G5-f a descent that gives no more is tried once per frame, not at every step', async () => {
  const POVERA = w(52, 6000, 'SystemSettings.exe', 'Impostazioni', 39, { is_on_screen: false, bounds: { x: 0, y: 11, width: 1280, height: 709 },
    elementi: () => [{ element_index: 1, element_token: 'solo', role: 'Button', label: 'Indietro' }] });
  const a = scena({ finestre: [DESKTOP, CORNICE(), POVERA, CHAT], lancia: msSettings });
  await compito(a, { testo: IMPOSTAZIONI, risposte: [(p, n) => (n < 3 ? { actions: [{ type: 'wait', seconds: 0 }] } : FINE)] });
  assert.ok(a.letture.filter((x) => x === 51).length >= 2, JSON.stringify(a.letture));
  assert.deepEqual(a.letture.filter((x) => x === 52), [52], JSON.stringify(a.letture));
});
