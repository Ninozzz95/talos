/*
 * CLI 0.7.2 round 3 (the Desktop's cross-check of f456c1e4f): a caller that hands an answer's scope in by itself gets
 * APPROVAL_SCOPE_NOT_ALLOWED for the tool's scope, the group's scope and now the exact command's scope (tui/approval.ts). The words
 * shown for that code spoke only of «the whole tool» and of key 6, which the card of a shell command that writes does not have
 * (approval-dialog.ts EXACT_COMMAND_CARD: [1] Allow once, [2] Always for this exact command, [3] Deny). The words must be true on
 * every card the code can come from: no scope named that was not asked, no key or choice the card does not show.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {createApprovalCoordinator} from '../../src/tui/approval.ts';
import {approvalChoicesFor} from '../../src/tui/overlays/approval-dialog.ts';
import {describeError} from '../../src/i18n/error-view.ts';

const ROOT=process.cwd();
const card=(azione:Record<string,unknown>)=>permissionActionFromApproval({azione} as any) as any;
const CASES=[
  {scope:'comando',action:card({tipo:'shell',toolCallId:'c1',comando:'npm run build',comandoEsatto:`${ROOT}\nnpm run build`})},
  {scope:'strumento',action:card({tipo:'mcp_tool',nome:'mcp__fintoserver__crea',server:'fintoserver',attrezzo:'crea',toolCallId:'c2'})},
  {scope:'risposta',action:card({tipo:'mcp_tool',nome:'mcp__fintoserver__crea',server:'fintoserver',attrezzo:'crea',toolCallId:'c3'})},
];

test('SCOPE-TEXT-026: the words of a refused scope are true on the card it came from',async()=>{
  for(const {scope,action} of CASES){
    const answers:unknown[][]=[];
    const engine=createPermissionEngine({projectRoot:ROOT,rules:{allow:[],ask:[],deny:[]},mode:'default'} as any);
    const coordinator=createApprovalCoordinator({engine,answer:async(...args:unknown[])=>{answers.push(args);},interactive:true,mode:'default'});
    assert.equal((await coordinator.request('s1','r1',action)).pending,true,scope);
    let refused:unknown;
    await assert.rejects(coordinator.resolve('r1','allow-once',{ambito:scope} as any),(error:unknown)=>{refused=error;return /APPROVAL_SCOPE_NOT_ALLOWED/u.test(String(error));});
    const view=describeError(refused);
    assert.equal(view.code,'APPROVAL_SCOPE_NOT_ALLOWED',scope);
    const said=`${view.what} ${view.todo??''}`;
    /* the scope that was refused, not always the tool's */
    if(scope!=='strumento')assert.doesNotMatch(said,/whole tool|this tool/iu,`${scope}: the words name the tool's scope: ${said}`);
    /* only the keys this card shows */
    const digits=new Set(approvalChoicesFor(action).map(row=>row.digit));
    for(const digit of said.match(/\b\d\b/gu)??[])assert.ok(digits.has(digit),`${scope}: the words name key ${digit}, the card shows ${[...digits].join(',')}: ${said}`);
    /* only the choices this card shows: the card of a command that writes has no «for this session» */
    if(!approvalChoicesFor(action).some(row=>row.action==='approval-session'))assert.doesNotMatch(said,/session/iu,`${scope}: the words name «this session»: ${said}`);
    /* «the card is still open» is true: nothing was said to the kernel and the card still takes an answer */
    assert.deepEqual(answers,[],scope);
    await coordinator.resolve('r1','allow-once');
    assert.deepEqual(answers,[['s1','r1',true]],scope);
  }
  /* the card of the exact command is the one the Desktop read: Allow once, Always for this exact command, Deny */
  assert.deepEqual(approvalChoicesFor(CASES[0]!.action).map(row=>row.digit),['1','2','3']);
});
