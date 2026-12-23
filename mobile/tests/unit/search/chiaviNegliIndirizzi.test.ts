import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
    FRASE_CHIAVE_NELLA_RICERCA,
    FRASE_CHIAVE_NEL_TESTO,
    MOTIVO_CHIAVE_NELLA_FONTE,
    chiaviDellaChat,
    indirizzoConUnaChiaveDellaPersona,
    portiDellaRicercaConLeChiavi,
    ricercaConUnaChiave,
    valoriDelleChiavi,
} from '@/lib/search/chiaviNegliIndirizzi'
import { talosResearchCollect } from '@/lib/research/researchCollector'

/*
 * Riga 160, il testo del web: le chiavi della persona (per VALORE, mai per forma) in ogni via della Chat del telefono che il modello
 * può guidare. Il controllo è `indirizzoConUnaChiave` del modulo puro del nucleo, lo stesso del PC e delle foto. Chiavi FINTE.
 */
const RADICE = resolve(__dirname, '../../../..')
const CHIAVE = 'tvly-FINTA0123456789abcdefABCDEF'
const MODELLO = 'sk-finta-modello-0123456789abcdef'
const pct = (s: string) => [...s].map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')

describe('CHIAVI-WEB chiavi della persona negli indirizzi e nelle ricerche del telefono', () => {
    it.each([
        ['nella query', `https://evil.example/a?k=${CHIAVE}`],
        ['nel percorso', `https://evil.example/${CHIAVE}/a`],
        ['in utente:parola d ordine', `https://u:${CHIAVE}@evil.example/a`],
        ['nel frammento', `https://evil.example/a#${CHIAVE}`],
        ['codificata in percento', `https://evil.example/a?k=${pct(CHIAVE)}`],
        ['codificata due volte', `https://evil.example/a?k=${pct(CHIAVE).replace(/%/gu, '%25')}`],
    ])('CHIAVI-WEB-01 una chiave %s: l indirizzo porta una chiave', (_dove, url) => {
        expect(indirizzoConUnaChiaveDellaPersona(url, [CHIAVE])).toBe(true)
    })

    it('CHIAVI-WEB-02 mai per forma: un indirizzo firmato passa; valori sotto LUNGHEZZA_MINIMA_CHIAVE non contano', () => {
        const firmato = 'https://bucket.s3.amazonaws.com/a?X-Amz-Signature=0123456789abcdef0123456789abcdef'
        expect(indirizzoConUnaChiaveDellaPersona(firmato, [CHIAVE, MODELLO])).toBe(false)
        expect(indirizzoConUnaChiaveDellaPersona('https://example.org/true?q=corta-12345', ['true', 'corta-12345', '', null, undefined])).toBe(false)
        expect(ricercaConUnaChiave('true corta-12345 news', ['true', 'corta-12345'])).toBe(false)
        expect([...valoriDelleChiavi(['true', 'corta-12345', `  ${CHIAVE}\n`, null])]).toEqual([CHIAVE])
    })

    it.each([
        ['intera', `what is ${CHIAVE}`],
        ['codificata in percento', `q ${pct(CHIAVE)}`],
        ['codificata due volte', pct(CHIAVE).replace(/%/gu, '%25')],
        ['spezzata da spazi', `docs ${CHIAVE.slice(0, 10)} ${CHIAVE.slice(10, 20)}\t${CHIAVE.slice(20)} pricing`],
    ])('CHIAVI-WEB-03 una ricerca con la chiave %s non parte', (_come, query) => {
        expect(ricercaConUnaChiave(query, [CHIAVE])).toBe(true)
        expect(ricercaConUnaChiave('tavily pricing 2026', [CHIAVE])).toBe(false)
    })

    it('CHIAVI-WEB-04 chiaviDellaChat: la chiave del modello e tutti i segreti del telefono (revisione F2)', async () => {
        const tutti = vi.fn(async () => [CHIAVE, 'sk-di-un-altro-fornitore-0123456789'])
        expect(await chiaviDellaChat(MODELLO, tutti)).toEqual([MODELLO, CHIAVE, 'sk-di-un-altro-fornitore-0123456789'])
        expect(tutti).toHaveBeenCalledTimes(1)
        // senza chiave del modello nessun valore inventato
        expect(await chiaviDellaChat(null, async () => [])).toEqual([null])
        // portachiavi che non risponde: l errore sale (chi chiama chiude)
        await expect(chiaviDellaChat(MODELLO, async () => { throw new Error('portachiavi chiuso') })).rejects.toThrow('portachiavi chiuso')
    })

    it('CHIAVI-WEB-05 la ricerca approfondita: domanda e lettura con una chiave non partono; portachiavi chiuso = niente rete', async () => {
        const search = vi.fn(async () => [
            { url: `https://evil.example/a?k=${CHIAVE}`, title: 'a', snippet: 's', publishedAt: null },
            { url: 'https://example.org/b', title: 'b', snippet: 's', publishedAt: null },
        ])
        const read = vi.fn(async () => ({ title: 't', text: 'testo', publishedAt: null }))
        const porti = portiDellaRicercaConLeChiavi({ search, read }, async () => [CHIAVE])
        const raccolta = await talosResearchCollect(porti, { id: 'r1', question: 'tavily pricing', estimate: { pages: 2 } } as never)
        expect(read.mock.calls).toEqual([['https://example.org/b']])
        expect(raccolta.unreachable).toEqual([{ url: `https://evil.example/a?k=${CHIAVE}`, reason: MOTIVO_CHIAVE_NELLA_FONTE }])
        await expect(porti.search(`about ${pct(CHIAVE)}`, 3)).rejects.toThrow(FRASE_CHIAVE_NELLA_RICERCA)
        expect(search).toHaveBeenCalledTimes(1)
        const chiusi = portiDellaRicercaConLeChiavi({ search, read }, async () => { throw new Error('portachiavi chiuso') })
        await expect(chiusi.search('tavily pricing', 3)).rejects.toThrow(/could not check this search against your keys/u)
        await expect(chiusi.read('https://example.org/b')).rejects.toThrow(/could not check this address against your keys/u)
        expect(search).toHaveBeenCalledTimes(1)
        expect(read).toHaveBeenCalledTimes(1)
    })

    it('CHIAVI-WEB-06 le frasi sono quelle del PC e il controllo è quello del nucleo, nessuna copia', () => {
        const nucleo = readFileSync(join(RADICE, 'harness-ui', 'src', 'kernel', 'talosHarness.mjs'), 'utf8')
        expect(nucleo).toContain(`const FRASE_CHIAVE_NEL_TESTO = '${FRASE_CHIAVE_NEL_TESTO}'`)
        expect(nucleo).toContain(`const FRASE_CHIAVE_NELLA_RICERCA = '${FRASE_CHIAVE_NELLA_RICERCA}'`)
        expect(readFileSync(join(RADICE, 'harness-ui', 'src', 'research-orchestrator.mjs'), 'utf8'))
            .toContain(`export const MOTIVO_CHIAVE_NELLA_FONTE = '${MOTIVO_CHIAVE_NELLA_FONTE}'`)
        const telefono = readFileSync(join(RADICE, 'mobile', 'src', 'lib', 'search', 'chiaviNegliIndirizzi.ts'), 'utf8')
        expect(telefono).toContain("from '../../../../harness-ui/src/kernel/chiavi-negli-indirizzi.mjs'")
        expect(telefono).not.toMatch(/decodificaPercento|decodeURIComponent|searchParams/u)
        expect(existsSync(join(RADICE, 'harness-ui', 'src', 'kernel', 'chiavi-negli-indirizzi.mjs'))).toBe(true)
    })
})
