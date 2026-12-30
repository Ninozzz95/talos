// @ts-nocheck — come `correzione-del-giro.mjs`
/*
 * Riga 316, N1e — UNA DOMANDA RIMANDATA, vista dal modello.
 *   La persona scrive mentre una domanda è aperta: l'attesa si scioglie, la carta resta. Il modello riceve un esito che dice «ancora aperta»,
 *   le chiamate che seguivano nello stesso passo ricevono «non eseguita», una per id (la storia resta valida per ogni fornitore), e poi legge
 *   il messaggio. Una risposta che arriva dopo è un messaggio con l'id della domanda, mai un secondo esito della stessa chiamata.
 */
export const ESITO_DOMANDA_RIMANDATA = Object.freeze({
  status: 'pending',
  reason: 'person_sent_message',
  message: 'The question is still open and the person has not answered it. They sent a new message instead: read it and carry on from there. Do not ask the same question again, and do not treat their message as an answer to it: if they answer, the answer arrives later as its own message.',
});

export const FRASE_NON_ESEGUITA_DOPO_LA_CARTA = 'NOT RUN. The person sent a new message while a question of the same step was open: this call was not executed. Read the message first, then call it again only if it is still needed.';

export const eRimandata = (esito) => esito?.status === ESITO_DOMANDA_RIMANDATA.status && esito.reason === ESITO_DOMANDA_RIMANDATA.reason;

/** L'esito di una chiamata che stava dopo la domanda nello stesso passo: il modello e lo schermo sanno che non è partita. */
export function nonEseguitaDopoLaCarta(c, { giro, messaggi, onGiro }) {
  messaggi.push({ role: 'tool', tool_call_id: c.id, content: FRASE_NON_ESEGUITA_DOPO_LA_CARTA });
  onGiro?.({ giro, tipo: 'tool-esito', toolCallId: c.id, content: FRASE_NON_ESEGUITA_DOPO_LA_CARTA, isError: true });
}

/** La risposta tardiva come la legge il modello: a quale domanda risponde, e che cosa ha detto la persona. */
export function testoDellaRispostaTardiva({ requestId, questions }, { status, answers, skipped, notes }) {
  return `The person has now answered a question you asked earlier and that was still open.\n${JSON.stringify({
    requestId,
    questions: (questions ?? []).map(({ id, question }) => ({ id, question })),
    status,
    ...(answers ? { answers } : {}),
    ...(skipped?.length ? { skipped } : {}),
    ...(notes && Object.keys(notes).length ? { notes } : {}),
  })}`;
}
