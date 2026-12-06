/*
 * Row 224, part 0.2.6, FIXED TEST 1 for the terminal (owner 22/11 17:00, point 3): after a conversation that used everything (a
 * device changed its model, the kernel put it in plan mode, an approval, a queued message, a kernel queue, a mode request), `/clear`
 * and the next message hand the core a start that is byte for byte the start of a controller just created with the window's model
 * and mode. Model and mode are the window's (row TD2 of the 22/11 list, still to decide, like Claude Code: /model is saved and the mode
 * stays across /clear); everything else is born with the conversation. The core is the same one the desktop's fixed test 1 drives
 * (harness-ui/tests/prima-richiesta-chat-nuova.test.mjs). Codex starts each new thread from a config, not from the old thread
 * (codex-rs/core/src/thread_manager.rs:1234).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createTuiSessionController} from '../../src/tui/session-controller.ts';

const FIXED='Fixed message of the test: list the files of the folder.';

function fakeRuntime(){
  const sinks=new Map<string,Set<(event:any)=>void>>();const starts:string[]=[];
  const r:any={
    restore:async()=>({restored:0,total:0}),listSessions:async()=>[],export:()=>({eventi:[]}),
    start:async(input:unknown)=>{starts.push(JSON.stringify(input));return`s${starts.length}`;},resume:async(id:string)=>id,
    subscribe(id:string,sink:(event:any)=>void){const set=sinks.get(id)??new Set();set.add(sink);sinks.set(id,set);return()=>set.delete(sink);},
    answerApproval:async()=>{},cancel:async()=>{},close:async()=>{},setPermissionMode:async()=>({}),
  };
  const emit=(id:string,event:any)=>{for(const sink of sinks.get(id)??[])sink({sessionId:id,...event});};
  return{r,starts,emit};
}

const options=(runtime:any,model:string,mode:string)=>({runtime,projectRoot:process.cwd(),model,mode,rules:{allow:[],ask:[],deny:[]},onEvent:()=>{}}) as any;

test('PRIMA-RICHIESTA-CLI-01: after a used conversation and /clear, the start handed to the core is the start of a new controller',async()=>{
  const used=fakeRuntime();
  const c=createTuiSessionController(options(used.r,'openai/gpt-5-mini','default'));
  await c.send('Read the note outside the folder.',{model:'openai/gpt-5-mini',running:false});
  assert.equal(c.current(),'s1');
  used.emit('s1',{type:'run.started',runId:'r1'});
  used.emit('s1',{type:'approval.required',requestId:'q1',toolCallId:'t1',tool:'leggi',input:{percorso:'../fuori/nota.txt'}});
  used.emit('s1',{type:'approval.resolved',requestId:'q1'});
  used.emit('s1',{type:'session.settings.changed',version:1,model:'anthropic/claude-sonnet-4.5',reasoningEffort:'high',origin:'device'});
  used.emit('s1',{type:'session.mode.changed',version:2,mode:'plan'});
  used.emit('s1',{type:'queue.changed',items:[],paused:false});
  used.emit('s1',{type:'run.completed',runId:'r1'});
  await c.send('Continue after the summary.',{model:'openai/gpt-5-mini',running:false});
  c.startFresh({running:false});
  assert.equal(c.current(),null);
  await c.send(FIXED,{model:c.model(),running:false});

  const fresh=fakeRuntime();
  const n=createTuiSessionController(options(fresh.r,c.model(),c.mode()));
  await n.send(FIXED,{model:n.model(),running:false});

  assert.equal(used.starts.length,2,'the fixed message started a new session');
  assert.equal(used.starts[1],fresh.starts[0],'the start after /clear carries something of the conversation before');
});
