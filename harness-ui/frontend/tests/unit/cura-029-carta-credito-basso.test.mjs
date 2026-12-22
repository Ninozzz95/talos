/*
 * CURA-029 (LISTA riga 84): il 402 «in volo» di OpenRouter arrivato senza altre richieste di TALOS aperte verso lo stesso
 *   fornitore è credito che non basta, non budget occupato. Il server manda lo stesso codice PROVIDER_BUDGET_OCCUPIED con una
 *   frase diversa; la carta dice «credito troppo basso», dove aggiungerlo (Settings, Credits sul sito di OpenRouter, nessun
 *   collegamento inventato) o di scegliere un modello più economico. Nelle due lingue, senza nomi tecnici a schermo.
 *   AL CONTRARIO: con la frase del budget occupato la carta resta quella di prima.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { messaggioDelKernelNellaLingua, spiegaErrore, vestizioneErrore } from '../../src/components/errori.js';
import { impostaLingua } from '../../src/components/lingua.js';

const FRASE_EN = 'Your OpenRouter credit is too low for this request: add credit on the OpenRouter site, under Settings, Credits, or choose a cheaper model.';
const FRASE_IT = 'Il credito OpenRouter è troppo basso per questa richiesta: aggiungi credito sul sito di OpenRouter, in Settings, Credits, oppure scegli un modello più economico.';
const inInglese = (f) => { impostaLingua('en'); try { return f(); } finally { impostaLingua('it'); } };
const aSchermo = (s) => `${s.cosa} ${s.perche} ${s.rimedi.join(' ')}`;

test('CURA029-CARTA: la frase del credito basso apre la carta del credito, in italiano', () => {
  for (const frase of [FRASE_EN, FRASE_IT]) {
    const s = spiegaErrore(frase, 'PROVIDER_BUDGET_OCCUPIED');
    assert.equal(s.id, 'credito-basso');
    assert.equal(s.famiglia, 'limite-fornitore');
    assert.equal(vestizioneErrore(s).tono, 'warning');
    assert.match(s.cosa, /credito OpenRouter è troppo basso/u);
    assert.equal(s.rimedi.length, 2);
    assert.match(s.rimedi[0], /sito di OpenRouter, in Settings, Credits/u);
    assert.match(s.rimedi[1], /modello più economico/u);
    assert.doesNotMatch(aSchermo(s), /PROVIDER_|https?:|budget|\[/u, 'niente nomi tecnici né collegamenti a schermo');
    assert.match(s.tecnico, /PROVIDER_BUDGET_OCCUPIED/u, 'il codice resta nel grezzo');
  }
});

test('CURA029-CARTA EN: la stessa carta in inglese', () => {
  const s = inInglese(() => spiegaErrore(FRASE_EN, 'PROVIDER_BUDGET_OCCUPIED'));
  assert.equal(s.id, 'credito-basso');
  assert.match(s.cosa, /OpenRouter credit is too low/u);
  assert.match(s.rimedi[0], /OpenRouter site, under Settings, Credits/u);
  assert.match(s.rimedi[1], /cheaper model/u);
  assert.doesNotMatch(aSchermo(s), /PROVIDER_|https?:|budget|\[/u);
});

test('CURA029-CARTA KERNEL: la frase del server si legge nella lingua della persona', () => {
  assert.equal(messaggioDelKernelNellaLingua(FRASE_EN), FRASE_IT);
  assert.equal(inInglese(() => messaggioDelKernelNellaLingua(FRASE_IT)), FRASE_EN);
});

test('CURA029-CARTA AL CONTRARIO: la frase del budget occupato e un codice diverso restano come prima', () => {
  assert.equal(spiegaErrore('The budget is temporarily taken by requests in progress or just finished.', 'PROVIDER_BUDGET_OCCUPIED').id, 'budget-occupato');
  assert.equal(spiegaErrore('', 'PROVIDER_BUDGET_OCCUPIED').id, 'budget-occupato');
  assert.notEqual(spiegaErrore(FRASE_EN, 'PROVIDER_CREDIT_LIMIT').id, 'credito-basso');
});
