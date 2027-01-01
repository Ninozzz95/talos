/*
 * ⛔ Owner 2026-12-29 17:46 (PAR-087, riga 6). Un modello locale senza formato nativo (prompt-json-v1) scrive le sue chiamate
 * nel TESTO: tengono gli strumenti, ma ogni azione letta da lì chiede conferma, anche con «consenti» o con un «sempre» già
 * salvato. Fanno eccezione solo leggere ed elencare. Temporanea, fino al formato rigido.
 *
 * Qui vive UNA regola, l'eccezione, e non ha un elenco suo: nasce da ciò che il telefono dichiara già (le azioni
 * dell'attrezzo, la scheda di sicurezza, il gruppo del catalogo). Nel dubbio la carta esce.
 */
import { talosToolRequiredActions, type TalosToolDefinition } from '@/lib/tools/registry'
import { TALOS_TOOL_SECURITY } from '@/lib/tools/securityCatalog'
import { TALOS_AGENT_TOOL_CONTROLS } from '@/lib/tools/toolControlCatalog'

/**
 * Vero solo per chi legge o elenca e basta: chiede soltanto `read`, è dichiarato `read-only`, non può mandare fuori niente, e
 * non legge dati privati del dispositivo (posizione, notifiche, posta, uso delle app). Uno strumento che il catalogo non
 * conosce, compresi quelli creati dalla persona, non è un'eccezione.
 */
export function talosLetturaSenzaCarta(tool: TalosToolDefinition<never>): boolean {
    const controllo = TALOS_AGENT_TOOL_CONTROLS.find((voce) => voce.id === tool.name)
    const sicurezza = Object.prototype.hasOwnProperty.call(TALOS_TOOL_SECURITY, tool.name)
        ? TALOS_TOOL_SECURITY[tool.name as keyof typeof TALOS_TOOL_SECURITY]
        : undefined
    if (!controllo || !sicurezza) return false
    return talosToolRequiredActions(tool).every((azione) => azione === 'read')
        && sicurezza.reversibility === 'read-only'
        && !sicurezza.canTransmit
        && !(controllo.group === 'device' && sicurezza.readsPrivateData)
}
