import { defineConfig } from '@playwright/test'
import wow from './playwright.evoluzione-wow.config.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Il progetto OFF riusa la prova di avvio e ricarica del banco WOW.
process.env.TALOS_WOW_SPENTA = '1'
process.env.TALOS_WOW_SCENA = 'gestione'
process.env.TALOS_WOW_PACCHI = process.env.TALOS_PUNTO ?? '67'
process.env.TALOS_WOW_PUBLIC = join(tmpdir(), 'talos-phase1-pacchi67')
const url = porta => 'http://127.0.0.1:' + porta
export default defineConfig({
  ...wow,
  testDir: './tests',
  testMatch: /evoluzione-(schermo-a|wow|carta|versioni|liberta|impostazioni|completamento)\.spec\.mjs$/,
  projects: [
    ...(process.env.TALOS_BOZZETTO_R3 ? [{ name:'bozzetto5', testMatch:/evoluzione-completamento\.spec\.mjs$/ }] : []),
    { name: 'liberta', testMatch: /evoluzione-liberta\.spec\.mjs$/ },
    { name: 'impostazioni', testMatch: /evoluzione-impostazioni\.spec\.mjs$/ },
    { name: 'carta', testMatch: /evoluzione-carta\.spec\.mjs$/ },
    { name: 'versioni', testMatch: /evoluzione-versioni\.spec\.mjs$/ },
    { name: 'schermo', testMatch: /evoluzione-schermo-a\.spec\.mjs$/ },
    { name: 'spenta', testMatch: /evoluzione-wow\.spec\.mjs$/, use: { baseURL: url(5168) } },
  ],
  workers: 1, retries: 0, fullyParallel: false,
  use: { ...wow.use, baseURL: url(5167), headless: true, deviceScaleFactor: 1, locale: 'it-IT',
    timezoneId: 'Europe/Rome', reducedMotion: 'reduce', actionTimeout: 10000,
    launchOptions: { args: ['--disable-background-networking'] } },
})
