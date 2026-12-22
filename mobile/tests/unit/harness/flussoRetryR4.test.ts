import { describe, expect, it } from 'vitest'
import { leggiFlussoSse } from '@/lib/harness/r4/eventiR4'

/*
 * Riga 309, VELOCITÀ V1 (18/12/2026): il server apre il flusso con `:ok\nretry: 250\n\n` (harness-ui/src/http-lifecycle.mjs,
 * createSseSession). Il lettore a mano di r4 non deve farne un evento, né nel blocco del saluto né in un blocco da solo.
 */
const evento = (id: number, tipo: string) => `id: ${id}\ndata: ${JSON.stringify({ type: tipo, _sequenza: id })}\n\n`

describe('r4: il campo retry del server non fa eventi', () => {
    it('retry nel blocco del saluto: solo i due eventi veri', () => {
        const eventi = leggiFlussoSse(`:ok\nretry: 250\n\n${evento(1, 'A')}:battito\n\n${evento(2, 'B')}`)
        expect(eventi.map((e) => [e.id, e.dati.type])).toEqual([[1, 'A'], [2, 'B']])
    })

    it('retry in un blocco da solo, anche con \\r\\n: nessun evento in più', () => {
        const eventi = leggiFlussoSse(`:ok\r\n\r\nretry: 250\r\n\r\n${evento(3, 'C')}`)
        expect(eventi.map((e) => [e.id, e.dati.type])).toEqual([[3, 'C']])
    })
})
