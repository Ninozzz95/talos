import type {PermissionAction,PermissionMode} from '../security/types.ts';import type {PermissionEngine} from '../security/permission-engine.ts';
import type {ToolDecision} from './tool-facts.ts';
import {isWorldChanged,type PersonMark} from './approval-world.ts';
/** Row 316: what a person's yes says beside its choice: the note «TALOS kept working» was on the card; it came from the terminal's keys. */
export type WorldSeen=(({altroLavoroVisto:true}&Partial<PersonMark>)|PersonMark)&(ApprovalAnswerExtra|{});
/* A5j: `deny-tool` is «No to this tool until your next message»: the engine hears a deny once, the kernel a no with the tool's scope */
/* Row 126, road A: `allow-calls` is «Allow all the same calls of this answer»: the engine hears an allow once, the kernel a yes with
   `{ambito:'risposta'}` (session-registry.mjs:17129), only on a card the kernel grouped (`sameCalls`) */
/* Desktop 0.2.6 (owner 04/12, judge v3185): `allow-command` is «Always for this exact command»: the engine hears an allow once (no rule,
   no grant, nothing in the settings), the kernel a yes with `{ambito:'comando'}`, which keeps the line and folder its own card carries
   (`comandoEsatto`) for the session (session-registry.mjs `comandiEsatti`), only on a card it marked (`shellWrites`) */
export type UserApprovalChoice='allow-once'|'allow-session'|'allow-always'|'deny-once'|'deny-always'|'deny-tool'|'allow-calls'|'allow-command';
export type ApprovalRequestResult=
 | {pending:false;allowed:true;source:string}
 | {pending:false;allowed:false;code:string;message:string}
 | {pending:true;allowed:false;action:PermissionAction;reason:string;rule?:string};
/* R5a (Q-R5-17, gate finding 15): `beforeDeny` hears the engine's own refusal before the kernel is answered, so whoever shows
   the row can say who refused before the kernel's receipt of the "no" arrives. */
/* The notifications' contract (talos.notifica, MOTIVI_APPROVAZIONE_RISOLTA): a yes nobody gave by hand says who gave it, so it is never
   told as the person's act. Only on a yes: on a no the kernel hands this field to the model as the reason. */
export type ApprovalMotive={motivo:'regola'|'modalita'|'classificatore'};
/** The owner, 02/11: the person's own words for the research card's question. */
export type ApprovalAnswerExtra={domandaModificata:string}|{ambito:'volta'}|{ambito:'strumento'}|{ambito:'risposta'}|{ambito:'comando'};
export function automaticApproval(source:string):ApprovalMotive{
  if(source==='auto')return{motivo:'classificatore'};
  return{motivo:source==='acceptEdits'||source==='bypassPermissions'?'modalita':'regola'};
}
const codeOf=(error:unknown):unknown=>(error as {code?:unknown}|null)?.code;
/* Stage 7.21 (owner 03/10, /permissions «Recent»): `onDecided` hears each request the engine blocked and each answer the person gave. */
/* Row 316, T8: `lateness` is taken when an answer starts and tells whether the card was left open, then or since (approval-world.ts).
   `resolve` gives back what the answer came to, or null when a yes that grants more than this one time met a card left open: nothing was
   granted and the request is still open. */
export function createApprovalCoordinator({engine,answer,interactive,mode,beforeDeny,onDecided,lateness}:{engine:PermissionEngine;answer:(sessionId:string,requestId:string,approved:boolean,motive?:ApprovalMotive|ApprovalAnswerExtra|WorldSeen)=>Promise<void>;interactive:boolean;mode:PermissionMode|(()=>PermissionMode);beforeDeny?:(talosRequestId:string,decision:{code:string;message:string})=>void;onDecided?:(decision:{action:PermissionAction;choice:UserApprovalChoice|'blocked';code?:string})=>void;lateness?:(talosRequestId:string)=>()=>boolean}){let granting:Promise<void>|null=null;const pending=new Map<string,{engineId:string;sessionId:string;action:PermissionAction}>();const decided=(decision:Parameters<NonNullable<typeof onDecided>>[0])=>{try{onDecided?.(decision);}catch{/* a listener never changes the answer */}};return{async request(sessionId:string,talosRequestId:string,action:PermissionAction,/* A5h: a child's or delegate's card */options?:{child?:boolean}):Promise<ApprovalRequestResult>{if(granting)await granting;const currentMode=typeof mode==='function'?mode():mode;const d=await engine.decide(action,{interactive,mode:currentMode,sessionId,...(options?.child===true?{child:true}:{})});if(d.kind==='allow'){await answer(sessionId,talosRequestId,true,automaticApproval(d.source));return{pending:false,allowed:true,source:d.source};}if(d.kind==='deny'){try{beforeDeny?.(talosRequestId,{code:d.code,message:d.message});}catch{/* a listener never changes the answer */}decided({action,choice:'blocked',code:d.code});await answer(sessionId,talosRequestId,false);return{pending:false,allowed:false,code:d.code,message:d.message};}pending.set(talosRequestId,{engineId:d.requestId,sessionId,action:d.action});return{pending:true,allowed:false,action:d.action,reason:d.reason,...(d.rule?{rule:d.rule}:{})};},async resolve(talosRequestId:string,choice:UserApprovalChoice,extra?:ApprovalAnswerExtra,noteSeen=false,/** only from the person's own key or click */person?:PersonMark):Promise<UserApprovalChoice|null>{const p=pending.get(talosRequestId);if(!p)throw new Error('APPROVAL_NOT_PENDING');
  /* A5j, the judge's first post: the tool's scope with a yes is «yes for this tool» for the whole session (session-registry.mjs:17107,
     :17129), so it is never taken from a caller; it is written below, only with a no, only on an outside tool's card */
  /* desktop 0.2.6: nor the exact command's scope: only the choice sends it, below */
  if(extra&&'ambito' in extra&&(extra.ambito==='strumento'||extra.ambito==='risposta'||extra.ambito==='comando'))throw new Error('APPROVAL_SCOPE_NOT_ALLOWED');
  const late=lateness?.(talosRequestId)??(()=>false),yes=choice.startsWith('allow-');
  /* T8: on a card left open only «this one time» leaves from here, and every no is the plain one, which the kernel always takes */
  const wide=yes&&(choice!=='allow-once'||(extra!==undefined&&'domandaModificata' in extra));
  if(late()){if(wide)return null;if(!yes)choice='deny-once';}
  const engineChoice=choice==='deny-tool'?'deny-once':choice==='allow-calls'||choice==='allow-command'?'allow-once':choice;
  pending.delete(talosRequestId);/* decision 41: «Allow once» on the root card is a yes the kernel does not remember */if(!extra&&p.action.wslRoot&&choice==='allow-once')extra={ambito:'volta'};
  const settle=async(granted=engineChoice)=>{await engine.resolve(p.engineId,granted);decided({action:p.action,choice:granted});};
  /* row 316: a yes says the note «TALOS kept working» was on the card when the person answered, and that a person gave it; a no never does.
     The kernel alone decides which cards carry the note: here only what was drawn counts */
  const signed=!yes?null:noteSeen?{altroLavoroVisto:true as const,...person}:person??null;
  const send=(more?:ApprovalAnswerExtra)=>signed?answer(p.sessionId,talosRequestId,yes,{...more,...signed}):more?answer(p.sessionId,talosRequestId,yes,more):answer(p.sessionId,talosRequestId,yes);
  const tell=async():Promise<void>=>{
    /* A5j: a refused scope (QUERY_INVALID) sends a plain no at once, so the no is never lost */
    if(choice==='deny-tool'&&p.action.noToThisTool===true){try{await send({ambito:'strumento'});return;}catch(error){if(codeOf(error)!=='QUERY_INVALID')throw error;}}
    /* row 126: «for all» only where the kernel grouped; a refused scope sends a plain yes for this call, never more. T8: not when the card
       was left open meanwhile: the person chose more than the card now offers, so they choose again */
    if(choice==='allow-calls'&&(p.action.sameCalls??0)>1){try{await send({ambito:'risposta'});return;}catch(error){if(codeOf(error)!=='QUERY_INVALID'||late())throw error;}}
    /* desktop 0.2.6: «this exact command» only on a shell card the kernel marked, never on the git settings' card; a refused scope sends a
       plain yes for this call, never more (the kernel checks the card again: the person's yes, a line on the card) */
    if(choice==='allow-command'&&p.action.tool==='Bash'&&p.action.shellWrites===true&&!p.action.gitRuns){try{await send({ambito:'comando'});return;}catch(error){if(codeOf(error)!=='QUERY_INVALID'||late())throw error;}}
    await send(yes?extra:undefined);
  };
  if(!yes){await settle();await tell();return choice;}
  /* row 316: the kernel hears a yes first. When it refuses it because TALOS worked past the card, the request is still open and nothing
     was granted: the person answers again, even with a no. While a yes that grants more is on its way, the next request waits for it.
     T8: the same when the card was left open while the yes was on its way; a yes the kernel took all the same counts for this one time,
     and one it refused as not allowed never writes a rule */
  let outcome:UserApprovalChoice|null=choice;
  const told=tell().then(()=>{if(wide&&late())outcome='allow-once';return settle(outcome==='allow-once'?'allow-once':engineChoice);},async(error:unknown)=>{
    const code=codeOf(error),forbidden=code==='APPROVAL_ANSWER_FORBIDDEN',stillOpen=late()&&(forbidden||(wide&&code==='QUERY_INVALID'));
    if(isWorldChanged(error)||stillOpen)pending.set(talosRequestId,p);else await settle(forbidden||late()?'allow-once':engineChoice);
    if(stillOpen&&wide){outcome=null;return;}
    throw error;
  });
  if(engineChoice!=='allow-once'){const mine=told.then(()=>{},()=>{});granting=mine;void mine.then(()=>{if(granting===mine)granting=null;});}
  await told;return outcome;}};}
/*
 * R3 gate E4, owner decision Q-R3-3: why a tool was allowed to run. The engine's allow `source` (permission-engine.ts:38-42)
 * names it: a session grant, an allow rule (its text), accept-edits, bypassPermissions (Full access), the auto classifier.
 * `rule` without a text is the built-in allowance for reads inside the project and documented read-only commands: no
 * approval was involved, so nothing is said. The person's answer names the rest; a denied tool did not run.
 */
export function decisionFromSource(source:string):ToolDecision|null{
  if(source==='session')return{kind:'session'};
  if(source==='acceptEdits')return{kind:'accept-edits'};
  if(source==='bypassPermissions')return{kind:'full-access'};
  if(source==='auto')return{kind:'auto'};
  if(source==='rule'||!source)return null;
  return{kind:'rule',rule:source};
}
export function decisionFromChoice(choice:UserApprovalChoice):ToolDecision|null{
  return choice==='allow-once'||choice==='allow-calls'?{kind:'once'}:choice==='allow-session'?{kind:'session'}:choice==='allow-always'?{kind:'always'}:choice==='allow-command'?{kind:'command'}:null;
}
