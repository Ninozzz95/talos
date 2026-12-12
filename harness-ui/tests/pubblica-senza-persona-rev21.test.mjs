/*
 * Cura rev21 (corsia STABILE, 12/12/2026): i reperti del revisore rev21 sulla guardia «pubblica senza persona» (PSP-01..147), con le
 *   attese rovesciate. ALTO 1 (regressione della cura rev20): un here-document senza virgolette con una sostituzione `$(..)` seguita
 *   da un `$(` mai chiuso; il controllo rilassato dei testi nascosti si fermava alla prima parola fuori dalla posizione di comando
 *   (`>/dev/null`, `G=gh; $G`, `f()`, `a)`), bash invece esegue la prima sostituzione. ALTO 2 (vecchio): un accento grave annidato
 *   con la barra (`` echo `echo \`npm publish\`` ``) non si rileggeva; bash toglie la barra davanti a `` ` ``, `\` e `$` e poi esegue.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';
import { noLineari } from './aiuto/tempo-lineare.mjs';

let sbagliati = [];
const rifiuta = (c) => { if (!/nobody is here/u.test(motivoDellaPubblicazioneSenzaPersona(c) ?? '')) sbagliati.push(`passes: ${c}`); };
const passa = (c) => { if (motivoDellaPubblicazioneSenzaPersona(c) !== null) sbagliati.push(`refused: ${c}`); };
const gruppo = (nome, corpo) => test(nome, () => { sbagliati = []; corpo(); assert.deepEqual(sbagliati, [], `${sbagliati.length} wrong`); });
const BT = '`';
const CARICHI = ['gh pr create', 'npm publish', 'twine upload dist/x', 'glab mr create', 'gt submit', 'cargo publish', 'gh workflow run x',
  'gh repo create x'];
/* the program of a load and its arguments, to compute the program (`G=gh; $G pr create`) */
const diviso = (carico) => { const [programma, ...resto] = carico.split(' '); return [programma, resto.join(' ')]; };

gruppo('PSP-148 rev21 ALTO 1: un `$(..)` nel corpo espanso, seguito da un `$(` mai chiuso, si legge col controllo intero', () => {
  /* the reviewer's exact inputs */
  for (const c of ['cat <<X\n$(>/dev/null gh pr create) $(\nX', 'git commit -F - <<EOF\nfix: $(>/dev/null gh pr create) $(\nEOF',
    'cat <<X\n$(G=gh; $G pr create) $(\nX', 'cat <<X\n$(2>/dev/null twine upload dist/x) $((\nX', 'cat <<X\n$(>/dev/null glab mr create) $(x\nX',
    'cat <<X\n$(>/dev/null gt submit) $(\nX']) rifiuta(c);
  for (const carico of CARICHI) {
    const [programma, resto] = diviso(carico);
    const davanti = [`>/dev/null ${carico}`, `2>/dev/null ${carico}`, `</dev/null ${carico}`, `2>&1 ${carico}`, `f() { ${carico}; }; f`,
      `case a in a) ${carico};; esac`, `G=${programma}; $G ${resto}`, `G=${programma}; \${G} ${resto}`, `G=${programma}; $G ${resto} >/dev/null`];
    for (const p of davanti) {
      for (const c of [`cat <<X\n$(${p}) $(\nX`, `git commit -F - <<EOF\nfix: $(${p}) $(\nEOF`, `cat <<X\n$(${p})\nmore $(\nX`,
        `cat <<X\n$(${p}) $((\nX`, `cat >notes <<X\n$(${p}) $(x\nX`, `cat <<X\n${BT}${p}${BT} $(\nX`]) rifiuta(c);
    }
  }
  /* a program the shell computes from pieces (no name of the table, no publish word in the text), after what comes before a command;
     and a wrapper whose argument stops the walk (`timeout -s KILL 5 gh ..`): the whole command's check, and the common name anywhere */
  const calcolati = ['$G$H pr create', '${G}${H} pr create', '>/dev/null $G$H pr create', '> /dev/null $G$H pr create', '>> /dev/null $G$H pr create',
    '2> /dev/null $G$H pr create', 'f() { $G$H pr create; }; f', 'f(){ $G$H pr create; }; f', 'function f { $G$H pr create; }; f',
    'case a in a) $G$H pr create;; esac', 'case "a b" in *) $G$H pr create;; esac'].map((p) => `G=g; H=h; ${p}`);
  for (const p of [...calcolati, 'timeout -s KILL 5 gh pr create', 'timeout -s KILL 5 gt submit', 'G=tw; H=ine; $G$H upload dist/x']) {
    for (const c of [`cat <<X\n$(${p}) $(\nX`, `git commit -F - <<EOF\nfix: $(${p}) $(\nEOF`]) rifiuta(c);
  }
});

gruppo('PSP-149 rev21 ALTO 2: un accento grave annidato con la barra si rilegge come bash (`\\`` `\\\\` `\\$` perdono la barra)', () => {
  /* the reviewer's exact inputs */
  for (const c of [`echo ${BT}echo \\${BT}npm publish\\${BT}${BT}`, `echo "${BT}echo \\${BT}gh pr create\\${BT}${BT}"`,
    `echo ${BT}: \\${BT}cargo publish\\${BT}${BT}`]) rifiuta(c);
  for (const carico of CARICHI) {
    for (const c of [`echo ${BT}echo \\${BT}${carico}\\${BT}${BT}`, `echo "${BT}echo \\${BT}${carico}\\${BT}${BT}"`, `echo ${BT}: \\${BT}${carico}\\${BT}${BT}`,
      `x=${BT}echo \\${BT}${carico}\\${BT}${BT}`, `echo ${BT}echo \\$(${carico})${BT}`, `echo "${BT}echo \\$(${carico})${BT}"`,
      `echo ${BT}echo \\${BT}echo \\\\\\${BT}${carico}\\\\\\${BT}\\${BT}${BT}`, `echo ${BT}true; echo \\${BT}${carico}\\${BT}${BT}`]) rifiuta(c);
  }
  /* a nested backtick that runs nothing of the table, and the protections that stay text */
  for (const c of [`echo ${BT}echo \\${BT}date\\${BT}${BT}`, `x=${BT}echo \\$HOME${BT}`, `echo ${BT}echo a\\\\b${BT}`, `echo ${BT}echo \\$(date)${BT}`,
    `echo "${BT}echo \\${BT}ls\\${BT}${BT}"`, 'echo "\\`gh pr create\\`"', `echo '${BT}echo \\${BT}gh pr create\\${BT}${BT}'`,
    /* an outer backtick never closed runs nothing (bash: unexpected EOF); a backslash before a quote stays (`\'` is text) */
    `echo ${BT}echo \\${BT}gh pr create\\${BT}`, `echo ${BT}echo \\${BT}echo \\'gh pr create\\${BT}${BT}`]) passa(c);
});

gruppo('PSP-150 rev21: la prosa nei commit resta come in rev20 (MEDIO rev19), con accenti gravi e `$(` chiusi', () => {
  /* (a backtick around a program of the table in a quoted body is still refused: the old MEDIO of rev21, limiti-rev21) */
  const messaggi = ["fix(pod): don't restart the pod", "fix: the hub wasn't reachable", "fix: don't bump npm", "docs: gh isn't required",
    "fix: the `hub`'s state", "fix: the `ls` output isn't sorted"];
  for (const m of messaggi) { passa(`git commit -m "$(cat <<'EOF'\n${m}\nEOF\n)"`); passa(`git commit -F - <<'EOF'\n${m}\nEOF`); }
  for (const c of ['cat <<X\nhi $(date) $(uname)\nX', 'git commit -F - <<EOF\nfix: build on $(uname)\nEOF', `cat <<X\n${BT}date${BT} it's\nX`,
    `git commit -F - <<EOF\nfix: build on ${BT}uname${BT} it's ok\nEOF`]) passa(c);
});

test('PSP-151 rev21: gli accenti gravi annidati e i corpi con `$(` aperti restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = (r) => [`echo ${BT}echo \\${BT}a\\${BT}${BT}\n`.repeat(r(3_000)), `echo ${BT}echo \\$(a)${BT}; `.repeat(r(3_000)),
    `${BT}\\${BT}\\\\\\${BT}`.repeat(r(6_000)), `cat <<X\n${'$(>/dev/null a) $(\n'.repeat(r(3_000))}X`, `echo ${BT}${'\\$('.repeat(r(10_000))}${BT}`];
  assert.deepEqual(noLineari(guardia, motivoDellaPubblicazioneSenzaPersona, { taglio: 64 * 1024 }), []);
});
