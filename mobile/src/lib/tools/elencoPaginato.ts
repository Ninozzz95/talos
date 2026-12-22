/*
 * ⭐⭐ 0.1.54 (owner 10/12/2026) — gli elenchi della chat hanno la forma e il freno del PC.
 *
 * Il PC (`harness-ui/src/elenco-paginato.mjs`, `testoElenco`; `talosHarness.mjs`, `decisioneDiSfogliamento` e
 * `codaDelFreno`) risponde a ogni `*_find` con lo stesso testo a righe — testata, «- voce», «N more. … or continue with
 * cursor=…» — e ferma lo sfogliare dopo DUE pagine, se la persona non ha chiesto TUTTO (`browse_every_page`), con un
 * fondo assoluto di 11 (le 216 voci dell'incidente diviso 20 per pagina). Qui le stesse frasi, parola per parola.
 *
 * ⛔ Perché una copia e non un import: `elenco-paginato.mjs` firma i cursori con `node:crypto`, che il telefono non ha
 * (LANE-01 vieta comunque di portarsi dietro il nucleo del PC). Il cursore del telefono è un gettone opaco tenuto in
 * memoria, come lo era già quello di `library_list`; il testo che il modello legge è identico.
 */

export const TALOS_PAGINE_SENZA_RICHIESTA = 2
export const TALOS_PAGINE_MASSIME_PER_ELENCO = Math.ceil(216 / 20)
export const TALOS_CAMPO_SFOGLIA_TUTTO = 'browse_every_page'

/** Lo schema comune dei `*_find` del PC (`PARAMETRI_ELENCO`): stessi nomi, stessi limiti, stesse frasi. */
export const TALOS_DESCRIZIONI_ELENCO = Object.freeze({
    limit: 'Max items (default 20).',
    cursor: 'The cursor= value from the last line of the previous call, to continue.',
    response_format: 'detailed adds IDs and timestamps.',
})

interface StatoDelCursore {
    readonly firma: string
    readonly offset: number
    readonly pagina: number
}

export type TalosEsitoDellaPagina =
    | { readonly permesso: true, readonly offset: number, readonly pagina: number }
    | { readonly permesso: false, readonly messaggio: string }

const MAX_CURSORI = 128

/**
 * Il registro dei cursori di UN attrezzo. `firma` sono i filtri: un cursore continua lo stesso elenco, mai un altro.
 */
export function talosCursoriDiElenco(nome: string, nuovoId: () => string, freno = true) {
    const cursori = new Map<string, StatoDelCursore>()
    const nomeElenco = nome.startsWith('research_') ? 'Deep Research listing' : 'Library listing'
    const consiglio = nome.startsWith('research_')
        ? 'Answer with what you already have, or narrow the listing with status, since/until or query.'
        : nome === 'library_find'
            ? 'Answer with what you already have, narrow the listing with the origin/file_type filters, or add a query to find one specific file.'
            : 'Answer with what you already have, or add a query to find one specific entry.'
    return {
        /** Dove comincia questa pagina, o la frase del rifiuto. */
        apri(cursore: string | undefined, firma: string, sfogliaTutto: boolean): TalosEsitoDellaPagina {
            if (!cursore) return { permesso: true, offset: 0, pagina: 1 }
            const stato = cursori.get(cursore)
            if (!stato) {
                return { permesso: false, messaggio: `That cursor is invalid or expired. Call ${nome} again without cursor to start the listing over.` }
            }
            if (stato.firma !== firma) {
                return { permesso: false, messaggio: `A cursor continues the same listing: call ${nome} with the same filters, or without cursor to change them.` }
            }
            const pagina = stato.pagina + 1
            // Note, attività e memorie non hanno freno sul PC: solo Libreria e Ricerche (`decisioneDiSfogliamento`).
            if (!freno) return { permesso: true, offset: stato.offset, pagina }
            if (pagina > TALOS_PAGINE_MASSIME_PER_ELENCO) {
                return {
                    permesso: false,
                    messaggio: `REFUSED: ${stato.pagina} pages of this same ${nomeElenco} have already been served in this run`
                        + ` (same tool, same filters — only the page cursor changed), and ${TALOS_PAGINE_MASSIME_PER_ELENCO} is the hard ceiling.`
                        + ` \`${TALOS_CAMPO_SFOGLIA_TUTTO}\` does not raise it. ${consiglio}`,
                }
            }
            if (pagina > TALOS_PAGINE_SENZA_RICHIESTA && !sfogliaTutto) {
                return {
                    permesso: false,
                    messaggio: `REFUSED: this would be page ${pagina} of the same ${nomeElenco}`
                        + ` (same tool, same filters — only the page cursor changed), and one listing is served at most ${TALOS_PAGINE_SENZA_RICHIESTA} pages`
                        + ` on your own initiative. Page 1 already reported the TOTAL. ${consiglio}`
                        + ` If — and only if — the person explicitly asked to see or act on EVERY entry, call ${nome} again with`
                        + ` \`${TALOS_CAMPO_SFOGLIA_TUTTO}: true\` and the same filters (at most ${TALOS_PAGINE_MASSIME_PER_ELENCO} pages of one listing).`,
                }
            }
            return { permesso: true, offset: stato.offset, pagina }
        },
        /** Il gettone per la pagina dopo questa. */
        emetti(firma: string, offset: number, pagina: number): string {
            while (cursori.size >= MAX_CURSORI) {
                const vecchio = cursori.keys().next().value as string | undefined
                if (!vecchio) break
                cursori.delete(vecchio)
            }
            let gettone = nuovoId()
            while (cursori.has(gettone)) gettone = nuovoId()
            cursori.set(gettone, { firma, offset, pagina })
            return gettone
        },
        /** La riga dopo le voci: quante restano, come proseguire, e il freno (`codaDelFreno` del PC). */
        coda(pagina: number, restanti: number, gettone: string | null, sfogliaTutto: boolean, suggerimento: string | null): string[] {
            if (restanti <= 0 || !gettone) return []
            const righe = [`${restanti} more.${suggerimento ? ` Narrow with ${suggerimento},` : ''} or continue with cursor=${gettone}`]
            if (!freno) return righe
            if (pagina < TALOS_PAGINE_SENZA_RICHIESTA) {
                const restano = TALOS_PAGINE_SENZA_RICHIESTA - pagina
                righe.push(`(On your own you can read ${restano} more page${restano === 1 ? '' : 's'} of this listing; beyond that only if the person asked for every entry.)`)
            } else if (pagina === TALOS_PAGINE_SENZA_RICHIESTA && !sfogliaTutto) {
                righe.push(`⛔ That was page ${pagina} of ${TALOS_PAGINE_SENZA_RICHIESTA}: this listing gets no further pages on your own initiative.`
                    + ' The total reported above is already the full count, so answer from it.'
                    + ` If — and only if — the person explicitly asked to see or act on EVERY entry, call ${nome} again with`
                    + ` \`${TALOS_CAMPO_SFOGLIA_TUTTO}: true\` and the same filters.`)
            } else {
                righe.push(`⛔ Page ${pagina} of at most ${TALOS_PAGINE_MASSIME_PER_ELENCO} for this listing (\`${TALOS_CAMPO_SFOGLIA_TUTTO}\` is on).`
                    + ' Stop as soon as you have what the person actually asked for.')
            }
            return righe
        },
    }
}

/** Le parole della ricerca: ogni parola conta, accenti e maiuscole no (come i `*_find` del PC). */
export function talosParoleDellaRicerca(testo: string): string[] {
    return testo
        .normalize('NFD')
        .replace(/\p{M}+/gu, '')
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((parola) => parola.length > 0)
}

/** Quante parole della ricerca compaiono nel testo; il titolo conta il doppio. 0 = non è un risultato. */
export function talosPunteggioDiRicerca(parole: readonly string[], titolo: string, testo: string): number {
    if (parole.length === 0) return 0
    const nelTitolo = talosParoleDellaRicerca(titolo).join(' ')
    const nelTesto = talosParoleDellaRicerca(testo).join(' ')
    let punti = 0
    for (const parola of parole) {
        if (nelTitolo.includes(parola)) punti += 2
        else if (nelTesto.includes(parola)) punti += 1
    }
    return punti
}
