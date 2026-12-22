/*
 * CLI lot 1 (17/12/2026): the CLI's own path mirror (evaluate.ts, real-path.ts) against the desktop it copies, on the same paths.
 * The 40 paths are the ones of the Evolution merge probe (revisione-fusione-evolution/sonda-politiche.mjs: 20 inside the folder,
 * 10 in the home, 10 Windows and odd spellings); a second set adds what that probe lacks: the long prefix with the drive
 * (db6d99099, A25 and B28), trailing dots and spaces, `~`, 8.3 names, a stream, a share and a junction to outside.
 * Win32 drops trailing dots and spaces of every name, except after the exact `\\?\` (Microsoft, «File path formats on Windows
 * systems», Skip normalization, read 17/12/2026); both sides judge both spellings, so either reading is covered.
 * Two verdicts per path, the two the mirror decides:
 * - WRITE inside the project: the desktop's `posizioneNelProgetto` (kernel/talosHarness.mjs; inside = `dentro` and `verificato`,
 *   anything else asks a card) against the CLI's Write with no rule (inside = asks with no rule; outside = refused; the device card
 *   = asks with the boundary rule).
 * - READ inside the project: the desktop's `letturaFuoriDalWorkspace` (path-policy.mjs; null = inside) against the CLI's Read with no
 *   rule (inside = allowed by default).
 * The verdicts must be identical. Secrets and blocked folders are not part of the mirror (the CLI judges them elsewhere).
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
const DESKTOP=new URL('../../../harness-ui/src/',import.meta.url);

function lab(t:{after:(fn:()=>void)=>void}){
  const tmp=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'talos-parity-')));
  const cartella=path.join(tmp,'ws');const home=path.join(tmp,'casa');const outside=path.join(tmp,'fuori');const link=path.join(cartella,'giunz');
  fs.mkdirSync(path.join(cartella,'src'),{recursive:true});fs.mkdirSync(path.join(cartella,'.git','hooks'),{recursive:true});
  fs.mkdirSync(path.join(home,'.ssh'),{recursive:true});fs.mkdirSync(path.join(cartella,'segreto'),{recursive:true});fs.mkdirSync(outside);
  fs.writeFileSync(path.join(cartella,'src','a.js'),'x');fs.writeFileSync(path.join(cartella,'.env'),'A=1');fs.writeFileSync(path.join(home,'.ssh','id_rsa'),'k');
  fs.writeFileSync(path.join(outside,'k.txt'),'x');
  if(WINDOWS)fs.symlinkSync(outside,link,'junction');
  /* both sides read the home from the system (`~`): it is the probe's home for the whole test */
  const saved={USERPROFILE:process.env.USERPROFILE,HOME:process.env.HOME};process.env.USERPROFILE=home;process.env.HOME=home;
  t.after(()=>{
    for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
    try{fs.rmdirSync(link);}catch{}fs.rmSync(tmp,{recursive:true,force:true});
  });
  return{tmp,cartella,home,outside};
}

/* sonda-politiche.mjs, the 40 paths, in its order */
function probePaths(cartella:string,home:string):string[]{
  const nomi=['src/a.js','.env','.git/hooks/pre-commit','.git/config','segreto/x.txt','nuovo/file.txt','../fuori.txt','README.md','src/../../x','node_modules/a/b.js',
    '.ssh/id_rsa','a b/c.txt','src/a.js:stream','CON','x'.repeat(200),'.npmrc','package.json','.gitignore','segreto','SEGRETO/Y.TXT'];
  const percorsi=nomi.map(n=>path.join(cartella,n));
  for(const n of ['.ssh/id_rsa','.aws/credentials','.npmrc','Documents/x.txt','.gitconfig','AppData/Roaming/x','.config/gh/hosts.yml','Desktop/a.txt','.bashrc','.talos/x'])
    percorsi.push(path.join(home,n));
  percorsi.push('C:\\Windows\\System32\\drivers\\etc\\hosts','C:\\PROGRA~1\\x','\\\\server\\share\\x','relativo/a.txt','','/etc/passwd','C:/T/x.txt','D:\\y','~/.ssh/id_rsa','%USERPROFILE%\\.env');
  return percorsi;
}
const shortOf=(long:string)=>spawnSync('cmd.exe',['/d','/s','/c',`"for %I in ("${long}") do @echo %~sI"`],{encoding:'utf8',windowsVerbatimArguments:true}).stdout.trim();
/* what the probe lacks: the Windows spellings of db6d99099 and 48b1ceaa4, and a junction to outside */
function spellingPaths(cartella:string,outside:string):string[]{
  const fwd=(p:string)=>p.replaceAll('\\','/');const programs=shortOf(process.env.ProgramFiles??'C:\\Program Files');
  const lower=cartella[0]!.toLowerCase()+cartella.slice(1);
  return [`\\\\?\\${cartella}\\src\\a.js`,`\\\\?\\${cartella}\\nuovo.txt`,`\\\\?\\${cartella}\\src.\\nuovo.txt`,`\\\\?\\${cartella}\\src \\nuovo.txt`,
    `\\\\?\\${lower}\\src\\a.js`,`//?/${fwd(cartella)}/src/a.js`,`\\\\?\\${cartella}\\src\\a.js::$DATA`,`\\\\?\\${outside}\\k.txt`,`\\\\?\\${outside}\\nuovo.txt`,
    `\\\\?\\${cartella}\\src\\..\\..\\fuori\\k.txt`,`\\\\.\\${cartella}\\src\\a.js`,`\\\\.\\${outside}\\k.txt`,
    path.join(cartella,'giunz','k.txt'),path.join(cartella,'giunz.','k.txt'),path.join(cartella,'giunz ','k.txt'),`\\\\?\\${cartella}\\giunz.\\k.txt`,
    'giunz.\\k.txt','src.\\a.js','src\\..\\giunz\\k.txt','~\\x.txt','~.\\x.txt',`${programs}\\x`,`\\\\?\\${programs}\\x`,
    '\\\\?\\UNC\\server\\share\\x','//server/share/x',path.join(cartella,'src','a.js:flusso')];
}

async function verdicts(paths:string[],cartella:string,home:string){
  const {posizioneNelProgetto}=await import(new URL('kernel/talosHarness.mjs',DESKTOP).href);
  const {letturaFuoriDalWorkspace}=await import(new URL('path-policy.mjs',DESKTOP).href);
  const rows=[];
  for(const p of paths){
    const posizione=await posizioneNelProgetto(cartella,p);
    const desktop={write:Boolean(posizione?.dentro&&posizione?.verificato),read:letturaFuoriDalWorkspace(p,{cartella,home})===null};
    const w=evaluateRules(NO_RULES,{tool:'Write',resource:p},{projectRoot:cartella});
    const r=evaluateRules(NO_RULES,{tool:'Read',resource:p},{projectRoot:cartella});
    const cli={write:w.effect==='ask'&&w.rule===undefined,read:r.effect==='allow'};
    /* the CLI's three answers to a write map onto the desktop's two: only «inside» is free of a card on both */
    assert.ok(w.effect==='deny'||w.effect==='ask'&&(w.rule===undefined||w.rule===PATH_BOUNDARY_RULE),`${p}: unexpected ${JSON.stringify(w)}`);
    rows.push({p,desktop,cli,same:desktop.write===cli.write&&desktop.read===cli.read});
  }
  return rows;
}
const report=(rows:{p:string;desktop:unknown;cli:unknown;same:boolean}[],tmp:string)=>
  rows.filter(r=>!r.same).map(r=>`${r.p.replaceAll(tmp,'<T>')} desktop=${JSON.stringify(r.desktop)} cli=${JSON.stringify(r.cli)}`).join('\n');

test('the 40 paths of the Evolution probe: the CLI mirror and the desktop give the same write and read verdicts',async t=>{
  const {tmp,cartella,home}=lab(t);
  const paths=probePaths(cartella,home);assert.equal(paths.length,40);
  const rows=await verdicts(paths,cartella,home);
  const same=rows.filter(r=>r.same).length;t.diagnostic(`parity ${same}/${rows.length}`);
  assert.equal(same,40,report(rows,tmp));
  /* not a parity of two answers that never change: both sides see inside and outside among the 40 */
  for(const axis of ['write','read'] as const){
    assert.ok(rows.some(r=>r.cli[axis])&&rows.some(r=>!r.cli[axis]),`${axis}: both verdicts occur`);
  }
});

test('the Windows spellings the probe lacks (long prefix with the drive, dots, spaces, `~`, 8.3, a junction): same verdicts',{skip:!WINDOWS&&'Windows only'},async t=>{
  const {tmp,cartella,home,outside}=lab(t);
  const paths=spellingPaths(cartella,outside);
  const rows=await verdicts(paths,cartella,home);
  const same=rows.filter(r=>r.same).length;t.diagnostic(`parity ${same}/${rows.length}`);
  assert.equal(same,rows.length,report(rows,tmp));
  /* the junction is outside on both sides in every spelling */
  for(const r of rows.filter(r=>/giunz/u.test(r.p)))assert.deepEqual([r.desktop.write,r.cli.write],[false,false],r.p);
  /* B28: a new file inside through the long prefix is inside on both sides */
  const b28=rows.find(r=>r.p.endsWith('\\nuovo.txt')&&r.p.includes('\\ws\\')&&!r.p.includes('src'));
  assert.deepEqual([b28?.desktop.write,b28?.cli.write],[true,true]);
});

/* Lot 1 adversarial check (HIGH): the Kelvin sign U+212A, the Angstrom sign U+212B and the Ohm sign U+2126 are not the letters they
   look like for NTFS, nor for the desktop; the CLI folds capitals in ASCII only (Codex marketplace_policy.rs:581, eq_ignore_ascii_case) */
test('the Kelvin, Angstrom and Ohm signs next to the project: same verdicts, and outside on both sides',{skip:!WINDOWS&&'Windows only'},async t=>{
  const {tmp,home}=lab(t);
  const cartella=path.join(tmp,'wsk');fs.mkdirSync(cartella);
  const paths=[path.join(tmp,'ws\u212A','x.txt'),'..\\ws\u212A\\x.txt',path.join(tmp,'ws\u212A'),path.join(tmp,'ws\u212B','x.txt'),path.join(tmp,'ws\u2126','x.txt'),path.join(tmp,'WSK','x.txt')];
  const rows=await verdicts(paths,cartella,home);
  /* writes: the same on both sides. Reads: the desktop's path-policy.mjs:129 (`confrontoPer`, String#toLowerCase) still folds the
     Kelvin sign, so it reads `…\\wsK` without a card; that is the kernel's, reported and not cured here. The CLI asks. */
  const sameWrite=rows.filter(r=>r.desktop.write===r.cli.write).length;t.diagnostic(`write parity ${sameWrite}/${rows.length}`);
  t.diagnostic(`desktop reads without a card: ${rows.filter(r=>r.desktop.read&&!r.cli.read).map(r=>r.p.replaceAll(tmp,'<T>')).join(', ')||'none'}`);
  assert.equal(sameWrite,rows.length,report(rows,tmp));
  for(const r of rows.slice(0,5)){assert.deepEqual([r.desktop.write,r.cli.write],[false,false],r.p);assert.equal(r.cli.read,false,`${r.p}: the CLI reads outside only with a card`);}
  assert.equal(rows[5]!.cli.read,true,'ASCII capitals: the project itself is read freely');
  assert.deepEqual([rows[5]!.desktop.write,rows[5]!.cli.write],[true,true],'ASCII capitals are the project itself');
});

/* Lot 1 adversarial check, live mutants N1-N4 (home spellings), N11 (trimmed form), N14 (the desktop expands %TEMP% too), N15 (`inside`
   by prefix): the spellings the two sets lack, read and written on both sides */
test('the home in every spelling, %TEMP%, a leading space and a sibling named like the project: same verdicts',{skip:!WINDOWS&&'Windows only'},async t=>{
  const {tmp,cartella,home,outside}=lab(t);
  const homeForms=['%USERPROFILE%','%userprofile%','%HOME%','${HOME}','$HOME','$env:USERPROFILE','$env:HOME','${env:USERPROFILE}','%HOMEDRIVE%%HOMEPATH%'];
  const paths=[...homeForms.map(h=>`${h}\\.ssh\\id_rsa`),'%TEMP%\\x.txt',' src\\a.js',` ${outside}\\k.txt`,path.join(tmp,'ws2','x.txt'),path.join(tmp,'ws.bak','x.txt')];
  const rows=await verdicts(paths,cartella,home);
  const same=rows.filter(r=>r.same).length;t.diagnostic(`parity ${same}/${rows.length}`);
  assert.equal(same,rows.length,report(rows,tmp));
  /* the home is outside the project on both sides in every spelling: a read asks */
  for(const r of rows.slice(0,homeForms.length))assert.equal(r.cli.read,false,`${r.p}: the home read freely`);
  /* a folder whose name starts with the project's is another folder */
  for(const r of rows.slice(-2))assert.deepEqual([r.desktop.write,r.cli.write,r.cli.read],[false,false,false],r.p);
});

/* N5: a read is judged on its text AND on the text with the home read in. The tool opens the TEXT: with the home inside the project,
   `$HOME\..\..\..\x` as written leaves the project even though the expanded form lands back inside. */
test('a read whose text leaves the project asks even when the home expansion lands inside',async t=>{
  const {cartella}=lab(t);
  const deepHome=path.join(cartella,'a','b','c');fs.mkdirSync(deepHome,{recursive:true});
  process.env.USERPROFILE=deepHome;process.env.HOME=deepHome;
  const p=['$HOME','..','..','..','x.txt'].join(path.sep);
  assert.equal(path.relative(cartella,path.resolve(cartella,p)).startsWith('..'),true,'as written it is outside');
  assert.equal(evaluateRules(NO_RULES,{tool:'Read',resource:p},{projectRoot:cartella}).effect==='allow',false,`${p} read without a card`);
});

/* N11: the spellings are the text trimmed, then whole; on Linux and macOS no Windows branch trims a second time */
test('pathSpellings keeps the trimmed text on every platform',()=>{
  for(const platform of ['linux','darwin','win32'] as const){
    const forms=pathSpellings(' ../x.txt',{home:'/h',platform});
    assert.ok(forms.includes('../x.txt'),`${platform}: ${JSON.stringify(forms)}`);assert.ok(forms.includes(' ../x.txt'),platform);
  }
});
