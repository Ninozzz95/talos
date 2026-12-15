/*
 * 0.2.8 (judge v3797, LISTA 0.2.8 line 33) — three holes left by Coord 2 (`cura-028-valori-noti-figlia.test.mjs`):
 *   1. BELOW 64K the orchestrator cuts a child summary to the parent's free space (`riassuntoTagliato`, G1 A2a): that cut reached the
 *      model with the person's known key values in clear text, because only the 64K path redacted them. Now the same redaction
 *      (`oscuraPerIlFile`) runs on that cut too, with values read again at delivery.
 *   2. The registry's collection had the web search key but not the PROVIDER key (`chiaveFn`/`chiave`), which the kernel collects
 *      for every turn (`chiavi: [chiave, ricercaWeb?.apiKey]`).
 *   3. «If the collection fails, keep the last values read» had no test (mutant R8: reset to [] on failure).
 *   Hermes scrubs known secret values by exact substring, because shape passes cannot see an arbitrary vault value
 *   (`agent/redact_secret_sources.py:1-7`), and scrubs child text before it reaches the parent (`agent/subagents/redaction.py:74`).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { INTESTAZIONE_RISULTATO_FIGLIO } from '../src/kernel/confine-dati.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'
import { creaSubagentOrchestrator, riassuntoTagliato } from '../src/subagent-orchestrator.mjs'
import { oscuraPerIlFile } from '../src/kernel/uscita-su-file.mjs'

const CON_TEMPO = { timeout: 30_000 }
/* fake values with NO key shape: only the known-values list can catch them; never real keys */
const NOTO = 'pomodoro girasole tram 4417 lento'
const FORNITORE = 'trattore viola sentiero 9921 quieto'
const conValore = (v, ripetizioni) => `inizio ${v} inizio.\n${'dato innocuo. '.repeat(ripetizioni)}\nfine ${v} fine.`
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
async function finche(condizione, tetto = 5_000) {
  const fine = Date.now() + tetto
  while (!(await condizione())) {
    if (Date.now() > fine) return false
    await pausa(10)
  }
  return true
}
function runtimeControllabile() {
  const runs = []
  return {
    runs,
    avviaSessioneFn(input) {
      let resolve
      const promise = new Promise((r) => { resolve = r })
      const index = runs.length
      runs.push({ input, resolve })
      input.onEvento({ type: 'RunStarted', threadId: `t${index}`, runId: `r${index}` })
      return promise
    },
    fine(index, detto = `risposta ${index}`) {
      const run = runs[index]
      run.input.onEvento({ type: 'RunFinished', threadId: `t${index}`, runId: `r${index}`, result: { detto } })
      run.resolve({ ok: true, esito: { detto, comeFinita: 'concluso',
        messaggiFinali: index === 0 ? [{ role: 'user', content: 'avvia le figlie' }, { role: 'assistant', content: 'in attesa' }] : [] } })
    },
  }
}
async function scena(t, extra = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-c028-64k-'))
  const runtime = runtimeControllabile()
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'avvia le figlie' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, modelliDisponibiliFn: async () => ['m', 'chatgpt:gpt-5.5'], ...extra })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
  })
  const { sessionId } = registry.avvia('task')
  return { registry, runtime, sessionId, input: runtime.runs[0].input }
}
async function figlia(s) {
  assert.equal((await s.input.onDelega('lungo', '/tmp/x')).esito, 'avviato')
  return s.runtime.runs[1].input.checkpointSessionId
}
async function prossimaConsegna(input) {
  let testo = null
  assert.ok(await finche(() => { testo = input.codaMessaggiFn(); return testo != null }), 'the child result reaches the parent queue')
  return typeof testo === 'string' ? testo : JSON.stringify(testo)
}
/** Over 64K: the text the model reads and the saved file, both cut and without `valore`. */
function tagliatoSenza(testo, valore, via) {
  const righe = testo.split('\n')
  const visto = JSON.parse(righe[righe.indexOf(INTESTAZIONE_RISULTATO_FIGLIO) + 1]).risultatoNonFidato
  assert.match(visto, /\[TALOS cut this sub-agent result: \d+ characters/u, `${via}: the result is cut`)
  const percorso = /Whole result: "([^"]+)"/u.exec(visto)?.[1]
  assert.ok(percorso && existsSync(percorso), `${via}: the whole result is saved`)
  assert.ok(!readFileSync(percorso, 'utf8').includes(valore), `${via}: the value is in clear text in the saved file`)
  assert.ok(!testo.includes(valore), `${via}: the value reaches the model in the head of the cut result`)
}

test('C028-64K-01 — below 64K, the orchestrator\'s cut to the parent\'s free space does not carry a known key value, saved while the child worked', CON_TEMPO, async (t) => {
  const salvate = []
  const s = await scena(t, { agentiDelega: { cloudSpento: false }, modello: 'chatgpt:gpt-5.5', finestraTokenFn: () => 4000,
    segretiConosciutiFn: () => [...salvate] })
  await figlia(s)
  salvate.push(NOTO) // saved after the child started: the values must be read at delivery
  const medio = conValore(NOTO, 2_500)
  assert.ok(medio.length > 24_000 && medio.length < 64_000, 'below the 64K cap, above every adaptive cap')
  s.runtime.fine(1, medio)
  s.runtime.fine(0)
  assert.ok(await finche(() => s.runtime.runs.length >= 3), 'the parent is woken')
  const sveglia = JSON.stringify(s.runtime.runs[2].input)
  assert.ok(sveglia.includes('Summary cut to fit your context'), 'the summary is cut by the orchestrator')
  assert.ok(sveglia.includes('[redacted]'), 'the value is replaced, not just dropped by the cut')
  assert.ok(!sveglia.includes(NOTO), 'the known key value reaches the model in the cut summary')
})

test('C028-64K-02 — the provider key (`chiaveFn`, read at delivery) is a known value for the cut, as the kernel collects it every turn', CON_TEMPO, async (t) => {
  let chiaveAttuale = 'k'
  const s = await scena(t, { chiaveFn: () => chiaveAttuale })
  const childId = await figlia(s)
  chiaveAttuale = FORNITORE // the person changes the provider key in Settings while the child works
  s.runtime.fine(1, conValore(FORNITORE, 15_000))
  tagliatoSenza(await prossimaConsegna(s.input), FORNITORE, 'over 64K, delivery')
  tagliatoSenza((await s.input.listChildrenFn({ childId })).testo, FORNITORE, 'over 64K, list_children{childId}')
  /* and on the orchestrator's cut below 64K, with the fixed `chiave` (no getter) */
  const d = await scena(t, { agentiDelega: { cloudSpento: false }, modello: 'chatgpt:gpt-5.5', finestraTokenFn: () => 4000, chiave: FORNITORE })
  await figlia(d)
  d.runtime.fine(1, conValore(FORNITORE, 2_500))
  d.runtime.fine(0)
  assert.ok(await finche(() => d.runtime.runs.length >= 3), 'the parent is woken')
  /* the run carries the key in its own `chiave` field, for the provider call: only what the model reads is checked */
  const sveglia = JSON.stringify({ ...d.runtime.runs[2].input, chiave: undefined })
  assert.ok(sveglia.includes('Summary cut to fit your context'), 'the summary is cut by the orchestrator')
  assert.ok(sveglia.includes('[redacted]'), 'the provider key is replaced, not just dropped by the cut')
  assert.ok(!sveglia.includes(FORNITORE), 'the provider key reaches the model in the cut summary')
})

test('C028-64K-03 — the collection fails after a good read: the cut keeps redacting the last values read (mutant R8)', CON_TEMPO, async (t) => {
  /* an array whose iteration throws, so `valoriDelleChiaviConosciute` itself rejects (a throwing host function is caught inside) */
  const rotto = new Proxy([], { get(bersaglio, chiave) { if (chiave === Symbol.iterator) throw new Error('broken list'); return Reflect.get(bersaglio, chiave) } })
  let rompi = false
  const s = await scena(t, { segretiConosciutiFn: () => (rompi ? rotto : [NOTO]) })
  const childId = await figlia(s)
  s.runtime.fine(1, conValore(NOTO, 15_000))
  tagliatoSenza(await prossimaConsegna(s.input), NOTO, 'delivery, first read good')
  rompi = true
  tagliatoSenza((await s.input.listChildrenFn({ childId })).testo, NOTO, 'list_children, the second read rejects')
})

/*
 * Round 2 (judge v3797, 09:40): redact FIRST, cut AFTER. Head, tail and «is it cut» are computed on the redacted text; the round-1
 * cut sized them on the ORIGINAL length and sliced the redacted text, so a redaction that shortens (a long key, a PEM) made head and
 * tail overlap. Hermes sizes the window on the very text it slices (`agent/subagents/results.py:212-216`) and decides on it (:299).
 */
const PEZZO = `${'z'.repeat(20_000)}-noto-finto` // a long fake known value with no key shape
const passaggi = (n) => Array.from({ length: n }, (_, i) => `passaggio unico numero ${i}.`).join('\n')
const piedeDi = (n, id) => `\n\n[Summary cut to fit your context: ${n} characters in all. Read the whole text with list_children and childId "${id}".]`
const SENZA_FORMA = 'girasole quieto fiume 7731 tram' // a fake known value with no key shape
function nessunPezzo(testo, valore, via) {
  for (let i = 0; i + 8 <= valore.length; i++) assert.ok(!testo.includes(valore.slice(i, i + 8)), `${via}: "${valore.slice(i, i + 8)}" of the value is in clear`)
}
/** The orchestrator alone, as the registry builds it: the parent's free space gives a 2000-character cap for one child. */
function orchestratore({ valoriNotiFn } = {}) {
  const sessioni = new Map([['padre-1', { cartella: '/p', profonditaDelega: 0, conclusa: false, padreId: null, modello: 'm', reasoning: 'high', permessi: null, permessiPerAttrezzo: null }]])
  const avvii = []
  const consegne = []
  const o = creaSubagentOrchestrator({ sessioni, cartellaEsisteFn: () => true, spazioRimastoAlPadreFn: () => 4_000, ...(valoriNotiFn ? { valoriNotiFn } : {}),
    avviaESeguiFn: (opzioni) => {
      const id = opzioni.sessionId ?? `figlio-${avvii.length}`
      avvii.push(opzioni)
      if (!sessioni.has(id)) sessioni.set(id, { cartella: '/p', padreId: 'padre-1', conclusa: false, eventi: [], task: opzioni.task })
      return { sessionId: id }
    },
    onFiglioConclusoFn: (payload) => consegne.push(payload) })
  const chiudi = (i, detto) => avvii[i].onConclusioneFn({ ok: true, esito: { detto, comeFinita: 'concluso' } })
  return { o, consegne, chiudi }
}

test('C028-64K-04 — (judge a) a redaction that shortens the text: the parent never reads the same passage twice (reviewer S2)', () => {
  const testo = `INIZIO ${PEZZO} ${passaggi(60)} FINE`
  assert.ok(testo.length > 2_000 && oscuraPerIlFile(testo, [PEZZO]).length < 2_000, 'over the cap, under it once redacted')
  const fuori = riassuntoTagliato(testo, 2_000, 'c', [PEZZO])
  for (let i = 0; i < 60; i++) assert.equal(fuori.split(`numero ${i}.`).length - 1, 1, `passage ${i} is read ${fuori.split(`numero ${i}.`).length - 1} times`)
  assert.ok(!fuori.includes('zzzzzzzz'), 'the known value is redacted')
})

test('C028-64K-05 — (judge b) text that fits once redacted is returned whole, without the «Summary cut» footer, on both paths', CON_TEMPO, async () => {
  const testo = `INIZIO ${PEZZO} ${passaggi(60)} FINE`
  const atteso = oscuraPerIlFile(testo, [PEZZO])
  assert.equal(riassuntoTagliato(testo, 2_000, 'c', [PEZZO]), atteso, 'riassuntoTagliato: whole and redacted')
  /* the orchestrator decides «long» on the raw length: it must not mark as cut, nor add a footer to, a text that fits redacted */
  const s = orchestratore({ valoriNotiFn: async () => [PEZZO] })
  await s.o.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't' })
  s.chiudi(0, testo)
  assert.ok(await finche(() => s.consegne.length === 1), 'the delivery arrives')
  assert.equal(s.consegne[0].risultato.riassunto, atteso, 'the orchestrator delivers the whole redacted text')
  assert.notEqual(s.consegne[0].risultato.riassuntoTagliato, true, 'nothing was cut, so it is not marked cut')
})

test('C028-64K-06 — still cut after a redaction that shortens: the footer gives the ORIGINAL length, no passage twice (mutant R11)', () => {
  const testo = `${PEZZO}\n${passaggi(400)}`
  const oscurato = oscuraPerIlFile(testo, [PEZZO])
  assert.ok(oscurato.length > 2_000 && oscurato.length < testo.length)
  const fuori = riassuntoTagliato(testo, 2_000, 'c', [PEZZO])
  /* list_children with childId gives back the whole child text, so the number the parent reads is that text's length */
  assert.ok(fuori.endsWith(piedeDi(testo.length, 'c')), `footer: ${fuori.slice(-140)}`)
  assert.ok(fuori.length <= 2_000, 'never longer than the cap')
  assert.ok(fuori.startsWith('[redacted]\npassaggio unico numero 0.'), 'the head is the head of the redacted text')
  assert.ok(fuori.includes('passaggio unico numero 399.'), 'the tail is the tail of the redacted text')
  for (let i = 0; i < 400; i++) assert.ok(fuori.split(`numero ${i}.`).length - 1 <= 1, `passage ${i} is read twice`)
})

test('C028-64K-07 — a known value straddling either cut point leaves no 8-character piece in clear (mutant R7: redact after cut)', () => {
  const tetto = 4_000
  const corpo = tetto - piedeDi(30_000, 'c').length - 5
  const testa = Math.floor(corpo * 0.75)
  const inTesta = `${'a'.repeat(testa - 10)}${SENZA_FORMA}${'b'.repeat(30_000 - (testa - 10) - SENZA_FORMA.length)}`
  nessunPezzo(riassuntoTagliato(inTesta, tetto, 'c', [SENZA_FORMA]), SENZA_FORMA, 'head cut point')
  const inizio = 30_000 - (corpo - testa) - 12
  const inCoda = `${'a'.repeat(inizio)}${SENZA_FORMA}${'b'.repeat(30_000 - inizio - SENZA_FORMA.length)}`
  nessunPezzo(riassuntoTagliato(inCoda, tetto, 'c', [SENZA_FORMA]), SENZA_FORMA, 'tail cut point')
})

test('C028-64K-08 — a valoriNotiFn that REJECTS: the delivery still arrives, cut, with the secret shapes redacted, no unhandled rejection (mutant R10)', CON_TEMPO, async (t) => {
  const rifiuti = []
  const ascolta = (motivo) => rifiuti.push(motivo)
  process.on('unhandledRejection', ascolta)
  t.after(() => process.off('unhandledRejection', ascolta))
  const s = orchestratore({ valoriNotiFn: async () => { throw new Error('collection broken') } })
  await s.o.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't' })
  s.chiudi(0, `DB_PASSWORD=hunter2xyz\n${passaggi(400)}`)
  await pausa(100)
  assert.equal(s.consegne.length, 1, 'the delivery is lost when the values read rejects')
  const { riassunto, riassuntoTagliato: tagliato } = s.consegne[0].risultato
  assert.equal(tagliato, true)
  assert.ok(riassunto.includes('Summary cut to fit your context'))
  assert.ok(!riassunto.includes('hunter2xyz') && riassunto.includes('[redacted]'), 'the secret shape is redacted without the known values')
  assert.deepEqual(rifiuti, [], 'no unhandled rejection')
})

test('C028-64K-09 — a group with a SHORT member first and a LONG one after: the long one is still redacted (mutant R13)', CON_TEMPO, async () => {
  const s = orchestratore({ valoriNotiFn: async () => [SENZA_FORMA] })
  await s.o.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', gruppoId: 'g', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 0 })
  await s.o.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', gruppoId: 'g', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 1 })
  s.chiudi(0, 'breve')
  s.chiudi(1, `inizio ${SENZA_FORMA} inizio\n${passaggi(400)}\nfine ${SENZA_FORMA} fine`)
  assert.ok(await finche(() => s.consegne.length === 2), 'both members are delivered')
  assert.deepEqual(s.consegne.map((c) => c.risultato.gruppo.indice), [0, 1])
  assert.equal(s.consegne[0].risultato.riassunto, 'breve', 'the short member is untouched')
  const lungo = s.consegne[1].risultato.riassunto
  assert.ok(lungo.includes('Summary cut to fit your context') && lungo.includes('[redacted]'))
  nessunPezzo(lungo, SENZA_FORMA, 'second, long member')
})
