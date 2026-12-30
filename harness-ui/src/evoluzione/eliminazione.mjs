// @ts-check
/**
 * The files of a creation the person deleted. The `creazione.eliminata` row in the register is the decision; the files follow it, and
 * may be interrupted at any point: the same list can be walked again, so the next start finishes the job by itself.
 * Nothing here ever chooses what to delete: only ids with that row, only objects no other creation names.
 */
import { existsSync, lstatSync, rmSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

/** @typedef {{ evento: { tipo?: string, versione?: number, impronta?: string } }} Riga */
/** @typedef {{ perId: Map<string, Riga[]>, troncata?: boolean }} Fotografia */
/** @typedef {{ versione: number, manifesto: string, documento: string | null }} Versione */
/** @typedef {{ voci: unknown[], troncata: boolean, scartate: number }} Storia */
/**
 * @typedef {object} Magazzino
 * @property {string} cartella
 * @property {(id: string) => Storia} storia
 * @property {(id: string, storia?: Storia) => { versioni: Versione[] }} puntatori
 * @property {(impronta: string) => Promise<void>} [rimuoviOggetto]
 */

/** @param {Fotografia | null | undefined} foto @returns {Set<string>} the ids the register calls deleted, and no other */
export const idEliminati = foto => new Set([...foto?.perId ?? []]
  .filter(([, righe]) => righe.some(r => r.evento.tipo === 'creazione.eliminata')).map(([id]) => id))

/** One line for whoever reads the log: which creation, and why its files are still there. @param {string} id @param {unknown} motivo */
export function segnaDaRipulire(id, motivo) {
  console.error(`[evoluzione] creazione eliminata, file ancora da ripulire: ${id} (${motivo instanceof Error ? motivo.message : motivo})`)
}

/**
 * Objects first, the history last: the history is the list, so an interruption at any point leaves a list to walk again.
 * An object another creation names stays; any other refusal stops here. @param {Magazzino} magazzino @param {string} id @param {Iterable<string>} impronte
 */
export async function togliFile(magazzino, id, impronte) {
  for (const imp of impronte) {
    if (!magazzino.rimuoviOggetto) { unlinkSync(join(magazzino.cartella, 'oggetti', imp.replace(':', '-'))); continue }
    try { await magazzino.rimuoviOggetto(imp) } catch (e) {
      if (/** @type {{ code?: string }} */ (e)?.code !== 'versioneProtetta') throw e
    }
  }
  rmSync(join(magazzino.cartella, 'creazioni', id, 'storia.jsonl'), { force: true })
}

/** @param {string} motivo @returns {never} */
const incerto = motivo => { throw new Error(motivo) }

/**
 * What is still to delete for `id`: null when nothing is left. Throws when it is not certain, and then nothing is deleted.
 * @param {Magazzino} magazzino @param {Fotografia} foto @param {string} id @returns {string[] | null}
 */
function daTogliere(magazzino, foto, id) {
  const oggetti = join(magazzino.cartella, 'oggetti')
  const suoi = join(magazzino.cartella, 'creazioni', id)
  const resta = (/** @type {string} */ imp) => ['', '.v1.gz'].some(fine => existsSync(join(oggetti, imp.replace(':', '-') + fine)))
  const righe = foto.perId.get(id) ?? []
  if (!existsSync(join(suoi, 'storia.jsonl'))) {
    // The history goes last: without it the job is over, unless its manifests (named by the register) are still here.
    if (righe.some(r => r.evento.impronta && resta(r.evento.impronta))) incerto('la sua storia non c’è più')
    return null
  }
  // A junction in place of a folder is never followed, as in the first pass.
  for (const cartella of [join(magazzino.cartella, 'creazioni'), oggetti, suoi]) if (!lstatSync(cartella).isDirectory()) incerto('cartella non sua')
  const storia = magazzino.storia(id)
  const { versioni } = magazzino.puntatori(id, storia)
  if (storia.troncata || storia.scartate || !versioni.length) incerto('la sua storia non si legge intera')
  // Another creation whose history lost a version could name these objects and nobody would know. The broken ones are refused by `rimuoviOggetto`.
  const eliminati = idEliminati(foto)
  for (const [altra, sue] of foto.perId) {
    if (eliminati.has(altra)) continue
    const sueVersioni = new Set(magazzino.puntatori(altra).versioni.map(v => v.versione))
    if (sue.some(r => r.evento.tipo === 'creazione.controllata' && !sueVersioni.has(Number(r.evento.versione)))) incerto(`alla storia di ${altra} manca una versione`)
  }
  return [...new Set(versioni.flatMap(v => v.documento ? [v.manifesto, v.documento] : [v.manifesto]))]
}

/**
 * At every start: finish the deletions the last run left halfway. Nothing pending costs one read of the register and no write.
 * @param {{ magazzino: Magazzino, registro: { fotografia: () => Fotografia | null }, operativeOra: () => boolean }} porte
 */
export async function riprendiEliminazioni({ magazzino, registro, operativeOra }) {
  if (operativeOra() !== true) return
  /** @type {Fotografia | null} */
  let foto
  // A register cut short or broken decides nothing: Evolution already says so elsewhere.
  try { foto = registro.fotografia() } catch { return }
  if (!foto || foto.troncata) return
  for (const id of idEliminati(foto)) {
    if (operativeOra() !== true) return
    try {
      const impronte = daTogliere(magazzino, foto, id)
      if (impronte) await togliFile(magazzino, id, impronte)
    } catch (e) { segnaDaRipulire(id, e) }
  }
}
