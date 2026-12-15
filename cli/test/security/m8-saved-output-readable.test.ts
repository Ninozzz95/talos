/*
 * M8 (PC 0.2.8, condition C2): the kernel saves a long tool output ONCE, under `<sessionsRoot>/uscite/<sessionId>/`
 * (harness-ui session-store.mjs `cartellaUsciteDi`), and the notice tells the model to read that file. The session that owns the
 * folder reads it without a card, in every mode, with the same lexical and realpath check as the C-006 folder
 * (evaluate.ts `insideReadable`); never another session's folder, never a write, never through a link that leads outside.
 */
import assert from 'node:assert/strict';import test from 'node:test';
import {mkdtempSync,mkdirSync,readFileSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {collectHeadlessRun} from '../../src/headless/run.ts';
import {RE_USCITA_SALVATA,SAVED_OUTPUT_FOLDER,readPageOf,savedOutputRoot,withoutSavedOutputNotice} from '../../src/runtime/output-store.ts';
import type {PermissionAction,PermissionMode} from '../../src/security/types.ts';

const NAME='shell-0123456789ab.txt';
function layout(){
  const base=mkdtempSync(join(tmpdir(),'talos-m8-'));
  const project=join(base,'project');mkdirSync(project);
  const sessionsRoot=join(base,'.local','state','talos-cli','sessions');
  const root=savedOutputRoot(sessionsRoot);
  for(const session of ['s1','s2']){mkdirSync(join(root,session),{recursive:true});writeFileSync(join(root,session,NAME),'full output\n');}
  const outside=join(base,'outside');mkdirSync(outside);writeFileSync(join(outside,NAME),'not a saved output\n');
  return{base,project,sessionsRoot,root,outside,file:(session:string)=>join(root,session,NAME)};
}
const engineFor=(project:string,root:string|undefined)=>createPermissionEngine({projectRoot:project,rules:{allow:[],ask:[],deny:[]},...(root?{savedOutputRoot:root}:{})});
const decide=(project:string,root:string|undefined,action:PermissionAction,sessionId:string|undefined,mode:PermissionMode='default',interactive=false)=>engineFor(project,root).decide(action,{interactive,mode,...(sessionId?{sessionId}:{})});

test('M8-17: the saved-outputs folder is <sessionsRoot>/uscite, as the kernel names it',()=>{
  const {sessionsRoot,root}=layout();
  assert.equal(SAVED_OUTPUT_FOLDER,'uscite');
  assert.equal(root,join(sessionsRoot,'uscite'));
});

test('M8-17: the owning session reads its saved output without a card, in every mode, with Read, cat and type',async()=>{
  const {project,root,file}=layout();
  for(const mode of ['default','dontAsk','plan','acceptEdits'] as const){
    assert.equal((await decide(project,root,{tool:'Read',resource:file('s1'),sensitive:'outside-hidden'},'s1',mode)).kind,'allow',`Read, ${mode}`);
    assert.equal((await decide(project,root,{tool:'Bash',command:`cat "${file('s1')}" | sed -n '1,200p'`,sensitive:'outside-hidden'},'s1',mode)).kind,'allow',`cat, ${mode}`);
    if(process.platform==='win32')assert.equal((await decide(project,root,{tool:'Bash',command:`type "${file('s1')}"`,sensitive:'outside-hidden'},'s1',mode,true)).kind,'allow',`type, ${mode}`);
  }
});

test('M8-17: never another session\'s folder, never a write, never without a session or the root',async()=>{
  const {project,root,file}=layout();
  const refused=async(action:PermissionAction,sessionId:string|undefined,withRoot=true)=>assert.equal((await decide(project,withRoot?root:undefined,action,sessionId)).kind,'deny',JSON.stringify({action,sessionId,withRoot}));
  await refused({tool:'Read',resource:file('s2')},'s1');
  await refused({tool:'Bash',command:`cat "${file('s2')}"`},'s1');
  await refused({tool:'Bash',command:`cat "${join(root,'s1','..','s2',NAME)}"`},'s1');
  await refused({tool:'Write',resource:file('s1')},'s1');
  await refused({tool:'Bash',command:`rm "${file('s1')}"`},'s1');
  await refused({tool:'Read',resource:file('s1')},undefined);
  await refused({tool:'Read',resource:file('s1')},'s1',false);
  await refused({tool:'Read',resource:file('s2')},'s1/../s2');
  /* mutant C2-3: an id that is not a session's name never opens the root or another folder (`.` would be the whole root) */
  await refused({tool:'Read',resource:file('s2')},'.');
  await refused({tool:'Read',resource:file('s2')},'/s2');
  await refused({tool:'Read',resource:file('s2')},'./s2');
  await refused({tool:'Read',resource:join(root,NAME)},'s1');
});

test('M8-17: a link inside the own folder that leads outside is judged where it leads (a card, not a yes)',async()=>{
  const {project,root,outside}=layout();
  symlinkSync(outside,join(root,'s1','elsewhere'),'junction');
  symlinkSync(join(root,'s2'),join(root,'s1','other'),'junction');
  for(const target of [join(root,'s1','elsewhere',NAME),join(root,'s1','other',NAME)]){
    assert.equal((await decide(project,root,{tool:'Read',resource:target},'s1')).kind,'deny',target);
    assert.equal((await decide(project,root,{tool:'Bash',command:`cat "${target}"`},'s1')).kind,'deny',target);
    assert.equal((await decide(project,root,{tool:'Read',resource:target},'s1','default',true)).kind,'ask',`${target}: the person decides`);
  }
});

for(const protocolVersion of ['v1','v2'] as const)test(`M8-17 headless ${protocolVersion}: reading the saved output is answered yes, without a denial`,async()=>{
  const {project,root,file}=layout();
  let sink:((event:unknown)=>void)|null=null;const answered:unknown[][]=[];
  const runtime:any={
    start:async()=>'s1',restore:async()=>({restored:0,total:0}),resume:async(x:string)=>x,fork:async()=>'',export:()=>null,close:async()=>{},cancel:async()=>{},
    subscribe(_id:string,next:(event:unknown)=>void){sink=next;queueMicrotask(()=>next({type:'ApprovalRequested',requestId:'r1',azione:{tipo:'shell',comando:`cat "${file('s1')}"`,segreto:{classe:'fuori-workspace-nascosto',percorso:file('s1'),frase:'…'}}}));return()=>{};},
    answerApproval:async(...args:unknown[])=>{answered.push(args);queueMicrotask(()=>sink?.({type:'RunFinished'}));},
  };
  const x:any=await collectHeadlessRun(runtime,{projectRoot:project,prompt:'x',model:'m',permissionMode:'default',permissionRules:{allow:[],ask:[],deny:[]},timeoutSeconds:20,savedOutputRoot:root,protocolVersion} as any);
  assert.deepEqual(answered[0]?.slice(0,3),['s1','r1',true]);
  assert.equal(x.result.ok,true);
  assert.equal('permissionDenials' in x.result,false);
});

test('M8 C2 plumbing: the CLI entry points give the engine the saved-outputs root next to the tool-output one',()=>{
  const read=(file:string)=>readFileSync(new URL(`../../src/${file}`,import.meta.url),'utf8');
  assert.match(read('main.ts'),/savedOutputRoot:savedOutputRoot\(paths\.sessionsRoot\)/u);
  assert.match(read('automations/cli-scheduler.ts'),/savedOutputRoot:savedOutputRoot\(input\.paths\.sessionsRoot\)/u);
  assert.match(read('tui/session-controller.ts'),/savedOutputRoot:savedOutputRoot\(paths\.sessionsRoot\)/u);
  assert.equal(read('headless/run.ts').match(/savedOutputRoot:input\.savedOutputRoot/gu)?.length,2);
});

test('M8 C3: the CLI copy of the notice is the kernel\'s, character for character',()=>{
  const kernel=readFileSync(new URL('../../../harness-ui/src/kernel/uscita-su-file.mjs',import.meta.url),'utf8');
  const line=kernel.split(/\r?\n/u).find(row=>row.startsWith('export const RE_USCITA_SALVATA'));
  assert.ok(line,'the kernel exports RE_USCITA_SALVATA');
  assert.equal(line!.replace(/^export const RE_USCITA_SALVATA = /u,'').trim(),String(RE_USCITA_SALVATA));
});

test('M8 C3: the notice is skipped only among the header lines, never in the output itself',()=>{
  const notice='[TALOS saved this output: 50,000 characters, 500 lines, in "C:\\s\\uscite\\s1\\shell-0123456789ab.txt". Read that file for the rest.]\n';
  const head='[shell output: Windows PowerShell]\nexit 0 [sandbox: none]\n';
  const body='<<<TALOS_DATA id=0123456789ab from="shell">>>\nline 1\n<<<END_TALOS_DATA id=0123456789ab>>>';
  assert.equal(withoutSavedOutputNotice(head+notice+body),head+body);
  assert.equal(withoutSavedOutputNotice(notice+body),body);
  assert.equal(withoutSavedOutputNotice('[TALOS could not save this output: the chat folder is full]\nrest'),'rest');
  /* quoted further down, inside the data, it is the command's own text */
  const quoted=head+body.replace('line 1',notice.trimEnd());
  assert.equal(withoutSavedOutputNotice(quoted),quoted);
  assert.equal(withoutSavedOutputNotice('plain text\n'+notice),'plain text\n'+notice);
});

test('M8-18: a paged read is unchanged, a saved-output notice never becomes a read header',()=>{
  const page='[TALOS read lines 1-2000 of 3000 in "a.txt"; ask for lines 2001-3000 to continue]\nx\n';
  assert.deepEqual(readPageOf(page),{shownLines:2000,totalLines:3000});
  assert.equal(readPageOf('[TALOS saved this output: 1 characters, 1 lines, in "x".]\n'+page),null);
});
