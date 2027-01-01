<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import {
    ArrowLeft, ArrowUpRight, Check, ChevronDown, ChevronRight, CircleCheck, CircleMinus,
    CirclePause, CircleX, Copy, Globe, Share2, Timer, TriangleAlert,
} from '@lucide/vue'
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
    TALOS_RIGHE_USCITA_COMANDO,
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
const visibili = computed(() => props.passi.filter((passo) => talosPassoNelFiltro(passo, filtro.value)))
const NOMI_DEI_FILTRI: Readonly<Record<TalosFiltroDelRiepilogo, string>> = {
    tutti: 'riepilogo.filtroTutti', web: 'riepilogo.filtroWeb', file: 'riepilogo.filtroFile', comandi: 'riepilogo.filtroComandi', 'non-riusciti': 'riepilogo.filtroNonRiusciti',
}

const idLinea = useId()
const schede = ref<HTMLElement | null>(null)
const linea = ref<HTMLElement | null>(null)
const dettaglio = ref<HTMLElement | null>(null)
const testoRisposta = ref<HTMLElement | null>(null)

// A retry can remove the active filter. Keep keyboard focus in the tabs only if it was there.
watch(filtri, (voci) => {
    if (voci.some((voce) => voce.filtro === filtro.value)) return
    const avevaFocus = schede.value?.contains(document.activeElement)
    seleziona('tutti')
    if (avevaFocus) void nextTick(() => schede.value?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus())
})

function seleziona(chiave: TalosFiltroDelRiepilogo): void {
    if (filtro.value === chiave) return
    filtro.value = chiave
    if (linea.value) linea.value.scrollTop = 0
}

function spostaFiltro(evento: KeyboardEvent): void {
    const voci = filtri.value
    const i = voci.findIndex((voce) => voce.filtro === filtro.value)
    const n = voci.length
    let indice: number
    switch (evento.key) {
        case 'ArrowRight': indice = (i + 1) % n; break
        case 'ArrowLeft': indice = (i + n - 1) % n; break
        case 'Home': indice = 0; break
        case 'End': indice = n - 1; break
        default: return
    }
    evento.preventDefault()
    seleziona(voci[indice]!.filtro)
    schede.value?.querySelectorAll('button')[indice]?.focus()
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
const titoloEsteso = computed(() => aperto.value && titolo(aperto.value).length > 24)
const iconeStato = { ok: CircleCheck, vivo: Timer, ko: CircleX, negato: CircleMinus, attesa: CirclePause }
let posizione = 0
let scorrimentoFiltri = 0
let durataCopia: ReturnType<typeof setTimeout> | undefined
function azzeraCopia(): void {
    clearTimeout(durataCopia)
    esitoCopia.value = ''
}
onBeforeUnmount(azzeraCopia)
watch(chiaveAperta, () => { tutto.value = false; azzeraCopia() })

function apri(passo: TalosPassoDelRiepilogo): void {
    posizione = linea.value?.scrollTop ?? 0
    scorrimentoFiltri = schede.value?.scrollLeft ?? 0
    chiaveAperta.value = passo.chiave
    void nextTick(() => dettaglio.value?.focus({ preventScroll: true }))
}

// The list can change while a detail is open. Return to the same step, never to its old index.
function tornaAllaLinea(): void {
    const chiave = chiaveAperta.value
    chiaveAperta.value = null
    void nextTick(() => {
        if (!linea.value || !schede.value) return
        linea.value.scrollTop = posizione
        schede.value.scrollLeft = scorrimentoFiltri
        const indice = visibili.value.findIndex((passo) => passo.chiave === chiave)
        const riga = linea.value.querySelectorAll('button')[indice]
        const destinazione = riga ?? schede.value.querySelector<HTMLButtonElement>('[aria-selected="true"]')
        destinazione?.focus({ preventScroll: true })
        destinazione?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    })
}
watch(aperto, (passo) => {
    if (!passo && chiaveAperta.value !== null) tornaAllaLinea()
})

function mostraTutto(): void {
    tutto.value = true
    void nextTick(() => testoRisposta.value?.focus({ preventScroll: true }))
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

const stato = computed<{ testo: string; tono: keyof typeof iconeStato } | null>(() => {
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

function mostraEsito(chiave: string, copiato: boolean): void {
    if (!dettaglio.value || chiave !== chiaveAperta.value) return
    azzeraCopia()
    esitoCopia.value = t(copiato ? 'riepilogo.copiato' : 'riepilogo.copiaNonRiuscita')
    durataCopia = setTimeout(azzeraCopia, 2000)
}

async function copia(): Promise<void> {
    const passo = aperto.value
    if (!passo) return
    try {
        await writeTalosClipboardText(testoDaPortareVia())
        mostraEsito(passo.chiave, true)
    } catch {
        mostraEsito(passo.chiave, false)
    }
}

async function condividi(): Promise<void> {
    const passo = aperto.value
    if (!passo) return
    const esito = await shareTalosMessageMarkdown(testoDaPortareVia(), titolo(passo)).catch(() => 'cancelled' as const)
    if (esito === 'copied') mostraEsito(passo.chiave, true)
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
        :title="aperto && !titoloEsteso ? titolo(aperto) : t('riepilogo.titolo')"
        testid="talos-riepilogo-passi"
        alto
        :indietro="aperto ? tornaAllaLinea : undefined"
        @close="emit('close')"
    >
        <template #indietro><ArrowLeft class="size-5" aria-hidden="true" /></template>
        <template v-if="!aperto">
            <div ref="schede" class="talos-riepilogo-filtri" role="tablist" @keydown="spostaFiltro" :aria-label="t('riepilogo.titolo')" data-testid="talos-riepilogo-filtri">
                <button
                    v-for="voce in filtri"
                    :key="voce.filtro"
                    type="button"
                    role="tab"
                    :id="`${idLinea}-${voce.filtro}`"
                    :aria-controls="idLinea"
                    :tabindex="filtro === voce.filtro ? 0 : -1"
                    class="talos-riepilogo-filtro talos-pressable"
                    :aria-selected="filtro === voce.filtro ? 'true' : 'false'"
                    :data-filtro="voce.filtro"
                    @click="seleziona(voce.filtro)"
                >{{ t(NOMI_DEI_FILTRI[voce.filtro]) }} <span>{{ voce.quanti }}</span></button>
            </div>
            <div :id="idLinea" ref="linea" role="tabpanel" :aria-labelledby="`${idLinea}-${filtro}`" class="talos-riepilogo-scroll">
                <ol class="talos-riepilogo-linea" data-testid="talos-riepilogo-linea">
                    <li
                        v-for="passo in visibili"
                        :key="passo.chiave"
                        class="talos-riepilogo-passo"
                        :data-specie="passo.specie"
                        :data-vivo="passo.inCorso ? 'true' : undefined"
                        :data-attesa="passo.inAttesa || undefined"
                        :data-non-riuscito="passo.nonRiuscito ? 'true' : undefined"
                        data-testid="talos-riepilogo-passo"
                    >
                        <button type="button" class="talos-riepilogo-passo__tocco talos-pressable" @click="apri(passo)">
                            <span v-if="passo.specie === 'pensiero'" class="talos-riepilogo-passo__k talos-riepilogo-passo__k--puntino" aria-hidden="true"><i /></span>
                            <span v-else class="talos-riepilogo-passo__k" aria-hidden="true"><TalosMobileIconaDelPasso :passo="passo" /></span>
                            <span class="talos-riepilogo-passo__b">
                                <span class="talos-riepilogo-passo__h" :class="passo.specie === 'pensiero' ? 'talos-riepilogo-passo__h--pensiero' : ''">
                                    <span class="talos-riepilogo-passo__titolo">{{ titolo(passo) }}</span>
                                    <span v-if="passo.file && !passo.inCorso && !passo.nonRiuscito" class="talos-riepilogo-conti">
                                        <span v-if="passo.file.aggiunte > 0 || passo.file.creato" class="talos-riepilogo-aggiunte" data-testid="talos-riepilogo-aggiunte">+{{ passo.file.aggiunte }}</span>
                                        <span v-if="(passo.file.tolte ?? 0) > 0" class="talos-riepilogo-tolte" data-testid="talos-riepilogo-tolte">−{{ passo.file.tolte }}</span>
                                    </span>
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
            </div>
        </template>
        <div v-else class="talos-riepilogo-dettaglio" data-testid="talos-riepilogo-dettaglio" :data-specie="aperto.specie">
            <!-- The sheet header owns the drag. Selecting or scrolling a log must never dismiss it. -->
            <div ref="dettaglio" class="talos-riepilogo-scroll" tabindex="-1" role="region" :aria-label="titolo(aperto)" @pointerdown.stop>
                <h3 v-if="titoloEsteso">{{ titolo(aperto) }}</h3>
                <!-- Only the separate live region speaks, without announcing the timer every second. -->
                <span v-if="stato" class="talos-riepilogo-stato" :data-tono="stato.tono" data-testid="talos-riepilogo-stato" aria-hidden="true">
                    <component :is="iconeStato[stato.tono]" :size="16" aria-hidden="true" />{{ stato.testo }}
                </span>
                <span v-if="stato" class="sr-only" role="status">{{ aperto.inCorso ? t('riepilogo.inCorso') : stato.testo }}</span>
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
                    <div class="talos-riepilogo-intestazione">
                        <div>
                            <div class="talos-riepilogo-lab">{{ t('riepilogo.risposta') }}</div>
                            <small v-if="risposta.nascoste">{{ t(aperto.comando ? 'riepilogo.ultimeRighe' : 'riepilogo.primeRighe', { n: TALOS_RIGHE_USCITA_COMANDO }) }}</small>
                        </div>
                        <button
                            v-if="risposta.nascoste > 0"
                            type="button"
                            class="talos-riepilogo-btn talos-pressable"
                            data-testid="talos-riepilogo-mostra-tutto"
                            @click="mostraTutto"
                        ><ChevronDown :size="16" aria-hidden="true" />{{ t('riepilogo.mostraTutto') }}</button>
                    </div>
                    <pre ref="testoRisposta" tabindex="-1" class="talos-riepilogo-box" data-testid="talos-riepilogo-risposta">{{ risposta.testo }}</pre>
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
                        <Globe :size="16" aria-hidden="true" />
                        <span class="talos-riepilogo-res__testo">{{ voce.titolo }}<small>{{ voce.sito }}</small></span>
                        <ArrowUpRight :size="16" aria-hidden="true" />
                    </button>
                </template>
                <template v-else-if="aperto.link">
                    <div class="talos-riepilogo-res" data-testid="talos-riepilogo-pagina">
                        <span class="talos-riepilogo-res__fav" aria-hidden="true" />
                        <span class="talos-riepilogo-res__testo">{{ aperto.link.resto ?? aperto.link.sito }}<small>{{ aperto.link.sito }}</small></span>
                    </div>
                </template>
            </div>
            <div class="talos-riepilogo-azioni">
                <button type="button" class="talos-riepilogo-btn talos-pressable" data-testid="talos-riepilogo-copia" @click="copia">
                    <Check v-if="esitoCopia === t('riepilogo.copiato')" :size="17" aria-hidden="true" />
                    <Copy v-else :size="17" aria-hidden="true" />{{ esitoCopia || t('riepilogo.copia') }}
                </button>
                <button type="button" class="talos-riepilogo-btn talos-pressable" data-testid="talos-riepilogo-condividi" @click="condividi">
                    <Share2 :size="17" aria-hidden="true" />{{ t('riepilogo.condividi') }}
                </button>
                <button
                    v-if="daAprire"
                    type="button"
                    class="talos-riepilogo-btn talos-riepilogo-btn--pri talos-pressable"
                    data-testid="talos-riepilogo-apri"
                    @click="apriLaCosa"
                ><ArrowUpRight :size="18" aria-hidden="true" />{{ t(daAprire.tipo === 'file' ? 'riepilogo.apriFile' : 'riepilogo.apriLink') }}</button>
                <span class="sr-only" role="status">{{ esitoCopia }}</span>
            </div>
        </div>
    </TalosMobileComposerSheet>
</template>

<style scoped>
/* This sheet is teleported. Keep the shared chrome overrides local to its existing root. */
:global([data-testid="talos-riepilogo-passi"]) {
    --passi-regola: color-mix(in srgb, var(--talos-text) 13%, transparent);
    --passi-fondo: color-mix(in srgb, var(--talos-text) 5%, transparent);
    --passi-secondario: color-mix(in srgb, var(--talos-text) 45%, var(--talos-muted));
    --passi-accento: color-mix(in srgb, var(--talos-accent) 36%, var(--talos-text));
    --passi-errore: color-mix(in srgb, var(--talos-danger) 62%, var(--talos-text));
    --passi-ok: color-mix(in srgb, var(--talos-success-bar) 56%, var(--talos-text));
    --passi-attesa: color-mix(in srgb, var(--talos-warning-bar) 55%, var(--talos-text));
    --passi-tocco: max(48px, var(--talos-touch-target, 44px));
    padding-bottom: max(0.5rem, env(safe-area-inset-bottom));
    border-top: 1px solid var(--passi-regola);
    border-radius: 1.5rem 1.5rem 0 0;
    touch-action: auto;
}
:global([data-testid="talos-riepilogo-passi"] [data-testid="talos-sheet-grab"]) {
    padding: 6px 12px 2px;
    touch-action: none;
}
:global([data-testid="talos-riepilogo-passi"] [data-testid="talos-sheet-grab"] h2) {
    display: block;
    overflow: visible;
    overflow-wrap: anywhere;
    font-size: calc(1.07rem * var(--talos-ui-scale, 1));
    font-weight: 600;
    line-height: 1.45;
}
:global([data-testid="talos-riepilogo-passi"] [data-testid="talos-sheet-grab"] button) {
    min-height: var(--passi-tocco);
    min-width: var(--passi-tocco);
    color: var(--talos-text);
    background: radial-gradient(circle closest-side, var(--passi-fondo) 69%, transparent 72%);
}
:global([data-testid="talos-riepilogo-passi"] [data-talos-sheet-body]) {
    padding: 0;
    overflow: hidden;
    touch-action: auto;
}
button:focus-visible, pre:focus-visible {
    outline: 2px solid var(--talos-text);
    outline-offset: -3px;
}
.talos-riepilogo-filtri {
    display: flex;
    flex-wrap: wrap;
    flex: none;
    gap: 0 0.2rem;
    max-height: 30dvh;
    overflow-y: auto;
    margin: 0;
    padding: 0 0.83rem;
    border-bottom: 1px solid var(--passi-regola);
}
.talos-riepilogo-filtro {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.32rem;
    min-width: var(--passi-tocco);
    min-height: var(--passi-tocco);
    padding: 0 0.42rem;
    color: var(--passi-secondario);
    font-size: var(--text-xsm);
    font-weight: 500;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}
.talos-riepilogo-filtro span { font-size: var(--text-xs); }
.talos-riepilogo-filtro[aria-selected="true"] { font-weight: 600; color: var(--talos-text); }
.talos-riepilogo-filtro[aria-selected="true"] span { color: var(--passi-accento); }
.talos-riepilogo-filtro[data-filtro="non-riusciti"] span { color: var(--passi-errore); }
.talos-riepilogo-filtro::after {
    content: "";
    position: absolute;
    inset: auto 0.42rem 0;
    height: 2.5px;
    border-radius: 3px;
    background: var(--talos-accent);
    transform: scaleX(0);
}
.talos-riepilogo-filtro[aria-selected="true"]::after { transform: scaleX(1); }

/* Scroll only the chronology or the detail. Filters and actions never cover a row. */
.talos-riepilogo-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    scroll-padding-block: 0.5rem;
    scrollbar-width: thin;
    scrollbar-color: var(--passi-regola) transparent;
    outline: none;
}
.talos-riepilogo-linea {
    margin: 0;
    padding: 0.58rem 0 1rem;
    list-style: none;
}
.talos-riepilogo-passo {
    position: relative;
    --tono: var(--passi-secondario);
}
.talos-riepilogo-passo[data-vivo] { --tono: var(--passi-accento); }
.talos-riepilogo-passo[data-non-riuscito] { --tono: var(--passi-errore); }
.talos-riepilogo-passo[data-attesa] { --tono: var(--passi-attesa); }
.talos-riepilogo-passo:not(:last-child)::before {
    content: "";
    position: absolute;
    left: 2rem;
    top: 2.8rem;
    bottom: -0.8rem;
    width: 1px;
    background: var(--passi-regola);
    pointer-events: none;
}
.talos-riepilogo-passo__tocco {
    display: flex;
    gap: 0.78rem;
    align-items: flex-start;
    width: 100%;
    min-height: var(--passi-tocco);
    padding: 0.8rem 1rem 0.85rem;
    text-align: left;
    line-height: 1.38;
    overflow-wrap: anywhere;
}
.talos-riepilogo-passo__k {
    display: grid;
    place-items: center;
    position: relative;
    width: 2rem;
    height: 2rem;
    flex: none;
    border-radius: 50%;
    background: var(--passi-fondo);
    color: var(--tono);
}
.talos-riepilogo-passo__k :deep(svg) {
    width: 1.02rem;
    height: 1.02rem;
    stroke-width: 1.85;
}
.talos-riepilogo-passo__k--puntino { background: none; }
.talos-riepilogo-passo__k--puntino i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--tono);
}
:is([data-non-riuscito], [data-vivo]) .talos-riepilogo-passo__k {
    background: color-mix(in srgb, var(--tono) 10%, transparent);
}
[data-vivo] .talos-riepilogo-passo__k::after {
    content: "";
    position: absolute;
    inset: 0;
    border: 1.5px solid transparent;
    border-top-color: var(--talos-accent);
    border-right-color: var(--talos-accent);
    border-radius: 50%;
}
.talos-riepilogo-passo__b {
    min-width: 0;
    flex: 1;
}
.talos-riepilogo-passo__h {
    position: relative;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    padding-right: 1.3rem;
    gap: 0.15rem 0.4rem;
    font-size: var(--text-md);
    line-height: 1.31;
    font-weight: 600;
    letter-spacing: -0.019em;
}
.talos-riepilogo-passo__h--pensiero {
    margin-top: 0.27rem;
    font-weight: 400;
    font-size: var(--text-sm);
    letter-spacing: normal;
    color: var(--tono);
}
:is([data-vivo], [data-attesa]) .talos-riepilogo-passo__titolo { color: var(--tono); }
.talos-riepilogo-passo__ch {
    width: 1rem;
    height: 1rem;
    position: absolute;
    right: 0;
    top: 0.18rem;
    color: var(--passi-secondario);
}
.talos-riepilogo-passo__d {
    display: block;
    padding-right: 1rem;
    margin-top: 0.17rem;
    color: var(--passi-secondario);
    font-size: var(--text-xsm);
    line-height: 1.4;
}
.talos-riepilogo-conti { display: inline-flex; gap: 0.45rem; }
.talos-riepilogo-conti, .talos-riepilogo-uscita {
    font: 500 var(--text-xsm)/1.35 var(--talos-font-mono, monospace);
    color: var(--passi-ok);
    letter-spacing: normal;
}
.talos-riepilogo-tolte, .talos-riepilogo-uscita[data-riuscita="false"], .talos-riepilogo-avviso {
    color: var(--passi-errore);
}
.talos-riepilogo-avviso {
    width: 1rem;
    height: 1rem;
    flex: none;
}
.talos-riepilogo-diff {
    display: block;
    position: relative;
    margin-top: 0.52rem;
    padding: 0.23rem 0;
    border: 1px solid var(--passi-regola);
    border-radius: 0.7rem;
    overflow: hidden;
    background: var(--passi-fondo);
    font: var(--text-xs)/1.6 var(--talos-font-mono, monospace);
}
.talos-riepilogo-diff__riga {
    display: flex;
    padding: 0.06rem 0.42rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: color-mix(in srgb, var(--talos-success-bar) 9%, transparent);
}
.talos-riepilogo-diff__riga[data-segno="-"] {
    background: color-mix(in srgb, var(--talos-danger) 12%, transparent);
}
.talos-riepilogo-diff__n {
    flex: none;
    min-width: calc(1.1rem * var(--talos-ui-scale, 1));
    margin-right: 0.3rem;
    color: var(--passi-ok);
    text-align: center;
}
.talos-riepilogo-diff__riga[data-segno="-"] .talos-riepilogo-diff__n { color: var(--passi-errore); }
.talos-riepilogo-diff--sfuma::after {
    content: "";
    position: absolute;
    inset: auto 0 0;
    height: 2.125rem;
    background: linear-gradient(transparent, var(--talos-window-bg));
}
.talos-riepilogo-diff--intero { margin: 0; user-select: text; }
.talos-riepilogo-dettaglio {
    display: flex;
    flex: 1;
    min-height: 0;
    flex-direction: column;
    overflow-wrap: anywhere;
}
.talos-riepilogo-dettaglio .talos-riepilogo-scroll { padding: 0.52rem 1.05rem 1.2rem; }
.talos-riepilogo-dettaglio h3 {
    font-size: var(--text-lg);
    font-weight: 600;
    line-height: 1.28;
    margin: 0 0 0.76rem;
}
.talos-riepilogo-stato {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--passi-ok);
    font-weight: 550;
    font-size: var(--text-sm);
}
.talos-riepilogo-stato[data-tono="ko"] { color: var(--passi-errore); }
.talos-riepilogo-stato[data-tono="negato"] { color: var(--passi-secondario); }
.talos-riepilogo-stato[data-tono="attesa"] { color: var(--passi-attesa); }
.talos-riepilogo-stato[data-tono="vivo"] { color: var(--passi-accento); }
.talos-riepilogo-intestazione, .talos-riepilogo-lab {
    margin: 1rem 0 0.43rem;
    font-size: var(--text-sm);
    font-weight: 600;
}
.talos-riepilogo-intestazione {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
}
.talos-riepilogo-intestazione .talos-riepilogo-lab { margin: 0; }
.talos-riepilogo-intestazione small { color: var(--passi-secondario); font-size: var(--text-xsm); font-weight: 400; }
.talos-riepilogo-box {
    margin: 0;
    font: var(--text-xsm)/1.55 var(--talos-font-mono, monospace);
    border: 1px solid var(--passi-regola);
    border-radius: 0.82rem;
    padding: 0.75rem 0.84rem;
    background: var(--passi-fondo);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
}
.talos-riepilogo-dettaglio:not([data-specie="comando"]) pre[data-testid="talos-riepilogo-risposta"] {
    padding: 0 0 0.55rem;
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--text-md);
    white-space: pre-wrap;
}
.talos-riepilogo-res {
    display: flex;
    align-items: center;
    gap: 0.73rem;
    min-height: var(--passi-tocco);
    padding: 0.74rem 0;
    border-bottom: 1px solid var(--passi-regola);
    font-size: var(--text-sm);
    line-height: 1.35;
}
.talos-riepilogo-res--apri { width: 100%; text-align: left; }
.talos-riepilogo-res svg { flex: none; color: var(--passi-secondario); }
.talos-riepilogo-res__testo { flex: 1; min-width: 0; }
.talos-riepilogo-res__testo small { display: block; color: var(--passi-secondario); margin-top: 0.2rem; font-size: var(--text-xs); }
.talos-riepilogo-res__fav { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--talos-accent); }
.talos-riepilogo-azioni {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding: 0.65rem 0.8rem 0;
    border-top: 1px solid var(--passi-regola);
}
.talos-riepilogo-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.42rem;
    flex: 1 0 auto;
    max-width: 100%;
    min-height: var(--passi-tocco);
    border: 1px solid var(--passi-regola);
    padding: 0.48rem 0.6rem;
    border-radius: 0.95rem;
    background: var(--passi-fondo);
    overflow-wrap: anywhere;
    line-height: 1.25;
    font-size: var(--text-sm);
    font-weight: 550;
}
.talos-riepilogo-btn svg { flex: none; }
.talos-riepilogo-btn--pri { background: var(--talos-text); color: var(--talos-window-bg); }
.talos-riepilogo-intestazione button {
    flex: none;
    padding: 0 0.22rem;
    background: none;
    border: none;
    color: var(--passi-accento);
}
@media (hover: hover) {
    .talos-riepilogo-passo__tocco:hover, .talos-riepilogo-res--apri:hover, .talos-riepilogo-filtro:hover {
        background: var(--passi-fondo);
    }
}
.talos-riepilogo-passo__tocco:active { background: var(--talos-active); }
@media (max-height: 500px) {
    .talos-riepilogo-filtri, .talos-riepilogo-azioni {
        flex-wrap: nowrap;
        overflow-x: auto;
        touch-action: pan-x;
    }
    .talos-riepilogo-filtro { flex: none; }
    .talos-riepilogo-azioni { padding-top: 0.28rem; }
}
@media (prefers-reduced-motion: no-preference) {
    .talos-riepilogo-filtro::after { transition: transform var(--talos-motion-calm-panel, 180ms) ease; }
    .talos-riepilogo-scroll { animation: ingresso var(--talos-motion-calm-panel, 160ms) ease-out; }
    .talos-riepilogo-btn { transition: transform var(--talos-motion-calm-marker, 160ms) ease; }
    .talos-riepilogo-btn:active { transform: scale(0.97); }
    [data-vivo] .talos-riepilogo-passo__k::after {
        animation: giro 1.6s linear infinite;
        animation-play-state: var(--talos-motion-calm-orb-state, running);
    }
}
@keyframes giro { to { transform: rotate(1turn); } }
@keyframes ingresso { from { opacity: 0; transform: translateY(3px); } }
</style>
