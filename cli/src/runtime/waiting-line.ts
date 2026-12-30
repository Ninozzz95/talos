/*
 * Row 316, T4: a queued message the kernel could not write to disk. The kernel says it with the CUSTOM `talos.riga-in-attesa`
 * `{id, stato:'in-attesa'|'adottata', message, messageChiave}` (harness-ui/src/session-registry.mjs): never in the diary, sent again to
 * whoever subscribes. `message` is already the page's approved English sentence (harness-ui/frontend/src/i18n/testi/server.js), so the
 * terminal shows that one and keeps no copy. One row per message: when it is saved, the same row says so (transcript-model.ts).
 */
export const WAITING_LINE='MESSAGE_NOT_ON_DISK';
export const WAITING_LINE_EVENT='talos.riga-in-attesa';
export const WAITING_LINE_ROW='waitingline:';

export type WaitingLine={code:typeof WAITING_LINE;message:string;state:'waiting'|'saved';lineId:string};

/** The warning for one kernel value, or null when it says nothing a person can read. */
export function waitingLineOf(value:unknown):WaitingLine|null{
  if(!value||typeof value!=='object')return null;
  const v=value as Record<string,unknown>;
  const lineId=typeof v.id==='string'||typeof v.id==='number'?String(v.id):'';
  if(!lineId||typeof v.message!=='string'||!v.message||(v.stato!=='in-attesa'&&v.stato!=='adottata'))return null;
  return{code:WAITING_LINE,message:v.message,state:v.stato==='adottata'?'saved':'waiting',lineId};
}
/** The screen's warning for the v2 warning's data (tui/event-adapter.ts), or null when it is another warning. The id names the row. */
export function waitingLineWarning(data:Record<string,unknown>):{type:'warning';message:string;eventId:string}|null{
  if(data.code!==WAITING_LINE||typeof data.lineId!=='string'||typeof data.message!=='string')return null;
  return{type:'warning',message:data.message,eventId:`${WAITING_LINE_ROW}${data.state==='saved'?'saved':'waiting'}:${data.lineId}`};
}
