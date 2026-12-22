import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { documento, clic } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import computer from '../../src/i18n/testi/computer.js';
import { leggiFonti } from '../cu/riferimenti.mjs';

const banco = () => import('../cu/02.spec.mjs');

test('CU-SET-UI-04 · elementi, ordine, testi e attributi dal sorgente originale verificato', async () => {
  const { Script, createContext } = await import('node:vm');
  const { A } = await leggiFonti();
  const script = new Script(A.split('<script>')[1].split('</script>')[0] + '\n;globalThis.goTo = go;');
  const { casiP02 } = await banco();
  for (const c of casiP02().filter(x => x.width === 1280 && x.theme === 'light')) {
    const nodes = {}, events = {};
    const el = key => nodes[key] ??= { dataset: {}, innerHTML: '', focus() {}, addEventListener() {},
      id: key.slice(1), matches: s => s === key, closest: () => null, querySelector: () => null };
    const ctx = createContext({ document: { documentElement: el('html'), querySelector: el, addEventListener(k,f) { events[k] = f; } },
      matchMedia: () => ({ matches: false }), setTimeout() {}, clearTimeout() {} });
    script.runInContext(ctx, { timeout: 1000 });
    ctx.goTo(c.start - 1);
    for (const step of c.actions) {
      if (step.selector) {
        const target = el(step.selector);
        target.value = step.value;
        events[step.event]({ target });
      } else {
        const target = { dataset: { a: step.action ?? step }, closest: s => s === '[inert]' ? null : target };
        events.click({ target });
      }
    }
    const root = await monta(c.n, c.state);
    const atteso = el('#stage').innerHTML.replace(/<button[^>]*data-a="allChecks"[\s\S]*?<\/button>/gu,'');
    const words = s => s.replaceAll('&nbsp;', ' ').replace(/\s+/gu,' ').trim();
    const actual = root.querySelector('.app');
    const flatten = n => [n, ...n.children.flatMap(flatten)];
    const tree = flatten(actual);
    const ref = [...atteso.matchAll(/<([a-z]+[0-9]?)\b([^>]*)>/gu)];
    const label = c.n + '/' + c.state;
    assert.equal(words(actual.textContent), words(atteso.replace(/>\s+</gu,'><').replace(/<[^>]*>/gu,'')), label);
    assert.deepEqual(tree.map(n => n.tagName.toLowerCase()), ref.map(m => m[1]), label);
    for (const [i,m] of ref.entries()) {
      for (const [,k,v] of m[2].matchAll(/([\w-]+)="([^"]*)"/gu)) {
        if (k === 'style') {
          assert.equal('stroke:' + tree[i].style.stroke, v, label + ' icona');
          continue;
        }
        assert.equal(tree[i].getAttribute(k)?.trim(), v.trim(), label + ' ' + k + ' ' + i);
      }
    }
    if (c.n === 2) assert.equal(actual.querySelector('select').value,el('#scope').value);
  }
});
const turno = () => new Promise(resolve => setImmediate(resolve));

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
test('CU-SET-UI-05 · interruttore reale, errore di rete, scheda precedente ripristinata a OFF', async () => {
  const { montaEsperienza } = await import('../../src/components/computer-use/esperienza.js');
  const doc = pc(), scheda = doc.createElement('section'), riga = doc.createElement('div');
  doc.body.append(scheda); scheda.append(riga);
  let active = true;
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push([url, opts.body]);
    if (url.endsWith('settings')) throw Error('offline');
    return { ok: true, json: async () => ({ data: url.endsWith('experience') ? { active, device: 'PC' } : { acceso: false } }) };
  };
  const exp = montaEsperienza({ documento: doc, fetchFn });
  await exp.aggiorna({ scheda, riga });
  assert.equal(riga.hidden, true);
  clic(scheda.querySelector('[data-cu-centro]'));
  await turno();
  clic(doc.querySelector('.switch'));
  await turno();
  assert.equal(calls.find(([u]) => u.endsWith('/settings'))[1], '{"acceso":true}');
  assert.equal(doc.querySelector('.switch').getAttribute('aria-checked'),'false');
  assert.match(doc.querySelector('[role="alert"]').textContent,/Riprova/u);
  active = false;
  await exp.aggiorna({ scheda, riga });
  assert.equal(riga.hidden, false);
  assert.equal(doc.querySelector('dialog'), null);
});
test('CU-SET-UI-09 · errore temporaneo nella scheda dei permessi, riprova e revoca da spento', async () => {
  const { montaEsperienza } = await import('../../src/components/computer-use/esperienza.js');
  const doc = pc(), scheda = doc.createElement('section'), riga = doc.createElement('div');
  doc.body.append(scheda); scheda.append(riga);
  let richieste = 0, revoca = null;
  const fetchFn = async (url, opts) => {
    let data = { active: true, device: 'PC', acceso: false };
    if (url.endsWith('remembered-places')) {
      if (++richieste === 1) throw Error('offline');
      data = { grants: [{ id: 'a', scope: 'chrome', kind: 'app', rights: ['read'], revokedAt: revoca && '2026-12-14' }] };
    }
    if (url.endsWith('/remove')) revoca = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ data }) };
  };
  const exp = montaEsperienza({ documento: doc, fetchFn });
  await exp.aggiorna({ scheda, riga });
  clic(scheda.querySelector('[data-cu-centro]'));
  await turno();
  clic(doc.querySelector('[data-a="tab1"]'));
  await turno();
  assert.match(doc.querySelector('[role="alert"]').textContent,/Riprova/u);
  clic(doc.querySelector('[data-a="tab1"]'));
  await turno();
  assert.equal(richieste,2);
  clic(doc.querySelector('[data-a="revoke0"]'));
  await turno();
  assert.deepEqual(revoca,{ id: 'a' });
  assert.equal(doc.querySelector('[data-a="revoke0"]'),null);
  assert.match(doc.querySelector('#alert').textContent,/Google Chrome/u);
});
test('CU-CONSENT-UI-06 · stessa domanda al reload, cambio durata senza invio, distruzione e ricevuta', async () => {
  const { collegaConsenso } = await import('../../src/components/computer-use/esperienza.js');
  const doc = pc(), card = doc.createElement('section');
  doc.body.append(card);
  const question = { sessionId: 's', requestId: 'r', questions: [{ id: 'computer_use' }] };
  const comandi = [];
  const snapshot = { version: 1, sessionId: 's', requestId: 'r', runId: 'g', toolCallId: 't', revision: 3, phase: 'consent',
    card: { testo: '<b>test</b>', app: ['chrome'], domini: ['example.org'], model: { provider: 'OpenRouter', local: false },
      remember: true, blocked: false } };
  const fetchFn = async (url, opts) => {
    if (opts.body) comandi.push(JSON.parse(opts.body));
    return { ok: true, json: async () => ({ data: url.includes('supervision') ? snapshot : { device: 'PC', active: true } }) };
  };
  const collega = () => collegaConsenso({ card, question, fetchFn });
  const a = collega();
  await turno();
  assert.equal(doc.querySelector('.bubble').textContent,'<b>test</b>');
  assert.equal(doc.querySelector('.bubble b'),null);
  const select = doc.querySelector('#scope');
  select.value = 'remember';
  select.dispatchEvent(new Event('change'));
  a.distruggi();
  const b = collega();
  await turno();
  assert.equal(doc.querySelector('#scope').value,'remember');
  assert.equal(comandi.length,0);
  clic(doc.querySelector('[data-a="launch"]'));
  await turno();
  assert.equal(comandi[0].action,'remember');
  assert.equal(comandi[0].expectedRevision,3);
  assert.equal(comandi[0].payload.requestId,'r');
  b.risolta();
  assert.equal(card.hidden,false);
  assert.equal(doc.querySelector('dialog'),null);
  snapshot.requestId = 'altra';
  const c = collega();
  await turno();
  assert.equal(doc.querySelector('#scope'),null);
  c.distruggi();
});
test('CU-CONSENT-UI-07 · Escape equivale ad Annulla, una volta sola', async () => {
  const { collegaConsenso } = await import('../../src/components/computer-use/esperienza.js');
  const doc = pc(), card = doc.createElement('section'), azioni = [];
  doc.body.append(card);
  const question = { sessionId: 's', requestId: 'r', questions: [{ id: 'computer_use' }] };
  const snapshot = { version: 1, sessionId: 's', requestId: 'r', runId: 'g', toolCallId: 't', revision: 3, phase: 'consent',
    card: { testo: 'apri Chrome', app: ['chrome'], domini: [], blocked: true } };
  const collegamento = collegaConsenso({ card, question, fetchFn: async (url, opts) => {
    if (opts.body) azioni.push(JSON.parse(opts.body).action);
    return { ok: true, json: async () => ({ data: url.includes('supervision') ? snapshot : { device: 'PC', active: true } }) };
  } });
  await turno();
  const d = doc.querySelector('dialog');
  for (let i = 0; i < 2; i++) {
    const e = new Event('cancel', { cancelable: true });
    d.dispatchEvent(e);
    assert.equal(e.defaultPrevented, true);
  }
  await turno();
  assert.deepEqual(azioni, ['cancel']);
  collegamento.risolta();
});
async function monta(n, state = 'default', alAzione = () => {}) {
  const { montaP02 } = await banco();
  const doc = documento();
  await montaP02({ n, state }, doc.body, doc, alAzione);
  return doc.body;
}

test('CU-SET-UI-01 · 72 combinazioni del banco P01, tre fonti immutate e testi reali', async () => {
  const { casiP02 } = await banco();
  const { A } = await leggiFonti({ originali: process.env.CU_ORIGINALI === '1' });
  assert.equal(casiP02().length, 72);
  for (const { n, state } of casiP02()) {
    const root = await monta(n, state);
    assert.ok(root.querySelector('[data-cu-approved]'));
    assert.equal(root.querySelectorAll('.item').length, n === 2 ? 2 :
      ['external','revoked-off','refused','remembered'].includes(state) ? state === 'remembered' ? 5 : 4 : 3);
    for (const b of root.querySelectorAll('button')) {
      assert.ok(!b.textContent.includes('Simula'));
      assert.ok(!b.textContent || A.includes(b.textContent), b.textContent);
    }
    assert.ok(!root.textContent.includes('computer.'));
  }
});
test('CU-SET-UI-02 · spento, singolo controllo mancante, destinazione e avviso', async () => {
  const off = await monta(1);
  assert.match(off.textContent, /Spento di serie/);
  assert.equal(off.querySelector('.switch').getAttribute('aria-checked'), 'false');
  assert.match((await monta(1, 'failures')).textContent, /Mancano 3 controlli/);
  assert.match((await monta(1, 'partial')).textContent, /Mancano 2 controlli/);
  for (const k of ['missing-vision','missing-stop','missing-helper']) assert.match((await monta(1, k)).textContent, /Manca un controllo/);
  assert.match((await monta(1, 'ready')).textContent, /Pronto su questo PC/);
  assert.match((await monta(1, 'cloud')).textContent, /OpenRouter · le immagini/);
  assert.match((await monta(1, 'local')).textContent, /Ollama · modello con visione sul PC/);
  assert.match((await monta(1, 'external')).textContent, /accesso a Download/);
  assert.match((await monta(1, 'revoked-off')).textContent, /Revocato · servirà un nuovo consenso/);
  assert.match((await monta(1, 'refused')).textContent, /Nessun nuovo accesso consentito/);
});
test('CU-CONSENT-UI-01 · selezione, invio esplicito, annulla e blocco', async () => {
  const azioni = [];
  const root = await monta(2, 'default', a => azioni.push(a));
  assert.match(root.textContent, /Posso usare Chrome\?/);
  assert.equal(root.querySelector('.num').textContent, '50,00 €');
  const select = root.querySelector('select');
  assert.equal(select.getAttribute('id'), 'scope');
  assert.equal(select.value, 'once');
  select.value = 'remember';
  select.dispatchEvent(new Event('change'));
  assert.deepEqual(azioni, []);
  clic(root.querySelector('[data-a="launch"]'));
  clic(root.querySelector('[data-a="launch"]'));
  await turno();
  assert.deepEqual(azioni, ['remember']);
  const b = await monta(2, 'blocked', a => azioni.push(a));
  assert.equal(b.querySelector('[data-a="launch"]'), null);
  assert.match(b.textContent, /Completa la preparazione/);
  clic(b.querySelector('[data-a="cancel"]'));
  assert.deepEqual(azioni, ['remember', 'cancel']);
});
test('CU-SET-UI-08 · il banco carica il foglio reale, il font del bozzetto resta di sistema', async () => {
  const leggi = path => readFile(new URL(path, import.meta.url), 'utf8');
  assert.match(await leggi('../cu/02.spec.mjs'), /href="https:\/\/cu\.invalid\/src\/styles\/main\.css"/u);
  assert.match(await leggi('../../src/styles/main.css'), /@import '.\/cu-approvato\.css'/u);
  const css = await leggi('../../src/styles/cu-approvato.css');
  assert.match(css, /src:local\('Instrument Sans'\)/u);
  assert.match(css, /--ui:'CU Instrument Sans','Segoe UI',system-ui,sans-serif/u);
  assert.match(css, /text-wrap:wrap/u);
});
test('CU-SET-UI-03 · traduzioni, font, cascata e riferimenti esatti', async () => {
  for (const key of ['setup.off','setup.ready','setup.checks','setup.vision','setup.helper','setup.brake','grant.revoke','grant.external','consent.scope','consent.launch']) {
    assert.ok(computer.it[key] && computer.en[key], key);
  }
  impostaLingua('en');
  try { assert.match((await monta(2)).textContent, /Allow and start/); }
  finally { impostaLingua('it'); }
  const css = await readFile(new URL('../../src/styles/cu-approvato.css', import.meta.url), 'utf8');
  for (const s of ['[data-cu-approved]', '215px', '178px', 'max-width:820px', 'max-width:600px', 'prefers-reduced-motion', '1.18fr 1fr']) assert.ok(css.includes(s), s);
});
