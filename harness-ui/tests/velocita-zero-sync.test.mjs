/*
 * ⭐ VELOCITÀ V1.4 (owner 18/12/2026, riga 309): niente I/O sincrono sul percorso di un turno. Prova «a cricchetto»: i numeri
 * qui sotto si possono solo ABBASSARE. Chi aggiunge una chiamata sincrona sulla strada di un messaggio fa cadere la prova; chi
 * ne toglie una abbassa il numero nello stesso commit.
 *
 * Due conti:
 * 1. Statico: le chiamate `*Sync(`, `execSync`, `spawnSync` scritte nei file del turno (righe di commento escluse).
 * 2. Dal vivo: le chiamate sincrone fatte davvero da `harness-ui/src` in un turno (invio, richiesta al fornitore finto, flusso,
 *    esito di una `leggi`, seconda richiesta, risposta finale), con `fs` e `child_process` avvolti.
 *    Censimento del 18/12: 34 per turno prima, 17 dopo (`workspace-context.mjs` passa alle promesse). Le 17 rimaste sono tutte
 *    in `path-policy.mjs`, il cancello dei percorsi: non si tocca qui.
 */
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const RADICE = fileURLToPath(new URL('..', import.meta.url))

/** Tetti statici per file: si scende, mai si sale. */
const TETTI_STATICI = {
  'src/agent-service.mjs': 0,
  'src/workspace-context.mjs': 10,
  'src/kernel/talosHarness.mjs': 17,
  'src/session-store.mjs': 31,
  'src/session-registry.mjs': 2,
  'src/runtime-owner-adapter.mjs': 1,
  'src/velocita/sonde.mjs': 0,
}
/** Tetto dal vivo: chiamate sincrone per turno da `harness-ui/src`, e da `workspace-context.mjs` da sola. */
const TETTO_PER_TURNO = 17
const TETTO_PER_TURNO_CONTESTO = 0

const RE = /\b(?:[a-z][A-Za-z]*Sync|execSync|spawnSync)\s*\(/g
function contaStatica(testo) {
  let n = 0
  for (const r of testo.split('\n')) {
    const t = r.trim()
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) continue
    n += r.replace(/\/\/.*$/, '').match(RE)?.length ?? 0
  }
  return n
}

test('ZS-01 statico: nei file del turno le chiamate sincrone non salgono', () => {
  for (const [file, tetto] of Object.entries(TETTI_STATICI)) {
    const n = contaStatica(fs.readFileSync(join(RADICE, file), 'utf8'))
    assert.ok(n <= tetto, `${file}: ${n} chiamate sincrone, il tetto è ${tetto}`)
  }
})

test('ZS-02 dal vivo: un turno fa al massimo il numero scritto di chiamate sincrone, zero nel contesto del workspace', async (t) => {
  const conti = new Map()
  let attivo = false
  let dentro = false
  const avvolte = []
  const avvolgi = (mod, nome) => {
    const orig = mod[nome]
    if (typeof orig !== 'function') return
    avvolte.push([mod, nome, orig])
    mod[nome] = function (...a) {
      if (attivo && !dentro) {
        dentro = true
        try {
          for (const r of new Error().stack.split('\n').slice(2)) {
            const m = r.match(/harness-ui[\\/](src[\\/][^:)]*):\d+/)
            if (m && !r.includes('node_modules')) { const k = m[1].replace(/\\/g, '/'); conti.set(k, (conti.get(k) ?? 0) + 1); break }
          }
        } finally { dentro = false }
      }
      return orig.apply(this, a)
    }
  }
  const cartella = fs.mkdtempSync(join(tmpdir(), 'zero-sync-'))
  fs.mkdirSync(join(cartella, 'src'))
  fs.writeFileSync(join(cartella, 'src', 'a.txt'), 'alfa\n')
  for (const k of Object.keys(fs)) if (k.endsWith('Sync')) avvolgi(fs, k)
  for (const k of ['execSync', 'spawnSync', 'execFileSync']) avvolgi(cp, k)
  syncBuiltinESMExports()
  const fetchVera = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('niente rete in questa prova') }
  t.after(() => {
    for (const [mod, nome, orig] of avvolte) mod[nome] = orig
    syncBuiltinESMExports()
    globalThis.fetch = fetchVera
    rimuoviCartellaDiProva(cartella)
  })
  const { avviaSessione } = await import('../src/agent-service.mjs')
  const { talosLavora } = await import('../src/kernel/talosHarness.mjs')
  const enc = new TextEncoder()
  const sse = (p) => new Response(new ReadableStream({ start(c) {
    c.enqueue(enc.encode(`data: ${JSON.stringify(p)}\n\ndata: [DONE]\n\n`)); c.close()
  } }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  const unTurno = async (i) => {
    let n = 0
    const fetchDiRete = async () => (n++ === 0
      ? sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: `c${i}`, function: { name: 'leggi', arguments: '{"percorso":"src/a.txt"}' } }] } }] })
      : sse({ choices: [{ delta: { content: 'finito' } }] }))
    const esito = await avviaSessione({
      cartella, task: { consegna: `turno ${i}` }, modello: 'x', chiave: 'y', onDelta: () => {}, onEvento: () => {},
      talosLavoraFn: (input) => talosLavora({ ...input, fetchDiRete }),
    })
    assert.equal(esito.ok, true, `il turno ${i} finisce bene`)
    assert.equal(n, 2, 'due richieste al fornitore finto: prima e dopo lo strumento')
  }
  await unTurno(0) // riscaldamento: ciò che si fa una volta sola
  attivo = true
  const TURNI = 3
  for (let i = 1; i <= TURNI; i++) await unTurno(i)
  attivo = false
  const totale = [...conti.values()].reduce((a, b) => a + b, 0) / TURNI
  const contesto = (conti.get('src/workspace-context.mjs') ?? 0) / TURNI
  const elenco = JSON.stringify(Object.fromEntries(conti))
  assert.ok(totale <= TETTO_PER_TURNO, `${totale} chiamate sincrone per turno, il tetto è ${TETTO_PER_TURNO}: ${elenco}`)
  assert.ok(contesto <= TETTO_PER_TURNO_CONTESTO, `workspace-context.mjs: ${contesto} per turno: ${elenco}`)
})
