// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { talosContrastRatio } from '@/lib/talosContrast'
import { TALOS_THEME_PRESETS, talosThemeModeVariantStyle } from '@/lib/talosThemes'
import type { CartellaDelPc } from '@/lib/remoto/computerRemoti'
import TalosNuovaSessioneSulPc from '@/components/remoto/TalosNuovaSessioneSulPc.vue'

/** Review of PR 58 on the phone line: what the review found, held here. */
const prove = vi.hoisted(() => ({ push: vi.fn(), cartelle: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: prove.push }) }))
vi.mock('@/lib/remoto/computerRemoti', () => ({
    ATTESA_CONTROLLO_MS: 10000,
    useComputerRemoti: () => ({ cartelle: prove.cartelle }),
}))
enableAutoUnmount(afterEach)

const CARTELLA = 'src/components/codice'
const fogli = [
    ...readdirSync(CARTELLA).filter((nome) => /\.(?:vue|css)$/u.test(nome)).map((nome) => `${CARTELLA}/${nome}`),
    'src/screens/CodiceR4Screen.vue', 'src/screens/HarnessScreen.vue',
]
const coppie = fogli.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/gu)].flatMap(([, selettore, corpo]) => {
    const sfondo = /background(?:-color)?:\s*var\((--talos-accent-soft)/u.exec(corpo!)?.[1]
    const colore = /(?:^|[;\s])color:\s*var\((--talos-[a-z-]+)/u.exec(corpo!)?.[1]
    return sfondo && colore ? [{ dove: `${file.split('/').pop()} ${selettore!.trim().split('\n').pop()}`, sfondo, colore }] : []
}))

describe('PR 58 · contrast on the soft accent', () => {
    it('finds the rules that write on the soft accent', () => {
        expect(coppie.length).toBeGreaterThanOrEqual(3)
    })
    it.each(coppie)('$dove is readable in every theme, light and dark', ({ sfondo, colore }) => {
        const sotto = TALOS_THEME_PRESETS.flatMap(({ id }) => (['light', 'dark'] as const).flatMap((modo) => {
            const stile = talosThemeModeVariantStyle(id, modo)
            const rapporto = talosContrastRatio(stile[colore]!, stile[sfondo]!, stile)
            return rapporto !== null && rapporto >= 4.5 ? [] : [`${id} ${modo} ${rapporto?.toFixed(2)}`]
        }))
        expect(sotto).toEqual([])
    })
})

describe('PR 58 · folder of a new session on the PC', () => {
    const cartella = (id: string, dettaglio: string): CartellaDelPc => ({ id, nome: 'vetrina', dettaglio, consentita: true, bloccata: false, usataAlle: null })
    it('two folders with the same name: none is chosen in the place of the person', async () => {
        prove.cartelle.mockResolvedValueOnce({ ok: true, cartelle: [cartella('a', 'web'), cartella('b', 'archivio')] })
        mount(TalosNuovaSessioneSulPc, { attachTo: document.body, props: { pcId: 'studio', nome: 'Studio', progettoRecente: 'vetrina' } })
        await flushPromises()
        const dialogo = new DOMWrapper(document.body)
        expect(dialogo.findAll('[role="radio"][aria-checked="true"]')).toHaveLength(0)
        expect(dialogo.get('[data-testid="talos-computer-open-session"]').attributes('disabled')).toBeDefined()
        await dialogo.findAll('[data-testid="talos-computer-folder"]')[1]!.trigger('click')
        await dialogo.get('[data-testid="talos-computer-open-session"]').trigger('click')
        expect(prove.push).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'studio' }, query: { cartella: 'b' } })
    })
})
