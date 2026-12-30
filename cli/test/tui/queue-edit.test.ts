/*
 * Row 316, T3: the editor of a queued message over the kernel's hold (tui/queue-edit.ts), with the real registry behind it: first the
 * hold and its beat, then the sheet's keys, then the whole terminal on a screen.
 */
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import test,{after,type TestContext} from 'node:test';
import {t as words} from '../../src/i18n/index.ts';
import {resolveProjectReferences} from '../../src/tui/project-references.ts';
import {queueSheet,sheetStep,type SheetState} from '../../src/tui/panel/commands.ts';
import {panelKey} from '../../src/tui/panel/sheet.ts';
import {afterDraft,createQueueEdits,editOnScreen,isKernelEdit,runQueueEdit} from '../../src/tui/queue-edit.ts';
import {queueBench,wait} from '../support/queue-bench.ts';
import {hermeticProfile,KEY,mountApp} from './r1-layout-fixture.ts';

const env=hermeticProfile();after(()=>env.restore());

/** The edits of a terminal looking at `b.id`; `see()` is the last queue the screen drew. */
function terminal(b:ReturnType<typeof queueBench>,{renewMs=10_000}:{renewMs?:number}={}){
  let session:string|null=b.id,seen=b.revision();const errors:unknown[]=[];
  const edits=createQueueEdits({ask:(id,request)=>b.runtime.editQueuedMessage!(id,request),session:()=>session,revision:()=>seen,renewMs,onError:error=>errors.push(error),
    mine:id=>{const row=b.registry.statoCoda(b.id).voci.find((item:any)=>item.id===id);return row?!row.origine:null;},
    references:text=>resolveProjectReferences({projectRoot:b.project,prompt:text})});
  return{edits,errors,see(){seen=b.revision();},look(id:string|null){session=id;}};
}
/** The keys of /queue as app.ts gives them, with its rules for what is typed while the kernel answers and for a closed editor. */
function sheetOf(b:ReturnType<typeof queueBench>,edits:ReturnType<typeof createQueueEdits>,draft=''){
  const said:string[]=[];let typed:string[]=[],composer=draft,sheet:SheetState|null=queueSheet(b.registry.statoCoda(b.id).voci.map((row:any)=>({id:`kernel:${row.id}`,kind:'prompt',text:row.testo,inTurn:true})));
  let work:Promise<void>=Promise.resolve();
  const show=(next:SheetState|null)=>{sheet=next;if(!editOnScreen(next))void edits.cancel();if(next?.context?.queueWait===undefined&&typed.length){const keys=typed;typed=[];if(next)press(...keys);}};
  function press(...names:string[]){
    for(const name of names){
      if(!sheet)return;if(sheet.context?.queueWait!==undefined&&name!=='Escape'){typed.push(name);continue;}
      const out=sheetStep(sheet,panelKey(sheet.panel,{name}));show(out.sheet);const action=out.action;
      if(action&&isKernelEdit(action))work=runQueueEdit(action,{edits,sheet:()=>sheet,show,say:text=>said.push(text),dropTyped:()=>{typed=[];},compose:change=>{composer=change(composer);}});
    }
  }
  return{said,press,done:async()=>{await work;await wait(5);},editor:()=>sheet?.panel.edit?.value??null,open:()=>sheet!==null,composer:()=>composer};
}
const heldElsewhere=async(b:ReturnType<typeof queueBench>,id:string)=>{const out=await b.runtime.editQueuedMessage!(b.id,{id,action:'open',revision:b.revision()});
  if(out.status==='ok')await b.runtime.editQueuedMessage!(b.id,{id,action:'cancel',token:out.token});return out.status==='refused'&&out.why==='elsewhere';};
const renewals=(b:ReturnType<typeof queueBench>)=>b.asked.filter(request=>request.azione==='rinnova').length;

test('QT-01 the hold is renewed while the editor is open, and nothing beats after it closes, however it closes',async t=>{
  const b=queueBench(t);const [id]=await b.queue('one');const term=terminal(b,{renewMs:20});
  for(const close of [()=>term.edits.cancel(),()=>term.edits.save(id!,'one')] as const){
    const before=renewals(b);assert.deepEqual(await term.edits.open(id!),{status:'held',text:'one'});
    for(let i=0;i<100&&renewals(b)<before+2;i++)await wait(20);
    assert.ok(renewals(b)>=before+2,'the hold is renewed');assert.equal(await heldElsewhere(b,id!),true);
    await close();const last=renewals(b);await wait(120);
    assert.equal(renewals(b),last,'no beat is left');assert.equal(term.edits.holding(),null);assert.equal(await heldElsewhere(b,id!),false);term.see();
  }
  assert.deepEqual(term.errors,[]);
});

test('QT-02 every request carries the revision and the hold of this window',async t=>{
  const b=queueBench(t);const [id]=await b.queue('one');const term=terminal(b);
  const before=b.revision();await term.edits.open(id!);const held=b.revision();await term.edits.save(id!,'two');
  const [open,save]=b.asked;assert.deepEqual([open.azione,open.revisione,save.azione,save.revisione,save.segno],['apri',before,'salva',held,b.tokens.get(id!)]);
  assert.equal(typeof save.segno,'string');
});

test('QT-03 `e` holds the message, the keys typed meanwhile reach the editor, Enter saves it in its place',async t=>{
  const b=queueBench(t);await b.queue('one','two','three');const {edits}=terminal(b);const s=sheetOf(b,edits);
  s.press('ArrowDown','e','!');assert.equal(s.editor(),null,'the editor waits for the hold');
  await s.done();assert.equal(s.editor(),'two!');
  s.press('Enter');await s.done();
  assert.deepEqual([b.texts(),s.editor(),s.open()],[['one','two!','three'],null,true]);
  assert.deepEqual(s.said,[words('panel.queue.editHolds'),words('panel.queue.saved')]);
});

test('QT-04 Esc in the editor, or before it opens, leaves the old text and frees the message',async t=>{
  const b=queueBench(t);const [id]=await b.queue('one');const {edits}=terminal(b);const s=sheetOf(b,edits);
  s.press('e');await s.done();s.press('x','Escape');await wait();
  assert.deepEqual([b.texts(),s.composer(),await heldElsewhere(b,id!)],[['one'],'',false]);
  const early=sheetOf(b,edits);early.press('e','Escape');await early.done();await wait();
  assert.deepEqual([early.open(),early.said,await heldElsewhere(b,id!)],[false,[],false]);
});

test('QT-05 the queue changed under a lost hold: the text stays in the editor and the second Enter saves it',async t=>{
  const b=queueBench(t);const [id]=await b.queue('one');const {edits}=terminal(b);const s=sheetOf(b,edits);
  s.press('e');await s.done();s.press('!');
  /* the hold ends and somebody else edits the message */
  await b.registry.modificaCoda(b.id,{id,azione:'annulla',segno:b.tokens.get(id!)});
  const other:any=await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'open',revision:b.revision()});
  await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'save',revision:other.revision,token:other.token,text:'theirs'});
  s.press('Enter');await s.done();
  assert.deepEqual([s.editor(),b.texts(),s.said.at(-1)],['one!',['theirs'],`${words('panel.queue.changed')} · ${words('panel.queue.editChangedNote')}`]);
  s.press('Enter');await s.done();
  assert.deepEqual([s.editor(),b.texts(),s.said.at(-1)],[null,['one!'],words('panel.queue.saved')]);
});

test('QT-06 the message was read meanwhile: the new text goes to the composer, after the draft that is there',async t=>{
  for(const [draft,expected] of [['','one!'],['my draft','my draft\none!']] as const){
    const b=queueBench(t);const [id]=await b.queue('one');const {edits}=terminal(b);const s=sheetOf(b,edits,draft);
    s.press('e');await s.done();s.press('!');
    await b.runtime.unqueueMessage!(b.id,id!);assert.deepEqual(b.texts(),[]);
    s.press('Enter');await s.done();
    assert.deepEqual([s.composer(),s.editor(),s.said.at(-1)],[expected,null,`${words('panel.queue.editGone')} · ${words('panel.queue.editGoneNote')}`]);
  }
  assert.equal(afterDraft(' \n','x'),'x','an empty draft is no draft');
});

test('QT-07 the disk does not save: the editor stays with the text, the message as it was; closed right after Enter, the composer keeps the text',async t=>{
  const b=queueBench(t);await b.queue('one');const {edits}=terminal(b);const s=sheetOf(b,edits);
  s.press('e');await s.done();s.press('!');b.disk(false);
  s.press('Enter');await s.done();
  assert.deepEqual([s.editor(),b.texts(),s.composer(),s.said.at(-1)],['one!',['one'],'',words('panel.queue.editNotSaved')]);
  s.press('Enter','Escape');await s.done();
  assert.deepEqual([s.editor(),b.texts(),s.composer()],['one!',['one'],''],'Esc while it saves: the refusal gives the editor back');
  s.press('Enter','Escape','Escape');await s.done();
  assert.deepEqual([s.open(),b.texts(),s.composer()],[false,['one'],'one!']);assert.equal(edits.holding(),null);
  b.disk(true);
});

test('QT-08 what cannot be edited says why and opens no editor',async t=>{
  const b=queueBench(t);const [id]=await b.queue('one');const term=terminal(b);const s=sheetOf(b,term.edits);
  const other:any=await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'open',revision:b.revision()});
  s.press('e','x');await s.done();
  assert.deepEqual([s.editor(),s.said],[null,[words('panel.queue.editElsewhere')]]);
  await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'cancel',token:other.token});
  const asked=b.asked.length;
  const strict=createQueueEdits({ask:(sid,request)=>b.runtime.editQueuedMessage!(sid,request),session:()=>b.id,revision:b.revision,mine:()=>false,references:async()=>[]});
  assert.deepEqual(await strict.open(id!),{status:'refused',why:'not-yours'});
  assert.equal(b.asked.length,asked,'nothing reached the kernel');
  assert.deepEqual(await term.edits.open('nope'),{status:'gone'});
});

test('QT-09 a message with a file: the editor shows only what the person wrote, and saving attaches the file again',async t=>{
  const b=queueBench(t);writeFileSync(join(b.project,'a.txt'),'inside a');const prompt='look at @a.txt now';
  await b.runtime.queueMessage!(b.id,prompt,await resolveProjectReferences({projectRoot:b.project,prompt}));
  assert.match(b.texts()[0]!,/inside a/u);
  const {edits}=terminal(b);const s=sheetOf(b,edits);s.press('e');await s.done();assert.equal(s.editor(),prompt);
  s.press('!','Enter');await s.done();
  assert.match(b.texts()[0]!,/look at @a\.txt now!/u);assert.match(b.texts()[0]!,/inside a/u);
});

const catalog={listModels:async()=>[],listProviders:async()=>[],chosenProvider:()=>'openai',readiness:async(model:string)=>({ready:true,provider:'openai',model})};
/** The terminal opens the conversation first: the kernel announces a queue to whoever is looking, and `resume` does not ask for the one of before. */
async function screenOf(t:TestContext,b:ReturnType<typeof queueBench>,...texts:string[]){
  const app=await mountApp({cols:110,rows:32,root:env.root,paths:env.paths,runtime:b.runtime,catalog,invocation:{model:'m',permissionMode:'default',resume:b.id}});
  t.after(()=>app.unmount());
  await app.waitFor('the turn at work',s=>s.text.includes('Thinking'));const [id]=await b.queue(...texts);await app.waitFor('the band',s=>s.text.includes(texts.at(-1)!));
  const type=async(text:string)=>{for(const ch of text){app.press(ch);await wait(15);}};
  await type('/queue');await app.settle();app.press(KEY.enter);
  await app.waitFor('the queue',s=>s.text.includes(words('panel.queue.title')));
  return{app,type,id};
}

test('QT-10 on the whole terminal: `e` opens the editor on the held message, Enter saves it in its place, Esc frees it',async t=>{
  const b=queueBench(t);const {app,type,id}=await screenOf(t,b,'alpha','beta');
  await type('e');await app.waitFor('the editor',s=>s.text.includes(words('panel.queue.editKernelLabel')));
  assert.equal(await heldElsewhere(b,id!),true);
  await type(' two');app.press(KEY.enter);await app.waitFor('the save',s=>s.text.includes(words('panel.queue.saved')));
  assert.deepEqual(b.texts(),['alpha two','beta']);
  await type('e');await app.waitFor('the editor again',s=>s.text.includes(words('panel.queue.editKernelLabel')));
  app.press(KEY.esc);
  for(let i=0;i<100&&await heldElsewhere(b,id!);i++)await wait(20);
  assert.equal(await heldElsewhere(b,id!),false,'closing the editor frees the message');assert.deepEqual(b.texts(),['alpha two','beta']);
});

test('QT-11 on the whole terminal: a message read while it was being edited puts the new text in the composer',async t=>{
  const b=queueBench(t);const {app,type,id}=await screenOf(t,b,'alpha');
  await type('e');await app.waitFor('the editor',s=>s.text.includes(words('panel.queue.editKernelLabel')));
  await type(' two');await b.runtime.unqueueMessage!(b.id,id!);app.press(KEY.enter);
  await app.waitFor('the reason',s=>s.text.includes(words('panel.queue.editGone')));
  app.press(KEY.esc);
  await app.waitFor('the text in the composer',s=>s.lines.some(line=>/›.*alpha two/u.test(line)));
});
