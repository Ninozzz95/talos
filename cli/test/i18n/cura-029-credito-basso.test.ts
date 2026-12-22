import assert from 'node:assert/strict';
import test from 'node:test';
import {describeError} from '../../src/i18n/error-view.ts';

/* CURA-029 (LISTA 0.2.8 riga 84, allineamento del 16/12): the shared kernel now tells a single request refused for low OpenRouter
   credit apart from a budget really held by requests in flight. Same code (PROVIDER_BUDGET_OCCUPIED), different sentence: the CLI
   must say «credit too low» for the first and keep «wait for them to finish» for the second. */
const CREDIT_EN='Your OpenRouter credit is too low for this request: add credit on the OpenRouter site, under Settings, Credits, or choose a cheaper model.';
const CREDIT_IT='Il credito OpenRouter è troppo basso per questa richiesta: aggiungi credito sul sito di OpenRouter, in Settings, Credits, oppure scegli un modello più economico.';
const OCCUPIED='The budget is temporarily taken by requests in progress or just finished.';

for(const [label,raw] of [['en',CREDIT_EN],['it',CREDIT_IT]] as const){
  test(`CURA-029-84 ${label}: the low-credit sentence reads as low credit, never as a busy budget`,()=>{
    const view=describeError({code:'PROVIDER_BUDGET_OCCUPIED',message:raw,provider:'openrouter'});
    assert.match(view.what,/credit/iu);
    assert.doesNotMatch(view.what,/in-flight budget|Other requests/iu);
    assert.ok(view.todo&&/cheaper model/iu.test(view.todo),view.todo??'no todo');
    assert.doesNotMatch(view.todo??'',/Wait for them/iu);
    assert.equal(view.code,'PROVIDER_BUDGET_OCCUPIED');
  });
}

test('CURA-029-84: requests really in flight keep the busy-budget words',()=>{
  const view=describeError({code:'PROVIDER_BUDGET_OCCUPIED',message:OCCUPIED,provider:'openrouter'});
  assert.match(view.what,/in-flight budget/iu);
  assert.match(view.todo??'',/Wait for them to finish/iu);
});
