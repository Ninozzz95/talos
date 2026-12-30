/* Row 125: a test's temporary folder is waited for, and a cleanup that fails never hides the error of the test (remove-temp.ts). */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {hermetic,REPO_ROOT} from '../provider/first-run-fixture.ts';
import {removeTemp,withCleanup} from './remove-temp.ts';

const ON_WINDOWS={skip:process.platform!=='win32'&&'only Windows keeps a folder in use from being removed'};
const failing=(code:string)=>Object.assign(new Error(`${code}: made by the test`),{code});
const temp=()=>mkdtempSync(path.join(tmpdir(),'talos-remove-temp-'));

for(const code of ['EPERM','EBUSY','ENOTEMPTY'])test(`${code}: the folder in use is waited for without blocking the thread, then removed`,async()=>{
  const root=temp();let calls=0;let free=false;
  const timer=setTimeout(()=>{free=true;},120);
  try{await removeTemp(root,{stepMs:10,rm:dir=>{calls+=1;if(!free)throw failing(code);rmSync(dir,{recursive:true});}});}
  finally{clearTimeout(timer);rmSync(root,{recursive:true,force:true});}
  assert.ok(calls>1,`tried ${calls} time(s)`);assert.equal(free,true,'a timer of this very thread freed it');
});

test('any other code is thrown at once, the same object',async()=>{
  const other=failing('ENOSPC');let calls=0;
  await assert.rejects(removeTemp('unused',{rm:()=>{calls+=1;throw other;}}),error=>error===other);
  assert.equal(calls,1);
});

test('past the bound it fails, names at most ten of what is left, and keeps the cause',async()=>{
  const root=temp();const cause=failing('EBUSY');
  try{
    mkdirSync(path.join(root,'empty'));mkdirSync(path.join(root,'sub'));
    for(let i=0;i<11;i+=1)writeFileSync(path.join(root,'sub',`f${String(i).padStart(2,'0')}`),'x');
    const started=Date.now();
    await assert.rejects(removeTemp(root,{timeoutMs:80,stepMs:10,rm:()=>{throw cause;}}),(error:any)=>{
      const names=['empty',...Array.from({length:9},(_,i)=>path.join('sub',`f0${i}`))];
      assert.equal(error.message,`temporary folder not removed after 80 ms, still there: ${names.join(', ')} and 2 more`);
      assert.equal(error.cause,cause);return true;
    });
    assert.ok(Date.now()-started>=80,'not before the bound');
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('withCleanup: the result, the cleanup\'s own error, and the first error when both fail',async()=>{
  const first=new Error('FIRST');const second=new Error('SECOND');const said:string[]=[];let cleaned=0;
  assert.equal(await withCleanup(()=>7,()=>{cleaned+=1;}),7);
  await assert.rejects(withCleanup(()=>{throw first;},()=>{cleaned+=1;}),error=>error===first);
  assert.equal(cleaned,2);
  await assert.rejects(withCleanup(()=>7,()=>{throw second;}),error=>error===second);
  await assert.rejects(withCleanup(()=>{throw first;},()=>{throw second;},line=>said.push(line)),error=>error===first);
  assert.deepEqual(said,['the cleanup failed too, after the error of the test: SECOND\n']);
});

test('hermetic waits for a child that still stands in the project folder',ON_WINDOWS,async()=>{
  let child:ReturnType<typeof spawn>|undefined;let root='';
  try{
    await hermetic(async h=>{
      root=h.root;child=spawn(process.execPath,['-e','process.stdout.write("up");setTimeout(()=>{},4000)'],{cwd:h.project,stdio:['ignore','pipe','ignore'],windowsHide:true});
      await once(child.stdout!,'data');
    });
    assert.equal(existsSync(root),false);
  }finally{if(child&&child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}if(root)rmSync(root,{recursive:true,force:true});}
});

test('a SQLite store left open is red at the bound, by the name of its file; closed, the folder goes',ON_WINDOWS,async()=>{
  const {createSqliteContextStore}=await import(pathToFileURL(path.join(REPO_ROOT,'context-engine','src','node','sqlite-store.mjs')).href);
  const root=temp();const store=createSqliteContextStore({databasePath:path.join(root,'context.sqlite')});
  try{
    await store.health();
    await assert.rejects(removeTemp(root,{timeoutMs:600}),/^Error: temporary folder not removed after 600 ms, still there: .*context\.sqlite/u);
  }finally{await store.close();await removeTemp(root);}
  assert.equal(existsSync(root),false);
});

test('hermetic closes what closeAtEnd was given before it removes the folder, and says a close that failed',async()=>{
  const {createSqliteContextStore}=await import(pathToFileURL(path.join(REPO_ROOT,'context-engine','src','node','sqlite-store.mjs')).href);
  let root='',standing=false;const broken=new Error('CLOSE');
  const run=(end:()=>Promise<void>)=>hermetic(async h=>{
    root=h.root;const store=createSqliteContextStore({databasePath:path.join(h.project,'context.sqlite')});await store.health();
    const context={runtime:{close:async()=>{standing=existsSync(h.project);await store.close();await end();}}};
    assert.equal(h.closeAtEnd(context),context);
  });
  await run(async()=>{});
  assert.equal(standing,true,'closed while the folder was still there');assert.equal(existsSync(root),false);
  await assert.rejects(run(async()=>{throw broken;}),error=>error===broken);
  assert.equal(existsSync(root),false,'the folder goes even then');
});

/* the test process itself stands in the project folder: nothing frees it while hermetic cleans */
for(const body of ['fails','passes'])test(`hermetic with a folder nobody frees, the body ${body}: the right error, the environment and fetch back`,ON_WINDOWS,async()=>{
  const first=new Error('FIRST');const cwd=process.cwd();const realFetch=globalThis.fetch;let root='';
  const before={APPDATA:process.env.APPDATA,LOCALAPPDATA:process.env.LOCALAPPDATA,FORCE_COLOR:process.env.FORCE_COLOR};
  try{
    await assert.rejects(hermetic(async h=>{
      root=h.root;process.chdir(h.project);assert.notEqual(process.env.APPDATA,before.APPDATA);assert.notEqual(globalThis.fetch,realFetch);
      if(body==='fails')throw first;
    }),(error:any)=>body==='fails'?error===first:/^temporary folder not removed after 5000 ms, still there: project$/u.test(error?.message));
    assert.deepEqual({APPDATA:process.env.APPDATA,LOCALAPPDATA:process.env.LOCALAPPDATA,FORCE_COLOR:process.env.FORCE_COLOR},before);
    assert.equal(globalThis.fetch,realFetch);
  }finally{process.chdir(cwd);if(root)await removeTemp(root);}
});
