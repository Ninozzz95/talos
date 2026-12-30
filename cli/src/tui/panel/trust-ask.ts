/*
 * 22/12/2026: every way to trust a connector, a hook or an extension in the terminal app passes by the question that shows what runs
 * and its fingerprint. Kept out of app.ts, which only says which facade, where the sheet goes and how a failure reads.
 */
import {t} from '../../i18n/index.ts';
import type {TrustConsent,TrustKind} from '../../commands/trust-confirm.ts';
import {trustConfirmSheet,type SheetAction,type SheetState} from './commands.ts';

type TrustFacade={forConsent(id:string):Promise<TrustConsent>;trust(id:string,shown:string|null|undefined):Promise<unknown>};
export type TrustAskerInput={
  facade:(family:TrustKind)=>TrustFacade;show:(sheet:SheetState)=>void;
  say:(text:string)=>void;failed:(error:unknown,command:string)=>void;
};

export function trustAsker({facade,show,say,failed}:TrustAskerInput){
  return{
    askTrust:async(family:TrustKind,id:string)=>show(trustConfirmSheet(family,await facade(family).forConsent(id))),
    giveTrust:async(action:Extract<SheetAction,{kind:'trustYes'}>)=>{
      try{await facade(action.family).trust(action.id,action.shown);say(t('screen.trustAsk.done',{id:action.id}));}
      catch(error){failed(error,action.family==='mcp'?'mcp':action.family+'s');}
    }
  };
}
