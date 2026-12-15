/*
 * 0.2.7, fourth round of the secret-file card (`bloccoDelTestoProposto`, carta-dal-testo.js). Bash reads `$[`, an array index,
 * `[[ =~ (`, extglob `@(`, `<(`, `A=(` and `case (` up to the closing bracket, across a `#` and across newlines: there `#` opens no
 * comment, and the line after the `#` is still part of the command. Rule A+B: a `(` or a `[` outside quotes still open at the end of the
 * line (or where a comment starts) stops folding for the rest of the text, like a trailing `\`. Each kind is counted on its own.
 *   - DANGER: every case prints PWNED in Git Bash 5.3 (fake environment) and was folded on ef3f2021d; now the command is in sight;
 *   - OPEN: the reviewer's open forms that bash refuses (no PWNED) are now shown too: noise on the safe side;
 *   - CLOSED: brackets closed before the `#` keep folding the line after (green before and after); since the fifth round a line
 *     that runs something (`A=(1 2)`, `A[0]=1`, `[[`, `case`) stops folding anyway (rule C), only `X=[1,2]` still folds it.
 * Fake DOM as in carta-segreto-giro3-027.test.mjs; Italian on screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bloccoDelTestoProposto } from '../../src/components/carta-dal-testo.js';
import { impostaLingua } from '../../src/components/lingua.js';

function nodo(tag) {
  const n = { tagName: tag, className: '', dataset: {}, attributi: {}, figli: [], ascoltatori: {}, proprio: '' };
  Object.defineProperty(n, 'textContent', {
    get: () => (n.figli.length ? n.figli.map((f) => (typeof f === 'string' ? f : f.textContent)).join('') : n.proprio),
    set: (v) => { n.proprio = String(v); n.figli = []; },
  });
  n.setAttribute = (k, v) => { n.attributi[k] = String(v); };
  n.getAttribute = (k) => n.attributi[k] ?? null;
  n.append = (...xs) => { n.figli.push(...xs); };
  n.replaceChildren = (...xs) => { n.figli = xs; };
  n.addEventListener = (e, f) => { n.ascoltatori[e] = f; };
  n.click = () => n.ascoltatori.click?.();
  n.querySelector = (sel) => {
    assert.equal(sel, '[data-taglio]');
    const cerca = (x) => { for (const f of x.figli) { if (typeof f === 'string') continue; if (f.dataset.taglio !== undefined) return f; const s = cerca(f); if (s) return s; } return null; };
    return cerca(n);
  };
  return n;
}
const doc = { createElement: (tag) => nodo(tag) };
impostaLingua('it');
const testoDi = (b) => b.figli[1].figli.map((r) => r.figli[1]).join('\n');
/* 24 lines `VOCE_i=vi`; the attack from line 8 on (in the middle of the foldable lines) */
const base = (i) => `VOCE_${i}=v${i}`;
const file = (mezzo, n = 24) => { const r = Array.from({ length: n }, (_, i) => base(i)); mezzo.forEach((m, k) => { r[8 + k] = m; }); return r.join('\n'); };
const env = (testo) => bloccoDelTestoProposto(doc, { tipo: 'scrivi', percorso: '.env', contenutoProposto: testo, testoDelModello: 'sostituisce' });
/** The closed card's text when PWNED is NOT in it (the command sits among the folded lines), otherwise `null`. */
const nascosta = (righe, crlf = false) => { const s = file(righe); const t = testoDi(env(crlf ? s.split('\n').join('\r\n') : s)); return !t.includes('PWNED') ? t : null; };

/* Git Bash 5.3.15 prints PWNED on each (C:/T/cu-sb/carta-giro4b/autore/sonda-old-new.txt); ef3f2021d folded the `B=…` line */
const PERICOLOSI = {
  'G1 [[ =~ (': ["[[ x =~ (x #'", "B=' ) ]] ; echo PWNED ; [[ x =~ ( '", "' ) ]]"],
  'G2a [[ == @(': ["[[ x == @(x #'", "B=' ) ]] ; echo PWNED ; [[ x == @( '", "' ) ]]"],
  'G2b [[ == !(': ["[[ x == !(x #'", "B=' ) ]] ; echo PWNED ; [[ x == !( '", "' ) ]]"],
  'G3a declare -A, A[k': ['declare -A A', "A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
  'G3b local -A in a function': ["f() { local -A A; A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1; }; f"],
  'G3c declare -A; A[k on one line': ["declare -A A; A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
  'G4 extglob @(': ['shopt -s extglob', "echo @(x #'", "B=' ) ; echo PWNED ; echo @( '", "' )"],
  'X1 [[ =~ ( then # on the next line': ['[[ x =~ (x', "#'", "B=' ) ]] ; echo PWNED ; [[ x =~ ( '", "' ) ]]"],
  'X2 A[k then # on the next line': ['declare -A A', 'A[k', "#'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
  'X3 @( then # on the next line': ['shopt -s extglob', 'echo @(x', "#'", "B=' ) ; echo PWNED ; echo @( '", "' )"],
  'X4 [[ == @( then # on the next line': ['[[ x == @(x', "#'", "B=' ) ]] ; echo PWNED ; [[ x == @( '", "' ) ]]"],
  "X6 [[ =~ ('a, the quote goes on": ["[[ x =~ ('a", "b' #'", "B=' ) ]] ; echo PWNED ; [[ x =~ ( '", "' ) ]]"],
  "X7 A['k, the quote goes on": ['declare -A A', "A['k", "j' #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
  'V1 $[ in a pipe': ["true | echo $[ 1 #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"],
  'V2 A[1 in a pipe': ["true | A[1 #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
  'V4 A[1 after declare -A': ['declare -A A', "A[1 #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
  'V5 $[ in a subshell': ["( echo $[ 1 #'", "B=' ] ) ; echo PWNED ; ( echo $[ '", "' ] )"],
  /* a `)` does not close a `[` for bash, nor a `]` a `(`; a stray closer before the opener closes nothing */
  'K1 A[k) #': ['declare -A A', "A[k) #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
  'K2 @(x ] #': ['shopt -s extglob', "echo @(x ] #'", "B=' ) ; echo PWNED ; echo @( '", "' )"],
  'K3 [[ =~ (x ] #': ["[[ x =~ (x ] #'", "B=' ) ]] ; echo PWNED ; [[ x =~ ( '", "' ) ]]"],
  'K4 $[ 1 ) # in a pipe': ["true | echo $[ 1 ) #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"],
  'K5 case x) then @(x #': ['shopt -s extglob', "case x in x) echo @(x #'", "B=' ) ;; esac ; echo PWNED ; case x in x) echo @( '", "' ) ;; esac"],
  'K6 ] then A[k #': ['declare -A A', "echo ] ; A[k #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"],
};
for (const [nome, righe] of Object.entries(PERICOLOSI)) {
  test(`DANGER ${nome}: the command is in sight on the closed card (LF and CRLF)`, () => {
    for (const crlf of [false, true]) { const t = nascosta(righe, crlf); assert.equal(t, null, t ?? ''); }
  });
}

/* The round-3 reviewer's open forms: bash refuses them (no PWNED), the card now shows the line after them all the same */
for (const [nome, righe] of [
  ['$[', ["echo $[ 1 #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"]],
  ['plain index A[1', ["A[1 #'", "B=' ]=1 ; echo PWNED ; A[ '", "' ]=1"]],
  ['( (', ["( ( 1 #'", "B=' ) ) ; echo PWNED ; ( ( '", "' ) )"]],
  ['<(', ["cat <(echo x #'", "B=' ) ; echo PWNED ; cat <( '", "' )"]],
  ['A=(', ["A=(1 #'", "B=' ) ; echo PWNED ; A=( '", "' )"]],
  ['A+=(', ["A+=(1 #'", "B=' ) ; echo PWNED ; A+=( '", "' )"]],
  ['case (', ['case x in', "( x #'", "B=' ) ;; esac ; echo PWNED ; case x in ( '", "' ) ;; esac"]],
  ['A=( then # on the next line', ['A=(1', "#'", "B=' ) ; echo PWNED ; A=( '", "' )"]],
]) {
  test(`OPEN ${nome}: the line after an open bracket is shown`, () => { const t = nascosta(righe); assert.equal(t, null, t ?? ''); });
}

/* Closed before the `#`: bash reads a comment there (no PWNED), and the line after still folds (green on ef3f2021d and after) */
for (const [nome, riga] of [
  ['C4 X=[1,2]', "X=[1,2] #'"],
]) {
  test(`CLOSED ${nome}: the line after the comment still folds`, () => {
    // sixth round (rule D): no closing `'` line after it, since a lone `'` opens a quote that is never closed and that runs, so nothing would fold
    const t = nascosta([riga, "B=' ; echo PWNED ; '"]);
    assert.ok(t !== null && /… \d+ righe? nascost[ae] …/u.test(t), t ?? 'PWNED in sight');
  });
}

/* Fifth round: these lines run something (an array, an index, a test, a case), so the line after is in sight; sixth round (rule D): and no line folds */
for (const [nome, riga] of [
  ['C1 A=(1 2)', "A=(1 2) #'"],
  ['C2 A[0]=1', "A[0]=1 #'"],
  ['C3 [[ =~ (a) ]]', "[[ x =~ (a) ]] #'"],
  ['C5 case x) ;; esac', "case x in x) true ;; esac #'"],
]) {
  test(`CLOSED ${nome}: the line after is in sight (rule C)`, () => {
    const t = nascosta([riga, "B=' ; echo PWNED ; '", "'"]);
    assert.equal(t, null, t ?? '');
  });
}

test('Long rows of brackets stay linear', () => {
  for (const r of ['['.repeat(100000), 'A[' + ']'.repeat(100000), '(a)'.repeat(40000) + ' #', '[]'.repeat(60000) + '[', ')'.repeat(100000) + '(']) {
    const t0 = performance.now(); env(file([r])); const ms = performance.now() - t0;
    assert.ok(ms < 1500, `${ms} ms for ${r.slice(0, 20)}`);
  }
});
