import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TALOS_MODELLO_PARAKEET } from '@/lib/voice/modelloParakeet'

/*
 * Riga 285 p3 (Pad 09/12, foto 68-70): Voice said «Not downloaded – Download (670 MB)» with Parakeet's files on the Pad.
 * The screen asked only `disponibile()` (size AND a valid seal), and the seal is written by `verifica`, which ran only
 * inside the download's own watcher: a download that ended while the screen was gone left the files there, unsealed.
 */
const pesiGiusti = Object.fromEntries(TALOS_MODELLO_PARAKEET.file.map((f) => [f.nome, f.byte]))
const impronte = Object.fromEntries(TALOS_MODELLO_PARAKEET.file.map((f) => [f.nome, f.sha256]))
const ponte = {
    file: { ...pesiGiusti } as Record<string, number>,
    sigilli: {} as Record<string, string>,
    stato: vi.fn(async () => ({ file: ponte.file, sigilli: ponte.sigilli, caricato: false })),
    verifica: vi.fn(async () => {
        ponte.sigilli = { ...impronte }
        return { sigilli: ponte.sigilli }
    }),
}

vi.mock('@capacitor/core', async (originale) => ({
    ...(await originale<typeof import('@capacitor/core')>()),
    registerPlugin: () => ponte,
}))

describe('riga 285 p3: the voice model on the device', () => {
    beforeEach(() => {
        ponte.file = { ...pesiGiusti }
        ponte.sigilli = {}
        ponte.stato.mockClear()
        ponte.verifica.mockClear()
    })

    it('all four files at their exact size but unsealed: verified once, then ready', async () => {
        const { talosModelloVocalePronto } = await import('@/services/asrModelInstall')
        await expect(talosModelloVocalePronto()).resolves.toBe(true)
        expect(ponte.verifica).toHaveBeenCalledTimes(1)
    })

    it('a file short of its size (an interrupted download) is never hashed and stays «not downloaded»', async () => {
        ponte.file = { ...pesiGiusti, 'encoder.int8.onnx': 300_000_000 }
        const { talosModelloVocalePronto } = await import('@/services/asrModelInstall')
        await expect(talosModelloVocalePronto()).resolves.toBe(false)
        expect(ponte.verifica).not.toHaveBeenCalled()
    })

    it('files whose fingerprint is wrong stay «not downloaded»', async () => {
        ponte.verifica.mockImplementationOnce(async () => ({ sigilli: {} }))
        const { talosModelloVocalePronto } = await import('@/services/asrModelInstall')
        await expect(talosModelloVocalePronto()).resolves.toBe(false)
    })
})
