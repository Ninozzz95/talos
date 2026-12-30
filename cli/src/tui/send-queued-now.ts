/*
 * Row 316, T2: «send now» pressed on a queued message, as the controller keeps it. Two presses on one message are one request. The text
 * of a message the kernel took is kept until its new turn is asked for (`RunRedirectRequested` with its `codaId`): that turn is the
 * message's own, and what waits in the CLI's queue must not start before it. In a live turn no new turn is ever asked for: the text goes
 * when the message is read or is no longer queued. The kernel asks for the turn first and shortens its queue after, so this never comes early.
 */
import type {CliSendNowResult} from '../runtime/send-now.ts';

export function createSendQueuedNow(){
  const inFlight=new Map<string,Promise<CliSendNowResult>>(),sent=new Map<string,string>();
  return{
    send(id:string,text:string,ask:()=>Promise<CliSendNowResult>):Promise<CliSendNowResult>{
      const running=inFlight.get(id);if(running)return running;
      sent.set(id,text);
      const request=Promise.resolve().then(ask).then(result=>{if(result.status!=='taken')sent.delete(id);return result;},error=>{sent.delete(id);throw error;})
        .finally(()=>{inFlight.delete(id);});
      inFlight.set(id,request);return request;
    },
    /** the text sent with this id, once; undefined when this screen did not send it */
    take(id:unknown):string|undefined{if(typeof id!=='string')return undefined;const text=sent.get(id);sent.delete(id);return text;},
    /** forgets what is no longer in the kernel's queue */
    keepQueued(items:readonly{id:string}[]):void{for(const id of[...sent.keys()])if(!items.some(item=>item.id===id))sent.delete(id);},
  };
}
