/*
 * Telefono 0.1.52 (giudice v3108): la tabella dei modelli ritirati del nucleo (`harness-ui/src/modelli-ritirati.mjs`) e la scelta
 *   del profilo che la legge stanno in un pezzo A RICHIESTA. Importate in modo statico da `chatController.ts` finivano nel pacco
 *   d'avvio (670.116 byte su un tetto di 669.000, `scripts/verify-initial-chunk.mjs`) e fermavano `npm run build`.
 * Questo modulo lo importa SOLO l'adattatore (`openAiCompatibleAdapter.ts`, che lo riesporta), e sta nel suo pezzo insieme alla
 *   tabella che porta il modello sul filo. Il controller (`loadOpenAiCompatible`) NON lo aspetta all'avvio (giudice v3112): lo
 *   carica solo per le fonti della tabella (`FONTI_DEI_RITIRI`), dopo il loro catalogo e prima di ripristinare un loro modello
 *   salvato; chi ha solo Anthropic, Gemini, Ollama o il motore locale non lo carica mai. Se non si carica, sceglie il profilo salvato com'è, e senza quel pezzo
 *   non parte nessuna richiesta OpenAI: un ritirato non va mai sul filo col modello vecchio. Un pezzo solo, nessun nome nuovo
 *   nel pacco d'avvio. Come Hermes, che importa la tabella dei ritirati solo dove serve (`agent/route_binding.py:56`).
 */
import { MODELLI_RITIRATI, modelloSulFilo, sostituisciRitirato } from '../../../../harness-ui/src/modelli-ritirati.mjs'

/**
 * Il profilo da selezionare per l'id salvato `id`, e il modo che deve viaggiare col profilo del sostituto.
 * Telefono 0.1.51.1: un modello salvato e ritirato passa al sostituto ufficiale (la tabella del nucleo), non al primo usabile.
 * REV05111: o3-pro e gpt-5-pro salvati tengono il loro profilo finché esiste: l'adattatore li porta a gpt-6.2-sol IN MODO PRO,
 * mentre il profilo del sostituto andrebbe sul filo senza. Vale anche per `selectModel`, che passa da `applyModelSelection`.
 * Quando il profilo salvato non c'è più, si sceglie il sostituto e il modo pro viaggia con lui (`modo`).
 */
export function sceltaDelRitirato<P extends { id: string }>(id: string, usabile: (cercato: string) => P | null): { profile: P | null, modo?: string } {
    const taglio = id.indexOf(':')
    const fonte = taglio > 0 ? id.slice(0, taglio) : ''
    const ritiro = Object.hasOwn(MODELLI_RITIRATI, fonte) ? sostituisciRitirato(fonte, id.slice(taglio + 1)) : null
    const inModoPro = ritiro?.modoRagionamento === 'pro'
    const profile = inModoPro ? usabile(id) ?? usabile(modelloSulFilo(id)) : usabile(modelloSulFilo(id)) ?? usabile(id)
    return inModoPro && profile && profile.id !== id ? { profile, modo: ritiro!.modoRagionamento } : { profile }
}
