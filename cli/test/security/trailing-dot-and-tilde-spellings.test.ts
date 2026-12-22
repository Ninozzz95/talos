/*
 * Short-names review, old holes (16/12/2026), the CLI twin of the desktop cure 48b1ceaa4 (path-policy.mjs `grafieDelPercorso`).
 * Node opens `giunz.\x` and `~\x` as written (ENOENT on «giunz.», measured), but cmd, PowerShell and bash read them as `giunz\x`
 * (Win32 drops the trailing dots and spaces of every name) and `<home>\x`. Measured on the desktop: `echo x> progetto\giunz.\a.txt`
 * landed in the junction's target, outside the project. Here the boundary judged `giunz.\…` on Node's reading: the junction was
 * never followed, so a read-only command through it was allowed and accept edits created a folder through it. Now every spelling
 * is judged: inside only when ALL of them are inside. Hermes resolves `~` before it judges (agent/file_safety.py:70, :101).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {evaluateRules} from '../../src/security/evaluate.ts';
import {acceptEditsFilesystemCommand} from '../../src/security/permission-engine.ts';
import {pathSpellings} from '../../src/security/real-path.ts';
import {resolvePathInsideWorkspace,resolveWorkspaceIdentity} from '../../src/security/workspace-identity.ts';

const NO_RULES={allow:[],ask:[],deny:[]};
const WINDOWS=process.platform==='win32';

test('pathSpellings: as written, the home for a leading ~, and on Windows each name without trailing dots and spaces',()=>{
  const home='C:\\Users\\me';
  assert.deepEqual(pathSpellings('a.txt',{home,platform:'win32'}),['a.txt'],'a plain path has one spelling');
  assert.ok(pathSpellings('giunz.\\x.txt',{home,platform:'win32'}).includes('giunz\\x.txt'));
  assert.ok(pathSpellings('giunz \\x.txt',{home,platform:'win32'}).includes('giunz\\x.txt'));
  assert.ok(pathSpellings('giunz. ./x.txt',{home,platform:'win32'}).includes('giunz/x.txt'));
  assert.ok(pathSpellings('C:\\p\\giunz...\\x',{home,platform:'win32'}).includes('C:\\p\\giunz\\x'),'the drive stays');
  assert.ok(pathSpellings('a.txt:stream',{home,platform:'win32'}).includes('a.txt'),'a stream is the file');
  assert.ok(pathSpellings('..\\.\\x',{home,platform:'win32'}).every(s=>s.startsWith('..\\.\\')),'`.` and `..` are kept');
  assert.ok(pathSpellings('~\\x.txt',{home,platform:'win32'}).includes('C:\\Users\\me\\x.txt'));
  assert.ok(pathSpellings('~/x.txt',{home,platform:'win32'}).includes('C:\\Users\\me/x.txt'));
  assert.ok(pathSpellings('~',{home,platform:'win32'}).includes(home));
  assert.ok(!pathSpellings('~me\\x',{home,platform:'win32'}).some(s=>s.startsWith(home)),'~user is never expanded');
  assert.ok(!pathSpellings('a\\~\\x',{home,platform:'win32'}).some(s=>s.startsWith(home)),'~ in the middle is never expanded');
  assert.deepEqual(pathSpellings('giunz./x',{home:'/home/me',platform:'linux'}),['giunz./x'],'outside Windows a dot is a dot');
});

test('a leading ~ is the home for Write and Read: never inside the project, never allowed by default',()=>{
  const projectRoot=fs.mkdtempSync(path.join(os.tmpdir(),'talos-tilde-'));
  try{
    for(const resource of ['~\\x.txt','~/x.txt']){
      const write=evaluateRules(NO_RULES,{tool:'Write',resource},{projectRoot});
      assert.equal(write.effect,'deny',`Write ${resource}`);
      assert.equal(write.reason,'write path is outside the authorized project',`Write ${resource}: the home, not a link`);
      assert.notEqual(evaluateRules(NO_RULES,{tool:'Read',resource},{projectRoot}).effect,'allow',`Read ${resource}`);
    }
    assert.notEqual(evaluateRules(NO_RULES,{tool:'Write',resource:'a\\~\\x.txt'},{projectRoot}).effect,'deny','~ in the middle is a folder of the project');
    assert.equal(evaluateRules(NO_RULES,{tool:'Read',resource:'nota.txt'},{projectRoot}).effect,'allow','a plain read inside is unchanged');
  }finally{fs.rmSync(projectRoot,{recursive:true,force:true});}
});

test('a junction written with a trailing dot or space is followed, as the Windows shells follow it',{skip:!WINDOWS&&'Windows only'},async()=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'talos-dot-'));
  const projectRoot=path.join(base,'progetto');const outside=path.join(base,'fuori');const link=path.join(projectRoot,'giunz');
  fs.mkdirSync(projectRoot);fs.mkdirSync(outside);fs.mkdirSync(path.join(projectRoot,'cartella'));
  fs.writeFileSync(path.join(outside,'segreto.txt'),'x');fs.writeFileSync(path.join(projectRoot,'nota.txt'),'x');
  fs.symlinkSync(outside,link,'junction');
  try{
    const bash=(command:string)=>evaluateRules(NO_RULES,{tool:'Bash',command},{projectRoot,shellIsCmd:true}).effect;
    assert.equal(bash('type nota.txt'),'allow','control: a read inside');
    assert.notEqual(bash('type giunz\\segreto.txt'),'allow','control: the junction as written');
    for(const spelling of ['giunz.','giunz..','giunz ','giunz. ']){
      assert.notEqual(bash(`type "${spelling}\\segreto.txt"`),'allow',`type ${spelling}\\segreto.txt reads outside`);
      assert.equal(evaluateRules(NO_RULES,{tool:'Write',resource:`${spelling}\\a.txt`},{projectRoot}).effect,'deny',`Write ${spelling}\\a.txt`);
    }
    assert.equal(acceptEditsFilesystemCommand('mkdir giunz.\\nuova',projectRoot,true),false,'mkdir through the junction');
    assert.equal(acceptEditsFilesystemCommand('mkdir cartella.\\nuova',projectRoot,true),true,'control: a real folder inside, with a dot');
    assert.equal(acceptEditsFilesystemCommand('mkdir nuova',projectRoot,true),true,'control: a plain folder');
    assert.notEqual(evaluateRules(NO_RULES,{tool:'Write',resource:'cartella.\\a.txt'},{projectRoot}).effect,'deny','control: a real folder inside, with a dot');
    const workspace=await resolveWorkspaceIdentity({projectRoot});
    assert.equal(await resolvePathInsideWorkspace(workspace,path.join(projectRoot,'giunz.','segreto.txt')),null,'file completion never offers it');
  }finally{fs.rmdirSync(link);fs.rmSync(base,{recursive:true,force:true});}
});
