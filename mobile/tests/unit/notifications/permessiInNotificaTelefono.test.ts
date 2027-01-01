// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { talosTestT } from '../../helpers/talosTestI18n'

const plugin = vi.hoisted(() => ({
    post: vi.fn(async (_: Record<string, string>) => {}),
    cancel: vi.fn(async (_: { key: string }) => {}),
}))
vi.mock('@capacitor/core', () => ({
    Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: () => plugin,
}))
const lingua = vi.hoisted(() => ({ attuale: 'it' as 'it' | 'en' }))
vi.mock('@/i18n', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/i18n')>(),
    talosT: (chiave: string, parametri?: Record<string, string | number>) => talosTestT(lingua.attuale)(chiave, parametri),
}))

const nota = { request_id: 'r1', session_id: 'c1', title: 'Scrivere una nota', session_title: 'Viaggio a Matera' }
let visibile: 'visible' | 'hidden'
let suVisibilita: Set<() => void>
const vai = (dove: 'visible' | 'hidden') => {
    visibile = dove
    for (const chiama of [...suVisibilita]) chiama()
}
const giro = () => new Promise((fatto) => setTimeout(fatto, 5))

async function avvia(storia: string[], righe = [nota]) {
    const pendingToolAuthorizations = ref(righe)
    const { avviaTalosPermessiInNotifica } = await import('@/services/permessiInNotificaTelefono')
    avviaTalosPermessiInNotifica({ pendingToolAuthorizations, chat: { history: storia.map((id) => ({ id })) } })
    await giro()
    return pendingToolAuthorizations
}

/** Riga 343, giro sul tablet con la copia 374 (31/12/2026): TALOS aspettava un sì con l'app in fondo e non avvisava nessuno. */
describe('i permessi in attesa, in tendina', () => {
    beforeEach(() => {
        vi.resetModules()
        vi.clearAllMocks()
        lingua.attuale = 'it'
        visibile = 'hidden'
        suVisibilita = new Set()
        vi.stubGlobal('document', {
            get visibilityState() { return visibile },
            addEventListener: (_: string, chiama: () => void) => suVisibilita.add(chiama),
            removeEventListener: (_: string, chiama: () => void) => suVisibilita.delete(chiama),
        })
    })

    it('PERMESSO-01 nata ad app in fondo: un avviso con la sua chat, sul canale che a schermo bloccato non dice niente', async () => {
        await avvia(['c1'])
        expect(plugin.post.mock.calls).toEqual([[{
            channel: 'attention', key: 'permesso:r1', title: 'TALOS chiede il tuo sì', route: '/?chat=c1',
            body: 'Scrivere una nota. Apri TALOS per decidere.\nChat: Viaggio a Matera',
        }]])
    })

    it('PERMESSO-02 già aperta quando l’app va in fondo: l’avviso parte allora, non prima', async () => {
        visibile = 'visible'
        await avvia(['c1'])
        expect(plugin.post).not.toHaveBeenCalled()
        vai('hidden')
        await giro()
        expect(plugin.post).toHaveBeenCalledTimes(1)
    })

    it('PERMESSO-03 uno solo per richiesta, e uno per ciascuna', async () => {
        const righe = await avvia(['c1', 'c2'])
        righe.value = [{ ...nota }]
        vai('hidden')
        await giro()
        expect(plugin.post).toHaveBeenCalledTimes(1)
        righe.value = [nota, { ...nota, request_id: 'r2', session_id: 'c2' }]
        await giro()
        expect(plugin.post.mock.calls.map(([v]) => [v.key, v.route])).toEqual([['permesso:r1', '/?chat=c1'], ['permesso:r2', '/?chat=c2']])
        expect(plugin.cancel).not.toHaveBeenCalled()
    })

    it('PERMESSO-04 sparisce quando la richiesta non aspetta più, e solo la sua', async () => {
        const righe = await avvia(['c1'], [nota, { ...nota, request_id: 'r2' }])
        righe.value = [{ ...nota, request_id: 'r2' }]
        await giro()
        expect(plugin.cancel.mock.calls).toEqual([[{ key: 'permesso:r1' }]])
    })

    it('PERMESSO-05 sparisce quando la persona torna in TALOS: si decide nella scheda', async () => {
        await avvia(['c1'])
        vai('visible')
        await giro()
        expect(plugin.cancel).toHaveBeenCalledWith({ key: 'permesso:r1' })
    })

    it('PERMESSO-06 decisa mentre l’avviso stava partendo: non resta in tendina', async () => {
        let parte = () => {}
        plugin.post.mockImplementationOnce(() => new Promise<void>((fatto) => { parte = fatto }))
        const righe = await avvia(['c1'])
        righe.value = []
        await giro()
        parte()
        await giro()
        expect(plugin.cancel).toHaveBeenCalledWith({ key: 'permesso:r1' })
    })

    it('PERMESSO-07 una chat temporanea non dice né il nome né cosa vuole fare', async () => {
        await avvia([])
        const vista = plugin.post.mock.calls[0]![0]
        expect(vista).toMatchObject({ title: 'TALOS chiede il tuo sì', body: 'Apri TALOS per decidere.', route: '/' })
        expect(JSON.stringify(vista)).not.toMatch(/Matera|nota|c1/)
    })

    it('PERMESSO-08 una domanda non prende il punto, e l’inglese ha le sue parole', async () => {
        lingua.attuale = 'en'
        await avvia(['c1'], [{ ...nota, title: 'Delete “a.pdf” from the other chat?' }])
        expect(plugin.post.mock.calls[0]![0]).toMatchObject({
            title: 'TALOS is asking for your OK', body: 'Delete “a.pdf” from the other chat? Open TALOS to decide.\nChat: Viaggio a Matera',
        })
    })

    it('PERMESSO-09 App.vue lo carica solo alla prima richiesta, mai all’avvio', () => {
        const app = readFileSync(join(process.cwd(), 'src/App.vue'), 'utf8')
        expect(app).toMatch(/watch\(\(\) => pendingToolAuthorizations\.value\.length > 0, .*import\('@\/services\/permessiInNotificaTelefono'\)/)
        expect(app).not.toMatch(/from '@\/services\/permessiInNotifica/)
    })
})
