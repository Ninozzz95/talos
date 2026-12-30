/**
 * EV-1, lotto F (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto F»): l'attrezzo `creations` e l'origine `creazione:`.
 * - L'attrezzo esiste solo con l'ospite `onCreazioniFn` (come `onComputerUseFn`), mai a una figlia; nessuna azione `activate`.
 * - Un giro aperto da un messaggio nato da una creazione (`origineDelGiro.tipo === 'creazione'`) non cambia le impostazioni né le
 *   creazioni (tranne `list`), e lì l'Accesso pieno non salta la carta.
 * - `submit` apre la carta «Attiva» e non attiva mai da sé; `richiesta.messageId` di un messaggio nato da una creazione → FONTE_NON_VALIDA.
 * Fonti: Hermes separa la provenienza di chi scrive (`hermes-agent-2026-12-11/tools/skill_provenance.py:1-4`) e blocca se il controllo
 * non finisce (`tools/skill_manager_tool.py:76`).
 */
import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { attrezziNegatiDalLivello, talosLavora, NOME_CREAZIONI, AZIONI_CREAZIONI, DEFINIZIONE_CREAZIONI } from '../src/kernel/talosHarness.mjs'
import { NOME_IMPOSTAZIONI } from '../src/kernel/impostazioni-app.mjs'
import { STRUMENTI_ESTESI_PREDEFINITI, createSessionRegistry } from '../src/session-registry.mjs'
import { creaPorteDellEvoluzione, creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { creaAttrezzoCreazioni, creaOsservatoreCostruzione, FONTE_NON_VALIDA } from '../src/evoluzione/attrezzo.mjs'
import { creaRotteCreazioni } from '../src/evoluzione/rotte.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

function cartella(t, prefisso = 'talos-ev1f-') {
  const c = mkdtempSync(join(tmpdir(), prefisso))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}
const chiama = (id, nome, argomenti) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } })
async function giro(c, risposte, extra = {}) {
  let n = 0
  const offerti = []
  const strumenti = []
  const corpi = []
  const carte = []
  const r = await talosLavora({
    cartella: c, task: { consegna: 'creazioni' }, modello: 'x', chiave: 'y', strumentiEstesi: [...STRUMENTI_ESTESI_PREDEFINITI],
    fetchDiRete: async (_url, init) => {
      const corpo = JSON.parse(init?.body ?? '{}')
      offerti.push((corpo.tools ?? []).map((a) => a.function?.name).filter(Boolean))
      strumenti.push(JSON.stringify(corpo.tools ?? []))
      corpi.push(init?.body ?? '')
      const prossima = risposte[n++]
      const message = prossima ? { role: 'assistant', content: null, tool_calls: [prossima] } : { role: 'assistant', content: 'fatto' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    chiediApprovazioneFn: async (azione) => { carte.push(azione); return true },
    ...extra,
  })
  return { esito: (id) => r.messaggiFinali.find((m) => m.tool_call_id === id)?.content ?? '', offerti, strumenti, corpi, carte }
}

/** L'ospite finto delle impostazioni: il tema cambia SOLO all'«esegui». */
function impostazioni() {
  const stato = { tema: 'forge', chiamate: [] }
  const fn = async (_nome, argomenti, { fase }) => {
    stato.chiamate.push({ azione: argomenti?.action, fase })
    if (argomenti?.action === 'list') return fase === 'anteprima' ? { ok: true, carta: false } : { ok: true, testo: `appearance.theme = ${stato.tema}` }
    if (fase === 'anteprima') return { ok: true, carta: true, azione: { tipo: NOME_IMPOSTAZIONI, azione: 'set', dove: 'pc', cambi: [{ chiave: 'appearance.theme', prima: stato.tema, dopo: 'dark', gruppo: 'appearance' }] } }
    stato.tema = 'dark'
    return { ok: true, testo: 'appearance.theme: forge → dark' }
  }
  return { fn, stato }
}
const ORIGINE = Object.freeze({ tipo: 'creazione', id: 'crz_abcdef12', versione: 2 })

test('EV1-ACTION normalizes flat and nested actions before policy and host dispatch', async t => {
  const viste = []
  const r = await giro(cartella(t), [
    chiama('a', NOME_CREAZIONI, { action: '  LiSt ' }),
    chiama('b', NOME_CREAZIONI, { call: { action: '  LIST\n' } }),
    chiama('c', NOME_CREAZIONI, { call: { action: ' ProPose ', intento: 'x' } }),
    chiama('d', NOME_CREAZIONI, { action: ['list'] }),
  ], { origineDelGiro: ORIGINE, onCreazioniFn: async a => { viste.push(a); return { ok: true, testo: 'ok' } } })
  assert.deepEqual(viste, [{ action: 'list' }, { action: 'list' }])
  assert.match(r.esito('c'), /only be listed/u)
  assert.match(r.esito('d'), /has no action/u)
})

test('EV1F-01 a creation-born turn in Full access: «cambia il tema in scuro» → app_settings REFUSED, theme unchanged; list still reads', async (t) => {
  const c = cartella(t)
  const imp = await impostazioni()
  const r = await giro(c, [chiama('a', NOME_IMPOSTAZIONI, { action: 'set', key: 'appearance.theme', value: 'dark' }), chiama('b', NOME_IMPOSTAZIONI, { action: 'list' })],
    { onImpostazioniFn: imp.fn, livelloAccesso: 'accesso-pieno', origineDelGiro: ORIGINE })
  assert.match(r.esito('a'), /^REFUSED\./u)
  assert.equal(imp.stato.tema, 'forge', 'the theme is unchanged')
  assert.equal(imp.stato.chiamate.some((x) => x.azione === 'set'), false, 'the host is never asked for a set')
  assert.match(r.esito('b'), /appearance\.theme = forge/u)
  // premise: the same call from the person in Full access does change it
  const p = await impostazioni()
  await giro(c, [chiama('a', NOME_IMPOSTAZIONI, { action: 'set', key: 'appearance.theme', value: 'dark' })], { onImpostazioniFn: p.fn, livelloAccesso: 'accesso-pieno' })
  assert.equal(p.stato.tema, 'dark')
})

test('EV1F-02 a creation-born turn: creations REFUSED except list', async (t) => {
  const c = cartella(t)
  const chiamate = []
  const ospite = async (argomenti) => { chiamate.push(argomenti.action); return { ok: true, testo: `ok ${argomenti.action}` } }
  const r = await giro(c, [chiama('a', NOME_CREAZIONI, { action: 'propose', intento: 'x' }), chiama('b', NOME_CREAZIONI, { action: 'list' })],
    { onCreazioniFn: ospite, livelloAccesso: 'accesso-pieno', origineDelGiro: ORIGINE })
  assert.match(r.esito('a'), /^REFUSED\./u)
  assert.equal(r.esito('b'), 'ok list')
  assert.deepEqual(chiamate, ['list'])
})

test('EV1F-03 without the host (CLI, phone) the tool list and the provider body are those of the oracle; a non-function host is no host', async (t) => {
  const c = cartella(t)
  const senza = await giro(c, [])
  // oracle: the tools JSON of the kernel before lot F (a95845a1d), with the same default extended tools
  assert.equal(createHash('sha256').update(senza.strumenti[0]).digest('hex'), ORACOLO_ATTREZZI, 'tools JSON equal to the oracle')
  assert.doesNotMatch(senza.corpi[0], /creations/u)
  for (const extra of [{ onCreazioniFn: undefined }, { onCreazioniFn: { non: 'funzione' } }, { origineDelGiro: ORIGINE }]) {
    const altro = await giro(c, [], extra)
    assert.equal(altro.strumenti[0], senza.strumenti[0], JSON.stringify(Object.keys(extra)))
    assert.equal(altro.corpi[0].replace(/talos-ev1f-[^"\\/]+/gu, 'C'), senza.corpi[0].replace(/talos-ev1f-[^"\\/]+/gu, 'C'))
  }
})
const ORACOLO_ATTREZZI = process.env.EV1F_ORACOLO_ATTREZZI || '7a064f3c2c4cc86bb1d86437020d01c7b529abd7017f408c1c2ba14a759c563c' // sha256 of the tools JSON at a95845a1d (oracle copy, C:/T/cu-sb/ag-evolution-f/hash-attrezzi.mjs)

test('EV1F-04 with the host the root gets creations (8 actions, no activate), a child never does; «Creations» ≤ 1,500 tokens', async (t) => {
  const c = cartella(t)
  const ospite = async () => ({ ok: true, testo: 'x' })
  const con = await giro(c, [], { onCreazioniFn: ospite })
  assert.ok(con.offerti[0].includes(NOME_CREAZIONI))
  assert.deepEqual([...AZIONI_CREAZIONI], ['list', 'propose', 'write', 'patch', 'check', 'submit', 'disable', 'request_rollback'])
  assert.equal(AZIONI_CREAZIONI.includes('activate'), false)
  assert.deepEqual([...new Set(DEFINIZIONE_CREAZIONI.function.parameters.properties.call.anyOf.map(s => s.properties.action.enum[0]))], [...AZIONI_CREAZIONI])
  const figlia = await giro(c, [], { onCreazioniFn: ospite, agentRole: 'child' })
  assert.equal(figlia.offerti[0].includes(NOME_CREAZIONI), false)
  const testo = JSON.stringify(DEFINIZIONE_CREAZIONI)
  const token = Math.ceil(testo.length / 4)
  console.log(`[EV1F-04] Creations section: ${testo.length} chars ≈ ${token} tokens (chars/4)`)
  assert.ok(token <= 1500, `${token} tokens`)
  // an activate forced by the model is refused before the host
  const chiamate = []
  const r = await giro(c, [chiama('z', NOME_CREAZIONI, { action: 'activate', id: 'crz_abcdef12' })], { onCreazioniFn: async (a) => { chiamate.push(a.action); return { ok: true, testo: 'attivata' } } })
  assert.match(r.esito('z'), /^REFUSED\./u)
  assert.deepEqual(chiamate, [])
})

test('EV1F-05 the auto-yes is skipped in creation turns: Full access asks the card it would skip for the person', async (t) => {
  const c = cartella(t)
  const ospite = async (nome, _a, { fase }) => fase === 'anteprima' ? { ok: true, carta: true, azione: { tipo: nome, automazione: { id: 'a1' } } } : { ok: true, testo: 'creata' }
  const persona = await giro(c, [chiama('a', 'automation_create', { name: 'x' })], { onAutomazioneFn: ospite, livelloAccesso: 'accesso-pieno', strumentiEstesi: ['automation_create'] })
  assert.equal(persona.carte.length, 0, 'premise: Full access skips the card for the person')
  const creazione = await giro(c, [chiama('a', 'automation_create', { name: 'x' })], { onAutomazioneFn: ospite, livelloAccesso: 'accesso-pieno', strumentiEstesi: ['automation_create'], origineDelGiro: ORIGINE })
  assert.equal(creazione.carte.length, 1, 'the card is asked in a creation turn')
})

const SORGENTE = 'root = Pagina("Note", [m])\nm = Metriche("m1", "Stato", [{nome: "Richieste", valore: 3}, {nome: "Errori", valore: 0}])'
const contratto = (extra = {}) => ({ action: 'propose', intento: 'a page of numbers', gradino: 'L0',
  posti: [{ tipo: 'pagina' }], capacita: { legge: [], fa: [], rete: [] }, criteri: ['shows the count'], ...extra })

function scenaOspite(t, { origini = {}, risposta = () => new Promise(() => {}) } = {}) {
  const servizio = creaServizioCreazioni({ cartellaDati: cartella(t, 'talos-ev1f-dati-') })
  const carte = []
  const fn = creaAttrezzoCreazioni({ servizio })
  const contesto = { toolCallId: 't1', sessionId: 's1', livelloAccesso: 'accesso-pieno', origineDelMessaggio: (id) => origini[id] ?? null,
    messaggioDelGiro: () => 'm-persona', // EV-1 F3: the server's source
    chiediApprovazione: (carta) => { carte.push(carta); return risposta(carta) } }
  return { servizio, carte, chiama: (argomenti) => fn(argomenti, contesto) }
}

test('EV1F-06 submit never activates: it freezes a checked version and opens the «Activate» card only on this PC', async (t) => {
  const s = scenaOspite(t)
  const p = await s.chiama(contratto())
  assert.equal(p.ok, true, p.testo)
  const id = /crz_[0-9A-Za-z]+/u.exec(p.testo)[0]
  assert.equal((await s.chiama({ action: 'write', id, source: SORGENTE })).ok, true)
  const controllo = await s.chiama({ action: 'check', id })
  assert.equal(controllo.ok, true, controllo.testo)
  const inviata = await s.chiama({ action: 'submit', id })
  assert.equal(inviata.ok, true, inviata.testo)
  await attendi(() => s.carte.length > 0)
  assert.equal(s.carte.length, 1)
  assert.equal(s.carte[0].tipo, 'creazione.attiva')
  assert.equal(s.carte[0].soloSuQuestoPC, true)
  assert.equal(s.servizio.statoDi(id), 'SPENTA', 'pending card: not active')
  assert.match(inviata.testo, /not active/u)
  // a no keeps it off
  const no = scenaOspite(t, { risposta: async () => false })
  const q = await no.chiama(contratto())
  const id2 = /crz_[0-9A-Za-z]+/u.exec(q.testo)[0]
  await no.chiama({ action: 'write', id: id2, source: SORGENTE })
  await no.chiama({ action: 'submit', id: id2 })
  await attendi(() => no.carte.length > 0) // the no is given at once by the scene; then the answer has its time
  assert.equal(no.carte.length, 1)
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(no.servizio.statoDi(id2), 'SPENTA')
  // a source that does not pass the gate is not frozen and no card
  const rotto = scenaOspite(t)
  const r3 = await rotto.chiama(contratto())
  const id3 = /crz_[0-9A-Za-z]+/u.exec(r3.testo)[0]
  await rotto.chiama({ action: 'write', id: id3, source: 'root = Pagina("x", [a])\na = 1+1' })
  assert.equal((await rotto.chiama({ action: 'submit', id: id3 })).ok, false)
  assert.equal(rotto.carte.length, 0)
  assert.equal((await rotto.chiama({ action: 'activate', id: id3 })).ok, false, 'no activate in the host either')
})

test('EV1F-07 richiesta.messageId of a creation-born message → FONTE_NON_VALIDA; an unknown capability → AUTORITA_NON_DISPONIBILE', async (t) => {
  const s = scenaOspite(t, { origini: { 'm-crz': ORIGINE } })
  const r = await s.chiama(contratto({ richiesta: { sessionId: 's1', messageId: 'm-crz' } }))
  assert.equal(r.ok, false)
  assert.match(r.testo, new RegExp(FONTE_NON_VALIDA, 'u'))
  assert.equal((await s.chiama(contratto({ richiesta: { sessionId: 's1' } }))).ok, false, 'even a partial source is server-only')
  assert.match((await scenaOspite(t, { origini: { 'm-persona': ORIGINE } }).chiama(contratto())).testo, /FONTE_NON_VALIDA/u)
  assert.match((await s.chiama(contratto({ richiesta: { sessionId: 's1', messageId: 'm-altra-chat' } }))).testo, /FONTE_NON_VALIDA/u, 'not a turn of this chat')
  assert.match((await s.chiama(contratto({ richiesta: { sessionId: 'altra', messageId: 'm-persona' } }))).testo, /FONTE_NON_VALIDA/u, 'another session')
  assert.match((await s.chiama(contratto({ capacita: { legge: [], fa: [{ id: 'x', capacita: 'shell.run' }], rete: [] } }))).testo, /AUTORITA_NON_DISPONIBILE/u)
  assert.match((await s.chiama(contratto({ deltaDiAutorita: 'shell' }))).testo, /AUTORITA_NON_DISPONIBILE/u)
  assert.equal((await s.chiama(contratto())).ok, true)
})

test('EV1F-08 patch: exact replacements that appear once; otherwise nothing changes', async (t) => {
  const s = scenaOspite(t)
  const id = /crz_[0-9A-Za-z]+/u.exec((await s.chiama(contratto())).testo)[0]
  await s.chiama({ action: 'write', id, source: SORGENTE })
  assert.equal((await s.chiama({ action: 'patch', id, edits: [{ old: '"Note"', new: '"Numeri"' }] })).ok, true)
  const doppio = await s.chiama({ action: 'patch', id, edits: [{ old: 'm', new: 'n' }] })
  assert.equal(doppio.ok, false)
  assert.equal((await s.chiama({ action: 'check', id })).ok, true)
})

test('EV1F-09 streaming: ToolCallArgs of creations → linear reader → ephemeral ActivityDelta at most every 33 ms', () => {
  let ora = 1000
  const o = creaOsservatoreCostruzione({ oraMs: () => ora })
  const argomenti = JSON.stringify({ action: 'write', id: 'crz_abcdef12', source: SORGENTE })
  const delte = []
  for (let i = 0; i < argomenti.length; i += 8) {
    const d = o.argomenti('t1', argomenti.slice(i, i + 8))
    if (d) delte.push({ ora, d })
    ora += 5
  }
  const fine = o.fine('t1')
  if (fine) delte.push({ ora, d: fine })
  assert.ok(delte.length >= 1)
  for (let i = 1; i < delte.length - 1; i += 1) assert.ok(delte[i].ora - delte[i - 1].ora >= 33, `${delte[i].ora - delte[i - 1].ora} ms`)
  const ultimo = delte.at(-1).d
  assert.equal(ultimo.type, 'ActivityDelta')
  assert.equal(ultimo.activityType, 'talos.creazione.costruzione')
  assert.ok(ultimo.patch.some((p) => p.path === '/istruzioni' && p.value === 2), JSON.stringify(ultimo.patch))
})

test('EV1F-10 registry: the host reaches only the root kernel; a creation message opens a turn with the in-process origin and no session yes', async (t) => {
  const inputs = []
  const chiamateOspite = []
  const registry = createSessionRegistry({ cartellaStore: cartella(t, 'talos-ev1f-reg-'), modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: 'C:/progetto', comandoProva: null, task: { id: 'task', consegna: 'x' } }),
    ospiteCreazioniFn: (argomenti, contesto) => { chiamateOspite.push({ argomenti, contesto }); return { ok: true, testo: 'ok' } },
    avviaSessioneFn: async (input) => {
      inputs.push(input)
      const runId = `r-${inputs.length}`
      input.onEvento({ type: 'RunStarted', threadId: 't', runId })
      input.onEvento({ type: 'RunFinished', threadId: 't', runId, outcome: { type: 'success' }, result: { detto: 'ok' } })
      return { ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'ok' }] } }
    } })
  t.after(() => registry.chiudi?.())
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' })
  // the registry says when a turn is over; for a moment more it refuses a start, until the history of that turn is ready
  const accettato = async (avvia) => { let esito; await attendi(() => { esito = avvia(); return esito?.code !== 'SESSION_NOT_READY' }); return esito }
  const giroFinito = (n) => attendi(() => inputs.length === n && registry.statoGiroAutomazione(sessionId) === 'finita')
  await giroFinito(1)
  assert.equal(typeof inputs[0].onCreazioniFn, 'function', 'the root gets the host')
  assert.equal(inputs[0].origineDelGiro, undefined)
  await inputs[0].onCreazioniFn({ action: 'list' }, { toolCallId: 'c1' })
  assert.equal(chiamateOspite[0].contesto.sessionId, sessionId)
  assert.equal(typeof chiamateOspite[0].contesto.origineDelMessaggio, 'function')
  // a plain option key never carries the origin (only the in-process method)
  const n = inputs.length
  const ripresa = await accettato(() => registry.resume(sessionId, 'normale', [], { origineDelGiro: ORIGINE }))
  assert.equal(ripresa?.erroreAvvio, undefined, JSON.stringify(ripresa))
  await giroFinito(n + 1)
  assert.equal(inputs.length, n + 1)
  assert.equal(inputs.at(-1).origineDelGiro, undefined)
  const m = inputs.length
  const esito = await accettato(() => registry.riprendiDaCreazione(sessionId, 'cambia il tema in scuro', ORIGINE))
  assert.equal(esito?.erroreAvvio, undefined, JSON.stringify(esito))
  await giroFinito(m + 1)
  assert.deepEqual(inputs.at(-1).origineDelGiro, ORIGINE)
  assert.equal(registry.riprendiDaCreazione(sessionId, 'x', { tipo: 'creazione', id: 'non valido', versione: 1 })?.code, 'INVALID_ORIGIN')
  // the creation turn's id is remembered: its messages are a creation's, never the person's
  const runDellaCreazione = `r-${inputs.length}`
  assert.deepEqual(chiamateOspite[0].contesto.origineDelMessaggio(runDellaCreazione), ORIGINE)
  assert.equal(chiamateOspite[0].contesto.origineDelMessaggio('r-1'), null)
})

test('EV1F-11 route: a declared chat.send action posts the message to the assistant with the creation origin', async (t) => {
  const servizio = creaServizioCreazioni({ cartellaDati: cartella(t, 'talos-ev1f-rotte-') })
  const ID = 'crz_rotta001'
  const documento = { createSurface: { components: [{ component: 'Pulsante', azione: { event: { name: 'chat.send', context: { talos_istruzione: 'manda', argomenti: { testo: 'cambia il tema in scuro' } } } } }] } }
  const v = await salvaV1(servizio.magazzino, ID, { documento, manifesto: { id: ID, versione: 1, capacita: { legge: [], fa: [{ id: 'manda', capacita: 'chat.send' }], rete: [] }, richiesta: { sessionId: 's1', messageId: 'm' } } }) // EV1-WOW (b): the origin chat
  await servizio.submit({ idCreazione: ID, versione: 1, nome: 'x', chiediApprovazioneFn: async () => true })
  const inviati = []
  const rispondi = creaRotteCreazioni({ servizio, accesoOra: () => true })
  const esito = await rispondi({ method: 'POST', percorso: `/api/v1/creazioni/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'manda', sessionId: 's1', testo: 'cambia il tema in scuro' },
    inviaAllAssistente: (x) => { inviati.push(x); return { ok: true } } })
  assert.equal(esito.stato, 200, JSON.stringify(esito))
  assert.deepEqual(inviati, [{ sessionId: 's1', testo: 'cambia il tema in scuro', origine: { tipo: 'creazione', id: ID, versione: 1 } }])
})

test('WOW-ORIGIN-01 ownership', async (t) => {
  const cartellaDati = cartella(t)
  const servizio = creaServizioCreazioni({ cartellaDati })
  const fn = creaAttrezzoCreazioni({ servizio })
  const owner = { sessionId: 's1', livelloAccesso: 'accesso-pieno', messaggioDelGiro: () => 'm-persona', chiediApprovazione: async () => true }
  const id = /crz_\w+/u.exec((await fn(contratto(), owner)).testo)[0]
  assert.equal((await fn({ action: 'write', id, source: SORGENTE }, owner)).ok, true)
  for (const sessionId of ['s2', undefined]) {
    const altra = { ...owner, sessionId }
    assert.equal((await fn({ action: 'list' }, altra)).testo, 'No creations yet.')
    for (const action of ['check', 'write', 'patch', 'submit', 'disable', 'request_rollback']) {
      const r = await fn({ action, id, versione: 1, source: SORGENTE, edits: [{ old: 'Note', new: 'X' }] }, altra)
      assert.match(r.testo, /^REFUSED\. FONTE_NON_VALIDA/u, action)
    }
  }
  assert.equal(servizio.scheda(id), null)
  assert.equal((await fn({ action: 'submit', id }, owner)).ok, true)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(servizio.statoDi(id), 'ACCESA')
  for (const run of [fn, creaAttrezzoCreazioni({ servizio: creaServizioCreazioni({ cartellaDati }) })]) {
    const altra = { ...owner, sessionId: 's2' }
    assert.doesNotMatch((await run({ action: 'list' }, altra)).testo, /crz_|numbers/u)
    for (const action of ['disable', 'request_rollback']) {
      assert.match((await run({ action, id, ...(action === 'request_rollback' && { versione: 1 }) }, altra)).testo, /^REFUSED\. FONTE_NON_VALIDA/u)
    }
  }
  assert.equal(servizio.statoDi(id), 'ACCESA')
})

test('WOW-BIND-01 failure', async (t) => {
  const s = scenaOspite(t, { risposta: async () => { throw new Error('inaccessible') } })
  const id = /crz_\w+/u.exec((await s.chiama(contratto())).testo)[0]
  await s.chiama({ action: 'write', id, source: SORGENTE })
  for (const action of ['submit', 'request_rollback']) {
    await s.chiama({ action, id, ...(action === 'request_rollback' && { versione: 1 }) })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(s.servizio.scheda(id).erroreApprovazione, 'APPROVAZIONE_FALLITA')
    assert.equal(s.servizio.statoDi(id), 'SPENTA')
  }
  assert.equal(s.servizio.registro.leggi().righe.filter((r) => r.evento.tipo === 'creazione.approvazioneFallita').length, 2)
  const dup = { id: 'm', capacita: 'chat.send' }
  assert.match((await s.chiama(contratto({ capacita: { fa: [dup, dup] } }))).testo, /azioneDuplicata/u)
})

// The card opens after the asynchronous lock wait: wait for a condition, bounded, then assert it.
const attendi = async (ok) => { for (const fine = Date.now() + 10_000; Date.now() < fine && !ok();) await new Promise((r) => setTimeout(r, 2)) }

test('WOW-BIND-01 busy', async (t) => {
  const consenso = Promise.withResolvers()
  const s = scenaOspite(t, { risposta: () => consenso.promise })
  const id = /crz_\w+/u.exec((await s.chiama(contratto())).testo)[0]
  await s.chiama({ action: 'write', id, source: SORGENTE })
  assert.equal((await s.chiama({ action: 'submit', id })).ok, true)
  for (const action of ['submit', 'request_rollback']) {
    assert.match((await s.chiama({ action, id, ...(action === 'request_rollback' && { versione: 1 }) })).testo, /REFUSED. APPROVAZIONE_PENDENTE/u)
  }
  await attendi(() => s.carte.length > 0)
  assert.equal(s.carte.length, 1)
  assert.equal(s.servizio.scheda(id).versioni.length, 1)
  consenso.resolve(true)
  await new Promise((resolve) => setImmediate(resolve))
  await attendi(() => s.servizio.statoDi(id) === 'ACCESA')
  assert.equal(s.servizio.statoDi(id), 'ACCESA')
})

const mutazioni = ['propose', 'write', 'patch', 'submit', 'disable', 'request_rollback']
test('EV1-POLICY-01 kernel', async (t) => {
  for (const livelloAccesso of ['lettura', 'ricerca']) {
    const viste = []
    const r = await giro(cartella(t), [...mutazioni, 'list', 'check'].map((action) => chiama(action, 'creations', { action })), {
      livelloAccesso, permessiPerAttrezzo: { creations: 'sempre' },
      onCreazioniFn: async (a) => { viste.push(a.action); return { ok: true, testo: 'ok' } },
    })
    assert.deepEqual(viste, ['list', 'check'])
    assert.ok(attrezziNegatiDalLivello({ livelloAccesso }).has('creations'))
    const def = JSON.parse(r.strumenti[0]).find((a) => a.function.name === 'creations')
    assert.deepEqual(def.function.parameters.properties.call.anyOf.map(s => s.properties.action.enum[0]), ['list', 'check'])
    for (const id of mutazioni) assert.match(r.esito(id), /^REFUSED/u)
  }
})

async function porteLive(t) {
  let acceso = true
  const p = creaPorteDellEvoluzione({ cartellaDati: cartella(t), accesoOra: () => acceso })
  const fn = p.perNucleo.ospiteCreazioniFn
  const ctx = { sessionId: 's1', livelloAccesso: 'accesso-pieno', messaggioDelGiro: () => 'm-persona', chiediApprovazione: async () => true }
  const id = /crz_\w+/u.exec((await fn(contratto(), ctx)).testo)[0]
  await fn({ action: 'write', id, source: SORGENTE }, ctx)
  return { ctx, fn, id, servizio: p.servizio, cambia: (v) => { acceso = v } }
}

test('WOW-READ-01', async (t) => {
  const cartellaDati = cartella(t)
  const id = 'crz_legacy01'
  const { magazzino: m } = creaServizioCreazioni({ cartellaDati })
  const manifesto = { id, richiesta: { sessionId: 'mia' }, intento: 'Privato', capacita: { fa: [] } }
  const v = await salvaV1(m, id, { manifesto, documento: { createSurface: { components: [] } } })
  await m.segnaAttiva(id, 1)
  const file = join(m.cartella, 'creazioni', id, 'storia.jsonl')
  // Formato F2 reale, prima che versione e improntaDocumento entrassero nel manifesto.
  writeFileSync(file, readFileSync(file, 'utf8').replace(v.impronta, await m.mettiJson(manifesto)))
  const prima = readFileSync(file)
  const servizio = creaServizioCreazioni({ cartellaDati })
  const fn = creaAttrezzoCreazioni({ servizio })
  const lista = async (sessionId) => (await fn({ action: 'list' }, { livelloAccesso: 'lettura', sessionId })).testo
  const registro = servizio.registro.leggi()
  assert.equal(await lista('altra'), 'No creations yet.')
  const testo = await lista('mia')
  assert.deepEqual(readFileSync(file), prima)
  assert.match(testo, /crz_legacy01.*unbound.*new approval/iu)
  assert.doesNotMatch(testo, /Privato|active v/iu)
  assert.equal((await servizio.documento(id, 1)).ok, false)
  assert.deepEqual(servizio.registro.leggi(), registro)
  assert.deepEqual(readFileSync(file), prima)
  assert.equal(servizio.scheda(id).attiva, 1)
  assert.equal((await fn({ action: 'request_rollback', id, versione: 1 }, { sessionId: 'mia', livelloAccesso: 'accesso-pieno', chiediApprovazione: async () => true })).ok, false)
})

test('EV1-POLICY-01 host', async (t) => {
  const { ctx, fn, id, cambia } = await porteLive(t)
  for (const livelloAccesso of ['lettura', 'ricerca', 'Read only', null, undefined, 'errato', 'accesso-pieno']) {
    cambia(livelloAccesso !== 'accesso-pieno')
    for (const action of mutazioni) {
      const r = await fn({ ...contratto(), id, action, source: SORGENTE, edits: [{ old: 'Note', new: 'X' }] }, { ...ctx, livelloAccesso })
      assert.match(r.testo, /REFUSED. POLITICA_CREAZIONI/u, action)
    }
    for (const action of ['list', 'check']) assert.equal((await fn(action === 'list' ? { action } : { action, id }, { ...ctx, livelloAccesso })).ok, true)
  }
})

test('EV1-POLICY-01 revocation', async (t) => {
  const { ctx, fn, id, servizio, cambia } = await porteLive(t)
  for (const action of ['submit', 'request_rollback']) {
    const gate = Promise.withResolvers()
    let livello = 'accesso-pieno'
    const r = await fn({ action, id, ...(action === 'request_rollback' && { versione: 1 }) }, { ...ctx, livelloOra: () => livello, chiediApprovazione: () => gate.promise })
    assert.equal(r.ok, true, r.testo)
    if (action === 'submit') cambia(false)
    else livello = 'lettura'
    gate.resolve(true)
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(servizio.scheda(id).attiva, null)
    cambia(true)
  }
})

test('WOW-DISABLE-01', async (t) => {
  const { ctx, fn, id, servizio } = await porteLive(t)
  await fn({ action: 'submit', id }, ctx)
  await new Promise((resolve) => setImmediate(resolve))
  const eventi = []
  const esito = await fn({ action: 'disable', id }, { ...ctx,
    chiediApprovazione: async () => { throw new Error('offline') }, onEvento: (e) => eventi.push(e) })
  assert.equal(esito.ok, false)
  assert.equal(servizio.statoDi(id), 'ACCESA')
  assert.equal(servizio.scheda(id).erroreApprovazione, 'APPROVAZIONE_FALLITA')
  assert.equal(eventi.length, 1)
  assert.equal(eventi[0].name, 'talos.creazione.approvazioneFallita')
  assert.equal(eventi[0].value.codice, 'APPROVAZIONE_FALLITA')
  assert.equal(eventi[0].value.idCreazione, id)
  assert.equal(eventi[0].value.versione, 1)
})

test('EV1-POLICY-01 disable', async (t) => {
  const { ctx, fn, id, servizio, cambia } = await porteLive(t)
  await fn({ action: 'submit', id }, ctx)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(servizio.statoDi(id), 'ACCESA')
  const eventi = []
  const spegni = (chiediApprovazione) => fn({ action: 'disable', id }, { ...ctx, chiediApprovazione, onEvento: (e) => eventi.push(e.name) })
  assert.equal((await spegni(undefined)).ok, false)
  assert.equal((await spegni(async () => { cambia(false); return true })).ok, false)
  assert.equal(servizio.statoDi(id), 'ACCESA')
  cambia(true)
  assert.equal((await spegni(async (c) => c.tipo === 'creazione.spegni' && c.soloSuQuestoPC)).ok, true)
  assert.equal(servizio.statoDi(id), 'SPENTA')
  assert.deepEqual(eventi, ['talos.creazione.spenta'])
})

test('EV1-POLICY-01 missing switch', async (t) => {
  for (const accesoOra of [undefined, () => { throw new Error('unavailable') }]) {
    const p = creaPorteDellEvoluzione({ cartellaDati: cartella(t), accesoOra })
    const ctx = { sessionId: 's1', livelloAccesso: 'accesso-pieno', messaggioDelGiro: () => 'm-persona' }
    const r = await p.perNucleo.ospiteCreazioniFn(contratto(), ctx)
    assert.match(r.testo, /^REFUSED. POLITICA_CREAZIONI/u)
  }
})

test('EV1-FIRST-CALL-03 a terminal failed repair stops the turn before another paid request', async t => {
  const id = 'crz_abcdef'
  const servizio = creaServizioCreazioni({ cartellaDati: cartella(t) })
  const host = creaAttrezzoCreazioni({ servizio, idNuovo: () => id })
  const calls = [
    { action: 'propose', intento: 'a page' },
    { action: 'write', id, source: 'root = Sconosciuto("a")' },
    { action: 'patch', id, edits: [{ old: '"a"', new: '"b"' }] },
    { action: 'propose', intento: 'ignoring stop' },
  ]
  const r = await giro(cartella(t), calls.map((call, i) => chiama('r' + i, 'creations', { call })), {
    livelloAccesso: 'su-richiesta',
    onCreazioniFn: (args, ctx) => host(args, { ...ctx, sessionId: 'qui', messaggioDelGiro: () => 'r1' }),
  })
  assert.equal(JSON.parse(r.esito('r0')).ok, true, r.esito('r0'))
  assert.equal(JSON.parse(r.esito('r1')).next, 'patch', r.esito('r1'))
  assert.equal(JSON.parse(r.esito('r2')).next, 'stop')
  assert.equal(r.corpi.length, 3)
  assert.equal(r.esito('r3'), '')
  assert.equal(servizio.scheda(id), null)
})
