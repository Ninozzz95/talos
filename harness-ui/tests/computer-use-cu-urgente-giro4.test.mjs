/**
 * Urgent computer use cure, FOURTH round (judge v2835 with the owner's yes; live runs of 28/11 09:38, 1 out of 5 green:
 * CU-URGENTE-PROVE-DAL-VIVO-TERZO-GIRO-2026-11-28.md). The six items:
 *  1. places from the person's words («cerca gattini su YouTube» ⇒ youtube.com in the task card; live: «Luoghi: chrome» + a second card);
 *  2. system overlays (AMD DVR overlay «amdow», NVIDIA, Xbox Game Bar) are not the person's windows (live: «ora c'è "amd dvr overlay"»);
 *  3. the dialogs of the task window («Salva con nome») belong to the task, and a ref keeps naming the element the model saw (live run of
 *     the real loop with a scripted model, `C:/T/cu-giro4-lavoro/vivo-base1.json`: «Salva» pressed as «Caricamento in corso»);
 *  4. «apri Blocco note» gives a blank sheet, never a tab resumed from the last session (live: it typed into «*prova.txt»);
 *  5. Settings under ApplicationFrameHost is found and read, and an «open» repeated without a read stops after two (live: 14 opens);
 *  6. keys without effect: a clear return to the model, then the stop with a readable reason (live: 9 and 15 key steps to the cap).
 * Real cycle, fake helper with a live scene (cua-driver shapes, pin 0cdcec94: `list_windows` `tools/list_windows.rs:114-125`, higher
 * z_index = closer to front; `launch_app` `tools/launch_app.rs:1090-1091`; `bring_to_front` `tools/bring_to_front.rs:157-195`),
 * fake model: no test touches the real screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE, pianoDallaFrase } from './freno-finto-029.mjs';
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

async function compito(a, { testo, risposte, scelta = 'Consenti', livello = 'scrittura-progetto', giroId = 'run-1', prove = null, salvaFile = undefined }) {
  const carte = []; const prompt = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-g4', giroId,
    chiediModello: async ({ contenuto }) => { const p = contenuto?.[0]?.text ?? ''; prompt.push(p); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(typeof x === 'function' ? x(p, n) : x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push({ domanda: q[0].question, opzioni: q[0].options.map((o) => o.label) }); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const fn = creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1], attesaFinestraNuova: [1, 1, 1],
    percorsoProgramma: () => null, ...(prove ? { prove } : {}), ...(salvaFile ? { salvaFile } : {}) });
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `g4-${giroId}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  return { esito, carte, prompt, eventi, domande: carte.map((c) => c.domanda) };
}
const rif = (p, re) => { for (const riga of String(p).split('\n')) { const m = /^(e\d+) (\w+) "(.*?)"/u.exec(riga); if (m && re.test(`${m[2]} ${m[3]}`)) return m[1]; } return null; };
const FINE = { done: { success: true, note: 'ok' } };
const davanti = /non è più davanti/u;
const fermaSeDavanti = (q) => (davanti.test(q.question) ? 'Ferma' : 'Consenti');
const nuovoNotepad = ({ id = 801, pid = 8001, pidFinestra = pid, titolo = 'Senza titolo - Blocco note', ...extra } = {}) => (a) => (lancia(/notepad/iu)(a)
  ? { pid, windows: [w(id, pidFinestra, 'Notepad.exe', titolo, undefined, extra)] } : null);

// ---------------- 1. places from the person's words ----------------
test('G4-1 «apri Chrome e cerca gattini su YouTube»: youtube.com is a place of the task in the FIRST card, Chrome opens on it, no second card', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovaChrome() });
  const g = await compito(a, { testo: 'apri Chrome e cerca gattini su YouTube', risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  assert.match(g.domande[0], /Luoghi: youtube\.com, chrome\./u);
  assert.deepEqual(a.lanci[0].additional_arguments, ['--new-window', 'https://youtube.com/']);
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande)); // live: «TALOS è arrivato su "youtube.com", fuori dai luoghi»
});

test('G4-1 the closed map only: product names, written addresses, unknown brands and longer words never add a site', () => {
  assert.deepEqual(pianoDallaFrase('cerca gattini su YouTube').domini, ['youtube.com']);
  assert.deepEqual(pianoDallaFrase('apri Google Chrome e vai su youtube.it').domini, ['youtube.it']); // never youtube.com, never google.com
  assert.deepEqual(pianoDallaFrase('cerca su Google il meteo').domini, ['google.com']);
  assert.deepEqual(pianoDallaFrase('apri Google Drive').domini, []);
  assert.deepEqual(pianoDallaFrase('compra su Amazon un libro').domini, []); // a country brand: not in the map
  assert.deepEqual(pianoDallaFrase('il mio youtuber preferito').domini, []);
  assert.deepEqual(pianoDallaFrase('leggi la pagina di Wikipedia su Roma').domini, ['wikipedia.org']);
  assert.deepEqual(pianoDallaFrase('controlla la posta su Gmail').domini, ['mail.google.com']);
  assert.deepEqual(pianoDallaFrase('apri Blocco note').domini, []);
});

// ---------------- 2. system overlays ----------------
test('G4-2 the AMD DVR overlay (amdow, always on top) is not the person\'s window: no «no longer in front» card, the task goes on', async () => {
  const a = scena({ finestre: [DESKTOP, NOTE_DELLA_PERSONA, CHAT, AMD], lancia: nuovoNotepad() });
  const g = await compito(a, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  assert.ok(!g.domande.some((q) => davanti.test(q)), JSON.stringify(g.domande));
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
  assert.ok(!a.letture.includes(950) && !a.letture.includes(777), `read: ${a.letture}`);
  assert.deepEqual(a.azioni.map((x) => x.argomenti.element_token), ['t801']);
});

test('G4-2 the taskbar bubble of Windows («Host popup» of explorer, live 28/12 in the Sandbox) is not the person\'s window; a folder is', async () => {
  const davantiA = async (title, bounds) => {
    const s = scena({ finestre: [DESKTOP, CHAT, w(956, 3000, 'explorer.exe', title, 99, { sempreSopra: true, bounds })], lancia: nuovoNotepad() });
    const g = await compito(s, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE], scelta: fermaSeDavanti });
    return { carta: g.domande.some((q) => davanti.test(q)), scritto: s.azioni.length, letta: s.letture.includes(956) };
  };
  const POSTO = { x: 384, y: 700 };
  for (const [title, bounds] of [['Host popup', { ...POSTO, width: 162, height: 126 }], ['PopupHost', { ...POSTO, width: 162, height: 126 }], ['Ventana emergente', { ...POSTO, width: 81, height: 63 }]]) {
    assert.deepEqual(await davantiA(title, bounds), { carta: false, scritto: 1, letta: false }, title);
  }
  for (const [title, bounds] of [['Documenti', BORDI], ['Host popup - Esplora file', BORDI], ['Sposta elementi', { ...POSTO, width: 400, height: 100 }]]) {
    assert.equal((await davantiA(title, bounds)).carta, true, title);
  }
});
test('G4-2 the form rule: «NVIDIA GeForce Overlay» from any process is an overlay; «overlay.txt - Blocco note» and a browser page are not', async () => {
  const nv = w(951, 4500, 'nvcontainer.exe', 'NVIDIA GeForce Overlay', 99, { sempreSopra: true });
  const a = scena({ finestre: [DESKTOP, CHAT, nv], lancia: nuovoNotepad() });
  const g = await compito(a, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE] });
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
  // a person's document called «overlay» stays a person's window: the card comes
  const doc = w(952, 4600, 'Notepad.exe', 'overlay.txt - Blocco note', 99, { sempreSopra: true });
  const b = scena({ finestre: [DESKTOP, CHAT, doc], lancia: nuovoNotepad({ id: 802, pid: 8002 }) });
  const h = await compito(b, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE], scelta: fermaSeDavanti });
  assert.ok(h.domande.some((q) => davanti.test(q) && /overlay\.txt/u.test(q)), JSON.stringify(h.domande));
  // an app whose title ends with the word (a document called «overlay» shown as «Progetto - overlay»): the dash says it is a window
  const app2 = w(954, 4800, 'Code.exe', 'Progetto - overlay', 99, { sempreSopra: true });
  const d = scena({ finestre: [DESKTOP, CHAT, app2], lancia: nuovoNotepad({ id: 804, pid: 8004 }) });
  const m = await compito(d, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE], scelta: fermaSeDavanti });
  assert.ok(m.domande.some((q) => davanti.test(q) && /Progetto - overlay/u.test(q)), JSON.stringify(m.domande));
  const page = w(953, 4700, 'chrome.exe', 'Overlay', 99, { sempreSopra: true });
  const c = scena({ finestre: [DESKTOP, CHAT, page], lancia: nuovoNotepad({ id: 803, pid: 8003 }) });
  const k = await compito(c, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE], scelta: fermaSeDavanti });
  assert.ok(k.domande.some((q) => davanti.test(q)), JSON.stringify(k.domande));
});

// ---------------- 3. the dialogs of the task window ----------------
const DIALOGO = (owner, { id = 802, pid = owner.pid } = {}) => w(id, pid, 'Notepad.exe', 'Salva con nome', undefined, { proprietario: owner.window_id, bounds: { x: 10, y: 0, width: 1300, height: 700 },
  elementi: (f) => [...(f.spostati ? [{ element_index: 1, element_token: 'lista', role: 'List', label: 'Suggerimenti' }] : []),
    { element_index: f.spostati ? 2 : 1, element_token: 'nome', role: 'Edit', label: 'Nome file:', value: f.nome ?? '*.txt' },
    { element_index: f.spostati ? 3 : 2, element_token: 'carica', role: 'ProgressBar', label: 'Caricamento in corso' },
    { element_index: f.spostati ? 4 : 3, element_token: 'salva', role: 'Button', label: 'Salva' }] });
// Ctrl+S on the editor opens «Save as» above the task window; typing the name renumbers the rows (the suggestions list); Save closes it
const salvaConNome = ({ pidDialogo } = {}) => (nome, argomenti, s, f) => {
  if (nome === 'press_key' && argomenti.key === 's' && argomenti.modifiers?.includes('ctrl') && f && !s.finestre.some((x) => x.title === 'Salva con nome')) {
    s.finestre.push({ ...DIALOGO(f, { pid: pidDialogo ?? f.pid }), z_index: s.zMax() + 1, versione: 0 });
  }
  const d = s.finestre.find((x) => x.title === 'Salva con nome');
  if (d && nome === 'type_text' && argomenti.element_token === 'nome') { d.nome = argomenti.text; d.spostati = true; }
  // fourth round part 2 (technique 8 b): the name field of the dialog is written with the Value pattern (cua-driver `tools/set_value.rs:30-43`)
  if (d && nome === 'set_value' && argomenti.element_token === 'nome') { d.nome = argomenti.value; d.spostati = true; }
  if (d && nome === 'click' && argomenti.element_token === 'salva') { s.salvato = d.nome; s.finestre = s.finestre.filter((x) => x !== d); }
};
const modelloCheSalva = (file) => (p) => {
  if (/title "Salva con nome"/u.test(p)) return { actions: [{ type: 'type', ref: rif(p, /^field Nome file/u), text: file }, { type: 'press', ref: rif(p, /^button Salva$/u) }] };
  if (/salvato/u.test(p)) return FINE;
  return /Last steps:[\s\S]*passo \d+: premi/u.test(p) ? FINE : { actions: [{ type: 'keys', ref: rif(p, /^field Editor/u), keys: 'ctrl+s' }] };
};

test('G4-3 «Salva con nome» of a Notepad whose window lives in another process than the launch: it is the task\'s, read, typed in, saved, ONE card', async () => {
  // Windows 11 Notepad may hand the window to the process that runs already: the launched pid (8001) is not the window's (8002)
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ pid: 8001, pidFinestra: 8002 }), alInput: salvaConNome() });
  const g = await compito(a, { testo: 'apri Blocco note e salva il file come C:\\T\\prova4.txt', risposte: [modelloCheSalva('C:\\T\\prova4.txt')] });
  assert.equal(a.salvato, 'C:\\T\\prova4.txt', JSON.stringify(a.azioni.map((x) => [x.nome, x.argomenti.element_token ?? x.argomenti.key])));
  assert.ok(a.letture.includes(802), `the dialog was never read: ${a.letture}`);
  assert.ok(!g.domande.some((q) => davanti.test(q)), JSON.stringify(g.domande)); // live: the dialog counted as the person's window
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
});

test('G4-3 a ref keeps naming the element the model SAW: after the rows are renumbered «press Salva» presses Salva, never «Caricamento in corso»', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: salvaConNome() });
  await compito(a, { testo: 'apri Blocco note e salva il file come C:\\T\\prova4.txt', risposte: [modelloCheSalva('C:\\T\\prova4.txt')] });
  const tokens = a.azioni.map((x) => x.argomenti.element_token).filter(Boolean);
  assert.ok(tokens.includes('salva') && !tokens.includes('carica') && !tokens.includes('lista'), JSON.stringify(tokens)); // live: vivo-base1.json
  assert.equal(a.salvato, 'C:\\T\\prova4.txt');
});

test('G4-3 a ref whose element is gone (renumbered, no element with that role and name) sends nothing', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: (nome, argomenti, s, f) => {
    salvaConNome()(nome, argomenti, s, f);
    const d = s.finestre.find((x) => x.title === 'Salva con nome');
    if (d && (nome === 'type_text' || nome === 'set_value')) d.elementi = () => [{ element_index: 3, element_token: 'altro', role: 'Button', label: 'Annulla' }];
  } });
  await compito(a, { testo: 'apri Blocco note e salva il file come C:\\T\\prova4.txt', risposte: [modelloCheSalva('C:\\T\\prova4.txt')] });
  const tokens = a.azioni.map((x) => x.argomenti.element_token).filter(Boolean);
  assert.ok(!tokens.includes('altro'), JSON.stringify(tokens)); // the old e3 is «Annulla» now: never pressed for «Salva»
  assert.equal(a.salvato, undefined);
});

test('G4-3 a dialog just appeared and read with no element is read once more before the model sees it', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: (nome, argomenti, s, f) => {
    const prima = s.finestre.length;
    salvaConNome()(nome, argomenti, s, f);
    if (s.finestre.length > prima) s.finestre.at(-1).vuotaPerLetture = 1;
  } });
  const g = await compito(a, { testo: 'apri Blocco note e salva il file come C:\\T\\prova4.txt', risposte: [modelloCheSalva('C:\\T\\prova4.txt')] });
  assert.equal(a.salvato, 'C:\\T\\prova4.txt');
  const primo = g.prompt.find((p) => /title "Salva con nome"/u.test(p)) ?? '';
  assert.match(primo, /field "Nome file:"/u, 'the first read of the dialog the model saw had no field');
});

test('G4-3 a NEW window of ANOTHER process appearing after an action is still the person\'s (card), and a window seen before is never «born»', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad(), alInput: (nome, argomenti, s) => {
    // another app's own dialog (owned by its main window 989): owned, but not by the task's process
    if (nome === 'press_key' && !s.finestre.some((x) => x.window_id === 990)) {
      s.finestre.push({ ...w(989, 7777, 'Telegram.exe', 'Telegram', 1), versione: 0 }, { ...w(990, 7777, 'Telegram.exe', 'Nuovo messaggio', s.zMax() + 1, { proprietario: 989 }), versione: 0 });
    }
  } });
  const g = await compito(a, { testo: 'apri Blocco note e salva', risposte: [{ actions: [{ type: 'keys', ref: 'e1', keys: 'ctrl+s' }] }, { actions: [{ type: 'type', ref: 'e1', text: 'x' }] }, FINE], scelta: fermaSeDavanti });
  assert.ok(!a.letture.includes(990), `the other app was read: ${a.letture}`);
  assert.ok(g.domande.some((q) => davanti.test(q) && /Nuovo messaggio/u.test(q)), JSON.stringify(g.domande));
});

test('G4-3 a NEW window of the SAME process WITHOUT an owner (the person opens another window of a one-process app) is not a dialog: card, never read', async () => {
  // File Explorer and Chrome keep every window in one process (FB-40/FB-41): the helper says it has no owner, so it is not a dialog.
  // The window lives in the process that ran already (8002), not in the launched one (8001): only the owner can tell a dialog
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ pid: 8001, pidFinestra: 8002 }), alInput: (nome, argomenti, s) => {
    if (nome === 'press_key' && !s.finestre.some((x) => x.window_id === 991)) s.finestre.push({ ...w(991, 8002, 'Notepad.exe', 'diario.txt - Blocco note', s.zMax() + 1), versione: 0 });
  } });
  const g = await compito(a, { testo: 'apri Blocco note e salva', risposte: [{ actions: [{ type: 'keys', ref: 'e1', keys: 'ctrl+s' }] }, { actions: [{ type: 'type', ref: 'e1', text: 'x' }] }, FINE], scelta: fermaSeDavanti });
  assert.ok(a.debug > 0, 'the owner was never asked');
  assert.ok(!a.letture.includes(991), `the person's new window was read: ${a.letture}`);
  assert.ok(g.domande.some((q) => davanti.test(q) && /diario\.txt/u.test(q)), JSON.stringify(g.domande));
});

test('G4-3 an owned window of the task process seen BELOW the task window, raised later, is not «born» from the later action', async () => {
  // the window lives in the process that ran already (8002): only the owner rule could adopt it
  let premuti = 0;
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ pid: 8001, pidFinestra: 8002 }), alInput: (nome, argomenti, s) => {
    if (nome !== 'press_key') return;
    premuti += 1;
    if (premuti === 1) s.finestre.push({ ...w(993, 8002, 'Notepad.exe', 'Trova', 1, { proprietario: 801 }), versione: 0 });
    if (premuti === 2) s.finestre.find((x) => x.window_id === 993).z_index = s.zMax() + 1;
  } });
  const g = await compito(a, { testo: 'apri Blocco note e salva', risposte: [{ actions: [{ type: 'keys', ref: 'e1', keys: 'ctrl+f' }] }, { actions: [{ type: 'keys', ref: 'e1', keys: 'ctrl+g' }] },
    { actions: [{ type: 'type', ref: 'e1', text: 'x' }] }, FINE], scelta: fermaSeDavanti });
  assert.ok(!a.letture.includes(993), `a window seen before was adopted: ${a.letture}`);
  assert.ok(g.domande.some((q) => davanti.test(q) && /Trova/u.test(q)), JSON.stringify(g.domande));
});

test('G4-3 a window of the SAME process seen before the action is not adopted: the person\'s own second Notepad window stays the person\'s', async () => {
  const sua = w(778, 8001, 'Notepad.exe', 'lista spesa.txt - Blocco note', 5, { minimized: true, is_on_screen: false });
  const a = scena({ finestre: [DESKTOP, CHAT, sua], lancia: nuovoNotepad(), alInput: (nome, argomenti, s) => {
    const x = s.finestre.find((y) => y.window_id === 778);
    if (nome === 'press_key' && x.minimized) Object.assign(x, { minimized: false, is_on_screen: true, z_index: s.zMax() + 1 });
  } });
  const g = await compito(a, { testo: 'apri Blocco note e salva', risposte: [{ actions: [{ type: 'keys', ref: 'e1', keys: 'ctrl+s' }] }, { actions: [{ type: 'type', ref: 'e1', text: 'x' }] }, FINE], scelta: fermaSeDavanti });
  assert.ok(!a.letture.includes(778), `the person's window was read: ${a.letture}`);
  assert.ok(g.domande.some((q) => davanti.test(q)), JSON.stringify(g.domande));
});

// ---------------- 4. Notepad on a blank sheet ----------------
test('G4-4 «apri Blocco note» resumes the last session («*prova.txt»): TALOS asks a blank tab (Ctrl+N on the editor) BEFORE the model acts', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ titolo: '*prova.txt - Blocco note' }), alInput: (nome, argomenti, s, f) => {
    if (nome === 'press_key' && argomenti.key === 'n' && argomenti.modifiers?.includes('ctrl') && f) f.title = 'Senza titolo - Blocco note';
  } });
  const g = await compito(a, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  assert.deepEqual(a.azioni[0], { nome: 'press_key', argomenti: { key: 'n', modifiers: ['ctrl'], pid: 8001, element_token: 't801', delivery_mode: 'foreground' } });
  assert.match(g.prompt[0], /title "Senza titolo - Blocco note"/u); // the model never sees the resumed tab in front
  assert.deepEqual(a.azioni.slice(1).map((x) => x.nome), ['type_text']);
  assert.equal(g.carte.length, 1);
});

test('G4-4 a Notepad that opens on a blank sheet gets no Ctrl+N, and the person\'s Notepad never does', async () => {
  const a = scena({ finestre: [DESKTOP, NOTE_DELLA_PERSONA, CHAT], lancia: nuovoNotepad() });
  await compito(a, { testo: 'apri Blocco note e scrivi ciao', risposte: [{ actions: [{ type: 'type', ref: 'e1', text: 'ciao' }] }, FINE] });
  assert.ok(!a.azioni.some((x) => x.nome === 'press_key'), JSON.stringify(a.azioni));
  assert.ok(!a.azioni.some((x) => x.argomenti.element_token === 't777'));
});

// ---------------- 5. Settings under ApplicationFrameHost ----------------
const AFH = (id = 347, extra = {}) => w(id, 3720, 'ApplicationFrameHost.exe', 'Impostazioni', 20, { bounds: { x: 0, y: 0, width: 3840, height: 2088 }, ...extra });
const SETTINGS = (id = 468, extra = {}) => w(id, 13764, 'SystemSettings.exe', 'Impostazioni', 21, { bounds: { x: 0, y: 11, width: 3840, height: 2077 }, ...extra });
test('G4-5 Settings already open (one window, under ApplicationFrameHost): after ms-settings: the task reads it, no endless «open»', async () => {
  // live (sonda-1.json): SystemSettings.exe and its ApplicationFrameHost frame, the same area; ms-settings: gives no pid and no window
  const a = scena({ finestre: [DESKTOP, CHAT, AFH(), SETTINGS()], lancia: (x) => (x.urls?.[0]?.startsWith('ms-settings:') ? { pid: null, windows: [] } : null) });
  const g = await compito(a, { testo: 'apri le Impostazioni di Windows e vai alla pagina Schermo', risposte: [(p) => (/Window: app "(?:applicationframehost|systemsettings)"/u.test(p) ? FINE : { actions: [{ type: 'open', url: 'ms-settings:display' }] })] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  // the ApplicationFrameHost frame is read and driven (what cua-driver hands back after a UWP launch), not the inner SystemSettings window
  assert.equal(a.letture[0], 347, `Settings never read through its frame: ${a.letture}`);
  // fifth round (f): the frame's tree is poor here, so TALOS tries the SystemSettings child ONCE; it gives no more, it is not read again
  assert.deepEqual(a.letture.filter((x) => x !== 347), [468], `${a.letture}`);
  assert.equal(a.lanci.length, 1, JSON.stringify(a.lanci)); // live: 14 opens
  assert.equal(g.carte.length, 1, JSON.stringify(g.domande));
});

test('G4-5 an ApplicationFrameHost frame of ANOTHER app (Calculator, not around the Settings window) is not the task\'s', async () => {
  // always on top: were it adopted, it would be the task window read first
  const calc = AFH(348, { title: 'Calcolatrice', bounds: { x: 100, y: 100, width: 600, height: 900 }, z_index: 30, sempreSopra: true });
  const a = scena({ finestre: [DESKTOP, CHAT, calc], lancia: (x) => (x.urls?.[0]?.startsWith('ms-settings:') ? { pid: null, ritardo: 1, windows: [AFH(349), SETTINGS(469)] } : null) });
  await compito(a, { testo: 'apri le Impostazioni di Windows', risposte: [(p) => (/Impostazioni/u.test(p) ? FINE : { actions: [{ type: 'wait', seconds: 1 }] })] });
  assert.ok(!a.letture.includes(348), `the Calculator was read: ${a.letture}`);
});

test('G4-5 Settings that never shows: two opens, then «open» is refused and the task stops with the reason, not at the cap', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: (x) => (x.urls?.[0]?.startsWith('ms-settings:') ? { pid: null, windows: [] } : null) });
  const g = await compito(a, { testo: 'apri le Impostazioni di Windows e vai alla pagina Schermo', risposte: [{ actions: [{ type: 'open', url: 'ms-settings:display' }] }] });
  assert.equal(a.lanci.length, 2, JSON.stringify(a.lanci));
  assert.match(g.esito.testo, /opened the app twice and no window of this task appeared/u);
  assert.ok(g.prompt.some((p) => /TALOS already opened it twice/u.test(p)));
});

test('G4-5 an «open» after a window of the task WAS read is not «repeated»: the count starts again at every read', async () => {
  let k = 0;
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: (x) => (lancia(/notepad/iu)(x) ? { pid: 8000 + a.lanci.length, windows: [w(800 + a.lanci.length, 8000 + a.lanci.length, 'Notepad.exe', 'Senza titolo - Blocco note')] } : null) });
  const g = await compito(a, { testo: 'apri Blocco note', risposte: [() => { k += 1; return k > 3 ? FINE : { actions: [{ type: 'open', app: 'notepad' }] }; }] });
  assert.equal(a.lanci.length, 4, JSON.stringify(a.lanci)); // its own open, then three by the model, each after a read
  assert.ok(!g.prompt.some((p) => /TALOS already opened it twice/u.test(p)));
});

// ---------------- 6. keys without effect ----------------
test('G4-6 keys without effect: the model reads it after the second, the third stops the task with the reason (live: 9 and 15 to the cap)', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad() });
  const g = await compito(a, { testo: 'apri Blocco note e salva', risposte: [{ actions: [{ type: 'keys', ref: 'e1', keys: 'tab' }] }] });
  assert.equal(a.azioni.filter((x) => x.nome === 'press_key').length, 3, JSON.stringify(a.azioni.map((x) => x.nome)));
  assert.match(g.esito.testo, /keys and the typing had no visible effect on the window of this task three times in a row/u);
  assert.ok(g.prompt.some((p) => /Effect of your last actions: The last 2 keys or typing had no visible effect on "Senza titolo - Blocco note", element "Editor di testo"/u.test(p)), g.prompt.at(-1));
  const traccia = g.eventi.filter((e) => e.nome === 'talos.computer-use-traccia');
  assert.deepEqual(traccia.map((e) => [e.tasti, e.finestra?.app, e.elemento?.nome, e.aVuoto]), [['tab', 'notepad', 'Editor di testo', 1], ['tab', 'notepad', 'Editor di testo', 2], ['tab', 'notepad', 'Editor di testo', 3]]);
});

test('G4-6 a wait between keys without effect does not reopen the way: after the third nothing else runs, not even a wait', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad() });
  const seq = ['tab', 'tab', 'wait', 'tab', 'wait', 'tab', 'wait', 'tab', 'wait', 'tab'];
  let k = 0;
  const g = await compito(a, { testo: 'apri Blocco note e salva', risposte: [() => { const x = seq[Math.min(k, seq.length - 1)]; k += 1; return { actions: [x === 'wait' ? { type: 'wait', seconds: 0 } : { type: 'keys', ref: 'e1', keys: x }] }; }] });
  assert.equal(a.azioni.filter((x) => x.nome === 'press_key').length, 3, JSON.stringify(a.azioni.map((x) => x.nome)));
  assert.match(g.esito.testo, /three times in a row/u);
});

test('G4-6 keys that change the screen never count, and a change in between starts the count again', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad({ reagisce: true }) });
  let k = 0;
  const g = await compito(a, { testo: 'apri Blocco note e scrivi', risposte: [() => { k += 1; return k > 6 ? FINE : { actions: [{ type: 'keys', ref: 'e1', keys: 'a' }] }; }] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  assert.ok(!g.prompt.some((p) => /had no visible effect/u.test(p)));
  // two without effect, then another kind of action (a press), then two more: never three keys in a row
  const b = scena({ finestre: [DESKTOP, CHAT], lancia: nuovoNotepad() });
  let j = 0;
  const h = await compito(b, { testo: 'apri Blocco note e scrivi', risposte: [() => { j += 1; return j === 3 ? { actions: [{ type: 'press', ref: 'e2' }] } : (j > 5 ? FINE : { actions: [{ type: 'type', ref: 'e1', text: 'x' }] }); }] });
  const pagina = b.finestre.find((x) => x.window_id === 801);
  assert.ok(pagina, 'the task window');
  assert.ok(!/three times in a row/u.test(h.esito.testo), h.esito.testo);
});

// ---------------- review of 0.2.6 (judge v3011, B-3): «Google» in the words is not the Google account or Google Pay ----------------
for (const [sito, carta] of [['accounts.google.com/signin', 'accounts.google.com'], ['pay.google.com/gp/w/home', 'pay.google.com'], ['myaccount.google.com', 'myaccount.google.com'],
  ['example.org', 'example.org'], ['google.com/search?q=meteo', null], ['news.google.com', null]]) {
  test(`G4-B3 «apri Chrome e cerca su Google il meteo», then the page goes to ${sito}: ${carta ? `the new-place card names ${carta}` : 'no second card'}`, async () => {
    const a = scena({ finestre: [DESKTOP, CHAT], lancia: nuovaChrome(), alInput: (_n, _x, s) => { const c = s.finestre.find((x) => x.window_id === 901); if (c) c.barra = sito; } });
    const g = await compito(a, { testo: 'apri Chrome e cerca su Google il meteo', risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, { actions: [{ type: 'press', ref: 'e2' }] }, FINE],
      scelta: (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma') });
    assert.match(g.domande[0], /Luoghi: google\.com/u, JSON.stringify(g.domande));
    if (carta) assert.ok(g.domande.length === 2 && g.domande[1].includes(carta) && !/vuole usare questo computer/u.test(g.domande[1]), `${sito}: ${JSON.stringify({ domande: g.domande, esito: g.esito.testo, azioni: a.azioni.map((x) => x.nome), letture: a.letture })}`);
    else assert.equal(g.domande.length, 1, `${sito}: ${JSON.stringify({ domande: g.domande, esito: g.esito.testo, azioni: a.azioni.map((x) => x.nome), letture: a.letture })}`);
  });
}
