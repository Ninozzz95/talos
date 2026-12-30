/* 0.2.10, 22/12: the desktop shell kills the server after 4.5 s, or sooner at the end of the Windows session (desktop/child-bootstrap.mjs),
 * and the chats are saved AFTER Evolution stops. A send that never ends must leave them time: the wait is 1.5 s, not 5, and less when the
 * closing is short. The lines of server.mjs are taken from the file and run as they are; no test here waits for real time. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaPorteDellEvoluzione } from '../src/evoluzione/servizio.mjs'
import { chiaveDelDispositivo } from '../src/evoluzione/firme.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8')
const inizioSpegnimento = server.indexOf('const shutdown = async (')
const spegnimento = server.slice(inizioSpegnimento, server.indexOf("process.once('SIGINT', shutdown)"))

/** The `try { … await evoluzione.ferma?.(…) … } catch …` of the shutdown, up to the line that closes the catch. */
function pezzoDellEvoluzione() {
  assert.ok(inizioSpegnimento > 0)
  const righe = spegnimento.split('\n'), chiamata = righe.findIndex(r => r.includes('await evoluzione.ferma?.('))
  assert.ok(chiamata > 0)
  let da = chiamata
  while (!righe[da].includes('try {')) da -= 1
  let a = chiamata
  while (!righe[a].includes('catch')) a += 1
  if (!righe[a].trimEnd().endsWith('}')) while (righe[a].trim() !== '}') a += 1
  return righe.slice(da, a + 1).join('\n')
}
const spegni = Object.getPrototypeOf(async () => {}).constructor('evoluzione', 'console', 'entroMs', pezzoDellEvoluzione())

for (const [nome, entroMs, tetto] of [['EVC4-7 a normal closing', 9_500, 1_500], ['EVC4-8 a short closing', 3_400, 400]]) {
  test(`${nome}: with a send that never ends, the save of the chats starts after ${tetto} ms`, { timeout: 30_000 }, async t => {
    const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-ev-c4-fine-'))
    let approvata = false, tentate = 0, sblocca = () => {}
    const attesa = new Promise((_, rifiuta) => { sblocca = () => rifiuta(new Error('end of the test')) })
    attesa.catch(() => {})
    const muto = { chiave: chiaveDelDispositivo(generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey), custodia: 'software',
      firma: () => { tentate += 1; return attesa } }
    const firmatore = { stato: () => ({ stato: 'non-scelto', avviso: null, motivo: null, scelte: [], custodia: null, chiaveRegistrata: false }),
      scegli: async () => {}, avvia: async () => {}, firmatore: () => (approvata ? muto : null) }
    const evoluzione = creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => true, firmatore })
    t.after(async () => { sblocca(); await evoluzione.ferma({ attesaMassimaMs: 5_000 }); rimuoviCartellaDiProva(cartellaDati) })
    const ospite = evoluzione.perNucleo.ospiteCreazioniFn
    const contesto = { livelloAccesso: 'su-richiesta', sessionId: 'qui', messaggioDelGiro: () => 'ora', chiediApprovazione: async () => { approvata = true; return true } }
    const p = await ospite({ action: 'propose', intento: 'Server di casa' }, contesto)
    await ospite({ action: 'write', id: p.id, source: 'root = Pagina("Server di casa", [Testo("Stato")])' }, contesto)
    assert.equal((await ospite({ action: 'submit', id: p.id }, contesto)).ok, true)
    const giro = () => new Promise(r => setImmediate(r))
    while (!tentate) await giro()

    // the timers move only with `tick` and `performance.now` stands still; `setImmediate` stays real
    const detto = []
    let finito = false
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const adesso = t.mock.method(performance, 'now', () => 0)
    spegni(evoluzione, { error: (...a) => detto.push(a.join(' ')) }, entroMs).then(() => { finito = true })
    await giro()
    t.mock.timers.tick(tetto - 1)
    await giro()
    const unMsPrima = finito
    t.mock.timers.tick(1)
    await giro()
    const allaScadenza = finito
    t.mock.timers.reset()
    adesso.mock.restore()
    assert.deepEqual([unMsPrima, allaScadenza], [false, true], `waited for ${tetto} ms, no less and no more`)
    assert.match(detto.join('\n'), new RegExp(`1 invii ancora in corso dopo ${tetto} ms`, 'u'), 'the log says the wait really given')
  })
}

test('EVC4-9 the wait given to Evolution: 1,500 ms at most, 3 s of the closing are left to the chats, never below zero', async () => {
  const dati = []
  for (const entroMs of [9_500, 4_500, 4_499, 3_400, 3_000, 1_000]) {
    await spegni({ ferma: async ({ attesaMassimaMs }) => { dati.push([entroMs, attesaMassimaMs]); return { scaduta: false, rimasti: 0 } } }, console, entroMs)
  }
  assert.deepEqual(dati, [[9_500, 1_500], [4_500, 1_500], [4_499, 1_499], [3_400, 400], [3_000, 0], [1_000, 0]])
  assert.ok(spegnimento.indexOf('sessionRegistry.chiudi(') > spegnimento.indexOf('await evoluzione.ferma?.('), 'the chats are saved after this wait')
})
