<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import { talosNpuTermsText } from '@/lib/models/npuTerms'

/**
 * ⛔⛔ Le condizioni del software Qualcomm, da accettare prima che l'NPU si
 * accenda — PKLA 2.1 b (owner, 01/10/2026).
 *
 * Le regole di un'accettazione che regga (clickwrap, letto il 01/10/2026):
 * il testo intero è a schermo PRIMA del consenso; il consenso è un'azione
 * esplicita — una casella da spuntare e un pulsante che dice cosa succede
 * («Accetto e accendo l'NPU», mai «Continua»); il nativo registra versione,
 * impronta del testo, lingua e ora (`TalosNpuTerms`).
 *
 * ⛔ Il testo viene da `npuTerms.ts`, non da i18n: è quello approvato, parola
 * per parola, ed è di quello che si calcola l'impronta.
 *
 * ⛔ Owner: azioni mai affiancate, niente controlli nativi. I due pulsanti
 * stanno uno sotto l'altro nel corpo (il piede del dialogo li affiancherebbe),
 * e la casella è nostra (`role="checkbox"`), non un `<input>` del sistema.
 *
 * Chiudere con la X, Indietro o lo sfondo vale «Non ora»: non accetta niente.
 */
const emit = defineEmits<{ decide: ['accepted' | 'later'] }>()

const { t, locale } = useTalosI18n()
const testo = computed(() => talosNpuTermsText(String(locale.value ?? 'it')))

const spuntata = ref(false)
const inCorso = ref(false)
const fallita = ref(false)
const avviso = ref<HTMLElement | null>(null)

// Disabilitare Accetta durante la registrazione può lasciare il focus sul body.
// Dopo un errore, Esc deve raggiungere il dialogo senza spostare chi ha già scelto un altro comando.
watch(fallita, (errore) => {
    if (errore && document.activeElement === document.body) avviso.value?.focus()
}, { flush: 'post' })

async function accetta(): Promise<void> {
    if (!spuntata.value || inCorso.value) return
    inCorso.value = true
    fallita.value = false
    const { talosAcceptNpuTerms } = await import('@/services/localEngine')
    const esito = await talosAcceptNpuTerms(String(locale.value ?? 'it'))
    inCorso.value = false
    if (!esito.accepted) {
        fallita.value = true
        return
    }
    emit('decide', 'accepted')
}
</script>

<template>
    <TalosMobileConfirmDialog :title="testo.title" @close="emit('decide', 'later')">
        <div
            class="max-h-[min(34dvh,292px)] overflow-y-auto rounded-xl bg-[var(--talos-panel)] p-3 text-sm leading-normal focus-visible:outline-2 focus-visible:outline-[var(--talos-ring)]"
            data-testid="talos-npu-terms-text"
            role="region"
            :aria-label="t('b20Dati.terms')"
            tabindex="0"
        >
            <p class="text-sm leading-normal text-[var(--talos-text)]">{{ testo.intro }}</p>
            <ol class="mt-3 flex list-decimal flex-col gap-2.5 pl-6 marker:font-semibold marker:text-[var(--talos-accent)]">
                <li
                    v-for="voce in testo.items"
                    :key="voce.title"
                    class="text-sm leading-normal text-[var(--talos-muted)]"
                >
                    <span class="font-semibold text-[var(--talos-text)]">{{ voce.title }}</span>
                    {{ voce.body }}
                </li>
            </ol>
        </div>

        <p v-if="inCorso" role="status" class="rounded-xl bg-[var(--talos-accent-soft)] p-3 text-xs leading-normal">
            {{ t('b20Dati.saving') }}
        </p>
        <p v-else class="rounded-xl bg-[var(--talos-accent-soft)] p-3 text-xs leading-normal">
            {{ t('b20Dati.later') }}
        </p>

        <button
            type="button"
            role="checkbox"
            :aria-checked="spuntata"
            data-testid="talos-npu-terms-checkbox"
            class="talos-pressable flex min-h-12 w-full items-start gap-2.5 rounded-xl py-1 text-left focus-visible:outline-2 focus-visible:outline-[var(--talos-ring)]"
            @click="spuntata = !spuntata"
        >
            <span
                aria-hidden="true"
                class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border"
                :class="spuntata
                    ? 'border-[var(--talos-accent)] bg-[var(--talos-accent)] text-[var(--talos-accent-text)]'
                    : 'border-[var(--talos-border-strong)]'"
            >
                <Check v-if="spuntata" class="size-3.5" />
            </span>
            <span class="text-sm leading-normal text-[var(--talos-text)]">{{ testo.checkbox }}</span>
        </button>

        <p
            v-if="fallita"
            ref="avviso"
            tabindex="-1"
            role="alert"
            data-testid="talos-npu-terms-error"
            class="text-xs text-[var(--talos-danger)]"
        >{{ t('localModels.npuTermsSaveFailed') }}</p>

        <Button
            type="button"
            class="h-auto min-h-12 w-full whitespace-normal rounded-xl py-2"
            data-testid="talos-npu-terms-accept"
            :disabled="!spuntata || inCorso"
            @click="accetta"
        >{{ testo.accept }}</Button>
        <Button
            type="button"
            variant="secondary"
            class="h-auto min-h-12 w-full whitespace-normal rounded-xl py-2"
            data-testid="talos-npu-terms-later"
            @click="emit('decide', 'later')"
        >{{ testo.later }}</Button>
    </TalosMobileConfirmDialog>
</template>
