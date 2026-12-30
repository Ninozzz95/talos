/**
 * mcp-cache.mjs — VELOCITÀ V1, cura 1 (18/12/2026): i client MCP di UNA sessione restano vivi fra un turno e l'altro.
 *
 * Prima ogni turno (`avviaSessione`) accendeva ogni server MCP fidato e lo chiudeva alla fine: 2 processi nuovi per turno con 2
 * server, circa 65 ms con due server node minimi (banco V0, `benchmarks/velocita/risultati/2026-12-18-sessione.md`), molto di più
 * con server veri lanciati da npx o Python. Come Codex (`codex-rs/codex-mcp/src/connection_manager.rs`, McpConnectionManager: i
 * client nascono con la sessione e restano vivi per tutti i suoi turni), il registro tiene una cache per sessione e la passa al turno.
 *
 * ⛔ SICUREZZA (vincolante): un client si riusa SOLO se sono uguali la cartella del progetto, la cartella della fiducia,
 *   l'impronta della dichiarazione (lo stesso `hash` di `fidaServerMcp`, più comando e argomenti) e la presenza di chi risponde
 *   alle elicitazioni, E il server è fidato secondo la fiducia letta in QUESTO turno. Fiducia revocata o server sparito
 *   dall'elenco: il client si CHIUDE subito. Dichiarazione cambiata: mai riusato; si chiude subito, o alla fine del turno che lo usa.
 * ⛔ Un client morto (processo uscito, trasporto chiuso) esce dalla cache e si riaccende.
 * ⛔ Le elicitazioni vanno al gestore del turno che ha una chiamata in volo su quel client (giro 3), altrimenti all'ultimo turno
 *   aperto; fra un turno e l'altro si annullano.
 * ⛔ Chiusura: a fine sessione (chiusura, eliminazione), allo spegnimento del registro (entro il suo tetto), dopo `inattivitaMs`
 *   senza turni, a fine turno per una conversazione figlia, e oltre il tetto globale dei client fermi (il più vecchio).
 */

export const INATTIVITA_MCP_MS = 10 * 60 * 1000;

/**
 * Giro 5 (21/12/2026): quanti client MCP FERMI (nessun turno aperto) il processo tiene vivi in tutto, fra tutte le conversazioni.
 * Otto: due conversazioni alternate con quattro server a testa non perdono il riuso, e i processi fermi restano pochi (un server
 * node fermo pesa circa 45-60 MB: meno di mezzo giga in tutto). È lo stesso numero della partenza in parallelo (`mcp-session.mjs`).
 */
export const CLIENT_FERMI_MASSIMI = 8;

/** Allo spegnimento, il tempo tenuto da parte per terminare i processi dei server che non escono da soli. */
const MARGINE_TERMINE_MS = 500;

/** L'insieme ordinato dei client fermi: chi entra oltre il tetto fa chiudere il più vecchio. Chi è in uso non è mai qui. */
export function creaDepositoFermi(massimo = CLIENT_FERMI_MASSIMI) {
  const fermi = new Map(); // voce -> chi la chiude, dal più vecchio
  return {
    get dimensione() { return fermi.size; },
    metti(voce, sfratta) {
      fermi.delete(voce);
      fermi.set(voce, sfratta);
      while (fermi.size > massimo) { const [vecchia, via] = fermi.entries().next().value; fermi.delete(vecchia); via(); }
    },
    togli(voce) { fermi.delete(voce); },
  };
}
const DEPOSITO_DEL_PROCESSO = creaDepositoFermi();

/** Aspetta la promessa, al più `ms`; non lancia. */
function alPiu(promessa, ms) {
  let timer;
  const tetto = new Promise((risolvi) => { timer = setTimeout(risolvi, ms); });
  return Promise.race([promessa, tetto]).catch(() => {}).finally(() => clearTimeout(timer));
}

/** Lo spegnimento: tutte le cache insieme, dentro lo stesso tetto. Non lancia mai. */
export function chiudiCacheMcpEntro(cache, ms) {
  return Promise.all([...cache].map((c) => c?.chiudiEntro(ms)));
}

/**
 * VELOCITÀ V1 giro 3 (18/12/2026): la cache MCP della voce per il giro, fuori dal registro perché la prova la tocchi davvero.
 * Col «No» sulla cartella (`spenti`) la cache non passa e i client rimasti vivi dai giri prima si chiudono adesso.
 */
export function cacheMcpPerIlGiro(voce, spenti, crea = creaCacheMcp) {
  if (spenti) { void voce.cacheMcp?.chiudiTutti(); return {}; }
  /* giro 4 (21/12/2026): una chat chiusa e poi ripresa ne vuole una nuova; giro 5: una figlia chiude i suoi server a fine turno */
  if (!voce.cacheMcp || voce.cacheMcp.chiusa) voce.cacheMcp = crea({ aFineTurno: Boolean(voce.padreId || voce.legameWorkflow) });
  return { cacheMcp: voce.cacheMcp };
}

/** Pura: la chiave di riuso di un server per questo turno. Tutto ciò che, se cambia, vieta il riuso. */
export function chiaveServerMcp({ cartella, cartellaTrust, server, conElicitazione }) {
  return JSON.stringify([String(cartella ?? ''), String(cartellaTrust ?? ''), server.id, server.hash ?? null, server.comando ?? null,
    server.argomenti ?? [], server.allowlist ?? [], conElicitazione === true, ...(server.url ? [server.url, server.trasporto ?? null] : [])]);
}

/** `aFineTurno`: la conversazione è una figlia (delega, confutatore, passo di un flusso); finito il suo lavoro non tiene niente. */
export function creaCacheMcp({ inattivitaMs = INATTIVITA_MCP_MS, setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout,
  aFineTurno = false, deposito = DEPOSITO_DEL_PROCESSO } = {}) {
  const voci = new Map(); // serverId -> { serverId, chiave, client, chiudi, termina, morto, chiusura }
  /* giro 5: le voci tolte da `voci` (rinnovate o con la chiave cambiata) che un turno aperto usa ancora; si chiudono alla sua fine */
  const ritirate = new Set();
  /* giro 5: ogni voce il cui processo può essere vivo, anche mentre si chiude: allo spegnimento si sa chi terminare */
  const vive = new Set();
  /* giro 2: i turni aperti, in ordine; ognuno tiene le SUE elicitazioni pendenti e le SUE chiamate in volo (per client).
     giro 3: e il SUO gestore delle elicitazioni e i client che usa (`usati`) */
  const aperti = [];
  let timer = null;
  /* giro 2, reperto 1: la sessione è finita (chiusa, eliminata, registro spento): un client che arriva dopo si chiude subito */
  let chiusa = false;

  const fermaTimer = () => { if (timer) { clearTimeoutFn(timer); timer = null; } };
  const inUso = (client) => aperti.some((t) => t.usati.has(client));

  /** Chiude una voce, una volta sola. Un server che non chiude pulito non blocca: la promessa non lancia. */
  function spegni(voce) {
    if (voci.get(voce.serverId) === voce) voci.delete(voce.serverId);
    ritirate.delete(voce);
    deposito.togli(voce);
    voce.chiusura ??= (async () => { try { await voce.chiudi?.(); } catch { /* vedi sopra */ } finally { vive.delete(voce); } })();
    return voce.chiusura;
  }

  /** Giro 5: la voce non si riusa più. Si chiude adesso, o alla fine dell'ultimo turno aperto che la usa. */
  function ritira(voce) {
    if (voce.morto || !inUso(voce.client)) return spegni(voce);
    voci.delete(voce.serverId);
    ritirate.add(voce);
    return Promise.resolve();
  }
  const chiudiRitirate = () => Promise.all([...ritirate].filter((v) => !inUso(v.client)).map(spegni));

  /** La fine di UN turno: le sue elicitazioni pendenti si annullano e i client con una sua chiamata ancora aperta escono. */
  function chiudiIlTurno(turno) {
    for (const annulla of [...turno.elicitazioni]) annulla();
    const chiusure = [chiudiRitirate()];
    for (const [client, quante] of turno.inVolo) {
      if (quante <= 0) continue;
      /* giro 3, reperto 1: un altro turno aperto usa ancora questo client (lo ha nel suo instradamento): resta vivo, il conto di
         questo turno se ne va col turno. Come Codex, che annulla la sola richiesta e tiene il processo per la sessione. */
      if (inUso(client)) continue;
      for (const v of [...voci.values()]) if (v.client === client) chiusure.push(spegni(v));
    }
    return Promise.all(chiusure);
  }

  const cache = {
    get dimensione() { return voci.size; },
    /** Giro 4: la sessione è finita e questa cache non tiene più client; chi la riprende ne crea una nuova. */
    get chiusa() { return chiusa; },

    /**
     * L'inizio di un turno: `chiavi` è la mappa serverId -> chiave dei server fidati IN QUESTO turno. Ogni voce assente (fiducia
     * tolta) o morta si chiude prima di qualsiasi riuso, anche sotto un altro turno. Giro 5: quella con la chiave cambiata esce
     * dal riuso adesso e si chiude quando nessun turno aperto la usa.
     */
    async inizioTurno({ chiavi, onElicitazione }) {
      const turno = { elicitazioni: new Set(), inVolo: new Map(), usati: new Set(), gestore: typeof onElicitazione === 'function' ? onElicitazione : null };
      aperti.push(turno);
      fermaTimer();
      const chiusure = [];
      for (const voce of [...voci.values(), ...ritirate]) {
        deposito.togli(voce); // giro 5: da qui un turno è aperto, il tetto globale non la tocca
        if (voce.morto || !chiavi.has(voce.serverId)) chiusure.push(spegni(voce));
        else if (voci.get(voce.serverId) === voce && chiavi.get(voce.serverId) !== voce.chiave) chiusure.push(ritira(voce));
      }
      await Promise.all(chiusure);
      return turno;
    },

    /**
     * La fine di un turno (fine normale, errore o Stop). Giro 2: le elicitazioni nate nel turno si annullano (una risposta tardiva
     * si scarta, mai al server: prima il trasporto si chiudeva qui e la perdeva), e un client con una chiamata del turno ancora
     * aperta esce dalla cache e si chiude (C06 b: lo Stop uccide ciò che il giro ha lanciato). Gli altri restano vivi; parte
     * l'orologio dell'inattività se nessun altro turno è aperto.
     */
    fineTurno(turno) {
      /* giro 3, reperto 4: il turno è obbligatorio; senza, nessun turno si chiude (prima si chiudeva l'ultimo aperto) */
      const indice = turno ? aperti.indexOf(turno) : -1;
      if (indice < 0) return Promise.resolve();
      aperti.splice(indice, 1);
      const chiusure = chiudiIlTurno(turno);
      if (aperti.length > 0 || voci.size === 0) return chiusure;
      /* giro 5: una figlia ha finito; i suoi server si chiudono adesso e l'esito alla madre non li aspetta */
      if (aFineTurno) { for (const voce of [...voci.values()]) void spegni(voce); return chiusure; }
      for (const voce of [...voci.values()]) deposito.metti(voce, () => { void spegni(voce); });
      fermaTimer();
      timer = setTimeoutFn(() => { timer = null; void cache.chiudiTutti(); }, inattivitaMs);
      timer?.unref?.();
      return chiusure;
    },

    /** Una chiamata a un attrezzo del client, nel turno: torna la funzione che la segna finita. */
    chiamataInVolo(turno, client) {
      if (!turno || !client) return () => {};
      turno.inVolo.set(client, (turno.inVolo.get(client) ?? 0) + 1);
      let finita = false;
      return () => { if (finita) return; finita = true; turno.inVolo.set(client, (turno.inVolo.get(client) ?? 1) - 1); };
    },

    /** Giro 3, reperto 1: il turno usa questo client (lo mette nel suo instradamento); un altro turno che finisce non lo chiude. */
    usa(turno, client) { if (turno && client) turno.usati.add(client); },

    /** Il client vivo con QUESTA chiave, oppure null (una voce morta o diversa non si riusa). Il turno lo segna subito come usato. */
    async prendi(serverId, chiave, turno = null) {
      const voce = voci.get(serverId);
      if (!voce) return null;
      if (voce.morto || voce.chiave !== chiave) { await ritira(voce); return null; }
      cache.usa(turno, voce.client);
      return voce;
    },

    /** Una connessione nuova entra in cache; il trasporto che si chiude la segna morta. `termina` uccide il processo (spegnimento). */
    metti(serverId, { chiave, client, chiudi, termina = null }) {
      const voce = { serverId, chiave, client, chiudi, termina, morto: false, chiusura: null };
      vive.add(voce);
      /* giro 2, reperto 1: dopo la fine della sessione nessun client resta; si chiude subito e torna null */
      if (chiusa) { void spegni(voce); return null; }
      /* giro 2, reperto 1: due turni sovrapposti accendono lo stesso server; la voce già viva con la STESSA chiave resta (il turno
         usa quella) e il client nuovo si chiude; una voce morta o con un'altra chiave lascia il posto. Mai un orfano. */
      const esistente = voci.get(serverId);
      if (esistente && esistente.client !== client) {
        if (!esistente.morto && esistente.chiave === chiave) { void spegni(voce); return esistente; }
        void ritira(esistente);
      } else if (esistente) vive.delete(esistente); // lo stesso client rimesso: la voce nuova prende il posto
      voci.set(serverId, voce);
      if (client && typeof client === 'object') {
        const prima = client.onclose;
        const morta = () => { voce.morto = true; vive.delete(voce); deposito.togli(voce); if (typeof prima === 'function') prima(); };
        try { client.onclose = morta; } catch { /* un client senza onclose */ }
      }
      return voce;
    },

    /** Giro 5, «Riconnetti»: il server esce dal riuso; il prossimo turno apre un client nuovo, quello in corso tiene il suo.
        `client`: only if it is still that one; a turn that lost its session must not take away the one another turn has just opened. */
    rinnova(serverId, client = null) {
      const voce = voci.get(serverId);
      return voce && (!client || voce.client === client) ? ritira(voce) : Promise.resolve();
    },

    /** Giro 5: QUESTO client non risponde al turno che voleva riusarlo; il turno lo lascia e nessun altro lo prende. */
    scarta(serverId, client, turno = null) {
      turno?.usati.delete(client);
      const voce = voci.get(serverId);
      return voce?.client === client ? ritira(voce) : chiudiRitirate();
    },

    /**
     * L'elicitazione di un client in cache va al turno che lo sta usando in una chiamata, o all'ultimo aperto; senza turno si annulla.
     * Giro 5: `client` è chi chiede; un client ritirato non è più quello di `voci`, e la sua domanda resta al turno che lo usa.
     */
    elicita(richiesta, chiede = null) {
      /* giro 3, reperto 3: il turno con una chiamata in volo sul client di questo server (l'ultimo, se sono più d'uno) */
      const client = chiede ?? voci.get(richiesta?.server)?.client;
      const turno = (client && (aperti.findLast((t) => (t.inVolo.get(client) ?? 0) > 0) ?? aperti.findLast((t) => t.usati.has(client)))) || aperti.at(-1);
      const gestore = turno?.gestore;
      if (!gestore) return { action: 'cancel' };
      /* giro 2, reperto 2: la richiesta appartiene al turno; alla sua fine si annulla (il segnale lo dice anche al registro, che
         ritira la carta) e la risposta che arriva dopo resta qui, mai al server. */
      const controllo = new AbortController();
      return new Promise((risolvi) => {
        let chiusaQui = false;
        const finisci = (risposta) => { if (chiusaQui) return; chiusaQui = true; turno.elicitazioni.delete(annulla); risolvi(risposta); };
        const annulla = () => { finisci({ action: 'cancel' }); controllo.abort(); };
        turno.elicitazioni.add(annulla);
        Promise.resolve().then(() => gestore(richiesta, { segnale: controllo.signal })).then(finisci, () => finisci({ action: 'cancel' }));
      });
    },

    /** `sessioneFinita`: la sessione è chiusa o eliminata (o il registro si spegne); un client che arriva dopo non resta. */
    async chiudiTutti({ sessioneFinita = false } = {}) {
      if (sessioneFinita) chiusa = true;
      fermaTimer();
      for (const turno of aperti) for (const annulla of [...turno.elicitazioni]) annulla();
      await Promise.all([...new Set([...voci.values(), ...ritirate, ...vive])].map(spegni));
    },

    /**
     * Giro 5, lo spegnimento: la sessione è finita e in `ms` i server escono da soli; chi non esce viene terminato (il processo e i
     * suoi figli) nel margine finale. Torna entro `ms`, non lancia.
     */
    async chiudiEntro(ms) {
      const margine = Math.min(MARGINE_TERMINE_MS, ms / 2);
      await alPiu(cache.chiudiTutti({ sessioneFinita: true }), ms - margine);
      if (vive.size > 0) await alPiu(Promise.all([...vive].map((voce) => voce.termina?.())), margine);
    },
  };
  return cache;
}
