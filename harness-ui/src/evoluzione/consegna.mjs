/**
 * EV-1, lotto E (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto E»): come una creazione arriva alla persona.
 * - La carta «Attiva» (`creazione.attiva`) è SOLO della finestra di questo PC (`soloSuQuestoPC: true`): il registro accetta il sì
 *   solo con `confermatoDa.daFinestraPC === true`. A chiunque altro (telefono, CLI, una seconda finestra) la carta arriva RIDOTTA:
 *   nome e «da attivare sul PC», senza `requestId` (non la si può approvare da lì) e senza impronta o versione.
 * - Gli eventi che restano sono `CUSTOM talos.creazione.*`; lo stato della costruzione viaggia su `ActivitySnapshot`/`ActivityDelta`.
 * Puro: nessun file, nessuna rete. Fonte: `hermes-agent-2026-12-02/approval/gate.py:1499-1509` (il turno del visore locale),
 * `a2ui-2026-11-27/specification/v1_0/docs/a2ui_protocol.md:178,:522`.
 */

export const TIPO_CARTA_ATTIVA = 'creazione.attiva'
export const ACTIVITY_TYPE_COSTRUZIONE = 'talos.creazione.costruzione'
export const PREFISSO_EVENTI_CREAZIONE = 'talos.creazione.'
export const CODICE_SOLO_SU_QUESTO_PC = 'SOLO_SU_QUESTO_PC'
export const CODICE_AZIONE_NON_DICHIARATA = 'AZIONE_NON_DICHIARATA'

/** Un evento durevole della creazione: `CUSTOM` col nome `talos.creazione.<nome>`. */
export function eventoDellaCreazione(nome, valore) {
  return { type: 'CUSTOM', name: `${PREFISSO_EVENTI_CREAZIONE}${nome}`, value: valore }
}

/**
 * Il sì della carta «Attiva» fuori dalla finestra di questo PC: il rifiuto (forma del registro: frase inglese, codice, motivo), altrimenti null.
 * La frase per la persona e la voce del dizionario arrivano col lotto dello schermo (`frontend/` qui non cambia).
 */
export function rifiutoDelSiFuoriDalPC(azione, confermatoDa) {
  if (azione?.soloSuQuestoPC !== true || confermatoDa?.daFinestraPC === true) return null
  return { erroreAvvio: 'This creation can be activated only from the TALOS window on this PC', code: CODICE_SOLO_SU_QUESTO_PC, reason: 'solo-su-questo-pc' }
}

/** L'azione della carta «Attiva»: sempre solo su questo PC. */
export function cartaDiAttivazione({ idCreazione, versione, impronta, nome }) {
  return { tipo: TIPO_CARTA_ATTIVA, idCreazione, versione, impronta, nome, soloSuQuestoPC: true }
}

const azioneRidotta = (azione) => ({ tipo: azione.tipo === 'creazione.spegni' ? azione.tipo : TIPO_CARTA_ATTIVA, daAttivareSulPC: true, nome: typeof azione.nome === 'string' ? azione.nome : '' })

/**
 * Ciò che vede chi NON è la finestra del PC: l'evento `ApprovalRequested` o la domanda in attesa, ridotti se la carta è solo di
 * questo PC; qualunque altra cosa passa identica.
 */
export function cartaPerChiNonEFinestraPC(x) {
  if (x === null || typeof x !== 'object' || x.azione?.soloSuQuestoPC !== true) return x
  if (x.type === 'ApprovalRequested') {
    const { requestId: _r, approvabileFuori: _a, azione, ...resto } = x
    return { ...resto, azione: azioneRidotta(azione) }
  }
  return { tipo: x.tipo, azione: azioneRidotta(x.azione), ...(x.inAttesaDa === undefined ? {} : { inAttesaDa: x.inAttesaDa }) }
}
