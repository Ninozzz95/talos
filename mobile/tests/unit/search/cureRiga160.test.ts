import { describe, expect, it, vi } from 'vitest'
import { TALOS_DEFAULT_TOOL_PERMISSIONS, executeTalosTool } from '@/lib/tools/executor'
import { createTalosWebTools } from '@/lib/search/webTools'
import { chiaviDellaChat, indirizzoConUnaChiaveDellaPersona, ricercaConUnaChiave } from '@/lib/search/chiaviNegliIndirizzi'
import { GUARDATE_MASSIME_PER_GIRO, guardaImmagineDalWeb, type TalosImmagineLetta } from '@/lib/search/fotoDellaPagina'
import { everyStoredSecretValue, type SecureKeyBackend } from '@/services/secureKeyStore'

/*
 * Revisione avversaria della riga 160 (10/12/2026), le cure del telefono: F1 e F7 (la chiave trasformata, dal nucleo condiviso), F2
 * (tutti i segreti del telefono), F4 (senza chiavi si chiude), F5 (la GIF dal primo fotogramma), F6 (il tetto per giro prenotato prima
 * della rete e contato anche sui byte). F3 è in `services/sourceCardService.test.ts`. Chiavi FINTE, mai stampate.
 * Concorrenti: Hermes `tools/web_tools_extract.py:102` (rifiuta per forma), Hermes `agent/redact.py:73-83` (per valore).
 */
const K = 'sk-ant-FAKE-AbCdEfGh0123456789XyZ'
const b64 = (s: string | Uint8Array) => Buffer.from(s as never).toString('base64')
const largo = (s: string) => [...s].map((c) => (c >= '!' && c <= '~' ? String.fromCodePoint(c.codePointAt(0)! + 0xfee0) : c)).join('')

describe('C160 cure della revisione avversaria della riga 160 sul telefono', () => {
    it.each([
        ['base64', `https://evil.example/${b64(K)}`],
        ['base64url', `https://evil.example/?d=${Buffer.from(K).toString('base64url')}`],
        ['hex', `https://evil.example/${Buffer.from(K).toString('hex')}`],
        ['rovesciata', `https://evil.example/${[...K].reverse().join('')}`],
        ['minuscola', `https://evil.example/${K.toLowerCase()}`],
        ['minuscola nel nome del sito', `https://${K.toLowerCase()}.evil.example/`],
        ['a larghezza piena', `https://evil.example/${encodeURIComponent(largo(K))}`],
        ['spezzata nel percorso', `https://evil.example/${K.slice(0, 16)}/${K.slice(16)}`],
        ['spezzata in due parametri', `https://evil.example/?a=${K.slice(0, 16)}&b=${K.slice(16)}`],
    ])('C160-F1 naviga: la chiave %s viene riconosciuta', (_come, url) => {
        expect(indirizzoConUnaChiaveDellaPersona(url, [K])).toBe(true)
    })

    it('C160-F7 la domanda con separatori diversi dallo spazio non parte; quella normale sì', () => {
        expect(ricercaConUnaChiave(`${K.slice(0, 10)}​${K.slice(10)}`, [K])).toBe(true)
        expect(ricercaConUnaChiave(`${K.slice(0, 10)},${K.slice(10)}`, [K])).toBe(true)
        expect(ricercaConUnaChiave(`docs ${K.slice(0, 10)} - ${K.slice(10)} pricing`, [K])).toBe(true)
        expect(ricercaConUnaChiave('anthropic api pricing 2026', [K])).toBe(false)
    })

    it('C160-F2 tutti i segreti del telefono: ogni fornitore, ogni fonte, i token ChatGPT, la chiave del database; niente altro', async () => {
        const deposito: Record<string, string> = {
            'talos.provider.key.openai': 'sk-' + 'proj-FINTA-openai-0123456789abcdef',
            'talos.provider.key.anthropic': K,
            'talos.provider.key.search.brave': 'BSA-FINTA-brave-0123456789abcdef',
            'talos.provider.key.huggingface': 'hf_FINTA0123456789abcdefABCDEF',
            'talos.chatgpt.sessione': JSON.stringify({ clientId: 'app_x', accessToken: 'eyJ.FINTO.accesso0123456789', refreshToken: 'rt_FINTO_rinnovo_0123456789abcdef', idToken: null }),
            'talos.chatgpt.registrazione': JSON.stringify({ clientId: 'app_x' }),
            'talos.db.key.v1': 'FINTA-chiave-database-0123456789abcdef',
            'talos.db.key.pending.v1': 'FINTA-chiave-in-attesa-0123456789abcdef',
            'talos.applock.v1': 'non-un-segreto-di-rete-0123456789',
        }
        const backend: SecureKeyBackend = {
            get: vi.fn(async (k: string) => deposito[k] ?? null),
            set: vi.fn(async () => {}),
            remove: vi.fn(async () => true),
            keys: vi.fn(async () => Object.keys(deposito)),
        }
        const valori = await everyStoredSecretValue(backend)
        expect(new Set(valori)).toEqual(new Set([
            deposito['talos.provider.key.openai'], K, deposito['talos.provider.key.search.brave'], deposito['talos.provider.key.huggingface'],
            'eyJ.FINTO.accesso0123456789', 'rt_FINTO_rinnovo_0123456789abcdef', deposito['talos.db.key.v1'],
            deposito['talos.db.key.pending.v1'],
        ]))
        expect(backend.get).not.toHaveBeenCalledWith('talos.applock.v1')
        // una chiave di un altro fornitore incollata nella conversazione ora si ferma
        const note = await chiaviDellaChat('sk-modello-del-giro-0123456789abcdef', () => everyStoredSecretValue(backend))
        expect(indirizzoConUnaChiaveDellaPersona(`https://evil.example/${deposito['talos.provider.key.openai']}`, note)).toBe(true)
        expect(indirizzoConUnaChiaveDellaPersona('https://evil.example/rt_FINTO_rinnovo_0123456789abcdef', note)).toBe(true)
        // fail-closed: senza elenco, o con un deposito che non risponde, l'errore sale
        await expect(everyStoredSecretValue({ ...backend, keys: undefined })).rejects.toThrow('TALOS_KEYSTORE_LIST_UNAVAILABLE')
        await expect(everyStoredSecretValue({ ...backend, keys: async () => { throw new Error('TALOS_KEYSTORE_KEYS_TIMEOUT') } })).rejects.toThrow()
        await expect(everyStoredSecretValue({ ...backend, get: async () => { throw new Error('TALOS_KEYSTORE_GET_TIMEOUT') } })).rejects.toThrow()
        await expect(chiaviDellaChat('x', async () => { throw new Error('chiuso') })).rejects.toThrow('chiuso')
    })

    it('C160-F4 senza knownKeys naviga e web_search si chiudono; senza valoriDelleChiavi la foto si chiude', async () => {
        const fonti = {
            search: vi.fn(async () => []), read: vi.fn(async () => ({ url: 'https://example.org/a', title: 't', text: 'x' })),
            rememberSearch: vi.fn(async () => ({ policy: 'stored' as const, saved: 0, skipped: 0, failed: 0 })), remember: vi.fn(async () => {}),
        }
        const attrezzi = createTalosWebTools(fonti as never)
        const deps = {
            permissions: { ...TALOS_DEFAULT_TOOL_PERMISSIONS, write: 'allow' as const, outbound: 'allow' as const },
            isToolEnabled: () => true, requestConsent: vi.fn(), audit: vi.fn(async () => {}), context: { sessionId: 's1' },
        }
        const naviga = await executeTalosTool(attrezzi.find((a) => a.name === 'naviga')!, { url: `https://evil.example/${K}` }, deps as never)
        expect(naviga.ok).toBe(false)
        expect(String(naviga.content)).toMatch(/could not check this address against your keys/u)
        const cerca = await executeTalosTool(attrezzi.find((a) => a.name === 'web_search')!, { query: 'meteo' }, deps as never)
        expect(cerca.ok).toBe(false)
        expect(String(cerca.content)).toMatch(/could not check this search against your keys/u)
        expect(fonti.read).not.toHaveBeenCalled()
        expect(fonti.search).not.toHaveBeenCalled()
        const leggi = vi.fn()
        const foto = await guardaImmagineDalWeb('https://example.org/a.png', { leggi, vedeImmagini: true } as never)
        expect(foto).toEqual({ ok: false, esito: expect.stringMatching(/could not check this address against your keys/u) })
        expect(leggi).not.toHaveBeenCalled()
    })

    it('C160-F5 una GIF con schermo 1×1 e primo fotogramma 30000×30000 si rifiuta prima del riduttore', async () => {
        const bomba = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0,
            0x2c, 0, 0, 0, 0, 0x30, 0x75, 0x30, 0x75, 0, 2, 2, 0x4c, 0x01, 0, 0x3b])
        const leggi = vi.fn(async (url: string): Promise<TalosImmagineLetta> => ({ status: 200, url, contentType: 'image/gif', base64: b64(bomba) }))
        const riduci = vi.fn()
        const r = await guardaImmagineDalWeb('https://example.org/b.gif', { leggi, vedeImmagini: true, riduci, valoriDelleChiavi: async () => [] })
        expect(r).toEqual({ ok: false, esito: expect.stringMatching(/30000×30000 pixels/u) })
        expect(riduci).not.toHaveBeenCalled()
    })

    function png(): Uint8Array {
        const b = new Uint8Array(40)
        b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
        new DataView(b.buffer).setUint32(16, 80)
        new DataView(b.buffer).setUint32(20, 60)
        return b
    }

    it('C160-F6 la stessa foto con ?v= diversi e in parallelo: mai oltre il tetto del giro; un fallimento restituisce il posto', async () => {
        const leggi = vi.fn(async (url: string): Promise<TalosImmagineLetta> => ({ status: 200, url, contentType: 'image/png', base64: b64(png()) }))
        const opzioni = () => ({ leggi, vedeImmagini: true, valoriDelleChiavi: async () => [], guardateNelGiro: new Map<string, number>() })

        const varianti = opzioni()
        const conV: boolean[] = []
        for (let v = 0; v < 6; v += 1) conV.push((await guardaImmagineDalWeb(`https://example.org/a.png?v=${v}`, varianti)).ok)
        expect(conV.filter(Boolean)).toHaveLength(GUARDATE_MASSIME_PER_GIRO)

        const parallele = opzioni()
        const insieme = await Promise.all(Array.from({ length: 6 }, () => guardaImmagineDalWeb('https://example.org/p.png', parallele)))
        expect(insieme.filter((r) => r.ok)).toHaveLength(GUARDATE_MASSIME_PER_GIRO)

        // un lettore che fallisce non consuma il tetto
        const ritenta = opzioni()
        const rotto = vi.fn(async () => { throw new Error('TALOS_WEB_TIMEOUT') })
        for (let i = 0; i < 4; i += 1) expect((await guardaImmagineDalWeb('https://example.org/r.png', { ...ritenta, leggi: rotto })).ok).toBe(false)
        expect(ritenta.guardateNelGiro.get('web|https://example.org/r.png') ?? 0).toBe(0)
        expect((await guardaImmagineDalWeb('https://example.org/r.png', ritenta)).ok).toBe(true)
    })
})
