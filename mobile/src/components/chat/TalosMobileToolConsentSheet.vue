<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { ShieldQuestionMark, X } from '@lucide/vue'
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
    pendingCount: number
    allowPersistent: boolean
    /**
     * ⛔ Quarta revisione privacy 0.1.54 (owner 11/12 00:05, «Chiede con un tocco»): la scheda di un file di un'ALTRA chat. Solo
     * il titolo che lo nomina, una riga e due scelte, «No» e «Sì, solo per questa richiesta»: niente «sempre», niente argomenti.
     * Chiuderla vale «No» (lo decide il controller).
     */
    altraChat?: boolean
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

const rendered = computed(() => {
    let value: string
    try {
        value = JSON.stringify(props.input, null, 2)
    } catch {
        value = String(props.input)
    }
    if (value.length <= MAX_RENDERED_ARGUMENTS) return value
    return `${value.slice(0, MAX_RENDERED_ARGUMENTS)}\n…`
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
interface TalosRigaArgomento { voce: string; valore: string }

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
        const tagliato = intero.length > rimanenti ? `${intero.slice(0, Math.max(0, rimanenti))}…` : intero
        rimanenti = Math.max(0, rimanenti - intero.length)
        return {
            // `file_id` → `file id`: si toglie la sintassi, non si inventa un
            // nome. Tradurre queste voci vorrebbe una stringa per ogni argomento
            // di ogni tool, e una mancante stamperebbe una chiave i18n al posto
            // suo — il difetto che questa scheda ha già pagato una volta.
            voce: etichettaArgomento(voce),
            valore: tagliato,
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
</script>

<template>
    <Teleport to="body">
        <section
            data-testid="talos-tool-consent"
            role="dialog"
            aria-labelledby="talos-tool-authorization-title"
            tabindex="-1"
            class="talos-carta-in-basso pointer-events-auto fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[95] mx-auto flex max-h-[85dvh] w-auto max-w-[560px] flex-col rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)] p-4 shadow-2xl"
            @keydown.esc.stop="emit('later')"
        >
            <!--
                ⛔ La parte che si LEGGE scorre; i bottoni restano fermi.

                MISURATO sul Pad il 2026-08-07, telefono in orizzontale con la
                tastiera aperta: la scheda cresceva verso l'alto e usciva dallo
                schermo. Restavano visibili **solo i quattro bottoni** — senza
                titolo, senza descrizione, senza argomenti.

                Cioe' si poteva approvare senza vedere COSA. E' il difetto
                peggiore che una scheda di consenso possa avere: non e' brutta,
                e' una firma in bianco.

                `max-h-[85dvh]` piu' il corpo scorrevole tengono la testa sempre
                dentro; `dvh` e non `vh` perche' con la tastiera aperta sono due
                numeri diversi, ed e' proprio quel caso.
            -->
            <div class="min-h-0 flex-1 overflow-y-auto">
            <div class="flex items-start gap-3">
                <ShieldQuestionMark
                    class="mt-0.5 size-5 shrink-0 text-[var(--talos-accent)]"
                    aria-hidden="true"
                />
                <div class="min-w-0 flex-1">
                    <!-- ⛔ Quinta revisione privacy (B3): sulla scheda di un file di un'altra chat «Dalla chat “X”» sembrava la chat del
                         FILE; è la chat della RICHIESTA, e lo dice. -->
                    <!-- ⭐ CONSENSO-DA-01 (owner 25/09/2026, «frase breve normale»): era «RICHIESTO DA» + l'intera domanda
                         in maiuscolo. Una riga coi puntini; il titolo resta testo semplice, fuori da `t()` (apostrofi). -->
                    <p data-testid="talos-tool-consent-from" class="truncate text-2xs text-[var(--talos-muted)]" :title="sessionTitle">{{ $t(altraChat ? 'chat.altraChatAskedIn' : 'chat.authorizationFromChatShort') }} “{{ sessionTitle }}”</p>
                    <h2
                        id="talos-tool-authorization-title"
                        class="mt-0.5 text-md font-semibold text-[var(--talos-text)]"
                    >{{ title }}</h2>
                    <p class="mt-0.5 text-xs leading-5 text-[var(--talos-muted)]">
                        {{ description }}
                    </p>
                </div>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    data-testid="talos-tool-consent-later"
                    :aria-label="$t('chat.authorizationLater')"
                    class="talos-pressable shrink-0 rounded-full"
                    @click="emit('later')"
                >
                    <X class="size-4" aria-hidden="true" />
                </Button>
            </div>

            <div v-if="!altraChat" class="mt-3 flex flex-wrap items-center gap-1.5">
                <span
                    v-for="action in actions"
                    :key="action"
                    class="rounded-full border border-[var(--talos-border)] bg-[var(--talos-panel-soft)] px-2 py-1 text-2xs font-medium text-[var(--talos-muted)]"
                >{{ $t(`chat.toolAction.${action}`) }}</span>
                <span class="ml-auto text-2xs text-[var(--talos-muted)]">
                    {{ $t('chat.pendingAuthorizationCount', { count: pendingCount }) }}
                </span>
            </div>
            <!--
                ⛔ Quanto dura un «sì» va DETTO, non dedotto dal nome del bottone.
                «Consenti» da solo si legge come «consenti per sempre» a chi non
                ha mai visto questa scheda, e chi lo scopre dopo non fida piu'.
            -->
            <div v-if="!altraChat" class="mt-2">
                <p class="text-2xs leading-4 text-[var(--talos-muted)]">
                    {{ $t('chat.consentScopeNote') }}
                </p>
            </div>

            <!-- ⛔ Righe leggibili quando si può; il JSON solo dove appiattire
                 perderebbe informazione. Vedi `righeArgomenti`. -->
            <dl
                v-if="!altraChat && haArgomenti && righeArgomenti"
                data-testid="talos-tool-consent-arguments"
                class="mt-3 max-h-40 overflow-auto rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel-soft)] p-2"
            >
                <div v-for="riga in righeArgomenti" :key="riga.voce" class="flex flex-col gap-0.5 py-1">
                    <dt class="text-2xs text-[var(--talos-muted)]">{{ riga.voce }}</dt>
                    <dd class="break-words text-xs leading-5 text-[var(--talos-text)]">{{ riga.valore }}</dd>
                </div>
            </dl>
            <pre
                v-else-if="!altraChat && haArgomenti"
                data-testid="talos-tool-consent-input"
                class="mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel-soft)] p-2 text-2xs leading-4 text-[var(--talos-muted)]"
            >{{ rendered }}</pre>

            <!--
                ⛔ Quattro scelte sono una SCALA, e vanno lette come tale:
                no → questa chiamata → questa richiesta → sempre.

                La griglia e' 2×2 OVUNQUE, e non una riga sola sul largo.

                ⛔ Visto sul Pad il 2026-08-07: con quattro colonne le etichette
                italiane **uscivano dalle pillole** — «Consenti una volta»
                sbordava da entrambi i lati, «Per questa richiesta» toccava i
                bordi. Una riga da quattro sta larga in inglese e stretta in
                italiano, e la lingua non e' un dettaglio da sistemare dopo.
                Meta' larghezza a testa ci sta in tutte e due.

                La primaria resta «una volta»: e' il gradino piu' basso che
                risolve il problema, ed e' quello che si tocca senza pensarci.
                Una scelta piu' larga si prende apposta, non per inerzia.
            -->
            </div>

            <div class="mt-4 grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3">
                <Button
                    type="button"
                    data-testid="talos-tool-consent-deny"
                    class="talos-pressable min-h-touch rounded-full border border-[var(--talos-border)] bg-transparent text-sm text-[var(--talos-text)]"
                    @click="emit('deny')"
                >{{ altraChat ? $t('chat.altraChatNo') : $t('chat.denyTool') }}</Button>
                <Button
                    type="button"
                    data-testid="talos-tool-consent-allow-once"
                    class="talos-pressable min-h-touch rounded-full bg-[var(--talos-accent)] text-sm font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
                    @click="emit('allowTurn')"
                >{{ altraChat ? $t('chat.altraChatYes') : $t('chat.consentOnce') }}</Button>
                <Button
                    v-if="allowPersistent && !altraChat"
                    type="button"
                    data-testid="talos-tool-consent-always"
                    class="talos-pressable col-span-2 min-h-touch rounded-full border border-[var(--talos-accent)] bg-transparent text-sm font-medium text-[var(--talos-accent)] sm:col-span-1"
                    @click="emit('alwaysAllow')"
                >{{ $t('chat.authorizationAlways') }}</Button>
            </div>
            <!--
                ⛔⛔ UN BOTTONE CHE MANCA SENZA DIRLO SEMBRA UNA FUNZIONE CHE
                MANCA. Owner 2026-08-12: «c'è solo nega e consenti questa volta e
                non consenti sempre. Per questo lo dobbiamo aggiungere».

                Ma c'era già, e su quella scheda era tolto APPOSTA: guidare lo
                schermo è `R4`, `reversibility: 'irreversible'`, trifecta
                completa — e la regola che lo vieta è una decisione dell'owner
                stesso del 10 agosto («chi solo legge non perde il sempre»).

                ⇒ Il difetto non era il bottone assente: era il SILENZIO. Chi
                vede due scelte conclude che ne manca una, e chiede di
                aggiungerla — cioè chiede di togliersi una difesa, credendo di
                chiedere una comodità. Una riga sola trasforma un'omissione
                apparente in una decisione dichiarata, ed è la stessa cura
                dell'interruttore acceso su una capacità che non può esistere.
            -->
            <p
                v-if="!allowPersistent && !altraChat"
                data-testid="talos-tool-consent-no-always"
                class="mt-2 shrink-0 text-2xs leading-4 text-[var(--talos-muted)]"
            >{{ $t('chat.authorizationAlwaysUnavailable') }}</p>
        </section>
    </Teleport>
</template>
