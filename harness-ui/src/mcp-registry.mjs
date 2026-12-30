/**
 * mcp-registry.mjs — FASE E del piano `elegant-spinning-dongarra.md`,
 * seconda fetta (29/8): dove vive la configurazione dei server MCP
 * per-workspace, e il trust che decide se un server dichiarato può
 * davvero connettersi. `hook-registry.mjs` letto per intero come
 * precedente diretto prima di scrivere questo file — stesso design,
 * per lo stesso motivo: un comando esterno arbitrario (qui: un intero
 * server a lunga vita, con i SUOI tool, non solo un controllo rapido)
 * non deve MAI partire senza un consenso esplicito dell'owner, e quel
 * consenso resta legato al CONTENUTO della dichiarazione (hash), non
 * al nome.
 *
 * ⛔⛔ Due cartelle DIVERSE, stesso motivo di hook-registry.mjs:
 * - `.harness-ui-mcp.json` vive DENTRO il workspace (come hooks.json,
 *   AGENTS.md) — "quali server MCP servono questo progetto" è una
 *   proprietà del progetto, non della macchina.
 * - il trust vive FUORI, accanto a server.mjs (stesso pattern di
 *   `.automations/` e del trust degli hook).
 *
 * ⛔⛔⛔ L'`allowlist` per server è OBBLIGATORIA nello schema, non
 * opzionale — a differenza di `filtraToolMcp` in mcp-client.mjs (che
 * accetta qualunque array, anche vuoto, perché non è compito suo
 * imporre una policy). Qui SÌ: un server dichiarato senza allowlist è
 * un file MALFORMATO, rifiutato prima ancora di poter connettersi —
 * "mai un tool MCP remoto esposto senza filtro" (piano madre, §2.2)
 * è applicato al punto più a monte
 * possibile, non lasciato alla disciplina di chi integra dopo.
 *
 * Il PROTOCOLLO (connettersi, elencare, chiamare) resta interamente
 * in mcp-client.mjs — questo file non lo importa e non lo usa: solo
 * configurazione e trust, stesso confine "qui solo X, mai Y" già
 * documentato nella testa di mcp-client.mjs stesso.
 */
import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { POSIZIONI_CONFIGURAZIONE, primaPerId } from './configurazione-progetto.mjs';
import { consensiSalvati, consensoPer, fidatoAltrove, salvaConsenso } from './fiducia-per-progetto.mjs';
import { leggiVoceRemota } from './mcp-trasporto-remoto.mjs';
import { areaDelProgetto, mcpSemanticContent } from './script-del-progetto.mjs';
import { configurazioniDelLanciatore } from './lanciatore-connettore.mjs';
export { conNoteFiducia } from './lanciatore-connettore.mjs';

export class McpRegistryError extends Error {
  constructor(message, code = 'MCP_CONFIG_INVALID') {
    super(message);
    this.name = 'McpRegistryError';
    this.code = code;
  }
}

const NOME_FILE_MCP = '.harness-ui-mcp.json';

/**
 * Legge `<cartella>/.harness-ui-mcp.json`. Un progetto senza server
 * dichiarati è uno stato valido — mai un errore, torna `{ server: [] }`.
 * Uno schema malformato invece È un errore dichiarato (mai un server
 * fantasma silenziosamente ignorato, stesso principio di caricaHooks).
 */
/*
 * ⭐ PO-26, parte 2 (owner 24/09/2026) — I server MCP si leggono da DUE posizioni, in ordine di precedenza:
 *   `.talos/mcp.json` e il nome di sempre nella radice del progetto. Il nome vecchio non si sposta e non smette di
 *   valere (`src/configurazione-progetto.mjs`); una voce con lo stesso id in `.talos/` lo sostituisce. Un file
 *   malformato in una delle due posizioni resta un errore dichiarato, col nome del file.
 */
export async function caricaServerMcp({ cartella }, deps = {}) {
  const perFile = [];
  for (const nomeFile of POSIZIONI_CONFIGURAZIONE.mcp) perFile.push(...(await caricaServerMcpDaFile({ cartella, nomeFile }, deps)).server);
  /* first who wins an id, then who is good: a bad entry in `.talos/` never lets the old file's entry with the same id start in its place */
  const voci = primaPerId(perFile.filter((s) => s.posto === undefined), (s) => s.id);
  /* 23/12/2026: an entry with no id, or with the id of an earlier one, is called by its place, `server[2]`: a name no real id already has */
  const occupati = new Set(perFile.map((s) => s.id));
  const scartate = perFile.filter((s) => s.scartata && (s.posto !== undefined || voci.includes(s))).map(({ posto, ...s }) => {
    if (posto === undefined) return s;
    let id = `server[${posto}]`;
    for (let n = 2; occupati.has(id); n += 1) id = `server[${posto}] (${n})`;
    occupati.add(id);
    return { ...s, id };
  });
  return { server: voci.filter((s) => !s.scartata), scartate };
}

async function caricaServerMcpDaFile({ cartella, nomeFile = NOME_FILE_MCP }, deps = {}) {
  const readFileFn = deps.readFileFn ?? fsp.readFile;
  const percorso = join(cartella, nomeFile);
  let testo;
  try {
    testo = await readFileFn(percorso, 'utf8');
  } catch (errore) {
    if (errore?.code === 'ENOENT') return { server: [] };
    throw new McpRegistryError(`Cannot read ${nomeFile}: ${errore.message}`, 'MCP_CONFIG_READ_FAILED');
  }
  let dati;
  try {
    dati = JSON.parse(testo);
  } catch {
    throw new McpRegistryError(`${nomeFile} is not valid JSON`, 'MCP_CONFIG_MALFORMED');
  }
  if (!dati || !Array.isArray(dati.server)) {
    throw new McpRegistryError(`${nomeFile} must have a "server" field (array)`, 'MCP_CONFIG_MALFORMED');
  }
  /* 17/10/2026 (owner «Curare come gli hook, insieme alla CLI»): il progetto, per contare gli script che il server esegue. Una
     cartella che non si risolve non ha file da eseguire: il contenuto resta quello della sola dichiarazione. */
  let area = null;
  try { area = await areaDelProgetto(cartella); } catch { area = null; }
  const ids = dati.server.map((voce) => voce?.id);
  const server = await Promise.all(dati.server.map(async (voce, indice) => {
    /* Riga 117, L4 (22/12/2026): `url` al posto di `comando` = un server remoto. La fiducia copre indirizzo, trasporto e allowlist.
       `url: null` is an absent url. A bad entry, remote or local (23/12/2026), is discarded alone, with its reason: it has no fingerprint,
       so it is never trusted and never starts, and it does not switch off the other connectors. */
    const remota = voce?.url !== undefined && voce?.url !== null;
    const scarta = (errore, altro = {}) => ({ id: voce?.id, ...(remota ? { url: voce.url } : {}), scartata: true, errore, ...altro });
    if (typeof voce?.id !== 'string' || voce.id.length === 0) return scarta(`server[${indice}] is missing "id" (a non-empty string)`, { id: null, posto: indice });
    const dove = `server[${indice}] ("${voce.id}")`;
    if (ids.indexOf(voce.id) < indice) return scarta(`${dove} repeats the id of an earlier entry`, { id: null, posto: indice });
    try { percorsoTrust('', voce.id); } catch { return scarta(`${dove} has an invalid "id" — a name, not a path`); }
    if (remota) {
      try { leggiVoceRemota(voce); } catch (errore) {
        return errore.chiave ? scarta(errore.message, { chiave: errore.chiave, params: errore.params }) : scarta(`${dove} ${errore.message}`);
      }
    } else if (typeof voce.comando !== 'string' || voce.comando.length === 0) return scarta(`${dove} is missing "comando" (a non-empty string)`);
    if (voce.argomenti !== undefined && (!Array.isArray(voce.argomenti) || !voce.argomenti.every((a) => typeof a === 'string'))) {
      return scarta(`${dove} has an invalid "argomenti" — an array of strings was expected`);
    }
    if (!Array.isArray(voce.allowlist) || voce.allowlist.length === 0 || !voce.allowlist.every((n) => typeof n === 'string' && n.length > 0)) {
      return scarta(`${dove} is missing "allowlist" (a non-empty array of tool names) — an MCP server is not declared without saying which tools are allowed`);
    }
    if (remota) {
      const { url, trasporto, allowlist } = voce;
      return { id: voce.id, url, ...(trasporto ? { trasporto } : {}), allowlist, hash: createHash('sha256').update((await mcpSemanticContent(area, voce)).content).digest('hex') };
    }
    const argomenti = voce.argomenti ?? [];
    /*
     * ⛔⛔⛔ 17/10/2026 — L'IMPRONTA CONTA ANCHE GLI SCRIPT DEL PROGETTO CHE IL SERVER ESEGUE (owner: «Curare come gli hook, insieme
     *   alla CLI»). Prima guardava solo comando, argomenti e allowlist: se lo script che il server lancia cambiava (un `git pull`, il
     *   modello che lo riscrive) il server restava «fidato» e partiva senza domanda. Il contenuto è quello della CLI 0.6.9
     *   (`mcpSemanticContent`, regola condivisa in `script-del-progetto.mjs`): SENZA script è la stringa di sempre, byte per byte, e
     *   l'impronta non cambia; CON script entra l'elenco `scripts`, e chi aveva approvato riapprova una volta (la carta dice perché,
     *   `statoTrustMcp`).
     */
    let contenuto = JSON.stringify({ comando: voce.comando, argomenti, allowlist: voce.allowlist });
    if (area) {
      try { contenuto = (await mcpSemanticContent(area, { comando: voce.comando, argomenti, allowlist: voce.allowlist })).content; }
      catch (errore) { return scarta(`${dove}: the scripts it runs cannot be read (${errore?.code ?? 'error'})`); }
    }
    const hash = createHash('sha256').update(contenuto).digest('hex');
    return { id: voce.id, comando: voce.comando, argomenti, allowlist: voce.allowlist, hash };
  }));
  return { server };
}

function percorsoTrust(cartellaTrust, serverId) {
  // ⛔ serverId arriva da un file scritto dall'owner (.harness-ui-mcp.json),
  // ma è comunque un input esterno: mai costruire un percorso da una
  // stringa non validata come nome file — stesso principio già in uso
  // in hook-registry.mjs/workspace-files.mjs.
  if (typeof serverId !== 'string' || serverId.length === 0 || /[\\/]|\.\./.test(serverId)) {
    throw new McpRegistryError('Invalid serverId — a name, not a path', 'MCP_SERVER_ID_INVALID');
  }
  return join(cartellaTrust, `${serverId}.json`);
}

/**
 * Trust counts for ONE project, `cartella`, the one that defines the connector; without it the connector is the user's own. The rule and
 * the saved shape are in `fiducia-per-progetto.mjs`, shared with hooks and plugins.
 *
 * Un server è fidato SOLO se il registro persistito porta, per QUESTO progetto, lo STESSO
 * hash della dichiarazione attuale (comando+argomenti+allowlist) — un
 * server il cui contenuto è cambiato torna automaticamente "non
 * fidato", senza bisogno di un'azione esplicita di sfiducia: il trust
 * è legato al CONTENUTO, non al nome. Stesso comportamento di
 * verificaTrust in hook-registry.mjs.
 */
export async function verificaTrustMcp({ cartellaTrust, serverId, hash, cartella }, deps = {}) {
  if (typeof hash !== 'string') return false;
  try {
    return consensoPer(await consensiSalvati(percorsoTrust(cartellaTrust, serverId), deps), cartella, deps)?.hash === hash;
  } catch {
    return false; // mai fidato per default: assente o illeggibile = non fidato, non un errore
  }
}

/*
 * 17/10/2026 — LE FRASI della fiducia caduta (owner: «la carta lo dice»), come per gli hook e i plugin: a schermo la `frase`, mai il
 * `motivo`. Le chiavi sono nel dizionario dell'interfaccia (area `server`), in inglese e in italiano.
 */
const CHIAVI_TRUST_MCP = Object.freeze({
  'regola-precedente': 'server.mcp.trust.scriptsNowCovered',
  'contenuto-cambiato': 'server.mcp.trust.contentChanged',
  'altro-progetto': 'server.mcp.trust.otherProject',
});
const FRASI_TRUST_MCP = Object.freeze({
  'regola-precedente': 'This connector was trusted when only its settings were checked. It now also covers the project scripts it runs, which were not checked then: trust it again.',
  'contenuto-cambiato': 'The settings of this connector, or a script it runs, have changed since you trusted it.',
  'altro-progetto': 'You trusted this connector before, but not for this project. Trust now counts for one project at a time.',
});

/**
 * Lo stato della fiducia di UN server, col perché (come `statoTrustHook`): `regola-precedente` quando l'impronta salvata è quella
 * della sola dichiarazione (comando, argomenti, allowlist), cioè la regola di prima degli script. ⛔ Non è fidato: cambia la frase.
 * `altro-progetto`: no yes for this project, but this same content has one elsewhere, or one saved without a project.
 * Non lancia mai.
 */
export async function statoTrustMcp({ cartellaTrust, serverId, hash, cartella, comando, argomenti = [], allowlist }, deps = {}) {
  const esito = (motivo) => ({ fidato: motivo === 'fidato', motivo, frase: FRASI_TRUST_MCP[motivo] ?? null, fraseChiave: CHIAVI_TRUST_MCP[motivo] ?? null });
  let consensi; let salvato;
  try {
    consensi = await consensiSalvati(percorsoTrust(cartellaTrust, serverId), deps);
    salvato = consensoPer(consensi, cartella, deps)?.hash;
  } catch { return esito('mai-approvato'); }
  const prima = createHash('sha256').update(JSON.stringify({ comando, argomenti, allowlist })).digest('hex');
  if (salvato === undefined) return esito(cartella !== undefined && [hash, prima].some((h) => fidatoAltrove(consensi, h)) ? 'altro-progetto' : 'mai-approvato');
  if (salvato === hash) return esito('fidato');
  /* R1: a settings file of the launcher added after the yes is a change of the project, not an older rule of TALOS */
  const lanciatore = salvato === prima && cartella !== undefined ? await configurazioniDelLanciatore(cartella, comando, argomenti) : [];
  return esito(salvato === prima && !lanciatore.length ? 'regola-precedente' : 'contenuto-cambiato');
}

/**
 * Registra il trust — chiamata SOLO da un'azione owner esplicita (la
 * rotta HTTP dedicata, mai automatica dal ciclo dell'agente o
 * dall'avvio di una sessione). `cartella`: the project that defines the connector; the yes is for that project alone.
 */
export async function fidaServerMcp({ cartellaTrust, serverId, hash, cartella }, deps = {}) {
  await salvaConsenso(percorsoTrust(cartellaTrust, serverId), { hash, fidatoIl: new Date().toISOString() }, cartella, deps);
  return { fidato: true };
}

/**
 * Il punto d'ingresso per chi avvia una sessione (session-registry.mjs):
 * carica i server dichiarati, tiene SOLO quelli fidati (stesso
 * fail-closed di hook-registry.mjs — un server non fidato semplicemente
 * non compare, mai un errore che blocca l'avvio della sessione: la
 * sessione parte comunque, solo senza quel server), e torna l'elenco
 * pronto per essere connesso da mcp-client.mjs.
 */
export async function serverMcpFidati({ cartella, cartellaTrust }, deps = {}) {
  const { server, scartate } = await caricaServerMcp({ cartella }, deps);
  const fidati = [];
  for (const s of server) {
    const fidato = await verificaTrustMcp({ cartellaTrust, serverId: s.id, hash: s.hash, cartella }, deps);
    if (fidato) fidati.push(s);
  }
  return { fidati, nonFidati: server.filter((s) => !fidati.includes(s)), scartate };
}
