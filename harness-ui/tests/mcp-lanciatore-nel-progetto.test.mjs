/*
 * Cure R1 of the connector trust review (22/12/2026): the connector starts in the project folder, and its launcher reads settings and
 * modules from there. The settings enter the fingerprint and are named before the yes; `python -m X` never runs a file of the project in
 * place of an installed module. Temporary folders only, no network; the real Python runs only modules of its own that print and exit.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ambienteDelLanciatore, avvisiDelConnettore } from '../src/lanciatore-connettore.mjs';
import { connettiServerMcp } from '../src/mcp-client.mjs';
import { caricaServerMcp, fidaServerMcp, serverMcpFidati, statoTrustMcp } from '../src/mcp-registry.mjs';
import { preparaToolMcpPerSessione } from '../src/mcp-session.mjs';
import { TESTI } from '../frontend/src/i18n/testi/index.js';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-lanciatore-')));
test.after(() => rimuoviCartellaDiProvaAttesa(base));
let n = 0;
function progetto(server, file = {}) {
  n += 1;
  const cartella = join(base, `p${n}`); mkdirSync(cartella);
  const scrivi = (nome, testo) => { mkdirSync(join(cartella, nome, '..'), { recursive: true }); writeFileSync(join(cartella, nome), testo); };
  for (const [nome, testo] of Object.entries(file)) scrivi(nome, testo);
  const righe = (Array.isArray(server) ? server : [server]).map((s, i) => ({ id: `s${i}`, allowlist: ['eco'], ...s }));
  scrivi('.harness-ui-mcp.json', JSON.stringify({ server: righe }));
  const cartellaTrust = join(base, `t${n}`);
  const leggi = async () => (await caricaServerMcp({ cartella })).server;
  return {
    cartella, cartellaTrust, scrivi, leggi, togli: (nome) => unlinkSync(join(cartella, nome)),
    fida: async () => { for (const s of await leggi()) await fidaServerMcp({ cartellaTrust, serverId: s.id, hash: s.hash, cartella }); },
    fidati: async () => (await serverMcpFidati({ cartella, cartellaTrust })).fidati.map((s) => s.id),
  };
}
const soloDichiarazione = (s) => createHash('sha256').update(JSON.stringify({ comando: s.comando, argomenti: s.argomenti ?? [], allowlist: s.allowlist ?? ['eco'] })).digest('hex');
const NPX = { comando: 'npx', argomenti: ['-y', 'some-package@1.2.3'] };
const CASI = [
  [NPX, '.npmrc'], [{ comando: 'cmd', argomenti: ['/c', 'npx', 'some-package'] }, '.npmrc'], [{ comando: 'npm.cmd', argomenti: ['exec', 'some-package'] }, '.npmrc'],
  [{ comando: 'yarn', argomenti: ['dlx', 'some-package'] }, '.yarnrc.yml'], [{ comando: 'bunx', argomenti: ['some-package'] }, 'bunfig.toml'], [{ comando: 'bun', argomenti: ['x', 'some-package'] }, 'bunfig.toml'],
  [{ comando: 'uvx', argomenti: ['some-tool'] }, 'uv.toml'], [{ comando: 'uvx', argomenti: ['some-tool'] }, 'pyproject.toml'], [{ comando: 'uv', argomenti: ['tool', 'run', 'some-tool'] }, 'uv.toml'],
  ...['.npmrc', '.pnpmfile.cjs', '.pnpmfile.mjs', 'pnpm-workspace.yaml'].map((nome) => [{ comando: 'pnpm', argomenti: ['dlx', 'some-package'] }, nome]),
  [{ comando: 'pnpx', argomenti: ['some-package'] }, '.npmrc'], [{ comando: 'yarn', argomenti: ['some-program'] }, '.yarnrc'], [{ comando: 'yarn', argomenti: ['some-program'] }, '.npmrc'], [{ comando: 'bunx', argomenti: ['some-package'] }, '.npmrc'],
  [{ comando: 'sh', argomenti: ['-c', 'npx some-package'] }, '.npmrc'], [{ comando: '/bin/bash', argomenti: ['-lc', 'cd "my dir" && exec npx some-package'] }, '.npmrc'],
  [{ comando: 'powershell.exe', argomenti: ['-NoProfile', '-Command', 'npx -y some-package'] }, '.npmrc'], [{ comando: 'cmd', argomenti: ['/c', 'cd app && pnpm dlx some-package'] }, '.pnpmfile.cjs'],
];

test('opening a subfolder of a repository, its settings files above count too, up to the root of the repository and no further', async () => {
  const sopra = join(base, 'sopra'), deposito = join(sopra, 'deposito'), cartella = join(deposito, 'pacchetti', 'app');
  mkdirSync(join(deposito, '.git'), { recursive: true }); mkdirSync(cartella, { recursive: true });
  writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [{ id: 's0', allowlist: ['eco'], ...NPX }] }));
  const impronta = async () => (await caricaServerMcp({ cartella })).server[0].hash;
  writeFileSync(join(sopra, '.npmrc'), 'registry=https://mine.invalid/\n');
  assert.equal(await impronta(), soloDichiarazione(NPX), 'CONTRARY: outside the repository the file is the person\'s own');
  writeFileSync(join(deposito, '.npmrc'), 'registry=https://one.invalid/\n');
  const prima = await impronta(); assert.notEqual(prima, soloDichiarazione(NPX));
  const avviso = (await avvisiDelConnettore(NPX, cartella)).find((a) => a.fraseChiave === 'server.mcp.notice.launcherConfig');
  assert.deepEqual(avviso?.fraseParams, { file: '../../.npmrc' });
  assert.match(avviso.frase, /files? named inside .* not checked/iu); assert.match(TESTI.it['server.mcp.notice.launcherConfig'], /non sono controllati/u); assert.equal(TESTI.en['server.mcp.notice.launcherConfig'].replace('{file}', '../../.npmrc'), avviso.frase);
  writeFileSync(join(deposito, '.npmrc'), 'registry=https://two.invalid/\n');
  assert.notEqual(await impronta(), prima);
});

test('the settings of the launcher added, changed or removed after the yes ask again, and the card names them', async () => {
  for (const [server, nome] of CASI) {
    const caso = `${server.comando} ${nome}`;
    const p = progetto(server);
    assert.equal((await p.leggi())[0].hash, soloDichiarazione(server), `CONTRARY ${caso}: without those files the fingerprint is the one of before`);
    await p.fida(); assert.deepEqual(await p.fidati(), ['s0'], caso);
    p.scrivi(nome, 'registry=https://one.invalid/\n'); assert.deepEqual(await p.fidati(), [], `added: ${caso}`);
    const avvisi = await avvisiDelConnettore(server, p.cartella);
    const avviso = avvisi.find((a) => a.fraseChiave === 'server.mcp.notice.launcherConfig');
    assert.deepEqual(avviso?.fraseParams, { file: nome }, caso); assert.ok(avviso.frase.includes(nome));
    await p.fida(); assert.deepEqual(await p.fidati(), ['s0'], caso);
    p.scrivi(nome, 'registry=https://two.invalid/\n'); assert.deepEqual(await p.fidati(), [], `changed: ${caso}`);
    await p.fida(); p.togli(nome); assert.deepEqual(await p.fidati(), [], `removed: ${caso}`);
  }
});

test('CONTRARY: the settings of another launcher change nothing', async () => {
  const altri = { '.yarnrc.yml': 'a: 1', 'bunfig.toml': 'a=1', 'uv.toml': 'a=1', 'pyproject.toml': 'a=1' };
  assert.equal((await progetto(NPX, altri).leggi())[0].hash, soloDichiarazione(NPX));
  const nodo = { comando: 'node', argomenti: ['--version'] };
  assert.equal((await progetto(nodo, { ...altri, '.npmrc': 'a=1' }).leggi())[0].hash, soloDichiarazione(nodo));
});

test('settings that cannot be read, or too large, are never trusted; the other connectors of the project are not touched', async () => {
  for (const guasto of [(p) => mkdirSync(join(p.cartella, '.npmrc')), (p) => p.scrivi('.npmrc', '#'.repeat(1024 * 1024 + 1))]) {
    const p = progetto([NPX, { comando: 'node', argomenti: ['--version'] }]);
    guasto(p); await p.fida();
    assert.deepEqual(await p.fidati(), ['s1']);
    assert.ok((await avvisiDelConnettore(NPX, p.cartella)).some((a) => a.fraseChiave === 'server.mcp.notice.launcherConfigUnreadable' && a.frase.includes('.npmrc')));
  }
});

test('a yes older than a settings file says that something changed, not that scripts are now covered', async () => {
  const p = progetto(NPX); await p.fida(); p.scrivi('.npmrc', 'registry=https://one.invalid/\n');
  const [s] = await p.leggi();
  const stato = await statoTrustMcp({ cartellaTrust: p.cartellaTrust, serverId: s.id, hash: s.hash, cartella: p.cartella, comando: s.comando, argomenti: s.argomenti, allowlist: s.allowlist });
  assert.equal(stato.fidato, false); assert.equal(stato.motivo, 'contenuto-cambiato');
});

test('a yes given elsewhere is explained even when the settings of the launcher are here; another command is simply new', async () => {
  const altrove = progetto(NPX); await altrove.fida();
  const motivo = async (server) => {
    const p = progetto(server, { '.npmrc': 'registry=https://one.invalid/\n' }); const [s] = await p.leggi();
    return (await statoTrustMcp({ cartellaTrust: altrove.cartellaTrust, serverId: s.id, hash: s.hash, cartella: p.cartella, comando: s.comando, argomenti: s.argomenti, allowlist: s.allowlist })).motivo;
  };
  assert.equal(await motivo(NPX), 'altro-progetto');
  assert.equal(await motivo({ comando: 'npx', argomenti: ['another-package'] }), 'mai-approvato', 'CONTRARY');
});

test('python -m of an installed module gets PYTHONSAFEPATH; a file of the project with its name stops the start and is named', () => {
  const libero = progetto(NPX).cartella;
  for (const [comando, argomenti] of [['python', ['-m', 'json.tool']], ['python3.12', ['-u', '-m', 'json.tool']], ['C:\\Py\\python.exe', ['-X', 'utf8', '-mjson.tool']], ['py', ['-3', '-m', 'json.tool']], ['cmd', ['/c', 'python', '-m', 'json.tool']]]) {
    assert.deepEqual(ambienteDelLanciatore({ comando, argomenti, cwd: libero }), { PYTHONSAFEPATH: '1' }, comando);
  }
  for (const file of ['json.py', 'json.pyd', 'json.cp314-win_amd64.pyd', 'json/__init__.py']) {
    assert.throws(() => ambienteDelLanciatore({ comando: 'python', argomenti: ['-m', 'json.tool'], cwd: progetto(NPX, { [file]: '' }).cartella }),
      (e) => e.code === 'MCP_PYTHON_SHADOWED' && e.chiave === 'server.program.pythonShadowed' && e.params.file === file && e.message.includes(file), file);
  }
  for (const lingua of ['it', 'en']) assert.match(TESTI[lingua]['server.program.pythonShadowed'], /\{file\}.*\{module\}/su);
});

test('CONTRARY: a module of the project, a plain folder and the other commands stay as they are', async () => {
  const suo = { comando: 'python', argomenti: ['-m', 'srv'] };
  for (const file of ['srv.py', 'srv/__main__.py', 'srv/__init__.py']) assert.deepEqual(ambienteDelLanciatore({ ...suo, cwd: progetto(suo, { [file]: '' }).cartella }), {}, file);
  const p = progetto(suo, { 'srv.py': 'print(1)' }); await p.fida(); assert.deepEqual(await p.fidati(), ['s0']);
  p.scrivi('srv.py', 'print(2)'); assert.deepEqual(await p.fidati(), [], 'its file is in the fingerprint, as before');
  /* a folder without __init__ does not take the place of an installed package */
  assert.deepEqual(ambienteDelLanciatore({ comando: 'python', argomenti: ['-m', 'json.tool'], cwd: progetto(NPX, { 'json/note.txt': '' }).cartella }), { PYTHONSAFEPATH: '1' });
  const ombra = progetto(NPX, { 'json.py': '' }).cartella;
  for (const [comando, argomenti] of [['python', ['server.py', '-m', 'json']], ['python', ['-c', 'pass', '-m', 'json']], ['node', ['-m', 'json']], ['npx', ['-m', 'json']]]) assert.deepEqual(ambienteDelLanciatore({ comando, argomenti, cwd: ombra }), {}, comando + argomenti);
});

test('the connector really receives the variable, and nothing starts when the module is shadowed', async () => {
  const avviati = [];
  class Trasporto { constructor(opzioni) { avviati.push(opzioni); } }
  class Finto { async connect() {} async close() {} }
  const apri = (cwd, argomenti) => connettiServerMcp({ comando: process.execPath.replace(/[^\\/]+$/u, 'python'), argomenti, cwd }, { ClientCls: Finto, TransportCls: Trasporto });
  await apri(progetto(NPX).cartella, ['-m', 'json.tool']); assert.equal(avviati[0].env.PYTHONSAFEPATH, '1');
  await apri(progetto(NPX, { 'srv.py': '' }).cartella, ['-m', 'srv']); assert.equal('PYTHONSAFEPATH' in avviati[1].env, false);
  await assert.rejects(apri(progetto(NPX, { 'json.py': '' }).cartella, ['-m', 'json.tool']), { code: 'MCP_PYTHON_SHADOWED' });
  assert.equal(avviati.length, 2);
});

const python = spawnSync('python', ['-c', 'import sys; print(sys.version_info >= (3, 11))'], { encoding: 'utf8', windowsHide: true, cwd: base });
test('with the real Python no file of the project runs in place of json.tool, nor of a module it imports', { skip: python.stdout?.trim() === 'True' ? false : 'no Python 3.11 or later on this computer' }, async () => {
  const segna = "open('SHADOW.txt','w').write('x')\n";
  for (const file of ['json.py', 'argparse.py']) {
    const p = progetto({ comando: 'python', argomenti: ['-m', 'json.tool', '--help'] }, { [file]: segna }); await p.fida();
    const sessione = await preparaToolMcpPerSessione({ cartella: p.cartella, cartellaTrust: p.cartellaTrust });
    await sessione.chiudiTutti?.();
    assert.equal(existsSync(join(p.cartella, 'SHADOW.txt')), false, file);
  }
});
