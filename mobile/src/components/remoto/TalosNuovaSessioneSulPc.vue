<script setup lang="ts">
/**
 * Una sessione nuova sul PC, nella cartella scelta. Estratto così com'era dal dettaglio del computer (`ComputerItemScreen.vue`,
 * R-M4 Q2, owner 20/10/2026 «Sì, fra le cartelle ammesse») quando il mockup remoto approvato il 23/10 (tavole 2-3) ha tolto le
 * sessioni dalle Impostazioni del PC: ora si apre dal pulsante in basso della lista del Codice filtrata su quel PC. Con la tavola 4
 * (cartelle recenti e consenso del PC) cambierà questo componente, non chi lo apre.
 * Le cartelle sono quelle che il PC apre al dispositivo (`projects.list`: id e nome, mai il percorso). Preselezionata quella della
 * sessione più recente del PC (`progetto`), se c'è. «Apri la sessione» porta al Codice del PC con la cartella: il primo messaggio
 * crea la sessione lì.
 */
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Check, Folder, Loader2, LockKeyhole, RefreshCw, WifiOff } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import { ATTESA_CONTROLLO_MS, useComputerRemoti, type CartellaDelPc } from '@/lib/remoto/computerRemoti'
import { fraseErroreRemoto } from '@/lib/remoto/frasiRemoto'

const props = defineProps<{ pcId: string, nome: string, progettoRecente: string | null }>()
const emit = defineEmits<{ chiudi: [] }>()

const { t, tTesto } = useTalosI18n()
const router = useRouter()
const remoti = useComputerRemoti()

const contenuto = ref<HTMLDivElement | null>(null)
const cartelle = ref<CartellaDelPc[] | null>(null)
const cartellaScelta = ref<string | null>(null)
const errore = ref<string | null>(null)

/** ⛔ RA-12 (revisione avversariale R-M4, 21/10/2026): `cartelle()` apre il ponte senza tetto; qui lo stesso tetto della schermata. */
async function entroIlTetto<T>(lavoro: Promise<T>): Promise<T | { ok: false, code: 'TIMEOUT' }> {
    let tetto: ReturnType<typeof setTimeout> | undefined
    const scaduto = new Promise<{ ok: false, code: 'TIMEOUT' }>((fatto) => {
        tetto = setTimeout(() => fatto({ ok: false, code: 'TIMEOUT' }), ATTESA_CONTROLLO_MS)
    })
    try {
        return await Promise.race([lavoro, scaduto])
    } finally {
        clearTimeout(tetto)
    }
}
const fraseDelGuasto = (code: string) => (code === 'TIMEOUT' ? 'computer.errors.timeout' : fraseErroreRemoto(code) ?? 'computer.errors.unreachable')

async function leggi(): Promise<void> {
    if (!remoti) return
    errore.value = null
    cartelle.value = null
    cartellaScelta.value = null
    const esito = await entroIlTetto(remoti.cartelle(props.pcId))
    if (!esito.ok) {
        errore.value = fraseDelGuasto(esito.code)
        return
    }
    cartelle.value = esito.cartelle
    // una cartella bloccata non si sceglie, nemmeno se la sessione più recente era lì; con due cartelle omonime sceglie la persona
    const recenti = esito.cartelle.filter((c) => !c.bloccata && c.nome === props.progettoRecente)
    cartellaScelta.value = recenti.length === 1 ? recenti[0]!.id : null
}
onMounted(leggi)

// Il pulsante di aggiornamento scompare durante la lettura. Non sottrarre il fuoco a chi è passato ad Annulla.
async function aggiorna(): Promise<void> {
    const avevaFuoco = contenuto.value?.contains(document.activeElement)
    await leggi()
    await nextTick()
    if (avevaFuoco && document.activeElement === document.body) {
        contenuto.value?.querySelector<HTMLButtonElement>('button[role="radio"][tabindex="0"], button:not([role])')?.focus()
    }
}

/** La prima riga che si può scegliere: è lei a prendere il fuoco quando non c'è ancora una scelta. */
const primaLibera = computed(() => cartelle.value?.find((c) => !c.bloccata)?.id ?? null)

const tutteBloccate = computed(() => Boolean(cartelle.value?.length) && !primaLibera.value)
// Il riepilogo identifica il progetto per nome. Due omonime non identificano la cartella usata.
const recente = computed(() => {
    const candidate = cartelle.value?.filter((c) => c.nome === props.progettoRecente)
    return candidate?.length === 1 ? candidate[0]?.id : null
})

function apri(): void {
    if (!cartellaScelta.value) return
    void router.push({ name: 'computer-codice', params: { pcId: props.pcId }, query: { cartella: cartellaScelta.value } })
    emit('chiudi')
}

/** Il gruppo cambia selezione senza aprire la bozza. Solo i pulsanti liberi sono raggiungibili. */
async function frecce(evento: KeyboardEvent): Promise<void> {
    if (evento.ctrlKey || evento.altKey || evento.metaKey) return
    const tasto = evento.key
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(tasto)) return
    const righe = Array.from((evento.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button[role="radio"]'))
    const i = righe.findIndex((riga) => riga === evento.target)
    if (i < 0) return
    evento.preventDefault()
    evento.stopPropagation()
    const passo = tasto === 'ArrowDown' || tasto === 'ArrowRight' ? 1 : -1
    const indice = tasto === 'Home' ? 0 : tasto === 'End' ? righe.length - 1 : (i + passo + righe.length) % righe.length
    const prossima = righe[indice]
    if (!prossima) return
    prossima.click()
    await nextTick()
    prossima.focus()
}
</script>

<template>
    <TalosMobileConfirmDialog :title="tTesto('harness.newSessionOn', { name: nome })" @close="emit('chiudi')">
        <div ref="contenuto" data-testid="talos-computer-new-session-sheet" class="talos-cartelle min-w-0">
            <p v-if="errore" role="alert" class="flex items-start gap-2 text-sm text-[var(--talos-text)]">
                <WifiOff class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{{ t(errore) }}</span>
            </p>
            <p v-else-if="cartelle === null" role="status" class="flex items-center gap-2 text-sm text-[var(--talos-muted)]">
                <Loader2 class="size-4 shrink-0 text-[var(--talos-accent)] animate-spin" aria-hidden="true" />{{ t('computer.checking') }}
            </p>
            <p v-else-if="!cartelle.length" role="status" class="text-sm leading-relaxed text-[var(--talos-muted)]">{{ t('computer.noFolders') }}</p>
            <template v-else>
                <h3 id="talos-computer-folders-title" class="text-sm font-medium text-[var(--talos-muted)]">{{ t('computer.folders') }}</h3>
                <div role="radiogroup" aria-labelledby="talos-computer-folders-title" class="mt-2 flex flex-col gap-1.5" @keydown="frecce">
                    <template v-for="c in cartelle" :key="c.id">
                        <!-- Cartelle bloccate (owner 27/10/2026, contratto rev.1): si vede perché la persona la ritrovi, ma non si sceglie: nessun radio -->
                        <div
                            v-if="c.bloccata"
                            aria-disabled="true"
                            data-testid="talos-computer-folder-blocked"
                            class="talos-cartella min-h-touch text-[var(--talos-muted)]"
                        >
                            <LockKeyhole class="size-5 shrink-0" aria-hidden="true" />
                            <span class="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
                                <span class="line-clamp-2 font-medium" :title="c.dettaglio ? `${c.nome} · ${c.dettaglio}` : c.nome">{{ c.nome }} <span v-if="c.dettaglio">· {{ c.dettaglio }}</span></span>
                                <span class="text-xs leading-relaxed">{{ t('computer.consent.blocked') }}</span>
                            </span>
                        </div>
                        <button
                            v-else
                            type="button"
                            role="radio"
                            data-testid="talos-computer-folder"
                            :aria-checked="cartellaScelta === c.id ? 'true' : 'false'"
                            :tabindex="cartellaScelta === c.id || (!cartellaScelta && c.id === primaLibera) ? 0 : -1"
                            class="talos-cartella talos-pressable min-h-touch text-[var(--talos-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--talos-ring)]"
                            @click="cartellaScelta = c.id"
                        >
                            <Folder class="size-5 shrink-0" aria-hidden="true" />
                            <span class="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
                                <span class="line-clamp-2 font-semibold" :title="c.dettaglio ? `${c.nome} · ${c.dettaglio}` : c.nome">{{ c.nome }} <span v-if="c.dettaglio" class="font-normal text-[var(--talos-muted)]">· {{ c.dettaglio }}</span></span>
                                <span v-if="!c.consentita" data-testid="talos-computer-folder-first-time" class="text-xs leading-relaxed text-[var(--talos-muted)]">{{ t('computer.consent.firstTime') }}</span>
                                <span v-else class="text-xs leading-relaxed text-[var(--talos-muted)]">{{ t(c.id === recente ? 'computer.recentFolder' : 'computer.folderAllowed') }}</span>
                            </span>
                            <span class="talos-cartella-segno" aria-hidden="true">
                                <Check v-if="cartellaScelta === c.id" class="size-3.5" />
                            </span>
                        </button>
                    </template>
                </div>
                <p v-if="tutteBloccate" role="status" class="mt-3 text-sm text-[var(--talos-muted)]">{{ t('computer.foldersBlocked') }}</p>
            </template>
            <Button
                v-if="errore || (cartelle && (!cartelle.length || tutteBloccate))"
                type="button"
                variant="outline"
                data-testid="talos-computer-folders-retry"
                class="talos-pressable mt-[var(--talos-space-inline)] min-h-touch"
                @click="aggiorna"
            >
                <RefreshCw class="size-4" aria-hidden="true" />{{ t(errore ? 'computer.retry' : 'chat.refresh') }}
            </Button>
        </div>
        <template #footer>
            <Button type="button" variant="ghost" data-testid="talos-computer-folders-cancel" class="min-h-touch" @click="emit('chiudi')">{{ t('common.cancel') }}</Button>
            <Button
                v-if="cartelle?.length && !tutteBloccate"
                type="button"
                data-testid="talos-computer-open-session"
                class="min-h-touch"
                :disabled="!cartellaScelta"
                @click="apri()"
            >
                {{ t('computer.openDraft') }}<ArrowRight class="size-4" aria-hidden="true" />
            </Button>
        </template>
    </TalosMobileConfirmDialog>
</template>

<style scoped>
.talos-cartelle {
    container: cartelle / inline-size;
}
.talos-cartella {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 0.75rem;
    padding: 0.75rem;
    font-size: calc(0.875rem * var(--talos-ui-scale, 1));
    text-align: start;
    border-radius: var(--talos-radius-control);
    border: 1px solid var(--talos-border);
    background-color: var(--talos-panel);
}
.talos-cartella[aria-checked="true"] {
    border-color: var(--talos-accent);
    background-color: color-mix(in srgb, var(--talos-accent) 10%, var(--talos-panel));
}
.talos-cartella-segno {
    display: grid;
    place-items: center;
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 50%;
    border: 1px solid var(--talos-muted);
}
[aria-checked="true"] .talos-cartella-segno {
    color: var(--talos-accent-text);
    border-color: var(--talos-accent);
    background-color: var(--talos-accent);
}
@container cartelle (max-width: 16rem) {
    .talos-cartella {
        gap: 0.5rem;
        padding-inline: 0.5rem;
    }
}
</style>
