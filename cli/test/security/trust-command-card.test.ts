/*
 * Connector trust review, 22/12/2026: the kernel's card of a command that gives trust to a connector, a hook or an extension
 * (harness-ui session-registry.mjs, `fiducia-dalla-shell.mjs`) carries `fileDiControllo` and `daFiducia`. The CLI twin: the person answers
 * it once in every mode, Full access included, with the reason of the desktop; with nobody to ask it is refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {approvalChoicesFor,approvalDialogModel} from '../../src/tui/overlays/approval-dialog.ts';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';

const ROOT=process.platform==='win32'?'C:\\project':'/project';
const CARD={tipo:'shell',comando:'talos mcp trust x',fileDiControllo:true,daFiducia:true,sempreNonBasta:true};
const action=(card:any=CARD)=>permissionActionFromApproval({azione:{...card}} as any);
const ALLOW_ALL={allow:['Bash(*)','Write(*)','Edit(*)'],ask:[],deny:[]};
const engine=(mode:string)=>createPermissionEngine({projectRoot:ROOT,rules:ALLOW_ALL,mode} as any);

test('the mark reaches the action, in the kernel name and in the v2 one; only a real true on a control card',()=>{
  assert.equal(action().givesTrust,true);assert.equal(action().controlFile,true);
  assert.equal(action({...CARD,daFiducia:'true'}).givesTrust,undefined);
  assert.equal(action({...CARD,fileDiControllo:undefined}).givesTrust,undefined);
  const v2=createV2EventBridge('s-1',()=>'2026-12-22T10:00:00.000Z').translate({type:'ApprovalRequested',_sequenza:1,requestId:'q1',azione:{...CARD}} as any)?.data as any;
  assert.equal(v2.action.givesTrust,true);assert.equal(Object.hasOwn(v2.action,'daFiducia'),false);
  assert.equal(permissionActionFromApproval(v2).givesTrust,true);
});

test('every mode asks the person, with an allow rule for everything and in Full access too',async()=>{
  for(const mode of ['default','acceptEdits','bypassPermissions']){
    const d:any=await engine(mode).decide(action(),{interactive:true,mode} as any);
    assert.equal(d.kind,'ask',mode);assert.match(d.reason,/trust to a connector, a hook or an extension/u);
  }
});

test('with nobody in front it is refused, saying it is about trust',async()=>{
  for(const [interactive,mode] of [[false,'bypassPermissions'],[true,'dontAsk'],[false,'default']] as const){
    const d:any=await engine(mode).decide(action(),{interactive,mode} as any);
    assert.equal(d.kind,'deny');assert.equal(d.code,'CONTROL_FILE_NEEDS_PERSON');
    assert.match(d.message,/trust to a connector/u);assert.doesNotMatch(d.message,/computer use/u);
  }
});

test('one yes or a no, never an always, and no kernel key on the card',()=>{
  assert.deepEqual(approvalChoicesFor(action()).map(row=>row.action),['approval-once','approval-deny-once']);
  const model=approvalDialogModel({requestId:'q1',sessionId:'s-1',action:action(),rawPayload:{...CARD},reason:'r'} as any,{expanded:true});
  assert.doesNotMatch(model.fullPayload,/daFiducia|givesTrust|fileDiControllo/u);
});
