import { describe, expect, it, vi } from 'vitest'
import { createTalosToolset, type TalosToolsetDeps } from '@/lib/tools/toolset'
import { TALOS_DEFAULT_AGENT_TOOL_ENABLED } from '@/lib/tools/toolControls'
import { executeTalosTool, preflightTalosToolExecution, type TalosToolExecutionDeps } from '@/lib/tools/executor'
import { digestTalosToolAuthorizationInput, type TalosToolAuthorizationRequestV1 } from '@/lib/tools/toolAuthorizations'
import { talosPlanReplacesConsent } from '@/lib/tools/plan'

/*
 * ⛔ Terza revisione privacy 0.1.54 (B1): `library_find` e `library_read` vedevano i documenti di TUTTE le chat. Con la lettura
 * su «Sempre» il modello leggeva i documenti di un'altra chat senza che la persona lo chiedesse. Ora gli attrezzi seguono la
 * stessa regola dell'iniezione (`talosLibraryDocsInScope`): la stessa chat sì; le altre solo con una richiesta esplicita, un
 * nome intero o un documento scelto. Un ambito che non si legge chiude tutto. Dati inventati.
 */
const ORA = '2026-12-10T10:00:00.000Z'
function riga(id: string, nome: string, origine: string | null) {
    return {
        id, display_name: nome, media_type: 'text/markdown', size_bytes: 10, private_uri: `talos-vault/files/${id}`,
        status: 'available', trust: 'untrusted', sha256: 'a'.repeat(64), failure_code: null,
        metadata: { origin: 'uploaded', library_shared: true, origin_session_id: origine },
        created_at: ORA, updated_at: ORA, text_preview: '', extracted_text: `${id.toUpperCase()}_SENTINEL esami del sangue`,
    }
}
/*
 * ⭐⭐ Quarta revisione (owner 11/12 00:05, «Chiede con un tocco»): le frasi non aprono più niente. `library_find` dice QUANTI
 * documenti di altre chat combaciano e i loro id, senza nomi, estratti o titoli di chat; `library_read` di uno di quei id chiede
 * alla persona con la scheda «Usare «<nome>» dall'altra chat?», e il sì vale per quella chiamata e quel file soltanto.
 */
const righe = [riga('altra', 'esami-marzo.md', 'chat-di-ieri'), riga('orfano', 'orfano.md', null), riga('qui', 'appunti.md', 'chat-oggi')]

async function attrezzi(libraryScope?: TalosToolsetDeps['libraryScope'], onAltraChatLetta?: TalosToolsetDeps['onAltraChatLetta']) {
    const readVaultFileText = vi.fn(async (id: string) => `${id.toUpperCase()}_SENTINEL`)
    const toolset = await createTalosToolset({
        repository: {
            listVaultFileSummaries: vi.fn(async () => righe),
            listVaultFiles: vi.fn(async () => righe),
        } as never,
        readVaultFileText,
        libraryAccess: () => 'allow',
        sessionTitles: async () => new Map([['chat-di-ieri', 'Referti di ieri']]),
        ...(libraryScope ? { libraryScope } : {}),
        ...(onAltraChatLetta ? { onAltraChatLetta } : {}),
    })
    const offerti = toolset.offer({ read: 'allow' }, TALOS_DEFAULT_AGENT_TOOL_ENABLED)
    const trova = offerti.find((t) => t.name === 'library_find')!
    const leggi = offerti.find((t) => t.name === 'library_read')!
    const origine = offerti.find((t) => t.name === 'library_file_origin')!
    return {
        readVaultFileText, leggiTool: leggi,
        trova: async (input: object) => (await trova.run(input as never, { sessionId: 'chat-oggi' })).content as string,
        leggi: async (id: string, altraChatConsentita?: string) =>
            leggi.run({ id } as never, { sessionId: 'chat-oggi', ...(altraChatConsentita ? { altraChatConsentita } : {}) }),
        origine: async (id: string) => origine.run({ id } as never, { sessionId: 'chat-oggi' }),
    }
}
const ambitoDiOggi = (includedFileIds: string[] = []) => () => ({ sessionId: 'chat-oggi', includedFileIds })

describe('B1: library_find e library_read seguono la regola delle altre chat', () => {
    it('LIB-TOOL-01 senza scelta: elenco e ricerca mostrano solo la stessa chat; le altre solo come numero e id', async () => {
        const a = await attrezzi(ambitoDiOggi())
        const elenco = await a.trova({})
        expect(elenco).toContain('appunti.md')
        for (const vietato of ['esami-marzo.md', 'orfano.md', 'Referti di ieri']) expect(elenco).not.toContain(vietato)
        expect(elenco).toMatch(/2 files? from other chats/)
        const ricerca = await a.trova({ query: 'esami sangue' })
        expect(ricerca).toContain('QUI_SENTINEL')
        for (const vietato of ['ALTRA_SENTINEL', 'ORFANO_SENTINEL', 'esami-marzo.md', 'orfano.md', 'Referti di ieri', 'sangue esami del']) {
            expect(ricerca).not.toContain(vietato)
        }
        expect(ricerca).toMatch(/2 files from other chats were not searched.*Ids: (altra, orfano|orfano, altra)\./)
        expect(ricerca).toContain('library_read')
    })

    it('LIB-TOOL-02 library_read di un documento di un altra chat senza il sì: niente letto', async () => {
        const a = await attrezzi(ambitoDiOggi())
        expect(await a.leggi('altra')).toMatchObject({ ok: false })
        expect(await a.leggi('orfano')).toMatchObject({ ok: false })
        // un sì per un ALTRO file non apre questo
        expect(await a.leggi('altra', 'orfano')).toMatchObject({ ok: false })
        expect(a.readVaultFileText).not.toHaveBeenCalled()
        expect(await a.leggi('qui')).toMatchObject({ ok: true })
    })

    it('LIB-TOOL-03 col sì per QUEL file si legge e il passo «Ho cercato nella Library» si segna; un file scelto entra senza scheda', async () => {
        const lette: string[] = []
        const a = await attrezzi(ambitoDiOggi(), (id) => { lette.push(id) })
        expect(await a.leggi('altra', 'altra')).toMatchObject({ ok: true, content: expect.stringContaining('ALTRA_SENTINEL') })
        expect(lette).toEqual(['altra'])
        const scelto = await attrezzi(ambitoDiOggi(['orfano']))
        expect(await scelto.leggi('orfano')).toMatchObject({ ok: true })
        expect(await scelto.leggiTool.altraChat!({ id: 'orfano' } as never, { sessionId: 'chat-oggi' })).toBeNull()
    })

    it('LIB-TOOL-04 un ambito che non si legge chiude tutto (fail-closed)', async () => {
        const a = await attrezzi(() => { throw new Error('rotto') })
        expect(await a.trova({})).not.toContain('appunti.md')
        expect(await a.trova({})).not.toContain('esami-marzo.md')
        expect(await a.trova({})).not.toMatch(/from other chats/)
        expect(await a.leggi('altra')).toMatchObject({ ok: false })
        await expect(a.leggiTool.altraChat!({ id: 'altra' } as never, { sessionId: 'chat-oggi' })).rejects.toThrow()
    })

    it('LIB-TOOL-05 la domanda nomina il file soltanto sul telefono: id dell altra chat ⇒ nome; stessa chat o id ignoto ⇒ nessuna domanda', async () => {
        const a = await attrezzi(ambitoDiOggi())
        expect(await a.leggiTool.altraChat!({ id: 'altra' } as never, { sessionId: 'chat-oggi' }))
            .toEqual({ fileId: 'altra', fileName: 'esami-marzo.md' })
        expect(await a.leggiTool.altraChat!({ id: 'qui' } as never, { sessionId: 'chat-oggi' })).toBeNull()
        expect(await a.leggiTool.altraChat!({ id: 'inventato' } as never, { sessionId: 'chat-oggi' })).toBeNull()
    })

    it('LIB-TOOL-06 library_file_origin di un file di un altra chat non ne dice il nome', async () => {
        const a = await attrezzi(ambitoDiOggi())
        const esito = await a.origine('altra')
        expect(esito.ok).toBe(false)
        expect(esito.content).not.toContain('esami-marzo.md')
        expect(esito.content).not.toContain('Referti di ieri')
    })
})

describe('Quarta revisione: la scheda «Usare … dall altra chat?» nell esecutore', () => {
    const SEMPRE = { schema_version: 1 as const, revision: 1, grants: { library_read: { schema_version: 1, tool: 'library_read', scope: 'device', actions: ['read' as const], granted_at: '2026-12-01T00:00:00.000Z' } } }
    function dipendenze(extra: Partial<TalosToolExecutionDeps> = {}): TalosToolExecutionDeps {
        return {
            permissions: { read: 'allow', write: 'ask', outbound: 'deny' },
            isToolEnabled: () => true,
            requestConsent: async () => 'unanswered',
            audit: async () => undefined,
            context: { sessionId: 'chat-oggi' },
            authorizations: SEMPRE as never,
            callId: 'call-1',
            ...extra,
        }
    }
    async function richiesta(decision: TalosToolAuthorizationRequestV1['decision'], id = 'altra', callId = 'call-1'): Promise<TalosToolAuthorizationRequestV1> {
        return {
            schema_version: 1, id: 'req-1', checkpoint_id: 'cp-1', session_id: 'chat-oggi', send_id: 'send-1', model_profile_id: null,
            call_id: callId, tool: 'library_read', actions: ['read'], input: { id },
            input_digest: await digestTalosToolAuthorizationInput({ id }), allow_persistent: false, decision,
            created_at: '2026-12-11T00:00:00.000Z', decided_at: decision === 'pending' ? null : '2026-12-11T00:00:01.000Z',
            // la scheda vera porta sempre il file che nomina (sesta revisione, B2: il sì vale per QUEL file)
            altra_chat: { file_id: id, file_name: id === 'altra' ? 'esami-marzo.md' : 'orfano.md' },
        }
    }

    it('LIB-CARD-01 lettura su «sempre» e permesso «allow»: un file di un altra chat chiede lo stesso, senza «sempre»', async () => {
        const a = await attrezzi(ambitoDiOggi())
        const esito = await preflightTalosToolExecution(a.leggiTool as never, { id: 'altra' }, dipendenze())
        expect(esito.status).toBe('authorization_required')
        if (esito.status !== 'authorization_required') return
        expect(esito.request.reason).toBe('altra_chat')
        expect(esito.request.allowPersistent).toBe(false)
        expect(esito.request.altraChat).toEqual({ fileId: 'altra', fileName: 'esami-marzo.md' })
        // il piano «per questa richiesta» non la sostituisce mai
        expect(talosPlanReplacesConsent({ state: 'approved' } as never, { tool: 'library_read', digest: '', reason: 'altra_chat' }, {} as never)).toBe(false)
        // stessa chat: nessuna scheda
        expect((await preflightTalosToolExecution(a.leggiTool as never, { id: 'qui' }, dipendenze())).status).toBe('ready')
    })

    it('LIB-CARD-02 il sì a QUELLA chiamata legge quel file; senza risposta, con un no o con un sì d un altra chiamata non legge', async () => {
        const a = await attrezzi(ambitoDiOggi())
        const si = await executeTalosTool(a.leggiTool as never, { id: 'altra' }, dipendenze({ authorizationRequest: await richiesta('allow_once') }))
        expect(si).toMatchObject({ ok: true })
        expect(si.content).toContain('ALTRA_SENTINEL')
        a.readVaultFileText.mockClear()
        for (const deps of [
            dipendenze(),
            dipendenze({ authorizationRequest: await richiesta('deny') }),
            dipendenze({ authorizationRequest: await richiesta('allow_once', 'altra', 'call-vecchia') }),
            dipendenze({ authorizationRequest: await richiesta('allow_once', 'orfano') }),
            dipendenze({ authorizationRequest: { ...await richiesta('always_allow'), allow_persistent: true } }),
            dipendenze({ requestConsent: async () => { throw new Error('rotta') } }),
        ]) {
            const no = await executeTalosTool(a.leggiTool as never, { id: 'altra' }, deps)
            expect(no.ok).toBe(false)
            expect(no.content).not.toContain('ALTRA_SENTINEL')
        }
        expect(a.readVaultFileText).not.toHaveBeenCalled()
    })

    it('LIB-CARD-03 una domanda che non si può fare (ambito rotto) chiude senza leggere', async () => {
        const a = await attrezzi(() => { throw new Error('rotto') })
        const esito = await preflightTalosToolExecution(a.leggiTool as never, { id: 'altra' }, dipendenze())
        expect(esito.status).toBe('terminal')
    })
})
