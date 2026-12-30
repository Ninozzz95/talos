/*
 * Cure 029 (judge's adversarial reading, 19/12): talos-composition.ts hands models.dev a COPY of process.env, and on Windows a
 * plain object tells upper from lower case while the environment does not. So `talos_offline=1` turned off the curated catalog,
 * which reads process.env, and left models.dev sending. On win32 the switch is now read whatever its case.
 */
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {offlineByEnvironment} from '../../src/remote/public-catalog.ts';
import {createModelsDevLoader} from '../../src/runtime/model-profile.ts';
import {REPO_ROOT} from '../provider/first-run-fixture.ts';

test('029: on win32 the offline switch is read whatever its case; elsewhere only the exact name',()=>{
  assert.equal(offlineByEnvironment({talos_offline:'1'},'win32'),true);
  assert.equal(offlineByEnvironment({Talos_Offline:'yes'},'win32'),true);
  assert.equal(offlineByEnvironment({talos_offline:'off'},'win32'),false);
  assert.equal(offlineByEnvironment({talos_offline:'1'},'linux'),false);
  assert.equal(offlineByEnvironment({TALOS_OFFLINE:'1'},'linux'),true);
  assert.equal(offlineByEnvironment({},'win32'),false);
});

test('029: talos_offline=1 in lower case on win32, as composition copies it: models.dev sends nothing',{skip:process.platform!=='win32'},async t=>{
  const root=await mkdtemp(join(tmpdir(),'cura-029-md-'));t.after(()=>rm(root,{recursive:true,force:true}));
  let calls=0;const fetchImpl=async()=>{calls+=1;return new Response('{}');};
  const loader=createModelsDevLoader({repoRoot:REPO_ROOT,dataRoot:root,env:{...{talos_offline:'1'}},config:null,fetchImpl,testProfile:false});
  assert.equal(loader.enabled,false);
  await loader.load('deepseek');
  assert.equal(calls,0);
});
