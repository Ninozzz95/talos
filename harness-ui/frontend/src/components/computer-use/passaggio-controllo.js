import { t } from '../lingua.js';
import { elementi } from './centro-permessi.js';

const tr = (k,p) => t('computer.handoff.' + k,p);
const motivo = s => tr(s.reason === 'tastiera' ? 'keyboard' : s.reason === 'barra' ? 'mine' : 'mouse');

// Il fondale oscurato rappresenta la vista di TALOS nell'anteprima.
// Sul PC la persona deve poter continuare a vedere e usare il programma.
export function avvisoPrivato(doc,s) {
  const { div,h,I } = elementi(doc);
  const testo = s.reason === 'barra' ? tr('hidden') : tr('stopped') + ' ' +
    (s.cancelledClick ? tr('cancelled',{ target: s.cancelledClick }) : tr('discarded'));
  return div('store privacy',div('handoff',I('lock','big'),h('h2','',motivo(s)),h('p','',testo)));
}

export function passaggioControllo(doc,s,{ nodo,compose,stop,costo }) {
  const { div,h,b,I,span,btn,attr,item,titolo } = elementi(doc);
  const manuale = s.reason === 'barra', review = s.phase === 'review';
  const pc = doc.documentElement?.hasAttribute('data-cu-hud');
  const app = s.app?.toLowerCase() === 'chrome' ? 'Chrome' : s.app || 'TALOS';
  const ic = app === 'Chrome' ? 'chrome' : 'pc';
  const torna = btn('return',tr('return'),'right','primary');
  torna.disabled = s.canReturn !== true;
  const info = span('small num','');
  const top = div('row hudtop',I(ic),b(app),span('small scope',s.origin || ''),span('push',''),
    manuale && span('small num',String(s.step || 0) + '/' + (s.totalSteps || '–')),info);
  const body = attr(div('body'),{ 'aria-live': 'polite' });
  const errore = s.error && attr(div('note danger',tr(s.error === 'blocked' ? 'blocked' : 'window')),{ role: 'status' });
  nodo.dataset.scena = manuale ? '07' : '16';
  if (!review && manuale) {
    nodo.replaceChildren(div('row',I('lock','ok'),b(tr('owner')),span('push small',app + ' · ' + costo)),
      h('p','small',tr('noCapture')),compose,div('spread',torna,stop));
    if (errore) nodo.append(errore);
  } else if (!review) {
    if (pc) body.append(attr(div('row',I('lock','ok'),b(motivo(s))),{ title: tr('stopped') + ' ' + tr('discarded') }));
    body.append(div('what',tr('auto') + ' · ',h('strong','',tr('waiting'))),
      h('p','',tr(s.reason === 'tastiera' ? 'idleKeyboard' : 'idleMouse')),div('actions start'));
    if (errore) body.append(errore);
    nodo.replaceChildren(top,body,div('hudFoot',torna,stop));
  } else {
    if (s.reading) body.append(div('what',tr('reading')));
    else {
      const r = s.review;
      const changes = r.titleChanged ? r.contentChanged ? 'both' : 'title' : r.contentChanged ? 'content' : 'same';
      const note = tr(manuale ? 'oldClick' : 'discarded') + ' ' + tr(r.payment ? 'payment' : 'confirm');
      body.append(titolo(tr('review')),item(ic,r.title || s.origin || app,r.summary || tr(changes)),
        manuale ? div('note',note) : div('note progressNote',I('shield'),div('flex',note)),
        div('actions',btn(manuale ? 'take' : 'mouse',tr('back'),'mouse'),
          btn(manuale ? 'resumeHandoff' : 'work',tr('resume'),'play','primary')));
    }
    nodo.replaceChildren(top,body);
    if (manuale) nodo.append(compose);
    nodo.append(div('spread',h('small','',t('computer.hud.protectedCommands')),stop));
  }
  return tempo => {
    info.textContent = (manuale ? '· \u00a0' : '') + tempo + ' \u00a0·\u00a0 ' +
      (manuale ? costo : !review ? tr('paused') : s.locale === true ? tr('local') : costo);
  };
}
