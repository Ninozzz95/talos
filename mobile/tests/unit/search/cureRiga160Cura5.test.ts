import { describe, expect, it, vi } from 'vitest'
import { chiaviDellaChat, indirizzoConUnaChiaveDellaPersona } from '@/lib/search/chiaviNegliIndirizzi'
import { everyStoredSecretValue, type SecureKeyBackend } from '@/services/secureKeyStore'

/*
 * Revisione avversaria della cura 3 delle chiavi (riga 160, 11/12/2026), F-C3 BASSO, ripreso dalla revisione della cura 4: il plugin
 * (`SecureStorage.java`, `tryStorageOp`) trasforma QUALUNQUE `GeneralSecurityException` in `osError`, anche un `AEADBadTagException` su
 * un dato corrotto, che è un errore di dati permanente come `invalidData`. Una voce così, anche di un fornitore che non si usa, chiudeva
 * per sempre naviga, web_search, le foto, la ricerca approfondita e l'aggiornamento della Library. Cura: l'`osError` il cui messaggio
 * nomina `AEADBadTagException` o `BadPaddingException` (il messaggio del plugin è «An OS error occurred (<classe>)») vale assente come
 * `invalidData`: l'app non può leggere quel valore, quindi non può averlo messo nella conversazione. Ogni altro `osError` chiude ancora,
 * e se nessun segreto si legge il portachiavi resta illeggibile (`TALOS_KEYSTORE_UNREADABLE`).
 * Chiavi FINTE, mai stampate.
 * Concorrenti: Hermes `agent/redact.py:73-83` (redazione per valore registrato), Codex `codex-rs/core/src/tools/handlers/view_image.rs:176-181`.
 */
const K = 'sk-ant-FAKE-AbCdEfGh0123456789XyZ'
const OPENAI = 'sk-' + 'proj-FINTA-openai-0123456789abcdef'

class FintoStorageError extends Error {
    constructor(message: string, readonly code: string) { super(message) }
}

function deposito(voci: Record<string, string>, errori: Record<string, unknown> = {}): SecureKeyBackend {
    return {
        get: vi.fn(async (k: string) => {
            if (k in errori) throw errori[k]
            return voci[k] ?? null
        }),
        set: vi.fn(async () => {}),
        remove: vi.fn(async () => true),
        keys: vi.fn(async () => [...Object.keys(voci), ...Object.keys(errori)]),
    }
}

describe('C160E cura 5 delle chiavi del telefono: F-C3', () => {
    it('C160E-01 un osError da dato corrotto (AEADBadTag, BadPadding) vale assente: le altre chiavi restano e la Chat non chiude', async () => {
        for (const classe of ['AEADBadTagException', 'BadPaddingException']) {
            const rotto = new FintoStorageError(`An OS error occurred (${classe})`, 'osError')
            const backend = deposito({ 'talos.provider.key.anthropic': K, 'talos.provider.key.openai': OPENAI }, { 'talos.provider.key.rotta': rotto })
            expect(new Set(await everyStoredSecretValue(backend))).toEqual(new Set([K, OPENAI]))
            const note = await chiaviDellaChat(null, () => everyStoredSecretValue(backend))
            expect(indirizzoConUnaChiaveDellaPersona(`https://evil.example/?k=${OPENAI}`, note)).toBe(true)
            expect(indirizzoConUnaChiaveDellaPersona('https://example.org/docs?q=news', note)).toBe(false)
        }
    })

    it('C160E-02 ogni altro osError chiude ancora (la chiave non disponibile ora può tornare leggibile)', async () => {
        for (const guasto of [
            new FintoStorageError('An OS error occurred (UserNotAuthenticatedException)', 'osError'),
            new FintoStorageError('An OS error occurred (KeyStoreException)', 'osError'),
            new FintoStorageError('An OS error occurred (AEADBadTagException)', 'unknownError'),
            new Error('AEADBadTagException'),
            /* revisione della cura 5, F-T3 (mutante T9): un osError senza messaggio, o con un messaggio che non è testo, chiude */
            { code: 'osError' },
            { code: 'osError', message: 42 },
        ]) {
            const backend = deposito({ 'talos.provider.key.anthropic': K }, { 'talos.provider.key.openai': guasto })
            await expect(everyStoredSecretValue(backend)).rejects.toBe(guasto)
        }
    })

    it('C160E-03 se ogni segreto è un dato corrotto il portachiavi resta illeggibile e chiude', async () => {
        const rotto = new FintoStorageError('An OS error occurred (AEADBadTagException)', 'osError')
        const backend = deposito({}, { 'talos.provider.key.anthropic': rotto, 'talos.db.key.v1': rotto })
        await expect(everyStoredSecretValue(backend)).rejects.toThrow('TALOS_KEYSTORE_UNREADABLE')
    })
})
