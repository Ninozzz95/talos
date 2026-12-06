/*
 * Owner request 268 (16/11 14:03): a faster start. The profile of a short start (m04-startup-profile.measure.ts) spends about a quarter of
 * the time before the composer in V8 compiling the bundle's modules. Node keeps that work on disk when asked (module.enableCompileCache,
 * Node docs «Module compile cache»): the program turns it on in TALOS's own cache folder before it imports the screen, so the screen's
 * chunks and the kernel compile once per version. A person's own NODE_COMPILE_CACHE or NODE_DISABLE_COMPILE_CACHE is left alone; any
 * failure only means the start compiles as before.
 */
import * as nodeModule from 'node:module';
import {join} from 'node:path';

export const COMPILE_CACHE_FOLDER='v8-compile-cache';
type Enable=(directory:string)=>{status:number;directory?:string;message?:string};
const nodeEnable=(nodeModule as unknown as {enableCompileCache?:Enable}).enableCompileCache;
/* Node's module.constants.compileCacheStatus: ENABLED 1, ALREADY_ENABLED 2 (FAILED 0, DISABLED 3) */
const ON=new Set([1,2]);

/** Turns the compile cache on for what is imported from now on; true when it is on. */
export function enableStartupCompileCache(paths:{cacheRoot:string},options:{enable?:Enable|undefined;env?:Record<string,string|undefined>}={}):boolean{
  /* `enable: undefined` is a Node without the call (tests), not «use Node's» */
  const enable='enable' in options?options.enable:nodeEnable;const env=options.env??process.env;
  if(typeof enable!=='function'||env.NODE_COMPILE_CACHE||env.NODE_DISABLE_COMPILE_CACHE)return false;
  try{return ON.has(enable(join(paths.cacheRoot,COMPILE_CACHE_FOLDER)).status);}catch{return false;}
}
