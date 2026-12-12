/*
 * Cura rev20 (corsia STABILE, 12/12/2026): le prove «restano lineari a 64 KB (sotto i 50 ms)» della guardia «pubblica senza persona»
 *   (PSP-83, 99, 117, 131, 137) cadevano sotto carico (la suite intera accanto ad altri lavori) con un tetto fisso di 50 ms.
 *   Il tetto resta lo stesso: a macchina scarica la prova è identica a prima (il migliore di 9 sotto i 50 ms e basta). Solo se il
 *   tetto si supera, si misura di nuovo, alternando, l'ingresso intero, lo stesso a un quarto e un lavoro fisso di taratura:
 *   passa se l'intero sta sotto i 50 ms moltiplicati per il rallentamento della macchina misurato dalla taratura (mai meno di 1)
 *   E cresce al più 6 volte dal quarto (lineare: 4 volte; quadratico: 16). Un rallentamento lineare uniforme del codice si vede
 *   solo a macchina scarica (limiti-rev20).
 */
const TETTO_MS = 50;
const TESTO_DI_TARATURA = 'echo hello world; git status --short\n'.repeat(1_800);
function taratura() {
  let n = 0;
  for (let i = 0; i < 12; i += 1) {
    n += TESTO_DI_TARATURA.split(/[;\n]/u).length;
    n += TESTO_DI_TARATURA.replace(/[aeiou]/gu, '_').length;
    n += TESTO_DI_TARATURA.toLowerCase().indexOf('push');
  }
  return n;
}
/* la taratura a macchina scarica su questo PC (12/12/2026, node 24): il migliore di 9 */
const TARATURA_SCARICA_MS = 3;

export function migliore(f, volte = 9) {
  f();
  let meglio = Infinity;
  for (let i = 0; i < volte; i += 1) { const t = performance.now(); f(); meglio = Math.min(meglio, performance.now() - t); }
  return meglio;
}

/*
 * guardia: (r) => [ingressi], dove r(n) scala ogni ripetizione (r(n) = n per l'intero, circa n/4 per il quarto); taglio: la lunghezza
 * a cui si tagliano gli ingressi interi (il quarto si taglia a un quarto); tetto e lento solo per la prova dell'aiuto stesso (PSP-144).
 * Torna i messaggi delle forme che non reggono.
 */
export function noLineari(guardia, f, { taglio = Infinity, tentativi = 3, tetto = TETTO_MS, lento: lentoFisso } = {}) {
  const interi = guardia((n) => n).map((c) => c.slice(0, taglio));
  const quarti = guardia((n) => Math.max(1, Math.round(n / 4))).map((c) => c.slice(0, taglio / 4));
  const male = [];
  interi.forEach((c, k) => {
    let ms = migliore(() => f(c));
    if (ms < tetto) return;
    let ultimo = '';
    for (let t = 0; t < tentativi; t += 1) {
      let intero = Infinity, quarto = Infinity, cal = Infinity;
      f(quarti[k]); taratura();
      for (let i = 0; i < 9; i += 1) {
        let t0 = performance.now(); f(c); intero = Math.min(intero, performance.now() - t0);
        t0 = performance.now(); f(quarti[k]); quarto = Math.min(quarto, performance.now() - t0);
        t0 = performance.now(); taratura(); cal = Math.min(cal, performance.now() - t0);
      }
      const lento = lentoFisso ?? Math.max(1, cal / TARATURA_SCARICA_MS);
      if (intero < tetto * lento && intero <= 6 * quarto + 2) return;
      ms = intero;
      ultimo = `${intero.toFixed(1)} ms (un quarto: ${quarto.toFixed(1)} ms, macchina ${lento.toFixed(2)} volte più lenta)`;
    }
    male.push(`${JSON.stringify(c.slice(0, 16))}…: ${ultimo || `${ms} ms`}`);
  });
  return male;
}

export const _perLaProva = { taratura, TARATURA_SCARICA_MS, TETTO_MS };
