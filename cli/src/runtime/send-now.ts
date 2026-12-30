/*
 * Row 316, T2 (owner 24/12: the turn goes on): «send now» on a message of the kernel's queue, `inviaDallaCoda`. The kernel cuts only the sentence being written; the
 * running commands go to the background and the sub-agents keep working. The message stays in the queue until the model reads it, so no
 * answer here can lose it. The kernel's words are read once, here, and told as four outcomes.
 */

/** `taken`: the kernel has it, `delivery` says when it goes in. `already-read`: it went in before the key was pressed (not an error).
 *  `gone`: no longer in the queue. `refused`: it is still queued, `code` says why (error.code.* in i18n). */
export type CliSendNowResult=
  |{status:'taken';delivery?:'now'|'after-step'|'new-turn'}
  |{status:'already-read'}
  |{status:'gone'}
  |{status:'refused';code:'QUEUE_ENTRY_IN_EDIT'|'QUEUE_SEND_REFUSED';message?:string};

export function sendNowResultOf(x:any):CliSendNowResult{
  if(x?.ok===true){
    if(x.consegna==='gia-letta')return{status:'already-read'};
    const delivery=x.modo==='ripreso'?'new-turn':x.consegna==='ora'?'now':x.consegna==='dopo-il-passo'?'after-step':undefined;
    return{status:'taken',...(delivery?{delivery}:{})};
  }
  if(x?.reason==='queue-message-gone')return{status:'gone'};
  const message=typeof x?.erroreAvvio==='string'&&x.erroreAvvio?{message:x.erroreAvvio}:{};
  return{status:'refused',code:x?.reason==='queue-message-in-edit'?'QUEUE_ENTRY_IN_EDIT':'QUEUE_SEND_REFUSED',...message};
}
