import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildSafeSessionShare,privateFolderMask,SESSION_SHARE_SCHEMA,writeSafeSessionShare} from '../../src/sessions/share.ts';

test('M6-B safe share is a new redacted schema and never copies private workspace fields',async(t)=>{
  const dir=await mkdtemp(join(tmpdir(),'talos-session-share-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const summary:any={id:'s1',sessionId:'s1',name:'Review /Users/Alice/My Project/private.txt',project:'talos',path:'/home/alice/private/talos',model:'openai:gpt-5-mini',parentId:'parent',depth:1,delegatedTask:'inspect \\\\server\\team share\\private.txt',forkedFrom:'fork',startedAt:'2026-09-20T10:00:00Z',updatedAt:'2026-09-20T11:00:00Z',endedAt:null,outcome:'completed',interrupted:false,usage:null,approvalWait:{pending:true,requestId:'r1',waitingMs:1},collisions:[{path:'/home/alice/private/talos/a.ts',beforeSessionId:'a',afterSessionId:'b'}],delegationOutcome:'completed',delegationEvidence:null};
  const payload={schema:'talos.harness-ui.session-export.v1',sessionId:'s1',projectRoot:'/home/alice/private/talos',cartella:'C:\\Users\\alice\\private',eventi:[
    {type:'TextMessageContent',delta:'read /home/alice/private/talos/a.ts token=supersecret'},
    {type:'ToolCallStart',arguments:{path:'C:\\Users\\alice\\private\\b.txt',authorization:'Bearer hidden',apiKey:'supersecret'}},
    {type:'TextMessageContent',delta:'copy \\\\server\\team share\\private.txt then see https://example.com/docs'},
    {type:'ApprovalRequested',requestId:'r1'},
  ]};
  const share=buildSafeSessionShare({summary,metadata:{schema:'talos.cli.session-metadata.v1',sessionId:'s1',tags:['release'],pinned:true,createdAt:'2026-09-20T09:00:00Z',updatedAt:'2026-09-20T09:30:00Z'},payload,secrets:['supersecret','Bearer hidden']});
  assert.equal(share.schema,SESSION_SHARE_SCHEMA);assert.equal(share.redacted,true);assert.equal(share.session.project,'talos');
  assert.equal(share.session.name,'[REDACTED_PATH]');assert.equal(share.session.delegatedTask,'[REDACTED_PATH]');
  assert.deepEqual(share.session.tags,['release']);assert.equal(share.session.pinned,true);
  const text=JSON.stringify(share);
  for(const forbidden of ['/home/alice/private/talos','/Users/Alice/My Project/private.txt','C:\\Users\\alice\\private','\\\\server\\team share\\private.txt','supersecret','Bearer hidden','projectRoot','cartellaBase'])assert.equal(text.includes(forbidden),false,forbidden);
  assert.equal(share.events.some((event:any)=>event?.type==='ApprovalRequested'),false);
  const out=join(dir,'share.json');await writeSafeSessionShare(out,share);
  const written=await readFile(out,'utf8');assert.match(written,/talos\.cli\.session-share\.v1/u);assert.match(written,/REDACTED/u);
  if(process.platform!=='win32')assert.equal((await stat(out)).mode&0o077,0);
});


test('M6-B safe share writer rejects unredacted paths and pending approvals even from direct callers',async(t)=>{
  const dir=await mkdtemp(join(tmpdir(),'talos-session-share-invalid-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const base:any={schema:SESSION_SHARE_SCHEMA,redacted:true,createdAt:'2026-09-20T10:00:00Z',session:{id:'s1',name:'safe',project:null,model:null,parentId:null,depth:0,delegatedTask:null,forkedFrom:null,startedAt:null,updatedAt:null,endedAt:null,outcome:'completed',interrupted:false,usage:null,delegationOutcome:null,delegationEvidence:null,tags:[],pinned:false},events:[]};
  await assert.rejects(()=>writeSafeSessionShare(join(dir,'path.json'),{...base,events:[{type:'TextMessageContent',delta:'read /private/work/file.txt'}]}),(error:any)=>error?.code==='SESSION_SHARE_INVALID');
  await assert.rejects(()=>writeSafeSessionShare(join(dir,'approval.json'),{...base,events:[{type:'ApprovalRequested',requestId:'r1'}]}),(error:any)=>error?.code==='SESSION_SHARE_INVALID');
});

/*
 * M8-20 (PC 0.2.8, condition C7): the kernel names a saved long output by its full path under `<sessionsRoot>/uscite/<id>/`, which
 * holds the user folder. The shared file keeps the result with `<saved-output>/` and names no user; any other private path is still
 * redacted whole, a `~` path included.
 */
test('M8-20: a saved output is shared as <saved-output>/name, and no user folder reaches the file',async(t)=>{
  const dir=await mkdtemp(join(tmpdir(),'talos-session-share-m8-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const home=process.platform==='win32'?'C:\\Users\\Mario Rossi':'/home/mario';
  const sessionsRoot=join(home,process.platform==='win32'?'AppData\\Local\\TALOS-CLI\\sessions':'.local/state/talos-cli/sessions');
  const savedOutputRoot=join(sessionsRoot,'uscite');
  const file=join(savedOutputRoot,'s1','shell-0123456789ab.txt');
  const notice=`[TALOS saved this output: 50,000 characters, 2,500 lines. Shown here: the first 40 and the last 60 lines. Full output: "${file}". Read the omitted middle with leggi, or search it with cerca; do not re-run the command to see it.]\n`;
  const summary:any={id:'s1',name:'saved',project:'talos',model:'m',depth:0,outcome:'completed',interrupted:false,delegatedTask:`summarise ${file}`};
  const payload={eventi:[
    {type:'ToolCallResult',toolCallId:'t1',content:`exit 0 [sandbox: none]\n${notice}<<<TALOS_DATA id=0123456789ab from="shell">>>\nline\n<<<END_TALOS_DATA id=0123456789ab>>>`,uscitaSalvata:{percorso:file,caratteri:50000,righe:2500}},
    {type:'TextMessageContent',delta:`see ${join(home,'Documents','private.txt')}`},
    {type:'TextMessageContent',delta:`and ${file.toUpperCase()}`},
  ]};
  const share=buildSafeSessionShare({summary,payload,savedOutputRoot,home});
  const text=JSON.stringify(share);
  for(const forbidden of ['Mario Rossi','mario','Users',savedOutputRoot])assert.equal(text.toLowerCase().includes(forbidden.toLowerCase()),false,forbidden);
  const [result,other,upper]=share.events as any[];
  assert.match(result.content,/Full output: "<saved-output>\/shell-0123456789ab\.txt"/u,'the notice keeps the file\'s name');
  assert.match(result.content,/^exit 0 \[sandbox: none\]\n\[TALOS saved this output/u);
  assert.equal(result.uscitaSalvata.percorso,'<saved-output>/shell-0123456789ab.txt');
  assert.equal(other.delta,'[REDACTED_PATH]','any other private path is redacted whole, as before');
  assert.equal(upper.delta,process.platform==='win32'?'and <saved-output>/SHELL-0123456789AB.TXT':'[REDACTED_PATH]','Windows paths are compared without case');
  assert.equal(share.session.delegatedTask,'summarise <saved-output>/shell-0123456789ab.txt','the summary text is masked BEFORE the path check, as the events');
  const sep=process.platform==='win32'?'\\':'/';
  assert.equal(privateFolderMask({home})(`open ${home}${sep}Documents${sep}x.txt`),`open ~${sep}Documents${sep}x.txt`,'the user folder becomes ~');
  assert.equal(privateFolderMask({home})(`${home}-other${sep}x`),`${home}-other${sep}x`,'only the folder itself, never a longer name');
  const out=join(dir,'share.json');await writeSafeSessionShare(out,share);
  assert.equal((await readFile(out,'utf8')).includes('Rossi'),false);
});

test('M8-20: without the folder the share is as before, and <saved-output>/ never hides a path written after it',()=>{
  const summary:any={id:'s1',depth:0,outcome:'completed',interrupted:false};
  const home=process.platform==='win32'?'C:\\Users\\Mario':'/home/mario';
  const file=join(home,'x','uscite','s1','a.txt');
  const before=buildSafeSessionShare({summary,payload:{eventi:[{type:'TextMessageContent',delta:`see ${file}`}]},home:null});
  assert.equal((before.events[0] as any).delta,'[REDACTED_PATH]');
  for(const delta of ['<saved-output>//etc/passwd','<saved-output>/a.txt C:\\Windows\\x','~/notes.txt','see ~\\notes.txt'])
    assert.equal((buildSafeSessionShare({summary,payload:{eventi:[{type:'TextMessageContent',delta}]}}).events[0] as any).delta,'[REDACTED_PATH]',delta);
  assert.equal((buildSafeSessionShare({summary,payload:{eventi:[{type:'TextMessageContent',delta:'<saved-output>/a.txt'}]}}).events[0] as any).delta,'<saved-output>/a.txt');
});
