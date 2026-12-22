<script setup lang="ts">
/**
 * ⭐ Riga 85 (decisione dell'owner 11/11/2026 17:27, punto 2): «Memoria del modello» sul telefono. La persona scrive per UN modello
 * quanto tiene (la sua finestra, in token): r4 la usa al posto di quella letta o di quella prudente («vince la persona, ma avvisa»).
 * Le regole e le parole sono quelle della carta del PC (`carta-memoria-modello.js`, copia fissata in `memoriaModelloR4.ts`); la forma è
 * quella delle righe accanto (`TalosMobileProviderKeysR4.vue`: intestazione che si apre, casella, Salva, cestino).
 * Chiusa di serie («semplice a primo sguardo»): r4 si accende solo quando la persona la apre (`talosR4Pronto`, idempotente), come il
 * Codice. Lo stato a schermo lo scrive solo la risposta di r4. I modelli dei motori locali non ci sono: la loro finestra la dice il motore.
 */
import { computed, onMounted, ref } from 'vue'
import { ChevronDown, Trash2 } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import { useChatController } from '@/stores/chatController'
import { fornitoriConChiaveR4, nomeDelFornitoreR4, profiliDelNucleoR4 } from '@/lib/harness/r4/fornitoriR4'
import { FORNITORI_DEL_CODICE_R4, modelloR4DelProfilo } from '@/lib/harness/r4/modelloR4'
import {
    leggiMemoriaInUsoR4, leggiMemoriaScrittaR4, leggiMemorieR4, memoriaInUsoR4, modelloConMemoriaScrivibileR4, nomeInteroDelModelloR4,
    numeroMemoriaR4, scriviMemoriaR4, testoInUsoR4, testoMemoriaPluraleR4, testoMemoriaR4, type FinestraInUsoR4,
} from '@/lib/harness/r4/memoriaModelloR4'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

const { locale } = useTalosI18n()
const chat = useChatController()
const lingua = computed(() => String(locale.value ?? 'en'))
const t = (k: string, v?: Record<string, unknown>) => testoMemoriaR4(k, lingua.value, v)

const presente = ref(false)
const aperta = ref(false)
/** `null` = non letto; 'non-disponibile' = r4 non c'è o la rotta risponde con un errore; altrimenti le memorie salvate da r4. */
const stato = ref<Record<string, number> | 'non-disponibile' | null>(null)
const scelto = ref('')
const campo = ref('')
const salvando = ref(false)
const messaggio = ref<string | null>(null)
const inUso = ref<FinestraInUsoR4 | null>(null)
const conChiave = ref<ReadonlySet<string>>(new Set())
let cliente: Pick<TalosR4ClientePonte, 'richiesta'> | null = null
let numeroInUso = 0

const FORNITORI_DELLA_CHAT: ReadonlySet<string> = new Set(TALOS_MOBILE_PROVIDERS.map((p) => p.id))
/** Gli stessi profili del foglio del Codice (`CodiceR4Screen.vue`, `profiliDelCodice`), tradotti nell'id di r4; i locali no. */
const modelli = computed(() => {
    const voci = new Map<string, string>()
    for (const p of [...chat.profiles.value.filter((x) => FORNITORI_DEL_CODICE_R4.has(x.provider)), ...profiliDelNucleoR4({ conChiave: conChiave.value, giaNellaChat: FORNITORI_DELLA_CHAT })]) {
        const id = modelloR4DelProfilo(p)
        if (modelloConMemoriaScrivibileR4(id) && !voci.has(id)) voci.set(id, p.display_name)
    }
    return voci
})
const scritte = computed<Record<string, number>>(() => (stato.value && stato.value !== 'non-disponibile' ? stato.value : {}))
const nomeDi = (id: string) => nomeInteroDelModelloR4(id, (prefisso) => nomeDelFornitoreR4(prefisso, lingua.value), modelli.value.get(id) ?? null)
const voci = computed(() => {
    const elenco = [...modelli.value.keys()]
    for (const id of Object.keys(scritte.value)) if (!elenco.includes(id)) elenco.unshift(id)
    return elenco.map((id) => ({ value: id, label: nomeDi(id) }))
})
const letta = computed(() => stato.value !== null && stato.value !== 'non-disponibile')
const rigaInUso = computed(() => testoInUsoR4(memoriaInUsoR4(inUso.value && inUso.value.modello === scelto.value ? inUso.value : null), lingua.value))
const segnaposto = computed(() => {
    const riga = memoriaInUsoR4(inUso.value && inUso.value.modello === scelto.value ? inUso.value : null)
    return riga ? numeroMemoriaR4(riga.n, lingua.value) : ''
})
const righeScritte = computed(() => Object.entries(scritte.value).map(([id, token]) => ({
    id, testo: testoMemoriaPluraleR4('modelMemory.card.rowOne', 'modelMemory.card.rowMany', token, lingua.value, { modello: nomeDi(id), n: numeroMemoriaR4(token, lingua.value) }),
})))

function rifaiCampo(): void {
    const token = scritte.value[scelto.value]
    campo.value = Number.isSafeInteger(token) ? numeroMemoriaR4(token, lingua.value) : ''
}

async function leggiInUso(): Promise<void> {
    const mio = ++numeroInUso
    const per = scelto.value
    const risposta = per && cliente ? await leggiMemoriaInUsoR4(cliente, per) : null
    if (mio === numeroInUso) inUso.value = risposta
}

async function leggi(): Promise<void> {
    const [{ talosR4Pronto }, { talosClienteR4 }] = await Promise.all([import('@/lib/harness/terminalePonte'), import('@/lib/harness/r4/clienteR4')])
    try {
        if (!(await talosR4Pronto())) throw new Error('R4_NOT_READY')
        cliente = talosClienteR4()
        stato.value = await leggiMemorieR4(cliente)
    } catch {
        stato.value = 'non-disponibile'
        return
    }
    const { hasProviderKey } = await import('@/services/secureKeyStore')
    conChiave.value = await fornitoriConChiaveR4((id) => hasProviderKey(id).catch(() => false), FORNITORI_DELLA_CHAT).catch(() => new Set<string>())
    if (!scelto.value && voci.value.length) scelto.value = voci.value[0].value
    rifaiCampo()
    await leggiInUso()
}

function apriOChiudi(): void {
    aperta.value = !aperta.value
    if (aperta.value && stato.value === null) void leggi()
}

function cambiaModello(id: string): void {
    scelto.value = id
    messaggio.value = null
    inUso.value = null
    rifaiCampo()
    void leggiInUso()
}

async function scrivi(id: string, valore: number | null): Promise<void> {
    if (!letta.value || !cliente || !id || salvando.value) return
    salvando.value = true
    try {
        stato.value = await scriviMemoriaR4(cliente, id, valore)
        messaggio.value = 'modelMemory.card.saved'
    } catch {
        messaggio.value = 'modelMemory.card.notSaved' // lo stato resta quello di prima
    } finally {
        salvando.value = false
        rifaiCampo()
        void leggiInUso()
    }
}

async function salvaDalCampo(): Promise<void> {
    const letto = leggiMemoriaScrittaR4(campo.value)
    if (!letto.ok) { messaggio.value = letto.chiave; return } // il valore assurdo resta nel campo, col messaggio sotto
    await scrivi(scelto.value, letto.valore)
}

onMounted(async () => {
    const { talosR4Disponibile } = await import('@/lib/harness/terminalePonte')
    presente.value = await talosR4Disponibile().catch(() => false)
})
</script>

<template>
    <section v-if="presente" data-testid="talos-model-memory-r4" class="rounded-[var(--talos-radius-card)] border border-[var(--talos-border)] bg-[var(--talos-panel)]">
        <button
            type="button"
            :aria-expanded="aperta"
            aria-controls="talos-model-memory-r4-body"
            class="talos-pressable flex min-h-touch w-full min-w-0 items-center gap-[var(--talos-space-inline)] rounded-[var(--talos-radius-control)] p-[var(--talos-space-card)] text-left"
            @click="apriOChiudi"
        >
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--talos-text)]">{{ t('modelMemory.card.title') }}</span>
            <ChevronDown class="size-[var(--talos-icon-size)] shrink-0 text-[var(--talos-muted)] transition-transform" :class="aperta ? '' : '-rotate-90'" aria-hidden="true" />
        </button>
        <div v-show="aperta" id="talos-model-memory-r4-body" class="space-y-[var(--talos-space-inline)] px-[var(--talos-space-card)] pb-[var(--talos-space-card)]">
            <p class="text-2xs text-[var(--talos-muted)]">{{ t('modelMemory.card.description') }}</p>
            <p v-if="stato === 'non-disponibile'" data-testid="talos-model-memory-r4-unavailable" role="alert" class="text-xs text-[var(--talos-warning)]">{{ t('contextEngine.card.unavailable') }}</p>
            <template v-else-if="letta">
                <label class="block min-w-0">
                    <span class="mb-[var(--talos-space-inline)] block text-xs font-medium text-[var(--talos-muted)]">{{ t('modelMemory.card.modelLabel') }}</span>
                    <TalosThemedSelect :model-value="scelto" :items="voci" :aria-label="t('modelMemory.card.modelLabel')" :disabled="salvando" @update:model-value="cambiaModello" />
                </label>
                <div class="flex gap-[var(--talos-space-inline)]">
                    <label class="min-w-0 flex-1">
                        <span class="mb-[var(--talos-space-inline)] block text-xs font-medium text-[var(--talos-muted)]">{{ t('modelMemory.card.valueLabel') }}</span>
                        <input
                            v-model="campo"
                            data-testid="talos-model-memory-r4-value"
                            type="text"
                            inputmode="numeric"
                            autocomplete="off"
                            spellcheck="false"
                            :placeholder="segnaposto"
                            :disabled="salvando"
                            aria-describedby="talos-model-memory-r4-help"
                            class="h-[var(--talos-touch-target)] w-full rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] bg-[var(--talos-input)] px-[var(--talos-space-control)] text-sm text-[var(--talos-text)] outline-none placeholder:text-[var(--talos-muted)] focus:border-[var(--talos-accent)]"
                            @keydown.enter.prevent="salvaDalCampo"
                        >
                    </label>
                    <button type="button" data-testid="talos-model-memory-r4-save" :disabled="salvando || !scelto" class="mt-auto h-[var(--talos-touch-target)] rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] px-[var(--talos-space-control)] text-sm font-medium text-[var(--talos-accent-text)] disabled:opacity-50" @click="salvaDalCampo">
                        {{ t('modelMemory.card.save') }}
                    </button>
                </div>
                <p id="talos-model-memory-r4-help" class="text-2xs text-[var(--talos-muted)]">{{ t('modelMemory.card.valueHelp') }}</p>
                <p v-if="rigaInUso" data-testid="talos-model-memory-r4-in-use" class="text-2xs text-[var(--talos-muted)]">{{ rigaInUso }}</p>
                <p
                    v-if="messaggio"
                    data-testid="talos-model-memory-r4-status"
                    :role="messaggio === 'modelMemory.card.saved' ? 'status' : 'alert'"
                    class="text-xs"
                    :class="messaggio === 'modelMemory.card.saved' ? 'text-[var(--talos-muted)]' : 'text-[var(--talos-warning)]'"
                >{{ t(messaggio) }}</p>
                <ul v-if="righeScritte.length" class="divide-y divide-[var(--talos-border)] border-y border-[var(--talos-border)]">
                    <li v-for="r in righeScritte" :key="r.id" data-model-memory-r4-written :data-model="r.id" class="flex min-w-0 items-center gap-[var(--talos-space-inline)] py-[var(--talos-space-inline)]">
                        <span class="min-w-0 flex-1 break-words text-xs text-[var(--talos-text)]">{{ r.testo }}</span>
                        <button type="button" :aria-label="`${t('modelMemory.card.remove')} · ${nomeDi(r.id)}`" :disabled="salvando" class="inline-flex size-[var(--talos-touch-target)] items-center justify-center rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] text-[var(--talos-muted)] disabled:opacity-50" @click="scrivi(r.id, null)">
                            <Trash2 class="size-[var(--talos-icon-size)]" aria-hidden="true" />
                        </button>
                    </li>
                </ul>
                <p v-else class="text-2xs text-[var(--talos-muted)]">{{ t('modelMemory.card.none') }}</p>
            </template>
        </div>
    </section>
</template>
