import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { indirizzoConsentito, creaScheda, alberoSemplice, QUIETE_MS, QUIETE_RAPIDA_MS, TETTO_QUIETE_MS, TETTO_NODI, TETTO_CAMPI } from '../chrome/scheda.mjs';

test('AX01 MV3 locale senza ingressi dalla pagina', () => {
  const m = JSON.parse(readFileSync(new URL('../chrome/manifest.json',import.meta.url)));
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.permissions.sort(),['debugger','nativeMessaging','sidePanel','storage','tabs'].sort());
  assert.equal(m.incognito,'not_allowed');
  for (const key of ['host_permissions','content_scripts','web_accessible_resources','externally_connectable','key']) assert.equal(key in m,false);
  assert.match(m.content_security_policy.extension_pages,/connect-src 'none'/);
  assert.equal(m.side_panel.default_path,'pannello.html');
});
test('AX02 rifiuta indirizzi sensibili e credenziali', () => {
  for (const host of ['me:pass@esempio.it','bank.example','mia-banca.it','paypal.com']) {
    assert.equal(indirizzoConsentito('https://'+host+'/'),false,host);
  }
  for (const url of ['chrome://settings','file:///c:/','http://example.org','https://me:pass@esempio.it','https://bank.example','https://mia-banca.it','https://a.test/%6cogin','https://a.test/checkout','https://a.test/?token=abc','https://accounts.google.com/','https://paypal.com','https://a.test/password','https://a.test/oauth/authorize']) {
    assert.equal(indirizzoConsentito(url), false, url);
  }
  assert.equal(indirizzoConsentito('https://www.esempio.it/modulo'),true);
});
test('AX03 nuova scheda, URL in transito e Stop impediscono attach', async () => {
  let tab = { id:7, windowId:3, active:true, url:'https://demo.test/', status:'complete' };
  const handlers = { addListener() {}, removeListener() {} };
  let attach = 0;
  const s = creaScheda({ tabs:{ query:async()=>[tab],onUpdated:handlers,onRemoved:handlers,onActivated:handlers },
    debugger:{ attach:async()=>{attach++},onDetach:handlers } });
  const target = await s.esegui({op:'target'});
  const read = signal => s.esegui({op:'read', target}, signal);
  await assert.rejects(read(AbortSignal.abort()),{ name:'AbortError' });
  tab = { ...tab, pendingUrl:'https://demo.test/next' };
  await assert.rejects(read(),{ message:'sensitive' });
  tab = { ...tab, pendingUrl:undefined, id:8 };
  await assert.rejects(read(),{ message:'changed' });
  assert.equal(attach,0);
  s.close();
});
test('AX04 anche un sito delicato ricordato dal desktop resta negato',()=>{
  for(const name of ['www.unicredit.it','mail.google.com','pay.google.com','idmsa.apple.com','www.poste.it','bitwarden.com']){
    assert.equal(indirizzoConsentito('https://'+name+'/'),false,name);
  }
});
let prossimo = 100;
const nodo = (tag,attrs={},extra={}) => ({nodeType:1,nodeName:tag.toUpperCase(),localName:tag,backendNodeId:prossimo++,attributes:Object.entries(attrs).flat(),...extra});
const testo = value => ({nodeType:3,nodeName:'#text',nodeValue:value});
const pagina = (...children) => ({nodeType:9,nodeName:'#document',children:[nodo('html',{},{children:[nodo('body',{},{children})]})]});
const ombra = (type,...children) => ({nodeType:11,nodeName:'#document-fragment',shadowRootType:type,children});
const ospite = (type,...children) => nodo('div',{},{shadowRoots:[ombra(type,...children)]});
test('AX05 albero del debugger: segreti e incastri negati dentro shadow root chiusi, aperti e annidati', () => {
  const vietati = [
    nodo('input',{type:'password'}), nodo('input',{type:'PassWord'}), nodo('input',{type:'file'}),
    nodo('input',{autocomplete:'cc-number'}), nodo('input',{autocomplete:'section-a billing CC-CSC'}),
    nodo('select',{autocomplete:'cc-exp-month'}), nodo('input',{autocomplete:'one-time-code'}),
    nodo('x-campo',{autocomplete:'current-password'}), nodo('x-campo',{autocomplete:'new-password'}),
    nodo('input',{name:'cvv'}), nodo('textarea',{'aria-label':'Codice OTP'}), nodo('div',{contenteditable:'',id:'iban'}),
    nodo('iframe'), nodo('frame'), nodo('embed'), nodo('object'), nodo('fencedframe'),
    nodo('div',{},{contentDocument:pagina()}),
  ];
  for (const bad of vietati) {
    const label = JSON.stringify(bad).slice(0,90);
    assert.equal(alberoSemplice(pagina(bad)),false,'pagina '+label);
    for (const type of ['closed','open','user-agent']) assert.equal(alberoSemplice(pagina(ospite(type,nodo('label',{},{children:[bad]})))),false,type+' '+label);
    assert.equal(alberoSemplice(pagina(ospite('open',nodo('section',{},{children:[ospite('closed',bad)]})))),false,'annidato '+label);
  }
  const innocui = [
    pagina(nodo('input',{id:'city',name:'city',type:'text'})),
    pagina(ospite('closed',nodo('label',{},{children:[nodo('input',{id:'nota',autocomplete:'off'})]}))),
    pagina(ospite('open',nodo('select',{autocomplete:'country-name'}),nodo('form',{autocomplete:'on'}))),
    pagina(nodo('input',{type:'text'},{shadowRoots:[ombra('user-agent',nodo('div'))]})),
    // Il contenuto di <template> è inerte: fuori dall'albero AX e dal controllo, come in documentoSemplice.
    pagina(nodo('template',{},{templateContent:ombra(undefined,nodo('input',{type:'password'}))})),
    pagina(nodo('div',{'data-kind':'password'},{children:[nodo('p',{id:'otp'})]})),
  ];
  for (const ok of innocui) assert.equal(alberoSemplice(ok),true,JSON.stringify(ok).slice(0,120));
  for (const rotto of [null,undefined,'x',{nodeType:9,children:'x'},{nodeType:9,children:[null]},pagina(nodo('div',{},{shadowRoots:{}}))]) {
    assert.equal(alberoSemplice(rotto),false,JSON.stringify(rotto));
  }
  const tanti = n => pagina(...Array.from({length:n},()=>nodo('p')));
  assert.equal(alberoSemplice(tanti(TETTO_NODI-3)),true);
  assert.equal(alberoSemplice(tanti(TETTO_NODI-2)),false);
});
test('AX06 la quiete della rilettura è almeno mezzo secondo e ha un tetto', () => {
  assert.equal(QUIETE_MS,500);
  assert.ok(TETTO_QUIETE_MS >= 4*QUIETE_MS && TETTO_QUIETE_MS <= 5000);
});
// Campo finto su cui gira il vero `controllo` (fasi before, write, undo, after): l'annullo si prova sul valore, non sugli argomenti.
class Campo {
  constructor(doc, value) { Object.assign(this,{ownerDocument:doc,value,type:'text',id:'city',name:'city',localName:'input',isConnected:true,readOnly:false,form:null,ascolti:[]}); }
  matches() { return false; } closest() { return null; } getClientRects() { return [1]; } getRootNode() { return this.ownerDocument; }
  addEventListener(type, fn) { this.ascolti.push([type,fn]); }
  dispatchEvent(e) { for (const [type,fn] of this.ascolti) if (type === e.type) fn.call(this,e); return true; }
}
function campoVero(value) {
  const document = {querySelectorAll:()=>[1],getElementsByName:()=>[1]}, el = new Campo(document,value);
  const env = {location:{href:'https://demo.test/'},document,getComputedStyle:()=>({visibility:'visible'}),HTMLInputElement:Campo,
    HTMLTextAreaElement:class {},CSS:{escape:x=>x},Event:class { constructor(type) { this.type = type; } }};
  el.esegui = (decl, args) => new Function(...Object.keys(env),'return ('+decl+')')(...Object.values(env)).apply(el,args.map(x=>x.value));
  return el;
}
function finta({root, settle = {stable:true}, after = {matches:true,actual:'Roma'}, ruolo = 'textbox', chiaro = true, eventi = false, alScrivere, alDocumento, ax, elemento, primaDi = {}} = {}) {
  const tab = { id:7, windowId:3, active:true, url:'https://demo.test/', status:'complete' };
  const handlers = { addListener() {}, removeListener() {} }, log = [], calls = [], ascolti = new Set();
  const stato = {root:root ?? pagina(nodo('input',{id:'city'})), chiaro};
  const emetti = (tabId, method) => { for (const fn of ascolti) fn({tabId},method,{}); };
  const fasi = ruolo === 'textbox' ? {before:{matches:false,actual:'Tren'},write:{matches:true,actual:null},settle,after,undo:{undone:true}}
    : {before:{state:[null,'false']},write:{state:[null,'true']},settle,after:{state:[null,'true']}};
  const fisse = {'Page.getFrameTree':{frameTree:{frame:{id:'f',loaderId:'l'}}},'Page.createIsolatedWorld':{executionContextId:1},
    'DOM.resolveNode':{object:{objectId:'o'}},
    'Accessibility.getFullAXTree':{nodes:ax ?? [{backendDOMNodeId:5,role:{value:ruolo},name:{value:'Città'}}]}};
  const api = { tabs:{ query:async()=>[tab],onUpdated:handlers,onRemoved:handlers,onActivated:handlers },
    debugger:{ onDetach:handlers, attach:async()=>{}, detach:async()=>{}, sendCommand:async (d,method,args)=>{
      calls.push([method,args]);
      if (method === 'DOM.getDocument') { log.push(method); const root = stato.root; alDocumento?.({stato,emetti}); return {root}; }
      if (method === 'DOM.resolveNode' && args.backendNodeId !== 5) { log.push(method); return {object:{objectId:'campo'+args.backendNodeId}}; }
      if (method !== 'Runtime.callFunctionOn') { log.push(method); return fisse[method]; }
      const fase = args.objectId ? args.arguments[2].value : /campiInChiaro/.test(args.functionDeclaration) ? 'stile' : 'documento';
      log.push(fase);
      if (fase === 'write') alScrivere?.({stato,emetti});
      primaDi[fase]?.({stato,elemento});
      if (elemento && args.objectId && fase !== 'settle') return {result:{value:elemento.esegui(args.functionDeclaration,args.arguments)}};
      return {result:{value:fase === 'documento' ? true : fase === 'stile' ? stato.chiaro : fasi[fase]}};
    } } };
  if (eventi) api.debugger.onEvent = { addListener:fn=>ascolti.add(fn), removeListener:fn=>ascolti.delete(fn) };
  return {api,log,calls,stato,ascolti};
}
async function scritturaFinta(opts) {
  const f = finta(opts), s = creaScheda(f.api);
  const target = await s.esegui({op:'target'});
  const {items} = await s.esegui({op:'read',target});
  f.log.length = 0;
  f.calls.length = 0;
  const action = opts?.ruolo === 'button' ? {type:'press',ref:items[0].ref} : {type:'type',ref:items[0].ref,text:'Roma'};
  return {...f,r:await s.esegui({op:'act',target,action})};
}
test('AX07 scrittura: quiete, poi albero, e la rilettura è l\'ultimo comando prima della risposta', async () => {
  const ok = await scritturaFinta();
  assert.equal(ok.r.verified,true);
  assert.equal(ok.r.actual,'Roma');
  assert.deepEqual(ok.log.filter(x=>['before','write','settle','after'].includes(x)),['before','write','settle','after']);
  // Dopo la rilettura partono solo lo spegnimento degli eventi DOM e la guardia (giro 7), mai un'altra lettura del campo.
  const dopo = ok.log.slice(ok.log.lastIndexOf('after')+1);
  assert.ok(dopo.every(x=>['DOM.disable','documento'].includes(x)) && dopo.filter(x=>x==='documento').length <= 1,dopo.join(' '));
  assert.ok(ok.log.lastIndexOf('Accessibility.getFullAXTree') > ok.log.indexOf('settle'),ok.log.join(' '));
  const settle = ok.calls.find(([m,a])=>m==='Runtime.callFunctionOn' && a.objectId && a.arguments[2].value==='settle')[1];
  assert.deepEqual(settle.arguments.slice(4).map(x=>x.value),[QUIETE_RAPIDA_MS,TETTO_QUIETE_MS]);
  assert.equal(settle.awaitPromise,true);
  assert.equal(settle.returnByValue,true);
  const alberi = ok.calls.filter(([m])=>m==='DOM.getDocument');
  assert.ok(alberi.length >= 3,'albero prima della scrittura e dopo: '+alberi.length);
  for (const [,args] of alberi) assert.deepEqual(args,{depth:-1,pierce:true});
  assert.ok(ok.log.indexOf('DOM.getDocument') < ok.log.indexOf('write'));
  // Valore giusto all'ultima lettura ma mai fermo: non verificato. Valore diverso: non verificato.
  assert.equal((await scritturaFinta({settle:{stable:false}})).r.verified,false);
  assert.equal((await scritturaFinta({settle:{}})).r.verified,false);
  const diverso = await scritturaFinta({after:{matches:false,actual:'Milano'}});
  assert.equal(diverso.r.verified,false);
  assert.equal(diverso.r.actual,'Milano');
  // Un gesto di pressione non aspetta la quiete del valore, e rilegge comunque per ultimo.
  const press = await scritturaFinta({ruolo:'button'});
  assert.equal(press.r.verified,true);
  assert.equal(press.log.includes('settle'),false);
  assert.equal(press.log.at(-1),'after');
  // Segreto in uno shadow root chiuso: nessuna lettura, nessuna scrittura.
  const chiusa = finta({root:pagina(ospite('closed',nodo('input',{type:'password'})))}), s = creaScheda(chiusa.api);
  await assert.rejects(s.esegui({op:'read',target:await s.esegui({op:'target'})}),/^Error: sensitive$/);
  assert.equal(chiusa.log.includes('Accessibility.getFullAXTree'),false);
});

test('AX08 autocomplete in maiuscolo su un elemento che non è un campo di testo', () => {
  const page = el => ({nodeType:9,children:[{nodeType:1,localName:'html',children:[el]}]});
  assert.equal(alberoSemplice(page({nodeType:1,localName:'select',attributes:['autocomplete','CC-EXP-MONTH']})), false);
  assert.equal(alberoSemplice(page({nodeType:1,localName:'select',attributes:['autocomplete','Section-A Current-Password']})), false);
  assert.equal(alberoSemplice(page({nodeType:1,localName:'select',attributes:['autocomplete','country']})), true);
});
test('AX09 parole del segreto nelle lingue di TALOS, testo delle etichette e maschera in linea, anche negli shadow root', () => {
  const vietati = [
    nodo('input',{'aria-label':"Parola d'accesso"}), nodo('input',{'aria-label':'Parola d’accesso'}), nodo('input',{placeholder:'parola_d_accesso'}),
    nodo('input',{placeholder:"Parola d'ordine"}), nodo('input',{name:'PIN'}), nodo('input',{id:'pin_code'}), nodo('input',{id:'PINCode'}),
    nodo('textarea',{placeholder:'Codice di sicurezza'}), nodo('input',{name:'CVV'}), nodo('input',{id:'OTP'}),
    nodo('input',{placeholder:'Codice monouso'}), nodo('input',{'aria-label':'Contraseña'}), nodo('input',{'aria-label':'Mot de passe'}),
    nodo('input',{name:'Passwort'}), nodo('div',{contenteditable:'','aria-label':'Codice segreto'}),
    nodo('input',{style:'-webkit-text-security:disc'}), nodo('input',{style:'color:red; -WEBKIT-TEXT-SECURITY : circle'}),
    nodo('input',{style:'-webkit-text-security: square'}), nodo('div',{style:'-webkit-text-security:disc'},{children:[nodo('input')]}),
    nodo('label',{},{children:[testo('Parola d’accesso'),nodo('input')]}),
    nodo('label',{},{children:[nodo('span',{},{children:[testo('Codice')]}),testo(' monouso'),nodo('input')]}),
    nodo('label',{for:'z'},{children:[testo('PIN')]}),
    nodo('label',{},{children:[nodo('div',{},{shadowRoots:[ombra('closed',testo('Password'))]}),nodo('input')]}),
  ];
  for (const bad of vietati) {
    const label = JSON.stringify(bad).slice(0,110);
    assert.equal(alberoSemplice(pagina(bad)),false,'pagina '+label);
    for (const type of ['closed','open']) assert.equal(alberoSemplice(pagina(ospite(type,nodo('section',{},{children:[bad]})))),false,type+' '+label);
  }
  const innocui = [
    nodo('input',{placeholder:'Spinner'}), nodo('input',{'aria-label':'Opinione'}), nodo('input',{placeholder:'Parola chiave'}),
    nodo('input',{name:'Pinterest'}), nodo('input',{style:'-webkit-text-security:none; color:red'}), nodo('input',{style:'color:red'}),
    nodo('label',{},{children:[testo('Città'),nodo('input',{id:'city'})]}), nodo('p',{},{children:[testo('Hai dimenticato la password?')]}),
  ];
  for (const ok of innocui) {
    assert.equal(alberoSemplice(pagina(ok)),true,JSON.stringify(ok).slice(0,110));
    assert.equal(alberoSemplice(pagina(ospite('closed',ok))),true,'closed '+JSON.stringify(ok).slice(0,110));
  }
});
test('AX10 i campi scrivibili si raccolgono per lo stile calcolato, anche negli shadow root, con un tetto', () => {
  const a = nodo('input',{id:'a'}), b = nodo('textarea'), c = nodo('div',{contenteditable:''}), sel = nodo('select'), p = nodo('p');
  const ids = [];
  assert.equal(alberoSemplice(pagina(a,ospite('closed',b,nodo('section',{},{children:[ospite('open',c)]})),sel,p),ids),true);
  assert.deepEqual(ids.sort(),[a,b,c].map(x=>x.backendNodeId).sort());
  assert.equal(alberoSemplice(pagina(nodo('input',{},{backendNodeId:undefined})),[]),false);
  assert.equal(alberoSemplice(pagina(nodo('input',{},{backendNodeId:undefined}))),true);
  const tanti = n => pagina(...Array.from({length:n},()=>nodo('input')));
  assert.equal(alberoSemplice(tanti(TETTO_CAMPI),[]),true);
  assert.equal(alberoSemplice(tanti(TETTO_CAMPI+1),[]),false);
});
test('AX11 campo mascherato dallo stile calcolato: niente lettura, niente scrittura', async () => {
  const campo = nodo('input',{id:'city'});
  const f = finta({root:pagina(ospite('closed',campo)),chiaro:false}), s = creaScheda(f.api);
  await assert.rejects(s.esegui({op:'read',target:await s.esegui({op:'target'})}),/^Error: sensitive$/);
  assert.equal(f.log.includes('Accessibility.getFullAXTree'),false);
  const risolti = f.calls.filter(([m])=>m==='DOM.resolveNode').map(([,a])=>a);
  assert.deepEqual(risolti,[{backendNodeId:campo.backendNodeId,executionContextId:1}]);
  const stile = f.calls.find(([m,a])=>m==='Runtime.callFunctionOn' && /campiInChiaro/.test(a.functionDeclaration))[1];
  assert.deepEqual(stile.arguments,[{objectId:'campo'+campo.backendNodeId}]);
  assert.equal(stile.executionContextId,1);
  // Maschera arrivata dopo la lettura senza cambiare l'albero (foglio adottato): la scrittura non parte.
  const g = finta({eventi:true}), t = creaScheda(g.api);
  const target = await t.esegui({op:'target'}), {items} = await t.esegui({op:'read',target});
  g.stato.chiaro = false;
  g.log.length = 0;
  await assert.rejects(t.esegui({op:'act',target,action:{type:'type',ref:items[0].ref,text:'Roma'}}),/^Error: sensitive$/);
  assert.equal(g.log.includes('write'),false);
  assert.equal(g.ascolti.size,0);
});
test('AX12 il documento letto si riusa finché il debugger non segnala un cambio dell\'albero', async () => {
  const conta = f => f.calls.filter(([m])=>m==='DOM.getDocument').length;
  const quieta = await scritturaFinta({eventi:true});
  assert.equal(quieta.r.verified,true);
  assert.equal(conta(quieta),1,quieta.log.join(' '));
  assert.ok(quieta.log.filter(x=>x==='stile').length >= 5,'lo stile si guarda a ogni controllo');
  assert.equal(quieta.ascolti.size,0);
  const altra = await scritturaFinta({eventi:true,alScrivere:({emetti})=>{ emetti(8,'DOM.childNodeInserted'); emetti(7,'Page.frameNavigated'); }});
  assert.equal(conta(altra),1,'eventi di altre schede o domini non rinnovano');
  const cambiata = await scritturaFinta({eventi:true,alScrivere:({stato,emetti})=>{
    stato.root = pagina(nodo('input',{id:'city'}),ospite('closed',nodo('input',{type:'password'})));
    emetti(7,'DOM.shadowRootPushed');
  }}).then(x=>x,e=>e);
  assert.match(String(cambiata),/^Error: sensitive$/);
  const rinnovata = await scritturaFinta({eventi:true,alScrivere:({emetti})=>emetti(7,'DOM.attributeModified')});
  assert.equal(conta(rinnovata),2);
  assert.ok(rinnovata.log.lastIndexOf('DOM.getDocument') > rinnovata.log.indexOf('write'));
  // Senza eventi dal debugger nessun riuso: ogni controllo rilegge l'albero.
  assert.equal(conta(await scritturaFinta()),5);
});
test('AX13 il nome accessibile di ogni campo conta, anche oltre i primi cento elementi', async () => {
  const campi = n => Array.from({length:n},(_,i)=>({backendDOMNodeId:10+i,role:{value:'textbox'},name:{value:'Nota '+i}}));
  for (const [role,name] of [['textbox','Parola d’accesso'],['combobox','PIN'],['spinbutton','Codice monouso'],['searchbox','Contraseña']]) {
    const ax = [...campi(130),{backendDOMNodeId:500,role:{value:role},name:{value:name}}];
    const f = finta({ax}), s = creaScheda(f.api);
    await assert.rejects(s.esegui({op:'read',target:await s.esegui({op:'target'})}),/^Error: sensitive$/,role+' '+name);
  }
  const f = finta({ax:[...campi(130),{backendDOMNodeId:500,role:{value:'StaticText'},name:{value:'Parola d’accesso dimenticata?'}}]}), s = creaScheda(f.api);
  const {items} = await s.esegui({op:'read',target:await s.esegui({op:'target'})});
  assert.equal(items.length,100);
});
test('AX14 sinonimi del segreto coerenti fra lingue; codici innocui come CAP e codice fiscale restano leggibili', () => {
  const vietati = ['Security code','Verification code','Passphrase','Secret key','2FA code','Two-factor code','Access code','Codice di accesso',
    "Codice d'accesso",'Sicherheitscode','Bestätigungscode','Kartenprüfnummer','Código de seguridad','Código de verificación','Clave de acceso',
    'Wachtwoord','Beveiligingscode','Verificatiecode','Pincode','Hasło','Kod bezpieczeństwa','Kod weryfikacyjny','Пароль','Код безопасности',
    'Код подтверждения','ПИН-код','密码','密碼','安全码','验证码','驗證碼','パスワード','セキュリティコード','確認コード','暗証番号','パスフレーズ',
    'Şifre','Sifre','Güvenlik kodu','Doğrulama kodu'];
  const innocui = ['Postal code','ZIP code','Promo code','Country code','Codice fiscale','Codice postale','Código postal','Postleitzahl',
    'Postcode','Kod pocztowy','Почтовый индекс','邮政编码','郵便番号','Posta kodu','Parola chiave','Spinner','Opinione','Pinterest'];
  for (const name of vietati) for (const campo of [nodo('input',{'aria-label':name}),nodo('label',{},{children:[testo(name),nodo('input')]})])
    assert.equal(alberoSemplice(pagina(ospite('closed',campo))),false,name);
  for (const name of innocui) for (const campo of [nodo('input',{'aria-label':name}),nodo('label',{},{children:[testo(name),nodo('input')]})])
    assert.equal(alberoSemplice(pagina(ospite('closed',campo))),true,name);
});
test('AX15 un cambio arrivato mentre DOM.getDocument risponde rinnova il documento al controllo dopo', async () => {
  let una = true;
  const f = finta({eventi:true,alDocumento:({stato,emetti})=>{
    if (!una) return;
    una = false;
    stato.root = pagina(nodo('input',{id:'city'}),ospite('closed',nodo('input',{type:'password'})));
    emetti(7,'DOM.shadowRootPushed');
  }}), s = creaScheda(f.api);
  await assert.rejects(s.esegui({op:'read',target:await s.esegui({op:'target'})}),/^Error: sensitive$/);
  assert.equal(f.calls.filter(([m])=>m==='DOM.getDocument').length,2);
});
test('AX16 maschera scattata con la scrittura: risposta sensitive e il testo scritto si toglie dal campo', async () => {
  const r = await scritturaFinta({eventi:true,alScrivere:({stato})=>{ stato.chiaro = false; }}).then(x=>x,e=>e);
  assert.match(String(r),/^Error: sensitive$/);
  const fasi = [];
  const f = finta({eventi:true,alScrivere:({stato})=>{ stato.chiaro = false; }}), s = creaScheda(f.api);
  const target = await s.esegui({op:'target'}), {items} = await s.esegui({op:'read',target});
  f.calls.length = 0;
  await assert.rejects(s.esegui({op:'act',target,action:{type:'type',ref:items[0].ref,text:'Roma'}}),/^Error: sensitive$/);
  for (const [m,a] of f.calls) if (m==='Runtime.callFunctionOn' && a.objectId) fasi.push(a.arguments[2].value+':'+(a.arguments[6]?.value ?? ''));
  assert.deepEqual(fasi.slice(-3),['write:','settle:','undo:Tren']);
  assert.equal(f.ascolti.size,0);
});
test('AX17 testo normalizzato prima del confronto (NFKC, caratteri invisibili, I turca) e segreti mancanti nel lessico', () => {
  const vietati = ['ＰＡＳＳＷＯＲＤ','Pass\u200Bword','Pass\u00ADword','Pass\u2060word','Pass\uFEFFword','Pa\u200Css\u200Dword',
    ...['Contraseña','Bestätigungscode','Şifre','Doğrulama kodu','パスワード','セキュリティコード'].map(x=>x.normalize('NFD')),'ŞİFRE','GÜVENLİK KODU','şıfre',
    'Code de sécurité','Code de vérification','Código de segurança','Código de verificação','Palavra-passe','CSC','CID','NIP','Geheimzahl','ПИН',
    'One time code','One time passcode','Recovery code','Backup code','Authenticator code','SMS code','Clave','口令','Card CSC'];
  for (const name of vietati) for (const campo of [nodo('input',{'aria-label':name}),nodo('input',{placeholder:name}),nodo('label',{},{children:[testo(name),nodo('input')]})])
    assert.equal(alberoSemplice(pagina(ospite('closed',campo))),false,JSON.stringify(name));
  for (const attrs of [{name:'csc'},{id:'csc'},{name:'card_csc'},{id:'NIP'},{name:'cid'}]) assert.equal(alberoSemplice(pagina(nodo('input',attrs))),false,JSON.stringify(attrs));
});
test('AX18 codici innocui restano leggibili: niente falsi positivi nuovi, CID NIP CSC e clave solo come parola intera', () => {
  const innocui = ['Postal code','ZIP code','Zip','Codice fiscale','Codice postale','CAP','Country code','Promo code','Coupon code','Discount code',
    'Voucher code','Gift code','Postleitzahl','Código postal','Code postal','Código promocional','Codice sconto','Codice destinatario','Codice articolo',
    'Product code','Area code','Postcode','Account name','Spinner','Shipping','Access level','Security question','Verification status','Passeggeri',
    'Kod pocztowy','Почтовый индекс','邮政编码','郵便番号','Posta kodu','İl','Hasło reklamowe','HASŁO REKLAMOWE','Cidade','Acido','Decidi','Nipote','Snippet',
    'Palabra clave','Palabras clave','Enclave','Discs','Пинг','One time donation','Il','İstanbul'];
  for (const name of innocui) for (const campo of [nodo('input',{'aria-label':name}),nodo('label',{},{children:[testo(name),nodo('input')]})])
    assert.equal(alberoSemplice(pagina(ospite('closed',campo))),true,name);
});
test('AX19 annullo vero sul campo pieno: torna il valore di prima, anche col tipo cambiato in password o il valore riformattato; il testo dell\'utente resta', async () => {
  const prova = async (alInput, primaDi = {}) => {
    const elemento = campoVero('Via Roma 1 (scritto prima)'), specchio = {valore:elemento.value};
    elemento.addEventListener('input',function () { specchio.valore = this.value; });
    const f = finta({elemento,primaDi}), s = creaScheda(f.api), target = await s.esegui({op:'target'}), {items} = await s.esegui({op:'read',target});
    elemento.addEventListener('input',function () { if (this.value !== 'Via Roma 1 (scritto prima)') alInput.call(this,f.stato); });
    const r = await s.esegui({op:'act',target,action:{type:'type',ref:items[0].ref,text:'Trento'}}).then(v=>v,e=>String(e));
    return {r,valore:elemento.value,specchio:specchio.valore,tipo:elemento.type};
  };
  const prima = 'Via Roma 1 (scritto prima)';
  assert.deepEqual(await prova(function (stato) { stato.chiaro = false; }),{r:'Error: sensitive',valore:prima,specchio:prima,tipo:'text'});
  assert.deepEqual(await prova(function () { this.type = 'password'; }),{r:'Error: changed',valore:prima,specchio:prima,tipo:'password'});
  assert.deepEqual(await prova(function (stato) { if (this.value === 'Trento') this.value = 'TRENTO'; stato.chiaro = false; }),{r:'Error: sensitive',valore:prima,specchio:prima,tipo:'text'});
  // Riformattato dalla pagina più tardi (non all'evento input): conta il testo a meno di maiuscole e separatori.
  assert.deepEqual(await prova(function (stato) { stato.chiaro = false; },{settle:({elemento})=>{ elemento.value = 'T-R-E-N-T-O'; }}),
    {r:'Error: sensitive',valore:prima,specchio:prima,tipo:'text'});
  const utente = await prova(function (stato) { stato.chiaro = false; },{settle:({elemento})=>{ elemento.value = 'Trento utente'; }});
  assert.deepEqual(utente,{r:'Error: sensitive',valore:'Trento utente',specchio:'Trento',tipo:'text'});
  const libero = await prova(function () {});
  assert.equal(libero.r.verified,true);
  assert.deepEqual([libero.valore,libero.specchio],['Trento','Trento']);
});
