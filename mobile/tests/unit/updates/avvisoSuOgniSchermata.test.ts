// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import TalosMobileUpdateSheet from '@/components/updates/TalosMobileUpdateSheet.vue'
import { talosApplicaStatoAggiornamenti, talosAzzeraAggiornamentiPerTest } from '@/services/appUpdates'

/*
 * Riga 280 (owner 02/12/2026 09:58, variante B): il cassetto della versione nuova sale dal basso su QUALUNQUE schermata, Codice
 * compreso. Le regole d'attesa le prova `avvioAggiornamenti.test.ts`; qui si prova il «dove»: il cassetto vive alla radice
 * dell'app, nessuna rotta lo spegne, e si disegna SOPRA il foglio delle stazioni dove stanno Impostazioni, Codice ed elenchi.
 */
const radice = resolve(__dirname, '..', '..', '..', 'src')
const leggi = (file: string) => readFileSync(resolve(radice, file), 'utf8')

/** Il livello `z-[N]` del primo contenitore `fixed` del file (lo strato che copre lo schermo). */
function livello(sorgente: string): number {
    const trovato = /class="[^"]*\bfixed\b[^"]*\bz-\[(\d+)\]/.exec(sorgente)
    expect(trovato, 'contenitore fixed con z-[N]').not.toBeNull()
    return Number(trovato![1])
}

afterEach(() => {
    talosAzzeraAggiornamentiPerTest()
    document.body.innerHTML = ''
})

describe('avviso di versione nuova su qualunque schermata (riga 280, variante B)', () => {
    it('UPD-ROUTE-01 App.vue lo monta una volta alla radice, acceso solo da «aperto», fuori dal foglio delle stazioni', () => {
        const app = leggi('App.vue')
        const montaggi = [...app.matchAll(/<TalosMobileUpdateSheet\b([^>]*)>/g)]
        expect(montaggi).toHaveLength(1)
        const [tag, attributi] = montaggi[0]!
        // nessuna condizione sulla rotta, sulla stazione o sul Codice: solo «il cassetto è aperto»
        expect(attributi).toMatch(/v-if="talosSegnaleAggiornamento\.aperto"/)
        expect(attributi).not.toMatch(/activeRoute|isStation|codice|chat'/i)
        // fuori dal foglio delle stazioni (che c'è solo fuori dalla chat) e fuori dal suo <Transition>
        const posizione = app.indexOf(tag)
        const foglioApre = app.indexOf('<TalosMobileToolSheet')
        const foglioChiude = app.indexOf('</TalosMobileToolSheet>')
        expect(foglioApre).toBeGreaterThan(-1)
        expect(posizione < foglioApre || posizione > foglioChiude).toBe(true)
        // il cablaggio non riceve più «fuori dalla chat» (0.1.51: il cassetto saliva solo sulla chat)
        const cablaggio = /talosAvviaCablaggioAggiornamenti\(\{([\s\S]*?)\}\)/.exec(app)
        expect(cablaggio).not.toBeNull()
        expect(cablaggio![1]).not.toMatch(/fuoriDallaChat|isStation|activeRoute/)
    })

    it('UPD-ROUTE-02 Codice e Impostazioni vivono nel foglio delle stazioni; il cassetto va nel body, uno strato sopra', async () => {
        const app = leggi('App.vue')
        const foglio = app.slice(app.indexOf('<TalosMobileToolSheet'), app.indexOf('</TalosMobileToolSheet>'))
        expect(foglio).toContain("activeRoute === 'codice-r4'")
        const stazioni = livello(leggi('components/shell/TalosMobileToolSheet.vue'))

        talosApplicaStatoAggiornamenti({ fase: 'IN_SCARICAMENTO', installata: '0.1.53', versione: '0.1.54' })
        const contenitore = document.createElement('div')
        document.body.appendChild(contenitore)
        const w = mount(TalosMobileUpdateSheet, { props: { chatAlLavoro: false }, attachTo: contenitore })
        await nextTick()
        const cassetto = document.body.querySelector('[data-testid="talos-update-sheet"]')
        expect(cassetto).not.toBeNull()
        // teletrasportato nel body: nessun contenitore della schermata (blur, overflow, trasformazioni) lo intrappola
        expect(contenitore.contains(cassetto)).toBe(false)
        const strato = cassetto!.closest('[class*="fixed"]')
        expect(strato).not.toBeNull()
        const z = Number(/\bz-\[(\d+)\]/.exec(strato!.className)?.[1])
        expect(z).toBeGreaterThan(stazioni)
        w.unmount()
    })
})
