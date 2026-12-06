/**
 * Computer use, «never adopt a window of the person» (judge v2863, cure a-b; finding CU-REPERTO-CHROME-VERO-2026-11-28.md). Live on
 * 28/11 21:04 the task's own Chrome (test profile, new pid) was launched UNDER the person's maximised Chrome. The task window was
 * «covered», the card «In front now: <the person's Chrome>. TALOS has not read it. Continue there?» proposed the window on top, the
 * yes put it among the task windows (`passaAllaFinestra`), the round memory kept it for the second call, and five screenshots of the
 * person's screen went to the model.
 * Pinned here, on the real loop and host with a fake helper shaped like cua-driver (no test touches the real screen):
 *  - a window that was already there at the first read is never proposed: covered ⇒ the «bring the task window in front» card (it adopts
 *    nothing), closed ⇒ the task stops with «finestra-chiusa»; `passaAllaFinestra` refuses an id that was already there;
 *  - the round memory never keeps such a window (second call of the same task in the same round);
 *  - test-only switch B (`prove.profiloChrome`): a Chrome whose pid does not come from the task's launch stays out of the task.
 * Like Hermes, which works only on the target it captured and clears it so «a failed lookup cannot misroute input»
 * (hermes-agent-2026-11-27/tools/computer_use/cua_backend.py:358-370).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE, fraseFinale } from '../src/computer-use/attrezzo.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 300, height: 200 } }); // pid 1 = pidDiTalos
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
// the person's Chrome, maximised, already on the screen at the first read (the live HWND 0xbee078e)
const ALTRUI = w(500, 7000, 'chrome.exe', 'Saccharine - Streaming - Google Chrome', 40, { bounds: { x: 0, y: 0, width: 2560, height: 1440 } });
const ID_ALTRUI = ALTRUI.window_id;
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } }];

/** A live scene (the shape of `computer-use-cu-urgente-giro5.test.mjs`): reads, launches and inputs are recorded in `linea`. */
function scena({ finestre = [], lancia = null, alInput = null } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(({ versione, ...x }) => ({ ...x })) }, immagine: null, errore: null };
      }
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
      if (nome === 'debug_window_info') return { ok: true, dati: { pid: argomenti.pid, windows: s.finestre.filter((x) => x.pid === argomenti.pid).map((x) => ({ hwnd: x.window_id })) }, immagine: null, errore: null };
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
// the task's Chrome: a NEW window with a NEW pid, launched UNDER the person's maximised Chrome (covered)
const chromeSotto = (a) => (isChrome(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 30)] } : null);
const chromeSopra = (a) => (isChrome(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null);

// second round of the cure (RS-02): the hour of birth of a process (Windows CreationDate); born after the task start => «Continue there?»
const NATI_DOPO = async (pids) => new Map(pids.map((p) => [p, Date.now() + 60_000]));
const creaOspite = (a, extra = {}) => creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1],
  attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, leggiFile: () => null, ...extra });
async function compito(fn, a, { testo = 'apri Chrome e cerca gattini su YouTube', risposte, scelta = 'Consenti', giroId = 'fa', livello = 'scrittura-progetto' }) {
  const carte = []; const prompt = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-fa', giroId,
    chiediModello: async ({ contenuto }) => { const p = contenuto?.[0]?.text ?? ''; prompt.push(p); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(typeof x === 'function' ? x(p, n) : x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `fa-${giroId}-${n}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const fine = eventi.find((e) => e.nome === 'talos.computer-use-fermato') ?? null;
  return { esito, carte, prompt, eventi, fine };
}
// the first step is decided on an unread screen: a click by coordinates needs a read window, so the model asks for keys (live: «tasti», «scrivi»)
const TASTI = { actions: [{ type: 'keys', keys: 'ctrl+l' }] };
const CLIC = { actions: [{ type: 'click', x: 600, y: 400 }] };
const FINE = { done: { success: true, note: 'ok' } };
// every call of the helper that touched the person's window (a read, a capture, a bring-to-front, an input): none is allowed
const toccateAltrui = (a) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === ID_ALTRUI);
const CONTINUARE = /Continuare lì\?|Continue there\?/u;
const PORTARE_DAVANTI = /TALOS vuole portare davanti|TALOS wants to bring/u;

test('FA-01 (the live finding) the task Chrome covered by the person\'s Chrome: never read, never adopted; the card is «bring the task window in front»', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT, ALTRUI], lancia: chromeSotto });
  const fn = creaOspite(a);
  const g = await compito(fn, a, { risposte: [TASTI, CLIC, FINE] });
  assert.deepEqual(toccateAltrui(a), [], `the person's window was touched: ${JSON.stringify(toccateAltrui(a))}`);
  assert.ok(!g.prompt.some((p) => p.includes('Saccharine')), 'its title never reaches the model');
  assert.deepEqual(g.carte.filter((c) => CONTINUARE.test(c)), [], `no «Continue there?» card: ${JSON.stringify(g.carte)}`);
  const davanti = g.carte.filter((c) => PORTARE_DAVANTI.test(c));
  assert.ok(davanti.length === 1 || g.fine, `the «bring in front» card, or the stop: ${JSON.stringify(g.carte)}`);
  if (davanti.length) assert.match(davanti[0], /Nuova scheda - Google Chrome/u, 'the card names the TASK window to bring in front');
  assert.ok(a.letture.includes(901), 'after the yes the task window is brought in front and read');
  assert.ok(a.azioni.every((x) => x.argomenti?.window_id !== ID_ALTRUI), 'no input to the person\'s window');
  assert.equal(g.carte.length, 2, `rule 17: the task card and the «bring in front» card, nothing more: ${JSON.stringify(g.carte)}`);

  // second call of the same task in the same round: the person's Chrome is on top again; it is still not a task window
  a.finestre.find((x) => x.window_id === ID_ALTRUI).z_index = a.zMax() + 1;
  a.linea.length = 0;
  const g2 = await compito(fn, a, { risposte: [TASTI, FINE] });
  assert.deepEqual(toccateAltrui(a), [], `second call: the person's window was touched: ${JSON.stringify(toccateAltrui(a))}`);
  assert.deepEqual(g2.carte.filter((c) => CONTINUARE.test(c)), [], JSON.stringify(g2.carte));
  assert.ok(!g2.prompt.some((p) => p.includes('Saccharine')));
  // the yes of the first call holds for this round (V5): the task window comes in front again with no second card
  assert.deepEqual(g2.carte, [], JSON.stringify(g2.carte));
  assert.ok(a.letture.includes(901), 'second call: the task window is read again');
});

test('FA-08 a NEW window allowed on «Continue there?» holds for that call only: the round memory does not keep it', async () => {
  const POSTA = w(303, 7070, 'olk.exe', 'Posta in arrivo - Outlook', 60);
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
    alInput: (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === 303)) s.finestre.push({ ...POSTA, versione: 0, z_index: s.zMax() + 1 }); } });
  const fn = creaOspite(a, { nascitaDeiProcessi: NATI_DOPO });
  const g = await compito(fn, a, { risposte: [CLIC, TASTI, FINE] });
  assert.ok(g.carte.some((c) => CONTINUARE.test(c)), JSON.stringify(g.carte));
  assert.ok(a.letture.includes(303), 'first call: after the yes the new window is read');
  a.letture.length = 0;
  let primaDellaCarta = null;
  const g2 = await compito(fn, a, { risposte: [TASTI, FINE],
    scelta: (q) => { if (CONTINUARE.test(q.question)) primaDellaCarta = [...a.letture]; return CONTINUARE.test(q.question) ? 'Ferma' : 'Consenti'; } });
  assert.ok(g2.carte.some((c) => CONTINUARE.test(c)), `second call: the card again: ${JSON.stringify(g2.carte)}`);
  assert.ok(primaDellaCarta && !primaDellaCarta.includes(303), 'second call: not read before the card');
  assert.ok(!a.letture.includes(303), 'second call: with «Stop» never read');
});

test('FA-02 the person answers «Stop» on the «bring in front» card: the task stops and the person\'s window is never read', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT, ALTRUI], lancia: chromeSotto });
  const g = await compito(creaOspite(a), a, { risposte: [TASTI, FINE], scelta: (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma') });
  assert.deepEqual(toccateAltrui(a), []);
  assert.equal(g.esito.ok, false);
  assert.ok(g.fine, 'stopped');
});

test('FA-03 the task window is closed and the window now on top was already there: no proposal, the task stops with «finestra-chiusa»', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT, ALTRUI], lancia: chromeSopra,
    alInput: (nome, _x, s) => { if (nome === 'click') s.finestre = s.finestre.filter((x) => x.window_id !== 901); } });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, TASTI, FINE] });
  assert.deepEqual(toccateAltrui(a), [], JSON.stringify(toccateAltrui(a)));
  assert.deepEqual(g.carte.filter((c) => CONTINUARE.test(c)), [], JSON.stringify(g.carte));
  assert.equal(g.fine?.motivo, 'finestra-chiusa', JSON.stringify(g.fine));
  assert.match(fraseFinale({ esito: 'fermato', motivo: 'finestra-chiusa', passi: 1 }, null), /window of this task was closed/u);
  // the new stop reason has its own sentence on screen, English first, then Italian
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../frontend/src/components/computer-use/parole.js', import.meta.url), 'utf8'), /'finestra-chiusa': 'computer\.end\.windowClosed'/u);
  const { default: testi } = await import('../frontend/src/i18n/testi/computer.js');
  assert.match(testi.en['end.windowClosed'], /^The window I was working in was closed, so I stopped\./u);
  assert.match(testi.it['end.windowClosed'], /^La finestra su cui lavoravo è stata chiusa, quindi mi sono fermato\./u);
});

test('FA-04 `passaAllaFinestra` refuses an id that was already there at the first read (the door itself, without the loop)', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT, ALTRUI], lancia: chromeSotto });
  let detto = null;
  const fn = creaOspite(a, { esegui: async ({ porte }) => {
    await porte.guarda();
    await porte.guarda();
    detto = porte.passaAllaFinestra({ motivo: 'coperta', app: 'chrome', titolo: ALTRUI.title, pid: ALTRUI.pid, window_id: ID_ALTRUI });
    await porte.guarda();
    return { esito: 'riuscito', passi: 0 };
  } });
  await compito(fn, a, { risposte: [FINE] });
  assert.equal(detto, false, 'the door refuses the person\'s window');
  assert.deepEqual(toccateAltrui(a), [], JSON.stringify(toccateAltrui(a)));
});

test('FA-05 a NEW window of another program covering the task window is still proposed with its card (unchanged), and read only after the yes', async () => {
  const POSTA = w(303, 7070, 'olk.exe', 'Posta in arrivo - Outlook', 60);
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
    alInput: (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === 303)) s.finestre.push({ ...POSTA, versione: 0, z_index: s.zMax() + 1 }); } });
  let primaDelSi = null;
  const g = await compito(creaOspite(a, { nascitaDeiProcessi: NATI_DOPO }), a, { risposte: [CLIC, TASTI, FINE],
    scelta: (q) => { if (CONTINUARE.test(q.question)) primaDelSi = [...a.letture]; return /Continuare lì/u.test(q.question) ? 'Ferma' : 'Consenti'; } });
  assert.ok(g.carte.some((c) => CONTINUARE.test(c)), JSON.stringify(g.carte));
  assert.ok(primaDelSi && !primaDelSi.includes(303), 'not read before the answer');
  assert.ok(!a.letture.includes(303), 'with «Stop» never read');
});

test('FA-06 (switch B) with the test Chrome profile on, a NEW window born from the task launch inside another Chrome process is the task\'s (judge v3142)', async () => {
  // the launch returns pid 9001, but the new window belongs to the person's Chrome process (pid 7000): a single-process hand-off.
  // Judge v3142 (Sandbox runs 2 and 5, 03/12) supersedes v2863 b here: the window was absent before the launch, so it is the task's;
  // every OTHER window of that process stays out (FA-07, and AP-01..AP-03 in computer-use-cu-apri-gia-aperto-026.test.mjs)
  const lanciaAltrui = (a) => (isChrome(a) ? { pid: 9001, windows: [w(902, 7000, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null);
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: lanciaAltrui });
  await compito(creaOspite(a, { prove: { profiloChrome: 'C:/T/cu-finestra-altrui-lavoro/profilo-chrome' } }), a, { risposte: [TASTI, FINE] });
  assert.ok(a.letture.includes(902), `the window born from the launch is read (reads: ${a.letture.join(',')})`);
  assert.ok(a.azioni.some((x) => x.argomenti?.window_id === 902), JSON.stringify(a.azioni));
  // without the switch (the product) the hand-off window is followed as before (revisore C della 0.2.3)
  const b = scena({ finestre: [DESKTOP, CHAT], lancia: lanciaAltrui });
  await compito(creaOspite(b), b, { risposte: [FINE] });
  assert.ok(b.letture.includes(902), `without the switch the hand-off window is the task's (reads: ${b.letture.join(',')})`);
  // with the switch on, the Chrome window of the task's OWN launch (pid 9001) is still the task's: read, and the click goes there
  const c = scena({ finestre: [DESKTOP, CHAT, ALTRUI], lancia: chromeSopra });
  await compito(creaOspite(c, { prove: { profiloChrome: 'C:/T/cu-finestra-altrui-lavoro/profilo-chrome' } }), c, { risposte: [CLIC, FINE] });
  assert.ok(c.letture.includes(901), `the launched Chrome is read (reads: ${c.letture.join(',')})`);
  assert.ok(c.azioni.some((x) => x.nome === 'click' && x.argomenti?.window_id === 901), JSON.stringify(c.azioni));
  assert.deepEqual(toccateAltrui(c), []);
});

test('FA-07 (switch B) the door refuses a Chrome window of a foreign pid even when its id is new', async () => {
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra });
  let detto = null;
  const fn = creaOspite(a, { prove: { profiloChrome: 'C:/T/cu-finestra-altrui-lavoro/profilo-chrome' }, esegui: async ({ porte }) => {
    await porte.guarda();
    detto = porte.passaAllaFinestra({ motivo: 'coperta', app: 'chrome', titolo: 'x', pid: 7000, window_id: 903 });
    return { esito: 'riuscito', passi: 0 };
  } });
  await compito(fn, a, { risposte: [FINE] });
  assert.equal(detto, false);
});

test('FA-05b (second round, RS-02) the same NEW window of another program, with no hour of birth of its process (or born before the task): never «Continue there?»; round 3b: the card names it, never read before the answer nor after «Stop»', async () => {
  const POSTA = w(303, 7070, 'olk.exe', 'Posta in arrivo - Outlook', 60);
  // round 3b (judge v2877): it goes through the card «wants to bring in front» with its name (G3B-01); with «Stop» it is never touched
  for (const extra of [{}, { nascitaDeiProcessi: async (pids) => new Map(pids.map((p) => [p, Date.now() - 3_600_000])) }, { nascitaDeiProcessi: async () => { throw new Error('PowerShell down'); } }]) {
    const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
      alInput: (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === 303)) s.finestre.push({ ...POSTA, versione: 0, z_index: s.zMax() + 1 }); } });
    const g = await compito(creaOspite(a, extra), a, { risposte: [CLIC, TASTI, FINE], scelta: (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma') });
    assert.deepEqual(g.carte.filter((c) => CONTINUARE.test(c)), [], JSON.stringify(g.carte));
    assert.ok(g.carte.some((c) => /si è aperta una finestra nuova/u.test(c) && /Posta in arrivo - Outlook/u.test(c)), `the card names it: ${JSON.stringify(g.carte)}`);
    assert.ok(!a.letture.includes(303), 'never read');
    assert.ok(a.linea.every((x) => x.argomenti?.window_id !== 303 || x.nome === 'list_windows'), 'never touched');
  }
});
