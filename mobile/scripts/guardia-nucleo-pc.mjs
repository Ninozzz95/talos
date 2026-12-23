#!/usr/bin/env node
// ⛔ Riga 28 (giudice 18/11 11:48, decisione 402): il telefono esce solo col nucleo del PC uscito, byte per byte. Confronta le impronte
// dei file comuni (harness-ui/scripts/cancello/nucleo-condiviso.json) fra il telefono e il commit scritto in UN posto solo,
// mobile/nucleo-del-pc-uscito.json. La colonna «cli» prende anch'essa il PC: le eccezioni della CLI non scusano il telefono.
// Uso:  node mobile/scripts/guardia-nucleo-pc.mjs [--telefono git:HEAD|cartella] [--riferimento <json>]
// «pubblico» è lo stesso PC uscito come sta nel deposito pubblico, dove la release del telefono gira e il commit privato
// non c'è: stesso nucleo, provato da GN-07. Vale il primo dei due presente nel deposito; nessuno dei due ⇒ 2.
// Finché il PC non è nel deposito pubblico, al posto di «pubblico» c'è «pubblicoInAttesa» (un testo, mai un commit inventato):
// uno solo dei due, obbligatorio. In attesa la guardia passa solo dove c'è il commit privato; nel deposito pubblico esce 2 (GN-10).
// La guardia non scarica niente: legge solo i commit già presenti nel deposito.
// Esce: 0 uguale · 1 file diversi o assenti · 2 riferimento sbagliato o commit del PC non presente nel deposito.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DEPOSITO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const RIFERIMENTO = join(DEPOSITO, 'mobile', 'nucleo-del-pc-uscito.json')

export function leggiRiferimento(testo) {
  const r = JSON.parse(testo)
  if (r?.schema !== 'talos.nucleo-del-pc-uscito.v1' || !/^[0-9a-f]{40}$/u.test(r.commit ?? '')) throw Error('riferimento non valido: serve lo schema talos.nucleo-del-pc-uscito.v1 e «commit» intero (40 cifre esadecimali)')
  if (r.pubblico !== undefined && !/^[0-9a-f]{40}$/u.test(r.pubblico)) throw Error('riferimento non valido: «pubblico» va scritto intero (40 cifre esadecimali)')
  const inAttesa = typeof r.pubblicoInAttesa === 'string' && r.pubblicoInAttesa.trim() !== ''
  if (r.pubblicoInAttesa !== undefined && !inAttesa) throw Error('riferimento non valido: «pubblicoInAttesa» è un testo non vuoto che dice perché il commit pubblico manca')
  if ((r.pubblico !== undefined) === inAttesa) throw Error('riferimento non valido: serve uno solo fra «pubblico» (il commit pubblico intero) e «pubblicoInAttesa» (il PC non è ancora uscito)')
  return r
}

export function commitPresente(deposito, commit) {
  return spawnSync('git', ['-C', deposito, 'cat-file', '-e', `${commit}^{commit}`]).status === 0
}

export function guardia({ telefono = 'git:HEAD', riferimento = RIFERIMENTO, deposito = DEPOSITO } = {}) {
  let pc
  try {
    const r = leggiRiferimento(readFileSync(riferimento, 'utf8'))
    const candidati = [r.commit, r.pubblico].filter(Boolean)
    const trovato = candidati.find((c) => commitPresente(deposito, c))
    if (!trovato) {
      const attesa = r.pubblicoInAttesa ? ` · commit pubblico del PC ${r.pc ?? ''} ancora in attesa: ${r.pubblicoInAttesa}` : ''
      return { codice: 2, testo: `⛔ il commit del PC uscito non è in questo deposito: cercati ${candidati.map((c) => c.slice(0, 9)).join(' e ')}${attesa}` }
    }
    pc = `git:${trovato}`
  } catch (e) { return { codice: 2, testo: `⛔ ${e.message}` } }
  const cancello = join(deposito, 'harness-ui', 'scripts', 'cancello', 'impronte-nucleo.mjs')
  const e = spawnSync(process.execPath, [cancello, '--pc', pc, '--cli', pc, '--telefono', telefono, '--deposito', deposito], { encoding: 'utf8' })
  return { codice: e.status ?? 2, testo: `${e.stdout ?? ''}${e.stderr ?? ''}`.trim() }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const a = process.argv.slice(2)
  const o = {}
  for (let i = 0; i < a.length; i += 2) if (['--telefono', '--riferimento'].includes(a[i]) && a[i + 1]) o[a[i].slice(2)] = a[i + 1]; else { console.error('uso: guardia-nucleo-pc.mjs [--telefono git:HEAD|cartella] [--riferimento <json>]'); process.exit(2) }
  const { codice, testo } = guardia(o)
  if (codice) console.error(`${testo}\n⛔ il nucleo del telefono non è quello del PC uscito: niente uscita.`); else console.log(testo)
  process.exitCode = codice
}
