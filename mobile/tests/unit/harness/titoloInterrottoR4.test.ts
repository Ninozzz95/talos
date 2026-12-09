// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { vi } from 'vitest'
import { createTalosI18n } from '@/i18n'
import { conversazioneDaEventi } from '@/lib/harness/r4/eventiR4'
import { TALOS_METADATA_SEQUENZA } from '@/lib/chat/sequenzaDelTurno'
import TalosMobileAttivitaDelTurno from '@/components/chat/TalosMobileAttivitaDelTurno.vue'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'

/*
 * ⛔ Pad 09/12/2026 (foto-0153-linea-r4b/05): in the r4 Code page the interrupted shell step said «Interrupted: sleep 20 &amp;&amp;
 * echo done». vue-i18n's `escapeParameter` escapes the command into the title, and Vue escapes it again when it draws it as text.
 * The real path: r4 events → the turn's saved sequence → the pill and the sheet the Code page mounts. The command stays text.
 */
type Composer = { locale: { value: string } }
let lingua = 'en'
beforeAll(async () => {
    const global = (await createTalosI18n()).global as unknown as Composer
    lingua = global.locale.value
    global.locale.value = 'en'
})
afterAll(async () => {
    ((await createTalosI18n()).global as unknown as Composer).locale.value = lingua
})
const montate: VueWrapper[] = []
afterEach(() => {
    while (montate.length) montate.pop()!.unmount()
    __resetTalosOverlayBackForTests()
    document.body.innerHTML = ''
})
async function pronto() {
    for (let giro = 0; giro < 3; giro += 1) {
        await vi.dynamicImportSettled()
        await flushPromises()
    }
}

function giroInterrotto(comando: string) {
    const c = conversazioneDaEventi([
        { type: 'RunStarted', runId: 'a', input: { consegna: '!sleep 20' } },
        { type: 'TextMessageContent', messageId: 'm', delta: "I'll wait 20 seconds as you asked." },
        { type: 'ToolCallStart', toolCallId: 'x', toolCallName: 'shell' },
        { type: 'ToolCallArgs', toolCallId: 'x', delta: JSON.stringify({ comando }) },
        // the app closed while it ran: no result, no end; then the next message
        { type: 'RunStarted', runId: 'b', input: { consegna: 'due', seguito: true } },
        { type: 'RunFinished', runId: 'b' },
    ])
    const risposta = c.messaggi.find((m) => m.role === 'assistant' && JSON.stringify(m.metadata?.[TALOS_METADATA_SEQUENZA] ?? []).includes('interrotta'))!
    const w = mount(defineComponent({
        setup: () => () => h('div', [h(TalosMobileAttivitaDelTurno, { riepilogo: true, salvata: risposta.metadata[TALOS_METADATA_SEQUENZA], testo: risposta.content })]),
    }), { attachTo: document.body })
    montate.push(w)
    return w
}

describe('the interrupted step title on r4 Code', () => {
    it('AMP-01 ⛔ «sleep 20 && echo done» stays «&&» on the pill, its label, and the sheet', async () => {
        const w = giroInterrotto('sleep 20 && echo done')
        await pronto()
        const pillola = w.get('[data-testid="talos-riepilogo-pillola"]')
        expect(pillola.text()).toContain('Interrupted: sleep 20 && echo done')
        expect(pillola.attributes('aria-label')).toContain('Interrupted: sleep 20 && echo done')
        expect(pillola.text()).not.toContain('&amp;')
        ;(pillola.element as HTMLElement).click()
        await pronto()
        const passi = [...document.querySelectorAll('[data-testid="talos-riepilogo-passo"]')].map((el) => el.textContent ?? '')
        expect(passi.join('\n')).toContain('Interrupted: sleep 20 && echo done')
        expect(passi.join('\n')).not.toContain('&amp;')
    })

    it('AMP-02 the command stays TEXT: markup in it is never parsed into elements', async () => {
        const w = giroInterrotto('echo "<img src=x onerror=alert(1)>" <b>x</b>')
        await pronto()
        const pillola = w.get('[data-testid="talos-riepilogo-pillola"]')
        expect(pillola.text()).toContain('Interrupted: echo "<img src=x onerror=alert(1)>" <b>x</b>')
        expect(pillola.find('img').exists()).toBe(false)
        expect(pillola.findAll('b').length).toBe(1)
        ;(pillola.element as HTMLElement).click()
        await pronto()
        expect(document.querySelector('[data-testid="talos-riepilogo-passi"] img')).toBeNull()
    })
})
