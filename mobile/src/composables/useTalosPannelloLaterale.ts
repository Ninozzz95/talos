/**
 * Il pannello ▤ del Codice largo (Contesto, File, Agenti, Processi, Consumo): entra ed esce di lato, col tempo dei fogli
 * dell'app (`TalosMobileComposerSheet.vue`: lo stesso pannello, sul telefono).
 *
 * La larghezza della conversazione cambia UNA volta sola e poi si muovono solo trasformazioni: animare la larghezza farebbe
 * andare a capo tutta la storia a ogni fotogramma. La conversazione è centrata nella sua colonna: parte da dov'era il suo
 * centro, così il testo scivola invece di saltare.
 *
 * Si muove solo se è cambiato `aperto`: rotazione, cambio di sessione e primo disegno col pannello già aperto restano fermi.
 */
import { nextTick, onScopeDispose, watch, type Ref } from 'vue'
import { allaFine, centroDi, CURVA_USCITA, muovi, puoMuoversi, spegni } from './talosMovimenti'

export function useTalosPannelloLaterale(aperto: Ref<boolean>, riga: Ref<HTMLElement | null>) {
    /** Che cosa si vedeva un attimo prima del cambio, anche a metà di un movimento. */
    let partenza: { centro: number; visibile: number } | null = null
    let ferma: (() => void) | null = null
    const conversazione = () => riga.value?.querySelector<HTMLElement>('[data-talos-segue-il-centro]') ?? null

    watch(aperto, () => {
        partenza = null
        const host = riga.value
        const centro = conversazione()
        if (!host || !centro || !puoMuoversi(host, 'sheet')) return
        const lato = host.querySelector('[data-talos-pannello-laterale]')?.getBoundingClientRect()
        const questa = partenza = {
            centro: centroDi(centro),
            visibile: lato ? Math.max(0, host.getBoundingClientRect().right - lato.left) : 0,
        }
        // Due giri: il primo può cadere prima del disegno, che si mette in coda dopo questo ascolto.
        void nextTick().then(() => nextTick()).then(() => { if (partenza === questa) partenza = null })
    }, { flush: 'sync' })

    function corri(el: HTMLElement, da: number, a: number, centroPrima: number, fatto: () => void): void {
        const host = riga.value!
        const centro = conversazione()
        const nome = a === 0 ? 'sheet' as const : 'sheet-exit' as const
        const curva = a === 0 ? undefined : CURVA_USCITA
        // Solo per la durata: sempre acceso taglierebbe o coprirebbe i fogli aperti dentro la conversazione.
        host.style.overflow = 'clip'
        host.style.position = 'relative'
        el.style.zIndex = '1'
        if (!el.style.position) el.style.position = 'relative'
        const corse = [muovi(el, [{ transform: `translateX(${da}px)` }, { transform: `translateX(${a}px)` }], nome, curva)]
        const dx = centro ? centroPrima - centroDi(centro) : 0
        if (centro && Math.abs(dx) >= 0.5) {
            corse.push(muovi(centro, [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], nome, curva))
        }
        let finito = false
        const pulisci = () => {
            if (finito) return
            finito = true
            if (ferma === pulisci) ferma = null
            for (const corsa of corse) corsa.cancel()
            host.style.overflow = ''
            host.style.position = ''
            if (a === 0) { el.style.zIndex = ''; el.style.position = '' }
            fatto()
        }
        ferma = pulisci
        for (const corsa of corse.slice(1)) corsa.finished.catch(() => undefined)
        allaFine(corse[0], pulisci)
    }

    function entra(el: Element, fatto: () => void): void {
        const p = partenza
        partenza = null
        ferma?.()
        const larghezza = el instanceof HTMLElement ? el.offsetWidth : 0
        if (!p || !riga.value || !(larghezza > 0)) return fatto()
        corri(el as HTMLElement, larghezza - p.visibile, 0, p.centro, fatto)
    }

    function esce(el: Element, fatto: () => void): void {
        const p = partenza
        partenza = null
        ferma?.()
        const larghezza = el instanceof HTMLElement ? el.offsetWidth : 0
        if (!p || !riga.value || !(larghezza > 0)) return fatto()
        const lato = el as HTMLElement
        const scorsa = lato.scrollTop
        riga.value.style.position = 'relative'
        Object.assign(lato.style, { position: 'absolute', top: '0', bottom: '0', right: '0', width: `${larghezza}px` })
        lato.scrollTop = scorsa
        spegni(lato)
        corri(lato, larghezza - p.visibile, larghezza, p.centro, fatto)
    }

    onScopeDispose(() => ferma?.())
    return { entra, esce }
}
