/*
 * I conti di `benchmarks/velocita/misure-gratis.mjs` (statistiche, argomenti, rapporto del turno). Stanno qui e non nel banco perché le
 * prove li controllano, e `benchmarks/` non esce nel repo pubblico (22/12/2026). Il banco li importa e li ridà col loro nome.
 */
import { percentile, calcolaRapporto } from './rapporto-sonde.mjs';

/** p50, p95 (rango più vicino, come il rapportatore), max, min e n, arrotondati al decimo di ms. */
export function statistiche(valori) {
  const o = valori.filter(Number.isFinite).sort((a, b) => a - b);
  const r = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
  return { p50: r(percentile(o, 50)), p95: r(percentile(o, 95)), max: r(o.at(-1) ?? null), min: r(o[0] ?? null), n: o.length };
}

export function leggiArgomenti(argv) {
  const a = { out: null, ripetizioni: 10, riscaldamento: 2, server: true, sonde: null, dati: null, confronta: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--out') a.out = argv[++i] ?? null;
    else if (k === '--ripetizioni') a.ripetizioni = Number(argv[++i]);
    else if (k === '--riscaldamento') a.riscaldamento = Number(argv[++i]);
    else if (k === '--senza-server') a.server = false;
    else if (k === '--sonde') a.sonde = argv[++i];
    else if (k === '--dati') a.dati = argv[++i];
    else if (k === '--confronta') a.confronta = argv[++i];
  }
  if (!a.out) throw new Error('misure-gratis: manca --out <cartella> (dove scrivere misure-gratis.json e misure-gratis.md).');
  if (!(a.ripetizioni >= 10)) throw new Error('misure-gratis: --ripetizioni deve essere almeno 10.');
  return a;
}

/** Dagli eventi delle sonde: il rapportatore, più la preparazione del giro (giro-inizio → infer-inviato). */
export function rapportoDelTurno(eventi, soglia) {
  const validi = eventi.filter((e) => Number.isFinite(e.t) && (soglia === null || e.t >= soglia));
  const rapporto = calcolaRapporto(validi);
  const aperti = new Map();
  const preparazione = [];
  for (const e of [...validi].sort((a, b) => a.t - b.t)) {
    const k = `${e.sessione}|${e.giro}`;
    if (e.tappa === 'giro-inizio') aperti.set(k, e.t);
    else if (e.tappa === 'infer-inviato' && aperti.has(k)) { preparazione.push(e.t - aperti.get(k)); aperti.delete(k); }
  }
  const tappe = {};
  for (const e of validi) tappe[e.tappa] = (tappe[e.tappa] ?? 0) + 1;
  return { preparazioneDelGiro: statistiche(preparazione), rapporto, tappe };
}
