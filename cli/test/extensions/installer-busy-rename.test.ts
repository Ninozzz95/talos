/*
 * The installer removed the real file BEFORE renaming the new one over it: a rename refused by Windows (an antivirus or an indexer
 * holding the file) left the person without `.harness-ui-mcp.json`, and the next install read the missing file as an empty one.
 * The refusals here are always fake, passed as a dependency.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,mkdtemp,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {installExtensionDirectory} from '../../src/extensions/installer.ts';

const BEFORE=`${JSON.stringify({server:[{id:'mine',comando:'node',argomenti:['a'],allowlist:['x']}]},null,2)}\n`;
const denied=()=>Object.assign(new Error('EPERM: operation not permitted, rename'),{code:'EPERM'});

async function fixture(){
  const root=await mkdtemp(join(tmpdir(),'talos-ext-busy-'));const src=join(root,'pkg'),project=join(root,'repo');
  await mkdir(src,{recursive:true});await mkdir(project,{recursive:true});
  await writeFile(join(src,'extension.json'),JSON.stringify({schema:'talos.cli.extension.v1',id:'quality',name:'Quality',version:'1.0.0',talosCli:'>=1 <2',components:{mcp:'mcp.json'}}));
  await writeFile(join(src,'mcp.json'),JSON.stringify({server:[{id:'lint',comando:'node',argomenti:['x'],allowlist:['check']}]}));
  const config=join(project,'.harness-ui-mcp.json');await writeFile(config,BEFORE,'utf8');
  return{root,src,project,config};
}
/** A clock that moves only when the retry sleeps: the ten real seconds of the limit pass at once. */
function fakeClock(){let at=0;const waits:number[]=[];return{waits,retry:{platform:'win32' as const,now:()=>at,sleep:async(ms:number)=>{waits.push(ms);at+=ms;}}};}

test('a rename that never works leaves the servers already there intact, says the error and leaves no temporary file',async()=>{
  const f=await fixture();const clock=fakeClock();
  try{
    await assert.rejects(()=>installExtensionDirectory({sourceDir:f.src,projectRoot:f.project,currentVersion:'1.0.0',io:{rename:async()=>{throw denied();},retry:clock.retry}}),{code:'EPERM'});
    assert.equal(await readFile(f.config,'utf8'),BEFORE,'the old file is whole');
    assert.deepEqual((await readdir(f.project)).filter(name=>name.includes('.tmp-')),[]);
    assert.ok(clock.waits.length>2,'it retried before giving up');
  }finally{await rm(f.root,{recursive:true,force:true});}
});

test('a rename refused twice and then accepted saves the new server next to the old one',async()=>{
  const f=await fixture();const clock=fakeClock();let refusals=2;
  try{
    const flaky=async(from:string,to:string)=>{if(refusals>0){refusals-=1;assert.equal(await readFile(f.config,'utf8'),BEFORE,'never missing in between');throw denied();}return rename(from,to);};
    await installExtensionDirectory({sourceDir:f.src,projectRoot:f.project,currentVersion:'1.0.0',io:{rename:flaky,retry:clock.retry}});
    assert.deepEqual(JSON.parse(await readFile(f.config,'utf8')).server.map((row:{id:string})=>row.id),['mine','lint']);
    assert.deepEqual(clock.waits,[10,20]);
    assert.deepEqual((await readdir(f.project)).filter(name=>name.includes('.tmp-')),[]);
  }finally{await rm(f.root,{recursive:true,force:true});}
});
