<script setup lang="ts">
/**
 * R2 (bozzetto approvato il 28/10, scena 1): il Codice di un PC mentre si collega. La testata, la riga «Mi collego…» o la carta con
 * Riprova e Torna al computer, il compositore spento col perché. Lo stato e i tentativi restano alla schermata (`CodiceR4Screen.vue`).
 */
import { ArrowLeft, ArrowUp, Laptop, Mic, Plus, Smartphone, WifiOff } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import TalosRigaInCorso from '@/components/chat/TalosRigaInCorso.vue'

defineProps<{
    nomeDelPc: string
    collegamento: { stato: 'in-corso' | 'fallito', tentativo: number, dal: number, perche: string }
}>()
const emit = defineEmits<{ indietro: [], riprova: [], computer: [] }>()

const { t, tTesto } = useTalosI18n()
</script>

<template>
    <div data-testid="talos-codice-r4-collegamento" class="talos-codice-r4-collegamento">
        <header class="flex items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
            <button
                type="button"
                class="talos-pressable inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)]"
                :aria-label="t('harness.r4Back')"
                @click="emit('indietro')"
            >
                <ArrowLeft class="size-5" aria-hidden="true" />
            </button>
            <div class="flex min-w-0 flex-1 flex-col px-1">
                <h1 class="talos-title min-w-0 truncate text-sm font-semibold">{{ t('harness.r4Title') }}</h1>
                <span class="talos-codice-r4-collegamento__pc"><Laptop class="size-3.5 shrink-0" aria-hidden="true" /><span class="truncate">{{ nomeDelPc }}</span></span>
            </div>
        </header>
        <div class="r4-attesa">
            <div class="r4-canale" aria-hidden="true">
                <Smartphone /><span /><Laptop v-if="collegamento.stato === 'in-corso'" /><WifiOff v-else />
            </div>
            <TalosRigaInCorso
                v-if="collegamento.stato === 'in-corso'"
                segno="linea"
                :testo="tTesto('computer.connectingTo', { name: nomeDelPc })"
                :dettaglio="collegamento.tentativo > 1 ? t('computer.attempt', { n: collegamento.tentativo }) : ''"
                :inizio="collegamento.dal"
            />
            <div v-else data-testid="talos-codice-r4-collegamento-fallito" role="alert" class="talos-codice-r4-collegamento__carta">
                <h2 class="text-lg font-semibold text-[var(--talos-text)]">{{ t('computer.notAnswering') }}</h2>
                <bdi>{{ nomeDelPc }}</bdi>
                <p class="text-sm text-[var(--talos-muted)]">{{ collegamento.perche || t('computer.notAnsweringHint') }}</p>
                <Button class="min-h-touch w-full" @click="emit('riprova')">{{ t('common.retry') }}</Button>
                <Button variant="outline" class="min-h-touch w-full" @click="emit('computer')">{{ t('computer.backToComputer') }}</Button>
            </div>
            <Button
                v-if="collegamento.stato === 'in-corso'"
                type="button"
                variant="outline"
                data-testid="talos-codice-r4-collegamento-annulla"
                class="min-h-touch"
                @click="emit('indietro')"
            >
                {{ t('common.cancel') }}
            </Button>
        </div>
        <div v-show="collegamento.stato === 'in-corso'" class="talos-docked-composer talos-codice-r4-collegamento__sotto">
            <div data-testid="talos-codice-r4-collegamento-compositore" inert class="talos-calm-composer talos-codice-r4-collegamento__compositore" aria-hidden="true">
                <span class="talos-codice-r4-collegamento__tondo"><Plus class="size-5" /></span>
                <span class="min-w-0 flex-1 truncate px-1">{{ t('chat.messagePlaceholderEllipsis') }}</span>
                <span class="talos-codice-r4-collegamento__tondo"><Mic class="size-5" /></span>
                <span class="talos-codice-r4-collegamento__tondo is-invia"><ArrowUp class="size-5" /></span>
            </div>
            <p class="talos-codice-r4-collegamento__perche">{{ t('computer.waitingToWrite') }}</p>
        </div>
    </div>
</template>

<style scoped>
.talos-codice-r4-collegamento {
    display: flex;
    height: 100%;
    flex-direction: column;
    overflow-y: auto;
    overscroll-behavior: contain;
    color: var(--talos-text);
}
.talos-codice-r4-collegamento > header {
    flex-shrink: 0;
    border-bottom: 1px solid var(--talos-border);
    padding-bottom: 0.25rem;
}
.r4-attesa {
    display: flex;
    flex: 1 0 auto;
    width: min(100%, 32rem);
    margin-inline: auto;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    gap: 1rem;
    text-align: center;
    overflow-wrap: anywhere;
}
.r4-canale { display: flex; align-items: center; gap: 0.75rem; color: var(--talos-muted); }
.r4-canale span { width: 3rem; height: 1px; background: var(--talos-border-strong); }
.r4-canale svg:last-child { color: var(--talos-accent); }
.r4-attesa :deep(.talos-riga-in-corso) {
    justify-content: center;
    flex-wrap: wrap;
    max-width: 100%;
}
.r4-attesa :deep(.talos-riga-in-corso__testo) {
    white-space: normal;
    font-weight: 600;
    font-size: var(--text-md);
}
.r4-attesa button {
    height: auto;
    padding-block: 0.5rem;
    white-space: normal;
}
@media (max-height: 420px) {
    .r4-attesa { gap: 0.5rem; padding-block: 0.5rem; }
    .r4-canale { display: none; }
}
.talos-codice-r4-collegamento__pc {
    display: inline-flex;
    min-width: 0;
    align-items: center;
    gap: 0.25rem;
    font-size: var(--text-xs);
    color: var(--talos-muted);
}
.talos-codice-r4-collegamento__sotto {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    margin-block: 0;
    gap: 0.5rem;
    --talos-sfumatura-compositore: var(--talos-window-bg);
}
.talos-codice-r4-collegamento__carta {
    display: flex;
    width: 100%;
    flex-direction: column;
    gap: 0.75rem;
}
.talos-codice-r4-collegamento__compositore {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    color: var(--talos-muted);
    opacity: 0.5;
}
.talos-codice-r4-collegamento__tondo {
    display: inline-flex;
    flex-shrink: 0;
    width: var(--talos-touch-target);
    height: var(--talos-touch-target);
    align-items: center;
    justify-content: center;
    border-radius: 9999px;
}
.talos-codice-r4-collegamento__tondo.is-invia {
    background: var(--talos-accent);
    color: var(--talos-accent-text, #fff);
}
.talos-codice-r4-collegamento__perche {
    padding: 0 0.25rem;
    font-size: var(--text-xs);
    color: var(--talos-muted);
    text-align: center;
}
@media (prefers-reduced-motion: reduce) {
    .r4-attesa :deep(.talos-riga-in-corso *) { animation: none; }
}
</style>
