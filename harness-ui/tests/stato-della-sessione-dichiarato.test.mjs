/*
 * Riga 224, parte 0.2.6, PROVA FISSA 2 (owner 22/11 17:00, punto 3): niente di una sessione passa nella nuova.
 * Fallisce se un contenitore di stato nuovo (Map, Set, WeakMap, WeakSet che si scrivono, o un `let`, a livello di modulo nel nucleo
 * condiviso, nel motore del contesto e nella CLI, o nella chiusura di `createSessionRegistry`) non dichiara a chi appartiene
 * (`sessione` o `durevole`, col motivo) in `src/kernel/stato-della-sessione.mjs`, l'elenco unico. Sola lettura dei sorgenti.
 * Come Claude Code (CHANGELOG.md:7797, «/clear not fully clearing all session caches»): la cache che sfugge è quella che nessuno elenca.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  APPARTENENZE, DOVE_SI_CERCA, ELENCO_DELLO_STATO, contenitoriNeiSorgenti, elencoDurevole, fileDaGuardare, righeOrfane,
  righeScritteMale, statoNonDichiarato,
} from '../src/kernel/stato-della-sessione.mjs'

const REPO = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..')

function sorgenti() {
  const testi = new Map()
  const radici = []
  const cammina = (cartella) => {
    for (const nome of readdirSync(cartella)) {
      if (nome === 'node_modules' || nome === 'dist') continue
      const percorso = join(cartella, nome)
      if (statSync(percorso).isDirectory()) cammina(percorso)
      else {
        const rel = relative(REPO, percorso).replace(/\\/g, '/')
        if (fileDaGuardare(rel)) testi.set(rel, readFileSync(percorso, 'utf8'))
      }
    }
  }
  for (const { radice } of DOVE_SI_CERCA) {
    if (!existsSync(join(REPO, radice))) continue
    radici.push(radice)
    cammina(join(REPO, radice))
  }
  return { testi, radici }
}

const { testi, radici } = sorgenti()
const elencoDelleRadici = ELENCO_DELLO_STATO.filter((r) => radici.some((radice) => r.file.startsWith(`${radice}/`)))

test('il nucleo condiviso c è: la prova guarda davvero i sorgenti', () => {
  assert.ok(radici.includes('harness-ui/src') && radici.includes('context-engine/src'), `radici lette: ${radici.join(', ')}`)
  assert.ok(testi.size > 300, `file letti: ${testi.size}`)
  assert.ok(contenitoriNeiSorgenti(testi).length >= 100, 'lo scanner trova i contenitori che ci sono')
})

test('ogni contenitore di stato fuori dalla voce dichiara se è della sessione o durevole', () => {
  const mancanti = statoNonDichiarato(testi, elencoDelleRadici)
  assert.deepEqual(mancanti.map((c) => `${c.file}#${c.nome}`), [],
    'contenitore nuovo senza riga: aggiungila in src/kernel/stato-della-sessione.mjs con di: sessione|durevole e il motivo')
})

test('nessuna riga dell elenco è orfana, doppia, senza appartenenza o senza motivo', () => {
  assert.deepEqual(righeOrfane(testi, elencoDelleRadici).map((r) => `${r.file}#${r.nome}`), [], 'riga di un contenitore che non c è più')
  assert.deepEqual(righeScritteMale().map((r) => `${r.file}#${r.nome}`), [])
  assert.deepEqual([...APPARTENENZE], ['sessione', 'durevole'])
})

test('la voce della sessione è della sessione; durevoli i soli dell elenco', () => {
  const voce = ELENCO_DELLO_STATO.find((r) => r.file === 'harness-ui/src/session-registry.mjs' && r.nome === 'sessioni')
  assert.equal(voce?.di, 'sessione')
  const durevoli = elencoDurevole()
  assert.ok(durevoli.length > 0 && durevoli.every((r) => r.di === 'durevole'))
  assert.equal(durevoli.length + ELENCO_DELLO_STATO.filter((r) => r.di === 'sessione').length, ELENCO_DELLO_STATO.length)
})

test('lo scanner vede un campo nuovo: modulo, chiusura del registro e terminale; non un insieme mai scritto', () => {
  const finti = new Map([
    ['harness-ui/src/finto.mjs', 'const nuovaMappa = new Map();\nexport function f(k, v) { nuovaMappa.set(k, v) }\nconst fisso = new Set([1]);\nlet ultimo = null;\n'],
    ['harness-ui/src/session-registry.mjs', 'export function createSessionRegistry({\n} = {}) {\n  const perChat = new Map();\n  perChat.set(1, 2);\n  let segno = 0;\n//let commentato = 1;\n  function g() {\n    const interna = new Map(); interna.set(1, 1)\n  }\n  return registryApi;\n}\n  let fuori = 0;\nvar segno = 9;\n'],
    ['cli/src/finto.ts', 'let scelta:string|null=null;\nconst mappa=new Map<string,number>();\nconst tipata:Map<string,number>=new Map();\nexport const t=(k:string)=>tipata.set(k,1);\n'],
    ['cli/src/finto-crlf.ts', 'let aCapoWindows=1;\r\nconst insieme=new Set();\r\ninsieme.add(1);\r\n'],
    ['cli/src/finto.test.ts', 'let nonContato=1;\n'],
    ['harness-ui/src/dist/x.mjs', 'let nonContato=1;\n'],
  ])
  const visti = contenitoriNeiSorgenti(finti).map((c) => `${c.file}#${c.nome}`)
  assert.deepEqual(visti, [
    'harness-ui/src/finto.mjs#nuovaMappa', 'harness-ui/src/finto.mjs#ultimo',
    'harness-ui/src/session-registry.mjs#segno', 'harness-ui/src/session-registry.mjs#perChat',
    'cli/src/finto.ts#scelta', 'cli/src/finto.ts#tipata', 'cli/src/finto-crlf.ts#aCapoWindows', 'cli/src/finto-crlf.ts#insieme',
  ])
  assert.equal(statoNonDichiarato(finti, []).length, 8)
  assert.deepEqual(statoNonDichiarato(finti, [{ file: 'cli/src/finto.ts', nome: 'scelta', di: 'durevole', motivo: 'scelta della persona' }])
    .map((c) => c.nome), ['nuovaMappa', 'ultimo', 'segno', 'perChat', 'tipata', 'aCapoWindows', 'insieme'])
  const sparita = { file: 'harness-ui/src/finto.mjs', nome: 'sparita', di: 'sessione', motivo: 'una riga rimasta dopo il codice' }
  assert.deepEqual(righeOrfane(finti, [sparita, { file: 'harness-ui/src/finto.mjs', nome: 'ultimo', di: 'sessione', motivo: 'ultimo valore' }]), [sparita])
  for (const fuori of ['harness-ui/tests/x.mjs', 'harness-ui/frontend/src/x.mjs', 'context-engine/test/x.mjs', 'cli/test/x.ts', 'harness-ui/src/x.ts', 'cli/src/x.mjs'])
    assert.equal(fileDaGuardare(fuori), false, fuori)
  assert.equal(fileDaGuardare('cli\\src\\tui\\x.tsx'), true)
  assert.deepEqual(righeScritteMale([
    { file: 'a', nome: 'x', di: 'forse', motivo: 'un motivo lungo' },
    { file: 'a', nome: 'y', di: 'sessione', motivo: '' },
    { file: 'a', nome: 'z', di: 'sessione', motivo: 'un motivo lungo' },
    { file: 'a', nome: 'z', di: 'durevole', motivo: 'un motivo lungo' },
  ]).map((r) => r.nome), ['x', 'y', 'z'])
})
