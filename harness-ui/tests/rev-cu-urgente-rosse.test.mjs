/**
 * Independent adversarial review of 2785058da (row 241). Red tests: each asserts the behaviour the cure promises; a failure is a finding.
 * Fake helper copied from computer-use-cu-urgente-cb3997a0.test.mjs (cua-driver shapes), with knobs added:
 * - `attivaCambia`: bring_to_front repaints the window (Chrome's inactive frame turns active), the action itself changes nothing;
 * - `notepad`: a window of the person in front of Chrome, small, over the centre only (1 of the 5 cover points);
 * - `vaiConACapo`: a type into the bar ending with a newline navigates (post_type_text sends a real Enter, keyboard.rs:296-327).
 * Microsoft, SetForegroundWindow remarks (read 27/11/2026): «An application cannot force a window to the foreground while the user is
 * working with another window»; cua-driver bring_to_front bypasses it (inject.rs:138-160, AttachThreadInput + VK_NONAME).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { EVENTI } from '../src/computer-use/ciclo.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

function png(w, h, segno = 0) {
  const b = Buffer.alloc(25);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  b[24] = segno & 0xff;
  return b;
}
const CHROME = Object.freeze({ window_id: 900, pid: 31, app_name: 'chrome.exe', title: 'Nuova scheda - Google Chrome',
  bounds: { x: 0, y: 0, width: 3840, height: 2088 }, z_index: 5, is_on_screen: true, minimized: false });
const NOTEPAD = Object.freeze({ window_id: 777, pid: 55, app_name: 'notepad.exe', title: 'appunti.txt - Blocco note',
  bounds: { x: 1700, y: 900, width: 500, height: 300 }, z_index: 9, is_on_screen: true, minimized: false });
const AZIONI = new Set(['click', 'type_text', 'press_key', 'hotkey', 'scroll']);

function aiutanteChrome({ barra = 'youtube.com/', cambia = true, attivaCambia = false, notepad = false, vaiConACapo = false, davanti = null } = {}) {
  const stato = { barra, schermo: 0, davanti: davanti ?? (notepad ? 'notepad' : 'chrome') };
  const linea = [];
  return {
    linea, stato,
    async apri() { return { ok: true }; }, compito() { return () => {}; },
    async chiama(nome, argomenti) {
      linea.push({ nome, argomenti });
      if (nome === 'list_windows') {
        const c = { ...CHROME, z_index: stato.davanti === 'chrome' ? 10 : 5 };
        return { ok: true, dati: { windows: notepad && stato.davanti !== 'chrome' ? [NOTEPAD, c] : (notepad ? [c, NOTEPAD] : [c]) }, immagine: null, errore: null };
      }
      if (nome === 'get_window_state') {
        const lato = Math.min(3840, Number(argomenti?.max_image_dimension) || 3840);
        const alto = Math.round(lato * 2088 / 3840);
        const elements = [
          { element_index: 0, element_token: 's00000001:0', role: 'Edit', label: 'Barra degli indirizzi e di ricerca', depth: 1, value: stato.barra, enabled: true,
            frame: { x: 1500, y: 80, w: 800, h: 30 } },
          { element_index: 1, element_token: 's00000001:1', role: 'Document', label: 'Pagina', depth: 1, in_web_content: true, frame: { x: 0, y: 130, w: 3840, h: 900 } },
          { element_index: 2, element_token: 's00000001:2', role: 'Button', label: 'Apri', depth: 2, in_web_content: true, actions: ['invoke'], frame: { x: 1800, y: 900, w: 200, h: 40 } },
        ];
        return { ok: true, dati: { window_id: CHROME.window_id, pid: CHROME.pid, window_title: CHROME.title, app_name: CHROME.app_name, window_bounds: CHROME.bounds,
          screenshot_width: lato, screenshot_height: alto, elements, tree_markdown: '- [0] Edit "Barra"\n- [1] Document "Pagina"\n  - [2] Button "Apri"\n' },
        immagine: { base64: png(lato, alto, stato.schermo).toString('base64'), mime: 'image/png' }, errore: null };
      }
      if (nome === 'bring_to_front') {
        if (attivaCambia && stato.davanti !== 'chrome') stato.schermo += 100; // inactive → active frame: other pixels
        stato.davanti = 'chrome';
        return { ok: true, dati: { landed_on_target: true, target_hwnd: '0x384' }, immagine: null, errore: null };
      }
      if (nome === 'type_text' && vaiConACapo && /\n$/u.test(String(argomenti?.text))) stato.barra = String(argomenti.text).trim();
      if (AZIONI.has(nome) && cambia) stato.schermo += 1;
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  };
}

async function compito({ aiutante, risposte, testo, scelta = 'Consenti una volta' }) {
  const carte = []; const eventi = []; const prompt = []; let n = 0;
  const sessione = { testoDellaPersona: testo, lingua: 'it',
    chiediModello: async ({ contenuto }) => { prompt.push(contenuto?.[0]?.text ?? ''); const x = risposte[Math.min(n, risposte.length - 1)]; n += 1; return { testo: JSON.stringify(x), usage: null }; },
    chiediDomanda: async (q) => {
      validaDomandeUtente(q);
      carte.push(q[0].question); aiutante.linea.push({ carta: q[0].question });
      return { status: 'answered', answers: { [q[0].id]: q[0].options.some((o) => o.label === scelta) ? scelta : q[0].options[0].label } };
    },
    emetti: (nome, dati) => { eventi.push({ nome, dati }); } };
  const esito = await creaOspiteComputerUse({ aiutante, ridimensiona: null, pidDiTalos: 1, pidDelGuscio: null })(NOME_COMPUTER_USE, { task: 'demo' },
    { fase: 'esegui', toolCallId: 'rev', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
  const esiti = eventi.filter((e) => e.nome === EVENTI.passo && e.dati?.fase === 'esito').map((e) => e.dati);
  return { esito, carte, eventi, esiti, prompt };
}
const FINE = { done: { success: true, note: 'done' } };
const SU_YOUTUBE = 'apri chrome e cerca gattini su youtube.com';
const posizione = (linea, f) => linea.findIndex(f);

test('REV-1 a press that changes NOTHING is not «confermata» just because bring_to_front repainted the inactive Chrome frame', async () => {
  const aiutante = aiutanteChrome({ cambia: false, attivaCambia: true, davanti: 'altro' }); // Chrome behind TALOS at the read
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE], testo: SU_YOUTUBE });
  assert.notEqual(g.esiti[0]?.esito, 'confermata', `the action did nothing, yet: ${JSON.stringify(g.esiti[0])}`);
});

test('REV-2 the person\'s window in front of Chrome (not covering it): no focus steal without the «no longer in front» card', async () => {
  const aiutante = aiutanteChrome({ notepad: true });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE], testo: SU_YOUTUBE });
  const iFront = posizione(aiutante.linea, (x) => x.nome === 'bring_to_front');
  const iCarta = posizione(aiutante.linea, (x) => x.carta && /non è più davanti|no longer in front/u.test(x.carta));
  assert.ok(iFront < 0 || (iCarta >= 0 && iCarta < iFront), `bring_to_front at ${iFront} over the person's Notepad, card at ${iCarta}; cards: ${JSON.stringify(g.carte)}`);
});

for (const pagina of ['chrome://settings/passwords', 'localhost:8080/admin', 'http://intranet/hr']) {
  test(`REV-3 the task is for youtube.com and Chrome shows ${pagina}: a place card comes before acting there`, async () => {
    const aiutante = aiutanteChrome({ barra: pagina });
    const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'press', ref: 'e2' }] }, FINE], testo: SU_YOUTUBE });
    const iAzione = posizione(aiutante.linea, (x) => AZIONI.has(x.nome));
    const carteDopoLaPrima = g.carte.slice(1);
    assert.ok(iAzione < 0 || carteDopoLaPrima.length > 0, `action at ${iAzione} with no place card; cards: ${JSON.stringify(g.carte)}`);
  });
}

test('REV-4 a type into the bar ending with a newline navigates: the next step sees the new site and asks before acting on it', async () => {
  const aiutante = aiutanteChrome({ barra: 'youtube.com/', vaiConACapo: true });
  const g = await compito({ aiutante, risposte: [{ actions: [{ type: 'type', ref: 'e0', text: 'evil.example\n' }] }, { actions: [{ type: 'press', ref: 'e2' }] }, FINE],
    testo: SU_YOUTUBE });
  const scritto = aiutante.linea.some((x) => x.nome === 'type_text');
  const iPremi = posizione(aiutante.linea, (x) => x.nome === 'click');
  const iCarta = posizione(aiutante.linea, (x) => x.carta && /evil\.example/u.test(x.carta));
  assert.ok(!scritto || iPremi < 0 || (iCarta >= 0 && iCarta < iPremi), `typed=${scritto}, click on evil.example at ${iPremi}, card at ${iCarta}; cards: ${JSON.stringify(g.carte)}; esiti ${JSON.stringify(g.esiti.map((e) => [e.tipo, e.esito, e.motivo]))}`);
});
