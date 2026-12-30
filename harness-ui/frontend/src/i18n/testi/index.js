/*
 * ⛔⛔ I TESTI A CHIAVI STABILI (owner 03/10/2026: «ogni singola parola nella app deve essere sia in inglese che in italiano,
 *   non negoziabile»; «chiavi stabili, inglese di riserva»).
 *
 * Un file per AREA (`chat.js`, `kernel.js`, …), e dentro ogni file l'italiano e l'inglese AFFIANCATI con le stesse chiavi:
 *   export default { it: { chiave: '…' }, en: { chiave: '…' } }
 * La chiave pubblica è `<area>.<chiave>` (`t('kernel.fermatoDallaRiga')`), come i percorsi puntati del catalogo di Hermes
 * (`apps/desktop/src/i18n/en.ts`, chiavi tipo `agents.activeCount`, letto il 03/10/2026).
 * ⇒ Perché un file per area e non un catalogo per lingua: le lavorazioni in parallelo (fino a cinque, owner 03/10) non toccano
 *   mai lo stesso file, e una traduzione che manca si vede accanto alla sua sorella invece che in un altro file.
 * ⛔ Il cancello (`tests/unit/lingua-cancello.test.mjs`, strato 1) pretende per ogni area: le stesse chiavi in it ed en, nessun
 *   valore vuoto, gli stessi segnaposto `{nome}`. La riserva è l'INGLESE: una chiave che mancasse in italiano mostrerebbe
 *   l'inglese, mai una chiave grezza e mai l'italiano a chi ha scelto l'inglese.
 */
import kernel from './kernel.js';
import evoluzione from './evoluzione.js';
import app from './app.js';
import chat from './chat.js';
import agenti from './agenti.js';
import processi from './processi.js';
import modelli from './modelli.js';
import sezioni from './sezioni.js';
import github from './github.js';
import varie from './varie.js';
import errori from './errori.js';
import comandi from './comandi.js';
import home from './home.js';
import impostazioni from './impostazioni.js';
import modello from './modello.js'; // 03/10/2026, corsia S1: il modello HTML e i frammenti
import server from './server.js'; // 03/10/2026, corsia K4a: i testi che il server manda alla persona come dati
import remoto from './remoto.js'; // 18/10/2026: il controllo remoto dalla finestra del desktop
import annulla from './annulla.js'; // 18/10/2026: «Annulla le modifiche ai file» (R5.11)
import segnala from './segnala.js'; // 29/10/2026: «Segnala un problema»
import pannello from './pannello.js'; // 29/10/2026: il pannello di destra v2 (inglese in pannello.en.js, italiano in pannello.it.js)
import appSettings from './app-settings.js'; // 02/11/2026: fase 8 «Impostazioni dalla chat» (carta, riga, segno, notifica, /settings)
import computer from './computer.js'; // 03/11/2026: il computer use del PC
import blocchi from './blocchi.js'; // 02/11/2026: i blocchi dell'interfaccia generativa sul PC (catalogo v1)
import galaxy from './galaxy.js'; // 06/12/2026: la Galaxy V2 (lotto 6), spenta di serie
import seguiti from './seguiti.js'; // 05/12/2026: le proposte di seguito (riga 238, 0.2.7)
import consumo from './consumo.js'; // 16/12/2026: «TALOS misura il proprio consumo» (029, fase 1b)
import cyber from './cyber.js'; // 16/12/2026: la Console Kali di TALOS Cyber (B5-UI), spenta di serie
import trascritto from './trascritto.js'; // 19/12/2026: the exported transcript rows (cura 029)
import flussi from './flussi.js'; // 18/12/2026: the flow card (G1 flows, mockup approved by the owner)
import passi from './passi.js'; // 19/12/2026: the step list of a run (riga 63 (d)), out of sezioni.js
import utenteWsl from './utente-wsl.js'; // 19/12/2026: riga 9, «Crea utente» di WSL
import browserVivo from './browser-vivo.js'; // 20/12/2026: the driven page (browser, phase 1)
import senzaCarta from './senza-carta.js'; // 20/12/2026: the Full access notice for git and computer use files
import attesa from './messaggi-in-attesa.js'; // 24/12/2026: the messages waiting at the end of the chat (riga 316)

// 20/12/2026: the labels of the flow tools, joined to `app` and `varie` below. ⛔ Written `{ default as … }` on purpose: the build
//   reads `import name from './file.js'` as «this file is the area `name`», and this file is not an area.
import { default as attrezziFlussi } from './attrezzi-flussi.js';
import { default as erroriRifiuti } from './errori-rifiuti.js'; // 20/12/2026: newer refusals, joined to `errori` (same rule)
import { default as erroriInvio } from './errori-invio.js'; // 20/12/2026: joined to `errori` below, not an area either
import { default as permessi } from './permessi.js'; // 22/12/2026: what a permission card asks, joined to `server`, same reason
import { default as erroriBrowser } from './errori-browser.js'; // 20/12/2026: joined to `errori`, same reason

/** The area plus the entries of `attrezzi-flussi.js` whose key starts with `prefisso`, in both languages; or of another joined file. */
function conAttrezziFlussi(area, prefisso, file = attrezziFlussi) {
  const voci = (lingua) => ({ ...area[lingua], ...Object.fromEntries(Object.entries(file[lingua]).filter(([chiave]) => chiave.startsWith(prefisso))) });
  return { it: voci('it'), en: voci('en') };
}

/** The area `errori` plus the entries of `errori-rifiuti.js` and `errori-invio.js`. */
const conErroriRifiuti = (area) => ({ it: { ...area.it, ...erroriRifiuti.it, ...erroriInvio.it }, en: { ...area.en, ...erroriRifiuti.en, ...erroriInvio.en } });

/** Le aree registrate: per aggiungerne una si importa qui il suo file. */
export const AREE = Object.freeze({ kernel, app: conAttrezziFlussi(app, 'activity.arg.'), chat, agenti, processi, modelli, sezioni, github, varie: conAttrezziFlussi(varie, 'tools.'), errori: conErroriRifiuti(conAttrezziFlussi(errori, 'BROWSER_VIVO_', erroriBrowser)), comandi, home, impostazioni, modello, server: conAttrezziFlussi(server, 'perm.', permessi), remoto, annulla, segnala, pannello, appSettings, blocchi, computer, galaxy, seguiti, consumo, cyber, flussi, evoluzione, trascritto, passi, utenteWsl, browserVivo, senzaCarta, attesa });

function appiattisci(lingua) {
  const fuori = {};
  for (const [area, voci] of Object.entries(AREE)) {
    for (const [chiave, valore] of Object.entries(voci[lingua] || {})) fuori[`${area}.${chiave}`] = valore;
  }
  return fuori;
}

/**
 * Le due lingue, appiattite: `TESTI.en['kernel.fermatoDallaRiga']`.
 * 0.2.10 (peso di `app.js`): l'oggetto esterno resta congelato, le due mappe no. Nel prodotto `app.js` porta l'inglese intero e
 *   solo l'italiano che il codice riconosce (`lingue-a-richiesta.js`); il resto dell'italiano arriva col pezzo `/lingua-it.js` e
 *   i testi di Evoluzione col suo pezzo: entrano con `aggiungiTesti`/`aggiungiArea`, che AGGIUNGONO e basta (una voce già
 *   presente non si riscrive mai). Nei test e nella bolla le aree sono già intere e le due funzioni non trovano niente da fare.
 */
export const TESTI = Object.freeze({ it: appiattisci('it'), en: appiattisci('en') });

/** Aggiunge alla lingua `lingua` le voci piatte (`area.chiave`) che non ha ancora. Torna quante ne ha aggiunte. */
export function aggiungiTesti(lingua, piatte) {
  const mappa = TESTI[lingua];
  if (!mappa || !piatte || typeof piatte !== 'object') return 0;
  let aggiunte = 0;
  for (const [chiave, valore] of Object.entries(piatte)) {
    if (typeof valore !== 'string' || Object.hasOwn(mappa, chiave)) continue;
    mappa[chiave] = valore;
    aggiunte += 1;
  }
  return aggiunte;
}

/** Aggiunge un'area intera (`{ it: {…}, en: {…} }`, la forma dei file d'area) sotto il suo nome. Torna quante voci ha aggiunto. */
export function aggiungiArea(area, voci) {
  let aggiunte = 0;
  for (const lingua of Object.keys(TESTI)) {
    aggiunte += aggiungiTesti(lingua, Object.fromEntries(Object.entries(voci?.[lingua] || {}).map(([k, v]) => [`${area}.${k}`, v])));
  }
  return aggiunte;
}
