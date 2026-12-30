/**
 * TALOS Desktop — runtime dello sfondo Canvas.
 *
 * Contratto: non possiede il layout della Chat. Monta un solo canvas decorativo
 * dentro #schermoChat e una piccola anteprima nella pagina Aspetto. Le classi,
 * i dataset e i token già prodotti da legacy/app.js restano la fonte di verità.
 * ⛔ 11/09 sera: la scena si muove ANCHE con i messaggi (decisione dell'owner, vedi `stageShouldAnimate`).
 */
import { t as traduci } from '../components/lingua.js';

/* 0.2.10 (weight of `app.js`): the scenes are the piece `/desktop-scenes.js` (`scene-a-richiesta.js`), handed over by `main.js`
   before `initTalosDesktopBackground`; with no scenes the background is not mounted at all. */
let SCENES = new Map();
export function registraScene(scene) { SCENES = new Map((scene || []).map((scena) => [scena.id, scena])); return SCENES.size; }
const DEFAULT_SCENE = 'calm';
const TARGET_FPS = 30;
const IDLE_FPS = 10;
const IDLE_AFTER_MS = 1500;
const MAX_STEP_MS = 50;
const MAX_PIXELS = 2_600_000;
const MAX_DPR = 1.5;
const SLOW_FRAME_MS = 18;
const SLOW_FRAME_LIMIT = 12;
const SEED = 730913;

const stages = new Set();
let raf = 0;
let lastInteraction = null;
let wasIdle = false;
let mutationObserver = null;
let rootObserver = null;
let mediaQuery = null;
let destroyed = false;
let colorProbe = null;
let metrics = { frames: 0, p95: 0, errors: [], costs: [] };

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const cssNumber = (style, name, fallback, multiplier = 1) => {
  const raw = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(raw) ? raw * multiplier : fallback;
};

function reducedMotion() {
  return document.documentElement.classList.contains('reduce-motion')
    || document.body?.classList.contains('reduce-motion')
    || Boolean(mediaQuery?.matches);
}

/* ⛔ 28/10/2026 (sfondo acceso di serie, owner «Acceso su tutti»): la sonda veniva riscritta ~10 volte a ogni `prepare`, e un `prepare`
   scatta anche a ogni pausa dello scorrimento ⇒ 80 scritture di stile su uno SPAN mentre il testo scorre (STREAMING-FLUIDO-06). Il valore
   grezzo della variabile porta già i colori dentro (`#c08b3c`, `color-mix(…)`): lo stesso grezzo dà lo stesso colore, si risolve una volta. */
const coloriRisolti = new Map();
function resolveColor(raw, fallback = '#888888') {
  const chiave = `${raw || ''}\u0000${fallback}`;
  if (coloriRisolti.has(chiave)) return coloriRisolti.get(chiave);
  const risolto = risolviColoreConLaSonda(raw, fallback);
  if (coloriRisolti.size > 256) coloriRisolti.clear();
  coloriRisolti.set(chiave, risolto);
  return risolto;
}
function risolviColoreConLaSonda(raw, fallback) {
  if (!colorProbe) {
    colorProbe = document.createElement('span');
    colorProbe.setAttribute('aria-hidden', 'true');
    colorProbe.style.cssText = 'position:fixed;left:-10000px;top:-10000px;visibility:hidden;pointer-events:none;';
    document.body.append(colorProbe);
  }
  colorProbe.style.color = '';
  colorProbe.style.color = raw || fallback;
  return getComputedStyle(colorProbe).color || fallback;
}

function palette() {
  const rootStyle = getComputedStyle(document.documentElement);
  const bodyStyle = document.body ? getComputedStyle(document.body) : rootStyle;
  const read = (name, fallback) => {
    const value = rootStyle.getPropertyValue(name).trim() || bodyStyle.getPropertyValue(name).trim();
    return resolveColor(value, fallback);
  };
  return {
    accent: read('--talos-accent', '#c08b3c'),
    secondary: read('--talos-secondary', '#8e9095'),
    border_strong: read('--talos-border-strong', '#4a4b50'),
    surface_elevated: read('--talos-window-bg', '#34353a'),
    background: read('--talos-background', '#1e1f22'),
    focus: read('--talos-ring', '#d8a650'),
    info: read('--talos-info', '#7f9fc4'),
    success: read('--talos-success', '#77a884'),
    warning: read('--talos-warning', '#d8a650'),
    danger: read('--talos-danger', '#d87d72'),
  };
}

function currentConfig() {
  const root = document.documentElement;
  const host = document.body;
  const style = getComputedStyle(root);
  const theme = root.dataset.talosTheme || 'calm';
  const scene = SCENES.has(root.dataset.talosScene) ? root.dataset.talosScene : (SCENES.has(theme) ? theme : DEFAULT_SCENE);
  const mode = root.dataset.talosMotionMode || 'adaptive';
  const quality = root.dataset.talosMotionQuality || 'balanced';
  const off = mode === 'off' || host?.classList.contains('background-motion-off');
  const running = !off && host?.classList.contains('background-motion-active') && !host?.classList.contains('background-motion-paused');
  const params = {
    speed: clamp(cssNumber(style, '--talos-motion-speed', 1, 100), 10, 240),
    intensity: clamp(cssNumber(style, '--talos-motion-intensity', .2, 100), 0, 100),
    glow: clamp(cssNumber(style, '--talos-motion-glow', .1, 100), 0, 100),
    density: clamp(cssNumber(style, '--talos-motion-density', 1, 100), 25, 150),
    depth: clamp(cssNumber(style, '--talos-motion-depth', .92, 100), 0, 100),
    trails: clamp(cssNumber(style, '--talos-motion-trails', .5, 100), 0, 100),
    contrast: clamp(cssNumber(style, '--talos-motion-contrast', .8, 100), 0, 100),
    parallax: clamp(cssNumber(style, '--talos-motion-parallax', 0, 100), 0, 100),
  };
  return { scene, theme, mode, quality, off, running, parameters: params };
}

function tierFor(config, stage) {
  if (stage.forcedLow || config.mode === 'simple' || config.quality === 'low') return 'low';
  if (config.quality === 'high') return 'high';
  return 'balanced';
}

function makeInput(stage, config) {
  const p = palette();
  return {
    viewport: { width: stage.width, height: stage.height },
    palette: { dark: p, light: p },
    colorMode: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
    parameters: config.parameters,
    effectiveQuality: {
      tier: tierFor(config, stage),
      densityScale: tierFor(config, stage) === 'low' ? .8 : 1,
    },
  };
}

function chatHasMessages() {
  const column = document.querySelector('#schermoChat .talos-conversation__column');
  if (!column) return false;
  return Boolean(column.querySelector('.talos-turn, [data-c="Turn"], .message, [data-message-id]'));
}

/* ⛔ 28/10/2026: niente `getBoundingClientRect` a ogni fotogramma (RESIZE-COMPOSER: 81 letture di rettangoli e 32 di stile in 31 movimenti
   del trascinamento, col fondo acceso). La misura viene da `prepare`, che il ResizeObserver del contenitore richiama a ogni cambio di
   dimensione, compreso il passaggio a `display:none` (misura zero). */
/* Owner 11/11/2026 («Sì, pausa fuori fuoco»): con la finestra non in uso la scena si ferma come con la scheda nascosta. Decide
   `hasFocus()`, non l'evento: un `blur` verso un iframe della pagina lascia il fuoco al documento (Hermes `renderer-loop-pause.ts:53`). */
function stageVisible(stage, conFuoco = document.hasFocus()) {
  if (document.hidden || !conFuoco || !stage.canvas.isConnected) return false;
  return stage.width > 1 && stage.height > 1 && !stage.canvas.closest('[hidden]');
}

/* La configurazione si rilegge (stile calcolato della radice) solo quando un osservatore dice che qualcosa è cambiato, non a ogni fotogramma. */
let configInCache = null;
function configCorrente() {
  configInCache ??= currentConfig();
  return configInCache;
}
function dimenticaConfig() { configInCache = null; }

function scriviDato(elemento, chiave, valore) {
  if (elemento.dataset[chiave] !== valore) elemento.dataset[chiave] = valore;
}

function stageShouldAnimate(stage, config, conFuoco) {
  if (!stageVisible(stage, conFuoco) || config.off || reducedMotion() || stage.manualPaused || stage.budgetStatic) return false;
  if (stage.preview) return config.mode !== 'off' && config.mode !== 'static';
  /*
   * ⛔ 11/09/2026, sera — QUI C'ERA `if (chatHasMessages()) return false;`: il pacchetto fermava la
   *   scena appena la conversazione aveva un messaggio (README: «thread visibile: la scena
   *   principale diventa statica»). Misurato sul 4174 prima di toccare: `sceneStatus` = `static`
   *   con 4 messaggi, GPU accesa o spenta. L'owner, in plan mode, ha deciso l'opposto: «si muove
   *   sempre, anche dietro i messaggi» — ha riattivato l'accelerazione hardware nel suo Chrome, e il
   *   costo che giustificava la regola non c'è più. Il budget automatico (`SLOW_FRAME_LIMIT`, sotto)
   *   resta: se i frame diventano lenti la scena si ferma da sola, e quello è una protezione, non
   *   una scelta estetica. `chatHasMessages` resta definita per chi vorrà rimettere la regola come
   *   opzione: qui non decide più niente.
   */
  return config.running && config.mode !== 'static';
}

function recordCost(cost) {
  metrics.costs.push(cost);
  if (metrics.costs.length > 120) metrics.costs.shift();
  metrics.p95 = null;
}

function costoP95() {
  if (metrics.p95 !== null) return metrics.p95;
  const sorted = [...metrics.costs].sort((a, b) => a - b);
  metrics.p95 = sorted[Math.floor(sorted.length * .95)];
  return metrics.p95;
}

function draw(stage, dt, config) {
  if (config.off) {
    stage.context.clearRect(0, 0, stage.width, stage.height);
    scriviDato(stage.canvas, 'sceneStatus', 'off');
    return;
  }
  const start = performance.now();
  try {
    // Le scene limitano ogni passo a 50 ms. In lettura avanziamo di più passi ma disegniamo una sola volta.
    for (let remaining = dt; remaining > 0; remaining -= MAX_STEP_MS) {
      stage.definition.update({ state: stage.state, input: stage.input, stepMs: Math.min(MAX_STEP_MS, remaining) });
    }
    stage.context.setTransform(stage.dpr, 0, 0, stage.dpr, 0, 0);
    stage.definition.draw({ context: stage.context, state: stage.state, geometry: stage.geometry });
    velaLaScena(stage);
    stage.draws += 1;
    scriviDato(stage.canvas, 'scene', stage.scene);
    scriviDato(stage.canvas, 'sceneStatus', stage.budgetStatic ? 'budget-static' : reducedMotion() ? 'reduced' : stageShouldAnimate(stage, config) ? 'animating' : 'static');
  } catch (error) {
    const message = String(error?.message || error);
    if (!metrics.errors.includes(message)) metrics.errors.push(message);
    stage.budgetStatic = true;
    scriviDato(stage.canvas, 'sceneStatus', 'error');
    stage.context.clearRect(0, 0, stage.width, stage.height);
    return;
  }
  const cost = performance.now() - start;
  stage.lastCost = cost;
  if (dt > 0) {
    metrics.frames += 1;
    recordCost(cost);
    stage.slowCount = cost > SLOW_FRAME_MS ? stage.slowCount + 1 : Math.max(0, stage.slowCount - 1);
    if (stage.slowCount >= SLOW_FRAME_LIMIT) {
      if (!stage.forcedLow) {
        stage.forcedLow = true;
        stage.slowCount = 0;
        prepare(stage, true);
      } else {
        stage.budgetStatic = true;
        scriviDato(stage.canvas, 'sceneStatus', 'budget-static');
      }
    }
  }
}

/*
 * ⛔ Owner 28/10/2026 notte, bozzetto «Forge leggibile», variante B «Corridoio velato». Accesa così com'era, la scena Forge portava nei
 *   punti peggiori anche il testo PRINCIPALE a 2,92:1 (scuro) e 4,24:1 (chiaro) sotto la colonna della chat (W3C F83: il caso peggiore
 *   dove sta il testo). Attenuarla soltanto non bastava al grigio secondario (3,99:1 anche a ×0,2: i grigi delle linee sono troppo vicini
 *   al suo). Quindi due passi, dopo il disegno della scena:
 *   - la scena resta al 70%: si toglie il 30% di ogni pixel, come moltiplicare ogni opacità per 0,7;
 *   - nella colonna della chat se ne toglie l'85%, con 80 px di sfumatura per lato.
 *   Misurato sul bozzetto con la scena vera: testo principale ≥ 14,1:1, secondario ≥ 5,1:1; movimento 0,9% (scuro) e 1,7% (chiaro).
 *   Identico sul Mobile. La colonna si misura in `prepare` (ResizeObserver), mai a ogni fotogramma.
 */
const VELO_DELLE_SCENE = Object.freeze({ forge: Object.freeze({ opacita: 0.7, corridoio: 0.85, morbido: 80 }) });

function preparaCorridoio(stage, morbido) {
  const [x0, x1] = stage.colonna;
  const c0 = x0 - morbido, c1 = x1 + morbido, largo = c1 - c0;
  const sfumatura = stage.context.createLinearGradient(c0, 0, c1, 0);
  sfumatura.addColorStop(0, 'rgba(0,0,0,0)');
  sfumatura.addColorStop(morbido / largo, 'rgba(0,0,0,1)');
  sfumatura.addColorStop(1 - morbido / largo, 'rgba(0,0,0,1)');
  sfumatura.addColorStop(1, 'rgba(0,0,0,0)');
  return { c0, largo, sfumatura };
}

function velaLaScena(stage) {
  const velo = VELO_DELLE_SCENE[stage.scene];
  if (!velo) return;
  const c = stage.context;
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.globalAlpha = 1 - velo.opacita;
  c.fillRect(0, 0, stage.width, stage.height);
  if (stage.colonna) {
    const { c0, largo, sfumatura } = stage.corridoio ??= preparaCorridoio(stage, velo.morbido);
    c.globalAlpha = velo.corridoio;
    c.fillStyle = sfumatura;
    c.fillRect(c0, 0, largo, stage.height);
  }
  c.restore();
}

/** La colonna della chat in coordinate del canvas: dove sta il testo da proteggere. `null` per l'anteprima o senza colonna. */
function misuraColonna(stage, rettangolo) {
  if (stage.preview) return null;
  const colonna = stage.parent.querySelector('.talos-conversation__column');
  const r = colonna?.getBoundingClientRect();
  return r && r.width > 1 ? [r.left - rettangolo.left, r.right - rettangolo.left] : null;
}

function prepare(stage, reset = false) {
  if (!stage.canvas.isConnected) return;
  const rect = stage.parent.getBoundingClientRect();
  stage.width = Math.max(1, rect.width);
  stage.height = Math.max(1, rect.height);
  stage.colonna = misuraColonna(stage, rect);
  stage.corridoio = null;
  let dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / Math.max(1, stage.width * stage.height)));
  dpr = Math.max(.5, dpr);
  const pixelWidth = Math.max(1, Math.round(stage.width * dpr));
  const pixelHeight = Math.max(1, Math.round(stage.height * dpr));
  if (stage.canvas.width !== pixelWidth) stage.canvas.width = pixelWidth;
  if (stage.canvas.height !== pixelHeight) stage.canvas.height = pixelHeight;
  stage.dpr = dpr;
  const config = configCorrente();
  const definition = SCENES.get(config.scene) || SCENES.get(DEFAULT_SCENE);
  const changed = stage.definition !== definition || stage.scene !== definition.id;
  stage.definition = definition;
  stage.scene = definition.id;
  if (reset || changed || !stage.state) {
    stage.state = definition.createState(SEED);
    stage.slowCount = 0;
    stage.budgetStatic = false;
  }
  stage.input = makeInput(stage, config);
  stage.geometry = definition.prepare({ state: stage.state, input: stage.input }).geometry;
  stage.context.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw(stage, 0, config);
}

// Il prossimo fotogramma usa l'orologio di requestAnimationFrame anche per i gesti. Nessun timer aggiuntivo.
function markInteraction() { lastInteraction = null; }

function frame(now) {
  raf = 0;
  if (destroyed) return;
  if (document.hidden || !document.hasFocus()) { schedule(); return; }
  lastInteraction ??= now;
  const config = configCorrente();
  const idle = config.mode === 'adaptive' && now - lastInteraction >= IDLE_AFTER_MS;
  let active = false;
  for (const stage of stages) {
    const interval = 1000 / (idle && !stage.preview ? IDLE_FPS : TARGET_FPS);
    const elapsed = stage.lastFrame === null ? 1000 / TARGET_FPS : now - stage.lastFrame;
    if (stage.lastFrame !== null && elapsed < interval - 1) { active = true; continue; }
    if (!stageShouldAnimate(stage, config, true)) continue;
    active = true;
    stage.lastFrame = now;
    // Anche al primo gesto va contato il tempo passato a leggere. Il limite evita salti dopo uno stallo.
    const limit = (idle || wasIdle) && !stage.preview ? 1000 / IDLE_FPS + MAX_STEP_MS : MAX_STEP_MS;
    draw(stage, Math.min(limit, elapsed), config);
  }
  wasIdle = idle;
  if (active) raf = requestAnimationFrame(frame);
  else schedule();
}

/* Revisore 22/11/2026 (R1): col fuoco rimasto in un iframe della pagina, al ritorno `focus` arriva solo all'iframe. Ferma SOLO per il
   fuoco, la scena lo rilegge una volta al secondo; un solo timer, mai a scena accesa né ferma per altri motivi. */
let ricontrolloFuoco = 0;
function stopFrames() {
  if (raf) cancelAnimationFrame(raf);
  clearTimeout(ricontrolloFuoco);
  raf = ricontrolloFuoco = 0;
  wasIdle = false;
  for (const stage of stages) stage.lastFrame = null;
}
function schedule() {
  stopFrames();
  if (destroyed) return;
  const config = configCorrente();
  if ([...stages].some((stage) => stageShouldAnimate(stage, config))) raf = requestAnimationFrame(frame);
  else if ([...stages].some((stage) => stageShouldAnimate(stage, config, true))) ricontrolloFuoco = setTimeout(schedule, 1000);
}

function refreshAll({ reset = false } = {}) {
  dimenticaConfig();
  for (const stage of stages) prepare(stage, reset);
  schedule();
}

/* ⛔ B1 (bugfixer, 08/10/2026): gli osservatori chiedono UN aggiornamento per fotogramma, non uno per mutazione.
   Misurato aprendo una chat da 1000 giri (12.001 eventi rigiocati): la colonna della conversazione cambia figli a ogni
   evento, e ogni volta `prepare` leggeva `getBoundingClientRect` (impaginazione forzata) e ridisegnava la scena —
   2,7 s dei 5,7 s dell'apertura, chat ancora sotto il velo. Ora l'osservatore segna soltanto, e la misura col disegno
   si fanno una volta nel fotogramma dopo (layout thrashing: dev.to/aayla_secura «Layout thrashing», FastDom; letti
   l'08/10/2026). Il `reset` chiesto da una mutazione qualunque del fotogramma non si perde. `refresh()` dell'API resta
   immediato. */
let refreshInAttesa = 0;
let resetInAttesa = false;
function chiediRefresh({ reset = false } = {}) {
  dimenticaConfig();
  resetInAttesa = resetInAttesa || reset;
  if (refreshInAttesa || destroyed) return;
  refreshInAttesa = requestAnimationFrame(() => {
    refreshInAttesa = 0;
    const azzera = resetInAttesa;
    resetInAttesa = false;
    if (!destroyed) refreshAll({ reset: azzera });
  });
}

function mountStage(parent, { preview = false } = {}) {
  if (!parent || parent.querySelector(':scope > canvas.talos-motion-canvas')) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'talos-motion-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.tabIndex = -1;
  parent.prepend(canvas);
  const context = canvas.getContext('2d', { alpha: true, desynchronized: true });
  if (!context) { canvas.remove(); return null; }
  const stage = { parent, canvas, context, preview, state: null, definition: null, scene: '', width: 1, height: 1, dpr: 1, draws: 0, lastFrame: null, lastCost: 0, slowCount: 0, forcedLow: false, budgetStatic: false, manualPaused: false };
  stages.add(stage);
  const resize = new ResizeObserver(() => requestAnimationFrame(() => {
    if (!stages.has(stage)) return;
    prepare(stage, false);
    // Una superficie prima nascosta può tornare visibile a loop già fermo.
    schedule();
  }));
  resize.observe(parent);
  /* la colonna cambia larghezza anche senza che il contenitore cambi (Chat a tutta larghezza, pannelli): il corridoio la segue */
  const colonna = preview ? null : parent.querySelector('.talos-conversation__column');
  if (colonna) resize.observe(colonna);
  stage.dispose =() => { resize.disconnect(); stages.delete(stage); canvas.remove(); schedule(); };
  prepare(stage, true);
  return stage;
}

function installPreview() {
  const appearance = document.querySelector('#setting-panel-appearance [data-settings-group="design"]');
  if (!appearance || appearance.querySelector('[data-talos-motion-preview]')) return;
  const panel = document.createElement('section');
  panel.className = 'talos-motion-preview';
  panel.dataset.talosMotionPreview = 'true';
  panel.innerHTML = `<div class="talos-motion-preview__copy"><span class="talos-eyebrow">${traduci('varie.motionPreview.title')}</span><strong data-motion-preview-name></strong><small>${traduci('varie.motionPreview.note')}</small></div><div class="talos-motion-preview__stage" aria-hidden="true"></div><span class="talos-motion-preview__status" data-motion-preview-status></span>`;
  const themeRow = appearance.querySelector('[data-setting-row="sceneOverrideSelect"]') || appearance.querySelector('[data-setting-row="themePresetSelect"]');
  if (themeRow) themeRow.insertAdjacentElement('afterend', panel); else appearance.prepend(panel);
  const stage = mountStage(panel.querySelector('.talos-motion-preview__stage'), { preview: true });
  const updateLabel = () => {
    const config = currentConfig();
    panel.querySelector('[data-motion-preview-name]').textContent = config.scene[0].toUpperCase() + config.scene.slice(1);
    panel.querySelector('[data-motion-preview-status]').textContent = stage?.canvas.dataset.sceneStatus || traduci("varie.motionPreview.unavailable");
  };
  updateLabel();
  const interval = window.setInterval(updateLabel, 650);
  panel._talosDispose = () => window.clearInterval(interval);
}

function reviewFrame(id, width = 640, height = 360, atSeconds = 0, overrides = {}) {
  const definition = SCENES.get(id);
  if (!definition) throw new Error(`Unknown scene: ${id}`);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  const config = currentConfig();
  const stage = { width, height, forcedLow: true };
  const input = makeInput(stage, { ...config, scene: id, parameters: { ...config.parameters, ...overrides } });
  const state = definition.createState(SEED);
  const geometry = definition.prepare({ state, input }).geometry;
  for (let i = 0; i < Math.round(atSeconds * 20); i += 1) definition.update({ state, input, stepMs: 50 });
  definition.draw({ context, state, geometry });
  const pixels = context.getImageData(0, 0, width, height).data;
  let nonzero = 0; let hash = 2166136261;
  for (let p = 0; p < pixels.length; p += 4) {
    if (pixels[p + 3]) nonzero += 1;
    hash = Math.imul(hash ^ pixels[p], 16777619);
    hash = Math.imul(hash ^ pixels[p + 1], 16777619);
    hash = Math.imul(hash ^ pixels[p + 2], 16777619);
    hash = Math.imul(hash ^ pixels[p + 3], 16777619);
  }
  return { id, nonzero, hash: hash >>> 0 };
}

export function initTalosDesktopBackground() {
  if (window.__talosDesktopMotion?.initialized) return window.__talosDesktopMotion;
  if (!SCENES.size) return null;
  const chat = document.getElementById('schermoChat');
  if (!chat) return null;
  chat.dataset.talosCanvasMotion = 'true';
  document.documentElement.classList.add('talos-final-ui');
  const mainStage = mountStage(chat, { preview: false });
  /* ⛔ 12/09, owner: la riga «Scena del tema» delle Impostazioni (installPreview) NON si monta più.
     Da BC-33 lo studio «Temi e atmosfere» mostra la stessa scena DAL VIVO, con i cursori accanto: due
     anteprime dello stesso sfondo in due posti erano una doppia risposta, e questa restava vuota con
     lo sfondo spento. La funzione resta (il laboratorio e i test la conoscono), ma nessuno la chiama. */

  const watchTarget = document.documentElement;
  rootObserver = new MutationObserver((records) => {
    const relevant = records.some((record) => record.type === 'attributes' || record.type === 'childList');
    if (!relevant) return;
    chiediRefresh({ reset: records.some((record) => record.attributeName?.startsWith('data-talos') || record.attributeName === 'data-theme') });
  });
  rootObserver.observe(watchTarget, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-talos-theme', 'data-talos-scene', 'data-talos-motion-mode', 'data-talos-motion-quality', 'style'] });
  if (document.body) rootObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const conversation = chat.querySelector('.talos-conversation__column');
  if (conversation) {
    mutationObserver = new MutationObserver(() => chiediRefresh({ reset: false }));
    mutationObserver.observe(conversation, { childList: true, subtree: false });
  }
  mediaQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const mediaHandler = () => chiediRefresh({ reset: false });
  const listeners = new AbortController();
  const { signal } = listeners;
  const resume = () => { markInteraction(); dimenticaConfig(); schedule(); };
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'input', 'wheel']) {
    document.addEventListener(type, markInteraction, { capture: true, passive: true, signal });
  }
  mediaQuery.addEventListener?.('change', mediaHandler, { signal });
  document.addEventListener('visibilitychange', resume, { signal });
  window.addEventListener('pageshow', resume, { signal });
  window.addEventListener('pagehide', stopFrames, { signal });
  window.addEventListener('blur', schedule, { signal });
  window.addEventListener('focus', resume, { signal });

  const api = Object.freeze({
    initialized: true,
    ids: [...SCENES.keys()],
    refresh: () => refreshAll({ reset: true }),
    reviewFrame,
    status: () => ({
      scene: currentConfig().scene,
      running: Boolean(raf),
      reduced: reducedMotion(),
      chatHasMessages: chatHasMessages(),
      stages: [...stages].map((stage) => ({ preview: stage.preview, scene: stage.scene, status: stage.canvas.dataset.sceneStatus, draws: stage.draws, cost: Math.round(stage.lastCost * 100) / 100, tier: tierFor(currentConfig(), stage) })),
      frames: metrics.frames,
      p95: Math.round(costoP95() * 100) / 100,
      errors: [...metrics.errors],
    }),
    destroy: () => {
      destroyed = true;
      listeners.abort();
      stopFrames();
      if (refreshInAttesa) cancelAnimationFrame(refreshInAttesa);
      refreshInAttesa = 0;
      rootObserver?.disconnect(); mutationObserver?.disconnect();
      for (const stage of [...stages]) stage.dispose?.();
      document.querySelector('[data-talos-motion-preview]')?._talosDispose?.();
      document.querySelector('[data-talos-motion-preview]')?.remove();
      chat.removeAttribute('data-talos-canvas-motion');
    },
  });
  window.__talosDesktopMotion = api;
  schedule();
  return api;
}
