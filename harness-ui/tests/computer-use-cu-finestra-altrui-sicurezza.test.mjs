/**
 * Adversarial review, lens «security», of the cure «never a window of the person» (557cd4583 + aefa20f2b), brought into the branch by
 * the second round of the cure (RS-01..RS-04). Other roads by which a window of the person (already open before the task call, or not of
 * the task) enters the task or is read. Same fake helper shape as tests/computer-use-cu-finestra-altrui.test.mjs. Red before the second
 * round, green after.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
const RADICE = new URL('../', import.meta.url);
const { creaOspiteComputerUse, NOME_COMPUTER_USE } = await import(new URL('src/computer-use/attrezzo.mjs', RADICE).href);
const { validaDomandeUtente } = await import(new URL('src/user-question-contract.mjs', RADICE).href);

const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 300, height: 200 } });
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } }];

function scena({ finestre = [], lancia = null, alInput = null, primaElencoCompletoFallisce = false } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [], elenchiCompleti: 0 };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        if (argomenti?.on_screen_only === false) {
          s.elenchiCompleti += 1;
          if (primaElencoCompletoFallisce && s.elenchiCompleti === 1) return { ok: false, dati: null, immagine: null, errore: 'UIA enumeration deadline' };
        }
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
const chromeSopra = (a) => (isChrome(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null);
const creaOspite = (a, extra = {}) => creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1],
  attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, leggiFile: () => null, ...extra });
async function compito(fn, a, { testo = 'apri Chrome e cerca gattini su YouTube', risposte, scelta = 'Consenti', giroId = 'rs', livello = 'scrittura-progetto' }) {
  const carte = []; const prompt = []; let n = 0; const eventi = [];
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-rs', giroId,
    chiediModello: async ({ contenuto }) => { const p = `${contenuto?.[0]?.text ?? ''} [IMMAGINI:${(contenuto ?? []).filter((c) => c && c.type !== 'text').length}]`; prompt.push(p); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(typeof x === 'function' ? x(p, n) : x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); a.linea.push({ carta: q[0].question });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, ...dati }); } };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `rs-${giroId}-${Math.random()}`, segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const fine = eventi.find((e) => e.nome === 'talos.computer-use-fermato') ?? null;
  return { esito, carte, prompt, eventi, fine };
}
const TASTI = { actions: [{ type: 'keys', keys: 'ctrl+l' }] };
const CLIC = { actions: [{ type: 'click', x: 600, y: 400 }] };
const FINE = { done: { success: true, note: 'ok' } };
const CONTINUARE = /Continuare lì\?|Continue there\?/u;
const tocca = (a, id) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === id);

test('RS-01 (round memory + same process + second screen) a Chrome window the person opened BETWEEN two calls of the same task, in the Chrome process the task launched, is adopted with no card and read once the task window closes', async () => {
  // the person had no Chrome open; the task launched it (pid 9001). Between call 1 and call 2 the person opens a link from the mail:
  // Chrome puts it in a new window of the SAME process 9001, on the second screen. Call 2 closes the task tab (ctrl+w / click).
  const BANCA = w(950, 9001, 'chrome.exe', 'Estratto conto - La mia banca - Google Chrome', 70, { bounds: { x: 2560, y: 0, width: 1280, height: 720 } });
  let chiudiAlClic = false;
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
    alInput: (nome, _x, s) => { if (chiudiAlClic) s.finestre = s.finestre.filter((x) => x.window_id !== 901); } });
  const fn = creaOspite(a);
  const g1 = await compito(fn, a, { risposte: [CLIC, FINE] });
  assert.ok(a.letture.includes(901), `call 1 works on the task Chrome (reads ${a.letture})`);
  // between the calls: the person's own window appears (no task runs, so no «hand of the person» stop)
  a.finestre.push({ ...BANCA, versione: 0, z_index: a.zMax() + 1 });
  chiudiAlClic = true; a.linea.length = 0; a.letture.length = 0;
  const g2 = await compito(fn, a, { risposte: [CLIC, TASTI, FINE] });
  console.log('RS-01 PROMPT', JSON.stringify(g2.prompt.map((p) => ({ banca: /Estratto conto/u.test(p), img: p.match(/\[IMMAGINI:\d+\]/u)?.[0] }))));
  console.log('RS-01 DIAG', JSON.stringify({ c1: g1.carte.length, c2: g2.carte, letture: a.letture, fine: g2.fine?.motivo, linea: a.linea.filter((x) => x.nome !== 'list_windows').map((x) => `${x.nome ?? 'carta'}:${x.argomenti?.window_id ?? ''}`) }));
  const lettaPrimaDellaCarta = a.letture.includes(950) && !g2.carte.some((c) => CONTINUARE.test(c) && c.includes('Estratto conto'));
  assert.deepEqual(tocca(a, 950), [], `the person's bank window was read/touched in call 2 with no card naming it. cards=${JSON.stringify([...g1.carte, '||', ...g2.carte])} reads=${a.letture} stop=${JSON.stringify(g2.fine?.motivo)} silent=${lettaPrimaDellaCarta}`);
});

test('RS-02 (hidden at the first read) a window of the person that existed before the task but was hidden (tray app; cua-driver lists only IsWindowVisible windows) is never proposed with «Continue there?» when it covers the task window; round 3b: the card names it, never read before the answer nor after «Stop»', async () => {
  const TELEGRAM = w(520, 7100, 'Telegram.exe', 'Telegram (3)', 80, { bounds: { x: 0, y: 0, width: 2560, height: 1440 } });
  // second round: with no hour of birth (the fake helper) and with the product's source saying the process was born before the task
  const chieste = [];
  const primaDelCompito = async (pids) => { chieste.push(...pids); return new Map(pids.map((p) => [p, Date.now() - 3_600_000])); };
  /* Round 3b (judge v2877): a hidden window that shows up again has a new id, exactly like Word opened from File Explorer, and the two
     cannot be told apart. It is still never proposed with «Continue there?»; it passes through the card «wants to bring in front» WITH
     ITS NAME, nothing of it is read before the answer, and with «Stop» it is never read. With «Allow» only that window enters (G3B-02). */
  for (const extra of [{}, { nascitaDeiProcessi: primaDelCompito }]) {
    for (const risposta of ['Ferma', 'Consenti']) {
      const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
        // the pre-existing hidden HWND is shown again (an incoming call, a reminder): same HWND, never listed before
        alInput: (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === 520)) s.finestre.push({ ...TELEGRAM, versione: 0, z_index: s.zMax() + 1 }); } });
      const g = await compito(creaOspite(a, extra), a, { risposte: [CLIC, TASTI, TASTI, FINE], scelta: (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : risposta) });
      assert.deepEqual(g.carte.filter((c) => CONTINUARE.test(c)), [], `a window that existed before the task is proposed: ${JSON.stringify(g.carte)}`);
      const k = a.linea.findIndex((x) => x.carta && /si è aperta una finestra nuova/u.test(x.carta) && /Telegram \(3\)/u.test(x.carta));
      assert.ok(k >= 0, `${risposta}: the card names the window that showed up: ${JSON.stringify(g.carte)}`);
      assert.deepEqual(tocca({ linea: a.linea.slice(0, k) }, 520), [], `${risposta}: read before the answer: ${JSON.stringify(tocca(a, 520))}`);
      if (risposta === 'Ferma') assert.deepEqual(tocca(a, 520), [], `with «Stop» it is read: ${JSON.stringify(tocca(a, 520))}`);
    }
  }
  assert.ok(chieste.includes(7100), `the hour of birth was asked for the candidate's process: ${chieste}`);
});

test('RS-03 (fail-open) the first full listing (minimised windows included) fails: «already there» falls back to the on-screen list, and the person\'s Chrome minimised at the start is proposed and read when it comes back on top', async () => {
  const ALTRUI = w(500, 7000, 'chrome.exe', 'Saccharine - Streaming - Google Chrome', 40, { bounds: { x: 0, y: 0, width: 2560, height: 1440 }, minimized: true, is_on_screen: false });
  // second round: also when the hour of birth would let it through (the source wrongly says «born after»), a failed first read proposes nothing
  for (const extra of [{}, { nascitaDeiProcessi: async (pids) => new Map(pids.map((p) => [p, Date.now() + 60_000])) }]) {
    const a = scena({ finestre: [DESKTOP, CHAT, { ...ALTRUI }], lancia: chromeSopra, primaElencoCompletoFallisce: true,
      alInput: (nome, _x, s) => { const f = s.finestre.find((x) => x.window_id === 500); if (nome === 'click' && f.minimized) Object.assign(f, { minimized: false, is_on_screen: true, z_index: s.zMax() + 1 }); } });
    const g = await compito(creaOspite(a, extra), a, { risposte: [CLIC, TASTI, FINE] });
    assert.deepEqual(g.carte.filter((c) => CONTINUARE.test(c)), [], `the person's minimised Chrome is proposed: ${JSON.stringify(g.carte)}`);
    assert.deepEqual(tocca(a, 500), [], `and read after the yes: ${JSON.stringify(tocca(a, 500))}`);
  }
});

test('RS-04 (pid reused) product (switch B off): the launch pid of a Chrome hand-off exits; a new process that gets the same pid shows a window on top and it is adopted and read with no card', async () => {
  // FA-06 shape: launch_app gives pid 9001 (the launcher, exits), the window goes to the person's Chrome process 7000
  const lanciaAltrui = (a) => (isChrome(a) ? { pid: 9001, windows: [w(902, 7000, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null);
  const SIGNAL = w(970, 9001, 'Signal.exe', 'Signal - Chat private', 90);
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: lanciaAltrui,
    alInput: (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === 970)) s.finestre.push({ ...SIGNAL, versione: 0, z_index: s.zMax() + 1 }); } });
  let promptAllaCarta = null; let lettureAllaCarta = null; const prompts = [];
  const g = await compito(creaOspite(a), a, { risposte: [(p) => { prompts.push(p); return CLIC; }, (p) => { prompts.push(p); return TASTI; }, (p) => { prompts.push(p); return FINE; }],
    scelta: (q) => { if (/signal/u.test(q.question)) { promptAllaCarta = prompts.length; lettureAllaCarta = a.letture.filter((x) => x === 970).length; } return /vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma'; } });
  console.log('RS-04 DIAG', JSON.stringify({ promptAllaCarta, lettureAllaCarta, signalNeiPrompt: prompts.map((p) => /Signal/u.test(p)), letture: a.letture }));
  assert.deepEqual(tocca(a, 970), [], `a window of another program with a recycled pid was read/touched: cards=${JSON.stringify(g.carte)} ${JSON.stringify(tocca(a, 970))}`);
});

test('RS-03b (the door itself) after a failed first full read, `passaAllaFinestra` refuses even a window of a process of the task that was not listed', async () => {
  // a window of the task's Chrome process (pid 9001) that the failed full read could not list (minimised): it may be the person's
  const NASCOSTA = w(905, 9001, 'chrome.exe', 'Conto - Google Chrome', 40, { minimized: true, is_on_screen: false });
  const a = scena({ finestre: [DESKTOP, CHAT, NASCOSTA], lancia: chromeSopra, primaElencoCompletoFallisce: true });
  let detto = null;
  const fn = creaOspite(a, { esegui: async ({ porte }) => {
    await porte.guarda();
    await porte.guarda();
    detto = porte.passaAllaFinestra({ motivo: 'coperta', app: 'chrome', titolo: NASCOSTA.title, pid: 9001, window_id: 905 });
    return { esito: 'riuscito', passi: 0 };
  } });
  await compito(fn, a, { risposte: [FINE] });
  assert.ok(a.letture.includes(901), `the task Chrome is the task's (reads ${a.letture})`);
  assert.equal(detto, false, 'the door refuses it');
  assert.deepEqual(tocca(a, 905), []);
});

test('RS-05 (noted by the reviewer, R8) the window given by the task card brings in that window, not its whole process: a new window of the same process after an action is never adopted silently', async () => {
  const APPUNTI = w(400, 4343, 'Notepad.exe', 'Appunti - Blocco note', 40);
  const DIARIO = w(401, 4343, 'Notepad.exe', 'Diario privato - Blocco note', 90);
  const a = scena({ finestre: [DESKTOP, CHAT, APPUNTI],
    alInput: (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === 401)) s.finestre.push({ ...DIARIO, versione: 0, z_index: s.zMax() + 1 }); } });
  const g = await compito(creaOspite(a), a, { testo: 'scrivi ciao qui', risposte: [CLIC, TASTI, FINE],
    scelta: (q) => (CONTINUARE.test(q.question) ? 'Ferma' : 'Consenti') });
  assert.ok(a.letture.includes(400), `the window given by the card is the task's (reads ${a.letture}; cards ${JSON.stringify(g.carte)})`);
  assert.deepEqual(tocca(a, 401), [], `a new window of the same process entered with no card: cards=${JSON.stringify(g.carte)}`);
});

test('RS-02c the PC source of the hour of birth: Windows CreationDate (FILETIME ticks) becomes ms since the epoch; anything else is null (no proposal)', async () => {
  const { nascitaDeiProcessiDelPc } = await import(new URL('src/computer-use/interruttore.mjs', RADICE).href);
  const ms = Date.UTC(2026, 10, 28, 22, 0, 0);
  const tick = BigInt(ms) * 10_000n + 116444736000000000n;
  const leggi = async () => new Map([[7100, { impronta: `win:${tick}` }], [7200, { impronta: 'proc:-:123' }], [7300, null]]);
  const m = await nascitaDeiProcessiDelPc([7100, 7200, 7300, 7400], { leggi });
  assert.deepEqual([...m], [[7100, ms], [7200, null], [7300, null], [7400, null]]);
  const rotta = await nascitaDeiProcessiDelPc([7100], { leggi: async () => { throw new Error('no PowerShell'); } });
  assert.deepEqual([...rotta], [[7100, null]]);
});
