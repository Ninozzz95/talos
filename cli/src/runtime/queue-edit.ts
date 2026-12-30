/*
 * Row 316, T3: «edit» on a message of the kernel's queue, `modificaCoda`. The kernel keeps the message aside while the editor is open
 * (a hold of one minute, renewed while the person writes), so it keeps its place and no turn reads half an edit; saving puts the new
 * text in that same place. The kernel's words are read once, here, and told as four outcomes.
 */
import {renderPromptWithAttachments,validateCliAttachments,type CliAttachment} from './attachments.ts';

/** `revision` is the queue as the person saw it, `token` the hold this window has; `text` and `attachments` go with `save` only. */
export type CliQueueEditRequest={id:string;action:'open'|'renew'|'cancel'|'save';revision?:number|undefined;token?:string|undefined;text?:string;attachments?:readonly CliAttachment[]};
/** `ok`: done; `token` when the hold is new, `text` (what is queued now) for `open`. `gone`: no longer waiting. `changed`: the queue is not
 *  the one of `revision`; the answer carries the one of now. `refused`: the message stays as it was, `why` says the reason. */
export type CliQueueEditResult=
  |{status:'ok';token?:string;revision?:number;text?:string}
  |{status:'gone'}
  |{status:'changed';revision?:number}
  |{status:'refused';why:'elsewhere'|'too-long'|'not-yours'|'not-saved'|'other'};

const ACTIONS={open:'apri',renew:'rinnova',cancel:'annulla',save:'salva'} as const;
const REFUSALS:Record<string,'elsewhere'|'too-long'|'not-yours'|'not-saved'>={
  'queue-message-edited-elsewhere':'elsewhere','queue-message-too-long-to-edit':'too-long',
  'queue-message-not-yours':'not-yours','queue-change-not-saved-to-disk':'not-saved',
};

/** A message with a bubble (written on another surface) is edited by its sentence alone: the kernel keeps what follows it. */
function rowOf(queue:any,id:string){return Array.isArray(queue?.voci)?queue.voci.find((row:any)=>row?.id===id):undefined;}

export function queueEditResultOf(x:any,id:string,action:CliQueueEditRequest['action']):CliQueueEditResult{
  const revision=Number.isSafeInteger(x?.coda?.revisione)?{revision:x.coda.revisione as number}:{};
  if(x?.ok===true){
    const row=action==='open'?rowOf(x.coda,id):undefined,text=row?.bolla?.testo??row?.testo;
    return{status:'ok',...(typeof x.segno==='string'?{token:x.segno}:{}),...revision,...(typeof text==='string'?{text}:{})};
  }
  if(x?.reason==='queue-message-gone'||x?.reason==='session-not-found')return{status:'gone'};
  if(x?.reason==='queue-changed')return{status:'changed',...revision};
  return{status:'refused',why:REFUSALS[String(x?.reason)]??'other'};
}

type QueueEditDoor={
  modificaCoda?(sessionId:string,request:Record<string,unknown>):any;
  statoCoda?(sessionId:string):any;
};
export async function askQueueEdit(registry:QueueEditDoor,sessionId:string,{id,action,revision,token,text,attachments}:CliQueueEditRequest):Promise<CliQueueEditResult>{
  const request:Record<string,unknown>={id,azione:ACTIONS[action],revisione:revision,segno:token??null};
  if(action==='save'){
    const files=rowOf(registry.statoCoda?.(sessionId),id)?.bolla?[]:validateCliAttachments(attachments).filter(row=>row.kind==='text');
    request.testo=renderPromptWithAttachments(String(text??''),files);
  }
  return queueEditResultOf(await registry.modificaCoda!(sessionId,request),id,action);
}
