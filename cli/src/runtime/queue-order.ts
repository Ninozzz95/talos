/*
 * Row 316, T5: a new order for the messages of the kernel's queue, `riordinaCoda`. The kernel wants every message of the person, each
 * once; what TALOS itself waits to bring in keeps its place and is not listed. Its answer is read once, here, and told as four outcomes.
 */
import {kernelQueueOf} from './kernel-queue.ts';
import type {CliKernelQueue} from './types.ts';

/** `ids`: the person's messages in the new order; `revision`: the queue as the person saw it. */
export type CliQueueOrderRequest={ids:readonly string[];revision:number};
/** `gone`: one of them is no longer waiting. `changed`: the queue is not the one of `revision`, or the list is not all of it. `refused`:
 *  the order stays as it was. `queue` is the kernel's queue of now, when its answer carries one. */
export type CliQueueOrderResult=
  |{status:'ok';queue?:CliKernelQueue}
  |{status:'gone'}
  |{status:'changed';queue?:CliKernelQueue}
  |{status:'refused';why:'not-saved'|'other'};

export function queueOrderResultOf(x:any):CliQueueOrderResult{
  const queue=x?.coda&&typeof x.coda==='object'?{queue:kernelQueueOf(x.coda)}:{};
  if(x?.ok===true)return{status:'ok',...queue};
  if(x?.reason==='queue-message-gone'||x?.reason==='session-not-found')return{status:'gone'};
  if(x?.reason==='queue-changed'||x?.reason==='queue-order-incomplete')return{status:'changed',...queue};
  return{status:'refused',why:x?.reason==='queue-change-not-saved-to-disk'?'not-saved':'other'};
}

type QueueOrderDoor={riordinaCoda?(sessionId:string,request:{revisione:number;ids:string[]}):any};
export const canOrderQueue=(registry:QueueOrderDoor)=>typeof registry.riordinaCoda==='function';
export async function askQueueOrder(registry:QueueOrderDoor,sessionId:string,{ids,revision}:CliQueueOrderRequest):Promise<CliQueueOrderResult>{
  return queueOrderResultOf(await registry.riordinaCoda!(sessionId,{revisione:revision,ids:[...ids]}));
}
