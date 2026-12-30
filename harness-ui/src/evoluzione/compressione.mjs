// MIG-DISCO-01. Il nome continua a identificare i byte originali.
// .v1.gz usa gzip Node con limite di espansione fisso, indipendente dalla quota.
import { createHash, randomBytes } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, lstatSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { TETTI } from './tetti.mjs'

const MAX = TETTI.caratteriDiRisorsa
const integra = (byte, imp) => 'sha256:' + createHash('sha256').update(byte).digest('hex') === imp
const corrotto = () => { throw Object.assign(new Error('Archivio non integro'), { code: 'improntaDiversa' }) }

export function verificaArchivio(gz, imp, massimo = MAX) {
  if (!Number.isSafeInteger(massimo) || massimo <= 0 || massimo > MAX || gz.length > MAX) corrotto()
  const byte = gunzipSync(gz, { maxOutputLength: massimo })
  if (!integra(byte, imp)) corrotto()
  return byte
}
export function leggiOggettoCompresso(file, imp) {
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > MAX) corrotto()
  return verificaArchivio(readFileSync(file), imp)
}

export function pubblicaOggetto(file, byte, verifica) {
  const dir = dirname(file)
  const tmp = join(dir, '.tmp-' + process.pid + '-' + randomBytes(12).toString('hex'))
  try {
    writeFileSync(tmp, byte, { flag: 'wx', flush: true })
    verifica(tmp)
    renameSync(tmp, file)
    // Su Windows fsync sulle cartelle non è disponibile.
    if (process.platform !== 'win32') {
      const fd = openSync(dir, 'r')
      try { fsyncSync(fd) } finally { closeSync(fd) }
    }
  } finally { rmSync(tmp, { force: true }) }
}

export function comprimiOggetto(file, imp) {
  if (!existsSync(file)) return false
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > MAX) return false
  const byte = readFileSync(file)
  if (!integra(byte, imp)) corrotto()
  const gz = gzipSync(byte)
  if (gz.length >= byte.length) return false
  const archivio = file + '.v1.gz'
  pubblicaOggetto(archivio, gz, tmp => leggiOggettoCompresso(tmp, imp))
  // Fino alla verifica della copia pubblicata rimane leggibile la prima.
  leggiOggettoCompresso(archivio, imp)
  unlinkSync(file)
  return true
}

export function ripristinaOggetti(archivi, fileDi, prenota) {
  let crescita = 0
  for (const [imp, peso] of archivi) {
    const file = fileDi(imp)
    const byte = leggiOggettoCompresso(file + '.v1.gz', imp)
    crescita += byte.length - peso - (existsSync(file) ? lstatSync(file).size : 0)
  }
  prenota(crescita)
  for (const imp of archivi.keys()) {
    const file = fileDi(imp)
    const byte = leggiOggettoCompresso(file + '.v1.gz', imp)
    pubblicaOggetto(file, byte, tmp => { if (!integra(readFileSync(tmp), imp)) corrotto() })
    if (!integra(readFileSync(file), imp)) corrotto()
    unlinkSync(file + '.v1.gz')
  }
  return archivi.size
}

// Un solo insieme globale di esclusioni evita di comprimere una copia usata
// anche da un'altra creazione, da una prova o da una superficie secondaria.
export function selezionaOggettiComprimibili(storie, soglia) {
  const candidati = new Set(), protetti = new Set()
  for (const { p, voci, eventi, oggetti } of storie) {
    const riservate = new Set([1, p.attiva, p.ultimaBuona, ...p.quarantena])
    const attivazioni = voci.filter(v => v.tipo === 'attiva')
    const ultima = attivazioni.at(-1)
    if (ultima) {
      riservate.add(ultima.da)
      riservate.add(attivazioni.at(-2)?.versione)
    }
    const attese = new Set()
    for (const { evento: e } of eventi) {
      if (['creazione.inAttesa', 'creazione.controllata', 'creazione.approvazioneFallita'].includes(e.tipo)) attese.add(e.versione)
      if (['creazione.attivata', 'creazione.scartata', 'creazione.quarantena'].includes(e.tipo)) attese.delete(e.versione)
      if (/evidenz|prova|recupero/iu.test(e.tipo) || e.evidenze || e.evidenza || e.prove || e.riferimenti) {
        riservate.add(e.versione)
        for (const imp of JSON.stringify(e).match(/sha256:[0-9a-f]{64}/gu) ?? []) protetti.add(imp)
      }
    }
    // La v1 resta fra le cinquanta in chiaro anche quando invecchia.
    const quanti = Math.max(0, p.versioni.length - soglia)
    const vecchie = new Set(p.versioni.filter(v => v.versione !== 1).slice(0, quanti))
    for (const [voce, riferimenti] of oggetti) {
      const { versione } = voce
      const insieme = vecchie.has(voce) && !riservate.has(versione) && !attese.has(versione) ? candidati : protetti
      for (const imp of riferimenti) insieme.add(imp)
    }
  }
  return [...candidati].filter(imp => !protetti.has(imp))
}
