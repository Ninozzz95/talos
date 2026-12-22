import {createHash} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';

export type CliPaths = {
  configRoot:string; dataRoot:string; cacheRoot:string; sessionsRoot:string; logsRoot:string; projectOverridesRoot:string; queueRoot:string; checkpointsRoot?:string;
  trust:{hooks:string;mcp:string;plugins:string;projects:string;skills?:string};
};
export class CliPathError extends Error {
  code:string;
  constructor(code:string){super(code);this.name='CliPathError';this.code=code;}
}

export function resolveCliPaths(env:Record<string,string|undefined>, platform:NodeJS.Platform, home:string):CliPaths {
  if (platform === 'win32') {
    if (!env.APPDATA || !env.LOCALAPPDATA) throw new CliPathError('PROFILE_PATH_UNAVAILABLE');
    const w = path.win32;
    const configRoot=w.join(env.APPDATA,'TALOS-CLI'); const dataRoot=w.join(env.LOCALAPPDATA,'TALOS-CLI'); const cacheRoot=w.join(dataRoot,'cache');
    return {configRoot,dataRoot,cacheRoot,sessionsRoot:w.join(dataRoot,'sessions'),logsRoot:w.join(dataRoot,'logs'),projectOverridesRoot:w.join(dataRoot,'projects'),queueRoot:w.join(dataRoot,'queues'),checkpointsRoot:w.join(dataRoot,'checkpoints'),trust:{hooks:w.join(dataRoot,'trust','hooks'),mcp:w.join(dataRoot,'trust','mcp'),plugins:w.join(dataRoot,'trust','plugins'),projects:w.join(dataRoot,'trust','projects'),skills:w.join(dataRoot,'trust','skills')}};
  }
  if (!home) throw new CliPathError('PROFILE_PATH_UNAVAILABLE');
  const p=path.posix;
  const configRoot=env.XDG_CONFIG_HOME||p.join(home,'.config','talos-cli');
  const dataRoot=env.XDG_STATE_HOME||p.join(home,'.local','state','talos-cli');
  const cacheRoot=env.XDG_CACHE_HOME||p.join(home,'.cache','talos-cli');
  return {configRoot,dataRoot,cacheRoot,sessionsRoot:p.join(dataRoot,'sessions'),logsRoot:p.join(dataRoot,'logs'),projectOverridesRoot:p.join(dataRoot,'projects'),queueRoot:p.join(dataRoot,'queues'),checkpointsRoot:p.join(dataRoot,'checkpoints'),trust:{hooks:p.join(dataRoot,'trust','hooks'),mcp:p.join(dataRoot,'trust','mcp'),plugins:p.join(dataRoot,'trust','plugins'),projects:p.join(dataRoot,'trust','projects'),skills:p.join(dataRoot,'trust','skills')}};
}

export function normalizeProjectRoot(root:string, platform:NodeJS.Platform=process.platform):string {
  const api=platform==='win32'?path.win32:path.posix;
  let normalized=api.normalize(root);
  const parsed=api.parse(normalized);
  while (normalized.length>parsed.root.length && normalized.endsWith(api.sep)) normalized=normalized.slice(0,-1);
  if (platform==='win32') normalized=normalized.replace(/^([A-Z]):/u,(_,d:string)=>`${d.toLowerCase()}:`).toLowerCase();
  return normalized;
}
export function projectId(root:string, platform:NodeJS.Platform=process.platform):string { return createHash('sha256').update(normalizeProjectRoot(root,platform)).digest('hex').slice(0,32); }
/*
 * CLI lot 1 (17/12/2026): the kernel puts its temporaries, and the git-read shadows beside them (letture-su-richiesta.mjs,
 * `dirname(radiceScratch())`), under TALOS_SCRATCH_DIR, else `%LOCALAPPDATA%\TALOS\cache\scratch`: the PC app's data folder, and
 * from a terminal of the PC app the CLI even inherits the app's TALOS_SCRATCH_DIR. The CLI's temporaries belong to the CLI:
 * `<CLI cache>\scratch`, set where the CLI starts, over anything inherited. Each tool keeps one home of its own (Hermes
 * hermes_constants.py:144, HERMES_HOME; Codex utils/home-dir/src/lib.rs:6, CODEX_HOME).
 */
/** The kernel's scratch root for the CLI: `<cache>/scratch` in the CLI's own data folder. */
export function kernelScratchRoot(paths:CliPaths, platform:NodeJS.Platform=process.platform):string { return (platform==='win32'?path.win32:path.posix).join(paths.cacheRoot,'scratch'); }
/** Points the kernel's scratch root (and so its git-read shadows) at the CLI's data folder, replacing an inherited one. */
export function pinKernelScratchRoot(paths:CliPaths, env:Record<string,string|undefined>=process.env, platform:NodeJS.Platform=process.platform):void { env.TALOS_SCRATCH_DIR=kernelScratchRoot(paths,platform); }
export async function ensureCliPaths(paths:CliPaths):Promise<void> {
  const dirs=[paths.configRoot,paths.dataRoot,paths.cacheRoot,paths.sessionsRoot,paths.logsRoot,paths.projectOverridesRoot,paths.queueRoot,...(paths.checkpointsRoot?[paths.checkpointsRoot]:[]),...Object.values(paths.trust)];
  for (const dir of dirs) await mkdir(dir,{recursive:true,mode:0o700});
}
