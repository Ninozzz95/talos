import { afterEach, describe, expect, it } from 'vitest'
import { talosBuildPlan, talosPlanReplacesConsent, type TalosPlanCandidate } from '@/lib/tools/plan'
import { talosApprovaPiano, talosPianoAttivo, talosPlanFor, talosResetPlans } from '@/lib/tools/planStore'
import { TALOS_EMPTY_CHAIN } from '@/lib/tools/security'

/*
 * 30/12/2026: chi toglieva un passo dal foglio del piano lo vedeva saltare quella volta, ma il piano approvato lo teneva
 * fra i suoi: se il modello lo richiedeva uguale, partiva senza chiedere.
 */
const passo = (id: string, tool: string, digest: string): TalosPlanCandidate => ({
    id, tool, title: tool, input: {}, digest,
    security: { risk: 'R2', reversibility: 'reversible', readsPrivateData: false, readsUntrustedContent: false, canTransmit: false },
    actions: ['write'], allowed: true, asks: true, critical: false,
})
const piano = (scope: 'turn' | 'conversation') => talosBuildPlan(
    'p', [passo('a', 'notes_write', 'aaa'), passo('b', 'files_write', 'bbb')], TALOS_EMPTY_CHAIN, scope,
)
const NESSUNA_REVOCA = { tutti: null, strumenti: new Map<string, string | null>() }
const parteDaSolo =(tool: string, digest: string) => talosPlanReplacesConsent(talosPlanFor('chat'), { tool, digest }, TALOS_EMPTY_CHAIN)

describe('un passo tolto dal piano non parte più tardi da solo', () => {
    afterEach(() => talosResetPlans())

    it.each(['turn', 'conversation'] as const)('PIANO-TOLTO-01 (%s): il passo tolto richiede il consenso, quello tenuto no', (scope) => {
        talosApprovaPiano('chat', piano(scope), ['a'], 'invio', NESSUNA_REVOCA)
        expect(parteDaSolo('files_write', 'bbb')).toBe(false)
        expect(parteDaSolo('notes_write', 'aaa')).toBe(true)
        expect(talosPianoAttivo.value).toBe(true)
    })

    it('PIANO-TOLTO-02: per tutta la conversazione, lo strumento tolto non rientra con argomenti nuovi', () => {
        talosApprovaPiano('chat', piano('conversation'), ['a'], 'invio', NESSUNA_REVOCA)
        expect(parteDaSolo('files_write', 'nuovo')).toBe(false)
        expect(parteDaSolo('notes_write', 'nuovo')).toBe(true)
    })

    it('PIANO-TOLTO-03: tolti tutti i passi non resta nessun piano approvato', () => {
        talosApprovaPiano('chat', piano('turn'), [], 'invio', NESSUNA_REVOCA)
        expect(talosPlanFor('chat')).toBeNull()
        expect(talosPianoAttivo.value).toBe(false)
    })

    it('PIANO-TOLTO-04: senza i segni letti prima della domanda il piano non si concede, e quello di prima si chiude', () => {
        talosApprovaPiano('chat', piano('conversation'), ['a'], 'invio', NESSUNA_REVOCA)
        talosApprovaPiano('chat', piano('conversation'), ['a'], 'invio', null)
        expect(talosPlanFor('chat')).toBeNull()
        expect(talosPianoAttivo.value).toBe(false)
    })
})
