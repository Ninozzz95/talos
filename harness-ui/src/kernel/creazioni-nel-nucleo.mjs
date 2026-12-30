/*
 * Evolution in the kernel (moved out of `talosHarness.mjs` unchanged, so the size ratchet holds; `talosHarness.mjs` re-exports the
 * public names). The `creations` tool, its read-only form, the gate of the turns a creation started and the tool's handler.
 * Nothing here imports `talosHarness.mjs`: what the turn owns (`uscitaUtile`, the card check, the stop signal) is passed in.
 *
 * Parameters of `talosLavora` that feed this module:
 * - `onCreazioniFn(argomenti, { toolCallId, segnale, livelloAccesso })` ⇒ `{ ok, testo }`: l'attrezzo `creations`. Assente ⇒
 *   l'attrezzo non esiste. `origineDelGiro` lo mette SOLO il registro, in processo (`riprendiDaCreazione`): un giro nato da un
 *   messaggio di una creazione ({ tipo: 'creazione', id, versione }) non cambia impostazioni né creazioni (tranne `list`) e lì
 *   l'Accesso pieno non salta la carta. Hermes separa allo stesso modo chi scrive (`tools/skill_provenance.py:1-4`).
 * - ⛔ `maiScrivibili` (EV-1, punto 13 della revisione, 16/12/2026): le cartelle che il modello non scrive MAI (`<dati>/evoluzione`,
 *   il registro delle Creazioni). Le mette il registro solo con Evolution accesa (`creaPorteDellEvoluzione` → `perNucleo.maiScrivibili`);
 *   vuoto, cioè di serie, nessun controllo e nessun I/O. Un rifiuto, mai una carta, e l'Accesso pieno non lo apre
 *   (Hermes, agent/file_safety.py:409-413). La frase sta in `motivi-dei-rifiuti.mjs`.
 */
import { AZIONI as AZIONI_CREAZIONI, schemaCreazioni } from './contratto-creazioni.mjs'

export { AZIONI_CREAZIONI }
/** EV-1 lotto F (forma 06/12, «Lotto F»): l'attrezzo delle creazioni, che passa da `onCreazioniFn`. Esiste SOLO con l'ospite e mai
 *  per una figlia: senza, la lista e il corpo restano byte per byte (la CLI e il telefono non lo passano). Nessuna `activate`: la
 *  creazione si accende solo dalla carta «Attiva» su questo PC, che apre `submit`. */
export const NOME_CREAZIONI = 'creations'
export const DEFINIZIONE_CREAZIONI = Object.freeze({
    type: 'function',
    function: {
        name: NOME_CREAZIONI,
        description: 'Build or edit a persistent TALOS page, dashboard or sidebar entry requested by the user. Start with propose and a short intento. TALOS supplies the chat identity and permissions. Never search for IDs. Use the returned creation id for write. Write TALOS Pages source, one assignment per line. Example `root = Pagina("My page", [Testo("Hello")])`. HTML and JavaScript are invalid page source. Check the result, patch reported errors, then submit once. Stop when approval is pending. Only the user activates. Use list to inspect, disable to switch off, request_rollback to request a previous version.',
        parameters: schemaCreazioni(),
        strict: true,
    },
})

/* EV-1 lotto F: `creations` solo con l'ospite e mai a una figlia; senza, lo STESSO oggetto ⇒ lista e corpo come prima */
export const conCreazioni = (attrezzi, { onCreazioniFn, agentRole }) => typeof onCreazioniFn === 'function' && agentRole !== 'child'
    ? [...attrezzi, DEFINIZIONE_CREAZIONI]
    : attrezzi

/** Below the access level that allows changes, `creations` stays but only reads: list or check a draft. */
export function limitaCreazioni(a, negati) {
    if (a.function.name !== NOME_CREAZIONI || !negati.has(NOME_CREAZIONI)) return a
    const letture = structuredClone(a)
    letture.function.description = 'Read-only creations: list or check a draft in this chat.'
    letture.function.parameters = schemaCreazioni(['list', 'check'])
    return letture
}

/* `child_control` that changes a child (resume, retry, continue, steer) is a change even though the Plan lets it through */
export const cambiaUnaFiglia = (nome, argomenti) => nome === 'child_control' && typeof argomenti?.action === 'string'
    && ['resume', 'retry', 'continue', 'steer'].includes(argomenti.action.trim().toLowerCase())

/*
 * EV-1 F2 (giudice 14/12, l'opzione stretta) — UN cancello solo, per ogni attrezzo, nei giri nati da una creazione: ciò che non
 *   è una lettura del Piano (`ATTREZZI_PIANO`) chiede il sì della persona sulla sua carta a OGNI chiamata, a ogni livello, anche
 *   in Accesso pieno. La carta è `CARTA_SEMPRE`: nessun sì automatico (regola, modo, classificatore) la copre. computer_use
 *   compreso. Senza nessuno davanti, o senza la carta, non parte niente. Il sì entra in `approvateDalTesto` (una carta, non due).
 *   Qui e non nel ramo dell'ospite (dove `!giroCreazione` salta il sì automatico): quel punto vede solo gli attrezzi dell'ospite.
 * Returns the refusal sentence, or null when the person said yes (the call id is then in `approvateDalTesto`).
 */
export async function rifiutoDelGiroCreazione({ nome, argomenti, toolCallId, presente, personaPresenteFn, verifica, opzioniVerifica, cartaSempre, approvateDalTesto }) {
    if (presente && typeof personaPresenteFn === 'function') { try { presente = personaPresenteFn() !== false } catch { presente = false } }
    const decisione = !presente ? { nessunaPersona: true }
        : await verifica({ tipo: 'chiamata-dal-testo', origine: 'creazione', toolCallId, nome, argomenti, [cartaSempre]: true,
            frase: `A creation started this turn, not you: TALOS asks before every tool that can change something. Run "${nome}"?` },
        opzioniVerifica)
    if (decisione.consentito === true) { approvateDalTesto.add(toolCallId); return null }
    return decisione.nessunaPersona
        ? `REFUSED. This turn was started by a message from a creation, not by the person: "${nome}" runs only with the person's yes on its card, and no one can see the card here. Nothing was done.`
        : `REFUSED. ${decisione.motivo ?? 'the person declined to run this call.'} Nothing was done.`
}

/**
 * EV-1 lotto F: le creazioni. Nessuna `activate` (si rifiuta qui, prima dell'ospite); in un giro nato da una creazione solo `list`.
 * La carta «Attiva» la apre l'ospite su `submit`, mai il modello. ⇒ `{ esito, erroreTool, esaurita }`: `esaurita` dice che le
 * riparazioni automatiche di una pagina sono finite e il giro si ferma.
 */
export async function eseguiCreazioni({ nome, argomenti, agentRole, livelloAccesso, giroCreazione, onCreazioniFn, toolCallId, segnaleStop, uscitaUtile }) {
    const dati = argomenti?.call && Object.keys(argomenti).length === 1 ? argomenti.call : argomenti
    const azione = typeof dati?.action === 'string' ? dati.action.trim().toLowerCase() : ''
    if (agentRole === 'child') return { erroreTool: true, esito: `${nome} is not available in this session.` }
    if (!AZIONI_CREAZIONI.includes(azione)) {
        return { erroreTool: true, esito: `REFUSED. creations has no action ${JSON.stringify(argomenti?.action ?? null)}: use one of ${AZIONI_CREAZIONI.join(', ')}. A creation is activated only by the person, on the «Activate» card. Nothing was done.` }
    }
    if ((livelloAccesso === 'lettura' || livelloAccesso === 'ricerca') && !['list', 'check'].includes(azione)) {
        return { erroreTool: true, esito: 'REFUSED. Only list and check are available for creations at this access level.' }
    }
    if (giroCreazione && azione !== 'list') {
        return { erroreTool: true, esito: 'REFUSED. This turn was started by a message from a creation, not by the person: creations can only be listed here. Nothing was changed.' }
    }
    let esaurita = false
    try {
        const r = await onCreazioniFn({ ...dati, action: azione }, { toolCallId, segnale: segnaleStop, livelloAccesso })
        // L'ospite limita la diagnostica prima della serializzazione. Mai tagliare il JSON.
        if ((azione === 'write' || azione === 'patch') && r?.ok === false && (r.state === 'ROTTA' || r.repeatedEdit) && r.next === 'stop' && r.repairsRemaining === 0) {
            esaurita = true
        }
        const esito = r?.errors ? JSON.stringify(r) : typeof r?.testo === 'string' && r.testo ? uscitaUtile(r.testo, 16_000, 0.25) : 'creations ended without a result.'
        return { esito, erroreTool: r?.ok !== true, esaurita }
    }
    catch (rotto) {
        return { erroreTool: true, esito: `${nome} failed: ${rotto instanceof Error ? rotto.message : String(rotto)}`, esaurita }
    }
}
