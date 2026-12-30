/**
 * 0.2.10 (22/12/2026), security, line 116: the «yes for the session» is for the secret on the card. When the same command also reads another secret, a short name
 * or a wildcard, the yes is for that command only (`chiaveDelConsensoDi`), in the normal levels and in full access.
 * Every command is a STRING given to the rules: nothing is run, the home is made up and is not on the disk.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { chiaveDelConsensoDi, credenzialeDellaCasaLetta, motivoDaChiedere } from '../src/path-policy.mjs';

const RADICE = process.platform === 'win32' ? 'C:/finta116k' : '/finta116k';
const CASA = `${RADICE}/casa`;
const PROGETTO = `${RADICE}/progetto`;
const prima = { USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
process.env.USERPROFILE = CASA;
process.env.HOME = CASA;
test.after(() => { for (const [k, v] of Object.entries(prima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });

const chiaveDi = (giudica) => (comando) => {
  const carta = giudica({ tipo: 'shell', comando, cartella: PROGETTO, home: CASA });
  assert.ok(carta, `premise: it asks for ${comando}`);
  return chiaveDelConsensoDi(carta, 'shell', comando);
};
const normale = chiaveDi(motivoDaChiedere);
const piena = chiaveDi(credenzialeDellaCasaLetta);

test('premise: the home is the made-up one', () => assert.equal(homedir(), CASA));

test('the yes to `cat .env` is not worth for a command that reads another secret too', () => {
  const sola = normale('cat .env');
  assert.equal(typeof sola, 'string');
  for (const comando of ['cat .env id_rsa', 'cat .env a.txt+id_rsa', 'cat .env id_r""sa', 'cat .env ENV~2', 'cat .env *.txt', 'cat .env ../.env']) {
    const chiave = normale(comando);
    assert.match(chiave, /^lettura:segreto:sha256:[0-9a-f]{64}$/u, comando);
    assert.equal(normale(comando), chiave, `the same command keeps its key: ${comando}`);
  }
  // Not in the closed list of plain reads: no yes for the session at all, as before.
  for (const comando of ['cat .env @id_rsa', 'cat .env {a.txt,id_rsa}', 'cat .env $ALTRO']) assert.equal(normale(comando), null, comando);
});

test('a card with two names is about one file, and `../` reaches the same file only once', () => {
  const chiave = (percorso, comando) => chiaveDelConsensoDi({ classe: 'segreto', percorso }, 'shell', comando);
  for (const comando of ['cat link.txt', 'cat .env']) assert.equal(chiave('link.txt → .env', comando), 'lettura:segreto:link.txt → .env', comando);
  assert.match(chiave('link.txt → .env', 'cat link.txt id_rsa'), /sha256/u);
  assert.equal(chiave('.env', 'cd sub && cat ../.env'), 'lettura:segreto:.env');
  assert.match(chiave('.env', 'cd sub && cat ../.env ../../.env'), /sha256/u);
});

test('the yes to `cat .env` stays worth for the same secret, written alone or with harmless files', () => {
  const sola = normale('cat .env');
  for (const comando of ['cat .env', 'grep KEY .env', 'cat .env package.json', 'cat ".env"', 'cat .env id_rsa.pub', 'cat .env | grep KEY']) assert.equal(normale(comando), sola, comando);
});

test('full access: the same rule for the credentials of the home', () => {
  const sola = piena('cat ~/.npmrc');
  assert.equal(typeof sola, 'string');
  assert.equal(piena('grep registry ~/.npmrc'), sola);
  assert.equal(piena('cat ~/.npmrc package.json'), sola);
  for (const comando of ['cat ~/.npmrc ~/.netrc', 'cat ~/.npmrc @id_rsa']) assert.notEqual(piena(comando), sola, comando);
});
