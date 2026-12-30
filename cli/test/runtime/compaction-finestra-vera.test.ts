/*
 * Row 31, CLI side (owner 11/12/2026, giudice/corsie/PROGETTO-31-FINESTRA-VERA-2026-12-11.md:187, answer Q2: «the fixed 200k leaves
 * the default road»; one line: the same number on the PC, the CLI and the phone). The CLI hands the kernel its cap
 * (`tettoCompattazioneToken`, `tettoCompattazioneFn`); the threshold itself is the core's `calcolaSoglie`
 * (harness-ui/src/kernel/compattazione-desktop.mjs), the PC's own function. These tests put the CLI's cap through that function and
 * compare it with the PC's call (no written cap): the same number, the 200,000 only on an unknown window, a written cap that only
 * lowers, never past the real window.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {configuredCompactAt,kernelCapFor} from '../../src/runtime/compaction-cap.ts';
import {calcolaSoglie} from '../../../harness-ui/src/kernel/compattazione-desktop.mjs';

type Case={name:string;window:number|null;working?:number|null;output?:number|null};
const pc=(c:Case)=>calcolaSoglie({tettoToken:null,finestraToken:c.window,finestraDiLavoro:c.working??null,uscitaToken:c.output??null}).soglia;
const cli=(c:Case,configured?:number|null)=>calcolaSoglie({tettoToken:kernelCapFor(configuredCompactAt(configured),c.window),finestraToken:c.window,finestraDiLavoro:c.working??null,uscitaToken:c.output??null}).soglia;

test('a 1M model with no configuration: the CLI compacts where the PC does, far past 200,000',()=>{
  const c={name:'1M',window:1_000_000,output:128_000};
  assert.equal(cli(c),pc(c));
  assert.equal(cli(c),726_000,'75 % of the window less the request\'s reserve of 32,000');
  assert.ok(cli(c)>200_000);
});

test('a 128k model with no configuration: the same as the PC',()=>{
  const c={name:'128k',window:128_000,output:8_000};
  assert.equal(cli(c),pc(c));
  assert.equal(cli(c),90_000);
});

test('context.compactAtTokens 150,000: 150,000, a written cap only lowers',()=>{
  assert.equal(cli({name:'1M',window:1_000_000,output:128_000},150_000),150_000);
  assert.equal(cli({name:'128k',window:128_000,output:8_000},150_000),90_000,'above the window\'s own threshold it changes nothing');
});

test('an unknown window: the 200,000 stays',()=>{
  assert.equal(kernelCapFor(configuredCompactAt(undefined),null),null,'the kernel keeps its own fallback');
  assert.equal(cli({name:'unknown',window:null}),200_000);
  assert.equal(cli({name:'unknown, written cap',window:null},150_000),150_000);
});

test('never past the real window, whatever the written cap',()=>{
  for(const window of [8_192,50_000,128_000,1_000_000])for(const configured of [undefined,null,10_000_000]){
    assert.ok(cli({name:'cap',window,output:4_000},configured)<window,`${window} ${configured}`);
  }
});

test('parity with the PC on six models: the core\'s function, the same number',()=>{
  const cases:Case[]=[
    {name:'1M, big output',window:1_000_000,output:128_000},
    {name:'128k',window:128_000,output:8_000},
    {name:'200k, output unknown',window:200_000},
    {name:'50k',window:50_000,output:4_000},
    {name:'1M with a working window of 400k',window:1_000_000,working:400_000,output:64_000},
    {name:'2M',window:2_000_000,output:65_536},
  ];
  for(const c of cases){
    assert.equal(cli(c),pc(c),c.name);
    assert.equal(cli(c,null),pc(c),`${c.name}, null`);
  }
});
