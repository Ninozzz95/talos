<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { useTalosBarraPieghevole } from '@/composables/useTalosBarraPieghevole'
import { talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import { useTalosI18n } from '@/i18n'
import { ChevronLeft, ChevronRight, Menu } from '@lucide/vue'
import { Button } from '@/components/ui/button'
/*
 * L'elenco delle chat arriva quando la barra si mostra, non all'avvio.
 *
 * MISURATO 2026-08-04: importato staticamente qui finiva nel grafo d'avvio con
 * **16.416 byte** — e la barra laterale esiste solo sul tablet, dove compare
 * comunque dopo il montaggio. Su un telefono quei byte si pagavano senza che
 * nessuno li vedesse mai.
 */
const ChatsScreen = defineAsyncComponent(() => import('@/screens/ChatsScreen.vue'))
// F6 sidebar refactor (24/8): stesso ragionamento — tablet-only E Harness-only
// (dietro il cancello debug-only), l'ultimo dei tre da pagare.
const HarnessScreen = defineAsyncComponent(() => import('@/screens/HarnessScreen.vue'))
const TalosMobileNotificationBell = defineAsyncComponent(
    () => import('@/components/shell/TalosMobileNotificationBell.vue'),
)
// Il segnale dell'aggiornamento: pigro come il campanello, e montato solo quando c'è qualcosa da dire.
const TalosMobileUpdateSignal = defineAsyncComponent(
    () => import('@/components/updates/TalosMobileUpdateSignal.vue'),
)
const TalosMobileDownloadRing = defineAsyncComponent(
    () => import('@/components/shell/TalosMobileDownloadRing.vue'),
)

/**
 * F6 — persistent tablet rail (Claude split-view pattern, owner's screenshot).
 * Brand header (hamburger + wordmark + notifications) stays fixed; the BODY
 * is now contestuale — owner 24/8, dopo un giro tecnico sull'app Claude vera:
 * un solo slot di sidebar, mai due affiancate, il cui contenuto cambia con la
 * stazione attiva (in Claude: Chat ↔ "Codice" mostra Dispositivi/sessioni
 * reali nello STESSO pannello, mai accanto). `variant` arriva da App.vue
 * (talosMobileStationOf(activeRoute) — la stessa funzione che decide già
 * tabletChatRailVisible/isStation), non da una lettura di rotta locale: la
 * domanda "che stazione è questa" ha già UNA risposta nel codice, e va
 * fatta lì, non duplicata qui. The width is driven by the shell (drag
 * divider + persisted setting).
 */
const props = withDefaults(defineProps<{
    width: number
    variant?: 'chat' | 'harness'
    collapsed?: boolean
}>(), {
    variant: 'chat',
    collapsed: false,
})

const emit = defineEmits<{
    activated: []
    openMenu: []
    toggleCollapsed: []
}>()

const { t } = useTalosI18n()
// L'etichetta d'accessibilità deve dire cosa c'è DAVVERO nel pannello — un
// lettore di schermo che annuncia "pannello chat" su un elenco di sessioni di
// coding sarebbe lo stesso difetto (dichiarare il contrario di ciò che si
// vede) già trovato e corretto altrove in questa sessione, qui sull'etichetta
// invece che sullo screenshot.
const panelLabel = computed(() => (
    props.variant === 'harness' ? t('accessibility.harnessPanel') : t('accessibility.chatsPanel')
))
const harnessCollapsed = computed(() => props.variant === 'harness' && props.collapsed)
const barra = ref<HTMLElement | null>(null)
const testa = ref<HTMLElement | null>(null)
const { tocco, esceElenco } = useTalosBarraPieghevole({
    barra, testa, chiusa: () => harnessCollapsed.value, larghezza: () => props.width,
})
</script>

<template>
    <!-- SF6-F6: honor a left cutout/notch in landscape via safe-area-left. -->
    <aside
        ref="barra"
        data-testid="talos-tablet-sidebar"
        :data-talos-tablet-sidebar-variant="variant"
        :data-talos-tablet-sidebar-collapsed="String(harnessCollapsed)"
        :aria-label="panelLabel"
        class="relative z-20 flex min-h-0 shrink-0 flex-col border-r border-transparent bg-[var(--talos-sidebar)]/60 pl-[env(safe-area-inset-left)] backdrop-blur-sm"
        :style="{ width: `${width}px` }"
    >
        <div
            ref="testa"
            data-testid="talos-tablet-head"
            class="talos-tablet-head flex items-center pb-1 pt-[max(0.75rem,env(safe-area-inset-top))]"
            :class="harnessCollapsed ? 'flex-col gap-1 px-2' : 'gap-2 px-4'"
        >
            <Button
                type="button"
                size="icon-lg"
                variant="ghost"
                data-testid="talos-tablet-menu"
                class="min-h-touch min-w-touch"
                :aria-label="$t('navigation.openMenu')"
                @click="emit('openMenu')"
            >
                <Menu aria-hidden="true" />
            </Button>
            <!--
              ⭐⭐⭐ 3/9 — avm-03, dal vivo (item 6): questo bottone e "Open menu"
              sopra sembravano "due controlli affiancati senza separazione",
              uno con "un fondo evidenziato permanente, come se fosse premuto".
              Causa verificata via CDP sul device: il `Button` condiviso porta
              di suo `aria-expanded:bg-muted` (per i VERI disclosure trigger,
              es. un menu a tendina) — corretto lì, sbagliato qui: aria-expanded
              descrive se il pannello sessioni e APERTO (stato di navigazione
              che dura, non "ho appena premuto"), e il pannello e aperto per
              DEFAULT — quindi il fondo restava acceso quasi sempre. Il verso
              del chevron (ChevronRight/ChevronLeft, sotto) basta da solo a
              dire lo stato; qui si spegne solo lo sfondo, non l'attributo
              ARIA (resta corretto per l'accessibilita).
            -->
            <Button
                v-if="variant === 'harness'"
                type="button"
                size="icon-lg"
                variant="ghost"
                data-testid="talos-tablet-harness-toggle"
                class="min-h-touch min-w-touch aria-expanded:!bg-transparent"
                :aria-label="$t(harnessCollapsed ? 'accessibility.expandHarnessSessions' : 'accessibility.collapseHarnessSessions')"
                :aria-expanded="String(!harnessCollapsed)"
                @click="tocco(); emit('toggleCollapsed')"
            >
                <ChevronRight v-if="harnessCollapsed" aria-hidden="true" />
                <ChevronLeft v-else aria-hidden="true" />
            </Button>
            <!-- Pad 0.1.53 (foto-0153-linea-r4 29): nel Codice ☰, freccia, marchio, campanella e anello non stavano nei 260 px
                 e l'anello finiva sotto il pannello principale. Il marchio cede: si stringe per primo, e nel Codice si
                 nasconde sotto la larghezza che lo contiene intero (regola in fondo). -->
            <span
                v-if="!harnessCollapsed"
                data-testid="talos-tablet-brand"
                class="talos-orbitron-brand min-w-0 truncate text-sm tracking-[0.2em] text-[var(--talos-text)]"
                :class="{ 'talos-tablet-brand-codice': variant === 'harness' }"
            >TALOS</span>
            <div v-if="!harnessCollapsed" data-testid="talos-tablet-app-actions" class="ml-auto flex shrink-0 items-center"><TalosMobileNotificationBell /><TalosMobileUpdateSignal v-if="talosSegnaleAggiornamento.visibile" />
            <TalosMobileDownloadRing /></div>
        </div>
        <Transition :css="false" @leave="esceElenco">
            <HarnessScreen v-if="variant === 'harness' && !harnessCollapsed" embedded data-talos-elenco-della-barra class="min-h-0 flex-1" />
            <ChatsScreen v-else-if="variant === 'chat'" embedded class="min-h-0 flex-1" @activated="emit('activated')" />
        </Transition>
    </aside>
</template>

<style scoped>
/* La testa misura sé stessa: 17.5rem di contenuto = ☰, freccia, campanella, anello (4 × 3rem), tre passi e «TALOS» (56 px
   sul Pad), con 8 px di scarto. In rem, così segue la scala del testo come i pulsanti. */
.talos-tablet-head { container-type: inline-size; }
@container (max-width: 17.5rem) { .talos-tablet-brand-codice { display: none; } }
</style>
