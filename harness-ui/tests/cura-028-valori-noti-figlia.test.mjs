/*
 * 0.2.8 Coord 2 (judge v3793, LISTA 0.2.8 line 29) — a child result over the 64K cap is saved WHOLE in the parent chat's outputs
 *   (G1 A2 cura 3). The saved text is redacted by `oscuraPerIlFile`, which removes key SHAPES and the person's KNOWN key values; but
 *   the registry's `testoRisultatoFiglio` called the cut without `valoriNoti`, so a known key with no recognisable shape (a custom
 *   provider's token, a pasted password) stayed in clear text on disk, and in the head the model reads. The values come from the
 *   same collection the kernel uses (`valoriDelleChiaviConosciute`: the search key, the server environment, the host's
 *   `segretiConosciutiFn`), read again before each use, so a key saved after the child started counts too. If the collection fails,
 *   the result is still delivered and still cut (the kernel's M8 model: `.catch(() => new Set())`).
 *   Hermes scrubs known secret values by exact substring in the tool-result builder too, because shape passes cannot see an
 *   arbitrary vault value (`agent/redact_secret_sources.py:1-7`), and scrubs child text (`agent/subagents/redaction.py:74`).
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

const CON_TEMPO = { timeout: 30_000 }
/* a fake known value with NO key shape (words and digits): only the known-values list can catch it; never a real key */
const NOTO = 'pomodoro girasole tram 4417 lento'
const LUNGO = `inizio ${NOTO} inizio.\n${'dato innocuo. '.repeat(15_000)}\nfine ${NOTO} fine.`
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
    fine(index, detto) {
      const run = runs[index]
      run.input.onEvento({ type: 'RunFinished', threadId: `t${index}`, runId: `r${index}`, result: { detto } })
      run.resolve({ ok: true, esito: { detto, comeFinita: 'concluso', messaggiFinali: [] } })
    },
  }
}
async function scena(t, extra = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-c028-noti-'))
  const runtime = runtimeControllabile()
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'avvia le figlie' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, modelliDisponibiliFn: async () => ['m'], ...extra })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
  })
  const { sessionId } = registry.avvia('task')
  return { registry, runtime, sessionId, cartellaStore, input: runtime.runs[0].input }
}
async function figliaLunga(s) {
  assert.equal((await s.input.onDelega('lungo', '/tmp/x')).esito, 'avviato')
  return s.runtime.runs[1].input.checkpointSessionId
}
async function prossimaConsegna(input) {
  let testo = null
  assert.ok(await finche(() => { testo = input.codaMessaggiFn(); return testo != null }), 'the child result reaches the parent queue')
  return typeof testo === 'string' ? testo : JSON.stringify(testo)
}
function payloadDi(testo) {
  const righe = testo.split('\n')
  const i = righe.indexOf(INTESTAZIONE_RISULTATO_FIGLIO)
  assert.ok(i >= 0, `no child result in: ${testo.slice(0, 200)}`)
  return JSON.parse(righe[i + 1])
}
/** The text the model reads and the saved file: cut, saved, and (when `oscurato`) without the known value anywhere. */
function tagliatoESalvato(testo, via, { oscurato = true } = {}) {
  const visto = payloadDi(testo).risultatoNonFidato
  assert.match(visto, /\[TALOS cut this sub-agent result: \d+ characters/u, `${via}: the result is cut`)
  const percorso = /Whole result: "([^"]+)"/u.exec(visto)?.[1]
  assert.ok(percorso && existsSync(percorso), `${via}: the whole result is saved`)
  const salvato = readFileSync(percorso, 'utf8')
  assert.ok(salvato.includes('dato innocuo.') && salvato.includes('fine '), `${via}: the file holds the whole text`)
  if (!oscurato) return
  assert.ok(!salvato.includes(NOTO), `${via}: the known key value is in clear text in the saved file ${percorso}`)
  assert.ok(!testo.includes(NOTO), `${via}: the known key value reaches the model in the head of the cut result`)
}

test('C028-NOTI-01 — a child result over 64K: the known key value with no shape is not in the saved file nor in what the model reads', CON_TEMPO, async (t) => {
  const s = await scena(t, { segretiConosciutiFn: () => [NOTO] })
  const childId = await figliaLunga(s)
  s.runtime.fine(1, LUNGO)
  tagliatoESalvato(await prossimaConsegna(s.input), 'end-of-child delivery')
  tagliatoESalvato((await s.input.listChildrenFn({ childId })).testo, 'list_children{childId}')
})

test('C028-NOTI-02 — a key saved AFTER the child started (and after its delivery) still counts: the values are read again before each use', CON_TEMPO, async (t) => {
  const salvate = []
  const s = await scena(t, { segretiConosciutiFn: () => [...salvate] })
  const childId = await figliaLunga(s)
  salvate.push(NOTO) // the person saves the key while the child works
  s.runtime.fine(1, LUNGO)
  tagliatoESalvato(await prossimaConsegna(s.input), 'delivery, key saved during the child')
  salvate.length = 0
  const s2 = await scena(t, { segretiConosciutiFn: () => [...salvate] })
  const childId2 = await figliaLunga(s2)
  s2.runtime.fine(1, LUNGO)
  tagliatoESalvato(await prossimaConsegna(s2.input), 'delivery, no key yet', { oscurato: false })
  salvate.push(NOTO) // saved after the delivery, before the model asks for the whole result
  tagliatoESalvato((await s2.input.listChildrenFn({ childId: childId2 })).testo, 'list_children{childId}, key saved after the delivery')
  assert.ok(childId)
})

test('C028-NOTI-03 — the key collection fails: the result is still delivered and still cut and saved (it never breaks the child)', CON_TEMPO, async (t) => {
  /* the host function throws (kept as «the rest», as the kernel does) */
  const lancia = await scena(t, { segretiConosciutiFn: () => { throw new Error('keychain unreadable') } })
  const id1 = await figliaLunga(lancia)
  lancia.runtime.fine(1, LUNGO)
  tagliatoESalvato(await prossimaConsegna(lancia.input), 'delivery, host function throws', { oscurato: false })
  tagliatoESalvato((await lancia.input.listChildrenFn({ childId: id1 })).testo, 'list_children, host function throws', { oscurato: false })
  /* the whole collection rejects (an array whose iteration throws, so `valoriDelleChiaviConosciute` itself fails) */
  const rotto = new Proxy([], { get(bersaglio, chiave) { if (chiave === Symbol.iterator) throw new Error('broken list'); return Reflect.get(bersaglio, chiave) } })
  const rifiuta = await scena(t, { segretiConosciutiFn: () => rotto })
  const id2 = await figliaLunga(rifiuta)
  rifiuta.runtime.fine(1, LUNGO)
  tagliatoESalvato(await prossimaConsegna(rifiuta.input), 'delivery, collection rejects', { oscurato: false })
  tagliatoESalvato((await rifiuta.input.listChildrenFn({ childId: id2 })).testo, 'list_children, collection rejects', { oscurato: false })
})
