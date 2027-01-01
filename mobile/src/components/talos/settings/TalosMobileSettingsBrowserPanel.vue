<script setup lang="ts">
import { computed } from 'vue'
import { useTalosI18n } from '@/i18n'
import { CircleAlert, ExternalLink, Globe, ShieldCheck } from '@lucide/vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import type { TalosBrowserHmiMode } from '@/lib/talosBrowserHmiPolicy'
import type { TalosMobileBrowserPresentation } from '@/lib/browser/browserContracts'
import { useSettingsStore } from '@/stores/settings'

withDefaults(defineProps<{
    developmentMode?: boolean
}>(), {
    developmentMode: false,
})

const settings = useSettingsStore()
const { t } = useTalosI18n()
const policySummary = computed(() => ({
    read_only: t('browser.readOnlySummary'),
    confirm_sensitive: t('browser.sensitiveSummary'),
    confirm_every_interaction: t('browser.everyActionSummary'),
})[settings.state.browser.hmi_mode])
const policyItems = computed(() => [
    { value: 'read_only', label: t('browser.readOnly') },
    { value: 'confirm_sensitive', label: t('browser.confirmSensitive') },
    { value: 'confirm_every_interaction', label: t('browser.confirmEveryInteraction') },
])
const presentationItems = computed(() => [
    { value: 'isolated_webview', label: t('browser.isolatedBrowser') },
    { value: 'system_browser', label: t('browser.systemBrowser') },
])

function setPolicy(value: string): void {
    if (!['read_only', 'confirm_sensitive', 'confirm_every_interaction'].includes(value)) return
    void settings.setBrowserPreferences({ hmi_mode: value as TalosBrowserHmiMode })
}

function setPresentation(value: string): void {
    if (value !== 'isolated_webview' && value !== 'system_browser') return
    void settings.setBrowserPreferences({ presentation: value as TalosMobileBrowserPresentation })
}

function setBoolean(
    key: 'suggest_for_urls' | 'developer_untrusted_evidence',
    enabled: boolean,
): void {
    void settings.setBrowserPreferences({ [key]: enabled })
}
</script>

<template>
    <div class="browser-settings" data-testid="talos-mobile-browser-settings">
        <header class="browser-intro">
            <Globe aria-hidden="true" />
            <h3>{{ t('browser.preferencesHeading') }}</h3>
            <p>{{ t('browser.preferencesIntro') }}</p>
        </header>
        <section class="browser-prefs" :aria-label="t('browser.behavior')">
            <div class="browser-choice">
                <span><ShieldCheck aria-hidden="true" />{{ t('browser.interactionPolicy') }}</span>
                <TalosThemedSelect
                    class="mt-2"
                    :model-value="settings.state.browser.hmi_mode"
                    :items="policyItems"
                    :aria-label="t('browser.interactionPolicyAria')"
                    @update:model-value="setPolicy"
                />
            </div>
            <div class="browser-choice">
                <span><ExternalLink aria-hidden="true" />{{ t('browser.openLinksIn') }}</span>
                <TalosThemedSelect
                    class="mt-2"
                    :model-value="settings.state.browser.presentation"
                    :items="presentationItems"
                    :aria-label="t('browser.openLinksInAria')"
                    @update:model-value="setPresentation"
                />
            </div>
        </section>

        <div class="browser-note">
            <p role="status">{{ policySummary }}</p>
            <p>{{ t('browser.requiredChecks') }}</p>
        </div>

        <!-- «Suggerisci Naviga per i link» e' uscito il 12/09: la pillola del link nel compositore
             non c'e' piu' (owner: «via ricerca web dalla chat»), quindi l'interruttore non deciderebbe
             niente. La chiave suggest_for_urls resta nel contratto per compatibilita'. -->
        <div v-if="developmentMode" class="flex min-h-14 items-start justify-between gap-3 border-t border-[var(--talos-border)] py-3">
            <span>
                <span class="block text-sm font-semibold text-[var(--talos-text)]">{{ t('browser.untrustedBrowserEvidence') }}</span>
                <span class="mt-1 block text-xs leading-5 text-[var(--talos-muted)]">{{ t('browser.untrustedBrowserEvidenceBody') }}</span>
            </span>
            <TalosThemedSwitch
                class="mt-1"
                :aria-label="t('browser.showUntrustedBrowserEvidence')"
                :model-value="settings.state.browser.developer_untrusted_evidence"
                @update:model-value="setBoolean('developer_untrusted_evidence', $event)"
                @click.stop
            />
        </div>

        <section class="border-t border-[var(--talos-border)] pt-4" :aria-label="t('browser.trustedNodeStatus')">
            <div class="flex items-start gap-3 rounded-md border border-[var(--talos-warning-border)] bg-[var(--talos-warning-soft)] p-3">
                <CircleAlert class="mt-0.5 size-4 shrink-0 text-[var(--talos-warning)]" aria-hidden="true" />
                <div class="min-w-0">
                    <p class="text-sm font-semibold text-[var(--talos-text)]">{{ t('browser.trustedNodeNotPaired') }}</p>
                    <p class="mt-1 text-xs leading-5 text-[var(--talos-muted)]">
                        {{ t('browser.trustedNodeNotPairedBody') }}
                    </p>
                </div>
            </div>
            <p class="mt-3 flex items-center gap-2 text-xs leading-5 text-[var(--talos-muted)]">
                <ExternalLink class="size-3.5 shrink-0" aria-hidden="true" />
                {{ t('browser.secretsNeverStored') }}
            </p>
        </section>
    </div>
</template>

<style scoped>
.browser-settings {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.125rem;
    width: min(100%, 44rem);
    margin-inline: auto;
    overflow-wrap: anywhere;
    color: var(--talos-text);
}
.browser-intro { max-width: 40ch; margin: 0.75rem auto; text-align: center; text-wrap: pretty; }
.browser-intro svg {
    margin: 0 auto 0.75rem;
    width: 3.125rem;
    height: 3.125rem;
    padding: 0.75rem;
    background: var(--talos-accent-soft);
    color: var(--talos-text);
    border-radius: 1rem;
}
.browser-intro h3 { font-weight: 650; font-size: calc(1.1875rem * var(--talos-ui-scale, 1)); letter-spacing: -0.02em; }
.browser-intro p, .browser-note { color: var(--talos-muted); line-height: 1.5; font-size: var(--text-sm); }
.browser-intro p, .browser-note p + p { margin-top: 0.375rem; }
.browser-note [role="status"] { color: var(--talos-text); font-weight: 550; }
.browser-prefs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 1rem; }
.browser-choice { display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
.browser-choice > span { display: flex; align-items: center; gap: 0.625rem; font-size: var(--text-sm); font-weight: 550; }
.browser-choice svg { width: 1.125rem; height: 1.125rem; color: var(--talos-text); flex: none; }
.browser-choice :deep([role="combobox"]) { min-height: max(48px, var(--talos-touch-target, 3rem)); border-radius: 0.875rem; }
.browser-choice :deep([role="combobox"] > span:first-child) { display: block; overflow: visible; text-wrap: wrap; }
@media (max-height: 450px) {
    .browser-intro { margin-block: 0; }
    .browser-intro svg { display: none; }
}
</style>
