<script setup lang="ts">
/**
 * F3-T3 (owner #12, "Claude pattern") — dedicated chat-list page.
 * F5.1 (owner directive): row actions live in a TAP-AND-HOLD dropdown menu
 * (replaces the swipe tray — "vedo sia molto meglio"): Open, Rename,
 * Archive/Unarchive, Delete. Manual drag-reorder is deferred to an explicit
 * mode (the sort_index model stays).
 */
import TalosThemedCheckbox from '@/components/talos/ui/TalosThemedCheckbox.vue'
import TalosMobileElencoTesta from '@/components/talos/ui/TalosMobileElencoTesta.vue'
import { computed, nextTick, onMounted, ref, unref, watch } from 'vue'
import { useRouter } from 'vue-router'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import { useTalosI18n } from '@/i18n'
import { Archive, ArchiveRestore, Check, CheckSquare, ChevronDown, FileText, LoaderCircle, MessageSquare, Paperclip, Pencil, Trash2, X } from '@lucide/vue'
import TalosMobileNovitaChat from '@/components/chat/TalosMobileNovitaChat.vue'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'
import { talosChatsClosedText } from '@/lib/chat/chatChiuse'
import { talosCaricaNovita, talosChatNuova } from '@/stores/chatNovita'
import { Button } from '@/components/ui/button'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import TalosMobileDeleteChatDialog from '@/components/shell/TalosMobileDeleteChatDialog.vue'
import { useTalosBulkSelection } from '@/composables/useTalosBulkSelection'
import {
    planTalosSessionCleanupFor,
    talosCleanupCount,
    type TalosSessionCleanupPlan,
} from '@/lib/chat/sessionCleanup'
import TalosMobileStationOptionsSheet from '@/components/talos/ui/TalosMobileStationOptionsSheet.vue'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import { useRitornoElencoChat } from '@/composables/useRitornoElencoChat'
import { talosShortModelLabel } from '@/lib/models/modelLabel'
import {
    TALOS_FACETTE_CHAT_NESSUNA,
    TALOS_FILTRI_STATO_CHAT,
    talosFacetteAttive,
    talosModelloDellaChat,
    talosNomeCortoModello,
    talosOrdinaChat,
    talosPassaFacette,
    talosSessioniConDocumentiGenerati,
    talosStatoNelFiltro,
    type TalosContenutoChat,
    type TalosFacetteChat,
    type TalosFiltroStatoChat,
    type TalosOrdineChat,
    type TalosPeriodoChat,
} from '@/lib/chat/filtriElencoChat'
import TalosMobileStatoChat, {
    TALOS_STATO_CHAT_CHIAVE,
    talosStatoChatParla,
    talosStatoDellaChat,
} from '@/components/chat/TalosMobileStatoChat.vue'
import type { TalosStatoChat } from '@/lib/chat/statoChat'
import type { TalosLocalChatSession } from '@/repositories/chatRepository'
import { useChatController } from '@/stores/chatController'
import { talosDaIntitolare } from '@/stores/chat'
import { archivedChatSessions, isArchivedChatSession, orderChatSessions } from '@/lib/chatListGestures'
import { talosRelativeTime } from '@/lib/relativeTime'
import { talosChatDateBuckets } from '@/lib/chat/chatDateBuckets'
import { chatRowBucketTitle, chatRowWhenInBucket } from '@/lib/chat/chatRowTime'
import { talosLightImpact } from '@/services/haptics'
import { TALOS_DANGER_ACTION_CLASS } from '@/lib/dangerAction'
import { matchesTalosLibrarySearchFields, normalizeTalosLibrarySearchText } from '@/lib/librarySearchText'
import { useTalosMessageSearch } from '@/composables/useTalosMessageSearch'
import { useTalosTemporaryExit } from '@/composables/useTalosTemporaryExit'
import { useTalosMobileToasts } from '@/stores/toasts'

// F6 — embedded mode: the tablet split view mounts this screen as the
// persistent left panel. Selection then must NOT navigate (the chat already
// lives on the right); `activated` lets the shell dismiss an open station
// sheet instead.
const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const emit = defineEmits<{ activated: [] }>()

const router = useRouter()
const { t, tTesto, locale } = useTalosI18n()
const controller = useChatController()
const requestExit = useTalosTemporaryExit()
const toasts = useTalosMobileToasts()

const query = ref('')
const messageSearch = useTalosMessageSearch(query, (term, options) => controller.searchMessages(term, options),
    () => controller.chat.history.map((session) => `${session.id}:${session.updated_at}`).join('|'))
function matchesSession(session: { id: string; title: string }): boolean {
    return matchesTalosLibrarySearchFields(query.value, [{ text: sessionTitle(session) }])
        || messageSearch.bySession.value.has(session.id)
}
function sessionExcerpt(sessionId: string): string | undefined {
    return messageSearch.bySession.value.get(sessionId)?.[0]
}
/**
 * ⛔ Codice sessions live in this SAME table (`metadata.codice === true`,
 * see `chatController.ts`'s `createCodiceSession`) — they have their OWN
 * list (HarnessScreen.vue) and must never leak into Chat's. Filtered here,
 * not in the shared `chat.history` getter: that getter has consumers
 * beyond this one screen, and this exclusion is Chat-display-specific.
 */
function notCodice<T extends { metadata?: Record<string, unknown> }>(sessions: readonly T[]): T[] {
    return sessions.filter((session) => session.metadata?.codice !== true)
}
const ordered = computed(() => orderChatSessions(notCodice(controller.chat.history)))

/*
 * ⭐ A3-84 (owner 24/09 sera; decisioni 25/09, `.claude/ricerche/2026-09-25-elenco-chat-grammatica-stazioni-10x4.md`)
 * — la grammatica delle stazioni: schede di STATO in alto, e nel foglio Opzioni periodo, contenuto, modello e ordine.
 * La logica è pura in `lib/chat/filtriElencoChat.ts`; qui restano le fonti e la resa.
 *   - i numeri delle schede contano il foglio ma non la ricerca (owner: «contano il foglio»; la ricerca non li
 *     cambia, come nelle altre stazioni);
 *   - ricerca, filtri e ordine valgono anche per le archiviate (owner: «restano in fondo»).
 */
const { isTablet } = useTalosTabletLayout()
const filtroStato = ref<TalosFiltroStatoChat>('tutte')
const facette = ref<TalosFacetteChat>({ ...TALOS_FACETTE_CHAT_NESSUNA })
const ordine = ref<TalosOrdineChat>('attivita')
const optionsOpen = ref(false)
const radice = ref<HTMLElement | null>(null)
const ritorno = useRitornoElencoChat({ query, scheda: filtroStato, facette, ordine, radice }, () => !props.embedded)

/*
 * «Con allegati»: UNA lettura al repository (le chat con almeno un allegato), all'apertura e ogni volta che si sceglie
 * il filtro — un allegato mandato un minuto fa deve già contare. Se la lettura fallisce il filtro lo DICE: una lista
 * vuota muta si leggerebbe come «nessuna chat ha allegati», che è un'altra cosa.
 */
const conAllegati = ref<ReadonlySet<string>>(new Set())
const allegatiNonLetti = ref(false)
async function leggiAllegati(): Promise<void> {
    try {
        conAllegati.value = new Set(await controller.listSessionIdsWithAttachments())
        allegatiNonLetti.value = false
    } catch {
        allegatiNonLetti.value = true
    }
}
/*
 * All'apertura si leggono le fonti di ciò che la riga dice (A3-84, seconda parte): le chat con allegati, la Libreria
 * per i documenti generati, e il registro di «nuova risposta».
 */
onMounted(() => { void leggiAllegati(); void leggiGenerati(); void talosCaricaNovita() })
/*
 * «Con documenti generati»: dal vault del controller, con la regola della pulizia alla cancellazione.
 * ⛔ ELENCO-REG-01 (Pad, 25/09/2026 10:08): quel vault si legge solo quando serve (galleria, Contesto, caricamenti) e
 * appena aperta l'app è VUOTO — il filtro diceva «0 chat» mentre la chat su Genova aveva salvato un documento.
 * Sceglierlo rilegge la Libreria; se la lettura fallisce, il filtro lo dice.
 */
const generatiNonLetti = ref(false)
async function leggiGenerati(): Promise<void> {
    await controller.attachments?.refreshVault?.().catch(() => {})
    generatiNonLetti.value = Boolean(unref(controller.attachments?.vaultError))
}
const contenutoNonLetto = computed(() => (facette.value.contenuto === 'allegati' && allegatiNonLetti.value)
    || (facette.value.contenuto === 'generati' && generatiNonLetti.value))
const conGenerati = computed(() => talosSessioniConDocumentiGenerati(controller.attachments?.vaultFiles ?? []))
const fonti = computed(() => ({ conAllegati: conAllegati.value, conGenerati: conGenerati.value, adesso: new Date() }))

function cercata(session: TalosLocalChatSession): boolean {
    return !normalizeTalosLibrarySearchText(query.value) || matchesSession(session)
}
function nelFoglio(session: TalosLocalChatSession): boolean {
    return talosPassaFacette(session, facette.value, fonti.value)
}
function nellaScheda(session: TalosLocalChatSession): boolean {
    return talosStatoNelFiltro(statoDi(session), filtroStato.value)
}
function ordina(sessioni: readonly TalosLocalChatSession[]): TalosLocalChatSession[] {
    return talosOrdinaChat(sessioni, ordine.value, sessionTitle)
}
const filtered = computed(() => ordina(ordered.value.filter((session) => nelFoglio(session) && nellaScheda(session) && cercata(session))))
const archived = computed(() => ordina(archivedChatSessions(notCodice(controller.chat.history))
    .filter((session) => nelFoglio(session) && nellaScheda(session) && cercata(session))))

const CHIAVE_SCHEDA: Readonly<Record<TalosFiltroStatoChat, string>> = {
    tutte: 'chats.filter.all',
    'in-corso': 'chats.filter.running',
    'in-coda': 'chats.filter.queued',
    'in-pausa': 'chats.filter.paused',
    concluse: 'chats.filter.finished',
}
const schede = computed(() => {
    const nelFoglioAttive = ordered.value.filter(nelFoglio)
    return TALOS_FILTRI_STATO_CHAT.map((id) => ({
        id,
        label: t(CHIAVE_SCHEDA[id]),
        count: id === 'tutte' ? nelFoglioAttive.length : nelFoglioAttive.filter((session) => talosStatoNelFiltro(statoDi(session), id)).length,
    }))
})
/*
 * UI-161 (Desktop 05/11 16:48): the header (title, search, Options, «New», status tabs with the sliding indicator and the arrow
 * keys, count) lives in the shared `TalosMobileElencoTesta.vue`, the same piece as Code. Portrait and tablet render as before
 * (`chatsTestaCaratterizzazione.test.ts`); a phone lying sideways gets the two-row header.
 */
function scegliScheda(id: string): void {
    if ((TALOS_FILTRI_STATO_CHAT as readonly string[]).includes(id)) filtroStato.value = id as TalosFiltroStatoChat
}

const facetteAccese = computed(() => talosFacetteAttive(facette.value))
/** Un filtro qualsiasi (scheda o foglio) nasconde qualcosa: è l'assenza che si può annullare. */
const filtrando = computed(() => filtroStato.value !== 'tutte' || facetteAccese.value > 0)
const countLabel = computed(() => t('chats.count', { count: filtered.value.length }))

const sortOptions = computed(() => [
    { value: 'attivita', label: t('chats.sort.activity') },
    { value: 'creazione', label: t('chats.sort.created') },
    { value: 'titolo', label: t('chats.sort.title') },
])
/** I modelli delle ULTIME RISPOSTE (owner, 25/09), col nome del profilo e, se il profilo non c'è più, l'id accorciato. */
const modelliPresenti = computed(() => {
    const ids = new Set<string>()
    for (const session of notCodice(controller.chat.history)) {
        const id = talosModelloDellaChat(session)
        if (id) ids.add(id)
    }
    return [...ids]
        .map((id) => ({ value: id, label: nomeDelModello(id) }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
})
const TUTTI_I_MODELLI = 'tutti'
/*
 * A3-84 seconda parte — il modello dell'ultima risposta nella riga: il logo del fornitore e il nome corto (owner,
 * 25/09). Lo stesso nome nel foglio, così lo stesso modello non ha due nomi. Senza profilo (modello tolto dopo aver
 * risposto) resta l'id accorciato e niente logo.
 */
const profiliPerId = computed(() => new Map((controller.profiles?.value ?? []).map((profilo) => [profilo.id, profilo])))
function nomeDelModello(id: string): string {
    const profilo = profiliPerId.value.get(id)
    return profilo ? talosNomeCortoModello(profilo.display_name) : talosShortModelLabel(id)
}
function modelloDellaRiga(session: TalosLocalChatSession): { nome: string, fornitore: string | null } | null {
    const id = talosModelloDellaChat(session)
    if (!id) return null
    return { nome: nomeDelModello(id), fornitore: profiliPerId.value.get(id)?.provider ?? null }
}
const gruppiFoglio = computed(() => [
    {
        id: 'periodo', label: t('chats.periodLabel'), value: facette.value.periodo,
        options: [
            { value: 'sempre', label: t('chats.period.always') },
            { value: 'oggi', label: t('chats.period.today') },
            { value: '7g', label: t('chats.period.last7') },
            { value: '30g', label: t('chats.period.last30') },
            { value: 'oltre-30g', label: t('chats.period.older') },
        ],
    },
    {
        id: 'contenuto', label: t('chats.contentLabel'), value: facette.value.contenuto,
        options: [
            { value: 'tutte', label: t('chats.content.all') },
            { value: 'allegati', label: t('chats.content.attachments') },
            { value: 'generati', label: t('chats.content.generated') },
        ],
    },
    {
        id: 'modello', label: t('chats.modelLabel'), value: facette.value.modello ?? TUTTI_I_MODELLI,
        options: [{ value: TUTTI_I_MODELLI, label: t('chats.allModels') }, ...modelliPresenti.value],
    },
])
function impostaGruppo(id: string, value: string): void {
    if (id === 'periodo') facette.value = { ...facette.value, periodo: value as TalosPeriodoChat }
    else if (id === 'contenuto') {
        facette.value = { ...facette.value, contenuto: value as TalosContenutoChat }
        if (value === 'allegati') void leggiAllegati()
        else if (value === 'generati') void leggiGenerati()
    } else if (id === 'modello') facette.value = { ...facette.value, modello: value === TUTTI_I_MODELLI ? null : value }
}
function azzeraFoglio(): void {
    facette.value = { ...TALOS_FACETTE_CHAT_NESSUNA }
}
/** La via d'uscita dello stato vuoto «i filtri le nascondono»: scheda, foglio e ricerca tornano a «tutte». */
function azzeraFiltri(): void {
    filtroStato.value = 'tutte'
    azzeraFoglio()
    query.value = ''
}
const showArchived = ref(false)
const relativeTimeLabels = computed(() => ({
    justNow: t('chat.justNow'),
    minutesAgo: (count: number) => t('chat.minutesAgo', { count }),
    hoursAgo: (count: number) => t('chat.hoursAgo', { count }),
    daysAgo: (count: number) => t('chat.daysAgo', { count }),
}))
/**
 * ⛔ Il gettone «non ancora intitolata» si TRADUCE qui, non si salva tradotto.
 *
 * Prima bastava `|| t('chat.newChat')`, perché il titolo tradotto stava già nel
 * database — ed è proprio ciò che impediva alla prima domanda di dare il nome
 * alla chat, lasciandone ventiquattro tutte uguali. Ora il database porta un
 * gettone stabile e la parola nasce qui.
 */
function sessionTitle(session: { title: string }): string {
    return talosDaIntitolare(session.title) ? t('chat.newChat') : session.title
}
function updatedAt(value: string): string {
    return talosRelativeTime(value, new Date(), relativeTimeLabels.value)
}

/**
 * ⭐ B3 / F4-B (parità desktop A1-01) — lo stato della riga, dalle fonti del controller
 * (`talosStatoDellaChat`, la stessa funzione per ogni elenco). Si calcola nel template
 * a ogni resa: legge stato reattivo (invio, code, permessi), quindi la riga cambia da
 * sola quando un giro parte o finisce.
 */
function statoDi(session: TalosLocalChatSession): TalosStatoChat {
    return talosStatoDellaChat(controller, session)
}
/**
 * Il nome della riga quando lo stato parla: «titolo, stato» — il titolo PRIMA, perché
 * il nome accessibile deve cominciare con ciò che si vede (WCAG 2.5.3 «Label in Name»).
 * Quando tace (`conclusa`/`vuota`) nessun `aria-label`: il nome resta quello di sempre,
 * preso dal contenuto del pulsante.
 */
function nomeDellaRiga(session: TalosLocalChatSession): string | undefined {
    const stato = statoDi(session)
    // A3-84 seconda parte: anche «nuova risposta» sta nel nome, dopo lo stato — si sente quello che si vede.
    const parti = [
        ...(talosStatoChatParla(stato) ? [t(TALOS_STATO_CHAT_CHIAVE[stato] ?? '')] : []),
        ...(talosChatNuova(session) ? [t('chats.newReply')] : []),
    ]
    if (parti.length === 0) return undefined
    return tTesto('chats.status.rowLabel', { title: sessionTitle(session), status: parti.join(', ') })
}

/**
 * ⛔⛔ SIDEBAR-PIATTA-01 — venti righe uguali, tutte «1 h fa».
 *
 * MISURATO il 2026-08-20, provando i modelli locali: venti chat di prova, e
 * la barra laterale è diventata un muro — «Dimmi le coordinate del telefono»
 * dodici volte, e sotto ognuna lo stesso «1 h fa». Il tempo relativo, a
 * quella distanza, non distingue niente: non c'era un appiglio per scorrere.
 *
 * Le fasce arrivano da `chatDateBuckets`, che è puro e prova i confini della
 * mezzanotte — l'unico punto in cui questo codice può sbagliare, e quello
 * che si nota solo di notte.
 */
const fasce = computed(() => {
    // A3-84: con l'ordine per titolo le fasce del giorno non dicono più niente — una lista sola, senza insegne.
    if (ordine.value === 'titolo') return [{ bucket: 'nessuna' as const, monthKey: null, items: filtered.value }]
    return talosChatDateBuckets(filtered.value, dataDellOrdine, new Date())
})
/** La data che ordina, raggruppa e si legge sulla riga: la creazione se si ordina per creazione, se no l'attività. */
function dataDellOrdine(session: TalosLocalChatSession): string | null | undefined {
    return ordine.value === 'creazione' ? session.created_at : session.updated_at
}

/**
 * Il titolo di una fascia.
 *
 * ⛔ I mesi NON hanno una parola scritta a mano: li nomina la lingua del
 * dispositivo. Dodici nomi in tabella sarebbero dodici traduzioni da tenere
 * allineate, e sbaglierebbero in ogni lingua che non abbiamo previsto.
 */
/**
 * ⛔⛔ Dentro una fascia, il tempo RELATIVO non distingue più niente.
 *
 * FOTOGRAFATO sul Pad il 2026-08-20 alle 08:08, subito dopo aver messo le
 * fasce: sotto OGGI c'erano righe «8 h fa» e sotto IERI **altre righe
 * «8 h fa»**. Non è un errore del raggruppamento — a quell'ora otto ore
 * fa cade davvero a cavallo della mezzanotte — ma per chi legge sono due
 * etichette identiche in due posti diversi, che è peggio di prima.
 *
 * ⇒ Il gruppo dice già il GIORNO. La riga deve dire l'ORA: «00:12» e
 * «23:47» si distinguono, «8 h fa» e «8 h fa» no. Nelle fasce più vecchie,
 * dove il titolo è un mese o «precedenti 30 giorni», serve la data intera.
 */
function quandoInFascia(bucket: string, iso: string | null | undefined): string {
    return chatRowWhenInBucket(bucket, iso, locale.value, updatedAt)
}
/** L'ora della riga: nella fascia l'ora o la data; senza fasce (per titolo) il tempo relativo, come le archiviate. */
function quandoDellaRiga(bucket: string, session: TalosLocalChatSession): string {
    const iso = dataDellOrdine(session)
    if (!iso) return ''
    return bucket === 'nessuna' ? updatedAt(iso) : quandoInFascia(bucket, iso)
}

function titoloFascia(gruppo: { bucket: string, monthKey: string | null }): string {
    return chatRowBucketTitle(gruppo, locale.value, (bucket) => t(`chats.fascia.${bucket}`))
}
function cleanupDescription(plan: TalosSessionCleanupPlan): string {
    const parts: string[] = []
    if (plan.documents.length) {
        parts.push(t(plan.documents.length === 1 ? 'chat.cleanupDocumentOne' : 'chat.cleanupDocumentMany', {
            count: plan.documents.length,
        }))
    }
    if (plan.sources.length) {
        parts.push(t(plan.sources.length === 1 ? 'chat.cleanupSavedPageOne' : 'chat.cleanupSavedPageMany', {
            count: plan.sources.length,
        }))
    }
    return parts.length === 2 ? t('chat.cleanupJoin', { first: parts[0], second: parts[1] }) : parts[0] ?? ''
}
function bulkDeleteDescription(): string {
    const count = bulk.count.value
    return t(count === 1 ? 'chats.bulkDeleteDescriptionOne' : 'chats.bulkDeleteDescriptionMany', { count })
}

function openSession(id: string): void {
    if (actionBusy.value) return
    const session = controller.chat.history.find((candidate) => candidate.id === id)
    if (!session) return
    requestExit({ kind: 'open', id, title: sessionTitle(session) }, () => { void selectSession(id) })
}

async function selectSession(id: string): Promise<void> {
    if (actionBusy.value) return
    void talosLightImpact()
    actionBusy.value = true
    try {
        // R2-7: through the lifecycle facade — draft flush + attachment
        // revocation happen exactly like a switch from the chat itself.
        // R2-SF-M3: the facade PROPAGATES — surface a failure, never a
        // silent no-op tap.
        await controller.sessionLifecycle.selectSession(id)
        actionError.value = null
        if (props.embedded) emit('activated')
        else { ritorno.ricorda(); void router.push({ name: 'chat' }) }
    } catch (error) {
        actionError.value = t('chats.openFailed', { detail: actionErrorText(error) })
    } finally {
        actionBusy.value = false
    }
}

function newChat(): void {
    if (!actionBusy.value) requestExit({ kind: 'new' }, () => { void createChat() })
}

async function createChat(): Promise<void> {
    if (actionBusy.value) return
    void talosLightImpact()
    actionBusy.value = true
    try {
        await controller.sessionLifecycle.newSession()
        actionError.value = null
        if (props.embedded) emit('activated')
        else void router.push({ name: 'chat' })
    } catch (error) {
        actionError.value = t('chats.startFailed', { detail: actionErrorText(error) })
    } finally {
        actionBusy.value = false
    }
}

const renameTarget = ref<{ id: string; title: string } | null>(null)
const renameValue = ref('')
const renameInput = ref<HTMLInputElement | null>(null)
const deleteTarget = ref<{ id: string; title: string } | null>(null)

// F4-#22: session actions must never fail silently — the real error stays
// visible in the open dialog until the owner closes it.
const actionError = ref<string | null>(null)
// SF-6: one session action at a time.
const actionBusy = ref(false)

function actionErrorText(error: unknown): string {
    return error instanceof Error && error.message ? error.message : String(error)
}

async function openRename(session: { id: string; title: string }): Promise<void> {
    actionError.value = null
    renameTarget.value = session
    renameValue.value = session.title
    await nextTick()
    renameInput.value?.select()
}

async function submitRename(): Promise<void> {
    const target = renameTarget.value
    const title = renameValue.value.trim()
    if (!target || !title || actionBusy.value) return
    actionBusy.value = true
    try {
        await controller.sessionLifecycle.renameSession(target.id, title)
        renameTarget.value = null
        actionError.value = null
    } catch (error) {
        actionError.value = t('chats.renameFailed', { detail: actionErrorText(error) })
    } finally {
        actionBusy.value = false
    }
}

function openDelete(session: { id: string; title: string }): void {
    actionError.value = null
    deleteTarget.value = session
}

async function confirmDelete(choice: { deleteMedia: boolean }): Promise<void> {
    const target = deleteTarget.value
    if (!target || actionBusy.value) return
    actionBusy.value = true
    try {
        // Files FIRST: if that half fails the chat is still there and the user
        // can try again, whereas deleting the chat first and then failing leaves
        // orphans nobody can find their way back to.
        if (choice.deleteMedia) {
            const failed = await controller.deleteSessionMedia(target.id)
            if (failed.length) {
                actionError.value = t(failed.length === 1 ? 'chats.filesRemoveFailedOne' : 'chats.filesRemoveFailedMany', {
                    count: failed.length,
                })
            }
        }
        await controller.sessionLifecycle.deleteSession(target.id)
        deleteTarget.value = null
    } catch (error) {
        actionError.value = t('chats.deleteFailed', { detail: actionErrorText(error) })
    } finally {
        actionBusy.value = false
    }
}

/**
 * Mass selection (owner 2026-07-26: "un pulsante per selezionare massivamente
 * media e chat per eliminazione"). Same mode as the Library, so "N selected"
 * means the same thing on both screens.
 */
/** What the chat being deleted would take from the Library. */
const deletePlan = computed(() => (
    deleteTarget.value
        ? controller.planSessionCleanup(deleteTarget.value.id)
        : { documents: [], sources: [] }
))

const bulk = useTalosBulkSelection()
const bulkDeleteOpen = ref(false)
const bulkDeleteMedia = ref(false)

const visibili = computed(() => [...filtered.value, ...(showArchived.value ? archived.value : [])].map((session) => session.id))
// The selection means only what is on screen (as ContextScreen.vue): Delete must never take a chat a search, a filter or
// a closed section hides. An empty selection stays on: searching first and picking later is the ordinary way in.
watch(visibili, (ids) => {
    if (bulk.count.value > 0) bulk.reconcile(ids)
})

/**
 * What the whole selection would take from the Library, in ONE pass.
 *
 * Per-chat planning re-scanned the entire vault for every selected row — 50
 * chats against 500 files is 25,000 comparisons, redone on every vault change.
 */
const bulkPlan = computed<TalosSessionCleanupPlan>(() => {
    const wanted = new Set(bulk.ids.value)
    return planTalosSessionCleanupFor(controller.attachments.vaultFiles, wanted)
})

function tapSession(sessionId: string): void {
    // In selection mode a tap PICKS. Opening a chat from here would be a
    // different action wearing the same gesture.
    if (bulk.active.value) bulk.toggle(sessionId)
    else openSession(sessionId)
}

async function confirmBulkDelete(): Promise<void> {
    if (actionBusy.value || bulk.count.value === 0) return
    actionBusy.value = true
    actionError.value = null
    const ids = bulk.ids.value
    const stubborn: string[] = []
    let strandedFiles = 0
    try {
        // The files of ALL the selected chats go in ONE vault operation: a call
        // per chat would re-read the whole Library twenty times over, which is
        // the very thing the bulk delete exists to avoid.
        if (bulkDeleteMedia.value) {
            const plan = bulkPlan.value
            const fileIds = [...plan.documents, ...plan.sources].map((entry) => entry.id)
            strandedFiles = (await controller.attachments.deleteVaultFiles(fileIds)).length
        }
        for (const id of ids) {
            try {
                await controller.sessionLifecycle.deleteSession(id)
            } catch {
                // One chat that refuses must not strand the rest of the batch.
                stubborn.push(id)
            }
        }
        // Both halves are reported. Dropping the file failures on the floor left
        // the user believing a deletion that never happened.
        const problems: string[] = []
        if (stubborn.length) {
            problems.push(t(stubborn.length === 1 ? 'chats.chatsDeleteFailedOne' : 'chats.chatsDeleteFailedMany', {
                count: stubborn.length,
            }))
        }
        if (strandedFiles) {
            problems.push(t(strandedFiles === 1 ? 'chats.filesRemoveFailedShortOne' : 'chats.filesRemoveFailedShortMany', {
                count: strandedFiles,
            }))
        }
        actionError.value = problems.length ? `${problems.join(', ')}.` : null
        bulkDeleteOpen.value = false
        bulkDeleteMedia.value = false
        // Whatever survived stays selected; the rest must not linger as a count
        // of rows the user can no longer see.
        bulk.reconcile(visibili.value)
    } finally {
        actionBusy.value = false
    }
}

/*
 * ⭐⭐ P4-bis (owner 02/10/2026: «Archivia/Ripristina, Elimina») — l'archiviazione IN BLOCCO.
 * Ripristina quando TUTTE le scelte sono archiviate; con una selezione mista si archiviano solo quelle che non lo
 * sono (la terna delle app di chat AI: Open WebUI, LibreChat, Callboard #444, Codex #46587). Una scrittura per chat con
 * la stessa `setSessionArchived` della riga; «Annulla» riporta indietro SOLO quelle cambiate davvero; chi fallisce
 * resta selezionata e l'errore dice quante (come l'eliminazione in blocco qui sotto).
 */
const scelteArchiviate = computed(() => {
    const scelte = new Set(bulk.ids.value)
    return controller.chat.history.filter((session) => scelte.has(session.id) && isArchivedChatSession(session))
})
const tutteArchiviate = computed(() => bulk.count.value > 0 && scelteArchiviate.value.length === bulk.count.value)

async function archiviaSelezionate(): Promise<void> {
    if (actionBusy.value || bulk.count.value === 0) return
    const valore = !tutteArchiviate.value
    const scelte = new Set(bulk.ids.value)
    const daCambiare = controller.chat.history
        .filter((session) => scelte.has(session.id) && isArchivedChatSession(session) !== valore)
        .map((session) => session.id)
    actionBusy.value = true
    const cambiate: string[] = []
    const fallite: string[] = []
    try {
        for (const id of daCambiare) {
            try {
                await controller.chat.setSessionArchived(id, valore)
                cambiate.push(id)
            } catch {
                fallite.push(id)
            }
        }
    } finally {
        actionBusy.value = false
    }
    if (cambiate.length > 0) {
        toasts.push({
            message: t(valore ? 'chats.bulkArchivedToast' : 'chats.bulkUnarchivedToast', { count: cambiate.length }),
            durationMs: 8000,
            action: {
                label: t('common.undo'),
                run: () => {
                    for (const id of cambiate) {
                        void controller.chat.setSessionArchived(id, !valore).catch((error: unknown) => {
                            toasts.push({ message: t('chats.unarchiveFailed', { detail: actionErrorText(error) }), durationMs: 6000 })
                        })
                    }
                },
            },
        })
        void talosLightImpact()
    }
    if (fallite.length > 0) {
        actionError.value = t(valore ? 'chats.bulkArchiveFailed' : 'chats.bulkUnarchiveFailed', { count: fallite.length })
        // Restano scelte solo quelle che non sono riuscite: la persona riprova su quelle, non su tutto.
        bulk.reconcile(fallite)
    } else {
        actionError.value = null
        bulk.exit()
    }
}

async function archiveSession(session: { id: string; title: string }, value: boolean): Promise<void> {
    if (actionBusy.value) return
    actionBusy.value = true
    try {
        await controller.chat.setSessionArchived(session.id, value)
        if (value) {
            toasts.push({
                message: t('chats.archivedToast'),
                durationMs: 8000,
                action: {
                    label: t('common.undo'),
                    run: () => {
                        // La stessa scrittura di «Ripristina», valida anche se
                        // nel frattempo la lista sta svolgendo un'altra azione.
                        void controller.chat.setSessionArchived(session.id, false).catch((error: unknown) => {
                            toasts.push({ message: t('chats.unarchiveFailed', { detail: actionErrorText(error) }), durationMs: 6000 })
                        })
                    },
                },
            })
        }
        actionError.value = null
        void talosLightImpact()
    } catch (error) {
        actionError.value = t(value ? 'chats.archiveFailed' : 'chats.unarchiveFailed', {
            detail: actionErrorText(error),
        })
    } finally {
        actionBusy.value = false
    }
}

/*
 * Tieni-premuto e tasto destro aprono il MENU della riga (G02/G03 dell'inventario
 * del mockup, 12/09): i numeri sono quelli del mockup, righe 3943-3958 e 4128 —
 * 430 ms fermi entro 7 px, un impulso aptico, il click che segue inghiottito.
 * La stessa cosa che fa la sidebar sulle recenti (owner 12/09: «la pressione
 * sulle chat recenti»). La decisione del 2026-08-03 (tieni-premuto = selezione)
 * e' ribaltata dal mockup: la selezione multipla resta, dalla voce «Seleziona»
 * del menu, che parte gia' con la riga tenuta spuntata.
 */
const HOLD_MS = 430
const HOLD_SLOP_PX = 7
type MenuDiRiga = { show: (index?: number) => Promise<void>, close: () => void }
const menuDiRiga = new Map<string, MenuDiRiga>()
function registraMenu(id: string, istanza: unknown): void {
    if (istanza && typeof (istanza as MenuDiRiga).show === 'function') menuDiRiga.set(id, istanza as MenuDiRiga)
    else menuDiRiga.delete(id)
}
function apriMenuDiRiga(id: string): void {
    if (bulk.active.value) return
    void talosLightImpact()
    suppressNextClick = true
    void menuDiRiga.get(id)?.show()
}
let holdTimer: ReturnType<typeof setTimeout> | null = null
let holdOrigin: { x: number; y: number } | null = null
let suppressNextClick = false

function clearHold(): void {
    if (holdTimer !== null) clearTimeout(holdTimer)
    holdTimer = null
    holdOrigin = null
}

function onRowPointerDown(session: { id: string; title: string }, _isArchived: boolean, event: PointerEvent): void {
    // In selection mode the row menu is a second, contradictory way to act on a
    // row: "Open" navigates away mid-selection, and its single Delete never
    // reconciled the selection, leaving a count that referred to a chat that no
    // longer existed.
    // Un gesto nuovo azzera la soppressione del precedente: la bandiera alzata
    // dal tieni-premuto aspetta un click che a volte non arriva mai, e senza
    // questa riga se lo mangia il tocco dopo. Misurato sulla Ricerca, che ha
    // lo stesso schema — qui il menu che si apre lo nascondeva.
    suppressNextClick = false
    if (bulk.active.value) return
    clearHold()
    holdOrigin = { x: event.clientX, y: event.clientY }
    holdTimer = setTimeout(() => {
        clearHold()
        apriMenuDiRiga(session.id)
    }, HOLD_MS)
}

function onRowPointerMove(event: PointerEvent): void {
    if (!holdOrigin) return
    if (Math.abs(event.clientX - holdOrigin.x) > HOLD_SLOP_PX
        || Math.abs(event.clientY - holdOrigin.y) > HOLD_SLOP_PX) clearHold()
}

function onRowPointerEnd(): void {
    clearHold()
}

function onRowClickCapture(event: MouseEvent): void {
    // The click that ends the long-press is part of the gesture.
    if (suppressNextClick) {
        suppressNextClick = false
        event.preventDefault()
        event.stopPropagation()
    }
}

/**
 * Le voci di una riga, nella forma condivisa con la Ricerca.
 *
 * Una funzione sola per chat attive e archiviate: sono la stessa cosa con un
 * verbo diverso, e due elenchi scritti a mano divergono al primo cambiamento.
 */
function menuFor(session: { archived: boolean }): TalosRowAction[] {
    return [
        { id: 'open', icon: MessageSquare, label: t('common.open'), testId: 'talos-chats-action-open' },
        { id: 'rename', icon: Pencil, label: t('common.rename'), testId: 'talos-chats-action-rename' },
        session.archived
            ? { id: 'unarchive', icon: ArchiveRestore, label: t('chats.unarchive'), testId: 'talos-chats-action-unarchive' }
            : { id: 'archive', icon: Archive, label: t('chats.archive'), testId: 'talos-chats-action-archive' },
        { id: 'select', icon: CheckSquare, label: t('common.select'), testId: 'talos-chats-select' },
        { id: 'delete', icon: Trash2, label: t('common.delete'), danger: true, testId: 'talos-chats-action-delete' },
    ]
}

function act(
    target: { id: string; title: string; archived: boolean },
    action: string,
): void {
    if (action === 'open') void openSession(target.id)
    else if (action === 'rename') void openRename(target)
    else if (action === 'archive') void archiveSession(target, true)
    else if (action === 'unarchive') void archiveSession(target, false)
    // Entering from a held row selects THAT row: the user was already pressing
    // it, and a second tap to pick it back up would be a step for nothing.
    else if (action === 'select') bulk.enter(target.id)
    else void openDelete(target)
}
</script>

<template>
    <!-- SF6-F1: min-h-full in embedded mode overflows the aside by the panel
         header height (single-class specificity tie — stylesheet order wins),
         clipping the last chat row behind the shell's overflow-hidden. -->
    <div ref="radice" class="relative flex flex-col" :class="props.embedded ? 'min-h-0' : 'min-h-full'" data-testid="talos-chats-screen">
        <!-- ⭐ A3-84 / UI-161: the station header, shared with Code. In the tablet panel no title (the panel has its own header). -->
        <TalosMobileElencoTesta
            test-id-prefix="talos-chats"
            :titolo="t('navigation.chats')"
            :frase="t('chats.subtitle')"
            :nuova-etichetta="t('chat.newChat')"
            :nuova-compatta="t('chats.newShort')"
            :cerca-etichetta="t('chats.search')"
            :opzioni-etichetta="facetteAccese > 0 ? t('chats.optionsActive', { count: facetteAccese }) : t('chats.options')"
            :opzioni-accese="facetteAccese"
            :opzioni-aperte="optionsOpen"
            :schede-etichetta="t('chats.filterLabel')"
            :schede="schede"
            :scheda="filtroStato"
            :conteggio="countLabel"
            :tablet="isTablet"
            :incassata="props.embedded"
            v-model:testo="query"
            @update:scheda="scegliScheda"
            @nuova="newChat"
            @opzioni="optionsOpen = true"
        >
            <template #conteggio-fine>
                <!-- ⭐ P4-bis (owner 02/10, «Riga del conteggio, icona»): come «Ricerca approfondita»
                     (`ResearchScreen.vue:792-808`). Nella riga del conteggio e non nella testata: lì l'icona era stata
                     tolta il 22/08 perché costava spazio. Sparisce mentre la selezione è accesa: la barra ha già l'uscita. -->
                <button
                    v-if="!bulk.active.value && visibili.length > 0"
                    type="button"
                    data-testid="talos-chats-select-header"
                    :aria-label="t('chats.selectChats')"
                    class="talos-pressable ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--talos-muted)]"
                    @click="bulk.enter()"
                >
                    <CheckSquare class="size-4" aria-hidden="true" />
                </button>
            </template>
        </TalosMobileElencoTesta>
        <p v-if="contenutoNonLetto" role="alert" data-testid="talos-chats-content-failed" class="px-5 pb-2 text-xs leading-5 text-[var(--talos-danger,#dc5b5b)]">
            {{ t('chats.contentReadFailed') }}
        </p>

        <TalosMobileStationOptionsSheet
            v-if="optionsOpen"
            :title="t('chats.options')"
            test-id-prefix="talos-chats"
            :sort-label="t('chats.sortLabel')"
            :sort-options="sortOptions"
            :sort="ordine"
            :groups="gruppiFoglio"
            :reset-label="t('chats.reset')"
            :resettable="facetteAccese > 0"
            @update:sort="(value: string) => ordine = value as TalosOrdineChat"
            @update:group="impostaGruppo"
            @reset="azzeraFoglio"
            @close="optionsOpen = false"
        />

        <!-- Selection bar: replaces the hint while the mode is on, so the screen
             has ONE meaning at a time. -->
        <div
            v-if="bulk.active.value"
            data-testid="talos-chats-selection-bar"
            class="talos-chats-selection-bar sticky top-2 z-20 mx-5 mt-2 flex items-center gap-1 rounded-full border border-[var(--talos-border)] bg-[var(--talos-panel)] py-1 pl-1 pr-2"
        >
            <!-- ⭐ P4-bis (owner 02/10, «Fissa in alto mentre scorri», dalla prova sul Pad): selezionate le archiviate in
                 fondo, la barra non si vedeva più. Ricerca: la barra contestuale resta visibile mentre si scorre
                 (eleken.co «Bulk action UX», NN/g, Material/Gmail). Fondo pieno e livello sopra la lista.
                 ⛔ `top-2` e basta: `sticky` conta già l'imbottitura dello scorritore (misurato sul Pad: foglio del
                 telefono 92 px, tablet 80 px). Una distanza in più la sommava due volte: 192 px sul telefono. -->
            <Button type="button" size="icon" variant="ghost" class="min-h-touch min-w-touch rounded-full" :aria-label="t('chats.cancelSelection')" @click="bulk.exit()"><X class="size-4" aria-hidden="true" /></Button>
            <!-- ⭐ P4-bis (owner 02/10, «Tutte accanto al conteggio»): conteggio e «Tutte» sono UN gruppo a sinistra, così
                 a destra restano solo due azioni affiancate (regola owner: mai più di due). -->
            <span class="flex min-w-0 items-center gap-1 text-sm font-medium">
                <span class="truncate">{{ bulk.count.value === 1 ? t('chats.selectedOne') : t('chats.selected', { count: bulk.count.value }) }}</span>
                <span aria-hidden="true" class="text-[var(--talos-muted)]">·</span>
                <button
                    type="button"
                    data-testid="talos-chats-select-all"
                    class="talos-pressable inline-flex min-h-touch shrink-0 items-center rounded-[var(--talos-radius-control)] px-1 font-normal text-[var(--talos-accent)]"
                    @click="bulk.selectAll(visibili)"
                >
                    {{ bulk.allSelected(visibili) ? t('chats.selectNone') : t('chats.selectAll') }}
                </button>
            </span>
            <div data-testid="talos-chats-bulk-actions" class="ml-auto flex shrink-0 items-center">
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    class="min-h-touch min-w-touch rounded-full"
                    data-testid="talos-chats-bulk-archive"
                    :aria-label="tutteArchiviate ? t('chats.unarchiveSelected') : t('chats.archiveSelected')"
                    :disabled="bulk.count.value === 0 || actionBusy"
                    @click="archiviaSelezionate"
                >
                    <ArchiveRestore v-if="tutteArchiviate" class="size-4" aria-hidden="true" />
                    <Archive v-else class="size-4" aria-hidden="true" />
                </Button>
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    class="min-h-touch min-w-touch rounded-full text-[var(--talos-danger,#dc5b5b)]"
                    data-testid="talos-chats-bulk-delete"
                    :aria-label="t('chats.deleteSelected')"
                    :disabled="bulk.count.value === 0 || actionBusy"
                    @click="bulkDeleteOpen = true"
                ><Trash2 class="size-4" aria-hidden="true" /></Button>
            </div>
        </div>
        <p v-else-if="props.embedded" class="px-5 pt-2 text-2xs text-[var(--talos-muted)]">{{ t('chats.holdForActions') }}</p>

        <p
            v-if="actionError && renameTarget === null && deleteTarget === null"
            role="alert"
            class="px-5 pt-2 text-xs leading-5 text-[var(--talos-danger,#dc5b5b)]"
        >{{ actionError }}</p>

        <p v-if="messageSearch.failed.value" role="alert" class="px-5 py-2 text-sm text-[var(--talos-muted)]">{{ t('globalSearch.messagesFailed') }}</p>
        <p v-if="messageSearch.pending.value" role="status" class="px-5 py-2 text-sm text-[var(--talos-muted)]">{{ t('globalSearch.searching') }}</p>
        <!-- A3-84 — due assenze diverse, due frasi diverse (come le stazioni): «non ce ne sono» e «i filtri le
             nascondono». Solo la seconda si può annullare, e il pulsante è quello che la ripara. -->
        <div
            v-if="filtrando && !controller.chat.state.persistenceError && !filtered.length && !archived.length && !messageSearch.pending.value && !messageSearch.failed.value"
            data-testid="talos-chats-no-matches"
            role="status"
            class="flex flex-col items-center gap-[var(--talos-space-inline)] px-5 py-[calc(var(--talos-space-page)*2)] text-center"
        >
            <h2 class="max-w-[27ch] text-base font-medium leading-[1.5] text-[var(--talos-text)]">{{ t('chats.noFilterMatches') }}</h2>
            <p class="max-w-[38ch] text-sm leading-[1.7] text-[var(--talos-muted)]">{{ t('chats.noFilterMatchesBody') }}</p>
            <Button
                type="button"
                data-testid="talos-chats-clear-filters"
                class="talos-pressable mt-[var(--talos-space-section)] min-h-touch rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] px-5 text-xs text-[var(--talos-accent-text)]"
                @click="azzeraFiltri"
            >
                {{ t('chats.clearFilters') }}
            </Button>
        </div>
        <p v-else-if="!filtered.length && !archived.length && !messageSearch.pending.value && !messageSearch.failed.value" class="px-5 py-6 text-sm text-[var(--talos-muted)]">
            {{ talosChatsClosedText(controller.chat.state.persistenceError, t) ?? (query ? t('chats.noMatches') : t('chats.noChats')) }}
        </p>

        <div v-else class="mt-1 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            <!--
                ⛔ Un titolo di fascia NON è cliccabile e non è un pulsante: è
                un'insegna. `role="presentation"` tiene la lista una lista sola
                per chi la legge con lo schermo, invece di spezzarla in cinque
                liste che sembrano cinque schermi.
            -->
            <ul class="talos-chats-list px-2">
                <template v-for="gruppo in fasce" :key="gruppo.monthKey ?? gruppo.bucket">
                    <!--
                        ⛔ In ORIZZONTALE la banda costa il doppio: a 1080 px di
                        altezza intestazione, ricerca e suggerimento ne prendono già
                        450, e ci stanno due righe e mezzo. FOTOGRAFATO sul Pad il
                        2026-08-20 a risoluzione telefono, girato. Il titolo resta —
                        senza, si torna al muro — ma respira di meno.
                    -->
                <li
                    v-if="gruppo.bucket !== 'nessuna'"
                    role="presentation"
                    data-testid="talos-chats-fascia"
                    class="px-2 pb-1 pt-4 text-xs font-semibold text-[var(--talos-muted)] landscape:pb-0.5 landscape:pt-1.5"
                >{{ titoloFascia(gruppo) }}</li>
                <li
                    v-for="session in gruppo.items"
                    :key="session.id"
                    data-testid="talos-chats-row"
                    class="relative talos-holdable rounded-lg"
                    :style="{ touchAction: 'pan-y' }"
                    @pointerdown="onRowPointerDown(session, false, $event)"
                    @pointermove="onRowPointerMove($event)"
                    @pointerup="onRowPointerEnd()"
                    @pointercancel="onRowPointerEnd()"
                    @click.capture="onRowClickCapture($event)"
                    @contextmenu.prevent="apriMenuDiRiga(session.id)"
                >
                    <!-- ⋮, tieni-premuto e tasto destro aprono lo stesso menu.
                         Sta fuori dal bottone che apre la chat, perche' due
                         aree di tocco annidate se ne mangiano una. -->
                    <!-- pr-13 riserva il pulsante da 3rem e il suo right-1 anche quando il titolo va a capo.
                         z-[1] tiene il menu di riga sotto la testata in orizzontale (chatsMenuSottoLaTesta). -->
                    <div v-if="!bulk.active.value" class="absolute right-1 top-1 z-[1]">
                        <TalosRowActions
                            :ref="(istanza) => registraMenu(session.id, istanza)"
                            :test-id="`talos-chats-menu-${session.id}`"
                            :titolo="sessionTitle(session)"
                            :label="tTesto('chats.actionsFor', { title: sessionTitle(session) })"
                            :items="menuFor({ archived: false })"
                            @select="(action) => act({ id: session.id, title: sessionTitle(session), archived: false }, action)"
                        />
                    </div>
                    <button
                        type="button"
                        data-testid="talos-chats-open"
                        class="talos-pressable flex min-h-14 w-full min-w-0 items-start gap-2.5 rounded-xl px-2 py-3 pr-13 text-left [&[aria-pressed]]:pr-2 hover:bg-[var(--talos-panel)] aria-pressed:bg-[var(--talos-active)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--talos-ring)]"
                        :aria-pressed="bulk.active.value ? bulk.isSelected(session.id) : undefined"
                        :aria-label="nomeDellaRiga(session)"
                        @click="tapSession(session.id)"
                    >
                        <span v-if="bulk.active.value" class="mt-px flex size-5 shrink-0 items-center justify-center rounded-full border-2" :class="bulk.isSelected(session.id) ? 'border-[var(--talos-accent)] bg-[var(--talos-accent)] text-[var(--talos-accent-text)]' : 'border-[var(--talos-border)]'" aria-hidden="true">
                            <Check v-if="bulk.isSelected(session.id)" class="size-3.5" />
                        </span>
                        <span class="flex min-w-0 flex-1 flex-col items-start gap-1">
                            <span data-testid="talos-chats-row-title" class="line-clamp-2 w-full min-w-0 wrap-anywhere text-base font-semibold leading-snug tracking-[-0.012em] text-[var(--talos-text)]">{{ sessionTitle(session) }}</span>
                            <span v-if="sessionExcerpt(session.id)" class="line-clamp-3 w-full wrap-anywhere text-sm text-[var(--talos-muted)]" data-testid="talos-chat-search-excerpt">{{ sessionExcerpt(session.id) }}</span>
                            <span class="flex w-full min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[length:calc(0.78125rem*var(--talos-ui-scale,1))] leading-snug text-[var(--talos-muted)]" data-testid="talos-chats-row-meta">
                                <span v-if="quandoDellaRiga(gruppo.bucket, session)" class="tabular-nums" data-testid="talos-chats-row-time">{{ quandoDellaRiga(gruppo.bucket, session) }}</span>
                                <span v-if="session.has_draft && session.has_messages === false" class="inline-flex min-h-5 items-center gap-1" data-testid="talos-chat-draft-marker">
                                    <Pencil class="size-3.5 shrink-0" aria-hidden="true" />{{ t('chat.draftMarker') }}
                                </span>
                                <TalosMobileStatoChat :stato="statoDi(session)" />
                                <TalosMobileNovitaChat v-if="talosChatNuova(session)" />
                                <span v-if="modelloDellaRiga(session)" class="inline-flex min-w-0 max-w-full items-start gap-1" data-testid="talos-chats-row-model">
                                    <span v-if="modelloDellaRiga(session)!.fornitore" aria-hidden="true" class="inline-flex shrink-0">
                                        <TalosMobileProviderIcon :provider="modelloDellaRiga(session)!.fornitore!" compatto />
                                    </span>
                                    <span class="line-clamp-2 min-w-0 wrap-anywhere">{{ modelloDellaRiga(session)!.nome }}</span>
                                </span>
                                <Paperclip v-if="conAllegati.has(session.id)" role="img" data-testid="talos-chats-row-attachments" :aria-label="t('chats.hasAttachments')" class="size-3.5 shrink-0" />
                                <FileText v-if="conGenerati.has(session.id)" role="img" data-testid="talos-chats-row-generated" :aria-label="t('chats.hasGenerated')" class="size-3.5 shrink-0" />
                            </span>
                        </span>
                    </button>
                </li>
                </template>
            </ul>

            <!-- Archived chats: same hold gesture, quiet collapsible section -->
            <section v-if="archived.length" class="mt-3 px-2">
                <button
                    type="button"
                    data-testid="talos-chats-archived-toggle"
                    :aria-expanded="showArchived"
                    class="talos-pressable flex min-h-touch w-full items-center gap-2.5 border-t border-[var(--talos-border)] px-2 text-left text-sm font-semibold text-[var(--talos-text)]"
                    @click="showArchived = !showArchived"
                >
                    <Archive class="size-4 shrink-0" aria-hidden="true" />
                    {{ t('chats.archivedCount', { count: archived.length }) }}
                    <ChevronDown class="ml-auto size-4 shrink-0 transition-transform motion-reduce:transition-none" :class="{ 'rotate-180': showArchived }" aria-hidden="true" />
                </button>
                <ul v-if="showArchived" class="talos-chats-list">
                    <li
                        v-for="session in archived"
                        :key="session.id"
                        data-testid="talos-chats-archived-row"
                        class="relative talos-holdable rounded-lg"
                        :style="{ touchAction: 'pan-y' }"
                        @pointerdown="onRowPointerDown(session, true, $event)"
                        @pointermove="onRowPointerMove($event)"
                        @pointerup="onRowPointerEnd()"
                        @pointercancel="onRowPointerEnd()"
                        @click.capture="onRowClickCapture($event)"
                        @contextmenu.prevent="apriMenuDiRiga(session.id)"
                    >
                    <!-- ⋮, tieni-premuto e tasto destro: lo stesso menu (vedi sopra). -->
                    <div v-if="!bulk.active.value" class="absolute right-1 top-1 z-[1]">
                        <TalosRowActions
                            :ref="(istanza) => registraMenu(session.id, istanza)"
                            :test-id="`talos-chats-menu-${session.id}`"
                            :titolo="sessionTitle(session)"
                            :label="tTesto('chats.actionsFor', { title: sessionTitle(session) })"
                            :items="menuFor({ archived: true })"
                            @select="(action) => act({ id: session.id, title: sessionTitle(session), archived: true }, action)"
                        />
                    </div>
                        <button
                            type="button"
                            data-testid="talos-chats-archived-open"
                            class="talos-pressable flex min-h-14 w-full min-w-0 items-start gap-2.5 rounded-xl px-2 py-3 pr-13 text-left [&[aria-pressed]]:pr-2 hover:bg-[var(--talos-panel)] aria-pressed:bg-[var(--talos-active)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--talos-ring)]"
                            :aria-pressed="bulk.active.value ? bulk.isSelected(session.id) : undefined"
                            @click="tapSession(session.id)"
                        >
                            <span v-if="bulk.active.value" class="mt-px flex size-5 shrink-0 items-center justify-center rounded-full border-2" :class="bulk.isSelected(session.id) ? 'border-[var(--talos-accent)] bg-[var(--talos-accent)] text-[var(--talos-accent-text)]' : 'border-[var(--talos-border)]'" aria-hidden="true">
                                <Check v-if="bulk.isSelected(session.id)" class="size-3.5" />
                            </span>
                            <span class="flex min-w-0 flex-1 flex-col items-start gap-1">
                                <span data-testid="talos-chats-row-title" class="line-clamp-2 w-full min-w-0 wrap-anywhere text-base font-semibold leading-snug tracking-[-0.012em] text-[var(--talos-text)]">{{ sessionTitle(session) }}</span>
                                <span v-if="sessionExcerpt(session.id)" class="line-clamp-3 w-full wrap-anywhere text-sm text-[var(--talos-muted)]" data-testid="talos-chat-search-excerpt">{{ sessionExcerpt(session.id) }}</span>
                                <span class="flex w-full min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[length:calc(0.78125rem*var(--talos-ui-scale,1))] leading-snug text-[var(--talos-muted)]" data-testid="talos-chats-row-meta">
                                    <span v-if="session.updated_at" class="tabular-nums" data-testid="talos-chats-row-time">{{ updatedAt(session.updated_at) }}</span>
                                    <span v-if="modelloDellaRiga(session)" class="inline-flex min-w-0 max-w-full items-start gap-1" data-testid="talos-chats-row-model">
                                        <span v-if="modelloDellaRiga(session)!.fornitore" aria-hidden="true" class="inline-flex shrink-0">
                                            <TalosMobileProviderIcon :provider="modelloDellaRiga(session)!.fornitore!" compatto />
                                        </span>
                                        <span class="line-clamp-2 min-w-0 wrap-anywhere">{{ modelloDellaRiga(session)!.nome }}</span>
                                    </span>
                                    <Paperclip v-if="conAllegati.has(session.id)" role="img" data-testid="talos-chats-row-attachments" :aria-label="t('chats.hasAttachments')" class="size-3.5 shrink-0" />
                                    <FileText v-if="conGenerati.has(session.id)" role="img" data-testid="talos-chats-row-generated" :aria-label="t('chats.hasGenerated')" class="size-3.5 shrink-0" />
                                </span>
                            </span>
                        </button>
                    </li>
                </ul>
            </section>
        </div>

        <!-- ⛔ Owner 2026-07-24 aveva messo qui «Nuova chat» flottante (stile Claude). Owner 2026-09-25 (A3-84,
             «come le stazioni»): «Nuova» sta accanto al titolo sul telefono e nella riga degli strumenti sul tablet.
             TOLTO, non nascosto: due «Nuova» nella stessa schermata sarebbero un doppione. -->

        <!-- F5.1 — hold dropdown: one menu for the held row -->
        

        <!-- F5.2: device-proven manual dialogs (reka-ui never rendered on
             the owner's WebView). -->
        <TalosMobileConfirmDialog
            v-if="renameTarget !== null"
            :title="t('chats.renameTitle')"
            :description="t('chat.renameDescription')"
            @close="renameTarget = null"
        >
            <input
                ref="renameInput"
                v-model="renameValue"
                :aria-label="t('chat.chatName')"
                class="min-h-touch w-full rounded-md border border-[var(--talos-border)] bg-[var(--talos-input,var(--talos-background))] px-3 text-sm text-[var(--talos-text)] outline-none focus:border-[var(--talos-accent)]"
                @keydown.enter.prevent="submitRename"
            >
            <p v-if="actionError" role="alert" class="text-xs leading-5 text-[var(--talos-danger,#dc5b5b)]">{{ actionError }}</p>
            <template #footer>
                <Button type="button" variant="ghost" @click="renameTarget = null"><X class="size-4" aria-hidden="true" /> {{ t('common.cancel') }}</Button>
                <Button type="button" :disabled="!renameValue.trim() || actionBusy" @click="submitRename">
                    <Check class="size-4" aria-hidden="true" /> {{ t('common.save') }}
                </Button>
            </template>
        </TalosMobileConfirmDialog>

        <TalosMobileDeleteChatDialog
            v-if="deleteTarget !== null"
            :title="deleteTarget?.title ?? ''"
            :plan="deletePlan"
            :busy="actionBusy"
            @close="deleteTarget = null"
            @confirm="confirmDelete"
        />

        <TalosMobileConfirmDialog
            v-if="bulkDeleteOpen"
            :title="t('chats.bulkDeleteTitle')"
            :description="bulkDeleteDescription()"
            @close="actionBusy ? undefined : bulkDeleteOpen = false"
        >
            <label
                v-if="talosCleanupCount(bulkPlan) > 0"
                class="talos-pressable flex min-h-touch items-start gap-3 rounded-lg px-1 py-2 text-left"
                :class="actionBusy ? 'pointer-events-none opacity-60' : ''"
                data-testid="talos-chats-bulk-media"
            >
                <TalosThemedCheckbox v-model="bulkDeleteMedia" tone="danger" class="mt-0.5" :disabled="actionBusy" />
                <span class="text-sm leading-5">
                    {{ t('chats.bulkDeleteFiles') }}
                    <span class="block text-xs text-[var(--talos-muted)]">{{ cleanupDescription(bulkPlan) }} {{ t('chats.inLibrary') }}</span>
                </span>
            </label>
            <template #footer>
                <Button type="button" variant="ghost" :disabled="actionBusy" @click="bulkDeleteOpen = false"><X class="size-4" aria-hidden="true" /> {{ t('common.cancel') }}</Button>
                <Button type="button" variant="destructive" :class="TALOS_DANGER_ACTION_CLASS" data-testid="talos-chats-bulk-delete-confirm" :disabled="actionBusy" @click="confirmBulkDelete">
                    <LoaderCircle v-if="actionBusy" class="size-4 animate-spin" aria-hidden="true" />
                    <Trash2 v-else class="size-4" aria-hidden="true" />
                    {{ actionBusy ? t('chat.deleting') : t('common.delete') }}
                </Button>
            </template>
        </TalosMobileConfirmDialog>
    </div>
</template>

<style>
/* Solo fra chat vicine: nessun filetto contro il titolo della fascia o sopra le azioni. */
.talos-chats-list > .talos-holdable + .talos-holdable::before {
    content: "";
    position: absolute;
    inset: 0 var(--talos-space-inline) auto;
    height: 1px;
    background: color-mix(in srgb, var(--talos-text) 14%, transparent);
    pointer-events: none;
}

/*
 * ⭐ P4-bis — owner 02/10/2026, dopo la foto del telefono: «la barra in telefono deve stare accanto al pulsante menu».
 * Sul telefono la stazione vive nel foglio (`TalosMobileToolSheet.vue`, `data-under-controls="true"`): la barra della
 * selezione sale nella riga dei comandi, accanto al pulsante del menu, come la barra contestuale di Material/Gmail che
 * prende il posto della barra in alto. Misure della riga: margine 0.75rem, pulsante 3rem a `max(0.5rem, safe-area)`
 * dall'alto (Pad: 40-88 px); la barra è alta ~58 px ⇒ centrata sul pulsante con −5 px, e parte dopo il pulsante più
 * 0.5rem (4.25rem). Sopra i comandi del foglio (`z-20`), così copre anche il titolo che compare scorrendo.
 * Sul tablet (niente foglio) resta `sticky` in cima alla lista.
 */
.talos-sheet-body[data-under-controls="true"] .talos-chats-selection-bar {
    position: fixed;
    top: calc(max(0.5rem, env(safe-area-inset-top)) - 5px);
    left: 4.25rem;
    right: 0.75rem;
    margin: 0;
    z-index: 30;
}
</style>
