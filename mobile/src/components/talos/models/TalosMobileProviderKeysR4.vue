<script setup lang="ts">
/**
 * ⛔ Riga 281 (owner v3058): i fornitori del registro di r4 che la chat del telefono non ha (Groq, Mistral, xAI…) si usano nel Codice,
 * e senza una chiave nell'app il Codice non li offre (`profiliDelNucleoR4`). Qui la persona la mette: una riga per fornitore, con la
 * stessa grammatica delle righe sopra (intestazione che si apre, «Chiave salvata», casella, Salva, cestino) e il collegamento alla
 * pagina dove il fornitore la dà (`paginaChiavi` del registro). Le righe vengono dal registro, non da un elenco a mano.
 * La chiave va nell'archivio sicuro (`talos.provider.key.<id>`), lo stesso che il Codice spinge a r4 alla scelta del modello.
 */
import { onMounted, reactive, ref, watch } from 'vue'
import { BadgeCheck, ChevronDown, ExternalLink, Trash2 } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import { fornitoriSoloDelCodiceR4, nomeDelFornitoreR4 } from '@/lib/harness/r4/fornitoriR4'
import { clearProviderKey, hasProviderKey, setProviderKey } from '@/services/secureKeyStore'
import { openTalosLinkOnce } from '@/services/inAppBrowserService'
import { talosLocalModels, talosRefreshHuggingFaceToken } from '@/stores/localModels'

const { t, locale } = useTalosI18n()
const righe = fornitoriSoloDelCodiceR4(new Set(TALOS_MOBILE_PROVIDERS.map((p) => p.id)))
const salvata = reactive<Record<string, boolean>>({})
const bozze = reactive<Record<string, string>>({})
const aperta = reactive<Record<string, boolean>>({})
const occupato = ref<string | null>(null)
const errore = ref('')
// la voce «huggingface» è anche il token dei download dei modelli locali (`localModels.ts`): dopo Salva e cestino lo store la rilegge,
// e quando lo salva o lo toglie la scheda «Accesso Hugging Face» sulla stessa schermata la riga lo segue subito (lista 0.1.52 voce b)
const HF = 'huggingface'
async function rileggiTokenDeiDownload(id: string): Promise<void> {
    if (id === HF) await talosRefreshHuggingFaceToken()
}
watch(() => talosLocalModels.hasToken, (presente) => { salvata[HF] = presente })

function nome(id: string): string {
    return nomeDelFornitoreR4(id, locale.value) ?? id
}

onMounted(async () => {
    // un archivio che non risponde vale «nessuna chiave», come nel Codice (`fornitoriConChiaveR4`)
    await Promise.all(righe.map(async (f) => { salvata[f.app] = await hasProviderKey(f.app).catch(() => false) }))
})

async function esegui(id: string, azione: () => Promise<void>): Promise<void> {
    if (occupato.value) return
    occupato.value = id
    errore.value = ''
    try {
        await azione()
    } catch (causa) {
        errore.value = talosTranslatableErrorMessage(causa, t) ?? t('models.providerOperationFailed')
    } finally {
        occupato.value = null
    }
}

async function salva(id: string): Promise<void> {
    const chiave = bozze[id]?.trim() ?? ''
    if (!chiave) return
    await esegui(id, async () => {
        await setProviderKey(id, chiave)
        bozze[id] = ''
        salvata[id] = true
        await rileggiTokenDeiDownload(id)
    })
}

async function togli(id: string): Promise<void> {
    await esegui(id, async () => {
        await clearProviderKey(id)
        salvata[id] = false
        await rileggiTokenDeiDownload(id)
    })
}

function apriPagina(indirizzo: string | null): void {
    if (indirizzo) void openTalosLinkOnce(indirizzo, 'system_browser')
}
</script>

<template>
    <section data-testid="talos-provider-keys-r4" aria-labelledby="talos-provider-keys-r4-title" class="space-y-[var(--talos-space-control)]">
        <div>
            <h4 id="talos-provider-keys-r4-title" class="text-sm font-semibold text-[var(--talos-text)]">{{ $t('models.moreProvidersTitle') }}</h4>
            <p class="text-2xs text-[var(--talos-muted)]">{{ $t('models.moreProvidersHint') }}</p>
        </div>
        <p v-if="errore" role="alert" class="rounded-[var(--talos-radius-control)] border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-[var(--talos-space-control)] text-sm text-[var(--talos-text)]">
            {{ errore }}
        </p>
        <div
            v-for="f in righe"
            :key="f.app"
            data-provider-key-r4
            :data-provider="f.app"
            class="rounded-[var(--talos-radius-card)] border border-[var(--talos-border)] bg-[var(--talos-panel)]"
        >
            <button
                type="button"
                :aria-expanded="aperta[f.app] === true"
                :aria-controls="`provider-r4-${f.app}-body`"
                class="talos-pressable flex min-h-touch w-full min-w-0 items-center gap-[var(--talos-space-inline)] rounded-[var(--talos-radius-control)] p-[var(--talos-space-card)] text-left"
                @click="aperta[f.app] = aperta[f.app] !== true"
            >
                <TalosMobileProviderIcon :provider="f.app" class="size-[calc(var(--talos-icon-size)*1.75)] shrink-0" />
                <span class="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--talos-text)]">{{ nome(f.app) }}</span>
                <span v-if="salvata[f.app]" data-testid="key-present" class="inline-flex items-center gap-[var(--talos-space-inline)] text-2xs font-semibold text-[var(--talos-success)]">
                    <BadgeCheck class="size-[var(--talos-icon-size)]" aria-hidden="true" /> {{ $t('models.keySaved') }}
                </span>
                <ChevronDown class="size-[var(--talos-icon-size)] shrink-0 text-[var(--talos-muted)] transition-transform" :class="aperta[f.app] === true ? '' : '-rotate-90'" aria-hidden="true" />
            </button>
            <div v-show="aperta[f.app] === true" :id="`provider-r4-${f.app}-body`" class="px-[var(--talos-space-card)] pb-[var(--talos-space-card)]">
                <p v-if="f.app === HF" data-testid="talos-provider-key-hf-shared" class="mb-[var(--talos-space-inline)] text-2xs text-[var(--talos-muted)]">{{ $t('models.huggingFaceSharedToken') }}</p>
                <div class="flex gap-[var(--talos-space-inline)]">
                    <label class="min-w-0 flex-1">
                        <span class="sr-only">{{ $t('models.apiKey', { provider: nome(f.app) }) }}</span>
                        <input
                            v-model="bozze[f.app]"
                            type="password"
                            autocomplete="new-password"
                            :aria-label="$t('models.apiKey', { provider: nome(f.app) })"
                            :placeholder="salvata[f.app] ? $t('models.replacementKey') : $t('models.pasteApiKey')"
                            class="h-[var(--talos-touch-target)] w-full rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] bg-[var(--talos-input)] px-[var(--talos-space-control)] text-sm text-[var(--talos-text)] outline-none placeholder:text-[var(--talos-muted)] focus:border-[var(--talos-accent)]"
                        >
                    </label>
                    <button type="button" :aria-label="$t('models.saveKey', { provider: nome(f.app) })" :disabled="occupato === f.app || !bozze[f.app]?.trim()" class="h-[var(--talos-touch-target)] rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] px-[var(--talos-space-control)] text-sm font-medium text-[var(--talos-accent-text)] disabled:opacity-50" @click="salva(f.app)">
                        {{ $t('common.save') }}
                    </button>
                    <button v-if="salvata[f.app]" type="button" :aria-label="$t('models.removeKey', { provider: nome(f.app) })" :disabled="occupato === f.app" class="inline-flex size-[var(--talos-touch-target)] items-center justify-center rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] text-[var(--talos-muted)] disabled:opacity-50" @click="togli(f.app)">
                        <Trash2 class="size-[var(--talos-icon-size)]" aria-hidden="true" />
                    </button>
                </div>
                <button
                    v-if="f.paginaChiavi"
                    type="button"
                    :data-testid="`talos-provider-key-page-${f.app}`"
                    :aria-label="$t('models.getKeyFor', { provider: nome(f.app) })"
                    class="talos-pressable mt-[var(--talos-space-inline)] inline-flex min-h-touch items-center gap-[var(--talos-space-inline)] rounded-[var(--talos-radius-control)] px-[var(--talos-space-inline)] text-xs font-medium text-[var(--talos-accent)]"
                    @click="apriPagina(f.paginaChiavi)"
                >
                    <ExternalLink class="size-[var(--talos-icon-size)]" aria-hidden="true" /> {{ $t('models.getKey') }}
                </button>
            </div>
        </div>
    </section>
</template>
