/* FE-066: l'ingresso della pagina della bolla. La finestra è del guscio; dati e risposte passano dal canale verso la pagina principale. */
import { applicaLingua } from './components/lingua.js';
import { montaBarra } from './components/computer-use/barra-supervisione.js';
import { CANALE_BOLLA } from './components/computer-use/bolla-protocollo.js';
import { CHIAVE_IMPOSTAZIONI, CHIAVE_SEGNO_ASSENTE, creaBolla, linguaDellaBolla, tettoDellaBolla } from './components/computer-use/bolla.js';

/* Giro 6 della bolla (14/11): l'altezza della bolla viene dal contenuto, fino al bordo dello schermo (`bolla.css`, `--bolla-tetto`). Lo schermo può cambiare
   (la bolla trascinata su un altro, la barra delle applicazioni): si rilegge a ogni cambio di misura della finestra, che costa niente. */
const tetto = () => document.documentElement.style.setProperty('--bolla-tetto', `${tettoDellaBolla(window.screen?.availHeight)}px`);
tetto();
window.addEventListener('resize', tetto);

/* La lingua prima di disegnare: i testi della bolla si leggono con t() quando nascono. */
let salvate = null;
try { salvate = window.localStorage.getItem(CHIAVE_IMPOSTAZIONI); } catch { salvate = null; }
applicaLingua(document, linguaDellaBolla({ salvate, lingueBrowser: navigator.languages || [navigator.language], ancora: location.hash }));
/* FE-074: l'avviso «segno assente» oltre un ricarico. L'archivio della sessione vive quanto la finestra della bolla, cioè un avvio dell'app. */
const memoria = {
  leggi: () => { try { return window.sessionStorage.getItem(CHIAVE_SEGNO_ASSENTE); } catch { return null; } },
  scrivi: (v) => { try { window.sessionStorage.setItem(CHIAVE_SEGNO_ASSENTE, v); } catch { /* senza archivio vale per questa pagina */ } },
};
if (location.hash === '#hud') montaBarra(document, window);
else document.body.append(creaBolla({ document, finestra: window, canale: new BroadcastChannel(CANALE_BOLLA), memoria }).nodo);
