/*
 * CLI lot 1 (17/12/2026), the desktop's db6d99099 (A25, B28) in every combination with the other Windows spellings. The desktop
 * found that `\\?\C:\…\blocked.\k.txt` lost its drive (`\\?\C\…`, the «C:» read as a stream), so the blocked folder was not seen
 * and a new file inside asked a card. The CLI twin is in real-path.ts (`withoutWindowsTails`) and evaluate.ts (`insideAlias`); its
 * own tests cover each spelling alone. Here they are combined: the long prefix plus a trailing dot or space on a junction, plus an
 * 8.3 name, plus `~`, for Write, Read and a read-only command. A junction is the CLI's «outside»: the write is refused.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {evaluateRules,PATH_BOUNDARY_RULE} from '../../src/security/evaluate.ts';
import {pathSpellings} from '../../src/security/real-path.ts';

const NO_RULES={allow:[],ask:[],deny:[]};
const WINDOWS=process.platform==='win32';
const PREFIXES=['\\\\?\\','//?/','\\\\?/','/\\?\\'];

test('pathSpellings: after every long prefix the drive stays, each name loses its trailing dots and spaces, a stream is cut',()=>{
  const home='C:\\Users\\me';
  for(const prefix of [...PREFIXES,'\\\\.\\','//./']){
    for(const tail of ['giunz.','giunz..','giunz ','giunz. ','giunz:flusso']){
      const spellings=pathSpellings(`${prefix}C:\\p\\${tail}\\k.txt`,{home,platform:'win32'});
      assert.ok(spellings.includes(`${prefix}C:\\p\\giunz\\k.txt`),`${prefix} ${tail}: ${JSON.stringify(spellings)}`);
      assert.ok(spellings.every(s=>!/^[\\/]{2}[?.][\\/]C[\\/]/u.test(s)),`${prefix} ${tail}: the drive is never a stream`);
    }
    /* a lowercase drive and a drive alone keep their colon too */
    assert.ok(pathSpellings(`${prefix}c:\\p.\\k`,{home,platform:'win32'}).includes(`${prefix}c:\\p\\k`),`${prefix} lowercase drive`);
    assert.ok(pathSpellings(`${prefix}C:`,{home,platform:'win32'}).includes(`${prefix}C:`),`${prefix} a drive alone`);
  }
  /* the prefix is not a home: `\\?\~\x` is never read as `<home>\x` */
  assert.ok(pathSpellings('\\\\?\\~\\x',{home,platform:'win32'}).every(s=>!s.startsWith(home)),'no home after the prefix');
  /* a plain path keeps one spelling, also on Windows */
  assert.deepEqual(pathSpellings('C:\\p\\a.txt',{home,platform:'win32'}),['C:\\p\\a.txt']);
});

function lab(t:{after:(fn:()=>void)=>void}){
  const base=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'talos-lot1-')));
  const projectRoot=path.join(base,'progetto-lungo-nome');const outside=path.join(base,'fuori-lungo');const link=path.join(projectRoot,'giunz');
  fs.mkdirSync(path.join(projectRoot,'src'),{recursive:true});fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'k.txt'),'x');
  fs.writeFileSync(path.join(projectRoot,'src','a.txt'),'x');
  fs.symlinkSync(outside,link,'junction');
  t.after(()=>{try{fs.rmdirSync(link);}catch{}fs.rmSync(base,{recursive:true,force:true});});
  return{projectRoot,outside};
}
const write=(resource:string,projectRoot:string)=>evaluateRules(NO_RULES,{tool:'Write',resource},{projectRoot});
const read=(resource:string,projectRoot:string)=>evaluateRules(NO_RULES,{tool:'Read',resource},{projectRoot});
const fwd=(p:string)=>p.replaceAll('\\','/');

test('A25 twin: a junction to outside written after a long prefix with a trailing dot or space is refused for Write and never free for Read',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot}=lab(t);
  for(const prefix of PREFIXES)for(const name of ['giunz','giunz.','giunz..','giunz ','giunz. ']){
    const resource=`${prefix}${prefix.startsWith('//')?fwd(projectRoot):projectRoot}\\${name}\\k.txt`;
    assert.equal(write(resource,projectRoot).effect,'deny',`Write ${resource}`);
    assert.notEqual(read(resource,projectRoot).effect,'allow',`Read ${resource}`);
  }
  /* the shell reads `giunz.` as `giunz`: a read-only command through it is never free either */
  const bash=(command:string)=>evaluateRules(NO_RULES,{tool:'Bash',command},{projectRoot,shellIsCmd:true}).effect;
  assert.equal(bash('type src\\a.txt'),'allow','control: a plain read inside');
  for(const name of ['giunz.','giunz ']) assert.notEqual(bash(`type "\\\\?\\${projectRoot}\\${name}\\k.txt"`),'allow',`type through ${name}`);
});

test('B28 twin: a NEW file inside written after the long prefix is inside, with no card; the same file outside is refused',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot,outside}=lab(t);
  const plain=write(path.join(projectRoot,'src','nuovo.txt'),projectRoot);
  assert.deepEqual([plain.effect,plain.rule],['ask',undefined],'control: the plain spelling');
  for(const prefix of PREFIXES){
    const root=prefix.startsWith('//')?fwd(projectRoot):projectRoot;
    for(const tail of ['src\\nuovo.txt','src.\\nuovo.txt','src \\nuovo.txt','nuova-cartella\\nuovo.txt','src\\nuovo.txt::$DATA']){
      const d=write(`${prefix}${root}\\${tail}`,projectRoot);
      assert.deepEqual([d.effect,d.rule],['ask',undefined],`${prefix}${root}\\${tail}: ${d.reason}`);
    }
    const out=`${prefix}${prefix.startsWith('//')?fwd(outside):outside}\\nuovo.txt`;
    assert.equal(write(out,projectRoot).effect,'deny',out);
    assert.notEqual(read(out,projectRoot).effect,'allow',`Read ${out}`);
  }
  /* `\\.\` stays the desktop's device card inside, and is refused outside */
  for(const resource of[`\\\\.\\${projectRoot}\\src\\nuovo.txt`,`\\\\.\\${projectRoot}\\src.\\nuovo.txt`]){
    const d=write(resource,projectRoot);assert.deepEqual([d.effect,d.rule],['ask',PATH_BOUNDARY_RULE],resource);
  }
  assert.equal(write(`\\\\.\\${outside}\\nuovo.txt`,projectRoot).effect,'deny');
});

test('`~` and the long prefix: the home is outside the project in every spelling',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot}=lab(t);
  for(const resource of ['~\\x.txt','~/x.txt',' ~\\x.txt'])
    assert.equal(write(resource,projectRoot).effect,'deny',resource);
  /* `~.` is a folder called `~` for Win32 and never the home for a shell (bash expands only `~/`): inside, like the desktop's
     grafieDelPercorso, which expands the home only before the tails are dropped */
  const dotted=write('~.\\x.txt',projectRoot);assert.deepEqual([dotted.effect,dotted.rule],['ask',undefined],'~.\\x.txt');
  /* `\\?\~` is not the home and does not exist: it is not inside the project either */
  assert.equal(write('\\\\?\\~\\x.txt',projectRoot).effect,'deny');
});

const shortOf=(long:string)=>spawnSync('cmd.exe',['/d','/s','/c',`"for %I in ("${long}") do @echo %~sI"`],{encoding:'utf8',windowsVerbatimArguments:true}).stdout.trim();
test('8.3 and the long prefix: a short name outside is refused, the project\'s own short name is inside',{skip:!WINDOWS&&'Windows only'},t=>{
  const {projectRoot,outside}=lab(t);
  const programs=process.env.ProgramFiles??'C:\\Program Files';const shortPrograms=shortOf(programs);
  if(/~\d/u.test(shortPrograms)){
    for(const prefix of ['','\\\\?\\']){
      assert.equal(write(`${prefix}${shortPrograms}\\talos-lot1.txt`,projectRoot).effect,'deny',`${prefix}${shortPrograms}`);
      assert.notEqual(read(`${prefix}${shortPrograms}\\talos-lot1.txt`,projectRoot).effect,'allow',`Read ${prefix}${shortPrograms}`);
    }
  }
  const shortProject=shortOf(projectRoot);const shortOutside=shortOf(outside);
  if(!/~\d/u.test(path.basename(shortProject))){t.diagnostic('this volume gives no 8.3 names to new folders');return;}
  for(const prefix of ['','\\\\?\\']){
    const inside=write(`${prefix}${shortProject}\\src.\\nuovo.txt`,projectRoot);
    assert.deepEqual([inside.effect,inside.rule],['ask',undefined],`${prefix}${shortProject}: ${inside.reason}`);
    assert.equal(write(`${prefix}${shortProject}\\giunz.\\k.txt`,projectRoot).effect,'deny',`${prefix}${shortProject} through the junction`);
    if(/~\d/u.test(path.basename(shortOutside))) assert.equal(write(`${prefix}${shortOutside}\\k.txt`,projectRoot).effect,'deny',`${prefix}${shortOutside}`);
  }
});
