<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { ChevronDown, Search } from '@lucide/vue'
import TalosMobileCatalogProfileRow from '@/components/talos/models/TalosMobileCatalogProfileRow.vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import { nomeAScermoDelFornitore } from '@/lib/harness/r4/fornitoriR4'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import {
    talosInitialModelLimit,
    talosNextModelLimit,
    talosVisibleModelProfiles,
} from '@/lib/models/progressiveModelList'
import { useChatController } from '@/stores/chatController'
import './modelHub.css'

const controller = useChatController()
const { t, locale } = useTalosI18n()
const search = ref('')
const providerFilter = ref('')
const visibleLimit = ref(talosInitialModelLimit())
const busyProfile = ref<string | null>(null)
const error = ref<{ id: string, message: string } | null>(null)
/*
 * CATALOGO-FILTRO-01 (13/10/2026): il filtro offre i fornitori con una riga nelle impostazioni E quelli che hanno modelli in
 * elenco senza una riga loro (il piano ChatGPT, che si collega dentro OpenAI; il motore locale). Prima i loro modelli
 * comparivano ma non si potevano filtrare.
 */
const providerItems = computed(() => {
    const conModelli = new Set(controller.profiles.value.map((profile) => profile.provider))
    const dellApp = TALOS_MOBILE_PROVIDERS
        .filter((provider) => provider.id !== 'unknown' && (provider.configurable || conModelli.has(provider.id)))
        .map((provider) => provider.id)
    // più quelli che la chat raggiunge col motore dell'app (`nucleoNellaChat.ts`), che la lista dell'app non ha
    return [...new Set([...dellApp, ...conModelli])]
        .filter((id) => id !== 'unknown')
        .map((id) => ({ value: id, label: nomeAScermoDelFornitore(id, t, locale.value) }))
})

const filteredProfiles = computed(() => {
    const needle = search.value.trim().toLocaleLowerCase()
    return controller.profiles.value.filter((profile) => {
        if (providerFilter.value && profile.provider !== providerFilter.value) return false
        if (!needle) return true
        return [profile.display_name, profile.model, profile.provider]
            .some((value) => value.toLocaleLowerCase().includes(needle))
    })
})

const visibleProfiles = computed(() => talosVisibleModelProfiles(filteredProfiles.value, visibleLimit.value))
const canLoadMore = computed(() => visibleProfiles.value.length < filteredProfiles.value.length)

const countLabel = computed(() => {
    if (!controller.profiliCaricati.value) return t('models.hub18Pending')
    const total = controller.profiles.value.length
    const shown = visibleProfiles.value.length
    const matches = filteredProfiles.value.length
    const count = total === 1 ? t('models.hub18CountOne', { shown }) : t('models.hub18Count', { shown, total })
    if (matches === total) return count
    return count + ' · ' + (matches === 1 ? t('models.hub18Match') : t('models.hub18Matches', { count: matches }))
})

const errorOutsideList = computed(() => error.value && !visibleProfiles.value.some(row => row.id === error.value?.id))

watch([search, providerFilter], () => {
    visibleLimit.value = talosInitialModelLimit()
})

function loadMore(): void {
    visibleLimit.value = talosNextModelLimit(visibleLimit.value, filteredProfiles.value.length)
}

async function run(profileId: string, action: () => Promise<unknown>): Promise<void> {
    if (busyProfile.value) return
    busyProfile.value = profileId
    error.value = null
    try {
        await action()
    } catch (cause) {
        error.value = {
            id: profileId,
            message: talosTranslatableErrorMessage(cause, t)
                ?? (cause instanceof Error ? cause.message : t('models.operationFailed')),
        }
    } finally {
        busyProfile.value = null
    }
}

async function saveDisplayName(profileId: string, displayName: string): Promise<void> {
    await run(profileId, () => controller.setModelDisplayName(profileId, displayName))
}
</script>

<template>
    <div class="model-catalog">
        <div class="model-catalog-filters">
            <label class="model-hub-field">
                <span>{{ t('models.searchModels') }}</span>
                <input
                    v-model="search"
                    type="search"
                    autocomplete="off"
                    :aria-label="t('models.searchCatalog')"
                    data-testid="talos-model-catalog-search"
                />
            </label>
            <div class="model-hub-field">
                <span>{{ t('models.hub18Filter') }}</span>
                <TalosThemedSelect
                    v-model="providerFilter"
                    :items="providerItems"
                    :aria-label="t('models.filterProvider')"
                    :none-label="t('models.allProviders')"
                    content-class="model-hub-options"
                />
            </div>
        </div>

        <p data-testid="talos-model-catalog-count" role="status">{{ countLabel }}</p>
        <p v-if="errorOutsideList" role="alert">{{ error?.message }}</p>

        <div v-if="visibleProfiles.length" class="model-catalog-grid">
            <div v-for="profile in visibleProfiles" :key="profile.id" class="model-catalog-cell">
                <TalosMobileCatalogProfileRow
                    :profile="profile"
                    :selected="controller.selectedModelId.value === profile.id"
                    :busy="busyProfile === profile.id"
                    @select="(profileId) => run(profileId, () => controller.selectModel(profileId))"
                    @toggle-visibility="(profileId, visible) => run(profileId, () => controller.setModelVisibility(profileId, visible))"
                    @probe="(profileId) => run(profileId, () => controller.probeModel(profileId))"
                    @save-display-name="saveDisplayName"
                />
                <p v-if="error?.id === profile.id" role="alert">{{ error.message }}</p>
            </div>
        </div>
        <div v-else data-testid="talos-model-catalog-empty" class="model-catalog-empty">
            <Search aria-hidden="true" />
            <p>{{ t(!controller.profiliCaricati.value ? 'models.hub18Pending' : controller.profiles.value.length ? 'models.hub18NoMatches' : 'models.configureToBegin') }}</p>
        </div>
        <button
            v-if="canLoadMore"
            type="button"
            data-testid="talos-model-catalog-load-more"
            class="talos-pressable model-hub-action"
            @click="loadMore"
        >
            <ChevronDown aria-hidden="true" />{{ t('common.loadMore') }}
        </button>
    </div>
</template>
