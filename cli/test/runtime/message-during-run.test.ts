/*
 * Row 316, T4: when a message sent while TALOS works is read. One choice per computer, in the PC's own file: the terminal and the PC
 * read and write it through the same kernel module, with no restart. Every folder here is a temporary one.
 */
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path,{join} from 'node:path';
import test,{type TestContext} from 'node:test';
import {desktopProfile} from '../../../harness-ui/desktop/profile.mjs';
import {creaImpostazioneMessaggiDuranteIlLavoro} from '../../../harness-ui/src/impostazione-messaggi-durante-il-lavoro.mjs';
import {createSessionRegistry} from '../../../harness-ui/src/session-registry.mjs';
import {desktopDataFolder,MESSAGE_DURING_RUN_FILE,messageDuringRunOption,openMessageDuringRun} from '../../src/runtime/message-during-run.ts';
import {fakeKeyring,hermetic,REPO_ROOT} from '../provider/first-run-fixture.ts';
import {removeTemp,withCleanup} from '../support/remove-temp.ts';

const wait=(ms=60)=>new Promise(done=>setTimeout(done,ms));
/** A computer of its own: the CLI's folder and, beside it, where the PC keeps its data. */
function computer(t:TestContext){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'talos-during-run-')));t.after(()=>removeTemp(root));
  const configRoot=join(root,'talos-cli');const folder=join(root,'data');const file=join(folder,MESSAGE_DURING_RUN_FILE);
  const env={TALOS_DESKTOP_DATA_DIR:folder};
  return{root,folder,file,input:{repoRoot:REPO_ROOT,paths:{configRoot},env},
    pc:()=>{mkdirSync(folder,{recursive:true});return creaImpostazioneMessaggiDuranteIlLavoro({file,avvisa:()=>{}});}};
}

test('MR-01 the data folder is the one the PC computes, on each system, moved or not, stable or preview',()=>{
  const cases=[
    {platform:'win32',configRoot:'C:\\Users\\p\\AppData\\Roaming\\talos-cli',home:'C:\\Users\\p',appData:'C:\\Users\\p\\AppData\\Roaming',moved:'D:\\dati'},
    {platform:'linux',configRoot:'/home/p/.config/talos-cli',home:'/home/p',appData:'/home/p/.config',moved:'/srv/dati'},
    {platform:'darwin',configRoot:'/Users/p/.config/talos-cli',home:'/Users/p',appData:'/Users/p/Library/Application Support',moved:'/srv/dati'},
  ] as const;
  for(const {platform,configRoot,home,appData,moved} of cases)for(const env of [{},{TALOS_DESKTOP_PROFILE:'preview'},{TALOS_DESKTOP_DATA_DIR:moved}] as Array<Record<string,string>>){
    const mine=desktopDataFolder({configRoot,env,platform,home});
    /* the PC's rule resolves for the computer it runs on: compared only where this computer can (its own family of paths) */
    if((platform==='win32')===(process.platform==='win32'))assert.equal(mine,desktopProfile({env,appData,platform} as any).dataDir,`${platform} ${JSON.stringify(env)}`);
    assert.equal(mine,env.TALOS_DESKTOP_DATA_DIR??(platform==='win32'?path.win32:path.posix).join(appData,env.TALOS_DESKTOP_PROFILE?'TALOS Preview':'TALOS'));
  }
  for(const env of [{TALOS_DESKTOP_DATA_DIR:'dati'},{TALOS_DESKTOP_PROFILE:'altro'}] as Array<Record<string,string>>){
    assert.equal(desktopDataFolder({configRoot:cases[0].configRoot,env,platform:'win32',home:cases[0].home}),null,'what the PC refuses is refused here');
    assert.throws(()=>desktopProfile({env,appData:cases[0].appData,platform:'win32'} as any),/assoluta|non valido/u);
  }
});

test('MR-02 no file: the default holds and nothing is created until the person chooses',async t=>{
  const c=computer(t);const mine=await openMessageDuringRun(c.input);
  for(let i=0;i<20;i+=1)assert.equal(mine.atEnd(),false);
  assert.equal((await messageDuringRunOption(c.input)).messageDuringRunFn(),'subito');
  assert.equal(existsSync(c.folder),false,'looking creates neither the folder nor the file');
  await mine.choose(true);
  assert.deepEqual(readdirSync(c.folder),[MESSAGE_DURING_RUN_FILE]);
  assert.equal(JSON.parse(readFileSync(c.file,'utf8')).messageDuringRun,'fine');assert.equal(mine.atEnd(),true);
});

test('MR-03 terminal and PC both open: a choice in one holds in the other at once, both ways',async t=>{
  const c=computer(t);const mine=await openMessageDuringRun(c.input),registry=await messageDuringRunOption(c.input);const pc=c.pc();
  assert.deepEqual([mine.atEnd(),pc.valore()],[false,'subito']);
  await mine.choose(true);assert.equal(pc.valore(),'fine','the PC sees the terminal\'s choice');assert.equal(registry.messageDuringRunFn(),'fine');
  await pc.scrivi({messageDuringRun:'subito'});assert.equal(mine.atEnd(),false,'the terminal sees the PC\'s choice');assert.equal(registry.messageDuringRunFn(),'subito');
  await pc.scrivi({messageDuringRun:'fine'});assert.equal(mine.atEnd(),true);assert.equal(registry.messageDuringRunFn(),'fine');
});

test('MR-04 a broken or half written file never stops anyone: the last good choice holds, and a choice repairs it',async t=>{
  const c=computer(t);const pc=c.pc();writeFileSync(c.file,'{"messageDuringRun":"fine"}');
  const mine=await openMessageDuringRun(c.input);assert.equal(mine.atEnd(),true);
  for(const broken of ['{"messageDur','','not json at all','[]']){writeFileSync(c.file,broken);assert.equal(mine.atEnd(),true,JSON.stringify(broken));}
  assert.equal((await openMessageDuringRun(c.input)).atEnd(),false,'opened on a broken file: the default');
  await mine.choose(false);assert.deepEqual([mine.atEnd(),pc.valore()],[false,'subito']);
});

test('MR-05 a folder the PC would refuse: the default holds, and a choice says it was not saved',async t=>{
  const c=computer(t);const mine=await openMessageDuringRun({...c.input,env:{TALOS_DESKTOP_DATA_DIR:'relative'}});
  assert.equal(mine.atEnd(),false);await assert.rejects(mine.choose(true),{message:'MESSAGE_DURING_RUN_NOT_SAVED'});
});

test('MR-06 the real composition hands the registry the PC\'s choice, read anew each time',async()=>{
  await hermetic(async h=>{
    const {composeTalosRuntime,loadModules}=await import('../../src/runtime/talos-composition.ts');const real:any=await loadModules(REPO_ROOT);let options:any=null;
    const context:any=await composeTalosRuntime({repoRoot:REPO_ROOT,projectRoot:h.project,paths:h.paths,model:'ollama:qwen3-coder-test',environmentKeys:'consent',keyring:fakeKeyring(),
      modules:{...real,createSessionRegistry:(o:any)=>{options=o;return real.createSessionRegistry(o);}}} as any);
    try{
      const read=options?.messageDuringRunFn;assert.equal(typeof read,'function','the registry got the reader');assert.equal(read(),'subito');
      const folder=desktopDataFolder({configRoot:h.paths.configRoot})!;assert.ok(folder.startsWith(h.root),`the test's own folder: ${folder}`);
      mkdirSync(folder,{recursive:true});writeFileSync(join(folder,MESSAGE_DURING_RUN_FILE),'{"messageDuringRun":"fine"}');
      assert.equal(read(),'fine','the choice another program wrote');
    }finally{await context?.runtime?.close?.().catch(()=>{});}
  },{processEnv:{TALOS_DESKTOP_DATA_DIR:'',TALOS_DESKTOP_PROFILE:''}});
});

test('MR-07 with the real kernel «read when the work is done» keeps the message through the steps, and hands it over when the work is done',async t=>{
  const c=computer(t);const mine=await openMessageDuringRun(c.input);const turns:any[]=[],events:any[]=[];
  const [store,project]=['store','project'].map(name=>{const dir=join(c.root,name);mkdirSync(dir);return dir;}) as [string,string];
  const registry:any=createSessionRegistry({modello:'m',chiave:'k',cartellaStore:store,cartellaEsisteFn:()=>true,fiduciaDellaCartellaFn:()=>true,guardaWorkspaceFn:()=>()=>{},
    ...(await messageDuringRunOption(c.input)),preparaEsecuzioneFn:(id:string)=>({cartella:project,comandoProva:null,task:{id,consegna:'x'}}),
    avviaSessioneFn:(input:any)=>{
      turns.push(input);const runId=`r${turns.length}`;input.onEvento({type:'RunStarted',threadId:'t',runId});
      return new Promise(done=>{input.end=()=>{input.onEvento({type:'RunFinished',threadId:'t',runId,outcome:{type:'success'},result:{}});
        done({ok:true,esito:{detto:'ok',comeFinita:'concluso',messaggiFinali:[...(input.messaggiIniziali??[{role:'system',content:'s'},{role:'user',content:'x'}]),{role:'assistant',content:'ok'}]}});};});
    }} as any);
  const id:string=registry.avvia('task',{permessiScelto:'Full access',modalitaOperativaScelta:'normale',dispositivoDelGiro:null}).sessionId;registry.iscriviti(id,(event:any)=>events.push(event));
  t.after(()=>withCleanup(async()=>{for(const turn of turns)turn.end();await registry.chiudi?.({attesaMassimaMs:500});},()=>wait() as Promise<void>));
  const step=()=>JSON.stringify(turns[0].codaMessaggiFn({traIPassi:true}));
  await mine.choose(true);
  assert.equal(registry.accodaMessaggio(id,'for the end').ok??true,true);
  assert.equal(step(),'null','between two steps nothing is handed over');assert.equal(step(),'null');
  await mine.choose(false);assert.match(step(),/for the end/u,'the choice changed while it works: read at the next step');
  await mine.choose(true);registry.accodaMessaggio(id,'and the last');assert.equal(step(),'null');
  assert.match(JSON.stringify(registry.statoCoda(id).voci),/and the last/u,'still in the queue');
  /* the kernel's loop asks without `traIPassi` when the model has no more steps to take (talosHarness.mjs) */
  assert.match(JSON.stringify(turns[0].codaMessaggiFn()),/and the last/u,'the work is done: the message is read');
  assert.deepEqual(registry.statoCoda(id).voci,[]);
});
