/*
 * CLI 0.7.2, judge v2998 condition 1 (user test of 01/12/2026, point 5): a saved retired id (`openai:gpt-5-nano`) already goes on the
 * wire as its replacement (core 1eb2f48cb, model-destination.mjs `separaFonteModello`), but the screen and `-p` started from the saved
 * id, so every label said gpt-5-nano. main folds the configured model ONCE, in memory, with the core's own table
 * (harness-ui/src/modelli-ritirati.mjs `modelloSulFilo`, a module with no imports, read before the first frame): the status bar, the
 * header, /model and each turn show what goes on the wire. The config file is never written here.
 * Like Hermes, which prints the folded id it sends (hermes_cli/model_normalize.py:95).
 */
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {findTalosRepoRoot} from './repo.ts';

export type WireModel=(model:string)=>string;
const same:WireModel=model=>model;

/** The core's fold from `repoRoot` (default: the runtime this CLI loads). Missing or broken: the id as written, as before. */
export async function loadWireModel(repoRoot?:string):Promise<WireModel>{
  try{
    const mod:any=await import(pathToFileURL(join(repoRoot??findTalosRepoRoot(),'harness-ui','src','modelli-ritirati.mjs')).href);
    if(typeof mod?.modelloSulFilo!=='function')return same;
    return model=>{try{const out=mod.modelloSulFilo(model);return typeof out==='string'&&out?out:model;}catch{return model;}};
  }catch{return same;}
}
