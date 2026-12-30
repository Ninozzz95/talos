/*
 * Row 316, T6 (owner 24/12): a question does not hold the person's words back. Ctrl+X hands the keys to the composer and the card stays
 * drawn above it, as it was left; Ctrl+X again takes it back. A message TALOS reads meanwhile leaves the question open (the kernel names
 * it in `carteAperte`), past the end of the turn, until it is answered or the kernel, Stop or another chat closes it. Pure: the screen
 * holds one desk and draws; the controller marks the cards the kernel left open. E3 (owner 25/12): the same key for a plan, which the
 * kernel names in `carteAperte` too when it reads the message first, and for a permission the kernel lets wait (`rimandabile`).
 */
import {t} from '../i18n/index.ts';
import type {CliQueueWait} from '../runtime/types.ts';
import type {PendingTuiApproval} from './session-controller.ts';
import {approvalAsideRows} from './overlays/approval-dialog.ts';
import {fitCardRows} from './card-fit.ts';
import {planCardRows,type PlanCardState} from './plan-card.ts';
import type {QuestionCardState} from './question-card.ts';
import {questionCardRows,type CardRow} from './question-card-rows.ts';
import {closeOverlay,openOverlay,type TuiAppState} from './shell-model.ts';

/** Ctrl+X, as Ink names it or as the bare byte. */
export function isAsideKey(ch:string,key:{ctrl?:boolean;meta?:boolean}|undefined):boolean{
  return ch==='\x18'||((ch==='x'||ch==='X')&&key?.ctrl===true&&!key.meta);
}

/** What the card says about a message sent meanwhile: held back by a question that must be answered first, or already read. */
export function asideNote(card:QuestionCardState,waitingFor:CliQueueWait|undefined):string|undefined{
  if(card.asker!==undefined)return undefined;
  if(waitingFor==='mcp'||waitingFor==='computer-use')return t('screen.question.answerFirst');
  return card.deferred?t('screen.question.readNote'):undefined;
}

const KEPT_MAX=16,SHORT=3;
export type QuestionDesk=ReturnType<typeof createQuestionDesk>;
type DeskCard=QuestionCardState|PlanCardState|PendingTuiApproval;
const isPlan=(card:DeskCard):card is PlanCardState=>'steps' in card;
const isPermission=(card:DeskCard):card is PendingTuiApproval=>'rawPayload' in card;
const kindOf=(card:DeskCard)=>isPlan(card)?'plan':isPermission(card)?'approval':'question';
const PERMISSION='approval:';
/* a question and a permission come back under their id, as they were; a plan is the card itself, so a new proposal is never aside */
const keyOf=(card:DeskCard)=>isPlan(card)?card:isPermission(card)?PERMISSION+card.requestId:card.requestId;
/** The cards on the person's desk: which ones are set aside, and the questions another one covers, as they were left. */
export function createQuestionDesk(){
  const aside=new Set<string|PlanCardState>(),kept=new Map<string,{card:QuestionCardState;left:number|null}>();
  return{
    show(next:{requestId:string;deferred?:true},current:QuestionCardState|null,now:number,open:()=>QuestionCardState):QuestionCardState{
      let card=current;
      if(card?.requestId!==next.requestId){
        if(card){kept.set(card.requestId,{card,left:card.deadline===null?null:card.deadline-now});if(kept.size>KEPT_MAX)kept.delete(kept.keys().next().value!);}
        const back=kept.get(next.requestId);kept.delete(next.requestId);
        card=back?{...back.card,deadline:back.left===null?null:now+back.left}:open();
      }
      /* read by TALOS: nothing waits for the answer, so no clock closes the card */
      return next.deferred&&!card!.deferred?{...card!,deferred:true,deadline:null}:card!;
    },
    aside:(card:DeskCard|null)=>card!==null&&aside.has(keyOf(card)),
    /** `false`: a sub-agent asks. A message to TALOS does not let that question go, so its card is never set aside. */
    put(card:DeskCard):boolean{
      if('asker' in card&&card.asker!==undefined)return false;
      if(isPermission(card)&&card.postponable!==true)return false; // the kernel holds the message until this permission is answered
      if(isPlan(card))for(const key of aside)if(typeof key!=='string')aside.delete(key); // one plan at a time: the old one is over
      aside.add(keyOf(card));return true;
    },
    take(card:DeskCard|string){aside.delete(typeof card==='string'?card:keyOf(card));},
    /** The open cards set aside, a permission first, then the one that has waited longest: Ctrl+X brings them back in this order. */
    waiting(...cards:Array<DeskCard|null>):DeskCard[]{
      const open=[...aside].flatMap(key=>cards.find(card=>card!==null&&keyOf(card)===key)??[]);
      return[...open.filter(isPermission),...open.filter(card=>!isPermission(card))];
    },
    /** No question is open any more; a plan or a permission set aside stays so. */
    clear(){for(const key of aside)if(typeof key==='string'&&!key.startsWith(PERMISSION))aside.delete(key);kept.clear();},
  };
}

type Ref<T>={current:T};
type Shown=Ref<{shownAt:number}|null>;
/** Who has the keys: the card on the screen, or the composer with the card drawn above it. The screen's refs, one place that moves them. */
export function createCardKeys({desk,permission,question,plan,clock,update}:{desk:QuestionDesk;permission:[Ref<PendingTuiApproval|null>,Shown];question:[Ref<QuestionCardState|null>,Shown];
  plan:[Ref<PlanCardState|null>,Shown];clock:()=>number;update:(change:(state:TuiAppState)=>TuiAppState)=>void}){
  const cards=():Array<DeskCard|null>=>[permission[0].current,question[0].current,plan[0].current];
  const up=(card:DeskCard,shownAt:number)=>{
    const kind=kindOf(card),shown={approval:permission,question,plan}[kind][1].current;
    if(shown)shown.shownAt=shownAt;
    update(state=>state.overlay?state:openOverlay(state,{kind,requestId:card.requestId}));
  };
  return{
    aside(card:DeskCard|null):boolean{
      if(!card||!desk.put(card))return false;
      update(state=>state.overlay?.kind===kindOf(card)?closeOverlay(state):state);return true;
    },
    /** The person asked for the card. A question takes the keys at once; a plan and a permission keep their first moment: an Enter on its
     *  way approves nothing. */
    back(card:DeskCard|undefined=desk.waiting(...cards())[0]):boolean{
      if(!card)return false;
      desk.take(card);up(card,kindOf(card)==='question'?0:clock());return true;
    },
    /** Nothing covers the cards any more: the one that has the keys is drawn again, with its first moment. */
    uncovered(){const card=cards().find(open=>open!==null&&!desk.aside(open));if(card)up(card,clock());},
  };
}

/** The cards set aside, for the rows above the composer: at most `limit`, less what already waits there. With two of them the one that
 *  comes back first has the room, and the other keeps its title and its way back. */
export function asideRows(desk:QuestionDesk,{question,plan,permission=null}:{question:QuestionCardState|null;plan:PlanCardState|null;permission?:PendingTuiApproval|null},width:number,now:number,waitingFor:CliQueueWait|undefined,limit:number,taken:number):CardRow[]{
  const cards=desk.waiting(permission,question,plan),room=Math.max(Math.min(8,limit),limit-taken);
  return cards.flatMap((card,index)=>{
    const height=index?SHORT:Math.max(SHORT,room-SHORT*(cards.length-1));
    if(isPermission(card))return approvalAsideRows(card,{columns:width,maxRows:height});
    return fitCardRows(isPlan(card)?planCardRows(card,width,height,true):questionCardRows(card,width,now,{aside:true,note:asideNote(card,waitingFor)}),height);
  });
}

/** The open plans once a new one is proposed: it takes the place of the plan of the same chat, which does not open again. */
export function withNewPlan<T extends{requestId:string;sessionId:string}>(plans:readonly T[],plan:T,closed:Set<string>):T[]{
  for(const old of plans)if(old.sessionId===plan.sessionId)closed.add(old.requestId);
  return[...plans.filter(old=>old.sessionId!==plan.sessionId),plan];
}

/** The open questions once the kernel said which ones its delivery left open; the same list when nothing changed. */
export function leftOpen<T extends{requestId:string;deferred?:true}>(questions:T[],ids:readonly string[]|undefined):T[]{
  return ids?.length&&questions.some(q=>!q.deferred&&ids.includes(q.requestId))?questions.map(q=>!q.deferred&&ids.includes(q.requestId)?{...q,deferred:true as const}:q):questions;
}
