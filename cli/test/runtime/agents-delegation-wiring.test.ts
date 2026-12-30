/*
 * G1 A2b in the CLI (lot 2): every CLI window hands the kernel's session registry `agentiDelega`, as the PC does (server.mjs
 * `agentiDelega: { cloudSpento: config.catalogoPubblicoSpento === true, cartellaProfili: join(homedir(), '.talos', 'agents') }`).
 * SECURITY: the profiles in `<project>/.talos/agents` reach the model ONLY in a trusted folder. A folder the person said no to, or
 * one never asked about, keeps them off; the person's own profiles in `~/.talos/agents` (shared with the PC) are always offered.
 * The kernel's own trust rule is proved on the PC (g1-a2b-registro.test.mjs R-08, R-11); this proves the CLI wires it, with the
 * CLI's real trust cache.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {fakeKeyring,hermetic,REPO_ROOT} from '../provider/first-run-fixture.ts';
import {kernelAgentsDelegation} from '../../src/runtime/agents-options.ts';
import {createFolderTrustCache} from '../../src/runtime/folder-trust.ts';
import {removeTemp,withCleanup} from '../support/remove-temp.ts';

const PROFILE=(name:string)=>`---\nname: ${name}\ndescription: Reviews the code for bugs.\ntools: leggi, cerca\neffort: high\n---\nRead only the files you are asked about.\n`;
const kernelRegistry=async()=>(await import(pathToFileURL(path.join(REPO_ROOT,'harness-ui','src','session-registry.mjs')).href)).createSessionRegistry;

/* `t.after` runs its hooks in the order they were registered, and the folders are made first: one hook, registries first, folders last. */
const closing:Array<()=>Promise<void>>=[],folders:string[]=[];
const closeAll=async()=>{for(const close of closing.splice(0))await close();};
const removeAll=async()=>{for(const folder of folders.splice(0))await removeTemp(folder);};
const temp=(t:any,prefix:string)=>{const d=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),prefix)));if(folders.push(d)===1)t.after(()=>withCleanup(closeAll,removeAll));return d;};

/** The PC bench (g1-a2b-registro.test.mjs `bancoFiglie`): a parent that delegates, children closed the way the kernel does. */
async function bench(folder:string,extra:Record<string,unknown>){
  const createSessionRegistry=await kernelRegistry();
  const starts:any[]=[];
  const registry=createSessionRegistry({
    guardaWorkspaceFn:()=>()=>{},modello:'z-ai/glm-5.3-flash',chiave:'chiave-finta',
    preparaEsecuzioneLiberaFn:(_c:any,{cartellaLibera,consegna}:any)=>({cartella:cartellaLibera,comandoProva:'npm test',task:{consegna,consegnaCorta:consegna}}),
    avviaSessioneFn:async(input:any)=>{
      let close:any;const wait=new Promise(r=>{close=r;});
      const start:any={input};
      start.stop=()=>{input.onEvento({type:'RunError',code:'fermato',message:'stopped'});close({ok:false,esito:{detto:'stopped',comeFinita:'fermato'}});};
      starts.push(start);
      input.onEvento({type:'RunStarted',threadId:`t${starts.length}`,runId:`r${starts.length}`});
      return wait;
    },
    ...extra,
  });
  closing.push(async()=>{for(const s of starts){try{s.stop();}catch{/* already closed */}}await registry.chiudi?.({attesaMassimaMs:2_000});});
  registry.avviaLibero({cartellaLibera:folder,consegna:'delega',permessi:'Full access'});
  const mother=()=>starts[0].input;
  const names=async()=>(await mother().agentiDelegaFn()).map((a:any)=>(typeof a==='string'?a:a.id));
  return{mother,names,starts};
}
function profiles(home:string,project:string){
  fs.mkdirSync(path.join(home,'.talos','agents'),{recursive:true});
  fs.writeFileSync(path.join(home,'.talos','agents','revisore.md'),PROFILE('revisore'));
  fs.mkdirSync(path.join(project,'.talos','agents'),{recursive:true});
  fs.writeFileSync(path.join(project,'.talos','agents','tester.md'),PROFILE('tester'));
}

test('cloudSpento follows the administrator\'s switches, as catalogoPubblicoSpento on the PC; the profiles live in ~/.talos/agents',()=>{
  const home=path.join('X:','casa');
  const folder=path.join(home,'.talos','agents');
  assert.deepEqual(kernelAgentsDelegation({env:{},home}),{agentiDelega:{cloudSpento:false,cartellaProfili:folder}});
  assert.equal(kernelAgentsDelegation({env:{TALOS_HARNESS_UI_CATALOGO_PUBBLICO:'on'},home}).agentiDelega.cloudSpento,false);
  assert.equal(kernelAgentsDelegation({env:{TALOS_HARNESS_UI_CATALOGO_PUBBLICO:'off'},home}).agentiDelega.cloudSpento,true);
  assert.equal(kernelAgentsDelegation({env:{TALOS_OFFLINE:'1'},home}).agentiDelega.cloudSpento,true);
  assert.equal(kernelAgentsDelegation({env:{TALOS_OFFLINE:'0'},home}).agentiDelega.cloudSpento,false);
});

for(const [label,projectUntrusted] of [['said no',true],['never asked',false]] as const){
  test(`SECURITY — every window's registry gets agentiDelega; in a folder ${label} the project profiles stay off, the person's are offered`,async(t)=>{
    const home=temp(t,'talos-a2b-home-');
    await hermetic(async h=>{
      const {composeTalosRuntime,loadModules}=await import('../../src/runtime/talos-composition.ts');
      const real:any=await loadModules(REPO_ROOT);
      let options:any=null;
      const context:any=await composeTalosRuntime({repoRoot:REPO_ROOT,projectRoot:h.project,paths:h.paths,model:'ollama:qwen3-coder-test',environmentKeys:'consent',keyring:fakeKeyring(),projectUntrusted,
        env:{...process.env,TALOS_HARNESS_UI_CATALOGO_PUBBLICO:'off'},
        modules:{...real,createSessionRegistry:(o:any)=>{options=o;return real.createSessionRegistry(o);}}} as any);
      await withCleanup(async()=>{
        assert.deepEqual(options?.agentiDelega,{cloudSpento:true,cartellaProfili:path.join(home,'.talos','agents')},'the registry got agentiDelega');
        assert.equal(options.fiduciaDellaCartellaFn(h.project),projectUntrusted?false:null);
        profiles(home,h.project);
        const b=await bench(h.project,{agentiDelega:options.agentiDelega,fiduciaDellaCartellaFn:options.fiduciaDellaCartellaFn});
        const names=await b.names();
        assert.ok(names.includes('revisore'),names.join(','));
        assert.ok(!names.includes('tester'),`an untrusted project profile reached the model: ${names.join(',')}`);
        assert.equal((await b.mother().onDelega('x',undefined,{agente:'tester'})).esito,'rifiutato');
        assert.equal(typeof b.mother().steerChildFn,'function','steer is on with agentiDelega');
        assert.equal(typeof b.mother().continueChildFn,'function','continue is on with agentiDelega');
      },()=>withCleanup<void>(closeAll,()=>context.runtime.close())); // the bench stands in h.project, which hermetic removes
    },{processEnv:{HOME:home,USERPROFILE:home}});
  });
}

test('SECURITY — with the CLI trust cache the project profiles turn on only once the folder is trusted, and off again when trust is taken away',async(t)=>{
  const home=temp(t,'talos-a2b-home-');
  const project=temp(t,'talos-a2b-project-');
  profiles(home,project);
  let trusted=false;
  const cache=createFolderTrustCache({projectRoot:project,read:async()=>trusted});
  const b=await bench(project,{...kernelAgentsDelegation({env:{},home}),fiduciaDellaCartellaFn:(folder:string)=>cache.forFolder(folder)});
  assert.ok(!(await b.names()).includes('tester'),'never asked: off');
  await cache.refresh();
  assert.ok(!(await b.names()).includes('tester'),'read says no: off');
  trusted=true;await cache.refresh();
  assert.ok((await b.names()).includes('tester'),'trusted: on');
  trusted=false;await cache.refresh();
  assert.ok(!(await b.names()).includes('tester'),'trust taken away: off again');
  assert.equal((await b.mother().onDelega('x',undefined,{agente:'tester'})).esito,'rifiutato');
});
