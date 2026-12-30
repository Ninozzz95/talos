import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, promises as fsp, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

import {
  caricaServerMcp,
  fidaServerMcp,
  McpRegistryError,
  serverMcpFidati,
  verificaTrustMcp,
} from '../src/mcp-registry.mjs';

// ⭐ Stesso principio di hook-registry.test.mjs: cartelle VERE su
// disco, nessun mock del filesystem per la logica base.
function cartellaVera() {
  return mkdtempSync(join(tmpdir(), 'talos-mcp-registry-'));
}

test('⭐⭐⭐ caricaServerMcp: nessun file .harness-ui-mcp.json — {server:[]}, mai un errore', async () => {
  const cartella = cartellaVera();
  try {
    const { server } = await caricaServerMcp({ cartella });
    assert.deepEqual(server, []);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐⭐ caricaServerMcp: un server valido, hash calcolato dalla dichiarazione VERA', async () => {
  const cartella = cartellaVera();
  try {
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({
      server: [{ id: 'filesystem', comando: 'npx', argomenti: ['-y', '@modelcontextprotocol/server-filesystem', '.'], allowlist: ['read_file'] }],
    }));
    const { server } = await caricaServerMcp({ cartella });
    assert.equal(server.length, 1);
    assert.equal(server[0].id, 'filesystem');
    assert.equal(server[0].comando, 'npx');
    assert.deepEqual(server[0].argomenti, ['-y', '@modelcontextprotocol/server-filesystem', '.']);
    assert.deepEqual(server[0].allowlist, ['read_file']);
    assert.equal(typeof server[0].hash, 'string');
    assert.equal(server[0].hash.length, 64, 'sha256 esadecimale');
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐ caricaServerMcp: "argomenti" assente diventa un array vuoto, mai undefined', async () => {
  const cartella = cartellaVera();
  try {
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({
      server: [{ id: 'minimo', comando: 'echo', allowlist: ['x'] }],
    }));
    const { server } = await caricaServerMcp({ cartella });
    assert.deepEqual(server[0].argomenti, []);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐ caricaServerMcp: due server con allowlist DIVERSA hanno hash DIVERSI — AL CONTRARIO, stessa dichiarazione stesso hash', async () => {
  const cartella = cartellaVera();
  try {
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({
      server: [
        { id: 'uno', comando: 'npx', argomenti: ['a'], allowlist: ['read_file'] },
        { id: 'due', comando: 'npx', argomenti: ['a'], allowlist: ['write_file'] },
        { id: 'tre', comando: 'npx', argomenti: ['a'], allowlist: ['read_file'] },
      ],
    }));
    const { server } = await caricaServerMcp({ cartella });
    assert.notEqual(server[0].hash, server[1].hash);
    assert.equal(server[0].hash, server[2].hash, 'stessa dichiarazione ⇒ stesso hash, indipendentemente dall\'id');
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔⛔⛔ AL CONTRARIO — caricaServerMcp: un JSON malformato è un McpRegistryError dichiarato, mai un server fantasma ignorato', async () => {
  const cartella = cartellaVera();
  try {
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), '{ non e json valido');
    await assert.rejects(
      caricaServerMcp({ cartella }),
      (e) => { assert.ok(e instanceof McpRegistryError); assert.equal(e.code, 'MCP_CONFIG_MALFORMED'); return true; },
    );
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔⛔ AL CONTRARIO — caricaServerMcp: "server" mancante o non-array è rifiutato', async () => {
  const cartella = cartellaVera();
  try {
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: 'non-un-array' }));
    await assert.rejects(
      caricaServerMcp({ cartella }),
      (e) => { assert.equal(e.code, 'MCP_CONFIG_MALFORMED'); return true; },
    );
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

/* 23/12/2026: a bad LOCAL entry is discarded alone, like a remote one: it used to throw and switch off every other connector */
const BUONA = { id: 'buona', comando: 'npx', argomenti: ['a'], allowlist: ['read_file'] };
const SBAGLIATE = [
  ['no comando', { id: 'x', allowlist: ['read_file'] }, 'x', /"comando"/],
  ['no allowlist: never a tool without a filter', { id: 'x', comando: 'npx' }, 'x', /allowlist/],
  ['empty allowlist', { id: 'x', comando: 'npx', allowlist: [] }, 'x', /allowlist/],
  ['argomenti not a list', { id: 'x', comando: 'npx', argomenti: 'non-un-array', allowlist: ['y'] }, 'x', /"argomenti"/],
  ['an id that is a path', { ...BUONA, id: '../x' }, '../x', /not a path/],
  ['no id', { comando: 'npx', allowlist: ['y'] }, 'server[1]', /missing "id"/],
  ['id not a text', { ...BUONA, id: 7 }, 'server[1]', /missing "id"/],
  ['not an object', null, 'server[1]', /missing "id"/],
];

test('⛔⛔⛔ caricaServerMcp: a bad local entry is discarded alone, with its reason and no fingerprint; the good ones stay and it is never trusted', async () => {
  for (const [nome, voce, id, motivo] of SBAGLIATE) {
    const cartella = cartellaVera(); const cartellaTrust = cartellaVera();
    try {
      writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [BUONA] }));
      const sola = await caricaServerMcp({ cartella });
      writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [BUONA, voce, { ...BUONA, id: 'altra' }] }));
      const { server, scartate } = await caricaServerMcp({ cartella });
      assert.deepEqual(server.map((s) => s.id), ['buona', 'altra'], nome);
      assert.equal(server[0].hash, sola.server[0].hash, `${nome}: the trust of the good one stays`);
      assert.deepEqual(scartate.map((s) => [s.id, s.scartata, 'hash' in s]), [[id, true, false]], nome);
      assert.match(scartate[0].errore, motivo, nome);
      for (const s of server) await fidaServerMcp({ cartellaTrust, serverId: s.id, hash: s.hash, cartella });
      assert.deepEqual((await serverMcpFidati({ cartella, cartellaTrust })).fidati.map((s) => s.id), ['buona', 'altra'], nome);
    } finally {
      rimuoviCartellaDiProva(cartella); rimuoviCartellaDiProva(cartellaTrust);
    }
  }
});

test('⛔⛔ caricaServerMcp: a local entry whose script cannot be read is discarded alone, with no fingerprint', async (t) => {
  const cartella = cartellaVera();
  try {
    writeFileSync(join(cartella, 'srv.cjs'), 'console.log(1)\n');
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [{ ...BUONA, id: 'x', comando: 'node', argomenti: ['srv.cjs'] }, BUONA] }));
    assert.deepEqual((await caricaServerMcp({ cartella })).server.map((s) => s.id), ['x', 'buona'], 'the script is readable');
    writeFileSync(join(cartella, 'srv.cjs'), 'console.log("changed")\n');
    const vera = fsp.readFile;
    t.mock.method(fsp, 'readFile', async (file, ...altro) => {
      if (String(file).endsWith('srv.cjs')) throw Object.assign(new Error('denied'), { code: 'EACCES' });
      return vera(file, ...altro);
    });
    const { server, scartate } = await caricaServerMcp({ cartella });
    assert.deepEqual([server.map((s) => s.id), scartate.map((s) => [s.id, 'hash' in s])], [['buona'], [['x', false]]]);
    assert.match(scartate[0].errore, /scripts it runs cannot be read \(EACCES\)/);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔⛔ caricaServerMcp: a repeated id belongs to the first entry, even a bad one; the second is discarded under the name of its place', async () => {
  const cartella = cartellaVera();
  const leggi = async (server) => { writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server })); return caricaServerMcp({ cartella }); };
  try {
    const due = await leggi([BUONA, { ...BUONA, comando: 'altro' }]);
    assert.deepEqual(due.server.map((s) => [s.id, s.comando]), [['buona', 'npx']]);
    assert.deepEqual(due.scartate.map((s) => [s.id, 'hash' in s]), [['server[1]', false]]);
    assert.match(due.scartate[0].errore, /repeats the id/);
    const primaRotta = await leggi([{ id: 'buona' }, BUONA]);
    assert.deepEqual([primaRotta.server, primaRotta.scartate.map((s) => s.id)], [[], ['buona', 'server[1]']], 'the second never starts in place of the first');
    /* the name of a place never covers a real id */
    const omonima = await leggi([{ comando: 'npx' }, { ...BUONA, id: 'server[0]' }]);
    assert.deepEqual([omonima.server.map((s) => s.id), omonima.scartate.map((s) => s.id)], [['server[0]'], ['server[0] (2)']]);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐⭐ verificaTrustMcp: nessun trust registrato — false, mai fidato per default', async () => {
  const cartellaTrust = cartellaVera();
  try {
    const fidato = await verificaTrustMcp({ cartellaTrust, serverId: 'filesystem', hash: 'abc123' });
    assert.equal(fidato, false);
  } finally {
    rimuoviCartellaDiProva(cartellaTrust);
  }
});

test('⭐⭐⭐ fidaServerMcp poi verificaTrustMcp: lo stesso hash torna VERAMENTE fidato', async () => {
  const cartellaTrust = cartellaVera();
  try {
    await fidaServerMcp({ cartellaTrust, serverId: 'filesystem', hash: 'abc123' });
    assert.equal(existsSync(join(cartellaTrust, 'filesystem.json')), true, 'il trust è scritto DAVVERO sul disco');
    const fidato = await verificaTrustMcp({ cartellaTrust, serverId: 'filesystem', hash: 'abc123' });
    assert.equal(fidato, true);
  } finally {
    rimuoviCartellaDiProva(cartellaTrust);
  }
});

test('⛔⛔⛔ AL CONTRARIO — un server fidato il cui CONTENUTO cambia (allowlist ampliata, hash diverso) torna automaticamente NON fidato', async () => {
  const cartellaTrust = cartellaVera();
  try {
    await fidaServerMcp({ cartellaTrust, serverId: 'filesystem', hash: 'hash-con-solo-read_file' });
    const fidatoConHashNuovo = await verificaTrustMcp({ cartellaTrust, serverId: 'filesystem', hash: 'hash-con-anche-write_file' });
    assert.equal(fidatoConHashNuovo, false, 'il trust è legato al CONTENUTO — allargare l\'allowlist deve chiedere una nuova fiducia esplicita');
  } finally {
    rimuoviCartellaDiProva(cartellaTrust);
  }
});

test('⛔⛔ AL CONTRARIO — un serverId con traversal ("..") è rifiutato, mai un percorso fuori dalla cartella di trust', async () => {
  const cartellaTrust = cartellaVera();
  try {
    await assert.rejects(
      fidaServerMcp({ cartellaTrust, serverId: '../fuori', hash: 'x' }),
      (e) => { assert.ok(e instanceof McpRegistryError); return true; },
    );
  } finally {
    rimuoviCartellaDiProva(cartellaTrust);
  }
});

test('⭐⭐⭐ serverMcpFidati: un server fidato finisce in "fidati", uno non fidato in "nonFidati"', async () => {
  const cartella = cartellaVera();
  const cartellaTrust = cartellaVera();
  try {
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({
      server: [
        { id: 'fidato', comando: 'npx', allowlist: ['read_file'] },
        { id: 'non-fidato', comando: 'npx', allowlist: ['write_file'] },
      ],
    }));
    const { server } = await caricaServerMcp({ cartella });
    await fidaServerMcp({ cartellaTrust, serverId: 'fidato', hash: server[0].hash, cartella });

    const { fidati, nonFidati } = await serverMcpFidati({ cartella, cartellaTrust });
    assert.deepEqual(fidati.map((s) => s.id), ['fidato']);
    assert.deepEqual(nonFidati.map((s) => s.id), ['non-fidato']);
  } finally {
    rimuoviCartellaDiProva(cartella);
    rimuoviCartellaDiProva(cartellaTrust);
  }
});

test('⛔⭐⭐ AL CONTRARIO — serverMcpFidati: zero server dichiarati — entrambi vuoti, mai un errore', async () => {
  const cartella = cartellaVera();
  const cartellaTrust = cartellaVera();
  try {
    const { fidati, nonFidati } = await serverMcpFidati({ cartella, cartellaTrust });
    assert.deepEqual(fidati, []);
    assert.deepEqual(nonFidati, []);
  } finally {
    rimuoviCartellaDiProva(cartella);
    rimuoviCartellaDiProva(cartellaTrust);
  }
});

test('⛔⛔ AL CONTRARIO — serverMcpFidati: un server dichiarato ma MAI fidato non compare in "fidati", nessun errore che blocca la sessione', async () => {
  const cartella = cartellaVera();
  const cartellaTrust = cartellaVera();
  try {
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({
      server: [{ id: 'mai-fidato', comando: 'npx', allowlist: ['read_file'] }],
    }));
    const { fidati, nonFidati } = await serverMcpFidati({ cartella, cartellaTrust });
    assert.deepEqual(fidati, []);
    assert.equal(nonFidati.length, 1);
  } finally {
    rimuoviCartellaDiProva(cartella);
    rimuoviCartellaDiProva(cartellaTrust);
  }
});
