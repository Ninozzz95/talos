import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {findTalosRepoRoot} from './repo.ts';

/* The terminal rows and the v2 card must read the same installed kernel (source, vendor or bundle). */
type KernelMasks={
  comandoPerIlRegistro?:(text:string,shell?:string)=>string;
  oscuraPerStruttura?:(value:unknown,options?:{comandi?:boolean})=>unknown;
  oscuraFormeDiSegreto?:(text:string,options?:{soloLaChiave:boolean;shell?:string})=>string;
  eIlComando?:(name:string)=>boolean;
};
async function loadMasks():Promise<KernelMasks|null>{
  try{
    const file=join(findTalosRepoRoot(),'harness-ui','src','forme-di-segreto.mjs');
    return await import(pathToFileURL(file).href) as KernelMasks;
  }catch{return null;}
}
export const kernelMasks=await loadMasks();

/** Only the kernel understands command syntax. Never expose a raw command when the masks are unavailable. */
export function maskApprovalCommand(text:string,exact:(value:string)=>string,shell?:string,forDisplay=true):string{
  if(!kernelMasks?.oscuraFormeDiSegreto||!kernelMasks.eIlComando)return '[redacted]';
  if(!forDisplay)return exact(kernelMasks.comandoPerIlRegistro?.(text,shell)??'[redacted]');
  return exact(kernelMasks.oscuraFormeDiSegreto(text,{soloLaChiave:true,...(shell?{shell}:{})}));
}
