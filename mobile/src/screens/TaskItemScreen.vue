<script setup lang="ts">
/**
 * Un'attività, per intero, con il suo indirizzo — nella forma del mockup
 * «Talos Calm Finale» (`personalityDetail`, `app.js:236`).
 *
 * Owner 2026-08-04: «ogni scheda apre una pagina dedicata, il pulsante indietro
 * va alla precedente, dev'essere lineare». La pagina non è solo coerenza: la
 * scheda ANTICIPA e la pagina CONTIENE, che è il lavoro che ognuna delle due sa
 * fare bene.
 *
 * ## Cosa c'era, e perché non bastava
 *
 * Un titolo, una pastiglia con dentro `todo · normal` — i valori grezzi del
 * database, in inglese, scritti addosso a chi legge — la descrizione, e un
 * «Elimina». Non si poteva correggere, non si poteva esportare, non si vedeva
 * la pianificazione benché fosse il motivo per cui l'attività esiste, e i punti
 * spuntabili erano testo morto.
 *
 * ## Le quattro cose che questa pagina fa, e nessun'altra può fare
 *
 * 1. **spuntare i punti** — decisione dell'owner, 12/09/2026: nelle note le
 *    caselle sono un segno, qui sono azioni. Spuntare l'ultimo completa
 *    l'attività; togliere una spunta a una completata la riapre;
 * 2. **cambiare stato e priorità** — con due controlli nativi, non con una fila
 *    di bottoni: sono scelte fra alternative, e un `select` è la forma che le
 *    dice. «In corso» si imposta da qui (owner) e dal menu della riga;
 * 3. **fermare e riprendere la ricorrenza** — U-17, senza cancellarla;
 * 4. **portarla fuori** — «Esporta testo», la stessa porta delle note.
 *
 * ## ⛔ Cosa del mockup NON si porta
 *
 * «Simula esecuzione». Nel mockup è un bottone che finge: non esegue niente e
 * lo dichiara nella frase accanto. Qui un bottone con quel nome o non farebbe
 * nulla — ed è la cosa peggiore che un bottone possa fare — o farebbe partire
 * un'esecuzione vera, che è una funzione diversa e non è questa.
 *
 * ## Perché la conferma dell'eliminazione è in LINEA
 *
 * Perché l'attività è tutta sullo schermo mentre si decide. Dall'ELENCO, dove
 * si vedono due righe, la conferma è invece una finestra vera — stessa regola
 * delle note, stessi due posti.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
    CalendarClock, CheckSquare, Download, SquarePen, Trash2,
} from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { useChatController } from '@/stores/chatController'
import { Button } from '@/components/ui/button'
import { TALOS_DANGER_ACTION_CLASS } from '@/lib/dangerAction'
import { talosNotify } from '@/stores/notificationCentre'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import '@/components/talos/tasks/taskViews.css'
import TalosMobileTaskCheck from '@/components/talos/tasks/TalosMobileTaskCheck.vue'
import TalosMobileTaskChecklist from '@/components/talos/tasks/TalosMobileTaskChecklist.vue'
import TalosMobileTaskState from '@/components/talos/tasks/TalosMobileTaskState.vue'
import { exportTalosTaskText } from '@/components/talos/tasks/taskExport'
import {
    talosTaskChecklist,
    talosTaskIsScheduled,
    talosTaskScheduleSummary,
    talosTaskState,
    talosTaskToggleCheck,
} from '@/components/talos/tasks/taskShape'
import { talosNextRunAt, talosParseSchedule } from '@/lib/tasks/schedule'
import { talosTasksRestarted } from '@/services/taskRuns'
import { talosTaskLastRun } from '@/services/taskSchedules'
import type { TalosLocalTask, TalosTaskPriority, TalosTaskStatus } from '@/repositories/chatRepository'

const route = useRoute()
const router = useRouter()
const { t, tTesto, locale } = useTalosI18n()
const controller = useChatController()

const item = ref<TalosLocalTask | null>(null)
const loading = ref(true)
/** Le partenze si erano rotte e sono state rimesse in ordine. Il telefono risponde sì una volta sola, a un'attività che parte. */
const ripartite = ref(false)
let uscita = false
onBeforeUnmount(() => { uscita = true })
const salvando = ref(false)
const confirming = ref(false)
const exportError = ref<string | null>(null)
const deleteError = ref<string | null>(null)

function setConfirmation(open: boolean): void {
    exportError.value = null
    deleteError.value = null
    confirming.value = open
}

const error = ref<string | null>(null)

const id = computed(() => String(route.params.id ?? ''))

const checklist = computed(() => talosTaskChecklist(item.value?.description))
const fatti = computed(() => checklist.value.filter((punto) => punto.done).length)
const pianificata = computed(() => (item.value ? talosTaskIsScheduled(item.value) : false))
const schedule = computed(() => (item.value ? talosParseSchedule(item.value.schedule_json) : null))

const ricorrenza = computed(() => (item.value
    ? talosTaskScheduleSummary({ ...item.value, paused: false }, {
        none: t('tasks.scheduleNone'),
        paused: t('tasks.state.paused'),
        everyMinutes: (minutes: number) => t('tasks.scheduleEvery', { minutes }),
        daily: t('tasks.scheduleDaily'),
        weekly: t('tasks.scheduleWeekly'),
    }, locale.value)
    : ''))

const stato = computed(() => (item.value ? talosTaskState(item.value) : 'todo'))

/** Perché non parte più, e che cosa ha risposto l'ultima volta: si leggono qui anche se la notifica è già sparita. */
const fermata = computed(() => (item.value && !item.value.paused && item.value.status !== 'done' ? schedule.value?.stopped ?? null : null))
const ultima = computed(() => (item.value ? talosTaskLastRun(item.value) ?? null : null))
const ultimaData = computed(() => (ultima.value
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(ultima.value.at) : ''))

/** Con l'ora già passata, o senza più il suo modello, riprovare uguale non basta: si apre il modulo. */
async function pianificaDiNuovo(): Promise<void> {
    const corrente = item.value
    const piano = schedule.value
    if (!corrente || !piano) return
    const adesso = Date.now()
    if (piano.stopped === 'model' || (piano.kind === 'once' && (talosNextRunAt(piano, adesso) ?? 0) <= adesso)) {
        await router.push({ name: 'task-edit', params: { id: corrente.id } })
        return
    }
    error.value = null
    try {
        item.value = await controller.tasks.update(corrente.id, { paused: false })
    } catch (cause) {
        error.value = describeError(cause)
    }
}

function describeError(cause: unknown): string {
    return cause instanceof Error && cause.message ? cause.message : String(cause)
}

/**
 * ⛔ Si rilegge dal deposito, non si modifica la copia in mano.
 *
 * È la sola riga che sa com'è andata davvero: `updated_at` si muove, e una
 * scrittura che fallisce a metà lascerebbe lo schermo a raccontare un
 * cambiamento che non c'è stato.
 */
async function load(): Promise<void> {
    try {
        const tutte = await controller.tasks.list()
        item.value = tutte.find((entry) => entry.id === id.value) ?? null
    } catch (cause) {
        error.value = describeError(cause)
    }
}

onMounted(async () => {
    // `finally`: anche una lista che FALLISCE è una risposta. Lasciando
    // `loading` a vero dopo un errore la pagina resterebbe su «Carico…» per
    // sempre, con l'errore che nessuno vedrebbe mai.
    try {
        await load()
    } finally {
        loading.value = false
    }
    // Chi è già uscito non lo leggerebbe, e il telefono non lo ripete.
    if (!uscita && schedule.value && !item.value?.paused && item.value?.status !== 'done') ripartite.value = await talosTasksRestarted()
})

/** La casella in testa: completa in un tocco, e riapre con lo stesso tocco. */
async function alternaCompletata(): Promise<void> {
    const corrente = item.value
    if (!corrente) return
    await cambiaStato(corrente.status === 'done' ? 'todo' : 'done')
}

async function cambiaStato(status: TalosTaskStatus): Promise<void> {
    const corrente = item.value
    if (!corrente || corrente.status === status) return
    error.value = null
    try {
        item.value = await controller.tasks.setStatus(corrente.id, status)
    } catch (cause) {
        error.value = describeError(cause)
    }
}

async function cambiaPriorita(priority: TalosTaskPriority): Promise<void> {
    const corrente = item.value
    if (!corrente || corrente.priority === priority) return
    error.value = null
    try {
        item.value = await controller.tasks.update(corrente.id, { priority })
    } catch (cause) {
        error.value = describeError(cause)
    }
}

/**
 * U-17 — ferma la ricorrenza, senza cancellarla.
 *
 * ⛔ NON tocca `schedule_json`: istruzione, giorni e ora restano scritti. È la
 * differenza fra «fermala fino a lunedì» e «non deve più ripetersi», e finché
 * ce n'era una sola la prima costava la seconda.
 */
async function alternaPausa(): Promise<void> {
    const corrente = item.value
    if (!corrente) return
    error.value = null
    try {
        item.value = await controller.tasks.update(corrente.id, { paused: !corrente.paused })
    } catch (cause) {
        error.value = describeError(cause)
    }
}

/**
 * Un punto spuntato, e cosa ne consegue.
 *
 * ⛔ La riga si riscrive dentro `talosTaskToggleCheck`, che tocca solo i
 * quattro caratteri del riquadro: rimontare la riga da capo normalizzerebbe il
 * rientro di chi l'ha scritta, e una spunta non è il momento per riformattare
 * il testo di qualcun altro. `null` vuol dire «quella riga non è una casella» —
 * succede se la descrizione è cambiata sotto — e allora non si scrive niente.
 *
 * ⛔ Lo STATO segue i punti, come nel mockup (`app.js:346`): spuntato l'ultimo
 * l'attività è completata, e togliendo una spunta a una completata torna da
 * fare. È la sola cosa che rende le caselle un'azione invece che un segno — se
 * spuntare tutto lasciasse l'attività aperta, chi ha finito dovrebbe dirlo due
 * volte.
 */
async function alternaPunto(index: number): Promise<void> {
    const corrente = item.value
    if (!corrente || salvando.value) return
    const descrizione = talosTaskToggleCheck(corrente.description, index)
    if (descrizione === null) return
    salvando.value = true
    error.value = null
    try {
        const aggiornata = await controller.tasks.update(corrente.id, { description: descrizione })
        item.value = aggiornata
        const punti = talosTaskChecklist(descrizione)
        if (punti.length > 0 && punti.every((punto) => punto.done)) {
            if (aggiornata.status !== 'done') await cambiaStato('done')
        } else if (aggiornata.status === 'done') {
            await cambiaStato('todo')
        }
    } catch (cause) {
        error.value = describeError(cause)
    } finally {
        salvando.value = false
    }
}

async function esporta(): Promise<void> {
    const corrente = item.value
    if (!corrente) return
    exportError.value = null
    try {
        const esito = await exportTalosTaskText(corrente, t('tasks.exportText'))
        // Il foglio di Android l'ha già visto: ridirglielo sarebbe rumore. Il
        // ripiego invece va detto, perché è successo qualcosa di diverso da
        // quello che il pulsante prometteva.
        if (esito !== 'copied') return
        talosNotify({
            key: `task:exported:${corrente.id}`,
            channel: 'jobs',
            weight: 'notable',
            // N0, D-N0-8: il gesto è della persona ⇒ toast sì, campanella e tendina no
            origin: 'person',
            title: t('tasks.exportCopied'),
            body: corrente.title,
            at: Date.now(),
        })
    } catch {
        exportError.value = t('tasks.exportFailed')
    }
}

/**
 * Dopo aver cancellato si torna all'elenco, non si resta su una pagina vuota.
 *
 * `replace` e non `push`: l'attività non c'è più, e lasciarla nella cronologia
 * vuol dire che Indietro riporta a una pagina che non può esistere.
 */
async function elimina(): Promise<void> {
    const corrente = item.value
    if (!corrente) return
    deleteError.value = null
    try {
        await controller.tasks.remove(corrente.id)
        await router.replace({ name: 'tasks' })
    } catch (cause) {
        deleteError.value = describeError(cause)
    }
}

function modifica(): void {
    void router.push({ name: 'task-edit', params: { id: id.value } })
}

/**
 * U-14 — l'onda che parte dal dito, sulle azioni di questa pagina.
 *
 * Nel mockup la ricevono tutti i bottoni da un punto solo (`Motion.enhance`,
 * `app.js:2228`); qui si mette a mano, perché l'app non ha ancora una
 * direttiva globale — debito già scritto nell'inventario del movimento.
 */
const onda = useTalosTouchWave()
</script>


<template>
    <div data-testid="talos-task-item" class="task-view task-detail">
        <header class="task-detail-nav">
            <button type="button" class="talos-pressable talos-wave-host" data-testid="talos-task-item-back"
                @click="router.push({ name: 'tasks' })" @pointerdown="onda.onPointerDown">
                <CheckSquare class="size-4" aria-hidden="true" />
                {{ t('navigation.tasks') }}
            </button>
            <Button v-if="item" type="button" variant="ghost" data-testid="talos-task-item-edit"
                class="talos-pressable talos-wave-host" @click="modifica" @pointerdown="onda.onPointerDown">
                <SquarePen class="size-4" aria-hidden="true" />
                {{ t('tasks.edit') }}
            </Button>
        </header>
        <p v-if="loading" data-testid="talos-task-item-loading" class="task-hint" role="status">
            {{ t('common.loading') }}
        </p>
        <p v-else-if="!item && !error" data-testid="talos-task-item-missing" class="task-hint">
            {{ t('tasks.itemMissing') }}
        </p>
        <p v-if="error && !exportError && !deleteError" role="alert" data-testid="talos-task-item-error" class="task-error">{{ error }}</p>
        <article v-if="item" :data-task-state="stato" class="task-columns">
            <section class="task-fields">
                <header class="task-lead">
                    <TalosMobileTaskCheck
                        :done="item.status === 'done'"
                        :label="tTesto(item.status === 'done' ? 'tasks.reopenNamed' : 'tasks.completeNamed', { title: item.title })"
                        test-id="talos-task-item-check"
                        @toggle="alternaCompletata"
                    />
                    <div class="min-w-0">
                        <TalosMobileTaskState :state="stato" :label="t('tasks.state.' + stato)" test-id="talos-task-item-state" />
                        <h1 class="talos-title" :class="{ 'line-through': item.status === 'done' }">{{ item.title }}</h1>
                    </div>
                </header>
                <div v-if="checklist.length">
                    <p role="status" data-testid="talos-task-item-progress" class="task-progress">
                        {{ t('tasks.checkState', { done: fatti, total: checklist.length }) }}
                    </p>
                    <TalosMobileTaskChecklist
                        :description="item.description ?? ''"
                        :busy="salvando"
                        :state-label="t('tasks.checkState', { done: fatti, total: checklist.length })"
                        @toggle="alternaPunto"
                    />
                </div>
                <p v-else data-testid="talos-task-item-description" class="task-prose">{{ item.description || t('tasks.noDescription') }}</p>
            </section>
            <div class="task-fields">
                <div class="task-properties">
                    <label class="task-field">
                        {{ t('tasks.propertyStatus') }}
                        <select
                            :value="item.status"
                            data-testid="talos-task-item-status"
                            :aria-label="t('tasks.propertyStatus')"
                            @change="cambiaStato(($event.target as HTMLSelectElement).value as TalosTaskStatus)"
                        >
                            <option value="todo">{{ t('tasks.state.todo') }}</option>
                            <option value="doing">{{ t('tasks.state.doing') }}</option>
                            <option value="done">{{ t('tasks.state.done') }}</option>
                        </select>
                    </label>
                    <label class="task-field">
                        {{ t('tasks.propertyPriority') }}
                        <select
                            :value="item.priority"
                            data-testid="talos-task-item-priority"
                            :aria-label="t('tasks.propertyPriority')"
                            @change="cambiaPriorita(($event.target as HTMLSelectElement).value as TalosTaskPriority)"
                        >
                            <option value="low">{{ t('tasks.priorityLow') }}</option>
                            <option value="normal">{{ t('tasks.priorityNormal') }}</option>
                            <option value="high">{{ t('tasks.priorityHighShort') }}</option>
                        </select>
                    </label>
                </div>
                <section class="task-panel task-fields">
                    <h2><CalendarClock aria-hidden="true" />{{ t('tasks.propertyRecurrence') }}</h2>
                    <strong data-testid="talos-task-item-recurrence">{{ ricorrenza }}</strong>
                    <p v-if="ripartite" role="status" data-testid="talos-task-item-restarted">{{ t('tasks.why.restarted') }}</p>
                    <template v-if="fermata">
                        <p role="status" data-testid="talos-task-item-stopped">{{ t('tasks.why.' + fermata) }}</p>
                        <Button v-if="fermata !== 'locked'" type="button" variant="outline" data-testid="talos-task-item-again"
                            class="talos-pressable talos-wave-host" @click="pianificaDiNuovo" @pointerdown="onda.onPointerDown">
                            {{ t('tasks.startAgain') }}
                        </Button>
                    </template>
                    <p v-else class="task-hint" data-testid="talos-task-item-foot">
                        {{ !pianificata ? t('tasks.recurrenceSetWithEdit') : item.paused ? t('tasks.pausedFoot') : t('tasks.timingHint') }}
                    </p>
                    <template v-if="pianificata">
                        <div>
                            <h3>{{ t('tasks.instructionLabel') }}</h3>
                            <p data-testid="talos-task-item-instruction" class="task-prose">{{ item.instruction || t('tasks.instructionNone') }}</p>
                        </div>
                        <p class="task-hint" data-testid="talos-task-notifications">
                            {{ schedule?.onlyIfChanged === true ? t('tasks.notifyOn')
                                : schedule?.onlyIfChanged === false ? t('tasks.notifyOff') : t('tasks.notifyDefault') }}
                        </p>
                        <Button type="button" variant="outline" data-testid="talos-task-item-pause"
                            class="talos-pressable talos-wave-host" @click="alternaPausa" @pointerdown="onda.onPointerDown">
                            {{ item.paused ? t('tasks.resume') : t('tasks.pause') }}
                        </Button>
                    </template>
                    <div v-if="ultima" data-testid="talos-task-item-last">
                        <h3>{{ t('tasks.lastResult') }}</h3>
                        <p class="task-hint">{{ ultimaData }}</p>
                        <p class="task-prose">{{ ultima.ok ? ultima.text : t('tasks.why.' + (ultima.why ?? 'failed')) }}</p>
                    </div>
                </section>
                <p v-if="!confirming && exportError" role="alert" data-testid="talos-task-item-error" class="task-error">{{ exportError }}</p>
                <div v-if="!confirming" class="task-links">
                    <Button type="button" variant="ghost" data-testid="talos-task-item-export"
                        class="talos-pressable talos-wave-host" @click="esporta" @pointerdown="onda.onPointerDown">
                        <Download class="size-4" aria-hidden="true" />
                        {{ t('tasks.exportText') }}
                    </Button>
                    <Button type="button" variant="ghost" data-testid="talos-task-item-delete"
                        class="talos-pressable talos-wave-host task-danger" @click="setConfirmation(true)" @pointerdown="onda.onPointerDown">
                        <Trash2 class="size-4" aria-hidden="true" />
                        {{ t('common.delete') }}
                    </Button>
                </div>
                <div v-else class="task-fields task-confirm">
                    <h2>{{ t('tasks.deleteTitle') }}</h2>
                    <p class="task-hint">{{ tTesto('tasks.deleteDescription', { title: item.title }) }}</p>
                    <p v-if="deleteError" role="alert" data-testid="talos-task-item-error" class="task-error">{{ deleteError }}</p>
                    <div class="task-actions">
                        <Button type="button" variant="ghost" @click="setConfirmation(false)">{{ t('common.cancel') }}</Button>
                        <Button type="button" variant="destructive" data-testid="talos-task-item-delete-confirm"
                            :class="TALOS_DANGER_ACTION_CLASS" @click="elimina">
                            {{ t('common.delete') }}
                        </Button>
                    </div>
                </div>
            </div>
        </article>
    </div>
</template>
