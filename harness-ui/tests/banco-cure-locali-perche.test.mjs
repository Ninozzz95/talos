import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

// The bench must say WHICH check failed, with the values it saw, never the prompt text.
const firma = 'e'.repeat(64);
const foto = { primaDelGiro: async () => {}, conMigrazione: async () => 'verificata' };

function finto({ a64 = {}, a96 = {}, risposta = {} } = {}) {
  return {
    status: () => ({}),
    stop: async () => {},
    start: async ({ contextLength }) => ({ windowTokens: contextLength, firmaMigrazione: firma,
      ...(contextLength === 65536 ? a64 : a96) }),
    request: async () => Response.json({
      choices: [{ finish_reason: risposta.finish ?? 'stop', message: { role: 'assistant', content: risposta.contenuto ?? 'READY' } }],
      timings: 'promptN' in risposta ? { prompt_n: risposta.promptN } : { prompt_n: 32000 } }),
  };
}

async function caduta(op) {
  const { provaCrescita } = await import('../scripts/banco-cure-locali.mjs');
  try {
    await provaCrescita({ sup: finto(op), cartella: 'x', modello: 'm.gguf', migra: false, foto, ora: () => 0 });
  } catch (e) { return e; }
  assert.fail('the probe should have failed');
}

test('BP-01 the long prefix says which of the four checks failed, with the value seen', async () => {
  const casi = [
    [{ finish: 'length' }, 'PREFIX_NOT_STOPPED', { finishReason: 'length' }],
    [{ contenuto: 'not ready' }, 'PREFIX_NOT_READY', { contenuto: 'not ready' }],
    [{ promptN: undefined }, 'PREFIX_NO_PROMPT_N', { promptN: null }],
    [{ promptN: 1.5 }, 'PREFIX_NO_PROMPT_N', { promptN: 1.5 }],
    [{ promptN: 15999 }, 'PREFIX_TOO_SHORT', { promptN: 15999 }],
  ];
  for (const [risposta, code, atteso] of casi) {
    const e = await caduta({ risposta });
    assert.equal(e.code, code, JSON.stringify(risposta));
    assert.match(e.message, /^Incomplete long prefix: /u);
    for (const [k, v] of Object.entries(atteso)) assert.deepEqual(e.dettaglio[k], v, code + ' ' + k);
    assert.ok(e.message.length <= 200, e.message);
  }
  const ok = await caduta({ risposta: { promptN: 16000 }, a96: { windowTokens: 1 } });
  assert.equal(ok.code, 'SLOT_96K_WINDOW', 'prompt_n at the threshold passes');
});

test('BP-02 the content is cut at 40 characters and the prompt never appears', async () => {
  const e = await caduta({ risposta: { contenuto: 'z'.repeat(500) } });
  assert.equal(e.code, 'PREFIX_NOT_READY');
  assert.equal(e.dettaglio.contenuto, 'z'.repeat(40));
  assert.doesNotMatch(JSON.stringify(e.dettaglio) + e.message, /archive key|note note/u);
});

test('BP-03 the 64K and 96K slots say which check failed', async () => {
  const casi = [
    [{ a64: { windowTokens: 32768 } }, 'SLOT_64K_WINDOW', /^64K slot unavailable: /u, { windowTokens: 32768, firmaPresente: true }],
    [{ a64: { firmaMigrazione: undefined } }, 'SLOT_64K_NO_SIGNATURE', /^64K slot unavailable: /u, { windowTokens: 65536, firmaPresente: false }],
    [{ a96: { windowTokens: 65536 } }, 'SLOT_96K_WINDOW', /^Incompatible 96K slot: /u, { windowTokens: 65536, firmaUguale: true }],
    [{ a96: { firmaMigrazione: 'f'.repeat(64) } }, 'SLOT_96K_SIGNATURE', /^Incompatible 96K slot: /u, { windowTokens: 98304, firmaUguale: false }],
  ];
  for (const [op, code, messaggio, atteso] of casi) {
    const e = await caduta(op);
    assert.equal(e.code, code);
    assert.match(e.message, messaggio);
    assert.deepEqual(e.dettaglio, atteso);
    assert.doesNotMatch(e.message, /e{64}|f{64}/u, 'no signature in the message');
  }
});

test('BP-04 the JSONL outcome row keeps errore and adds dettaglio', async t => {
  const { eseguiCura } = await import('../scripts/banco-cure-locali.mjs');
  const cartella = mkdtempSync(join(tmpdir(), 'banco-perche-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const righe = [];
  const ok = await eseguiCura({ cura: 3, crea: () => finto({ a64: { windowTokens: 32768 } }), modello: 'm', cartella,
    ora: () => 0, discoLibero: () => 1e12, ripetizioni: 3, scrivi: r => righe.push(r) });
  assert.equal(ok, false);
  const riga = righe.find(r => r.etichetta === 'crescita');
  for (const lato of [riga.rifatta, riga.ripristinata]) {
    assert.match(lato.errore, /^64K slot unavailable: /u);
    assert.equal(lato.codice, 'SLOT_64K_WINDOW');
    assert.deepEqual(lato.dettaglio, { windowTokens: 32768, firmaPresente: true });
  }
});
