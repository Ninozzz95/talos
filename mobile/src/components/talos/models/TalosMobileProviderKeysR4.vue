<script setup lang="ts">
/**
 * La scheda di un fornitore del registro che la chat del telefono non ha (Groq, Mistral, xAI…): stessa grammatica delle altre schede
 * dell'elenco (marchio, intestazione che si apre, «Chiave salvata», casella, Salva, cestino) e il collegamento alla pagina dove il
 * fornitore dà la chiave (`paginaChiavi` del registro). Riga 281 (owner v3058): senza una chiave nell'app il Codice non lo offre
 * (`profiliDelNucleoR4`). Owner 31/12/2026: con la chiave lo usa anche la chat (`nucleoNellaChat.ts`), e l'intestazione dice quanti
 * modelli ha, come le altre schede; «Lo usa solo il Codice» resta dove la chat non può arrivarci (l'app senza il nucleo, o col nucleo
 * che non ha i giri della chat: `NUCLEO_CON_LA_CHAT`).
 * La chiave va nell'archivio sicuro (`talos.provider.key.<id>`), lo stesso che il Codice spinge a r4 alla scelta del modello.
 * Chi non vuole una chiave (piano ChatGPT, modelli sul telefono, LM Studio) riempie `stato` e `corpo` da fuori.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { BadgeCheck, Check, ChevronDown, CircleAlert, ExternalLink, Trash2 } from '@lucide/vue'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'
import TalosMobileKeyRemoveSheet from '@/components/talos/models/TalosMobileKeyRemoveSheet.vue'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { nomeDelFornitoreR4, NUCLEO_CON_LA_CHAT, type FornitoreDelTelefonoR4 } from '@/lib/harness/r4/fornitoriR4'
import { hasProviderKey } from '@/services/secureKeyStore'
import { openTalosLinkOnce } from '@/services/inAppBrowserService'
import { useChatController, type ProviderCatalogState } from '@/stores/chatController'
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { talosLocalModels, talosRefreshHuggingFaceToken } from '@/stores/localModels'

const props = defineProps<{ fornitore: FornitoreDelTelefonoR4 }>()
const aperta = defineModel<boolean>('aperta', { default: false })
/** La chiave c'è o non c'è: l'elenco mette in alto chi è già configurato. */
const emit = defineEmits<{ stato: [salvata: boolean] }>()

const { t, locale } = useTalosI18n()
const id = props.fornitore.app
const controller = useChatController()
/** Il fornitore nella chat: c'è solo con la chiave e col nucleo nell'app. */
const catalogo = computed(() => (controller.catalogs as Readonly<Record<string, ProviderCatalogState | undefined>>)[id])
const modelli = computed(() => {
    const { status, models } = catalogo.value ?? { status: 'idle', models: [] }
    if (status === 'loading') return t('models.discovering')
    if (status === 'error') return t('models.discoveryFailed')
    return models.length === 1 ? t('models.availableOne') : t('models.availableMany', { count: models.length })
})
const salvata = ref(false)
const bozza = ref('')
const occupato = ref(false)
const errore = ref<string | null>(null)
const nome = computed(() => nomeDelFornitoreR4(id, locale.value) ?? id)
watch(salvata, (presente) => { emit('stato', presente) })

// la voce «huggingface» è anche il token dei download dei modelli locali (`localModels.ts`): dopo Salva e cestino lo store la rilegge,
// e quando lo salva o lo toglie la scheda «Accesso Hugging Face» sulla stessa schermata la riga lo segue subito (lista 0.1.52 voce b)
const condivisa = id === 'huggingface'
async function rileggiTokenDeiDownload(): Promise<void> {
    if (condivisa) await talosRefreshHuggingFaceToken()
}
if (condivisa) watch(() => talosLocalModels.hasToken, (presente) => {
    salvata.value = presente
    // salvata o tolta dalla scheda dei download: la chat rilegge l'archivio. Mai `removeKey` da qui: un archivio che non risponde
    // direbbe «nessun token» e cancellerebbe una chiave buona
    if (presente !== Boolean(catalogo.value)) void controller.refreshSecrets().catch(() => null)
})

onMounted(async () => {
    // un archivio che non risponde vale «nessuna chiave», come nel Codice (`fornitoriConChiaveR4`)
    if (props.fornitore.chiave) salvata.value = await hasProviderKey(id).catch(() => false)
})

async function esegui(azione: () => Promise<void>): Promise<void> {
    if (occupato.value) return
    occupato.value = true
    errore.value = null
    try {
        await azione()
    } catch (causa) {
        errore.value = talosTranslatableErrorMessage(causa, t) ?? t('models.providerOperationFailed')
    } finally {
        occupato.value = false
    }
}

async function salva(): Promise<void> {
    const chiave = bozza.value.trim()
    if (!chiave) return
    await esegui(async () => {
        await controller.saveKey(id as TalosMobileProviderId, chiave, () => {
            bozza.value = ''
            salvata.value = true
        }).catch((causa: unknown) => {
            // la chiave è salva: se è l'elenco dei modelli a non arrivare, lo dice la riga del catalogo, con «Riprova»
            if (!salvata.value || !catalogo.value?.error) throw causa
        })
        await rileggiTokenDeiDownload()
    })
}

/** L'errore resta scritto nel catalogo: qui non c'è altro da dire. */
const riprova = (): Promise<void> => esegui(async () => {
    await controller.refreshProvider(id as TalosMobileProviderId).catch(() => null)
})

const daTogliere = ref(false)
async function togli(): Promise<void> {
    daTogliere.value = false
    await esegui(async () => {
        await controller.removeKey(id as TalosMobileProviderId)
        salvata.value = false
        await rileggiTokenDeiDownload()
    })
}

function apriPagina(): void {
    if (props.fornitore.paginaChiavi) void openTalosLinkOnce(props.fornitore.paginaChiavi, 'system_browser')
}
</script>

<template>
    <section
        :data-provider-key-r4="fornitore.chiave ? '' : undefined"
        :data-provider="id"
        :aria-labelledby="`provider-r4-${id}-title`"
        class="provider-card"
    >
        <button
            type="button"
            :aria-expanded="aperta"
            :aria-controls="`provider-r4-${id}-body`"
            class="talos-pressable provider-toggle"
            @click="aperta = !aperta"
        >
            <TalosMobileProviderIcon :provider="id" aria-hidden="true" class="provider-mark" />
            <span class="provider-heading">
                <strong :id="`provider-r4-${id}-title`">{{ nome }}</strong>
                <template v-if="fornitore.chiave">
                    <span v-if="salvata" data-testid="key-present" class="provider-hint provider-ready">
                        <BadgeCheck aria-hidden="true" /> {{ t('models.keySaved') }}
                    </span>
                    <span v-else class="provider-hint">{{ t('models.provider18NoKey') }}</span>
                    <span v-if="salvata || !NUCLEO_CON_LA_CHAT" :data-testid="`talos-provider-models-${id}`" class="provider-hint">
                        {{ catalogo ? modelli : t('models.provider18CodeOnly') }}
                    </span>
                </template>
                <slot v-else name="stato" />
            </span>
            <ChevronDown class="provider-chevron" aria-hidden="true" />
        </button>
        <div v-show="aperta" :id="`provider-r4-${id}-body`" class="provider-body">
            <template v-if="fornitore.chiave">
                <label class="provider-field">
                    <span>{{ condivisa ? t('models.huggingFaceAccessInput') : t('models.apiKey', { provider: nome }) }}</span>
                    <span v-if="condivisa" data-testid="talos-provider-key-hf-shared" class="provider-hint">{{ t('models.huggingFaceSharedToken') }}</span>
                    <input
                        v-model="bozza"
                        type="password"
                        autocomplete="new-password"
                        autocapitalize="none"
                        spellcheck="false"
                        :aria-label="t('models.apiKey', { provider: nome })"
                        :aria-describedby="errore ? `provider-r4-${id}-error` : undefined"
                        :placeholder="salvata ? t('models.replacementKey') : t('models.pasteApiKey')"
                    >
                </label>
                <div class="provider-actions">
                    <button
                        type="button"
                        :aria-label="t('models.saveKey', { provider: nome })"
                        :disabled="occupato || !bozza.trim()"
                        class="provider-action provider-primary"
                        @click="salva"
                    >
                        <Check aria-hidden="true" /> {{ t('models.provider18Key') }}
                    </button>
                    <button
                        v-if="salvata"
                        type="button"
                        :aria-label="t('models.removeKey', { provider: nome })"
                        :disabled="occupato"
                        class="provider-action provider-remove"
                        @click="daTogliere = true"
                    >
                        <Trash2 aria-hidden="true" /> {{ t('models.provider18Remove') }}
                    </button>
                </div>
                <button
                    v-if="fornitore.paginaChiavi"
                    type="button"
                    :data-testid="`talos-provider-key-page-${id}`"
                    :aria-label="t('models.getKeyFor', { provider: nome })"
                    class="talos-pressable provider-action provider-link"
                    @click="apriPagina"
                >
                    <ExternalLink aria-hidden="true" /> {{ t('models.getKey') }}
                </button>
            </template>
            <slot v-else name="corpo" />
        </div>
        <div v-if="catalogo?.error" role="status" class="provider-result provider-error">
            <CircleAlert aria-hidden="true" /><span>{{ catalogo.error }}</span>
            <button type="button" :data-testid="`talos-provider-retry-${id}`" :disabled="occupato" class="provider-action" @click="riprova">
                {{ t('common.retry') }}
            </button>
        </div>
        <p v-if="errore" :id="`provider-r4-${id}-error`" role="alert" class="provider-result provider-error">
            <CircleAlert aria-hidden="true" /><span>{{ errore }}</span>
        </p>
        <TalosMobileKeyRemoveSheet v-if="daTogliere" :provider="nome" @close="daTogliere = false" @confirm="togli" />
    </section>
</template>
