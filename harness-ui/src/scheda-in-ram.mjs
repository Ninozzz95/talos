/*
 * VELOCITA V1 (owner line 309, 21/12/2026). The local engine has ONE slot (`-np 1`), so a fixed `id_slot` per conversation has nothing to
 * choose. What two conversations lose is elsewhere: the snapshot on disk is taken at the end of a turn; a conversation that loses the slot
 * in the MIDDLE of a turn got back that old snapshot, and everything read since was read again. llama.cpp had the newer state in its RAM
 * prompt cache (`--cache-ram`) but does not look there when the slot already holds a full prefix of the prompt
 * (`server-slot-sched.cpp:167-213`), and `action=restore` replaces the slot without keeping what was on it.
 *
 * This module only remembers which conversations have a state in the engine NEWER than their snapshot. The engine compares the tokens by
 * itself, so a wrong guess costs a longer read, never another conversation's text. Every doubt means the snapshot, as before.
 * The memory cap of that cache is ours (`tettoDellaRam`): the engine default, 8192 MiB, is a promise a small PC cannot keep.
 */
import { freemem } from 'node:os';

const MB = 1024 ** 2;
export const RAM_MINIMA = 512 * MB;
const RAM_MASSIMA = 8192 * MB; // the engine default (`common/common.h:665`): never more
const RAM_DA_LASCIARE = 2048 * MB; // free RAM the PC keeps after a yield
const CARATTERI_PER_TOKEN = 2.5; // low on purpose: more tokens than real, so a state that may have been dropped counts as dropped
const FERMO_MS = 10 * 60_000; // under the idle sleep (`SONNO_A_RIPOSO_S`, 15 min), which empties the slot and the RAM cache
const MINIMO_CARATTERI = 4096; // under this, reading again costs less than an extra request
const MASSIMO_CONVERSAZIONI = 16; // texts kept in node

/** The cap of the engine RAM cache, in bytes, from the free RAM: a quarter, in whole MiB. Unreadable = the lowest. */
export function tettoDellaRam(libera) {
  const n = typeof libera === 'number' && Number.isFinite(libera) ? Math.floor(libera / 4 / MB) * MB : 0;
  return Math.min(RAM_MASSIMA, Math.max(RAM_MINIMA, n));
}

const comune = (a, b) => { const n = Math.min(a.length, b.length); let i = 0; while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++; return i; };

/** What the engine will read, in two parts because some chat templates put the tools first and others after the system message. */
export const testoDellaRichiesta = (corpo) => ({ attrezzi: JSON.stringify(corpo?.tools ?? []), messaggi: JSON.stringify(corpo?.messages ?? []) });
const lungo = (t) => t.attrezzi.length + t.messaggi.length;
/* different tools: the longer of the two orders, so the shared part is never counted short */
const inComune = (a, b) => (a.attrezzi === b.attrezzi ? a.attrezzi.length + comune(a.messaggi, b.messaggi)
  : Math.max(comune(a.attrezzi, b.attrezzi), comune(a.messaggi, b.messaggi)));

/** `ramDelMotore()` = the cap this engine process was opened with; `ramLibera()` = the free RAM of the PC now. Bytes. */
export function creaSchedaInRam({ adesso = () => Date.now(), ramDelMotore = () => RAM_MINIMA, ramLibera = freemem } = {}) {
  let sopra = null; // { sessione, testo }: the last request on the slot
  let ultima = 0;
  let passati = 0; // characters that went from the slot to the RAM cache
  /* A state expected from RAM was not there. When the PC has no memory left the engine loses the state it was keeping AND cuts the cap of
     its cache for as long as it runs (`:125-146`): no more yields and no more trust until a new engine process, only snapshots. */
  let tradito = false;
  const vive = new Map(); // conversation -> { testo, da }: newer than its snapshot; `da` = `passati` when it went to RAM, null = on the slot

  /** the bytes of these characters in the engine: the weight of a token comes from the snapshot of the same model */
  const peso = (caratteri, foto) => (Number(foto?.bytes) / Number(foto?.chiave)) * (caratteri / CARATTERI_PER_TOKEN);
  /** do they fit in the RAM cache, with a margin? */
  const entra = (caratteri, foto) => { const byte = peso(caratteri, foto); return !tradito && Number.isFinite(byte) && byte > 0 && byte <= 0.9 * ramDelMotore(); };
  const restaRam = (caratteri, foto) => { try { return ramLibera() - peso(caratteri, foto) >= RAM_DA_LASCIARE; } catch { return false; } };

  /** the slot is about to be replaced: with `tenuta` the engine keeps the state in RAM, otherwise it is lost */
  function lascia(tenuta) {
    const v = sopra && vive.get(sopra.sessione);
    if (v && v.da === null) { if (tenuta) v.da = passati; else vive.delete(sopra.sessione); }
    if (tenuta && sopra?.testo) passati += lungo(sopra.testo);
    sopra = null;
  }

  /** the engine moves to the slot the ONE state of its RAM that shares most with the new prompt, if more than the slot does (`:199`) */
  function portateVia(sessione, testo, qui) {
    for (const [chi, v] of vive) {
      if (chi === sessione || v.da === null) continue;
      const c = inComune(v.testo, testo);
      /* the engine threshold is 0.25 of the state; a few characters of difference may be the same tokens: doubt, so gone */
      if (c >= 0.2 * lungo(v.testo) && c !== qui && c > qui - 16) vive.delete(chi);
    }
  }

  return {
    /** nothing is known any more; `processoNuovo` = another engine process, trusted from the start */
    azzera(processoNuovo = false) { sopra = null; vive.clear(); if (processoNuovo) tradito = false; },
    /** the snapshot is as new as the engine; `eliminata` = the conversation is deleted, its text goes from here too */
    dimentica(sessione, eliminata = false) { vive.delete(sessione); if (eliminata && sopra?.sessione === sessione) sopra = { sessione: null, testo: null }; },
    /** how many texts this process keeps */
    ricordate: () => vive.size + (sopra?.testo && !vive.has(sopra.sessione) ? 1 : 0),
    /**
     * `foto`, of the conversation `sessione` that sends `testo`, is about to replace the slot: the state of ANOTHER conversation that exists
     * only there goes to RAM first. True = the engine was asked. Not asked when nothing can be saved: what the other one has of its own is
     * short (the shared start is in every snapshot), or the PC has little free RAM.
     */
    async cedi(motore, foto, { sessione = null, testo = null, segnale = null } = {}) {
      const v = sopra && sopra.sessione !== sessione && vive.get(sopra.sessione);
      const serve = Boolean(motore.cedi && v && v.da === null && lungo(v.testo) - (testo ? inComune(v.testo, testo) : 0) >= MINIMO_CARATTERI
        && entra(lungo(v.testo), foto) && restaRam(lungo(v.testo), foto));
      let ceduta = false;
      if (serve) { try { await motore.cedi(segnale); ceduta = true; } catch { /* Stop or a refusal: that conversation goes back to its snapshot */ } }
      lascia(ceduta);
      return serve;
    },
    /**
     * A request of `sessione` (null = no conversation) goes to the engine now; `rimessa` = its snapshot is on the slot. When its state should
     * come from the RAM cache, the return value is the function that wants the counts of the answer (`ascoltaRipresi`).
     */
    occupa(sessione, testo, { rimessa = false } = {}) {
      ultima = adesso();
      const mia = sessione ? vive.get(sessione) : null;
      const attesi = mia && testo ? inComune(mia.testo, testo) : 0;
      const dallaRam = Boolean(attesi && mia.da !== null && !rimessa);
      if (testo && !rimessa) portateVia(sessione, testo, Math.max(attesi, sopra?.testo ? inComune(sopra.testo, testo) : 0));
      if (sopra && (!sessione || sopra.sessione !== sessione)) {
        /* the engine keeps the old state only when the new prompt shares less than half of it (`:420`); 0.4 is our margin */
        lascia(Boolean(testo && sopra.testo && inComune(sopra.testo, testo) < 0.4 * lungo(sopra.testo)));
      }
      sopra = { sessione: sessione || null, testo: testo ?? null };
      if (sessione) vive.delete(sessione); // and back at the end: the first of the map is the one idle for longest
      if (sessione && testo) vive.set(sessione, { testo, da: null });
      if (vive.size > MASSIMO_CONVERSAZIONI) vive.delete(vive.keys().next().value);
      if (!dallaRam) return null;
      const tutti = lungo(testo);
      /* Much less than expected: that state was not there, and the others may be gone too. More than expected never brings a belief back. */
      return (presi, letti) => {
        if ((presi / (presi + letti)) * tutti >= 0.5 * attesi) return;
        tradito = true;
        for (const [chi, v] of vive) if (v.da !== null) vive.delete(chi);
      };
    },
    /** is the state in the RAM cache better than this snapshot (an entry of the index: `bytes`, and its tokens in `chiave`)? */
    meglioDellaFoto(sessione, testo, foto) {
      const v = vive.get(sessione);
      if (!v || v.da === null || !testo || adesso() - ultima > FERMO_MS) return false;
      if (inComune(v.testo, testo) < 0.9 * lungo(v.testo)) return false; // a rewritten history: the engine would not pick it
      /* the engine takes a state from RAM only if it is kept more than the one on the slot (`:199`) */
      if (sopra && (!sopra.testo || inComune(sopra.testo, testo) > 0.6 * lungo(sopra.testo))) return false;
      /* the oldest states leave when the cache is full: everything that went there since, plus what is on the slot now */
      return entra(passati - v.da + (sopra ? lungo(sopra.testo) : 0), foto);
    },
  };
}

/** One token on the slot: llama.cpp puts the state that was there in its RAM cache before reading a prompt that shares nothing with it.
    The Stop of the person cuts the request, and the engine drops the work when the connection closes (`server-context.cpp:5395`). */
export async function cediScheda(supervisor, segnale = null) {
  const scadenza = AbortSignal.timeout(120_000);
  const r = await supervisor.request('/completion', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '.', n_predict: 1, cache_prompt: true, stream: false }), signal: segnale ? AbortSignal.any([segnale, scadenza]) : scadenza });
  await r.text();
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { code: `HTTP_${r.status}` });
}

/**
 * The answer of the engine, unchanged, and on the way `dice(cache_n, prompt_n)`: the tokens it really took from a kept state and the ones
 * it read (`timings`, last packet). Text of the model cannot pass for it: inside a JSON string the quotes are escaped.
 */
export function ascoltaRipresi(risposta, dice) {
  if (typeof dice !== 'function' || !risposta?.ok || !risposta.body) return risposta;
  const lettore = new TextDecoder();
  let coda = '', detto = false;
  const corpo = risposta.body.pipeThrough(new TransformStream({ transform(pezzo, c) {
    c.enqueue(pezzo);
    if (detto) return;
    coda += lettore.decode(pezzo, { stream: true });
    const [presi, letti] = ['cache_n', 'prompt_n'].map((n) => Number(new RegExp(`"timings":\\{[^{}]*"${n}":(\\d+)[^{}]*\\}`, 'u').exec(coda)?.[1] ?? NaN));
    if (presi + letti > 0) { detto = true; coda = ''; dice(presi, letti); } else coda = coda.slice(-4096);
  } }));
  return new Response(corpo, { status: risposta.status, statusText: risposta.statusText, headers: risposta.headers });
}
