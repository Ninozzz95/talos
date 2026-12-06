/*
 * Desktop 0.2.6 git settings' card (kernel 8251c4cd2, `gitEsegue`, v2 `gitRuns`): a git read that the folder's git settings would make
 * run a program asks the person in every mode, Full access included. Found by the Desktop's cross check and confirmed by the judge on
 * 5f8ee3f00: in Full access the engine's branch for a command the CLI's own splitter cannot split (`composition: 'unsupported'`)
 * returned an allow before the git card's branch, so `git status > NUL`, `git status 2>NUL` or `(git status)`, which the kernel reads
 * as a read and marks, ran on their own. Now that branch lets the git card go on: it asks, or with nobody in front it is refused.
 * Sources: Codex git-utils/src/fsmonitor.rs:3 (repository configuration cannot select an executable helper); Hermes
 * tools/approval.py:1080-1092 (the floor runs before yolo).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {createPermissionEngine} from '../../src/security/permission-engine.ts';

let repo=join(process.cwd(),'..');while(!existsSync(join(repo,'harness-ui','src'))&&dirname(repo)!==repo)repo=dirname(repo);
const kernel:any=await import(pathToFileURL(join(repo,'harness-ui','src','kernel','talosHarness.mjs')).href);

test('GIT-RUNS-FULL-026: in Full access a marked git read the CLI cannot split asks, and with nobody in front it is refused',async(t)=>{
  const repoDir=mkdtempSync(join(tmpdir(),'talos-cli-git-runs-full-'));
  const git=(...args:string[])=>spawnSync('git',args,{cwd:repoDir,encoding:'utf8',windowsHide:true});
  if(git('init','-q').status!==0){t.skip('git is not available here');return;}
  assert.equal(git('config','core.fsmonitor','node -e 0').status,0);
  const engine=createPermissionEngine({projectRoot:repoDir,rules:{allow:['Bash(*)'],ask:[],deny:[]},mode:'bypassPermissions'} as any);
  for(const comando of ['git status > NUL','git status 2>NUL','(git status)']){
    let card:Record<string,unknown>|null=null;
    await kernel.verificaPermessoScrittura({tipo:'shell',toolCallId:'c1',comando},{livelloAccesso:'su-richiesta',cartella:repoDir,chiediApprovazioneFn:async(azione:Record<string,unknown>)=>{card={...azione};return false;}});
    assert.equal(card?.gitEsegue,true,`${comando}: the kernel marks the git card`);
    const action=permissionActionFromApproval({azione:card} as any);
    const asked:any=await engine.decide(action,{interactive:true,mode:'bypassPermissions'} as any);
    assert.equal(asked.kind,'ask',`${comando}: Full access answered the git card without the person`);
    assert.match(asked.reason,/git settings of this folder/u);
    const alone:any=await engine.decide(action,{interactive:false,mode:'bypassPermissions'} as any);
    assert.deepEqual([alone.kind,alone.code],['deny','GIT_SETTINGS_NEED_PERSON'],`${comando} with nobody in front`);
  }
  /* the same unsplittable form without the mark keeps Full access as it was */
  const plain:any=await engine.decide({tool:'Bash',command:'git status > NUL'} as any,{interactive:false,mode:'bypassPermissions'} as any);
  assert.equal(plain.kind,'allow');
});
