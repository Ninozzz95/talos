/**
 * mcp-chiamate-turno.mjs: the calls to the MCP tools during ONE turn of a session.
 *
 * A remote server that restarts forgets its sessions, and answers 404 to the calls that name one. The specification asks the client to open
 * a new session: here it happens once for all the calls that lost the same one, and each of them is sent again only once. A 404 that carries
 * an error for that very call is its answer, not a lost session: the server read it, so it is never sent again. Any other error goes to the
 * model as it is.
 *
 * ⛔ The limit: a 404 that says nothing about the call is sent again, as the specification asks, for every tool, also one that writes. If
 * something in between (a proxy) answers it after the server ran the tool, the tool runs twice: from here the two cases look the same.
 *
 * At most three new sessions without a finished call in between, then the calls fail; after three tries that open nothing, a short wait.
 */
import { eScadenzaMcp } from './mcp-client.mjs';
import { ErroreMcpRemoto, sessionePersa } from './mcp-trasporto-remoto.mjs';

const RIAPERTURE_PER_SERVER = 3;
const ATTESA_DOPO_I_FALLITI_MS = 5_000;

/**
 * @param {object} turno
 * @param {Map<string, { client: object, nomeOriginale: string, inCache: boolean, server: object }>} turno.instradamento
 * @param {(server: object) => Promise<object|null>} turno.avvia  starts one server and lists its tools, already filtered by the allowlist
 * @param {{ chiudi: Function }[]} turno.connessioni  what the end of the turn closes, when there is no cache
 * @returns {{ chiama: (nomeEsposto: string, argomenti: object) => Promise<unknown>, finisci: () => void }}
 */
export function creaChiamateDelTurno({ instradamento, avvia, connessioni, cacheMcp, turnoCache, segnaleStop, chiamaToolMcpFn }) {
  const riaperture = new Map(); // the client that lost its session -> the promise shared by its calls: `true` when they can be sent again
  const conti = new Map(); // id of the server -> since its last finished call: the new sessions, the tries failed in a row, when the next may start
  let finito = false;

  /** Opens the new session and moves to it the names already shown to the model: none is added, one no longer allowed goes away. */
  async function riapri(server, perso) {
    /* out of the reuse, but still of this turn: its other calls may be running, so it closes with the turn */
    if (cacheMcp) void cacheMcp.rinnova(server.id, perso);
    const esito = await avvia(server);
    if (!esito) return false; // stopped
    if (finito) {
      if (esito.inCache) void cacheMcp.rinnova(server.id, esito.client);
      else void Promise.resolve(esito.chiudi?.()).catch(() => {});
      return false;
    }
    if (esito.chiudi && !esito.inCache) connessioni.push({ chiudi: esito.chiudi });
    if (esito.errore) return false;
    const nomi = new Set(esito.tool.map((t) => t.name));
    for (const [nomeEsposto, voce] of instradamento) {
      if (voce.client !== perso) continue;
      if (nomi.has(voce.nomeOriginale)) instradamento.set(nomeEsposto, { ...voce, client: esito.client, inCache: Boolean(esito.inCache) });
      else instradamento.delete(nomeEsposto);
    }
    return true;
  }

  function riaperta({ server, client }, errore) {
    if (!riaperture.has(client)) {
      const conto = conti.get(server.id) ?? { aperte: 0, fallite: 0, dal: 0 };
      conti.set(server.id, conto);
      if (conto.aperte >= RIAPERTURE_PER_SERVER) throw new ErroreMcpRemoto('sessionLost', { count: conto.aperte }, errore);
      const manca = conto.fallite >= RIAPERTURE_PER_SERVER ? conto.dal - performance.now() : 0;
      if (manca > 0) throw new ErroreMcpRemoto('notReopened', { count: conto.fallite, seconds: Math.ceil(manca / 1000) }, errore);
      riaperture.set(client, riapri(server, client).catch(() => false).then((riuscita) => {
        if (riuscita) { conto.aperte += 1; conto.fallite = 0; return true; }
        riaperture.delete(client); // the server may still be starting: a later call can try again
        conto.fallite += 1; conto.dal = performance.now() + ATTESA_DOPO_I_FALLITI_MS;
        return false;
      }));
    }
    return riaperture.get(client);
  }

  function strada(nomeEsposto) {
    const voce = instradamento.get(nomeEsposto);
    if (!voce) throw new Error(`MCP tool "${nomeEsposto}" is not among those connected in this session`);
    return voce;
  }

  async function unaChiamata(voce, argomenti) {
    /* giro 2, reperto 3: la chiamata di un client in cache si conta; se il turno finisce (Stop, errore, fine) con la chiamata
       ancora aperta, la cache chiude quel client e il suo processo, come prima della cache. */
    /* giro 4 (21/12/2026): lo Stop arriva alla chiamata; senza, il giro aspettava la risposta del server (fino a 60 s, il tetto
       dell'SDK). A Stop dato nessuna chiamata nuova parte. */
    segnaleStop?.throwIfAborted();
    const finita = voce.inCache && turnoCache ? cacheMcp.chiamataInVolo(turnoCache, voce.client) : null;
    try {
      const esito = await chiamaToolMcpFn({ client: voce.client }, voce.nomeOriginale, argomenti, ...(segnaleStop ? [{ segnale: segnaleStop }] : []));
      finita?.();
      conti.delete(voce.server.id);
      return esito;
    } catch (errore) {
      /* una chiamata interrotta dallo Stop resta in conto: il server può non fermarsi all'annullamento, quindi alla fine del turno
         il suo client si chiude col processo (C06 b), salvo che un altro turno lo usi (`chiudiIlTurno`). Giro 5: lo stesso per
         una chiamata scaduta (il tetto dell'SDK): l'attesa è finita, l'attrezzo nel server può lavorare ancora */
      if (!segnaleStop?.aborted && !eScadenzaMcp(errore)) finita?.();
      throw errore;
    }
  }

  return {
    async chiama(nomeEsposto, argomenti) {
      const voce = strada(nomeEsposto);
      try {
        return await unaChiamata(voce, argomenti);
      } catch (errore) {
        if (!sessionePersa(errore) || finito) throw errore;
        segnaleStop?.throwIfAborted();
        const riuscita = await riaperta(voce, errore);
        segnaleStop?.throwIfAborted();
        if (!riuscita) throw errore;
        return unaChiamata(strada(nomeEsposto), argomenti);
      }
    },
    /** The turn is over: a session that opens after this closes at once. */
    finisci() { finito = true; },
  };
}
