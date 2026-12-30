// Preload esclusivo del figlio di evoluzione-live. Nessun accesso a chiavi o intestazioni.
import { pathToFileURL } from 'node:url'
import { isMainThread } from 'node:worker_threads'
import { creaLimite } from './evoluzione-limiti.mjs'

const secco = process.env.EV1_PROVA_A_SECCO === '1'
const avvisa = stato => process.send({ tipo: 'ev1-stato', stato })
const banco = creaLimite(globalThis.fetch, avvisa)
globalThis.fetch = secco || !isMainThread ? async () => { throw new Error('Offline') } : banco.fetch

if (isMainThread) {
  const radice = pathToFileURL(process.argv[1])
  if (process.env.TALOS_HARNESS_UI_KEYRING_SCOPE === 'desktop') {
    const { serverDelPacchetto } = await import(new URL('./src/adattatore-keyring.mjs', radice))
    if (!serverDelPacchetto()) throw new Error('Installed server required')
  }
  if (!secco) {
    const { registraPorteEvoluzione } = await import(new URL('./src/porta-evoluzione.mjs', radice))
    const { _porteConLaCostante } = await import(new URL('./src/evoluzione/interruttore.mjs', radice))
    registraPorteEvoluzione(await _porteConLaCostante(true, { acceso: () => true, env: process.env }))
    process.on('message', m => {
      if (m?.tipo === 'inizia' || m?.tipo === 'fine')
        process.send({ tipo: 'ev1-risposta', stato: banco[m.tipo](m.voce) })
    })
  }
}
