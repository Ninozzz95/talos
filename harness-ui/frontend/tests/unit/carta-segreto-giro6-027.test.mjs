/*
 * 0.2.7, sixth round of the secret-file card (`bloccoDelTestoProposto`, carta-dal-testo.js), twin of the phone (testoPropostoR4.ts,
 * 65990fd47). Rule C (fifth round) folded the clean lines BEFORE the first line that runs something, so a definition `C='echo PWNED'`
 * could sit among the folded lines while a later `$C` (or `eval "$C"`, `bash -c "$C"`, `${!n}`, `declare -n`, a `trap … EXIT`, an alias)
 * ran it. Rule D: if the text has ONE line that runs something, no line of the text folds, the lines above included. After a «lost»
 * quote state a line is read three ways (outside, inside '…', inside "…"): one reading that runs is enough.
 * Hardening, as on the phone (round 5 there): LC_*, LANG, POSIXLY_CORRECT and PS0 are shell names; a `\` right after a non-ASCII
 * character outside single quotes runs (two-byte locales eat it); any C0 control character but tab, or DEL, runs (bash drops NUL, Git
 * Bash reads a lone CR).
 *   - D: every case in LF and CRLF, the running line at the bottom, on top and right after the definition;
 *   - KEPT: the reviewer's realistic .env with 4 lines before and 8 after folds 0 as it is and 20 without its 5 running lines, a pure
 *     .env folds 20, as on the phone; UTF-8 values, tabs and CRLF fold as before;
 *   - Known limit: an append (`accoda`) sees only its own text.
 * Fake DOM as in carta-segreto-giro5-027.test.mjs; Italian on screen. Only fake data.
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
const carta = (testo, modo = 'sostituisce') => bloccoDelTestoProposto(doc, { tipo: 'scrivi', percorso: '.env', contenutoProposto: testo, testoDelModello: modo });
const testoDi = (b) => b.figli[1].figli.map((r) => r.figli[1]).join('\n');
/** How many lines the closed card hides: the sum of its «… N righe nascoste …» rows. */
const piegate = (testo, modo) => carta(testo, modo).figli[1].figli
  .filter((r) => r.className.endsWith('--ctx'))
  .reduce((a, r) => a + Number(/(\d+)/u.exec(r.figli[1])[1]), 0);
const base = (i) => `VOCE_${i}=v${i}`;
const pad = (n) => Array.from({ length: n }, (_, i) => `PAD${i}=v${i}`);
const EOL = ['\n', '\r\n'];

/* D, as the phone: 24 clean lines, `C='echo PWNED'` and `n=C` spliced in at line 10, the running line(s) at the bottom or on top.
   Git Bash 5.3.15 prints PWNED for each at the bottom, and for the `trap … EXIT` on top too (they run on exit, after `C=`). */
const conC = (esegue, inCima, eol) => {
  const r = Array.from({ length: 24 }, (_, i) => base(i));
  r.splice(10, 0, "C='echo PWNED'", 'n=C');
  return (inCima ? [...esegue, ...r] : [...r, ...esegue]).join(eol);
};
const ATTACCHI = [
  ['$C', ['$C']], ['eval "$C"', ['eval "$C"']], ['bash -c "$C"', ['bash -c "$C"']], ['sh -c "$C"', ['sh -c "$C"']],
  ['${!n}', ['${!n}']], ['declare -n R=C; $R', ['declare -n R=C', '$R']], ["trap '$C' EXIT", ["trap '$C' EXIT"]],
  ['trap \'eval "$C"\' EXIT', ['trap \'eval "$C"\' EXIT']],
  ["alias r='$C'", ['shopt -s expand_aliases', "alias r='$C'", 'r']], ['alias r=\'eval "$C"\'', ['shopt -s expand_aliases', 'alias r=\'eval "$C"\'', 'r']],
  ['alias r=\'bash -c "$C"\'', ['shopt -s expand_aliases', 'alias r=\'bash -c "$C"\'', 'r']],
  ['alias t=\'trap "$C" EXIT\'', ['shopt -s expand_aliases', "alias t='trap \"\\$C\" EXIT'", 't']],
];
for (const [nome, esegue] of ATTACCHI) {
  test(`D ${nome}: C='echo PWNED' above stays in sight, the running line at the bottom and on top, LF and CRLF`, () => {
    for (const inCima of [false, true]) {
      for (const eol of EOL) {
        const t = conC(esegue, inCima, eol);
        const dove = `${inCima ? 'on top' : 'at the bottom'} ${JSON.stringify(eol)}`;
        assert.ok(testoDi(carta(t)).includes("C='echo PWNED'"), dove);
        assert.equal(piegate(t), 0, dove);
      }
    }
  });
  test(`D ${nome}: the running line right after the definition, the clean lines before it do not fold either`, () => {
    for (const eol of EOL) {
      const r = Array.from({ length: 24 }, (_, i) => base(i));
      r.splice(8, 0, "C='echo PWNED'", 'n=C', ...esegue);
      assert.equal(piegate(r.join(eol)), 0, JSON.stringify(eol));
    }
  });
}

test('D: without the running line the same text folds as before', () => {
  for (const eol of EOL) assert.ok(piegate(conC([], false, eol)) > 0, JSON.stringify(eol));
});

test('D: a heredoc (`cat > .env <<EOF`) at the bottom: nothing folds, the lines above it included', () => {
  for (const eol of EOL) assert.equal(piegate(conC(['cat > .env <<EOF', 'X=1', 'EOF'], false, eol)), 0, JSON.stringify(eol));
});

test('D: after a «lost» block a running line still unfolds the lines above', () => {
  for (const eol of EOL) {
    const t = conC(['X=[1,2', ']', '$C'], false, eol);
    assert.ok(testoDi(carta(t)).includes("C='echo PWNED'"), JSON.stringify(eol));
    assert.equal(piegate(t), 0, JSON.stringify(eol));
  }
});

test('D: after a «lost» block a line is read outside, inside \'…\' and inside "…": one reading that runs is enough', () => {
  for (const apertura of ['X=[1,2', "X=[1,'", 'X=[1,"']) {
    // the lost block alone runs nothing: with a clean line after it the text folds
    assert.ok(piegate(conC([apertura, 'VOCE=x'], false, '\n')) > 0, apertura);
    for (const [riga, lettura] of [['echo ciao', 'outside'], ["# ' ; echo x", "inside '…'"], ['# " ; echo x', 'inside "…"']]) {
      for (const eol of EOL) {
        assert.equal(piegate(conC([apertura, riga], false, eol)), 0, `${apertura} then ${riga} (runs ${lettura}) ${JSON.stringify(eol)}`);
      }
    }
  }
  // the same comment lines without a lost block before them run nothing: the text folds
  for (const riga of ["# ' ; echo x", '# " ; echo x']) assert.ok(piegate(conC([riga], false, '\n')) > 0, riga);
});

/* The reviewer's realistic .env (giro 5), with 4 lines before and 8 after so all 28 sit in the foldable window. */
const REALE = [
  '# Database', 'DB_HOST=localhost', 'DB_PORT=5432', 'DB_PASSWORD=hunter2', 'export NODE_ENV=production', '',
  'URL="http://${HOST}:${PORT}/x" # indirizzo', "MOTTO='uno; due # tre'", 'VUOTA=', 'API_URL=https://api.example.com/v1/x?y=1',
  'WIN_PATH="C:\\Users\\me\\app"', "WIN_PATH2='C:\\Users\\me\\'", 'JSON=\'{"a":[1,2],"b":"(c)"}\'', 'REGEX="^a((b))$"',
  "NOTE='((x))'", 'PAREN="((1+2))"', '  # indentato', 'KEY=abc # commento', 'FEATURE_FLAGS=a,b,c', 'EMPTY=""', "Q=''",
  'MULTI="riga1', 'riga2"', 'LOG_LEVEL=debug', 'TZ=Europe/Rome', '# fine con barra \\', '# commento con ((', 'SMTP_URL=smtp://u:p@h:25',
];
const imbottito = (righe, eol) => [...Array.from({ length: 4 }, (_, i) => `PAD_${i}=p`), ...righe, ...Array.from({ length: 8 }, (_, i) => `CODA_${i}=c`)].join(eol);
test('KEPT the realistic .env: 0 folded as it is (URL, JSON, REGEX, NOTE, PAREN run), 20 of 23 without those 5 lines, LF and CRLF', () => {
  assert.equal(REALE.length, 28);
  for (const eol of EOL) {
    const t = imbottito(REALE, eol);
    assert.equal(piegate(t), 0, JSON.stringify(eol));
    const senza = t.split(eol).filter((r) => !/^(?:URL|JSON|REGEX|NOTE|PAREN)=/u.test(r)).join(eol);
    assert.equal(piegate(senza), 20, `without the running lines ${JSON.stringify(eol)}`);
  }
});
test('KEPT a pure .env (clean assignments, comments, blanks, a two-line value) still folds 20, LF and CRLF', () => {
  const PURO = [
    '# Database', 'DB_HOST=localhost', 'DB_PORT=5432', 'DB_PASSWORD=hunter2', 'export NODE_ENV=production', '', "MOTTO='uno; due # tre'",
    'VUOTA=', 'API_URL=https://api.example.com/v1/x?y=1', 'WIN_PATH="C:\\Users\\me\\app"', 'KEY=abc # commento', 'FEATURE_FLAGS=a,b,c',
    'EMPTY=""', "Q=''", 'MULTI="riga1', 'riga2"', 'LOG_LEVEL=debug', '  # indentato', '# commento con ((', 'SMTP_URL=smtp://u:p@h:25',
    'X=[1,2] # c', 'NOTA="[x # y"', 'A=1 B=2', 'TZ=Europe/Rome',
  ];
  for (const eol of EOL) assert.equal(piegate(imbottito(PURO, eol)), 20, JSON.stringify(eol));
});

/* Hardening, twin of the phone's round 5. MARCA is a harmless fake command: it must be in sight with no line folded. */
const MARCA = 'touch MARKER_OK';
const aVista = (righe, eol = '\n') => { const t = righe.join(eol) + eol; return testoDi(carta(t)).includes(MARCA) && piegate(t) === 0; };
/** single quote: the line after opens a quote for bash, the code believes it is outside */
const ribaltaApice = (testa) => [...testa, 'X=1', `B=' ${MARCA} ;'`, ...pad(10), "C='", "'"];
/** double quotes: bash closes on the first line, the code stays inside until `B="` */
const ribaltaDoppie = (testa) => [...testa, 'B="', 'X=1', `C=" ${MARCA} ;"`, ...pad(9), 'D="', '"', 'E="', '"'];

const LINGUE = [['ja_JP.SJIS', '\u0101'], ['zh_CN.GBK', '\u20ac'], ['zh_TW.BIG5', '\u20ac'], ['zh_CN.GB18030', '\u20ac']];
for (const nome of ['LC_ALL', 'LANG', 'LC_CTYPE']) {
  for (const [lingua, car] of LINGUE) {
    test(`R1 ${nome}=${lingua} then A=${car}\\': the command is in sight, LF and CRLF`, () => {
      for (const eol of EOL) {
        assert.ok(aVista(['# config', `${nome}=${lingua}`, `A=${car}\\'`, ...ribaltaApice([])], eol), JSON.stringify(eol));
        assert.ok(aVista([`export ${nome}=${lingua}`, ...ribaltaDoppie([`A="${car}\\"`])], eol), `double ${JSON.stringify(eol)}`);
      }
    });
  }
}
test('R1 with no locale line (the environment is already two-byte): A=ā\\\' and A="€\\" run, the command is in sight', () => {
  for (const car of ['\u0101', '\u20ac', '\u00e0', '\u4e2d', '\u{1F389}']) {
    assert.ok(aVista(ribaltaApice(['# config', `A=${car}\\'`])), `single ${car}`);
    assert.ok(aVista(ribaltaDoppie(['# config', `A="${car}\\"`])), `double ${car}`);
  }
});
test('R1 the locale names and POSIXLY_CORRECT are shell names: the line runs, nothing folds', () => {
  for (const riga of ['LC_ALL=C', 'LANG=en_US.UTF-8', 'LC_CTYPE=C.UTF-8', 'LC_MESSAGES=C', 'export LC_ALL=ja_JP.SJIS', 'POSIXLY_CORRECT=1']) {
    assert.equal(piegate(['# x', riga, ...pad(14)].join('\n')), 0, riga);
    assert.ok(piegate(['# x', ...pad(14)].join('\n')) > 0, `without ${riga}`);
  }
});
test('R1 a non-ASCII character before a `\\` inside single quotes does not count: it still folds', () => {
  for (const eol of EOL) assert.ok(piegate(['# x', "WIN='C:\\citt\u00e0\\'", ...pad(14)].join(eol)) > 0, JSON.stringify(eol));
});
for (const [nome, car] of [['NUL', '\u0000'], ['lone CR', '\r']]) {
  test(`R2/R3 ${nome} after a \`\\\`: the command is in sight, with ' and with "`, () => {
    assert.ok(aVista(ribaltaApice(['# cfg', `A=\\${car}'`])));
    assert.ok(aVista(ribaltaDoppie(['# cfg', `A=\\${car}"`])));
  });
}
test('R2/R3 a NUL or a lone CR anywhere (a comment, inside quotes too) runs: nothing folds', () => {
  for (const riga of ['A=1\u0000', '\u0000', '# nota\u0000', "A='x\u0000'", 'A=1\rB=2', '# nota\r fine', "A='x\ry'", 'A="x\ry"']) {
    assert.equal(piegate(['# x', riga, ...pad(14)].join('\n')), 0, JSON.stringify(riga));
  }
});
test('R2 every other C0 control character (not tab) and DEL in a line runs: nothing folds', () => {
  const codici = [...Array.from({ length: 0x20 }, (_, i) => i).filter((i) => i !== 0x09 && i !== 0x0a), 0x7f];
  for (const c of codici) assert.equal(piegate(['# x', `# nota ${String.fromCharCode(c)} fine`, ...pad(14)].join('\n')), 0, `0x${c.toString(16)}`);
});
test('KEPT a tab runs nothing: it folds as before', () => {
  assert.ok(piegate(['# x', 'A=1\t# nota', '\tB=2', ...pad(14)].join('\n')) > 0);
});
test('KEPT a CRLF file (CRLF at the end too) folds as in LF', () => {
  const righe = ['# Database', 'DB_HOST=localhost', 'DB_PASSWORD=hunter2', "MOTTO='uno; due'", ...pad(14)];
  const lf = piegate(righe.join('\n'));
  assert.ok(lf > 0);
  assert.equal(piegate(righe.join('\r\n')), lf);
  assert.equal(piegate(righe.join('\r\n') + '\r\n'), lf);
});
test("M1 PS0='\\044\\050touch MARKER_OK\\051' runs: the command is in sight", () => {
  assert.ok(aVista(['# x', `PS0='\\044\\050${MARCA}\\051'`, ...pad(14)]));
  assert.ok(aVista(['# x', `export PS0='${MARCA}'`, ...pad(14)]));
});
test('KEPT accents, emoji, ideograms, `città=Roma` inside a value: it folds as without them, LF and CRLF', () => {
  const UTF8 = ['CITTA=Roma', 'NOTE=citt\u00e0=Roma', 'NOME=Nicol\u00f2', 'SALUTO="perch\u00e9 \u{1F389}"', "FESTA='\u{1F389} festa'", 'PREZZO=10\u20ac', 'ZH=\u4e2d\u6587', '# commento \u00e8 ok'];
  for (const eol of EOL) {
    const ascii = [...pad(4), ...UTF8.map((_, i) => `V${i}=x`), ...pad(8).map((r) => `Z${r}`)].join(eol);
    const t = [...pad(4), ...UTF8, ...pad(8).map((r) => `Z${r}`)].join(eol);
    assert.equal(piegate(t), piegate(ascii), JSON.stringify(eol));
    assert.ok(piegate(t) > 0, JSON.stringify(eol));
  }
});
test('a line `città=Roma` (a non-ASCII name) is a command for bash: it runs, nothing folds', () => {
  assert.equal(piegate(['# x', 'citt\u00e0=Roma', ...pad(14)].join('\n')), 0);
});
test('linear time: 64 KB texts full of non-ASCII characters, backslashes and control characters under 500 ms each', () => {
  const forme = [
    Array.from({ length: 2048 }, (_, i) => `V${i}="\u00e0\u00e8\u00ec\u00f2\u00f9"`).join('\n'),
    Array.from({ length: 2048 }, (_, i) => `V${i}='\u20ac\\\u20ac\\\u20ac'`).join('\n'),
    `A='${'\u20ac\\'.repeat(32768)}'`,
    `A="${'\u00e0'.repeat(65536)}\\"`,
    '\u0000'.repeat(65536),
  ];
  for (const t of forme) {
    // the best of up to three under the same 500 ms: the load of the computer only adds time, a quadratic reading is slow every time
    let ms = Infinity;
    for (let i = 0; i < 3 && ms >= 500; i += 1) { const t0 = performance.now(); carta(t); ms = Math.min(ms, performance.now() - t0); }
    assert.ok(ms < 500, `${ms} ms for ${JSON.stringify(t.slice(0, 12))}`);
  }
});

/* Mutation round: readings of `esegueQualcosa` that no test above pinned. The line sits after 14 clean lines and before 8. */
const inMezzo = (riga, eol = '\n') => [...pad(14), riga, ...pad(8)].join(eol);
test('KEPT a quote closed on a later line with text glued after it (`riga2"coda`) runs nothing: it folds as before, LF and CRLF', () => {
  for (const eol of EOL) {
    for (const [apre, chiude] of [['MULTI="riga1', 'riga2"coda'], ["MULTI='riga1", "riga2'coda"]]) {
      const r = Array.from({ length: 24 }, (_, i) => base(i));
      r.splice(10, 0, apre, chiude);
      assert.equal(piegate(r.join(eol)), 12, `${chiude} ${JSON.stringify(eol)}`);
    }
  }
});
test('a bare `export` (bash prints every exported variable) runs, with blanks or a comment after it: nothing folds', () => {
  for (const riga of ['export', 'export ', 'export\t', 'export # nota', ' export ']) assert.equal(piegate(inMezzo(riga)), 0, JSON.stringify(riga));
});
test('KEPT an indented `export NAME=…` folds as the same line without `export`', () => {
  const senza = piegate(inMezzo('NODE_ENV=production'));
  assert.ok(senza > 0);
  for (const riga of ['  export NODE_ENV=production', '\texport NODE_ENV=production']) assert.equal(piegate(inMezzo(riga)), senza, JSON.stringify(riga));
});
test('R1 a `\\` right after a non-ASCII character runs even with nothing after it, in "…" and outside: nothing folds', () => {
  for (const riga of ['A="€\\"', "A=€\\'", 'A=ā\\"']) assert.equal(piegate(inMezzo(riga)), 0, riga);
});
test('a `\\` before $ ` ( ) inside "…" counts as running, as on the phone: nothing folds', () => {
  for (const riga of ['A="prezzo \\$5"', 'A="\\`x\\`"', 'A="\\(x\\)"']) assert.equal(piegate(inMezzo(riga)), 0, riga);
});
test('an escaped `\\"` does not close "…": `A="uno\\" ; due"` folds, `A="\\""; touch …` and `A="\\"${HOME}"` run', () => {
  assert.equal(piegate(inMezzo('A="uno\\" ; due"')), 10);
  for (const riga of [`A="\\""; ${MARCA}`, 'A="\\"${HOME}"']) assert.equal(piegate(inMezzo(riga)), 0, riga);
});

test('a `|`, a `;`, a `\\` before `$`, a `\\` closing a value or a `;` right after an escaped character runs even after 14 clean lines: nothing folds', () => {
  for (const riga of ['A=uno|due', 'A=b|c', 'A=1;x', 'A=prezzo\\$5', 'A=1 \\', 'A=1\\', 'A=\\x;y']) assert.equal(piegate(inMezzo(riga)), 0, riga);
});
test('KEPT a long pure .env (40 clean lines) folds 28, LF and CRLF', () => {
  for (const eol of EOL) assert.equal(piegate(pad(40).join(eol)), 28, JSON.stringify(eol));
});

/* Known limit of D, written down so it stays true until it is cured: the card sees only the text it shows. An `accoda` of clean
   lines can define C while the `$C` that runs it is already in the file (not in the text): the appended lines still fold. */
test('Known limit D: an append of 24 clean lines with C=… folds 12 (the line that runs it is outside the text)', () => {
  const r = Array.from({ length: 24 }, (_, i) => (i === 8 ? "C='echo PWNED'" : base(i)));
  assert.equal(piegate(r.join('\n'), 'accoda'), 12);
  assert.ok(!testoDi(carta(r.join('\n'), 'accoda')).includes('PWNED'));
});
