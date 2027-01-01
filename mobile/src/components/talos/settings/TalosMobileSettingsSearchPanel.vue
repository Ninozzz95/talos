<script setup lang="ts">
import { computed } from 'vue'
import { ShieldCheck } from '@lucide/vue'
import TalosMobileSearchSourcePanel from './TalosMobileSearchSourcePanel.vue'
import { useSettingsStore } from '@/stores/settings'
import { useTalosI18n } from '@/i18n'

const settings = useSettingsStore()
const { t } = useTalosI18n()
// Show the effective permission here. Agent tools remains its only editor.
const outbound = computed(() => settings.effectiveToolPermissions().outbound)
</script>

<template>
    <section data-testid="talos-settings-search">
        <TalosMobileSearchSourcePanel>
            <section class="intel-card" data-testid="talos-search-permission-pointer">
                <h3 class="intel-title">
                    <ShieldCheck aria-hidden="true" />
                    <span>{{ t('search.permissionTitle') }}</span>
                </h3>
                <p class="intel-hint">
                    <strong>{{ t(`search.permissionState.${outbound}`) }}</strong> ·
                    {{ t(`search.permissionHint.${outbound}`) }}
                </p>
                <p class="intel-hint">
                    {{ t('search.permissionWhere', { section: t('settingsCenter.tabs.agent_tools.label') }) }}
                </p>
            </section>
        </TalosMobileSearchSourcePanel>
    </section>
</template>
