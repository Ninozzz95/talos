/* 174 / 177 / 179. Synthetic inputs only. No shell is started. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {createRedactor} from '../../src/diagnostics/redact.ts';
import {projectId,resolveCliPaths} from '../../src/paths.ts';
import {createV2EventBridge,createV2FailureEvent} from '../../src/protocol/v2/events.ts';
import {approvalChoicesFor,approvalDialogLines,approvalDialogModel} from '../../src/tui/overlays/approval-dialog.ts';
import {createTuiSessionController,type PendingTuiApproval} from '../../src/tui/session-controller.ts';

const request=(azione:Record<string,unknown>,requestId='r')=>({type:'ApprovalRequested',requestId,azione});
function card(azione:Record<string,unknown>,secrets:string[]=[]){
  return createV2EventBridge('s',undefined,secrets).translate(request(azione))!.data.action as any;
}
const command='echo X_TOKEN=x&echo>out.txt';
const shown='echo X_TOKEN=[redacted]&echo>out.txt';

test('CLI-174-01 shell preserves the next command and its redirection',()=>{
  assert.equal(card({tipo:'shell',comando:'API_KEY=x&echo ok'}).command,'API_KEY=[redacted]&echo ok');
});
test('CLI-174-02 connector preserves the command already masked by the kernel',()=>{
  const text='API_KEY=[redacted]&echo ok';
  for(const tipo of ['connettore','mcp_tool','forge_tool','plugin_tool']){
    assert.equal(card({tipo,argomenti:{command:text}}).arguments.command,text);
  }
});
test('CLI-174-03 even a one-letter value is masked on the approval copy only',()=>{
  const azione=Object.freeze({tipo:'shell',comando:command,comandoEsatto:'folder\n'+command});
  const view=card(azione);
  assert.equal(view.command,shown);
  assert.equal(view.exactCommand,'folder\n'+shown);
  assert.equal(azione.comando,command);
});
test('CLI-174-04 original spelling, substitutions, separators and PowerShell survive',()=>{
  for(const text of ['API_KEY="$(echo hello|cat)"','API_KEY=`date`','API_KEY=<(echo abc)']){
    assert.equal(card({tipo:'prova',comando:text}).command,text);
  }
  // The bare PowerShell right side is a value: masked like any other.
  assert.equal(card({tipo:'prova',comando:'$env:API_KEY=Get-Date'}).command,'$env:API_KEY=[redacted]');
  for(const tail of [';echo ok','&&echo ok','||echo ok','|cat','\necho ok','>>out']){
    assert.equal(card({tool:'shell',command:'API_KEY=abc'+tail}).command,'API_KEY=[redacted]'+tail);
  }
});
test('CLI-174-05 only the host selects the quoting rules, including text calls',()=>{
  const cmd="mysql --password='p&echo>out' db";
  const bash='mysql --password=[redacted] db';
  const windows="mysql --password=[redacted]&echo>out' db";
  assert.equal(card({tipo:'shell',comando:cmd,shellDellaCarta:'sh'}).command,bash);
  assert.equal(card({tipo:'shell',comando:cmd,shellDellaCarta:'cmd'}).command,windows);
  const text={tipo:'chiamata-dal-testo',nome:'shell',semprePersona:true,argomenti:{cmd,shellDellaCarta:'sh'}};
  assert.equal(card(text).arguments.cmd,windows);
  assert.equal(card({...text,shellDellaCarta:'sh'}).arguments.cmd,bash);
});
test('CLI-174-06 only top-level command arguments, including each member of a group',()=>{
  const argomenti={comando:command,'ＣＭＤ':command,note:'API_KEY=abc&tail',nested:{command:'API_KEY=abc&tail'},password_hint:'abc'};
  const view=card({tipo:'mcp_tool',argomenti,gruppo:{totale:2,chiamate:[{argomenti},{argomenti:{command:'API_KEY=[redacted]&echo ok'}}]}});
  for(const args of [view.arguments,view.gruppo.chiamate[0].argomenti]){
    assert.equal(args.comando,shown);
    assert.equal(args['ＣＭＤ'],shown);
    assert.doesNotMatch(JSON.stringify(args),/abc|tail/u);
  }
  assert.equal(view.gruppo.chiamate[1].argomenti.command,'API_KEY=[redacted]&echo ok');
});
test('CLI-174-07 the exact values supplied to the bridge stay secret on both paths',()=>{
  const text='echo opaque_value && API_KEY=x&echo ok';
  const view=card({tipo:'shell',comando:text,argomenti:{command:text}},['opaque_value']);
  assert.doesNotMatch(JSON.stringify(view),/opaque_value/u);
  assert.equal(view.command,'echo [REDACTED:12] && API_KEY=[redacted]&echo ok');
  assert.equal(view.arguments.command,view.command);
});
test('CLI-174-08 diagnostic text, log records, errors and non-approval events stay broad',()=>{
  const redactor=createRedactor([]);
  for(const key of ['API_KEY','X_TOKEN','password']){
    const text=key+'=abc&tail';
    const failure=createV2FailureEvent({sessionId:'s',error:new Error(text),details:{command:text}});
    const file=createV2EventBridge('s').translate({type:'FileChanged',command:text});
    assert.ok(file);
    for(const result of [redactor.text(text),redactor.value({command:text}),failure,file]){
      // =abc, never a bare abc: a random event id can hold the hex run abc.
      assert.doesNotMatch(JSON.stringify(result),/=abc|tail"/u);
    }
  }
});

async function session({rules={allow:[],ask:[],deny:[]},history=[],log=false}:{rules?:{allow:string[];ask:string[];deny:string[]};history?:unknown[];log?:boolean}={}){
  const events:unknown[]=[],answers:unknown[][]=[],pending:PendingTuiApproval[]=[],errors:unknown[]=[];
  let emit!:(row:unknown)=>void;
  const runtime={
    start:async()=>'s',restore:async()=>({restored:1,total:1}),resume:async()=>'s',
    listSessions:async()=>[{sessionId:'s',outcome:'running'}],
    subscribe(_id:string,sink:typeof emit){emit=sink;history.forEach(sink);return()=>{};},
    answerApproval:async(...args:unknown[])=>{answers.push(args);},
  };
  const home=await mkdtemp(join(tmpdir(),'talos-approval-029-'));
  const paths=resolveCliPaths({APPDATA:home,LOCALAPPDATA:home},process.platform,home);
  const controller=createTuiSessionController({runtime:runtime as any,projectRoot:process.cwd(),model:'m',mode:'default',rules,
    ...(log?{paths}:{}),
    onEvent:e=>events.push(e),onApproval:p=>{if(p)pending.push(p);},onError:e=>errors.push(e)});
  await controller.initialize(history.length?{resume:'last'}:{initialPrompt:'test'});
  const settled=async(count:number)=>{
    for(let i=0;i<100&&!errors.length&&pending.length+answers.length<count;i++)await delay(5);
    assert.deepEqual(errors,[]);
    assert.equal(pending.length+answers.length,count);
  };
  return{controller,emit,events,answers,pending,settled,config:join(paths.projectOverridesRoot,projectId(process.cwd()),'config.json')};
}
test('CLI-174-09 the engine judges the original and the dialog shows both masked segments',async t=>{
  const s=await session();t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:'run API_KEY=abc&next ok'}));
  await s.settled(1);
  const p=s.pending[0]!;
  assert.ok(p);
  assert.equal(p.action.command,'run API_KEY=[redacted]&next ok');
  for(const expanded of [false,true]){
    const model=approvalDialogModel(p,{expanded});
    assert.deepEqual(model.segments.map(x=>x.command),['run API_KEY=[redacted]','next ok']);
    const screen=approvalDialogLines(model,{columns:120}).map(x=>x.text).join('\n');
    assert.match(screen,/API_KEY=\[redacted\]&next ok/u);
    assert.doesNotMatch(JSON.stringify([p,model,s.events]),/abc|questo valore viene eseguito|this value is executed/u);
  }
});
test('CLI-174-10 a rule on the original command still decides, never a rule on its mask',async t=>{
  const s=await session({rules:{allow:[],ask:[],deny:['Bash(run API_KEY=abc)']}});t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:'run API_KEY=abc'}));
  await s.settled(1);
  assert.deepEqual(s.answers,[['s','r',false]]);
  assert.doesNotMatch(JSON.stringify(s.events),/abc/u);
});
test('CLI-174-11 session permission never merges two different commands with identical masks',async t=>{
  const s=await session();t.after(()=>s.controller.close());
  const ask=(value:string,id:string)=>s.emit(request({tipo:'shell',comando:'run API_KEY='+value},id));
  ask('abc','a');await s.settled(1);
  await s.controller.resolveApproval('a','allow-session');
  ask('def','b');await s.settled(3);
  assert.deepEqual(s.pending.map(p=>p.requestId),['a','b']);
  ask('abc','c');await s.settled(4);
  assert.deepEqual(s.answers.map(a=>a.slice(1,3)),[['a',true],['c',true]]);
});
test('CLI-174-12 a decision log never receives the original command or an executable tail',async t=>{
  const s=await session({log:true});t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:'run X_TOKEN=abc&next ok'}));
  await s.settled(1);
  await s.controller.resolveApproval('r','deny-once');
  let rows=await s.controller.decisions();
  for(let i=0;i<100&&!rows.length;i++){await delay(5);rows=await s.controller.decisions();}
  assert.equal(rows.length,1);
  assert.doesNotMatch(JSON.stringify(rows),/abc|&next/u);
});
test('CLI-174-13 replay shows the matched rule masked, without offering to save its literal',async t=>{
  const text='run API_KEY=abc';
  const s=await session({log:true,rules:{allow:[],ask:['Bash('+text+')'],deny:[]},
    history:[{type:'RunStarted',runId:'turn'},request({tipo:'shell',comando:text})]});t.after(()=>s.controller.close());
  await s.settled(1);
  const p=s.pending[0]!;
  assert.ok(p);
  assert.equal(p.reason,'matched ask rule');
  assert.equal(p.rule,'Bash(run API_KEY=[redacted])');
  const model=approvalDialogModel(p,{expanded:true});
  assert.equal(model.rule,p.rule);
  assert.equal(model.alwaysPreview,undefined);
  assert.equal(p.alwaysSimulation,undefined);
  assert.deepEqual(model.choices?.map(row=>row.action),['approval-once','approval-session','approval-deny-once']);
  assert.doesNotMatch(JSON.stringify([s.events,p,model]),/abc/u);
});
test('CLI-174-14 PEM lines are masked individually, keeping command boundaries',()=>{
  const pem=['-----BEGIN ' + 'PRIVATE KEY-----','A'.repeat(64),'-----END PRIVATE KEY-----'].join('\n');
  assert.equal(card({tipo:'shell',comando:pem+'\necho ok'}).command,'[redacted]\n[redacted]\n[redacted]\necho ok');
});
test('CLI-174-15 an answer must not write a hidden literal into the project rules',async t=>{
  const s=await session({log:true});t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:'run API_KEY=abc'}));
  await s.settled(1);
  await s.controller.resolveApproval('r','allow-always');
  const file=await readFile(s.config,'utf8').catch(error=>{if(error.code!=='ENOENT')throw error;return '';});
  assert.doesNotMatch(file,/API_KEY|\[redacted\]/iu);
  assert.deepEqual(s.answers,[['s','r',true]]);
});
test('CLI-174-16 the exact-command choice still goes to the kernel by request id',async t=>{
  const s=await session();t.after(()=>s.controller.close());
  const text='run X_TOKEN=abc  ';
  s.emit(request({tipo:'shell',comando:text,comandoEsatto:'folder\n'+text.trimEnd()}));
  await s.settled(1);
  const p=s.pending[0]!;
  assert.equal(p.rawPayload.exactCommand,'folder\nrun X_TOKEN=[redacted]');
  assert.ok(approvalDialogModel(p,{expanded:true}).choices?.some(c=>c.action==='approval-exact-command'));
  await s.controller.resolveApproval('r','allow-command');
  assert.deepEqual(s.answers,[['s','r',true,{ambito:'comando'}]]);
});
test('CLI-174-17 the printable v2 copy alone cannot grant permission for a hidden command',async t=>{
  const s=await session({rules:{allow:['Bash(*)'],ask:[],deny:[]}});t.after(()=>s.controller.close());
  const wire=createV2EventBridge('s').translate(request({tipo:'shell',comando:'run API_KEY=abc'}));
  s.emit(JSON.parse(JSON.stringify(wire)));
  await s.settled(1);
  assert.deepEqual(s.answers,[['s','r',false]]);
});
test('CLI-174-18 the connector group reaches the human-readable dialog with both tails',async t=>{
  const s=await session();t.after(()=>s.controller.close());
  const chiamate=['first','second'].map(toolCallId=>({toolCallId,argomenti:{command:'API_KEY=[redacted]&echo '+toolCallId}}));
  s.emit(request({tipo:'mcp_tool',attrezzo:'show',server:'tools',gruppo:{totale:2,chiamate}}));
  await s.settled(1);
  const model=approvalDialogModel(s.pending[0]!,{expanded:false});
  const screen=approvalDialogLines(model,{columns:120}).map(x=>x.text).join('\n');
  for(const {argomenti} of chiamate)assert.ok(screen.includes(argomenti.command),screen);
});
test('CLI-174-19 a native command wins over an alias, as in permissionActionFromApproval',()=>{
  assert.equal(card({tipo:'shell',comando:command,command:'other'}).command,shown);
});
test('CLI-174-20 unmasked commands still preview and write their exact rule',async t=>{
  const s=await session({log:true});t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:'run task'}));
  await s.settled(1);
  assert.equal(approvalDialogModel(s.pending[0]!,{expanded:true}).alwaysPreview?.writes,'Bash(run task)');
  await s.controller.resolveApproval('r','allow-always');
  assert.deepEqual(JSON.parse(await readFile(s.config,'utf8')).permissions.allow,['Bash(run task)']);
});
test('CLI-174-21 a network command retains only its two existing choices',async t=>{
  const s=await session();t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:'run X_TOKEN=abc',rete:true}));
  await s.settled(1);
  assert.deepEqual(approvalDialogModel(s.pending[0]!,{expanded:true}).choices?.map(c=>c.action),['approval-once','approval-deny-once']);
});

test('CLI-174-R3 the live dialog shows execution, the durable event and the decision do not store the value',async t=>{
  const s=await session({log:true});t.after(()=>s.controller.close());
  const comando="export GH_TOKEN='echo sintetico029'; $GH_TOKEN";
  const raw=request({tipo:'shell',comando,comandoEsatto:'dir\n'+comando,shellDellaCarta:'sh'});
  s.emit(raw);await s.settled(1);
  const p=s.pending[0]!;
  for(const expanded of [false,true]){
    const model=approvalDialogModel(p,{expanded});
    const screen=approvalDialogLines(model,{columns:140}).map(x=>x.text).join('\n');
    // The reread value stays masked; the warning says the variable is executed.
    assert.doesNotMatch(screen,/sintetico029/u);
    assert.match(screen,/GH_TOKEN=\[redacted\] \[this value is executed\]/u);
    assert.equal(model.alwaysPreview,undefined);
  }
  assert.doesNotMatch(JSON.stringify(s.events),/sintetico029/u);
  await s.controller.resolveApproval('r','deny-once');
  for(let i=0;i<100&&!(await s.controller.decisions()).length;i++)await delay(5);
  const rows=await s.controller.decisions();
  assert.equal(rows.length,1);
  assert.doesNotMatch(JSON.stringify(rows),/sintetico029/u);
});
test('CLI-174-R3-wire durable replay and stream JSON omit the evaluated literal',async()=>{
  const {encodeV2Stream}=await import('../../src/protocol/v2/codec.ts');
  const {replayDurableAfter}=await import('../../src/protocol/v2/replay.ts');
  const comando="export GH_TOKEN='echo sintetico029'; eval \"$GH_TOKEN\"";
  const argomenti={command:comando,cmd:'TOKEN="abc$(date)coda029"'};
  const azione={tipo:'shell',comando,comandoEsatto:'dir\n'+comando,argomenti,gruppo:{chiamate:[{argomenti}]}};
  const wire=createV2EventBridge('s').translate({...request(azione),_sequenza:1})!;
  const replay=replayDurableAfter([wire],null);
  assert.equal(replay.length,1);
  for(const text of [JSON.stringify(wire),encodeV2Stream(replay)]){
    assert.doesNotMatch(text,/sintetico029|coda029/u);
    assert.ok(text.includes('eval')&&text.includes('$GH_TOKEN'));
  }
});
test('CLI-174-R3-log the development file never stores the executable value or a quoted suffix',async t=>{
  const {initializeDevelopmentLogging,closeDevelopmentLogging}=await import('../../src/diagnostics/development-log.ts');
  const logDir=await mkdtemp(join(tmpdir(),'talos-approval-log-029-'));
  const file=initializeDevelopmentLogging({logDir,argv:[]})!;
  t.after(()=>closeDevelopmentLogging());
  const s=await session();t.after(()=>s.controller.close());
  const comando="$env:GH_TOKEN=‘Get Sintetico029’; iex $env:GH_TOKEN";
  s.emit(request({tipo:'shell',comando,comandoEsatto:'dir\n'+comando,shellDellaCarta:'pwsh',argomenti:{cmd:comando,command:'TOKEN="abc$(date)coda029"'}}));
  await s.settled(1);closeDevelopmentLogging();
  const text=await readFile(file,'utf8');
  assert.match(text,/runtime.raw_event/u);
  assert.doesNotMatch(text,/Sintetico029|coda029/u);
});

test('CLI-174-R3-restore a native journal placeholder cannot become a shell permission',async t=>{
  const s=await session({rules:{allow:['Bash(*)'],ask:[],deny:[]}});t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:'run API_KEY=[redacted]'}));
  await s.settled(1);
  assert.deepEqual(s.answers,[['s','r',false]]);
});
test('CLI-174-R3-decisions the PowerShell quote rule applies before writing decisions',async t=>{
  const s=await session({log:true});t.after(()=>s.controller.close());
  const comando="$env:GH_TOKEN=‘Get Sintetico029’; iex $env:GH_TOKEN";
  s.emit(request({tipo:'shell',comando,shellDellaCarta:'pwsh'}));
  await s.settled(1);
  assert.doesNotMatch(s.pending[0]!.action.command!,/Sintetico029/u);
  assert.match(s.pending[0]!.action.command!,/GH_TOKEN=\[redacted\] \[this value is executed\]/u);
  await s.controller.resolveApproval('r','deny-once');
  for(let i=0;i<100&&!(await s.controller.decisions()).length;i++)await delay(5);
  const rows=await s.controller.decisions();
  assert.equal(rows.length,1);
  assert.doesNotMatch(JSON.stringify(rows),/Sintetico029/u);
});
test('CLI-174-R3-mixed a bare mixed credential has no literal suffix in durable v2',()=>{
  for(const comando of ['GH_TOKEN=abc$(date)coda029; ls','echo --token=abc$(date)coda029; ls']){
    const v=card({tipo:'shell',comando,comandoEsatto:'dir\n'+comando});
    assert.ok(v.command.includes('; ls'));
    assert.doesNotMatch(JSON.stringify(v),/coda029/u);
  }
});

test('CLI-174-R4 only a live request can show an indirectly used value for approval',async t=>{
  const s=await session();t.after(()=>s.controller.close());
  const comando="$TOKEN='echo sintetico029'; Start-Process pwsh -ArgumentList '-c',$TOKEN -Wait -NoNewWindow";
  const raw=request({tipo:'shell',comando,shellDellaCarta:'pwsh'});
  s.emit(raw);await s.settled(1);
  const model=approvalDialogModel(s.pending[0]!,{expanded:true});
  const screen=approvalDialogLines(model,{columns:140}).map(x=>x.text).join('\n');
  assert.doesNotMatch(screen,/sintetico029/u);
  assert.match(screen,/TOKEN=\[redacted\] \[this value is executed\]/u);
  const wire=createV2EventBridge('s').translate(request(raw.azione,'replay'));
  assert.doesNotMatch(JSON.stringify([wire,s.events]),/sintetico029|questo valore viene eseguito|this value is executed/u);
  await s.controller.resolveApproval('r','deny-once');
  s.emit(JSON.parse(JSON.stringify(wire)));
  await s.settled(3);
  assert.equal(s.pending.length,1);
  assert.deepEqual(s.answers.at(-1),['s','replay',false]);
});
test('CLI-174-R4 durable aliases hide ANSI-C, translated strings and attached mysql passwords',()=>{
  for(const comando of ["TOKEN=$'a\\'sintetico029'; echo ok",'--password=$"sintetico029"; echo ok','mysql -psintetico029; echo ok']){
    const argomenti={command:comando,cmd:comando};
    const v=card({tipo:'shell',comando,comandoEsatto:'dir\n'+comando,argomenti,gruppo:{chiamate:[{argomenti}]}});
    assert.doesNotMatch(JSON.stringify(v),/sintetico029/u);
    assert.ok(v.command.includes('[redacted]')&&v.command.endsWith('; echo ok'));
  }
});

/* Round 5: the 77 red combinations of the r4 verifier (22 attacks). Synthetic text, never executed. */
import {maskApprovalCommand} from '../../src/runtime/secret-masks.ts';
import {approvalActionForDialog} from '../../src/protocol/v2/events.ts';
const P5='touch pX',S5='Zq9sint174R4',WARN5='this value is executed',KERNEL5='questo valore viene eseguito';
const ROSSI_R4 = [
  ["R10","GH_TOKEN='\u0000P'; for v in ${!GH_@}; do ${!v}; done","- sh bash","C"],
  ["R11","GH_TOKEN='\u0000P'; for v in ${!GH_*}; do eval \"\\$$v\"; done","- sh bash","C"],
  ["R12","export GH_TOKEN='\u0000P'; $(printenv | sed -n 's/^GH_TOK[A-Z]*=//p')","- sh bash","C"],
  ["R13","GH_TOKEN='\u0000P'; eval \"\\$GH_\"\"TOKEN\"","- sh bash","C"],
  ["R14","GH_TOKEN='\u0000P'; X=GH_TOK; eval \"\\${${X}EN}\"","- sh bash","C"],
  ["R15","GH_TOKEN='\u0000P'; eval '$'$'\\x47''H_TOKEN'","- sh bash","C"],
  ["R16","f(){ $GH_TOKEN; }; GH_TOKEN='\u0000P'; f","- sh bash","C"],
  ["R17","for i in 1 2; do $GH_TOKEN; GH_TOKEN='\u0000P'; done","- sh bash","C"],
  ["R18","trap '$GH_TOKEN' EXIT; GH_TOKEN='\u0000P'","- sh bash","C"],
  ["R19","shopt -s expand_aliases\nalias go='$GH_TOKEN'\nGH_TOKEN='\u0000P'\ngo","- sh bash","C"],
  ["R20","GH_TOKEN='\u0000P'; set | grep ^GH_TOK | cut -d\"'\" -f2 | sh","- sh bash","C"],
  ["R21","export GH_TOKEN='\u0000P'; env | grep ^GH_ | cut -d= -f2 | sh","- sh bash","C"],
  ["R28","$env:API_KEY='\u0000P'; iex (Get-ChildItem env:API_K*).Value","- powershell pwsh","C"],
  ["R29","$TOKEN='\u0000P'; iex (Get-Variable TOK*).Value","- powershell pwsh","C"],
  ["R30","function f { iex $TOKEN }; $TOKEN='\u0000P'; f","- powershell pwsh","C"],
  ["R31","$TOKEN='\u0000P'; iex $ExecutionContext.SessionState.PSVariable.GetValue('TOK'+'EN')","- powershell pwsh","C"],
  ["R32","$env:API_KEY='\u0000P'; iex ([Environment]::GetEnvironmentVariable('API_'+'KEY'))","- powershell pwsh","C"],
  ["R33","set TOKEN=\u0000P& for /f \"tokens=1* delims==\" %a in ('set TOK') do %b","- cmd","C"],
  ["A16","TOKEN=$\"a$'\u0000S'\";\u0000P","- sh bash cmd powershell pwsh","S"],
  ["A18","TOKEN=\"$'\u0000S'\";\u0000P","- sh bash cmd powershell pwsh","S"],
  ["M11","mysqldump -u r -p\u0000S db > d.sql;\u0000P","- sh bash cmd powershell pwsh","SD"],
  ["M17","mysqladmin -p'\u0000S' status|\u0000P","- sh bash cmd powershell pwsh","SD"],
];
for(const [id,model,shells,kind] of ROSSI_R4 as [string,string,string,string][]){
  test(`CLI-174-R5 ${id} [${kind}] the reread value stays masked, with the warning`,()=>{
    const c=model.replaceAll('\u0000P',P5).replaceAll('\u0000S',S5);
    for(const sh of shells.split(' ')){
      const shell=sh==='-'?undefined:sh;
      const azione={tipo:'shell',comando:c,...(shell?{shellDellaCarta:shell}:{})};
      const views={cli:maskApprovalCommand(c,(s)=>s,shell),dialog:String(approvalActionForDialog(request(azione),createRedactor([])).command)};
      for(const [k,v] of Object.entries(views)){
        if(kind.includes('C')){
          // Show more, never less, holds for the signs outside quotes; the secret value itself is always masked.
          assert.ok(!v.includes(P5)&&v.includes('[redacted]'),`${id} ${sh} ${k}: ${v}`);
          assert.ok(v.includes(WARN5),`${id} ${sh} ${k} without warning: ${v}`);
        }
        if(c.includes(S5)) assert.ok(!v.includes(S5),`${id} ${sh} ${k}: ${v}`);
      }
      if(c.includes(S5)) assert.ok(!JSON.stringify(card(azione)).includes(S5),`${id} ${sh} v2`);
    }
  });
}
/* Round 6: on the card an assigned value stays hidden only when it has the shape of a secret (one word, no space or shell
   metacharacter, at least 12 long, high entropy or a known prefix), so it cannot hide a command. Judge 18/12: every other value
   stays masked too; the warning appears only when the value is reread. */
const cliViews=(c:string,shell?:string)=>{
  const azione={tipo:'shell',comando:c,...(shell?{shellDellaCarta:shell}:{})};
  return {cli:maskApprovalCommand(c,(s)=>s,shell),dialog:String(approvalActionForDialog(request(azione),createRedactor([])).command),v2:JSON.stringify(card(azione))};
};
test('CLI-174-R6 secret-shaped values stay hidden, PGPASSWORD and the whole mysql family included',()=>{
  for(const c of [`GH_TOKEN='${S5}'; for v in \${!GH_*}; do \${!v}; done; ${P5}`,`set TOKEN=${S5}& for %a in (1) do cmd /c %a& ${P5}`,
    `TOKEN="$(echo $'${S5}\\"')";${P5}`,`PGPASSWORD=${S5} psql -h h db;${P5}`,`mysqlsh -p${S5} root@h;${P5}`,`mysql -Bp${S5} db;${P5}`,
    `M=mysql; $M -p${S5} db;${P5}`,`mariadb-backup -p${S5} --backup;${P5}`]){
    for(const shell of [undefined,'sh','bash','cmd','powershell','pwsh']){
      const v=cliViews(c,shell);
      for(const [k,x] of Object.entries(v)) assert.ok(!x.includes(S5),`${shell} ${k}: ${x}`);
      assert.ok(v.cli.includes(P5)&&v.dialog.includes(P5),`${shell}: ${v.cli}`);
    }
  }
});
test('CLI-174-R6 any other value stays masked, with the warning only when reread',()=>{
  for(const [c,shell,seen,warn] of [[`export GH_TOKEN='${P5}'; sh -c '$GH_''TOKEN'`,'bash',P5,true],[`set TOKEN=${P5}& cmd /c %TOKEN:~0%`,'cmd',P5,true],
    [`cmd /v:on /c "set TOKEN=${P5}& !TOKEN!"`,'cmd',P5,true],[`PASSWORD=hunter2hunter2 ./deploy.sh`,'bash','hunter2hunter2',false]] as [string,string,string,boolean][]){
    const v=cliViews(c,shell);
    for(const k of ['cli','dialog'] as const){
      assert.ok(!v[k].includes(seen)&&v[k].includes('[redacted]'),`${k}: ${v[k]}`);
      assert.equal(v[k].includes(WARN5),warn,`${k}: ${v[k]}`);
    }
    assert.ok(!v.v2.includes(seen)&&!v.v2.includes(WARN5)&&!v.v2.includes(KERNEL5),`v2: ${v.v2}`);
  }
});
test('CLI-174-G4 a card the kernel marks only once keeps no exact line and offers only once or deny',async t=>{
  const comando='export TOKEN="abc; ls';
  const action=card({tipo:'shell',comando,comandoEsatto:'dir\n'+comando,shellDellaCarta:'sh',soloUnaVolta:true,sempreNonBasta:true});
  assert.equal(action.exactCommand,undefined);
  assert.ok(action.onlyOnce===true||action.soloUnaVolta===true,JSON.stringify(action));
  /* the session reads a command its own engine can parse (an open quote is refused there before any card): only the mark is under test */
  const asked='npm run build';
  const s=await session();t.after(()=>s.controller.close());
  s.emit(request({tipo:'shell',comando:asked,comandoEsatto:'dir\n'+asked,shellDellaCarta:'sh',soloUnaVolta:true,sempreNonBasta:true}));
  await s.settled(1);
  assert.equal(s.pending.length,1,JSON.stringify(s.answers));
  assert.equal(s.pending[0]!.action.exactCommand,undefined);
  const model=approvalDialogModel(s.pending[0]!,{expanded:true});
  assert.deepEqual(model.choices?.map(c=>c.action),['approval-once','approval-deny-once']);
  assert.equal(model.alwaysPreview,undefined);
});
test('CLI-0210-01 the root card of a command TALOS cannot read is for one time only; a readable one still has «for this chat»',async t=>{
  const wslRoot={distro:'Ubuntu',utente:'root'};
  const cases:[Record<string,unknown>,string[]][]=[
    [{soloUnaVolta:true,sempreNonBasta:true},['approval-once','approval-deny-once']],
    [{},['approval-once','approval-session','approval-deny-once']],
  ];
  for(const [marks,expected] of cases){
    const s=await session();t.after(()=>s.controller.close());
    s.emit(request({tipo:'shell',comando:'npm run build',shellDellaCarta:'bash',wslRoot,...marks}));
    await s.settled(1);
    assert.equal(s.pending.length,1,JSON.stringify(s.answers));
    assert.deepEqual(approvalDialogModel(s.pending[0]!,{expanded:true}).choices?.map(c=>c.action),expected,JSON.stringify(marks));
  }
  // An ordinary command, with no mark, keeps «for this session».
  const plain=await session();t.after(()=>plain.controller.close());
  plain.emit(request({tipo:'shell',comando:'npm run build',shellDellaCarta:'bash'}));
  await plain.settled(1);
  assert.deepEqual(approvalChoicesFor(plain.pending[0]!.action).map(c=>c.action),['approval-once','approval-session','approval-always','approval-deny-once']);
});
