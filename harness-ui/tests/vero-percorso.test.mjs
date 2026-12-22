/**
 * Cura 029 (16/12/2026): the 8.3 short names of Windows. `fs.realpathSync` (JavaScript) keeps `C:\PROGRA~1`, the native one gives
 * `C:\Program Files`: two spellings of one folder were two folders. These tests open the SAME folders by both names (the folders
 * that every Windows has: `C:\Program Files\Common Files` and `C:\Program Files (x86)\Common Files`) and only READ them.
 * Where the machine has no 8.3 names (or is not Windows) the tests that need them are counted as skipped, measured inside the test.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const MESSAGGIO_SKIP = '8.3 short names are off on this machine';
const src = (nome) => new URL(`../src/${nome}`, import.meta.url);

/** The measure: both short names exist and the native realpath expands them to two different long folders. */
export function misuraCorti() {
  if (process.platform !== 'win32') return null;
  try {
    const progettoCorto = 'C:\\PROGRA~1\\COMMON~1';
    const fuoriCorto = 'C:\\PROGRA~2\\COMMON~1';
    const progetto = realpathSync.native(progettoCorto);
    const fuori = realpathSync.native(fuoriCorto);
    if (/~\d/u.test(progetto) || /~\d/u.test(fuori) || progetto === fuori) return null;
    if (!statSync(progetto).isDirectory() || !statSync(fuori).isDirectory()) return null;
    return { progettoCorto, progetto, fuoriCorto, fuori };
  } catch {
    return null;
  }
}

/** Skips the test (counted as skipped) when the measure says no 8.3 names; never passes in silence. */
export function serveCorti(t, misura = misuraCorti) {
  const corti = misura();
  if (!corti) { t.skip(MESSAGGIO_SKIP); return null; }
  return corti;
}

test('skip guard: with no 8.3 names the test is skipped with its message, never passed in silence', () => {
  const chiamate = [];
  const finto = { skip: (m) => chiamate.push(m) };
  assert.equal(serveCorti(finto, () => null), null);
  assert.deepEqual(chiamate, [MESSAGGIO_SKIP]);
  const misurati = { progettoCorto: 'a', progetto: 'b', fuoriCorto: 'c', fuori: 'd' };
  assert.equal(serveCorti(finto, () => misurati), misurati);
  assert.equal(chiamate.length, 1);
});

test('percorsoVero: the short and the long spelling give the same true path', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { percorsoVero } = await import(src('vero-percorso.mjs'));
  assert.equal(percorsoVero(c.progettoCorto), c.progetto);
  assert.equal(percorsoVero(c.progetto), c.progetto);
  assert.equal(percorsoVero(c.fuoriCorto), c.fuori);
  assert.notEqual(percorsoVero(c.progettoCorto), percorsoVero(c.fuoriCorto));
});

test('config: a project folder given by its short name is kept by its long name, and the two names are one folder', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { loadConfig } = await import(src('config.mjs'));
  const config = loadConfig({ TALOS_HARNESS_UI_PROJECT_DIRS: c.progettoCorto }, import.meta.url);
  assert.equal(config.cartelleProgetto[0].percorso, c.progetto);
  assert.throws(() => loadConfig({ TALOS_HARNESS_UI_PROJECT_DIRS: `${c.progettoCorto};${c.progetto}` }, import.meta.url), /repeats the same folder/u);
});

test('launch store: "Open folder with TALOS" on a short name gives the long folder', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { createWorkspaceLaunchStore } = await import(src('workspace-launch-store.mjs'));
  const cartella = mkdtempSync(join(tmpdir(), 'corti-lancio-'));
  try {
    const credentialFile = join(cartella, 'credenziale-di-prova');
    const store = createWorkspaceLaunchStore({ credentialFile });
    const credential = readFileSync(credentialFile, 'utf8').trim();
    assert.equal(store.create({ percorso: c.progettoCorto, credential }).nome, 'Common Files');
  } finally { rimuoviCartellaDiProva(cartella); }
});

test('worktree of a child: a folder given by its short name is inside the repository given by its long name', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { cartellaNelRepo } = await import(src('worktree-figlia.mjs'));
  assert.equal(cartellaNelRepo('C:\\Program Files', c.progettoCorto), true);
  assert.equal(cartellaNelRepo('C:\\Program Files', c.fuoriCorto), false);
});

/* 20 typical commands of a project opened by its short name (the folder the config hands to the session). */
function venticomandi(c) {
  const lungo = (r) => `${c.progetto}\\${r}`;
  const corto = (r) => `${c.progettoCorto}\\${r}`;
  return [
    ...['note.txt', 'src\\app.js', 'README.md', 'docs\\guida.md', '.', 'src', 'tests\\a.test.js', 'package.json'].map((p, i) => ({ tipo: i % 4 === 0 ? 'elenca' : 'leggi', percorso: p })),
    ...['note.txt', 'src\\app.js', 'README.md', 'docs', 'src', 'tests\\b.test.js'].map((r) => ({ tipo: 'leggi', percorso: lungo(r) })),
    ...['note.txt', 'src\\app.js'].map((r) => ({ tipo: 'leggi', percorso: corto(r) })),
    ...['nuovo.txt', 'src\\nuovo.js'].map((r) => ({ tipo: 'scrivi', percorso: lungo(r) })),
    ...['out.txt', 'src\\out.js'].map((r) => ({ tipo: 'scrivi', percorso: corto(r) })),
  ];
}

test('cards on 20 typical commands: a project opened by its short name asks no card for its own files', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { loadConfig } = await import(src('config.mjs'));
  const { motivoDaChiedere } = await import(src('path-policy.mjs'));
  const { posizioneNelProgetto } = await import(src('kernel/talosHarness.mjs'));
  const comandi = venticomandi(c);
  assert.equal(comandi.length, 20);
  const conta = async (cartella) => {
    let carte = 0;
    for (const { tipo, percorso } of comandi) {
      if (tipo === 'scrivi') {
        const posto = await posizioneNelProgetto(cartella, percorso);
        if (!posto.dentro) carte += 1;
      } else if (motivoDaChiedere({ tipo, percorso, cartella })) carte += 1;
    }
    return carte;
  };
  /* before the cure: the config kept the spelling it was given (JavaScript realpath) */
  const prima = await conta(realpathSync(c.progettoCorto));
  const dopo = await conta(loadConfig({ TALOS_HARNESS_UI_PROJECT_DIRS: c.progettoCorto }, import.meta.url).cartelleProgetto[0].percorso);
  t.diagnostic(`cards on 20 commands: before ${prima}, after ${dopo}`);
  assert.ok(dopo <= prima, `cards went up: ${prima} -> ${dopo}`);
  assert.equal(dopo, 0);
  /* and a session saved with the short spelling (older config) asks none either */
  assert.equal(await conta(c.progettoCorto), 0);
});

test('security: a short name of a folder OUTSIDE the project stays outside and asks the card', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { motivoDaChiedere } = await import(src('path-policy.mjs'));
  const { posizioneNelProgetto } = await import(src('kernel/talosHarness.mjs'));
  for (const cartella of [c.progetto, c.progettoCorto]) {
    assert.ok(motivoDaChiedere({ tipo: 'leggi', percorso: `${c.fuoriCorto}\\x.txt`, cartella }), `no card from ${cartella}`);
    assert.ok(motivoDaChiedere({ tipo: 'leggi', percorso: 'C:\\PROGRA~2\\Common Files\\x.txt', cartella }));
    assert.ok(motivoDaChiedere({ tipo: 'elenca', percorso: c.fuoriCorto, cartella }));
    assert.equal((await posizioneNelProgetto(cartella, `${c.fuoriCorto}\\x.txt`)).dentro, false);
  }
});

test('security: a blocked folder named by its short name is blocked', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { bloccataDa, comandoNominaUnaBloccata } = await import(src('path-policy.mjs'));
  const cartella = mkdtempSync(join(tmpdir(), 'corti-blocco-'));
  try {
    assert.ok(bloccataDa(`${c.fuoriCorto}\\x.txt`, { cartella, bloccati: [c.fuori] }), 'short name of a blocked folder not blocked');
    assert.ok(bloccataDa(`${c.fuori}\\x.txt`, { cartella, bloccati: [c.fuori] }));
    assert.ok(comandoNominaUnaBloccata(`type ${c.fuoriCorto}\\x.txt`, { cartella, bloccati: [c.fuori] }));
  } finally { rimuoviCartellaDiProva(cartella); }
});

test('security: a blocked ROOT written by its short name blocks its long name and a junction to it; a root that cannot be proved blocks', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { bloccataDa, comandoNominaUnaBloccata } = await import(src('path-policy.mjs'));
  const { radiceBloccataVera } = await import(src('vero-percorso.mjs'));
  const cartella = realpathSync.native(mkdtempSync(join(tmpdir(), 'corti-radice-')));
  try {
    symlinkSync(c.fuori, join(cartella, 'ponte'), 'junction');
    const opzioni = { cartella, bloccati: [c.fuoriCorto] };
    assert.equal(radiceBloccataVera(c.fuoriCorto), c.fuori);
    assert.ok(bloccataDa(`${c.fuori}\\x.txt`, opzioni), 'long name of a blocked root');
    assert.ok(bloccataDa('ponte\\x.txt', opzioni), 'junction to a blocked root');
    assert.ok(comandoNominaUnaBloccata('type ponte\\x.txt', opzioni), 'a command through the junction');
    assert.equal(bloccataDa('mio.txt', opzioni), null, 'a file of the project is not blocked');
    /* the real path of the root cannot be read: refused, never opened; a long root is not touched */
    const negato = (p) => { if (p.includes('~')) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return p; };
    assert.equal(radiceBloccataVera(c.fuoriCorto, negato), null);
    assert.ok(bloccataDa('mio.txt', { ...opzioni, realpathFn: negato }));
    assert.equal(radiceBloccataVera(c.fuori, negato), c.fuori);
    assert.equal(radiceBloccataVera('\\\\server\\share\\SECRET~1', () => assert.fail('a network root was opened')), '\\\\server\\share\\SECRET~1');
  } finally {
    rmSync(join(cartella, 'ponte'), { force: true, recursive: false });
    rimuoviCartellaDiProva(cartella);
  }
});

test('attachment view: `>` into a project whose folder has a short name asks no card; any other `~` still asks', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const { esameDellaVista, laVistaChiedeLaDomanda } = await import(src('kernel/vista-allegati-shell.mjs'));
  const { bloccoDelPavimento } = await import(src('kernel/pavimento-comandi.mjs'));
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'corti-vista-')));
  try {
    const vista = join(base, 'vista');
    mkdirSync(vista);
    writeFileSync(join(vista, 'a.txt'), 'ciao\n');
    /* the commands are only examined, nothing runs */
    const chiede = (destinazione) => {
      const comando = `type "%TALOS_ALLEGATI%\\a.txt" > "${destinazione}"`;
      const esame = esameDellaVista(comando, { cartella: vista, radiciProtette: [vista] }, { cartella: c.progettoCorto, ambiente: { ...process.env, TALOS_ALLEGATI: vista } });
      assert.equal(esame.rifiuto, undefined);
      return laVistaChiedeLaDomanda(bloccoDelPavimento(comando, { cartella: c.progettoCorto }), esame, vista, c.progettoCorto);
    };
    assert.equal(chiede(`${c.progettoCorto}\\uscita.txt`), false);
    assert.equal(chiede(`${c.progettoCorto}\\uscit~1.txt`), true, 'a short name after the project folder');
    assert.equal(chiede(`${c.fuoriCorto}\\uscita.txt`), true, 'another folder by its short name');
    assert.equal(chiede('~\\uscita.txt'), true, 'the home');
  } finally { rimuoviCartellaDiProva(base); }
});

test('security: a junction inside the project that leads outside (written by its short name) stays outside', async (t) => {
  const c = serveCorti(t); if (!c) return;
  const cartella = mkdtempSync(join(tmpdir(), 'corti-giunzione-'));
  try {
    writeFileSync(join(cartella, 'dentro.txt'), 'ok');
    symlinkSync(c.fuoriCorto, join(cartella, 'ponte'), 'junction');
    const { cartellaNelRepo } = await import(src('worktree-figlia.mjs'));
    const { leggiContenutoFile } = await import(src('workspace-files.mjs'));
    const { leggiAlberoWorkspace } = await import(src('workspace-tree.mjs'));
    const { posizioneNelProgetto } = await import(src('kernel/talosHarness.mjs'));
    const { motivoDaChiedere } = await import(src('path-policy.mjs'));
    assert.equal(cartellaNelRepo(cartella, join(cartella, 'ponte')), false);
    assert.equal(cartellaNelRepo(cartella, join(cartella, 'dentro.txt')), true);
    await assert.rejects(leggiContenutoFile({ cartella, percorso: 'ponte' }), (e) => /outside/u.test(`${e.code} ${e.message}`));
    await assert.rejects(leggiAlberoWorkspace({ cartella, percorso: 'ponte' }), (e) => /outside/u.test(`${e.code} ${e.message}`));
    assert.equal((await posizioneNelProgetto(cartella, 'ponte\\x.txt')).dentro, false);
    assert.equal((await posizioneNelProgetto(cartella, 'dentro.txt')).dentro, true);
    assert.equal(motivoDaChiedere({ tipo: 'leggi', percorso: `${c.fuoriCorto}\\x.txt`, cartella }) !== null, true);
  } finally {
    rmSync(join(cartella, 'ponte'), { force: true, recursive: false });
    rimuoviCartellaDiProva(cartella);
  }
});

/* (c) a fake disk: the native refused, the fallback refused too */
const rifiuto = (code) => () => { throw Object.assign(new Error(code), { code }); };

test('native refused and fallback refused: the path stays as it was, the card is asked, never granted', async () => {
  const { percorsoVero } = await import(src('vero-percorso.mjs'));
  const disco = { realpathNativo: rifiuto('EPERM'), realpathJs: rifiuto('EACCES'), elenca: rifiuto('EPERM'), identita: rifiuto('EPERM') };
  assert.equal(percorsoVero('C:\\NONCI~9\\progetto', { disco, piattaforma: 'win32' }), 'C:\\NONCI~9\\progetto');
  assert.throws(() => percorsoVero('C:\\NONCI~9\\progetto', { disco, piattaforma: 'win32', seNonSiProva: 'errore' }), { code: 'EPERM' });
  const { motivoDaChiedere, bloccataDa } = await import(src('path-policy.mjs'));
  const cartella = percorsoVero('C:\\NONCI~9\\progetto', { disco, piattaforma: 'win32' });
  assert.ok(motivoDaChiedere({ tipo: 'leggi', percorso: 'C:\\Nonci Sono\\progetto\\f.txt', cartella }), 'an unproved short name granted a read');
  const realpathFn = (p) => percorsoVero(p, { disco, piattaforma: 'win32', seNonSiProva: 'errore' });
  const bloccata = bloccataDa('C:\\Windows\\x.txt', { cartella: 'C:\\Windows', bloccati: ['C:\\Program Files'], realpathFn });
  assert.ok(bloccata && bloccata.irrisolvibile, 'an unknown true path must be refused');
});

test('native refused, JavaScript allowed: the short segments are rebuilt by identity, exactly one match', async () => {
  const { percorsoVero } = await import(src('vero-percorso.mjs'));
  const id = (ino) => ({ ino, dev: 7n });
  const voci = { 'C:\\': ['Program Files', 'Altro'] };
  const identita = { 'C:\\PROGRA~1': id(11n), 'C:\\Program Files': id(11n), 'C:\\Altro': id(12n) };
  const chiamate = [];
  const disco = {
    realpathNativo: (p) => { chiamate.push('nativo'); return rifiuto('EPERM')(p); },
    realpathJs: (p) => { chiamate.push('js'); return p; },
    elenca: (d) => voci[d] ?? [],
    identita: (p) => { if (!identita[p]) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return identita[p]; },
  };
  assert.equal(percorsoVero('C:\\PROGRA~1', { disco, piattaforma: 'win32' }), 'C:\\Program Files');
  assert.deepEqual(chiamate, ['nativo', 'js']);
  /* two entries with the same identity prove nothing: the form stays as the walk gave it */
  identita['C:\\Altro'] = id(11n);
  assert.equal(percorsoVero('C:\\PROGRA~1', { disco, piattaforma: 'win32' }), 'C:\\PROGRA~1');
  /* no entry with that identity: nothing is invented */
  identita['C:\\Altro'] = id(12n); identita['C:\\Program Files'] = id(13n);
  assert.equal(percorsoVero('C:\\PROGRA~1', { disco, piattaforma: 'win32' }), 'C:\\PROGRA~1');
  /* ino 0 is not a proof */
  identita['C:\\PROGRA~1'] = id(0n); identita['C:\\Program Files'] = id(0n);
  assert.equal(percorsoVero('C:\\PROGRA~1', { disco, piattaforma: 'win32' }), 'C:\\PROGRA~1');
});

test('the native answer comes first, and a missing path is still an error', async () => {
  const { percorsoVero } = await import(src('vero-percorso.mjs'));
  const muto = rifiuto('EPERM');
  const disco = { realpathNativo: () => 'C:\\Lungo\\a', realpathJs: () => 'C:\\CORTO~1\\a', elenca: muto, identita: muto };
  assert.equal(percorsoVero('C:\\CORTO~1\\a', { disco, piattaforma: 'win32' }), 'C:\\Lungo\\a');
  const assente = { ...disco, realpathNativo: rifiuto('ENOENT') };
  assert.throws(() => percorsoVero('C:\\manca', { disco: assente, piattaforma: 'win32' }), { code: 'ENOENT' });
  const assenteJs = { ...disco, realpathNativo: rifiuto('EPERM'), realpathJs: rifiuto('ENOENT') };
  assert.throws(() => percorsoVero('C:\\manca', { disco: assenteJs, piattaforma: 'win32' }), { code: 'ENOENT' });
});

test('outside Windows the usual realpath holds, and `~1` is an ordinary name', async () => {
  const { percorsoVero } = await import(src('vero-percorso.mjs'));
  const disco = { realpathNativo: rifiuto('EPERM'), realpathJs: (p) => `${p}/vero`, elenca: rifiuto('EPERM'), identita: rifiuto('EPERM') };
  assert.equal(percorsoVero('/home/me/note~1', { disco, piattaforma: 'linux' }), '/home/me/note~1/vero');
});

test('phone: the module and the kernel files that import it reach the phone copy byte for byte', async (t) => {
  const radice = new URL('../../', import.meta.url);
  const { PERCORSI_R4, copiaR4 } = await import(new URL('mobile/scripts/kernel-r4/copia-r4.mjs', radice));
  const file = ['harness-ui/src/vero-percorso.mjs', 'harness-ui/src/kernel/talosHarness.mjs', 'harness-ui/src/kernel/talosHarness.desktop-hotfix.mjs', 'harness-ui/src/path-policy.mjs', 'harness-ui/src/workspace-watcher.mjs'];
  for (const f of file) assert.ok(PERCORSI_R4.some((p) => f === p || f.startsWith(`${p}/`)), `${f} is not in the phone copy`);
  const radiceDisco = realpathSync(radice);
  let nelCommit = false;
  try {
    execFileSync('git', ['-C', radiceDisco, 'cat-file', '-e', 'HEAD:harness-ui/src/vero-percorso.mjs'], { stdio: 'ignore' });
    execFileSync('git', ['-C', radiceDisco, 'diff', '--quiet', 'HEAD', '--', ...file], { stdio: 'ignore' });
    nelCommit = true;
  } catch { /* not a repository, or the files are not committed as they are */ }
  if (!nelCommit) { t.skip('the cure is not committed in this folder: the phone copy is measured from the commit'); return; }
  const destinazione = mkdtempSync(join(tmpdir(), 'corti-telefono-'));
  try {
    const manifesto = copiaR4({ radiceR4: radiceDisco, commit: 'HEAD', destinazione, percorsi: file });
    assert.equal(manifesto.conteggio, file.length);
    for (const voce of manifesto.file) {
      const locale = createHash('sha256').update(readFileSync(join(radiceDisco, voce.percorso))).digest('hex');
      assert.equal(voce.sha256, locale, `${voce.percorso} differs in the phone copy`);
      assert.ok(existsSync(join(destinazione, voce.percorso)));
    }
  } finally { rimuoviCartellaDiProva(destinazione); }
});

test('reads: a short-looking name that cannot be proved stays outside, never "inside" by dropping its ~N', async (t) => {
  if (process.platform !== 'win32') { t.skip('8.3 short names exist only on Windows'); return; }
  const { letturaFuoriDalWorkspace } = await import(src('path-policy.mjs'));
  const base = mkdtempSync(join(tmpdir(), 'corti-m9-'));
  try {
    const progetto = join(base, 'proj');
    mkdirSync(progetto);
    // `proj~1` does not exist: its expansion fails, so it must NOT be read as `proj`
    const esito = letturaFuoriDalWorkspace(join(base, 'proj~1', 'secret.txt'), { cartella: progetto });
    assert.equal(esito?.classe, 'fuori-workspace');
  } finally { rimuoviCartellaDiProva(base); }
});

/* Giro 2 of the review (16/12/2026): the five mutants that lived (X3 X4 X5 X6 X8). The real `node:fs` is swapped for the time of one
   call (`syncBuiltinESMExports` reaches the named imports of the modules), and put back in `finally`. */
async function conFsCambiato(sostituti, fn) {
  const originali = {};
  for (const [nome, fai] of Object.entries(sostituti)) { originali[nome] = fs[nome]; fs[nome] = fai(originali[nome]); }
  syncBuiltinESMExports();
  try { return await fn(); } finally { Object.assign(fs, originali); syncBuiltinESMExports(); }
}

test('X3: a short name ending in ~2 (or ~9) is a short name too, not only ~1', async (t) => {
  const { percorsoVero, haUnSegmentoCorto } = await import(src('vero-percorso.mjs'));
  for (const corto of ['PROGRA~2', 'NOTE~9', 'AB12~3']) assert.equal(haUnSegmentoCorto(`C:\\${corto}\\x`), true, corto);
  const id = (ino) => ({ ino, dev: 7n });
  const identita = { 'C:\\PROGRA~2': id(21n), 'C:\\Program Files (x86)': id(21n), 'C:\\Program Files': id(11n) };
  const disco = {
    realpathNativo: rifiuto('EPERM'), realpathJs: (p) => p,
    elenca: () => ['Program Files', 'Program Files (x86)'],
    identita: (p) => { if (!identita[p]) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return identita[p]; },
  };
  assert.equal(percorsoVero('C:\\PROGRA~2', { disco, piattaforma: 'win32' }), 'C:\\Program Files (x86)');
  /* on the real disk: a project opened as C:\PROGRA~2\COMMON~1 reads its own files by the long name without a card */
  const c = serveCorti(t); if (!c) return;
  const { letturaFuoriDalWorkspace } = await import(src('path-policy.mjs'));
  assert.equal(letturaFuoriDalWorkspace(`${c.fuori}\\x.txt`, { cartella: c.fuoriCorto }), null);
  assert.equal(letturaFuoriDalWorkspace(`${c.fuoriCorto}\\x.txt`, { cartella: c.fuori }), null);
  assert.equal(letturaFuoriDalWorkspace(`${c.progetto}\\x.txt`, { cartella: c.fuoriCorto })?.classe, 'fuori-workspace');
});

test('X4: reads, a short name on a network place is never expanded (no SMB contact before the yes)', async (t) => {
  if (process.platform !== 'win32') { t.skip('8.3 short names exist only on Windows'); return; }
  const { letturaFuoriDalWorkspace } = await import(src('path-policy.mjs'));
  const cartella = mkdtempSync(join(tmpdir(), 'corti-x4-'));
  const toccati = [];
  const spia = (originale) => (p, ...resto) => {
    if (/^[\\/]{2}/u.test(String(p))) { toccati.push(String(p)); throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); }
    return originale(p, ...resto);
  };
  try {
    const esito = await conFsCambiato({ readdirSync: spia, lstatSync: spia, statSync: spia },
      () => letturaFuoriDalWorkspace('\\\\nessuno.invalid\\cond\\CARTEL~1\\x.txt', { cartella }));
    assert.equal(esito?.classe, 'fuori-workspace');
    assert.deepEqual(toccati, [], 'a network place was listed to expand a short name');
  } finally { rimuoviCartellaDiProva(cartella); }
});

test('X5: one short segment that cannot be proved leaves the WHOLE path as it was, never half expanded', async () => {
  const { espandiNomiCorti, percorsoVero } = await import(src('vero-percorso.mjs'));
  const id = (ino) => ({ ino, dev: 7n });
  const voci = { 'C:\\': ['Nonci Sono'], 'C:\\NONCI~9': ['Sotto Lungo'] };
  const identita = { 'C:\\NONCI~9\\SOTTO~1': id(31n), 'C:\\NONCI~9\\Sotto Lungo': id(31n) };
  const disco = {
    realpathNativo: rifiuto('EPERM'), realpathJs: (p) => p,
    elenca: (d) => voci[d] ?? [],
    identita: (p) => { if (!identita[p]) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return identita[p]; },
  };
  assert.equal(espandiNomiCorti('C:\\NONCI~9\\SOTTO~1', disco), null);
  assert.equal(percorsoVero('C:\\NONCI~9\\SOTTO~1', { disco, piattaforma: 'win32' }), 'C:\\NONCI~9\\SOTTO~1');
});

test('X6: the identity is dev AND ino: the same ino on another volume proves nothing', async () => {
  const { percorsoVero } = await import(src('vero-percorso.mjs'));
  const identita = { 'C:\\PROGRA~1': { ino: 11n, dev: 7n }, 'C:\\Altro': { ino: 11n, dev: 8n } };
  const disco = {
    realpathNativo: rifiuto('EPERM'), realpathJs: (p) => p,
    elenca: () => Object.keys(identita).filter((p) => !p.includes('~')).map((p) => p.slice(3)),
    identita: (p) => { if (!identita[p]) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return identita[p]; },
  };
  /* only another volume has that ino: nothing is proved */
  assert.equal(percorsoVero('C:\\PROGRA~1', { disco, piattaforma: 'win32' }), 'C:\\PROGRA~1');
  /* the same volume and another volume: exactly one match, the one on the same volume */
  identita['C:\\Program Files'] = { ino: 11n, dev: 7n };
  assert.equal(percorsoVero('C:\\PROGRA~1', { disco, piattaforma: 'win32' }), 'C:\\Program Files');
});

test('X8: files panel, a junction whose true path is refused is NOT read as the path it was written', async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'corti-x8-'));
  const cartella = join(base, 'progetto');
  const fuori = join(base, 'fuori');
  const ponte = join(cartella, 'ponte');
  mkdirSync(cartella); mkdirSync(fuori);
  writeFileSync(join(fuori, 'segreto.txt'), 'SEGRETO');
  try {
    symlinkSync(fuori, ponte, 'junction');
  } catch (errore) { rimuoviCartellaDiProva(base); t.skip(`no junction here: ${errore.code}`); return; }
  /* the sandbox answer (EPERM, measured in mxc) on BOTH realpaths, only for what goes through the junction */
  const rifiutaPonte = (originale) => {
    const finto = (p, ...resto) => { if (/[\\/]ponte(?:[\\/]|$)/u.test(String(p))) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return originale(p, ...resto); };
    finto.native = (p, ...resto) => { if (/[\\/]ponte(?:[\\/]|$)/u.test(String(p))) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return originale.native(p, ...resto); };
    return finto;
  };
  try {
    const { leggiContenutoFile } = await import(src('workspace-files.mjs'));
    let letto = null;
    await conFsCambiato({ realpathSync: rifiutaPonte }, async () => {
      await assert.rejects(async () => { letto = await leggiContenutoFile({ cartella, percorso: 'ponte\\segreto.txt' }); }, { code: 'FILE_NOT_FOUND' });
    });
    assert.equal(letto, null, 'the file behind the junction was read');
  } finally {
    try { unlinkSync(ponte); } catch { /* already gone */ }
    rimuoviCartellaDiProva(base);
  }
});
