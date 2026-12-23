/**
 * ⛔ Ottava revisione privacy 0.1.54 (B2, mutanti M16/M17): cosa la scheda di consenso mostra come argomenti.
 *
 * Le righe a parole (`input_view`, per esempio «Per quali chat: per tutte le chat») vincono sull'input grezzo del modello
 * («scope: global»). App.vue e la Barra passavano ciascuna la propria espressione, e togliere `input_view` da una delle due
 * rimetteva sulla scheda vera le righe tecniche senza che nessuna prova se ne accorgesse. Una funzione sola, provata una volta,
 * usata nei due posti (e una prova che controlla che i due posti la usino).
 */
export function talosInputDellaScheda(richiesta: {
    readonly input: unknown
    readonly input_view?: Readonly<Record<string, string>> | null
}): unknown {
    return richiesta.input_view ?? richiesta.input
}
