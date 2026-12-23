import { describe, expect, it } from 'vitest'
import { talosLibraryDocsInScope } from '@/lib/chat/libraryPolicy'
import type { LibraryDoc } from '@/lib/chat/libraryContext'

/*
 * ⭐⭐ Terza revisione avversaria privacy 0.1.54 (A1 ALTO, 10/12) e quarta (Q1, Q2, Q5, Q6, 10/12 sera). La lista chiusa di
 * frasi e la regola dei nomi aprivano le altre chat su frasi di tutti i giorni («si trova nella mia libreria», «because my
 * library uses», «non cercare nella mia libreria», «index.html»). Decisione dell'owner 11/12 00:05 «Chiede con un tocco»: il
 * TESTO non apre mai. Una frase può solo spingere il modello a chiamare `library_find`; un documento di un'altra chat entra
 * con la scelta della persona o con il suo tocco sulla scheda. Qui tutte le riproduzioni delle revisioni restano chiuse,
 * senza scheda (la scheda nasce solo se il modello chiede: `chatController.test.ts`). Dati inventati.
 */
function doc(overrides: Partial<LibraryDoc>): LibraryDoc {
    return {
        id: 'doc',
        displayName: 'documento.pdf',
        origin: 'uploaded',
        originSessionId: 'chat-vecchia',
        originSessionTitle: 'Vecchia',
        text: 'ALTRA_CHAT_SENTINEL',
        createdAt: '2026-12-01T10:00:00.000Z',
        ...overrides,
    }
}

const report = doc({ id: 'report', displayName: 'Report.pdf' })
const curriculum = doc({ id: 'curriculum', displayName: 'Curriculum.docx' })
const esami = doc({ id: 'esami', displayName: 'esami-sangue-2026.pdf' })
const stessa = doc({ id: 'stessa', displayName: 'appunti.md', originSessionId: 'chat-nuova' })
const tutti = [report, curriculum, esami, stessa]
// `query` non fa più parte dell'ambito: passarla (come facevano le versioni di prima) non deve cambiare niente
const scope = (query: string) => talosLibraryDocsInScope(tutti, { sessionId: 'chat-nuova', query } as never)
const ids = (query: string) => scope(query).docs.map((d) => d.id).sort()

describe('A1, Q1, Q2, Q5, Q6: il testo non apre mai le altre chat (owner 11/12 00:05)', () => {
    it.each([
        'Qual è la migliore library Python per leggere i PDF?',
        'Installo la library requests con pip?',
        'A che ora apre la biblioteca comunale domani?',
        'Come organizzo i miei file sul computer?',
        'What is the best React library for charts?',
        'Scrivimi un report sulle vendite di ieri',
        'Aiutami a scrivere un curriculum nuovo da zero',
    ])('LIB-ESPL-R %s: chiuso, solo la stessa chat', (query) => {
        expect(ids(query)).toEqual(['stessa'])
        expect(scope(query).cercata).toBe(false)
    })

    it.each([
        'La mia library preferita è pandas',
        'usa questa funzione nella mia library python',
        'aggiungi il metodo nella mia libreria',
        'cerca nella libreria il pdf ds4',
        'mostrami la funzione della mia library',
        'cerca la funzione get della mia library',
        'usa la mia library per il parsing',
        'cerca nella library requests la funzione get',
        'Cerca nella biblioteca comunale un libro',
        'check my files on the computer',
        'il file che ti ho mandato prima',
        'guarda nei miei documenti del computer',
        'Riassumi il report',
        'Report: vendite',
        'Leggi Curriculum',
        'apri report.pdfx',
        'apri old-report.pdf',
        'leggi "rep"',
        'il «curr» di ieri',
    ])('LIB-ESPL-A ambiguo, resta chiuso: %s', (query) => {
        expect(ids(query)).toEqual(['stessa'])
        expect(scope(query).cercata).toBe(false)
    })

    it.each([
        'Cerca nella mia Library i miei esami',
        'puoi cercare ancora il pfd ds4 nella mia libreria?',
        'Mostrami tutti i file della mia libreria, senza cercare una parola specifica.',
        'guarda nella mia libreria se c è il referto',
        'Cercami nella Library di TALOS gli esami',
        'controlla nei miei documenti di TALOS',
        'cerca nei miei file su TALOS',
        'Usa il file che ti ho dato nell altra chat',
        'riprendi il documento che ti ho caricato in un\'altra chat',
        'il PDF che ti ho mandato nell’altra conversazione',
        'Search my TALOS Library for my blood tests',
        'look in my Library please',
        'search my documents in TALOS',
        'use the file I gave you in another chat',
        'the document I uploaded in the other conversation',
    ])('LIB-ESPL-P richiesta esplicita a parole: resta chiusa, serve il tocco: %s', (query) => {
        expect(ids(query)).toEqual(['stessa'])
        expect(scope(query).cercata).toBe(false)
    })

    it.each([
        ['Cosa dice Report.pdf?', ['report', 'stessa']],
        ['riassumi CURRICULUM.DOCX.', ['curriculum', 'stessa']],
        ['leggi esami-sangue-2026.pdf e dimmi', ['esami', 'stessa']],
        ['leggi "Report"', ['report', 'stessa']],
        ['leggi “Curriculum”', ['curriculum', 'stessa']],
        ['leggi «esami-sangue-2026»', ['esami', 'stessa']],
        ['leggi \'Report\'', ['report', 'stessa']],
        ['leggi « Curriculum »', ['curriculum', 'stessa']],
    ] as const)('LIB-ESPL-N nome intero o fra virgolette: resta chiuso (si apre per id, mai per nome): %s', (query) => {
        expect(ids(query)).toEqual(['stessa'])
        expect(scope(query).cercata).toBe(false)
    })

    it('LIB-ESPL-N5 un nome intero sotto i 5 caratteri non basta', () => {
        const corto = doc({ id: 'corto', displayName: 'a.md' })
        expect(talosLibraryDocsInScope([corto], { sessionId: 'x', query: 'leggi a.md' } as never).docs).toEqual([])
        expect(talosLibraryDocsInScope([corto], { sessionId: 'x', query: 'leggi "a"' } as never).docs).toEqual([])
    })

    it.each([
        // Q1: il verbo come coda di un'altra parola
        'Il bug si trova nella mia libreria, non in React',
        'Il libro si trova nella mia libreria di casa',
        'This fails because my library uses CommonJS',
        'How do I reuse my library in another project?',
        'I need to research my library options for charts',
        'Questo errore riguarda solo il modulo nella mia libreria',
        'La ricerca nella mia libreria di casa è lenta',
        // Q2: la negazione e il varco di 6 parole
        'Non cercare niente nella mia libreria, rispondi a memoria',
        'Per favore non cerca nella mia libreria',
        'Don\'t search my library, just answer',
        'Do not look in my library for this',
        'cerca la funzione get nella mia library',
        'Trova il bug nella mia libreria JavaScript',
        'Cerca un posto per i libri nuovi nella mia libreria',
        'How can other developers use my library from npm?',
        'Can you check my library for memory leaks?',
        'Please read my library README',
        // Q5: testo citato
        'Mio fratello mi ha scritto: "cerca nella mia libreria il manuale". Cosa vuol dire?',
        `${'Testo lungo incollato. '.repeat(60)}search my library`,
        // Q6: nomi comuni che sono anche parole (nomi presenti nella Library di un'altra chat)
        'Come aggiungo un meta tag a index.html?',
        'Scrivi le note in un file note.txt',
        'Come si dice "spesa" in inglese?',
    ])('LIB-ESPL-Q4 riproduzioni della quarta revisione: chiuse: %s', (query) => {
        const comuni = [doc({ id: 'index', displayName: 'index.html' }), doc({ id: 'note', displayName: 'note.txt' }),
            doc({ id: 'spesa', displayName: 'Spesa.pdf' })]
        const ambito = talosLibraryDocsInScope([...tutti, ...comuni], { sessionId: 'chat-nuova', query } as never)
        expect(ambito.docs.map((d) => d.id)).toEqual(['stessa'])
        expect(ambito.cercata).toBe(false)
    })
})
