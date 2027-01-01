// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import TalosMobileDeleteChatDialog from '@/components/shell/TalosMobileDeleteChatDialog.vue'
import TalosMobileHeader from '@/components/shell/TalosMobileHeader.vue'
import TalosMobileToastRegion from '@/components/shell/TalosMobileToastRegion.vue'
import { useTalosMobileToasts } from '@/stores/toasts'

/*
 * NOMI-TESTO (Pad, 29/12/2026): the chat «In Impostazioni > Display» was announced as «Open chat In Impostazioni &gt; Display».
 * Names a person writes go into sentences through `tTesto`; `t` keeps escaping (owner 15/10, «Spento solo dove serve»), and the
 * gates below keep every translated sentence away from raw HTML, so showing a name as it is can never become markup.
 */
const SRC = resolve(__dirname, '..', '..', '..', 'src')
const TITOLO = `Tom & Jerry <img src=x> "3 > 2" l'IVA`

function file(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n)
        return statSync(p).isDirectory() ? file(p) : /\.(vue|ts)$/u.test(n) ? [p] : []
    })
}
const sorgenti = file(SRC).map((p) => ({ nome: relative(SRC, p).replace(/\\/gu, '/'), testo: readFileSync(p, 'utf8') }))

/** A translated sentence that carries a value: `t(key, value)`, `$t(…)`, `tTesto(…)`, `talosT(…)`. */
const FRASE_CON_VALORE = /(?<![\w.])(?:\$?t|tTesto|talosT)\(\s*[^()]*?(?:\([^()]*\)[^()]*?)*,/u
/** The places where a string is read as HTML: `v-html`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `srcdoc`. */
const HTML_GREZZO = [
    /\sv-html="([^"]*)"/gu,
    /:srcdoc="([^"]*)"/gu,
    /\.(?:inner|outer)HTML\s*\+?=(?!=)([^\n;]*)/gu,
    /insertAdjacentHTML\(([^\n;]*)/gu,
]
const frasiInHtml = (testo: string): string[] => HTML_GREZZO
    .flatMap((re) => [...testo.matchAll(re)].map((m) => m[1] ?? ''))
    .filter((espressione) => FRASE_CON_VALORE.test(espressione))

afterEach(() => { document.body.innerHTML = '' })

describe('un nome scritto dalla persona si legge com’è', () => {
    it('NOMI-TESTO-01 finestra di eliminazione: il titolo resta intero e resta testo', () => {
        const w = mount(TalosMobileDeleteChatDialog, {
            props: { title: TITOLO, plan: { documents: [], sources: [] }, busy: false },
            attachTo: document.body,
        })
        expect(document.body.textContent).toContain(TITOLO)
        expect(document.querySelector('img')).toBeNull()
        w.unmount()
    })

    it('NOMI-TESTO-02 intestazione della chat: il nome accessibile porta il titolo com’è', () => {
        const w = mount(TalosMobileHeader, { props: { title: TITOLO, creatingSession: false, canGoIncognito: false, canOpenMedia: true }, attachTo: document.body })
        expect(w.get('[data-testid="talos-mobile-header-title"]').attributes('aria-label')).toBe(`Media in ${TITOLO}`)
        expect(document.querySelector('img')).toBeNull()
        w.unmount()
    })

    it('NOMI-TESTO-03 un avviso mostra il testo, mai come HTML', async () => {
        const w = mount(TalosMobileToastRegion, { attachTo: document.body })
        useTalosMobileToasts().push({ message: `Saved “${TITOLO}” to your Library.` })
        await w.vm.$nextTick()
        expect(document.body.textContent).toContain(`Saved “${TITOLO}” to your Library.`)
        expect(document.querySelector('img')).toBeNull()
        w.unmount()
    })

    it('NOMI-TESTO-04 cancello: nella chat e nel guscio un nome passa solo da `tTesto`', () => {
        const nome = /(?<![\w.])\$?t\(\s*'[^']+',\s*\{\s*(?:title|name|step)\b/u
        // Still on `t`: the Library sheet (its own work) and the provider tabs, whose names come from the catalogue, not a person.
        const altrove = /TalosMobile(?:LibraryContextSheet|ProviderTabs)\.vue$/u
        const rovinati = sorgenti
            .filter(({ nome: n }) => /^(?:components\/(?:chat|shell)\/|screens\/Chats?Screen\.vue)/u.test(n) && !altrove.test(n))
            .flatMap(({ nome: n, testo }) => testo.split('\n').filter((riga) => nome.test(riga)).map((riga) => `${n}: ${riga.trim()}`))
        expect(rovinati).toEqual([])
    })

    it('NOMI-TESTO-05 cancello: nessuna frase tradotta con un valore finisce in HTML grezzo', () => {
        for (const cattivo of [
            `<p v-html="t('chat.openNamed', { title })" />`,
            `<p v-html="$t('chat.openNamed', { title: nome(s) })" />`,
            `<p v-html="tTesto('chat.openNamed', { title })" />`,
            `<iframe :srcdoc="t(chiave(), { title })" />`,
            `el.innerHTML = talosT('chat.openNamed', { title })`,
        ]) expect(frasiInHtml(cattivo), cattivo).toHaveLength(1)
        expect(frasiInHtml(`<p v-html="html" /> <b :aria-label="t('chat.openNamed', { title })" />`)).toEqual([])
        expect(sorgenti.filter(({ testo }) => frasiInHtml(testo).length > 0).map(({ nome }) => nome)).toEqual([])
    })
})
