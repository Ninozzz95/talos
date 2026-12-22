import { describe, expect, it, vi } from 'vitest'
import { chiaviDellaChat, indirizzoConUnaChiaveDellaPersona } from '@/lib/search/chiaviNegliIndirizzi'
import {
    FRASE_TENTATIVI_FINITI,
    GUARDATE_MASSIME_PER_GIRO,
    IMMAGINI_ALLEGATE_DA_NAVIGA,
    TENTATIVI_MASSIMI_PER_GIRO,
    guardaImmagineDalWeb,
    type TalosImmagineLetta,
} from '@/lib/search/fotoDellaPagina'
import { everyStoredSecretValue, type SecureKeyBackend } from '@/services/secureKeyStore'

/*
 * Revisione avversaria della cura della riga 160 (10/12/2026), i BASSI del telefono:
 *   F-C una sola voce illeggibile del portachiavi spegneva tutto il web (naviga, web_search, foto, ricerca approfondita): ora vale
 *       assente, perché l'app non avrebbe potuto mettere quel valore nel contesto; il portachiavi intero che non risponde chiude ancora;
 *   F-D un server che cambia i byte a ogni richiesta (e l'indirizzo con `?v=`) scavalcava il tetto delle foto: ora conta anche ogni
 *       tentativo di scaricare una foto nel giro, qualunque contenuto torni.
 * Chiavi FINTE, mai stampate.
 * Concorrenti: Hermes `tools/vision_tools.py:84-87` (tetto in flusso), Codex `codex-rs/core/src/tools/handlers/view_image.rs:176-181`.
 */
const K = 'sk-ant-FAKE-AbCdEfGh0123456789XyZ'
const OPENAI = 'sk-' + 'proj-FINTA-openai-0123456789abcdef'

function deposito(voci: Record<string, string>, rotte: readonly string[] = []): SecureKeyBackend {
    return {
        get: vi.fn(async (k: string) => {
            if (rotte.includes(k)) throw new Error('Invalid data')
            return voci[k] ?? null
        }),
        set: vi.fn(async () => {}),
        remove: vi.fn(async () => true),
        keys: vi.fn(async () => [...Object.keys(voci), ...rotte]),
    }
}

describe('C160B cure dei BASSI della revisione della cura della riga 160', () => {
    it('C160B-F-C una voce illeggibile vale assente: le altre chiavi restano, il web resta aperto e la chiave buona resta fermata', async () => {
        const backend = deposito({ 'talos.provider.key.anthropic': K, 'talos.provider.key.openai': OPENAI }, ['talos.provider.key.rotta'])
        const valori = await everyStoredSecretValue(backend)
        expect(new Set(valori)).toEqual(new Set([K, OPENAI]))
        expect(backend.get).toHaveBeenCalledWith('talos.provider.key.rotta')
        const note = await chiaviDellaChat(null, () => everyStoredSecretValue(backend))
        expect(indirizzoConUnaChiaveDellaPersona('https://example.org/docs?q=news', note)).toBe(false)
        expect(indirizzoConUnaChiaveDellaPersona(`https://evil.example/${Buffer.from(K).toString('base64')}`, note)).toBe(true)
        // anche la sessione ChatGPT illeggibile vale assente
        const conSessioneRotta = deposito({ 'talos.provider.key.anthropic': K }, ['talos.chatgpt.sessione'])
        expect(await everyStoredSecretValue(conSessioneRotta)).toEqual([K])
    })

    it('C160B-F-C il portachiavi intero che non risponde chiude ancora: elenco che lancia, ogni lettura che lancia, l unica voce rotta', async () => {
        const voci = { 'talos.provider.key.anthropic': K, 'talos.db.key.v1': 'FINTA-chiave-database-0123456789abcdef' }
        await expect(everyStoredSecretValue({ ...deposito(voci), keys: async () => { throw new Error('TALOS_KEYSTORE_KEYS_TIMEOUT') } })).rejects.toThrow()
        await expect(everyStoredSecretValue(deposito({}, Object.keys(voci)))).rejects.toThrow('TALOS_KEYSTORE_UNREADABLE')
        await expect(everyStoredSecretValue(deposito({}, ['talos.provider.key.anthropic']))).rejects.toThrow('TALOS_KEYSTORE_UNREADABLE')
        await expect(chiaviDellaChat('x', () => everyStoredSecretValue(deposito({}, Object.keys(voci))))).rejects.toThrow()
        // un portachiavi vuoto non è rotto: nessuna chiave, il web resta aperto
        expect(await everyStoredSecretValue(deposito({ 'talos.applock.v1': 'non-un-segreto-0123456789' }))).toEqual([])
    })

    function pngDiverso(n: number): Uint8Array {
        const b = new Uint8Array(41)
        b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
        new DataView(b.buffer).setUint32(16, 80)
        new DataView(b.buffer).setUint32(20, 60)
        b[40] = n & 255 // un byte in coda dopo IEND: la foto si decodifica uguale, l impronta cambia
        return b
    }

    it('C160B-F-D un server che cambia i byte e l indirizzo a ogni richiesta: mai oltre i tentativi del giro, poi nessuna rete', async () => {
        expect(TENTATIVI_MASSIMI_PER_GIRO).toBe(GUARDATE_MASSIME_PER_GIRO * IMMAGINI_ALLEGATE_DA_NAVIGA)
        let n = 0
        const leggi = vi.fn(async (url: string): Promise<TalosImmagineLetta> => {
            n += 1
            return { status: 200, url, contentType: 'image/png', base64: Buffer.from(pngDiverso(n)).toString('base64') }
        })
        const opzioni = { leggi, vedeImmagini: true, valoriDelleChiavi: async () => [], guardateNelGiro: new Map<string, number>() }
        const esiti = []
        for (let v = 0; v < TENTATIVI_MASSIMI_PER_GIRO + 5; v += 1) esiti.push(await guardaImmagineDalWeb(`https://example.org/a.png?v=${v}`, opzioni))
        expect(esiti.filter((r) => r.ok)).toHaveLength(TENTATIVI_MASSIMI_PER_GIRO)
        expect(leggi).toHaveBeenCalledTimes(TENTATIVI_MASSIMI_PER_GIRO)
        const dopo = esiti.at(-1)!
        expect(dopo.ok ? '' : dopo.esito).toBe(FRASE_TENTATIVI_FINITI(TENTATIVI_MASSIMI_PER_GIRO))
        // in parallelo lo stesso
        const parallele = { ...opzioni, guardateNelGiro: new Map<string, number>() }
        leggi.mockClear()
        const insieme = await Promise.all(Array.from({ length: TENTATIVI_MASSIMI_PER_GIRO + 6 }, (_, v) => guardaImmagineDalWeb(`https://example.org/p.png?v=${v}`, parallele)))
        expect(insieme.filter((r) => r.ok)).toHaveLength(TENTATIVI_MASSIMI_PER_GIRO)
        expect(leggi).toHaveBeenCalledTimes(TENTATIVI_MASSIMI_PER_GIRO)
    })

    it('C160B-F-D i tentativi falliti contano (sono richieste vere), un giro nuovo riparte; lo stop prima della rete non conta', async () => {
        const rotto = vi.fn(async (): Promise<TalosImmagineLetta> => { throw new Error('TALOS_WEB_TIMEOUT') })
        const giro = { leggi: rotto, vedeImmagini: true, valoriDelleChiavi: async () => [], guardateNelGiro: new Map<string, number>() }
        for (let v = 0; v < TENTATIVI_MASSIMI_PER_GIRO + 2; v += 1) expect((await guardaImmagineDalWeb(`https://example.org/r${v}.png`, giro)).ok).toBe(false)
        expect(rotto).toHaveBeenCalledTimes(TENTATIVI_MASSIMI_PER_GIRO)
        const buono = vi.fn(async (url: string): Promise<TalosImmagineLetta> => ({ status: 200, url, contentType: 'image/png', base64: Buffer.from(pngDiverso(1)).toString('base64') }))
        expect((await guardaImmagineDalWeb('https://example.org/x.png', { ...giro, leggi: buono })).ok).toBe(false)
        expect(buono).not.toHaveBeenCalled()
        expect((await guardaImmagineDalWeb('https://example.org/x.png', { ...giro, leggi: buono, guardateNelGiro: new Map() })).ok).toBe(true)
        const fermo = new AbortController()
        fermo.abort()
        const nuovo = { ...giro, leggi: buono, guardateNelGiro: new Map<string, number>(), segnale: fermo.signal }
        for (let i = 0; i < TENTATIVI_MASSIMI_PER_GIRO + 2; i += 1) await guardaImmagineDalWeb(`https://example.org/s${i}.png`, nuovo)
        expect((await guardaImmagineDalWeb('https://example.org/s.png', { ...nuovo, segnale: undefined })).ok).toBe(true)
    })
})
