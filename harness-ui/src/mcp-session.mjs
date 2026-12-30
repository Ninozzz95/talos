/**
 * mcp-session.mjs — FASE E del piano `elegant-spinning-dongarra.md`,
 * terza fetta (29/8): il punto che UNISCE `mcp-registry.mjs` (quali
 * server sono dichiarati e fidati) e `mcp-client.mjs` (il protocollo)
 * in quello che una sessione REALE offre al kernel — `toolMcp` +
 * `chiamaToolMcpFn`, esattamente la forma che `talosLavora` accetta
 * (vedi `AVM-harness/.../talosHarness.mjs`, commit `a902af7`).
 *
 * ⛔ A differenza degli hook (`costruisciHookFn`, letto per intero
 * prima di scrivere questo file): un hook si legge PIGRAMENTE, alla
 * prima tool-call, perché serve solo quando un evento capita. I tool
 * MCP invece devono essere NOTI PRIMA della prima chiamata al modello
 * (finiscono nello schema `tools` della richiesta) — questo file
 * connette tutti i server fidati EAGERMENTE, una volta, prima che
 * `talosLavora` parta.
 *
 * ⛔⛔⛔ Piu' server possono esporre un tool con lo STESSO nome (`read_file`
 * su due server diversi non e' un caso raro — sono processi
 * indipendenti, non sanno l'uno dell'altro). Il nome esposto al
 * modello e' quindi SEMPRE prefissato `mcp__<serverId>__<toolName>`
 * (stessa convenzione dell'ecosistema MCP, non inventata qui) — un
 * dispatcher interno lo demux nel client/nome originali giusti,
 * mai un'ambiguita' silenziosa fra due server.
 *
 * Un server che non parte (comando sbagliato, dipendenza mancante)
 * non impedisce MAI alla sessione di avviarsi — stesso principio
 * "mai un blocco silenzioso, degrada" gia' in uso per gli hook: viene
 * saltato, e il suo fallimento e' registrato per chi chiama (mai
 * inghiottito senza traccia).
 */
import {
  caricaServerMcp as caricaServerMcpReale,
  serverMcpFidati as serverMcpFidatiReale,
} from './mcp-registry.mjs';
import { attrezzoPerIlNucleo } from './mcp-attrezzo-esposto.mjs';
import { chiaveServerMcp } from './mcp-cache.mjs';
import { remotoScaduto } from './mcp-trasporto-remoto.mjs';
import {
  chiamaToolMcp as chiamaToolMcpReale,
  connettiServerMcp as connettiServerMcpReale,
  elencaToolMcp as elencaToolMcpReale,
  filtraToolMcp as filtraToolMcpReale,
} from './mcp-client.mjs';
import { creaChiamateDelTurno } from './mcp-chiamate-turno.mjs';

const SEPARATORE = '__';
const PREFISSO = `mcp${SEPARATORE}`;

/** Pura: costruisce il nome esposto al modello. Un test la esercita senza connettere nulla. */
export function nomeEspostoMcp(serverId, nomeTool) {
  return `${PREFISSO}${serverId}${SEPARATORE}${nomeTool}`;
}

/** Closes every connection at the same time: a remote server may take two seconds to say goodbye, and one that fails does not stop the others. */
const chiudiInsieme = (connessioni) => Promise.allSettled(connessioni.map(async ({ chiudi }) => chiudi()));

/** Tetto della partenza in parallelo: oltre, si aprirebbero troppi processi figli in un colpo all'avvio di una sessione. */
export const CONCORRENZA_AVVIO_MCP_MASSIMA = 8;

/*
 * ⭐ 14/09 (F07 della review) — la scoperta dei tool era SERIALE: N server fidati costavano la SOMMA dei loro avvii,
 *   e ogni avvio è un processo figlio che fa handshake, cioè attesa, non calcolo. Misurato su quattro server d'eco:
 *   mediana **121 ms** in fila contro **46 ms** a quattro per volta.
 * ⛔ Resta SPENTA di serie (`1` = il comportamento di prima, byte per byte): un server MCP di terzi può avere un
 *   avvio pesante, e far partire più processi insieme sulla macchina di qualcun altro non è una scelta che prendo io.
 *   Chi la vuole la accende con `TALOS_MCP_STARTUP_CONCURRENCY`.
 * ⛔ Qualunque valore storto — vuoto, «due», 0, -3, 2.5 — torna **1**, mai un errore: una variabile d'ambiente scritta
 *   male non deve impedire a una sessione di partire.
 */
export function concorrenzaAvvioMcp(env = process.env) {
  const grezzo = env?.TALOS_MCP_STARTUP_CONCURRENCY;
  if (typeof grezzo !== 'string' && typeof grezzo !== 'number') return 1;
  const numero = Number(String(grezzo).trim());
  if (!Number.isInteger(numero) || numero < 1) return 1;
  return Math.min(numero, CONCORRENZA_AVVIO_MCP_MASSIMA);
}

/**
 * Giro 5 (21/12/2026): il tetto del controllo di un client riusato. Un server vivo rilegge l'elenco in pochi millisecondi; uno
 * bloccato teneva fermo il turno fino ai 60 s dell'SDK. Oltre il tetto il turno apre un client nuovo.
 */
export const ATTESA_ELENCO_RIUSO_MS = 2_500;
/** Riga 117, L4 (22/12/2026): un server remoto ha la rete in mezzo; il primo elenco ha un tetto suo, oltre a quello del collegamento. */
export const ATTESA_ELENCO_RIUSO_REMOTO_MS = 5_000;
export const ATTESA_ELENCO_REMOTO_MS = 15_000;

/** L'elenco fresco di un client riusato, dentro il tetto e fino allo Stop, anche se il server o l'SDK non ascoltano il segnale. */
async function elencoDelRiuso(elencaFn, client, { segnaleStop, attesaMs, scaduto = new Error(`no tool list within ${attesaMs} ms`) }) {
  const controllo = new AbortController();
  const ferma = () => controllo.abort(segnaleStop.reason);
  const timer = setTimeout(() => controllo.abort(scaduto), attesaMs);
  try {
    return await new Promise((risolvi, rifiuta) => {
      controllo.signal.addEventListener('abort', () => rifiuta(controllo.signal.reason), { once: true });
      if (segnaleStop?.aborted) { ferma(); return; }
      segnaleStop?.addEventListener('abort', ferma, { once: true });
      Promise.resolve(elencaFn({ client }, { fresco: true, segnale: controllo.signal, attesaMs })).then(risolvi, rifiuta);
    });
  } finally {
    clearTimeout(timer);
    segnaleStop?.removeEventListener('abort', ferma);
  }
}

/**
 * Connette OGNI server fidato del workspace, scopre e filtra i suoi
 * tool con la sua allowlist (mai "tutto ciò che offre" — la stessa
 * garanzia che `filtraToolMcp` già dà, applicata qui a ogni server
 * dichiarato), e torna `{toolMcp, chiamaToolMcpFn, falliti, chiudiTutti}`
 * pronto per `talosLavora`.
 *
 * `falliti`: `{serverId, errore}[]` — i server che NON sono partiti,
 * mai inghiottiti in silenzio (chi chiama decide se avvisare l'owner).
 * `chiudiTutti()`: chiude OGNI connessione aperta — va chiamato quando
 * la sessione finisce, altrimenti il processo figlio del server resta
 * vivo (stesso rischio già noto per ogni sottoprocesso spawnato).
 */
export async function preparaToolMcpPerSessione({ cartella, cartellaTrust, onElicitazione, cacheMcp = null, segnaleStop = null }, deps = {}) {
  const serverMcpFidatiFn = deps.serverMcpFidatiFn ?? serverMcpFidatiReale;
  const connettiServerMcpFn = deps.connettiServerMcpFn ?? connettiServerMcpReale;
  const elencaToolMcpFn = deps.elencaToolMcpFn ?? elencaToolMcpReale;
  const filtraToolMcpFn = deps.filtraToolMcpFn ?? filtraToolMcpReale;
  const chiamaToolMcpFnReale = deps.chiamaToolMcpFn ?? chiamaToolMcpReale;
  /* VELOCITÀ V1 (18/12/2026): con la cache della sessione (`mcp-cache.mjs`) i client restano vivi fra i turni; senza, com'era. */
  const conElicitazione = typeof onElicitazione === 'function';

  let fidati = [];
  let scartate = [];
  try {
    ({ fidati, scartate = [] } = await serverMcpFidatiFn({ cartella, cartellaTrust }));
  } catch {
    // ⭐ stesso principio degli hook: un registro che non si legge non blocca la sessione, degrada a "nessun server".
    // ⛔ V1: con la cache, una fiducia che non si legge vale «nessun server fidato»: i client vivi si chiudono.
    if (cacheMcp) await cacheMcp.fineTurno(await cacheMcp.inizioTurno({ chiavi: new Map(), onElicitazione }));
    return { toolMcp: [], chiamaToolMcpFn: null, falliti: [], esiti: [], chiudiTutti: async () => {} };
  }
  /* ⛔ V1: la fiducia è appena stata letta, IN QUESTO turno: ogni client in cache fuori da questo elenco, o con la chiave cambiata,
     si chiude adesso, prima di qualsiasi riuso. */
  const chiavi = new Map(fidati.map((s) => [s.id, chiaveServerMcp({ cartella, cartellaTrust, server: s, conElicitazione })]));
  const turnoCache = cacheMcp ? await cacheMcp.inizioTurno({ chiavi, onElicitazione }) : null;

  const toolMcp = [];
  const instradamento = new Map(); // nomeEsposto -> { client, nomeOriginale, inCache, server }
  const connessioni = []; // { chiudi } — per chiudiTutti
  const falliti = [];
  /*
   * Owner 17/10/2026 («Avviso in chat + stato in Estensioni»): l'esito di OGNI server fidato, in ordine, con l'impronta della sua
   * dichiarazione (`hash`) — il registro lo scrive negli eventi della sessione, la chat dice i server che non partono, la scheda
   * Estensioni mostra l'ultimo esito accanto al server (e lo ignora se la dichiarazione è cambiata dopo).
   */
  const esitiDeiServer = [];
  /* Revisione D (bugfixer, 17/10/2026): il motivo lo scrive un server di TERZI (il dettaglio del suo errore) e l'evento si riscrive nel
     giornale a ogni giro: misurato, 50.000 caratteri diventavano una nota e una riga da 50.000. Si tiene corto, coi valori. */
  /* per CARATTERI, non per unità UTF-16: un taglio a metà di un'emoji lasciava una mezza coppia, «�» a schermo (riverifica D) */
  const corto = (testo, massimo) => { const t = String(testo ?? ''); const c = Array.from(t); return c.length > massimo ? `${c.slice(0, massimo - 1).join('')}…` : t; };
  const valoriCorti = (params) => Object.fromEntries(Object.entries(params ?? {}).map(([k, v]) => [k, typeof v === 'string' ? corto(v, 300) : v]));

  /** L'avvio di UN server: non lancia mai — un fallimento è un esito come un altro, da comporre in ordine più sotto. */
  async function avviaUnServer(server) {
    let client;
    let chiudi;
    let termina;
    if (cacheMcp) {
      /* V1: il client vivo con la STESSA chiave si riusa; l'elenco degli attrezzi si rilegge (un millisecondo su stdio) e prova
         anche che il server è vivo: se fallisce, o non risponde entro il tetto, il client esce dalla cache e se ne apre uno nuovo
         subito, qui sotto, senza aspettare che il vecchio si chiuda. */
      const viva = await cacheMcp.prendi(server.id, chiavi.get(server.id), turnoCache);
      if (viva) {
        try {
          const tuttiITool = await elencoDelRiuso(elencaToolMcpFn, viva.client, { segnaleStop, attesaMs: deps.attesaElencoRiusoMs ?? (server.url ? ATTESA_ELENCO_RIUSO_REMOTO_MS : ATTESA_ELENCO_RIUSO_MS) });
          return { server, client: viva.client, chiudi: viva.chiudi, inCache: true, tool: filtraToolMcpFn(tuttiITool, server.allowlist) };
        } catch {
          /* giro 5: allo Stop il turno sta finendo; niente client nuovo e niente «non partito», quello di prima resta com'è */
          if (segnaleStop?.aborted) return { server, client: viva.client, chiudi: viva.chiudi, inCache: true, tool: [] };
          void cacheMcp.scarta(server.id, viva.client, turnoCache);
        }
      }
    }
    try {
      /* ⛔ 02/10/2026 — elicitation: la richiesta porta il server che chiede (la persona deve sapere CHI chiede, spec MCP).
         ⛔ V1: con la cache la richiesta passa dalla cache, che la manda al gestore del turno IN CORSO (aggiornato a ogni turno). */
      const gestore = cacheMcp ? (richiesta) => cacheMcp.elicita(richiesta, client) : onElicitazione;
      const dove = server.url
        ? { url: server.url, ...(server.trasporto ? { trasporto: server.trasporto } : {}), ...(segnaleStop ? { segnale: segnaleStop } : {}) }
        : { comando: server.comando, argomenti: server.argomenti, ...(cartella ? { cwd: cartella } : {}) }; // D2: nella cartella del progetto
      ({ client, chiudi, termina } = await connettiServerMcpFn({ ...dove, nome: `talos-harness-${server.id}` },
        conElicitazione ? { onElicitazione: (parametri) => gestore({ server: server.id, parametri }) } : {}));
    } catch (errore) {
      if (server.url && segnaleStop?.aborted) return null; // fermato dalla persona: non è un connettore che non parte
      // un server che non parte non ferma gli altri, ne' la sessione
      /* la chiave del dizionario e i valori, se l'errore li porta (`server.program.notOnPath`): chi mostra i falliti lo dice nelle due lingue */
      return { server, errore: errore instanceof Error ? errore.message : String(errore),
        ...(typeof errore?.chiave === 'string' ? { erroreChiave: errore.chiave, erroreParams: errore.params ?? {} } : {}) };
    }
    let tuttiITool;
    try {
      /* un remoto muto terrebbe fermo il turno per i 60 s dell'SDK, e senza ascoltare lo Stop */
      if (server.url) {
        const attesaMs = deps.attesaElencoRemotoMs ?? ATTESA_ELENCO_REMOTO_MS;
        tuttiITool = await elencoDelRiuso(elencaToolMcpFn, client, { segnaleStop, attesaMs, scaduto: remotoScaduto(attesaMs) });
      } else tuttiITool = await elencaToolMcpFn({ client });
    } catch (errore) {
      if (server.url && segnaleStop?.aborted) { void Promise.resolve(chiudi()).catch(() => {}); return null; }
      /* la rete ha già la sua frase, nelle due lingue */
      if (typeof errore?.chiave === 'string') return { server, client, chiudi, errore: errore.message, erroreChiave: errore.chiave, erroreParams: errore.params ?? {} };
      // la connessione resta aperta (chiusa comunque da chiudiTutti), ma zero tool da questo server
      const dettaglio = errore instanceof Error ? errore.message : String(errore);
      return { server, client, chiudi, errore: `listing the tools failed: ${dettaglio}`, erroreChiave: 'server.mcp.toolListFailed', erroreParams: { detail: dettaglio } };
    }
    // V1: solo un client che ha risposto entra in cache (uno rotto resta del turno e si chiude alla sua fine)
    /* giro 2: con due turni sovrapposti la cache può tenere il client dell'altro turno (e chiudere questo): si usa il suo */
    const inCache = cacheMcp ? cacheMcp.metti(server.id, { chiave: chiavi.get(server.id), client, chiudi, termina }) : null;
    if (inCache) cacheMcp.usa(turnoCache, inCache.client); // giro 3, reperto 1: questo turno usa il client
    if (inCache && inCache.client !== client) return { server, client: inCache.client, chiudi: inCache.chiudi, inCache: true, tool: filtraToolMcpFn(tuttiITool, server.allowlist) };
    return { server, client, chiudi, inCache: Boolean(cacheMcp), tool: filtraToolMcpFn(tuttiITool, server.allowlist) };
  }

  /*
   * ⛔ L'ORDINE del risultato non dipende da chi finisce prima: gli esiti si depositano nella casella del loro server e
   *   si compongono dopo, in fila. Senza, `toolMcp` cambierebbe ordine a ogni avvio a seconda di quale processo figlio
   *   è stato più svelto — e con due server che espongono lo stesso attrezzo cambierebbe anche quale vince a schermo.
   */
  /* giro 3, reperto 2: un'eccezione da qui in giù (filtro, nome esposto, schema) chiude il turno della cache prima di risalire;
     senza, il turno restava aperto per sempre (l'orologio dell'inattività mai partito, le elicitazioni a un turno morto). */
  try {
  const concorrenza = Math.max(1, Math.min(deps.concorrenza ?? concorrenzaAvvioMcp(deps.env), CONCORRENZA_AVVIO_MCP_MASSIMA));
  const esiti = new Array(fidati.length).fill(null);
  let prossimo = 0;
  async function unLavoratore() {
    while (prossimo < fidati.length) {
      const indice = prossimo;
      prossimo += 1;
      const esito = await avviaUnServer(fidati[indice]);
      esiti[indice] = esito;
      if (esito?.chiudi && !esito.inCache) connessioni.push({ chiudi: esito.chiudi }); // here: a setup that fails below closes them all
    }
  }
  await Promise.all(Array.from({ length: Math.min(concorrenza, fidati.length) }, () => unLavoratore()));

  for (const esito of esiti) {
    if (!esito) continue;
    esitiDeiServer.push(esito.errore
      ? { serverId: esito.server.id, hash: esito.server.hash ?? null, esito: 'non-partito', motivo: corto(esito.errore, 500),
        ...(esito.erroreChiave ? { motivoChiave: esito.erroreChiave, motivoParams: valoriCorti(esito.erroreParams) } : {}) }
      : { serverId: esito.server.id, hash: esito.server.hash ?? null, esito: 'collegato' });
    if (esito.errore) {
      falliti.push({ serverId: esito.server.id, errore: esito.errore,
        ...(esito.erroreChiave ? { erroreChiave: esito.erroreChiave, erroreParams: esito.erroreParams } : {}) });
      continue;
    }
    for (const t of esito.tool) {
      const nomeEsposto = nomeEspostoMcp(esito.server.id, t.name);
      toolMcp.push(attrezzoPerIlNucleo({ serverId: esito.server.id, nomeEsposto, attrezzo: t, improntaServer: esito.server.hash }));
      instradamento.set(nomeEsposto, { client: esito.client, nomeOriginale: t.name, inCache: Boolean(esito.inCache), server: esito.server });
    }
  }
  /* the remote entries that cannot be read: they never started, and the person must know which one and why */
  for (const s of scartate) {
    esitiDeiServer.push({ serverId: corto(s.id, 200), hash: null, esito: 'non-partito', motivo: corto(s.errore, 500),
      ...(s.chiave ? { motivoChiave: s.chiave, motivoParams: valoriCorti(s.params) } : {}) });
    falliti.push({ serverId: s.id, errore: s.errore, ...(s.chiave ? { erroreChiave: s.chiave, erroreParams: s.params } : {}) });
  }
  } catch (errore) {
    await chiudiInsieme(connessioni);
    if (cacheMcp) await cacheMcp.fineTurno(turnoCache);
    throw errore;
  }

  const chiamate = creaChiamateDelTurno({ instradamento, avvia: avviaUnServer, connessioni, cacheMcp, turnoCache, segnaleStop, chiamaToolMcpFn: chiamaToolMcpFnReale });
  const chiamaToolMcpFn = toolMcp.length > 0 ? chiamate.chiama : null;

  let turnoChiuso = false;
  const chiudiTutti = async () => {
    chiamate.finisci();
    await chiudiInsieme(connessioni);
    // V1: i client in cache restano vivi; parte solo l'orologio dell'inattività (una volta per turno)
    if (cacheMcp && !turnoChiuso) { turnoChiuso = true; await cacheMcp.fineTurno(turnoCache); }
  };

  return { toolMcp, chiamaToolMcpFn, falliti, esiti: esitiDeiServer, chiudiTutti };
}

/**
 * R5.8 (contratto del controllo remoto §6, decisione owner del 17/10: «test e riconnessione di un MCP», dal PC e dal telefono) — UN
 * server, adesso: lo stesso avvio di `preparaToolMcpPerSessione` ristretto a lui (stessi motivi d'errore, stessa impronta), poi lo
 * si chiude. Giro 5 (21/12/2026): i client della conversazione restano vivi fra i turni (`cacheMcp`), quindi a prova RIUSCITA quello
 * di prima esce dal riuso: il prossimo turno apre un client nuovo, un turno in corso finisce col suo. A prova fallita resta com'è:
 * «riconnetti» non toglie un server che risponde. Un server NON fidato non si prova: avviarlo eseguirebbe codice di terzi, e la fiducia si dà solo dal PC.
 * Torna `{ trovato, fidato, esito? , attrezzi?, ms? }`; non lancia.
 */
export async function provaUnServerMcp({ cartella, cartellaTrust, serverId, cacheMcp = null }, deps = {}) {
  const serverMcpFidatiFn = deps.serverMcpFidatiFn ?? serverMcpFidatiReale;
  const caricaServerMcpFn = deps.caricaServerMcpFn ?? caricaServerMcpReale;
  const clock = deps.clock ?? (() => Date.now());
  let dichiarati = [];
  try { ({ server: dichiarati } = await caricaServerMcpFn({ cartella })); } catch { return { trovato: false, fidato: false }; }
  if (!Array.isArray(dichiarati) || !dichiarati.some((s) => s.id === serverId)) return { trovato: false, fidato: false };
  let fidati = [];
  try { ({ fidati } = await serverMcpFidatiFn({ cartella, cartellaTrust })); } catch { fidati = []; }
  const lui = fidati.find((s) => s.id === serverId);
  if (!lui) return { trovato: true, fidato: false };
  const inizio = clock();
  const preparato = await preparaToolMcpPerSessione({ cartella, cartellaTrust }, { ...deps, serverMcpFidatiFn: async () => ({ fidati: [lui] }) });
  try { await preparato.chiudiTutti(); } catch { /* chiudere male non cambia l'esito della prova */ }
  if (preparato.esiti[0]?.esito === 'collegato') void cacheMcp?.rinnova(serverId);
  return { trovato: true, fidato: true, esito: preparato.esiti[0] ?? null, attrezzi: preparato.toolMcp.length, ms: Math.max(0, clock() - inizio) };
}
