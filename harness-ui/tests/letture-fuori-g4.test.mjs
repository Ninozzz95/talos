/*
 * Letture fuori dal progetto, giro 4 della cura (rilettura avversaria del giro 3): buchi vecchi, presenti anche sul padre.
 * Regola dell owner: una lettura fuori chiede, con «sempre per questa cartella»; una chiave di lettura non apre mai una scrittura.
 * A è una cartella fuori dal progetto. Nessun comando gira: il cancello decide e basta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { soloLetture } from '../src/kernel/scritture-della-shell.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/* giro 5: il posto di prova NON comincia col punto. Una cartella nascosta fuori dal progetto (path-policy.mjs, `fuori-workspace-nascosto`)
   chiede da sola, anche dopo il «sempre» di lettura; e nemmeno nella cartella temporanea, che il cancello non misura. A non si chiama `A`:
   su Windows `A` e `a` sono la stessa cartella, la madre del progetto. */
const base = realpathSync(mkdtempSync(join(fileURLToPath(new URL('..', import.meta.url)), 'prova-letture-g4-')));
const progetto = join(base, 'a', 'progetto');
const A = join(base, 'fuori');
mkdirSync(join(progetto, 'src'), { recursive: true });
mkdirSync(join(A, 'copia'), { recursive: true });
writeFileSync(join(A, 'x'), 'x');
writeFileSync(join(progetto, 'package.json'), '{}');
test.after(() => rimuoviCartellaDiProva(base));

const W = process.platform === 'win32';
const Ab = A; // con le barre del sistema
const Af = A.replace(/\\/gu, '/'); // con le barre in avanti (bash le legge uguali)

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
async function chiaveDiLetturaSuA() {
    const r = await prova(`type ${Ab}\\x`);
    assert.ok(String(r.carta?.chiave ?? '').startsWith('lettura:'), `chiave di lettura: ${r.carta?.chiave}`);
    return r.carta.chiave;
}

/* 1. ALTO: ogni elemento di un elenco con le virgole di PowerShell è un percorso */
const VIRGOLE_SCRITTURE = [`Remove-Item -Recurse src,${Ab}\\copia`, `Set-Content out.txt,${Ab}\\y.txt x`, `Copy-Item package.json out.txt,${Ab}\\z`];
const VIRGOLE_LETTURE = [`Get-Content package.json,${Ab}\\x`, `type package.json,${Ab}\\x`, `Select-String x -Path package.json,${Ab}\\x`, `Get-ChildItem src,${Ab} -Recurse`];
/* 2. ALTO: i trattini lunghi di PowerShell (— – ― ‒) col valore dopo i due punti */
const TRATTINI_SCRITTURE = [`Remove-Item —LiteralPath:${Ab}\\copia -Recurse`, `Set-Content —Path:${Ab}\\y.txt x`, `Out-File –FilePath:${Ab}\\y.txt`, `Set-Content ―Path:${Ab}\\y.txt x`, `Remove-Item ‒Path:${Ab}\\x`];
const TRATTINI_LETTURE = [`Get-Content —Path:${Ab}\\x`, `Select-String x —LiteralPath:${Ab}\\x`, `Get-Content –LiteralPath:${Ab}\\x`];
if (W) {
    for (const comando of [...VIRGOLE_SCRITTURE, ...VIRGOLE_LETTURE, ...TRATTINI_SCRITTURE, ...TRATTINI_LETTURE]) {
        test(`G4-1/2 chiede: ${comando}`, async () => {
            const r = await prova(comando);
            assert.equal(r.domande.length, 1, 'una carta');
            assert.ok(r.carta, 'la carta «fuori»');
            assert.equal(r.esito.consentito, false);
        });
    }
    for (const comando of [...VIRGOLE_SCRITTURE, ...TRATTINI_SCRITTURE]) {
        test(`G4-1/2 una chiave di lettura su A non apre la scrittura: ${comando}`, async () => {
            const chiave = await chiaveDiLetturaSuA();
            const r = await prova(comando, { cartelleFuori: [chiave] });
            assert.equal(r.domande.length, 1, 'chiede ancora');
            assert.ok(!String(r.carta?.chiave ?? '').startsWith('lettura:'), `chiave di scrittura: ${r.carta?.chiave}`);
        });
    }
}

/* 3. MEDIO: legge fuori e scrive dentro ⇒ la carta di LETTURA, con la chiave `lettura:`; quella chiave non apre mai una scrittura */
const LEGGE_FUORI_SCRIVE_DENTRO = W
    ? [`type ${Ab}\\x > out.txt`, `copy ${Ab}\\x .`, `copy ${Ab}\\x copia.md`, `cat ${Af}/x | sort > out.txt`, `Get-Content ${Ab}\\x | Select-Object -First 3`, `pushd ${Ab} && dir`]
    : [`cat ${Af}/x > out.txt`, `cp ${Af}/x .`, `cat ${Af}/x | sort > out.txt`];
for (const comando of LEGGE_FUORI_SCRIVE_DENTRO) {
    test(`G4-3 carta di lettura e chiave «lettura:»: ${comando}`, async () => {
        const r = await prova(comando);
        assert.equal(r.domande.length, 1, 'una carta');
        assert.ok(diLettura(r.carta), `frase di lettura: ${r.carta?.fraseChiave}`);
        assert.ok(String(r.carta?.chiave ?? '').startsWith('lettura:'), `chiave di lettura: ${r.carta?.chiave}`);
        const dopo = await prova(comando, { cartelleFuori: [r.carta.chiave] });
        assert.ok(libero(dopo), `col «sempre» di lettura passa: ${dopo.domande.length}`);
    });
}
const SCRITTURE_SU_A = W ? [`echo x > ${Ab}\\y`, `rm -rf ${Af}/copia`, `del ${Ab}\\x`, `type ${Ab}\\x > ${Ab}\\y`, `copy ${Ab}\\x ${Ab}\\y`, `move ${Ab}\\x .`]
    : [`echo x > ${Af}/y`, `rm -rf ${Af}/copia`, `mv ${Af}/x .`];
for (const comando of SCRITTURE_SU_A) {
    test(`G4-3 dopo il «sempre» di lettura su A una scrittura su A chiede: ${comando}`, async () => {
        const r0 = await prova(W ? `type ${Ab}\\x > out.txt` : `cat ${Af}/x > out.txt`);
        const r = await prova(comando, { cartelleFuori: [r0.carta.chiave] });
        assert.equal(r.domande.length, 1, 'chiede');
        assert.ok(!String(r.carta?.chiave ?? '').startsWith('lettura:'), `chiave di scrittura: ${r.carta?.chiave}`);
    });
}
for (const comando of [`node ${Af}/x`, `cp -l ${Af}/x out.txt`, `cat ${Af}/x; node ${Af}/x`]) {
    test(`G4-3 un programma che gira o collega da A non prende la chiave di lettura: ${comando}`, async () => {
        const r = await prova(comando);
        assert.equal(r.domande.length, 1, 'chiede');
        assert.ok(!String(r.carta?.chiave ?? '').startsWith('lettura:'), `chiave di scrittura: ${r.carta?.chiave}`);
        const chiave = await (W ? chiaveDiLetturaSuA() : prova(`cat ${Af}/x`).then((x) => x.carta.chiave));
        const dopo = await prova(comando, { cartelleFuori: [chiave] });
        assert.equal(dopo.domande.length, 1, 'col «sempre» di lettura chiede ancora');
    });
}
test('G4-3 Select-Object, pushd e popd sono letture pure', () => {
    const p = W ? 'win32' : 'linux';
    assert.equal(soloLetture('Get-Content x.txt | Select-Object -First 3', { piattaforma: p }), true);
    assert.equal(soloLetture('pushd src && dir', { piattaforma: 'win32' }), true);
    assert.equal(soloLetture('Push-Location src; Get-ChildItem; Pop-Location', { piattaforma: 'win32' }), true);
});
test('G4-3 git dopo pushd non è una lettura del progetto', async () => {
    const r = await prova('pushd .. && git status');
    assert.ok(r.domande.length >= 1, 'chiede');
});

/* 4. MEDIO: le abbreviazioni delle opzioni lunghe di grep (prefisso univoco, come getopt) */
for (const comando of [`grep --fil ${Af}/pat src`, `grep --fi ${Af}/pat src`, `grep --rege=foo ${Af}/x`, `grep --regex=foo ${Af}/x`, `grep --exclude-f ${Af}/x foo src`, `grep --exclude-fr=${Af}/x foo src`, `grep --re foo ${Af}/x`]) {
    test(`G4-4 chiede: ${comando}`, async () => {
        const r = await prova(comando);
        assert.equal(r.domande.length, 1, 'una carta');
        assert.ok(r.carta, 'la carta «fuori»');
    });
}
for (const comando of ['grep -r "/api/" src', 'grep --colo=auto -n "/api/" src', 'grep --regexp=/api/ src', 'grep --rege /api/ src']) {
    test(`G4-4 il modello vero non chiede: ${comando}`, async () => {
        const r = await prova(comando);
        assert.ok(libero(r), `passa: ${r.carta?.cartella}`);
    });
}

/* 5. MEDIO: findstr /D: con un elenco diviso dai punti e virgola, ogni elemento è una cartella */
if (W) {
    /* `findstr /D:src;A x *.txt`: in PowerShell il `;` divide due comandi e il secondo lancia A. È la famiglia 8 (programmi lanciati
       da fuori), limite VECCHIO uguale sul padre, lasciato a dopo: qui resta segnato «da fare» */
    for (const [comando, todo] of [[`findstr /D:src;${Ab} x *.txt`, 'famiglia 8, limite vecchio: in PowerShell il ; lancia A'], [`findstr /s /D:${Ab};src x *.txt`, false]]) {
        test(`G4-5 chiede: ${comando}`, { todo }, async () => {
            const r = await prova(comando);
            assert.equal(r.domande.length, 1, 'una carta');
            assert.ok(r.carta, 'la carta «fuori»');
        });
    }
}

/* giro 5: la madre del progetto (anche scritta con un altra maiuscola su Windows) non prende mai una chiave, né di lettura né di scrittura */
{
    writeFileSync(join(base, 'a', 'y'), 'y');
    const madre = join(base, 'a');
    const forme = W ? [`type ${madre}\\y`, `type ${join(base, 'A')}\\y`, `type ${madre}\\y > out.txt`, `node ${madre.replace(/\\/gu, '/')}/y`]
        : [`cat ${madre}/y`, `cat ${madre}/y > out.txt`, `node ${madre}/y`];
    for (const comando of forme) {
        test(`G5 la madre del progetto: una carta senza chiave: ${comando}`, async () => {
            const r = await prova(comando);
            assert.equal(r.domande.length, 1, 'una carta');
            assert.equal(r.carta?.chiave, undefined, `nessuna chiave: ${r.carta?.chiave}`);
        });
    }
}
/* giro 5: `cat A/x; node A/x` dopo il «sempre» di lettura su A chiede ancora, e la carta non offre la lettura */
test('G5 leggere e poi lanciare lo stesso file di A: carta di scrittura', async () => {
    const comando = `cat ${Af}/x; node ${Af}/x`;
    const r = await prova(comando);
    assert.equal(r.domande.length, 1, 'una carta');
    assert.ok(!diLettura(r.carta), `frase: ${r.carta?.fraseChiave}`);
    assert.ok(!String(r.carta?.chiave ?? '').startsWith('lettura:'), `chiave: ${r.carta?.chiave}`);
    const dopo = await prova(comando, { cartelleFuori: [await (W ? chiaveDiLetturaSuA() : prova(`cat ${Af}/x`).then((x) => x.carta.chiave))] });
    assert.equal(dopo.domande.length, 1, 'chiede ancora');
});

/* 6. BASSO: una cartella `.claude` fuori dalla casa non prende «sempre» (anche con le barre di Windows) */
test('G4-6 .claude fuori dalla casa: niente «sempre»', async () => {
    const segreta = join(base, '.claude', 'dentro');
    mkdirSync(segreta, { recursive: true });
    writeFileSync(join(segreta, 'x.txt'), 'x');
    const r = await prova(W ? `type ${segreta}\\x.txt` : `cat ${segreta}/x.txt`);
    assert.equal(r.domande.length, 1, 'una carta');
    assert.equal(r.carta?.chiave, undefined, `nessuna chiave: ${r.carta?.chiave}`);
});
