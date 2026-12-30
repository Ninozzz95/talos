/**
 * EV1-WOW-01: la e2e del «momento wow» di Evolution, da sola (un server suo con Evolution accesa SOLO qui e il modello finto a copione).
 * Porta 5160; frontend costruito a parte in `<tmp>/talos-phase1-ev1wow` (`buildProduction({ outputDir })`, prima della corsa).
 * Senza testa, un lavoratore, 390, 1024, 1280 e 1440, temi chiaro e scuro.
 */
import { defineConfig } from '@playwright/test'
import { lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const QUI = path.dirname(fileURLToPath(import.meta.url))
const PORTA = process.env.TALOS_WOW_PORTA ?? '5160'
if (!/^516[0-9]$/u.test(PORTA)) throw new Error('Porta WOW fuori intervallo')
const GETTONE = `wow${'d'.repeat(41)}`
const FINESTRA = 'a1'.repeat(32)
// Solo chi ha creato la cartella la toglie. Su Windows Playwright termina il server senza SIGTERM.
if (process.env.TEST_WORKER_INDEX === undefined || !process.send || process.env.TALOS_WOW_OWNER !== String(process.ppid)) {
  const radice = mkdtempSync(path.join(realpathSync(tmpdir()), 'talos-ev1wow-'))
  const originale = lstatSync(radice)
  process.env.TALOS_WOW_OWNER = String(process.pid)
  process.env.TALOS_WOW_RADICE = radice
  process.once('exit', () => {
    const corrente = lstatSync(radice, { throwIfNoEntry: false })
    if (!corrente) return
    if (!corrente.isDirectory() || corrente.isSymbolicLink() || realpathSync(radice) !== radice ||
        originale.dev !== corrente.dev || originale.ino !== corrente.ino) throw new Error('Cartella WOW sostituita')
    rmSync(radice, { recursive: true, maxRetries: 10, retryDelay: 100 })
  })
}
process.env.TALOS_WOW_REGISTRO = path.join(process.env.TALOS_WOW_RADICE, 'registro-azioni.txt')
process.env.TALOS_WOW_FINESTRA = FINESTRA
process.env.TALOS_WOW_PORTA = PORTA
process.env.TALOS_WOW_GETTONE = GETTONE
process.env.TALOS_WOW_PUBLIC = path.join(tmpdir(), 'talos-phase1-ev1wow')
const baseURL = `http://127.0.0.1:${PORTA}`

export default defineConfig({
  testDir: './tests/browser',
  testMatch: /evoluzione-wow\.spec\.mjs$/,
  outputDir: path.join(process.env.TALOS_WOW_RADICE, 'risultati'),
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [['list']],
  globalSetup: path.join(QUI, '../tests/aiuto/server-evoluzione-wow.mjs'),
  use: {
    baseURL,
    headless: true,
    extraHTTPHeaders: { 'x-talos-finestra-pc': FINESTRA },
    storageState: { cookies: [{ name: 'talos_token', value: GETTONE, domain: '127.0.0.1', path: '/', httpOnly: true, secure: false, sameSite: 'Strict', expires: -1 }],
      origins: [{ origin: baseURL, localStorage: [
        { name: 'talos.harness.desktop.barra.gruppi.v1', value: '{"lavoro":true}' },
        { name: 'talos.harness.desktop.settings.copy.v1', value: String(Number.MAX_SAFE_INTEGER) },
      ] }] },
    screenshot: 'off',
  },
})
