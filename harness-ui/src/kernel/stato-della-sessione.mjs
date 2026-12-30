// Riga 224, parte 0.2.6 (owner 22/11 17:00, punto 3): niente di una sessione passa nella nuova.
//
// La regola: lo stato di una sessione nasce nuovo con la sessione oppure è legato al suo numero; da una
// sessione all'altra passa SOLO ciò che questo elenco dichiara `durevole`, col motivo. È l'elenco unico,
// scritto in un posto solo: ogni contenitore che vive più di un giro FUORI dalla voce della sessione
// (Map, Set, WeakMap, WeakSet che si scrivono e `let` a livello di modulo nel nucleo condiviso, nel motore
// del contesto e nella CLI, più quelli della chiusura di `createSessionRegistry`) ha qui la sua riga.
// La voce (`sessioni.get(id)`) nasce con la sessione e muore con lei: è `sessione` in blocco.
//
// `di: 'sessione'` = indicizzato dal numero della sessione (sessionId, toolCallId, requestId, la voce) o nato con lei.
// `di: 'durevole'` = della macchina, del processo o scelta della persona; le righe «DUREVOLE APPOSTA» di
// `desktop/in-corso/ELENCO-RIGA-224-STATO-DELLA-SESSIONE-2026-11-22.md` stanno qui col loro rimando («elenco 22/11»).
//
// Nessun cambio di comportamento: è un registro che la prova fissa 2
// (`harness-ui/tests/stato-della-sessione-dichiarato.test.mjs`) confronta coi sorgenti a ogni giro.
// Fonti: Claude Code CHANGELOG.md:7797 e :7877 («/clear not fully clearing all session caches», «cached skills»);
// Codex thread_manager.rs:1234 (un oggetto nuovo per conversazione); Hermes use-composer-draft.ts:189 (stato legato all'id).

export const APPARTENENZE = Object.freeze(['sessione', 'durevole']);

// Dove si cercano i contenitori. `CHIUSURE` = il corpo di una fabbrica i cui contenitori a due spazi vivono
// quanto il processo (il registro delle sessioni ne crea uno per server).
export const DOVE_SI_CERCA = Object.freeze([
  Object.freeze({ radice: 'harness-ui/src', estensioni: Object.freeze(['.mjs']) }),
  Object.freeze({ radice: 'context-engine/src', estensioni: Object.freeze(['.mjs']) }),
  Object.freeze({ radice: 'cli/src', estensioni: Object.freeze(['.ts', '.tsx']) }),
]);
export const CHIUSURE = Object.freeze([
  Object.freeze({ file: 'harness-ui/src/session-registry.mjs', inizio: 'export function createSessionRegistry(', fine: '  return registryApi;', rientro: '  ' }),
]);
const SALTA = /(^|\/)(dist|node_modules|fermo-[^/]*)(\/|$)|\.test\.(mjs|ts|tsx)$|\.d\.ts$/;

export function fileDaGuardare(percorso) {
  const p = String(percorso).replace(/\\/g, '/');
  if (SALTA.test(p)) return false;
  return DOVE_SI_CERCA.some((d) => p.startsWith(`${d.radice}/`) && d.estensioni.some((e) => p.endsWith(e)));
}

const CONTENITORE = /^(?:export )?const ([A-Za-z_$][\w$]*)(?:\s*:\s*[^=]+)?\s*=\s*new (?:Map|Set|WeakMap|WeakSet)\b/;
const LEGAME = /^(?:export )?(?:let|var) ([A-Za-z_$][\w$]*)/;

function siScrive(testo, nome) {
  const n = nome.replace(/\$/g, '\\$');
  return new RegExp(`(?<![\\w$.])${n}\\.(?:add|set|delete|clear)\\(`).test(testo);
}

function cercaConRientro(testo, rientro, daRiga, aRiga) {
  const trovati = [];
  const righe = testo.split('\n');
  for (let i = daRiga; i < Math.min(righe.length, aRiga); i += 1) {
    const r = righe[i];
    // le due espressioni partono da `^`: una riga più rientrata (un blocco interno) non le soddisfa
    if (!r.startsWith(rientro)) continue;
    const corpo = r.slice(rientro.length);
    const contenitore = CONTENITORE.exec(corpo);
    if (contenitore && siScrive(testo, contenitore[1])) trovati.push(contenitore[1]);
    const legame = LEGAME.exec(corpo);
    if (legame) trovati.push(legame[1]);
  }
  return trovati;
}

// La chiusura finisce alla riga `fine` (il corpo ha anche righe a colonna zero, che la cerca dei moduli vede già).
function confineDellaChiusura(righe, inizio, fine) {
  const da = righe.findIndex((r) => r.startsWith(inizio));
  if (da < 0) return null;
  const a = righe.findIndex((r, i) => i > da && r.startsWith(fine));
  return [da + 1, a < 0 ? righe.length : a];
}

// testi: Map percorso relativo alla radice del repo (con le barre `/`) -> contenuto.
// Torna [{ file, nome }] di ogni contenitore trovato, senza doppioni.
export function contenitoriNeiSorgenti(testi) {
  const trovati = [];
  const visti = new Set();
  const metti = (file, nome) => {
    const k = chiave(file, nome);
    if (visti.has(k)) return;
    visti.add(k);
    trovati.push({ file, nome });
  };
  for (const [grezzo, testo] of testi) {
    const file = String(grezzo).replace(/\\/g, '/');
    if (!fileDaGuardare(file)) continue;
    const pulito = String(testo); // diviso solo su `\n`: un `\r` in coda non cambia le espressioni, che guardano l'inizio
    for (const nome of cercaConRientro(pulito, '', 0, Infinity)) metti(file, nome);
    const chiusura = CHIUSURE.find((c) => c.file === file);
    if (!chiusura) continue;
    const confine = confineDellaChiusura(pulito.split('\n'), chiusura.inizio, chiusura.fine);
    if (!confine) continue;
    for (const nome of cercaConRientro(pulito, chiusura.rientro, confine[0], confine[1])) metti(file, nome);
  }
  return trovati;
}

function chiave(file, nome) {
  return `${file}#${nome}`;
}

// I contenitori trovati nei sorgenti che l'elenco non dichiara.
export function statoNonDichiarato(testi, elenco = ELENCO_DELLO_STATO) {
  const dichiarati = new Set(elenco.map((r) => chiave(r.file, r.nome)));
  return contenitoriNeiSorgenti(testi).filter((c) => !dichiarati.has(chiave(c.file, c.nome)));
}

// Le righe dell'elenco il cui contenitore non c'è più nei sorgenti.
export function righeOrfane(testi, elenco = ELENCO_DELLO_STATO) {
  const presenti = new Set(contenitoriNeiSorgenti(testi).map((c) => chiave(c.file, c.nome)));
  return elenco.filter((r) => !presenti.has(chiave(r.file, r.nome)));
}

// Le righe doppie, senza appartenenza valida o senza un motivo detto.
export function righeScritteMale(elenco = ELENCO_DELLO_STATO) {
  const viste = new Set();
  return elenco.filter((r) => {
    const k = chiave(r.file, r.nome);
    const doppia = viste.has(k);
    viste.add(k);
    return doppia || !APPARTENENZE.includes(r.di) || typeof r.motivo !== 'string' || r.motivo.trim().length < 8;
  });
}

// Solo ciò che passa da una sessione all'altra.
export function elencoDurevole(elenco = ELENCO_DELLO_STATO) {
  return elenco.filter((r) => r.di === 'durevole');
}

const S = 'sessione';
const D = 'durevole';
function riga(file, nome, di, motivo) {
  return Object.freeze({ file, nome, di, motivo });
}

const H = 'harness-ui/src/';
const K = 'harness-ui/src/kernel/';
const R = 'harness-ui/src/session-registry.mjs';
const C = 'cli/src/';
const PIGRO = 'modulo pesante caricato una volta per processo; codice, non dati di una chat';
const FILA = 'fila o lucchetto dei lavori in volo; si svuota a lavoro finito e non entra in nessuna richiesta';
const PROVE = 'contatore che solo le prove leggono, riscritto a ogni comando giudicato';
const LAVORATORE = 'vive nel processo figlio o nel worker di un solo lavoro e nasce con lui';
const CABLAGGIO = 'collegamento del server fatto una volta all avvio (fabbrica o funzione), uguale per ogni chat';

export const ELENCO_DELLO_STATO = Object.freeze([
  // —— la chiusura di createSessionRegistry (una per server) ——
  riga(R, 'sessioni', S, 'la voce di ogni chat, indicizzata dal sessionId: nasce con la chat e muore con lei'),
  riga(R, 'ospiteAutomazioni', D, CABLAGGIO),
  riga(R, 'ospiteFornitori', D, CABLAGGIO),
  riga(R, 'sessioniEliminate', S, 'i sessionId eliminati, perché una scrittura in ritardo non li faccia rinascere'),
  riga(R, 'scrittureInSospeso', S, 'sessionId -> scritture del giornale in fila'),
  riga(R, 'ripristiniInCorso', S, 'i sessionId che si stanno rileggendo dal disco'),
  riga(R, 'compattazioniInCorso', S, 'i sessionId con una compattazione in volo'),
  riga(R, 'compattazioniInBackground', S, 'sessionId -> la compattazione di sottofondo in volo'),
  riga(R, 'chiuso', D, 'il server è in chiusura gentile: vale per tutte le chat insieme'),
  riga(R, 'recuperoOutputCompletato', D, 'recupero degli output orfani fatto una volta per processo all avvio'),
  riga(R, 'eliminazioniOutputInCorso', S, 'gli output di una chat che si stanno cancellando, per sessionId'),
  riga(R, 'ereditaInCorso', S, 'sessionId della chat nata da una biforcazione -> l eredità degli allegati in volo'),
  riga(R, 'timerServerLocali', D, 'giro dei server locali della macchina'),
  riga(R, 'giroServerLocaliInCorso', D, 'giro dei server locali della macchina'),
  riga(R, 'agentDialoguePending', S, 'id della domanda di una chat -> chi aspetta la risposta'),
  riga(R, 'registryApi', D, CABLAGGIO),
  riga(R, 'contextDeliveries', S, 'chiave debole sulla voce: muore con la chat'),
  riga(R, 'ultimoRipristino', D, 'il conto dell ultimo ripristino all avvio, per il Dottore'),
  riga(R, 'sessioniCorrotte', D, 'le chat illeggibili trovate all avvio, per il Dottore'),
  riga(R, 'sessioniScartate', D, 'le chat scartate all avvio, per il Dottore'),
  riga(R, 'memoStatistiche', S, 'chiave debole sulla voce: muore con la chat'),
  riga(R, 'memoCompattazioni', S, 'chiave debole sul record della chat'),
  riga(R, 'descriviCartellaFn', D, CABLAGGIO),
  riga(R, 'cartelleNote', D, 'elenco 22/11 DUREVOLE APPOSTA: per percorso, cache di macchina delle cartelle'),
  riga(R, 'giroCartelle', D, 'il giro di controllo delle cartelle note (cartelleNote), della macchina'),
  riga(R, 'ultimoGiroCartelle', D, 'il giro di controllo delle cartelle note (cartelleNote), della macchina'),
  riga(R, 'controlliCartelle', D, 'numera i controlli delle cartelle note, della macchina'),
  riga(R, 'operazioniAppese', D, 'controlli delle cartelle note non ancora tornati'),
  riga(R, 'righeInAttesaDi', S, 'elenco 22/11 AZZERATA BENE: sessionId -> righe in attesa'),
  riga(R, 'noteSalvateInSospeso', S, 'elenco 22/11 AZZERATA BENE: sessionId -> note'),
  riga(R, 'ritentiCodaAffittata', S, 'per sessionId, i ritentativi della coda affittata'),
  riga(R, 'avanziDellaRinumerazioneDi', S, 'sessionId -> avanzi riconosciuti all ultimo ripristino'),
  riga(R, 'improntaOspite', D, 'impronta della macchina che ospita il server'),
  riga(R, 'adozioneSfondi', D, 'adozione dei processi in sottofondo della macchina al riavvio'),
  riga(R, 'sorveglianzaAdottati', D, 'sorveglianza dei processi adottati della macchina'),
  riga(R, 'dialoghiInChiusura', S, 'le domande di una chat che si stanno chiudendo, per id'),
  riga(R, 'cartelleSullaCarta', S, 'per toolCallId: la cartella mostrata sulla carta di quella chiamata'),
  riga(R, 'accesoSullaCarta', S, 'per toolCallId: lo stato del remoto mostrato dalla carta'),
  riga(R, 'accesoSullaCartaSenzaId', S, 'chiave debole sulla chiamata senza toolCallId'),
  riga(R, 'fileSullaCarta', S, 'per toolCallId: il file mostrato dalla carta'),
  riga(R, 'codeImpostazioni', S, 'elenco 22/11 AZZERATA BENE: sessionId -> la fila delle impostazioni'),
  riga(R, 'chiaviDelleCartelle', D, 'elenco 22/11 DUREVOLE APPOSTA: per percorso, cache di 5 s della chiave della cartella'),
  riga(R, 'ricaricheInCorso', S, 'sessionId -> la rilettura dal disco in volo'),
  riga(R, 'vociInRicarica', S, 'chiave debole sulla voce in ricarica'),
  riga(R, 'vecchiaInRicaricaDi', S, 'sessionId -> la voce vecchia finché la nuova si legge'),
  // —— session-registry.mjs, livello di modulo ——
  riga(R, 'capacitaDegliAscoltatori', S, 'chiave debole sull ascoltatore della chat: muore con lui'),
  riga(R, 'stimaAttrezziDiBase', D, 'stima degli schemi degli attrezzi di base, ricavata dal codice: uguale per ogni chat'),
  riga(R, 'usciteOrfanePotate', D, 'M8: potatura delle cartelle uscite/<id> senza giornale, fatta una volta per processo al primo ripristino'),
  riga(R, 'copieDelleCartelleInCorso', S, 'M8: copie delle cartelle salvate verso una figlia in volo; ognuna si toglie da sé a copia finita (finally)'),
  riga(R, 'copieDelRamo', S, 'M8: id della figlia -> la copia che il suo primo giro aspetta; tolta a copia finita o se la figlia non nasce'),
  riga(R, 'valoriNotiDelTaglio', D, 'valori delle chiavi della persona (fornitore, ricerca, ambiente), non di una chat: riscritti prima di ogni uso, mai su disco'),
  // —— server (harness-ui/src) ——
  riga(`${H}artifact-store.mjs`, 'artefatti', D, 'giudice v3093 02/12: durevole, l artefatto è una scelta della persona, apribile dal suo link; non entra nella richiesta al modello'),
  riga(`${H}attivita-figlia.mjs`, 'accumulatoriPerVoce', S, 'chiave debole sulla voce: muore con la chat'),
  riga(`${H}blocchi/in-libreria.mjs`, 'lucchetti', D, FILA),
  riga(`${H}blocchi/in-libreria.mjs`, 'scansioniInVolo', D, FILA),
  riga(`${H}blocchi/prompt-del-catalogo.mjs`, 'MEMORIA', D, 'elenco 22/11 DUREVOLE APPOSTA: memo di un testo puro'),
  riga(`${H}chat-file-upload.mjs`, 'modiConosciuti', D, 'riga 8: i modi dell aiutante di caricamento, per percorso e impronta dell eseguibile: della macchina, uguali per ogni chat'),
  riga(`${H}browser-annota.mjs`, 'installati', S, 'chiave debole sul browser pilotato, dentro per sessionId'),
  riga(`${H}chatgpt-collegamento.mjs`, 'delProcesso', D, 'i collegamenti di rete del processo, non dati di una chat'),
  riga(`${H}computer-use/aiutante-mcp.mjs`, 'perMacchina', D, 'elenco 22/11 DUREVOLE APPOSTA: un aiutante per macchina'),
  riga(`${H}computer-use/aiutante-mcp.mjs`, 'processoInChiusura', D, 'il processo si sta chiudendo'),
  riga(`${H}computer-use/aiutante-mcp.mjs`, 'ascoltaIlSegno', D, 'ascolto del canale col guscio, uno per processo'),
  riga(`${H}computer-use/aiutante-mcp.mjs`, 'conIlCursore', D, 'gli aiutanti della macchina che hanno il cursore'),
  riga(`${H}computer-use/attrezzo.mjs`, 'SCHERMI_OCCUPATI', D, 'lucchetto dello schermo sull aiutante: uno schermo per macchina'),
  riga(`${H}computer-use/protezioni.mjs`, 'passoClasse', D, 'appoggio di una lettura, riscritto a ogni chiamata'),
  riga(`${H}computer-use/protezioni.mjs`, 'MEMO_NORMA', D, 'memo di un testo puro: stesso testo, stessa forma'),
  riga(`${H}contesto-del-progetto.mjs`, 'cache', D, 'preamboli per cartella|permesso|modello: memo dei file del progetto, rinnovato in sottofondo'),
  riga(`${H}document-generator.mjs`, 'pdfMakeInstance', D, PIGRO),
  riga(`${H}evoluzione/compilatore.mjs`, 'idDeiProgrammi', S, 'chiave debole sull istruzione compilata: muore col programma della creazione'),
  riga(`${H}evoluzione/compilatore.mjs`, 'numeroDiProgramma', D, 'giudice v3264: contatore del processo, condiviso fra le sessioni, che numera i programmi compilati; non porta dati di nessuna sessione; Evolution spenta, non entra in nessuna richiesta'),
  riga(`${H}forme-di-segreto.mjs`, 'memoria', D, 'memo di un testo puro, con tetto'),
  riga(`${H}forme-di-segreto.mjs`, 'caratteriInMemoria', D, 'il tetto del memo di testo puro qui sopra'),
  riga(`${H}galaxy-campi-elenco.mjs`, 'motiviPerCarta', S, 'chiave debole sulla carta in attesa della voce: muore con la carta e con la chat'),
  riga(`${H}generation-idle.mjs`, 'dispatcherPerLimite', D, 'pool di socket per limite, del processo'),
  riga(`${H}generation-idle.mjs`, 'socketUsati', D, 'i socket su cui e gia partita una richiesta; insieme debole, nessun dato di chat'),
  riga(`${H}generation-idle.mjs`, 'giroInPartenza', D, 'la richiesta che parte in questo passo, azzerata subito dopo; nessun dato di chat'),
  riga(`${H}generation-idle.mjs`, 'socketOsservati', D, 'una volta per processo: il canale diagnostico di undici e gia ascoltato'),
  riga(`${H}ascolto-anticipato.mjs`, 'inCorso', D, 'il solo ascolto anticipato di questo avvio del server, consegnato all applicazione; nessun dato di chat'),
  riga(`${H}guardia-portachiavi-prove.mjs`, 'letturaInCorso', D, 'guardia del portachiavi delle prove, una per processo'),
  riga(`${H}guardia-portachiavi-prove.mjs`, 'decisione', D, 'guardia del portachiavi delle prove, una per processo'),
  riga(`${H}library-store.mjs`, 'lucchettiVoce', D, FILA),
  riga(`${H}lingua-del-testo.mjs`, 'caricamento', D, PIGRO),
  riga(`${H}motore-architetture.mjs`, 'cache', D, 'per percorso della libreria del motore, con la data del file: della macchina'),
  riga(`${H}path-policy.mjs`, 'esitiDegliEsempi', D, 'esito per file d esempio sul disco, con tetto: della macchina'),
  riga(`${H}process-output-encoding.mjs`, 'iconv', D, PIGRO),
  riga(`${H}process-output-worker.mjs`, 'db', D, LAVORATORE),
  riga(`${H}pty-terminal.mjs`, 'nodePty', D, PIGRO),
  riga(`${H}public-problem.mjs`, 'diagnostics', D, 'riferimento del Dottore -> dettaglio di un errore, per chi lo apre dal suo link'),
  riga(`${H}remoto/binding.mjs`, 'memoria', D, PIGRO),
  riga(`${H}remoto/computer-in-uso.mjs`, 'inCorso', D, 'quanti passi di uso del computer girano ora su questa macchina, di ogni chat: ferma la conferma del codice; un numero, nessun dato di chat'),
  riga(`${H}remoto/computer-in-uso.mjs`, 'ultimoPasso', D, 'ora dell ultimo passo di uso del computer su questa macchina: un clic puo ancora arrivare; un numero, muore al riavvio'),
  riga(`${H}remoto/elevazione.mjs`, 'memoria', D, 'la risposta di questo processo sull elevazione, chiesta una volta'),
  riga(`${H}research/deposito-a-pezzi.mjs`, 'code', D, FILA),
  riga(`${H}research-orchestrator.mjs`, 'DETTAGLI_RICERCA', D, 'tabella fissa delle frasi'),
  riga(`${H}research-store.mjs`, 'codeDelGiornale', D, FILA),
  riga(`${H}runtime-owner-adapter.mjs`, 'SONDE_IN_VOLO', D, 'fonte|modello -> la sonda in volo, condivisa da chi arriva nel frattempo'),
  riga(`${H}runtime-owner-adapter.mjs`, 'RICHIESTE_GIA_ALLARGATE', S, 'chiave debole sulla richiesta: muore con lei'),
  riga(`${H}runtime-owner-adapter.mjs`, 'SINTESI_SENZA_NONE', D, 'i modelli che rifiutano effort none: un fatto del fornitore, non della chat'),
  riga(`${H}runtime-owner-adapter.mjs`, 'richiesteAperte', D, 'fonte -> richieste al fornitore in volo in questo processo: si svuota a richiesta finita'),
  riga(`${H}session-attesa.mjs`, 'letture', S, 'percorso del file della chat -> ciò che se ne è già letto'),
  riga(`${H}session-store.mjs`, 'affittiPerArchivio', D, 'affitti per cartella dell archivio, del processo'),
  riga(`${H}session-store.mjs`, 'uscitaAffittiRegistrata', D, 'uscita del processo registrata una volta'),
  riga(`${H}session-store.mjs`, 'sospesiPerPercorso', S, 'percorso del file della chat -> le righe sospese'),
  riga(`${H}session-store.mjs`, 'codeDiScrittura', S, 'percorso del file della chat -> la fila di scrittura'),
  riga(`${H}session-store.mjs`, 'percorsiConCodaIncerta', S, 'percorsi dei file delle chat con fila incerta'),
  riga(`${H}session-store.mjs`, 'politicaSync', D, 'politica di scrittura letta dall ambiente all avvio'),
  riga(`${H}session-store.mjs`, 'modalitaPerCartella', D, 'cosa sa fare il disco di una cartella: della macchina'),
  riga(`${H}tool-forge-store.mjs`, 'codaPerStrumento', D, FILA),
  riga(`${H}workflow/esegui-programma.mjs`, 'inFlight', D, FILA),
  riga(`${H}workflow/programma-host.mjs`, 'attesaDelTurnoLocale', D, FILA),
  riga(`${H}workflow/programma-host.mjs`, 'turnoLocaleOccupato', D, FILA),
  riga(`${H}workflow/programma-registro.mjs`, 'tenutiQui', D, 'gettoni dei blocchi tenuti da questo processo'),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'heapRefused', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'spentUsd', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'outbox', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'final', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'closing', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'poisoned', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'lastJobError', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'sliceStart', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'pendingCalls', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'currentPhase', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'logLines', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'promptBytes', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'issued', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'markFinished', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'deferreds', S, LAVORATORE),
  riga(`${H}workflow/recinto-lavoratore.mjs`, 'nextId', S, LAVORATORE),
  riga(`${H}workflow/store.mjs`, 'RUN_CACHES', D, 'chiave debole sul negozio dei flussi, uno per server'),
  riga(`${H}workflow/store.mjs`, 'ACTIVE_CLAIMS', D, 'chiave debole sul negozio dei flussi, uno per server'),
  riga(`${H}workflow/store.mjs`, 'ADMISSION_QUEUES', D, 'chiave debole sul negozio dei flussi, uno per server'),
  riga(`${H}workflow/store.mjs`, 'RUN_WATCHERS', D, 'chiave debole sul negozio dei flussi, uno per server'),
  riga(`${H}workflow/store.mjs`, 'STATUS_WATCHERS', D, 'chiave debole sul negozio dei flussi, uno per server'),
  riga(`${H}workflow/store.mjs`, 'DEFINITION_INDEXES', D, 'chiave debole sul negozio dei flussi, uno per server'),
  riga(`${H}workflow/store.mjs`, 'DEFINITION_VIEW_CACHES', D, 'chiave debole sul negozio dei flussi, uno per server'),
  riga(`${H}workspace-watcher.mjs`, 'guardati', D, 'un osservatore per cartella del progetto: della macchina'),
  // —— nucleo (harness-ui/src/kernel) ——
  riga(`${K}cancellazioni-critiche.mjs`, 'memoriaDeiVeri', D, 'elenco 22/11 DUREVOLE APPOSTA: percorsi veri del disco, della macchina'),
  riga(`${K}cancellazioni-critiche.mjs`, 'ultimeLetture', D, PROVE),
  riga(`${K}cancellazioni-critiche.mjs`, 'ultimoLavoro', D, PROVE),
  riga(`${K}cancellazioni-critiche.mjs`, 'ultimiEspansi', D, PROVE),
  riga(`${K}cancellazioni-critiche.mjs`, 'ultimiPassiDelGlob', D, PROVE),
  riga(`${K}cancello-in-worker.mjs`, 'corrente', D, 'il worker del cancello, uno per processo'),
  riga(`${K}cancello-in-worker.mjs`, 'radiciScritte', D, 'elenco 22/11 DUREVOLE APPOSTA: radici già scaldate nel worker, della macchina'),
  riga(`${K}casa-linux-servente.mjs`, 'inCorso', S, 'nel processo della casa Linux: id della richiesta -> il lavoro in volo'),
  riga(`${K}consumo-di-servizio.mjs`, 'contatoreRiassunti', D, 'elenco 22/11 DUREVOLE APPOSTA: numera i riassunti del processo'),
  riga(`${K}estrai-documento.mjs`, 'pdfjs', D, PIGRO),
  riga(`${K}lanciatore-windows.mjs`, 'sogliaAvvio', D, 'elenco 22/11 DUREVOLE APPOSTA: misura del lanciatore della macchina'),
  riga(`${K}lanciatore-windows.mjs`, 'statoAttuale', D, 'elenco 22/11 DUREVOLE APPOSTA: stato del lanciatore della macchina'),
  riga(`${K}lanciatore-windows.mjs`, 'motiviDetti', D, 'elenco 22/11 DUREVOLE APPOSTA: un avviso detto una volta per processo'),
  riga(`${K}lanciatore-windows.mjs`, 'appoggioRifiutato', D, 'elenco 22/11 DUREVOLE APPOSTA: fatto della macchina'),
  riga(`${K}lanciatore-windows.mjs`, 'sganciRifiutato', D, 'fatto della macchina, come appoggioRifiutato'),
  riga(`${K}pavimento-comandi.mjs`, 'apiciAnsiC', D, 'appoggio di una lettura, acceso e spento dentro la stessa chiamata'),
  riga(`${K}pavimento-comandi.mjs`, 'runtimeInMemoria', D, PIGRO),
  riga(`${K}ponte-attrezzi.mjs`, 'divisioniFatte', D, 'chiave debole sulla lista degli attrezzi: stessa lista, stessa divisione'),
  riga(`${K}strumenti-da-soli.mjs`, 'conFrase', D, 'chiave debole sulla lista divisa: stessa lista, stessa frase'),
  riga(`${K}talosHarness.mjs`, 'filtriGitignore', D, 'elenco 22/11 DUREVOLE APPOSTA: filtri per cartella, della macchina'),
  riga(`${K}talosHarness.mjs`, 'testiDeiDocumenti', D, 'elenco 22/11 DUREVOLE APPOSTA: testo per file e data, della macchina'),
  riga(`${K}talosHarness.mjs`, 'ripgrepRisolto', D, 'elenco 22/11 DUREVOLE APPOSTA: dove sta ripgrep sulla macchina'),
  riga(`${K}talosHarness.mjs`, 'distroWslCache', D, 'elenco 22/11 DUREVOLE APPOSTA: la distro WSL della macchina'),
  riga(`${K}utente-wsl.mjs`, 'fattiWslCache', D, 'elenco 22/11 DUREVOLE APPOSTA: fatti WSL della macchina (riga 9: la mappa vive in utente-wsl.mjs, dimenticaFattiWsl la svuota dopo «Crea utente»)'),
  riga(`${K}talosHarness.mjs`, 'cartelleLibCalcolate', D, 'cartelle delle librerie del programma, calcolate una volta'),
  riga(`${K}talosHarness.mjs`, 'valoriTraVirgolette', D, 'appoggio di una lettura, acceso e spento dentro la stessa chiamata (rev11)'),
  riga(`${K}talosHarness.mjs`, 'variabiliDiPowerShell', D, 'appoggio di una lettura, acceso e spento dentro la stessa chiamata (rev12)'),
  riga(`${K}talosHarness.mjs`, 'righeIntere', D, 'appoggio di una lettura del testo, azzerato all inizio di ogni lettura'),
  riga(`${K}talosHarness.mjs`, 'testiNascosti', D, 'appoggio di una lettura del testo, azzerato all inizio di ogni lettura'),
  riga(`${K}talosHarness.mjs`, 'corpiSaltati', D, 'appoggio di una lettura del testo, azzerato all inizio di ogni lettura'),
  riga(`${K}talosHarness.mjs`, 'PUBBLICANO_PER_PROGRAMMA', D, 'tabella fissa dei programmi che pubblicano, completata una volta al caricamento'),
  riga(`${K}talosHarness.mjs`, 'comandoIntero', D, 'appoggio di un comando giudicato, acceso e spento dentro la stessa chiamata (finally)'),
  riga(`${K}talosHarness.mjs`, 'cartellaSpostata', D, 'appoggio di un comando giudicato, acceso e spento dentro la stessa chiamata (finally)'),
  riga(`${K}talosHarness.mjs`, 'cartellaIncerta', D, 'appoggio di un comando giudicato, acceso e spento dentro la stessa chiamata (finally)'),
  riga(`${K}talosHarness.mjs`, 'inUnTestoNascosto', D, 'appoggio di una lettura, rimesso com era nel finally della stessa chiamata'),
  riga(`${K}talosHarness.mjs`, 'lettiInQuestoComando', D, 'memo di un comando, nato e azzerato dentro la stessa chiamata (finally)'),
  riga(`${K}chiavi-negli-indirizzi.mjs`, 'SEGNATI', S, 'chiave debole sull insieme dei valori nato a ogni chiamata: muore con lui, un insieme nuovo non eredita i segni'),
  riga(`${K}chiavi-negli-indirizzi.mjs`, 'finestreGiaFatte', S, 'chiave debole sull insieme dei valori nato a ogni chiamata: muore con lui'),
  // —— motore del contesto ——
  riga('context-engine/src/node/sqlite-worker.mjs', 'vector', D, LAVORATORE),
  riga('context-engine/src/node/sqlite-worker.mjs', 'transactionDepth', D, LAVORATORE),
  riga('context-engine/src/node/sqlite-worker.mjs', 'usageBackfilled', D, LAVORATORE),
  riga('context-engine/src/node/sqlite-worker.mjs', 'queue', D, LAVORATORE),
  // —— terminale (cli/src) ——
  riga(`${C}diagnostics/development-log.ts`, 'state', D, 'il registro di sviluppo del processo'),
  riga(`${C}diagnostics/development-log.ts`, 'hooksInstalled', D, 'il registro di sviluppo del processo'),
  riga(`${C}main.ts`, 'interactiveScreenRan', D, 'lo schermo interattivo è partito una volta in questo processo'),
  riga(`${C}provider/missing-key.ts`, 'registry', D, 'la tabella dei fornitori del kernel, uguale per ogni chat'),
  riga(`${C}provider/openrouter-routing.ts`, 'personal', D, 'scelta della persona: config.models, letta dalla configurazione'),
  riga(`${C}provider/store.ts`, 'active', D, 'il portachiavi scelto dal processo'),
  riga(`${C}provider/store.ts`, 'MEMORY_STORES', D, 'il portachiavi in memoria del processo, per nome'),
  riga(`${C}provider/chatgpt-plan.ts`, 'leftBehind', D, FILA),
  riga(`${C}provider/environment-keys.ts`, 'ORIGINS', D, 'chiave debole sulla tabella dei fornitori, uguale per ogni chat'),
  riga(`${C}remote/http-deps.ts`, 'ARCHIVES', D, PIGRO),
  riga(`${C}remote/iroh-component.ts`, 'loadedBindings', D, PIGRO),
  riga(`${C}runtime/replay-coalescer.ts`, 'folded', S, 'chiave debole sull evento della chat già piegato'),
  riga(`${C}runtime/session-modes.ts`, 'modes', S, 'sessionId -> il modo dei permessi di quella chat'),
  riga(`${C}security/project-trust.ts`, 'SESSION_RECORDS', D, 'giudice v3093 02/12 (TD1): project-trust.ts:130, chiave radice di fiducia + identità della cartella (sessionKey :131), mai di una chat; vive quanto il processo, un processo nuovo non ne ha'),
  riga(`${C}tui/components/transcript-virtualizer.ts`, 'KEPT_ESTIMATES', S, 'chiave debole sulla riga della trascrizione: muore con lei'),
  riga(`${C}tui/panel/shelf.ts`, 'backgrounds', D, 'disegno dello sfondo dello scaffale, calcolato una volta'),
  riga(`${C}tui/row-writer.ts`, 'writers', D, 'chiave debole sul flusso del terminale'),
  riga(`${C}tui/tools/change.ts`, 'DIFFS', S, 'chiave debole sulla modifica mostrata: muore con lei'),
  riga(`${C}tui/tools/change.ts`, 'FRAGMENTS', D, 'memo di un testo puro (le ultime 64 coppie), così un ridisegno non rifà il confronto'),
  riga(`${C}workspace/safe-git.ts`, 'shared', D, 'una lettura di git condivisa per meno di un secondo, mai oltre un giro'),
  riga(`${C}provider/system-keyring.ts`, 'moduleLoads', D, PIGRO),
  riga(`${C}relaunch.ts`, 'wanted', D, 'la cartella in cui il processo si rilancia'),
  riga(`${C}remote/elevation.ts`, 'cached', D, 'la risposta di questo processo sull elevazione, chiesta una volta'),
  riga(`${C}runtime/model-permission.ts`, 'starting', S, 'il modo della chat che sta nascendo, rimesso com era a fine avvio'),
  riga(`${C}runtime/repo.ts`, 'bundledRipgrep', D, 'dove sta ripgrep, una volta per processo'),
  riga(`${C}security/control-path.ts`, 'kernelCheck', D, PIGRO),
  riga(`${C}security/execution-backends.ts`, 'checks', D, 'controlli della macchina sul recinto di esecuzione'),
  riga(`${C}security/execution-backends.ts`, 'runningChecks', D, 'controlli della macchina sul recinto di esecuzione'),
  riga(`${C}security/execution-backends.ts`, 'sharedBackends', D, 'il recinto di esecuzione misurato una volta per macchina'),
  riga(`${C}security/home-credentials.ts`, 'identities', D, 'identità dei file delle credenziali della macchina, pochi secondi'),
  riga(`${C}security/mxc-execution-backend.ts`, 'sdkModule', D, PIGRO),
  riga(`${C}security/process-tree-probe.ts`, 'seq', D, 'dentro il testo di uno script figlio, non stato di questo processo'),
  riga(`${C}security/project-resource-inventory.ts`, 'sharedRule', D, PIGRO),
  riga(`${C}tui/boot/cinematic.ts`, 'resting', D, 'disegno della medaglia calcolato una volta'),
  riga(`${C}tui/launch-state.ts`, 'cachedBuildId', D, 'il numero della build del programma'),
  riga(`${C}tui/react-runtime.ts`, 'loaded', D, PIGRO),
  riga(`${C}workspace/places.ts`, 'probe', D, 'i posti della macchina, chiesti una volta'),
  riga(`${C}workspace/safe-git.ts`, 'kernel', D, PIGRO),
  // Righe del 19/12 (cura dei rossi vecchi della 0.2.9): contenitori entrati dal 17 al 18/12 senza riga.
  // L orfana `cli/src/tui/tools/argument-masks.ts#kernel` è uscita: 09be2ae64 (18/12) carica le maschere una volta in
  // `cli/src/runtime/secret-masks.ts` (`const kernelMasks = await loadMasks()`, che non è un contenitore).
  riga(`${H}computer-use/conferma-invio.mjs`, 'GIA_VISTE', D, 'memo delle scritture Unicode di un carattere (funzione pura), al massimo 4096 voci'),
  riga(`${H}dettatura/numeri-dettati-it.mjs`, 'LESSICO', D, 'tabella fissa delle parole numerali 0-999, scritta una volta al caricamento'),
  riga(`${K}vista-allegati-shell.mjs`, 'LETTURE_SEMPLICI', D, 'tabella fissa dei comandi di sola lettura, coi due alias scritti al caricamento'),
  riga(`${H}velocita/sonde.mjs`, 'buffer', D, 'sonde dei tempi del processo (TALOS_SONDE_VELOCITA=1): solo nomi di tappe e numeri, un JSONL per processo, mai di una chat'),
  riga(`${H}velocita/sonde.mjs`, 'scritturaInCorso', D, 'sonde dei tempi del processo (TALOS_SONDE_VELOCITA=1): solo nomi di tappe e numeri, un JSONL per processo, mai di una chat'),
  riga(`${H}velocita/sonde.mjs`, 'svuotaProgrammato', D, 'sonde dei tempi del processo (TALOS_SONDE_VELOCITA=1): solo nomi di tappe e numeri, un JSONL per processo, mai di una chat'),
  riga(`${H}velocita/sonde.mjs`, 'file', D, 'sonde dei tempi del processo (TALOS_SONDE_VELOCITA=1): solo nomi di tappe e numeri, un JSONL per processo, mai di una chat'),
  riga(`${H}velocita/sonde.mjs`, 'ultimaTappa', D, 'sonde dei tempi del processo (TALOS_SONDE_VELOCITA=1): solo nomi di tappe e numeri, un JSONL per processo, mai di una chat'),
  riga(`${H}velocita/sonde.mjs`, 'contatoreId', D, 'sonde dei tempi del processo (TALOS_SONDE_VELOCITA=1): solo nomi di tappe e numeri, un JSONL per processo, mai di una chat'),
  riga(`${H}velocita/sonde.mjs`, 'giaSegnate', D, 'sonde dei tempi del processo (TALOS_SONDE_VELOCITA=1): solo nomi di tappe e numeri, un JSONL per processo, mai di una chat'),
  // Righe del 19/12 (cura 029, i 22 rimasti): lette alla fonte, dichiarate per ciò che il codice FA oggi. Solo elenco.
  // —— la chiusura di createSessionRegistry: i figli di un programma (workflow_run) ——
  riga(R, 'fineDeiFigliDelProgramma', S, 'childId (sessionId della figlia) -> chi aspetta la sua fine; tolto alla consegna o alla chiusura forzata'),
  riga(R, 'figliDelProgramma', D, 'childId -> runId, mai tolto: tenuto per il processo apposta (ripresa del programma dopo un crash); muore al riavvio'),
  riga(R, 'finiDeiFigliDelProgramma', D, 'childId -> fine consegnata (esito, costo, riassunto), mai tolta: la prima fine vince per tutto il processo; muore al riavvio'),
  riga(R, 'chiusureForzateInAttesa', S, 'runId di un programma fermato -> timer della chiusura forzata; tolto quando scatta o quando l ultima figlia chiude'),
  // —— nucleo ——
  riga(`${H}contesto-del-progetto.mjs`, 'inCorso', D, 'come cache: cartella|permesso|modello -> costruzione del preambolo in volo, tolta a costruzione finita'),
  riga(`${H}contesto-del-progetto.mjs`, 'daRipreparare', D, 'come cache: ingressi dei preamboli buttati da rifare a fine giro, per cartella|permesso|modello, al massimo 32'),
  riga(`${H}contesto-del-progetto.mjs`, 'generazioni', D, 'come cache: per cartella, quante volte il disco è cambiato; mai una chat'),
  riga(`${K}ambito-firmato.mjs`, 'psl', D, 'elenco dei suffissi pubblici letto una volta dal file del pacchetto (sha256 fisso)'),
  riga(`${K}ambito-firmato.mjs`, 'congelati', D, 'lavoro -> impronta dell ambito, mai tolta: vive col processo; oggi nessun chiamante passa lavoro'),
  riga(`${K}ambito-firmato.mjs`, 'verificati', D, 'chiave debole sull ambito verificato in questo processo: muore con l oggetto, non con una chat'),
  riga(`${K}ambito-firmato.mjs`, 'confermeUmane', D, 'gettone della seconda conferma -> impronta, monouso, 5 minuti, al massimo 64; della carta, non di una chat'),
  riga(`${K}letture-su-richiesta.mjs`, 'cartellaOmbre', D, 'la cartella delle ombre di Git, una per processo (ACL del solo utente)'),
  riga(`${K}letture-su-richiesta.mjs`, 'ombreVive', D, 'ombra di Git in volo -> file scritti; tolta a lettura finita (in sottofondo dopo 1 h); percorsi, nessun dato di chat'),
  riga(`${K}letture-su-richiesta.mjs`, 'basiNostre', D, 'le cartelle delle ombre create da questo processo'),
  riga(`${K}letture-su-richiesta.mjs`, 'pulizie', D, FILA),
  riga(`${K}pavimento-comandi.mjs`, 'conto', D, 'appoggio di una lettura, acceso e spento dentro la stessa chiamata'),
  riga(`${K}pavimento-comandi.mjs`, 'profonditaLetterale', D, 'appoggio di una lettura, acceso e spento dentro la stessa chiamata'),
  riga(`${K}pavimento-comandi.mjs`, 'memoLetterale', D, 'appoggio di una lettura, acceso e spento dentro la stessa chiamata'),
  riga(`${K}registro-kali.mjs`, 'testimoni', D, 'per percorso del registro Kali, le voci più alte viste in questo processo (guardia contro la coda tagliata)'),
  // —— CLI, carta d approvazione ——
  riga(`${C}tui/event-adapter.ts`, 'approvalCommands', S, 'chiave debole sull evento della carta: muore con la carta'),
  riga(`${C}tui/event-adapter.ts`, 'approvalViews', S, 'chiave debole sull evento della carta: muore con la carta'),
  riga(`${C}tui/overlays/approval-dialog.ts`, 'commandChoices', S, 'chiave debole sull azione mostrata dalla carta: muore con la carta'),
  // Righe del 19/12 (cura 0210, dopo l unione di Evolution): lette alla fonte, dichiarate per ciò che il codice FA oggi. Solo elenco.
  // —— il firmatore di Evolution: tutto del processo (di QUESTO avvio), niente di una chat, niente sul disco ——
  riga(`${H}evoluzione/firmatore.mjs`, 'vivi', D, 'processi dell aiutante di Windows vivi; tolti alla fine o alla fermata, uccisi all uscita di node; nessun dato di chat'),
  riga(`${H}evoluzione/firmatore.mjs`, 'uscitaArmata', D, 'segno una tantum: l uscita di node che ferma gli aiutanti è armata una volta per processo'),
  riga(`${H}evoluzione/firmatore.mjs`, 'condiviso', D, 'l aiutante di Windows condiviso, uno per processo, creato alla prima chiamata e mai rimesso a null; codice, non dati di una chat'),
  riga(`${H}evoluzione/firmatore.mjs`, 'RIFIUTATO_IN_QUESTO_AVVIO', D, 'per cartella dei dati: il TPM ha rifiutato in questo avvio; tolto quando il TPM risponde sano, muore al riavvio, mai sul disco'),
  riga(`${H}evoluzione/firmatore.mjs`, 'SOFTWARE_SCELTO', D, 'per cartella dei dati: il ripiego software scelto dalla persona (conferma: true) per questo avvio; tolto con «riprova» o col TPM sano, muore al riavvio, mai sul disco'),
  riga(`${H}evoluzione/firmatore.mjs`, 'CHIAVI_TPM_PROVATE', D, 'per cartella dei dati: chiavi pubbliche dispositivo:… rese dal TPM in questo avvio; quelle di una cartella tolte a una prova del TPM fallita lì (tutte, se la cartella manca), muoiono al riavvio'),
  // —— la porta di Evolution nel nucleo ——
  riga(`${H}porta-evoluzione.mjs`, 'registrate', D, 'porte di Evolution registrate UNA volta dal guscio del PC prima del server (seconda volta rifiutata), mai tolte; cablaggio uguale per ogni chat'),
  // —— sfondo per lo schermo (giudice 19/12 13:22) ——
  riga(`${H}sfondo-per-lo-schermo.mjs`, 'GIA_COPERTI', D, 'come cache: testo coperto per comando, svuotata a 256 voci; mai una chat'),
  // —— blocco 0.2.10: fiducia per progetto, identità di git in WSL, connettori remoti ——
  riga(`${H}fiducia-per-progetto.mjs`, 'WORKTREE_DELLE_FIGLIE', D, 'per percorso: di quale progetto è il worktree di una figlia, confrontato con l identità della cartella; muore al riavvio, mai sul disco'),
  riga(`${H}fiducia-per-progetto.mjs`, 'CODE', D, 'coda delle scritture per file della fiducia; la voce si toglie quando la scrittura finisce'),
  riga(`${H}kernel/identita-git-wsl.mjs`, 'lette', D, 'come cache a tempo: nome ed email di git per cartella WSL; mai una chat'),
  riga(`${H}mcp-trasporto-remoto.mjs`, 'STATI', D, 'WeakMap per collegamento a un connettore remoto: muore col collegamento'),
  riga(`${H}mcp-trasporto-remoto.mjs`, 'VISTI', D, 'WeakMap per errore già tradotto: muore con l errore'),
  riga(`${H}mcp-trasporto-remoto.mjs`, 'PERSE', D, 'WeakSet degli errori «sessione persa» del connettore: muore con l errore'),
  riga(`${C}security/project-resource-inventory.ts`, 'sharedRemoteRule', D, 'il modulo della regola sui connettori remoti, caricato una volta per processo (rimesso a null se il caricamento fallisce); codice, non dati di una chat'),
]);
