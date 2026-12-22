/*
 * VELOCITÀ V0, pezzo 1: i calcoli del rapportatore delle sonde (coppie di tappe, p50, p95, max, n), puri.
 * 21/12/2026, export 0.2.9: stanno in tests/aiuto perché tests/velocita-sonde.test.mjs li importa e benchmarks/ non esce nel
 * pubblico; benchmarks/velocita/rapporto.mjs li riesporta e tiene il comando da riga.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Le coppie (inizio → fine, nella stessa sessione e nello stesso giro). */
export const COPPIE = [
  ['invio-primo-delta', 'infer-inviato', 'primo-delta'],
  ['invio-risposta-finita', 'infer-inviato', 'risposta-finita'],
  ['avvia-sessione-preparazione', 'sessione-inizio', 'sessione-pronta'],
  ['avvia-sessione-totale', 'sessione-inizio', 'sessione-fine'],
  ['mcp', 'mcp-inizio', 'mcp-fine'],
  ['skill', 'skill-inizio', 'skill-fine'],
  ['plugin', 'plugin-inizio', 'plugin-fine'],
  ['forgiati', 'forgiati-inizio', 'forgiati-fine'],
  ['memorie', 'memorie-inizio', 'memorie-fine'],
  ['ambiente-del-giro', 'ambiente-inizio', 'ambiente-fine'],
  ['before-request', 'before-request-inizio', 'before-request-fine'],
  ['prepare', 'prepare-inizio', 'prepare-fine'],
  ['strumento', 'strumento-inizio', 'strumento-fine'],
  ['permesso', 'permesso-inizio', 'permesso-fine'],
];

/** Percentile col rango più vicino (dati ordinati crescenti). */
export function percentile(ordinati, p) {
  if (ordinati.length === 0) return null;
  const i = Math.max(0, Math.ceil((p / 100) * ordinati.length) - 1);
  return ordinati[Math.min(i, ordinati.length - 1)];
}

export function riassumi(valori) {
  const o = [...valori].sort((a, b) => a - b);
  return { p50: percentile(o, 50), p95: percentile(o, 95), max: o.length ? o[o.length - 1] : null, n: o.length };
}

export function calcolaRapporto(eventi) {
  const ordinati = [...eventi].filter((e) => e && Number.isFinite(e.t)).sort((a, b) => a.t - b.t);
  const durate = Object.fromEntries(COPPIE.map(([nome]) => [nome, []]));
  durate['fine-strumento-infer-successivo'] = [];
  durate['blocchi-del-ciclo'] = [];
  const aperte = new Map();
  const ultimaFineStrumento = new Map();
  for (const e of ordinati) {
    if (e.tappa === 'blocco') { if (Number.isFinite(e.durata)) durate['blocchi-del-ciclo'].push(e.durata); continue; }
    const chiaveBase = `${e.sessione}|${e.giro}|${e.indice ?? ''}`;
    for (const [nome, a, b] of COPPIE) {
      if (e.tappa === a) { const k = `${nome}|${chiaveBase}`; if (!aperte.has(k)) aperte.set(k, []); aperte.get(k).push(e.t); }
      else if (e.tappa === b) { const coda = aperte.get(`${nome}|${chiaveBase}`); if (coda?.length) durate[nome].push(e.t - coda.shift()); }
    }
    if (e.tappa === 'strumento-fine') ultimaFineStrumento.set(e.sessione, e.t);
    if (e.tappa === 'infer-inviato' && ultimaFineStrumento.has(e.sessione)) {
      durate['fine-strumento-infer-successivo'].push(e.t - ultimaFineStrumento.get(e.sessione));
      ultimaFineStrumento.delete(e.sessione);
    }
  }
  return Object.fromEntries(Object.entries(durate).map(([nome, v]) => [nome, riassumi(v)]));
}

export async function leggiEventi(cartella) {
  const nomi = (await readdir(cartella).catch(() => [])).filter((n) => n.endsWith('.jsonl'));
  const eventi = [];
  for (const nome of nomi) {
    for (const r of (await readFile(join(cartella, nome), 'utf8')).split('\n')) {
      if (!r.trim()) continue;
      try { eventi.push(JSON.parse(r)); } catch { /* riga tagliata: si salta */ }
    }
  }
  return eventi;
}

export function tabella(rapporto) {
  const f = (x) => (x === null ? '-' : String(Math.round(x * 10) / 10));
  return ['coppia                              p50      p95      max      n',
    ...Object.entries(rapporto).map(([nome, r]) => `${nome.padEnd(34)} ${f(r.p50).padStart(7)}  ${f(r.p95).padStart(7)}  ${f(r.max).padStart(7)}  ${String(r.n).padStart(5)}`)].join('\n');
}
