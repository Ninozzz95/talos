/* 22/12/2026: giving trust to a connector, a hook or an extension from the command line asks on a real terminal, after showing what runs and
   its fingerprint; without a terminal it is refused and nothing is written. Fake facades only: no trust file, no store of this PC. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {sheetStep,trustConfirmSheet,type SheetState} from '../../src/tui/panel/commands.ts';
import {asPage,pageRows} from '../../src/tui/panel/page.ts';
import {panelKey} from '../../src/tui/panel/sheet.ts';
import {runHookCommand,runMcpCommand,runPluginCommand} from '../../src/commands/extensions-cli.ts';

const FP='a'.repeat(64);
function terminal(answer:string|null,{stdin=true,stdout=true}={}){
  const seen:{err:string;out:string;asked:number;shownBefore:string}={err:'',out:'',asked:0,shownBefore:''};
  const io={
    stdinIsTTY:stdin,stdoutIsTTY:stdout,readStdin:async()=>'y\n',
    writeOut:(s:string)=>{seen.out+=s;},writeErr:(s:string)=>{seen.err+=s;},
    readLine:async(prompt:string)=>{seen.asked+=1;seen.shownBefore=seen.err;seen.err+=prompt;if(answer===null)throw Object.assign(new Error('INTERRUPTED'),{code:'INTERRUPTED'});return answer;},
  };
  return{seen,ctx:{invocation:{outputFormat:'text'},io} as any};
}
function facade(what:string){
  const given:unknown[][]=[];
  return{given,api:{
    list:async()=>[],
    forConsent:async(id:string)=>({id,what,fingerprint:FP,notes:['A note about it.']}),
    trust:async(...args:unknown[])=>{given.push(args);return{ok:true,changed:true,guard:null};},
  } as any};
}
const FAMILIES:[string,(ctx:any,args:string[],facade:any)=>Promise<number>,string][]=[
  ['mcp',runMcpCommand as any,'npx -y some-package'],
  ['hook',runHookCommand as any,'node audit.mjs'],
  ['plugin',runPluginCommand as any,'Demo plugin'],
];

for(const [name,run,what] of FAMILIES){
  test(`${name} trust shows the name, what it runs and the fingerprint, then asks; the yes is for that fingerprint`,async()=>{
    for(const answer of ['y','YES',' yes ']){
      const {seen,ctx}=terminal(answer);const f=facade(what);
      assert.equal(await run(ctx,['trust','docs'],f.api),0);
      for(const part of ['docs',what,FP,'A note about it.'])assert.ok(seen.shownBefore.includes(part),part);
      assert.equal(seen.asked,1);assert.deepEqual(f.given,[['docs',FP]]);
    }
  });
  test(`${name} trust: anything but a yes writes nothing and is an error`,async()=>{
    for(const answer of ['','n','no','docs','yes please',null]){
      const {seen,ctx}=terminal(answer);const f=facade(what);
      await assert.rejects(()=>run(ctx,['trust','docs'],f.api),(error:any)=>error?.code===(answer===null?'INTERRUPTED':'TRUST_NOT_CONFIRMED'));
      assert.deepEqual(f.given,[]);assert.equal(seen.out,'');
    }
  });
  test(`${name} trust without a terminal in front is refused, even with a yes on the standard input`,async()=>{
    for(const where of [{stdin:false},{stdout:false},{stdin:false,stdout:false}]){
      const {seen,ctx}=terminal('y',where);const f=facade(what);
      await assert.rejects(()=>run(ctx,['trust','docs'],f.api),(error:any)=>error?.code==='TRUST_NEEDS_TERMINAL');
      assert.equal(seen.asked,0);assert.deepEqual(f.given,[]);
    }
  });
  test(`${name} trust has no option that skips the question`,async()=>{
    for(const flag of ['--yes','-y','--force']){
      const {ctx}=terminal('n');const f=facade(what);
      await assert.rejects(()=>run(ctx,['trust','docs',flag],f.api),{message:`Unknown option: ${flag}`});assert.deepEqual(f.given,[]);
    }
  });
}

test('escape sequences in what is shown never reach the terminal',async()=>{
  const {seen,ctx}=terminal('n');const f=facade('npx \u001b[2Kinnocent\rnode x');
  await assert.rejects(()=>runMcpCommand(ctx,['trust','docs'],f.api),(error:any)=>error?.code==='TRUST_NOT_CONFIRMED');
  assert.doesNotMatch(seen.err,/[\u001b\r]/u);
});

test('inside the CLI the command, the page and the centre ask first, all three families; none trusts at once',async()=>{
  const app=await readFile(new URL('../../src/tui/app.ts',import.meta.url),'utf8');
  assert.doesNotMatch(app,/(?:mcp|hook|plugin)Facade\(\)\.trust\(/u);
  for(const kind of ['mcp','hook','plugin'])assert.equal(app.match(new RegExp(`await askTrust\\('${kind}',`,'gu'))?.length,3,kind);
});

test('inside the CLI the question shows the card with No selected; only the yes trusts, with the fingerprint on the screen',()=>{
  const press=(sheet:SheetState,key:string)=>sheetStep(sheet,panelKey(sheet.panel,{name:key}));
  const card={id:'docs',what:'npx -y some-package',fingerprint:FP,notes:['A note about it.']};
  for(const family of ['mcp','hook','plugin'] as const){
    const sheet=trustConfirmSheet(family,card);
    const shown=pageRows(asPage(sheet).panel,120,30).map(row=>row.map(part=>part.text).join('')).join('\n');
    for(const part of ['docs','npx -y some-package',FP,'A note about it.'])assert.ok(shown.includes(part),part);
    assert.equal(press(sheet,'Enter').action?.kind,'notice','Enter alone is a No');
    const onYes=press(sheet,'ArrowDown').sheet!;
    assert.deepEqual(press(onYes,'Enter').action,{kind:'trustYes',family,id:'docs',shown:FP});
  }
});
