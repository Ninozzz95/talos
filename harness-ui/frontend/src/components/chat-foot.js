import { t, tn, linguaCorrenteDiT } from './lingua.js';
import { CHIAVE_COORDINAZIONE } from './coordinazione.js';
import { consumoComplessivo } from './consumo-sessione.js';

/*
 * ChatFooter — il piede della chat, come nel mockup: la striscia di stato del
 * giro in corso, la coda, il composer con i suoi chip, la barra di stato.
 *
 * Sesto componente della Fase 2. Il markup resta quello del template (il
 * monolite lo trova per id e data-*: #composerForm, #composerInput,
 * #composerResizeHandle, #capabilityBtn, #stopRunButton, [data-open-sheet],
 * [data-runtime-*], .stop-run): questo modulo lo AGGIORNA dai dati.
 *
 * ⛔ Regola dell'owner (05/09): niente sotto l'originale. Il composer originale
 * ha: maniglia di ridimensionamento con misura ricordata
 * (`talos-harness-composer-size-v1`), microfono, «aggiungi contesto», chip del
 * modello, chip del permesso, chip dell'ambiente (qui vive nella colonna dei
 * dettagli), «Ferma» mentre un giro corre, invio, barra con token ·
 * giri · cache · velocità. Tutto è nel mockup esteso; qui i testi sono DATI:
 * il giro corrente, l'uso, il permesso con il suo nome umano, il tema.
 *
 * Ricerca 05/09/2026: la maniglia di ridimensionamento con misura ricordata in
 * localStorage e tastiera (frecce) è il pattern del componente «resize handle»
 * fra fratelli flex (glama.ai backlog-mcp viewer/components/resize-handle.ts);
 * il `<textarea>` nativo conserva `resize` (MDN textarea) ma qui la maniglia è
 * unica e a doppio verso, come nell'originale (`setupComposerResize`).
 */

/*
 * Il nome umano dei permessi (H22: mai il nome tecnico a schermo).
 * ⛔ 07/9 — era la QUARTA mappa della stessa cosa, e diceva «Sola lettura»/«Su richiesta»/
 * «Scrittura nel workspace»/«Accesso completo» dove il foglio Permessi, la modale «Nuova sessione»
 * e l'intro dicevano tre serie ancora diverse: quattro nomi per quattro politiche, cioe' sedici
 * modi di chiamare quattro cose. Ora è una VISTA dell'unica mappa (`politiche.js`).
 */
import { POLITICHE } from './politiche.js';
import { glifoFornitore } from './loghi-fornitori.js'; // 28/10/2026: il logo della via d'accesso nella pillola del modello
/** Il separatore dei decimali nella lingua corrente: virgola in italiano, punto in inglese (il numero resta quello di `toFixed`). */
const conSeparatoreDecimale = (testo) => (linguaCorrenteDiT() === 'en' ? testo : testo.replace('.', ','));
const CHIAVI_PERMESSO = {"Read only":"chat.foot.permission.readOnly","Workspace write":"chat.foot.permission.workspaceWrite","On request":"chat.foot.permission.onRequest","Full access":"chat.foot.permission.fullAccess"};
export const NOME_PERMESSO = Object.freeze(Object.defineProperties({}, Object.fromEntries(POLITICHE.map((p) => [p.valore, { enumerable: true, get: () => t(CHIAVI_PERMESSO[p.valore]) }]))));

/*
 * ⛔ LINGUA-5 (08/10/2026, bugfixer; visto dal peer): `'Research'` è una parola del contratto che la persona non sceglie (la danno
 *   le sessioni della Ricerca approfondita: tutto negato come «Read only» tranne il deposito dei risultati), quindi non sta in
 *   `POLITICHE` — e `etichettaPermesso` la restituiva cruda, in inglese anche nell'interfaccia italiana (C2: il perché della carta
 *   di una figlia di ricerca). Ha il suo nome, come le altre quattro.
 */
const CHIAVI_PERMESSO_NON_SCEGLIBILI = Object.freeze({ Research: 'chat.foot.permission.research' });
export function etichettaPermesso(permesso) {
  if (NOME_PERMESSO[permesso]) return NOME_PERMESSO[permesso];
  if (Object.hasOwn(CHIAVI_PERMESSO_NON_SCEGLIBILI, permesso)) return t(CHIAVI_PERMESSO_NON_SCEGLIBILI[permesso]);
  return typeof permesso === 'string' && permesso.trim() ? permesso : t('chat.foot.permission.notSelected');
}

/*
 * ⛔ 06/9, misurato dal vivo (prova T04, sessione 84866d85): una sessione creata scegliendo
 * «Accesso completo» è partita con `scrivi:'chiedi'` e `shell:'chiedi'` addosso — due cancelli
 * chiusi in una prova PRECEDENTE, che il server ricorda e riapplica a ogni sessione nuova. La
 * pillola diceva solo «Accesso completo»: chi guardava non aveva nessun modo di saperlo, e ha
 * visto arrivare richieste di approvazione che il permesso scelto non prometteva.
 * Decisione B11 («pillola del permesso col colore del rischio»): la pillola dice lo stato VERO,
 * eccezioni comprese. Funzione pura, così la si prova senza DOM.
 */
/*
 * C2b «Coordinazione» (08/10/2026): la sua chiave vive nella stessa mappa (`delega_sottotask`), ma non è un'eccezione «per
 *   attrezzo»: nel velo ha la sua sezione, e fra le eccezioni non c'è. Contarla qui farebbe dire «1 eccezione» a una pillola che,
 *   aperta, non ne mostra nessuna.
 */
const regolePerAttrezzo = (permessiPerAttrezzo) => (permessiPerAttrezzo && typeof permessiPerAttrezzo === 'object'
  ? Object.entries(permessiPerAttrezzo).filter(([attrezzo, valore]) => valore && attrezzo !== CHIAVE_COORDINAZIONE) : []);

export function etichettaPermessoConEccezioni(permesso, permessiPerAttrezzo) {
  const base = etichettaPermesso(permesso);
  const regole = regolePerAttrezzo(permessiPerAttrezzo);
  if (regole.length === 0) return base;
  return tn('chat.foot.permission.exceptionsOne', 'chat.foot.permission.exceptionsMany', regole.length, { base });
}

/*
 * ⭐ C1 (owner 10/10/2026, AskUserQuestion «Elenco corto, come Cline») — IL CHIP DICE COSA PASSA SENZA CHIEDERE.
 *   Prima diceva il nome della politica più il numero delle eccezioni («Scrive nel progetto · 1 eccezione»): chi lo guardava
 *   doveva sapere che cosa la politica concede e aprire la modale per sapere quali fossero le eccezioni. Cline scrive invece
 *   «Auto-approve:» e i nomi corti di ciò che passa da solo, «None» se niente (`apps/vscode/webview-ui/src/components/chat/
 *   auto-approve-menu/AutoApproveBar.tsx:18-58`, clone del 23/09). Si porta la forma; i dati sono i nostri.
 * ⛔ Il calcolo è quello del cancello, non un'opinione:
 *   - un `sempre` per attrezzo passa (anche con «Solo lettura»: in `verificaPermessoScrittura` il suo ramo viene prima);
 *   - `chiedi` e `nega` no;
 *   - senza scelta decide il livello, con la stessa tabella del server (`CONCESSI_DA_SOLO`, `src/permessi-catena.mjs`):
 *     «Accesso pieno» e «Scrive nel progetto» lasciano passare tutto, le altre niente.
 *   I gruppi sono i sei attrezzi che hanno un permesso proprio (`ATTREZZI_CON_PERMESSO_PER_ATTREZZO`, `src/config.mjs`);
 *   `chat-foot.test.mjs` li confronta con quell'elenco e con la tabella, così un attrezzo nuovo o un livello cambiato fanno rosso.
 *   Un «Per questa sessione» dato da una carta è un `sempre` nella stessa mappa: entra da solo.
 * ⛔ Un gruppo si nomina se ALMENO UNO dei suoi attrezzi passa: davanti a «comandi» a metà è più onesto dire che qualcosa passa
 *   che tacerlo. Il dettaglio sta nel suggerimento, insieme a ciò che chiede SEMPRE comunque (i segreti, le scritture fuori dal
 *   progetto con «Scrive nel progetto», le azioni dopo un contenuto sospetto).
 */
export const GRUPPI_SENZA_CHIEDERE = Object.freeze([
  Object.freeze({ chiave: 'files', attrezzi: Object.freeze(['scrivi', 'file_edit']) }),
  Object.freeze({ chiave: 'commands', attrezzi: Object.freeze(['shell', 'prova']) }),
  Object.freeze({ chiave: 'documents', attrezzi: Object.freeze(['document_create', 'generate_image']) }),
]);
/* La politica che la persona sceglie → il livello che il kernel applica (`session-registry.mjs`, `livelloDaPermessi`). */
export const LIVELLO_DELLA_POLITICA = Object.freeze({
  'Read only': 'lettura', 'Workspace write': 'scrittura-progetto', 'On request': 'su-richiesta', 'Full access': 'accesso-pieno', Research: 'ricerca',
});
/* La copia di `CONCESSI_DA_SOLO` (`src/permessi-catena.mjs`), riga per riga: un livello senza riga non concede niente. La prova
   CHIP-PERMESSI-06 la confronta con quella del server per ogni livello e ognuno dei sei attrezzi. */
const TUTTI = 'tutti';
export const CONCESSI_DAL_LIVELLO = Object.freeze({
  'accesso-pieno': TUTTI,
  'scrittura-progetto': TUTTI,
  'scrittura-area': Object.freeze(new Set(['scrivi', 'file_edit'])),
  ricerca: Object.freeze(new Set(['research_deposit'])),
});

/** Se `attrezzo` passa senza chiedere, con questo livello e questa scelta per attrezzo. */
export function attrezzoPassaSenzaChiedere(livello, scelta, attrezzo) {
  /* 0.2.6, giro 3 (giudice v3134 punto 4): in «Solo lettura» il cancello sospende il «sempre» (`sempreSospesoDallaSolaLettura`), ma la
     pillola AVVISA ancora finché il revisore non dà VERDE all'elenco delle letture della shell */
  if (scelta === 'sempre') return true;
  if (scelta === 'chiedi' || scelta === 'nega') return false;
  const concessi = Object.hasOwn(CONCESSI_DAL_LIVELLO, livello ?? '') ? CONCESSI_DAL_LIVELLO[livello] : null;
  return concessi === TUTTI || Boolean(concessi?.has(attrezzo));
}

/**
 * Il testo del chip e il suo suggerimento.
 * ⛔ Review YELLOW del bugfixer (10/10), decisioni dell'owner dello stesso giorno:
 *   - in modalità PIANO il cancello nega tutto tranne leggere ed elencare, PRIMA di ogni permesso e di ogni `sempre`
 *     (`verificaPermessoScrittura`, la sua prima riga): il chip dice «Piano: solo lettura», e il suggerimento nomina il permesso
 *     che torna attivo all'uscita dal Piano;
 *   - un gruppo che passa solo IN PARTE si scrive col nome della parte, «comandi (solo test)»: chi ha messo `shell: chiedi`
 *     apposta non deve leggere «comandi» come se la sua scelta fosse ignorata.
 * @param {{ modalitaOperativa?: string }} [opzioni]
 * @returns {{ testo:string, suggerimento:string, gruppi:string[], parziali:string[], spenti:string[] }} chiavi, per le prove
 */
export function riassuntoSenzaChiedere(permesso, permessiPerAttrezzo, { modalitaOperativa = 'normale' } = {}) {
  const livello = LIVELLO_DELLA_POLITICA[permesso];
  const scelte = permessiPerAttrezzo && typeof permessiPerAttrezzo === 'object' ? permessiPerAttrezzo : {};
  if (modalitaOperativa === 'piano') {
    return {
      testo: t('chat.foot.permission.planReadOnly'),
      suggerimento: [t('chat.foot.permission.policyLine', { politica: etichettaPermesso(permesso) }), t('chat.foot.permission.planPaused'), t('chat.foot.permission.change')].join('\n'),
      gruppi: [], parziali: [], spenti: [],
    };
  }
  const passa = (a) => attrezzoPassaSenzaChiedere(livello, scelte[a], a);
  const nome = (g) => {
    const base = t(`chat.foot.permission.group.${g.chiave}`);
    // tutto o niente: il nome semplice. «Niente» è un gruppo spento, nominato nella riga «Spenti» (review delta Y: era «comandi ()»)
    if (g.attrezzi.every(passa) || !g.attrezzi.some(passa)) return base;
    // in parte: si nomina la parte che passa (un attrezzo solo per gruppo, sono coppie)
    return t('chat.foot.permission.groupPart', { gruppo: base, parte: g.attrezzi.filter(passa).map((a) => t(`chat.foot.permission.part.${a}`)).join(', ') });
  };
  const gruppi = livello ? GRUPPI_SENZA_CHIEDERE.filter((g) => g.attrezzi.some(passa)) : [];
  const parziali = gruppi.filter((g) => !g.attrezzi.every(passa));
  const spenti = GRUPPI_SENZA_CHIEDERE.filter((g) => g.attrezzi.every((a) => scelte[a] === 'nega'));
  const tuttoPassa = GRUPPI_SENZA_CHIEDERE.every((g) => g.attrezzi.every(passa));
  let testo;
  if (!livello) testo = etichettaPermesso(permesso); // un valore che non conosciamo: il suo nome, non un'invenzione
  else if (gruppi.length === 0) testo = livello === 'lettura' || livello === 'ricerca' ? etichettaPermesso(permesso) : t('chat.foot.permission.asksEverything');
  else if (tuttoPassa && livello === 'accesso-pieno') testo = t('chat.foot.permission.withoutAskingAll');
  else testo = t('chat.foot.permission.withoutAsking', { cosa: gruppi.map(nome).join(', ') });
  /* Ciò che chiede comunque, anche con un `sempre`. La trifecta (review N1) scatta solo su un `sempre` e mai con Accesso pieno
     (`trifectaForzaConferma` = override «sempre» + catena chiusa, `trifectaChiude` è falso con `accesso-pieno`). */
  const conUnSempre = GRUPPI_SENZA_CHIEDERE.some((g) => g.attrezzi.some((a) => scelte[a] === 'sempre'));
  /* ⛔ Decisioni 155, 158 e 161 (04/11/2026): in Accesso pieno chiedono solo le cancellazioni critiche (`kernel/cancellazioni-critiche.mjs`),
     la lettura delle chiavi salvate (credenziali di casa e portachiavi) e la ricerca che spende. «File con segreti» e «contenuto sospetto»
     non erano più veri lì (i segreti del progetto passano, F-027 esce dall'Accesso pieno dal 12/10). Il Mobile copia queste parole.
     ⛔ Decisione 208 (04/11/2026 sera): la cancellazione critica chiede in OGNI modo; la riga la nomina quando i comandi passano senza
     chiedere («Scrive nel progetto», o un «sempre» sulla shell), perché è lì che altrimenti si leggerebbe «passa». */
  const chiedeSempre = livello === 'accesso-pieno' ? ['criticalDelete', 'savedKeys', 'paidResearch'] : [
    ...(passa('shell') ? ['criticalDelete'] : []),
    /* 0.2.6: anche «Su richiesta» con un «sempre» su file o comandi chiede per scrivere fuori dal progetto (il cancello, `confineFuori`) */
    ...(livello === 'scrittura-progetto' || (livello === 'su-richiesta' && ['scrivi', 'file_edit', 'shell'].some((a) => scelte[a] === 'sempre')) ? ['outside'] : []),
    ...(livello === 'scrittura-progetto' || conUnSempre ? ['secrets', 'suspicious'] : []),
    ...(conUnSempre ? ['trifecta'] : []),
  ];
  const righe = [t('chat.foot.permission.policyLine', { politica: etichettaPermesso(permesso) })];
  if (chiedeSempre.length && gruppi.length) righe.push(t('chat.foot.permission.alwaysAsks', { cosa: chiedeSempre.map((c) => t(`chat.foot.permission.always.${c}`)).join(', ') }));
  if (spenti.length) righe.push(t('chat.foot.permission.turnedOff', { cosa: spenti.map(nome).join(', ') }));
  righe.push(t('chat.foot.permission.change'));
  return { testo, suggerimento: righe.join('\n'), gruppi: gruppi.map((g) => g.chiave), parziali: parziali.map((g) => g.chiave), spenti: spenti.map((g) => g.chiave) };
}

/*
 * ⭐ 24/10/2026 (owner, consigliata, dopo la pillola del ragionamento) — NEL COMPOSITORE IL NOME BREVE DEL LIVELLO.
 *   A 1920 il compositore è largo 738 px: con la pillola del ragionamento la frase di C1 («Senza chiedere: file, comandi,
 *   documenti», 247 px) non ci stava più, e la scala riduceva il permesso allo scudo, con spazio vuoto a destra (misurato).
 *   Ora la pillola dice il nome breve del livello, come l'indicatore di Claude Code («accept edits on», «plan mode on»: docs
 *   «Permission modes», lette il 24/10/2026). La frase di C1, cioè che cosa passa senza chiedere, APRE il suggerimento, seguita da
 *   tutto quello che c'era già.
 * ⛔ Le eccezioni per attrezzo restano a schermo («Accesso pieno · 1 eccezione», `etichettaPermessoConEccezioni`): un «chiedi» su
 *   «Solo lettura» apre una carta per scrivere, e il nome da solo lo nasconderebbe (dalla 0.2.6 un «sempre» lì non apre le scritture).
 * ⛔ Il Piano resta «Piano: solo lettura»: è breve e dice la cosa che conta.
 * @param {{ modalitaOperativa?: string }} [opzioni]
 * @returns {{ testo: string, suggerimento: string }}
 */
export function chipDelPermesso(permesso, permessiPerAttrezzo, opzioni = {}) {
  const riassunto = riassuntoSenzaChiedere(permesso, permessiPerAttrezzo, opzioni);
  if (opzioni.modalitaOperativa === 'piano') return { testo: riassunto.testo, suggerimento: riassunto.suggerimento };
  const testo = etichettaPermessoConEccezioni(permesso, permessiPerAttrezzo);
  return { testo, suggerimento: testo === riassunto.testo ? riassunto.suggerimento : `${riassunto.testo}\n${riassunto.suggerimento}` };
}

/*
 * ⛔ 06/9, owner con lo screenshot: a schermo compariva
 * `local:bartowski-nvidia_Nemotron-Cascade-2-30B-A3B-GGUF-931b595fc71b-nvidia-Nemotron-Cascade-2-30B-A3B-Q4-0-gguf`,
 * su due righe, sia nell'intestazione del messaggio sia nella pillola del composer. La decisione H22
 * vieta gli identificatori grezzi a schermo, ma per i modelli locali non esisteva nessuna traduzione:
 * si stampava la chiave del runtime.
 * Il nome di un GGUF non è un nome: è una targa. La convenzione di llama.cpp (letta 06/09/2026 —
 * blog.starmorph.com «LLM model names decoded», kuware.com «Demystifying GGUF file names») mette in
 * fila autore, famiglia, parametri totali, parametri ATTIVI per i MoE (`A3B` = 3B attivi) e la
 * quantizzazione (`Q4_0`, `Q4_K_M`: 4 bit, K = super-blocchi, M = variante media). Qui se ne ricava
 * una riga leggibile; l'identificatore intero resta nel suggerimento del puntatore, mai perso.
 */
/*
 * ⛔ 27/10/2026 (owner, foto del 4174: «LFM2 5 · 24B»): l'id di un modello locale è la targa del repo con i punti diventati trattini, e
 * da lì «2.5» non si ricostruisce — «SmolLM2-1-7B» è 1,7 B, «Llama-3-8B» è 8 B: nessuna regola sul testo li distingue. Il nome vero sta
 * nel catalogo (`GET /api/v1/local-models`, `files[0].path`: «LFM2.5-24B-A2B-Q4_K_M.gguf»). Chi legge il catalogo lo registra qui;
 * `true` se qualcosa è cambiato, così chi chiama ridisegna i nomi già a schermo.
 */
const FILE_DEI_MODELLI_LOCALI = new Map();
/** 01/11/2026: whether the chip already names this local model from its file (the engine's live row then uses the same name). */
export function conosceIlFileDelModello(id) { return FILE_DEI_MODELLI_LOCALI.has(id); }

export function registraModelliLocali(elenco) {
  if (!Array.isArray(elenco)) return false;
  let cambiato = false;
  for (const modello of elenco) {
    const percorso = modello?.files?.[0]?.path;
    const file = typeof percorso === 'string' ? percorso.split(/[\\/]/u).pop() : '';
    if (typeof modello?.id !== 'string' || !modello.id || !/\.gguf$/iu.test(file)) continue;
    const chiave = `local:${modello.id}`;
    if (FILE_DEI_MODELLI_LOCALI.get(chiave) !== file) { FILE_DEI_MODELLI_LOCALI.set(chiave, file); cambiato = true; }
  }
  return cambiato;
}

/*
 * Owner 28/10/2026 notte (parità col Mobile, che l'owner ha chiesto per primo): nella pillola del compositore il LOGO del fornitore e
 *   solo il nome del modello — come il selettore di assistant-ui («Each model's `icon` … renders in both the trigger and the dropdown
 *   item»; il pulsante chiuso mostra icona, nome e sforzo, mai il nome del fornitore: assistant-ui.com/elements/model-picker, letto il
 *   28/10/2026). Il fornitore è la VIA D'ACCESSO, accordata col Mobile (`TalosMobileProviderIcon :provider`): quella che decide costo e
 *   permessi — `z-ai/glm-5.3-flash` passa da OpenRouter e mostra OpenRouter; il nome breve toglie già l'autore.
 *   Stessa regola di FORMA di `separaFonteModello` sul server (`src/model-destination.mjs:66`): `local:` è il motore locale, un nome
 *   semplice prima dei due punti (senza barre) è un fornitore diretto, tutto il resto passa da OpenRouter (anche `meta-llama/x:free`).
 *   ⛔ Niente elenco dei fornitori qui (vedi `nomeModelloUmano`): il marchio lo sceglie `loghi-fornitori.js`, che non importa niente;
 *   un fornitore senza un marchio verificabile prende il suo monogramma, come nelle card.
 */
export function viaDelModello(id) {
  if (typeof id !== 'string' || !id.trim()) return null;
  const grezzo = id.trim();
  const diretto = /^([a-z][a-z0-9-]*):(?=.)/u.exec(grezzo);
  return diretto ? diretto[1] : 'openrouter';
}

/** L'icona generica di partenza di ogni pillola, tenuta da parte la prima volta che un logo la sostituisce. */
const ICONE_DI_PARTENZA = new WeakMap();

/** Il logo della via d'accesso al posto dell'icona generica della pillola; rifatto solo quando la via cambia. */
function aggiornaLogoDellaPillola(pillola, via) {
  if (!pillola || (pillola.dataset.via ?? null) === (via ?? null)) return;
  /* l'icona di partenza o il logo messo prima: un monogramma è uno span, non un svg, e cambiando modello va sostituito lo stesso */
  const icona = pillola.querySelector(':scope > [data-via-del-modello], :scope > svg');
  if (!icona) return;
  /* Revisione blocco 17 (R17-6): senza modello torna l'icona di partenza, non resta il logo del fornitore di prima */
  if (!via) {
    const partenza = ICONE_DI_PARTENZA.get(pillola);
    if (partenza && icona !== partenza) icona.replaceWith(partenza);
    delete pillola.dataset.via;
    return;
  }
  if (!ICONE_DI_PARTENZA.has(pillola) && !icona.hasAttribute('data-via-del-modello')) ICONE_DI_PARTENZA.set(pillola, icona);
  /* R17-5: il piano ChatGPT è di OpenAI — come il Mobile (`TalosMobileProviderIcon`: `chatgpt: openaiLogo`); col suo id prendeva la «C»
     di Cerebras, e due vie diverse si leggevano uguali */
  const { nodo } = glifoFornitore({ id: via === 'chatgpt' ? 'openai' : via }, { document: pillola.ownerDocument });
  for (const classe of 'i i--sm'.split(' ')) nodo.classList.add(classe); // la classe intera, come gli altri componenti
  /* il monogramma nasce a 22 px per le card: nella pillola sta alla misura dell'icona che sostituisce */
  if (nodo.dataset.glifo === 'monogramma') Object.assign(nodo.style, { width: '16px', height: '16px', fontSize: nodo.textContent.length > 1 ? '7px' : '9px' });
  nodo.setAttribute('aria-hidden', 'true'); // il nome intero sta nel suggerimento del pulsante
  nodo.dataset.viaDelModello = via;
  icona.replaceWith(nodo);
  pillola.dataset.via = via;
}

/*
 * Revisione d'uso della candidata, 04/11/2026, reperto 11: il gettone e la banda del Laboratorio dicevano «deepseek-v4.1-flash-1017»
 *   mentre il selettore, sotto, diceva «DeepSeek V4.1 Flash 1017». Il nome vero sta nel catalogo (`GET /api/v1/models`, `nome`): chi lo
 *   legge registra qui le coppie id → nome breve (lo stesso `nomeBreve` del selettore), come `registraModelliLocali` per i file. Così
 *   ogni posto che passa da `nomeModelloUmano` dice il nome del selettore. Hermes, clone del 01/11, `apps/desktop/src/lib/
 *   model-status-label.ts:202-209` (`displayModelName`): una sola funzione per menu, pillola e barra di stato, perché lo stesso modello
 *   non si legga in due modi su due superfici.
 *   ⛔ Niente import del catalogo qui (vedi sotto): solo una mappa che altri riempiono. `true` se qualcosa è cambiato.
 */
const NOMI_DAL_CATALOGO = new Map();
export function registraNomiDelCatalogo(coppie) {
  if (!Array.isArray(coppie)) return false;
  let cambiato = false;
  for (const coppia of coppie) {
    if (!Array.isArray(coppia)) continue;
    const [id, nome] = coppia;
    if (typeof id !== 'string' || !id.trim() || typeof nome !== 'string' || !nome.trim()) continue;
    if (NOMI_DAL_CATALOGO.get(id.trim()) !== nome.trim()) { NOMI_DAL_CATALOGO.set(id.trim(), nome.trim()); cambiato = true; }
  }
  return cambiato;
}

export function nomeModelloUmano(id) {
  if (typeof id !== 'string' || !id.trim()) return '';
  const grezzo = id.trim();
  if (grezzo === 'esterno:abbonamento-claude') return t('modelli.abbonamento.nome');
  if (!/^local:/i.test(grezzo)) {
    const dalCatalogo = NOMI_DAL_CATALOGO.get(grezzo);
    if (dalCatalogo) return dalCatalogo;
    /* 11/10/2026 — il prefisso `fornitore:` (chatgpt:, deepseek:, openai:…) è instradamento, non il nome del modello: via.
       La regola è di FORMA, come `separaFonteModello` sul server: un fornitore è un nome semplice PRIMA dei due punti, senza barre.
       Un id di OpenRouter ha sempre una barra prima di ogni due punti (`meta-llama/llama-4:free`): quello resta com'è.
       ⛔ Niente elenco dei fornitori qui: importarlo da `fonti-modelli.js` tirava dentro il catalogo intero (e un modulo TypeScript)
       in ogni pezzo che usa questa funzione — quattro prove della scheda dei fornitori sono diventate rosse per questo. */
    const senzaFonte = grezzo.replace(/^[a-z][a-z0-9-]*:(?=.)/u, '');
    return senzaFonte.replace(/^~/u, '').split('/').pop();
  }
  /* 27/10/2026: col catalogo letto, il nome viene dal FILE (dove il punto della versione c'è e chi pubblica non c'è); senza, dall'id.
     ⛔ Revisione blocco 8 (G-R1): un file dal nome GENERICO («model.gguf», «ggml-model-q4_0.gguf», «Scaricato (1).gguf») non sa dire
     il modello, e cancellava un nome che l'id sapeva («Phi 3 mini», «Llama 2 · 7B»): allora vince l'id. */
  const file = FILE_DEI_MODELLI_LOCALI.get(grezzo) ?? null;
  if (file) {
    const dalFile = nomeDaTarga(file.replace(/\.gguf$/i, '').replace(/-\d{5}-of-\d{5}$/i, ''), { conAutore: false });
    if (dalFile.pulito && !NOMI_GENERICI.test(dalFile.pulito)) return dalFile.testo;
  }
  return nomeDaTarga(grezzo.replace(/^local:/i, '').replace(/[-_.]gguf$/i, ''), { conAutore: true }).testo;
}

/* Revisione blocco 9 (G-R1): anche i nomi che danno gli strumenti di conversione — unsloth `save_pretrained_gguf` («unsloth.Q4_K_M»),
   «converted», «output», il proiettore «mmproj model» — non dicono il modello. */
const NOMI_GENERICI = /^(?:ggml\s*|mmproj\s*)?(?:model|modello|gguf|ggml|weights|download|scaricato|unsloth|converted|output|mmproj)(?:\s*\(\d+\))?$|^\s*\(\d+\)\s*$/iu;

/** Il nome leggibile da una targa (l'id del catalogo, o il nome del file senza estensione). `conAutore`: il primo pezzo è chi pubblica. */
function nomeDaTarga(resto, { conAutore }) {
  /* anche dopo un punto: «Mistral-7B-Instruct-v0.3.Q4_K_M» */
  /* G-R1 (revisione blocco 9): anche i pesi non quantizzati, F16/F32/BF16, in maiuscolo o minuscolo («ggml-model-f16») */
  const quant = /(?:^|[-_.])(IQ\d\w*|Q\d(?:[-_]\d)?(?:[-_][A-Z]+)*|B?F(?:16|32))(?=[-_.]|$)/i.exec(resto);
  /* ⛔ Revisione a blocco 10 (A10-9): nelle targhe di Hugging Face il punto decimale diventa un trattino — «Qwen3-0-6B» è 0,6 B, e
     usciva «Qwen3 0 · 6B», un modello dieci volte più grande. Solo davanti a uno ZERO il trattino è una virgola: «Llama-3-8B» è 8 B. */
  const parametri = /(?:^|[-_])((?:0[-_]\d+|\d+(?:[.,]\d+)?)B)(?:[-_]A((?:0[-_]\d+|\d+(?:[.,]\d+)?)B))?(?=[-_]|$)/i.exec(resto);
  if (parametri) for (const i of [1, 2]) if (parametri[i]) parametri[i] = parametri[i].replace(/^0[-_]/u, '0.');
  /* ⛔ Revisione a blocco 9 (nota sulla Home): il nome finisce dove comincia la taglia O la quantizzazione, la prima delle due.
     Prima si tagliava solo alla taglia: «author-Model-Q4_K_M» dava «Model Q4 K M · Q4_K_M», «Q4_K_M» da solo «K M». */
  const fine = Math.min(parametri ? parametri.index : Infinity, quant ? quant.index : Infinity);
  let nome = Number.isFinite(fine) ? resto.slice(0, fine) : resto;
  nome = nome.replace(/[-_](GGUF|MLX|AWQ|GPTQ)$/i, '');
  const pezzi = nome.split(/[-_]/).filter(Boolean);
  if (pezzi.length > 1 && conAutore) pezzi.shift(); // nell'id il primo segmento è chi ha pubblicato il file, non il modello
  // un secondo prefisso di fabbrica (nvidia_Nemotron…) sparisce solo se si ripete dentro al nome
  const pulito = pezzi.join(' ').replace(/\s+/g, ' ').trim();
  /* la targa intera solo se non c'è niente da dire: «local:7B» è «7B», non «7B · 7B» */
  const parti = [pulito || (parametri || quant ? '' : resto)];
  if (parametri) parti.push(parametri[2] ? t('chat.foot.activeOf', { totali: parametri[1], attivi: parametri[2].replace(/^A/i, '') }) : parametri[1]);
  if (quant) parti.push(quant[1].toUpperCase().replace(/-/g, '_'));
  return { pulito, testo: parti.filter(Boolean).join(' · ') };
}

/*
 * ⛔ 06/9, owner: «il ragionamento in corso non scompare quando il fondo della chat è inquadrato, e
 * scompare quando sali su» — cioè al contrario. Due cure dello stesso giorno si pestavano i piedi:
 * sotto l'ultimo messaggio c'è mezzo schermo di spazio (la cura «la chat si ferma a metà pagina»),
 * quindi il fondo dello SCROLL sta mezzo schermo sotto il fondo del TESTO. Chiedere «quanto manca al
 * fondo dello scroll» rispondeva ~340px anche mentre stavi guardando la fine.
 * ⇒ «Sono in fondo» vuol dire che si vede la fine del CONTENUTO: lo spazio in coda si sottrae,
 * perché è vuoto per costruzione. Funzione pura, così la si prova senza un browser.
 */
/*
 * ⛔⛔ 06/9, MISURATO durante un giro vero (O-34, terzo tentativo): salito di **320 px** con una coda
 * di **314**, la striscia restava NASCOSTA — `320 <= 314 + 24` è vero. L'ultimo messaggio era già
 * uscito dallo schermo dal basso e la chat continuava a credersi «in fondo»: una **zona morta di 24
 * px** creata dal sommare la tolleranza alla coda.
 * ⇒ La soglia serve SOLO al rumore sub-pixel, non a perdonare uno scorrimento vero.
 * Ricerca 06/09/2026 (MDN `Element.scrollHeight`; sqlpey «Detecting Scroll to Bottom»): `scrollHeight`
 * INCLUDE il padding — quindi sottrarre la coda è giusto — ma `scrollTop` è frazionario mentre gli
 * altri due sono arrotondati, e la tolleranza raccomandata è **1-5 px**, non 24.
 * ⛔ Da non confondere con `CONVERSAZIONE_FONDO_SOGLIA_PX` (app.js), che è un'altra domanda: «devo
 *   animare o saltare?». Quella resta 24: sbagliarla costa un'animazione di troppo, non una bugia.
 */
export function fondoInVista({ scrollHeight = 0, scrollTop = 0, clientHeight = 0, coda = 0, soglia = 4 } = {}) {
  /*
   * ⛔ 06/9, owner: «nella chat appena iniziata non ha senso farla vedere finché non appare uno
   *    scroll». Aveva ragione a chiedere se era previsto: NON lo era. Misurato, oggi il caso non si
   *    verifica (63 campioni senza nulla da scorrere, striscia visibile 0 volte) — ma succede per
   *    CONSEGUENZA del conto sulla coda, non perché qualcuno l'abbia deciso. Un comportamento
   *    giusto per caso si rompe alla prima modifica del padding o di un arrotondamento.
   * ⇒ Se non c'è niente da scorrere sei in fondo per DEFINIZIONE, e non c'è aritmetica di mezzo.
   */
  if (Number(scrollHeight) <= Number(clientHeight)) return true;
  const distanza = Number(scrollHeight) - Number(scrollTop) - Number(clientHeight);
  if (!Number.isFinite(distanza)) return true;
  return distanza <= Math.max(0, Number(coda) || 0) + soglia;
}

/*
 * ⛔ 06/9, visto nello screenshot della striscia mentre girava: diceva
 *   «Legge la parte finale di config.mjs… · Legge la parte finale di co…»
 * cioè la stessa frase due volte, la seconda troncata. Il dettaglio della riga attrezzo ripeteva il
 * suo nome, e la striscia li incollava senza guardarli. Un dettaglio che ripete il titolo non
 * aggiunge niente: ruba spazio e fa sembrare rotta una cosa che funziona.
 * ⇒ Il dettaglio si mostra solo se dice qualcosa di NUOVO. I puntini di sospensione non contano:
 *   «Legge la parte finale di co…» è la stessa frase di «Legge la parte finale di config.mjs».
 */
export function dettaglioUtile(cosa, dettaglio) {
  const pulisci = (t) => String(t ?? '').replace(/[…\.]+$/u, '').trim().toLowerCase();
  const a = pulisci(cosa);
  const b = pulisci(dettaglio);
  if (!b || !a) return String(dettaglio ?? '').trim();
  if (a === b || a.startsWith(b) || b.startsWith(a)) return '';
  return String(dettaglio).trim();
}

/** Il tono del chip del permesso: attenzione quando scrive o ha tutto. */
export function tonoPermesso(permesso) {
  if (permesso === 'Full access') return 'danger';
  if (permesso === 'Workspace write') return 'warning';
  return null;
}

/** Migliaia con la virgola italiana e una cifra decimale, come nel mockup («41,2k»). */
export function kilo(n) {
  const v = Number(n) || 0;
  if (v < 1000) return String(Math.round(v));
  return `${conSeparatoreDecimale((v / 1000).toFixed(1))}k`;
}

/**
 * I testi dell'uso dai campi veri di `usage` (StateDelta /usage):
 * prompt_tokens, completion_tokens, cached_tokens, giri, tokens_per_second.
 * Ciò che manca non si scrive.
 */
/*
 * ⛔ 06/9, owner con lo screenshot e la freccia sulla barra in fondo: «al posto di Tema Calm metti
 * l'output medio di token al secondo se uso un modello locale; se NON sto usando un modello locale
 * togli completamente la scritta». Giusto due volte: il tema lo vedi, non serve che te lo dica una
 * barra; e su un modello locale la velocità è l'unica cosa che cambia davvero da giro a giro,
 * perché lì la stai pagando in tempo e non in denaro.
 * ⛔ Se il numero non c'è (giro appena partito, runtime che non lo dichiara) non si scrive niente:
 * mai uno zero al posto di un dato che non abbiamo.
 */
export function testoVelocitaLocale(modelloId, velocita) {
  const id = String(modelloId || '');
  if (!/^local:/i.test(id)) return '';
  return String(velocita || '').trim();
}

/*
 * ⛔⛔⛔ 06/9, CB-04 — DUE numeri, non uno. `usage` è il consumo dell'INVIO IN
 * CORSO (il kernel azzera il suo contatore a ogni invio: `talosHarness.mjs:4560`)
 * e serve al solo confronto col tetto dei giri, «9 su 24». `usageSessione` è il
 * totale della CONVERSAZIONE, ed è ciò che la barra promette quando scrive
 * «22,3k token · cache 66%». Misurato su tre invii veri: 23.060 token spesi,
 * 7.716 dichiarati. Ricerca 06/09/2026: OpenAI «Counting tokens» (usage è per
 * richiesta, la somma la fa chi chiama) e OpenRouter «Prompt Caching» (il tasso
 * di sessione è somma dei cached su somma dei prompt, pesato sui token).
 */
export function testiUsage(usage, { tettoGiri = null, usageSessione = null, tokenServizio = 0, riga = null } = {}) {
  const sessione = usageSessione && typeof usageSessione === 'object' ? usageSessione : usage;
  const nonMisurato = (!usage || typeof usage !== 'object') && (!sessione || typeof sessione !== 'object');
  const prompt = Number(sessione?.prompt_tokens ?? 0) || 0;
  const completion = Number(sessione?.completion_tokens ?? 0) || 0;
  const cache = Number(sessione?.cached_tokens ?? 0) || 0;
  const baseCache = Number.isFinite(sessione?.prompt_tokens_con_cache) ? sessione.prompt_tokens_con_cache : prompt;
  // ⛔ i giri della barra sono quelli della SESSIONE; quello del chip col tetto è dell'invio in corso
  const giriSessione = Number.isFinite(Number(sessione?.giri)) ? Number(sessione.giri) : null;
  const giri = Number.isFinite(Number(usage?.giri)) ? Number(usage.giri) : null;
  /* Spesa dei riassunti (owner 30/10/2026 sera, «Sì, così»): la riga resta com'è, cambia solo il numero — ora comprende i riassunti e le
     altre chiamate di servizio pagate (`spesa-riassunti.js`, `tokenDiServizio`). Solo il totale: la cache resta quella della chat. */
  const servizio = Number.isFinite(tokenServizio) && tokenServizio > 0 ? tokenServizio : 0;
  /* Riga 89 (owner, 12/2026): il totale comprende i sotto-agenti, dalla riga dell'elenco (`riga`): lo stesso numero della Bacheca. */
  const complessivo = consumoComplessivo(riga, nonMisurato ? null : prompt + completion + servizio);
  if (nonMisurato && complessivo.token === null) return { tokenGiri: '', titolo: '', cache: '', giri: null, velocita: '' };
  const totale = complessivo.token ?? 0;
  const parti = [];
  if (totale > 0) parti.push(`${kilo(totale)} token`);
  if (giriSessione !== null) parti.push(tn('chat.foot.turnsOne', 'chat.foot.turnsMany', giriSessione, { tetto: Number.isFinite(tettoGiri) && tettoGiri > 0 && sessione === usage ? t('chat.foot.turnsOf', { tetto: tettoGiri }) : '' }));
  const throughput = Number(usage?.tokens_per_second ?? usage?.tokensPerSecond ?? sessione?.tokens_per_second ?? sessione?.tokensPerSecond);
  return {
    tokenGiri: parti.join(' · '),
    titolo: complessivo.titolo,
    cache: cache > 0 && baseCache > 0 ? `cache ${Math.round((cache / baseCache) * 100)}%` : '',
    giri,
    velocita: Number.isFinite(throughput) && throughput > 0 ? `${Math.round(throughput)} token/s` : '',
  };
}

/** «1,4 s» o «850 ms» dal tempo al primo token. */
export function testoLatenza(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  return ms >= 1000 ? t('chat.foot.firstTokenSeconds', { tempo: conSeparatoreDecimale((ms / 1000).toFixed(1)) }) : t('chat.foot.firstTokenMillis', { tempo: Math.round(ms) });
}

function scrivi(el, testo) {
  if (!el) return;
  const t = testo || '';
  if (el.textContent !== t) el.textContent = t;
  imposta(el, 'hidden', t === '');
}

/*
 * ⛔ 22/10/2026 (streaming fluido) — SI SCRIVE SOLO CIÒ CHE CAMBIA. Il piede si ridisegna più volte al secondo mentre un giro
 *   corre, e ogni proprietà riflessa riscritta con lo STESSO valore (`hidden`, `disabled`, `title`, una classe tolta e rimessa,
 *   un testo rifatto) genera comunque una mutazione e un'invalidazione degli stili. Misurato col banco dello streaming
 *   (300 turni): ~65 riscritture a vuoto per tipo in 8 s, e `hidden` è fra i tratti di un `:has()` che guarda l'intera chat
 *   (`index.css`, `#schermoChat:has(… :not([hidden]) …)`): ogni scrittura costava una visita della conversazione intera.
 *   Stessa regola già applicata al segnavia l'08/10 (B2, `cronologia.js`, W3C bug 20131).
 */
function imposta(el, proprieta, valore) {
  if (el && el[proprieta] !== valore) el[proprieta] = valore;
}

/**
 * Aggiorna il piede dai dati.
 * @param {Element} piede il `.talos-chat-foot`
 * @param {object} dati
 * @param {boolean} [dati.attivo] un giro corre
 * @param {string} [dati.cosa] cosa sta facendo TALOS («Comando nel terminale»)
 * @param {string} [dati.dettaglio] il dettaglio mono (il comando, il file)
 * @param {number|null} [dati.giro] il giro corrente
 * @param {number|null} [dati.secondi] secondi dall'inizio del giro
 * @param {'collegato'|'perso'} [dati.contatto] stato del contatto col server (CB-20-bis)
 * @param {object|null} [dati.usage] il consumo dell'INVIO in corso (tetto dei giri)
 * @param {object|null} [dati.usageSessione] il consumo di TUTTA la conversazione (token, giri, cache della barra)
 * @param {number|null} [dati.tettoGiri]
 * @param {number|null} [dati.latenzaMs] tempo al primo token
 * @param {string|null} [dati.costo] «$0,08» già formattato, o null (non si stima da soli)
 * @param {string} [dati.modello]
 * @param {string} [dati.permesso] il valore interno (Read only…)
 * @param {string} [dati.tema] «Tema Calm · locale»
 */
/**
 * Quando si mostra la pillola dei giri, e con che tono (decisione B12, 06/09).
 * @returns {'quieto'|'vicino'|null} null = non si mostra
 */
export function statoGiri(giri, tettoGiri) {
  if (!Number.isFinite(Number(giri))) return null;
  const n = Number(giri);
  const tetto = Number(tettoGiri);
  if (!Number.isFinite(tetto) || tetto <= 0) return n > 0 ? 'quieto' : null; // senza tetto dichiarato non c'è una percentuale: si mostra e basta
  const quota = n / tetto;
  if (quota < 0.5) return null;
  return quota >= 0.8 ? 'vicino' : 'quieto';
}

/*
 * Il tondo resta sopra la chat, quindi è un hit target reale anche se la fascia
 * che lo contiene ha altezza zero. Un wheel iniziato proprio sul tondo non ha un
 * antenato scorrevole: il browser consegna l'evento al bottone e la conversazione
 * non cambia. Inoltriamo solo il delta verticale allo scroller vero, conservando
 * il click e lasciando propagare l'evento al gestore di pausa dello sfondo.
 *
 * `deltaMode` non è sempre in pixel (MDN WheelEvent): le linee usano la misura
 * convenzionale del controllo e le pagine la misura effettiva dello scroller.
 * Non leggiamo `scrollHeight`/`getComputedStyle` sul percorso caldo: quelle
 * letture possono forzare un layout mentre il renderer sta dipingendo token.
 * L'assegnazione a `scrollTop` viene clampata nativamente dal browser.
 */
function inoltraRotellaConversazione(evento, piede) {
  if (evento.ctrlKey) return; // non intercettare lo zoom da rotella
  const scroller = piede.closest?.('#schermoChat')?.querySelector('.talos-conversation');
  if (!scroller) return;
  let delta = Number(evento.deltaY) || 0;
  if (evento.deltaMode === 1) {
    delta *= 16;
  } else if (evento.deltaMode === 2) {
    delta *= scroller.clientHeight;
  }
  if (!delta) return;
  const prima = scroller.scrollTop;
  scroller.scrollTop = prima + delta;
  if (scroller.scrollTop === prima) return;
  if (evento.cancelable) evento.preventDefault();
}

export function aggiornaPiedeChat(piede, dati = {}) {
  if (!piede) return;
  const documentObj = piede.ownerDocument;
  // Disponibile anche a giro finito: chi legge lo storico deve poter tornare giù.
  const tornaInFondo = piede.querySelector('#chatTornaInFondo');
  if (tornaInFondo) {
    imposta(tornaInFondo, 'hidden', dati.inFondo !== false);
    if (!tornaInFondo.dataset.portaInFondo) {
      tornaInFondo.dataset.portaInFondo = '1';
      tornaInFondo.addEventListener('click', () => {
        tornaInFondo.dispatchEvent(new CustomEvent('talos-vai-in-fondo', { bubbles: true }));
      });
      tornaInFondo.addEventListener('wheel', (evento) => inoltraRotellaConversazione(evento, piede), { passive: false });
    }
  }
  // striscia di stato
  const striscia = piede.querySelector('.talos-status-strip');
  if (striscia) {
    /*
     * ⛔ 06/9, owner: «la barra sopra il composer e' ridondante: deve apparire quando si scrolla in alto e
     * non si vede il fondo, come recap; quando si scrolla in basso non ha motivo di esserci». Giusto: in
     * fondo alla conversazione la stessa cosa e' gia' scritta due volte (la bolla che scrive e la striscia).
     * `inFondo` arriva da chi disegna: quando il fondo e' in vista la striscia tace.
     * Ricerca 06/09/2026: shadcn/ui «Message scroller» e TanStack Virtual «Chat» — un solo indicatore per
     * stato, legato a `isAtEnd()`, invece di un doppione sempre acceso.
     */
    /*
     * ⛔⛔⛔ 06/9, CB-20-bis — «il server cade e la chat dice il contrario per un minuto».
     * Misurato: la barra in fondo diceva «Il server non risponde · Riprova» mentre questa
     * striscia continuava a dire «TALOS sta lavorando · giro 3» col pulsante «Ferma», per
     * 45 s di fila su 30 campioni. Due parti della stessa schermata, due verità opposte.
     * ⇒ Quando il contatto è perso la striscia NON tace: è l'unico posto della chat che può
     *   dire che non sappiamo più cosa stia succedendo, e tacere lì significa lasciare in
     *   piedi l'ultima cosa detta, che era «sta lavorando».
     * Ricerca 06/09/2026 — timetobuildbob.com, «The Stale Event Problem: Fixing SSE
     * Reconnects in Streaming AI UIs»: a stream caduto la UI non deve continuare a mostrare
     * «running»; serve un indicatore PERSISTENTE («Reconnecting…», poi «Disconnected»), non
     * un toast che sparisce, e mai uno stato ambiguo «still running».
     */
    const contattoPerso = dati.attivo === true && dati.contatto === 'perso';
    /* 27/12/2026: con una carta di permesso davanti TALOS non sta scrivendo, aspetta la persona: dirlo era falso, e al 200% la striscia
       toglieva alla carta 100 px su 262. Chi è salito a leggere tiene la freccia qui sopra. */
    imposta(striscia, 'hidden', !dati.attivo || ((dati.inFondo === true || dati.cartaAspetta === true) && !contattoPerso));
    striscia.classList.toggle('talos-status-strip--senza-contatto', contattoPerso);
    /*
     * 06/9, owner: «se ci clicchi ti deve portare in fondo giù». La striscia compare proprio quando
     * stai leggendo più su: è il posto naturale dove chiedere «riportami dove sta scrivendo».
     * Il pulsante «Ferma» dentro la striscia resta suo: si esclude, non si copre.
     */
    if (!striscia.dataset.portaInFondo) {
      striscia.dataset.portaInFondo = '1';
      striscia.style.cursor = 'pointer';
      striscia.setAttribute('title', t('chat.foot.status.returnToWriting'));
      striscia.addEventListener('click', (evento) => {
        if (evento.target.closest('button')) return;
        striscia.dispatchEvent(new CustomEvent('talos-vai-in-fondo', { bubbles: true }));
      });
    }
    const cosa = striscia.querySelector('[data-run-what]');
    const firmaCosa = JSON.stringify([contattoPerso, dati.cosa || '', contattoPerso ? '' : (dati.dettaglio || ''), t('chat.foot.status.working')]);
    if (cosa && cosa.dataset.firma !== firmaCosa) {
      cosa.dataset.firma = firmaCosa;
      cosa.replaceChildren();
      cosa.append(documentObj.createTextNode(contattoPerso ? t('chat.foot.status.connectionLost') : (dati.cosa || t('chat.foot.status.working'))));
      if (dati.dettaglio && !contattoPerso) {
        cosa.append(documentObj.createTextNode(' · '));
        const mono = documentObj.createElement('span');
        mono.className = 'talos-mono talos-measure';
        mono.textContent = dati.dettaglio;
        cosa.append(mono);
      }
    }
    const meta = striscia.querySelector('[data-run-meta]');
    const pezzi = [];
    if (Number.isFinite(dati.giro)) pezzi.push(t('chat.foot.status.turn', { n: dati.giro }));
    if (Number.isFinite(dati.secondi)) pezzi.push(`${Math.max(0, Math.round(dati.secondi))} s`);
    /*
     * ⛔ Senza contatto NON si dice «il giro è fallito» (sul server può benissimo star
     *    continuando, e al ritorno lo stream lo racconta): si dice che non lo sappiamo.
     *    E i secondi si smettono di contare: un contatore che avanza senza notizie è una
     *    misura inventata, uno fermo sembra un blocco. Si toglie.
     */
    scrivi(meta, contattoPerso ? t('chat.foot.status.unknownRunning') : pezzi.join(' · '));
    const ferma = striscia.querySelector('.stop-run');
    if (ferma) {
      // ⛔ «Ferma» manda una POST al server: col server irraggiungibile non arriverebbe.
      //    Un pulsante che non può fare la sua cosa lo DICE, invece di fingere.
      imposta(ferma, 'disabled', contattoPerso);
      imposta(ferma, 'title', contattoPerso ? t('chat.foot.status.stopUnreachable') : '');
    }
  }
  // chip del modello e del permesso
  const modello = piede.querySelector('[data-open-sheet="model"] .talos-chip__label');
  const nomeModello = dati.modello || t('chat.foot.model.choose');
  if (modello && modello.textContent !== nomeModello) modello.textContent = nomeModello;
  // l'identificatore intero resta raggiungibile: a schermo il nome, nel suggerimento la targa
  const pillolaModello = piede.querySelector('[data-open-sheet="model"]');
  /* FE-047 (owner 31/10, strada A 01/11): modalità veloce chiesta ⇒ il fulmine dopo il nome, e il suggerimento dice «chiesta» col suo costo.
     Il logo resta: sui modelli del piano è lui a stare al posto dell'icona di partenza (`aggiornaLogoDellaPillola`). */
  imposta(pillolaModello, 'title', dati.titoloVeloce || (dati.modelloId ? t('chat.foot.model.changeNamed', { modello: dati.modelloId }) : t('chat.foot.model.change')));
  imposta(pillolaModello?.querySelector(':scope > .talos-chip__veloce'), 'hidden', !dati.titoloVeloce);
  aggiornaLogoDellaPillola(pillolaModello, viaDelModello(dati.modelloId));
  const permesso = piede.querySelector('[data-open-sheet="permissions"]');
  if (permesso) {
    const label = permesso.querySelector('.talos-chip__label');
    /* 24/10/2026 (owner): il nome breve del livello; cosa passa senza chiedere (C1, 10/10) apre il suggerimento (`chipDelPermesso`) */
    const riassunto = chipDelPermesso(dati.permesso, dati.permessiPerAttrezzo, { modalitaOperativa: dati.modalitaOperativa });
    if (label && label.textContent !== riassunto.testo) label.textContent = riassunto.testo;
    imposta(permesso, 'title', riassunto.suggerimento);
    const tono = tonoPermesso(dati.permesso);
    permesso.classList.toggle('talos-badge--warning', tono === 'warning'); // `toggle` con la forza non scrive se non cambia
    permesso.classList.toggle('talos-badge--danger', tono === 'danger');
  }
  // giri e costo
  const u = testiUsage(dati.usage, { tettoGiri: dati.tettoGiri, usageSessione: dati.usageSessione, tokenServizio: dati.tokenServizio ?? 0, riga: dati.rigaElenco ?? null });
  /* 11/10/2026 (owner): la pillola dei giri («Invio N») non sta più nel composer. Il dato dell'invio contro il suo tetto, con la
     stessa regola di tono (`statoGiri`, decisione B12), sta nella scheda Contesto: `inspector.js`, `rigaDellInvio`. */
  const costoChip = piede.querySelector('[data-runtime-costo]');
  if (costoChip) {
    imposta(costoChip, 'hidden', !dati.costo);
    const n = costoChip.querySelector('.talos-mono');
    if (n && dati.costo && n.textContent !== dati.costo) n.textContent = dati.costo;
  }
  // barra di stato
  // 06/9: al posto del tema, la velocità — ma solo con un modello locale, e solo se il numero c'è
  scrivi(piede.querySelector('[data-statusbar="tema"]'), testoVelocitaLocale(dati.modelloId, u.velocita));
  scrivi(piede.querySelector('[data-runtime-usage]'), u.tokenGiri);
  imposta(piede.querySelector('[data-runtime-usage]'), 'title', u.titolo); // riga 89: quanta parte è dei sotto-agenti
  scrivi(piede.querySelector('[data-runtime-cache]'), u.cache);
  scrivi(piede.querySelector('[data-runtime-latenza]'), testoLatenza(dati.latenzaMs) || u.velocita);
}
