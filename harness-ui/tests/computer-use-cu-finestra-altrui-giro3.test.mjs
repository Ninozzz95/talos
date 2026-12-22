/**
 * Third round of the cure «never a window of the person» (judge v2867, the Desktop's road; reviewer of the second round, REV2-01 and
 * question 3b). A NEW window of the task process that appears after a task action enters with no card only when it has an owner that is
 * a task window (a dialog, GW_OWNER); every other one goes through the card «wants to bring in front», is never read before the yes, and
 * with the yes the task works there. In Full access an action never goes silently to the wrong window: the task stops with
 * «finestra-cambiata», as before the second round (round 3b: «finestra-nuova», with its own sentence). Same fake helper shape as tests/computer-use-cu-finestra-altrui-rev2.test.mjs, with
 * owners: a window with `proprietario` is left out of `debug_window_info` (cua-driver `tools/debug_window_info.rs:126-137`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from './freno-finto-029.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 300, height: 200 } });
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } }];

function scena({ finestre = [], lancia = null, alInput = null } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  const fuori = ({ versione: _v, proprietario: _p, ...x }) => ({ ...x });
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(fuori) }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        s.letture.push(argomenti.window_id);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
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
      // GW_OWNER: only the windows of that pid with NO owner (a dialog has one)
      if (nome === 'debug_window_info') return { ok: true, dati: { pid: argomenti.pid, windows: s.finestre.filter((x) => x.pid === argomenti.pid && !x.proprietario).map((x) => ({ hwnd: x.window_id })) }, immagine: null, errore: null };
      if (nome === 'launch_app') {
        s.lanci.push(argomenti);
        const r = typeof lancia === 'function' ? lancia(argomenti, s) : null;
        if (!r) return { ok: false, dati: { code: 'not_found' }, immagine: null, errore: 'App was not found' };
        for (const x of r.windows ?? []) s.finestre.push({ versione: 0, ...x, z_index: x.z_index ?? s.zMax() + 1 });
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
const isExplorer = (a) => /explorer/iu.test(String(a.path ?? a.name ?? ''));
const chromeSopra = (a) => (isChrome(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null);
const creaOspite = (a, extra = {}) => creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1],
  attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, leggiFile: () => null, ...extra });
async function compito(fn, a, { testo = 'apri Chrome e cerca gattini su YouTube', risposte, scelta = 'Consenti', giroId = 'g3', livello = 'scrittura-progetto' }) {
  const carte = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-g3', giroId,
    chiediModello: async () => { const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push({ testo: q[0].question, letture: [...a.letture] }); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `g3-${giroId}-${Math.random()}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const fine = eventi.find((e) => e.nome === 'talos.computer-use-fermato') ?? null;
  return { esito, carte, eventi, fine };
}
const CLIC = { actions: [{ type: 'click', x: 600, y: 400 }] };
const SCRIVI = { actions: [{ type: 'type', ref: 'e1', text: 'gattini' }] };
const FINE = { done: { success: true, note: 'ok' } };
const DAVANTI = /vuole portare davanti|wants to bring/u;
const COMPITO = /vuole usare questo computer/u;
const toccate = (a, id) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === id);
const azioniSu = (a, id) => a.azioni.filter((x) => x.argomenti?.window_id === id || String(x.argomenti?.element_token ?? '').endsWith(String(id)));
// the task click makes the task's own Chrome process (pid 9001, same exe) open a new top-level window
const NUOVA = (extra = {}) => w(950, 9001, 'chrome.exe', 'Video - YouTube - Google Chrome', 70, extra);
const alClicApre = (finestra) => (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === finestra.window_id)) s.finestre.push({ ...finestra, versione: 0, z_index: s.zMax() + 1 }); };

test('G3-01 (v2867, Normal) a new window of the task process after a task click: the card «wants to bring in front» names it, 0 reads of it before the yes; with the yes the task works there', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(NUOVA()) });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, SCRIVI, FINE] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  assert.equal(g.carte.length, 2, `the task card and one card for the new window: ${JSON.stringify(g.carte.map((c) => c.testo))}`);
  const carta = g.carte[1];
  assert.match(carta.testo, DAVANTI, 'the card is «wants to bring in front»');
  assert.match(carta.testo, /Video - YouTube/u, 'it names the new window');
  assert.ok(!carta.letture.includes(950), `0 reads of the new window before the yes (reads ${carta.letture})`);
  assert.ok(a.letture.includes(950), `after the yes the new window is read (reads ${a.letture})`);
  assert.ok(azioniSu(a, 950).length >= 1, `after the yes the task acts in the new window: ${JSON.stringify(a.azioni.map((x) => x.argomenti))}`);
  const dopoLaCarta = a.linea.slice(a.linea.findIndex((x) => x.carta && DAVANTI.test(x.carta)));
  assert.ok(!dopoLaCarta.some((x) => x.nome && !['list_windows', 'debug_window_info', 'get_window_state', 'bring_to_front'].includes(x.nome) && x.argomenti?.window_id === 901),
    'after the yes no input goes back to the window of the start');
});

test('G3-02 (v2867, Normal, the other way) «Stop» on that card: the new window is never read nor touched, the task stops', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(NUOVA()) });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: (q) => (COMPITO.test(q.question) ? 'Consenti' : 'Ferma') });
  assert.equal(g.carte.filter((c) => DAVANTI.test(c.testo)).length, 1, JSON.stringify(g.carte.map((c) => c.testo)));
  assert.deepEqual(toccate(a, 950), []);
  assert.equal(g.esito.ok, false);
});

test('G3-03 (v2867, the card is not skipped) the new window does not cover the task window and sits on top: still the card, never adopted silently', async () => {
  const PICCOLA = NUOVA({ bounds: { x: 900, y: 500, width: 300, height: 200 } });
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(PICCOLA) });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: (q) => (COMPITO.test(q.question) ? 'Consenti' : 'Ferma') });
  assert.ok(g.carte.some((c) => DAVANTI.test(c.testo) && /Video - YouTube/u.test(c.testo)), JSON.stringify(g.carte.map((c) => c.testo)));
  assert.deepEqual(toccate(a, 950), []);
});

test('G3-04 (GW_OWNER) a dialog of the task window (it has an owner: not in debug_window_info) enters with no card and is read', async () => {
  const DIALOGO = w(960, 9001, 'chrome.exe', 'Salva con nome', 70, { bounds: { x: 300, y: 200, width: 600, height: 400 }, proprietario: 901 });
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(DIALOGO) });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE] });
  assert.equal(g.esito.outcome, 'unverified', g.esito.testo);
  assert.equal(g.carte.length, 1, `only the task card: ${JSON.stringify(g.carte.map((c) => c.testo))}`);
  assert.ok(a.letture.includes(960), `the dialog is read (reads ${a.letture})`);
});

test('G3-05 (v2867, Full access) a new window of the task process after a task click: never read, and the next action stops with «finestra-nuova» (round 3b: its own reason) (nothing goes to the start window)', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(NUOVA()) });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], livello: 'accesso-pieno' });
  assert.deepEqual(toccate(a, 950), []);
  assert.equal(g.fine?.motivo, 'finestra-nuova');
  assert.deepEqual(a.azioni.map((x) => x.nome), ['click'], `only the click went: ${JSON.stringify(a.azioni.map((x) => x.nome))}`);
});

test('G3-06 (question 3b, Full access) an app of the person already running opens a window for the task (Word from File Explorer): the text never goes silently to File Explorer, the task stops', async () => {
  const ESPLORA = w(901, 9001, 'explorer.exe', 'Documenti - Esplora file', 45);
  const WORD = w(611, 6000, 'WINWORD.EXE', 'relazione.docx - Word', 70);
  const lanciaEsplora = (x) => (isExplorer(x) ? { pid: 9001, windows: [ESPLORA] } : null);
  const nascitaDeiProcessi = async (pids) => new Map(pids.map((p) => [p, p === 9001 ? Date.now() + 60_000 : Date.now() - 3_600_000]));
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: lanciaEsplora, alInput: alClicApre(WORD) });
  const g = await compito(creaOspite(a, { nascitaDeiProcessi }), a, { testo: 'apri esplora file, apri relazione.docx nei Documenti e scrivi Gentile cliente',
    risposte: [CLIC, SCRIVI, FINE], livello: 'accesso-pieno' });
  assert.equal(g.fine?.motivo, 'finestra-nuova', `the task stops: ${JSON.stringify({ ok: g.esito.ok, fine: g.fine?.motivo })}`);
  assert.deepEqual(a.azioni.map((x) => x.nome), ['click'], `nothing after the click: ${JSON.stringify(a.azioni.map((x) => [x.nome, x.argomenti?.window_id]))}`);
  assert.deepEqual(toccate(a, 611), [], 'the person\'s Word window is never read');
});

test('G3-07 (question 3b, Normal) the same scene: a card before any action, the person\'s Word window never read (RS-02: never proposed)', async () => {
  const ESPLORA = w(901, 9001, 'explorer.exe', 'Documenti - Esplora file', 45);
  const WORD = w(611, 6000, 'WINWORD.EXE', 'relazione.docx - Word', 70);
  const lanciaEsplora = (x) => (isExplorer(x) ? { pid: 9001, windows: [ESPLORA] } : null);
  const nascitaDeiProcessi = async (pids) => new Map(pids.map((p) => [p, p === 9001 ? Date.now() + 60_000 : Date.now() - 3_600_000]));
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: lanciaEsplora, alInput: alClicApre(WORD) });
  const g = await compito(creaOspite(a, { nascitaDeiProcessi }), a, { testo: 'apri esplora file, apri relazione.docx nei Documenti e scrivi Gentile cliente',
    risposte: [CLIC, SCRIVI, FINE], scelta: (q) => (COMPITO.test(q.question) ? 'Consenti' : 'Ferma') });
  assert.equal(g.carte.length, 2, JSON.stringify(g.carte.map((c) => c.testo)));
  assert.deepEqual(a.azioni.map((x) => x.nome), ['click'], 'no action before the answer');
  assert.deepEqual(toccate(a, 611), []);
});

test('G3-08 (the door) `passaAllaFinestra` with «nata» refuses a window that is not a new window of the task process', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra });
  let detti = null;
  const fn = creaOspite(a, { esegui: async ({ porte }) => {
    await porte.guarda();
    detti = [porte.passaAllaFinestra({ motivo: 'nata', app: 'chrome', titolo: 'x', pid: 9001, window_id: 950 }),
      porte.passaAllaFinestra({ motivo: 'nata', app: 'chrome', titolo: 'x', pid: 9001, window_id: 901 })];
    return { esito: 'riuscito', passi: 0 };
  } });
  await compito(fn, a, { risposte: [FINE] });
  assert.deepEqual(detti, [false, false], 'an id never seen as born after an action, and the task window itself');
});

test('G3-09 (REV2-02, a launch after a failed first read) the person\'s Telegram, minimised and not known, comes up when the task opens Telegram: never adopted with no card, never read', async () => {
  // the first full read of the call fails, so the person's minimised windows are not known (RS-03); the model opens Telegram, which is
  // already running for the person (pid 7100): launch_app brings up its own window. That pid is the launch pid, not yet named: only
  // `!primaLetturaMancata` keeps `dalPid` from taking the person's window silently.
  // Round 3b (judge v2877, point 4): the first version ended «succeeded» without the click. Traced on the branch: Telegram covers the task
  // Chrome, so no window of the task is read in that step (no screenshot); a click by coordinates with no screenshot is dropped as an
  // unusable reply («passo 2: risposta non utilizzabile»), and the fake model then says done. The «succeeded» was the fake model's word,
  // marked NOT verified, and the scene never reached the card. Variant (a) now says so; variant (b) sends an action that survives with
  // no screenshot, so the scene does reach the card: it brings the TASK Chrome back, never Telegram, and the keys land in the task Chrome.
  const TG = w(520, 7100, 'Telegram.exe', 'Telegram (3)', 5, { minimized: true, is_on_screen: false });
  const TASTI = { actions: [{ type: 'keys', keys: 'ctrl+t' }] };
  for (const variante of ['a: coordinates click', 'b: keys']) {
    const lancia = (x, s) => {
      if (isChrome(x)) return chromeSopra(x);
      if (!/telegram/iu.test(String(x.path ?? x.name ?? ''))) return null;
      Object.assign(s.finestre.find((f) => f.window_id === 520), { minimized: false, is_on_screen: true, z_index: s.zMax() + 1 });
      return { pid: 7100, windows: [] };
    };
    const a = scena({ finestre: [DESKTOP, CHAT, { ...TG }], lancia });
    const orig = a.chiama.bind(a); let manca = true;
    a.chiama = async (nome, x) => {
      if (manca && nome === 'list_windows' && x?.on_screen_only === false && a.lanci.length === 0) { manca = false; a.linea.push({ nome, argomenti: x }); return { ok: false, dati: null, immagine: null, errore: 'UIA enumeration deadline' }; }
      return orig(nome, x);
    };
    const apri = { actions: [{ type: 'open', app: 'telegram' }] };
    const g = await compito(creaOspite(a), a, { risposte: variante.startsWith('a') ? [apri, CLIC, FINE] : [apri, TASTI, TASTI, FINE] });
    const detto = `${variante}: cards=${JSON.stringify(g.carte.map((c) => c.testo))} reads=${a.letture} inputs=${JSON.stringify(a.azioni.map((x) => [x.nome, x.argomenti?.window_id]))}`;
    assert.equal(manca, false, 'the first full read of the call failed');
    assert.ok(a.lanci.length === 2, `Telegram was opened: ${JSON.stringify(a.lanci)}`);
    assert.deepEqual(toccate(a, 520), [], `the person's Telegram was read or touched: ${detto}`);
    assert.ok(!g.carte.some((c) => /Telegram \(3\)/u.test(c.testo) && /continuare lì|go on with the task there|Continuare lì\?/u.test(c.testo)), `Telegram offered as the place to go on: ${detto}`);
    if (variante.startsWith('a')) {
      assert.deepEqual(a.azioni, [], `no input at all: the click with no screenshot is dropped, nothing lands anywhere: ${detto}`);
      assert.match(g.esito.testo, /NOT verified/u, `the «succeeded» is only the fake model's word, and TALOS says it is not verified: ${g.esito.testo}`);
    } else {
      const davanti = g.carte.filter((c) => DAVANTI.test(c.testo));
      assert.equal(davanti.length, 1, `one card «bring in front»: ${detto}`);
      assert.match(davanti[0].testo, /Nuova scheda - Google Chrome/u, `it brings the TASK Chrome in front: ${detto}`);
      assert.ok(a.azioni.length >= 1 && a.azioni.every((x) => x.argomenti?.window_id === 901), `after the yes the keys land in the task Chrome only: ${detto}`);
      assert.equal(g.esito.outcome, 'unverified', detto);
    }
  }
});

test('G3-10 (REV2-02 x the new card) after a failed first read the person\'s window in the task Chrome comes back after a click: never offered as «new window of the task», never read, even with «Allow» on every card', async () => {
  // call 1 works on the task Chrome (901). Between the calls the person opens the bank in the same Chrome process and minimises it. In
  // call 2 the first full read fails (RS-03: what was there is not known), a click brings the bank up. It may be the person's: no card
  // offers it, and with «Allow» on every card it is still never read.
  let rialza = false;
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
    alInput: (nome, _x, s) => { const f = s.finestre.find((x) => x.window_id === 950); if (rialza && nome === 'click' && f?.minimized) Object.assign(f, { minimized: false, is_on_screen: true, z_index: s.zMax() + 1 }); } });
  const fn = creaOspite(a);
  await compito(fn, a, { risposte: [CLIC, FINE] });
  assert.ok(a.letture.includes(901), `call 1 works on the task Chrome (reads ${a.letture})`);
  a.finestre.push({ ...NUOVA({ title: 'Estratto conto - La mia banca - Google Chrome', minimized: true, is_on_screen: false }), versione: 0, z_index: a.zMax() + 1 });
  const orig = a.chiama.bind(a); let manca = true;
  a.chiama = async (nome, x) => {
    if (manca && nome === 'list_windows' && x?.on_screen_only === false) { manca = false; a.linea.push({ nome, argomenti: x }); return { ok: false, dati: null, immagine: null, errore: 'UIA enumeration deadline' }; }
    return orig(nome, x);
  };
  rialza = true; a.linea.length = 0; a.letture.length = 0;
  const g2 = await compito(fn, a, { risposte: [CLIC, SCRIVI, FINE] });
  assert.equal(manca, false, 'the first full read of call 2 failed');
  // the card that brings the TASK window back may name what is in front; no card offers to go on there
  const offre = /si è aperta una finestra nuova|A new window opened|Continuare lì\?|Continue there\?/u;
  assert.deepEqual(g2.carte.filter((c) => offre.test(c.testo)), [], `the person's window is offered: ${JSON.stringify(g2.carte.map((c) => c.testo))}`);
  assert.deepEqual(toccate(a, 950), [], `the person's window is read or touched: reads=${a.letture}`);
});

/*
 * Round 3b (judge v2877). In Normal mode a new window of ANY process that shows up after a task action (Word opened from File Explorer:
 * the person's Word, already running) goes through the card «wants to bring in front» that names it; with the yes ONLY that window (that
 * id with that pid) enters and the task goes on there. No other window of the same process enters with that yes: it needs its own card.
 */
const ESPLORA_3B = w(901, 9001, 'explorer.exe', 'Documenti - Esplora file', 45);
const WORD_3B = w(611, 6000, 'WINWORD.EXE', 'relazione.docx - Word', 70);
const ALTRO_WORD_3B = w(612, 6000, 'WINWORD.EXE', 'Documento riservato - Word', 80);
const lanciaEsplora3b = (x) => (isExplorer(x) ? { pid: 9001, windows: [ESPLORA_3B] } : null);
const nascite3b = async (pids) => new Map(pids.map((p) => [p, p === 9001 ? Date.now() + 60_000 : Date.now() - 3_600_000]));
const TESTO_3B = 'apri esplora file, apri relazione.docx nei Documenti e scrivi Gentile cliente';
const NUOVA_CARTA = /si è aperta una finestra nuova|A new window opened/u;

test('G3B-01 (v2877, Normal, bench task 21) Word of the person opens from File Explorer: the card names it, 0 reads before the yes; with the yes the task works in Word, nothing goes back to File Explorer, no extra card', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: lanciaEsplora3b, alInput: alClicApre(WORD_3B) });
  const g = await compito(creaOspite(a, { nascitaDeiProcessi: nascite3b }), a, { testo: TESTO_3B, risposte: [CLIC, SCRIVI, SCRIVI, FINE] });
  const detto = `cards=${JSON.stringify(g.carte.map((c) => c.testo))} reads=${a.letture} inputs=${JSON.stringify(a.azioni.map((x) => [x.nome, x.argomenti?.window_id, x.argomenti?.element_token]))}`;
  assert.equal(g.esito.outcome, 'unverified', `${g.esito.testo} ${detto}`);
  assert.equal(g.carte.length, 2, `the task card and one card for Word: ${detto}`);
  assert.match(g.carte[1].testo, DAVANTI, detto);
  assert.match(g.carte[1].testo, /relazione\.docx - Word/u, `the card names the new window: ${detto}`);
  assert.ok(!g.carte[1].letture.includes(611), `0 reads of Word before the yes: ${detto}`);
  // three choices: go on in Word, go back to the task window (the person may have opened Word herself), stop
  assert.match(g.carte[1].testo, /Se l'hai aperta tu, TALOS può invece tornare a "Documenti - Esplora file"/u, detto);
  assert.ok(azioniSu(a, 611).length >= 1, `with the yes the text goes to Word: ${detto}`);
  const dopo = a.linea.slice(a.linea.findIndex((x) => x.carta && NUOVA_CARTA.test(x.carta)));
  assert.ok(!dopo.some((x) => x.nome && !['list_windows', 'debug_window_info', 'get_window_state', 'bring_to_front'].includes(x.nome) && x.argomenti?.window_id === 901),
    `after the yes no input goes back to File Explorer: ${detto}`);
});

test('G3B-02 (v2877, point 2) after the yes on Word, ANOTHER window of the same Word process shows up: it needs its own card naming it, it is never read before it, and with «Stop» never read nor touched', async () => {
  const alInput = (nome, x, s) => {
    alClicApre(WORD_3B)(nome, x, s);
    const inWord = x?.window_id === 611 || String(x?.element_token ?? '').endsWith('611');
    if (inWord && !s.finestre.some((f) => f.window_id === 612)) s.finestre.push({ ...ALTRO_WORD_3B, versione: 0, z_index: s.zMax() + 1 });
  };
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: lanciaEsplora3b, alInput });
  // «Consenti» only on the card whose NEW window is relazione.docx (the card of 612 names relazione.docx too, as the place to go back to)
  const scelta = (q) => (COMPITO.test(q.question) || /finestra nuova[,:] "relazione\.docx/u.test(q.question) ? 'Consenti' : 'Ferma');
  const g = await compito(creaOspite(a, { nascitaDeiProcessi: nascite3b }), a, { testo: TESTO_3B, risposte: [CLIC, SCRIVI, SCRIVI, SCRIVI, FINE], scelta });
  const detto = `cards=${JSON.stringify(g.carte.map((c) => c.testo))} reads=${a.letture} inputs=${JSON.stringify(a.azioni.map((x) => [x.nome, x.argomenti?.window_id, x.argomenti?.element_token]))}`;
  assert.ok(azioniSu(a, 611).length >= 1, `the yes let the task work in Word: ${detto}`);
  assert.ok(a.finestre.some((f) => f.window_id === 612), `the other Word window showed up: ${detto}`);
  const carta = g.carte.find((c) => NUOVA_CARTA.test(c.testo) && /Documento riservato - Word/u.test(c.testo));
  assert.ok(carta, `a card names the other window of the same process (the yes on Word did not let it in): ${detto}`);
  assert.ok(!carta.letture.includes(612), `0 reads of it before its card: ${detto}`);
  assert.deepEqual(toccate(a, 612), [], `with «Stop» it is never read nor touched: ${detto}`);
  assert.equal(g.esito.ok, false, detto);
});

test('G3B-03 (v2877, point 3) every stop of the bench in Full access has its own sentence on screen, English and Italian, with no technical names; the new one says a new window opened', async () => {
  const { readFileSync } = await import('node:fs');
  const parole = readFileSync(new URL('../frontend/src/components/computer-use/parole.js', import.meta.url), 'utf8');
  const { default: testi } = await import('../frontend/src/i18n/testi/computer.js');
  const { fraseFinale } = await import('../src/computer-use/attrezzo.mjs');
  const tecnici = /finestra-|window_id|hwnd|\bpid\b|GW_OWNER|cua-driver|accesso-pieno/iu;
  // the stops of the reviewer's bench (20+3 tasks, mode «reale»): finestra-nuova (14, 21-23), finestra-chiusa (16), finestra-cambiata (20)
  for (const [motivo, chiave] of [['finestra-nuova', 'windowNew'], ['finestra-chiusa', 'windowClosed'], ['finestra-cambiata', 'windowChanged']]) {
    assert.match(parole, new RegExp(`'${motivo}': 'computer\\.end\\.${chiave}'`, 'u'), motivo);
    for (const l of ['en', 'it']) {
      assert.equal(typeof testi[l][`end.${chiave}`], 'string', `${motivo} ${l}`);
      assert.doesNotMatch(testi[l][`end.${chiave}`], tecnici, `${motivo} ${l}: no technical names on screen`);
    }
  }
  assert.match(testi.en['end.windowNew'], /^A new window opened right after my last step, so I stopped before doing anything else\./u);
  assert.match(testi.it['end.windowNew'], /^Subito dopo il mio ultimo passo si è aperta una finestra nuova, quindi mi sono fermato prima di fare altro\./u);
  assert.match(fraseFinale({ esito: 'fermato', motivo: 'finestra-nuova', passi: 1 }, null), /a new window opened right after the last action/u);
});
