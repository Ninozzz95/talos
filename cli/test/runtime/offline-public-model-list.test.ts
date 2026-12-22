/**
 * 0.2.9 privacy cure: with TALOS_OFFLINE on, a turn never asks OpenRouter's PUBLIC model list.
 *
 * The chain (diagnosis of 19/12): the registry's `catalogoAgentiDellaVoce` asks `modelliDisponibiliFn` at every turn, the CLI wires it
 * to `usableModels.list()`, which asks `tuiCatalog.providerModels` of every configured provider, and for OpenRouter that is a
 * `GET <openrouter>/models` with no key (`PUBLIC_MODEL_LIST`, tui/catalog-service.ts). Through the REAL composition, a DeepSeek
 * session with OpenRouter configured runs one turn on providers bound to 127.0.0.1 (the fixture's hermetic fetch refuses every
 * other host). With TALOS_OFFLINE=1 the OpenRouter endpoint sees no GET /api/v1/models; without it, the list is still read.
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {dummyKey,fakeKeyring,hermetic,REPO_ROOT,settle,writeProviderRuntime,type Hermetic} from '../provider/first-run-fixture.ts';

const DEEPSEEK_MODEL='deepseek:deepseek-unlisted-test';
const LIVE=[{id:'deepseek-unlisted-test',name:'DeepSeek (test, not listed)'},{id:'vendor/live-model-a',name:'Live Model A'}];

type Seen={method:string;path:string;hadAuthorization:boolean};
async function startProvider(goodKey:string){
  const requests:Seen[]=[];
  const json=(res:http.ServerResponse,status:number,body:unknown)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
  const server=http.createServer(async(req,res)=>{
    const url=new URL(req.url??'/','http://127.0.0.1');const auth=typeof req.headers.authorization==='string'?req.headers.authorization:null;
    let raw='';for await(const chunk of req)raw+=chunk;
    let body:any={};try{body=JSON.parse(raw||'{}');}catch{body={};}
    requests.push({method:String(req.method),path:url.pathname,hadAuthorization:Boolean(auth)});
    if(req.method==='GET'&&url.pathname.endsWith('/models/user')){if(auth!==`Bearer ${goodKey}`)return json(res,401,{error:{message:'No auth credentials found'}});return json(res,200,{data:LIVE});}
    if(req.method==='GET'&&url.pathname.endsWith('/models'))return json(res,200,{data:LIVE});
    if(req.method!=='POST'||!url.pathname.endsWith('/chat/completions'))return json(res,404,{error:{message:'not found'}});
    if(auth!==`Bearer ${goodKey}`)return json(res,401,{error:{message:'Invalid credentials'}});
    const content='OK.';
    if(body.stream){
      res.writeHead(200,{'content-type':'text/event-stream'});
      res.write(`data: ${JSON.stringify({id:'c1',choices:[{index:0,delta:{role:'assistant',content}}]})}\n\n`);
      res.write(`data: ${JSON.stringify({id:'c1',choices:[{index:0,delta:{},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:1,total_tokens:4}})}\n\n`);
      res.end('data: [DONE]\n\n');
    }else json(res,200,{id:'c1',choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:1,total_tokens:4}});
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',()=>resolve()));
  const port=(server.address() as any).port as number;
  return{url:`http://127.0.0.1:${port}`,requests,close:()=>new Promise<void>(resolve=>{server.closeAllConnections?.();server.close(()=>resolve());})};
}

const publicListReads=(requests:Seen[])=>requests.filter(r=>r.method==='GET'&&r.path==='/api/v1/models').length;

/** One DeepSeek turn with OpenRouter configured; returns how many times OpenRouter's public list was asked. */
async function oneTurn(h:Hermetic):Promise<{reads:number;blocked:unknown[]}>{
  const deepseekKey=dummyKey('deepseek');const openrouterKey=dummyKey('openrouter');
  const deepseek=await startProvider(deepseekKey);const openrouter=await startProvider(openrouterKey);
  let context:any=null;
  try{
    const {composeTalosRuntime}=await import('../../src/runtime/talos-composition.ts');
    writeProviderRuntime(h.paths,{deepseek:deepseek.url,openrouter:`${openrouter.url}/api/v1`});
    context=await composeTalosRuntime({repoRoot:REPO_ROOT,projectRoot:h.project,paths:h.paths,model:DEEPSEEK_MODEL,env:{...process.env},environmentKeys:'consent',keyring:fakeKeyring()} as any);
    context.providerStore.setKey('deepseek',deepseekKey);context.providerStore.setKey('openrouter',openrouterKey);
    const id:string=await context.runtime.start({projectRoot:h.project,prompt:'say hi',model:DEEPSEEK_MODEL,permissionMode:'default'});
    const last:any=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('the session did not finish')),30000);
      let off:(()=>void)|null=null;let done=false;
      off=context.runtime.subscribe(id,(event:any)=>{if(done||(event?.type!=='RunFinished'&&event?.type!=='RunError'))return;done=true;clearTimeout(timer);queueMicrotask(()=>off?.());resolve(event);},0);
    });
    assert.equal(last?.type,'RunFinished',`the turn finished: ${JSON.stringify(last).slice(0,400)}`);
    await context.registry.attendiAssestamento?.(id);
    await settle(h.root);
    return{reads:publicListReads(openrouter.requests),blocked:[...h.network.blocked]};
  }finally{await context?.runtime?.close?.().catch(()=>{});await deepseek.close();await openrouter.close();}
}

test('TALOS_OFFLINE=1: a DeepSeek turn with OpenRouter configured asks OpenRouter\'s public model list 0 times',async()=>{
  const seen=await hermetic(h=>oneTurn(h),{processEnv:{TALOS_OFFLINE:'1'}});
  assert.deepEqual(seen.blocked,[],'no attempt to reach any host but 127.0.0.1');
  assert.equal(seen.reads,0,'GET /api/v1/models reached OpenRouter while TALOS_OFFLINE was on');
});

test('without TALOS_OFFLINE the same turn still reads OpenRouter\'s public model list',async()=>{
  const seen=await hermetic(h=>oneTurn(h),{processEnv:{TALOS_OFFLINE:''}});
  assert.deepEqual(seen.blocked,[],'no attempt to reach any host but 127.0.0.1');
  assert.ok(seen.reads>=1,`the public list was read (${seen.reads} times)`);
});
