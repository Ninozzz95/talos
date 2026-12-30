/*
 * Row 125: the one way a test removes its temporary folder. Not a test file (no `.test.ts`), imported by them.
 *
 * On Windows a child still ending, or a SQLite file still open, holds the folder for a while. `rmSync` with `maxRetries` does not
 * wait for them: it blocks the very thread whose events (a child's exit, a worker's close) would free the folder. Here the wait
 * is asynchronous, bounded, and only for the codes that mean «still in use»; past the bound the error names what is left.
 */
import {readdirSync,rmSync} from 'node:fs';
import {join,relative} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const STILL_IN_USE=new Set(['EPERM','EBUSY','ENOTEMPTY']);
const MAX_NAMES=10;

/** The files and the empty folders left under `root`, relative to it: what a person looks for. */
function leftUnder(root:string):string[]{
  const left:string[]=[];
  const walk=(dir:string)=>{
    let entries;try{entries=readdirSync(dir,{withFileTypes:true});}catch{left.push(relative(root,dir)||'.');return;}
    if(!entries.length)left.push(relative(root,dir)||'.');
    for(const entry of entries){const full=join(dir,entry.name);if(entry.isDirectory())walk(full);else left.push(relative(root,full));}
  };
  walk(root);return left;
}

export async function removeTemp(root:string,{timeoutMs=5_000,stepMs=50,rm=(dir:string)=>rmSync(dir,{recursive:true,force:true})}:{timeoutMs?:number;stepMs?:number;rm?:(dir:string)=>void}={}):Promise<void>{
  const deadline=Date.now()+timeoutMs;
  for(;;){
    try{rm(root);return;}
    catch(error:any){
      if(!STILL_IN_USE.has(error?.code))throw error;
      if(Date.now()>=deadline){
        const left=leftUnder(root);const more=left.length>MAX_NAMES?` and ${left.length-MAX_NAMES} more`:'';
        throw new Error(`temporary folder not removed after ${timeoutMs} ms, still there: ${left.slice(0,MAX_NAMES).join(', ')}${more}`,{cause:error});
      }
    }
    await delay(stepMs);
  }
}

/** Runs `run`, then always `cleanup`. The first error is the one a person must read: a cleanup that fails after it is only said. */
export async function withCleanup<T>(run:()=>Promise<T>|T,cleanup:()=>Promise<void>|void,say:(line:string)=>void=line=>{process.stderr.write(line);}):Promise<T>{
  let result:T;
  try{result=await run();}
  catch(first){
    try{await cleanup();}catch(error){say(`the cleanup failed too, after the error of the test: ${error instanceof Error?error.message:String(error)}\n`);}
    throw first;
  }
  await cleanup();
  return result;
}
