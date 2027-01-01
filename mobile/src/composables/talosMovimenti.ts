/**
 * I movimenti che l'app ha già, pronti per chi monta e smonta con `v-if` (il Codice: owner 30/12/2026, «si deve allineare
 * questa al resto dell'applicazione»). Nessun numero nuovo: durate, curve e cancelli sono i token del motore
 * (`useTalosCalmMotion.ts`), ciascuno col gemello da cui viene.
 *
 * Con movimento ridotto, token a zero o senza `Element.animate` non parte niente e chi esce se ne va subito.
 */
import { nextTick, onScopeDispose, ref, watch, type WatchSource } from 'vue'
import {
    TALOS_CALM_SPECS, TALOS_ENTRATA_MASSIMA, talosCurva, talosDurataMs, talosMotionConsentito, type TalosCalmSpecName,
} from './useTalosCalmMotion'

export const CURVA_USCITA = '--talos-motion-ease-exit'
const CURVA_ENTRATA = '--talos-motion-ease'
const tokenDi = (nome: TalosCalmSpecName): string => `--talos-motion-calm-${nome}`

export function puoMuoversi(el: Element | null | undefined, nome: TalosCalmSpecName): el is HTMLElement {
    return el instanceof HTMLElement && typeof el.animate === 'function' && talosMotionConsentito(el, tokenDi(nome))
}

/** `fill: 'none'`: a riposo comanda sempre il CSS. */
export function muovi(el: HTMLElement, pose: Keyframe[], nome: TalosCalmSpecName, curva = CURVA_ENTRATA): Animation {
    // Come nei fogli di stile: la curva del motore e, dove non l'ha scritta, quella Calm dello stesso verso.
    const diSerie = talosCurva(el, curva === CURVA_USCITA ? '--talos-motion-calm-ease-exit' : '--talos-motion-calm-ease')
    return el.animate(pose, {
        duration: talosDurataMs(el, tokenDi(nome), TALOS_CALM_SPECS[nome].ms),
        easing: talosCurva(el, curva, diSerie),
        fill: 'none',
    })
}

/** Finita o annullata che sia: chi esce non resta mai appeso. */
export function allaFine(corsa: Animation, poi: () => void): void {
    corsa.finished.then(poi, poi)
}

/** Quanta strada ha fatto (0-1), curva compresa: chi riparte a metà riparte da qui. */
export function strada(corsa: Animation): number {
    return corsa.effect?.getComputedTiming().progress ?? 1
}

/** Chi sta uscendo si vede ancora ma non c'è più: niente tocchi, niente fuoco, niente lettore di schermo. */
export function spegni(el: HTMLElement): void {
    el.setAttribute('inert', '')
    el.setAttribute('aria-hidden', 'true')
    el.style.pointerEvents = 'none'
}

export function centroDi(el: Element): number {
    const r = el.getBoundingClientRect()
    return r.left + r.width / 2
}

/** Il cambio di scheda di `TalosMobileComposerDrawer.vue:127-145`: si muove solo il contenuto che arriva. */
export function entraPannello(el: Element | null | undefined): Animation | null {
    if (!puoMuoversi(el, 'panel')) return null
    return muovi(el, [
        { opacity: 0.25, transform: 'translateX(8px)' },
        { opacity: 1, transform: 'translateX(0)' },
    ], 'panel', '--talos-motion-ease-tab-change')
}

/** Lo stesso movimento a ogni cambio di `sorgente`; il primo disegno resta fermo. */
export function useTalosEntrataPannello(trova: () => Element | null | undefined, sorgente: WatchSource<unknown>): void {
    let corsa: Animation | null = null
    watch(sorgente, async () => {
        await nextTick()
        corsa?.cancel()
        corsa = entraPannello(trova())
        corsa?.finished.catch(() => undefined)
    }, { flush: 'post' })
    onScopeDispose(() => corsa?.cancel())
}

interface Piega { corsa: Animation; da: number; a: number }
/** Le pieghe in corso, per ripartire dall'altezza che si vede quando si riapre o si richiude a metà. */
const pieghe = new WeakMap<Element, Map<string, Piega>>()

/** L'altezza di `useTalosHeightDisclosure.ts`, per un contenuto che il `v-if` monta e smonta. */
function piega(el: Element, fatto: () => void, apre: boolean): void {
    const casa = el.parentElement
    if (!casa || !puoMuoversi(el, 'details')) return fatto()
    const corse = pieghe.get(casa) ?? new Map<string, Piega>()
    pieghe.set(casa, corse)
    const chiave = el.id || el.tagName
    const prima = corse.get(chiave)
    const da = prima ? prima.da + (prima.a - prima.da) * strada(prima.corsa) : apre ? 0 : 1
    const a = apre ? 1 : 0
    prima?.corsa.cancel()
    const piena = el.offsetHeight
    if (!(piena > 0)) return fatto()
    if (!apre) spegni(el)
    const stile = getComputedStyle(el)
    const px = (valore: string): number => Number.parseFloat(valore) || 0
    // Lo spazio fra le righe (`gap`) si piega insieme al contenuto: senza, alla fine ci sarebbe un salto di quel tanto.
    const aria = px(getComputedStyle(casa).rowGap)
    const posa = (quanto: number): Keyframe => ({
        height: `${piena * quanto}px`,
        paddingTop: `${px(stile.paddingTop) * quanto}px`,
        paddingBottom: `${px(stile.paddingBottom) * quanto}px`,
        marginTop: `${px(stile.marginTop) * quanto - aria * (1 - quanto)}px`,
        overflow: 'clip',
    })
    const corsa = muovi(el, [posa(da), posa(a)], 'details')
    corse.set(chiave, { corsa, da, a })
    allaFine(corsa, () => {
        if (corse.get(chiave)?.corsa === corsa) corse.delete(chiave)
        fatto()
    })
}
export const apriPiega = (el: Element, fatto: () => void): void => piega(el, fatto, true)
export const chiudiPiega = (el: Element, fatto: () => void): void => piega(el, fatto, false)

/** Le righe comparse aprendo una cartella: solo quelle nuove e solo le prime, come le liste dell'app (`talosSfasamento`). */
export function entraRighe(righe: Element[]): void {
    for (const riga of righe.slice(0, TALOS_ENTRATA_MASSIMA)) entraCarta(riga, () => undefined)
}

/**
 * Le carte sopra il compositore: si muovono solo dopo che ciò che si è aperto è stato disegnato. Quelle che fanno parte di una
 * sessione che si apre c'erano già: non «arrivano».
 */
export function useTalosCarteVive(aperta: WatchSource<unknown>[], pronta: () => boolean) {
    const vive = ref(false)
    let giro = 0
    watch(aperta, () => { giro += 1; vive.value = false }, { flush: 'sync' })
    watch([...aperta, pronta], async () => {
        const questo = (giro += 1)
        if (!pronta()) return
        await nextTick()
        if (questo === giro && pronta()) vive.value = true
    }, { flush: 'post', immediate: true })
    return {
        vive,
        entra: (el: Element, fatto: () => void) => (vive.value ? entraCarta(el, fatto) : fatto()),
        esce: (el: Element, fatto: () => void) => (vive.value ? esceCarta(el, fatto) : fatto()),
    }
}

/** Una carta che arriva: `talos-calm-row-enter` di `style.css`. */
export function entraCarta(el: Element, fatto: () => void): void {
    if (!puoMuoversi(el, 'row')) return fatto()
    allaFine(muovi(el, [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'translateY(0)' },
    ], 'row'), fatto)
}

/**
 * Una carta che se ne va: `.talos-calm-leave-active` di `style.css`. Esce dal flusso subito, così sotto si ricalcola una volta
 * sola; sta appesa al fondo, perché il compositore sotto di lei è fermo lì.
 */
export function esceCarta(el: Element, fatto: () => void): void {
    const casa = el instanceof HTMLElement ? el.offsetParent : null
    if (!(casa instanceof HTMLElement) || !puoMuoversi(el, 'menu-exit')) return fatto()
    const { offsetTop, offsetLeft, offsetWidth, offsetHeight } = el
    Object.assign(el.style, {
        position: 'absolute', margin: '0', width: `${offsetWidth}px`, left: `${offsetLeft}px`,
        bottom: `${casa.clientHeight - offsetTop - offsetHeight}px`,
    })
    spegni(el)
    allaFine(muovi(el, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.97)' }], 'menu-exit', CURVA_USCITA), fatto)
}
