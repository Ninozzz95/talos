import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { TalosSupportedLocale } from '@/i18n/contracts'

const CARTELLA = resolve(__dirname, '../../src/i18n/locales')

/** I file di una lingua: `it.ts` per primo, poi i pezzi `riprendi.it.ts` e i prossimi, senza doverli elencare. */
export function talosFileDellaLingua(lingua: TalosSupportedLocale): string[] {
    const pezzi = readdirSync(CARTELLA).filter((nome) => nome.endsWith(`.${lingua}.ts`)).sort()
    return [`${lingua}.ts`, ...pezzi]
}

/**
 * Il catalogo di una lingua letto come TESTO, tutto intero.
 *
 * Chi controlla le parole leggendo il sorgente deve passare di qui: un pezzo
 * spostato in un file suo uscirebbe altrimenti dal controllo in silenzio.
 */
export function talosSorgenteDellaLingua(lingua: TalosSupportedLocale): string {
    return talosFileDellaLingua(lingua).map((nome) => readFileSync(resolve(CARTELLA, nome), 'utf8')).join('\n')
}
