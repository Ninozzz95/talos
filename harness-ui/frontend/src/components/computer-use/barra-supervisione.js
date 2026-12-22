import { t, linguaCorrenteDiT } from '../lingua.js';
import { elementi } from './centro-permessi.js';
import { recupero, ricevuta } from './recupero.js';
import { passaggioControllo } from './passaggio-controllo.js';
import { creaScontrino,pagamentoValido } from './scontrino.js';
import { creaConfermaInvio } from './conferma-invio.js';

const tr = key => t('computer.hud.' + key);
const azioni = { premi: 'press', clic: 'press', scegli: 'press', scrivi: 'write', tasti: 'write',
  scorri: 'scroll', apri: 'open', aspetta: 'wait' };
const descrivi = s => s.actionLabel || tr(Object.hasOwn(azioni,s.tipo) ? azioni[s.tipo] : 'working');
const due = n => String(n).padStart(2,'0');
const tempo = ms => due(Math.floor(ms / 60000)) + ':' + due(Math.floor(ms / 1000) % 60);
const costo = (n, valuta) => Number.isFinite(n) && n >= 0
  ? n.toLocaleString(linguaCorrenteDiT() === 'it' ? 'it-IT' : 'en-US',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (valuta === 'USD' ? ' USD' : ' €')
  : tr('costUnknown');

export function creaBarraSupervisione({ document: doc, stato, alAzione }) {
  const { h, div, span, b, attr, I, btn } = elementi(doc);
  const nodo = attr(h('section'), { 'aria-label': tr('title') });
  const ico = (a, ic, title, cl = 'ghost') => btn(a,'',ic,'ico ' + cl,{ 'aria-label': title, title });
  const top = div('row hudtop');
  const meter = attr(div('meter'), { 'aria-hidden': true });
  const body = div('body');
  const input = attr(h('input'), { 'aria-label': tr('field'), autocomplete: 'off', placeholder: tr('protected'), maxlength: 180 });
  const compose = attr(div('compose', I('lock'), input, ico('mic','mic',stato.micLabel || tr('mic')),
    ico('submit','up',tr('submit'),'primary')), { title: tr('privacy') });
  const foot = div('hudFoot');
  nodo.append(top,meter,body,compose,foot);
  let corrente, busy = false, arresto = false, ultimo, info, contenuto, aggiornaTempo, bozzaPrima, risposta;
  function avviso(msg) {
    nodo.querySelector('[role="alert"]')?.remove();
    if (msg) nodo.append(attr(div('note danger', msg), { role: 'alert' }));
  }
  async function azione(a) {
    if (arresto === 'attesa' || (arresto && a !== 'stop')) return;
    // P11: la carta d'invio risponde da sé (sendAnswer); dalla barra resta solo lo Stop.
    if (corrente.phase === 'send' && a !== 'stop') return;
    if (aggiornaTempo) {
      if (a === 'mouse') a = 'take';
      if (a === 'work') a = 'resumeHandoff';
      if (a === 'submit') { avviso(t('computer.handoff.draft')); return; }
      if (!['stop','return','resumeHandoff','take','chat','mic'].includes(a)) return;
    }
    if (a === 'mic') { avviso(tr('mic')); return; }
    if (corrente.phase === 'payment') {
      if (a === 'chatView') a = 'chat';
      if (a === 'submit' && !input.value.trim()) return;
      if (a === 'submit' && ['authorized','intended'].includes(corrente.payment.status)) a = 'stop';
      if (a === 'submit' && !/^(?:stop|ferma|fermati|annulla|basta|cancel)\b/iu.test(input.value.trim())) {
        if (corrente.payment.status === 'dispatched') {
          input.value = '';
          const msg = attr(div('',t('computer.checkout.sent')),{ role:'status' });
          msg.id = 'alert';
          nodo.parentNode?.querySelector('#alert')?.remove();
          nodo.parentNode?.append(msg);
          setTimeout(() => msg.remove(),2900).unref?.();
          return;
        }
        avviso(t('computer.checkout.draft'));
        return;
      }
      if (a === 'approve' && corrente.payment.blocked) return;
    }
    if (a === 'pause' && corrente.phase === 'paused') {
      if (corrente.clarify) { input.focus(); return; }
      a = 'resume';
    }
    if (corrente.liveSteering) {
      if (a === 'submit') {
        a = /^(?:fermati|ferma|fermo|fermatevi|stop|basta|alt|annulla|smetti|interrompi|halt|cancel|abort|esc)\b/iu.test(input.value.trim()) ? 'stop' : 'correct';
      }
      if (a === 'retry') a = 'recheck';
      if (a === 'blocked') a = 'closeBlocked';
      if (a === 'continue') a = corrente.issue === 'limit' ? 'extendTime' : 'resume';
    }
    const submit = a === 'submit' || a === 'correct', stop = a === 'stop';
    const scelta = corrente.phase === 'payment' && ['approve','cancel','take'].includes(a);
    if (scelta && (!corrente.requestId || risposta === corrente.requestId)) return;
    const testo = submit ? input.value : '';
    if (submit && (!testo.trim() || testo.length > 180)) return;
    if (busy && !stop) return;
    if (!stop) busy = true;
    avviso(null);
    if (stop && corrente.phase !== 'payment') {
      arresto = 'attesa';
      const testoStop = div('frame stack',h('h3','',tr('stopping')),attr(h('p','',corrente.liveSteering ? t(corrente.delivered ? 'computer.stop.sent' : 'computer.stop.pending') : tr('waitStop')),{ role: 'status' }));
      if (aggiornaTempo) nodo.replaceChildren(testoStop);
      else body.replaceChildren(testoStop);
    }
    try {
      const requestId = corrente.requestId;
      await alAzione(a, scelta ? { requestId } : submit ? { text: testo.trim() } : {});
      if (scelta) risposta = requestId;
      if (stop) arresto = 'inviato';
      if (submit && input.value === testo) { input.value = ''; bozza(); }
    } catch {
      if (stop) {
        arresto = false;
        ultimo = null;
        aggiorna(corrente,contenuto);
      }
      avviso(tr('error'));
      if (aggiornaTempo) nodo.querySelector('[role="alert"]')?.append(btn('chat',t('computer.handoff.chat'),'chat'));
    } finally { if (!stop) busy = false; }
  }
  nodo.addEventListener('click', e => {
    const a = e.target?.closest?.('[data-a]')?.getAttribute('data-a');
    if (a) void azione(a);
  });
  function bozza() {
    body.querySelector('.note.tint')?.remove();
    if (corrente.liveSteering && corrente.phase === 'working' && !corrente.receipt && input.value.trim())
      body.append(div('note tint',t('computer.steer.draft')));
  }
  input.addEventListener('input',bozza);
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.repeat) return;
    e.preventDefault();
    void azione('submit');
  });
  nodo.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.isComposing && !e.repeat) { e.preventDefault(); void azione('stop'); }
  });
  function aggiorna(s, pannello) {
    corrente = s;
    if (arresto) return;
    const { elapsedMs, ...resto } = s;
    const firma = JSON.stringify(resto);
    if (firma !== ultimo || contenuto !== pannello) {
      ultimo = firma;
      contenuto = pannello;
      const focus = doc.activeElement;
      const a = nodo.contains(focus) && focus.getAttribute('data-a');
      const pausa = s.phase === 'paused', presa = s.phase === 'taken';
      const fixed = s.espansa === true || s.phase === 'review' || s.phase === 'recovery';
      const chrome = s.app?.toLowerCase() === 'chrome';
      nodo.className = ['hud', !fixed && (s.passi || s.receipt) && 'avoid', 'float', fixed && 'expanded', !fixed && s.alto && 'high',
        ...['stretta','bassa'].filter(k => s[k])].filter(Boolean).join(' ');
      nodo.dataset.larga = String(!!s.larga);
      nodo.dataset.compatta = String(!!s.compatta);
      if (s.maxHeight) nodo.style.maxHeight = s.maxHeight + 'px';
      info = span('small num','');
      const totale = Number.isSafeInteger(s.totalSteps) && s.totalSteps > 0 ? s.totalSteps : null;
      const sito = s.phase === 'payment' ? s.payment.origin?.slice(8) || t('computer.checkout.unknown')
        : s.liveSteering ? s.origin?.replace(/^https?:\/\//iu,'') : s.origin;
      top.replaceChildren(I(chrome ? 'chrome' : 'pc'), b(chrome ? 'Chrome' : s.app || 'TALOS'), span('small scope', sito || (s.issue === 'origin' ? t('computer.recover.unknown') : '')),
        span('push',''), span('small num', String(s.step || 0) + '/' + (totale ?? '–')), info);
      if (!fixed) top.append(ico('move','move',tr(s.alto ? 'moveDown' : 'moveUp')));
      const stop = btn('stop',t('computer.common.stop'),'stop','warn');
      stop.append(h('kbd','','Esc'));
      if (s.phase === 'private' || s.phase === 'review') {
        if (!aggiornaTempo) {
          bozzaPrima = input.value;
          input.value = '';
        }
        aggiornaTempo = passaggioControllo(doc,s,{ nodo,compose,stop,costo: costo(s.modelCost,s.currency) });
        if (a) nodo.querySelector('[data-a="' + a + '"]')?.focus();
        return aggiornaTempo(tempo(elapsedMs));
      }
      if (aggiornaTempo) {
        aggiornaTempo = null;
        delete nodo.dataset.scena;
        input.value = bozzaPrima;
        bozzaPrima = null;
        nodo.replaceChildren(top,meter,body,compose,foot);
      }
      if (fixed) {
        meter.remove();
        if (s.phase === 'payment') body.replaceChildren(creaScontrino(doc,s));
        else if (s.phase === 'send') body.replaceChildren(creaConfermaInvio(doc,s,{ invia: p => alAzione('sendAnswer',p).catch(() => avviso(tr('error'))) }));
        else if (s.phase === 'recovery') body.replaceChildren(...recupero(doc,s));
        else body.replaceChildren(pannello ?? div('what',tr('hold')));
        foot.className = 'spread';
        const label = s.phase !== 'payment' ? tr('protectedCommands') : s.payment.status === 'requested'
          ? t('computer.checkout.answer') : s.payment.number ? t('computer.checkout.reference',{ id:s.payment.number }) : t('computer.checkout.registered');
        foot.replaceChildren(h('small','',label),stop);
      } else {
        if (!meter.parentNode) {
          top.remove();
          nodo.prepend(top,meter);
        }
        foot.className = 'hudFoot';
        ordinaria(s,totale,presa,pausa,stop);
      }
      if (a) nodo.querySelector('[data-a="' + a + '"]')?.focus();
    }
    if (aggiornaTempo) return aggiornaTempo(tempo(elapsedMs));
    info.textContent = '· \u00a0' + tempo(elapsedMs) + ' \u00a0·\u00a0 ' + costo(s.modelCost, s.currency);
  }
  function ordinaria(s,totale,presa,pausa,stop) {
    meter.replaceChildren(...Array.from({ length: Math.min(totale || 0, 100) },(_,i) => h('i',i < s.step ? 'done' : '')));
    const what = div('what', presa ? tr('taken') : pausa ? tr('hold') : descrivi(s));
    if (!pausa && !presa && s.target) what.append(' ',h('strong','', '→ ' + s.target));
    body.replaceChildren(what);
    if (s.receipt) body.append(ricevuta(doc,s));
    else if (pausa || presa) body.append(h('small','',tr(presa ? 'back' : 'pauseHint')));
    bozza();
    if (s.passi) {
      const eventi = (s.storia ?? []).map(v => h('li','', h('time','',tempo(v.elapsedMs)),
        h('span','point ' + (v.color ?? 'ok'), I(v.icon || 'yes')), div('',b(descrivi(v)),v.target && h('p','',v.target))));
      body.append(div('stack rule',span('eyebrow',tr('history')),
        eventi.length ? h('ol','timeline',eventi) : h('small','',tr('empty'))));
    }
    const pause = btn('pause',tr(pausa ? 'resume' : 'pause'),pausa ? 'play' : 'pause');
    const take = btn('take',tr('take'),'mouse','',{ 'aria-label': tr('takeLabel') });
    if (presa) { pause.disabled = true; take.disabled = true; }
    foot.replaceChildren(pause, take, btn('steps',tr(s.passi ? 'close' : 'steps'),'list','',{ 'aria-expanded': !!s.passi }),stop);
  }
  aggiorna(stato);
  return { nodo, aggiorna };
}

// La pagina #hud parte vuota. Solo il guscio, dopo la verifica della
// protezione, le consegna un'istantanea. Il campo resta nel DOM locale.
export function montaBarra(doc, win) {
  const contenitore = doc.createElement('div');
  contenitore.setAttribute('data-cu-approved','');
  doc.body.append(contenitore);
  let barra, attuale, invioPremuto = false, rilascio;
  // Invio attiva il pulsante già al keydown. Blur anticipato farebbe
  // arrivare il keyup all'altra finestra, come una nuova presa della persona.
  doc.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (attuale?.liveSteering || ['private','review','working'].includes(attuale?.phase))) invioPremuto = true;
  },true);
  doc.addEventListener('keyup', e => {
    if (e.key !== 'Enter') return;
    invioPremuto = false;
    rilascio?.();
    rilascio = null;
  },true);
  win.addEventListener?.('blur', () => { invioPremuto = false; rilascio = null; });
  async function invia(action,payload) {
    rilascio = null;
    if (action === 'chat') { win.open('talos-bolla:porta-davanti'); return; }
    const { sessionId,runId,toolCallId,revision } = attuale;
    const commandId = win.crypto.randomUUID();
    const res = await win.fetch('/api/v1/computer-use/control', { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId,runId,toolCallId,commandId,expectedRevision: revision,action,payload }) });
    if (!res.ok) throw Error();
    const { data } = await res.json();
    if (data?.status !== 'applied' || data.commandId !== commandId) throw Error();
    if (action === 'correct' && (!Number.isSafeInteger(data.revision) || data.revision <= revision)) throw Error();
    const campo = barra.nodo.querySelector('input');
    const invio = action === 'submit' || action === 'correct';
    const nuovaBozza = invio && campo?.value.trim() !== payload.text;
    if (!nuovaBozza && action !== 'stop' && (doc.activeElement !== campo || invio)) {
      const libera = () => {
        doc.activeElement?.blur?.();
        win.open('talos-bolla:rilascia');
      };
      if (invioPremuto) rilascio = libera;
      else libera();
    }
  }
  win.talosHud = msg => {
    const s = msg?.stato;
    if (msg?.tipo !== 'cu-hud' || s?.version !== 1 || !Number.isSafeInteger(s.revision)
      || ![s.sessionId,s.runId,s.toolCallId].every(v => typeof v === 'string' && v)
      || !['active','working','paused','taken','private','review','correcting','recovery','blocked','payment','send'].includes(s.phase) || !Number.isFinite(s.elapsedMs)) return false;
    if (s.phase === 'payment' && !pagamentoValido(s)) return false;
    if (s.phase === 'send' && (!s.send || typeof s.send !== 'object' || (s.send.status === 'requested'
      ? typeof s.requestId !== 'string' || s.requestId !== s.send.requestId : s.send.status !== 'cancelled' || s.send.reason !== 'hidden'))) return false;
    if (['recovery','correcting','blocked'].includes(s.phase) && s.liveSteering !== true) return false;
    if (s.phase === 'recovery' && (!['window','noEffect','limit','origin'].includes(s.issue)
      || typeof s.checked !== 'boolean' || (s.checked && s.issue === 'limit'))) return false;
    if (s.receipt && (typeof s.receipt.text !== 'string' || typeof s.receipt.commandId !== 'string'
      || !Number.isSafeInteger(s.receipt.revision) || s.receipt.revision > s.revision)) return false;
    if (['private','review'].includes(s.phase) && (!['barra','mouse','tastiera'].includes(s.reason)
      || s.capture !== false || s.microphone !== false || typeof s.canReturn !== 'boolean'
      || (s.phase === 'review' && s.reading !== true && (typeof s.review?.titleChanged !== 'boolean'
        || typeof s.review?.contentChanged !== 'boolean')))) return false;
    if (attuale && (s.revision < attuale.revision ||
      ['sessionId','runId','toolCallId'].some(k => attuale[k] !== s[k]))) return false;
    attuale = s;
    if (!barra) {
      barra = creaBarraSupervisione({ document: doc, stato: s, alAzione: invia });
      contenitore.append(barra.nodo);
    } else barra.aggiorna(s);
    return true;
  };
  doc.documentElement.setAttribute('data-cu-hud','');
}
