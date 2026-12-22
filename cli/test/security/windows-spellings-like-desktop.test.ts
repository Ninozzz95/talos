/*
 * Verification 8.3, final round (16/12/2026): one line between the desktop and the CLI. A write whose target really is inside the
 * project but is spelled another way (`\\?\`, `//?/`, mixed slashes, a lowercase drive, a volume GUID, an 8.3 name, `::$DATA`) was
 * refused by the CLI while the desktop allows it (judge's 64 cases: C03-C06, C19, C21, C25, C39, C48, C63). The cause: the lexical
 * check refused every spelling that is not the project's own, and `withoutWindowsTails` turned `\\?\C:\…` into `\\?\C\…` (the desktop
 * twin is A25, db6d99099), so even the real-path check could not resolve it. Now a spelling outside the project's text is judged on
 * its REAL path, never contacting another computer; `\\.\` and GLOBALROOT inside ask (the desktop's card); outside stays refused.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {evaluateRules,PATH_BOUNDARY_RULE} from '../../src/security/evaluate.ts';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';
import {pathSpellings} from '../../src/security/real-path.ts';

const NO_RULES={allow:[],ask:[],deny:[]};
const WINDOWS=process.platform==='win32';

test('pathSpellings keeps the drive after \\\\?\\ and \\\\.\\ (the CLI twin of A25), while .\\C:x stays the stream of the file C',()=>{
  const home='C:\\Users\\me';
  for(const prefix of ['\\\\?\\','\\\\.\\','//?/','//./']){
    const spellings=pathSpellings(`${prefix}C:\\p\\bloccata.\\k`,{home,platform:'win32'});
    assert.ok(spellings.includes(`${prefix}C:\\p\\bloccata\\k`),`${prefix}: ${JSON.stringify(spellings)}`);
    assert.ok(!spellings.some(s=>s.startsWith(`${prefix}C\\`)),`${prefix}: the drive is not a stream`);
  }
  assert.ok(pathSpellings('.\\C:x',{home,platform:'win32'}).includes('.\\C'),'a stream after a relative name is still cut');
});

function lab(t:{after:(fn:()=>void)=>void}){
  const base=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'talos-align-')));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const projectRoot=path.join(base,'progetto-lungo-nome');const outside=path.join(base,'fuori-lungo');
  fs.mkdirSync(path.join(projectRoot,'src'),{recursive:true});fs.mkdirSync(path.join(projectRoot,'.git'));fs.mkdirSync(outside);
  return{projectRoot,outside};
}
const write=(resource:string,projectRoot:string,fullAccess=false)=>evaluateRules(NO_RULES,{tool:'Write',resource},{projectRoot,fullAccess});

test('a write spelled another way but really inside goes like the plain one; outside it is still refused',{skip:!WINDOWS&&'Windows only'},async t=>{
  const {projectRoot,outside}=lab(t);const fwd=(p:string)=>p.replaceAll('\\','/');
  const plain=write(path.join(projectRoot,'src','a.txt'),projectRoot);
  assert.equal(plain.effect,'ask');assert.equal(plain.rule,undefined);
  for(const resource of[`\\\\?\\${projectRoot}\\src\\a.txt`,`//?/${fwd(projectRoot)}/src/a.txt`,`/\\?/${projectRoot}\\src/a.txt`,
    `\\\\?\\${projectRoot[0]!.toLowerCase()}${projectRoot.slice(1)}\\src\\a.txt`,`\\\\?\\${projectRoot}\\src\\a.txt::$DATA`]){
    const d=write(resource,projectRoot);
    assert.deepEqual([d.effect,d.rule],['ask',undefined],`${resource}: ${d.reason}`);
  }
  for(const resource of[`\\\\?\\${outside}\\a.txt`,`//?/${fwd(outside)}/a.txt`,`\\\\.\\${outside}\\a.txt`,`\\\\?\\${projectRoot}\\src\\..\\..\\fuori-lungo\\a.txt`,
    `\\\\localhost\\c$\\${projectRoot.slice(3)}\\src\\a.txt`,`\\\\?\\UNC\\localhost\\c$\\${projectRoot.slice(3)}\\src\\a.txt`]){
    assert.equal(write(resource,projectRoot).effect,'deny',resource);
  }
  /* the desktop's card: a device path inside asks with the boundary rule, so accept edits never says yes alone */
  for(const resource of[`\\\\.\\${projectRoot}\\src\\a.txt`,`//./${fwd(projectRoot)}/src/a.txt`]){
    const d=write(resource,projectRoot);
    assert.deepEqual([d.effect,d.rule],['ask',PATH_BOUNDARY_RULE],resource);
    assert.equal(write(resource,projectRoot,true).rule,PATH_BOUNDARY_RULE,`${resource} in Full access`);
  }
  /* only the second spelling (the home) is outside: refused as outside, before any link is followed */
  const tilde=write('~\\x.txt',projectRoot);
  assert.deepEqual([tilde.effect,tilde.reason],['deny','write path is outside the authorized project']);
});

test('accept edits writes through \\\\?\\ inside, still asks for a protected folder and refuses outside',{skip:!WINDOWS&&'Windows only'},async t=>{
  const {projectRoot,outside}=lab(t);
  const engine=createPermissionEngine({projectRoot,rules:NO_RULES,mode:'acceptEdits'} as any);
  const decide=(resource:string)=>engine.decide({tool:'Write',resource},{interactive:true,mode:'acceptEdits'}).then(d=>d.kind);
  assert.equal(await decide(`\\\\?\\${projectRoot}\\src\\a.txt`),'allow');
  assert.equal(await decide(path.join(projectRoot,'.git','config')),'ask','plain protected folder');
  assert.equal(await decide(`\\\\?\\${projectRoot}\\.git\\config`),'ask','protected folder through \\\\?\\');
  assert.equal(await decide(`\\\\?\\${outside}\\a.txt`),'deny');
});

const shortOf=(long:string)=>spawnSync('cmd.exe',['/d','/s','/c',`"for %I in ("${long}") do @echo %~sI"`],{encoding:'utf8',windowsVerbatimArguments:true}).stdout.trim();
test('an 8.3 name of the project: write and read go like the long name',{skip:!WINDOWS&&'Windows only'},async t=>{
  /* a fresh folder first; a volume that no longer makes 8.3 names still has Program Files (only judged, never written) */
  const fresh=lab(t).projectRoot;
  const found=[fresh,process.env.ProgramFiles??'C:\\Program Files'].map(long=>({projectRoot:fs.realpathSync.native(long),short:shortOf(long)})).find(f=>/~\d/u.test(path.basename(f.short)));
  if(!found){t.skip('this volume gives no 8.3 names');return;}
  const {projectRoot,short}=found;const resource=path.join(short,'src','a.txt');
  assert.deepEqual([write(resource,projectRoot).effect,write(resource,projectRoot).rule],['ask',undefined],resource);
  assert.equal(evaluateRules(NO_RULES,{tool:'Read',resource},{projectRoot}).effect,'allow',resource);
  assert.equal(write(`\\\\?\\${resource}`,projectRoot).effect,'ask',`\\\\?\\ ${resource}`);
});

/* K3 (judge's mutant): every spelling is checked on its text first, not only the first one. `~\a.txt` lies inside the project as
   written, but its home spelling is outside: it is refused on the text, before any real path outside is opened. */
test('every spelling is judged on its text before anything outside is opened (the home spelling of ~)',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot,outside}=lab(t);const saved=process.env.USERPROFILE;const native=fs.realpathSync.native;const opened:string[]=[];
  process.env.USERPROFILE=outside;
  fs.realpathSync.native=Object.assign((p:fs.PathLike,o?:any)=>{opened.push(String(p));return native(p,o);},native) as typeof native;
  try{
    const d=write('~\\a.txt',projectRoot);
    assert.deepEqual([d.effect,d.reason],['deny','write path is outside the authorized project']);
    assert.deepEqual(opened.filter(p=>p.toLowerCase().startsWith(outside.toLowerCase())),[]);
  }finally{fs.realpathSync.native=native;process.env.USERPROFILE=saved;}
});
/* a share reached through the device namespace is never opened to learn whether it is the project (`\\.\GLOBAL\UNC\…`, `Mup`) */
test('a share spelled through the device namespace is refused without being opened',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot}=lab(t);const native=fs.realpathSync.native;const opened:string[]=[];
  fs.realpathSync.native=Object.assign((p:fs.PathLike,o?:any)=>{opened.push(String(p));return native(p,o);},native) as typeof native;
  try{
    for(const resource of['\\\\.\\GLOBAL\\UNC\\casa-finta-talos\\c\\a.txt','\\\\.\\GLOBALROOT\\Device\\Mup\\casa-finta-talos\\c\\a.txt','\\\\.\\unc\\casa-finta-talos\\c\\a.txt'])
      assert.equal(write(resource,projectRoot).effect,'deny',resource);
    assert.deepEqual(opened.filter(p=>/casa-finta-talos/iu.test(p)),[]);
  }finally{fs.realpathSync.native=native;}
});
