// Real supervisor in the runner, injectable HTTP boundary for the offline conformance suite.
import { isDeepStrictEqual } from 'node:util';
import { statfsSync } from 'node:fs';
import { basename } from 'node:path';
import { azioneSlot, creaFotoConversazioni } from '../src/foto-conversazioni.mjs';
import { identitaFoto } from '../src/archivio-foto.mjs';
import { profiloLocale, ragionamentoLocale } from '../src/compito-locale.mjs';
import { separaRagionamentoNelTesto } from '../src/kernel/ragionamento-nel-testo.mjs';
import { argomentiDelCompito, MAX_RICOPIA, tagliataAlLimite } from './banco-regole.mjs';

async function post(sup, url, body) {
  const r = await sup.request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(900_000), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
  return r.json();
}

const chat = (sup, body) => post(sup, '/v1/chat/completions', { temperature: 0, seed: 42, cache_prompt: true, ...body });
const argomentiAttesi = { first: 'AMBER-17', last: 'KITE-82' };
const lookup = { type: 'function', function: { name: 'lookup', description: 'Look up a ticket using the two archive keys.',
  parameters: { type: 'object', properties: { first: { type: 'string' }, last: { type: 'string' } }, required: ['first','last'] } } };
// The history fills the same share of window A at every A: 125/256 of it in ' note' (32000 at 64K), and the long
// prefix must reach half of that (16000 at 64K). With a fixed 32000 a 32768 window kept ~700 tokens for the tools,
// the question and 256 answer tokens, an overflow only the loaded model would reveal; scaling keeps the 64K run
// byte-identical and gives 32K the same ~16K of headroom. A is a multiple of 1024, so both numbers are integers.
export const MINIMA_FINESTRA_A = 16384;
const notePer = A => A * 125 / 256;
const prefissoMinimo = A => A * 125 / 512;
const storiaPer = A => [
  { role: 'user', content: 'Keep these keys. First archive key is AMBER-17.\n' + ' note'.repeat(notePer(A)) + '\nLast archive key is KITE-82.' },
  { role: 'assistant', content: 'Saved both archive keys.' },
];
const domanda = 'Call lookup once with the first and last archive keys. Then reply with exactly FIRST / LAST / TICKET using the two keys and the tool result, without other words.';
const modelId = 'crescita';
// Banco GPU 18/12 (LFM2.5-24B-A2B, b12359): with thinking_budget_tokens 0 llama.cpp only forces the end tag
// (server-common.cpp:1685-1695) and this model goes on reasoning in the visible text ("\n\nWe need to keep the keys…"), so
// 256 and 64 answer tokens ran out on every run of cures 3 and 4 (cure 5 that night: reasoning off 0/12, on 12/12). The
// setup and measured calls let the model think in its own channel, bounded, with room for the answer after it.
const PENSIERO_BANCO = 2048;
const ragionaNelCanale = risposta => ({ thinking_budget_tokens: PENSIERO_BANCO, max_tokens: PENSIERO_BANCO + risposta });

export function compitiAlMinuto(righe) {
  if (!righe.length || righe.some(r => !Number.isFinite(r.ms) || r.ms <= 0)) return null;
  const riusciti = righe.filter(r => r.riuscito === true && !r.errore && !r.tagliata).length;
  return 60_000 * riusciti / righe.reduce((s,r) => s + r.ms, 0);
}

function fotoDiProva(sup, cartella, discoLibero) {
  return creaFotoConversazioni({ cartella, motore: { stato: sup.status, slot: (azione, filename) => azioneSlot(sup, azione, filename) },
    discoLibero: discoLibero ?? (() => { const s = statfsSync(cartella); return s.bavail * s.bsize; }),
    // Here, and only here, try a candidate before it has a passing comparison.
    migrazioneVerificata: () => true,
    identita: modello => {
      const s = sup.status();
      return identitaFoto({ modello, build: s.firmaScheda, finestra: s.windowTokens, motore: s.motore.variante });
    } });
}

// Says which check failed and the values seen; never the prompt text or a user path.
const caduto = (messaggio, code, dettaglio) => Object.assign(new Error(messaggio + ': ' + code + ' '
  + JSON.stringify(dettaglio)), { code, dettaglio });
const numero = n => typeof n === 'number' ? n : null;
const contatore = n => Number.isSafeInteger(n) && n >= 0;
function controllaPrefisso(risposta, finestra) {
  const scelta = risposta.choices?.[0];
  const { content: contenuto, tool_calls: chiamate } = scelta?.message ?? {};
  const { prompt_n: promptN, cache_n: cacheN } = risposta.timings ?? {};
  // b12359 counts only the newly evaluated tokens in prompt_n; an omitted cache_n means nothing was reused.
  const riusati = cacheN === undefined ? 0 : cacheN;
  const minimo = prefissoMinimo(finestra);
  // Counters before the preview, so the 200-character cut of the JSONL message never hides them.
  const dettaglio = { finishReason: typeof scelta?.finish_reason === 'string' ? scelta.finish_reason.slice(0, 24) : null,
    promptN: numero(promptN), cacheN: numero(cacheN), minimo, finestra,
    contenuto: typeof contenuto === 'string' ? Array.from(contenuto).slice(0, 40).join('') : null };
  // READY only acknowledges the setup, after any closed reasoning; the measured call and answer stay exact.
  const testo = typeof contenuto === 'string' ? separaRagionamentoNelTesto(contenuto).testo.trim() : '';
  const code = dettaglio.finishReason !== 'stop' ? 'PREFIX_NOT_STOPPED'
    : !(chiamate == null || (Array.isArray(chiamate) && chiamate.length === 0)) ? 'PREFIX_TOOL_CALLS'
    : !/^READY[.!]?$/iu.test(testo) ? 'PREFIX_NOT_READY'
    : !contatore(promptN) ? 'PREFIX_NO_PROMPT_N'
    : !contatore(riusati) ? 'PREFIX_BAD_CACHE_N'
    : promptN + riusati < minimo ? 'PREFIX_TOO_SHORT'
    : promptN + riusati > finestra ? 'PREFIX_OVER_WINDOW' : null;
  if (code) throw caduto('Incomplete long prefix', code, dettaglio);
}

// The 64K and 96K slots keep the names and details the product checks use; any other window is generic, with the window asked.
function controllaSlot(lato, finestra, aperto, firmaPrima) {
  const k = lato === 'A' ? finestra === 65536 && '64K' : finestra === 98304 && '96K';
  const finestraGiusta = aperto.windowTokens === finestra;
  const firmaGiusta = lato === 'A' ? Boolean(aperto.firmaMigrazione) : aperto.firmaMigrazione === firmaPrima;
  if (finestraGiusta && firmaGiusta) return;
  const nome = k ? `SLOT_${k}` : `SLOT_${lato}`;
  const misura = lato === 'A' ? { firmaPresente: Boolean(aperto.firmaMigrazione) } : { firmaUguale: firmaGiusta };
  throw caduto(lato === 'A' ? (k ? `${k} slot unavailable` : 'Slot A unavailable') : (k ? `Incompatible ${k} slot` : 'Incompatible slot B'),
    nome + (!finestraGiusta ? '_WINDOW' : lato === 'A' ? '_NO_SIGNATURE' : '_SIGNATURE'),
    { ...(k ? {} : { finestra }), windowTokens: aperto.windowTokens ?? null, ...misura });
}

async function fermaMotore(sup) {
  await sup.stop();
  if (await sup.attendiUscita?.() === false) throw Object.assign(new Error('Engine did not exit'), { code:'ENGINE_STILL_RUNNING' });
}

/** Giudice 15/12: le finestre della cura 3 (`--finestre A,B`, interi multipli di 1024, B > A, A almeno 16384) e il tipo di KV
 * (`--kv f16|q8_0`). Di serie 65536,98304 e il tipo che sceglie il supervisore. Una scheda da 16 GB col modello da 14,5 GB si
 * calibra a 32768,49152 q8_0: la storia scende con A (storiaPer), quindi il prefisso ci sta con lo stesso margine del 64K. */
export function leggiFinestreKv(finestre, kv) {
  let coppia = [65536, 98304];
  if (finestre != null) {
    const parti = String(finestre).split(',');
    if (parti.length !== 2 || !parti.every(x => /^[1-9][0-9]*$/u.test(x))) throw new Error('--finestre wants two integers A,B');
    coppia = parti.map(Number);
    if (!coppia.every(n => Number.isSafeInteger(n) && n % 1024 === 0) || coppia[1] <= coppia[0]) throw new Error('--finestre wants multiples of 1024 with B greater than A');
    // Below 16384 the scaled history (under 8000 notes) is no longer a long prefix worth saving to disk.
    if (coppia[0] < MINIMA_FINESTRA_A) throw new Error(`--finestre wants A of at least ${MINIMA_FINESTRA_A}`);
  }
  if (kv != null && kv !== 'f16' && kv !== 'q8_0') throw new Error('--kv wants f16 or q8_0');
  return { finestre: coppia, kv: kv ?? null };
}

export async function provaCrescita({ sup, cartella, modello, migra, ora = () => performance.now(), foto, anticipo, controlla, discoLibero, finestre = [65536, 98304] }) {
  const [A, B] = finestre;
  const memoria = foto ?? await fotoDiProva(sup, cartella, discoLibero);
  const apri = contextLength => sup.start({ modelId, modelPath: modello, contextLength, anticipo });
  const chiedi = messages => chat(sup, { ...ragionaNelCanale(256), tools: [lookup], messages });
  try {
    const prima = await apri(A);
    controllaSlot('A', A, prima);
    await memoria.primaDelGiro('fixture');
    const storia = storiaPer(A);
    const iniziale = await chiedi([...storia, { role: 'user', content: 'Reply only READY.' }]);
    controllaPrefisso(iniziale, A);
    const t0 = ora();
    let aperturaMs;
    const riapri = async () => {
      await fermaMotore(sup);
      await controlla?.(true);
      const t = ora();
      const dopo = await apri(B);
      aperturaMs = ora() - t;
      controllaSlot('B', B, dopo, prima.firmaMigrazione);
    };
    const esito = migra ? await memoria.conMigrazione({ modelId, prima: A, dopo: B, riapri }) : await riapri();
    const cambioMs = ora() - t0;
    const messages = [...storia, { role: 'user', content: domanda }];
    const passo = await chiedi(messages);
    const scelta = passo.choices?.[0];
    const m = scelta?.message;
    const c = m?.tool_calls?.[0];
    if (scelta?.finish_reason !== 'tool_calls' || m.tool_calls.length !== 1 || !c?.id || c.type !== 'function'
      || c.function?.name !== 'lookup' || typeof c.function.arguments !== 'string') throw new Error('Invalid lookup');
    const argomenti = JSON.parse(c.function.arguments);
    if (!isDeepStrictEqual(argomenti, argomentiAttesi)) throw new Error('Lost archive keys');
    // No dispatch. Feed the exact same deterministic result back for both arms.
    const fine = await chiedi([...messages, m, { role: 'tool', tool_call_id: c.id, content: 'TICKET-41' }]);
    const ultimo = fine.choices?.[0];
    return { migra, esito, firma: prima.firmaMigrazione, totaleMs: ora() - t0, cambioMs, aperturaMs,
      cacheN: passo.timings?.cache_n, promptN: passo.timings?.prompt_n, promptMs: passo.timings?.prompt_ms,
      argomenti, testo: m.content, finale: ultimo?.message?.content, ragionamento: [m.reasoning_content, ultimo?.message?.reasoning_content],
      tagliata: ultimo?.finish_reason !== 'stop' || Boolean(ultimo?.message?.tool_calls?.length) };
  } finally { await fermaMotore(sup); }
}

export function confrontoCrescita(a, b) {
  const corretta = r => r?.tagliata === false && Number.isFinite(r.totaleMs) && r.totaleMs > 0
    && Number.isSafeInteger(r.cacheN) && r.cacheN >= 0 && Number.isSafeInteger(r.promptN) && r.promptN >= 0
    && r.finale === 'AMBER-17 / KITE-82 / TICKET-41' && isDeepStrictEqual(r.argomenti, argomentiAttesi);
  return corretta(a) && corretta(b) && a.migra === false && b.migra === true && b.esito === 'verificata'
    && a.firma === b.firma && /^[0-9a-f]{64}$/u.test(a.firma) && a.testo === b.testo && isDeepStrictEqual(a.ragionamento, b.ragionamento)
    && a.cacheN === 0 && a.promptN >= 16000 && b.cacheN >= 0.9 * a.promptN && b.promptN + b.cacheN === a.promptN;
}

const ordine = (lista, giro) => giro % 2 === 0 ? lista : [...lista].reverse();
const erroreBreve = e => String(e?.message ?? e).slice(0,200);
const mediana = numeri => {
  const a = [...numeri].sort((x,y) => x-y);
  return (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)]) / 2;
};

async function misuraCrescita({ crea, cartella, modello, ripetizioni, scrivi, anticipo, controlla, ora, discoLibero, finestre = [65536, 98304], kv = null }) {
  const sup = crea(kv ? { kvBanco: kv } : {});
  const foto = await fotoDiProva(sup, cartella, discoLibero);
  const durate = [[],[]];
  const firme = new Set();
  let valido = true;
  for (let giro = 0; giro <= ripetizioni; giro++) {
    const coppia = [];
    for (const i of ordine([0,1],giro)) {
      await controlla();
      try {
        coppia[i] = await provaCrescita({ sup, cartella, modello, migra: Boolean(i), foto, anticipo, controlla, ora, finestre });
      } catch (e) {
        if (e?.code === 'ENGINE_STILL_RUNNING') throw e;
        coppia[i] = { errore: erroreBreve(e), ...(e?.dettaglio ? { codice: e.code, dettaglio: e.dettaglio } : {}) };
      }
    }
    const identici = confrontoCrescita(...coppia);
    if (!identici) valido = false;
    else {
      firme.add(coppia[0].firma);
      if (giro) coppia.forEach((v,i) => durate[i].push(v.totaleMs));
    }
    // A candidate digest must not appear as an approval on a failed or partial run.
    const [rifatta, ripristinata] = coppia.map(({ firma, ...resto }) => resto);
    scrivi({ etichetta:'crescita', giro, riscaldamento: !giro, prima:finestre[0], dopo:finestre[1], kv: kv ?? 'predefinito', rifatta, ripristinata, identici });
  }
  valido &&= firme.size === 1;
  const medianeTotaleMs = valido ? durate.map(mediana) : null;
  valido &&= medianeTotaleMs[1] < medianeTotaleMs[0];
  scrivi({ etichetta:'verdetto-crescita', firmaVerificata: valido ? [...firme][0] : null,
    medianeTotaleMs, ripetizioni, prima:finestre[0], dopo:finestre[1], kv: kv ?? 'predefinito' });
  return valido;
}

const lotti = [[2048,512],[2048,1024],[2048,2048],[4096,2048]];
const varianti = lotti.flatMap(lottoBanco => ['f16','q8_0'].map(kvBanco => ({lottoBanco,kvBanco}))).concat([{}]);
async function misuraLotti({ crea, modello, ripetizioni, scrivi, controlla, misura }) {
  let ok = true;
  const gruppi = new Map();
  const messages = [{role:'user', content:'Read these notes:\n' + ' note'.repeat(8000) + '\nReply only READY.'}];
  for (let giro=0; giro<=ripetizioni; giro++) {
    for (const finestra of ordine([16384,32768,65536],giro)) {
      for (const op of ordine(varianti,giro)) {
        await controlla();
        const caso = op.lottoBanco ? [...op.lottoBanco,op.kvBanco].join('/') : 'auto';
        const r = { etichetta:'lotti', giro, riscaldamento: !giro, caso, finestra, riuscito:false };
        const sup = crea(op);
        try {
          const t = performance.now();
          const s = await sup.start({ modelPath:modello, contextLength:finestra, anticipo:'spento' });
          r.aperturaMs = performance.now()-t;
          r.parametriLocali = s.parametriLocali;
          const p = s.parametriLocali;
          if (s.windowTokens !== finestra || !Number.isFinite(p?.liberaMiB) || (op.lottoBanco &&
            (p.batch !== op.lottoBanco[0] || p.ubatch !== op.lottoBanco[1] || p.kv !== op.kvBanco))) throw new Error('Unconfirmed fit');
          const j = await chat(sup,{messages,cache_prompt:false,...ragionaNelCanale(64)});
          r.totaleMs = performance.now()-t;
          r.promptMs = j.timings?.prompt_ms;
          r.promptN = j.timings?.prompt_n;
          r.strati = s.stratiSullaScheda;
          r.memoria = await misura();
          // A no without an error says why: end reason, generated tokens and the start of the text (silent on 18/12).
          const c = j.choices?.[0], contenuto = c?.message?.content;
          r.finishReason = typeof c?.finish_reason === 'string' ? c.finish_reason.slice(0,24) : null;
          r.genN = j.timings?.predicted_n ?? j.usage?.completion_tokens ?? null;
          r.contenuto = typeof contenuto === 'string' ? Array.from(contenuto).slice(0,40).join('') : null;
          const testo = typeof contenuto === 'string' ? separaRagionamentoNelTesto(contenuto).testo.trim() : '';
          r.riuscito = r.finishReason === 'stop' && /^READY[.!]?$/iu.test(testo)
            && r.promptN >= 4000 && Number.isFinite(r.promptMs) && r.promptMs > 0;
        } catch (e) { r.errore = erroreBreve(e); }
        finally { await fermaMotore(sup); }
        if (!r.riuscito) ok = false;
        scrivi(r);
        const key = finestra + '/' + caso;
        if (!gruppi.has(key)) gruppi.set(key,{finestra,caso,righe:[]});
        if (giro && r.riuscito && !r.sottoPressione) gruppi.get(key).righe.push(r);
      }
    }
  }
  for (const {finestra,caso,righe} of gruppi.values()) {
    const completa = righe.length === ripetizioni;
    if (!completa) ok = false;
    scrivi({etichetta:'mediane-lotti',finestra,caso,corse:righe.length,
      promptMs:completa ? mediana(righe.map(r=>r.promptMs)) : null,
      totaleMs:completa ? mediana(righe.map(r=>r.totaleMs)) : null});
  }
  return ok;
}

const funzione = (name, properties) => ({ type:'function', function:{ name,
  parameters:{ type:'object', properties:Object.fromEntries(properties.map(k => [k,{type:'string'}])), required:properties } } });
function compiti(originale) {
  const user = content => ({role:'user',content});
  return [
    { nome:'analisi', messages:[user('Compute (47 * 83) - 109. Reply with the integer alone.')], atteso:'3792' },
    { nome:'lettura', messages:[user('Call get_time once to get the time in Rome.')], tools:[funzione('get_time',['city'])] },
    { nome:'copia', messages:[user('Read src/scratch.mjs, then use write_file to rename cartellaScratch to scratchFolder everywhere. Preserve every other character.'),
      {role:'assistant',content:'',tool_calls:[{id:'c1',type:'function',function:{name:'read_file',arguments:'{"path":"src/scratch.mjs"}'}}]},
      {role:'tool',tool_call_id:'c1',content:originale}], tools:[funzione('read_file',['path']),funzione('write_file',['path','content'])] },
  ];
}
async function misuraCompiti({ crea, modello, ripetizioni, originale, scrivi, controlla }) {
  const celle = new Map();
  const prima = [], dopo = [];
  let completo = true;
  for (let giro=0; giro<=ripetizioni; giro++) {
    for (const anticipo of ordine(['spento','predefinito','alternativo'],giro)) {
      await controlla();
      const sup = crea({});
      try {
        const t = performance.now();
        const s = await sup.start({ modelPath:modello, contextLength:65536, anticipo });
        const aperturaMs = performance.now()-t;
        if (s.windowTokens !== 65536 || s.anticipo !== anticipo || !s.ragionamentoDisponibile) throw new Error('Unsupported request or launch profile');
        for (const ragionamento of ordine(['acceso','limitato','spento'],giro)) {
          const key = anticipo + '/' + ragionamento;
          if (!celle.has(key)) celle.set(key,{anticipo,ragionamento,righe:[]});
          for (const { nome, messages, tools, atteso } of compiti(originale)) {
            const corpo = ragionamentoLocale({ max_tokens:MAX_RICOPIA, cache_prompt:false, messages, tools },ragionamento);
            const r = { etichetta:'compito', giro, riscaldamento: !giro, anticipo, ragionamento, nome, aperturaMs, riuscito:false };
            const inizio = performance.now();
            try {
              const j = await chat(sup,corpo);
              const c = j.choices?.[0], m = c?.message;
              const tempi = j.timings;
              r.genN = tempi?.predicted_n ?? j.usage?.completion_tokens;
              r.bozze = tempi?.draft_n;
              r.bozzeOk = tempi?.draft_n_accepted;
              r.ragionamentoCaratteri = m?.reasoning_content?.length ?? 0;
              r.tagliata = tagliataAlLimite({genN:r.genN, finishReason:c?.finish_reason});
              r.riuscito = !r.tagliata && (atteso
                ? c?.finish_reason === 'stop' && !m?.tool_calls?.length && m?.content?.trim() === atteso
                : c?.finish_reason === 'tool_calls' && Boolean(argomentiDelCompito(m?.tool_calls,tools.at(-1).function.name,originale)));
            } catch (e) { r.errore = erroreBreve(e); }
            r.ms = performance.now()-inizio;
            if (giro) {
              celle.get(key).righe.push(r);
              if (key === 'predefinito/acceso') prima.push(r);
              const scelto = profiloLocale({messages,tools});
              if (anticipo === scelto.anticipo && ragionamento === scelto.ragionamento) dopo.push(r);
            }
            scrivi(r);
          }
        }
      } catch (e) {
        completo = false;
        scrivi({etichetta:'compiti-errore',anticipo,giro,errore:erroreBreve(e)});
      } finally { await fermaMotore(sup); }
    }
  }
  for (const {anticipo,ragionamento,righe} of celle.values()) {
    const misura = righe.length === 3*ripetizioni ? compitiAlMinuto(righe) : null;
    const riusciti = righe.filter(r=>r.riuscito).length;
    if (misura === null || riusciti !== righe.length) completo = false;
    scrivi({etichetta:'compiti-minuto',anticipo,ragionamento,tentativi:righe.length,riusciti,compitiAlMinuto:misura});
  }
  // Derived from the crossed matrix. No extra warm requests or hypothetical restart savings.
  const tasso = righe => righe.length === 3*ripetizioni ? compitiAlMinuto(righe) : null;
  scrivi({etichetta:'confronto-compiti', prima:tasso(prima), dopo:tasso(dopo)});
  return completo && celle.size === 9;
}

export async function eseguiCura({ cura, modello, scrivi, controlla = async () => {}, misura = async () => null, ...resto }) {
  if (!Number.isSafeInteger(resto.ripetizioni) || resto.ripetizioni < 3) throw new Error('At least three paired runs required');
  const op = { ...resto, modello, controlla, misura, scrivi:r => scrivi({modello:basename(modello),...r}) };
  if (cura === 3) return misuraCrescita(op);
  if (cura === 4) return misuraLotti(op);
  if (cura === 5) return misuraCompiti(op);
  throw new Error('Unknown local benchmark');
}
