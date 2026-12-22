import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync } from 'node:fs';
import { Script,createContext } from 'node:vm';
import { creaEsperienza } from '../src/computer-use/esperienza.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { creaRevisioneInvio,decisioneInvio,impronta,messaggioCompleto } from '../src/computer-use/conferma-invio.mjs';
import { creaConfermaInvio,creaProtezioneInvii } from '../frontend/src/components/computer-use/conferma-invio.js';
import { impostaLingua,t as testoT } from '../frontend/src/components/lingua.js';
import { documento,clic } from '../frontend/tests/unit/aiuto-dom-blocchi.mjs';
import { leggiFonti } from '../frontend/tests/cu/riferimenti.mjs';

// Tutto è finto e locale: nessun programma di posta, nessuna rete, nessun invio vero.
const sha = c => c.repeat(64);
const msg = (mod = {}) => ({ complete:true,bccReadable:true,from:'acquisti@studio.example',app:'Chrome',origin:'https://posta.example',
  recipients:[{ role:'to',name:'Marta Riva',address:'marta@onda.example' },{ role:'cc',name:'Luca Conti',address:'luca@onda.example' },
    { role:'bcc',name:'Ada Villa',address:'ada@studio.example' }],
  subject:'Preventivo audio',body:'Buongiorno, in allegato trovate la proposta per lo studio. Attendo un vostro riscontro.',
  attachments:[{ name:'Preventivo.pdf',size:148000,sha256:sha('a') }],...mod });
const giulia = m => ({ ...m,recipients:m.recipients.map(r => r.role === 'cc' ? { role:'cc',name:'Giulia Neri',address:'giulia@onda.example' } : r) });
const registro = () => creaRegistroConsegna(join(mkdtempSync(join(tmpdir(),'cu-p07-')),'pending'));
function banco({ on = true,reg = registro(),ora } = {}) {
  let t = 1000;
  const r = creaRevisioneInvio({ impostazioni:() => ({ sendReview:on }),registro:reg,adesso:ora ?? (() => t) });
  r.avanza = ms => { t += ms; };
  // Il gettone resta lato server: lo tiene la rotta della persona, mai la carta pubblica.
  const tieni = f => (...x) => { const v = f(...x); if (v?.approvalToken) r.gettone = v.approvalToken; return v; };
  r.richiedi = tieni(r.richiedi); r.primaDellInvio = tieni(r.primaDellInvio);
  return r;
}
const si = (r,card,action = 'send') => r.rispondi({ requestId:card.requestId,revision:card.revision,fingerprint:card.fingerprint,action,approvalToken:r.gettone });
const autorizza = (r,m = msg()) => { const { card } = r.richiedi(m); assert.equal(si(r,card).ok,true); return card; };
const copia = (mod = {}) => ({ id:'sent-9',folder:'sent',sentAt:new Date(1500).toISOString(),...msg(),...mod });

// Il bozzetto approvato gira in una sandbox. Solo le stringhe della carta e delle impostazioni.
const vuoto = new Proxy(function () {},{ get:(_,k) => k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : vuoto,
  apply:() => vuoto,construct:() => vuoto });
async function bozzetto(k,chiamata) {
  const codice = (await leggiFonti())[k].split('<script>').at(-1).split('</script>')[0];
  const ctx = createContext({ document:vuoto,window:vuoto,localStorage:vuoto,sessionStorage:vuoto,navigator:vuoto,
    matchMedia:() => ({ matches:false,addEventListener() {} }),setTimeout() {},clearTimeout() {},requestAnimationFrame() {} });
  return new Script(codice+'\n;'+chiamata).runInContext(ctx,{ timeout:2000 });
}
const parole = s => s.replaceAll('&nbsp;',' ').replace(/\s+/gu,' ').trim();
function identico(node,html) {
  const src = html.replace(/>\s+</gu,'><');
  const flatten = n => [n,...n.children.flatMap(flatten)];
  const tree = flatten(node);
  const tags = [...src.matchAll(/<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/gu)];
  assert.equal(parole(node.textContent),parole(src.replace(/<[^>]*>/gu,'')));
  assert.deepEqual(tree.map(n => n.tagName.toLowerCase()),tags.map(m => m[1].toLowerCase()));
  for (const [k,m] of tags.entries()) for (const [,a,v] of m[2].matchAll(/([\w-]+)="([^"]*)"/gu))
    assert.equal(parole(tree[k].getAttribute(a) ?? ''),parole(v),k+' '+a);
}
const sezione = (html,inizio) => { const i = html.indexOf(inizio); return html.slice(i,html.indexOf('</section>',i)+10); };
function stato(mod = {}) {
  const r = banco();
  const m = mod.messaggio ?? msg();
  let { card } = r.richiedi(m);
  if (mod.cambia) { si(r,card); card = r.primaDellInvio(mod.cambia(m)).card; }
  return { app:'chrome',requestId:card.requestId,send:{ ...card,fullAccess:mod.pieno === true } };
}
async function protezione(s) {
  const html = await bozzetto('B','scene=19;state='+JSON.stringify(s)+';protection()');
  return html.slice(html.indexOf('<h2>Protezione degli invii</h2>')+31,html.indexOf('<div class="frame stack"><div class="spread wrap"><h3>Prova con Accesso pieno'));
}

test('CU-SEND-01 · su richiesta: carta della scena 06, una sola risposta legata al contenuto',async () => {
  impostaLingua('it');
  assert.equal(decisioneInvio('procedi',{ attiva:true,sempre:true,livello:'normale' }),'chiedi');
  const r = banco();
  assert.equal(r.primaDellInvio(msg()).reason,'not-authorized');
  const { card } = r.richiedi(msg());
  assert.deepEqual(card.recipients.map(x => x.label),['A','Cc','Ccn']);
  assert.equal(card.count,3);
  assert.equal(r.rispondi({ ...card,requestId:'inventata',action:'send' }).ok,false);
  assert.equal(r.rispondi({ ...card,revision:card.revision-1,action:'send' }).ok,false);
  assert.equal(r.rispondi({ ...card,fingerprint:impronta(giulia(msg())),action:'send' }).ok,false);
  assert.equal(si(r,card).ok,true);
  assert.equal(si(r,card).ok,false,'doppia');
  assert.equal(r.inviato(),false,'niente invio prima della rilettura');
  assert.equal(r.primaDellInvio(msg()).ok,true);
  assert.equal(r.inviato(),true);
  assert.equal(r.stato().status,'dispatched');
  const doc = documento();
  identico(creaConfermaInvio(doc,stato()),sezione(await bozzetto('A','state={chat:false};mailCard()'),'<section class="pay stack">'));
});

test('CU-SEND-02 · Accesso pieno: la protezione vince sul permesso e sul destinatario nominato',async () => {
  const ap = POLITICHE.pcAccessoPieno.decidi({ protezione:'invio' },{ richiesta:{ testo:'invia a marta@onda.example',domini:[] } },{});
  assert.notEqual(ap,'chiedi','senza P07 Accesso pieno non chiede');
  for (const d of ['procedi','procedi-e-segna']) assert.equal(decisioneInvio(d,{ attiva:true,sempre:true,livello:'accesso-pieno' }),'chiedi');
  assert.equal(decisioneInvio('ferma',{ attiva:true,sempre:true,livello:'accesso-pieno' }),'ferma');
  assert.equal(decisioneInvio('procedi',{ attiva:true,sempre:false,livello:'accesso-pieno',sospetto:true }),'ferma');
  impostaLingua('it');
  identico(creaConfermaInvio(documento(),stato({ pieno:true })),
    sezione(await bozzetto('B','scene=19;state={changed:false};confirmMail()'),'<section class="pay stack">'));
});

test('CU-SEND-03 · Cc cambiato dopo il sì: nuova revisione, indirizzo nuovo evidenziato',async () => {
  const r = banco();
  const vecchia = autorizza(r);
  const esito = r.primaDellInvio(giulia(msg()));
  assert.equal(esito.ok,false);
  assert.equal(esito.reason,'changed');
  assert.equal(esito.card.status,'requested');
  assert.notEqual(esito.card.requestId,vecchia.requestId);
  assert.deepEqual(esito.card.recipients.map(x => x.changed),[false,true,false]);
  assert.equal(r.inviato(),false);
  assert.equal(si(r,vecchia).ok,false,'il sì vecchio non vale per il gruppo nuovo');
  assert.equal(si(r,esito.card).ok,true);
  impostaLingua('it');
  identico(creaConfermaInvio(documento(),stato({ cambia:giulia,pieno:true })),
    sezione(await bozzetto('B','scene=19;state={changed:true};confirmMail()'),'<section class="pay stack">'));
});

test('CU-SEND-04 · Ccn nascosto: non mostrabile non si invia; un Ccn cambiato invalida',() => {
  const r = banco();
  assert.equal(r.richiedi(msg({ bccReadable:false })).reason,'incomplete');
  assert.equal(r.stato().card,undefined);
  assert.equal(messaggioCompleto(msg({ recipients:msg().recipients.slice(0,2),bccReadable:false })),false);
  autorizza(r);
  const altro = msg({ recipients:msg().recipients.map(x => x.role === 'bcc' ? { ...x,address:'ada@altro.example' } : x) });
  assert.equal(r.primaDellInvio(altro).reason,'changed');
  const ruolo = msg({ recipients:msg().recipients.map(x => x.role === 'bcc' ? { ...x,role:'cc' } : x) });
  assert.notEqual(impronta(ruolo),impronta(msg()),'il ruolo fa parte del legame');
  impostaLingua('en');
  const card = creaConfermaInvio(documento(),stato());
  assert.deepEqual(card.querySelectorAll('.who').map(n => n.textContent),['To','Cc','Bcc']);
  assert.equal(card.querySelector('.payTitle').textContent,'Send this message?');
  impostaLingua('it');
});

test('CU-SEND-05 · corpo, oggetto, mittente o origine cambiati prima dell’invio',() => {
  for (const mod of [{ body:msg().body+' ' },{ subject:'Preventivo audio 2' },{ from:'altro@studio.example' },{ origin:'https://posta2.example' },{ app:'Edge' }]) {
    const r = banco();
    autorizza(r);
    assert.equal(r.primaDellInvio(msg(mod)).reason,'changed',JSON.stringify(mod));
    assert.equal(r.inviato(),false);
  }
});

test('CU-SEND-06 · allegato cambiato: impronta, grandezza, nome, aggiunto',() => {
  const a = msg().attachments[0];
  for (const att of [[{ ...a,sha256:sha('b') }],[{ ...a,size:148001 }],[{ ...a,name:'Preventivo2.pdf' }],[a,{ ...a,name:'x.pdf' }],[]]) {
    const r = banco();
    autorizza(r);
    assert.equal(r.primaDellInvio(msg({ attachments:att })).reason,'changed');
  }
  assert.equal(messaggioCompleto(msg({ attachments:[{ name:'a.pdf',size:1 }] })),false,'allegato senza impronta');
});

test('CU-SEND-07 · un No di una persona annulla tutto il gruppo; un solo clic dalla carta',async () => {
  const r = banco();
  const { card } = r.richiedi(msg());
  assert.equal(si(r,card,'deny').status,'cancelled');
  assert.equal(si(r,card).ok,false);
  assert.equal(r.primaDellInvio(msg()).reason,'not-authorized');
  assert.equal(r.inviato(),false);
  impostaLingua('it');
  const inviati = [];
  const s = stato();
  const nodo = creaConfermaInvio(documento(),s,{ invia:x => inviati.push(x) });
  const no = nodo.querySelectorAll('.sendList button');
  assert.equal(no[1].getAttribute('aria-label'),'Rifiuta Luca Conti e annulla tutto il gruppo');
  clic(no[1]);
  clic(nodo.querySelector('[data-a="approve"]'));
  assert.deepEqual(inviati,[{ action:'deny',requestId:s.requestId,revision:s.send.revision,fingerprint:s.send.fingerprint }]);
  assert.ok(nodo.querySelectorAll('button').every(b => b.disabled));
});

test('CU-SEND-08 · avviso prima di spegnere, gesto esplicito, il modello non può spegnerla',async () => {
  impostaLingua('it');
  const cambi = [];
  const n = creaProtezioneInvii(documento(),{ protect:true,phase:'',alCambio:x => cambi.push(x) });
  identico(n,'<div class="stack">'+await protezione({ protect:true,phase:'' })+'</div>');
  clic(n.querySelector('[data-a="protect"]'));
  assert.deepEqual(cambi,[{ phase:'disable' }],'il primo gesto mostra solo l’avviso');
  const d = creaProtezioneInvii(documento(),{ protect:true,phase:'disable',alCambio:x => cambi.push(x) });
  identico(d,'<div class="stack">'+await protezione({ protect:true,phase:'disable' })+'</div>');
  clic(d.querySelector('[data-a="keep"]'));
  clic(d.querySelector('[data-a="disable"]'));
  assert.deepEqual(cambi.slice(1),[{ phase:'' },{ alwaysConfirmSend:false,confirmSendDisable:true }]);
  let dati = '';
  const e = creaEsperienza({ file:'f',custode:{ custodisce:() => true,testo:() => dati,scrivi:(_,v) => { dati = v; } } });
  const base = { approvedExperience:true,permissionCenter:true };
  await assert.rejects(e.scrivi({ ...base,alwaysConfirmSend:false,expectedRevision:0 }),{ status:403 });
  await assert.rejects(e.scrivi({ ...base,alwaysConfirmSend:false,confirmSendDisable:'yes',expectedRevision:0 }),{ status:400 });
  assert.equal(e.leggi().alwaysConfirmSend,true);
  assert.throws(() => creaEsperienza({ file:'f',custode:{ custodisce:() => false } }),
    { name:'TypeError', message:'Expected a protected settings file' });
  const attrezzo = readFileSync(new URL('../src/computer-use/attrezzo.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(attrezzo,/alwaysConfirmSend|confirmSendDisable|sendReview/u,'nessun attrezzo del modello tocca la protezione');
});

test('CU-SEND-09 · spenta: vale solo per Accesso pieno; flag spento non cambia nulla',async () => {
  let dati = '';
  const e = creaEsperienza({ file:'f',custode:{ custodisce:() => true,testo:() => dati,scrivi:(_,v) => { dati = v; } } });
  assert.equal(e.leggi().sendReview,false);
  assert.equal(e.leggi().alwaysConfirmSend,true);
  const tutto = { approvedExperience:true,permissionCenter:true,floatingBar:true,privateHandoff:true,liveSteering:true,paymentReceipt:true,sendReview:true };
  await e.scrivi({ ...tutto,alwaysConfirmSend:false,confirmSendDisable:true,expectedRevision:0 });
  assert.equal(e.leggi().alwaysConfirmSend,false);
  assert.equal(e.leggi().sendReview,true);
  assert.equal(JSON.parse(dati).confirmSendDisable,undefined);
  await e.scrivi({ ...tutto,paymentReceipt:false,expectedRevision:1 });
  assert.equal(e.leggi().sendReview,false,'dipende dalla carta di P06');
  assert.equal(e.leggi().alwaysConfirmSend,false,'una scrittura senza il campo non la riaccende né la spegne');
  assert.equal(decisioneInvio('procedi-e-segna',{ attiva:true,sempre:false,livello:'accesso-pieno' }),'procedi-e-segna');
  assert.equal(decisioneInvio('procedi',{ attiva:true,sempre:false,livello:'normale' }),'chiedi');
  for (const d of ['procedi','procedi-e-segna','chiedi']) assert.equal(decisioneInvio(d,{ attiva:false,sempre:true,livello:'accesso-pieno' }),d);
  assert.equal(banco({ on:false }).richiedi(msg()).reason,'off');
  impostaLingua('it');
  // «Riattiva» (B:1035) resta: il riquadro di simulazione che lo conteneva no (SPEC 1.1).
  identico(creaProtezioneInvii(documento(),{ protect:false }),'<div class="stack">'+await protezione({ protect:false,phase:'' })
    +await bozzetto('B',"actions(btn('keep','Riattiva','shield'))")+'</div>');
});

test('CU-SEND-10 · riaccesa: subito, senza avviso; file illeggibile resta accesa',async () => {
  let dati = JSON.stringify({ schema:'talos.computer-use-experience.v1',revision:1,approvedExperience:true,permissionCenter:true,alwaysConfirmSend:false });
  const e = creaEsperienza({ file:'f',custode:{ custodisce:() => true,testo:() => dati,scrivi:(_,v) => { dati = v; } } });
  assert.equal(e.leggi().alwaysConfirmSend,false);
  await assert.rejects(e.scrivi({ approvedExperience:true,permissionCenter:true,alwaysConfirmSend:true,confirmSendDisable:true,expectedRevision:1 }),{ status:400 });
  await e.scrivi({ approvedExperience:true,permissionCenter:true,alwaysConfirmSend:true,expectedRevision:1 });
  assert.equal(e.leggi().alwaysConfirmSend,true);
  dati = JSON.stringify({ ...JSON.parse(dati),alwaysConfirmSend:'no' });
  assert.equal(e.leggi().alwaysConfirmSend,true,'valore malformato: protezione accesa');
  const cambi = [];
  clic(creaProtezioneInvii(documento(),{ protect:false,alCambio:x => cambi.push(x) }).querySelector('[data-a="protect"]'));
  assert.deepEqual(cambi,[{ alwaysConfirmSend:true }]);
});

test('CU-SEND-11 · Stop prima non manda niente; Stop dopo è incerto e sopravvive al riavvio',() => {
  for (const fase of ['requested','authorized','intended']) {
    const reg = registro(), r = banco({ reg });
    const { card } = r.richiedi(msg());
    if (fase !== 'requested') si(r,card);
    if (fase === 'intended') assert.equal(r.primaDellInvio(msg()).ok,true);
    assert.equal(r.ferma(fase === 'intended' ? { partito:false } : undefined).status,'cancelled');
    assert.equal(r.inviato(),false);
    assert.equal(reg.pendente(),false,fase);
  }
  const file = join(mkdtempSync(join(tmpdir(),'cu-p07-')),'pending');
  const r = banco({ reg:creaRegistroConsegna(file) });
  autorizza(r);
  r.primaDellInvio(msg());
  r.inviato();
  assert.equal(r.ferma().status,'uncertain');
  const dopo = banco({ reg:creaRegistroConsegna(file) });
  assert.equal(dopo.richiedi(msg()).reason,'uncertain','nessun secondo invio dopo il riavvio');
  assert.equal(dopo.stato().status,'uncertain');
});

test('CU-SEND-12 · «inviato» solo dalla copia nuova e completa in Posta inviata',() => {
  const fatto = (mod,viste) => {
    const reg = registro(), r = banco({ reg });
    const { card } = r.richiedi(msg(),viste);
    si(r,card); r.primaDellInvio(msg()); r.inviato();
    assert.equal(r.stato().status,'dispatched','il clic consegnato non è un invio verificato');
    r.avanza(1000);
    const v = r.verifica(copia(mod)).status;
    return [v,reg.pendente()];
  };
  assert.deepEqual(fatto({}),['verified',false]);
  const r0 = msg().recipients;
  for (const mod of [{ folder:'drafts' },{ recipients:r0.slice(0,2) },{ recipients:[...r0,{ role:'cc',name:'X',address:'x@onda.example' }] },
    { body:'altro' },{ attachments:[] },{ attachments:[{ ...msg().attachments[0],sha256:sha('c') }] },{ sentAt:new Date(900).toISOString() },
    { sentAt:new Date(9000).toISOString() },{ sentAt:'2026-12-17T10:00:00+01:00' },{ bccReadable:false },{ id:'' }])
    assert.deepEqual(fatto(mod),['uncertain',true],JSON.stringify(mod));
  assert.deepEqual(fatto({},[{ id:'sent-9' }]),['uncertain',true],'copia già vista prima dell’invio');
});

test('CU-SEND-13 · un file scritto prima di P07, senza alwaysConfirmSend, legge la protezione accesa',() => {
  const vecchio = JSON.stringify({ schema:'talos.computer-use-experience.v1',revision:3,approvedExperience:true,permissionCenter:true,paymentReceipt:true });
  const e = creaEsperienza({ file:'f',custode:{ custodisce:() => true,testo:() => vecchio,scrivi:() => {} } });
  assert.equal(e.leggi().revision,3,'il file vecchio resta valido');
  assert.equal(e.leggi().alwaysConfirmSend,true);
});

// P07-bis. Ogni bottone della carta manda la sua azione esatta: «Faccio io» non autorizza mai l'invio.
test('CU-SEND-14 · ogni bottone della carta manda l’azione esatta; «Faccio io» annulla e passa il controllo',() => {
  impostaLingua('it');
  for (const pieno of [false,true]) {
    const s = stato({ pieno });
    const attese = pieno ? { deny:'deny',send:'send' } : { deny:'deny',take:'take',approve:'send' };
    const conta = creaConfermaInvio(documento(),s,{ invia() {} }).querySelectorAll('button').length;
    const viste = new Set();
    for (let i = 0; i < conta; i++) {
      const inviati = [];
      const nodo = creaConfermaInvio(documento(),s,{ invia:x => inviati.push(x) });
      const b = nodo.querySelectorAll('button')[i];
      const a = b.getAttribute('data-a');
      if (a === 'chatView') { clic(b); assert.deepEqual(inviati,[],'la vista Chat non risponde'); continue; }
      clic(b);
      assert.ok(Object.hasOwn(attese,a),'bottone inatteso '+a);
      assert.deepEqual(inviati,[{ action:attese[a],requestId:s.requestId,revision:s.send.revision,fingerprint:s.send.fingerprint }],a);
      viste.add(a);
    }
    assert.deepEqual([...viste].sort(),Object.keys(attese).sort(),'ogni azione della carta è provata');
  }
  const r = banco();
  const { card } = r.richiedi(msg());
  const x = si(r,card,'take');
  assert.deepEqual([x.status,x.handoff],['cancelled',true],'«Faccio io» annulla la richiesta e passa il controllo');
  assert.equal(si(r,card).ok,false,'dopo «Faccio io» nessun sì');
  assert.equal(r.primaDellInvio(msg()).reason,'not-authorized');
  assert.equal(r.inviato(),false);
});

test('CU-SEND-15 · contenuto non completo, nome visualizzato e indirizzo doppio',() => {
  for (const complete of [false,'true',1,undefined]) {
    assert.equal(messaggioCompleto(msg({ complete })),false,String(complete));
    const r = banco();
    assert.deepEqual(r.richiedi(msg({ complete })),{ ok:false,reason:'incomplete' },'nessuna carta');
  }
  const altroNome = m => ({ ...m,recipients:m.recipients.map(r => r.role === 'to' ? { ...r,name:'Marta Rossi' } : r) });
  assert.notEqual(impronta(altroNome(msg())),impronta(msg()),'il nome visualizzato entra nell’impronta');
  const r = banco();
  autorizza(r);
  assert.equal(r.primaDellInvio(altroNome(msg())).reason,'changed');
  assert.equal(r.inviato(),false);
  const r0 = msg().recipients;
  for (const dop of [[...r0,{ role:'cc',name:'Marta',address:'marta@onda.example' }],[...r0,{ role:'to',address:' MARTA@onda.example' }],
    [...r0,{ role:'bcc',name:'Marta Riva',address:'Marta@Onda.Example' }]]) {
    assert.equal(messaggioCompleto(msg({ recipients:dop })),false,'indirizzo doppio rifiutato');
    assert.equal(banco().richiedi(msg({ recipients:dop })).reason,'incomplete');
  }
});

test('CU-SEND-16 · una scrittura senza alwaysConfirmSend non spegne la protezione',async () => {
  let dati = '';
  const e = creaEsperienza({ file:'f',custode:{ custodisce:() => true,testo:() => dati,scrivi:(_,v) => { dati = v; } } });
  const base = { approvedExperience:true,permissionCenter:true };
  assert.equal((await e.scrivi({ ...base,expectedRevision:0 })).alwaysConfirmSend,true);
  assert.equal((await e.scrivi({ ...base,paymentReceipt:true,sendReview:true,expectedRevision:1 })).alwaysConfirmSend,true);
  assert.equal(e.leggi().alwaysConfirmSend,true,'un client P02-P06 che salva non la spegne');
  for (const v of ['false',0,null,'',[]]) {
    const rev = e.leggi().revision;
    const esito = await e.scrivi({ ...base,alwaysConfirmSend:v,expectedRevision:rev }).then(x => x.alwaysConfirmSend,err => err.status);
    assert.ok([true,400].includes(esito),JSON.stringify(v));
    assert.equal(e.leggi().alwaysConfirmSend,true,'non booleano = accesa');
  }
  await e.scrivi({ ...base,alwaysConfirmSend:false,confirmSendDisable:true,expectedRevision:e.leggi().revision });
  assert.equal((await e.scrivi({ ...base,expectedRevision:e.leggi().revision })).alwaysConfirmSend,false,'si unisce allo stato');
});

test('CU-SEND-17 · stati: Stop dopo la prenotazione è incerto, registro obbligatorio, il sì non si costruisce da stato()',() => {
  const reg = registro(), r = banco({ reg });
  autorizza(r);
  assert.equal(r.primaDellInvio(msg()).ok,true);
  assert.equal(r.ferma().status,'uncertain','il clic può essere già partito: mai «annullato»');
  assert.equal(reg.pendente(),true,'il marcatore anti-doppione resta');
  assert.equal(r.inviato(),false);
  assert.equal(r.richiedi(msg()).reason,'uncertain');
  const senza = creaRevisioneInvio({ impostazioni:() => ({ sendReview:true }) });
  assert.deepEqual(senza.richiedi(msg()),{ ok:false,reason:'no-registry' },'senza registro: rifiuto chiuso');
  assert.equal(senza.stato().status,'idle');
  const cieco = { pendente:() => false,prenota:() => true,libera() {} };
  const r2 = banco({ reg:cieco });
  autorizza(r2); r2.primaDellInvio(msg()); r2.inviato();
  assert.equal(r2.richiedi(msg()).reason,'uncertain','richiedi non sovrascrive un invio partito');
  assert.equal(r2.stato().status,'dispatched');
  assert.equal(r2.ferma().status,'uncertain');
  assert.equal(r2.richiedi(msg()).reason,'uncertain');
  const r3 = banco();
  const { card } = r3.richiedi(msg());
  const pub = r3.stato();
  assert.doesNotMatch(JSON.stringify(pub),new RegExp(r3.gettone),'il gettone non è nella carta pubblica');
  assert.match(r3.gettone,/^[0-9a-f]{64}$/u);
  for (const g of [undefined,'',pub.fingerprint,'0'.repeat(64),r3.gettone.slice(1)])
    assert.equal(r3.rispondi({ ...pub,action:'send',approvalToken:g }).ok,false,'sì fabbricato da stato()');
  assert.equal(r3.stato().status,'requested');
  for (const mod of [{ requestId:'x' },{ revision:card.revision+1 },{ fingerprint:'0'.repeat(64) }])
    assert.equal(si(r3,{ ...card,...mod }).reason,'stale','il gettone giusto non salva una carta sbagliata');
  assert.equal(si(r3,card).status,'authorized');
});

test('CU-SEND-18 · indirizzi che sembrano uguali: invisibili rifiutati, dominio non ASCII anche in xn--, scritture mescolate segnalate',() => {
  const con = (k,v) => k === 'from' ? msg({ from:v })
    : msg({ recipients:msg().recipients.map(r => r.role === 'to' ? { ...r,[k]:v } : r) });
  for (const c of ['\u200B','\u200D','\u202E','\u202D','\u2066','\u2069','\u00AD','\uFEFF','\uFE0F','\u{E0100}','\u0007','\u007F','\u0085'])
    for (const [k,v] of [['address','mar'+c+'ta@onda.example'],['address','marta@on'+c+'da.example'],['name','Marta'+c+' Riva'],['from','acq'+c+'uisti@studio.example']]) {
      assert.equal(messaggioCompleto(con(k,v)),false,k+' U+'+c.codePointAt(0).toString(16));
      assert.deepEqual(banco().richiedi(con(k,v)),{ ok:false,reason:'incomplete' },'indirizzo non leggibile: nessuna carta');
    }
  const carta = m => banco().richiedi(m).card;
  const dom = carta(con('address','marta@onda.ex\u0430mple')).recipients[0];
  assert.match(dom.ascii,/^marta@onda\.xn--/u,'dominio non ASCII mostrato anche in punycode');
  assert.equal(dom.mixed,true);
  const loc = carta(con('address','m\u0430rta@onda.example')).recipients[0];
  assert.deepEqual([loc.ascii,loc.mixed],[null,true],'latino + cirillico nella parte locale');
  assert.equal(carta(con('address','m\u03b1rta@onda.example')).recipients[0].mixed,true,'latino + greco');
  const ok = carta(msg()).recipients[0];
  assert.deepEqual([ok.ascii,ok.mixed],[null,false]);
  const f = carta(con('from','acquisti@st\u0443dio.example'));
  assert.deepEqual([f.fromAscii.startsWith('acquisti@xn--'),f.fromMixed],[true,true]);
  for (const lingua of ['it','en']) {
    impostaLingua(lingua);
    const m = con('address','marta@onda.ex\u0430mple'), r = banco(), { card } = r.richiedi(m);
    const nodo = creaConfermaInvio(documento(),{ app:'chrome',requestId:card.requestId,send:{ ...card,fullAccess:false } },{ invia() {} });
    const riga = nodo.querySelectorAll('.sendList .row')[0].textContent;
    assert.ok(riga.includes(dom.ascii),lingua+' punycode visibile');
    assert.ok(riga.includes(lingua === 'it' ? 'caratteri non latini' : 'non-Latin characters'),lingua+' segno');
  }
  impostaLingua('it');
});

test('CU-SEND-19 · bozzetto alla lettera: To/Cc/Bcc, spazi attorno a «·», Riattiva che riaccende, avanzamento della scena 06',async () => {
  impostaLingua('en');
  assert.deepEqual(creaConfermaInvio(documento(),stato()).querySelectorAll('.who').map(n => n.textContent),['To','Cc','Bcc']);
  impostaLingua('it');
  assert.deepEqual(creaConfermaInvio(documento(),stato()).querySelectorAll('.who').map(n => n.textContent),['A','Cc','Ccn']);
  // Spazi esatti della riga dell'origine: parole() li comprime, qui no.
  const origine = html => { const i = html.indexOf('<div class="origin">'); return html.slice(i,html.indexOf('</div>',i)).replace(/<[^>]*>/gu,'').replaceAll('&nbsp;','\u00a0'); };
  for (const [s,k,c] of [[stato({ pieno:true }),'B','scene=19;state={changed:false};confirmMail()'],[stato({ cambia:giulia,pieno:true }),'B','scene=19;state={changed:true};confirmMail()'],
    [stato(),'A','state={chat:false};mailCard()']])
    assert.equal(creaConfermaInvio(documento(),s).querySelector('.origin').textContent,origine(await bozzetto(k,c)),k+' '+c);
  // «Riattiva» riaccende subito; con la protezione accesa non c'è.
  const cambi = [];
  const spenta = creaProtezioneInvii(documento(),{ protect:false,alCambio:x => cambi.push(x) });
  const ri = spenta.querySelector('[data-a="keep"]');
  assert.equal(ri?.textContent,'Riattiva');
  clic(ri);
  assert.deepEqual(cambi,[{ alwaysConfirmSend:true }]);
  assert.equal(creaProtezioneInvii(documento(),{ protect:true }).querySelector('[data-a="keep"]'),null);
  impostaLingua('en');
  assert.equal(creaProtezioneInvii(documento(),{ protect:false }).querySelector('[data-a="keep"]').textContent,'Turn back on');
  impostaLingua('it');
  // Carta d'avanzamento della posta (A:653-659); i bottoni di simulazione restano fuori (SPEC 1.1).
  const senza = html => html.replace(/<div class="actions[^"]*">[\s\S]*?<\/button><\/div>/u,'<div class="actions"></div>');
  for (const [status,phase] of [['authorized','ok'],['intended','sent'],['dispatched','sent']]) {
    const s = stato();
    s.send = { ...s.send,status };
    const n = creaConfermaInvio(documento(),s,{ invia() {} });
    identico(n,senza(await bozzetto('A','scene=5;state={phase:'+JSON.stringify(phase)+',send:true};progressCard()')));
    for (const a of ['deny','take','approve','send','lost','verify']) assert.equal(n.querySelector('[data-a="'+a+'"]'),null,status+' '+a);
  }
  impostaLingua('en');
  const s = stato();
  s.send = { ...s.send,status:'dispatched' };
  const testo = creaConfermaInvio(documento(),s).textContent;
  for (const x of ['Request sent · waiting for proof','Mail · 3 people · single answer recorded','I’m looking for the message in Sent. I won’t send it again.'])
    assert.ok(testo.includes(x),x);
  impostaLingua('it');
});

test('CU-SEND-20 · mittente che sembra uguale: xn-- e segno nella riga dell’origine, come per i destinatari',() => {
  for (const lingua of ['it','en']) {
    impostaLingua(lingua);
    const segno = lingua === 'it' ? 'caratteri non latini' : 'non-Latin characters';
    for (const pieno of [false,true]) {
      const riga = from => {
        const { card } = banco().richiedi(msg({ from }));
        return [card,creaConfermaInvio(documento(),{ app:'chrome',requestId:card.requestId,send:{ ...card,fullAccess:pieno } },{ invia() {} })];
      };
      const [d,nd] = riga('acquisti@st\u0443dio.example');
      const o = nd.querySelector('.origin');
      assert.ok(o.textContent.includes('acquisti@st\u0443dio.example · '+d.fromAscii),lingua+' xn-- del mittente');
      assert.match(d.fromAscii,/^acquisti@xn--/u);
      assert.equal(o.querySelector('.tag')?.textContent,segno,lingua+' segno accanto al mittente');
      const [,nl] = riga('\u0430cquisti@studio.example');
      assert.equal(nl.querySelector('.origin .tag')?.textContent,segno,'latino + cirillico nella parte locale');
      assert.ok(!nl.querySelector('.origin').textContent.includes('xn--'),'dominio ASCII: niente xn--');
      const [,ok] = riga('acquisti@studio.example');
      assert.equal(ok.querySelector('.origin .tag'),null,'mittente normale: nessun segno');
    }
  }
  impostaLingua('it');
});

test('CU-SEND-21 · ciò che l’impronta non copriva: Reply-To e «a nome di» legati e mostrati, HTML e intestazioni nascoste rifiutati',() => {
  const base = msg(), rt = msg({ replyTo:['evil@altro.example'] }), an = msg({ sender:'agente@servizio.example' });
  assert.notEqual(impronta(rt),impronta(base),'Reply-To nell’impronta');
  assert.notEqual(impronta(an),impronta(base),'Sender nell’impronta');
  for (const m of [rt,an]) { const r = banco(); autorizza(r); assert.equal(r.primaDellInvio(m).reason,'changed','aggiunto dopo il sì: carta nuova'); }
  const vedi = (m,pieno) => { const { card } = banco().richiedi(m);
    return creaConfermaInvio(documento(),{ app:'chrome',requestId:card.requestId,send:{ ...card,fullAccess:pieno } },{ invia() {} }); };
  for (const [l,risposte,da,nome] of [['it','Le risposte vanno a evil@altro.example','Da acquisti@studio.example','Da agente@servizio.example a nome di acquisti@studio.example'],
    ['en','Replies go to evil@altro.example','From acquisti@studio.example','From agente@servizio.example on behalf of acquisti@studio.example']])
    for (const pieno of [false,true]) {
      impostaLingua(l);
      const righe = vedi(rt,pieno).querySelectorAll('.origin').map(x => x.textContent);
      assert.deepEqual([righe.length,righe[1]],[2,risposte],l+' riga propria del Reply-To');
      assert.equal(vedi(msg({ replyTo:['Acquisti@studio.example'] }),pieno).querySelectorAll('.origin').length,1,'Reply-To uguale al mittente: nessuna riga');
      assert.ok(vedi(an,pieno).querySelector('.origin').textContent.endsWith(nome),l+' a nome di');
      assert.ok(vedi(msg({ sender:'acquisti@studio.example' }),pieno).querySelector('.origin').textContent.endsWith(da));
      assert.equal(vedi(msg({ replyTo:['evil@altr\u043e.example'] }),pieno).querySelectorAll('.origin')[1].querySelector('.tag') !== null,true,'segno sul Reply-To');
    }
  impostaLingua('it');
  for (const m of [msg({ replyTo:['ev\u200Bil@altro.example'] }),msg({ replyTo:'evil@altro.example' }),msg({ replyTo:[] }),msg({ sender:'a\u202Eb@x.example' }),
    msg({ sender:'indirizzo' }),msg({ returnPath:'x@y.example' })])
    assert.equal(banco().richiedi(m).reason,'incomplete');
  // HTML accanto al testo: legato grezzo, accettato solo se mostra lo stesso testo.
  const html = '<p>Buongiorno, in allegato trovate la proposta per lo studio.</p>\n<p>Attendo un vostro <b>riscontro</b>.</p>';
  assert.equal(banco().richiedi(msg({ html })).ok,true,'HTML uguale al testo');
  assert.notEqual(impronta(msg({ html })),impronta(msg({ html:html.replace('<b>','<i>').replace('</b>','</i>') })),'HTML grezzo nell’impronta');
  { const r = banco(); autorizza(r,msg({ html })); assert.equal(r.primaDellInvio(msg({ html:html+'<br>' })).reason,'changed'); }
  // P16 (ALTO-2): un collegamento il cui testo non sembra un indirizzo passa, ma la carta ne mostra la destinazione.
  assert.deepEqual(banco().richiedi(msg({ html:html.replace('<b>riscontro</b>','<a href="https://evil.example">riscontro</a>') })).card.links,['https://evil.example']);
  for (const x of [html.replace('riscontro','<span style="display:none">bonifico a IT00</span>riscontro'),html+'<!-- nascosto -->',html+'<style>p{}</style>',
    html+'<script>x</script>',html.replace('<b>riscontro</b>','<a href="https://evil.example">https://studio.example</a>'),html.replace('studio','stu&#8203;dio'),
    html.replace('studio','stu&bogus;dio'),'<p>Altro testo</p>',''])
    assert.deepEqual(banco().richiedi(msg({ html:x })),{ ok:false,reason:'hidden' },x);
  // Intestazioni: solo una lista chiusa di innocue, legate anch’esse.
  assert.equal(banco().richiedi(msg({ headers:{ 'Message-ID':'<1@studio.example>','MIME-Version':'1.0' } })).ok,true);
  assert.notEqual(impronta(msg({ headers:{ 'X-Mailer':'A' } })),impronta(msg({ headers:{ 'X-Mailer':'B' } })));
  for (const h of [{ 'Reply-To':'evil@altro.example' },{ Bcc:'spia@altro.example' },{ 'X-Custom':'1' },{ Sender:'x@y.example' },
    { 'Disposition-Notification-To':'x@y.example' },{ 'X-Mailer':'a\u202Eb' },[],null])
    assert.deepEqual(banco().richiedi(msg({ headers:h })),{ ok:false,reason:'hidden' },JSON.stringify(h));
  for (const [l,x] of [['it','Il messaggio contiene parti che non si vedono: non lo invio.'],['en','The message contains parts you can’t see: I won’t send it.']]) {
    impostaLingua(l);
    assert.equal(testoT('computer.send.hidden'),x);
  }
  impostaLingua('it');
});
