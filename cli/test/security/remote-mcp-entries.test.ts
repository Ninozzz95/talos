/*
 * L4 of the MCP plan (22/12/2026): the kernel accepts a connector with an address, {id,url,trasporto?,allowlist}, next to the one that
 * starts a program, {id,comando,argomenti?,allowlist}. The project inventory refused every row without `comando` with
 * RESOURCE_CONFIG_MALFORMED, so ONE url row blocked the trust of the whole project.
 * The rule for a remote row is the kernel's own (harness-ui/src/mcp-trasporto-remoto.mjs leggiVoceRemota), never a second one here.
 */
import assert from 'node:assert/strict';
import {promises as fsp} from 'node:fs';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import test from 'node:test';
import {inventoryProjectResources} from '../../src/security/project-resource-inventory.ts';
import {resolveWorkspaceIdentity} from '../../src/security/workspace-identity.ts';

const REMOTE={id:'docs',url:'https://mcp.example.com/v1/mcp',trasporto:'http',allowlist:['read','search']};

async function inventory(files:Record<string,string>){
  const root=await mkdtemp(join(tmpdir(),'talos-remote-mcp-'));
  try{
    for(const [name,content] of Object.entries(files)){await mkdir(dirname(join(root,name)),{recursive:true});await writeFile(join(root,name),content,'utf8');}
    return await inventoryProjectResources(await resolveWorkspaceIdentity({projectRoot:root}));
  }finally{await rm(root,{recursive:true,force:true});}
}
const mcpOf=async(rows:readonly unknown[],file='.talos/mcp.json')=>(await inventory({[file]:JSON.stringify({server:rows})})).filter(row=>row.kind==='mcp');
const fingerprintOf=async(row:unknown)=>{const found=await mcpOf([row]);assert.equal(found.length,1);return found[0]!.fingerprint;};

/* These digests were computed with the code of c1e1791ac, BEFORE this change: whoever updates keeps the trust already given. */
test('the fingerprints of the local (stdio) rows are the ones computed before remote rows existed',async()=>{
  const files={
    '.talos/mcp.json':JSON.stringify({server:[
      {id:'plain',comando:'npx',argomenti:['-y','@scope/server'],allowlist:['read','search']},
      {id:'bare',comando:'some-server',allowlist:['ping']},
      {id:'script',comando:'node',argomenti:['srv.cjs','--port','1'],allowlist:['echo']}
    ]}),
    '.harness-ui-mcp.json':JSON.stringify({server:[{id:'old-place',comando:'node',argomenti:['--version'],allowlist:['echo'],nome:'Old'}]}),
    'srv.cjs':'console.log("V1")\n'
  };
  const rows=(await inventory(files)).filter(row=>row.kind==='mcp');
  assert.deepEqual(Object.fromEntries(rows.map(row=>[row.id,[row.fingerprint,row.legacyFingerprint,row.beforeScriptsFingerprint??null]])),{
    'old-place':['59e2c5b4c2be194103a6459cc0e2fac699e49ade529c29b2a15eb846c3db23fd','508fa795ae6b3c50bf7864e245c926a72fed4ad4ba0cbc8a641dd051238f3875',null],
    bare:['a67c5c7f93a7900a0941c495dfa91c5f9cb716c36c3d3b62b0cde396e9261a81','99dfb4b37c810eaedf9aea6edd3cf2d52ca9b77db068609b389eb128c6d109bc',null],
    plain:['a54cf77a3c7b9b2e98ebee50bda00fe914a5603d9efae87e45f40ec5eaeb6b07','99dfb4b37c810eaedf9aea6edd3cf2d52ca9b77db068609b389eb128c6d109bc',null],
    script:['93b1f7fa351656bacc6d4e149654291b3fef6f23cbe0420af2a96a239be7e2dc','99dfb4b37c810eaedf9aea6edd3cf2d52ca9b77db068609b389eb128c6d109bc','491779a006e39e378e5b328edd7c1f47a1b8e7d302a986c42bdc9fd192816b0a']
  });
});

test('a remote row becomes a trusted resource with its own fingerprint, and the local rows beside it stay',async()=>{
  const rows=await mcpOf([{id:'plain',comando:'npx',argomenti:['-y','@scope/server'],allowlist:['read','search']},REMOTE]);
  assert.deepEqual(rows.map(row=>row.id),['docs','plain']);
  assert.match(rows[0]!.fingerprint,/^[a-f0-9]{64}$/u);
  assert.equal(rows[0]!.legacyFingerprint,undefined,'a trust given before remote rows existed never covers one');
});

test('changing the id, the address, the transport or the allowlist of a remote row drops its trust; the same row keeps it',async()=>{
  const base=await fingerprintOf(REMOTE);
  assert.equal(await fingerprintOf({...REMOTE}),base);
  const {trasporto:_transport,...automatic}=REMOTE;
  const changed:Record<string,unknown>={
    id:{...REMOTE,id:'docs2'},host:{...REMOTE,url:'https://mcp.example.org/v1/mcp'},path:{...REMOTE,url:'https://mcp.example.com/v2/mcp'},
    query:{...REMOTE,url:REMOTE.url+'?team=a'},sse:{...REMOTE,trasporto:'sse'},automatic,
    fewerTools:{...REMOTE,allowlist:['read']},otherTool:{...REMOTE,allowlist:['read','write']}
  };
  const seen=new Set([base]);
  for(const [name,row] of Object.entries(changed)){const value=await fingerprintOf(row);assert.equal(seen.has(value),false,name);seen.add(value);}
});

/* As the kernel does (mcp-registry.mjs `scarta`): a bad remote row never starts, so it is not a resource, and the others stay. */
const BAD_REMOTE:Record<string,unknown>={
  both:{...REMOTE,id:'bad-row',comando:'node'},
  argumentsToo:{...REMOTE,id:'bad-row',argomenti:['x']},
  notAnAddress:{...REMOTE,id:'bad-row',url:'not an address'},
  emptyAddress:{...REMOTE,id:'bad-row',url:''},
  file:{...REMOTE,id:'bad-row',url:'file:///etc/passwd'},
  plainHttp:{...REMOTE,id:'bad-row',url:'http://mcp.example.com/mcp'},
  credentials:{...REMOTE,id:'bad-row',url:'https://user:hunter2@mcp.example.com/mcp?key=hunter2'},
  transport:{...REMOTE,id:'bad-row',trasporto:'websocket'},
  headers:{...REMOTE,id:'bad-row',headers:{Authorization:'hunter2'}},
  noTools:{...REMOTE,id:'bad-row',allowlist:[]},
  noToolsField:{id:'bad-row',url:REMOTE.url}
};
test('a bad remote row is discarded alone: the other connectors stay, with the fingerprints they had without it',async()=>{
  const good=[{...REMOTE,id:'good'},{id:'plain',comando:'npx',argomenti:['-y','@scope/server'],allowlist:['read']}];
  const alone=(await mcpOf(good)).map(row=>[row.id,row.fingerprint]);
  for(const [name,row] of Object.entries(BAD_REMOTE))
    assert.deepEqual((await mcpOf([good[0],row,good[1]])).map(found=>[found.id,found.fingerprint]),alone,name);
});

test('a discarded row keeps its id: the row of the old file with the same id is not a resource either, as in the kernel',async()=>{
  const old=JSON.stringify({server:[{id:'bad-row',comando:'node',allowlist:['read']},{id:'other',comando:'node',allowlist:['read']}]});
  const found=await inventory({'.talos/mcp.json':JSON.stringify({server:[BAD_REMOTE.transport]}),'.harness-ui-mcp.json':old});
  assert.deepEqual(found.filter(row=>row.kind==='mcp').map(row=>row.id),['other']);
});

test('`url: null` is an absent address: the row is the local one it would be without it',async()=>{
  const local={id:'plain',comando:'npx',argomenti:['-y','@scope/server'],allowlist:['read']};
  assert.equal(await fingerprintOf({...local,url:null}),await fingerprintOf(local));
});

test('a malformed local row is left out alone: the rows beside it keep their fingerprint',async()=>{
  const cases:Record<string,unknown>={
    neither:{id:'bad-row',allowlist:['read']},
    nullAddress:{...REMOTE,id:'bad-row',url:null},
    localNoTools:{id:'bad-row',comando:'node',allowlist:[]},
    localArguments:{id:'bad-row',comando:'node',argomenti:[1],allowlist:['read']}
  };
  /* 23/12/2026: it used to refuse the whole file, and with it every other connector */
  const good=[{...REMOTE,id:'good'},{id:'plain',comando:'node',allowlist:['read']}];const alone=(await mcpOf(good)).map(row=>[row.id,row.fingerprint]);
  for(const [name,row] of Object.entries(cases))
    assert.deepEqual((await mcpOf([good[0],row,good[1]])).map(found=>[found.id,found.fingerprint]),alone,name);
});

test('a row without a usable id is not a resource, and a repeated id belongs to the first row, even a bad one',async()=>{
  const local={id:'plain',comando:'node',allowlist:['read']};
  for(const row of [{url:REMOTE.url,allowlist:['read']},null,7,{...local,id:''},{...local,id:'../up'},{...local,id:'two words'}])
    assert.deepEqual((await mcpOf([REMOTE,row,local])).map(found=>found.id),['docs','plain'],JSON.stringify(row));
  const first=await fingerprintOf(local);
  assert.deepEqual((await mcpOf([local,{...local,comando:'other'}])).map(found=>[found.id,found.fingerprint]),[['plain',first]]);
  assert.deepEqual(await mcpOf([{id:'plain'},local]),[],'the second row never takes the place of the first');
  /* a file that is not a list stays an error of the whole file */
  for(const text of ['{','{"server":{}}'])await assert.rejects(()=>inventory({'.talos/mcp.json':text}),(error:any)=>error?.code==='RESOURCE_CONFIG_MALFORMED');
});

test('a local row whose script cannot be read is not a resource, and the rows beside it stay',async t=>{
  const files={'srv.cjs':'console.log(1)\n','.talos/mcp.json':JSON.stringify({server:[{id:'script',comando:'node',argomenti:['srv.cjs'],allowlist:['echo']},{id:'plain',comando:'npx',allowlist:['read']}]})};
  const ids=async()=>(await inventory(files)).filter(row=>row.kind==='mcp').map(row=>row.id);
  assert.deepEqual(await ids(),['plain','script']);
  const real=fsp.readFile as (...input:any[])=>Promise<any>;
  t.mock.method(fsp,'readFile',(async(file:unknown,...rest:unknown[])=>{
    if(String(file).endsWith('srv.cjs'))throw Object.assign(new Error('denied'),{code:'EACCES'});
    return real(file,...rest);
  }) as any);
  assert.deepEqual(await ids(),['plain']);
});
