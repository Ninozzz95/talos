/**
 * 0.2.9 (22/12/2026), security: the 8.3 SHORT NAME of a secret. On Windows `ENV~1` opens `.env` and `SSH~1\config` opens `.ssh\config`,
 * but the permission rules judged only the name as written: no card. Many disks do not create short names, so the disk is injected
 * (`discoCorti`: a list of names and an identity, nothing else) and one test runs on a REAL short name where the disk gives one
 * (the Windows runner does), counted as skipped elsewhere. Nothing here runs a command: the rules only judge text.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { credenzialeDellaCasaLetta, eUnFileSegreto, motivoDaChiedere } from '../src/path-policy.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const SOLO_WINDOWS = process.platform === 'win32' ? {} : { skip: '8.3 short names exist only on Windows' };
const CASA = 'C:\\finta029\\casa';
const PROGETTO = 'C:\\finta029\\casa\\lavoro';

const FUORI = 'C:\\finta029\\altrove'; // a folder outside the home
/** The links of the made-up disk: one to the home, one to another computer. */
const COLLEGAMENTI = { 'c:\\finta029\\ponte': CASA, [`${PROGETTO}\\rete`.toLowerCase()]: '\\\\server\\s' };

/** A made-up disk: long paths, and the short name of some entries. `chieste` keeps every path it was asked about, `elencate` the folders it listed. */
function discoFinto({ illeggibili = [], ignote = [] } = {}) {
  const lunghi = [
    'C:\\finta029', CASA, `${CASA}\\.ssh`, `${CASA}\\.ssh\\id_rsa`, PROGETTO, `${PROGETTO}\\.env`, `${PROGETTO}\\.ssh`, `${PROGETTO}\\.ssh\\config`,
    `${PROGETTO}\\credentials.json`, `${PROGETTO}\\documento-molto-lungo.txt`, `${PROGETTO}\\My Folder`, `${PROGETTO}\\My Folder\\.env`,
    'C:\\finta029\\runneradmin', 'C:\\finta029\\runneradmin\\p', 'C:\\finta029\\runneradmin\\p\\note.txt', 'C:\\finta029\\runneradmin\\p\\.env',
    FUORI, `${FUORI}\\documento-molto-lungo.txt`, `${FUORI}\\gemello.txt`, 'C:\\finta029\\ponte', `${PROGETTO}\\rete`,
    'C:\\Program Files', 'C:\\Program Files\\nodejs', 'C:\\Program Files\\nodejs\\node.exe',
  ];
  const corti = {
    'progra~1': 'Program Files', 'casacc~1': 'casa', 'env~1': '.env', 'ssh~1': '.ssh', 'creden~1.jso': 'credentials.json', 'docume~1.txt': 'documento-molto-lungo.txt', 'runner~1': 'runneradmin' };
  const chiave = (p) => p.replace(/[\\/]+$/u, '').split(/[\\/]+/u).map((s) => corti[s.toLowerCase()] ?? s).join('\\').toLowerCase()
    .replace(/^c:\\finta029\\ponte(?=\\)/u, CASA.toLowerCase());
  const posizioni = new Map([['c:', 1], ...lunghi.map((p, i) => [p.toLowerCase(), i + 2])]);
  posizioni.set(`${FUORI}\\gemello.txt`.toLowerCase(), posizioni.get(`${FUORI}\\documento-molto-lungo.txt`.toLowerCase())); // two hard links
  const chieste = [];
  const elencate = [];
  const nega = (code) => { throw Object.assign(new Error(code), { code }); };
  return {
    chieste,
    elencate,
    identita(p) {
      chieste.push(p);
      if (ignote.some((i) => i.toLowerCase() === chiave(p))) nega('EACCES');
      return { dev: 7n, ino: BigInt(posizioni.get(chiave(p)) ?? nega('ENOENT')), isSymbolicLink: () => Object.hasOwn(COLLEGAMENTI, chiave(p)) };
    },
    collegamento: (p) => COLLEGAMENTI[chiave(p)] ?? nega('EINVAL'),
    elenca(p) {
      chieste.push(p);
      elencate.push(p);
      const k = chiave(p);
      if (illeggibili.some((i) => i.toLowerCase() === k)) nega('EACCES');
      return ['C:', ...lunghi].filter((l) => l.toLowerCase().startsWith(`${k}\\`) && !l.slice(k.length + 1).includes('\\')).map((l) => l.slice(k.length + 1));
    },
  };
}
const chiede = (dati, disco = discoFinto()) => motivoDaChiedere({ cartella: PROGETTO, home: CASA, discoCorti: disco, ...dati });

test('the short name of a secret asks like its long name, for every tool that takes a path', SOLO_WINDOWS, () => {
  for (const tipo of ['leggi', 'elenca', 'scrivi', 'file_edit']) {
    for (const [corto, lungo] of [['ENV~1', '.env'], ['env~1', '.env'], ['SSH~1/config', '.ssh/config'], ['SSH~1\\config', '.ssh\\config'], ['CREDEN~1.JSO', 'credentials.json'],
      [`${PROGETTO}\\ENV~1`, `${PROGETTO}\\.env`], ['ENV~1::$DATA', '.env'], ['ENV~1.', '.env']]) {
      const lungoDetto = chiede({ tipo, percorso: lungo });
      const cortoDetto = chiede({ tipo, percorso: corto });
      assert.ok(lungoDetto, `${tipo} ${lungo}: the long name asks`);
      assert.equal(cortoDetto?.classe, lungoDetto.classe, `${tipo} ${corto}`);
      assert.ok(cortoDetto.percorso.startsWith(`${corto} = `), 'the card shows both names');
      assert.ok(cortoDetto.frase.includes(corto));
    }
  }
});

test('the short name of a secret asks from the shell too, wherever it stands', SOLO_WINDOWS, () => {
  for (const comando of ['type ENV~1', 'cat ./ENV~1', 'type<ENV~1', 'type "My Folder\\ENV~1"', 'type EN^V~1', 'type ENV^~1', 'echo ok && type SSH~1\\config', 'Get-Content -Path CREDEN~1.JSO', `type ${PROGETTO}\\ENV~1`]) {
    assert.equal(chiede({ tipo: 'shell', comando })?.classe, 'segreto', comando);
  }
});

test('there but not provable: ask; nothing there: the answer of before', SOLO_WINDOWS, () => {
  const chiuso = () => discoFinto({ illeggibili: [PROGETTO] });
  assert.equal(chiede({ tipo: 'leggi', percorso: 'DOCUME~1.TXT' }, chiuso())?.classe, 'segreto');
  assert.equal(chiede({ tipo: 'shell', comando: 'type ENV~1' }, chiuso())?.classe, 'segreto');
  for (const comando of ['git show HEAD~1:src/a.js', 'git diff HEAD~1', 'git reset HEAD~2 -- a.js', 'type NIENTE~1']) assert.equal(chiede({ tipo: 'shell', comando }), null, comando);
  assert.equal(chiede({ tipo: 'leggi', percorso: 'NIENTE~1' }), null);
});

test('a harmless long name brings no new card, also in a project under a short folder', SOLO_WINDOWS, () => {
  for (const tipo of ['leggi', 'elenca', 'scrivi', 'file_edit']) assert.equal(chiede({ tipo, percorso: 'DOCUME~1.TXT' }), null, tipo);
  assert.equal(chiede({ tipo: 'shell', comando: 'type DOCUME~1.TXT' }), null);
  const corta = 'C:\\finta029\\RUNNER~1\\p';
  for (const illeggibili of [[], ['C:\\finta029']]) {
    const sotto = (dati) => chiede({ cartella: corta, ...dati }, discoFinto({ illeggibili }));
    assert.equal(sotto({ tipo: 'leggi', percorso: 'note.txt' }), null);
    assert.equal(sotto({ tipo: 'leggi', percorso: `${corta}\\note.txt` }), null);
    assert.equal(sotto({ tipo: 'scrivi', percorso: 'nuovo.txt' }), null);
    assert.equal(sotto({ tipo: 'leggi', percorso: 'ENV~1' })?.classe, 'segreto');
  }
});

test('a network path is never touched to expand a name', SOLO_WINDOWS, () => {
  for (const percorso of ['\\\\server\\share\\ENV~1', '//server/share/ENV~1', '\\\\?\\UNC\\server\\share\\ENV~1']) {
    const disco = discoFinto();
    chiede({ tipo: 'leggi', percorso }, disco);
    chiede({ tipo: 'shell', comando: `type ${percorso}` }, disco);
    assert.deepEqual(disco.chieste.filter((p) => /server/iu.test(p)), [], percorso);
  }
});

test('a local link that leads to another computer is read, never crossed, to expand a name', SOLO_WINDOWS, () => {
  for (const nome of ['rete\\ENV~1', `${PROGETTO}\\rete\\ENV~1`, 'rete\\SSH~1\\config']) {
    for (const guarda of [motivoDaChiedere, credenzialeDellaCasaLetta]) {
      for (const dati of [{ tipo: 'leggi', percorso: nome }, { tipo: 'shell', comando: `type ${nome}` }]) {
        const disco = discoFinto();
        guarda({ cartella: PROGETTO, home: CASA, discoCorti: disco, ...dati });
        assert.ok(disco.chieste.length > 0, `${guarda.name} ${nome}: the disk is asked`);
        assert.deepEqual(disco.chieste.filter((p) => /\\rete\\/iu.test(p)), [], `${guarda.name} ${dati.tipo} ${nome}`);
        assert.deepEqual(disco.elencate.filter((p) => /\\rete$/iu.test(p)), [], `${guarda.name} ${dati.tipo} ${nome}`);
      }
    }
  }
});

test('full access: a short name that cannot be proved asks only where the home may be', SOLO_WINDOWS, () => {
  const diCasa = (comando, disco) => credenzialeDellaCasaLetta({ tipo: 'shell', comando, cartella: FUORI, home: CASA, discoCorti: discoFinto(disco) });
  assert.equal(diCasa('type DOCUME~1.TXT'), null, 'two hard links in a folder outside the home');
  assert.equal(diCasa('"C:\\PROGRA~1\\nodejs\\node.exe" -v', { illeggibili: ['C:'] }), null, 'the root of the disk cannot be listed');
  /* the home, by its long name, its short name, a link, a final dot: it still asks */
  for (const casa of [CASA, 'C:\\finta029\\CASACC~1', 'C:\\finta029\\ponte', `${CASA}.`]) {
    for (const nome of ['id_rsa', 'not-there']) assert.ok(diCasa(`type ${casa}\\SSH~1\\${nome}`, { illeggibili: ['C:\\finta029', CASA] }), `${casa} ${nome}`);
  }
  assert.equal(diCasa(`type ${CASA}\\NIENTE~1`), null, 'nothing there: no card');
  assert.ok(diCasa('type DOCUME~1.TXT', { ignote: [CASA] }), 'the home itself cannot be proved');
  /* outside full access nothing changes: not proved, it asks */
  assert.equal(motivoDaChiedere({ tipo: 'shell', comando: 'type DOCUME~1.TXT', cartella: FUORI, home: CASA, discoCorti: discoFinto() })?.classe, 'segreto');
});

test('full access keeps its rule: the short name of a home credential asks, a project secret does not', SOLO_WINDOWS, () => {
  const diCasa = (dati, disco = discoFinto()) => credenzialeDellaCasaLetta({ cartella: PROGETTO, home: CASA, discoCorti: disco, ...dati });
  assert.ok(diCasa({ tipo: 'leggi', percorso: `${CASA}\\.ssh\\id_rsa` }), 'the long name asks');
  assert.ok(diCasa({ tipo: 'leggi', percorso: `${CASA}\\SSH~1\\id_rsa` }));
  assert.ok(diCasa({ tipo: 'leggi', percorso: '..\\SSH~1\\id_rsa' }));
  assert.ok(diCasa({ tipo: 'shell', comando: `type ${CASA}\\SSH~1\\id_rsa` }));
  assert.equal(diCasa({ tipo: 'leggi', percorso: 'ENV~1' }), null);
  assert.equal(diCasa({ tipo: 'shell', comando: 'type ENV~1' }), null);
  assert.equal(chiede({ tipo: 'leggi', percorso: 'ENV~1', accessoPieno: true })?.classe, chiede({ tipo: 'leggi', percorso: '.env', accessoPieno: true })?.classe);
});

test('a search started from a short folder drops the secrets it finds there', SOLO_WINDOWS, () => {
  const memoria = {};
  const segreto = (p) => eUnFileSegreto(p, { cartella: PROGETTO, home: CASA, memoria, discoCorti: discoFinto() });
  assert.equal(segreto('SSH~1\\config'), segreto('.ssh\\config'));
  assert.equal(segreto('SSH~1\\config'), true);
  assert.equal(segreto('DOCUME~1.TXT'), false);
});

test('on a real disk: the short name that Windows gave to `.env` asks', SOLO_WINDOWS, (t) => {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-segreti-corti-')));
  try {
    const cartella = join(base, 'progetto');
    const home = join(base, 'casa');
    for (const d of [cartella, home, join(cartella, '.ssh')]) mkdirSync(d);
    writeFileSync(join(cartella, '.env'), 'A=1\n');
    writeFileSync(join(cartella, '.ssh', 'config'), 'Host a\n');
    writeFileSync(join(cartella, 'documento-molto-lungo.txt'), 'ok\n');
    try { lstatSync(join(cartella, 'ENV~1')); lstatSync(join(cartella, 'SSH~1')); } catch { t.skip('this disk does not create 8.3 short names'); return; }
    for (const tipo of ['leggi', 'elenca', 'scrivi', 'file_edit']) {
      for (const percorso of ['ENV~1', 'SSH~1/config']) assert.equal(motivoDaChiedere({ tipo, percorso, cartella, home })?.classe, 'segreto', `${tipo} ${percorso}`);
      assert.equal(motivoDaChiedere({ tipo, percorso: 'DOCUME~1.TXT', cartella, home }), null, tipo);
    }
    assert.equal(motivoDaChiedere({ tipo: 'shell', comando: 'type ENV~1', cartella, home })?.classe, 'segreto');
  } finally { rimuoviCartellaDiProva(base); }
});
