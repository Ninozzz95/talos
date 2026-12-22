/*
 * CLI 0.7.2, judge v2998 condition 1 (user test of 01/12/2026, ESITO point 5): with a saved `"model": "openai:gpt-5-nano"` the wire
 * already carries `gpt-6-luna` (core 1eb2f48cb, model-destination.mjs `separaFonteModello`), but every label still said gpt-5-nano:
 * `run.started` of `-p --output-format stream-json` showed `"modello":"openai:gpt-5-nano"`, and the screen (status bar, header, /model)
 * started from the same id. A label says what goes on the wire; the saved choice on disk is left as it is.
 * Like Hermes, which folds a retired alias before the wire AND prints the folded id (hermes_cli/model_normalize.py:95).
 */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {dummyKey,fakeKeyring,hermetic,REPO_ROOT} from '../provider/first-run-fixture.ts';
import {collectHeadlessRun} from '../../src/headless/run.ts';
import {createRuntimeSupervisor} from '../../src/runtime/supervisor.ts';
import {main} from '../../src/main.ts';
import {writeConfigScope} from '../../src/config/load.ts';
import {resolveCliPaths} from '../../src/paths.ts';

const SAVED='openai:gpt-5-nano';
const ON_THE_WIRE='openai:gpt-6-luna';

/* WML-01: through the REAL composition and the real kernel, a session started on the saved id. */
for(const protocolVersion of ['v1','v2'] as const){
  test(`WML-01 ${protocolVersion}: run.started names the model that goes on the wire, not the retired id the session was started with`,{timeout:60_000},async()=>hermetic(async h=>{
    const wire:Array<{method:string;path:string;model:unknown}>=[];
    const blocked=globalThis.fetch;
    globalThis.fetch=(async(input:any,init?:any)=>{
      const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:String(input?.url));
      /* answered here, never sent: a fake 401, as the user test's interceptor (prova-utente-072/strumenti/intercetta.mjs) */
      if(url.hostname==='api.openai.com'){let model:unknown=null;try{model=JSON.parse(String(init?.body??'{}')).model??null;}catch{model=null;}wire.push({method:String(init?.method??'GET').toUpperCase(),path:url.pathname,model});
        return new Response(JSON.stringify({error:{message:'fake (test)',type:'invalid_request_error',code:'invalid_api_key'}}),{status:401,headers:{'content-type':'application/json'}});}
      return blocked(input,init);
    }) as typeof fetch;
    const {composeTalosRuntime}=await import('../../src/runtime/talos-composition.ts');
    const env={APPDATA:h.appdata,LOCALAPPDATA:h.local,TALOS_HARNESS_UI_KEYRING:'memoria',TALOS_CREDENTIAL_STORE:'memory'};
    const context:any=await composeTalosRuntime({repoRoot:REPO_ROOT,projectRoot:h.project,paths:h.paths,model:SAVED,env,environmentKeys:'consent',keyring:fakeKeyring()} as any);
    context.providerStore.setKey('openai',dummyKey('openai'));
    const runtime=createRuntimeSupervisor({initialRuntime:context.runtime,runtimeFactory:()=>context.runtime});
    const events:any[]=[];
    try{
      await collectHeadlessRun(runtime,{projectRoot:h.project,checkpointsRoot:h.paths.checkpointsRoot,model:SAVED,permissionMode:'default',prompt:'ciao',protocolVersion} as any,(event:any)=>events.push(event));
      const started=events.find(event=>event?.type==='run.started');
      assert.ok(started,`a run.started event: ${JSON.stringify(events.map(e=>e?.type))}`);
      const label=protocolVersion==='v1'?started.data?.contesto?.modello:started.data?.context?.model;
      assert.equal(label,ON_THE_WIRE,'the label of run.started');
      /* 0.2.9 (shared-provider-lists.ts): the run also reads the provider's model list once, a GET that names no model. The label
         is about generations: every request with a body names the model, and nothing but the list may go without one. */
      const generations=wire.filter(r=>r.method==='POST'),others=wire.filter(r=>r.method!=='POST');
      assert.ok(generations.length>0,'a generation was attempted (and answered by the fake)');
      assert.ok(generations.every(r=>r.model==='gpt-6-luna'),`the wire carried gpt-6-luna: ${JSON.stringify(wire)}`);
      assert.ok(others.every(r=>r.method==='GET'&&r.path==='/v1/models'),`besides generations only the model list: ${JSON.stringify(others)}`);
      assert.doesNotMatch(JSON.stringify(events),/gpt-5-nano/u,'no event names the retired id');
    }finally{await runtime.close();}
  }));
}

/* WML-02/03: what main hands to the screen and to -p when the saved choice is the retired id; the config file stays as written. */
async function profile(t:any){
  const {mkdtemp}=await import('node:fs/promises');const {tmpdir}=await import('node:os');
  const root=await mkdtemp(join(tmpdir(),'talos-wire-label-'));
  const previous={XDG_CONFIG_HOME:process.env.XDG_CONFIG_HOME,XDG_STATE_HOME:process.env.XDG_STATE_HOME,XDG_CACHE_HOME:process.env.XDG_CACHE_HOME,APPDATA:process.env.APPDATA,LOCALAPPDATA:process.env.LOCALAPPDATA};
  process.env.XDG_CONFIG_HOME=join(root,'config');process.env.XDG_STATE_HOME=join(root,'state');process.env.XDG_CACHE_HOME=join(root,'cache');
  process.env.APPDATA=join(root,'appdata');process.env.LOCALAPPDATA=join(root,'localappdata');
  t.after(()=>{for(const [name,value] of Object.entries(previous)){if(value===undefined)delete process.env[name];else process.env[name]=value;}});
  const paths=resolveCliPaths(process.env,process.platform,homedir());
  const configFile=await writeConfigScope({paths,projectRoot:root,scope:'user',patch:{model:SAVED} as any});
  const io:any={stdout:'',stderr:'',writeOut(s:string){this.stdout+=s;},writeErr(s:string){this.stderr+=s;},stdinIsTTY:true,stdoutIsTTY:true,readStdin:async()=>''};
  /* the core's own fold, read from the checkout (the unit tests never read a stale cli/vendor) */
  const wireModel=await import('../../src/runtime/wire-model.ts').then(m=>m.loadWireModel(REPO_ROOT)).catch(()=>undefined);
  return{root,io,paths,configFile,wireModel};
}
const configText=async(configFile:unknown,paths:any)=>readFile(typeof configFile==='string'?configFile:join(paths.configRoot,'config.json'),'utf8');

test('WML-02: the screen starts on the wire model (status bar, header, /model) and the saved choice is not rewritten',async t=>{
  const {root,io,paths,configFile,wireModel}=await profile(t);
  const before=await configText(configFile,paths);
  let props:any=null;
  const code=await main(['--project',root],{io,...(wireModel?{wireModel}:{}),
    createRuntimeContext:async()=>({runtime:{close:async()=>{}},tuiCatalog:{listModels:async()=>[]}}),
    runTui:async(p:any)=>{props=p;await p.startup?.catch?.(()=>{});},
  } as any);
  assert.equal(code,0,io.stderr);
  assert.equal(props?.configuredModel,ON_THE_WIRE,'the status bar starts from this');
  assert.equal(props?.invocation?.model,ON_THE_WIRE,'the header, /model and every turn read this');
  assert.equal(await configText(configFile,paths),before,'the saved choice stays as written');
  assert.match(before,/gpt-5-nano/u);
});

test('WML-03: -p starts the runtime and its turn on the wire model',async t=>{
  const {root,io,wireModel}=await profile(t);
  const seen:string[]=[];
  const runtime:any={close:async()=>{},start:async(input:any)=>{seen.push(`start:${input.model}`);throw Object.assign(new Error('stop here'),{code:'TEST_STOP'});}};
  await main(['-p','ciao','--project',root,'--output-format','stream-json'],{io,...(wireModel?{wireModel}:{}),
    createRuntime:async(x:any)=>{seen.push(`factory:${x.model}`);return runtime;},
  } as any).catch(()=>{});
  assert.ok(seen.includes(`factory:${ON_THE_WIRE}`),JSON.stringify(seen));
  assert.ok(seen.includes(`start:${ON_THE_WIRE}`),JSON.stringify(seen));
  assert.ok(!seen.some(s=>s.endsWith(SAVED)),JSON.stringify(seen));
});
