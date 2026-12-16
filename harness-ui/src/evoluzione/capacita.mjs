// @ts-check
/*
 * EV-1, lotto C: il catalogo chiuso delle capacità, `talos:capacita/1` (architettura, cap. 5, tabella e regole 1-4).
 * Ogni lettura e ogni azione la esegue il SERVER, mai il disegnatore; una creazione non concede mai permessi (regola 1).
 * - `tipo`: lettura, scrittura, messaggio, navigazione;
 * - `esce`: manda dati FUORI (rete, messaggi, file condivisi): i suoi argomenti accettano solo valori `costante` o `digitato` (regola 4);
 *   `tool.run`, `mcp.call` e `mcp.read` contano come uscite, perché il catalogo non sa che cosa fa l'attrezzo: un dato letto verso un attrezzo è un
 *   rifiuto, mai una carta (più severo della tabella, che distingue gli attrezzi «che mandano fuori»: il registro degli attrezzi non lo dice);
 * - `interna`: scrittura nei dati di TALOS, che gli attrezzi del modello rileggono: un dato letto passa con la carta SEMPRE (Q3).
 * Regola 2 come elenco di AMMESSI (revisione EV-1, S4: un elenco di vietati lasciava passare `document_create`, `naviga`,
 * `notes_delete`…): `tool.run` chiama solo gli attrezzi di `ATTREZZI_AMMESSI`, letture dei dati di TALOS senza rete, file, figlie né
 * scritture; `mcp.call` nessuno, finché la forma non dice quali (il nome di un attrezzo MCP lo sceglie il server esterno); `mcp.read`
 * (forma del giudice, v3252) solo letture vere dei server MCP di riferimento, a nome esatto, e i suoi argomenti CONTANO COME USCITA
 * (`esce`): il server è esterno, un dato letto negli argomenti lo raggiungerebbe senza passare da `capacita.rete`. Tutto il resto è fuori
 * per costruzione, qualunque cosa dica il manifesto, e prima ancora le categorie della regola 2 (shell e processi, computer use,
 * `app_settings`, file, figlie, chiavi…). Il codice è `AUTORITA_NON_DISPONIBILE`, lo stesso di una capacità che il catalogo non conosce.
 * Come Hermes, la lista degli attrezzi che un'estensione non può toccare sta in un posto solo e vince su ciò che l'estensione dichiara
 * (`hermes-agent-2026-12-02/website/docs/developer-guide/desktop-plugin-sdk.md:9-12`, un solo registro per tutti).
 */

export const ID_CATALOGO_CAPACITA = 'talos:capacita/1';

const lettura = Object.freeze({ tipo: 'lettura', esce: false, interna: false, bersaglio: false });
/** @type {Readonly<Record<string, { tipo: string, esce: boolean, interna: boolean, bersaglio: boolean, rete?: boolean }>>} */
export const CAPACITA = Object.freeze({
  'tasks.list': lettura, 'notes.list': lettura, 'memory.search': lettura,
  'library.list': lettura, 'sessions.list': lettura, 'projects.list': lettura, 'automations.status': lettura,
  'web.get': Object.freeze({ tipo: 'lettura', esce: true, interna: false, bersaglio: false, rete: true }),
  'mcp.read': Object.freeze({ tipo: 'lettura', esce: true, interna: false, bersaglio: true }),
  'files.read': lettura,
  ...Object.fromEntries(['tasks.create', 'tasks.setStatus', 'notes.create', 'notes.update', 'memory.create']
    .map((n) => [n, Object.freeze({ tipo: 'scrittura', esce: false, interna: true, bersaglio: false })])),
  'chat.send': Object.freeze({ tipo: 'messaggio', esce: false, interna: false, bersaglio: false }),
  'link.open': Object.freeze({ tipo: 'navigazione', esce: true, interna: false, bersaglio: false }),
  'tool.run': Object.freeze({ tipo: 'scrittura', esce: true, interna: false, bersaglio: true }),
  'mcp.call': Object.freeze({ tipo: 'scrittura', esce: true, interna: false, bersaglio: true }),
});

/** @param {unknown} nome */
export function capacitaDi(nome) {
  return typeof nome === 'string' && Object.hasOwn(CAPACITA, nome) ? CAPACITA[nome] : null;
}

/* nomi interi e prefissi, dopo aver portato il nome a minuscole con `_` al posto di `-`, `.` e spazi */
const FUORI_ESATTI = new Set(['shell', 'bash', 'sh', 'cmd', 'powershell', 'pwsh', 'exec', 'process_output', 'prova', 'scrivi', 'file_edit', 'file_write', 'write_file',
  'edit_file', 'apply_patch', 'file_changes_undo', 'delega_sottotask', 'ask_child', 'child_control', 'chatgpt_account', 'tool_create', 'creations', 'creazioni']);
const FUORI_PREFISSI = ['computer_use', 'app_settings', 'workflow', 'automation_create', 'automation_update', 'automation_control', 'remote_', 'remoto_', 'provider_',
  'local_model', 'terminal', 'terminale', 'process_', 'processo_'];
const FUORI_PAROLE = ['secret', 'segret', 'api_key', 'apikey', 'chiave', 'chiavi', 'keys', 'credential', 'credenzial', 'token', 'password', 'permess', 'permission',
  'hook', 'ganci', 'gancio', 'keyring', 'portachiavi'];

/** Vero se un nome tocca una categoria della regola 2 (shell, computer use, file, figlie, chiavi…), in qualunque grafia. */
export function nomeDiUnaCategoriaVietata(nome) {
  if (typeof nome !== 'string' || nome.trim() === '') return true;
  const n = nome.trim().toLowerCase().replace(/[-.\s/]+/gu, () => '_');
  if (FUORI_ESATTI.has(n)) return true;
  if (FUORI_PREFISSI.some((p) => n.startsWith(p))) return true;
  return FUORI_PAROLE.some((p) => n.includes(p));
}

/**
 * Gli attrezzi che una creazione può chiamare, per capacità; il nome si confronta com'è, senza grafie alternative.
 * `tool.run`: gli attrezzi del nucleo che leggono i dati di TALOS (`kernel/talosHarness.mjs`, nomi degli attrezzi), e nient'altro.
 */
export const ATTREZZI_AMMESSI = Object.freeze({
  'tool.run': Object.freeze(['time_now', 'notes_find', 'notes_read', 'tasks_find', 'memory_find', 'library_find', 'library_read', 'conversation_search',
    'research_find', 'research_read', 'goal_status', 'automation_list', 'automation_runs']),
  'mcp.call': Object.freeze([]),
  /* `mcp.read`: le letture dei server MCP di riferimento, ora (`time`) e grafo della memoria (`memory`), senza rete né file; come
     `tools.include` di Hermes, chi non è nell'elenco non esiste. */
  'mcp.read': Object.freeze(['get_current_time', 'read_graph', 'search_nodes', 'open_nodes']),
});

/**
 * Vero se un attrezzo è fuori per costruzione (regola 2), anche se il manifesto lo dichiara: per `tool.run`, `mcp.call` e `mcp.read` ogni
 * nome fuori da `ATTREZZI_AMMESSI`; per ogni altra capacità tutto (si chiude).
 * @param {unknown} nome @param {string} [capacita]
 */
export function attrezzoFuoriPerCostruzione(nome, capacita = 'tool.run') {
  if (nomeDiUnaCategoriaVietata(nome)) return true;
  const ammessi = Object.hasOwn(ATTREZZI_AMMESSI, capacita) ? ATTREZZI_AMMESSI[capacita] : [];
  return !ammessi.includes(/** @type {string} */ (nome));
}

/**
 * Le capacità dichiarate in un manifesto (`capacita.legge`, `capacita.fa`, `capacita.rete`, già nella forma di `schema.mjs`) contro il
 * catalogo: ogni voce sconosciuta o fuori per costruzione è `AUTORITA_NON_DISPONIBILE`; una scrittura fra le letture, una lettura fra le
 * azioni o un `web.get` su un dominio che `rete` non dichiara sono `capacitaNonDichiarata`.
 * @param {{ legge?: any[], fa?: any[], rete?: string[] }} dichiarate
 * @returns {{ codice: string, percorso: string, messaggio: string }[]}
 */
export function controllaCapacitaDichiarate(dichiarate) {
  const errori = [];
  const rete = new Set(Array.isArray(dichiarate?.rete) ? dichiarate.rete : []);
  const voce = (v, i, dove, tipiAmmessi) => {
    const percorso = `/capacita/${dove}/${i}`;
    const def = capacitaDi(v?.capacita);
    if (!def) { errori.push({ codice: 'AUTORITA_NON_DISPONIBILE', percorso, messaggio: `The capability ${String(v?.capacita)} is outside talos:capacita/1.` }); return; }
    if (!tipiAmmessi.includes(def.tipo)) { errori.push({ codice: 'capacitaNonDichiarata', percorso, messaggio: `${v.capacita} cannot be declared under ${dove}.` }); return; }
    if (def.bersaglio && attrezzoFuoriPerCostruzione(v.attrezzo, v.capacita)) {
      errori.push({ codice: 'AUTORITA_NON_DISPONIBILE', percorso: `${percorso}/attrezzo`, messaggio: `The tool ${String(v.attrezzo)} is outside every creation by construction.` });
      return;
    }
    if (def.rete && !(typeof v.dominio === 'string' && rete.has(v.dominio))) {
      errori.push({ codice: 'capacitaNonDichiarata', percorso: `${percorso}/dominio`, messaggio: 'A web read needs a domain declared in capacita.rete.' });
    }
  };
  (Array.isArray(dichiarate?.legge) ? dichiarate.legge : []).forEach((v, i) => voce(v, i, 'legge', ['lettura']));
  (Array.isArray(dichiarate?.fa) ? dichiarate.fa : []).forEach((v, i) => voce(v, i, 'fa', ['scrittura', 'messaggio', 'navigazione']));
  return errori;
}

/** L'origine `https://host[:porta]` di un indirizzo, o null se non è https. */
export function origineHttps(indirizzo) {
  if (typeof indirizzo !== 'string') return null;
  try {
    const u = new URL(indirizzo);
    return u.protocol === 'https:' && u.username === '' && u.password === '' ? u.origin : null;
  } catch {
    return null;
  }
}
