/**
 * ⛔ Cura 0.2.9 (Pad, 18/12/2026, foto `1-carta-bearer-redacted-chiaro.png`): nel Codice la riga dell'attrezzo SOPRA la carta del consenso
 * diceva «Terminal command: curl -H "Authorization: Bearer x" https://example.invalid» in chiaro, mentre la carta sotto diceva
 * `Bearer [redacted]`. La carta arriva già coperta dal nucleo (`azione`); la riga invece leggeva gli argomenti grezzi di `ToolCallArgs`.
 * Ora ogni superficie del telefono che mostra gli argomenti di un attrezzo li legge da qui, con le STESSE maschere del nucleo e della CLI
 * (`cli/src/tui/tools/argument-masks.ts`: `oscuraPerStruttura(valore, { comandi: true })`, da `harness-ui/src/forme-di-segreto.mjs`,
 * importato da `harness-ui/src` come le altre maschere del telefono): un nome di segreto a ogni profondità, le forme di segreto in ogni testo e nome, e il comando in cima
 * (`comando`, `command`, `cmd`) nella forma della carta, che copre il valore e lascia leggibili separatori e redirezioni.
 * La riga non conosce la shell (gli eventi di r4 non la portano: la porta solo la carta, `shellDellaCarta`): allora il nucleo copre
 * l'UNIONE delle letture (sh, cmd, PowerShell, ignota), come le righe del PC e della CLI. Il modello riceve sempre gli argomenti veri:
 * qui si copre solo ciò che va a schermo (riga, corpo aperto, Processi, trascrizione).
 * Concorrenti: Hermes copre la riga d'avanzamento solo per `browser_type` (agent/display.py:327-332) e i campi segreti a ogni profondità
 * sulla sua carta (tools/mcp_tool_handlers.py:89-93).
 */
import { oscuraFormeDiSegreto, oscuraPerStruttura } from '../../../../../harness-ui/src/forme-di-segreto.mjs'

/** Il comando di un attrezzo come lo può mostrare lo schermo (la forma della carta del nucleo). `dubbio: false` per chi ridisegna un
 *  testo che il nucleo ha già coperto o deve coprire (la carta dei permessi): l avviso di dubbio lo aggiunge solo il nucleo. */
export function comandoPerLoSchermoR4(testo: string, { dubbio = true }: { dubbio?: boolean } = {}): string {
    return testo ? oscuraFormeDiSegreto(testo, { soloLaChiave: true, dubbio }) : testo
}

/**
 * Gli argomenti grezzi (JSON, anche a metà mentre arrivano) come li può mostrare lo schermo. Un JSON intero passa dalle maschere per
 * struttura e torna JSON; uno a metà, o storto, prende le forme di segreto sul testo intero (un nome di segreto con il valore ancora aperto
 * si copre al pezzo dopo, quando il JSON si chiude).
 */
export function argomentiPerLoSchermoR4(grezzi: string): string {
    if (!grezzi.trim()) return grezzi
    // La vista si rifà a ogni evento: gli stessi argomenti non ripassano dalle maschere (poche voci, le ultime usate).
    const gia = RICORDATI.get(grezzi)
    if (gia !== undefined) return gia
    const coperti = copri(grezzi)
    if (RICORDATI.size >= TETTO_RICORDATI) RICORDATI.delete(RICORDATI.keys().next().value as string)
    RICORDATI.set(grezzi, coperti)
    return coperti
}

const TETTO_RICORDATI = 64
const RICORDATI = new Map<string, string>()

function copri(grezzi: string): string {
    let valore: unknown
    try { valore = JSON.parse(grezzi) } catch { return oscuraFormeDiSegreto(grezzi) }
    if (!valore || typeof valore !== 'object') return oscuraFormeDiSegreto(grezzi)
    // Niente da coprire ⇒ il testo arrivato, byte per byte (spazi, ordine e a-capo del modello restano come li ha scritti lui).
    const prima = JSON.stringify(valore)
    const dopo = JSON.stringify(oscuraPerStruttura(valore, { comandi: true }))
    return dopo === prima ? grezzi : dopo
}
