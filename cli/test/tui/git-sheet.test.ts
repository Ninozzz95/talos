/*
 * Owner request 47, C12b: the /git page in the Frontend's words (01/11) — «Branch: main ↑2 ↓1», then Staged · Modified · New · Stashed ·
 * Recent commits, only the groups that hold something; no «Pull requests» row and no «fetched … ago» (no source for either).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {gitRows,gitSheet} from '../../src/tui/panel/git-sheet.ts';
import type {GitPage} from '../../src/workspace/git-status.ts';

const text=(page:GitPage|null)=>gitRows(page).map(row=>row.map(segment=>segment.text).join('')).join('\n');
const ready=(over:Partial<Extract<GitPage,{state:'ready'}>['status']>={},more:Partial<Extract<GitPage,{state:'ready'}>>={}):GitPage=>({state:'ready',
  status:{branch:{name:'main',upstream:'origin/main',ahead:2,behind:1},staged:[],modified:[],untracked:[],...over},commits:[],stashes:[],...more});

test('the head says the branch and ahead and behind the known remote; the groups follow in the mockup\'s order',()=>{
  const out=text(ready({staged:['a.ts'],modified:['b.ts'],untracked:['c.ts']},{stashes:[{ref:'stash@{0}',subject:'WIP on main'}],commits:[{hash:'abc1234',subject:'fix: one',when:'2 hours ago'}]}));
  assert.match(out,/Branch: main {2}↑2 ↓1 {2}origin\/main/u);
  const at=(word:string)=>out.indexOf(word);
  assert.ok(at('Staged 1')<at('Modified 1')&&at('Modified 1')<at('New 1')&&at('New 1')<at('Stashed 1')&&at('Stashed 1')<at('Recent commits 1'),out);
  assert.match(out,/abc1234 {2}fix: one {2}2 hours ago/u);
  assert.doesNotMatch(out,/Pull request|fetched/iu);
});

test('only the groups that hold something; a clean tree says so; no upstream and a detached head are said, never guessed',()=>{
  const clean=text(ready());
  assert.doesNotMatch(clean,/Staged|Modified|New|Stashed/u);
  assert.match(clean,/Nothing to commit/u);
  assert.match(text(ready({branch:{name:'work',upstream:null,ahead:null,behind:null}})),/Branch: work {2}no remote branch/u);
  assert.match(text(ready({branch:{name:null,upstream:null,ahead:null,behind:null}})),/Branch: detached/u);
  assert.doesNotMatch(text(ready({branch:{name:'work',upstream:null,ahead:null,behind:null}})),/↑/u);
});

test('a long group shows twelve rows and how many more; the page while reading, outside a repository and on a folder git cannot vouch for',()=>{
  const out=text(ready({modified:Array.from({length:15},(_,i)=>`f${i}.ts`)}));
  assert.match(out,/Modified 15/u);assert.match(out,/f11\.ts/u);assert.doesNotMatch(out,/f12\.ts/u);assert.match(out,/3 more/u);
  assert.match(text(null),/Reading/u);
  assert.match(text({state:'notRepository'}),/not a Git repository/u);
  assert.match(text({state:'unsafe'}),/could not check/u);
  const sheet=gitSheet(null);
  assert.equal(sheet.name,'git');assert.equal(sheet.panel.tabs.length,1);
  assert.deepEqual(sheet.panel.tabs[0]!.body.kind==='info'?sheet.panel.tabs[0]!.body.keys?.map(key=>key.key):null,['r']);
});
