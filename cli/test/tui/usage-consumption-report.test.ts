/* 029 (16/12/2026): /usage shows this session's consumption report, as text lines built by the kernel's rapporto-consumo.mjs
   and read through the runtime facade (`consumptionReport`); numbers only, never the content of a message. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createSessionFacade} from '../../src/runtime/session-facade.ts';
import {sheetStep,usageSheet} from '../../src/tui/panel/commands.ts';
import {usageHistory} from '../../src/sessions/usage-record.ts';

const NOW=new Date(2026,11,16,12);
const history=usageHistory([{at:NOW.toISOString(),session:'a',model:'m',in:100,out:20,cached:5,usd:null}],NOW);
const text=(rows:readonly (readonly {text:string}[])[])=>rows.map(row=>row.map(segment=>segment.text).join('')).join('\n');

test('029: the report is a fourth tab of /usage, kept when the day moves; without a report the page has its three tabs',()=>{
  const report=['Calls: 3 (0 local, 0 stopped, 0 unreadable)','Cache breaks: 2 (memory)','Tip: the memory changed twice'];
  const sheet=usageSheet(history,{now:NOW,report});
  const tabs=sheet.panel.tabs!;
  assert.equal(tabs.length,4);
  assert.equal(tabs[3]!.name,"This session's report");
  const body=tabs[3]!.body as {lines:(width:number)=>readonly (readonly {text:string}[])[]};
  const shown=text(body.lines(80));
  for(const line of report)assert.ok(shown.includes(line),shown);
  assert.equal(usageSheet(history,{now:NOW}).panel.tabs!.length,3);
  assert.deepEqual(sheet.context?.usage?.report,report);
  const moved=sheetStep(sheet,{panel:{...sheet.panel,tab:0},effect:{kind:'key',key:'ArrowLeft'}} as never);
  assert.ok(moved.sheet,'the day moved');
  assert.deepEqual(moved.sheet!.context?.usage?.report,report,'the report stays when the day moves');
  assert.equal(moved.sheet!.panel.tabs!.length,4);
});

test('029: the facade reads the kernel report as lines, and gives null when the kernel has none or fails',async()=>{
  const lines=['Calls: 5 (0 local, 0 stopped, 0 unreadable)','Cache breaks: 2 (memory, compaction)'];
  const asked:string[]=[];
  const registry={elenca:()=>[],rapportoConsumo:(id:string)=>{asked.push(id);return id==='s1'?{ok:true,chiamate:5,righe:[...lines,42]}:id==='s2'?{erroreAvvio:'Session not found',code:'NOT_FOUND'}:(()=>{throw new Error('boom');})();}};
  const runtime=createSessionFacade(registry as never,{model:'m'});
  assert.deepEqual(await runtime.consumptionReport!('s1'),lines,'only the strings');
  assert.equal(await runtime.consumptionReport!('s2'),null);
  assert.equal(await runtime.consumptionReport!('s3'),null);
  assert.deepEqual(asked,['s1','s2','s3']);
  assert.equal(await createSessionFacade({elenca:()=>[]} as never,{model:'m'}).consumptionReport!('s1'),null,'an older kernel without the report');
});
