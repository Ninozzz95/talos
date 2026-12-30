/*
 * VELOCITY V1 quick win 1 (18/12/2026): `talos --version` and `talos --help` answer from the program entry (src/entry.ts,
 * bundled as dist/main.js) before the rest of the CLI is loaded. Measured before the cure: 146 modules and ~420-500 ms for
 * `--version`; Codex answers in ~40-60 ms. The answer, the exit code and every other invocation stay as they were.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CLI_VERSION} from '../src/version.ts';

const ENTRY=fileURLToPath(new URL('../src/entry.ts',import.meta.url));
const MAIN=fileURLToPath(new URL('../src/main.ts',import.meta.url));
/* counts every module Node loads (ESM and node: built-ins), printed on exit */
const COUNTER="data:text/javascript,import{registerHooks}from'node:module';let n=0;registerHooks({load(u,c,next){n++;return next(u,c)}});process.on('exit',()=>process.stderr.write('\\nTALOS-MODULES '+n+'\\n'))";

function run(file:string,args:string[],count=false){
  /* the program turns on the V8 compile cache in the person's own cache folder (runtime/compile-cache.ts): off here, so the
     processes of this test share nothing on disk (it fell once on the public runner, run 51103808970) */
  const env:Record<string,string|undefined>={...process.env,NODE_NO_WARNINGS:'1',NODE_DISABLE_COMPILE_CACHE:'1'};delete env.TALOS_CLI_DEV_LOG_DIR;
  const r=spawnSync(process.execPath,[...(count?['--import',COUNTER]:[]),file,...args],{env,encoding:'utf8',windowsHide:true,timeout:60_000});
  const modules=Number(/TALOS-MODULES (\d+)/.exec(r.stderr??'')?.[1]??NaN);
  return{status:r.status,stdout:r.stdout,stderr:(r.stderr??'').replace(/\n?TALOS-MODULES \d+\n/,''),modules,signal:r.signal,error:r.error};
}
const outcome=(name:string,r:ReturnType<typeof run>)=>`${name}: status ${r.status}, signal ${r.signal}, error ${r.error?.message??'none'}, stdout ${JSON.stringify(r.stdout)}, stderr ${JSON.stringify(r.stderr)}`;

test('--version answers from the entry without loading the rest of the CLI',()=>{
  const fast=run(ENTRY,['--version'],true);
  const full=run(MAIN,['--version'],true);
  assert.equal(fast.status,0);
  assert.equal(fast.stdout,`${CLI_VERSION}\n`);
  assert.equal(fast.stderr,'');
  /* the entry, the version and the help text (the full program: about 146) */
  assert.ok(fast.modules<=10,`--version loaded ${fast.modules} modules`);
  assert.ok(full.modules>fast.modules*4,`the full program loads ${full.modules}, the entry ${fast.modules}`);
});

test('--help and -h print the same text and exit code as before',()=>{
  for(const flag of ['--help','-h']){
    const fast=run(ENTRY,[flag],true);const full=run(MAIN,[flag]);
    assert.equal(fast.status,full.status,flag);
    assert.equal(fast.stdout,full.stdout,flag);
    assert.equal(fast.stderr,full.stderr,flag);
    assert.ok(fast.stdout.startsWith(`TALOS CLI ${CLI_VERSION}\n`),flag);
    assert.ok(fast.modules<=10,`${flag} loaded ${fast.modules} modules`);
  }
});

test('any other invocation goes through the full program with the same answer',()=>{
  for(const args of [['--version','--json'],['--no-such-flag'],['--help','--verbose']]){
    const viaEntry=run(ENTRY,args);const direct=run(MAIN,args);
    assert.equal(viaEntry.status,direct.status,[args.join(' '),outcome('entry',viaEntry),outcome('direct',direct)].join('\n'));
    assert.equal(viaEntry.stdout,direct.stdout,args.join(' '));
    assert.equal(viaEntry.stderr,direct.stderr,args.join(' '));
  }
});
