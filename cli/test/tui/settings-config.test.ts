/*
 * Stage 7.11 (mockup Settings «Config»; owner 03/10): the Config fields from the `ui` configuration — the mockup's rows first, the
 * settings /config had after them — and Enter turns the form back into only the keys that changed, in config values; an emptied editor
 * goes back to $VISUAL/$EDITOR. C10 (owner 01/11, «solo campi che agiscono»): View and Language, which saved nothing, are not offered.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {settingChanges,settingFields,settingPath} from '../../src/tui/settings-config.ts';

/* Owner request 10 (decision 109, 03/11): the summary backup — who writes the summary when the summary model is blocked — has its
   Config field; it is saved under `context`, never under `ui`; «none» is written, so a value of the user file cannot come back. */
test('the summary backup is a Config field saved under context: none, the conversation\'s model, or the model the person wrote',()=>{
  const field=(context?:Record<string,unknown>)=>settingFields({},{},context).find(entry=>entry.label==='Summary backup')!;
  assert.deepEqual([field().value,field().options],['None: a quick summary without a model',['None: a quick summary without a model','The conversation’s model']]);
  assert.match(field().help!,/never chosen for you/u);
  assert.equal(field({summaryBackup:'conversation'}).value,'The conversation’s model');
  assert.equal(field({summaryBackup:'conversation'}).options!.length,2,'the conversation is not offered twice');
  assert.deepEqual([field({summaryBackup:'ollama:qwen'}).value,field({summaryBackup:'ollama:qwen'}).options!.at(-1)],['ollama:qwen','ollama:qwen']);
  assert.equal(field({}).value,field(undefined).value,'a ui key of that name is not read');
  const values=(context?:Record<string,unknown>)=>Object.fromEntries(settingFields({},{},context).map(entry=>[entry.label,entry.value]));
  assert.deepEqual(settingChanges(values({summaryBackup:'ollama:qwen'}),{},{summaryBackup:'ollama:qwen'}),[],'the written model stays as it is');
  assert.deepEqual(settingChanges({...values(),'Summary backup':'The conversation’s model'},{},{}),[{key:'summaryBackup',value:'conversation',unset:false,live:false}]);
  assert.deepEqual(settingChanges({...values({summaryBackup:'conversation'}),'Summary backup':'None: a quick summary without a model'},{},{summaryBackup:'conversation'}),
    [{key:'summaryBackup',value:null,unset:false,live:false}],'none is saved as null, not removed');
  assert.deepEqual([settingPath('summaryBackup'),settingPath('mouse')],['context.summaryBackup','ui.mouse']);
});

test('the fields read the configuration, in the mockup\'s order, the existing settings after, and none of them is only shown',()=>{
  const fields=settingFields({mouse:false,reasoning:'hidden',toolRows:'each',reduceMotion:true,notifications:'auto',editor:'code --wait',maxProseWidth:80,exitOutput:'resume',questionTimeout:'10m'});
  assert.deepEqual(fields.map(field=>[field.label,field.value]),[
    ['Mouse',false],['Thinking','hidden'],['Tool rows','one per call'],['Reduce motion',true],['Notify when done','desktop'],
    ['Editor','code --wait'],['Response width','80 columns'],['On exit','Resume link only'],['Questions close after','10 min'],['Start view','Essential'],['Summary backup','None: a quick summary without a model']]);
  assert.ok(fields.every(field=>!field.off?.length),'no option is shown without being offered');
  /* Frontend 01/11: an empty Editor says what is in use instead, and that is never saved */
  assert.equal(settingFields({},{EDITOR:'code'}).find(field=>field.label==='Editor')!.placeholder,'$EDITOR: code');
  assert.equal(settingFields({},{VISUAL:'vim',EDITOR:'code'}).find(field=>field.label==='Editor')!.placeholder,'$VISUAL: vim');
  assert.match(settingFields({},{}).find(field=>field.label==='Editor')!.placeholder!,/^none · name one here to edit outside TALOS$/u);
  const defaults=settingFields(undefined);
  assert.deepEqual(defaults.map(field=>field.value),[true,'collapsed','grouped',false,'desktop','','Full width','Keep transcript','5 min','Essential','None: a quick summary without a model']);
});

test('only what changed is saved, in config values; an emptied editor is unset; what waits for the next launch says so',()=>{
  const ui={reasoning:'collapsed',editor:'vim'};
  const values=Object.fromEntries(settingFields(ui).map(field=>[field.label,field.value]));
  assert.deepEqual(settingChanges(values,ui),[],'nothing changed');
  const changed={...values,Thinking:'expanded','Tool rows':'one per call',Mouse:false,Editor:'  ','Response width':'100 columns','Notify when done':'bell'};
  assert.deepEqual(settingChanges(changed,ui),[
    {key:'mouse',value:false,unset:false,live:false},{key:'reasoning',value:'visible',unset:false,live:true},{key:'toolRows',value:'each',unset:false,live:true},
    {key:'notifications',value:'bell',unset:false,live:false},{key:'editor',value:'',unset:true,live:true},{key:'maxProseWidth',value:100,unset:false,live:true}]);
  assert.deepEqual(settingChanges({...values,View:'classic',Language:'Italiano'},ui),[],'fields that are not in the form are never saved');
  assert.deepEqual(settingChanges({...values,'Start view':'Zen'},ui),[{key:'startView',value:'zen',unset:false,live:false}],'the start view waits for the next launch');
});
