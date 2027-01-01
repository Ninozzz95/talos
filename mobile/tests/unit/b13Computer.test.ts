// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createTalosI18n, type TalosI18nPlugin } from '@/i18n'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { qrRemotoInAttesa } from '@/lib/remoto/linkRemoto'
import type { ComputerRicordato, FaseAccoppiamento } from '@/lib/remoto/computerRemoti'
import { handleTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import ComputerScreen from '@/screens/ComputerScreen.vue'
import ComputerItemScreen from '@/screens/ComputerItemScreen.vue'

const bridge = vi.hoisted(() => ({ active: true, push: vi.fn(), replace: vi.fn(), settings: vi.fn() }))
vi.mock('vue-router', () => ({
    useRouter: () => bridge,
    useRoute: () => ({ params: { pcId: '31AB01' } }),
}))
vi.mock('@/lib/remoto/computerRemoti', () => ({ useComputerRemoti: () => bridge.active ? remote : null }))
vi.mock('@/services/devicePermissions', () => ({ openTalosAppSettings: bridge.settings }))
vi.mock('@/stores/notificationCentre', () => ({ talosNotify: vi.fn() }))

const first = { pcId: '31AB01', nome: 'Studio', relay: null, accoppiatoAlle: 12345 }
const second = { ...first, pcId: '9BC002', accoppiatoAlle: 12340 }
const confirmation = { tipo: 'conferma', codice: '027584', pc: { id: first.pcId, nome: first.nome } } as const
const online = { inLinea: true, conteggi: { totale: 4, inCorso: 2, aspettaTe: 1 } }
const enabled = { accese: true, disponibili: true, errore: null, daMandare: false, vapid: true, consentite: true }
const remote = {
    elenco: ref<ComputerRicordato[]>([]), fase: ref<FaseAccoppiamento>({ tipo: 'inattivo' }),
    aggiorna: vi.fn(), riepilogo: vi.fn(), controlla: vi.fn(), dimentica: vi.fn(),
    collegaUnComputer: vi.fn(), accoppia: vi.fn(), annulla: vi.fn(), riposa: vi.fn(),
    notifiche: vi.fn(), provaNotifica: vi.fn(),
}
const el = (name: string) => `[data-testid="talos-computer-${name}"]`
let i18n: TalosI18nPlugin['global']
let previous: string
function show(detail = false, locale = 'it') {
    i18n.locale.value = locale
    return mount(detail ? ComputerItemScreen : ComputerScreen, {
        attachTo: document.body,
        global: {
            stubs: { teleport: true },
        },
    })
}
enableAutoUnmount(afterEach)
beforeEach(async () => {
    i18n = (await createTalosI18n()).global
    previous = i18n.locale.value
    i18n.setLocaleMessage('it', TALOS_IT_MESSAGES)
    vi.resetAllMocks()
    bridge.active = true
    remote.fase.value = { tipo: 'inattivo' }
    remote.elenco.value = []
    qrRemotoInAttesa.value = null
    remote.aggiorna.mockResolvedValue(undefined)
    remote.collegaUnComputer.mockResolvedValue(undefined)
    remote.riepilogo.mockResolvedValue(online)
    remote.controlla.mockResolvedValue({ inLinea: true, percorso: 'relay', rttMs: 65 })
    remote.notifiche.mockResolvedValue(enabled)
})
afterEach(() => { i18n.locale.value = previous })

describe('Computer · associazione dal telefono', () => {
    it('spiega dove trovare il QR, gestisce Indietro e apre lo scanner solo alla richiesta esplicita', async () => {
        const w = show()
        await w.get(el('connect')).trigger('click')
        expect(remote.collegaUnComputer).not.toHaveBeenCalled()
        expect(w.get('[role="dialog"]').text()).toContain('Dispositivi collegati')
        expect(handleTalosOverlayBack()).toBe(true)
        await nextTick()
        expect(w.find('[role="dialog"]').exists()).toBe(false)
        await w.get(el('connect')).trigger('click')
        await w.get(el('scan-qr')).trigger('click')
        expect(remote.collegaUnComputer).toHaveBeenCalledOnce()
        expect(w.find('[role="dialog"]').exists()).toBe(false)
    })

    it('un invito in arrivo sostituisce le istruzioni senza scanner né dati del link in pagina', async () => {
        const w = show()
        await w.get(el('connect')).trigger('click')
        qrRemotoInAttesa.value = 'invito-di-prova'
        await flushPromises()
        expect(remote.accoppia).toHaveBeenCalledWith('invito-di-prova')
        expect(remote.collegaUnComputer).not.toHaveBeenCalled()
        expect(w.find('[role="dialog"]').exists()).toBe(false)
        expect(w.html()).not.toContain('invito-di-prova')
    })

    it.each(['it', 'en'])('annuncia le sei cifre inclusi gli zeri, attende il PC e consente solo di annullare · %s', async (locale) => {
        remote.fase.value = confirmation
        const w = show(false, locale)
        const panel = w.get(el('confirm'))
        expect(panel.text()).toContain('Studio')
        expect(panel.get(el('code')).text()).toBe('027 584')
        expect(panel.get(el('code')).attributes('aria-label')).toBe('0 2 7 5 8 4')
        expect(panel.get(el('code')).attributes('role')).toBe('img')
        expect(panel.get(el('waiting')).text()).toContain(locale === 'it' ? 'In attesa' : 'Waiting')
        expect(panel.text()).toContain(locale === 'it' ? 'solo sul computer' : 'only on the computer')
        expect(panel.findAll('button')).toHaveLength(1)
        await panel.get(el('code-different')).trigger('click')
        expect(remote.annulla).toHaveBeenCalledOnce()
    })

    it('un QR scaduto richiede un QR nuovo e Riprova usa lo scanner esistente', async () => {
        remote.fase.value = { tipo: 'errore', code: 'PAIR_EXPIRED' }
        const w = show()
        expect(w.get(el('error')).attributes('role')).toBe('alert')
        expect(w.get(el('retry')).text()).toContain('QR nuovo')
        await w.get(el('retry')).trigger('click')
        expect(remote.collegaUnComputer).toHaveBeenCalledOnce()
        remote.fase.value = { tipo: 'errore', code: 'PAIR_REJECTED' }
        await nextTick()
        expect(w.get(el('retry')).text()).toBe('Riprova')
        expect(w.get(el('error')).text()).toContain('rifiutato')
    })

    it('senza plugin mostra il limite della piattaforma', () => {
        bridge.active = false
        const w = show()
        expect(w.text()).toContain('Android')
        expect(w.find('button').exists()).toBe(false)
    })
})

describe('Computer · destinazione e notifiche', () => {
    it('distingue gli omonimi anche nei comandi e apre le sessioni del PC indicato', async () => {
        remote.elenco.value = [first, second]
        const w = show()
        await flushPromises()
        const cards = w.findAll(el('card'))
        for (const [index, code] of ['31ab', '9bc0'].entries()) {
            const card = cards[index]!
            expect(card.get(el('card-name')).text()).toContain('Studio · ' + code)
            expect(card.get(el('card-status')).attributes('role')).toBe('status')
            expect(card.get(el('open-codice')).attributes('aria-label')).toContain('Studio · ' + code)
            expect(card.get(el('card-counts')).text()).toContain('aspetta te')
        }
        await cards[1]!.get(el('open-codice')).trigger('click')
        expect(bridge.push).toHaveBeenCalledWith({ name: 'harness', query: { dove: second.pcId } })
        await cards[0]!.get(el('card-name')).trigger('click')
        expect(bridge.push).toHaveBeenCalledWith({ name: 'computer-item', params: { pcId: first.pcId } })
    })

    it('la revoca nasconde le sessioni. Dimentica resta annullabile', async () => {
        remote.elenco.value = [first]
        remote.riepilogo.mockResolvedValue({ inLinea: false, code: 'REVOKED' })
        const w = show()
        await flushPromises()
        expect(w.find(el('open-codice')).exists()).toBe(false)
        await w.get(el('forget-main')).trigger('click')
        expect(w.get('[role="dialog"]').text()).toContain('Studio')
        await w.get(el('forget-cancel')).trigger('click')
        expect(remote.dimentica).not.toHaveBeenCalled()
    })

    it.each(['REVOKED', 'NOT_PAIRED'])('distingue la revoca %s dalla mancata connessione anche nei dettagli', async code => {
        remote.elenco.value = [first]
        remote.controlla.mockResolvedValue({ inLinea: false, code })
        const w = show(true)
        await flushPromises()
        expect(w.get(el('status')).text()).toContain(TALOS_IT_MESSAGES.computer.removed)
        expect(w.find(el('open-codice')).exists()).toBe(false)
        expect(w.find(el('notifications-switch')).exists()).toBe(false)
        expect(w.find(el('recheck')).exists()).toBe(false)
        expect(w.find(el('forget')).exists()).toBe(true)
        expect(remote.dimentica).not.toHaveBeenCalled()
    })

    it('mantiene sessioni e notifiche quando il PC è solo irraggiungibile', async () => {
        remote.elenco.value = [first]
        remote.controlla.mockResolvedValue({ inLinea: false, code: 'TIMEOUT' })
        const w = show(true)
        await flushPromises()
        expect(w.get(el('status')).text()).toContain(TALOS_IT_MESSAGES.computer.offline)
        expect(w.find(el('open-codice')).exists()).toBe(true)
        expect(w.find(el('notifications-switch')).exists()).toBe(true)
    })

    it('il dettaglio lega l’interruttore alla spiegazione e rilegge lo stato dopo la prova sul PC giusto', async () => {
        remote.elenco.value = [first, second]
        remote.provaNotifica.mockResolvedValue({ esito: 'troppo-presto', attendiMs: 1560 })
        const w = show(true)
        await flushPromises()
        expect(w.get(el('status')).text()).toContain('In linea')
        expect(w.get(el('path')).text()).toContain('65 ms')
        expect(w.get(el('code-short')).text()).toContain('31ab')
        const toggle = w.get(el('notifications-switch'))
        expect(toggle.attributes('aria-describedby')).toBeTruthy()
        expect(document.getElementById(toggle.attributes('aria-describedby')!)?.textContent).toContain('sessione')
        await w.get(el('notifications-test')).trigger('click')
        await flushPromises()
        expect(remote.provaNotifica).toHaveBeenCalledWith(first.pcId)
        expect(remote.notifiche).toHaveBeenCalledTimes(2)
        expect(w.get(el('notifications-note')).text()).toContain('2 s')
    })

    it('dopo il collegamento rispetta il permesso Android e il tasto Fatto', async () => {
        remote.fase.value = { tipo: 'fatto', pc: { ...first, programma: null, vapid: null, effimero: false } }
        remote.notifiche.mockResolvedValue({ ...enabled, consentite: false })
        const w = show()
        await flushPromises()
        await w.get(el('notifications-settings')).trigger('click')
        expect(bridge.settings).toHaveBeenCalledWith('notifications')
        await w.get(el('paired-done')).trigger('click')
        expect(remote.riposa).toHaveBeenCalledOnce()
    })
})
