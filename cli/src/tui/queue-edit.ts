/*
 * Row 316, T3: the editor of a queued message (/queue, `e`) over the kernel's hold. One message at a time: the hold is taken before the
 * editor opens, renewed while it stays open, and let go however the editor closes (Esc, the panel closed, another chat, leaving).
 * What the person wrote is never thrown away: a message already read hands its new text to the composer, and any other refusal
 * leaves the editor open.
 */
import {t} from '../i18n/index.ts';
import type {CliAttachment} from '../runtime/attachments.ts';
import type {CliQueueEditRequest,CliQueueEditResult} from '../runtime/queue-edit.ts';
import {typedPrompt} from './event-adapter.ts';
import type {SheetAction,SheetState} from './panel/commands.ts';
import {startEdit} from './panel/sheet.ts';

/** Three tries inside the kernel's minute, like the desktop page. */
export const QUEUE_EDIT_RENEW_MS=20_000;

type Refusal=Exclude<CliQueueEditResult,{status:'ok'}>;
/** `dropped`: the editor was closed in the meantime, there is nothing left to say. */
export type QueueEditOpened={status:'held';text:string}|Refusal|{status:'dropped'};
export type QueueEditSaved={status:'saved'}|Refusal;
export type QueueEdits={open(id:string):Promise<QueueEditOpened>;save(id:string,text:string):Promise<QueueEditSaved>;cancel():Promise<void>;holding():string|null};
type Hold={sessionId:string;id:string;token?:string|undefined;revision:number|undefined};

export function createQueueEdits({ask,session,revision,mine,references,renewMs=QUEUE_EDIT_RENEW_MS,onError=()=>{}}:{
  ask:(sessionId:string,request:CliQueueEditRequest)=>Promise<CliQueueEditResult>;
  session:()=>string|null;revision:()=>number|undefined;
  /** null: no longer listed; false: listed, but not the person's own */
  mine:(id:string)=>boolean|null;
  references:(text:string)=>Promise<readonly CliAttachment[]>;
  renewMs?:number;onError?:(error:unknown)=>void;
}):QueueEdits{
  let held:Hold|null=null,beat:ReturnType<typeof setInterval>|null=null,opening=0;
  /* one question at a time: a cancel asked during a save waits for its answer, so the kernel never gets them crossed */
  let line:Promise<unknown>=Promise.resolve();
  const inLine=<T>(task:()=>Promise<T>):Promise<T>=>{const mineTurn=line.then(task,task);line=mineTurn.catch(()=>{});return mineTurn;};
  const stopBeat=()=>{if(beat)clearInterval(beat);beat=null;};
  function startBeat(hold:Hold){
    stopBeat();
    beat=setInterval(()=>{void inLine(async()=>{
      if(held!==hold||!beat)return;
      const out=await ask(hold.sessionId,{id:hold.id,action:'renew',revision:hold.revision,token:hold.token});
      if(out.status==='ok'){if(out.token)hold.token=out.token;}
      /* the hold is lost: the text stays in the editor, and saving says what happened */
      else if(held===hold)stopBeat();
    }).catch(onError);},renewMs);
    beat.unref?.();
  }
  const letGo=async(hold:Hold)=>{if(hold.token)try{await ask(hold.sessionId,{id:hold.id,action:'cancel',token:hold.token});}catch(error){onError(error);/* the kernel's own minute ends it */}};
  function cancel():Promise<void>{
    opening++;stopBeat();const hold=held;held=null;
    return hold?inLine(()=>letGo(hold)):Promise.resolve();
  }
  async function take(hold:Hold){
    const out=await ask(hold.sessionId,{id:hold.id,action:'open',revision:hold.revision});
    if(out.status==='ok'){hold.token=out.token;hold.revision=out.revision;}
    return out;
  }
  function open(id:string):Promise<QueueEditOpened>{
    void cancel();const turn=opening,sessionId=session(),own=mine(id);
    if(!sessionId||own===null)return Promise.resolve({status:'gone'});
    if(!own)return Promise.resolve({status:'refused',why:'not-yours'});
    return inLine(async()=>{
      if(turn!==opening)return{status:'dropped'};
      const hold:Hold={sessionId,id,revision:revision()};let out=await take(hold);
      /* nothing is written yet: the queue of now is as good as the one on the screen */
      if(out.status==='changed'&&out.revision!==undefined){hold.revision=out.revision;out=await take(hold);}
      if(out.status!=='ok')return out;
      if(turn!==opening){await letGo(hold);return{status:'dropped'};}
      held=hold;startBeat(hold);return{status:'held',text:typedPrompt(out.text??'')};
    });
  }
  async function save(id:string,text:string):Promise<QueueEditSaved>{
    const hold=held;if(!hold||hold.id!==id)return{status:'gone'};
    /* from here the save has its turn: an editor closed right after Enter lets the hold go only once this is answered */
    return inLine(async()=>{
      const attachments=await references(text);
      const out=await ask(hold.sessionId,{id,action:'save',revision:hold.revision,token:hold.token,text,attachments});
      if(out.status==='ok'||out.status==='gone'){if(held===hold){held=null;stopBeat();}return out.status==='ok'?{status:'saved'}:out;}
      /* somebody else changed the queue: the person is told, the message waits for the second save */
      if(out.status==='changed'&&held===hold){hold.token=undefined;hold.revision=out.revision;if((await take(hold)).status==='ok'&&held===hold)startBeat(hold);}
      return out;
    });
  }
  return{open,save,cancel,holding:()=>held?.id??null};
}

const KERNEL='kernel:';
export const isKernelEdit=(action:SheetAction):action is Extract<SheetAction,{kind:'queueOpen'|'queueEdit'}>&{id:`kernel:${string}`}=>(action.kind==='queueOpen'||action.kind==='queueEdit')&&action.id.startsWith(KERNEL);
/** True while the sheet on the screen is opening, showing or saving the edit of a kernel message; false = the hold must go. */
export const editOnScreen=(sheet:SheetState|null)=>sheet?.name==='queue'&&(sheet.context?.queueWait!==undefined||Boolean(sheet.panel.edit&&sheet.context?.queueEdit?.startsWith(KERNEL)));
/** The new text of a message already read, on a line of its own after the draft that may be there. */
export const afterDraft=(draft:string,text:string)=>draft.trim()?`${draft}\n${text}`:text;

const REFUSED={elsewhere:'panel.queue.editElsewhere','too-long':'panel.queue.editTooLong','not-yours':'panel.queue.editNotYours','not-saved':'panel.queue.editNotSaved',other:'panel.queue.editFailed'} as const;
const refusalWords=(out:Refusal)=>out.status==='gone'?t('panel.queue.editGone'):out.status==='changed'?t('panel.queue.changed'):t(REFUSED[out.why]);

/** What the screen does with `e` and with Enter in the editor. While the kernel answers, the sheet keeps the keys typed (`queueWait`). */
export async function runQueueEdit(action:Extract<SheetAction,{kind:'queueOpen'|'queueEdit'}>,screen:{
  edits:QueueEdits;sheet:()=>SheetState|null;show:(sheet:SheetState)=>void;say:(text:string)=>void;
  /** the keys typed while the kernel answered: they were for an editor that is no longer there */
  dropTyped:()=>void;compose:(change:(draft:string)=>string)=>void;
}):Promise<void>{
  const id=action.id.slice(KERNEL.length);
  /* the editor on the screen is still this one: close it, or give it back to the person */
  const settle=(edit:SheetState['panel']['edit'])=>{
    const open=screen.sheet();if(open?.name!=='queue'||open.context?.queueWait!==action.id)return false;
    const {queueWait:_wait,queueEdit:_edit,...context}=open.context;if(!edit)screen.dropTyped();
    screen.show({...open,panel:{...open.panel,edit:edit??null},context:{...context,...(edit?{queueEdit:action.id}:{})}});return true;
  };
  if(action.kind==='queueOpen'){
    let out:QueueEditOpened;try{out=await screen.edits.open(id);}catch(error){settle(null);throw error;}
    if(out.status==='dropped')return;
    if(out.status==='held'){settle(startEdit(screen.sheet()!.panel,t('panel.queue.editKernelLabel'),out.text).edit);screen.say(t('panel.queue.editHolds'));return;}
    settle(null);screen.say(refusalWords(out));return;
  }
  const typed=screen.sheet()?.panel.edit??null;
  const toComposer=()=>screen.compose(draft=>afterDraft(draft,action.text));
  let out:QueueEditSaved;try{out=await screen.edits.save(id,action.text);}catch(error){if(!settle(typed))toComposer();throw error;}
  if(out.status==='saved'){settle(null);screen.say(t('panel.queue.saved'));return;}
  /* no message to put it in, or no editor any more (closed right after Enter): the composer keeps the text */
  if(!settle(out.status==='gone'?null:typed)||out.status==='gone'){toComposer();screen.say(`${refusalWords(out)} · ${t('panel.queue.editGoneNote')}`);return;}
  screen.say(out.status==='changed'?`${t('panel.queue.changed')} · ${t('panel.queue.editChangedNote')}`:refusalWords(out));
}
