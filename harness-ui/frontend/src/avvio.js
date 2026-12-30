/*
 * ⭐⭐⭐ LA SCHERMATA D'AVVIO — il ponte del tema e la vita del velo.
 *
 * ⛔⛔⛔ PERCHÉ È UN FILE E NON UNO SCRIPT INLINE, che sarebbe stato più comodo:
 *   `tests/ui-untrusted-content.test.mjs` vieta qualunque script con contenuto dentro
 *   `public/index.html` («static UI keeps the main security headers and never adds an inline
 *   script sink»). L'avevo scritto inline e quel cancello mi ha fermato — a ragione: un documento
 *   senza script inline è un documento dove un'iniezione non trova terreno, ed è la stessa
 *   disciplina per cui questo server manda `script-src 'self'` invece di `unsafe-inline`.
 *   Un file servito da noi soddisfa `'self'` e non apre niente.
 *
 * ⛔ Va caricato SINCRONO e PRIMA dei fogli di stile: niente `defer`, niente `async`. Tutto il suo
 *   valore sta nell'arrivare prima del primo disegno — un ponte del tema che arriva dopo è
 *   esattamente il lampo che deve togliere.
 */
import { chiediSubito, creaTastiDiAvvio, vitaDelVelo } from './avvio-velo.js';
import { anticipaSessioni } from './services/letture-avvio.js';


/*
 * IL PONTE DEL TEMA.
 *
 * Trovato guardando la prima foto del velo: usciva CHIARO perché seguiva `prefers-color-scheme`,
 * mentre la app dell'owner è in tema scuro — un lampo BIANCO prima di una app scura, cioè peggio
 * dello scheletro che stava coprendo. Un velo che non conosce il tema non nasconde un difetto:
 * ne aggiunge uno.
 *
 * ⇒ Si legge la preferenza SALVATA e si stampa `data-theme` sulla radice, con la stessa regola di
 *   `applicaThemeDesktop` (app.js): `light` esplicito ⇒ chiaro; `dark` ⇒ scuro; `system` o assente
 *   ⇒ lo decide il sistema.
 * ⛔ Dentro un `try`: una preferenza illeggibile (finestra privata, dati puliti) non deve impedire
 *   l'avvio — si ripiega sul sistema, che è il default dichiarato.
 *
 * ⭐⭐⭐ 11/9 SERA, BC-19 — IL PONTE PORTA ANCHE IL TEMA, non solo il chiaro/scuro.
 *
 * Il velo conosceva DUE cose su quattordici: chiaro o scuro. Il marchio nasceva con l'oro di `calm`
 * (`#c08b3c`, il ripiego scritto nel `<style>` d'avvio) anche con `terminal` salvato, che è VERDE
 * (`#63f08e`) — e il fondo era un letterale `#1e1f22` mentre `terminal` dipinge `#020403`. Cioè: il
 * velo che esiste per NON far vedere un lampo ne produceva uno suo, al cambio di tema, a ogni
 * ricaricamento. Gli accenti dei quattordici temi stanno in `styles/temi.css` e si accendono con un
 * attributo sulla radice, quindi basta stamparlo qui: stessa forma consigliata per N temi
 * (hirejeffgreen.com «Multi-Theme Design System: CSS Variables + Data Attributes», e la ricerca di
 * ieri in testa a `temi.css`) e stessa regola del FOUC — il valore si scrive nell'head, prima del
 * primo disegno (CSS-Tricks «Flash of inAccurate coloR Theme (FART)»; timomeh.de «User-defined
 * color theme in the browser without the initial flash», letti l'11/09/2026).
 *
 * ⛔ IL TIMBRO SI RISPETTA, o il ponte diventa la bugia. `legacy/app.js` onora `themePreset` SOLO se
 *   accanto c'è `themePresetVersione === 2` (`ASPETTO_SCELTA_VERSIONE`): una scelta fatta quando i
 *   fogli dei temi erano staccati non è una scelta, è un residuo, e l'app la ignora. Un ponte che
 *   leggesse il tema senza il timbro dipingerebbe il velo di un tema che la app poi butta — cioè
 *   esattamente il lampo, solo al contrario. La regola è copiata da lì, non reinventata.
 * ⛔ NON si stampa `data-talos-scene`: è la scena dello sfondo animato, spenta di serie e versionata
 *   allo stesso modo, e il velo non la usa. Stampare un attributo che non serve è superficie in più
 *   che un domani diverge.
 */
(function ponteDelTema() {
  /* Gli stessi quattordici di `TALOS_THEME_IDS` in `legacy/app.js`: un tema fuori da questa lista
     `temi.css` non lo conosce, e stamparlo darebbe una radice senza semi. */
  var TEMI = ['forge', 'paper', 'terminal', 'aurora', 'glacier', 'ember', 'atlas', 'noir', 'signal', 'violet', 'claudius', 'basicus', 'telemetry', 'calm'];
  var VERSIONE_SCELTA = 2; /* = ASPETTO_SCELTA_VERSIONE in legacy/app.js */
  var modo = 'system';
  var tema = 'forge'; /* il tema di serie: Forge (owner 24/09/2026 sera: «tema default forge»), uguale a DESKTOP_APPEARANCE_DEFAULTS in legacy/app.js */
  try {
    var grezzo = window.localStorage.getItem('talos.harness.desktop.settings.v1');
    if (grezzo) {
      var salvato = JSON.parse(grezzo);
      var aspetto = (salvato && salvato.appearance) || {};
      modo = aspetto.colorMode || 'system';
      if (aspetto.themePresetVersione === VERSIONE_SCELTA && TEMI.indexOf(aspetto.themePreset) !== -1) tema = aspetto.themePreset;
    }
  } catch (errore) { modo = 'system'; tema = 'forge'; }
  var chiaro = modo === 'light' || (modo !== 'dark'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: light)').matches);
  var radice = document.documentElement;
  if (chiaro) radice.setAttribute('data-theme', 'light');
  radice.setAttribute('data-talos-theme', tema);
  radice.style.setProperty('color-scheme', chiaro ? 'light' : 'dark');
}());

/* 0.2.10: the life of the splash, the keys typed under it and the early requests are in `avvio-velo.js`. Only where the splash
   exists: `bolla.html` loads this file too, for the theme. The early requests only for the page the server gives at `/`. */
function accendiAvvio() {
  if (window.__talosAvvioPronta || !document.getElementById('talosAvvio')) return;
  var consegna = creaTastiDiAvvio({ finestra: window, documento: document });
  window.__talosAvvioPronta = vitaDelVelo({ finestra: window, documento: document, allUscita: consegna });
}

/*
 * ⛔ Questo file gira nell'`<head>`, cioè PRIMA che il `<body>` esista: al momento in cui viene
 *   eseguito `document.getElementById('talosAvvio')` torna `null`. Difetto mio, trovato rileggendo
 *   l'ordine e non da un errore — sarebbe stato silenzioso: nessuna eccezione, semplicemente il
 *   velo non se ne sarebbe mai andato.
 * ⇒ Il ponte del tema deve stare nell'head (deve arrivare prima del primo disegno); la vita del
 *   velo aspetta che il suo elemento esista.
 */
if (window.location.pathname === '/') { chiediSubito({ finestra: window, documento: document }); anticipaSessioni(window); }
/* As soon as the splash is in the page: `DOMContentLoaded` comes after the scripts at the bottom and the first run of the app. */
var attesaVelo = new MutationObserver(function () {
  accendiAvvio();
  if (window.__talosAvvioPronta) attesaVelo.disconnect();
});
attesaVelo.observe(document, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', function () { attesaVelo.disconnect(); accendiAvvio(); }, { once: true });
