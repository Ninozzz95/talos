<script setup lang="ts">
/**
 * ⛔ Riga 70 del registro dell'owner: «Mi fido» anche dal telefono (decisione 11/11/2026 13:30: «il telefono vede l'avviso e può rispondere;
 * mai in silenzio») e «Solo per questa chat» su un disco intero o sulla cartella utente (decisione 11/11/2026 16:35, come Claude Code).
 * Una chat del PC passata ad Accesso pieno in una cartella mai chiesta resta in «Chiede prima» finché la persona risponde: questa è la carta
 * della domanda a conversazione già aperta, con le parole e i rami della carta del PC (`fiducia-cartella.js` `testiCartaFiducia` con
 * `aMetaSessione`, `creaCartaFiducia`): nessun «Per questa sessione», Sì e No; su disco intero o casa il Sì è «Mi fido solo per questa
 * conversazione». Mai un percorso: il telefono non riceve le cartelle del PC. Un errore resta nella carta e i pulsanti tornano.
 * Si carica a richiesta, solo quando il PC chiede (il pezzo iniziale non cresce).
 */
import { computed, ref } from 'vue'
import { ShieldQuestionMark } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useTalosI18n } from '@/i18n'
import testi from '@/lib/harness/r4/testi/chat-fiducia-r4.json'

const props = defineProps<{
    soloQui: boolean
    rispondi: (fidata: boolean) => Promise<{ ok: true } | { ok: false; messaggio: string }>
}>()
const { locale } = useTalosI18n()
/** `t()` del desktop sulle parole della carta: la lingua dell'app, poi l'inglese, poi la chiave. */
function tr(chiave: string, valori?: Record<string, unknown>): string {
    const tabella = (/^it(?:-|$)/iu.test(locale.value) ? testi.it : testi.en) as Record<string, string>
    const frase = tabella[chiave] ?? (testi.en as Record<string, string>)[chiave] ?? chiave
    return valori ? frase.replace(/\{([a-zA-Z0-9_]+)\}/g, (tutto, k: string) => (k in valori ? String(valori[k]) : tutto)) : frase
}

const inviando = ref(false)
const errore = ref<string | null>(null)
const perche = computed(() => tr(props.soloQui ? 'trust.plainWide' : 'trust.plainOpen'))
const si = computed(() => tr(props.soloQui ? 'trust.yesThisChat' : 'trust.yes'))

async function scegli(fidata: boolean): Promise<void> {
    if (inviando.value) return
    inviando.value = true
    errore.value = null
    const r = await props.rispondi(fidata)
    // riuscita: la carta la toglie la schermata quando il PC non chiede più (la fotografia nuova); fallita, i pulsanti tornano
    if (!r.ok) errore.value = tr('trust.saveFailed', { errore: r.messaggio })
    inviando.value = false
}
</script>

<template>
    <section
        data-testid="talos-codice-r4-fiducia"
        :data-solo-qui="soloQui ? '' : undefined"
        role="group"
        :aria-label="tr('trust.title')"
        class="mb-2 w-full min-w-0 rounded-md border border-[var(--talos-warning-border)] bg-[var(--talos-warning-soft)] px-3 py-2.5 text-[var(--talos-text)]"
    >
        <p class="flex min-w-0 items-center gap-1.5 text-2xs leading-4 text-[var(--talos-warning)]">
            <ShieldQuestionMark class="size-3.5 shrink-0" aria-hidden="true" />
            <span>{{ tr('trust.title') }}</span>
        </p>
        <p data-parte="perche" class="mt-1 text-sm leading-5">{{ perche }}</p>
        <p data-parte="motivo" class="mt-1.5 text-xs leading-5 text-[var(--talos-muted)]">{{ tr('trust.fullAccess') }}</p>
        <div class="mt-2 flex flex-wrap items-start gap-2">
            <Button type="button" variant="ghost" data-scelta="no" class="min-h-touch" :disabled="inviando" @click="scegli(false)">{{ tr('trust.no') }}</Button>
            <Button type="button" data-scelta="si" class="min-h-touch" :disabled="inviando" @click="scegli(true)">{{ si }}</Button>
        </div>
        <p data-parte="nota" class="mt-1 text-2xs leading-4 text-[var(--talos-muted)]">{{ tr('trust.noHintOpen') }}</p>
        <p v-if="errore" role="alert" data-parte="errore" class="mt-1 text-xs leading-5 text-[var(--talos-danger)]">{{ errore }}</p>
    </section>
</template>
