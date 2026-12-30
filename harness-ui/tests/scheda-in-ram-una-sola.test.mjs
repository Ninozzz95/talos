/* VELOCITA V1 (owner line 309, 21/12/2026): one engine slot, more conversations. Fake engine, real adapter, real snapshots driver. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { creaFotoConversazioni } from '../src/foto-conversazioni.mjs';
import { creaSchedaInRam, testoDellaRichiesta } from '../src/scheda-in-ram.mjs';
import { banco, misura } from './aiuto/motore-finto-una-scheda.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const conBanco = async (opzioni, lavoro) => { const b = await banco(opzioni); try { await lavoro(b); } finally { await b.chiudi(); } };
const due = async (b) => { for (const c of ['A', 'B']) { await b.passo(c, 12000); await b.fine(c); } };

test('SR-1 tokens read again: alternating conversations keep their turn, the other cases do not get worse', async () => {
  const m = await misura();
  assert.ok(m.twoChats < 25_000, `two chats ${m.twoChats} (was 60960)`);
  assert.ok(m.parentAndSubAgent < 22_000, `parent and sub-agent ${m.parentAndSubAgent} (was 28207)`);
  assert.ok(m.firstTurnAgainstSavedChat < 5_000, `unsaved first turn ${m.firstTurnAgainstSavedChat} (was 14238)`);
  assert.ok(m.shortChatsBigSharedPrefix <= 10_700, `short chats ${m.shortChatsBigSharedPrefix} (was 10580)`);
  assert.equal(m.smallRamCache, 60_960, 'a RAM cache too small for one state: exactly as before');
  assert.equal(m.oneChat, 10_010, 'one conversation alone: exactly as before');
});

test('SR-2 back in the middle of a turn: the newer state in RAM, not the old snapshot', () => conBanco({}, async (b) => {
  await due(b);
  for (let i = 0; i < 3; i++) await b.passo('A');
  await b.passo('B');
  assert.ok(await b.passo('A') < 2_200, 'only the new part is read');
  assert.equal(b.esiti.at(-1), 'A:nella-ram-del-motore');
}));

test('SR-3 the engine process changed: its RAM is gone, the snapshot comes back', () => conBanco({}, async (b) => {
  await due(b);
  await b.passo('A'); await b.passo('B');
  const stato = b.motore.status();
  b.motore.status = () => ({ ...stato, processo: 2 });
  await b.passo('A');
  assert.equal(b.esiti.at(-1), 'A:rimessa');
}));

test('SR-4 the yield fails: the snapshot is restored as before and nothing breaks', () => conBanco({}, async (b) => {
  await due(b);
  const vera = b.motore.request;
  b.motore.request = async function (p, o) { return p === '/completion' ? new Response('no', { status: 500 }) : vera.call(this, p, o); };
  await b.passo('A'); await b.passo('B'); await b.passo('A');
  assert.equal(b.esiti.at(-1), 'A:rimessa', 'A was not kept: its snapshot');
}));

test('SR-5 the order at the engine: yield, restore, then the message; a saved state is not yielded again', () => conBanco({}, async (b) => {
  await due(b);
  await b.passo('A');
  const nuove = async (chi) => { const n = b.motore.chiamate.length; await b.passo(chi); return b.motore.chiamate.slice(n).map((p) => p.replace(/^.*action=/u, '')); };
  assert.deepEqual((await nuove('B')).slice(0, 2), ['/completion', 'restore'], 'A was newer than its snapshot');
  await b.fine('B');
  assert.ok(!(await nuove('A')).includes('/completion'), 'B is on the disk already');
}));

test('SR-6 a deleted conversation leaves nothing behind', () => conBanco({}, async (b) => {
  await due(b);
  await b.passo('A'); await b.passo('B');
  await b.conversazioni.dimentica('A');
  await b.passo('A');
  assert.equal(b.esiti.at(-1), 'A:assente');
  await b.conversazioni.dimentica('A'); // now it is the one on the slot
  const n = b.motore.chiamate.length;
  await b.fine('B');
  await b.passo('C'); await b.fine('C'); await b.passo('D'); await b.conversazioni.dimentica('D'); await b.passo('C');
  assert.equal(b.esiti.at(-1), 'C:rimessa');
  assert.ok(!b.motore.chiamate.slice(n).includes('/completion'), 'nobody asks the engine to keep a deleted conversation');
}));

test('SR-7 many conversations: when the RAM would be full the oldest goes back to its snapshot', () => conBanco({ tettoRam: 40_000 }, async (b) => {
  const chi = ['A', 'B', 'C', 'D', 'E'];
  for (const c of chi) { await b.passo(c, 12000); await b.fine(c); }
  for (const c of chi) await b.passo(c);
  await b.passo('A');
  assert.equal(b.esiti.at(-1), 'A:rimessa');
}));

test('SR-8 without the text of the request the driver never picks RAM and never yields', async () => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-senza-testo-'));
  try {
    let ceduta = 0;
    const f = await creaFotoConversazioni({ cartella, avvisa: () => {}, identita: async () => null,
      motore: { stato: () => ({ state: 'ready', fotoAttive: true, processo: 1, modelId: 'm' }), slot: async () => ({}), cedi: async () => { ceduta++; } } });
    for (const c of ['A', 'B', 'A']) assert.equal((await f.primaDelGiro(c, { modello: 'm' })).esito, 'assente');
    assert.equal(ceduta, 0);
  } finally { await rimuoviCartellaDiProva(cartella); }
});

const testo = (...righe) => testoDellaRichiesta({ tools: [{ n: 1 }], messages: righe.map((r) => ({ role: 'user', content: r })) });
const foto = { bytes: 1024 * 1000, chiave: '1000' };
test('SR-9 the rules one by one: idle engine, rewritten history, state that shared too much', () => {
  let ora = 0;
  const nuova = () => { const r = creaSchedaInRam({ adesso: () => ora }); r.occupa('A', testo('a'.repeat(20_000))); return r; };
  const seguito = testo('a'.repeat(20_000), 'more');
  let r = nuova(); r.occupa('B', testo('b'.repeat(20_000)));
  assert.equal(r.meglioDellaFoto('A', seguito, foto), true, 'the plain case');
  assert.equal(r.meglioDellaFoto('A', testo('z'.repeat(20_000)), foto), false, 'rewritten history');
  assert.equal(r.meglioDellaFoto('A', seguito, { bytes: null, chiave: null }), false, 'unknown weight');
  assert.equal(r.meglioDellaFoto('A', seguito, { bytes: 8e9, chiave: '1000' }), false, 'too heavy for the RAM cache');
  ora += 11 * 60_000;
  assert.equal(r.meglioDellaFoto('A', seguito, foto), false, 'the engine may have slept');
  r = nuova(); r.occupa('B', testo(`${'a'.repeat(15_000)}b`));
  assert.equal(r.meglioDellaFoto('A', seguito, foto), false, 'the engine cut A on the slot instead of keeping it');
  r.occupa('C', testo('c'.repeat(20_000)));
  assert.equal(r.meglioDellaFoto('A', seguito, foto), false, 'still lost when an unrelated chat comes after');
  r = nuova(); r.occupa(null, null);
  assert.equal(r.meglioDellaFoto('A', seguito, foto), false, 'an unknown request took the slot');
});

test('SR-10 wiring: the server passes the text and the yield; no slot number and no new engine flag', () => {
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(server, /cedi: \(segnale\) => cediScheda\(supervisoreLocale, segnale\)/u);
  assert.match(server, /primaDelGiro\(sessione, \{ modello, richiesta: corpo, segnale: signal \}\)/u);
  for (const f of ['llama-server-supervisor.mjs', 'llama-router-supervisor.mjs']) {
    assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /'--cache-ram'|'cache-ram'/u, `${f}: the cap goes by environment (RC-2), an older engine dies on an unknown flag`);
  }
});
