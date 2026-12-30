/*
 * `talos project trust` asks a person on a real terminal (22/12/2026), so the smoke, the bench and the acceptance scenarios cannot call it.
 * This prepares THEIR throwaway profile through the same authority, with the same store. It is not a command of TALOS and is not in the
 * package; without TALOS_TEST_PROFILE=1 it refuses, so it does not decide for a person's own profile by mistake.
 *
 *   node scripts/trust-test-profile.ts --project <folder>
 */
import {homedir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {resolveCliPaths} from '../src/paths.ts';
import {createTrustAuthority} from '../src/security/trust-authority.ts';

export async function trustTestProject({project,env}:{project:string;env:Record<string,string|undefined>}):Promise<void>{
  if(env.TALOS_TEST_PROFILE!=='1')throw new Error('TRUST_TEST_PROFILE_ONLY: set TALOS_TEST_PROFILE=1 for a throwaway profile; a person runs `talos project trust`');
  const homeDir=(process.platform==='win32'?env.USERPROFILE:env.HOME)||homedir();
  await createTrustAuthority({projectRoot:project,trustRoot:resolveCliPaths(env,process.platform,homeDir).trust.projects,homeDir}).trustProject({includeNested:true});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const at=process.argv.indexOf('--project');const project=at>0?process.argv[at+1]:undefined;
  if(!project)throw new Error('usage: node scripts/trust-test-profile.ts --project <folder>');
  await trustTestProject({project,env:process.env});
}
