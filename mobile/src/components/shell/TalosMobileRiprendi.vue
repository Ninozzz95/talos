<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
    ArrowUpRight, BookMarked, Check, ChevronRight, CircleCheck, CodeXml, House, LayoutGrid,
    Menu, MessagesSquare, Monitor, NotebookPen, PenLine, Search, Settings, ShieldCheck, SquarePen, Telescope, X,
} from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { useChatController } from '@/stores/chatController'
import { talosDaIntitolare } from '@/stores/chat'
import { useTalosMobileToasts } from '@/stores/toasts'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { talosHarnessUiAvailable } from '@/services/harnessUi'
import { talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import { talosRelativeTime } from '@/lib/relativeTime'
import { talosTaskChecklist, talosTaskSorted, talosTaskState } from '@/components/talos/tasks/taskShape'
import type { TalosLocalTask } from '@/repositories/chatRepository'
import TalosRowActions from '@/components/talos/ui/TalosRowActions.vue'
import TalosMobileSpeedDial from './TalosMobileSpeedDial.vue'
import { chatRecenti, chiaveRipresa, codiceRecente, ordinaRecenti, type RigaRipresa } from './righeRiprendi'

const Bell = defineAsyncComponent(() => import('./TalosMobileNotificationBell.vue'))
const UpdateSignal = defineAsyncComponent(() => import('@/components/updates/TalosMobileUpdateSignal.vue'))
const DownloadRing = defineAsyncComponent(() => import('./TalosMobileDownloadRing.vue'))
defineProps<{ busy: boolean, rail: boolean, reviewCount: number }>()
const emit = defineEmits<{ ready: [], review: [], empty: [], menu: [], newChat: [], resume: [id: string] }>()
const router = useRouter()
const route = useRoute()
const { t, tTesto, locale } = useTalosI18n()
const controller = useChatController()
const toast = useTalosMobileToasts()
const conCodice = talosHarnessUiAvailable()
const note = shallowRef<RigaRipresa[]>([])
const ricerche = shallowRef<RigaRipresa[]>([])
const codice = shallowRef<RigaRipresa[]>([])
const attivita = shallowRef<TalosLocalTask[]>([])
const errori = ref<string[]>([])
const attesa = ref(false)
const nascosti = ref(new Set<string>())
const aperto = ref(false)
const cerca = ref(false)
const campo = ref<HTMLInputElement>()
const pulsanteCerca = ref<HTMLButtonElement>()
const query = ref('')
const pagina = ref<HTMLElement>()
const ora = ref(new Date())
const data = computed(() => ora.value.toLocaleDateString(locale.value, { weekday: 'long', month: 'long', day: 'numeric' }))
const giorni = computed(() => ({
    justNow: t('chat.justNow'),
    minutesAgo: (count: number) => t('chat.minutesAgo', { count }),
    hoursAgo: (count: number) => t('chat.hoursAgo', { count }),
    daysAgo: (count: number) => t('chat.daysAgo', { count }),
}))
const tipi = {
    chat: ['navigation.chat', MessagesSquare],
    'note-item': ['speedDial.note', NotebookPen],
    'task-item': ['speedDial.task', CircleCheck],
    'research-report': ['speedDial.research', Telescope],
    'harness-session': ['navigation.harness', CodeXml],
    'codice-r4': ['navigation.harness', CodeXml],
    harness: ['navigation.harness', CodeXml],
    computer: ['navigation.computer', Monitor],
} as const
const recenti = computed(() => {
    const classiche: RigaRipresa[] = conCodice ? controller.chat.sessions
        .filter(s => s.metadata?.codice === true && !s.metadata.archived && s.persistence_mode !== 'temporary')
        .map(s => ({ kind: 'harness-session', id: s.id, title: s.title, date: s.updated_at })) : []
    return ordinaRecenti([
        ...chatRecenti(controller, controller.chat.history), ...note.value,
        ...ricerche.value, ...codice.value, ...classiche,
    ])
})
const daFare = computed(() => talosTaskSorted(attivita.value.filter(a => {
    const stato = talosTaskState(a)
    return stato !== 'paused' && stato !== 'done'
}), 'priority', locale.value))
const richiesta = computed(() => recenti.value.find(r => r.pending))
const esteso = computed(() => aperto.value || cerca.value)
const visibili = computed(() => {
    if (!esteso.value) return recenti.value
        .filter(r => r !== richiesta.value && !nascosti.value.has(chiaveRipresa(r)))
        .slice(0, richiesta.value ? 3 : 5)
    const tutte = ordinaRecenti([...recenti.value, ...attivita.value.map(a => ({
        kind: 'task-item' as const, id: a.id, title: a.title, date: a.updated_at, status: 'tasks.state.' + talosTaskState(a),
    }))])
    const termini = normalizza(query.value).split(/\s+/)
    return tutte.filter(r => {
        const testo = normalizza([titolo(r), t(tipi[r.kind][0]), r.project].join(' '))
        return termini.every(parola => testo.includes(parola))
    })
})
function normalizza(testo: string): string {
    return testo.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(locale.value).trim()
}
function titolo(r: RigaRipresa): string {
    if (r.kind === 'chat' && talosDaIntitolare(r.title)) return t('chat.newChat')
    if (r.kind === 'harness') return t('resumeHome.checkCode')
    if (r.kind === 'computer') return t('resumeHome.checkPC')
    return r.title || t(tipi[r.kind][0])
}
function dettaglio(r: RigaRipresa): string {
    const stato = r.status ? t(r.status) : r.date && Number.isFinite(Date.parse(r.date))
        ? talosRelativeTime(r.date, ora.value, giorni.value) : ''
    return [t(tipi[r.kind][0]), stato].filter(Boolean).join(' · ')
}
function passi(a: TalosLocalTask): string {
    const items = talosTaskChecklist(a.description)
    const stato = t('tasks.state.' + talosTaskState(a))
    return items.length ? `${stato} · ${items.filter(x => x.done).length}/${items.length}` : stato
}

// Una lettura fallita lascia disponibili le altre fonti. Una lettura di
// ritorno scaduta non può riaprire la pagina né cambiare la destinazione.
let giro = 0
async function aggiorna(): Promise<void> {
    const id = ++giro
    ora.value = new Date()
    attesa.value = true
    errori.value = []
    async function leggi<T>(fonte: string, lettura: () => Promise<T>, usa: (value: T) => void): Promise<void> {
        try {
            const value = await lettura()
            if (id === giro) usa(value)
        } catch {
            if (id === giro) errori.value.push(fonte)
        }
    }
    await Promise.all([
        leggi('navigation.notes', () => controller.notes.list(), v => {
            note.value = v.map(n => ({ kind: 'note-item', id: n.id, title: n.title, date: n.updated_at }))
        }),
        leggi('navigation.tasks', () => controller.tasks.list(), v => { attivita.value = v }),
        leggi('navigation.research', () => controller.research.list(), v => {
            ricerche.value = v.map(r => ({
                kind: 'research-report', id: r.id, title: r.title || r.question, date: r.updatedAt,
                status: controller.research.registry.isRunning(r.id) ? 'chats.status.running' : undefined,
            }))
        }),
        conCodice ? leggi('navigation.harness', codiceRecente, v => { codice.value = v }) : undefined,
    ])
    if (id !== giro) return
    attesa.value = false
    if (!errori.value.length && !recenti.value.length && !attivita.value.length) emit('empty')
}
// Un archivio davvero vuoto non mostra nemmeno per un fotogramma la home.
watch(() => recenti.value.length || attivita.value.length || errori.value.length, count => {
    if (count) emit('ready')
}, { immediate: true })
onMounted(() => { void aggiorna() })
onBeforeUnmount(() => { giro++ })
watch(() => route.name, nome => {
    if (nome === 'chat') void aggiorna()
    else giro++
})

function apri(r: RigaRipresa): void {
    if (r.kind === 'chat') emit('resume', r.id)
    else if (r.kind === 'computer' || r.kind === 'harness') void router.push({ name: r.kind })
    else void router.push({ name: r.kind, params: { id: r.id } })
}
function azione(r: RigaRipresa, scelta: string): void {
    if (scelta === 'open') return apri(r)
    const key = chiaveRipresa(r)
    nascosti.value.add(key)
    toast.push({ message: t('resumeHome.hidden'), action: { label: t('common.undo'), run: () => nascosti.value.delete(key) } })
}
const inSalvataggio = ref(new Set<string>())
async function completa(a: TalosLocalTask, annulla = false): Promise<void> {
    if (inSalvataggio.value.has(a.id)) return
    inSalvataggio.value.add(a.id)
    try {
        const stato = annulla ? a.status : 'done'
        await controller.tasks.setStatus(a.id, stato)
        attivita.value = attivita.value.map(x => x.id === a.id ? { ...x, status: stato } : x)
        if (!annulla) toast.push({
            message: t('resumeHome.done'),
            action: { label: t('common.undo'), run: () => { void completa(a, true) } },
        })
    } catch {
        toast.push({ message: t('common.actionFailed', { action: t('tasks.markDone'), detail: t('common.unavailable') }) })
    } finally { inSalvataggio.value.delete(a.id) }
}
async function ricerca(): Promise<void> {
    cerca.value = !cerca.value
    query.value = ''
    await nextTick()
    if (cerca.value) campo.value?.focus()
    else pulsanteCerca.value?.focus({ preventScroll: true })
}
function indietro(): void {
    if (cerca.value) void ricerca()
    else aperto.value = false
}
useTalosOverlayBack(indietro, () => route.name === 'chat' && esteso.value)
function inizio(): void {
    aperto.value = cerca.value = false
    query.value = ''
    if (pagina.value) pagina.value.scrollTop = 0
}
</script>

<template>
    <section class="riprendi" data-testid="talos-riprendi" :aria-label="t('resumeHome.title')" @keydown.esc="indietro">
        <header class="testata">
            <button v-if="!rail" type="button" class="tondo" :aria-label="t('navigation.openMenu')" @click="emit('menu')">
                <Menu aria-hidden="true" />
            </button>
            <button type="button" class="marchio" :aria-label="t('resumeHome.home')" @click="inizio">
                <span class="talos-short-logo" aria-hidden="true"><span class="talos-short-logo-mark" /></span>
                <span class="talos-orbitron-brand">TALOS</span>
            </button>
            <span class="spazio" />
            <button v-if="reviewCount" type="button" class="tondo permessi" data-testid="talos-riprendi-review"
                :aria-label="t('chat.reviewToolActions', { count: reviewCount })" @click="emit('review')">
                <ShieldCheck aria-hidden="true" /><span aria-hidden="true">{{ reviewCount }}</span>
            </button>
            <DownloadRing />
            <Bell />
            <UpdateSignal v-if="talosSegnaleAggiornamento.visibile" />
            <button v-if="!rail" type="button" class="tondo" :aria-label="t('navigation.settings')" @click="router.push({ name: 'settings' })"><Settings aria-hidden="true" /></button>
        </header>
        <div ref="pagina" class="scorri">
            <div class="foglio">
                <div class="titolo">
                    <div><p>{{ data }}</p><h1>{{ t(aperto ? 'resumeHome.recent' : 'resumeHome.title') }}</h1></div>
                    <button ref="pulsanteCerca" class="tondo lente" type="button" :aria-expanded="cerca"
                        :aria-label="t(cerca ? 'common.close' : 'resumeHome.search')" @click="ricerca">
                        <X v-if="cerca" aria-hidden="true" /><Search v-else aria-hidden="true" />
                    </button>
                </div>
                <input v-if="cerca" ref="campo" v-model="query" class="cerca" type="search" :placeholder="t('resumeHome.search')" :aria-label="t('resumeHome.search')" />
                <div v-if="errori.length" role="status" class="stato">
                    <span>{{ t('resumeHome.partial', { sources: errori.map(fonte => t(fonte)).join(', ') }) }}</span>
                    <button type="button" data-testid="talos-riprendi-retry" class="link" @click="aggiorna">{{ t('common.retry') }}</button>
                </div>
                <div v-if="attesa" role="status" class="stato">{{ t('common.loading') }}</div>
                <div class="colonne" :class="{ divise: !esteso && (richiesta || daFare.length) }">
                    <button v-if="richiesta && !esteso" type="button" class="richiesta" :disabled="busy" @click="apri(richiesta)">
                        <svg viewBox="0 0 160 160" aria-hidden="true" class="trama">
                            <path v-for="i in 8" :key="i" :transform="`translate(80 80) scale(${0.6 + i * 0.13})`"
                                d="M-7 -45 Q0 -49 7 -45 L36 -28 Q42 -25 42 -18 V18 Q42 25 36 28 L7 45 Q0 49 -7 45 L-36 28 Q-42 25 -42 18 V-18 Q-42 -25 -36 -28 Z" />
                        </svg>
                        <span class="talos-short-logo emblema" aria-hidden="true"><span class="talos-short-logo-mark" /></span>
                        <span class="origine"><component :is="tipi[richiesta.kind][1]" :size="18" aria-hidden="true" />
                            {{ t(tipi[richiesta.kind][0]) }} · {{ t('resumeHome.phone') }}</span>
                        <strong>{{ titolo(richiesta) }}</strong>
                        <small v-if="richiesta.project">{{ richiesta.project }}</small>
                        <span class="decisione">{{ t('resumeHome.waiting') }}<ArrowUpRight :size="18" aria-hidden="true" /></span>
                    </button>
                    <div v-if="esteso || visibili.length || nascosti.size || (!daFare.length && attivita.length)" class="recenti">
                        <div class="sezione">
                            <h2>{{ t('resumeHome.recent') }}</h2>
                            <button type="button" v-if="!cerca" class="link" @click="aperto = !aperto">
                                {{ t(aperto ? 'resumeHome.home' : 'resumeHome.all') }} <ChevronRight :size="15" aria-hidden="true" />
                            </button>
                        </div>
                        <p v-if="esteso && !visibili.length && !attesa" role="status" class="stato">{{ t('resumeHome.empty') }}</p>
                        <div v-for="(r, index) in visibili" :key="chiaveRipresa(r)" class="riga">
                            <button class="apri" type="button" :data-resume-key="chiaveRipresa(r)" :disabled="busy && r.kind === 'chat'" @click="apri(r)">
                                <component :is="r.status === 'chat.draftMarker' ? PenLine : tipi[r.kind][1]" :size="19" aria-hidden="true" />
                                <span><b>{{ titolo(r) }}</b><small>{{ dettaglio(r) }}</small></span>
                            </button>
                            <TalosRowActions v-if="!esteso && !r.pending" :label="tTesto('resumeHome.options', { title: titolo(r) }) + ' · ' + (index + 1)"
                                :items="[{ id: 'open', label: t('common.open') }, { id: 'hide', label: t('resumeHome.hide') }]"
                                @select="azione(r, $event)" />
                        </div>
                        <button v-if="nascosti.size" class="link" type="button" @click="nascosti.clear()">{{ t('resumeHome.restore') }}</button>
                        <button v-if="!esteso && !daFare.length && attivita.length" type="button" class="link" @click="router.push({ name: 'tasks' })">{{ t('navigation.tasks') }}</button>
                    </div>
                    <div v-if="!esteso && daFare.length" class="attivita">
                        <div class="sezione">
                            <h2>{{ t('resumeHome.todo') }}</h2>
                            <button type="button" class="link" @click="router.push({ name: 'tasks' })">{{ t('navigation.tasks') }} <ChevronRight :size="15" aria-hidden="true" /></button>
                        </div>
                        <div v-for="a in daFare.slice(0, richiesta ? 1 : 2)" :key="a.id" class="riga">
                            <button type="button" class="spunta" :aria-label="t('tasks.markDone') + ' · ' + a.title"
                                data-testid="talos-riprendi-done" :disabled="inSalvataggio.has(a.id)" @click="completa(a)">
                                <span><Check v-if="inSalvataggio.has(a.id)" :size="15" aria-hidden="true" /></span>
                            </button>
                            <button type="button" class="apri" @click="router.push({ name: 'task-item', params: { id: a.id } })">
                                <span><b>{{ a.title }}</b><small>{{ passi(a) }}</small></span><ChevronRight :size="16" aria-hidden="true" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div class="azioni" :class="{ sola: rail }">
            <button type="button" class="nuova" :disabled="busy" data-testid="talos-riprendi-new" @click="emit('newChat')">
                <SquarePen :size="19" aria-hidden="true" />{{ t('chat.newChat') }}
            </button>
            <TalosMobileSpeedDial v-if="!rail" :creating-chat="busy" @chat="emit('newChat')" />
        </div>
        <nav v-if="!rail" :aria-label="t('navigation.primary')">
            <button type="button" aria-current="page" @click="inizio"><House aria-hidden="true" />{{ t('resumeHome.home') }}</button>
            <button type="button" @click="router.push({ name: 'chats' })"><MessagesSquare aria-hidden="true" />{{ t('navigation.chats') }}</button>
            <button v-if="conCodice" type="button" @click="router.push({ name: 'harness' })"><CodeXml aria-hidden="true" />{{ t('navigation.harness') }}</button>
            <button type="button" @click="router.push({ name: 'context' })"><BookMarked aria-hidden="true" />{{ t('navigation.library') }}</button>
            <button type="button" @click="emit('menu')"><LayoutGrid aria-hidden="true" />{{ t('common.more') }}</button>
        </nav>
    </section>
</template>


<style scoped>
.riprendi {
    font-family: "Instrument Sans", var(--talos-font-ui), system-ui, sans-serif;
    --inchiostro: var(--talos-text);
    --carta: var(--talos-background);
    --tenue: color-mix(in srgb, var(--inchiostro) 73%, var(--carta));
    --linea: color-mix(in srgb, var(--inchiostro) 14%, var(--carta));
    --colore: color-mix(in srgb, var(--talos-accent) 72%, var(--inchiostro));
    --tempo: var(--talos-motion-duration-control, 160ms);
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    container-type: inline-size;
    color: var(--inchiostro);
    background-color: var(--carta);
    padding-block: env(safe-area-inset-top) env(safe-area-inset-bottom);
    padding-inline: env(safe-area-inset-left) env(safe-area-inset-right);
    overflow-wrap: anywhere;
}
button { cursor: pointer; transition: background-color var(--tempo), opacity var(--tempo), transform var(--tempo); }
button:active:not(:disabled) { transform: scale(.975); opacity: .8; }
button:disabled { opacity: .55; cursor: default; }
button:focus-visible, .cerca:focus-visible { outline: 2px solid var(--colore); outline-offset: -2px; }
.testata, .marchio, .titolo, .azioni, .nuova, nav, .link, .riga, .sezione, .apri,
.origine, .decisione, .stato { display: flex; align-items: center; }
.testata, nav, .azioni, .foglio {
    width: 100%;
    max-width: 64rem;
    margin-inline: auto;
    padding-inline: clamp(14px, 5.3cqi, 32px);
}
.testata, nav, .azioni { flex: none; }
.testata { padding: 4px 8px; flex-wrap: wrap; }
.permessi { position: relative; }
.permessi span {
    position: absolute;
    top: 3px;
    right: 2px;
    min-width: 17px;
    padding-inline: 3px;
    font-size: var(--text-2xs);
    line-height: 17px;
    font-weight: 650;
    border-radius: 999px;
    background: var(--inchiostro);
    color: var(--carta);
}
.spazio { flex: 1; }
.tondo, .marchio { flex: none; min-height: 48px; }
.tondo { display: grid; place-items: center; width: 48px; border-radius: 50%; }
.tondo svg, nav svg { height: 21px; width: 21px; stroke-width: 1.8; }
.marchio { gap: 7px; font-size: var(--text-md); font-weight: 600; }
.marchio .talos-short-logo { width: 28px; height: 28px; }
.scorri { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain; }
.foglio { padding-block: 12px; }
.titolo { justify-content: space-between; gap: 12px; margin-bottom: 20px; align-items: flex-end; }
.titolo p { font-size: var(--text-xs); font-weight: 600; letter-spacing: .04em; color: var(--tenue); text-transform: uppercase; }
h1 {
    font-family: Georgia, ui-serif, serif;
    font-weight: 400;
    line-height: 1.09;
    letter-spacing: -.052em;
    font-size: clamp(36px, 12cqi, calc(48px * var(--talos-ui-scale, 1)));
    margin-top: 2px;
}
.lente, .cerca, .azioni :deep([aria-controls="talos-speed-dial-menu"]) {
    background: color-mix(in srgb, var(--inchiostro) 5%, var(--carta));
    color: var(--inchiostro);
}
.cerca { width: 100%; padding: 0 16px; min-height: 48px; border: 1px solid var(--linea); border-radius: 16px; }
.stato { justify-content: space-between; gap: 12px; color: var(--tenue); font-size: var(--text-sm); min-height: 48px; }
.colonne { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px 32px; }
.richiesta {
    position: relative;
    isolation: isolate;
    text-align: start;
    overflow: hidden;
    background: color-mix(in srgb, var(--inchiostro) 96%, var(--talos-accent));
    color: var(--carta);
    border-radius: 16px;
    padding: 19px 19px 0;
    min-height: 160px;
    align-self: start;
}
.origine { margin-bottom: 20px; font-size: var(--text-sm); gap: 8px; }
.trama, .emblema { position: absolute; z-index: -1; right: -25px; top: 0; width: 160px; height: 160px; color: currentColor; }
.trama { fill: none; stroke: currentColor; stroke-width: .8; opacity: .09; }
.emblema { width: 85px; height: 85px; right: 12px; top: 18px; opacity: .38; }
.richiesta strong, .richiesta small {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    padding-inline-end: min(80px, 25%);
}
.richiesta strong { font-size: var(--text-xl); font-weight: 600; line-height: 1.3; letter-spacing: -.035em; }
.richiesta small { font-size: var(--text-xs); font-family: ui-monospace, monospace; opacity: .8; margin-top: 4px; }
.decisione { font-size: var(--text-sm); font-weight: 500; gap: 10px; min-height: 48px; margin-top: 18px; border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent); }
.decisione::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--talos-accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--talos-accent) 26%, transparent); }
.decisione svg, .attivita .apri svg { margin-inline-start: auto; }
.sezione { justify-content: space-between; gap: 12px; }
h2 { font-size: var(--text-xl); letter-spacing: -.035em; font-weight: 600; }
.link { font-weight: 600; font-size: var(--text-sm); color: var(--colore); min-height: 48px; gap: 2px; }
.riga { min-height: 62px; position: relative; }
.riga + .riga::before { content: ''; position: absolute; inset: 0 0 auto 32px; height: 1px; background: var(--linea); }
.apri { flex: 1; min-width: 0; min-height: inherit; gap: 13px; padding-block: 8px; text-align: start; }
.apri svg { flex: none; stroke-width: 1.7; color: var(--colore); }
.apri span { min-width: 0; }
.apri b, .apri small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apri b { font-size: var(--text-base); font-weight: 550; letter-spacing: -.025em; }
.apri small { font-size: var(--text-xsm); color: var(--tenue); margin-top: 2px; }
.spunta { width: 48px; margin-inline-start: -14px; min-height: 48px; display: grid; place-items: center; }
.spunta span { display: grid; place-items: center; width: 19px; height: 19px; border: 1.4px solid var(--colore); border-radius: 50%; }
.azioni { gap: 10px; max-width: 40rem; padding-block: 8px; }
.azioni.sola { padding-bottom: 24px; }
.nuova { gap: 8px; justify-content: center; min-height: 50px; border-radius: 999px; flex: 1; padding-inline: 12px; background: var(--inchiostro); color: var(--carta); font-size: var(--text-base); font-weight: 600; }
.azioni :deep([aria-controls="talos-speed-dial-menu"]) { width: 50px; height: 50px; border: 1px solid var(--linea); padding: 0; }
.azioni :deep([aria-controls="talos-speed-dial-menu"] > span) { display: none; }
nav { padding-inline: 6px; padding-bottom: 5px; }
nav button { flex: 1; min-width: 0; min-height: 54px; display: grid; justify-items: center; align-content: center; gap: 3px; font-size: var(--text-xs); line-height: 1.25; color: var(--tenue); }
nav [aria-current] { color: var(--colore); font-weight: 650; }
@container (max-width: 368px) {
    .marchio .talos-orbitron-brand { display: none; }
    .marchio { min-width: 48px; justify-content: center; }
    .testata { padding-inline: 0; }
}
@container (min-width: 620px) {
    .colonne.divise { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; grid-template-rows: auto 1fr; }
    .divise .recenti { grid-column: 2; grid-row: 1 / span 2; }
}
@media (hover: hover) {
    .tondo:hover, .riga:hover, nav button:hover { background-color: var(--talos-active); border-radius: 16px; }
}
@media (prefers-reduced-motion: no-preference) {
    .foglio { animation: ripresa var(--talos-motion-duration-surface-enter, 220ms) var(--talos-motion-ease, ease-out); }
    @keyframes ripresa { from { opacity: 0; transform: translateY(5px); } }
}
@media (prefers-reduced-motion: reduce) { button { transition: none; } }
</style>
