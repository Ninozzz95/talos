/*
 * Telefono 0.1.54 (owner 10/12/2026, «il modello della Chat del telefono deve ricevere ciò che riceve il PC»).
 *
 * «Finish the job», «How to work» e «Choosing tools» arrivano dalla STESSA fonte del PC, non da una copia:
 *   `harness-ui/src/kernel/istruzioni-di-lavoro.mjs` e `harness-ui/src/kernel/strumenti-da-soli.mjs`, due file di solo testo
 *   senza import (eccezione LANE-01 nominata in `tests/unit/theme/telemetryIdentity.drift.test.ts`). Il nucleo intero no: tira
 *   dentro node:crypto e il resto dell'ospite.
 * ⛔ Si toglie SOLO ciò che il telefono non ha, coi parametri che il PC usa già per lo stesso scopo:
 *   - `istruzioniDiLavoro(false)`: niente righe sulla modifica dei file e sui comandi (nessun attrezzo di codice qui);
 *   - `conScegliere(…, conPonte = false)`: niente tool_search (il telefono non ha il ponte degli attrezzi differiti).
 * Riga 160 (10/12/2026): naviga qui allega le foto della pagina (`fotoDellaPagina.ts`), quindi `conImmaginiDelWeb` torna al
 *   valore del PC e la frase «col quando» di naviga entra come le altre.
 * ⛔ Come sul PC (`attivoPerIlModello`, mai `locale-ospite:`), i modelli locali del telefono non lo ricevono: lì ogni token pesa
 *   e il testo non è misurato.
 * Caricato con import dinamico: il primo pezzo dell'app è al limite (`verify-initial-chunk.mjs`).
 * Concorrenti: pi `coding-agent/src/core/system-prompt.ts:102-106` (la guida nomina solo gli attrezzi scelti); Hermes
 *   `tools/registry.py:631` (un registro solo da cui escono nomi e testi).
 */

/** Il blocco del PC, nella forma per la Chat del telefono. Si mette dopo il prompt del tono, al posto della vecchia frase sul parallelismo. */
export async function talosIstruzioniDelPc(): Promise<string> {
    const [{ istruzioniDiLavoro }, { conScegliere }] = await Promise.all([
        import('../../../../harness-ui/src/kernel/istruzioni-di-lavoro.mjs'),
        import('../../../../harness-ui/src/kernel/strumenti-da-soli.mjs'),
    ])
    return conScegliere(istruzioniDiLavoro(false), true, false, true) as string
}

/**
 * Le descrizioni «col quando» del PC (`DESCRIZIONI_COL_QUANDO`, applicate con la stessa `conIlQuando`).
 * Riga 160: naviga compresa, ora che `images: true` allega davvero le foto anche qui.
 * Una descrizione che non contiene la frase del PC (document_create e generate_image dicono «Library» invece di
 * «workspace») resta com'è: è la regola della stessa `conIlQuando`.
 */
export async function talosConIlQuandoDelPc<T extends { name: string, description: string }>(attrezzi: readonly T[]): Promise<T[]> {
    const { conIlQuando } = await import('../../../../harness-ui/src/kernel/strumenti-da-soli.mjs')
    const nelFormatoDelPc = attrezzi.map((a) => ({ function: { name: a.name, description: a.description } }))
    const col = conIlQuando(nelFormatoDelPc, true) as Array<{ function: { description: string } }>
    return attrezzi.map((a, i) => (col[i] === nelFormatoDelPc[i] ? a : { ...a, description: col[i]!.function.description }))
}
