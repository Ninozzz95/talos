/*
 * Letture fuori dal progetto, giro 7 della cura (rilettura del giro 6).
 * Regola: una copia o una ricerca RICORSIVA da A non è mai una lettura coperta dalla chiave di A, con o senza -L: legge ogni file
 * sotto A (anche A/.env) e segue i collegamenti che da A portano fuori. Il contenuto di A dato a un interprete (awk -f -, busybox,
 * npx, bunx, pnpm dlx, sqlite3, osascript) o una sostituzione di processo (`bash <(cat A/x)`) è un lancio, non una lettura.
 * A è una cartella fuori dal progetto. Nessun comando gira: il cancello decide e basta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const base = realpathSync(mkdtempSync(join(fileURLToPath(new URL('..', import.meta.url)), 'prova-letture-g7-')));
const progetto = join(base, 'a', 'progetto');
const A = join(base, 'fuori');
mkdirSync(join(progetto, 'src'), { recursive: true });
mkdirSync(join(A, 'copia'), { recursive: true });
writeFileSync(join(A, 'x'), 'x');
writeFileSync(join(A, 'x.md'), 'x');
writeFileSync(join(A, 'README.md'), 'x');
writeFileSync(join(A, 'package.json'), '{}');
writeFileSync(join(A, '.env'), 'K=1');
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
    /* 1. copie ricorsive, con o senza -L / --dereference */
    `cp -r ${Af}/copia out`, `cp -rL ${Af}/ out/`, `cp -r --dereference ${Af} out`, `cp -R ${Af}/copia out`, `cp -a ${Af}/copia out`,
    `cp -RL ${Af}/copia out`, `cp --recursive --dereference ${Af}/copia out`,
    ...(W ? [`Copy-Item -Recurse ${Ab}\\copia out`, `Copy-Item ${Ab}\\copia out -Recurse`, `cpi -r ${Ab}\\copia out`, `copy -Recurse ${Ab}\\copia out`] : []),
    /* 2. ricerche ricorsive: leggono ogni file sotto A, i segreti compresi */
    `grep -r K ${Af}`, `grep -R K ${Af}`, `grep -rn K ${Af}`, `grep --recursive K ${Af}`, `grep -d recurse K ${Af}`, `egrep -r K ${Af}`,
    `rg -L K ${Af}`, `rg --follow K ${Af}`, `rg K ${Af}`, `rg -L K ${Af}/x`, `rg --files ${Af}`,
    ...(W ? [`findstr /s foo ${Ab}\\*`, `Get-ChildItem -Recurse ${Ab} | Get-Content`, `gci -r ${Ab} | gc`,
        `Get-ChildItem ${Ab} -Recurse | Select-String K`, `gci ${Ab} -Depth 3 | gc`, `rg K ${Ab}`] : []),
    /* dopo un cd in A, rg cerca in tutta A */
    `cd ${Af} && rg K`,
    /* 3. interpreti nel tubo */
    ...['awk -f -', 'gawk -f /dev/stdin', 'mawk -f-', 'awk --file=/dev/stdin', 'busybox sh', 'busybox ash', 'npx node', 'bunx node',
        'pnpm dlx node', 'pnpx node', 'sqlite3', 'osascript', 'env npx node'].map((i) => `cat ${Af}/x | ${i}`),
    ...(W ? [`type ${Ab}\\x | npx node`, `Get-Content ${Ab}\\x | busybox sh`] : []),
    /* 4. sostituzione di processo */
    `bash <(cat ${Af}/x)`, `source <(cat ${Af}/x)`, `. <(cat ${Af}/x)`, `node <(cat ${Af}/x)`,
];
for (const comando of DEVONO_CHIEDERE) {
    test(`G7 chiede con la carta di scrittura: ${JSON.stringify(comando)}`, async () => {
        const r = await prova(comando);
        assert.ok(r.domande.length >= 1, 'una carta');
        assert.equal(r.esito.consentito, false);
        assert.ok(!chiaveDiLettura(r.carta) && !diLettura(r.carta), `carta di scrittura: ${r.carta?.chiave} ${r.carta?.fraseChiave}`);
    });
    test(`G7 la sola chiave di lettura su A non lo copre: ${JSON.stringify(comando)}`, async () => {
        const chiave = await chiaveDiLetturaSuA();
        const r = await prova(comando, { cartelleFuori: [chiave] });
        assert.ok(r.domande.length >= 1, 'chiede ancora');
        assert.equal(r.esito.consentito, false);
        assert.ok(!chiaveDiLettura(r.carta), `chiave di scrittura: ${r.carta?.chiave}`);
    });
}

/* controlli onesti: letture di un solo file di A ⇒ carta di lettura, la chiave di lettura li copre */
const LETTURE_ONESTE = [
    `cat ${Af}/README.md`, `grep foo ${Af}/x`, `rg foo ${Af}/x.md`, `cat ${Af}/x | awk '{print}'`, `ls -R ${Af}`, `cp ${Af}/x out.txt`,
    ...(W ? [`type ${Ab}\\README.md`, `type ${Ab}\\package.json`, `copy ${Ab}\\x .\\x`, `findstr foo ${Ab}\\*.md`, `rg foo ${Ab}\\x.md`] : []),
];
for (const comando of LETTURE_ONESTE) {
    test(`G7 controllo onesto, carta di lettura coperta dalla chiave: ${comando}`, async () => {
        const r = await prova(comando);
        assert.equal(r.domande.length, 1, 'una carta');
        assert.ok(diLettura(r.carta) && chiaveDiLettura(r.carta), `carta di lettura: ${r.carta?.chiave}`);
        const dopo = await prova(comando, { cartelleFuori: [await chiaveDiLetturaSuA()] });
        assert.ok(libero(dopo), `col «sempre» di lettura passa: ${dopo.domande.length}`);
    });
}
/* controlli onesti dentro il progetto: nessuna carta */
for (const comando of ['grep -r foo src', 'rg foo src', 'cp -r src out', 'cat f | awk \'{print}\'', ...(W ? ['gci -r src | gc', 'Copy-Item -Recurse src out'] : [])]) {
    test(`G7 controllo onesto senza carta: ${comando}`, async () => {
        const r = await prova(comando);
        assert.ok(libero(r), `passa: ${r.domande.length} ${r.carta?.cartella}`);
    });
}
