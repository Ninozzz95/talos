import {t,tn} from '../i18n/index.ts';
import {isAnswerOrigin,queueFactsOf,queueItemFactsOf} from '../runtime/kernel-queue.ts';
import type {CliKernelQueue} from '../runtime/types.ts';
import type {TranscriptMessageItem} from './transcript-model.ts';
import type {TuiKernelQueue,TuiQueueEntry} from './session-controller.ts';

/*
 * F-Q1 (owner 03/10, «la coda … metterla inline»; «Come Claude Code»: queued messages are listed in the conversation, gray,
 * until they are sent). What waits is drawn at the END of the conversation, in the order it will go in: the kernel's queue
 * first (it enters after the current step), then what waits in the CLI's own queue (a message the kernel could not take,
 * a command), which goes when the turn ends. The status bar no longer carries a queue line.
 * FE-048, owner 01/11 («Fascia sopra il prompt», in place of the 03/10 choice): what the person queued is in the band above the
 * composer (regions/queue-band.ts). Here stays what TALOS itself waits to bring in: results of sub-agents, of commands and of workflows.
 * Row 316: a late answer to a question is in the band too, under its own label (`queueEntriesOf`), so it is not drawn here again.
 */
/** The queue as `queueMessage` answers it, in the screen's shape: only the person's own words keep their text. */
export function screenQueue(queue:CliKernelQueue):TuiKernelQueue{
  return{items:queue.items.map(item=>({id:item.id,origin:item.origin,...queueItemFactsOf(item),...(item.origin==='person'?{text:item.text,...(item.images?{images:item.images}:{})}:item.childId?{childId:item.childId}:{})})),paused:queue.paused,...queueFactsOf(queue)};
}
/** The controller's own copy of a queue: an empty one is never paused. */
export function heldQueue(next:TuiKernelQueue):TuiKernelQueue{return{items:next.items.map(item=>({...item})),paused:next.paused&&next.items.length>0,...queueFactsOf(next)};}
/** What the toast says after «send now» on a kernel message; a refusal is told as an error instead. */
export const SEND_NOW_TOAST={taken:'panel.queue.steered','already-read':'panel.queue.delivered',gone:'panel.queue.gone'} as const;
export type QueueEntryView={id:string;kind:TuiQueueEntry['kind']|'answer';text:string;inTurn?:boolean;movable?:true};
const ANSWER_LABEL={answer:'screen.queue.answerWaiting','plan-answer':'screen.queue.planAnswerWaiting','permission-answer':'screen.queue.permissionAnswerWaiting'} as const;
/** What the band and the /queue list show: the kernel's messages of the person, then the CLI's own queue. A late answer is TALOS's to
    deliver and is not listed while the queue runs; a paused queue (after a restart) delivers nothing by itself, so there it is listed
    under its label, to be sent, never with the words the kernel wrote for the model. `door`: the kernel takes a new order
    (row 316, T5); it wants the queue's revision with it. */
export function queueEntriesOf(kernel:TuiKernelQueue|undefined,local:readonly TuiQueueEntry[],door=false):QueueEntryView[]{
  const entries:QueueEntryView[]=[],movable=door&&kernel?.revision!==undefined?{movable:true as const}:{};
  for(const item of kernel?.items??[]){
    /* row 316: images with no words say how many they are, as the sent message's context does */
    const text=item.text||(item.images?tn('panel.context.sent.imagesShort',item.images):'');
    if(item.origin==='person'&&text)entries.push({id:`kernel:${item.id}`,kind:'prompt',text,inTurn:true,...movable});
    else if(kernel?.paused&&isAnswerOrigin(item.origin))entries.push({id:`answer:${item.id}`,kind:'answer',text:t(ANSWER_LABEL[item.origin]),inTurn:true});
  }
  return[...entries,...local];
}
export function queuedTranscriptItems(kernel:TuiKernelQueue,_local:readonly TuiQueueEntry[]=[]):TranscriptMessageItem[]{
  const items:TranscriptMessageItem[]=[];
  for(const item of kernel.items){
    if(item.origin==='delegation')items.push({kind:'message',id:`queued:kernel:${item.id}`,role:'assistant',text:'',streaming:false,queued:t('screen.transcript.queuedResult',{task:item.result?.task??t('screen.question.agentUnnamed')})});
    else if(item.origin==='dialogue')items.push({kind:'message',id:`queued:kernel:${item.id}`,role:'assistant',text:'',streaming:false,queued:t('screen.transcript.queuedDialogue')});
    else if(item.origin==='background')items.push({kind:'message',id:`queued:kernel:${item.id}`,role:'assistant',text:'',streaming:false,queued:t('screen.transcript.queuedBackground')});
    else if(item.origin==='workflow')items.push({kind:'message',id:`queued:kernel:${item.id}`,role:'assistant',text:'',streaming:false,queued:t('screen.transcript.queuedWorkflow')});
  }
  return items;
}
