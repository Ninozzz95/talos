/*
 * Owner request 47, C12b «Git in lettura» (cli/FORMA-FILE-GIT-PROCESSI-NOTIFICHE-2026-11-01.md; Frontend 01/11): /git as one page, no tabs.
 * The head «Branch: main ↑2 ↓1» against the remote git already knows (no fetch, so no «fetched N min ago»: that fact is not read), then the
 * groups Staged · Modified · New · Stashed · Recent commits, each only when it holds something. No «Pull requests» row: the CLI has no
 * source for it. r reads it again. Writing (stage, commit, push) is C12c, with its cards; not on this page yet.
 */
import {t} from '../../i18n/index.ts';
import type {GitPage} from '../../workspace/git-status.ts';
import {S,type SegRow} from './sheet.ts';
import type {SheetState} from './commands.ts';

/* a long group is cut at this many rows, and says how many more it holds */
const GROUP_ROWS=12;

function branchRow(page:Extract<GitPage,{state:'ready'}>):SegRow{
  const b=page.status.branch;
  const name=b.name??t('panel.git.detached');
  const track=b.upstream&&b.ahead!==null&&b.behind!==null?`  ↑${b.ahead} ↓${b.behind}`:'';
  return[S(`  ${t('panel.git.branch',{name})}`),S(track,'dim'),...(b.upstream?[S(`  ${b.upstream}`,'faint')]:[S(`  ${t('panel.git.noUpstream')}`,'faint')])];
}
function group(title:string,lines:readonly SegRow[]):SegRow[]{
  if(!lines.length)return[];
  const shown=lines.slice(0,GROUP_ROWS);const more=lines.length-shown.length;
  return[[S('')],[S(`  ${title} ${lines.length}`,'faint')],...shown,...(more>0?[[S(`    ${t('panel.git.more',{count:more})}`,'faint')] as SegRow]:[])];
}
const files=(paths:readonly string[],role:string)=>paths.map(path=>[S('    '),S(path,role)] as SegRow);

/** The rows of the page for what was read. */
export function gitRows(page:GitPage|null):SegRow[]{
  if(page===null)return[[S('')],[S(`  ${t('panel.git.reading')}`,'dim')]];
  if(page.state!=='ready')return[[S('')],[S(`  ${t(page.state==='notRepository'?'panel.git.notRepository':page.state==='unsafe'?'panel.git.unsafe':'panel.git.failed')}`,'dim')]];
  const s=page.status;
  const rows:SegRow[]=[[S('')],branchRow(page),
    ...group(t('panel.git.staged'),files(s.staged,'ok')),
    ...group(t('panel.git.modified'),files(s.modified,'warn')),
    ...group(t('panel.git.untracked'),files(s.untracked,'acc')),
    ...group(t('panel.git.stashed'),page.stashes.map(stash=>[S('    '),S(stash.ref,'dim'),S(`  ${stash.subject}`)] as SegRow)),
    ...group(t('panel.git.commits'),page.commits.map(commit=>[S('    '),S(commit.hash,'dim'),S(`  ${commit.subject}`),S(`  ${commit.when}`,'faint')] as SegRow))];
  if(!s.staged.length&&!s.modified.length&&!s.untracked.length)rows.push([S('')],[S(`  ${t('panel.git.clean')}`,'dim')]);
  return rows;
}

/** /git: one page; `page` null while it is read. */
export function gitSheet(page:GitPage|null):SheetState{
  return{name:'git',panel:{title:t('panel.git.title'),sub:t('panel.git.sub'),tab:0,tabs:[{name:t('panel.git.title'),body:{kind:'info',lines:()=>gitRows(page),keys:[{key:'r',label:t('panel.git.readAgain')}]}}]}};
}
