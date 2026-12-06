/*
 * Row 252 (owner, security, the three products; judge v3021-v3022): a command that may WRITE to a file holding keys must not be
 * answered «for this session» when the terminal cannot say it only reads. The probe of 01/12/2026 on the CLI engine: an opaque
 * `python3 -c "open('.env','a')…"` marked as a secret, answered «for this session», came back `allow` from `session` the second time.
 * Narrow CLI cure (stricter than the PC, whose kernel tells reads from writes of the shell): a Bash card on a secret or the keychain
 * whose command is not a documented read-only command keeps no grant and no rule, and its card offers only Allow once and Deny.
 * A read-only command on a secret (`cat .env`) keeps its «for this session», so reading does not get worse.
 * Sources: Hermes tools/approval.py:838-840 (a once-only card persists nothing, whatever the client answers); Claude Code docs,
 * permissions (a tool set to ask prompts on every call); the PC kernel harness-ui/src/kernel/talosHarness.mjs (`senzaSessione` when
 * the shell write of a secret cannot be read, commit cc837ac15).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {approvalChoicesFor} from '../../src/tui/overlays/approval-dialog.ts';
import type {PermissionAction} from '../../src/security/types.ts';

const root=process.cwd();
const OPAQUE:PermissionAction={tool:'Bash',command:`python3 -c "open('.env','a').write('X=1')"`,sensitive:'secret',sensitivePath:'.env'};
const CAT_ENV:PermissionAction={tool:'Bash',command:'cat .env',sensitive:'secret',sensitivePath:'.env'};
const KEYCHAIN_OPAQUE:PermissionAction={tool:'Bash',command:'node tool.js --save',sensitive:'keychain'};

async function answer(action:PermissionAction,decision:'allow-session'|'allow-always',persisted:string[]=[]){
  const engine=createPermissionEngine({projectRoot:root,rules:{allow:[],ask:[],deny:[]},persistRule:async(effect,a)=>{persisted.push(`${effect}:${a.command}`);}});
  const first=await engine.decide(action,{interactive:true,mode:'default'});
  assert.equal(first.kind,'ask',`first card ${action.command}`);
  await engine.resolve((first as {requestId:string}).requestId,decision);
  return engine.decide(action,{interactive:true,mode:'default'});
}

test('252-S2: an opaque command on a secret answered «for this session» asks again the next time',async()=>{
  const again=await answer(OPAQUE,'allow-session');
  assert.notEqual(again.kind,'allow',JSON.stringify(again));
});

test('252-S2b: the same on the keychain',async()=>{
  assert.notEqual((await answer(KEYCHAIN_OPAQUE,'allow-session')).kind,'allow');
});

test('252-S2c: «always» on an opaque command on a secret writes no rule and asks again',async()=>{
  const persisted:string[]=[];
  const again=await answer(OPAQUE,'allow-always',persisted);
  assert.deepEqual(persisted,[]);
  assert.notEqual(again.kind,'allow');
});

test('252-TEE: `tee` writes to a secret, so a session yes to it never answers the next call (judge v3024, kills the «tee is read-only» mutant)',async()=>{
  for(const command of ['tee .env','echo X=1 | tee -a .env']){
    const action:PermissionAction={tool:'Bash',command,sensitive:'secret',sensitivePath:'.env'};
    const engine=createPermissionEngine({projectRoot:root,rules:{allow:[],ask:[],deny:[]}});
    const first=await engine.decide(action,{interactive:true,mode:'default'});
    if(first.kind==='ask')await engine.resolve(first.requestId,'allow-session');
    const again=await engine.decide(action,{interactive:true,mode:'default'});
    assert.notEqual(again.kind,'allow',`${command}: ${JSON.stringify(again)}`);
  }
});

test('252-S1: a session yes to `cat .env` does not answer a write to .env',async()=>{
  const engine=createPermissionEngine({projectRoot:root,rules:{allow:[],ask:[],deny:[]}});
  const first=await engine.decide(CAT_ENV,{interactive:true,mode:'default'});
  await engine.resolve((first as {requestId:string}).requestId,'allow-session');
  const write=await engine.decide({tool:'Bash',command:'echo X=1 >> .env',sensitive:'secret',sensitivePath:'.env'},{interactive:true,mode:'default'});
  assert.notEqual(write.kind,'allow');
});

test('252-READ: reading does not get worse, a session yes to `cat .env` still answers `cat .env`',async()=>{
  const again=await answer(CAT_ENV,'allow-session');
  assert.deepEqual(again,{kind:'allow',source:'session'});
});

test('252-CARD: the card of an opaque command on a secret offers no «for this session» nor «always»; `cat .env` keeps them',()=>{
  const actions=(a:PermissionAction)=>approvalChoicesFor(a).map(c=>c.action);
  for(const a of [OPAQUE,KEYCHAIN_OPAQUE]){
    assert.ok(!actions(a).includes('approval-session'),JSON.stringify(actions(a)));
    assert.ok(!actions(a).includes('approval-always'),JSON.stringify(actions(a)));
    assert.ok(actions(a).includes('approval-once'));
  }
  assert.ok(actions(CAT_ENV).includes('approval-session'));
  assert.ok(actions({tool:'Bash',command:`python3 -c "print(1)"`}).includes('approval-session'),'a command on no secret keeps its card');
});
