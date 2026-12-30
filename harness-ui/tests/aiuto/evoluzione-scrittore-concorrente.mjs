// Another TALOS process that writes to the same Evolution data folder in a tight loop.
// Usage: node evoluzione-scrittore-concorrente.mjs <storia|registro> <data folder> <count> <creation id> [patience ms]
// Prints one JSON line: { ok, cambiato, altro, errori }. A write that fails is refused to its writer with an error, never lost in
// silence: `errori` says which one. The patience for the lock is wide because six writers take turns on it: with the default 20 s a
// loaded computer ends it ("database is locked"), and the test would measure the computer and not the lines.
import { creaMagazzino } from '../../src/evoluzione/magazzino.mjs'
import { creaRegistro } from '../../src/evoluzione/registro.mjs'

const [modo, cartellaDati, quante, id, pazienza] = process.argv.slice(2)
const attesaLockMs = Number(pazienza ?? 120_000)
const conto = { ok: 0, cambiato: 0, altro: 0, errori: [] }
const scrivi = modo === 'storia'
  ? (() => { const m = creaMagazzino({ cartellaDati, attesaLockMs }); return async () => await m.segnaBuona(id, 1) })()
  : (() => { const r = creaRegistro({ cartellaDati, attesaLockMs }); return async (i) => await r.aggiungi({ tipo: 'prova', idCreazione: id, i }) })()
for (let i = 0; i < Number(quante); i++) {
  try { await scrivi(i); conto.ok++ } catch (e) {
    if (e?.code === 'VERSIONE_CAMBIATA') conto.cambiato++
    else { conto.altro++; conto.errori.push(`write ${i}: ${e?.code ?? e?.name} ${e?.message}`) }
  }
}
process.stdout.write(JSON.stringify(conto) + '\n')
