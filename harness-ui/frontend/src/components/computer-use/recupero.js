import { t, linguaCorrenteDiT } from '../lingua.js';
import { elementi } from './centro-permessi.js';

const tr = (key,params) => t('computer.recover.' + key,params);

export function ricevuta(doc,s) {
  const { h,attr,div,I } = elementi(doc);
  const info = s.clarify ? 'clarify' : s.delivered ? 'delivered' : 'discarded';
  const dettaglio = Number.isFinite(s.quote) && info === 'discarded'
    ? t('computer.steer.standard',{ total: s.quote.toLocaleString(linguaCorrenteDiT() === 'it' ? 'it-IT' : 'en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }) : t('computer.steer.'+info);
  return attr(div('note',h('b','ok',I('check'),' '+t('computer.steer.received')),
    ' · «'+s.receipt.text+'»',h('br'),s.detail || dettaglio),{ role:'status' });
}

export function recupero(doc,s) {
  const { h,div,attr,box,titolo,btn,I } = elementi(doc);
  const { issue,checked } = s;
  const limite = issue === 'limit';
  const params = { app: s.app?.toLowerCase() === 'chrome' ? 'Chrome' : s.app || tr('fallback'), origin: s.origin };
  const testa = attr(div('outHead',box(checked ? 'yes' : 'alert',checked ? 'ok' : 'amber'),
    div('stack tight',titolo(tr(checked ? 'checked' : issue,params)),
      h('p','',s.detail || tr(issue+(checked ? 'Done' : 'Text'),params)))),{ role:'status' });
  const azioni = div('actions',btn('take',t('computer.hud.take'),'mouse'),
    !checked && !limite && btn('blocked',tr('close')),
    limite || checked ? btn('continue',tr(limite ? 'extend' : 'continue'),'play','primary')
      : btn('retry',tr('recheck'),'rotate','primary'));
  return [testa,div('note',checked ? tr('saved') : s.direction || tr(issue+'Hint')),
    div('row small',I('check','ok'),' '+(s.retained || tr('verified',{ count:s.verified ?? 0 }))),
    ...(s.receipt ? [ricevuta(doc,s)] : []),azioni];
}
