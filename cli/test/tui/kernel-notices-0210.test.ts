/* Line 113: the kernel's Italian notices in the terminal's tool rows, tool group and activity line. They are said in English and once;
   the command itself is never cut nor reworded, and a masked value stays `[redacted]`. Synthetic text, never executed. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {looksItalian} from '../../src/i18n/kernel-map.ts';
import {maskApprovalCommand} from '../../src/runtime/secret-masks.ts';
import {toolArguments} from '../../src/tui/activity-pulse.ts';
import {toolGroupCallLabel} from '../../src/tui/components/tool-group.ts';
import {toolRowView} from '../../src/tui/components/tool-row.ts';
import {maskToolArguments} from '../../src/tui/tools/argument-masks.ts';

const UNREAD='[TALOS cannot read all of this command: check it]',EXECUTED='[this value is executed]';
const UNREAD_IT='[la carta non riesce a leggere tutto questo comando: controllalo]',EXECUTED_IT='[questo valore viene eseguito]';
const row=(args:unknown)=>({id:'t1',name:'shell',status:'completed',argsText:JSON.stringify(args),liveOutput:'',finalOutput:'exit 0',startedAt:0,endedAt:1}) as any;
const views=(command:string,key='command')=>{
  const tool=row({[key]:command});const view=toolRowView(tool,200,true,2);
  return {row:[view.line,...view.detailLines].join('\n'),group:toolGroupCallLabel(tool),activity:String(toolArguments(tool.argsText)?.[key])};
};
const times=(text:string,piece:string)=>text.split(piece).length-1;
const masked=(command:string)=>String((maskToolArguments({command}) as any).command);
const same=(text:string)=>text;

test('NOTICE-01 the row, the group and the activity line say the unread notice in English and never in Italian',()=>{
  for(const key of ['command','comando','cmd'])for(const [name,text] of Object.entries(views('echo "ciao',key))){
    assert.ok(!text.includes(UNREAD_IT)&&!looksItalian(text.replace('ciao','')),`${key} ${name}: ${text}`);
    // the row and the group may print the command more than once or cut it: each copy has one notice
    if(name==='activity')assert.equal(text,`${UNREAD} echo "ciao`);
    else assert.ok(!text.includes(`${UNREAD} ${UNREAD}`),`${key} ${name}: ${text}`);
  }
  const {row:line,group}=views('echo "ciao');
  assert.ok(line.includes(`${UNREAD} echo "ciao`),line);
  assert.ok(group.includes(`${UNREAD} echo "ciao`),group);
});
test('NOTICE-02 an executed value: English in every place, the value still [redacted], the rest of the command whole',()=>{
  const command="export GH_TOKEN='echo x'; $GH_TOKEN";
  assert.equal(masked(command),`export GH_TOKEN=[redacted] ${EXECUTED}; $GH_TOKEN`);
  for(const [name,text] of Object.entries(views(command))){
    assert.ok(text.includes(EXECUTED)&&!text.includes(EXECUTED_IT)&&text.includes('GH_TOKEN=[redacted] '),`${name}: ${text}`);
  }
  // the notice can follow a quote or a substitution too, not only the mask
  for(const shell of ['sh','cmd','pwsh'])for(const c of ['TOKEN="abc$(id -u)x"; ls',"$TOKEN='echo x'; iex $TOKEN",'TOKEN="echo x"; eval "$TOKEN"']){
    assert.ok(!maskApprovalCommand(c,same,shell).includes(EXECUTED_IT),`${shell}: ${maskApprovalCommand(c,same,shell)}`);
  }
});
test('NOTICE-03 a command that really starts with either sentence is shown whole and never reworded',()=>{
  for(const rest of ['echo ok','echo "ciao']){
    for(const start of [`${UNREAD} `,`${UNREAD_IT}\n`]){
      assert.equal(masked(start+rest),start+rest);
      assert.equal(maskApprovalCommand(start+rest,same,'sh'),start+rest);
    }
  }
  const typed=`echo ok ${EXECUTED_IT}; ls`;
  assert.equal(masked(typed),typed);
  assert.equal(maskApprovalCommand(typed,same,'sh'),typed);
});
test('NOTICE-04 a second pass over a masked copy repeats no notice',()=>{
  for(const shell of ['sh','bash','cmd','pwsh'])for(const command of ['echo "ciao',"GH_TOKEN='echo x'; $GH_TOKEN",'GH_TOKEN="echo x"; eval "$GH_TOKEN"','set TOKEN=echo x& %TOKEN%']){
    const once=maskApprovalCommand(command,same,shell),twice=maskApprovalCommand(once,same,shell);
    assert.equal(twice,once,`${shell}: ${command}`);
    assert.ok(times(twice,UNREAD)<=1&&times(twice,EXECUTED)<=1&&!looksItalian(twice.replace('ciao','')),twice);
  }
  const once=masked('echo "ciao');
  assert.equal(masked(once),once);
});
test('NOTICE-05 only a top-level command gets a notice; other arguments keep their text',()=>{
  const value={command:'echo ok',description:`${UNREAD_IT}\nx`,nested:{command:'echo "ciao'}};
  assert.deepEqual(maskToolArguments(value),value);
});
