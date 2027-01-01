<script setup lang="ts">
/**
 * ⛔ K3 Revisione (ledger `LEDGER-K3-REVISIONE-2026-10-17.md`; owner 17/10 «Revisione»): la vista «Review» del Codice su r4, come
 * `#schermoReview` del desktop r4 @ 701c6c0d2 (`index.template.html:789-832`, `components/review.js`, `renderRealReviewList`,
 * `renderReviewFile`). I file sono quelli che la sessione ha scritto (una voce per percorso, dal pannello); il diff è quello
 * dell'ULTIMA scrittura di ogni file, col suo «prima».
 * Adattamenti dichiarati (ledger): le linguette sono quelle del Terminale (BC-63 del desktop: «lo stesso component tab di
 * terminale»), il menu della linguetta diventa il «…» nella testa del diff con le stesse tre voci vere, le copie dicono l'esito
 * nei toast dell'app. Le azioni «fase 3» del desktop (Accetta, Apri nell'editor, Scarta) sono nascoste anche lì: qui non ci sono.
 */
import { computed, nextTick, ref, useId, watch } from 'vue'
import { Copy, FileDiff, EllipsisVertical } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import type { FileR4 } from '@/lib/harness/r4/pannelloR4'
import {
    avvisoSimboliR4, etichettaFileReviewR4, riassuntoReviewR4, suggerimentoFileR4, testaDiffR4, testoCopiatiR4, testoDiffCompletoR4,
    testoDiffDiUnFileR4, testoRevisioneR4,
} from '@/lib/harness/r4/revisioneR4'
import { writeTalosClipboardText } from '@/services/clipboard'
import { useTalosMobileToasts } from '@/stores/toasts'

const props = defineProps<{
    file: FileR4[]
    /** Il percorso dell'ultima scrittura: è il file che si mostra (come `reviewDaDisegnareDopoLaStoria` e `renderReviewFile`). */
    ultimoFile: string | null
    /** «Apri il file» vuole una sessione da cui leggerlo (`puoAprire: () => Boolean(state.realSession.id)`). */
    puoAprire: boolean
}>()
const emit = defineEmits<{ apri: [percorso: string] }>()
const { locale } = useTalosI18n()
const tr = (chiave: string, valori?: Record<string, unknown>) => testoRevisioneR4(chiave, locale.value, valori)
const toasts = useTalosMobileToasts()
/** Come le copie della scheda File: un esito riuscito se ne va dopo 5 s, un rifiuto dopo 6 s. */
const DURATA_RIUSCITO = 5_000
const DURATA_RIFIUTO = 6_000

/** Il file scelto: quello dell'ultima scrittura, finché la persona non ne tocca un altro; una scrittura nuova lo riporta lì. */
const scelto = ref<string | null>(props.ultimoFile)
watch(() => props.ultimoFile, (ultimo) => { if (ultimo) scelto.value = ultimo })
const voce = computed(() => props.file.find((f) => f.path === scelto.value) ?? props.file.at(-1) ?? null)
const testa = computed(() => (voce.value ? testaDiffR4(voce.value, locale.value) : null))
const avviso = computed(() => (voce.value ? avvisoSimboliR4(voce.value, locale.value) : null))
const riassunto = computed(() => (props.file.length ? riassuntoReviewR4(props.file, locale.value) : ''))
const idDiff = useId()
const pulsanteMenu = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const menuAperto = ref(false)
watch(() => voce.value?.path, () => { menuAperto.value = false })

// Il margine è già nel testo di formattaRigheConNumeroR4. Non ricostruire i numeri, neppure per le cancellazioni.
const righe = computed(() => {
    const script = /\.(?:[cm]?[jt]sx?|vue)$/iu.test(voce.value?.path ?? '')
    return (voce.value?.code ?? []).map(([tipo, riga]) => {
        const margine = /^(?:[ 0-9]{4}|[0-9]{5,}) [ +\-] /u.exec(riga)?.[0] ?? ''
        const testo = riga.slice(margine.length)
        const parola = script ? /^\s*(?:export|import|async|const|let|function|class|type|interface|return|if|else|await|throw|new)\b/u.exec(testo)?.[0] : null
        return { tipo, margine, parola, codice: testo.slice(parola?.length ?? 0) }
    })
})

const linguette = ref<HTMLElement | null>(null)
const linguettaDi = (percorso: string) => [...(linguette.value?.querySelectorAll<HTMLElement>('[data-file]') ?? [])].find((b) => b.dataset.file === percorso)
/* Visto sul Pad (telefono, 17/10): la linguetta scelta restava tagliata in fondo alla striscia. Come `tieniInVistaScheda` del desktop
   (F6-1, 26/09): il file scelto scorre in vista, senza muovere la pagina. */
watch(() => voce.value?.path, async (percorso) => {
    if (!percorso) return
    await nextTick()
    linguettaDi(percorso)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}, { flush: 'post', immediate: true })
async function scegli(percorso: string, fuoco = false): Promise<void> {
    scelto.value = percorso
    if (!fuoco) return
    await nextTick()
    linguettaDi(percorso)?.focus()
}
/** La tastiera delle schede (APG «Tabs»): frecce, Inizio e Fine; il file scelto segue il fuoco. */
function tasto(evento: KeyboardEvent, indice: number): void {
    if (evento.altKey || evento.ctrlKey || evento.metaKey) return
    const n = props.file.length
    const verso: Record<string, number> = { ArrowRight: indice + 1, ArrowLeft: indice - 1, Home: 0, End: n - 1 }
    if (!Object.hasOwn(verso, evento.key)) return
    evento.preventDefault()
    void scegli(props.file[(verso[evento.key] + n) % n].path, true)
}

async function copia(testo: string, riuscita: string): Promise<void> {
    try {
        await writeTalosClipboardText(testo)
        toasts.push({ message: riuscita, durationMs: DURATA_RIUSCITO })
    } catch {
        toasts.push({ message: tr('app.common.copyFailed'), durationMs: DURATA_RIFIUTO })
    }
}
const nomeDi = (percorso: string) => percorso.split('/').pop() ?? percorso
const azioni = computed(() => {
    const v = voce.value
    if (!v) return []
    return [
        { id: 'apri', testo: tr('varie.review.menu.open'), attiva: props.puoAprire, fai: () => emit('apri', v.path) },
        { id: 'copia-percorso', testo: tr('varie.review.menu.copyPath'), attiva: true, fai: () => copia(v.path, tr('app.common.pathCopied')) },
        { id: 'copia-diff', testo: tr('varie.review.menu.copyDiff'), attiva: (v.code?.length ?? 0) > 0, fai: () => copia(testoDiffDiUnFileR4(v, locale.value), tr('app.review.diffCopied', { nome: nomeDi(v.path) })) },
    ]
})
async function apriMenu(indice = 0) {
    menuAperto.value = true
    await nextTick()
    menu.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[indice]?.focus()
}
function chiudiMenu() {
    menuAperto.value = false
    pulsanteMenu.value?.focus()
}
function tastoMenu(evento: KeyboardEvent, indice: number) {
    const n = azioni.value.length
    const verso: Record<string, number> = { ArrowDown: indice + 1, ArrowUp: indice - 1, Home: 0, End: n - 1 }
    if (!Object.hasOwn(verso, evento.key)) return
    evento.preventDefault()
    void apriMenu((verso[evento.key] + n) % n)
}
function esciMenu(evento: FocusEvent) {
    if (!menuAperto.value) return
    const prossimo = evento.relatedTarget
    // Un tocco su un punto che non prende il fuoco non dice dove va: il menu si chiude e il fuoco torna al pulsante.
    if (!prossimo) chiudiMenu()
    else if (prossimo instanceof Node && prossimo !== pulsanteMenu.value && !menu.value?.contains(prossimo)) menuAperto.value = false
}
function scegliAzione(a: { attiva: boolean; fai: () => unknown }): void {
    if (!a.attiva) return
    chiudiMenu()
    void a.fai()
}
const copiaTutti = () => copia(testoDiffCompletoR4(props.file, locale.value), testoCopiatiR4(props.file.length, locale.value))
</script>

<template>
    <section data-testid="talos-codice-r4-revisione" class="talos-codice-r4-revisione">
        <div v-if="!file.length" data-testid="talos-codice-r4-revisione-vuoto" class="talos-codice-r4-revisione-vuoto">
            <FileDiff class="size-6 text-[var(--talos-muted)]" aria-hidden="true" />
            <h3 class="text-md font-medium text-[var(--talos-text)]">{{ tr('modello.review.noFileWrittenSo') }}</h3>
            <p class="max-w-[42ch] text-sm leading-5 text-[var(--talos-muted)]">{{ tr('modello.review.whenTalosWritesOr') }}</p>
        </div>
        <template v-else>
            <div class="talos-codice-r4-terminale-testa">
                <h3 data-testid="talos-codice-r4-revisione-sommario" class="talos-codice-r4-revisione-sommario" :title="riassunto">{{ riassunto }}</h3>
                <button
                    type="button"
                    data-azione="copia-tutti"
                    class="talos-codice-r4-terminale-piu"
                    :aria-label="tr('modello.review.copyTheDiffs')"
                    :title="tr('modello.review.copyAllDiffsTo')"
                    @click="copiaTutti"
                >
                    <Copy class="size-[1.125rem]" aria-hidden="true" />
                </button>
                <div ref="linguette" class="talos-codice-r4-terminale-schede" role="tablist" :aria-label="tr('modello.review.changedFiles')">
                    <div
                        v-for="(f, i) in file"
                        :key="f.path"
                        class="talos-codice-r4-terminale-linguetta"
                        :data-attiva="f.path === voce?.path"
                    >
                        <button
                            type="button"
                            role="tab"
                            :data-file="f.path"
                            :aria-selected="f.path === voce?.path"
                            :tabindex="f.path === voce?.path ? 0 : -1"
                            :id="`${idDiff}-file-${i}`"
                            :aria-controls="idDiff"
                            :title="suggerimentoFileR4(f, locale)"
                            class="talos-codice-r4-terminale-scheda talos-codice-r4-revisione-scheda"
                            @click="scegli(f.path)"
                            @keydown="tasto($event, i)"
                        >
                            <span data-parte="nome" class="truncate font-mono">{{ etichettaFileReviewR4(f, file) }}</span>
                            <span class="talos-codice-r4-revisione-contatori">
                                <span class="talos-codice-r4-revisione-piu">+{{ f.aggiunte }}</span>
                                <span v-if="f.rimozioni > 0" class="talos-codice-r4-revisione-meno">−{{ f.rimozioni }}</span>
                            </span>
                        </button>
                    </div>
                </div>
            </div>

            <article
                v-if="voce && testa"
                :id="idDiff"
                :key="voce.path"
                role="tabpanel"
                :aria-labelledby="`${idDiff}-file-${file.indexOf(voce)}`"
                tabindex="0"
                class="talos-codice-r4-revisione-diff"
            >
                <header data-testid="talos-codice-r4-revisione-testa" class="talos-codice-r4-revisione-testa">
                    <div class="min-w-0 flex-1">
                        <span data-parte="percorso" class="font-mono" :title="testa.percorso">{{ testa.percorso }}</span>
                        <div class="talos-codice-r4-revisione-contatori">
                            <span data-parte="piu" class="talos-codice-r4-revisione-piu">{{ testa.piu }}</span>
                            <span v-if="testa.meno" data-parte="meno" class="talos-codice-r4-revisione-meno">{{ testa.meno }}</span>
                            <span v-if="testa.giro" data-parte="giro" class="font-mono text-[var(--talos-muted)]">{{ testa.giro }}</span>
                        </div>
                    </div>
                    <button
                        ref="pulsanteMenu"
                        type="button"
                        data-azione="menu"
                        class="talos-codice-r4-icona-azione"
                        :aria-label="tr('varie.review.menu.label')"
                        aria-haspopup="menu"
                        :aria-expanded="menuAperto"
                        @click="menuAperto ? chiudiMenu() : apriMenu()"
                        @keydown.down.prevent="apriMenu()"
                        @keydown.up.prevent="apriMenu(azioni.length - 1)"
                    >
                        <EllipsisVertical class="size-4" aria-hidden="true" />
                    </button>
                </header>
                <div
                    v-if="menuAperto"
                    ref="menu"
                    role="menu"
                    :aria-label="tr('varie.review.menu.label')"
                    class="talos-codice-r4-processo-azioni"
                    @keydown.esc.stop.prevent="chiudiMenu"
                    @focusout="esciMenu"
                >
                    <button
                        v-for="(a, i) in azioni"
                        :key="a.id"
                        type="button"
                        role="menuitem"
                        tabindex="-1"
                        :data-azione="a.id"
                        :aria-disabled="a.attiva ? undefined : 'true'"
                        class="talos-codice-r4-azione"
                        :class="a.attiva ? '' : 'opacity-50'"
                        @keydown="tastoMenu($event, i)"
                        @click="scegliAzione(a)"
                    >{{ a.testo }}</button>
                </div>
                <div v-if="avviso" data-testid="talos-codice-r4-revisione-avviso" role="note" class="talos-codice-r4-revisione-avviso">
                    <span class="talos-codice-r4-revisione-badge">{{ avviso.badge }}</span>
                    <div class="min-w-0">
                        <p class="font-medium">{{ avviso.titolo }}</p>
                        <p class="break-words font-mono text-[var(--talos-muted)]">{{ avviso.elenco }}</p>
                    </div>
                </div>
                <div data-testid="talos-codice-r4-revisione-righe" class="talos-codice-r4-revisione-righe">
                    <div v-for="(r, i) in righe" :key="i" :data-tipo="r.tipo" class="talos-codice-r4-revisione-riga">
                        <span>{{ r.margine }}</span><code><b v-if="r.parola">{{ r.parola }}</b>{{ r.codice }}</code>
                    </div>
                </div>
            </article>
        </template>
    </section>
</template>

<style scoped>
.talos-codice-r4-revisione {
    --bersaglio: max(48px, var(--talos-touch-target, 3rem));
    --aggiunta: color-mix(in srgb, var(--talos-success) 72%, var(--talos-text));
    --rimozione: color-mix(in srgb, var(--talos-danger) 72%, var(--talos-text));
    min-width: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
}
.talos-codice-r4-revisione button { min-width: var(--bersaglio); min-height: var(--bersaglio); }
.talos-codice-r4-revisione :focus-visible { outline: 2px solid var(--talos-ring); outline-offset: -2px; }
.talos-codice-r4-revisione-vuoto { justify-content: flex-start; overflow-y: auto; text-wrap: pretty; }
.talos-codice-r4-revisione-vuoto > svg { flex: none; margin: auto 0 0.375rem; }
.talos-codice-r4-revisione-vuoto > p { max-width: 34ch; margin-bottom: auto; line-height: 1.5; }
.talos-codice-r4-terminale-testa { flex: none; flex-wrap: wrap; gap: 0; }
.talos-codice-r4-revisione .talos-codice-r4-revisione-sommario {
    flex: 1;
    max-width: none;
    border: 0;
    color: var(--talos-text);
    font-family: inherit;
    font-size: calc(1rem * var(--talos-ui-scale, 1));
    font-weight: 620;
    line-height: 1.35;
    letter-spacing: -0.02em;
    white-space: normal;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
}
.talos-codice-r4-terminale-schede { flex-basis: 100%; gap: 0.25rem; overscroll-behavior-x: contain; }
.talos-codice-r4-terminale-linguetta { flex: 1 0 max-content; min-width: 48px; border-radius: 0.75rem 0.75rem 0 0; }
.talos-codice-r4-terminale-linguetta[data-attiva="true"] { background: var(--talos-accent-soft); }
.talos-codice-r4-revisione-scheda {
    flex: 1;
    flex-direction: column;
    justify-content: center;
    max-width: none;
    padding: 0.5rem 0.375rem;
    gap: 0.25rem;
    line-height: 1.35;
}
.talos-codice-r4-revisione-scheda [data-parte="nome"] { max-width: min(16rem, 55cqi); font: 550 calc(.84rem * var(--talos-ui-scale, 1))/1.35 var(--talos-font-ui); }
.talos-codice-r4-revisione-scheda[aria-selected="true"] [data-parte="nome"] { font-weight: 650; }
.talos-codice-r4-revisione-contatori {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
}
.talos-codice-r4-revisione-piu { color: var(--aggiunta); font-weight: 650; }
.talos-codice-r4-revisione-meno { color: var(--rimozione); font-weight: 650; }
.talos-codice-r4-revisione-diff {
    display: block;
    overflow-y: auto;
    min-height: 6rem;
    overflow-wrap: anywhere;
}
.talos-codice-r4-revisione-testa { padding: 0.5rem 0.375rem 0.5rem 1rem; line-height: 1.5; }
.talos-codice-r4-revisione-testa [data-parte="percorso"] { font-weight: 500; }
.talos-codice-r4-revisione-testa button[aria-expanded="true"] { background: var(--talos-accent-soft); color: var(--talos-text); }
.talos-codice-r4-processo-azioni {
    padding: 0.375rem;
    border-top: 0;
    border-bottom: 1px solid var(--talos-border);
    background: var(--talos-panel, var(--talos-window-bg));
}
.talos-codice-r4-revisione-avviso { flex-wrap: wrap; margin-bottom: 0.5rem; }
.talos-codice-r4-revisione-righe {
    overflow: visible;
    font-size: calc(0.8125rem * var(--talos-ui-scale, 1));
    font-variant-ligatures: none;
    tab-size: 2;
    user-select: text;
}
.talos-codice-r4-revisione-righe .talos-codice-r4-revisione-riga {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    min-height: 1.75em;
    padding: 0.125rem 0.625rem 0.125rem 0.375rem;
    color: var(--talos-text);
    white-space: pre-wrap;
}
.talos-codice-r4-revisione-riga code { font: inherit; overflow-wrap: anywhere; }
.talos-codice-r4-revisione-riga b { color: color-mix(in srgb, var(--talos-accent) 24%, var(--talos-text)); font-weight: 650; }
.talos-codice-r4-revisione-riga > span { white-space: pre; color: var(--talos-muted); font-weight: 600; }
.talos-codice-r4-revisione-riga[data-tipo="add"] { box-shadow: inset 3px 0 var(--aggiunta); }
.talos-codice-r4-revisione-riga[data-tipo="del"] { box-shadow: inset 3px 0 var(--rimozione); }
.talos-codice-r4-revisione-riga[data-tipo="add"] > span { color: var(--aggiunta); }
.talos-codice-r4-revisione-riga[data-tipo="del"] > span { color: var(--rimozione); }
@media (max-height: 450px) {
    .talos-codice-r4-revisione-scheda { flex-direction: row; gap: 0.5rem; }
    .talos-codice-r4-revisione-diff { flex: none; overflow: visible; }
}
@media (prefers-reduced-motion: reduce) {
    .talos-codice-r4-terminale-schede, .talos-codice-r4-revisione-diff { scroll-behavior: auto; }
    .talos-codice-r4-revisione button { transition: none; }
}
</style>
