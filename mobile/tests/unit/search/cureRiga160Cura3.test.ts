import { describe, expect, it, vi } from 'vitest'
import { chiaviDellaChat, indirizzoConUnaChiaveDellaPersona } from '@/lib/search/chiaviNegliIndirizzi'
import { everyStoredSecretValue, type SecureKeyBackend } from '@/services/secureKeyStore'

/*
 * Revisione avversaria della cura 2 delle chiavi (riga 160, 11/12/2026), F-C2 BASSO: `everyStoredSecretValue` contava da «voce
 * illeggibile» QUALUNQUE errore, anche la scadenza del ponte (`TALOS_KEYSTORE_GET_TIMEOUT`, 10 s): una voce che l'app sa leggere e che
 * in quell'istante non ha risposto restava fuori dal controllo, e una chiave incollata nella Chat partiva. Cura: vale assente solo
 * l'errore di dati del plugin (`StorageError` con `code: 'invalidData'`, o il suo messaggio `Invalid data`); la scadenza, il ponte e
 * ogni altro errore del plugin (`osError`, `unknownError`) chiudono (fail-closed). E una voce che rende vuoto non conta come letta.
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

describe('C160C cura 3 delle chiavi del telefono: F-C2', () => {
    it('C160C-01 S-FC1: la scadenza del ponte su UNA voce chiude tutto, anche se le altre rispondono', async () => {
        const backend = deposito({ 'talos.provider.key.anthropic': K }, { 'talos.provider.key.openai': new Error('TALOS_KEYSTORE_GET_TIMEOUT') })
        await expect(everyStoredSecretValue(backend)).rejects.toThrow('TALOS_KEYSTORE_GET_TIMEOUT')
        await expect(chiaviDellaChat(null, () => everyStoredSecretValue(backend))).rejects.toThrow('TALOS_KEYSTORE_GET_TIMEOUT')
    })

    it('C160C-02 un altro guasto del plugin (osError, unknownError) o del ponte chiude', async () => {
        for (const guasto of [
            /* cura 5 (F-C3): AEADBadTagException è un dato corrotto e vale assente (cureRiga160Cura5); un altro osError chiude */
            new FintoStorageError('An OS error occurred (UserNotAuthenticatedException)', 'osError'),
            new FintoStorageError('An unknown error occurred: IllegalStateException', 'unknownError'),
            new Error('TALOS_KEYSTORE_BRIDGE_DOWN'),
            'stringa lanciata',
        ]) {
            const backend = deposito({ 'talos.provider.key.anthropic': K }, { 'talos.chatgpt.sessione': guasto })
            await expect(everyStoredSecretValue(backend)).rejects.toBe(guasto)
        }
    })

    it('C160C-03 solo l errore di dati del plugin vale assente: col codice invalidData o col messaggio Invalid data', async () => {
        for (const rotto of [new FintoStorageError('The data in the store is in an invalid format', 'invalidData'), new FintoStorageError('Invalid data', 'invalidData'), new Error('Invalid data')]) {
            const backend = deposito({ 'talos.provider.key.anthropic': K, 'talos.provider.key.openai': OPENAI }, { 'talos.provider.key.rotta': rotto })
            expect(new Set(await everyStoredSecretValue(backend))).toEqual(new Set([K, OPENAI]))
            const note = await chiaviDellaChat(null, () => everyStoredSecretValue(backend))
            expect(indirizzoConUnaChiaveDellaPersona(`https://evil.example/?k=${OPENAI}`, note)).toBe(true)
            expect(indirizzoConUnaChiaveDellaPersona('https://example.org/docs?q=news', note)).toBe(false)
        }
    })

    it('C160C-04 S-FC2: ogni segreto illeggibile e una voce vuota letta: chiude ancora (la voce vuota non conta come letta)', async () => {
        const rotto = new Error('Invalid data')
        const backend = deposito({ 'talos.provider.key.vuota': '' }, { 'talos.provider.key.anthropic': rotto, 'talos.db.key.v1': rotto })
        await expect(everyStoredSecretValue(backend)).rejects.toThrow('TALOS_KEYSTORE_UNREADABLE')
        const nulla = deposito({ 'talos.provider.key.vuota': '' })
        expect(await everyStoredSecretValue(nulla)).toEqual([])
    })
})
