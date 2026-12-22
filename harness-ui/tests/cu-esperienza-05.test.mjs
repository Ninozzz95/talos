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

const flags = { approvedExperience: true, permissionCenter: true, floatingBar: true, privateHandoff: true, liveSteering: true };
const ids = { sessionId: 's', runId: 'r', toolCallId: 't' };
const premi = { type: 'press', ref: 'e1' };
const lotto = { actions: [premi,premi] };
const fine = { done: { success: true, note: 'Fine' } };
const risposta = dati => ({ testo: JSON.stringify(dati) });
const frase = 'No, disattiva Zoom';
const zoom = selected => ({ role: 'CheckBox', label: 'Zoom', selected, element_index: 2 });
const originale = 'Apri Blocco note e attiva Zoom';
async function finche(fn, msg) {
  for (let i = 0; i < 180; i++) { if (fn()) return; await pausa(5); }
  assert.fail(msg);
}

// Dalla supervisione reale al ciclo e al controllo immediatamente prima
// della consegna. L'orologio, il fornitore e tutto il PC sono simulati.
async function avvia(t, op = {}) {
  const segnale = new AbortController();
  const attesa = Promise.withResolvers();
  const w = { pid: 4200, window_id: 300, title: 'Prova', app_name: op.web ? 'chrome.exe' : 'Notepad.exe',
    is_on_screen: true, minimized: false, z_index: 2, bounds: { x: 0, y: 0, width: 1200, height: 800 } };
  const b = { w, attesa, segnale, revision: 1, ora: 0, eventi: [], modelli: [], letture: [], input: [], chiamate: [], punti: [],
    elementi: [zoom(false)], url: 'https://sonora.example/cart', coda: [], stati: [] };
  b.coperta = op.coperta;
  const s = creaSupervisione({
    esp: { attiva: () => true, leggi: () => ({ ...flags, liveSteering: op.flag ?? true, revision: b.revision }) },
    registro: { generazione: () => 1 }, modello: () => 'm', acceso: () => true, prepara: async () => ({ ready: true }),
    pendente: () => b.pendente,
    rispondi(_,id,r) {
      if (b.pendente?.requestId !== id) return { ok: false };
      b.pendente.resolve(r);
      b.pendente = null;
      return { ok: true };
    },
    richiedi: async (a,v) => {
      if (a === 'stato') b.stati.push(v);
      return { ok: true, at: Date.now(), epoch: 1, fuoco: false, zone: [{ x: 700, y: 120, w: 480, h: 220 }] };
    },
    ferma() { segnale.abort(); return true; },
  });
  const aiutante = { apri: async () => ({ ok: true }), stato: () => ({ vivo: true }),
    puntoNoto(p) { b.punti.push(p); b.punto = p; },
    dimenticaPunto() { b.punto = null; },
    async chiama(n,args,signal,controlla) {
      b.chiamate.push(n);
      if (n === 'debug_window_info') return { ok: true, dati: { exe_path: 'C:/Prova/' + w.app_name } };
      if (n === 'list_windows') return { ok: true, dati: { windows: b.coperta ?
        [{ ...w, pid: 4500, window_id: 301, z_index: 5, app_name: 'altro.exe' },w] : [w] } };
      if (n === 'get_window_state') {
        b.letture.push(args);
        const elements = [{ role: 'Button', label: 'Avanti', element_token: 'a', element_index: 1, in_web_content: !!op.web,
          frame: { x: 120, y: 100, w: 120, h: 60 } },...b.elementi];
        if (op.web) elements.push({ role: 'Edit', label: 'Address and search bar', value: b.url,
          element_index: 3, offscreen: !!b.nascosta });
        const r = { ok: true, dati: { app_name: w.app_name, window_title: w.title, window_bounds: w.bounds, elements },
          ...(args.include_screenshot && { immagine: { mime: 'image/png', base64: 'YWJj' } }) };
        return b.leggi?.(args,signal,r) ?? r;
      }
      if (n === 'bring_to_front') { b.coperta = false; return { ok: true, dati: { landed_on_target: true } }; }
      op.primaInvio?.(b);
      if (controlla && !await controlla()) return { ok: false, errore: 'aborted', dispatched: false };
      b.input.push([n,args.window_id]);
      return op.azione?.(b) ?? { ok: true, dati: { effect: 'confirmed' } };
    } };
  const host = creaOspiteComputerUse({ aiutante, attesaVerifica: [1], leggiFile: () => null, sensoreInput: sensoreSimulato(t),
    sottosistemaGrafico: () => true, browserDiWindows: () => new Set(),
    esegui(p) {
      p.porte.adesso = () => b.ora;
      b.porte = p.porte;
      op.configura?.(p,b);
      return eseguiCompito(p);
    } });
  let numero = 0;
  b.supervisione = s;
  b.stato = () => s.istantanea();
  b.cmd = (action,payload = {},extra = {}) => s.comanda({ ...ids, expectedRevision: b.stato()?.revision ?? 0,
    commandId: 'c'+(++numero), action, payload, ...extra });
  b.correggi = (text = frase) => b.cmd('correct',{ text });
  b.risultato = s.avvolgi(host)('computer_use',{ task: op.web ? 'Chrome' : 'Blocco note', apps: op.apps },{
    toolCallId: 't', segnale: segnale.signal, livelloAccesso: op.apps ? 'su-richiesta' : 'accesso-pieno', sessione: {
      sessionId: 's', giroId: 'r', lingua: 'it', motoRidotto: !op.volo,
      testoDellaPersona: op.testo ?? (op.web ? 'Aggiungi 1 Aria al carrello su sonora.example con spedizione express' : originale),
      messaggiDellaPersona: () => b.coda,
      emetti(nome,d) { b.eventi.push({ nome,...d }); op.evento?.(b,nome,d); },
      chiediDomanda(q) {
        if (op.apps && !b.domanda) {
          b.pendente = { tipo: 'domanda', toolCallId: 't', requestId: 'inizio', ...Promise.withResolvers() };
          b.domanda = q;
          return b.pendente.promise;
        }
        b.domanda = q;
        return op.domanda?.(q) ?? { status: 'cancelled' };
      },
      ritiraDomanda() { b.ritirata = true; },
      chiediModello(p) {
        b.modelli.push(p);
        if (b.modelli.length === 1) return op.primo?.(p.segnale) ?? attesa.promise;
        return risposta(op.dopo?.(b) ?? fine);
      },
    } });
  t.after(async () => { segnale.abort(); attesa.resolve(risposta(fine)); await b.risultato; });
  if (op.apps) {
    await finche(() => b.stato()?.phase === 'consent','carta iniziale');
    b.carta = b.stato().card;
    await b.cmd('once',{ requestId: 'inizio' });
  }
  await finche(() => b.modelli.length || (op.coperta && b.stato()?.phase === 'recovery'),'prima richiesta');
  return b;
}

test('CU-STEER-01 · v1 OFF, dipendenze, ricarica e payload', async t => {
  let file;
  const banco = () => creaEsperienza({ file: 'f', custode: { custodisce: () => true, testo: () => file, scrivi: (_,v) => { file = v; } } });
  const a = banco();
  assert.equal(a.leggi().liveSteering,false);
  await assert.rejects(a.scrivi({ ...flags, expectedRevision: 0, liveSteering: 1 }),{ status: 400 });
  for (const k of Object.keys(flags)) {
    await a.scrivi({ ...flags, expectedRevision: a.leggi().revision, [k]: false });
    assert.equal(banco().leggi().liveSteering,false,k);
  }
  await a.scrivi({ ...flags, expectedRevision: a.leggi().revision });
  assert.equal(banco().leggi().liveSteering,true);
  const b = await avvia(t,{ flag: false });
  await assert.rejects(b.correggi(),{ status: 409 });
  assert.equal(b.modelli[0].segnale.aborted,false);
});

test('CU-STEER-02 · ricevuta legata alla revisione, comando unico e vincoli persistenti', async t => {
  const b = await avvia(t,{ dopo: b => b.modelli.length === 2 ? { actions: [premi] } : fine });
  const prima = b.stato().revision;
  for (const text of ['', ' ', '\n', 'x'.repeat(181), false]) await assert.rejects(b.correggi(text),{ status: 400 });
  const r = await b.correggi();
  assert.equal(r.status,'applied');
  assert.ok(r.revision > prima);
  const ricevuta = b.stato().receipt;
  assert.deepEqual(ricevuta,{ commandId: r.commandId, revision: r.revision, text: frase });
  const eventi = b.eventi.filter(e => e.commandId === r.commandId);
  assert.deepEqual(eventi.map(e => [e.status,e.revision]),[['accepted',r.revision],['applied',r.revision]]);
  assert.ok(!JSON.stringify(eventi).includes(frase));
  for (const extra of [{ commandId: r.commandId },{ expectedRevision: prima },{ runId: 'altro' }])
    await assert.rejects(b.cmd('correct',{ text: frase },extra),{ status: 409 });
  assert.equal((await b.risultato).outcome,'completed-verified');
  assert.equal(b.modelli.length,3);
  for (const m of b.modelli.slice(1)) {
    const testo = JSON.stringify(m.contenuto);
    assert.ok(testo.includes(originale) && testo.includes(frase));
  }
});

test('CU-STEER-03 · ambiguità sospende anche dopo resume finché arriva una correzione chiara', async t => {
  const b = await avvia(t);
  await b.correggi('Forse la seconda');
  assert.equal(b.stato().phase,'paused');
  assert.equal(b.stato().clarify,true);
  await assert.rejects(b.cmd('resume'),{ status: 409 });
  b.attesa.resolve(risposta(lotto));
  await pausa(120);
  assert.equal(b.modelli.length,1);
  assert.deepEqual(b.input,[]);
  await b.correggi();
  assert.equal((await b.risultato).outcome,'completed-verified');
});

test('CU-STEER-04 · pausa esclude il tempo inattivo, ripresa con lettura nuova', async t => {
  const b = await avvia(t);
  b.ora = 5000;
  await b.cmd('pause');
  b.ora += 600000;
  b.attesa.resolve(risposta(lotto));
  await pausa(100);
  assert.equal(b.stato().elapsedMs,5000);
  assert.deepEqual(b.input,[]);
  const prima = b.letture.length;
  await b.cmd('resume');
  await finche(() => b.modelli.length === 2,'ripresa');
  assert.ok(b.letture.length > prima);
  assert.equal((await b.risultato).outcome,'incomplete');
});

test('CU-STEER-04f · la pausa in volo cancella il punto già noto all’aiutante',async t => {
  const b = await avvia(t,{ volo:true, evento(b,n) {
    if (n === EVENTI.annuncio) {
      b.prima = b.stato().punto;
      b.pausa = b.cmd('pause');
    }
  } });
  b.attesa.resolve(risposta(lotto));
  await finche(() => b.pausa,'pausa durante il volo');
  await b.pausa;
  assert.ok(b.prima);
  assert.deepEqual(b.punti,[b.prima]);
  assert.equal(b.stato().phase,'paused');
  assert.equal(b.stato().punto,undefined);
  assert.equal(b.punto,null);
  await b.cmd('stop');
  await b.risultato;
  assert.deepEqual(b.input,[]);
});

test('CU-STEER-04g · un annuncio tardivo in pausa non raggiunge l’aiutante e non riaccende il segno',async t => {
  const b = await avvia(t,{ evento(b,n,d) {
    // Pausa tra l'intenzione di premere e il successivo annuncio del punto.
    if (n === EVENTI.passo && d.fase === 'annuncio') b.pausa = b.cmd('pause');
    if (n === EVENTI.annuncio) b.tardivo = { fase:b.stato().phase,punto:d.punto };
  } });
  b.attesa.resolve(risposta(lotto));
  await finche(() => b.tardivo,'annuncio successivo alla pausa');
  await b.pausa;
  assert.equal(b.tardivo.fase,'paused');
  assert.ok(b.tardivo.punto);
  assert.deepEqual(b.punti,[]);
  assert.ok(!b.stato().punto && !b.stato().target);
  assert.ok(b.stati.some(s => s.phase === 'paused'));
  assert.ok(b.stati.filter(s => s.phase === 'paused').every(s => !s.punto && !s.bersaglio));
  await b.cmd('stop');
  await b.risultato;
  assert.deepEqual(b.input,[]);
});

test('CU-STEER-05 · AbortError del fornitore prima della consegna nello stesso turno', async t => {
  const rete = new EventEmitter();
  let richiesta;
  const b = await avvia(t,{ primo(signal) { return richiesta = once(rete,'risposta',{ signal }).then(([r]) => r); } });
  const atteso = assert.rejects(richiesta,{ name: 'AbortError' });
  const cmd = b.correggi();
  rete.emit('risposta',risposta(lotto));
  await atteso;
  await cmd;
  assert.equal((await b.risultato).outcome,'completed-verified');
  assert.deepEqual(b.input,[]);
});

test('CU-STEER-06 · in volo annulla il bersaglio e registra lo scarto del resto del lotto', async t => {
  const b = await avvia(t,{ volo: true, evento(b,n) {
    if (n === EVENTI.annuncio && !b.cmdVolo) b.cmdVolo = b.correggi().catch(() => null);
  } });
  b.attesa.resolve(risposta(lotto));
  await finche(() => b.cmdVolo,'volo');
  assert.ok(await b.cmdVolo);
  assert.ok(!b.stato()?.punto && !b.stato()?.target);
  assert.equal((await b.risultato).outcome,'completed-verified');
  assert.deepEqual(b.input,[]);
  assert.equal(JSON.stringify(b.modelli[1].contenuto).split('non-eseguita').length-1,2);
});

test('CU-STEER-07 · il sì iniziale non autorizza un invio dopo una correzione', async () => {
  const app = 'posta', p = { ref: 'p', ruolo: 'pulsante', nome: 'Invia', rettangolo: { x: 50, y: 50, w: 40, h: 20 } };
  let revisione = 0, richieste = 0, invii = 0, domande = 0;
  await eseguiCompito({ testoDellaPersona: 'manda il report a Marco Rossi', piano: { app: [app], domini: [] },
    politica: POLITICHE.pcNormale, valuta: () => ({ decisione: 'chiedi', protezione: 'invio', motivo: 'invio' }),
    porte: { privateHandoff: true, liveSteering: true, consensoDelCompito: () => 'si',
      guarda: () => ({ frenoArmato: true, app, titolo: 'Marco Rossi', finestra: { x: 0, y: 0, w: 800, h: 600 },
        elementi: [p,{ ref: 'h', ruolo: 'intestazione', nome: 'Marco Rossi' }] }),
      revisione: () => revisione, correzione: () => 'manda il report a Marco Rossi',
      chiedi() { if (++richieste === 1) revisione++; return richieste > 2 ? { fine: { riuscito: true } } : { azioni: [{ tipo: 'premi', ref: 'p' }] }; },
      bersaglio: () => p, chiediPersona() { domande++; return 'annulla'; },
      agisci() { invii++; return { esito: 'confermata' }; }, motoRidotto: () => true } });
  assert.equal(invii,0);
  assert.equal(domande,1);
});

test('CU-STEER-08 · verifica in corso, non perdere il testo originale cambiando Zoom', async t => {
  const b = await avvia(t,{ testo: 'Apri Blocco note e scrivi «ciao» e attiva Zoom' });
  b.elementi = [zoom(false),{ role: 'Document', value: 'diverso', element_index: 4 }];
  b.leggi = a => { if (!a.include_screenshot && !b.corretto) b.corretto = b.correggi().catch(() => null); };
  b.attesa.resolve(risposta(fine));
  const r = await b.risultato;
  assert.ok(await b.corretto);
  assert.equal(b.modelli.length,2);
  assert.equal(r.outcome,'incomplete');
});

test('CU-STEER-08b · correzione dalla chat, stesso prodotto, quantità, sito e nuova spedizione', async t => {
  const b = await avvia(t,{ web: true });
  b.elementi = ['Carrello','1 × Aria','Consegna standard'].map((label,i) => ({ role: 'Text', label, element_index: 4+i, in_web_content: true }));
  b.coda.push({ id: 'm', testo: 'Solo consegna standard, niente extra.' });
  b.attesa.resolve(risposta(lotto));
  assert.equal((await b.risultato).outcome,'completed-verified');
  assert.deepEqual(b.input,[]);
  assert.ok(b.stati.some(s => s.receipt?.text === b.coda[0].testo));
});

async function guasto(b,issue) {
  await finche(() => b.stato()?.phase === 'recovery','atteso recupero '+issue);
  assert.equal(b.stato().issue,issue);
  assert.ok(!b.stato().punto && !b.stato().target);
  assert.equal(b.stato().checked,false);
}
async function coperta(t, tardi = false) {
  const b = await avvia(t,{ primaInvio(b) { if (tardi) b.coperta = true; } });
  if (!tardi) b.coperta = true;
  b.attesa.resolve(risposta(lotto));
  await guasto(b,'window');
  return b;
}
test('CU-REC-01 · finestra davanti, neppure in accesso pieno si riporta davanti il bersaglio', async t => {
  const b = await coperta(t);
  const lette = b.letture.length;
  await assert.rejects(b.cmd('resume'),{ status: 409 });
  await assert.rejects(b.cmd('recheck'),{ status: 409 });
  assert.equal(b.letture.length,lette);
  assert.equal(b.chiamate.includes('bring_to_front'),false);
  assert.deepEqual(b.input,[]);
  await b.cmd('closeBlocked');
  assert.equal((await b.risultato).outcome,'blocked');
});
test('CU-REC-02 · intrusione al controllo finale, ricontrollo e Continua non riproducono il clic', async t => {
  const b = await coperta(t,true);
  b.coperta = false;
  const n = b.letture.length;
  await b.cmd('recheck');
  assert.equal(b.stato().checked,true);
  assert.equal(b.modelli.length,1);
  assert.equal(b.letture.length,n+1);
  assert.equal(b.letture.at(-1).include_screenshot,false);
  await b.cmd('resume');
  assert.equal((await b.risultato).outcome,'incomplete');
  assert.equal(b.modelli.length,2);
  assert.deepEqual(b.input,[]);
});

test('CU-REC-02b · la finestra perde il primo piano durante la lettura del ricontrollo',async t => {
  const b = await coperta(t);
  b.coperta = false;
  const n = b.letture.length;
  b.leggi = () => { b.coperta = true; };
  await assert.rejects(b.cmd('recheck'),{ status:409 });
  assert.equal(b.letture.length,n+1);
  assert.equal(b.stato().checked,false);
  await assert.rejects(b.cmd('resume'),{ status:409 });
  assert.equal(b.modelli.length,1);
  b.leggi = null;
  b.coperta = false;
  await b.cmd('recheck');
  assert.equal(b.stato().checked,true);
  assert.equal(b.letture.length,n+2);
  await b.cmd('resume');
  await b.risultato;
  assert.equal(b.modelli.length,2);
  assert.deepEqual(b.input,[]);
});

test('CU-REC-02c · una correzione in chat interrompe la rilettura ancora pendente',async t => {
  const b = await coperta(t);
  b.coperta = false;
  const attesa = Promise.withResolvers();
  let segnale, dati;
  b.leggi = (_,s,r) => { segnale = s; dati = r; return attesa.promise; };
  const rifiuto = assert.rejects(b.cmd('recheck'),{ status:409 });
  await finche(() => segnale,'lettura avviata');
  assert.equal(segnale.aborted,false);
  b.coda.push({ id:'nuova',testo:frase });
  await finche(() => b.stato()?.receipt?.commandId === 'nuova','ricevuta durante la lettura');
  const interrotta = segnale.aborted;
  attesa.resolve(dati);
  await rifiuto;
  assert.equal(interrotta,true,'abort prima della risposta tardiva');
  assert.equal(b.stato().checked,false);
  await assert.rejects(b.cmd('resume'),{ status:409 });
  await b.cmd('stop');
  await b.risultato;
  assert.deepEqual(b.input,[]);
});

async function inefficace(t) {
  // Un premi chiude il lotto anche quando riesce. Il secondo clic
  // proviene dal piano successivo, il terzo va scartato.
  const b = await avvia(t,{ azione: b => ({ ok: true, dati: b.input.length === 1 ? { effect: 'confirmed' } : {} }),
    dopo: b => b.modelli.length === 2 ? lotto : fine });
  b.attesa.resolve(risposta({ actions: [premi,premi,premi] }));
  await guasto(b,'noEffect');
  return b;
}
test('CU-REC-03 · niente terzo tentativo dopo un clic senza effetto', async t => {
  const b = await inefficace(t);
  assert.equal(b.input.length,2);
  assert.equal(b.modelli.length,2);
  await assert.rejects(b.cmd('extendTime'),{ status: 409 });
  await b.cmd('stop');
  assert.equal((await b.risultato).outcome,'cancelled');
});
test('CU-REC-04 · solo il passo verificato resta al ricontrollo e nella pianificazione', async t => {
  const b = await inefficace(t);
  assert.equal(b.stato().verified,1);
  await b.cmd('recheck');
  assert.equal(b.stato().verified,1);
  assert.equal(b.stato().checked,true);
  await b.cmd('resume');
  await b.risultato;
  assert.equal(b.input.length,2);
  assert.match(JSON.stringify(b.modelli[2].contenuto),/confermata/u);
});

async function limite(t) {
  const b = await avvia(t);
  assert.equal(b.stato().limitMs,120000);
  b.ora = 120000;
  b.attesa.resolve(risposta(lotto));
  await guasto(b,'limit');
  return b;
}
test('CU-REC-05 · nessuna estensione da resume, recheck, payload o revisione vecchia', async t => {
  const b = await limite(t);
  for (const action of ['resume','recheck']) await assert.rejects(b.cmd(action),{ status: 409 });
  await assert.rejects(b.cmd('extendTime',{ ms: 600000 }),{ status: 400 });
  await assert.rejects(b.cmd('extendTime',{},{ expectedRevision: 0 }),{ status: 409 });
  b.ora += 360000;
  await pausa(110);
  assert.equal(b.stato().limitMs,120000);
  assert.equal(b.stato().elapsedMs,120000);
  assert.equal(b.modelli.length,1);
  assert.deepEqual(b.input,[]);
});
test('CU-REC-06 · Continua concede 120 s esatti e richiede un altro sì alla nuova scadenza', async t => {
  const b = await avvia(t,{ dopo(b) {
    if (b.modelli.length === 2) { b.ora = 239999; return { actions: [premi] }; }
    b.ora = 240000;
    return lotto;
  } });
  b.ora = 120000;
  b.attesa.resolve(risposta(lotto));
  await guasto(b,'limit');
  const r = await b.cmd('extendTime');
  await finche(() => b.modelli.length >= 3,'nuovo piano dopo il sì');
  await guasto(b,'limit');
  assert.equal(b.input.length,1);
  assert.equal(b.stato().limitMs,240000);
  await assert.rejects(b.cmd('extendTime',{},{ commandId: r.commandId }),{ status: 409 });
});

async function origine(t) {
  const b = await avvia(t,{ web: true });
  assert.ok(b.stato().origin);
  b.url = '';
  b.attesa.resolve(risposta(lotto));
  await guasto(b,'origin');
  return b;
}
test('CU-REC-07 · nessuna origine dalla cache o da un indirizzo nascosto', async t => {
  const b = await origine(t);
  assert.equal(b.stato().origin,null);
  await assert.rejects(b.cmd('recheck'),{ status: 409 });
  b.url = 'https://sonora.example';
  b.nascosta = true;
  await assert.rejects(b.cmd('recheck'),{ status: 409 });
  assert.equal(b.stato().origin,null);
  assert.equal(b.stato().checked,false);
  assert.deepEqual(b.input,[]);
});
test('CU-REC-08 · ricontrollo legge solo origine fresca, nuova perdita prima di Continua', async t => {
  const b = await origine(t);
  b.url = 'https://sonora.example:443/segreto';
  await b.cmd('recheck');
  assert.equal(b.stato().origin,'https://sonora.example');
  assert.equal(b.stato().checked,true);
  b.url = '';
  await b.cmd('resume');
  await guasto(b,'origin');
  assert.equal(b.stato().origin,null);
  assert.equal(b.modelli.length,1);
  assert.deepEqual(b.input,[]);
});
test('CU-REC-09 · Stop con revisione vecchia interrompe anche un ricontrollo pendente', async t => {
  const b = await coperta(t);
  b.coperta = false;
  const tardiva = Promise.withResolvers();
  let signal;
  b.leggi = (_,s) => { signal = s; return tardiva.promise; };
  const lettura = b.cmd('recheck');
  const rifiuto = assert.rejects(lettura,{ status: 409 });
  await finche(() => signal,'rilettura');
  await assert.doesNotReject(b.cmd('stop',{},{ expectedRevision: 0 }));
  assert.equal(signal.aborted,true);
  tardiva.resolve(null);
  await rifiuto;
  assert.equal((await b.risultato).outcome,'cancelled');
  assert.deepEqual(b.input,[]);
});

test('CU-REC-07b · anche un’altra origine valida invalida il piano del browser',async t => {
  const b = await avvia(t,{ web:true });
  b.url = 'https://altro.example/prodotto';
  b.attesa.resolve(risposta(lotto));
  await guasto(b,'origin');
  assert.equal(b.stato().origin,null);
  assert.deepEqual(b.input,[]);
});

test('CU-REC-07c · neppure la lettura del ciclo fornisce un dominio memorizzato',async t => {
  const b = await avvia(t,{ web:true });
  b.url = '';
  const letta = await b.porte.guarda();
  assert.equal(letta.origineFresca,null);
  assert.equal(Object.hasOwn(letta,'dominio'),false);
  assert.equal(Object.hasOwn(letta,'origine'),false);
  await b.cmd('stop');
});

test('CU-STEER-07b · una carta pendente viene ritirata senza aspettare la risposta vecchia',async t => {
  const tardiva = Promise.withResolvers();
  const b = await avvia(t,{ domanda: () => tardiva.promise });
  b.attesa.resolve(risposta({ actions:[{ type:'ask_person', reason:'Completa il passaggio' },premi] }));
  await finche(() => b.domanda,'carta');
  await b.correggi();
  assert.equal(b.ritirata,true);
  await finche(() => b.modelli.length === 2,'nuovo piano senza attendere la carta vecchia');
  tardiva.resolve({ status:'answered',answers:{ computer_use: b.domanda[0].options[0].label } });
  assert.equal((await b.risultato).outcome,'completed-verified');
  assert.deepEqual(b.input,[]);
});

test('CU-STEER-07c · la guardia richiede un altro sì prima di agire',async () => {
  const app = 'it.esempio.conto', pulsante = { ref:'a',ruolo:'pulsante',nome:'Avanti' };
  let revisione = 0, richieste = 0;
  const ordine = [];
  await eseguiCompito({ testoDellaPersona:'vai avanti', piano:{ app:[app],domini:[] },
    guardia:{ accesa:true,appAggiunte:[app] }, politica:POLITICHE.pcAccessoPieno,
    porte:{ liveSteering:true, revisione:() => revisione, correzione:() => frase, motoRidotto:() => true,
      guarda: () => ({ frenoArmato:true,app,titolo:'Conto',elementi:[pulsante] }),
      chiedi() { return ++richieste <= 2 ? { azioni:[{ tipo:'premi',ref:'a' }] } : { fine:{ riuscito:true } }; },
      bersaglio:() => pulsante,
      chiediPersona(q) { ordine.push(q.motivo); return ordine.length === 1 ? 'si' : 'annulla'; },
      agisci() { ordine.push('input'); revisione++; return { esito:'confermata' }; } } });
  assert.deepEqual(ordine,['guardia','input','guardia']);
});

test('CU-STEER-07d · dopo la correzione anche sotto il tetto serve un nuovo sì al pagamento',async () => {
  const paga = { ref:'p', ruolo:'pulsante', nome:'Paga ora', rettangolo:{ x:50,y:50,w:90,h:20 } };
  const cassa = { frenoArmato:true, dominio:'negozio.example', titolo:'Cassa', finestra:{ x:0,y:0,w:800,h:600 },
    elementi:[paga,{ ruolo:'testo',nome:'Totale 30,00 €' },{ ruolo:'voce',nome:'Visa •••• 4242' }] };
  for (const scelta of [null,'annulla','si']) {
    let revisione = 0, richieste = 0;
    const ordine = [];
    await eseguiCompito({ testoDellaPersona:'compra 1 cuffia su negozio.example con spedizione express fino a 50 €', politica:POLITICHE.pcNormale,
      piano:{ domini:[cassa.dominio],app:[] },
      porte:{ liveSteering:true, privateHandoff:true, guarda:() => cassa, bersaglio:() => paga, motoRidotto:() => true,
        revisione:() => revisione, correzione:() => 'Solo consegna standard, niente extra.',
        chiedi() {
          if (++richieste === 1 && scelta) revisione++;
          return richieste <= 1 + revisione ? { azioni:[{ tipo:'premi',ref:'p' }] } : { fine:{ riuscito:true } };
        },
        chiediPersona(q) { ordine.push([q.protezione,q.totale.importo,q.tetto.importo,scelta]); return scelta; },
        agisci() { ordine.push('pagamento'); return { esito:'confermata' }; } } });
    const carta = ['pagamento',30,50,scelta];
    if (!scelta) assert.deepEqual(ordine,['pagamento'],'senza correzione vale il tetto iniziale');
    else assert.deepEqual(ordine,scelta === 'si' ? [carta,'pagamento'] : [carta]);
  }
});

test('CU-STEER-07e · dopo la correzione restano solo app e domini del piano iniziale',async () => {
  const avanti = { ref:'a',ruolo:'pulsante',nome:'Avanti' };
  const base = { app:'chrome',dominio:'negozio.example' };
  const extra = { app:'edge',dominio:'consegna.example' };
  let revisione = 0, luogo = extra;
  const ordine = [];
  await eseguiCompito({ testoDellaPersona:'scegli la consegna', politica:POLITICHE.pcNormale,
    piano:{ app:[base.app],domini:[base.dominio] },
    porte:{ privateHandoff:true, liveSteering:true, revisione:() => revisione, correzione:() => 'Solo consegna standard',
      consensoDelCompito(q) {
        ordine.push(q.nuovo ?? 'piano');
        return revisione && q.nuovo?.app ? 'no' : 'si';
      },
      guarda:() => ({ frenoArmato:true,elementi:[avanti],...luogo }),
      chiedi:() => luogo ? { azioni:[{ tipo:'premi',ref:'a' }] } : { fine:{ riuscito:true } },
      bersaglio:() => avanti, motoRidotto:() => true,
      agisci() {
        ordine.push({ input:luogo });
        if (!revisione) { revisione++; luogo = base; }
        else luogo = luogo === base ? extra : null;
        return { esito:'confermata' };
      } } });
  const carte = [{ dominio:extra.dominio },{ app:extra.app }];
  assert.deepEqual(ordine,['piano',...carte,{ input:extra },{ input:base },...carte]);
});

test('CU-STEER-07f · il sì al programma sulla carta del giro scade con la correzione',async t => {
  const carte = [];
  const b = await avvia(t,{ testo:'Attiva Zoom', apps:[{ name:'Blocco note',exe:'Notepad.exe' }],
    evento(b,n,d) {
      if (n === EVENTI.passo && d.dispatch === 'verified' && !b.corretto) b.corretto = b.correggi();
    },
    dopo: b => b.modelli.length === 2 ? { actions:[premi] } : fine,
    domanda([q]) {
      carte.push(q.question);
      return { status:'answered',answers:{ computer_use:q.options.at(-1).label } };
    } });
  assert.match(b.carta.programmi,/notepad/iu);
  b.attesa.resolve(risposta({ actions:[premi] }));
  await b.risultato;
  assert.equal((await b.corretto)?.status,'applied');
  assert.equal(carte.length,1);
  assert.match(carte[0],/notepad/iu);
  assert.equal(b.input.length,1,'solo il clic prima della correzione');
});

test('CU-STEER-07g · ritirare una carta non è una risposta locale e la guardia torna prima del clic',async t => {
  const tardiva = Promise.withResolvers(), ordine = [];
  const chiedi = { actions:[{ type:'ask_person',reason:'Controlla la consegna' }] };
  let domande = 0;
  const b = await avvia(t,{ web:true,
    configura(p,b) {
      b.ora = 1000;
      p.guardia = { accesa:true,aggiunti:['sonora.example'] };
      const domanda = p.porte.chiediPersona;
      p.porte.chiediPersona = (q,s) => {
        if (q.motivo !== 'guardia') return domanda(q,s);
        ordine.push('guardia');
        return b.ritirata ? 'annulla' : 'si';
      };
      // Solo una risposta effettiva può chiedere alla porta locale di attestare la presenza.
      p.porte.rispostaSulloSchermo = () => { ordine.push('risposta locale'); return true; };
    },
    azione() { ordine.push('input'); return { ok:true,dati:{ effect:'confirmed' } }; },
    dopo: b => [chiedi,chiedi,{ actions:[premi] }][b.modelli.length-2] ?? fine,
    domanda([q]) {
      if (++domande === 2) { ordine.push('carta pendente'); return tardiva.promise; }
      return { status:'answered',answers:{ computer_use:q.options[0].label } };
    } });
  b.attesa.resolve(risposta({ actions:[premi] }));
  await finche(() => ordine.includes('carta pendente'),'seconda carta');
  b.ora += 5000;
  await b.correggi('Solo consegna standard');
  assert.equal(b.ritirata,true);
  tardiva.resolve({ status:'answered',answers:{ computer_use:b.domanda[0].options[0].label } });
  await b.risultato;
  assert.deepEqual(ordine,['guardia','input','risposta locale','carta pendente','guardia']);
  assert.equal(b.input.length,1);
});

test('CU-STEER-08c · correzione durante la verifica di un clic già consegnato',async t => {
  const b = await avvia(t,{ azione: () => ({ ok:true,dati:{} }) });
  b.leggi = a => {
    if (b.input.length && a.include_screenshot && !b.corretto) b.corretto = b.correggi().catch(() => null);
  };
  b.attesa.resolve(risposta(lotto));
  await finche(() => b.corretto,'verifica del primo input');
  assert.ok(await b.corretto);
  await finche(() => b.stati.some(s => s.receipt && s.delivered === true),'dichiarare la consegna nella ricevuta');
  assert.equal((await b.risultato).outcome,'completed-verified');
  assert.equal(b.input.length,1);
});

test('CU-REC-05b · la scadenza ferma il modello ancora in volo', async t => {
  const b = await avvia(t);
  b.ora = 120000;
  await guasto(b,'limit');
  assert.equal(b.modelli[0].segnale.aborted,true);
  await b.cmd('stop',{},{ expectedRevision:0 });
  assert.equal((await b.risultato).outcome,'cancelled');
});

test('CU-REC-09b · Stop scritto anche a revisione vecchia in pausa', async t => {
  const b = await avvia(t);
  await b.correggi('Pausa');
  assert.equal(b.stato().phase,'paused');
  await b.cmd('correct',{ text:'Interrompi!' },{ expectedRevision:0 });
  assert.equal((await b.risultato).outcome,'cancelled');
});

test('CU-STEER-04d · compositore, HTTP locale, refuso, ricarica, chiarimento e Riprendi esplicito',async t => {
  const { conEsperienza } = await import('../src/computer-use/esperienza-http.mjs');
  const { creaChiamataInterna } = await import('../src/remoto/chiamata-interna.mjs');
  const { valoreDelCookie } = await import('../src/gettone.mjs');
  const { documento,clic } = await import('../frontend/tests/unit/aiuto-dom-blocchi.mjs');
  const { montaBarra } = await import('../frontend/src/components/computer-use/barra-supervisione.js');
  const { impostaLingua } = await import('../frontend/src/components/lingua.js');
  impostaLingua('it');
  const b = await avvia(t,{ web:true,testo:'Apri Chrome su https://sonora.example e scegli la consegna, senza pagare' });
  const token = 'b'.repeat(64), out = [];
  const chiama = creaChiamataInterna({ porta:53601,gettone:valoreDelCookie(token),
    httpApp:conEsperienza(() => assert.fail('rotta inattesa'),{ token,esp:{ attiva:() => true },supervisione:b.supervisione }) });
  async function monta() {
    const doc = documento();
    doc.documentElement = doc.createElement('html');
    const win = { crypto:globalThis.crypto,open() {},async fetch(percorso,opts) {
      const r = await chiama({ metodo:'POST',percorso,corpo:JSON.parse(opts.body) });
      out.push(r.dati);
      return { ok:r.stato === 200,json:() => ({ data:r.dati }) };
    } };
    montaBarra(doc,win);
    const r = await chiama({ metodo:'GET',percorso:'/api/v1/computer-use/supervision?sessionId=s' });
    assert.ok(win.talosHud({ tipo:'cu-hud',stato:r.dati }));
    return doc;
  }
  async function invia(doc,testo) {
    const campo = doc.body.querySelector('input'), n = out.length;
    campo.value = testo;
    campo.dispatchEvent(new Event('input'));
    assert.equal(out.length,n);
    clic(doc.body.querySelector('[data-a="submit"]'));
    await finche(() => out.length > n,'risposta della supervisione');
    assert.equal(campo.value,'');
  }
  await invia(await monta(),'Pausa');
  assert.equal(b.stato().phase,'paused');
  await invia(await monta(),'Forse la secnda');
  const doc = await monta();
  assert.match(doc.body.textContent,/Ricevuto.*Forse la secnda/u);
  await invia(doc,'Solo consegna standard, niente extra.');
  await pausa(110);
  assert.equal(b.stato()?.phase,'paused','il chiarimento non revoca la pausa esplicita');
  assert.equal(b.modelli.length,1);
  const ancora = await monta();
  clic(ancora.body.querySelector('[data-a="pause"]'));
  await finche(() => b.modelli.length === 2,'nuovo piano dopo Riprendi');
  const prompt = JSON.stringify(b.modelli[1].contenuto);
  assert.ok(prompt.includes('https://sonora.example') && prompt.includes('senza pagare') && prompt.includes('Solo consegna standard'));
  assert.ok(!prompt.includes('secnda'));
  assert.deepEqual(b.input,[]);
});

test('CU-REC-01b · primo piano già perso al primo sguardo, zero letture fino al ricontrollo',async t => {
  const b = await avvia(t,{ coperta:true });
  assert.equal(b.modelli.length,0);
  assert.equal(b.letture.length,0);
  await guasto(b,'window');
  b.coperta = false;
  await b.cmd('recheck');
  assert.equal(b.letture.length,1);
  assert.equal(b.stato().checked,true);
  await b.cmd('stop');
  assert.deepEqual(b.input,[]);
});

test('CU-STEER-02b · il totale previsto proviene dal carrello riletto e solo con la nuova spedizione',async t => {
  for (const [spedizione,previsto] of [['standard',42.9],['express',null]]) {
    const b = await avvia(t,{ web:true });
    b.elementi = ['Carrello','1 × Aria','Consegna '+spedizione,'Totale 42,90 €'].map((label,i) =>
      ({ role:'Text',label,element_index:4+i,in_web_content:true }));
    await b.correggi('Solo consegna standard, niente extra.');
    await b.risultato;
    const stato = b.stati.filter(s => s.receipt && s.phase === 'working').at(-1);
    assert.equal(stato.quote ?? null,previsto);
  }
});

test('CU-STEER-04e · Pausa in chat ammette Riprendi senza richiedere un chiarimento',async t => {
  const b = await avvia(t);
  b.coda.push({ id:'pausa',testo:'Pausa' });
  await finche(() => b.stato()?.phase === 'paused','pausa richiesta dalla chat');
  assert.equal(b.stato().clarify,false);
  assert.ok(!b.stato().receipt);
  await b.cmd('resume');
  await b.risultato;
  assert.equal(b.modelli.length,2);
});

test('CU-STEER-01c · permesso tolto durante una correzione in coda, chiusura senza eccezioni',async t => {
  const b = await avvia(t);
  b.revision++;
  b.coda.push({ id:'stale',testo:frase });
  assert.equal(b.porte.fermato(),'permesso-ridotto');
  assert.equal(b.modelli.length,1);
});

test('CU-REC-09d · Ferma sulla carta prevale su una correzione simultanea',async t => {
  let correzione;
  const b = await avvia(t,{ domanda: q => {
    queueMicrotask(() => { correzione = b.correggi().catch(() => null); });
    return { status:'answered',answers:{ computer_use: q[0].options.at(-1).label } };
  } });
  b.attesa.resolve(risposta({ actions:[{ type:'ask_person',reason:'Completa il passaggio' },premi] }));
  const r = await b.risultato;
  assert.ok(await correzione);
  assert.equal(r.outcome,'cancelled');
  assert.equal(b.modelli.length,1);
  assert.deepEqual(b.input,[]);
});

test('CU-REC-07d · cambio di origine nell’ultima lettura impedisce di chiudere il compito',async t => {
  const b = await avvia(t,{ web:true });
  let n = 0;
  b.leggi = (a,signal,r) => {
    if (!a.include_screenshot && ++n === 2) r.dati.elements.at(-1).value = 'https://altro.example/';
  };
  b.attesa.resolve(risposta(fine));
  await guasto(b,'origin');
  assert.equal(b.stato().origin,null);
  assert.deepEqual(b.input,[]);
});
