/*
 * G1 A2a (13/12/2026) — the shape of a child's result (`forma_risultato`), checked by the server.
 *   When the parent gives a JSON Schema, the child's final answer is parsed and validated; a failure gets exactly ONE correction
 *   turn in the same child, then the parent receives the raw text with the errors, never thrown away.
 *   Hermes does the same: `agent/subagents/output_schema.py:45` (the contract block), `:60` (extract_json_candidate), `:87`
 *   (validate_output, errors as "$.path: message", at most 10), `:109` (build_retry_message), one retry in
 *   `agent/subagents/child_run.py:568-608`. Hermes uses the `jsonschema` package; TALOS has no such dependency in the kernel
 *   copy of the phone, so this checks the common subset: type, enum, const, required, properties, additionalProperties: false,
 *   items, minItems, maxItems. A keyword outside the subset is not checked (it never fails an answer).
 *   A `forma_risultato` that is not a JSON object stays what it was in A1: a free-text description, never validated.
 */

const MASSIMO_ERRORI = 10;

/** The JSON Schema inside `forma_risultato`, or null when it is a free-text description. */
export function schemaDellaForma(forma) {
  if (typeof forma !== 'string') return null;
  try {
    const schema = JSON.parse(forma);
    return schema && typeof schema === 'object' && !Array.isArray(schema) ? schema : null;
  } catch {
    return null;
  }
}

/** The block appended to the child's task (Hermes `output_schema.py:45`). */
export function bloccoContrattoForma(schema) {
  return 'OUTPUT CONTRACT (machine-validated):\n'
    + 'Your FINAL response must be ONLY the JSON value that validates against this JSON Schema: no prose before or after it, '
    + 'no code fence, no explanation. Anything else costs a correction turn and, if it fails again, is handed to the caller unvalidated.\n'
    + JSON.stringify(schema, null, 2);
}

/** Fences and prose around the outermost `{...}` / `[...]` go away (Hermes `output_schema.py:60`). */
export function estraiJson(testo) {
  let grezzo = String(testo ?? '').trim();
  if (grezzo.startsWith('```')) {
    grezzo = grezzo.includes('\n') ? grezzo.slice(grezzo.indexOf('\n') + 1) : '';
    if (grezzo.trimEnd().endsWith('```')) grezzo = grezzo.trimEnd().slice(0, -3);
    grezzo = grezzo.trim();
    if (grezzo.toLowerCase().startsWith('json\n')) grezzo = grezzo.slice(5);
  }
  const tratti = [['{', '}'], ['[', ']']]
    .map(([apre, chiude]) => [grezzo.indexOf(apre), grezzo.lastIndexOf(chiude)])
    .filter(([inizio, fine]) => inizio >= 0 && fine > inizio)
    .sort((a, b) => a[0] - b[0])
    .map(([inizio, fine]) => grezzo.slice(inizio, fine + 1));
  for (const candidato of tratti) {
    try { JSON.parse(candidato); return candidato; } catch { /* the next span */ }
  }
  return tratti[0] ?? grezzo;
}

function tipoDi(valore) {
  if (valore === null) return 'null';
  if (Array.isArray(valore)) return 'array';
  if (typeof valore === 'number') return Number.isInteger(valore) ? 'integer' : 'number';
  return typeof valore;
}

function tipoAmmesso(tipo, valore) {
  const vero = tipoDi(valore);
  return tipo === vero || (tipo === 'number' && vero === 'integer');
}

function percorso(base, passo) {
  return typeof passo === 'number' ? `${base}[${passo}]` : `${base}.${passo}`;
}

function controlla(schema, valore, dove, errori) {
  if (!schema || typeof schema !== 'object' || errori.length >= MASSIMO_ERRORI) return;
  if (schema.type !== undefined) {
    const tipi = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!tipi.some((t) => tipoAmmesso(t, valore))) {
      errori.push(`${dove}: ${JSON.stringify(valore)} is not of type ${tipi.map((t) => `'${t}'`).join(', ')}`);
      return;
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((v) => JSON.stringify(v) === JSON.stringify(valore))) {
    errori.push(`${dove}: ${JSON.stringify(valore)} is not one of ${JSON.stringify(schema.enum)}`);
  }
  if (Object.hasOwn(schema, 'const') && JSON.stringify(schema.const) !== JSON.stringify(valore)) {
    errori.push(`${dove}: ${JSON.stringify(schema.const)} was expected`);
  }
  if (tipoDi(valore) === 'object') {
    for (const chiave of Array.isArray(schema.required) ? schema.required : []) {
      if (!Object.hasOwn(valore, chiave)) errori.push(`${dove}: '${chiave}' is a required property`);
    }
    const proprieta = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    for (const [chiave, sotto] of Object.entries(valore)) {
      if (Object.hasOwn(proprieta, chiave)) controlla(proprieta[chiave], sotto, percorso(dove, chiave), errori);
      else if (schema.additionalProperties === false) errori.push(`${dove}: additional property '${chiave}' is not allowed`);
    }
  }
  if (Array.isArray(valore)) {
    if (Number.isInteger(schema.minItems) && valore.length < schema.minItems) errori.push(`${dove}: should have at least ${schema.minItems} items`);
    if (Number.isInteger(schema.maxItems) && valore.length > schema.maxItems) errori.push(`${dove}: should have at most ${schema.maxItems} items`);
    if (schema.items && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
      valore.forEach((elemento, i) => controlla(schema.items, elemento, percorso(dove, i), errori));
    }
  }
}

/** `{ valido, json, errori }` — errors as "$.path: message", at most 10 (Hermes `output_schema.py:87`). */
export function validaForma(schema, testo) {
  const candidato = estraiJson(testo);
  if (!candidato.trim()) return { valido: false, json: undefined, errori: ['Response was empty: expected a JSON value matching the schema.'] };
  let json;
  try {
    json = JSON.parse(candidato);
  } catch (rotto) {
    return { valido: false, json: undefined, errori: [`Response is not valid JSON: ${rotto instanceof Error ? rotto.message : String(rotto)}`] };
  }
  const errori = [];
  controlla(schema, json, '$', errori);
  return { valido: errori.length === 0, json, errori: errori.slice(0, MASSIMO_ERRORI) };
}

/** The single correction turn (Hermes `output_schema.py:109`), with the contract again: a compaction may have cut it. */
export function messaggioCorrezioneForma(errori, schema) {
  return 'Your previous final response was rejected by the output contract validator. Validation errors:\n'
    + errori.map((e) => `- ${e}`).join('\n')
    + '\n\nReply with ONLY the corrected JSON value matching the OUTPUT CONTRACT schema below. No prose, no explanations.\n\n'
    + bloccoContrattoForma(schema);
}
