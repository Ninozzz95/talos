import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync } from 'node:fs';
import { LIMITE, incornicia, decodifica, sequenza } from '../src/computer-use/chrome/protocollo.mjs';
import { avviaHost } from '../src/computer-use/chrome/host.mjs';
import { preparaHost } from '../src/computer-use/chrome/installa.mjs';
import { creaPonteChrome } from '../src/computer-use/chrome/ponte.mjs';

const hello = { v: 1, seq: 1, type: 'hello', data: {} };
const frame = incornicia(hello);
test('NM01 frammenti, due frame, lunghezza in byte UTF8', () => {
  const out = [], d = decodifica(x => out.push(x));
  const b = incornicia({ testo: 'città 🐾' });
  assert.equal(b.readUInt32LE(), b.length - 4);
  for (const byte of b) d.push(Buffer.from([byte]));
  d.push(Buffer.concat([frame,frame]));
  d.end();
  assert.deepEqual(out, [{ testo: 'città 🐾' }, hello, hello]);
});
test('NM02 zero ed enorme respinti dalla sola intestazione', () => {
  for (const length of [0, LIMITE + 1, 0xffffffff]) {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(length);
    assert.throws(() => decodifica(assert.fail).push(b), /size/);
  }
  assert.throws(() => incornicia({ x: 'x'.repeat(LIMITE) }), /size/);
});
test('NM03 JSON, UTF8, frame troncato', () => {
  const invalid = incornicia({x:'!'});
  invalid[invalid.indexOf(33,4)] = 255;
  assert.throws(() => decodifica(()=>{}).push(invalid),{ name:'TypeError', code:'ERR_ENCODING_INVALID_ENCODED_DATA' });
  for (const [bytes,errore] of [[[1,0,0,0,123],SyntaxError],
    [[3,0,0,0,34,255,34],{ code:'ERR_ENCODING_INVALID_ENCODED_DATA' }],[[1,0,0,0,49],{ message:'object' }]]) {
    assert.throws(() => decodifica(() => {}).push(Buffer.from(bytes)),errore);
  }
  for (const part of [frame.subarray(0,2),frame.subarray(0,-1)]) {
    const d = decodifica(assert.fail);
    d.push(part);
    assert.throws(() => d.end(), /truncated/);
  }
});
test('NM04 versione, direzione, ordine, replay e campi imprevisti', () => {
  for (const patch of [{v:2},{seq:2},{seq:'1'},{type:'request'},{type:'script'},{type:'select'},{extra:true},{data:[]}]) {
    assert.throws(() => sequenza('panel')({ ...hello, ...patch }),{ message:'protocol' });
  }
  const receive = sequenza('panel');
  receive(hello);
  assert.throws(() => receive(hello),{ message:'protocol' });
  assert.throws(() => sequenza('desktop')(hello),{ message:'protocol' });
});

const id = 'a'.repeat(32);
const config = () => ({ id, instance: randomBytes(16).toString('hex'), key: randomBytes(32).toString('hex') });
const origine = 'chrome-extension://' + id + '/';
test('NM05 manifest host solo origine esatta, nessun segreto, rigetta ID malformato', () => {
  const dir = mkdtempSync(join(tmpdir(), 'talos-host-'));
  assert.throws(() => preparaHost(dir, '*'), { message:'Invalid Chrome extension ID' });
  const { manifest } = preparaHost(dir, id);
  const m = JSON.parse(readFileSync(manifest));
  assert.deepEqual(m.allowed_origins, [origine]);
  assert.equal(m.type, 'stdio');
  assert.equal(m.name, 'com.talos.chrome');
  assert.doesNotMatch(JSON.stringify(m), /[a-f0-9]{64}/);
});
function coppia(conf, origin = origine) {
  const input = new PassThrough(), output = new PassThrough(), frames = [];
  const d = decodifica(x => frames.push(x));
  output.on('data', b => d.push(b));
  const closed = once(output,'finish');
  avviaHost({ config: conf, origin, input, output });
  return { input, output, frames, closed };
}
test('NM06 TALOS spento ed origine aliena chiudono il tubo', {timeout: 5000}, async () => {
  for (const origin of [origine, origine + 'fake', 'https://example.test/']) {
    const p = coppia(config(),origin);
    p.input.write(frame);
    await p.closed;
    assert.deepEqual(p.frames, []);
  }
});
test('NM07 tubo vero TLS, PSK errata e sequenza rotta chiudono prima di inoltrare', {timeout:10000}, async t => {
  const c = config(), bridge = creaPonteChrome();
  await bridge.ascolta(c, { elenca: () => [] });
  t.after(() => bridge.close());
  for (const [conf, origin] of [[{ ...config(), instance:c.instance },origine],[c,origine+'other']]) {
    const bad = coppia(conf,origin);
    bad.input.write(frame);
    await Promise.race([bad.closed, once(bad.output,'data')]);
    bad.input.end();
    assert.equal(bad.frames.length,0);
  }
  const p = coppia(c);
  const ready = once(p.output,'data');
  p.input.write(frame);
  await ready;
  assert.deepEqual(p.frames[0], { v:1, seq:1, type:'sessions', data:{ items:[] } });
  p.input.write(frame);
  await p.closed;
  assert.equal(p.frames.length,1);
});
test('NM08 processo host vero, stdin e stdout binari fino a EOF', {timeout:10000}, async t=>{
  const base = mkdtempSync(join(tmpdir(),'talos-process-'));
  const path = join(base,'TALOS','Chrome');
  preparaHost(path,id);
  const bridge = creaPonteChrome();
  await bridge.ascolta(JSON.parse(readFileSync(join(path,'config.json'))),{elenca:()=>[]});
  t.after(()=>bridge.close());
  const host = fileURLToPath(new URL('../src/computer-use/chrome/host.mjs',import.meta.url));
  const child = spawn(process.execPath,[host,origine,'--parent-window=0'],{
    env:{...process.env,LOCALAPPDATA:base},stdio:'pipe',windowsHide:true
  });
  const end = once(child,'exit');
  t.after(()=>{if(child.exitCode===null) child.kill();});
  const got = Promise.withResolvers();
  const d = decodifica(got.resolve);
  child.stdout.on('data',b=>d.push(b));
  child.stdin.write(frame);
  assert.equal((await got.promise).type,'sessions');
  child.stdin.end();
  assert.equal((await end)[0],0);
});

async function desktop(t) {
  const c = config(), bridge = creaPonteChrome();
  bridge.collega({enabled:()=>true,places:{perIlCiclo:async()=>({domini:['demo.test']})}});
  await bridge.ascolta(c,{elenca:()=>[]});
  const pipe = coppia(c);
  t.after(()=>{pipe.input.end();bridge.close();});
  let cards = 0, retired = 0;
  const asked = Promise.withResolvers();
  const run = () => bridge.instrada(assert.fail)('computer_use',{task:'Open Chrome'},{
    livelloAccesso:'scrittura-area',sessione:{sessionId:'a',testoDellaPersona:'Apri Chrome',
      ritiraDomanda:()=>retired++,chiediDomanda:()=>{cards++;asked.resolve();return new Promise(()=>{});}}
  });
  return {pipe,run,asked:asked.promise,counts:()=>({cards,retired})};
}
test('NM09 tubo chiuso con carta aperta ritira la domanda', {timeout:4000},async t=>{
  const {pipe,run,asked,counts} = await desktop(t);
  const ready = once(pipe.output,'data');
  pipe.input.write(frame);
  await ready;
  const result = run();
  await asked;
  pipe.input.end();
  assert.equal((await result).ok,false);
  assert.deepEqual(counts(),{cards:1,retired:1});
});
test('NM10 senza hello il ponte non è operativo', {timeout:4000},async t=>{
  const {pipe,run,counts} = await desktop(t);
  await new Promise(resolve=>setTimeout(resolve,150));
  const result = run();
  pipe.input.end();
  assert.equal((await result).ok,false);
  assert.equal(counts().cards,0);
});
test('NM11 risposta senza richiesta anche con seq corretta chiude', {timeout:4000},async t=>{
  const {pipe} = await desktop(t);
  const ready = once(pipe.output,'data');
  pipe.input.write(frame);
  await ready;
  pipe.input.write(incornicia({v:1,seq:2,type:'result',data:{id:99,value:{}}}));
  await pipe.closed;
  assert.equal(pipe.frames.length,1);
});
const luoghi = {enabled:()=>true,places:{perIlCiclo:async()=>({domini:['demo.test']})}};
const bersaglio = {rev:2,tab:1,window:1,url:'https://demo.test/modulo'};
test('NM12 la pagina allegata su un tubo che non è quello vivo non torna al modello', async () => {
  const turns = new Map(), bridge = creaPonteChrome({turns});
  bridge.collega(luoghi);
  const acceso = () => new AbortController().signal;
  turns.set('a',{signal:acceso(),shared:{token:{ready:true,signal:acceso()},target:bersaglio,
    page:{via:'chrome',url:'https://demo.test/',titolo:'Chrome'},testo:'dato della pagina'}});
  const r = await bridge.pagina(null)({pagina:{via:'chrome'},sessionId:'a'});
  assert.deepEqual(r,{ok:false,motivo:'Chrome page no longer shared.'});
});
test('NM13 segnale del turno spento o tubo chiuso: la pagina non torna al modello', {timeout:10000}, async t => {
  const c = config(), turns = new Map(), bridge = creaPonteChrome({turns});
  bridge.collega(luoghi);
  const registry = { elenca:()=>[{sessionId:'a'}], iscriviti(){return ()=>{};}, impostazioniCorrenti:()=>({}),
    statoPerIlBattito:()=>({lavora:false}), ferma(){}, resume(){ return {sessionId:'a'}; } };
  await bridge.ascolta(c,registry);
  const pipe = coppia(c);
  t.after(()=>{pipe.input.end();bridge.close();});
  let seq = 0, seen = 0;
  const send = (type,data)=>pipe.input.write(incornicia({v:1,seq:++seq,type,data}));
  const next = async type => {
    for (let i=0; i<400; i++) {
      const at = pipe.frames.findIndex((x,n)=>n>=seen && x.type===type);
      if (at >= 0) { seen = at+1; return pipe.frames[at]; }
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.fail('manca '+type+' in '+JSON.stringify(pipe.frames.map(x=>x.type)));
  };
  send('hello',{});
  await next('sessions');
  send('select',{id:'a'});
  await next('view');
  send('send',{text:'leggi la pagina',target:bersaglio});
  const req = await next('request');
  assert.equal(req.data.command.op,'read');
  send('result',{id:req.data.id,value:{items:[{ref:'e1',role:'textbox',name:'Città'}]}});
  assert.equal((await next('view')).data.accepted,true);
  const page = bridge.pagina(null), args = {pagina:{via:'chrome'},sessionId:'a'};
  const live = await page(args);
  assert.equal(live.ok,true);
  assert.match(live.testo,/Città/);
  assert.equal((await page({...args,segnale:AbortSignal.abort()})).ok,false,'segnale del chiamante');
  const turn = turns.get('a');
  assert.ok(turn.shared,'il turno tiene ancora la pagina');
  turns.set('a',{...turn,signal:AbortSignal.abort()});
  assert.deepEqual(await page(args),{ok:false,motivo:'Chrome page no longer shared.'},'segnale del turno');
  turns.set('a',turn);
  assert.equal((await page(args)).ok,true,'di nuovo vivo');
  pipe.input.end();
  await pipe.closed;
  for (let i=0; i<200 && !turn.shared.token.signal.aborted; i++) await new Promise(resolve=>setTimeout(resolve,10));
  turns.set('a',turn);
  assert.equal((await page(args)).ok,false,'tubo chiuso');
});
test('NM14 turno del pannello senza pagina sul tubo vivo: nessun gesto e nessuna carta', {timeout:10000}, async t => {
  const c = config(), turns = new Map(), bridge = creaPonteChrome({turns});
  bridge.collega(luoghi);
  await bridge.ascolta(c,{elenca:()=>[]});
  const pipe = coppia(c);
  t.after(()=>{pipe.input.end();bridge.close();});
  const ready = once(pipe.output,'data');
  pipe.input.write(frame);
  await ready;
  let cards = 0;
  const run = id => bridge.instrada(assert.fail)('computer_use',{task:'Scrivi Roma su Chrome'},{livelloAccesso:'scrittura-area',
    sessione:{sessionId:id,testoDellaPersona:'Su Chrome scrivi Roma',
      chiediDomanda:async()=>{cards++; return {status:'answered',answers:{computer_use:'Ferma'}};}}});
  const acceso = new AbortController().signal;
  for (const shared of [null,{token:{ready:true,signal:acceso,request:assert.fail},target:bersaglio}]) {
    turns.set('a',{shared,signal:acceso});
    const r = await run('a');
    assert.equal(r.ok,false);
    assert.match(r.testo,/^Chrome unavailable\./);
    assert.equal(cards,0);
  }
  // Verso opposto: senza turno del pannello resta la via con la carta del desktop.
  const libero = await run('b');
  assert.equal(cards,1);
  assert.match(libero.testo,/^Chrome: denied\./);
  assert.equal(pipe.frames.filter(x=>x.type==='request').length,0);
});
