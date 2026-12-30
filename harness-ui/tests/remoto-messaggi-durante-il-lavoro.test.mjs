/*
 * Riga 316 (owner 24/12/2026): «Messaggi mentre TALOS lavora» ha la stessa scelta sul telefono. Come i blocchi vivi (UI-151): si legge con una
 * sola operazione del ponte, `message-during-run.settings` (GET), e si scrive solo con `app-settings.apply`, voce `chat.messageDuringRun`.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createHttpApp } from '../src/http-app.mjs';
import { creaImpostazioneMessaggiDuranteIlLavoro } from '../src/impostazione-messaggi-durante-il-lavoro.mjs';
import { voceDelCatalogo } from '../src/impostazioni/catalogo-impostazioni.mjs';
import { creaFontiDelServer } from '../src/impostazioni/fonti-impostazioni.mjs';
import { creaServizioImpostazioni } from '../src/impostazioni/servizio-impostazioni.mjs';
import { iscriviConRigiocata } from '../src/iscrizione-sessione.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { creaOperazioni, OPERAZIONI_HTTP } from '../src/remoto/operazioni.mjs';
import { creaCodaDelRegistro } from '../src/session-registry-coda.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const CHIAVE = 'chat.messageDuringRun';
const contesto = { dispositivo: { id: 'dispositivo-A1', nome: 'OnePlus Pad 3' }, iscrizioni: new Map(), iscrivi: () => async () => {} };
const sessionRegistry = { elenca: () => [], esiste: () => false, async cartellaPerChatFile() { return { code: 'NOT_FOUND' }; } };

function ponte(dipendenze) {
  const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry, ...dipendenze });
  const chiama = creaChiamataInterna({ httpApp, porta: 4999 });
  return { chiama, operazioni: creaOperazioni({ chiama, sessionRegistry, iscriviConRigiocata }) };
}
/** Un PC come quello vero: un archivio solo, visto dalla rotta e dal servizio delle impostazioni. */
function pc(t) {
  const dir = mkdtempSync(join(tmpdir(), 'n1-messaggi-'));
  t.after(() => rimuoviCartellaDiProva(dir));
  const file = join(dir, 'messaggi.json');
  const impostazioneMessaggi = creaImpostazioneMessaggiDuranteIlLavoro({ file, avvisa: () => {} });
  const servizio = creaServizioImpostazioni({ fonti: creaFontiDelServer({ impostazioneMessaggi }) });
  const { chiama, operazioni } = ponte({ impostazioneMessaggi, impostazioniApp: servizio });
  const leggi = () => operazioni.esegui('message-during-run.settings', {}, contesto);
  const applica = (value) => operazioni.esegui('app-settings.apply', { corpo: { changes: [{ key: CHIAVE, value }] } }, contesto);
  return { file, impostazioneMessaggi, servizio, chiama, operazioni, leggi, applica };
}

test('N1-I1 — la voce del catalogo: sezione chat, due valori pubblici, nessun gruppo, le parole della pagina', () => {
  const v = voceDelCatalogo(CHIAVE);
  assert.ok(v, 'manca la voce');
  assert.deepEqual([v.sezione, v.ambito, v.dove, v.tipo, v.valori, v.gruppo ?? null], ['chat', 'app', 'server', 'scelta', ['stepEnd', 'workEnd'], null]);
  assert.deepEqual([v.testo.chiave, v.testo.en, v.testo.it], ['impostazioni.messageDuringRun.title', 'Messages while TALOS is working', 'Messaggi mentre TALOS lavora']);
});

test('N1-I2 — una sola operazione, di lettura, sulla rotta; nessuna scrittura diretta dal ponte', () => {
  const o = OPERAZIONI_HTTP['message-during-run.settings'];
  assert.ok(o, 'manca message-during-run.settings');
  assert.deepEqual([o.metodo, o.percorso({}), o.corpo], ['GET', '/api/v1/message-during-run-settings', undefined]);
  const percorsoDi = (v) => { try { return v.percorso({ sessionId: 's1' }).split('?')[0]; } catch { return null; } };
  assert.deepEqual(Object.entries(OPERAZIONI_HTTP).filter(([, v]) => percorsoDi(v) === '/api/v1/message-during-run-settings').map(([n]) => n), ['message-during-run.settings']);
});

test('N1-I3 — il telefono legge, cambia e rilegge; il PC vede la stessa scelta, con la ricevuta del dispositivo', async (t) => {
  const p = pc(t);
  assert.deepEqual(await p.leggi(), { messageDuringRun: 'subito' });
  for (const [value, interno] of [['workEnd', 'fine'], ['stepEnd', 'subito'], ['workEnd', 'fine']]) {
    const esito = await p.applica(value);
    assert.deepEqual(esito.cambi.map((c) => [c.chiave, c.dopo]), [[CHIAVE, value]], JSON.stringify(esito));
    assert.deepEqual(await p.leggi(), { messageDuringRun: interno });
    assert.equal(p.impostazioneMessaggi.valore(), interno);
  }
  assert.match(readFileSync(p.file, 'utf8'), /"fine"/u);
  assert.match(JSON.stringify(await p.servizio.ricevute()), /dispositivo-A1/u);
});

test('N1-I4 — un valore sconosciuto si rifiuta e non scrive, anche quello interno del PC', async (t) => {
  const p = pc(t);
  for (const value of ['fine', 'subito', 'domani', '', true, null, 1]) {
    await assert.rejects(p.applica(value), (e) => { assert.ok(e.stato >= 400 && e.stato < 500, `${JSON.stringify(value)}: ${e.stato}`); return true; });
  }
  assert.deepEqual(await p.leggi(), { messageDuringRun: 'subito' });
  assert.deepEqual(await p.servizio.ricevute(), []);
});

test('N1-I5 — la rotta diretta resta chiusa a un dispositivo: POST 403, niente scritto; la lettura passa', async (t) => {
  const p = pc(t);
  const percorso = '/api/v1/message-during-run-settings';
  const daRemoto = { origineRemota: 'dispositivo-A1' };
  await assert.rejects(p.chiama({ metodo: 'POST', percorso, corpo: { messageDuringRun: 'fine' }, ...daRemoto }), (e) => { assert.deepEqual([e.code, e.stato], ['REMOTE_ORIGIN_FORBIDDEN', 403]); return true; });
  assert.equal(p.impostazioneMessaggi.valore(), 'subito');
  assert.deepEqual(await p.leggi(), { messageDuringRun: 'subito' });
});

test('N1-I6 — un ospite senza archivio: lettura rifiutata col 503 dichiarato, scrittura rifiutata; mai un valore inventato', async () => {
  const nudo = ponte({}).operazioni;
  await assert.rejects(nudo.esegui('message-during-run.settings', {}, contesto), (e) => { assert.deepEqual([e.code, e.stato], ['CHAT_SETTINGS_UNAVAILABLE', 503]); assert.ok(e.message); return true; });
  const wsl = { valori: { usaUtenteNormale: true }, leggi() { return { ...this.valori }; }, imposta(x) { Object.assign(this.valori, x); } };
  const servizio = creaServizioImpostazioni({ fonti: creaFontiDelServer({ preferenzeWslStore: wsl }) });
  assert.equal(servizio.voci().some((v) => v.chiave === CHIAVE), false, 'senza archivio la voce non si offre');
  const { operazioni } = ponte({ impostazioniApp: servizio });
  await assert.rejects(operazioni.esegui('app-settings.apply', { corpo: { changes: [{ key: CHIAVE, value: 'workEnd' }] } }, contesto), (e) => { assert.ok(e.stato >= 400 && e.stato < 500, String(e.stato)); return true; });
  assert.deepEqual(await servizio.ricevute(), []);
});

test('N1-I7 — il modello la cambia dietro la stessa carta di `chat.liveBlocks`; la carta da sola non scrive', async (t) => {
  const p = pc(t);
  const fn = p.servizio.perLaSessione({ sessionId: null });
  const elenco = (await fn('app_settings', { action: 'list', section: 'chat' }, { fase: 'esegui' })).testo;
  assert.match(elenco, /chat\.messageDuringRun/u);
  const arg = { action: 'set', expected_revision: Number(/Revision (\d+)/u.exec(elenco)?.[1]), changes: [{ key: CHIAVE, value: 'workEnd' }] };
  const anteprima = await fn('app_settings', arg, { fase: 'anteprima', toolCallId: 'c1' });
  assert.equal(anteprima.carta, true);
  assert.equal(p.impostazioneMessaggi.valore(), 'subito');
  const blocchi = { valori: { blocchiVivi: true }, async leggi() { return { ...this.valori }; }, async scrivi(x) { Object.assign(this.valori, x); return this.valori; } };
  const altro = creaServizioImpostazioni({ fonti: creaFontiDelServer({ impostazioniChat: blocchi }) }).perLaSessione({ sessionId: null });
  const rev = Number(/Revision (\d+)/u.exec((await altro('app_settings', { action: 'list', section: 'chat' }, { fase: 'esegui' })).testo)?.[1]);
  const modello = await altro('app_settings', { action: 'set', expected_revision: rev, changes: [{ key: 'chat.liveBlocks', value: false }] }, { fase: 'anteprima', toolCallId: 'c1' });
  assert.deepEqual([anteprima.carta, anteprima.azione?.gruppo ?? null], [modello.carta, modello.azione?.gruppo ?? null], 'come i blocchi vivi');
  assert.equal((await fn('app_settings', arg, { fase: 'esegui', toolCallId: 'c1' })).ok, true);
  assert.equal(p.impostazioneMessaggi.valore(), 'fine');
});

test('N1-I8 — il cambio dal telefono vale subito per un messaggio che sta già aspettando', async (t) => {
  const p = pc(t);
  const voce = { sessionId: 's', codaMessaggi: [], codaInPausa: false, conclusa: false };
  const coda = creaCodaDelRegistro({
    sessioni: new Map([['s', voce]]), cartellaStore: null, broadcast: () => {}, consegnaNota: () => {}, scriviRigaSyncOInCoda: () => true,
    eRifiutoDellAffitto: () => false, eOrigineAsincrona: () => false, aspettaLAffitto: () => {}, inFinestraDiChiusura: () => false,
    rifiuto: (code, reason) => ({ erroreAvvio: reason, code, reason }), rifiutoPerChiusura: () => ({}), fattiUscitaSfondo: (f) => f ?? {}, dispositivoValido: () => null,
    mano: { aspetta: () => ({}) }, chiuso: () => false, messageDuringRunFn: () => p.impostazioneMessaggi.valore(),
  });
  voce.elicitazionePendente = { requestId: 'carta' }; // la richiesta di un server MCP ferma il giro: lo stato dice se un messaggio pronto la aspetta
  await p.applica('workEnd');
  coda.accodaMessaggio('s', 'aspetto');
  const allaFine = coda.statoCodaDi(voce);
  await p.applica('stepEnd');
  const subito = coda.statoCodaDi(voce);
  assert.equal(allaFine.voci.length, 1);
  assert.deepEqual([allaFine.aspettaLaCarta ?? null, subito.aspettaLaCarta ?? null], [null, 'mcp'], 'stessa voce, letta con la scelta nuova');
});

test('N1-I9 — il server vero passa alle impostazioni lo stesso archivio della rotta e della coda', () => {
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  const fonti = /creaFontiDelServer\(\{[\s\S]*?\n    \}\),/u.exec(server)?.[0] ?? '';
  assert.match(fonti, /^\s+impostazioneMessaggi,/mu);
  assert.equal(server.match(/creaImpostazioneMessaggiDuranteIlLavoro\(/gu)?.length, 1, 'un archivio solo');
});
