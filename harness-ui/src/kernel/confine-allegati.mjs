/*
 * Riga 8 (PC 0.2.7), giro di cura 2: il CONFINE degli allegati, la cura di struttura del ROSSO di sicurezza (giudice v3313, scelta A).
 *
 * La cartella comune degli allegati (la radice delle viste `<sessioni>/viste-allegati` e l archivio `<sessioni>/allegati`) è FUORI dallo spazio
 * di lavoro per il nucleo: qualunque posto lì dentro si rifiuta, in ogni livello, Accesso pieno compreso. L unica eccezione è la vista di
 * QUESTA chat. Il posto non si legge dal testo: si misura sul disco.
 *   1. il percorso vero della parte che esiste (`realpathSync.native`: giunzioni, collegamenti, nomi corti 8.3, maiuscole, prefisso `\\?\`),
 *      con la coda che non esiste ancora attaccata dopo (come Codex, `codex-rs/protocol/src/permissions.rs:2329-2349`);
 *   2. il confronto col percorso vero della vista e delle radici, anche loro risolte così;
 *   3. per ogni altra grafia che il punto 1 lascia com è (`\\localhost\C$\…`, `\\127.0.0.1\c$`, un disco di `subst`), l IDENTITÀ del file
 *      (volume e numero del file, `statSync` con bigint) di ogni cartella madre, confrontata con quella della vista e delle radici: lo stesso
 *      posto ha la stessa identità comunque lo si scriva (misurato il 07/12/2026: locale, `\\localhost\C$`, `\\?\UNC\localhost\C$`,
 *      `\\127.0.0.1\C$` danno lo stesso volume:numero).
 * Limite dichiarato, lo stesso del giudice della shell (`scritture-della-shell.mjs`, «NON È UN ISOLAMENTO»): un programma che costruisce il
 *   percorso da sé (`node x.mjs`, `python -c` con una stringa calcolata) non si vede; il confine vero sarebbe la sandbox del sistema.
 */
import { realpathSync, statSync } from 'node:fs'
import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'

const P = process.platform === 'win32' ? path.win32 : path.posix
const normale = (p) => String(p).replace(/\//gu, '\\').replace(/\\+$/u, '').toLowerCase()
const dentroTesto = (p, radice) => { const a = normale(p), b = normale(radice); return b !== '' && (a === b || a.startsWith(`${b}\\`)) }
const senzaPrefissoLungo = (p) => String(p).replace(/^\\\\\?\\UNC\\/iu, '\\\\').replace(/^\\\\[?.]\\(?=[A-Za-z]:)/u, '')

/** Volume e numero del file, o `null` se il posto non esiste (o non si legge). */
function identita(p, memo) {
  const chiave = `id\u0000${p}`
  if (memo.has(chiave)) return memo.get(chiave)
  let id = null
  try { const s = statSync(p, { bigint: true }); id = s.ino === 0n ? null : `${s.dev}:${s.ino}` } catch { id = null }
  memo.set(chiave, id)
  return id
}

/** Il percorso vero: realpath nativo della parte che esiste, più la coda che non c è ancora (un file nuovo, una cartella da creare). */
export function percorsoVero(assoluto, memo = new Map()) {
  const chiave = `vero\u0000${assoluto}`
  if (memo.has(chiave)) return memo.get(chiave)
  let testa = senzaPrefissoLungo(assoluto)
  const coda = []
  let vero = testa
  for (let i = 0; i < 256; i += 1) {
    let r = null
    try { r = realpathSync.native(testa) } catch { r = null }
    if (r !== null) { vero = coda.length ? P.join(senzaPrefissoLungo(r), ...coda) : senzaPrefissoLungo(r); break }
    const sopra = P.dirname(testa)
    if (sopra === testa) break
    coda.unshift(P.basename(testa))
    testa = sopra
  }
  memo.set(chiave, vero)
  return vero
}

/**
 * Il confine di una vista: `{ cartella, radiciProtette }` ⇒ i percorsi veri e le identità, una volta per comando (o per chiamata).
 * Una radice che non esiste ancora vale lo stesso col suo percorso vero (il testo), senza identità.
 */
export function confineDellaVista(vista, memo = new Map()) {
  if (!vista || typeof vista.cartella !== 'string' || vista.cartella === '') return null
  const nostra = percorsoVero(P.resolve(vista.cartella), memo)
  const radici = (Array.isArray(vista.radiciProtette) ? vista.radiciProtette : []).filter((r) => typeof r === 'string' && r !== '').map((r) => percorsoVero(P.resolve(r), memo))
  return { nostra, nostraId: identita(nostra, memo), radici, radiciId: radici.map((r) => identita(r, memo)).filter(Boolean), memo }
}

/**
 * Dove sta un percorso assoluto rispetto al confine: `'nostra'` (la vista di questa chat o dentro), `'altra'` (la cartella comune fuori
 * dalla nostra vista: un altra chat, la radice delle viste, l archivio), `null` (fuori dal confine).
 */
export function luogoNelConfine(assoluto, confine) {
  if (!confine || typeof assoluto !== 'string' || assoluto === '') return null
  const memo = confine.memo ?? new Map()
  const vero = percorsoVero(assoluto, memo)
  if (dentroTesto(vero, confine.nostra)) return 'nostra'
  if (confine.radici.some((r) => dentroTesto(vero, r))) return 'altra'
  /* Un percorso locale sullo stesso disco delle radici è già nella sua forma vera: il confronto del testo basta. Ogni altra grafia (rete
     verso sé stessi, un altro disco che può essere un `subst`, un volume per GUID) si misura con l identità di ogni cartella madre. */
  const disco = /^[A-Za-z]:\\/u.test(vero) ? vero.slice(0, 2).toLowerCase() : null
  if (disco !== null && [confine.nostra, ...confine.radici].every((r) => normale(r).slice(0, 2) === disco)) return null
  if (confine.nostraId === null && confine.radiciId.length === 0) return null
  for (let p = vero, i = 0; i < 256; i += 1) {
    const id = identita(p, memo)
    if (id !== null && id === confine.nostraId) return 'nostra'
    if (id !== null && confine.radiciId.includes(id)) return 'altra'
    const sopra = P.dirname(p)
    if (sopra === p) break
    p = sopra
  }
  return null
}

/*
 * Giro 3 (giudice v3315, punto b; revisore di sicurezza del giro 2, punto 2): l identità del file d archivio di un allegato, per `leggi`.
 * Prima `leggi` voleva un nome solo (`nlink === 1`), e la vista di questa chat (un collegamento fisso, `vista-allegati.mjs`) ne dà due:
 * appena la vista esisteva, ogni `leggi $TALOS_ALLEGATI/x` diceva «non è più il file che la persona ha mandato». Ora: un nome solo, oppure
 * DUE se il secondo è la voce della vista di QUESTA chat (`voce`), provato col volume e il numero del file. Mai un numero di collegamenti
 * accettato alla cieca, mai un collegamento nel progetto o nella vista di un altra chat. Il percorso vero dev essere quello scritto (nessun
 * collegamento sulla strada). `null` = non si legge senza dubbi. Claude Code ignora l accesso dato da un collegamento che porta altrove.
 * Giudice v3320, punto 2: madre e figlie (fork o delegate) hanno ognuna la sua vista dello STESSO file, quindi nlink > 2. `famiglia()`
 * (dall ospite, chiamata solo con più di un nome) dà le voci note delle altre viste della famiglia: si accetta SOLO se i collegamenti noti distinti con lo
 * stesso volume e numero del file, più il file d archivio, sono ESATTAMENTE nlink. Uno sconosciuto in più, o un ospite che non risponde: no.
 */
export async function identitaDellAllegato(percorso, voce = null, famiglia = null) {
  if (typeof percorso !== 'string' || percorso === '') return null
  const chiave = (p) => (process.platform === 'win32' ? p.toLowerCase() : p)
  try {
    const dichiarato = P.resolve(percorso)
    const info = await lstat(dichiarato, { bigint: true })
    if (!info.isFile()) return null
    if (chiave(await realpath(dichiarato)) !== chiave(dichiarato)) return null
    const identita = { percorso: dichiarato, dev: info.dev, ino: info.ino, voce: typeof voce === 'string' && voce !== '' ? voce : null,
      famiglia: typeof famiglia === 'function' ? famiglia : null }
    if (info.nlink === 1n) return identita
    const altre = identita.famiglia ? await identita.famiglia() : []
    const viste = new Set([chiave(dichiarato)])
    let noti = 1n
    for (const v of [identita.voce, ...(Array.isArray(altre) ? altre : [])]) {
      if (typeof v !== 'string' || v === '') continue
      const k = chiave(P.resolve(v))
      if (viste.has(k)) continue
      viste.add(k)
      const l = await lstat(v, { bigint: true }).catch(() => null)
      if (l?.isFile() && l.dev === info.dev && l.ino === info.ino) noti += 1n
    }
    return noti === info.nlink ? identita : null
  } catch {
    return null
  }
}

/** Dopo la lettura: ancora lo stesso file, con le stesse regole (un comando in sottofondo può aver messo un collegamento al suo posto). */
export async function stessoAllegato(identita) {
  if (!identita) return false
  const ora = await identitaDellAllegato(identita.percorso, identita.voce, identita.famiglia)
  return ora !== null && ora.dev === identita.dev && ora.ino === identita.ino
}
