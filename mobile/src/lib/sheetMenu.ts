import type { InjectionKey, Ref } from 'vue'

/**
 * Il tondo del menu, ceduto dal foglio alla pagina che lo contiene.
 *
 * Decisione 253 (owner 05/11/2026 17:42, variante A del bozzetto della 251): su un telefono di lato la testata dell'elenco
 * ospita il tondo del menu nella sua prima riga, prima del titolo, e scorrendo se ne va con lei. Il foglio allora non disegna
 * piu' la sua riga dei comandi (64 punti) ne' la barra del titolo: resta solo la fascia della barra di sistema. Material 3
 * `enterAlwaysScrollBehavior` fa uscire tutta la barra, icona di navigazione compresa.
 *
 * ⛔ Chiave SEPARATA da `TALOS_SHEET_CONTEXT_KEY` (booleano letto da altre schermate) e da `TALOS_SHEET_TITLE_KEY`, con la
 * stessa forma di `sheetTitle.ts`: `InjectionKey` creata con `Symbol`.
 */
export interface TalosSheetMenuHost {
    /** Vero solo dove il tondo del menu e' l'unico comando del foglio (radice di una stazione, schermo intero). */
    readonly ospitabile: Readonly<Ref<boolean>>
    /** La pagina `id` dice se in questo momento tiene il tondo nella sua testata. */
    ospita(id: symbol, dentro: boolean): void
    /** Il tondo della pagina apre il menu come quello del foglio. */
    apriMenu(): void
    /** L'etichetta per i lettori di schermo, la stessa del tondo del foglio. */
    etichetta(): string
}

export const TALOS_SHEET_MENU_KEY: InjectionKey<TalosSheetMenuHost> = Symbol('talos-sheet-menu')
