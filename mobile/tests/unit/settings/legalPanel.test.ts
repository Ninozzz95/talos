// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import TalosMobileSettingsLegalPanel from '@/components/talos/settings/TalosMobileSettingsLegalPanel.vue'
import { TALOS_MOBILE_SETTINGS_TABS } from '@/components/talos/settings/settingsTabs'
import { TALOS_NATIVE_COMPONENTS } from '@/lib/legal/nativeComponents'

/**
 * ⛔ Note legali complete (owner, 01/10/2026) e PKLA Qualcomm 3.8: l'avviso
 * del software Qualcomm, le sue condizioni leggibili, e la licenza vera di ogni
 * componente spedito — nativi, Android, interfaccia.
 */
describe('Note legali', () => {
    async function monta() {
        const vista = mount(TalosMobileSettingsLegalPanel)
        await flushPromises()
        await new Promise((r) => setTimeout(r, 0))
        await flushPromises()
        return vista
    }

    it('LEG-01 la scheda esiste nelle Impostazioni', () => {
        expect(TALOS_MOBILE_SETTINGS_TABS.some((tab) => tab.id === 'legal')).toBe(true)
    })

    it('LEG-02 l\'avviso Qualcomm c\'è, e le condizioni approvate si leggono', async () => {
        const vista = await monta()
        expect(vista.find('[data-testid="talos-legal-qualcomm"]').text()).toMatch(/Qualcomm Technologies International/)
        await vista.find('[data-testid="talos-legal-qualcomm-terms-toggle"]').trigger('click')
        expect(vista.find('[data-testid="talos-legal-qualcomm-terms"]').text())
            .toMatch(/Leggi sull'esportazione\.|Export laws\./)
    })

    it('LEG-03 i componenti nativi con la licenza vera, anche quando non è permissiva', async () => {
        const vista = await monta()
        const nativi = vista.find('[data-testid="talos-legal-native"]').text()
        expect(nativi).toContain('llama.cpp')
        expect(nativi).toContain('Node.js')
        // il trasporto del controllo remoto, compilato da noi (`jniLibs/PROVENIENZA-IROH.md`, 20/10/2026)
        expect(nativi).toContain('iroh')
        // Una licenza si dice com'è, non si arrotonda: openWakeWord era «Apache-2.0 (da confermare)»; dal 02/12/2026
        // (riga 284, 0.1.52) CC BY-NC-SA 4.0, la licenza che il README dichiara per i modelli inclusi. Dal 09/12/2026
        // (riga 279, 0.1.53) quei due file non ci sono più: mel ed embedding sono rifatti da noi dalla fonte Google
        // Apache-2.0, e nessun componente spedito è non commerciale.
        expect(TALOS_NATIVE_COMPONENTS.find((v) => v.name.startsWith('openWakeWord'))).toBeUndefined()
        const voce = TALOS_NATIVE_COMPONENTS.find((v) => v.name.startsWith('Google speech_embedding'))
        expect(voce?.license).toBe('Apache-2.0')
        expect(voce?.source).toBe('https://www.kaggle.com/models/google/speech-embedding')
        expect(TALOS_NATIVE_COMPONENTS.filter((v) => /NC/u.test(v.license))).toEqual([])
        expect(nativi).toMatch(/Google speech_embedding/u)
        expect(nativi).not.toMatch(/CC-BY-NC|to be confirmed|da confermare/u)
    })

    it('LEG-04 le librerie Android e dell\'interfaccia, dagli elenchi generati', async () => {
        const vista = await monta()
        await vi_waitFor(() => vista.find('[data-testid="talos-legal-npm"]').exists())
        expect(vista.find('[data-testid="talos-legal-android"]').text()).toMatch(/androidx/)
        expect(vista.find('[data-testid="talos-legal-npm"]').text()).toMatch(/vue@/)
    })

    it('LEG-05 lo scanner del QR (ML Kit di Google): le Note legali dicono delle metriche d’uso che Google riceve', async () => {
        const vista = await monta()
        await vi_waitFor(() => vista.find('[data-testid="talos-legal-android"]').exists())
        expect(vista.get('[data-testid="talos-legal-mlkit"]').text()).toMatch(/ML Kit/)
    })

    it('LEG-06 (N1) i nativi e le librerie Android mostrano il testo completo nello stesso blocco richiudibile delle voci npm', async () => {
        const vista = await monta()
        await vi_waitFor(() => vista.find('[data-testid="talos-legal-android"]').exists())
        await vista.get('[data-testid="talos-legal-native-toggle-iroh (iroh-ffi)"]').trigger('click')
        const iroh = vista.get('[data-testid="talos-legal-native-text-iroh (iroh-ffi)"]').text()
        expect(iroh).toContain('Copyright 2025 N0, INC.')
        expect(iroh).toContain('rustls 0.23.46')
        await vista.get('[data-testid="talos-legal-android-toggle-androidx.activity:activity"]').trigger('click')
        expect(vista.get('[data-testid="talos-legal-android-text-androidx.activity:activity"]').text()).toMatch(/Apache License\s+Version 2\.0/)
        // un blocco aperto alla volta, come per npm
        expect(vista.find('[data-testid="talos-legal-native-text-iroh (iroh-ffi)"]').exists()).toBe(false)
        // condizioni di Google: niente testo da ridistribuire, l'indirizzo dove si leggono
        await vista.get('[data-testid="talos-legal-android-toggle-com.google.mlkit:common"]').trigger('click')
        expect(vista.get('[data-testid="talos-legal-android-text-com.google.mlkit:common"]').text()).toContain('developers.google.com/ml-kit/terms')
    })
})

async function vi_waitFor(condizione: () => boolean): Promise<void> {
    for (let i = 0; i < 50; i += 1) {
        if (condizione()) return
        await new Promise((r) => setTimeout(r, 10))
        await flushPromises()
    }
    throw new Error('condizione mai vera')
}
