import { watch, type Ref } from 'vue'
import { applicaBrowserTerminaleClassico } from './browserTerminaleClassico'
import stile from './classicoIncorporato.css?inline'

/**
 * Il classico è un documento incorporato. Il CSS scoped di Vue si ferma
 * all'host. Qui restano gli elementi e gli ascoltatori del client originale.
 */
export function applicaStileClassico(radice: ShadowRoot, dispositivo: string, anteprima?: string): void {
    if (!radice.host.classList.contains('talos-embedded')) return
    const doc = radice.ownerDocument
    if (!radice.querySelector('style[data-codice-classico]')) {
        const foglio = doc.createElement('style')
        foglio.dataset.codiceClassico = ''
        foglio.textContent = stile
        radice.appendChild(foglio)
    }
    if (anteprima !== undefined) applicaBrowserTerminaleClassico(radice, anteprima)

    // Il sottotitolo è aggiornato da app.js. Non sovrascriverlo durante
    // il ripristino di una sessione o se la testata non è disponibile.
    const titolo = radice.querySelector('#sessionTitleButton #sessionSubtitle')
    if (!titolo) return
    const origine = radice.querySelector<HTMLElement>('[data-codice-origine]') ?? doc.createElement('small')
    origine.dataset.codiceOrigine = ''
    origine.textContent = dispositivo
    titolo.after(origine)
}

/**
 * Le due etichette native seguono la lingua a schermo aperto. Prima del primo
 * allestimento non c'è niente da aggiornare: lo fa già chi monta il classico.
 */
export function seguiLinguaClassico(host: Ref<HTMLElement | null>, etichette: () => [dispositivo: string, anteprima: string]): void {
    watch(etichette, ([dispositivo, anteprima]) => {
        const radice = host.value?.shadowRoot
        if (radice?.querySelector('style[data-codice-classico]')) applicaStileClassico(radice, dispositivo, anteprima)
    }, { flush: 'post' })
}
