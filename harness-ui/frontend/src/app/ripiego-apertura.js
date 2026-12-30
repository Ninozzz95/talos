/*
 * 0.2.10, fast start: a conversation opened before its row of the list has arrived shows a fallback name and the default permission, and the
 * row completes it. That row was read BEFORE whatever happened meanwhile, so it only replaces what is still the fallback: a choice of the
 * person, or a value the server confirmed after the opening, always wins, also with a message already sent.
 *
 * `leggi()` tells what is true now: the open conversation, its row, the name on screen, the version of the settings applied to it, a promise
 * while a choice of this window is on its way, and what the turn just started declared (a snapshot has a version, a turn has not).
 */
export async function completaDallaRiga({ sessionId, arrivo, prima, contrattoIgnoto, leggi, nomeDi, applicaNome, applicaImpostazioni }) {
  await arrivo;
  let ora = leggi();
  if (ora.sessionId !== sessionId || !ora.riga) return; // another conversation is open, or the server does not know this one: nothing is invented
  const nome = nomeDi(ora.riga);
  if (ora.nome === prima.nome && nome !== prima.nome) applicaNome(nome);
  if (!contrattoIgnoto) return;
  while (ora.inViaggio) { // saved: the version moves and the row is old; refused: the row says the truth
    await ora.inViaggio;
    ora = leggi();
    if (ora.sessionId !== sessionId || !ora.riga) return;
  }
  if (ora.versione === prima.versione) applicaImpostazioni({ ...ora.riga, ...ora.dalGiro });
}
