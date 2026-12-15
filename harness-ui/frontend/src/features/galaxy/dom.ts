/*
 * Galaxy V2, i mattoni del DOM della schermata (lotto 6): `el` come nel bozzetto (:3010), le icone del bozzetto (:3016-3033) e il segno di uno
 * stato in SVG per coda, pannello ed elenco (bozzetto `segnoSVG` :2777, la stessa forma non di colore della mappa, WCAG 1.4.1).
 * ⛔ Mai innerHTML con dati: nomi, motivi e cartelle arrivano dall'elenco e vanno SOLO come testo (`textContent`). Le sole stringhe HTML qui
 * sono le icone fisse scritte sotto.
 */
import { STATI, type StatoGalaxy } from './stati.ts';

type Figlio = Node | string | number | null | undefined | false;
type Prop = string | number | boolean | null | undefined | ((e: Event) => void);
export function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props?: Readonly<Record<string, Prop>> | null, ...figli: (Figlio | Figlio[])[]): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    /* L10-C: la pagina vieta gli stili in linea (CSP `style-src` senza 'unsafe-inline'): l'attributo `style` verrebbe rifiutato, il CSSOM passa */
    else if (k === 'style') for (const d of String(v).split(/;(?![^(]*\))/u)) { const i = d.indexOf(':'); if (i > 0) e.style.setProperty(d.slice(0, i).trim(), d.slice(i + 1).trim()); }
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const f of figli.flat()) if (f != null && f !== false) e.append(typeof f === 'object' ? f : doc.createTextNode(String(f)));
  return e;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Le icone del bozzetto, come forme: niente stringhe HTML, solo elementi SVG costruiti. */
const ICONE: Readonly<Record<string, readonly (readonly [string, Readonly<Record<string, string>>])[]>> = Object.freeze({
  x: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
  cerca: [['circle', { cx: '11', cy: '11', r: '6.5' }], ['path', { d: 'M16 16l4.5 4.5' }]],
  galaxy: [['circle', { cx: '12', cy: '12', r: '3.2', fill: 'currentColor' }], ['ellipse', { cx: '12', cy: '12', rx: '9', ry: '5', transform: 'rotate(-25 12 12)' }], ['circle', { cx: '19.2', cy: '8.4', r: '1.4', fill: 'currentColor' }]],
  elenco: [['path', { d: 'M9 7h11M9 12h11M9 17h11' }], ['circle', { cx: '4.5', cy: '7', r: '1', fill: 'currentColor' }], ['circle', { cx: '4.5', cy: '12', r: '1', fill: 'currentColor' }], ['circle', { cx: '4.5', cy: '17', r: '1', fill: 'currentColor' }]],
  pausa: [['rect', { x: '6.5', y: '5', width: '4', height: '14', rx: '1.2', fill: 'currentColor', stroke: 'none' }], ['rect', { x: '13.5', y: '5', width: '4', height: '14', rx: '1.2', fill: 'currentColor', stroke: 'none' }]],
  play: [['path', { d: 'M8 5.5v13l10.5-6.5z', fill: 'currentColor', stroke: 'none' }]],
  info: [['circle', { cx: '12', cy: '12', r: '8.5' }], ['path', { d: 'M12 11v5.5' }], ['circle', { cx: '12', cy: '7.8', r: '.6', fill: 'currentColor' }]],
  tastiera: [['rect', { x: '3', y: '6.5', width: '18', height: '11', rx: '2' }], ['path', { d: 'M7 10h1M11 10h1M15 10h1M7 13.5h10' }]],
  tutto: [['path', { d: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5' }]],
  destra: [['path', { d: 'M9.5 6l6 6-6 6' }]],
});
export function ico(doc: Document, nome: string): SVGSVGElement {
  const s = doc.createElementNS(SVG_NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.9'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
  for (const [tag, attr] of ICONE[nome] ?? []) { const p = doc.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attr)) p.setAttribute(k, v); s.append(p); }
  return s;
}

/** Il segno di uno stato in piccolo: la forma della mappa (disco, triangolo, spunta…) col colore della sua famiglia. */
export function segnoEl(doc: Document, st: StatoGalaxy, px = 14): SVGSVGElement {
  const s = doc.createElementNS(SVG_NS, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'gx-seg');
  s.style.width = `${px}px`; s.style.height = `${px}px`; s.style.color = `var(--gx-st-${STATI[st]?.fam ?? 'finita'})`;
  const forma = STATI[st]?.forma ?? 'spunta'; const add = (tag: string, a: Record<string, string>): void => { const p = doc.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(a)) p.setAttribute(k, v); s.append(p); };
  const pieno = { fill: 'currentColor' }; const linea = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  switch (forma) {
    case 'serve': add('circle', { cx: '8', cy: '8', r: '6.2', ...pieno }); add('circle', { cx: '8', cy: '8', r: '7.4', ...linea, 'stroke-width': '1' }); break;
    case 'triangolo': add('path', { d: 'M8 2.2L14 13.2H2z', ...pieno }); break;
    case 'disco': add('circle', { cx: '8', cy: '8', r: '5.4', ...pieno }); break;
    case 'lune': add('circle', { cx: '7', cy: '8.5', r: '4.4', ...pieno }); add('circle', { cx: '13', cy: '4', r: '1.6', ...pieno }); break;
    case 'anello': add('circle', { cx: '8', cy: '8', r: '5', ...linea, 'stroke-width': '2' }); break;
    case 'barre': add('rect', { x: '4', y: '3.5', width: '3', height: '9', rx: '1', ...pieno }); add('rect', { x: '9', y: '3.5', width: '3', height: '9', rx: '1', ...pieno }); break;
    case 'freccia': add('path', { d: 'M3 8h8.5M8.5 4.5L12 8l-3.5 3.5', ...linea, 'stroke-width': '2' }); break;
    case 'quadrato': add('rect', { x: '3.5', y: '3.5', width: '9', height: '9', rx: '1.5', ...pieno }); break;
    case 'tratteggio': add('circle', { cx: '8', cy: '8', r: '5', ...linea, 'stroke-dasharray': '2.4 2.2' }); break;
    case 'cometa': add('circle', { cx: '10.5', cy: '5.5', r: '2.6', ...pieno }); add('path', { d: 'M8.5 7.5L3 13', ...linea }); break;
    default: add('path', { d: 'M3.5 8.4l3 3 6-6.6', ...linea, 'stroke-width': '2' });
  }
  return s;
}
