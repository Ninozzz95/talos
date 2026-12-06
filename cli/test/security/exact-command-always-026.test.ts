/*
 * Desktop 0.2.6 «Always for this exact command» («Sempre per questo comando esatto»), aligned on the CLI 0.7.2 (decision 296, the
 * aligned-fixes rule). On the PC the card of a shell command that writes (the kernel's `comandoEsatto`, v2 `exactCommand`) offers
 * that button in place of «for this session» (frontend legacy/app.js:18854) and answers it with `ambito: 'comando'` (app.js:19013).
 * The registry keeps the line and folder THE CARD carries, only from the person's yes (session-registry.mjs, `comandiEsatti`), for
 * the session only; the kernel then lets that same line in that same folder run with no card (talosHarness.mjs
 * `verificaPermessoScrittura`, `esatto`), and any other line or folder asks again. Nothing goes to the settings: no Bash(*) rule, no
 * prefix. After the merge of the 0.2.6 kernel the CLI's card of such a command offered only Allow once and Deny.
 * Sources: Codex core/src/tools/approvals.rs:298 (the session approval key holds the canonical command and its cwd); Hermes
 * approval/floors.py:240 (an allowlist entry matches the exact command text).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {createApprovalCoordinator,decisionFromChoice} from '../../src/tui/approval.ts';
import {approvalChoicesFor,approvalDefaultSelected,approvalKeyOutcome,approvalClickChoice} from '../../src/tui/overlays/approval-dialog.ts';
import {t} from '../../src/i18n/index.ts';

let repo=join(process.cwd(),'..');while(!existsSync(join(repo,'harness-ui','src'))&&dirname(repo)!==repo)repo=dirname(repo);
const kernel:any=await import(pathToFileURL(join(repo,'harness-ui','src','kernel','talosHarness.mjs')).href);
const {createSessionRegistry}:any=await import(pathToFileURL(join(repo,'harness-ui','src','session-registry.mjs')).href);

const root=realpathSync.native(mkdtempSync(join(tmpdir(),'talos-cli-exact-command-')));
const project=join(root,'project'),other=join(root,'other');
for(const dir of [project,other])mkdirSync(dir,{recursive:true});
for(const dir of [project,other])writeFileSync(join(dir,'package.json'),'{"name":"x","scripts":{"build":"node -e 0"}}\n');
const COMMAND='npm run build';

/* The kernel's own gate, as the CLI's registry calls it: «On request», no per-tool map. No command runs: the strings are text for the gate. */
async function gate(comando:string,cartella=project,consensiSessione?:unknown){
  const cards:Record<string,unknown>[]=[];
  const outcome=await kernel.verificaPermessoScrittura({tipo:'shell',toolCallId:'c1',comando},{livelloAccesso:'su-richiesta',cartella,...(consensiSessione?{consensiSessione}:{}),chiediApprovazioneFn:async(azione:Record<string,unknown>)=>{cards.push({...azione});return false;}});
  return{outcome,cards};
}
async function kernelCard(comando:string,cartella=project){const {cards}=await gate(comando,cartella);assert.equal(cards.length,1,`the kernel asked no card for ${comando}`);return cards[0]!;}
const actions=(card:Record<string,unknown>)=>approvalChoicesFor(permissionActionFromApproval({azione:card} as any)).map(row=>row.action);

/* The real registry of the kernel, as the CLI holds it (session-facade.ts answerApproval): its pending card, its session's yeses */
async function scene(t:any,card:Record<string,unknown>){
  const runs:any[]=[];
  const registry=createSessionRegistry({cartellaStore:mkdtempSync(join(root,'store-')),modello:'m',chiave:'k',cartellaEsisteFn:()=>true,
    preparaEsecuzioneFn:()=>({cartella:project,comandoProva:null,task:{id:'task',consegna:'x'}}),
    avviaSessioneFn:(input:any)=>{input.onEvento({type:'RunStarted',threadId:'t',runId:'r'});runs.push(input);return new Promise(()=>{});}});
  t.after(()=>registry.chiudi?.());
  const {sessionId}=registry.avvia('task',{permessiScelto:'On request',modalitaOperativaScelta:'normale'});
  const asked=runs[0].chiediApprovazioneFn(card);
  await new Promise(resolve=>setTimeout(resolve,10));
  const answers:unknown[]=[];
  const answer=async(sid:string,rid:string,approved:boolean,motive?:unknown)=>{answers.push(motive===undefined?[approved]:[approved,motive]);const x=motive===undefined?registry.rispondiApprovazione(sid,rid,approved):registry.rispondiApprovazione(sid,rid,approved,motive);if(x?.erroreAvvio)throw Object.assign(new Error(x.erroreAvvio),{code:x.code});};
  return{registry,sessionId,asked,run:runs[0],requestId:registry.domandaInAttesa(sessionId)?.requestId as string,answers,answer};
}

test('EXACT-026: the card of a command that writes offers «Always for this exact command» between Allow once and Deny',async()=>{
  const card=await kernelCard(COMMAND);
  assert.equal(typeof card.comandoEsatto,'string','the kernel marks the card');
  const choices=approvalChoicesFor(permissionActionFromApproval({azione:card} as any));
  assert.deepEqual(choices.map(row=>row.action),['approval-once','approval-exact-command','approval-deny-once']);
  assert.equal(t(choices[1]!.label),'Always for this exact command');
  /* Deny stays the highlighted one; [2] answers the exact command, [3] denies; a click on the second row answers it too */
  assert.equal(choices[approvalDefaultSelected(choices)]!.action,'approval-deny-once');
  assert.deepEqual(approvalKeyOutcome('approval-session',{expanded:false,selected:2,escape:false,choices}),{kind:'answer',choice:'allow-command',stop:false});
  assert.deepEqual(approvalKeyOutcome('approval-always',{expanded:false,selected:2,escape:false,choices}),{kind:'answer',choice:'deny-once',stop:false});
  assert.equal(approvalClickChoice('aopt:1',choices),'allow-command');
  assert.deepEqual(decisionFromChoice('allow-command' as any),{kind:'command'});
  assert.equal(t('tool.why.command'),'you allowed this exact command for the session');
});

test('EXACT-026: after «always», the same line in the same folder runs with no card; one character more, or another folder, asks',async(tc)=>{
  const card=await kernelCard(COMMAND);
  const persisted:unknown[]=[];
  const engine=createPermissionEngine({projectRoot:project,rules:{allow:[],ask:[],deny:[]},mode:'default',persistRule:async(...args:unknown[])=>{persisted.push(args);}} as any);
  const s=await scene(tc,card);
  const coordinator=createApprovalCoordinator({engine,answer:s.answer,interactive:true,mode:'default'});
  const action=permissionActionFromApproval({azione:card} as any);
  const asked=await coordinator.request(s.sessionId,s.requestId,action);
  assert.equal(asked.pending,true,'the card is asked');
  await coordinator.resolve(s.requestId,'allow-command' as any);
  assert.deepEqual(s.answers,[[true,{ambito:'comando'}]],'the kernel hears a yes for this exact command');
  assert.equal(await s.asked,true);
  assert.deepEqual([...s.run.consensiSessione.comandiEsatti],[`${project}\n${COMMAND}`]);
  /* the same line (spaces at the end aside) in the same folder: no card */
  for(const same of [COMMAND,`${COMMAND}  `]){
    const again=await gate(same,project,s.run.consensiSessione);
    assert.equal(again.cards.length,0,`${JSON.stringify(same)} asked again`);
    assert.equal(again.outcome?.consentito,true);
  }
  /* one character different, or another folder: the card again */
  for(const [line,folder] of [[`${COMMAND}s`,project],['npm run buil',project],['npm  run build',project],[COMMAND,other]] as const){
    const again=await gate(line,folder,s.run.consensiSessione);
    assert.equal(again.cards.length,1,`${line} in ${folder===project?'the project':'another folder'} ran with no card`);
  }
  /* nothing written in the settings, nothing kept by the CLI's engine: no rule, no session grant, no prefix */
  assert.deepEqual(persisted,[]);
  assert.equal((await engine.decide(action,{interactive:true,mode:'default'} as any)).kind,'ask','the CLI kept a grant of its own');
  assert.equal((await engine.decide(permissionActionFromApproval({azione:await kernelCard('npm run test')} as any),{interactive:true,mode:'default'} as any)).kind,'ask');
});

test('EXACT-026: the settings files are untouched; with nobody in front nothing changes',async()=>{
  const profile=mkdtempSync(join(root,'profile-'));
  const card=await kernelCard(COMMAND);
  const engine=createPermissionEngine({projectRoot:project,rules:{allow:[],ask:[],deny:[]},mode:'default'} as any);
  const s:any={answers:[] as unknown[]};
  const coordinator=createApprovalCoordinator({engine,answer:async(...args:unknown[])=>{s.answers.push(args);},interactive:true,mode:'default'});
  await coordinator.request('s1','r1',permissionActionFromApproval({azione:card} as any));
  await coordinator.resolve('r1','allow-command' as any);
  assert.deepEqual(readdirSync(profile),[]);
  assert.deepEqual(readdirSync(project).sort(),['package.json']);
  /* with nobody in front (headless, automations) the card is refused as before */
  const alone:any=await engine.decide(permissionActionFromApproval({azione:card} as any),{interactive:false,mode:'default'} as any);
  assert.equal(alone.kind,'deny');
  /* a caller cannot hand the scope in by itself: only the choice sends it, and only on a card the kernel marked */
  await coordinator.request('s1','r2',permissionActionFromApproval({azione:card} as any));
  await assert.rejects(coordinator.resolve('r2','allow-once',{ambito:'comando'} as any),/APPROVAL_SCOPE_NOT_ALLOWED/u);
  const plain=permissionActionFromApproval({azione:{tipo:'shell',toolCallId:'c9',comando:'npm run build'}} as any);
  await coordinator.request('s1','r3',plain);
  await coordinator.resolve('r3','allow-command' as any);
  assert.deepEqual(s.answers.at(-1),['s1','r3',true],'a card without the kernel\'s exact line gets a plain yes for this call, never more');
  /* the choice itself keeps nothing in the CLI, also on a card without the kernel's «always is not enough» beside the exact line */
  const persisted:unknown[]=[];
  const bare=createPermissionEngine({projectRoot:project,rules:{allow:[],ask:[],deny:[]},mode:'default',persistRule:async(...args:unknown[])=>{persisted.push(args);}} as any);
  const bareCoordinator=createApprovalCoordinator({engine:bare,answer:async()=>{},interactive:true,mode:'default'});
  const lone=permissionActionFromApproval({azione:{tipo:'shell',toolCallId:'c8',comando:COMMAND,comandoEsatto:`${project}\n${COMMAND}`}} as any);
  assert.equal(lone.alwaysNotEnough,undefined);
  assert.equal((await bareCoordinator.request('s1','r4',lone)).pending,true);
  await bareCoordinator.resolve('r4','allow-command' as any);
  assert.deepEqual(persisted,[],'the exact command wrote a rule');
  assert.equal((await bare.decide(lone,{interactive:true,mode:'default'} as any)).kind,'ask','the exact command left a grant in the CLI');
});

test('EXACT-026: no «always» on the git settings\' card, nor on a read, nor on the other forced cards',async(tc)=>{
  /* a read: the CLI's four choices as before, no exact command */
  assert.ok(!actions(await kernelCard('cat package.json')).includes('approval-exact-command'));
  /* the git card (gitEsegue): once or deny */
  const repoDir=mkdtempSync(join(root,'git-'));
  const git=(...args:string[])=>spawnSync('git',args,{cwd:repoDir,encoding:'utf8',windowsHide:true});
  if(git('init','-q').status!==0){tc.skip('git is not available here');return;}
  assert.equal(git('config','core.fsmonitor','node -e 0').status,0);
  const gitCard=await kernelCard('git status',repoDir);
  assert.equal(gitCard.gitEsegue,true);
  assert.deepEqual(actions(gitCard),['approval-once','approval-deny-once']);
  /* even if a card carried both marks, the git one wins */
  assert.deepEqual(actions({...gitCard,comandoEsatto:`${repoDir}\ngit status`}),['approval-once','approval-deny-once']);
  /* a control file's card, a critical deletion, a call written as text: once or deny, never the exact command */
  for(const extra of [{fileDiControllo:true},{cancellazioneCritica:{percorso:'C:\\',motivo:'radice'}},{semprePersona:true},{rete:true}]){
    assert.ok(!actions({tipo:'shell',toolCallId:'c1',comando:COMMAND,sempreNonBasta:true,comandoEsatto:`${project}\n${COMMAND}`,...extra}).includes('approval-exact-command'),JSON.stringify(extra));
  }
});
