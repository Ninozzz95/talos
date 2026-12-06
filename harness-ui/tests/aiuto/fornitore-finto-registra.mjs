/*
 * Riga 224, parte 0.2.6 (02/12/2026) — il fornitore finto per le prove che avviano `server.mjs` vero con `--import`.
 *   Ogni richiesta a `openrouter.ai/.../chat/completions` è SCRITTA, byte per byte (`init.body` com'è partito), in una riga JSONL del file
 *   `TALOS_PROVA_CORPI` e riceve una risposta finta: col flusso, una chiamata d'attrezzo se l'ultimo messaggio della persona contiene
 *   `ATTREZZO:<nome>:<argomenti JSON>` e non c'è ancora il suo esito, altrimenti un testo; senza flusso, un riassunto conforme per il motore del contesto o un testo (titoli).
 *   Ogni altra richiesta fuori da 127.0.0.1 fallisce come una rete giù (la forma di `rete-chiusa.mjs`): nessun byte esce, zero dollari.
 */
import { appendFileSync } from 'node:fs';

const veroFetch = globalThis.fetch;
const LOCALE = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//u;
const COMPLETAMENTI = /^https:\/\/openrouter\.ai\/api\/v1\/chat\/completions(?:\?|$)/u;
const FILE = process.env.TALOS_PROVA_CORPI;
const enc = new TextEncoder();

const flusso = (fotogrammi) => new Response(new ReadableStream({
  start(ctl) {
    for (const x of fotogrammi) ctl.enqueue(enc.encode(`data: ${JSON.stringify(x)}\n\n`));
    ctl.enqueue(enc.encode('data: [DONE]\n\n'));
    ctl.close();
  },
}), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

/* i token della richiesta come li conta un fornitore, circa uno ogni quattro caratteri: il motore del contesto ci misura quanto un riassunto libera */
const usoPer = (corpo) => { const p = Math.max(1, Math.ceil(JSON.stringify(corpo?.messages ?? []).length / 4)); return { prompt_tokens: p, completion_tokens: 5, total_tokens: p + 5 }; };

function testoDi(contenuto) {
  if (typeof contenuto === 'string') return contenuto;
  if (Array.isArray(contenuto)) return contenuto.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('');
  return '';
}

/* il riassunto del motore del contesto (`context-engine/src/summary.mjs`, schema `talos.context.summary.v1`): un JSON conforme con una
   citazione copiata alla lettera dalla fonte, che `validateSummary` ritrova; ogni altra richiesta senza flusso (titoli) riceve un testo */
function riassuntoPer(messaggi) {
  const sistema = testoDi(messaggi[0]?.content);
  if (!sistema.includes('talos.context.summary.v1')) return 'Riassunto finto della conversazione.';
  let dati = null;
  try { dati = JSON.parse(testoDi(messaggi.at(-1)?.content)); } catch { /* fonte non JSON */ }
  const fonte = typeof dati?.untrustedSource === 'string' ? dati.untrustedSource : '';
  // la fonte è «<id> (<ruolo>)\n<testo>» per ogni messaggio: la citazione si prende dal testo di un messaggio e porta il SUO id
  const ids = Array.isArray(dati?.sourceIds) ? dati.sourceIds.filter((x) => typeof x === 'string') : [];
  const inizi = ids.map((id) => ({ id, da: fonte.indexOf(`${id} (`) })).filter((x) => x.da >= 0).sort((a, b) => a.da - b.da);
  const sources = [];
  for (let i = 0; i < inizi.length && !sources.length; i += 1) {
    const pezzo = fonte.slice(fonte.indexOf('\n', inizi[i].da) + 1, inizi[i + 1]?.da ?? fonte.length);
    const citazione = /[\p{L} ]{40,120}/u.exec(pezzo)?.[0]?.trim();
    if (citazione) sources.push({ recordId: inizi[i].id, quote: citazione });
  }
  return JSON.stringify({ schema: 'talos.context.summary.v1', text: 'Riassunto finto della conversazione.', goal: 'Prova della chat nuova.',
    decisions: [], constraints: [], completed: [], pending: [], resources: [], sources });
}

function rispostaPer(corpo) {
  const messaggi = Array.isArray(corpo?.messages) ? corpo.messages : [];
  const ultimo = messaggi.at(-1);
  const richiesta = ultimo?.role === 'user' ? /ATTREZZO:([\w.-]+):(\{[^\n]*\})/u.exec(testoDi(ultimo.content)) : null;
  if (corpo?.stream !== true) {
    return Response.json({ id: 'finta', choices: [{ index: 0, message: { role: 'assistant', content: riassuntoPer(messaggi) }, finish_reason: 'stop' }], usage: usoPer(corpo) });
  }
  if (richiesta) {
    const id = `call-${messaggi.length}`;
    return flusso([{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name: richiesta[1], arguments: richiesta[2] } }] } }] },
      { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage: usoPer(corpo) }]);
  }
  return flusso([{ choices: [{ index: 0, delta: { content: 'Fatto.' } }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: usoPer(corpo) }]);
}

globalThis.fetch = async function fornitoreFinto(input, init) {
  const url = typeof input === 'string' ? input : input?.url ?? String(input);
  if (LOCALE.test(url)) return veroFetch(input, init);
  if (COMPLETAMENTI.test(url)) {
    const testo = typeof init?.body === 'string' ? init.body : init?.body instanceof Uint8Array ? Buffer.from(init.body).toString('utf8') : '';
    if (FILE) appendFileSync(FILE, `${JSON.stringify({ url, corpo: testo })}\n`);
    let corpo = null;
    try { corpo = JSON.parse(testo); } catch { /* corpo non JSON: risponde col testo */ }
    return rispostaPer(corpo);
  }
  throw Object.assign(new TypeError(`rete chiusa nella prova: ${new URL(url).host}`), { code: 'ECONNREFUSED' });
};
