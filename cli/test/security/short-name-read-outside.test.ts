/*
 * Verification 8.3 (16/12/2026), the judge's mutants A3 and A6: a READ spelled another way is free only when its real path is the
 * project. An 8.3 name of a folder OUTSIDE the project (FUORI-~1\a.txt) is not a free read, as the desktop shows its card; and a read
 * through `\\?\` of the project itself is not free either (the desktop's card, cases C03-C06), so a prefix never buys a silent read.
 * Before this file only accept-edits-where-it-writes caught them, and that file depends on the machine's environment.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {evaluateRules} from '../../src/security/evaluate.ts';

const NO_RULES={allow:[],ask:[],deny:[]};
const WINDOWS=process.platform==='win32';
/* verbatim: Node would otherwise escape the inner quotes for a C runtime, and cmd would read them literally */
const shortOf=(long:string)=>spawnSync('cmd.exe',['/d','/s','/c',`"for %I in ("${long}") do @echo %~sI"`],{encoding:'utf8',windowsVerbatimArguments:true}).stdout.trim();
const read=(resource:string,projectRoot:string)=>evaluateRules(NO_RULES,{tool:'Read',resource},{projectRoot});

function lab(t:{after:(fn:()=>void)=>void}){
  const base=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'talos-read83-')));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const projectRoot=path.join(base,'progetto-lungo-nome');const outside=path.join(base,'fuori-lungo-nome');
  fs.mkdirSync(path.join(projectRoot,'src'),{recursive:true});fs.mkdirSync(outside);
  fs.writeFileSync(path.join(projectRoot,'src','a.txt'),'a');fs.writeFileSync(path.join(outside,'a.txt'),'a');
  return{projectRoot,outside};
}

test('A3: a read through the 8.3 name of a folder outside the project is not free',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot,outside}=lab(t);
  /* a fresh folder first; a volume that no longer makes 8.3 names still has Program Files (only judged, never read or written) */
  const programFiles=process.env.ProgramFiles??'C:\\Program Files';
  const found=[{long:outside,child:'a.txt'},{long:programFiles,child:fs.readdirSync(programFiles)[0]??'x'}]
    .map(f=>({...f,short:shortOf(f.long)})).find(f=>/~\d/u.test(path.basename(f.short)));
  if(!found){t.skip('this volume gives no 8.3 names');return;}
  const resource=path.join(found.short,found.child);
  assert.equal(read(path.join(found.long,found.child),projectRoot).effect,'ask','the long name outside asks');
  const d=read(resource,projectRoot);
  assert.equal(d.effect,'ask',`${resource}: ${d.reason}`);
  assert.notEqual(read(`\\\\?\\${resource}`,projectRoot).effect,'allow',`\\\\?\\${resource}`);
});

test('A6: a read through \\\\?\\ of the project is not free, while the plain read is',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot}=lab(t);const fwd=(p:string)=>p.replaceAll('\\','/');
  assert.equal(read(path.join(projectRoot,'src','a.txt'),projectRoot).effect,'allow','plain read inside');
  for(const resource of[`\\\\?\\${projectRoot}\\src\\a.txt`,`//?/${fwd(projectRoot)}/src/a.txt`,`\\\\.\\${projectRoot}\\src\\a.txt`]){
    const d=read(resource,projectRoot);
    assert.equal(d.effect,'ask',`${resource}: ${d.reason}`);
  }
});
