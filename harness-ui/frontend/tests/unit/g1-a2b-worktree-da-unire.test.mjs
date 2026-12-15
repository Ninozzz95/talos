/*
 * G1 A2b (13/12/2026) — the «to merge» line in the chat: a child that left work in its own worktree keeps it, and the durable
 *   `talos.worktree-da-unire` event (version 1) carries only data; the interface writes the sentence in its language, like the cloud
 *   line of A2a (Hermes `agent/subagents/worktree.py:141-211`: a worktree with work is kept and the branch is reported).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { documento } from './aiuto-dom-blocchi.mjs'
import { creaRigaWorktreeDaUnire } from '../../src/components/worktree-da-unire.js'
import { impostaLingua } from '../../src/components/lingua.js'

test('G1A2B-F-01 — the «to merge» line is written in English and in Italian, never from the server text', (t) => {
  t.after(() => impostaLingua('it'))
  const doc = documento()
  const valore = { version: 1, childId: 'c1', ramo: 'talos/figlia-ab12cd', percorso: 'C:/r/.talos/worktrees/figlia-ab12cd', commit: 2, sporco: true, testo: '<b>server</b>' }
  impostaLingua('en')
  const en = creaRigaWorktreeDaUnire(doc, valore)
  assert.equal(en.textContent, 'A sub-agent left work to merge on branch talos/figlia-ab12cd, in C:/r/.talos/worktrees/figlia-ab12cd')
  assert.ok(en.className.includes('talos-server-locale'))
  assert.equal(en.dataset.childId, 'c1')
  impostaLingua('it')
  const it = creaRigaWorktreeDaUnire(doc, valore)
  assert.equal(it.textContent, 'Un sotto-agente ha lasciato lavoro da unire sul ramo talos/figlia-ab12cd, in C:/r/.talos/worktrees/figlia-ab12cd')
})

test('G1A2B-F-02 — an event without a branch or a path draws nothing', () => {
  assert.equal(creaRigaWorktreeDaUnire(documento(), { version: 1, childId: 'c1', percorso: 'x' }), null)
  assert.equal(creaRigaWorktreeDaUnire(documento(), { version: 1, childId: 'c1', ramo: 'talos/figlia-ab12' }), null)
})

test('G1A2B-F-03 — app.js draws the durable event like the cloud line', () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8')
  assert.match(app, /evento\.name === 'talos\.worktree-da-unire'/u)
  assert.match(app, /creaRigaWorktreeDaUnire\(document, evento\.value\)/u)
})
