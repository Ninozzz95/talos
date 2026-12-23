import { describe, expect, it } from 'vitest'
import { selectTalosLibraryContext, talosLibraryDocsInScope } from '@/lib/chat/libraryPolicy'
import type { LibraryDoc } from '@/lib/chat/libraryContext'

/*
 * ⭐⭐ Decisione dell'owner 10/12 21:40 (prova dal vivo: in una chat nuova, «Come sai il mio nome?» ha ricevuto i documenti
 * caricati in un'ALTRA chat), poi 11/12 00:05 «Chiede con un tocco» (quarta revisione avversaria privacy 0.1.54): un documento
 * di un'altra chat entra SOLO se la persona lo allega o lo sceglie per questo messaggio (`includedFileIds`), oppure se il
 * modello lo chiede e la persona tocca «Sì, solo per questa richiesta» (`consentiti`). Le FRASI e i NOMI scritti non aprono più
 * niente. Quelli della stessa chat restano come oggi. Origine sconosciuta = altra chat. Dati inventati.
 */
function doc(overrides: Partial<LibraryDoc>): LibraryDoc {
    return {
        id: 'doc',
        displayName: 'documento.pdf',
        origin: 'uploaded',
        originSessionId: 'chat-vecchia',
        originSessionTitle: 'Vecchia',
        text: 'Nome e cognome: Mario Esempio. Valori del mese.',
        createdAt: '2026-12-01T10:00:00.000Z',
        ...overrides,
    }
}

const altra = doc({ id: 'altra', displayName: 'analisi-marzo.pdf' })
const stessa = doc({ id: 'stessa', displayName: 'appunti.md', originSessionId: 'chat-nuova' })
const senzaOrigine = doc({ id: 'orfano', displayName: 'orfano.pdf', originSessionId: null })
const tutti = [altra, stessa, senzaOrigine]
const ids = (docs: readonly LibraryDoc[]) => docs.map((d) => d.id).sort()

describe('Library di altre chat: solo scelti o col tocco (owner 10/12 21:40, 11/12 00:05)', () => {
    it('LIB-XCHAT-01 «Come sai il mio nome?» in una chat nuova non porta documenti di altre chat', () => {
        const scope = talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova' })
        expect(ids(scope.docs)).toEqual(['stessa'])
        expect(scope.cercata).toBe(false)
    })

    it('LIB-XCHAT-02 chiedere a parole di cercare nella Library NON apre le altre chat: serve il tocco', () => {
        for (const query of ['Cerca nella mia Library i miei esami', 'guarda nella mia libreria', 'Search my documents in TALOS']) {
            const scope = talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova', query } as never)
            expect(ids(scope.docs), query).toEqual(['stessa'])
            expect(scope.cercata, query).toBe(false)
        }
    })

    it('LIB-XCHAT-03 i documenti della stessa chat restano, senza il passo «cercato»', () => {
        const scope = talosLibraryDocsInScope([stessa], { sessionId: 'chat-nuova' })
        expect(ids(scope.docs)).toEqual(['stessa'])
        expect(scope.cercata).toBe(false)
    })

    it('LIB-XCHAT-04 origine sconosciuta o chat sconosciuta: chiuso', () => {
        expect(talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova' }).docs.map((d) => d.id)).not.toContain('orfano')
        expect(talosLibraryDocsInScope(tutti, { sessionId: null }).docs).toEqual([])
        expect(talosLibraryDocsInScope([senzaOrigine], { sessionId: '' }).docs).toEqual([])
    })

    it('LIB-XCHAT-05 nominare un documento di un altra chat non lo porta più (nemmeno fra virgolette)', () => {
        for (const query of ['Cosa dice analisi-marzo.pdf?', 'riassumi «ANALISI-MARZO»', 'riassumi ANALISI-MARZO']) {
            const scope = talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova', query } as never)
            expect(ids(scope.docs), query).toEqual(['stessa'])
            expect(scope.cercata, query).toBe(false)
        }
    })

    it('LIB-XCHAT-06 un documento scelto o allegato (inclusi) entra anche da un altra chat, e lo dice', () => {
        const scope = talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova', includedFileIds: ['orfano'] })
        expect(ids(scope.docs)).toEqual(['orfano', 'stessa'])
        expect(scope.cercata).toBe(true)
    })

    it('LIB-XCHAT-07 con la modalità predefinita (broad) passa solo ciò che è nel perimetro', () => {
        const scope = talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova' })
        const decision = selectTalosLibraryContext(scope.docs, {
            policy: {
                enabled: true, mode: 'broad_compat_v1', included_file_ids: [], excluded_file_ids: [],
                global_revision: 1, session_revision: 0, source: 'global',
            },
            query: 'Come sai il mio nome?', charBudget: 24_000, maxDocs: 8, perDocChars: 4_000,
        })
        expect(ids(decision.transmitted)).toEqual(['stessa'])
    })

    it('LIB-XCHAT-08 il sì col tocco vale per QUEL documento solo, per id', () => {
        const scope = talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova', consentiti: ['altra'] })
        expect(ids(scope.docs)).toEqual(['altra', 'stessa'])
        expect(scope.cercata).toBe(true)
    })

    /*
     * ⛔ Q3 (quarta revisione): un `documento.pdf` in questa chat e un altro `documento.pdf` in un'altra. Nominarlo apriva tutti e
     * due. Ora si apre per id, mai per nome: entra solo quello di questa chat.
     */
    it('LIB-XCHAT-09 (Q3) un nome uguale in un altra chat non apre l omonimo', () => {
        const qui = doc({ id: 'qui', displayName: 'documento.pdf', originSessionId: 'chat-nuova' })
        const omonimo = doc({ id: 'omonimo', displayName: 'documento.pdf', originSessionId: 'chat-vecchia' })
        const scope = talosLibraryDocsInScope([qui, omonimo], { sessionId: 'chat-nuova', query: 'Riassumi documento.pdf' } as never)
        expect(ids(scope.docs)).toEqual(['qui'])
        expect(scope.cercata).toBe(false)
    })
})
