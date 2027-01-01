import browserTerminaleClassico from './browserTerminaleClassico.css?inline'

/** I nodi e gli eventi del client classico restano di app.js, anche al cambio di sessione. */
export function applicaBrowserTerminaleClassico(radice: ShadowRoot, anteprima: string): void {
    if (!radice.host.classList.contains('talos-embedded')) return
    const doc = radice.ownerDocument
    if (!radice.querySelector('style[data-browser-terminale]')) {
        const foglio = doc.createElement('style')
        foglio.dataset.browserTerminale = ''
        foglio.textContent = browserTerminaleClassico
        radice.appendChild(foglio)
    }

    radice.querySelector('[data-terminal-hint]')?.setAttribute('role', 'status')
    const barra = radice.querySelector('[data-view="browser"] .browser-bar')
    if (!barra) return
    const titolo = barra.querySelector('[data-anteprima-lettura]') ?? doc.createElement('strong')
    titolo.setAttribute('data-anteprima-lettura', '')
    titolo.setAttribute('data-no-i18n', '')
    titolo.textContent = anteprima
    barra.prepend(titolo)
}
