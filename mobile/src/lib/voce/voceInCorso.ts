import { reactive } from 'vue'

/**
 * Chi sta usando la voce adesso: un microfono aperto (dettatura) o una risposta letta ad alta voce. Il cassetto degli
 * aggiornamenti aspetta che la voce finisca (owner 02/12/2026, v3053). Ogni sorgente si segna col proprio nome.
 */
const attive = reactive(new Set<string>())

export function talosSegnaVoce(chi: string, attiva: boolean): void {
    if (attiva) attive.add(chi)
    else attive.delete(chi)
}

export function talosVoceInCorso(): boolean {
    return attive.size > 0
}

/** Solo per i test: dimentica le voci segnate da prove precedenti. */
export function talosAzzeraVocePerTest(): void {
    attive.clear()
}
