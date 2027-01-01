<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import {
    ArrowLeft, ChevronDown, ChevronRight, Clock3, FilePenLine, Files,
    MessageSquare, Search, Send, ShieldCheck, ShieldQuestionMark, Terminal, X,
} from '@lucide/vue'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { useTalosDecisionDrag } from './useTalosDecisionDrag'
import './talosDecisionSheet.css'
import TalosCrossChatNotice from './TalosCrossChatNotice.vue'
import { Button } from '@/components/ui/button'
import { useTalosI18n } from '@/i18n'
import type { TalosToolAction } from '@/lib/tools/permissionTypes'

const MAX_RENDERED_ARGUMENTS = 4_096

const props = defineProps<{
    title: string
    description: string
    input: unknown
    actions: readonly TalosToolAction[]
    sessionTitle: string
    crossChatCount?: number
    pendingCount: number
    allowPersistent: boolean
    /**
     * ⛔ Quarta revisione privacy 0.1.54 (owner 11/12 00:05, «Chiede con un tocco»): la scheda di un file di un'ALTRA chat. Solo
     * il titolo che lo nomina, una riga e due scelte, «No» e «Sì, solo per questa richiesta»: niente «sempre», niente argomenti.
     * Chiuderla vale «No» (lo decide il controller).
     */
    altraChat?: boolean
    /** ⛔ Owner 2026-12-29 17:46: il modello ha scritto l'azione nel testo. La scheda lo dice al posto delle note sulla durata. */
    dalTesto?: boolean
}>()

const emit = defineEmits<{
    /**
     * ⛔ «Consenti» vale per QUESTO MESSAGGIO, non per la singola chiamata.
     *
     * Owner 2026-08-07: «qual è la differenza tra "consenti una volta" e "per
     * questa richiesta"? Non possiamo unirli?»
     *
     * Aveva ragione: la differenza era NOSTRA, non sua. «Una volta» copriva una
     * chiamata con quegli argomenti esatti; «per questa richiesta» tutto il
     * messaggio. Ma chi legge pensa al messaggio che ha appena scritto — le
     * chiamate interne sono un dettaglio di come lavoriamo, ed esporlo come
     * scelta è la stessa famiglia di difetti del nome interno di un tool
     * mostrato al posto di una frase.
     *
     * E la grana fine non serviva a nessuno: chi vuole «solo questa e poi
     * richiedimelo» sta in realtà dicendo di no, e ha già il suo bottone.
     *
     * Restano TRE scelte, che sono una scala vera: no / per questo messaggio /
     * sempre. La scheda dice a voce quanto dura quella di mezzo.
     */
    /**
     * ⛔ «Per questa richiesta»: copre i passi che restano di QUESTO messaggio.
     *
     * Nasce da una misura: `deepseek-v4-flash` chiama gli strumenti pesanti
     * **uno per giro**, quindi una richiesta sola produce quattro schede in
     * fila. Il piano non puo' aiutare, perche' non vede mai piu' di un passo
     * alla volta.
     *
     * Non e' «sempre» travestito: muore quando il messaggio finisce, e la
     * trifecta e `R4` riportano la scheda anche dentro un turno gia' consentito.
     */
    allowTurn: []
    alwaysAllow: []
    deny: []
    later: []
}>()

const fileRequests = computed(() => props.crossChatCount ?? (props.altraChat ? 1 : 0))
const closeLabel = computed(() => {
    if (!props.altraChat) return 'chat.authorizationLater'
    return fileRequests.value > 1 ? 'chat.crossChatClose.denyMany' : 'chat.crossChatClose.denyOne'
})

const rendered = computed(() => {
    let value: string
    try {
        value = JSON.stringify(props.input, null, 2) ?? String(props.input)
    } catch {
        value = String(props.input)
    }
    const limited = value.length > MAX_RENDERED_ARGUMENTS
    return { limited, text: limited ? value.slice(0, MAX_RENDERED_ARGUMENTS) + '…' : value }
})

/**
 * ⛔ UN RIQUADRO CON DENTRO `{}` NON È INFORMAZIONE: È SINTASSI.
 *
 * Visto sul Pad il 2026-08-09 mentre si provava «leggi le notifiche»: lo
 * strumento non prende argomenti, e la scheda mostrava comunque il suo riquadro
 * grigio con dentro due parentesi graffe. A chi deve decidere se dare un
 * permesso, quelle due graffe non dicono niente — e peggio, sembrano un guasto.
 *
 * È la stessa famiglia del difetto #23, il nome interno di un tool mostrato al
 * posto di una frase: sintassi nostra finita davanti a una persona.
 *
 * ⇒ Senza argomenti il riquadro non c'è. La scheda resta titolo, spiegazione e
 * scelte, che è tutto ciò che serve a dire sì o no.
 */
const haArgomenti = computed(() => {
    const dato = props.input
    if (dato === null || dato === undefined) return false
    if (Array.isArray(dato)) return dato.length > 0
    if (typeof dato === 'object') return Object.keys(dato as object).length > 0
    return String(dato).trim() !== ''
})

/**
 * ⛔⛔ IL JSON GREZZO ADDOSSO A CHI POSSIEDE IL TELEFONO.
 *
 * Owner 2026-08-12, dal suo screenshot: la scheda che chiedeva di guidare lo
 * schermo mostrava, dentro un riquadro grigio,
 *
 *     {
 *       "obiettivo": "Apri WhatsApp, trova la chat con un contatto…"
 *     }
 *
 * Le graffe, le virgolette e l'indentazione non aiutano a decidere: sono la
 * nostra sintassi finita davanti a una persona. Stessa famiglia di
 * `righe-per-il-modello-sullo-schermo` e del nome interno di un tool mostrato al
 * posto di una frase — un difetto che questo file aveva già curato una volta,
 * per le graffe vuote, e che era rimasto per il caso pieno.
 *
 * ⇒ Quando gli argomenti sono un oggetto piatto di valori semplici — che è la
 * forma della quasi totalità dei nostri tool — si leggono come righe: la voce a
 * sinistra, il valore a destra. Il JSON resta SOLO per le forme annidate, dove
 * appiattire perderebbe informazione e una struttura visibile è meglio di una
 * finta frase.
 */
interface TalosRigaArgomento {
    voce: string
    valore: string
    complesso: boolean
    espandibile: boolean
    limitato: boolean
}

/**
 * ⛔⛔ Owner 2026-08-27, trovato dal vivo su due tool diversi lo stesso
 * giorno: `bulk-tasks` (un array di titoli) e il progetto di un tool che
 * CREA tool (titolo/descrizione leggibili accanto a una struttura tecnica)
 * cadevano ENTRAMBI sul JSON grezzo per un solo campo non piatto — la
 * regola era "tutto o niente", e "niente" voleva dire l'intera scheda.
 *
 * ⇒ Il fallback ora è PER RIGA, non per scheda: un valore primitivo resta
 * una riga leggibile come sempre; un array di primitivi (i titoli di
 * `bulk-tasks`) diventa una riga con i valori uniti da virgola — non
 * `[object Object]`, non JSON; un valore davvero strutturato (un oggetto,
 * o un array di oggetti — dove appiattire perderebbe informazione)
 * resta JSON, ma DENTRO la sua riga, con l'etichetta del campo accanto,
 * non come un blocco unico e anonimo che sostituisce l'intera scheda.
 * Titolo e descrizione di un tool proposto restano leggibili anche
 * quando il campo tecnico accanto non lo è.
 */
function testoDiRiga(valore: unknown): string {
    if (valore === null || valore === undefined) return ''
    if (typeof valore === 'string') return valore
    if (typeof valore === 'number' || typeof valore === 'boolean') return String(valore)
    if (Array.isArray(valore) && valore.every((elemento) => elemento === null
        || ['string', 'number', 'boolean'].includes(typeof elemento))) {
        return valore.map((elemento) => String(elemento)).join(', ')
    }
    try {
        return JSON.stringify(valore)
    } catch {
        return String(valore)
    }
}

/*
 * ⭐ CONSENSO-ARG-01 (owner 25/09/2026, «parole per le chiavi comuni»): le chiavi più frequenti degli strumenti hanno una
 * parola; le altre restano la chiave ripulita con l'iniziale maiuscola. ⛔ Il dizionario è CHIUSO e ogni voce ha la sua
 * stringa: una chiave che non c'è non passa mai da `t()` — non si stampa mai un identificativo di traduzione (il difetto
 * che questa scheda ha già pagato, vedi sotto).
 */
const { t } = useTalosI18n()
const PAROLE_DEGLI_ARGOMENTI: Readonly<Record<string, string>> = {
    title: 'chat.toolArg.title',
    body: 'chat.toolArg.text',
    text: 'chat.toolArg.text',
    content: 'chat.toolArg.content',
    format: 'chat.toolArg.format',
    path: 'chat.toolArg.path',
    url: 'chat.toolArg.url',
    query: 'chat.toolArg.query',
    name: 'chat.toolArg.name',
    description: 'chat.toolArg.description',
    filename: 'chat.toolArg.filename',
    // ⛔ Riga 18: il passo delicato (pagamento, cancellazione, invio) a cui la persona sta dicendo sì, uno (`passoConsentito.ts`)
    consenti_passo: 'chat.toolArg.allowedStep',
}
function etichettaArgomento(voce: string): string {
    const chiave = PAROLE_DEGLI_ARGOMENTI[voce.toLowerCase()]
    if (chiave) return t(chiave)
    const pulita = voce.replace(/[_-]+/g, ' ').trim()
    return pulita.charAt(0).toLocaleUpperCase() + pulita.slice(1)
}

const righeArgomenti = computed<TalosRigaArgomento[] | null>(() => {
    const dato = props.input
    if (dato === null || typeof dato !== 'object' || Array.isArray(dato)) return null
    const voci = Object.entries(dato as Record<string, unknown>)
    if (voci.length === 0) return null
    /*
     * ⛔ IL TETTO VALE ANCHE QUI, e me l'ha ricordato un test rosso.
     *
     * `MAX_RENDERED_ARGUMENTS` esisteva sul percorso JSON; passando alle righe
     * l'avevo perso, e un argomento da 5.000 caratteri sarebbe finito intero
     * nella scheda. Il riquadro scorre, quindi non si vedeva — ma una scheda di
     * consenso che porta dentro una stringa senza limiti è la stessa firma in
     * bianco di quando i bottoni uscivano dallo schermo: la persona approva ciò
     * che legge, e ciò che non finisce mai non si legge.
     *
     * Il budget è dell'INTERA scheda, non della singola voce: dieci argomenti da
     * quattromila caratteri sarebbero quarantamila.
     */
    let rimanenti = MAX_RENDERED_ARGUMENTS
    return voci.map(([voce, valore]) => {
        const intero = testoDiRiga(valore)
        const complesso = valore !== null && typeof valore === 'object'
            && (!Array.isArray(valore) || valore.some(item => item !== null && typeof item === 'object'))
        const limitato = intero.length > rimanenti
        const tagliato = limitato ? `${intero.slice(0, Math.max(0, rimanenti))}…` : intero
        rimanenti = Math.max(0, rimanenti - intero.length)
        return {
            // `file_id` → `file id`: si toglie la sintassi, non si inventa un
            // nome. Tradurre queste voci vorrebbe una stringa per ogni argomento
            // di ogni tool, e una mancante stamperebbe una chiave i18n al posto
            // suo — il difetto che questa scheda ha già pagato una volta.
            voce: etichettaArgomento(voce),
            valore: tagliato,
            complesso,
            espandibile: complesso || tagliato.length > 82,
            limitato,
        }
    })
})

/*
 * ⛔ CONSENSO-TASTIERA-01 (Pad, 25/09/2026): la scheda compariva con la tastiera ancora aperta sotto (il campo della
 * chat teneva il fuoco) e ne copriva metà. Quando la scheda compare, il campo di testo lascia il fuoco: su Android la
 * tastiera si chiude, e l'ascoltatore `keyboardDidHide` di `services/nativeFraming.ts` fa il resto (Capacitor
 * Keyboard, capacitorjs.com/docs/apis/keyboard, letto il 25/09/2026).
 */
onMounted(() => {
    const attivo = document.activeElement
    if (attivo instanceof HTMLTextAreaElement || attivo instanceof HTMLInputElement) attivo.blur()
})
const argId = useId()
const expanded = ref(new Set<number>())
const limited = computed(() => haArgomenti.value
    && (righeArgomenti.value?.some(row => row.limitato) ?? rendered.value.limited))
const actionIcons = { read: Search, write: FilePenLine, outbound: Send, execute: Terminal }
const icon = computed(() => {
    if (props.altraChat) return Files
    if (props.actions.includes('outbound')) return Send
    const action = props.actions[0]
    return action ? actionIcons[action] : ShieldQuestionMark
})

const body = ref<HTMLElement | null>(null)
const confirming = ref(false)
const canSave = computed(() => props.allowPersistent && !props.altraChat && !props.dalTesto)
const drag = useTalosDecisionDrag(() => emit('later'), () => !props.altraChat && !confirming.value)

// App e Barra identificano la richiesta con request_id. Anche se la scheda
// viene riutilizzata, una conferma non deve passare alla richiesta seguente.
watch([
    () => props.input, () => props.title, () => props.description, () => props.sessionTitle,
    () => props.actions.join(','), () => props.altraChat, () => props.allowPersistent,
], () => {
    confirming.value = false
    expanded.value.clear()
    if (body.value) body.value.scrollTop = 0
})

function toggle(index: number, event: MouseEvent): void {
    if (expanded.value.delete(index)) return
    expanded.value.add(index)
    const trigger = event.currentTarget as HTMLElement
    void nextTick(() => {
        const panel = body.value
        if (!panel || !trigger.isConnected) return
        const rect = panel.getBoundingClientRect()
        const row = trigger.closest('dt')?.parentElement
        if (row && row.getBoundingClientRect().bottom > rect.bottom) {
            panel.scrollTop += trigger.getBoundingClientRect().top - rect.top
        }
    })
}

async function confirmMode(enabled: boolean): Promise<void> {
    confirming.value = enabled && canSave.value
    await nextTick()
    const panel = body.value
    if (!panel) return
    panel.scrollTop = 0
    const target = enabled ? panel.querySelector<HTMLElement>('h3')
        : panel.parentElement?.querySelector<HTMLElement>('.td-always')
    target?.focus({ preventScroll: !enabled })
}

function dismiss(): void {
    if (confirming.value) void confirmMode(false)
    else emit('later')
}

useTalosOverlayBack(dismiss, () => confirming.value)
</script>

<template>
    <Teleport to="body">
        <section
            data-testid="talos-tool-consent"
            role="dialog"
            aria-labelledby="talos-tool-authorization-title"
            :aria-describedby="altraChat ? 'talos-tool-description' : 'talos-tool-description talos-tool-scope'"
            tabindex="-1"
            class="talos-decision talos-carta-in-basso pointer-events-auto fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[95] mx-auto flex max-h-[85dvh] w-auto max-w-[560px] flex-col"
            @keydown.esc.stop="dismiss"
        >
            <div class="td-head shrink-0" :class="{ 'td-draggable': !altraChat && !confirming }" v-on="drag">
                <component :is="icon" class="size-5 shrink-0" aria-hidden="true" />
                <div class="min-w-0">
                    <p class="td-kind">
                        {{ altraChat ? $t('chat.decision.cross') : actions.map(action => t(`chat.toolAction.${action}`)).join(' · ') }}
                    </p>
                    <p v-if="!altraChat && pendingCount > 1" class="td-count">
                        {{ $t('chat.pendingAuthorizationCount', { count: pendingCount }) }}
                    </p>
                </div>
                <Button
                    v-if="confirming || altraChat"
                    type="button" variant="ghost" data-testid="talos-tool-consent-later"
                    :aria-label="confirming ? $t('chat.decision.back') : $t(closeLabel)"
                    :aria-describedby="!confirming && fileRequests ? 'talos-cross-chat-consequence' : undefined"
                    class="td-close talos-pressable min-h-touch min-w-touch"
                    @click="dismiss"
                >
                    <X class="size-4" aria-hidden="true" />
                </Button>
                <Button
                    v-else type="button" variant="ghost" data-testid="talos-tool-consent-later"
                    :aria-label="$t('chat.authorizationLater')"
                    :aria-describedby="fileRequests ? 'talos-cross-chat-consequence' : undefined"
                    class="td-later talos-pressable min-h-touch min-w-touch"
                    @click="emit('later')"
                >
                    <Clock3 class="size-4" aria-hidden="true" />{{ $t('chat.decision.later') }}
                </Button>
            </div>

            <div ref="body" class="td-body min-h-0 flex-1 overflow-y-auto overscroll-contain" tabindex="0">
                <TalosCrossChatNotice v-if="!confirming" :count="fileRequests" :current-file="altraChat" />
                <h2 id="talos-tool-authorization-title" class="td-title">{{ title }}</h2>
                <p data-testid="talos-tool-consent-from" class="td-origin wrap-anywhere" :title="sessionTitle">
                    <MessageSquare class="size-4 shrink-0" aria-hidden="true" />
                    <span>{{ $t(altraChat ? 'chat.altraChatAskedIn' : 'chat.authorizationFromChatShort') }} “{{ sessionTitle }}”</span>
                </p>
                <p id="talos-tool-description" class="td-description">{{ description }}</p>

                <template v-if="confirming">
                    <h3 tabindex="-1" class="mt-4 border-t border-[var(--talos-border)] pt-4 text-lg font-semibold leading-tight">
                        {{ $t('chat.decision.toolAlwaysTitle') }}
                    </h3>
                    <p id="talos-tool-scope" class="td-description">{{ $t('chat.decision.toolAlwaysBody') }}</p>
                </template>
                <template v-else-if="!altraChat && haArgomenti">
                    <p v-if="limited" data-testid="talos-tool-consent-limit" class="mt-3 text-sm font-medium">
                        {{ $t('chat.decision.limit') }}
                    </p>
                    <dl v-if="righeArgomenti" data-testid="talos-tool-consent-arguments" class="td-args">
                        <div
                            v-for="(row, index) in righeArgomenti" :key="index"
                            :class="{ stacked: row.valore.length > 34 || row.espandibile, disclosure: row.espandibile }"
                        >
                            <dt>
                                <button
                                    v-if="row.espandibile" type="button"
                                    class="talos-pressable min-h-touch"
                                    :aria-expanded="expanded.has(index)"
                                    :aria-controls="argId + '-' + index"
                                    @click="toggle(index, $event)"
                                >
                                    {{ row.voce }}<ChevronDown class="size-4 shrink-0" aria-hidden="true" />
                                </button>
                                <template v-else>{{ row.voce }}</template>
                            </dt>
                            <dd
                                :id="row.espandibile ? argId + '-' + index : undefined"
                                :class="{ 'font-mono': row.complesso, 'td-anteprima': row.espandibile && !expanded.has(index) }"
                            >{{ row.valore }}</dd>
                        </div>
                    </dl>
                    <pre v-else data-testid="talos-tool-consent-input" class="td-args whitespace-pre-wrap wrap-anywhere font-mono">{{ rendered.text }}</pre>
                </template>
            </div>

            <div class="td-foot shrink-0">
                <div v-if="confirming" class="td-actions">
                    <Button type="button" variant="ghost" data-testid="talos-tool-consent-back" class="talos-pressable min-h-touch" @click="confirmMode(false)">
                        <ArrowLeft class="size-4" aria-hidden="true" />{{ $t('chat.decision.back') }}
                    </Button>
                    <Button
                        type="button" data-testid="talos-tool-consent-confirm" class="td-primary talos-pressable min-h-touch"
                        :disabled="!canSave" @click="canSave && emit('alwaysAllow')"
                    >{{ $t('chat.authorizationAlways') }}</Button>
                </div>
                <template v-else>
                    <p v-if="!altraChat" id="talos-tool-scope" class="td-scope">
                        <ShieldCheck class="size-4 shrink-0" aria-hidden="true" />
                        <span v-if="dalTesto">{{ $t('chat.actionWrittenAsText') }}</span>
                        <span v-else-if="allowPersistent">{{ $t('chat.consentScopeNote') }}</span>
                        <span v-else data-testid="talos-tool-consent-no-always">{{ $t('chat.authorizationAlwaysUnavailable') }}</span>
                    </p>
                    <div class="td-actions" :class="{ 'td-cross': altraChat }">
                        <Button
                            type="button" variant="ghost" data-testid="talos-tool-consent-deny"
                            class="talos-pressable min-h-touch" @click="emit('deny')"
                        >{{ altraChat ? $t('chat.altraChatNo') : $t('chat.denyTool') }}</Button>
                        <Button
                            type="button" data-testid="talos-tool-consent-allow-once"
                            class="td-primary talos-pressable min-h-touch" @click="emit('allowTurn')"
                        >{{ altraChat ? $t('chat.altraChatYes') : $t('chat.consentOnce') }}</Button>
                    </div>
                    <Button
                        v-if="canSave" type="button" variant="ghost" data-testid="talos-tool-consent-always"
                        class="td-always talos-pressable min-h-touch" @click="confirmMode(true)"
                    >
                        {{ $t('chat.authorizationAlways') }}
                        <ChevronRight class="size-4" aria-hidden="true" />
                    </Button>
                </template>
            </div>
        </section>
    </Teleport>
</template>

<style scoped>
.td-args {
    margin-top: .8rem;
    border: 1px solid var(--talos-border);
    border-radius: 1rem;
    padding: .0625rem .875rem;
    background: color-mix(in srgb, var(--talos-text) 5%, transparent);
    font-size: calc(.89rem * var(--talos-ui-scale, 1));
    line-height: 1.45;
    overflow-wrap: anywhere;
}
pre.td-args { padding-block: .625rem; }
.td-args > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: .5rem;
    padding-block: .625rem;
}
.td-args > div + div { border-top: 1px solid var(--talos-border); }
.td-args dt {
    flex: none;
    max-width: 43%;
    font-size: .92em;
    color: color-mix(in srgb, var(--talos-text) 25%, var(--talos-muted));
}
.td-args dd {
    min-width: 0;
    white-space: pre-wrap;
    text-align: right;
    font-weight: 500;
}
.td-args .stacked { display: block; }
.stacked dt { max-width: none; }
.stacked dd { text-align: left; font-weight: 400; margin-top: .1875rem; }
.td-args .disclosure { padding-block: 0; }
.disclosure button {
    display: flex;
    width: 100%;
    justify-content: space-between;
    align-items: center;
    gap: .5rem;
    text-align: left;
    color: var(--talos-text);
    font-weight: 600;
    font-size: calc(.86rem * var(--talos-ui-scale, 1));
}
.disclosure button[aria-expanded="true"] svg { transform: rotate(180deg); }
/* Chi decide vede sempre l'inizio di ciò che autorizza: chiuso vuol dire accorciato, mai nascosto. */
.disclosure dd { margin-bottom: .8rem; }
.disclosure dd.td-anteprima {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
}
.disclosure dd.font-mono { font-size: .9em; }
@media (max-width: 356px) {
    .td-args > div { display: block; }
    .td-args dt { max-width: none; }
    .td-args dd { text-align: left; }
}
</style>
