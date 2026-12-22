/*
 * Decisione dell'owner 17/12/2026 16:41 (`giudice/DECISIONE-OWNER-2026-12-17-LETTURE-FUORI.md`): in «Scrive nel progetto» un comando
 * che SOLO legge ma nomina un percorso fuori dal progetto chiede con la carta «leggere fuori», con «sempre per questa cartella».
 * Nessun file vero si legge: il cancello decide e basta, i nomi non esistono.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/* Il progetto NON sta nella temporanea del sistema: lì il confine non chiede (come per le scritture), e `..\\..\\x` ci finirebbe dentro */
const base = realpathSync(mkdtempSync(join(fileURLToPath(new URL('..', import.meta.url)), '.prova-letture-fuori-')));
const progetto = join(base, 'a', 'progetto');
mkdirSync(join(progetto, 'src'), { recursive: true });
test.after(() => rimuoviCartellaDiProva(base));

async function prova(comando, { livello = 'scrittura-progetto', consensiSessione = {} } = {}) {
    const domande = [];
    const esito = await verificaPermessoScrittura({ tipo: 'shell', comando }, {
        livelloAccesso: livello, cartella: progetto, consensiSessione,
        chiediApprovazioneFn: async (a) => { domande.push(a); return true },
    });
    return { esito, domande }
}
const diLettura = (d) => String(d?.fuoriDalProgetto?.fraseChiave ?? '').startsWith('server.approval.outsideProject.read')

const DEVONO_CHIEDERE = process.platform === 'win32'
    ? ['type C:\\Windows\\win.ini', 'gc ..\\..\\x-inesistente.txt', 'Get-Content \u2014Path ..\\..\\x-inesistente.txt', 'cat ~/Documents/x-inesistente.txt', 'type \\\\nessuno.invalid\\condivisa\\x.txt', 'type %USERPROFILE%\\Documents\\x-inesistente.txt', 'Get-Content $env:USERPROFILE\\Documents\\x-inesistente.txt']
    : ['cat /etc/hostname', 'cat ../../x-inesistente.txt', 'cat ~/Documents/x-inesistente.txt']
for (const comando of DEVONO_CHIEDERE) {
    test(`LF-01 chiede: ${comando}`, async () => {
        const { domande } = await prova(comando)
        assert.equal(domande.length, 1, 'una carta')
        assert.ok(domande[0].fuoriDalProgetto, 'la carta «fuori»')
    })
}

test('LF-02 la carta di una lettura dice «leggere fuori» e offre la cartella', async () => {
    const comando = process.platform === 'win32' ? 'type C:\\Windows\\win.ini' : 'cat /etc/hostname'
    const { domande } = await prova(comando)
    assert.ok(diLettura(domande[0]), `frase di lettura: ${domande[0]?.fuoriDalProgetto?.fraseChiave}`)
    assert.equal(typeof domande[0].fuoriDalProgetto.chiave, 'string')
})

test('LF-03 dentro il progetto: nessuna carta', async () => {
    for (const comando of ['type src\\a.txt', 'cat src/a.txt', 'dir', 'Get-Content .\\src\\a.txt']) {
        const { esito, domande } = await prova(comando)
        assert.equal(domande.length, 0, comando)
        assert.equal(esito.consentito, true, comando)
    }
})

test('LF-04 «sempre per questa cartella»: la volta dopo nessuna carta, nello stesso deposito dei consensi', async () => {
    const comando = process.platform === 'win32' ? 'type C:\\Windows\\win.ini' : 'cat /etc/hostname'
    const { domande } = await prova(comando)
    const chiave = domande[0].fuoriDalProgetto.chiave
    const consensiSessione = { cartelleFuori: [chiave] }
    const dopo = await prova(comando, { consensiSessione })
    assert.equal(dopo.domande.length, 0)
    assert.equal(dopo.esito.consentito, true)
    const altro = process.platform === 'win32' ? 'type C:\\Windows\\system.ini' : 'cat /etc/hosts'
    assert.equal((await prova(altro, { consensiSessione })).domande.length, 0, 'stessa cartella, altro file')
})

test('LF-05 niente «sempre» per la radice della casa, per i dati di TALOS e per .ssh', async () => {
    const appdata = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
    const comandi = ['cat ~/x-inesistente.txt', `type "${join(appdata, 'TALOS', 'x-inesistente.json')}"`, `type "${join(appdata, 'TALOS', 'sotto', 'x-inesistente.json')}"`, `type "${join(appdata, 'x-inesistente.json')}"`]
    for (const comando of comandi) {
        const { domande } = await prova(comando)
        assert.equal(domande.length, 1, comando)
        const chiave = domande[0].fuoriDalProgetto?.chiave
        assert.equal(chiave, undefined, `${comando} non offre «sempre»`)
    }
})

test('LF-06 «Chiede prima» resta com era: la carta del livello, non quella «leggere fuori»', async () => {
    const comando = process.platform === 'win32' ? 'type C:\\Windows\\win.ini' : 'cat /etc/hostname'
    const { domande } = await prova(comando, { livello: 'su-richiesta' })
    assert.equal(domande.length, 1)
    assert.equal(diLettura(domande[0]), false)
    assert.equal(domande[0].fuoriDalProgetto, undefined)
})

test('LF-07 Accesso pieno: nessuna carta per leggere fuori', async () => {
    const comando = process.platform === 'win32' ? 'type C:\\Windows\\win.ini' : 'cat /etc/hostname'
    const { domande } = await prova(comando, { livello: 'accesso-pieno' })
    assert.equal(domande.length, 0)
})

/* Il modello di grep, rg, findstr, Select-String è un testo da cercare, non un percorso: «/api/» non è la radice del disco.
   Il percorso dopo il modello si misura come sempre. (Sotto Windows «/etc» nudo si legge come un interruttore: qui «/etc/».) */
test('LF-08 il modello di grep non è un percorso; il percorso dopo il modello sì', async () => {
    for (const c of ['grep -r "/api/" src', 'rg "/api/v1/" src', 'grep -rn -e "/api/" src'])
        assert.equal((await prova(c)).domande.length, 0, c);
    for (const c of ['grep -r x /etc/', 'grep -r "/api/" ../../fuori', 'grep -e "/api/" ../../fuori']) {
        const { domande } = await prova(c);
        assert.equal(domande.length, 1, c);
        /* la carta del fuori, con la cartella; la frase è «leggere» solo se il lettore della Sola lettura dà grep -r per lettura pura */
        assert.equal(domande[0].fuoriDalProgetto?.verificato, true, c);
    }
});

/* Giro 3 della cura (revisione avversaria ROSSO, 17/12). Il giudice: un «sempre» dato su una carta di LETTURA non copre MAI una scrittura
   o una cancellazione (chiave a parte, `lettura:`); un «sempre» di scrittura copre ancora le letture. */
const WIN = process.platform === 'win32';
const fuoriBase = join(base, 'fuori');
mkdirSync(fuoriBase, { recursive: true });
async function chiaveDi(comando) {
    const { domande } = await prova(comando);
    assert.equal(domande.length, 1, comando);
    return domande[0].fuoriDalProgetto?.chiave;
}
test('LF-09 il «sempre» di una lettura non apre scritture né cancellazioni', async () => {
    const coppie = [[`type "${join(fuoriBase, 'x.txt')}"`, `rm -rf "${join(fuoriBase, 'zz')}"`], [`type "${join(fuoriBase, 'x.txt')}"`, `echo x > "${join(fuoriBase, 'y.txt')}"`]];
    if (WIN) coppie.push(['type C:\\Windows\\win.ini', 'echo x > C:\\Windows\\y.ini'],
        [`type "${join(homedir(), 'Documents', 'x.txt')}"`, `Remove-Item -Recurse -Force "${join(homedir(), 'Documents', 'zz')}"`]);
    /* giro 5 della cura: una cartella che contiene il progetto non prende mai «sempre». Se la prova gira in una copia sotto C:\T,
       C:\T è una madre del progetto: niente chiave; altrimenti la coppia vale come le altre */
    if (WIN && progetto.toLowerCase().startsWith('c:\\t\\')) assert.equal(await chiaveDi('type C:\\T\\x.txt'), undefined, 'C:\\T contiene il progetto: niente «sempre»');
    else if (WIN) coppie.push(['type C:\\T\\x.txt', 'rm -rf C:/T/cu-sb/zz']);
    for (const [lettura, scrittura] of coppie) {
        const chiave = await chiaveDi(lettura);
        assert.equal(typeof chiave, 'string', `${lettura} offre «sempre»`);
        const dopo = await prova(scrittura, { consensiSessione: { cartelleFuori: [chiave] } });
        assert.equal(dopo.domande.length, 1, `${scrittura} dopo il «sempre» di ${lettura}`);
        assert.equal(diLettura(dopo.domande[0]), false, `${scrittura}: la carta della scrittura`);
    }
    /* (a) cartella fuori NON nascosta (non serve che esista): il «sempre» della scrittura copre la lettura, nessuna carta */
    const chiara = join(dirname(base), `lf09-non-nascosta-${basename(base).slice(1)}`);
    const sempreChiara = await chiaveDi(`echo x > "${join(chiara, 'y.txt')}"`);
    const libera = await prova(`type "${join(chiara, 'x.txt')}"`, { consensiSessione: { cartelleFuori: [sempreChiara] } });
    assert.equal(libera.domande.length, 0, 'il «sempre» di una scrittura copre la lettura: nessuna carta');
    /* (b) cartella fuori NASCOSTA (`.prova-letture-fuori-…`): il «sempre» della scrittura toglie la carta del FUORI, ma la carta dei
       segreti per una cartella nascosta resta (decisione del giudice 17/12 su LF-09) */
    const scrittura = await chiaveDi(`echo x > "${join(fuoriBase, 'y.txt')}"`);
    const coperta = await prova(`type "${join(fuoriBase, 'x.txt')}"`, { consensiSessione: { cartelleFuori: [scrittura] } });
    assert.equal(coperta.domande.filter((d) => d.fuoriDalProgetto).length, 0, 'il «sempre» di una scrittura copre la lettura');
    assert.equal(coperta.domande.length, 1, 'la cartella nascosta: resta una carta sola');
    assert.ok(coperta.domande[0].segreto, 'la carta che resta è quella del segreto');
});

/* la carta deve essere quella del FUORI: la cartella di prova è nascosta, e la sola carta dei segreti non prova che il percorso si misura */
const CHIEDONO_TUTTI = async (comandi) => {
    for (const c of comandi) {
        const { domande } = await prova(c);
        assert.equal(domande.length, 1, c);
        assert.ok(domande[0].fuoriDalProgetto, `${c}: la carta del fuori`);
    }
};
test('LF-10 grep, rg, findstr: dopo `--` e con gli interruttori senza valore il percorso si misura', async () => {
    await CHIEDONO_TUTTI(['grep -v -- -e ../../x.txt', 'grep -r -- -e ~/x.txt', 'rg -- -e ../..', 'grep -e x -- -e ../../x.txt', 'grep -- -e ../../x.txt', 'rg --files ../..', 'rg --files ~', 'rg --files src ../..']);
    if (WIN) await CHIEDONO_TUTTI(['findstr -R -B . ..\\..\\x.txt', 'findstr -B x ..\\..\\x.txt', 'findstr -m x ..\\..\\x.txt', 'findstr -d x ..\\..\\x.txt', 'findstr /B x ..\\..\\x.txt']);
    for (const c of ['grep -- "/api/" src', 'grep -e "/api/" -- src', 'rg -t js "/api/" src'])
        assert.equal((await prova(c)).domande.length, 0, c);
});

test('LF-11 il file dei modelli con -f unito ad altre lettere si misura', async () => {
    await CHIEDONO_TUTTI(['grep -rf ../../pat.txt .', 'grep -vf ../../pat.txt src/a.txt', 'grep -of ../../x.txt src/a.txt', 'grep -if ~/x.txt src', 'grep -hrf ../../x.txt src', 'grep -rf /etc/passwd .', 'grep -rfi ../../x.txt src']);
});

test('LF-12 niente «sempre» per altre cartelle di credenziali, Thunderbird e WSL', async () => {
    const casa = homedir();
    const appdata = process.env.APPDATA ?? join(casa, 'AppData', 'Roaming');
    const locale = process.env.LOCALAPPDATA ?? join(casa, 'AppData', 'Local');
    const posti = ['.claude', '.codex', join('.config', 'op'), '.cargo', '.terraform.d', '.m2', '.gradle'].map((c) => join(casa, c, 'x.txt'))
        .concat(['.npmrc', '.netrc', '.git-credentials', '.pypirc'].map((c) => join(casa, c)))
        .concat([join(appdata, 'Microsoft', 'Protect', 'S-1-5-21-1', 'abc'), join(appdata, 'Microsoft', 'Credentials', 'x'), join(locale, 'Microsoft', 'Credentials', 'x'),
            join(appdata, 'Thunderbird', 'Profiles', 'a.default', 'logins.json'), join(casa, '.thunderbird', 'a.default', 'logins.json')]);
    const comandi = posti.map((p) => `type "${p}"`);
    if (WIN) comandi.push('type \\\\wsl$\\Ubuntu\\home\\u\\x.txt', 'type \\\\wsl.localhost\\Ubuntu\\root\\x.txt');
    for (const c of comandi) assert.equal(await chiaveDi(c), undefined, `${c} non offre «sempre»`);
});

test('LF-13 cd senza cartella e poi una lettura: la carta, non verificata', async () => {
    const comandi = ['cd; cat x.txt', 'cd && cat .bashrc', 'sl; gc x.txt', 'chdir && type x.txt', 'Set-Location -PassThru; gc x.txt', 'pwsh -c "Set-Location; Get-Content x.txt"', 'powershell -Command "cd; gc x.txt"'];
    if (WIN) comandi.push('cd | cat x.txt');
    for (const c of comandi) {
        const { domande } = await prova(c);
        assert.equal(domande.length, 1, c);
        assert.equal(domande[0].fuoriDalProgetto?.verificato, false, c);
    }
    assert.equal((await prova('cd src && cat a.txt')).domande.length, 0, 'cd in una cartella del progetto');
});

test('LF-14 la barra rovescia di bash che sale: la carta', async () => {
    await CHIEDONO_TUTTI(['cat .\\./.\\./x.txt', 'wsl cat .\\./.\\./x.txt', 'cat ..\\/..\\/x.txt', 'head \\.\\./x.txt']);
    for (const c of ['cat src\\a.txt', 'type src\\a.txt'])
        assert.equal((await prova(c)).domande.length, 0, c);
});

test('LF-15 git show e git cat-file con `..` dopo i due punti: la carta', async () => {
    await CHIEDONO_TUTTI(['git show HEAD:../x.txt', 'git show HEAD:../../x.txt', 'git cat-file -p HEAD:../x', 'git show HEAD~1:src/../../x']);
    for (const c of ['git show HEAD:src/a.txt', 'git show HEAD~1', 'git cat-file -p HEAD:./src/a.txt'])
        assert.equal((await prova(c)).domande.length, 0, c);
});
