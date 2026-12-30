/*
 * WHO STEERS A CONVERSATION, remembered (owner 20/12/2026, Full access without a card, groups 3 and 4; adversarial review of the same day).
 * `voce.dispositivoDelGiro` says whose the turn is and drives the blocked folders at every level; it is saved in this mark as `dispositivo`
 *   (an id, `null` = the computer, missing = nobody said it, as in the journals of before), so a turn resumed after a restart keeps them.
 *   It stays in the journal: no screen, no export and no model sees it. A device that is no longer known simply has no blocked folder.
 * The mark itself is for the cards, and it is saved with the conversation (the header, then a `mano` row when it changes):
 *   `guida`: `pc`; `dispositivo` = a device wrote, answered, decided or steered; `livello` = a device changed the settings (the access level).
 *   Only a person writing on the computer brings `pc` back (for `livello` also a level chosen there). ⛔ No mark = a device's: it is the
 *   conversation of before, or a lost one, and the only cost is a card.
 * ⛔ `pc` is written only by a gesture that says it comes from the computer: `dispositivoDelGiro` is `null` for the computer (its window, the
 *   terminal), an id for a device, missing when nobody says it, and then it never gives `pc`. A conversation born from others takes the more
 *   severe of theirs and the gesture's, and their count. The guard is `tests/pieno-segno-alla-nascita.test.mjs`.
 * ⛔ A message of the computer that WAITS (the queue, a redirect) gives `pc` back when it is DELIVERED, not before: until then the turn is the
 *   device's, and a restart resumes that turn. The waiting one remembers `gesti`, the gestures of devices so far: one more and it gives nothing.
 *   `ricerche`: the deep researches started without a card since the person last wrote; from the fourth the card is back.
 */
export const RICERCHE_IN_FILA = 3;
const GRAVITA = { pc: 0, livello: 1, dispositivo: 2 };
const GUIDE = new Set(Object.keys(GRAVITA));
const piuSevera = (a, b) => ((GRAVITA[a] ?? 2) >= (GRAVITA[b] ?? 2) ? a ?? 'dispositivo' : b);

const dispositivoScritto = (d) => d === null || (typeof d === 'string' && d !== '');

/** The last mark of the journal, or the header's; a broken one counts as none. */
export function manoRipristinata(record, intestazione) {
  let mano = intestazione?.mano;
  for (const r of Array.isArray(record) ? record : []) {
    if (r?.tipo === 'mano') mano = r.mano;
    /* a device wrote after the last row: its mark could not be saved, the message was */
    else if (r?.type === 'RunStarted' && r.input?.bolla?.origine?.tipo === 'telefono' && GUIDE.has(mano?.guida)) mano = { ...mano, guida: 'dispositivo' };
  }
  const giro = dispositivoScritto(mano?.dispositivo) ? { dispositivo: mano.dispositivo } : {};
  return GUIDE.has(mano?.guida) ? { ...(giro.dispositivo !== undefined ? { dispositivoDelGiro: giro.dispositivo } : {}), mano: { guida: mano.guida, ricerche: Number.isSafeInteger(mano.ricerche) ? mano.ricerche : RICERCHE_IN_FILA, ...(Number.isSafeInteger(mano.gesti) ? { gesti: mano.gesti } : {}), ...giro } } : {};
}

/* The writes of a device on a conversation that put nothing in front of the model and change no level. Everything else steers: a new route too. */
const NON_GUIDANO = new Set(['rename', 'pin', 'delete', 'git', 'processes', 'file-undo', 'mcp']);
/** `pezzi`: the path of `/api/v1/sessions/<id>/<…>` by segments. */
export function guidaDellaRotta(metodo, pezzi) {
  if (metodo === 'GET' || metodo === 'HEAD' || NON_GUIDANO.has(pezzi[5])) return null;
  return pezzi[5] === 'settings' ? 'livello' : 'dispositivo';
}

export function creaMano({ sessioni, scriviRiga, dispositivoDelGiroDi }) {
  const daSalvare = new WeakSet(); // the mark on the disk is not the one here
  function catena(voce) {
    const anelli = new Set();
    for (let v = voce; v && !anelli.has(v); v = sessioni.get(v.padreId ?? v.legameWorkflow?.rootSessionId ?? v.origineComandiId)) anelli.add(v);
    return [...anelli];
  }
  function metti(voce, cambio) {
    const prima = voce.mano;
    const mano = { guida: 'dispositivo', ricerche: 0, ...prima, ...cambio, dispositivo: voce.dispositivoDelGiro };
    if (prima && mano.dispositivo === prima.dispositivo && mano.guida === prima.guida && mano.ricerche === prima.ricerche && mano.gesti === prima.gesti && !daSalvare.has(voce)) return;
    voce.mano = mano; daSalvare.delete(voce);
    const nonSalvato = (e) => { // the more severe of what is on the disk and what is here, and the next change writes it again
      daSalvare.add(voce);
      voce.dispositivoDelGiro ||= prima?.dispositivo ?? voce.dispositivoDelGiro;
      voce.mano = { ...voce.mano, dispositivo: voce.dispositivoDelGiro, guida: piuSevera(prima?.guida, voce.mano.guida), ricerche: Math.max(prima?.ricerche ?? 0, voce.mano.ricerche) };
      console.warn(`[mano] not saved for ${voce.sessionId}:`, e instanceof Error ? e.message : e);
    };
    try { scriviRiga(voce, { tipo: 'mano', mano }, nonSalvato); } catch (e) { nonSalvato(e); }
  }
  /** Does a device steer this conversation, or one above it? */
  const delDispositivo = (voce) => {
    const anelli = catena(voce);
    return Boolean(dispositivoDelGiroDi(voce)) || !anelli.at(-1)?.mano || anelli.some((v) => v.mano && v.mano.guida !== 'pc');
  };
  const gesti = (voce) => voce.mano?.gesti ?? 0;
  /* one more gesture of a device, counted only when a message of the computer waits: that one is no longer the last word */
  const unGesto = (voce) => ((voce.codaMessaggi ?? []).concat(voce.reindirizzamentoPendente ?? []).some((m) => Number.isSafeInteger(m?.dalPc)) ? { gesti: gesti(voce) + 1 } : {});
  /** A device that writes in a child steers the conversation it comes from too. */
  const segna = (voce, guida) => {
    if (guida === 'livello') { metti(voce, { ...(voce.mano?.guida === 'pc' ? { guida } : {}), ...unGesto(voce) }); return; }
    for (const v of new Set([voce, catena(voce).at(-1)])) metti(v, { guida, ...unGesto(v) });
  };
  const personaDalPc = (voce) => { metti(voce, { guida: 'pc', ricerche: 0 }); const radice = catena(voce).at(-1); if (radice.mano) metti(radice, { ricerche: 0 }); };
  return {
    delDispositivo, segna, personaDalPc,
    /** The turn changed hands and the mark did not (the goal goes on, a queued message): whose it is is saved all the same. */
    salvaIlGiro: (voce) => { if (voce.mano) metti(voce, {}); },
    /** `origini`: the conversations it comes from. `guida`: whose the gesture is (`dispositivoDelGiro`); `eredita` = no gesture, a child or a step.
     *  `giro`: `giroDellaNascita`. */
    allaNascita(origini, guida, giro = {}) {
      const da = origini.filter(Boolean).map((id) => sessioni.get(id));
      const pulita = (guida === null || (guida === 'eredita' && da.length > 0)) && da.every((o) => o && !delDispositivo(o));
      return { ...giro, mano: { guida: pulita ? 'pc' : 'dispositivo', ricerche: Math.max(0, ...da.map((o) => catena(o).at(-1)?.mano?.ricerche ?? 0)), dispositivo: giro.dispositivoDelGiro } };
    },
    /** Whose the FIRST turn is, from the birth (the blocked folders of that device hold at once): the gesture's, or the conversation's above. */
    giroDellaNascita(guida, sopra) {
      if (guida !== 'eredita' && typeof guida === 'string' && guida !== '') return { dispositivoDelGiro: guida };
      return sopra ? { dispositivoDelGiro: dispositivoDelGiroDi(sopra) } : {};
    },
    /** A message that will WAIT: the computer's, a device's, or nobody says it and the mark stays. Returns what `consegnato` wants: nothing, unless
     *  it is the computer's on a conversation a device steers, or in a turn that is still a device's though the mark is the computer's already
     *  (a message of the computer was delivered inside it): the turn this one starts must be the computer's. */
    aspetta(voce, dispositivo) {
      if (dispositivo === null) { if (voce.mano?.guida === 'pc') personaDalPc(voce); if (voce.mano?.guida !== 'pc' || dispositivoDelGiroDi(voce)) return { dalPc: gesti(voce) }; } else if (dispositivo !== undefined) segna(voce, 'dispositivo');
      return {};
    },
    /** `giroNuovo`: the message starts a turn (a redirect, or Send now during a turn), so that turn is the computer's; delivered INSIDE a device's turn, the turn stays the device's. */
    consegnato(voce, messaggio, giroNuovo = false) {
      if (!Number.isSafeInteger(messaggio?.dalPc) || messaggio.dalPc !== gesti(voce)) return;
      if (giroNuovo) voce.dispositivoDelGiro = null;
      personaDalPc(voce);
    },
    livelloDalPc: (voce) => { if (voce.mano?.guida === 'livello') metti(voce, { guida: 'pc' }); },
    /** One of the three; asked once for every research. */
    ricercaSenzaCarta(voce) {
      const radice = catena(voce).at(-1);
      if (delDispositivo(voce) || radice.mano.ricerche >= RICERCHE_IN_FILA) return false;
      metti(radice, { ricerche: radice.mano.ricerche + 1 });
      return true;
    },
  };
}
