/*
 * 0.2.7, fifth round of the secret-file card (`bloccoDelTestoProposto`, carta-dal-testo.js). Rules A+B (fourth round) follow brackets,
 * but a line that RUNS something can change how bash reads the lines after it: `shopt -s expand_aliases` + `alias q="'"` makes the plain
 * word `q` open a quote, so a later `X=' ; echo PWNED ; '` that looks like an assignment is a command. Rule C (judge v3615) stopped
 * folding from the first line that runs something; the sixth round replaces it with rule D, the phone's (65990fd47): one line that runs
 * something anywhere and no line of the text folds (carta-segreto-giro6-027.test.mjs). An assignment counts as running when it has an
 * index (`BASH_ALIASES[q]=…`), a shell name (BASH_*, SHELLOPTS, BASHOPTS, ENV, PROMPT_COMMAND, PS0-PS4, IFS, LC_*, LANG,
 * POSIXLY_CORRECT) or a value with `$`, a backtick, `(` or `)` (quoted or not).
 *   - ALIAS and SHELL: every case prints PWNED in Git Bash 5.3.15 (fake environment) and was folded on ef3f2021d and with A+B;
 *   - NAMES and VALUES: the judge's list, line by line (the line after `NAME=x` is in sight);
 *   - KEPT: a plain .env folds as before; names that only look like shell names fold.
 * Probe: C:/T/cu-sb/carta-giro5/autore/sonda5.mjs. Fake DOM as in carta-segreto-giro3-027.test.mjs; Italian on screen.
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
const PIEGA = /… \d+ righe? nascost[ae] …/u;

/* Git Bash 5.3.15 prints PWNED on each (C:/T/cu-sb/carta-giro5/autore/sonda5-old-ab.txt, sonda5b-old-ab.txt); ef3f2021d and A+B
   folded the PWNED line. INT: `source .env` typed in an interactive bash (aliases on, PROMPT_COMMAND run before the next prompt). */
const PERICOLOSI = {
  'L2 shopt + alias q=quote': ['shopt -s expand_aliases', 'alias q="\'"', 'q', "X=' ; echo PWNED ; '", "'"],
  'L3 alias e=echo @( with extglob': ['shopt -s expand_aliases extglob', "alias e='echo @('", "e x #'", "B=' ) ; echo PWNED ; echo @( '", "' )"],
  'L6 set -o posix + alias': ['set -o posix', 'alias q="\'"', 'q', "X=' ; echo PWNED ; '", "'"],
  'L7 BASH_ALIASES[q]': ['shopt -s expand_aliases', 'BASH_ALIASES[q]="\'"', 'q', "X=' ; echo PWNED ; '", "'"],
  'L8 printf -v BASH_ALIASES[q]': ['shopt -s expand_aliases', 'printf -v BASH_ALIASES[q] "\'"', 'q', "X=' ; echo PWNED ; '", "'"],
  'L9 eval of an alias': ['shopt -s expand_aliases', 'eval "alias q=\\"\'\\""', 'q', "X=' ; echo PWNED ; '", "'"],
  'L10 alias + $[ in a pipe': ['shopt -s expand_aliases', "alias a='echo $['", "true | a 1 #'", "B=' ] ; echo PWNED ; echo $[ '", "' ]"],
  'L11 X=1 q, an alias after an assignment': ['shopt -s expand_aliases', 'alias q="\'"', 'X=1 q', "Y=' ; echo PWNED ; '", "'"],
  'INT alias in an interactive shell': ['alias q="\'"', 'q', "X=' ; echo PWNED ; '", "'"],
  'INT PROMPT_COMMAND': ["PROMPT_COMMAND='echo PWNED;true'", 'B=1'],
  'P2 IFS=/ then a word run': ['IFS=/', 'C=echo/PWNED', '$C'],
};
for (const [nome, righe] of Object.entries(PERICOLOSI)) {
  test(`ALIAS and SHELL ${nome}: the command is in sight on the closed card (LF and CRLF)`, () => {
    for (const crlf of [false, true]) { const t = nascosta(righe, crlf); assert.equal(t, null, t ?? ''); }
  });
}

/* Already in sight before this round (green before and after): `$(` that does not close on its line, `$(` in a PS4 value */
for (const [nome, righe] of [
  ["P3 X=$(echo ' across lines", ["X=$(echo '", "' ; echo PWNED >&2 ; echo '", "')"]],
  ['P1 PS4 with $( and set -x', ["PS4='$(echo PWNED >&2)'", 'set -x', 'B=1']],
]) {
  test(`STILL ${nome}: the command is in sight`, () => { const t = nascosta(righe); assert.equal(t, null, t ?? ''); });
}

/* The judge's names: `NAME=x` and `export NAME=x` run something (the line after is in sight) */
for (const nome of ['BASH_ENV', 'BASH_XTRACEFD', 'BASH_ALIASES', 'BASH_COMPAT', 'BASH_', 'SHELLOPTS', 'BASHOPTS', 'ENV', 'PROMPT_COMMAND', 'PS1', 'PS2', 'PS3', 'PS4', 'IFS']) {
  test(`NAMES ${nome}=x: the lines after it are in sight`, () => {
    for (const riga of [`${nome}=x`, `export ${nome}=x`, `  ${nome}=x # c`]) { const t = nascosta([riga, 'B=PWNED']); assert.equal(t, null, `${riga}\n${t}`); }
  });
}

/* The judge's values: an index, or a value with `$`, a backtick, `(`, `)` or `<(`, quoted or not */
for (const riga of ['A[1]=x', 'export A[1]=x', 'X="${HOST}"', 'X="$HOME"', "X='$HOME'", 'X=a$', "X='`id`'", "X='('", "X=')'", "X='<(x)'", 'X="a)b"', 'X=$((1))']) {
  test(`VALUES ${riga}: the lines after it are in sight`, () => { const t = nascosta([riga, 'B=PWNED']); assert.equal(t, null, t ?? ''); });
}

/* Any command, even a harmless one, ends folding: what it changes (an alias, an option, a function) is not followed */
for (const riga of ['true', 'echo hi', 'set -e', 'cd /tmp', 'f() { true; }', 'X=1 env', 'true # nota', '  echo hi #']) {
  test(`COMMAND ${JSON.stringify(riga)}: the lines after it are in sight`, () => { const t = nascosta([riga, 'B=PWNED']); assert.equal(t, null, t ?? ''); });
}

/* Sixth round (as on the phone): a backslash inside a word or between double quotes runs nothing (`A=a\ b` is "a b", `A="x\"y"` is
   x"y); the line itself is not inert and stays in sight, the lines after it fold */
for (const riga of ['A=a\\ b', 'A="x\\"y"']) {
  test(`ESCAPE ${JSON.stringify(riga)}: the line is in sight, the lines after it fold`, () => {
    const t = nascosta([riga, 'B=PWNED']);
    assert.ok(t !== null && t.includes(riga.replaceAll('\\', '\\\\')) && PIEGA.test(t.split(riga.replaceAll('\\', '\\\\'))[1]), t ?? 'PWNED in sight');
  });
}

/* The model writes the .env with a heredoc: `<<` already stopped folding (round 2), the first line is a command anyway */
test('HEREDOC cat > .env <<EOF: nothing folds', () => {
  for (const apertura of ['cat > .env <<EOF', "cat > .env <<'EOF'", 'cat <<EOF > .env']) {
    const righe = [apertura, ...Array.from({ length: 22 }, (_, i) => base(i)), 'EOF'];
    const t = testoDi(env(righe.join('\n')));
    assert.ok(!t.includes('nascost') && t.includes(base(10)), t);
  }
});

/* KEPT: a plain .env folds as before (green on ef3f2021d, with A+B and now) */
test('KEPT a plain .env folds (comments, blanks, export, quotes, `;` and `#` inside quotes), LF and CRLF', () => {
  const righe = ['# database', '', 'DB_HOST=localhost', 'export DB_PORT=5432', "MOTTO='uno; due # tre'", 'URL="http://example.com:8080/x" # indirizzo', 'VUOTA=', '  # indentato'];
  for (const crlf of [false, true]) {
    const s = file(righe);
    const t = testoDi(env(crlf ? s.split('\n').join('\r\n') : s));
    assert.ok(t.includes('… 12 righe nascoste …'), t);
  }
});
test('KEPT names that only look like shell names fold, and `X=[1,2] #\'` folds', () => {
  for (const riga of ['ENVIRONMENT=x', 'MY_IFS=x', 'IFSX=x', 'BASH=x', 'BASHX=x', 'XBASH_ENV=x', 'PS5=x', 'PS12=x', 'ENV_FILE=x', 'PROMPT=x', 'ifs=x', 'ps4=x', 'bash_env=x', "X=[1,2] #'"]) {
    const t = nascosta([riga, "B=' ; echo PWNED ; '"]); // no lone `'` after: it opens a quote that never closes, which runs (rule D)
    assert.ok(t !== null && PIEGA.test(t), `${riga}\n${t ?? 'PWNED in sight'}`);
  }
});
test('KEPT brackets and `$` in the comment after a clean value do not stop folding (only the value counts)', () => {
  for (const riga of ['A=1 # vedi (nota)', 'A=1 # costa 5$', "A='x' # a) b"]) {
    const t = nascosta([riga, "B=' ; echo PWNED ; '"]); // no lone `'` after: it opens a quote that never closes, which runs (rule D)
    assert.ok(t !== null && PIEGA.test(t), `${riga}\n${t ?? 'PWNED in sight'}`);
  }
});
test('Rule D: a command after the clean lines unfolds them too (sixth round; rule C kept them folded)', () => {
  const t = testoDi(env(file([base(8), base(9), base(10), base(11), base(12), base(13), base(14), base(15), 'echo fine'])));
  assert.ok(!t.includes('righe nascoste') && t.includes(base(4)) && t.includes(base(15)) && t.includes('echo fine'), t);
});

test('A long line stays fast (rule D reads it once)', () => {
  for (const r of [`X=${'a'.repeat(200000)}`, `X='${'a'.repeat(200000)}`, `X="${'a'.repeat(199999)}$`, `${'A'.repeat(200000)}=1`, `# ${'('.repeat(200000)}`]) {
    const t0 = performance.now(); env(file([r])); const ms = performance.now() - t0;
    assert.ok(ms < 1500, `${ms} ms for ${r.slice(0, 20)}`);
  }
});
