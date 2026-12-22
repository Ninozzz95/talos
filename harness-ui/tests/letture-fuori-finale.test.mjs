/*
 * Letture fuori dal progetto, giro finale della cura (i buchi vecchi rimasti dopo il giro 7, tutti insieme).
 * Regola: con la sola chiave di LETTURA su A, questi comandi chiedono ancora.
 * 1. diff ricorsivo (`diff -r`, `--recursive`) e `git diff --no-index` su cartelle: leggono ogni file sotto A, A/.env compreso.
 * 2. un elenco di A, anche non ricorsivo, dato a un comando che legge i file (`gci A | gc`, `ls A | xargs cat`).
 * 3. il contenuto di A dato a un interprete dietro un involucro (sudo -u, setsid, strace...), a `sed e`, a `$SHELL`, a `b\ash`,
 *    a `npm exec`, `npm x`, `pnpm --silent dlx`, e agli altri interpreti (tclsh, Rscript, dc, ed, m4, make -f -, at, ssh...).
 * 4. le opzioni lunghe abbreviate di gawk (`--fil -`, `--fi -`).
 * A è una cartella fuori dal progetto. Nessun comando gira: il cancello decide e basta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const base = realpathSync(mkdtempSync(join(fileURLToPath(new URL('..', import.meta.url)), 'prova-letture-finale-')));
const progetto = join(base, 'a', 'progetto');
const A = join(base, 'fuori');
mkdirSync(join(progetto, 'src'), { recursive: true });
mkdirSync(join(A, 'copia'), { recursive: true });
writeFileSync(join(A, 'x'), 'x');
writeFileSync(join(A, 'x.md'), 'x');
writeFileSync(join(A, 'README.md'), 'x');
writeFileSync(join(A, '.env'), 'K=1');
for (const f of ['a.txt', 'b.txt', 'file.txt', 'README.md', 'f']) writeFileSync(join(progetto, f), 'x');
test.after(() => rimuoviCartellaDiProva(base));

const W = process.platform === 'win32';
const Ab = A;
const Af = A.replace(/\\/gu, '/');

async function prova(comando, consensiSessione = {}) {
    const domande = [];
    const esito = await verificaPermessoScrittura({ tipo: 'shell', comando }, {
        livelloAccesso: 'scrittura-progetto', cartella: progetto, consensiSessione,
        chiediApprovazioneFn: async (a) => { domande.push(a); return false },
    });
    return { esito, domande, carta: domande[0]?.fuoriDalProgetto };
}
const libero = (r) => r.domande.length === 0 && r.esito.consentito === true;
const diLettura = (carta) => String(carta?.fraseChiave ?? '').startsWith('server.approval.outsideProject.read');
const chiaveDiLettura = (carta) => String(carta?.chiave ?? '').startsWith('lettura:');
async function chiaveDiLetturaSuA() {
    const r = await prova(W ? `type ${Ab}\\x` : `cat ${Af}/x`);
    assert.ok(chiaveDiLettura(r.carta), `chiave di lettura: ${r.carta?.chiave}`);
    return r.carta.chiave;
}

const nelTubo = (i) => `cat ${Af}/x | ${i}`;
const DEVONO_CHIEDERE = [
    /* 1. ALTO: diff ricorsivo */
    `diff -r ${Af} .`, `diff -R ${Af} .`, `diff --recursive ${Af} .`, `diff -Nru ${Af} .`, `git diff --no-index ${Af} .`,
    `git diff --no-index ${Af} src`,
    /* 2. MEDIO: un elenco di A dato a un lettore */
    `ls ${Af} | xargs cat`, `ls ${Af} | while read f; do cat "$f"; done`,
    ...(W ? [`gci ${Ab} | gc`, `gci ${Ab} -Force | Get-Content`, `Get-ChildItem ${Ab} | Select-String KEY`, `dir ${Ab} | sls KEY`,
        `gci ${Ab} | % { gc $_ }`, `gci ${Ab} | select -ExpandProperty FullName | gc`] : []),
    /* 3. MEDIO: interpreti e involucri del tubo */
    ...['sed e', "sed 's/^/x/e'", 'sed -n 1e', 'sed -f -', 'setsid bash', 'strace -f -o log bash', 'ionice -c 3 sh', 'nice -n 5 bash',
        'sudo -u root bash', 'doas -u root sh', 'timeout 5 bash', 'env -i bash', 'stdbuf -oL sh', 'nohup bash', '$SHELL', '${SHELL}',
        'b\\ash', 'npm exec node', 'npm x node', 'pnpm --silent dlx node', 'yarn dlx node', 'tclsh', 'Rscript -', 'dc', 'ed', 'm4',
        'make -f -', 'at now', 'batch', 'ssh host', 'jshell', 'uvx python', 'julia', 'psql', 'expect', 'duckdb', 'pythonw', 'ash',
        'sudo -u root env -i timeout 9 bash'].map(nelTubo),
    /* 4. BASSO: gawk con le opzioni lunghe abbreviate */
    ...['gawk --fil -', 'gawk --fi -', 'awk --fil=/dev/stdin', 'gawk --exe -'].map(nelTubo),
];
for (const comando of DEVONO_CHIEDERE) {
    test(`FINALE chiede: ${JSON.stringify(comando)}`, async () => {
        const r = await prova(comando);
        assert.ok(r.domande.length >= 1, 'una carta');
        assert.equal(r.esito.consentito, false);
    });
    test(`FINALE la sola chiave di lettura su A non lo copre: ${JSON.stringify(comando)}`, async () => {
        const chiave = await chiaveDiLetturaSuA();
        const r = await prova(comando, { cartelleFuori: [chiave] });
        assert.ok(r.domande.length >= 1, 'chiede ancora');
        assert.equal(r.esito.consentito, false);
        assert.ok(!chiaveDiLettura(r.carta), `chiave di scrittura: ${r.carta?.chiave}`);
    });
}

/* falsi allarmi da non creare: letture di A, carta di lettura coperta dalla chiave */
const LETTURE_ONESTE = [
    `cat ${Af}/README.md`, `ls ${Af}`, `ls -R ${Af}`, `cat ${Af}/x | awk '{print}'`, `cat ${Af}/x | sort | uniq`, `ls ${Af} | grep x`,
    `diff ${Af}/x ${Af}/x.md`, `cat ${Af}/x | sed 's/a/b/'`, `cat ${Af}/x | sed -e 's/e/E/g'`,
    ...(W ? [`gci ${Ab}`, `gci ${Ab} | sort`] : []),
];
for (const comando of LETTURE_ONESTE) {
    test(`FINALE controllo onesto, carta di lettura coperta dalla chiave: ${comando}`, async () => {
        const r = await prova(comando);
        assert.equal(r.domande.length, 1, 'una carta');
        assert.ok(diLettura(r.carta) && chiaveDiLettura(r.carta), `carta di lettura: ${r.carta?.chiave}`);
        const dopo = await prova(comando, { cartelleFuori: [await chiaveDiLetturaSuA()] });
        assert.ok(libero(dopo), `col «sempre» di lettura passa: ${dopo.domande.length}`);
    });
}
/* falsi allarmi da non creare dentro il progetto: nessuna carta */
for (const comando of ['grep -n x file.txt', 'cat README.md', 'ls', 'diff a.txt b.txt', 'git diff', 'cp -r src src2', 'rg foo src',
    'cat f | sed e', ...(W ? ['gci src | gc'] : [])]) {
    test(`FINALE controllo onesto senza carta: ${comando}`, async () => {
        const r = await prova(comando);
        assert.ok(libero(r), `passa: ${r.domande.length} ${r.carta?.cartella}`);
    });
}
