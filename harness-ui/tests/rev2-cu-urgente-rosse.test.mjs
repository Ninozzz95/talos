/**
 * Urgent computer use cure, SECOND round (row 241, judge v2825, rules R1-R8; reviewer RAPPORTO-REVISORE-CU-URGENTE-2026-11-27.md and the
 * live reproduction CU-URGENTE-RIPRODUZIONE-DAL-VIVO-2026-11-27.md: with two models every type/keys toward Chrome refused with «altro»).
 * Helper shapes from cua-driver (pin 0cdcec94): `list_windows` (`tools/list_windows.rs:114-125`, higher z_index = closer to front),
 * `bring_to_front` (`tools/bring_to_front.rs:157-195`: `landed_on_target`, `foreground_unavailable`), the action result
 * (`cua-driver-contract/src/outputs.rs:1049`: `effect`, `delivery.mode`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { EVENTI } from '../src/computer-use/ciclo.mjs';
import { creaRegistroLuoghi } from '../src/computer-use/luoghi-ricordati.mjs';
import { dominioCanonico, dominioSotto } from '../src/computer-use/protezioni.mjs';
import { schermateUguali, pixelDaPng } from '../src/computer-use/confronto-schermate.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

// ---------- a real PNG (8-bit RGB, filter 0) so the comparison decodes pixels ----------
const W = 120; const H = 100;
function pngVero(macchie = []) {
  const riga = W * 3;
  const grezzi = Buffer.alloc(H * (riga + 1), 0xff);
  for (let y = 0; y < H; y += 1) grezzi[y * (riga + 1)] = 0;
  for (const { x, y, w, h } of macchie) {
    for (let yy = y; yy < y + h; yy += 1) for (let xx = x; xx < x + w; xx += 1) grezzi.fill(0, yy * (riga + 1) + 1 + xx * 3, yy * (riga + 1) + 1 + xx * 3 + 3);
  }
  const pezzo = (nome, dati) => {
    const l = Buffer.alloc(4); l.writeUInt32BE(dati.length);
    return Buffer.concat([l, Buffer.from(nome, 'latin1'), dati, Buffer.alloc(4)]); // the CRC is not checked by the reader
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pezzo('IHDR', ihdr), pezzo('IDAT', deflateSync(grezzi)), pezzo('IEND', Buffer.alloc(0))]);
}

const CHROME = Object.freeze({ window_id: 900, pid: 31, app_name: 'chrome.exe', title: 'YouTube - Google Chrome',
  bounds: { x: 0, y: 0, width: 1200, height: 800 }, z_index: 5, is_on_screen: true, minimized: false });
const NOTEPAD = Object.freeze({ window_id: 777, pid: 55, app_name: 'notepad.exe', title: 'appunti.txt - Blocco note',
  bounds: { x: 500, y: 300, width: 300, height: 200 }, z_index: 9, is_on_screen: true, minimized: false });
const AZIONI = new Set(['click', 'type_text', 'press_key', 'hotkey', 'scroll']);

/**
 * The fake helper. `barra`: the address bar value; `sopra`: windows above Chrome (they stay above unless `bring_to_front` lands);
 * `primoPiano`: 'ok' | 'muto' (ok, no structured field, z-order unchanged) | 'no' (ok but landed_on_target false); `schermo`: the
 * pictures (by step) as real PNGs, `effetto`/`consegna`: the action result fields; `errore`: every input action fails with it.
 */
function aiutante({ barra = 'youtube.com/', sopra = [], primoPiano = 'ok', macchieDopo = null, effetto = null, consegna = undefined, errore = null,
  ridotta = false, barraSegue = false, riduciNuova = false, pidLancio = 31 } = {}) {
  const stato = { barra, davanti: sopra.length ? 'altro' : 'chrome', azioni: 0, ridotta, aperta: false };
  const linea = [];
  const chrome = () => ({ ...CHROME, z_index: stato.davanti === 'chrome' ? 20 : 5, minimized: stato.ridotta, is_on_screen: !stato.ridotta });
  const nuova = () => ({ ...CHROME, window_id: 901, title: 'Nuova scheda - Google Chrome', z_index: 30, minimized: stato.nuovaRidotta, is_on_screen: !stato.nuovaRidotta });
  return {
    linea, stato,
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        const tutte = [...sopra, chrome(), ...(stato.aperta ? [nuova()] : [])];
        return { ok: true, dati: { windows: argomenti?.on_screen_only ? tutte.filter((w) => w.is_on_screen !== false) : tutte }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const w = argomenti?.window_id === 901 ? nuova() : chrome();
        const img = pngVero(macchieDopo && stato.azioni > 0 ? macchieDopo : []).toString('base64');
        if (argomenti?.include_accessibility_tree === false) return { ok: true, dati: {}, immagine: { base64: img, mime: 'image/png' }, errore: null };
        const elements = [
          { element_index: 0, element_token: 't:0', role: 'Edit', label: 'Barra degli indirizzi e di ricerca', depth: 1, value: stato.barra, enabled: true, frame: { x: 400, y: 20, w: 400, h: 30 } },
          { element_index: 1, element_token: 't:1', role: 'Document', label: 'Pagina', depth: 1, in_web_content: true, frame: { x: 0, y: 60, w: 1200, h: 700 } },
          { element_index: 2, element_token: 't:2', role: 'Button', label: 'Apri', depth: 2, in_web_content: true, actions: ['invoke'], frame: { x: 500, y: 400, w: 100, h: 40 } },
        ];
        return { ok: true, dati: { window_id: w.window_id, pid: w.pid, window_title: w.title, app_name: w.app_name, window_bounds: w.bounds,
          screenshot_width: W, screenshot_height: H, elements, tree_markdown: '- [0] Edit "Barra"\n- [1] Document "Pagina"\n  - [2] Button "Apri"\n' },
        immagine: { base64: img, mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        if (primoPiano === 'no') return { ok: true, dati: { landed_on_target: false }, immagine: null, errore: null };
        if (argomenti?.window_id === CHROME.window_id && argomenti?.pid === CHROME.pid) { stato.ridotta = false; if (primoPiano === 'ok') stato.davanti = 'chrome'; }
        if (argomenti?.window_id === 901) stato.nuovaRidotta = false;
        return { ok: true, dati: primoPiano === 'muto' ? {} : { landed_on_target: true }, immagine: null, errore: null };
      }
      if (nome === 'launch_app') { stato.aperta = true; stato.nuovaRidotta = riduciNuova; return { ok: true, dati: { pid: pidLancio, windows: [{ window_id: 901 }] }, immagine: null, errore: null }; }
      if (AZIONI.has(nome) && errore) return { ok: false, dati: { code: errore.code }, immagine: null, errore: errore.messaggio };
      if (nome === 'type_text' && barraSegue) stato.barra = String(argomenti.text).trim();
      if (AZIONI.has(nome)) stato.azioni += 1;
      const dati = { ...(effetto ? { effect: effetto } : {}), ...(consegna !== undefined ? { delivery: { mode: consegna } } : {}) };
      return { ok: true, dati, immagine: null, errore: null };
    },
  };
}

async function compito({ aiutante: a, risposte, testo = 'apri chrome e cerca gattini su youtube.com', scelta = 'Consenti', livello = 'scrittura-progetto', registroLuoghi = null,
  sensoreInput = null }) {
  const carte = []; const eventi = []; const prompt = []; let n = 0;
  const sessione = { testoDellaPersona: testo, lingua: 'it',
    chiediModello: async ({ contenuto }) => { prompt.push(contenuto?.[0]?.text ?? ''); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); a.linea.push({ carta: q[0].question, opzioni: q[0].options.map((o) => o.label) });
      const voluta = typeof scelta === 'function' ? scelta(q[0]) : scelta;
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === voluta) ? voluta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, dati }); } };
  const esito = await creaOspiteComputerUse({ aiutante: a, registroLuoghi, ridimensiona: null, pidDiTalos: 1, pidDelGuscio: null, sensoreInput, attesaVerifica: [1, 1] })(
    NOME_COMPUTER_USE, { task: 'demo' }, { fase: 'esegui', toolCallId: 'giro2', segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const esiti = eventi.filter((e) => e.nome === EVENTI.passo && e.dati?.fase === 'esito').map((e) => e.dati);
  return { esito, carte, eventi, esiti, prompt };
}
const PREMI = { actions: [{ type: 'press', ref: 'e2' }] };
const FINE = { done: { success: true, note: 'done' } };
const ATTESA = { actions: [{ type: 'wait', seconds: 0 }] };
const indice = (linea, f) => linea.findIndex(f);
const davantiCarta = /non è più davanti/u;
const fuori = (carte) => carte.filter((c) => /fuori dai luoghi/u.test(c));


// ================= Second-round adversarial reviewer (28/11/2026): red tests =================
const CHAT = Object.freeze({ window_id: 600, pid: 1, app_name: 'talos.exe', title: 'TALOS · Spazio di lavoro',
  bounds: { x: 0, y: 0, width: 800, height: 600 }, z_index: 9, is_on_screen: true, minimized: false });

test('RV2-1 rule 17: the person just typed the task in the TALOS chat (it is in front of Chrome on youtube.com): a normal task costs at most 1 card', async () => {
  const a = aiutante({ sopra: [CHAT] });
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE], testo: 'cerca gattini su youtube.com' });
  assert.ok(g.carte.length <= 1, `${g.carte.length} cards: ${JSON.stringify(g.carte)}`);
});

test('RV2-2 R3: a window of the person comes in front AFTER the read (no hand sensor): no bring_to_front without the card', async () => {
  const sopra = [];
  const a = aiutante({ sopra });
  const vera = a.chiama.bind(a);
  let letto = false;
  a.chiama = async (nome, argomenti) => {
    const r = await vera(nome, argomenti);
    if (nome === 'get_window_state' && argomenti?.include_accessibility_tree !== false && !letto) { letto = true; sopra.push(NOTEPAD); a.stato.davanti = 'altro'; }
    return r;
  };
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE] });
  const iFront = indice(a.linea, (x) => x.nome === 'bring_to_front');
  const iCarta = indice(a.linea, (x) => x.carta && davantiCarta.test(x.carta));
  assert.ok(iFront < 0 || (iCarta >= 0 && iCarta < iFront), `bring_to_front at ${iFront}, card at ${iCarta}; cards ${JSON.stringify(g.carte)}`);
});

test('RV2-3 R6/R8: the window this task opened is minimized while the person works in Notepad: bringing it back asks the card first', async () => {
  const a = aiutante({ ridotta: true, riduciNuova: true, sopra: [NOTEPAD] });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'open', app: 'chrome' }] }, PREMI, PREMI, FINE] });
  const iFront = indice(a.linea, (x) => x.nome === 'bring_to_front');
  const iCarta = indice(a.linea, (x) => x.carta && davantiCarta.test(x.carta));
  assert.ok(iFront < 0 || (iCarta >= 0 && iCarta < iFront), `bring_to_front at ${iFront}, card at ${iCarta}; cards ${JSON.stringify(g.carte)}`);
});

// R2: one place card per distinct origin; a yes for one never covers another one
async function dueLuoghi(primo, secondo) {
  const a = aiutante({ barra: primo });
  const vera = a.chiama.bind(a);
  a.chiama = async (nome, argomenti) => { const r = await vera(nome, argomenti); if (nome === 'click') a.stato.barra = secondo; return r; };
  const g = await compito({ aiutante: a, risposte: [PREMI, PREMI, PREMI, FINE] });
  return fuori(g.carte);
}
for (const [primo, secondo] of [
  ['localhost:3000/', 'localhost:8080/admin'],
  ['file:///C:/lavoro/report.html', 'file:///C:/Users/mario/AppData/Local/Google/Chrome/User%20Data/Default/Login%20Data'],
  ['chrome://settings/appearance', 'chrome://settings/passwords'],
  ['192.168.1.1:8080/', '192.168.1.1:9090/admin'],
]) {
  test(`RV2-4 R2: allowed ${primo}, then Chrome shows ${secondo}: a second place card`, async () => {
    const carte = await dueLuoghi(primo, secondo);
    assert.ok(carte.length >= 2, JSON.stringify(carte));
  });
}

test('RV2-5 helper message: a Windows user folder with a space in the name never reaches the model', async () => {
  const a = aiutante({ errore: { code: 'type_text_incomplete', messaggio: 'type_text failed at C:\\Users\\Mario Rossi\\AppData\\Local\\x.dll' } });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'gattini' }] }, FINE] });
  const m = String(g.esiti[0]?.motivo);
  assert.ok(!m.includes('Rossi'), m);
});

test('RV2-6 R1: an Enter in the bar (type ending with a newline) whose page shows no address: the old site is not kept as if nothing changed', async () => {
  const a = aiutante({ barraSegue: true });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'gattini\n' }] }, PREMI, FINE] });
  assert.ok(!String(g.prompt[1]).includes('site youtube.com'), g.prompt[1]);
});
