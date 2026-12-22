/*
 * ASYNC phase, step 7 (owner 01/10). The person's `agents.*` configuration as the kernel's optional parameters
 * (session-registry.mjs `limitiDelega`, `figlioDefault`; subagent-orchestrator.mjs `limiti`). Only what is set is passed:
 * with nothing set the kernel gets no parameter at all and keeps its own limits (10 agents, depth 2) and the mother's
 * model and effort — the desktop's condition for the kernel change.
 */
import {join} from 'node:path';
import type {AgentsConfig} from '../config/types.ts';
import {offlineByEnvironment,PUBLIC_CATALOG_VARIABLE,publicCatalogOffByEnvironment} from '../remote/public-catalog.ts';

export type KernelDelegationOptions={
  limitiDelega?:{figliConcorrenti?:number;profondita?:number};
  figlioDefault?:{modello?:string;reasoning?:{effort:string}};
};

export function kernelDelegationOptions(agents:AgentsConfig|undefined):KernelDelegationOptions{
  const out:KernelDelegationOptions={};
  if(!agents)return out;
  const limits={...(agents.maxConcurrent!==undefined?{figliConcorrenti:agents.maxConcurrent}:{}),...(agents.maxDepth!==undefined?{profondita:agents.maxDepth}:{})};
  if(Object.keys(limits).length)out.limitiDelega=limits;
  const child={...(agents.model?{modello:agents.model}:{}),...(agents.reasoningEffort?{reasoning:{effort:agents.reasoningEffort}}:{})};
  if(Object.keys(child).length)out.figlioDefault=child;
  return out;
}

/*
 * G1 A2b in the CLI (lot 2): the kernel's `agentiDelega`, the same shape the PC builds (server.mjs `agentiDelega`). `cloudSpento`
 * follows the administrator's switches that turn the PC's `catalogoPubblicoSpento` on (config.mjs: the public catalog variable or
 * TALOS_OFFLINE); `cartellaProfili` is `~/.talos/agents`, the folder the PC reads too. With it the kernel offers the profiles, steer
 * and continue; the profiles of `<project>/.talos/agents` only in a trusted folder (`fiduciaDellaCartellaFn`, the CLI trust cache).
 */
export type KernelAgentsDelegation={agentiDelega:{cloudSpento:boolean;cartellaProfili:string}};
export function kernelAgentsDelegation({env,home}:{env:Record<string,string|undefined>;home:string}):KernelAgentsDelegation{
  const cloudSpento=publicCatalogOffByEnvironment(env[PUBLIC_CATALOG_VARIABLE])||offlineByEnvironment(env);
  return{agentiDelega:{cloudSpento,cartellaProfili:join(home,'.talos','agents')}};
}
