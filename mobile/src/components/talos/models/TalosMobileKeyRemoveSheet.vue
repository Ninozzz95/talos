<script setup lang="ts">
/** The second step before a provider key is deleted: same sheet and same two buttons as deleting a model. */
import TalosLmpSheet from '@/components/talos/models/TalosLmpSheet.vue'
import { useTalosI18n } from '@/i18n'
import './localModelsPage.css'

defineProps<{ provider: string }>()
const emit = defineEmits<{ close: [], confirm: [] }>()
const { t } = useTalosI18n()
</script>

<template>
    <TalosLmpSheet :label="t('models.provider18RemoveQ', { provider })" @close="emit('close')">
        <h3>{{ t('models.provider18RemoveQ', { provider }) }}</h3>
        <p>{{ t('models.provider18RemoveBody', { provider }) }}</p>
        <div class="lmp-btns">
            <button type="button" data-testid="talos-provider-key-remove-cancel" class="lmp-btn min-h-touch" @click="emit('close')">{{ t('localModelsPage.cancel') }}</button>
            <button type="button" data-testid="talos-provider-key-remove-confirm" class="lmp-btn lmp-dan lmp-fill min-h-touch" @click="emit('confirm')">{{ t('models.provider18Remove') }}</button>
        </div>
    </TalosLmpSheet>
</template>
