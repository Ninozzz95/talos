// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const azioni = vi.hoisted(() => ({
    controlla: vi.fn(async () => 'aggiornata' as const),
    imposta: vi.fn(async () => undefined),
    modo: vi.fn(async () => undefined),
    annulla: vi.fn(async () => undefined),
}))
vi.mock('@/services/appUpdates', async (originale) => ({
    ...(await originale<typeof import('@/services/appUpdates')>()),
    talosControllaOra: azioni.controlla,
    talosImpostaAggiornamenti: azioni.imposta,
    talosImpostaModoAggiornamenti: azioni.modo,
    talosAnnullaSalto: azioni.annulla,
}))

import TalosMobileSettingsUpdatesPanel from '@/components/talos/settings/TalosMobileSettingsUpdatesPanel.vue'
import { talosApplicaStatoAggiornamenti, talosAzzeraAggiornamentiPerTest } from '@/services/appUpdates'
import { talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import { talosFormatBytes } from '@/lib/models/presentation'

/*
 * Impostazioni › Aggiornamenti. Owner 22/10/2026 «semplice a primo sguardo, avanzato a richiesta»: a primo sguardo la versione,
 * «Controlla ora» e UN interruttore; il resto sotto «Avanzate», chiusa.
 */
afterEach(() => {
    talosAzzeraAggiornamentiPerTest()
    talosSegnaleAggiornamento.aperto = false
    for (const f of Object.values(azioni)) f.mockClear()
})

function visibili(w: ReturnType<typeof mount>) {
    const corpo = w.get('[data-testid="talos-updates-advanced-body"]').element as HTMLElement
    return w.findAll('[role="switch"]').filter((s) => !corpo.contains(s.element))
}

describe('Impostazioni › Aggiornamenti', () => {
    // Owner 02/12/2026 (v3053): l'interruttore unico diventa tre scelte, Scarica e avvisa / Solo avvisa / Spento.
    it('UPD-SET-01 a primo sguardo: versione, Controlla ora e le tre scelte; nessun interruttore; Avanzate chiusa', () => {
        talosApplicaStatoAggiornamenti({ installata: '0.1.43' })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        expect(w.get('[data-testid="talos-updates-installed"]').text()).toBe('0.1.43')
        expect(w.get('[data-testid="talos-updates-check"]').text()).toContain('Check now')
        expect(visibili(w)).toHaveLength(0)
        const scelte = w.get('[data-testid="talos-updates-mode"]')
        expect(scelte.attributes('role')).toBe('radiogroup')
        const radio = scelte.findAll('[role="radio"]')
        expect(radio.map((r) => r.attributes('data-mode'))).toEqual(['scarica', 'avvisa', 'spento'])
        expect(radio.map((r) => r.find('[data-label]').text())).toEqual(['Download and tell me', 'Only tell me', 'Off'])
        expect(radio.map((r) => r.attributes('aria-checked'))).toEqual(['true', 'false', 'false'])
        expect(w.get('[data-testid="talos-updates-advanced"]').attributes('aria-expanded')).toBe('false')
        expect(w.get('[data-testid="talos-updates-advanced-body"]').attributes('aria-hidden')).toBe('true')
    })

    it('UPD-SET-02 Controlla ora dice l\'esito', async () => {
        const w = mount(TalosMobileSettingsUpdatesPanel)
        await w.get('[data-testid="talos-updates-check"]').trigger('click')
        await flushPromises()
        expect(azioni.controlla).toHaveBeenCalledTimes(1)
        expect(w.get('[data-testid="talos-updates-check-result"]').text()).toBe('TALOS is up to date.')
    })

    it('UPD-SET-03 con una versione pronta l\'azione è installarla, e apre il cassetto', async () => {
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.44', installata: '0.1.43' })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        expect(w.find('[data-testid="talos-updates-check"]').exists()).toBe(false)
        await w.get('[data-testid="talos-updates-install"]').trigger('click')
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })

    it('UPD-SET-05 «la sto scaricando» sparisce quando lo scaricamento è finito (visto sul Pad il 22/10 alle 22:41)', async () => {
        azioni.controlla.mockResolvedValueOnce('trovata' as never)
        talosApplicaStatoAggiornamenti({ installata: '0.1.43' })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        await w.get('[data-testid="talos-updates-check"]').trigger('click')
        talosApplicaStatoAggiornamenti({ fase: 'IN_SCARICAMENTO', versione: '0.1.44' })
        await flushPromises()
        expect(w.get('[data-testid="talos-updates-check-result"]').text()).toBe('0.1.44 found: it is downloading now.')
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA' })
        await flushPromises()
        expect(w.find('[data-testid="talos-updates-check-result"]').exists()).toBe(false)
        expect(w.get('[data-testid="talos-updates-install"]').text()).toBe('View update')
        expect(w.get('[data-testid="talos-updates-last-check"]').text()).toContain('0.1.44')
        expect(w.get('[data-testid="talos-updates-install"]').attributes('aria-haspopup')).toBe('dialog')
    })

    // ⛔ D-UPD-1 (PJZ110, 25/10): mentre la 0.1.45 non si scaricava, il pannello diceva insieme «TALOS è aggiornato» e «la sto
    // scaricando», e nessun avanzamento. La riga dell'ultimo controllo dice ciò che il controllo ha trovato.
    it('UPD-SET-06 mentre scarica la riga dice la versione trovata, mai «aggiornato»', () => {
        talosApplicaStatoAggiornamenti({ installata: '0.1.45', fase: 'IN_SCARICAMENTO', versione: '0.1.46', ultimoControllo: Date.now() })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        expect(w.get('[data-testid="talos-updates-last-check"]').text()).toBe('Last check just now: found 0.1.46.')
    })

    it('UPD-SET-07 mentre scarica mostra quanto è arrivato, e niente prima del primo byte né a file finito', async () => {
        talosApplicaStatoAggiornamenti({ installata: '0.1.45', fase: 'IN_SCARICAMENTO', versione: '0.1.46', dimensione: 164_110_487 })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        expect(w.find('[data-testid="talos-updates-progress"]').exists()).toBe(false)
        talosApplicaStatoAggiornamenti({ scaricati: 41_000_000 })
        await flushPromises()
        expect(w.get('[data-testid="talos-updates-progress"]').text())
            .toBe(`Downloading 0.1.46: ${talosFormatBytes(41_000_000)} of ${talosFormatBytes(164_110_487)}`)
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', scaricati: 164_110_487 })
        await flushPromises()
        expect(w.find('[data-testid="talos-updates-progress"]').exists()).toBe(false)
    })

    it('UPD-SET-08 con l\'avanzamento in vista «la sto scaricando» non si ripete', async () => {
        azioni.controlla.mockResolvedValueOnce('trovata' as never)
        talosApplicaStatoAggiornamenti({ installata: '0.1.45' })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        await w.get('[data-testid="talos-updates-check"]').trigger('click')
        talosApplicaStatoAggiornamenti({ fase: 'IN_SCARICAMENTO', versione: '0.1.46', dimensione: 164_110_487, scaricati: 1_000_000 })
        await flushPromises()
        expect(w.find('[data-testid="talos-updates-check-result"]').exists()).toBe(false)
        expect(w.find('[data-testid="talos-updates-progress"]').exists()).toBe(true)
    })

    it('UPD-SET-09 scaricamento fallito: la riga dice la versione trovata, non «aggiornato»', () => {
        talosApplicaStatoAggiornamenti({ installata: '0.1.45', fase: 'FALLITA', versione: '0.1.46', motivo: 'scaricamento:gone', ultimoControllo: Date.now() })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        expect(w.get('[data-testid="talos-updates-last-check"]').text()).toBe('Last check just now: found 0.1.46.')
    })

    it('UPD-SET-04 Avanzate si apre a richiesta e mostra Wi-Fi, avviso e permesso', async () => {
        talosApplicaStatoAggiornamenti({ permessoConcesso: false, dimensione: 192749764 })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        await w.get('[data-testid="talos-updates-advanced"]').trigger('click')
        expect(w.get('[data-testid="talos-updates-advanced"]').attributes('aria-expanded')).toBe('true')
        const corpo = w.get('[data-testid="talos-updates-advanced-body"]')
        expect(corpo.text()).toContain('Wi-Fi only')
        expect(corpo.text()).toContain('Notify me when it’s ready')
        expect(w.get('[data-testid="talos-updates-permission"]').text()).toContain('Not granted yet')
    })

    it('UPD-SET-10 le tre scelte: quella scelta si scrive, quella attiva si legge dal nativo', async () => {
        talosApplicaStatoAggiornamenti({ automatici: true, scaricaDaSola: false })
        const w = mount(TalosMobileSettingsUpdatesPanel)
        const avvisa = () => w.get('[data-testid="talos-updates-mode"] [data-mode="avvisa"]')
        expect(avvisa().attributes('aria-checked')).toBe('true')
        await w.get('[data-testid="talos-updates-mode"] [data-mode="spento"]').trigger('click')
        expect(azioni.modo).toHaveBeenCalledWith('spento')
        talosApplicaStatoAggiornamenti({ automatici: false })
        await flushPromises()
        expect(w.get('[data-testid="talos-updates-mode"] [data-mode="spento"]').attributes('aria-checked')).toBe('true')
        expect(avvisa().attributes('aria-checked')).toBe('false')
    })

    it('UPD-SET-11 una versione saltata si vede e si può riprendere', async () => {
        const w = mount(TalosMobileSettingsUpdatesPanel)
        expect(w.find('[data-testid="talos-updates-skipped"]').exists()).toBe(false)
        talosApplicaStatoAggiornamenti({ saltata: '0.1.52' })
        await flushPromises()
        expect(w.get('[data-testid="talos-updates-skipped"]').text()).toContain('You skipped 0.1.52')
        await w.get('[data-testid="talos-updates-unskip"]').trigger('click')
        expect(azioni.annulla).toHaveBeenCalledTimes(1)
    })
})
