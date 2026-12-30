/*
 * SEGNALAZIONI, lotto N1 (riga 86; FORMA-SEGNALAZIONI-86.md §6 e §8, prove 11-12).
 *   11. I campi che il nucleo mette nell indirizzo (`CAMPI_DEL_MODELLO`) esistono nei TRE modelli .github/ISSUE_TEMPLATE/<prodotto>.yml,
 *       e diagnostica ed estratto sono `render: text` (un blocco di codice: niente link, menzioni, immagini).
 *   12. CLI e telefono non importano harness-ui/src: hanno una copia GENERATA del nucleo (e delle forme di segreto che importa). La copia
 *       deve essere il sorgente byte per byte, dopo l intestazione con l impronta. Una copia diversa dall originale fa diventare rossa la prova:
 *       chi cambia il nucleo rigenera con `node harness-ui/scripts/genera-copie-segnalazione.mjs` nello stesso commit.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { PRODOTTI, CAMPI_DEL_MODELLO, modelloDelProdotto } from '../src/segnalazione-comune.mjs'
import { COPIE, COPIE_FRONTEND, SORGENTI, intestazione } from '../scripts/genera-copie-segnalazione.mjs'
import { telefonoSegueUnPcVecchio } from './aiuto/documenti-pubblici.mjs'

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const leggi = (rel) => readFileSync(path.join(RADICE, rel), 'utf8').replace(/\r\n/gu, '\n')

/* i blocchi del corpo di un modello: ognuno da «  - type:» al successivo */
const blocchi = (yml) => yml.split(/^ {2}- type: /mu).slice(1)
const blocco = (yml, id) => blocchi(yml).find((b) => new RegExp(`^\\s+id: ${id}$`, 'mu').test(b))

test('SEGN-N1-11 — i campi del nucleo esistono nei tre modelli GitHub; diagnostica ed estratto sono render: text', () => {
  assert.deepEqual([...PRODOTTI], ['desktop', 'cli', 'mobile'])
  for (const prodotto of PRODOTTI) {
    const rel = `.github/ISSUE_TEMPLATE/${modelloDelProdotto(prodotto)}`
    assert.ok(existsSync(path.join(RADICE, rel)), `manca ${rel}`)
    const yml = leggi(rel)
    assert.match(yml, new RegExp(`^labels: \\[${prodotto}\\]$`, 'mu'), `${rel}: etichetta`)
    assert.match(yml, /^title: "\[Bug\] "$/mu, `${rel}: titolo`)
    for (const campo of Object.values(CAMPI_DEL_MODELLO)) {
      const b = blocco(yml, campo)
      assert.ok(b, `${rel}: manca il campo ${campo}`)
      assert.match(b, /^textarea\n/u, `${rel}: ${campo} non è un textarea`)
    }
    /* cura 3: l estratto non esiste piu nel nucleo; resta solo la diagnostica in render: text */
    assert.match(blocco(yml, CAMPI_DEL_MODELLO.diagnostica), /^\s+render: text$/mu, `${rel}: diagnostica senza render: text`)
    assert.doesNotMatch(blocco(yml, CAMPI_DEL_MODELLO.descrizione), /render:/u, `${rel}: la descrizione resta markdown`)
    /* il campo estratto del modello GitHub, se resta, non e obbligatorio e il nucleo non lo riempie piu */
    if (blocco(yml, 'estratto')) assert.match(blocco(yml, 'estratto'), /required: false/u, `${rel}: l estratto non è obbligatorio`)
    assert.equal(Object.values(CAMPI_DEL_MODELLO).includes('estratto'), false)
  }
})

/* Public export of the PC before the phone release: mobile/ is still the older phone, whose copies belong to an older PC.
   Same rule as DOC-02 and C029-CURA-6: the phone copies wait and are named, every other copy is always checked. */
const copieDaControllare = (t) => {
  if (!telefonoSegueUnPcVecchio(RADICE)) return COPIE
  const inAttesa = COPIE.filter((c) => c.cartella.startsWith('mobile/'))
  t.diagnostic(`not checked here, the published phone still follows an older PC: ${inAttesa.map((c) => c.cartella).join(', ')}`)
  const resto = COPIE.filter((c) => !inAttesa.includes(c))
  assert.deepEqual(resto.map((c) => c.cartella), ['cli/src/report'], 'the CLI copy is always checked')
  return resto
}

/* copie rigenerate nella candidata 0.2.9 dopo l unione della riga 86 (giudice 17/12 10:36): il TODO è tolto, la prova vale */
test('SEGN-N1-12 — le copie per CLI e telefono sono il sorgente byte per byte, con l impronta giusta', (t) => {
  assert.deepEqual([...SORGENTI], ['harness-ui/src/segnalazione-comune.mjs', 'harness-ui/src/forme-di-segreto.mjs', 'harness-ui/src/segreti-viste.mjs'])
  assert.deepEqual(COPIE.map((c) => c.cartella), ['cli/src/report', 'mobile/src/lib/report'])
  for (const { cartella } of copieDaControllare(t)) {
    for (const sorgente of SORGENTI) {
      const nome = path.basename(sorgente)
      const rel = `${cartella}/${nome}`
      assert.ok(existsSync(path.join(RADICE, rel)), `manca la copia ${rel}`)
      const originale = leggi(sorgente)
      const copia = leggi(rel)
      const impronta = createHash('sha256').update(originale).digest('hex')
      const [prima, ...resto] = copia.split('\n')
      assert.ok(prima.includes(`sha256:${impronta}`), `${rel}: impronta vecchia, rigenera la copia`)
      assert.equal(prima + '\n', intestazione(sorgente, impronta))
      assert.equal(resto.join('\n'), originale, `${rel}: la copia è diversa da ${sorgente}`)
    }
  }
})

/* 27/12/2026: ogni riferimento a un altro modulo, nell ordine: `import … from`, `export … from`, `import './x'`, `import(…)` (anche senza un percorso scritto) */
const riferimenti = (testo) => [...testo.matchAll(/\bfrom\s*(['"])([^'"\n]+)\1|\bimport\s*(['"])([^'"\n]+)\3|\bimport\s*\(([^)]*)/gu)]
  .map((m) => m[2] ?? m[4] ?? m[5].trim().replace(/^['"`]|['"`]$/gu, ''))

test('SEGN-N1-12b — le copie restano pure: nessun import di node:, nessuna rete, solo le forme copiate accanto', (t) => {
  assert.deepEqual(riferimenti("import {\n  a,\n} from './1.mjs'\nexport { b } from \"./2.mjs\"\nexport * from './3.mjs'\nimport './4.mjs'\nawait import('./5.mjs')\nimport(nome)"),
    ['./1.mjs', './2.mjs', './3.mjs', './4.mjs', './5.mjs', 'nome'], 'il controllo vede ogni forma di import')
  for (const { cartella } of copieDaControllare(t)) {
    const nucleo = leggi(`${cartella}/segnalazione-comune.mjs`)
    const importi = [...nucleo.matchAll(/^import .* from '([^']+)';?$/gmu)].map((m) => m[1])
    assert.deepEqual(importi, ['./forme-di-segreto.mjs'], `${cartella}: import ${importi}`)
    const forme = leggi(`${cartella}/forme-di-segreto.mjs`)
    const viste = leggi(`${cartella}/segreti-viste.mjs`)
    assert.deepEqual(riferimenti(forme), ['./segreti-viste.mjs'], `${cartella}: le forme importano solo le viste`)
    assert.deepEqual(riferimenti(viste), [], `${cartella}: le viste non importano niente`)
    for (const testo of [nucleo, forme, viste]) assert.doesNotMatch(testo, /\bfetch\(|XMLHttpRequest|from 'node:/u)
  }
})

/* R3 (19/12): il frontend del PC copre il comando dei Processi con la STESSA regola, da una copia generata (i banchi esbuild non escono dal frontend) */
test('SEGN-N1-12c — le copie del frontend sono il sorgente byte per byte, e il frontend importa solo loro', () => {
  assert.deepEqual(COPIE_FRONTEND.map((c) => `${c.cartella}/${path.basename(c.sorgente)}`), ['harness-ui/frontend/src/condivisi/forme-di-segreto.mjs', 'harness-ui/frontend/src/condivisi/segreti-viste.mjs', 'harness-ui/frontend/src/condivisi/sfondo-per-lo-schermo.mjs', 'harness-ui/frontend/src/condivisi/volo-del-cursore.mjs', 'harness-ui/frontend/src/condivisi/percorsi-segreti.mjs', 'harness-ui/frontend/src/condivisi/risultato-per-lo-schermo.mjs']) // owner 19/12; 0.2.10: i risultati degli attrezzi coperti: volo corto, una durata sola
  for (const { sorgente, cartella } of COPIE_FRONTEND) {
    const rel = `${cartella}/${path.basename(sorgente)}`
    const originale = leggi(sorgente)
    const [prima, ...resto] = leggi(rel).split('\n')
    assert.equal(prima + '\n', intestazione(sorgente, createHash('sha256').update(originale).digest('hex')), `${rel}: impronta vecchia, rigenera la copia`)
    assert.equal(resto.join('\n'), originale, `${rel}: la copia è diversa da ${sorgente}`)
  }
  for (const rel of ['harness-ui/frontend/src/components/inspector.js', 'harness-ui/frontend/src/components/trascrizione-corsa.js', 'harness-ui/frontend/src/components/coda-messaggi.js', 'harness-ui/frontend/src/legacy/app.js']) {
    assert.doesNotMatch(leggi(rel), /from '(\.\.\/)+src\/(forme-di-segreto|segreti-viste|sfondo-per-lo-schermo|percorsi-segreti|risultato-per-lo-schermo)\.mjs'/u, `${rel}: importa il sorgente del server invece della copia`)
  }
})
