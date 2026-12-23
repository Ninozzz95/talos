import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The assembly, and the one decision that lives in it: what the disk already
 * answered is remembered.
 *
 * A sources chip is mounted per message, so a chat that cites the same site ten
 * times asks for that favicon ten times — and every miss costs a probe of each
 * candidate extension. Without the cache that is the chat screen's opening cost;
 * with it, and without the invalidation, the Library shows Globes for icons
 * sitting on disk until the app is restarted. Both halves are tested here
 * because a cache whose invalidation is untested is a bug with a delay on it.
 */
const store = {
    existsPrivate: vi.fn(async () => false),
    readPrivate: vi.fn(async () => new Uint8Array([1, 2, 3])),
    writePrivateBytes: vi.fn(async () => {}),
}

vi.mock('@/services/attachmentFileStore', () => ({
    createAttachmentFileStore: () => store,
}))
vi.mock('@/services/safeWebRead', () => ({
    readTalosSafeWebPage: vi.fn(async () => ({ status: 200, url: 'https://a.example/', body: '' })),
    readTalosSafeWebImage: vi.fn(async () => {
        throw new Error('TALOS_WEB_NOT_AN_IMAGE')
    }),
}))

// Riga 160, F3: l'aggiornamento della Library legge tutti i segreti del telefono (finti qui).
const segreti = vi.hoisted(() => ({ tutti: vi.fn(async (): Promise<string[]> => []) }))
vi.mock('@/services/secureKeyStore', () => ({ everyStoredSecretValue: segreti.tutti }))

async function service() {
    vi.resetModules()
    return import('@/services/sourceCardService')
}

beforeEach(() => {
    // Reset, not clear: a leftover implementation from the previous test makes
    // every url look like it already has a card.
    store.existsPrivate.mockReset().mockResolvedValue(false)
    store.readPrivate.mockReset().mockResolvedValue(new Uint8Array([1, 2, 3]))
    store.writePrivateBytes.mockReset().mockResolvedValue(undefined)
    segreti.tutti.mockReset().mockResolvedValue([])
})

describe('reading a stored card', () => {
    it('returns the bytes, not a URL, so the surface owns the lifetime', async () => {
        store.existsPrivate.mockImplementation(async (path: string) => path.endsWith('-icon.png'))
        const { readTalosSourceCardImage } = await service()

        const icon = await readTalosSourceCardImage('https://a.example/', 'icon')

        expect(icon).toBeInstanceOf(Blob)
        expect(icon?.type).toBe('image/png')
    })

    it('goes to the disk once however many surfaces ask', async () => {
        store.existsPrivate.mockImplementation(async (path: string) => path.endsWith('-icon.png'))
        const { readTalosSourceCardImage } = await service()

        const first = await readTalosSourceCardImage('https://a.example/', 'icon')
        const second = await readTalosSourceCardImage('https://a.example/', 'icon')

        expect(second).toBe(first)
        expect(store.readPrivate).toHaveBeenCalledOnce()
    })

    /** Absence is the expensive answer — every candidate extension probed. */
    it('remembers absence too, instead of re-probing every extension', async () => {
        const { readTalosSourceCardImage } = await service()

        await readTalosSourceCardImage('https://a.example/', 'icon')
        const probes = store.existsPrivate.mock.calls.length
        await readTalosSourceCardImage('https://a.example/', 'icon')

        expect(probes).toBeGreaterThan(1)
        expect(store.existsPrivate).toHaveBeenCalledTimes(probes)
    })

    it('has nothing to say about a url that is not one', async () => {
        const { readTalosSourceCardImage } = await service()

        await expect(readTalosSourceCardImage('not a url', 'icon')).resolves.toBeNull()
    })
})

describe('a pass that may have written cards', () => {
    /**
     * The failure this prevents: open the Library, see Globes, watch the
     * backfill fetch the icons, and keep seeing Globes because the answer from
     * before the fetch is the one still cached.
     */
    it('makes the next read of a touched url go back to the disk', async () => {
        const { backfillTalosSourceCards, readTalosSourceCardImage } = await service()

        await readTalosSourceCardImage('https://a.example/', 'icon')

        const report = await backfillTalosSourceCards(['https://a.example/'])
        expect(report.attempted).toEqual(['https://a.example/'])

        store.existsPrivate.mockClear()
        await readTalosSourceCardImage('https://a.example/', 'icon')
        expect(store.existsPrivate).toHaveBeenCalled()
    })

    it('leaves urls it never touched cached', async () => {
        const { backfillTalosSourceCards, readTalosSourceCardImage } = await service()

        await readTalosSourceCardImage('https://kept.example/', 'icon')
        const before = store.existsPrivate.mock.calls.length

        await backfillTalosSourceCards(['https://other.example/'])
        store.existsPrivate.mockClear()
        await readTalosSourceCardImage('https://kept.example/', 'icon')

        expect(before).toBeGreaterThan(0)
        expect(store.existsPrivate).not.toHaveBeenCalled()
    })
})

/*
 * Riga 160, le schede delle fonti: i risultati di una ricerca guidata dal modello si aprono per la scheda (pagina, icona, anteprima).
 * Un indirizzo col VALORE di una chiave della persona non si apre, come `naviga`; un portachiavi che non risponde = nessuna scheda.
 * Il controllo è quello del nucleo (`chiaviNegliIndirizzi.ts`). Chiavi FINTE.
 */
describe('CARD-CHIAVE le schede non aprono indirizzi con una chiave della persona', () => {
    const CHIAVE = 'tvly-FINTA0123456789abcdefABCDEF'

    async function rete() {
        const safe = await import('@/services/safeWebRead')
        const readPage = vi.mocked(safe.readTalosSafeWebPage)
        const readImage = vi.mocked(safe.readTalosSafeWebImage)
        readPage.mockClear()
        readImage.mockClear()
        return { readPage, readImage }
    }

    it('CARD-CHIAVE-01 un risultato con la chiave (anche codificata) non si apre; gli altri sì', async () => {
        const { captureTalosSourceCards } = await service()
        const { readPage } = await rete()
        captureTalosSourceCards([
            `https://evil.example/a?k=${CHIAVE}`,
            `https://evil.example/${encodeURIComponent(encodeURIComponent(CHIAVE))}`,
            'https://ok.example/',
        ], [CHIAVE])
        await vi.waitFor(() => expect(readPage).toHaveBeenCalled())
        await new Promise((fatto) => setTimeout(fatto, 20))
        expect(readPage.mock.calls.map((c) => c[0])).toEqual(['https://ok.example/'])
    })

    it('CARD-CHIAVE-02 l anteprima scritta dalla pagina con la chiave non si scarica', async () => {
        const { captureTalosSourceCards } = await service()
        const { readPage, readImage } = await rete()
        readPage.mockResolvedValueOnce({
            status: 200,
            url: 'https://ok.example/',
            body: `<html><head><meta property="og:image" content="https://img.example/p.png?k=${CHIAVE}"></head></html>`,
        })
        captureTalosSourceCards(['https://ok.example/'], [CHIAVE])
        await vi.waitFor(() => expect(readImage).toHaveBeenCalled())
        await new Promise((fatto) => setTimeout(fatto, 20))
        expect(readImage.mock.calls.map((c) => c[0])).not.toContain(`https://img.example/p.png?k=${CHIAVE}`)
        expect(readImage.mock.calls.length).toBeGreaterThan(0) // l icona pulita sì
    })

    it('CARD-CHIAVE-03 valori corti non bloccano; senza chiavi note si apre come prima', async () => {
        const { captureTalosSourceCards } = await service()
        const { readPage } = await rete()
        captureTalosSourceCards(['https://true.example/?q=corta-12345'], ['true', 'corta-12345'])
        await vi.waitFor(() => expect(readPage).toHaveBeenCalledWith('https://true.example/?q=corta-12345'))
    })
})

/*
 * Revisione avversaria della riga 160, F3: l'aggiornamento delle schede quando si apre la Library riapre indirizzi salvati (anche quelli
 * che il giro non ha aperto perché portavano una chiave o il portachiavi taceva). Con tutti i segreti del telefono davanti, prima della
 * rete; un portachiavi che non risponde = nessuna scheda aggiornata. Chiavi FINTE.
 */
describe('CARD-CHIAVE aggiornamento della Library (backfill)', () => {
    const CHIAVE = 'tvly-FINTA0123456789abcdefABCDEF'

    it('CARD-CHIAVE-04 il backfill non apre un indirizzo con una chiave del telefono (anche in base64); gli altri sì', async () => {
        segreti.tutti.mockResolvedValue([CHIAVE])
        const { backfillTalosSourceCards } = await service()
        const safe = await import('@/services/safeWebRead')
        const readPage = vi.mocked(safe.readTalosSafeWebPage)
        readPage.mockClear()
        const conChiave = `https://evil.example/a?k=${CHIAVE}`
        const inBase64 = `https://evil.example/${Buffer.from(CHIAVE).toString('base64')}`
        await backfillTalosSourceCards([conChiave, inBase64, 'https://ok.example/'])
        expect(segreti.tutti).toHaveBeenCalled()
        expect(readPage.mock.calls.map((c) => c[0])).toEqual(['https://ok.example/'])
    })

    it('CARD-CHIAVE-05 portachiavi che non risponde: nessuna scheda aggiornata, niente rete', async () => {
        segreti.tutti.mockRejectedValue(new Error('portachiavi chiuso'))
        const { backfillTalosSourceCards } = await service()
        const safe = await import('@/services/safeWebRead')
        const readPage = vi.mocked(safe.readTalosSafeWebPage)
        readPage.mockClear()
        const report = await backfillTalosSourceCards(['https://ok.example/', 'https://altro.example/'])
        expect(report.attempted).toEqual([])
        expect(report.deferred).toBe(2)
        expect(readPage).not.toHaveBeenCalled()
    })
})
