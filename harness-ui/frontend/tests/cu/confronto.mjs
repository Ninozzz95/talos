import { isDeepStrictEqual } from 'node:util';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { identita } from './manifest.mjs';

export const OPZIONI_PIXELMATCH = Object.freeze({
  threshold: 0.05, includeAA: true, diffMask: true,
});

export async function stabilizza(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise(resolve => window.__cuFrame(resolve));
    const bounds = () => JSON.stringify([...document.querySelectorAll('#stage,#stage *')].map(e => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom, e.scrollTop, e.scrollLeft];
    }));
    let previous = bounds();
    let stable = 0;
    for (let i = 0; i < 12; i++) {
      await frame();
      const current = bounds();
      stable = current === previous ? stable + 1 : 0;
      if (stable === 2) return;
      previous = current;
    }
    throw new Error('Geometria instabile per 12 fotogrammi');
  });
}

// La famiglia CSS dichiarata non identifica il font caricato sul PC.
// Chromium riporta i font dei nodi di testo immediatamente sotto ciascun nodo.
async function fontUsati(page, selector) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const parents = [];
    function visita(node, dentro = false) {
      dentro ||= node.nodeId === nodeId;
      const children = node.children ?? [];
      if (dentro && children.some(c => c.nodeType === 3 && c.nodeValue.trim())) parents.push(node.nodeId);
      for (const child of children) visita(child, dentro);
    }
    visita(root);
    const nomi = new Set();
    for (const id of parents) {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: id });
      for (const font of fonts) if (font.glyphCount) nomi.add(font.familyName + '/' + font.postScriptName);
    }
    if (!nomi.size) throw new Error('Nessun font risolto nello stage');
    return [...nomi].sort();
  } finally { await cdp.detach(); }
}

export function areaMisura(doc = document) {
  const pane = '#stage .pane .scroll';
  if (doc.querySelector(pane)) return { root: pane, content: pane };
  for (const content of ['#stage .screen .hud', '#stage .cu-bolla']) {
    if (doc.querySelector(content)) return { root: '#stage', content };
  }
  return { root: '#stage', content: '#stage' };
}

export async function misura(page, c) {
  // Il negozio è un raster nella prova del prodotto. I suoi testi non sono
  // testi della barra, ma bersaglio, alone e cursore restano sotto esame.
  const scope = await page.evaluate(areaMisura);
  const data = await page.evaluate(area => {
    const root = document.querySelector(area.root);
    const subject = document.querySelector(area.content);
    if (!root || !root.innerText.trim()) throw new Error('Scena vuota');
    const visibile = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const edges = r => [r.left, r.top, r.right, r.bottom];
    function clipped(el, r) {
      if (r.width <= 0 || r.height <= 0 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return true;
      for (let node = el.parentElement; node; node = node.parentElement) {
        const s = getComputedStyle(node), box = node.getBoundingClientRect();
        if (s.overflowX !== 'visible' && (r.left < box.left || r.right > box.right)) return true;
        if (s.overflowY !== 'visible' && (r.top < box.top || r.bottom > box.bottom)) return true;
      }
      if (getComputedStyle(el).pointerEvents !== 'none') {
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!el.contains(top)) return true;
      }
      return false;
    }
    const regions = [], columns = [], controls = [], overflow = [];
    const scroll = [scrollX, scrollY, root.scrollLeft, root.scrollTop];
    const counts = new Map();
    function region(id, el, critical) {
      const r = el.getBoundingClientRect();
      const i = (counts.get(id) ?? 0) + 1;
      counts.set(id, i);
      const name = i === 1 ? id : id + '-' + i;
      regions.push({ name, edges: edges(r), critical, clipped: clipped(el, r) });
    }
    const principali = {
      hud: '.hud,.cu-bolla', notice: '.notice,.guarda__avviso', target: '.target,.mark', tip: '.tip', cursor: '.pointer,.cursore',
      payment: '.pay,.talos-scheda', total: '.pay .total', cap: '.pay .pairs > :last-child,.purchase,.bot .note .num',
      privacy: '.windowData,.handoff,.phoneTop', status: '.status', receipt: '.outHead', budget: '.budgetBar',
      content: '.content', message: '.bubble', response: '.bot', panel: '.frame', columns: '.twocol',
      editor: '.compose', warning: '.note', phone: '.phone', step: '.what', recipients: '.sendList', files: '.fileList',
      transcript: '.transcript', item: '.item', preference: '.prefRow', shortcut: '.keyLine', heading: 'h2,h3',
    };
    const critical = new Set(['notice', 'target', 'tip', 'total', 'cap', 'privacy', 'budget', 'cursor']);
    const extra = ['notice', 'target', 'tip', 'cursor', 'privacy'];
    const alert = document.querySelector('#alert');
    const text = [subject.innerText];
    if (alert?.innerText && visibile(alert)) {
      region('alert', alert, false);
      text.push(alert.innerText);
    }
    for (const [id, sel] of Object.entries(principali)) {
      for (const el of root.querySelectorAll(sel)) {
        if (!visibile(el) || (!subject.contains(el) && !extra.includes(id))) continue;
        if (!subject.contains(el) && el.innerText) text.push(el.innerText);
        region(id, el, critical.has(id));
      }
    }
    for (const el of subject.querySelectorAll('*')) {
      if (!visibile(el)) continue;
      const style = getComputedStyle(el);
      if (style.display === 'grid') columns.push(style.gridTemplateColumns.split(' ').length);
      if (el.scrollLeft || el.scrollTop) scroll.push(el.scrollLeft, el.scrollTop);
      const tag = el.localName;
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && el instanceof HTMLElement) {
        overflow.push(el.id || el.dataset.a || el.className || tag);
      }
      if (!el.matches('button,input,textarea,select,summary,[role="button"],[role="meter"],[role="switch"],a[href]')) continue;
      const id = el.hasAttribute('data-ferma') ? 'stop' : el.dataset.a || el.id || tag;
      const important = /^(stop|remoteStop|approve|cancel|deny|send|delete|bin|launch|take|suspend|return|manual)$/.test(id);
      region('control-' + id, el, important);
      controls.push({
        id, tag, role: el.getAttribute('role'), label: el.getAttribute('aria-label'),
        text: el.innerText, disabled: el.matches(':disabled,[aria-disabled="true"]'),
        value: el.value ?? null, selected: el.selectedIndex ?? null, checked: el.checked ?? null, placeholder: el.getAttribute('placeholder'),
        aria: ['checked', 'pressed', 'current', 'expanded', 'selected', 'valuenow', 'valuetext']
          .map(k => el.getAttribute('aria-' + k)),
      });
    }
    const screen = root.querySelector('.screen.halo');
    const halo = screen && getComputedStyle(screen, '::after');
    return { text: text.join('\n'), regions, columns, controls, scroll, overflow,
      halo: Boolean(halo && halo.content !== 'none' && halo.boxShadow !== 'none' && halo.display !== 'none'),
      theme: document.documentElement.dataset.talosMode, language: document.documentElement.lang,
      platform: navigator.platform, viewport: [innerWidth, innerHeight, devicePixelRatio] };
  }, scope);
  if (!data.regions.length || data.theme !== c.theme ||
      !isDeepStrictEqual(data.viewport, [c.width, c.height, 1])) throw new Error('Misura fuori contratto');
  return { version: 1, fixture: identita(c), ...data, fonts: await fontUsati(page, scope.content),
    aria: await page.locator(scope.content).ariaSnapshot({ timeout: 5000 }) };
}

function vuota({ data }) {
  let first = -1;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const color = data.readUInt32BE(i);
    if (first < 0) first = color;
    else if (first !== color) return false;
  }
  return true;
}

function dimensioni(png, geometry) {
  const { width, height } = geometry.fixture;
  return png.width === width && png.height === height && isDeepStrictEqual(geometry.viewport, [width, height, 1]);
}

export function verificaCoppia(a, b) {
  if (!isDeepStrictEqual(a.snapshot, b.snapshot)) throw new Error('Stato del bozzetto diverso fra le catture');
  for (const key of ['raw', 'png']) {
    const image = PNG.sync.read(a[key]);
    if (!a[key].equals(b[key]) || !dimensioni(image, a.geometry) || vuota(image)) {
      throw new Error('Catture indipendenti discordanti o vuote · ' + key);
    }
  }
  if (!isDeepStrictEqual(a.geometry, b.geometry) || !isDeepStrictEqual(a.removed, b.removed)) {
    throw new Error('Catture indipendenti con misure o regia diverse');
  }
}

// Una sola maschera RGBA per tutte le regioni, anche sovrapposte.
// I bordi sono in CSS px, convertiti solo per il conteggio dei pixel.
function conta(diff, { name, edges }) {
  const [l, t, r, b] = edges;
  const left = Math.max(0, Math.floor(l)), top = Math.max(0, Math.floor(t));
  const right = Math.min(diff.width, Math.ceil(r)), bottom = Math.min(diff.height, Math.ceil(b));
  let changed = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) if (diff.data[4 * (y * diff.width + x) + 3]) changed++;
  }
  return { name, changed, pixels: Math.max(0, right - left) * Math.max(0, bottom - top) };
}

export function confronta(reference, actual, { english = false } = {}) {
  const errors = [];
  const a = PNG.sync.read(reference.png), b = PNG.sync.read(actual.png);
  const x = reference.geometry, y = actual.geometry;
  const { width, height } = a;
  const mask = new PNG({ width, height, fill: true });
  const global = { changed: null, pixels: width * height };
  const regions = [];
  if (vuota(a) || vuota(b)) errors.push('immagine vuota');
  if (!dimensioni(a, x) || !dimensioni(b, y) || width !== b.width || height !== b.height) errors.push('dimensioni');
  else if (!english) {
    global.changed = pixelmatch(a.data, b.data, mask.data, width, height, OPZIONI_PIXELMATCH);
    if (global.changed * 1000 > global.pixels) errors.push('pixel globali');
    for (const region of x.regions) {
      const count = conta(mask, region);
      regions.push(count);
      if (count.changed * 500 > count.pixels) errors.push('pixel ' + count.name);
    }
  }
  const exact = ['version', 'fixture', 'platform', 'viewport', 'theme', 'scroll', 'columns', 'halo'];
  if (!english) exact.push('language', 'fonts', 'aria', 'text', 'controls');
  else {
    if (y.overflow.length) errors.push('overflow inglese · ' + y.overflow.join(', '));
    if (!/^en\b/.test(y.language)) errors.push('lingua inglese');
    const order = g => g.controls.map(c => [c.id, c.role, c.disabled, c.checked, c.aria?.slice(0, 6),
      c.tag === 'select' ? c.selected : c.value]);
    if (!isDeepStrictEqual(order(x), order(y))) errors.push('ordine comandi');
  }
  for (const k of exact) if (!isDeepStrictEqual(x[k], y[k])) errors.push(k);
  if (!x.text.trim() || !y.text.trim() || !x.regions.length || !y.regions.length) errors.push('contenuto vuoto');
  if (x.regions.length !== y.regions.length) errors.push('numero regioni');
  for (const [i, expected] of x.regions.entries()) {
    const seen = y.regions[i];
    if (!seen || expected.name !== seen.name || expected.critical !== seen.critical) {
      errors.push('regione mancante o fuori ordine · ' + expected.name);
      continue;
    }
    if ((expected.critical && (seen.clipped || expected.clipped)) || seen.clipped !== expected.clipped) {
      errors.push('ritaglio · ' + seen.name);
    }
    if (expected.edges.some((v, j) => !Number.isFinite(seen.edges[j]) || Math.abs(v - seen.edges[j]) > 1)) {
      errors.push('geometria · ' + seen.name);
    }
  }
  return { ok: !errors.length, errors, global, regions, diff: PNG.sync.write(mask) };
}
