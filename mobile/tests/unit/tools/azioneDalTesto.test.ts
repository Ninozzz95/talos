/**
 * ⛔ Owner 2026-12-29 17:46 (PAR-087, riga 6): i modelli locali senza formato nativo (prompt-json-v1) tengono gli strumenti,
 * ma ogni azione letta dal TESTO chiede conferma, anche con «consenti» o con un «sempre» già salvato. Fanno eccezione solo
 * leggere ed elencare. Un «nega» resta «nega».
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { talosLetturaSenzaCarta } from '@/lib/tools/azioneDalTesto'
import { executeTalosTool, preflightTalosToolExecution } from '@/lib/tools/executor'
import { talosBuildPlan, talosPlanReplacesConsent } from '@/lib/tools/plan'
import { defineTalosTool, type TalosToolDefinition } from '@/lib/tools/registry'
import { TALOS_EMPTY_CHAIN } from '@/lib/tools/security'
import {
    digestTalosToolAuthorizationInput,
    type TalosToolAuthorizationGrantsV1,
    type TalosToolAuthorizationRequestV1,
} from '@/lib/tools/toolAuthorizations'
import { TALOS_AGENT_TOOL_CONTROLS } from '@/lib/tools/toolControlCatalog'
import type { TalosToolAction } from '@/lib/tools/permissionTypes'

const run = vi.fn(async () => ({ ok: true, content: 'fatto' }))

/** Un attrezzo col nome e le azioni VERE del catalogo: rischio e lettura privata arrivano da lì, non dalla prova. */
function attrezzo(name: string, actions?: readonly TalosToolAction[]): TalosToolDefinition<never> {
    const voce = TALOS_AGENT_TOOL_CONTROLS.find((v) => v.id === name)
    const [prima, ...altre] = (actions ?? voce!.actions) as TalosToolAction[]
    return defineTalosTool({
        name,
        title: name,
        description: name,
        action: prima!,
        requiredActions: altre,
        input: z.object({ q: z.string().optional() }),
        run,
    }) as unknown as TalosToolDefinition<never>
}

const CONSENTI = { read: 'allow', write: 'allow', outbound: 'allow' } as const

function sempre(name: string, actions: TalosToolAction[]): TalosToolAuthorizationGrantsV1 {
    return {
        schema_version: 1,
        revision: 1,
        grants: {
            [name]: { schema_version: 1, tool: name, actions, scope: 'device', granted_at: '2026-12-01T10:00:00.000Z' },
        },
    } as unknown as TalosToolAuthorizationGrantsV1
}

function deps(altro: Record<string, unknown> = {}) {
    return {
        permissions: CONSENTI,
        isToolEnabled: () => true,
        requestConsent: vi.fn(async () => 'unanswered' as const),
        audit: vi.fn(async () => {}),
        context: { sessionId: 's1' },
        callId: 'local_0',
        dalTesto: true,
        ...altro,
    } as never
}

describe('azione letta dal testo (prompt-json-v1)', () => {
    beforeEach(() => { run.mockClear() })

    it('DALTESTO-01 permesso «consenti»: la carta esce lo stesso, senza «sempre», e niente parte', async () => {
        const tool = attrezzo('memory_write')
        expect(await preflightTalosToolExecution(tool, '{}', deps())).toMatchObject({
            status: 'authorization_required',
            request: { allowPersistent: false, reason: 'dal_testo' },
        })
        expect((await executeTalosTool(tool, '{}', deps())).ok).toBe(false)
        expect(run).not.toHaveBeenCalled()
    })

    it('DALTESTO-02 «sempre» già salvato: la carta esce lo stesso, senza offrirlo di nuovo', async () => {
        const authorizations = sempre('memory_write', ['write'])
        const permissions = { read: 'ask', write: 'ask', outbound: 'ask' }
        const tool = attrezzo('memory_write')
        // Controprova: la stessa concessione, con la chiamata arrivata dal motore, vale.
        expect((await preflightTalosToolExecution(tool, '{}', deps({ authorizations, permissions, dalTesto: false }))).status).toBe('ready')
        expect(await preflightTalosToolExecution(tool, '{}', deps({ authorizations, permissions }))).toMatchObject({
            status: 'authorization_required', request: { allowPersistent: false },
        })
    })

    it('DALTESTO-03 il «sempre» dichiarato nel catalogo (guidare lo schermo) non vale per il testo', async () => {
        const voce = TALOS_AGENT_TOOL_CONTROLS.find((v) => v.id === 'device_screen_drive')!
        const authorizations = sempre('device_screen_drive', [...voce.actions] as TalosToolAction[])
        expect(await preflightTalosToolExecution(attrezzo('device_screen_drive'), '{}', deps({ authorizations }))).toMatchObject({
            status: 'authorization_required', request: { allowPersistent: false },
        })
    })

    it('DALTESTO-04 permesso «nega»: resta negato, nessuna carta', async () => {
        const esito = await preflightTalosToolExecution(attrezzo('memory_write'), '{}', deps({
            permissions: { ...CONSENTI, write: 'deny' },
        }))
        expect(esito).toMatchObject({ status: 'terminal', result: { code: 'TALOS_TOOL_DENIED_BY_POLICY' } })
    })

    it('DALTESTO-05 lettura semplice con «consenti»: niente carta; con «chiedi» si chiede come sempre', async () => {
        expect((await preflightTalosToolExecution(attrezzo('library_find'), '{}', deps())).status).toBe('ready')
        expect(await preflightTalosToolExecution(attrezzo('library_find'), '{}', deps({ permissions: { read: 'ask' } })))
            .toMatchObject({ status: 'authorization_required', request: { allowPersistent: true } })
    })

    it('DALTESTO-06 la posizione, le notifiche, il calendario e la rete chiedono sempre', async () => {
        for (const name of ['device_location', 'device_notifications_list', 'calendar_read', 'web_search', 'local_models_search']) {
            expect((await preflightTalosToolExecution(attrezzo(name), '{}', deps())).status, name).toBe('authorization_required')
        }
    })

    it('DALTESTO-07 la carta confermata fa partire QUELLA chiamata, una sola', async () => {
        const digest = await digestTalosToolAuthorizationInput({ q: 'x' })
        const authorizationRequest: TalosToolAuthorizationRequestV1 = {
            schema_version: 1, id: 'r1', checkpoint_id: 'c1', session_id: 's1', send_id: 'i1', model_profile_id: null,
            call_id: 'local_0', tool: 'memory_write', actions: ['write'], input: { q: 'x' }, input_digest: digest,
            allow_persistent: false, decision: 'allow_once', created_at: '2026-12-29T10:00:00.000Z',
            decided_at: '2026-12-29T10:00:01.000Z', dal_testo: true,
        }
        const tool = attrezzo('memory_write')
        expect((await executeTalosTool(tool, '{"q":"x"}', deps({ authorizationRequest }))).ok).toBe(true)
        expect((await executeTalosTool(tool, '{"q":"altro"}', deps({ authorizationRequest }))).ok).toBe(false)
        expect((await executeTalosTool(tool, '{"q":"x"}', deps({ authorizationRequest, callId: 'local_1' }))).ok).toBe(false)
        expect(run).toHaveBeenCalledTimes(1)
    })

    it('DALTESTO-08 un piano già approvato per lo stesso attrezzo non sostituisce la carta', () => {
        const piano = {
            ...talosBuildPlan('p1', [{
                id: 'a', tool: 'memory_write', title: 'x', input: {}, digest: '', actions: ['write'], allowed: true, asks: true,
                critical: false,
                security: {
                    risk: 'R1', reversibility: 'reversible', readsPrivateData: false, readsUntrustedContent: false, canTransmit: false,
                },
            }], TALOS_EMPTY_CHAIN, 'turn'),
            state: 'approved',
            matchArguments: false,
        } as never
        const richiesta = { tool: 'memory_write', digest: '', risk: 'R1' }
        // Controprova: senza il motivo «dal testo» quel piano copre il passo.
        expect(talosPlanReplacesConsent(piano, richiesta, TALOS_EMPTY_CHAIN)).toBe(true)
        expect(talosPlanReplacesConsent(piano, { ...richiesta, reason: 'dal_testo' }, TALOS_EMPTY_CHAIN)).toBe(false)
    })

    it('DALTESTO-09 chiamata del motore (formato nativo) o fornitore API: come prima', async () => {
        for (const dalTesto of [false, undefined]) {
            expect((await preflightTalosToolExecution(attrezzo('memory_write'), '{}', deps({ dalTesto }))).status).toBe('ready')
        }
    })

    it('DALTESTO-10 l\'elenco dell\'eccezione, per intero: allargarlo è una decisione, non un effetto', () => {
        const senzaCarta = TALOS_AGENT_TOOL_CONTROLS.map((v) => v.id).filter((id) => talosLetturaSenzaCarta(attrezzo(id)))
        expect([...senzaCarta].sort()).toEqual([
            'device_status', 'library_file_origin', 'library_find', 'library_read', 'local_models_status', 'memory_find',
            'notes_find', 'research_find', 'tasks_find', 'time_now',
        ])
        // Uno strumento che nessuno ha dichiarato non passa per lettura, anche se dice di leggere soltanto.
        expect(talosLetturaSenzaCarta(attrezzo('dynamic:meteo', ['read']))).toBe(false)
    })
})
