/*
 * SessionItem — la riga di sessione della sidebar, come nel mockup.
 *
 * Primo componente della Fase 2 del piano «il mockup diventa la app». Il
 * markup è quello del blocco `data-c="SessionItem"` del mockup, byte per
 * byte; i dati sono quelli VERI di `GET /api/v1/sessions`. Il monolite
 * (`legacy/app.js`, `aggiornaElencoSessioniReali`) chiama `creaSessionItem`
 * al posto del suo vecchio `div.session-item`, e conserva tutto il resto:
 * l'apertura, la selezione multipla, il menu con il tasto destro.
 *
 * ⛔ Convenzioni di onestà del mockup, ereditate dal monolite (02/9):
 *   · l'ORDINE degli stati conta — «aspetta te» viene prima di «in corso»,
 *     perché è lo stato che chiede qualcosa alla persona; «interrotta» prima
 *     di «conclusa», perché una sessione fermata a metà è chiusa ma non finita;
 *   · nessun esito registrato ≠ successo: le sessioni vecchie non lo hanno, e
 *     chiamarle riuscite sarebbe inventare un fatto — niente pallino colorato;
 *   · giri e modello SOLO se il server li ha contati/dichiarati; ciò che
 *     manca non si scrive, mai uno zero finto;
 *   · il modello senza il prefisso del fornitore: misurato dal vivo, con il
 *     prefisso il nome si troncava.
 *
 * Elemento a Light DOM: markup normale, CSS globale del mockup, gli id
 * restano globali per il monolite (blog.master.dev/light-dom-only, letto il
 * 05/09/2026). Nessuno shadow DOM.
 */
import { giriDellaSessione, spiegaGiriFermati } from './consumo-sessione.js'; // 06/9 CB-04: i giri della sessione, non dell'ultimo invio
import { nomeModelloUmano } from './chat-foot.js'; // 13/09 R-08: la targa di un GGUF locale diventa un nome
import { linguaCorrenteDiT, t as tr, tn } from './lingua.js';
import { scriviNomeConNumero } from './nome-con-numero.js'; // 15/10/2026 (owner): il «-2» di un doppione resta in vista
import { durataBreveRigaViva } from './durata-breve.js'; // owner 27/10/2026: la riga in corso dice da quanto

/**
 * Per quanto tempo una riga dice «ha appena risposto». Un minuto: abbastanza da vederlo tornando
 * allo schermo, poco abbastanza da non restare acceso su una sessione di mezz'ora fa.
 */
export const SEGNALE_NOVITA_MS = 60_000;

/** Tono del pallino per ogni stato: le classi `talos-dot--*` del mockup. */
const TONI = Object.freeze({
  attesa: 'warning',
  vivo: 'live',
  agenti: 'live', // owner 29/10/2026: la chat ha risposto, i suoi agenti lavorano ancora
  'in-pausa': 'warning', // C3 tappa 4: ambra, come «In pausa» nell'elenco degli agenti
  /* owner 23/10/2026 sera (mobile e desktop): l'ultimo giro finito in errore non giudica la chat — «da riprendere», ambra come
     «aspetta te», non rosso. La chat si riprende scrivendo; il guasto resta detto nel titolo della riga (`helpError`). */
  errore: 'warning',
  successo: 'success',
  // interrotta / ignoto / pendente: pallino senza tono, come «interrotta» nel mockup.
});

/** Le parole del mockup per ogni stato: CHIAVI del dizionario, risolte quando si disegna (mai al caricamento del modulo). */
const ETICHETTE = Object.freeze({
  attesa: 'processi.session.stateWaitingForYou',
  vivo: 'processi.session.stateRunning',
  interrotto: 'processi.session.stateInterrupted',
  errore: 'processi.session.stateError',
  /*
   * ⛔⛔ 07/9, misurato: premi «ferma», il giro si chiude come chiedevi, e la riga diceva
   * **«errore»** — perche il giro finisce con un `RunError` di codice `fermato` e l'elenco
   * conosceva solo l'esito, non il motivo. Fermare non e sbagliare, e nemmeno concludere.
   * Ricerca 07/09/2026: un annullamento chiesto dalla persona non e ne
   * `end_turn` (fa sembrare completamento uno stop) ne `agent_error` (fa sembrare guasto un gesto
   * voluto): e un terzo esito. Qui si chiama «fermata».
   */
  fermata: 'processi.session.stateStopped',
  'in-pausa': 'processi.session.statePaused',
  successo: 'processi.session.stateDone',
  ignoto: 'processi.session.stateDoneNoOutcome',
  pendente: 'processi.session.statePending',
});

/**
 * Lo stato di una sessione dai campi che il server manda già.
 * @param {object} sessione una riga di `GET /api/v1/sessions`
 * @returns {{classe:string, testo:string, tono:string|null}}
 */
export function statoSessione(sessione) {
  let classe;
  /* ⛔ 24/09/2026 — anche una DOMANDA aperta chiede qualcosa alla persona, e dopo un riavvio resta rispondibile (decisione
     owner 29): prima la riga diceva «interrotta · scrivi per riprenderla», cioè il contrario di ciò che serve. */
  // 24/09/2026, decisione owner 39: anche un PIANO che aspetta la scelta (e dopo un riavvio resta approvabile).
  // 02/10/2026: anche un server MCP che chiede dati o di aprire una pagina aspetta la persona.
  // C2-R7 (owner 08/10/2026 sera): anche una DISCENDENTE (figlia, nipote) che aspetta la persona — la carta sta nella chat di questa
  if (sessione.inAttesaApprovazione || sessione.inAttesaDomanda || sessione.inAttesaPiano || sessione.inAttesaRichiestaMcp || sessione.inAttesaDiscendente) classe = 'attesa';
  /*
   * ⛔ 06/9, prova T05-D3 — l'ordine era invertito rispetto alla convenzione dichiarata in cima a
   * questo file, e il difetto si vedeva a schermo: quattro sessioni delle 16:02-16:08 dicevano
   * ancora «in corso» alle 18:32. Il server manda `conclusa:false` E `interrotta:true` per una
   * sessione uccisa dalla morte del processo (session-registry, ripristino: `interrotta: !conclusa`),
   * e `!conclusa` intercettava il caso prima che `interrotta` potesse parlare. Risultato: una
   * sessione che NESSUNO sta eseguendo restava «in corso» per sempre, col pallino vivo.
   * ⛔ `interrotta` si azzera quando un giro riparte (session-registry, `voce.interrotta = false`):
   *    metterla per prima non può quindi spegnere una sessione davvero viva.
   * Stesso difetto trovato altrove (letto 06/09/2026): l'interfaccia web mostra uno spinner di
   * pensiero permanente dopo un'interruzione dello stream o un riavvio del server — e la
   * conclusione è la stessa, l'interfaccia
   * deve dichiarare il giro interrotto perché il worker non riprende dopo la morte del processo.
   */
  else if (sessione.interrotta) classe = 'interrotto';
  else if (!sessione.conclusa) classe = 'vivo';
  /* Owner 29/10/2026 sera, «Stop anche a chat ferma» (bozzetto approvato): la chat ha già risposto ma i suoi agenti (tutto l'albero)
     lavorano ancora — non è «conclusa» per chi la guarda. Il numero lo dà il server (`discendentiAlLavoro`, session-registry `elenca`). */
  else if (Number(sessione.discendentiAlLavoro) > 0) classe = 'agenti';
  // /goal G6 (15/10/2026): conclusa senza nessun giro — una chat nata ferma aspetta il suo primo messaggio, non ha un esito
  else if (sessione.primoMessaggioAtteso === true) classe = 'pendente';
  // ⛔ il motivo VINCE sull'esito: «fermata» e «giri finiti» sono chiusure previste, non guasti.
  else if (sessione.ultimoEsito === 'errore' && sessione.motivoChiusura === 'fermata') classe = 'fermata';
  // C3 tappa 4 (review Y-4B-1): una delega in pausa chiude con un RunError «in-pausa» — né guasto né fine
  else if (sessione.ultimoEsito === 'errore' && sessione.motivoChiusura === 'in-pausa') classe = 'in-pausa';
  else if (sessione.ultimoEsito === 'errore') classe = 'errore';
  else if (sessione.ultimoEsito === 'successo') classe = 'successo';
  else classe = 'ignoto';
  /*
   * Il MOTIVO di chiusura, quando è noto (dalla rotta /metrics: «giri-finiti»,
   * «errore», «fermata»), è più utile della sola parola «errore»: è quello che
   * il mockup mostra («giri finiti»). Se non c'è, non si inventa.
   */
  const testo = classe === 'agenti' ? tn('processi.session.stateAgentsOne', 'processi.session.stateAgentsMany', Number(sessione.discendentiAlLavoro))
    : classe === 'errore' && sessione.motivoChiusura === 'giri-finiti' ? tr('processi.session.stateTurnLimit') : tr(ETICHETTE[classe]);
  /*
   * ⛔ 06/9, misurato sullo screenshot: «interrotta · scrivi per riprenderla» TRONCAVA la riga e si
   * mangiava il nome del modello — il consiglio rubava l'informazione. In 180 px l'etichetta resta
   * corta come le sorelle («conclusa», «in corso»); il come-si-riparte vive nel titolo della riga,
   * dove non costa niente a nessuno (ricerca del 06/09/2026: offrire la ripresa,
   * non gridarla).
   */
  let aiuto = null;
  if (classe === 'interrotto') aiuto = tr('processi.session.helpInterrupted');
  else if (classe === 'attesa' && sessione.inAttesaDomanda) aiuto = tr('processi.session.helpQuestion');
  else if (classe === 'attesa' && sessione.inAttesaPiano) aiuto = tr('processi.session.helpPlan');
  else if (classe === 'attesa' && sessione.inAttesaRichiestaMcp) aiuto = tr('processi.session.helpMcp');
  else if (classe === 'fermata') aiuto = tr('processi.session.helpStopped');
  else if (classe === 'in-pausa') aiuto = tr('processi.session.helpPaused');
  /* S4 O2 (03/11/2026): il modello ha rifiutato (`motivoChiusura: 'rifiuto'` dal server) — non è un guasto, e l'unico rimedio è un altro
     modello (FE-051); la parola della riga resta «da riprendere» */
  else if (classe === 'errore' && sessione.motivoChiusura === 'rifiuto' && sessione.categoriaRifiuto === 'cyber') aiuto = tr('processi.session.helpRefusedCyber'); // A1 cyber
  else if (classe === 'errore' && sessione.motivoChiusura === 'rifiuto') aiuto = tr('processi.session.helpRefused');
  else if (classe === 'errore' && sessione.motivoChiusura !== 'giri-finiti') aiuto = tr('processi.session.helpError');
  return { classe, testo, tono: TONI[classe] ?? null, aiuto };
}

/**
 * L'ora come nel mockup: «18:09» se oggi, «ieri», poi «2 g»…, e la data
 * corta oltre la settimana. Il momento di riferimento si passa da fuori, così
 * la prova non dipende dall'orologio della macchina.
 */
/* 0.2.10: written by hand, because `toLocaleTimeString`/`toLocaleDateString` build a formatter at EVERY row (19-30 ms of the start with 200
   conversations). Same characters as `it-IT`/`en-GB` with two digits and `en-US` with the short month: `ora-compatta-avvio.test.mjs`. */
const dueCifre = (n) => String(n).padStart(2, '0');
const MESI_INGLESI = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function oraCompatta(iso, adesso = new Date()) {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '';
  const giorno = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const differenza = Math.round((giorno(adesso) - giorno(data)) / 86_400_000);
  const inglese = linguaCorrenteDiT() === 'en';
  if (differenza <= 0) return `${dueCifre(data.getHours())}:${dueCifre(data.getMinutes())}`;
  if (differenza === 1) return tr('processi.session.yesterday');
  if (differenza < 7) return tr('processi.session.daysShort', { n: differenza });
  return inglese ? `${MESI_INGLESI[data.getMonth()]} ${data.getDate()}` : `${dueCifre(data.getDate())}/${dueCifre(data.getMonth() + 1)}`;
}

/**
 * Solo il nome del modello, senza il fornitore davanti.
 * ⛔ R-08, 13/09 (giro da utente nuovo): per un modello locale la riga stampava la targa intera
 * «local:Qwen-Qwen3-0-6B-GGUF-23749fef-Qwen3-0-6B-Q8-0-gguf» — un nome tecnico a schermo.
 * Ora passa dallo stesso lettore di targhe del piede della chat (`nomeModelloUmano`).
 */
export function nomeModello(modello) {
  if (typeof modello !== 'string' || modello.trim() === '') return null;
  /* ⛔ Revisione a blocco 9 (nota sulla Home): il ripiego è la targa SENZA bordi, o niente — «local:   » scriveva uno span di spazi */
  if (/^local:/i.test(modello.trim())) return nomeModelloUmano(modello) || modello.trim().replace(/^local:/i, '').trim() || null;
  return nomeModelloUmano(modello); // una regola sola: anche il prefisso `fornitore:` se ne va (11/10/2026)
}

function el(documentObj, tag, className, testo) {
  const nodo = documentObj.createElement(tag);
  if (className) nodo.className = className;
  if (testo !== undefined && testo !== null) nodo.textContent = String(testo);
  return nodo;
}

/**
 * Crea la riga. Il markup è ESATTAMENTE quello del mockup:
 *
 *   <button class="talos-session-item" data-c="SessionItem" [aria-current="true"]>
 *     <span><span class="talos-session-item__title">…</span>
 *           <span class="talos-session-item__sub"><span class="talos-dot talos-dot--sm [talos-dot--tono]"></span><span class="talos-session-item__state">stato · modello</span></span></span>
 *     <span class="talos-session-item__aside"><span>ora</span><span>N giri</span></span>
 *   </button>
 *
 * @param {object} sessione riga dell'API (+ `motivoChiusura` se noto)
 * @param {object} opzioni
 * @param {Document} [opzioni.document]
 * @param {boolean} [opzioni.corrente] è la sessione aperta
 * @param {Date} [opzioni.adesso]
 * @param {boolean} [opzioni.pendente] riga «Nuova · cartella» in attesa del primo messaggio
 * @param {{attiva:boolean, selezionata:boolean, onToggle:(checked:boolean)=>void}} [opzioni.selezione]
 * @param {(event:Event)=>void} [opzioni.onApri]
 * @param {(event:MouseEvent)=>void} [opzioni.onMenu]
 */
/**
 * Il nome da mettere a schermo quando la sessione non ne ha uno scelto dall'owner.
 * ⛔ 07/9, visto nel velo Albero e nella sidebar: le sessioni senza nome si chiamavano
 *   «libero:full-access · fork» — l'identificatore interno, che la regola sui nomi tecnici vieta a
 *   schermo e che non dice niente a chi rilegge domani. `libero:<cartella>` è la forma che il
 *   client genera per un compito libero: la parte dopo i due punti è la cartella, e quella si legge.
 * ⛔ Non inventa: se il taskId non è di una forma conosciuta lo mostra com'è, così un nome nuovo
 *   si vede subito invece di sparire dentro una parola generica.
 */
export function nomeLeggibileSessione(taskId) {
  const grezzo = String(taskId || '').trim();
  if (!grezzo) return tr('processi.session.untitled');
  if (grezzo.startsWith('libero:')) {
    const dove = grezzo.slice('libero:'.length).trim();
    if (!dove || dove === 'default') return tr('processi.session.freeTask');
    if (dove === 'full-access' || dove === 'workspace-launch') return tr('processi.session.freeTaskChosenByHand');
    return tr('processi.session.freeTaskIn', { dove });
  }
  /*
   * ⛔ 08/09 — questa riga metteva a schermo `Delega · e02f5d85-b610-4e3b-…`: l'id della MADRE,
   *   identico per tutte le sue figlie (due righe indistinguibili) e un identificatore grezzo, che
   *   la regola sui nomi tecnici vieta. Visto nella foto della barra appena le figlie sono state
   *   annidate — prima non si notava perché nessuno guardava quelle righe.
   * ⇒ Il nome di una figlia è il suo COMPITO (`taskDelega`, che ora esce dall'elenco); qui resta
   *   solo il ripiego per quando il compito non c'è, e senza id.
   */
  if (grezzo.startsWith('delega:')) return tr('processi.session.subAgent');
  return grezzo;
}

/**
 * ⛔⛔⛔ BC-36 + BC-37 (12/09/2026) — L'IDENTITÀ DI UNA SESSIONE APERTA HA UNA FONTE SOLA.
 *
 * I due difetti che l'hanno fatta nascere, misurati sul banco (porta 4196, copia dello store):
 *   · **BC-37** — la STESSA sessione `dbf70964` aperta due volte portava due nomi. Con l'elenco già
 *     in memoria: «Rispondi solo: uno.». Con l'elenco ancora per strada: «Sessione senza nome»
 *     («Compito libero · cartella scelta a mano» quando il chiamante passa anche il `taskId`) — e
 *     **restava così anche 6 secondi dopo**, cioè non si correggeva mai. Il nome dipendeva da quale
 *     dato arrivava prima, non dalla sessione.
 *   · **BC-36** — la testata del turno diceva «Compito libero · harness-ui · **Accesso pieno**» e il
 *     chip del composer, sullo stesso schermo, «**Scrive nel progetto**»: chi apriva la sessione col
 *     solo id non passava nessuna impostazione, e il chip cadeva sul DEFAULT invece che sul permesso
 *     vero della sessione.
 *
 * ⇒ Una funzione PURA, qui accanto a `nomeLeggibileSessione`, che dichiara la precedenza **una volta
 *   sola** e dice anche DA DOVE viene la risposta (`fonte`). L'ordine è lo stesso che `creaSessionItem`
 *   usa già per la riga nella barra — è il punto: la testata e la barra non possono più dire due cose
 *   diverse sulla stessa sessione.
 *
 * ⛔ `fonte: 'ripiego'` non è un nome: è la dichiarazione che nessuno ha ancora detto come si chiama
 *   questa sessione. Chi chiama deve andare a CHIEDERLO (l'elenco del server), non tenerselo.
 *
 * @param {object} input
 * @param {string|null} [input.nome] il nome che il chiamante ha già a schermo (scelto dall'owner)
 * @param {object|null} [input.impostazioni] la riga di sessione passata dal chiamante
 * @param {object|null} [input.dallElenco] la riga dello stesso id in `GET /api/v1/sessions`
 * @param {string|null} [input.taskId] ultimo appiglio, quando non c'è nessuna riga
 * @returns {{nome:string, fonte:'esplicito'|'nome-salvato'|'compito-delega'|'ripiego', contratto:object|null}}
 */
export function identitaSessione({ nome = null, impostazioni = null, dallElenco = null, taskId = null } = {}) {
  const pulito = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
  const contratto = impostazioni || dallElenco || null;
  const esplicito = pulito(nome);
  if (esplicito) return { nome: esplicito, fonte: 'esplicito', contratto };
  const salvato = pulito(impostazioni?.nome) || pulito(dallElenco?.nome);
  if (salvato) return { nome: salvato, fonte: 'nome-salvato', contratto };
  const delega = pulito(impostazioni?.taskDelega) || pulito(dallElenco?.taskDelega);
  if (delega) return { nome: delega, fonte: 'compito-delega', contratto };
  return {
    nome: nomeLeggibileSessione(pulito(taskId) || pulito(impostazioni?.taskId) || pulito(dallElenco?.taskId)),
    fonte: 'ripiego',
    contratto,
  };
}

/**
 * Riordina l'elenco piatto di `GET /api/v1/sessions` in un ALBERO DI DELEGA: ogni figlia subito
 * sotto la sua madre, e una profondità con cui indentarla.
 *
 * ⛔ 08/09/2026 — l'owner l'ha visto dal vivo: dopo una delega la barra mostrava le figlie sciolte
 *   accanto alla madre, come tre lavori indipendenti. Il frontend non poteva fare di meglio: il
 *   legame (`padreId`) non usciva dal server. Ora esce, e questa funzione lo usa.
 *
 * ⭐ Ricerca 08/09/2026 — le figlie NON si nascondono: `nesquena/hermes-webui` #1004 dice che vanno
 *   mostrate «as a delegation tree rather than collapsed… should remain visible as a tree», e la
 *   Control UI di OpenClaw annida le righe sotto una madre espandibile, dove aprire una figlia
 *   «preserva la gerarchia». ⛔ Il modo di sbagliare è documentato tre volte — OpenClaw #89249 (il
 *   selettore diventa inusabile, «1 / 177», tutto il resto sono figlie), opencode #14053 (la Web UI
 *   mostra le figlie che la TUI filtra) e la stessa lamentela su Codex: una barra allagata di
 *   sessioni che nessuno ha aperto. Annidare risolve entrambi: si vedono, ma sotto la loro madre.
 *
 * ⛔ Non inventa e non perde niente: una figlia la cui madre non è nell'elenco (madre cancellata,
 *   elenco filtrato) resta al primo livello invece di sparire — perdere una sessione dalla barra è
 *   peggio che mostrarla senza il suo posto. La profondità è limitata a 1 livello di rientro perché
 *   `LIMITE_PROFONDITA_DELEGA` era 2 (dal G1 A2a è 3: le nipoti restano sullo stesso rientro, la vista ad albero è del G1 A2b): è la stessa domanda che Zed #57481 lascia aperta («how deeply
 *   nested before flattening»), e da noi ha già una risposta.
 *
 * ⛔ 08/09, owner: «facciano capire con una linea tree che sono correlate a quella sessione padre».
 *   La linea la disegna il CSS, ma sapere QUALE riga è l'ultima del suo gruppo è una domanda
 *   sull'albero, non sullo stile: senza `ultima`, il tronco verticale proseguirebbe nel vuoto sotto
 *   l'ultima figlia. L'elenco è già in ordine di visita (una madre, poi tutta la sua discendenza),
 *   quindi «ultima del gruppo» si legge guardando la prima riga successiva che NON è una sua
 *   discendente: se non esiste, o è meno profonda, questa era l'ultima.
 *
 * @param {Array<object>} elenco righe dell'API, nell'ordine in cui arrivano (più recenti prima)
 * @returns {Array<{sessione:object, profondita:number, ultima:boolean}>}
 */
/*
 * ⛔ 09/09 — trovato nella FOTO del giro con delega: le due figlie si chiamavano
 * «crea un file chiamato parte1.md…» e «crea un file chiamato parte2.md…», e nella riga della barra
 * ne entrano ~28 caratteri: a schermo erano DUE RIGHE IDENTICHE, «crea un file chiamato par…». Il nome
 * era giusto (è il compito vero, curato poche ore prima); a mancare era ciò che DISTINGUE.
 *
 * ⇒ Fra sorelle, le parole che hanno tutte in comune non distinguono niente: si tolgono, e al loro
 *   posto va un'ellissi che dice che il compito comincia prima. «crea un file chiamato…» sparisce,
 *   «…parte1.md con tre righe sul registro dei processi» resta.
 *
 * ⛔ Tre guardie, perché una cura non deve mai peggiorare il caso normale:
 *   · serve più di una sorella (con una sola non c'è niente da distinguere);
 *   · il prefisso comune si taglia su un confine di PAROLA e deve valere la pena (≥ 12 caratteri):
 *     togliere «crea » non aiuta nessuno e fa perdere l'inizio della frase;
 *   · dopo il taglio deve restare abbastanza testo (≥ 6 caratteri), altrimenti si tiene il nome intero.
 *  Se una qualunque non è soddisfatta, i nomi tornano immutati: nel dubbio si mostra il compito vero.
 */
export function prefissoComuneDiParole(nomi) {
  const righe = (Array.isArray(nomi) ? nomi : []).map((n) => String(n ?? ''));
  if (righe.length < 2 || righe.some((n) => !n)) return '';
  let comune = righe[0];
  for (const n of righe.slice(1)) {
    let i = 0;
    while (i < comune.length && i < n.length && comune[i] === n[i]) i += 1;
    comune = comune.slice(0, i);
    if (!comune) return '';
  }
  // il taglio cade su un confine di parola: mezza parola in comune non è un prefisso, è un troncamento
  const ultimoSpazio = comune.lastIndexOf(' ');
  return ultimoSpazio > 0 ? comune.slice(0, ultimoSpazio + 1) : '';
}

/** I nomi delle sorelle senza le parole che hanno tutte in comune. Immutati se la cura non serve. */
export function nomiDistintiFraSorelle(nomi, { minimoPrefisso = 12, minimoResto = 6 } = {}) {
  const righe = (Array.isArray(nomi) ? nomi : []).map((n) => String(n ?? ''));
  const comune = prefissoComuneDiParole(righe);
  if (comune.trim().length < minimoPrefisso) return righe;
  const tagliati = righe.map((n) => n.slice(comune.length).trim());
  if (tagliati.some((n) => n.length < minimoResto)) return righe;
  return tagliati.map((n) => `\u2026${n}`);
}

export function ordinaSessioniAdAlbero(elenco) {
  const righe = Array.isArray(elenco) ? elenco.filter(Boolean) : [];
  const presenti = new Set(righe.map((s) => s.sessionId));
  const figliePer = new Map();
  for (const s of righe) {
    const padre = s.padreId && presenti.has(s.padreId) ? s.padreId : null;
    if (!padre) continue;
    if (!figliePer.has(padre)) figliePer.set(padre, []);
    figliePer.get(padre).push(s);
  }
  // le figlie in ordine di AVVIO (la prima delegata prima), all'opposto dell'elenco delle madri:
  // dentro un albero l'ordine di lettura è quello in cui il lavoro è stato distribuito
  for (const gruppo of figliePer.values()) {
    gruppo.sort((a, b) => String(a.avviataAlle ?? '').localeCompare(String(b.avviataAlle ?? '')));
  }
  /*
   * ⛔ Il nome distintivo si può calcolare SOLO qui: dipende dalle sorelle, e una riga da sola non sa
   * di averne. Non si tocca la sessione (è il dato del server): il nome viaggia accanto alla riga.
   */
  const distintivoPer = new Map();
  for (const gruppo of figliePer.values()) {
    const nomi = nomiDistintiFraSorelle(gruppo.map((f) => f.taskDelega ?? ''));
    gruppo.forEach((f, i) => { if (nomi[i] && nomi[i] !== f.taskDelega) distintivoPer.set(f.sessionId, nomi[i]); });
  }
  const fatte = new Set();
  const fuori = [];
  const scendi = (sessione, profondita) => {
    if (fatte.has(sessione.sessionId)) return; // una catena circolare non deve appendere la barra
    fatte.add(sessione.sessionId);
    fuori.push({ sessione, profondita });
    for (const figlia of figliePer.get(sessione.sessionId) ?? []) scendi(figlia, profondita + 1);
  };
  /*
   * ⭐⭐⭐ LE SESSIONI IN CORSO SALGONO IN CIMA. Owner, 11/09: «una cosa importantissima: nella
   * barra laterale, fare salire automaticamente in cima le sessioni in corso».
   *
   * ⛔ Si ordinano solo le RADICI, mai le figlie: una figlia sta sotto la sua madre perché quella è
   *   la sua storia, e staccarla per anzianità renderebbe illeggibile l'albero della delega.
   * ⛔ Una radice conta come viva anche se è una sua DISCENDENTE a lavorare: l'albero è vivo, e
   *   nascondere in fondo la madre di una figlia che sta girando è il caso peggiore — è proprio
   *   quella che si vuole guardare.
   * ⛔ E l'ordine dentro i due gruppi NON cambia: `sort` in JavaScript è stabile (ES2019), quindi
   *   le vive restano fra loro nell'ordine che avevano, e così le altre. Ricerca 11/09/2026: il
   *   rimescolamento a ogni attività è un difetto noto e odiato — ChatGPT riordina per
   *   `updated_at` e «una chat di sei mesi fa salta in cima appena scrivi», e sul forum di Cursor
   *   c'è una richiesta esplicita di un ordine che NON si riordini da solo. Qui l'unica cosa che
   *   muove una riga è passare da viva a non viva: non un token che arriva.
   */
  const vivaPer = new Map();
  const discendenzaViva = (sessione, visti = new Set()) => {
    if (visti.has(sessione.sessionId)) return false; // una catena circolare non deve appendere la barra
    visti.add(sessione.sessionId);
    /* ⛔ `statoSessione` torna un OGGETTO (`{classe, testo, tono, aiuto}`), non una stringa: il
       confronto diretto era sempre falso, e i test l'hanno preso al primo colpo. */
    const classe = statoSessione(sessione).classe;
    if (classe === 'vivo' || classe === 'attesa') return true;
    return (figliePer.get(sessione.sessionId) ?? []).some((f) => discendenzaViva(f, visti));
  };
  /*
   * ⭐ E FRA LE VIVE COMANDA CHI HA PARLATO PER ULTIMO. Owner, 11/09: «se ne ho tre e quelle più in
   *   basso mandano un messaggio, dopo un attimo sale in cima e viene segnalato».
   * ⛔ L'istante è quello dell'ultima risposta FINITA del modello (`ultimaRispostaAlle`, segnato dal
   *   server su `TextMessageEnd`): non a ogni token, o la barra si rimescolerebbe sotto le dita
   *   mentre il modello scrive — e un elenco che salta mentre lo leggi è il difetto che la ricerca
   *   dell'11/09 trova odiato ovunque (ChatGPT riordina per `updated_at`; sul forum di Cursor
   *   chiedono esplicitamente un ordine che non si riordini da solo).
   * ⇒ Qui si muove **una riga alla volta e solo a risposta finita**: è un movimento che RACCONTA
   *   qualcosa, non rumore.
   * ⛔ Di una madre vale la risposta più recente di TUTTO il suo albero: se a parlare è la figlia,
   *   è l'albero ad aver detto qualcosa.
   */
  const parlatoPer = new Map();
  const ultimaVoceDellAlbero = (sessione, visti = new Set()) => {
    if (visti.has(sessione.sessionId)) return '';
    visti.add(sessione.sessionId);
    const mia = String(sessione.ultimaRispostaAlle ?? '');
    const figlie = (figliePer.get(sessione.sessionId) ?? []).map((f) => ultimaVoceDellAlbero(f, visti));
    return [mia, ...figlie].sort().at(-1) ?? '';
  };
  const radici = righe.filter((s) => !(s.padreId && presenti.has(s.padreId)));
  for (const r of radici) {
    vivaPer.set(r.sessionId, discendenzaViva(r));
    parlatoPer.set(r.sessionId, ultimaVoceDellAlbero(r));
  }
  const ordinate = [...radici].sort((a, b) => {
    const viva = Number(vivaPer.get(b.sessionId)) - Number(vivaPer.get(a.sessionId));
    if (viva !== 0) return viva;
    /* Fra due vive: la più recente in cima. Fra due ferme: nessun riordino, resta com'era. */
    if (!vivaPer.get(a.sessionId)) return 0;
    return String(parlatoPer.get(b.sessionId) ?? '').localeCompare(String(parlatoPer.get(a.sessionId) ?? ''));
  });
  for (const s of ordinate) scendi(s, 0);
  // ⛔ AL CONTRARIO: nessuna riga si perde per strada, nemmeno dentro un ciclo di padri
  for (const s of righe) if (!fatte.has(s.sessionId)) fuori.push({ sessione: s, profondita: 0 });
  return fuori.map((v, i) => {
    // la prima riga successiva che non è una sua discendente: se manca, o è più in alto, è l'ultima
    const dopo = fuori.slice(i + 1).find((altra) => altra.profondita <= v.profondita);
    return { ...v, ultima: !dopo || dopo.profondita < v.profondita, nomeDistintivo: distintivoPer.get(v.sessione.sessionId) ?? null };
  });
}

/*
 * \u26d4 TACCUINO (09/10/2026, owner dopo la ricerca `RICERCA-COLONNA-SESSIONI-CONTEGGIO-2026-10-09.md`) \u2014 IL CONTEGGIO \u00c8
 *   ICONA + NUMERO. Con \u00abrichieste al modello\u00bb la colonna stretta riduceva i titoli a \u00abCO\u2026\u00bb (misurato sulla 4176).
 *   Nessuno degli otto concorrenti letti mette una parola lunga accanto al titolo: Goose icona + numero
 *   (`SessionListView.tsx:748-753`), Pi il numero nudo (`session-selector.ts:472-475`), Hermes a una riga, OpenCode, Codex e Zed
 *   niente. La frase intera resta nel suggerimento e per i lettori di schermo (`.sr-only`); icona e numero sono `aria-hidden`.
 *   Il segno `data-conteggio` dice a `aggiornaSessionItem` dov'\u00e8; `data-giri` quale numero porta (\u00abse niente \u00e8 cambiato
 *   non si tocca il DOM\u00bb). Un DOM senza `createElementNS` (le prove unitarie) riceve il solo testo.
 */
const SVG_NS_CONTEGGIO = 'http://www.w3.org/2000/svg';
function scriviConteggio(nodo, giri, spiegazione) {
  const frase = tn('processi.session.turnOne', 'processi.session.turnMany', giri);
  const precedente = typeof nodo.title === 'string' && nodo.title.includes('\n') ? nodo.title.split('\n').slice(1).join('\n') : null;
  const motivo = spiegazione === undefined ? precedente : spiegazione;
  const titolo = motivo ? `${frase}\n${motivo}` : frase;
  const stesso = nodo.dataset ? nodo.dataset.giri === String(giri) : nodo.textContent === frase; // senza dataset (DOM finto): il testo
  if (stesso && (nodo.title === undefined || nodo.title === titolo)) return false;
  const doc = nodo.ownerDocument;
  if (doc && typeof doc.createElementNS === 'function' && typeof nodo.replaceChildren === 'function') {
    const svg = doc.createElementNS(SVG_NS_CONTEGGIO, 'svg');
    svg.setAttribute('class', 'i i--xs');
    svg.setAttribute('aria-hidden', 'true');
    const use = doc.createElementNS(SVG_NS_CONTEGGIO, 'use');
    use.setAttribute('href', '#i-sparkles');
    svg.append(use);
    const numero = el(doc, 'span', 'talos-session-item__conto', String(giri));
    numero.setAttribute('aria-hidden', 'true');
    nodo.replaceChildren(svg, numero, el(doc, 'span', 'sr-only', frase));
  } else nodo.textContent = frase;
  nodo.title = titolo;
  if (nodo.dataset) { nodo.dataset.conteggio = ''; nodo.dataset.giri = String(giri); }
  return true;
}

/**
 * N1 \u2014 aggiorna una riga GI\u00c0 disegnata, senza ricostruirla.
 *
 * \u26d4 Sul posto, e non \u00e8 un vezzo: ricostruire la riga a ogni evento le farebbe perdere il fuoco
 *   sotto le dita di chi naviga da tastiera, e la farebbe lampeggiare a ogni token che arriva.
 * \u26d4 Tocca solo ci\u00f2 che \u00e8 CAMBIATO: scrivere lo stesso testo nel DOM cancella comunque la selezione
 *   di chi stava leggendo, ed \u00e8 il difetto che il blocco di codice della chat ha gi\u00e0 pagato.
 * \u26d4 Il conteggio dei giri parla della SESSIONE, non dell'ultimo invio (CB-04, 06/09): chi chiama
 *   passa il totale, non l'usage del turno.
 *
 * @param {Element} riga la `.talos-session-item` da aggiornare
 * @param {{stato?:{classe:string,testo:string,tono:string|null}, modello?:string|null, giri?:number|null}} dati
 * @returns {boolean} `true` se qualcosa \u00e8 davvero cambiato
 */
export function aggiornaSessionItem(riga, dati = {}) {
  if (!riga || typeof riga.querySelector !== 'function') return false;
  let cambiato = false;

  const stato = dati.stato;
  if (stato && typeof stato.classe === 'string') {
    if (riga.dataset.sessionState !== stato.classe) { riga.dataset.sessionState = stato.classe; cambiato = true; }
    const pallino = riga.querySelector('.talos-dot');
    if (pallino) {
      const classe = `talos-dot talos-dot--sm${stato.tono ? ` talos-dot--${stato.tono}` : ''}`;
      if (pallino.className !== classe) { pallino.className = classe; cambiato = true; }
    }
    const testo = riga.querySelector('.talos-session-item__state');
    if (testo) {
      /* Il modello sta nella stessa frase dello stato: se chi chiama non lo passa si tiene quello
         che c'\u00e8 gi\u00e0 a schermo, invece di cancellarlo. */
      const modello = dati.modello === undefined
        ? (testo.textContent.includes(' \u00b7 ') ? testo.textContent.split(' \u00b7 ').slice(1).join(' \u00b7 ') : null)
        : dati.modello;
      const frase = modello ? `${stato.testo} \u00b7 ${modello}` : stato.testo;
      if (testo.textContent !== frase) { testo.textContent = frase; cambiato = true; }
    }
  }

  if (Number.isFinite(dati.giri) && dati.giri > 0) {
    const aside = riga.querySelector('.talos-session-item__aside');
    if (aside) {
      /* L'ultimo figlio dell'aside \u00e8 il conteggio, quando c'\u00e8: si riconosce dal suo segno, non dalla
         posizione \u2014 una riga senza giri ha l\u00ec solo l'ora, e sovrascriverla direbbe l'ora sbagliata.
         \u26d4 TACCUINO (09/10/2026): si riconosceva dalla PAROLA (`giro|giri|turns`), e quando il conteggio \u00e8 diventato
         \u00abrichieste al modello\u00bb (owner 09/10) la parola non c'era pi\u00f9: a ogni aggiornamento un conteggio NUOVO accanto
         al vecchio (preso dalla prova N1 \u00abse niente \u00e8 cambiato non si tocca il DOM\u00bb). Ora il segno `data-conteggio`, messo
         da chi lo crea (qui e in `creaSessionItem`); la parola resta come ripiego per le righe disegnate prima, in tutte e due
         le forme e le due lingue. */
      const ultimo = aside.lastElementChild;
      const eIlConteggio = ultimo && (ultimo.dataset?.conteggio !== undefined || /\b(?:gir[oi]|turns?|richiest[ae]|requests?)\b/.test(ultimo.textContent || ''));
      if (eIlConteggio) {
        if (scriviConteggio(ultimo, dati.giri)) cambiato = true;
      } else {
        const nuovo = riga.ownerDocument.createElement('span');
        scriviConteggio(nuovo, dati.giri, null);
        aside.append(nuovo);
        cambiato = true;
      }
    }
  }

  return cambiato;
}

export function creaSessionItem(sessione, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const riga = el(documentObj, 'button', 'talos-session-item');
  riga.type = 'button';
  riga.setAttribute('data-c', 'SessionItem');
  if (opzioni.corrente) riga.setAttribute('aria-current', 'true');
  if (sessione.sessionId) riga.dataset.realSessionId = sessione.sessionId;
  /*
   * ⭐ «HA APPENA RISPOSTO». Owner, 11/09: la sessione che parla sale in cima «e viene segnalato,
   *   con dei segnali pallini, cose abbastanza semplici e non invasive».
   * ⛔ Il segnale dura quanto la novità: `SEGNALE_NOVITA_MS` dopo l'ultima risposta finita, poi
   *   sparisce da sé al primo ridisegno. Un segnale che resta acceso per sempre smette di
   *   significare «guarda qui» e diventa decorazione — e la riga della sessione aperta non lo porta
   *   mai, perché quella la stai già guardando.
   */
  /* ⛔ 24/10 (revisione avversaria, REV-R3): «aperta» e «evidenziata» sono due cose. Dal 23/10 l'evidenza (`corrente`) vale solo
     con la chat a schermo, ma la sessione aperta resta quella che hai appena lasciato: non riceve l'alone di «ha appena risposto». */
  const aperta = opzioni.aperta ?? opzioni.corrente;
  const quando = Date.parse(sessione.ultimaRispostaAlle ?? '');
  const adessoMs = (opzioni.adesso instanceof Date ? opzioni.adesso : new Date()).getTime();
  if (Number.isFinite(quando) && !aperta && adessoMs - quando <= SEGNALE_NOVITA_MS) {
    riga.dataset.novita = 'si';
  }

  const etichetta = opzioni.pendente
    ? tr('processi.session.newInFolder', { cartella: sessione.nomeCartella || '' })
    // ⭐ 08/09: una figlia si chiama col suo compito — un nome scelto a mano vince comunque
    // ⛔ `nomeDistintivo` prima di `taskDelega`: fra sorelle è lo stesso compito senza le parole che
    //    hanno tutte in comune — senza, a schermo due deleghe diverse sono la stessa riga troncata.
    : `${(nomeAutomaticoDiDelega(sessione) && opzioni.nomeDistintivo) || sessione.nome || opzioni.nomeDistintivo || sessione.taskDelega || nomeLeggibileSessione(sessione.taskId)}${sessione.forkDa ? ` · ${tr('processi.session.branch')}` : ''}`;
  const stato = opzioni.pendente ? { classe: 'pendente', testo: tr(ETICHETTE.pendente), tono: null } : statoSessione(sessione);
  riga.dataset.sessionState = stato.classe;
  if (stato.aiuto) riga.title = stato.aiuto; // il consiglio dove non ruba spazio alla riga

  const testo = el(documentObj, 'span');
  const titolo = el(documentObj, 'span', 'talos-session-item__title');
  scriviNomeConNumero(titolo, etichetta, documentObj);
  const sotto = el(documentObj, 'span', 'talos-session-item__sub');
  const pallino = el(documentObj, 'span', `talos-dot talos-dot--sm${stato.tono ? ` talos-dot--${stato.tono}` : ''}`);
  const modello = opzioni.pendente ? null : nomeModello(sessione.modello);
  sotto.append(pallino, el(documentObj, 'span', 'talos-session-item__state', modello ? `${stato.testo} · ${modello}` : stato.testo));
  testo.append(titolo, sotto);

  const aside = el(documentObj, 'span', 'talos-session-item__aside');
  if (!opzioni.pendente) {
    /* ⛔ Owner 27/10/2026 («Sì, tutte e due»): una conversazione che lavora dice «da 1m 35s» al posto dell'ora d'inizio, come il suo
       nodo nell'albero dei rami; finito il giro torna l'ora, che intanto resta nel suggerimento. Il conto parte dal giro VERO
       (`inizioGiroAlle` della riga dell'elenco, l'istante del RunStarted): senza, l'ora com'era. A destra e non dopo il modello,
       perché un nome lungo si taglia coi puntini e il contatore sparirebbe proprio lì. */
    const inizioGiroMs = stato.classe === 'vivo' ? Date.parse(sessione.inizioGiroAlle ?? '') : NaN;
    const ora = oraCompatta(sessione.avviataAlle, opzioni.adesso);
    if (Number.isFinite(inizioGiroMs)) {
      const tempo = el(documentObj, 'span', 'talos-session-item__tempo');
      tempo.dataset.sessioneDa = String(inizioGiroMs);
      if (ora) tempo.title = ora;
      segnaDurataSessione(tempo);
      aside.append(tempo);
      accendiOrologioSessioni(documentObj);
    } else aside.append(el(documentObj, 'span', null, ora));
    // ⛔ 06/9, CB-04: la riga dell'elenco parla della SESSIONE, quindi i giri sono quelli di
    //    tutta la conversazione: `usage` è il solo ultimo invio, e diceva «1 giro» su tre.
    /*
     * ⛔ 14/09, giro vero della coda: 7 invii, 6 fermati, e questa riga diceva «1 giro». Una chiamata partita e fermata è un
     *   giro vero senza consumo dichiarato (`giriFermati`, dal server): entra nel conto, e il titolo dice perché i token no.
     */
    const { giri, fermati } = giriDellaSessione(sessione);
    if (giri !== null && giri > 0) {
      const conto = el(documentObj, 'span');
      scriviConteggio(conto, giri, fermati > 0 ? spiegaGiriFermati(fermati) : null); // icona + numero, la frase nel suggerimento (TACCUINO 09/10)
      aside.append(conto);
    }
  }

  if (opzioni.selezione?.attiva) {
    /* La selezione multipla del monolite: una casella per riga, nel vocabolario del mockup (.talos-checkbox). */
    const casella = el(documentObj, 'input', 'talos-checkbox');
    casella.type = 'checkbox';
    casella.checked = Boolean(opzioni.selezione.selezionata);
    casella.dataset.sessionSelect = sessione.sessionId || '';
    casella.setAttribute('aria-label', tr('processi.session.select', { nome: etichetta }));
    casella.addEventListener('click', (event) => event.stopPropagation());
    casella.addEventListener('change', () => opzioni.selezione.onToggle?.(casella.checked));
    riga.append(casella);
    riga.classList.add('is-selection-mode');
    if (casella.checked) riga.classList.add('is-selected');
  }

  riga.append(testo, aside);
  if (typeof opzioni.onApri === 'function') riga.addEventListener('click', opzioni.onApri);
  if (typeof opzioni.onMenu === 'function') {
    riga.addEventListener('contextmenu', (event) => { event.preventDefault(); event.stopPropagation(); opzioni.onMenu(event); });
  }
  return riga;
}

/* L'orologio delle righe in corso: uno solo per tutto l'elenco, spento quando non c'è più una riga da contare (un ridisegno le
   ricrea: chi c'è si conta, chi è sparito no). `impostaOrologioSessioni` per le prove. */
let adessoSessioni = () => Date.now();
export function impostaOrologioSessioni(fn) { adessoSessioni = typeof fn === 'function' ? fn : () => Date.now(); }
function segnaDurataSessione(nodo) {
  const da = Number(nodo?.dataset?.sessioneDa);
  if (!Number.isFinite(da)) return;
  const testo = tr('processi.session.liveFor', { t: durataBreveRigaViva(Math.max(0, Math.floor(adessoSessioni() - da))) });
  if (nodo.textContent !== testo) nodo.textContent = testo;
}
let orologioSessioni = null;
function accendiOrologioSessioni(documentObj) {
  const finestra = documentObj?.defaultView ?? globalThis;
  if (orologioSessioni !== null || typeof finestra?.setInterval !== 'function') return;
  orologioSessioni = finestra.setInterval(() => {
    const tempi = typeof documentObj?.querySelectorAll === 'function' ? [...documentObj.querySelectorAll('[data-sessione-da]')] : [];
    if (!tempi.length) { finestra.clearInterval(orologioSessioni); orologioSessioni = null; return; }
    for (const nodo of tempi) segnaDurataSessione(nodo);
  }, 1000);
  orologioSessioni?.unref?.();
}

/** Proiezione della sidebar richiesta dall’owner: il catalogo completo resta intatto. */
export function sessioniRadice(elenco) {
  return (Array.isArray(elenco) ? elenco : []).filter(s => s && !s.padreId && !(Number(s.profonditaDelega) > 0));
}

/*
 * 15/10/2026 (foto del 4174 dopo la fusione del lotto 3B) — IL TITOLO AUTOMATICO SI TAGLIAVA A METÀ PAROLA.
 *   In «Riprendi il lavoro» una sessione si chiamava «…dimmi se la mia idea e concettualmen»: il client tagliava il primo messaggio a
 *   80 caratteri secchi, senza puntini, mentre il server ne derivava un altro con «...». E la prima cura contava i caratteri in modo
 *   diverso dal server: un titolo con emoji che qui stava negli 80 là veniva rifiutato in silenzio (revisione del bugfixer,
 *   REV-TITOLO-01).
 * ⇒ È la COPIA della regola del server, `src/titolo-breve.mjs` (`titoloBreve`): si conta per grafema (`Intl.Segmenter`), si ferma
 *   all'ultimo spazio non più indietro di metà del tetto, si toglie la punteggiatura in fondo e si chiude con «…»; `riserva` lascia
 *   posto a un suffisso. Il pacchetto del browser non importa moduli del server: `tests/titolo-breve-parita.test.mjs` (lato server)
 *   tiene uguali le due copie su un elenco di casi. Si cambia una, si cambia l'altra.
 */
const segmentatoreTitolo = typeof Intl?.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const grafemiDelTitolo = (s) => (segmentatoreTitolo ? Array.from(segmentatoreTitolo.segment(s), (x) => x.segment) : [...s]);

export function titoloDalPrimoMessaggio(testo, massimo = 80, { riserva = 0 } = {}) {
  const pulito = String(testo ?? '').replace(/\s+/gu, ' ').trim();
  const tetto = Math.max(2, massimo - Math.max(0, riserva));
  const parti = grafemiDelTitolo(pulito);
  if (parti.length <= tetto) return pulito;
  const dentro = parti.slice(0, tetto - 1);
  let spazio = -1;
  for (let i = dentro.length - 1; i >= 0; i -= 1) if (/^\s+$/u.test(dentro[i])) { spazio = i; break; }
  const taglio = (spazio >= Math.floor(tetto / 2) ? dentro.slice(0, spazio) : dentro).join('');
  /* REV2-04 (bugfixer, 15/10): un testo di sola punteggiatura («-----», «!!!!») restava «…»: se togliere la coda lascia il
     vuoto, si tiene il taglio secco */
  const pulitoInFondo = taglio.replace(/[\s,.;:!?…–—-]+$/u, '');
  return `${pulitoInFondo || dentro.join('')}…`;
}

/**
 * Il nome di un doppione (revisione del bugfixer, REV-TITOLO-02/02b): il suffisso «-N» ha il suo posto DENTRO il tetto, e va prima
 * dei puntini — «…della cartella-2…», mai «…della cartella…-2» né un nome di 82 grafemi che il server rifiuta.
 */
/**
 * REV2-06 (bugfixer, 15/10): `maxlength="80"` conta unità UTF-16, il server conta grafemi — in un nome con emoji non si poteva
 * scrivere nemmeno un carattere, e una frase hindi di 74 grafemi (117 unità) non entrava. Il campo prende fino a `massimo`
 * GRAFEMI: oltre, il testo si ferma lì, come farebbe `maxlength` con l'unità giusta.
 */
export function limitaCampoAGrafemi(campo, massimo = 80) {
  if (!campo || campo.dataset?.limiteGrafemi) return;
  if (campo.dataset) campo.dataset.limiteGrafemi = String(massimo);
  campo.addEventListener('input', () => {
    const parti = grafemiDelTitolo(campo.value);
    if (parti.length > massimo) campo.value = parti.slice(0, massimo).join('');
  });
}

/**
 * 16/10/2026 sera — dal server una delega nasce col nome corto del suo compito, col «-N» se in elenco è già preso. Quel nome è
 * AUTOMATICO (il compito, o il compito col numero): fra sorelle il nome distintivo, che toglie le parole comuni, dice di più e vince.
 * Un nome scelto a mano vince sempre.
 */
export function nomeAutomaticoDiDelega(sessione) {
  const nome = typeof sessione?.nome === 'string' ? sessione.nome : '';
  const compito = typeof sessione?.taskDelega === 'string' ? sessione.taskDelega : '';
  if (!sessione?.padreId || !nome || !compito) return false;
  if (nome === compito) return true;
  /* NOMI2-REV-03 (bugfixer, 16/10): automatico SOLO se è esattamente il compito col suo numero, come lo fa il server — un prefisso
     qualunque col numero («Fix-2» su «Fix the build…») è un nome scelto dalla persona, e vince. */
  const numero = /-\d{1,4}(?=…?$)/su.exec(nome)?.[0];
  // il server numera il nome GIÀ corto (`taskDelega`, puntini compresi): si rifà lo stesso conto sullo stesso testo
  return Boolean(numero) && nomeConSuffisso(compito, numero) === nome;
}

export function nomeConSuffisso(base, suffisso, massimo = 80) {
  const corto = titoloDalPrimoMessaggio(base, massimo, { riserva: [...String(suffisso)].length });
  return corto.endsWith('…') ? `${corto.slice(0, -1)}${suffisso}…` : `${corto}${suffisso}`;
}
