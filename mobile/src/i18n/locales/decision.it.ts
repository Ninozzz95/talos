import type { TalosTranslatedMessages } from '@/i18n/contracts'
import type { TALOS_EN_DECISION } from './decision.en'

/** Le parole dei fogli che chiedono una decisione: strumenti, piano e immagini. Inglese: `decision.en.ts`. */
export const TALOS_IT_DECISION = {
    back: 'Indietro',
    later: 'Più tardi',
    cross: 'File di un’altra chat',
    closeDenied: 'Chiudi senza consentire',
    toolAlwaysTitle: 'Consentire sempre questo strumento?',
    toolAlwaysBody: 'Nei prossimi messaggi TALOS potrà usare questo strumento per le azioni indicate senza chiedere di nuovo. Gli altri strumenti restano invariati.',
    limit: 'Anteprima limitata a 4.096 caratteri. Parte del contenuto non è visibile.',
    planTitle: 'Controlla il piano',
    noSteps: 'Seleziona almeno un passaggio.',
    selectedSteps: 'Passaggi selezionati · {count}',
    closePlan: 'Annulla il piano',
    reviewOne: 'Rivedi la richiesta',
    reviewMany: 'Rivedi le richieste',
    imageLabel: 'Invio di immagini',
    imageAskOne: 'Inviare l’immagine a {provider}?',
    imageAskMany: 'Inviare {count} immagini a {provider}?',
    imageInfo: 'Il modello deve ricevere le immagini per analizzarle. Se rifiuti, il testo resta nella bozza.',
    imageOne: '1 immagine',
    imageMany: '{count} immagini',
    imageLocal: 'Esce da questo dispositivo, insieme al tuo messaggio | Escono da questo dispositivo, insieme al tuo messaggio',
    imageRemote: 'Invio dal PC al fornitore del modello',
    imageDraft: '«Solo questa volta» vale per questa bozza.',
    imageAlwaysTitle: 'Consentire sempre l’invio di immagini?',
    imageAlwaysInfo: 'La scelta vale anche per gli altri fornitori. Puoi cambiarla in Impostazioni → Privacy → Invio degli allegati immagine.',
} as const satisfies TalosTranslatedMessages<typeof TALOS_EN_DECISION>
