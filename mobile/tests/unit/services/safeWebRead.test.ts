import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({
    platform: 'web',
    read: vi.fn(),
    readBytes: vi.fn(),
    registerPlugin: vi.fn(),
}))

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        getPlatform: () => native.platform,
    },
    registerPlugin: native.registerPlugin,
}))

import { readTalosSafeWebImage, readTalosSafeWebPage } from '@/services/safeWebRead'

describe('safe native web-read bridge', () => {
    beforeEach(() => {
        native.platform = 'web'
        native.read.mockReset()
        native.registerPlugin.mockReset()
        native.registerPlugin.mockReturnValue({ read: native.read, readBytes: native.readBytes })
    })

    it('SAFE-WEB-01 fails closed off Android without registering an unsafe fallback', async () => {
        await expect(readTalosSafeWebPage('https://example.org/article'))
            .rejects.toThrow('TALOS_SAFE_WEB_READ_UNAVAILABLE')
        expect(native.registerPlugin).not.toHaveBeenCalled()
        expect(native.read).not.toHaveBeenCalled()
    })

    it('SAFE-WEB-02 invokes only the TalosSafeWeb Android plugin', async () => {
        native.platform = 'android'
        native.read.mockResolvedValue({
            status: 200,
            url: 'https://www.example.org/final',
            body: '<html><body>safe</body></html>',
        })

        await expect(readTalosSafeWebPage('https://example.org/start')).resolves.toEqual({
            status: 200,
            url: 'https://www.example.org/final',
            body: '<html><body>safe</body></html>',
        })
        expect(native.registerPlugin).toHaveBeenCalledWith('TalosSafeWeb')
        expect(native.read).toHaveBeenCalledWith({ url: 'https://example.org/start' })
    })

    it('fails closed when the native response shape is incomplete', async () => {
        native.platform = 'android'
        native.read.mockResolvedValue({ status: 200, url: 'https://example.org' })

        await expect(readTalosSafeWebPage('https://example.org'))
            .rejects.toThrow('TALOS_SAFE_WEB_RESPONSE_INVALID')
    })
})


/**
 * 0.1.56 (audit riga 45, cura di d88da5720 rifatta): il ponte verso il lettore nativo è il punto da cui passano TUTTE le letture
 * del web scelte dal modello o da una pagina (naviga, ricerca profonda e sua ricontrolla, foto, schede della Libreria). Il controllo
 * unico (`talosIndirizzoDiReteBloccato`) sta qui, prima della richiesta e sull'indirizzo finale dopo i rinvii.
 */
describe('0.1.56 il controllo unico degli indirizzi davanti al lettore nativo', () => {
    // il ponte resta in memoria dal primo `registerPlugin` del file: le stesse due funzioni finte, azzerate
    const bytes = native.readBytes
    beforeEach(() => {
        native.platform = 'android'
        native.read.mockReset()
        bytes.mockReset()
        native.registerPlugin.mockReset()
        native.registerPlugin.mockReturnValue({ read: native.read, readBytes: bytes })
    })

    it.each([
        ['http://192.168.1.1/admin', 'TALOS_WEB_URL_BLOCKED:address'],
        ['http://127.0.0.1:8080/', 'TALOS_WEB_URL_BLOCKED:address'],
        ['http://[::1]/', 'TALOS_WEB_URL_BLOCKED:address'],
        ['http://router.lan/', 'TALOS_WEB_URL_BLOCKED:hostname'],
        ['https://user:pass@example.org/', 'TALOS_WEB_URL_BLOCKED:credentials'],
        ['file:///data/data/ai.talos/files/x', 'TALOS_WEB_URL_BLOCKED:scheme'],
        ['javascript:alert(1)', 'TALOS_WEB_URL_BLOCKED:scheme'],
    ])('SAFE-WEB-56-01 la pagina %s non parte: %s, il nativo non è chiamato', async (url, codice) => {
        await expect(readTalosSafeWebPage(url)).rejects.toThrow(codice)
        expect(native.read).not.toHaveBeenCalled()
    })

    it('SAFE-WEB-56-02 la foto verso un indirizzo privato non parte', async () => {
        await expect(readTalosSafeWebImage('http://10.0.0.5/foto.png')).rejects.toThrow('TALOS_WEB_URL_BLOCKED:address')
        expect(bytes).not.toHaveBeenCalled()
    })

    it('SAFE-WEB-56-03 un indirizzo finale non pubblico dopo i rinvii viene rifiutato anche se il nativo lo rende', async () => {
        native.read.mockResolvedValue({ status: 200, url: 'http://169.254.169.254/latest/meta-data', body: 'segreto' })
        await expect(readTalosSafeWebPage('https://example.org/rinvia')).rejects.toThrow('TALOS_WEB_URL_BLOCKED:address')
        bytes.mockResolvedValue({ status: 200, url: 'https://u:p@example.org/i.png', contentType: 'image/png', base64: 'AA==' })
        await expect(readTalosSafeWebImage('https://example.org/i.png')).rejects.toThrow('TALOS_WEB_URL_BLOCKED:credentials')
    })

    it('SAFE-WEB-56-04 AL CONTRARIO: una pagina pubblica, anche in http, passa come prima', async () => {
        native.read.mockResolvedValue({ status: 200, url: 'https://www.example.org/fine', body: '<p>ok</p>' })
        await expect(readTalosSafeWebPage('http://example.org/inizio')).resolves.toMatchObject({ url: 'https://www.example.org/fine' })
        expect(native.read).toHaveBeenCalledWith({ url: 'http://example.org/inizio' })
    })
})
