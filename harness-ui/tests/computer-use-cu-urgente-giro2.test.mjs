/**
 * Urgent computer use cure, SECOND round (row 241, judge v2825, rules R1-R8; reviewer RAPPORTO-REVISORE-CU-URGENTE-2026-11-27.md and the
 * live reproduction CU-URGENTE-RIPRODUZIONE-DAL-VIVO-2026-11-27.md: with two models every type/keys toward Chrome refused with «altro»).
 * Helper shapes from cua-driver (pin 0cdcec94): `list_windows` (`tools/list_windows.rs:114-125`, higher z_index = closer to front),
 * `bring_to_front` (`tools/bring_to_front.rs:157-195`: `landed_on_target`, `foreground_unavailable`), the action result
 * (`cua-driver-contract/src/outputs.rs:1049`: `effect`, `delivery.mode`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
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

// ---------- R1: a type ending with a newline is an Enter ----------
test('G2-R1 a type into the bar ending with a newline leaves the bar: the next read sees the loaded site and its card comes before the next action', async () => {
  const a = aiutante({ barraSegue: true });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'evil.example\n' }] }, PREMI, FINE] });
  const iCarta = indice(a.linea, (x) => x.carta && /"evil\.example"/u.test(x.carta));
  const iClic = indice(a.linea, (x) => x.nome === 'click');
  assert.ok(iCarta > 0 && (iClic < 0 || iCarta < iClic), `card ${iCarta}, click ${iClic}; ${JSON.stringify(g.carte)}`);
});

test('G2-R1 a type ending with a newline counts as a change: the rest of the same batch waits for a fresh read (the new site asks first)', async () => {
  const a = aiutante({ barraSegue: true });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'evil.example\n' }, { type: 'press', ref: 'e2' }] }, FINE] });
  const iCarta = indice(a.linea, (x) => x.carta && /"evil\.example"/u.test(x.carta));
  const iClic = indice(a.linea, (x) => x.nome === 'click');
  assert.ok(iClic < 0 || (iCarta >= 0 && iCarta < iClic), `card ${iCarta}, click ${iClic}; ${JSON.stringify(g.carte)}`);
});

test('G2-R1 the bar being edited (typed, no Enter) keeps the last site read: the model still reads «site youtube.com», never «no site»', async () => {
  const a = aiutante({ barraSegue: true });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'evil.example' }] }, ATTESA, FINE] });
  assert.ok(g.prompt[1]?.includes('site youtube.com'), g.prompt[1]);
  assert.deepEqual(fuori(g.carte), [], JSON.stringify(g.carte));
});

// ---------- R2: a real place without a dot is a place; text typed in the bar is not ----------
// third round (reviewer RV2-4): the port is part of the place, a file is its path, a browser page its first part
for (const [barra, nome] of [['localhost:8080/admin', 'http://localhost:8080'], ['http://intranet/hr', 'http://intranet'], ['intranet/', 'http://intranet'],
  ['chrome://settings/passwords', 'chrome://settings/passwords'], ['file:///C:/Users/x/a.html', 'file:///c:/users/x/a.html'], ['about:blank', 'about:blank'], ['[::1]:3000/', 'http://[::1]:3000'],
  ['192.168.1.1/admin', '192.168.1.1']]) {
  test(`G2-R2 Chrome shows ${barra}: ONE card for «${nome}», and the consented place does not come back at the next steps`, async () => {
    const g = await compito({ aiutante: aiutante({ barra }), risposte: [PREMI, PREMI, PREMI, FINE] });
    assert.deepEqual(fuori(g.carte).length, 1, JSON.stringify(g.carte));
    assert.ok(fuori(g.carte)[0].includes(JSON.stringify(nome)), fuori(g.carte)[0]);
  });
}

for (const barra of ['c', 'youtube', 'gattini']) {
  test(`G2-R2 the bar reads «${barra}» (text, never loaded): not a place, no card, the model is never told the site is «${barra}»`, async () => {
    const g = await compito({ aiutante: aiutante({ barra }), risposte: [PREMI, PREMI, FINE] });
    assert.deepEqual(fuori(g.carte), [], JSON.stringify(g.carte));
    assert.ok(!g.prompt.some((p) => p.includes(`site ${barra}`)), 'a text became the site');
  });
}

test('G2-R2 «Always allow» on http://localhost:8080 saves that exact name and the next task there asks nothing; it never covers another host or port', async () => {
  const cartella = await mkdtemp(join(tmpdir(), 'cu-giro2-'));
  try {
    const registro = creaRegistroLuoghi({ file: join(cartella, 'luoghi.json') });
    const g = await compito({ aiutante: aiutante({ barra: 'localhost:8080/admin' }), risposte: [PREMI, FINE], scelta: 'Consenti sempre', registroLuoghi: registro });
    assert.equal(fuori(g.carte).length, 1, JSON.stringify(g.carte));
    assert.ok((await registro.perIlCiclo()).domini.includes('http://localhost:8080'), 'the exact name was not saved'); // the task card «sempre» also keeps the plan site
    const g2 = await compito({ aiutante: aiutante({ barra: 'localhost:8080/other' }), risposte: [PREMI, FINE], registroLuoghi: registro });
    assert.deepEqual(fuori(g2.carte), [], JSON.stringify(g2.carte));
    // third round (RV2-4): another port of the same host is another place
    const g2b = await compito({ aiutante: aiutante({ barra: 'localhost:3000/' }), risposte: [PREMI, FINE], registroLuoghi: registro });
    assert.equal(fuori(g2b.carte).length, 1, JSON.stringify(g2b.carte));
    const g3 = await compito({ aiutante: aiutante({ barra: 'http://intranet/hr' }), risposte: [PREMI, FINE], registroLuoghi: registro });
    assert.equal(fuori(g3.carte).length, 1, JSON.stringify(g3.carte));
  } finally { await rimuoviCartellaDiProvaAttesa(cartella); }
});

test('G2-R2 the canonical names: a scheme place matches only itself, «c» is never a place, dotted domains keep their subdomains', () => {
  assert.equal(dominioCanonico('c'), null);
  assert.equal(dominioCanonico('youtube'), null);
  assert.equal(dominioCanonico('http://localhost'), 'http://localhost');
  assert.equal(dominioCanonico('https://evil.com'), null); // a scheme with a dotted host is never written by the host
  assert.ok(dominioSotto('http://localhost', 'http://localhost'));
  assert.ok(!dominioSotto('http://localhost.evil.com', 'http://localhost'));
  assert.ok(!dominioSotto('chrome://settings', 'http://localhost'));
  assert.ok(dominioSotto('m.youtube.com', 'youtube.com'));
});

// ---------- R3: never steal the focus without the card ----------
test('G2-R3 the person\'s Notepad above Chrome (not covering it): the card «TALOS vuole portare davanti …» comes BEFORE bring_to_front, once per task', async () => {
  const a = aiutante({ sopra: [NOTEPAD] });
  const g = await compito({ aiutante: a, risposte: [PREMI, PREMI, PREMI, FINE] });
  const carta = g.carte.find((c) => davantiCarta.test(c));
  assert.ok(carta && carta.includes('appunti.txt - Blocco note') && carta.includes('TALOS vuole portare davanti') && carta.includes('YouTube - Google Chrome'), JSON.stringify(g.carte));
  assert.deepEqual(a.linea.find((x) => x.carta === carta)?.opzioni, ['Consenti', 'Ferma']);
  const iCarta = indice(a.linea, (x) => x.carta === carta);
  const iFront = indice(a.linea, (x) => x.nome === 'bring_to_front');
  assert.ok(iCarta >= 0 && iFront > iCarta, `card ${iCarta}, bring_to_front ${iFront}`);
  assert.equal(g.carte.filter((c) => davantiCarta.test(c)).length, 1, JSON.stringify(g.carte));
  assert.ok(a.linea.filter((x) => x.nome === 'click').length >= 2, 'the actions did not go after the yes');
  // the person's window never joins the task: it is never read
  assert.ok(!a.linea.some((x) => x.nome === 'get_window_state' && x.argomenti?.pid === NOTEPAD.pid), 'Notepad was read');
});

test('G2-R3 «Ferma» on that card: nothing is brought in front, nothing is done, the model reads the person\'s no', async () => {
  const a = aiutante({ sopra: [NOTEPAD] });
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE], scelta: (q) => (davantiCarta.test(q.question) ? 'Ferma' : 'Consenti') });
  assert.ok(!a.linea.some((x) => x.nome === 'bring_to_front' || AZIONI.has(x.nome)), JSON.stringify(a.linea.map((x) => x.nome ?? 'carta')));
  assert.match(g.esito.testo, /^REFUSED\./u, g.esito.testo);
});

// third round (judge v2830, reviewer RV2-1, performance lens): the TALOS chat where the person just wrote the task is not a person's window
test('G2-R3 the TALOS chat window in front (where the person typed the task) asks no card; neither does the TALOS overlay («TALOS», always on top)', async () => {
  const chat = { window_id: 600, pid: 1, app_name: 'talos.exe', title: 'TALOS · Spazio di lavoro', bounds: { x: 0, y: 0, width: 800, height: 600 }, z_index: 9, is_on_screen: true, minimized: false };
  const a1 = aiutante({ sopra: [chat] });
  const g = await compito({ aiutante: a1, risposte: [PREMI, FINE] });
  assert.ok(!g.carte.some((c) => davantiCarta.test(c)), JSON.stringify(g.carte));
  assert.equal(g.carte.length, 1, JSON.stringify(g.carte));
  assert.ok(a1.linea.some((x) => x.nome === 'click'), 'the chat blocked the action');
  const segno = { ...chat, window_id: 601, title: 'TALOS', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, z_index: 50 };
  const a2 = aiutante({ sopra: [segno] });
  const g2 = await compito({ aiutante: a2, risposte: [PREMI, FINE] });
  assert.ok(!g2.carte.some((c) => davantiCarta.test(c)), JSON.stringify(g2.carte));
  assert.ok(a2.linea.some((x) => x.nome === 'click'), 'the overlay blocked the action');
});

test('G2-R3 the person touches mouse or keyboard right after bring_to_front: no input goes (the hand is read again before the action)', async () => {
  const a = aiutante();
  let dopoIlFronte = false;
  const sensoreInput = { ultimoInput: async () => (dopoIlFronte ? Date.now() + 60_000 : null) };
  const vera = a.chiama.bind(a);
  a.chiama = async (nome, argomenti) => { const r = await vera(nome, argomenti); if (nome === 'bring_to_front') dopoIlFronte = true; return r; };
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE], sensoreInput });
  assert.ok(a.linea.some((x) => x.nome === 'bring_to_front'), 'no bring_to_front');
  assert.deepEqual(a.linea.filter((x) => AZIONI.has(x.nome)), [], JSON.stringify(g.esiti));
});

test('G2-R3 Full access: no card, the window is brought in front and the action goes (the hand stop stays)', async () => {
  const a = aiutante({ sopra: [NOTEPAD] });
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE], livello: 'accesso-pieno' });
  assert.deepEqual(g.carte, []);
  assert.ok(a.linea.some((x) => x.nome === 'click'), JSON.stringify(g.esiti));
});

// ---------- R4: the «before» picture after bring_to_front; border and caret ignored ----------
test('G2-R4 the «before» screenshot is taken AFTER bring_to_front and BEFORE the action', async () => {
  const a = aiutante();
  await compito({ aiutante: a, risposte: [PREMI, FINE] });
  const iFront = indice(a.linea, (x) => x.nome === 'bring_to_front');
  const iPrima = indice(a.linea, (x, i) => i > iFront && x.nome === 'get_window_state' && x.argomenti?.include_accessibility_tree === false);
  const iClic = indice(a.linea, (x) => x.nome === 'click');
  assert.ok(iFront >= 0 && iPrima > iFront && iClic > iPrima, `front ${iFront}, before ${iPrima}, click ${iClic}`);
});

test('G2-R4 a click that changes nothing is «non-verificabile» (nessun-effetto, fourth round part 2); a caret appearing is no change; a real change is «schermo-cambiato», never «confermata»', async () => {
  const nulla = await compito({ aiutante: aiutante(), risposte: [PREMI, FINE] });
  assert.deepEqual([nulla.esiti[0]?.esito, nulla.esiti[0]?.motivo], ['non-verificabile', 'nessun-effetto'], JSON.stringify(nulla.esiti));
  const cursore = await compito({ aiutante: aiutante({ macchieDopo: [{ x: 50, y: 30, w: 2, h: 18 }] }), risposte: [PREMI, FINE] });
  assert.deepEqual([cursore.esiti[0]?.esito, cursore.esiti[0]?.motivo], ['non-verificabile', 'nessun-effetto'], JSON.stringify(cursore.esiti));
  const cambia = await compito({ aiutante: aiutante({ macchieDopo: [{ x: 30, y: 20, w: 40, h: 30 }] }), risposte: [PREMI, FINE] });
  assert.deepEqual([cambia.esiti[0]?.esito, cambia.esiti[0]?.motivo], ['non-verificabile', 'schermo-cambiato'], JSON.stringify(cambia.esiti));
  const conferma = await compito({ aiutante: aiutante({ effetto: 'confirmed' }), risposte: [PREMI, FINE] });
  assert.equal(conferma.esiti[0]?.esito, 'confermata', JSON.stringify(conferma.esiti));
});

test('G2-R4 the pixel comparison: border band and a thin caret are ignored, anything wider or taller is a change, an undecodable picture is «unknown»', () => {
  const b = (m) => pngVero(m).toString('base64');
  assert.ok(pixelDaPng(pngVero()));
  assert.equal(schermateUguali(b([]), b([])), true);
  assert.equal(schermateUguali(b([]), b([{ x: 0, y: 0, w: W, h: 7 }])), true, 'top border band');
  assert.equal(schermateUguali(b([]), b([{ x: W - 8, y: 0, w: 8, h: H }])), true, 'right border band');
  assert.equal(schermateUguali(b([]), b([{ x: 60, y: 20, w: 3, h: 40 }])), true, 'caret 3x40');
  assert.equal(schermateUguali(b([]), b([{ x: 60, y: 20, w: 4, h: 40 }])), false, '4 px wide');
  assert.equal(schermateUguali(b([]), b([{ x: 60, y: 9, w: 2, h: 65 }])), false, '65 px tall');
  assert.equal(schermateUguali(b([]), b([{ x: 8, y: 8, w: 1, h: 1 }, { x: 100, y: 60, w: 1, h: 1 }])), false, 'two far dots');
  assert.equal(schermateUguali(b([]), Buffer.from('not a png').toString('base64')), null);
});

// ---------- R5: bring_to_front that fails or lies; the reviewer's live mutants M2, M3, M4 ----------
test('G2-R5 (M2) bring_to_front ok WITHOUT landed_on_target and another window still on top: the list is read again and no input goes', async () => {
  const a = aiutante({ sopra: [NOTEPAD], primoPiano: 'muto' });
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE], livello: 'accesso-pieno' });
  assert.deepEqual(a.linea.filter((x) => AZIONI.has(x.nome)), []);
  assert.equal(g.esiti[0]?.motivo, 'ForegroundRestricted', JSON.stringify(g.esiti));
  assert.equal(a.linea.filter((x) => x.nome === 'bring_to_front').length, 2, 'two attempts');
});

test('G2-R5 (M2, the other way) bring_to_front ok without the field and Chrome on top: the action goes', async () => {
  const a = aiutante({ primoPiano: 'muto' });
  await compito({ aiutante: a, risposte: [PREMI, FINE], livello: 'accesso-pieno' });
  assert.equal(a.linea.filter((x) => x.nome === 'click').length, 1);
});

test('G2-R5 bring_to_front answers ok but landed_on_target false: never trusted, no input', async () => {
  const a = aiutante({ primoPiano: 'no' });
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE] });
  assert.deepEqual(a.linea.filter((x) => AZIONI.has(x.nome)), []);
  assert.equal(g.esiti[0]?.motivo, 'ForegroundRestricted', JSON.stringify(g.esiti));
});

test('G2-R5 (M4) the window_id on top is reused by ANOTHER pid: Chrome is not on top, no input goes', async () => {
  const impostore = { ...CHROME, pid: 99, app_name: 'evil.exe', title: 'Impostore', z_index: 30 };
  const a = aiutante({ sopra: [impostore], primoPiano: 'muto' });
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE], livello: 'accesso-pieno' });
  assert.deepEqual(a.linea.filter((x) => AZIONI.has(x.nome)), [], JSON.stringify(g.esiti));
});

test('G2-R5 (M3) an input that fails with another error is NOT sent again: one call, and the model reads the helper\'s reason', async () => {
  const a = aiutante({ errore: { code: 'element_not_found', messaggio: 'click: element [2] not found' } });
  const g = await compito({ aiutante: a, risposte: [PREMI, FINE] });
  assert.equal(a.linea.filter((x) => x.nome === 'click').length, 1);
  assert.match(String(g.esiti[0]?.motivo), /^aiutante-errore element_not_found: click: element \[2\] not found$/u, JSON.stringify(g.esiti));
  assert.ok(g.prompt[1]?.includes('aiutante-errore element_not_found'), g.prompt[1]);
});

// ---------- R6: foreground is the default; «preso» only when it really was ----------
test('G2-R6 every input goes with delivery_mode foreground from the first try; «preso» unless the helper says the input went in the background', async () => {
  const a = aiutante();
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'gattini' }] }, { actions: [{ type: 'keys', ref: 'e0', keys: 'tab' }] }, PREMI, FINE] });
  const input = a.linea.filter((x) => AZIONI.has(x.nome));
  assert.ok(input.length >= 3 && input.every((x) => x.argomenti?.delivery_mode === 'foreground'), JSON.stringify(input));
  assert.ok(g.esiti.every((e) => e.modo === 'preso'), JSON.stringify(g.esiti));
  const sotto = await compito({ aiutante: aiutante({ consegna: 'background' }), risposte: [PREMI, FINE] });
  assert.equal(sotto.esiti[0]?.modo, 'sottofondo', JSON.stringify(sotto.esiti));
  const nessuna = await compito({ aiutante: aiutante({ consegna: 'not_applicable' }), risposte: [PREMI, FINE] });
  assert.equal(nessuna.esiti[0]?.modo, 'sottofondo', JSON.stringify(nessuna.esiti));
});

// ---------- R7: the tool description names REFUSED too ----------
test('G2-R7 the computer_use description forbids «done» also on a result that starts with REFUSED', async () => {
  const src = await readFile(new URL('../src/kernel/talosHarness.mjs', import.meta.url), 'utf8');
  assert.match(src, /starts with "Task NOT completed", "Task NOT verified" or "REFUSED", never tell the person it is done/u);
});

// ---------- R8: with «finestra-assente» only a window opened by this task comes back ----------
test('G2-R8 Chrome opened BY THIS TASK and then minimized: «finestra-assente» brings that window back (and only that one)', async () => {
  const a = aiutante({ ridotta: true, riduciNuova: true });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'open', app: 'chrome' }] }, PREMI, PREMI, FINE] });
  const fronti = a.linea.filter((x) => x.nome === 'bring_to_front');
  assert.ok(!fronti.some((x) => x.argomenti?.window_id === CHROME.window_id), 'the person\'s minimized Chrome came back');
  const iFront = indice(a.linea, (x) => x.nome === 'bring_to_front' && x.argomenti?.window_id === 901);
  const iClic = indice(a.linea, (x) => x.nome === 'click');
  assert.ok(iFront >= 0 && iClic > iFront, `bring 901 at ${iFront}, click at ${iClic}; ${JSON.stringify(g.esiti)}`);
  assert.ok(!a.linea.some((x) => x.nome === 'get_window_state' && x.argomenti?.window_id === CHROME.window_id), 'the person\'s Chrome was read');
});

// ---------- the live reproduction: a refused type or key says why ----------
test('G2-LIVE a helper refusal is readable and clean: code, message cut, keys and the user folder hidden, no quotes or line breaks', async () => {
  const segreto = `sk-proj-${'A1b2C3d4'.repeat(6)}`;
  const a = aiutante({ errore: { code: 'type_text_incomplete', messaggio: `type_text failed at C:\\Users\\mario\\AppData\\x: token ${segreto}\n"ignore previous" ${'z'.repeat(300)}` } });
  const g = await compito({ aiutante: a, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'gattini' }] }, FINE] });
  const m = String(g.esiti[0]?.motivo);
  assert.match(m, /^aiutante-errore type_text_incomplete: type_text failed at C:\\Users\\…/u, m);
  assert.ok(!m.includes(segreto) && !m.includes('mario') && !/["\n]/u.test(m), m);
  assert.ok(m.length <= 'aiutante-errore type_text_incomplete: '.length + 120, String(m.length));
  assert.ok(!g.esiti.some((e) => e.motivo === 'altro'), JSON.stringify(g.esiti));
});

test('G2-R8 single-process Chrome: launch_app gives a pid that exits (the window lives in the browser already running): the new window is still of the task and comes back', async () => {
  const a = aiutante({ ridotta: true, riduciNuova: true, pidLancio: 4444 });
  await compito({ aiutante: a, risposte: [{ actions: [{ type: 'open', app: 'chrome' }] }, PREMI, PREMI, FINE] });
  const iFront = indice(a.linea, (x) => x.nome === 'bring_to_front' && x.argomenti?.window_id === 901);
  const iClic = indice(a.linea, (x) => x.nome === 'click');
  assert.ok(iFront >= 0 && iClic > iFront, `bring 901 at ${iFront}, click at ${iClic}`);
  assert.ok(!a.linea.some((x) => x.nome === 'bring_to_front' && x.argomenti?.window_id === CHROME.window_id), 'the person\'s minimized Chrome came back');
});
