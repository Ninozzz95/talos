import { creaPostoCreazioni, type EstensioneCreazioni } from './settings-creazioni.ts'; // EV-1: la scheda «Creazioni»
import { raccogliAnimazioniAvanzate } from './settings-animazioni-avanzate.ts';
import { montaAnteprimaTema } from '../../components/anteprima-tema.js';
import { localizeSettingsCopy } from './static-copy.ts';
import { SETTINGS_SECTIONS, CHAT_FIELDS, FIELD_HELP, buildSettingsIndex, searchSettings, localText, localTextKey } from './schema.ts';
import type { LegacySettingField, SettingsLanguage, SettingsSection } from './schema.ts';

interface SettingsViewOptions {
  fields: readonly LegacySettingField[];
  studioIds: readonly string[];
  language: () => SettingsLanguage;
  translate: (value: string) => string;
  chooseSection: (section: string) => void;
  openStudio: (fieldId: string) => void;
  resetAppearance?: () => void;
}
/*
 * ⭐ 18/09/2026 — LA MAPPA DELLE ICONE DELLE SEZIONI, in un posto solo.
 * Lo schema porta il nome dello sprite che il mockup disegna (`SETTINGS_SECTIONS[].icon`). Due non esistono fra gli sprite, e
 * al loro posto si usa il segno più vicino. `cpu` e `key` esistono dal 31/10/2026: non passano più di qui.
 * Decisione 186 dell'owner (04/11/2026, reperto N7, bozzetto `variante-n7-agente-diagnostica.html`, variante A): `activity` finiva
 * sulla persona (`user`), che fa pensare al profilo; «Diagnosi e configurazione» ora porta `stethoscope`, lo stesso segno di
 * «Doctor» negli Strumenti della barra, e non passa più di qui.
 */
const SPRITE_SEZIONE: Record<string, string> = {
  sliders: 'settings', chart: 'gauge',
};
/*
 * ⛔ B3 (09/10/2026, streaming di una risposta dopo 200 giri, 4176) — `:root:has(dialog.settings-palette[open]:modal)` e il gemello
 *   di `settings-add-dialog` costavano ~350 ms di ricalcolo degli stili ogni 11 s di streaming: un `:has()` sulla radice si
 *   rivaluta percorrendo il documento intero, e il documento cresce con la conversazione. Stesso effetto, senza `:has()`: la
 *   classe sulla radice la mettono e la tolgono le finestre, dopo `showModal()` e a ogni `close` (anche Esc), chiedendo
 *   ogni volta al DOM se una è davvero aperta e modale. Il CSS di `settings.css` resta quello del mockup.
 * ⛔ 023 cura 1 (11/11/2026): la palette delle impostazioni è tolta dal passo 2 (una ricerca sola); resta la finestra «Aggiungi modello».
 */
export const CLASSE_MODALE_IMPOSTAZIONI = 'talos-impostazioni-modale-aperta';
export function segnaModaleImpostazioni(doc: Document | null) {
  if (!doc) return;
  doc.documentElement.classList.toggle(CLASSE_MODALE_IMPOSTAZIONI,
    doc.querySelector('dialog.settings-add-dialog[open]:modal') !== null);
}
/** Un segno del progetto, per nome di sprite: nessun disegno nuovo, una sola fabbrica. */
function iconaSprite(sprite: string, className: string): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'i ' + className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + sprite);
  svg.append(use);
  return svg;
}
/*
 * 29/10/2026 — una sezione «solo nell'app» (`soloApp`, oggi «Aggiornamenti») esiste solo quando il guscio ha mandato il suo stato:
 *   `components/aggiornamenti.js` marca la radice con `data-talos-app-aggiornamenti`. Nel browser (il 4174) la voce resta nascosta, e la
 *   ricerca non porta a una pagina vuota.
 */
export const SEGNO_APP_AGGIORNAMENTI = 'data-talos-app-aggiornamenti';
function sezioneVisibile(id: SettingsSection): boolean {
  return !SETTINGS_SECTIONS[id]?.soloApp || document.documentElement.hasAttribute(SEGNO_APP_AGGIORNAMENTI);
}

function iconaSezione(id: SettingsSection): SVGElement {
  const sprite = SETTINGS_SECTIONS[id]?.icon ?? 'settings';
  return iconaSprite(SPRITE_SEZIONE[sprite] ?? sprite, 'talos-nav-item__icon');
}

const words = {
  title: localTextKey('impostazioni.view.words.title'),
  subtitle: localTextKey('impostazioni.view.words.subtitle'),
  search: localTextKey('impostazioni.view.words.search'),
  /* ⛔ 18/09/2026 — MISURATO, NON SCELTO A OCCHIO. Con la barra dentro la colonna il campo ha
     **181 px utili**: il segnaposto di prima ne voleva **252** e usciva tagliato a metà parola
     («Cerca per nome, funzione o», visto nella foto del 4174). Questi due ne misurano **136** e
     **113** (misurati nella font vera del campo, non stimati). Il significato pieno resta
     nell'etichetta accessibile `search` — «Cerca un'impostazione» — che non ha limiti di riga. */
  placeholder: localTextKey('impostazioni.view.words.placeholder'),
  clear: localTextKey('impostazioni.view.words.clear'),
  sections: localTextKey('impostazioni.view.words.sections'),
  mobile: localTextKey('impostazioni.view.words.mobile'),
  behaviour: localTextKey('impostazioni.view.words.behaviour'),
  infrastructure: localTextKey('impostazioni.view.words.infrastructure'),
  results: localTextKey('impostazioni.view.words.results'),
  empty: localTextKey('impostazioni.view.words.empty'),
  emptyHelp: localTextKey('impostazioni.view.words.emptyHelp'),
  studio: localTextKey('impostazioni.view.words.studio'),
  resetAppearance: localTextKey('impostazioni.view.words.resetAppearance'),
  appearanceAuto: localTextKey('impostazioni.view.words.appearanceAuto'),
  saved: localTextKey('impostazioni.view.words.saved'),
  unsaved: localTextKey('impostazioni.view.words.unsaved'),
  chatGroup: localTextKey('impostazioni.view.words.chatGroup'),
  chatNewGroup: localTextKey('impostazioni.view.words.chatNewGroup'), // 023 passo 2: «Sessioni nuove», primo gruppo della Chat
  chatHelp: localTextKey('impostazioni.view.words.chatHelp'),
  advanced: localTextKey('impostazioni.view.words.advanced'),
  advancedHelp: localTextKey('impostazioni.view.words.advancedHelp'),
  currentSession: localTextKey('impostazioni.view.words.currentSession'),
  currentSessionHelp: localTextKey('impostazioni.view.words.currentSessionHelp'),
  appearanceLink: localTextKey('impostazioni.view.words.appearanceLink'),
  /* Il glifo della scorciatoia dentro il campo. Non si annuncia: per chi ascolta lo dice `aria-keyshortcuts` sul campo.
     (023 cura 1: le parole del bottone e della finestra della palette, tolti dal passo 2, sono uscite dal dizionario.) */
  shortcut: localTextKey('impostazioni.view.words.shortcut'),
  /* 023 passo 2 (bozzetto approvato il 10/11/2026): le parole del campo unico e dei suoi risultati. */
  resultSection: localTextKey('impostazioni.view.words.resultSection'),
  resultOpen: localTextKey('impostazioni.view.words.resultOpen'),
  resultGo: localTextKey('impostazioni.view.words.resultGo'),
  keysHint: localTextKey('impostazioni.view.words.keysHint'),
  /* ⭐⭐ 18/09/2026 — LA STRUTTURA DEL MOCKUP NELLA SEZIONE ASPETTO (i cinque gruppi, la banda
     del tema, la pastiglia contata, «Aggiungi modello»). */
  bandEyebrow: localTextKey('impostazioni.view.words.bandEyebrow'),
  bandHelp: localTextKey('impostazioni.view.words.bandHelp'),
  bandOpen: localTextKey('impostazioni.view.words.bandOpen'),
  /* ⛔ IL MAIUSCOLO È NEL TESTO, NON IN CSS: nel mockup la didascalia del gruppo è la stringa
     «9 CONTROLLI» scritta così (`${list.length} CONTROLLI` in `settings.mjs`), e il suo stile
     misura `text-transform: none`. Il numero è contato, la parola è questa. */
  groupCount: localTextKey('impostazioni.view.words.groupCount'),
  /* ⛔ E IL SINGOLARE È UNA MIA CORREZIONE DICHIARATA: il mockup scriverebbe «1 CONTROLLI», che in
     italiano è sbagliato. Il numero resta identico; cambia la desinenza. */
  groupCountOne: localTextKey('impostazioni.view.words.groupCountOne'),
  badgeControls: localTextKey('impostazioni.view.words.badgeControls'),
  badgeThemes: localTextKey('impostazioni.view.words.badgeThemes'),
  addModel: localTextKey('impostazioni.view.words.addModel'),
  /* ⛔ IL TITOLO È QUELLO DEL MOCKUP, preso dal suo `<h2 id="dialog-title">` (misurato il
     18/09/2026), non un mio riassunto: «Aggiungi al tuo laboratorio». */
  addModelTitle: localTextKey('impostazioni.view.words.addModelTitle'),
  /* ⛔ L'INTRODUZIONE INVECE NON SI PUÒ COPIARE: il mockup dice «In questa anteprima ogni
     operazione è simulata», e qui sarebbe FALSO — le due strade sono vere e toccano il disco.
     Deviazione dichiarata, con le sue parole vere al posto di quelle finte. */
  addModelIntro: localTextKey('impostazioni.view.words.addModelIntro'),
  addModelFile: localTextKey('impostazioni.view.words.addModelFile'),
  addModelFileHelp: localTextKey('impostazioni.view.words.addModelFileHelp'),
  addModelFileGo: localTextKey('impostazioni.view.words.addModelFileGo'),
  addModelHf: localTextKey('impostazioni.view.words.addModelHf'),
  addModelHfHelp: localTextKey('impostazioni.view.words.addModelHfHelp'),
  addModelHfGo: localTextKey('impostazioni.view.words.addModelHfGo'),
  addModelClose: localTextKey('impostazioni.view.words.addModelClose'),
  /* ⛔ Qui NON c'è il nome del controllo di «Spazio di lettura»: quello arriva dal CONTRATTO
     (`chatFullWidthToggle`, titolo e aiuto), così com'è, invece di essere riscritto. Resta solo
     la parola della porta. */
  readSpaceGo: localTextKey('impostazioni.view.words.readSpaceGo'),
  /* ⭐⭐ 18/09/2026 — LE OTTO SEZIONI NON DI QUESTA FASE: i titoli delle loro carte.
     Il mockup queste otto non le disegna (sono attenuate, `disabled title="Fuori dal lotto
     dimostrativo"` — misurato il 18/09/2026 su `TALOS-Calm-Lab-04.html:2346`), quindi qui non si
     copia niente: si porta il suo VOCABOLARIO — la carta con la sua testata — sul contenuto che
     l'app ha già. ⛔ I TITOLI NON RIPETONO QUELLO DELLA SEZIONE: il mockup fa così nei cinque
     gruppi dell'Aspetto («Aspetto e movimento» è la pagina, i gruppi sono cinque titoli diversi),
     e una testata che ripete l'h2 spende una riga per dire due volte la stessa cosa.
     ⛔ Le parole sono quelle del PRODOTTO dove esistevano già (`Trasferisci le preferenze`,
     `Configurazione e diagnostica`, `Lettura e scrittura`, `Sessione corrente`): i titoli nuovi
     sono solo quelli che il prodotto non aveva, e sono elencati nel resoconto col perché. */
  /* ⛔ 23/09/2026 — `cartaAccessi` («Stato degli accessi») è ritirata con la sezione «Provider e
     accessi» (decisione owner): la sua carta non esiste più, e lo stato degli accessi lo dicono le
     card della scheda «Provider» del laboratorio, fornitore per fornitore. */
  cartaPolicy: localTextKey('impostazioni.view.words.cartaPolicy'),
  cartaFonte: localTextKey('impostazioni.view.words.cartaFonte'),
  cartaContesto: localTextKey('impostazioni.view.words.cartaContesto'),
  cartaConsumo: localTextKey('impostazioni.view.words.cartaConsumo'),
  cartaLocali: localTextKey('impostazioni.view.words.cartaLocali'),
  cartaTrasferimento: localTextKey('impostazioni.view.words.cartaTrasferimento'),
  cartaDiagnostica: localTextKey('impostazioni.view.words.cartaDiagnostica'),
};

/*
 * ⭐⭐ 18/09/2026 — I CINQUE GRUPPI DELLA SEZIONE ASPETTO, con i titoli del mockup.
 * Fonte: `prototypes/calm-lab/src/settings.mjs`, l'array `groups` di `renderSettings` —
 * `['design','Interfaccia e conversazione'] ['sfondo','Accessibilità e risorse']
 * ['animazioni','Movimento dell'interfaccia'] ['desktop','Desktop'] ['chat','Spazio di lettura']` —
 * letto il 18/09/2026. L'ORDINE È QUELLO, e la chiave è la stessa `gruppo` che il contratto
 * `CAMPI_IMPOSTAZIONI` dà a ogni campo: nessuna mappa inventata, nessun raggruppamento nuovo.
 */
const GRUPPI: ReadonlyArray<readonly [string, { it: string; en: string }]> = [
  ['design', localTextKey('impostazioni.view.GRUPPI.design')],
  ['sfondo', localTextKey('impostazioni.view.GRUPPI.sfondo')],
  ['animazioni', localTextKey('impostazioni.view.GRUPPI.animazioni')],
  ['desktop', localTextKey('impostazioni.view.GRUPPI.desktop')],
  ['chat', localTextKey('impostazioni.view.GRUPPI.chat')],
];

/*
 * ⭐⭐ 18/09/2026 — LA TESTATA DI OGNI CARTA DELLE OTTO SEZIONI NON DI QUESTA FASE.
 * La chiave è quella scritta nel TEMPLATE (`data-settings-card="…"`): il legame fra la carta e il
 * suo titolo si legge in un posto solo, e non dipende da un selettore posizionale che si rompe
 * al primo nodo spostato — è esattamente il difetto che questa tabella cura (vedi `testataCarta`).
 * ⛔ L'ordine è quello del documento, ma nessuno ci conta: la ricerca è per chiave.
 */
const TESTATE_CARTA: ReadonlyArray<readonly [string, { it: string; en: string }]> = [
  ['chat-new', words.chatNewGroup],
  ['chat-read', words.chatGroup],
  ['chat-facts', words.currentSession],
  ['tools-policy', words.cartaPolicy],
  ['tools-search', words.cartaFonte],
  ['memoria-context', words.cartaContesto],
  ['costi-usage', words.cartaConsumo],
  ['privacy-local', words.cartaLocali],
  ['privacy-transfer', words.cartaTrasferimento],
  ['workspace-session', words.currentSession],
  ['account-controls', words.cartaDiagnostica],
];

// Evita mutazioni degli attributi osservati quando una sezione conserva la stessa visibilità.
function impostaNascosto(elemento: HTMLElement, nascosto: boolean) {
  if (elemento.hidden !== nascosto) elemento.hidden = nascosto;
}

function aggiornaScheda(button: HTMLButtonElement, selezionata: boolean, ricerca: boolean) {
  const attiva = selezionata && !ricerca;
  button.classList.toggle('active', attiva);
  if (button.getAttribute('aria-selected') !== String(attiva)) button.setAttribute('aria-selected', String(attiva));
  const tab = selezionata ? '0' : '-1';
  if (button.getAttribute('tabindex') !== tab) button.setAttribute('tabindex', tab);
  if (!attiva) button.removeAttribute('aria-current');
  else if (button.getAttribute('aria-current') !== 'page') button.setAttribute('aria-current', 'page');
}

/** Composes existing controls; never copies their values into a second settings store. */
export function createSettingsView(screen: HTMLElement, options: SettingsViewOptions) {
  const doc = screen.ownerDocument;
  const controller = new AbortController();
  const signal = controller.signal;
  const q = <T extends Element>(selector: string) => screen.querySelector<T>(selector);
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', value = '') => {
    const element = doc.createElement(tag); element.className = className; element.textContent = value; return element;
  };
  const tx = (key: keyof typeof words) => localText(words[key], options.language());
  const page = q<HTMLElement>(':scope > .talos-page');
  const layout = q<HTMLElement>('.talos-settings');
  const nav = q<HTMLElement>('.talos-settings__nav');
  const firstPanel = q<HTMLElement>('#setting-panel-appearance');
  if (!page || !layout || !nav || !firstPanel?.parentElement) throw Error('Settings structure is incomplete.');
  /*
   * ⛔⛔ 20/09/2026 — `content` DEVE ESSERE SEMPRE LO STESSO NODO, E NON LO ERA.
   *
   * `firstPanel.parentElement` è il contenitore vero al PRIMO montaggio — ma quel montaggio sposta
   * i pannelli dentro `main` (`:251` sotto): dalla SECONDA chiamata in poi `parentElement` è il
   * `main` di prima, e il contenitore vero sta tre livelli più su.
   * ⛔ E la conseguenza non è teorica, è il bug che l'owner ha riferito il 20/09/2026 («se premo
   *   resetta duplica la aside di destra di anteprima all infinito»): la guardia del telaio qui
   *   sotto cerca un figlio DIRETTO di `content`, e da `main` non ne trova nessuno ⇒ incastra un
   *   `.settings-layout` NUOVO dentro quello vecchio.
   *   Misurato, 1280×720, a ogni pressione di «Ripristina tutto l'aspetto»:
   *
   *     apertura     2 telai · 0 annidati · 1 colonna d'anteprima
   *     dopo 1       3 telai · 1 annidato  · 2 colonne
   *     dopo 4       6 telai · 4 annidati  · 5 colonne
   *
   *   ⇒ **+1 telaio e +1 colonna per pressione**, e dalla seconda in poi le colonne impilate
   *     coprono il tasto stesso: `elementFromPoint` al suo centro non restituisce più il tasto.
   *
   * ⇒ Si risale fino al FIGLIO DIRETTO di `.talos-settings`: è l'unico nodo che non si sposta, e la
   *   guardia del telaio torna a funzionare. Al primo montaggio il ciclo non fa un passo — il
   *   genitore del pannello È già il figlio diretto di `.talos-settings`.
   */
  let content = firstPanel.parentElement;
  while (content.parentElement && content.parentElement !== layout) content = content.parentElement;
  content.classList.add('settings-content'); screen.dataset.settingsUi = 'v3';
  /*
   * ⭐⭐ 18/09/2026 — IL TELAIO A DUE COLONNE DEL MOCKUP, e la colonna riservata.
   * Il mockup divide la pagina in `.settings-layout` = `minmax(0,1fr) 300px` con gap 36px:
   * misurato il 18/09/2026 su `TALOS-Calm-Lab-04.html` a 1440 di viewport, la griglia
   * calcolata è `786px 300px` — cioè 1122 − 300 − 36 ⇒ la sorgente è `minmax(0,1fr) 300px`,
   * `gap: 36px` (il brief la scriveva come `786px | 300px`, che è il RISULTATO, non la regola).
   * ⛔ LA COLONNA DA 300px NON È DI QUESTA CORSIA: la disegna l'anteprima. Qui si PRENOTA il
   *   posto con un `div.settings-aside` VUOTO — non si disegna niente e non si riempie, perché
   *   due corsie che scrivono nello stesso riquadro si cancellano a vicenda. Finché è vuota,
   *   la regola `:has(> .settings-aside:empty)` la toglie dal calcolo e la pagina resta a una
   *   colonna come è oggi; il giorno che l'anteprima ci mette qualcosa, il posto c'è già.
   * ⛔ `panels()` GUARDAVA `content.children`, e con il telaio in mezzo i pannelli diventano
   *   NIPOTI: quella riga, non aggiornata, mostrerebbe tutte e dieci le sezioni insieme —
   *   cioè la sezione scelta più nove. Ora legge da `main`, che è il loro genitore vero.
   * ⛔ La riga di stato dei risultati (`[data-settings-results]`) RESTA figlia diretta di
   *   `content`: è l'annuncio della ricerca in pagina e non appartiene a nessuna delle due
   *   colonne. È per attrezzo, non per anno: `status` più sotto è `q('[data-settings-results]')`.
   * ⛔ Al RIMONTAGGIO non si incastra un secondo telaio dentro il primo (sarebbe la forma del
   *   doppio `#schermoHome`): se esiste già, si riusa — `montaImpostazioni` chiama `dispose()`
   *   e ricrea la vista, ma i nodi del pannello sono gli stessi.
   *
   * ⛔⛔ 20/09/2026 — E LA GUARDIA NON GUARDAVA DOVE DOVEVA. Era `q(':scope > .settings-layout…')`,
   *   cioè `screen.querySelector`: lo `:scope` è lo SCHERMO, e il telaio non è un figlio dello
   *   schermo (sta dentro `.settings-content`, dentro `.talos-settings`, dentro `.talos-page`).
   *   ⇒ Non lo trovava **mai**, `telaioPrecedente` era sempre `null`, e il blocco qui sotto
   *     spostava i figli di `content` — **compreso il telaio vecchio** — dentro il `main` NUOVO
   *     (`:251`): un telaio dentro l'altro, a ogni rimontaggio.
   * ⛔ Misurato, 1280×720, una pressione di «Ripristina tutto l'aspetto» per volta:
   *     apertura 2 telai/0 annidati → dopo 1: 3/1 → dopo 4: 6/4, con **+1 colonna d'anteprima per
   *     pressione** e il tasto «Ripristina tutto l'aspetto» che dalla seconda finisce coperto dalle
   *     colonne impilate. È il difetto riferito dall'owner il 20/09/2026.
   * ⇒ Si cerca da `content`, che è il genitore VERO del telaio (vedi sopra perché non si può più
   *   usare `firstPanel.parentElement`).
   */
  const telaioPrecedente = content.querySelector<HTMLElement>(':scope > .settings-layout[data-settings-layout]');
  const shell = telaioPrecedente ?? node('div', 'settings-layout');
  const main = shell.querySelector<HTMLElement>(':scope > [data-settings-main]') ?? node('div', 'settings-main');
  const aside = shell.querySelector<HTMLElement>(':scope > [data-settings-preview-mount]') ?? node('div', 'settings-aside');
  shell.dataset.settingsLayout = ''; main.dataset.settingsMain = ''; aside.dataset.settingsPreviewMount = '';
  if (!telaioPrecedente) {
    for (const child of [...content.children]) if (!child.hasAttribute('data-settings-results')) main.append(child);
    shell.append(main, aside);
    content.append(shell);
  }
  const panels = () => [...main.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e.hasAttribute('data-settings-panel'));
  /*
   * ⭐⭐ 18/09/2026 — IL MONTAGGIO DELLA COLONNA DELL'ANTEPRIMA (corsia B → qui).
   * La corsia A ha prenotato lo slot (`[data-settings-preview-mount]`, 300px) e il foglio lo
   * collassa da solo quando è vuoto (`:has(> .settings-aside:empty)`), quindi basta decidere
   * QUANDO montarla: **solo nella sezione Aspetto**, come nel mockup, che la colonna ce l'ha lì.
   * ⛔ E si SMONTA uscendo, non si nasconde: lasciandola montata e vuota, `:empty` non varrebbe
   *   più e resterebbe una colonna da 300px di niente nelle altre nove sezioni.
   * ⛔ `ferma()` del modulo fa esattamente questo — ferma il giro del canvas, spegne gli
   *   osservatori e rimuove la colonna — ed è il motivo per cui è una funzione del modulo e non
   *   una rimozione fatta a mano da qui.
   */
  let anteprimaTema: { ferma(): void; aggiorna(): void } | null = null;
  const sincronizzaAnteprima = (sezione: SettingsSection | null) => {
    if (sezione === 'appearance') {
      if (!anteprimaTema) anteprimaTema = montaAnteprimaTema(aside, { document: doc, lingua: options.language() }) as typeof anteprimaTema;
      else anteprimaTema.aggiorna();
      return;
    }
    if (anteprimaTema) { anteprimaTema.ferma(); anteprimaTema = null; }
  };
  const search = q<HTMLInputElement>('[data-settings-query]');
  if (!search) throw Error('Settings search is missing.');
  const previousQuery = search.value;
  const current = screen.dataset.settingsSection;
  let selected: SettingsSection = current && Object.hasOwn(SETTINGS_SECTIONS, current) ? current as SettingsSection : 'appearance';
  // Remove only feature-owned chrome during a remount. Native fields remain connected.
  for (const element of screen.querySelectorAll('[data-settings-chrome]')) element.remove();
  // The search input may have been inside the removed toolbar; retain the same object.
  const header = node('header', 'settings-header'); header.dataset.settingsChrome = '';
  const copy = node('div', 'settings-header__copy');
  const title = node('h1'); const subtitle = node('p'); copy.append(title, subtitle);
  const save = node('p', 'settings-save'); save.dataset.settingsSave = ''; save.setAttribute('role', 'status');
  header.append(copy, save);
  /*
   * ⛔ 18/09/2026 — LA BARRA STA IN SIDEBAR, NON A TUTTA LARGHEZZA. Owner, dalla sua schermata
   *   viva: «attento alla barra di ricerca io la vedo ancora full width e no sopra sidebar».
   *   Il blocco era inserito nella PAGINA (`page.insertBefore(toolbar, layout)`) e si prendeva
   *   tutta la larghezza del contenuto; da qui in giù è la prima cosa della colonna da 220 px,
   *   sopra l'elenco delle sezioni — dove il mockup tiene il suo cercatore
   *   (`#open-settings-search`, in `TALOS-Calm-Lab-04.html`, subito sotto il titolo della colonna).
   * ⛔ IL `<search>` NON È DECORAZIONE. Un `<input type="search">` da solo NON è una landmark: la
   *   ricerca va collocata dentro una regione sua, altrimenti chi naviga per landmark non ha dove
   *   saltare — è il difetto «Search functionality must be placed within a landmark region».
   *   L'elemento nativo `<search>` crea quella regione senza `role` ridondante, che è la forma
   *   raccomandata. Fonte: MDN, «ARIA: search role» — `<input type="search">` non definisce una
   *   landmark di ricerca, e `<search>` è l'alternativa nativa a `<form role="search">`; letta il
   *   18/09/2026. ⛔ NON `<form role="search">`: un form con un solo campo e nessun gestore di
   *   submit fa RICARICARE la pagina al primo Invio.
   * ⭐ E la collocazione è quella giusta per il gesto: Apple, WWDC26 sessione 292 «Design
   *   intuitive search experiences» (letta il 18/09/2026), mette la ricerca in sidebar proprio
   *   quando filtra contenuti che vivono lì, e cita le app di Impostazioni come esempio.
   * ⛔ Il campo è lo STESSO nodo di prima (`search`), non una copia: cambia il genitore, non la
   *   funzione. Filtro in pagina, «Cancella ricerca», Ctrl K e la palette restano quelli che
   *   erano — a spostarli è la sola riga `nav.insertBefore(toolbar, list)`, in fondo alla colonna.
   */
  const toolbar = node('search', 'settings-toolbar'); toolbar.dataset.settingsChrome = '';
  /*
   * ⛔ LA × DI CANCELLAZIONE STA DENTRO IL CAMPO, NON ACCANTO — trovato dalla review avversaria
   *   del 18/09/2026, che l'ha misurato: nei **203 px** della colonna il bottone «Cancella
   *   ricerca» (141×40) non sta sulla stessa riga del campo e va **a capo**, la barra passa da
   *   38 a **86 px** e tutto quello che sta sotto — l'elenco delle sezioni compreso — **scende di
   *   48 px a ogni ricerca**, dentro una colonna `position: sticky`. Con lo stesso nodo rimesso
   *   nella pagina il salto è di **3 px**: era la colonna a causarlo.
   * ⇒ È la forma che il campo di ricerca ha da sempre (la × di `type="search"` è dentro il campo):
   *   posizione assoluta sull'orlo destro, con il posto riservato dal `padding-inline-end`.
   *   Così la riga è **una sola, sempre alta uguale**, e non c'è nessun salto da nascondere.
   * ⛔ Il bottone resta NOSTRO e con un nome accessibile (`aria-label`, dato in `refresh()`):
   *   quello nativo del browser non ha nome e non si può etichettare.
   */
  const campoRicerca = node('div', 'settings-search-field');
  const searchWrap = node('label', 'settings-search'); searchWrap.htmlFor = 'settingsSearch';
  const searchName = node('span', 'workspace-sr');
  search.id = 'settingsSearch'; search.type = 'search'; search.className = 'settings-search__input';
  /*
   * ⭐⭐ 023 passo 2 (owner 10/11/2026 21:47, bozzetto approvato, ricerca variante B): UNA SOLA RICERCA. Il campo è un combobox
   *   con l'elenco dei risultati (W3C APG, «Editable Combobox With List Autocomplete», letto l'11/11/2026): il fuoco del DOM resta
   *   nel campo, `aria-activedescendant` dice quale risultato è segnato, Freccia giù/su lo spostano girando, Invio lo apre, Esc
   *   svuota. Ctrl K e «/» portano il fuoco qui; la finestra «Trova un'impostazione» e il bottone «Cerca impostazioni» sono tolti
   *   (facevano la stessa ricerca in un secondo posto: punto 3 dei punti critici).
   */
  search.setAttribute('aria-controls', 'settingsSearchResultList');
  search.setAttribute('role', 'combobox'); search.setAttribute('aria-autocomplete', 'list'); search.setAttribute('aria-expanded', 'false');
  /*
   * ⭐ 023 cura 1 (11/11/2026, axe `nested-interactive` ×21 del controllore): i risultati sono una GRIGLIA, non un listbox. Un'opzione
   *   ha i figli presentazionali (ARIA 1.2), quindi l'interruttore, la tendina o il cursore ospitati dentro un `option` possono non
   *   essere annunciati. La forma del W3C APG per un campo che apre righe con controlli dentro è «Editable Combobox With Grid Popup»:
   *   `aria-haspopup="grid"`, righe `row`, figli `gridcell`, `aria-activedescendant` sulla CELLA segnata e `aria-selected` su di
   *   lei. Il fuoco del DOM resta nel campo e i tasti non cambiano; niente cambia a schermo (solo ruoli).
   */
  search.setAttribute('aria-haspopup', 'grid');
  search.setAttribute('aria-keyshortcuts', 'Control+K /'); search.autocomplete = 'off'; search.spellcheck = false;
  const clear = node('button', 'settings-search__clear'); clear.type = 'button'; clear.dataset.settingsClear = '';
  clear.append(iconaSprite('x', 'settings-search__clear-icon'));
  // Il glifo della scorciatoia sta DENTRO il campo, come nel bozzetto, e sparisce quando c'è la ×; per chi ascolta lo dice `aria-keyshortcuts`.
  const cercaTasto = node('kbd', 'settings-search__kbd'); cercaTasto.setAttribute('aria-hidden', 'true'); cercaTasto.dataset.settingsShortcut = '';
  searchWrap.append(searchName, search); campoRicerca.append(searchWrap, cercaTasto, clear); toolbar.append(campoRicerca);
  page.insertBefore(header, layout);
  nav.replaceChildren(); nav.className = 'talos-settings__nav settings-nav';
  const list = node('div', 'settings-nav__list'); list.setAttribute('role', 'tablist'); list.setAttribute('aria-orientation', 'vertical');
  const mobileWrap = node('label', 'settings-mobile-nav');
  const mobileLabel = node('span');
  const mobile = node('select', 'talos-select'); mobile.dataset.settingsMobile = ''; mobile.id = 'settingsSectionSelect'; mobileWrap.htmlFor = mobile.id;
  mobileWrap.append(mobileLabel, mobile); nav.append(mobileWrap, list);
  const buttons = new Map<SettingsSection, HTMLButtonElement>();
  const groups: HTMLSpanElement[] = [];
  for (const [i, key] of Object.keys(SETTINGS_SECTIONS).entries()) {
    const id = key as SettingsSection;
    /* 18/10/2026: il secondo gruppo comincia da «Laboratorio modelli», non dalla sesta voce (con «Telefoni collegati» le voci di
       «Comportamento» sono sei, e un indice fisso metteva il telefono sotto «Infrastruttura»). */
    if (i === 0 || id === 'models') { const heading = node('span', 'settings-nav__group'); heading.setAttribute('aria-hidden', 'true'); groups.push(heading); list.append(heading); }
    const button = node('button', 'talos-nav-item settings-nav__item'); button.type = 'button'; button.id = 'setting-tab-' + id; button.dataset.settingsTab = id;
    button.setAttribute('role', 'tab'); button.setAttribute('aria-controls', 'setting-panel-' + id);
    /*
     * ⭐⭐ 18/09/2026 — L'ICONA DELLA VOCE. Il mockup ne ha una per ognuna delle dieci
     *   (`TALOS-Calm-Lab-04.html`, foto dell'owner in `Downloads/exa/`): la colonna si legge
     *   a colpo d'occhio, e senza icone è un elenco di parole. Lo schema la porta già
     *   (`SETTINGS_SECTIONS[].icon`) e nessuno la disegnava.
     * ⛔ Sei degli sprite dello schema (`chat`, `sliders`, `cpu`, `key`, `chart`, `activity`)
     *   NON esistono fra i 49 del progetto: si mappano sul segno più vicino fra quelli che ci
     *   sono, invece di inventare un disegno nuovo. La mappa sta qui, in un posto solo.
     */
    button.append(iconaSezione(id), node('span', 'talos-nav-item__label')); buttons.set(id, button); list.append(button);
    const item = node('option'); item.value = id; mobile.append(item);
    if (!sezioneVisibile(id)) { button.hidden = true; item.hidden = true; item.disabled = true; }
    button.addEventListener('click', () => choose(id), { signal });
  }
  const heading = node('header', 'settings-section-heading'); heading.dataset.settingsChrome = '';
  const headingCopy = node('div'); const eyebrow = node('span', 'talos-eyebrow'); const h2 = node('h2'); const description = node('p'); const scope = node('span', 'settings-scope');
  /*
   * ⭐ 18/09/2026 — LA CODA DELLA TESTATA. Il mockup tiene i distintivi a DESTRA del titolo
   *   (`.section-heading` con `justify-content: space-between`), nella stessa riga: la pastiglia
   *   dei conteggi in Aspetto e «Aggiungi modello» nel Laboratorio. Qui c'è il posto dove
   *   metterli — un contenitore solo, così l'intestazione continua a essere due blocchi e non
   *   una fila di figli che si spostano a seconda di cosa è visibile.
   */
  const coda = node('div', 'settings-section-heading__aside');
  const resetAppearance = node('button', 'talos-button');
  resetAppearance.type = 'button'; resetAppearance.dataset.resetAppearance = '';
  resetAppearance.addEventListener('click', () => options.resetAppearance?.(), { signal });
  coda.append(resetAppearance);
  h2.tabIndex = -1; h2.dataset.settingsHeading = ''; eyebrow.dataset.settingsEyebrow = ''; headingCopy.append(eyebrow, h2, description); coda.append(scope); heading.append(headingCopy, coda);
  /*
   * ⭐⭐ 18/09/2026 — IL BREADCRUMB. Il mockup ce l'ha («Impostazioni › Laboratorio modelli»), qui
   *   non esisteva (misurato: 0 elementi con `[class*=breadcrumb]` nello schermo).
   * ⛔ La forma è quella che chiede WAI-ARIA, non una inventata: `<nav aria-label="Breadcrumb">`
   *   (obbligatorio il nome, perché in pagina ci sono PIÙ `<nav>` — questa è l'unica cosa che
   *   distingue le due landmark), `<ol>` perché l'ordine è significativo, `aria-current="page"`
   *   sull'ultima voce, e i **separatori in CSS** (`li + li::before`) perché uno screen reader non
   *   deve annunciarli.
   *   Fonte: W3C WAI-ARIA APG, pattern Breadcrumb (`w3.org/WAI/ARIA/apg/patterns/breadcrumb/`),
   *   letto il 18/09/2026; conferma da W3C Design System e VA Design System (ADR 002).
   * ⛔ L'ultima voce è **testo, non un link**: è la pagina in cui sei già, e un link che non naviga
   *   è un link morto (VA ADR 002, dicembre 2024, che ha superato l'ADR 001).
   */
  const breadcrumb = node('nav', 'settings-breadcrumb'); breadcrumb.setAttribute('aria-label', localText(localTextKey('impostazioni.view.breadcrumbLabel'), options.language())); // 03/10/2026: il nome del punto di riferimento si legge nella lingua dell'interfaccia
  /*
   * ⛔ `data-settings-chrome` NON È DECORATIVO: è l'unica cosa che la rimozione cerca
   *   (`for (const element of screen.querySelectorAll('[data-settings-chrome]')) element.remove()`).
   *   Senza, il breadcrumb **si duplica a ogni rimontaggio** — trovato dalla review avversaria del
   *   18/09 con un percorso vero (Sicurezza e privacy ▸ Ripristina i valori iniziali ▸ conferma):
   *   i breadcrumb diventavano **1 → 2**, entrambi visibili, a y=182 e y=338.
   */
  breadcrumb.dataset.settingsChrome = '';
  const crumbList = node('ol'); crumbList.setAttribute('role', 'list'); const crumbWhere = node('li'); const crumbHere = node('li'); const crumbNow = node('span');
  crumbNow.dataset.settingsCrumb = ''; crumbNow.setAttribute('aria-current', 'page'); crumbHere.append(crumbNow);
  crumbList.append(crumbWhere, crumbHere); breadcrumb.append(crumbList);
  const results = node('section', 'settings-search-results'); results.dataset.settingsChrome = ''; results.id = 'settingsSearchResults'; results.setAttribute('role', 'region');
  const resultTitle = node('h2'); const status = q<HTMLElement>('[data-settings-results]') || node('p');
  status.dataset.settingsResults = ''; status.className = 'settings-result-count'; status.setAttribute('role', 'status'); status.setAttribute('aria-atomic', 'true');
  /* 023 cura 1: `div`, non `ul`/`li`: un elenco HTML non può essere una griglia (ARIA in HTML, axe `aria-allowed-role`). L'aspetto è lo
     stesso: le regole dei `li` dello schermo valgono anche per queste righe (`settings.css`, «LE RIGHE DELLA GRIGLIA»). */
  const resultList = node('div', 'settings-result-list'); resultList.id = 'settingsSearchResultList'; resultList.setAttribute('role', 'grid');
  const noResults = node('div', 'settings-empty');
  const emptyTitle = node('h3'); const emptyHelp = node('p'); noResults.append(emptyTitle, emptyHelp); results.append(resultTitle, status, resultList, noResults);
  content.prepend(breadcrumb, heading, results);
  /* ══════════════════════════════════════════════════════════════════════════════
   * ⭐⭐ 18/09/2026 — LA STRUTTURA DELLA SEZIONE ASPETTO come la disegna il mockup
   * (`TALOS-Calm-Lab-04.html`, letto e misurato il 18/09/2026): la BANDA del tema in cima,
   * i CINQUE GRUPPI con titolo e conteggio, la PASTIGLIA contata, e «Aggiungi modello»
   * nella testata del Laboratorio modelli.
   *
   * ⛔ I NUMERI SONO CONTATI, MAI SCRITTI. I conteggi dei gruppi e la pastiglia escono dal
   *    contratto vero — `options.fields` (= `CAMPI_IMPOSTAZIONI`, 40 campi), le `opzioni` di
   *    `themePresetSelect` (14 temi) — e dalla lista dei controlli che vivono nello studio
   *    temi (`options.studioIds` = `CONTROLLI_MIGRATI`, 14): quelli NON si contano due volte,
   *    perché il gruppo è la loro porta, non la loro casa.
   *    Partizioni misurate alla fonte il 18/09/2026 (`src/components/impostazioni-campi.js`,
   *    campo `gruppo`): design 12 − 3 = 9 · sfondo 15 − 11 = 4 · animazioni 11 · desktop 1 ·
   *    chat 1 — esattamente i numeri del mockup: 9 · 4 · 11 · 1 · 1.
   * ⛔ E la pastiglia si spiega: 40 controlli sono i campi del contratto; le righe in pagina
   *    sono 41 perché `workspaceRestore` è un controllo che il contratto non elenca. Si conta
   *    il contratto, ed è la prova a dire quale riga lo eccede.
   * ══════════════════════════════════════════════════════════════════════════════ */
  const campoDi = (id: string) => options.fields.find(field => field.id === id);
  /** I controlli che il gruppo mostra: i suoi campi, meno quelli che vivono nello studio temi. */
  const contaGruppo = (gruppo: string) => options.fields.filter(field => field.gruppo === gruppo && !options.studioIds.includes(field.id)).length;
  const etichetteTema = campoDi('themePresetSelect')?.opzioni ?? [];

  /*
   * ── LA BANDA DEL TEMA ────────────────────────────────────────────────────────
   * Il mockup: `<section class="theme-launcher">` con la miniatura (`span` + due `i`), un
   * occhiello «IL TUO TEMA», il NOME del tema, la spiegazione, e a destra il bottone che apre
   * lo studio (`.theme-launcher > .button { margin-left: auto }`). Misure applicate in
   * `settings.css`: raggio 14px, padding 23px, margine `28px 0`, miniatura 86×64.
   * ⛔ IL NOME NON SI SCRIVE: si LEGGE. Il mockup lo stampa dal suo stato (`${theme}`) e in
   *   pagina c'è scritto «Calm» solo perché il tema è Calm. Qui la verità sta sulla radice —
   *   `documentElement.dataset.talosTheme`, scritto da `applicaThemeDesktop`
   *   (`src/legacy/app.js:14744-14749`), misurato vivo il 18/09/2026: `calm` — e l'etichetta
   *   si prende dal contratto (`themePresetSelect.opzioni`), non da una parola scritta qui.
   * ⛔ Se la radice tace e il contratto non ha quell'etichetta, il nome RESTA VUOTO: un tema
   *   inventato a schermo è peggio di un nome mancante.
   */
  function nomeTema() {
    const chiave = doc.documentElement.dataset.talosTheme;
    if (!chiave) return '';
    const etichetta = etichetteTema.find(opzione => opzione[0] === chiave)?.[1];
    return etichetta ? options.translate(etichetta) : '';
  }
  const banda = node('section', 'settings-band'); banda.dataset.settingsBand = ''; banda.dataset.settingsChrome = '';
  const bandaSwatch = node('div', 'settings-band__swatch'); bandaSwatch.setAttribute('aria-hidden', 'true');
  bandaSwatch.append(node('span'), node('i'), node('i'));
  const bandaCopia = node('div', 'settings-band__copy');
  const bandaOcchiello = node('span', 'talos-eyebrow settings-band__eyebrow');
  const bandaNome = node('h3', 'settings-band__name'); bandaNome.dataset.settingsBandName = '';
  const bandaAiuto = node('p', 'settings-band__help');
  const bandaApri = node('button', 'talos-button talos-button--primary settings-band__button'); bandaApri.type = 'button';
  const bandaEtichetta = node('span', 'settings-band__button-label');
  /* ⭐ 18/09/2026 — l'icona del mockup, portata VERA invece che sostituita. Il mockup disegna il
     suo bottone «Temi e atmosfere» con `ic:'sun'` (`TALOS-Calm-Lab-04.html:2046`) e il path di quel
     sole sta nel suo dizionario a `:2013`: il simbolo `i-sun` è stato aggiunto allo sprite con
     QUELLE coordinate, senza cambiarne un numero (`index.template.html`, sotto `i-image`).
     ⛔ Prima qui c'era `image`, il segno che l'app mette sulla porta dello studio temi
     (`src/components/theme-studio.js:1054`): era la scelta prudente di ieri, ma il mockup è legge e
     il suo disegno esisteva. Lo studio temi NON si tocca: la sua icona resta dov'è. */
  bandaApri.append(iconaSprite('sun', 'settings-band__icon'), bandaEtichetta);
  bandaApri.addEventListener('click', () => options.openStudio('themePresetSelect'), { signal });
  bandaCopia.append(bandaOcchiello, bandaNome, bandaAiuto);
  banda.append(bandaSwatch, bandaCopia, bandaApri);
  content.insertBefore(banda, shell);
  /* Il tema può cambiare mentre questa schermata è aperta (lo studio è a un clic): il nome
     segue la radice invece di restare quello di quando si è aperta la pagina. */
  const osservaTema = new MutationObserver(() => { bandaNome.textContent = nomeTema(); });
  osservaTema.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-talos-theme'] });

  /*
   * ── LA PASTIGLIA CONTATA E «AGGIUNGI MODELLO», NELLA CODA DELLA TESTATA ──────
   * Il mockup: `<span class="badge muted"><span class="status-dot"></span>40 controlli · 14 temi</span>`
   * (`padding: 4px 7px`, raggio 5px, 11px, `.625rem` nel mockup) e, nella testata del
   * laboratorio, il bottone «Aggiungi modello» con l'icona `plus` (che ESISTE, `#i-plus`).
   */
  const pastiglia = node('span', 'settings-badge'); pastiglia.dataset.settingsBadge = '';
  const pastigliaPunto = node('span', 'settings-badge__dot'); pastigliaPunto.setAttribute('aria-hidden', 'true');
  const pastigliaTesto = node('span', 'settings-badge__label');
  pastiglia.append(pastigliaPunto, pastigliaTesto);
  const aggiungi = node('button', 'talos-button talos-button--primary settings-add-model'); aggiungi.type = 'button'; aggiungi.dataset.settingsAddModel = '';
  const aggiungiEtichetta = node('span', 'settings-add-model__label');
  aggiungi.append(iconaSprite('plus', 'settings-add-model__icon'), aggiungiEtichetta);
  coda.append(pastiglia, aggiungi);

  /*
   * ── LE DUE STRADE VERE DI «AGGIUNGI MODELLO» ────────────────────────────────
   * ⛔ La modale è MARKUP STATICO nel template, non costruita qui: `app.js` lega le porte
   *   `[data-settings-go]` UNA VOLTA SOLA all'avvio (`src/legacy/app.js:4670-4673`), quindi un
   *   bottone creato dopo non eredita quella navigazione — bisognerebbe riscriverla, cioè
   *   duplicarla. Qui si COLLEGA soltanto: la modale si apre e si chiude, e le due strade
   *   portano dove portano le porte che l'app già conosce.
   * ⛔ LA PRIMA STRADA NON IMPORTA NIENTE: chiude la modale e preme il BOTTONE VERO che esiste
   *   da sempre (`#modelLabImportButton`, `src/legacy/app.js`) — stesso gesto, stessa logica,
   *   nessuna copia. Se quel bottone non c'è, non si finge un import: resta la navigazione.
   * ⛔ La seconda porta alla scheda Hugging Face del laboratorio, dove la ricerca è vera.
   */
  const modale = q<HTMLDialogElement>('#settingsAddModel');
  if (modale) {
    aggiungi.addEventListener('click', () => { if (!modale.open) modale.showModal(); segnaModaleImpostazioni(modale.ownerDocument); }, { signal });
    modale.addEventListener('close', () => segnaModaleImpostazioni(modale.ownerDocument), { signal });
    modale.querySelector('[data-settings-add-close]')?.addEventListener('click', () => modale.close(), { signal });
    modale.addEventListener('click', event => { if (event.target === modale) modale.close(); }, { signal });
    for (const strada of modale.querySelectorAll<HTMLElement>('[data-settings-road]')) {
      strada.addEventListener('click', () => {
        modale.close();
        if (strada.dataset.settingsRoad === 'file') q<HTMLElement>('#modelLabImportButton')?.click();
      }, { signal });
    }
  }

  /*
   * ── I CINQUE GRUPPI: TITOLO E CONTEGGIO ─────────────────────────────────────
   * Il mockup: `<div class="section-heading"><h2 id="group-…">Titolo</h2><span class="text-caption">9 CONTROLLI</span></div>`
   * con le righe SUBITO dopo — nessun occhiello, nessun paragrafo (misurato: i figli del primo
   * gruppo sono `.section-heading` + `.setting-row` × N).
   * ⛔ L'occhiello e il titolo VECCHI RESTANO NEL DOM e si nascondono con `hidden`: togliere
   *   dalla pagina i nodi su cui `static-copy.ts` localizza (`[data-settings-group="design"] >
   *   .talos-eyebrow`, `> h3`) spegnerebbe la traduzione di quelle stringhe — e il DOM è la
   *   memoria delle righe che queste card hanno oggi.
   * ⛔ Il PARAGRAFO INVECE RESTA VISIBILE: il mockup non ce l'ha, ma dice il vero («Preferenze di
   *   questo browser…», «Regola il movimento e quando sospenderlo…») ed è una cosa che il mockup
   *   non ha perché non ha i vincoli che abbiamo noi. Deviazione dichiarata, non dimenticata.
   * ⛔ `role="group"` + `aria-labelledby`: il mockup usa `<section>`, che qui sarebbe un'altra
   *   landmark dentro la pagina; il gruppo con un nome è la traduzione onesta.
   */
  const TITOLI = new Map(GRUPPI);
  function intesta(card: HTMLElement, gruppo: string) {
    const titolo = TITOLI.get(gruppo); if (!titolo) return;
    let testa = card.querySelector<HTMLElement>(':scope > [data-settings-group-head]');
    if (!testa) {
      testa = node('div', 'settings-group__head'); testa.dataset.settingsGroupHead = '';
      const nome = node('h3', 'settings-group__title'); nome.id = 'settings-group-' + gruppo; nome.dataset.settingsGroupTitle = '';
      const conteggio = node('span', 'settings-group__count'); conteggio.dataset.settingsGroupCount = '';
      testa.append(nome, conteggio); card.prepend(testa);
      for (const figlio of [...card.children]) {
        if (figlio === testa) continue;
        if (figlio.classList.contains('talos-eyebrow') || /^H[1-6]$/.test(figlio.tagName)) (figlio as HTMLElement).hidden = true;
      }
    }
    card.setAttribute('role', 'group'); card.setAttribute('aria-labelledby', 'settings-group-' + gruppo);
  }
  for (const [gruppo] of GRUPPI) {
    const card = main.querySelector<HTMLElement>('#setting-panel-appearance > [data-settings-group="' + gruppo + '"]');
    if (card) intesta(card, gruppo);
  }
  /*
   * ── IL QUINTO GRUPPO NON HA UNA CARD, E SE NE ACCORGE ──────────────────────
   * «Spazio di lettura» esiste nel contratto (`chat`: 1 campo, `chatFullWidthToggle`) ma la sua
   * preferenza vive nel pannello Chat, dove la corsia della chat l'ha portata. Il mockup, che
   * ha una lista sola, non conosce il problema.
   * ⛔ Non si duplica il controllo (sarebbe due posti che scrivono lo stesso dato) e non si
   *   cancella il gruppo (sarebbe un controllo che sparisce dal conteggio): la card DICE IL
   *   VERO — nomina il controllo con il titolo e l'aiuto DEL CONTRATTO e apre la sua porta.
   * ⛔ La porta è `data-settings-group-go`, non `data-settings-go`: quell'altro lo lega `app.js`
   *   una volta sola all'avvio, e un attributo che promette un comportamento che non c'è è
   *   peggio di un attributo che non c'è.
   */
  let cardChat = main.querySelector<HTMLElement>('#setting-panel-appearance > [data-settings-group="chat"]');
  if (!cardChat) {
    cardChat = node('div', 'talos-card talos-settings__section'); cardChat.dataset.settingsGroup = 'chat';
    const riga = node('div', 'talos-setting'); riga.dataset.settingsGroupField = 'chatFullWidthToggle';
    const info = node('div');
    const nomeCampo = node('p', 'talos-setting__label'); nomeCampo.dataset.settingsGroupFieldName = '';
    const aiutoCampo = node('p', 'talos-setting__help'); aiutoCampo.dataset.settingsGroupFieldHelp = '';
    info.append(nomeCampo, aiutoCampo);
    const vai = node('button', 'talos-button talos-button--secondary'); vai.type = 'button'; vai.dataset.settingsGroupGo = 'chat';
    vai.addEventListener('click', () => choose('chat'), { signal });
    riga.append(info, vai); cardChat.append(riga);
    main.querySelector<HTMLElement>('#setting-panel-appearance')?.append(cardChat);
  }
  intesta(cardChat, 'chat');

  /*
   * ⭐⭐ 18/09/2026 — IL CERCATORE DEL MOCKUP (FASE 1b), e il salto alla riga in un posto solo.
   * Il mockup ha il cercatore in SIDEBAR (`#open-settings-search` + `kbd` «Ctrl K») e i
   * risultati in una modale; l'app lo aveva solo come campo in alto. Qui il gesto del mockup
   * si aggiunge, e il campo in alto RESTA: due porte, nessuna funzione persa.
   *
   * ⛔ PERCHÉ `<dialog>` NATIVO E NON UNA MODALE NOSTRA. `showModal()` dà gratis quello che
   *   altrimenti si riscrive a mano e si sbaglia: il fuoco entra ed è contenuto, lo sfondo
   *   diventa inerte per gli screen reader, Esc chiude, e il fuoco TORNA a chi l'ha aperto.
   *   Fonte: W3C WCAG Technique H102 e CSS-Tricks "There is No Need to Trap Focus on a Dialog
   *   Element", letti il 18/09/2026 — e il progetto lo prevede già: il suo gestore dei veli
   *   tratta i `<dialog>` aperti da altri come ospiti legittimi (`manager.ts:46-48`).
   * ⛔ NON si aggiunge un trap di fuoco in JS (`over-trapping` impedisce di raggiungere la
   *   barra del browser) e NON si aggiunge `inert` a mano: lotterebbe col ritorno del fuoco.
   * ⛔ NIENTE `tabindex` sul `<dialog>`: il browser lo gestisce.
   * ⛔ IL TITOLO STA PRIMA DEL BOTTONE DI CHIUSURA, o `showModal()` dà il fuoco al primo
   *   focusabile e il dialogo si apre SCORRATO IN FONDO (W3C H102).
   * ⛔ Il click sullo sfondo NON è nativo: si ascolta `event.target === dialog`. E `closedby`
   *   non è Baseline (Safari non ce l'ha): per questo c'è un bottone di chiusura VISIBILE.
   * ⛔⛔ 023 passo 2 (owner 10/11/2026 21:47): la finestra e il suo bottone sono TOLTI — la nota sopra resta come storia. Il gesto del
   *   mockup (Ctrl K) porta ora il fuoco sul campo unico; `vaiAllaRiga` resta il solo salto, per Invio e per il clic sul risultato.
   */
  function vaiAllaRiga(entry: { id: string; section: SettingsSection; studio: boolean }) {
    restituisciOspiti();
    choose(entry.section);
    if (entry.studio) { options.openStudio(entry.id); return; }
    const row = q<HTMLElement>('[data-setting-row="' + entry.id + '"]');
    for (let ancestor: HTMLElement | null = row; ancestor; ancestor = ancestor.parentElement) if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    // a segmenti il fuoco va alla scelta accesa (il `select` vero è nascosto e non prende il fuoco)
    const control = row?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') || row?.querySelector<HTMLElement>('input,select:not([hidden]),textarea,button') || h2;
    screen.querySelector('[data-settings-hit]')?.removeAttribute('data-settings-hit');
    if (row) row.dataset.settingsHit = '';
    control.focus({ preventScroll: true }); control.scrollIntoView({ block: 'center', behavior: 'instant' });
  }

  /*
   * ⭐⭐ 023 passo 2 — IL RISULTATO PORTA IL SUO CONTROLLO (variante B, approvata dall'owner il 10/11/2026 21:47).
   * ⛔ Nessuna copia del valore: il risultato OSPITA il nodo vero del controllo della riga (`.settings-field-control`, con
   *   l'interruttore, la tendina o il cursore E il suo «↶»), spostato e poi rimesso al suo posto — la regola di casa «Reuses the
   *   actual input» di `creaSettingRow` (`components/impostazioni.js:24`). Gli ascoltatori che salvano restano attaccati, perché
   *   il nodo è lo stesso. Al posto del nodo, nella riga, resta un segnaposto nascosto: `restituisciOspiti()` lo rimpiazza col
   *   nodo a ogni nuovo disegno dei risultati, quando la ricerca si svuota, prima di un salto e allo smontaggio.
   * ⛔ Il nome del controllo nel risultato: la sua etichetta `for` resta nella riga nascosta, quindi mentre è ospite il controllo
   *   prende `aria-labelledby` dal nome del risultato, e lo rende com'era quando torna a casa.
   */
  type Ospite = { nodo: HTMLElement; segnaposto: HTMLElement; etichettati: Array<[HTMLElement, string | null]>; prestati: Array<[string, string | null]> };
  /** Ciò che il risultato presta al controllo ospitato — è una cella della griglia, col suo id per `aria-activedescendant` e la sua
   *  scelta — e che a casa torna com'era (ultimo giro: a casa una «cella» fuori da una griglia è un errore critico di axe). */
  const PRESTATI = ['role', 'id', 'aria-selected'];
  let ospiti: Ospite[] = [];
  function restituisciOspiti() {
    for (const { nodo, segnaposto, etichettati, prestati } of ospiti) {
      for (const [controllo, prima] of etichettati) { if (prima === null) controllo.removeAttribute('aria-labelledby'); else controllo.setAttribute('aria-labelledby', prima); }
      for (const [nome, prima] of prestati) { if (prima === null) nodo.removeAttribute(nome); else nodo.setAttribute(nome, prima); } // a casa non è più una cella della griglia
      if (segnaposto.isConnected) segnaposto.replaceWith(nodo); else nodo.remove();
    }
    ospiti = [];
  }
  function ospita(entry: { id: string; studio: boolean; kind: string }, nome: HTMLElement): HTMLElement | null {
    if (entry.kind !== 'field' || entry.studio) return null;
    const riga = q<HTMLElement>('[data-setting-row="' + entry.id + '"]');
    const nodo = riga?.querySelector<HTMLElement>('.settings-field-control');
    if (!riga || !nodo) return null;
    const segnaposto = node('span'); segnaposto.hidden = true; segnaposto.dataset.settingsHostedFrom = entry.id;
    nodo.replaceWith(segnaposto);
    const etichettati: Array<[HTMLElement, string | null]> = [];
    for (const controllo of nodo.querySelectorAll<HTMLElement>('input, select, textarea')) {
      etichettati.push([controllo, controllo.getAttribute('aria-labelledby')]); controllo.setAttribute('aria-labelledby', nome.id);
    }
    const prestati = PRESTATI.map((nome): [string, string | null] => [nome, nodo.getAttribute(nome)]); nodo.setAttribute('role', 'gridcell'); // ospite, è la seconda cella della riga
    ospiti.push({ nodo, segnaposto, etichettati, prestati });
    return nodo;
  }
  /** L'indice resta dietro questa sola funzione (pezzo B: il cambio di fonte sarà questa riga). */
  const risultati = (termine: string) => searchSettings(buildSettingsIndex(options.fields, options.studioIds, options.language(), options.translate), termine)
    .filter((voce) => sezioneVisibile(voce.section)); // una sezione «solo nell'app» non si trova nel browser
  let trovati: ReturnType<typeof risultati> = [];
  let attivo = 0;
  /* ⭐ ultimo giro (reperto 6 del controllore; W3C APG «Editable Combobox With Grid Popup», letta l'11/11): la cella scelta nella riga
     (0 = il testo, 1 = il controllo o la destinazione) e se le frecce laterali sono della griglia o del testo del campo. */
  let colonna = 0;
  let nellaGriglia = false;
  /** Un risultato: una riga della griglia, con la cella del testo (percorso, nome, aiuto) e — per un campo — la cella del controllo vero. */
  function opzioneRisultato(entry: (typeof trovati)[number], i: number) {
    const li = node('div', 'settings-result'); li.id = 'settingsResultRow-' + i; li.setAttribute('role', 'row'); li.dataset.settingsResult = entry.id;
    const testo = node('div', 'settings-result__text'); testo.id = 'settingsResult-' + i; testo.setAttribute('role', 'gridcell'); // la cella che il campo segna
    const nome = node('strong', 'settings-result__name', entry.label); nome.id = 'settingsResultName-' + i;
    testo.append(node('span', 'settings-result__path', entry.kind === 'section' ? tx('resultSection') : localText(SETTINGS_SECTIONS[entry.section].title, options.language())), nome);
    if (entry.description) testo.append(node('span', 'settings-result__help', entry.description));
    li.append(testo);
    const controllo = ospita(entry, nome);
    if (controllo) { controllo.id = 'settingsResultCell-' + i; li.append(controllo); }
    else { const meta = node('span', 'settings-result__destination', entry.studio ? tx('studio') : entry.kind === 'section' ? tx('resultOpen') : tx('resultGo')); meta.id = 'settingsResultCell-' + i; meta.setAttribute('role', 'gridcell'); li.append(meta); }
    li.addEventListener('click', (event) => {
      /* si sta cambiando il valore, non si salta. ⛔ 023 cura 1: TUTTO il controllo ospitato, non un elenco di tag — il cursore è uno
         `span role="slider"` (`calm-controls.js`) e il suo clic, prima, portava alla riga e chiudeva la ricerca. */
      if ((event.target as Element).closest('.settings-field-control, input, select, textarea, button, label, [role="radio"], [role="slider"]')) return;
      vaiAllaRiga(entry);
    });
    li.addEventListener('mousemove', () => { if (attivo !== i) { attivo = i; colonna = 0; segnaAttivo(); } });
    return li;
  }
  /** Le celle di una riga dei risultati: il testo, poi il controllo ospitato (o la destinazione). */
  const celleDi = (riga: Element | null | undefined) => (riga ? [...riga.children].filter((c) => c.getAttribute('role') === 'gridcell') as HTMLElement[] : []);
  function segnaAttivo() {
    const righe = [...resultList.children] as HTMLElement[];
    colonna = Math.min(colonna, Math.max(0, celleDi(righe[attivo]).length - 1));
    righe.forEach((li, i) => { li.classList.toggle('is-active', i === attivo); celleDi(li).forEach((c, j) => c.setAttribute('aria-selected', String(i === attivo && j === colonna))); });
    const scelto = righe[attivo];
    const cella = celleDi(scelto)[colonna];
    if (scelto && cella) { search!.setAttribute('aria-activedescendant', cella.id); scelto.scrollIntoView?.({ block: 'nearest' }); }
    else search!.removeAttribute('aria-activedescendant');
  }
  /*
   * ⛔ LA SCORCIATOIA È GLOBALE MA GUARDATA: Ctrl K e «/» non rubano il tasto a chi sta SCRIVENDO — il composer della chat è a un
   *   passo da qui. Fonte: le linee guida sulla command palette lette il 18/09/2026 («guard the global hotkey so it doesn't fire
   *   while the user is typing in an input/textarea/contenteditable»).
   * ⛔ CTRL K FUORI DALLE IMPOSTAZIONI resta alla palette dei COMANDI dell'app (`#veloComandi`), come prima: qui vale solo con lo
   *   schermo Impostazioni attivo. Dentro, porta il fuoco sul campo unico e ne seleziona il testo (anche dal campo stesso).
   */
  const scrive = (target: EventTarget | null) => {
    const el = target as HTMLElement | null; if (!el || !el.tagName) return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
  };
  const alCampo = () => { search!.focus({ preventScroll: true }); search!.select(); };
  /** Uno strato aperto sopra la pagina: il fuoco ci sta dentro, oppure uno strato fuori dalle Impostazioni si vede (la pagina tiene nel DOM
   *  anche gli strati chiusi, `hidden` o in un velo nascosto: contano solo quelli con una forma a schermo). */
  const STRATI_SOPRA = '[role="dialog"], [role="alertdialog"], [role="menu"]';
  const siVede = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const stratoApertoSopra = (bersaglio: Element | null) => Boolean(bersaglio?.closest?.(STRATI_SOPRA))
    || [...doc.querySelectorAll(STRATI_SOPRA)].some((el) => !screen.contains(el) && siVede(el));
  /** Metodo d'immissione (giapponese, cinese, coreano): il tasto è suo finché compone. `keyCode 229` per i motori senza `isComposing`. */
  const compone = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;
  /*
   * ⛔ 023 cura 1 (11/11/2026, reperto S3/R17 del controllore) — IN CATTURA, non in bolla. L'ascoltatore stava su `document` in bolla,
   *   come quello globale dell'app (`legacy/app.js`, `ROOT().addEventListener('keydown', …)` → `riconosci`, che rinuncia se
   *   `defaultPrevented`): vinceva solo se registrato PRIMA. Al primo montaggio sì; dopo un rimontaggio della vista («Ripristina tutto
   *   l'aspetto», import, ripristino) arrivava dopo, e Ctrl K apriva i comandi sopra le Impostazioni. In cattura passa sempre prima di
   *   ogni ascoltatore in bolla, qualunque sia l'ordine dei montaggi (DeepSeek fa lo stesso: `shortcuts/src/client/dom.ts:99`).
   * ⛔ Chi sta SCRIVENDO in un campo delle Impostazioni tiene il campo: la «/» si scrive, e Ctrl K non lo porta via e non apre i comandi
   *   sopra la pagina (reperto S2, preesistente). Un campo che scrive FUORI dalle Impostazioni (la palette dei comandi) resta suo.
   * ⛔ Uno strato sopra (finestra modale, palette dei comandi, tendina aperta) ha i suoi tasti: qui non si tocca niente.
   */
  doc.addEventListener('keydown', event => {
    if (!screen.classList.contains('active') || event.altKey || compone(event)) return;
    const ctrlK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
    const barra = event.key === '/' && !event.ctrlKey && !event.metaKey;
    if (!ctrlK && !barra) return;
    const bersaglio = event.target as Element | null;
    if (doc.querySelector('dialog:modal') || bersaglio?.closest?.('[aria-modal="true"], dialog[open], [data-calm-popup]')) return;
    /* la tendina ospitata APERTA tiene il fuoco sul suo bottone, non nel menu: senza questa riga «/» portava il fuoco al campo e
       lasciava il menu aperto, orfano (sonda dell'11/11). Ctrl K non apre nemmeno i comandi: si chiude prima la tendina con Esc. */
    if (bersaglio !== search && bersaglio?.closest?.('[aria-haspopup][aria-expanded="true"]')) { if (ctrlK) event.preventDefault(); return; }
    /* ⛔ ultimo giro (reperto 3 del controllore, nato nel passo 2): un pannello NON modale aperto sopra — le notifiche, un menu — tiene i
       suoi tasti come la tendina. «/» e Ctrl K portavano il fuoco al campo che sta SOTTO il pannello, e il pannello restava aperto: si
       scriveva in un campo che non si vede. Qui il tasto non agisce (Ctrl K non apre nemmeno i comandi); Esc chiude il pannello, e dopo
       il tasto torna a fare il suo. Come Codex, dove la vista aperta sopra prende il tasto e il campo sotto no
       (`codex-rs/tui/src/bottom_pane/mod.rs:933`). */
    /* 023 cura piccola (giudice v1477 e v1490): OGNI strato aperto sopra le Impostazioni, modale o no — le notifiche, il pannello del
       piano ChatGPT, il menu «⋯» di una conversazione nella barra — prende il tasto per primo, col fuoco dentro o tornato nella pagina.
       Una definizione sola (`stratoApertoSopra`), come Hermes (`OVERLAY_SURFACE`, `apps/desktop/src/lib/keybinds/combo.ts:265-269`) e
       Codex (`codex-rs/tui/src/bottom_pane/mod.rs:1933`). */
    if (stratoApertoSopra(bersaglio)) { if (ctrlK) event.preventDefault(); return; }
    if (event.target !== search && scrive(event.target)) {
      if (ctrlK && bersaglio && screen.contains(bersaglio)) event.preventDefault(); // resta a chi scrive, e i comandi non si aprono qui sopra
      return;
    }
    if (barra && event.target === search) return; // nel campo la «/» si scrive
    event.preventDefault(); alCampo();
  }, { signal, capture: true });
  search.addEventListener('keydown', event => {
    if (compone(event)) return; // l'Invio che conferma le lettere composte non apre la riga (reperto 7 del controllore)
    const cercando = Boolean(search.value.trim());
    if (cercando && trovati.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault(); attivo = (attivo + (event.key === 'ArrowDown' ? 1 : -1) + trovati.length) % trovati.length; segnaAttivo();
    } else if (cercando && trovati.length && (event.key === 'ArrowRight' || event.key === 'ArrowLeft') && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      /* ⭐ ultimo giro (W3C APG, griglia): Destra e Sinistra passano da una cella all'altra, e dall'ultima cella alla prima della riga dopo
         (all'indietro uguale). Finché nessuna cella è scelta le frecce laterali sono del testo; Destra col cursore in fondo, dove il testo
         non ha più dove andare, entra nella griglia, e Sinistra dalla prima cella della prima riga ne esce e torna a muovere il cursore. */
      const inFondo = search.selectionStart === search.value.length && search.selectionEnd === search.value.length;
      if (event.key === 'ArrowRight' ? !(nellaGriglia || inFondo) : !nellaGriglia) return;
      if (event.key === 'ArrowLeft' && attivo === 0 && colonna === 0) { nellaGriglia = false; return; }
      event.preventDefault(); nellaGriglia = true;
      const quante = (r: number) => celleDi(resultList.children[r]).length;
      if (event.key === 'ArrowRight') { if (colonna + 1 < quante(attivo)) colonna += 1; else { attivo = (attivo + 1) % trovati.length; colonna = 0; } }
      else if (colonna > 0) colonna -= 1;
      else { attivo = (attivo - 1 + trovati.length) % trovati.length; colonna = Math.max(0, quante(attivo) - 1); }
      segnaAttivo();
    } else if (cercando && event.key === 'Enter') {
      event.preventDefault(); const voce = trovati[attivo]; if (!voce) return;
      /* Invio sulla cella del controllo porta il fuoco nel controllo (la scelta accesa di un gruppo a segmenti, come `vaiAllaRiga`): la
         ricerca resta aperta. Sulla cella del testo o della destinazione Invio apre la riga, come prima. */
      const cella = colonna > 0 ? celleDi(resultList.children[attivo])[colonna] : null;
      const comando = cella?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') || cella?.querySelector<HTMLElement>('input:not([type="hidden"]):not([hidden]), select:not([hidden]), textarea, button, [role="slider"], [tabindex]:not([tabindex="-1"])');
      if (comando) { comando.focus({ preventScroll: true }); return; }
      vaiAllaRiga(voce);
    }
  }, { signal });
  /*
   * ⛔ LA BARRA SCENDE IN SIDEBAR (owner, 18/09/2026: «sposta la barra»): sopra l'elenco delle sezioni. È l'unico punto che decide
   *   dove vive. Sotto l'elenco, come nel bozzetto, la riga dei tasti (`p.tasti`): i tasti fra parentesi quadre del testo sono `kbd`.
   */
  nav.insertBefore(toolbar, list);
  const tasti = node('p', 'settings-keys'); tasti.dataset.settingsKeys = ''; nav.append(tasti);
  /*
   * ⛔ 023 cura 1 (11/11/2026, foto 1920×1080): la riga andava a capo fra [Esc] e «esce», e «esce» restava da sola sulla terza riga. Il
   *   tasto e la sua parola stanno insieme (spazio che non va a capo dopo un tasto), e il «·» resta attaccato alla parola prima: si va a
   *   capo solo DOPO un «·» o dentro una frase, mai fra un tasto e ciò che fa.
   */
  function scriviTasti() {
    const pezzi = tx('keysHint').split(/(\[[^\]]+\])/u).filter(Boolean);
    tasti.replaceChildren(...pezzi.map((pezzo, i) => {
      if (pezzo.startsWith('[')) return node('kbd', '', pezzo.slice(1, -1));
      const dopoUnTasto = i > 0 && pezzi[i - 1]!.startsWith('[');
      return doc.createTextNode((dopoUnTasto ? pezzo.replace(/^ /u, '\u00a0') : pezzo).replace(/ ·/gu, '\u00a0·'));
    }));
  }

  const restore = q<HTMLInputElement>('[data-workspace-restore]');
  if (restore && !restore.closest('.settings-field-control')) {
    const wrapper = node('div', 'settings-field-control'); restore.before(wrapper); wrapper.append(restore); restore.classList.add('talos-switch'); restore.setAttribute('role', 'switch');
  }
  // Five chat controls used to live under Appearance. Move the original nodes, not clones.
  const chat = q<HTMLElement>('#setting-panel-chat');
  if (chat) {
    let group = chat.querySelector<HTMLElement>('[data-settings-chat-controls]');
    if (!group) { group = node('section', 'talos-card talos-settings__section'); group.dataset.settingsChatControls = ''; group.append(node('h3'), node('p')); chat.prepend(group); }
    group.dataset.settingsCard = 'chat-read';
    for (const id of CHAT_FIELDS) { const row = q<HTMLElement>('[data-setting-row="' + id + '"]'); if (row) group.append(row); }
    /*
     * ⭐ 023 passo 2 (bozzetto approvato, punto 6 dei punti critici): «Come si apre Nuova sessione» sale nel PRIMO gruppo della
     *   sezione, «Sessioni nuove», e si sceglie a segmenti (Finestra · Cielo): un clic invece di quattro. Il nodo è lo stesso di prima.
     */
    let nuove = chat.querySelector<HTMLElement>('[data-settings-card="chat-new"]');
    if (!nuove) { nuove = node('section', 'talos-card talos-settings__section'); nuove.dataset.settingsCard = 'chat-new'; nuove.append(node('h3')); group.before(nuove); }
    const vistaNuova = q<HTMLElement>('[data-setting-row="newSessionViewSelect"]');
    if (vistaNuova) nuove.append(vistaNuova);
  }
  /*
   * ⭐ 023 passo 2 — LA SCELTA A SEGMENTI (bozzetto `segmentato`, righe 307-315; Hermes `DESIGN.md:261`, «SegmentedControl — the choice
   *   control for small mutually-exclusive sets»). Qui solo «Come si apre Nuova sessione», come chiede il brief.
   * ⛔ Il `select` vero RESTA nel DOM, nascosto: è la sorgente del valore e ha già i suoi ascoltatori che salvano. I segmenti sono radio
   *   (W3C APG «Radio Group»: frecce che spostano e scelgono, un solo tasto nel giro di Tab) e scrivono nel `select` col suo evento.
   * ⛔ Un valore cambiato da fuori senza evento (import, «Ripristina») si riallinea a ogni disegno della vista (`allineaSegmenti`).
   */
  const SEGMENTATI = ['newSessionViewSelect'];
  const segmenti: Array<() => void> = [];
  for (const id of SEGMENTATI) {
    const sorgente = q<HTMLSelectElement>('[data-setting-row="' + id + '"] select');
    if (!sorgente) continue;
    const vecchio = sorgente.previousElementSibling; if (vecchio?.matches('[data-settings-segmented]')) vecchio.remove(); // un rimontaggio non ne lascia due
    const etichetta = sorgente.labels?.[0]; if (etichetta && !etichetta.id) etichetta.id = 'settingsLabel-' + id;
    const gruppo = node('div', 'settings-segmented'); gruppo.dataset.settingsSegmented = id; gruppo.setAttribute('role', 'radiogroup');
    if (etichetta) gruppo.setAttribute('aria-labelledby', etichetta.id);
    const bottoni = [...sorgente.options].map((opzione) => {
      const b = node('button', 'settings-segmented__option', opzione.textContent || opzione.value); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.value = opzione.value;
      b.addEventListener('click', () => { if (sorgente.value !== opzione.value) { sorgente.value = opzione.value; sorgente.dispatchEvent(new Event('change', { bubbles: true })); } allinea(); }, { signal });
      return b;
    });
    const allinea = () => bottoni.forEach((b, i) => {
      b.textContent = sorgente.options[i]?.textContent || b.dataset.value || '';
      const su = b.dataset.value === sorgente.value; b.setAttribute('aria-checked', String(su)); b.tabIndex = su ? 0 : -1;
    });
    gruppo.addEventListener('keydown', (event) => {
      const passo = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[event.key]; if (!passo) return;
      const i = bottoni.indexOf(doc.activeElement as HTMLButtonElement); if (i < 0) return;
      event.preventDefault(); const prossimo = bottoni[(i + passo + bottoni.length) % bottoni.length]!; prossimo.focus(); prossimo.click();
    }, { signal });
    sorgente.addEventListener('change', allinea, { signal });
    gruppo.append(...bottoni); sorgente.before(gruppo); sorgente.hidden = true; sorgente.dataset.settingsSegmentedSource = '';
    allinea(); segmenti.push(allinea);
  }
  const allineaSegmenti = () => segmenti.forEach((allinea) => allinea());
  /* ══════════════════════════════════════════════════════════════════════════════
   * ⭐⭐ 18/09/2026 — LE OTTO SEZIONI NON DI QUESTA FASE, COL VOCABOLARIO DEL MOCKUP.
   *
   * Il mockup ha DUE sezioni vere (Aspetto e Laboratorio): le altre otto sono attenuate
   * (`disabled`, «Fuori dal lotto dimostrativo»). ⇒ Non si copia un disegno che non esiste: si
   *   porta il suo VOCABOLARIO sulle carte che l'app ha già — la carta con la sua testata
   *   (`.section-heading` = titolo + conteggio), la riga `.talos-setting` per ciò che si regola,
   *   la lista chiave/valore per ciò che è un fatto misurato, e le azioni in un posto solo
   *   (il `.settings-bottom` del mockup, che sta FUORI dalle carte).
   *
   * ⛔ PERCHÉ IL TITOLO VIENE SPOSTATO DENTRO LA TESTATA E NON CREATO DA ZERO.
   *   `static-copy.ts` sceglie i suoi bersagli per POSIZIONE (`#setting-panel-x > .talos-card >
   *   h3`), e con due carte in un pannello non sa distinguerle: misurato il 18/09/2026, la riga
   *   scritta per la carta dei FATTI di Strumenti finiva sulla carta della RICERCA, e le
   *   sostituiva il titolo («Origine della ricerca web») e la spiegazione vera con le sue. Le
   *   righe di `static-copy` per gli `> h3` di queste otto sezioni restano quindi INERTI — non
   *   possono più raggiungere un titolo che vive dentro la testata — e il testo lo porta questa
   *   tabella, in italiano E in inglese, con le stesse parole del prodotto.
   *
   * ⛔ LA SPIEGAZIONE INVECE RESTA DOVE STA, sotto la testata (`> p`): è la forma della sezione
   *   Aspetto, ed è la ragione per cui le righe `> p` di `static-copy` continuano a funzionare
   *   per Memoria, Costi, Privacy e Account. L'UNICA eccezione è la carta della ricerca, dove la
   *   spiegazione entra nella testata (`data-settings-card-head-copy`): è l'unico pannello con
   *   DUE carte, e senza quello spostamento la riga 16 di `static-copy` la colpirebbe ancora.
   *
   * ⛔ IL CONTEGGIO CONTA LE RIGHE, NON SI SCRIVE: sono i `.talos-setting` della carta, gli
   *   stessi che il mockup conta («9 CONTROLLI»). Una carta di soli fatti non lo porta, e non
   *   porta nemmeno uno zero: «0 controlli» non è un'informazione.
   * ══════════════════════════════════════════════════════════════════════════════ */
  function testataCarta(card: HTMLElement, chiave: string) {
    let testa = card.querySelector<HTMLElement>(':scope > [data-settings-group-head]');
    if (testa) return testa;
    testa = node('div', 'settings-group__head'); testa.dataset.settingsGroupHead = '';
    const titolo = card.querySelector<HTMLElement>(':scope > h1, :scope > h2, :scope > h3, :scope > h4') ?? node('h3');
    titolo.classList.add('settings-group__title'); titolo.id = 'settings-group-' + chiave; titolo.dataset.settingsGroupTitle = chiave;
    const conteggio = node('span', 'settings-group__count'); conteggio.dataset.settingsGroupCount = ''; conteggio.hidden = true;
    const descrizione = card.hasAttribute('data-settings-card-head-copy') ? card.querySelector<HTMLElement>(':scope > p') : null;
    if (descrizione) { const copia = node('div', 'settings-group__copy'); copia.append(titolo, descrizione); testa.append(copia); }
    else testa.append(titolo);
    testa.append(conteggio); card.prepend(testa);
    card.setAttribute('role', 'group'); card.setAttribute('aria-labelledby', titolo.id);
    return testa;
  }
  for (const card of main.querySelectorAll<HTMLElement>('[data-settings-card]')) {
    const chiave = card.dataset.settingsCard; if (chiave) testataCarta(card, chiave);
  }
  /*
   * ── I FATTI IN LISTA: LA CHIAVE A SINISTRA, IL VALORE A DESTRA ────────────────
   * ⛔ 23/09/2026 — `#settingsProvidersList` NON c'è più: la sezione «Provider e accessi» è tolta
   *   del tutto (decisione owner) e lo stato dei fornitori vive nelle card della scheda «Provider»
   *   del laboratorio. Resta la lista della privacy; il resto di questa nota vale per lei.
   * `#settingsPrivacyList` (le preferenze salvate in
   * questo browser) è un fatto misurato, e la sua forma è GIÀ chiave/valore: `<li>` con un nome
   * e il suo stato. Il vocabolario del mockup è `.talos-kv` (`dt`/`dd`, o `__k`/`__v`), e la
   * traduzione non tocca chi la produce: `app.js` (`renderSettingsRiepiloghi`) la RISCRIVE a ogni
   * cambio di sezione, quindi si veste qui e si riveste con un osservatore — non si riscrive
   * il produttore, che è di un'altra corsia.
   * ⛔ Il nodo resta un `<li>`: i lettori di lista e `settings-fatti-reali.spec.mjs` leggono
   *   `#settingsPrivacyList li`, e cambiarne il tag sarebbe una
   *   funzione persa per un vestito guadagnato.
   * ⛔ Le righe che NON hanno la forma non si vestono: il messaggio di lista vuota («Nessuna
   *   preferenza TALOS salvata…») è una frase, non una coppia, e resta com'è. Dal 04/11 le righe dei dati locali sono due `span`: le dice `data-dato-locale` (FORME-02), e il « · » davanti alla grandezza, che separava i due testi in fila, si toglie.
   */
  function vesteFatti(lista: Element | null) {
    if (!lista) return;
    for (const riga of [...lista.children]) {
      if (!(riga instanceof HTMLElement) || riga.children.length !== 2) continue;
      const [chiave, valore] = [...riga.children] as HTMLElement[];
      if (!chiave || !valore || (!riga.hasAttribute('data-dato-locale') && chiave.tagName !== 'STRONG' && chiave.tagName !== 'CODE')) continue;
      riga.classList.add('talos-kv'); chiave.classList.add('talos-kv__k'); valore.classList.add('talos-kv__v'); if (/^\s*·/u.test(valore.textContent ?? '')) valore.textContent = (valore.textContent ?? '').replace(/^\s*·\s*/u, '');
    }
  }
  const listeFatti = [q<HTMLElement>('#settingsPrivacyList')];
  listeFatti.forEach(vesteFatti);
  const osservaFatti = new MutationObserver(() => listeFatti.forEach(vesteFatti));
  for (const lista of listeFatti) if (lista) osservaFatti.observe(lista, { childList: true });
  raccogliAnimazioniAvanzate(q<HTMLElement>('[data-settings-group="animazioni"]'), node);
  const posto = creaPostoCreazioni({ list, mobile, screen, choose: id => choose(id), select: id => select(id),
    entra: () => { search!.value = ''; restituisciOspiti(); sincronizzaAnteprima(null); } }), estensioneCreazioni = (nuova?: EstensioneCreazioni) => { posto.monta(nuova); creazioni = posto.attuale(); }; let creazioni = posto.attuale();
  function choose(id: string) { search!.value = ''; options.chooseSection(id); }
  function select(id: string, preserveSearch = false) {
    if (posto.seleziona(id)) return;
    selected = Object.hasOwn(SETTINGS_SECTIONS, id) ? id as SettingsSection : 'appearance'; screen.dataset.settingsSection = selected;
    if (!preserveSearch) search!.value = '';
    render();
  }
  /*
   * ⭐ 023 cura 1 (11/11/2026, reperto ALTO 2 del controllore: Lingua cambiata DAL risultato → fuoco sul `BODY` 9 volte su 10). Il
   *   ridisegno rimette a casa i controlli ospitati e li ospita di nuovo: spostare il nodo che ha il fuoco lo fa cadere sul `BODY`, e chi
   *   usa la tastiera o il lettore di schermo si ritrova in cima alla pagina senza saperlo. Si ricorda chi lo aveva e lo si rimette:
   *   sullo stesso controllo se è di nuovo nei risultati, altrimenti sul campo (la ricerca è il posto da cui si era partiti).
   */
  function render() {
    if (posto.attuale() && screen.dataset.settingsSection === 'creazioni') return;
    const fuoco = doc.activeElement instanceof HTMLElement && resultList.contains(doc.activeElement) ? doc.activeElement : null;
    disegna();
    if (!fuoco || doc.activeElement === fuoco) return;
    if (fuoco.isConnected && resultList.contains(fuoco)) fuoco.focus({ preventScroll: true });
    else if (screen.classList.contains('active')) search!.focus({ preventScroll: true });
  }
  function disegna() {
    localizeSettingsCopy(screen, options.language());
    const searching = Boolean(search!.value.trim());
    posto.attuale()?.cerca(search!.value);
    for (const [id, button] of buttons) aggiornaScheda(button, id === selected, searching);
    if (mobile.value !== selected) mobile.value = selected;
    impostaNascosto(clear, !searching);
    for (const panel of panels()) impostaNascosto(panel, searching || panel.dataset.settingsPanel !== selected);
    // La colonna dell'anteprima esiste solo dove il mockup la mette, e sparisce altrove —
    // anche durante una ricerca, che sostituisce la vista.
    sincronizzaAnteprima(searching ? null : selected);
    impostaNascosto(heading, searching); impostaNascosto(results, !searching); impostaNascosto(breadcrumb, searching);
    /* ⭐ 18/09/2026 — CHI SI VEDE, PER SEZIONE. La banda e la pastiglia sono dell'Aspetto,
       «Aggiungi modello» è del Laboratorio: ognuna sparisce dove non è la sua sezione, invece
       di restare appesa in tutte e nove le altre. */
    impostaNascosto(banda, searching || selected !== 'appearance');
    impostaNascosto(pastiglia, selected !== 'appearance');
    impostaNascosto(resetAppearance, selected !== 'appearance' || !options.resetAppearance);
    resetAppearance.textContent = tx('resetAppearance');
    impostaNascosto(aggiungi, selected !== 'models');
    const metadata = SETTINGS_SECTIONS[selected];
    h2.textContent = localText(metadata.title, options.language()); description.textContent = localText(metadata.description, options.language()); scope.textContent = localText(metadata.scope, options.language());
    /*
     * ⛔ UNA PASTIGLIA SOLA IN ASPETTO — owner, 18/09/2026: «una sola, quella del mockup».
     *   La pastiglia dei due numeri si vede solo qui (`pastiglia.hidden = selected !== 'appearance'`,
     *   riga 611), quindi lo **scope** — «Questo profilo», che dice a cosa si applica la
     *   preferenza — si nasconde **solo qui**, simmetricamente.
     * ⛔ E NON SI PERDE NIENTE: nelle altre **nove** sezioni lo scope resta dov'è, perché lì il
     *   mockup non ha niente da mostrare e non c'è nessuna pastiglia con cui litigare. Nella
     *   stessa testata le due pastiglie erano l'una accanto all'altra, e il mockup ne ha una.
     */
    impostaNascosto(scope, selected === 'appearance');
    crumbNow.textContent = localText(metadata.title, options.language());
    /* L'eyebrow c'e' solo dove il mockup ce l'ha (Aspetto, Laboratorio): per le altre otto
       sezioni resta nascosto, invece di mostrare una parola inventata per simmetria. */
    eyebrow.textContent = metadata.eyebrow ? localText(metadata.eyebrow, options.language()) : '';
    impostaNascosto(eyebrow, !metadata.eyebrow);
    impostaNascosto(cercaTasto, searching); allineaSegmenti();
    // ⛔ I controlli ospiti tornano a casa PRIMA di svuotare l'elenco: un nodo spostato dentro un `li` tolto sparirebbe con lui.
    restituisciOspiti();
    search!.setAttribute('aria-expanded', String(searching));
    if (!searching) { trovati = []; resultList.replaceChildren(); status.textContent = ''; search!.removeAttribute('aria-activedescendant'); return; }
    const matches = trovati = risultati(search!.value);
    attivo = Math.min(attivo, Math.max(0, matches.length - 1));
    status.hidden = false; status.textContent = options.language() === 'en' ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}` : `${matches.length} ${matches.length === 1 ? 'risultato' : 'risultati'}`;
    noResults.hidden = matches.length > 0; resultList.hidden = matches.length === 0;
    /* Una sola fabbrica di risultati: la logica di salto sta in `vaiAllaRiga`, non duplicata in due gestori. */
    resultList.replaceChildren(...matches.map((entry, i) => opzioneRisultato(entry, i)));
    segnaAttivo();
  }
  function refresh() {
    title.textContent = tx('title'); subtitle.textContent = tx('subtitle'); searchName.textContent = tx('search'); search!.setAttribute('aria-label', tx('search')); search!.placeholder = tx('search'); // il segnaposto del bozzetto: «Cerca un’impostazione»
    // La regione di ricerca porta il suo nome: è quella che si sente nell'elenco dei landmark.
    toolbar.setAttribute('aria-label', tx('search'));
    // ⛔ `aria-label` e NON `textContent`: il bottone ora è una × dentro il campo, e scrivergli
    //    dentro il testo cancellerebbe l'icona (oltre a lasciarlo senza nome accessibile).
    clear.setAttribute('aria-label', tx('clear')); clear.title = tx('clear');
    crumbWhere.textContent = tx('title'); mobileLabel.textContent = tx('mobile'); mobile.setAttribute('aria-label', tx('mobile')); list.setAttribute('aria-label', tx('sections')); nav!.setAttribute('aria-label', tx('sections'));
    groups.forEach((g, i) => { g.textContent = tx(i === 0 ? 'behaviour' : 'infrastructure'); });
    for (const [id, button] of buttons) { button.querySelector('span')!.textContent = localText(SETTINGS_SECTIONS[id].title, options.language()); const option = mobile.querySelector('option[value="' + id + '"]'); if (option) option.textContent = button.textContent; }
    for (const field of options.fields) { const help = q<HTMLElement>('[data-setting-help="' + field.id + '"]'); if (help && FIELD_HELP[field.id]) help.textContent = localText(FIELD_HELP[field.id]!, options.language()); }
    resultTitle.textContent = tx('results'); results.setAttribute('aria-label', tx('results')); emptyTitle.textContent = tx('empty'); emptyHelp.textContent = tx('emptyHelp');
    // 023 passo 2: il glifo della scorciatoia nel campo unico, l'elenco dei risultati col suo nome, la riga dei tasti.
    cercaTasto.textContent = tx('shortcut'); resultList.setAttribute('aria-label', tx('results')); scriviTasti();
    if (!save.dataset.state) save.textContent = tx('appearanceAuto'); else save.textContent = tx(save.dataset.state === 'saved' ? 'saved' : 'unsaved');
    const chatGroup = q<HTMLElement>('[data-settings-chat-controls]'); if (chatGroup) { chatGroup.querySelector('p')!.textContent = tx('chatHelp'); }
    /*
     * ⛔ LA PORTA VERSO L'ASPETTO NON STA PIÙ DENTRO LA CARTA DEI FATTI: il 18/09/2026 è scesa
     *   nella banda delle azioni in fondo al pannello, dove il mockup tiene il suo
     *   `.settings-bottom` — «le azioni in un posto solo, non sparse fra le carte». Il suo testo
     *   si cerca quindi nel PANNELLO, non più dentro la card: cercandolo ancora lì il bottone
     *   resterebbe in italiano anche in inglese, che è una traduzione persa in silenzio.
     */
    const sessionCard = q<HTMLElement>('#settingsChatFacts')?.closest<HTMLElement>('.talos-settings__section');
    if (sessionCard) { const note = sessionCard.querySelector(':scope > p'); if (note) note.textContent = tx('currentSessionHelp'); }
    const vaiAspetto = q<HTMLElement>('#setting-panel-chat [data-settings-go="appearance"]'); if (vaiAspetto) vaiAspetto.textContent = tx('appearanceLink');
    /* ⭐⭐ 18/09/2026 — LE TESTATE DELLE OTTO SEZIONI: titolo dal contratto di questa vista, e
       conteggio CONTATO sulle righe che la carta ha davvero in quel momento. */
    for (const [chiave, titolo] of TESTATE_CARTA) {
      const card = q<HTMLElement>('[data-settings-card="' + chiave + '"]'); if (!card) continue;
      const nome = card.querySelector<HTMLElement>('[data-settings-group-title="' + chiave + '"]');
      if (nome) nome.textContent = localText(titolo, options.language());
      const conteggio = card.querySelector<HTMLElement>('[data-settings-group-count]'); if (!conteggio) continue;
      const quanti = card.querySelectorAll('[data-setting-row]').length;
      conteggio.hidden = quanti === 0;
      conteggio.textContent = quanti ? `${quanti} ${quanti === 1 ? tx('groupCountOne') : tx('groupCount')}` : '';
    }
    const summary = q<HTMLElement>('[data-settings-advanced] > summary'); if (summary) { summary.querySelector('span')!.textContent = tx('advanced'); summary.querySelector('small')!.textContent = tx('advancedHelp'); }
    /* ⭐⭐ 18/09/2026 — LA STRUTTURA DELL'ASPETTO: banda, pastiglia, gruppi, e la modale.
       ⛔ I nodi si cercano NEL DOM e non si tengono in una variabile: al rimontaggio le card e i
         gruppi sono gli stessi nodi di prima, e `createSettingsView` non li ricrea — un
         riferimento catturato al primo montaggio punterebbe a elementi staccati. */
    bandaOcchiello.textContent = tx('bandEyebrow'); bandaAiuto.textContent = tx('bandHelp');
    bandaEtichetta.textContent = tx('bandOpen'); bandaNome.textContent = nomeTema();
    const temi = etichetteTema.length;
    pastigliaTesto.textContent = temi
      ? `${options.fields.length} ${tx('badgeControls')} · ${temi} ${tx('badgeThemes')}`
      : `${options.fields.length} ${tx('badgeControls')}`;
    aggiungiEtichetta.textContent = tx('addModel');
    for (const [gruppo, titolo] of GRUPPI) {
      const card = main.querySelector<HTMLElement>('#setting-panel-appearance > [data-settings-group="' + gruppo + '"]');
      const nome = card?.querySelector<HTMLElement>('[data-settings-group-title]');
      if (nome) nome.textContent = localText(titolo, options.language());
      const conteggio = card?.querySelector<HTMLElement>('[data-settings-group-count]');
      if (conteggio) { const quanti = contaGruppo(gruppo); conteggio.textContent = `${quanti} ${quanti === 1 ? tx('groupCountOne') : tx('groupCount')}`; }
    }
    /* Il gruppo che non ha una card nomina il SUO controllo con le parole del contratto. */
    const campoChat = campoDi('chatFullWidthToggle');
    const nomeCampo = q<HTMLElement>('[data-settings-group-field-name]');
    if (nomeCampo && campoChat) nomeCampo.textContent = options.translate(campoChat.titolo);
    const aiutoCampo = q<HTMLElement>('[data-settings-group-field-help]');
    const aiutoChat = campoChat ? FIELD_HELP[campoChat.id] : undefined;
    if (aiutoCampo && aiutoChat) aiutoCampo.textContent = localText(aiutoChat, options.language());
    const vaiChat = q<HTMLElement>('[data-settings-group-go="chat"]'); if (vaiChat) vaiChat.textContent = tx('readSpaceGo');
    /* Le parole della modale: una volta sola, qui — il markup è statico e non porta testo. */
    const occhielloModale = SETTINGS_SECTIONS.models.eyebrow;
    const modaleOcchiello = modale?.querySelector<HTMLElement>('[data-settings-add-eyebrow]');
    if (modaleOcchiello && occhielloModale) modaleOcchiello.textContent = localText(occhielloModale, options.language());
    const testiModale: ReadonlyArray<readonly [string, keyof typeof words]> = [
      ['[data-settings-add-title]', 'addModelTitle'], ['[data-settings-add-intro]', 'addModelIntro'],
      ['[data-settings-add-file]', 'addModelFile'], ['[data-settings-add-file-help]', 'addModelFileHelp'], ['[data-settings-add-file-go]', 'addModelFileGo'],
      ['[data-settings-add-hf]', 'addModelHf'], ['[data-settings-add-hf-help]', 'addModelHfHelp'], ['[data-settings-add-hf-go]', 'addModelHfGo'],
    ];
    for (const [selettore, chiave] of testiModale) { const nodo = q<HTMLElement>(selettore); if (nodo) nodo.textContent = tx(chiave); }
    const chiudiModale = modale?.querySelector<HTMLElement>('[data-settings-add-close]');
    if (chiudiModale) { chiudiModale.setAttribute('aria-label', tx('addModelClose')); chiudiModale.title = tx('addModelClose'); }
    localizeSettingsCopy(screen, options.language());
    render();
  }
  mobile.addEventListener('change', () => choose(mobile.value as SettingsSection), { signal });
  search.addEventListener('input', () => { attivo = 0; colonna = 0; nellaGriglia = false; render(); }, { signal });
  search.addEventListener('keydown', event => { if (event.key === 'Escape' && search.value && !compone(event)) { event.stopPropagation(); search.value = ''; render(); } }, { signal });
  /*
   * ⭐ 023 cura 1 (reperto 6 del controllore): Esc col fuoco DENTRO un controllo ospitato fa ciò che dice la riga dei tasti («Esc esce»):
   *   svuota la ricerca, i controlli tornano a casa e il fuoco torna al campo. Con la tendina aperta Esc è suo e chiude solo lei
   *   (`calm-controls.js` lo ferma in cattura): lo strato più interno per primo (W3C APG).
   */
  resultList.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !search.value || compone(event)) return;
    event.preventDefault(); event.stopPropagation(); search.value = ''; render(); search.focus({ preventScroll: true });
  }, { signal });
  clear.addEventListener('click', () => { search.value = ''; render(); search.focus(); }, { signal });
  list.addEventListener('keydown', event => {
    const target = (event.target as Element).closest<HTMLButtonElement>('[data-settings-tab]'); if (!target) return;
    const order = [...buttons.values(), ...(creazioni ? [creazioni.tab] : [])], i = order.indexOf(target);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? order.length - 1 : event.key === 'ArrowDown' ? (i + 1) % order.length : event.key === 'ArrowUp' ? (i - 1 + order.length) % order.length : -1;
    if (next < 0) return; event.preventDefault(); order[next]!.focus(); choose(order[next]!.dataset.settingsTab as SettingsSection);
  }, { signal });
  doc.addEventListener('talos:settings-persisted', event => {
    const saved = (event as CustomEvent<{ saved: boolean }>).detail?.saved === true;
    save.dataset.state = saved ? 'saved' : 'unsaved'; save.setAttribute('role', saved ? 'status' : 'alert'); save.textContent = tx(saved ? 'saved' : 'unsaved');
  }, { signal });
  search.value = previousQuery; refresh();
  return {
    select, refresh, estensioneCreazioni,
    dispose: () => {
      estensioneCreazioni();
      osservaTema.disconnect(); osservaFatti.disconnect(); controller.abort();
      /* ⛔ B3 (09/10/2026, review di «talos desktop») — la classe della modale la toglie il `close` delle due finestre, ma quegli
         ascoltatori muoiono con `controller.abort()`: smontata la vista con una finestra aperta, la radice restava
         `overflow: hidden` per sempre (la vecchia regola `:has()` non poteva incastrarsi). Le finestre di QUESTA vista si
         chiudono qui, e la classe si ricalcola dal DOM. */
      restituisciOspiti(); // un controllo ospite torna nella sua riga prima che il telaio sia rimontato
      const aggiuntaAperta = q<HTMLDialogElement>('#settingsAddModel');
      if (aggiuntaAperta?.open) aggiuntaAperta.close();
      segnaModaleImpostazioni(doc);
      /*
       * ⛔⛔ 20/09/2026 — E L'ANTEPRIMA VA FERMATA, non solo gli osservatori.
       *
       * `impostazioni.js:95` chiama `dispose()` a OGNI rimontaggio, quindi questa è la porta da cui
       * il giro vecchio deve uscire. Fermava due osservatori e abortiva il controller, e
       * `anteprimaTema` restava vivo: canvas, `requestAnimationFrame`, i suoi due osservatori e
       * l'ascoltatore del movimento ridotto — esattamente ciò che `ferma()` disfa
       * (`anteprima-tema.js:462-471`).
       * ⇒ Con la chiusura del telaio qui sopra, l'`aside` è lo STESSO a ogni rimontaggio: senza
       *   questa riga la colonna vecchia resterebbe lì e la nuova le si impilerebbe sopra.
       * ⛔ `ferma()` e non una rimozione a mano: è la funzione del modulo che spegne il giro E
       *   stacca il canvas E toglie la colonna, ed è per questo che esiste.
       */
      anteprimaTema?.ferma(); anteprimaTema = null;
    },
  };
}
