// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount, shallowMount } from '@vue/test-utils'
import TalosCodiceR4Header from '@/components/codice/TalosCodiceR4Header.vue'
import TalosCodiceR4Viste, { chiaveIdViste } from '@/components/codice/TalosCodiceR4Viste.vue'
import TalosCodiceR4Coda from '@/components/codice/TalosCodiceR4Coda.vue'
import TalosCodiceR4FermaTuttoSheet from '@/components/codice/TalosCodiceR4FermaTuttoSheet.vue'
import CodiceR4Screen from '@/screens/CodiceR4Screen.vue'
import type { OpzioniConversazioneR4 } from '@/composables/useConversazioneR4'
import type { AttesaConsenso } from '@/lib/remoto/consensoDelPc'
import { riassuntoReviewR4 } from '@/lib/harness/r4/revisioneR4'

enableAutoUnmount(afterEach)
const id = (nome: string) => `[data-testid="talos-codice-r4-${nome}"]`
const foglio = { template: '<section role="dialog"><slot /></section>' }
const globale = { stubs: { TalosMobileComposerSheet: foglio } }
const pcId = 'cafe000012345678'
const destinazione = 'Studio Pro · cafe'
let locale = false
const cliente = { richiesta: async () => ({ stato: 404, corpo: '{}' }) }
const vai = vi.fn()
const ponte = vi.fn()
const annulla = vi.fn()
const storiaFinita = ref(false)
const attesa = ref<AttesaConsenso | null>(null)
const file = [{ path: 'src/indice.ts', aggiunte: 6, rimozioni: 1 }]

vi.mock('vue-router', () => ({
    useRoute: () => ({ params: { pcId: locale ? undefined : pcId, id: 's1' }, query: {} }),
    useRouter: () => ({ replace: vi.fn(), push: vai }),
}))
vi.mock('@/lib/remoto/computerRemoti', () => ({
    useComputerRemoti: () => ({ elenco: ref([{ pcId, nome: 'Studio Pro' }]) }),
}))
vi.mock('@/lib/remoto/pluginRemoto', () => ({ pluginRemoto: () => ({}) }))
vi.mock('@/lib/remoto/sessioneRemota', () => ({ apriPonteRemoto: () => ponte() }))
vi.mock('@/lib/harness/r4/ultimaSessioneAperta', () => ({ ricordaSessioneAperta: vi.fn() }))
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({ profiles: ref([]), discoveryProblems: ref([]), refreshingModels: ref(false) }),
}))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => ({ cartella: '/dati/riservati/mobile/' }) }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => cliente }))
vi.mock('@/services/secureKeyStore', () => ({ hasProviderKey: async () => false }))
vi.mock('@/composables/useConversazioneR4', async (originale) => {
    const reale = await originale<typeof import('@/composables/useConversazioneR4')>()
    return {
        ...reale,
        useConversazioneR4(opzioni: OpzioniConversazioneR4) {
            const c = reale.useConversazioneR4(opzioni)
            return {
                ...c, apri: vi.fn(), attesaConsenso: attesa, annullaConsenso: annulla, storiaFinita,
                messaggi: ref([{ id: 'm1', role: 'assistant', content: 'OK' }]),
                pannello: computed(() => ({ ...c.pannello.value, file })),
            }
        },
    }
})

beforeEach(() => {
    locale = false
    vai.mockReset()
    storiaFinita.value = false
    attesa.value = null
    annulla.mockReset()
    ponte.mockReset().mockResolvedValue({
        ponte: cliente,
        chiudi: async () => {}, segnaVista: async () => {},
    })
})

function schermata() {
    return shallowMount(CodiceR4Screen, {
        attachTo: document.body,
        global: { stubs: {
            TalosMobileScreen: { template: '<main><slot /></main>' },
            TalosCodiceR4Header: false, TalosCodiceR4Viste: false, TalosRigaInCorso: false, Button: false, Primitive: false,
            // pieces of the screen itself, moved to their own files: rendered for real, like before
            TalosCodiceR4Collegamento: false, TalosCodiceR4ApriRevisione: false,
        } },
    })
}

describe('B12 · sessione R4', () => {
    it('mantiene titolo, destinazione e accesso ai comandi dal foglio compatto', async () => {
        const w = mount(TalosCodiceR4Header, {
            props: { titolo: 'Catalogo', destinazione, occupato: false, conSessione: true, soloDalPc: 'Solo sul PC' },
            global: globale,
        })
        const dettagli = w.get(id('dettagli'))
        expect(dettagli.text()).toContain(destinazione)
        expect(dettagli.attributes('aria-label')).toContain(destinazione)
        expect(w.get(id('titolo')).text()).toBe('Catalogo')
        await dettagli.trigger('click')
        expect(w.emitted('dettagli')).toHaveLength(1)
        await w.get(id('altro')).trigger('click')
        for (const nome of ['esporta', 'condividi']) {
            expect(w.get(id(nome)).attributes('disabled')).toBeDefined()
            expect(w.get(id(nome)).text()).toContain('Solo sul PC')
        }
        await w.get('[role="dialog"] ' + id('comandi-menu')).trigger('click')
        expect(w.emitted('comandi')).toHaveLength(1)
        expect(w.find('[role="dialog"]').exists()).toBe(false)
    })

    it.each(['schede', 'barra'] as const)('collega la navigazione (%s) ai pannelli e sposta il fuoco con la tastiera', async forma => {
        const w = mount(TalosCodiceR4Viste, {
            attachTo: document.body,
            props: { vista: 'chat', forma, fileRevisione: null },
            global: { provide: { [chiaveIdViste]: 'sessione' } },
        })
        const chat = w.get(id('vista-chat'))
        const review = w.get(id('vista-revisione'))
        expect(w.findAll('[role=tab][tabindex="0"]')).toHaveLength(1)
        expect(review.attributes('aria-controls')).toBe('sessione-pannello-revisione')
        expect(w.find(id('vista-revisione-numero')).exists()).toBe(false)
        await w.setProps({ fileRevisione: 0 })
        expect(w.find(id('vista-revisione-numero')).exists()).toBe(false)
        await w.setProps({ fileRevisione: 3 })
        expect(w.get(id('vista-revisione-numero')).text()).toBe('3')
        await chat.trigger('keydown', { key: 'ArrowLeft' })
        await w.setProps({ vista: 'revisione' })
        expect(document.activeElement).toBe(review.element)
        expect(review.attributes('tabindex')).toBe('0')
        await review.trigger('keydown', { key: 'Home' })
        await chat.trigger('keydown', { key: 'End' })
        await review.trigger('keydown', { key: 'ArrowRight' })
        await chat.trigger('keydown', { key: 'ArrowDown' })
        expect(w.emitted('scegli')).toEqual([['revisione'], ['chat'], ['revisione'], ['chat']])
    })

    it('annuncia il numero della coda, mantiene le azioni sulla voce e riprende dalla prima', async () => {
        const voci = ['a', 'b'].map(id => ({ id, testo: 'Messaggio ' + id, immagini: 0 }))
        const w = mount(TalosCodiceR4Coda, {
            props: { coda: { voci, inPausa: false }, giroVivo: true, sessioneId: 's1' },
            global: { stubs: { TalosRowActions: {
                props: ['items', 'testId', 'label'], emits: ['select'],
                template: '<button v-for="i in items" :data-testid="i.testId" @click="$emit(\'select\', i.id)" />',
            } } },
        })
        expect(w.get('[role=status]').text()).toContain('2')
        await w.get('[data-testid=talos-queue-toggle]').trigger('click')
        for (const azione of ['primary', 'edit', 'remove']) {
            await w.get(`[data-testid=talos-queue-${azione}-b]`).trigger('click')
        }
        expect(w.emitted('riporta')).toEqual([['b']])
        expect(w.emitted('togli')).toEqual([['b']])
        await w.setProps({ coda: { voci, inPausa: true } })
        await w.get('[data-testid=talos-queue-resume]').trigger('click')
        expect(w.emitted('invia')).toEqual([['b'], ['a']])
    })

    it('annulla lo stop senza fermare nessuno e conserva il contratto della scelta', async () => {
        const w = mount(TalosCodiceR4FermaTuttoSheet, { props: { quante: 2 }, global: globale })
        await w.get(id('ferma-tutto-annulla')).trigger('click')
        expect(w.emitted('close')).toHaveLength(1)
        expect(w.emitted('scegli')).toBeUndefined()
        await w.get(id('ferma-tutto-ricorda')).trigger('click')
        await w.get(id('ferma-tutto-solo-chat')).trigger('click')
        expect(w.emitted('scegli')).toEqual([['solo-chat', true]])
    })

    it('mantiene il PC durante errore e riprova e lascia spento il compositore', async () => {
        ponte.mockRejectedValueOnce({ code: 'DISCONNECTED' }).mockImplementationOnce(() => new Promise(() => {}))
        const w = schermata()
        await flushPromises()
        const errore = w.get(id('collegamento-fallito'))
        expect(errore.attributes('role')).toBe('alert')
        expect(errore.text()).toContain(destinazione)
        await errore.get('button').trigger('click')
        expect(ponte).toHaveBeenCalledTimes(2)
        expect(w.get('[role=status]').attributes('aria-label')).toContain('2')
        expect(w.get(id('collegamento-compositore')).attributes('inert')).toBeDefined()
        await w.get(id('collegamento-annulla')).trigger('click')
        expect(vai).toHaveBeenCalledWith({ name: 'harness' })
    })

    it('distingue il consenso dall’errore e mantiene l’annullamento sul PC scelto', async () => {
        const w = schermata()
        await flushPromises()
        attesa.value = { richiestaId: 'attesa-1', scadeAlle: Date.now() + 1000 }
        await nextTick()
        const avviso = w.get(id('consenso'))
        expect(avviso.attributes('role')).toBe('status')
        expect(avviso.text()).toContain(destinazione)
        await w.get(id('consenso-annulla')).trigger('click')
        expect(annulla).toHaveBeenCalledOnce()
    })

    it('raggiunge la revisione solo a storia completa e indica il PC per il terminale', async () => {
        const w = schermata()
        await flushPromises()
        expect(w.find(id('apri-revisione')).exists()).toBe(false)
        storiaFinita.value = true
        await nextTick()
        const apri = w.get(id('apri-revisione'))
        expect(apri.text()).toContain(riassuntoReviewR4(file, w.vm.$i18n.locale))
        await apri.trigger('click')
        const tab = w.get(id('vista-revisione'))
        expect(document.activeElement).toBe(tab.element)
        const pannello = document.getElementById(tab.attributes('aria-controls')!)
        expect(pannello?.getAttribute('aria-labelledby')).toBe(tab.attributes('id'))
        expect(pannello?.getAttribute('role')).toBe('tabpanel')
        await w.get(id('vista-terminale')).trigger('click')
        expect(w.get(id('terminale-solo-dal-pc')).text()).toContain(destinazione)
        expect(w.findComponent({ name: 'TalosCodiceR4Terminale' }).exists()).toBe(false)
        await w.get(id('vista-chat')).trigger('click')
        expect(w.get(id('apri-revisione')).isVisible()).toBe(true)
    })

    it('in locale mostra soltanto il nome della cartella e tiene il terminale vivo', async () => {
        locale = true
        const w = schermata()
        await flushPromises()
        const dettagli = w.get(id('dettagli'))
        expect(dettagli.text()).toContain('mobile')
        expect(dettagli.html()).not.toContain('riservati')
        expect(ponte).not.toHaveBeenCalled()
        await w.get(id('vista-terminale')).trigger('click')
        const terminale = w.getComponent({ name: 'TalosCodiceR4Terminale' })
        expect(terminale.isVisible()).toBe(true)
        await w.get(id('vista-chat')).trigger('click')
        expect(terminale.isVisible()).toBe(false)
        await w.get(id('vista-terminale')).trigger('click')
        expect(w.getComponent({ name: 'TalosCodiceR4Terminale' }).vm).toBe(terminale.vm)
    })
})
