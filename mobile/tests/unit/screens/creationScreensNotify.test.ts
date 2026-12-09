// @vitest-environment jsdom

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { TALOS_MOBILE_ROUTES } from '@/lib/mobileRoutes'
import {
    talosNotifications,
    talosOnNotificationAndroid,
    talosOnNotificationToast,
    talosResetNotificationCentre,
} from '@/stores/notificationCentre'

/**
 * Le tre creazioni a mano lasciano la STESSA traccia.
 *
 * Owner 2026-08-06: «ogni funzione, tool, download, installazione deve avere
 * notifica toast e Android». La risposta per queste tre non è «nessuna
 * notifica» — è peso `log`: nel registro sì, in faccia no. Chi ha appena premuto
 * «Crea» sta guardando lo schermo e la conferma ce l'ha già, e un avviso che non
 * aggiunge niente insegna a ignorare anche quelli che aggiungono.
 *
 * Il test guarda ENTRAMBE le metà — che la riga finisca nel registro, e che
 * nessuna delle due superfici che interrompono venga toccata. Metà sola
 * lascerebbe passare sia il silenzio totale sia il toast di troppo.
 */

const create = {
    notes: vi.fn(async () => undefined),
    memories: vi.fn(async () => undefined),
    tasks: vi.fn(async () => undefined),
}

vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({
        notes: { create: create.notes },
        memories: { create: create.memories },
        tasks: { create: create.tasks },
    }),
}))

const toast = vi.fn()
const android = vi.fn()

function router() {
    return createRouter({
        history: createMemoryHistory(),
        routes: TALOS_MOBILE_ROUTES.map((r) => ({
            path: r.path, name: r.name, component: { template: '<div />' },
        })),
    })
}

beforeEach(() => {
    talosResetNotificationCentre()
    toast.mockClear()
    android.mockClear()
    Object.values(create).forEach((fn) => fn.mockClear())
    talosOnNotificationToast(toast)
    talosOnNotificationAndroid(android)
})

afterEach(() => {
    talosOnNotificationToast(null)
    talosOnNotificationAndroid(null)
    document.body.innerHTML = ''
})

const casi = [
    { nome: 'nota', modulo: () => import('@/screens/NoteNewScreen.vue'), titolo: 'talos-note-title', corpo: 'talos-note-content', salva: 'talos-note-save', chiave: 'note:created:Una cosa nuova' },
    { nome: 'memoria', modulo: () => import('@/screens/MemoryNewScreen.vue'), titolo: 'talos-memory-title', corpo: 'talos-memory-content', salva: 'talos-memory-save', chiave: 'memory:created:Una cosa nuova' },
    { nome: 'attività', modulo: () => import('@/screens/TaskNewScreen.vue'), titolo: 'talos-task-title', corpo: 'talos-task-description', salva: 'talos-task-save', chiave: 'task:created:Una cosa nuova' },
]

describe('le creazioni a mano lasciano traccia senza interrompere', () => {
    /*
     * Ogni caso importa la sua schermata nel test: l'importazione a freddo di NoteNewScreen, il primo caso, sotto il carico
     * della suite intera superava da sola i 5 s («nota», 09/12, candidata 0.1.53). Si caricano qui, una volta, prima dei casi,
     * come in `TalosMobileMessageList.test.ts`: ogni caso misura la schermata, non l'import. Un import rotto fa cadere questo
     * `beforeAll`: non si nasconde niente.
     */
    beforeAll(async () => {
        await Promise.all(casi.map((caso) => caso.modulo()))
    }, 30_000)

    it.each(casi)('$nome', async ({ modulo, titolo, corpo, salva, chiave }) => {
        const r = router()
        await r.push('/')
        await r.isReady()
        const { default: Screen } = await modulo()
        const wrapper = mount(Screen, { global: { plugins: [r] } })

        await wrapper.find(`[data-testid="${titolo}"]`).setValue('Una cosa nuova')
        // Nota e memoria vogliono anche il contenuto: senza, il tasto resta
        // spento ed è giusto così — una memoria senza corpo non è una memoria.
        await wrapper.find(`[data-testid="${corpo}"]`).setValue('Il corpo della cosa.')
        // Il `submit` sul modulo e non il click sul tasto: in jsdom premere un
        // bottone di invio non fa partire il form, e il test resterebbe verde
        // per il motivo sbagliato.
        expect(wrapper.find(`[data-testid="${salva}"]`).attributes('disabled')).toBeUndefined()
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        const riga = talosNotifications.entries.find((e) => e.key === chiave)
        expect(riga).toBeDefined()
        expect(riga?.weight).toBe('log')
        // Il corpo dice COSA è stato creato: un registro di righe identiche non
        // si rilegge, e questo registro esiste per essere riletto.
        expect(riga?.body).toBe('Una cosa nuova')
        // E nessuna delle due superfici che interrompono si è mossa.
        expect(toast).not.toHaveBeenCalled()
        expect(android).not.toHaveBeenCalled()
    })
})

/**
 * ⛔ E il CAMPANELLO resta a zero.
 *
 * Owner 2026-09-11 dal Pad: tre note create dalla stazione Note e il badge
 * diceva «3». Il test qui sopra era verde lo stesso, perché guardava toast e
 * notifica di sistema — le due superfici che interrompono — e non il numero,
 * che nasce da un terzo posto: `talosUnreadCount`, cioè le righe non lette.
 *
 * Una nota scritta dalla persona nasce quindi già letta (`origin: 'person'`).
 *
 * Memoria e attività avevano lo stesso difetto e la stessa cura da una riga
 * (`origin: 'person'` accanto a `weight: 'log'`): curate il 12/09/2026, e il
 * test le copre tutte e tre con la stessa tabella del blocco sopra — se una
 * quarta superficie nasce senza `origin`, va aggiunta qui.
 */
describe('una cosa scritta a mano non alza il numero sul campanello', () => {
    it.each(casi)('$nome: registro sì, campanello zero', async ({ modulo, titolo, corpo, salva, chiave }) => {
        const r = router()
        await r.push('/')
        await r.isReady()
        const { default: Screen } = await modulo()
        const wrapper = mount(Screen, { global: { plugins: [r] } })

        await wrapper.find(`[data-testid="${titolo}"]`).setValue('Una cosa nuova')
        await wrapper.find(`[data-testid="${corpo}"]`).setValue('Pane e latte.')
        const bottone = wrapper.find(`[data-testid="${salva}"]`)
        if (bottone.exists() && bottone.element.tagName === 'BUTTON' && (bottone.element as HTMLButtonElement).type !== 'submit') await bottone.trigger('click')
        else await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(talosNotifications.entries.some((e) => e.key === chiave)).toBe(true)
        expect(talosNotifications.unread).toBe(0)
    })
})
