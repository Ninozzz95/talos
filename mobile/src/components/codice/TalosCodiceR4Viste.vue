<script lang="ts">
import type { InjectionKey } from 'vue'

export const chiaveIdViste: InjectionKey<string> = Symbol('talos-codice-r4-viste')
</script>

<script setup lang="ts">
/**
 * ⛔ K3-TERM T4 = K3-C4 (ledger `LEDGER-K3-TERMINALE-2026-10-16.md`): «Chat · Terminale», le due viste vere del Codice su r4.
 * Owner 16/10, come il Codice vecchio: Codice stretto → barra in basso sotto il compositore (icona + parola, `.mobile-nav` di
 * `public/harness-ui/styles.css:1125`); Codice largo → schede nella testata. Le parole sono quelle del desktop (`chat.chat`,
 * `chat.terminal`). Il Browser non c'è finché il Codice su r4 non lo ha davvero (regola «No fake feature»).
 * ⛔ K3 Revisione (ledger `LEDGER-K3-REVISIONE-2026-10-17.md`): la terza vista, «Review», nell'ordine del desktop (Chat · Terminale ·
 * Review, `index.template.html:795`), col numero dei file scritti come la sua testata (`topbar.js:50-90`): niente numero a zero, e
 * niente mentre la storia si carica (`null`), dove il conto salirebbe fra numeri intermedi.
 */
import { computed, inject, nextTick, ref } from 'vue'
import { useTalosSlidingIndicator } from '@/composables/useTalosSlidingIndicator'
import { FileDiff, MessageSquareText, SquareTerminal } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { testoTerminaleR4 } from '@/lib/harness/r4/terminaleR4'
import { testoRevisioneR4 } from '@/lib/harness/r4/revisioneR4'

export type VistaCodiceR4 = 'chat' | 'terminale' | 'revisione'

const props = defineProps<{ vista: VistaCodiceR4; forma: 'barra' | 'schede'; fileRevisione?: number | null }>()
const prefissoId = inject(chiaveIdViste, '')
const emit = defineEmits<{ scegli: [VistaCodiceR4] }>()
const { locale } = useTalosI18n()
const gruppo = ref<HTMLElement | null>(null)
useTalosSlidingIndicator(gruppo, () => props.vista)

const viste = computed(() => [
    { id: 'chat' as const, nome: testoTerminaleR4('modello.chat.chat', locale.value), icona: MessageSquareText, numero: null },
    { id: 'terminale' as const, nome: testoTerminaleR4('modello.chat.terminal', locale.value), icona: SquareTerminal, numero: null },
    {
        id: 'revisione' as const, nome: testoRevisioneR4('modello.review.review', locale.value), icona: FileDiff,
        numero: Number.isFinite(props.fileRevisione) && (props.fileRevisione as number) > 0 ? props.fileRevisione as number : null,
    },
])

/** Un solo punto di ingresso con Tab. I tasti verticali restano allo scorrimento. */
async function tasto(evento: KeyboardEvent, indice: number): Promise<void> {
    if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.isComposing) return
    const n = viste.value.length
    let prossimo: number
    switch (evento.key) {
        case 'ArrowLeft': prossimo = (indice + n - 1) % n; break
        case 'ArrowRight': prossimo = (indice + 1) % n; break
        case 'Home': prossimo = 0; break
        case 'End': prossimo = n - 1; break
        default: return
    }
    evento.preventDefault()
    const barra = (evento.currentTarget as HTMLButtonElement).parentElement
    emit('scegli', viste.value[prossimo].id)
    await nextTick()
    barra?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[prossimo]?.focus()
}
</script>

<template>
    <div
        ref="gruppo"
        data-testid="talos-codice-r4-viste"
        :data-forma="props.forma"
        role="tablist"
        :aria-label="testoTerminaleR4('mobile.viste.label', locale)"
        :class="props.forma === 'barra' ? 'talos-codice-r4-viste-barra' : 'talos-codice-r4-viste-schede'"
    >
        <button
            v-for="(v, indice) in viste"
            :key="v.id"
            type="button"
            role="tab"
            :data-testid="`talos-codice-r4-vista-${v.id}`"
            :id="prefissoId ? `${prefissoId}-vista-${v.id}` : undefined"
            :aria-controls="prefissoId ? `${prefissoId}-pannello-${v.id}` : undefined"
            :aria-selected="props.vista === v.id"
            :aria-label="v.numero ? `${v.nome}, ${testoRevisioneR4('modello.review.changedFiles', locale)} ${v.numero}` : v.nome"
            :tabindex="props.vista === v.id ? 0 : -1"
            class="talos-codice-r4-vista"
            @click="emit('scegli', v.id)"
            @keydown="tasto($event, indice)"
        >
            <span v-if="props.vista === v.id" data-talos-indicator class="talos-codice-r4-indicatore" aria-hidden="true" />
            <component :is="v.icona" v-if="props.forma === 'barra'" class="size-[18px]" aria-hidden="true" />
            <span class="r4-nome-vista"><span>{{ v.nome }}</span><span
                v-if="v.numero !== null"
                :data-testid="`talos-codice-r4-vista-${v.id}-numero`"
                class="talos-codice-r4-scheda-numero"
            >{{ v.numero }}</span></span>
        </button>
    </div>
</template>

<style scoped>
.talos-codice-r4-viste-barra { flex-shrink: 0; }
.talos-codice-r4-viste-schede { min-width: 0; flex-shrink: 1; max-width: 42%; }
.talos-codice-r4-viste-schede .talos-codice-r4-vista { padding-inline: 0.5rem; }
.talos-codice-r4-vista {
    position: relative;
    min-width: 48px;
    min-height: 48px;
    padding-block: 0.3rem;
    overflow-wrap: anywhere;
    line-height: 1.3;
}
.talos-codice-r4-vista[aria-selected="true"] { font-weight: 600; }
.talos-codice-r4-indicatore::after {
    content: "";
    position: absolute;
    inset-inline: 32%;
    bottom: 1px;
    height: 3px;
    border-radius: 2px;
    background: var(--talos-accent);
}
.r4-nome-vista {
    display: inline-flex;
    max-width: 100%;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.25rem;
}
.r4-nome-vista .talos-codice-r4-scheda-numero {
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}
</style>
