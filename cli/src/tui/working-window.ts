import {t} from '../i18n/index.ts';

/*
 * Row 31 (owner, 11/12/2026): /finestra, the working window of the current model — the window the compaction counts on, under the
 * model's real one. No argument shows it and where it comes from; a number of tokens (400000, 400,000, 400k, 1m) chooses one; auto
 * goes back to the automatic one. The range and the steps are checked by the runtime (talos-composition.ts `finestraDiLavoroCli`),
 * which uses the PC's own rules, so the CLI and the PC refuse the same values with the same words.
 * As Claude Code's CLAUDE_CODE_AUTO_COMPACT_WINDOW over the ~400K default (CHANGELOG.md:134) and Hermes' threshold over
 * the context length (agent/context_compressor.py:2634-2660).
 */
export type WorkingWindowArgument={kind:'show'}|{kind:'auto'}|{kind:'set';tokens:number}|{kind:'unreadable';text:string};
export type WorkingWindowScreenView={model:string;workingWindow:number|null;source:'config'|'chosen'|'automatic'|'real';realWindow:number|null};

const AUTO_WORDS=new Set(['auto','automatic','default']);

export function parseWorkingWindowArgument(args:readonly string[]):WorkingWindowArgument{
  const text=args.join(' ').trim();
  if(!text)return{kind:'show'};
  const raw=text.toLowerCase().replace(/\s+/gu,'');
  if(AUTO_WORDS.has(raw))return{kind:'auto'};
  const scaled=/^(\d+(?:\.\d+)?)([km])$/u.exec(raw);
  if(scaled){
    const tokens=Math.round(Number(scaled[1])*(scaled[2]==='k'?1_000:1_000_000));
    return Number.isSafeInteger(tokens)?{kind:'set',tokens}:{kind:'unreadable',text};
  }
  /* 400000, or the thousands grouped by «,», «_» or «.» (400,000): never a decimal without k or m */
  if(/^\d+$/u.test(raw)||/^\d{1,3}(?:([,_.])\d{3})(?:\1\d{3})*$/u.test(raw)){
    const tokens=Number(raw.replace(/[,_.]/gu,''));
    return Number.isSafeInteger(tokens)?{kind:'set',tokens}:{kind:'unreadable',text};
  }
  return{kind:'unreadable',text};
}

const count=(value:number)=>value.toLocaleString('en-US');

export function workingWindowLines(view:WorkingWindowScreenView):string[]{
  const lines:string[]=[];
  if(view.workingWindow===null&&view.realWindow===null)lines.push(t('screen.finestra.unknown',{model:view.model}));
  else{
    const tokens=view.workingWindow??view.realWindow!;
    lines.push(t('screen.finestra.view',{model:view.model,tokens:count(tokens),source:t(`screen.finestra.source.${view.source}`)}));
    if(view.realWindow!==null&&view.workingWindow!==null&&view.workingWindow<view.realWindow)lines.push(t('screen.finestra.real',{tokens:count(view.realWindow)}));
  }
  lines.push(t(view.source==='config'?'screen.finestra.configWins':'screen.finestra.hint'));
  return lines;
}
