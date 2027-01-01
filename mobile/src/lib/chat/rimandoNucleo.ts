/**
 * The opaque reasoning (signatures, encrypted thinking) of a provider reached through the engine of the app. It travels as one block of
 * the answer and goes back to the engine, unchanged, with the next request. Two rules, both from the adversarial review of 31/12/2026:
 * it never reaches anybody else (T1, `rimandiSoloAChiLiHaScritti` in `chatCompletion.ts`, outside the startup chunk), and it never stands for a message made of more than one answer (T2): with the Anthropic dialect
 * its content REPLACES the content of the message, tool calls included.
 */
export const RIMANDO = 'talos_nucleo_replay'

type Dati = Record<string, unknown>
const dati = (v: unknown): Dati | null => (v && typeof v === 'object' ? v as Dati : null)

export const eRimando = (blocco: unknown): boolean => dati(blocco)?.type === RIMANDO
export const senzaRimandi = (blocchi: readonly unknown[] | undefined): unknown[] => (blocchi ?? []).filter((b) => !eRimando(b))

/**
 * T6. The blocks of one answer that may go back together with exactly these tool calls. A state with its own content must name the same
 * calls: one nobody answers, or a missing one, is refused by the provider. The engine keeps the content in the shape of the AI SDK
 * (`tool-call`, `toolCallId`: `harness-ui/src/native-provider-adapter.mjs`), not in Anthropic's own.
 */
export function rimandiAccoppiati(blocchi: readonly unknown[] | undefined, chiamate: ReadonlyArray<{ id: string }>): unknown[] {
    return (blocchi ?? []).filter((blocco) => {
        if (!eRimando(blocco)) return false
        const contenuto = dati(dati(dati(blocco)?.replay)?.talos_provider_state)?.content
        if (!Array.isArray(contenuto)) return true
        const usati = contenuto.flatMap((c) => (dati(c)?.type === 'tool-call' ? [String(dati(c)?.toolCallId)] : []))
        return usati.length === chiamate.length && chiamate.every((c) => usati.includes(c.id))
    })
}
