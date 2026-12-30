/* ─── Moved here from `path-policy.mjs` as they were (22/12/2026, size ratchet): a glob segment as text, no disk and no other module. ─── */

/* v5 (08/10/2026): ciò che la shell sostituisce senza che il testo lo dica (`${X}`, `$X`, `$(..)`, apici inversi) diventa questo carattere: un jolly
   che combacia con qualunque cosa, ANCHE con il punto iniziale (una variabile può valere `.`). Dall'area d'uso privato di Unicode: nessun nome vero lo contiene. */
export const JOLLY = '\uE000';

const CLASSI_POSIX = Object.freeze({
  alpha: 'A-Za-z', digit: '0-9', alnum: 'A-Za-z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', blank: ' \\t', punct: '!-/:-@\\[-`{-~',
  xdigit: '0-9A-Fa-f', cntrl: '\\x00-\\x1f', print: ' -~', graph: '!-~',
});
const escapaRegex = (c) => c.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');

function parentesiChiusa(g, aperta) {
  let profondita = 0;
  for (let i = aperta; i < g.length; i += 1) {
    if (g[i] === '(') profondita += 1;
    else if (g[i] === ')') { profondita -= 1; if (profondita === 0) return i; }
  }
  return -1;
}

function dividiAlternative(interno) {
  const parti = [];
  let profondita = 0;
  let inizio = 0;
  for (let i = 0; i < interno.length; i += 1) {
    if (interno[i] === '(') profondita += 1;
    else if (interno[i] === ')') profondita -= 1;
    else if (interno[i] === '|' && profondita === 0) { parti.push(interno.slice(inizio, i)); inizio = i + 1; }
  }
  parti.push(interno.slice(inizio));
  return parti;
}

/** `[abc]`, `[!a-c]`, `[^x]`, `[[:digit:]]`: la classe che comincia in `g[i]`, o null se non si chiude (allora `[` è una lettera). */
export function traduciClasse(g, i) {
  let j = i + 1;
  let negata = false;
  if (g[j] === '!' || g[j] === '^') { negata = true; j += 1; }
  let corpo = '';
  let primo = true;
  for (; j < g.length; j += 1) {
    const c = g[j];
    if (c === ']' && !primo) return { regex: `[${negata ? '^' : ''}${corpo}]`, fine: j };
    primo = false;
    if (c === '[' && g[j + 1] === ':') {
      const chiusa = g.indexOf(':]', j + 2);
      const nomeClasse = chiusa === -1 ? '' : g.slice(j + 2, chiusa);
      if (CLASSI_POSIX[nomeClasse]) { corpo += CLASSI_POSIX[nomeClasse]; j = chiusa + 1; continue; }
    }
    corpo += c === '\\' || c === ']' || c === '[' || c === '^' ? `\\${c}` : c;
  }
  return null;
}

/**
 * Un segmento CON extglob in una espressione regolare. `@(a|b)` e `?(a|b)` si traducono per davvero; `*(..)`, `+(..)` e `!(..)` valgono
 * «qualunque cosa»: un insieme più LARGO, mai più stretto (chiede di più, mai di meno) e senza ripetizioni annidate, quindi senza il
 * blocco da backtracking esponenziale che `*(a|aa)` darebbe a un'espressione regolare.
 */
function traduciGlob(g) {
  let fuori = '';
  for (let i = 0; i < g.length; i += 1) {
    const c = g[i];
    if ('@?*+!'.includes(c) && g[i + 1] === '(') {
      const fine = parentesiChiusa(g, i + 1);
      if (fine !== -1) {
        const alternative = dividiAlternative(g.slice(i + 2, fine)).map(traduciGlob).join('|');
        fuori += c === '@' ? `(?:${alternative})` : c === '?' ? `(?:${alternative})?` : '[^/]*';
        i = fine;
        continue;
      }
    }
    if (c === '*' || c === JOLLY) { fuori += '[^/]*'; continue; }
    if (c === '?') { fuori += '[^/]'; continue; }
    if (c === '[') {
      const classe = traduciClasse(g, i);
      if (classe) { fuori += classe.regex; i = classe.fine; continue; }
    }
    fuori += escapaRegex(c);
  }
  return fuori;
}

/**
 * Un segmento SENZA extglob in una funzione `nome => booleano`: lettere, `?`, `*` e `[..]`, con l'algoritmo a due puntatori (tempo
 * O(n·m): un `*a*a*a*a*b` scritto dal modello contro un nome lungo non può bloccare il controllo, come farebbe una espressione regolare).
 */
function combaciatoreSemplice(segmento) {
  const atomi = [];
  for (let i = 0; i < segmento.length; i += 1) {
    const c = segmento[i];
    /* il jolly di una sostituzione vale come una stella: un solo atomo per una fila di stelle e jolly */
    if (c === '*' || c === JOLLY) { if (atomi.length === 0 || atomi[atomi.length - 1].t !== 's') atomi.push({ t: 's' }); continue; }
    if (c === '?') { atomi.push({ t: 'q' }); continue; }
    if (c === '[') {
      const classe = traduciClasse(segmento, i);
      if (classe) {
        let regola;
        try { regola = new RegExp(`^${classe.regex}$`, 'i'); } catch { regola = /^[^/]$/u; }
        atomi.push({ t: 'c', regola });
        i = classe.fine;
        continue;
      }
    }
    atomi.push({ t: 'l', lettera: c.toLowerCase() });
  }
  const uno = (atomo, lettera) => atomo.t === 'q' || (atomo.t === 'l' ? lettera.toLowerCase() === atomo.lettera : atomo.regola.test(lettera));
  return (nome) => {
    let i = 0;
    let j = 0;
    let stella = -1;
    let segno = 0;
    while (i < nome.length) {
      if (j < atomi.length && atomi[j].t === 's') { stella = j; j += 1; segno = i; }
      else if (j < atomi.length && uno(atomi[j], nome[i])) { i += 1; j += 1; }
      else if (stella !== -1) { j = stella + 1; segno += 1; i = segno; }
      else return false;
    }
    while (j < atomi.length && atomi[j].t === 's') j += 1;
    return j === atomi.length;
  };
}

/**
 * Il segmento come lo vede la shell. Il punto iniziale va scritto (bash senza `dotglob`); dove la shell è cmd o PowerShell la stella
 * lo prende comunque (`puntiNascosti`). Maiuscole e minuscole uguali: chiedere di più, mai di meno. Se la regola non si compila
 * (un intervallo rovesciato) vale il segmento più largo possibile.
 */
export function combaciatoreDelSegmento(segmento, puntiNascosti) {
  /* una sostituzione in testa può valere `.`: lì la regola del punto non vale */
  const nascosto = !puntiNascosti && !segmento.startsWith('.') && !segmento.startsWith(JOLLY);
  let combacia;
  if (/[@?*+!]\(/u.test(segmento)) {
    const molte = segmento.split('*').length - 1 > 3;
    let regola;
    try { regola = new RegExp(`^${molte ? '[^/]*' : traduciGlob(segmento)}$`, 'i'); } catch { regola = /^[^/]*$/u; }
    combacia = (nome) => regola.test(nome);
  } else combacia = combaciatoreSemplice(segmento);
  return (nome) => !(nascosto && nome.startsWith('.')) && combacia(nome);
}
