// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const bridge = vi.hoisted(() => ({
    safeRead: vi.fn(),
    safeImage: vi.fn(),
    capacitorRequest: vi.fn(),
}))

vi.mock('@/services/safeWebRead', () => ({
    readTalosSafeWebPage: bridge.safeRead,
    readTalosSafeWebImage: bridge.safeImage,
}))

vi.mock('@capacitor/core', () => ({
    CapacitorHttp: {
        request: bridge.capacitorRequest,
    },
}))

import { talosWebFailureCode } from '@/lib/search/webTools'
import { readTalosPage, readTalosWebImage, runTalosSearch } from '@/services/webSearchRuntime'

const ARTICLE = `
<article>
  <h1>Verified final page</h1>
  ${'<p>This is a long, readable paragraph from the final public page and contains enough text for article extraction.</p>'.repeat(6)}
</article>`

describe('webSearchRuntime safe page integration', () => {
    it('SAFE-WEB-12 extracts the native bounded body and keeps its validated final URL', async () => {
        bridge.safeRead.mockResolvedValueOnce({
            status: 200,
            url: 'https://example.org/final',
            body: `<!doctype html><html><head><title>Final</title></head><body>${ARTICLE}</body></html>`,
        })

        const page = await readTalosPage('http://example.org/start')

        expect(bridge.safeRead).toHaveBeenCalledWith('http://example.org/start')
        expect(bridge.capacitorRequest).not.toHaveBeenCalled()
        expect(page).toMatchObject({
            url: 'https://example.org/final',
            title: 'Final',
            text: expect.stringMatching(/long, readable paragraph/i),
        })
    })

    it('returns null without extraction for a non-success response', async () => {
        bridge.safeRead.mockResolvedValueOnce({
            status: 404,
            url: 'https://example.org/missing',
            body: '<html><body>missing</body></html>',
        })

        await expect(readTalosPage('https://example.org/missing')).resolves.toBeNull()
    })
})

describe('webSearchRuntime: le foto della pagina (riga 160)', () => {
    it('SAFE-WEB-13 la pagina letta porta l elenco delle sue foto, con le regole del nucleo e l indirizzo finale come base', async () => {
        bridge.safeRead.mockResolvedValueOnce({
            status: 200,
            url: 'https://example.org/dopo/finale',
            body: `<html><head><meta property="og:image" content="/copertina.jpg"></head><body>${ARTICLE}
                <img src="foto.jpg" alt="Il pezzo" width="800" height="600"><img src="/favicon.png"></body></html>`,
        })
        const page = await readTalosPage('https://example.org/inizio')
        expect(page?.images?.map((v) => v.url)).toEqual(['https://example.org/copertina.jpg', 'https://example.org/dopo/foto.jpg'])
        expect(page?.images?.[1]).toMatchObject({ alt: 'Il pezzo', larghezza: 800, altezza: 600 })
    })

    it('SAFE-WEB-14 le foto passano SOLO dal lettore nativo protetto, e un suo rifiuto arriva com è', async () => {
        bridge.safeImage.mockResolvedValueOnce({ status: 200, url: 'https://example.org/a.png', contentType: 'image/png', base64: 'AAAA' })
        await expect(readTalosWebImage('https://example.org/a.png')).resolves.toMatchObject({ base64: 'AAAA' })
        expect(bridge.safeImage).toHaveBeenCalledWith('https://example.org/a.png')
        expect(bridge.capacitorRequest).not.toHaveBeenCalled()
        bridge.safeImage.mockRejectedValueOnce(new Error('TALOS_WEB_URL_BLOCKED:address'))
        await expect(readTalosWebImage('https://example.org/b.png')).rejects.toThrow('TALOS_WEB_URL_BLOCKED:address')
    })
})

/**
 * R-03 — `runTalosSearch` had NO coverage before this: only `readTalosPage`
 * (above) was tested here. DuckDuckGo needed dedicated tests specifically
 * because its block detection lives in THIS file, not in `searchSources.ts`
 * (see the comment on the `sourceId === 'duckduckgo'` branch there) — a
 * layer no other source needed until now.
 */
describe('webSearchRuntime search — DuckDuckGo block detection', () => {
    // 31/12/2026: a refusal makes DuckDuckGo rest for 10 minutes; each case here starts a day after the one before.
    let day = Date.parse('2030-01-01T10:00:00Z')
    beforeEach(() => {
        bridge.capacitorRequest.mockReset()
        vi.useFakeTimers({ toFake: ['Date'], now: day += 86_400_000 })
    })
    afterEach(() => vi.useRealTimers())

    it('DDG-RUNTIME-01 a real results page (HTTP 200 HTML) parses into results, no key needed', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce({
            status: 200,
            data: '<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fa&rut=x">T</a>'
                + '<a class="result__snippet">S</a>',
        })
        const results = await runTalosSearch('duckduckgo', {}, 'talos', 5)
        expect(results).toEqual([{ url: 'https://example.org/a', title: 'T', snippet: 'S', publishedAt: null }])
    })

    it('DDG-RUNTIME-02 a 403/429/202 is TALOS_SEARCH_BLOCKED, distinct from the generic key-rejected wording', async () => {
        for (const status of [403, 429, 202]) {
            bridge.capacitorRequest.mockResolvedValueOnce({ status, data: '' })
            await expect(runTalosSearch('duckduckgo', {}, 'x', 5))
                .rejects.toThrow(`TALOS_SEARCH_BLOCKED: DuckDuckGo refused the request (HTTP ${status})`)
            vi.setSystemTime(Date.now() + 3_600_000)
        }
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(3)
    })

    it('DDG-RUNTIME-03 a 200 CAPTCHA page is ALSO TALOS_SEARCH_BLOCKED, not silently zero results', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce({
            status: 200,
            data: '<html>Our systems have detected unusual traffic. Please solve this captcha.</html>',
        })
        await expect(runTalosSearch('duckduckgo', {}, 'x', 5)).rejects.toThrow(/TALOS_SEARCH_BLOCKED/)
    })

    it('DDG-RUNTIME-04 AL CONTRARIO: a real 200 page with zero matches is an empty list, never a throw', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce({ status: 200, data: '<html><body>no matches</body></html>' })
        await expect(runTalosSearch('duckduckgo', {}, 'x', 5)).resolves.toEqual([])
    })

    it('DDG-RUNTIME-05 AL CONTRARIO: a keyed source is untouched by the DuckDuckGo-only branch', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce({ status: 403, data: '' })
        await expect(runTalosSearch('tavily', { apiKey: 'tvly-x' }, 'x', 5))
            .rejects.toThrow(/TALOS_SEARCH_KEY_REJECTED/)
    })
})

/** 31/12/2026: one refusal, then ten minutes without a single request to DuckDuckGo. */
describe('webSearchRuntime search — DuckDuckGo rests after a refusal', () => {
    const MINUTE = 60_000
    const refusal = { status: 202, data: '<html><body>anomaly</body></html>' }
    const page = { status: 200, data: '<html><body>no matches</body></html>' }
    let start = Date.parse('2031-01-01T10:00:00Z')
    beforeEach(async () => {
        bridge.capacitorRequest.mockReset()
        vi.useFakeTimers({ toFake: ['Date'], now: start += 86_400_000 })
        bridge.capacitorRequest.mockResolvedValue(refusal)
        await expect(runTalosSearch('duckduckgo', {}, 'height of the tower', 5)).rejects.toThrow('TALOS_SEARCH_BLOCKED')
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(1)
        bridge.capacitorRequest.mockResolvedValue(page)
    })
    afterEach(() => vi.useRealTimers())

    it('DDG-REST-01 other questions in the meantime send nothing and get the same code, saying it is resting', async () => {
        for (const query of ['tower height metres', 'how tall is the tower', 'tower']) {
            const error = await runTalosSearch('duckduckgo', {}, query, 5).then(() => null, (cause: unknown) => cause)
            expect(talosWebFailureCode(error)).toBe('TALOS_SEARCH_BLOCKED:202')
            expect(String(error)).toMatch(/resting: no request was sent/u)
            expect(String(error)).toContain('about 10 min')
        }
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(1)
    })

    it('DDG-REST-02 attempts stopped here do not renew the rest: ten minutes after the refusal it searches again', async () => {
        for (const minute of [3, 6, 9]) {
            vi.setSystemTime(start + minute * MINUTE)
            await expect(runTalosSearch('duckduckgo', {}, 'tower', 5)).rejects.toThrow('TALOS_SEARCH_BLOCKED')
        }
        vi.setSystemTime(start + 10 * MINUTE - 1)
        await expect(runTalosSearch('duckduckgo', {}, 'tower', 5)).rejects.toThrow('about 1 min')
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(1)
        vi.setSystemTime(start + 10 * MINUTE)
        await expect(runTalosSearch('duckduckgo', {}, 'tower', 5)).resolves.toEqual([])
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(2)
    })

    it('DDG-REST-03 another source chosen in Settings works at once', async () => {
        bridge.capacitorRequest.mockResolvedValue({
            status: 200, data: { results: [{ title: 'T', url: 'https://example.org/r', content: 'S' }] },
        })
        const results = await runTalosSearch('tavily', { apiKey: 'tvly-x' }, 'tower', 5)
        expect(results.map((result) => result.url)).toEqual(['https://example.org/r'])
    })

    it('DDG-REST-04 the phone clock moved back does not stretch the rest', async () => {
        vi.setSystemTime(start - 5 * 60 * MINUTE)
        await expect(runTalosSearch('duckduckgo', {}, 'tower', 5)).resolves.toEqual([])
    })
})

/**
 * 0.1.56 (audit riga 45, cura di d88da5720 rifatta): la ricerca era l'unica richiesta del web lasciata al trasporto nativo che
 * segue i rinvii da solo, senza guardarli. Ora i rinvii li segue `runTalosSearch`, uno per uno, ognuno dal controllo unico; l'origine
 * scritta dalla persona può stare nella rete di casa, tutto il resto no; le chiavi non escono verso un'altra origine.
 */
describe('0.1.56 la ricerca e i rinvii, uno per uno', () => {
    beforeEach(() => bridge.capacitorRequest.mockReset())
    const ok = { status: 200, data: { results: [{ title: 'T', url: 'https://example.org/r', content: 'S' }] } }

    it('SEARCH-RT-56-01 il trasporto non segue i rinvii da solo', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce(ok)
        await runTalosSearch('searxng', { endpoint: 'https://searx.example.org' }, 'x', 3)
        expect(bridge.capacitorRequest).toHaveBeenCalledWith(expect.objectContaining({ disableRedirects: true }))
    })

    it('SEARCH-RT-56-02 un istanza in chiaro su internet non parte', async () => {
        await expect(runTalosSearch('searxng', { endpoint: 'http://searx.example.org' }, 'x', 3))
            .rejects.toThrow('TALOS_SEARCH_ENDPOINT_CLEARTEXT_PUBLIC')
        expect(bridge.capacitorRequest).not.toHaveBeenCalled()
    })

    it('SEARCH-RT-56-03 un rinvio verso la rete locale si ferma prima della seconda richiesta', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce({ status: 302, headers: { Location: 'http://127.0.0.1:8888/admin' }, data: '' })
        await expect(runTalosSearch('searxng', { endpoint: 'https://searx.example.org' }, 'x', 3))
            .rejects.toThrow('TALOS_WEB_URL_BLOCKED:address')
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(1)
    })

    it('SEARCH-RT-56-04 AL CONTRARIO: l istanza della persona nella rete di casa segue il suo rinvio dentro la stessa origine', async () => {
        bridge.capacitorRequest
            .mockResolvedValueOnce({ status: 301, headers: { location: '/searx/search?q=x&format=json' }, data: '' })
            .mockResolvedValueOnce(ok)
        const results = await runTalosSearch('searxng', { endpoint: 'http://192.168.1.20:8080' }, 'x', 3)
        expect(results.map((r) => r.url)).toEqual(['https://example.org/r'])
        expect(bridge.capacitorRequest.mock.calls[1]![0]).toMatchObject({ url: 'http://192.168.1.20:8080/searx/search?q=x&format=json', method: 'GET' })
    })

    it('SEARCH-RT-56-05 dalla rete di casa permessa a un altra macchina della rete di casa: no', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce({ status: 302, headers: { location: 'http://192.168.1.21/' }, data: '' })
        await expect(runTalosSearch('searxng', { endpoint: 'http://192.168.1.20:8080' }, 'x', 3))
            .rejects.toThrow('TALOS_WEB_URL_BLOCKED:address')
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(1)
    })

    it('SEARCH-RT-56-06 verso un altra origine pubblica si segue, ma la chiave resta a casa', async () => {
        bridge.capacitorRequest
            .mockResolvedValueOnce({ status: 307, headers: { location: 'https://mirror.example.net/search' }, data: '' })
            .mockResolvedValueOnce(ok)
        await runTalosSearch('tavily', { apiKey: 'tvly-segreta' }, 'x', 3)
        const seconda = bridge.capacitorRequest.mock.calls[1]![0] as { url: string, method: string, headers: Record<string, string>, data?: unknown }
        expect(seconda).toMatchObject({ url: 'https://mirror.example.net/search', method: 'POST' })
        expect(seconda.data).toBeDefined()
        expect(JSON.stringify(seconda.headers)).not.toContain('tvly-segreta')
    })

    it('SEARCH-RT-56-07 da https a http no', async () => {
        bridge.capacitorRequest.mockResolvedValueOnce({ status: 302, headers: { location: 'http://searx.example.org/search' }, data: '' })
        await expect(runTalosSearch('searxng', { endpoint: 'https://searx.example.org' }, 'x', 3))
            .rejects.toThrow('TALOS_WEB_REDIRECT_DOWNGRADE')
    })

    it('SEARCH-RT-56-08 al massimo 5 rinvii, e un rinvio senza destinazione si ferma', async () => {
        bridge.capacitorRequest.mockImplementation(async (r: { url: string }) => ({
            status: 302, headers: { location: `${r.url.split('?')[0]}x` }, data: '',
        }))
        await expect(runTalosSearch('searxng', { endpoint: 'https://searx.example.org' }, 'x', 3))
            .rejects.toThrow('TALOS_WEB_TOO_MANY_REDIRECTS')
        expect(bridge.capacitorRequest).toHaveBeenCalledTimes(6)
        bridge.capacitorRequest.mockReset()
        bridge.capacitorRequest.mockResolvedValueOnce({ status: 302, headers: {}, data: '' })
        await expect(runTalosSearch('searxng', { endpoint: 'https://searx.example.org' }, 'x', 3))
            .rejects.toThrow('TALOS_WEB_REDIRECT_INVALID')
    })

    it('SEARCH-RT-56-09 un 303 dopo un POST diventa GET senza corpo', async () => {
        bridge.capacitorRequest
            .mockResolvedValueOnce({ status: 303, headers: { location: 'https://api.tavily.com/search/v2' }, data: '' })
            .mockResolvedValueOnce(ok)
        await runTalosSearch('tavily', { apiKey: 'tvly-x' }, 'x', 3)
        const seconda = bridge.capacitorRequest.mock.calls[1]![0] as { method: string, data?: unknown, headers: Record<string, string> }
        expect(seconda.method).toBe('GET')
        expect(seconda.data).toBeUndefined()
        // stessa origine: la chiave resta, è la sua casa
        expect(seconda.headers.authorization).toBe('Bearer tvly-x')
    })
})
