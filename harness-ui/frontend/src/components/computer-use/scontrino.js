import { t,linguaCorrenteDiT } from '../lingua.js';
import { elementi } from './centro-permessi.js';

const tr = (k,p) => t('computer.checkout.'+k,p);
const hud = k => t('computer.hud.'+k);
const intero = n => Number.isSafeInteger(n) && n >= 0;
const metodo = /^(?:PayPal|Apple Pay|Google Pay|(?:(?:visa|mastercard|amex|maestro|discover)\s+)?(?:[•*·]\s?){2,}(?:\d{2}|\d{4}))$/iu;
const testo = v => typeof v === 'string' && v.length > 0 && v.length <= 255;
const fasi = ['requested','authorized','intended','dispatched','verified','uncertain'];

export function pagamentoValido(s) {
  const p = s?.payment;
  if (!p || s.phase !== 'payment' || !s.espansa || !s.liveSteering || !fasi.includes(p.status)
    || !intero(p.revision) || p.revision > s.revision || typeof p.blocked !== 'boolean'
    || (p.status === 'requested' ? !testo(s.requestId) || p.revision !== s.revision : !!s.requestId)
    || !Array.isArray(p.items) || p.items.some(a => !testo(a?.name) || !intero(a.quantity) || !a.quantity || !intero(a.amount))
    || p.shipping && (!testo(p.shipping.name) || !intero(p.shipping.amount))
    || p.method != null && !metodo.test(p.method)
    || p.total != null && !intero(p.total) || p.cap != null && !intero(p.cap)
    || p.remaining != null && !Number.isSafeInteger(p.remaining)) return false;
  try {
    if (p.origin != null && (!testo(p.origin) || !p.origin.startsWith('https://') || new URL(p.origin).origin !== p.origin)) return false;
  } catch { return false; }
  if (p.blocked) return p.status === 'requested';
  return !!p.origin && !!p.method && !!p.shipping && !!p.items.length && !!p.total
    && ['EUR','GBP','USD','CHF'].includes(p.currency) && p.items.reduce((v,a) => v+a.amount,p.shipping.amount) === p.total
    && (p.cap === null ? p.remaining === null : (!p.capCurrency || p.capCurrency === p.currency)
      && intero(p.remaining) && p.total + p.remaining <= p.cap);
}

function importo(n,valuta) {
  if (!intero(n)) return tr('unknown');
  const sep = linguaCorrenteDiT() === 'it' ? ',' : '.';
  return Math.floor(n/100)+sep+String(n%100).padStart(2,'0')+' '+(valuta === 'EUR' ? '€' : valuta);
}

export function creaScontrino(doc,s,chat = false) {
  const { h,div,span,b,tag,btn,I,box,attr } = elementi(doc);
  const p = s.payment;
  const cifra = n => importo(n,p.currency);
  const totale = cifra(p.total);
  const host = p.origin?.slice(8) || tr('unknown');
  const app = ({ chrome:'Chrome',msedge:'Microsoft Edge',firefox:'Firefox' })[s.app] ?? s.app;
  if (p.status !== 'requested') {
    const sent = p.status === 'dispatched';
    if (p.status === 'uncertain' || p.status === 'verified')
      return attr(div('note',tr(p.status === 'verified' ? 'proof' : 'uncertain')),{ role:'status' });
    const merchant = p.merchant || host;
    return attr(h('section','stack',div('row',box(sent ? 'clock' : 'check',sent ? 'amber' : 'ok'),
      div('',h('h3','',tr(sent ? 'awaitProof' : 'authorized')),span('subline',merchant+' · '+totale+' · '+tr('recorded')))),
      h('p','',sent ? tr('checkingReceipt',{ merchant }) : tr('closed')),div('note',tr(sent ? 'stopAfter' : 'stopBefore')),
      sent ? div('actions') : div('row small',I('clock'),' '+tr('checkingPrice'))),{ role:'status' });
  }
  const pair = (label,value,cl='') => div(cl,h('dt','',label),h('dd','',value));
  const over = p.remaining < 0;
  const approve = btn('approve',tr('pay',{ totale }),'','primary');
  approve.disabled = p.blocked;
  const origin = span('');
  origin.append(app+' · '+(p.origin ? 'https://' : ''),b(host));
  const nota = p.blocked ? [p.changed && tr('changed'),tr('overCap')] : [p.review && tr('review'),tr('once')];
  return h('section','pay stack',div('spread wrap',h('h3','payTitle',tr('title')),tag(tr('single'),'amber')),
    div('row origin',I('lock'),origin),
    p.items.map(a => div('row',div('thumb',I('bag')),
      div('flex',b(a.quantity+' × '+a.name),a.detail && span('subline',a.detail)),b(cifra(a.amount)))),
    h('dl','pairs',pair(p.shipping?.name || tr('shipping'),cifra(p.shipping?.amount)),
      pair(tr(p.taxIncluded ? 'taxTotal' : 'total')+' · '+(p.currency || tr('unknown')),totale,'total'),
      pair(tr('method'),p.method || tr('unknown')),
      pair(tr('cap'),p.cap == null ? tr('none') : [importo(p.cap,p.capCurrency ?? p.currency),p.remaining != null && ' · ',
        p.remaining != null && span(over ? 'bad' : 'ok',tr(over ? 'excess' : 'left',{ totale:cifra(Math.abs(p.remaining)) }))])),
    div('note '+(p.blocked ? 'danger' : ''),nota.filter(Boolean).join(' ')),
    div('actions',btn('cancel',tr('cancel'),''),btn('take',tr('take'),''),approve),
    div('spread wrap',btn('chatView',tr(chat ? 'bar' : 'chat'),chat ? 'pc' : 'chat','ghost smol')));
}

export function chatPagamento(doc,s,invia) {
  const { h,div,span,btn,attr,I } = elementi(doc);
  const ico = (a,ic,title,cl='ghost') => btn(a,'',ic,'ico '+cl,{ 'aria-label':title,title });
  const input = attr(h('input'),{ 'aria-label':hud('field'),autocomplete:'off',placeholder:hud('protected'),maxlength:180 });
  const compose = attr(div('compose',I('lock'),input,ico('mic','mic',s.micLabel || hud('mic')),ico('submit','up',hud('submit'),'primary')),
    { title:hud('privacy') });
  const stop = btn('stop',t('computer.common.stop'),'stop','warn');
  stop.append(h('kbd','','Esc'));
  const costo = Number.isFinite(s.modelCost) ? s.modelCost.toLocaleString(linguaCorrenteDiT() === 'it' ? 'it-IT' : 'en-US',
    { minimumFractionDigits:2,maximumFractionDigits:2 })+(s.currency === 'USD' ? ' USD' : ' €') : hud('costUnknown');
  const frame = div('frame stack',creaScontrino(doc,s,true),compose,div('spread',h('small','',tr('paused',{ cost:costo })),stop));
  let busy = false;
  async function azione(a) {
    if (a === 'submit' && /^(?:stop|ferma|fermati|annulla|basta|cancel)\b/iu.test(input.value.trim())) a = 'stop';
    if (!a || (busy && a !== 'stop') || (a === 'approve' && s.payment.blocked)) return;
    frame.querySelector('[role="alert"]')?.remove();
    const avviso = msg => frame.append(attr(div('note',msg),{ role:'alert' }));
    if (a === 'mic' || a === 'submit') return avviso(a === 'mic' ? hud('mic') : tr('draft'));
    busy = a !== 'chatView';
    try { await invia(a); }
    catch { busy = false; avviso(hud('error')); }
  }
  frame.addEventListener('click',e => void azione(e.target.closest?.('[data-a]')?.getAttribute('data-a')));
  input.addEventListener('keydown',e => {
    if (e.key === 'Enter' && !e.isComposing && !e.repeat) { e.preventDefault(); void azione('submit'); }
  });
  return div('content width stack',div('bot',span('logo mini','T'),div('stack flex',h('p','',tr(s.phone ? 'waitingHere' : 'local')),frame)));
}
