/*
 * FE-070: l'ingresso della pagina del segno, una per schermo. La finestra trasparente è del guscio (`segno-finestra.mjs`), che passa lo schermo nella query in pixel fisici.
 * Gli eventi arrivano sul canale della bolla; il ripiego (la posizione vera del mouse) lo manda il guscio con `postMessage` dentro questa pagina.
 */
import { CANALE_BOLLA, INDIRIZZO_BATTITO, INDIRIZZO_RIPIEGO, INDIRIZZO_X_FUORI, INDIRIZZO_X_SOPRA, MS_BATTITO, leggiMessaggio, motoRidottoDa } from './components/computer-use/bolla-messaggi.js'; // FE-072: il segno resta leggero
import { creaBattito, creaSegno, leggiSchermo, linguaDelSegno, segnoHud } from './components/computer-use/segno.js';
import { creaTela } from './components/computer-use/tela.js';

/* reperto 17 (13/11): «Riduci movimento» di TALOS, dallo stesso archivio della pagina principale (la chiave di `bolla.js`, CHIAVE_IMPOSTAZIONI; qui scritta di nuovo
   per non portare la bolla dentro il segno, FE-072) */
const CHIAVE_IMPOSTAZIONI = 'talos.harness.desktop.settings.v1';
const impostazioniSalvate = () => { try { return JSON.parse(window.localStorage.getItem(CHIAVE_IMPOSTAZIONI) ?? 'null'); } catch { return null; } };
const media = matchMedia('(prefers-reduced-motion: reduce)');
const ridottoOra = () => motoRidottoDa({ impostazioni: impostazioniSalvate(), mediaRidotto: media.matches });
/* Revisione 0.2.6 (M-1): la lingua della app (`uiLanguage` salvata, poi il browser, poi l'inglese), riletta a ogni bordo e scritta nel `lang` della pagina */
const linguaOra = () => {
  let salvate = null;
  try { salvate = window.localStorage.getItem(CHIAVE_IMPOSTAZIONI); } catch { salvate = null; }
  const l = linguaDelSegno({ salvate, lingueBrowser: globalThis.navigator?.languages ?? globalThis.navigator?.language ?? [] });
  if (document.documentElement) document.documentElement.lang = l;
  return l;
};
linguaOra();

const canale = new BroadcastChannel(CANALE_BOLLA); // riga 311: uno solo, per il segno e per la tela
const segno = creaSegno({
  document,
  canale,
  schermo: leggiSchermo(location.search),
  adesso: () => Date.now(),
  timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id) },
  anima: (el, fotogrammi, opzioni) => el.animate(fotogrammi, opzioni),
  ridotto: motoRidottoDa({ impostazioni: impostazioniSalvate(), mediaRidotto: matchMedia('(prefers-reduced-motion: reduce)').matches }),
  lingua: linguaOra,
  chiedi: () => window.open(INDIRIZZO_RIPIEGO), // FE-074: il guscio nega la finestra e risponde con la posizione vera del mouse
});
document.body.append(segno.nodo);
/* riga 311 (0.2.10): la tela sullo schermo, sulla stessa finestra e sullo stesso canale (`components/computer-use/tela.js`): il segno riceve per primo, poi la tela */
const tela = creaTela({ document, canale, schermo: leggiSchermo(location.search), leggi: leggiMessaggio,
  timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id) }, lingua: linguaOra, ridotto: ridottoOra(),
  /* giro 4 (owner 20/12): la X della pillola. Entrata e uscita con la porta senza ponte del battito; il clic col preload minimo (`talosTela.togli`, solo quello) */
  x: typeof globalThis.talosTela?.togli !== 'function' ? null : { sopra: () => window.open(INDIRIZZO_X_SOPRA), fuori: () => window.open(INDIRIZZO_X_FUORI), togli: () => globalThis.talosTela.togli() } });
document.body.append(tela.nodo);
const motoDelSegno = segno.moto; // gli stessi ascoltatori del segno (qui sotto): il segno si ferma come prima, poi la tela con lui
segno.moto = (r) => { motoDelSegno(r); tela.moto(r); };
const modo = impostazioniSalvate()?.appearance?.colorMode;
if (modo === 'light' || (modo !== 'dark' && matchMedia('(prefers-color-scheme: light)').matches)) {
  document.documentElement.setAttribute('data-talos-mode','light');
}
const approvato = document.createElement('div');
approvato.setAttribute('data-cu-approved','');
document.body.append(approvato);
let precedente, firma;
window.addEventListener('message', e => {
  if (e.source !== window || e.origin !== location.origin) return;
  if (e.data?.tipo !== 'cu-hud-segno') { segno.ripiego(e.data); return; }
  const stato = e.data.stato;
  const key = JSON.stringify(stato);
  if (key === firma) return;
  firma = key;
  segno.nodo.style.visibility = stato ? 'hidden' : '';
  approvato.replaceChildren();
  if (stato) {
    approvato.append(segnoHud({ document, schermo: leggiSchermo(location.search), stato,
      lingua: linguaOra(), ridotto: ridottoOra(), precedente }));
  }
  precedente = stato?.punto;
});
/* giro 4 della bolla (13/11): la pagina del segno resta aperta per tutto l'avvio; «Riduci movimento» cambiato con TALOS aperto arriva qui. `storage` parte nelle
   ALTRE pagine della stessa origine quando una scrive (MDN, «Window: storage event»; `null` = archivio svuotato); `change` quando cambia la preferenza di Windows. */
window.addEventListener('storage', (e) => { if (e.key === CHIAVE_IMPOSTAZIONI || e.key === null) segno.moto(ridottoOra()); });
media.addEventListener?.('change', () => segno.moto(ridottoOra()));
/* giro 5 della bolla (14/11): per ultimo, il battito al guscio, solo dopo il disegno. Se qualcosa qui sopra si rompe, non batte mai e il guscio rimette il cursore
   dell'aiutante; con lo schermo non valido il segno è nascosto e non batte. `window.open` senza ponte, come il ripiego: il guscio nega e lo conta. */
creaBattito({ nodo: segno.nodo, batti: () => window.open(INDIRIZZO_BATTITO), fotogramma: (f) => requestAnimationFrame(f),
  timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id), setInterval: (f, ms) => setInterval(f, ms), clearInterval: (id) => clearInterval(id) },
  ms: MS_BATTITO }); // giro 6: `setTimeout` per il primo battito nella finestra mai mostrata, dove i fotogrammi non arrivano
