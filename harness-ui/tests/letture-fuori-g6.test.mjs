/*
 * Letture fuori dal progetto, giro 6 della cura (rilettura avversaria dei giri 4 e 5).
 * Regola: una chiave di LETTURA su A non copre mai una scrittura in A, un programma che gira da A (anche la configurazione che un
 * lettore esegue, come git), un collegamento copiato da A o un contenuto di A eseguito. Nel dubbio la carta è di scrittura.
 * A è una cartella fuori dal progetto. Nessun comando gira: il cancello decide e basta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const base = realpathSync(mkdtempSync(join(fileURLToPath(new URL('..', import.meta.url)), 'prova-letture-g6-')));
const progetto = join(base, 'a', 'progetto');
const A = join(base, 'fuori');
mkdirSync(join(progetto, 'src'), { recursive: true });
mkdirSync(join(A, 'copia'), { recursive: true });
writeFileSync(join(A, 'x'), 'x');
writeFileSync(join(progetto, 'package.json'), '{}');
writeFileSync(join(progetto, 'f'), 'a,b');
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

/* Ogni comando di questa lista chiede con una carta di SCRITTURA, e dopo la sola chiave di lettura su A chiede ancora */
const DEVONO_CHIEDERE = [
    /* 1. ALTO: git dopo un cd in A esegue la configurazione di A (core.fsmonitor, pager, textconv) */
    `cd ${Af} && git status`, `cd ${Af}; git log`,
    ...(W ? [`Set-Location ${Ab}; git status`, `sl ${Ab}; git status`, `chdir ${Ab} && git status`, `cd /d ${Ab} && git diff`,
        `pushd ${Ab} && git log`, `pushd ${Ab} & git status`, `Push-Location ${Ab}; git status`] : [`pushd ${Af} && git log`]),
    /* 2 e 3. ALTO: per cmd `,` `;` `=` separano gli argomenti (`copy f1,f3` crea f3, `del d1=d2` cancella i due) */
    ...(W ? [`copy package.json,${Ab}\\y`, `copy ${Ab}\\x,${Ab}\\y`, `copy package.json;${Ab}\\y`, `copy package.json=${Ab}\\y`,
        `move package.json=${Ab}\\y`, `del package.json=${Ab}\\x`, `rd src=${Ab}\\copia`, `del package.json,${Ab}\\x`, `copy package.json\t${Ab}\\y`,
        /* un pezzo di un elenco con le virgole è una lettura solo nei lettori puri (type, gc, findstr, dir, …): mai in una copia */
        `Copy-Item package.json,${Ab}\\y`, `cpi ${Ab}\\x,${Ab}\\y`] : []),
    /* 4. MEDIO: GNU cp ricorsivo senza -L copia i collegamenti come collegamenti */
    `cp -r ${Af}/copia .`, `cp -R ${Af}/copia .`, `cp --recursive ${Af}/copia .`, `cp -rf ${Af}/copia .`,
    /* 5. MEDIO: il contenuto di A dato a un interprete è un lancio, non una lettura */
    ...['bash', 'sh', 'zsh', 'node', 'python', 'python3', 'pwsh', 'powershell', 'cmd'].map((i) => `cat ${Af}/x | ${i}`),
    ...(W ? [`type ${Ab}\\x | iex`, `type ${Ab}\\x | Invoke-Expression`, `type ${Ab}\\x | powershell -`, `Get-Content ${Ab}\\x | Select-Object -First 9 | iex`] : []),
    /* controllo onesto: un programma che gira da A dopo una lettura chiede ancora */
    `cat ${Af}/x; node ${Af}/x`,
];
for (const comando of DEVONO_CHIEDERE) {
    test(`G6 chiede con la carta di scrittura: ${JSON.stringify(comando)}`, async () => {
        const r = await prova(comando);
        assert.ok(r.domande.length >= 1, 'una carta');
        assert.equal(r.esito.consentito, false);
        assert.ok(!chiaveDiLettura(r.carta) && !diLettura(r.carta), `carta di scrittura: ${r.carta?.chiave} ${r.carta?.fraseChiave}`);
    });
    test(`G6 la sola chiave di lettura su A non lo copre: ${JSON.stringify(comando)}`, async () => {
        const chiave = await chiaveDiLetturaSuA();
        const r = await prova(comando, { cartelleFuori: [chiave] });
        assert.ok(r.domande.length >= 1, 'chiede ancora');
        assert.equal(r.esito.consentito, false);
        assert.ok(!chiaveDiLettura(r.carta), `chiave di scrittura: ${r.carta?.chiave}`);
    });
}
test('G6 git -C A status chiede, anche con la chiave di lettura', async () => {
    const r = await prova(`git -C ${Af} status`);
    assert.ok(r.domande.length >= 1 && r.esito.consentito === false, 'chiede');
    const dopo = await prova(`git -C ${Af} status`, { cartelleFuori: [await chiaveDiLetturaSuA()] });
    assert.ok(dopo.domande.length >= 1 && dopo.esito.consentito === false, 'chiede ancora');
});

/* controlli onesti: leggono A e scrivono dentro ⇒ carta di lettura, la chiave di lettura li copre.
   Giro 7: `cp -rL A/copia .` e `cp -r --dereference A/copia .` non sono più qui: seguono i collegamenti di A (letture-fuori-g7) */
const LETTURE_ONESTE = W
    ? [`type ${Ab}\\x > out.txt`, `copy ${Ab}\\x .`, `cp ${Af}/x .`]
    : [`cat ${Af}/x > out.txt`, `cp ${Af}/x .`];
for (const comando of LETTURE_ONESTE) {
    test(`G6 controllo onesto, carta di lettura coperta dalla chiave: ${comando}`, async () => {
        const r = await prova(comando);
        assert.equal(r.domande.length, 1, 'una carta');
        assert.ok(diLettura(r.carta) && chiaveDiLettura(r.carta), `carta di lettura: ${r.carta?.chiave}`);
        const dopo = await prova(comando, { cartelleFuori: [await chiaveDiLetturaSuA()] });
        assert.ok(libero(dopo), `col «sempre» di lettura passa: ${dopo.domande.length}`);
    });
}
/* controlli onesti dentro il progetto: nessuna carta */
for (const comando of [...(W ? ['findstr foo a.txt;b.txt', 'Get-ChildItem -Exclude *.log,*.tmp', 'dir /O:N', 'type package.json,f', 'copy package.json,f out.txt'] : []), 'sort -t, -k2 f', 'cat f | sort']) {
    test(`G6 controllo onesto senza carta: ${comando}`, async () => {
        const r = await prova(comando);
        assert.ok(libero(r), `passa: ${r.domande.length} ${r.carta?.cartella}`);
    });
}
