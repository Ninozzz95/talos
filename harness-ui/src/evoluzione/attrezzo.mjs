/**
 * EV-1 lotto F (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto F»): l'ospite dell'attrezzo `creations` e l'osservatore del
 * disegno in arrivo. Lo passa SOLO il servizio di Evolution accesa (avvio-desktop → porta-evoluzione → registro delle sessioni):
 * la CLI e il telefono non lo vedono mai.
 * - Nessuna `activate`: `submit` congela una versione controllata e apre la carta «Attiva» su questo PC, senza aspettarla.
 * - `propose` vuole la richiesta di un messaggio della PERSONA (F3: la riempie il server dal giro, sempre questa chat): un messaggio nato da una creazione ⇒ FONTE_NON_VALIDA (Hermes separa
 *   chi scrive in `tools/skill_provenance.py:1-4`); un'autorità nuova ⇒ AUTORITA_NON_DISPONIBILE (come `should_allow_install`,
 *   `tools/skill_manager_tool.py:76`, che blocca prima di scrivere).
 */
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { AZIONI, contrattiCreazioni } from '../kernel/contratto-creazioni.mjs'
import { passaggio } from './stati.mjs'
import { impronta, improntaDiTesto } from './impronte.mjs'
import { creaRegistroDeiLuoghi } from './luoghi.mjs'
import { ID_CATALOGO_CAPACITA, controllaCapacitaDichiarate, origineHttps } from './capacita.mjs'
import { ID_CATALOGO_BASE } from './catalogo-base.mjs'
import { SCHEMA_DEL_MANIFESTO } from './schema.mjs'
import { ACTIVITY_TYPE_COSTRUZIONE, eventoDellaCreazione } from './consegna.mjs'
import { VERSIONE_DEL_COMPILATORE, compila } from './compilatore.mjs'
import { crea as creaLettore } from './lettore.mjs'
import { validaCreazione } from './validatore.mjs'
import { TETTI } from './tetti.mjs'

export const NOME = 'creations'
export { AZIONI }
export const FONTE_NON_VALIDA = 'FONTE_NON_VALIDA'
export const AUTORITA_NON_DISPONIBILE = 'AUTORITA_NON_DISPONIBILE'
/** Il ritmo massimo del disegno in arrivo: un ActivityDelta ogni 33 ms (≈30 al secondo), effimero. */
export const RITMO_COSTRUZIONE_MS = 33

const ID = /^crz_[0-9A-Za-z]{6,40}$/u
const ALFABETO = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const nuovoId = () => `crz_${[...randomBytes(12)].map((b) => ALFABETO[b % ALFABETO.length]).join('')}`
const STARTER = 'root = Pagina("My page", [Testo("Hello")])'
// La variante estesa accetta anche la proposta minima e mantiene i campi
// avanzati facoltativi per gli ospiti locali. Una sola validazione per azione.
const schemi = new Map(contrattiCreazioni().map(s => [s.properties.action.enum[0], z.fromJSONSchema(s)]))
const hostValido = z.hostname()
const restanti = b => b && !b.arresto ? TETTI.riparazioni - b.riparazioni : 0
function risultato(ok, testo, { id = null, b, next = 'stop', errors = [], warnings = [], ...extra } = {}) {
  // Il nucleo può tagliare il testo a 8.000 caratteri. Conta anche gli
  // escape JSON e indica quanti messaggi restano fuori. Non esporre la cache.
  const r = { ok, id, state: b?.stato ?? null, next, errors: [], warnings: [],
    repairsRemaining: restanti(b), testo: testo.slice(0, 4000), ...extra }
  while (r.testo && JSON.stringify(r).length > 5000) r.testo = r.testo.slice(0, r.testo.length / 2)
  let spazio = 7600 - JSON.stringify(r).length
  for (const [k, voci] of [['errors', errors], ['warnings', warnings]]) {
    for (const voce of voci.slice(0, 20)) {
      const v = Object.fromEntries(Object.entries(voce).map(([k, x]) => [k, typeof x === 'string' ? x.slice(0, 240) : x]))
      spazio -= JSON.stringify(v).length + 1
      if (spazio < 0) break
      r[k].push(v)
    }
    if (r[k].length < voci.length) r[k + 'Omitted'] = voci.length - r[k].length
  }
  return r
}
const no = (testo, path = '/', code = 'REFUSED') => risultato(false, `REFUSED. ${testo}`, { errors: [{ code, path, message: testo }] })

function bozza(sessionId, contratto) {
  const passo = passaggio(null, 'propose', 'modello')
  if (!passo.ok) throw new Error(passo.codice)
  return { sessionId, contratto, sorgente: null, stato: passo.stato, riparazioni: 0, fallimenti: new Set() }
}

function fallimento(b, errors) {
  const firma = improntaDiTesto(JSON.stringify(errors.map(({ code, path, message, riga }) => [code, path, message, riga])))
  if (b.fallimenti.has(firma) || b.riparazioni >= TETTI.riparazioni) b.arresto = errors
  b.fallimenti.add(firma)
}

function applicaEdits(sorgente, edits) {
  let nuovo = sorgente
  for (const [i, m] of edits.entries()) {
    const pos = nuovo.indexOf(m.old)
    if (pos < 0 || nuovo.indexOf(m.old, pos + 1) !== -1) return {
      code: 'editNonUnivoco', path: `/edits/${i}/old`, message: 'Match the current source exactly once. Nothing was changed.',
    }
    if (nuovo.length - m.old.length + m.new.length > TETTI.caratteriDiRisorsa) return {
      code: 'troppoGrande', path: `/edits/${i}/new`, message: 'The edit exceeds the source size limit.',
    }
    nuovo = nuovo.slice(0, pos) + m.new + nuovo.slice(pos + m.old.length)
  }
  return nuovo
}

function proponiCreazione(qui) {
  if (qui.contesto.propostaSpontanea && !qui.servizio.preferenze.proposteConsentite(qui.contesto)) return qui.vietata()
  let messageId, origine
  try {
    messageId = qui.contesto.messaggioDelGiro?.()
    origine = qui.contesto.origineDelMessaggio?.(messageId)
  } catch { return no(`${FONTE_NON_VALIDA}: cannot verify this turn.`) }
  if (!qui.sessionId || typeof messageId !== 'string' || !messageId) return no(`${FONTE_NON_VALIDA}: the person's message of this turn is unknown.`)
  if (origine) return no(`${FONTE_NON_VALIDA}: that message was sent by a creation, not by the person. Nothing was proposed.`)
  const { intento, gradino = 'L0', posti = [{ tipo: 'pagina' }], criteri = [] } = qui.argomenti
  const capacita = { legge: [], fa: [], rete: [], ...qui.argomenti.capacita }
  const errori = controllaCapacitaDichiarate(capacita)
  if (errori.length) {
    const e = errori[0]
    return no(`${AUTORITA_NON_DISPONIBILE}: ${e.codice} ${e.messaggio}`, e.percorso, e.codice)
  }
  if (capacita.rete.some(x => !origineHttps(x) || !hostValido.safeParse(new URL(x).hostname).success)) return no('Invalid HTTPS origin.', '/capacita/rete')
  const registro = creaRegistroDeiLuoghi()
  const i = posti.findIndex(p => !registro.controllaPosto(p).ok)
  if (i !== -1) return no('Unknown placement.', `/posti/${i}`)
  const id = qui.selezione?.id ?? qui.idNuovo()
  if (qui.selezione && (qui.inAttesa.has(qui.sessionId) || qui.contesto.approvazionePendente?.())) return qui.vietata()
  if (!qui.selezione && (qui.bozze.has(id) || qui.servizio.scheda(id))) return no('Creation id already in use. Try again.')
  const contratto = { richiesta: { sessionId: qui.sessionId, messageId }, intento, gradino, posti, capacita, criteri }
  try { impronta(contratto) } catch { return no('The proposal contains invalid Unicode or a non-JSON value.') }
  const b = bozza(qui.sessionId, contratto)
  if (qui.selezione) b.selezione = qui.selezione.revisione
  qui.bozze.set(id, b)
  return risultato(true, `Proposed ${id}. Adapt the starter to the request.`, { id, b, next: 'write', starter: STARTER })
}

async function spegniCreazione(qui) {
  const scheda = qui.servizio.scheda(qui.id)
  if (!scheda) return no(`unknown creation ${JSON.stringify(qui.id ?? null)}.`)
  if (!(await qui.miaVersione(qui.id, scheda.attiva ?? 1, qui.sessionId))) return qui.estranea()
  if (scheda.stato !== 'ACCESA') return risultato(true, `${qui.id} is already off.`, { id: qui.id, state: scheda.stato })
  if (typeof qui.contesto.chiediApprovazione !== 'function') return no('Disabling a creation needs a card on this PC.')
  const versione = scheda.attiva
  const { impronta } = await qui.servizio.documento(qui.id, versione)
  if (!impronta) return no('Cannot verify the active version.')
  let risposta
  qui.inAttesa.add(qui.sessionId)
  try {
    risposta = await qui.contesto.chiediApprovazione({ tipo: 'creazione.spegni', nome: qui.id, idCreazione: qui.id, versione, impronta, soloSuQuestoPC: true })
  } catch {
    await qui.segnalaFallimento(versione)
    return no('Disabling the creation failed. Ask again.')
  } finally { qui.inAttesa.delete(qui.sessionId) }
  if (!(risposta === true || risposta?.approvato === true)) return no('The person did not approve disabling the creation.')
  if (!qui.puoMutare() || qui.servizio.scheda(qui.id)?.attiva !== versione || (await qui.servizio.documento(qui.id, versione)).impronta !== impronta) return qui.vietata()
  const { stato } = await qui.servizio.spegni(qui.id, qui.contesto.politicaOra)
  qui.contesto.onEvento?.(eventoDellaCreazione('spenta', { idCreazione: qui.id, versione }))
  return risultato(true, `${qui.id} is now ${stato === 'SPENTA' ? 'off' : stato}.`, { id: qui.id, state: stato })
}

async function chiediRitorno(qui) {
  const scheda = qui.servizio.scheda(qui.id)
  const versione = Number(qui.argomenti.versione)
  if (!scheda || !scheda.versioni.some((v) => v.versione === versione)) return no(`unknown version ${JSON.stringify(qui.argomenti.versione ?? null)} of ${JSON.stringify(qui.id ?? null)}.`)
  if (!(await qui.miaVersione(qui.id, versione, qui.sessionId))) return qui.estranea()
  if (typeof qui.contesto.chiediApprovazione !== 'function') return no('the «Activate» card cannot be shown in this session.')
  // La richiesta della barra è legata anche alla versione che si lascia. Un clic
  // tardivo, un cambio di versione o una disattivazione invalidano il consenso.
  const valida = () => {
    if (!qui.puoMutare()) return false
    if (qui.contesto.improntaRipristino === undefined) return true
    const ora = qui.servizio.scheda(qui.id)
    return ora?.ripristino?.versione === versione && ora.ripristino.sessionId === qui.sessionId &&
      ora.versioni.find((v) => v.versione === ora.attiva)?.impronta === qui.contesto.improntaRipristino
  }
  if (!valida() || scheda.quarantena.includes(versione)) return qui.vietata()
  qui.chiedi(versione, qui.id, valida)
  return risultato(true, `The person was asked, on this PC, to go back to version ${versione} of ${qui.id}. Nothing changes until they say yes.`, { id: qui.id, state: scheda.stato, approvalPending: true })
}

function scriviBozza(qui) {
  if (qui.azione === 'patch' && qui.b.sorgente === null) return no('Write a source before patching.', '/edits')
  const nuovo = qui.azione === 'patch' ? applicaEdits(qui.b.sorgente, qui.argomenti.edits) : qui.argomenti.source
  const ripara = qui.b.stato === 'ROTTA'
  if (typeof nuovo !== 'string') {
    if (ripara) {
      qui.b.riparazioni++
      fallimento(qui.b, [nuovo])
    } else {
      // Un mancato riscontro non invalida il programma già controllato.
      const firma = improntaDiTesto(JSON.stringify(qui.argomenti.edits))
      if (qui.b.ultimaPatchFallita === firma) return risultato(false, 'Stop. The same edit failed twice. Source unchanged.',
        { id: qui.id, b: qui.b, errors: [nuovo], repairsRemaining: 0, repeatedEdit: true })
      qui.b.ultimaPatchFallita = firma
    }
    return qui.errore([nuovo])
  }
  if (!nuovo.isWellFormed() || nuovo.length > TETTI.caratteriDiRisorsa) return no('Invalid or oversized source.', '/source')
  if (qui.b.stato === 'CONTROLLATA') {
    if (qui.inAttesa.has(qui.sessionId) || nuovo === qui.b.sorgente) return no('The checked version is frozen. Wait for approval before editing.')
    // Un cambiamento successivo apre una versione nuova. Non si riapre quella congelata.
    qui.b = { ...bozza(qui.sessionId, qui.b.contratto), congelata: true }
    qui.bozze.set(qui.id, qui.b)
  }
  // Riscrivere tutta una versione ROTTA equivale a una patch sull'intero sorgente.
  const passo = passaggio(qui.b.stato, ripara ? 'patch' : qui.azione, 'modello', { riparazioni: qui.b.riparazioni })
  if (!passo.ok) return no(passo.codice)
  if (ripara) qui.b.riparazioni++
  qui.b.stato = passo.stato
  qui.b.ultimaPatchFallita = null
  qui.b.sorgente = nuovo
  const esito = qui.controlla(qui.id, qui.b)
  if (!esito.ok) {
    const rosso = passaggio(qui.b.stato, 'cancelloRosso', 'nucleo')
    if (!rosso.ok) return no(rosso.codice)
    qui.b.stato = rosso.stato
    fallimento(qui.b, esito.errori)
    return qui.errore(esito.errori, esito.avvisi)
  }
  return risultato(true, 'Source saved and validated.', { id: qui.id, b: qui.b, next: 'check', warnings: esito.avvisi })
}

/**
 * @param {{ servizio: ReturnType<typeof import('./servizio.mjs').creaServizioCreazioni>, accesoOra?: () => boolean, idNuovo?: () => string, valida?: typeof validaCreazione }} p
 * @returns {(argomenti: any, contesto: { toolCallId?: string, sessionId?: string, livelloAccesso?: string, livelloOra?: () => string, approvazionePendente?: () => boolean, origineDelMessaggio?: (id: string) => any,
 *   messaggioDelGiro?: () => string | null, improntaRipristino?: string,
 *   chiediApprovazione?: (carta: any) => Promise<any>, onEvento?: (e: any) => void }) => Promise<{ ok: boolean, testo: string }>}
 */
export function creaAttrezzoCreazioni({ servizio, idNuovo = nuovoId, accesoOra = () => true, valida = validaCreazione }) {
  const livelli = new Set(['su-richiesta', 'scrittura-area', 'scrittura-progetto', 'accesso-pieno'])
  /** Le bozze di questo processo: id → { contratto, sorgente, sessionId }. Una versione esiste solo dopo `submit`. */
  const bozze = new Map()
  const inAttesa = new Set()

  const miaVersione = async (id, versione, sessionId) => Boolean(sessionId) &&
    (await servizio.documento(id, versione)).manifesto?.richiesta?.sessionId === sessionId
  const controlla = (id, b) => {
    const versione = Math.max(0, ...(servizio.scheda(id)?.versioni ?? []).map(v => v.versione)) + 1
    // Il contratto è la copia validata di questa bozza, mai modificata.
    const firma = impronta({ id, versione, contratto: b.contratto, sorgente: improntaDiTesto(b.sorgente) })
    if (firma !== b.cache?.firma) {
      const esito = valida({ sorgente: b.sorgente,
        manifesto: { gradino: b.contratto.gradino, posti: b.contratto.posti, ritocchi: [], capacita: b.contratto.capacita },
        superficie: { idCreazione: id, id: 'principale', versione } })
      b.cache = { firma, esito }
    }
    return b.cache.esito
  }

  return async function onCreazioniFn(argomenti = {}, contesto = {}) {
    const qui = {
      get contesto() { return contesto }, set contesto(v) { contesto = v }, get servizio() { return servizio }, set servizio(v) { servizio = v },
      get vietata() { return vietata }, get sessionId() { return sessionId }, get argomenti() { return argomenti }, set argomenti(v) { argomenti = v },
      get selezione() { return selezione }, get idNuovo() { return idNuovo }, set idNuovo(v) { idNuovo = v }, get inAttesa() { return inAttesa },
      get bozze() { return bozze }, get id() { return id }, get miaVersione() { return miaVersione }, get estranea() { return estranea },
      get segnalaFallimento() { return segnalaFallimento }, get puoMutare() { return puoMutare }, get chiedi() { return chiedi },
      get azione() { return azione }, get b() { return b }, set b(v) { b = v }, get errore() { return errore }, get controlla() { return controlla } }
    const azione = typeof argomenti?.action === 'string' ? argomenti.action : ''
    if (!AZIONI.includes(azione)) return no(`creations has no action ${JSON.stringify(azione)}. Nothing was done.`)

    const valida = servizio.preferenze.operazione()
    const puoMutare = () => {
      try {
        return livelli.has(contesto.livelloAccesso) && (!contesto.livelloOra || livelli.has(contesto.livelloOra())) &&
          accesoOra() === true && valida()
      } catch { return false }
    }
    const vietata = () => no('POLITICA_CREAZIONI: this access level or the live Evolution switch forbids changes.')
    if (['list', 'check'].includes(azione)) {
      try { if (!servizio.preferenze.leggiPreferenze().accesa) return vietata() } catch { return vietata() }
    } else if (!puoMutare()) return vietata()
    const sessionId = typeof contesto.sessionId === 'string' && contesto.sessionId ? contesto.sessionId : null
    const id = argomenti.id
    const selezione = contesto.modificaCreazione
    if (selezione && !['list','check'].includes(azione)) {
      const c = servizio.gestione.fotografia(selezione.id)
      if (!c || c.riga.stato !== 'ACCESA' || c.riga.revisione !== selezione.revisione ||
          c.corrente?.impronta !== selezione.impronta || c.corrente.versione !== selezione.versione ||
          c.corrente.letta.manifesto.richiesta?.sessionId !== sessionId ||
          (azione !== 'propose' && id !== selezione.id) || ['disable','request_rollback'].includes(azione))
        return no('VERSIONE_CAMBIATA: review the selected creation before editing.')
    }
    let b = typeof id === 'string' && ID.test(id) ? bozze.get(id) : null
    const estranea = () => no(`${FONTE_NON_VALIDA}: this creation belongs to another chat.`, '/id', FONTE_NON_VALIDA)
    if (b && b.sessionId !== sessionId) return estranea()
    if (typeof id === 'string' && ID.test(id) && !['list', 'check'].includes(azione)) {
      const c = servizio.gestione.fotografia(id)
      if (c?.riga.archiviataIl || (b?.congelata && !c)) return no('Archived or deleted creation. Nothing was changed.')
      if (azione === 'request_rollback' && c?.versioneDi(argomenti.versione)?.stato === 'SCARTATA')
        return no('A discarded version cannot be activated.')
    }
    if (['submit', 'request_rollback', 'disable'].includes(azione) && (inAttesa.has(sessionId) || contesto.approvazionePendente?.())) {
      return no('APPROVAZIONE_PENDENTE: wait for the pending approval and try again.')
    }
    const letti = schemi.get(azione).safeParse(argomenti)
    if (!letti.success) {
      const e = letti.error.issues[0]
      const campo = e.path[0] ?? e.keys?.[0]
      const code = campo === 'richiesta' ? FONTE_NON_VALIDA :
        ['capacita', 'deltaDiAutorita'].includes(campo) ? AUTORITA_NON_DISPONIBILE : 'ARGOMENTI_NON_VALIDI'
      const path = '/' + (e.path.length ? e.path : e.keys ?? []).join('/')
      return no(`${code}: ${path} — ${e.message}`, path, code)
    }
    argomenti = letti.data
    if (azione === 'list') {
      const salvate = []
      for (const s of sessionId ? await servizio.elenco() : []) {
        const v = await servizio.documento(s.id, s.attiva ?? 1)
        if (v.codice === 'manifestoNonVincolato' && v.sessionId === sessionId)
          salvate.push(`${s.id} · unbound legacy version · recreate and request new approval`)
        else if (v.ok && v.manifesto.richiesta?.sessionId === sessionId)
          salvate.push(`${s.id} · ${s.stato} · versions ${s.versioni.length}${s.attiva ? ` · active v${s.attiva}` : ''}`)
      }
      const inBozza = [...bozze.entries()].filter(([, b]) => b.sessionId === sessionId).map(([id, b]) => `${id} · draft · ${b.contratto.intento}`)
      const righe = [...salvate, ...inBozza]
      return risultato(true, righe.length ? righe.join('\n') : 'No creations yet.')
    }

    if (azione === 'propose') return proponiCreazione(qui)

    const segnalaFallimento = async (versione) => {
      const dati = { idCreazione: id, versione, codice: 'APPROVAZIONE_FALLITA' }
      try { await servizio.registro.aggiungi({ tipo: 'creazione.approvazioneFallita', ...dati }) }
      catch { console.error('Evolution: cannot record approval failure', id, versione) }
      try { contesto.onEvento?.(eventoDellaCreazione('approvazioneFallita', dati)) }
      catch { console.error('Evolution: cannot notify approval failure', id, versione) }
    }
    const chiedi = (versione, nome, verifica = puoMutare) => {
      inAttesa.add(sessionId)
      /* 17/12: the model gets its answer now, the card runs in the background; the service tracks it, so shutdown and
         tests wait for its real end (`svuota`/`ferma`) instead of a timer. A bare stub service runs it untracked. */
      const sottofondo = typeof servizio.inSottofondo === 'function' ? servizio.inSottofondo : fn => fn()
      void sottofondo(() => servizio.submit({ idCreazione: id, versione, nome, puoMutare: verifica, politicaOra: contesto.politicaOra,
        ripristino: azione === 'request_rollback', chiediApprovazioneFn: contesto.chiediApprovazione,
        onEvento: contesto.onEvento })
        .catch(() => {
          console.error('Evolution: approval processing failed', id, versione)
          return segnalaFallimento(versione)
        }).finally(() => inAttesa.delete(sessionId)))
    }
    if (azione === 'disable') return await spegniCreazione(qui)
    if (azione === 'request_rollback') return await chiediRitorno(qui)

    if (['write','patch'].includes(azione) && (!b || b.congelata || selezione)) {
      const c = servizio.gestione.fotografia(id)
      if (c?.corrente) {
        const m = c.corrente.letta.manifesto
        let messageId
        try {
          messageId = contesto.messaggioDelGiro?.()
          if (!messageId || contesto.origineDelMessaggio?.(messageId)) return estranea()
        } catch { return estranea() }
        if (m?.richiesta?.sessionId !== sessionId || !sessionId) return estranea()
        if (inAttesa.has(sessionId) || contesto.approvazionePendente?.()) return vietata()
        if (!b || b.contratto.richiesta.messageId !== messageId || (selezione && b.selezione !== selezione.revisione)) {
          const { intento, gradino, posti, capacita, criteri } = m
          b = bozza(sessionId, { intento, gradino: gradino ?? 'L0', posti, capacita, criteri: criteri ?? [],
            richiesta: { sessionId, messageId } })
          b.sorgente = m.sorgente ?? null
          b.selezione = c.riga.revisione
          bozze.set(id, b)
        }
      }
    }
    if (!b) return no(`unknown draft ${id}: propose first.`, '/id')
    if (b.selezione && azione === 'submit') {
      const c = servizio.gestione.fotografia(id)
      if (c?.riga.revisione !== b.selezione || c.riga.stato !== 'ACCESA' ||
          b.contratto.richiesta.messageId !== contesto.messaggioDelGiro?.()) return vietata()
    }
    const errore = (errors, warnings = []) => risultato(false,
      b.arresto ? 'Stop. This draft cannot be repaired automatically. Explain the errors to the user.' : 'Patch the errors in the saved source.',
      { id, b, next: b.arresto ? 'stop' : 'patch', errors, warnings })
    if (b.arresto) return errore(b.arresto, b.cache?.esito.avvisi)
    if (azione === 'write' || azione === 'patch') return scriviBozza(qui)
    if (b.sorgente === null) return no('Write a source first.', '/source')
    if (b.stato === 'CONTROLLATA') return risultato(azione === 'check', 'Already submitted. Stop.', { id, b,
      errors: azione === 'check' ? [] : [{ code: 'alreadySubmitted', path: '/action', message: 'Already submitted.' }] })
    const esito = controlla(id, b)
    if (!esito.ok) return errore(esito.errori, esito.avvisi)
    if (azione === 'check') return risultato(true, 'Validation passed.', { id, b, next: 'submit', warnings: esito.avvisi })
    const passo = passaggio(b.stato, 'submit', 'nucleo', { cancelloVerde: esito.ok })
    if (!passo.ok) return no(passo.codice)
    if (typeof contesto.chiediApprovazione !== 'function') return no('the «Activate» card cannot be shown in this session.')
    if (!puoMutare()) return vietata()
    let v
    try { v = await servizio.magazzino.aggiungiVersione(id, {
      manifesto: manifestoV1(id, b, esito),
      documento: esito.compilato?.documento,
    }) } catch (e) {
      if (e.code === 'magazzinoPieno') return no('Storage is full. Increase the creation storage limit on this PC.', '/', e.code)
      if (e.code === 'manifestoNonValido' || e.code === 'creazioneVecchia' || e.code === 'superficieDiUnAltraCreazione' ||
        e.code === 'superficieNonValida' || e.code === 'creazioneTroppoGrande') return no(`The creation could not be saved: ${e.message}`, '/', e.code)
      throw e
    }
    const c = servizio.gestione.fotografia(id)
    await servizio.gestione.scrivi(c, 'controllata', v, {
      ...(selezione?.testo && { testoRichiesta: selezione.testo }),
      controlli: { esito: 'verde', esiti: esito.esiti ?? [], superati: esito.esiti?.filter(e => e.esito === 'ok').length ?? 0,
        avvisi: (esito.avvisi ?? []).map(a => String(a.code ?? a.codice ?? a.message ?? a)) },
    })
    b.congelata = true
    b.stato = passo.stato
    chiedi(v.versione, b.contratto.intento || id)
    return risultato(true, `Version ${v.versione} of ${id} is frozen and the «Activate» card is on this PC. It is not active: only the person can activate it there.`, { id, b, warnings: esito.avvisi, approvalPending: true })
  }
}

/** Lo spazio privato di una creazione fatta qui (lo stesso del nucleo A: 1 MiB). */
const STATO_PRIVATO_BYTE = 1024 ** 2

/**
 * Il manifesto v1 di una creazione fatta qui (giudice 16/12 09:15): il magazzino ci aggiunge versione, precedente e impronta.
 * @param {string} id
 * @param {any} b la bozza
 * @param {any} esito il cancello verde
 */
function manifestoV1(id, b, esito) {
  const { richiesta, intento, gradino, posti, capacita, criteri } = b.contratto
  const documento = esito.compilato?.documento
  const surfaceId = documento?.createSurface?.surfaceId
  return {
    schema: SCHEMA_DEL_MANIFESTO, id,
    protocollo: { tep: '1.0', a2ui: '1.0', catalogo: ID_CATALOGO_BASE, capacita: ID_CATALOGO_CAPACITA },
    gradino,
    origine: { tipo: 'fatta-qui', richiesta: richiesta ?? null, autore: { modello: null, costruttore: null }, importataDa: null },
    testi: {}, posti, ritocchi: [], componentiDellaPersona: [],
    superfici: typeof surfaceId === 'string'
      ? [{ id: 'principale', sorgente: improntaDiTesto(b.sorgente), documento: impronta(documento), compilatore: VERSIONE_DEL_COMPILATORE }]
      : [],
    capacita,
    tetti: { statoPrivatoByte: STATO_PRIVATO_BYTE, lettureInsieme: TETTI.lettureInsiemePerCreazione },
    prove: { fascicolo: null, esito: 'verde', controlli: esito.esiti?.length ?? 0 },
    firma: null,
    intento, criteri, sorgente: b.sorgente,
    letture: esito.compilato?.letture ?? [], azioni: esito.compilato?.azioni ?? [],
    provenienza: { statoSegreto: esito.analisi?.statoSegreto ?? [] },
  }
}

/**
 * Gli argomenti in arrivo di `creations` (ToolCallArgs) → il lettore lineare → un ActivityDelta effimero al più ogni 33 ms.
 * Legge solo il valore di `source`, decodificando la stringa JSON pezzo per pezzo; il costo è proporzionale al pezzo.
 */
export function creaOsservatoreCostruzione({ oraMs = Date.now, ritmoMs = RITMO_COSTRUZIONE_MS, operativeOra = () => true } = {}) {
  const chiamate = new Map()
  /** EV1-WOW (a): le chiamate `creations` aperte, dallo Start al RISULTATO (nessuno emette ToolCallEnd). */
  const aperteCreazioni = new Set()
  /** L'albero dei componenti dell'istantanea (compilata in modo parziale); se non compila resta il precedente. */
  const componentiDi = (s, programma, finita) => {
    // istantanea espone solo istruzioni già chiuse. fine deve sempre ricompilare.
    const chiave = `${programma?.istruzioni?.length ?? 0}:${finita}`
    if (chiave === s.istruzioniCompilate) return s.componenti
    s.istruzioniCompilate = chiave
    try {
      const superficie = compila(programma, { parziale: true, idCreazione: s.id ?? 'crz_anteprima' })?.documento?.createSurface
      if (Array.isArray(superficie?.components)) {
        const firma = JSON.stringify(superficie.components)
        if (s.firma !== firma) { s.componenti = superficie.components; s.firma = firma }
        const dati = JSON.stringify(superficie.dataModel)
        if (s.dati !== dati) { s.dataModel = superficie.dataModel; s.dati = dati }
      }
    } catch { /* l'anteprima non ferma mai il giro */ }
    return s.componenti
  }
  /** La prima uscita è un'istantanea che porta TUTTE le chiavi: ogni `replace` successivo ha il suo bersaglio (RFC 6902). */
  const delta = (toolCallId, s, programma, finita) => {
    const istruzioni = Array.isArray(programma?.istruzioni) ? programma.istruzioni.length : 0
    const prima = s.componenti, modelloPrima = s.dataModel
    const componenti = componentiDi(s, programma, finita)
    const messageId = `costruzione-${toolCallId}`
    if (!s.inviataIstantanea) {
      s.inviataIstantanea = true
      return { type: 'ActivitySnapshot', messageId, activityType: ACTIVITY_TYPE_COSTRUZIONE,
        content: { idCreazione: s.id ?? null, istruzioni, caratteri: s.caratteri, finita, componenti, dataModel: s.dataModel } }
    }
    return { type: 'ActivityDelta', messageId, activityType: ACTIVITY_TYPE_COSTRUZIONE,
      patch: [{ op: 'replace', path: '/istruzioni', value: istruzioni }, { op: 'replace', path: '/caratteri', value: s.caratteri }, { op: 'replace', path: '/finita', value: finita },
        { op: 'replace', path: '/idCreazione', value: s.id ?? null },
        ...(prima === componenti ? [] : [{ op: 'replace', path: '/componenti', value: componenti }]),
        ...(modelloPrima === s.dataModel ? [] : [{ op: 'replace', path: '/dataModel', value: s.dataModel }])] }
  }
  const statoDi = (id) => {
    let s = chiamate.get(id)
    if (!s) { s = { grezzo: '', cursore: -1, fuga: false, esa: null, chiusa: false, lettore: creaLettore(), ultimo: -Infinity, caratteri: 0, id: null, inviataIstantanea: false, componenti: [], dataModel: {}, firma: '[]', istruzioniCompilate: null }; chiamate.set(id, s) }
    return s
  }
  const decodifica = (s) => {
    let uscita = ''
    while (s.cursore < s.grezzo.length && !s.chiusa) {
      const ch = s.grezzo[s.cursore]
      if (s.esa !== null) {
        if (s.grezzo.length - s.cursore < 4) break
        uscita += String.fromCharCode(parseInt(s.grezzo.slice(s.cursore, s.cursore + 4), 16) || 0xfffd)
        s.cursore += 4
        s.esa = null
        continue
      }
      s.cursore += 1
      if (s.fuga) {
        s.fuga = false
        if (ch === 'u') { s.esa = ''; continue }
        uscita += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' })[ch] ?? ch
      }
      else if (ch === '\\') s.fuga = true
      else if (ch === '"') s.chiusa = true
      else uscita += ch
    }
    return uscita
  }
  const oss = Object.freeze({
    /** Un pezzo degli argomenti. Rende un ActivityDelta, o null se non è ancora il momento. */
    argomenti(toolCallId, pezzo) {
      if (!operativeOra()) { chiamate.clear(); aperteCreazioni.clear(); return null }
      if (typeof toolCallId !== 'string' || typeof pezzo !== 'string') return null
      const s = statoDi(toolCallId)
      if (s.chiusa && s.id !== null) return null
      if (s.grezzo.length + pezzo.length > TETTI.caratteriDiRisorsa) {
        aperteCreazioni.delete(toolCallId)
        return oss.fine(toolCallId)
      }
      s.grezzo += pezzo
      if (s.id === null) s.id = /"id"\s*:\s*"(crz_[0-9A-Za-z]{6,40})"/u.exec(s.grezzo)?.[1] ?? null
      if (s.cursore < 0) {
        const m = /"source"\s*:\s*"/u.exec(s.grezzo)
        if (!m) return null
        s.cursore = m.index + m[0].length
      }
      const nuovo = decodifica(s)
      if (nuovo) { s.caratteri += nuovo.length; s.chiuse = s.lettore.aggiungi(nuovo).chiuse }
      const adesso = oraMs()
      if (adesso - s.ultimo < ritmoMs) return null
      s.ultimo = adesso
      const programma = s.chiuse !== undefined && s.chiuse === s.ultimeChiuse ? s.programma : s.lettore.istantanea()
      s.programma = programma
      s.ultimeChiuse = s.chiuse
      return delta(toolCallId, s, programma, false)
    },
    /** La chiamata è completa: l'ultimo delta, sempre. */
    fine(toolCallId) {
      const s = chiamate.get(toolCallId)
      chiamate.delete(toolCallId)
      if (!s || s.cursore < 0 || !operativeOra()) return null
      return delta(toolCallId, s, s.lettore.fine(), true)
    },
    /** EV1-WOW (a): un evento del giro (ToolCallStart/Args/Result/End) → l'istantanea o il delta da trasmettere, o null. */
    evento(e) {
      if (!operativeOra()) { chiamate.clear(); aperteCreazioni.clear(); return null }
      const id = e?.toolCallId
      if (typeof id !== 'string') return null
      if (e.type === 'ToolCallStart') { if (e.toolCallName === NOME) aperteCreazioni.add(id); return null }
      if (!aperteCreazioni.has(id)) return null
      if (e.type === 'ToolCallArgs') return oss.argomenti(id, e.delta)
      if (e.type === 'ToolCallResult' || e.type === 'ToolCallEnd') { aperteCreazioni.delete(id); return oss.fine(id) }
      return null
    },
    /** Quante chiamate `creations` sono ancora aperte (per le prove: dopo il risultato, zero). */
    aperte() { return aperteCreazioni.size },
  })
  return oss
}
