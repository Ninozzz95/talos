/*
 * ⛔⛔ TALOS Cyber, fase B1 (owner 15/12/2026, PIANO-CYBER-B-KALI.md «B1») — il gestore della distro WSL «TALOS-Kali».
 * Tutto con un `spawnFn` finto e un `fetchFn` finto: nessun wsl.exe vero, nessuna rete vera, nessuna distro dell'owner toccata.
 * Le prove del piano (1-4) più «root mai dal modello» e «un nome simile non è mai toccato».
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  NOME_DISTRO_KALI, UTENTE_KALI, IMMAGINE_KALI, WSL_CONF_KALI, eNomeKali, leggiElencoWsl, distroPredefinitaDaElenco,
  sommaDaSHA256SUMS, utenteConsoleKali, argomentiConsoleKali, argomentiWslAmmessi, creaCasaKali, FILE_MARCA_LOCALE, FILE_MARCA_DISTRO,
} from '../src/kernel/casa-kali.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const ELENCO_ALTRE = [
  '  NAME               STATE           VERSION',
  '* Ubuntu             Running         2',
  '  orca-kali-build    Stopped         2',
  '  TALOS-Kali2        Stopped         2',
  '  docker-desktop     Stopped         2',
].join('\r\n');
const ELENCO_CON_KALI = `${ELENCO_ALTRE}\r\n  TALOS-Kali         Stopped         2\r\n`;

/** Un wsl.exe finto: registra ogni chiamata, risponde a `-l -v` con l'elenco dato (in UTF-16LE, come quello vero). */
function wslFinto(elenco, { codice = 0, marcaDentro = null } = {}) {
  const chiamate = [];
  const spawnFn = (programma, argomenti, opzioni) => {
    chiamate.push({ programma, argomenti: [...argomenti], opzioni });
    const figlio = new EventEmitter();
    figlio.stdout = new EventEmitter();
    figlio.stderr = new EventEmitter();
    figlio.stdin = { end: (dati) => { chiamate.at(-1).stdin = dati; } };
    process.nextTick(() => {
      if (argomenti[0] === '-l') figlio.stdout.emit('data', Buffer.from(`\uFEFF${elenco}`, 'utf16le'));
      if (marcaDentro !== null && argomenti.includes(FILE_MARCA_DISTRO)) figlio.stdout.emit('data', Buffer.from(`${marcaDentro}\n`));
      figlio.emit('close', codice);
    });
    return figlio;
  };
  return { spawnFn, chiamate };
}

function cartellaProva() {
  const radice = mkdtempSync(join(tmpdir(), 'casa-kali-'));
  return { radice, env: { LOCALAPPDATA: radice, SystemRoot: 'C:\\Windows' } };
}

/** Una «immagine» piccola con la sua impronta vera, e un fetch finto che serve SHA256SUMS e l'immagine. */
function immagineFinta({ contenuto = 'immagine-kali-finta', sommaPubblicata = null } = {}) {
  const sha256 = createHash('sha256').update(contenuto).digest('hex');
  const immagine = { ...IMMAGINE_KALI, sha256 };
  const somme = `${sommaPubblicata ?? sha256}  ${immagine.archivio}\n${'0'.repeat(64)}  kali-linux-2026.3-wsl-rootfs-arm64.wsl\n`;
  const richieste = [];
  const fetchFn = async (url) => {
    richieste.push(url);
    const corpo = url === immagine.urlSomme ? somme : contenuto;
    return new Response(corpo, { status: 200 });
  };
  return { immagine, fetchFn, richieste };
}

const tuttiGliArgomenti = (chiamate) => chiamate.flatMap((c) => c.argomenti);

test('PROVA 1 — impronta sbagliata ⇒ nessun --import (né se l\'immagine è diversa, né se SHA256SUMS non torna col valore fissato)', async () => {
  /* immagine: il valore fissato non è quello pubblicato; somme: SHA256SUMS dice altro; scaricata: SHA256SUMS e valore fissato
     concordano, ma i byte arrivati sono diversi (il controllo della copia scaricata, non solo della lista). */
  for (const caso of ['immagine', 'somme', 'scaricata']) {
    const { radice, env } = cartellaProva();
    try {
      const finta = immagineFinta(caso === 'somme' ? { sommaPubblicata: 'a'.repeat(64) } : caso === 'scaricata' ? { sommaPubblicata: 'b'.repeat(64) } : {});
      const immagine = caso === 'somme' ? finta.immagine : { ...finta.immagine, sha256: 'b'.repeat(64) };
      const { spawnFn, chiamate } = wslFinto(ELENCO_ALTRE);
      const casa = creaCasaKali({ spawnFn, fetchFn: finta.fetchFn, env, immagine, piattaforma: 'win32' });
      await assert.rejects(casa.installa({ funzioniCyberAccese: true }), /digest|SHA256SUMS/i);
      assert.ok(!tuttiGliArgomenti(chiamate).includes('--import'), `${caso}: nessun --import con l'impronta sbagliata`);
      assert.ok(!existsSync(join(radice, 'TALOS', 'kali', immagine.archivio)), `${caso}: la copia non verificata non resta sul disco`);
    } finally { rimuoviCartellaDiProva(radice); }
  }
});

test('PROVA 1-bis — l\'impronta giusta e SHA256SUMS concorde ⇒ --import del nome esatto, versione 2, nella cartella di TALOS', async () => {
  const { radice, env } = cartellaProva();
  try {
    const { immagine, fetchFn, richieste } = immagineFinta();
    const { spawnFn, chiamate } = wslFinto(ELENCO_ALTRE);
    const casa = creaCasaKali({ spawnFn, fetchFn, env, immagine, piattaforma: 'win32' });
    const esito = await casa.installa({ funzioniCyberAccese: true });
    assert.equal(esito.installata, true);
    assert.ok(richieste.every((u) => u.startsWith('https://')), 'solo HTTPS');
    const importa = chiamate.find((c) => c.argomenti[0] === '--import');
    assert.deepEqual(importa.argomenti, ['--import', 'TALOS-Kali', join(radice, 'TALOS', 'kali'), join(radice, 'TALOS', 'kali', immagine.archivio), '--version', '2']);
    assert.ok(!tuttiGliArgomenti(chiamate).some((a) => a === '--set-default' || a === '-s'), 'mai --set-default');
    assert.ok(!existsSync(join(radice, 'TALOS', 'kali', immagine.archivio)), 'l\'archivio si toglie dopo l\'import');
  } finally { rimuoviCartellaDiProva(radice); }
});

test('PROVA 1-ter — senza le funzioni cyber accese dall\'utente non si scarica e non si installa niente', async () => {
  const { radice, env } = cartellaProva();
  try {
    const { immagine, fetchFn, richieste } = immagineFinta();
    const { spawnFn, chiamate } = wslFinto(ELENCO_ALTRE);
    const casa = creaCasaKali({ spawnFn, fetchFn, env, immagine, piattaforma: 'win32' });
    await assert.rejects(casa.installa(), /cyber/i);
    await assert.rejects(casa.installa({ funzioniCyberAccese: 'sì' }), /cyber/i);
    assert.equal(richieste.length, 0);
    assert.equal(chiamate.length, 0);
  } finally { rimuoviCartellaDiProva(radice); }
});

test('PROVA 2 — disinstalla non riceve mai un altro nome (orca-kali-build, Ubuntu): solo TALOS-Kali e la sua cartella', async () => {
  const { radice, env } = cartellaProva();
  try {
    const cartella = join(radice, 'TALOS', 'kali');
    const vicina = join(radice, 'TALOS', 'kali-altro');
    mkdirSync(cartella, { recursive: true }); mkdirSync(vicina, { recursive: true });
    writeFileSync(join(cartella, 'ext4.vhdx'), 'x'); writeFileSync(join(vicina, 'tenere'), 'x');
    /* giro 2, B1-b: la marca di proprietà scritta da TALOS, nella cartella e (finta) dentro la distro, con lo stesso valore */
    writeFileSync(join(cartella, FILE_MARCA_LOCALE), JSON.stringify({ nome: 'TALOS-Kali', token: 'c'.repeat(32) }));
    const { spawnFn, chiamate } = wslFinto(ELENCO_CON_KALI, { marcaDentro: 'c'.repeat(32) });
    const casa = creaCasaKali({ spawnFn, env, piattaforma: 'win32' });
    for (const altro of ['orca-kali-build', 'Ubuntu']) await assert.rejects(casa.disinstalla(altro), /TALOS-Kali/);
    assert.equal(chiamate.length, 0, 'un nome diverso non arriva nemmeno a wsl.exe');
    const esito = await casa.disinstalla();
    assert.equal(esito.tolta, true);
    const distruttive = chiamate.filter((c) => c.argomenti[0] !== '-l');
    assert.deepEqual(distruttive.map((c) => c.argomenti), [['-d', 'TALOS-Kali', '-u', 'talos', '--exec', '/bin/cat', FILE_MARCA_DISTRO], ['--terminate', 'TALOS-Kali'], ['--unregister', 'TALOS-Kali']]);
    for (const nome of ['orca-kali-build', 'Ubuntu', 'TALOS-Kali2', 'docker-desktop']) assert.ok(!tuttiGliArgomenti(chiamate).includes(nome), `${nome} mai toccata`);
    assert.ok(!existsSync(cartella), 'la cartella di TALOS-Kali è tolta');
    assert.ok(existsSync(join(vicina, 'tenere')), 'una cartella vicina resta');
  } finally { rimuoviCartellaDiProva(radice); }
});

test('PROVA 2-bis — un nome simile (TALOS-Kali2, talos-kali, TALOS-Kali-prova) non è mai toccato, né disinstallato né preso per TALOS-Kali', async () => {
  for (const simile of ['TALOS-Kali2', 'talos-kali', 'TALOS-Kali-prova', 'TALOS-KALI', ' TALOS-Kali', 'TALOS-Kali ']) assert.equal(eNomeKali(simile), false, simile);
  assert.equal(eNomeKali('TALOS-Kali'), true);
  const elenco = ['  NAME STATE VERSION', '* talos-kali Stopped 2', '  TALOS-Kali2 Stopped 2', '  TALOS-Kali-prova Stopped 2'].join('\n');
  const { radice, env } = cartellaProva();
  try {
    const { spawnFn, chiamate } = wslFinto(elenco);
    const casa = creaCasaKali({ spawnFn, env, piattaforma: 'win32' });
    const stato = await casa.stato();
    assert.equal(stato.installata, false);
    assert.equal(stato.conflitto, 'talos-kali', 'il nome uguale a meno delle maiuscole è un conflitto, non la nostra distro');
    const esito = await casa.disinstalla();
    assert.equal(esito.tolta, false);
    assert.deepEqual(chiamate.filter((c) => c.argomenti[0] !== '-l'), [], 'WSL confronta i nomi senza maiuscole: con «talos-kali» dell\'utente nessun --unregister');
    const { immagine, fetchFn, richieste } = immagineFinta();
    const casa2 = creaCasaKali({ spawnFn, fetchFn, env, immagine, piattaforma: 'win32' });
    await assert.rejects(casa2.installa({ funzioniCyberAccese: true }), /talos-kali/);
    assert.equal(richieste.length, 0, 'col conflitto non si scarica niente');
    assert.ok(!tuttiGliArgomenti(chiamate).includes('--import'));
  } finally { rimuoviCartellaDiProva(radice); }
});

test('PROVA 2-ter — il collo di bottiglia degli argomenti: solo il nome esatto, mai --set-default, mai --shutdown', () => {
  assert.equal(argomentiWslAmmessi(['--unregister', 'TALOS-Kali']), true);
  assert.equal(argomentiWslAmmessi(['-l', '-v']), true);
  for (const vietati of [['--unregister', 'orca-kali-build'], ['--unregister', 'TALOS-Kali2'], ['--terminate', 'talos-kali'], ['-d', 'Ubuntu', '-u', 'root'],
    ['--set-default', 'TALOS-Kali'], ['-s', 'TALOS-Kali'], ['--shutdown'], ['--terminate', 'TALOS-Kali', '--shutdown'], ['-d', 'TALOS-Kali', '--set-default', 'TALOS-Kali'], ['-d', 'TALOS-Kali', '-s', 'TALOS-Kali'], ['--import', 'Ubuntu', 'C:\\x', 'y.wsl'], ['--unregister']]) {
    assert.equal(argomentiWslAmmessi(vietati), false, vietati.join(' '));
  }
});

test('PROVA 3 — TALOS-Kali marcata «*» ⇒ la predefinita di TALOS non è lei (nemmeno nell\'harness)', () => {
  const testo = Buffer.from('\uFEFF  NAME STATE VERSION\r\n* TALOS-Kali Stopped 2\r\n', 'utf16le').toString('utf16le');
  assert.equal(distroPredefinitaDaElenco(testo), null);
  assert.equal(distroPredefinitaDaElenco('  NAME STATE VERSION\n* Ubuntu Running 2\n  TALOS-Kali Stopped 2\n'), 'Ubuntu');
  assert.equal(distroPredefinitaDaElenco('* TALOS-Kali2 Running 2\n'), 'TALOS-Kali2', 'un nome simile è dell\'utente: resta la sua predefinita');
  assert.deepEqual(leggiElencoWsl(ELENCO_CON_KALI).map((d) => d.nome), ['Ubuntu', 'orca-kali-build', 'TALOS-Kali2', 'docker-desktop', 'TALOS-Kali']);
  const harness = readFileSync(new URL('../src/kernel/talosHarness.mjs', import.meta.url), 'utf8');
  const corpo = harness.slice(harness.indexOf('function distroWslPredefinita()'), harness.indexOf('export function primoProgramma('));
  assert.match(corpo, /distroPredefinitaDaElenco\(/, 'distroWslPredefinita passa dalla guardia di casa-kali');
  assert.doesNotMatch(corpo, /startsWith\('\*'\)/, 'nessuna lettura propria dell\'asterisco che salti la guardia');
});

test('PROVA 4 — /etc/wsl.conf: automount, interop e appendWindowsPath spenti, utente talos non root', async () => {
  const sezioni = {};
  let corrente = null;
  for (const riga of WSL_CONF_KALI.split('\n').map((r) => r.trim()).filter(Boolean)) {
    const s = /^\[(\w+)\]$/.exec(riga);
    if (s) { corrente = s[1]; sezioni[corrente] = {}; continue; }
    const [chiave, valore] = riga.split('=').map((x) => x.trim());
    sezioni[corrente][chiave] = valore;
  }
  assert.equal(sezioni.automount?.enabled, 'false');
  assert.equal(sezioni.interop?.enabled, 'false');
  assert.equal(sezioni.interop?.appendWindowsPath, 'false');
  assert.equal(sezioni.user?.default, 'talos');
  assert.notEqual(UTENTE_KALI, 'root');
  /* e lo scrive davvero, nella distro esatta, dopo l'import, poi la riavvia perché valga */
  const { radice, env } = cartellaProva();
  try {
    const { immagine, fetchFn } = immagineFinta();
    const { spawnFn, chiamate } = wslFinto(ELENCO_ALTRE);
    await creaCasaKali({ spawnFn, fetchFn, env, immagine, piattaforma: 'win32' }).installa({ funzioniCyberAccese: true });
    const configura = chiamate.find((c) => c.argomenti.includes('--exec'));
    assert.deepEqual(configura.argomenti.slice(0, 4), ['-d', 'TALOS-Kali', '-u', 'root']);
    assert.ok(configura.stdin.includes(WSL_CONF_KALI), 'il wsl.conf passa dallo stdin, intero');
    assert.match(configura.stdin, /useradd[^\n]*talos/);
    assert.deepEqual(chiamate.at(-1).argomenti, ['--terminate', 'TALOS-Kali']);
    assert.ok(chiamate.every((c) => c.opzioni?.env && Object.keys(c.opzioni.env).every((k) => !/TALOS|TOKEN|KEY/i.test(k))), 'ambiente ristretto');
  } finally { rimuoviCartellaDiProva(radice); }
});

test('PROVA 5 — root mai dal modello: solo la persona con la carta apre la console come root', () => {
  assert.equal(utenteConsoleKali({ chiamante: 'modello', cartaRoot: true }), 'talos');
  assert.equal(utenteConsoleKali({ chiamante: 'modello', utente: 'root' }), 'talos');
  assert.equal(utenteConsoleKali({ chiamante: 'persona' }), 'talos');
  assert.equal(utenteConsoleKali({ chiamante: 'persona', cartaRoot: 'yes' }), 'talos');
  assert.equal(utenteConsoleKali({}), 'talos');
  assert.equal(utenteConsoleKali({ chiamante: 'persona', cartaRoot: true }), 'root');
  assert.deepEqual(argomentiConsoleKali({ chiamante: 'modello', cartaRoot: true }), ['-d', 'TALOS-Kali', '-u', 'talos', '--cd', '~']);
  assert.deepEqual(argomentiConsoleKali({ chiamante: 'persona', cartaRoot: true }), ['-d', 'TALOS-Kali', '-u', 'root', '--cd', '~']);
});

test('PROVA 6 — l\'immagine fissata nella versione: HTTPS, 2026.3 amd64, impronta letta da SHA256SUMS, e la riga si legge per nome esatto', () => {
  assert.equal(NOME_DISTRO_KALI, 'TALOS-Kali');
  assert.match(IMMAGINE_KALI.url, /^https:\/\/kali\.download\/wsl-images\/kali-2026\.3\/kali-linux-2026\.3-wsl-rootfs-amd64\.wsl$/);
  assert.match(IMMAGINE_KALI.urlSomme, /^https:\/\/kali\.download\/wsl-images\/kali-2026\.3\/SHA256SUMS$/);
  assert.equal(IMMAGINE_KALI.sha256, '894b95fd3de5589388479cce8d7a609380b994b873c25e5687e418295ca4f098');
  assert.ok(Object.isFrozen(IMMAGINE_KALI));
  const somme = `${'1'.repeat(64)}  x-${IMMAGINE_KALI.archivio}\n${'2'.repeat(64)}  ${IMMAGINE_KALI.archivio}\n`;
  assert.equal(sommaDaSHA256SUMS(somme, IMMAGINE_KALI.archivio), '2'.repeat(64));
  assert.equal(sommaDaSHA256SUMS(`${'3'.repeat(64)} *${IMMAGINE_KALI.archivio}\n`, IMMAGINE_KALI.archivio), '3'.repeat(64));
  assert.equal(sommaDaSHA256SUMS('niente', IMMAGINE_KALI.archivio), null);
});

test('PROVA 7 — fuori da Windows il gestore non lancia niente', async () => {
  const { spawnFn, chiamate } = wslFinto(ELENCO_CON_KALI);
  const casa = creaCasaKali({ spawnFn, env: {}, piattaforma: 'linux' });
  assert.deepEqual(await casa.stato(), { wsl: false, installata: false });
  await assert.rejects(casa.installa({ funzioniCyberAccese: true }), /Windows/);
  assert.equal(chiamate.length, 0);
});
