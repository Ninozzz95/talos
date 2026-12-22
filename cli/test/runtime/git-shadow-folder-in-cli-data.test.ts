/*
 * CLI lot 1 (17/12/2026), the git-read shadow folder seen from the CLI. A git read on request (kernel/letture-su-richiesta.mjs,
 * `ombraDelDeposito`) copies the small files of `.git` into a shadow under `dirname(radiceScratch())` (scratch.mjs): with no
 * variable that is `%LOCALAPPDATA%\TALOS\cache`, the PC app's data folder. The CLI keeps its data in its own folder
 * (paths.ts: `%LOCALAPPDATA%\TALOS-CLI`), so its shadows must live in `<CLI data>\cache`, created for the current user only
 * (owner = the user's SID, inheritance removed, one Allow entry for that SID), removed after the read, and a dead process's
 * folder removed by the next process. Run in a child process each time: the kernel keeps the shadow folder per process.
 * A CLI started from a terminal of the PC app inherits the app's TALOS_SCRATCH_DIR and TALOS_DESKTOP_DATA_DIR: still its own.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const WINDOWS=process.platform==='win32';
const PATHS_TS=new URL('../../src/paths.ts',import.meta.url).href;
const SHADOWS_MJS=new URL('../../../harness-ui/src/kernel/letture-su-richiesta.mjs',import.meta.url).href;

const CHILD=`import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const cli=await import(${JSON.stringify(PATHS_TS)});
const paths=cli.resolveCliPaths(process.env,process.platform,os.homedir());
await cli.ensureCliPaths(paths);
if(typeof cli.pinKernelScratchRoot==='function')cli.pinKernelScratchRoot(paths);
const k=await import(${JSON.stringify(SHADOWS_MJS)});
const ombra=await k.ombraDelDeposito(process.argv[2]);
const base=path.dirname(ombra);
const made=fs.existsSync(path.join(ombra,'HEAD'));
await k.pulisciOmbreOrfane(base);
await k.rimuoviOmbra(ombra);
console.log('RESULT '+JSON.stringify({ombra,base,made,removed:!fs.existsSync(ombra),cacheRoot:paths.cacheRoot,pid:process.pid}));
`;

function lab(t:{after:(fn:()=>void)=>void}){
  const tmp=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'talos-shadow-')));
  const repo=path.join(tmp,'progetto');fs.mkdirSync(repo);
  const roaming=path.join(tmp,'AppData','Roaming');const local=path.join(tmp,'AppData','Local');
  fs.mkdirSync(roaming,{recursive:true});fs.mkdirSync(local,{recursive:true});
  const git=spawnSync('git',['init','-q',repo],{encoding:'utf8',env:{...process.env,HOME:tmp,USERPROFILE:tmp,GIT_CONFIG_NOSYSTEM:'1'}});
  assert.equal(git.status,0,git.stderr);
  const child=path.join(tmp,'child.mjs');fs.writeFileSync(child,CHILD);
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  return{tmp,repo,local,roaming,child};
}

function run(l:ReturnType<typeof lab>,extra:Record<string,string>={}){
  const env:Record<string,string|undefined>={...process.env,APPDATA:l.roaming,LOCALAPPDATA:l.local,HOME:l.tmp,USERPROFILE:l.tmp,...extra};
  if(!('TALOS_SCRATCH_DIR' in extra))delete env.TALOS_SCRATCH_DIR;
  if(!('TALOS_DESKTOP_DATA_DIR' in extra))delete env.TALOS_DESKTOP_DATA_DIR;
  const r=spawnSync(process.execPath,[l.child,l.repo],{encoding:'utf8',env,cwd:l.tmp,timeout:120_000});
  const line=(r.stdout??'').split('\n').find(s=>s.startsWith('RESULT '));
  assert.ok(line,`child failed: ${r.status} ${(r.stderr??'').slice(-800)}`);
  return JSON.parse(line.slice(7)) as {ombra:string;base:string;made:boolean;removed:boolean;cacheRoot:string;pid:number};
}

const insideOf=(root:string,p:string)=>{const rel=path.relative(fs.realpathSync.native(root),p);return rel!==''&&!rel.startsWith('..')&&!path.isAbsolute(rel);};

/* Owner, protection and entries by SID, like the kernel's own check (letture-su-richiesta.mjs, statoAcl). */
function aclBySid(folder:string){
  const script="$s=[System.Security.Principal.SecurityIdentifier]; 'U '+[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value; $a=[System.IO.Directory]::GetAccessControl($env:TALOS_PROVA_P); 'O '+$a.GetOwner($s).Value; 'P '+$a.AreAccessRulesProtected; foreach ($r in $a.GetAccessRules($true, $true, $s)) { 'A '+$r.IdentityReference.Value+' '+$r.AccessControlType+' '+$r.IsInherited }";
  const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',env:{...process.env,TALOS_PROVA_P:folder},windowsHide:true,timeout:60_000});
  const lines=(r.stdout??'').split(/\r?\n/u).filter(Boolean);
  const user=lines.find(s=>s.startsWith('U '))?.slice(2);const owner=lines.find(s=>s.startsWith('O '))?.slice(2);
  return{user,owner,protectedRules:lines.find(s=>s.startsWith('P '))?.slice(2),entries:lines.filter(s=>s.startsWith('A ')).map(s=>s.slice(2))};
}

test('a git read from the CLI makes its shadow in the CLI data folder, for the current user only, and removes it',{skip:!WINDOWS&&'Windows only (ACL by SID)'},t=>{
  const l=lab(t);
  const first=run(l);
  const cliCache=path.join(l.local,'TALOS-CLI','cache');
  assert.equal(path.resolve(first.cacheRoot),path.resolve(cliCache));
  assert.ok(first.made,'the shadow was made');
  assert.ok(insideOf(cliCache,first.base),`shadow folder ${first.base} is not under the CLI data folder ${cliCache}`);
  assert.ok(!fs.existsSync(path.join(l.local,'TALOS')),'nothing is created in the PC app\'s data folder');
  assert.match(path.basename(first.base),new RegExp(`^ombre-git-${first.pid}-[0-9a-f]{16}$`,'u'));
  const acl=aclBySid(first.base);
  assert.ok(acl.user&&/^S-1-5-/u.test(acl.user),`current user SID: ${acl.user}`);
  assert.equal(acl.owner,acl.user,'owner is the current user');
  assert.equal(acl.protectedRules,'True','inheritance removed');
  assert.deepEqual(acl.entries,[`${acl.user} Allow False`],'one Allow entry, the current user');
  assert.ok(first.removed,'the shadow is removed after the read');
  assert.deepEqual(fs.readdirSync(first.base),[],'nothing left in the shadow folder');
  /* the next process removes the folder of the one that ended */
  const second=run(l);
  assert.notEqual(second.base,first.base);
  assert.ok(insideOf(cliCache,second.base));
  assert.ok(!fs.existsSync(first.base),`the ended process's shadow folder ${first.base} is removed by the next one`);
});

test('a CLI started from a terminal of the PC app (its scratch variables inherited) still keeps its shadows in its own folder',{skip:!WINDOWS&&'Windows only'},t=>{
  const l=lab(t);
  const pc=path.join(l.local,'TALOS');
  const r=run(l,{TALOS_SCRATCH_DIR:path.join(pc,'cache','scratch'),TALOS_DESKTOP_DATA_DIR:pc});
  const cliCache=path.join(l.local,'TALOS-CLI','cache');
  assert.ok(insideOf(cliCache,r.base),`shadow folder ${r.base} is not under the CLI data folder ${cliCache}`);
  assert.ok(!fs.existsSync(pc),'nothing is created in the PC app\'s data folder');
});

test('the CLI pins the kernel scratch root where it starts: main and the runtime composition',()=>{
  const src=(rel:string)=>fs.readFileSync(fileURLToPath(new URL(rel,import.meta.url)),'utf8');
  assert.match(src('../../src/main.ts'),/await ensureCliPaths\(paths\);pinKernelScratchRoot\(paths\);/u);
  assert.match(src('../../src/runtime/talos-composition.ts'),/pinKernelScratchRoot\(paths\);/u);
});
