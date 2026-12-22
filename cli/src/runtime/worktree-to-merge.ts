/*
 * Lot 2, point 3 (delegations v2): a sub-agent that ran in its own worktree and left work there. The kernel says it with the
 * durable CUSTOM `talos.worktree-da-unire` `{version:1, childId, ramo, percorso, commit, sporco}` (harness-ui/src/session-registry.mjs,
 * only with agentiDelega). The PC draws one line in the chat, with no buttons, and nothing without a branch or a folder
 * (harness-ui/frontend/src/components/worktree-da-unire.js `creaRigaWorktreeDaUnire`). The CLI says the same line as a durable
 * warning with the code below and the facts in English field names, on the screen and in both JSON schemas.
 */
import {t} from '../i18n/index.ts';

export const WORKTREE_TO_MERGE='WORKTREE_TO_MERGE';
export const WORKTREE_TO_MERGE_EVENT='talos.worktree-da-unire';

export type WorktreeToMerge={code:typeof WORKTREE_TO_MERGE;message:string;branch:string;path:string;commit?:string;dirty?:boolean;childId?:string};

const text=(value:unknown):string=>typeof value==='string'?value:'';

/** The warning for one kernel value, or null when the branch or the folder is missing (the PC draws nothing then). */
export function worktreeToMergeOf(value:unknown):WorktreeToMerge|null{
  if(!value||typeof value!=='object')return null;
  const v=value as Record<string,unknown>;
  const branch=text(v.ramo);const path=text(v.percorso);
  if(!branch||!path)return null;
  const commit=text(v.commit);const childId=text(v.childId);
  return{code:WORKTREE_TO_MERGE,message:worktreeToMergeLine(branch,path),branch,path,
    ...(commit?{commit}:{}),...(typeof v.sporco==='boolean'?{dirty:v.sporco}:{}),...(childId?{childId}:{})};
}

/** The PC's sentence (`app.worktree.toMerge`), in English. */
export function worktreeToMergeLine(branch:string,path:string):string{return t('screen.worktreeToMerge',{branch,path});}
