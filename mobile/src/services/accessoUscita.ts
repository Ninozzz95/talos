/** Uscire da ChatGPT: gli stessi passi per il bottone e per `talos_action`. */

/**
 * ⛔ CHATGPT NEL CODICE (ledger `LEDGER-CHATGPT-NEL-CODICE-2026-10-18.md`): l'accesso è uno, quello della chat; uscendo, anche il
 * Codice lo perde (r4, se è acceso, dimentica il token). A richiesta, come il resto del Codice.
 */
async function dimenticaNelCodiceDiSerie(): Promise<void> {
    const [{ talosR4Acceso }, { talosClienteR4 }, { dimenticaAccessoChatgptR4 }] = await Promise.all([
        import('@/lib/harness/terminalePonte'), import('@/lib/harness/r4/clienteR4'), import('@/lib/harness/r4/modelloR4'),
    ])
    await dimenticaAccessoChatgptR4(talosR4Acceso, talosClienteR4)
}

export async function talosEsciDaChatgpt<Esito>(
    servizio: { esci(): Promise<Esito> },
    conto: { azzera(): unknown },
    dimenticaNelCodice: () => Promise<void> = dimenticaNelCodiceDiSerie,
): Promise<Esito> {
    const esito = await servizio.esci()
    // il conto locale era di quell'account
    conto.azzera()
    // un r4 che non risponde non ferma l'uscita: il giro dopo chiede il token al custode, che dice «non collegato» e lo toglie
    void dimenticaNelCodice().catch(() => undefined)
    return esito
}
