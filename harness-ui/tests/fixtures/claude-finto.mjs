// Fixture di conformità stdio CLI 2.1.345. Solo stdin/stdout, nessun accesso di rete.
import { createInterface } from 'node:readline';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { setTimeout as pausa } from 'node:timers/promises';
const [modo, diario, ...args] = process.argv.slice(2);
const id = args[args.indexOf(args.includes('--resume') ? '--resume' : '--session-id') + 1];
const registra = dato => appendFileSync(diario, JSON.stringify(dato) + '\n');
const invia = dato => process.stdout.write(JSON.stringify(dato) + '\n');
const evento = event => invia({ type: 'stream_event', session_id: id, event });
const chiedi = input => invia({ type: 'control_request', request_id: 'r1',
  request: { subtype: 'can_use_tool', tool_use_id: 'tool_1', tool_name: 'Write', input } });
let risposte = 0;
// Giro 4: gli strumenti che la carta deve dire a parole, più uno che non conosce.
const carte = [['Write', { file_path: 'note.txt', content: 'abc' }],
  ['Edit', { file_path: 'note.txt', old_string: 'abc', new_string: 'abd', replace_all: true }],
  ['MultiEdit', { file_path: 'note.txt', edits: [{ old_string: 'uno', new_string: 'due' }, { old_string: 'tre', new_string: 'quattro' }] }],
  ['Bash', { command: 'npm test', description: 'Lancia le prove', timeout: 60000 }],
  ['Read', { file_path: 'note.txt', offset: 2, limit: 5 }],
  ['Glob', { pattern: '**/*.md', path: 'docs' }],
  ['Grep', { pattern: 'TODO', glob: '*.js', output_mode: 'content' }],
  ['WebFetch', { url: 'https://example.org/a', prompt: 'Riassumi' }],
  ['WebSearch', { query: 'meteo Catania', allowed_domains: ['example.org'] }],
  ['NotebookEdit', { notebook_path: 'analisi.ipynb', new_source: 'print(1)', cell_type: 'code', edit_mode: 'insert' }],
  ['TodoWrite', { todos: [{ content: 'uno', status: 'pending' }] }]];
// Giro 2 della riga 308 (B3): in «dove» anche una serie di richieste, una dopo l'altra, nello stesso processo.
let coda = [], nDove = 0;
const chiediDove = () => {
  const [nome, input] = coda.shift();
  nDove += 1;
  invia({ type: 'control_request', request_id: 'r' + nDove, request: { subtype: 'can_use_tool', tool_use_id: 'tool_' + nDove, tool_name: nome, input } });
};
const chiediCarta = n => invia({ type: 'control_request', request_id: 'c' + n,
  request: { subtype: 'can_use_tool', tool_use_id: 'carta_' + n, tool_name: carte[n][0], input: carte[n][1] } });
const fine = () => invia({ type: 'result', subtype: 'success', is_error: false, session_id: id,
  result: 'Caffè pronto', total_cost_usd: 0.012, num_turns: 2, usage: { input_tokens: 26, output_tokens: 5 } });
registra({ cwd: process.cwd(), pid: process.pid, args, chiavi: Object.keys(process.env) });
for await (const linea of createInterface({ input: process.stdin })) {
  if (modo === 'unicode' && /[^\x00-\x7f]/u.test(linea)) process.exit(23);
  const m = JSON.parse(linea);
  registra(m);
  if (m.type === 'control_request') {
    invia({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
    continue;
  }
  if (m.type === 'control_response') {
    if (modo === 'carte') { if (++risposte < carte.length) chiediCarta(risposte); else fine(); continue; }
    if (modo === 'dove' && coda.length) { chiediDove(); continue; }
    if (modo === 'ripetuta' && ++risposte === 1) { chiedi({ file_path: 'altra.txt' }); continue; }
    if (modo === 'fermoDopoCarta') continue;
    if (modo === 'due') { if (m.response.request_id === 'due') fine(); continue; }
    if (modo === 'ignota') { fine(); continue; }
    invia({ type: 'user', session_id: id, message: { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 'tool_1', content: [{ type: 'text', text: 'esito' }], is_error: m.response.response.behavior !== 'allow' },
    ] } });
    invia({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'five_hour',
      utilization: 0.83, resetsAt: 1800000000 } });
    fine();
    continue;
  }
  if (m.type !== 'user') process.exit(22);
  if (modo === 'nipote') {
    const nipote = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 6500)'],
      { stdio: 'ignore', windowsHide: true, detached: true });
    nipote.unref();
    registra({ nipote: nipote.pid });
    continue;
  }
  if (modo === 'ambiente') {
    // Sentinelle sintetiche verificate solo nel finto, senza scrivere valori nel diario.
    // Cura 2 riga 308, R1: arrivano solo le ammesse (con CLAUDE_CODE_OAUTH_TOKEN, la credenziale dell'abbonamento di claude);
    // le chiavi API, il bearer e le chiavi degli altri fornitori no.
    for (const k of ['CLAUDE_CONFIG_DIR', 'HTTPS_PROXY', 'CLAUDE_CODE_OAUTH_TOKEN']) if (process.env[k] !== 'non pubblicare') process.exit(24);
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENROUTER_API_KEY']) {
      if (k in process.env) process.exit(25);
    }
    fine(); continue;
  }
  if (modo === 'unicode') { chiedi({ content: m.message.content }); continue; }
  if (modo === 'attivo') {
    for (let i = 0; i < 6; i++) {
      await pausa(180);
      evento({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'a' } });
    }
    fine(); continue;
  }
  // Riga 308, D3: come un modello che, ripresa la sessione, riprende anche una richiesta rimasta a metà, se nessuno gli dice che è
  // annullata. Ogni esecuzione si conta nel diario; «LENTA» resta a metà finché arriva lo Stop.
  if (modo === 'esegue') {
    const trascritto = diario + '.' + id;
    const testo = m.message.content;
    const annullata = testo.startsWith('[Note from TALOS') && /cancelled/u.test(testo.slice(0, testo.indexOf(']') + 1));
    const richiesta = annullata ? testo.slice(testo.indexOf(']') + 1).trim() : testo;
    const storia = existsSync(trascritto) ? readFileSync(trascritto, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
    const sospese = [];
    for (const v of storia) { if (v.annullate) sospese.length = 0; else if (v.fatta) sospese.splice(sospese.indexOf(v.fatta), 1); else sospese.push(v.richiesta); }
    const nota = v => appendFileSync(trascritto, JSON.stringify(v) + '\n');
    if (annullata) nota({ annullate: true });
    for (const s of annullata ? [] : sospese) { registra({ eseguita: s }); nota({ fatta: s }); }
    nota({ richiesta });
    invia({ type: 'assistant', session_id: id, message: { role: 'assistant', content: [{ type: 'text', text: 'inizio' }] } });
    if (richiesta.startsWith('LENTA')) continue;
    registra({ eseguita: richiesta }); nota({ fatta: richiesta });
    fine(); continue;
  }
  if (modo === 'dove') {
    const dati = JSON.parse(m.message.content);
    coda = dati.serie ?? [[dati.nome, dati.input]];
    chiediDove();
    continue;
  }
  if (modo === 'credenziali') { chiedi({ file_path: '~/.claude/.credentials.json' }); continue; }
  if (modo === 'segretoCarta') { chiedi({ content: 'sk-ant-FINTA123456' }); continue; }
  if (modo === 'segretoStrumento') {
    invia({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tool', name: 'Write',
      input: { file_path: 'note.txt', content: 'sk-ant-ARGOMENTO123' } }] } });
    invia({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool', content: 'scritto sk-ant-ESITO123' }] } });
    fine(); continue;
  }
  if (modo === 'ripetuta') { chiedi({ file_path: 'prima.txt' }); continue; }
  if (modo === 'annulla') {
    chiedi({ file_path: 'prima.txt' });
    await pausa(80);
    invia({ type: 'control_cancel_request', request_id: 'r1' });
    continue;
  }
  if (modo === 'tettoByte') {
    // Ogni riga è corta. In totale 33 MiB UTF-8 ma meno di 17 milioni di caratteri.
    const riga = JSON.stringify({ type: 'system', dati: 'è'.repeat(131072) }) + '\n';
    for (let i = 0; i < 132; i++) if (!process.stdout.write(riga)) await once(process.stdout, 'drain');
    fine(); continue;
  }
  if (modo === 'dopoFine') { fine(); chiedi({ file_path: 'tardi.txt' }); continue; }
  if (modo === 'morte') { process.stderr.write('NON PUBBLICARE'); process.exit(7); }
  if (modo === 'login') { invia({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' }); process.exitCode = 1; break; }
  if (modo === 'login2') { invia({ type: 'assistant', error: 'authentication_failed', message: { content: [{ type: 'text', text: 'NON PUBBLICARE' }] } }); break; }
  if (modo === 'malformato') { process.stdout.write('{"x":\n'); continue; }
  if (modo === 'troppo') { process.stdout.write('x'.repeat(2 ** 21)); continue; }
  if (modo === 'schema') { evento({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: {} } }); continue; }
  if (modo === 'blocco') { process.on('SIGTERM', () => {}); setInterval(() => {}, 5000); continue; }
  if (modo === 'senzaId') { invia({ type: 'system', subtype: 'init' }); fine(); continue; }
  if (modo === 'senzaTipo') { invia({ contenuto: 'guasto' }); fine(); continue; }
  if (modo === 'corto') {
    evento({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 's' } });
    invia({ type: 'result', session_id: id, result: 's', is_error: false, subtype: 'success' }); continue;
  }
  if (modo === 'extra') {
    invia({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType: 'seven_day_opus',
      overageStatus: 'allowed_warning', overageResetsAt: 1800000001, raw: 'NON PUBBLICARE' } });
    fine(); continue;
  }
  if (modo === 'due') {
    for (const nome of ['uno', 'due']) invia({ type: 'control_request', request_id: nome,
      request: { subtype: 'can_use_tool', tool_use_id: nome, tool_name: 'Write', input: { file_path: nome } } });
    continue;
  }
  invia({ type: 'system', subtype: 'init', session_id: modo === 'diversa' ? 'altra' : id, model: 'opus', apiKeySource: 'non pubblicare' });
  if (modo === 'vuoto') process.exit(0);
  if (modo === 'carte') { risposte = 0; chiediCarta(0); continue; }
  if (modo === 'ignota') { invia({ type: 'control_request', request_id: 'r2', request: { subtype: 'future' } }); continue; }
  if (modo === 'riservato') {
    for (const text of ['Test sk-a', 'nt-FAKE123abcde', 'xyz.']) evento({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
    fine(); continue;
  }
  if (modo === 'limiteAssistente') {
    invia({ type: 'assistant', error: 'rate_limit', message: { content: [{ type: 'text', text: 'NON PUBBLICARE' }] } });
    process.exit(1);
  }
  if (modo === 'soloRisultato') { fine(); continue; }
  if (modo === 'limite') {
    invia({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: 1800000000, utilization: 1, raw: 'NON PUBBLICARE' } });
    invia({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['rate limit'] });
    break;
  }
  if (modo === 'completo') {
    invia({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'Penso' }, { type: 'text', text: 'Caffè pronto' }] } });
    fine(); continue;
  }
  evento({ type: 'message_start', message: { id: 'm1' } });
  evento({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Penso' } });
  evento({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Caffè ' } });
  evento({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'pronto' } });
  evento({ type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'tool_1', name: 'Write', input: {} } });
  invia({ type: 'assistant', message: { id: 'm1', content: [{ type: 'thinking', thinking: 'Penso' }, { type: 'text', text: 'Caffè pronto' },
    { type: 'tool_use', id: 'tool_1', name: 'Write', input: { file_path: 'note.txt', content: 'abc' } }] } });
  invia({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Write', tool_use_id: 'tool_1',
    input: { file_path: 'note.txt', content: 'abc' }, permission_suggestions: [{ type: 'setMode', mode: 'bypassPermissions' }] } });
  if (modo === 'morteCarta') setTimeout(() => process.exit(7), 70);
}
