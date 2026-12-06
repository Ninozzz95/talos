/**
 * Urgent computer use cure (row 241, judge v2818-v2819, 27/11/2026). Built from the owner's recorded session cb3997a0 (events
 * `talos.computer-use-*`, `Downloads/talos-sessione-cb3997a0-…md` lines 106-331): Chrome maximized on a 3840×2088 screen, the address bar
 * reading «c», five «Always allow» (step 0, then 4, 5, 6, 7), a `type` into the bar refused with «altro», every action «non-verificabile» in
 * «sottofondo», and the run closed with `verificato: null` while the chat model then wrote «Done».
 * Helper shapes copied from cua-driver (pin 0cdcec94): `list_windows` (`tools/list_windows.rs:114-125`), `get_window_state` elements
 * (`tools/get_window_state.rs:60-110`, `in_web_content`, `value`), `bring_to_front` structured result (`tools/bring_to_front.rs:157-195`,
 * `landed_on_target`), `background_unavailable` (`input/delivery.rs:72-94`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaOspiteComputerUse, NOME_COMPUTER_USE, fraseFinale } from '../src/computer-use/attrezzo.mjs';
import { EVENTI } from '../src/computer-use/ciclo.mjs';
import { creaRegistroLuoghi } from '../src/computer-use/luoghi-ricordati.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

function png(w, h, segno = 0) {
  const b = Buffer.alloc(25);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  b[24] = segno & 0xff; // a different «screen» gives different bytes (the capture hash changes), the header stays the same
  return b;
}
const CHROME = Object.freeze({ window_id: 900, pid: 31, app_name: 'chrome.exe', title: 'Nuova scheda - Google Chrome',
  bounds: { x: 0, y: 0, width: 3840, height: 2088 }, z_index: 9, is_on_screen: true, minimized: false });
const AZIONI = new Set(['click', 'type_text', 'press_key', 'hotkey', 'scroll']);

/**
 * The fake helper. `barra` is the address bar value; `primoPiano`: 'ok' (landed_on_target true), 'rifiuta' (foreground_unavailable),
 * 'muto' (ok without the structured field). `ridotta`: Chrome starts minimized. `sfondoNo`: type_text without delivery_mode answers
 * background_unavailable. `cambia`: an executed action changes the screen (the capture bytes). `latoCattura`: the long side the helper
 * returns (it honours `max_image_dimension`, never more than asked).
 */
function aiutanteChrome({ barra = 'c', primoPiano = 'ok', ridotta = false, sfondoNo = false, cambia = true, barraSegue = false, vai = null, effetto = null } = {}) {
  const stato = { barra, ridotta, schermo: 0 };
  const linea = []; // every helper call, in order, and the cards (pushed by the session)
  const finestra = () => ({ ...CHROME, minimized: stato.ridotta, is_on_screen: !stato.ridotta });
  const aiutante = {
    linea, stato,
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        const w = finestra();
        return { ok: true, dati: { windows: argomenti?.on_screen_only && !w.is_on_screen ? [] : [w] }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const lato = Math.min(3840, Number(argomenti?.max_image_dimension) || 3840);
        const alto = Math.round(lato * 2088 / 3840);
        const elements = [
          { element_index: 0, element_token: 's00000001:0', role: 'Edit', label: 'Barra degli indirizzi e di ricerca', depth: 1, value: stato.barra, enabled: true,
            frame: { x: 1500, y: 80, w: 800, h: 30 } },
          { element_index: 1, element_token: 's00000001:1', role: 'Document', label: 'Nuova scheda', depth: 1, in_web_content: true, frame: { x: 0, y: 130, w: 3840, h: 900 } },
          { element_index: 2, element_token: 's00000001:2', role: 'Button', label: 'Cerca con Google', depth: 2, in_web_content: true, actions: ['invoke'], frame: { x: 1800, y: 900, w: 200, h: 40 } },
        ];
        return { ok: true, dati: { window_id: CHROME.window_id, pid: CHROME.pid, window_title: CHROME.title, app_name: CHROME.app_name, window_bounds: CHROME.bounds,
          screenshot_width: lato, screenshot_height: alto, elements, tree_markdown: '- [0] Edit "Barra degli indirizzi e di ricerca"\n- [1] Document "Nuova scheda"\n  - [2] Button "Cerca con Google"\n' },
        immagine: { base64: png(lato, alto, stato.schermo).toString('base64'), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        if (primoPiano === 'rifiuta') return { ok: false, dati: { code: 'foreground_unavailable', landed_on_target: false }, immagine: null, errore: 'foreground activation failed' };
        stato.ridotta = false;
        return { ok: true, dati: primoPiano === 'muto' ? {} : { landed_on_target: true, target_hwnd: '0x384' }, immagine: null, errore: null };
      }
      if (nome === 'type_text' && sfondoNo && argomenti?.delivery_mode !== 'foreground') {
        return { ok: false, dati: { code: 'background_unavailable' }, immagine: null, errore: 'background_unavailable: Chromium drops posted input' };
      }
      if (nome === 'type_text' && barraSegue) stato.barra = String(argomenti.text);
      if (nome === 'press_key' && vai && argomenti?.key === 'enter') stato.barra = vai;
      if (AZIONI.has(nome) && cambia) stato.schermo += 1;
      return { ok: true, dati: AZIONI.has(nome) && effetto ? { effect: effetto } : {}, immagine: null, errore: null };
    },
  };
  return aiutante;
}

async function compito({ aiutante, risposte, testo = 'ok mi puoi fare vedere come usi il computer? tipo apri chrome e cerca un video su youtube su dei gattini?',
  scelta = 'Consenti sempre', registroLuoghi = null, livello = 'scrittura-progetto' }) {
  const carte = []; const eventi = []; const prompt = []; let n = 0;
  const sessione = { testoDellaPersona: testo, lingua: 'it',
    chiediModello: async ({ contenuto }) => { prompt.push(contenuto?.[0]?.text ?? ''); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); aiutante.linea.push({ carta: q[0].question });
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === scelta) ? scelta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, dati }); } };
  const esito = await creaOspiteComputerUse({ aiutante, registroLuoghi, ridimensiona: null, pidDiTalos: 1, pidDelGuscio: null })(NOME_COMPUTER_USE, { task: 'open Chrome and search kitten videos on YouTube' },
    { fase: 'esegui', toolCallId: 'cb3997a0', segnale: new AbortController().signal, livelloAccesso: livello, sessione });
  const esiti = eventi.filter((e) => e.nome === EVENTI.passo && e.dati?.fase === 'esito').map((e) => e.dati);
  const fine = eventi.find((e) => e.nome === EVENTI.fermato || e.nome === EVENTI.esito)?.dati ?? null;
  const fuori = carte.filter((c) => /fuori dai luoghi|outside the places/u.test(c));
  return { esito, carte, fuori, eventi, esiti, fine, prompt };
}
const ATTESA = { actions: [{ type: 'wait', seconds: 0 }] };
const FINE = { done: { success: true, note: 'the demo started' } };
const SU_YOUTUBE = 'apri chrome e cerca gattini su youtube.com';
const tempoDi = async () => mkdtemp(join(tmpdir(), 'cu-urgente-'));

// ---------- cure 1: a place is born only from the real domain of the page ----------
test('CU1-RED the session cb3997a0: the bar reads «c» at every step; «c» is never a place, no «outside the places» card at all', async () => {
  const cartella = await tempoDi();
  try {
    const registro = creaRegistroLuoghi({ file: join(cartella, 'luoghi.json') });
    const aiutante = aiutanteChrome({ barra: 'c' });
    const risposte = [ATTESA, { actions: [{ type: 'type', ref: 'e0', text: 'gattini youtube' }] }, { actions: [{ type: 'press', ref: 'e2' }] },
      ATTESA, ATTESA, ATTESA, ATTESA, FINE];
    const g = await compito({ aiutante, risposte, registroLuoghi: registro });
    assert.deepEqual(g.fuori, [], `cards: ${JSON.stringify(g.carte)}`);
    assert.ok(!g.carte.some((c) => c.includes('"c"')), JSON.stringify(g.carte));
    assert.ok(!g.prompt.some((p) => /, site c\b/u.test(p)), 'the model was told the site is «c»');
    // quarto giro (voce 1): «su youtube» nelle parole è youtube.com, un luogo del compito già nella carta; «c» mai
    assert.deepEqual((await registro.perIlCiclo()).domini, ['youtube.com']);
  } finally { await rimuoviCartellaDiProvaAttesa(cartella); }
});

test('CU1-RED a real site: ONE card with the canonical name, «Always allow» saves that same name, and the next steps and the next task ask nothing', async () => {
  const cartella = await tempoDi();
  try {
    const registro = creaRegistroLuoghi({ file: join(cartella, 'luoghi.json') });
    const aiutante = aiutanteChrome({ barra: 'https://www.youtube.com/results?search_query=gattini' });
    const premi = { actions: [{ type: 'press', ref: 'e2' }] };
    // quarto giro (voce 1): le parole non nominano il sito (un nome della mappa chiusa lo farebbe già luogo del compito)
    const g = await compito({ aiutante, risposte: [premi, premi, premi, FINE], registroLuoghi: registro, testo: 'apri chrome e cerca un video di gattini' });
    assert.equal(g.fuori.length, 1, JSON.stringify(g.carte));
    assert.match(g.fuori[0], /"youtube\.com"/u, g.fuori[0]);
    assert.deepEqual((await registro.perIlCiclo()).domini, ['youtube.com']);
    const g2 = await compito({ aiutante: aiutanteChrome({ barra: 'youtube.com/watch?v=1' }), risposte: [premi, FINE], registroLuoghi: registro });
    assert.deepEqual(g2.fuori, [], JSON.stringify(g2.carte));
  } finally { await rimuoviCartellaDiProvaAttesa(cartella); }
});

test('CU1-RED the «Always allow» memory keeps the same canonical name the card and the check use (www., case, trailing dot); «c» is never saved', async () => {
  const cartella = await tempoDi();
  try {
    const registro = creaRegistroLuoghi({ file: join(cartella, 'luoghi.json') });
    await registro.ricorda({ domini: ['WWW.YouTube.com.', 'c', 'posta.example'] });
    assert.deepEqual((await registro.perIlCiclo()).domini.sort(), ['posta.example', 'youtube.com']);
    assert.equal((await registro.togli({ tipo: 'dominio', nome: 'www.youtube.com' })).tolti, 1);
  } finally { await rimuoviCartellaDiProvaAttesa(cartella); }
});

test('CU1-RED the bar being edited by TALOS is not the site: no card for the half-typed address; the card comes after Enter, once', async () => {
  const aiutante = aiutanteChrome({ barra: 'google.com', barraSegue: true, vai: 'youtube.com/' });
  // the bar holds what TALOS typed (the fake keeps it) until Enter; a wait in between changes nothing
  const risposte = [{ actions: [{ type: 'type', ref: 'e0', text: 'youtube.com' }] }, ATTESA,
    { actions: [{ type: 'keys', ref: 'e0', keys: 'enter' }] }, { actions: [{ type: 'press', ref: 'e2' }] }, FINE];
  // quarto giro (voce 1): «su youtube» sarebbe già un luogo del compito; qui le parole non nominano il secondo sito
  const g = await compito({ aiutante, risposte, testo: 'apri chrome su google.com e poi vai su un sito di video' });
  assert.equal(g.fuori.length, 1, JSON.stringify(g.carte));
  const iCarta = aiutante.linea.findIndex((x) => x.carta && /youtube\.com/u.test(x.carta));
  const iInvio = aiutante.linea.findIndex((x) => x.nome === 'press_key' && x.argomenti?.key === 'enter');
  assert.ok(iInvio >= 0 && iCarta > iInvio, `card at ${iCarta}, Enter at ${iInvio}`);
});

// ---------- cure 2: the task window in front before every action, then a check ----------
test('CU2-RED every action is preceded by bring_to_front of the task window (pid + window_id), and the mode is «preso», never «sottofondo»', async () => {
  const aiutante = aiutanteChrome({ barra: 'youtube.com/' });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, { actions: [{ type: 'type', ref: 'e0', text: 'gattini' }] }, FINE], testo: SU_YOUTUBE });
  const chiamate = aiutante.linea.filter((x) => x.nome && x.nome !== 'list_windows' && x.nome !== 'get_window_state');
  const azioni = chiamate.map((x, i) => [x, i]).filter(([x]) => AZIONI.has(x.nome));
  assert.ok(azioni.length >= 2, JSON.stringify(chiamate.map((x) => x.nome)));
  for (const [, i] of azioni) {
    assert.equal(chiamate[i - 1]?.nome, 'bring_to_front', JSON.stringify(chiamate.map((x) => x.nome)));
    assert.deepEqual(chiamate[i - 1].argomenti, { pid: CHROME.pid, window_id: CHROME.window_id });
  }
  assert.ok(g.esiti.length >= 2 && g.esiti.every((e) => e.modo === 'preso'), JSON.stringify(g.esiti));
  assert.equal(g.fine?.modo, 'preso');
});

test('CU2-RED Windows keeps another window in front: no action goes, the model reads «ForegroundRestricted», never «altro»', async () => {
  const aiutante = aiutanteChrome({ barra: 'youtube.com/', primoPiano: 'rifiuta' });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE], testo: SU_YOUTUBE });
  assert.deepEqual(aiutante.linea.filter((x) => AZIONI.has(x.nome)), []);
  assert.equal(g.esiti[0]?.motivo, 'ForegroundRestricted', JSON.stringify(g.esiti));
  // judge v3175: the first refusal closes the task with its true reason; the model reads it in the result, no second screen turn
  assert.equal(g.prompt.length, 1, 'no second turn after the refusal');
  assert.deepEqual([g.fine?.motivo, g.fine?.causa], ['primo-piano-negato', 'ForegroundRestricted'], JSON.stringify(g.fine));
  assert.ok(g.esito.testo.includes('ForegroundRestricted'), g.esito.testo);
});

// second round (judge v2825, R4): «confermata» only from the helper's own readback; a pixel change or no change stays «non-verificabile»
// with a readable reason (a click into a field that only shows the caret is not a failure)
test('CU2-RED after the action TALOS reads again: helper-confirmed ⇒ «confermata»; screen changed or unchanged ⇒ «non-verificabile» with the reason', async () => {
  const ok = await compito({ aiutante: aiutanteChrome({ barra: 'youtube.com/', effetto: 'confirmed' }), risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE], testo: SU_YOUTUBE });
  assert.equal(ok.esiti[0]?.esito, 'confermata', JSON.stringify(ok.esiti));
  const si = await compito({ aiutante: aiutanteChrome({ barra: 'youtube.com/', cambia: true }), risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE], testo: SU_YOUTUBE });
  assert.deepEqual([si.esiti[0]?.esito, si.esiti[0]?.motivo], ['non-verificabile', 'schermo-cambiato'], JSON.stringify(si.esiti));
  const no = await compito({ aiutante: aiutanteChrome({ barra: 'youtube.com/', cambia: false }), risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE], testo: SU_YOUTUBE });
  assert.deepEqual([no.esiti[0]?.esito, no.esiti[0]?.motivo], ['non-verificabile', 'nessun-effetto'], JSON.stringify(no.esiti));
});

// second round (R6, owner «azioni sempre su finestre in primo piano»): the foreground delivery is the default, never a retry
test('CU2-RED the session step 2: the type goes once, in the foreground from the start, and lands', async () => {
  const aiutante = aiutanteChrome({ barra: 'youtube.com/', sfondoNo: true });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'type', ref: 'e2', text: 'gattini' }] }, FINE], testo: SU_YOUTUBE });
  const scritture = aiutante.linea.filter((x) => x.nome === 'type_text');
  assert.equal(scritture.length, 1, JSON.stringify(scritture));
  assert.equal(scritture[0].argomenti.delivery_mode, 'foreground');
  assert.notEqual(g.esiti[0]?.esito, 'rifiutata', JSON.stringify(g.esiti));
});

// ---------- cure 3: no window ⇒ a readable reason, and the window is brought in front for the retry ----------
// second round (R8): the person's minimized Chrome (not opened by this task) is never brought back and read; the model is told to open the app
test('CU3-RED the person\'s Chrome minimized: a type is not dropped in silence: «finestra-assente» with the hint to open the app; that Chrome stays minimized', async () => {
  const aiutante = aiutanteChrome({ barra: 'youtube.com/', ridotta: true });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'gattini' }] }, ATTESA, FINE], testo: SU_YOUTUBE });
  assert.ok(!g.esiti.some((e) => e.motivo === 'altro'), JSON.stringify(g.esiti));
  assert.ok(!aiutante.linea.some((x) => x.nome === 'bring_to_front'), 'the person\'s minimized Chrome was brought in front');
  assert.ok(g.prompt[1]?.includes('finestra-assente') && g.prompt[1]?.includes('"type":"open"'), g.prompt[1]);
  assert.ok(!g.prompt.some((p) => p.includes('Window: app "chrome"')), 'the person\'s Chrome was read');
  assert.deepEqual(aiutante.linea.filter((x) => x.nome === 'type_text'), []);
});

test('CU3-RED the person\'s Chrome minimized: a key with no element reaches the host and is refused with «finestra-assente», never «altro»', async () => {
  const aiutante = aiutanteChrome({ barra: 'youtube.com/', ridotta: true });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'keys', keys: 'ctrl+l' }] }, ATTESA, FINE], testo: SU_YOUTUBE });
  const tasti = g.esiti.find((e) => e.tipo === 'tasti');
  assert.equal(tasti?.motivo, 'finestra-assente', JSON.stringify(g.esiti));
  assert.deepEqual(aiutante.linea.filter((x) => AZIONI.has(x.nome) || x.nome === 'bring_to_front'), []);
});

// ---------- cure 4: a big window keeps more pixels and the click coordinates stay right ----------
test('CU4-RED a 3840×2088 window is captured with a long side above 1280 (Claude vision budget), and a click on the screenshot lands on the right screen pixel', async () => {
  const aiutante = aiutanteChrome({ barra: 'youtube.com/' });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'click', x: 700, y: 600 }] }, FINE], testo: SU_YOUTUBE });
  const gws = aiutante.linea.find((x) => x.nome === 'get_window_state');
  const lato = gws.argomenti.max_image_dimension;
  assert.ok(lato > 1280 && lato <= 1568, JSON.stringify(gws.argomenti));
  const passo = g.eventi.find((e) => e.nome === EVENTI.passo && e.dati?.fase === 'modello')?.dati;
  assert.equal(passo?.larghezza, lato, JSON.stringify(passo));
  assert.ok(passo.larghezza * passo.altezza <= 1_192_464, `${passo.larghezza}x${passo.altezza}`);
  const clic = aiutante.linea.find((x) => x.nome === 'click');
  assert.deepEqual({ x: clic.argomenti.x, y: clic.argomenti.y }, { x: 700, y: 600 }); // capture pixels: the helper maps them to the window
  const annuncio = g.eventi.find((e) => e.nome === EVENTI.annuncio)?.dati;
  const k = 3840 / lato;
  assert.deepEqual(annuncio?.punto, { x: Math.round(700 * k), y: Math.round(600 * k) }, JSON.stringify(annuncio)); // screen pixels
});

// ---------- cure 5: not verified ⇒ the result says it first, and «Done» is forbidden ----------
test('CU5-RED stopped by the person with nothing verified: the result opens with «Task NOT completed» and forbids saying it is done', () => {
  const t = fraseFinale({ esito: 'fermato', motivo: 'pulsante-ferma', passi: 8, verificato: null }, null);
  assert.match(t, /^Task NOT completed/u, t);
  assert.match(t, /not verified/iu, t);
  assert.match(t, /do not (?:say|tell)[^.]*done/iu, t);
});

test('CU5-RED «success» declared by the screen model but not verified: the result opens with «Task NOT verified», never a bare «succeeded»', () => {
  const t = fraseFinale({ esito: 'riuscito', motivo: 'completato', passi: 3, verificato: null }, 'the demo started');
  assert.match(t, /^Task NOT verified/u, t);
  assert.ok(!/^Computer use finished: succeeded/u.test(t), t);
  const ok = fraseFinale({ esito: 'riuscito', motivo: 'completato', passi: 3, verificato: true }, null);
  assert.match(ok, /succeeded/u, ok);
});
