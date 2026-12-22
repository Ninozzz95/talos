/*
 * Lot 1 adversarial check (HIGH, SECURITY): Node's path.win32.relative folds the Kelvin sign U+212A into `k` (and the Angstrom sign
 * U+212B, the Ohm sign U+2126). With the project `…\wsk`, a write to `…\wsK\x.txt` (Kelvin) was judged inside by the CLI, outside
 * by the PC, and NTFS created a sibling folder outside the project. The CLI now folds capitals in ASCII only (A-Z), as Codex does
 * with eq_ignore_ascii_case (codex-rs/core-plugins/src/marketplace_policy.rs:581).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {relativeAsciiFold} from '../../src/security/ascii-relative.ts';
import {evaluateRules} from '../../src/security/evaluate.ts';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';

const WINDOWS=process.platform==='win32';
const KELVIN='\u212A',ANGSTROM='\u212B',OHM='\u2126';
const NO_RULES={allow:[],ask:[],deny:[]};

test('relativeAsciiFold: only A-Z fold, every other difference is another name',()=>{
  const r=(a:string,b:string)=>relativeAsciiFold(a,b,true);
  assert.equal(r('C:\\x\\wsk','C:\\x\\wsk'),'');
  assert.equal(r('C:\\x\\wsk','C:\\X\\WSK'),'','ASCII capitals are the same name');
  assert.equal(r('C:\\x\\wsk','c:\\x\\WSK\\a\\b.txt'),'a\\b.txt');
  assert.equal(r('C:\\x\\wsk',`C:\\x\\ws${KELVIN}\\x.txt`),`..\\ws${KELVIN}\\x.txt`,'the Kelvin sign is not k');
  assert.equal(r('C:\\x\\ws\u00e5',`C:\\x\\ws${ANGSTROM}\\x.txt`),`..\\ws${ANGSTROM}\\x.txt`,'the Angstrom sign is not å');
  assert.equal(r('C:\\x\\ws\u03c9',`C:\\x\\ws${OHM}`),`..\\ws${OHM}`,'the Ohm sign is not ω');
  assert.equal(r('C:\\a\\b','C:\\a\\c\\d'),'..\\c\\d');
  assert.equal(r('C:\\a\\b\\c','C:\\a'),'..\\..');
  assert.equal(r('C:\\a\\b','D:\\a\\b'),'D:\\a\\b','another drive: the absolute target');
  assert.equal(r('C:\\a','C:\\'),'..');
  assert.equal(relativeAsciiFold('/a/b','/a/c',false),path.relative('/a/b','/a/c'),'POSIX: path.relative itself');
  /* where nothing outside ASCII differs, the answer is Node's own */
  for(const [a,b] of [['C:\\p\\q','C:\\p\\q\\r'],['C:\\p\\Q','c:\\P\\q\\..\\s'],['C:\\p','C:\\pq'],['C:\\pq','C:\\p']])
    assert.equal(r(a!,b!),path.win32.relative(a!,b!),`${a} -> ${b}`);
});

test('SECURITY: a write into a Kelvin sibling of the project is outside, in the rules and in the engine',{skip:!WINDOWS&&'Windows only'},async t=>{
  const tmp=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'talos-kelvin-')));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const root=path.join(tmp,'wsk');fs.mkdirSync(root);
  const outside=[path.join(tmp,`ws${KELVIN}`,'x.txt'),`..\\ws${KELVIN}\\x.txt`,path.join(tmp,`ws${KELVIN}`)];
  for(const resource of outside){
    const w=evaluateRules(NO_RULES,{tool:'Write',resource},{projectRoot:root});
    assert.equal(w.effect,'deny',`${resource}: ${JSON.stringify(w)}`);
  }
  const engine=createPermissionEngine({projectRoot:root,rules:NO_RULES,mode:'acceptEdits',remoteToLocalLinks:()=>'off'} as any);
  for(const resource of outside){
    const d:any=await engine.decide({tool:'Write',resource} as any,{interactive:true,mode:'acceptEdits'} as any);
    assert.equal(d.kind,'deny',`${resource}: ${JSON.stringify(d)}`);assert.equal(d.code,'PATH_NOT_ALLOWED');
  }
  /* the same name in ASCII capitals is the project itself: still inside on both checks */
  const inside=path.join(tmp,'WSK','x.txt');
  const w=evaluateRules(NO_RULES,{tool:'Write',resource:inside},{projectRoot:root});
  assert.equal(w.effect,'ask');assert.equal(w.rule,undefined);
  const d:any=await engine.decide({tool:'Write',resource:inside} as any,{interactive:true,mode:'acceptEdits'} as any);
  assert.notEqual(d.code,'PATH_NOT_ALLOWED',JSON.stringify(d));
});
