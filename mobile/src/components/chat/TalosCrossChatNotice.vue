<script setup lang="ts">
defineProps<{
    count: number
    currentFile?: boolean
}>()
</script>

<template>
    <p
        v-if="count > 0"
        id="talos-cross-chat-consequence"
        data-testid="cross-chat-consequence"
        class="my-2 rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel-soft)] px-3 py-2 text-sm leading-snug text-[var(--talos-text)] wrap-anywhere"
    >
        {{ count > 1
            ? $t('chat.crossChatClose.many', { count })
            : $t(currentFile ? 'chat.crossChatClose.thisFile' : 'chat.crossChatClose.otherFile') }}
    </p>
</template>
