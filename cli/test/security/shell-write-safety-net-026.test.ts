/*
 * Desktop 0.2.6 safety net, aligned on the CLI 0.7.2 (decision 296, the aligned-fixes rule: one line for PC and CLI). On the PC,
 * with the level «On request» and «always» on the shell, a shell command runs on its own only when Read only reads it as a read
 * (kernel 0a5cc7878, 9bb0183b0): a command that writes asks its card, and only «Always for this exact command» answers it.
 * The CLI gives the kernel «On request» in every mode but plan (F-P-001) and its «always» for the shell is an allow rule for every
 * command (`Bash(*)`). Measured on 779690fc1: `touch out.txt`, `mkdir out` and `npm run build` with `Bash(*)` in «Ask before edits» ran
 * with no card, because the kernel's card carried no mark and the rule answered it (`echo x > out.txt` is refused there by the CLI's
 * own splitter, which does not judge a redirection, so it never ran). Now the kernel marks the card (`comandoEsatto`, v2 `exactCommand`)
 * and the CLI's engine does not let a rule for every command answer it: the card asks. A rule the person wrote for that command
 * still answers it (the CLI's spelling of «this exact command»), and a command that just reads passes as before.
 * The same for the git card (kernel 8251c4cd2, `gitEsegue`, v2 `gitRuns`): a git read that the folder's git settings would make
 * run a program asks the person in every mode; no rule and no mode answers it.
 * Sources: Hermes approval/floors.py:240 (an allowlist entry matches the exact command text); Codex core/src/tools/approvals.rs:298
 * (the session approval key holds the canonical command and its cwd); Codex shell-command/src/bash.rs:27 (redirections make a
 * command unknown, so it is not auto-approved); Codex git-utils/src/fsmonitor.rs:3 (repository configuration cannot select an
 * executable helper).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';
import {approvalChoicesFor} from '../../src/tui/overlays/approval-dialog.ts';

let repo=join(process.cwd(),'..');while(!existsSync(join(repo,'harness-ui','src'))&&dirname(repo)!==repo)repo=dirname(repo);
const kernel:any=await import(pathToFileURL(join(repo,'harness-ui','src','kernel','talosHarness.mjs')).href);

const project=mkdtempSync(join(tmpdir(),'talos-cli-safety-net-'));
writeFileSync(join(project,'package.json'),'{"name":"x","scripts":{"build":"node -e 0"}}\n');

/* The card the kernel asks the CLI for, exactly as the CLI's registry gives the gate: «On request», no per-tool map, the project folder */
async function kernelCard(comando:string,cartella=project){
  let card:Record<string,unknown>|null=null;
  await kernel.verificaPermessoScrittura({tipo:'shell',toolCallId:'c1',comando},{livelloAccesso:'su-richiesta',cartella,chiediApprovazioneFn:async(azione:Record<string,unknown>)=>{card={...azione};return false;}});
  assert.ok(card,`the kernel asked no card for ${comando}`);
  return card as Record<string,unknown>;
}
const engine=(allow:string[],mode='default')=>createPermissionEngine({projectRoot:project,rules:{allow,ask:[],deny:[]},mode} as any);
const decide=async(card:Record<string,unknown>,allow:string[],mode='default',interactive=true)=>
  (await engine(allow,mode).decide(permissionActionFromApproval({azione:card} as any),{interactive,mode} as any)).kind;

test('SAFETY-NET-026: with «always» on the shell (Bash(*)) in Ask before edits, a command that writes asks its card',async()=>{
  for(const comando of ['touch out.txt','mkdir out','npm run build']){
    const card=await kernelCard(comando);
    assert.equal(await decide(card,['Bash(*)']),'ask',`${comando}: Bash(*) answered a command that writes`);
    /* with nobody in front it is refused, never run */
    assert.equal(await decide(card,['Bash(*)'],'default',false),'deny',`${comando} with nobody in front`);
  }
  /* a redirection is a composition the CLI's own splitter does not judge: outside Full access it is refused, at 779690fc1 too, and never runs on its own */
  assert.equal(await decide(await kernelCard('echo x > out.txt'),['Bash(*)']),'deny');
});

test('SAFETY-NET-026, the other way: a command that just reads passes with Bash(*), and a rule for the exact command still answers',async()=>{
  assert.equal(await decide(await kernelCard('cat package.json'),['Bash(*)']),'allow','a read gained a card');
  assert.equal(await decide(await kernelCard('npm run build'),['Bash(npm run build)']),'allow','the rule for this exact command no longer answers');
  /* Full access is the person's choice: the kernel's card there carries no mark (`accessoPienoDellOspite`), and a marked one still runs */
  assert.equal(await decide(await kernelCard('touch out.txt'),['Bash(*)'],'bypassPermissions'),'allow');
});

test('SAFETY-NET-026: v2 names the marks in English and the CLI reads them in both spellings',async()=>{
  const card=await kernelCard('touch out.txt');
  const v2=(createV2EventBridge('s-1',()=>'2026-12-05T10:00:00.000Z').translate({type:'ApprovalRequested',_sequenza:1,requestId:'q1',azione:structuredClone(card)} as any)?.data as any).action;
  assert.doesNotMatch(JSON.stringify(v2),/comandoEsatto|gitEsegue|sempreNonBasta/u);
  assert.equal(permissionActionFromApproval({azione:card} as any).shellWrites,true);
  assert.equal(permissionActionFromApproval(v2).shellWrites,true);
  /* round 2: the marked card offers «Always for this exact command» between Allow once and Deny (exact-command-always-026.test.ts) */
  assert.deepEqual(approvalChoicesFor(permissionActionFromApproval({azione:card} as any)).map(row=>row.action),['approval-once','approval-exact-command','approval-deny-once']);
  assert.deepEqual(approvalChoicesFor(permissionActionFromApproval(v2)).map(row=>row.action),['approval-once','approval-exact-command','approval-deny-once']);
});

test('SAFETY-NET-026: a git read that the folder\'s git settings would make run a program asks in every mode, no rule answers it',async(t)=>{
  const repoDir=mkdtempSync(join(tmpdir(),'talos-cli-git-runs-'));
  const git=(...args:string[])=>spawnSync('git',args,{cwd:repoDir,encoding:'utf8',windowsHide:true});
  if(git('init','-q').status!==0){t.skip('git is not available here');return;}
  assert.equal(git('config','core.fsmonitor','node -e 0').status,0);
  const card=await kernelCard('git status',repoDir);
  assert.equal(card.gitEsegue,true,'the kernel marks the git card');
  const engineIn=(mode:string)=>createPermissionEngine({projectRoot:repoDir,rules:{allow:['Bash(git status)'],ask:[],deny:[]},mode} as any);
  for(const mode of ['default','acceptEdits','bypassPermissions','plan']){
    const d:any=await engineIn(mode).decide(permissionActionFromApproval({azione:card} as any),{interactive:true,mode} as any);
    assert.equal(d.kind,'ask',`${mode}: the git card was answered without the person`);
    assert.match(d.reason,/git settings of this folder/u);
  }
  const alone:any=await engineIn('default').decide(permissionActionFromApproval({azione:card} as any),{interactive:false,mode:'default'} as any);
  assert.equal(alone.kind,'deny');
});
