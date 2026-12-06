/*
 * Owner request 47, C12b (cli/FORMA-FILE-GIT-PROCESSI-NOTIFICHE-2026-11-01.md, «Git in lettura» first): the /git page reads the branch,
 * ahead and behind the remote ALREADY known (no fetch), and the groups Staged, Modified, New, Stashed, Recent commits, from ONE
 * `git status --porcelain=v2 --branch -z` (Performance 01/11), a fixed `-n` of commits and the stash list, with the safe arguments the
 * CLI already gives every Git it starts (safe-git.ts) and `--no-optional-locks`.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {parseGitStatus,parseRecentCommits,parseStashes,readGitPage,GIT_PAGE_COMMITS} from '../../src/workspace/git-status.ts';

const Z=(...entries:string[])=>entries.map(entry=>`${entry}\0`).join('');

test('one porcelain v2 status gives the branch, ahead and behind, and the three groups, with paths that hold spaces',()=>{
  const out=parseGitStatus(Z(
    '# branch.oid 1234567890abcdef','# branch.head main','# branch.upstream origin/main','# branch.ab +2 -1',
    '1 M. N... 100644 100644 100644 aaa bbb src/a.ts',
    '1 .M N... 100644 100644 100644 aaa bbb docs/my notes.md',
    '1 MM N... 100644 100644 100644 aaa bbb both.ts',
    '2 R. N... 100644 100644 100644 aaa bbb R100 new name.ts','old name.ts',
    'u UU N... 100644 100644 100644 100644 a b c clash.ts',
    '? fresh file.txt','! ignored.log'));
  assert.deepEqual(out.branch,{name:'main',upstream:'origin/main',ahead:2,behind:1});
  assert.deepEqual(out.staged,['src/a.ts','both.ts','new name.ts']);
  assert.deepEqual(out.modified,['docs/my notes.md','both.ts','clash.ts']);
  assert.deepEqual(out.untracked,['fresh file.txt']);
});

test('a detached head, a branch without upstream and a new repository say only what git knows',()=>{
  assert.deepEqual(parseGitStatus(Z('# branch.oid abc','# branch.head (detached)')).branch,{name:null,upstream:null,ahead:null,behind:null});
  assert.deepEqual(parseGitStatus(Z('# branch.oid (initial)','# branch.head work')).branch,{name:'work',upstream:null,ahead:null,behind:null});
  assert.deepEqual(parseGitStatus('').staged,[]);
});

test('recent commits and stashes are read from unit-separated rows; a broken row is skipped, not guessed',()=>{
  assert.deepEqual(parseRecentCommits('abc1234\x1ffix: one\x1f2 hours ago\x1e\ndef5678\x1ffeat: two\x1f3 days ago\x1e\nbroken\x1e'),
    [{hash:'abc1234',subject:'fix: one',when:'2 hours ago'},{hash:'def5678',subject:'feat: two',when:'3 days ago'}]);
  assert.deepEqual(parseStashes('stash@{0}\x1fWIP on main: abc fix\x1e\nstash@{1}\x1fOn main: try\x1e'),
    [{ref:'stash@{0}',subject:'WIP on main: abc fix'},{ref:'stash@{1}',subject:'On main: try'}]);
});

test('the page runs three read-only Git with the safe arguments and no optional locks, never fetch; a folder Git cannot vouch for is not read',async()=>{
  const calls:string[][]=[];
  const run=async(args:readonly string[])=>{calls.push([...args]);
    if(args.includes('status'))return Z('# branch.head main','1 .M N... 100644 100644 100644 a b x.ts');
    if(args.includes('log'))return 'abc1234\x1fone\x1fnow\x1e';
    return '';};
  const page=await readGitPage('C:/demo',{safeArgs:async()=>['-c','core.fsmonitor='],run});
  assert.equal(page.state,'ready');
  assert.equal(calls.length,3);
  for(const call of calls){assert.deepEqual(call.slice(0,3),['--no-optional-locks','-c','core.fsmonitor=']);assert.ok(!call.includes('fetch'));}
  assert.ok(calls.some(call=>call.includes('status')&&call.includes('--porcelain=v2')&&call.includes('--branch')&&call.includes('-z')));
  assert.ok(calls.some(call=>call.includes('log')&&call.includes(`-n${GIT_PAGE_COMMITS}`)));
  if(page.state==='ready')assert.deepEqual([page.status.modified,page.commits.length],[['x.ts'],1]);
  calls.length=0;
  assert.deepEqual(await readGitPage('C:/demo',{safeArgs:async()=>null,run}),{state:'unsafe'});
  assert.equal(calls.length,0,'nothing runs when the folder cannot be vouched for');
  assert.deepEqual(await readGitPage('C:/demo',{safeArgs:async()=>[],run:async()=>{throw Object.assign(new Error('fatal: not a git repository'),{code:128});}}),{state:'notRepository'});
});

test('a real repository: a commit, a staged file, a changed file, a new file and a stash, through the real safe arguments',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'talos-git-page-'));const git=(...args:string[])=>execFileSync('git',['-c','user.name=t','-c','user.email=t@t','-c','commit.gpgsign=false',...args],{cwd:dir,stdio:'pipe'});
  git('init','-q','-b','main');writeFileSync(join(dir,'a.txt'),'1\n');writeFileSync(join(dir,'b.txt'),'1\n');git('add','.');git('commit','-q','-m','first one');
  writeFileSync(join(dir,'a.txt'),'2\n');git('stash','push','-q','-m','kept aside');
  writeFileSync(join(dir,'a.txt'),'3\n');git('add','a.txt');writeFileSync(join(dir,'b.txt'),'2\n');writeFileSync(join(dir,'new one.txt'),'x\n');
  const page=await readGitPage(dir);
  assert.equal(page.state,'ready');if(page.state!=='ready')return;
  assert.deepEqual([page.status.branch.name,page.status.staged,page.status.modified,page.status.untracked],['main',['a.txt'],['b.txt'],['new one.txt']]);
  assert.deepEqual(page.commits.map(commit=>commit.subject),['first one']);
  assert.match(page.stashes[0]!.subject,/kept aside/u);
  /* the private temp of the test run is outside any repository */
  assert.deepEqual(await readGitPage(mkdtempSync(join(tmpdir(),'talos-not-git-'))),{state:'notRepository'});
});
