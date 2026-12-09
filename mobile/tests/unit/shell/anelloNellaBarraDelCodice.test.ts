// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import TalosTabletSidebar from '@/components/shell/TalosTabletSidebar.vue'
import { TALOS_TABLET_SIDEBAR_DEFAULT, TALOS_TABLET_SIDEBAR_MIN } from '@/lib/tabletLayout'

/**
 * Pad, linea 0.1.53 (foto-0153-linea-r4 29-30): sullo schermo Codice la testa della barra del tablet ha un pulsante in
 * più (la freccia che chiude l'elenco). ☰, freccia, «TALOS», campanella e anello non stavano nei 260 px della barra:
 * nessuno dei cinque si stringeva, e l'anello finiva per metà sotto il pannello principale (il tocco andava lì).
 * Misurato sulla foto (densità 2,625): ☰ e freccia a 16 e 72, «TALOS» da 128 a 184 (56 px), campanella a 192, anello
 * da 240 a 288, barra larga 260.
 *
 * La cura: il marchio è l'unico che può cedere. Nel Codice si nasconde quando la testa non ha posto per lui intero
 * (regola di contenitore, in rem, così segue la scala del testo), e in ogni caso si stringe prima dei pulsanti.
 * jsdom non disegna: si prova la regola vera del foglio di stile e il conto dei pulsanti montati davvero.
 */
const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', name: 'qualsiasi', component: { template: '<div />' } }],
})

afterEach(() => { document.body.innerHTML = '' })

function mountSidebar(variant: 'chat' | 'harness') {
    return mount(TalosTabletSidebar, {
        attachTo: document.body,
        global: {
            plugins: [router],
            stubs: {
                ChatsScreen: { template: '<div />' },
                HarnessScreen: { template: '<div />' },
                TalosMobileNotificationBell: { template: '<button class="min-w-touch" data-testid="stub-bell" />' },
                TalosMobileDownloadRing: { template: '<button class="min-w-touch" data-testid="stub-ring" />' },
            },
        },
        props: { width: TALOS_TABLET_SIDEBAR_MIN, variant },
    })
}

const sorgente = readFileSync(resolve(__dirname, '../../../src/components/shell/TalosTabletSidebar.vue'), 'utf8')
const REM = 16
const TOCCO = 3 * REM // --talos-touch-target
const MARCHIO = 56 // «TALOS», misurato sul Pad
const PASSO = 8 // gap-2
const BORDI = 32 // px-4

describe('l’anello dei download nella barra del Codice sul tablet (Pad 0.1.53)', () => {
    it('il marchio cede il posto: si stringe prima dei pulsanti, che non si stringono', async () => {
        const w = mountSidebar('harness')
        await flushPromises()
        const marchio = w.get('[data-testid="talos-tablet-brand"]')
        expect(marchio.classes()).toContain('min-w-0')
        expect(marchio.classes()).toContain('truncate')
        expect(w.get('[data-testid="talos-tablet-app-actions"]').classes()).toContain('shrink-0')
        expect(w.find('[data-testid="stub-ring"]').exists()).toBe(true)
    })

    it('nel Codice il marchio sparisce sotto la larghezza che lo contiene intero, e la soglia fa i conti giusti', async () => {
        const w = mountSidebar('harness')
        await flushPromises()
        const testa = w.get('[data-testid="talos-tablet-head"]')
        const marchio = w.get('[data-testid="talos-tablet-brand"]')
        expect(testa.classes()).toContain('talos-tablet-head')
        expect(marchio.classes()).toContain('talos-tablet-brand-codice')
        expect(sorgente).toMatch(/\.talos-tablet-head\s*\{[^}]*container-type:\s*inline-size/)
        const regola = /@container\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.talos-tablet-brand-codice\s*\{\s*display:\s*none/.exec(sorgente)
        expect(regola, 'manca la regola che nasconde il marchio').not.toBeNull()
        const soglia = Number(regola![1]) * REM
        // Pulsanti montati nella testa: ☰, freccia, campanella, anello. Fra i quattro elementi della riga tre passi.
        const pulsanti = testa.findAll('button').length
        expect(pulsanti).toBe(4)
        const conMarchio = pulsanti * TOCCO + 3 * PASSO + MARCHIO
        // Sopra la soglia il marchio entra intero; sotto si nasconde. Alla larghezza minima (260) si nasconde, e i
        // pulsanti da soli ci stanno.
        expect(soglia).toBeGreaterThanOrEqual(conMarchio)
        expect(TALOS_TABLET_SIDEBAR_MIN - BORDI).toBeLessThanOrEqual(soglia)
        expect(pulsanti * TOCCO + 2 * PASSO).toBeLessThanOrEqual(TALOS_TABLET_SIDEBAR_MIN - BORDI)
        // Alla larghezza di serie (320) il marchio resta.
        expect(TALOS_TABLET_SIDEBAR_DEFAULT - BORDI).toBeGreaterThan(soglia)
    })

    it('nelle chat il marchio resta (la freccia non c’è, il posto basta)', async () => {
        const w = mountSidebar('chat')
        await flushPromises()
        const marchio = w.get('[data-testid="talos-tablet-brand"]')
        expect(marchio.classes()).not.toContain('talos-tablet-brand-codice')
        expect(marchio.classes()).toContain('min-w-0')
    })
})
