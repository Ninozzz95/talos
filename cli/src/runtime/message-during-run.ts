/*
 * Row 316, T4: when TALOS reads a message sent while it works — as soon as the current step ends, or when the work is done. It is ONE
 * choice per computer: the PC keeps it in its data folder, and the terminal reads and writes that same file through the kernel's own
 * module (harness-ui/src/impostazione-messaggi-durante-il-lavoro.mjs), which looks at the file again whenever it changed. A choice made
 * in either place holds in the other without a restart. Where the PC was never installed the file appears only when the person chooses.
 */
import {homedir} from 'node:os';
import path from 'node:path';
import type {CliPaths} from '../paths.ts';
import {importTalosModule} from './repo.ts';

export const MESSAGE_DURING_RUN_FILE='.messaggi-durante-il-lavoro-impostazione.json';

export type MessageDuringRun={
  /** True when messages wait for the end of the work; read anew each time (date and size of the file). */
  atEnd():boolean;
  /** Saves the choice for the terminal and the PC; throws when it could not be saved. */
  choose(atEnd:boolean):Promise<void>;
};

/**
 * The PC's data folder, by the rule of harness-ui/desktop/profile.mjs `desktopProfile` (the CLI package does not carry it: repeated here,
 * and test/runtime/message-during-run.test.ts holds the two together). The applications' folder is Electron's `appData`: the parent of
 * the CLI's own configuration folder, except on macOS. null when the PC itself would refuse the folder.
 */
export function desktopDataFolder({configRoot,env=process.env,platform=process.platform,home=homedir()}:{configRoot:string;env?:Record<string,string|undefined>;platform?:string;home?:string}):string|null{
  const p=platform==='win32'?path.win32:path.posix;
  const profile=env.TALOS_DESKTOP_PROFILE||'production';
  if(profile!=='production'&&profile!=='preview')return null;
  const own=p.basename(configRoot).toLowerCase()==='talos-cli';
  const support=(folder:string)=>p.join(folder,'Library','Application Support');
  const appData=platform==='darwin'&&own?support(p.dirname(p.dirname(configRoot)))
    :platform==='darwin'&&env.XDG_CONFIG_HOME===configRoot?support(home)
      :own?p.dirname(configRoot):configRoot;
  const folder=env.TALOS_DESKTOP_DATA_DIR||p.join(appData,profile==='preview'?'TALOS Preview':'TALOS');
  return p.isAbsolute(folder)?folder:null;
}

/** The shared choice. Without the kernel's module or a folder it says the default and a choice fails: it never stops the terminal. */
export async function openMessageDuringRun({repoRoot,paths,env=process.env}:{repoRoot:string;paths:Pick<CliPaths,'configRoot'>;env?:Record<string,string|undefined>}):Promise<MessageDuringRun>{
  const folder=desktopDataFolder({configRoot:paths.configRoot,env});
  const kernel:any=folder?await importTalosModule(repoRoot,'impostazione-messaggi-durante-il-lavoro.mjs').catch(()=>null):null;
  if(!folder||typeof kernel?.creaImpostazioneMessaggiDuranteIlLavoro!=='function')
    return{atEnd:()=>false,choose:async()=>{throw new Error('MESSAGE_DURING_RUN_NOT_SAVED');}};
  /* its warnings go nowhere: a line on the console would break the screen, and the last good choice still holds */
  const setting=kernel.creaImpostazioneMessaggiDuranteIlLavoro({file:path.join(folder,MESSAGE_DURING_RUN_FILE),avvisa:()=>{}});
  return{atEnd:()=>setting.valore()==='fine',choose:async atEnd=>{await setting.scrivi({messageDuringRun:atEnd?'fine':'subito'});}};
}

/** The registry's option: the kernel asks it every time it looks at the queue. */
export async function messageDuringRunOption(input:Parameters<typeof openMessageDuringRun>[0]):Promise<{messageDuringRunFn:()=>'subito'|'fine'}>{
  const setting=await openMessageDuringRun(input);
  return{messageDuringRunFn:()=>setting.atEnd()?'fine':'subito'};
}
