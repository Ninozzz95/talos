/**
 * ⭐⭐ QUELLO CHE TALOS VEDE, DAVVERO DENTRO LA DOMANDA.
 *
 * ## ⛔ Il difetto: la spia diceva 357 e al modello arrivava ZERO
 *
 * Owner 2026-08-11: «icona occhio a cosa serve? A vedere elementi su schermo giusto? Ma se chiedo "cosa vedi" mi risponde che non
 * vede nulla e non ha accesso allo schermo». Alla barra arrivava solo il NUMERO dei nodi: l'interfaccia prometteva e il modello
 * negava, e chi legge crede al modello.
 *
 * ## Come è fatto adesso
 *
 * Il ponte consegna il testo UNA volta sola, azzerandolo. Chi chiama lo mette in una cornice che DICE cos'è: un modello che riceve
 * del testo senza cornice non sa se viene dalla persona o dallo schermo, e finisce per rispondere allo schermo.
 *
 * ⭐ E l'indirizzo della pagina, quando c'è (rilievo #4): il testo è quello VISIBILE, cioè il primo schermo di un articolo lungo;
 * con l'indirizzo il modello può leggere il resto con `web_read`. Si manda anche SENZA testo: su una pagina che l'occhio non riesce
 * a leggere è già tutto ciò che serve.
 */
export async function talosSchermoDalPonte(): Promise<{ testo?: string, pagina?: string } | null> {
    try {
        const { registerPlugin } = await import('@capacitor/core')
        const ponte = registerPlugin<{
            contestoSchermo(): Promise<{ testo: string, nodi: number, pagina?: string }>
        }>('TalosBarra')
        const visto = await ponte.contestoSchermo()
        return { testo: visto?.testo, pagina: visto?.pagina }
    } catch {
        // ⛔ Nessun ponte, nessun contesto: la domanda parte nuda invece di non partire.
        return null
    }
}
