/*
 * Riga 316, N1e lotto E5a — QUALI PERMESSI SI POSSONO RIMANDARE, E CON QUALE AZIONE. Modulo puro: niente disco (le letture
 * arrivano come funzioni) e niente import dal nucleo, che lo chiama da `./permesso-tardivo-nel-nucleo.mjs` (lotto E5c); la sessione usa `siPuoRimandareIlPermesso`. Il registro dei sì tardivi è `./permesso-tardivo.mjs`.
 *
 * Ciò che non si riconosce resta bloccante come oggi: carta di un tipo nuovo, contesto non dichiarato, strumento sconosciuto.
 *
 * ⛔ CHE COSA DEVE PASSARE CHI COLLEGA (lotto E5b):
 *   - `domanda`: la carta come arriva a `chiediApprovazioneFn`, coi suoi segni (anche `CARTA_SEMPRE`, che è un Symbol: niente giro in JSON);
 *     Per le automazioni anche `STATO_DELLA_CARTA`: l'automazione intera, che la carta riassume (F2b). Senza, il permesso resta bloccante;
 *   - `contesto`: `{ nessunoDavanti, sessioneFiglia, dentroUnoScript }`, tutti e tre detti con `true` o `false`;
 *   - `chiamata`: `{ toolCallId, nome, argomenti }` del modello, con gli argomenti VERI;
 *   - `risolvi(argomenti)`: il percorso assoluto del file di `scrivi`/`file_edit`, lo stesso che userà l'esecutore (alias, casa Linux);
 *   - `ambiente` e `origine`, facoltativi: dove gira il comando, e di chi è lo strumento di fuori;
 *   - `impronta(percorso)`: `{ stato: 'presente', sha256 }` o `{ stato: 'assente' }`, con `reale` se si sa; ogni altra risposta vale «illeggibile». ⛔ Non basta
 *     `improntaDelPercorso`: dà `null` sia per assente sia per illeggibile.
 *
 * ⛔ Gli errori portano motivo e campo, mai gli argomenti: nemmeno quelli scritti da `risolvi` o da `impronta`.
 */
import { createHash } from 'node:crypto';

import { ErroreImpronta, PERCORSI_IGNOTI, copiaDiDati, improntaDellAzione } from './permesso-tardivo.mjs';

/** Le carte che restano bloccanti per il loro tipo, col motivo. La domanda di un server MCP non è una carta e non ha tipo: cade fra le sconosciute. */
export const CARTE_BLOCCANTI = Object.freeze({
  __proto__: null,
  computer_use: 'uso-del-computer',
  abbonamento: 'claude-con-abbonamento',
  'chiamata-dal-testo': 'chiamata-dal-testo',
  'giri-in-tondo': 'giri-in-tondo',
  remote_device_send_file: 'invio-a-dispositivo',
});

/** I tipi di carta che si possono rimandare: gli altri no, finché qualcuno non li classifica qui. */
export const CARTE_RIMANDABILI = Object.freeze([
  'elenca', 'cerca', 'leggi', 'scrivi', 'file_edit', 'shell', 'prova', 'document_create', 'generate_image',
  'library_rename', 'library_delete', 'library_export', 'library_context_policy_update',
  'notes_create', 'notes_update', 'notes_delete', 'tasks_create', 'tasks_complete', 'tasks_update', 'tasks_delete',
  'memory_write', 'memory_update', 'memory_delete',
  'research_start', 'research_rename', 'research_pause', 'research_resume', 'research_cancel', 'research_delete', 'research_deposit',
  'tool_create', 'mcp_tool', 'plugin_tool', 'forge_tool', 'workflow_run', 'delega_sottotask',
  'stop_child', 'pause_child', 'resume_child', 'retry_child', 'steer_child', 'continue_child',
  'automation_create', 'automation_update', 'automation_pause', 'automation_resume', 'automation_run', 'automation_stop',
  'app_settings', 'provider_exclude', 'provider_allow', 'chatgpt_account', 'local_model_window', 'local_model',
  'file_changes_undo', 'computer_use_places_remove', 'remote_phone_pair', 'remote_phone_revoke', 'remote_phone_folder_allow',
  'remote_phone_folder_revoke', 'remote_phone_folder_unblock', 'remote_control',
]);

/** I segni che cambiano la domanda fatta alla persona: gli stessi di `SEGNI_DI_CARTA_FORZATA` del nucleo (una prova li confronta). */
export const SEGNI_DEL_CANCELLO = Object.freeze(['segreto', 'trifecta', 'fuoriDalProgetto', 'contenutoSospetto', 'wslRoot', 'percorsoDiRete',
  'fileDiControllo', 'cancellazioneCritica', 'gitEsegue', Symbol.for('talos.cartaSempre')]);

/** Gli strumenti che di sicuro leggono e basta. Uno strumento nuovo cambia il mondo finché non lo si aggiunge qui. */
export const LETTURE_CERTE = Object.freeze([
  'elenca', 'cerca', 'leggi', 'naviga', 'web_search', 'view_image', 'time_now', 'process_output', 'tool_search', 'tool_describe', 'talos_help',
  'allegati_spazio', 'library_find', 'library_read', 'library_file_origin', 'notes_find', 'notes_read', 'tasks_find', 'memory_find',
  'conversation_search', 'research_find', 'research_read', 'list_children', 'workflow_status', 'workflow_output', 'workflow_guide',
  'automation_list', 'automation_runs', 'remote_phones', 'remote_phone_folders', 'computer_use_places_list', 'goal_status',
  'provider_exclusions_list', 'steps_update', // la lista dei passi vive nella chat: nessun file, nessun comando
]);

const RIMANDABILI = new Set(CARTE_RIMANDABILI);
const LETTURE = new Set(LETTURE_CERTE);
const CON_UN_FILE = new Set(['scrivi', 'file_edit']);
const CONTESTO = Object.freeze({ nessunoDavanti: 'nessuno-davanti', sessioneFiglia: 'sessione-figlia', dentroUnoScript: 'dentro-uno-script' });
const testoPieno = (v) => typeof v === 'string' && v !== '';

/** `{ si: true }`, oppure `{ si: false, motivo }`: allora la carta blocca il giro come oggi. */
export function siPuoRimandareIlPermesso(domanda, contesto) {
  const no = (motivo) => ({ si: false, motivo });
  const tipo = domanda?.tipo;
  if (testoPieno(tipo) && CARTE_BLOCCANTI[tipo]) return no(CARTE_BLOCCANTI[tipo]);
  if (!RIMANDABILI.has(tipo)) return no('tipo-sconosciuto');
  if (domanda.semprePersona || domanda.emulata) return no('chiamata-dal-testo'); // scritta come testo o emulata: l'id non è del modello
  if (!testoPieno(domanda.toolCallId)) return no('senza-id-della-chiamata');
  if (/#\d+$/u.test(domanda.toolCallId)) return no('dentro-uno-script'); // `eseguiLoScript` numera così le chiamate interne
  for (const [campo, motivo] of Object.entries(CONTESTO)) {
    if (typeof contesto?.[campo] !== 'boolean') return no('contesto-mancante');
    if (contesto[campo]) return no(motivo);
  }
  return { si: true };
}

/** Quale domanda è: il tipo e i segni presenti, senza i loro valori (che possono portare percorsi e comandi). */
function cancelloDellaDomanda(domanda) {
  const presenti = SEGNI_DEL_CANCELLO.filter((s) => domanda[s] !== undefined && domanda[s] !== null && domanda[s] !== false);
  return [domanda.tipo, ...presenti.map((s) => (typeof s === 'symbol' ? s.description : s))].join('+');
}

const CONTENUTO = Object.freeze(['turno', 'alle', 'ripristina', 'salta', 'inclusi', 'fuori', 'troppoGrandi', 'diff']);
const nonMostrato = () => new ErroreImpronta('dato-mancante', 'mostrato');

/** Il computer di rete che la persona ha letto sulla carta, la strada che ci porta e, se è un link, quale. */
function indirizzoMostrato({ ospite, via, fraseParams }) {
  if (!testoPieno(ospite) || !['stringa', 'cartella', 'collegamento'].includes(via)) throw nonMostrato();
  if (via !== 'collegamento') return { ospite, via };
  if (!testoPieno(fraseParams?.collegamento)) throw nonMostrato();
  return { ospite, via, collegamento: fraseParams.collegamento };
}

/** L'impronta di ciò che «annulla modifiche» rimetterebbe. Vale solo se la carta mostra ogni file per intero: un diff tagliato, di file
 *  binari o con byte che non sono testo è uguale per due contenuti diversi. Le righe del contenuto cominciano sempre con `+`, `-` o spazio. */
function contenutoMostrato(domanda) {
  if (domanda.troncato !== false || !testoPieno(domanda.diff) || domanda.diff.includes('\uFFFD')) throw nonMostrato();
  if (CONTENUTO.some((campo) => domanda[campo] === undefined || domanda[campo] === null)) throw nonMostrato();
  const righe = domanda.diff.split('\n');
  const file = righe.filter((r) => r.startsWith('diff --git ')).length;
  if (righe.some((r) => r.startsWith('Binary files ')) || !(file >= domanda.ripristina.length + domanda.inclusi.length)) throw nonMostrato();
  const contenuto = copiaDiDati(Object.fromEntries(CONTENUTO.map((campo) => [campo, domanda[campo]])), 'mostrato');
  return createHash('sha256').update(JSON.stringify(contenuto), 'utf8').digest('hex');
}

/** Dove l'ospite mette lo stato INTERO di ciò che la carta riassume. Un Symbol: resta in memoria, mai in un evento o a schermo. */
export const STATO_DELLA_CARTA = Symbol.for('talos.statoDellaCarta');
const CON_AUTOMAZIONE = new Set(['automation_create', 'automation_update', 'automation_resume', 'automation_run']);
const DELL_AUTOMAZIONE = Object.freeze(['istruzioni', 'cartella', 'permessi', 'modello', 'pianificazione']);

/** L'automazione com'è alla carta: la carta mostra gli avvisi e poco più, la chiamata porta solo l'id. */
function automazioneMostrata(domanda) {
  const stato = domanda[STATO_DELLA_CARTA];
  if (!stato || !testoPieno(stato.istruzioni) || DELL_AUTOMAZIONE.some((campo) => stato[campo] === undefined)) throw nonMostrato();
  return copiaDiDati({ voce: stato, avvisi: domanda.avvisi ?? null }, 'mostrato');
}

const TELEFONO = [['telefono'], []];
const TELEFONO_E_CARTELLA = [['telefono', 'cartella'], []];
/** Le altre carte con uno stato vivo: `[obbligatori, facoltativi]`. Chi si muove da solo resta fuori (memoria, stima, peso, `inLinea`). */
const STATO_VIVO = Object.freeze({
  __proto__: null,
  local_model: [['modello'], ['azione', 'aperto']],
  local_model_window: [['modello', 'dopo'], ['prima']],
  chatgpt_account: [['fornitore'], ['azione', 'email']],
  provider_exclude: [['fornitore', 'cambi'], []],
  provider_allow: [['fornitore', 'cambi'], []],
  remote_phone_pair: [['telefoni'], ['acceso', 'ponte']],
  remote_control: [['acceso', 'telefoni'], ['ponte', 'ponteProposto']],
  remote_phone_revoke: TELEFONO,
  remote_phone_folder_allow: TELEFONO_E_CARTELLA,
  remote_phone_folder_unblock: TELEFONO_E_CARTELLA,
  remote_phone_folder_revoke: TELEFONO_E_CARTELLA,
});

function statoVivo(domanda, [obbligatori, facoltativi]) {
  if (obbligatori.some((campo) => domanda[campo] === undefined || domanda[campo] === null)) throw nonMostrato();
  const stato = Object.fromEntries([...obbligatori, ...facoltativi].map((campo) => [campo, domanda[campo] ?? null]));
  if (stato.telefono) {
    const { inLinea: _acceso, ultimaVoltaAlle: _quando, ...telefono } = stato.telefono;
    stato.telefono = telefono;
  }
  return copiaDiDati(stato, 'mostrato');
}

/** Ciò che la carta mostra e gli argomenti non dicono: la stessa chiamata, rifatta, può portare a un altro computer, rimettere altro o far
 *  partire un'automazione riscritta. `testo` è il titolo letto dal vivo (nota, attività, ricordo, file della libreria). */
function mostratoDallaCarta(domanda) {
  const rete = domanda.percorsoDiRete;
  const vivo = STATO_VIVO[domanda.tipo];
  const mostrato = {
    ...(rete === undefined || rete === null || rete === false ? {} : { rete: indirizzoMostrato(rete) }),
    ...(domanda.tipo === 'file_changes_undo' ? { contenuto: contenutoMostrato(domanda) } : {}),
    ...(CON_AUTOMAZIONE.has(domanda.tipo) ? { automazione: automazioneMostrata(domanda) } : {}),
    ...(vivo ? { stato: statoVivo(domanda, vivo) } : {}),
    ...(testoPieno(domanda.datoDellaCarta) ? { testo: domanda.datoDellaCarta } : {}),
  };
  return Object.keys(mostrato).length === 0 ? {} : { mostrato };
}

async function fileDellAzione(argomenti, risolvi, impronta) {
  let percorso;
  try { percorso = await risolvi(argomenti); } catch { /* il testo dell'errore può portare il percorso */ }
  if (!testoPieno(percorso)) throw new ErroreImpronta('percorso-non-risolto', 'percorsi');
  let letta;
  try { letta = await impronta(percorso); } catch { /* idem: vale «illeggibile» */ }
  const vero = letta?.reale === undefined ? {} : { reale: letta.reale };
  if (letta?.stato === 'assente') return { percorso, stato: 'assente', ...vero };
  if (letta?.stato !== 'presente') throw new ErroreImpronta('file-illeggibile', 'percorsi');
  return { percorso, stato: 'presente', sha256: letta.sha256, ...vero };
}

/**
 * L'azione per il registro dei permessi tardivi, o un `ErroreImpronta`: allora il permesso non si rimanda. Nome e argomenti vengono dalla
 * chiamata, mai dalla domanda, che è mascherata e tagliata; dalla domanda vengono il cancello e ciò che solo lei dice (`mostrato`).
 * Permessi e argomenti sono copiati PRIMA della prima attesa: un cambio fatto mentre si legge il disco non entra nell'azione.
 */
export async function azioneDellaCarta({ domanda, chiamata, cartella, modalita, permessi, ambiente, origine, risolvi, impronta } = {}) {
  if (!RIMANDABILI.has(domanda?.tipo)) throw new ErroreImpronta('tipo-sconosciuto', 'domanda');
  if (!testoPieno(chiamata?.toolCallId) || chiamata.toolCallId !== domanda.toolCallId) throw new ErroreImpronta('chiamata-diversa', 'toolCallId');
  const strumento = chiamata.nome;
  if (CON_UN_FILE.has(domanda.tipo) && strumento !== domanda.tipo) throw new ErroreImpronta('chiamata-diversa', 'strumento');
  const azione = {
    strumento,
    cancello: cancelloDellaDomanda(domanda),
    argomenti: copiaDiDati(chiamata.argomenti, 'argomenti'),
    cartella,
    percorsi: PERCORSI_IGNOTI,
    modalita,
    permessi: copiaDiDati(permessi, 'permessi'),
    ...(ambiente === undefined ? {} : { ambiente: copiaDiDati(ambiente, 'ambiente') }),
    ...(origine === undefined ? {} : { origine: copiaDiDati(origine, 'origine') }),
    ...mostratoDallaCarta(domanda),
  };
  // `risolvi` riceve un'altra copia: se la ritocca, l'azione resta quella del modello
  if (CON_UN_FILE.has(strumento)) azione.percorsi = [await fileDellAzione(structuredClone(azione.argomenti), risolvi, impronta)];
  improntaDellAzione(azione); // un'azione che il registro rifiuterebbe non esce da qui
  return azione;
}

/** `false` solo per le letture certe: tutto il resto, sconosciuti e strumenti di fuori compresi, fa salire il contatore `mondo`. */
export function cambiaIlMondo(strumento) {
  return !LETTURE.has(strumento);
}
