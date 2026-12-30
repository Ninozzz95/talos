/* 22/12/2026, second review: `talos project trust`, `migrate-trust` and `rollback-trust-migration` give trust to every connector, hook and
   extension of the project at once, so they ask a person as `talos mcp trust` does: the list with the fingerprints, a real terminal, no
   option that skips the question. Without a terminal nothing is written. Temporary folders only: no trust file of this PC. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import {realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runProjectCommand} from '../../src/commands/project-cli.ts';
import {createTrustAuthority} from '../../src/security/trust-authority.ts';

async function fixture(){
  const parent=await mkdtemp(join(realpathSync.native(tmpdir()),'talos-project-trust-ask-'));
  const project=join(parent,'project');const trustRoot=join(parent,'trust');const home=join(parent,'home');
  await mkdir(join(project,'.git'),{recursive:true});await mkdir(join(project,'.talos'),{recursive:true});await mkdir(home);
  await writeFile(join(project,'.talos','mcp.json'),JSON.stringify({server:[{id:'docs',comando:'node',argomenti:['srv.mjs'],allowlist:['read']}]}));
  await writeFile(join(project,'srv.mjs'),'// v1\n');await writeFile(join(project,'AGENTS.md'),'rules\n');
  return{parent,project,trustRoot,home,authority:createTrustAuthority({projectRoot:project,trustRoot,homeDir:home})};
}
type Fixture=Awaited<ReturnType<typeof fixture>>;
function terminal(f:Fixture,answer:string|(()=>Promise<string>),{stdin=true,stdout=true}={}){
  const seen={err:'',out:'',asked:0,shownBefore:''};
  const io={stdinIsTTY:stdin,stdoutIsTTY:stdout,readStdin:async()=>'y\n',writeOut:(s:string)=>{seen.out+=s;},writeErr:(s:string)=>{seen.err+=s;},
    readLine:async(prompt:string)=>{seen.asked+=1;seen.shownBefore=seen.err;seen.err+=prompt;return typeof answer==='string'?answer:answer();}};
  const ctx={invocation:{outputFormat:'json'},io,projectRoot:f.project,paths:{trust:{projects:f.trustRoot}}} as any;
  return{seen,run:(...args:string[])=>runProjectCommand(ctx,args,{homeDir:f.home})};
}
async function written(root:string):Promise<Record<string,string>>{
  const out:Record<string,string>={};
  for(const entry of await readdir(root,{recursive:true,withFileTypes:true}).catch(()=>[]))if(entry.isFile()){const file=join(entry.parentPath,entry.name);out[file]=await readFile(file,'utf8');}
  return out;
}
/** The project trusted by a record of the first format, as TALOS wrote it before the second one. */
async function legacy(f:Fixture){
  const snapshot=await f.authority.inspect();
  const resources=Object.fromEntries(snapshot.resources.map(row=>[row.key,{fingerprint:row.current!.fingerprint,relativePath:row.relativePath}]));
  await mkdir(f.trustRoot,{recursive:true});
  await writeFile(join(f.trustRoot,`${snapshot.workspace.identityHash}.json`),JSON.stringify({schema:'talos.cli.project-trust.v1',identityHash:snapshot.workspace.identityHash,canonicalRoot:snapshot.workspace.canonicalRoot,trustedAt:'2026-01-01T00:00:00.000Z',resources}));
}
const OPERATIONS:[string,(f:Fixture)=>Promise<void>][]=[
  ['trust',async()=>{}],
  ['migrate-trust',legacy],
  ['rollback-trust-migration',async f=>{await legacy(f);await f.authority.migrateLegacy();}],
];

for(const [operation,prepare] of OPERATIONS){
  test(`project ${operation} without a terminal in front is refused and writes nothing, even with a yes on the standard input`,async()=>{
    for(const where of [{stdin:false},{stdout:false},{stdin:false,stdout:false}]){
      const f=await fixture();await prepare(f);const before=await written(f.trustRoot);const t=terminal(f,'y',where);
      await assert.rejects(()=>t.run(operation),(error:any)=>error?.code==='TRUST_NEEDS_TERMINAL');
      assert.equal(t.seen.asked,0);assert.equal(t.seen.out,'');assert.deepEqual(await written(f.trustRoot),before);
    }
  });
  test(`project ${operation} shows every connector, hook and extension with its fingerprint, then asks`,async()=>{
    const f=await fixture();await prepare(f);const rows=(await f.authority.inspect()).resources;const t=terminal(f,'y');
    assert.ok(rows.some(row=>row.kind==='mcp'&&row.id==='docs'));
    assert.equal(await t.run(operation),0);assert.equal(t.seen.asked,1);
    for(const row of rows)for(const part of [row.id,row.relativePath,row.currentFingerprint!])assert.ok(t.seen.shownBefore.includes(part),part);
    assert.equal((await f.authority.inspect()).trusted,true);
  });
  test(`project ${operation}: anything but a yes writes nothing, and no option skips the question`,async()=>{
    const f=await fixture();await prepare(f);const before=await written(f.trustRoot);
    for(const answer of ['','n','trust','yes please']){
      const t=terminal(f,answer);await assert.rejects(()=>t.run(operation),(error:any)=>error?.code==='TRUST_NOT_CONFIRMED');assert.equal(t.seen.out,'');
    }
    for(const flag of ['--yes','-y','--force'])await assert.rejects(()=>terminal(f,'y').run(operation,flag),{message:`Unknown option: ${flag}`});
    assert.deepEqual(await written(f.trustRoot),before);
  });
}

test('a connector changed while the question is on the screen is not trusted by that yes',async()=>{
  for(const [operation,prepare] of OPERATIONS.slice(0,2)){
    const f=await fixture();await prepare(f);
    const t=terminal(f,async()=>{await writeFile(join(f.project,'srv.mjs'),'// v2\n');return'y';});
    await assert.rejects(()=>t.run(operation),(error:any)=>error?.code==='PROJECT_TRUST_INVALIDATED');assert.equal(await f.authority.verifyScope({kind:'mcp',id:'docs'}),false,operation);
  }
});

test('the earlier record changed while the question is on the screen is not restored',async()=>{
  const f=await fixture();await OPERATIONS[2]![1](f);const backup=await f.authority.migrationBackupPath();
  const t=terminal(f,async()=>{await writeFile(backup,(await readFile(backup,'utf8')).replace(/"fingerprint":"[0-9a-f]{4}/u,'"fingerprint":"0000'));return'y';});
  await assert.rejects(()=>t.run('rollback-trust-migration'),(error:any)=>error?.code==='PROJECT_TRUST_INVALIDATED');
  assert.equal((await f.authority.inspect()).storeSchema,'v2');
});

test('a folder without files to trust still asks; one already trusted, or trusted for a session only, writes nothing and does not ask',async()=>{
  const parent=await mkdtemp(join(realpathSync.native(tmpdir()),'talos-project-trust-empty-'));
  const project=join(parent,'project');const home=join(parent,'home');await mkdir(project);await mkdir(home);
  const f={parent,project,home,trustRoot:join(parent,'trust'),authority:createTrustAuthority({projectRoot:project,trustRoot:join(parent,'trust'),homeDir:home})};
  await assert.rejects(()=>terminal(f,'n').run('trust'),(error:any)=>error?.code==='TRUST_NOT_CONFIRMED');
  assert.equal(await f.authority.folderTrusted(),false);
  assert.equal(await terminal(f,'y').run('trust'),0);assert.equal(await f.authority.folderTrusted(),true);
  const again=terminal(f,'n',{stdin:false});assert.equal(await again.run('trust'),0);assert.equal(again.seen.asked,0);
  const atHome=terminal({...f,project:home},'n',{stdin:false});assert.equal(await atHome.run('trust'),0);assert.equal(atHome.seen.asked,0);
});
