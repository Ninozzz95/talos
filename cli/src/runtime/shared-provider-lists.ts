/*
 * 0.2.9 (chatgpt-plan-context-engine.test.ts): ONE reading of a provider's list per minute, shared by the window a turn needs
 * (plan-window.ts) and the models a child may be given (usable-models.ts); a failure is kept as long as an answer. The picker's
 * own /model reads fresh. A sign-in, a sign-out, a key set or removed forgets what was read of that provider at once (`forget`,
 * called from the picker's `onCredentialChanged`): the plan's models arrive with the first turn after the sign-in, a minute sooner.
 * Kept out of composeTalosRuntime, whose length only goes down (size ratchet).
 */
import {PLAN_LIST_RETRY_MS,createPlanWindow} from './plan-window.ts';

export type ProviderListRead=(provider:string,signal?:AbortSignal)=>Promise<any>;
export type SharedProviderLists={read:ProviderListRead;forget(provider:string):void};

export function createSharedProviderLists({read,retryMs=PLAN_LIST_RETRY_MS,now=Date.now}:{read:ProviderListRead;retryMs?:number;now?:()=>number}):SharedProviderLists{
  const lists=new Map<string,{at:number;read:Promise<any>}>();
  return{
    read(provider,signal){
      const kept=lists.get(provider);if(kept&&now()-kept.at<retryMs)return kept.read;
      let reading:Promise<any>;try{reading=read(provider,signal);}catch(error){reading=Promise.reject(error);}
      const entry={at:now(),read:reading};
      lists.set(provider,entry);entry.read.then(()=>{entry.at=now();},()=>{entry.at=now();});return entry.read;
    },
    forget(provider){lists.delete(provider);},
  };
}

/** The handle of the ChatGPT plan as the composition holds it (provider/chatgpt-plan.ts `chatgptPlanHandle`), the part read here. */
type PlanHandle={loaded():any;stored():boolean;load():Promise<any>};

/* The plan's window (review of 0.6.2: the rules live in plan-window.ts): its list is the shared one, asked only when somebody is
   signed in WITH the plan enabled — nothing goes to OpenAI otherwise. The picker remembers the account's rows when it reads them
   (catalog-service.ts liveModels), so nothing is remembered here. */
export function sharedPlanWindow({chatgptPlan,lists,provider,known}:{chatgptPlan:PlanHandle;lists:SharedProviderLists;provider:string;known:(modelId:string)=>boolean}):(modelId:string)=>Promise<void>{
  return createPlanWindow({
    known,
    signedInPlan:async()=>{
      let plan=chatgptPlan.loaded();if(!plan&&chatgptPlan.stored()){try{plan=await chatgptPlan.load();}catch{plan=null;}}
      let signedIn=false;try{const state=plan?.state();signedIn=state?.connected===true&&state.planEnabled===true;}catch{signedIn=false;}
      return plan&&signedIn?{models:async()=>{const list=await lists.read(provider);if(list?.listing!=='live')throw new Error('no live list');return list.rows;}}:null;
    },
    remember:()=>{},
  });
}
