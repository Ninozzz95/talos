/*
 * 22/12/2026: scripts/stuck-file-guard.mjs, preloaded by run-tests.mjs in every test file. A red that leaves a server open used to
 * hold the whole run (the public check of 0.2.9 was cancelled after 20 minutes). Three small files run here for real, in order:
 * the one left open ends red and names what is open, the ones after it still run, and one that closes everything stays green.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {removeTemp,withCleanup} from './support/remove-temp.ts';

const GUARD=resolve(import.meta.dirname,'..','scripts','stuck-file-guard.mjs');

test('a test file left open by a red ends red, names what is open, and the files after it still run',async()=>{
  const folder=mkdtempSync(join(tmpdir(),'talos-stuck-'));
  await withCleanup(()=>{
    const file=(name:string,text:string)=>{const path=join(folder,name);writeFileSync(path,text);return path;};
    const files=[
      file('a-open.test.mjs',"import test from 'node:test';import http from 'node:http';\ntest('open',async()=>{await new Promise(r=>http.createServer().listen(0,'127.0.0.1',r));throw new Error('the red');});\n"),
      file('b-closed.test.mjs',"import test from 'node:test';\ntest('closed passes',()=>{});\n"),
    ];
    // a child started by a test must not carry the mark of the run that started it, or `node --test` refuses to nest
    const env={...process.env,TALOS_TEST_STUCK_MS:'500'} as Record<string,string|undefined>;delete env.NODE_TEST_CONTEXT;
    const run=(paths:string[])=>spawnSync(process.execPath,[`--import=${pathToFileURL(GUARD).href}`,'--test','--test-reporter=spec','--test-concurrency=1',...paths],{cwd:folder,env,encoding:'utf8',timeout:60_000});
    const both=run(files);
    assert.equal(both.signal,null,'the run ends by itself');
    assert.equal(both.status,1);
    assert.match(both.stdout,/the red/u,'the red keeps its own words');
    assert.match(both.stdout+both.stderr,/stuck test file: a-open\.test\.mjs did not end 500 ms after its last test; still open: \["Server"\]/u);
    assert.match(both.stdout,/closed passes/u,'the file after the stuck one ran');
    const closed=run([files[1]!]);
    assert.equal(closed.status,0,closed.stdout);
    assert.doesNotMatch(closed.stdout+closed.stderr,/stuck test file/u);
  },()=>removeTemp(folder));
});
