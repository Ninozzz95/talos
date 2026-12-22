/**
 * workspace-files.mjs — le azioni sul singolo file dell'albero workspace
 * che oggi mancano (piano `elegant-spinning-dongarra.md`, owner 27/8:
 * "Non ha nessun'opzione per rinominare i file, per aprire i file, per
 * aprirli nel visualizza file explorer di Windows. Non ha opzioni per
 * eliminarlo, per allegarlo nella chat").
 *
 * ⛔ Deliberatamente FUORI da `talosHarness.mjs`: queste sono azioni
 * dell'OWNER sull'albero (mai un tool-call del modello), quindi non
 * hanno bisogno di passare dal kernel benchmarkato — `discoNode` espone
 * solo `elenca`/`leggi`/`scrivi` (verificato leggendo il sorgente prima
 * di scrivere questo file, non presunto), niente rinomina/elimina.
 * Aggiungerle lì avrebbe richiesto un'altra ri-misura TALOS-BANCO per
 * un bisogno che non tocca affatto il banco.
 *
 * ⛔⛔ Stessa disciplina di path-policy.mjs/workspace-tree.mjs: ogni
 * percorso arriva da una richiesta HTTP, non da un modello cooperativo
 * — `isPathInside` (path-policy.mjs, riusato non duplicato) valida
 * SEMPRE il percorso REALE (dopo aver risolto eventuali symlink) contro
 * la radice reale della sessione, mai la stringa grezza.
 */
import { promises as fsp } from 'node:fs';
import { percorsoVero } from './vero-percorso.mjs'; // cura 029: the 8.3 short names expanded, never invented
/* a throw still means «refuse» here (FILE_NOT_FOUND, path-outside-session): when no way can say the true path, the error */
const realpathVero = (p) => percorsoVero(p, { seNonSiProva: 'errore' });
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import { isPathInside, isPathInsidePerNegare } from './path-policy.mjs';
import { createProcessPolicy } from './process-policy.mjs';
import { pezzoConSeparatore } from './kernel/accoda-con-a-capo.mjs';
import { FRASI_DEI_MOTIVI_DEI_FILE } from './motivi-dei-file.mjs';

/* BC-64 (17/09): Esplora file è l'UNICO programma che lanciamo perché la persona lo VEDA — con la finestra
   nascosta «Rivela in Esplora file» riusciva e non mostrava niente (misura in `process-policy.mjs`). */
export const EXPLORER_PROCESS_POLICY = createProcessPolicy({ allowedExecutables: ['explorer.exe', 'explorer'], finestreVisibili: true });

export class WorkspaceFileError extends Error {
  constructor(message, code = 'QUERY_INVALID', { reason } = {}) {
    super(message);
    this.name = 'WorkspaceFileError';
    this.code = code;
    if (typeof reason === 'string') this.reason = reason;
  }
}

/** Un rifiuto dell'albero con il suo MOTIVO (16/10/2026, `motivi-dei-file.mjs`): la frase è quella della tabella, una volta sola. */
const rifiutoDelPercorso = (motivo) => new WorkspaceFileError(FRASI_DEI_MOTIVI_DEI_FILE[motivo], 'QUERY_INVALID', { reason: motivo });

/** ⛔ 512 KB: un'anteprima, non un editor — file più grandi si dichiarano troppo grandi invece di essere troncati in silenzio. */
const DIMENSIONE_MASSIMA_ANTEPRIMA = 512 * 1024;

/*
 * ⛔⛔ 11/09/2026 — `ammettiRadice` nasce dall'unica azione che sulla RADICE ha senso: «Apri in
 *   Esplora file» (owner, dal vivo: «se faccio tasto destro sulla ROOT deve poter spuntare "Apri",
 *   cioè devo poterla aprire su Windows»). Tutte le altre — rinomina, elimina, copia, sposta —
 *   restano vietate sulla radice, ed è per questo che il divieto NON è stato tolto ma reso una
 *   scelta di chi chiama: il valore di default è ancora `false`, quindi nessuna chiamata già
 *   scritta cambia comportamento.
 * ⛔ Quello che NON si allenta mai: `realpath` prima del confronto (un collegamento simbolico che
 *   punta fuori viene canonicalizzato e respinto da `isPathInside`), niente percorsi assoluti,
 *   niente `\0`. Un `..` che risale sopra la radice cade su `isPathInside`, esattamente come prima.
 */
function risolviPercorsoEsistente(cartella, percorso, { realpathSyncFn = realpathVero } = {}, ammettiRadice = false) {
  const vuoto = percorso === '';
  if (typeof percorso !== 'string' || percorso.includes('\0') || isAbsolute(percorso) || (vuoto && !ammettiRadice)) {
    throw rifiutoDelPercorso('path-invalid');
  }
  const radiceReale = realpathSyncFn(cartella);
  let reale;
  try {
    reale = vuoto ? radiceReale : realpathSyncFn(join(cartella, percorso));
  } catch {
    throw new WorkspaceFileError('File not found', 'FILE_NOT_FOUND');
  }
  // ⛔ `isPathInside` dice `true` anche quando i due percorsi COINCIDONO (`relative()` torna ''): il confine vale comunque, ed è il controllo sotto a decidere se la radice stessa è ammessa.
  if (!isPathInside(radiceReale, reale)) {
    throw rifiutoDelPercorso('path-outside-session');
  }
  if (reale === radiceReale && !ammettiRadice) {
    // ⛔ nessuna delle azioni che passano di qui con `ammettiRadice=false` ha senso sulla RADICE della sessione stessa (rinominarla/eliminarla è un disastro diverso, fuori scope qui)
    throw rifiutoDelPercorso('path-outside-or-root');
  }
  return { radiceReale, reale };
}

/**
 * "Apri" — il contenuto di un file, in sola lettura. Non passa da
 * `disco.leggi` del kernel (che tronca a MAX_BYTE_LETTI per un motivo
 * diverso, il contesto del modello): qui l'anteprima ha il suo proprio
 * tetto, dichiarato esplicitamente se superato.
 */
export async function leggiContenutoFile({ cartella, percorso }, deps = {}) {
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  const stat = await (deps.statFn ?? fsp.stat)(reale);
  if (!stat.isFile()) throw rifiutoDelPercorso('not-a-file-preview');
  if (stat.size > DIMENSIONE_MASSIMA_ANTEPRIMA) {
    throw new WorkspaceFileError(`File too large for the preview (${Math.round(stat.size / 1024)} KB, limit ${DIMENSIONE_MASSIMA_ANTEPRIMA / 1024} KB)`, 'FILE_TOO_LARGE');
  }
  const contenuto = await (deps.readFileFn ?? fsp.readFile)(reale, 'utf8');
  return { contenuto, dimensione: stat.size };
}

/*
 * ⛔⛔ PO-05, owner: «ogni file generato deve avere un collegamento diretto per scaricarlo con un
 * clic; nome, formato, dimensione e disponibilità REALI». Fino a oggi un documento generato finiva nel
 * workspace e in Libreria, e in chat arrivava la riga `[binary docx file, 7714 bytes]`: vera, ma non
 * cliccabile. Questa è la metà del server.
 *
 * ⛔ Perché non basta `leggiContenutoFile`, che è qui sopra: quella legge in **utf8** — un `.docx` è
 *   uno zip, e passarlo da `readFile(…, 'utf8')` lo corrompe irreparabilmente (ogni byte non valido
 *   diventa U+FFFD e non torna più indietro) — e ha il tetto dell'ANTEPRIMA (512 KB), che per un
 *   allegato è la misura sbagliata. Qui i byte restano byte.
 * ⛔ La difesa NON si riscrive: è la stessa `risolviPercorsoEsistente` delle sorelle (canonicalizza
 *   con `realpath` e confina dentro la cartella della sessione, quindi né `..` né un collegamento
 *   simbolico portano fuori). Una difesa copiata è una difesa che un giorno diverge.
 *
 * Ricerca 09-10/09/2026, prima di scrivere:
 *  · IETF RFC 6266 (`Use of the Content-Disposition Header Field in HTTP`): «attachment» dice al
 *    destinatario di proporre il salvataggio; il parametro `filename*` estende `filename` alle
 *    codifiche oltre l'ASCII e, quando ci sono entrambi, **`filename*` ha la precedenza** ⇒ si
 *    mandano TUTTI E DUE: `filename` come ripiego ASCII e `filename*` in UTF-8. UTF-8 è la codifica
 *    raccomandata perché almeno un'implementazione diffusa non ne conosce altre.
 *  · MDN, `Content-Disposition` (letto 10/09/2026): stessa regola, e l'avvertenza che un agente che
 *    non conosce RFC 5987 mostrerebbe la sequenza percent-encoded — da cui il doppio parametro.
 * ⛔ Il nome che finisce nell'intestazione è il **nome del file sul disco**, non un testo scelto da
 *   chi chiama: niente a capo né virgolette che possano spezzare l'intestazione (una risposta HTTP
 *   con un'intestazione spezzata è una vulnerabilità, non un nome brutto).
 */
/* ⛔ Esportato il 10/09/2026: lo scarico di una voce di Libreria (`library-store.mjs`) ha lo
   STESSO tetto, e due numeri scritti in due file un giorno dicono due cose diverse. */
export const DIMENSIONE_MASSIMA_SCARICO = 64 * 1024 * 1024;

/** Il nome, ridotto a ciò che può stare in un'intestazione HTTP senza spezzarla. Puro. */
export function nomeSicuroPerIntestazione(nome) {
  const pulito = String(nome ?? '').replace(/[\r\n\0]/g, '').trim();
  return pulito.length > 0 ? pulito : 'file';
}

/**
 * Le due forme del nome per `Content-Disposition`, secondo RFC 6266: `ascii` è il ripiego (i
 * caratteri fuori ASCII diventano `_`, le virgolette e la barra rovescia spariscono), `utf8` è il
 * valore percent-encoded per `filename*`. Puro, così si prova senza un server.
 */
export function nomiPerContentDisposition(nome) {
  const sicuro = nomeSicuroPerIntestazione(nome);
  const ascii = sicuro.replace(/["\\]/g, '').replace(/[^\x20-\x7E]/g, '_');
  return { ascii: ascii.trim() || 'file', utf8: encodeURIComponent(sicuro) };
}

/**
 * Un file del workspace, in BYTE, per essere scaricato. Stessa difesa delle sorelle.
 * @returns {Promise<{bytes:Buffer, dimensione:number, nome:string}>}
 */
export async function leggiFilePerScarico({ cartella, percorso }, deps = {}) {
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  const stat = await (deps.statFn ?? fsp.stat)(reale);
  if (!stat.isFile()) throw rifiutoDelPercorso('not-a-file-download');
  if (stat.size > DIMENSIONE_MASSIMA_SCARICO) {
    throw new WorkspaceFileError(
      `File too large to download (${Math.round(stat.size / 1024 / 1024)} MB, cap ${DIMENSIONE_MASSIMA_SCARICO / 1024 / 1024} MB)`,
      'FILE_TOO_LARGE',
    );
  }
  const bytes = await (deps.readFileFn ?? fsp.readFile)(reale);
  return { bytes, dimensione: stat.size, nome: reale.split(/[\\/]/).pop() };
}

/**
 * F5 File reader (26/09/2026, decisione owner «HTML con script ma senza rete») — un file della cartella per la RESA di
 * una pagina HTML: la pagina e i suoi vicini (CSS, immagini, script relativi), serviti dalla rotta `/pagina/` con la CSP
 * che la contiene (`http-app.mjs`). Stessa difesa delle sorelle (`risolviPercorsoEsistente`: niente assoluti né `\0`,
 * `realpath`, confine della cartella di sessione), più due regole che valgono solo qui:
 *   · i SEGMENTI arrivano uno per uno dall'indirizzo, e nessuno può essere vuoto, `.`, `..`, contenere `/`, `\` o `:` —
 *     il `:` su Windows apre i flussi alternativi NTFS (`pagina.html:segreto` è un altro file dentro quello), e dentro un
 *     nome di pagina non ha nessun uso legittimo;
 *   · una CARTELLA vale il suo `index.html`, come per Hermes (`electron/main.ts`, `previewFileTarget`) e per ogni
 *     server statico: un link relativo a `guida/` apre `guida/index.html`.
 * @param {{cartella:string, segmenti:string[]}} richiesta — `segmenti` già decodificati; l'ultimo vuoto = «la cartella»
 * @returns {Promise<{bytes:Buffer, dimensione:number, nome:string}>}
 */
export async function leggiFilePagina({ cartella, segmenti }, deps = {}) {
  if (!Array.isArray(segmenti)) throw rifiutoDelPercorso('path-invalid');
  const pezzi = [...segmenti];
  const cartellaChiesta = pezzi.length === 0 || pezzi[pezzi.length - 1] === '';
  if (cartellaChiesta) pezzi.pop();
  for (const pezzo of pezzi) {
    if (typeof pezzo !== 'string' || pezzo === '' || pezzo === '.' || pezzo === '..' || /[\\/:\0]/u.test(pezzo)) {
      throw rifiutoDelPercorso('path-invalid');
    }
  }
  const percorso = pezzi.join('/');
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps, true);
  const statFn = deps.statFn ?? fsp.stat;
  let file = reale;
  let stat = await statFn(file);
  if (stat.isDirectory()) {
    // la pagina di una cartella: il suo index.html, con la stessa difesa (un index.html che è un collegamento verso fuori cade)
    ({ reale: file } = risolviPercorsoEsistente(cartella, percorso ? `${percorso}/index.html` : 'index.html', deps));
    stat = await statFn(file);
  } else if (cartellaChiesta) {
    throw new WorkspaceFileError('File not found', 'FILE_NOT_FOUND'); // `pagina.html/` non è una cartella
  }
  if (!stat.isFile()) throw new WorkspaceFileError('File not found', 'FILE_NOT_FOUND');
  if (stat.size > DIMENSIONE_MASSIMA_SCARICO) {
    throw new WorkspaceFileError(
      `File too large to show (${Math.round(stat.size / 1024 / 1024)} MB, cap ${DIMENSIONE_MASSIMA_SCARICO / 1024 / 1024} MB)`,
      'FILE_TOO_LARGE',
    );
  }
  const bytes = await (deps.readFileFn ?? fsp.readFile)(file);
  return { bytes, dimensione: stat.size, nome: file.split(/[\\/]/).pop() };
}

/**
 * "Rinomina" — `nuovoNome` è un NOME, non un percorso: niente `/`, `\`,
 * `..` — sposta il file nella STESSA cartella, non altrove (rinominare
 * ≠ spostare, stessa distinzione che fa ogni file manager reale).
 */
export async function rinominaFile({ cartella, percorso, nuovoNome }, deps = {}) {
  const { radiceReale, reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  if (
    typeof nuovoNome !== 'string' || nuovoNome.length === 0 || nuovoNome.length > 255
    || nuovoNome.includes('/') || nuovoNome.includes('\\') || nuovoNome.includes('\0')
    || nuovoNome === '.' || nuovoNome === '..'
  ) {
    throw rifiutoDelPercorso('new-name-invalid');
  }
  const destinazione = join(dirname(reale), nuovoNome);
  if (!isPathInside(radiceReale, destinazione)) throw rifiutoDelPercorso('destination-outside-session');
  const accessFn = deps.accessFn ?? fsp.access;
  const esisteGia = await accessFn(destinazione).then(() => true, () => false);
  if (esisteGia) throw new WorkspaceFileError('A file with this name already exists', 'FILE_EXISTS');
  await (deps.renameFn ?? fsp.rename)(reale, destinazione);
  const nuovoPercorso = relative(radiceReale, destinazione).split(sep).join('/');
  return { nuovoPercorso };
}

/**
 * "Elimina" — DISTRUTTIVA. La conferma vive nel frontend (un dialogo
 * vero, non un `confirm()` del browser — stessa disciplina "hard to
 * reverse actions get confirmed" del resto del prodotto): questa
 * funzione esegue e basta, non chiede nulla lei stessa.
 */
export async function eliminaFile({ cartella, percorso }, deps = {}) {
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  const stat = await (deps.statFn ?? fsp.stat)(reale);
  await (deps.rmFn ?? fsp.rm)(reale, { recursive: stat.isDirectory(), force: false });
  return { eliminato: true };
}

/*
 * ⛔⛔⛔ BC-11, 11/09/2026 — IL TETTO DI UNA SCRITTURA SI DICHIARA, non lo si scopre sbattendoci.
 *
 * Misurato sulla sessione `8dde6bff` dell'owner («genera un file html di almeno 1000 righe»):
 * `creaFileWorkspace` accettava **41.943.040 byte in 12 ms senza un solo controllo**, e con
 * `bytes: undefined` non rispondeva niente di utile — rilanciava il `TypeError` di Node
 * (`ERR_INVALID_ARG_TYPE: The "data" argument must be of type string or an instance of Buffer…`),
 * cioè un errore di sistema operativo consegnato a un modello che non ha modo di agirci sopra.
 * ⇒ Regola dell'owner per BC-11: «ogni attrezzo deve DIRE al modello i suoi limiti quando li
 *   supera, invece di restituire un errore di sistema operativo».
 *
 * ⛔ Perché 32 MB e non di più: è la stessa taglia d'ordine dello scarico (64 MB, qui sopra) ma
 *   dimezzata, perché QUESTI byte hanno attraversato una risposta del modello — nessun documento
 *   generato da un giro è legittimamente più grande, e un numero più alto non proteggerebbe da
 *   niente. È un tetto DICHIARATO nel messaggio, non una soglia muta.
 *
 * Ricerca 11/09/2026, prima di scrivere (regola owner: si cerca PRIMA, soprattutto quando sembra
 * ovvio — quello che manca non è la soluzione, sono i vincoli):
 *  · Anthropic, «Text editor tool» (platform.claude.com, letto 11/09/2026): i comandi sono
 *    `view`/`create`/`str_replace`/`insert`/`undo_edit` — `insert` esiste APPOSTA per aggiungere
 *    testo dopo una riga, cioè per non dover riscrivere un file intero a ogni aggiunta.
 *  · anthropics/claude-quickstarts#348 (letto 11/09/2026): «The `EditTool20250728` class expects
 *    `new_str` for the insert command, but Claude actually outputs `insert_text`. This causes
 *    insert commands to fail» ⇒ il nome sbagliato di un argomento è una classe di errore REALE
 *    anche nell'implementazione di riferimento del fornitore, non una stranezza del nostro
 *    modello: un attrezzo che accetta un solo nome trasforma un errore di forma in un guasto.
 *  · Nous Research, hermes-agent v0.21, `tools/file_tools.py:2729` (WRITE_FILE_SCHEMA): «Use this
 *    instead of echo/cat heredoc in terminal… OVERWRITES the entire file — use 'patch' for
 *    targeted edits», e `registry.register(…, max_result_size_chars=100_000)` — il tetto è un dato
 *    dichiarato accanto all'attrezzo, non un comportamento scoperto a valle.
 *  · cline, `apps/vscode/src/sdk/sdk-diff-edit-coordinator.ts:401` — l'errore stesso insegna il
 *    valore giusto: «insert_line must be a positive one-based boundary line in the range 1-N.
 *    **Use N to append at EOF.**»
 *  · Node.js `fs` (nodejs.org, letto 11/09/2026): `appendFile` usa il flag `'a'`; su Windows
 *    `flock` non c'è, e `writeFile` con `'w'` / `appendFile` con `'a'` sono la via per una
 *    scrittura o un'aggiunta atomica per singola chiamata. ⇒ qui si accoda con `appendFile`, MAI
 *    leggendo-concatenando-riscrivendo (che perderebbe la scrittura di chiunque altro in mezzo).
 */
export const DIMENSIONE_MASSIMA_CREAZIONE = 32 * 1024 * 1024;

/**
 * "Crea" — scrive BYTE nuovi alla radice del workspace (`document_create`,
 * piano elegant-spinning-dongarra.md, 28/8). Diversa dalle altre azioni
 * di questo file: qui il file NON esiste ancora, quindi
 * `risolviPercorsoEsistente` (che richiede `realpathSync` sul
 * bersaglio) non si applica — si valida solo che `nome` sia un NOME
 * piatto (stessa grammatica di `nuovoNome` in `rinominaFile`: niente
 * `/`, `\`, `..`), mai un percorso con sottocartelle. Scope
 * deliberatamente stretto (radice del workspace, non un percorso
 * arbitrario) — un generatore di documenti scrive dove l'utente lo
 * vede subito nell'albero, non in una sottocartella indovinata.
 *
 * ⛔⛔⛔ BC-11 — `modalita` è la seconda metà della cura, e nasce da un numero: nella sessione
 *   `8dde6bff` il modello ha speso **119 chiamate `shell` contro 23 `scrivi`** (e nella `37e10d21`
 *   **99 contro 6**) per scrivere UN file, perché nessun attrezzo sa AGGIUNGERE: un file più lungo
 *   di una risposta obbligava a inventarsi `_p2.html`, `_p3.html`, `_p4.html`, `_p5.html` e poi un
 *   passo di «assemblaggio» — cioè almeno due giri in più per ogni pezzo.
 *  · `'nuovo'` (default): ESATTAMENTE il comportamento di sempre — un nome già preso viene
 *    rifiutato, mai sovrascritto in silenzio (prova `workspace-files.test.mjs:240`, che resta vera).
 *  · `'accoda'`: aggiunge in coda se il file c'è, lo crea se non c'è. È un'OPZIONE ESPLICITA di chi
 *    chiama, non un ripiego automatico: una sovrascrittura involontaria e un'aggiunta involontaria
 *    sono due danni diversi, e nessuno dei due deve poter succedere per distrazione.
 * ⛔ Accodare a una CARTELLA è esattamente il guasto che BC-11 è venuto a curare (`EISDIR:
 *   illegal operation on a directory`): qui si guarda cosa c'è PRIMA e si risponde a parole.
 *
 * @param {{cartella:string, nome:string, bytes:Uint8Array|Buffer|string, modalita?:'nuovo'|'accoda'}} input
 */
/*
 * ⛔⛔ Owner 26/09/2026 («Rispettare la cartella») — il modello ha chiesto un documento col titolo
 *   `tokenizer project/ricerca_tokenizer_gpt` e il file è nato sul Desktop come `tokenizer project
 *   ricerca_tokenizer_gpt.md` (la barra diventata spazio), fuori dalla cartella voluta, con un esito che
 *   non diceva dove (sessione `c15ba17c`, 25/09). Da oggi una sottocartella RELATIVA si rispetta: le cartelle
 *   mancanti si creano, sempre DENTRO lo spazio di lavoro — la forma di Hermes (`tools/file_operations.py:1254`,
 *   «Write content atomically, creating parent directories as needed»).
 * ⛔ Questa è la SERRATURA, non l'interpretazione del titolo (che sta in `agent-service.mjs`): qui arriva una
 *   sottocartella già ripulita e si rifiuta per nome tutto ciò che potrebbe portare fuori — assoluti, `..`,
 *   caratteri che Windows non accetta, nomi di periferica, punti o spazi in coda.
 */
const CARATTERI_VIETATI_IN_CARTELLA = /[<>:"|?*\u0000-\u001f]/u;
const NOMI_DI_PERIFERICA = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?$/iu;
export const PROFONDITA_MASSIMA_SOTTOCARTELLA = 8;

export function normalizzaSottocartella(valore) {
  if (valore === undefined || valore === null || valore === '') return '';
  if (typeof valore !== 'string') throw new WorkspaceFileError('Invalid folder', 'FOLDER_INVALID');
  if (/^[a-zA-Z]:/u.test(valore) || /^[\\/]/u.test(valore)) {
    throw new WorkspaceFileError('The folder must be relative to the workspace, not an absolute path', 'FOLDER_INVALID');
  }
  const pezzi = valore.split(/[\\/]+/u).filter((p) => p !== '' && p !== '.');
  if (pezzi.some((p) => p === '..')) throw new WorkspaceFileError('A folder cannot leave the workspace ("..")', 'FOLDER_INVALID');
  if (pezzi.length > PROFONDITA_MASSIMA_SOTTOCARTELLA) throw new WorkspaceFileError(`Troppe cartelle annidate (al massimo ${PROFONDITA_MASSIMA_SOTTOCARTELLA})`, 'FOLDER_INVALID');
  for (const p of pezzi) {
    if (CARATTERI_VIETATI_IN_CARTELLA.test(p) || NOMI_DI_PERIFERICA.test(p) || /[. ]$/u.test(p) || p.length > 255) {
      throw new WorkspaceFileError(`Invalid folder name: “${p}”`, 'FOLDER_INVALID');
    }
  }
  return pezzi.join('/');
}

export async function creaFileWorkspace({ cartella, nome, bytes, modalita = 'nuovo', sottocartella = '' }, deps = {}) {
  if (modalita !== 'nuovo' && modalita !== 'accoda') {
    throw rifiutoDelPercorso('mode-invalid');
  }
  if (
    typeof nome !== 'string' || nome.length === 0 || nome.length > 255
    || nome.includes('/') || nome.includes('\\') || nome.includes('\0')
    || nome === '.' || nome === '..'
  ) {
    throw rifiutoDelPercorso('file-name-invalid');
  }
  /*
   * ⛔ BC-11 — il TIPO prima del tetto, e detto a parole. Senza questo controllo `fsp.writeFile`
   *   lancia `ERR_INVALID_ARG_TYPE` (riprodotto l'11/09/2026), che per chi legge il risultato
   *   dell'attrezzo è indistinguibile da un guasto del disco.
   */
  const byteValidi = typeof bytes === 'string' || ArrayBuffer.isView(bytes) || bytes instanceof ArrayBuffer;
  if (!byteValidi) {
    throw new WorkspaceFileError(
      'Missing or invalid content: bytes or text are required, and what arrived was '
      + `${bytes === undefined ? 'nothing' : typeof bytes}. Send the call again with the content.`,
      'CONTENT_INVALID',
    );
  }
  const dimensione = typeof bytes === 'string' ? Buffer.byteLength(bytes, 'utf8') : bytes.byteLength;
  if (dimensione > DIMENSIONE_MASSIMA_CREAZIONE) {
    throw new WorkspaceFileError(
      `Content too large (${Math.round(dimensione / 1024 / 1024)} MB, limit `
      + `${DIMENSIONE_MASSIMA_CREAZIONE / 1024 / 1024} MB). Write it in several pieces, appending each piece at the end.`,
      'CONTENT_TOO_LARGE',
    );
  }
  const sotto = normalizzaSottocartella(sottocartella);
  const radiceReale = (deps.realpathSyncFn ?? realpathVero)(cartella);
  let cartellaDestinazione = radiceReale;
  if (sotto) {
    const voluta = join(radiceReale, ...sotto.split('/'));
    if (!isPathInside(radiceReale, voluta)) throw rifiutoDelPercorso('destination-outside-workspace');
    await (deps.mkdirFn ?? fsp.mkdir)(voluta, { recursive: true });
    /* ⛔ Il controllo lessicale non basta: una cartella che esisteva già può essere una GIUNZIONE che porta fuori
     *   (la lezione di robocopy del 17/09). Si guarda dove finisce DAVVERO, dopo averla creata. */
    cartellaDestinazione = (deps.realpathSyncFn ?? realpathVero)(voluta);
    if (!isPathInside(radiceReale, cartellaDestinazione)) {
      throw new WorkspaceFileError('The folder exists but leads outside the workspace (link or junction)', 'FOLDER_INVALID');
    }
  }
  const destinazione = join(cartellaDestinazione, nome);
  if (!isPathInside(radiceReale, destinazione)) throw rifiutoDelPercorso('destination-outside-workspace');
  const percorsoRelativo = sotto ? `${sotto}/${nome}` : nome;
  const accessFn = deps.accessFn ?? fsp.access;
  const esisteGia = await accessFn(destinazione).then(() => true, () => false);
  if (esisteGia && modalita === 'nuovo') throw new WorkspaceFileError('A file with this name already exists', 'FILE_EXISTS');
  if (esisteGia) {
    /*
     * ⛔ La domanda «è un file?» si fa PRIMA di aprire: `appendFile` su una cartella darebbe
     *   `EISDIR` — lo stesso errore di sistema operativo che l'owner ha visto cinque volte nella
     *   sessione `8dde6bff` e che nessuno poteva leggere.
     */
    const stat = await (deps.statFn ?? fsp.stat)(destinazione);
    if (!stat.isFile()) throw new WorkspaceFileError('A folder with this name already exists: you cannot append to it', 'NOT_A_FILE');
    /* C25 (owner 10/10/2026; audit A-APPEND-SIZE-BOUND): il separatore si decide PRIMA del tetto e si conta — prima il controllo
       guardava il solo pezzo, e il `\n` aggiunto dopo portava il file un byte oltre il limite dichiarato. */
    const daScrivere = typeof bytes === 'string'
      ? await pezzoConSeparatore(destinazione, bytes)
      : { pezzo: bytes, separatore: false };
    const dimensioneEffettiva = typeof daScrivere.pezzo === 'string'
      ? Buffer.byteLength(daScrivere.pezzo, 'utf8')
      : daScrivere.pezzo.byteLength;
    if (stat.size + dimensioneEffettiva > DIMENSIONE_MASSIMA_CREAZIONE) {
      throw new WorkspaceFileError(
        `The file would reach ${Math.round((stat.size + dimensioneEffettiva) / 1024 / 1024)} MB, over the limit of `
        + `${DIMENSIONE_MASSIMA_CREAZIONE / 1024 / 1024} MB.`,
        'CONTENT_TOO_LARGE',
      );
    }
    // ⛔ `appendFile` (flag 'a'), MAI leggi-concatena-riscrivi: quest'ultima perderebbe in silenzio
    //    ciò che qualcun altro ha scritto fra la lettura e la riscrittura.
    // ⛔⛔ T-15 (28/09/2026, owner: «nella 19») — l'append NON SALDA LE RIGHE: per il TESTO si
    //    antepone UN `\n` quando il file esiste, non è vuoto, non finisce già con `\n` e il pezzo
    //    non inizia con `\n` (UNA implementazione in `src/kernel/accoda-con-a-capo.mjs`, condivisa
    //    con l'attrezzo `scrivi` del kernel: questo file resta fuori dal kernel, importa il modulo
    //    e non il kernel intero). Solo testo: su byte BINARI un `0x0A` in mezzo non separerebbe
    //    righe, le corromperebbe. Sempre UNA sola append: `appendFile('\n' + pezzo)`.
    await (deps.appendFileFn ?? fsp.appendFile)(destinazione, daScrivere.pezzo);
    return { percorso: percorsoRelativo, assoluto: destinazione, accodato: true, byteTotali: stat.size + dimensioneEffettiva };
  }
  await (deps.writeFileFn ?? fsp.writeFile)(destinazione, bytes);
  return { percorso: percorsoRelativo, assoluto: destinazione, ...(modalita === 'accoda' ? { accodato: false, byteTotali: dimensione } : {}) };
}

/**
 * "Sposta" — drag&drop (piano `elegant-spinning-dongarra.md`, owner:
 * "nella lista files devo poter draggare i file"). Sposta un file/
 * cartella in un'ALTRA cartella dello stesso workspace, mantenendo il
 * nome — `cartellaDestinazione` è un percorso relativo ('' = radice)
 * che deve esistere ED essere una cartella. Non sovrascrive mai un
 * nome già occupato nella destinazione. `isPathInside(reale,
 * destinazioneCartellaReale)` copre da sola sia "dentro se stessa" sia
 * "dentro un proprio discendente" (torna true anche a parità di
 * percorso — verificato leggendo path-policy.mjs, non presunto): senza
 * questa guardia una cartella spostata dentro se stessa lascerebbe
 * `fs.rename` fallire a metà con un errore di sistema operativo
 * travestito da azione riuscita.
 */
export async function spostaFile({ cartella, percorso, cartellaDestinazione }, deps = {}) {
  const { radiceReale, reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  const realpathSyncFn = deps.realpathSyncFn ?? realpathVero;
  let destinazioneCartellaReale;
  if (cartellaDestinazione === '') {
    destinazioneCartellaReale = radiceReale;
  } else {
    if (typeof cartellaDestinazione !== 'string' || isAbsolute(cartellaDestinazione)) {
      throw rifiutoDelPercorso('destination-folder-invalid');
    }
    try {
      destinazioneCartellaReale = realpathSyncFn(join(cartella, cartellaDestinazione));
    } catch {
      throw new WorkspaceFileError('Destination folder not found', 'FILE_NOT_FOUND');
    }
    if (!isPathInside(radiceReale, destinazioneCartellaReale)) {
      throw rifiutoDelPercorso('destination-outside-session');
    }
  }
  const statDestinazione = await (deps.statFn ?? fsp.stat)(destinazioneCartellaReale).catch(() => null);
  if (!statDestinazione || !statDestinazione.isDirectory()) {
    throw rifiutoDelPercorso('destination-not-a-folder');
  }
  if (isPathInsidePerNegare(reale, destinazioneCartellaReale)) {
    throw rifiutoDelPercorso('move-into-itself');
  }
  const nome = reale.split(sep).pop();
  const destinazione = join(destinazioneCartellaReale, nome);
  const accessFn = deps.accessFn ?? fsp.access;
  const esisteGia = await accessFn(destinazione).then(() => true, () => false);
  if (esisteGia) throw new WorkspaceFileError('An item with this name already exists in the destination', 'FILE_EXISTS');
  await (deps.renameFn ?? fsp.rename)(reale, destinazione);
  const nuovoPercorso = relative(radiceReale, destinazione).split(sep).join('/');
  return { nuovoPercorso };
}

/**
 * "Copia" — owner: "non esiste il comando copia". Duplica un file/
 * cartella nella STESSA posizione, con un nome tipo "nome (copia).ext"
 * (pattern Explorer/Finder — verificato via ricerca web, non inventato:
 * è la convenzione standard di ogni file manager desktop). Se anche
 * quello esiste già, prova "nome (copia 2).ext" e così via, fino a un
 * tetto dichiarato — mai un ciclo infinito su un caso patologico.
 */
export async function copiaFile({ cartella, percorso }, deps = {}) {
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  const accessFn = deps.accessFn ?? fsp.access;
  const cartellaGenitore = dirname(reale);
  const nomeOriginale = reale.split(sep).pop();
  const stat = await (deps.statFn ?? fsp.stat)(reale);
  const puntoEstensione = nomeOriginale.lastIndexOf('.');
  // niente estensione separata per una cartella, o per un file che INIZIA con un punto (es. ".gitignore" resta intero in "base")
  const haEstensione = !stat.isDirectory() && puntoEstensione > 0;
  const base = haEstensione ? nomeOriginale.slice(0, puntoEstensione) : nomeOriginale;
  const estensione = haEstensione ? nomeOriginale.slice(puntoEstensione) : '';

  const TETTO_TENTATIVI = 1000;
  let destinazione = null;
  for (let n = 1; n <= TETTO_TENTATIVI; n += 1) {
    const suffisso = n === 1 ? ' (copia)' : ` (copia ${n})`;
    const candidato = join(cartellaGenitore, `${base}${suffisso}${estensione}`);
    const esisteGia = await accessFn(candidato).then(() => true, () => false);
    if (!esisteGia) { destinazione = candidato; break; }
  }
  if (!destinazione) throw rifiutoDelPercorso('too-many-copies');

  await (deps.cpFn ?? fsp.cp)(reale, destinazione, { recursive: true, errorOnExist: true });
  const radiceReale = realpathVero(cartella);
  const nuovoPercorso = relative(radiceReale, destinazione).split(sep).join('/');
  return { nuovoPercorso };
}

/**
 * "Nuovo file"/"Nuova cartella" — CRUD manuale dell'owner ("comandi
 * crud in generale"), in QUALSIASI punto dell'albero — a differenza di
 * `creaFileWorkspace` sopra, che resta vincolata alla radice per
 * `document_create` (un bisogno diverso, dell'AGENTE, non toccato qui).
 * `percorsoBase` è la cartella dove creare ('' = radice); deve
 * esistere ED essere una cartella se non vuoto.
 */
export async function creaVoceWorkspace({ cartella, percorsoBase, nome, tipo }, deps = {}) {
  if (tipo !== 'file' && tipo !== 'cartella') {
    throw rifiutoDelPercorso('type-invalid');
  }
  if (
    typeof nome !== 'string' || nome.length === 0 || nome.length > 255
    || nome.includes('/') || nome.includes('\\') || nome.includes('\0')
    || nome === '.' || nome === '..'
  ) {
    throw rifiutoDelPercorso('name-invalid');
  }
  const realpathSyncFn = deps.realpathSyncFn ?? realpathVero;
  const radiceReale = realpathSyncFn(cartella);
  let cartellaBaseReale = radiceReale;
  if (percorsoBase) {
    if (typeof percorsoBase !== 'string' || isAbsolute(percorsoBase)) {
      throw rifiutoDelPercorso('base-folder-invalid');
    }
    try {
      cartellaBaseReale = realpathSyncFn(join(cartella, percorsoBase));
    } catch {
      throw new WorkspaceFileError('Base folder not found', 'FILE_NOT_FOUND');
    }
    if (!isPathInside(radiceReale, cartellaBaseReale)) {
      throw rifiutoDelPercorso('base-folder-outside-session');
    }
    const statBase = await (deps.statFn ?? fsp.stat)(cartellaBaseReale).catch(() => null);
    if (!statBase || !statBase.isDirectory()) throw rifiutoDelPercorso('base-not-a-folder');
  }
  const destinazione = join(cartellaBaseReale, nome);
  if (!isPathInside(radiceReale, destinazione)) throw rifiutoDelPercorso('destination-outside-session-workspace');
  const accessFn = deps.accessFn ?? fsp.access;
  const esisteGia = await accessFn(destinazione).then(() => true, () => false);
  if (esisteGia) throw new WorkspaceFileError('An item with this name already exists', 'FILE_EXISTS');
  if (tipo === 'cartella') await (deps.mkdirFn ?? fsp.mkdir)(destinazione);
  else await (deps.writeFileFn ?? fsp.writeFile)(destinazione, '');
  const percorso = relative(radiceReale, destinazione).split(sep).join('/');
  return { percorso };
}

/**
 * "Rivela in Esplora File" — SOLO Windows (`explorer.exe`), dichiarato
 * non simulato altrove. Un SOLO argomento argv (`/select,<percorso>`,
 * verificato via ricerca web la sintassi esatta — niente spazio dopo la
 * virgola): `execFile` non passa da una shell, quindi zero rischio di
 * injection anche con un percorso pieno di caratteri strani.
 *
 * ⛔ `explorer.exe` torna quasi sempre un codice di uscita diverso da
 * zero ANCHE quando ha aperto la finestra correttamente (comportamento
 * noto, non un guasto di questo codice) — l'unico fallimento vero da
 * segnalare è `execFile` che non trova l'eseguibile affatto.
 */
/*
 * ⛔⛔ 10/09/2026 — «APRI», l'azione Windows che mancava. Owner: «con CRUD completo e AZIONI
 * WINDOWS», e poi «fai in modo che le azioni e i pulsanti della libreria funzionino a schermo».
 *
 * Il problema, misurato: la rotta che serve i byte manda `Content-Disposition: attachment` e
 * `application/octet-stream` — giusto per uno SCARICO, ma vuol dire che un pulsante «Apri» agganciato
 * lì farebbe scaricare il file una seconda volta invece di aprirlo. Su Windows «aprire» ha un
 * significato preciso e diverso: lo apre il programma associato all'estensione (Word per un .docx,
 * il visualizzatore foto per un .jpg).
 *
 * ⛔ `explorer.exe <percorso>` è la stessa porta già usata da `rivelaInEsploraFile` qui sotto, senza
 *   `/select`: con il percorso di un FILE, Explorer lo apre col programma associato. Riusa la stessa
 *   politica di processo (`EXPLORER_PROCESS_POLICY`), che ammette solo `explorer.exe`: nessun
 *   eseguibile nuovo, nessuna shell, e il percorso resta un ARGOMENTO — mai una stringa di comando,
 *   che con un nome contenente `&` o `"` sarebbe un'iniezione.
 * ⛔ E come la sorella: fuori da Windows non finge, dichiara che non è disponibile.
 */
/*
 * ⛔⛔ 11/09/2026 — L'UNICA PORTA verso `explorer.exe`, estratta dalle tre azioni che la usavano con
 *   lo stesso identico preambolo copiato tre volte. Non è un riordino estetico: il difetto del
 *   10/09 (il richiamo finito nel posto delle OPZIONI, la promessa mai risolta, la richiesta HTTP
 *   appesa per sempre) viveva in DUE copie e andava curato in due posti. «Una difesa copiata è una
 *   difesa che un giorno diverge» — qui la forma del richiamo, la politica di processo e la regola
 *   «un codice d'uscita non-zero non è un guasto» stanno scritte una volta sola.
 * ⛔ Gli argomenti restano ARGOMENTI (`execFile`, mai una shell): un nome con `&`, `"` o uno spazio
 *   non può diventare un comando.
 */
function lanciaExplorer(argomenti, cartella, deps) {
  const politica = (comando, args, opzioni, callback) => EXPLORER_PROCESS_POLICY.execFile(comando, args, {
    ...opzioni,
    cwd: opzioni?.cwd ?? cartella,
  }, callback);
  const grezza = deps.execFileFn ?? politica;
  /* Chi inietta un finto a tre parametri continua a funzionare: l'ultimo argomento è il richiamo. */
  const execFileFn = (comando, args, opzioni, callback) => (
    grezza.length <= 3
      ? grezza(comando, args, callback)
      : grezza(comando, args, opzioni, callback)
  );
  return new Promise((ok, no) => {
    execFileFn('explorer.exe', argomenti, {}, (errore) => {
      if (errore && errore.code === 'ENOENT') { no(errore); return; }
      ok(); // ⛔ explorer.exe esce con codici non-zero anche quando ha funzionato: è noto, e non è un guasto
    });
  });
}

/*
 * ⛔⛔⛔ 11/09/2026 — «APRI IN ESPLORA FILE», owner dal vivo sulla foto dell'albero: «se faccio tasto
 *   destro sulla ROOT deve poter spuntare "Apri", cioè devo poterla aprire su Windows».
 *
 * Questa è la sorella di `apriFileConProgrammaPredefinito` che sa dire di sì anche a una CARTELLA e
 * alla RADICE della sessione (`percorso: ''`). Perché non si è semplicemente allargata quella:
 *  · la Libreria la usa per i FILE e il suo rifiuto su una cartella è un contratto provato
 *    («⛔ APRI, AL CONTRARIO: una cartella non si apre col programma») — un rifiuto che passa a un sì
 *    non è un allargamento, è un'altra funzione;
 *  · qui invece «aprire» una cartella ha un significato Windows preciso e diverso.
 * ⛔ Ma la PORTA è la stessa (`lanciaExplorer`) e la DIFESA è la stessa (`risolviPercorsoEsistente`,
 *   con l'unica deroga dichiarata: la radice è ammessa) — mai una seconda validazione da tenere
 *   allineata alla prima.
 *
 * Ricerca 11/09/2026, PRIMA di scrivere (WebSearch esaurito per la sessione ⇒ fonti primarie via
 * WebFetch, dichiarato nel rapporto):
 *  · Microsoft Learn, «Launching Applications (ShellExecute, ShellExecuteEx, SHELLEXECUTEINFO)»
 *    (learn.microsoft.com/en-us/windows/win32/shell/launch, pagina datata 2025-07-02, letta
 *    11/09/2026): il verbo predefinito di un oggetto della Shell è `open`, e vale per «file or
 *    folder objects» — cioè aprire una CARTELLA è la stessa operazione di aprire un file, con un
 *    gestore diverso (la finestra di Esplora file invece del programma associato all'estensione).
 *    ⇒ `explorer.exe <cartella>` è la stessa porta già in uso per i file, senza `/select`.
 *  · Stessa pagina: `/select` non compare fra i verbi — è lo switch di Explorer che apre la
 *    cartella GENITORE con l'elemento evidenziato. ⇒ sulla radice sarebbe la cosa sbagliata: aprirebbe
 *    il genitore del workspace, cioè un posto FUORI dal workspace. «Apri» e «Rivela» restano due
 *    azioni diverse, e questa è quella che l'owner ha chiesto.
 */
export async function apriInEsploraFile({ cartella, percorso }, deps = {}) {
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps, true);
  if ((deps.platform ?? process.platform) !== 'win32') {
    throw new WorkspaceFileError('Available only on Windows', 'PLATFORM_UNSUPPORTED');
  }
  await lanciaExplorer([reale], cartella, deps);
  return { aperto: true };
}

export async function apriFileConProgrammaPredefinito({ cartella, percorso }, deps = {}) {
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  if ((deps.platform ?? process.platform) !== 'win32') {
    throw new WorkspaceFileError('Available only on Windows', 'PLATFORM_UNSUPPORTED');
  }
  const stat = await (deps.statFn ?? fsp.stat)(reale);
  /* ⛔ Una cartella si «rivela», non si «apre col programma»: due azioni diverse, due bottoni diversi. */
  if (!stat.isFile()) throw rifiutoDelPercorso('not-a-file-reveal');
  /*
   * ⛔⛔ 10/09/2026 — QUESTA RIGA NON HA MAI FUNZIONATO CON LA POLITICA VERA, e nessun test se n'era
   *   accorto. Il wrapper dichiarava `(comando, argomenti, opzioni, callback)` ma qui sotto veniva
   *   chiamato con TRE argomenti: la funzione di richiamo finiva nel posto delle OPZIONI, e
   *   `callback` restava `undefined` ⇒ `execFile` non richiamava nessuno, la promessa non si
   *   risolveva mai, e la richiesta HTTP restava appesa per sempre.
   * ⛔ Misurato dal vivo il 10/09 premendo il bottone sul 4174: la rotta non rispondeva entro 15
   *   secondi, e `curl` chiudeva con «0 bytes received». Fuori dal server, la funzione restava appesa
   *   oltre gli 8 secondi. Con `execFile` diretto, invece, il richiamo arriva in **126 ms**.
   * ⛔ Perché i test erano verdi: iniettavano un finto a TRE parametri `(comando, argomenti, cb)`,
   *   cioè con la forma sbagliata — un finto che non imita il vero misura il finto. Ora il wrapper
   *   accetta entrambe le forme, e una prova nuova chiama con QUATTRO argomenti come fa il codice.
   */
  await lanciaExplorer([reale], cartella, deps);
  return { aperto: true };
}

export async function rivelaInEsploraFile({ cartella, percorso }, deps = {}) {
  const { reale } = risolviPercorsoEsistente(cartella, percorso, deps);
  if ((deps.platform ?? process.platform) !== 'win32') {
    throw new WorkspaceFileError('Available only on Windows', 'PLATFORM_UNSUPPORTED');
  }
  /* ⛔ Stessa porta della sorella qui sopra (`lanciaExplorer`), e per lo stesso motivo: chiamato con
     tre argomenti il richiamo finiva nel posto delle opzioni e la promessa non si risolveva mai.
     Vedi là la storia — e ora quella cura vive in UN posto solo, non in tre copie. */
  await lanciaExplorer([`/select,${reale}`], cartella, deps);
  return { rivelato: true };
}
