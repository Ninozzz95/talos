#!/usr/bin/env node
/*
 * SEGNALAZIONI, lotto N1 (riga 86; FORMA-SEGNALAZIONI-86.md §6). CLI e telefono non importano harness-ui/src: questo script scrive le
 *   loro COPIE del nucleo comune (e delle forme di segreto che il nucleo importa), byte per byte, con in testa l impronta del sorgente.
 *   La prova harness-ui/tests/segnalazione-copie.test.mjs diventa rossa se una copia differisce dal sorgente.
 * Uso:  node harness-ui/scripts/genera-copie-segnalazione.mjs           → riscrive le copie
 *       node harness-ui/scripts/genera-copie-segnalazione.mjs --check   → esce con 1 se una copia è vecchia (non scrive niente)
 * Chi cambia harness-ui/src/segnalazione-comune.mjs, forme-di-segreto.mjs, segreti-viste.mjs o sfondo-per-lo-schermo.mjs rigenera nello stesso commit e lo dice a CLI e telefono.
 *   Il frontend del PC riceve la copia delle forme, di segreti-viste.mjs (che le forme importano) e di sfondo-per-lo-schermo.mjs (COPIE_FRONTEND), con la stessa intestazione.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const SORGENTI = Object.freeze(['harness-ui/src/segnalazione-comune.mjs', 'harness-ui/src/forme-di-segreto.mjs', 'harness-ui/src/segreti-viste.mjs'])
export const COPIE = Object.freeze([
  Object.freeze({ prodotto: 'cli', cartella: 'cli/src/report' }),
  Object.freeze({ prodotto: 'mobile', cartella: 'mobile/src/lib/report' }),
])
/* R3 (19/12): il frontend del PC ha la sua copia delle forme e della maschera dei sottofondi. I banchi esbuild del frontend non escono dalla sua cartella,
   e il pannello Processi (inspector.js) sta nel loro pacchetto: la regola resta una, generata da qui.
   Owner 19/12 (volo corto): anche la durata del volo del cursore, letta dal ciclo e dal segno. */
export const COPIE_FRONTEND = Object.freeze(['harness-ui/src/forme-di-segreto.mjs', 'harness-ui/src/segreti-viste.mjs', 'harness-ui/src/sfondo-per-lo-schermo.mjs', 'harness-ui/src/computer-use/volo-del-cursore.mjs', 'harness-ui/src/percorsi-segreti.mjs', 'harness-ui/src/risultato-per-lo-schermo.mjs']
  .map((sorgente) => Object.freeze({ sorgente, cartella: 'harness-ui/frontend/src/condivisi' })))

/** La prima riga di ogni copia: da dove viene, che non si modifica a mano, l impronta del sorgente. */
export const intestazione = (sorgente, impronta) =>
  `/* GENERATED from ${sorgente} by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:${impronta} */\n`

const leggi = (rel) => readFileSync(path.join(RADICE, rel), 'utf8').replace(/\r\n/gu, '\n')

/** Le copie attese: [{ rel, testo }]. */
export function copieAttese() {
  const fuori = []
  for (const sorgente of SORGENTI) {
    const originale = leggi(sorgente)
    const impronta = createHash('sha256').update(originale).digest('hex')
    for (const { cartella } of COPIE) fuori.push({ rel: `${cartella}/${path.basename(sorgente)}`, testo: intestazione(sorgente, impronta) + originale })
  }
  for (const { sorgente, cartella } of COPIE_FRONTEND) {
    const originale = leggi(sorgente)
    fuori.push({ rel: `${cartella}/${path.basename(sorgente)}`, testo: intestazione(sorgente, createHash('sha256').update(originale).digest('hex')) + originale })
  }
  return fuori
}

function principale(argomenti) {
  const solo = argomenti.includes('--check')
  const vecchie = []
  for (const { rel, testo } of copieAttese()) {
    const assoluto = path.join(RADICE, rel)
    const ora = existsSync(assoluto) ? readFileSync(assoluto, 'utf8').replace(/\r\n/gu, '\n') : null
    if (ora === testo) continue
    vecchie.push(rel)
    if (!solo) { mkdirSync(path.dirname(assoluto), { recursive: true }); writeFileSync(assoluto, testo) }
  }
  if (solo && vecchie.length) { console.error(`stale copies: ${vecchie.join(', ')}`); return 1 }
  console.log(vecchie.length ? `${solo ? 'stale' : 'written'}: ${vecchie.join(', ')}` : 'copies up to date')
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = principale(process.argv.slice(2))
