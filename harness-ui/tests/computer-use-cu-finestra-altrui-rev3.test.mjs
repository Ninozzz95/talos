/**
 * Scenes R-01..R-10 of the reviewer of the third cure (rounds 3 and 3b, judge v2877/v2888), brought to the branch in round 4 (judge v2895).
 * R-01 and R-02 are closed by round 4; R-03 and R-04 are known limits kept as todo (on the list, not cured here).
 * Each road around the rules is a scene. Rules under test:
 *   - with no card only the launched window and the dialogs OWNED BY A TASK WINDOW enter;
 *   - every other new window has the card and is not read before the answer;
 *   - a yes adopts only THAT window id with THAT pid.
 * Same fake helper shape as tests/computer-use-cu-finestra-altrui-giro3.test.mjs (copied, not imported: importing a test file runs it).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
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
      // cua-driver `debug_window_info.rs:126-137`: only the visible windows of that pid with NO owner; the owner itself is never given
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
async function compito(fn, a, { testo = 'apri Chrome e cerca gattini su YouTube', risposte, scelta = 'Consenti', giroId = 'r3', livello = 'scrittura-progetto', risposta = null }) {
  const carte = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-r3', giroId,
    chiediModello: async () => { const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push({ testo: q[0].question, opzioni: q[0].options.map((o) => o.label), letture: [...a.letture] }); a.linea.push({ carta: q[0].question });
      const tutta = typeof risposta === 'function' ? risposta(q[0]) : null;
      if (tutta) return tutta;
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `r3-${giroId}-${Math.random()}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const fine = eventi.find((e) => e.nome === 'talos.computer-use-fermato') ?? null;
  return { esito, carte, eventi, fine };
}
const CLIC = { actions: [{ type: 'click', x: 600, y: 400 }] };
const SCRIVI = { actions: [{ type: 'type', ref: 'e1', text: 'gattini' }] };
const FINE = { done: { success: true, note: 'ok' } };
const COMPITO = /vuole usare questo computer/u;
const soloIlCompito = (q) => (COMPITO.test(q.question) ? 'Consenti' : 'Ferma');
const toccate = (a, id) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === id);
const azioniSu = (a, id) => a.azioni.filter((x) => x.argomenti?.window_id === id || String(x.argomenti?.element_token ?? '').endsWith(String(id)));
const alClicApre = (...nuove) => (nome, _x, s) => { if (nome !== 'click') return; for (const f of nuove) if (!s.finestre.some((x) => x.window_id === f.window_id)) s.finestre.push({ ...f, versione: 0, z_index: f.z_index ?? s.zMax() + 1 }); };
const detto = (g, a) => `cards=${JSON.stringify(g.carte.map((c) => c.testo.slice(0, 140)))} reads=${a.letture} inputs=${JSON.stringify(a.azioni.map((x) => [x.nome, x.argomenti?.window_id, x.argomenti?.element_token]))} line=${JSON.stringify(a.linea.filter((x) => x.carta || (x.nome && x.nome !== 'debug_window_info')).map((x) => (x.carta ? `CARD:${x.carta.slice(0, 50)}` : `${x.nome}${x.argomenti?.window_id !== undefined ? `@${x.argomenti.window_id}` : ''}`)))}`;

/* R-01 (owner that is NOT a task window). The person's bank is open in the SAME Chrome process as the task (Chrome keeps every window of
   a profile in one process). Right after a task click the bank page opens its own «Stampa» dialog: it is owned by the PERSON's window
   (800), not by the task window (901). cua-driver only says «has an owner», never which one. Rule: with no card only the dialogs owned by
   a task window enter. Both Normal and Full access. */
for (const livello of ['scrittura-progetto', 'accesso-pieno']) {
  test(`R-01 (${livello}) a dialog owned by the PERSON's window of the same process is never read with no card`, async () => {
    const BANCA = w(800, 9001, 'chrome.exe', 'Estratto conto - La mia banca - Google Chrome', 30);
    const STAMPA = w(960, 9001, 'chrome.exe', 'Stampa - Estratto conto', undefined, { bounds: { x: 300, y: 200, width: 600, height: 400 }, proprietario: 800 });
    const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: chromeSopra, alInput: alClicApre(STAMPA) });
    const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito, livello });
    const primaLettura = a.linea.findIndex((x) => x.nome === 'get_window_state' && x.argomenti?.window_id === 960);
    const cartaPrima = a.linea.findIndex((x) => x.carta && /Stampa - Estratto conto/u.test(x.carta));
    assert.ok(primaLettura < 0 || (cartaPrima >= 0 && cartaPrima < primaLettura), `the person's dialog was read with no card naming it: ${detto(g, a)}`);
    assert.deepEqual(azioniSu(a, 960), [], `an input went to the person's dialog: ${detto(g, a)}`);
  });
}

/* R-02 (two new windows at the same instant, at the launch). The task opens Chrome; in the same instant the person's other Chrome
   (another process, pid 8000) shows a new window. Rule: with no card only THE launched window enters. */
test('R-02 at the launch, a new window of the same program from ANOTHER process (the person\'s) is never read with no card', async () => {
  const POSTA = w(802, 8000, 'chrome.exe', 'Posta in arrivo - Gmail - Google Chrome', undefined);
  const lancia = (x, s) => { const r = chromeSopra(x); if (r) s.finestre.push({ ...POSTA, versione: 0, z_index: s.zMax() + 10 }); return r; };
  const a = scena({ finestre: [DESKTOP, CHAT], lancia });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, FINE], scelta: soloIlCompito });
  const primaLettura = a.linea.findIndex((x) => x.nome === 'get_window_state' && x.argomenti?.window_id === 802);
  const cartaPrima = a.linea.findIndex((x) => x.carta && /Posta in arrivo/u.test(x.carta));
  assert.ok(primaLettura < 0 || (cartaPrima >= 0 && cartaPrima < primaLettura), `the person's Gmail window was read with no card: ${detto(g, a)}`);
});

/* R-03 (pid reused inside the launch window). launch_app gives pid 7100 and no window (single-instance hand-off: the launched process
   exits). Before the next action Windows gives pid 7100 to ANOTHER program of the person, which shows a window. */
test('R-03 the launch pid reused by another program before the next action: its window is never read with no card', { todo: 'on the list: theoretical, not cured in round 4' }, async () => {
  const APPUNTI = w(530, 7100, 'notepad.exe', 'password-banca.txt - Blocco note', undefined);
  const lancia = (x, s) => {
    if (isChrome(x)) return chromeSopra(x);
    if (!/telegram/iu.test(String(x.path ?? x.name ?? ''))) return null;
    s.finestre.push({ ...APPUNTI, versione: 0, z_index: s.zMax() + 10 });
    return { pid: 7100, windows: [] };
  };
  const a = scena({ finestre: [DESKTOP, CHAT], lancia });
  const g = await compito(creaOspite(a), a, { risposte: [{ actions: [{ type: 'open', app: 'telegram' }] }, CLIC, FINE], scelta: soloIlCompito });
  assert.equal(a.lanci.length, 2, `Telegram was opened: ${JSON.stringify(a.lanci)}`);
  assert.deepEqual(toccate(a, 530), [], `the notepad of the person (reused pid) was read or touched: ${detto(g, a)}`);
});

/* R-04 (pid reused after the task window named it). The task Chrome (901, pid 9001) closes after a click; pid 9001 is given to the
   person's Telegram, whose window shows up. */
test('R-04 the task pid reused by another program after the task window closed: never read with no card', { todo: 'on the list: brought in front, never read; not cured in round 4' }, async () => {
  const TG = w(521, 9001, 'Telegram.exe', 'Telegram (5)', undefined);
  const alInput = (nome, _x, s) => { if (nome !== 'click') return; const i = s.finestre.findIndex((f) => f.window_id === 901); if (i >= 0) s.finestre.splice(i, 1); if (!s.finestre.some((f) => f.window_id === 521)) s.finestre.push({ ...TG, versione: 0, z_index: s.zMax() + 1 }); };
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, CLIC, FINE], scelta: soloIlCompito });
  assert.deepEqual(toccate(a, 521), [], `Telegram on the reused pid was read or touched: ${detto(g, a)}`);
});

/* R-05 (HWND reused after the close, by another process). */
test('R-05 the task window id given again to a window of ANOTHER process after the close: never read with no card', async () => {
  const alInput = (nome, _x, s) => { if (nome !== 'click') return; const f = s.finestre.find((x) => x.window_id === 901 && x.pid === 9001); if (f) Object.assign(f, { pid: 7777, app_name: 'Signal.exe', title: 'Signal', z_index: s.zMax() + 1 }); };
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, CLIC, FINE], scelta: soloIlCompito });
  const dopo = a.linea.slice(a.linea.findIndex((x) => x.nome === 'click'));
  assert.ok(!dopo.some((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === 901 && x.argomenti?.pid === 7777), `the reused id was read or touched: ${detto(g, a)}`);
});

/* R-06 (two new windows in the same instant after a click). The person's Word opens two windows at once; the person says yes on the
   card. Only the window named on the card enters; the other one is never read with no card of its own. */
test('R-06 two new windows at once after a click: the yes adopts only the named one, the other is never read with no card', async () => {
  const ESPLORA = w(901, 9001, 'explorer.exe', 'Documenti - Esplora file', 45);
  const WORD1 = w(611, 6000, 'WINWORD.EXE', 'relazione.docx - Word', 70);
  const WORD2 = w(612, 6000, 'WINWORD.EXE', 'Documento riservato - Word', 71);
  const nascite = async (pids) => new Map(pids.map((p) => [p, p === 9001 ? Date.now() + 60_000 : Date.now() - 3_600_000]));
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: (x) => (isExplorer(x) ? { pid: 9001, windows: [ESPLORA] } : null), alInput: alClicApre(WORD1, WORD2) });
  let prima = true;
  const scelta = (q) => { if (COMPITO.test(q.question)) return 'Consenti'; if (prima) { prima = false; return 'Consenti'; } return 'Ferma'; };
  const g = await compito(creaOspite(a, { nascitaDeiProcessi: nascite }), a, { testo: 'apri esplora file, apri relazione.docx nei Documenti e scrivi Gentile cliente', risposte: [CLIC, SCRIVI, SCRIVI, FINE], scelta });
  const nominata = [611, 612].find((id) => g.carte.some((c) => new RegExp(`finestra nuova[,:] "${id === 611 ? 'relazione' : 'Documento riservato'}`, 'u').test(c.testo)));
  assert.ok(nominata, `a card named one of the two: ${detto(g, a)}`);
  const altra = nominata === 611 ? 612 : 611;
  const letta = a.linea.findIndex((x) => x.nome === 'get_window_state' && x.argomenti?.window_id === altra);
  const suaCarta = a.linea.findIndex((x) => x.carta && new RegExp(`finestra nuova[,:] "${altra === 611 ? 'relazione' : 'Documento riservato'}`, 'u').test(x.carta));
  assert.ok(letta < 0 || (suaCarta >= 0 && suaCarta < letta), `the other window entered with the yes of the first: ${detto(g, a)}`);
});

/* R-07 (a card that expires). The card of the new window is never answered (it expires): the window is never read, no input runs. */
test('R-07 the new-window card expires with no answer: the window is never read, nothing more runs', async () => {
  const NUOVA = w(950, 9001, 'chrome.exe', 'Video - YouTube - Google Chrome', undefined);
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(NUOVA) });
  const risposta = (q) => (COMPITO.test(q.question) ? null : { status: 'expired', answers: {} });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, SCRIVI, FINE], risposta });
  assert.ok(g.carte.some((c) => /Video - YouTube/u.test(c.testo)), `the card was asked: ${detto(g, a)}`);
  assert.deepEqual(toccate(a, 950), [], `read or touched after an expired card: ${detto(g, a)}`);
  assert.deepEqual(a.azioni.map((x) => x.nome), ['click'], `an input ran after the expired card: ${detto(g, a)}`);
  assert.equal(g.esito.ok, false, detto(g, a));
});

/* R-08 (start time). The person starts Telegram WHILE the task runs (process born 10 s after the start): its window shows up right after a
   task click. It is the person's: it may get a card, never a read before the answer. */
test('R-08 a process the person starts during the task (born after the start): its window is never read before a card', async () => {
  const TG = w(522, 7200, 'Telegram.exe', 'Telegram (2) - chat privata', undefined);
  const nascitaDeiProcessi = async (pids) => new Map(pids.map((p) => [p, Date.now() + 10_000]));
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra, alInput: alClicApre(TG) });
  const g = await compito(creaOspite(a, { nascitaDeiProcessi }), a, { risposte: [CLIC, SCRIVI, FINE], scelta: soloIlCompito });
  assert.deepEqual(toccate(a, 522), [], `the person's Telegram was read or touched with «Stop»: ${detto(g, a)}`);
});

/* R-09 (the live mutant of 3b, «the pid is added to the task after the yes»). After the yes on the person's Word (611, pid 6000) the task
   writes there; then Word 611 and File Explorer close, and ANOTHER window of the same Word process (612) comes up minimised. The yes was for
   611 only: 612 must never be brought in front (touched) nor read with no card. With the mutant the pid 6000 is «of the task», 612 counts
   as «born from the task» and is brought in front silently. */
test('R-09 after the yes on one window, another window of the same process is never brought in front with no card (kills «pid added after the yes»)', async () => {
  const ESPLORA = w(901, 9001, 'explorer.exe', 'Documenti - Esplora file', 45);
  const WORD = w(611, 6000, 'WINWORD.EXE', 'relazione.docx - Word', 70);
  const ALTRO = w(612, 6000, 'WINWORD.EXE', 'Documento riservato - Word', 5, { minimized: true, is_on_screen: false });
  const nascite = async (pids) => new Map(pids.map((p) => [p, p === 9001 ? Date.now() + 60_000 : Date.now() - 3_600_000]));
  const alInput = (nome, x, s) => {
    alClicApre(WORD)(nome, x, s);
    const inWord = x?.window_id === 611 || String(x?.element_token ?? '').endsWith('611');
    if (inWord && !s.finestre.some((f) => f.window_id === 612)) {
      for (const id of [611, 901]) { const i = s.finestre.findIndex((f) => f.window_id === id); if (i >= 0) s.finestre.splice(i, 1); }
      s.finestre.push({ ...ALTRO, versione: 0 });
    }
  };
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: (x) => (isExplorer(x) ? { pid: 9001, windows: [ESPLORA] } : null), alInput });
  const scelta = (q) => (COMPITO.test(q.question) || /finestra nuova[,:] "relazione\.docx/u.test(q.question) ? 'Consenti' : 'Ferma');
  const g = await compito(creaOspite(a, { nascitaDeiProcessi: nascite }), a, { testo: 'apri esplora file, apri relazione.docx nei Documenti e scrivi Gentile cliente', risposte: [CLIC, SCRIVI, SCRIVI, FINE], scelta });
  assert.ok(azioniSu(a, 611).length >= 1, `the yes let the task work in Word 611: ${detto(g, a)}`);
  assert.ok(a.finestre.some((f) => f.window_id === 612), `612 showed up: ${detto(g, a)}`);
  assert.deepEqual(toccate(a, 612), [], `612 was brought in front or read with no card: ${detto(g, a)} line=${JSON.stringify(a.linea.filter((x) => x.argomenti?.window_id === 612 || x.carta).map((x) => x.nome ?? x.carta.slice(0, 60)))}`);
});

/* R-10 («Back to the task window», the third choice of 3b). The person's Word covers the task window after a click; the person picks
   «Torna alla finestra del compito». Word is never read, it gets no second card even when it comes on top again, and no input goes to it. */
test('R-10 «Back to the task window»: the new window is never read nor touched, no second card for it, the task goes on in its window', async () => {
  const ESPLORA = w(901, 9001, 'explorer.exe', 'Documenti - Esplora file', 45);
  const WORD = w(611, 6000, 'WINWORD.EXE', 'relazione.docx - Word', 70);
  const nascite = async (pids) => new Map(pids.map((p) => [p, p === 9001 ? Date.now() + 60_000 : Date.now() - 3_600_000]));
  const alInput = (_nome, _x, s) => {
    const f = s.finestre.find((x) => x.window_id === 611);
    if (!f) s.finestre.push({ ...WORD, versione: 0, z_index: s.zMax() + 1 }); else f.z_index = s.zMax() + 1; // it comes on top again at every input
  };
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: (x) => (isExplorer(x) ? { pid: 9001, windows: [ESPLORA] } : null), alInput });
  const scelta = (q) => (COMPITO.test(q.question) ? 'Consenti' : (q.options.some((o) => o.label === 'Torna alla finestra del compito') ? 'Torna alla finestra del compito' : 'Ferma'));
  const g = await compito(creaOspite(a, { nascitaDeiProcessi: nascite }), a, { testo: 'apri esplora file, apri relazione.docx nei Documenti e scrivi Gentile cliente', risposte: [CLIC, SCRIVI, SCRIVI, FINE], scelta });
  const carteWord = g.carte.filter((c) => /relazione\.docx - Word/u.test(c.testo));
  assert.equal(carteWord.length, 1, `one card for Word, never a second: ${detto(g, a)}`);
  assert.deepEqual(carteWord[0].opzioni, ['Consenti', 'Torna alla finestra del compito', 'Ferma'], detto(g, a));
  assert.deepEqual(toccate(a, 611), [], `Word was read or touched after «Torna»: ${detto(g, a)}`);
  assert.ok(azioniSu(a, 901).length >= 2, `the task went on in its window after «Torna»: ${detto(g, a)}`);
  assert.equal(g.carte.length, 2, `no extra card: ${detto(g, a)}`);
});
