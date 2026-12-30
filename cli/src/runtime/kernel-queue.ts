import type {CliKernelQueue,CliKernelQueueItem,CliKernelQueueOrigin,CliQueueWait} from './types.ts';

/* F-Q1 (owner 03/10, «Come Claude Code, completo»): the kernel's queue as the CLI reads it — `statoCodaDi` in
   session-registry.mjs, carried by CUSTOM talos.coda and by `accodaMessaggio`/`statoCoda`. Unknown shapes read as empty. */
/* The kernel's `origine`, in English: no origin is the person; an origin the CLI does not know reads as a dialogue message (the
   screen shows no text for it, and v2 never carries the model-facing note). Row 316: `answer` is the person's late answer to a
   question, in the words the kernel wrote for the model: it is neither the person's message nor a sub-agent's. */
const ORIGINS:Readonly<Record<string,CliKernelQueueOrigin>>={delega:'delegation',sfondo:'background',workflow:'workflow','risposta-domanda':'answer','risposta-piano':'plan-answer','risposta-permesso':'permission-answer'};
const ENGLISH=new Set<string>(['person','delegation','dialogue','background','workflow','answer','plan-answer','permission-answer']);
/** The person's late answer to a question, to a plan or to a permission: the kernel's words, not the person's message. */
export const isAnswerOrigin=(value:unknown):value is 'answer'|'plan-answer'|'permission-answer'=>value==='answer'||value==='plan-answer'||value==='permission-answer';
/* The request a CUSTOM `talos.permesso-aperto` names, when the fact asked for is exactly `true`. Anything else is null. */
const openPermissionOf=(raw:unknown,fact:'altroLavoro'|'richiestoDiNuovo'):string|null=>{
  const value=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  return value[fact]===true&&typeof value.requestId==='string'&&value.requestId?value.requestId:null;
};
/** TALOS went on working while that permission stayed open. */
export const overtakenApprovalOf=(raw:unknown):string|null=>openPermissionOf(raw,'altroLavoro');
/** S5: that permission is asked a second time, because TALOS went on working after the first. */
export const repeatedApprovalOf=(raw:unknown):string|null=>openPermissionOf(raw,'richiestoDiNuovo');
/* Row 316: the card that holds a ready message back (`aspettaLaCarta`), only the ones the CLI knows. */
const WAITS:Readonly<Record<string,CliQueueWait>>={mcp:'mcp',abbonamento:'subscription','uso-del-computer':'computer-use',permesso:'permission'};
const WAITS_ENGLISH=new Set<string>(Object.values(WAITS));
export function queueOriginOf(value:unknown,dialogueKind?:unknown):CliKernelQueueOrigin{
  if(typeof value==='string'&&Object.hasOwn(ORIGINS,value))return ORIGINS[value]!;
  if(typeof dialogueKind==='string'&&dialogueKind)return'dialogue';
  return typeof value==='string'&&value?'dialogue':'person';
}
export const isQueueOrigin=(value:unknown):value is CliKernelQueueOrigin=>typeof value==='string'&&ENGLISH.has(value);
/** A queue's own facts beside its items (row 316). Absent or malformed stays absent. Reads the kernel's names and the English ones. */
export function queueFactsOf(raw:unknown):{revision?:number;waitingFor?:CliQueueWait}{
  const value=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  const revision=value.revisione??value.revision,wait=value.aspettaLaCarta??value.waitingFor;
  const waitingFor=typeof wait!=='string'?undefined:Object.hasOwn(WAITS,wait)?WAITS[wait]:WAITS_ENGLISH.has(wait)?wait as CliQueueWait:undefined;
  return{...(Number.isSafeInteger(revision)&&Number(revision)>=0?{revision:Number(revision)}:{}),...(waitingFor?{waitingFor}:{})};
}
/** The same for one item: chosen with «send now», held by a window that is editing it. Only `true` counts. */
export function queueItemFactsOf(raw:unknown):{urgent?:true;editing?:true}{
  const row=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  return{...(row.urgente===true||row.urgent===true?{urgent:true as const}:{}),...(row.inModifica===true||row.editing===true?{editing:true as const}:{})};
}
/** The questions, the plans and the permissions a delivery left open (the kernel's `carteAperte`; `openQuestions`, `openPlans`,
 *  `openPermissions` in v2). Whether TALOS then worked past a permission is told apart, by `talos.permesso-aperto`. */
export function openQuestionsOf(raw:Record<string,unknown>):{openQuestions?:string[];openPlans?:string[];openPermissions?:string[]}{
  const idsOf=(kind:string,named:unknown)=>(Array.isArray(raw.carteAperte)?raw.carteAperte.map((row:any)=>row?.tipo===kind?row.requestId:null):Array.isArray(named)?named:[])
    .filter((id:unknown):id is string=>typeof id==='string'&&id!=='');
  const openQuestions=idsOf('domanda',raw.openQuestions),openPlans=idsOf('piano',raw.openPlans),openPermissions=idsOf('permesso',raw.openPermissions);
  return{...(openQuestions.length?{openQuestions}:{}),...(openPlans.length?{openPlans}:{}),...(openPermissions.length?{openPermissions}:{})};
}
export function kernelQueueOf(raw:unknown):CliKernelQueue{
  const value=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  const rows=Array.isArray(value.voci)?value.voci:Array.isArray(value.items)?value.items:[];
  const items:CliKernelQueueItem[]=[];
  for(const row of rows){
    if(!row||typeof row!=='object')continue;
    const r=row as Record<string,unknown>;
    const id=typeof r.id==='string'?r.id:'';const text=typeof r.testo==='string'?r.testo:typeof r.text==='string'?r.text:'';
    const images=Number.isSafeInteger(r.immagini)?Number(r.immagini):Number.isSafeInteger(r.images)?Number(r.images):0;
    const origin=isQueueOrigin(r.origin)?r.origin:queueOriginOf(r.origine,r.dialogueKind);
    /* row 316: a message of images alone has no words, and it waits its turn like the others */
    if(!id||(!text&&!(origin==='person'&&images>0)))continue;
    const childId=typeof r.childId==='string'&&r.childId?r.childId:undefined;
    items.push({id,text,images,origin,...(childId?{childId}:{}),...queueItemFactsOf(r)});
  }
  return{items,paused:(value.inPausa===true||value.paused===true)&&items.length>0,...queueFactsOf(value)};
}
