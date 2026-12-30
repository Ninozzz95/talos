// Canale di un «premi» o «scegli» (trasparenza delle prove): l'esito del passo dice se l'azione è passata dal pattern UIA
// in sottofondo («uia») o dal clic sul punto vero dello schermo («punto»). Valore dell'attrezzo ed evento talos.computer-use-passo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from './freno-finto-029.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';
import { conPrimoPiano } from './aiutante-primo-piano-finto.mjs';

/** I primi 24 byte di un PNG: firma, IHDR, larghezza e altezza. Bastano per leggerne le dimensioni. */
function png(larghezza, altezza) {
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(larghezza, 16); b.writeUInt32BE(altezza, 20);
  return b;
}
const dimensioniDaDataUrl = (url) => {
  const b = Buffer.from(String(url).split(',')[1], 'base64');
  return { larghezza: b.readUInt32BE(16), altezza: b.readUInt32BE(20) };
};

const FINESTRA = { window_id: 101, pid: 4242, app_name: 'Notepad.exe', title: 'Senza titolo - Blocco note', bounds: { x: 0, y: 0, width: 1280, height: 720 }, z_index: 5, is_on_screen: true, minimized: false };
const BROWSER = { window_id: 202, pid: 5151, app_name: 'msedge.exe', title: 'Carrello - Amazon', bounds: { x: 0, y: 0, width: 1280, height: 720 }, z_index: 5, is_on_screen: true, minimized: false };
const statoNotepad = (extra = []) => ({
  window_title: FINESTRA.title, app_name: FINESTRA.app_name, window_bounds: FINESTRA.bounds, screenshot_width: 1280, screenshot_height: 720,
  elements: [{ element_index: 1, element_token: 't1', role: 'Document', label: 'Editor di testo', frame: { x: 10, y: 60, w: 1200, h: 600 } }, ...extra],
});

/** Aiutante finto: list_windows dà le finestre, get_window_state gli stati in fila (l'ultimo resta), le azioni si registrano. */
function aiutanteFinto({ finestre = [FINESTRA], stati = [statoNotepad()], immagine = png(1280, 720), apri = { ok: true } } = {}) {
  const azioni = []; const chiamate = []; let k = 0; let compiti = 0; let aperture = 0;
  return {
    azioni, chiamate, aperture: () => aperture, compitiAperti: () => compiti,
    async apri() { aperture += 1; return apri; },
    compito() { compiti += 1; return () => { compiti -= 1; }; },
    async chiama(nome, argomenti) {
      chiamate.push({ nome, argomenti });
      if (nome === 'list_windows') return { ok: true, dati: { windows: finestre }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        const s = stati[Math.min(k, stati.length - 1)]; k += 1;
        return { ok: true, dati: s, immagine: immagine ? { base64: immagine.toString('base64'), mime: 'image/png' } : null, errore: null };
      }
      azioni.push({ nome, argomenti });
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  };
}

/** Modello finto: risponde in fila con il JSON del vocabolario; registra ogni richiesta (le parti del contenuto). */
function modelloFinto(risposte) {
  const richieste = []; let n = 0;
  const fn = async ({ contenuto }) => {
    richieste.push(contenuto);
    const r = risposte[Math.min(n, risposte.length - 1)]; n += 1;
    return { testo: JSON.stringify(r), usage: { prompt_tokens: 2000, completion_tokens: 40 } };
  };
  return { fn, richieste };
}

function sessione({ testoDellaPersona, risposte, domande = [], eventi = [], rispostaCarta = 'Allow' } = {}) {
  const m = modelloFinto(risposte);
  return {
    modello: m, domande, eventi,
    valore: {
      testoDellaPersona,
      chiediModello: m.fn,
      chiediDomanda: async (questions) => {
        // il canale vero valida la forma (registro: `richiediDomandaUtente`): una carta storta non arriva mai alla persona
        validaDomandeUtente(questions);
        domande.push(questions);
        return { status: 'answered', answers: Object.fromEntries(questions.map((q) => [q.id, rispostaCarta])) };
      },
      emetti: (nome, dati) => eventi.push({ nome, dati }),
    },
  };
}
const esegui = (ospite, s, opzioni = {}) => ospite(NOME_COMPUTER_USE, { task: opzioni.task ?? 'type hello in Notepad' },
  { fase: 'esegui', toolCallId: 'call-1', segnale: opzioni.segnale ?? new AbortController().signal, livelloAccesso: opzioni.livello ?? 'scrittura-progetto', sessione: s.valore });


const PULSANTE = { element_index: 2, element_token: 't2', role: 'Button', label: 'Salva', frame: { x: 20, y: 600, w: 120, h: 30 } };
const esitiDi = (s, tipo) => s.eventi.filter((e) => e.nome === 'talos.computer-use-passo' && e.dati.fase === 'esito' && e.dati.tipo === tipo);
/** Il clic in sottofondo (pattern UIA) riesce o fallisce: se fallisce l'attrezzo ripiega sul clic in primo piano. */
function conSottofondo(aiutante, riesce) {
  const chiama = aiutante.chiama;
  aiutante.chiama = async (nome, argomenti) => (nome === 'click' && argomenti?.delivery_mode === 'background' && !riesce
    ? (aiutante.azioni.push({ nome, argomenti }), { ok: false, dati: null, immagine: null, errore: 'pattern-assente' }) : chiama(nome, argomenti));
  return aiutante;
}
async function premi(riesce, azione = { type: 'press', ref: 'e2' }) {
  const aiutante = conSottofondo(aiutanteFinto({ stati: [statoNotepad([PULSANTE])] }), riesce);
  const s = sessione({ testoDellaPersona: 'Premi Salva nel Blocco note', risposte: [{ actions: [azione] }, { done: { success: true } }] });
  await esegui(creaOspiteComputerUse({ aiutante: conPrimoPiano(aiutante) }), s, { livello: 'accesso-pieno', task: 'press Save in Notepad' });
  return { s, aiutante };
}

test('CANALE-UIA: il pattern UIA riuscito in sottofondo dà canale «uia» nell\'esito del passo', async () => {
  const { s, aiutante } = await premi(true);
  assert.deepEqual(aiutante.azioni.filter((a) => a.nome === 'click').map((a) => a.argomenti.delivery_mode), ['background'], JSON.stringify(aiutante.azioni));
  const esiti = esitiDi(s, 'premi');
  assert.equal(esiti.length, 1, JSON.stringify(s.eventi.map((e) => e.dati)));
  assert.equal(esiti[0].dati.canale, 'uia');
});

test('CANALE-UIA: il pattern UIA fallito ripiega sul clic vero e dà canale «punto»', async () => {
  const { s, aiutante } = await premi(false);
  assert.deepEqual(aiutante.azioni.filter((a) => a.nome === 'click').map((a) => a.argomenti.delivery_mode), ['background', 'foreground'], JSON.stringify(aiutante.azioni));
  const esiti = esitiDi(s, 'premi');
  assert.equal(esiti.length, 1, JSON.stringify(s.eventi.map((e) => e.dati)));
  assert.equal(esiti[0].dati.canale, 'punto');
});

test('CANALE-UIA: un clic sul punto vero dello schermo dà canale «punto»', async () => {
  const { s } = await premi(true, { type: 'click', x: 60, y: 610 });
  const esiti = esitiDi(s, 'clic');
  assert.equal(esiti.length, 1, JSON.stringify(s.eventi.map((e) => e.dati)));
  assert.equal(esiti[0].dati.canale, 'punto');
});
