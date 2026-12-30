/*
 * VELOCITA V1 (owner line 309, 21/12/2026): a fake llama-server with ONE slot (`-np 1`, what TALOS opens) that counts the tokens it has to
 * read again. No real model, no process, no network. The slot choice and the RAM prompt cache are ported from llama.cpp
 * (clone 2026-12-02): `tools/server/server-slot-sched.cpp:84-165` (alloc), `:167-213` (find_better), `:343-457` (select),
 * `server-context.cpp:1863-1893` (update_prompt_cache); `/slots/0?action=restore` replaces the slot WITHOUT saving it in RAM.
 * The adapter and the snapshots driver are the real ones, wired as in `server.mjs`.
 * Run: node benchmarks/velocita/cache-locale-una-scheda.mjs   (prints one JSON line)
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { identitaFoto } from '../../src/archivio-foto.mjs';
import * as foto from '../../src/foto-conversazioni.mjs';
import { creaFetchMultiProvider } from '../../src/runtime-owner-adapter.mjs';
import { rimuoviCartellaDiProva } from './rimuovi-cartella-di-prova.mjs';

const BYTE_PER_TOKEN = 1024; // on the fake disk; `byteFoto` can say another size
const pezzi = (testo) => String(testo).match(/[\s\S]{1,4}/gu) ?? [];
const token = ({ tools, messages }) => [...pezzi(JSON.stringify(tools ?? [])), ...messages.flatMap((m) => [`<${m.role}>`, ...pezzi(m.content)]), '<assistant>'];
const comune = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };

export function motoreFinto({ cartella, tettoRam = 200_000, byteFoto = null }) {
  let scheda = [];
  let ram = []; // oldest first
  let finita = false, processo = 1;
  const registro = [];
  const peso = () => ram.reduce((s, x) => s + x.length, 0);
  const migliore = (nuovo) => {
    const l = comune(scheda, nuovo);
    let tieni = scheda.length ? l / scheda.length : -1;
    let simile = l / nuovo.length;
    let scelto = null;
    for (const x of ram) {
      const c = comune(x, nuovo);
      if (c / x.length < 0.25) continue;
      if (tieni < c / x.length && simile < c / nuovo.length) { tieni = c / x.length; simile = c / nuovo.length; scelto = x; }
    }
    return scelto;
  };
  const mettiInRam = () => {
    if (!scheda.length || ram.some((x) => comune(x, scheda) === scheda.length) || scheda.length > tettoRam) return;
    ram = ram.filter((x) => comune(x, scheda) !== x.length);
    while (ram.length && peso() + scheda.length > tettoRam) ram.shift();
    if (finita) { // std::bad_alloc (`:125-146`): the state is lost, and the cap of this process goes down to 0.4 of what is there, for good
      finita = false; tettoRam = Math.max(1, 0.4 * peso());
      while (ram.length && peso() > tettoRam) ram.shift();
      return;
    }
    ram.push([...scheda]);
  };
  function esegui(nuovo, risposta, chi) {
    const l = comune(scheda, nuovo);
    const aggiorna = !scheda.length || l / nuovo.length <= 0.1 || l / scheda.length < 0.5 || migliore(nuovo) !== null;
    if (aggiorna) {
      mettiInRam();
      const x = migliore(nuovo);
      if (x) { scheda = x; ram = ram.filter((y) => y !== x); }
    }
    const riusati = Math.min(comune(scheda, nuovo), nuovo.length - 1);
    registro.push({ chi, prompt: nuovo.length, riletti: nuovo.length - riusati });
    scheda = [...nuovo, ...pezzi(risposta)];
    return { cache_n: riusati, prompt_n: nuovo.length - riusati }; // the real engine says it in the last packet (`timings`)
  }
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  return {
    registro, chiamate: [],
    status: () => ({ state: 'ready', fotoAttive: true, processo, modelId: 'm' }),
    peso,
    senzaMemoria() { finita = true; }, // the PC has no memory for the next state
    riavvia() { processo++; scheda = []; ram = []; tettoRam = 200_000; },
    async request(percorso, { body, signal }) {
      signal?.throwIfAborted();
      const corpo = JSON.parse(body);
      this.chiamate.push(percorso);
      if (percorso.startsWith('/slots/0')) {
        const file = join(cartella, corpo.filename);
        if (percorso.endsWith('save')) {
          writeFileSync(file, JSON.stringify(scheda).padEnd(byteFoto ?? scheda.length * BYTE_PER_TOKEN));
          return json({ id_slot: 0, filename: corpo.filename, n_saved: scheda.length, timings: { save_ms: 1 } });
        }
        scheda = JSON.parse(readFileSync(file, 'utf8'));
        return json({ id_slot: 0, filename: corpo.filename, n_restored: scheda.length, timings: { restore_ms: 1 } });
      }
      if (percorso === '/completion') { esegui(pezzi(corpo.prompt), '.', '(yield)'); return json({ content: '.' }); }
      const risposta = `answer ${registro.length} `.repeat(20);
      const timings = esegui(token(corpo), risposta, this.chi);
      const riga = (delta, fine, altro = {}) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm', choices: [{ index: 0, delta, finish_reason: fine }], ...altro })}\n\n`;
      return new Response(riga({ role: 'assistant', content: risposta }, null) + riga({}, 'stop', { timings }) + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
    },
  };
}

const ATTREZZI = (quanti) => Array.from({ length: quanti }, (_, i) => ({ type: 'function', function: { name: `tool_${i}`, description: `Tool number ${i} works on the project files`, parameters: { type: 'object', properties: {} } } }));
const testoLungo = (chi, n, token4) => `${chi}${n} `.repeat(Math.ceil((token4 * 4) / `${chi}${n} `.length)).slice(0, token4 * 4);

/** The bench of one scenario: `passo` = one request of a conversation, `fine` = the end of its turn (the snapshot). */
export async function banco({ sistemaToken = 3000, ...opzioni } = {}) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-una-scheda-'));
  const motore = motoreFinto({ cartella, ...opzioni });
  const conversazioni = await foto.creaFotoConversazioni({
    cartella, avvisa: () => {}, discoLibero: () => Infinity, ramLibera: opzioni.ramLibera ?? (() => 12 * 1024 ** 3), ...(opzioni.tettoConversazioni ? { tettoConversazioni: opzioni.tettoConversazioni } : {}),
    ramDelMotore: opzioni.ramCreduta ?? (opzioni.tettoRam ?? 200_000) * (opzioni.byteToken ?? BYTE_PER_TOKEN), // the same cap the fake engine has
    identita: async () => identitaFoto({ modello: 'm', ggufSha256: 'aa', build: 'b12359', finestra: 65536, motore: 'cpu' }),
    motore: { stato: () => motore.status(), slot: (a, f) => foto.azioneSlot(motore, a, f), ...(foto.cediScheda ? { cedi: (segnale) => foto.cediScheda(motore, segnale) } : {}) },
  });
  const esiti = [];
  const dipendenze = {
    leggiChiave: () => null, leggiRuntime: () => ({ endpoint: null }), localePronto: () => true, avviaLocale: async () => {},
    chiamaLocale: (percorso, o) => motore.request(percorso, o),
    primaDellaRichiestaLocale: async (sessione, o = {}) => { const e = await conversazioni.primaDelGiro(sessione, { modello: o.modello, richiesta: o.corpo, segnale: o.signal }); esiti.push(`${sessione}:${e.esito}`); return e; },
  };
  const storie = {};
  const tools = ATTREZZI(20);
  return {
    motore, esiti, conversazioni,
    async passo(chi, nuovi = 2000, { signal, attrezzi = tools } = {}) {
      const storia = storie[chi] ??= [{ role: 'system', content: testoLungo('system', 0, sistemaToken) }];
      storia.push({ role: 'user', content: testoLungo(chi, storia.length, nuovi) });
      motore.chi = chi;
      const trasporto = creaFetchMultiProvider(async (u) => { throw new Error(`external network refused: ${u}`); }, { dipendenze, sessioneDelGiro: chi.startsWith('?') ? null : chi });
      const r = await trasporto('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({ model: 'local:m', stream: true, tools: attrezzi, messages: storia }) });
      const testo = (await r.text()).split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)).choices?.[0]?.delta?.content ?? '').join('');
      storia.push({ role: 'assistant', content: testo });
      return motore.registro.at(-1).riletti;
    },
    fine: (chi) => conversazioni.dopoIlGiro(chi, { modello: 'm' }),
    riscrivi: (chi, messaggi) => { storie[chi] = messaggi; },
    annullaUltimo: (chi) => { storie[chi].pop(); }, // a message stopped before any answer
    riletti: () => motore.registro.reduce((s, r) => s + r.riletti, 0),
    chiudi: () => rimuoviCartellaDiProva(cartella),
  };
}

const contaDa = async (b, lavoro) => { const n = b.riletti(); await lavoro(); return b.riletti() - n; };

export async function misura() {
  const esito = {};
  const caso = async (nome, opzioni, prepara, lavoro) => {
    const b = await banco(opzioni);
    try { await prepara(b); esito[nome] = await contaDa(b, () => lavoro(b)); } finally { await b.chiudi(); }
  };
  await caso('twoChats', {}, async (b) => { for (const c of ['A', 'B']) { await b.passo(c, 12000); await b.fine(c); } },
    async (b) => { for (let i = 0; i < 5; i++) { await b.passo('A'); await b.passo('B'); } });
  await caso('parentAndSubAgent', {}, async (b) => { await b.passo('P', 12000); await b.fine('P'); },
    async (b) => { for (let i = 0; i < 4; i++) await b.passo('P'); for (let i = 0; i < 4; i++) await b.passo('F'); await b.fine('F'); for (let i = 0; i < 2; i++) await b.passo('P'); });
  await caso('firstTurnAgainstSavedChat', {}, async (b) => { await b.passo('B', 12000); await b.fine('B'); for (let i = 0; i < 5; i++) await b.passo('A'); },
    async (b) => { await b.passo('B'); await b.passo('A'); });
  await caso('shortChatsBigSharedPrefix', { sistemaToken: 9000 }, async (b) => { for (const c of ['A', 'B']) { await b.passo(c, 1500); await b.fine(c); } },
    async (b) => { for (let i = 0; i < 4; i++) { await b.passo('A', 500); await b.passo('B', 500); } });
  await caso('smallRamCache', { tettoRam: 9000 }, async (b) => { for (const c of ['A', 'B']) { await b.passo(c, 12000); await b.fine(c); } },
    async (b) => { for (let i = 0; i < 5; i++) { await b.passo('A'); await b.passo('B'); } });
  await caso('oneChat', {}, async (b) => { await b.passo('A', 12000); await b.fine('A'); }, async (b) => { for (let i = 0; i < 5; i++) await b.passo('A'); });
  return esito;
}

if (process.argv[1]?.endsWith('cache-locale-una-scheda.mjs')) console.log(JSON.stringify(await misura()));
