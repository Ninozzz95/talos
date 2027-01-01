<script lang="ts">
/** UI-160: un id per frase, unico anche con più carte aperte (un contatore del modulo, come `useId` ma fra app montate a parte). */
let prossimaNota = 0
</script>

<script setup lang="ts">
/**
 * ⛔ K3-AP1 (ledger `LEDGER-K3-APPROVAZIONI-2026-10-16.md`; owner 16/10 «Carta nella conversazione»): r4 è fermo e chiede un permesso.
 * La carta sta nella conversazione sotto la riga dell'attrezzo, come sul desktop (`appendApprovalCard`), Hermes e Happy. Le parole
 * e i rami sono quelli del desktop (`approvazioniR4.ts`); la risposta passa dalla schermata (`TALOS_APPROVAZIONI_R4`). L'esito lo
 * scrive SOLO r4 (`ApprovalResolved`): un clic blocca i pulsanti, non chiude la carta da sé.
 */
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ShieldQuestionMark } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useTalosI18n } from '@/i18n'
import type { VoceApprovazioneR4 } from '@/lib/harness/r4/approvazioneChiave'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { cartaApprovazioneR4, esitoApprovazioneR4, fraseSoloSulPcR4, politicaDellaFigliaR4, testoApprovazioneR4, type SceltaApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'
import TalosCodiceR4CambiImpostazioni from '@/components/codice/TalosCodiceR4CambiImpostazioni.vue'
import TalosCodiceR4ChiChiede from '@/components/codice/TalosCodiceR4ChiChiede.vue'
import TalosCodiceR4NotaAltroLavoro from '@/components/codice/TalosCodiceR4NotaAltroLavoro.vue'
import { useNotaAltroLavoroR4 } from '@/composables/useNotaAltroLavoroR4'
import { nomeDiRipiegoAttrezzoR4, nomeUmanoAttrezzoR4 } from '@/lib/harness/r4/agentiR4'
import { altreRigheSottoR4, testoPropostoR4 } from '@/lib/harness/r4/testoPropostoR4'

const props = defineProps<{ voce: VoceApprovazioneR4 }>()
const ponte = inject(TALOS_APPROVAZIONI_R4, null)
const { t, locale } = useTalosI18n()
const tr = (k: string, v?: Record<string, unknown>) => testoApprovazioneR4(k, locale.value, v)

/** «da un'altra finestra» solo se la carta è nata in attesa e la risposta non è partita da qui (`rispostaDaUnAltraFinestra`). */
const nataInAttesa = props.voce.esito === null
const rispostaQui = ref(false)
const inviando = ref(false)
/** Partita: i pulsanti restano spenti finché r4 non manda l'esito (come il desktop); tornano solo se l'invio non riesce. */
const partita = ref(false)
const nonInviata = ref(false)
const { nota: altroLavoro, soloUnaVolta, visto, spiegaIlRifiuto } = useNotaAltroLavoroR4(() => props.voce)
const sempreNonSalvato = ref<string | null>(null)

/** La lista passa la voce così com'è nei metadati: qui si controlla (un `requestId` e un'`azione` oggetto, o niente carta). */
const valida = computed(() => typeof props.voce?.requestId === 'string' && Boolean(props.voce.azione) && typeof props.voce.azione === 'object')
const azione = computed<Record<string, unknown>>(() => (valida.value ? props.voce.azione : {}))
const tipo = computed(() => (typeof azione.value.tipo === 'string' ? azione.value.tipo : null))
const idNota = `talos-codice-r4-nota-${++prossimaNota}`
const carta = computed(() => {
    // K3-AP3: la carta di una sotto-sessione si spiega con la politica che ha DECISO (`pending.politica`), mai con quella di qui
    if (props.voce.figlia) {
        const { politica, senzaPolitica } = politicaDellaFigliaR4(props.voce.figlia.politica)
        return cartaApprovazioneR4(azione.value, politica, locale.value, { senzaPolitica, remoto: ponte?.pcRemoto?.() === true })
    }
    return cartaApprovazioneR4(azione.value, ponte?.politica() ?? { permessi: null, perAttrezzo: {} }, locale.value, { remoto: ponte?.pcRemoto?.() === true })
})
/** Owner 20/12: sulla sessione di un PC alcune richieste si consentono solo lì (il segno della carta, o il 403 del PC); qui resta il no. */
const rifiutatoDalPc = ref(false)
const soloSulPc = computed(() => (ponte?.pcRemoto?.() ? fraseSoloSulPcR4(azione.value, locale.value) : null)
    ?? (rifiutatoDalPc.value ? fraseSoloSulPcR4({ siSoloSulPC: true }, locale.value) : null))
const idSolo = `${idNota}-solo-pc`
/* Riga 290 (reperto 10 Gemini): il testo che il MODELLO propone per un file segreto, come la carta del PC 0.2.6 (`bloccoDelTestoProposto`);
   lungo si taglia e «Mostra tutto» lo apre */
const propostoChiuso = computed(() => (tipo.value === 'scrivi' || tipo.value === 'file_edit' ? testoPropostoR4(azione.value, locale.value) : null))
const propostoAperto = ref(false)
const proposto = computed(() => (propostoAperto.value && propostoChiuso.value ? testoPropostoR4(azione.value, locale.value, { tutto: true }) : propostoChiuso.value))
/* Giro 2 della carta (Pad 12/12, foto 22): il riquadro scorreva in silenzio e `X=$(echo …)` in fondo si vedeva solo scorrendo. Ora sotto
   dice quante righe restano e quante eseguono (Codex `[… N lines]`, `list_selection_view.rs`), e un tocco le porta su. */
const scatola = ref<HTMLElement | null>(null)
const sotto = ref({ righe: 0, eseguono: 0 })
function misuraSotto(): void {
    const el = scatola.value
    if (!el) { sotto.value = { righe: 0, eseguono: 0 }; return }
    const fondo = el.scrollTop + el.clientHeight
    let righe = 0, eseguono = 0
    for (const r of Array.from(el.children) as HTMLElement[]) {
        if (r.dataset.riga === 'ctx' || r.offsetTop + r.offsetHeight <= fondo + 1) continue
        righe += 1
        if (r.dataset.esegue === 'true') eseguono += 1
    }
    sotto.value = { righe, eseguono }
}
function scorriGiu(): void {
    const el = scatola.value
    if (!el) return
    el.scrollTop += Math.max(20, el.clientHeight - 24)
    misuraSotto()
}
watch(proposto, () => { void nextTick(misuraSotto) }, { flush: 'post' })
let osservaScatola: ResizeObserver | null = null
watch(scatola, (el) => {
    osservaScatola?.disconnect()
    osservaScatola = el && typeof ResizeObserver === 'function' ? new ResizeObserver(misuraSotto) : null
    if (el) { osservaScatola?.observe(el); misuraSotto() }
}, { flush: 'post' })
onBeforeUnmount(() => osservaScatola?.disconnect())
/* Foto 12: il compositore copriva la frase e i pulsanti di una carta appena arrivata. Una carta in attesa porta i pulsanti in vista; il
   margine sotto è lo spazio del compositore (`--talos-codice-r4-spazio`, codiceR4.css), come il prompt che non si nasconde di Claude
   Code (CHANGELOG 2.1.326 e 2.1.328). */
const pulsanti = ref<HTMLElement | null>(null)
const esito = computed(() => (props.voce.esito
    ? esitoApprovazioneR4(props.voce.esito, { altrove: nataInAttesa && !rispostaQui.value }, locale.value)
    : null))
/** Closed by a stop (the app or the engine went away), not by a No: the person can ask for the same step again, nothing restarts on its own. */
const daRifare = computed(() => props.voce.esito?.approvato === false && props.voce.esito.motivo === 'fermato' && !props.voce.figlia
    && ponte?.riprendibile?.(props.voce.requestId) === true)
const riprendo = ref(false)
async function chiediDiNuovo(): Promise<void> {
    if (riprendo.value) return
    riprendo.value = true
    try { await ponte?.riprendi?.() } finally { riprendo.value = false }
}
const tono = computed(() => (props.voce.esito ? (props.voce.esito.approvato ? 'si' : 'no') : 'attesa'))

async function rispondi(scelta: SceltaApprovazioneR4): Promise<void> {
    if (!ponte || inviando.value || partita.value || (soloSulPc.value && scelta !== 'nega')) return
    inviando.value = true
    nonInviata.value = false
    rispostaQui.value = true
    const figlia = props.voce.figlia ? { sessionId: props.voce.figlia.sessionId } : undefined
    const giaVisto = visto(scelta)
    const r = await (giaVisto ? ponte.rispondi(props.voce.requestId, scelta, tipo.value, figlia, true) : ponte.rispondi(props.voce.requestId, scelta, tipo.value, figlia))
    if (r.sempreNonSalvato && tipo.value) {
        const nome = nomeUmanoAttrezzoR4(tipo.value, locale.value) || nomeDiRipiegoAttrezzoR4(tipo.value)
        sempreNonSalvato.value = nome.charAt(0).toLocaleUpperCase(locale.value) + nome.slice(1)
    }
    if (!r.ok) {
        // come il desktop: la risposta non è partita, i pulsanti tornano e la carta lo dice
        rispostaQui.value = false
        if (r.soloSulPC) rifiutatoDalPc.value = true
        else if (!spiegaIlRifiuto(r.mondoCambiato, giaVisto)) nonInviata.value = true
    } else partita.value = true
    inviando.value = false
}

// una carta nata in attesa rilegge la politica: il «perché» dipende da regole che possono essere cambiate altrove
onMounted(() => {
    if (nataInAttesa && ponte && !props.voce.figlia) void ponte.leggiPolitica()
    if (!nataInAttesa) return
    const inVista = () => { if (!props.voce.esito) pulsanti.value?.scrollIntoView?.({ block: 'nearest' }) }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(inVista)
    else void nextTick(inVista)
})
</script>

<template>
    <section
        v-if="valida"
        data-testid="talos-approvazione"
        :data-tono="tono"
        :data-request="voce.requestId"
        :data-figlia="voce.figlia?.sessionId"
        class="talos-codice-r4-approvazione w-full min-w-0 max-w-[72ch] rounded-md border px-3 py-2.5 text-[var(--talos-text)]"
        :class="voce.esito ? 'border-[var(--talos-border)] bg-[var(--talos-panel)]' : 'border-[var(--talos-warning-border)] bg-[var(--talos-warning-soft)]'"
    >
        <TalosCodiceR4ChiChiede v-if="voce.figlia" :figlia="voce.figlia" />
        <p class="flex min-w-0 items-center gap-1.5 text-2xs leading-4" :class="voce.esito ? 'text-[var(--talos-muted)]' : 'text-[var(--talos-warning)]'">
            <ShieldQuestionMark class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="shrink-0">{{ carta.badge }}</span>
            <span v-if="carta.bersaglio" data-parte="bersaglio" class="min-w-0 truncate font-mono text-[var(--talos-text)]">{{ carta.bersaglio }}</span>
        </p>
        <p v-if="carta.perche" data-parte="perche" class="mt-1 text-sm leading-5">{{ carta.perche }}</p>
        <ul v-if="carta.motivi" data-parte="motivi" class="mt-1 list-disc pl-4 text-sm leading-5">
            <li v-for="motivo in carta.motivi" :key="motivo">{{ motivo }}</li>
        </ul>
        <TalosCodiceR4CambiImpostazioni v-if="carta.impostazioni" :carta="carta.impostazioni" />
        <pre
            v-if="carta.codice"
            data-parte="codice"
            tabindex="0"
            class="talos-codice-r4-approvazione__codice mt-1.5"
            :aria-label="tr('chat.approval.exactCommand')"
        >{{ carta.codice }}</pre>
        <div v-if="proposto" data-parte="proposto" :data-testo-proposto="proposto.segno" class="mt-1.5">
            <p class="text-xs leading-5 text-[var(--talos-muted)]">{{ proposto.titolo }}</p>
            <pre
                ref="scatola"
                tabindex="0"
                class="talos-codice-r4-approvazione__codice talos-codice-r4-approvazione__proposto mt-1"
                :aria-label="proposto.titolo"
                :data-altro-sotto="sotto.righe > 0 ? 'true' : undefined"
                @scroll="misuraSotto"
            ><span v-for="(r, i) in proposto.righe" :key="i" :data-riga="r.tipo" :data-esegue="r.esegue ? 'true' : undefined">{{ r.tipo === 'add' ? '+ ' : r.tipo === 'del' ? '− ' : '' }}{{ r.testo }}</span></pre>
            <div v-if="sotto.righe > 0 || propostoChiuso?.tagliato" class="flex flex-wrap items-center justify-between gap-x-3">
                <button
                    v-if="propostoChiuso?.tagliato"
                    type="button"
                    data-parte="mostra-tutto"
                    class="min-h-touch text-xs underline text-[var(--talos-muted)]"
                    :aria-expanded="propostoAperto"
                    @click="propostoAperto = !propostoAperto"
                >{{ propostoAperto ? proposto.nascondi : proposto.mostraTutto }}</button>
                <button
                    v-if="sotto.righe > 0"
                    type="button"
                    data-parte="altro-sotto"
                    class="min-h-touch text-xs"
                    :class="sotto.eseguono ? 'font-medium text-[var(--talos-danger)]' : 'text-[var(--talos-muted)]'"
                    @click="scorriGiu"
                >{{ altreRigheSottoR4(sotto.righe, sotto.eseguono, locale) }}</button>
            </div>
        </div>
        <p v-if="carta.motivo" data-parte="motivo" class="mt-1.5 text-xs leading-5 text-[var(--talos-muted)]">{{ carta.motivo }}</p>

        <template v-if="!voce.esito">
            <TalosCodiceR4NotaAltroLavoro :accesa="altroLavoro" :di-nuovo="voce.richiestoDiNuovo === true" />
            <div ref="pulsanti" data-parte="pulsanti" class="talos-codice-r4-approvazione__pulsanti mt-2">
                <p v-if="soloSulPc" :id="idSolo" :role="rifiutatoDalPc ? 'alert' : undefined" data-parte="solo-sul-pc" class="w-full text-xs leading-5 text-[var(--talos-text)]">{{ soloSulPc }}</p>
                <Button
                    type="button"
                    variant="ghost"
                    data-scelta="nega"
                    class="talos-codice-r4-approvazione__nega min-h-touch"
                    :aria-describedby="soloSulPc ? idSolo : undefined"
                    :disabled="inviando || partita || !ponte"
                    @click="rispondi('nega')"
                >{{ carta.negaEtichetta }}</Button>
                <!-- UI-160 (decisione 236, variante A): la frase che dice quanto vale un sì sta subito sotto il pulsante che spiega -->
                <div v-if="!soloSulPc" class="talos-codice-r4-approvazione__coppia">
                    <Button
                        type="button"
                        data-scelta="unaVolta"
                        class="min-h-touch"
                        :aria-describedby="carta.nota && carta.notaDi === 'unaVolta' ? idNota : undefined"
                        :disabled="inviando || partita || !ponte"
                        @click="rispondi('unaVolta')"
                    >{{ carta.unaVolta }}</Button>
                    <p v-if="carta.nota && carta.notaDi === 'unaVolta'" :id="idNota" data-parte="nota" class="text-2xs leading-4 text-[var(--talos-muted)]">{{ carta.nota }}</p>
                </div>
                <div v-if="carta.terzo && !soloSulPc && !soloUnaVolta" class="talos-codice-r4-approvazione__coppia talos-codice-r4-approvazione__terzo">
                    <Button
                        type="button"
                        variant="outline"
                        :data-scelta="carta.terzo.scelta"
                        class="min-h-touch"
                        :aria-describedby="carta.notaDi === 'terzo' ? idNota : undefined"
                        :disabled="inviando || partita || !ponte"
                        @click="rispondi(carta.terzo!.scelta)"
                    >{{ carta.terzo.etichetta }}</Button>
                    <p v-if="carta.notaDi === 'terzo'" :id="idNota" data-parte="nota" class="text-2xs leading-4 text-[var(--talos-muted)]">{{ carta.nota }}</p>
                </div>
            </div>
            <p v-if="nonInviata" role="alert" data-parte="non-inviata" class="mt-1 text-xs leading-5 text-[var(--talos-danger)]">{{ tr('app.approval.responseFailed') }}</p>
        </template>
        <template v-else>
            <p role="status" data-parte="esito" class="talos-codice-r4-approvazione__esito mt-2 text-sm font-medium leading-5" :data-esito="tono">{{ esito }}</p>
            <template v-if="daRifare">
                <p data-parte="non-eseguita" class="mt-1 text-xs leading-5 text-[var(--talos-muted)]">{{ t('harness.r4NotRun') }}</p>
                <Button type="button" variant="outline" data-parte="chiedi-di-nuovo" class="mt-2 min-h-touch" :disabled="riprendo" @click="chiediDiNuovo">{{ t('harness.r4AskAgain') }}</Button>
            </template>
            <p v-if="sempreNonSalvato && voce.esito.approvato" data-parte="sempre-non-salvato" class="mt-1 text-xs leading-5 text-[var(--talos-muted)]">
                {{ tr('chat.approval.alwaysNotSaved', { attrezzo: sempreNonSalvato }) }}
            </p>
        </template>
    </section>
</template>
