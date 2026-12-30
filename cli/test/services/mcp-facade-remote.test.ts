/*
 * L4 of the MCP plan (22/12/2026): the MCP facade, its command and its screens for a connector with an address instead of a program.
 * The whole path is the real one: the kernel's registry reads the file, the real trust authority reviews it, the probe talks MCP to a
 * server on 127.0.0.1. Nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {runMcpCommand} from '../../src/commands/extensions-cli.ts';
import {renderSafeTalosFailure} from '../../src/errors.ts';
import {findTalosRepoRoot,importTalosModule} from '../../src/runtime/repo.ts';
import {createTrustAuthority} from '../../src/security/trust-authority.ts';
import {createMcpFacade} from '../../src/services/mcp-facade.ts';
import {createMcpCenterModel,renderMcpCenterLines} from '../../src/tui/overlays/mcp-center.ts';
import {capabilityDetail,capabilityItems,type CapabilityData} from '../../src/tui/panel/capability-page.ts';

const LOCAL={id:'local',comando:'node',argomenti:['--version'],allowlist:['echo']};
const REMOTE={id:'docs',url:'https://mcp.example.com/v1/mcp?token=hunter2#part',trasporto:'http',allowlist:['read']};
/* the names of the parameters, never their values */
const SHOWN='https://mcp.example.com/v1/mcp?token=***#***';

async function project(t:any,rows:readonly unknown[]){
  const base=await mkdtemp(join(tmpdir(),'talos-mcp-remote-'));t.after(()=>rm(base,{recursive:true,force:true}));
  const root=join(base,'project');const trustRoot=join(base,'home','trust');
  await mkdir(join(root,'.talos'),{recursive:true});await mkdir(trustRoot,{recursive:true});
  const write=(list:readonly unknown[])=>writeFile(join(root,'.talos','mcp.json'),JSON.stringify({server:list}));
  await write(rows);
  const authority=createTrustAuthority({projectRoot:root,trustRoot});
  const facade=createMcpFacade({projectRoot:root,repoRoot:findTalosRepoRoot(),paths:{trust:{projects:trustRoot,mcp:join(base,'home','legacy')}} as any,env:{}},{authority});
  return{root,write,authority,facade,trustProject:async()=>authority.trustProject({expected:await authority.inspect()})};
}
/* what the list showed for that row: the only thing a yes counts for */
const shownOf=async(facade:any,id:string)=>(await facade.list()).find((row:any)=>row.id===id)?.trust.currentFingerprint;
/* the smallest MCP server over Streamable HTTP; `refuse` answers 500 to everything */
async function loopback(t:any,{refuse=false,asked=[] as string[]}={}){
  const server=createServer(async(request,response)=>{
    asked.push(String(request.url));let text='';for await(const part of request)text+=part;
    if(refuse){response.writeHead(500).end('no');return;}
    if(request.method!=='POST'){response.writeHead(405).end();return;}
    const message=JSON.parse(text);
    if(message.id===undefined){response.writeHead(202).end();return;}
    const result=message.method==='initialize'?{protocolVersion:message.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'fake',version:'1'}}
      :message.method==='tools/list'?{tools:[{name:'read',description:'Reads',inputSchema:{type:'object'}},{name:'other',inputSchema:{type:'object'}}]}:{};
    response.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:message.id,result}));
  });
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',()=>done()));
  t.after(()=>new Promise<void>(done=>{server.closeAllConnections();server.close(()=>done());}));
  return`http://127.0.0.1:${(server.address() as any).port}/mcp`;
}
const ANSWERS_YES={stdinIsTTY:true,stdoutIsTTY:true,writeErr:()=>{},readLine:async()=>'y'};
const context=()=>{const out:string[]=[];return{out,ctx:{invocation:{outputFormat:'json'},io:{writeOut:(value:string)=>out.push(value)}} as any};};

test('the list shows a remote row by its address without parameters and its transport, and a local row as before',async t=>{
  const {facade}=await project(t,[LOCAL,REMOTE,{...REMOTE,id:'auto',url:'https://mcp.example.com',trasporto:undefined},{...REMOTE,id:'old',trasporto:'sse'}]);
  const rows=await facade.list();
  assert.deepEqual(Object.fromEntries(rows.map(row=>[row.id,row.launch])),{
    local:{command:'node',argumentCount:1},
    docs:{command:null,argumentCount:0,address:SHOWN,transport:'http'},
    auto:{command:null,argumentCount:0,address:'https://mcp.example.com/',transport:'auto'},
    old:{command:null,argumentCount:0,address:SHOWN,transport:'sse'}
  });
  /* the kernel's rule, not a second one: whatever it shows is what the terminal shows */
  const {indirizzoPerLoSchermo}=await importTalosModule(findTalosRepoRoot(),'mcp-trasporto-remoto.mjs') as any;
  for(const url of ['https://mcp.example.com/a?team=hunter2&hunter2','https://mcp.example.com/a?x=#hunter2','https://mcp.example.com/a'])
    assert.equal((await (await project(t,[{...REMOTE,url}])).facade.list())[0]!.launch.address,indirizzoPerLoSchermo(url));
  /* a piece of the path that looks like a key is veiled by the kernel; one too regular for its rule is still masked by the terminal's redactor */
  const random=createHash('sha256').update('key').digest('base64url');
  for(const [key,veil] of [[random,`${random.slice(0,4)}***`],['ghp_'+'a1'.repeat(18),'[REDACTED:40]']] as const){
    const kept=(await (await project(t,[{...REMOTE,url:`https://mcp.example.com/s/${key}/mcp?token=hunter2`}])).facade.list())[0]!.launch.address;
    assert.equal(kept,`https://mcp.example.com/s/${veil}/mcp?token=***`);
  }
  const {ctx,out}=context();assert.equal(await runMcpCommand(ctx,['list'],facade),0);
  assert.doesNotMatch(out.join(''),/hunter2|undefined/u);assert.match(out.join(''),/https:\/\/mcp\.example\.com\/v1\/mcp/u);
});

test('a remote row is trusted, probed with the real client, and asks for the trust again when its address changes',async t=>{
  const asked:string[]=[];const address=await loopback(t,{asked});const row={...REMOTE,url:`${address}?token=hunter2`};const shown=`${address}?token=***`;
  const {facade,write,trustProject,authority}=await project(t,[row]);
  await assert.rejects(()=>facade.probe('docs'),(error:any)=>error?.code==='MCP_TRUST_REQUIRED');
  await trustProject();
  assert.equal((await facade.trust('docs',await shownOf(facade,'docs'))).ok,true);
  assert.deepEqual(await readdir((await authority.compatibilityRoots()).mcp),['docs.json'],'the kernel reads its own trust from here');
  const view=await facade.probe('docs');
  assert.equal(view.health.state,'healthy',String(view.health.message));
  assert.deepEqual(view.server,{name:'fake',version:'1'});
  assert.deepEqual(view.permission.effectiveTools,['read'],'only the allowlist');
  assert.equal(view.launch.address,shown);
  assert.ok(asked.length&&asked.every(path=>path==='/mcp?token=hunter2'),'the connection uses the whole address');
  const {ctx,out}=context();assert.equal(await runMcpCommand(ctx,['test','docs'],facade),0);
  const printed=JSON.parse(out.join(''));assert.equal(printed.address,shown);assert.equal(printed.transport,'http');
  assert.doesNotMatch(out.join('')+JSON.stringify(view),/hunter2/u);
  await write([{...row,url:`${address}?token=other`}]);
  await assert.rejects(()=>facade.probe('docs'),(error:any)=>/TRUST/u.test(error?.code));
});

test('a remote server that does not answer is a failed probe, without the parameters of its address',async t=>{
  const address=await loopback(t,{refuse:true});
  const {facade,trustProject}=await project(t,[{...REMOTE,url:`${address}?token=hunter2`}]);await trustProject();
  const view=await facade.probe('docs');
  assert.equal(view.health.state,'failed');assert.ok(view.health.message);
  assert.doesNotMatch(JSON.stringify(view),/hunter2|undefined/u);
});

const BAD=[
  {row:{...REMOTE,id:'bad-row',comando:'node'},why:/"url" and "comando"/u,address:SHOWN},
  {row:{...REMOTE,id:'bad-row',trasporto:'websocket'},why:/invalid "trasporto"/u,address:SHOWN},
  {row:{...REMOTE,id:'bad-row',allowlist:[]},why:/"allowlist"/u,address:SHOWN},
  {row:{...REMOTE,id:'bad-row',headers:{Authorization:'hunter2'}},why:/need a sign-in are not supported yet/u,address:SHOWN},
  {row:{...REMOTE,id:'bad-row',url:'https://user:hunter2@mcp.example.com/'},why:/cannot contain a user name or a password/u,address:'https://mcp.example.com/'},
  {row:{...REMOTE,id:'bad-row',url:'not an address hunter2'},why:/address of this connector is not valid/u,address:undefined}
];
test('a bad remote row is left out alone, shown with its name and its reason, and the file is not touched',async t=>{
  for(const {row,why,address} of BAD){
    const {root,facade,authority,trustProject}=await project(t,[LOCAL,row,REMOTE]);const file=join(root,'.talos','mcp.json');const before=await readFile(file,'utf8');
    const rows=await facade.list();
    assert.deepEqual(rows.map(view=>[view.id,view.health.state,view.trust.trusted]),[['local','not-probed',false],['docs','not-probed',false],['bad-row','discarded',false]]);
    const bad=rows[2]!;assert.match(String(bad.health.message),why);assert.equal(bad.launch.address,address);
    /* the good one beside it is trusted; the bad one is not, and says why */
    await trustProject();assert.equal((await facade.trust('docs',await shownOf(facade,'docs'))).ok,true);
    for(const act of [()=>facade.trust('bad-row',null),()=>facade.probe('bad-row')])await assert.rejects(act,(error:any)=>{
      assert.equal(error?.code,'MCP_CONFIG_MALFORMED');const text=renderSafeTalosFailure('text',error,{component:'mcp',verbose:false}).text;
      assert.match(text,/bad-row/u);assert.match(text,why);assert.doesNotMatch(text,/hunter2/u);return true;
    });
    assert.deepEqual(await readdir((await authority.compatibilityRoots()).mcp),['docs.json']);
    const {ctx,out}=context();assert.equal(await runMcpCommand(ctx,['list'],facade),0);assert.match(out.join(''),/bad-row/u);
    const data={tools:null,skills:[],connectors:rows,plugins:[],hooks:[]} as CapabilityData;
    const item=capabilityItems(data,'connectors').find(found=>found.id==='bad-row')!;
    assert.equal(item.badge,'Left out');assert.match(String(item.desc),why);
    const detail=capabilityDetail(data,'connectors','bad-row',400).map(line=>line.map(part=>part.text).join('')).join('\n');
    assert.match(detail,why);assert.match(detail,/The other connectors keep working/u);assert.doesNotMatch(detail,/not tried yet|To trust/u);
    const center=renderMcpCenterLines(createMcpCenterModel(rows,2)).join('\n');assert.match(center,why);
    assert.doesNotMatch(out.join('')+JSON.stringify(rows)+JSON.stringify(item)+detail+center,/hunter2|undefined/u);
    assert.equal(await readFile(file,'utf8'),before,'the file belongs to the person');
  }
});

test('a yes counts only for what was shown: a row changed after the list, or a yes without a fingerprint, writes no trust',async t=>{
  const {facade,write,trustProject,authority}=await project(t,[REMOTE]);await trustProject();
  const shown=await shownOf(facade,'docs');assert.match(String(shown),/^[0-9a-f]{64}$/u);
  await write([{...REMOTE,url:'https://other.example.com/mcp'}]);
  for(const yes of [shown,undefined,null])await assert.rejects(()=>facade.trust('docs',yes),(error:any)=>error?.code==='MCP_CHANGED');
  assert.deepEqual(await readdir((await authority.compatibilityRoots()).mcp).catch(()=>[]),[],'no trust file');
  assert.equal((await facade.list())[0]!.trust.trusted,false);
  assert.equal((await facade.trust('docs',await shownOf(facade,'docs'))).ok,true,'looked at again, it can be trusted');
  /* the command shows the row, asks on the terminal and says yes to that one */
  await write([REMOTE]);const {ctx}=context();Object.assign(ctx.io,ANSWERS_YES);assert.equal(await runMcpCommand(ctx,['trust','docs'],facade),0);
  assert.equal((await facade.list())[0]!.trust.trusted,true);
});

test('the question about a package says that its content is not checked; an address and a program of the person do not',async t=>{
  const {facade}=await project(t,[{id:'package',comando:'npx',argomenti:['-y','some-package'],allowlist:['echo']},LOCAL,REMOTE]);
  const notes=async(id:string)=>(await facade.forConsent(id)).notes;
  assert.deepEqual(await notes('package'),['TALOS does not check what is inside this package, and it may change after you say yes.']);
  assert.deepEqual(await notes('local'),[]);assert.deepEqual(await notes('docs'),[]);
});

test('the trust given to a row that later goes bad can still be taken back',async t=>{
  const {facade,write,trustProject,authority}=await project(t,[REMOTE]);await trustProject();await facade.trust('docs',await shownOf(facade,'docs'));
  await write([{...REMOTE,trasporto:'websocket'}]);
  assert.equal((await facade.untrust('docs')).ok,true);
  assert.deepEqual(await readdir((await authority.compatibilityRoots()).mcp),[]);
  await write([REMOTE]);assert.equal((await facade.list())[0]!.trust.trusted,false);
});

/* 23/12/2026: a bad local row used to refuse the whole list, and every other connector with it */
test('a bad local row is left out alone with its reason, and is never trusted nor started',async t=>{
  const cases:readonly [unknown,string,RegExp][]=[
    [{id:'bad-row',allowlist:['read']},'bad-row',/comando/u],
    [{...REMOTE,id:'bad-row',url:null},'bad-row',/comando/u],
    [{id:'bad-row',comando:'node',argomenti:[1],allowlist:['read']},'bad-row',/argomenti/u],
    [{id:'bad-row',comando:'node'},'bad-row',/allowlist/u],
    [{comando:'node',allowlist:['read']},'server[1]',/"id"/u],
    [{...LOCAL,comando:'other'},'server[1]',/repeats the id/u],
    [{...LOCAL,id:'two words'},'two words',/id/u]
  ];
  for(const [bad,name,why] of cases){
    let started=0;const {root,authority,trustProject}=await project(t,[LOCAL,bad,REMOTE]);
    const facade=createMcpFacade({projectRoot:root,repoRoot:findTalosRepoRoot(),paths:{trust:{projects:join(root,'..','home','trust'),mcp:join(root,'..','home','legacy')}} as any,env:{}},{authority,probeServer:async()=>{started+=1;throw new Error('started');}} as any);
    const rows=await facade.list();
    assert.deepEqual(rows.map(row=>[row.id,row.health.state]),[['local','not-probed'],['docs','not-probed'],[name,'discarded']],name);
    assert.match(String(rows[2]!.health.message),why);assert.equal(rows[2]!.trust.currentFingerprint,null);
    await trustProject();assert.equal((await facade.trust('docs',await shownOf(facade,'docs'))).ok,true);
    for(const act of [()=>facade.trust(name,null),()=>facade.probe(name)])await assert.rejects(act,(error:any)=>error?.code==='MCP_CONFIG_MALFORMED'&&why.test(error.message),name);
    assert.equal(started,0);assert.equal(await authority.verifyScope({kind:'mcp',id:name}),false,'nothing the start could take');
    assert.deepEqual(await readdir((await authority.compatibilityRoots()).mcp),['docs.json']);
  }
});

test('the MCP center shows the address of a row that is left out, inert and without its secrets',async t=>{
  const {facade}=await project(t,[{...REMOTE,id:'bad-row',trasporto:'websocket'},{id:'no-address'}]);const rows=await facade.list();
  const center=(id:string)=>renderMcpCenterLines(createMcpCenterModel(rows,rows.findIndex(row=>row.id===id))).join('\n');
  assert.ok(center('bad-row').includes(`Address: ${SHOWN} · Left out`),center('bad-row'));
  assert.doesNotMatch(center('no-address'),/Address/u);
  const row=rows[0]!;const raw=renderMcpCenterLines(createMcpCenterModel([{...row,launch:{...row.launch,address:'https://a.example/\u001b[2J'}}],0)).join('\n');
  assert.match(raw,/Address: https:\/\/a\.example\//u);assert.equal(raw.includes('\u001b'),false);
});

test('the Capability page says why the connectors could not be read, never an empty and silent list',async()=>{
  const app=await readFile(new URL('../../src/tui/app.ts',import.meta.url),'utf8');const at=app.indexOf('const [tools,connectors,plugins,hooks,skills]=');assert.ok(at>0);
  const line=app.slice(at,app.indexOf('\n',at));const read=line.slice(line.indexOf('mcpFacade().list()'),line.indexOf('pluginFacade().list()'));
  assert.match(read,/^mcpFacade\(\)\.list\(\)\.catch\(\(error:unknown\)=>\{addLocal\(screenErrorText\(error,.*operation:'mcp'.*'warn'\);return\[\]/u);
});

test('rows handed in by a caller: the bad one is left out by name, and only a loader that fails refuses the list',async t=>{
  const {authority}=await project(t,[LOCAL]);
  const facade=createMcpFacade({projectRoot:'/project',repoRoot:findTalosRepoRoot(),paths:{trust:{projects:'/trust',mcp:'/legacy'}} as any,env:{}},{authority,loadServers:async()=>({server:[LOCAL,{id:'bad-row',allowlist:['read']},LOCAL,null] as any[]})});
  assert.deepEqual((await facade.list()).map(row=>[row.id,row.health.state]),[['local','not-probed'],['bad-row','discarded'],['server[2]','discarded'],['server[3]','discarded']]);
  /* a loader that refuses with the inventory's code: the code becomes the facade's, the reason stays */
  const refusing=createMcpFacade({projectRoot:'/project',repoRoot:findTalosRepoRoot(),paths:{trust:{projects:'/trust',mcp:'/legacy'}} as any,env:{}},{authority,loadServers:async()=>{throw Object.assign(new Error('.talos/mcp.json: server[0] ("bad-row"): reason'),{code:'RESOURCE_CONFIG_MALFORMED'});}});
  await assert.rejects(()=>refusing.list(),(error:any)=>error?.code==='MCP_CONFIG_MALFORMED'&&/bad-row/u.test(error.message));
});

test('the MCP center and the Capability page show address and transport of a remote row, and nothing new for a local one',async t=>{
  const {facade}=await project(t,[LOCAL,REMOTE]);const rows=await facade.list();
  const center=(index:number)=>renderMcpCenterLines(createMcpCenterModel(rows,index)).join('\n');
  const remoteAt=rows.findIndex(row=>row.id==='docs');
  assert.ok(center(remoteAt).includes(`Address: ${SHOWN} · Streamable HTTP`),center(remoteAt));
  assert.doesNotMatch(center(1-remoteAt),/Address/u);
  const data={tools:null,skills:[],connectors:rows,plugins:[],hooks:[]} as CapabilityData;
  const detail=(id:string)=>capabilityDetail(data,'connectors',id,80).map(row=>row.map(part=>part.text).join('')).join('\n');
  assert.match(detail('docs'),/Address +https:\/\/mcp\.example\.com\/v1\/mcp/u);assert.match(detail('docs'),/Transport +Streamable HTTP/u);
  assert.doesNotMatch(detail('local'),/Address|Transport/u);
  const list=JSON.stringify(capabilityItems(data,'connectors'));assert.match(list,/https:\/\/mcp\.example\.com\/v1\/mcp/u);
  assert.doesNotMatch(center(0)+center(1)+detail('docs')+detail('local')+list,/undefined|hunter2/u);
});

test('`talos mcp trust` names the connector with a space before it',async()=>{
  const said=async(changed:boolean)=>{const out:string[]=[];
    await runMcpCommand({invocation:{outputFormat:'text'},io:{...ANSWERS_YES,writeOut:(value:string)=>out.push(value)}} as any,['trust','docs'],{list:async()=>[],forConsent:async()=>({id:'docs',what:'npx x',fingerprint:'f'}),trust:async()=>({ok:true,id:'docs',changed})} as any);return out.join('');};
  assert.equal(await said(true),'Trusted MCP docs\n');assert.equal(await said(false),'MCP docs already trusted by the project authority\n');
});

test('`talos mcp add` with an address says clearly that it does not exist yet, and never repeats the address',async()=>{
  const facade=new Proxy({},{get(){throw new Error('add must not reach the facade');}}) as any;
  for(const args of [['add','--url','https://mcp.example.com/?token=hunter2'],['add','docs','--url','https://mcp.example.com/?token=hunter2'],['add','docs','--url=https://mcp.example.com/?token=hunter2'],['add']]){
    await assert.rejects(()=>runMcpCommand(context().ctx,args,facade),(error:any)=>{
      const failure=renderSafeTalosFailure('text',error,{component:'cli',verbose:false});
      assert.equal(failure.exitCode,2);
      assert.match(failure.text,/talos mcp add/u);assert.match(failure.text,/\.talos\/mcp\.json/u);assert.match(failure.text,/talos mcp trust/u);
      assert.doesNotMatch(failure.text,/hunter2/u);return true;
    },args.join(' '));
  }
});
