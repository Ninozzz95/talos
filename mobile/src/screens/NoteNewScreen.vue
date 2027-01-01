<script setup lang="ts">
import '@/components/talos/notes/notePresentation.css'
import { computed, onMounted, ref, useId, watch } from 'vue'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import { useRoute, useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import { useChatController } from '@/stores/chatController'
import { talosNotify } from '@/stores/notificationCentre'

const controller = useChatController()
const router = useRouter()
const route = useRoute()
const { t } = useTalosI18n()

/** Il modo lo decide la ROTTA, non una prop: l'indirizzo è già la verità. */
const editingId = computed(() => (
    route.name === 'note-edit' ? String(route.params.id ?? '') : ''
))
const editing = computed(() => editingId.value.length > 0)

const title = ref('')
const content = ref('')
const saving = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)

/** The note could not be read: saving this form would replace its text with whatever is typed here. */
const unread = ref(false)

const canSave = computed(() =>
    title.value.trim().length > 0 && content.value.trim().length > 0
    && !saving.value && !loading.value && !unread.value)

/**
 * ⛔ COD-G1-STATO-01 (Pad, 14/10/2026) — il modulo si RIEMPIE da capo a ogni rotta.
 *
 * `/notes/<id>/edit` e `/notes/new` hanno lo stesso componente, e vue-router
 * riusa l'istanza quando si passa dall'una all'altra: `onMounted` non riparte
 * (https://router.vuejs.org/guide/essentials/dynamic-matching.html, «Reacting
 * to Params Changes»). Così «Nuova nota» mostrava la nota appena corretta, col
 * tasto acceso: salvare creava un doppione. Ora ogni modo parte dai campi
 * vuoti, e la modifica ricarica la nota dell'indirizzo.
 *
 * Il contatore `giro` scarta una lettura arrivata tardi: da «modifica A» a
 * «modifica B» in fretta, la lista di A non deve sovrascrivere B.
 */
let giro = 0

async function caricaModulo(id: string): Promise<void> {
    const mio = ++giro
    title.value = ''
    content.value = ''
    error.value = null
    unread.value = false
    loading.value = id.length > 0
    if (!id) return
    try {
        const all = await controller.notes.list()
        if (mio !== giro) return
        const found = all.find((entry) => entry.id === id)
        // Se non c'è, non si apre un modulo vuoto che al salvataggio
        // fallirebbe: si torna all'elenco, che è l'unico posto onesto.
        if (!found) {
            await router.replace({ name: 'notes' })
            return
        }
        title.value = found.title
        content.value = found.content
    } catch (cause) {
        if (mio !== giro) return
        unread.value = true
        error.value = cause instanceof Error && cause.message ? cause.message : String(cause)
    } finally {
        if (mio === giro) loading.value = false
    }
}

onMounted(() => caricaModulo(editingId.value))

/**
 * La chiave è il MODO di questa pagina, e vale solo sulle sue due rotte: mentre
 * si esce verso un'altra pagina (dopo il salvataggio, per esempio) la rotta
 * cambia prima che il modulo sparisca, e svuotarlo lì sarebbe lavoro inutile.
 */
const chiaveModulo = computed(() => {
    if (route.name === 'note-new') return 'new'
    if (route.name === 'note-edit') return `edit:${editingId.value}`
    return null
})

watch(chiaveModulo, (chiave) => {
    if (chiave !== null) void caricaModulo(editingId.value)
})

async function submit(): Promise<void> {
    if (!canSave.value) return
    saving.value = true
    error.value = null
    try {
        if (editing.value) {
            await controller.notes.update({
                id: editingId.value,
                title: title.value.trim(),
                content: content.value.trim(),
            })
            // Si torna alla NOTA, non all'elenco: è quella che si stava
            // leggendo, ed è lì che si verifica di aver corretto la cosa
            // giusta. `replace` perché il modulo non deve restare nella
            // cronologia: Indietro dalla nota va all'elenco, non di nuovo qui.
            await router.replace({ name: 'note-item', params: { id: editingId.value } })
            return
        }

        await controller.notes.create({ title: title.value.trim(), content: content.value.trim() })
        // Peso `log`, come memoria e attività: le tre creazioni a mano lasciano
        // la stessa traccia, e nessuna delle tre interrompe chi la sta facendo.
        talosNotify({
            // La chiave porta il TITOLO: il registro collassa per chiave, e con
            // una chiave sola due creazioni diverse diventerebbero una riga
            // con «×2» — cioè un registro che non dice cosa è stato creato.
            key: `note:created:${title.value.trim()}`,
            channel: 'jobs',
            weight: 'log',
            /*
             * ⛔ L'ha scritta la PERSONA, con le sue mani, un istante fa.
             *
             * Owner 2026-09-11 sul Pad: tre note create dalla stazione, e il
             * campanello diceva **3**. Il peso `log` non bastava — non
             * interrompeva nessuno ma restava «non letta», e il numero conta
             * le non lette. `origin: 'person'` fa nascere la riga già letta:
             * la traccia c'è e si rilegge, il richiamo no.
             *
             * ⛔ AL CONTRARIO: la stessa nota creata dall'attrezzo del modello
             * (`notes.create`, annunciata da `toolset.ts`) NON porta questo
             * campo, ed è giusto — quella è una cosa che TALOS ha fatto al
             * posto tuo mentre guardavi altrove, ed è esattamente ciò che un
             * campanello serve a dire.
             */
            origin: 'person',
            title: t('notes.add'),
            body: title.value.trim(),
            at: Date.now(),
        })
        // Indietro all'elenco, che è dove la nota appena scritta si vede. Un
        // `push` lascerebbe la pagina di creazione nella cronologia, e Indietro
        // dall'elenco tornerebbe su un modulo vuoto.
        await router.replace({ name: 'notes' })
    } catch (cause) {
        error.value = cause instanceof Error && cause.message ? cause.message : String(cause)
    } finally {
        saving.value = false
    }
}

/** Annullare vuol dire tornare da dove si è arrivati, qualunque sia. */
function cancel(): void {
    router.back()
}

const onda = useTalosTouchWave()
const hintId = useId()
</script>

<template>
    <TalosMobileScreen
        :title="editing ? t('notes.editTitle') : t('notes.add')"
        data-testid="talos-note-new-screen"
        edge-to-edge
    >
        <form class="notes-view note-editor" :data-editing="editing" @submit.prevent="submit">
            <div class="note-editor-scroll">
                <TalosMobilePageHeader
                    class="note-editor-head"
                    :title="editing ? t('notes.editTitle') : t('notes.add')"
                />
                <div class="note-fields">
                    <label>
                        {{ t('notes.fieldTitle') }}
                        <input
                            v-model="title"
                            data-testid="talos-note-title"
                            maxlength="255"
                            :aria-label="t('notes.title')"
                            aria-required="true"
                        />
                    </label>
                    <label>
                        {{ t('notes.fieldContent') }}
                        <textarea
                            v-model="content"
                            data-testid="talos-note-content"
                            :aria-label="t('notes.content')"
                            :aria-describedby="hintId"
                            aria-required="true"
                            rows="12"
                        />
                    </label>
                    <p :id="hintId">{{ t('notes.checkHint') }}</p>
                </div>
            </div>
            <footer class="note-editor-footer">
                <p v-if="error" role="alert" data-testid="talos-note-new-error" class="note-error">{{ error }}</p>
                <div class="note-buttons">
                    <Button
                        type="button"
                        variant="outline"
                        data-testid="talos-note-cancel"
                        class="note-button talos-pressable talos-wave-host"
                        @click="cancel"
                        @pointerdown="onda.onPointerDown"
                    >
                        {{ t('common.cancel') }}
                    </Button>
                    <Button
                        type="submit"
                        data-testid="talos-note-save"
                        :disabled="!canSave"
                        class="note-button note-primary talos-pressable talos-wave-host"
                        @pointerdown="onda.onPointerDown"
                    >
                        {{ t('notes.save') }}
                    </Button>
                </div>
            </footer>
        </form>
    </TalosMobileScreen>
</template>
