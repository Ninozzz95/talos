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
  AVVISO_ESECUZIONE?:string;
};
async function loadMasks():Promise<KernelMasks|null>{
  try{
    const file=join(findTalosRepoRoot(),'harness-ui','src','forme-di-segreto.mjs');
    return await import(pathToFileURL(file).href) as KernelMasks;
  }catch{return null;}
}
export const kernelMasks=await loadMasks();

/* The kernel puts its own Italian sentence on the first line of a command it cannot read to the end (an open quote, a line break in
   one). The PC translates it on its card; here it is said in English, and it is never a part of the command. */
const unreadNotice=()=>t('approval.command.unread')+' ';
export function withoutUnreadNotice(text:string):string{const notice=unreadNotice();return text.startsWith(notice)?text.slice(notice.length):text;}
/** The two notices the kernel adds to a command, in English and once, also on a second pass. A sentence that was already in the
 * command stays as it was typed; `kernelRead` says the kernel had masked that text before, so its notices are not the user's. */
export function kernelNoticesInEnglish(masked:string,original:string,kernelRead=false):string{
  const unread=kernelMasks?.AVVISO_LETTURA_DUBBIA,runs=kernelMasks?.AVVISO_ESECUZIONE;
  let text=masked;
  if(unread&&text.startsWith(unread+'\n')&&(kernelRead||!original.startsWith(unread+'\n')))
    text=(withoutUnreadNotice(original)===original?unreadNotice():'')+text.slice(unread.length+1);
  if(runs&&(kernelRead||!original.includes(runs))){
    const said=' '+t('approval.command.executed');
    text=text.replaceAll(runs+said,runs).replaceAll(runs,said);
  }
  return text;
}

/** Only the kernel understands command syntax. Never expose a raw command when the masks are unavailable. */
export function maskApprovalCommand(text:string,exact:(value:string)=>string,shell?:string,forDisplay=true,kernelRead=false):string{
  if(!kernelMasks?.oscuraFormeDiSegreto||!kernelMasks.eIlComando)return '[redacted]';
  const masked=forDisplay?kernelMasks.oscuraFormeDiSegreto(text,{soloLaChiave:true,...(shell?{shell}:{})})
    :kernelMasks.comandoPerIlRegistro?.(text,shell)??'[redacted]';
  return exact(kernelNoticesInEnglish(masked,text,kernelRead));
}
