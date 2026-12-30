/* FE-048, owner 01/11: the queue is a band above the prompt, and the conversation keeps only what is not the person's. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {kernelQueueOf} from '../../src/runtime/kernel-queue.ts';
import {createTuiEventAdapter} from '../../src/tui/event-adapter.ts';
import {queueEntriesOf,screenQueue} from '../../src/tui/queued-items.ts';
import {queuedTranscriptItems} from '../../src/tui/queued-items.ts';
import {budget,budgetRows} from '../../src/tui/regions/budget.ts';
import {queueBandRows} from '../../src/tui/regions/queue-band.ts';
import {displayWidth} from '../../src/tui/text-width.ts';

const text=(row:readonly {text:string}[])=>row.map(segment=>segment.text).join('');
const prompt=(id:string,value:string,inTurn=false)=>({id,kind:'prompt' as const,text:value,...(inTurn?{inTurn}:{})});

test('nothing queued, no band',()=>{assert.deepEqual(queueBandRows([],{width:80}),[]);});

test('the head counts them and says when they go; three rows at most, and the count stays true',()=>{
  const rows=queueBandRows(['a','b','c','d','e'].map(id=>prompt(id,`text ${id}`)),{width:80});
  assert.equal(rows.length,4);
  assert.match(text(rows[0]!),/^ 5 queued · goes in when the turn ends/u);
  assert.match(text(rows[3]!),/› text c/u);
  assert.match(text(queueBandRows([prompt('a','x',true)],{width:80})[0]!),/1 queued · TALOS reads it as soon as the current step ends/u);
  /* row 316 (T4): when it is read is the setting shared with the PC, in the page's words */
  const two=[prompt('a','x',true),prompt('b','y',true)];
  assert.match(text(queueBandRows(two,{width:80})[0]!),/2 queued · TALOS reads them as soon as the current step ends/u);
  assert.match(text(queueBandRows(two,{width:80,atEnd:true})[0]!),/2 queued · TALOS reads them when the work is done/u);
  assert.match(text(queueBandRows([two[0]!],{width:80,atEnd:true})[0]!),/1 queued · TALOS reads it when the work is done/u);
  assert.match(text(queueBandRows([prompt('a','x')],{width:80,paused:true})[0]!),/paused/u);
});

test('every row fills the band to the edge and never past it, however long the message',()=>{
  for(const width of [40,80,150])for(const row of queueBandRows([prompt('a','long '.repeat(60)),{id:'b',kind:'command',text:'npm test'}],{width}))assert.equal(displayWidth(text(row)),width,text(row));
});

test('the head opens the queue, a row sends its own message, and alt+s is said only where it reaches',()=>{
  const rows=queueBandRows([prompt('a','first'),prompt('kernel:b','second')],{width:80});
  assert.ok(rows[0]!.some(segment=>segment.action==='open:queue'));
  assert.ok(rows[1]!.some(segment=>segment.action==='queue:a'));
  assert.ok(rows[2]!.some(segment=>segment.action==='queue:kernel:b'));
  assert.match(text(rows[1]!),/alt\+s send now/u);
  assert.doesNotMatch(text(rows[2]!),/alt\+s/u);
  assert.match(text(rows[2]!),/send now/u);
});

test('a command waits for the turn: it says so with its mark, and has no «now»',()=>{
  const row=queueBandRows([{id:'c',kind:'command',text:'npm test'}],{width:80})[1]!;
  assert.match(text(row),/› !npm test/u);
  assert.doesNotMatch(text(row),/send now/u);
});

test('the conversation keeps what is not the person\'s',()=>{
  const items=queuedTranscriptItems({items:[{id:'q1',origin:'person',text:'mine'},{id:'q2',origin:'background'}] as any,paused:false},[{id:'l1',kind:'prompt',text:'later',status:'pending'},{id:'l2',kind:'command',text:'npm test',status:'pending'}] as any);
  assert.deepEqual(items.map(item=>item.id),['queued:kernel:q2']);
});

const frame={rows:30,columns:100,frameRows:30,composerLines:1,composerHints:0,header:1,shortcut:1,roster:0,extras:0,footer:2};
test('the budget gives the band its rows from the transcript, and the sum stays the frame',()=>{
  const none=budget(frame),band=budget({...frame,band:4});
  assert.equal(band.band,4);assert.equal(band.transcript,none.transcript-4);assert.equal(budgetRows(band),30);
});

test('a short window keeps two rows of conversation, a card or a page has no band',()=>{
  const short=budget({...frame,rows:12,frameRows:12,band:4});
  assert.ok(short.transcript>=2,String(short.transcript));assert.equal(budgetRows(short),12);
  assert.equal(budget({...frame,band:4,composerRows:6}).band,0);
  assert.equal(budget({...frame,band:4,composerRows:20,page:true}).band,0);
});

test('row 316: a message of images alone waits in the queue like the others, and says how many they are',()=>{
  const voci=[{id:'i1',testo:'',immagini:2},{id:'i2',testo:'then this',immagini:0},{id:'i3',testo:'',immagini:0}]; // no `origine`: the person's
  const kernel=kernelQueueOf({voci,inPausa:false,revisione:3});
  assert.deepEqual(kernel.items.map(item=>[item.id,item.text,item.images]),[['i1','',2],['i2','then this',0]],'an entry with neither words nor images is no message');
  const entries=queueEntriesOf(screenQueue(kernel),[],true);
  assert.deepEqual(entries.map(entry=>[entry.id,entry.kind,entry.text]),[['kernel:i1','prompt','2 images'],['kernel:i2','prompt','then this']]);
  assert.deepEqual(queueBandRows(entries,{width:80}).slice(1).map(row=>text(row).trim().split('  ')[0]),['› 2 images','› then this']);
  /* the same entry off the event stream, and its delivery with the question it left open */
  const adapter=createTuiEventAdapter(),v2=(type:string,data:unknown,sequence:number)=>({schema:'talos.cli.event.v2',version:2,type,data,sessionId:'s',eventId:`e${sequence}`,sequence});
  const [changed]=adapter.translateAll(v2('queue.changed',{items:kernel.items,paused:false,revision:3},1) as any) as any[];
  assert.deepEqual(changed.items.map((item:any)=>[item.id,item.images]),[['i1',2],['i2',undefined]]);
  const [delivered]=adapter.translateAll(v2('queue.delivered',{id:'i1',origin:'person',text:'',images:2,openQuestions:['q1']},2) as any) as any[];
  assert.deepEqual([delivered.id,delivered.openQuestions],['i1',['q1']]);
});

test('row 316: a permission that holds the message back is said in the head, whole; the other cards say it on themselves',()=>{
  const head=(waitingFor?:any,inTurn=true)=>text(queueBandRows([prompt('kernel:b','mine',inTurn)],{width:120,waitingFor})[0]!).trim();
  assert.equal(head('permission'),'1 queued · Answer the permission first: TALOS reads the message as soon as the current step ends.');
  for(const other of [undefined,'mcp','subscription','computer-use'])assert.equal(head(other),'1 queued · TALOS reads it as soon as the current step ends',String(other));
  assert.equal(head('permission',false),'1 queued · goes in when the turn ends','a command of the CLI waits for no card');
});

test('row 316: a queue paused with only late answers in it offers to send, never to edit',()=>{
  const answer={id:'answer:a1',kind:'answer' as const,text:'Your choice on the plan is waiting',inTurn:true};
  const head=(entries:any[])=>text(queueBandRows(entries,{width:80,paused:true})[0]!).trim();
  assert.equal(head([answer]),'1 queued · paused (Enter to send)');
  assert.equal(head([answer,prompt('kernel:b','mine',true)]),'2 queued · paused (↑ to edit, Enter to send)');
});

test('row 316: a late answer has «send now» by click, and alt+s goes to the person\'s first message',()=>{
  const rows=queueBandRows([{id:'answer:a1',kind:'answer',text:'Your answer to a question is waiting',inTurn:true},prompt('kernel:b','mine',true),prompt('c','later')],{width:80,paused:true});
  assert.match(text(rows[0]!),/ 3 queued/u);
  assert.match(text(rows[1]!),/› Your answer to a question is waiting/u);
  assert.match(text(rows[1]!),/send now/u);assert.doesNotMatch(text(rows[1]!),/alt\+s/u);
  assert.deepEqual([...new Set(rows[1]!.flatMap(segment=>segment.action?.startsWith('queue:')?[segment.action]:[]))],['queue:answer:a1']);
  assert.match(text(rows[2]!),/alt\+s send now/u);
  assert.doesNotMatch(text(rows[3]!),/alt\+s/u);
});
