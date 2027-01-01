<script setup lang="ts">
/**
 * ⛔ K3-TERM T3 (ledger `LEDGER-K3-TERMINALE-2026-10-16.md`): la vista Terminale del Codice su r4. Owner 16/10: si scrive
 * direttamente nel terminale (xterm 6.0.0, come il desktop e Hermes), con una barra dei tasti su una riga sopra la tastiera; più
 * schede come il desktop (`legacy/app.js:15783-16260` @ `2161afb32`). xterm si carica solo qui (import dinamico): il pacchetto
 * d'avvio non lo porta. Una xterm per scheda, creata la prima volta che la scheda diventa attiva e tenuta finché la scheda c'è.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, RefreshCw, SquareTerminal, X } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import type { ClienteTerminaleR4, SchedaTerminaleR4 } from '@/composables/useTerminaleR4'
import { useTerminaleR4 } from '@/composables/useTerminaleR4'
import {
    SCHEDE_MASSIME_R4,
    TASTI_TERMINALE_R4,
    conModificatoriR4,
    fraseErroreTerminaleR4,
    frasiAvvioFallitoR4,
    sequenzaTastoR4,
    testoTerminaleR4,
    titoloSchedaR4,
} from '@/lib/harness/r4/terminaleR4'
import { attaccaImeR4 } from '@/lib/harness/r4/imeAndroidR4'
import type { Terminal } from '@xterm/xterm'
import type { FitAddon } from '@xterm/addon-fit'

const props = defineProps<{ sessioneId: string; cliente: ClienteTerminaleR4 }>()
const { locale, t: traduci } = useTalosI18n()
const tr = (chiave: string, valori?: Record<string, unknown>) => testoTerminaleR4(chiave, locale.value, valori)

const t = useTerminaleR4({ sessioneId: () => props.sessioneId, cliente: props.cliente })
const schede = t.schede
const attiva = t.attiva
const idTerminale = useId()
const linguette = ref<HTMLElement | null>(null)

// Attivazione manuale. Esplorare le linguette non deve collegare nuove shell o sottrarre tasti a xterm.
function tastoScheda(evento: KeyboardEvent, indice: number) {
    if (evento.altKey || evento.ctrlKey || evento.metaKey) return
    const n = schede.value.length
    const verso: Record<string, number> = { ArrowRight: indice + 1, ArrowLeft: indice - 1, Home: 0, End: n - 1 }
    if (!Object.hasOwn(verso, evento.key)) return
    evento.preventDefault()
    linguette.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[(verso[evento.key] + n) % n]?.focus()
}
watch(attiva, () => {
    linguette.value?.querySelector('[data-attiva="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}, { flush: 'post' })

interface Schermo { term: Terminal; fit: FitAddon; cols: number; rows: number; scrittaUscita: boolean; staccaIme: () => void }
const schermi = new Map<string, Schermo>()
const contenitori = new Map<string, HTMLElement>()
const area = ref<HTMLElement | null>(null)
const modificatori = ref({ ctrl: false, alt: false })
/** Le frecce con le icone dell'app: i glifi ← → del carattere a spaziatura fissa uscivano più piccoli e più bassi di ↑ ↓ (foto del Pad, 16/10). */
const ICONE_TASTI: Record<string, typeof ArrowLeft> = { sinistra: ArrowLeft, giu: ArrowDown, su: ArrowUp, destra: ArrowRight }

let xterm: Promise<{ Terminal: typeof Terminal; FitAddon: typeof FitAddon }> | null = null
function caricaXterm() {
    xterm ??= Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit'), import('@xterm/xterm/css/xterm.css')])
        .then(([x, f]) => ({ Terminal: x.Terminal, FitAddon: f.FitAddon }))
    return xterm
}

/** I colori dei blocchi di codice della chat (`--talos-code-*`), letti dal tema: il terminale segue chiaro e scuro come il resto. */
function tema() {
    const s = area.value ? getComputedStyle(area.value) : null
    const v = (nome: string, riserva: string) => s?.getPropertyValue(nome).trim() || riserva
    return {
        background: v('--talos-code-bg', v('--talos-window-bg', '#111318')),
        foreground: v('--talos-code-text', v('--talos-text', '#e6e6e6')),
        cursor: v('--talos-accent', '#d6a14a'),
        selectionBackground: v('--talos-accent-soft', 'rgba(214,161,74,0.3)'),
        fontFamily: v('--talos-font-mono', 'ui-monospace, monospace'),
    }
}

function ridimensionaAttiva() {
    const id = attiva.value
    const s = id ? schermi.get(id) : null
    if (!s) return
    try { s.fit.fit() } catch { /* contenitore nascosto: si rifà quando torna visibile */ }
    if (s.term.cols !== s.cols || s.term.rows !== s.rows) {
        s.cols = s.term.cols
        s.rows = s.term.rows
        void t.ridimensiona(s.cols, s.rows)
    }
}

async function prepara(terminalId: string) {
    let s = schermi.get(terminalId)
    if (!s) {
        // Misurare col font di ripiego taglia le ultime righe quando arriva quello del tema.
        const fontSize = 13
        const colori = tema()
        const [{ Terminal: T, FitAddon: F }] = await Promise.all([
            caricaXterm(),
            document.fonts?.load(`${fontSize}px ${colori.fontFamily}`).catch(() => undefined),
        ])
        await nextTick()
        const el = contenitori.get(terminalId)
        if (!el || schermi.has(terminalId)) return
        const term = new T({
            fontFamily: colori.fontFamily,
            fontSize,
            cursorBlink: true,
            scrollback: 5000,
            theme: { background: colori.background, foreground: colori.foreground, cursor: colori.cursor, selectionBackground: colori.selectionBackground },
        })
        const fit = new F()
        term.loadAddon(fit)
        term.open(el)
        // TERM-IME: la tastiera Android (keyCode 229) passa dalla nostra cura, non dal diff di xterm 6.0.0 (xterm #3600)
        const staccaIme = attaccaImeR4(term)
        term.onData((dati) => {
            const m = modificatori.value
            const testo = m.ctrl || m.alt ? conModificatoriR4(dati, m) : dati
            if (m.ctrl || m.alt) modificatori.value = { ctrl: false, alt: false }
            void t.scrivi(testo)
        })
        s = { term, fit, cols: 0, rows: 0, scrittaUscita: false, staccaIme }
        schermi.set(terminalId, s)
    }
    const schermo = s
    await t.collega(terminalId, { scrivi: (testo) => schermo.term.write(testo), azzera: () => { schermo.term.reset(); schermo.scrittaUscita = false } })
    ridimensionaAttiva()
}

function tasto(id: string) {
    if (id === 'ctrl' || id === 'alt') {
        modificatori.value = { ...modificatori.value, [id]: !modificatori.value[id] }
        return
    }
    const s = attiva.value ? schermi.get(attiva.value) : null
    if (!s) return
    const seq = sequenzaTastoR4(id, { cursoreApplicazione: s.term.modes.applicationCursorKeysMode })
    if (seq) s.term.input(seq, true)
    s.term.focus()
}

async function nuova() { await t.nuova() }
async function chiudi(id: string) {
    const dalPulsante = area.value?.parentElement?.querySelector('.talos-codice-r4-terminale-chiudi:focus')
    const s = schermi.get(id)
    s?.staccaIme()
    s?.term.dispose()
    schermi.delete(id)
    if (!await t.chiudi(id) || !dalPulsante) return
    await nextTick()
    // Non sottrarre il fuoco a xterm o a un altro controllo scelto durante la richiesta.
    if (document.activeElement === document.body) {
        area.value?.parentElement?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], .talos-codice-r4-terminale-nuova')?.focus()
    }
}
function ricollega() { if (attiva.value) void prepara(attiva.value) }

function registra(id: string, el: unknown) {
    if (el instanceof HTMLElement) contenitori.set(id, el)
    else contenitori.delete(id)
}

/** Shell uscita o mai partita: la frase del desktop anche dentro il terminale, come `[shell chiusa, codice N]` del desktop. */
watch(schede, (elenco) => {
    for (const s of elenco) {
        const schermo = schermi.get(s.terminalId)
        if (!schermo || schermo.scrittaUscita || s.stato !== 'terminato') continue
        const frase = s.erroreAvvio ? frasiAvvioFallitoR4(s.erroreAvvio, locale.value) : tr('app.terminal.shellClosed', { codice: s.codiceUscita ?? '?' })
        schermo.term.write(`\r\n[${frase}]\r\n`)
        schermo.scrittaUscita = true
    }
}, { deep: true })

watch(attiva, (id) => {
    if (!id) return
    if (!schermi.has(id)) void prepara(id)
    else void nextTick(() => { ridimensionaAttiva(); schermi.get(id)?.term.focus() })
})

const ETICHETTA_STATO: Record<SchedaTerminaleR4['stato'], string> = {
    attesa: 'processi.terminal.stateWaiting',
    connessione: 'processi.terminal.stateConnecting',
    connesso: 'processi.terminal.stateConnected',
    terminato: 'processi.terminal.stateShellClosed',
    disconnesso: 'processi.terminal.stateDisconnected',
}
const corrente = computed(() => schede.value.find((s) => s.terminalId === attiva.value) ?? null)
const piede = computed(() => {
    const s = corrente.value
    if (!s) return ''
    if (s.erroreAvvio) return frasiAvvioFallitoR4(s.erroreAvvio, locale.value)
    const cartella = s.cartella.split('/').filter(Boolean).pop() ?? ''
    const stato = tr(ETICHETTA_STATO[s.stato]) + (s.stato === 'connesso' && s.ripreso ? ` · ${tr('app.terminal.shellResumed')}` : '')
    return [tr('processi.terminal.openedByYou'), cartella, stato].filter(Boolean).join(' · ')
})
const puoAprire = computed(() => schede.value.length < SCHEDE_MASSIME_R4)
const limiteSchede = computed(() => tr('processi.terminal.tooManyTabs', { n: SCHEDE_MASSIME_R4 }))
const tastiBloccati = computed(() => corrente.value?.stato === 'disconnesso' || corrente.value?.stato === 'terminato')
const indiceTasto = ref(0)

// Solo la barra ausiliaria gestisce la navigazione a frecce. xterm riceve i suoi tasti come prima.
function muoviFuocoTasti(evento: KeyboardEvent, indice: number) {
    if (evento.ctrlKey || evento.altKey || evento.metaKey || evento.shiftKey || evento.isComposing) return
    const n = TASTI_TERMINALE_R4.length
    const posizioni: Record<string, number> = { ArrowRight: indice + 1, ArrowLeft: indice - 1, Home: 0, End: n - 1 }
    if (!Object.hasOwn(posizioni, evento.key)) return
    evento.preventDefault()
    const barra = (evento.currentTarget as HTMLButtonElement).parentElement
    barra?.querySelectorAll('button')[(posizioni[evento.key] + n) % n]?.focus()
}
/** J3 (24/10/2026): l'errore del Terminale (un «+» rifiutato, il ponte che non si apre, una chiusura fallita) si vede, anche senza schede. */
const erroreTerminale = computed(() => (t.errore.value ? fraseErroreTerminaleR4(t.errore.value, locale.value) : ''))

let osservatore: ResizeObserver | null = null
onMounted(async () => {
    if (typeof ResizeObserver === 'function' && area.value) {
        osservatore = new ResizeObserver(() => ridimensionaAttiva())
        osservatore.observe(area.value)
    }
    await t.carica()
})
onBeforeUnmount(() => {
    osservatore?.disconnect()
    for (const s of schermi.values()) { s.staccaIme(); s.term.dispose() }
    schermi.clear()
    void t.distruggi()
})

defineExpose({ ridimensionaAttiva })
</script>

<style scoped>
.talos-codice-r4-terminale { overflow-y: auto; overscroll-behavior: contain; }
.talos-codice-r4-terminale :is(.talos-codice-r4-terminale-testa, .talos-codice-r4-tasti, .talos-codice-r4-terminale-piede) { flex-shrink: 0; }
.talos-codice-r4-terminale button { min-width: max(48px, var(--talos-touch-target, 3rem)); min-height: max(48px, var(--talos-touch-target, 3rem)); }
.talos-codice-r4-terminale button:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: -3px; }
.talos-codice-r4-terminale-testa { padding-block: 0.25rem; }
.talos-codice-r4-terminale-linguetta[data-attiva="true"] { border-color: transparent; background: var(--talos-accent-soft); border-radius: 0.875rem; }
.talos-codice-r4-terminale-linguetta[data-attiva="true"] .talos-codice-r4-terminale-scheda { font-weight: 650; }
.talos-codice-r4-terminale-area { min-height: 5rem; overflow: hidden; }
.talos-codice-r4-terminale-vuoto { overflow-y: auto; justify-content: safe center; }
.talos-codice-r4-terminale-limite { margin: 0; padding: 0.5rem 0.875rem; color: var(--talos-text); font-size: calc(0.875rem * var(--talos-ui-scale, 1)); background: var(--talos-panel-soft); }
.talos-codice-r4-terminale-piede { padding-block: 0.375rem; font-size: calc(0.875rem * var(--talos-ui-scale, 1)); line-height: 1.4; }
.talos-codice-r4-terminale-piede > span { white-space: normal; overflow-wrap: anywhere; }
.talos-codice-r4-terminale-ricollega { flex-shrink: 0; max-width: 50%; font-weight: 600; color: var(--talos-text); text-decoration: underline; text-underline-offset: 0.2em; }
.talos-codice-r4-tasto { border-radius: 0.6875rem; flex-grow: 1; }
.talos-codice-r4-tasto[aria-pressed="true"] { font-weight: 700; box-shadow: inset 0 -3px currentColor; }
.talos-codice-r4-tasto:disabled { opacity: 0.5; }
@media (max-height: 430px) {
    .talos-codice-r4-terminale .talos-codice-r4-terminale-testa,
    .talos-codice-r4-terminale .talos-codice-r4-tasti,
    .talos-codice-r4-terminale .talos-codice-r4-terminale-piede { padding-block: 0; }
}
@media (prefers-reduced-motion: reduce) {
    .talos-codice-r4-terminale button { transition: none; }
    .talos-codice-r4-tasti { scroll-behavior: auto; }
}
</style>

<template>
    <section data-testid="talos-codice-r4-terminale" class="talos-codice-r4-terminale">
        <div v-if="schede.length" class="talos-codice-r4-terminale-testa">
            <div ref="linguette" class="talos-codice-r4-terminale-schede" role="tablist" :aria-label="tr('mobile.schede.label')">
                <div
                    v-for="(s, i) in schede"
                    :key="s.terminalId"
                    class="talos-codice-r4-terminale-linguetta"
                    :data-attiva="s.terminalId === attiva"
                >
                    <button
                        :id="`${idTerminale}-scheda-${s.terminalId}`"
                        type="button"
                        role="tab"
                        data-testid="talos-codice-r4-terminale-scheda"
                        :data-stato="s.stato"
                        :aria-selected="s.terminalId === attiva"
                        :aria-label="`${titoloSchedaR4(s, schede, locale)} · ${tr(ETICHETTA_STATO[s.stato])}`"
                        :aria-controls="`${idTerminale}-schermo-${s.terminalId}`"
                        :tabindex="s.terminalId === attiva ? 0 : -1"
                        class="talos-codice-r4-terminale-scheda"
                        @click="attiva = s.terminalId"
                        @keydown="tastoScheda($event, i)"
                    >
                        <span class="talos-codice-r4-terminale-pallino" :data-stato="s.stato" aria-hidden="true" />
                        <span class="truncate">{{ titoloSchedaR4(s, schede, locale) }}</span>
                    </button>
                    <button
                        type="button"
                        :data-testid="`talos-codice-r4-terminale-chiudi-${s.terminalId}`"
                        class="talos-codice-r4-terminale-chiudi"
                        :title="traduci('harness.terminalCloseHint')"
                        :aria-label="`${tr('processi.terminal.close')}: ${titoloSchedaR4(s, schede, locale)}`"
                        @click="void chiudi(s.terminalId)"
                    >
                        <X class="size-3.5" aria-hidden="true" />
                    </button>
                </div>
            </div>
            <button
                type="button"
                data-testid="talos-codice-r4-terminale-piu"
                class="talos-codice-r4-terminale-piu"
                :disabled="!puoAprire"
                :aria-label="puoAprire ? tr('processi.terminal.newTab') : limiteSchede"
                @click="void nuova()"
            >
                <Plus class="size-4" aria-hidden="true" />
            </button>
        </div>

        <p v-if="!puoAprire" class="talos-codice-r4-terminale-limite" role="status">{{ limiteSchede }}</p>
        <div ref="area" class="talos-codice-r4-terminale-area">
            <div v-if="!schede.length" data-testid="talos-codice-r4-terminale-vuoto" class="talos-codice-r4-terminale-vuoto">
                <SquareTerminal class="talos-codice-r4-terminale-simbolo" aria-hidden="true" />
                <h3>{{ tr('processi.terminal.noTabs') }}</h3>
                <p>{{ tr('app.terminal.pressNew') }}</p>
                <button type="button" data-testid="talos-codice-r4-terminale-nuova" class="talos-codice-r4-terminale-nuova" @click="void nuova()">
                    <Plus class="size-4" aria-hidden="true" /> {{ tr('processi.terminal.new') }}
                </button>
            </div>
            <div
                v-for="s in schede"
                v-show="s.terminalId === attiva"
                :key="s.terminalId"
                :ref="(el) => registra(s.terminalId, el)"
                :id="`${idTerminale}-schermo-${s.terminalId}`"
                :aria-labelledby="`${idTerminale}-scheda-${s.terminalId}`"
                role="tabpanel"
                class="talos-codice-r4-terminale-schermo"
            />
        </div>

        <!-- J3: la stessa forma della riga d'errore del compositore (`talos-codice-r4-errore`), nessun disegno nuovo -->
        <div
            v-if="erroreTerminale"
            role="alert"
            data-testid="talos-codice-r4-terminale-errore"
            :data-codice="t.errore.value"
            class="mb-2 rounded-md border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-3 text-sm text-[var(--talos-danger)]"
        >{{ erroreTerminale }}</div>
        <p v-if="corrente" data-testid="talos-codice-r4-terminale-piede" class="talos-codice-r4-terminale-piede" role="status">
            <span class="talos-codice-r4-terminale-pallino" :data-stato="corrente.stato" aria-hidden="true" />
            <span class="min-w-0 flex-1">{{ piede }}</span>
            <button
                v-if="corrente.stato === 'disconnesso'"
                type="button"
                data-testid="talos-codice-r4-terminale-ricollega"
                class="talos-codice-r4-terminale-ricollega"
                @click="ricollega"
            >
                <RefreshCw class="size-3.5" aria-hidden="true" /> {{ tr('mobile.ricollega') }}
            </button>
        </p>

        <div v-if="corrente" class="talos-codice-r4-tasti" role="toolbar" :aria-label="tr('mobile.tasti.label')">
            <button
                v-for="(k, indice) in TASTI_TERMINALE_R4"
                :key="k.id"
                type="button"
                :data-testid="`talos-codice-r4-tasto-${k.id}`"
                class="talos-codice-r4-tasto"
                :tabindex="indiceTasto === indice ? 0 : -1"
                :disabled="tastiBloccati"
                @focus="indiceTasto = indice"
                @keydown="muoviFuocoTasti($event, indice)"
                :aria-label="tr(`mobile.tasti.${k.id}`)"
                :aria-pressed="k.modificatore ? modificatori[k.id as 'ctrl' | 'alt'] : undefined"
                :title="k.modificatore ? tr('mobile.tasti.premuto', { tasto: k.etichetta }) : undefined"
                @mousedown.prevent
                @click="tasto(k.id)"
            >
                <component :is="ICONE_TASTI[k.id]" v-if="ICONE_TASTI[k.id]" class="size-4" aria-hidden="true" />
                <template v-else>{{ k.etichetta }}</template>
            </button>
        </div>
    </section>
</template>

<style scoped>
.talos-codice-r4-terminale {
    min-width: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    --bersaglio: max(48px, var(--talos-touch-target, 3rem));
}
.talos-codice-r4-terminale button { min-width: var(--bersaglio); min-height: var(--bersaglio); }
.talos-codice-r4-terminale button:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: -2px; }
.talos-codice-r4-terminale-testa, .talos-codice-r4-tasti, .talos-codice-r4-terminale-piede { flex: none; }
.talos-codice-r4-terminale-schede, .talos-codice-r4-tasti {
    scroll-padding-inline: 0.375rem;
    overscroll-behavior-x: contain;
}
.talos-codice-r4-terminale-linguetta { position: relative; }
.talos-codice-r4-terminale-scheda { padding-inline: 0.625rem 0.25rem; gap: 0.5rem; border-radius: 0.625rem; }
.talos-codice-r4-terminale-scheda[aria-selected="true"] { font-weight: 650; }
.talos-codice-r4-terminale-pallino { width: 0.4375rem; height: 0.4375rem; }
.talos-codice-r4-terminale-piu { color: var(--talos-text); }
.talos-codice-r4-terminale-area { min-height: 5rem; }
.talos-codice-r4-terminale-vuoto {
    justify-content: flex-start;
    overflow-y: auto;
    padding: 1.125rem 1.375rem;
    background: var(--talos-window-bg);
    text-wrap: pretty;
    line-height: 1.5;
}
.talos-codice-r4-terminale-simbolo {
    flex: none;
    margin: auto 0 0.375rem;
    width: 3.125rem;
    height: 3.125rem;
    padding: 0.75rem;
    border-radius: 1rem;
    background: var(--talos-accent-soft);
    color: var(--talos-text);
}
.talos-codice-r4-terminale-vuoto h3 {
    font-size: calc(1.125rem * var(--talos-ui-scale, 1));
    font-weight: 650;
    letter-spacing: -0.02em;
    line-height: 1.25;
    color: var(--talos-text);
}
.talos-codice-r4-terminale-vuoto p { max-width: 36ch; }
.talos-codice-r4-terminale-nuova {
    justify-content: center;
    margin: 0.75rem 0 auto;
    border: 0;
    border-radius: 0.875rem;
    background: var(--talos-accent);
    color: var(--talos-accent-contrast, var(--primary-foreground));
    font-weight: 600;
}
.talos-codice-r4-terminale-piede {
    padding-block: 0.375rem;
    overflow-wrap: anywhere;
    line-height: 1.45;
}
.talos-codice-r4-terminale-ricollega { max-width: 50%; }
.talos-codice-r4-tasti { gap: 0.375rem; padding: 0.375rem 0.5rem; }
.talos-codice-r4-tasto { border-radius: 0.6875rem; font-weight: 550; }
.talos-codice-r4-tasto[aria-pressed="true"] { box-shadow: inset 0 -3px var(--talos-accent); }
@media (prefers-reduced-motion: reduce) {
    .talos-codice-r4-terminale-schede, .talos-codice-r4-tasti { scroll-behavior: auto; }
    .talos-codice-r4-terminale button { transition: none; }
}
</style>
