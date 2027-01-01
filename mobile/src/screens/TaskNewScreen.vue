<script lang="ts">
/** Ciò che era scritto quando il modulo ha mandato alle impostazioni: si ritrova al ritorno, una volta. Solo in memoria. */
let bozza: { chiave: string | null, salvati: string, valori: [string, unknown][] } | null = null
</script>

<script setup lang="ts">
/**
 * Il modulo di un'attività — lo stesso per scriverne una nuova e per
 * correggerne una che c'è.
 *
 * ## ⛔ U-13 — perché «Modifica» apre QUESTA pagina, non un editor suo
 *
 * Perché sono la stessa cosa: due campi, una pianificazione e un salvataggio.
 * Due schermate per lo stesso gesto divergono — una prende un `maxlength`,
 * l'altra no; una sa impostare la ricorrenza, l'altra no — e chi ha imparato a
 * scrivere un'attività dovrebbe imparare una seconda volta per correggerla.
 * Cambiano tre cose e sono tutte parole: il titolo della cornice, il verbo del
 * pulsante, e dove si torna dopo. È esattamente la scelta già fatta per le note
 * (`NoteNewScreen.vue`, U-11), e copiarla è il punto.
 *
 * ## ⛔ Prima, correggere un'attività non si poteva affatto
 *
 * Non c'era una rotta, non c'era un pulsante, e l'unico modo di cambiare un
 * refuso nel titolo era cancellare e rifare — cioè cambiare identità
 * all'attività, e perdere con lei lo storico, la pianificazione e il legame con
 * l'esecuzione che l'aveva generata. Il metodo `update` del deposito esisteva
 * da sempre; mancava la porta.
 *
 * ## La priorità NON si chiede qui
 *
 * Nasce `normal` e la si cambia dalla pagina dell'attività, dove c'è il suo
 * controllo: chiederla al momento della scrittura costringe a giudicare una
 * cosa che non si è ancora finita di descrivere, e nella pratica produce
 * «alta» su tutto. In correzione il valore resta quello che era — questo
 * modulo non lo tocca, e `update` lascia stare i campi che non riceve.
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { useRoute, useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { CalendarClock, Plus } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import { useChatController } from '@/stores/chatController'
import { talosNotify } from '@/stores/notificationCentre'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import '@/components/talos/tasks/taskViews.css'
import { TALOS_SHEET_CONTEXT_KEY } from '@/lib/sheetContext'
import { talosTaskScheduleSummary } from '@/components/talos/tasks/taskShape'
import type { TalosLocalTask } from '@/repositories/chatRepository'
import TalosTaskScheduleFields from '@/components/talos/tasks/TalosTaskScheduleFields.vue'
import {
    TALOS_TASK_MIN_INTERVAL_MINUTES,
    talosIsValidSchedule,
    talosParseSchedule,
    talosSerializeSchedule,
    type TalosTaskSchedule,
} from '@/lib/tasks/schedule'
import { talosTaskReadiness } from '@/services/taskSchedules'
import { openTalosAppSettings } from '@/services/devicePermissions'

const controller = useChatController()
const router = useRouter()
const route = useRoute()
const { t, locale } = useTalosI18n()
const insideSheet = inject(TALOS_SHEET_CONTEXT_KEY, false)
const warningId = useId()
const validationId = useId()

/** Il modo lo decide la ROTTA, non una prop: l'indirizzo è già la verità. */
const idInCorrezione = computed(() => (
    route.name === 'task-edit' ? String(route.params.id ?? '') : ''
))
const correggendo = computed(() => idInCorrezione.value.length > 0)

// The warning describes what is on disk, even after the user edits the draft.
const original = shallowRef<TalosLocalTask | null>(null)
const previousTime = computed(() => original.value
    ? talosTaskScheduleSummary({ ...original.value, paused: false }, {
        none: t('tasks.scheduleNone'),
        paused: t('tasks.state.paused'),
        everyMinutes: (minutes) => t('tasks.scheduleEvery', { minutes }),
        daily: t('tasks.scheduleDaily'),
        weekly: t('tasks.scheduleWeekly'),
    }, locale.value)
    : '')

const title = ref('')
const description = ref('')
const saving = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)
/** The task could not be read: saving this form would erase its details, schedule and instruction. */
const unread = ref(false)

/**
 * La pianificazione nasce SPENTA e con dei valori già dentro.
 *
 * Spenta perché un'attività su tre è un promemoria che non si ripete, e non deve
 * pagare sei campi per esistere. Già riempita perché nel momento in cui qualcuno
 * accende l'interruttore, «ogni giorno alle 9» è la cosa che vuole nove volte su
 * dieci — e trovare un modulo vuoto da compilare è il modo di far chiudere la
 * pagina.
 */
/** Una funzione e non un oggetto: ogni modulo vuoto riceve la SUA copia dei valori di serie. */
function pianificazioneDiSerie(): TalosTaskSchedule {
    return {
        kind: 'daily',
        at: '09:00',
        days: [1, 2, 3, 4, 5],
        everyMinutes: TALOS_TASK_MIN_INTERVAL_MINUTES * 4,
    }
}

const scheduleOn = ref(false)
const instruction = ref('')
const schedule = ref<TalosTaskSchedule>(pianificazioneDiSerie())
const schedulePanel = shallowRef<HTMLElement | null>(null)
const removing = computed(() => !scheduleOn.value && original.value !== null)

// On small screens the warning would open underneath Save. Keep focus on the switch.
watch(removing, (active) => {
    if (active) schedulePanel.value?.scrollIntoView?.({ block: 'start' })
}, { flush: 'post' })

/**
 * Con la pianificazione accesa servono ANCHE l'istruzione e una ricorrenza
 * eseguibile. Senza istruzione l'attività partirebbe e non saprebbe cosa fare;
 * con una ricorrenza a metà non partirebbe mai, e nell'elenco sembrerebbe attiva.
 */
const canSave = computed(() => {
    if (title.value.trim().length === 0 || saving.value || loading.value || unread.value) return false
    if (!scheduleOn.value) return true
    return instruction.value.trim().length > 0 && talosIsValidSchedule(schedule.value)
})

const validation = computed(() => {
    if (loading.value || saving.value || unread.value) return ''
    if (!title.value.trim()) return t('tasks.titleRequired')
    if (!scheduleOn.value) return ''
    if (!instruction.value.trim()) return t('tasks.schedule.instructionRequired')
    if (talosIsValidSchedule(schedule.value)) return ''
    const { kind, at, date, days } = schedule.value
    if (kind === 'interval') return t('tasks.shortInterval', { minutes: TALOS_TASK_MIN_INTERVAL_MINUTES })
    if (!at) return t('tasks.chooseTime')
    if (kind === 'once' && !date) return t('tasks.chooseDate')
    if (kind === 'weekly' && !days?.length) return t('tasks.chooseDay')
    return t('tasks.schedule.incomplete')
})

/**
 * ⛔ COD-G1-STATO-03 (Pad, 14/10/2026) — il modulo si RIEMPIE da capo a ogni rotta.
 *
 * `/tasks/<id>/edit` e `/tasks/new` hanno lo stesso componente, e vue-router
 * riusa l'istanza quando si passa dall'una all'altra: `onMounted` non riparte
 * (https://router.vuejs.org/guide/essentials/dynamic-matching.html, «Reacting
 * to Params Changes»). «Nuova attività» avrebbe mostrato l'attività appena
 * corretta — pianificazione e istruzione comprese — col tasto acceso. Ora ogni
 * modo parte dai valori di serie, e la correzione ricarica l'attività
 * dell'indirizzo. Stessa cura di `NoteNewScreen.vue`.
 *
 * Il contatore `giro` scarta una lettura arrivata tardi: da «modifica A» a
 * «modifica B» in fretta, la lista di A non deve sovrascrivere B.
 */
let giro = 0

async function caricaModulo(id: string): Promise<void> {
    const mio = ++giro
    original.value = null
    title.value = ''
    description.value = ''
    instruction.value = ''
    scheduleOn.value = false
    schedule.value = pianificazioneDiSerie()
    error.value = null
    unread.value = false
    loading.value = id.length > 0
    if (!id) return
    try {
        const tutte = await controller.tasks.list()
        if (mio !== giro) return
        const trovata = tutte.find((entry) => entry.id === id)
        // Se non c'è, non si apre un modulo vuoto che al salvataggio
        // fallirebbe: si torna all'elenco, che è l'unico posto onesto.
        if (!trovata) {
            await router.replace({ name: 'tasks' })
            return
        }
        title.value = trovata.title
        description.value = trovata.description ?? ''
        instruction.value = trovata.instruction ?? ''
        const salvata = talosParseSchedule(trovata.schedule_json)
        if (salvata) {
            original.value = { ...trovata }
            scheduleOn.value = true
            // ⛔ Si parte dai valori di serie e si sovrascrive con quelli
            // salvati: una ricorrenza `daily` non porta con sé i giorni della
            // settimana, e lasciare `days` vuoto farebbe apparire il modulo
            // «A giorni scelti» come se nessun giorno fosse mai stato scelto.
            schedule.value = { ...schedule.value, ...salvata }
        }
    } catch (cause) {
        if (mio !== giro) return
        unread.value = true
        error.value = cause instanceof Error && cause.message ? cause.message : String(cause)
    } finally {
        if (mio === giro) {
            loading.value = false
            salvati = idInCorrezione.value ? JSON.stringify(Object.values(campi).map((campo) => campo.value)) : ''
        }
    }
}

/** The row as it was read: a draft of an edit is good only while the row is still that one. */
let salvati = ''
const campi = { title, description, instruction, scheduleOn, schedule }
function tieniBozza(): void {
    bozza = { chiave: chiaveModulo.value, salvati, valori: Object.entries(campi).map(([nome, campo]) => [nome, campo.value]) }
}
onMounted(async () => {
    const tenuta = bozza
    bozza = null
    await caricaModulo(idInCorrezione.value)
    if (!tenuta || tenuta.chiave !== chiaveModulo.value || unread.value || tenuta.salvati !== salvati) return
    for (const [nome, valore] of tenuta.valori) campi[nome as keyof typeof campi].value = valore as never
})

/**
 * La chiave è il MODO di questa pagina, e vale solo sulle sue due rotte: mentre
 * si esce verso un'altra pagina la rotta cambia prima che il modulo sparisca, e
 * svuotarlo lì sarebbe lavoro inutile.
 */
const chiaveModulo = computed(() => {
    if (route.name === 'task-new') return 'new'
    if (route.name === 'task-edit') return `edit:${idInCorrezione.value}`
    return null
})

watch(chiaveModulo, (chiave) => {
    if (chiave !== null) void caricaModulo(idInCorrezione.value)
})

/**
 * Che cosa manca perché parta davvero, detto PRIMA di salvare e non dopo: il blocco dell'app, le notifiche, il modello.
 * Si richiede anche tornando nell'app, perché le notifiche si consentono nelle impostazioni di Android.
 */
const pronta = shallowRef<Awaited<ReturnType<typeof talosTaskReadiness>> | null>(null)
async function controllaPartenza(): Promise<void> {
    if (!scheduleOn.value) return
    const modello = schedule.value.model
    const esito = await talosTaskReadiness(modello)
    if (scheduleOn.value && modello === schedule.value.model) pronta.value = esito
}
const alRitorno = () => { if (document.visibilityState === 'visible') void controllaPartenza() }
watch(() => [scheduleOn.value, schedule.value.model], () => void controllaPartenza())
onMounted(() => document.addEventListener('visibilitychange', alRitorno))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alRitorno))
const RIMEDI = {
    model: { testo: 'tasks.openModels', apri: () => { tieniBozza(); return router.push({ name: 'settings-models-local' }) } },
    notifications: { testo: 'tasks.openNotifications', apri: () => openTalosAppSettings('notifications') },
    locked: { testo: 'tasks.openLock', apri: () => { tieniBozza(); return router.push({ name: 'settings', query: { tab: 'account' } }) } },
} as const
const manca = computed(() => (scheduleOn.value ? pronta.value?.reason ?? null : null))
const rimedio = computed(() => (manca.value && manca.value in RIMEDI ? RIMEDI[manca.value as keyof typeof RIMEDI] : null))
const daScegliere = computed(() => {
    const modelli = pronta.value?.models ?? []
    return modelli.length > 1 || (modelli.length > 0 && !pronta.value?.model) ? modelli : []
})

async function submit(): Promise<void> {
    if (!canSave.value) return
    saving.value = true
    error.value = null
    try {
        // Spenta significa NON pianificata, non «pianificata e ferma»: chi
        // riaccende l'interruttore più tardi ricomincia da quello che decide
        // allora, non da un residuo dimenticato qui. ⛔ «Pianificata e ferma»
        // esiste, ed è un'altra cosa: è la PAUSA (U-17), che si mette dalla
        // pagina dell'attività e lascia tutto scritto.
        const schedule_json = scheduleOn.value ? talosSerializeSchedule(schedule.value) : null
        const istruzione = scheduleOn.value ? instruction.value.trim() : null
        // Vuota e assente sono la stessa cosa: una descrizione fatta di spazi
        // occuperebbe la riga del dettaglio senza dire niente.
        const descrizione = description.value.trim() || null

        if (correggendo.value) {
            await controller.tasks.update(idInCorrezione.value, {
                title: title.value.trim(),
                description: descrizione,
                schedule_json,
                instruction: istruzione,
            })
            // Si torna all'ATTIVITÀ, non all'elenco: è quella che si stava
            // guardando, ed è lì che si verifica di aver corretto la cosa
            // giusta. `replace` perché il modulo non deve restare nella
            // cronologia: Indietro dall'attività va all'elenco, non di nuovo qui.
            await router.replace({ name: 'task-item', params: { id: idInCorrezione.value } })
            return
        }

        await controller.tasks.create({
            title: title.value.trim(),
            description: descrizione,
            run_id: null,
            priority: 'normal',
            schedule_json,
            instruction: istruzione,
        })
        /*
         * Peso `log`: nel registro sì, in faccia no.
         *
         * Chi ha appena premuto «Crea» sta guardando lo schermo, e la conferma
         * ce l'ha già — la pagina si chiude e l'attività compare nell'elenco.
         * Un avviso in cima direbbe una cosa che si sta vedendo, e la ricerca
         * sulle notifiche è netta: un avviso che non aggiunge niente insegna a
         * ignorare anche quelli che aggiungono. Resta però nel centro
         * notifiche, perché «cosa è successo oggi» deve poter essere riletto.
         */
        talosNotify({
            // La chiave porta il TITOLO: il registro collassa per chiave, e con
            // una chiave sola due creazioni diverse diventerebbero una riga
            // con «×2» — cioè un registro che non dice cosa è stato creato.
            key: `task:created:${title.value.trim()}`,
            channel: 'jobs',
            weight: 'log',
            // Written by the person: a trace in the feed, never a badge. Same
            // rule as NoteNewScreen (12/09/2026): notifications answer to what the
            // model did, not to what you just typed yourself.
            origin: 'person',
            title: t('tasks.add'),
            body: title.value.trim(),
            at: Date.now(),
        })
        await router.replace({ name: 'tasks' })
    } catch (cause) {
        error.value = cause instanceof Error && cause.message ? cause.message : String(cause)
    } finally {
        saving.value = false
    }
}

/** Annullare vuol dire tornare da dove si è arrivati, qualunque sia. */
function annulla(): void {
    router.back()
}

/** U-14 — l'onda che parte dal dito, sulle azioni di questa pagina. */
const onda = useTalosTouchWave()
</script>


<template>
    <TalosMobileScreen
        :title="correggendo ? t('tasks.editTitle') : t('tasks.add')"
        data-testid="talos-task-new-screen"
        edge-to-edge
    >
        <form
            class="task-view task-editor"
            :data-editing="correggendo"
            :aria-busy="loading || saving"
            @submit.prevent="submit"
        >
            <div class="task-scroll">
                <TalosMobilePageHeader
                    v-if="insideSheet"
                    class="task-heading"
                    :title="correggendo ? t('tasks.editTitle') : t('tasks.add')"
                />
                <div class="task-columns">
                    <div class="task-fields">
                        <label class="task-field">
                            {{ t('tasks.fieldTitle') }}
                            <input
                                v-model="title"
                                data-testid="talos-task-title"
                                maxlength="255"
                                :aria-label="t('tasks.title')"
                                :placeholder="t('tasks.titlePlaceholder')"
                            >
                        </label>
                        <label class="task-field">
                            {{ t('tasks.descriptionOptional') }}
                            <textarea
                                v-model="description"
                                data-testid="talos-task-description"
                                :aria-label="t('tasks.descriptionOptional')"
                                :placeholder="t('tasks.detailsPlaceholder')"
                                rows="5"
                            />
                            <small>{{ t('tasks.checklistHint') }}</small>
                        </label>
                    </div>
                    <div ref="schedulePanel" class="task-panel task-fields">
                        <TalosTaskScheduleFields
                            v-model:enabled="scheduleOn"
                            v-model:instruction="instruction"
                            v-model:schedule="schedule"
                        />
                        <template v-if="scheduleOn">
                            <p class="task-hint" data-testid="talos-task-alone-hint">{{ t('tasks.aloneHint') }}</p>
                            <label v-if="daScegliere.length" class="task-field">
                                {{ t('tasks.aloneModel') }}
                                <select
                                    data-testid="talos-task-alone-model"
                                    :value="pronta?.model?.path ?? ''"
                                    @change="schedule = { ...schedule, model: ($event.target as HTMLSelectElement).value }"
                                >
                                    <option v-if="!pronta?.model" value="" disabled />
                                    <option v-for="modello in daScegliere" :key="modello.path" :value="modello.path">{{ modello.name }}</option>
                                </select>
                            </label>
                            <div v-if="manca" role="status" class="task-next" data-testid="talos-task-alone-missing">
                                <p>{{ t('tasks.why.' + manca) }}</p>
                                <Button
                                    v-if="rimedio"
                                    type="button"
                                    variant="outline"
                                    data-testid="talos-task-alone-open"
                                    class="talos-pressable talos-wave-host"
                                    @click="rimedio.apri()"
                                    @pointerdown="onda.onPointerDown"
                                >
                                    {{ t(rimedio.testo) }}
                                </Button>
                            </div>
                        </template>
                        <section
                            v-if="removing && original"
                            :id="warningId"
                            role="status"
                            class="task-removal"
                            data-testid="talos-task-plan-removal"
                        >
                            <h2><CalendarClock aria-hidden="true" />{{ t('tasks.editRemoval') }}</h2>
                            <p>{{ t('tasks.removalDetails') }}</p>
                            <dl>
                                <dt>{{ t('tasks.schedule.section') }}</dt>
                                <dd>{{ previousTime }}</dd>
                                <dt>{{ t('tasks.instructionLabel') }}</dt>
                                <dd>{{ original.instruction || t('tasks.instructionNone') }}</dd>
                            </dl>
                            <p>{{ original.paused ? t('tasks.keepPaused') : t('tasks.keepWithPause') }}</p>
                        </section>
                        <p v-else-if="original?.paused" class="task-hint">{{ t('tasks.schedulePaused') }}</p>
                    </div>
                </div>
                <p v-if="error" role="alert" data-testid="talos-task-new-error" class="task-error">{{ error }}</p>
            </div>
            <footer class="task-save-bar">
                <p :id="validationId" role="status" data-testid="talos-task-validation" class="task-hint">
                    {{ validation }}
                </p>
                <div class="task-actions">
                    <Button
                        type="button"
                        variant="outline"
                        data-testid="talos-task-cancel"
                        class="talos-pressable talos-wave-host"
                        @click="annulla"
                        @pointerdown="onda.onPointerDown"
                    >
                        {{ t('common.cancel') }}
                    </Button>
                    <Button
                        type="submit"
                        data-testid="talos-task-save"
                        :aria-describedby="removing ? warningId : validation ? validationId : undefined"
                        :disabled="!canSave"
                        class="talos-pressable talos-wave-host task-primary"
                        @pointerdown="onda.onPointerDown"
                    >
                        <Plus v-if="!correggendo" class="size-4" aria-hidden="true" />
                        {{ correggendo ? t('common.save') : t('common.create') }}
                    </Button>
                </div>
            </footer>
        </form>
    </TalosMobileScreen>
</template>
