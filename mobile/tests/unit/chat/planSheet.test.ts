// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosMobilePlanSheet from '@/components/chat/TalosMobilePlanSheet.vue'
import { talosBuildPlan, type TalosPlanCandidate } from '@/lib/tools/plan'
import type { TalosToolSecurity } from '@/lib/tools/security'

/**
 * B6 — la scheda del piano.
 *
 * Quello che deve far vedere non e' un gusto: la ricerca sulle schede di
 * approvazione dice che chi approva ha bisogno dell'azione esatta, di su cosa,
 * di quanto e' reversibile, e di cosa succede dicendo di no. Le prime tre in
 * chiaro; la quarta e' la ragione per cui la scheda esiste — **niente e'
 * ancora stato fatto**.
 */

function sicurezza(patch: Partial<TalosToolSecurity> = {}): TalosToolSecurity {
    return {
        risk: 'R1',
        reversibility: 'reversible',
        readsPrivateData: true,
        readsUntrustedContent: false,
        canTransmit: false,
        ...patch,
    }
}

function passo(patch: Partial<TalosPlanCandidate> = {}): TalosPlanCandidate {
    return {
        id: 'p1',
        tool: 'notes_list',
        title: 'Elenca le note',
        input: {},
        digest: 'aaa',
        security: sicurezza(),
        actions: ['read'],
        allowed: true,
        critical: false,
        ...patch,
    }
}

function monta(candidati: TalosPlanCandidate[]) {
    return mount(TalosMobilePlanSheet, {
        props: { plan: talosBuildPlan('piano', candidati), sessionTitle: 'Nuova chat' },
        global: {
            mocks: {
                $t: (chiave: string, valori?: Record<string, unknown>) => (
                    valori ? `${chiave}:${JSON.stringify(valori)}` : chiave
                ),
            },
            stubs: { Teleport: true },
        },
    })
}

describe('la scheda del piano', () => {
    it('elenca ogni passo, nell ordine proposto', () => {
        const wrapper = monta([
            passo({ id: 'a', title: 'Cerca sul web' }),
            passo({ id: 'b', title: 'Scrivi un documento' }),
        ])
        const righe = wrapper.findAll('[data-plan-step]')

        expect(righe).toHaveLength(2)
        expect(righe[0]!.text()).toContain('Cerca sul web')
        expect(righe[1]!.text()).toContain('Scrivi un documento')
    })

    it('dice che dire di no non costa niente — ed e il motivo per cui esiste', () => {
        expect(monta([passo({ id: 'a' })]).text()).toContain('chat.plan.nothingDoneYet')
    })

    it('un passo NEGATO dal permesso si vede, e non si puo togliere', () => {
        const wrapper = monta([passo({ id: 'a' }), passo({ id: 'b', allowed: false })])

        // Si vede: nasconderlo darebbe l'impressione che non fosse stato chiesto.
        expect(wrapper.findAll('[data-plan-step]')).toHaveLength(2)
        expect(wrapper.text()).toContain('chat.plan.deniedByPolicy')
        // E non ha il tasto per toglierlo: non e' una scelta dell'utente.
        expect(wrapper.find('[data-testid="talos-plan-toggle-b"]').exists()).toBe(false)
    })

    it('togliere un passo lo esclude dall approvazione', async () => {
        const wrapper = monta([passo({ id: 'a' }), passo({ id: 'b' })])
        await wrapper.find('[data-testid="talos-plan-toggle-b"]').trigger('click')
        await wrapper.find('[data-testid="talos-plan-approve"]').trigger('click')

        expect(wrapper.emitted('approve')?.[0]?.[0]).toEqual(['a'])
    })

    it('e si puo RIMETTERE: togliere non e definitivo finche non approvi', async () => {
        const wrapper = monta([passo({ id: 'a' }), passo({ id: 'b' })])
        await wrapper.find('[data-testid="talos-plan-toggle-b"]').trigger('click')
        await wrapper.find('[data-testid="talos-plan-toggle-b"]').trigger('click')
        await wrapper.find('[data-testid="talos-plan-approve"]').trigger('click')

        expect(wrapper.emitted('approve')?.[0]?.[0]).toEqual(['a', 'b'])
    })

    it('un passo IRREVERSIBILE viene detto, e contato', () => {
        const wrapper = monta([
            passo({ id: 'a' }),
            passo({ id: 'b', security: sicurezza({ reversibility: 'irreversible' }) }),
        ])
        expect(wrapper.find('[data-testid="talos-plan-irreversible-warning"]').text())
            .toContain('"count":1')
    })

    it('⛔ e il conto SCENDE quando togli proprio quel passo', async () => {
        const wrapper = monta([
            passo({ id: 'a' }),
            passo({ id: 'b', security: sicurezza({ reversibility: 'irreversible' }) }),
        ])
        await wrapper.find('[data-testid="talos-plan-toggle-b"]').trigger('click')

        // Un avviso che non si muove quando togli il pezzo pericoloso e' un
        // numero che nessuno crederà una seconda volta.
        expect(wrapper.find('[data-testid="talos-plan-irreversible-warning"]').exists()).toBe(false)
    })

    it('togliere TUTTO disabilita l approvazione, invece di approvare il nulla', async () => {
        const wrapper = monta([passo({ id: 'a' })])
        await wrapper.find('[data-testid="talos-plan-toggle-a"]').trigger('click')

        expect(wrapper.find('[data-testid="talos-plan-approve"]').attributes('disabled'))
            .toBeDefined()
    })

    it('B9-PIANO-01 annuncia solo i passi attivi e aggiorna il rischio accanto alle azioni', async () => {
        const wrapper = monta([
            passo({ id: 'a', input: { file: 'verbale di dicembre.docx' } }),
            passo({ id: 'b', security: sicurezza({ risk: 'R2', reversibility: 'irreversible' }) }),
            passo({ id: 'c', allowed: false, security: sicurezza({ risk: 'R3' }) }),
        ])
        const riepilogo = () => wrapper.get('[role="status"]')
        const rimuovi = () => wrapper.get('[data-testid="talos-plan-toggle-b"]')
        expect(riepilogo().text()).toContain('"count":2')
        expect(riepilogo().text()).toContain('chat.plan.risk.R2')
        expect(wrapper.get('[data-plan-step="a"]').text()).toContain('verbale di dicembre.docx')
        await rimuovi().trigger('click')
        expect(riepilogo().text()).toContain('"count":1')
        expect(riepilogo().text()).toContain('chat.plan.risk.R1')
        expect(wrapper.get('[data-plan-step="b"]').text()).not.toContain('chat.plan.irreversible')
        await wrapper.get('[data-testid="talos-plan-toggle-a"]').trigger('click')
        expect(riepilogo().text()).toContain('chat.decision.noSteps')
        expect(riepilogo().text()).not.toContain('chat.plan.risk')
        await rimuovi().trigger('click')
        expect(riepilogo().text()).toContain('chat.plan.risk.R2')
        await wrapper.get('[data-testid="talos-plan-approve"]').trigger('click')
        expect(wrapper.emitted('approve')).toEqual([[['b']]])
        wrapper.unmount()
    })

    it('B9-PIANO-02 presenta la chiusura come annullamento e mantiene il segnale later', async () => {
        const wrapper = monta([passo()])
        expect(wrapper.get('[data-testid="talos-plan-later"]').attributes('aria-label'))
            .toBe('chat.decision.closePlan')
        await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
        expect(wrapper.emitted('later')).toEqual([[]])
        expect(wrapper.emitted('approve')).toBeUndefined()
        wrapper.unmount()
    })

    it('«non farlo» e «chiudi» emettono due segnali distinti', async () => {
        const wrapper = monta([passo({ id: 'a' })])
        await wrapper.find('[data-testid="talos-plan-cancel"]').trigger('click')
        await wrapper.find('[data-testid="talos-plan-later"]').trigger('click')

        // App.vue collega entrambi i segnali ad answerPlan(null).
        expect(wrapper.emitted('cancel')).toHaveLength(1)
        expect(wrapper.emitted('later')).toHaveLength(1)
    })
})

/*
 * Row 26 (split screen, a foldable's cover screen, the keyboard): the plan card is an authorization card that grew upwards from
 * the bottom with no ceiling. In a window ~440 points tall (an upright phone in the top half of split screen) or sideways, a plan
 * of a few steps pushed its title and its close button off the top, and there was no scroll: the buttons said «approve N» with no
 * way to see the steps. Like the consent sheet and the recovery card (row 23): `max-h-[85dvh]`, title row and buttons fixed, the
 * steps scroll.
 */
describe('la scheda del piano in una finestra bassa (riga 26)', () => {
    it('PLAN-LATO-01 a ceiling of 85dvh, title row and buttons fixed, the steps and the irreversible warning scroll', () => {
        const passi = Array.from({ length: 8 }, (_, i) => passo({
            id: `p${i}`,
            title: `Passo ${i}`,
            security: sicurezza(i === 3 ? { reversibility: 'irreversible' } : {}),
        }))
        const w = monta(passi)
        const carta = w.get('[data-testid="talos-plan-sheet"]')
        expect(carta.classes()).toEqual(expect.arrayContaining(['flex', 'flex-col', 'max-h-[85dvh]', 'talos-carta-in-basso']))
        const corpo = carta.get('[data-testid="talos-plan-corpo"]')
        expect(corpo.classes()).toEqual(expect.arrayContaining(['min-h-0', 'flex-1', 'overflow-y-auto']))
        expect(corpo.findAll('[data-plan-step]')).toHaveLength(8)
        expect(corpo.find('[data-testid="talos-plan-irreversible-warning"]').exists()).toBe(true)
        expect(corpo.find('#talos-plan-title').exists(), 'the title stays out of the scroll').toBe(false)
        expect(corpo.find('[data-testid="talos-plan-later"]').exists()).toBe(false)
        expect(corpo.find('[data-testid="talos-plan-approve"]').exists(), 'the buttons stay out of the scroll').toBe(false)
        for (const figlio of Array.from(carta.element.children)) {
            if (figlio !== corpo.element) expect(figlio.classList.contains('shrink-0'), figlio.outerHTML.slice(0, 80)).toBe(true)
        }
    })
})
