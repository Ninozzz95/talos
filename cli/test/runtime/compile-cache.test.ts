/*
 * Owner request 268 (16/11 14:03, «un avvio più veloce nella versione dopo»): the profile of a short start (m04) spends about a quarter of
 * the time before the composer compiling the bundle's modules. Node keeps that work on disk when asked (module.enableCompileCache): the
 * program turns it on in TALOS's own cache folder before it loads the screen; a failure never stops the start.
 */
import assert from 'node:assert/strict';
import {join} from 'node:path';
import test from 'node:test';
import {enableStartupCompileCache,COMPILE_CACHE_FOLDER} from '../../src/runtime/compile-cache.ts';

test('the compile cache goes in TALOS\'s own cache folder, and says whether it is on',()=>{
  const asked:string[]=[];
  const on=enableStartupCompileCache({cacheRoot:'C:/p/cache'},{enable:dir=>{asked.push(dir);return{status:1,directory:dir};},env:{}});
  assert.deepEqual(asked,[join('C:/p/cache',COMPILE_CACHE_FOLDER)]);
  assert.equal(on,true);
  assert.equal(enableStartupCompileCache({cacheRoot:'C:/p/cache'},{enable:dir=>({status:2,directory:dir}),env:{}}),true,'already on is on');
});

test('a Node without it, a refusal, a throw, or the person\'s own NODE_COMPILE_CACHE or NODE_DISABLE_COMPILE_CACHE: TALOS asks nothing or goes on',()=>{
  assert.equal(enableStartupCompileCache({cacheRoot:'C:/p/cache'},{enable:undefined,env:{}}),false);
  assert.equal(enableStartupCompileCache({cacheRoot:'C:/p/cache'},{enable:()=>({status:0,message:'no'}),env:{}}),false);
  assert.equal(enableStartupCompileCache({cacheRoot:'C:/p/cache'},{enable:()=>{throw new Error('EACCES');},env:{}}),false);
  let asked=0;const enable=()=>{asked++;return{status:1};};
  assert.equal(enableStartupCompileCache({cacheRoot:'C:/p/cache'},{enable,env:{NODE_DISABLE_COMPILE_CACHE:'1'}}),false);
  assert.equal(enableStartupCompileCache({cacheRoot:'C:/p/cache'},{enable,env:{NODE_COMPILE_CACHE:'D:/mine'}}),false);
  assert.equal(asked,0,'the person\'s own choice is left alone');
});
