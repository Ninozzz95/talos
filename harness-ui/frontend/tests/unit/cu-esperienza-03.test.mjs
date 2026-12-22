import test from 'node:test';
import assert from 'node:assert/strict';
import { Script, createContext } from 'node:vm';
import { documento, clic } from './aiuto-dom-blocchi.mjs';
import { leggiFonti } from '../cu/riferimenti.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { readFile } from 'node:fs/promises';

const modulo = () => import('../../src/components/computer-use/barra-supervisione.js');
const segno = () => import('../../src/components/computer-use/segno.js');
const turno = () => new Promise(resolve => setImmediate(resolve));
const dati = { version: 1, sessionId: 's', runId: 'r', toolCallId: 't', revision: 1, phase: 'active',
  app: 'chrome', step: 4, totalSteps: 7, elapsedMs: 38000, origin: 'example.org', modelCost: null };
const banco = async (alAzione, lingua = 'it') => {
  const { creaBarraSupervisione } = await modulo();
  impostaLingua(lingua);
  const doc = documento();
  const hud = creaBarraSupervisione({ document: doc, stato: dati, alAzione });
  doc.body.append(hud.nodo);
  return { ...hud, doc, get: k => hud.nodo.querySelector('[data-a="' + k + '"]') };
};
for (const [i, state] of ['default','high','steps','paused','draft'].entries()) {
  test('CU-HUD-0' + (i+1) + ' · scena 03 A, DOM e SVG dal bozzetto verificato · ' + state, async () => {
    const { A } = await leggiFonti();
    const { montaP03, casiP03 } = await import('../cu/03.spec.mjs');
    impostaLingua('it');
    const doc = documento();
    const c = casiP03().find(x => x.state === state && x.width === 1280);
    const html = new Script(A.split('<script>')[1].split('</script>')[0] +
      '\n;go(2);Object.assign(state, fixture);live()');
    const el = () => ({ dataset: {}, addEventListener() {}, focus() {}, querySelector: () => null });
    const ctx = createContext({ document: { documentElement: el(), querySelector: el, addEventListener() {} },
      matchMedia: () => ({ matches: false }), setTimeout() {}, clearTimeout() {},
      fixture: state === 'draft' ? { draft: c.actions[0].value } : { [state]: true } });
    const ref = html.runInContext(ctx, { timeout: 1000 });
    await montaP03(c, doc.body, doc);
    const words = s => s.replaceAll('&nbsp;', ' ').replace(/\s+/gu,' ').trim();
    for (const [sel,source] of [['.hud',ref.match(/<section aria-label="Barra di supervisione"[\s\S]+?<\/section>/u)[0]],
      ['.notice',ref.match(/<div class="notice[^>]*>[\s\S]+?<\/div>/u)[0]]]) {
      const actual = doc.body.querySelector(sel);
      const flatten = n => [n,...n.children.flatMap(flatten)];
      const tree = flatten(actual);
      const tags = [...source.matchAll(/<([a-z]+)\b([^>]*)>/gu)];
      assert.equal(words(actual.textContent), words(source.replace(/>\s+</gu,'><').replace(/<[^>]*>/gu,'')), sel);
      assert.deepEqual(tree.map(n => n.tagName.toLowerCase()), tags.map(t => t[1]));
      for (const [k,m] of tags.entries()) for (const [,a,v] of m[2].matchAll(/([\w-]+)="([^"]*)"/gu)) {
        const node = tree[k];
        if (a === 'style') assert.equal(v, node.style.stroke ? 'stroke:' + node.style.stroke : 'stroke-width:' + node.style.strokeWidth);
        else if (a === 'value') assert.equal(node.value,v);
        else assert.equal(words(node.getAttribute(a) ?? ''),words(v), k+' '+a);
      }
    }
    assert.equal(Boolean(doc.body.querySelector('.screen.halo')),state !== 'paused');
    assert.equal(Boolean(doc.body.querySelector('.pointer')),state !== 'paused');
    if (state !== 'paused') assert.equal(doc.body.querySelector('.pointer path').getAttribute('fill'),'#dfa442');
  });
}
test('CU-HUD-05b · nessuna bozza in rete, solo Invio non IME o click, errore e retry', async () => {
  const azioni = [];
  let fallisce = true;
  const b = await banco(async (...args) => { azioni.push(args); if (fallisce) throw Error(); });
  const input = b.nodo.querySelector('input');
  input.value = 'Solo standard';
  input.dispatchEvent(new Event('input'));
  const invio = extra => input.dispatchEvent(Object.assign(new Event('keydown',{ cancelable: true }), { key: 'Enter', ...extra }));
  invio({ isComposing: true }); invio({ repeat: true });
  b.aggiorna({ ...dati, elapsedMs: 40000 });
  assert.equal(input, b.nodo.querySelector('input'));
  assert.equal(input.value,'Solo standard');
  assert.equal(azioni.length,0);
  invio({}); invio({});
  await turno();
  assert.equal(input.value,'Solo standard');
  assert.ok(b.nodo.querySelector('[role="alert"]'));
  fallisce = false;
  clic(b.get('submit'));
  await turno();
  assert.deepEqual(azioni, [['submit',{ text: 'Solo standard' }],['submit',{ text: 'Solo standard' }]]);
  assert.equal(input.value,'');
  input.value = ' '.repeat(5);
  clic(b.get('submit'));
  assert.equal(azioni.length,2);
});
test('CU-HUD-04c · pulsanti, Escape, costo ignoto e ripresa EN', async () => {
  const actions = [];
  const b = await banco((a,v) => actions.push([a,v]),'en');
  assert.match(b.nodo.textContent,/cost unavailable/i);
  const input = b.nodo.querySelector('input');
  input.value = 'private';
  for (const k of ['move','steps','pause']) { clic(b.get(k)); await turno(); }
  b.aggiorna({ ...dati, phase: 'paused', revision: 2 });
  assert.match(b.get('pause').textContent,/Resume/u);
  for (const k of ['pause','take','stop']) { clic(b.get(k)); await turno(); }
  b.nodo.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.deepEqual(actions.map(v => v[0]), ['move','steps','pause','resume','take','stop','stop']);
  assert.ok(!JSON.stringify(actions).includes('private'));
  impostaLingua('it');
});
test('CU-HUD-06b · larghezza area di lavoro, CSS del bozzetto', async () => {
  const b = await banco();
  b.aggiorna({ ...dati, stretta: true, bassa: false });
  assert.ok(b.nodo.classList.contains('stretta'));
  b.aggiorna({ ...dati, stretta: false });
  assert.ok(!b.nodo.classList.contains('stretta'));
  const css = await readFile(new URL('../../src/styles/cu-approvato.css',import.meta.url),'utf8');
  assert.match(css,/inset 0 0 0 2px #d19b46c4,inset 0 0 15px 2px #e6a54338/u);
  assert.match(css,/\.hudFoot .btn\{flex:auto;min-height:41px;padding:7px 10px\}/u);
});
test('CU-HUD-11b · ritaglio sui tre monitor a 100/150/200%, punto unico e moto ridotto', async () => {
  const { intersezioneLocale, segnoHud } = await segno();
  const monitor = [ { fx: -1920, fy: -200, fw: 1920, fh: 1800, scala: 2 },
    { fx: 0, fy: 0, fw: 1920, fh: 1080, scala: 1.5 }, { fx: 1920, fy: 0, fw: 1600, fh: 900, scala: 1 } ];
  const finestra = { x: -180, y: 30, w: 2400, h: 300 };
  assert.deepEqual(monitor.map(m => intersezioneLocale(finestra,m)),[
    { x: 870, y: 115, w: 90, h: 150 }, { x: 0, y: 20, w: 1280, h: 200 }, { x: 0, y: 30, w: 300, h: 300 }]);
  assert.equal(intersezioneLocale({ ...finestra, w: 180 },monitor[1]),null);
  const nodi = monitor.map(schermo => segnoHud({ document: documento(), schermo, ridotto: true,
    stato: { ...dati, finestra, punto: { x: 1920, y: 60 }, displayId: 2 } }));
  assert.deepEqual(nodi.map(n => n.querySelectorAll('.pointer').length),[0,0,1]);
  assert.equal(nodi[2].querySelector('.pointer').style.left,'-4px');
  assert.equal(nodi[2].querySelector('.pointer').style.top,'58px');
});

test('CU-HUD-18 · nuovo testo durante una risposta lenta, la bozza conserva il fuoco', async () => {
  const { montaBarra } = await modulo();
  const doc = documento();
  doc.documentElement = doc.createElement('html');
  const attesa = Promise.withResolvers(), aperte = [];
  const win = { open: u => aperte.push(u), crypto: { randomUUID: () => 'id' }, fetch: () => attesa.promise };
  montaBarra(doc,win);
  assert.ok(win.talosHud({ tipo: 'cu-hud', stato: { ...dati, modelCost: 0.03, currency: 'USD' } }));
  const campo = doc.body.querySelector('input');
  campo.value = 'primo testo';
  campo.focus();
  campo.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
  campo.value = 'nuova bozza';
  attesa.resolve({ ok: true, json: () => ({ data: { status: 'applied', commandId: 'id' } }) });
  await turno();
  assert.equal(campo.value,'nuova bozza');
  assert.deepEqual(aperte,[]);
  assert.match(doc.body.textContent,/0,03 USD/);
});

test('CU-HUD-21 · la scheda visibile del negozio di prova contiene il cursore, origine locale', async () => {
  const { montaP03 } = await import('../cu/03.spec.mjs');
  const doc = documento();
  await montaP03({ width: 1280, height: 800, target: [630,455,850,535], cursor: [780,510] }, doc.body, doc);
  const target = doc.body.querySelector('.target');
  assert.match(target.textContent,/Rapida8,90 €Domani, 15 dicTALOS/);
  assert.equal(target.querySelector('.pointer').style.left,'150px');
  assert.equal(target.querySelector('.pointer').style.top,'55px');
  const { segnoHud } = await segno();
  const live = segnoHud({ document: doc, schermo: { fx: 0, fy: 0, fw: 1280, fh: 800, scala: 1 },
    stato: { ...dati, finestra: { x: 100, y: 80, w: 800, h: 540 }, bersaglio: { x: 630, y: 455, w: 220, h: 80 },
      punto: { x: 784, y: 512 } } });
  assert.equal(live.querySelector('.target').textContent,'TALOS');
  assert.equal(live.querySelector('.target .pointer').style.left,'150px');
});
test('CU-HUD-22 · passi della scena inglese', async () => {
  const { montaP03 } = await import('../cu/03.spec.mjs');
  const doc = documento();
  await montaP03({ width: 390, height: 844, state: 'steps', english: true }, doc.body, doc);
  impostaLingua('it');
  assert.match(doc.body.querySelector('.timeline').textContent,/Three models compared/);
});
test('CU-HUD-07b · barra espansa con contenuto locale e comandi protetti', async () => {
  const azioni = [];
  const b = await banco((a, payload) => azioni.push([a, payload]));
  const campo = b.nodo.querySelector('input');
  campo.value = 'bozza';
  const pannello = b.doc.createElement('article');
  b.aggiorna({ ...dati, phase: 'paused', espansa: true },pannello);
  assert.equal(b.nodo.querySelector('.body').children[0] === pannello,true);
  assert.ok(!b.nodo.querySelector('.meter') && !b.get('move') && !b.get('pause'));
  assert.ok(b.get('stop'));
  assert.match(b.nodo.textContent,/In pausa · comandi protetti/);
  clic(b.get('mic'));
  await turno();
  assert.deepEqual(azioni, [], 'il microfono non invia comandi');
  assert.equal(b.nodo.querySelector('[role="alert"]')?.textContent, 'Microfono non disponibile');
  assert.equal(campo.value, 'bozza');
  b.aggiorna(dati);
  assert.ok(b.nodo.querySelector('.meter') && b.get('pause') && b.get('move'));
  assert.equal(b.nodo.querySelector('input').value,'bozza');
  clic(b.get('move'));
  await turno();
  assert.deepEqual(azioni, [['move', {}]]);
});
test('CU-HUD-23 · attesa di Stop immediata, riprova dopo un errore', async () => {
  const risposta = Promise.withResolvers();
  let inviati = 0;
  const b = await banco(() => { inviati++; return risposta.promise; });
  clic(b.get('stop'));
  b.aggiorna({ ...dati, step: 5 });
  clic(b.get('stop'));
  assert.equal(inviati,1);
  assert.match(b.nodo.querySelector('[role="status"]').textContent,/Attendo la conferma/);
  risposta.reject(Error());
  await turno();
  assert.ok(b.nodo.querySelector('[role="alert"]'));
  assert.ok(!b.nodo.querySelector('[role="status"]'));
  clic(b.get('stop'));
  await turno();
  assert.equal(inviati,2);
});
