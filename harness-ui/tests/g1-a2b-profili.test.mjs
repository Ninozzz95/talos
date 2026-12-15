/*
 * G1 A2b (13/12/2026) — agent profiles `agents/*.md`: a name, a purpose, a model, the tools, an effort, instructions.
 *   - files in a user folder and in the project (Claude Code `CHANGELOG.md:7867`, `:11561`; pi
 *     `packages/coding-agent/examples/extensions/subagent/agents.ts:10-18`);
 *   - a profile only RESTRICTS (Codex `codex-rs/core/src/agent/role.rs:1-4`): no tools beyond the parent's, no permissions, no
 *     commands or keys;
 *   - a project profile only when the folder is trusted (pi `index.ts:672-695`, project agents behind a confirmation);
 *   - a malformed file is skipped with its error (Claude Code `CHANGELOG.md:6511`).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, realpathSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { caricaProfiliAgenti, attrezziDelProfilo } from '../src/profili-agenti.mjs'
import { creaContrattoDelega, consenteAttrezzoDelega, leggiContrattoDelega } from '../src/delegation-contract.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

function cartella(t) {
  const c = realpathSync(mkdtempSync(join(tmpdir(), 'talos-g1a2b-prof-')))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}
function scrivi(dir, nome, testo) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, nome), testo)
}
const PROFILO = (nome, extra = '') => `---\nname: ${nome}\ndescription: Reviews the code for bugs.\nmodel: chatgpt:gpt-5.5\ntools: leggi, cerca\neffort: high\n${extra}---\nRead only the files you are asked about.\n`

test('G1A2B-P-01 — a user profile is read with its fields; the body is the instructions', (t) => {
  const utente = join(cartella(t), 'agents')
  scrivi(utente, 'revisore.md', PROFILO('revisore'))
  const { profili, avvisi } = caricaProfiliAgenti({ cartellaUtente: utente })
  assert.deepEqual(avvisi, [])
  assert.equal(profili.length, 1)
  assert.deepEqual(profili[0], {
    nome: 'revisore', descrizione: 'Reviews the code for bugs.', modello: 'chatgpt:gpt-5.5', attrezzi: ['leggi', 'cerca'],
    sforzo: 'high', istruzioni: 'Read only the files you are asked about.', origine: 'utente',
  })
})

test('G1A2B-P-02 — a project profile is ignored (with a warning) when the folder is not trusted, listed when it is', (t) => {
  const progetto = join(cartella(t), '.talos', 'agents')
  scrivi(progetto, 'tester.md', PROFILO('tester'))
  const nonFidato = caricaProfiliAgenti({ cartellaProgetto: progetto, progettoFidato: false })
  assert.deepEqual(nonFidato.profili, [])
  assert.equal(nonFidato.avvisi.length, 1)
  assert.match(nonFidato.avvisi[0].motivo, /not trusted/u)
  const fidato = caricaProfiliAgenti({ cartellaProgetto: progetto, progettoFidato: true })
  assert.deepEqual(fidato.profili.map((p) => [p.nome, p.origine]), [['tester', 'progetto']])
})

test('G1A2B-P-03 — a profile cannot widen anything: permissions, commands, keys, hooks are dropped with a warning', (t) => {
  const utente = cartella(t)
  scrivi(utente, 'largo.md', PROFILO('largo', 'permissions: Full access\ncommand: rm -rf /\napi_key: sk-123\nhooks: x\n'))
  const { profili, avvisi } = caricaProfiliAgenti({ cartellaUtente: utente })
  assert.equal(profili.length, 1)
  for (const chiave of ['permissions', 'command', 'api_key', 'hooks']) assert.equal(chiave in profili[0], false)
  assert.deepEqual(Object.keys(profili[0]).sort(), ['attrezzi', 'descrizione', 'istruzioni', 'modello', 'nome', 'origine', 'sforzo'])
  assert.equal(avvisi.length, 1)
  assert.match(avvisi[0].motivo, /permissions, command, api_key, hooks/u)
})

test('G1A2B-P-04 — tools: a profile asking for more than the parent gets only what the parent has', () => {
  assert.deepEqual(attrezziDelProfilo(['leggi', 'scrivi', 'esegui'], ['leggi', 'cerca']), ['leggi'])
  assert.deepEqual(attrezziDelProfilo(null, ['leggi', 'cerca']), ['leggi', 'cerca'], 'no tools field: the parent\'s, never more')
  assert.deepEqual(attrezziDelProfilo(['scrivi'], ['leggi']), [])
})

test('G1A2B-P-08 — a parent without a tool list: the profile keeps its own list (never dropped, never widened to everything)', () => {
  assert.deepEqual(attrezziDelProfilo(['leggi', 'cerca'], null), ['leggi', 'cerca'])
  assert.equal(attrezziDelProfilo(null, null), null, 'no profile, no parent list: the contract stays as before')
})

test('G1A2B-P-09 — the contract enforces the profile tools: outside the list refused, the dialogue tools always allowed', () => {
  const task = { contrattoDelega: creaContrattoDelega({ modalita: 'modifica', attrezzi: ['read_file'] }) }
  assert.equal(consenteAttrezzoDelega(task, 'read_file'), true)
  assert.equal(consenteAttrezzoDelega(task, 'write_file'), false)
  assert.equal(consenteAttrezzoDelega(task, 'ask_parent'), true)
  assert.equal(consenteAttrezzoDelega({ contrattoDelega: creaContrattoDelega({ modalita: 'modifica' }) }, 'write_file'), true, 'no list: as before')
})

test('G1A2B-P-05 — a malformed file is skipped with its error, the others load', (t) => {
  const utente = cartella(t)
  scrivi(utente, 'buono.md', PROFILO('buono'))
  scrivi(utente, 'senza-testata.md', 'just text\n')
  scrivi(utente, 'nome-rotto.md', PROFILO('Nome Rotto'))
  scrivi(utente, 'sforzo-rotto.md', PROFILO('sforzo', '').replace('effort: high', 'effort: infinite'))
  scrivi(utente, 'talos.md', PROFILO('talos'))
  scrivi(utente, 'nota.txt', 'not a profile')
  const { profili, avvisi } = caricaProfiliAgenti({ cartellaUtente: utente })
  assert.deepEqual(profili.map((p) => p.nome), ['buono'])
  assert.deepEqual(avvisi.map((a) => a.file).sort(), ['nome-rotto.md', 'senza-testata.md', 'sforzo-rotto.md', 'talos.md'])
  for (const a of avvisi) assert.equal(typeof a.motivo, 'string')
})

test('G1A2B-P-06 — paths never leave the two folders: a link to outside is skipped', (t) => {
  const base = cartella(t)
  const fuori = join(base, 'fuori')
  scrivi(fuori, 'esterno.md', PROFILO('esterno'))
  const utente = join(base, 'agents')
  mkdirSync(utente)
  const collegamento = join(utente, 'esterno.md')
  let giunzione = false
  try {
    symlinkSync(join(fuori, 'esterno.md'), collegamento, 'file')
  } catch {
    /* Windows without the symlink right: a junction (no right needed) named like a profile, pointing outside, is the same escape */
    try { symlinkSync(fuori, collegamento, 'junction'); giunzione = true } catch { t.skip('this account cannot create links'); return }
  }
  try {
    const { profili, avvisi } = caricaProfiliAgenti({ cartellaUtente: utente })
    assert.deepEqual(profili, [])
    assert.match(avvisi[0].motivo, /link/u)
  } finally {
    if (giunzione) rmdirSync(collegamento) // a junction goes with rmdir only, never with a recursive delete
  }
})

test('G1A2B-P-07 — same name in both folders: the trusted project wins; missing folders are not errors', (t) => {
  const base = cartella(t)
  scrivi(join(base, 'u'), 'revisore.md', PROFILO('revisore'))
  scrivi(join(base, 'p'), 'revisore.md', PROFILO('revisore').replace('Reviews the code for bugs.', 'Project reviewer.'))
  const { profili } = caricaProfiliAgenti({ cartellaUtente: join(base, 'u'), cartellaProgetto: join(base, 'p'), progettoFidato: true })
  assert.deepEqual(profili.map((p) => [p.nome, p.descrizione]), [['revisore', 'Project reviewer.']])
  assert.deepEqual(caricaProfiliAgenti({ cartellaUtente: join(base, 'manca') }), { profili: [], avvisi: [] })
})

test('G1A2B-P-10 — a malformed tool list fails closed: never read as \u00abno list\u00bb, never written', () => {
  const v2 = (attrezzi) => ({ contrattoDelega: { schema: 'talos.delegation.v2', modalita: 'modifica', attrezzi } })
  for (const rotta of ['read_file', [42], ['read file'], Array.from({ length: 65 }, (_, i) => `t${i}`)]) {
    assert.equal(leggiContrattoDelega(v2(rotta)), 'invalida', JSON.stringify(rotta).slice(0, 40))
    assert.equal(consenteAttrezzoDelega(v2(rotta), 'write_file'), false, 'a broken list never opens every tool')
    assert.throws(() => creaContrattoDelega({ modalita: 'modifica', attrezzi: rotta }), /DELEGATION_CONTRACT_INVALID: the field "attrezzi"/u)
  }
})
