<script setup lang="ts">
/**
 * La pianificazione di un'attività, in una sezione che compare solo se serve.
 *
 * ## La forma, e perché non è un modulo lungo
 *
 * Un'attività su tre è un promemoria che non si ripete. Mostrare a tutte l'ora,
 * i giorni, l'intervallo e la condizione significherebbe far leggere sei campi a
 * chi ne voleva zero — e la pagina di creazione è quella che deve costare meno
 * di tutte. Perciò c'è UN interruttore, e il resto esiste solo dopo che è stato
 * acceso.
 *
 * Dentro, i campi cambiano col genere scelto: «ogni giorno» chiede solo l'ora,
 * «a giorni scelti» chiede anche i giorni, «a intervalli» non chiede l'ora
 * perché non guarda l'orologio. Mostrarli tutti e disabilitarne metà sarebbe la
 * stessa informazione detta peggio.
 *
 * ## La riga che conta più di tutte
 *
 * «Prossima esecuzione: …», calcolata mentre si scrive. È l'unica cosa che
 * risponde alla domanda vera — *quando succederà?* — e senza di lei si salva
 * una pianificazione fidandosi. Le combinazioni che non partono mai (l'unico
 * giorno scelto è passato, la data è vecchia) sono invisibili finché qualcuno
 * non aspetta invano: qui si vedono prima di premere Salva.
 *
 * ## Il minimo di quindici minuti non è nostro
 *
 * È di `WorkManager`, che non risveglia un'app più spesso. Chiedere cinque
 * minuti non farebbe girare più spesso: farebbe MENTIRE l'interfaccia, perché
 * Android arrotonda in silenzio a quindici. Meglio dirlo dove si sceglie.
 */
import { computed, useId } from 'vue'
import { useTalosI18n } from '@/i18n'
import {
    TALOS_TASK_MIN_INTERVAL_MINUTES,
    talosNextRunAt,
    type TalosTaskSchedule,
    type TalosTaskScheduleKind,
} from '@/lib/tasks/schedule'

const { t, locale } = useTalosI18n()
const kindName = useId()

const enabled = defineModel<boolean>('enabled', { required: true })
const instruction = defineModel<string>('instruction', { required: true })
const schedule = defineModel<TalosTaskSchedule>('schedule', { required: true })

const generi = computed<{ value: TalosTaskScheduleKind, label: string }[]>(() => [
    { value: 'once', label: t('tasks.schedule.kindOnce') },
    { value: 'daily', label: t('tasks.schedule.kindDaily') },
    { value: 'weekly', label: t('tasks.schedule.kindWeekly') },
    { value: 'interval', label: t('tasks.schedule.kindInterval') },
])

/**
 * Le iniziali dei giorni vengono dalla lingua del dispositivo, non da un elenco
 * scritto a mano: un elenco italiano comparirebbe identico a chi usa l'app in
 * inglese, ed è il genere di svista che nessun test coglie.
 */
const giorni = computed(() => {
    const formato = new Intl.DateTimeFormat(locale.value, { weekday: 'short' })
    const intero = new Intl.DateTimeFormat(locale.value, { weekday: 'long' })
    return Array.from({ length: 7 }, (_, indice) => ({
        valore: indice,
        // 2026-08-09 è una domenica: da lì scorrono i sette giorni in ordine.
        nome: intero.format(new Date(2026, 7, 9 + indice)),
        etichetta: formato.format(new Date(2026, 7, 9 + indice)),
    }))
})

function alternaGiorno(giorno: number): void {
    const attuali = new Set(schedule.value.days ?? [])
    if (attuali.has(giorno)) attuali.delete(giorno)
    else attuali.add(giorno)
    schedule.value = { ...schedule.value, days: [...attuali].sort((a, b) => a - b) }
}

function cambia<K extends keyof TalosTaskSchedule>(campo: K, valore: TalosTaskSchedule[K]): void {
    schedule.value = { ...schedule.value, [campo]: valore }
}


// Use the same instant for both the preview and the elapsed one-off check.
const quando = computed(() => {
    if (!enabled.value) return ''
    const now = Date.now()
    const next = talosNextRunAt(schedule.value, now)
    if (next === null) return ''
    if (schedule.value.kind === 'once' && next === now) return t('tasks.pastTime')
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(next)
})
</script>

<template>
    <section class="task-fields" data-testid="talos-task-schedule">
        <button
            type="button"
            role="switch"
            class="task-switch"
            data-testid="talos-task-schedule-enable"
            :aria-checked="enabled"
            @click="enabled = !enabled"
        >
            <span>
                <strong>{{ t('tasks.schedule.section') }}</strong>
                <small v-if="!enabled">{{ t('tasks.scheduleHint') }}</small>
            </span>
            <i aria-hidden="true" />
        </button>
        <template v-if="enabled">
            <label class="task-field">
                {{ t('tasks.schedule.instruction') }}
                <textarea
                    v-model="instruction"
                    rows="3"
                    data-testid="talos-task-instruction"
                    :aria-label="t('tasks.schedule.instruction')"
                    :placeholder="t('tasks.schedule.instructionPlaceholder')"
                />
            </label>
            <fieldset data-testid="talos-task-schedule-kind">
                <legend>{{ t('tasks.schedule.kind') }}</legend>
                <div class="task-frequencies">
                    <label v-for="kind in generi" :key="kind.value">
                        <input
                            type="radio"
                            :name="kindName"
                            :value="kind.value"
                            :checked="schedule.kind === kind.value"
                            :data-testid="'talos-task-kind-' + kind.value"
                            @change="cambia('kind', kind.value)"
                        >
                        <span>{{ kind.label }}</span>
                    </label>
                </div>
            </fieldset>

            <label v-if="schedule.kind === 'interval'" class="task-field">
                {{ t('tasks.schedule.everyMinutes') }}
                <input
                    :value="schedule.everyMinutes ?? TALOS_TASK_MIN_INTERVAL_MINUTES"
                    type="number"
                    inputmode="numeric"
                    :min="TALOS_TASK_MIN_INTERVAL_MINUTES"
                    step="5"
                    data-testid="talos-task-schedule-every"
                    @input="cambia('everyMinutes', Number(($event.target as HTMLInputElement).value))"
                >
                <small>{{ t('tasks.schedule.minInterval', { minutes: TALOS_TASK_MIN_INTERVAL_MINUTES }) }}</small>
            </label>
            <div v-else class="task-clock">
                <label class="task-field">
                    {{ t('tasks.schedule.at') }}
                    <input
                        :value="schedule.at ?? ''"
                        type="time"
                        data-testid="talos-task-schedule-at"
                        @input="cambia('at', ($event.target as HTMLInputElement).value)"
                    >
                </label>
                <label v-if="schedule.kind === 'once'" class="task-field">
                    {{ t('tasks.schedule.date') }}
                    <input
                        :value="schedule.date ?? ''"
                        type="date"
                        data-testid="talos-task-schedule-date"
                        @input="cambia('date', ($event.target as HTMLInputElement).value)"
                    >
                </label>
            </div>

            <fieldset v-if="schedule.kind === 'weekly'">
                <legend>{{ t('tasks.schedule.days') }}</legend>
                <div class="task-days">
                    <button
                        v-for="giorno in giorni"
                        :key="giorno.valore"
                        type="button"
                        :data-testid="'talos-task-schedule-day-' + giorno.valore"
                        :aria-label="giorno.nome"
                        :aria-pressed="(schedule.days ?? []).includes(giorno.valore)"
                        @click="alternaGiorno(giorno.valore)"
                    >
                        {{ giorno.etichetta }}
                    </button>
                </div>
            </fieldset>
            <div role="status" class="task-next" data-testid="talos-task-schedule-next">
                <template v-if="quando">
                    <small>{{ t('tasks.nextEstimate') }}</small>
                    <strong>{{ quando }}</strong>
                    <small>{{ t('tasks.timingHint') }}</small>
                </template>
                <span v-else class="task-error">{{ t('tasks.schedule.incomplete') }}</span>
            </div>
            <button
                type="button"
                role="switch"
                class="task-switch"
                data-testid="talos-task-schedule-only-if-changed"
                :aria-checked="schedule.onlyIfChanged === true"
                @click="cambia('onlyIfChanged', schedule.onlyIfChanged !== true)"
            >
                <span>
                    <strong>{{ t('tasks.schedule.onlyIfChanged') }}</strong>
                    <small>{{ t('tasks.notifyHint') }}</small>
                </span>
                <i aria-hidden="true" />
            </button>
        </template>
    </section>
</template>
