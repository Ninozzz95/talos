/**
 * Evolution B, lotto 1 (`DISEGNO-EVOLUTION-ESECUTORI-2026-12-21.md`, decisioni del giudice): l'esecutore delle letture INTERNE di una
 * creazione. Una tabella dice capacità → fonte, argomenti e campi ammessi; `permessoDiLettura` è l'unico punto che decide il permesso e
 * `pulisci` l'unico che ripulisce i dati, per tutte le letture. Una lettura non chiama il modello, non apre un giro e non chiede carte.
 * La pagina manda solo impronta, id e valori digitati: capacità e argomenti si prendono qui dal manifesto della versione attiva.
 * Fonti: `t3code-2026-12-06/apps/server/src/mcpApps/McpAppRequests.ts:29,:140-143` (le viste non aprono giri; il controllo sta sul server),
 * `codex-2026-12-02/codex-rs/app-server/src/request_processors/mcp_processor.rs:813-815` (prima il permesso della chat, poi la chiamata);
 * unione delle richieste identiche: https://oneuptime.com/blog/post/2026-01-23-nodejs-request-coalescing/view (21/12/2026);
 * lettura col tempo contato: `codex-2026-12-02/codex-rs/core/src/agent/control/sender_context.rs:87`; di un avviso ripetuto si vede solo
 * il primo: `hermes-agent-2026-12-02/agent/auxiliary_client.py:152`.
 *
 * Limiti dichiarati.
 * - Tempo massimo: solo `automations.status` si ferma a metà (fra l'elenco e i giri); le altre sei fonti non accettano un segnale, quindi il
 *   posto si libera, il risultato si butta e la fonte finisce da sola. Una fonte sincrona che blocca il processo non si può interrompere.
 * - Rifiuti: il conto sta in memoria fino alla riga dopo o alla chiusura; se TALOS è ucciso di colpo si perde (la prima riga c'è sempre).
 * - Percorsi: nella prosa la fine di un percorso con spazi non si vede. Fuori dalla cartella personale di questo PC resta in parte leggibile
 *   un ultimo pezzo con spazi e senza estensione («C:\Users\Altro Nome») o con estensione di una lettera, e una cartella `/…` con spazi.
 *   «C:\Users\Mario Rossi» senza una barra dopo, se la mia è «Mario», lascia « Rossi»: non si distingue dalla frase. Si prende anche il
 *   testo fra un percorso senza estensione e un nome di file sulla stessa riga («C:\a\b e poi note.md»), o fino a una barra.
 */
import { homedir } from 'node:os'
import { cercaMemorie } from '../memory-store.mjs'
import { oscuraFormeDiSegretoNellaProsa } from '../forme-di-segreto.mjs'
import { improntaPolitica } from './contratto-gestione.mjs'
import { TETTI, TETTI_LETTURE } from './tetti.mjs'

const no = (codice) => ({ ok: false, codice })
const oggetto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)

/** Le righe di un magazzino personale: `null` (magazzino rotto) resta `null`, mai un elenco vuoto. */
const elencoDi = (esito, nome) => (Array.isArray(esito?.[nome]) ? esito[nome] : null)

async function statoDelleAutomazioni(negozio, segnale) {
  const voci = await negozio.elenca()
  segnale?.throwIfAborted()
  return Promise.all(voci.filter((v) => v.versione === 2).map(async (v) => {
    const [ultimo] = await negozio.giri(v.id, { limite: 1 })
    return { ...v, ultimoEsito: ultimo?.esito ?? null, ultimaEsecuzione: ultimo?.finitaAlle ?? ultimo?.saltataAlle ?? ultimo?.partitaAlle ?? null }
  }))
}

/**
 * Capacità → `leggi(fonti, argomenti, sessionId, segnale)` (righe grezze, o `null` se la fonte non si legge), `argomenti` ammessi e
 * `campi` in uscita: nome → [campo della fonte, tipo]. Ciò che non è scritto qui non esce. Senza prototipo: un nome ereditato non vale.
 * Il segnale del tempo massimo arriva a ogni fonte come `{ segnale }`.
 */
export const TABELLA_LETTURE = Object.freeze(Object.assign(Object.create(null), {
  'tasks.list': { argomenti: {}, leggi: async (f, _a, _s, segnale) => elencoDi(await f.attivita({ segnale }), 'attivita'),
    campi: { id: ['id', 'testo'], titolo: ['titolo', 'testo'], descrizione: ['descrizione', 'testo'], priorita: ['priorita', 'testo'], stato: ['stato', 'testo'], aggiornataAlle: ['aggiornataAlle', 'ora'] } },
  'notes.list': { argomenti: {}, leggi: async (f, _a, _s, segnale) => elencoDi(await f.note({ segnale }), 'note'),
    campi: { id: ['id', 'testo'], titolo: ['titolo', 'testo'], contenuto: ['contenuto', 'testo'], aggiornataAlle: ['aggiornataAlle', 'ora'] } },
  'memory.search': { argomenti: { query: (v) => typeof v === 'string' && v.length <= 500, limit: (v) => Number.isInteger(v) && v >= 1 && v <= 50 },
    leggi: async (f, { query = '', limit = 20 }, _s, segnale) => {
      const tutte = elencoDi(await f.memorie({ segnale }), 'memorie')
      return tutte && cercaMemorie(tutte, { query, limit }).memorie
    },
    campi: { id: ['id', 'testo'], titolo: ['titolo', 'testo'], contenuto: ['contenuto', 'testo'], genere: ['genere', 'testo'], aggiornataAlle: ['aggiornataAlle', 'ora'] } },
  'library.list': { argomenti: {}, leggi: async (f, _a, sessionId, segnale) => elencoDi(await f.libreria(sessionId, { segnale }), 'voci'),
    campi: { id: ['id', 'testo'], nome: ['nome', 'testo'], tipo: ['fileType', 'testo'], origine: ['origine', 'testo'], aggiornatoIl: ['aggiornatoIl', 'ora'] } },
  /* Solo titoli e date, e solo le chat della persona: mai l'id, il modello, le sessioni figlie o i passi di un flusso. */
  'sessions.list': { argomenti: {}, leggi: async (f, _a, _s, segnale) => (await f.sessioni({ segnale })).filter((s) => !s.padreId && !s.passoWorkflow),
    campi: { titolo: ['nome', 'testo'], avviataAlle: ['avviataAlle', 'ora'], ultimaRispostaAlle: ['ultimaRispostaAlle', 'ora'] } },
  'projects.list': { argomenti: {}, leggi: async (f, _a, _s, segnale) => f.progetti({ segnale }), campi: { id: ['id', 'testo'], nome: ['nome', 'testo'] } },
  'automations.status': { argomenti: {}, leggi: async (f, _a, _s, segnale) => statoDelleAutomazioni(f.automazioni({ segnale }), segnale),
    campi: { id: ['id', 'testo'], nome: ['nome', 'testo'], attiva: ['attiva', 'si'], prossimaEsecuzione: ['prossimaEsecuzione', 'ora'], ultimoEsito: ['ultimoEsito', 'testo'], ultimaEsecuzione: ['ultimaEsecuzione', 'ora'] } },
}))

/* ---- i dati in uscita: un punto solo ---- */

const NON_NEI_NOMI = String.raw`\\/:*?"<>|`
/** Cartelle, anche con spazi: un pezzo non finisce con uno spazio, così due percorsi sulla stessa riga restano due. */
const CARTELLE = String.raw`(?:[^${NON_NEI_NOMI}\r\n]*[^\s${NON_NEI_NOMI}][\\/]+)*`
/** Un ultimo pezzo con spazi vale solo se finisce con un'estensione; un indirizzo di sito o di posta non lo è. */
const FILE_CON_SPAZI = String.raw`(?=\S)[^${NON_NEI_NOMI}@\r\n]{0,255}?\.(?!(?:com|org|net|it|eu|io|ai|dev|app)(?![\p{L}\p{N}]))(?=[\p{L}\p{N}]{0,7}\p{L})[\p{L}\p{N}]{2,8}(?![\p{L}\p{N}_]|[.-][\p{L}\p{N}])`
const ULTIMO = String.raw`(?:${FILE_CON_SPAZI}|[^\s${NON_NEI_NOMI}]*)`
const PERCORSI = [
  String.raw`file:[\\/]{2,}(?:[a-z]:[\\/]+)?${CARTELLE}${ULTIMO}[^\s"'\x60<>]*`,
  String.raw`(?<![a-z])[a-z]%3a(?:%5c|%2f|[\\/])[^\s"'<>|]*`, // C%3A%5C…
  String.raw`(?:(?<!\\)\\{2,}[?.]\\+)?(?:(?<![A-Za-z])[A-Za-z]:|(?<=[a-z])[A-Z]:(?=\\))[\\/]+${CARTELLE}${ULTIMO}`, // C:\cartella con spazi\file; `https://` resta
  // \\server\condivisa, \\?\UNC\server\condivisa, //server/condivisa; `https://` resta
  String.raw`(?:(?<!\\)\\{2,}|(?<![\p{L}\p{N}._~%/:\\-])\/{2,})(?:[?.][\\/]+)?[^\s${NON_NEI_NOMI}]+[\\/]+${CARTELLE}${ULTIMO}`,
  String.raw`(?<![\p{L}\p{N}._~%/\\-])~[\\/]+${CARTELLE}${ULTIMO}`, // ~/cartella
  // /home/nome/file, almeno due pezzi: `/goal` resta
  String.raw`(?:(?<![\p{L}\p{N}._~%/:-])\/+|(?<=:)\/(?!\/))(?:[^\s/"'\x60<>|]+\/)+(?:${FILE_CON_SPAZI}|[^\s"'\x60<>|]*)`,
].map((forma, i) => new RegExp(forma, i < 2 ? 'giu' : 'gu'))

/**
 * Le forme da togliere, con davanti la cartella personale VERA: intera, senza badare alle maiuscole, con barre semplici, doppie o `/`,
 * sotto `/mnt/c` o `/c`, dentro `file:///` e codificata con %. È l'unica di cui si sa dove finisce anche se ha spazi.
 */
export function formeDeiPercorsi(cartellaPersonale) {
  const casa = typeof cartellaPersonale === 'string' ? cartellaPersonale.toWellFormed() : ''
  const disco = /^([a-z]):[\\/]/iu.exec(casa)?.[1]
  const pezzi = casa.slice(disco ? 2 : 0).split(/[\\/]+/u).filter(Boolean)
  if (!pezzi.length || (!disco && !/^[\\/]/u.test(casa))) return PERCORSI
  const barra = '(?:[\\\\/]|%5c|%2f){1,4}'
  // `encodeURIComponent` lascia com'è `( ) . *`: anche la forma codificata va protetta.
  const letterale = (s) => s.replace(/[\\^$.*+?()[\]{}|]/u, (segno) => `\\${segno}`)
  // Una lettera che codificata resta uguale si legge in un modo solo: `(?:M|M)` raddoppia il tempo a ogni lettera del nome.
  const lettera = (c) => {
    if (c === ' ') return '(?: |%20|\\+)'
    if (encodeURIComponent(c) === c) return letterale(c)
    return `(?:${letterale(c)}|${letterale(encodeURIComponent(c))})`
  }
  const nome = pezzi.map((p) => [...p].map(lettera).join('')).join(barra)
  const inizio = disco ? `(?:file:${barra})?(?:${barra}[?.]${barra})?(?:${disco}(?::|%3a)|${barra}(?:mnt${barra})?${disco})${barra}`
    : `(?:file:${barra}|(?<![\\p{L}\\p{N}._~%-])${barra})`
  // «Mario Rossi» o «Mario (casa)» quando la mia è «Mario»: se il pezzo continua fino a una barra si toglie tutto il percorso. Si ferma
  // anche davanti a `:` e a una barra codificata, così due percorsi restano due e il tempo resta lineare.
  const seguito = `(?:(?!%(?:3a|5c|2f))[^${NON_NEI_NOMI}\\r\\n])*?[^\\s${NON_NEI_NOMI}](?=${barra})`
  return [new RegExp(`${inizio}${nome}(?:${seguito}|(?!\\.?[\\p{L}\\p{N}_-]))(?:${barra}${CARTELLE}${ULTIMO})?`, 'giu'), ...PERCORSI]
}
const PERCORSI_DI_QUESTO_PC = formeDeiPercorsi(homedir())

// Testo inerte: niente caratteri di controllo, marcatori che ribaltano la scrittura o spazi di larghezza zero, che spezzano un percorso o
// una chiave senza che si veda (a capo e tabulazione restano, e U+200D, che tiene insieme le faccine).
const NASCOSTI = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu

function testoPulito(valore, forme) {
  if (typeof valore !== 'string') return null
  let testo = oscuraFormeDiSegretoNellaProsa(valore.replace(NASCOSTI, () => ''))
  for (const forma of forme) testo = testo.replace(forma, () => '[path]')
  return testo
}
const TIPI = {
  testo: testoPulito,
  si: (v) => (typeof v === 'boolean' ? v : null),
  ora: (v) => {
    const ms = typeof v === 'string' || typeof v === 'number' ? new Date(v).getTime() : NaN
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null
  },
}

/** Solo i campi della tabella, solo del loro tipo, senza chiavi né percorsi assoluti. Vale per ogni lettura. */
export function pulisci(voce, righe, forme = PERCORSI_DI_QUESTO_PC) {
  return righe.map((riga) => Object.fromEntries(Object.entries(voce.campi).map(([nome, [sorgente, tipo]]) => [nome, TIPI[tipo](riga?.[sorgente], forme)])))
}

/* ---- chi può leggere che cosa ---- */

/** L'unico punto che decide il permesso: la politica di ADESSO della chat d'origine. Senza quella chat, nessuna lettura. */
export function permessoDiLettura(manifesto, politica) {
  if (!politica) return no('CHAT_ORIGINE_ASSENTE')
  const permesso = improntaPolitica(manifesto, politica)
  return permesso ? { ok: true, permesso } : no('POLITICA_CREAZIONI')
}

/**
 * Gli argomenti del manifesto coi valori digitati al loro posto. Un valore digitato vale solo per uno `$stato` nominato da questa lettura,
 * non segreto e dello stesso tipo del valore di partenza. `null` = non valgono. Percorsi annidati e chiamate: fuori da questo lotto.
 */
function risolviArgomenti({ dichiarati, digitati = {}, stato, segreti, ammessi }) {
  if (!oggetto(digitati) || !oggetto(dichiarati ?? {})) return null
  const usati = new Set()
  const argomenti = {}
  for (const [nome, dichiarato] of Object.entries(dichiarati ?? {})) {
    if (!Object.hasOwn(ammessi, nome)) return null
    let valore = dichiarato
    if (oggetto(dichiarato)) {
      const dato = Object.keys(dichiarato).length === 1 && typeof dichiarato['@path'] === 'string' && /^\/stato\/([^/]+)$/u.exec(dichiarato['@path'])?.[1]
      if (!dato || !oggetto(stato) || !Object.hasOwn(stato, dato) || segreti.includes(dato) || segreti.includes(`$${dato}`)) return null
      usati.add(dato)
      valore = Object.hasOwn(digitati, dato) ? digitati[dato] : stato[dato]
      if (typeof valore !== typeof stato[dato]) return null
    }
    if (!ammessi[nome](valore)) return null
    argomenti[nome] = valore
  }
  return Object.keys(digitati).every((d) => usati.has(d)) ? argomenti : null
}

/**
 * Una richiesta della pagina contro la versione attiva: forma, permesso, stato, impronta, dichiarazione, argomenti. Sincrona e senza
 * effetti, così la stessa domanda si rifà uguale dopo la lettura.
 * @param {{ corrente: any, accesa: boolean, corpo: any, politicaCreazione?: (richiesta: any) => any, tabella?: any }} ingresso
 */
export function esaminaRichiesta({ corrente, accesa, corpo, politicaCreazione, tabella = TABELLA_LETTURE }) {
  const nonDichiarata = no('LETTURA_NON_DICHIARATA')
  if (!oggetto(corpo) || Object.keys(corpo).some((k) => !['impronta', 'id', 'digitati'].includes(k))
    || typeof corpo.impronta !== 'string' || typeof corpo.id !== 'string') return nonDichiarata
  const letta = corrente?.letta
  if (!letta?.ok || !corrente.ricevuta) return nonDichiarata
  if (letta.vecchia) return no('CREAZIONE_VECCHIA')
  const { manifesto } = letta
  // Prima la chat d'origine: senza di lei la creazione risulta anche spenta, e la persona non saprebbe perché.
  const permesso = permessoDiLettura(manifesto, politicaCreazione?.(manifesto.richiesta))
  if (!permesso.ok) return permesso
  if (!accesa) return no('CREAZIONE_SPENTA')
  if (corpo.impronta !== letta.impronta) return no('VERSIONE_CAMBIATA')
  const dichiarata = manifesto.capacita?.legge?.find((l) => l?.id === corpo.id)
  if (!dichiarata) return nonDichiarata
  const { capacita } = dichiarata
  const voce = tabella[capacita]
  if (!voce) return no('LETTURA_SENZA_ESECUTORE')
  const compilata = manifesto.letture?.find((l) => l?.id === corpo.id)
  if (compilata && compilata.capacita !== capacita) return nonDichiarata
  const argomenti = risolviArgomenti({ dichiarati: compilata?.argomenti, digitati: corpo.digitati, ammessi: voce.argomenti,
    stato: letta.documento?.createSurface?.dataModel?.stato, segreti: manifesto.provenienza?.statoSegreto ?? [] })
  if (!argomenti) return nonDichiarata
  return { ok: true, id: corpo.id, capacita, argomenti, impronta: letta.impronta, permesso: permesso.permesso, sessionId: manifesto.richiesta?.sessionId ?? null }
}

/* ---- il freno dei rifiuti ---- */

/**
 * Una riga per combinazione ogni `finestraRifiutiMs`: la prima si scrive subito, le altre si contano e il conto (`ripetuti`) va nella riga
 * dopo o, alla chiusura, in una riga `soloConto`. Oltre `combinazioniDiRifiuti` esce la più vecchia, col suo conto; se sono tutte recenti,
 * le nuove dividono una riga sola, `oltreIlTetto`. Una scrittura non riuscita rimette il conto al suo posto e lancia.
 * @param {{ scrivi: (evento: any) => any, oraMs?: () => number, tetti?: any }} ingresso
 */
export function creaFrenoDeiRifiuti({ scrivi, oraMs = Date.now, tetti = TETTI }) {
  const limiti = { ...TETTI, ...TETTI_LETTURE, ...tetti }
  const combinazioni = new Map()
  let oltre = null
  const nuova = (evento) => ({ evento, inizio: null, ripetuti: 0 }) // `inizio` nullo: il prossimo rifiuto si scrive
  const frenata = (voce, adesso) => voce.inizio !== null && adesso >= voce.inizio && adesso - voce.inizio < limiti.finestraRifiutiMs

  async function riga(voce, evento, soloConto) {
    const { ripetuti } = voce
    voce.ripetuti = 0
    try {
      await scrivi({ ...evento, ...(ripetuti && { ripetuti }), ...(soloConto && { soloConto }), ...(voce === oltre && { oltreIlTetto: true }) })
    } catch (errore) {
      voce.ripetuti += ripetuti + (soloConto ? 0 : 1)
      voce.inizio = null
      throw errore
    }
  }

  /** Lo stato cambia tutto prima della prima attesa: due rifiuti uguali insieme non fanno due righe. */
  async function registra(chiave, evento) {
    const adesso = oraMs()
    let voce = combinazioni.get(chiave)
    let uscente
    if (!voce && combinazioni.size >= limiti.combinazioniDiRifiuti) {
      const [chiaveVecchia, vecchia] = combinazioni.entries().next().value
      if (frenata(vecchia, adesso)) voce = oltre ??= nuova(evento)
      else {
        combinazioni.delete(chiaveVecchia)
        uscente = vecchia
      }
    }
    voce ??= nuova(evento)
    if (frenata(voce, adesso)) {
      voce.ripetuti += 1
      return
    }
    voce.inizio = adesso
    voce.evento = evento
    if (voce !== oltre) {
      combinazioni.delete(chiave) // in fondo alla fila: la prima è sempre la più vecchia
      combinazioni.set(chiave, voce)
    }
    if (uscente?.ripetuti) {
      try { await riga(uscente, uscente.evento, true) } catch {
        oltre ??= nuova(uscente.evento)
        oltre.ripetuti += uscente.ripetuti
      }
    }
    await riga(voce, evento, false)
  }

  /**
   * Scrive i conti rimasti finché c'è tempo, un tetto solo per tutti; non lancia, e rende quanti non ha scritto. Anche una riga già partita
   * si smette di aspettarla (il lucchetto del registro può durare venti secondi): conta fra i non scritti, e se arriva dopo tanto meglio.
   */
  async function chiudi({ attesaMassimaMs = limiti.msDiChiusuraDeiConti } = {}) {
    const finoA = performance.now() + Math.min(attesaMassimaMs, limiti.msDiChiusuraDeiConti)
    const daScrivere = () => [...combinazioni.values(), oltre].filter((voce) => voce?.ripetuti)
    const nonScritti = new Set()
    for (const voce of daScrivere()) {
      const resta = finoA - performance.now()
      if (resta <= 0) break
      let sveglia
      const scadenza = new Promise((risolvi) => { sveglia = setTimeout(risolvi, resta, 'scaduta') })
      const scritta = riga(voce, voce.evento, true).then(() => {}, () => {}) // non riuscita: il conto è tornato al suo posto
      const esito = await Promise.race([scritta, scadenza])
      clearTimeout(sveglia)
      if (esito === 'scaduta') { nonScritti.add(voce); break }
    }
    for (const voce of daScrivere()) nonScritti.add(voce)
    return nonScritti.size
  }
  return { registra, chiudi }
}

/* ---- la coda ---- */

function creaConto() {
  const perCreazione = new Map()
  let tutte = 0
  return {
    di: (id) => perCreazione.get(id) ?? 0,
    tutte: () => tutte,
    cambia(id, quanto) {
      tutte += quanto
      const restano = (perCreazione.get(id) ?? 0) + quanto
      if (restano) perCreazione.set(id, restano); else perCreazione.delete(id)
    },
  }
}

/**
 * Quattro letture insieme per creazione e sedici in tutto: le altre ASPETTANO, in ordine, e chi è al tetto della propria creazione non
 * ferma le altre. Letture identiche non ancora finite sono una sola; stato, impronta e permesso si ricontrollano per OGNI richiedente
 * dopo la lettura, fuori dal valore condiviso.
 *
 * Allo scadere di `msPerLettura` (l'attesa in coda non conta) chi aspetta riceve `LETTURA_NON_RIUSCITA`, la fonte riceve il segnale e ciò
 * che rende dopo si butta. Se la fonte non finisce, il lavoro è «abbandonato»: cede il posto, ma la stessa lettura si rifiuta finché dura.
 * Le abbandonate hanno due tetti: chi non ci sta tiene il posto, e intanto le letture nuove di quella creazione si rifiutano.
 */
export function creaEsecutoreLetture({ tetti = TETTI, tabella = TABELLA_LETTURE, orologio = { setTimeout, clearTimeout } } = {}) {
  const limiti = { ...TETTI, ...TETTI_LETTURE, ...tetti }
  const inAttesa = []
  const aperte = new Map() // chiave → lavoro, in attesa o in corso
  const scadute = new Map() // chiave → lavoro col tempo finito e la fonte ancora al lavoro
  const inCorso = creaConto()
  const abbandonate = creaConto()
  const troppeAbbandonate = (id) => abbandonate.tutte() >= limiti.lettureAbbandonateInTutto || abbandonate.di(id) >= limiti.lettureAbbandonatePerCreazione
  const postoLibero = (id) => inCorso.tutte() < limiti.lettureInsiemeInTutto && inCorso.di(id) < limiti.lettureInsiemePerCreazione

  async function esegui({ richiesta, fonti, scadenza: { signal } }) {
    try {
      const voce = tabella[richiesta.capacita]
      const righe = await voce.leggi(fonti, richiesta.argomenti, richiesta.sessionId, signal)
      if (signal.aborted || !Array.isArray(righe)) return no('LETTURA_NON_RIUSCITA')
      return { ok: true, id: richiesta.id, capacita: richiesta.capacita, impronta: richiesta.impronta, righe: pulisci(voce, righe), lettaAlle: new Date().toISOString() }
    } catch { return no('LETTURA_NON_RIUSCITA') } // mai il messaggio della fonte: può portare un percorso
  }

  function avvia() {
    for (;;) {
      const i = inAttesa.findIndex((l) => troppeAbbandonate(l.idCreazione) || postoLibero(l.idCreazione))
      if (i < 0) return
      const [lavoro] = inAttesa.splice(i, 1)
      if (troppeAbbandonate(lavoro.idCreazione)) {
        aperte.delete(lavoro.chiave)
        lavoro.fine.resolve(no('LETTURA_NON_RIUSCITA'))
        continue
      }
      inCorso.cambia(lavoro.idCreazione, 1)
      // Chi ha perso il permesso mentre aspettava non fa partire niente; il motivo glielo dice il suo ricontrollo.
      const serve = lavoro.richiedenti.some((ancoraValida) => ancoraValida())
      const esito = serve ? esegui(lavoro) : Promise.resolve(no('LETTURA_SCARTATA'))
      const timer = orologio.setTimeout(() => scade(lavoro), limiti.msPerLettura)
      timer?.unref?.()
      esito.then((valore) => {
        orologio.clearTimeout(timer)
        aperte.delete(lavoro.chiave)
        scadute.delete(lavoro.chiave)
        ;(lavoro.abbandonato ? abbandonate : inCorso).cambia(lavoro.idCreazione, -1)
        lavoro.fine.resolve(valore) // dopo la scadenza non fa niente: la risposta è già andata
        cediIPosti()
      })
    }
  }

  function scade(lavoro) {
    aperte.delete(lavoro.chiave)
    scadute.set(lavoro.chiave, lavoro)
    lavoro.fine.resolve(no('LETTURA_NON_RIUSCITA'))
    lavoro.scadenza.abort()
    cediIPosti()
  }

  function cediIPosti() {
    for (const lavoro of scadute.values()) {
      if (lavoro.abbandonato || troppeAbbandonate(lavoro.idCreazione)) continue
      lavoro.abbandonato = true
      abbandonate.cambia(lavoro.idCreazione, 1)
      inCorso.cambia(lavoro.idCreazione, -1)
    }
    avvia()
  }

  /** @param {{ idCreazione: string, esamina: () => any, fonti: any }} richiesta `esamina` rifà da capo i controlli di QUESTO richiedente. */
  async function leggi({ idCreazione, esamina, fonti }) {
    const prima = esamina()
    if (!prima.ok) return prima
    const esaminaOra = () => {
      try {
        const ora = esamina()
        return ora.ok && (ora.impronta !== prima.impronta || ora.permesso !== prima.permesso) ? no('LETTURA_SCARTATA') : ora
      } catch { return no('LETTURA_SCARTATA') }
    }
    const chiave = JSON.stringify([idCreazione, prima.impronta, prima.id, Object.entries(prima.argomenti).sort()])
    let lavoro = aperte.get(chiave)
    if (!lavoro) {
      if (scadute.has(chiave) || troppeAbbandonate(idCreazione)) return no('LETTURA_NON_RIUSCITA')
      if (!postoLibero(idCreazione) && (inAttesa.length >= limiti.lettureInAttesaInTutto
        || inAttesa.filter((l) => l.idCreazione === idCreazione).length >= limiti.lettureInAttesaPerCreazione)) return no('TROPPE_LETTURE')
      lavoro = { chiave, idCreazione, richiesta: prima, fonti, richiedenti: [], fine: Promise.withResolvers(), scadenza: new AbortController(), abbandonato: false }
      aperte.set(chiave, lavoro)
      inAttesa.push(lavoro)
    }
    lavoro.richiedenti.push(() => esaminaOra().ok)
    avvia()
    const valore = await lavoro.fine.promise
    const dopo = esaminaOra()
    return dopo.ok ? valore : dopo
  }
  return { leggi }
}
