<script setup lang="ts">
/**
 * K3-RISDEL, K3-AP1 e K3-AP2: le righe di sistema che solo il Codice su r4 produce, dietro un solo componente pigro della lista della chat
 * (che parte all'avvio: un caricatore in meno nel pacchetto d'avvio). Il risultato di un sotto-agente, la carta d'approvazione, quella delle domande o la nota dello Stop;
 * la carta del piano (K3 piano); la riga «Fermati anche N agenti» («Ferma tutto», 29/10); una voce storta resta la riga di stato della
 * chat, com'era prima.
 */
import { computed } from 'vue'
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'
import TalosMobileStatusMessage from '@/components/chat/TalosMobileStatusMessagePigra.vue'
import TalosCodiceR4RisultatoDelega from '@/components/codice/TalosCodiceR4RisultatoDelega.vue'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import TalosCodiceR4Domanda from '@/components/codice/TalosCodiceR4Domanda.vue'
import TalosCodiceR4Fermato from '@/components/codice/TalosCodiceR4Fermato.vue'
import TalosCodiceR4FiglieFermate from '@/components/codice/TalosCodiceR4FiglieFermate.vue'
import TalosCodiceR4Piano from '@/components/codice/TalosCodiceR4Piano.vue'
import TalosCodiceR4CartaAutomazione from '@/components/codice/TalosCodiceR4CartaAutomazione.vue'
import { eCartaAutomazioneR4, eCartaFornitoriR4 } from '@/lib/harness/r4/automazioniR4'
import { TALOS_METADATA_RISULTATO_DELEGA, type VoceRisultatoDelegaR4 } from '@/lib/harness/r4/risultatoDelegaChiave'
import { TALOS_METADATA_APPROVAZIONE, type VoceApprovazioneR4 } from '@/lib/harness/r4/approvazioneChiave'
import { TALOS_METADATA_DOMANDA, type VoceDomandaR4 } from '@/lib/harness/r4/domandaChiave'
import { TALOS_METADATA_FERMATO, type VoceFermatoR4 } from '@/lib/harness/r4/fermatoChiave'
import { TALOS_METADATA_FIGLIE_FERMATE } from '@/lib/harness/r4/figlieFermateChiave'
import type { VoceFiglieFermateR4 } from '@/lib/harness/r4/fermaTuttoR4'
import TalosCodiceR4SenzaCarta from '@/components/codice/TalosCodiceR4SenzaCarta.vue'
import { TALOS_METADATA_SENZA_CARTA, type VoceSenzaCartaR4 } from '@/lib/harness/r4/senzaCartaChiave'
import { TALOS_METADATA_PIANO, type VocePianoR4 } from '@/lib/harness/r4/pianoChiave'
import TalosCodiceR4AgenteEsterno from '@/components/codice/TalosCodiceR4AgenteEsterno.vue'
import { TALOS_METADATA_AGENTE_ESTERNO, type VoceAgenteEsternoR4 } from '@/lib/harness/r4/agenteEsternoChiave'
import TalosCodiceR4AvvisoNucleo from '@/components/codice/TalosCodiceR4AvvisoNucleo.vue'
import { TALOS_METADATA_AVVISO_NUCLEO, type VoceAvvisoNucleoR4 } from '@/lib/harness/r4/avvisiNucleoChiave'

const props = defineProps<{ message: TalosMobileMessageView }>()
const risultato = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_RISULTATO_DELEGA] as VoceRisultatoDelegaR4 | undefined
    return voce && typeof voce === 'object' && typeof voce.testo === 'string' ? voce : null
})
const approvazione = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_APPROVAZIONE] as VoceApprovazioneR4 | undefined
    return voce && typeof voce === 'object' && typeof voce.requestId === 'string' && voce.azione && typeof voce.azione === 'object' ? voce : null
})
const domanda = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_DOMANDA] as VoceDomandaR4 | undefined
    return voce && typeof voce === 'object' && typeof voce.requestId === 'string' && Array.isArray(voce.questions) && voce.questions.length ? voce : null
})
// K3 Stop come il desktop (owner 16/10): la nota d'accento «Hai fermato il giro.»
const fermato = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_FERMATO] as VoceFermatoR4 | undefined
    return voce && typeof voce === 'object' && typeof voce.tecnico === 'string' ? voce : null
})
// «Ferma tutto» (owner 29/10/2026): la riga «Fermati anche N agenti» dall'evento `talos.figlie-fermate` (voce già letta da `eventiR4.ts`)
const figlieFermate = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_FIGLIE_FERMATE] as VoceFiglieFermateR4 | undefined
    return voce && typeof voce === 'object' && Number.isSafeInteger(voce.quante) && voce.quante > 0 ? voce : null
})
// Telefono 0.1.56: il cambio fatto senza carta in Accesso pieno (voce già letta da `eventiR4.ts`)
const senzaCarta = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_SENZA_CARTA] as VoceSenzaCartaR4 | undefined
    return voce && typeof voce === 'object' && typeof voce.idAvviso === 'string' && Array.isArray(voce.file) ? voce : null
})
// Righe 321 e 322: il compito passato a Claude o Antigravity sul computer (voce già letta da `eventiR4.ts`)
const agenteEsterno = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_AGENTE_ESTERNO] as VoceAgenteEsternoR4 | undefined
    return voce && typeof voce === 'object' && typeof voce.nome === 'string' && typeof voce.sessioneFiglia === 'string' ? voce : null
})
// Telefono 0.1.57: i cinque avvisi del nucleo che il PC mostra in chat, una riga sola per tutti
const avvisoNucleo = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_AVVISO_NUCLEO] as VoceAvvisoNucleoR4 | undefined
    return voce && typeof voce === 'object' && typeof voce.tipo === 'string' && typeof voce.chiave === 'string' ? voce : null
})
// K3 automazioni e fornitori: la carta della bozza al posto di quella generica (come `legacy/app.js:15382-15384`); mai per una figlia
const cartaAutomazione = computed(() => Boolean(approvazione.value && !approvazione.value.figlia
    && (eCartaAutomazioneR4(approvazione.value.azione) || eCartaFornitoriR4(approvazione.value.azione))))
// K3 piano: la carta del piano (una per piano, aggiornata sul posto)
const piano = computed(() => {
    const voce = props.message.metadata?.[TALOS_METADATA_PIANO] as VocePianoR4 | undefined
    return voce && typeof voce === 'object' && voce.proposta && typeof voce.proposta.planId === 'string' ? voce : null
})
</script>

<template>
    <TalosCodiceR4RisultatoDelega v-if="risultato" :voce="risultato" />
    <TalosCodiceR4CartaAutomazione v-else-if="approvazione && cartaAutomazione" :voce="approvazione" />
    <TalosCodiceR4Approvazione v-else-if="approvazione" :voce="approvazione" />
    <TalosCodiceR4Domanda v-else-if="domanda" :voce="domanda" />
    <TalosCodiceR4Fermato v-else-if="fermato" :voce="fermato" />
    <TalosCodiceR4FiglieFermate v-else-if="figlieFermate" :voce="figlieFermate" />
    <TalosCodiceR4SenzaCarta v-else-if="senzaCarta" :voce="senzaCarta" />
    <TalosCodiceR4AgenteEsterno v-else-if="agenteEsterno" :voce="agenteEsterno" />
    <TalosCodiceR4AvvisoNucleo v-else-if="avvisoNucleo" :voce="avvisoNucleo" />
    <TalosCodiceR4Piano v-else-if="piano" :voce="piano" />
    <TalosMobileStatusMessage v-else :message="message" />
</template>
