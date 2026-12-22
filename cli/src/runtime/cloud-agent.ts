/*
 * Lot 2, point 2 (delegations v2): a task handed to an agent in the cloud. The kernel says it with the durable CUSTOM
 * `talos.agente-in-cloud` v2: `{fase:'partito', childId, agente, etichetta}` and `{fase:'concluso', ..., esito, token, costoUsd}`
 * (harness-ui/src/session-registry.mjs). The PC draws ONE row per child in the chat, the end replacing the start, and a start
 * replayed after the end never brings it back (frontend/src/components/context-separator.js `testoRigaAgenteInCloud`,
 * `aggiornaRigaAgenteInCloud`). The CLI says the same words as a durable notice with the facts in English field names.
 */
import {t,tn} from '../i18n/index.ts';
import {costText} from '../tui/status-bar.ts';

export const CLOUD_AGENT='CLOUD_AGENT';
export const CLOUD_AGENT_EVENT='talos.agente-in-cloud';

export type CloudAgentPhase='started'|'finished'|'stopped';
export type CloudAgentNotice={code:typeof CLOUD_AGENT;phase:CloudAgentPhase;childId:string;message:string;agent?:string;label?:string;tokens?:number;costUsd?:number};

const nonNegative=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0;

/** The name on screen of a model id, as the PC's `nomeModelloUmano` without a catalog: no provider prefix, the part after the last `/`. */
export function cloudAgentName(id:string):string{
  return id.trim().replace(/^[a-z][a-z0-9-]*:(?=.)/u,'').replace(/^~/u,'').split('/').pop()??'';
}

const short=(n:number)=>n>=1000?`${(n/1000).toFixed(1).replace(/\.0$/u,'')}k`:String(Math.round(n));

/*
 * The kernel names its counters `token` ({ingresso, uscita}); the bridges mask any key named `token` as a credential before reading
 * (protocol/v2/events.ts `secretKey`). So the counters come from the kernel's value BEFORE cleaning, and only two finite numbers
 * are ever read from it: nothing else of the raw value reaches the screen.
 */
function countersOf(raw:unknown):{ingresso:number;uscita:number}|null{
  if(!raw||typeof raw!=='object')return null;
  const token=(raw as Record<string,unknown>).token;
  if(!token||typeof token!=='object')return null;
  const {ingresso,uscita}=token as Record<string,unknown>;
  return nonNegative(ingresso)&&nonNegative(uscita)?{ingresso,uscita}:null;
}

/** The notice for one kernel value (cleaned), with its raw twin for the two counters; null for a shape this version does not know
 *  (as the PC: an old reader ignores it). */
export function cloudAgentOf(value:unknown,raw:unknown=value):CloudAgentNotice|null{
  if(!value||typeof value!=='object')return null;
  const v=value as Record<string,unknown>;
  if(v.version!==2||typeof v.childId!=='string'||!v.childId)return null;
  if(v.fase!=='partito'&&v.fase!=='concluso')return null;
  const agent=typeof v.agente==='string'&&v.agente.trim()?v.agente.trim():'';
  const label=typeof v.etichetta==='string'&&v.etichetta.trim()?v.etichetta.trim():'';
  const name=(agent&&cloudAgentName(agent))||label||t('screen.cloudAgent.unnamed');
  const facts={...(agent?{agent}:{}),...(label?{label}:{})};
  if(v.fase==='partito')return{code:CLOUD_AGENT,phase:'started',childId:v.childId,message:t('screen.cloudAgent.started',{agent:name}),...facts};
  const phase:CloudAgentPhase=v.esito==='concluso'?'finished':'stopped';
  let message=t(phase==='finished'?'screen.cloudAgent.finished':'screen.cloudAgent.stopped',{agent:name});
  const token=countersOf(raw);
  let tokens:number|undefined;
  if(token){tokens=token.ingresso+token.uscita;message+=tn('screen.cloudAgent.tokens',tokens,{n:short(tokens)});}
  const costUsd=nonNegative(v.costoUsd)?v.costoUsd:undefined;
  if(costUsd!==undefined)message+=t('screen.cloudAgent.cost',{cost:`$${costText(costUsd)}`});
  return{code:CLOUD_AGENT,phase,childId:v.childId,message,...facts,...(tokens!==undefined?{tokens}:{}),...(costUsd!==undefined?{costUsd}:{})};
}
