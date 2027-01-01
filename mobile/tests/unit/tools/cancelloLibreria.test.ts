import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTalosToolset, type TalosToolsetDeps } from '@/lib/tools/toolset'
import { TALOS_AGENT_TOOL_IDS } from '@/lib/tools/toolControls'
import { executeTalosTool, preflightTalosToolExecution, type TalosToolExecutionDeps } from '@/lib/tools/executor'
import { risolviVoceLibreria } from '@/lib/library/cancelloLibreria'
import {
    digestTalosToolAuthorizationInput,
    resolveTalosAltraChatAuthorization,
    type TalosToolAuthorizationRequestV1,
} from '@/lib/tools/toolAuthorizations'

/*
 * ⛔⛔⛔ Quinta revisione privacy 0.1.54 (owner 11/12, «Chiede con un tocco»): un documento o un'immagine di un'ALTRA chat
 * arriva al modello o a un attrezzo solo se la persona l'ha scelto, o ha toccato «Sì, solo per questa richiesta» sulla
 * scheda. Il sì vale per quella richiesta e per QUEL file. Dati inventati; `fetch` è intercettato, nessuna chiave vera.
 */
const ORA = '2026-12-11T08:00:00.000Z'
function voce(id: string, nome: string, origine: string | null, extra: { media?: string, condivisa?: boolean } = {}) {
    return {
        id, display_name: nome, media_type: extra.media ?? 'text/markdown', size_bytes: 10, private_uri: `talos-vault/files/${id}`,
        status: 'available', trust: 'untrusted', sha256: 'a'.repeat(64), failure_code: null,
        metadata: { origin: 'uploaded', library_shared: extra.condivisa ?? true, origin_session_id: origine },
        created_at: ORA, updated_at: ORA, text_preview: '', extracted_text: `${id.toUpperCase()}_SENTINEL`,
    }
}
const PNG = 'image/png'
function libreria() {
    return [
        voce('qui-doc', 'appunti.md', 'chat-oggi'),
        voce('qui-img', 'gatto.png', 'chat-oggi', { media: PNG }),
        voce('altra-doc', 'referto-Rossi.md', 'chat-di-ieri'),
        voce('altra-img', 'foto-Rossi.png', 'chat-di-ieri', { media: PNG }),
        voce('nonusare-img', 'privata-Bianchi.png', 'chat-di-ieri', { media: PNG, condivisa: false }),
    ]
}

let chiamateDiRete: string[] = []
beforeEach(() => {
    chiamateDiRete = []
    vi.stubGlobal('fetch', vi.fn(async (url: unknown) => {
        chiamateDiRete.push(String(url))
        throw new TypeError('rete chiusa nei test')
    }))
})
afterEach(() => { vi.unstubAllGlobals() })

async function scena(opzioni: {
    accesso?: 'allow' | 'ask' | 'deny', voci?: ReturnType<typeof libreria>, ambito?: () => { sessionId: string, includedFileIds: string[] }
    ferme?: TalosToolsetDeps['immaginiFerme']
} = {}) {
    const righe = opzioni.voci ?? libreria()
    let accesso = opzioni.accesso ?? 'allow'
    const generate = vi.fn(async () => ({ images: [{ base64: 'AQID', mediaType: PNG }], error: null, permanent: false, rateLimited: false }))
    const save = vi.fn(async () => ({ id: 'nuova', name: 'nuova.png', sha256: 'b'.repeat(64), attachment: {} as never }))
    const wallpaper = vi.fn(async () => ({ done: true, appliedTo: 'home' }))
    const rename = vi.fn(async (id: string, nome: string) => ({ id, name: nome }))
    const remove = vi.fn(async (id: string) => ({ id }))
    const saveVaultFileToDevice = vi.fn(async (input: { fileId?: string }) => ({ status: 'saved', fileId: input.fileId }))
    const readVaultFileBytes = vi.fn(async (id: string) => ({ bytes: new TextEncoder().encode(`BYTES_${id}`), mediaType: PNG }))
    const policyReplace = vi.fn(async (scope: string, sessionId: string | null, value: Record<string, unknown>, rev: number) =>
        ({ scope, session_id: sessionId, revision: rev + 1, ...value }))
    const deps: TalosToolsetDeps = {
        repository: {
            listVaultFileSummaries: vi.fn(async () => righe),
            listVaultFiles: vi.fn(async () => righe),
            listNotes: vi.fn(async () => []),
            listTasks: vi.fn(async () => []),
            listMemories: vi.fn(async () => []),
        } as never,
        readVaultFileText: vi.fn(async (id: string) => `${id.toUpperCase()}_SENTINEL`),
        readVaultFileBytes,
        saveVaultFileToDevice: saveVaultFileToDevice as never,
        libraryAccess: () => accesso,
        libraryScope: opzioni.ambito ?? (() => ({ sessionId: 'chat-oggi', includedFileIds: [] })),
        sessionTitles: async () => new Map([['chat-di-ieri', 'Esami di ieri']]),
        libraryContextPolicy: {
            read: async (scope: string, sessionId: string | null) => ({
                scope, session_id: sessionId, revision: 0, enabled: scope === 'global' ? true : null,
                mode: scope === 'global' ? 'broad_compat_v1' : null, included_file_ids: [], excluded_file_ids: [],
            }),
            replace: policyReplace,
        } as never,
        libraryWrite: () => ({
            describe: vi.fn(async (id: string) => righe.find((r) => r.id === id) ? { id, name: righe.find((r) => r.id === id)!.display_name } : null),
            rename,
            remove,
        }) as never,
        images: () => ({ provider: () => 'openai', generate, save }) as never,
        device: () => ({ wallpaper }) as never,
        privileged: () => null,
        notifications: () => null,
    }
    if (opzioni.ferme) deps.immaginiFerme = opzioni.ferme
    const toolset = await createTalosToolset(deps)
    const tutti = Object.fromEntries(TALOS_AGENT_TOOL_IDS.map((id) => [id, true])) as never
    const attrezzi = () => toolset.offer({ read: 'allow', write: 'allow', outbound: 'allow' } as never, tutti)
    const attrezzo = (nome: string) => {
        const trovato = [...toolset.tools, ...attrezzi()].find((tool) => tool.name === nome)
        if (!trovato) throw new Error(`manca ${nome}`)
        return trovato
    }
    return {
        attrezzo, generate, save, wallpaper, rename, remove, saveVaultFileToDevice, readVaultFileBytes, policyReplace, deps,
        nega: () => { accesso = 'deny' },
        corri: async (nome: string, input: Record<string, unknown>, consentito?: string) =>
            attrezzo(nome).run(input as never, { sessionId: 'chat-oggi', ...(consentito ? { altraChatConsentita: consentito } : {}) }),
        scheda: async (nome: string, input: Record<string, unknown>) =>
            attrezzo(nome).altraChat!(input as never, { sessionId: 'chat-oggi' }),
    }
}

describe('«mai» sulle immagini vale anche per gli strumenti', () => {
    const FERMA = '[Image not sent: the user does not allow images to leave this device.]'

    it('library_read non legge i byte della foto e lo dice; un documento si legge come prima', async () => {
        const ferme = vi.fn(async (_chi: 'modello' | 'disegno') => true)
        const s = await scena({ ferme })
        expect(await s.corri('library_read', { id: 'qui-img' })).toEqual({ ok: false, code: 'TALOS_IMAGE_EXIT_DENIED', content: FERMA })
        expect(s.readVaultFileBytes).not.toHaveBeenCalled()
        expect(ferme).toHaveBeenCalledWith('modello', ['qui-img'])
        expect(await s.corri('library_read', { id: 'qui-doc' })).toMatchObject({ ok: true })
    })

    it('generate_image non manda la foto né la maschera al suo fornitore; dal solo testo disegna', async () => {
        const ferme = vi.fn(async (_chi: 'modello' | 'disegno') => true)
        const s = await scena({ ferme })
        for (const input of [{ prompt: 'uguale', from_image: 'gatto.png' }, { prompt: 'uguale', from_image: 'gatto.png', mask: 'gatto.png' }]) {
            expect(await s.corri('generate_image', input)).toEqual({ ok: false, code: 'TALOS_IMAGE_EXIT_DENIED', content: FERMA })
        }
        expect(s.generate).not.toHaveBeenCalled()
        expect(s.readVaultFileBytes).not.toHaveBeenCalled()
        expect(ferme.mock.calls.every(([chi]) => chi === 'disegno')).toBe(true)
        expect(await s.corri('generate_image', { prompt: 'un gatto' })).toMatchObject({ ok: true })
        expect(s.generate).toHaveBeenCalledTimes(1)
    })

    it('al contrario: con «sempre» la foto si legge e si disegna come prima', async () => {
        const s = await scena({ ferme: async () => false })
        expect(await s.corri('library_read', { id: 'qui-img' })).toMatchObject({ ok: true })
        expect(await s.corri('generate_image', { prompt: 'uguale', from_image: 'gatto.png' })).toMatchObject({ ok: true })
        expect(s.generate).toHaveBeenCalledTimes(1)
    })

    it.each([['un sì', false], ['un no', true]] as const)('con «chiedi» e %s: si chiede per quella foto, e chi disegna lo si chiede una volta con immagine e maschera', async (_nome, no) => {
        // «Mai» non è: senza una foto da mandare non c'è niente da fermare.
        const ferme = vi.fn(async (_chi: 'modello' | 'disegno', file: readonly string[] = []) => file.length > 0 && no)
        const s = await scena({ ferme })
        const letta = await s.corri('library_read', { id: 'qui-img' })
        expect(ferme.mock.calls).toEqual([['modello', ['qui-img']]])
        expect(letta.ok).toBe(!no)
        expect(s.readVaultFileBytes).toHaveBeenCalledTimes(no ? 0 : 1)
        ferme.mockClear()
        const disegno = await s.corri('generate_image', { prompt: 'uguale', from_image: 'gatto.png', mask: 'gatto.png' })
        expect(ferme.mock.calls.filter(([, file]) => file?.length)).toEqual([['disegno', ['qui-img', 'qui-img']]])
        expect(disegno.ok).toBe(!no)
        if (no) expect([letta.content, disegno.content]).toEqual([FERMA, FERMA])
        expect(s.generate).toHaveBeenCalledTimes(no ? 0 : 1)
    })
})

describe('A1: un immagine di un altra chat non parte mai verso il fornitore senza il sì', () => {
    it('CANC-A1-01 per nome e per id: la scheda si alza col file vero; senza sì niente byte, niente disegno, niente rete', async () => {
        const s = await scena()
        for (const rif of ['foto-Rossi.png', 'altra-img']) {
            expect(await s.scheda('generate_image', { prompt: 'uguale', from_image: rif })).toEqual({ fileId: 'altra-img', fileName: 'foto-Rossi.png' })
            expect(await s.scheda('device_wallpaper', { image: rif })).toEqual({ fileId: 'altra-img', fileName: 'foto-Rossi.png' })
            const disegno = await s.corri('generate_image', { prompt: 'uguale', from_image: rif })
            expect(disegno.ok).toBe(false)
            const sfondo = await s.corri('device_wallpaper', { image: rif })
            expect(sfondo.ok).toBe(false)
            // M1: l'errore nomina solo le immagini di questa chat (e ripete soltanto ciò che il modello ha scritto)
            for (const testo of [disegno.content, sfondo.content]) {
                expect(testo).toContain('gatto.png')
                if (rif === 'altra-img') expect(testo).not.toContain('foto-Rossi')
                expect(testo).not.toContain('privata-Bianchi')
            }
        }
        // un sì per un ALTRO file non apre questo
        expect((await s.corri('generate_image', { prompt: 'uguale', from_image: 'altra-img' }, 'altra-doc')).ok).toBe(false)
        expect(s.generate).not.toHaveBeenCalled()
        expect(s.wallpaper).not.toHaveBeenCalled()
        expect(s.readVaultFileBytes).not.toHaveBeenCalled()
        expect(chiamateDiRete).toEqual([])
    })

    it('CANC-A1-02 «non usare», un nome a metà o la Library negata: nessuna scheda e nessun byte', async () => {
        const s = await scena()
        for (const rif of ['privata-Bianchi.png', 'nonusare-img', 'privata-Bianchi', 'Rossi', 'foto']) {
            expect(await s.scheda('generate_image', { prompt: 'uguale', from_image: rif })).toBeNull()
            expect((await s.corri('generate_image', { prompt: 'uguale', from_image: rif })).ok).toBe(false)
            expect((await s.corri('device_wallpaper', { image: rif })).ok).toBe(false)
        }
        // «non usare» resta chiusa anche con un sì per quel file
        expect((await s.corri('generate_image', { prompt: 'uguale', from_image: 'nonusare-img' }, 'nonusare-img')).ok).toBe(false)
        const negata = await scena({ accesso: 'deny' })
        for (const rif of ['gatto.png', 'foto-Rossi.png', 'altra-img']) {
            expect((await negata.corri('generate_image', { prompt: 'uguale', from_image: rif }, 'altra-img')).ok).toBe(false)
            expect((await negata.corri('device_wallpaper', { image: rif }, 'altra-img')).ok).toBe(false)
        }
        for (const x of [s, negata]) {
            expect(x.generate).not.toHaveBeenCalled()
            expect(x.wallpaper).not.toHaveBeenCalled()
            expect(x.readVaultFileBytes).not.toHaveBeenCalled()
        }
        expect(chiamateDiRete).toEqual([])
    })

    it('CANC-A1-03 col sì per QUEL file l immagine parte; una di questa chat parte senza scheda', async () => {
        const s = await scena()
        expect((await s.corri('generate_image', { prompt: 'uguale', from_image: 'foto-Rossi.png' }, 'altra-img')).ok).toBe(true)
        expect(s.generate).toHaveBeenCalledWith('uguale', 'square', undefined,
            expect.objectContaining({ base64: btoa('BYTES_altra-img'), mediaType: PNG }), null)
        expect(await s.scheda('generate_image', { prompt: 'uguale', from_image: 'gatto.png' })).toBeNull()
        expect((await s.corri('device_wallpaper', { image: 'gatto.png' })).ok).toBe(true)
        expect(s.wallpaper).toHaveBeenCalledWith(btoa('BYTES_qui-img'), expect.anything())
    })
})

describe('A2: gli id di library_find non rinominano, non cancellano, non esportano e non mandano senza la scheda', () => {
    it('CANC-A2-01 library_find dà gli id; ogni azione su quell id alza la scheda col titolo dell azione e senza sì non fa niente', async () => {
        const s = await scena()
        const trovati = (await s.corri('library_find', {})).content as string
        expect(trovati).toContain('altra-doc')
        expect(trovati).not.toContain('referto-Rossi')
        const azioni: Array<[string, Record<string, unknown>]> = [
            ['library_read', { id: 'altra-doc' }],
            ['library_rename', { id: 'altra-doc', name: 'nuovo.md' }],
            ['library_delete', { id: 'altra-doc' }],
            ['library_export', { reference: 'altra-doc' }],
            ['invia_file', { file: 'altra-doc' }],
        ]
        for (const [nome, input] of azioni) {
            expect(await s.scheda(nome, input), nome).toEqual({ fileId: 'altra-doc', fileName: 'referto-Rossi.md' })
            const esito = await s.corri(nome, input)
            // invia_file senza un file risponde «nessun file così», senza effetto: non è un errore da ripetere
            expect(esito.ok === false || esito.senzaEffetto === true, nome).toBe(true)
            expect(String(esito.content), nome).not.toContain('referto-Rossi')
            expect(String(esito.content), nome).not.toContain('ALTRA-DOC_SENTINEL')
            // un sì per un altro file non vale
            const altroSi = await s.corri(nome, input, 'altra-img')
            expect(altroSi.ok === false || altroSi.senzaEffetto === true, nome).toBe(true)
        }
        expect(s.rename).not.toHaveBeenCalled()
        expect(s.remove).not.toHaveBeenCalled()
        expect(s.saveVaultFileToDevice).not.toHaveBeenCalled()
        expect(chiamateDiRete).toEqual([])
    })

    it('CANC-A2-02 col sì per quel file rinomina, cancella ed esporta quel file soltanto', async () => {
        const s = await scena()
        expect((await s.corri('library_rename', { id: 'altra-doc', name: 'nuovo.md' }, 'altra-doc')).ok).toBe(true)
        expect(s.rename).toHaveBeenCalledWith('altra-doc', 'nuovo.md')
        expect((await s.corri('library_delete', { id: 'altra-doc' }, 'altra-doc')).ok).toBe(true)
        expect(s.remove).toHaveBeenCalledWith('altra-doc')
        await s.corri('library_export', { reference: 'altra-doc' }, 'altra-doc')
        expect(s.saveVaultFileToDevice).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'referto-Rossi.md' }))
    })

    it('CANC-A2-03 la Library negata chiude anche rinomina e cancellazione, col sì o senza', async () => {
        const s = await scena()
        s.nega()
        for (const consentito of [undefined, 'altra-doc', 'qui-doc']) {
            for (const id of ['altra-doc', 'qui-doc']) {
                await s.corri('library_rename', { id, name: 'x.md' }, consentito).catch(() => undefined)
                await s.corri('library_delete', { id }, consentito).catch(() => undefined)
            }
        }
        expect(s.rename).not.toHaveBeenCalled()
        expect(s.remove).not.toHaveBeenCalled()
    })

    it('CANC-M12 library_find dà al massimo 10 id delle altre chat, e dice quanti ne restano', async () => {
        const molte = [voce('qui-doc', 'appunti.md', 'chat-oggi'),
            ...Array.from({ length: 12 }, (_, i) => voce(`altra-${String(i).padStart(2, '0')}`, `segreto-${i}.md`, 'chat-di-ieri'))]
        const s = await scena({ voci: molte })
        const testo = (await s.corri('library_find', {})).content as string
        const id = testo.match(/altra-\d\d/g) ?? []
        expect(new Set(id).size).toBe(10)
        expect(testo).toMatch(/12 files? from other chats/)
        expect(testo).toMatch(/2 more/)
        expect(testo).not.toMatch(/segreto-/)
    })
})

describe('B4: le due difese della scheda hanno ognuna la sua prova', () => {
    const deps = (extra: Partial<TalosToolExecutionDeps> = {}): TalosToolExecutionDeps => ({
        permissions: { read: 'allow', write: 'allow', outbound: 'allow' },
        isToolEnabled: () => true,
        requestConsent: async () => 'unanswered',
        audit: async () => undefined,
        context: { sessionId: 'chat-oggi' },
        callId: 'call-1',
        ...extra,
    })

    it('CANC-M02 la domanda per un file di un altra chat non legge mai il «sempre», e non lo offre', () => {
        const sempre = { schema_version: 1, revision: 1, grants: { generate_image: {
            schema_version: 1, tool: 'generate_image', scope: 'device', actions: ['write'], granted_at: ORA,
        } } }
        const domanda = resolveTalosAltraChatAuthorization({
            tool: 'generate_image', requiredActions: ['write'], permissions: { read: 'allow', write: 'allow', outbound: 'allow' },
            grants: sempre as never, callId: 'call-1', inputDigest: 'x',
        })
        expect(domanda).toMatchObject({ status: 'ask', allow_persistent: false })
    })

    it('CANC-M21 il sì vale per il file della SCHEDA: chiesto per nome, parte proprio quel file', async () => {
        const s = await scena()
        const tool = s.attrezzo('generate_image')
        const input = { prompt: 'uguale', from_image: 'foto-Rossi.png' }
        const pre = await preflightTalosToolExecution(tool as never, input, deps())
        expect(pre.status).toBe('authorization_required')
        if (pre.status !== 'authorization_required') return
        expect(pre.request.allowPersistent).toBe(false)
        expect(pre.request.altraChat).toEqual({ fileId: 'altra-img', fileName: 'foto-Rossi.png' })
        const richiesta: TalosToolAuthorizationRequestV1 = {
            schema_version: 1, id: 'req-1', checkpoint_id: 'cp-1', session_id: 'chat-oggi', send_id: 'send-1', model_profile_id: null,
            call_id: 'call-1', tool: 'generate_image', actions: [...pre.request.actions], input,
            input_digest: await digestTalosToolAuthorizationInput(input), allow_persistent: false, decision: 'allow_once',
            created_at: ORA, decided_at: ORA, altra_chat: { file_id: 'altra-img', file_name: 'foto-Rossi.png' },
        }
        // il sì dato dalla scheda (risposta che arriva mentre la chiamata aspetta)
        const viaScheda = await executeTalosTool(tool as never, input, deps({ requestConsent: async () => true }))
        expect(viaScheda.ok).toBe(true)
        // il sì già scritto nella richiesta
        const viaRichiesta = await executeTalosTool(tool as never, input, deps({ authorizationRequest: richiesta }))
        expect(viaRichiesta.ok).toBe(true)
        expect(s.generate).toHaveBeenCalledTimes(2)
        for (const chiamata of s.generate.mock.calls as unknown as Array<[string, string, unknown, { name: string }]>) {
            expect(chiamata[3]).toMatchObject({ base64: btoa('BYTES_altra-img'), mediaType: PNG })
        }
        expect(chiamateDiRete).toEqual([])
    })
})

/*
 * ⛔⛔ Sesta revisione privacy 0.1.54 (11/12): P1 la policy della Library dal modello, B2 il sì legato al file della scheda, B3
 * l'oracolo di library_find, B4 le schede, N1/G3 e i mutanti sopravvissuti K1, K2, K9, K10, K13.
 */
describe('Sesta revisione: policy, sì legato al file, schede, finestre di tempo', () => {
    const esecutore = (extra: Partial<TalosToolExecutionDeps> = {}): TalosToolExecutionDeps => ({
        permissions: { read: 'allow', write: 'allow', outbound: 'allow' },
        isToolEnabled: () => true,
        requestConsent: async () => 'unanswered',
        audit: async () => undefined,
        context: { sessionId: 'chat-oggi' },
        callId: 'call-1',
        ...extra,
    })
    const richiestaPer = async (tool: string, input: Record<string, unknown>, actions: readonly string[], extra: Partial<TalosToolAuthorizationRequestV1> = {}) => ({
        schema_version: 1, id: 'req-1', checkpoint_id: 'cp-1', session_id: 'chat-oggi', send_id: 'send-1', model_profile_id: null,
        call_id: 'call-1', tool, actions: [...actions], input,
        input_digest: await digestTalosToolAuthorizationInput(input), allow_persistent: false, decision: 'allow_once',
        created_at: ORA, decided_at: ORA, ...extra,
    }) as TalosToolAuthorizationRequestV1
    const includi = (scope: string, ...ids: string[]) => ({ action: 'include_files', scope, expected_revision: 0, file_ids: ids })

    it('CANC-P1-01 include_files dal modello: un file di un altra chat è rifiutato PRIMA di chiedere, anche col sì; niente scrittura', async () => {
        const s = await scena()
        const tool = s.attrezzo('library_context_policy_update')
        for (const scope of ['chat', 'global', 'turn']) {
            for (const id of ['altra-doc', 'altra-img', 'nonusare-img', 'inventato']) {
                const input = includi(scope, 'qui-doc', id)
                const pre = await preflightTalosToolExecution(tool as never, input, esecutore())
                expect(pre.status, `${scope} ${id}`).toBe('terminal')
                if (pre.status !== 'terminal') continue
                expect(pre.result.code).toBe('TALOS_TOOL_PREMISE_ABSENT')
                // un file di un'altra chat: la strada giusta è library_read (con la scheda); un file «non usare» o inesistente: nessuna
                // settima revisione (S1): globale = vietato per ogni file, prima ancora di guardare il file
                if (scope === 'global') expect(pre.result.content).toContain('device-wide')
                else if (id.startsWith('altra-')) expect(pre.result.content).toContain('library_read')
                else expect(pre.result.content).not.toContain('library_read')
                expect(pre.result.content).not.toMatch(/referto-Rossi|foto-Rossi|privata-Bianchi/)
                // anche chiamato direttamente, e anche con un sì «per questa richiesta» per quel file
                expect((await s.corri('library_context_policy_update', input)).ok, `${scope} ${id}`).toBe(false)
                expect((await s.corri('library_context_policy_update', input, id)).ok, `${scope} ${id} sì`).toBe(false)
            }
        }
        expect(s.policyReplace).not.toHaveBeenCalled()
    })

    it('CANC-P1-02 un file di questa chat passa con la conferma, e la scheda lo NOMINA', async () => {
        const s = await scena()
        const tool = s.attrezzo('library_context_policy_update')
        const input = includi('chat', 'qui-doc', 'qui-img')
        const pre = await preflightTalosToolExecution(tool as never, input, esecutore())
        expect(pre.status).toBe('authorization_required')
        if (pre.status !== 'authorization_required') return
        expect(pre.request.cardDetail).toEqual({ file_names: ['appunti.md', 'gatto.png'] })
        expect((await s.corri('library_context_policy_update', input)).ok).toBe(true)
        expect(s.policyReplace).toHaveBeenCalledTimes(1)
        // le altre azioni non toccano file e restano come prima
        expect((await s.corri('library_context_policy_update', { action: 'set_enabled', scope: 'chat', expected_revision: 0, enabled: true })).ok).toBe(true)
    })

    it('CANC-P1-03 la Library negata dopo la scheda ferma la scrittura della policy (ricontrollo dentro la scrittura)', async () => {
        const s = await scena()
        s.nega()
        expect((await s.corri('library_context_policy_update', includi('chat', 'qui-doc'))).ok).toBe(false)
        expect(s.policyReplace).not.toHaveBeenCalled()
    })

    /*
     * ⛔⛔ Settima revisione privacy 0.1.54 (S1): un file nella policy GLOBALE entra in ogni chat senza la scheda «altra chat».
     * Dal modello include_files globale è vietato per OGNI file, anche di questa chat; chat e turn restano come prima.
     */
    it('CANC-P1-04 include_files globale dal modello con un file di QUESTA chat: premessa assente, prima e dentro la scrittura', async () => {
        const s = await scena()
        const tool = s.attrezzo('library_context_policy_update')
        for (const ids of [['qui-doc'], ['qui-img', 'qui-doc']]) {
            const input = includi('global', ...ids)
            const pre = await preflightTalosToolExecution(tool as never, input, esecutore())
            expect(pre.status).toBe('terminal')
            if (pre.status !== 'terminal') continue
            expect(pre.result.code).toBe('TALOS_TOOL_PREMISE_ABSENT')
            expect(pre.result.content).toContain('device-wide Library policy set by the assistant cannot include files')
            expect(pre.result.content).not.toMatch(/appunti|gatto/)
            // G3: anche chiamato direttamente, e anche col sì «per questa richiesta»
            expect((await s.corri('library_context_policy_update', input)).ok).toBe(false)
            expect((await s.corri('library_context_policy_update', input, ids[0])).ok).toBe(false)
        }
        expect(s.policyReplace).not.toHaveBeenCalled()
        // chat e turn: la conferma come prima; le altre azioni globali pure
        for (const scope of ['chat', 'turn']) {
            expect((await preflightTalosToolExecution(tool as never, includi(scope, 'qui-doc'), esecutore())).status, scope).toBe('authorization_required')
        }
        expect((await preflightTalosToolExecution(tool as never,
            { action: 'exclude_files', scope: 'global', expected_revision: 0, file_ids: ['qui-doc'] }, esecutore())).status).toBe('authorization_required')
    })

    it('CANC-M1 un file di un altra chat già incluso per QUESTO messaggio non diventa permanente nella policy', async () => {
        const s = await scena({ ambito: () => ({ sessionId: 'chat-oggi', includedFileIds: ['altra-doc'] }) })
        const tool = s.attrezzo('library_context_policy_update')
        for (const scope of ['chat', 'turn']) {
            const pre = await preflightTalosToolExecution(tool as never, includi(scope, 'altra-doc'), esecutore())
            expect(pre.status, scope).toBe('terminal')
            if (pre.status === 'terminal') expect(pre.result.code, scope).toBe('TALOS_TOOL_PREMISE_ABSENT')
            expect((await s.corri('library_context_policy_update', includi(scope, 'altra-doc'))).ok, scope).toBe(false)
        }
        expect(s.policyReplace).not.toHaveBeenCalled()
    })

    it('CANC-M2 ambito della chat illeggibile: premessa ignota, la policy non si scrive', async () => {
        const s = await scena({ ambito: () => { throw new Error('ambito rotto') } })
        const tool = s.attrezzo('library_context_policy_update')
        const input = includi('chat', 'qui-doc')
        const pre = await preflightTalosToolExecution(tool as never, input, esecutore())
        expect(pre.status).toBe('terminal')
        if (pre.status === 'terminal') expect(pre.result.code).toBe('TALOS_TOOL_PREMISE_UNKNOWN')
        expect((await s.corri('library_context_policy_update', input)).ok).toBe(false)
        expect(s.policyReplace).not.toHaveBeenCalled()
    })

    it('CANC-B2-01 il sì scritto nella richiesta vale solo per il file della SUA scheda', async () => {
        const s = await scena()
        const tool = s.attrezzo('generate_image')
        const input = { prompt: 'uguale', from_image: 'foto-Rossi.png' }
        const pre = await preflightTalosToolExecution(tool as never, input, esecutore())
        if (pre.status !== 'authorization_required') throw new Error('serve la scheda')
        for (const altra of [undefined, { file_id: 'altra-doc', file_name: 'referto-Rossi.md' }]) {
            const richiesta = await richiestaPer('generate_image', input, pre.request.actions, altra ? { altra_chat: altra } : {})
            const esito = await executeTalosTool(tool as never, input, esecutore({ authorizationRequest: richiesta }))
            expect(esito.ok, JSON.stringify(altra)).toBe(false)
        }
        expect(s.generate).not.toHaveBeenCalled()
        expect(s.readVaultFileBytes).not.toHaveBeenCalled()
    })

    it('CANC-K11 la Library negata MENTRE si leggono i byte di un immagine: i byte non partono verso il fornitore né sullo sfondo', async () => {
        const s = await scena()
        s.readVaultFileBytes.mockImplementationOnce(async (id: string) => { s.nega(); return { bytes: new TextEncoder().encode(`BYTES_${id}`), mediaType: PNG } })
        expect((await s.corri('generate_image', { prompt: 'uguale', from_image: 'gatto.png' })).ok).toBe(false)
        expect(s.generate).not.toHaveBeenCalled()
        const t = await scena()
        t.readVaultFileBytes.mockImplementationOnce(async (id: string) => { t.nega(); return { bytes: new TextEncoder().encode(`BYTES_${id}`), mediaType: PNG } })
        expect((await t.corri('device_wallpaper', { image: 'gatto.png' })).ok).toBe(false)
        expect(t.wallpaper).not.toHaveBeenCalled()
    })

    it('CANC-K13 un «No» sulla scheda di un altra chat chiude con TALOS_TOOL_DECLINED, senza chiedere di nuovo', async () => {
        const s = await scena()
        const tool = s.attrezzo('library_read')
        const input = { id: 'altra-doc' }
        const pre = await preflightTalosToolExecution(tool as never, input, esecutore())
        if (pre.status !== 'authorization_required') throw new Error('serve la scheda')
        const richiesta = await richiestaPer('library_read', input, pre.request.actions, {
            decision: 'deny', altra_chat: { file_id: 'altra-doc', file_name: 'referto-Rossi.md' },
        })
        const dopo = await preflightTalosToolExecution(tool as never, input, esecutore({ authorizationRequest: richiesta }))
        expect(dopo.status).toBe('terminal')
        if (dopo.status === 'terminal') expect(dopo.result.code).toBe('TALOS_TOOL_DECLINED')
    })

    it('CANC-K1-K2 la Library negata prima o DURANTE la lettura: nessuna lettura del deposito, nessuna voce', async () => {
        let accesso: 'allow' | 'deny' = 'deny'
        const voci = vi.fn(async () => libreria())
        const fonti = { voci, ambito: () => ({ sessionId: 'chat-oggi', includedFileIds: [] }), accesso: () => accesso }
        expect(await risolviVoceLibreria(fonti, 'qui-doc', { uso: 'leggi' })).toMatchObject({ ok: false, motivo: 'libreria_negata' })
        expect(voci).not.toHaveBeenCalled()
        accesso = 'allow'
        voci.mockImplementationOnce(async () => { accesso = 'deny'; return libreria() })
        expect(await risolviVoceLibreria(fonti, 'qui-doc', { uso: 'leggi' })).toMatchObject({ ok: false, motivo: 'libreria_negata' })
    })

    it('CANC-K9-K10 G3: il file segnato «non usare» fra il controllo e la scrittura non si rinomina né si cancella', async () => {
        for (const [nome, input] of [['library_rename', { id: 'qui-doc', name: 'nuovo.md' }], ['library_delete', { id: 'qui-doc' }]] as const) {
            const s = await scena()
            let letture = 0
            const elenco = s.deps.repository.listVaultFileSummaries as unknown as ReturnType<typeof vi.fn>
            elenco.mockImplementation(async () => {
                letture += 1
                return letture === 1 ? libreria() : libreria().map((r) => r.id === 'qui-doc' ? { ...r, metadata: { ...r.metadata, library_shared: false } } : r)
            })
            await s.corri(nome, input).catch(() => undefined)
            expect(letture, nome).toBeGreaterThanOrEqual(2)
            expect(s.rename, nome).not.toHaveBeenCalled()
            expect(s.remove, nome).not.toHaveBeenCalled()
        }
    })

    it('CANC-B3-01 library_find con una ricerca non dice QUALI file delle altre chat combaciano', async () => {
        const s = await scena()
        const riga = async (query: string) => String((await s.corri('library_find', { query })).content)
            .split('\n').find((linea) => linea.includes('other chats')) ?? ''
        const combacia = await riga('referto')
        expect(combacia).toContain('altra-doc')
        expect(combacia).not.toMatch(/match/)
        expect(await riga('zzzz-nessuna')).toBe(combacia)
        expect(await riga('ALTRA-DOC_SENTINEL')).toBe(combacia)
    })

    it('CANC-B4-01 le schede dicono il nome nuovo e il fornitore che riceve l immagine', async () => {
        const s = await scena()
        const rinomina = await preflightTalosToolExecution(s.attrezzo('library_rename') as never, { id: 'altra-doc', name: 'nuovo.md' }, esecutore())
        if (rinomina.status !== 'authorization_required') throw new Error('serve la scheda')
        expect(rinomina.request.altraChat).toEqual({ fileId: 'altra-doc', fileName: 'referto-Rossi.md' })
        expect(rinomina.request.cardDetail).toEqual({ new_name: 'nuovo.md' })
        const disegno = await preflightTalosToolExecution(s.attrezzo('generate_image') as never, { prompt: 'uguale', from_image: 'foto-Rossi.png' }, esecutore())
        if (disegno.status !== 'authorization_required') throw new Error('serve la scheda')
        expect(disegno.request.cardDetail).toEqual({ provider: 'openai' })
    })

    const chiede: Partial<TalosToolExecutionDeps> = { permissions: { read: 'allow', write: 'ask', outbound: 'ask' } }

    it('CANC-B4-02 la scheda di una eliminazione nomina il file; se il nome non si legge non si chiede alla cieca', async () => {
        const s = await scena()
        const cancella = s.attrezzo('library_delete')
        const qui = await preflightTalosToolExecution(cancella as never, { id: 'qui-doc' }, esecutore(chiede))
        if (qui.status !== 'authorization_required') throw new Error('serve la scheda')
        expect(qui.request.cardDetail).toEqual({ file_names: ['appunti.md'] })
        // il file di un altra chat lo nomina già la scheda dell altra chat
        const altra = await preflightTalosToolExecution(cancella as never, { id: 'altra-doc' }, esecutore(chiede))
        if (altra.status !== 'authorization_required') throw new Error('serve la scheda')
        expect(altra.request.altraChat).toEqual({ fileId: 'altra-doc', fileName: 'referto-Rossi.md' })
        const muto = { ...cancella, perLaScheda: async () => { throw new Error('deposito chiuso') } }
        const cieca = await preflightTalosToolExecution(muto as never, { id: 'qui-doc' }, esecutore(chiede))
        expect(cieca).toMatchObject({ status: 'terminal', result: { ok: false, code: 'TALOS_TOOL_CARD_UNAVAILABLE' } })
        expect(s.remove).not.toHaveBeenCalled()
    })

    it('CANC-B4-03 un controllo che non risponde non tiene appesa la chiamata: la premessa resta ignota, l altra chat chiude', async ({ signal }) => {
        const s = await scena()
        const maiPiu = () => new Promise<never>(() => {})
        const cancella = { ...s.attrezzo('library_delete'), altraChat: undefined, premesse: undefined }
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        const entro = async (tool: object) => {
            let esito: unknown = 'appesa'
            void preflightTalosToolExecution(tool as never, { id: 'qui-doc' }, esecutore(chiede)).then((valore) => { esito = valore })
            // Il digest dell'input gira fuori dal filo di JavaScript: finché nessun tempo è armato si aspetta lui, e quell'attesa
            // non conta fra i 30 secondi finti. Se nessuno arma niente, ferma tutto il limite della prova.
            for (let giro = 0; giro < 60 && esito === 'appesa' && !signal.aborted;) {
                if (vi.getTimerCount() === 0) { await new Promise<void>((avanti) => { setImmediate(avanti) }); continue }
                await vi.advanceTimersByTimeAsync(500)
                giro++
            }
            return esito
        }
        try {
            expect(await entro({ ...cancella, premesse: maiPiu, premiseUnknownPolicy: 'reject' })).toMatchObject({ status: 'terminal' })
            expect(await entro({ ...cancella, premesse: maiPiu })).toMatchObject({ status: 'authorization_required' })
            expect(await entro({ ...cancella, altraChat: maiPiu })).toMatchObject({ status: 'terminal', result: { code: 'TALOS_TOOL_LIBRARY_SCOPE_UNAVAILABLE' } })
        } finally { vi.useRealTimers() }
    })
})
