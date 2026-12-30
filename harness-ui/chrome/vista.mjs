// Markup della variante B. I dati della chat e della scheda sono sempre testo.
import { testoDopoInvio } from '../src/computer-use/chrome/esito-invio.mjs';
const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const local = s => (it,en)=>s.it ? it : en;
const icon = (id,cls='') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const mark = '<svg class="mark" aria-hidden="true"><use href="#brand"/></svg>';
const btn = (act,label,kind='secondary',cls='') => `<button type="button" data-do="${act}" class="talos-button talos-button--${kind} ${cls}">${label}</button>`;
const small = (act,ic,name) => `<button type="button" data-do="${act}" class="icon-btn" title="${name}" aria-label="${name}">${icon(ic)}</button>`;
const detail = (title,copy) => `<details><summary>${title}${icon('chevron','tiny')}</summary><p>${copy}</p></details>`;
const info = (title,text,tone='info') => `<div class="talos-system-note" data-tone="${tone}">${icon(tone==='warning'?'alert':'info')}<div><strong>${title}</strong><p>${text}</p></div></div>`;
const pairs = rows => `<dl class="detail">${rows.map(([key,value])=>`<dt>${key}</dt><dd>${value}</dd>`).join('')}</dl>`;
const busy = s => ['ask','writing','checking','running'].includes(s.screen) || s.busy;
const result = s => ['ok','changed','sent'].includes(s.screen);
const intro = s => ['start','connecting','offline'].includes(s.screen);
const model = s => esc(s.model)+' · '+(s.online ? 'Online' : local(s)('Locale','Local'));
const once = t=>t('Sì, una volta','Yes, once');
const always = t=>t('Sempre per questo sito','Always for this site');
const settings = t=>t('Dettagli e permessi','Details and permissions');
const choose = t=>t('Scegli una chat','Choose a chat');
const shown = (t,x)=>x==='' ? t('(vuoto)','(empty)') : esc(x);

function header(s) {
  const t=local(s), off=s.screen==='offline', pre=intro(s);
  const title = off?t('Disconnesso','Disconnected'):s.screen==='connecting'?t('Collegamento…','Connecting…')
    :pre?t('Da collegare','Not connected'):t('Collegato','Connected');
  return `<header class="talos-topbar">
    <div class="wordmark line">${mark}TALOS</div>
    <div class="line top-actions push">
      <div class="online line ${off?'off':pre?'neutral':''}"><span class="dot"></span>${title}</div>
      ${pre?'':small('options','more',settings(t))}
    </div></header>`;
}

function start(s) {
  const t=local(s), off=s.screen==='offline';
  const action=s.screen==='connecting'
    ? `<button class="talos-button talos-button--secondary talos-button--block" disabled><span class="loader"></span>${t('Collegamento in corso…','Connecting…')}</button>`
    : btn('connect',off?t('Riprova a collegarti','Try connecting again'):t('Collega TALOS','Connect TALOS'),'primary','talos-button--block');
  const help = off ? detail(t('Se il problema continua','If the problem continues'),
    t('Controlla sul PC che il collegamento a Chrome sia attivo. Chiudi e riapri il pannello, poi riprova.','Check that the Chrome connection is enabled on your PC. Reopen this panel and try again.'))
    : detail(t('Come funziona il collegamento?','How does the connection work?'),
      t('Chrome si collega a TALOS su questo PC. Puoi usare le chat già aperte. Il contenuto della pagina si condivide solo con il tuo consenso.','Chrome connects to TALOS on this PC. Use your existing chats and share page content only with your consent.'));
  return `<div class="intro steps">
    ${illustration(off)}<h2>${off?t('TALOS è chiuso','TALOS is closed'):t('Usa TALOS in Chrome','Use TALOS in Chrome')}</h2>
    <p>${off?t('La scheda non è più condivisa.','The tab is no longer shared.'):t('Collega l’app sul PC per lavorare su questa scheda.','Connect the desktop app to work on this tab.')}</p>
    <section class="talos-approval"><div class="talos-approval__head">${icon('desktop')}<strong>${off?t('Ripristina il collegamento','Reconnect'):t('Prima di iniziare','Before you start')}</strong></div>
    <div class="talos-approval__why"><ol><li>${off?t('Riapri','Reopen'):t('Apri','Open')} TALOS ${t('sul PC.','on your PC.')}</li>
    <li>${t('Controlla che il collegamento a Chrome sia attivo.','Make sure the Chrome connection is enabled.')}</li>
    <li>${off?t('Torna qui e riprova a collegarti.','Come back here and try connecting again.'):t('Torna qui e scegli «Collega TALOS».','Come back here and select “Connect TALOS”.')}</li></ol></div>
    <div class="talos-approval__foot">${action}</div></section>${help}</div>`;
}

function list(s) {
  const t=local(s), search=t('Cerca una chat','Search chats');
  return `<div class="choose">
    <label class="search">${icon('search','sm')}<input type="search" placeholder="${search}" aria-label="${search}" autocomplete="off"></label>
    <div>${s.chats.map(({id,name},i)=>{
      const active=s.id===id;
      return `<button class="item" data-do="choose" data-index="${i}" aria-current="${active}">${icon('chat')}<span><b>${esc(name)}</b>${s.drafts.get(id)?`<small>${t('Bozza','Draft')}</small>`:''}</span>${active?icon('check','push'):''}</button>`;
    }).join('')}</div>
    <p class="empty faint" ${s.chats.length?'hidden':''}>${t('Nessuna chat trovata.','No chats found.')}</p></div>`;
}
function picker(s) {
  const t=local(s);
  return `<div class="picker-line"><button class="pick" data-do="chats" aria-label="${t('Cambia chat','Change chat')}, ${esc(s.title)}" aria-haspopup="dialog" ${busy(s)?'disabled':''}>${icon('chat')}<span class="title">${esc(s.title)}</span>${icon(busy(s)?'lock':'chevron','sm')}</button></div>`;
}

function progress(s) {
  const t=local(s), end=result(s), check=s.screen==='checking', bad=s.screen==='changed' || (s.screen==='sent' && s.proof?.inviato!=='closed');
  const step=(title,status)=>`<span class="line ${status}">${icon(({done:'ok',now:'clock',bad:'alert'})[status]||'wait','sm')}${title}</span>`;
  const action=(s.action||s.proof)?.type==='press'?t('Pressione','Press'):t('Scrittura','Write');
  return `<div class="progress">${step(t('Lettura','Read'),'done')}<i></i>${step(action,end||check?'done':'now')}<i></i>${step(t('Verifica','Verify'),bad?'bad':end?'done':check?'now':'')}</div>`;
}
function card(s,title,i,body,foot='',cls='') {
  return `<div class="pinned"><section class="talos-approval ${cls}">
    <div class="above"><div class="domain line">${icon('web','sm')}${esc(s.site)}</div><span class="faint">${local(s)('Scheda attiva','Active tab')}</span></div>
    <div class="talos-approval__head">${icon(i)}<strong>${title}</strong></div>
    <div class="talos-approval__why">${body}</div>
    ${foot?`<div class="talos-approval__foot">${foot}</div>`:''}</section></div>`;
}
function operation(s) {
  const t=local(s);
  if (s.screen==='blocked') {
    const body=`<p>${t('Il sito non è tra quelli consentiti sul PC. TALOS non ha letto la pagina.','This site is not allowed on your PC. TALOS did not read the page.')}</p>
      ${detail(t('Come continuare','How to continue'),t('Puoi controllare i siti consentiti in «Uso del computer» sul PC o inviare solo il testo. La bozza resta qui.','Review allowed sites under Computer use on your PC or send just the text. Your draft stays here.'))}`;
    return card(s,t('Sito non permesso','Site not allowed'),'lock',body,btn('textOnly',t('Continua senza pagina','Continue without the page')),'tone warn');
  }
  if (s.screen==='share') {
    const body=`<p>${t('Il testo e l’indirizzo della pagina andranno a','Page text and address will be sent to')} <b>${esc(s.model)}</b>, ${s.online?t('un modello online','an online model'):t('un modello locale','a local model')}, <b>${t('solo con questo messaggio','only with this message')}</b>.</p>`;
    return card(s,t('Allega questa pagina','Attach this page'),'clip',body,btn('cancel',t('Annulla','Cancel'))+btn('accept',once(t),'primary'));
  }
  if (['ask','writing','checking'].includes(s.screen)) {
    const wait=s.screen==='ask', check=s.screen==='checking', press=s.action.type==='press';
    const title=press ? (wait?t('Posso premere il controllo?','May I press this control?'):t('Controllo la scheda…','Checking the tab…'))
      : wait?t('Posso scrivere nella scheda?','May I write in the tab?'):check?t('Verifico il campo…','Checking the field…'):t('Scrivo nel campo…','Writing in the field…');
  const body=progress(s)+(press ? pairs([[t('Controllo','Control'),esc(s.action.name)]])
      : pairs([[t('Campo','Field'),esc(s.action.name)],[t('Valore da inserire','Value to enter'),shown(t,s.action.text)]])
       +`<p class="hint">${t('TALOS non preme Invia; la pagina potrebbe farlo.','TALOS does not press Submit; the page might.')}</p>`);
    const save = s.action.field && !press ?
      `<button data-do="always" class="always text-btn">${always(t)} ${icon('chevron-right','tiny')}</button>` : '';
    return card(s,title,wait?'shield-question':check?'eye':'edit',body,wait?btn('deny','No')+btn('allow',once(t),'primary')+save:'');
  }
  if (!result(s)) return '';
  if (s.screen==='sent') {
    // Sesto giro (difetto 2): dopo il clic di un invio le parole dell'host, nessun pulsante: niente «Riprendi», niente bozza rimessa.
    const p=s.proof, chiusa=p.inviato==='closed', {titolo,frase}=testoDopoInvio(p.inviato,p.posta,s.it);
    return card(s,esc(titolo),chiusa?'ok':'alert',progress(s)+`<p class="task-title">${esc(p.name)}</p><p class="hint">${esc(frase)}</p>`
      +detail(t('Dettagli','Details'),`${esc(p.name)} ${t('sulla stessa scheda.','on the same tab.')}<br><span class="url">${esc(p.url)}</span>`),'',`tone ${chiusa?'':'warn'}`);
  }
  const p=s.proof, press=p.type==='press', r=!press && s.screen==='ok' ? p.ricontrollo : null;
  // Ricontrollo dopo la scrittura (giro 7): una riga sola, il valore cambiato accorciato, mai il valore di un campo diventato segreto.
  const dopo=r && (r.errore || r.stato!=='ok'), bad=s.screen==='changed' || !!dopo;
  const heading=p.primaDelClic?t('Non eseguito','Not done'):s.screen==='changed'?t('Non verificato','Not verified'):dopo?t('Da ricontrollare','Check again'):t('Verificato','Verified');
  const corto=x=>esc(x.length>14 ? x.slice(0,13)+'…' : x);
  const compare=`<div class="values"><div><span>${t('Richiesto','Requested')}</span><b>${shown(t,p.requested)}</b></div>${icon('arr')}<div><span>${t('Riletto','Read back')}</span><b>${p.actual==null || r?.stato==='segreto'?t('Non disponibile','Unavailable'):shown(t,p.actual)}</b></div></div>`;
  const outcome=p.primaDelClic ? t('La scheda era occupata: mi sono fermato prima del clic.','The tab was busy: I stopped before the click.')
    : press ? (bad?t('Nessun cambiamento verificato.','No change verified.'):t('Lo stato del controllo è cambiato.','The control state changed.'))
    : r?.stato==='segreto'?t('Il campo è diventato segreto.','The field became secret.')
    : p.actual==null?t('Non ho potuto rileggere il campo.','I could not read the field back.')
    : s.screen==='changed'?t('La pagina ha cambiato il valore. Ricontrollalo.','The page changed the value. Check it again.')
    : r?.errore?t('Non ho potuto rileggere il campo.','I could not read the field back.')
    : r?.stato==='assente'?t('Il campo non c\'è più sulla pagina.','The field is no longer on the page.')
    : r?.stato==='cambiato'?t(`La pagina l'ha cambiato in: «${corto(r.valore ?? '')}»`,`The page changed it to: "${corto(r.valore ?? '')}"`)
    : r?.invio?t('All\'invio: ancora corrisponde.','On submit: still matches.')
    : t('Riletto: corrisponde. Ricontrollo all\'invio.','Read back: matches. I\'ll recheck on submit.');
  const submit=press?'':`<p class="hint">${t('TALOS non ha premuto Invia.','TALOS did not press Submit.')}</p>`;
  const again=!press && !s.storico && s.screen==='ok' && p.guardia && !p.chiusa ? btn('reread',t('Rileggi ora','Read again')) : '';
  const copy = press?t('Controllo','Control'):t('Dopo la scrittura ho riletto il campo','After writing, I read back the field');
  const proof=detail(t('Dettagli della verifica','Verification details'),`${copy} ${esc(p.name)} ${t('sulla stessa scheda.','on the same tab.')}<br><span class="url">${esc(p.url)}</span>`);
  return card(s,heading,bad?'alert':'ok',progress(s)+`<p class="task-title">${esc(p.name)}</p>${compare}<p class="hint">${outcome}</p>${submit}${proof}`,again,`tone ${bad?'warn':''}`);
}

// Una tratta esplicita nella risposta (data, tratta e orari su righe distinte).
function answer(s,text) {
  const match = text.match(/^([\s\S]+?)\n\n([^\n]{1,48})\n([^\n]{1,36}) → ([^\n]{1,36})\n(\d\d:\d\d) → (\d\d:\d\d)$/u);
  const route=match?`<figure class="travel"><svg aria-hidden="true" class="vista"><use href="#valley"/></svg>
    <figcaption><small>${esc(match[2])}</small><b>${esc(match[3])} ${icon('arr','sm')} ${esc(match[4])}</b><div class="route line">${match[5]} ${icon('arr','sm')} ${match[6]}</div></figcaption></figure>`:'';
  return `<div data-c="Turn" class="talos-message bot"><div class="talos-message__head">${mark}<span class="talos-message__who talos-message__who--talos">TALOS</span><span class="talos-message__meta">${esc(s.model)}</span></div><p>${esc(match?match[1]:text)}</p>${route}</div>`;
}
function thread(s) {
  const t=local(s);
  let conversation=s.messages.map(m=>{
    if (m.role==='error') return info('TALOS',t('Turno interrotto. Controlla TALOS sul PC.','Turn interrupted. Check TALOS on your PC.'),'warning');
    const text=m.text+(m.truncated?t('… Apri TALOS per leggere il resto.','… Open TALOS to read the rest.'):'');
    if (m.role==='assistant') return answer(s,text);
    return `<div data-c="Turn" class="talos-message talos-message--user">
      <div class="talos-message__head"><span class="talos-message__who">${t('Tu','You')}</span></div>
      <div class="talos-message__body">${m.site?`<div class="user-file line">${icon('clip','sm')}${esc(m.site)}</div>`:''}<p>${esc(text)}</p></div></div>`;
  }).join('');
  for (const proof of s.history ?? []) {
    conversation+=operation({...s,proof,action:null,storico:true,screen:proof.inviato?'sent':proof.verified?'ok':'changed'});
  }
  if (s.screen==='ask') {
    const field=s.action.name;
    const msg=s.action.type==='press'?t('Aspetto il tuo permesso per premere il controllo.','Waiting for your permission to press the control.')
      : t(`Ho trovato il campo ${field}. Aspetto il tuo permesso per modificarlo.`,`I found the ${field} field. I need your permission to edit it.`);
    conversation+=answer(s,msg);
  }
  if (s.remember) conversation+=`<button class="text-btn saved" data-do="options">${icon('shield','sm')}${t('Permesso salvato · Gestisci','Permission saved · Manage')} ${icon('chevron-right','tiny')}</button>`;
  if (s.note) conversation+=info('TALOS',esc(s.note));
  if (['decline','stopped','changed'].includes(s.screen)) conversation+=`<button class="text-btn task" data-do="retry">${icon('reset','sm')}${t('Riprendi dalla bozza','Retry from draft')}</button>`;
  return `<div class="scroll thread ${result(s)?'compact-result':''}" aria-label="${t('Messaggi','Messages')}">${conversation}</div>`;
}
function foot(s) {
  const t=local(s);
  if (busy(s)) {
    const title={ask:t('In attesa del permesso','Waiting for permission'),writing:t('Scrittura in corso','Writing'),checking:t('Verifica in corso','Verifying')}[s.screen]||t('TALOS sta lavorando','TALOS is working');
    return `<footer class="running">${s.screen==='ask'?icon('clock'):'<span class="loader"></span>'}<div class="state"><b>${title}</b><span>${esc(s.site)}</span></div>${btn('stop',icon('block','sm')+'Stop','ghost','stop')}</footer>`;
  }
  const pending=['share','blocked'].includes(s.screen), blocked=s.screen==='blocked', remove=t('Rimuovi pagina','Remove page');
  const file=s.attached?`<div class="attached">${icon('clip','sm')}<b>${esc(s.site)}</b><small>${t('Solo questa volta','Just this once')}</small><div class="push">${small('remove','x',remove)}</div></div>`:'';
  const action=s.attached?'remove':blocked?'textOnly':'cancel';
  const name=s.attached?remove:blocked?t('Continua senza pagina','Continue without the page'):t('Annulla allegato','Cancel attachment');
  const attach=pending||s.attached
    ? `<button type="button" class="talos-composer__attach" aria-pressed="${!blocked}" title="${name}" aria-label="${name}" data-do="${action}">${icon(blocked?'lock':'clip')}</button>
      <button type="button" class="model" data-do="options">${model(s)} ${icon('chevron','tiny')}</button>`
    : `<button type="button" class="attach-btn" data-do="attach"><span class="talos-composer__attach">${icon('plus')}</span>${t('Allega questa pagina','Attach this page')}</button>`;
  const send=t('Invia','Send');
  return `<footer class="foot">
    <form class="talos-composer" id="composerForm">${file}
      <textarea id="composerInput" class="talos-composer__input" rows="2" maxlength="12000" placeholder="${t('Scrivi…','Write…')}" aria-label="${t('Messaggio','Message')}">${esc(s.draft)}</textarea>
      <div class="talos-composer__bar">${attach}
        <button type="submit" data-do="send" class="talos-send" title="${pending?t('Scegli prima se allegare la pagina','Decide whether to attach the page first'):send}" aria-label="${send}" ${pending||!s.draft.trim()?'disabled':''}>${icon('arrow-up')}</button>
      </div>
    </form></footer>`;
}
export function vista(s) {
  const t=local(s);
  if (intro(s)) return header(s)+start(s);
  if (s.screen==='choose') return header(s)+`<div class="welcome"><h2>${choose(t)}</h2><p class="hint">${t('Riprendi una conversazione aperta sul PC.','Resume a conversation from your PC.')}</p>${list(s)}${detail(t('Manca una chat?','Missing a chat?'),t('Aprila in TALOS sul PC e riapri il pannello per aggiornare l’elenco.','Open it in TALOS on your PC and reopen the panel to refresh the list.'))}</div>`;
  return header(s)+operation(s)+picker(s)+thread(s)+foot(s);
}

export function foglio(s,what,grants) {
  const t=local(s);
  let title,body;
  if (what==='chats') {
    title=choose(t);
    body=list(s)+`<p class="hint">${t('La bozza resta nella sua chat. Se cambi chat dovrai allegare di nuovo la pagina.','Drafts stay in their chat. Attach the page again after switching chats.')}</p>`;
  } else if (what==='always') {
    title=always(t);
    body=`<p class="hint">${t('Vuoi consentire questa scrittura e le prossime nello stesso campo senza altre conferme?','Allow this and future writes to the same field without further confirmation?')}</p>
      ${pairs([[t('Sito','Site'),esc(s.site)],[t('Campo','Field'),esc(s.action.name)],[t('Adesso','Now'),shown(t,s.action.text)]])}
      <p class="hint">${t('Vale solo per questo campo su','Only for this field on')} ${esc(s.site)}. ${t('Dovrai comunque allegare la pagina a ogni messaggio.','You still need to attach the page to each message.')}</p>
      <p class="hint">${t('Puoi revocare il permesso in «Dettagli e permessi».','You can revoke permission under “Details and permissions”.')}</p>
      <div class="row-end">${btn('close',t('Annulla','Cancel'))}${btn('confirm',t('Consenti sempre','Always allow'),'primary')}</div>`;
  } else {
    title=settings(t);
    const page=s.attached?t('Solo questo messaggio','This message only'):s.shared?t('Allegata al messaggio','Attached to message'):t('Non allegata','Not attached');
    body=pairs([[t('Collegamento','Connection'),t('TALOS su questo PC','TALOS on this PC')],[t('Modello','Model'),model(s)],[t('Pagina','Page'),page]])
      +`<p class="hint">${t('Puoi cambiare il modello e gestire i siti consentiti in TALOS sul PC.','Change the model and manage allowed sites in TALOS on your PC.')}</p>`
      +(grants.length?grants.map(({site,name},i)=>`<div class="task" data-index="${i}">${info(t('Scrittura consentita','Writing allowed'),t('Campo','Field')+' '+esc(name)+t(' su ',' on ')+esc(site)+t(', finché non revochi il permesso.',', until revoked.'))}
        ${btn('revoke',t('Revoca permesso','Revoke permission'),'secondary','talos-button--block')}</div>`).join('')
        :detail(t('Quando serve il permesso?','When is permission needed?'),t('La pagina va allegata per ogni messaggio. Per modificare un campo serve una scelta separata.','Attach the page to each message. Editing a field needs separate permission.')))
      +detail(t('Cosa viene condiviso?','What is shared?'),t('Indirizzo, testo e nomi dei controlli della scheda attiva. I valori già presenti nei moduli sono esclusi.','Address, text and control names from the active tab. Existing form values are excluded.'));
  }
  return `<div class="veil"><section class="sheet" role="dialog" aria-labelledby="modal">
    <header class="line"><h3 id="modal">${title}</h3><div class="push">${small('close','x',t('Chiudi','Close'))}</div></header>${body}</section></div>`;
}

function illustration(off){
  return `<svg class="connect-art" viewBox="0 0 230 126" aria-hidden="true">
    <circle cx="115" cy="63" r="61" fill="var(--talos-accent-soft)" opacity=".55"/>
    <g fill="var(--surface)" stroke="var(--talos-border-strong)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
      <rect x="7" y="29" width="82" height="58" rx="7"/><path d="M37 87h22l2 9H35Z"/><path d="M27 96h42"/>
      <rect x="141" y="29" width="82" height="67" rx="8"/><path d="M141 44h82m-36 0v52"/>
      <path d="M149 36h1m5 0h1m5 0h1M151 56h26m-26 7h20m-20 7h14m-14 7h24" stroke="var(--line)" stroke-width="2.4"/>
    </g>
    <rect x="191" y="49" width="28" height="42" rx="4" fill="var(--talos-accent-soft)"/>
    <g class="mark"><use href="#brand" x="23" y="33" width="50" height="50"/><use href="#brand" x="190" y="54" width="30" height="30"/></g>
    <path d="M89 62h52" stroke="var(--talos-accent)" stroke-width="1.5" stroke-dasharray="3 3"/>
    <circle cx="115" cy="62" r="14" fill="var(--surface)" stroke="var(--line)"/>
    <use href="#i-${off?'unplug':'link'}" x="106" y="53" width="18" height="18" fill="none" stroke="var(--talos-${off?'danger':'accent-hover'})" stroke-width="1.9" stroke-linecap="round"/>
  </svg>`;
}
