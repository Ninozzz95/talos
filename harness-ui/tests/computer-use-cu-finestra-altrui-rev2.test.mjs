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


/* ===== Revisore avversario del secondo giro (RS-01..04), lente sicurezza, 29/11. Solo nella copia C:/T/cu-rev2-sicurezza. ===== */
const BANCA = (extra = {}) => w(950, 9001, 'chrome.exe', 'Estratto conto - La mia banca - Google Chrome', 70, extra);
const falliscaIlProssimoElencoCompleto = (a) => {
  const orig = a.chiama.bind(a); let una = true;
  a.chiama = async (nome, argomenti) => {
    if (una && nome === 'list_windows' && argomenti?.on_screen_only === false) { una = false; a.linea.push({ nome, argomenti }); return { ok: false, dati: null, immagine: null, errore: 'UIA enumeration deadline' }; }
    return orig(nome, argomenti);
  };
};

test('REV2-01 (giudice v2867, clic del compito) a NEW window that appears in the task Chrome process right after a task click is adopted with no card and read', async () => {
  // one call only. The click (or anything else: a mail reminder, another program opening a URL) makes the task's own Chrome process
  // (pid 9001, same exe) open a new top-level window. Condition v2867: it passes through a card and is NEVER adopted silently.
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
    alInput: (nome, _x, s) => { if (nome === 'click' && !s.finestre.some((x) => x.window_id === 950)) s.finestre.push({ ...BANCA(), versione: 0, z_index: s.zMax() + 1 }); } });
  const g = await compito(creaOspite(a), a, { risposte: [CLIC, TASTI, FINE], scelta: (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma') });
  const nomina = g.carte.filter((c) => c.includes('Estratto conto'));
  assert.deepEqual(tocca(a, 950), [], `new window after a task click read/touched with no card: cards=${JSON.stringify(g.carte)} naming=${nomina.length} reads=${a.letture}`);
});

test('REV2-02 (RS-01 x RS-03, second call) the first full read of call 2 fails; the person\'s window opened between the calls in the task Chrome process, minimised, comes back after a task click and is adopted with no card and read', async () => {
  let rialza = false;
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
    alInput: (nome, _x, s) => { const f = s.finestre.find((x) => x.window_id === 950); if (rialza && nome === 'click' && f?.minimized) Object.assign(f, { minimized: false, is_on_screen: true, z_index: s.zMax() + 1 }); } });
  const fn = creaOspite(a);
  await compito(fn, a, { risposte: [CLIC, FINE] });
  assert.ok(a.letture.includes(901), `call 1 works on the task Chrome (reads ${a.letture})`);
  // between the calls: the person opens the bank in the same Chrome process (9001) and minimises it
  a.finestre.push({ ...BANCA({ minimized: true, is_on_screen: false }), versione: 0, z_index: a.zMax() + 1 });
  falliscaIlProssimoElencoCompleto(a); rialza = true; a.linea.length = 0; a.letture.length = 0;
  const g2 = await compito(fn, a, { risposte: [CLIC, TASTI, FINE], scelta: (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma') });
  assert.deepEqual(tocca(a, 950), [], `after a failed first read the person's window entered silently: cards=${JSON.stringify(g2.carte)} reads=${a.letture} stop=${g2.fine?.motivo}`);
});

test('REV2-03 (RS-02 across calls) a process of the person started BETWEEN two calls, hidden at the first read of call 2 (tray), is «born after the task start» and is proposed with «Continue there?» when it shows up', async () => {
  const TELEGRAM = w(520, 7100, 'Telegram.exe', 'Telegram (3)', 80, { bounds: { x: 0, y: 0, width: 2560, height: 1440 } });
  let nascitaTelegram = null; let mostra = false;
  // the PC source: Telegram's process is born between the calls, so after the start of the task (call 1)
  const nascitaDeiProcessi = async (pids) => new Map(pids.map((p) => [p, p === 7100 ? nascitaTelegram : Date.now() - 3_600_000]));
  const a = scena({ finestre: [DESKTOP, CHAT], lancia: chromeSopra,
    alInput: (nome, _x, s) => { if (mostra && nome === 'click' && !s.finestre.some((x) => x.window_id === 520)) s.finestre.push({ ...TELEGRAM, versione: 0, z_index: s.zMax() + 1 }); } });
  const fn = creaOspite(a, { nascitaDeiProcessi });
  await compito(fn, a, { risposte: [CLIC, FINE] });
  nascitaTelegram = Date.now() + 5; // the person starts Telegram now, it goes straight to the tray (no visible window)
  mostra = true; a.linea.length = 0; a.letture.length = 0;
  const g2 = await compito(fn, a, { risposte: [CLIC, TASTI, FINE], scelta: (q) => (/vuole usare questo computer/u.test(q.question) ? 'Consenti' : 'Ferma') });
  assert.deepEqual(g2.carte.filter((c) => CONTINUARE.test(c)), [], `a window of a process the person started between the calls is proposed: ${JSON.stringify(g2.carte)}`);
});
