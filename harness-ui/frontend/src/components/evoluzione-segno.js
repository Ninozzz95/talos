import { t } from './lingua.js'

// Tracciati fissi dei bozzetti del 14/12. Il manifesto può scegliere solo un nome.
const tracciati = Object.freeze({
  alert: 'M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0ZM12 9.5v4.5M12 17.2v.1',
  pausa: 'M8.5 5v14M15.5 5v14',
  chat: 'M4 5h16v11H9l-5 4z',
  check: 'm5 12 5 5 9-10',
  paperclip: 'm16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551',
  refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
  'chevron-right': 'm9 6 6 6-6 6',
  file: 'M14 3v5h5M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z',
  'book-marked': 'M10 2v8l3-3 3 3V2M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20',
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  wrench: 'M15 4a5 5 0 0 0 5 6l-9 9a2 2 0 0 1-3-3l9-9a5 5 0 0 0-2-3z',
  cpu: 'M7 7h10v10H7zM10 2v3M14 2v3M10 19v3M14 19v3M2 10h3M2 14h3M19 10h3M19 14h3',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  steth: 'M6 3v6a5 5 0 0 0 10 0V3M11 14v3a4 4 0 0 0 8 0v-2',
  blocks: 'M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
  rocket: 'M5 19c1-3 3-5 5-6l5-5c2-2 4-3 6-3 0 2-1 4-3 6l-5 5c-1 2-3 4-6 5zM9 15l-3-3',
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9h5a2 2 0 0 1 0 4h-4a2 2 0 0 0 0 4h5M12 6v2M12 16v2',
  train: 'M6 3h12v13H6zM6 11h12M9 20l-2 2M15 20l2 2M9 14h.01M15 14h.01',
  calc: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01',
  book: 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM4 5v16',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  x: 'M6 6l12 12M18 6L6 18',
  back: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  down: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  up: 'M12 20V9M7 14l5-5 5 5M5 4h14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  left: 'M15 5l-7 7 7 7',
  find: 'M15 15l6 6',
  pc: 'M12 17v3M8 20h8',
  box: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L7 9.5 5 9l-1 3 2 1v2l-2 1 1 3 2-.5 1.5 1.5-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3-2-1z',
})
function svg(tag, attributi) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k,v] of Object.entries(attributi)) n.setAttribute(k, v)
  return n
}

// Forme SVG immutabili del bozzetto Impostazioni approvato il 15/12.
const simboliImpostazioni = Object.freeze({
  "image": [["rect",{"x":"3","y":"4","width":"18","height":"16","rx":"2"}],["circle",{"cx":"8.5","cy":"9","r":"1.5"}],["path",{"d":"m5 18 5-5 3 3 2-2 4 4"}]],
  "pref-chat": [["path",{"d":"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"}],["path",{"d":"M7 11h10"}],["path",{"d":"M7 15h6"}],["path",{"d":"M7 7h8"}]],
  "settings": [["circle",{"cx":"12","cy":"12","r":"3"}],["path",{"d":"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"}]],
  "shield": [["path",{"d":"M12 3 4.5 6v5.5c0 4.6 3 7.8 7.5 9.5 4.5-1.7 7.5-4.9 7.5-9.5V6L12 3Z"}],["path",{"d":"m9 12 2 2 4-5"}]],
  "phone": [["rect",{"x":"6.5","y":"2.5","width":"11","height":"19","rx":"2.5"}],["path",{"d":"M11 18h2"}]],
  "pref-cpu": [["path",{"d":"M12 20v2"}],["path",{"d":"M12 2v2"}],["path",{"d":"M17 20v2"}],["path",{"d":"M17 2v2"}],["path",{"d":"M2 12h2"}],["path",{"d":"M2 17h2"}],["path",{"d":"M2 7h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"M20 17h2"}],["path",{"d":"M20 7h2"}],["path",{"d":"M7 20v2"}],["path",{"d":"M7 2v2"}],["rect",{"x":"4","y":"4","width":"16","height":"16","rx":"2"}],["rect",{"x":"8","y":"8","width":"8","height":"8","rx":"1"}]],
  "gauge": [["path",{"d":"m12 14 4-4"}],["path",{"d":"M3.34 19a10 10 0 1 1 17.32 0"}]],
  "folder": [["path",{"d":"M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"}]],
  "stethoscope": [["path",{"d":"M11 2v2"}],["path",{"d":"M5 2v2"}],["path",{"d":"M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"}],["path",{"d":"M8 15a6 6 0 0 0 12 0v-3"}],["circle",{"cx":"20","cy":"10","r":"2"}]],
  "download": [["path",{"d":"M12 4v10"}],["path",{"d":"M8 11l4 4 4-4"}],["path",{"d":"M5 19h14"}]],
  "search": [["circle",{"cx":"11","cy":"11","r":"7"}],["path",{"d":"m20 20-4-4"}]],
  "circle-check": [["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],
})

export function spriteCreazioni() {
  const radice = svg('svg', { width: '0', height: '0', 'aria-hidden': 'true', class: 'evo-sprite' })
  for (const [nome, d] of Object.entries(tracciati)) {
    const simbolo = svg('symbol', { id: 'evo-' + nome, viewBox: '0 0 24 24' })
    if (nome === 'find') simbolo.append(svg('circle', { cx: 10, cy: 10, r: 6.5 }))
    if (nome === 'pc') simbolo.append(svg('rect', { x: 3, y: 4, width: 18, height: 13, rx: 2 }))
    simbolo.append(svg('path', { d }))
    radice.append(simbolo)
  }
  for (const [nome, parti] of Object.entries(simboliImpostazioni)) {
    const simbolo = svg('symbol', { id:'evo-'+nome, viewBox:'0 0 24 24' })
    for (const [tag, attributi] of parti) simbolo.append(svg(tag, attributi))
    radice.append(simbolo)
  }
  return radice
}

export function iconaCreazione(nome) {
  const icona = svg('svg', { class: 'evo-icona', 'aria-hidden': 'true', viewBox: '0 0 24 24' })
  // segno e arrow-up vengono dallo sprite del prodotto: Invia ha lo stesso disegno del tasto Invia della chat (ICONE-08)
  const href = nome === 'segno' || nome === 'arrow-up' ? '#i-' + nome : '#evo-' + (Object.hasOwn(tracciati, nome) || Object.hasOwn(simboliImpostazioni, nome) ? nome : 'grid')
  icona.append(svg('use', { href }))
  return icona
}

export function segnoCreazione(conTesto = false) {
  const segno = document.createElement('span')
  segno.className = 'evo-segno'
  segno.title = t('evoluzione.mark.hint')
  segno.setAttribute('role', 'img')
  segno.setAttribute('aria-label', t('evoluzione.creation'))
  segno.append(iconaCreazione('segno'))
  if (conTesto) segno.append(t('evoluzione.mark.label'))
  return segno
}

export function pillStato(c) {
  const n = document.createElement('span')
  const acceso = c.statoVisibile === 'ACCESA'
  const ritorno = acceso && c.ritornoAutomatico
  const prova = acceso && c.apertureRiuscite < c.sogliaBuona && c.ultimaBuona !== c.versione
  const stato = ritorno ? 'returned' : prova ? 'trial' : ({
    ACCESA: 'on', SPENTA: 'off', ARCHIVIATA: 'archived', DA_ATTIVARE: 'pending', GUASTA: 'broken',
  })[c.statoVisibile] ?? 'broken'
  n.className = 'evo-pill ' + ({ on: 'ok', trial: 'ok', returned: 'warn', broken: 'warn', pending: 'att' }[stato] ?? '')
  n.textContent = t('evoluzione.state.' + stato, { versione: c.versione, n: c.apertureRiuscite, totale: c.sogliaBuona })
  return n
}
