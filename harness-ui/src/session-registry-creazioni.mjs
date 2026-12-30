/* EV-1 lotto F: le creazioni nel registro delle sessioni. Tolte da `session-registry.mjs` per il cricchetto delle taglie, testo identico;
   ciò che è del registro arriva in `d` (`chiuso` come lettura, perché cambia). */

/* EV-1 lotto F: l'origine `creazione` di un giro ({ tipo, id, versione }), validata; tutto il resto vale «nessuna». */
export function origineDiCreazioneValida(o) {
  if (o === null || typeof o !== 'object' || o.tipo !== 'creazione') return null;
  if (typeof o.id !== 'string' || !/^crz_[0-9A-Za-z]{6,40}$/u.test(o.id) || !Number.isSafeInteger(o.versione) || o.versione < 1) return null;
  return Object.freeze({ tipo: 'creazione', id: o.id, versione: o.versione });
}
export function segnaNatoDaCreazione(voce, id, origine) {
  const m = (voce.messaggiDaCreazione ??= new Map());
  m.set(id, origine);
  if (m.size > 500) m.delete(m.keys().next().value);
}

// Solo il giro umano registrato nella chat proprietaria. La politica non
// arriva mai dal corpo della richiesta né dalle opzioni dello strumento.
export function politicaDiCreazione({ sessionId, messageId } = {}, d) {
  const { sessioni, ospiteCreazioniFn, nessunoDavanti, livelloDiUnAnello, permessiOraNellaCartella } = d;
  const voce = sessioni.get(sessionId);
  if (!voce || d.chiuso() || !messageId || typeof ospiteCreazioniFn !== 'function' ||
      voce.padreId || voce.legameWorkflow || nessunoDavanti(voce)) return null;
  const giro = voce.eventi?.findLast(e => e?.type === 'RunStarted' && e.runId === messageId);
  if (!giro || giro.input?.origineCreazione || voce.messaggiDaCreazione?.has(messageId)) return null;
  return { livelloAccesso: livelloDiUnAnello(permessiOraNellaCartella(voce)),
    permessiPerAttrezzo: voce.permessiPerAttrezzo ?? {}, cartella: voce.cartellaBase ?? voce.cartella ?? null };
}

/* 21/12/2026: apre solo il VERO `true`; senza ospite (Evolution spenta, CLI, telefono) o se lancia è chiuso. Le porte vere portano
   sempre `operativeOra`; un ospite che non la dichiara affatto resta com'era (lo vogliono le prove del lotto F). */
function ospiteOperativo(ospite) {
  if (typeof ospite !== 'function') return false;
  if (!('operativeOra' in ospite)) return true;
  try { return ospite.operativeOra() === true; } catch { return false; }
}

/* EV-1 lotto F: l'ospite delle creazioni, come quello del computer use: solo alla radice con qualcuno davanti. La carta «Attiva» passa
   dalla carta della sessione; `origineDelMessaggio` dice se un id (run o messaggio) è nato da una creazione. */
export function ospiteDelleCreazioniDelGiro({ ospiteCreazioniFn, voce, nessunoDavanti, modificaCreazione, livelloDiUnAnello,
  permessiOraNellaCartella, politicaCreazione, chiediApprovazioneFn, broadcast }) {
  if (!ospiteOperativo(ospiteCreazioniFn) || voce.padreId || voce.legameWorkflow || nessunoDavanti(voce)) return {};
  return { onCreazioniFn: (argomenti, opzioni = {}) => ospiteCreazioniFn(argomenti, { ...opzioni, sessionId: voce.sessionId,
    modificaCreazione,
    /* EV-1 F2: l'origine si legge dal giro stesso (RunStarted.input, durevole); un id che la sessione non conosce è del giro in corso */
    origineDelMessaggio: (id) => {
      if (typeof id !== 'string') return null;
      const giri = Array.isArray(voce.eventi) ? voce.eventi.filter((e) => e?.type === 'RunStarted') : [];
      const giro = giri.findLast((e) => e.runId === id) ?? (voce.messaggiDaCreazione?.has(id) ? null : giri.at(-1));
      return origineDiCreazioneValida(giro?.input?.origineCreazione) ?? voce.messaggiDaCreazione?.get(id) ?? null;
    },
    // La fonte è sempre il giro in corso, anche in una chat ripresa.
    messaggioDelGiro: () => {
      const giro = Array.isArray(voce.eventi) ? voce.eventi.findLast((e) => e?.type === 'RunStarted') : null;
      return typeof giro?.runId === 'string' && giro.runId ? giro.runId : null;
    },
    livelloAccesso: opzioni.livelloAccesso === undefined ? livelloDiUnAnello(permessiOraNellaCartella(voce)) : opzioni.livelloAccesso,
    livelloOra: () => livelloDiUnAnello(permessiOraNellaCartella(voce)),
    politicaOra: richiesta => richiesta?.sessionId === voce.sessionId ? politicaCreazione(richiesta) : null,
    approvazionePendente: () => Boolean(voce.approvazionePendente),
    chiediApprovazione: (carta) => chiediApprovazioneFn(carta),
    onEvento: (evento) => { broadcast(voce, evento, { durable: true }); } }) };
}

export function eventoDiCreazione(evento, { voce, origineDelGiro, osservatoreCostruzione, broadcast }) {
  /* EV-1 lotto F: il run di un giro nato da una creazione si ricorda (per FONTE_NON_VALIDA); gli argomenti in arrivo di `creations`
     passano dal lettore lineare e diventano un ActivityDelta al più ogni 33 ms, non durevole */
  if (origineDelGiro && evento?.type === 'RunStarted' && typeof evento.runId === 'string') {
    segnaNatoDaCreazione(voce, evento.runId, origineDelGiro);
    evento.input = { ...(evento.input ?? {}), origineCreazione: origineDelGiro }; // EV-1 F2: scritta sul giro, sopravvive al riavvio e al ramo
  }
  if (osservatoreCostruzione && typeof evento?.toolCallId === 'string') {
    try { // EV1-WOW (a): l'osservatore apre sullo Start, chiude sul RISULTATO (nessuno emette ToolCallEnd) e dimentica la chiamata
      const fuori = osservatoreCostruzione.evento(evento);
      if (fuori) broadcast(voce, fuori);
    } catch { /* l'anteprima del disegno non ferma mai il giro */ }
  }
}

export function metodiDelleCreazioni(d) {
  const { sessioni, ospiteCreazioniFn, politicaCreazione, richiediApprovazione, broadcast, nessunoDavanti, livelloDiUnAnello, permessiOraNellaCartella } = d;
  return {
    /**
     * EV-1 lotto F: un messaggio all'assistente da un'azione `chat.send` di una creazione (`POST /api/v1/creazioni/:id/azioni`). L'origine
     * `{ tipo: 'creazione', id, versione }` si mette SOLO qui, in processo (come `origine-remota.mjs`): nessuna opzione di `resume`, nessun
     * campo di una richiesta la porta. Il giro che apre non cambia impostazioni né creazioni (il nucleo) e non ha il sì automatico.
     */
    riprendiDaCreazione(sessionId, testo, origine) {
      if (!ospiteOperativo(ospiteCreazioniFn)) return { code: 'POLITICA_CREAZIONI' };
      const valida = origineDiCreazioneValida(origine);
      if (!valida) return { erroreAvvio: 'This creation origin is not valid', code: 'INVALID_ORIGIN' };
      if (typeof testo !== 'string' || !testo.trim()) return { erroreAvvio: 'The message is empty', code: 'INVALID_MESSAGE' };
      const voce = sessioni.get(sessionId);
      if (!voce) return { erroreAvvio: 'Unknown session', code: 'SESSION_NOT_FOUND' };
      voce.origineDelProssimoGiro = valida;
      let esito;
      try { esito = this.resume(sessionId, testo.slice(0, 4_000)); }
      finally { voce.origineDelProssimoGiro = null; } // consumata da `avviaESegui` in modo sincrono; mai lasciata a un giro dopo
      return esito?.erroreAvvio === undefined && !esito?.code ? { ok: true, ...esito } : esito;
    },
    politicaCreazione,
    modificaCreazione(richiesta, { testo, ...selezione }) {
      if (!ospiteOperativo(ospiteCreazioniFn)) return { ok:false };
      if (!politicaCreazione(richiesta)) return { ok: false };
      const voce = sessioni.get(richiesta.sessionId);
      if (voce.approvazionePendente || voce.domandaPendente) return { ok: false };
      voce.modificaDelProssimoGiro = Object.freeze({ ...selezione, testo });
      try {
        const r = this.resume(richiesta.sessionId, testo);
        return { ok: !!r && !r.erroreAvvio && !r.code };
      } finally { delete voce.modificaDelProssimoGiro; }
    },
    richiediRipresaCreazione(richiesta, carta) {
      if (!ospiteOperativo(ospiteCreazioniFn)) return { ok:false };
      const politica = politicaCreazione(richiesta);
      if (!politica || carta?.soloSuQuestoPC !== true || !['creazione.attiva', 'creazione.elimina'].includes(carta.tipo))
        return { ok: false };
      const voce = sessioni.get(richiesta.sessionId);
      if (voce.approvazionePendente || voce.domandaPendente) return { ok: false, code: 'APPROVAZIONE_PENDENTE' };
      const risposta = richiediApprovazione(voce, carta, { livelloAvvio: politica.livelloAccesso });
      if (!voce.approvazionePendente) return { ok: false };
      return { ok: true, risposta, onEvento: evento => broadcast(voce, evento, { durable: true }) };
    },
    sospendiCreazioni() {
      for (const voce of sessioni.values()) {
        const p = voce.approvazionePendente;
        if (!p || !['creazione.attiva','creazione.spegni','creazione.elimina'].includes(p.azione?.tipo)) continue;
        if (p.azione.tipo === 'creazione.attiva') p.differita = true;
        this.rispondiApprovazione(voce.sessionId, p.requestId, false);
      }
    },
    differisciCreazione(richiesta, { requestId, id, versione, impronta }) {
      if (!politicaCreazione(richiesta)) return { ok: false };
      const p = sessioni.get(richiesta.sessionId).approvazionePendente;
      const a = p?.azione;
      if (!p || p.requestId !== requestId || a?.tipo !== 'creazione.attiva' || !a.soloSuQuestoPC || a.ripristino ||
          a.idCreazione !== id || a.versione !== versione || a.impronta !== impronta) return { ok: false };
      p.differita = true;
      return this.rispondiApprovazione(richiesta.sessionId, requestId, false);
    },
    // Dal menu sul PC, senza giro del modello. Stesso ospite, stessa carta e stessi
    // controlli della chat proprietaria. Nessun altro comando passa da questa porta.
    async richiediRipristinoCreazione(sessionId, { id, versione, impronta }) {
      const voce = sessioni.get(sessionId);
      if (!voce || voce.padreId || voce.legameWorkflow || nessunoDavanti(voce) || voce.domandaPendente ||
          !ospiteOperativo(ospiteCreazioniFn) || !impronta || d.chiuso()) return { ok: false };
      const livelloOra = () => sessioni.get(sessionId) === voce && !d.chiuso()
        ? livelloDiUnAnello(permessiOraNellaCartella(voce)) : 'lettura';
      const esito = await ospiteCreazioniFn({ action: 'request_rollback', id, versione }, {
        improntaRipristino: impronta, sessionId, livelloAccesso: livelloOra(), livelloOra, politicaOra: politicaCreazione,
        approvazionePendente: () => Boolean(voce.approvazionePendente),
        chiediApprovazione: (carta) => richiediApprovazione(voce, carta, { livelloAvvio: livelloOra() }),
        onEvento: (evento) => broadcast(voce, evento, { durable: true }),
      });
      return { ok: esito?.ok === true && voce.approvazionePendente?.azione?.ripristino === true };
    },
  };
}
