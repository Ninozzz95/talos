import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {t} from '../i18n/index.ts';
import {findTalosRepoRoot} from './repo.ts';

/* The terminal rows and the v2 card must read the same installed kernel (source, vendor or bundle). */
type KernelMasks={
  comandoPerIlRegistro?:(text:string,shell?:string)=>string;
  oscuraPerStruttura?:(value:unknown,options?:{comandi?:boolean})=>unknown;
  oscuraFormeDiSegreto?:(text:string,options?:{soloLaChiave:boolean;shell?:string})=>string;
  eIlComando?:(name:string)=>boolean;
  AVVISO_LETTURA_DUBBIA?:string;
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
  const masked=kernelMasks.oscuraFormeDiSegreto(text,{soloLaChiave:true,...(shell?{shell}:{})});
  /* The kernel puts a sentence of its own, in the desktop's language, above a command its card cannot read to the end (a line break inside
     quotes for cmd). Here it is said in English and on the command's own line, so it adds no line break of its own to the card. */
  const notice=kernelMasks.AVVISO_LETTURA_DUBBIA?`${kernelMasks.AVVISO_LETTURA_DUBBIA}\n`:'';
  if(notice&&masked.startsWith(notice)&&!text.startsWith(notice))return unreadCommandPrefix()+exact(masked.slice(notice.length));
  return exact(masked);
}
/** What stands before a command the card cannot read to the end. */
export function unreadCommandPrefix():string{return `${t('approval.unreadCommand')} `;}
