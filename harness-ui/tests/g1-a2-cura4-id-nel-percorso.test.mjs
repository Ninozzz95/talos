/*
 * G1 A2 cura 4 (judge v3783, 13/12/2026) — a chat id enters a path only as ONE name inside the store.
 *   `percorsoDi` and the three folders of a chat (`pagine-web`, `incollati`, `uscite`) used to `join` the id as it came, and
 *   `eliminaSessionePersistita` removes those folders recursively: an id «..» removed the whole store. The guard refuses the ids that
 *   leave the folder (empty, «.», «..», separators, NUL, a bare drive «C:») and keeps every other name (no UUID format imposed), the way
 *   Hermes `agent/hook_output_spill.py:60` keeps the session segment inside its folder and Codex `plugin_id.rs:56` refuses «.»/«..».
 *   `path.join` is normalization, not validation (CodeQL js/path-injection; Sourcery «path.join/resolve traversal», read 13/12/2026).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  cartellaIncollatiDi, cartellaPagineWebDi, cartellaUsciteDi, eliminaSessionePersistita, scrittureInVolo,
} from '../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

function negozio(t) {
  const radice = mkdtempSync(join(tmpdir(), 'talos-g1a2c4-id-'))
  t.after(() => rimuoviCartellaDiProva(radice))
  const cartellaStore = join(radice, 'sessioni')
  mkdirSync(join(cartellaStore, 'uscite', 'altra'), { recursive: true })
  writeFileSync(join(cartellaStore, 'altra.jsonl'), '{"tipo":"intestazione"}\n')
  writeFileSync(join(radice, 'fuori.jsonl'), 'fuori\n')
  return { radice, cartellaStore }
}
const CATTIVI = ['', '.', '..', '../x', '..\\x', 'a/b', 'a\\b', 's1/../../settings', '/etc', 'C:', 'c:', 'C:\\x', 'x\0y', null, undefined, 42]
const BUONI = ['sessione-1', 'a:b', 'sessione.v2', 'C:x', 'chat', '..a', 'a..b', '6f1d2c0e-6b8b-4c49-9a1e-2f8e1c3b7a10']
const PERCORSI = { cartellaPagineWebDi, cartellaIncollatiDi, cartellaUsciteDi }

test('G1A2C4-ID-01 — «..» in a delete no longer removes the store: refused, every other chat and the parent folder untouched', async (t) => {
  const { radice, cartellaStore } = negozio(t)
  await assert.rejects(eliminaSessionePersistita({ cartellaStore, sessionId: '..' }), { code: 'SESSION_STORE_BAD_ID' })
  await assert.rejects(eliminaSessionePersistita({ cartellaStore, sessionId: '../fuori' }), { code: 'SESSION_STORE_BAD_ID' })
  assert.ok(existsSync(join(cartellaStore, 'altra.jsonl')), 'the other chat is still there')
  assert.ok(existsSync(join(cartellaStore, 'uscite', 'altra')), 'its saved outputs too')
  assert.ok(existsSync(join(radice, 'fuori.jsonl')), 'nothing outside the store is touched')
})

test('G1A2C4-ID-02 — every bad id is refused by the three folders and the journal path, with the store\'s error', (t) => {
  const { cartellaStore } = negozio(t)
  for (const id of CATTIVI) {
    for (const [nome, fn] of Object.entries(PERCORSI)) {
      assert.throws(() => fn(cartellaStore, id), { name: 'SessionStoreError', code: 'SESSION_STORE_BAD_ID' }, `${nome}(${JSON.stringify(id)})`)
    }
    assert.throws(() => scrittureInVolo(cartellaStore, id), { code: 'SESSION_STORE_BAD_ID' }, `journal path (${JSON.stringify(id)})`)
  }
})

test('G1A2C4-ID-03 — names that are not UUIDs but stay inside (tests, phone, CLI) still work, deletion included', async (t) => {
  const { cartellaStore } = negozio(t)
  for (const id of BUONI) {
    assert.equal(cartellaUsciteDi(cartellaStore, id), join(cartellaStore, 'uscite', id), id)
    assert.equal(cartellaPagineWebDi(cartellaStore, id), join(cartellaStore, 'pagine-web', id), id)
    assert.equal(cartellaIncollatiDi(cartellaStore, id), join(cartellaStore, 'incollati', id), id)
    assert.equal(scrittureInVolo(cartellaStore, id), false, id)
  }
  mkdirSync(join(cartellaStore, 'uscite', 'sessione-1'), { recursive: true })
  writeFileSync(join(cartellaStore, 'sessione-1.jsonl'), '{"tipo":"intestazione"}\n')
  await eliminaSessionePersistita({ cartellaStore, sessionId: 'sessione-1' })
  assert.ok(!existsSync(join(cartellaStore, 'sessione-1.jsonl')) && !existsSync(join(cartellaStore, 'uscite', 'sessione-1')))
  assert.ok(existsSync(join(cartellaStore, 'altra.jsonl')), 'only the named chat goes')
})
