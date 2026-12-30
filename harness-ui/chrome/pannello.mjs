import { impostaLingua } from '../frontend/src/components/lingua.js';
import { chipDelPermesso, nomeModelloUmano } from '../frontend/src/components/chat-foot.js';
import { creaScheda } from './scheda.mjs';
import { permessiCampo, allegatoSingolo, aggiornaRicontrollo, chiudiProve, esitoPerLHost, esitoDelPannello, dopoLoStop } from './consenso.mjs';
import { vista, foglio } from './vista.mjs';

const it = chrome.i18n.getUILanguage().startsWith('it');
const t = (a,b)=>it?a:b;
document.documentElement.lang = impostaLingua(t('it','en'));
const root = document.querySelector('.panel'), status = document.querySelector('[role=status]');
const get = sel=>root.querySelector(sel);
const dark = matchMedia('(prefers-color-scheme: dark)');
function theme() { root.dataset.theme = document.documentElement.dataset.theme = dark.matches?'dark':'light'; }
dark.addEventListener('change',theme);
theme();
const labels = {
  busy:t('Attendi il turno o rispondi alla carta sul desktop.','Wait for the turn or answer the card on the desktop.'),
  changed:t('La scheda è cambiata. Selezionala di nuovo.','The tab changed. Select it again.'),
  sensitive:t('Questa pagina è riservata o non supportata.','This page is sensitive or unsupported.'),
  storage:t('Non riesco ad aggiornare i permessi. Riprova.','Could not update permissions. Try again.'),
  message:t('Invio non riuscito. Controlla la conversazione in TALOS.','Could not send. Check the conversation in TALOS.'),
};
const grants = permessiCampo(chrome.storage.local), attachment = allegatoSingolo();
const s = {it,screen:'start',chats:[],drafts:new Map(),messages:[]};
let native, seq, expected, tab, request, candidate, shared, pending, approved, decision, connecting;
let popup, previous, entries = [], version = 0;
const draft = ()=>s.drafts.get(s.id) ?? '';
let follow=true;
const observer=new ResizeObserver(()=>{
  const thread=get('.thread');
  const pinned=get('.pinned');
  if (pinned) pinned.classList.toggle('lunga',pinned.firstElementChild.offsetHeight>innerHeight*.55);
  if (thread && follow) thread.scrollTop=thread.scrollHeight;
});
function render() {
  const thread=get('.thread'), active=get('textarea');
  const top=thread?.scrollTop ?? 0;
  if (!thread) follow=true;
  observer.disconnect();
  const caret=active && document.activeElement===active ? [active.selectionStart,active.selectionEnd] : null;
  s.draft=draft();
  s.attached=attachment.presente();
  s.shared=Boolean(shared);
  s.busy=Boolean(pending || s.running);
  root.innerHTML=vista(s);
  const next=get('.thread');
  if (next) {
    next.scrollTop=follow?next.scrollHeight:top;
    next.addEventListener('scroll',()=>{follow=next.scrollHeight-next.scrollTop-next.clientHeight<60;});
    observer.observe(next);
    if (get('.pinned')) observer.observe(get('.pinned').firstElementChild);
  }
  if (caret && get('textarea')) {
    get('textarea').focus({preventScroll:true});
    get('textarea').setSelectionRange(...caret);
  }
  if (popup) show(popup);
}
function show(what) {
  if (!popup) previous=document.activeElement;
  popup=what;
  get('.veil')?.remove();
  for (const child of root.children) {
    if (child.matches('.running')) root.style.setProperty('--running-height',child.offsetHeight+'px');
    else child.inert=true;
  }
  root.insertAdjacentHTML('beforeend',foglio(s,what,entries));
  (get('.sheet input')||get('.sheet button')).focus({preventScroll:true});
}
function closeSheet() {
  popup=null;
  get('.veil')?.remove();
  for (const el of root.children) el.inert=false;
  previous?.focus({preventScroll:true});
}
function resetPage() {
  version++;
  candidate=shared=approved=null;
  attachment.annulla();
  popup=null;
  Object.assign(s,{action:null,proof:null,history:[],site:'',remember:false,note:''});
}
// Ricontrollo (giro 7): le prove scritte restano legate alla guardia della scheda per id; una lettura cambia la prova e la carta
// si ridisegna al massimo una volta al secondo, anche se la pagina cambia il campo a raffica.
const prove=new Map();
let disegno=null, ultimoDisegno=0;
function ridisegna() {
  if (disegno) return;
  disegno=setTimeout(()=>{ disegno=null; ultimoDisegno=Date.now(); render(); },Math.max(0,1000-(Date.now()-ultimoDisegno)));
}
function ricontrollo(r) {
  const p=prove.get(r?.id);
  if (!p) return;
  aggiornaRicontrollo(p,r);
  ridisegna();
}
function rileggi() {
  const p=s.proof;
  if (!p?.guardia || p.chiusa) return;
  void tab?.rileggi().then(()=>{},()=>{
    if (s.proof!==p) return;
    p.ricontrollo={...(p.ricontrollo??{}),errore:true};
    ridisegna();
  });
}
function invalidate() {
  if (!candidate && !attachment.presente() && !shared && !approved) return;
  decision?.('deny');
  const tenute=chiudiProve(s.history,s.proof);
  resetPage();
  s.history=tenute;
  s.screen='chat';
  s.note=labels.changed;
  render();
}
function disconnect() {
  clearTimeout(connecting);
  const port=native;
  native=null;
  request?.controller.abort();
  request=decision=pending=null;
  tab?.close();
  port?.disconnect();
  resetPage();
  Object.assign(s,{screen:'offline',id:null,chats:[],messages:[],running:false,sent:''});
  status.textContent='';
  render();
}
function post(type,data) {
  try { native.postMessage({v:1,seq:++seq,type,data}); }
  catch { disconnect(); }
}
function connect() {
  seq=0;
  expected=1;
  s.screen='connecting';
  render();
  try {
    tab=creaScheda(chrome,invalidate,ricontrollo);
    const port=native=chrome.runtime.connectNative('com.talos.chrome');
    port.onDisconnect.addListener(()=>{void chrome.runtime.lastError; if (port===native) disconnect();});
    port.onMessage.addListener(msg=>{if (port===native) receive(msg);});
    connecting=setTimeout(disconnect,10000);
    post('hello',{});
  } catch { disconnect(); }
}
function display(data) {
  if (data.id!==s.id) return;
  if (s.screen==='choose') s.screen='chat';
  const chip=chipDelPermesso(data.permissions,data.overrides,{modalitaOperativa:data.mode});
  if (s.modelId!==data.model && (attachment.presente()||candidate)) invalidate();
  s.modelId=data.model;
  s.model=nomeModelloUmano(data.model)||t('Modello della chat','Chat model');
  s.online=!/^local:/i.test(data.model);
  status.textContent=s.model+' · '+chip.testo;
  status.title=chip.suggerimento;
  if (data.accepted) {
    pending=false;
    s.drafts.delete(s.id);
  }
  s.running=data.busy;
  if (!s.running && !pending && approved && !request) stopped();
  s.messages=data.messages;
  render();
}
const sameTarget = (a,b)=>a && b && a.rev===b.rev && a.tab===b.tab && a.window===b.window && a.url===b.url;

async function approve(command,signal) {
  const {target,action,name,role}=command;
  if (!sameTarget(shared,target) || approved) throw Error('changed');
  const info=await tab.esegui({...command,op:'identify'},signal);
  if (name!==info.name || role!==info.role) throw Error('changed');
  const scope={...info,url:target.url,...action};
  const saved=await grants.consente(scope);
  signal.throwIfAborted();
  if (!sameTarget(shared,target)) throw Error('changed');
  popup=null;
  s.action=scope;
  if (s.proof) s.history.push(s.proof);
  s.proof=null;
  s.remember=saved;
  let choice='saved';
  if (!saved) {
    s.screen='ask';
    choice=await new Promise(resolve=>{
      decision=resolve;
      signal.addEventListener('abort',()=>resolve('deny'),{once:true});
      render();
    });
    decision=null;
  }
  if (choice==='deny' || !sameTarget(shared,target) || signal.aborted) {
    if (s.screen==='ask') {
      popup=null;
      s.screen='decline';
      s.note=t('Hai rifiutato la modifica. Ho lasciato il campo com’era.','You declined the change. The field was left as it was.');
      render();
    }
    return {choice:'deny'};
  }
  approved={scope,action,target,choice};
  s.screen='writing';
  render();
  return {choice};
}
async function run(command,signal) {
  if (command.op==='approve') return approve(command,signal);
  if (command.op!=='act' || !command.pannello) return tab.esegui(command,signal);
  const consent=approved;
  approved=null;
  if (!consent || !sameTarget(shared,command.target) || !sameTarget(consent.target,command.target)
      || JSON.stringify(command.action)!==JSON.stringify(consent.action)
      || (consent.choice==='saved' && !await grants.consente(consent.scope))) throw Error(command.invio ? 'changed-before-click' : 'changed');
  signal.throwIfAborted();
  const invio=command.invio===true;
  // Sesto giro: uno Stop durante un invio può arrivare dopo il clic (stopped() lo legge).
  invioInCorso=invio ? consent.scope : null;
  try {
    const {actual,items,verified,guardia}=await tab.esegui({...command,field:consent.scope.field},signal,()=>{
      s.screen='checking';
      render();
    });
    signal.throwIfAborted();
    const esito=esitoDelPannello(consent.scope,{invio,actual,verified});
    s.proof=esito.proof;
    if (s.proof.verified && consent.scope.type==='type' && Number.isSafeInteger(guardia)) {
      s.proof.guardia=guardia;
      prove.set(guardia,s.proof);
      for (const id of prove.keys()) if (prove.size>50) prove.delete(id);
    }
    s.screen=esito.screen;
    render();
    // I valori riletti servono al pannello, non vengono aggiunti allo snapshot per il modello.
    return {items,verified:s.proof.verified};
  } catch (e) {
    if (!signal.aborted && shared) {
      // Sesto giro (difetto 2): dopo il clic di un invio la schermata dice quello che dice l'host, mai «Riprendi dalla bozza».
      const esito=esitoDelPannello(consent.scope,{invio,errore:esitoPerLHost(e?.message)});
      s.proof=esito.proof;
      s.screen=esito.screen;
      render();
    }
    throw e;
  } finally { invioInCorso=null; }
}
let invioInCorso=null;
async function control({id,command}) {
  if (request) return disconnect();
  const controller=new AbortController();
  request={id,controller};
  try {
    const value=await run(command,controller.signal);
    if (!controller.signal.aborted) post('result',{id,value});
  } catch (e) {
    // giudice, 029, quinto giro (ALTO 1): l'esito di un invio passa com'è (fermo prima del clic, finestra chiusa, clic incerto):
    // ridotto a 'changed', l'host direbbe «non ho inviato niente» anche dopo un invio partito.
    if (!controller.signal.aborted) post('result',{id,error:esitoPerLHost(e?.message)});
  } finally { if (request?.controller===controller) request=null; }
}
function receive({v,seq:n,type,data}) {
  if (v!==1 || n!==expected++ || !data) return disconnect();
  switch (type) {
    case 'sessions':
      clearTimeout(connecting);
      s.chats=data.items;
      s.screen='choose';
      render();
      break;
    case 'view': display(data); break;
    case 'request': void control(data); break;
    case 'cancel':
      if (request?.id===data.id) {
        request.controller.abort();
        if (['ask','writing','checking'].includes(s.screen)) stopped();
      }
      break;
    case 'error': {
      const site=s.site;
      pending=false;
      resetPage();
      if (data.code==='site' && site) { s.screen='blocked'; s.site=site; }
      else { s.screen=s.id?'chat':'choose'; s.note=labels[data.code] ?? labels.message; }
      render();
      break;
    }
    default: disconnect();
  }
}
function stopped() {
  tab?.ferma?.();
  prove.clear();
  // Sesto e settimo giro: dopoLoStop (consenso.mjs) dice cosa resta; null = la carta dell'invio resta com'è, niente «Riprendi».
  const dopo=dopoLoStop(s.screen,invioInCorso);
  decision?.('deny');
  pending=false;
  if (!dopo) { render(); return; }
  resetPage();
  if (dopo.proof) {
    s.proof=dopo.proof;
    s.screen=dopo.screen;
    render();
    return;
  }
  s.screen='stopped';
  s.note=dopo.inFlight?t('Attività interrotta. Controlla il campo sulla pagina.','Stopped. Check the field on the page.')
    : t('Attività interrotta. Non sono previste altre azioni.','Stopped. No further actions are planned.');
  render();
}
async function attach() {
  resetPage();
  const generation=version;
  try {
    const target=await tab.esegui({op:'target'});
    if (generation!==version || s.running || pending) return;
    candidate=target;
    s.site=new URL(target.url).host;
    s.screen='share';
  } catch {
    if (generation!==version) return;
    s.screen='chat';
    s.note=labels.sensitive;
  }
  render();
}
function submit() {
  const text=get('textarea')?.value;
  if (!text?.trim() || pending || s.running || !s.id || ['share','blocked'].includes(s.screen)) return;
  s.drafts.set(s.id,text);
  const target=attachment.consuma();
  resetPage();
  shared=target;
  if (shared) s.site=new URL(shared.url).host;
  s.sent=text;
  s.screen='chat';
  pending=true;
  render();
  post('send',{text,...(target?{target}:{})});
}
async function command(button) {
  const act=button.dataset.do;
  switch (act) {
    case 'connect': connect(); break;
    case 'choose': {
      const chat=s.chats[Number(button.dataset.index)];
      if (chat.id===s.id) return closeSheet();
      resetPage();
      Object.assign(s,{id:chat.id,title:chat.name,messages:[],sent:'',screen:'choose'});
      post('select',{id:s.id});
      break;
    }
    case 'chats': show('chats'); break;
    case 'options': {
      const generation=version;
      entries=await grants.elenca();
      if (generation===version) show('options');
      break;
    }
    case 'close': closeSheet(); break;
    case 'attach': await attach(); break;
    case 'retry':
      if (!draft().trim()) s.drafts.set(s.id,s.sent);
      await attach();
      break;
    case 'textOnly': case 'cancel': case 'remove':
      resetPage();
      s.screen='chat';
      render();
      break;
    case 'accept':
      if (s.screen!=='share'||!candidate) return;
      attachment.scegli(candidate);
      candidate=null;
      s.screen='chat';
      render();
      break;
    case 'always': if (decision && s.action.field) show('always'); break;
    case 'confirm': {
      if (popup!=='always' || !decision) return;
      const resolve=decision, scope=s.action;
      button.disabled=true;
      await grants.salva(scope,true);
      if (decision!==resolve) return;
      s.remember=true;
      popup=null;
      resolve('saved');
      break;
    }
    case 'allow': decision?.('once'); break;
    case 'deny': decision?.('deny'); break;
    case 'revoke': {
      const item=entries[Number(button.parentElement.dataset.index)];
      await grants.revoca(item.key);
      entries=await grants.elenca();
      s.remember=false;
      status.textContent=t('Permesso revocato.','Permission revoked.');
      render();
      break;
    }
    case 'reread': rileggi(); break;
    case 'stop':
      request?.controller.abort();
      post('stop',{});
      stopped();
      break;
  }
}
root.addEventListener('click',e=>{
  if (e.target.matches('.veil')) return closeSheet();
  const button=e.target.closest('button[data-do]');
  if (!button || button.disabled || button.type==='submit' && button.form) return;
  command(button).catch(()=>{ popup=null; s.note=labels.storage; render(); });
});
root.addEventListener('submit',e=>{ e.preventDefault(); submit(); });
root.addEventListener('input',e=>{
  if (e.target.matches('textarea')) {
    s.drafts.set(s.id,e.target.value);
    get('.talos-send').disabled=!draft().trim() || ['share','blocked'].includes(s.screen);
  } else if (e.target.matches('input[type=search]')) {
    const query=e.target.value.toLocaleLowerCase().trim();
    for (const el of root.querySelectorAll('.item')) el.hidden=!el.querySelector('b').textContent.toLocaleLowerCase().includes(query);
    get('.empty').hidden=Boolean(get('.item:not([hidden])'));
  }
});
root.addEventListener('keydown',e=>{
  if (e.key==='Escape' && popup) closeSheet();
  if (e.target.matches('textarea') && e.key==='Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    submit();
  }
});
window.addEventListener('pagehide',disconnect);
render();
