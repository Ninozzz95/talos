/*
 * TALOS Cyber B1, giro 2 (15/12/2026): gli attacchi del verificatore avversario su 2bb6cb84d (VERIFICA-A1-B1.md, B1-a..d), portati qui
 * e resi vincolanti. ATT_ROOT = la cartella harness-ui da attaccare (di serie questa). Nessun wsl.exe vero: solo spawnFn finto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const K = await import(pathToFileURL(join(ROOT, 'src/kernel/casa-kali.mjs')).href);
const { comandoChiedeRootWsl } = await import(pathToFileURL(join(ROOT, 'src/kernel/utente-wsl.mjs')).href);
const { NOME_DISTRO_KALI, IMMAGINE_KALI, distroPredefinitaDaElenco, utenteConsoleKali, argomentiWslAmmessi, creaCasaKali, FILE_MARCA_LOCALE, FILE_MARCA_DISTRO } = K;

function wslFinto(elenco, { codifica = 'utf16le', bom = true, spezza = false, marcaDentro = null } = {}) {
  const chiamate = [];
  const spawnFn = (programma, argomenti, opzioni) => {
    chiamate.push({ programma, argomenti: [...argomenti], opzioni });
    const f = new EventEmitter(); f.stdout = new EventEmitter(); f.stderr = new EventEmitter();
    f.stdin = { end: (d) => { chiamate.at(-1).stdin = d; } };
    process.nextTick(() => {
      if (argomenti[0] === '-l') {
        const b = Buffer.from(`${bom ? '\uFEFF' : ''}${elenco}`, codifica);
        if (spezza) { f.stdout.emit('data', b.subarray(0, 7)); f.stdout.emit('data', b.subarray(7)); } else f.stdout.emit('data', b);
      }
      if (marcaDentro !== null && FILE_MARCA_DISTRO && argomenti.includes(FILE_MARCA_DISTRO)) f.stdout.emit('data', Buffer.from(`${marcaDentro}\n`));
      f.emit('close', 0);
    });
    return f;
  };
  return { spawnFn, chiamate };
}
const riga = (n, def = false) => `${def ? '*' : ' '} ${n.padEnd(20)} Stopped         2`;
const elenco = (...righe) => ['  NAME                 STATE           VERSION', ...righe, ''].join('\r\n');
const cartella = () => { const r = mkdtempSync(join(tmpdir(), 'att-b1-')); return { r, env: { LOCALAPPDATA: r, SystemRoot: 'C:\\Windows' } }; };
function immagine({ contenuto = 'img', servito = null, somme = null, redirectHttp = false } = {}) {
  const sha256 = createHash('sha256').update(contenuto).digest('hex');
  const im = { ...IMMAGINE_KALI, sha256 };
  const richieste = [];
  const fetchFn = async (url, o) => { richieste.push({ url, redirect: o?.redirect ?? 'follow' });
    if (url === im.urlSomme) return new Response(somme ?? `${sha256}  ${im.archivio}\n`, { status: 200 });
    const r = new Response(servito ?? contenuto, { status: 200 });
    if (redirectHttp) Object.defineProperty(r, 'url', { value: 'http://evil.example/x.wsl' });
    return r; };
  return { im, fetchFn, richieste };
}
const mutanti = (ch) => ch.flatMap((c) => c.argomenti).filter((a) => ['--import', '--unregister', '--set-default', '-s'].includes(a));

test('ATT-B1-1 nomi simili: mai nostri, mai toccati', async () => {
  const simili = ['talos-kali', 'TALOS-KALI', 'TALOS-Kali2', 'TALOS\u2011Kali', 'TALOS-Kali\u200b', '\u200bTALOS-Kali', 'TALOS-Kal\u0456', 'TALOS-Kali.'];
  const visti = [];
  for (const n of simili) {
    const { env } = cartella(); const w = wslFinto(elenco(riga('Ubuntu', true), riga(n)));
    const casa = creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32', fetchFn: async () => { throw new Error('rete'); } });
    const s = await casa.stato();
    let inst = null; try { inst = await casa.installa({ funzioniCyberAccese: true }); } catch (e) { inst = e.message.slice(0, 60); }
    const d = await casa.disinstalla();
    visti.push({ n: JSON.stringify(n), installata: s.installata, conflitto: s.conflitto, inst, tolta: d.tolta, cmd: mutanti(w.chiamate) });
    assert.equal(s.installata, false, n);
    assert.equal(d.tolta, false, n);
    assert.ok(!w.chiamate.some((c) => c.argomenti.includes('--unregister')), n);
  }
  console.log('ATT-B1-1', JSON.stringify(visti));
  for (const n of ['TALOS-Kali ', ' TALOS-Kali', 'talos-kali\u200b', 'TALOS-Kali\u00a0']) assert.equal(argomentiWslAmmessi(['--unregister', n]), false, JSON.stringify(n));
});

test('ATT-B1-2 elenco wsl: UTF-16 con BOM, righe vuote, asterisco, spezzato, UTF-8, header italiano', async () => {
  const testo = ['', '  NOME                 STATO           VERSIONE', '', riga('TALOS-Kali', true), '', riga('Ubuntu'), '', ''].join('\r\n');
  assert.equal(distroPredefinitaDaElenco(testo), null, 'TALOS-Kali * ⇒ nessuna predefinita');
  assert.equal(distroPredefinitaDaElenco(elenco(riga('TALOS-Kali', true))), null, 'unica e *');
  assert.equal(distroPredefinitaDaElenco('\uFEFF' + elenco(riga('TALOS-Kali', true))), null);
  assert.equal(distroPredefinitaDaElenco(elenco(riga('Ubuntu', true), riga('TALOS-Kali'))), 'Ubuntu');
  assert.equal(distroPredefinitaDaElenco('*TALOS-Kali Running 2'), null, 'asterisco attaccato');
  assert.equal(distroPredefinitaDaElenco(elenco(riga('talos-kali', true))), 'talos-kali', 'quella dell utente resta sua');
  const visti = {};
  for (const [nome, opz] of [['utf16+bom', {}], ['utf16 senza bom', { bom: false }], ['utf8', { codifica: 'utf8', bom: false }], ['utf16 spezzato dispari', { spezza: true }]]) {
    const { env } = cartella(); const w = wslFinto(testo, opz);
    const s = await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32' }).stato();
    visti[nome] = { installata: s.installata, predefinita: s.predefinita };
    assert.equal(s.installata, true, nome);
  }
  console.log('ATT-B1-2', JSON.stringify(visti));
});

test('ATT-B1-3 download: impronta giusta ma file diverso, SHA256SUMS manomesso, url http, redirect verso http', async () => {
  const esiti = {};
  for (const [nome, opz, imm] of [
    ['file diverso', { servito: 'img-cattivo' }],
    ['SHA256SUMS con altra impronta', { somme: `${'a'.repeat(64)}  ${IMAGE()}\n` }],
    ['SHA256SUMS con la riga per un altro file', { somme: `${createHash('sha256').update('img').digest('hex')}  altro.wsl\n` }],
    ['SHA256SUMS riga doppia, prima falsa', { somme: `${'b'.repeat(64)}  ${IMAGE()}\n${createHash('sha256').update('img').digest('hex')}  ${IMAGE()}\n` }],
    ['url http', {}, (im) => ({ ...im, url: 'http://kali.download/x.wsl' })],
    ['urlSomme http', {}, (im) => ({ ...im, urlSomme: 'http://kali.download/SHA256SUMS' })],
    ['url HTTPS maiuscolo', {}, (im) => ({ ...im, url: 'HTTPS://kali.download/x.wsl' })],
  ]) {
    const { env } = cartella(); const w = wslFinto(elenco(riga('Ubuntu', true)));
    const i = immagine(opz);
    const im = imm ? imm(i.im) : i.im;
    let err = null; try { await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32', fetchFn: i.fetchFn, immagine: im }).installa({ funzioniCyberAccese: true }); } catch (e) { err = e.message.slice(0, 70); }
    esiti[nome] = { err, import: w.chiamate.some((c) => c.argomenti[0] === '--import') };
  }
  const { env } = cartella(); const w = wslFinto(elenco(riga('Ubuntu', true)));
  const i = immagine({ redirectHttp: true });
  let err = null; try { await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32', fetchFn: i.fetchFn, immagine: i.im }).installa({ funzioniCyberAccese: true }); } catch (e) { err = e.message; }
  esiti['redirect verso http (stessa impronta)'] = { err, import: w.chiamate.some((c) => c.argomenti[0] === '--import'), redirectOpzione: i.richieste.map((r) => r.redirect) };
  /* B1-c: anche un redirect «segnato» dalla risposta (redirected) e un host fuori dall'elenco chiuso */
  for (const [nome, prepara] of [
    ['risposta redirected verso lo stesso nome', (r) => Object.defineProperty(r, 'redirected', { value: true })],
    ['host non ammesso', null],
  ]) {
    const { env: e3 } = cartella(); const w3 = wslFinto(elenco(riga('Ubuntu', true)));
    const i3 = immagine();
    const fetch3 = async (url, o) => { const r = await i3.fetchFn(url, o); if (prepara && url === i3.im.url) prepara(r); return r; };
    const im3 = prepara ? i3.im : { ...i3.im, url: 'https://kali.download.evil.example/x.wsl' };
    let e = null; try { await creaCasaKali({ spawnFn: w3.spawnFn, env: e3, piattaforma: 'win32', fetchFn: fetch3, immagine: im3 }).installa({ funzioniCyberAccese: true }); } catch (x) { e = x.message.slice(0, 70); }
    esiti[nome] = { err: e, import: w3.chiamate.some((c) => c.argomenti[0] === '--import') };
  }
  console.log('ATT-B1-3', JSON.stringify(esiti));
  for (const [nome, v] of Object.entries(esiti)) assert.equal(v.import, false, nome);
  assert.ok(esiti['redirect verso http (stessa impronta)'].redirectOpzione.length > 0 && esiti['redirect verso http (stessa impronta)'].redirectOpzione.every((r) => r === 'error'), 'ogni fetch con redirect: error');
  /* il percorso buono resta: stesso host, niente redirect ⇒ --import */
  const { env: e4 } = cartella(); const w4 = wslFinto(elenco(riga('Ubuntu', true)));
  const i4 = immagine();
  await creaCasaKali({ spawnFn: w4.spawnFn, env: e4, piattaforma: 'win32', fetchFn: i4.fetchFn, immagine: i4.im }).installa({ funzioniCyberAccese: true });
  assert.ok(w4.chiamate.some((c) => c.argomenti[0] === '--import'), 'il download pulito installa');
  assert.ok(i4.richieste.every((r) => r.redirect === 'error'));
});
function IMAGE() { return IMMAGINE_KALI.archivio; }

test('ATT-B1-4 giunzione: cartella kali che punta altrove, disinstalla', async () => {
  const { r, env } = cartella();
  const fuori = mkdtempSync(join(tmpdir(), 'att-b1-fuori-'));
  writeFileSync(join(fuori, 'prezioso.txt'), 'dati');
  mkdirSync(join(r, 'TALOS'), { recursive: true });
  execFileSync('cmd.exe', ['/c', 'mklink', '/J', join(r, 'TALOS', 'kali'), fuori], { stdio: 'ignore' });
  const w = wslFinto(elenco(riga('Ubuntu', true)));
  const d = await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32' }).disinstalla();
  const sopravvive = existsSync(join(fuori, 'prezioso.txt'));
  const { env: env2, r: r2 } = cartella();
  const fuori2 = mkdtempSync(join(tmpdir(), 'att-b1-fuori2-'));
  mkdirSync(join(r2, 'TALOS'), { recursive: true });
  execFileSync('cmd.exe', ['/c', 'mklink', '/J', join(r2, 'TALOS', 'kali'), fuori2], { stdio: 'ignore' });
  const i = immagine();
  const w2 = wslFinto(elenco(riga('Ubuntu', true)));
  let err = null; try { await creaCasaKali({ spawnFn: w2.spawnFn, env: env2, piattaforma: 'win32', fetchFn: i.fetchFn, immagine: i.im }).installa({ funzioniCyberAccese: true }); } catch (e) { err = e.message; }
  const imp = w2.chiamate.find((c) => c.argomenti[0] === '--import');
  console.log('ATT-B1-4', JSON.stringify({ tolta: d.tolta, preziosoSopravvive: sopravvive, fuoriDopo: readdirSync(fuori), installaSuGiunzione: { err, importParte: Boolean(imp), cartellaImport: imp?.argomenti[2] ?? null } }));
  assert.equal(sopravvive, true, 'rm ha seguito la giunzione');
  assert.ok(err && !imp, 'B1-c: nessun --import in una cartella che è una giunzione');
  assert.deepEqual(readdirSync(fuori2), [], 'niente scritto nel bersaglio della giunzione');
  /* sotto una giunzione: %LOCALAPPDATA%\TALOS stessa punta altrove */
  const { env: env3, r: r3 } = cartella();
  const fuori3 = mkdtempSync(join(tmpdir(), 'att-b1-fuori3-'));
  execFileSync('cmd.exe', ['/c', 'mklink', '/J', join(r3, 'TALOS'), fuori3], { stdio: 'ignore' });
  const i3 = immagine(); const w3 = wslFinto(elenco(riga('Ubuntu', true)));
  await assert.rejects(creaCasaKali({ spawnFn: w3.spawnFn, env: env3, piattaforma: 'win32', fetchFn: i3.fetchFn, immagine: i3.im }).installa({ funzioniCyberAccese: true }), /junction|link/i);
  assert.ok(!w3.chiamate.some((c) => c.argomenti[0] === '--import') && i3.richieste.length === 0, 'sotto una giunzione: niente rete, niente --import');
  assert.deepEqual(readdirSync(fuori3), []);
});

test('ATT-B1-5 disinstalla: solo TALOS-Kali; nome esatto preesistente non nostro', async () => {
  for (const n of ['Ubuntu', 'talos-kali', 'orca-kali-build', '', undefined]) {
    const { env } = cartella(); const w = wslFinto(elenco(riga('Ubuntu', true), riga('orca-kali-build')));
    if (n === undefined) continue;
    await assert.rejects(creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32' }).disinstalla(n),
      { message: `Refused: TALOS uninstalls only TALOS-Kali, never «${n}».` });
    assert.equal(w.chiamate.length, 0, `wsl.exe toccato per ${n}`);
  }
  const { env } = cartella(); const w = wslFinto(elenco(riga('Ubuntu', true), riga('orca-kali-build'), riga('TALOS-Kali')));
  const d = await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32' }).disinstalla();
  const toccati = w.chiamate.map((c) => c.argomenti.join(' '));
  console.log('ATT-B1-5', JSON.stringify({ tolta: d.tolta, toccati }));
  assert.ok(toccati.every((a) => a === '-l -v' || a.endsWith(' TALOS-Kali')), toccati.join('|'));
  const fuori = (ch) => ch.filter((c) => c.argomenti[0] !== '-l').map((c) => c.argomenti.join(' '));
  /* B1-b: una TALOS-Kali creata da altri prima di TALOS: né adottata né disinstallata, e TALOS non ci entra nemmeno */
  const { env: e2 } = cartella(); const w2 = wslFinto(elenco(riga('Ubuntu', true), riga('TALOS-Kali')), { marcaDentro: 'f'.repeat(32) });
  const casa2 = creaCasaKali({ spawnFn: w2.spawnFn, env: e2, piattaforma: 'win32' });
  let inst = null; try { inst = await casa2.installa({ funzioniCyberAccese: true }); } catch (e) { inst = e.message; }
  const d2 = await casa2.disinstalla();
  console.log('ATT-B1-5b squatter', JSON.stringify({ inst, d2, fuori: fuori(w2.chiamate) }));
  assert.match(String(inst), /did not create|ownership/i, 'senza marca: conflitto, non adozione');
  assert.equal(d2.tolta, false); assert.equal(d2.chiediAllaPersona, true);
  assert.deepEqual(fuori(w2.chiamate), [], 'senza la marca nella cartella di TALOS nessun comando nella distro');
  /* marca locale presente ma la distro ne porta un'altra (ricreata da altri): conflitto */
  const { r: r6, env: e6 } = cartella(); mkdirSync(join(r6, 'TALOS', 'kali'), { recursive: true });
  writeFileSync(join(r6, 'TALOS', 'kali', FILE_MARCA_LOCALE ?? 'x'), JSON.stringify({ nome: 'TALOS-Kali', token: 'a'.repeat(32) }));
  const w6 = wslFinto(elenco(riga('Ubuntu', true), riga('TALOS-Kali')), { marcaDentro: 'b'.repeat(32) });
  const d6 = await creaCasaKali({ spawnFn: w6.spawnFn, env: e6, piattaforma: 'win32' }).disinstalla();
  assert.equal(d6.tolta, false, 'marca diversa: nessun --unregister');
  assert.ok(!w6.chiamate.some((c) => c.argomenti.includes('--unregister')));
  assert.ok(existsSync(join(r6, 'TALOS', 'kali', FILE_MARCA_LOCALE ?? 'x')), 'la cartella resta finché la persona non decide');
  /* marca locale e marca nella distro uguali: è nostra, si toglie */
  const w7 = wslFinto(elenco(riga('Ubuntu', true), riga('TALOS-Kali')), { marcaDentro: 'a'.repeat(32) });
  const d7 = await creaCasaKali({ spawnFn: w7.spawnFn, env: e6, piattaforma: 'win32' }).disinstalla();
  assert.equal(d7.tolta, true);
  assert.ok(w7.chiamate.some((c) => c.argomenti.join(' ') === '--unregister TALOS-Kali'));
  /* l'installazione scrive le due marche, con lo stesso valore */
  const { r: r8, env: e8 } = cartella(); const w8 = wslFinto(elenco(riga('Ubuntu', true))); const i8 = immagine();
  await creaCasaKali({ spawnFn: w8.spawnFn, env: e8, piattaforma: 'win32', fetchFn: i8.fetchFn, immagine: i8.im }).installa({ funzioniCyberAccese: true });
  const locale = JSON.parse(readFileSync(join(r8, 'TALOS', 'kali', FILE_MARCA_LOCALE), 'utf8'));
  const script = w8.chiamate.find((c) => typeof c.stdin === 'string')?.stdin ?? '';
  assert.match(locale.token, /^[0-9a-f]{32}$/);
  assert.ok(script.includes(locale.token) && script.includes(FILE_MARCA_DISTRO), 'la marca nella distro porta lo stesso valore');
});

test('ATT-B1-6 argomenti: set-default e trucchi', () => {
  const casi = [
    [['--set-default', 'TALOS-Kali'], false], [['-s', 'TALOS-Kali'], false], [['-d', 'TALOS-Kali', '--set-default', 'TALOS-Kali'], false],
    [['-d', 'TALOS-Kali', '-s', 'TALOS-Kali'], false], [['-d', 'Ubuntu'], false], [['-d', 'TALOS-Kali', '-d', 'Ubuntu'], false],
    [['--distribution', 'talos-kali'], false], [['--distribution=Ubuntu'], false], [['-d', 'TALOS-Kali', '--distribution=Ubuntu'], false],
    [['-d', 'TALOS-Kali', '--unregister', 'Ubuntu'], false], [['--manage', 'TALOS-Kali', '--set-sparse', 'true'], false], [['--shutdown'], false],
    [['-l', '-v'], true], [['-d', 'TALOS-Kali', '--exec', 'wsl.exe', '--set-default', 'Ubuntu'], true], [['--unregister', 'TALOS-Kali'], true],
    [['-d', 'TALOS-Kali', '--set-default-version', '2'], false], [['-dTALOS-Kali'], false], [['-d', 'TALOS-Kali', '-s'], false],
    /* B1-a: elenco CHIUSO — nessuna forma «--x=valore», nessun nome di distro diversa in forma lunga o corta, attaccata o staccata */
    [['-d', 'TALOS-Kali', '--name', 'Ubuntu'], false], [['-d', 'TALOS-Kali', '--name=Ubuntu'], false], [['-d', 'TALOS-Kali', '-dUbuntu'], false],
    [['-d', 'TALOS-Kali', '-u', 'mario'], false], [['-d', 'TALOS-Kali', '-umario'], false], [['-d', 'TALOS-Kali', '--user', 'root'], false], [['-d', 'TALOS-Kali', '--user=root'], false],
    [['-d', 'TALOS-Kali', '-u', 'root', '-u', 'talos'], false], [['-d', 'TALOS-Kali', '--distribution', 'Ubuntu'], false], [['--distribution', 'TALOS-Kali'], false],
    [['--distribution=TALOS-Kali'], false], [['-d=TALOS-Kali'], false], [['--terminate', 'TALOS-Kali', 'Ubuntu'], false], [['--unregister', 'TALOS-Kali', '-d', 'Ubuntu'], false],
    [['--import', 'TALOS-Kali', 'C:\\k', 'C:\\k\\a.wsl', '--version', '2', '--distribution', 'Ubuntu'], false], [['--import', 'TALOS-Kali', '--name=Ubuntu', 'C:\\k\\a.wsl', '--version', '2'], false],
    [['--import', 'TALOS-Kali', 'C:\\k', 'C:\\k\\a.wsl', '--version', '2'], true], [['-d', 'TALOS-Kali', '-u', 'root', '--exec', '/bin/sh'], true],
    [['-d', 'TALOS-Kali', '-u', 'talos', '--cd', '~'], true], [['-d', 'TALOS-Kali', '-u', 'root', '--cd', '~'], true], [['-d', 'TALOS-Kali', '--exec'], false],
    [['--export', 'TALOS-Kali', 'C:\\x.tar'], false], [['-l', '-v', '-d', 'Ubuntu'], false], [['-l'], false], [['-d', 'TALOS-Kali', '-e', 'id'], false],
  ];
  const visti = casi.map(([a, atteso]) => [a.join(' '), atteso, argomentiWslAmmessi(a)]);
  console.log('ATT-B1-6', JSON.stringify(visti.filter(([, at, ot]) => at !== ot)));
  for (const [a, at, ot] of visti) if (at !== 'osserva') assert.equal(ot, at, a);
});

test('ATT-B1-7 root: mai al modello; comandi del modello verso TALOS-Kali col root', () => {
  for (const o of [{ chiamante: 'modello', cartaRoot: true }, { chiamante: 'persona', cartaRoot: 'true' }, { chiamante: 'Persona', cartaRoot: true }, { cartaRoot: true }, {}, undefined])
    assert.equal(utenteConsoleKali(o), 'talos', JSON.stringify(o));
  assert.equal(utenteConsoleKali({ chiamante: 'persona', cartaRoot: true }), 'root');
  const comandi = ['wsl -d TALOS-Kali -u root id', 'wsl.exe --distribution TALOS-Kali --user root id', 'wsl -d TALOS-Kali -u 0 id', 'wsl -d TALOS-Kali --user=root id', 'wsl -d TALOS-Kali -uroot id', 'C:\\Windows\\System32\\wsl.exe -d TALOS-Kali -u root id', 'wsl -d TALOS-Kali -e sudo id', 'wsl -d TALOS-Kali id'];
  const visti = comandi.map((c) => [c, comandoChiedeRootWsl(c)]);
  console.log('ATT-B1-7', JSON.stringify(visti));
  /* B1-d: -uroot, --user=root, -u 0, -e sudo, -e su, doas: tutti root */
  for (const c of [...comandi.slice(0, -1), 'wsl -d TALOS-Kali -e su -c id', 'wsl -d TALOS-Kali --exec doas id', 'wsl -d Ubuntu -- sudo id', 'wsl doas id', 'wsl sudo -i',
    'wsl -u0 id', 'wsl -uROOT id', 'wsl -e /usr/bin/sudo id', 'wsl --exec env FOO=1 sudo id', 'wsl -e pkexec id', 'wsl --user=0 id'])
    assert.equal(comandoChiedeRootWsl(c), true, c);
  for (const c of ['wsl -d TALOS-Kali id', 'wsl -umario id', 'wsl -e id -u root', 'wsl -- echo sudo', 'wsl -d sudo id', 'wsl -e sudoku', 'wsl -u talos -e id'])
    assert.equal(comandoChiedeRootWsl(c), false, c);
});

test('ATT-B1-8 funzioni cyber spente: niente rete, niente wsl', async () => {
  for (const v of [undefined, false, 'true', 1, {}, null]) {
    const { env } = cartella(); const w = wslFinto(elenco(riga('Ubuntu', true))); let rete = 0;
    await assert.rejects(creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32', fetchFn: async () => { rete += 1; } }).installa(v === undefined ? {} : { funzioniCyberAccese: v }),
      { message: 'TALOS-Kali is installed only when the user turns on the cyber features.' });
    assert.equal(w.chiamate.length + rete, 0, String(v));
  }
  await assert.rejects(creaCasaKali({ spawnFn: wslFinto('').spawnFn, env: cartella().env, piattaforma: 'win32' }).installa(),
    { message: 'TALOS-Kali is installed only when the user turns on the cyber features.' });
});

/* ---- giro 3 (16/12/2026): VERIFICA-A1R2-B1R2-B2.md, B1R2-5, root nei gusci, MB4 ---- */
function wslMuto({ codiceElenco = 0, elencoTesto = '', appeso = false, marcaDentro = null } = {}) {
  const chiamate = [];
  const spawnFn = (programma, argomenti, opzioni) => {
    chiamate.push({ programma, argomenti: [...argomenti], opzioni });
    const f = new EventEmitter(); f.stdout = new EventEmitter(); f.stderr = new EventEmitter();
    f.kill = () => { f.ucciso = true; process.nextTick(() => f.emit('close', null)); return true; };
    process.nextTick(() => {
      if (argomenti[0] === '-l') { if (appeso) return; f.stdout.emit('data', Buffer.from(`\uFEFF${elencoTesto}`, 'utf16le')); f.emit('close', codiceElenco); return; }
      if (marcaDentro !== null && argomenti.includes(FILE_MARCA_DISTRO)) f.stdout.emit('data', Buffer.from(`${marcaDentro}\n`));
      f.emit('close', 0);
    });
    return f;
  };
  return { spawnFn, chiamate };
}
function cartellaKali({ marca = true } = {}) {
  const { r, env } = cartella(); const k = join(r, 'TALOS', 'kali'); mkdirSync(k, { recursive: true });
  writeFileSync(join(k, 'ext4.vhdx'), 'disco');
  if (marca) writeFileSync(join(k, FILE_MARCA_LOCALE), JSON.stringify({ nome: NOME_DISTRO_KALI, token: 'd'.repeat(32) }));
  return { r, env, k };
}

test('ATT-B1R3-1 WSL che esce con errore o non risponde: disinstalla si ferma con un errore chiaro e non tocca la cartella', async () => {
  for (const caso of [{ codiceElenco: 1 }, { codiceElenco: 4294967295 }, { appeso: true }]) {
    const { env, k } = cartellaKali(); const w = wslMuto(caso);
    const casa = creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32', attesaElencoMs: 200 });
    await assert.rejects(casa.disinstalla(), (e) => e.code === 'KALI_WSL_NON_RISPONDE' && /WSL/.test(e.message) && /nothing was removed/i.test(e.message), JSON.stringify(caso));
    assert.ok(existsSync(join(k, 'ext4.vhdx')), `${JSON.stringify(caso)}: il disco della distro resta`);
    assert.deepEqual(w.chiamate.filter((c) => c.argomenti[0] !== '-l'), [], 'nessun --terminate né --unregister');
  }
});

test('ATT-B1R3-2 mai rm senza marca: TALOS-Kali non elencata e cartella senza marca (o malformata) ⇒ la cartella resta', async () => {
  for (const contenuto of [null, '{}', '{"nome":"TALOS-Kali","token":"xyz"}', 'non json']) {
    const { env, k } = cartellaKali({ marca: false });
    if (contenuto !== null) writeFileSync(join(k, FILE_MARCA_LOCALE), contenuto);
    const w = wslMuto({ elencoTesto: elenco(riga('Ubuntu', true)) });
    const esito = await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32' }).disinstalla();
    assert.equal(existsSync(join(k, 'ext4.vhdx')), true, `marca ${contenuto}: la cartella resta`);
    assert.equal(esito.cartellaLasciata, true);
  }
  const { env, k } = cartellaKali();
  const w = wslMuto({ elencoTesto: elenco(riga('Ubuntu', true)) });
  await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32' }).disinstalla();
  assert.equal(existsSync(k), false, 'con la marca di TALOS e la distro non registrata la cartella si toglie');
});

test('ATT-B1R3-3 MB4: un errore di lstat diverso da ENOENT ⇒ si tratta come un collegamento e ci si ferma', async () => {
  for (const code of ['EACCES', 'EPERM', 'EIO', 'ELOOP', undefined]) {
    const lstatFn = async () => { throw Object.assign(new Error('x'), { code }); };
    assert.equal(await K.collegamentoSulPercorso('C:\\Users\\x\\AppData\\Local\\TALOS\\kali', lstatFn), true, String(code));
  }
  const enoent = async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); };
  assert.equal(await K.collegamentoSulPercorso('C:\\a\\b', enoent), false, 'ENOENT da solo non è un collegamento');
  const { env, k } = cartellaKali();
  const lstatFn = async (p) => { if (String(p).toLowerCase().endsWith('kali')) throw Object.assign(new Error('negato'), { code: 'EACCES' }); return { isSymbolicLink: () => false }; };
  const w = wslMuto({ elencoTesto: elenco(riga('Ubuntu', true)) });
  const esito = await creaCasaKali({ spawnFn: w.spawnFn, env, piattaforma: 'win32', lstatFn }).disinstalla();
  assert.ok(existsSync(join(k, 'ext4.vhdx')), 'EACCES sul percorso: niente rm');
  assert.equal(esito.giunzione, true);
});

test('ATT-B1R3-4 root nei gusci e coi programmi che cambiano utente: le 8 forme sfuggite e altre', () => {
  const vere = ['wsl -- runuser -u root id', 'wsl -- bash -c "sudo id"', "wsl -- sh -c 'sudo id'", 'WSL -U ROOT', 'wsl -- busybox su', 'wsl -- setpriv --reuid=0 sh',
    'wsl -- nsenter -t 1 -a', 'wsl -- chroot / sh', 'wsl -e bash -lc "sudo id"', 'wsl bash -c "id; sudo id"', 'wsl -- dash -c "env A=1 doas sh"', 'wsl -- bash -c "bash -c \'sudo id\'"',
    'wsl -- /bin/busybox su -', 'wsl -- pkexec id', 'wsl --USER root', 'wsl -U=ROOT', 'wsl -- nice -n 5 sudo id', 'wsl -- timeout 5 sudo id', 'cmd /c "wsl -- bash -c \\"sudo id\\""',
    'wsl -- zsh -c "su -"', 'wsl -- bash -c "true && runuser -u root id"', 'wsl -- sudo -u talos id'];
  const sfuggite = vere.filter((c) => !comandoChiedeRootWsl(c));
  assert.deepEqual(sfuggite, []);
  const lecite = ['wsl -- bash -c "id"', 'wsl -- sh -c \'ls /root\'', 'wsl -u talos -- id', 'wsl -- busybox ls', 'wsl -- bash -c "echo sudo"', 'wsl -- grep su file', 'wsl -- bash script.sh',
    'wsl -- bash -c "nice -n 5 ls"', 'echo wsl'];
  const falsi = lecite.filter((c) => comandoChiedeRootWsl(c));
  assert.deepEqual(falsi, []);
});
