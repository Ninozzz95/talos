/*
 * 14/10/2026, owner («Tetto di serie, regolabile»): the Context Engine summarises a conversation when its input reaches HALF the
 * model's input limit (the CLI's rule since M6-E). With a huge window (GLM, 1M) that is past 400,000 tokens, so requests of
 * ~365k were sent, slow and costly. The trigger is now the lower of the two: half the limit, or `compactAtTokens` (200,000 by
 * default; `context.compactAtTokens` in the configuration, `null` for no cap). Codex: `auto_compact_token_limit` is the lower of
 * 90 % of the window and the configured limit (codex-rs/protocol/src/openai_models.rs:525); Hermes: thresholds per model over
 * the input budget (agent/context_compressor.py:2864). Below the cap nothing changes: 0.5 and 0.49, as before.
 */
/* Row 31, Q2 (owner 11/12/2026): the fixed 200,000 leaves the default road. It stays only as the threshold of an UNKNOWN window
   (the kernel's own `TETTO_TOKEN_DEFAULT`, compattazione-desktop.mjs); a known window compacts by the core's `calcolaSoglie`, the
   PC's function: 75 % of the smaller of the real window and the working window, less the request's reserve. */
export const DEFAULT_COMPACT_AT_TOKENS=200_000;
export const COMPACT_AT_RANGE:readonly [number,number]=Object.freeze([8_000,10_000_000]) as readonly [number,number];

/** `context.compactAtTokens` as read: unset is no written cap, as `null` (row 31, Q2); a written number is a cap that only lowers. */
export function configuredCompactAt(value:number|null|undefined):number|null{
  return Number.isSafeInteger(value)&&Number(value)>0?Number(value):null;
}

/**
 * The kernel's cap (`tettoCompattazioneToken`) for a written cap and the model's real window. No written cap on a known window is the
 * top of the range, so the core's `calcolaSoglie` decides from the window as on the PC (and a stray `TALOS_COMPACTION_TOKEN_CAP` in
 * the terminal cannot take over); on an unknown window null, and the kernel keeps its own 200,000.
 */
export function kernelCapFor(cap:number|null,windowTokens:number|null|undefined):number|null{
  const known=Number.isSafeInteger(windowTokens)&&Number(windowTokens)>0;
  return cap??(known?COMPACT_AT_RANGE[1]:null);
}
const HALF=0.5;
const floor4=(value:number)=>Math.floor(value*10_000)/10_000;

/** The engine's input limit for a profile (context-engine/src/profiles.mjs `validateContextProfile`), or null when unknown. */
export function inputLimitOf(profile:{windowTokens?:unknown;responseReserve?:unknown;method?:unknown;marginTokens?:unknown}|null|undefined):number|null{
  const window=Number(profile?.windowTokens),reserve=Number(profile?.responseReserve??0);
  if(!Number.isInteger(window)||window<=0||!Number.isInteger(reserve)||reserve<0)return null;
  const estimate=(profile?.method??'heuristic')==='heuristic';
  const margin=Number.isInteger(profile?.marginTokens)?Number(profile!.marginTokens):Math.max(estimate?1024:256,Math.ceil(window*(estimate?0.15:0.05)));
  const limit=window-reserve-margin;
  return limit>0?limit:null;
}

/**
 * Row 31 (owner 11/12/2026): the Context Engine's cap once the conversation works in a window narrower than the model's real one
 * (the PC's working window: 400,000 for deepseek-v4-pro until it is measured, or the person's choice). The engine's own rule is
 * half the input limit; with the working window that half is taken of the WORKING window's input limit, and the person's cap can
 * only lower it. A working window as large as the real one (or none) changes nothing: the cap of before. As Claude Code caps its
 * auto-compact window under the declared one (CHANGELOG.md:134) and Hermes lowers, never raises, the threshold under its cap
 * (agent/context_compressor.py:2634-2660).
 */
export function capWithinWorkingWindow({profile,workingWindow,cap}:{profile:{windowTokens?:unknown;responseReserve?:unknown;method?:unknown;marginTokens?:unknown}|null|undefined;workingWindow:number|null|undefined;cap:number|null}):number|null{
  const working=Number(workingWindow);
  if(!Number.isSafeInteger(working)||working<=0)return cap;
  const real=Number(profile?.windowTokens);
  if(Number.isSafeInteger(real)&&real>0&&working>=real)return cap;
  const half=Math.floor((inputLimitOf({...profile,windowTokens:working})??working)*HALF);
  return cap===null?half:Math.min(cap,half);
}

/** The trigger and target ratios for one conversation. `currentTarget`: the one in the engine's settings, kept when it is valid. */
export function compactionRatios({inputLimit,compactAtTokens,currentTarget}:{inputLimit:number|null;compactAtTokens:number|null;currentTarget:number|null}):{triggerRatio:number;targetRatio:number}{
  let triggerRatio=HALF;
  if(compactAtTokens!==null&&inputLimit!==null&&inputLimit*HALF>compactAtTokens)triggerRatio=Math.max(0.0001,floor4(compactAtTokens/inputLimit));
  /* review of 0.6.4 (S4): the target always follows the trigger of NOW. Kept from before, a target lowered by the cap (0.235 for a 1M
     window) outlived a model switch or the cap's removal and made every summary far more aggressive than meant. The CLI has no
     setting for the target, so nothing the person chose is lost. `currentTarget` is accepted and ignored. */
  void currentTarget;
  const targetRatio=floor4(triggerRatio*0.98);
  return{triggerRatio,targetRatio};
}
