import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync } from 'node:fs';
import { setTimeout as pausa } from 'node:timers/promises';
import { creaEsperienza } from '../src/computer-use/esperienza.mjs';
import { creaSupervisione } from '../src/computer-use/supervisione.mjs';
import { creaOspiteComputerUse } from '../src/computer-use/attrezzo.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { EVENTI,eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import * as verifica from '../src/computer-use/riscontro-compito.mjs';
import { sensoreSimulato } from './attribuzione-finta-029.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

const flags = { approvedExperience:true, permissionCenter:true, floatingBar:true, privateHandoff:true, liveSteering:true, paymentReceipt:true };
const ids = { sessionId:'s', runId:'r', toolCallId:'t' };
const testo = label => ({ role:'Text', label, in_web_content:true });
const vecchia = testo('Pagamento completato · Ricevuta #R12345');
const cassa = (alta = false) => [
  { role:'Edit', label:'Address and search bar', value:'https://sonora.example/cart' },
  { ...testo('Paga ora'), role:'Button' },
  testo('Totale con IVA · EUR ' + (alta ? '51,90' : '42,90') + ' €'), testo('Visa •• 42'),
  testo('1 × Cuffie Aria S1 · 39,00 €'), testo('Spedizione standard ' + (alta ? '12,90' : '3,90') + ' €'),
  { ...testo('Quantità'), role:'Edit', value:'1' },
];
const ordine = (ora,id = 'R12345') => [...cassa().filter((_,i) => i !== 1),
  testo('Pagamento completato · Ricevuta #'+id+(ora ? ' · '+ora : ''))];
const registro = () => join(mkdtempSync(join(tmpdir(),'cu-p06-')),'pending');
async function finche(fn,msg) {
  for (let i=0;i<200;i++) { if (fn()) return; await pausa(5); }
  assert.fail(msg);
}

// Il registro delle domande, le finestre, il modello e il negozio sono locali e finti.
// Il percorso da avvolgi alla chiamata dell'aiutante è quello del desktop.
async function banco(t,op={}) {
  const ctrl = new AbortController();
  const b = { righe:cassa(op.alta), input:[], stati:[], eventi:[], revision:1, domande:[], risposte:0, modello:0 };
  op.prepara?.(b);
  if (op.vecchia) b.righe.push(vecchia);
  if (op.dettagli) b.righe.push(testo('Sonora · Grafite · 36 ore'));
  const w = { pid:4200, window_id:300, title:'Checkout', app_name:'chrome.exe', is_on_screen:true, minimized:false,
    z_index:2, bounds:{ x:0, y:0, width:1200, height:800 } };
  const risolvi = r => { b.pendente?.resolve(r); b.pendente = null; };
  b.ritira = () => risolvi({ status:'cancelled' });
  b.generica = () => risolvi({ status:'answered', answers:{ computer_use:b.domande.at(-1).options.at(-1).label } });
  const s = creaSupervisione({
    esp:{ attiva:() => true, leggi:() => ({ ...flags, revision:b.revision, paymentReceipt:op.on ?? true }) },
    registro:{ generazione:() => 1 }, modello:() => 'm', acceso:() => true, prepara:async () => ({ ready:true }),
    pendente:() => b.pendente,
    async rispondi(_,id,r) {
      b.risposte++;
      if (op.inAttesa) await op.inAttesa;
      if (op.rifiuta?.()) return { ok:false };
      if (b.pendente?.requestId !== id) return { ok:false };
      risolvi(r);
      return { ok:!op.scritturaFallita };
    },
    richiedi:async (a,v) => {
      if (a === 'stato') b.stati.push(v);
      return { ok:true, at:Date.now(), epoch:1, fuoco:false, zone:[{ x:700,y:120,w:480,h:220 }] };
    },
    ferma() { ctrl.abort(); return true; },
  });
  const aiutante = { apri:async () => ({ ok:true }), stato:() => ({ vivo:true }), dimenticaPunto() {},
    async chiama(n,args,signal,controlla) {
      if (n === 'debug_window_info') return { ok:true, dati:{ exe_path:'C:/Prova/chrome.exe' } };
      if (n === 'list_windows') return { ok:true, dati:{ windows:[w] } };
      if (n === 'bring_to_front') return { ok:true, dati:{ landed_on_target:true } };
      if (n === 'get_window_state') {
        if (b.emissione) {
          // Il finto negozio emette dopo l'invio, prima della lettura della pagina.
          b.emissione = false;
          await pausa(5);
          b.righe = ordine(op.ora ? op.ora(b) : new Date().toISOString(),op.numero);
          if (op.senzaIva) b.righe[1].label = 'Totale · EUR 42,90 €';
          if (op.variante) b.righe.push(testo('Sonora · Sabbia · 36 ore'));
          op.ricevutaMod?.(b);
        }
        if (b.confine && args.include_screenshot) op.duranteLettura?.(b);
        const righe = op.vista && !b.modello ? [...b.righe,op.vistaRiga ?? vecchia] : b.righe;
        const elements = righe.map((e,k) => ({ element_index:k+1, element_token:'t'+k,
          frame:{ x:30,y:10+k*66,w:300,h:30 }, ...e }));
        return { ok:true, dati:{ app_name:w.app_name, window_title:w.title, window_bounds:w.bounds, elements },
          ...(args.include_screenshot && { immagine:{ mime:'image/png', base64:'YWJj' } }) };
      }
      op.ultima?.(b);
      b.confine = true;
      if (controlla && !await controlla()) return { ok:false, errore:'aborted', dispatched:false };
      b.input.push(n);
      if (op.incerta) return { ok:false,errore:'closed',incerta:true,fermo:true };
      return { ok:true, dati:{ verified:true, effect:'confirmed' } };
    } };
  const host = creaOspiteComputerUse({ aiutante, attesaVerifica:[1], fileConsegna:op.file, leggiFile:() => null,
    sensoreInput:sensoreSimulato(t), sottosistemaGrafico:() => true, browserDiWindows:() => new Set() });
  b.stato = () => s.istantanea();
  let num = 0;
  b.cmd = (action,extra={}) => s.comanda({ ...ids, commandId:'c'+ ++num, expectedRevision:b.stato()?.revision ?? 0,
    action, payload:action === 'stop' ? {} : { requestId:b.stato()?.requestId }, ...extra });
  b.fasi = () => b.eventi.filter(e => e.nome === 'talos.computer-use-stato' && e.paymentStatus).map(e => e.paymentStatus);
  b.risultato = s.avvolgi((nome,args,contesto) => {
    b.hud = contesto.sessione.hud;
    op.primaDelCompito?.(contesto.sessione,b);
    return host(nome,args,contesto);
  })('computer_use',{ task:'Chrome' },{
    toolCallId:'t', segnale:ctrl.signal, livelloAccesso:'accesso-pieno',
    sessione:{ sessionId:'s', giroId:'r', lingua:'it', motoRidotto:true, testoDellaPersona:op.testo ?? 'paga su sonora.example fino a 50 €',
      emetti(nome,d) {
        b.eventi.push({ nome,...d });
        if (d.paymentStatus === 'dispatched' && op.ricevuta) b.emissione = true;
        if (d.paymentStatus === op.stop && op.stop) b.stop = b.cmd('stop');
        if (nome === EVENTI.esito || nome === EVENTI.fermato) b.fine = d;
      },
      chiediDomanda(q) {
        validaDomandeUtente(q);
        b.domande.push(q[0]);
        b.pendente = { tipo:'domanda', toolCallId:'t', requestId:'q'+b.domande.length, ...Promise.withResolvers() };
        return b.pendente.promise;
      },
      ritiraDomanda:b.ritira,
      chiediModello() {
        const passo = ++b.modello - Number(!!op.vista);
        const piano = passo === 0 ? { actions:[{ type:'wait',seconds:0.1 }] }
          : passo === 1 ? { actions:[{ type:'press',ref:'e2' }] } : { done:{ success:true,note:'Done' } };
        return { testo:JSON.stringify(piano) };
      },
    },
  }).then(r => { b.esito = r; return r; });
  t.after(async () => { ctrl.abort(); b.ritira(); await b.risultato; });
  await finche(() => b.pendente || b.esito || b.stato()?.phase === 'recovery','attesa del pagamento');
  if (!op.senzaCarta) assert.equal(b.stato()?.payment?.status,'requested',JSON.stringify(b.esito ?? b.stato()));
  return b;
}

test('CU-RECEIPT-01a · dipendenze, salvataggio, OFF e compatibilità v1',async () => {
  let dati = '';
  const apri = () => creaEsperienza({ file:'f',custode:{ custodisce:() => true, testo:() => dati, scrivi:(_,v) => { dati=v; } } });
  const e = apri();
  assert.equal(e.leggi().paymentReceipt,false);
  assert.equal(e.leggi().liveSteering,false);
  await assert.rejects(e.scrivi({ ...flags,paymentReceipt:1,expectedRevision:0 }),{ status:400 });
  for (const k of Object.keys(flags)) {
    await e.scrivi({ ...flags,[k]:false,expectedRevision:e.leggi().revision });
    assert.equal(apri().leggi().paymentReceipt,false,k);
  }
  await e.scrivi({ ...flags,expectedRevision:e.leggi().revision });
  assert.equal(apri().leggi().paymentReceipt,true);
  const prima = JSON.parse(dati);
  delete prima.paymentReceipt;
  dati = JSON.stringify(prima);
  assert.equal(apri().leggi().paymentReceipt,false);
});

test('CU-RECEIPT-01 · 4290 su 5000 esige la carta anche sotto tetto',async t => {
  const b = await banco(t);
  const s = b.stato();
  assert.equal(s.limitMs,120000);
  assert.equal(s.requestId,'q1');
  assert.equal(s.payment.revision,s.revision);
  assert.equal(s.payment.origin,'https://sonora.example');
  assert.equal(s.payment.method,'Visa •• 42');
  assert.deepEqual(s.payment.items,[{ name:'Cuffie Aria S1',quantity:1,amount:3900 }]);
  assert.deepEqual(s.payment.shipping,{ name:'Spedizione standard',amount:390 });
  assert.deepEqual([s.payment.total,s.payment.cap,s.payment.remaining,s.payment.currency,s.payment.blocked],[4290,5000,710,'EUR',false]);
  assert.equal(s.espansa,true);
  s.payment.total = 1;
  assert.equal(b.stato().payment.total,4290);
  assert.equal(b.input.length,0);
  await b.cmd('cancel');
  await b.risultato;
  assert.equal(b.input.length,0);
});

test('CU-RECEIPT-02 · 5190 bloccato anche dal server, nessun altro comando decisionale',async t => {
  const b = await banco(t,{ alta:true });
  assert.equal(b.stato().payment.remaining,-190);
  assert.equal(b.domande[0].options.length,2);
  await assert.rejects(b.cmd('approve'),{ status:403 });
  // once e remember non sono scelte della carta di pagamento (400); i comandi della barra sono fermi dal pagamento (409)
  const richiesta = { message:'Computer use request unavailable', status:400 };
  const controllo = { message:'Computer use control unavailable', status:409 };
  for (const [a,errore] of [['once',richiesta],['remember',richiesta],['correct',controllo],['submit',controllo],
    ['move',controllo],['steps',controllo],['pause',controllo]])
    await assert.rejects(b.cmd(a,{ payload:['correct','submit'].includes(a) ? { text:'Autorizza' } : {} }),errore);
  // «take» col payload vuoto cade sulla FORMA (400, supervisione.mjs:41-43), non sullo scontrino: sopra tetto «Faccio io»
  // resta ammesso (riscontro-compito.mjs:268, bozzetto 14/12 riga 638) e col suo requestId è applicato (CU-RECEIPT-02b e 02c).
  await assert.rejects(b.cmd('take',{ payload:{} }),richiesta);
  assert.equal(b.risposte,0);
  await b.cmd('cancel');
  assert.equal((await b.risultato).outcome,'blocked');
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-02b · Faccio io è disponibile sopra tetto e scarta il clic',async t => {
  const b = await banco(t,{ alta:true });
  await assert.doesNotReject(async () => assert.equal((await b.cmd('take')).status,'applied'));
  await finche(() => b.stato()?.phase === 'private' || b.esito,'presa della persona');
  assert.equal(b.stato()?.phase,'private');
  assert.deepEqual(b.input,[]);
});

// Corpo VALIDO (identità, revisione e requestId della carta viva): il rifiuto viene dalla regola, mai dalla forma.
test('CU-RECEIPT-02c · sopra tetto col corpo valido: approve 403, once e remember fuori scelta, take passa la mano',async t => {
  const b = await banco(t,{ alta:true });
  const corpo = { payload:{ requestId:b.stato().requestId } };
  assert.equal(corpo.payload.requestId,'q1');
  // lo scontrino ferma «Autorizza» sopra tetto (supervisione.mjs:49)
  await assert.rejects(b.cmd('approve',corpo),{ message:'Computer use request unavailable', status:403 });
  // once e remember non sono scelte della carta di pagamento (supervisione.mjs:9 e :41): 400 con lo stesso corpo che arriva al 403
  for (const a of ['once','remember'])
    await assert.rejects(b.cmd(a,corpo),{ message:'Computer use request unavailable', status:400 });
  assert.equal(b.risposte,0);
  assert.equal(b.stato().payment.status,'requested');
  // «Faccio io» è l unica uscita oltre ad Annulla (riscontro-compito.mjs:268): la mano passa alla persona, nessun clic, nessun sì
  assert.equal((await b.cmd('take',corpo)).status,'applied');
  assert.equal(b.risposte,1);
  await finche(() => b.stato()?.phase === 'private' || b.esito,'presa della persona');
  assert.equal(b.stato()?.phase,'private');
  assert.deepEqual(b.input,[]);
  assert.equal(b.fasi().includes('authorized'),false);
});

const dati = { dominio:'https://sonora.example',articoli:['1 × Cuffie Aria S1 · 39,00 €'],spedizione:'Spedizione standard 3,90 €',
  totale:{ importo:42.90,valuta:'EUR' },tetto:{ importo:50,valuta:'EUR' },resta:50,metodo:'Visa •• 42' };
test('CU-RECEIPT-03 · origine illeggibile, ambiguità e precisione non autorizzabili',() => {
  for (const dominio of [null,'','sonora.example','https://a@b.example','https://a.example/path','http://sonora.example'])
    assert.equal(verifica.istantaneaPagamento({ ...dati,dominio }).blocked,true,String(dominio));
  for (const importo of [42.901,-1,Infinity,NaN,Number.MAX_SAFE_INTEGER,'42.90'])
    assert.equal(verifica.istantaneaPagamento({ ...dati,totale:{ importo,valuta:'EUR' } }).blocked,true,String(importo));
  for (const cambio of [{ spedizione:'Spedizione express' },{ metodo:'Visa 1234567890123456' },{ articoli:[] },
    { spedizione:'Spedizione standard 3,90 USD' },{ tetto:{ importo:50,valuta:'USD' } }])
    assert.equal(verifica.istantaneaPagamento({ ...dati,...cambio }).blocked,true);
  const p = verifica.istantaneaPagamento({ ...dati,totale:{ importo:0.29,valuta:'EUR' },articoli:['2 × A · 0,20 €'],spedizione:'Spedizione standard 0,09 €' });
  assert.equal(p.total,29);
  assert.equal(p.blocked,false);
});

for (const [k,i,v] of [['a',0,'https://altra.example'],['b',4,'1 × Cuffie Aria S2 · 39,00 €'],['c',4,'2 × Cuffie Aria S1 · 39,00 €'],
  ['d',5,'Spedizione express 3,90 €'],['e',3,'Visa •• 43'],['f',2,'Totale con IVA · USD 42,90 USD'],['g',2,'Totale con IVA · EUR 42,91 €'],['h',6,'2']])
  test('CU-RECEIPT-04'+k+' · variazione al confine dell’aiutante '+v,async t => {
    let visto = false;
    const b = await banco(t,{ duranteLettura(x) { visto = true; x.righe[i][i === 0 || i === 6 ? 'value' : 'label'] = v; } });
    await b.cmd('approve');
    await finche(() => b.esito || b.pendente || b.stato()?.phase === 'recovery','nuova decisione o fine');
    if (!b.esito) await b.cmd('stop');
    await b.risultato;
    assert.deepEqual(b.input,[]);
    assert.equal(visto,true);
    assert.equal(b.fine.spese.length,0);
    assert.ok(!b.fasi().includes('dispatched'));
  });

test('CU-RECEIPT-04 · aumento dopo la scelta ripresenta il blocco prima dell’input',async t => {
  const b = await banco(t);
  b.righe = cassa(true);
  await b.cmd('approve');
  await finche(() => b.stato()?.requestId === 'q2' || b.esito,'blocco aggiornato');
  assert.equal(b.stato()?.payment?.blocked,true);
  assert.equal(b.stato().payment.total,5190);
  await assert.rejects(b.cmd('approve'),{ status:403 });
  await b.cmd('cancel');
  await b.risultato;
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-05 · rispondere alla domanda generica non autorizza',async t => {
  const b = await banco(t);
  b.generica();
  await b.risultato;
  assert.deepEqual(b.input,[]);
  assert.equal(b.fasi().includes('authorized'),false);
});

test('CU-RECEIPT-06 · identità, revisione, risposta inventata, concorrente e già usata',async t => {
  const gate = Promise.withResolvers();
  const op = {};
  const b = await banco(t,op);
  const s = b.stato();
  // 409 = identità o revisione di un altra carta; 400 = risposta inventata (campo in più nel payload)
  for (const [extra,status] of [[{ sessionId:'x' },409],[{ runId:'x' },409],[{ toolCallId:'x' },409],
    [{ expectedRevision:s.revision-1 },409],[{ payload:{ requestId:'x' } },409],[{ payload:{ requestId:'q1',total:1 } },400]])
    await assert.rejects(b.cmd('approve',extra),{ message:'Computer use request unavailable', status });
  op.inAttesa = gate.promise;
  const ok = b.cmd('approve',{ commandId:'primo' });
  const seconda = assert.rejects(b.cmd('approve'),{ status:409 });
  assert.equal(b.stato().payment.status,'requested');
  gate.resolve();
  await ok;
  await seconda;
  // dopo l approvazione la carta di pagamento non c è più: il replay di «primo» cade sulla forma (400), prima del 409 dei comandi già usati
  await assert.rejects(b.cmd('approve',{ commandId:'primo',expectedRevision:s.revision,payload:{ requestId:'q1' } }),
    { message:'Computer use request unavailable', status:400 });
  await b.risultato;
  assert.equal(b.risposte,1);
  assert.deepEqual(b.input,['click']);
});

test('CU-RECEIPT-06c · replay dello stesso commandId sulla carta viva: 409 «già usata», non la forma',async t => {
  let rifiuta = true;
  const b = await banco(t,{ rifiuta:() => rifiuta });
  const corpo = { commandId:'primo',payload:{ requestId:b.stato().requestId } };
  // la prima scrittura fallisce: il commandId resta speso (supervisione.mjs:50), la carta resta viva
  await assert.rejects(b.cmd('approve',corpo),{ message:'Computer use request unavailable', status:409 });
  assert.equal(b.risposte,1);
  assert.equal(b.stato().payment.status,'requested');
  rifiuta = false;
  // replay con forma e identità giuste: 409 dal registro dei comandi usati (supervisione.mjs:48), senza scrivere
  await assert.rejects(b.cmd('approve',corpo),{ message:'Computer use request unavailable', status:409 });
  assert.equal(b.risposte,1);
  // lo stesso corpo con un commandId nuovo passa: il 409 di prima era proprio «già usata»
  assert.equal((await b.cmd('approve',{ ...corpo,commandId:'secondo' })).status,'applied');
  await b.risultato;
  assert.equal(b.risposte,2);
  assert.deepEqual(b.input,['click']);
});

test('CU-RECEIPT-06b · cambio di revisione del rollout revoca domanda e permesso',async t => {
  const b = await banco(t);
  b.revision++;
  await assert.rejects(b.cmd('approve',{ expectedRevision:2,payload:{ requestId:'q1' } }),{ status:409 });
  await finche(() => !b.pendente,'ritiro server');
  await b.risultato;
  assert.equal(b.input.length,0);
});

test('CU-RECEIPT-07 · stato autorizzato chiude la domanda prima del clic',async t => {
  const b = await banco(t);
  await b.cmd('approve');
  await b.risultato;
  assert.deepEqual(b.fasi().slice(0,3),['requested','authorized','intended']);
  assert.ok(b.stati.some(s => s.payment?.status === 'authorized' && !s.requestId));
  assert.equal(b.stato(),null);
  assert.equal(b.eventi.some(e => JSON.stringify(e).includes('Visa')),false);
});

test('CU-RECEIPT-08 · il clic consegnato non prova il pagamento',async t => {
  const b = await banco(t);
  await b.cmd('approve');
  await b.risultato;
  assert.deepEqual(b.fasi(),['requested','authorized','intended','dispatched','uncertain']);
  assert.equal(b.esito.outcome,'unverified');
  assert.equal(b.fine.spese[0].dispatch,'dispatched');
  assert.equal(b.fine.decisioni.find(d => d.protezione === 'pagamento').dispatch,'dispatched');
  assert.equal(b.fine.nonRiprovare,true);
});

test('CU-RECEIPT-09 · l’incertezza sopravvive al riavvio anche con flag spento',async t => {
  const file = registro();
  const b = await banco(t,{ file });
  await b.cmd('approve');
  await b.risultato;
  assert.equal(creaRegistroConsegna(file).pendente(),true);
  assert.doesNotMatch(readFileSync(file,'utf8'),/sonora|Visa|Cuffie/);
  const nuovo = await banco(t,{ file,on:false,senzaCarta:true });
  assert.match(nuovo.domande[0].question,/incerta/);
  nuovo.ritira();
  await nuovo.risultato;
  assert.deepEqual(nuovo.input,[]);
  assert.equal(creaRegistroConsegna(file).pendente(),true);
});

for (const [id,stop] of [['10','authorized'],['10b','intended'],['11','dispatched']])
  test('CU-RECEIPT-'+id+' · Stop '+stop,async t => {
    const file = registro(), dopo = stop === 'dispatched';
    const b = await banco(t,{ stop,file,ricevuta:true });
    await b.cmd('approve');
    await b.risultato;
    await b.stop;
    assert.equal(b.esito.outcome,'cancelled');
    assert.equal(b.input.length,Number(dopo));
    assert.equal(b.fasi().includes('uncertain'),dopo);
    assert.equal(b.fine.spese.length,Number(dopo));
    assert.equal(creaRegistroConsegna(file).pendente(),dopo);
    if (dopo) {
      assert.equal(b.fine.paymentStatus,'uncertain');
      assert.equal(b.fine.nonRiprovare,true);
      assert.notEqual(b.fine.verificato,true);
    }
  });

test('CU-RECEIPT-12 · solo una nuova ricevuta indipendente, mai la vecchia pagina',async t => {
  for (const precedente of [false,true]) {
    const file = registro(), b = await banco(t,{ file,ricevuta:true,vecchia:precedente });
    await b.cmd('approve');
    await b.risultato;
    assert.equal(b.fine.verificato === true,!precedente);
    assert.equal(b.fasi().at(-1),precedente ? 'uncertain' : 'verified');
    assert.equal(creaRegistroConsegna(file).pendente(),precedente);
    if (!precedente) assert.equal(b.fine.spese[0].prova,'ricevuta');
  }
});

test('CU-RECEIPT-01b · commerciante e variante provengono dalla cassa visibile',async t => {
  const b = await banco(t,{ dettagli:true });
  assert.equal(b.stato().payment.merchant,'Sonora');
  assert.equal(b.stato().payment.items[0].detail,'Sonora · Grafite · 36 ore');
  await b.cmd('cancel');
});

test('CU-RECEIPT-04i · stesso articolo ma altra variante alla consegna',async t => {
  const b = await banco(t,{ dettagli:true,ultima:x => { x.righe.at(-1).label = 'Sonora · Sabbia · 36 ore'; } });
  await b.cmd('approve');
  await b.risultato;
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-04j · revisione cambiata dopo il volo',async t => {
  let ingresso = false;
  const b = await banco(t,{ ultima:x => { ingresso = true; x.revision++; } });
  await b.cmd('approve');
  await b.risultato;
  assert.equal(ingresso,true);
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-06c · conferma non salvata dal registro',async t => {
  const b = await banco(t,{ scritturaFallita:true });
  await assert.rejects(b.cmd('approve'),{ status:409 });
  await b.risultato;
  assert.deepEqual(b.input,[]);
  assert.ok(!b.fasi().includes('authorized'));
});

test('CU-RECEIPT-06d · Stop batte una risposta ancora in scrittura',async t => {
  const gate = Promise.withResolvers();
  const b = await banco(t,{ inAttesa:gate.promise });
  const richiesta = b.cmd('approve');
  await b.cmd('stop');
  gate.resolve();
  await assert.rejects(richiesta,{ status:409 });
  await b.risultato;
  assert.equal(b.esito.outcome,'cancelled');
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-06e · non riusare il comando precedente per una carta nuova',async t => {
  const b = await banco(t);
  b.righe = cassa(true);
  await b.cmd('approve',{ commandId:'carta1' });
  await finche(() => b.stato()?.requestId === 'q2','nuova carta');
  await assert.rejects(b.cmd('take',{ commandId:'carta1' }),{ status:409 });
  await assert.rejects(b.cmd('cancel',{ payload:{ requestId:'q1' } }),{ status:409 });
  await b.cmd('cancel');
  assert.equal(b.risposte,2);
});

test('CU-RECEIPT-09b · connessione persa dopo possibile invio senza ACK',async t => {
  const file = registro();
  const b = await banco(t,{ file,incerta:true });
  await b.cmd('approve');
  await b.risultato;
  assert.equal(b.fine.paymentStatus,'uncertain');
  assert.equal(b.fine.nonRiprovare,true);
  assert.equal(creaRegistroConsegna(file).pendente(),true);
  assert.equal(b.input.length,1);
});

test('CU-RECEIPT-12b · ordine già visto prima della cassa non prova l’acquisto',async t => {
  const b = await banco(t,{ vista:true,ricevuta:true });
  await b.cmd('approve');
  await b.risultato;
  assert.deepEqual(b.input,['click']);
  assert.equal(b.fasi().at(-1),'uncertain');
  assert.notEqual(b.fine.spese[0].dispatch,'verified');
});

// L'origine può arrivare dal browser senza una copia nel valore degli Edit.
// Non dedurre la prova di pagamento dal fatto che il driver ha premuto il pulsante.
async function cicloPagamento({ cambia = false, alta = false, porte = {} } = {}) {
  const paga = { ref:'p',ruolo:'pulsante',nome:'Paga ora',rettangolo:{ x:50,y:50,w:60,h:20 } };
  const s = { frenoArmato:true,browser:true,dominio:'sonora.example',origineFresca:'https://sonora.example',
    titolo:'Cassa',finestra:{ x:0,y:0,w:800,h:600 },
    elementi:[paga,...cassa(alta).slice(2,6).map(e => ({ ruolo:'testo',nome:e.label,nellaPagina:true }))] };
  let scelte = 0, input = 0, richieste = 0;
  const risultato = await eseguiCompito({ testoDellaPersona:'paga su sonora.example fino a 50 €',politica:POLITICHE.pcNormale,
    piano:{ domini:[s.dominio],app:[] },porte:{ pagamento() {},motoRidotto:() => true,bersaglio:() => paga,
      guarda:() => cambia && scelte ? { ...s,origineFresca:'https://sonora.example:444' } : s,
      chiedi:() => ++richieste === 1 ? { azioni:[{ tipo:'premi',ref:'p' }] } : { fine:{ riuscito:true } },
      chiediPersona() { scelte++; return 'si'; },
      agisci(_,__,signal,consegnata) { input++; consegnata(); return { esito:'confermata' }; },
      ...porte } });
  return { risultato,input,scelte,richieste };
}
test('CU-RECEIPT-04k · porta HTTPS diversa, nessun duplicato dell’origine nei campi',async () => {
  const b = await cicloPagamento({ cambia:true });
  assert.equal(b.scelte,1);
  assert.equal(b.input,0);
});
test('CU-RECEIPT-08b · il driver conferma solo la consegna anche nella decisione',async () => {
  const b = await cicloPagamento();
  assert.equal(b.input,1);
  assert.equal(b.risultato.decisioni.at(-1).dispatch,'dispatched');
  assert.equal(b.risultato.spese[0].dispatch,'dispatched');
});
test('CU-RECEIPT-02c · sì inventato oltre il tetto, zero invii e nessuna spesa',async () => {
  const b = await cicloPagamento({ alta:true });
  assert.equal(b.scelte,1);
  assert.equal(b.input,0);
  assert.equal(b.risultato.outcome,'blocked');
  assert.deepEqual(b.risultato.spese,[]);
});

test('CU-RECEIPT-03b · non convertire implicitamente il tetto in valuta diversa',() => {
  const p = verifica.istantaneaPagamento({ ...dati,tetto:{ importo:50,valuta:'USD' } });
  assert.equal(p.blocked,true);
  assert.equal(p.capCurrency,'USD');
  assert.equal(p.remaining,null);
});

test('CU-RECEIPT-08c · dopo il clic solo la verifica indipendente, nessun altro turno',async t => {
  const b = await banco(t,{ ricevuta:true });
  await b.cmd('approve');
  await b.risultato;
  assert.equal(b.modello,1);
  assert.equal(b.fine.spese[0].dispatch,'verified');
  assert.deepEqual(b.input,['click']);
});

test('CU-RECEIPT-12c · numero nuovo ma variante del prodotto diversa',async t => {
  const b = await banco(t,{ dettagli:true,ricevuta:true,variante:true });
  await b.cmd('approve');
  await b.risultato;
  assert.equal(b.fasi().at(-1),'uncertain');
  assert.equal(b.fine.spese[0].dispatch,'dispatched');
});

test('CU-RECEIPT-02d · il centesimo oltre il tetto blocca sia la carta sia il comando',async t => {
  const tetto = { importo:42.89,valuta:'EUR' };
  const p = verifica.istantaneaPagamento({ ...dati,tetto,resta:tetto.importo });
  assert.equal(p.remaining,-1);
  assert.equal(p.blocked,true);
  const b = await banco(t,{ testo:'paga su sonora.example fino a 42,89 €' });
  assert.equal(b.stato().payment.remaining,-1);
  await assert.rejects(b.cmd('approve'),{ status:403 });
  await b.cmd('cancel');
  await b.risultato;
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-03c · né arrotondamento del tetto né residuo maggiore del tetto',() => {
  const p = verifica.istantaneaPagamento({ ...dati,tetto:{ importo:50.001,valuta:'EUR' } });
  assert.equal(p.cap,null);
  assert.equal(p.blocked,true);
  assert.equal(verifica.istantaneaPagamento({ ...dati,resta:50.01 }).blocked,true);
  assert.equal(verifica.istantaneaPagamento({ ...dati,resta:42.90 }).blocked,false);
});

test('CU-RECEIPT-04l · cambia soltanto la dicitura IVA prima dell’input',async t => {
  const b = await banco(t,{ ultima(x) { x.righe[2].label = 'Totale · EUR 42,90 €'; } });
  assert.equal(b.stato().payment.taxIncluded,true);
  await b.cmd('approve');
  await b.risultato;
  assert.ok(b.confine);
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-04m · la rilettura con lo stesso albero mutato deve rispettare l’identità approvata',async () => {
  const paga = { ref:'p',ruolo:'pulsante',nome:'Paga ora' };
  const elementi = [paga,...cassa().slice(2,6).map(e => ({ ruolo:'testo',nome:e.label,nellaPagina:true }))];
  let primo,ultimo,input = 0;
  const b = await cicloPagamento({ porte:{
    guarda:() => ({ frenoArmato:true,browser:true,dominio:'sonora.example',origineFresca:'https://sonora.example',
      titolo:'Cassa',finestra:{ x:0,y:0,w:800,h:600 },elementi }),
    bersaglio:() => paga,
    async agisci(_,__,signal,consegnata,ricontrolla) {
      primo = await ricontrolla(signal);
      elementi[2].nome = 'Visa •• 43';
      ultimo = await ricontrolla(signal);
      if (!ultimo) return { esito:'non-eseguita',dispatched:false };
      input++;
      consegnata();
      return { esito:'confermata' };
    },
  } });
  assert.equal(primo?.bersaglio,paga);
  assert.equal(ultimo,null);
  assert.equal(input,0);
  assert.deepEqual(b.risultato.spese,[]);
});

test('CU-RECEIPT-04n · stesso pulsante apparente ma gettone diverso fra controllo e input',async t => {
  let letture = 0;
  const b = await banco(t,{ duranteLettura(x) { letture++; x.righe[1].element_token = 'sostituito'; } });
  await b.cmd('approve');
  await b.risultato;
  assert.ok(letture > 0);
  assert.deepEqual(b.input,[]);
  assert.deepEqual(b.fine.spese,[]);
});

test('CU-RECEIPT-05b · sì di gruppo con pagamento dentro, rifiuto della carta singola',async () => {
  const paga = { ref:'p',ruolo:'pulsante',nome:'Paga ora' };
  const acquista = { ref:'i',ruolo:'pulsante',nome:'Acquista ora' };
  const domande = [],input = [];
  let turno = 0;
  const r = await eseguiCompito({ testoDellaPersona:'paga la bolletta',politica:POLITICHE.pcNormale,
    piano:{ domini:['sonora.example'],app:[] },porte:{
      pagamento() {},motoRidotto:() => true,
      guarda:() => ({ frenoArmato:true,dominio:'sonora.example',titolo:'Cassa',elementi:[paga,acquista,{ ruolo:'testo',nome:'Totale 42,90 €' }] }),
      bersaglio:a => a.ref === 'p' ? paga : acquista,
      chiedi:() => turno++ ? { fine:{ riuscito:true } } : { azioni:[{ tipo:'premi',ref:'p' },{ tipo:'premi',ref:'i' }] },
      chiediPersona(q) { domande.push(q); return q.motivo === 'conferme' ? 'si' : 'annulla'; },
      agisci(a) { input.push(a.ref); return { esito:'confermata' }; },
    } });
  assert.deepEqual(domande[0]?.voci?.map(v => v.protezione),['pagamento','pagamento']);
  assert.equal(domande[1]?.protezione,'pagamento');
  assert.deepEqual(input,[]);
  assert.deepEqual(r.spese,[]);
});

test('CU-RECEIPT-06f · il comando con la revisione della domanda è già vecchio per la barra',async t => {
  const b = await banco(t);
  const s = b.stato();
  b.hud.mostraPagamento(null);
  assert.ok(b.stato().revision > s.revision);
  await assert.rejects(b.cmd('approve',{ expectedRevision:s.revision,payload:{ requestId:s.requestId } }),{ status:409 });
  assert.equal(b.risposte,0);
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-06g · il timer ritira la domanda quando cambia solo la revisione della barra',async t => {
  const b = await banco(t);
  b.hud.mostraPagamento(null);
  await finche(() => !b.pendente,'domanda scaduta ancora nel registro');
  await b.risultato;
  assert.equal(b.revision,1);
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-06h · nessuna domanda di pagamento se le opzioni non corrispondono al blocco',async t => {
  const b = await banco(t,{ senzaCarta:true,primaDelCompito(s) {
    const chiedi = s.chiediDomanda;
    s.chiediDomanda = ([q],p) => chiedi([{ ...q,options:q.options.slice(0,2) }],p);
  } });
  assert.equal(b.domande.length,0);
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-07b · annullare una richiesta valida non pubblica mai authorized',async t => {
  const b = await banco(t);
  await b.cmd('cancel');
  await b.risultato;
  assert.deepEqual(b.fasi(),['requested']);
  assert.deepEqual(b.input,[]);
});

test('CU-RECEIPT-07c · la barra permette l’input soltanto nello stato intended',async t => {
  const b = await banco(t);
  const invia = () => b.hud.primaDiInviare('click',{}, { x:30,y:20,w:40,h:15 });
  b.hud.mostraPagamento('authorized');
  await b.hud.osserva({});
  assert.equal(await invia(),false);
  b.hud.mostraPagamento('intended');
  assert.equal(await invia(),true);
  b.hud.mostraPagamento('dispatched');
  assert.equal(await invia(),false);
});

test('CU-RECEIPT-02e · l’ospite respinge anche una risposta forgiata alla carta bloccata',async t => {
  let bloccata;
  const b = await banco(t,{ senzaCarta:true,prepara(x) { x.righe[4].label = '1 × Libro · 39,00 USD'; },
    primaDelCompito(s) {
      s.chiediDomanda = (_,p) => {
        bloccata = p.blocked;
        return { status:'answered',answers:{ computer_use:'Autorizza 42,90 €' } };
      };
    } });
  assert.equal(bloccata,true);
  assert.deepEqual(b.input,[]);
  assert.ok(!b.fasi().includes('intended'));
});

test('CU-RECEIPT-08d · true del verificatore senza ricevuta non completa il compito',async () => {
  let verifiche = 0;
  const { risultato:r,input } = await cicloPagamento({ porte:{ confermaObiettivo() { verifiche++; return true; } } });
  assert.equal(input,1);
  assert.equal(verifiche,1);
  assert.equal(r.esito,'non-riuscito');
  assert.equal(r.motivo,'non-verificato');
  assert.equal(r.verificato,null);
  assert.equal(r.paymentStatus,'uncertain');
  assert.equal(r.nonRiprovare,true);
});

test('CU-RECEIPT-08e · revisione durante la verifica finale, niente ripianificazione né seconda azione',async () => {
  let revisione = 0;
  const { risultato:r,input,richieste } = await cicloPagamento({ porte:{
    revisione:() => revisione,confermaObiettivo() { revisione++; return true; },
  } });
  assert.equal(revisione,1);
  assert.equal(richieste,1);
  assert.equal(input,1);
  assert.equal(r.paymentStatus,'uncertain');
  assert.equal(r.verificato,null);
});

test('CU-RECEIPT-09c · risposta illeggibile dopo la notifica di invio, l’incertezza è già registrata',async () => {
  const { risultato:r } = await cicloPagamento({ porte:{
    agisci(_,__,signal,consegnata) {
      consegnata();
      return { get esito() { throw Error('risposta illeggibile'); } };
    },
  } });
  assert.equal(r.motivo,'errore-interno');
  assert.equal(r.paymentStatus,'uncertain');
  assert.equal(r.nonRiprovare,true);
});

test('CU-RECEIPT-12d · la verifica ripresa su una revisione nuova non può ereditare la spesa precedente',async () => {
  let revisione = 0,riscontro;
  const { risultato:r } = await cicloPagamento({ porte:{
    pagamento:undefined,revisione:() => revisione,
    agisci(_,__,signal,consegnata) { consegnata(); revisione++; return { esito:'confermata' }; },
    confermaObiettivo(_, { confermaRicevuta }) {
      riscontro = confermaRicevuta({ origineFresca:dati.dominio,elementi:ordine().slice(1).map(e => ({ ruolo:'testo',nome:e.label,nellaPagina:true })) });
      return !!riscontro;
    },
  } });
  assert.equal(revisione,1);
  assert.equal(riscontro,null);
  assert.equal(r.spese[0].dispatch,'dispatched');
});

for (const [k,ora] of [['e',() => null],['f',() => '2025-01-01T10:00:00.000Z'],['g',() => '2099-01-01T10:00:00.000Z']])
  test('CU-RECEIPT-12'+k+' · ordine identico mai visto, ora assente, passata o futura',async t => {
    const file = registro();
    const b = await banco(t,{ file,ricevuta:true,ora,numero:'R99999' });
    await b.cmd('approve');
    await b.risultato;
    assert.deepEqual(b.input,['click']);
    assert.equal(b.fasi().at(-1),'uncertain');
    assert.equal(b.fine.verificato,null);
    assert.equal(b.fine.spese[0].dispatch,'dispatched');
    assert.equal(creaRegistroConsegna(file).pendente(),true);
  });

// Orario del negozio e orologio della corsa indipendenti, senza timer reali.
async function verificaOrdine({ scarto = 1, notifica = true, cambia = false, ora } = {}) {
  const partenza = Date.parse('2026-12-15T10:00:00.000Z');
  let tempo = partenza, revisione = 0, confermata;
  const b = await cicloPagamento({ porte:{
    adesso:() => tempo,revisione:() => revisione,
    agisci(_,__,signal,consegnata) {
      tempo += 100;
      if (notifica) consegnata();
      tempo += 50;
      return { esito:'confermata' };
    },
    confermaObiettivo(_, { confermaRicevuta }) {
      const righe = ordine(ora ?? new Date(partenza+100+scarto).toISOString());
      confermata = !!confermaRicevuta({ origineFresca:dati.dominio,
        elementi:righe.slice(1).map(e => ({ ruolo:'testo',nome:e.label,nellaPagina:true })) });
      if (cambia) revisione++;
      return true;
    },
  } });
  return { ...b,confermata };
}

// Ora locale calcolata dal fuso del processo: lo stesso istante valido, scritto senza zona
// o con l'offset locale. Una stringa fissa senza zona cadrebbe fuori finestra in CET e
// proverebbe la finestra, non il formato canonico (W01 viveva con TZ=Europe/Rome).
const oraLocale = ms => { const d = new Date(ms), p = (n,k=2) => String(n).padStart(k,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(),3)}`; };
const oraConOffset = ms => { const off = -new Date(ms).getTimezoneOffset(), a = Math.abs(off);
  return oraLocale(ms)+(off >= 0 ? '+' : '-')+String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0'); };
const istanteValido = Date.parse('2026-12-15T10:00:00.101Z');

test('CU-RECEIPT-12h · ora del negozio dopo il dispatch ed entro la lettura, nessun orario implicito',async () => {
  // Il formato locale, letto dal processo, indica proprio l'istante valido: solo il formato lo esclude.
  assert.equal(Date.parse(oraLocale(istanteValido)),istanteValido);
  assert.equal(Date.parse(oraConOffset(istanteValido)),istanteValido);
  for (const op of [{ scarto:-1 },{ scarto:0 },{ scarto:51 },{ notifica:false },{ ora:oraLocale(istanteValido) }]) {
    const b = await verificaOrdine(op);
    assert.equal(b.confermata,false,JSON.stringify(op));
    assert.equal(b.risultato.paymentStatus,'uncertain');
  }
  for (const scarto of [1,50]) {
    const b = await verificaOrdine({ scarto });
    assert.equal(b.confermata,true);
    assert.equal(b.risultato.spese[0].dispatch,'verified');
  }
});

test('CU-RECEIPT-08f · cambio di revisione dopo aver letto la prova e prima di accettarla',async () => {
  const b = await verificaOrdine({ cambia:true });
  assert.equal(b.confermata,true);
  assert.equal(b.richieste,1);
  assert.equal(b.risultato.paymentStatus,'uncertain');
  assert.equal(b.risultato.spese[0].dispatch,'dispatched');
});

test('CU-RECEIPT-12i · numero d’ordine già presente prima dell’invio anche senza la parola ricevuta',async t => {
  const b = await banco(t,{ ricevuta:true,prepara:x => x.righe.push(testo('Ordine #r12345')) });
  await b.cmd('approve');
  await b.risultato;
  assert.deepEqual(b.input,['click']);
  assert.equal(b.fasi().at(-1),'uncertain');
});

for (const [k,caso,op] of [
  ['j','ordine già presente in un collegamento',{ prepara:x => x.righe.push({ ...testo('Order #R12345'),role:'Hyperlink' }) }],
  ['k','segnaposto al posto del numero',{ numero:'----' }],
  ['l','dicitura IVA diversa nella ricevuta',{ senzaIva:true }],
  ['m','numero comparso soltanto all’ultima rilettura',{ duranteLettura:x => x.righe.push(testo('Ordine #R12345')) }],
]) test('CU-RECEIPT-12'+k+' · '+caso,async t => {
  const b = await banco(t,{ ricevuta:true,...op });
  await b.cmd('approve');
  await b.risultato;
  assert.deepEqual(b.input,['click']);
  assert.equal(b.fasi().at(-1),'uncertain');
  assert.equal(b.fine.spese[0].dispatch,'dispatched');
});

// ===== Attacchi del verificatore, giro 2 (p06v-r2), portati nel pacchetto =====
const esitoIncerto = async (t,op) => {
  const b = await banco(t,{ ricevuta:true,...op });
  await b.cmd('approve');
  await b.risultato;
  assert.deepEqual(b.input,['click']);
  assert.equal(b.fasi().at(-1),'uncertain');
  assert.equal(b.fine.spese[0].dispatch,'dispatched');
  assert.notEqual(b.fine.verificato,true);
};
test('CU-RECEIPT-13a · ID riciclato da un’altra scheda vista prima, senza dicitura ricevuta',t =>
  esitoIncerto(t,{ vista:true,vistaRiga:testo('Ordine #R12345 · spedito') }));
test('CU-RECEIPT-13b · ID riciclato visto in minuscolo in una cronologia',t =>
  esitoIncerto(t,{ vista:true,vistaRiga:testo('I tuoi ordini: #r12345') }));
test('CU-RECEIPT-13c · fuso orario: ora locale senza zona, offset esplicito, senza millisecondi, RFC',async () => {
  for (const ora of [oraLocale(istanteValido),oraConOffset(istanteValido),'2026-12-15T10:00:00Z','15/12/2026 10:00:00','Tue, 15 Dec 2026 10:00:00 GMT']) {
    const b = await verificaOrdine({ ora });
    assert.equal(b.confermata,false,ora);
    assert.equal(b.risultato.paymentStatus,'uncertain',ora);
  }
  const ok = await verificaOrdine({ ora:new Date(istanteValido).toISOString() });
  assert.equal(ok.confermata,true);
});
test('CU-RECEIPT-13d · stesso importo in un’altra valuta sulla ricevuta, ID nuovo',t =>
  esitoIncerto(t,{ numero:'R77778',ricevutaMod:b => { b.righe[1].label = 'Totale con IVA · USD 42,90 $'; } }));
test('CU-RECEIPT-13e · due ricevute nella pagina, la nuova per prima',t =>
  esitoIncerto(t,{ numero:'R77779',ricevutaMod:b => { b.righe.push(testo('Pagamento completato · Ricevuta #R11111 · '+new Date().toISOString())); } }));
test('CU-RECEIPT-13f · controllo: la ricevuta legittima con ID nuovo resta verificata',async t => {
  const b = await banco(t,{ ricevuta:true,numero:'R77790' });
  await b.cmd('approve');
  await b.risultato;
  assert.equal(b.fine.spese[0].dispatch,'verified');
});
