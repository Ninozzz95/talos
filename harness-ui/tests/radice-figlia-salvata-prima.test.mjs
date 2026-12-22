// Cura 0.2.9, giro 2 (revisione avversaria, reperto 1): una figlia salvata PRIMA della cura ha la radice nell intestazione e il progetto come fiducia.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import test from 'node:test'
import { creaFiduciaCartelle, opzioniFiduciaPerIlRegistro } from '../src/fiducia-cartelle.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'

const temp = (p) => realpathSync(mkdtempSync(join(tmpdir(), p)))
const pausa = (ms = 80) => new Promise((r) => { setTimeout(r, ms) })
function banco(t, { casa = join(temp('rev029-'), 'nino'), cartellaStore = temp('rev029-store-'), fileFiducia = join(temp('rev029-fid-'), 'f.json') } = {}) {
  mkdirSync(casa, { recursive: true })
  const store = creaFiduciaCartelle({ file: fileFiducia, avvisa: () => {}, casaFn: () => casa })
  const corse = []
  const registro = createSessionRegistry({ cartellaStore, modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    ...opzioniFiduciaPerIlRegistro(store),
    preparaEsecuzioneLiberaFn: (_c, { cartellaId, cartellaLibera, consegna }) => ({ cartella: cartellaLibera ?? (cartellaId === 'progetto' ? join(casa, 'progetto') : null), comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: async (input) => { corse.push(input); const n = corse.length; input.onEvento({ type: 'RunStarted', threadId: `t${n}`, runId: `r${n}` }); return new Promise(() => {}) } })
  t.after(() => registro.chiudi())
  return { casa, cartellaStore, fileFiducia, store, registro, corse, modo: (id) => registro.impostazioniCorrenti(id)?.permessi }
}
function file(d) { return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? file(p) : [p] }) }
function invecchia(cartellaStore, figlia, radice, progetto) {
  let fatti = 0
  for (const f of file(cartellaStore)) {
    const righe = readFileSync(f, 'utf8').split('\n')
    let cambiato = false
    const nuove = righe.map((r) => { try { const o = JSON.parse(r); if (o?.tipo === 'intestazione' && o.sessionId === figlia) { o.cartella = radice; o.cartellaFiducia = progetto; cambiato = true; fatti++; return JSON.stringify(o) } } catch {} return r })
    if (cambiato) writeFileSync(f, nuove.join('\n'))
  }
  return fatti
}
for (const fidato of [true, false]) {
  test(`REV vecchia figlia salvata sulla radice, progetto ${fidato ? 'fidato' : 'mai chiesto'}`, async (t) => {
    const b = banco(t)
    const progetto = join(b.casa, 'progetto'); mkdirSync(progetto)
    if (fidato) await b.store.imposta(progetto, true)
    const { sessionId: madre } = b.registro.avviaLibero({ cartellaId: 'progetto', consegna: 'delega', permessi: 'Full access' })
    await pausa()
    const figlia = (await b.corse[0].onDelega('scrivi', undefined, { modalita: 'modifica' })).childId
    await pausa()
    assert.ok(figlia)
    await b.registro.chiudi()
    const radice = parse(progetto).root
    assert.ok(invecchia(b.cartellaStore, figlia, radice, progetto) >= 1, 'intestazione trovata')
    const b2 = banco(t, { casa: b.casa, cartellaStore: b.cartellaStore, fileFiducia: b.fileFiducia })
    await b2.registro.ripristina()
    await pausa()
    console.log('REV', fidato, 'madre', b2.registro.cartellaDi(madre), 'figlia', b2.modo(figlia), b2.registro.cartellaDi(figlia))
    assert.notEqual(b2.registro.cartellaDi(figlia), radice, 'la figlia vecchia ripristinata non deve lavorare sulla radice che la carta non ha nominato')
  })
}

/* Le strade che partono dalla cartella di partenza (rialzo; il fork legge la stessa cartellaBase) non riportano la vecchia figlia sulla radice. */
test('REV vecchia figlia: abbassata e rialzata resta nel progetto', async (t) => {
  const b = banco(t)
  const progetto = join(b.casa, 'progetto'); mkdirSync(progetto)
  await b.store.imposta(progetto, true)
  const { sessionId: madre } = b.registro.avviaLibero({ cartellaId: 'progetto', consegna: 'delega', permessi: 'Full access' })
  await pausa()
  const figlia = (await b.corse[0].onDelega('scrivi', undefined, { modalita: 'modifica' })).childId
  await pausa()
  await b.registro.chiudi()
  const radice = parse(progetto).root
  assert.ok(invecchia(b.cartellaStore, figlia, radice, progetto) >= 1, 'intestazione trovata')
  const b2 = banco(t, { casa: b.casa, cartellaStore: b.cartellaStore, fileFiducia: b.fileFiducia })
  await b2.registro.ripristina()
  await pausa()
  assert.equal(b2.modo(figlia), 'Full access', 'premessa: progetto fidato, la figlia resta in Accesso pieno')
  assert.equal(b2.registro.cartellaDi(figlia), progetto, 'ripristinata nel progetto')
  await b2.registro.aggiornaImpostazioni(figlia, { permessi: 'Read only' })
  await b2.registro.aggiornaImpostazioni(figlia, { permessi: 'Full access' })
  await pausa(20)
  assert.equal(b2.registro.cartellaDi(figlia), progetto, 'abbassata e rialzata resta nel progetto')
})

/* Al contrario: il disco intero scelto e approvato dalla carta 3-bis resta il disco intero per la madre e per la figlia ripristinate. */
test('REV AL CONTRARIO: il disco intero della carta 3-bis sopravvive al ripristino', async (t) => {
  const b = banco(t)
  const radice = parse(b.casa).root
  const { sessionId: madre } = b.registro.avviaLibero({ cartellaLibera: radice, consegna: 'delega', permessi: 'Full access' })
  await pausa()
  const figlia = (await b.corse[0].onDelega('scrivi', undefined, { modalita: 'modifica' })).childId
  await pausa()
  assert.equal(b.registro.cartellaDi(figlia), radice, 'premessa: la figlia lavora sul disco intero scelto')
  await b.registro.chiudi()
  const b2 = banco(t, { casa: b.casa, cartellaStore: b.cartellaStore, fileFiducia: b.fileFiducia })
  await b2.registro.ripristina()
  await pausa()
  assert.equal(b2.registro.cartellaDi(madre), radice, 'la madre resta sul disco intero scelto')
  assert.equal(b2.registro.cartellaDi(figlia), radice, 'la figlia pure: nessuna cartella di fiducia diversa da stringere')
})

/* Al contrario, per la figlia in una copia (worktree, `fiduciaDellaMadre`): la cartella dell intestazione NON è la radice, quindi resta la sua. */
test('REV AL CONTRARIO: la figlia salvata in una copia del progetto torna nella copia, non nel progetto', async (t) => {
  const b = banco(t)
  const progetto = join(b.casa, 'progetto'); mkdirSync(progetto)
  const copia = join(progetto, '.worktrees', 'f1'); mkdirSync(copia, { recursive: true })
  await b.store.imposta(progetto, true)
  const { sessionId: madre } = b.registro.avviaLibero({ cartellaId: 'progetto', consegna: 'delega', permessi: 'Full access' })
  await pausa()
  const figlia = (await b.corse[0].onDelega('scrivi', undefined, { modalita: 'modifica' })).childId
  await pausa()
  await b.registro.chiudi()
  assert.ok(madre && invecchia(b.cartellaStore, figlia, copia, progetto) >= 1, 'intestazione trovata')
  const b2 = banco(t, { casa: b.casa, cartellaStore: b.cartellaStore, fileFiducia: b.fileFiducia })
  await b2.registro.ripristina()
  await pausa()
  assert.equal(b2.modo(figlia), 'Full access')
  assert.equal(b2.registro.cartellaDi(figlia), copia, 'la copia non è la radice: resta la cartella della figlia')
})
