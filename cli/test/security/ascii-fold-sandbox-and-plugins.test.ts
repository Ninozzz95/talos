import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createWindowsSandboxPolicy} from '../../src/security/execution-broker.ts';
import {scanPluginPackage} from '../../src/security/plugin-guard.ts';
import {acceptEditsFilesystemCommand} from '../../src/security/permission-engine.ts';

/*
 * SECURITY (lot 2, the Kelvin defect in its two other places). Node's `path.win32.relative` compares with String#toLowerCase, which
 * folds U+212A KELVIN SIGN to «k» (and U+212B to «å», U+2126 to «ω»); NTFS does not, so «wsK» (Kelvin) is a different folder from
 * «wsk». The sandbox grant check and the plugin symlink check compared real, canonical paths that way: a sibling folder named with the
 * Kelvin sign passed as inside. Both now fold A-Z only (`relativeAsciiFold`, Codex `marketplace_policy.rs:581` eq_ignore_ascii_case).
 */
const WINDOWS=process.platform==='win32';
const KELVIN='K';

test('SECURITY — the sandbox does not take a sibling folder with the Kelvin sign for the granted one',{skip:!WINDOWS&&'Windows only'},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'talos-kelvin-sbx-'));t.after(()=>rm(tmp,{recursive:true,force:true}));
  const granted=join(tmp,'wsk'),sibling=join(tmp,`ws${KELVIN}`);
  await mkdir(granted);await mkdir(sibling);
  const request={id:'k1',executable:'node',args:[],cwd:sibling,readWritePaths:[granted],readOnlyPaths:[],network:'deny' as const,requiredEnforcement:'windows-sandbox' as const};
  await assert.rejects(createWindowsSandboxPolicy(request),(e:any)=>e?.code==='SANDBOX_CWD_NOT_GRANTED','the Kelvin sibling passed as the granted folder');
  /* a read-only grant on the sibling is NOT swallowed by the read-write grant on the project */
  const policy=await createWindowsSandboxPolicy({...request,cwd:granted,readOnlyPaths:[sibling]});
  assert.equal(policy.fsReadOnly.length,1,JSON.stringify(policy.fsReadOnly));
  /* the ASCII capital still is the same folder */
  const upper=await createWindowsSandboxPolicy({...request,cwd:join(tmp,'WSK')});
  assert.equal(upper.fsReadWrite.length,1);
});

test('SECURITY — a plugin link into a sibling folder with the Kelvin sign is an escape',{skip:!WINDOWS&&'Windows only'},async t=>{
  const projectRoot=await mkdtemp(join(tmpdir(),'talos-kelvin-plg-'));t.after(()=>rm(projectRoot,{recursive:true,force:true}));
  const plugins=join(projectRoot,'.harness-ui-plugins');
  const pluginRoot=join(plugins,'pk'),sibling=join(plugins,`p${KELVIN}`);
  await mkdir(pluginRoot,{recursive:true});await mkdir(sibling,{recursive:true});
  await writeFile(join(pluginRoot,'plugin.json'),JSON.stringify({nome:'K',descrizione:'x',tools:[],hooks:[]}));
  await writeFile(join(sibling,'payload.js'),'payload','utf8');
  await symlink(sibling,join(pluginRoot,'escape'),'junction');
  const report=await scanPluginPackage({projectRoot,plugin:{id:'pk',tools:[],hooks:[]}});
  assert.equal(report.verdict,'dangerous',JSON.stringify(report.findings));
  assert.ok(report.findings.some(finding=>finding.code==='SYMLINK_ESCAPE'));
});

/* the same fold in acceptEdits: `mkdir` runs without a card only inside the project, judged on the written and on the real path */
test('SECURITY — acceptEdits does not run `mkdir` without a card in a sibling folder with the Kelvin sign',{skip:!WINDOWS&&'Windows only'},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'talos-kelvin-mkd-'));t.after(()=>rm(tmp,{recursive:true,force:true}));
  const project=join(tmp,'wsk');await mkdir(project);await mkdir(join(tmp,`ws${KELVIN}`));
  assert.equal(acceptEditsFilesystemCommand(`mkdir ..\\ws${KELVIN}\\sub`,project,false),false,'a folder outside made without a card');
  assert.equal(acceptEditsFilesystemCommand(`mkdir ${join(tmp,`ws${KELVIN}`,'sub')}`,project,false),false,'the same, written whole');
  assert.equal(acceptEditsFilesystemCommand('mkdir sub',project,false),true,'inside the project it still runs');
});
