<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, ChevronRight, TriangleAlert } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosMobileIconaDelPasso from '@/components/chat/TalosMobileIconaDelPasso.vue'
import { talosParolaAttrezzo } from '@/lib/chat/parolaAttrezzo'
import { talosToolActivityLabel } from '@/lib/tools/toolLabels'
import { talosEtichettaUmana, talosFraseDelMotivo } from '@/lib/tools/avvisoDiTool'
import { testoProcessiR4 } from '@/lib/harness/r4/processiR4'
// Static on purpose: both modules already live in the start bundle (the chat list and the chat screen import them), and an
// `import()` of a start-bundle module makes Rollup add a namespace object for it there (08/12/2026: +~300 bytes over 669.000).
import { writeTalosClipboardText } from '@/services/clipboard'
import { shareTalosMessageMarkdown } from '@/lib/chat/messageShare'
import {
    TALOS_RIGHE_ANTEPRIMA_DIFF,
    talosDettaglioDelPasso,
    talosDurataDelPasso,
    talosFiltriDelRiepilogo,
    talosPassoNelFiltro,
    talosPrimeRighe,
    talosTitoloDelPasso,
    talosUltimeRighe,
    type TalosFiltroDelRiepilogo,
    type TalosPassoDelRiepilogo,
    type TalosRigaDiff,
} from '@/lib/chat/riepilogoDeiPassi'

/**
 * ⭐ «Riepilogo dei passi», screens 2-4 of the approved bozzetto (owner 08/12/2026, riga 300).
 *
 * - **The timeline** (2 chat, 3 code): every step in order, the filters at the top (Tutti, then Web, File, Comandi, Non riusciti
 *   when they would show something), a failed step with the warning triangle, the running step in the accent colour with its clock.
 *   A file step says +N in green and −N in red, with the first 5 lines of its diff fading out (Codex `diff_render.rs:305-345` for
 *   the counts, `exec_cell/render.rs:43` for a 5-line preview); a command says its exit status (Codex `exec_cell/render.rs:342`);
 *   an approved plan is a step.
 * - **The detail** (4): a tap on a step shows its Richiesta and its Risposta, with Copia, Condividi and Apri. A command's output
 *   shows its last 40 lines with «Mostra tutto» (decision of 08/12; pi `bash-execution.ts:20,191` keeps the tail the same way).
 *   The corner turns into «←», and Back goes back to the timeline before it closes the sheet.
 *
 * Drag down or Android's Back closes it: both come from the shared sheet (`TalosMobileComposerSheet`).
 */
const props = defineProps<{
    passi: readonly TalosPassoDelRiepilogo[]
    /** When each running step was first seen (ms), kept by the pill: the «in corso · 4 s». */
    inizi?: Readonly<Record<string, number>>
    apriPercorso?: (percorso: string) => string | null
}>()
const emit = defineEmits<{ close: [], apriFile: [percorso: string] }>()

const { t, tTesto, locale } = useTalosI18n()
/** A tool's word, with the same fallbacks as its row had (an unknown tool by its name, never hidden). */
const parola = (nome: string) => (nome ? talosToolActivityLabel({ name: nome, detail: null }, talosParolaAttrezzo(nome, tTesto, locale.value)) : undefined)
// ⛔ Pad 09/12/2026: drawn as text only, so `tTesto` — `t` escaped the command («sleep 20 &amp;&amp; echo done»)
const titolo = (passo: TalosPassoDelRiepilogo) => talosTitoloDelPasso(passo, tTesto, parola(passo.nome), locale.value)

// ---- the filters ----
const filtri = computed(() => talosFiltriDelRiepilogo(props.passi))
const filtro = ref<TalosFiltroDelRiepilogo>('tutti')
// a filter that empties (a failure retried and gone) falls back to all the steps instead of showing nothing
watch(filtri, (voci) => { if (!voci.some((voce) => voce.filtro === filtro.value)) filtro.value = 'tutti' })
const visibili = computed(() => props.passi.filter((passo) => talosPassoNelFiltro(passo, filtro.value)))
const NOMI_DEI_FILTRI: Readonly<Record<TalosFiltroDelRiepilogo, string>> = {
    tutti: 'riepilogo.filtroTutti', web: 'riepilogo.filtroWeb', file: 'riepilogo.filtroFile', comandi: 'riepilogo.filtroComandi', 'non-riusciti': 'riepilogo.filtroNonRiusciti',
}

// ---- the clock of a running step ----
const adesso = ref(Date.now())
let orologio: ReturnType<typeof setInterval> | null = null
watch(() => props.passi.some((passo) => passo.inCorso), (vivo) => {
    if (vivo && orologio === null) orologio = setInterval(() => { adesso.value = Date.now() }, 1000)
    if (!vivo && orologio !== null) { clearInterval(orologio); orologio = null }
}, { immediate: true })
onBeforeUnmount(() => { if (orologio !== null) clearInterval(orologio) })

function inCorsoDa(passo: TalosPassoDelRiepilogo): string {
    const inizio = props.inizi?.[passo.chiave]
    const secondi = inizio === undefined ? 0 : (adesso.value - inizio) / 1000
    return secondi >= 1 ? t('riepilogo.inCorsoDurata', { durata: talosDurataDelPasso(secondi) }) : t('riepilogo.inCorso')
}

/**
 * The muted line. A running step adds its clock: «in corso · 4 s» when its target is already in the title («Leggendo github.com…»,
 * the bozzetto), «NOTA.md · in corso · 4 s» when it is not — a running step must still say what it is working on.
 */
function sotto(passo: TalosPassoDelRiepilogo): string | null {
    // Riga 300 N3 (Pad 08/12, foto 10): a failed step says what it tried (the search it made), not its title again; the reason is
    // in its detail. Only a step with nothing else to say falls back to the reason.
    const dettaglio = talosDettaglioDelPasso(passo) ?? perche(passo)?.split('\n')[0] ?? null
    return passo.inCorso ? [dettaglio, inCorsoDa(passo)].filter(Boolean).join(' · ') : dettaglio
}

/**
 * Riga 300 (Pad 08/12/2026, D1/D3): why a chat tool did not work, in the person's words — the same sentence as its «Did not work»
 * notice (`talosAvvisoDiTool`): the code's reason when it is known, otherwise «Did not work: <tool>.». The error text itself is
 * written for the model and is not kept. Code steps keep the kernel's own text (`risultato`) and commands their exit status.
 */
function perche(passo: TalosPassoDelRiepilogo): string | null {
    if (!passo.nonRiuscito || passo.risultato !== undefined || passo.comando) return null
    // Riga 300 N3 (Pad 08/12, foto 12): «Did not work» AND the real reason when the code has one («… (HTTP 202) …»)
    const generico = t('toolActivity.failedNotice', { tool: talosEtichettaUmana(passo.nome, t) })
    const motivo = talosFraseDelMotivo(passo.codice, t)
    return motivo ? `${generico}\n${motivo}` : generico
}

function uscita(passo: TalosPassoDelRiepilogo): { testo: string; riuscita: boolean } | null {
    const codice = passo.comando?.uscita
    if (codice === undefined || passo.inCorso) return null
    return codice === null ? { testo: t('riepilogo.uscitaNessuna'), riuscita: false } : { testo: t('riepilogo.uscita', { codice }), riuscita: codice === 0 }
}

/** The diff under a file step: its first lines, and whether more follow (then it fades out). */
function anteprima(passo: TalosPassoDelRiepilogo): { righe: TalosRigaDiff[]; altre: boolean } | null {
    const diff = passo.file?.diff ?? []
    if (!diff.length || passo.nonRiuscito) return null
    return { righe: diff.slice(0, TALOS_RIGHE_ANTEPRIMA_DIFF), altre: diff.length > TALOS_RIGHE_ANTEPRIMA_DIFF }
}
const segnoDellaRiga = (riga: TalosRigaDiff) => `${riga.segno === '-' ? '−' : '+'}${riga.numero ?? ''}`

// ---- the detail ----
const chiaveAperta = ref<string | null>(null)
/** The open step follows the live list: a running step keeps updating while its detail is on screen. */
const aperto = computed(() => props.passi.find((passo) => passo.chiave === chiaveAperta.value) ?? null)
const tutto = ref(false)
const esitoCopia = ref('')
watch(chiaveAperta, () => { tutto.value = false; esitoCopia.value = '' })

function apri(passo: TalosPassoDelRiepilogo): void {
    chiaveAperta.value = passo.chiave
}
function tornaAllaLinea(): void {
    chiaveAperta.value = null
}

/** «Richiesta»: the command, the path, the query or the address; for any other tool its (masked) arguments. */
const richiesta = computed(() => {
    const passo = aperto.value
    if (!passo || passo.specie === 'pensiero' || passo.specie === 'piano' && passo.nome === '') return null
    if (passo.comando?.testo) return passo.comando.testo
    if (passo.file?.percorso) return passo.file.percorso
    if (passo.specie === 'web') return passo.query ?? passo.link?.url ?? passo.link?.sito ?? passo.dettaglio
    if (passo.argomenti) {
        const righe = Object.entries(passo.argomenti)
            .filter(([chiave]) => chiave !== 'descrizione')
            .map(([chiave, valore]) => `${chiave}: ${typeof valore === 'string' ? valore : JSON.stringify(valore)}`)
        if (righe.length) return righe.join('\n')
    }
    return passo.dettaglio
})

/** «Risposta» as text (the diff of a file step is drawn as rows instead), cut to 40 lines until «Mostra tutto». */
const risposta = computed(() => {
    const passo = aperto.value
    if (!passo) return null
    if (passo.specie === 'pensiero' || passo.specie === 'piano' && passo.nome === '') return passo.testo ? { testo: passo.testo, nascoste: 0 } : null
    if (passo.file?.diff.length && !passo.nonRiuscito) return null
    const testo = passo.comando ? passo.comando.output : passo.risultato
    if (!testo) {
        // Riga 300 (D3): never an empty detail — the reason of a failure, or an honest «not available» (an older chat, a tool whose
        // answer was only for the model); a running step has no answer yet.
        const motivo = perche(passo)
        if (motivo) return { testo: motivo, nascoste: 0 }
        return passo.inCorso ? null : { testo: t('riepilogo.rispostaNonDisponibile'), nascoste: 0 }
    }
    if (tutto.value) return { testo, nascoste: 0 }
    return passo.comando ? talosUltimeRighe(testo) : talosPrimeRighe(testo)
})
const diffIntero = computed(() => (aperto.value?.file && !aperto.value.nonRiuscito ? aperto.value.file.diff : []))

const stato = computed(() => {
    const passo = aperto.value
    if (!passo || passo.specie === 'pensiero' || passo.specie === 'piano' && passo.nome === '') return null
    if (passo.inCorso) return { testo: inCorsoDa(passo), tono: 'vivo' }
    // Pad 19/12/2026: a step the person denied said «completed». It was not run: the Processes words, a muted badge (not a failure)
    if (passo.negato) return { testo: testoProcessiR4('processi.process.deniedByYou', locale.value), tono: 'negato' }
    // giudice 19/12/2026: the card is still open, nothing ran yet (the Processes' warning tone for «in-consenso»)
    if (passo.inAttesa) return { testo: t('riepilogo.inAttesaDelTuoSi'), tono: 'attesa' }
    if (passo.nonRiuscito) return { testo: t(passo.esito === 'interrotta' ? 'riepilogo.statoInterrotto' : 'riepilogo.statoNonRiuscito'), tono: 'ko' }
    return { testo: t('riepilogo.statoCompletato'), tono: 'ok' }
})

/** «Apri il file» only for a file inside the session's folder; «Apri il link» only for a real address (the chat keeps just the site). */
const daAprire = computed<{ tipo: 'file'; percorso: string } | { tipo: 'link'; url: string } | null>(() => {
    const passo = aperto.value
    if (!passo) return null
    const percorso = passo.file?.percorso
    if (percorso && props.apriPercorso) {
        const relativo = props.apriPercorso(percorso)
        if (relativo) return { tipo: 'file', percorso: relativo }
    }
    return passo.link?.url ? { tipo: 'link', url: passo.link.url } : null
})

function testoDaPortareVia(): string {
    const passo = aperto.value
    if (!passo) return ''
    const risposte = diffIntero.value.length ? diffIntero.value.map((riga) => `${riga.segno === '-' ? '-' : '+'} ${riga.testo}`).join('\n') : (passo.comando?.output ?? passo.risultato ?? passo.testo ?? '')
    return [richiesta.value ? `${t('riepilogo.richiesta')}\n${richiesta.value}` : '', risposte ? `${t('riepilogo.risposta')}\n${risposte}` : '']
        .filter(Boolean).join('\n\n')
}

async function copia(): Promise<void> {
    try {
        await writeTalosClipboardText(testoDaPortareVia())
        esitoCopia.value = t('riepilogo.copiato')
    } catch {
        esitoCopia.value = t('riepilogo.copiaNonRiuscita')
    }
}

async function condividi(): Promise<void> {
    const passo = aperto.value
    if (!passo) return
    const esito = await shareTalosMessageMarkdown(testoDaPortareVia(), titolo(passo)).catch(() => 'cancelled' as const)
    if (esito === 'copied') esitoCopia.value = t('riepilogo.copiato')
}

async function apriLaCosa(): Promise<void> {
    const cosa = daAprire.value
    if (!cosa) return
    if (cosa.tipo === 'file') { emit('apriFile', cosa.percorso); return }
    await apriIndirizzo(cosa.url)
}

async function apriIndirizzo(url: string): Promise<void> {
    const { openTalosLinkOnce } = await import('@/services/inAppBrowserService')
    await openTalosLinkOnce(url, 'system_browser')
}
</script>

<template>
    <TalosMobileComposerSheet
        :title="aperto ? titolo(aperto) : t('riepilogo.titolo')"
        testid="talos-riepilogo-passi"
        alto
        :indietro="aperto ? tornaAllaLinea : undefined"
        @close="emit('close')"
    >
        <template #indietro><ArrowLeft class="size-5" aria-hidden="true" /></template>
        <template v-if="!aperto">
            <div class="talos-riepilogo-filtri" role="tablist" :aria-label="t('riepilogo.titolo')" data-testid="talos-riepilogo-filtri">
                <button
                    v-for="voce in filtri"
                    :key="voce.filtro"
                    type="button"
                    role="tab"
                    class="talos-riepilogo-filtro talos-pressable"
                    :aria-selected="filtro === voce.filtro ? 'true' : 'false'"
                    :data-filtro="voce.filtro"
                    @click="filtro = voce.filtro"
                >{{ t(NOMI_DEI_FILTRI[voce.filtro]) }} {{ voce.quanti }}</button>
            </div>
            <ol class="talos-riepilogo-linea" data-testid="talos-riepilogo-linea">
                <li
                    v-for="passo in visibili"
                    :key="passo.chiave"
                    class="talos-riepilogo-passo"
                    :data-specie="passo.specie"
                    :data-vivo="passo.inCorso ? 'true' : undefined"
                    :data-non-riuscito="passo.nonRiuscito ? 'true' : undefined"
                    data-testid="talos-riepilogo-passo"
                >
                    <button type="button" class="talos-riepilogo-passo__tocco talos-pressable" @click="apri(passo)">
                        <span v-if="passo.specie === 'pensiero'" class="talos-riepilogo-passo__k talos-riepilogo-passo__k--puntino" aria-hidden="true"><i /></span>
                        <span v-else class="talos-riepilogo-passo__k" aria-hidden="true"><TalosMobileIconaDelPasso :passo="passo" /></span>
                        <span class="talos-riepilogo-passo__b">
                            <span class="talos-riepilogo-passo__h" :class="passo.specie === 'pensiero' ? 'talos-riepilogo-passo__h--pensiero' : ''">
                                <span class="talos-riepilogo-passo__titolo">{{ titolo(passo) }}</span>
                                <template v-if="passo.file && !passo.inCorso && !passo.nonRiuscito">
                                    <span v-if="passo.file.aggiunte > 0 || passo.file.creato" class="talos-riepilogo-aggiunte" data-testid="talos-riepilogo-aggiunte">+{{ passo.file.aggiunte }}</span>
                                    <span v-if="(passo.file.tolte ?? 0) > 0" class="talos-riepilogo-tolte" data-testid="talos-riepilogo-tolte">−{{ passo.file.tolte }}</span>
                                </template>
                                <span
                                    v-if="uscita(passo)"
                                    class="talos-riepilogo-uscita"
                                    :data-riuscita="uscita(passo)!.riuscita ? 'true' : 'false'"
                                    data-testid="talos-riepilogo-uscita"
                                >{{ uscita(passo)!.testo }}</span>
                                <TriangleAlert v-if="passo.nonRiuscito" class="talos-riepilogo-avviso" data-testid="talos-riepilogo-avviso" :aria-label="t('riepilogo.statoNonRiuscito')" />
                                <ChevronRight class="talos-riepilogo-passo__ch" aria-hidden="true" />
                            </span>
                            <span v-if="sotto(passo)" class="talos-riepilogo-passo__d">{{ sotto(passo) }}</span>
                            <span
                                v-if="anteprima(passo)"
                                class="talos-riepilogo-diff"
                                :class="anteprima(passo)!.altre ? 'talos-riepilogo-diff--sfuma' : ''"
                                data-testid="talos-riepilogo-anteprima"
                            >
                                <span
                                    v-for="(riga, posizione) in anteprima(passo)!.righe"
                                    :key="posizione"
                                    class="talos-riepilogo-diff__riga"
                                    :data-segno="riga.segno"
                                ><span class="talos-riepilogo-diff__n">{{ segnoDellaRiga(riga) }}</span>{{ riga.testo }}</span>
                            </span>
                        </span>
                    </button>
                </li>
            </ol>
        </template>
        <div v-else class="talos-riepilogo-dettaglio" data-testid="talos-riepilogo-dettaglio" :data-specie="aperto.specie">
            <span v-if="stato" class="talos-riepilogo-stato" :data-tono="stato.tono" data-testid="talos-riepilogo-stato">{{ stato.testo }}</span>
            <template v-if="richiesta">
                <div class="talos-riepilogo-lab">{{ t('riepilogo.richiesta') }}</div>
                <pre class="talos-riepilogo-box" data-testid="talos-riepilogo-richiesta">{{ richiesta }}</pre>
            </template>
            <template v-if="diffIntero.length">
                <div class="talos-riepilogo-lab">{{ t('riepilogo.risposta') }}</div>
                <div class="talos-riepilogo-diff talos-riepilogo-diff--intero" data-testid="talos-riepilogo-risposta">
                    <span v-for="(riga, posizione) in diffIntero" :key="posizione" class="talos-riepilogo-diff__riga" :data-segno="riga.segno"><span class="talos-riepilogo-diff__n">{{ segnoDellaRiga(riga) }}</span>{{ riga.testo }}</span>
                </div>
            </template>
            <template v-else-if="risposta">
                <div class="talos-riepilogo-lab">{{ t('riepilogo.risposta') }}</div>
                <pre class="talos-riepilogo-box" data-testid="talos-riepilogo-risposta">{{ risposta.testo }}</pre>
                <button
                    v-if="risposta.nascoste > 0"
                    type="button"
                    class="talos-riepilogo-btn talos-pressable"
                    data-testid="talos-riepilogo-mostra-tutto"
                    @click="tutto = true"
                >{{ t('riepilogo.mostraTutto') }}</button>
            </template>
            <!-- Riga 300 (D3): a search's results, each one opens its page. N3 (Pad 08/12, foto 17): no label over them — «Per una
                 ricerca o una pagina» was the bozzetto's note about the section, not a label of it. -->
            <template v-if="aperto.risultati?.length">
                <button
                    v-for="(voce, posizione) in aperto.risultati"
                    :key="posizione"
                    type="button"
                    class="talos-riepilogo-res talos-riepilogo-res--apri talos-pressable"
                    data-testid="talos-riepilogo-risultato"
                    @click="apriIndirizzo(voce.url)"
                >
                    <span class="talos-riepilogo-res__fav" aria-hidden="true" />
                    <span class="talos-riepilogo-res__testo">{{ voce.titolo }}<small>{{ voce.sito }}</small></span>
                </button>
            </template>
            <template v-else-if="aperto.link">
                <div class="talos-riepilogo-res" data-testid="talos-riepilogo-pagina">
                    <span class="talos-riepilogo-res__fav" aria-hidden="true" />
                    <span class="talos-riepilogo-res__testo">{{ aperto.link.resto ?? aperto.link.sito }}<small>{{ aperto.link.sito }}</small></span>
                </div>
            </template>
            <button type="button" class="talos-riepilogo-btn talos-pressable" data-testid="talos-riepilogo-copia" @click="copia">{{ t('riepilogo.copia') }}</button>
            <button type="button" class="talos-riepilogo-btn talos-pressable" data-testid="talos-riepilogo-condividi" @click="condividi">{{ t('riepilogo.condividi') }}</button>
            <button
                v-if="daAprire"
                type="button"
                class="talos-riepilogo-btn talos-riepilogo-btn--pri talos-pressable"
                data-testid="talos-riepilogo-apri"
                @click="apriLaCosa"
            >{{ t(daAprire.tipo === 'file' ? 'riepilogo.apriFile' : 'riepilogo.apriLink') }}</button>
            <p class="sr-only" role="status" aria-live="polite">{{ esitoCopia }}</p>
        </div>
    </TalosMobileComposerSheet>
</template>

<style scoped>
/* The bozzetto's sheet (`.tabs`, `.tl`, `.st`, `.diff`, `.det`, `.box`, `.res`, `.btn`, `.stato`), in the theme's tokens: fourteen
   themes, so no colour is written by hand except the diff's two tints, mixed from the theme's success and danger. Scoped here and
   loaded with the sheet: nothing in the start CSS. */
.talos-riepilogo-filtri {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    padding-bottom: 0.25rem;
}
.talos-riepilogo-filtro {
    min-height: 2rem;
    border: 1px solid var(--talos-border);
    border-radius: 999px;
    background: none;
    padding: 0 0.625rem;
    color: var(--talos-muted);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
}
.talos-riepilogo-filtro[aria-selected='true'] {
    border-color: var(--talos-accent);
    color: var(--talos-text);
}
.talos-riepilogo-linea {
    margin: 0;
    padding: 0;
    list-style: none;
}
.talos-riepilogo-passo {
    position: relative;
}
/* the thread between two steps */
.talos-riepilogo-passo::before {
    content: "";
    position: absolute;
    left: 0.875rem;
    top: 2.375rem;
    bottom: 0;
    width: 1px;
    background: var(--talos-border);
}
.talos-riepilogo-passo:last-child::before {
    display: none;
}
.talos-riepilogo-passo__tocco {
    display: flex;
    width: 100%;
    gap: 0.625rem;
    border: 0;
    background: none;
    padding: 0.25rem 0 0.875rem;
    color: inherit;
    text-align: left;
}
.talos-riepilogo-passo__k {
    display: grid;
    width: 1.8125rem;
    height: 1.8125rem;
    flex: none;
    place-items: center;
    border: 1px solid var(--talos-border);
    border-radius: 0.5625rem;
    background: var(--talos-card, var(--talos-panel));
    color: var(--talos-muted);
}
.talos-riepilogo-passo__k--puntino {
    border: 0;
    background: none;
}
.talos-riepilogo-passo__k--puntino i {
    display: block;
    width: 0.4375rem;
    height: 0.4375rem;
    border-radius: 50%;
    background: var(--talos-border-strong, var(--talos-muted));
}
.talos-riepilogo-passo[data-vivo='true'] .talos-riepilogo-passo__k {
    border-color: var(--talos-accent);
    color: var(--talos-accent);
}
.talos-riepilogo-passo__b {
    display: block;
    min-width: 0;
    flex: 1;
}
.talos-riepilogo-passo__h {
    display: flex;
    min-height: 1.8125rem;
    align-items: center;
    gap: 0.375rem;
    font-size: var(--text-sm);
    font-weight: 550;
}
.talos-riepilogo-passo__h--pensiero {
    font-weight: 400;
}
.talos-riepilogo-passo__titolo {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.talos-riepilogo-passo__ch {
    width: 0.875rem;
    height: 0.875rem;
    flex: none;
    margin-left: auto;
    color: var(--talos-muted);
}
.talos-riepilogo-passo__d {
    display: block;
    overflow: hidden;
    color: var(--talos-muted);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
}
.talos-riepilogo-aggiunte,
.talos-riepilogo-uscita[data-riuscita='true'] {
    flex: none;
    color: var(--talos-success);
    font-size: var(--text-xsm);
    font-weight: 600;
}
.talos-riepilogo-tolte,
.talos-riepilogo-uscita[data-riuscita='false'] {
    flex: none;
    color: var(--talos-danger);
    font-size: var(--text-xsm);
    font-weight: 600;
}
.talos-riepilogo-uscita {
    font-weight: 500 !important;
}
.talos-riepilogo-avviso {
    width: 0.875rem;
    height: 0.875rem;
    flex: none;
    color: var(--talos-warning);
}
.talos-riepilogo-diff {
    position: relative;
    display: block;
    margin-top: 0.375rem;
    overflow: hidden;
    border: 1px solid var(--talos-border);
    border-radius: 0.625rem;
    background: color-mix(in srgb, var(--talos-success) 7%, var(--talos-card, var(--talos-panel)));
    font: 0.71875rem/1.55 var(--talos-font-mono, ui-monospace, monospace);
}
.talos-riepilogo-diff__riga {
    display: block;
    overflow: hidden;
    padding-right: 0.375rem;
    white-space: pre;
    text-overflow: ellipsis;
}
.talos-riepilogo-diff__riga[data-segno='-'] {
    background: color-mix(in srgb, var(--talos-danger) 14%, transparent);
}
.talos-riepilogo-diff__n {
    display: inline-block;
    width: 1.875rem;
    margin-right: 0.5rem;
    color: color-mix(in srgb, var(--talos-success) 60%, var(--talos-muted));
    text-align: right;
}
.talos-riepilogo-diff__riga[data-segno='-'] .talos-riepilogo-diff__n {
    color: color-mix(in srgb, var(--talos-danger) 60%, var(--talos-muted));
}
.talos-riepilogo-diff--sfuma::after {
    content: "";
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 2.125rem;
    background: linear-gradient(transparent, color-mix(in srgb, var(--talos-success) 7%, var(--talos-card, var(--talos-panel))));
}
.talos-riepilogo-diff--intero {
    overflow-x: auto;
}
.talos-riepilogo-diff--intero .talos-riepilogo-diff__riga {
    overflow: visible;
}
.talos-riepilogo-dettaglio {
    display: flex;
    flex-direction: column;
}
.talos-riepilogo-stato {
    align-self: flex-end;
    border: 1px solid color-mix(in srgb, var(--talos-success) 45%, transparent);
    border-radius: 999px;
    padding: 0.0625rem 0.5rem;
    color: var(--talos-success);
    font-size: var(--text-2xs);
}
.talos-riepilogo-stato[data-tono='ko'] {
    border-color: color-mix(in srgb, var(--talos-danger) 45%, transparent);
    color: var(--talos-danger);
}
.talos-riepilogo-stato[data-tono='negato'] {
    border-color: color-mix(in srgb, var(--talos-muted) 45%, transparent);
    color: var(--talos-muted);
}
.talos-riepilogo-stato[data-tono='attesa'] {
    border-color: color-mix(in srgb, var(--talos-warning) 45%, transparent);
    color: var(--talos-warning);
}
.talos-riepilogo-stato[data-tono='vivo'] {
    border-color: color-mix(in srgb, var(--talos-accent) 45%, transparent);
    color: var(--talos-accent);
}
.talos-riepilogo-lab {
    margin: 0.875rem 0 0.375rem;
    color: var(--talos-muted);
    font-size: var(--text-xsm);
}
.talos-riepilogo-box {
    margin: 0;
    max-height: 22rem;
    overflow: auto;
    border: 1px solid var(--talos-border);
    border-radius: 0.75rem;
    background: var(--talos-card, var(--talos-panel));
    padding: 0.625rem 0.75rem;
    color: var(--talos-text);
    font: 0.71875rem/1.5 var(--talos-font-mono, ui-monospace, monospace);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
.talos-riepilogo-res {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    border-bottom: 1px solid var(--talos-border);
    padding: 0.5rem 0;
    font-size: var(--text-xsm);
}
.talos-riepilogo-res--apri {
    width: 100%;
    min-height: var(--talos-touch-target, 2.75rem);
    border-width: 0 0 1px;
    background: none;
    color: inherit;
    text-align: left;
}
.talos-riepilogo-res__fav {
    width: 1.125rem;
    height: 1.125rem;
    flex: none;
    border-radius: 50%;
    background: var(--talos-border-strong, var(--talos-border));
}
.talos-riepilogo-res__testo {
    min-width: 0;
    overflow-wrap: anywhere;
}
.talos-riepilogo-res__testo small {
    display: block;
    color: var(--talos-muted);
}
.talos-riepilogo-btn {
    display: block;
    width: 100%;
    min-height: var(--talos-touch-target, 2.75rem);
    margin: 0.5rem 0 0;
    border: 1px solid var(--talos-border);
    border-radius: 999px;
    background: none;
    color: var(--talos-text);
    font-size: var(--text-sm);
    text-align: center;
}
.talos-riepilogo-btn--pri {
    border-color: var(--talos-text);
    background: var(--talos-text);
    color: var(--talos-window-bg, var(--talos-background));
    font-weight: 600;
}
</style>
