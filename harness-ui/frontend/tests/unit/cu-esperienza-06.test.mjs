import test from 'node:test';
import assert from 'node:assert/strict';
import { Script,createContext } from 'node:vm';
import { documento,clic } from './aiuto-dom-blocchi.mjs';
import { leggiFonti } from '../cu/riferimenti.mjs';
import { casiP06,montaP06 } from '../cu/06.spec.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { montaBarra } from '../../src/components/computer-use/barra-supervisione.js';
import { collegaConsenso } from '../../src/components/computer-use/esperienza.js';
import { fraseDiFine } from '../../src/components/computer-use/parole.js';

const turno = () => new Promise(resolve => setImmediate(resolve));
const stato = () => ({ version:1,sessionId:'s',runId:'r',toolCallId:'t',requestId:'q1',revision:4,phase:'payment',
  app:'chrome',origin:'https://sonora.example',elapsedMs:64000,liveSteering:true,espansa:true,
  payment:{ revision:4,status:'requested',origin:'https://sonora.example',currency:'EUR',total:4290,cap:5000,remaining:710,
    items:[{ name:'Cuffie Aria S1',quantity:1,amount:3900 }],shipping:{ name:'Spedizione standard',amount:390 },
    method:'Visa •• 42',blocked:false,taxIncluded:true } });

for (const [id,state] of ['default','over-cap','chat','chat-over-cap','approved','before-dispatch','sent'].entries())
  test('CU-RECEIPT-0'+(id+1)+'u · scena A 05 '+state+' testo, DOM, SVG',async () => {
    const c = casiP06().find(x => x.state === state && x.width === 1280);
    const codice = (await leggiFonti()).A.split('<script>')[1].split('</script>')[0];
    const el = () => ({ dataset:{},addEventListener() {},focus() {},querySelector:() => null });
    const chat = state.startsWith('chat');
    const fixture = { chat,tooHigh:state.endsWith('over-cap'),phase:state === 'sent' ? 'sent' :
      ['approved','before-dispatch'].includes(state) ? 'approved' : '' };
    const ctx = createContext({ document:{ documentElement:el(),querySelector:el,addEventListener() {} },
      matchMedia:() => ({ matches:false }),setTimeout() {},clearTimeout() {},fixture });
    // Il contratto della cassa non contiene immagini. Usiamo l'icona neutra dello stesso bozzetto.
    const ref = new Script(codice+'\n;go(4,fixture);sensitive()').runInContext(ctx,{ timeout:1000 })
      .replace(/<svg class="phones"[\s\S]*?<\/svg>/gu,new Script("I('bag')").runInContext(ctx,{ timeout:1000 }))
      .replace(/<button [^>]*data-a="(?:over|lost|verify)"[^>]*>[\s\S]*?<\/button>/gu,'');
    const doc = documento();
    await montaP06(c,doc.body,doc);
    const words = s => s.replaceAll('&nbsp;',' ').replace(/\s+/gu,' ').trim().replace(/h\d+(?=band|steel|plate|grain|pad|shadow)/gu,'h');
    const source = chat ? ref.match(/<div class="content width stack">[\s\S]+?(?=<\/div><\/div><\/div><\/div>)/u)?.[0]
      : ref.slice(ref.indexOf('<section aria-label="Barra'),ref.lastIndexOf('</section>')+10);
    const node = doc.body.querySelector(chat ? '.content' : '.hud');
    const flatten = n => [n,...n.children.flatMap(flatten)];
    const tree = flatten(node);
    const tags = [...source.matchAll(/<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/gu)];
    assert.equal(words(node.textContent),words(source.replace(/>\s+</gu,'><').replace(/<[^>]*>/gu,'')));
    assert.deepEqual(tree.map(n => n.tagName.toLowerCase()),tags.map(tag => tag[1].toLowerCase()));
    for (const [k,m] of tags.entries()) for (const [,a,v] of m[2].matchAll(/([\w-]+)="([^"]*)"/gu)) {
      const n = tree[k];
      if (a === 'style') assert.equal(v,n.style.stroke ? 'stroke:'+n.style.stroke : 'stroke-width:'+n.style.strokeWidth);
      else if (a === 'value') assert.equal(n.value,v);
      else assert.equal(words(n.getAttribute(a) ?? ''),words(v),k+' '+a);
    }
    if (!chat) {
      assert.ok(doc.body.querySelector('.shade'));
      assert.equal(doc.body.querySelector('.notice').textContent, fixture.phase ? 'Verifica in corso' : 'In attesa della tua scelta');
    }
  });

function pc() {
  const d = documento();
  d.documentElement = d.body;
  const store = new Map();
  d.defaultView = { sessionStorage: { setItem: (k,v) => store.set(k,v), getItem: k => store.get(k), removeItem: k => store.delete(k) } };
  d.querySelector = s => d.body.querySelector(s);
  d.querySelectorAll = s => d.body.querySelectorAll(s);
  const el = d.createElement;
  d.createElement = tag => {
    const n = el(tag);
    if (tag === 'dialog') {
      n.showModal = () => { n.open = true; };
      n.close = () => { n.open = false; n.dispatchEvent(new Event('close')); };
    }
    return n;
  };
  return d;
}
function barra(s) {
  const d = pc(), chiamate = [], aperture = [];
  montaBarra(d,{ open:v => aperture.push(v),crypto:{ randomUUID:() => 'cmd' },
    async fetch(_,p) { chiamate.push(JSON.parse(p.body)); return { ok:true,json:async () => ({ data:{ status:'applied',commandId:'cmd' } }) }; },
    set talosHud(fn) { d.posta = stato => fn({ tipo:'cu-hud',stato }); } });
  assert.equal(d.posta(s),true);
  return { d,chiamate,aperture };
}

test('CU-RECEIPT-01ui · nessuna immagine dedotta dal nome del prodotto',() => {
  for (const name of ['Cuffie Aria S1','Aria S1','Libro']) {
    const s = stato();
    s.payment.items[0].name = name;
    const { d } = barra(s);
    const thumb = d.querySelector('.thumb');
    assert.equal(thumb.children.length,1);
    assert.equal(thumb.children[0].getAttribute('aria-hidden'),'true',name);
    assert.equal(thumb.querySelector('path').getAttribute('d'),'M5 7h14l2 14H3ZM9 9V6a3 3 0 1 1 6 0v3');
  }
});

test('CU-RECEIPT-02ui · superato il tetto, Autorizza è inerte anche a eventi sintetici',async () => {
  impostaLingua('it');
  const s = stato();
  Object.assign(s.payment,{ total:5190,remaining:-190,blocked:true,shipping:{ name:'Spedizione standard',amount:1290 } });
  const { d,chiamate } = barra(s);
  const a = d.querySelector('[data-a="approve"]');
  assert.equal(a.disabled,true);
  assert.equal(a.textContent,'Autorizza 51,90 €');
  clic(a);
  await turno();
  assert.deepEqual(chiamate,[]);
  clic(d.querySelector('[data-a="take"]'));
  await turno();
  assert.equal(chiamate[0].action,'take');
  assert.equal(chiamate[0].payload.requestId,'q1');
});

test('CU-RECEIPT-03ui · difesa su origine, importi, stato e revisione malformati',async () => {
  const s = stato();
  Object.assign(s.payment,{ origin:null,blocked:true });
  const { d } = barra(s);
  assert.equal(d.querySelector('[data-a="approve"]').disabled,true);
  assert.match(d.querySelector('.origin').textContent,/non leggibile/);
  for (const p of [{ total:42.9 },{ total:5190,remaining:-190 },{ remaining:1.5 },{ cap:50.1 },
    { origin:null },{ revision:3 },{ status:'paid' },{ method:'1234567890123456' },{ items:[] }])
    assert.equal(d.posta({ ...stato(),payment:{ ...stato().payment,...p } }),false,JSON.stringify(p));
});

test('CU-RECEIPT-05ui · chat al reload, stesso comando e chiusura solo alla risoluzione server',async () => {
  for (const lingua of ['it','en']) {
    impostaLingua(lingua);
    const s = stato(), doc = pc(), card = doc.createElement('section');
    doc.body.append(card);
    const comandi = [], question = { sessionId:'s',requestId:'q1',questions:[{ id:'computer_use' }] };
    const collega = () => collegaConsenso({ card,question,fetchFn:async (url,opts) => {
      if (opts.body) comandi.push(JSON.parse(opts.body));
      return { ok:true,json:async () => ({ data:opts.body ? { status:'applied',commandId:comandi.at(-1).commandId }
        : url.includes('supervision') ? s : { active:true,paymentReceipt:true,device:'PC' } }) };
    } });
    const a = collega();
    await turno();
    a.distruggi();
    const b = collega();
    await turno();
    const { d,chiamate } = barra(s);
    const mostra = [];
    doc.defaultView.open = url => mostra.push(url);
    assert.ok(doc.querySelector('.pay'));
    clic(doc.querySelector('[data-a="chatView"]'));
    await turno();
    assert.deepEqual(mostra,['talos-bolla:mostra-barra']);
    assert.ok(doc.querySelector('.pay'));
    assert.equal(doc.querySelector('.pairs').textContent,d.querySelector('.pairs').textContent);
    assert.match(doc.querySelector('.total').textContent,lingua === 'it' ? /42,90/ : /42\.90/);
    clic(doc.querySelector('[data-a="approve"]'));
    await turno();
    assert.equal(comandi.length,1);
    assert.equal(comandi[0].action,'approve');
    assert.equal(comandi[0].expectedRevision,4);
    assert.deepEqual(comandi[0].payload,{ requestId:'q1' });
    assert.ok(doc.querySelector('.pay'));
    assert.equal(chiamate.length,0);
    b.risolta();
    assert.equal(doc.querySelector('.pay'),null);
    assert.equal(card.hidden,false);
  }
  impostaLingua('it');
});

test('CU-RECEIPT-06ui · Invio, doppio clic, ACK senza chiusura, snapshot server e replay',async () => {
  const s = stato();
  const { d,chiamate,aperture } = barra(s);
  clic(d.querySelector('[data-a="chatView"]'));
  await turno();
  assert.ok(aperture.includes('talos-bolla:porta-davanti'));
  const approva = d.querySelector('[data-a="approve"]');
  d.dispatchEvent(Object.assign(new Event('keydown'),{ key:'Enter' }));
  clic(approva);
  await turno();
  assert.equal(aperture.includes('talos-bolla:rilascia'),false);
  d.dispatchEvent(Object.assign(new Event('keyup'),{ key:'Enter' }));
  clic(approva);
  await turno();
  assert.equal(chiamate.length,1);
  assert.deepEqual(chiamate[0].payload,{ requestId:'q1' });
  assert.equal(chiamate[0].expectedRevision,4);
  assert.ok(d.querySelector('.pay'));
  assert.equal(d.posta({ ...s,revision:5,requestId:undefined,payment:{ ...s.payment,status:'authorized' } }),true);
  assert.equal(d.querySelector('.pay'),null);
  assert.match(d.querySelector('.body').textContent,/Autorizzazione ricevuta/);
  assert.equal(d.posta(s),false);
  assert.equal(d.querySelector('.pay'),null);
});

test('CU-RECEIPT-11ui · Stop e mancata conferma non dichiarano successo',() => {
  for (const lingua of ['it','en']) {
    impostaLingua(lingua);
    const frase = fraseDiFine({ outcome:'cancelled',paymentStatus:'uncertain',stopAcknowledged:true });
    assert.match(frase,lingua === 'it' ? /potrebbe|incerto/ : /may|uncertain/);
    assert.doesNotMatch(frase,/pagato|paid/i);
  }
  impostaLingua('it');
});

test('CU-RECEIPT-08ui · Aspetta prima dell’invio ferma, dopo lascia solo il riscontro',async () => {
  impostaLingua('it');
  for (const status of ['authorized','intended','dispatched']) {
    const s = stato();
    delete s.requestId;
    s.revision++;
    s.payment.status = status;
    const { d,chiamate } = barra(s);
    const input = d.querySelector('input');
    input.value = 'Aspetta';
    clic(d.querySelector('[data-a="submit"]'));
    await turno();
    if (status === 'dispatched') {
      assert.equal(chiamate.length,0);
      assert.equal(input.value,'');
      assert.equal(d.querySelector('#alert').textContent,'Comando già inviato · controllo il risultato prima di altre azioni.');
    } else assert.deepEqual(chiamate.map(c => c.action),['stop']);
  }
});

test('CU-RECEIPT-05p · matrice P01 normalizzata senza pulsanti di simulazione',async () => {
  const casi = casiP06();
  assert.equal(casi.length,32);
  for (const c of casi) {
    const doc = documento();
    await montaP06(c,doc.body,doc);
    for (const a of ['over','lost','verify']) assert.equal(doc.body.querySelector('[data-a="'+a+'"]'),null);
    if (c.state === 'correction-after') assert.match(doc.body.querySelector('#alert').textContent,/Comando già inviato/);
  }
});
