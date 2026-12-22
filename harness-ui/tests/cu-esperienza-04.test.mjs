import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { setTimeout as pausa } from 'node:timers/promises';
import { creaEsperienza } from '../src/computer-use/esperienza.mjs';
import { creaSupervisione } from '../src/computer-use/supervisione.mjs';
import { creaOspiteComputerUse } from '../src/computer-use/attrezzo.mjs';
import { eseguiCompito, EVENTI } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { sensoreSimulato } from './attribuzione-finta-029.mjs';
import { creaAiutanteMcp } from '../src/computer-use/aiutante-mcp.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const opzioni = { expectedRevision: 0, approvedExperience: true, permissionCenter: true, floatingBar: true, privateHandoff: true };
const identita = { sessionId: 's', runId: 'r', toolCallId: 't' };
const premi = { actions: [{ type: 'press', ref: 'e1' }, { type: 'press', ref: 'e1' }] };
const fine = { done: { success: true, note: 'Fine' } };
const risposta = dati => ({ testo: JSON.stringify(dati) });
const misura = () => ({ ok: true, at: Date.now(), epoch: 1, fuoco: false, zone: [{ x: 700, y: 120, w: 480, h: 220 }] });
async function finche(fn, msg) {
  for (let i = 0; i < 250; i++) { if (fn()) return; await pausa(5); }
  assert.fail(msg);
}
test('CU-HAND-01a · v1 OFF, dipendenze, tipo, ricarica e revoca', async () => {
  let file;
  const banco = () => creaEsperienza({ file: 'f', custode: { custodisce: () => true, testo: () => file, scrivi: (_,v) => { file = v; } } });
  const a = banco();
  assert.equal(a.leggi().privateHandoff, false);
  await assert.rejects(a.scrivi({ ...opzioni, privateHandoff: 'true' }), { status: 400 });
  await a.scrivi(opzioni);
  assert.equal(banco().leggi().privateHandoff, true);
  for (const k of ['approvedExperience','permissionCenter','floatingBar','privateHandoff']) {
    await a.scrivi({ ...opzioni, expectedRevision: a.leggi().revision, [k]: false });
    assert.equal(banco().leggi().privateHandoff, false, k);
  }
  file = JSON.stringify({ ...a.leggi(), privateHandoff: true, floatingBar: false });
  assert.equal(banco().leggi().privateHandoff, false);
});

async function avvia(t, op = {}) {
  const segnale = new AbortController();
  const attesa = Promise.withResolvers();
  const w = { pid: 4200, window_id: 300, title: 'Blocco note', app_name: 'Notepad.exe', is_on_screen: true,
    minimized: false, z_index: 2, bounds: { x: 0, y: 0, width: 1200, height: 800 } };
  const b = { letture: [], chiamate: [], modelli: [], input: [], scansa: [], eventi: [], domande: [], w, attesa, segnale,
    sensore: sensoreSimulato(t), revision: 1, testo: 'Confirm', audio: 0 };
  const esp = { attiva: () => true, leggi: () => ({ ...opzioni, revision: b.revision, privateHandoff: op.flag ?? true }) };
  const s = creaSupervisione({ esp, registro: { generazione: () => 1 }, modello: () => 'm', acceso: () => true,
    prepara: async () => ({ ready: true }), richiedi: async (a,v) => {
      if (a === 'stato') op.mostra?.(v);
      return misura();
    }, ferma() { segnale.abort(); return true; } });
  b.supervisione = s;
  b.esp = esp;
  const aiutante = {
    apri: async () => { b.vivo = true; return { ok: true }; }, stato: () => ({ vivo: b.vivo }),
    puntoNoto(p) { b.punto = p; }, dimenticaPunto() { b.punto = null; },
    async chiama(n, args, signal, controllo) {
    if (!b.vivo) return { ok: false, errore: 'not-started' };
    b.chiamate.push(n);
    if (n === 'list_windows') return { ok: true, dati: { windows: [w] } };
    if (n === 'get_window_state') {
      b.letture.push(args);
      if (b.duranteLettura) return b.duranteLettura(signal);
      return { ok: true, dati: { app_name: w.app_name, window_title: w.title, window_bounds: w.bounds,
        elements: [{ role: 'Button', label: b.testo, element_token: 'a', element_index: 1, frame: { x: 120, y: 100, w: 120, h: 60 } }] } };
    }
    if (n === 'bring_to_front') return { ok: true, dati: { landed_on_target: true } };
    b.input.push(n);
    return op.azione?.(b, signal, controllo) ?? { ok: true, dati: {} };
  } };
  const host = creaOspiteComputerUse({ aiutante, attesaVerifica: [1], leggiFile: () => null, scansaTalos: v => b.scansa.push(v),
    sensoreInput: { ...b.sensore, ultimoInput: () => b.sensore.ultimoInput(),
      armaEsc(esc, mano) { b.esc = esc; b.mano = mano; return b.sensore.armaEsc(esc, mano); } },
    esegui(p) { b.porte = p.porte; return eseguiCompito(p); } });
  let numero = 0;
  b.stato = () => s.istantanea();
  b.cmd = (action, expectedRevision = b.stato()?.revision ?? 0, extra = {}) => s.comanda({
    ...identita, expectedRevision, action, commandId: 'c' + (++numero), payload: {}, ...extra });
  b.risultato = s.avvolgi((nome,args,opzioni) => {
    b.hud = opzioni.sessione.hud;
    return host(nome,args,opzioni);
  })('computer_use', { task: 'Blocco note' }, {
    toolCallId: 't', segnale: segnale.signal, livelloAccesso: 'accesso-pieno', sessione: {
      sessionId: 's', giroId: 'r', lingua: 'it', motoRidotto: !op.volo,
      testoDellaPersona: 'Apri Bloco note e attiva A capo automatico',
      sospendiAudio() { b.audio++; },
      emetti(nome,d) { b.eventi.push({ nome,...d }); if (op.volo && nome === EVENTI.annuncio) b.mano('mouse'); },
      chiediDomanda(q) { b.domande.push(q); return new Promise(() => {}); },
      chiediModello({ segnale: signal }) {
        b.modelli.push(signal);
        if (b.modelli.length === 1 && op.primaRichiesta) return op.primaRichiesta(signal);
        if (b.modelli.length === 1) return op.volo || op.azione ? risposta(premi) : attesa.promise;
        return risposta(op.dopo?.(b) ?? fine);
      },
    } });
  t.after(async () => { segnale.abort(); attesa.resolve(risposta(fine)); await b.risultato; });
  await finche(() => b.modelli.length, 'il modello deve partire');
  return b;
}
async function privato(b, motivo = 'barra') {
  if (motivo === 'barra') await b.cmd('take');
  else b.sensore.input(motivo);
  assert.equal(b.stato()?.phase, 'private');
  assert.equal(b.stato().reason, motivo);
  await finche(() => b.stato()?.canReturn, 'rientro dopo arresto');
}

// Il fornitore si mette davvero in attesa. Se l'annullamento tarda anche
// solo fino al prossimo battito, la risposta con due clic vince la corsa.
async function modelloInAttesa(t) {
  const canale = new EventEmitter();
  let richiesta;
  const b = await avvia(t, { primaRichiesta(signal) {
    richiesta = once(canale, 'risposta', { signal }).then(([r]) => r);
    return richiesta;
  } });
  assert.equal(canale.listenerCount('risposta'), 1);
  return { b, richiesta, rispondi: () => canale.emit('risposta', risposta(premi)) };
}

test('CU-HAND-10d · Esc annulla la richiesta prima della risposta nello stesso turno', async t => {
  const { b, richiesta, rispondi } = await modelloInAttesa(t);
  b.esc();
  rispondi();
  await assert.rejects(richiesta, { name: 'AbortError' });
  assert.equal((await b.risultato).outcome, 'cancelled');
  assert.equal(b.modelli.length, 1);
  assert.deepEqual(b.input, []);
});

test('CU-HAND-01d · il fuoco della barra annulla la richiesta già prima del clic di presa', async t => {
  const { b, richiesta, rispondi } = await modelloInAttesa(t);
  // Il clic take aziona anche il freno generale. La risposta arriva fra i due eventi.
  process.emit('message', { tipo: 'cu-hud-fuoco', version: 1, ...identita });
  rispondi();
  await privato(b);
  await assert.rejects(richiesta, { name: 'AbortError' });
  assert.equal(b.modelli.length, 1);
  assert.deepEqual(b.input, []);
});

test('CU-HAND-01 · privato immediato, zero letture, input, modello e audio, Stop a revisione vecchia', async t => {
  const b = await avvia(t);
  const prima = [...b.chiamate];
  await privato(b);
  assert.equal(b.modelli[0].aborted,true);
  assert.equal(b.audio,1);
  assert.equal(b.stato().capture,false);
  assert.equal(b.stato().microphone,false);
  assert.deepEqual(b.scansa,[true]);
  assert.deepEqual(b.domande,[]);
  b.attesa.resolve(risposta(premi));
  await b.porte.guarda();
  await b.porte.chiedi({ osservazione: {}, storia: [] });
  await b.porte.agisci({ tipo: 'clic', x: 1, y: 1 });
  for (const a of ['resume','resumeHandoff','pause','submit']) {
    await assert.rejects(b.cmd(a, undefined, { payload: a === 'submit' ? { text: 'prosegui' } : {} }), { status: 409 });
  }
  assert.deepEqual(b.chiamate, prima);
  assert.equal(b.modelli.length,1);
  await b.cmd('stop',0);
  assert.equal((await b.risultato).outcome,'cancelled');
  assert.deepEqual(b.scansa,[true,false]);
});
test('CU-HAND-02 · mouse in volo annulla il bersaglio e i due clic già preparati', async t => {
  const b = await avvia(t,{ volo: true });
  await finche(() => b.eventi.some(e => e.nome === EVENTI.annuncio),'annuncio');
  assert.equal(b.stato()?.phase,'private');
  assert.equal(b.stato().reason,'mouse');
  for (const k of ['target','punto','bersaglio','t0','durata']) assert.ok(b.stato()[k] == null,k);
  await finche(() => b.stato().canReturn,'arresto');
  await b.cmd('return');
  await b.cmd('resumeHandoff');
  await b.risultato;
  assert.equal(b.modelli.length,2);
  assert.deepEqual(b.input,[]);
});
test('CU-HAND-03 · la barra fidata non prende il controllo, il tasto esterno sì', async t => {
  const b = await avvia(t);
  const barra = { pid: 7001 };
  assert.equal(b.sensore.input('mouse',{ punto: barra }),false);
  assert.equal(b.sensore.input('tastiera',{ davanti: barra }),false);
  assert.equal(await b.sensore.ultimoInput(),0);
  assert.equal(b.modelli[0].aborted,false);
  await privato(b,'tastiera');
  assert.equal(b.modelli[0].aborted,true);
  assert.equal(b.sensore.ultimoDispositivo(),'tastiera');
});
test('CU-HAND-04 · anche dopo un minuto e a bozza rilasciata il PC rimane privato', async t => {
  const b = await avvia(t);
  await privato(b,'mouse');
  const prima = [...b.chiamate];
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  try {
    t.mock.timers.tick(61_000);
    await pausa(570); // anche un battito effettivo della barra oltre il minuto
    assert.ok(b.stato().elapsedMs >= 60_000);
    assert.equal(b.stato().phase,'private');
    assert.equal(b.modelli.length,1);
    assert.deepEqual(b.chiamate,prima);
  } finally { t.mock.timers.reset(); }
});
test('CU-HAND-05 · cambio PID, handle o programma, finestra ridotta e lettura vuota negati', async t => {
  const b = await avvia(t);
  await privato(b);
  const n = b.letture.length;
  for (const delta of [{ pid: 199 },{ window_id: 301 },{ app_name: 'Altro.exe' },{ minimized: true }]) {
    const prima = { ...b.w };
    Object.assign(b.w,delta);
    await assert.rejects(b.cmd('return'),{ status: 409 });
    Object.assign(b.w,prima);
    assert.equal(b.stato().phase,'private');
    assert.equal(b.letture.length,n);
  }
  b.duranteLettura = () => ({ ok: true, dati: {} });
  await assert.rejects(b.cmd('return'),{ status: 409 });
  await assert.rejects(b.cmd('resumeHandoff'),{ status: 409 });
  assert.equal(b.stato().phase,'private');
});
test('CU-HAND-05b · senza visibilità confermata si può elencare la finestra ma non leggerla', async t => {
  const b = await avvia(t);
  await privato(b);
  const prima = b.chiamate.length;
  delete b.w.is_on_screen;
  await assert.rejects(b.cmd('return'), { status: 409 });
  assert.deepEqual(b.chiamate.slice(prima), ['list_windows']);
  assert.equal(b.stato().error, 'window');
  await assert.rejects(b.cmd('resumeHandoff'), { status: 409 });
  assert.deepEqual(b.input, []);
  b.w.is_on_screen = true;
  await b.cmd('return');
  assert.equal(b.stato().phase, 'review');
});

test('CU-HAND-06 · una sola lettura autorizzata, differenze senza testo privato, riesame bloccante', async t => {
  const b = await avvia(t);
  await privato(b,'mouse');
  const n = b.letture.length;
  b.testo = b.w.title = 'segreto-da-non-pubblicare';
  await b.cmd('return');
  assert.equal(b.stato().phase,'review');
  assert.equal(b.stato().review.titleChanged,true);
  assert.equal(b.stato().review.contentChanged,true);
  assert.doesNotMatch(JSON.stringify([b.stato(),b.eventi]),/segreto-da-non-pubblicare/);
  assert.equal(b.letture.length,n+1);
  assert.equal(b.letture[n].include_screenshot,false);
  assert.equal(b.letture[n].window_id,300);
  await assert.rejects(b.cmd('return'),{ status: 409 });
  await assert.rejects(b.cmd('resume'),{ status: 409 });
  assert.equal(b.modelli.length,1);
  assert.deepEqual(b.input,[]);
});
test('CU-HAND-07 · rientro esplicito, piano tardivo scartato e nuovo clic funzionante', async t => {
  const b = await avvia(t,{ dopo: x => x.modelli.length === 2 ? { actions: [premi.actions[0]] } : fine });
  assert.equal(b.stato().phase,'working');
  await privato(b);
  const vecchia = b.stato().revision;
  b.attesa.resolve(risposta(premi));
  await b.cmd('return');
  await assert.rejects(b.cmd('resumeHandoff',vecchia),{ status: 409 });
  await assert.rejects(b.cmd('resumeHandoff',undefined,{ runId: 'altro' }),{ status: 409 });
  assert.equal(b.modelli.length,1);
  await b.cmd('resumeHandoff');
  await b.risultato;
  assert.equal(b.modelli.length,3);
  assert.deepEqual(b.input,['click']);
  assert.deepEqual(b.domande,[]);
});
test('CU-HAND-08 · Torno io e nuova mano durante la rilettura invalidano il riesame', async t => {
  const b = await avvia(t);
  await privato(b);
  await b.cmd('return');
  const vecchia = b.stato().revision;
  await b.cmd('take');
  assert.equal(b.stato().phase,'private');
  await assert.rejects(b.cmd('resumeHandoff',vecchia),{ status: 409 });
  let segnale;
  b.duranteLettura = signal => { segnale = signal; b.mano('tastiera'); return { ok: true, dati: { elements: [] } }; };
  await assert.rejects(b.cmd('return'),{ status: 409 });
  assert.equal(segnale.aborted,true);
  assert.equal(b.stato().phase,'private');
  assert.equal(b.stato().reason,'tastiera');
  b.duranteLettura = null;
  await b.cmd('return');
  b.sensore.input('mouse');
  assert.equal(b.stato().phase,'private');
  assert.equal(b.stato().review,null);
  assert.equal(b.modelli.length,1);
});
test('CU-HAND-08b · il sensore non conferma il campione finale, serve un nuovo riesame', async t => {
  const b = await avvia(t);
  await privato(b);
  await b.cmd('return');
  assert.equal(b.stato().phase, 'review');
  const prima = b.letture.length;
  t.mock.method(b.sensore, 'ultimoInput', async () => null, { times: 1 });
  await assert.rejects(b.cmd('resumeHandoff'), { status: 409 });
  assert.equal(b.stato().phase, 'private');
  assert.equal(b.stato().review, null);
  assert.equal(b.stato().capture, false);
  await assert.rejects(b.cmd('resumeHandoff'), { status: 409 });
  assert.equal(b.letture.length, prima);
  assert.equal(b.modelli.length, 1);
  assert.deepEqual(b.input, []);
  await b.cmd('return');
  assert.equal(b.letture.length, prima + 1);
  await b.cmd('resumeHandoff');
  await b.risultato;
  assert.equal(b.modelli.length, 2);
});

test('CU-HAND-09 · consegna incerta durante il riesame blocca il rientro, il marcatore resta', async t => {
  const b = await avvia(t);
  await privato(b);
  await b.cmd('return');
  assert.equal(b.porte.registroConsegna.prenota(),true);
  await assert.rejects(b.cmd('resumeHandoff'),{ status: 409 });
  assert.equal(b.porte.registroConsegna.pendente(),true);
  assert.equal(b.modelli.length,1);
  await b.cmd('stop');
  assert.equal((await b.risultato).outcome,'cancelled');
});
test('CU-HAND-09b · RPC in volo abortita, consegna senza esito, nessuna ripetizione', async t => {
  let abortita;
  const b = await avvia(t,{ azione(x, signal) {
    x.mano('mouse'); abortita = signal.aborted;
    return { ok: false, errore: 'timeout', incerta: true, fermo: true };
  } });
  await finche(() => b.input.length,'invio');
  assert.equal(abortita,true);
  assert.equal(b.porte.registroConsegna.pendente(),true);
  assert.equal(b.stato()?.phase,'private');
  await assert.rejects(b.cmd('return'),{ status: 409 });
  assert.equal(b.input.length,1);
  await b.cmd('stop');
  await b.risultato;
  assert.equal(b.porte.registroConsegna.pendente(),true);
});
test('CU-HAND-10 · Esc durante il riesame e revoca durante la pausa chiudono senza riavvio', async t => {
  for (const stop of [b => b.esc(), b => b.revision++]) {
    const b = await avvia(t);
    await privato(b);
    await b.cmd('return');
    stop(b);
    const r = await b.risultato;
    assert.ok(['cancelled','blocked'].includes(r.outcome),r.outcome);
    assert.equal(b.stato(),null);
    assert.equal(b.modelli.length,1);
    assert.deepEqual(b.scansa,[true,false]);
  }
});
test('CU-HAND-07b · il consenso iniziale per l’invio non sopravvive al passaggio', async () => {
  const app = 'posta';
  const pulsante = { ref: 'p', ruolo: 'pulsante', nome: 'Invia', rettangolo: { x: 50, y: 50, w: 40, h: 20 } };
  const s = { frenoArmato: true, app, titolo: 'Marco Rossi', finestra: { x: 0, y: 0, w: 800, h: 600 },
    elementi: [pulsante,{ ref: 'h', ruolo: 'intestazione', nome: 'Marco Rossi' }] };
  let mano = false, n = 0, domande = 0, invii = 0;
  await eseguiCompito({ testoDellaPersona: 'manda il report a Marco Rossi', piano: { app: [app], domini: [] }, politica: POLITICHE.pcNormale,
    valuta: () => ({ decisione: 'chiedi', protezione: 'invio', motivo: 'invio' }),
    porte: { privateHandoff: true, consensoDelCompito: () => 'si', guarda: () => s,
      chiedi() { if (++n === 1) mano = true; return n > 2 ? { fine: { riuscito: true } } : { azioni: [{ tipo: 'premi', ref: 'p' }] }; },
      bersaglio: () => pulsante, chiediPersona() { domande++; return 'annulla'; },
      fermato: () => mano ? 'mano-della-persona' : null, manoFisica: () => mano, attendiRipresa() { mano = false; return true; },
      agisci() { invii++; return { esito: 'confermata' }; }, adesso: Date.now, emetti() {}, motoRidotto: () => true } });
  assert.equal(n,2);
  assert.equal(domande,1);
  assert.equal(invii,0);
});

test('CU-HAND-07e · una risposta tardiva in privato non rinnova il sì della guardia', async () => {
  const app = 'it.esempio.conto';
  const avanti = { ref: 'a', ruolo: 'pulsante', nome: 'Avanti' };
  const tardiva = Promise.withResolvers();
  const ordine = [], inPausa = [];
  let mano = false, verifica = false, pausa = false, richieste = 0;
  const r = await eseguiCompito({ testoDellaPersona: 'vai avanti', piano: { app: [app], domini: [] },
    guardia: { accesa: true, appAggiunte: [app] }, politica: POLITICHE.pcAccessoPieno,
    limiti: { msAttesaPermesso: 10, msAnnullamento: 1 },
    porte: {
      privateHandoff: true, motoRidotto: () => true,
      guarda: () => ({ frenoArmato: true, app, titolo: verifica ? '3-D Secure' : 'Conto', elementi: [avanti] }),
      chiedi: () => ++richieste <= 3 ? { azioni: [{ tipo: 'premi', ref: 'a' }] } : { fine: { riuscito: true } },
      bersaglio: () => avanti,
      chiediPersona(q, signal) {
        ordine.push(q.motivo);
        if (q.motivo === 'guardia') return ordine.length === 1 ? 'si' : 'annulla';
        signal.addEventListener('abort', () => { mano = true; }, { once: true });
        return tardiva.promise;
      },
      agisci() { ordine.push('input'); verifica = true; return { esito: 'confermata' }; },
      fermato: () => mano ? 'mano-della-persona' : null, manoFisica: () => mano,
      rispostaSulloSchermo() { if (pausa) inPausa.push('risposta locale'); return true; },
      adesso() { if (pausa) inPausa.push('orologio'); return Date.now(); },
      async attendiRipresa() {
        // Il rinnovo di un sì ancora valido richiede la data della risposta.
        // Isolare la consegna prima che il rientro cancelli di nuovo i consensi.
        ordine.push('presa');
        pausa = true;
        tardiva.resolve('fatto');
        await new Promise(resolve => setImmediate(resolve));
        pausa = mano = verifica = false;
        return true;
      },
    } });
  assert.deepEqual(ordine, ['guardia', 'input', 'verifica-banca', 'presa', 'guardia']);
  assert.equal(r.outcome, 'cancelled');
  assert.deepEqual(inPausa, ['risposta locale'], 'nessun rinnovo del consenso durante la pausa');
});

test('CU-HAND-10c · Stop scavalca una restituzione in attesa, nessuna risposta tardiva riapre la carta', async t => {
  const b = await avvia(t);
  await privato(b);
  const attesa = Promise.withResolvers();
  let signal;
  b.duranteLettura = s => { signal = s; return attesa.promise; };
  const comando = assert.rejects(b.cmd('return'), { status: 409 });
  await finche(() => signal,'lettura');
  await assert.doesNotReject(b.cmd('stop',0));
  assert.equal((await b.risultato).outcome,'cancelled');
  assert.equal(signal.aborted,true);
  attesa.resolve({ ok: true, dati: { elements: [] } });
  await comando;
  assert.equal(b.stato(),null);
});

test('CU-HAND-06g · a otto secondi si interrompe la lettura e una risposta valida tardiva non apre la carta', async t => {
  const b = await avvia(t);
  await privato(b);
  const lettura = Promise.withResolvers();
  let segnale;
  b.duranteLettura = signal => { segnale = signal; return lettura.promise; };
  // AbortSignal.timeout usa un timer interno a Node. Solo il suo orologio è virtuale.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(AbortSignal, 'timeout', ms => {
    const timer = new AbortController();
    setTimeout(() => timer.abort(new DOMException('Scaduto', 'TimeoutError')), ms);
    return timer.signal;
  });
  const comando = b.cmd('return');
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(segnale);
  t.mock.timers.tick(7999);
  assert.equal(segnale.aborted, false);
  assert.equal(b.stato().reading, true);
  t.mock.timers.tick(1);
  lettura.resolve({ ok: true, dati: { app_name: b.w.app_name, window_title: b.w.title,
    elements: [{ role: 'Button', label: 'Ok' }] } });
  await assert.rejects(comando, { status: 409 });
  assert.equal(segnale.reason.name, 'TimeoutError');
  assert.equal(b.stato().phase, 'private');
  assert.equal(b.stato().reading, false);
  assert.equal(b.stato().review, null);
  await assert.rejects(b.cmd('resumeHandoff'), { status: 409 });
  assert.equal(b.modelli.length, 1);
  assert.deepEqual(b.input, []);
});

test('CU-HAND-03b · niente presa sintetica e porte della barra chiuse fino alla conferma',async t => {
  const b = await avvia(t);
  assert.equal(b.sensore.input('mouse',{ flags: 1 }),false);
  assert.equal(b.sensore.input('tastiera',{ flags: 16 }),false);
  assert.equal(b.stato().phase,'working');
  await privato(b,'mouse');
  for (const phase of ['private','review']) {
    if (phase === 'review') await b.cmd('return');
    assert.equal(b.stato().phase,phase);
    assert.equal(await b.hud.primaDiCatturare(),false);
    for (const n of ['press_key','click','type_text','scroll','bring_to_front']) {
      assert.equal(await b.hud.primaDiInviare(n,{}, { x: 1, y: 1 }),false);
    }
    b.hud.restituisci();
    assert.equal(b.stato().phase,phase,'la restituzione precedente non aggira il riesame');
  }
});

test('CU-HAND-06b · lettura vuota o contraddittoria non costituisce un riesame',async t => {
  const b = await avvia(t);
  await privato(b);
  for (const delta of [{ window_id: 0 },{ pid: 0 },{ app_name: 'altro.exe' },{ elements: [] }]) {
    b.duranteLettura = () => ({ ok: true, dati: { window_title: 'Blocco note', app_name: b.w.app_name,
      elements: [{ role: 'Button', label: 'Ok' }], ...delta } });
    await assert.rejects(b.cmd('return'),{ status: 409 });
    assert.equal(b.stato().phase,'private');
  }
});

test('CU-HAND-07c · dopo il passaggio anche il pagamento sotto tetto richiede un sì nuovo',async () => {
  const s = { frenoArmato: true, dominio: 'negozio.example', titolo: 'Cassa', finestra: { x: 0, y: 0, w: 800, h: 600 },
    elementi: [{ ref: 'p', ruolo: 'pulsante', nome: 'Paga ora', rettangolo: { x: 50, y: 50, w: 40, h: 20 } },
      { ruolo: 'testo', nome: 'Totale 30,00 €' }, { ruolo: 'voce', nome: 'Visa •••• 4242' }] };
  let mano = false, n = 0, domande = 0, invii = 0;
  await eseguiCompito({ testoDellaPersona: 'compra fino a 50 €', piano: { domini: [s.dominio], app: [] }, politica: POLITICHE.pcNormale,
    porte: { privateHandoff: true, guarda: () => s,
      chiedi() { if (++n === 1) mano = true; return n > 2 ? { fine: { riuscito: true } } : { azioni: [{ tipo: 'premi', ref: 'p' }] }; },
      bersaglio: () => s.elementi[0], chiediPersona() { domande++; return 'annulla'; },
      fermato: () => mano ? 'mano-della-persona' : null, manoFisica: () => mano, attendiRipresa() { mano = false; return true; },
      agisci() { invii++; return { esito: 'confermata' }; }, adesso: Date.now, emetti() {}, motoRidotto: () => true } });
  assert.equal(invii,0);
  assert.equal(domande,1);
});

test('CU-HAND-07d · barra, POST autenticato, ospite e ricarica al riesame',async t => {
  const { conEsperienza } = await import('../src/computer-use/esperienza-http.mjs');
  const { creaChiamataInterna } = await import('../src/remoto/chiamata-interna.mjs');
  const { valoreDelCookie } = await import('../src/gettone.mjs');
  const { documento, clic } = await import('../frontend/tests/unit/aiuto-dom-blocchi.mjs');
  const { montaBarra } = await import('../frontend/src/components/computer-use/barra-supervisione.js');
  const token = 'c'.repeat(64), revisioni = [], comandi = [], finestre = [];
  let chiama, doc;
  const win = { crypto: globalThis.crypto, open: u => finestre.push(u), fetch: async (percorso, opts) => {
    const corpo = JSON.parse(opts.body);
    const r = await chiama({ metodo: 'POST', percorso, corpo });
    comandi.push([corpo.action,r.stato]);
    return { ok: r.stato === 200, json: () => ({ data: r.dati }) };
  } };
  function monta() { doc = documento(); doc.documentElement = doc.createElement('html'); montaBarra(doc,win); }
  function mostra(stato) { revisioni.push(win.talosHud({ tipo: 'cu-hud', stato })); }
  monta();
  const b = await avvia(t,{ mostra });
  chiama = creaChiamataInterna({ porta: 53601, gettone: valoreDelCookie(token),
    httpApp: conEsperienza(() => assert.fail('fuori rotta'),{ token, esp: b.esp, supervisione: b.supervisione }) });
  const azione = async a => {
    const k = comandi.length;
    clic(doc.body.querySelector('[data-a="' + a + '"]'));
    await finche(() => comandi.length > k,a);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(comandi[k],[a,200]);
  };
  await azione('take');
  await finche(() => b.stato()?.canReturn,'restituzione');
  await azione('return');
  monta();
  const r = await chiama({ metodo: 'GET', percorso: '/api/v1/computer-use/supervision?sessionId=s' });
  assert.equal(r.dati.phase,'review');
  mostra(r.dati);
  assert.equal(b.modelli.length,1);
  await azione('resumeHandoff');
  await b.risultato;
  assert.equal(b.modelli.length,2);
  assert.ok(revisioni.every(Boolean));
  assert.deepEqual(finestre,Array(3).fill('talos-bolla:rilascia'));
});

test('CU-HAND-09c · marcatore comparso in privato, nessuna lettura nemmeno dopo restituzione esplicita',async t => {
  const b = await avvia(t);
  await privato(b);
  const n = b.chiamate.length;
  assert.ok(b.porte.registroConsegna.prenota());
  await assert.rejects(b.cmd('return'),{ status: 409 });
  assert.equal(b.chiamate.length,n);
  assert.ok(b.porte.registroConsegna.pendente());
});

test('CU-HAND-09e · in privato la barra ritira la restituzione se la consegna diventa incerta', async t => {
  const stati = [];
  const b = await avvia(t, { mostra: s => stati.push(s) });
  await privato(b);
  assert.equal(stati.at(-1).canReturn, true);
  assert.ok(b.porte.registroConsegna.prenota());
  await assert.rejects(b.cmd('return'), { status: 409 });
  const ultimo = stati.at(-1);
  assert.equal(ultimo.error, 'blocked');
  assert.equal(ultimo.canReturn, false);
  assert.equal(ultimo.phase, 'private');
  assert.equal(ultimo.capture, false);
  assert.deepEqual(b.input, []);
});

test('CU-HAND-09f · riconciliare la consegna dopo la presa non riabilita una restituzione bloccata', async t => {
  const b = await avvia(t);
  const registro = b.porte.registroConsegna;
  assert.ok(registro.prenota());
  await b.cmd('take');
  await finche(() => b.stato()?.error === 'blocked', 'presa con consegna pendente');
  assert.equal(b.stato().canReturn, false);
  const prima = b.chiamate.length;
  assert.ok(await registro.riconcilia(async () => true));
  assert.equal(registro.pendente(), false);
  await assert.rejects(b.cmd('return'), { status: 409 });
  await assert.rejects(b.cmd('resumeHandoff'), { status: 409 });
  assert.equal(b.chiamate.length, prima);
  assert.equal(b.stato().phase, 'private');
  assert.equal(b.modelli.length, 1);
  assert.deepEqual(b.input, []);
});

test('CU-HAND-02b · un riavvio del solo aiutante finto non ridisegna il vecchio punto', async t => {
  const exe = fileURLToPath(new URL('./fixtures/aiutante-mcp-finto.mjs',import.meta.url));
  const improntaAttesa = createHash('sha256').update(readFileSync(exe)).digest('hex');
  const ambiente = { ...process.env, TALOS_SEGNO_ACCESO: '1' }, messaggi = [];
  const a = creaAiutanteMcp({ exe, improntaAttesa, ambiente, registro() {}, avvia(file,args,opts) {
    assert.equal(file,exe);
    const f = spawn(process.execPath,[exe,...args],opts);
    const scrivi = f.stdin.write.bind(f.stdin);
    f.stdin.write = (riga,...resto) => { messaggi.push(JSON.parse(riga)); return scrivi(riga,...resto); };
    return f;
  } });
  t.after(() => a.chiudiPerSempre());
  assert.equal((await a.apri()).ok,true);
  t.after(a.compito());
  a.puntoNoto({ x: 556, y: 145 });
  a.dimenticaPunto?.();
  delete ambiente.TALOS_SEGNO_ACCESO;
  a.segnoCambiato();
  assert.equal((await a.chiama('eco')).ok,true);
  assert.equal(messaggi.filter(m => m.method === 'initialize').length,2);
  assert.deepEqual(messaggi.filter(m => m.method === 'tools/call').map(m => m.params.name),['eco']);
});
test('CU-HAND-02c · il punto dell’aiutante è ritirato già durante il volo', async t => {
  const b = await avvia(t,{ volo: true });
  await finche(() => b.eventi.some(e => e.nome === EVENTI.annuncio),'annuncio');
  assert.equal(b.punto,null);
});
test('CU-HAND-06d · aiutante spento dalla cancellazione, riapertura solo al rientro', async t => {
  const b = await avvia(t);
  await privato(b);
  b.vivo = false;
  await b.cmd('return');
  assert.equal(b.stato().phase,'review');
  assert.equal(b.vivo,true);
  assert.deepEqual(b.input,[]);
});

test('CU-HAND-09d · segnalare la consegna incerta anche se compare a carta già aperta',async t => {
  const b = await avvia(t);
  await privato(b);
  await b.cmd('return');
  assert.ok(b.porte.registroConsegna.prenota());
  await assert.rejects(b.cmd('resumeHandoff'),{ status: 409 });
  assert.equal(b.stato().error,'blocked');
  assert.equal(b.stato().canReturn,false);
  assert.equal(b.stato().review,null);
});
