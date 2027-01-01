import { computed, onScopeDispose, type WritableComputedRef } from 'vue'
import type { TalosTranslate } from '@/i18n/contracts'
import {
    createTalosMobileComposerDraftController, flushTalosEditedDraft, restoreTalosEditedDraft,
    type TalosMobileComposerDraftController,
} from '@/composables/useTalosMobileComposerDraft'
import { productionChatRepository } from '@/repositories/productionChatRepositorySingleton'

/**
 * Riga 319, punto 1b: il testo del Codice sul disco finché il PC non dà la ricevuta, con la stessa bozza della chat
 * (`createTalosMobileComposerDraftController`), una per conversazione. Il campo si svuota subito come prima, ma il testo mandato
 * resta sul disco: se l'app muore senza sapere com'è andato l'invio, riaprendo la persona lo ritrova nel campo. Non riparte mai da solo.
 */

/** I testi partiti e senza ricevuta. Fuori dal componente: uscire dalla schermata non annulla l'invio. */
const inAttesa = new Set<{ scope: string; testo: string }>()
/** Ciò che c'è nel campo di ogni conversazione, senza i testi in attesa: il disco ha tutti e due, il campo no. */
const nelCampo = new Map<string, string>()

/** Prefisso suo: non è mai l'id di una chat, quindi l'elenco delle chat non la prende per una sua bozza. */
function ambito(sessioneId: string | null, pcId: string | null): string {
    return ['codice', pcId ?? 'qui', sessioneId ?? 'new'].join(':').replace(/[^A-Za-z0-9._:-]/g, '-').slice(0, 128)
}

const unisci = (testi: readonly string[]): string => testi.filter((testo) => testo.trim() !== '').join('\n\n')

/** Il testo si calcola nel momento in cui si scrive: due scritture in fila lasciano sempre l'ultimo stato. Vuoto = riga tolta. */
function scrivi(scope: string): Promise<void> {
    const mandati = [...inAttesa].filter((invio) => invio.scope === scope).map((invio) => invio.testo)
    return productionChatRepository.saveComposerDraft(scope, unisci([...mandati, nelCampo.get(scope) ?? '']))
}

/** Le letture non ancora finite: chi riapre la stessa conversazione aspetta quella, non ne vede una a metà. */
const letture = new Map<string, Promise<string>>()

/** La bozza ritrovata davanti a ciò che si è scritto intanto: non si perde né l'una né l'altro. */
const conDavanti = (trovata: string, scritto: string): string => (scritto.includes(trovata) ? scritto : unisci([trovata, scritto]))

/** La bozza di una conversazione: dalla memoria, o dal disco. Se intanto la persona ha scritto ed è uscita, le due si uniscono qui. */
function leggi(scope: string): Promise<string> {
    const inCorso = letture.get(scope)
    if (inCorso) return inCorso
    if (nelCampo.has(scope)) return Promise.resolve(nelCampo.get(scope)!)
    const lettura = productionChatRepository.loadComposerDraft(scope).then((trovata) => {
        const scritto = nelCampo.get(scope)
        if (scritto === undefined) return trovata
        const tutto = conDavanti(trovata, scritto)
        nelCampo.set(scope, tutto)
        void scrivi(scope).catch(() => undefined)
        return tutto
    }).catch((errore: unknown) => {
        if (nelCampo.get(scope) === '') nelCampo.delete(scope) // non letta: non vuol dire vuota
        throw errore
    }).finally(() => letture.delete(scope))
    letture.set(scope, lettura)
    return lettura
}

/** La sessione è stata cancellata: la sua bozza va via con lei, e un invio ancora in viaggio non la rimette. */
export async function dimenticaBozzaCodice(sessioneId: string, pcId: string | null = null): Promise<void> {
    const scope = ambito(sessioneId, pcId)
    nelCampo.delete(scope)
    for (const invio of inAttesa) if (invio.scope === scope) inAttesa.delete(invio)
    await productionChatRepository.saveComposerDraft(scope, '').catch(() => undefined)
}

/** Il PC è stato dimenticato: vanno via le bozze di tutte le sue conversazioni, senza conoscerne gli id. */
export async function dimenticaBozzeDelPc(pcId: string): Promise<void> {
    const prefisso = ambito('', pcId)
    for (const scope of [...nelCampo.keys()]) if (scope.startsWith(prefisso)) nelCampo.delete(scope)
    for (const invio of inAttesa) if (invio.scope.startsWith(prefisso)) inAttesa.delete(invio)
    await productionChatRepository.forgetComposerDrafts(prefisso)
}

export interface BozzaCodiceR4 {
    readonly prompt: WritableComputedRef<string>
    /** La conversazione che si apre (`null` = nuova): la bozza di prima va sul disco, il campo prende la sua. */
    apri(sessioneId: string | null): void
    /** La sessione nuova ha avuto il suo id: la bozza la segue. */
    nata(sessioneId: string): void
    /** Svuota il campo e manda. `true` da `azione` è la ricevuta: la bozza sparisce. Altrimenti il testo torna nel campo. */
    manda(scritto: string, azione: () => Promise<boolean>): Promise<boolean>
}

export function useBozzaCodiceR4(translate: TalosTranslate, pcId: string | null): BozzaCodiceR4 {
    let attuale = ''
    let chiusa = false

    /** L'ambito dato a una sessione appena nata: il suo testo è già nel campo, dal disco non si legge niente. */
    let adottato = ''
    let apertura = 0
    /** La conversazione davanti è pronta: la sua bozza è nel campo. Fino ad allora chi scrive potrebbe averla scavalcata. */
    let pronta = true
    let trovata = ''

    const bozza: TalosMobileComposerDraftController = createTalosMobileComposerDraftController({
        translate,
        load: async (scope) => (scope === adottato ? bozza.prompt.value : leggi(scope)),
        save: (scope, testo) => {
            if (scope === attuale && !chiusa) nelCampo.set(scope, bozza.prompt.value)
            else if (!nelCampo.has(scope)) nelCampo.set(scope, testo)
            return scrivi(scope)
        },
    })

    /** Si lascia la conversazione davanti: ciò che ha nel campo resta in memoria, con la bozza che non ci era ancora entrata. */
    function posa(scope: string): void {
        nelCampo.set(scope, conDavanti(trovata, bozza.prompt.value))
        if (!pronta && !letture.has(scope)) void scrivi(scope).catch(() => undefined) // se si sta leggendo, scrive `leggi`
    }

    const prompt = computed<string>({
        get: () => bozza.prompt.value,
        set: (testo) => {
            try {
                bozza.updatePrompt(testo)
            } catch {
                restoreTalosEditedDraft(attuale, testo) // oltre il tetto della bozza: resta nel campo, non va sul disco
            }
        },
    })

    function apri(sessioneId: string | null): void {
        const scope = ambito(sessioneId, pcId)
        if (scope === attuale) return
        const prima = attuale
        attuale = ''
        if (prima) {
            posa(prima)
            void bozza.flush()
            restoreTalosEditedDraft(prima, '')
        }
        attuale = scope
        const mia = ++apertura
        pronta = false
        trovata = ''
        void leggi(scope).then((testo) => { if (mia === apertura) trovata = testo }, () => undefined)
        void bozza.activateScope(scope).then(() => {
            if (mia !== apertura || chiusa) return
            // Scritto (o allegato) prima che il disco rispondesse: la bozza ritrovata gli va davanti, non si perde.
            const tutto = conDavanti(trovata, bozza.prompt.value)
            pronta = true
            trovata = ''
            if (tutto !== bozza.prompt.value) prompt.value = tutto
        }).catch(() => undefined)
    }

    function nata(sessioneId: string): void {
        const prima = attuale
        const scope = ambito(sessioneId, pcId)
        if (prima !== ambito(null, pcId) || scope === prima) return
        for (const invio of inAttesa) if (invio.scope === prima) invio.scope = scope
        nelCampo.set(scope, bozza.prompt.value)
        attuale = scope
        adottato = scope
        void scrivi(scope).catch(() => undefined)
        void bozza.activateScope(scope).then(() => {
            adottato = ''
            if (attuale === scope) nelCampo.set(scope, bozza.prompt.value)
            nelCampo.delete(prima)
            return Promise.all([scrivi(scope), scrivi(prima)])
        }).catch(() => undefined)
    }

    async function manda(scritto: string, azione: () => Promise<boolean>): Promise<boolean> {
        const invio = { scope: attuale, testo: scritto }
        inAttesa.add(invio)
        nelCampo.set(invio.scope, '')
        restoreTalosEditedDraft(invio.scope, '')
        if (prompt.value) prompt.value = '' // il cambio di ambito era ancora in corso
        void scrivi(invio.scope).catch(() => undefined) // l'invio non aspetta il disco
        let ricevuta = false
        try {
            ricevuta = await azione()
        } finally {
            const { scope } = invio
            const quiDavanti = !chiusa && scope === attuale
            if (!quiDavanti) await flushTalosEditedDraft(scope).catch(() => undefined) // riaperta altrove: prima ciò che ha nel campo
            if (inAttesa.delete(invio)) { // tolto da altri: la conversazione, o il suo PC, non c'è più
                const scrittoDopo = quiDavanti ? bozza.prompt.value : nelCampo.get(scope) ?? ''
                const testo = ricevuta ? scrittoDopo : unisci([scritto, scrittoDopo])
                nelCampo.set(scope, testo)
                if (!ricevuta && quiDavanti) prompt.value = testo
                else if (!ricevuta) restoreTalosEditedDraft(scope, testo) // la stessa conversazione riaperta nel frattempo
                void scrivi(scope).catch(() => undefined)
            }
        }
        return ricevuta
    }

    onScopeDispose(() => {
        chiusa = true
        if (attuale) posa(attuale)
        void bozza.dispose().catch(() => undefined)
    })

    return { prompt, apri, nata, manda }
}
