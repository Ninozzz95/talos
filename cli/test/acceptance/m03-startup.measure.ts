/*
 * MEASURE, not part of the gate (owner request 268, 16/11 14:03: «un avvio più veloce nella versione dopo», 0.6.15 measured 480 ms
 * against 430 ms of 0.6.14). On the built CLI, the fake provider and a trusted folder: the time from the spawn of TALOS in a pseudo
 * console to the first screen whose composer is ready, ten launches in a row (the first is a warm-up and is not counted). The
 * machine's CPU is sampled every 10 s from os.cpus(); a sample over 50% makes the run not valid (rules of the measures). Run:
 * node scripts/run-tests.mjs --test-concurrency=1 "test/acceptance/m03-startup.measure.ts". The result is printed.
 */
import assert from 'node:assert/strict';
import {cpus} from 'node:os';
import {test} from 'node:test';
import {stage} from './harness.ts';
import {composerReady} from './checks.ts';

/* TALOS_M03_NODE_COMPILE_CACHE: a folder for Node's own compile cache variable, to compare with it on (exploration only) */
const cache=process.env.TALOS_M03_NODE_COMPILE_CACHE;
/* TALOS_M03_WITHOUT_CACHE=1: the same build with Node's compile cache off (NODE_DISABLE_COMPILE_CACHE), the «before» of request 268 */
const without=process.env.TALOS_M03_WITHOUT_CACHE==='1';
const s=stage({name:'m03',files:{'README.md':'# demo\n'},extraEnv:{...(cache?{NODE_COMPILE_CACHE:cache}:{}),...(without?{NODE_DISABLE_COMPILE_CACHE:'1'}:{})}});
const ticks=()=>cpus().reduce((a,c)=>{const t=c.times;a.idle+=t.idle;a.all+=t.user+t.nice+t.sys+t.idle+t.irq;return a;},{idle:0,all:0});

test('m03 · time to the first ready screen, 10 launches after a warm-up',async()=>{
  const samples:number[]=[];let last=ticks();
  const timer=setInterval(()=>{const now=ticks();const all=now.all-last.all;samples.push(all>0?Math.round(100*(1-(now.idle-last.idle)/all)):0);last=now;},10_000);
  const times:number[]=[];
  try{
    for(let i=0;i<11;i++){
      const began=Date.now();
      const session=s.launch([],{cols:100,rows:30});
      await session.waitFor('composer ready',composerReady,{timeout:30_000});
      const ms=Date.now()-began;
      await session.close();
      if(i>0)times.push(ms);
    }
  }finally{clearInterval(timer);}
  const sorted=[...times].sort((a,b)=>a-b);const median=(sorted[4]!+sorted[5]!)/2;
  console.log(`M03 ${JSON.stringify({times,median,cpu:samples,valid:samples.every(v=>v<50)})}`);
  assert.equal(times.length,10);
});
