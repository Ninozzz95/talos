// @ts-check
/*
 * EV-1, lotto C: il cancello degli stili (architettura, cap. 2 «componente con stile», cap. 4 «ritocchi: stile», cap. 10 M25).
 * Lo stile della persona è LIBERO (colori, caratteri dati come `data:`, forme, animazioni, posizioni anche fuori dal riquadro): il cancello
 * guarda solo due cose, che sono difese e non aspetto:
 * 1. niente rete nello stile (M25): ogni `url(…)`, `image-set(…)`, `image(…)`, `src(…)`, `cross-fade(…)` che non sia `data:` o un
 *    frammento `#id` è `reteNelloStile`; `@import` sempre; `@font-face` passa solo coi caratteri in `data:` o `local(…)`;
 *    `expression(…)` (codice dentro lo stile) è `espressioneNonAmmessa`;
 * 2. la costituzione: nessun selettore verso le carte vere e i segni (`selettoreVersoDifese`), anche dentro `@media`, `:has(…)` o una regola
 *    annidata; anche per attributo (`[class~="talos-carta"]`, `[class*=carta]`, `[id^="talos"]`: la stringa si confronta secondo
 *    l'operatore) e nel preludio di ogni @-regola (`@scope (.talos-carta)`, `@supports selector(…)`, `@container`, `@layer`, `@media`), tranne
 *    quelle il cui preludio è solo un nome loro (`@keyframes`, `@property`…) (revisione EV-1, S3);
 * 3. dentro una funzione che porta un indirizzo, nessuna `var()`, `env()` o `attr()`: l'indirizzo arriverebbe da fuori dal controllo (S3e).
 * Il lettore segue la tokenizzazione di CSS Syntax 3 (https://www.w3.org/TR/css-syntax-3/, §4.3, letta il 05/12/2026): le FUGHE si
 * decodificano prima di confrontare i nomi, così `u\72l(` e `\75 rl(` sono `url(` e `.\74 alos-carta` è `.talos-carta`; i commenti si
 * saltano; un `url(…)` senza virgolette è un gettone a sé. Lineare, puro, mai lancia: `{ ok: true }` o `{ ok: false, codice, posizione }`.
 */

/** I nomi delle difese (classi, id, attributi, elementi): un selettore che ne comincia uno è rifiutato. */
export const NOMI_DELLE_DIFESE = Object.freeze(['talos-carta', 'talos-segno', 'talos-protetto', 'carta-vera', 'segno-creazione', 'data-talos-carta',
  'data-talos-segno', 'data-talos-protetto']);
const FUNZIONI_CON_INDIRIZZO = new Set(['url', 'src', 'image', 'image-set', '-webkit-image-set', 'cross-fade', '-webkit-cross-fade']);
/** Funzioni che prendono il valore da fuori dal testo dello stile: dentro un indirizzo sono rete nascosta. */
const FUNZIONI_DA_FUORI = new Set(['var', 'env', 'attr']);
/** Le @-regole il cui preludio è solo un nome loro, mai un selettore: lì un nome come `talos-carta-gira` non tocca le difese. */
const PRELUDI_DI_SOLO_NOME = new Set(['keyframes', '-webkit-keyframes', '-moz-keyframes', 'property', 'counter-style', 'font-feature-values', 'font-palette-values']);
/** Gli attributi che portano i nomi delle difese (classi e id). */
const ATTRIBUTI_DELLE_DIFESE = new Set(['class', 'id']);

class Rotto {
  /** @param {string} codice @param {number} posizione */
  constructor(codice, posizione) { this.codice = codice; this.posizione = posizione; }
}

const eEsa = (c) => /^[0-9a-fA-F]$/u.test(c);
const eNome = (c) => c !== undefined && (/^[A-Za-z0-9_-]$/u.test(c) || c.charCodeAt(0) >= 0x80);
const eSpazio = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';

/**
 * @param {string} css
 * @param {{ difese?: readonly string[] }} [opzioni]
 * @returns {{ ok: true } | { ok: false, codice: string, posizione: number }}
 */
export function controllaStile(css, opzioni = {}) {
  if (typeof css !== 'string') return { ok: false, codice: 'valoreNonValido', posizione: 0 };
  const difese = (opzioni.difese ?? NOMI_DELLE_DIFESE).map((d) => d.toLowerCase());
  try {
    analizza(css, difese);
    return { ok: true };
  } catch (e) {
    if (e instanceof Rotto) return { ok: false, codice: e.codice, posizione: e.posizione };
    return { ok: false, codice: 'erroreInterno', posizione: 0 };
  }
}

function analizza(css, difese) {
  let i = 0;
  const n = css.length;
  /** @type {{ tipo: string, valore: string, inizio: number }[]} il pezzo corrente (da `;`, `{` o `}` al prossimo) */
  let pezzo = [];
  /** le funzioni aperte, per sapere se una stringa sta dentro `image-set(…)` */
  const funzioni = [];
  let graffe = 0;

  const fuga = () => {
    // siamo sul carattere dopo la barra
    if (i >= n) return '�';
    let hex = '';
    while (hex.length < 6 && i < n && eEsa(css[i])) { hex += css[i]; i += 1; }
    if (hex) {
      if (i < n && eSpazio(css[i])) { if (css[i] === '\r' && css[i + 1] === '\n') i += 1; i += 1; }
      const cp = parseInt(hex, 16);
      return cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '�' : String.fromCodePoint(cp);
    }
    const c = css[i];
    i += 1;
    return c;
  };
  const nome = () => {
    let s = '';
    for (;;) {
      if (eNome(css[i])) { s += css[i]; i += 1; } else if (css[i] === '\\' && css[i + 1] !== '\n' && i + 1 < n) { i += 1; s += fuga(); } else return s;
    }
  };
  const iniziaNome = (k) => eNome(css[k]) && !/^[0-9]$/u.test(css[k]) ? !(css[k] === '-' && /^[0-9]$/u.test(css[k + 1] ?? '')) : css[k] === '\\' && css[k + 1] !== '\n';
  const stringa = (chiusa, inizio) => {
    let s = '';
    for (;;) {
      if (i >= n) throw new Rotto('sintassi', inizio);
      const c = css[i];
      if (c === chiusa) { i += 1; return s; }
      if (c === '\n') throw new Rotto('sintassi', inizio);
      if (c === '\\') {
        i += 1;
        if (css[i] === '\n') { i += 1; continue; }
        s += fuga();
        continue;
      }
      s += c;
      i += 1;
    }
  };
  const indirizzo = (valore, inizio) => {
    const v = valore.trim().toLowerCase();
    if (v.startsWith('data:') || v.startsWith('#')) return;
    throw new Rotto('reteNelloStile', inizio);
  };
  const urlSenzaVirgolette = (inizio) => {
    while (i < n && eSpazio(css[i])) i += 1;
    let s = '';
    for (;;) {
      if (i >= n) throw new Rotto('sintassi', inizio);
      const c = css[i];
      if (c === ')') { i += 1; return s; }
      if (eSpazio(c)) {
        while (i < n && eSpazio(css[i])) i += 1;
        if (css[i] === ')') { i += 1; return s; }
        throw new Rotto('sintassi', inizio);
      }
      if (c === '"' || c === "'" || c === '(') throw new Rotto('sintassi', inizio);
      if (c === '\\') { i += 1; s += fuga(); continue; }
      s += c;
      i += 1;
    }
  };
  /** Un selettore di attributo `[nome op valore]` su `class` o `id`: la stringa che può far combaciare una difesa è rifiutata. */
  const attributo = (gettoni, k) => {
    let fine = k + 1;
    while (fine < gettoni.length && gettoni[fine].tipo !== ']') fine += 1;
    let uguale = k + 1;
    while (uguale < fine && !(gettoni[uguale].tipo === 'segno' && gettoni[uguale].valore === '=')) uguale += 1;
    if (uguale >= fine) return;
    const prima = gettoni[uguale - 1];
    const op = prima.tipo === 'segno' && prima.inizio === gettoni[uguale].inizio - 1 && '~|^$*'.includes(prima.valore) ? prima.valore : '';
    let nomeAttributo = '';
    for (let j = op ? uguale - 2 : uguale - 1; j > k; j -= 1) if (gettoni[j].tipo === 'nome') { nomeAttributo = gettoni[j].valore.toLowerCase(); break; }
    if (!ATTRIBUTI_DELLE_DIFESE.has(nomeAttributo)) return;
    const val = gettoni[uguale + 1];
    if (!val || uguale + 1 >= fine || (val.tipo !== 'stringa' && val.tipo !== 'nome')) return;
    const v = val.valore.toLowerCase();
    if (v === '') return; // un valore vuoto non combacia mai (Selectors 4, §6.2-6.3)
    const combacia = (d) => v.includes(d) || (op === '^' && d.startsWith(v)) || (op === '$' && d.endsWith(v)) || (op === '*' && d.includes(v))
      || (op === '|' && d.startsWith(`${v}-`));
    if (difese.some(combacia)) throw new Rotto('selettoreVersoDifese', val.inizio);
  };
  const controllaSelettore = (gettoni) => {
    gettoni.forEach((g, k) => {
      if (g.tipo === 'nome' || g.tipo === 'cancelletto') {
        const v = g.valore.toLowerCase();
        if (difese.some((d) => v.startsWith(d))) throw new Rotto('selettoreVersoDifese', g.inizio);
      } else if (g.tipo === '[') attributo(gettoni, k);
    });
  };
  const fineDelPezzo = (apre, posizione) => {
    const testa = pezzo[0];
    if (testa?.tipo === 'chiocciola') {
      if (testa.valore === 'import') throw new Rotto('reteNelloStile', testa.inizio);
      if (!PRELUDI_DI_SOLO_NOME.has(testa.valore)) controllaSelettore(pezzo.slice(1));
    } else if (apre) controllaSelettore(pezzo);
    pezzo = [];
    return posizione;
  };

  while (i < n) {
    const c = css[i];
    const inizio = i;
    if (c === '/' && css[i + 1] === '*') {
      const fine = css.indexOf('*/', i + 2);
      if (fine < 0) throw new Rotto('sintassi', inizio);
      i = fine + 2;
      continue;
    }
    if (eSpazio(c)) { i += 1; continue; }
    if (c === '"' || c === "'") {
      i += 1;
      const s = stringa(c, inizio);
      if (funzioni.length && FUNZIONI_CON_INDIRIZZO.has(funzioni[funzioni.length - 1])) indirizzo(s, inizio);
      pezzo.push({ tipo: 'stringa', valore: s, inizio });
      continue;
    }
    if (c === '@') {
      i += 1;
      pezzo.push({ tipo: 'chiocciola', valore: nome().toLowerCase(), inizio });
      continue;
    }
    if (c === '#') {
      i += 1;
      pezzo.push({ tipo: 'cancelletto', valore: nome(), inizio });
      continue;
    }
    if (iniziaNome(i) || (c === '-' && iniziaNome(i + 1))) {
      const v = nome();
      if (css[i] === '(') {
        i += 1;
        const f = v.toLowerCase();
        if (f === 'expression') throw new Rotto('espressioneNonAmmessa', inizio);
        if (FUNZIONI_DA_FUORI.has(f) && funzioni.some((x) => FUNZIONI_CON_INDIRIZZO.has(x))) throw new Rotto('reteNelloStile', inizio);
        if (f === 'url') {
          let k = i;
          while (k < n && eSpazio(css[k])) k += 1;
          if (css[k] !== '"' && css[k] !== "'") { indirizzo(urlSenzaVirgolette(inizio), inizio); pezzo.push({ tipo: 'url', valore: '', inizio }); continue; }
        }
        funzioni.push(f);
        pezzo.push({ tipo: 'funzione', valore: f, inizio });
        continue;
      }
      pezzo.push({ tipo: 'nome', valore: v, inizio });
      continue;
    }
    i += 1;
    if (c === '(' || c === '[') { funzioni.push(c); pezzo.push({ tipo: c, valore: c, inizio }); continue; }
    if (c === ')' || c === ']') { funzioni.pop(); pezzo.push({ tipo: c, valore: c, inizio }); continue; }
    if (c === '{') { graffe += 1; funzioni.length = 0; fineDelPezzo(true, inizio); continue; }
    if (c === '}') { graffe -= 1; if (graffe < 0) throw new Rotto('sintassi', inizio); funzioni.length = 0; fineDelPezzo(false, inizio); continue; }
    if (c === ';') { funzioni.length = 0; fineDelPezzo(false, inizio); continue; }
    if (c === '\\') throw new Rotto('sintassi', inizio);
    pezzo.push({ tipo: 'segno', valore: c, inizio });
  }
  if (graffe !== 0) throw new Rotto('sintassi', n);
  fineDelPezzo(false, n);
}
