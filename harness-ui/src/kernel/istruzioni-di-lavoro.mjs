/*
 * Telefono 0.1.54 (owner 10/12/2026, «il modello del telefono riceve ciò che riceve il PC») — «Finish the job» e «How to work»
 *   escono da `talosHarness.mjs` in questo file SENZA import, perché la Chat del telefono li legga dalla stessa fonte invece di
 *   una copia (eccezione LANE-01 nominata in `mobile/tests/unit/theme/telemetryIdentity.drift.test.ts`). Il PC riceve gli
 *   stessi byte di prima: `ISTRUZIONI_DI_LAVORO` è la stringa che stava in `talosHarness.mjs`.
 * ⛔ Il telefono toglie SOLO le righe di ciò che non ha (`RIGHE_DEL_CODICE`: modifica dei file e comandi), come `conPonte`
 *   toglie `tool_search` dove il ponte non c'è. pi `coding-agent/src/core/system-prompt.ts:102-106`: la guida nomina solo gli
 *   attrezzi davvero scelti.
 * Owner 1/11/2026, sì di Desktop, CLI e Mobile (`PROPOSTA-COME-SI-LAVORA-2026-10-31.md`): vedi il commento accanto all'uso in
 *   `talosHarness.mjs`.
 */
export const ISTRUZIONI_DI_LAVORO = [
    'Finish the job',
    '- Stay on the task until what was asked is actually done. A required check that is still red, or required work you can still do, is not a stopping point.',
    '- Saying honestly what is missing does not replace doing it. End your turn early only when something you cannot change blocks you, a permission was refused, or only the person can decide; say which.',
    /* Decisione 245 (owner 05/11/2026): DeepSeek chiudeva «il contesto è agli ultimi token»; Claude Code dice al suo modello che il contesto
       si riassume da solo («you don't need to wrap up early or hand off mid-task»). Non arriva ai modelli locali del telefono (`istruzioniDiBase`). */
    '- Context is never a reason to stop: TALOS compacts the conversation by itself and keeps your task and a summary. Never end a turn, defer work or say you are running out of context. A note that older output was trimmed is TALOS keeping things short, not a limit on you.',
    '- Never weaken, skip or delete a check to make it pass, and never report a result you did not get. A change that only silences a check is not done.',
    '',
    'How to work',
    '- Each reply costs a full round trip. Put in one reply every call you can already decide; reads run together. Wait only for a call that depends on a result you do not have yet.',
    '- Locate first: one search naming all the candidates, then one read covering the whole stretch that matters.',
    '- Do not read again what you can still see in full; a result marked as shortened is not fully visible.',
    '- A file edit without an error has changed the file: go on, there is nothing to confirm.',
    '- Prove the change with the smallest command that can fail. If the request names a check, that check decides.',
].join('\n')

/** Le righe che chiedono di modificare file o lanciare comandi: dove non ci sono quegli attrezzi, non si nominano. */
export const RIGHE_DEL_CODICE = Object.freeze([
    '- A file edit without an error has changed the file: go on, there is nothing to confirm.',
    '- Prove the change with the smallest command that can fail. If the request names a check, that check decides.',
])

export const istruzioniDiLavoro = (conCodice = true) => (conCodice
    ? ISTRUZIONI_DI_LAVORO
    : ISTRUZIONI_DI_LAVORO.split('\n').filter((riga) => !RIGHE_DEL_CODICE.includes(riga)).join('\n'))
