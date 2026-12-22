/*
 * 0.2.9: one reading of a provider's list per minute, shared by the plan's window and the models a child may be given
 * (src/runtime/shared-provider-lists.ts); a change of access forgets it, so a sign-in is seen at once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createSharedProviderLists} from '../../src/runtime/shared-provider-lists.ts';

test('shared provider lists: one reading per minute, a failure kept as long, a change of access forgets it at once',async()=>{
  let clock=1_000_000;let asked=0;let signedIn=false;
  const lists=createSharedProviderLists({retryMs:60_000,now:()=>clock,read:async provider=>{asked++;return signedIn?{listing:'live',rows:[{id:`${provider}-m1`}]}:{listing:'signed-out',rows:[]};}});
  assert.equal((await lists.read('chatgpt')).listing,'signed-out');assert.equal(asked,1);
  clock+=59_999;assert.equal((await lists.read('chatgpt')).listing,'signed-out','the failure is kept for the minute');assert.equal(asked,1);
  signedIn=true;lists.forget('chatgpt');
  assert.equal((await lists.read('chatgpt')).listing,'live','the sign-in is read at once');assert.equal(asked,2);
  assert.equal((await lists.read('openai')).listing,'live');assert.equal(asked,3,'each provider has its own reading');
  clock+=60_000;await lists.read('chatgpt');assert.equal(asked,4,'and a minute later it is read again');
});

test('shared provider lists: a reader that throws is a failed reading, kept like one',async()=>{
  let asked=0;
  const lists=createSharedProviderLists({now:()=>0,read:()=>{asked++;throw new Error('the model picker is not built yet');}});
  await assert.rejects(lists.read('chatgpt'),/not built yet/u);await assert.rejects(lists.read('chatgpt'),/not built yet/u);assert.equal(asked,1);
  lists.forget('chatgpt');await assert.rejects(lists.read('chatgpt'),/not built yet/u);assert.equal(asked,2);
});
