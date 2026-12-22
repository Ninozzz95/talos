import test from 'node:test';
import assert from 'node:assert/strict';
import { Script, createContext } from 'node:vm';
import { documento,clic } from './aiuto-dom-blocchi.mjs';
import { leggiFonti } from '../cu/riferimenti.mjs';
import { casiP05,montaP05 } from '../cu/05.spec.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { creaBarraSupervisione,montaBarra } from '../../src/components/computer-use/barra-supervisione.js';
import { frasePausa } from '../../src/components/computer-use/parole.js';

const stato = { version: 1, sessionId: 's', runId: 'r', toolCallId: 't', revision: 1, phase: 'working',
  elapsedMs: 38000, liveSteering: true, app: 'chrome', origin: 'sonora.example', capture: true, microphone: false };
const turno = () => new Promise(resolve => setImmediate(resolve));
const frase = 'Solo consegna standard, niente extra.';

for (const [id,n,state] of [
  ['STEER-01',4,'default'],['STEER-02',4,'acknowledged'],['STEER-03',4,'ambiguity'],
  ['STEER-04',4,'pause'],['STEER-04b',4,'pause-command'],
  ...['window','window-checked','click','click-checked','limit','origin','origin-checked'].map((state,i) =>
    ['REC-0'+(i>=5 ? i+2 : i+1),8,state]),
]) test('CU-'+id+' · scena '+n+' '+state+' testo, DOM, segno e SVG approvati',async () => {
  const c = casiP05().find(x => x.n === n && x.state === state && x.width === 1280);
  const codice = (await leggiFonti()).A.split('<script>')[1].split('</script>')[0];
  const el = () => ({ dataset: {}, addEventListener() {}, focus() {}, querySelector: () => null });
  const fixture = n === 8 ? { tab: ['window','click','limit','origin'].indexOf(state.split('-')[0]), recheck: state.endsWith('-checked') }
    : { draft: ['default','pause'].includes(state) ? frase : '', paused: ['pause','pause-command','ambiguity'].includes(state),
      correction: state === 'acknowledged' ? frase : state === 'ambiguity' ? 'Forse la seconda' : '' };
  const ctx = createContext({ document: { documentElement: el(), querySelector: el, addEventListener() {} },
    matchMedia: () => ({ matches: false }), setTimeout() {}, clearTimeout() {}, fixture });
  const ref = new Script(codice+'\n;'+(n === 4 ? 'go(3,fixture);live()' : 'go(7,fixture);recovery()')).runInContext(ctx,{ timeout: 1000 });
  const doc = documento();
  await montaP05(c,doc.body,doc);
  const words = s => s.replaceAll('&nbsp;', ' ').replace(/\s+/gu,' ').trim();
  const hud = ref.match(/<section\b[^>]*class="hud[^"]*"[\s\S]+?<\/section>/u)[0];
  for (const [sel,source] of [['.notice',ref.match(/<div class="notice[^>]*>[\s\S]+?<\/div>/u)[0]],
    ['.hud',hud.replace(/<div class="tabs"[\s\S]+?<\/div>/u,'')]]) {
    const actual = doc.body.querySelector(sel);
    const flatten = node => [node,...node.children.flatMap(flatten)];
    const tree = flatten(actual);
    const tags = [...source.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gu)];
    assert.equal(words(actual.textContent),words(source.replace(/>\s+</gu,'><').replace(/<[^>]*>/gu,'')),sel);
    assert.deepEqual(tree.map(node => node.tagName.toLowerCase()),tags.map(tag => tag[1]),sel);
    for (const [k,m] of tags.entries()) for (const [,a,v] of m[2].matchAll(/([\w-]+)="([^"]*)"/gu)) {
      const node = tree[k];
      if (a === 'style') assert.equal(v,node.style.stroke ? 'stroke:' + node.style.stroke : 'stroke-width:' + node.style.strokeWidth);
      else if (a === 'value') assert.equal(node.value,v);
      else assert.equal(words(node.getAttribute(a) ?? ''),words(v),sel+' '+k+' '+a);
    }
  }
  assert.equal(!!doc.body.querySelector('.shade'),n===8);
  assert.equal(!!doc.body.querySelector('.pointer'),n===4 && !fixture.paused);
});

test('CU-STEER-01b · bozza locale, Invio, IME, ricevuta sbagliata, retry e testo successivo',async () => {
  const doc = documento(), richieste = [], aperte = [];
  doc.documentElement = doc.createElement('html');
  let revision = 1;
  const win = { open: v => aperte.push(v), crypto: { randomUUID: () => 'c' }, fetch: async (_,p) => {
    richieste.push(JSON.parse(p.body));
    return { ok: true, json: () => ({ data: { status: 'applied',commandId: 'c',revision } }) };
  } };
  montaBarra(doc,win);
  assert.ok(win.talosHud({ tipo: 'cu-hud',stato }));
  const campo = doc.body.querySelector('input');
  campo.value = frase;
  campo.dispatchEvent(new Event('input'));
  const invio = extra => campo.dispatchEvent(Object.assign(new Event('keydown'),{ key:'Enter',...extra }));
  invio({ isComposing: true });
  assert.equal(richieste.length,0);
  invio();
  await turno();
  assert.equal(richieste[0].action,'correct');
  assert.deepEqual(richieste[0].payload,{ text: frase });
  assert.equal(campo.value,frase);
  assert.deepEqual(aperte,[]);
  revision++;
  invio();
  campo.value = 'Nuova bozza';
  await turno();
  assert.equal(campo.value,'Nuova bozza');
  assert.deepEqual(aperte,[]);
  assert.equal(win.talosHud({ tipo: 'cu-hud', stato: { ...stato,phase:'recovery',issue:'constructor' } }),false);
});

test('CU-REC-06 · azioni distinte, 120 s reali, nessuna frase commerciale inventata e testo sicuro',async () => {
  impostaLingua('it');
  const doc = documento(), azioni = [];
  const s = { ...stato,phase:'recovery',espansa:true,issue:'limit',checked:false,verified:1,limitMs:120000 };
  const { nodo,aggiorna } = creaBarraSupervisione({ document:doc,stato:s,alAzione:a => azioni.push(a) });
  doc.body.append(nodo);
  assert.match(nodo.textContent,/2 minuti/u);
  assert.doesNotMatch(nodo.textContent,/10 minuti|50 €|Modello e prezzo/u);
  clic(nodo.querySelector('[data-a="continue"]'));
  await turno();
  aggiorna({ ...s,issue:'noEffect' });
  clic(nodo.querySelector('[data-a="retry"]'));
  await turno();
  clic(nodo.querySelector('[data-a="blocked"]'));
  await turno();
  aggiorna({ ...s,issue:'noEffect',checked:true });
  clic(nodo.querySelector('[data-a="continue"]'));
  await turno();
  assert.deepEqual(azioni,['extendTime','recheck','closeBlocked','resume']);
  impostaLingua('en');
  aggiorna({ ...stato,phase:'paused',receipt:{ text:'<img src=x>', revision:1,commandId:'d' },clarify:true });
  assert.equal(nodo.querySelector('img'),null);
  assert.match(nodo.textContent,/Received.*<img src=x>/u);
  assert.equal(frasePausa({ motivo:'origin' }),'Website address unreadable');
});

test('CU-REC-09 · Ferma mentre attendo il ricontrollo ed Esc senza doppio invio',async () => {
  impostaLingua('it');
  const doc = documento(), azioni = [], p = Promise.withResolvers();
  const { nodo } = creaBarraSupervisione({ document:doc,stato:{ ...stato,phase:'recovery',espansa:true,issue:'window' },
    alAzione(a) { azioni.push(a); return p.promise; } });
  doc.body.append(nodo);
  const retry = nodo.querySelector('[data-a="retry"]');
  assert.ok(retry);
  clic(retry);
  nodo.dispatchEvent(Object.assign(new Event('keydown'),{ key:'Escape' }));
  assert.deepEqual(azioni,['recheck','stop']);
  assert.match(nodo.querySelector('[role="status"]').textContent,/Attendo la conferma del PC/u);
  p.resolve();
  await turno();
});

test('CU-STEER-04c · Pausa scritta e Stop durante una richiesta non cancellano la nuova bozza',async () => {
  const doc = documento(), azioni = [], p = Promise.withResolvers();
  const { nodo } = creaBarraSupervisione({ document:doc,stato,alAzione(a) { azioni.push(a); return p.promise; } });
  doc.body.append(nodo);
  const campo = nodo.querySelector('input');
  campo.value = 'Pausa';
  clic(nodo.querySelector('[data-a="submit"]'));
  campo.value = 'Interrompi!';
  clic(nodo.querySelector('[data-a="submit"]'));
  campo.value = 'Nuova bozza';
  p.resolve();
  await turno();
  assert.deepEqual(azioni,['correct','stop']);
  assert.equal(campo.value,'Nuova bozza');
});
