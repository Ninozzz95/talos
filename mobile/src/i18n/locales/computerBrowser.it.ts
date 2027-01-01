import type { TalosTranslatedMessages } from '@/i18n/contracts'
import type { TALOS_EN_COMPUTER_BROWSER } from './computerBrowser.en'

/** Le parole dei passi per collegare un computer, delle prove del browser e delle anteprime in sola lettura. Inglese: `computerBrowser.en.ts`. */
export const TALOS_IT_COMPUTER_BROWSER = {
    harness: {
        readOnlyPreview: 'Anteprima in sola lettura',
        terminalCloseHint: 'Chiudendo la scheda termini la shell. Tornando a Codice la lasci aperta.',
    },
    computer: {
        startHint: 'Usa TALOS sul tuo PC da questo dispositivo. Ti serve il QR che compare sul computer.',
        showQr: 'Mostra il QR sul computer',
        scanQr: 'Scansiona il QR',
        compareDigits: 'Confronta le sei cifre. Se sono identiche, conferma solo sul computer.',
        cancelMismatch: 'Il numero è diverso? Annulla',
        settingsTitle: 'Impostazioni PC',
    },
    browser: {
        activityHeading: 'Attività del browser',
        unverifiedActivity: 'TALOS non ha potuto verificare questa attività del browser. Chiedi a TALOS di riprovare.',
        unavailableCapture: 'Impossibile visualizzare questa acquisizione.',
        missingSource: 'Indirizzo di origine non disponibile',
        preferencesHeading: 'Pagine e interazioni',
        preferencesIntro: 'Scegli quando TALOS deve chiederti conferma e dove preferisci aprire i link.',
        readOnlySummary: 'TALOS può leggere le pagine senza interagire con i siti.',
        sensitiveSummary: 'TALOS chiede conferma per le azioni sensibili.',
        everyActionSummary: 'TALOS chiede conferma prima di ogni interazione.',
        requiredChecks: 'Pagamenti, credenziali, caricamenti, download e modifiche esterne restano soggetti ai controlli obbligatori.',
    },
} as const satisfies TalosTranslatedMessages<typeof TALOS_EN_COMPUTER_BROWSER>
