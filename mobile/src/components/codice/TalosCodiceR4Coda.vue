<script setup lang="ts">
/**
 * ⛔ K3-C Accoda (ledger `LEDGER-K3-ACCODA-2026-10-16.md`; owner 16/10: la striscia della chat).
 * La coda di r4 nella striscia della chat (`TalosMobileCodaDelGiro.vue`), come `TalosMobileCodaDellaChat.vue` la collega allo store
 * della chat: qui solo il collegamento, caricato a richiesta (la coda esiste solo quando qualcuno ha accodato). Lo stato lo dice r4
 * (`talos.coda`); le azioni escono per evento e la schermata le manda alle rotte della coda.
 *   · «Invia ora» a giro vivo e a giro fermo, «Riprendi la coda» in pausa: tutte `POST /queue/invia {id}` (r4 la fa entrare come
 *     correzione a giro vivo, riprende la sessione a giro fermo, e scioglie la pausa);
 *   · le voci di sistema (risultato di un agente, comando in sottofondo…) hanno la frase del desktop e non si modificano;
 *   · riga 316: «Modifica» riscrive la voce sul posto (`modificaCodaR4.ts`). Col PC di prima, senza `revisione` nella coda o senza
 *     l'operazione, riporta il testo nel compositore come il 16/10;
 *   · «Sposta su» e «Sposta giù» cambiano l'ordine dei messaggi della persona (`spostaCodaR4.ts`).
 */
import { computed, onBeforeUnmount, watch } from 'vue'
import TalosMobileCodaDelGiro from '@/components/chat/TalosMobileCodaDelGiro.vue'
import { useTalosI18n } from '@/i18n'
import type { TalosCodaVoce } from '@/lib/chat/codaDelGiro'
import { azioneCodaR4, parolaDellaCodaR4, partonoColProssimoR4, vociDellaStrisciaR4, type StatoCodaR4 } from '@/lib/harness/r4/codaR4'
import { bozzaModificaR4, creaModificaCodaR4, ricordaBozzaModificaR4, vociConBozzaR4, type RichiestaCodaR4, type RifiutoModificaR4 } from '@/lib/harness/r4/modificaCodaR4'
import type { MessaggiDuranteIlLavoroR4 } from '@/lib/harness/r4/messaggiDuranteIlLavoroR4'
import { creaSpostaCodaR4, idsSpostabiliR4, type RifiutoSpostaR4, type VersoCodaR4 } from '@/lib/harness/r4/spostaCodaR4'
import { useTalosMobileToasts } from '@/stores/toasts'

const props = defineProps<{
    coda: StatoCodaR4
    giroVivo: boolean
    sessioneId: string | null
    /** La coda è in pausa perché r4 è ripartito con l'app chiusa (force-stop), non per uno Stop. */
    pausaPerChiusura?: boolean
    /** Le richieste della sessione aperta (`rottaFile`). */
    richiesta: RichiestaCodaR4
    /** Il testo di un messaggio già letto. Una funzione e non un evento: deve arrivare anche mentre la striscia si smonta. */
    alCompositore: (testo: string) => void
    /** «Messaggi mentre TALOS lavora», la scelta del PC (`messaggiDuranteIlLavoroR4.ts`). */
    durante?: MessaggiDuranteIlLavoroR4
}>()
const emit = defineEmits<{ invia: [id: string]; togli: [id: string]; riporta: [id: string] }>()
const { t, locale } = useTalosI18n()
const toasts = useTalosMobileToasts()
const parola = (chiave: Parameters<typeof parolaDellaCodaR4>[0]) => parolaDellaCodaR4(chiave, locale.value)

// la striscia vuole un'ora per voce; r4 non la manda e la striscia non la mostra: una costante, così le voci non cambiano a ogni disegno
const ORA = new Date(0).toISOString()
const voci = computed(() => vociDellaStrisciaR4(props.coda, { sessioneId: props.sessioneId, lingua: locale.value, ora: ORA }))
const azione = computed(() => azioneCodaR4(props.giroVivo))
const partonoColProssimo = computed(() => partonoColProssimoR4(props.coda, props.giroVivo))
const sulPosto = computed(() => props.coda.revisione !== undefined)
// si rilegge quando la striscia compare o cambia conversazione, mai a tempo: la scelta può essere cambiata sul PC
watch(() => [props.sessioneId, props.durante], () => { void props.durante?.leggi() }, { immediate: true })
/** Quando TALOS legge i messaggi in attesa lo dice il PC. Se non lo dice (PC di prima), a fine lavoro. */
const quandoLegge = computed(() => (props.durante?.scelta.value === 'subito'
    ? parola(voci.value.length === 1 ? 'queue.edit.waitingNoteOne' : 'queue.edit.waitingNoteMany')
    : parola(voci.value.length === 1 ? 'queue.edit.waitingEndNoteOne' : 'queue.edit.waitingEndNoteMany')))
const parole = computed(() => ({
    invia: parola('queue.edit.sendNow'),
    attesa: props.coda.aspettaLaCarta === 'permesso' ? parola('queue.permissionFirst') : quandoLegge.value, // un permesso trattiene il messaggio
    campo: parola('queue.edit.label'),
    tiene: parola('queue.edit.holds'),
}))

// ─── «Modifica» sul posto ───────────────────────────────────────────────────────
const modifica = creaModificaCodaR4({ revisione: () => props.coda.revisione })
/** L'editor aperto. `originale` è il testo della voce sul PC: uguale a quello vuol dire che non c'è niente da salvare. */
type Aperta = { sessione: string; id: string; originale: string | null }
let aperta: Aperta | null = null
/** Mentre un «Salva» viaggia è la sua risposta a dire se il messaggio è già stato letto. */
let inSalvataggio: string | null = null
let smontata = false

const avvisa = (...parti: string[]) => { toasts.push({ message: parti.join(' · '), durationMs: 6000 }) }
const inCoda = (id: string) => props.coda.voci.some((v) => v.id === id)
const PERCHE: Partial<Record<RifiutoModificaR4, Parameters<typeof parolaDellaCodaR4>[0]>> = {
    altrove: 'queue.edit.editedElsewhere', 'troppo-lunga': 'queue.edit.tooLong', 'non-tua': 'queue.edit.notYours', disco: 'queue.edit.notSaved',
}
function fraseDelRifiuto(rifiuto: RifiutoModificaR4): string {
    if (rifiuto === 'vuota') return t('chat.queueRefusedEmpty')
    const perche = PERCHE[rifiuto]
    return perche ? `${parola('queue.edit.failed')} · ${parola(perche)}` : parola('queue.edit.failed')
}

/** L'editor si chiude senza che la persona l'abbia chiesto: il testo resta per la prossima «Modifica» di quella voce. */
function abbandona(): void {
    const quale = aperta
    aperta = null
    modifica.rilascia()
    if (quale && inSalvataggio !== quale.id && bozzaModificaR4(quale.sessione, quale.id) !== null) avvisa(parola('queue.edit.reopenNote'))
}
/** Il messaggio non aspetta più: il testo nuovo va nel compositore, sotto quello che c'è. */
function versa(sessione: string, id: string, testo: string): void {
    ricordaBozzaModificaR4(sessione, id, null)
    props.alCompositore(testo)
    avvisa(parola('queue.edit.gone'), parola('queue.edit.goneNote'))
}

async function prima(voce: TalosCodaVoce): Promise<string | null> {
    const sessione = props.sessioneId
    if (!sessione) return null
    abbandona()
    const esito = await modifica.apri(props.richiesta, voce.id)
    if (esito.stato === 'lasciata') return null
    if (esito.stato === 'rifiutata') {
        if (esito.rifiuto === 'assente') emit('riporta', voce.id)
        else if (esito.rifiuto === 'sparita') avvisa(parola('queue.edit.gone'))
        else if (esito.rifiuto === 'cambiata') avvisa(parola('queue.edit.changed'))
        else avvisa(fraseDelRifiuto(esito.rifiuto))
        return null
    }
    if (!inCoda(voce.id)) {
        modifica.rilascia()
        avvisa(parola('queue.edit.gone'))
        return null
    }
    aperta = { sessione, id: voce.id, originale: esito.testo }
    return bozzaModificaR4(sessione, voce.id) ?? esito.testo
}
function scrive(id: string, testo: string): void {
    if (aperta?.id === id) ricordaBozzaModificaR4(aperta.sessione, id, testo === aperta.originale ? null : testo)
}
function annulla(id: string): void {
    if (aperta?.id !== id) return
    ricordaBozzaModificaR4(aperta.sessione, id, null)
    aperta = null
    modifica.rilascia()
}
async function salva(id: string, testo: string): Promise<{ ok: true } | { ok: false; rifiuto: string; frase: string }> {
    const quale = aperta
    if (!quale || quale.id !== id) return { ok: false, rifiuto: 'rete', frase: fraseDelRifiuto('rete') }
    if (testo === quale.originale) {
        annulla(id)
        return { ok: true }
    }
    inSalvataggio = id
    const esito = await modifica.salva(id, testo)
    inSalvataggio = null
    if (esito.ok) {
        ricordaBozzaModificaR4(quale.sessione, id, null)
        if (aperta === quale) aperta = null
        return { ok: true }
    }
    if (smontata || props.sessioneId !== quale.sessione) {
        // la chat non è più questa: il testo aspetta lì, e se il messaggio è già stato letto va in quel compositore
        ricordaBozzaModificaR4(quale.sessione, id, testo)
        return { ok: true }
    }
    if (esito.rifiuto === 'sparita' || !inCoda(id) || aperta !== quale) {
        if (aperta === quale) {
            aperta = null
            modifica.rilascia()
        }
        if (esito.rifiuto === 'sparita' || !inCoda(id)) versa(quale.sessione, id, testo)
        else {
            ricordaBozzaModificaR4(quale.sessione, id, testo)
            avvisa(fraseDelRifiuto(esito.rifiuto), parola('queue.edit.reopenNote'))
        }
        return { ok: true }
    }
    if (esito.rifiuto !== 'cambiata') return { ok: false, rifiuto: esito.rifiuto, frase: fraseDelRifiuto(esito.rifiuto) }
    quale.originale = null // sul PC può esserci un altro testo: da qui ogni «Salva» parte
    ricordaBozzaModificaR4(quale.sessione, id, testo)
    return { ok: false, rifiuto: 'cambiata', frase: `${parola('queue.edit.changed')} · ${parola('queue.edit.changedNote')}` }
}

// ─── «Sposta su» e «Sposta giù» ─────────────────────────────────────────────────
const spostamento = creaSpostaCodaR4({ coda: () => props.coda, sessione: () => props.sessioneId, richiesta: () => props.richiesta })
const NON_SPOSTATO: Record<RifiutoSpostaR4, Parameters<typeof parolaDellaCodaR4>[0][]> = {
    cambiata: ['queue.edit.changed', 'queue.move.changedNote'], sparita: ['queue.edit.gone'], 'non-tua': ['queue.move.failed', 'queue.edit.notYours'],
    disco: ['queue.move.failed', 'queue.edit.notSaved'], rete: ['queue.move.failed'],
}
/** Torna l'annuncio per il lettore di schermo; vuoto se non c'è una posizione da dire. */
async function sposta(id: string, verso: VersoCodaR4): Promise<string> {
    const esito = await spostamento.sposta(id, verso)
    if (esito.stato === 'rifiutata') avvisa(...NON_SPOSTATO[esito.rifiuto].map(parola))
    if (esito.stato !== 'spostata' || esito.posizione === 0) return ''
    return parola('queue.move.moved').replace('{n}', String(esito.posizione)).replace('{totale}', String(esito.totale))
}
const perSpostare = computed(() => ({
    su: parola('queue.move.up'), giu: parola('queue.move.down'), ids: idsSpostabiliR4(props.coda), fermi: spostamento.inViaggio(), esegui: sposta,
}))

watch(() => props.sessioneId, (adesso) => { if (aperta && aperta.sessione !== adesso) abbandona() }, { flush: 'sync' })
// solo a coda annunciata (`revisione`): una chat appena riaperta ha la coda vuota finché la sua storia non è arrivata
watch(() => [props.sessioneId, props.coda] as const, ([sessione, coda]) => {
    if (!sessione || coda.revisione === undefined) return
    const bozze = vociConBozzaR4(sessione).filter((id) => id !== inSalvataggio && !inCoda(id))
    if (aperta && aperta.id !== inSalvataggio && !inCoda(aperta.id)) {
        if (!bozze.includes(aperta.id)) avvisa(parola('queue.edit.gone'))
        aperta = null
        modifica.rilascia()
    }
    for (const id of bozze) versa(sessione, id, bozzaModificaR4(sessione, id)!)
}, { immediate: true })

const allaVisibilita = () => { if (document.visibilityState === 'hidden') modifica.sospendi(); else modifica.torna() }
document.addEventListener('visibilitychange', allaVisibilita)
onBeforeUnmount(() => {
    smontata = true
    document.removeEventListener('visibilitychange', allaVisibilita)
    abbandona()
    modifica.chiudi()
    spostamento.chiudi()
})
</script>

<template>
    <div v-if="voci.length" class="r4-coda">
        <!-- Cambi di numero e pausa, senza rileggere il testo dei messaggi. -->
        <span class="sr-only" role="status" aria-atomic="true">
            {{ t(coda.inPausa ? 'chat.queuePausedCount' : 'chat.queueCount', { count: voci.length }) }}
        </span>
        <TalosMobileCodaDelGiro
            :key="sessioneId ?? ''"
            :voci="voci"
            :in-pausa="coda.inPausa"
            :pausa-per-chiusura="pausaPerChiusura === true"
            :azione="azione"
            :altra-chat-in-corso="false"
            :partono-col-prossimo="partonoColProssimo"
            :salva-modifica="salva"
            :modifica="sulPosto ? 'in-linea' : 'riporta'"
            :prima-di-modificare="prima"
            :parole="parole"
            :sposta="perSpostare"
            @principale="(id) => emit('invia', id)"
            @togli="(id) => emit('togli', id)"
            @riprendi="() => voci[0] && emit('invia', voci[0].id)"
            @riporta="(voce) => emit('riporta', voce.id)"
            @scrive="scrive"
            @annulla="annulla"
        />
    </div>
</template>

<style scoped>
.r4-coda { container: r4-coda / inline-size; }
/* Con «Modifica» aperta vale l'altezza della striscia (40dvh): il campo e «Salva» si vedono insieme. */
.r4-coda :deep(.talos-queue-list.is-open:not(:has(.talos-queue-edit-field))) { max-height: clamp(5rem, 27dvh, 15rem); }
.r4-coda :deep(.talos-queue-icon-btn) {
    min-height: var(--talos-touch-target, 3rem);
    min-width: var(--talos-touch-target, 3rem);
}
/* Anche sul tablet può restare una colonna stretta fra elenco e ispettore. */
@container r4-coda (max-width: 520px) {
    .r4-coda :deep(.talos-queue-strip.is-tablet .talos-queue-item.is-riga-unica) {
        grid-template-columns: auto minmax(0, 1fr) auto;
        grid-template-areas: "conteggio testo freccia" "spiegazione spiegazione spiegazione" "azioni azioni azioni";
    }
    .r4-coda :deep(.talos-queue-actions) { flex-wrap: wrap; }
    .r4-coda :deep(.talos-queue-hint) { overflow-wrap: anywhere; }
}
</style>
