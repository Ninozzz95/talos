/*
 * Punto d'ingresso della app.
 *
 * Piano «il mockup diventa la app» (05/09/2026): il corpo è il markup del
 * mockup approvato, il cervello resta `legacy/app.js` (il monolite, identico
 * a `public/app.js` salvo il byte NUL scritto come escape e gli innesti di
 * Fase 1 marcati «05/9»). Fra i due sta il ponte `bridge/legacy-dom.js`, che
 * dice al vecchio cervello dove stanno gli elementi nel corpo nuovo.
 *
 * ⛔ L'ordine è tutto, e un `import` statico NON lo garantisce: gli import
 * sono issati e valutati prima di qualunque istruzione del modulo, quindi
 * `app.js` girerebbe PRIMA che il ponte abbia piantato gli id — e si
 * romperebbe sul primo `$('#composerForm')`. Per questo il monolite si carica
 * con un `import()` dinamico DOPO `montaPonteLegacy()`.
 *
 * Da qui in poi ogni pezzo che disegna DOM esce dal monolite e diventa un
 * elemento a Light DOM sotto `src/components/`, uno per blocco `data-c` del
 * mockup; il ponte si accorcia di una riga a ogni estrazione.
 */
import './accesso-perso-subito.js'; // ⛔ PRIMO, sempre (Tester 04/11, voce 15): la fascia dell'accesso perso vede ogni fetch del bundle
import { montaPonteLegacy } from './bridge/legacy-dom.js';
import { montaBarraFinestra } from './components/barra-finestra.js';
import { montaAggiornamenti } from './components/aggiornamenti.js';
import { montaMotoreContesto } from './components/motore-contesto.js';
import { montaCartaCompattazione } from './components/carta-compattazione.js';
import { montaCartaMemoriaModello } from './components/carta-memoria-modello.js'; // owner 11/11/2026 (v1465, punto 5)
import { montaCartaFinestraDiLavoro } from './components/carta-finestra-di-lavoro.js'; // riga 31 (owner 11/12/2026): la finestra di lavoro per modello
import { montaCartaAssistente } from './components/carta-assistente.js';
import { montaFinestraPiena } from './components/finestra-piena.js'; // L1 1.3 (26/10/2026)
import { montaMemoriaConversazioni } from './components/memoria-conversazioni.js'; // 01/11/2026: «Memoria delle conversazioni»
import { montaDoveGiranoDiSerie } from './components/dove-girano-di-serie.js'; // owner 27/10/2026: dove girano i comandi, di serie
import { montaPcSveglio } from './components/pc-sveglio-impostazioni.js'; // 01/11/2026: «Tieni sveglio il PC»
import { montaComputerUseImpostazione } from './components/computer-use-impostazione.js'; // decisione 310 (06/11/2026): «Uso del computer (Anteprima)»
import { montaEsperienza } from './components/computer-use/esperienza.js';
import { montaCodeModeImpostazione } from './components/codemode-impostazione.js'; // CodeMode (decisione 265)
import { montaPreriscaldoCacheImpostazione } from './components/preriscaldo-cache-impostazione.js'; // VELOCITA V1.2 (riga 309): «Preriscaldo della cache (Anthropic)»
import { unaInVolo } from './services/letture-avvio.js';
import { montaCyberImpostazione } from './components/cyber-impostazione.js'; // TALOS Cyber B5 giro 2: «Funzioni cyber», l'interruttore della Console Kali
import { montaCatalogoPubblicoImpostazione } from './components/catalogo-pubblico-impostazione.js'; // 0.2.2 (SignPath): «Catalogo pubblico dei modelli»
import { montaBlocchiVivi } from './components/blocchi-vivi-impostazione.js';
import { montaSeguitiImpostazione } from './components/seguiti-impostazione.js'; // riga 238 (0.2.7): «Proponi i prossimi messaggi»
import { montaMessaggiDuranteIlLavoro } from './components/messaggi-durante-il-lavoro.js'; // riga 316: «Messaggi mentre TALOS lavora»
import { montaSitiFidati } from './components/siti-fidati.js';
import { confermaModale } from './components/modale-td.js';
import { preparaLinguaDiAvvio } from './components/lingua.js'; // 0.2.10: the Italian dictionary is a piece, awaited before the first paint

montaPonteLegacy(document);
/* F7-1 (27/09/2026): la barra del titolo propria, solo nella finestra dell'app. PRIMA del monolite: c'è dal primo disegno
   (sotto il velo) e i comandi di Windows prendono subito il colore del tema; i cambi di tema li segue da sola. */
montaBarraFinestra();
/* 0.2.10 (weight of `app.js`): when the start language is on request (Italian, from the saved choice or the browser), its piece
   arrives HERE, before the monolith draws anything: the first paint is already in that language, never English first. */
await preparaLinguaDiAvvio();
await import('./legacy/app.js');
/* 01/10/2026: l'aggiornamento automatico a schermo. DOPO il monolite: la scheda va nel pannello «Account, Doctor e backup»,
   che esiste solo da qui; uno stato arrivato prima dal guscio si ritrova in `window.__talosAggiornamenti`. Nel browser non
   arriva niente e non nasce niente. */
montaAggiornamenti({ conferma: confermaModale }); // «Riavvia ora» chiede se una sessione sta lavorando
/* C1 (owner 09/10/2026 sera): «Motore del contesto» nel pannello «Memoria e contesto», che esiste solo dopo il monolite. */
const fetchCarte = unaInVolo((url, init) => globalThis.fetch(url, init)); // the four cards below read the same settings: one request
montaMotoreContesto({ fetchFn: fetchCarte });
montaCartaCompattazione({ fetchFn: fetchCarte }); // FE-053 (owner 01/11/2026): chi scrive le compattazioni e chi lo sostituisce, sotto «Motore del contesto»
montaCartaMemoriaModello({ fetchFn: fetchCarte }); // owner 11/11/2026 (v1465, punto 5): la memoria di un modello che TALOS non sa leggere, sotto la compattazione
montaCartaFinestraDiLavoro({ fetchFn: fetchCarte }); // riga 31 (owner 11/12/2026): la finestra di lavoro per modello col costo a messaggio, sotto la memoria del modello
montaCartaAssistente(); // l'Assistente (decisione 1645 punto 2, 11/11/2026): con che modello pensa, sotto la compattazione
montaFinestraPiena();
montaMemoriaConversazioni(); // dopo la finestra piena: la carta va subito sotto la sua sorella
montaDoveGiranoDiSerie();
montaPcSveglio(); // 01/11/2026: «Tieni sveglio il PC»
montaComputerUseImpostazione({ esperienza: montaEsperienza() }); // P02 solo se autorizzato dal server
montaCodeModeImpostazione(); // CodeMode (decisione 265): «Unisci i passi in un piccolo programma», spenta di serie, dopo «Uso del computer»
montaPreriscaldoCacheImpostazione(); // VELOCITA V1.2 (riga 309): «Preriscaldo della cache (Anthropic)», accesa di serie, dopo CodeMode
montaCatalogoPubblicoImpostazione(); // 0.2.2 (SignPath): Sicurezza e privacy, dopo «Link dalla chat»
montaCyberImpostazione(); // TALOS Cyber B5 giro 2 (16/12/2026): Sicurezza e privacy, dopo «Catalogo pubblico dei modelli»; spente di serie
/* decisione 140 (04/11/2026): «Blocchi vivi nelle risposte», in Impostazioni → Chat */
montaBlocchiVivi();
montaSeguitiImpostazione(); // riga 238 (0.2.7): «Proponi i prossimi messaggi», spenta di serie, subito dopo «Blocchi vivi»
montaMessaggiDuranteIlLavoro(); // riga 316 (24/12/2026): «Messaggi mentre TALOS lavora», subito dopo «Stop con agenti al lavoro»
/* 11/10/2026 (owner: link cliccabili con conferma del sito): i siti che si aprono senza chiedere, in «Sicurezza e privacy». */
montaSitiFidati();

/*
 * 14/09/2026 — Desktop 0.1.7: qui si forzava `data-talos-streaming-animation = 'none'` nella shell standalone, perché le
 * modalità `fade`/`typewriter` del monolite trattenevano testo già ricevuto fino a 300–350 ms (un ritmo fisso più lento del
 * fornitore: arretrato senza limite).
 * ⛔ 22/10/2026 — TOLTO. Misurato dal vivo (giro vero, glm-5.3-flash, Chrome con GPU a 165 Hz): con `none` il testo segue i
 *   PACCHETTI del filo (~35 caratteri ogni ~145 ms) e il 95% dei fotogrammi resta fermo — è lo «scattoso» dell'owner. E la
 *   forzatura non reggeva nemmeno da sola: la prima volta che il monolite riapplica l'aspetto (un tema, la lingua, il modo
 *   chiaro/scuro del sistema) la radice tornava alla preferenza salvata (`fade` di serie), quindi la modalità a schermo
 *   dipendeva da che cosa la persona aveva toccato dopo l'avvio. Il ritmo adesso ha un ritardo massimo dichiarato
 *   (`components/ritmo-streaming.js`, 260 ms) e la preferenza delle Impostazioni torna a valere, sempre («Cursore testo» o
 *   «Dissolvenza»: le Impostazioni non offrono una terza scelta). Chi vuole il testo crudo, senza ritmo, ha «Riduci movimento»
 *   (Impostazioni → Aspetto), che lo rende istantaneo. Il cancello è `STREAMING-FLUIDO-07`.
 * Una superficie embedded (`window.__talosHarnessHost`) continua a tenere la propria preferenza, come prima.
 */

/* TALOS-DESKTOP-FINAL-UI */
const { initTalosDesktopBackground, registraScene } = await import('./motion/desktop-background.js');
/* 0.2.10: the scenes arrive by address (`/desktop-scenes.js`); if they cannot, the chat works without its background. */
try { registraScene(await (await import('./motion/scene-a-richiesta.js')).caricaScenePezzo()); } catch (errore) { console.warn('Desktop scenes not loaded, the chat runs without its background', errore); } // eslint-disable-line no-console
initTalosDesktopBackground();

/*
 * 11/09 — le animazioni del mockup che rispondono a un clic (pressione dei pulsanti, gruppi della
 * barra, schede, pannelli delle impostazioni, collasso della barra).
 * ⛔ DOPO il monolite, non prima: l'ascoltatore di `animazioni-mockup.js` sta su `document` e legge
 *   lo stato GIÀ cambiato dai gestori del monolite, che stanno su `document.documentElement`.
 *   Montarlo prima non cambierebbe quell'ordine (lo decide la risalita dell'evento, non la
 *   registrazione), ma montarlo qui rende la dipendenza leggibile.
 */
const { montaAnimazioniMockup } = await import('./components/animazioni-mockup.js');
montaAnimazioniMockup(document);

/* CP14: custom rendering; existing preferences and event handlers remain the owners. */
const { mountCalmControls } = await import('./components/calm-controls.js');
const calmScope = '#schermoImpostazioni, .td-theme-studio, [data-calm-controls]';
let calmControls = mountCalmControls(document, { scope: calmScope });
window.__talosAvvioPronta?.('pagina'); // 0.2.10: nothing more to mount; the splash goes as soon as the monolith has drawn too (`avvio-velo.js`)
window.addEventListener('pagehide', () => calmControls.dispose());
window.addEventListener('pageshow', event => {
  if (event.persisted) calmControls = mountCalmControls(document, { scope: calmScope });
});
