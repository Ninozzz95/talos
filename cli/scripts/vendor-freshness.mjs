/*
 * Cure 029 (judge 18/12/2026 16:18). cli/vendor/ (gitignored, made by pack-vendor.mjs) was a copy of the kernel from 14/12, sourceCommit
 * a9f3e81d7, and the CLI tests loaded its old masks through findTalosRepoRoot: 40 false reds, and nothing said why. The package build
 * (bundle-kernel.mjs) now refuses a vendor/ whose manifest names another commit than HEAD or uncommitted kernel trees; the test runner warns.
 * Competitors: Hermes hermes_cli/main_web_build.py:92-112 compares the checkout fingerprint with the one recorded beside the built product and
 * acts when they differ; pi scripts/package-artifacts.mjs:16-19 records {commit, dirty} of the source it packs. Without git (an exported tree)
 * HEAD is unknown and only the dirty flag is checked, as Hermes returns early on a non-git install.
 */
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

export function vendorFreshness(vendorRoot,{head}={}){
  let manifest;try{manifest=JSON.parse(readFileSync(join(vendorRoot,'manifest.json'),'utf8'));}catch{return{present:false,problems:[]};}
  if(head===undefined){try{head=execFileSync('git',['rev-parse','HEAD'],{cwd:vendorRoot,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{head=null;}}
  const problems=[];
  if(head&&manifest.sourceCommit!==head)problems.push(`was copied from commit ${String(manifest.sourceCommit).slice(0,9)}, but HEAD is ${head.slice(0,9)}`);
  if(manifest.sourceDirty===true)problems.push('was copied from kernel trees with uncommitted changes');
  return{present:true,head,sourceCommit:manifest.sourceCommit??null,sourceDirty:manifest.sourceDirty??null,problems};
}

export function vendorWarning(vendorRoot,options){
  const {problems}=vendorFreshness(vendorRoot,options);
  return problems.length?`WARNING: cli/vendor ${problems.join(' and ')}; tests that find the repository through it load that old kernel. Rebuild it (node scripts/pack-vendor.mjs) or move it away.\n`:'';
}
