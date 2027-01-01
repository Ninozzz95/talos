/** Words of the pairing steps, of the browser evidence and of the read-only previews in Code. Italian: `computerBrowser.it.ts`. */
export const TALOS_EN_COMPUTER_BROWSER = {
    harness: {
        readOnlyPreview: 'Read-only preview',
        terminalCloseHint: 'Closing the tab ends the shell. Returning to Code leaves it open.',
    },
    computer: {
        startHint: 'Use TALOS on your PC from this device. You’ll need the QR code shown on the computer.',
        showQr: 'Show the QR code on the computer',
        scanQr: 'Scan the QR code',
        compareDigits: 'Compare all six digits. If they match, confirm only on the computer.',
        cancelMismatch: 'Different number? Cancel',
        settingsTitle: 'Computer settings',
    },
    browser: {
        activityHeading: 'Browser activity',
        unverifiedActivity: 'TALOS could not verify this browser activity. Ask TALOS to try again.',
        unavailableCapture: 'This capture could not be displayed.',
        missingSource: 'Source address unavailable',
        preferencesHeading: 'Pages and interactions',
        preferencesIntro: 'Choose when TALOS should ask for confirmation and where you prefer to open links.',
        readOnlySummary: 'TALOS can read pages without interacting with sites.',
        sensitiveSummary: 'TALOS asks for confirmation before sensitive actions.',
        everyActionSummary: 'TALOS asks for confirmation before each interaction.',
        requiredChecks: 'Payments, credentials, uploads, downloads and changes to external services are always subject to mandatory checks.',
    },
} as const
