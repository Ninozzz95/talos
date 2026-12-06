/*
 * Owner request 47, C12b «Git in lettura» (cli/FORMA-FILE-GIT-PROCESSI-NOTIFICHE-2026-11-01.md; Performance 01/11): what the /git page
 * shows, read when the page opens and never on a timer. ONE `git status --porcelain=v2 --branch -z` gives the branch, ahead and behind the
 * remote ALREADY known (no fetch: nothing is asked of the network) and the groups; the recent commits take a fixed `-n`; the stash list is
 * the third read. Every call takes the safe arguments of safe-git.ts (a copied `.git/config` runs nothing) and `--no-optional-locks`, so
 * the page never holds the index lock while the model runs `git`. Writing (stage, commit, push) is C12c, not here.
 */
import {execFile} from 'node:child_process';
import {safeGitArgs} from './safe-git.ts';

export const GIT_PAGE_COMMITS=10;
const STASHES=20;const TIMEOUT_MS=5000;const MAX_BUFFER=4*1024*1024;

export type GitBranch={name:string|null;upstream:string|null;ahead:number|null;behind:number|null};
export type GitStatus={branch:GitBranch;staged:string[];modified:string[];untracked:string[]};
export type GitCommit={hash:string;subject:string;when:string};
export type GitStash={ref:string;subject:string};
export type GitPage={state:'ready';status:GitStatus;commits:GitCommit[];stashes:GitStash[]}|{state:'notRepository'}|{state:'unsafe'}|{state:'failed'};

/* the path of an ordinary (1) or renamed (2) entry is what follows its fixed fields; it may hold spaces */
const pathAfter=(entry:string,fields:number)=>{let at=0;for(let i=0;i<fields;i++){at=entry.indexOf(' ',at)+1;if(at===0)return null;}return entry.slice(at)||null;};

/** `git status --porcelain=v2 --branch -z`, as git documents it: headers, then 1 (ordinary), 2 (renamed: the old path is the next entry), u (unmerged), ? (new). */
export function parseGitStatus(text:string):GitStatus{
  const branch:GitBranch={name:null,upstream:null,ahead:null,behind:null};const staged:string[]=[],modified:string[]=[],untracked:string[]=[];
  const entries=text.split('\0');
  for(let i=0;i<entries.length;i++){
    const entry=entries[i]!;
    if(entry.startsWith('# branch.head ')){const name=entry.slice(14);branch.name=name==='(detached)'?null:name;continue;}
    if(entry.startsWith('# branch.upstream ')){branch.upstream=entry.slice(18);continue;}
    const ab=/^# branch\.ab \+(\d+) -(\d+)$/u.exec(entry);if(ab){branch.ahead=Number(ab[1]);branch.behind=Number(ab[2]);continue;}
    if(entry.startsWith('? ')){untracked.push(entry.slice(2));continue;}
    const kind=entry[0];if(kind!=='1'&&kind!=='2'&&kind!=='u')continue;
    const path=pathAfter(entry,kind==='1'?8:kind==='2'?9:10);if(kind==='2')i++;
    if(!path)continue;
    const x=entry[2],y=entry[3];
    if(kind==='u'){modified.push(path);continue;}
    if(x&&x!=='.')staged.push(path);
    if(y&&y!=='.')modified.push(path);
  }
  return{branch,staged,modified,untracked};
}

const rows=(text:string)=>text.split('\x1e').map(row=>row.replace(/^\r?\n/u,'')).filter(Boolean).map(row=>row.split('\x1f'));
/** `git log --format=%h%x1f%s%x1f%cr%x1e`: a row without its three parts is skipped. */
export function parseRecentCommits(text:string):GitCommit[]{return rows(text).filter(parts=>parts.length===3).map(([hash,subject,when])=>({hash:hash!,subject:subject!,when:when!}));}
/** `git stash list --format=%gd%x1f%s%x1e`. */
export function parseStashes(text:string):GitStash[]{return rows(text).filter(parts=>parts.length===2).map(([ref,subject])=>({ref:ref!,subject:subject!}));}

type Run=(args:readonly string[])=>Promise<string>;
const realRun=(cwd:string):Run=>args=>new Promise((resolve,reject)=>{
  execFile('git',[...args],{cwd,timeout:TIMEOUT_MS,maxBuffer:MAX_BUFFER,windowsHide:true,encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}},
    (error,stdout)=>error?reject(error):resolve(String(stdout)));
});

/** The page's three reads. `unsafe`: Git could not say what the folder brings, so nothing ran; `notRepository`: the status read failed. */
export async function readGitPage(cwd:string,{safeArgs=safeGitArgs,run=realRun(cwd)}:{safeArgs?:(cwd:string)=>Promise<readonly string[]|null>;run?:Run}={}):Promise<GitPage>{
  let safe:readonly string[]|null;try{safe=await safeArgs(cwd);}catch{safe=null;}
  if(safe===null)return{state:'unsafe'};
  const git=(...args:string[])=>run(['--no-optional-locks',...safe!,...args]);
  let status:GitStatus;
  try{status=parseGitStatus(await git('status','--porcelain=v2','--branch','-z','--untracked-files=normal'));}catch{return{state:'notRepository'};}
  /* a repository with no commit yet has no log: the groups are still shown */
  const [commits,stashes]=await Promise.all([
    git('log',`-n${GIT_PAGE_COMMITS}`,'--no-color','--format=%h%x1f%s%x1f%cr%x1e').then(parseRecentCommits,()=>[]),
    git('stash','list',`-n${STASHES}`,'--format=%gd%x1f%s%x1e').then(parseStashes,()=>[]),
  ]);
  return{state:'ready',status,commits,stashes};
}
