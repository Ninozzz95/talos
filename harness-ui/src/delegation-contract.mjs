// Server-owned capability ceiling, persisted in the existing task journal.
// This is not an OS sandbox: journals and application caches still persist.
const SCHEMA = 'talos.delegation.v1';
const LETTURE = new Set([
  'elenca', 'cerca', 'leggi', 'naviga', 'web_search', 'time_now', 'carica_skill', 'process_output',
  'library_find', 'library_read', 'library_file_origin',
  'notes_find', 'notes_read', 'tasks_find', // C5: *_find accorpa l'elenco e la ricerca della sezione
  'memory_find', 'research_find', 'research_read',
  'conversation_search', 'ask_parent', 'answer_parent_question',
  'tool_search', 'tool_describe', // C5 attrezzi differiti: il catalogo si legge; `tool_call` si giudica sull'attrezzo vero
  'view_image', // owner 27/10/2026: guardare un'immagine è una lettura
  'talos_help', // revisione del blocco 25 (R9): leggere la guida di TALOS è una lettura, anche per una figlia in sola lettura
  'allegati_spazio', // riga 8 (PC 0.2.7): lo spazio degli allegati è una lettura
]);

/*
 * G1 A1 (13/12/2026): contract v2. It adds the agent that runs the child, a group id, the context the parent hands over,
 * the shape of the result and the reasoning effort; every v2 field is optional except the mode. v1 stays strict and is still
 * written when no v2 field is set, so a session without an agent stays readable by an older TALOS. Field names follow Hermes
 * tools/delegate_task_tool.py:149 (context), :154 (output_schema), :170 (group) and Codex multi_agents_spec.rs:651 (agent_type),
 * :670 (reasoning_effort).
 * G1 A2a (13/12/2026): `fork` (only `true`): the child starts from the parent's history (Codex multi_agents_spec.rs:657
 * fork_context; Claude Code CHANGELOG.md:3351).
 */
const SCHEMA_V2 = 'talos.delegation.v2';
const MODALITA = ['lettura', 'modifica'];
export const SFORZI_DELEGA = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
/* G1 A2a round 2 (judge v3765): exported so the kernel refuses a too-long field with DELEGATION_INVALID before any child starts */
export const MASSIMI_TESTO_DELEGA = Object.freeze({ agente: 200, gruppo: 200, contesto: 20_000, forma_risultato: 4_000 });
const TESTO_V2 = MASSIMI_TESTO_DELEGA;
const CHIAVI_V2 = ['schema', 'modalita', 'agente', 'gruppo', 'contesto', 'forma_risultato', 'sforzo', 'fork', 'attrezzi'];
/*
 * G1 A2b (13/12/2026): `attrezzi`, the tool list of an agent profile. It only narrows what the mode already allows (Claude Code
 * CHANGELOG.md:10658 agent `tools`; Codex role.rs:1-4; pi agents.ts:10-18). Talking to the parent and reading the tool catalog
 * stay open, so a profile cannot cut the child off from the one who delegated it.
 */
const ATTREZZI_SEMPRE = new Set(['ask_parent', 'answer_parent_question', 'tool_search', 'tool_describe']);
const NOME_ATTREZZO = /^[A-Za-z0-9_.:-]{1,64}$/;

function attrezziValidi(v) {
  return Array.isArray(v) && v.length <= 64 && v.every(n => typeof n === 'string' && NOME_ATTREZZO.test(n));
}

function testoValido(v, massimo) {
  return typeof v === 'string' && v.length > 0 && v.length <= massimo;
}

function contrattoValido(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c) || !MODALITA.includes(c.modalita)) return false;
  if (c.schema === SCHEMA) return Object.keys(c).every(k => k === 'schema' || k === 'modalita');
  if (c.schema !== SCHEMA_V2 || Object.keys(c).some(k => !CHIAVI_V2.includes(k))) return false;
  for (const [campo, massimo] of Object.entries(TESTO_V2)) {
    if (Object.hasOwn(c, campo) && !testoValido(c[campo], massimo)) return false;
  }
  if (Object.hasOwn(c, 'agente') && c.agente.trim() !== c.agente) return false;
  if (Object.hasOwn(c, 'fork') && c.fork !== true) return false;
  if (Object.hasOwn(c, 'attrezzi') && !attrezziValidi(c.attrezzi)) return false;
  return !Object.hasOwn(c, 'sforzo') || SFORZI_DELEGA.includes(c.sforzo);
}

/** null = no contract (legacy task), 'invalida' = present but malformed (fail closed), otherwise a copy. */
export function leggiContrattoDelega(task) {
  if (!task || typeof task !== 'object' || !Object.hasOwn(task, 'contrattoDelega')) return null;
  const c = task.contrattoDelega;
  if (!contrattoValido(c)) return 'invalida';
  return Object.hasOwn(c, 'attrezzi') ? { ...c, attrezzi: [...c.attrezzi] } : { ...c };
}

/** Missing metadata is legacy; present but invalid metadata fails closed. */
export function modalitaDelega(task) {
  const c = leggiContrattoDelega(task);
  return c === null || c === 'invalida' ? c : c.modalita;
}

/** The writer never stores a malformed contract: a bad field throws DELEGATION_CONTRACT_INVALID. */
export function creaContrattoDelega({ modalita, agente, gruppo, contesto, formaRisultato, sforzo, fork, attrezzi } = {}) {
  const extra = {
    agente, gruppo, contesto, forma_risultato: formaRisultato, sforzo, fork: fork === false ? undefined : fork,
    attrezzi: Array.isArray(attrezzi) ? [...attrezzi] : attrezzi,
  };
  const presenti = Object.entries(extra).filter(([, v]) => v !== undefined);
  const contratto = presenti.length === 0
    ? { schema: SCHEMA, modalita }
    : { schema: SCHEMA_V2, modalita, ...Object.fromEntries(presenti) };
  if (!contrattoValido(contratto)) {
    const campo = presenti.find(([k, v]) => !contrattoValido({ schema: SCHEMA_V2, modalita: 'modifica', [k]: v }))?.[0] ?? 'modalita';
    throw new Error(`DELEGATION_CONTRACT_INVALID: the field "${campo}" of the delegation contract is not valid`);
  }
  return contratto;
}

export function delegaLimitata(task) {
  const modo = modalitaDelega(task);
  return modo !== null && modo !== 'modifica';
}

export function consenteAttrezzoDelega(task, nome) {
  const c = leggiContrattoDelega(task);
  if (c === 'invalida') return false;
  if (c !== null && c.modalita === 'lettura' && !LETTURE.has(nome)) return false;
  return c === null || !Array.isArray(c.attrezzi) || ATTREZZI_SEMPRE.has(nome) || c.attrezzi.includes(nome);
}
