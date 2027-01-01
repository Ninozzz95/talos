// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { applicaStileClassico } from '@/components/codice/stileClassico'

// Vitest disattiva la trasformazione CSS nel progetto. Usa il foglio reale
// solo in questa prova, senza cambiare la configurazione delle altre suite.
vi.mock('@/components/codice/classicoIncorporato.css?inline', async () => {
    const { readFileSync } = await import('node:fs')
    return { default: readFileSync('src/components/codice/classicoIncorporato.css', 'utf8') }
})

function creaRadice(incorporata = true) {
    const host = document.createElement('div')
    if (incorporata) host.className = 'talos-embedded'
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<link rel="stylesheet" href="styles.css">
        <button id="sessionTitleButton" aria-label="Session"><span><strong id="sessionTitle">Catalogo</strong><small id="sessionSubtitle"></small></span></button>
        <nav class="mobile-nav"><button data-mobile-view="chat" aria-current="page">Chat</button><button data-mobile-view="diff">Review</button><button data-mobile-view="terminal">Terminal</button><button data-mobile-view="browser">Browser</button><button data-open-panel="inspector">More</button></nav>
        <form class="terminal-composer"><input value="pwd"></form>`
    return root
}

describe('Codice classico incorporato', () => {
    it('mantiene una sola barra e lo stato dei controlli, anche rimontando lo stile', () => {
        const root = creaRadice()
        const tabs = [...root.querySelectorAll('nav button')]
        const input = root.querySelector('input')!
        input.value = 'ls src'
        applicaStileClassico(root, 'Questo dispositivo')
        applicaStileClassico(root, 'This device')
        expect(root.querySelectorAll('style')).toHaveLength(1)
        expect(root.querySelector('style')?.textContent).toContain(':host(.talos-embedded)')
        expect(root.querySelectorAll('[data-codice-origine]')).toHaveLength(1)
        expect(root.querySelector('[data-codice-origine]')?.textContent).toBe('This device')
        expect(root.querySelector('#sessionTitle')?.textContent).toBe('Catalogo')
        expect(root.querySelector('input')).toBe(input)
        expect(input.value).toBe('ls src')
        expect(root.querySelectorAll('nav')).toHaveLength(1)
        expect(root.querySelectorAll('nav button')).toHaveLength(5)
        tabs.forEach((tab, n) => expect(root.querySelectorAll('nav button')[n]).toBe(tab))
        expect(root.querySelector('nav [aria-current]')).toBe(tabs[0])
    })
    it('non lascia una chiusura pendente quando si torna subito nella scheda appena lasciata', () => {
        const root = creaRadice()
        applicaStileClassico(root, 'This device')
        const css = root.querySelector('style')?.textContent ?? ''
        expect(css).toMatch(/--talos-motion-duration-tab-change:\s*0ms/)
        expect(css).toContain('prefers-reduced-motion: reduce')
    })
    it('non modifica la versione autonoma e tollera una testata assente', () => {
        const root = creaRadice(false)
        const prima = root.innerHTML
        applicaStileClassico(root, 'This device')
        expect(root.innerHTML).toBe(prima)
        const vuota = creaRadice()
        vuota.replaceChildren()
        applicaStileClassico(vuota, 'This device')
        expect(vuota.querySelector('nav')).toBeNull()
        expect(vuota.querySelector('style')).not.toBeNull()
    })
    it('rende i nomi come testo, senza sostituire i sottotitoli aggiornati dal motore', () => {
        const root = creaRadice()
        const hint = root.querySelector('#sessionSubtitle')!
        hint.textContent = 'New'
        applicaStileClassico(root, '<em>mobile</em>')
        expect(root.querySelector('em')).toBeNull()
        expect(root.querySelector('[data-codice-origine]')?.textContent).toBe('<em>mobile</em>')
        expect(root.querySelector('#sessionSubtitle')).toBe(hint)
        expect(hint.textContent).toBe('New')
    })
    it('ogni grandezza del testo segue la scala scelta nell’app, anche i nomi delle schede in basso', async () => {
        const { readFileSync } = await import('node:fs')
        const grandezze = [...readFileSync('src/components/codice/classicoIncorporato.css', 'utf8').matchAll(/font-size: ([^;]+);/gu)].map((trovata) => trovata[1])
        expect(grandezze.length).toBeGreaterThan(5)
        for (const grandezza of grandezze) expect(grandezza).toContain('* var(--talos-ui-scale, 1))')
    })
    it('distingue la bozza dalla sessione già creata in entrambe le lingue', () => {
        expect(TALOS_IT_MESSAGES.harness.draftHint).toContain('primo invio')
        expect(TALOS_EN_MESSAGES.harness.draftHint).toContain('first message')
        for (const { harness, computer } of [TALOS_IT_MESSAGES, TALOS_EN_MESSAGES]) {
            expect(harness.clearFilters).toBeTruthy()
            expect(computer.openDraft).not.toBe(computer.openSession)
            expect(new Set([computer.folderAllowed, computer.recentFolder, computer.foldersBlocked]).size).toBe(3)
        }
    })
})
