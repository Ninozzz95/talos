import { t, linguaCorrenteDiT } from '../lingua.js';

const tr = (key, params) => t('computer.' + key, params);
const lang = () => linguaCorrenteDiT() === 'it' ? 'it-IT' : 'en-US';
const forme = {
  file: 'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4', person: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q1-7 8-7t8 7',
  check: 'M4 12l5 5L20 6',
  rotate: 'M20 11a8 8 0 1 0-2 7M20 5v6h-6',
  card: 'M2 5h20v14H2ZM2 9h20M6 15h4',
  up: 'M12 20V4m-7 7 7-7 7 7',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4',
  mouse: 'M6 9a6 6 0 0 1 12 0v6a6 6 0 0 1-12 0zM12 7v3',
  pause: 'M8 5v14m8-14v14',
  stop: 'M5 5h14v14H5Z',
  list: 'M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1',
  move: 'M12 3v18M9 6l3-3 3 3M9 18l3 3 3-3M3 12h18M6 9l-3 3 3 3m12-6 3 3-3 3',
  "right": "M4 12h16m-7-7 7 7-7 7",
  "play": "M6 4l13 8-13 8z",
  "clock": "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  "chat": "M3 4h18v13H9l-6 4z",
  "pc": "M3 4h18v13H3Z M12 17v4M8 21h8",
  "phone": "M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M11 18h2",
  "shield": "M12 2 3 6v5q1 7 9 11 8-4 9-11V6ZM8 12l3 3 5-6",
  "yes": "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
  "alert": "M12 3 2 20h20ZM12 9v5m0 3h.01",
  "eye": "M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  "bag": "M5 7h14l2 14H3ZM9 9V6a3 3 0 1 1 6 0v3",
  "mail": "M3 5h18v14H3ZM3 6l9 7 9-7",
  "world": "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18",
  "sliders": "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7ZM13 15h4v4h-4Z",
  "folder": "M2 6h8l2 2h10v12H2Z"
};
const nomi = new Map([['chrome','Google Chrome'], ['msedge','Microsoft Edge'], ['firefox','Firefox']]);
const nomeApp = s => nomi.get(s?.toLowerCase()) ?? s;
const breve = s => nomeApp(s) === 'Google Chrome' ? 'Chrome' : nomeApp(s);
const icona = s => breve(s) === 'Chrome' ? 'chrome' : 'pc';

export function elementi(doc) {
  function h(tag, classe, ...figli) {
    const n = doc.createElement(tag);
    if (classe) n.className = classe;
    n.append(...figli.flat().filter(x => x !== null && x !== undefined && x !== false));
    return n;
  }
  const div = (c, ...figli) => h('div', c, ...figli);
  const span = (c, testo) => h('span', c, testo);
  const b = testo => h('b', '', testo);
  const titolo = testo => h('h3', '', testo);
  const attr = (n, valori) => {
    for (const [k,v] of Object.entries(valori)) n.setAttribute(k, String(v));
    return n;
  };
  const svg = (tag, valori) => attr(doc.createElementNS('http://www.w3.org/2000/svg', tag), valori);
  function I(nome, classe = '') {
    const chrome = nome === 'chrome';
    const n = svg('svg', { class: 'i ' + (chrome ? 'chrome' : classe), viewBox: '0 0 24 24', 'aria-hidden': true });
    if (chrome) {
      n.style.stroke = 'none';
      n.append(svg('path', { fill: '#eb6757', d: 'M2.5 6A11 11 0 0 1 22 7H12l-4.4 7.5Z' }),
        svg('path', { fill: '#efbd4c', d: 'M22 7a11 11 0 0 1-10 16l5-9-5-7Z' }),
        svg('path', { fill: '#60b884', d: 'M12 23A11 11 0 0 1 2.5 6l5.2 9H16Z' }),
        svg('circle', { cx: 12, cy: 12, r: 5, fill: '#498aea', stroke: 'white', 'stroke-width': 1.5 }));
    } else {
      const path = svg('path', { d: forme[nome] });
      if (nome === 'pause') path.style.strokeWidth = '3.6';
      if (nome === 'stop') path.setAttribute('fill', 'currentColor');
      n.append(path);
    }
    return n;
  }
  function btn(a, testo, nome, classe = '', altro = {}) {
    return attr(h('button', 'btn ' + classe, nome && I(nome), testo), { type: 'button', 'data-a': a, ...altro });
  }
  const tabs = (prefix, labels, index, label) => attr(div('tabs', labels.map((l,i) =>
    btn(prefix + i, l, null, '', { 'aria-pressed': index === i }))), { role: 'group', 'aria-label': label });
  const tag = (testo, c = '', nome) => h('span', 'tag ' + c, nome && I(nome), testo);
  const box = (nome, c = '') => span('iconbox ' + c, I(nome, 'big'));
  const item = (nome, testo, sub, azione, c) => div('item', box(nome,c), div('flex', b(testo), span('subline', sub)), azione);
  return { h, div, span, b, titolo, attr, I, btn, tabs, tag, box, item };
}

function descrizione(v, adesso) {
  if (v.revokedAt) return tr('grant.again');
  if (v.expired) return tr('grant.expired');
  const tipo = v.rights.includes('write') ? 'write' : v.rights.includes('click') ? 'click' : v.rights.includes('purchase') ? 'purchase' : 'read';
  let durata = tr('grant.until');
  if (v.expiresAt) {
    const fine = new Date(v.expiresAt);
    durata = fine.toDateString() === new Date(adesso).toDateString()
      ? tr('grant.hour', { time: fine.toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit' }) })
      : tr('grant.date', { date: fine.toLocaleDateString(lang(), { day: 'numeric', month: 'long' }) });
  }
  return tr('grant.' + tipo) + ' · ' + durata;
}

export function creaCentroPermessi({ document: doc, stato, tab = 0, grants = [], alAzione, adesso = Date.now() }) {
  const { h, div, span, b, titolo, attr, I, btn, tabs, tag, box, item } = elementi(doc);
  const r = stato, on = r.acceso === true;
  const root = div('content stack', div('spread wrap', h('h2','',tr('setup.title')),
    tabs('tab', [tr('setup.status'),tr('setup.places')], tab, tr('setup.center'))));
  const s = (key, params) => tr('setup.' + key, params);
  if (tab === 0) {
    const cloud = !r.model?.local;
    const checks = [
      ['eye', 'vision', s(cloud ? 'remote' : 'local', { name: r.model?.provider }), s(r.unknown ? 'unknown' : 'text'), 'choose'],
      ['pc', 'helper', s(r.signature ? 'signed' : 'integrity'), s(r.reason === 'impronta' ? 'mismatch' : 'absent'), 'install'],
      ['shield', 'brake', s(r.armed ? 'detected' : 'passive'), s('noBrake'), 'retry'],
    ];
    const ok = checks.map(([, k]) => on && r[k] === true);
    const missing = ok.filter(x => !x).length;
    const ready = on && !missing && r.ready === true && r.overlay === true;
    const head = !on ? s('off') : ready ? s('ready') : missing <= 1 ? s('one') : s('many', { n: missing });
    const interruttore = attr(h('button','switch'), { type: 'button', role: 'switch', 'aria-label': s('toggle'), 'aria-checked': on, 'data-a': 'on' });
    root.append(div('row status', box(ready ? 'yes' : on ? 'alert' : 'pc', ready ? 'ok' : on ? 'amber' : 'muted'),
      div('flex', titolo(head), span('subline', s(!on ? 'start' : ready ? 'foreground' : 'blocked'))), interruttore));
    const prima = h('section', 'stack frame', div('spread', titolo(s('checks')), tag(3 - missing + ' / 3', ready ? 'ok' : '')),
      div('', checks.map(([ic,k,yes,no,fix], j) => item(ic, s(k), !on ? s('unchecked') : ok[j] ? yes : no,
        !on ? null : ok[j] ? I('yes','ok') : btn('fix' + j,s(fix),null,'smol pick'), !on ? 'muted' : ok[j] ? 'ok' : 'amber'))));
    if (on && r.overlay !== true) prima.append(div('note danger', s('noBar'), btn('retry',s('retry'),null,'smol')));
    if (ok[0]) prima.append(div('rule stack tight', b(s('who')),
      tabs('model',[s('pc',{ name: cloud ? 'Ollama' : r.model.provider }),s('cloud')], Number(cloud), s('processing')),
      h('small','',s(cloud ? 'cloudBody' : 'pcBody'))));
    root.append(div('twocol', prima, h('section','stack frame',titolo(s('allow')), h('p','',s('description')),
      div('note',b(s('ask')),h('br'),s('first')),
      h('details','',h('summary','',s('full')),h('p','small',s('fullBody'))),
      ready ? btn('startChat',s('chat'),'right','primary') : !on ? btn('on',s('enable'),'shield','primary') : null)));
  } else {
    const i = r.incident;
    if (i) root.append(div('note tint row', I('alert'), div('flex', !i.restored ? tr('grant.failed') : i.rejected ? tr('grant.reviewed')
      : i.name ? tr('grant.external', { name: i.name }) : tr('grant.changed')),
    !i.rejected && i.restored && btn('declineChange',tr('grant.refuse'),null,'smol')));
    const gruppo = app => {
      const righe = grants.map((v, j) => {
        if ((v.kind === 'app') !== app) return null;
        const name = app ? nomeApp(v.scope) : v.scope;
        return item(app ? icona(name) : v.kind === 'folder' ? 'folder' : 'world', name, descrizione(v, adesso),
          v.revokedAt || v.expired ? tag(tr(v.revokedAt ? 'grant.revoked' : 'grant.expired'),'muted')
            : btn('revoke' + j,tr('grant.revoke'),null,'smol',{ 'aria-label': tr('grant.revoke') + ' ' + name }));
      }).filter(Boolean);
      return div('frame', titolo(tr(app ? 'grant.apps' : 'grant.sites')), righe.length ? righe : h('p','small',tr('grant.none')));
    };
    root.append(div('twocol', gruppo(true), gruppo(false)), h('p','small',tr('grant.explain')));
  }
  root.addEventListener('click', e => {
    const a = e.target.closest?.('[data-a]')?.getAttribute('data-a');
    const v = a?.startsWith('revoke') ? grants[Number(a.slice(6))] : null;
    if (a) alAzione?.(a, v, v?.kind === 'app' ? nomeApp(v.scope) : v?.scope);
  });
  return root;
}

export function consensoIniziale(d, { document: doc, alAzione, scope = 'once', alCambio }) {
  const { h, div, b, titolo, attr, btn, tag, item, span } = elementi(doc);
  const c = (key, params) => tr('consent.' + key, params);
  const apps = d.app.map(nomeApp), app = breve(apps[0]);
  const local = d.model?.local === true;
  const luoghi = [...apps, ...d.domini].join(' · ');
  const righe = div('', item(icona(app), luoghi || tr('setup.title'), d.finestra ? c('existing',{ name: d.finestra }) : c('window')),
    item(local ? 'pc' : 'world', d.model ? c(local ? 'local' : 'cloud',{ name: d.model.provider }) : tr('setup.vision'),
      d.model ? c(local ? 'localBody' : 'cloudBody') : tr('setup.unknown')));
  const frame = div('frame stack',div('spread wrap',titolo(d.blocked ? c('blocked') : apps.length === 1 ? c('question',{ app }) : c('generic')),
    tag(tr('setup.ask'),'amber','shield')), righe);
  if (d.programmi) frame.append(h('pre','note', d.programmi));
  if (d.accessi?.length) frame.append(div('note',d.accessi.join(' · ')));
  if (d.tetto) {
    const { importo, valuta } = d.tetto;
    const cifra = new Intl.NumberFormat(lang(),{ style: 'currency', currency: valuta }).format(importo).replace(/\u00a0/gu, ' ');
    frame.append(div('note stack tight', div('spread', b(c('limit')), h('b','num',cifra)), h('small','',c('limitBody'))));
  }
  const select = attr(h('select'), { id: 'scope' });
  for (const value of d.remember ? ['once','remember'] : ['once']) select.append(attr(h('option','',c(value)),{ value }));
  select.value = d.remember && scope === 'remember' ? scope : 'once';
  select.addEventListener('change', () => alCambio?.(select.value));
  frame.append(div('stack tight',attr(h('label','small', app && d.domini.length === 1 ? c('scope',{ app }) : c('duration')), { for: 'scope' }), select),
    h('p','small',c('busy')), div('actions', btn('go0',c('permissions'),'sliders','ghost'), btn('cancel',c('cancel')),
      d.blocked ? btn('go0',c('complete'),'shield','primary') : btn('launch',c('launch'),'play','primary')));
  let inviata = false;
  frame.addEventListener('click', async e => {
    const a = e.target.closest?.('[data-a]')?.getAttribute('data-a');
    if (!a || inviata) return;
    if (a === 'go0') { alAzione?.('go0'); return; }
    if (a !== 'cancel' && (a !== 'launch' || d.blocked || !['once','remember'].includes(select.value)
      || (select.value === 'remember' && !d.remember))) return;
    inviata = true;
    for (const n of frame.querySelectorAll('button,select')) n.disabled = true;
    try { await alAzione(a === 'cancel' ? 'cancel' : select.value); }
    catch {
      frame.append(attr(h('p','small', c('stale')), { role: 'alert' }));
      frame.querySelector('[data-a="cancel"]').disabled = false;
      inviata = false;
    }
  });
  return div('content width stack', div('bubble',d.testo),div('bot',span('logo mini','T'),
    div('stack flex', h('p','',d.intro || c('intro')), frame)));
}

// La lista e la navigazione vengono dalla finestra aperta. I dati dei bozzetti
// non fanno parte del pacchetto del prodotto.
export function cornicePc({ document: doc, contenuto, chat, sessioni = [], device, sistema, titoloChat, naviga }) {
  const { div, span, b, attr, I, tag, box, h } = elementi(doc);
  const s = k => tr('setup.' + k);
  function link(nome, testo, azione, attiva) {
    const destinazione = typeof azione === 'object' ? azione.id : { chat: 1, tools: 0, history: 9, phone: 10 }[azione];
    const n = attr(h('button','navLink', I(nome),testo), { type: 'button', 'data-a': 'go' + destinazione });
    if (attiva) n.setAttribute('aria-current','page');
    n.addEventListener('click', () => naviga?.(azione));
    return n;
  }
  const sidebar = h('aside','sidebar', div('row brand',span('logo','T'),b('TALOS')),
    link('chat','Chat','chat',chat), link('sliders',s('tools'),'tools',!chat),
    link('clock',s('history'),'history'), link('phone',s('phone'),'phone'), div('eyebrow',s('sessions')),
    sessioni.map(v => link(v.icon || 'chat',v.title,v)), div('row user',box('pc'),div('',device,span('subline',sistema))));
  const header = div('row crumb',span('path muted', (chat ? 'Chat' : s('settings')) + ' \u00a0 / \u00a0'),
    b(chat ? titoloChat : s('heading')),span('push'),chat ? tag(device,'','pc') : tag(tr('settings.preview'),'amber'));
  return div('app',sidebar,h('section','pane',header,div('scroll',contenuto)));
}
