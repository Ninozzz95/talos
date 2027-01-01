/**
 * Quanto testo si affida alla voce in una volta sola. Android rifiuta oltre `TextToSpeech.getMaxSpeechInputLength()`,
 * cioè 4.000 caratteri: un messaggio di 11.000 non partiva affatto (tablet, 31/12/2026). Più corto, sta in ogni motore.
 */
export const TALOS_VOCE_UN_PEZZO = 3000
