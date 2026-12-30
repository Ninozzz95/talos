/*
 * The light shape shown at start-up (AVVIO FULMINE, 2026-12-20). The window is born as soon as Electron is ready and shows `forma-avvio.html`
 * from the package; the real page takes its place when the local server answers. Here: which colours it wears (the ones the real page had the
 * last time, kept in `forma-avvio.json`; the Windows theme at the first start) and the check that a document is really the app's.
 * The file holds colours only, and every value read back passes `coloriDellaBarra`: anything else falls back to the defaults.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { coloriDellaBarra } from './barra-finestra.mjs';

const FONDI = Object.freeze({ scuro: '#080b11', chiaro: '#f6f4f2' }); // Forge, the theme of a first start, as Chromium resolves it
const ACCENTI = Object.freeze({ scuro: '#c98b32', chiaro: '#705124' }); // Forge too, already written in `forma-avvio.html`
/* a theme that mixes its colours (Forge on the light side) is resolved by Chromium as `color(srgb 0.96 0.95 0.94)`: the same colour, in the form the check reads */
const SRGB = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)\)$/u;
const inRgb = valore => { const m = SRGB.exec(String(valore)); return m ? `rgb(${m.slice(1).map(v => Math.round(Math.min(1, Math.max(0, Number(v))) * 255)).join(', ')})` : valore; };
const colore = valore => coloriDellaBarra(inRgb(valore))?.color ?? null;

/** @returns {{ fondo:string, barra:string, frammento:string, stile:string }} what the window wears before the page; `stile` only for a theme the file does not know */
export function leggiForma(file, { sistemaScuro = true } = {}) {
  let salvata = null;
  try { salvata = JSON.parse(readFileSync(file, 'utf8')); } catch { /* first start, or an unreadable file: the defaults */ }
  const chiaro = salvata?.chiaro; const fondo = colore(salvata?.fondo);
  /* the page was following Windows, and Windows changed side while TALOS was closed: the saved colours are the old side's */
  const superata = salvata?.sistemaScuro === !chiaro && salvata?.sistemaScuro !== sistemaScuro;
  if (typeof chiaro !== 'boolean' || !fondo || superata) {
    const lato = sistemaScuro ? 'scuro' : 'chiaro';
    return { fondo: FONDI[lato], barra: FONDI[lato], frammento: lato + '-talos', stile: '' };
  }
  const lato = chiaro ? 'chiaro' : 'scuro'; const accento = colore(salvata.accento); const testo = colore(salvata.testo);
  const stile = accento && testo ? `main{--a:${accento}!important;--t:${testo}!important;--v:${chiaro ? 10 : 12}%!important}` : '';
  return { fondo, barra: colore(salvata.barra) ?? fondo, frammento: lato + (accento === ACCENTI[lato] ? '-talos' : ''), stile };
}

/** Fixed script, no data in: the colours the splash of the real page reads (`--talos-background`, `--talos-accent`, `--talos-text`), resolved by Chromium. */
export const COPIONE_COLORI = `(() => { const r = document.documentElement; const i = document.createElement('i'); i.hidden = true; r.append(i);
  const leggi = (nome, riserva) => { i.style.color = 'var(' + nome + ', ' + riserva + ')'; return getComputedStyle(i).color; };
  const chiaro = r.dataset.theme === 'light';
  const esito = { chiaro, fondo: leggi('--talos-background', chiaro ? '${FONDI.chiaro}' : '${FONDI.scuro}'), accento: leggi('--talos-accent', '${ACCENTI.scuro}'), testo: leggi('--talos-text', chiaro ? '#111827' : '#edf2f7'),
    barra: document.querySelector('meta[name="theme-color"]')?.content ?? null };
  i.remove(); return esito; })()`;

/** Keeps the colours for the next start; writes only when they changed. @returns {boolean} written */
export function salvaForma(file, letti, sistemaScuro) {
  const fondo = colore(letti?.fondo);
  if (!fondo || typeof letti.chiaro !== 'boolean') return false;
  const testo = JSON.stringify({ schema: 1, chiaro: letti.chiaro, fondo, accento: colore(letti.accento), testo: colore(letti.testo), barra: colore(letti.barra), sistemaScuro: sistemaScuro === true }) + '\n';
  try { if (readFileSync(file, 'utf8') === testo) return false; } catch { /* not there yet */ }
  writeFileSync(file + '.tmp', testo); renameSync(file + '.tmp', file);
  return true;
}

/** The document in the window is the app's own, served by the local server: only there the shell hands over states and tokens, never to the shape. */
export function documentoDellApp(contenuto, base) {
  if (!base) return false;
  try { return new URL(contenuto.getURL()).origin === base; } catch { return false; }
}

export const ATTESA_FORMA_MS = 150; // 80 starts measured on 20/12/2026: drawn within 91 ms of the open port, when it is drawn at all
/** The window shows itself at the first drawing of the shape and the real page waits for it: a page asked for earlier takes that drawing
 * away, and the window stays hidden until its own. Over the limit the window is shown with its background colour and the page goes. */
export function creaAttesaForma({ mostra, tettoMs = ATTESA_FORMA_MS, dopo = setTimeout, annulla = clearTimeout }) {
  let finita = false; let mostrata = false; let libera;
  const segnale = new Promise(fatto => { libera = fatto; });
  const rivela = () => { if (!mostrata) { mostrata = true; mostra(); } };
  const senzaForma = () => { finita = true; libera(); }; // nothing to wait for: not loaded, or closed
  return { senzaForma, disegnata() { rivela(); senzaForma(); },
    async attendi() {
      if (!finita) { const sveglia = dopo(senzaForma, tettoMs); await segnale; annulla(sveglia); }
      rivela();
    } };
}
