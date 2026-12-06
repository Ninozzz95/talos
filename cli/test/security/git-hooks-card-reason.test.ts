/*
 * Job 06g-bis (judge 30/11/2026): the kernel's card of a command that changes the git hooks or the git configuration of the project
 * (harness-ui session-registry.mjs `cancelloShellDeiGanciDiGit`) carries `fileDiControllo` AND `ganciDiGit`. The CLI read only the
 * first, so its card said «names a TALOS computer use settings file» for `git config core.hooksPath …`. The reason must be the one the
 * desktop shows for the same card (frontend i18n `app.approval.wantsRunCommandGitHooks`, app.js:2862), and the card must stay one
 * card that only the person answers, once (decision 373 discipline, registry row 46).
 * Sources: Hermes tools/approval.py:1258 (the reason is shown beside the command), Codex codex-rs/protocol/src/approvals.rs:365-376.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {approvalChoicesFor,approvalDialogModel} from '../../src/tui/overlays/approval-dialog.ts';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';

const ROOT=process.platform==='win32'?'C:\\project':'/project';
const COMMAND='git config core.hooksPath .hooks';
const HOOKS_CARD={tipo:'shell',comando:COMMAND,fileDiControllo:true,ganciDiGit:true,sempreNonBasta:true};
const CU_CARD={tipo:'shell',comando:'type .computer-use-luoghi.json',fileDiControllo:true,sempreNonBasta:true};
const hooks=()=>permissionActionFromApproval({azione:{...HOOKS_CARD}} as any);
const engine=(rules:any={allow:[],ask:[],deny:[]},mode='default')=>createPermissionEngine({projectRoot:ROOT,rules,mode} as any);
const ALLOW_ALL={allow:['Bash(*)','Write(*)','Edit(*)'],ask:[],deny:[]};
/* the desktop's words (app.js:2862), with a full stop: here the command is not printed after the sentence */
const HOOKS_WHY='It wants to run a command that changes the git settings of this project: they can start programs later, when you use git. Only you can allow it, one time.';
const CU_WHY='This command names a TALOS computer use settings file (.computer-use-impostazione.json or .computer-use-luoghi.json): only the person can allow it, once.';

test('the kernel\'s git hooks mark reaches the action, in its name and in the v2 one; only a real true',()=>{
  assert.equal(hooks().gitHooks,true);assert.equal(hooks().controlFile,true);
  assert.equal(permissionActionFromApproval({action:{tool:'shell',command:COMMAND,controlFile:true,gitHooks:true}} as any).gitHooks,true);
  assert.equal(permissionActionFromApproval({azione:{...CU_CARD}} as any).gitHooks,undefined);
  assert.equal(permissionActionFromApproval({azione:{...HOOKS_CARD,ganciDiGit:'true'}} as any).gitHooks,undefined,'only a real true');
  assert.equal(permissionActionFromApproval({azione:{tipo:'shell',comando:COMMAND,ganciDiGit:true}} as any).gitHooks,undefined,'only on a control file card');
  const v2=createV2EventBridge('s-1',()=>'2026-11-30T10:00:00.000Z').translate({type:'ApprovalRequested',_sequenza:1,requestId:'q1',azione:{...HOOKS_CARD}} as any)?.data as any;
  assert.equal(v2.action.gitHooks,true);assert.equal(Object.hasOwn(v2.action,'ganciDiGit'),false);
  assert.equal(permissionActionFromApproval(v2).gitHooks,true);
});

test('every mode asks the person with the desktop\'s reason for git settings, never the computer use one',async()=>{
  for(const mode of ['default','acceptEdits','bypassPermissions'] as const){
    const d:any=await engine(ALLOW_ALL,mode).decide(hooks(),{interactive:true,mode} as any);
    assert.equal(d.kind,'ask',`${mode}: ${JSON.stringify(d)}`);assert.equal(d.reason,HOOKS_WHY,mode);
    const cu:any=await engine(ALLOW_ALL,mode).decide(permissionActionFromApproval({azione:{...CU_CARD}} as any),{interactive:true,mode} as any);
    assert.equal(cu.reason,CU_WHY,`${mode}: the computer use card keeps its own words`);
  }
});

test('with nobody in front it is refused, saying it is about the git settings',async()=>{
  for(const [interactive,mode] of [[false,'bypassPermissions'],[true,'dontAsk'],[false,'default']] as const){
    const d:any=await engine(ALLOW_ALL,mode).decide(hooks(),{interactive,mode} as any);
    assert.equal(d.kind,'deny');assert.equal(d.code,'CONTROL_FILE_NEEDS_PERSON');
    assert.match(d.message,/git settings of this project/u);assert.doesNotMatch(d.message,/computer use/u);
  }
});

test('one card, once or deny, and the full review shows no kernel key',()=>{
  assert.deepEqual(approvalChoicesFor(hooks()).map(row=>row.action),['approval-once','approval-deny-once']);
  const pending:any={requestId:'q1',sessionId:'s-1',action:hooks(),rawPayload:{...HOOKS_CARD},reason:HOOKS_WHY};
  const model=approvalDialogModel(pending,{expanded:true});
  assert.equal(model.reason,HOOKS_WHY);
  assert.doesNotMatch(model.fullPayload,/ganciDiGit|gitHooks|fileDiControllo/u);
});
