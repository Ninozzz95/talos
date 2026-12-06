/*
 * MEASURE, not part of the gate (owner request 268): one launch of the built CLI with V8's CPU profile on, closed as soon as the
 * composer is ready, so the profile is the startup. TALOS_M04_PROFILE_DIR names the folder the .cpuprofile goes to (required).
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stage} from './harness.ts';
import {composerReady} from './checks.ts';

const dir=process.env.TALOS_M04_PROFILE_DIR??'';
const s=stage({name:'m04',files:{'README.md':'# demo\n'},extraEnv:{NODE_OPTIONS:`--cpu-prof --cpu-prof-dir=${dir}`}});

test('m04 · one profiled launch up to the ready composer',async()=>{
  assert.ok(dir,'TALOS_M04_PROFILE_DIR is required');
  /* the first launch of a profile plays the whole boot reveal (by design); the second is the everyday short start */
  for(const round of ['first','second']){
    const began=Date.now();
    const session=s.launch([],{cols:100,rows:30});
    await session.waitFor('composer ready',composerReady,{timeout:30_000});
    console.log(`M04 ${round} launch ready after ${Date.now()-began} ms`);
    await session.submit('/exit');
    await session.waitForExit(15_000);
  }
});
