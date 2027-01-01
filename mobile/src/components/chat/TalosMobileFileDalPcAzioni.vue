<script setup lang="ts">
/**
 * ⛔ Owner 30/12/2026 («Sì, salva e condividi»): i due pulsanti in fondo al file del computer aperto dal telefono. Solo nell'app Android
 * (fuori non c'è dove tenere il file). Un pacchetto o un eseguibile si può solo salvare (`isTalosPackageFile`, `eseguibile`).
 */
import { computed } from 'vue'
import { Download, Share2 } from '@lucide/vue'
import { useFileDelPcSulDispositivo, type ScaricaDalPc } from '@/composables/useFileDelPcSulDispositivo'
import { nativoFileRemoti } from '@/services/nativeFileRemoti'
import { isTalosPackageFile } from '@/services/openVaultFile'

const props = defineProps<{ nome: string; scarica: ScaricaDalPc }>()
const nellApp = nativoFileRemoti() !== null
const { azione, scarico, avviso, eseguibile, esegui, annulla } = useFileDelPcSulDispositivo((o) => props.scarica(o))
const soloSalva = computed(() => eseguibile.value || isTalosPackageFile({ displayName: props.nome, mediaType: '' }))
</script>

<template>
    <div v-if="nellApp" data-testid="talos-pc-file-actions" class="border-t border-[var(--talos-border)] px-4 pb-3 pt-3 text-sm text-[var(--talos-text)]">
        <div v-if="scarico" class="space-y-2">
            <p role="status">{{ scarico.pausa ? $t('chat.pcFile.paused') : $t('chat.pcFile.downloading', { percent: scarico.percento }) }}</p>
            <div
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="scarico.percento"
                :aria-label="nome"
                class="h-2 overflow-hidden rounded-full bg-[var(--talos-active)]"
            >
                <i class="block h-full rounded-full bg-[var(--talos-accent)] transition-[width]" :style="{ width: `${scarico.percento}%` }" />
            </div>
            <button
                type="button"
                data-testid="talos-pc-file-cancel"
                class="talos-pressable flex min-h-12 w-full items-center justify-center rounded-2xl border border-[var(--talos-border)] px-3 py-2"
                @click="annulla"
            >
                {{ $t('chat.pcFile.cancel') }}
            </button>
        </div>
        <template v-else>
            <p v-if="avviso?.errore" role="alert" class="mb-3 text-[var(--talos-danger)] [overflow-wrap:anywhere]">{{ $t(avviso.chiave) }}</p>
            <p v-else-if="avviso" role="status" data-testid="talos-pc-file-note" class="mb-3 [overflow-wrap:anywhere]">{{ $t(avviso.chiave, { name: avviso.nome }) }}</p>
            <p v-if="soloSalva" class="mb-3 text-[var(--talos-muted)]">{{ $t('chat.pcFile.onlySave') }}</p>
            <div class="flex gap-2">
                <button
                    type="button"
                    data-testid="talos-pc-file-save"
                    :disabled="azione !== null"
                    class="talos-pressable flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--talos-border)] px-3 py-2 disabled:opacity-60"
                    @click="void esegui('salva')"
                >
                    <Download class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                    {{ azione === 'salva' ? $t('chat.pcFile.opening') : $t('chat.pcFile.save') }}
                </button>
                <button
                    v-if="!soloSalva"
                    type="button"
                    data-testid="talos-pc-file-share"
                    :disabled="azione !== null"
                    class="talos-pressable flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--talos-accent,var(--primary))] px-3 py-2 text-[var(--talos-accent-contrast,var(--primary-foreground))] disabled:opacity-50"
                    @click="void esegui('condividi')"
                >
                    <Share2 class="size-5 shrink-0" aria-hidden="true" />
                    {{ azione === 'condividi' ? $t('chat.pcFile.opening') : $t('chat.pcFile.share') }}
                </button>
            </div>
        </template>
    </div>
</template>
