<script setup lang="ts">
/**
 * ⭐⭐ IL CONSENSO SI CHIEDE PRIMA, UNA VOLTA SOLA — e poi non si tocca più niente.
 *
 * ## Da dove viene
 *
 * Owner 2026-08-12, verbatim: «all'attivazione fai partire una modale che
 * avverte l'utente che questo assistente sarà autonomo… e con il suo consenso
 * modificherai tutti i permessi in accesso, accetta sempre. In questo modo non
 * abbiamo bisogno di toccare nulla durante la modalità assistente… l'assistente
 * deve essere controllato senza toccare lo schermo».
 *
 * Ha ragione, e la ragione è strutturale: una scheda di consenso che compare
 * mentre parli a mani libere **contraddice la funzione stessa**. Gemini infatti
 * non ne mostra nessuna. Il consenso non sparisce — si sposta dove costa zero:
 * prima, una volta, guardando lo schermo di proposito.
 *
 * ## Cosa scrive, e cosa NON scrive
 *
 * Scrive i tre permessi su `allow` e li registra come **scelti**. Quel secondo
 * pezzo non è un dettaglio: `talosEffectiveToolPermissions` riporta al default
 * di oggi qualunque valore che nessuno abbia scelto, e senza la registrazione
 * questo consenso verrebbe cancellato dal primo avvio successivo — un sì che
 * evapora è peggio di un sì mai chiesto.
 *
 * ⛔ E NON introduce nessun interruttore nuovo. La grammatica dei permessi è una
 * sola — `allow / ask / deny` su `read / write / outbound` — ed è una regola di
 * questo progetto: un booleano «modalità autonoma» accanto ai tre valori
 * sarebbe una seconda verità sullo stesso fatto, cioè il modo documentato in cui
 * qui i permessi si sono già rotti una volta.
 *
 * ## La forma del testo
 *
 * Tre scelte deliberate, e nessuna è estetica:
 *
 *   1. dice **cosa fa**, non «accetto i termini». Un consenso che non descrive
 *      l'azione non è informato;
 *   2. dichiara di essere una macchina che sbaglia — dal 2 agosto 2026
 *      l'Articolo 50 dell'AI Act lo pretende per gli assistenti vocali, e
 *      comunque è vero;
 *   3. nomina la strada per tornare indietro **prima** di chiedere il sì. Dopo
 *      sarebbe una nota a piè di pagina.
 */
import { computed, ref, toRef, useId, watch } from 'vue'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { useTalosI18n } from '@/i18n'
import { Settings, SlidersHorizontal, Volume2 } from '@lucide/vue'

const props = defineProps<{ aperta: boolean }>()
const emit = defineEmits<{ (e: 'consenti'): void, (e: 'annulla'): void }>()

const { t } = useTalosI18n()
const titolo = useId()
const dialogo = ref<HTMLElement | null>(null)
const { trapTab } = useTalosModalSurface(dialogo, { active: toRef(props, 'aperta') })
useTalosOverlayBack(() => emit('annulla'), () => props.aperta)

/**
 * ⛔ Il secondo tocco di un doppio tocco sul comando che apre la scheda può cadere su «Consenti», che sta in basso: appena
 * aperta, un sì non vale. Il no vale subito.
 */
const SI_DOPO_MS = 400
let apertaDa = 0
watch(() => props.aperta, (aperta) => { if (aperta) apertaDa = performance.now() }, { immediate: true, flush: 'post' })
function consenti(): void {
    if (performance.now() - apertaDa >= SI_DOPO_MS) emit('consenti')
}

/**
 * ⛔ Le tre righe non sono decorazione: sono le tre promesse che il consenso
 * scambia. Se una di queste smettesse di essere vera nel codice, questo testo
 * diventerebbe una bugia — ed è per questo che stanno qui e non in un'immagine.
 */
const promesse = computed(() => [
    { icona: SlidersHorizontal, titolo: t('autonomia.consenso'), testo: t('autonomia.promessaAgisce') },
    { icona: Volume2, titolo: t('autonomia.voce'), testo: t('autonomia.promessaVoce') },
    { icona: Settings, titolo: t('autonomia.scelte'), testo: t('autonomia.promessaRevoca') },
])
</script>

<template>
    <Teleport to="body">
        <div v-if="props.aperta" class="fondale">
            <section
                ref="dialogo"
                class="scheda"
                data-testid="talos-consenso-autonomia"
                role="dialog"
                aria-modal="true"
                :aria-labelledby="titolo"
                tabindex="-1"
                @keydown="trapTab"
                @keydown.esc.stop="emit('annulla')"
            >
                <div class="lettura" tabindex="0" role="region" :aria-label="t('autonomia.informativa')">
                    <h2 :id="titolo">{{ t('autonomia.titolo') }}</h2>
                    <p>{{ t('autonomia.corpo') }}</p>
                    <ul>
                        <li v-for="riga in promesse" :key="riga.titolo">
                            <component :is="riga.icona" class="segno" aria-hidden="true" />
                            <span><strong>{{ riga.titolo }}</strong>{{ riga.testo }}</span>
                        </li>
                    </ul>
                </div>
                <div class="comandi">
                    <button
                        type="button"
                        class="talos-pressable"
                        data-testid="talos-consenso-annulla"
                        @click="emit('annulla')"
                    >{{ t('autonomia.rifiuta') }}</button>
                    <button
                        type="button"
                        class="talos-pressable consenti"
                        data-testid="talos-consenso-accetta"
                        @click="consenti"
                    >{{ t('autonomia.accetta') }}</button>
                </div>
            </section>
        </div>
    </Teleport>
</template>

<style scoped>
.fondale {
    position: fixed;
    inset: 0;
    z-index: 85;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    pointer-events: auto;
    background: rgb(8 12 22 / 52%);
    backdrop-filter: blur(4px);
}
.scheda {
    --accento: color-mix(in srgb, var(--talos-accent) 46%, var(--talos-text));
    --linea: color-mix(in srgb, var(--talos-text) 14%, transparent);
    width: min(100%, 520px);
    max-height: min(92dvh, 100% - env(safe-area-inset-top));
    display: flex;
    flex-direction: column;
    padding: 8px 18px max(14px, env(safe-area-inset-bottom));
    border-radius: 24px 24px 0 0;
    background: color-mix(in srgb, var(--talos-background) 95%, var(--talos-text));
    border: 1px solid var(--linea);
    color: var(--talos-text);
    font-size: var(--text-sm);
    line-height: 1.48;
    overflow-wrap: anywhere;
    outline: none;
}
.lettura {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 8px 4px 0;
}
.lettura:focus-visible, button:focus-visible {
    outline: 2px solid var(--talos-ring);
    outline-offset: -2px;
}
h2 {
    font-size: var(--text-lg);
    font-weight: 650;
    line-height: 1.22;
    margin-bottom: 12px;
    text-wrap: balance;
}
ul { margin-top: 12px; }
li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding-block: 12px;
    border-top: 1px solid var(--linea);
}
.segno {
    width: 20px;
    height: 20px;
    flex: none;
    color: var(--accento);
}
strong {
    display: block;
    margin-bottom: 3px;
    font-weight: 600;
    color: var(--accento);
}
.comandi {
    display: flex;
    flex: none;
    gap: 9px;
    border-top: 1px solid var(--linea);
    padding-top: 12px;
}
button {
    flex: 1;
    min-width: 0;
    min-height: var(--talos-touch-target, 48px);
    padding: 10px;
    border-radius: 14px;
    font-weight: 600;
    line-height: 1.25;
    background: color-mix(in srgb, var(--talos-text) 6%, transparent);
    border: 1px solid var(--linea);
}
.consenti {
    background: var(--talos-text);
    color: var(--talos-background);
}
@media (min-width: 540px) {
    .fondale { align-items: center; }
    .scheda { border-radius: 22px; }
}
@media (max-height: 430px) {
    .scheda { max-height: 97dvh; }
    .comandi { padding-top: 6px; }
}
@media (prefers-reduced-motion: no-preference) {
    .scheda { animation: ingresso var(--talos-motion-duration-control, 160ms) ease-out; }
}
@keyframes ingresso {
    from { opacity: .3; transform: translateY(12px); }
}
</style>
