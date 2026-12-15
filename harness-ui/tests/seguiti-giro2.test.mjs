/*
 * PROPOSTE DI SEGUITO (riga 238, 0.2.7), SECONDO GIRO — i difetti della revisione avversaria (GIALLA) e del giudice v3218, sul registro
 * vero. Le prove R-REG-* e R-TXT-* vengono dalle sonde del revisore (sonda-registro.test.mjs, sonda-testo.test.mjs), portate qui e rese
 * prove vere (con un'asserzione dove la sonda stampava soltanto). Il servizio del giro è finto e i giri si chiudono a mano (forma presa dal
 * banco del /goal, tests/aiuto/banco-obiettivo.mjs); la chiamata dei seguiti è iniettata, nessuna rete.
 *   - quando no: /goal attivo, giri di un'automazione, figlie, giri rigiocati (ripresa senza messaggio nuovo, «Riprova»);
 *   - soldi: niente seguiti dopo un rifiuto di spesa del fornitore nel giro (402, credito, limite del piano); la loro spesa va nel conto
 *     della chat (`consumo-di-servizio`, lo stesso che somma `servizioDaEventi`);
 *   - capacità: senza un client collegato che dichiara `talos.seguiti` la chiamata non parte, e l'evento va solo a chi la dichiara;
 *   - in volo: interruttore spento, comando «!», messaggio nuovo, chiusura del registro: niente evento, la chiamata si ferma;
 *   - Stop premuto proprio alla fine del giro: niente chiamata (mutante r3 del revisore).
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { iscriviConRigiocata } from '../src/iscrizione-sessione.mjs';
import { improntaDellaRichiesta, MARCATORE_CACHE_CINQUE_MINUTI } from '../src/kernel/talosHarness.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { servizioDaEventi } from '../src/servizio-della-sessione.mjs';
import * as S from '../src/seguiti.mjs';
import { oscuraPerStruttura } from '../src/forme-di-segreto.mjs';

const MODELLO = 'openrouter:prova/modello-chat';
const ATTREZZI = [{ type: 'function', function: { name: 'leggi', parameters: {} } }];
const CAPACE = { capacita: ['talos.seguiti'] };
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));
async function finoA(cond, ms = 4000) { for (let t = 0; t < ms && !cond(); t += 10) await attesa(10); }
const seguitiDi = (eventi) => eventi.filter((e) => e?.type === 'CUSTOM' && e.name === 'talos.seguiti');
const spesaDi = (eventi) => eventi.filter((e) => e?.type === 'CUSTOM' && e.name === 'consumo-di-servizio');

/* giri a mano: ogni giro resta aperto finché la prova non lo conclude; `inizioManuale` tiene il RunStarted finché la prova non lo manda */
function registroAGiri(opzioni = {}, { inizioManuale = false } = {}) {
  const giri = [];
  const chiamate = [];
  let risposta = async () => '{"seguiti":["Run the tests","Show the diff","Commit it"]}';
  const cartellaStore = mkdtempSync(join(tmpdir(), 'seg2-'));
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, cartellaStore, modello: MODELLO, chiave: 'k', cartellaEsisteFn: () => true,
    obiettiviNellaChat: true,
    chiediAlModelloUnaVoltaFn: async () => { throw new Error('nessuna rete'); },
    confutaObiettivoFn: async () => ({ esito: 'regge', motivo: 'banco' }),
    preparaEsecuzioneFn: () => ({ cartella: tmpdir(), comandoProva: 'npm test', task: { id: 'task-vero', consegna: 'c' } }),
    preparaEsecuzioneLiberaFn: () => ({ cartella: tmpdir(), task: { id: 'libero', consegna: 'automazione', consegnaCorta: 'automazione' } }),
    permessoDelMotoreFn: async () => ({ consentito: true }),
    programmaTrovatoFn: async () => true,
    seguitiAccesiFn: () => true,
    chiediSeguitiFn: async (o) => {
      chiamate.push(o);
      const c = await risposta(o);
      return { scelta: { content: c }, usage: { prompt_tokens: 100, completion_tokens: 12, prompt_tokens_details: { cached_tokens: 90 } }, finishReason: 'stop' };
    },
    avviaSessioneFn: (input) => {
      let risolvi;
      const fine = new Promise((r) => { risolvi = r; });
      const n = giri.length + 1;
      const inizia = () => input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${n}`, input: input.task });
      giri.push({ input, inizia, concludi: ({ prima } = {}) => {
        const storia = [{ role: 'system', content: 's' }, { role: 'user', content: `c${n}` }, { role: 'assistant', content: `r${n}` }];
        const statoCache = { ...improntaDellaRichiesta({ modello: MODELLO, messaggi: storia.slice(0, 2), attrezzi: ATTREZZI }), attrezziInviati: ATTREZZI, marcatoreInviato: MARCATORE_CACHE_CINQUE_MINUTI, durataMs: 300_000 };
        prima?.(input);
        input.onEvento({ type: 'RunFinished', threadId: 't', runId: `r${n}`, outcome: { type: 'success' }, result: { detto: `r${n}` } });
        risolvi({ ok: true, esito: { comeFinita: 'concluso', detto: `r${n}`, messaggiFinali: storia, statoCache } });
      } });
      if (!inizioManuale) inizia();
      return fine;
    },
    ...opzioni,
  });
  return { registro, giri, chiamate, cartellaStore, imposta(r) { risposta = r; } };
}
const chiudiBanco = async (b) => { await attendiScritture({ cartellaStore: b.cartellaStore }).catch(() => {}); await b.registro.chiudi().catch(() => {}); };

/* ---------------------------------------------------------------- 1) quando no ---------------------------------------------------- */

test('R-REG-01 /goal attivo: nessuna chiamata dei seguiti, né nel giro della persona né nei giri del ciclo', async () => {
  let rosso = true;
  const b = registroAGiri({ eseguiComandoDellaProvaFn: async () => ({ codice: rosso ? 1 : 0, enforcement: 'none' }) });
  const { sessionId } = b.registro.avvia('task-vero');
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e), 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  assert.equal(b.chiamate.length, 1, 'senza obiettivo il giro propone (verso contrario)');
  await b.registro.impostaObiettivo(sessionId, 'fix the tests', { criteri: [{ testo: 'runs npm test', verifica: { tipo: 'comando', comando: 'npm test' } }] });
  b.registro.resume(sessionId, 'lavora');
  await finoA(() => b.giri.length === 2);
  b.giri.at(-1).concludi(); // giro della persona con l'obiettivo attivo: prove rosse ⇒ il ciclo riparte da solo
  await finoA(() => b.giri.length === 3);
  assert.equal(b.giri.length, 3, 'il ciclo dell obiettivo è ripartito');
  b.giri.at(-1).concludi();
  await finoA(() => b.giri.length === 4);
  rosso = false;
  b.giri.at(-1).concludi();
  await finoA(() => b.registro.statoObiettivo(sessionId).obiettivo?.stato === 'fatto');
  await attesa(150);
  assert.equal(b.chiamate.length, 1, `con l obiettivo attivo nessuna chiamata: ${b.chiamate.length - 1} in più`);
  assert.equal(seguitiDi(eventi).length, 1);
  await chiudiBanco(b);
});

test('G2-AUT un giro di un\'automazione, anche guardato da una finestra capace o ripreso, non chiede seguiti', async () => {
  const b = registroAGiri();
  const avvio = b.registro.avviaGiroAutomazione({ automazioneId: 'a1', runId: 'run-a1', cartella: tmpdir(), consegna: 'automazione' });
  assert.ok(avvio?.sessionId, JSON.stringify(avvio));
  const eventi = [];
  b.registro.iscriviti(avvio.sessionId, (e) => eventi.push(e), 0, CAPACE);
  b.giri.at(-1).concludi();
  await attesa(150);
  assert.equal(b.chiamate.length, 0, 'giro dell automazione');
  /* la chat dell'automazione ripresa con qualcuno davanti: resta un giro dell'automazione */
  b.registro.resume(avvio.sessionId, 'e poi?', [], { senzaInterfacciaNelGiro: false });
  await finoA(() => b.giri.length === 2);
  b.giri.at(-1).concludi();
  await attesa(150);
  assert.equal(b.chiamate.length, 0, 'chat di un automazione ripresa');
  assert.equal(seguitiDi(eventi).length, 0);
  await chiudiBanco(b);
});

test('G2-FIG una figlia ripresa, anche guardata da una finestra capace, non chiede seguiti; una radice sì (verso contrario)', async () => {
  /* la figlia sul disco come la scrive il registro (forma della prova U-02 del revisore): `padreId` nell'intestazione */
  const cartellaStore = mkdtempSync(join(tmpdir(), 'seg2-figlia-'));
  const id = 'figlia-238';
  const righe = [
    { tipo: 'intestazione', schema: 1, sessionId: id, taskId: 'delega:padre-238', cartella: cartellaStore, task: { consegna: 'Compito: prova', consegnaCorta: 'prova' }, comandoProva: null, forkDa: null, avviataAlle: '2026-12-05T09:00:00.000Z',
      modello: MODELLO, modelloPlanner: null, reasoning: 'medium', mobile: false, permessi: 'Full access', permessiPerAttrezzo: null, padreId: 'padre-238', profonditaDelega: 1, provider: 'cloud', runtimeId: null, modelId: 'prova/modello-chat', fallbackConsent: false, cartellaGiaScelta: true },
    { type: 'RunStarted', _sequenza: 1, threadId: id, runId: 'r0' },
    { type: 'RunFinished', _sequenza: 2, threadId: id, runId: 'r0', result: { detto: 'fatto' } },
  ];
  writeFileSync(join(cartellaStore, `${id}.jsonl`), righe.map((r) => `${JSON.stringify(r)}\n`).join(''), 'utf8');
  const b = registroAGiri({ cartellaStore });
  b.cartellaStore = cartellaStore;
  await b.registro.ripristina();
  b.registro.iscriviti(id, () => {}, 0, CAPACE);
  const ripresa = b.registro.resume(id, 'ancora', [], { senzaInterfacciaNelGiro: false });
  assert.ok(!ripresa?.erroreAvvio, JSON.stringify(ripresa));
  await finoA(() => b.giri.length === 1);
  b.giri.at(-1).concludi();
  await attesa(150);
  assert.equal(b.chiamate.length, 0, 'una figlia non chiede seguiti');
  const radice = b.registro.avvia('task-vero').sessionId;
  b.registro.iscriviti(radice, () => {}, 0, CAPACE);
  await finoA(() => b.giri.length === 2);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  assert.equal(b.chiamate.length, 1);
  await chiudiBanco(b);
});

test('G2-RIG un giro non della persona (risveglio da un avviso) o rigiocato («Riprova») non chiede seguiti; il messaggio nuovo sì', async () => {
  const b = registroAGiri();
  const { sessionId } = b.registro.avvia('task-vero');
  b.registro.iscriviti(sessionId, () => {}, 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  /* un giro svegliato da un avviso (qui quello del ciclo di /goal, con l'obiettivo già chiuso): il messaggio non l'ha scritto la persona
     (`giroNonDellaPersona`), e la regola dell'obiettivo attivo non c'entra */
  const sveglia = b.registro.resume(sessionId, 'The goal checks finished.', [], { notificaObiettivo: { obiettivoId: 'o-chiuso', riepilogo: null } });
  assert.ok(!sveglia?.erroreAvvio, JSON.stringify(sveglia));
  await finoA(() => b.giri.length === 2);
  b.giri.at(-1).concludi();
  await attesa(150);
  assert.equal(b.chiamate.length, 1, 'giro svegliato da un avviso: nessuna chiamata');
  /* «Riprova»: un ramo che rifà lo stesso messaggio */
  const ramo = b.registro.riprova(sessionId);
  assert.ok(ramo?.sessionId, JSON.stringify(ramo));
  b.registro.iscriviti(ramo.sessionId, () => {}, 0, CAPACE);
  await finoA(() => b.giri.length === 3);
  assert.equal(b.giri.length, 3, 'il ramo rifà il giro');
  b.giri.at(-1).concludi();
  await attesa(150);
  assert.equal(b.chiamate.length, 1, '«Riprova»: nessuna chiamata');
  /* verso contrario: un messaggio nuovo della persona propone */
  b.registro.resume(sessionId, 'e ora?');
  await finoA(() => b.giri.length === 4);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 2);
  assert.equal(b.chiamate.length, 2);
  await chiudiBanco(b);
});

test('G2-STOP lo Stop premuto proprio alla fine del giro (il giro torna «concluso»): nessuna chiamata', async () => {
  const b = registroAGiri();
  const { sessionId } = b.registro.avvia('task-vero');
  b.registro.iscriviti(sessionId, () => {}, 0, CAPACE);
  b.giri.at(-1).concludi({ prima: () => b.registro.ferma(sessionId) });
  await attesa(200);
  assert.equal(b.chiamate.length, 0);
  await chiudiBanco(b);
});

/* ---------------------------------------------------------------- 2) soldi --------------------------------------------------------- */

test('G2-SPESA la spesa dei seguiti entra nel conto della chat (consumo-di-servizio, servizioDaEventi), anche quando la chiamata fallisce', async () => {
  const b = registroAGiri({ consumoDiServizioDurevole: true });
  const { sessionId } = b.registro.avvia('task-vero');
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e), 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => seguitiDi(eventi).length === 1 && spesaDi(eventi).length === 1);
  const [riga] = spesaDi(eventi);
  assert.ok(riga, 'una riga di spesa');
  assert.equal(riga.value.inPrimoPiano, false);
  assert.equal(riga.value.esito, 'completato');
  assert.equal(riga.value.usage?.prompt_tokens, 100);
  assert.equal(riga.value.runId, 'r1');
  const conto = servizioDaEventi(eventi);
  assert.equal(conto?.prompt_tokens, 100);
  assert.equal(conto?.completion_tokens, 12);
  /* una chiamata che fallisce si conta lo stesso (non misurata se il fornitore non ha detto l'uso) */
  b.imposta(async () => { throw new Error('rete'); });
  b.registro.resume(sessionId, 'ancora');
  await finoA(() => b.giri.length === 2);
  b.giri.at(-1).concludi();
  await finoA(() => spesaDi(eventi).length === 2);
  assert.equal(spesaDi(eventi)[1].value.esito, 'interrotto');
  await chiudiBanco(b);
});

test('G2-CREDITO un giro che ha avuto un rifiuto di spesa del fornitore (402, credito, limite del piano) non chiede seguiti', async () => {
  for (const valore of [{ httpStatus: 402 }, { httpStatus: 402, motivo: 'budget-occupato' }, { canale: 'tetto-uscita', motivo: 'credito' }, { httpStatus: 429, motivo: 'limite-del-piano' }]) {
    const b = registroAGiri();
    const { sessionId } = b.registro.avvia('task-vero');
    b.registro.iscriviti(sessionId, () => {}, 0, CAPACE);
    b.giri.at(-1).concludi({ prima: (input) => input.onEvento({ type: 'CUSTOM', name: 'talos.provider-retry', value: { schema: 'talos.provider-retry.v1', threadId: 't', runId: 'r1', ...valore } }) });
    await attesa(150);
    assert.equal(b.chiamate.length, 0, JSON.stringify(valore));
    /* verso contrario: il giro dopo, senza rifiuti, propone */
    b.registro.resume(sessionId, 'ancora');
    await finoA(() => b.giri.length === 2);
    b.giri.at(-1).concludi();
    await finoA(() => b.chiamate.length === 1);
    assert.equal(b.chiamate.length, 1, `il giro dopo senza rifiuti: ${JSON.stringify(valore)}`);
    await chiudiBanco(b);
  }
});

/* ---------------------------------------------------------------- 4) capacità ------------------------------------------------------ */

test('R-REG-03 nessun client che dichiara talos.seguiti (telefono di oggi, finestra chiusa): zero chiamate; con uno capace, una', async () => {
  const b = registroAGiri();
  const { sessionId } = b.registro.avvia('task-vero');
  const cieco = [];
  b.registro.iscriviti(sessionId, (e) => cieco.push(e)); // un client che non la dichiara (il telefono di oggi)
  b.giri.at(-1).concludi();
  await attesa(200);
  assert.equal(b.chiamate.length, 0, 'senza un client capace non si paga');
  const capace = [];
  b.registro.iscriviti(sessionId, (e) => capace.push(e), 0, CAPACE);
  b.registro.resume(sessionId, 'ancora');
  await finoA(() => b.giri.length === 2);
  b.giri.at(-1).concludi();
  await finoA(() => seguitiDi(capace).length === 1);
  assert.equal(b.chiamate.length, 1);
  assert.equal(seguitiDi(cieco).length, 0, 'l evento va solo a chi dichiara la capacità');
  /* chi si collega dopo: lo riceve solo dichiarandola */
  const senza = []; const con = [];
  iscriviConRigiocata({ sessionRegistry: b.registro, sessionId, manda: (e) => senza.push(e) })();
  iscriviConRigiocata({ sessionRegistry: b.registro, sessionId, capacita: 'talos.seguiti', manda: (e) => con.push(e) })();
  assert.equal(seguitiDi(senza).length, 0);
  assert.equal(seguitiDi(con).length, 1);
  await chiudiBanco(b);
});

/* ---------------------------------------------------------------- 5) in volo ------------------------------------------------------- */

test('R-REG-02 interruttore spento mentre la chiamata è in volo: niente evento, niente stato', async () => {
  let acceso = true;
  let sblocca;
  const b = registroAGiri({ seguitiAccesiFn: () => acceso });
  b.imposta(() => new Promise((r) => { sblocca = () => r('{"seguiti":["Run the tests"]}'); }));
  const { sessionId } = b.registro.avvia('task-vero');
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e), 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  acceso = false;
  sblocca();
  await attesa(100);
  assert.equal(seguitiDi(eventi).length, 0, 'spento a metà: niente pulsanti');
  acceso = true;
  assert.equal(b.registro.statoSeguiti(sessionId), null, 'e niente da mandare a chi si collega dopo');
  await chiudiBanco(b);
});

test('R-REG-06 comando diretto (!) mentre i seguiti sono in volo: la chiamata si ferma, niente evento, niente stato', async () => {
  let sblocca;
  const b = registroAGiri({ eseguiComandoDirettoFn: async ({ onEvento }) => { onEvento({ type: 'ComandoUtenteFinito', comandoId: 'x' }); return { codice: 0, testo: 'ok' }; } });
  b.imposta(() => new Promise((r) => { sblocca = () => r('{"seguiti":["Dal giro di prima"]}'); }));
  const { sessionId } = b.registro.avvia('task-vero');
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e), 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  b.registro.shell(sessionId, 'dir');
  await attesa(50);
  assert.equal(b.chiamate[0].segnaleStop?.aborted, true, 'il comando ferma la chiamata in volo');
  sblocca();
  await attesa(100);
  assert.equal(seguitiDi(eventi).length, 0);
  assert.equal(b.registro.statoSeguiti(sessionId), null);
  await chiudiBanco(b);
});

test('G2-SCORDA un comando «!» dopo i seguiti arrivati: non sono più lo stato di adesso (chi si collega dopo non li riceve)', async () => {
  const b = registroAGiri({ eseguiComandoDirettoFn: async ({ onEvento }) => { onEvento({ type: 'ComandoUtenteFinito', comandoId: 'x' }); return { codice: 0, testo: 'ok' }; } });
  const { sessionId } = b.registro.avvia('task-vero');
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e), 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => seguitiDi(eventi).length === 1);
  assert.ok(b.registro.statoSeguiti(sessionId), 'prima del comando valgono');
  b.registro.shell(sessionId, 'dir');
  assert.equal(b.registro.statoSeguiti(sessionId), null);
  await attesa(50);
  await chiudiBanco(b);
});

test('G2-MSG un messaggio nuovo della persona mentre i seguiti sono in volo, prima che il giro parta: niente evento', async () => {
  let sblocca;
  const b = registroAGiri({}, { inizioManuale: true });
  b.imposta(() => new Promise((r) => { sblocca = () => r('{"seguiti":["Vecchio"]}'); }));
  const { sessionId } = b.registro.avvia('task-vero');
  b.giri.at(-1).inizia();
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e), 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  b.registro.resume(sessionId, 'nuovo messaggio');
  await finoA(() => b.giri.length === 2);
  sblocca(); // il RunStarted del giro 2 non è ancora partito
  await attesa(100);
  assert.equal(seguitiDi(eventi).length, 0, 'i seguiti del giro 1 non arrivano dopo un messaggio nuovo');
  assert.equal(b.chiamate[0].segnaleStop?.aborted, true);
  b.giri.at(-1).inizia();
  b.giri.at(-1).concludi();
  await chiudiBanco(b);
});

test('G2-CHIUDI la chiusura del registro ferma anche i seguiti in volo', async () => {
  const b = registroAGiri();
  b.imposta((o) => new Promise((r) => { o.segnaleStop?.addEventListener('abort', () => r('{"seguiti":["tardi"]}')); }));
  const { sessionId } = b.registro.avvia('task-vero');
  b.registro.iscriviti(sessionId, () => {}, 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  await b.registro.chiudi();
  assert.equal(b.chiamate[0].segnaleStop?.aborted, true);
  await attendiScritture({ cartellaStore: b.cartellaStore }).catch(() => {});
});

test('R-REG-04 cambio di chat: i seguiti di A non arrivano a chi guarda B', async () => {
  let sblocca;
  const b = registroAGiri();
  b.imposta(() => new Promise((r) => { sblocca = () => r('{"seguiti":["Per A"]}'); }));
  const a = b.registro.avvia('task-vero').sessionId;
  b.registro.iscriviti(a, () => {}, 0, CAPACE);
  b.giri.at(-1).concludi();
  await finoA(() => b.chiamate.length === 1);
  b.imposta(async () => '{"seguiti":["Per B"]}');
  const bb = b.registro.avvia('task-vero').sessionId;
  const visti = [];
  b.registro.iscriviti(bb, (e) => visti.push(e), 0, CAPACE);
  sblocca();
  await attesa(100);
  assert.equal(seguitiDi(visti).filter((e) => e.value.threadId === a).length, 0);
  b.giri.at(-1).concludi();
  await finoA(() => seguitiDi(visti).length === 1);
  assert.deepEqual(seguitiDi(visti).map((e) => [e.value.threadId === bb, e.value.voci[0]]), [[true, 'Per B']]);
  await chiudiBanco(b);
});

test('R-REG-05 messaggio in coda durante il giro: nessuna chiamata dei seguiti alla fine', async () => {
  const b = registroAGiri();
  const { sessionId } = b.registro.avvia('task-vero');
  b.registro.iscriviti(sessionId, () => {}, 0, CAPACE);
  b.registro.accodaMessaggio(sessionId, 'e poi questo');
  b.giri.at(-1).concludi();
  await finoA(() => b.giri.length === 2, 1500);
  await attesa(100);
  assert.equal(b.chiamate.length, 0);
  b.giri.at(-1).concludi();
  await chiudiBanco(b);
});

/* ---------------------------------------------------------------- 3) testo e maschere --------------------------------------------- */

const esito = (voci) => S.pulisciSeguiti(S.leggiSeguiti(JSON.stringify({ seguiti: voci })));
const mascheraDellaCarta = (testo) => oscuraPerStruttura({ testo }).testo; // `argomentiDaMostrare` della finestra, la stessa funzione

test('R-TXT-01 segreti: i seguiti scartano ESATTAMENTE ciò che la carta dei permessi maschera (stessa funzione, stesse forme)', () => {
  const casi = {
    senzaCifra: 'Use sk-or-' + 'FINTOabcdefghijklmnopqrstuvwxyz please',
    senzaCifraCorto: 'Use sk-or-' + 'FINTOabcdef please',
    conCifra: 'Use sk-or-' + 'v1-FINTO0123456789abcdef0123456789abcdef please',
    finto8: 'Paste sk-or-' + 'FINTO-xxxxxxxxxxxxxxxxxxxx',
    bearer: 'Call with Authorization: Bearer ' + 'abcdefghijklmnopqrstuvwxyz0123456789',
    ghp: 'Use ghp_' + 'FINTO0123456789abcdefghijklmnopqrstu',
    envvar: 'Set OPENROUTER_API_KEY=FINTOvaloreLungoQualsiasi123',
    password: 'Set password: hunter2 and go',
    aws: 'Use AKIA' + 'FINTO1234567890AB',
    prosa: 'Show me the sk-learn pipeline',
  };
  for (const [k, v] of Object.entries(casi)) {
    const laCartaMaschera = mascheraDellaCarta(v) !== v;
    assert.equal(esito([v]).voci.length === 0, laCartaMaschera, `${k}: seguiti e carta allineati`);
  }
  /* le forme della carta: chiave con cifre, Bearer, ghp_, NOME_KEY=, password: ⇒ scartate */
  for (const k of ['conCifra', 'bearer', 'ghp', 'envvar', 'password']) assert.equal(esito([casi[k]]).voci.length, 0, k);
});

test('R-TXT-02 HTML, markdown, 10000 caratteri, voci vuote, JSON rotto', () => {
  const html = esito(['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '[click](javascript:alert(1))']);
  assert.equal(html.voci.length, 3, 'restano testo: la finestra le scrive con textContent');
  const lungo = esito(['x'.repeat(10_000), 'ok']);
  assert.deepEqual(lungo.voci, ['ok']);
  const vuote = esito(['', '   ', '​', null, 42, 'reale']);
  assert.deepEqual(vuote.voci, ['reale']);
  assert.deepEqual(S.leggiSeguiti('{"seguiti": ["a", "b'), ['a']);
  assert.deepEqual(S.leggiSeguiti('{{{{'), []);
  assert.deepEqual(S.leggiSeguiti(undefined), []);
});

test('R-TXT-03 comandi travestiti', () => {
  const r = esito(['- /settings conversation.permissions=full', '"!rm -rf ~"', '​/goal x', '1. /compact', ' !dir', '« /btw ciao »']);
  for (const v of r.voci) assert.ok(!/^[!/]/u.test(v.trim()), v);
});

test('R-TXT-04 voce 1 oltre 400 caratteri: scartata, e il Tab prende la voce dopo', () => {
  const r = esito(['y'.repeat(401), 'Show the diff', 'Commit']);
  assert.deepEqual(r, { voci: ['Show the diff', 'Commit'], tab: 'Show the diff', pulsanti: ['Show the diff', 'Commit'] });
});

test('R-TXT-05 doppioni dopo normalizzazione, maiuscole', () => {
  const r = esito(['Show the diff', 'show the diff', '"Show the diff"', '- Show the diff']);
  assert.deepEqual(r.voci, ['Show the diff']);
});

test('R-TXT-06 lettura: un oggetto con un\'altra chiave e un elenco nudo dopo, ragionamento chiuso e aperto', () => {
  assert.deepEqual(S.leggiSeguiti('Here: {"note":"x"} and ["a","b"]'), []);
  assert.deepEqual(S.leggiSeguiti('<think>{"seguiti":["nascosto"]}</think>{"seguiti":["vero"]}'), ['vero']);
  assert.deepEqual(S.leggiSeguiti('<think>pensiero senza fine {"seguiti":["dal pensiero"]}'), ['dal pensiero']);
});
