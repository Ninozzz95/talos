<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { sidebarToastHost } from './sidebarToastHost'
import { talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import { useTalosI18n } from '@/i18n'
import {
    Archive, BookMarked, ChevronRight, Library, ListTodo, MessageSquarePlus, MessageSquareText, Pencil, Telescope, Trash2,
    Check, Code2, Cpu, Laptop, Search, Settings, StickyNote, Stethoscope, Wrench, X,
} from '@lucide/vue'
import { useRoute } from 'vue-router'
import { Button } from '@/components/ui/button'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import TalosMobileDeleteChatDialog from '@/components/shell/TalosMobileDeleteChatDialog.vue'
import { talosChatsClosedText } from '@/lib/chat/chatChiuse'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { type TalosSessionCleanupPlan } from '@/lib/chat/sessionCleanup'
import TalosMobileSpeedDial from '@/components/shell/TalosMobileSpeedDial.vue'
import TalosAccountAvatar from '@/components/talos/TalosAccountAvatar.vue'
import { useTalosAccountStore } from '@/stores/account'
import { useSettingsStore } from '@/stores/settings'
import { TALOS_MOTION_V6_DEFAULTS } from '@/motion-v6/defaults'
import type { TalosLocalChatSession } from '@/repositories/chatRepository'
import type { TalosStatoChat } from '@/lib/chat/statoChat'
import TalosMobileStatoChat, { talosStatoChatParla } from '@/components/chat/TalosMobileStatoChat.vue'
import TalosMobileNovitaChat from '@/components/chat/TalosMobileNovitaChat.vue'
import { talosCaricaNovita, talosChatNuova } from '@/stores/chatNovita'
import { talosStatoDellaChat, type TalosFontiStatoChat } from '@/lib/chat/statoDellaChat'
import { talosDaIntitolare } from '@/stores/chat'
import type { TalosMobileRouteName } from '@/lib/mobileRoutes'
import { talosSidebarSezioneAttiva } from '@/lib/sidebarSection'
import { talosHarnessUiAvailable } from '@/services/harnessUi'
import { talosLightImpact } from '@/services/haptics'
import {
    talosDrawerGestureMove,
    talosDrawerGestureStart,
    talosDrawerShouldOpen,
    talosPrefersReducedMotion,
    talosScalarSpring,
    talosVelocityAt,
    type TalosDrawerGestureState,
    type TalosSpringHandle,
} from '@/composables/useTalosDrawerSpring'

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
const TalosGlobalSearchDialog = defineAsyncComponent(() => import('@/components/shell/TalosGlobalSearchDialog.vue'))
const searchOpen = ref(false)
const searchButton = ref<HTMLButtonElement | null>(null)

/**
 * B10 · Un elenco solo. «Recenti» e «Strumenti» spostano la lettura,
 * senza sostituire le voci o cambiare destinazione.
 *
 * ## Il pannello è un `<dialog>` nativo, come nel mockup
 *
 * `showModal()` lo mette nel top layer con il suo `::backdrop`, rende inerte
 * il resto della pagina e porta il fuoco al primo elemento focalizzabile — tre
 * cose che prima si rifacevano a mano con una libreria (`vaul`). Supportato
 * dalla WebView Android dalla 37 (MDN, «<dialog>: The Dialog element»,
 * https://developer.mozilla.org/docs/Web/HTML/Reference/Elements/dialog, e
 * Chrome for Developers, «dialog element - modals made easy»,
 * https://developer.chrome.com/blog/dialog-element-modals-made-easy — letti
 * l'11/09/2026). ⛔ Dove `showModal` non esiste (jsdom) il pannello si mostra
 * lo stesso con `open`: le prove non devono dipendere dal top layer.
 *
 * ## Cosa NON cambia
 *
 * Il contratto verso l'app — `sessions`, `select`, `rename`, `delete`,
 * `navigate`, `openSettings`, `newChat` — è identico: la sidebar è la stessa
 * porta, con un'altra facciata e un altro modo di aprirsi.
 *
 */
const props = defineProps<{
    open: boolean
    sessions: readonly TalosLocalChatSession[]
    activeSessionId: string | null
    busy: boolean
    creatingSession: boolean
    cleanupPlanFor?: (sessionId: string) => TalosSessionCleanupPlan
    /**
     * ⭐ U-5 (owner, 11/09/2026): sul TABLET la sidebar del mockup e' FISSA —
     * `matchMedia('(max-width: 860px)')` decide il cassetto solo sotto 860 px,
     * sopra il mockup mostra `aside#sidebar` di 14,5 rem sempre visibile, senza
     * ☰. Qui vuol dire: stesso pannello, stesse voci, ma niente `<dialog>`,
     * niente gesto, niente pulsante «chiudi», e `open` non conta. Una sola
     * implementazione per le due forme: e' la stessa `renderNav(mobile)` del
     * mockup.
     */
    fixed?: boolean
    /**
     * ⭐ B3 / F4-B — lo stato di ogni recente («aspetta te», «in corso», …). La barra non
     * conosce il controller: chi la monta passa `(s) => talosStatoDellaChat(controller, s)`
     * (`components/chat/TalosMobileStatoChat.vue`). Assente ⇒ nessuna etichetta, righe come prima.
     */
    statoDi?: (session: TalosLocalChatSession) => TalosStatoChat
    /**
     * ⭐ B3 — le fonti dello stato (il controller): la barra calcola da sé con `talosStatoDellaChat`. Così `App.vue`
     * non tira quella logica nel pacchetto d'avvio (tetto `verify-initial-chunk.mjs`): la barra è già caricata a richiesta.
     */
    fontiStato?: TalosFontiStatoChat
}>()

/** Lo stato che la riga deve DIRE, o `null` quando tace (conclusa, vuota, nessuna fonte). */
function statoCheParla(session: TalosLocalChatSession): TalosStatoChat | null {
    const stato = props.statoDi?.(session) ?? (props.fontiStato ? talosStatoDellaChat(props.fontiStato, session) : undefined)
    return stato && talosStatoChatParla(stato) ? stato : null
}
/** Un id per `aria-describedby`: il nome del pulsante resta «Apri …», lo stato lo descrive. */
function idDelloStato(sessionId: string): string {
    return `talos-sidebar-chat-status-${sessionId}`
}
/*
 * ⭐ A3-84 seconda parte (owner 25/09/2026: nella barra laterale «solo stato e novità») — la pastiglia «nuova
 * risposta» accanto a quella dello stato, e la descrizione del pulsante le cita tutte e due.
 */
function idDellaNovita(sessionId: string): string {
    return `talos-sidebar-chat-new-${sessionId}`
}
function descrizioneDellaRiga(session: TalosLocalChatSession): string | undefined {
    const ids = [
        ...(statoCheParla(session) ? [idDelloStato(session.id)] : []),
        ...(talosChatNuova(session) ? [idDellaNovita(session.id)] : []),
    ]
    return ids.length > 0 ? ids.join(' ') : undefined
}
onMounted(() => { void talosCaricaNovita() })

const emit = defineEmits<{
    'update:open': [open: boolean]
    newChat: []
    select: [sessionId: string]
    rename: [sessionId: string, title: string]
    delete: [sessionId: string, choice: { deleteMedia: boolean }]
    /** B08: «Archivia» dal menu di una recente; il guscio la mette via e la lista la esclude. */
    archive: [sessionId: string]
    navigate: [route: TalosMobileRouteName]
    openSettings: []
    /** B17 (inventario Astra 12/09): il pulsante Account apre la scheda Account, non le Impostazioni generiche. */
    openAccount: []
}>()

const account = useTalosAccountStore()
const impostazioni = useSettingsStore()
/**
 * U-15: il fattore di tempo della molla = cursore «Durata transizioni» /
 * valore di serie del motore (50, `motion-v6/defaults.ts`): 1 alle
 * preferenze di serie, come nel mockup dove `motionDuration` è 100 di serie.
 */
function fattoreDurata(): number {
    const scala = impostazioni.state.motion_v6?.interface?.duration_scale
    const serie = TALOS_MOTION_V6_DEFAULTS.interface.duration_scale
    return typeof scala === 'number' && scala > 0 ? scala / serie : 1
}
const { t, tTesto } = useTalosI18n()
const harnessAvailable = talosHarnessUiAvailable()

/** Le sezioni, nell'ordine del mockup; le voci gated restano gated. */
const sezioni = computed<Array<{ route: TalosMobileRouteName, key: string, icon: typeof Library }>>(() => [
    { route: 'tasks', key: 'navigation.tasks', icon: ListTodo },
    { route: 'context', key: 'navigation.library', icon: Library },
    // U-6 (owner 11/09): «Modelli» in sidebar come nel mockup — sostituisce
    // F2-RED-20 (Laboratorio modelli solo sotto Impostazioni). La schermata
    // resta quella: il hub dei modelli sotto Impostazioni.
    { route: 'settings-models', key: 'navigation.models', icon: Cpu },
    { route: 'research', key: 'navigation.research', icon: Telescope },
    { route: 'memory', key: 'navigation.memory', icon: BookMarked },
    { route: 'notes', key: 'navigation.notes', icon: StickyNote },
    // ⛔ REGRESSIONE del refactor (11/09): copiando le voci del mockup questa
    // era sparita — c'era prima (commit 95db4c4f) e il mockup stesso la tiene
    // (`['/toolforge','wrench','Strumenti']`). Owner 12/09: «come te lo sei
    // potuto dimenticare?». La UI nuova non nasconde funzioni che ci sono.
    { route: 'toolforge', key: 'navigation.toolForge', icon: Wrench },
    ...(harnessAvailable ? [{ route: 'harness' as TalosMobileRouteName, key: 'navigation.harness', icon: Code2 }] : []),
    // R-M3 (owner 20/10/2026: «Computer», come il mockup v5): il PC collegato per il controllo remoto, accanto al Codice.
    { route: 'computer', key: 'navigation.computer', icon: Laptop },
])

/* ------------------------------------------------------------------ pannello */
/** `<dialog>` nel cassetto, `<div>` nella forma fissa: i metodi del dialog si usano solo se ci sono. */
const dialogo = ref<(HTMLElement & Partial<Pick<HTMLDialogElement, 'open' | 'showModal' | 'close'>>) | null>(null)
const toastHost = ref<HTMLElement | null>(null)
const LARGHEZZA_PREDEFINITA = 352 // 22rem: la larghezza del cassetto nel mockup
let larghezza = LARGHEZZA_PREDEFINITA
let offset = -LARGHEZZA_PREDEFINITA
let molla: TalosSpringHandle | null = null
let apertore: Element | null = null
const restoreSidebarFocusOnClose = ref(true)

function larghezzaAttuale(): number {
    const w = dialogo.value?.offsetWidth ?? 0
    larghezza = w > 0 ? w : LARGHEZZA_PREDEFINITA
    return larghezza
}

/** Il dito (o la molla) dipinge: nessun easing CSS, la posizione è un numero. */
function dipingi(x: number): void {
    const d = dialogo.value
    if (!d) return
    offset = Math.max(-larghezza, Math.min(0, x))
    d.style.transform = `translate3d(${offset}px, 0px, 0px)`
    d.style.setProperty('--talos-drawer-backdrop', String(Math.max(0, Math.min(1, 1 + offset / Math.max(1, larghezza)))))
}

function mostra(): void {
    const d = dialogo.value
    if (props.fixed || !d || d.open) return
    apertore = document.activeElement
    if (typeof d.showModal === 'function') d.showModal()
    else d.setAttribute('open', '')
    sidebarToastHost.value = toastHost.value
    aggiornaSezione()
}

function liberaAvvisi(): void {
    if (sidebarToastHost.value === toastHost.value) sidebarToastHost.value = null
}

function nascondi(): void {
    const d = dialogo.value
    if (props.fixed || !d) return
    liberaAvvisi()
    gesto = null
    gestoFinito()
    if (d.open && typeof d.close === 'function') d.close()
    else d.removeAttribute('open')
    d.style.transform = ''
    d.style.removeProperty('--talos-drawer-backdrop')
    const daRiportare = apertore
    apertore = null
    if (restoreSidebarFocusOnClose.value && daRiportare instanceof HTMLElement) daRiportare.focus({ preventScroll: true })
    restoreSidebarFocusOnClose.value = true
}

function assesta(aperto: boolean, velocitaPxPerMs = 0): void {
    molla?.cancel()
    const a = larghezzaAttuale()
    molla = talosScalarSpring(
        offset,
        aperto ? 0 : -a,
        dipingi,
        () => {
            molla = null
            if (aperto) {
                const d = dialogo.value
                if (d) d.style.transform = ''
            } else {
                emit('update:open', false)
            }
        },
        { velocity: velocitaPxPerMs * 1000, reduced: talosPrefersReducedMotion(), timeScale: fattoreDurata() },
    )
}

watch(() => props.open, (aperto) => {
    if (props.fixed) return
    if (aperto) {
        mostra()
        larghezzaAttuale()
        dipingi(-larghezza)
        assesta(true)
    } else {
        molla?.cancel()
        molla = null
        nascondi()
    }
}, { flush: 'post' })

onMounted(() => {
    if (props.open && !props.fixed) {
        mostra()
        larghezzaAttuale()
        dipingi(0)
        const d = dialogo.value
        if (d) d.style.transform = ''
    }
})

onBeforeUnmount(() => {
    liberaAvvisi()
    molla?.cancel()
    molla = null
})

/** Esc dal `<dialog>`: si chiude con la molla, non di colpo. */
function onCancel(event: Event): void {
    event.preventDefault()
    chiudi()
}

/**
 * Un tocco sullo sfondo chiude. Su un `<dialog>` modale il click sul
 * `::backdrop` arriva con `target === dialog`; per distinguerlo da un click
 * dentro il pannello si guarda il rettangolo (mockup `src/app.js:3169`, stesso
 * criterio di Go Make Things, «How to dismiss native HTML dialog elements when
 * the backdrop is clicked», letto l'11/09/2026:
 * https://gomakethings.com/articles/how-to-dismiss-native-html-dialog-elements-when-the-backdrop-is-clicked/).
 * Dopo un trascinamento non si chiude: quel click e' la coda del gesto.
 */
function onClickDialogo(event: MouseEvent): void {
    const d = dialogo.value
    if (props.fixed || !d || event.target !== d || gesto) return
    const r = d.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) chiudi()
}

function chiudi(): void {
    if (props.fixed || !props.open) return
    larghezzaAttuale()
    assesta(false)
}

/* -------------------------------------------------------------------- gesto */
let gesto: TalosDrawerGestureState | null = null
let gestoDaTocco = false

function inizioGesto(pointer: number | null, x: number, y: number, t: number, daTocco: boolean): void {
    if (props.fixed || !props.open) return
    if (gesto && gestoDaTocco && !daTocco) return // il tocco possiede già il gesto
    larghezzaAttuale()
    gesto = talosDrawerGestureStart(pointer, x, y, offset, t)
    gestoDaTocco = daTocco
}

function muoviGesto(x: number, y: number, t: number, daTocco: boolean, event?: Event): void {
    const g = gesto
    if (!g || gestoDaTocco !== daTocco) return
    const agganciato = g.locked
    const esito = talosDrawerGestureMove(g, x, y, t)
    if (esito === 'abandon') { gesto = null; return }
    if (esito === 'ignore') return
    // Un tocco o uno scorrimento verticale lasciano terminare la molla.
    // Solo un trascinamento orizzontale prende il controllo del pannello.
    if (!agganciato) {
        molla?.cancel()
        molla = null
        g.startOffset = offset
        dialogo.value?.setAttribute('data-gesture-active', 'true')
    }
    if (event?.cancelable) event.preventDefault()
    dipingi(g.startOffset + g.dx)
}

function gestoFinito(): void {
    dialogo.value?.removeAttribute('data-gesture-active')
}
function fineGesto(t: number, daTocco: boolean): void {
    const g = gesto
    if (!g || gestoDaTocco !== daTocco) return
    gesto = null
    gestoFinito()
    if (!g.locked) return
    const vx = talosVelocityAt(g.samples, t, 'x')
    assesta(talosDrawerShouldOpen(offset, g.dx, vx, larghezza), vx)
}

/** `pointercancel`/orientamento: si torna alla posizione valida di partenza. */
function annullaGesto(daTocco: boolean): void {
    const g = gesto
    if (!g || gestoDaTocco !== daTocco) return
    gesto = null
    gestoFinito()
    if (g.locked) assesta(g.startOffset >= -larghezza / 2)
}

function onPointerDown(e: PointerEvent): void {
    if (!e.isPrimary || e.button !== 0) return
    if ((e.target as Element | null)?.closest('input,textarea,select,[contenteditable=true],[data-talos-no-drawer-gesture]')) return
    inizioGesto(e.pointerId, e.clientX, e.clientY, e.timeStamp, false)
}
function onPointerMove(e: PointerEvent): void { muoviGesto(e.clientX, e.clientY, e.timeStamp, false, e) }
function onPointerUp(e: PointerEvent): void { fineGesto(e.timeStamp, false) }
function onPointerCancel(): void { annullaGesto(false) }

function onTouchStart(e: TouchEvent): void {
    const tocco = e.touches[0]
    if (!tocco) return
    if ((e.target as Element | null)?.closest('input,textarea,select,[contenteditable=true],[data-talos-no-drawer-gesture]')) return
    // Il tocco ha la precedenza sul pointer: sulla WebView Android un
    // `pointercancel` arriva appena la lista scorre, e non deve buttare il gesto.
    gesto = null
    inizioGesto(null, tocco.clientX, tocco.clientY, e.timeStamp, true)
}
function onTouchMove(e: TouchEvent): void {
    const tocco = e.touches[0]
    if (tocco) muoviGesto(tocco.clientX, tocco.clientY, e.timeStamp, true, e)
}
function onTouchEnd(e: TouchEvent): void {
    const tocco = e.changedTouches[0]
    if (tocco) fineGesto(e.timeStamp, true)
}
function onTouchCancel(): void { annullaGesto(true) }

function onOrientamento(): void {
    if (gesto) annullaGesto(gestoDaTocco)
    if (props.open && !molla) { larghezzaAttuale(); dipingi(0); const d = dialogo.value; if (d) d.style.transform = '' }
}
onMounted(() => window.addEventListener('orientationchange', onOrientamento))
onBeforeUnmount(() => window.removeEventListener('orientationchange', onOrientamento))
/** La voce della sezione in cui ci si trova e' evidenziata: la regola sta in `talosSidebarSezioneAttiva`. */
const rotta = useRoute()
const sezioneAttiva = computed<TalosMobileRouteName | null>(() => talosSidebarSezioneAttiva(String(rotta.name ?? '')))
function attiva(route: TalosMobileRouteName): 'page' | undefined {
    return sezioneAttiva.value === route ? 'page' : undefined
}
/**
 * ⛔ Owner 23/10/2026 sera, dal Pad: nel Codice restava evidenziata l'ultima chat e sembrava quella aperta. La riga dei Recenti è
 * evidenziata SOLO se quella conversazione è sullo schermo, cioè nella sezione Chat (mobile e desktop, revisione del Desktop).
 */
function rigaAperta(id: string): 'page' | undefined {
    // la rotta della conversazione, non la sezione: sulla lista `chats` la chat non è sullo schermo (vc165, 23/10)
    return rotta.name === 'chat' && id === props.activeSessionId ? 'page' : undefined
}

/** Le ultime sei, come nel mockup (`recent.slice(0,6)`): l'elenco intero sta in «Chat». */
const RECENTI_MASSIME = 6
const recenti = computed(() => props.sessions.slice(0, RECENTI_MASSIME))

const idElenco = useId()
const elenco = ref<HTMLElement | null>(null)
const gruppoRecenti = ref<HTMLElement | null>(null)
const gruppoStrumenti = ref<HTMLElement | null>(null)
const strumentiInVista = ref(false)

function aggiornaSezione(): void {
    const lista = elenco.value
    const strumenti = gruppoStrumenti.value
    if (!lista || !strumenti || lista.scrollHeight <= lista.clientHeight + 1) return
    // Se le ultime voci non riempiono la finestra, il gruppo non può salire fino al bordo.
    const fondo = lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 1
    strumentiInVista.value = lista.scrollTop > 1 && (fondo || lista.scrollTop >= strumenti.offsetTop - lista.clientHeight * 0.38)
}

function vaiAlGruppo(strumenti: boolean, event: MouseEvent): void {
    const lista = elenco.value
    const gruppo = strumenti ? gruppoStrumenti.value : gruppoRecenti.value
    if (!lista || !gruppo) return
    // Con Invio o Spazio il prossimo Tab deve raggiungere la prima voce del gruppo.
    if (event.detail === 0) gruppo.focus({ preventScroll: true })
    if (lista.scrollHeight <= lista.clientHeight + 1) {
        strumentiInVista.value = strumenti
        return
    }
    lista.scrollTo({ top: strumenti ? gruppo.offsetTop : 0, behavior: talosPrefersReducedMotion() ? 'instant' : 'smooth' })
}

// Ricontrolla il punto di lettura dopo rotazione, ridimensionamento del tablet
// o variazioni di altezza di una chat (titolo, stato, archivio).
let osservatore: ResizeObserver | undefined
onMounted(() => {
    if (typeof ResizeObserver === 'undefined') return
    osservatore = new ResizeObserver(aggiornaSezione)
    for (const nodo of [elenco.value, gruppoRecenti.value, gruppoStrumenti.value]) {
        if (nodo) osservatore.observe(nodo)
    }
})
onBeforeUnmount(() => osservatore?.disconnect())

const azioniDiRiga = computed<TalosRowAction[]>(() => [
    { id: 'open', icon: MessageSquareText, label: t('common.open'), testId: 'talos-sidebar-chat-open' },
    { id: 'rename', icon: Pencil, label: t('common.rename'), testId: 'talos-sidebar-chat-rename' },
    { id: 'archive', icon: Archive, label: t('chats.archive'), testId: 'talos-sidebar-chat-archive' },
    { id: 'delete', icon: Trash2, label: t('common.delete'), danger: true, testId: 'talos-sidebar-chat-delete' },
])
function azioneDiRiga(session: TalosLocalChatSession, id: string): void {
    if (id === 'open') emit('select', session.id)
    else if (id === 'rename') void openRename(session)
    else if (id === 'archive') emit('archive', session.id)
    else if (id === 'delete') openDelete(session)
}

/*
 * Pressione lunga e tasto destro su una chat recente aprono LO STESSO menu
 * del bottone «⋯» (owner 12/09: «alcune cose non funzionano, tipo press
 * sulle chat recenti»). I numeri sono quelli del mockup, righe 3943-3958 e
 * 4128: il menu scatta a 430 ms se il dito non si e' mosso piu' di 7 px, un
 * impulso aptico dice che e' scattato, e il click che segue il rilascio
 * viene inghiottito per 650 ms — altrimenti aprirebbe la chat sotto il
 * menu appena aperto. Il tasto destro (mouse sul tablet, harness sul PC)
 * apre subito, senza timer.
 */
const PRESSIONE_LUNGA_MS = 430
const PRESSIONE_TOLLERANZA_PX = 7
const CLICK_INGHIOTTITO_MS = 650
type MenuDiRiga = { show: (index?: number) => Promise<void>, close: () => void }
const menuDelleRecenti = new Map<string, MenuDiRiga>()
function registraMenu(id: string, istanza: unknown): void {
    if (istanza && typeof (istanza as MenuDiRiga).show === 'function') menuDelleRecenti.set(id, istanza as MenuDiRiga)
    else menuDelleRecenti.delete(id)
}
let pressione: { id: string, x: number, y: number, timer: ReturnType<typeof setTimeout> } | null = null
let clickInghiottitoFinoA = 0
/** La riga il cui click va inghiottito: SOLO quella premuta (rapporto Astra 12/09, cura C). */
let rigaInghiottita: string | null = null
function apriMenuDellaRecente(id: string): void {
    clickInghiottitoFinoA = performance.now() + CLICK_INGHIOTTITO_MS
    rigaInghiottita = id
    void talosLightImpact()
    void menuDelleRecenti.get(id)?.show()
}
function onPressioneInizio(id: string, event: PointerEvent): void {
    onda.onPointerDown(event)
    if (event.isPrimary === false || event.button !== 0) return
    annullaPressione()
    pressione = {
        id, x: event.clientX, y: event.clientY,
        timer: setTimeout(() => { pressione = null; apriMenuDellaRecente(id) }, PRESSIONE_LUNGA_MS),
    }
}
function onPressioneMossa(event: PointerEvent): void {
    if (!pressione) return
    if (Math.abs(event.clientX - pressione.x) > PRESSIONE_TOLLERANZA_PX || Math.abs(event.clientY - pressione.y) > PRESSIONE_TOLLERANZA_PX) annullaPressione()
}
function annullaPressione(): void {
    if (!pressione) return
    clearTimeout(pressione.timer)
    pressione = null
}
function onTastoDestro(id: string): void {
    annullaPressione()
    apriMenuDellaRecente(id)
}
function inghiottiClickDopoPressione(event: MouseEvent): void {
    if (performance.now() >= clickInghiottitoFinoA) return
    // Solo il click nato dal dito che ha tenuto premuto QUELLA riga: la voce
    // del menu appena aperto, un'altra riga, un controllo fuori dalla sidebar
    // (p.es. «Ascolta» sotto un messaggio) devono rispondere.
    const riga = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-chat-id]') : null
    if (!riga || riga.dataset.chatId !== rigaInghiottita) return
    if (event.target instanceof Element && event.target.closest('[data-testid="talos-row-actions-menu"]')) return
    event.preventDefault()
    event.stopImmediatePropagation()
    clickInghiottitoFinoA = 0
    rigaInghiottita = null
}
onMounted(() => document.addEventListener('click', inghiottiClickDopoPressione, true))
onBeforeUnmount(() => { document.removeEventListener('click', inghiottiClickDopoPressione, true); annullaPressione() })

/* ----------------------------------------------------------- voci e dialoghi */
function suppressSidebarFocusRestore(): void {
    restoreSidebarFocusOnClose.value = false
}
async function openSearch(): Promise<void> {
    // A body-teleported sheet cannot sit above a native modal dialog's top layer.
    // Close that layer first, then let the shared sheet establish its own modality.
    molla?.cancel()
    molla = null
    nascondi()
    emit('update:open', false)
    await nextTick()
    searchOpen.value = true
}
async function closeSearch(opened = false): Promise<void> {
    searchOpen.value = false
    if (opened) return
    if (!props.fixed) emit('update:open', true)
    await nextTick()
    searchButton.value?.focus({ preventScroll: true })
}
function vaiA(route: TalosMobileRouteName): void {
    suppressSidebarFocusRestore()
    emit('navigate', route)
}
/*
 * Il pulsante dei download porta a «I miei modelli» da solo (TalosMobileDownloadRing.vue goToMine). Il cassetto è un
 * <dialog> modale: lasciato aperto, la pagina che il tocco apre gli resta sotto e il tocco sembra non fare niente.
 * Si chiude come per ogni altra destinazione del menu (App.vue sidebarNavigate).
 */
function chiudiPerIDownload(): void {
    if (props.fixed) return
    suppressSidebarFocusRestore()
    emit('update:open', false)
}
/**
 * ⛔ Foto del Pad, 13/09: una chat nuova con una bozza entrava in cronologia come
 * «New chat» — il gettone inglese salvato nel database, mostrato com'era. Le altre
 * superfici (ChatsScreen, «Riprendi da qui», ricerca) passano gia' da
 * `talosDaIntitolare`: la sidebar no, e finche' le chat vuote non comparivano
 * nessuno l'aveva visto.
 */
function sessionTitle(session: TalosLocalChatSession): string {
    return talosDaIntitolare(session.title) ? t('chat.newChat') : session.title
}

const renameTarget = ref<TalosLocalChatSession | null>(null)
const renameValue = ref('')
const renameInput = ref<HTMLInputElement | null>(null)
const deleteTarget = ref<TalosLocalChatSession | null>(null)

async function openRename(session: TalosLocalChatSession): Promise<void> {
    suppressSidebarFocusRestore()
    emit('update:open', false)
    renameTarget.value = session
    renameValue.value = session.title
    await nextTick()
    renameInput.value?.select()
}
function submitRename(): void {
    const target = renameTarget.value
    const title = renameValue.value.trim()
    if (!target || !title || props.busy) return
    emit('rename', target.id, title)
    renameTarget.value = null
    renameValue.value = ''
}
function openDelete(session: TalosLocalChatSession): void {
    suppressSidebarFocusRestore()
    emit('update:open', false)
    deleteTarget.value = session
}
function confirmDelete(choice: { deleteMedia: boolean }): void {
    if (!deleteTarget.value) return
    emit('delete', deleteTarget.value.id, choice)
}
const deletePlan = computed<TalosSessionCleanupPlan>(() => (
    deleteTarget.value && props.cleanupPlanFor
        ? props.cleanupPlanFor(deleteTarget.value.id)
        : { documents: [], sources: [] }
))

/**
 * U-14 — le righe della sidebar rispondono al tocco.
 *
 * Nel mockup `.nav-row` e `.recent-row` sono nominate due volte: nell'elenco
 * delle pressioni LEGGERE (`app.js:2205`, scala 0,992 e non 0,965) e in quello
 * dei bersagli dell'onda (`app.js:2210`). Sono righe larghe quanto il cassetto:
 * con la pressione dei bottoni piccoli sembrerebbero cedere.
 *
 * ⛔ L'onda non tocca il gesto del cassetto. Appende uno `<span>` e basta: non
 * cattura il puntatore, non chiama `preventDefault`, non ferma la
 * propagazione — il `pointerdown` in fase di cattura sull'`<aside>` continua a
 * vedere lo stesso evento. È lo stesso ordine del mockup, dove `pointerDown`
 * disegna l'onda e poi decide il gesto.
 */
const onda = useTalosTouchWave()
</script>

<template>
    <!-- U-5: un solo pannello, due contenitori. Sul telefono un <dialog> nel top
         layer (teleportato in body); sul tablet un contenitore in linea, fisso,
         nella colonna sinistra della vista divisa — come `aside#sidebar` del
         mockup sopra 860 px. -->
    <Teleport to="body" :disabled="props.fixed">
        <component
            :is="props.fixed ? 'div' : 'dialog'"
            ref="dialogo"
            data-testid="talos-mobile-sidebar"
            class="talos-drawer"
            :class="props.fixed ? 'sidebar-fixed' : 'z-[var(--talos-z-global-navigation)]'"
            :data-fixed="props.fixed ? 'true' : undefined"
            :aria-label="$t('navigation.primary')"
            @cancel="onCancel"
            @click="onClickDialogo"
        >
            <aside
                data-testid="talos-sidebar-swipe-surface"
                class="sidebar"
                :aria-label="$t('navigation.primary')"
                @pointerdown.capture="onPointerDown"
                @pointermove.capture="onPointerMove"
                @pointerup.capture="onPointerUp"
                @pointercancel.capture="onPointerCancel"
                @touchstart.capture.passive="onTouchStart"
                @touchmove.capture="onTouchMove"
                @touchend.capture="onTouchEnd"
                @touchcancel.capture="onTouchCancel"
            >
                <!-- Il marchio VERO di TALOS al posto del segnaposto del mockup (owner
                     11/09: «fai molta attenzione a sostituire i loghi mockup»), la
                     parola in Orbitron come in tutta l'app, e le sole due azioni
                     affiancate che il mockup prevede: «+» e chiudi. -->
                <div class="brand">
                    <span class="talos-short-logo brand-mark" aria-hidden="true"><span class="talos-short-logo-mark"></span></span>
                    <span class="brand-name talos-orbitron-brand">TALOS</span>
                    <TalosMobileSpeedDial
                        icon-only
                        :creating-chat="props.creatingSession"
                        @started="emit('update:open', false)"
                        @chat="emit('newChat')"
                    />
                    <Button v-if="!props.fixed" type="button" size="icon-lg" variant="ghost" class="min-h-touch min-w-touch" :aria-label="$t('navigation.closeMenu')" @click="chiudi">
                        <X aria-hidden="true" />
                    </Button>
                </div>

                <button ref="searchButton" type="button" class="nav-search" aria-haspopup="dialog" :aria-expanded="searchOpen" @click="openSearch">
                    <Search class="icon" aria-hidden="true" />
                    <span>{{ $t('shell.searchTalos') }}</span>
                </button>

                <div class="section-jumps" role="group" :aria-label="$t('navigation.primary')">
                    <button
                        type="button" class="min-h-touch" data-testid="talos-sidebar-jump-recent"
                        :aria-pressed="!strumentiInVista" :aria-controls="idElenco + '-recent'"
                        @click="vaiAlGruppo(false, $event)"
                    >{{ $t('shell.recents') }}</button>
                    <button
                        type="button" class="min-h-touch" data-testid="talos-sidebar-jump-tools"
                        :aria-pressed="strumentiInVista" :aria-controls="idElenco + '-tools'"
                        @click="vaiAlGruppo(true, $event)"
                    >{{ $t('shell.tools') }}</button>
                </div>

                <div
                    ref="elenco" data-testid="talos-sidebar-scroll-surface"
                    class="sidebar-scroll min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain"
                    @scroll.passive="aggiornaSezione"
                >
                    <section
                        :id="idElenco + '-recent'" ref="gruppoRecenti" tabindex="-1"
                        data-testid="talos-sidebar-recents" class="nav-section" :aria-label="$t('shell.recentChats')"
                    >
                        <div v-if="!props.sessions.length" class="nav-empty">
                            <p>{{ talosChatsClosedText(props.fontiStato?.chat.state.persistenceError, t) ?? $t('shell.noChats') }}</p>
                            <button
                                v-if="!talosIsEphemeralSessionId(props.activeSessionId ?? '')"
                                type="button" class="nav-row min-h-touch" data-testid="talos-sidebar-empty-new"
                                :disabled="props.creatingSession" @click="emit('newChat')"
                            >
                                <MessageSquarePlus class="icon" aria-hidden="true" />
                                {{ $t('chat.newChat') }}
                            </button>
                        </div>
                        <ul v-else :aria-label="$t('shell.chatHistory')">
                            <li
                                v-for="session in recenti"
                                :key="session.id"
                                class="recent-line"
                                :data-chat-id="session.id"
                                @contextmenu.prevent="onTastoDestro(session.id)"
                            >
                                <button
                                    type="button"
                                    class="recent-row talos-pressable talos-pressable-row talos-wave-host"
                                    :aria-label="tTesto('chat.openNamed', { title: sessionTitle(session) })"
                                    :aria-current="rigaAperta(session.id)"
                                    :aria-describedby="descrizioneDellaRiga(session)"
                                    @pointerdown="onPressioneInizio(session.id, $event)"
                                    @pointermove="onPressioneMossa"
                                    @pointerup="annullaPressione"
                                    @pointercancel="annullaPressione"
                                    @pointerleave="annullaPressione"
                                    @click="emit('select', session.id)"
                                >
                                    <span class="recent-title line-clamp-2">{{ sessionTitle(session) }}</span>
                                    <span class="recent-meta">
                                        <span v-if="session.has_draft && session.has_messages === false" class="recent-draft" data-testid="talos-chat-draft-marker">
                                            <Pencil class="size-3" aria-hidden="true" />{{ $t('chat.draftMarker') }}
                                        </span>
                                        <TalosMobileStatoChat
                                            v-if="statoCheParla(session)"
                                            :id="idDelloStato(session.id)"
                                            :stato="statoCheParla(session)!"
                                            forma="riga"
                                        />
                                        <TalosMobileNovitaChat
                                            v-if="talosChatNuova(session)"
                                            :id="idDellaNovita(session.id)"
                                            forma="riga"
                                        />
                                    </span>
                                </button>
                                <div class="recent-menu">
                                    <TalosRowActions
                                        :ref="(istanza) => registraMenu(session.id, istanza)"
                                        :teleport-to="dialogo ?? 'body'"
                                        :test-id="`talos-sidebar-chat-menu-${session.id}`"
                                        :label="tTesto('chats.actionsFor', { title: sessionTitle(session) })"
                                        :titolo="sessionTitle(session)"
                                        :items="azioniDiRiga"
                                        @select="(id: string) => azioneDiRiga(session, id)"
                                    />
                                </div>
                            </li>
                        </ul>
                        <button
                            type="button"
                            data-testid="talos-sidebar-chats-entry"
                            class="nav-row talos-pressable talos-pressable-row talos-wave-host"
                            :aria-label="$t('shell.openItem', { item: $t('shell.allChats') })"
                            :aria-current="attiva('chats')"
                            @pointerdown="onda.onPointerDown"
                            @click="vaiA('chats')"
                        >
                            <MessageSquareText class="icon" aria-hidden="true" />
                            <span>{{ $t('shell.allChats') }}</span>
                            <span class="count">{{ props.sessions.length }}</span>
                            <ChevronRight class="icon more" aria-hidden="true" />
                        </button>
                    </section>

                    <nav
                        :id="idElenco + '-tools'" ref="gruppoStrumenti" tabindex="-1"
                        data-testid="talos-sidebar-tools" class="nav" :aria-label="$t('shell.tools')"
                    >
                        <div class="nav-section-head" aria-hidden="true">{{ $t('shell.tools') }}</div>
                        <button
                            v-for="voce in sezioni"
                            :key="voce.route"
                            type="button"
                            class="nav-row talos-pressable talos-pressable-row talos-wave-host"
                            :aria-label="$t('shell.openItem', { item: $t(voce.key) })"
                            :aria-current="attiva(voce.route)"
                            @pointerdown="onda.onPointerDown"
                            @click="vaiA(voce.route)"
                        >
                            <component :is="voce.icon" class="icon" aria-hidden="true" />
                            <span>{{ $t(voce.key) }}</span>
                        </button>
                    </nav>

                    <!-- D-F1-1 (owner 12/09): Diagnostica e Impostazioni scorrono col
                         resto — fisse in fondo lasciavano UNA recente visibile su tre. -->
                    <div class="nav-fixed">
                    <button type="button" class="nav-row" :aria-label="$t('shell.openItem', { item: $t('navigation.doctor') })" :aria-current="attiva('doctor')" @click="vaiA('doctor')">
                        <Stethoscope class="icon" aria-hidden="true" />
                        <span>{{ $t('navigation.doctor') }}</span>
                    </button>
                    <button type="button" class="nav-row" :aria-label="$t('shell.openSettings')" @click="suppressSidebarFocusRestore(); emit('openSettings')">
                        <Settings class="icon" aria-hidden="true" />
                        <span>{{ $t('navigation.settings') }}</span>
                    </button>
                    </div>
                </div>

                <div v-if="!props.fixed" ref="toastHost" class="drawer-toasts" />
                <div data-testid="talos-sidebar-settings" class="sidebar-foot">
                    <button type="button" class="account-button" :aria-label="$t('navigation.account')" @click="suppressSidebarFocusRestore(); emit('openAccount')">
                        <TalosAccountAvatar size="sm" />
                        <span class="account-copy">
                            <span class="account-name">{{ account.state.display_name || $t('navigation.account') }}</span>
                            <small v-if="account.state.display_name">{{ $t('navigation.account') }}</small>
                        </span>
                    </button>
                    <TalosMobileNotificationBell /><TalosMobileUpdateSignal v-if="talosSegnaleAggiornamento.visibile" />
                    <TalosMobileDownloadRing @click="chiudiPerIDownload" />
                </div>
            </aside>
        </component>
    </Teleport>

    <TalosMobileConfirmDialog
        v-if="renameTarget !== null"
        :title="$t('chat.renameChat')"
        :description="$t('chat.renameDescription')"
        @close="renameTarget = null"
    >
        <input
            ref="renameInput"
            v-model="renameValue"
            :aria-label="$t('chat.chatName')"
            class="min-h-touch w-full rounded-md border border-[var(--talos-border)] bg-[var(--talos-input,var(--talos-background))] px-3 text-sm text-[var(--talos-text)] outline-none focus:border-[var(--talos-accent)]"
            @keydown.enter.prevent="submitRename"
        >
        <template #footer>
            <Button type="button" variant="ghost" @click="renameTarget = null"><X class="size-4" aria-hidden="true" /> {{ $t('common.cancel') }}</Button>
            <Button type="button" data-testid="talos-session-rename-submit" :disabled="!renameValue.trim() || props.busy" @click="submitRename">
                <Check class="size-4" aria-hidden="true" /> {{ $t('common.save') }}
            </Button>
        </template>
    </TalosMobileConfirmDialog>

    <TalosGlobalSearchDialog v-if="searchOpen" @close="closeSearch" />
    <TalosMobileDeleteChatDialog
        v-if="deleteTarget !== null"
        :title="deleteTarget ? sessionTitle(deleteTarget) : ''"
        :plan="deletePlan"
        :busy="props.busy"
        @close="deleteTarget = null"
        @confirm="confirmDelete"
    />
</template>

<style scoped>
/* Geometria del cassetto e stile della sidebar: `components.css` e
   `gesture-refinement.css` del mockup, sui nostri token — nessuna tinta nuova. */
.talos-drawer {
    position: fixed;
    inset: 0 auto 0 0;
    margin: 0;
    padding: 0;
    width: 22rem;
    max-width: calc(100vw - 36px);
    height: 100dvh;
    max-height: 100dvh;
    border: 0;
    border-right: 1px solid var(--talos-border);
    border-radius: 0 1.5rem 1.5rem 0;
    background: var(--talos-sidebar);
    color: var(--talos-text);
    z-index: var(--talos-z-global-navigation);
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-user-select: none;
}
.talos-drawer::backdrop {
    background: rgba(0, 0, 0, 0.54);
    opacity: var(--talos-drawer-backdrop, 1);
    transition: none;
}
.sidebar {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    --link: color-mix(in srgb, var(--talos-accent) 36%, var(--talos-text));
    --secondary: color-mix(in srgb, var(--talos-muted) 73%, var(--talos-text));
    --gutter: 0.5rem;
    padding: max(0.5rem, env(safe-area-inset-top)) 0.625rem max(0.3125rem, env(safe-area-inset-bottom));
    background: color-mix(in srgb, var(--talos-sidebar) 97%, var(--talos-text));
    border-radius: inherit;
    container: sidebar / inline-size;
}
:global([data-theme-mode="dark"] .talos-drawer .sidebar) {
    --link: color-mix(in srgb, var(--talos-accent) 60%, var(--talos-text));
}
.brand {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-height: var(--talos-touch-target);
}
.sidebar-fixed .brand { padding-inline-end: var(--gutter); }
.brand-mark.talos-short-logo { width: 2rem; height: 2rem; color: var(--link); }
.brand-name { flex: 1; min-width: 0; font-size: var(--text-base); letter-spacing: 0.065em; }
.nav-search {
    display: flex;
    align-items: center;
    gap: var(--talos-space-control);
    min-height: var(--talos-touch-target);
    margin: 0.625rem var(--gutter) 0.375rem;
    padding: 0.5rem 0.875rem;
    border: 1px solid var(--talos-border);
    border-radius: var(--talos-radius-control);
    background: color-mix(in srgb, var(--talos-text) 6%, transparent);
    color: var(--secondary);
    font-size: var(--text-sm);
    text-align: left;
}
.section-jumps {
    display: flex;
    position: relative;
    margin-inline: var(--gutter);
    border-bottom: 1px solid var(--talos-border);
}
.section-jumps button {
    flex: 1;
    color: var(--secondary);
    font-size: var(--text-sm);
    font-weight: 600;
    overflow-wrap: anywhere;
}
.section-jumps button[aria-pressed="true"] { color: var(--talos-text); }
.section-jumps::after {
    content: '';
    position: absolute;
    bottom: -1px;
    width: 50%;
    height: 2px;
    background: var(--link);
    transition: transform 200ms ease-out;
}
.section-jumps:has(button:last-child[aria-pressed="true"])::after { transform: translateX(100%); }
/* U-5 — la forma FISSA del tablet: `aside#sidebar` del mockup sopra 860 px,
   `--mockup-sidebar-width: 14.5rem`, bordo a destra, nella colonna della vista
   divisa (niente `position: fixed`, niente z-index di navigazione globale). */
.talos-drawer.sidebar-fixed {
    position: relative;
    border-radius: 0;
    inset: auto;
    /* 12/09: la larghezza la decide la shell (trascinamento del bordo), 14,5 rem finche' non la si tocca. */
    width: var(--talos-tablet-chat-sidebar-width, 14.5rem);
    max-width: var(--talos-tablet-chat-sidebar-width, 14.5rem);
    flex: none;
    height: 100%;
    max-height: none;
    z-index: auto;
    transform: none !important;
}
/* `will-change` solo mentre il dito comanda (vedi `muoviGesto`); durante la molla il transform inline basta. */
.talos-drawer[data-gesture-active] { will-change: transform; }
.sidebar-scroll {
    position: relative;
    scrollbar-width: thin;
    scrollbar-color: var(--talos-border-strong) transparent;
    padding-block: 0.5rem;
}
.nav { border-top: 1px solid var(--talos-border); padding-top: var(--talos-space-inline); }
.nav-row, .recent-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--talos-space-control);
    width: 100%;
    min-height: var(--talos-touch-target);
    padding: 0.625rem 0.875rem;
    border-radius: var(--talos-radius-control);
    text-align: left;
    font-size: var(--text-sm);
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: var(--talos-text);
}
.nav-row:hover, .recent-row:hover, .account-button:hover { background: var(--talos-active); }
.nav-row[aria-current="page"] { background: var(--talos-active); }
.nav-row[aria-current="page"] .icon, .nav-section .nav-row .icon { color: var(--link); }
.nav-row .icon, .nav-search .icon { width: var(--talos-icon-size); height: var(--talos-icon-size); flex: none; }
.nav-row .count {
    margin-left: auto;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--secondary);
}
.nav-row .more { width: 1rem; }
.nav-section { margin-bottom: var(--talos-space-inline); }
.nav-section-head {
    display: flex;
    align-items: center;
    min-height: 2rem;
    padding-inline: var(--talos-space-control);
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--secondary);
}
.nav-empty { padding-top: var(--talos-space-inline); font-size: var(--text-sm); color: var(--secondary); }
.nav-empty p { padding-inline: var(--talos-space-control); }
.nav-section ul { list-style: none; margin: 0; padding: 0; }
.recent-line { position: relative; margin-bottom: 0.125rem; }
.recent-row {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 0.3125rem;
    padding-right: calc(var(--talos-touch-target) + 0.5rem);
    font-weight: 500;
}
.recent-row[aria-current="page"] {
    background: color-mix(in srgb, var(--talos-accent) 14%, transparent);
    color: var(--link);
    font-weight: 600;
}
.recent-row[aria-current="page"]::before {
    content: '';
    position: absolute;
    left: 0;
    height: 1.125rem;
    width: 3px;
    background: currentColor;
    border-radius: 0 1rem 1rem 0;
}
.recent-title { width: 100%; white-space: normal; overflow-wrap: anywhere; }
.recent-meta { display: flex; flex-wrap: wrap; gap: 0.25rem 0.5rem; max-width: 100%; color: var(--secondary); }
.recent-meta:empty { display: none; }
.recent-draft { display: inline-flex; gap: 0.25rem; align-items: center; font-size: var(--text-xs); }
.recent-meta :deep([data-testid="talos-chat-status"]),
.recent-meta :deep([data-testid="talos-chat-new"]) {
    white-space: normal;
    max-width: 100%;
    color: var(--secondary);
    line-height: 1.25;
}
.recent-meta :deep([data-testid="talos-chat-new"]),
.recent-meta :deep([data-tone="attenzione"]) { color: var(--link); }
.recent-menu { position: absolute; right: 0.25rem; top: 50%; transform: translateY(-50%); z-index: 1; }
.nav-fixed { border-top: 1px solid var(--talos-border); margin-top: 0.5rem; padding-top: 0.5rem; }
.drawer-toasts { overflow-y: auto; max-height: 28%; }
.sidebar-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin-inline: var(--gutter);
    padding-top: 0.375rem;
    border-top: 1px solid var(--talos-border);
}
.account-button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex: 1 1 7.5rem;
    min-width: 0;
    min-height: var(--talos-touch-target);
    border-radius: var(--talos-radius-control);
    text-align: left;
}
.account-copy { display: flex; flex-direction: column; min-width: 0; flex: 1; overflow-wrap: anywhere; }
.account-name { max-height: 3.75em; overflow-y: auto; font-size: var(--text-sm); line-height: 1.25; font-weight: 600; }
.account-copy small { font-size: var(--text-xs); color: var(--secondary); }
@container sidebar (max-width: 18rem) {
    .sidebar-foot, .section-jumps, .nav-search { margin-inline: 0; }
    .brand { gap: 0.125rem; }
    .sidebar-fixed .brand { padding-inline-end: 0; }
    .brand-name { font-size: var(--text-sm); }
    .brand-mark.talos-short-logo { width: 1.625rem; height: 1.625rem; }
    .nav-row, .recent-row { padding-left: 0.5rem; }
    .nav-row { gap: 0.5rem; padding-right: 0.5rem; }
    .nav-row .more { display: none; }
}
@media (max-width: 520px) {
    .talos-drawer { width: calc(100vw - 36px); max-width: 22rem; }
}
@media (max-height: 520px) {
    .nav-search { margin-block: 0.25rem 0; }
    .sidebar-foot { padding-top: 0; }
    .account-copy small { display: none; }
    .sidebar-scroll { padding-block: 0; }
}
@media (max-height: 400px) and (min-width: 480px) {
    .talos-drawer:not(.sidebar-fixed) { width: min(28rem, 100vw - 36px); }
    .sidebar {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-template-rows: auto auto minmax(0, 1fr) auto auto;
    }
    .brand-name { font-size: var(--text-xs); }
    .nav-search { padding-inline: 0.5rem; }
    .section-jumps, .sidebar-scroll, .drawer-toasts, .sidebar-foot { grid-column: 1 / -1; }
    .drawer-toasts { max-height: 24dvh; }
}
/* With very little height the entire panel must remain reachable. */
@media (max-height: 300px), (max-width: 479px) and (max-height: 400px) {
    .sidebar { display: flex; overflow-y: auto; overscroll-behavior: contain; }
    .sidebar-scroll { flex: none; min-height: 10rem; max-height: 80dvh; }
}
@media (prefers-reduced-motion: reduce) {
    .section-jumps::after, .talos-drawer::backdrop { transition: none; }
}
</style>
