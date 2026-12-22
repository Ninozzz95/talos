// P07. Carta «Invio questo messaggio?» (scene 06 e 19) e protezione degli invii.
// Scena 06 con «Su richiesta»; scena 19 con Accesso pieno o dopo un cambio di indirizzo.
import { t,linguaCorrenteDiT } from '../lingua.js';
import { elementi } from './centro-permessi.js';

const tr = (k,p) => t('computer.send.'+k,p);
const conta = (k,n) => tr(k+(n === 1 ? '.one' : '.other'),{ n });
const nbsp = ' ';

export function grandezza(n) {
  const kb = Math.max(1,Math.round(n/1000));
  if (kb < 1000) return kb+' kB';
  return (Math.round(n/100000)/10).toString().replace('.',linguaCorrenteDiT() === 'it' ? ',' : '.')+' MB';
}

export function creaConfermaInvio(doc,s,{ chat = false,invia } = {}) {
  const { h,div,span,b,tag,btn,I,attr,box } = elementi(doc);
  const m = s.send;
  // P07-ter: rifiuto chiuso. Parti che non si vedono o contenuto illeggibile: nessuna carta d'invio, nessun pulsante che invia.
  if (m.status === 'cancelled' && m.reason === 'hidden') {
    // P10: il motivo in parole semplici, da una lista chiusa; nessun pulsante che invia.
    const why = ['hidden','bcc','sender','subject','body','recipients','parts','unreadable','extra','rich','format','toomany'].includes(m.why) ? m.why : 'unreadable';
    return attr(h('section','stack',div('row',box('alert','amber'),div('',h('h3','',tr('hidden')),span('subline why',tr('why.'+why))))),{ role:'alert' });
  }
  // Carta d'avanzamento della scena 06 (A:653-659). Dopo la prenotazione lo Stop è incerto: «inviata».
  if (['authorized','intended','dispatched'].includes(m.status)) {
    const sent = m.status !== 'authorized', ck = k => t('computer.checkout.'+k);
    return attr(h('section','stack',div('row',box(sent ? 'clock' : 'check',sent ? 'amber' : 'ok'),
      div('',h('h3','',ck(sent ? 'awaitProof' : 'authorized')),span('subline',tr('mail')+' · '+conta('people',m.count)+' · '+ck('recorded')))),
      h('p','',sent ? tr('sentCopy') : ck('closed')),div('note',ck(sent ? 'stopAfter' : 'stopBefore')),
      sent ? div('actions') : div('row small',I('clock'),' '+tr('checking'))),{ role:'status' });
  }
  // P07-ter (decisione del giudice): scena 19 SOLO in Accesso pieno; in Normale, anche col destinatario cambiato, scena 06
  // con l'avviso e il nome evidenziato («Faccio io» resta).
  const pieno = m.fullAccess === true;
  const app = ({ chrome:'Chrome',msedge:'Microsoft Edge',firefox:'Firefox',outlook:'Outlook' })[s.app] ?? s.app;
  const conteggio = tag(conta('recipients',m.count),'amber','mail');
  const titolo = div('spread wrap',h('h3','payTitle',tr('title')),
    pieno ? conteggio : div('row tight',conteggio,btn('chatView',tr(chat ? 'bar' : 'chat'),'chat','ghost smol')));
  const host = m.origin.replace(/^https:\/\//u,'');
  // Mittente come i destinatari: dominio non ASCII anche in xn--, segno «caratteri non latini» accanto.
  const da = m.from+(m.fromMixed && m.fromAscii ? ' · '+m.fromAscii : '');
  const origine = div('origin',app+' · '+(pieno ? '' : 'https://'),b(host),
    (pieno ? ' '+nbsp+'·'+nbsp+' ' : ' '+nbsp+' · '+nbsp+' ')+(m.onBehalf ? tr('onBehalf',{ sender:m.sender+(m.senderMixed && m.senderAscii ? ' · '+m.senderAscii : ''),from:da }) : tr('from',{ from:da })),
    (m.fromMixed || (m.onBehalf && m.senderMixed)) && tag(tr('nonLatin'),'amber','alert'));
  // Aggiunta di sicurezza non disegnata: risposte verso un altro indirizzo, riga propria nello stile dell'origine.
  const risposte = m.replyTo?.length > 0 && div('origin',tr('replyTo',{ to:m.replyTo.map(r => r.address+(r.ascii ? ' · '+r.ascii : '')).join(', ') }),
    m.replyTo.some(r => r.mixed) && tag(tr('nonLatin'),'amber','alert'));
  const cc = m.recipients.some(r => r.changed && r.role === 'cc');
  const avviso = cc && div('note progressNote tint compact',I('alert'),div('flex',tr('changed')));
  const righe = div('sendList',m.recipients.map(r => {
    const nome = b(r.name);
    if (pieno || r.changed) nome.className = r.changed ? 'amber' : '';
    // Dominio non ASCII anche in punycode; scritture mescolate con il segno «caratteri non latini».
    const indirizzo = r.mixed ? div('',span('subline',r.address+(r.ascii ? ' · '+r.ascii : '')),tag(tr('nonLatin'),'amber','alert'))
      : span('subline',r.address);
    return div('row',span('who',tr(r.role)),div('flex',nome,indirizzo),
      btn('deny',tr('no'),'','smol ghost',{ 'aria-label':tr('denyOne',{ name:r.name }) }));
  }));
  const corpo = div('note',b(m.subject),h('br',''),m.body,
    // P16 (ALTO-2), P17 (ALTO-1): ogni collegamento del corpo HTML sulla sua riga, «testo → meta», intero.
    Array.isArray(m.linkLines) && m.linkLines.map(x => attr(div('row small sendLink',tr('links',{ to:x.text+' → '+x.to })),{ style:'margin-top:7px' })),
    m.attachments.map(a => attr(div('row small',I('file'),' '+a.name+' · '+grandezza(a.size)),{ style:'margin-top:7px',
      // P13 (B5): lo sha256 corto dei byte caricati, sul titolo e sul nome accessibile della riga: il testo del mockup resta alla lettera.
      ...(typeof a.sha256 === 'string' && { title:'sha256 '+a.sha256.slice(0,12),'aria-label':a.name+' · '+grandezza(a.size)+' · sha256 '+a.sha256.slice(0,12) }) })));
  const azioni = pieno ? div('actions ',btn('deny',tr('cancelAll'),''),btn('send',conta('approve',m.count),'mail','primary'))
    : div('actions',btn('deny',tr('cancelAll'),''),btn('take',tr('take'),''),btn('approve',conta('approve',m.count),'mail','primary'));
  const carta = h('section','pay stack',titolo,origine,risposte,avviso,righe,corpo,h('small','',tr(pieno ? 'onceFull' : 'once')),azioni);
  let fatto = false;
  carta.addEventListener?.('click',e => {
    const a = e.target?.closest?.('[data-a]')?.getAttribute('data-a');
    const action = ({ deny:'deny',take:'take',approve:'send',send:'send' })[a];
    if (!action || fatto || typeof invia !== 'function') return;
    // Una sola risposta: i comandi vecchi si spengono subito; Stop resta fuori dalla carta.
    fatto = true;
    for (const n of carta.querySelectorAll?.('button') ?? []) n.disabled = true;
    void invia({ action,requestId:s.requestId,revision:m.revision,fingerprint:m.fingerprint });
  });
  return carta;
}

export function creaProtezioneInvii(doc,{ protect = true,phase = '',alCambio } = {}) {
  const { h,div,span,b,tag,btn,I,box,item,attr } = elementi(doc);
  const interruttore = attr(h('button','switch'),{ role:'switch','aria-label':tr('always'),'aria-checked':protect,'data-a':'protect' });
  const nodi = [div('row status',box('shield',protect ? 'ok' : 'amber'),
    div('flex',h('h3','',tr('always')),span('subline',tr(protect ? 'alwaysOn' : 'alwaysOff'))),interruttore)];
  if (phase === 'disable') nodi.push(div('frame stack',h('h3','',tr('disableTitle')),
    div('note progressNote danger',I('alert'),div('flex',tr('disableWarning'))),
    div('actions ',btn('disable',tr('disable'),'','warn'),btn('keep',tr('keep'),'shield','primary'))));
  nodi.push(h('section','stack frame',div('spread wrap',h('h3','',tr('before')),
    tag(tr(protect ? 'needYes' : 'fullAccess'),protect ? 'ok' : 'amber',protect ? 'lock' : 'alert')),
  h('p','',tr(protect ? 'draftOn' : 'draftOff')),
  div('',item('person',tr('allRecipients'),tr('allRecipientsSub'),null,''),item('file',tr('content'),tr('contentSub'),null,''))));
  // «Riattiva» (B:1035): il bottone vero resta; il riquadro «Prova con Accesso pieno» è una simulazione (SPEC 1.1).
  if (!protect) nodi.push(div('actions ',btn('keep',tr('reactivate'),'shield')));
  const radice = div('stack',nodi);
  radice.addEventListener?.('click',e => {
    const a = e.target?.closest?.('[data-a]')?.getAttribute('data-a');
    // Spegnere chiede l'avviso e il gesto «Disattiva»; riaccendere vale subito.
    if (a === 'protect') alCambio?.(protect ? { phase:phase === 'disable' ? '' : 'disable' } : { alwaysConfirmSend:true });
    else if (a === 'keep') alCambio?.(protect ? { phase:'' } : { alwaysConfirmSend:true });
    else if (a === 'disable' && phase === 'disable') alCambio?.({ alwaysConfirmSend:false,confirmSendDisable:true });
  });
  return radice;
}
