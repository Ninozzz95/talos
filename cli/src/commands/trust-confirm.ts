/*
 * Giving trust to a connector, a hook or an extension is TALOS changing itself: a person decides, in front of what is about to run.
 * `talos mcp|hook|plugin trust` shows the name, the command or address and the fingerprint, asks on a real terminal, and hands the
 * shown fingerprint to the facade, which refuses any other. No option skips the question and no piped answer counts.
 * `talos project trust`, `migrate-trust` and `rollback-trust-migration` cover them all at once and ask the same way, with the list.
 * It raises the cost for a program that runs `talos` as this same user, it is not a boundary: such a program can still write the
 * trust files by itself. The words on the screen do not promise more than that.
 */
import {inertTerminalText} from '../errors.ts';
import {t} from '../i18n/index.ts';
import type {CliIo} from '../io.ts';

export type TrustKind='mcp'|'hook'|'plugin';
/** what the facades say for the question: `what` is the whole command with its arguments, the address, or the extension's name */
export type TrustConsent={id:string;what:string;fingerprint:string;notes?:readonly string[]};

/* one value is one line: a line break inside it stays visible as an escape and never starts a line of its own */
const line=(value:string)=>inertTerminalText(String(value)).replace(/[\r\n\t\u2028\u2029]/gu,c=>c==='\n'?'\\n':c==='\r'?'\\r':c==='\t'?'\\t':'\\u'+c.charCodeAt(0).toString(16));

export function trustConsentLines(kind:TrustKind,card:TrustConsent):string[]{
  return[
    t(`screen.trustAsk.name.${kind}`,{id:line(card.id)}),
    t(`screen.trustAsk.what.${kind}`,{what:line(card.what)}),
    ...(card.notes??[]).map(line),
    t('screen.trustAsk.fingerprint',{fingerprint:line(card.fingerprint)})
  ];
}

/** What the person reads, what they are asked, and only a typed yes returns: every other end is an error, so the exit code is never zero. */
async function askPerson<T>(io:CliIo,question:string,read:()=>Promise<{lines:readonly string[];value:T}>):Promise<T>{
  if(!io.stdinIsTTY||!io.stdoutIsTTY||typeof io.readLine!=='function')throw Object.assign(new Error('TRUST_NEEDS_TERMINAL'),{code:'TRUST_NEEDS_TERMINAL'});
  const{lines,value}=await read();
  io.writeErr(lines.join('\n')+'\n');
  const answer=(await io.readLine(question)).trim().toLowerCase();
  if(answer!=='y'&&answer!=='yes')throw Object.assign(new Error('TRUST_NOT_CONFIRMED'),{code:'TRUST_NOT_CONFIRMED'});
  return value;
}

/** Returns the fingerprint the person said yes to. */
export async function confirmTrust(io:CliIo,kind:TrustKind,read:()=>Promise<TrustConsent>):Promise<string>{
  return askPerson(io,t('screen.trustAsk.question'),async()=>{const card=await read();return{lines:trustConsentLines(kind,card),value:card.fingerprint};});
}

export type ProjectTrustRow={kind:'command'|'hook'|'plugin'|'mcp'|'context';id:string;relativePath:string;fingerprint:string};
/** The same question for a whole project: every row the yes will cover, with its file and its fingerprint. Returns what `read` gave. */
export async function confirmProjectTrust<T>(io:CliIo,project:string,read:()=>Promise<{rows:readonly ProjectTrustRow[];value:T}>):Promise<T>{
  return askPerson(io,t('screen.trustAsk.projectQuestion'),async()=>{
    const{rows,value}=await read();
    return{value,lines:[t('screen.trustAsk.project',{path:line(project)}),...(rows.length?rows.flatMap(row=>[
      t(`screen.trustAsk.name.${row.kind}`,{id:line(row.id)}),
      '  '+t('screen.trustAsk.file',{path:line(row.relativePath)}),
      '  '+t('screen.trustAsk.fingerprint',{fingerprint:line(row.fingerprint)})
    ]):[t('screen.trustAsk.projectEmpty')])]};
  });
}
