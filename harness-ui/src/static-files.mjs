import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { PDFJS_CMAPS, PDFJS_DECODIFICATORI_JS, PDFJS_FONT_STANDARD } from './pdfjs-risorse.mjs';

/* Owner 03/10/2026, «Alza il tetto a 8 MiB»: con la fase della lingua il dizionario it+en sta nel bundle e `app.js` è passato
   da 3.953.717 a 4.218.853 byte (corsia E), oltre i 4 MiB di prima. Anche Hermes compila tutte le sue lingue nel bundle
   (`apps/desktop/src/i18n/catalog.ts:1-24`). La regola del 14/08 resta: il tetto si alza, l'app non si azzoppa; la prova
   F5-BUILD-TETTO continua a chiedere al gestore vero gli asset grossi della build vera. */
export const MAX_STATIC_BYTES = 8_388_608;
/** ⭐ Riconciliazione con la copia mobile (24/8) — vedi harness-ui-due-copie-divergenti.md: stessi 10 file .woff2, stesso font/weight/subset; più l'undicesimo, Source Serif 4 600 della Galaxy V2 (06/12/2026), che il telefono non usa. */
const FONT_FILES = Object.freeze([
  'instrument-sans-latin-ext-400-normal.woff2',
  'instrument-sans-latin-400-normal.woff2',
  'instrument-sans-latin-ext-500-normal.woff2',
  'instrument-sans-latin-500-normal.woff2',
  'instrument-sans-latin-ext-600-normal.woff2',
  'instrument-sans-latin-600-normal.woff2',
  'jetbrains-mono-latin-ext-400-normal.woff2',
  'jetbrains-mono-latin-400-normal.woff2',
  'jetbrains-mono-latin-ext-500-normal.woff2',
  'jetbrains-mono-latin-500-normal.woff2',
  'source-serif-4-600-normal.woff2',
]);
const STATIC_ASSETS = Object.freeze({
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/styles.css': { file: 'styles.css', contentType: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'text/javascript; charset=utf-8' },
  /*
   * ⭐⭐⭐ 11/09 — la schermata d'avvio. È un file a parte, e non un pezzo di `app.js`, perché deve
   *   arrivare PRIMA del primo disegno: `app.js` è il bundle grosso, cioè proprio il tempo che il
   *   velo esiste per coprire.
   * ⛔ Senza questa riga il server risponde **404** e non lo dice a nessuno: il velo resta a schermo
   *   per sempre, e sotto c'è la app che nessuno può toccare. Trovato dal vivo, non da un test —
   *   la pagina non lanciava un solo errore.
   * ⛔ Questa mappa è cablata apposta: `file` non si costruisce MAI dal `pathname` della richiesta
   *   (vedi la nota qui sotto su DEC-053), e una voce in più è il solo modo di aggiungere un asset.
   */
  '/avvio.js': { file: 'avvio.js', contentType: 'text/javascript; charset=utf-8' },
  /* FE-066: la pagina della bolla del computer use, per la seconda finestra del guscio. Entra col cookie della principale, come ogni pagina: senza, le API rispondono 401 */
  '/bolla.html': { file: 'bolla.html', contentType: 'text/html; charset=utf-8' },
  '/bolla.js': { file: 'bolla.js', contentType: 'text/javascript; charset=utf-8' },
  '/bolla-stile.css': { file: 'bolla-stile.css', contentType: 'text/css; charset=utf-8' },
  /* FE-070: la pagina del segno del computer use (cursore, anello, bordo), una finestra trasparente per schermo aperta dal guscio */
  '/segno.html': { file: 'segno.html', contentType: 'text/html; charset=utf-8' },
  '/segno.js': { file: 'segno.js', contentType: 'text/javascript; charset=utf-8' },
  '/segno-stile.css': { file: 'segno-stile.css', contentType: 'text/css; charset=utf-8' },
  /*
   * ⭐⭐⭐ 26/8, DEC-053 — MAI PIÙ una copia locale sincronizzata a mano
   * (harness-ui-due-copie-divergenti.md era esattamente questo difetto).
   * publicDir ora È mobile/public/harness-ui/: `talos/brand/` è FRATELLO
   * di `harness-ui/`, non figlio — `../` risale alla radice condivisa
   * `mobile/public/` una volta sola, verso l'UNICO file reale che l'app
   * mobile stessa monta a runtime. `file` qui è un valore CABLATO nel
   * sorgente, mai costruito da `pathname` della richiesta: il `..` non
   * apre un varco di traversal, sceglie solo quale asset fisso servire.
   */
  '/talos/brand/logo-short.svg': { file: 'talos/brand/logo-short.svg', contentType: 'image/svg+xml' },
  '/talos/browser-annota.js': { file: 'talos/browser-annota.js', contentType: 'text/javascript; charset=utf-8' }, // 06/9: l'overlay iniettato dal proxy
  ...Object.fromEntries(FONT_FILES.map((name) => [
    `/fonts/${name}`,
    { file: `fonts/${name}`, contentType: 'font/woff2' },
  ])),
  /*
   * ⭐⭐⭐ 28/8 — Terminale REALE (LEDGER-TERMINALE-REALE.md): xterm.js
   * vendorizzato (mai una CDN, stesso principio dei font sopra). Trovato
   * dalla verifica dal vivo — senza queste tre righe la allowlist
   * rispondeva 404 su tutti e tre i file e la UI mostrava onestamente
   * "xterm.js non caricato" invece di fingersi connessa.
   */
  '/vendor/xterm/xterm.js': { file: 'vendor/xterm/xterm.js', contentType: 'text/javascript; charset=utf-8' },
  '/vendor/xterm/xterm.css': { file: 'vendor/xterm/xterm.css', contentType: 'text/css; charset=utf-8' },
  '/vendor/xterm/addon-fit.js': { file: 'vendor/xterm/addon-fit.js', contentType: 'text/javascript; charset=utf-8' },
  /** ⭐ 28/8 — renderer WebGL: la vista Terminale ha bisogno di questo per i colori ANSI, vedi il commento in montaTerminaleSeServe() (app.js) e vendor/xterm/README.md per il perché. */
  '/vendor/xterm/addon-webgl.js': { file: 'vendor/xterm/addon-webgl.js', contentType: 'text/javascript; charset=utf-8' },
  /**
   * ⭐⭐⭐ 02/9 — formattatore dei blocchi di codice: Prism 1.30.0
   * vendorizzato (core + 19 linguaggi in un file solo, vedi
   * `vendor/prism/README.md`), stesso principio di xterm qui sopra — mai
   * una CDN. ⛔ Questa riga NON è facoltativa: la allowlist è esplicita, e
   * senza risponderebbe 404 lasciando ogni blocco senza evidenziazione —
   * esattamente il difetto già pagato con xterm il 28/8, quattro righe più
   * su, dove è costato una verifica dal vivo per accorgersene.
   */
  '/vendor/prism/prism.js': { file: 'vendor/prism/prism.js', contentType: 'text/javascript; charset=utf-8' },
  /* refactor dei grafi (decisione owner 26, 25/09/2026): il worker di elkjs 0.12.0 (EPL-2.0 OR GPL-3.0-or-later) che dispone il
     diagramma del workflow fuori dal thread principale. Vendorizzato come xterm e Prism: licenza e impronta nel manifesto. */
  '/vendor/elk/elk-worker.min.js': { file: 'vendor/elk/elk-worker.min.js', contentType: 'text/javascript; charset=utf-8' },
  /* F5 File reader (26/09/2026): le tre rese Office del lettore, entry a parte della build, caricate solo quando si apre
     un documento — i fogli (SheetJS) da `app.js`; Word (docx-preview) e presentazioni (pptx-viewer-core) dalla PAGINA
     OSPITE, che li carica come script classici col suo nonce e ci costruisce dentro il documento (26/09 pomeriggio). */
  '/lettore-foglio.js': { file: 'lettore-foglio.js', contentType: 'text/javascript; charset=utf-8' },
  '/lettore-ospite-documento.js': { file: 'lettore-ospite-documento.js', contentType: 'text/javascript; charset=utf-8' },
  '/lettore-ospite-presentazione.js': { file: 'lettore-ospite-presentazione.js', contentType: 'text/javascript; charset=utf-8' },
  /* Evolution on request (0.2.10): the Evolution piece and its styles, fetched by `app.js` only when Evolution is on. */
  '/evoluzione-pezzo.js': { file: 'evoluzione-pezzo.js', contentType: 'text/javascript; charset=utf-8' },
  '/evoluzione-pezzo.css': { file: 'evoluzione-pezzo.css', contentType: 'text/css; charset=utf-8' },
  /* Weight of `app.js` (0.2.10): the canvas scenes of the desktop background and Theme Studio, and the Italian dictionary,
     fetched by address (`motion/scene-a-richiesta.js`, `components/lingua.js`). */
  '/desktop-scenes.js': { file: 'desktop-scenes.js', contentType: 'text/javascript; charset=utf-8' },
  '/lingua-it.js': { file: 'lingua-it.js', contentType: 'text/javascript; charset=utf-8' },
  /* ATLAS F3 (27/09/2026, owner: la card della Libreria come il mobile, «prima pagina con pdf.js»): pdfjs-dist 6.3.289
     (Apache-2.0), vendorizzato come elk; la libreria si carica per indirizzo solo quando una card PDF entra in vista, e il
     worker lo apre lei (`GlobalWorkerOptions.workerSrc`). Stessa origine: lo ammettono `script-src 'self'` e, in assenza di
     `worker-src`, la sua ricaduta su `script-src`. */
  '/vendor/pdfjs/pdf.min.mjs': { file: 'vendor/pdfjs/pdf.min.mjs', contentType: 'text/javascript; charset=utf-8' },
  '/vendor/pdfjs/pdf.worker.min.mjs': { file: 'vendor/pdfjs/pdf.worker.min.mjs', contentType: 'text/javascript; charset=utf-8' },
  /* ATLAS F3 (27/09/2026, owner: «aggiungi le risorse») — le risorse che il worker di pdf.js chiede (`cMapUrl`,
     `standardFontDataUrl`, `wasmUrl` con `useWasm:false`). Elenco ESPLICITO da `pdfjs-risorse.mjs`, lo stesso che il build
     copia: `file` resta un valore cablato, mai costruito dal percorso della richiesta. Il worker le chiede con `fetch`
     (CMap e font) e con `import()` (i decodificatori): stessa origine, ammessa da `connect-src 'self'` e `script-src 'self'`. */
  ...Object.fromEntries(PDFJS_CMAPS.map((nome) => [`/vendor/pdfjs/cmaps/${nome}`, { file: `vendor/pdfjs/cmaps/${nome}`, contentType: 'application/octet-stream' }])),
  ...Object.fromEntries(PDFJS_FONT_STANDARD.map((nome) => [`/vendor/pdfjs/standard_fonts/${nome}`, { file: `vendor/pdfjs/standard_fonts/${nome}`, contentType: nome.endsWith('.ttf') ? 'font/ttf' : 'application/octet-stream' }])),
  ...Object.fromEntries(PDFJS_DECODIFICATORI_JS.map((nome) => [`/vendor/pdfjs/wasm/${nome}`, { file: `vendor/pdfjs/wasm/${nome}`, contentType: 'text/javascript; charset=utf-8' }])),
});

export function createStaticHandler(publicDir, fsAdapter = { readFile }) {
  return async function staticHandler(pathname) {
    const asset = STATIC_ASSETS[pathname];
    if (!asset) return null;
    let body;
    try {
      body = await fsAdapter.readFile(join(publicDir, asset.file));
    } catch (error) {
      // ⭐ 26/8 — un asset MAPPATO ma fisicamente assente (percorso di
      // sviluppo diverso, TALOS_HARNESS_UI_PUBLIC_DIR di test senza la
      // radice condivisa accanto) è un 404 onesto, non un 500 generico:
      // la richiesta era legittima, manca solo il file.
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
    if (body.length > MAX_STATIC_BYTES) {
      const error = new Error('Asset statico oltre limite');
      error.code = 'PAYLOAD_LIMIT';
      throw error;
    }
    return { statusCode: 200, contentType: asset.contentType, body };
  };
}
