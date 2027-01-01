import { computed, inject, provide, ref, watch, type ComputedRef } from 'vue'

/**
 * Row 39: a model that refused gives the same refusal again and may cost, so the way out is another model. The PC puts one button on the
 * card of the refusal (`carta-rifiuto.js`); here the screen that owns the model sheet offers the action and the card of the error asks for it.
 * A screen that offers nothing keeps the card as it was.
 */
const APRI_I_MODELLI = 'talos:apri-i-modelli'

interface OffertaDiModello {
    apri: () => void
    /** The model in use now, `null` when the screen does not know it. */
    modelloOra: () => string | null
}

export function offriAltroModello(apri: () => void, modelloOra: () => string | null = () => null): void {
    provide<OffertaDiModello>(APRI_I_MODELLI, { apri, modelloOra })
}

/**
 * The action of the button, or `null` when the button is not to be drawn. As on the PC (`chiudiCartaRifiuto` at every `RunStarted`,
 * `vistaCartaRifiuto`) it is valid only on the last refusal: no turn has started after it (`superato`, written by `eventiR4`) and the
 * model in use is still the one that refused (`modello_del_giro`; for a turn that did not say it, the first model seen here).
 */
export function apriAltroModello(errore: () => { codice?: string | null; frase?: string | null; metadata?: Record<string, unknown> | null }): ComputedRef<(() => void) | null> {
    const offerta = inject<OffertaDiModello | null>(APRI_I_MODELLI, null)
    const primoVisto = ref<string | null>(null)
    if (offerta) watch(offerta.modelloOra, (m) => { primoVisto.value ??= m }, { immediate: true, flush: 'sync' })
    return computed(() => {
        const { codice, frase, metadata } = errore()
        if (!offerta || !eRifiutoDelModello(codice, frase) || metadata?.superato === true) return null
        const haRifiutato = typeof metadata?.modello_del_giro === 'string' ? metadata.modello_del_giro : primoVisto.value
        const ora = offerta.modelloOra()
        return ora && haRifiutato && ora !== haRifiutato ? null : offerta.apri
    })
}

/**
 * The same rule as the `rifiuto` family of the PC (`errori.js`): the code alone is the answer cut halfway; an empty answer arrives as
 * `PROVIDER_EMPTY_RESPONSE`, and only its sentence, in either language, tells a refusal from a silent model.
 */
export function eRifiutoDelModello(codice: string | null | undefined, frase: string | null | undefined): boolean {
    return codice === 'rifiuto-del-modello'
        || /refused to answer this conversation|rifiutato di rispondere a questa conversazione|treats this as cybersecurity work|lo considera lavoro di sicurezza informatica/u.test(frase ?? '')
}
