/**
 * Cure of the adversarial review of the urgent computer use cure on 0.2.6 (judge v3011, verdict YELLOW; C:/T/rev-cu-026-lavoro/REVISIONE.md).
 *  M-2  the browser's own Back/Forward/Reload exemption held for ANY app with web content on screen (a native app with WebView2 at its checkout
 *       step: no payment card, while 9a7ff564f asked with «conferma-in-cassa»). Now only a known browser process is exempt.
 *  B-3  is in computer-use-cu-urgente-giro4.test.mjs (G4-B3), with that file's browser scene.
 *  M3   a bare «Bearer xyz» in a provider error body is redacted (the only test used «Authorization: Bearer», which the header rule hides).
 *  M8   the door after a yes to «Continuare lì?» never adopts a window that was already there, on its own (not covered by `proponibileOra`).
 * Red on d1b1b5d4c, green after the cure. Fake helper and fake model: no test touches the real screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { valutaAzione, POLITICHE, luogoCoperto, dominioSotto, SOTTODOMINI_DELICATI } from '../src/computer-use/protezioni.mjs';
import { cambiaQualcosa, sitoDelicato } from '../src/computer-use/guardia.mjs';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';
import { testoDellErroreRipulito, dettaglioDellErroreDelModello } from '../src/kernel/consumo-di-servizio.mjs';

const NORMALE = POLITICHE.pcNormale;
const ctx = () => ({ richiesta: { pagare: false, inviare: false, cancellare: false }, sospetto: false, piano: { domini: [], app: [] } });
const premi = (schermata, bersaglio) => valutaAzione({ azione: { tipo: 'premi' }, bersaglio, schermata, politica: NORMALE, contesto: ctx() });
// a checkout step: the window says «Riepilogo ordine» and a total; the page content is a WebView (an element `nellaPagina`)
const cassa = (app) => ({ app, elementi: [{ ref: 'w', ruolo: 'finestra', nome: 'Riepilogo ordine' }, { ruolo: 'testo', nome: 'Totale da pagare 49,90 €', finestra: 'w' },
  { ref: 'doc', ruolo: 'campo', nome: 'Contenuto', nellaPagina: true, finestra: 'w' }] });
const nativo = (nome) => ({ ruolo: 'pulsante', nome, finestra: 'w' }); // outside the web content: no `nellaPagina`

// ---------------- M-2 ----------------
test('REV026-M2-01 «Avanti» at the checkout of a NATIVE app with web content (WebView2) is a payment again, as on 9a7ff564f', () => {
  for (const app of ['contososhop', 'winstore.app', 'bancamia', 'msedgewebview2']) {
    const r = premi(cassa(app), nativo('Avanti'));
    assert.deepEqual([r.protezione, r.motivo], ['pagamento', 'conferma-in-cassa'], app);
    assert.deepEqual([premi(cassa(app), nativo('Next')).protezione, premi(cassa(app), nativo('Forward')).protezione, premi(cassa(app), nativo('Ricarica')).protezione], ['pagamento', 'pagamento', 'pagamento'], app);
  }
});

test('REV026-M2-02 «Ricarica» (a phone top-up) as a native button of an app with web content is a payment, pressed or clicked in the dark', () => {
  const s = { app: 'operatoretel', elementi: [{ ref: 'doc', ruolo: 'campo', nome: 'Offerte', nellaPagina: true }, { ref: 'r', ruolo: 'pulsante', nome: 'Ricarica', rettangolo: { x: 10, y: 10, w: 80, h: 30 } }] };
  assert.equal(premi(s, s.elementi[1]).protezione, 'pagamento');
  const buio = valutaAzione({ azione: { tipo: 'clic', x: 900, y: 600 }, bersaglio: null, schermata: s, politica: NORMALE, contesto: ctx() });
  assert.deepEqual([buio.protezione, buio.motivo], ['pagamento', 'clic-senza-bersaglio']);
  // the same app WITHOUT the app name (an old reading): no exemption either
  assert.equal(premi({ elementi: s.elementi }, s.elementi[1]).protezione, 'pagamento');
});

test('REV026-M2-03 the good case stays: «Indietro», «Avanti», «Ricarica» of a REAL browser (outside the page) ask no card, also at a checkout', () => {
  for (const app of ['chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi']) {
    for (const nome of ['Indietro', 'Avanti', 'Ricarica', 'Back', 'Reload']) {
      const r = premi(cassa(app), nativo(nome));
      assert.equal(r.protezione, null, `${app} ${nome}: ${JSON.stringify(r)}`);
      assert.equal(r.decisione, 'procedi', `${app} ${nome}`);
    }
    // a «Ricarica» INSIDE the page of the real browser is still a top-up
    assert.equal(premi(cassa(app), { ...nativo('Ricarica'), nellaPagina: true }).protezione, 'pagamento', app);
    // a click in the dark next to the browser's own reload button is not a payment
    const s = { app, elementi: [{ ref: 'doc', ruolo: 'campo', nome: 'YouTube', nellaPagina: true }, { ref: 'r', ruolo: 'pulsante', nome: 'Ricarica' }] };
    assert.equal(valutaAzione({ azione: { tipo: 'clic', x: 900, y: 600 }, bersaglio: null, schermata: s, politica: NORMALE, contesto: ctx() }).protezione, null, app);
  }
});

test('REV026-M2-04 one list of known browsers: the host takes it from the protections, it does not keep its own', () => {
  const attrezzo = readFileSync(new URL('../src/computer-use/attrezzo.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(attrezzo, /new Set\(\[\s*'msedge'/u, 'a second list of browsers in attrezzo.mjs');
  assert.match(attrezzo, /BROWSER_CONOSCIUTI/u);
});

// ---------------- a small live scene (same shape as computer-use-cu-finestra-altrui-sicurezza) ----------------
const PNG = (v = 0) => { const b = Buffer.alloc(25); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b[24] = v % 256; return b.toString('base64'); };
const BORDI = { x: 0, y: 0, width: 1280, height: 720 };
const w = (window_id, pid, app_name, title, z_index, extra = {}) => ({ window_id, pid, app_name, title, bounds: BORDI, z_index, is_on_screen: true, minimized: false, ...extra });
const CHAT = w(600, 1, 'TALOS.exe', 'TALOS · Spazio di lavoro', 50, { bounds: { x: 0, y: 0, width: 300, height: 200 } });
const DESKTOP = w(10, 3000, 'explorer.exe', 'Program Manager', 0, { bounds: { x: 0, y: 0, width: 3840, height: 2160 } });
const PAGINA = (f) => [{ element_index: 0, element_token: `b${f.window_id}`, role: 'Edit', label: 'Barra degli indirizzi e di ricerca', value: f.barra ?? '', enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
  { element_index: 1, element_token: `d${f.window_id}`, role: 'Document', label: 'Pagina', in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 600 } }];

function scena({ finestre = [], lancia = null, alInput = null } = {}) {
  const s = { finestre: finestre.map((x) => ({ ...x, versione: 0 })), linea: [], letture: [], azioni: [], lanci: [] };
  s.zMax = () => Math.max(0, ...s.finestre.map((x) => x.z_index));
  const visibili = () => s.finestre.filter((x) => x.is_on_screen !== false && x.minimized !== true);
  const pulita = ({ versione, barra, ...x }) => ({ ...x });
  return Object.assign(s, {
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      s.linea.push({ nome, argomenti });
      if (nome === 'list_windows') return { ok: true, dati: { windows: (argomenti?.on_screen_only === false ? s.finestre : visibili()).map(pulita) }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const f = s.finestre.find((x) => x.window_id === argomenti.window_id && x.pid === argomenti.pid);
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: PNG(f?.versione ?? 0), mime: 'image/png' }, errore: null };
        s.letture.push(argomenti.window_id);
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
      if (typeof alInput === 'function') alInput(nome, argomenti, s, bersaglio);
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  });
}
const isChrome = (a) => /chrome/iu.test(String(a.path ?? a.name ?? ''));
const chromeNuova = (a) => (isChrome(a) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Google - Google Chrome', 45, { barra: String(a.additional_arguments?.at(-1) ?? '').replace(/^https:\/\//u, '').replace(/\/$/u, '') })] } : null);
const creaOspite = (a, extra = {}) => creaOspiteComputerUse({ aiutante: a, pidDiTalos: 1, pidDelGuscio: null, finestraNuova: true, attesaVerifica: [1, 1],
  attesaFinestraNuova: [1, 1, 1], percorsoProgramma: () => null, leggiFile: () => null, ...extra });
async function compito(fn, a, { testo, risposte, scelta = 'Consenti' }) {
  const carte = []; let n = 0;
  const sessione = { testoDellaPersona: testo, lingua: 'it', sessionId: 'sessione-rev026', giroId: 'rev026',
    chiediModello: async () => { const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question);
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: () => {} };
  const esito = await fn(NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: `rev026-${Math.random()}`, segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
  return { esito, carte };
}
const FINE = { done: { success: true, note: 'ok' } };
const tocca = (a, id) => a.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'debug_window_info' && x.argomenti?.window_id === id);

// ---------------- B-3 (the host test is G4-B3 in computer-use-cu-urgente-giro4.test.mjs) ----------------
test('REV026-B3-01 one rule: a big site does not cover its account or payment subdomains; the subdomain itself, or below it, does', () => {
  for (const [dominio, sito, atteso] of [
    ['accounts.google.com', 'google.com', false], ['pay.google.com', 'google.com', false], ['x.myaccount.google.com', 'google.com', false],
    ['accounts.google.com', 'accounts.google.com', true], ['eu.accounts.google.com', 'accounts.google.com', true], ['accounts.google.com', 'pay.google.com', false],
    ['www.google.com', 'google.com', true], ['news.google.com', 'google.com', true], ['accountsx.google.com', 'google.com', true],
    ['login.live.com', 'live.com', false], ['account.microsoft.com', 'microsoft.com', false], ['www.microsoft.com', 'microsoft.com', true],
    ['appleid.apple.com', 'apple.com', false], ['support.apple.com', 'apple.com', true], ['pay.amazon.it', 'amazon.it', false], ['www.amazon.it', 'amazon.it', true],
    ['checkout.paypal.com', 'paypal.com', false], ['www.paypal.com', 'paypal.com', true], ['accounts.google.com', 'example.org', false],
  ]) assert.equal(luogoCoperto(dominio, sito), atteso, `${dominio} under ${sito}`);
  assert.ok(Object.isFrozen(SOTTODOMINI_DELICATI) && Object.isFrozen(SOTTODOMINI_DELICATI['google.com']));
  // the guard of sensitive sites stays on the wide rule: a «google.com» entry still covers accounts.google.com
  assert.equal(dominioSotto('accounts.google.com', 'google.com'), true);
  assert.equal(sitoDelicato('accounts.google.com', ['google.com']), 'google.com');
});

test('REV026-B3-02 the guard «opening this changes something?» uses the same rule: accounts.google.com is outside a «Google» plan', () => {
  const apri = (indirizzo, domini) => cambiaQualcosa({ tipo: 'apri', indirizzo }, null, null, NORMALE, { domini });
  assert.equal(apri('https://accounts.google.com/signin', ['google.com']), true);
  assert.equal(apri('https://pay.google.com/', ['google.com']), true);
  assert.equal(apri('https://www.google.com/search?q=meteo', ['google.com']), false);
  assert.equal(apri('https://accounts.google.com/signin', ['accounts.google.com']), false);
});

// ---------------- M3 ----------------
test('REV026-M3 a bare «Bearer xyz» in the provider error body never reaches the spend line or the step trace', () => {
  for (const corpo of ['HTTP 401: {"error":"invalid token Bearer xyz"}', 'upstream said: bearer\tab12CD rejected', 'HTTP 403 Bearer x.y-z_9; retry']) {
    const t = testoDellErroreRipulito(corpo);
    assert.match(t, /Bearer \[redacted\]/u, t);
    for (const segreto of ['xyz', 'ab12CD', 'x.y-z_9']) assert.ok(!t.includes(segreto), `resta «${segreto}» in ${t}`);
    const d = dettaglioDellErroreDelModello(Object.assign(new Error(corpo), { stato: 401 }));
    assert.ok(!/Bearer (?!\[redacted\])/u.test(d.erroreTesto), d.erroreTesto);
  }
});

// ---------------- M8 ----------------
test('REV026-M8 the door alone: a yes to «Continuare lì?» never adopts a window of the task process that was already there at the first read', async () => {
  // the person's Chrome (pid 9001), open before the task; the task's Chrome window opens in the SAME process (Chrome hands the launch over)
  const BANCA = w(700, 9001, 'chrome.exe', 'Banca - Google Chrome', 40);
  const a = scena({ finestre: [DESKTOP, CHAT, BANCA], lancia: (x) => (isChrome(x) ? { pid: 9001, windows: [w(901, 9001, 'chrome.exe', 'Nuova scheda - Google Chrome', 45)] } : null) });
  let detto = null;
  const fn = creaOspite(a, { esegui: async ({ porte }) => {
    await porte.guarda();
    await porte.guarda();
    // a proposal that did not come from `proponibileOra` (another road): the door must refuse it on its own
    detto = porte.passaAllaFinestra({ motivo: 'coperta', app: 'chrome', titolo: BANCA.title, pid: 9001, window_id: 700 });
    await porte.guarda();
    return { esito: 'riuscito', passi: 0 };
  } });
  await compito(fn, a, { testo: 'apri Chrome e cerca gattini su YouTube', risposte: [FINE] });
  assert.ok(a.letture.includes(901), `the task Chrome is the task's (reads ${a.letture})`);
  assert.equal(detto, false, 'the door refuses a window that was already there');
  assert.deepEqual(tocca(a, 700), [], 'the person\'s window is never read');
});
