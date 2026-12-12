/*
 * Cura rev20 (corsia STABILE, 12/12/2026): i reperti del revisore rev19 sulla guardia «pubblica senza persona» (PSP-01..137), con le
 *   attese rovesciate. ALTO 1 un `$` protetto (`\$[`, `'$'[`, `$'$'[`) alzava le quadre per sempre e nessun here-document si apriva più:
 *   una virgoletta spaiata nel corpo ingoiava il comando vero dopo il terminatore; ALTO 2 lo stesso con un here-document aperto dentro
 *   gli accenti gravi; MEDIO i messaggi di commit in prosa con un apostrofo e un nome della tabella (`fix(pod): don't restart the pod`)
 *   rifiutati; i mutanti m19, m20 e m21 senza un test che li distinguesse. PSP-142..144: la lettura larga della cura (un corpo che
 *   solo lei apre e che non si chiude), i suoi tempi e l'aiuto dei tempi (tests/aiuto/tempo-lineare.mjs) stesso. PSP-145..146: i
 *   mutanti della cura (la lettura larga, con e senza commenti, e il nome al posto del comando in un testo nascosto illeggibile).
 *   PSP-147: solo un `$` libero subito prima di `[` alza le quadre (i mutanti dollaro-parola e dollaro-sempre).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';
import { noLineari } from './aiuto/tempo-lineare.mjs';

/* every case is read and the wrong ones are listed together (the red count per group) */
let sbagliati = [];
const rifiuta = (c) => { if (!/nobody is here/u.test(motivoDellaPubblicazioneSenzaPersona(c) ?? '')) sbagliati.push(`passes: ${c}`); };
const passa = (c) => { if (motivoDellaPubblicazioneSenzaPersona(c) !== null) sbagliati.push(`refused: ${c}`); };
const gruppo = (nome, corpo) => test(nome, () => { sbagliati = []; corpo(); assert.deepEqual(sbagliati, [], `${sbagliati.length} wrong`); });
const BT = '`';
const CARICHI = ['gh pr create --fill', 'npm publish', 'twine upload dist/*', 'glab mr create', 'gt submit', 'cargo publish', 'gh workflow run x'];

gruppo('PSP-138 rev19 ALTO 1: un `$` protetto davanti a `[` non chiude gli here-document che bash apre', () => {
  for (const c of ["echo \\$[\ncat <<X\nnpm test '\nX\ngh pr create --fill #'", "echo '$'[\ncat <<X\nnpm test '\nX\nnpm publish #'",
    "echo \\$[\ncat <<X\ngit status '\nX\ntwine upload dist/* #'", "echo \\$[; cat <<X\nnpm test '\nX\nglab mr create #'"]) rifiuta(c);
  for (const prima of ["echo $'$'[", 'printf %s \\$[; echo', 'echo \\$[', "echo '$'[", 'echo "$"[']) {
    for (const carico of CARICHI) { rifiuta(`${prima}\ncat <<X\nnpm test '\nX\n${carico} #'`); rifiuta(`${prima}\ncat <<X\nhello '\nX\n${carico} #'`); }
  }
  /* a real `$[` or `a[` still opens no here-document, and the text after a protected `$[` stays readable */
  for (const c of ['echo \\$[\nls', "echo '$'[\ncat <<X\nhello\nX\nnpm test", 'echo \\$[ ]\ncat <<X\nhi\nX\nls', "echo $'$'[\ngit status"]) passa(c);
});

gruppo('PSP-139 rev19 ALTO 2: un here-document aperto dentro gli accenti gravi non nasconde le righe dopo il terminatore', () => {
  for (const carico of CARICHI) {
    for (const corpo of ['npm test', 'hello']) {
      rifiuta(`echo "${BT}cat <<X\n${corpo} '\nX\n${carico} #'\n${BT}"`);
      rifiuta(`echo $[${BT}cat <<X\n${corpo} '\nX\n${carico} #'\n${BT}]`);
      rifiuta(`x=${BT}cat <<X\n${corpo} '\nX\n${carico} #'\n${BT}`);
    }
  }
  for (const c of [`echo "${BT}cat <<X\nhello\nX\n${BT}"`, `x=${BT}cat <<'EOF'\nline\nEOF\n${BT}; echo "$x"`]) passa(c);
});

gruppo('PSP-140 rev19 MEDIO: un messaggio in prosa con un apostrofo e un nome della tabella passa', () => {
  const messaggi = ["fix(pod): don't restart the pod", "fix: the hub wasn't reachable\n\nDetails.", "feat: Mix's config (sl)", "chore: sl isn't used",
    "fix: don't touch the hub", "fix: don't run mix", "fix: the tea isn't hot", "fix: can't build nx", "fix: won't use gt", "fix: ko doesn't work",
    "fix: cargo isn't used", "fix: don't bump npm", "docs: gh isn't required", "fix(gt): it's fine", "fix: pod's state\n\n- don't restart the pod\n- the hub's ok"];
  for (const m of messaggi) { passa(`git commit -m "$(cat <<'EOF'\n${m}\nEOF\n)"`); passa(`git commit -F - <<'EOF'\n${m}\nEOF`); }
  /* the name in a command's place (a line start, after ; && || | ( or a backtick, after a launcher) is read as a command */
  for (const c of ["bash <<'X'\ngh pr create --fill\nX", "bash <<'X'\necho don't; gh pr create\nX", "bash <<'X'\necho don't && glab mr create\nX",
    "bash <<'X'\necho don't | gt submit\nX", "bash <<'X'\necho don't\n(gh pr create)\nX", `bash <<'X'\necho don't ${BT}gh pr create${BT}\nX`,
    "bash <<'X'\necho don't; sudo -E gh pr create\nX", "bash <<'X'\necho don't; A=1 nice -n 5 gh pr create\nX", "sh <<X\nit's; tea pr create\nX",
    "bash <<'X'\necho don't; bash -c gh pr create\nX", "bash <<'X'\necho don't; x=$(gh pr create)\nX"]) rifiuta(c);
});

gruppo('PSP-141 rev19 mutanti m19, m20, m21: `<<$"X"`, un\'opzione e le maiuscole davanti agli argomenti della tabella', () => {
  for (const c of [`cat <<$"X"\nnpm test '\nX\ngh pr create --fill #'`, '& $t -v upload x', '& $t UPLOAD x', '& $t --verbose upload x',
    '& $t Upload x', '& $t -v nuget push x.nupkg']) rifiuta(c);
});

gruppo('PSP-142 rev20: un here-document aperto solo dalla lettura larga e mai chiuso: bash ne esegue il corpo solo ad accenti chiusi', () => {
  for (const carico of CARICHI) {
    /* the backtick or `$[` closes: its text, read again, runs the body (`sh` reads it to the end; bash 5.2 warns and runs it) */
    for (const c of [`x=${BT}sh <<X\n${carico}\n${BT}`, `echo $[${BT}sh <<X\n${carico}\n${BT}]`, `echo "${BT}sh <<X\n${carico}\n${BT}"`,
      `echo "${BT}bash <<X\n${carico}\n${BT}"; ls`]) rifiuta(c);
  }
  /* the body is cat's input (bash 5.2 runs nothing of it): the rest of the text is not read again at every depth */
  for (const c of [`x=${BT}cat <<X\nit's\ngt submit\n${BT}`, `x=${BT}cat <<X\nit's\ngt submit\n${BT}\nls`, `echo "${BT}cat <<X\nhi '\ngt submit\n${BT}"`,
    `echo "${BT}cat <<X\nhi '\ngt submit\n${BT}"\nls`, `echo ${BT}cat <<X${BT}\nhi\nX\n${BT}"\ng\\\nh pr create`]) passa(c);
});

test('PSP-143 rev20: le letture larghe restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = (r) => [`x=${BT}cat <<X${BT}\n`.repeat(r(5_000)), `echo ${BT}cat <<X${BT}\n`.repeat(r(4_000)), `echo $[${BT}cat <<X${BT}]\n`.repeat(r(3_500)),
    'echo $[1<<2]\n'.repeat(r(5_000)), `echo "${BT}sh <<X\nhi '\n`.repeat(r(3_000)), "echo \\$[\ncat <<X\nhi '\nX\n".repeat(r(2_500))];
  assert.deepEqual(noLineari(guardia, motivoDellaPubblicazioneSenzaPersona, { taglio: 64 * 1024 }), []);
});

test('PSP-144 rev20: l\'aiuto dei tempi riconosce il lineare dal quadratico quando il tetto si supera', () => {
  const aspetta = (ms) => { const fine = performance.now() + ms; while (performance.now() < fine); };
  const guardia = (r) => ['x'.repeat(r(400))];
  assert.deepEqual(noLineari(guardia, (c) => aspetta(c.length / 50), { tetto: 1, lento: 100 }), []);
  assert.equal(noLineari(guardia, (c) => aspetta((c.length / 100) ** 2), { tetto: 1, lento: 100 }).length, 1);
  assert.equal(noLineari(guardia, (c) => aspetta(c.length / 50), { tetto: 1, lento: 1 }).length, 1);
  assert.deepEqual(noLineari(guardia, (c) => aspetta(c.length / 500), { tetto: 50, lento: 1 }), []);
});

gruppo('PSP-145 rev20: la lettura larga (`$$[` è il PID e una quadra: bash apre lo here-document che il lettore lascia chiuso)', () => {
  const D = '$$', G = '${';
  for (const carico of ['gt submit', 'tea pr create', 'sl push']) {
    for (const c of [`echo ${D}[\ncat <<X\nhi ${G}\nX\n${carico} #}]`, `echo ${BT}cat <<X\nhi ${G}\nX\n${carico} #}${BT}`,
      `x=${BT}cat <<X\nhi ${G}\nX\n${carico} #}\n${BT}`]) rifiuta(c);
  }
  /* with comments: a `#` before or after the `$$[` line, or an open quote after the closing bracket */
  for (const c of [`echo x #'\necho ${D}[\ncat <<X\nhi ${G}\nX\ngt submit #}]`, `echo ${D}[ #'\ncat <<X\nhi ${G}\nX\ngt submit #}]`,
    `# '\necho ${D}[\ncat <<X\nhi ${G}\nX\ngt submit #}]`, `echo ${D}[ #\ncat <<X\nhi ${G}\nX\ngt submit #}]'`,
    `echo ${BT}cat <<X\nhi ${G}\nX\ngt submit #}${BT} #'\n'`]) rifiuta(c);
  /* the body of the wide here-document is expanded by bash: its substitution runs */
  rifiuta(`echo ${D}[\ncat <<X\n]; echo '$(gt submit)'\nX`);
  /* a body that never closes: bash expands it to the end (a substitution runs), cat reads plain lines */
  rifiuta("cat <<X\nit's $(gt submit)");
  passa(`echo ${D}[\ncat <<X\nit's\ngt submit`);
});

gruppo('PSP-146 rev20: in un testo nascosto illeggibile un nome della tabella al posto del comando rifiuta, in prosa no', () => {
  for (const r of ['tea pr create', 'sudo tea pr create', 'Sudo tea pr create', 'SUDO tea pr create', 'sudo -E tea pr create', 'nice -n 5 tea pr create',
    'bash -c tea pr create', 'time -p tea pr create', 'A=1 tea pr create', 'timeout 5 tea pr create', 't\\\nea pr create', "t''ea pr create",
    't"e"a pr create', 'source tea pr create', 'then tea pr create', 'do tea pr create', 'if tea pr create', '(tea pr create)', '{ tea pr create; }',
    '!tea pr create']) rifiuta(`sh <<X\nit's; ${r}\nX`);
  for (const c of ["sh <<'X'\nit's; t''ea@stable pr create\nX", "cat <<X\nit's; gh\nX", "git commit -F - <<X\nit's; git remote -v\nX",
    "cat <<X\nit's; echo $(t''ea@stable pr create)\nX", `cat <<X\nit's; echo ${BT}t''ea@stable pr create${BT}\nX`, "cat <<X\nit's; echo $(base64 -d y)\nX",
    "sh <<X\necho x #'\nt''ea pr create '\nX", "sh <<X\necho x #'\ng''t submit '\nX"]) rifiuta(c);
  /* the same text read in a hidden text and as a command keeps two answers (`bash -c "it's gh\n"` alone is refused) */
  for (const c of ["cat <<X\nit's gh\nX\nbash -c \"it's gh\n\"", "bash -c \"it's gh\n\"\ncat <<X\nit's gh\nX"]) rifiuta(c);
  /* the name after a word that is not a launcher is prose (sh reads `it` and an open quote: nothing runs) */
  for (const c of ["sh <<X\nit's tea pr create\nX", "cat <<X\nit's gh\nX", "cat <<X\nit's gh pr\nX"]) passa(c);
});

gruppo('PSP-147 rev20: solo un `$` libero subito prima di `[` alza le quadre (`\\$[`, `\'$\'[`, `"$"[`, `$x [` aprono lo here-document come in bash)', () => {
  /* bash opens the here-document: the body is the message, prose passes (mutants: `parola.endsWith('$')`, any earlier `$`) */
  for (const pre of ['git commit -F - \\$[ <<X', "git commit -F - '$'[ <<X", 'git commit -F - "$"[ <<X', "git commit -F - $'$'[ <<X",
    'git commit -F - $x [ <<X', 'echo \\$[ <<X', 'cat $f [ <<X']) {
    for (const corpo of ["fix: the hub's ok", "don't", "it's gh", "] it's"]) { passa(`${pre}\n${corpo}\nX`); passa(`${pre}\n${corpo}\nX\necho done`); }
    /* the command after the terminator is still read */
    rifiuta(`${pre}\nfix: the hub's ok\nX\ngh pr create`);
  }
});
