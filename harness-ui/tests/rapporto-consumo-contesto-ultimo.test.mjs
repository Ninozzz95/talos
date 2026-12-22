// Cura 0.2.9 (giudice 19/12 18:40): la riga del consumo chiamava «contesto» la SOMMA di tutte le richieste (12 richieste Ollama
// da 12-15 mila token = «170 mila»), e «memoria riusata —» anche con `prompt_tokens_details.cached_tokens` dichiarato.
// Il contesto è l'ingresso dell'ULTIMA richiesta della sessione (Codex: `last_token_usage` contro `total_token_usage`).
import assert from 'node:assert/strict';
import test from 'node:test';
import { rapportoConsumo } from '../src/rapporto-consumo.mjs';

let seq = 0;
const consumo = (provider, usage) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++seq,
  value: { tipo: 'consumo-fornitore', provider, model: 'm', usage, costoDichiarato: null, esito: 'completato' } });
const ollama = (ingresso, letti, usciti) => consumo('ollama', { prompt_tokens: ingresso, completion_tokens: usciti, total_tokens: ingresso + usciti,
  prompt_tokens_details: { cached_tokens: letti } });

test('contesto: l ingresso dell ULTIMA richiesta, non la somma (dati della sessione di prova con Ollama)', () => {
  const r = rapportoConsumo([ollama(12_513, 12_206, 167), ollama(12_554, 12_206, 67), ollama(14_888, 12_300, 900), ollama(13_100, 12_900, 40)]);
  assert.equal(r.contesto.ultimo, 13_100);
  assert.equal(r.totali.ingresso, 12_513 + 12_554 + 14_888 + 13_100, 'la somma resta, per «in tutto»');
});

test('contesto: conta la sessione, mai l ultima richiesta di un sotto-agente; vuota = null', () => {
  const figli = [{ id: 'f1', eventi: [ollama(90_000, 0, 10)] }];
  assert.equal(rapportoConsumo([ollama(20_000, 0, 5), ollama(21_000, 19_000, 5)], { figli }).contesto.ultimo, 21_000);
  assert.equal(rapportoConsumo([]).contesto.ultimo, null);
});

test('memoria riusata dei motori locali: cached_tokens letto e il tasso locale dichiarato (il tasso a pagamento resta null)', () => {
  const r = rapportoConsumo([ollama(12_000, 0, 5), ollama(12_500, 12_000, 5)]);
  assert.equal(r.totali.cacheLetta, 12_000);
  assert.equal(r.tassoCache, null, 'il tasso dei consigli resta solo cloud');
  assert.equal(r.tassoCacheLocale, 12_000 / 24_500);
  // il motore locale di TALOS (llama-server) manda la stessa forma OpenAI: prima non era letta
  for (const provider of ['local', 'locale', 'locale-ospite']) {
    const l = rapportoConsumo([consumo(provider, { prompt_tokens: 8_000, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 6_000 } })]);
    assert.equal(l.totali.cacheLetta, 6_000, provider);
    assert.equal(l.tassoCacheLocale, 0.75, provider);
  }
  // senza dichiarazione: null, mai 0
  assert.equal(rapportoConsumo([consumo('local', { prompt_tokens: 8_000, completion_tokens: 3 })]).tassoCacheLocale, null);
});
