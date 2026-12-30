/*
 * Row 316: a permission stays open while TALOS goes on with another message, so what the person reads on its card may be old by the time
 * they answer. The kernel says so once (CUSTOM `talos.permesso-aperto`): the card carries a note, live and from history, and the yes
 * says the note was there (`altroLavoroVisto`). A yes without it is refused with APPROVAL_WORLD_CHANGED: the card stays, the note
 * appears, and the person answers again. Nothing here ever says «seen» by itself: only a note drawn on the card counts. Which cards can
 * be overtaken is the kernel's to say, with that event: no list of tools lives here.
 * T8: a permission a delivery left open (`carteAperte`) is late too, before any other work is done. A late card takes a yes for this one
 * time or a no: a wide consent given on an old question would outlive it. The kernel holds the same line; here the choice is not offered.
 * S5: a permission asked a second time carries a sentence of its own that says why. It is only words: the card is not late, keeps every
 * choice, and its yes says nothing more.
 */
import type {PendingTuiApproval} from './session-controller.ts';

export const isWorldChanged=(error:unknown):boolean=>(error as {code?:unknown}|null)?.code==='APPROVAL_WORLD_CHANGED';

/** T8: who gave a yes. Only the code that receives the person's key or click hands this on: never a rule, a mode, the classifier, an
 *  automation or a one-shot run. */
export type PersonMark={confermatoDa:{tipo:'terminale'}};
export const PERSON_AT_THE_KEYS:PersonMark=Object.freeze({confermatoDa:Object.freeze({tipo:'terminale' as const})});
/** The card was left open: it takes «once» or «no». */
export const onlyOnce=(pending:Pick<PendingTuiApproval,'otherWork'|'leftOpen'>):boolean=>pending.otherWork===true||pending.leftOpen===true;

const MAX_MARKS=256;
/** The cards still open and the requests TALOS worked past. `put` is the only door to the screen's `onApproval`: the newest card is on
 *  the screen, and one the kernel lets wait (`postponable`) comes back when the newer one is closed. */
export function createApprovalWorld(onApproval?:(next:PendingTuiApproval|null)=>void){
  const marks=new Set<string>(),leftOpen=new Set<string>(),repeated=new Set<string>(),flights=new Map<string,{late:boolean}>();let open:PendingTuiApproval[]=[],card:PendingTuiApproval|null=null;
  const noted=(next:PendingTuiApproval):PendingTuiApproval=>{
    const work=marks.has(next.requestId)&&!next.otherWork,left=leftOpen.has(next.requestId)&&!next.leftOpen,again=repeated.has(next.requestId)&&!next.askedAgain;
    return work||left||again?{...next,...(work?{otherWork:true as const}:{}),...(left?{leftOpen:true as const}:{}),...(again?{askedAgain:true as const}:{})}:next;
  };
  const put=(next:PendingTuiApproval|null)=>{card=next;onApproval?.(next);};
  const trim=(kept:Set<string>|Map<string,unknown>)=>{if(kept.size>MAX_MARKS)kept.delete(kept.keys().next().value!);};
  /* the card on the screen is shown again only when the mark is new to it; an answer on its way hears it too */
  const mark=(set:Set<string>,requestId:string):void=>{
    set.add(requestId);trim(set);
    const flight=flights.get(requestId);if(flight&&set!==repeated)flight.late=true;
    open=open.map(noted);
    const shown=card&&noted(card);if(shown!==card)put(shown);
    if(card)open=open.map(kept=>kept.requestId===card!.requestId?card!:kept);
  };
  return{
    show(next:PendingTuiApproval):void{
      const shown=noted(next);open=[...open.filter(kept=>kept.postponable===true&&kept.requestId!==next.requestId),shown];put(shown);
    },
    /** Marks the request; its card, when it is the one on the screen, is shown again with the note, once. */
    changed(requestId:string):void{mark(marks,requestId);},
    /** T8: the permissions a delivery left open: from now on their cards offer «once» and «no». */
    left(requestIds:readonly string[]|undefined):void{for(const requestId of requestIds??[])mark(leftOpen,requestId);},
    /** S5: the request is asked again; its card says why, once, and nothing else about it changes. */
    repeated(requestId:string):void{mark(repeated,requestId);},
    overtaken:(requestId:string):boolean=>marks.has(requestId),
    /** T8: taken when an answer starts: tells, now and after the kernel answered, whether the card is late or became so meanwhile. */
    lateness(requestId:string):()=>boolean{
      const flight={late:marks.has(requestId)||leftOpen.has(requestId)};
      flights.delete(requestId);flights.set(requestId,flight);trim(flights);
      return()=>flight.late;
    },
    /** A permission that closes takes away its own card and no other: the one that waited under it comes back, and when the card on the
     *  screen does not change the screen hears nothing. */
    closed(requestId:string):void{
      marks.delete(requestId);leftOpen.delete(requestId);repeated.delete(requestId);open=open.filter(kept=>kept.requestId!==requestId);
      const top=open.at(-1)??null;if(top!==card)put(top);
    },
    /** Another conversation: the card on the screen stays, with its own marks (row 224: its answer goes to the conversation that asked);
     *  every other card and mark is dropped. The card did not change, so nothing is shown again. */
    reset():void{
      marks.clear();leftOpen.clear();repeated.clear();open=card?[card]:[];
      if(card?.askedAgain)repeated.add(card.requestId);
      if(card?.otherWork)marks.add(card.requestId);
      if(card?.leftOpen)leftOpen.add(card.requestId);
    }};
}

/** What the screen knows of the card it shows: since when, whether it was answered, whether the note was drawn on it. */
export type ShownApproval={requestId:string;shownAt:number;answered:boolean;otherWork?:boolean;leftOpen?:true;noteSeen?:boolean};
/** The same card shown again keeps its moment; a new card, the note that just appeared or the choices that just narrowed start the key
 *  grace again. */
export function shownApproval(shown:ShownApproval|null,next:PendingTuiApproval,now:number):ShownApproval{
  const otherWork=next.otherWork===true,narrowed=!otherWork&&next.leftOpen===true;
  if(shown?.requestId===next.requestId&&(shown.otherWork===true)===otherWork&&(shown.leftOpen===true)===narrowed)return shown;
  return{requestId:next.requestId,shownAt:now,answered:false,otherWork,...(narrowed?{leftOpen:true as const}:{})};
}
/** After a drawing: the note was on the card, whole. */
export function noteDrawn(shown:ShownApproval|null,requestId:string,drawn:boolean|undefined):void{
  if(shown?.requestId===requestId)shown.noteSeen=drawn===true;
}
