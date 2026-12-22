/*
 * Row 86, lot L5: /bug (alias /feedback), the CLI's «Report a problem». The report is built by the SAME core the PC uses
 * (segnalazione-comune.mjs, a generated copy): title, description and closed-list diagnostics, never the chat, never the host name.
 * TALOS sends nothing: on «Yes» the person's own browser opens GitHub, and the link is ALWAYS printed too (Hermes `/debug` keeps
 * the report local with `--local`; Claude Code's /feedback asks first with «No» selected). Without a terminal nothing opens.
 */
import {release as osRelease} from 'node:os';
import {join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {secretValuesFromEnvironment} from '../diagnostics/redact.ts';
import {preparaSegnalazione,indirizzoAmmesso,type EsitoDellaSegnalazione,type TipoDiSegnalazione} from './segnalazione-comune.mjs';
import {CLI_VERSION} from '../version.ts';
import {t} from '../i18n/index.ts';

export type BugKind=TipoDiSegnalazione;
export type BugReport=EsitoDellaSegnalazione;
export const BUG_KINDS:readonly BugKind[]=['bug','wrong_answer','idea'];
export const bugKindLabel=(kind:BugKind)=>t(`panel.bug.kind.${kind}`);
export const BUG_COPY_LINK=t('screen.bug.copyLink');

type Diagnostics={versione:string;sistema:{piattaforma:string|null;nome:string|null;arch:string};sessione:{fornitore?:string;modello?:string}|null};
/** Version, OS name and arch, provider and model in use: the core keeps only what passes its closed lists. No host name, ever. */
export function bugDiagnostics({version=CLI_VERSION,platform=process.platform as string,arch=process.arch as string,release=osRelease(),provider=null,model=null}:
  {version?:string;platform?:string;arch?:string;release?:string;provider?:string|null;model?:string|null}={}):Diagnostics{
  const piattaforma=platform==='win32'?'windows':platform==='darwin'?'macos':platform==='linux'?'linux':null;
  /* Windows 11 still reports 10.0: its build number starts at 22000 */
  const nome=piattaforma==='windows'?(Number(String(release).split('.')[2])>=22000?'Windows 11':'Windows 10'):piattaforma==='macos'?'macOS':piattaforma==='linux'?'Linux':null;
  /* «openrouter:deepseek/deepseek-v4» → the model part; the provider is said apart */
  const bare=model?String(model).replace(/^[a-z0-9-]+:/u,''):null;
  const sessione=provider||bare?{...(provider?{fornitore:provider}:{}),...(bare?{modello:bare}:{})}:null;
  return{versione:version,sistema:{piattaforma,nome,arch},sessione};
}

export function prepareBugReport({kind,title,description='',diagnostics,secrets=[],now}:
  {kind:BugKind;title:string;description?:string;diagnostics:Diagnostics|null;secrets?:readonly string[];now?:Date}):BugReport{
  return preparaSegnalazione({prodotto:'cli',tipo:kind,titolo:title,descrizione:description,diagnostica:diagnostics,segretiNoti:[...secrets],...(now?{adesso:now}:{})});
}

/**
 * Cure L5b (review L5, finding 2): the known secrets are the environment's AND the saved keys (`known-secrets.ts`), as on the PC
 * (segnalazione-prepara.mjs:47-49). ⛔ Fail closed: no reader, or a reader that throws, gives a refusal, never a report.
 */
export async function prepareCheckedBugReport({kind,title,description='',diagnostics,env=process.env,savedSecrets,now}:
  {kind:BugKind;title:string;description?:string;diagnostics:Diagnostics|null;env?:Record<string,string|undefined>;savedSecrets?:()=>Promise<readonly string[]>|readonly string[];now?:Date}):
  Promise<{report:BugReport|null;refusal:string|null}>{
  let saved:readonly string[];
  try{if(typeof savedSecrets!=='function')throw new Error('BUG_SECRETS_UNAVAILABLE');saved=await savedSecrets();if(!Array.isArray(saved))throw new Error('BUG_SECRETS_UNAVAILABLE');}
  catch{return{report:null,refusal:t('screen.bug.secretsUnavailable')};}
  const report=prepareBugReport({kind,title,description,diagnostics,secrets:[...secretValuesFromEnvironment(env),...saved],...(now?{now}:{})});
  if(report.stato==='bloccata'||!report.anteprima)return{report:null,refusal:blockedMessage(report)};
  return{report,refusal:null};
}

/** The refusal names the field, never what was found in it. */
export function blockedMessage(report:BugReport):string{
  const fields=report.bloccoIn.map(field=>field==='titolo'?t('screen.bug.field.title'):t('screen.bug.field.description'));
  return t('screen.bug.blocked',{field:fields.join(' / ')||t('screen.bug.field.description')});
}

/** «Yes»: the browser opens the core's link, re-checked here; the copy line is printed whether or not a browser opened. */
export function openBugReport(report:BugReport,{open}:{open:(url:string)=>boolean}):string[]{
  if(!report.url)return[t('screen.bug.tooLong')];
  if(!indirizzoAmmesso(report.url))return[t('screen.bug.refused')];
  open(report.url);
  return[t('screen.bug.opening'),`${BUG_COPY_LINK}${report.url}`];
}

/**
 * «Save as file»: the same markdown the preview shows, to `<CLI data folder>/reports` (paths.ts `dataRoot`), never the project
 * folder, where it could be committed (cure L5b, review L5 finding 5). `wx` never overwrites: a second save in the same minute
 * becomes `…-2.md`, `…-3.md`; the full path is said.
 */
const SAVE_TRIES=100;
export async function saveBugReport(report:BugReport,{dataRoot,write=(path,text)=>writeFile(path,text,{encoding:'utf8',flag:'wx'}),makeDir=dir=>mkdir(dir,{recursive:true}).then(()=>undefined)}:
  {dataRoot:string;write?:(path:string,text:string)=>Promise<void>;makeDir?:(dir:string)=>Promise<void>}):Promise<string>{
  if(!report.file)throw new Error('BUG_REPORT_NOT_READY');
  const dir=join(dataRoot,'reports');await makeDir(dir);
  const name=report.file.nome;const dot=name.lastIndexOf('.');const stem=dot>0?name.slice(0,dot):name;const ext=dot>0?name.slice(dot):'';
  for(let n=1;n<=SAVE_TRIES;n++){
    const path=join(dir,n===1?name:`${stem}-${n}${ext}`);
    try{await write(path,report.file.testo);return path;}
    catch(error:any){if(error?.code!=='EEXIST')throw error;}
  }
  throw Object.assign(new Error('BUG_REPORT_NAME_TAKEN'),{code:'BUG_REPORT_NAME_TAKEN'});
}

/** No terminal (a pipe, `talos -p "/bug …"`): nothing opens, only the markdown is printed. A blocked report prints the refusal. */
export async function headlessBugReport({args,diagnostics,env=process.env,savedSecrets,write,writeErr,open:_open}:
  {args:readonly string[];diagnostics:Diagnostics|null;env?:Record<string,string|undefined>;savedSecrets?:()=>Promise<readonly string[]>|readonly string[];write:(text:string)=>void;writeErr:(text:string)=>void;open?:(url:string)=>boolean}):Promise<number>{
  const title=args.join(' ').trim();
  if(!title){writeErr(`${t('screen.bug.titleMissing')}\n`);return 2;}
  const {report,refusal}=await prepareCheckedBugReport({kind:'bug',title,diagnostics,env,...(savedSecrets?{savedSecrets}:{})});
  if(!report?.anteprima){writeErr(`${refusal??t('screen.bug.secretsUnavailable')}\n`);return 1;}
  write(`${report.anteprima}\n`);
  return 0;
}
