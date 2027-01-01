<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { Copy, Library, Pencil, RotateCcw, Square, Volume2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { TALOS_AZIONI_MESSAGGIO_TUTTE, type TalosAzioneMessaggio, type TalosMobileMessageView } from '@/components/chat/mobileChatTypes'
import { useTalosSpeech } from '@/composables/useTalosSpeech'
import { talosMessaggioMostrato } from '@/lib/chat/testoMostrato'

const TalosMobileMessageOverflowMenu = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileMessageOverflowMenu.vue'),
)

const props = withDefaults(defineProps<{
    message: TalosMobileMessageView
    canRetry?: boolean
    busy?: boolean
    /** K3-B2: solo le azioni che chi monta la lista sa fare; di serie tutte (la chat). */
    azioni?: readonly TalosAzioneMessaggio[]
}>(), {
    canRetry: false,
    busy: false,
    azioni: () => TALOS_AZIONI_MESSAGGIO_TUTTE,
})
const puo = (azione: TalosAzioneMessaggio): boolean => props.azioni.includes(azione)
/*
 * Il foglio «Altre azioni» compariva solo se per questo ruolo gli restava una voce (owner 13/09). Dal 24/10 («Come Happy») ha
 * sempre «Seleziona testo», quindi c'è sempre: anche nel Codice, dove r4 non dà le altre voci.
 */
const emit = defineEmits<{
    selectText: [message: TalosMobileMessageView]
    copy: [message: TalosMobileMessageView]
    edit: [message: TalosMobileMessageView]
    reuse: [message: TalosMobileMessageView]
    resend: [message: TalosMobileMessageView]
    retry: [message: TalosMobileMessageView]
    saveToLibrary: [message: TalosMobileMessageView]
    share: [message: TalosMobileMessageView]
    details: [message: TalosMobileMessageView]
    delete: [message: TalosMobileMessageView]
}>()

const speech = useTalosSpeech()
function toggleSpeak(): void {
    void speech.toggle(props.message.id, talosMessaggioMostrato(props.message))
}

// Owner 2026-07-24: speak the assistant reply aloud (device TTS). One at a
// time; the button toggles to Stop while this message is speaking.
</script>

<template>
    <!--
        ⛔ `role="group"` e non un `div` nudo.

        Un `<div>` senza ruolo esplicito è `generic`, e **il ruolo generic non
        supporta il nome**: `aria-label` su di esso è PROIBITO dalla specifica e
        le tecnologie assistive lo scartano in silenzio — MDN, *ARIA: generic
        role* e *aria-label*, letto 12/09/2026
        (https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/generic_role).

        Cioè: l'etichetta «Azioni messaggio» era scritta e non arrivava a
        nessuno. Con `role="group"` il contenitore diventa nominabile, e sotto
        ogni risposta il gruppo di comandi si annuncia per quello che è.
    -->
    <div role="group" class="message-actions min-h-touch items-center" data-testid="talos-message-actions" :class="{ 'user-actions': message.role === 'user' }" :aria-label="$t('chat.messageActions')">
        <Button type="button" variant="ghost" size="icon" class="min-h-touch min-w-touch" data-testid="talos-message-copy" :aria-label="$t('chat.copyMessage')" :title="$t('chat.copyMessage')" @click="emit('copy', message)">
            <Copy class="size-3.5" aria-hidden="true" />
        </Button>
        <Button v-if="message.role === 'user' && puo('modifica')" type="button" variant="ghost" size="icon" class="min-h-touch min-w-touch" :aria-label="$t('chat.editMessage')" :title="$t('chat.editMessage')" :disabled="busy" data-testid="talos-message-edit" @click="emit('edit', message)">
            <Pencil class="size-3.5" aria-hidden="true" />
        </Button>
        <!--
            ⛔ IL COMANDO DELLA LETTURA STA QUI, accanto a «copia», SEMPRE.

            Owner 2026-08-10: «l'icona sound deve stare accanto alle altre come
            quella copia eccetera a prescindere». L'avevo spostato all'inizio
            della risposta e tolto da qui: sbagliato due volte — un comando che
            si sposta si perde, e sopra il testo ci va un SEGNALINO, che si
            guarda e non si preme.

            ⛔ Quel segnalino NON è più su questa risposta: l'11 agosto l'owner
            ha visto che era il MICROFONO, cioè il simbolo di chi ascolta messo
            addosso a TALOS che parla. Adesso sta sul messaggio DETTATO dalla
            persona (`talos-message-dictated`), e qui non c'è più niente: il
            pulsante dell'audio diventa già «Interrompi» mentre legge, e un
            secondo segno per lo stesso stato è rumore.

            ⛔ E niente `speech.supported` nel `v-if`: su Android quella
            condizione e' SEMPRE falsa (la WebView non ha `speechSynthesis`,
            misurato), e l'icona non compariva su nessun messaggio.
        -->
        <Button
            v-if="message.role === 'assistant'"
            type="button"
            variant="ghost"
            size="icon"
            class="min-h-touch min-w-touch"
            data-testid="talos-message-speak"
            :aria-label="speech.speakingId.value === message.id ? $t('chat.stopSpeaking') : $t('chat.speakMessage')"
            :title="speech.speakingId.value === message.id ? $t('common.stop') : $t('chat.speak')"
            :aria-pressed="speech.speakingId.value === message.id"
            @click="toggleSpeak"
        >
            <Square v-if="speech.speakingId.value === message.id" class="size-3.5" fill="currentColor" aria-hidden="true" />
            <Volume2 v-else class="size-3.5" aria-hidden="true" />
        </Button>
        <Button v-if="message.role === 'assistant' && puo('riprova')" type="button" variant="ghost" size="icon" class="min-h-touch min-w-touch" data-testid="talos-message-retry" :aria-label="$t('chat.retryAssistant')" :title="$t('chat.retryResponse')" :disabled="busy || !canRetry" @click="emit('retry', message)">
            <RotateCcw class="size-3.5" aria-hidden="true" />
        </Button>
        <!-- Owner 2026-07-25: the chat can't hand out download links; instead save
             the generated reply straight into the Library (origin='generated'). -->
        <Button v-if="message.role === 'assistant' && puo('libreria')" type="button" variant="ghost" size="icon" class="min-h-touch min-w-touch" data-testid="talos-message-save" :aria-label="$t('chat.saveToLibrary')" :title="$t('chat.saveToLibrary')" @click="emit('saveToLibrary', message)">
            <Library class="size-3.5" aria-hidden="true" />
        </Button>
        <!-- owner 24/10/2026 «Come Happy»: il foglio ha sempre «Seleziona testo», quindi c'è sempre -->
        <TalosMobileMessageOverflowMenu :message="message" :busy="busy" :can-retry="canRetry" :azioni="azioni"
            @select-text="emit('selectText', $event)"
            @reuse="emit('reuse', $event)" @resend="emit('resend', $event)"
            @share="emit('share', $event)" @details="emit('details', $event)" @delete="emit('delete', $event)" />
    </div>
</template>
