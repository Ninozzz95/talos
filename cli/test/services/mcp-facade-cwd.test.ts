/* D2 (22/12/2026): the test of a local connector starts it in the folder of the project, as a session does, wherever the terminal was opened. */
import assert from 'node:assert/strict';
import {realpathSync} from 'node:fs';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {findTalosRepoRoot} from '../../src/runtime/repo.ts';
import {createTrustAuthority} from '../../src/security/trust-authority.ts';
import {createMcpFacade} from '../../src/services/mcp-facade.ts';

/* a name of its own: a server started in the wrong folder must find nothing there */
const FILE='fake-server-d2.mjs';
const SERVER=`
import {writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
writeFileSync('started.txt',process.cwd());
const send=(message)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...message})+'\\n');
createInterface({input:process.stdin}).on('line',(line)=>{
  const {id,method,params}=JSON.parse(line);
  if(id===undefined)return;
  if(method==='initialize')send({id,result:{protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'fake',version:'1'}}});
  else if(method==='tools/list')send({id,result:{tools:[{name:'echo',inputSchema:{type:'object'}}]}});
  else send({id,error:{code:-32601,message:'no'}});
}).on('close',()=>process.exit(0));
`;

test('D2: a local connector with a relative path is probed in the folder of its project',async t=>{
  const base=realpathSync.native(await mkdtemp(join(tmpdir(),'talos-mcp-cwd-')));t.after(()=>rm(base,{recursive:true,force:true,maxRetries:20,retryDelay:100}));
  const root=join(base,'project');const trustRoot=join(base,'home','trust');
  await mkdir(join(root,'.talos'),{recursive:true});await mkdir(trustRoot,{recursive:true});
  await writeFile(join(root,FILE),SERVER);
  await writeFile(join(root,'.talos','mcp.json'),JSON.stringify({server:[{id:'here',comando:'node',argomenti:['./'+FILE],allowlist:['echo']}]}));
  const authority=createTrustAuthority({projectRoot:root,trustRoot});
  const facade=createMcpFacade({projectRoot:root,repoRoot:findTalosRepoRoot(),paths:{trust:{projects:trustRoot,mcp:join(base,'home','legacy')}} as any,env:{}},{authority});
  await authority.trustProject({expected:await authority.inspect()});
  const view=await facade.probe('here');
  assert.equal(view.health.state,'healthy',String(view.health.message));
  assert.deepEqual(view.permission.effectiveTools,['echo']);
  assert.equal(realpathSync.native(await readFile(join(root,'started.txt'),'utf8')),root);
});
