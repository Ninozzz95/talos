import test from 'node:test';
import { Script, createContext } from 'node:vm';
import assert from 'node:assert/strict';
import { documento, clic } from './aiuto-dom-blocchi.mjs';
import { leggiFonti } from '../cu/riferimenti.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { creaBarraSupervisione, montaBarra } from '../../src/components/computer-use/barra-supervisione.js';
import { segnoHud } from '../../src/components/computer-use/segno.js';
import { casiP04, montaP04 } from '../cu/04.spec.mjs';

const stato = { version: 1, sessionId: 's', runId: 'r', toolCallId: 't', revision: 1, phase: 'private', reason: 'barra',
  elapsedMs: 38000, canReturn: true, app: 'chrome', origin: 'sonora.example', capture: false, microphone: false };
const review = { ...stato, phase: 'review', revision: 2, review: { titleChanged: true, contentChanged: true } };
const turno = () => new Promise(resolve => setImmediate(resolve));

// Come P03, soltanto le funzioni dei due riferimenti P01 verificati per hash.
// Il contesto non espone Node, la rete, il desktop o una finestra reale.
for (const [n,state] of [[7,'default'],[7,'mail-private'],[7,'review'],[16,'keyboard'],[16,'mouse'],[16,'idle'],[16,'review']]) {
  test('CU-HAND-' + (state === 'review' ? '06c' : '01b') + ' · parità struttura, testo e SVG ' + n + ' ' + state,async () => {
    const c = casiP04().find(x => x.n === n && x.state === state && x.width === 1280);
    const fonte = (await leggiFonti())[c.source];
    const codice = fonte.split('<script>')[1].split('</script>')[0];
    const el = () => ({ dataset: {}, addEventListener() {}, focus() {}, querySelector: () => null });
    const ctx = createContext({ document: { documentElement: el(), querySelector: el, addEventListener() {} },
      matchMedia: () => ({ matches: false }), setTimeout() {}, clearTimeout() {},
      fixture: { reason: state === 'keyboard' ? 'key' : 'mouse', waited: state === 'idle',
        phase: state === 'review' ? 'review' : '', recheck: state === 'review', send: state === 'mail-private' } });
    const genera = n === 7 ? 'go(6,fixture);handoff()' : 'go(16);Object.assign(state,fixture);takeover()';
    const ref = new Script(codice + '\n;' + genera).runInContext(ctx,{ timeout: 1000 });
    const doc = documento();
    await montaP04(c,doc.body,doc);
    const words = s => s.replaceAll('&nbsp;', ' ').replace(/\s+/gu,' ').trim();
    const hud = ref.match(/<section\b[^>]*class="hud[^"]*"[\s\S]+?<\/section>/u)[0];
    const parti = [['.notice',ref.match(/<div class="notice[^>]*>[\s\S]+?<\/div>/u)[0]],
      ['.hud',hud.replace(/<button[^>]*class="btn smol ghost"[^>]*>[\s\S]*?<\/button>/gu,'')]];
    if (state !== 'review') parti.push(['.handoff',ref.match(/<div class="handoff">[\s\S]+?<\/div>/u)[0]]);
    for (const [sel,source] of parti) {
      const actual = doc.body.querySelector(sel);
      const flatten = node => [node,...node.children.flatMap(flatten)];
      const tree = flatten(actual);
      const tags = [...source.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gu)];
      assert.equal(words(actual.textContent),words(source.replace(/>\s+</gu,'><').replace(/<[^>]*>/gu,'')),sel);
      assert.deepEqual(tree.map(node => node.tagName.toLowerCase()),tags.map(tag => tag[1]),sel);
      for (const [k,m] of tags.entries()) for (const [,a,v] of m[2].matchAll(/([\w-]+)="([^"]*)"/gu)) {
        const node = tree[k];
        if (a === 'style') assert.equal(v,'stroke:' + node.style.stroke);
        else if (a === 'value') assert.equal(node.value,v);
        else assert.equal(words(node.getAttribute(a) ?? ''),words(v),sel+' '+k+' '+a);
      }
    }
  });
}
for (const [id,n,state,frase] of [
  ['01',7,'default','Mouse e tastiera sono tuoi'],['02',16,'mouse','Hai ripreso il mouse'],
  ['03',16,'keyboard','Hai usato la tastiera'],['04',16,'idle','01:38'],['06',16,'review','Ho scartato il vecchio clic.'],
  ['07',7,'review','Sei passato dalla scheda prodotto al carrello.'],['08',16,'repeated','Pausa automatica'],
]) test('CU-HAND-'+id+' · DOM scena '+n+' '+state,async () => {
  const doc = documento();
  const c = casiP04().find(x => x.n === n && x.state === state && x.width === 1280);
  const fonte = (await leggiFonti())[c.source];
  assert.ok(fonte.includes(frase));
  await montaP04(c,doc.body,doc);
  const get = sel => doc.body.querySelector(sel);
  assert.ok(doc.body.textContent.includes(frase), doc.body.textContent);
  assert.equal(get('.notice').textContent,state === 'review' ? 'Controllo restituito · in pausa' : 'Controlli tu · TALOS non guarda');
  assert.equal(get('.target'),null);
  assert.equal(get('.pointer'),null);
  assert.ok(get('[data-a="stop"]'));
  if (state === 'review') {
    assert.equal(get('h3').textContent,'Ho riletto la finestra');
    assert.equal(get(n === 7 ? '[data-a="take"]' : '[data-a="mouse"]').textContent,'Torno io');
    assert.equal(get(n === 7 ? '[data-a="resumeHandoff"]' : '[data-a="work"]').textContent,'Riprendi da qui');
    assert.ok(get('.hud.expanded') && get('.item') && get('.shade'));
  } else {
    assert.equal(get('[data-a="return"]').textContent,'Restituisci a TALOS');
    assert.ok(get('.handoff'));
    assert.equal(get('[data-a="resumeHandoff"]'),null);
    if (n === 16) assert.ok(get('.what').textContent.includes('Pausa automatica · aspetto te'));
    else assert.ok(get('.compose'));
  }
  for (const path of doc.body.querySelectorAll('path')) assert.ok(fonte.includes(path.getAttribute('d')));
});
test('CU-HAND-05 · errore finestra, inglese, recupero da istantanea e vecchia revisione',async () => {
  impostaLingua('en');
  const doc = documento(), win = {};
  doc.documentElement = doc.createElement('html');
  montaBarra(doc,win);
  const mostra = s => win.talosHud({ tipo: 'cu-hud', stato: s });
  assert.equal(mostra({ ...stato, error: 'window' }),true);
  assert.match(doc.body.textContent,/authorized window/i);
  assert.equal(mostra({ ...review, review: null }),false);
  assert.equal(mostra(review),true);
  assert.equal(mostra(stato),false);
  assert.match(doc.body.textContent,/Resume from here/);
  assert.equal(mostra({ ...stato, revision: 3, reason: 'inatteso' }),false);
  const segno = segnoHud({ document: doc, lingua: 'en', schermo: { fx: 0, fy: 0, fw: 800, fh: 480, scala: 1 },
    stato: { ...stato, finestra: { x: 0, y: 0, w: 800, h: 480 } } });
  assert.match(segno.textContent,/You're in control/);
  assert.equal(segno.querySelector('.privacy'),null,'sul PC il programma resta visibile');
});
test('CU-HAND-10 · tasto Esc durante un comando, Torno io e ripresa distinti, testo non inviato', async () => {
  impostaLingua('it');
  const doc = documento(), azioni = [], p = Promise.withResolvers();
  const { nodo, aggiorna } = creaBarraSupervisione({ document: doc, stato, alAzione: a => { azioni.push(a); if (a === 'resumeHandoff') return p.promise; } });
  const get = a => nodo.querySelector('[data-a="'+a+'"]');
  doc.body.append(nodo);
  const campo = nodo.querySelector('input');
  campo.value = 'dati privati';
  campo.dispatchEvent(Object.assign(new Event('keydown'),{ key:'Enter' }));
  assert.deepEqual(azioni,[]);
  clic(get('return'));
  await turno();
  aggiorna(review);
  clic(get('take'));
  await turno();
  clic(get('resumeHandoff'));
  nodo.dispatchEvent(Object.assign(new Event('keydown'),{ key: 'Escape' }));
  assert.deepEqual(azioni,['return','take','resumeHandoff','stop']);
  p.resolve();
  await turno();
  assert.doesNotMatch(nodo.textContent,/dati privati/);
});

test('CU-HAND-01c · controlli delle scene 07 e 16 e bozza privata confinata alla barra',async () => {
  impostaLingua('it');
  const doc = documento(), azioni = [];
  const { nodo, aggiorna } = creaBarraSupervisione({ document: doc, stato, alAzione: a => azioni.push(a) });
  doc.body.append(nodo);
  const campo = nodo.querySelector('input');
  assert.ok(!campo.disabled);
  campo.value = 'Aspetta che finisca';
  clic(nodo.querySelector('[data-a="submit"]'));
  await turno();
  assert.deepEqual(azioni,[]);
  assert.equal(campo.value,'Aspetta che finisca');
  assert.match(nodo.textContent,/bozza/i);
  aggiorna({ ...review, reason: 'mouse' });
  clic(nodo.querySelector('[data-a="mouse"]'));
  await turno();
  clic(nodo.querySelector('[data-a="work"]'));
  assert.deepEqual(azioni,['take','resumeHandoff']);
});

test('CU-HAND-03c · Invio nella barra, risposta rapida e rilascio solo a tasto sollevato',async () => {
  const doc = documento(), aperte = [];
  doc.documentElement = doc.createElement('html');
  const win = { open: url => aperte.push(url), crypto: { randomUUID: () => 'p' },
    fetch: async () => ({ ok: true, json: () => ({ data: { status: 'applied', commandId: 'p' } }) }) };
  montaBarra(doc,win);
  assert.ok(win.talosHud({ tipo: 'cu-hud', stato: review }));
  const btn = doc.body.querySelector('[data-a="resumeHandoff"]');
  btn.focus();
  doc.dispatchEvent(Object.assign(new Event('keydown'),{ key:'Enter' }));
  clic(btn);
  await turno();
  assert.deepEqual(aperte,[],'un keyup dopo il blur arriverebbe al programma sottostante');
  doc.dispatchEvent(Object.assign(new Event('keyup'),{ key:'Enter' }));
  assert.deepEqual(aperte,['talos-bolla:rilascia']);
});

test('CU-HAND-06f · costo nullo di un modello remoto non significa elaborazione sul PC',() => {
  impostaLingua('it');
  const { nodo } = creaBarraSupervisione({ document: documento(), stato: { ...review, reason: 'mouse', modelCost: 0, currency: 'USD' } });
  assert.doesNotMatch(nodo.textContent,/Sul PC/);
  assert.match(nodo.textContent,/0,00 USD/);
});
