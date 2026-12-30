/*
 * Row 316, T5: «Move up» and «Move down» in /queue. The kernel's queue is reordered by the kernel (runtime/queue-order.ts) and the CLI's
 * own by the controller; the two never mix. One question at a time for both, and the order on the screen is the one announced, never a
 * guess: the sheet is drawn again from the queue, and the chosen row follows its message.
 */
import {t} from '../i18n/index.ts';
import type {CliQueueOrderResult} from '../runtime/queue-order.ts';
import type {CliRuntime} from '../runtime/types.ts';
import type {SheetAction,SheetState} from './panel/commands.ts';
import {screenQueue} from './queued-items.ts';
import type {TuiKernelQueue,TuiQueueEntry} from './session-controller.ts';

const KERNEL='kernel:';
export type QueueMoved={status:'moved'}|Exclude<CliQueueOrderResult,{status:'ok'}>;
/** `move` answers null when there was nothing to ask: an edge, an entry that is not the person's, a question still travelling. */
export type QueueMoves={kernelDoor():boolean;move(id:string,by:-1|1):Promise<QueueMoved|null>};

/** The list with one id a place up or down, or null at its edge. */
function swapped(ids:readonly string[],id:string,by:-1|1):string[]|null{
  const from=ids.indexOf(id),to=from+by;if(to<0||to>=ids.length)return null;
  const out=[...ids];[out[from],out[to]]=[out[to]!,out[from]!];return out;
}

export function createQueueMoves({runtime,session,queue,take,local,moveLocal}:{
  runtime:CliRuntime;session:()=>string|null;queue:()=>TuiKernelQueue;
  /** the kernel's queue of now, as its answer carries it */
  take:(queue:TuiKernelQueue)=>void;
  local:()=>readonly TuiQueueEntry[];moveLocal:(id:string,by:-1|1)=>Promise<void>;
}):QueueMoves{
  let travelling=false;
  const kernelDoor=()=>Boolean(runtime.reorderQueuedMessages)&&runtime.canReorderQueue?.()===true;
  async function inKernel(id:string,by:-1|1):Promise<QueueMoved|null>{
    const sessionId=session(),{items,revision}=queue();if(!sessionId||revision===undefined||!kernelDoor())return null;
    const row=items.find(item=>item.id===id);if(!row)return{status:'gone'};if(row.origin!=='person')return null;
    const ids=swapped(items.filter(item=>item.origin==='person').map(item=>item.id),id,by);if(!ids)return null;
    const out=await runtime.reorderQueuedMessages!(sessionId,{ids,revision});
    /* another chat is on the screen now: its queue is not this one */
    if(session()!==sessionId)return null;
    const held=queue().revision;
    /* a queue announced while the question travelled is newer than the answer */
    if('queue' in out&&out.queue&&(held===revision||(out.queue.revision??-1)>=(held??-1)))take(screenQueue(out.queue));
    return out.status==='ok'?{status:'moved'}:out;
  }
  async function inTerminal(id:string,by:-1|1):Promise<QueueMoved|null>{
    const ids=local().map(entry=>entry.id);if(!ids.includes(id))return{status:'gone'};
    if(!swapped(ids,id,by))return null;
    await moveLocal(id,by);return{status:'moved'};
  }
  return{kernelDoor,async move(id,by){
    if(travelling)return null;travelling=true;
    try{return id.startsWith(KERNEL)?await inKernel(id.slice(KERNEL.length),by):await inTerminal(id,by);}finally{travelling=false;}
  }};
}

function moveWords(out:Exclude<QueueMoved,{status:'moved'}>):string{
  if(out.status==='gone')return t('panel.queue.gone');
  if(out.status==='changed')return`${t('panel.queue.changed')} · ${t('panel.queue.orderNow')}`;
  return out.why==='not-saved'?`${t('panel.queue.notMoved')} · ${t('panel.queue.editNotSaved')}`:t('panel.queue.notMoved');
}
/** What the screen does with `u` and `j`. A move that worked needs no words: the row is seen moving. */
export async function runQueueMove(action:Extract<SheetAction,{kind:'queueMove'}>,{moves,say,fail}:{moves:QueueMoves;say:(text:string)=>void;fail:(error:unknown)=>void}):Promise<void>{
  try{const out=await moves.move(action.id,action.by);if(out&&out.status!=='moved')say(moveWords(out));}catch(error){fail(error);}
}

/** The open /queue drawn again from the queue of now: the chosen row, and the one waiting for the second `d`, follow their message. */
export function followQueue(open:SheetState,fresh:SheetState):SheetState{
  const was=open.panel.tabs[0]!.body,now=fresh.panel.tabs[0]!.body;if(was.kind!=='list'||now.kind!=='list')return fresh;
  const place=(row:number|null|undefined)=>{const id=row==null?undefined:was.items[row]?.id,at=id===undefined?-1:now.items.findIndex(item=>item.id===id);return at<0?null:at;};
  const sel=place(was.sel)??Math.max(0,Math.min(was.sel,now.items.length-1));
  return{...fresh,...(open.context?{context:open.context}:{}),panel:{...fresh.panel,tabs:[{...fresh.panel.tabs[0]!,body:{...now,sel}}],edit:open.panel.edit??null,confirmDel:place(open.panel.confirmDel)}};
}
