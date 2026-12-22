/*
 * ⭐ G1 A1-nucleo (13/12/2026) — il catalogo degli agenti abilitati: TALOS, i locali, i cloud abilitati; mai gli esterni ACP; niente
 *   cloud con l'interruttore dell'amministratore spento (prova 9 del progetto G1 §5); un agente spento ⇒ rifiuto con l'elenco (prova 1).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { costruisciCatalogoAgenti, idDegliAgenti, risolviAgenteChiesto, tipoAgente, AGENTE_TALOS, MASSIMO_AGENTI } from '../src/catalogo-agenti.mjs';

const MODELLI = ['z-ai/glm-5.3-flash', 'chatgpt:gpt-5.5', 'deepseek:deepseek-v4', 'lmstudio:gemma-4', 'ollama:qwen3', 'local:qwen3-4b', 'esterno:claude-code', 'ollama-cloud:kimi-k3'];

test('G1-CAT-01 — TALOS first, then locals (home engine first; inside a rank by id, cure 029), then direct cloud providers, then OpenRouter; ACP externals never', () => {
  const catalogo = costruisciCatalogoAgenti({ modelli: MODELLI, chiaveOpenrouter: true });
  assert.deepEqual(idDegliAgenti(catalogo), ['talos', 'local:qwen3-4b', 'lmstudio:gemma-4', 'ollama:qwen3', 'chatgpt:gpt-5.5', 'deepseek:deepseek-v4', 'ollama-cloud:kimi-k3', 'z-ai/glm-5.3-flash']);
  assert.deepEqual(catalogo.map((v) => v.tipo), ['talos', 'locale', 'locale', 'locale', 'cloud', 'cloud', 'cloud', 'cloud']);
  assert.equal(catalogo.find((v) => v.id === 'ollama:qwen3').etichetta, 'Ollama Local');
  assert.equal(catalogo.find((v) => v.id === 'z-ai/glm-5.3-flash').etichetta, 'OpenRouter');
  assert.equal(tipoAgente('esterno:claude-code'), null, 'ACP externals are not in this lot');
  assert.equal(tipoAgente('ollama-cloud:kimi-k3'), 'cloud', 'Ollama Cloud is cloud, whatever its name says');
  assert.equal(tipoAgente(''), null);
  assert.equal(tipoAgente(42), null);
});

test('G1-9 — local session, cloud switched off by the administrator ⇒ no cloud agent in the enum', () => {
  const catalogo = costruisciCatalogoAgenti({ modelli: MODELLI, cloudSpento: true, modelloTalos: 'local:qwen3-4b' });
  assert.deepEqual(idDegliAgenti(catalogo), ['talos', 'local:qwen3-4b', 'lmstudio:gemma-4', 'ollama:qwen3']);
  assert.ok(catalogo.every((v) => v.tipo !== 'cloud'));
  assert.equal(catalogo[0].esegueIn, 'locale', 'TALOS itself runs on the local engine here');
});

test('G1-CAT-02 — unknown list (null), garbage and duplicates: TALOS alone, never an invented agent; the enum has a cap', () => {
  assert.deepEqual(idDegliAgenti(costruisciCatalogoAgenti({ modelli: null })), [AGENTE_TALOS]);
  assert.deepEqual(idDegliAgenti(costruisciCatalogoAgenti()), [AGENTE_TALOS]);
  assert.deepEqual(idDegliAgenti(costruisciCatalogoAgenti({ modelli: [null, 3, '', 'talos', 'ollama:a', 'ollama:a'] })), ['talos', 'ollama:a']);
  const tanti = Array.from({ length: 300 }, (_, i) => `vendor/model-${i}`);
  const lungo = costruisciCatalogoAgenti({ modelli: [...tanti, 'local:casa'], chiaveOpenrouter: true });
  assert.equal(lungo.length, MASSIMO_AGENTI);
  assert.equal(lungo[1].id, 'local:casa', 'the cap never drops the home engine behind OpenRouter');
  assert.equal(costruisciCatalogoAgenti({ modelli: tanti, massimo: 3, chiaveOpenrouter: true }).length, 3);
});

test('G1-1a — a disabled agent is refused with the list of the enabled ones', () => {
  const catalogo = costruisciCatalogoAgenti({ modelli: ['ollama:qwen3', 'chatgpt:gpt-5.5'] });
  const no = risolviAgenteChiesto(catalogo, 'claude-code');
  assert.equal(no.ok, false);
  assert.equal(no.codice, 'DELEGATION_AGENT_OFF');
  assert.equal(no.ritentabile, false);
  assert.match(no.motivo, /"claude-code" is not enabled/u);
  assert.match(no.motivo, /Enabled agents: talos, ollama:qwen3, chatgpt:gpt-5\.5\./u);
  assert.equal(risolviAgenteChiesto(catalogo, '').codice, 'DELEGATION_AGENT_INVALID');
  assert.equal(risolviAgenteChiesto(catalogo, { comando: 'claude' }).codice, 'DELEGATION_AGENT_INVALID');
  assert.deepEqual(risolviAgenteChiesto(catalogo, 'ollama:qwen3'), { ok: true, agente: { id: 'ollama:qwen3', tipo: 'locale', etichetta: 'Ollama Local' } });
  assert.deepEqual(risolviAgenteChiesto(catalogo, 'talos'), { ok: true, agente: { id: 'talos', tipo: 'talos', etichetta: 'TALOS' } });
});

/* Cura G1 A1 (13/12/2026 sera): senza la chiave di OpenRouter nessun agente OpenRouter si offre. L'elenco dei modelli utilizzabili porta
   i modelli gratuiti di OpenRouter anche senza chiave (sonda del revisore: 3 cloud offerti, figlia fermata con PROVIDER_KEY_MISSING). */
test('G1-KEY — without the OpenRouter key no OpenRouter agent is offered; with it they are; other cloud providers are not touched', () => {
  const senza = costruisciCatalogoAgenti({ modelli: MODELLI });
  assert.deepEqual(idDegliAgenti(senza), ['talos', 'local:qwen3-4b', 'lmstudio:gemma-4', 'ollama:qwen3', 'chatgpt:gpt-5.5', 'deepseek:deepseek-v4', 'ollama-cloud:kimi-k3']);
  for (const valore of [false, undefined, null, 'k', 1]) {
    assert.ok(!idDegliAgenti(costruisciCatalogoAgenti({ modelli: MODELLI, chiaveOpenrouter: valore })).includes('z-ai/glm-5.3-flash'), String(valore));
  }
  const conChiave = costruisciCatalogoAgenti({ modelli: MODELLI, chiaveOpenrouter: true });
  assert.ok(idDegliAgenti(conChiave).includes('z-ai/glm-5.3-flash'));
  assert.equal(risolviAgenteChiesto(senza, 'z-ai/glm-5.3-flash').codice, 'DELEGATION_AGENT_OFF');
  assert.equal(risolviAgenteChiesto(conChiave, 'z-ai/glm-5.3-flash').ok, true);
  assert.equal(idDegliAgenti(costruisciCatalogoAgenti({ modelli: MODELLI, chiaveOpenrouter: true, cloudSpento: true })).includes('z-ai/glm-5.3-flash'), false,
    'the administrator switch still wins over the key');
});

test('G1-CHAT — the server no longer writes a fixed Italian sentence: the chat line is data, drawn by the interface (G1 A2a)', async () => {
  const modulo = await import('../src/catalogo-agenti.mjs');
  assert.equal(modulo.rigaAgenteInCloud, undefined);
});
