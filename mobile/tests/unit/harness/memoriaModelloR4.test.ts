// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
    leggiMemoriaInUsoR4, leggiMemoriaScrittaR4, leggiMemorieR4, MEMORIA_MASSIMA_R4, MEMORIA_MINIMA_R4, memoriaInUsoR4, modelloConMemoriaScrivibileR4,
    nomeInteroDelModelloR4, scriviMemoriaR4, testoInUsoR4, testoMemoriaR4,
} from '@/lib/harness/r4/memoriaModelloR4'
import TESTI from '@/lib/harness/r4/testi/memoria-modello-r4.json'
// il PC, in sola lettura e solo nella prova: il pacchetto del telefono non lo importa
import { leggiMemoriaScritta, memoriaInUso, MEMORIA_MINIMA, MEMORIA_MASSIMA } from '../../../../harness-ui/frontend/src/components/carta-memoria-modello.js'
import VARIE from '../../../../harness-ui/frontend/src/i18n/testi/varie.js'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

/*
 * ⛔ LANE-01 (`telemetryIdentity.drift.test.ts`): nessuna stringa del mobile punta a `harness-ui/src`. Il server del PC si carica col
 * `require` di Node da un percorso composto, come `codiceNucleoDiOggiCarta.test.ts` e `fiduciaDalTelefono70.test.ts`: solo la prova lo
 * legge, il pacchetto del telefono no.
 */
const RADICE = resolve(__dirname, '..', '..', '..', '..')
const SERVER_DEL_PC = join(RADICE, 'harness-ui', 'src')
/* lo store arriva fino al nucleo, che vuole `eventsource-parser`: senza `npm ci` in harness-ui MEM-R4-05 e -06 non possono girare, e lo dicono */
const senzaDipendenze = !existsSync(join(RADICE, 'harness-ui', 'node_modules', 'eventsource-parser'))
const richiedi = createRequire(import.meta.url)
const { controllaFinestraScritta } = richiedi(join(SERVER_DEL_PC, 'finestra-di-ripiego.mjs')) as { controllaFinestraScritta: (valore: number) => { ok: boolean } }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const createImpostazioniContesto = (opzioni: Record<string, unknown>): any => richiedi(join(SERVER_DEL_PC, 'impostazioni-contesto.mjs')).createImpostazioniContesto(opzioni)

/**
 * Riga 85 (decisione dell'owner 11/11/2026 17:27, punto 2): il telefono SCRIVE la memoria della finestra del modello.
 *   · MEM-R4-01..03: parità con la carta del PC (`carta-memoria-modello.js`) e coi limiti del server (`finestra-di-ripiego.mjs`);
 *   · MEM-R4-04: i testi sono quelli del PC, nelle due lingue;
 *   · MEM-R4-05..08: la strada verso r4, contro lo store VERO del server (`impostazioni-contesto.mjs` con `fonteOspite`, come sul telefono).
 */
const CAMPI = ['', '  ', '4096', '4095', '163840', '163.840', '163,840', '163 840', '10000000', '10000001', '1e5', '-5', 'abc', '12.5', '1.000.000', '0004096', '9'.repeat(10)]

describe('memoriaModelloR4 — riga 85, il telefono scrive la memoria della finestra', () => {
    it('MEM-R4-01 il campo si legge come sul PC, valore per valore', () => {
        for (const c of CAMPI) {
            const pc = leggiMemoriaScritta(c)
            const tel = leggiMemoriaScrittaR4(c)
            expect(tel.ok, c).toBe(pc.ok)
            if (pc.ok && tel.ok) expect(tel.valore, c).toBe(pc.valore)
            else if (!pc.ok && !tel.ok) expect(`varie.${tel.chiave}`, c).toBe(pc.chiave)
        }
    })

    it('MEM-R4-02 i limiti sono quelli del server, e quello che il telefono accetta il server lo accetta', () => {
        expect([MEMORIA_MINIMA_R4, MEMORIA_MASSIMA_R4]).toEqual([MEMORIA_MINIMA, MEMORIA_MASSIMA])
        for (const c of CAMPI) {
            const tel = leggiMemoriaScrittaR4(c)
            if (tel.ok) expect(controllaFinestraScritta(tel.valore).ok, c).toBe(true)
        }
    })

    it('MEM-R4-03 la riga «in uso» è quella del PC per ogni fonte', () => {
        const casi = [
            null, {}, { finestra: 0, fonte: 'catalogo' }, { finestra: 200000, fonte: 'rotta' }, { finestra: 163840, fonte: 'catalogo' },
            { finestra: 128000, fonte: 'prudente' }, { finestra: 1, fonte: 'catalogo' }, { finestra: 300000, fonte: 'persona', letta: { finestra: 200000, fonte: 'catalogo' } },
            { finestra: 100000, fonte: 'persona', letta: { finestra: 200000, fonte: 'catalogo' } }, { finestra: 300000, fonte: 'persona', letta: { finestra: 128000, fonte: 'prudente' } },
            { finestra: 300000, fonte: 'persona', letta: null }, { finestra: 32000, fonte: 'motore-locale' },
            // uguale al catalogo: scritta da te, ma NON «più grande del catalogo» (il confine della regola del PC)
            { finestra: 200000, fonte: 'persona', letta: { finestra: 200000, fonte: 'catalogo' } },
        ]
        for (const caso of casi) {
            const pc = memoriaInUso(caso as never)
            const tel = memoriaInUsoR4(caso as never)
            expect(tel && { ...tel, uno: `varie.${tel.uno}`, molti: `varie.${tel.molti}` }, JSON.stringify(caso)).toEqual(pc)
        }
        expect(testoInUsoR4(memoriaInUsoR4({ finestra: 300000, fonte: 'persona', letta: { finestra: 200000, fonte: 'catalogo' } } as never), 'it'))
            .toBe('Adesso TALOS usa 300.000 token, scritti da te: più grande del catalogo (200.000).')
        expect(testoInUsoR4(memoriaInUsoR4({ finestra: 128000, fonte: 'prudente' } as never), 'en'))
            .toBe('TALOS now uses 128,000 tokens: this model\'s memory is not known, so this is a careful measure.')
    })

    it('MEM-R4-04 i testi sono quelli del PC, tutte le voci della carta e nelle due lingue', () => {
        const pc = VARIE as unknown as { it: Record<string, string>; en: Record<string, string> }
        for (const lingua of ['it', 'en'] as const) {
            const delPc = Object.entries(pc[lingua]).filter(([k]) => k.startsWith('modelMemory.card.') || k === 'contextEngine.card.unavailable')
            expect(delPc.length).toBeGreaterThan(20)
            expect(Object.entries((TESTI as never)[lingua]).sort()).toEqual(delPc.sort())
            for (const [k, v] of delPc) expect(testoMemoriaR4(k, lingua)).toBe(v)
        }
        expect(testoMemoriaR4('modelMemory.card.title', 'fr')).toBe('Model memory')
    })

    it.skipIf(senzaDipendenze)('MEM-R4-05 scrive e toglie su r4 un modello alla volta; lo stato è quello che r4 ha salvato', async () => {
        const cartella = mkdtempSync(join(tmpdir(), 'mem-r4-'))
        try {
            const r4 = ponteVero(createImpostazioniContesto({ file: join(cartella, 'context', 'impostazioni-contesto.json'), fonteOspite: true, avvisa: () => {} }))
            expect(await leggiMemorieR4(r4)).toEqual({})
            expect(await scriviMemoriaR4(r4, 'deepseek:deepseek-v4-flash', 1_000_000)).toEqual({ 'deepseek:deepseek-v4-flash': 1_000_000 })
            expect(await scriviMemoriaR4(r4, 'qwen/qwen3-coder', 262_144)).toEqual({ 'deepseek:deepseek-v4-flash': 1_000_000, 'qwen/qwen3-coder': 262_144 })
            expect(r4.richieste.at(-1)).toEqual({ metodo: 'POST', percorso: '/api/v1/context-settings', corpo: { finestreDeiModelli: { 'qwen/qwen3-coder': 262_144 } } })
            expect(await scriviMemoriaR4(r4, 'deepseek:deepseek-v4-flash', null)).toEqual({ 'qwen/qwen3-coder': 262_144 })
            expect(await leggiMemorieR4(r4)).toEqual({ 'qwen/qwen3-coder': 262_144 })
        } finally {
            rmSync(cartella, { recursive: true, force: true })
        }
    })

    it.skipIf(senzaDipendenze)('MEM-R4-06 un valore fuori dai limiti lo rifiuta r4 e non cambia niente', async () => {
        const cartella = mkdtempSync(join(tmpdir(), 'mem-r4-'))
        try {
            const r4 = ponteVero(createImpostazioniContesto({ file: join(cartella, 'context', 'impostazioni-contesto.json'), fonteOspite: true, avvisa: () => {} }))
            await scriviMemoriaR4(r4, 'anthropic:claude-sonnet-5', 200_000)
            await expect(scriviMemoriaR4(r4, 'anthropic:claude-sonnet-5', 12)).rejects.toMatchObject({ code: 'QUERY_INVALID' })
            expect(await leggiMemorieR4(r4)).toEqual({ 'anthropic:claude-sonnet-5': 200_000 })
        } finally {
            rmSync(cartella, { recursive: true, force: true })
        }
    })

    it('MEM-R4-07 i modelli dei motori locali non si scrivono (la finestra la dice il motore)', async () => {
        for (const id of ['locale-ospite:qwen3-4b.gguf', 'local:x', 'ollama:llama3', 'lmstudio:a', 'llama.cpp:b', 'esterno:c', '', '  ']) {
            expect(modelloConMemoriaScrivibileR4(id), id).toBe(false)
        }
        expect(modelloConMemoriaScrivibileR4('deepseek:deepseek-chat')).toBe(true)
        const r4 = { richieste: [] as unknown[], richiesta: async (o: unknown) => { r4.richieste.push(o); return { stato: 200, corpo: '{"data":{}}' } } }
        await expect(scriviMemoriaR4(r4, 'locale-ospite:qwen3-4b.gguf', 32_768)).rejects.toMatchObject({ code: 'QUERY_INVALID' })
        expect(r4.richieste).toEqual([])
    })

    it('MEM-R4-08 la memoria in uso si chiede col modello nella query; un altro modello o un errore valgono «non detto»', async () => {
        const viste: string[] = []
        const r4 = { richiesta: async ({ percorso }: { percorso: string }) => {
            viste.push(percorso)
            return percorso.includes('rotto') ? { stato: 503, corpo: '{"error":{"code":"CONTEXT_SETTINGS_UNAVAILABLE"}}' }
                : { stato: 200, corpo: JSON.stringify({ data: { modello: percorso.includes('altro') ? 'x' : 'openai:gpt-5.2', finestra: 400000, fonte: 'catalogo', letta: null } }) }
        } }
        expect(await leggiMemoriaInUsoR4(r4 as never, 'openai:gpt-5.2')).toMatchObject({ finestra: 400000, fonte: 'catalogo' })
        expect(viste[0]).toBe('/api/v1/context-settings/model-window?model=openai%3Agpt-5.2')
        expect(/^\/api\/v1(\/[A-Za-z0-9._~-]+)+(\?[A-Za-z0-9._~=&%-]*)?$/.test(viste[0])).toBe(true) // `TalosR4ClientePlugin.kt:33`
        expect(await leggiMemoriaInUsoR4(r4 as never, 'altro')).toBeNull()
        expect(await leggiMemoriaInUsoR4(r4 as never, 'rotto')).toBeNull()
    })

    it('MEM-R4-10 una risposta di r4 che non è 2xx è un errore anche se il corpo ha «data»', async () => {
        const rotto = { richiesta: async () => ({ stato: 500, corpo: JSON.stringify({ data: { finestreDeiModelli: { 'a:b': 9000 } } }) }) }
        await expect(leggiMemorieR4(rotto)).rejects.toMatchObject({ code: 'HTTP_500' })
        await expect(scriviMemoriaR4(rotto, 'deepseek:deepseek-v4-flash', 9000)).rejects.toMatchObject({ code: 'HTTP_500' })
        expect(await leggiMemoriaInUsoR4({ richiesta: async () => ({ stato: 404, corpo: JSON.stringify({ data: { modello: 'a:b', finestra: 9000, fonte: 'persona' } }) }) }, 'a:b')).toBeNull()
    })

    it('MEM-R4-09 il nome intero porta il fornitore, e senza fornitore è OpenRouter', () => {
        const nomi = (p: string) => (p === 'deepseek' ? 'DeepSeek' : null)
        expect(nomeInteroDelModelloR4('deepseek:deepseek-v3.2', nomi)).toBe('DeepSeek · deepseek-v3.2')
        expect(nomeInteroDelModelloR4('deepseek/deepseek-v3.2', nomi)).toBe('OpenRouter · deepseek/deepseek-v3.2')
        expect(nomeInteroDelModelloR4('groq:llama', nomi, 'Llama 4')).toBe('groq · Llama 4')
    })
})

/** Un ponte che passa le chiamate alla rotta del server com'è (`http-app.mjs:7079`): corpo con le sole quattro chiavi, `scrivi` vero. */
function ponteVero(store: ReturnType<typeof createImpostazioniContesto>) {
    const richieste: unknown[] = []
    return {
        richieste,
        async richiesta({ metodo, percorso, corpo }: { metodo: 'GET' | 'POST'; percorso: string; corpo?: string }) {
            const letto = corpo === undefined ? undefined : JSON.parse(corpo)
            richieste.push({ metodo, percorso, ...(letto === undefined ? {} : { corpo: letto }) })
            if (percorso !== '/api/v1/context-settings') return { stato: 404, corpo: '{"error":{"code":"NOT_FOUND"}}' }
            try {
                const data = metodo === 'GET' ? await store.leggi() : await store.scrivi(letto)
                return { stato: 200, corpo: JSON.stringify({ data }) }
            } catch (e: any) {
                return { stato: 400, corpo: JSON.stringify({ error: { code: e?.code === 'CTX_SETTINGS_INVALID' ? 'QUERY_INVALID' : 'INTERNAL_ERROR' } }) }
            }
        },
    }
}
