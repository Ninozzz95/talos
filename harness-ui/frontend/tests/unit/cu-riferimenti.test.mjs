import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { documento } from './aiuto-dom-blocchi.mjs';

const manifest = () => import('../cu/manifest.mjs');
const riferimenti = () => import('../cu/riferimenti.mjs');
const confronto = () => import('../cu/confronto.mjs');
const caso = async (n = 3, state = 'default') => {
  const { matrice } = await manifest();
  const c = matrice().find(x => x.n === n && x.state === state);
  assert.ok(c, `scena ${n} / ${state}`);
  return c;
};

test('CU-REF-01 · i tre originali sono byte vincolati, anche fuori da Downloads', async () => {
  const { FONTI, SCELTE } = await manifest();
  const { verificaFonte, leggiFonti, verificaPin, sha256 } = await riferimenti();
  const html = await leggiFonti({ originali: process.env.CU_ORIGINALI === '1' });
  assert.equal(SCELTE.windows.length, 11);
  const attesi = {
    A: '4b4120e0fd6a4164dbf9413064a4418d0da276872ca50ea460da6842c5ebcdd5',
    B: 'a380becc4c2034fcb16820aa1e146540e945f3abfc4a4a5b98d95542f8d29fd1',
    W: '89cd3642725b3a8ae55910582f2e092aad33afdd11b31c5101ffcbc4bbb6f34f',
  };
  for (const [k, atteso] of Object.entries(attesi)) {
    assert.equal(FONTI[k].path, homedir().replaceAll('\\', '/') + '/Downloads/TALOS/giudice/bozzetti/' + FONTI[k].file);
    assert.equal(FONTI[k].originale, k === 'B' ? '47a9c17117b23484edb61688cd5a14aea406c48974cd246daef96dcdcd43d100' : atteso);
    const bytes = Buffer.from(html[k]);
    assert.equal(sha256(bytes), atteso);
    bytes[bytes.length - 1] ^= 1;
    assert.throws(() => verificaFonte(k, bytes), /SHA-256/);
    assert.throws(() => verificaFonte(k, Buffer.from(html[k].replaceAll('\n', '\r\n'))), /SHA-256/);
  }
  await verificaPin();
  await assert.rejects(verificaPin('151.0.7922.35'), /Chromium/);
});

function letto(c) {
  return { scene: c.index, selected: String(c.index), current: ['go' + c.index], landmark: true,
    variants: c.source === 'A' ? ['A', 'A'] : ['A', 'A', 'A'], dark: c.theme === 'dark',
    theme: c.theme, mode: 'CSS1Compat' };
}

test('CU-REF-02 · 88 basi univoche, indici distinti, quattro combinazioni per stato e landmark obbligatorio', async () => {
  const { matrice, percorso } = await manifest();
  const { verificaScena } = await riferimenti();
  const all = matrice();
  const basi = all.filter(c => c.state === 'default');
  assert.equal(basi.length, 88);
  assert.equal(new Set(all.map(percorso)).size, all.length);
  const gruppi = Map.groupBy(all, c => [c.n, c.state].join('/'));
  for (const gruppo of gruppi.values()) {
    assert.deepEqual(gruppo.map(c => [c.width, c.height, c.theme].join('-')).sort(),
      ['1280-800-dark', '1280-800-light', '390-844-dark', '390-844-light']);
  }
  for (const c of basi) {
    assert.equal(c.source, c.n <= 11 ? 'A' : 'B');
    assert.equal(c.index, c.n <= 11 ? c.n - 1 : c.n);
    assert.ok(c.landmark);
    verificaScena(c, letto(c));
    for (const rotto of [{ scene: c.index + 1 }, { selected: '-1' }, { current: [] }, { landmark: false }, { mode: 'BackCompat' }]) {
      assert.throws(() => verificaScena(c, { ...letto(c), ...rotto }),
        { message: `Scena ${c.n}/${c.state} non riconosciuta, attesi indice ${c.index} e ${c.landmark}` });
    }
  }
  for (const n of [1, 11, 12, 22]) assert.ok(basi.some(c => c.n === n));
  assert.throws(() => percorso({ ...basi[0], state: '../x' }), { message: 'Caso P01 fuori manifesto' });
});

test('CU-REF-03 · tutte e cinque le scelte A, anche nelle scene senza selettore visibile', async () => {
  const { verificaScena } = await riferimenti();
  for (const n of [3, 5, 12, 13, 21]) {
    const c = await caso(n);
    const rotto = letto(c);
    rotto.variants[[3, 5, 12, 13, 21].indexOf(n) % (n < 12 ? 2 : 3)] = 'B';
    assert.throws(() => verificaScena(c, rotto), /variante/i);
  }
});

test('CU-REF-04 · anche un solo tema divergente fra selezione e documento ferma la cattura', async () => {
  const { verificaScena } = await riferimenti();
  for (const c of (await manifest()).matrice().filter(c => c.state === 'default')) {
    const l = letto(c);
    assert.throws(() => verificaScena(c, { ...l, dark: !l.dark }), /tema/i);
    assert.throws(() => verificaScena(c, { ...l, theme: l.dark ? 'light' : 'dark' }), /tema/i);
  }
});

test('CU-REF-05 · ogni giro ha il proprio contesto, rete negata e chiusura anche su errore', async () => {
  const { inContesto } = await riferimenti();
  const log = [];
  const c = await caso();
  const browser = { async newContext(options) {
    log.push('nuovo');
    assert.equal(options.locale, 'it-IT');
    assert.equal(options.timezoneId, 'Europe/Rome');
    assert.equal(options.deviceScaleFactor, 1);
    assert.equal(options.reducedMotion, 'reduce');
    assert.equal(options.serviceWorkers, 'block');
    assert.deepEqual(options.viewport, { width: c.width, height: c.height });
    assert.equal(options.colorScheme, c.theme);
    return {
      async route(_, fn) { await fn({ abort: () => log.push('http') }); },
      async routeWebSocket(_, fn) { await fn({ close: () => log.push('ws') }); },
      async newPage() {
        return { on() {}, evaluate: async () => {}, clock: {
          install: async () => log.push('install'),
          pauseAt: async t => log.push(new Date(t).toISOString().slice(0, 10)),
        } };
      },
      async close() { log.push('chiuso'); },
    };
  } };
  const pagine = new Set();
  for (let i = 0; i < 2; i++) {
    await assert.rejects(inContesto(browser, c, async page => {
      pagine.add(page);
      throw new Error('prova');
    }), /prova/);
  }
  assert.equal(pagine.size, 2);
  assert.deepEqual(log, Array(2).fill(['nuovo', 'http', 'ws', 'install', '2026-12-14', 'chiuso']).flat());
});

test('CU-REF-06 · gli avanzamenti sono espliciti e rispettano le tre soglie', async () => {
  const { applica } = await riferimenti();
  for (const [n, nome, attesi] of [[5, 'sent', [2400]], [5, 'stop-after', [2400, 700]], [11, 'paused', [1100]]]) {
    const c = await caso(n, nome);
    const passati = [];
    const pagina = { evaluate: async () => {}, clock: { runFor: async ms => passati.push(ms) } };
    for (const azione of c.actions) await applica(pagina, azione);
    assert.deepEqual(passati, attesi);
  }
});

function immagine(width = 100, height = 100) {
  const p = new PNG({ width, height });
  p.data.fill(255);
  for (let i = 0; i < width * height; i += 2) p.data[i * 4] = 0;
  return p;
}
async function campione(width = 100, height = 100) {
  const { identita } = await manifest();
  const png = PNG.sync.write(immagine(width, height));
  return { png, raw: png, geometry: {
    version: 1, fixture: { ...identita(await caso()), width, height }, viewport: [width, height, 1],
    fonts: ['Segoe UI'], scroll: [0, 0],
    columns: [2], aria: '- button "Ferma"', text: 'Ferma 51,90 €', halo: true, overflow: [],
    controls: [{ id: 'stop', disabled: false }, { id: 'approve', disabled: true, value: '51,90 €' }],
    regions: [{ name: 'stop', edges: [0, 0, 10, 10], critical: true, clipped: false },
      { name: 'cap', edges: [20, 20, 50, 50], critical: true, clipped: false }],
  } };
}

test('CU-REF-07 · il vuoto, la trasparenza e le dimensioni sbagliate falliscono anche a parità di byte', async () => {
  const { confronta } = await confronto();
  const a = await campione();
  for (const v of [0, 255]) {
    const p = immagine();
    p.data.fill(v);
    const rotto = { ...a, png: PNG.sync.write(p) };
    assert.equal(confronta(rotto, rotto).ok, false);
  }
  assert.equal(confronta(a, { ...a, png: PNG.sync.write(immagine(99)) }).ok, false);
});

test('CU-REF-08 · pixelmatch reale, confini inclusivi e danno locale sotto la soglia globale', async () => {
  const { confronta, verificaCoppia } = await confronto();
  const a = await campione();
  assert.ok(confronta(a, a).ok);
  for (const [offset, count, ok] of [[5000, 10, true], [5000, 11, false], [1, 1, false]]) {
    const p = immagine();
    for (let i = offset; i < offset + count; i++) p.data[i * 4 + 1] = 0;
    const b = { ...a, png: PNG.sync.write(p) };
    const r = confronta(a, b);
    assert.equal(r.global.changed, count);
    assert.equal(r.ok, ok);
    assert.equal(PNG.sync.read(r.diff).width, 100);
    assert.throws(() => verificaCoppia(a, b), { message: 'Catture indipendenti discordanti o vuote · png' });
    assert.throws(() => verificaCoppia(a, { ...a, raw: b.png }), { message: 'Catture indipendenti discordanti o vuote · raw' });
  }
});

test('CU-REF-08 · mutanti su copia, anche senza alcuna differenza nei pixel', async () => {
  const { confronta } = await confronto();
  const a = await campione();
  const mutanti = {
    stop: g => g.controls.shift(), autorizza: g => g.controls[1].disabled = false,
    totale: g => g.text = 'Ferma 42,90 €', valore: g => g.controls[1].value = '42,90 €',
    alone: g => g.halo = false, variante: g => g.fixture.variant = 'B',
    spostato: g => g.regions[0].edges[2] += 2, tagliato: g => g.regions[1].clipped = true,
    mancante: g => g.regions.pop(), ordine: g => g.controls.reverse(), colonne: g => g.columns[0]++,
    font: g => g.fonts = [], scroll: g => g.scroll[1]++, nome: g => g.aria = '- button "Vai"',
    hash: g => g.fixture.sha256 = '0', pin: g => g.fixture.browser = 'altro', stato: g => g.fixture.state = 'altro',
  };
  for (const [nome, muta] of Object.entries(mutanti)) {
    const geometry = structuredClone(a.geometry);
    muta(geometry);
    assert.equal(confronta(a, { ...a, geometry }).ok, false, nome);
  }
  const geometry = structuredClone(a.geometry);
  geometry.regions[0].edges[2]++;
  assert.ok(confronta(a, { ...a, geometry }).ok);
  geometry.overflow.push('stop');
  assert.equal(confronta(a, { ...a, geometry }, { english: true }).ok, false);
});

test('CU-REF-09 · congelamento doppio, rilettura protetta e tavola, senza avviare un browser', async () => {
  const { eseguiCaso, foglio } = await import('../cu/01.spec.mjs');
  const { percorso } = await manifest();
  const { opzioni } = await import('../cu/esegui.mjs');
  assert.throws(() => opzioni(['--freeze']), /browser/);
  assert.throws(() => opzioni(['--browser', '--freeze', '--product']), { message: '--freeze è riservato ai riferimenti' });
  const dir = new URL('../../artifacts/cu-approved/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await using tmp = await mkdtempDisposable(new URL('unit-', dir));
  const root = tmp.path;
  const c = await caso();
  const a = await campione(c.width, c.height);
  let n = 0;
  const capture = async () => { n++; return a; };
  const base = join(root, percorso(c));
  await assert.rejects(eseguiCaso(c, { root, capture }), /freeze/);
  await assert.rejects(eseguiCaso(c, { root, freeze: true, capture: async () => ++n === 1 ? a : { ...a, raw: Buffer.from('x') } }),
    { message: /Catture indipendenti discordanti o vuote · raw$/ });
  await assert.rejects(readFile(join(base, 'reference.png')), /ENOENT/);
  n = 0;
  const frozen = await eseguiCaso(c, { root, capture, freeze: true });
  assert.equal(n, 2);
  assert.ok(frozen.ok);
  const r = await eseguiCaso(c, { root, capture });
  assert.ok(r.ok);
  await foglio(root, [r]);
  assert.match(await readFile(join(root, 'index.html'), 'utf8'), /reference\.png.*actual\.png/s);
  for (const f of ['raw.png', 'diff.png', 'geometry.json', 'report.json']) assert.ok((await readFile(join(base, f))).length);
  const cambiato = PNG.sync.write(immagine(99));
  await writeFile(join(base, 'reference.png'), cambiato);
  await assert.rejects(eseguiCaso(c, { root, capture }), /SHA-256/);
  assert.deepEqual(await readFile(join(base, 'reference.png')), cambiato);
});

test('CU-REF-10 · la cassa del prodotto esercita il vero blocco oltre tetto nel DOM di prova', async () => {
  const { montaProdotto, supporta } = await import('../cu/scena-prodotto.mjs');
  const carte = await import('../../src/components/computer-use/carte.js');
  const bolla = await import('../../src/components/computer-use/bolla.js');
  for (const [state, disabled] of [['default', false], ['over-cap', true]]) {
    const c = await caso(5, state);
    const doc = documento();
    const finestra = Object.assign(new EventTarget(), { location: { origin: 'https://cu.invalid' } });
    assert.ok(supporta(c));
    const b = await montaProdotto(c, doc.body, { ...carte, ...bolla }, doc, finestra);
    try {
      const tasti = [...doc.body.querySelectorAll('button')];
      const autorizza = tasti.find(t => t.textContent.includes(disabled ? '51,90' : '42,90'));
      assert.ok(autorizza);
      assert.equal(autorizza.disabled, disabled);
      assert.ok(doc.body.querySelector('[data-ferma]'));
    } finally { b.chiudi(); }
  }
  assert.equal(supporta(await caso(22)), false);
});

// Si esercitano solo gli script immutabili verificati in CU-REF-01. Questa
// sonda controlla dati, eventi e timer, non attribuisce misure a un DOM finto.
test('CU-REF-11 · ogni ricetta raggiunge lo stato tramite i gestori originali e non forza state', async () => {
  const { Script, createContext } = await import('node:vm');
  const { matrice } = await manifest();
  const { leggiFonti } = await riferimenti();
  const html = await leggiFonti();
  const scripts = {};
  for (const k of ['A', 'B']) {
    scripts[k] = new Script(html[k].split('<script>')[1].split('</script>')[0] +
      '\n;globalThis.mock = { go, read: () => ({scene, state}) };');
  }
  for (const c of matrice().filter(c => c.theme === 'light' && c.width === 1280)) {
    const id = c.n + '/' + c.state;
    const elements = new Map(), events = {}, timers = new Map();
    const element = key => {
      if (!elements.has(key)) elements.set(key, { innerHTML: '', focus() {}, select() {}, addEventListener() {}, dataset: {},
        id: key.slice(1), matches: s => s === key, closest: () => null,
        querySelector(s) { return s === '[data-a="stop"]' ? this.innerHTML.includes(s.slice(1, -1)) : null; } });
      return elements.get(key);
    };
    const doc = { documentElement: element('html'), querySelector: element, addEventListener(k, fn) { events[k] = fn; } };
    let time = 0;
    const ctx = createContext({ document: doc, matchMedia: q => ({ matches: q.includes('reduce') }),
      setTimeout(fn, ms) { timers.set(fn, time + ms); return fn; }, clearTimeout(fn) { timers.delete(fn); } });
    scripts[c.source].runInContext(ctx, { timeout: 1000 });
    const index = n => c.source === 'A' ? n - 1 : n;
    ctx.mock.go(index(c.start));
    let n = c.start;
    const stage = element('#stage');
    for (const step of c.actions) {
      if (step.ms) {
        const end = time + step.ms;
        while (timers.size && Math.min(...timers.values()) <= end) {
          time = Math.min(...timers.values());
          const fn = [...timers.keys()].find(fn => timers.get(fn) === time);
          timers.delete(fn);
          fn();
        }
        time = end;
      } else if (step.event === 'Escape') {
        events.keydown({ key: 'Escape', target: stage, preventDefault() {} });
      } else if (step.selector) {
        if (step.event === 'click') assert.ok(stage.innerHTML.includes('<summary>'), id);
        else {
          const target = element(step.selector);
          assert.ok(stage.innerHTML.includes(step.selector[0] === '#' ? 'id="' + target.id + '"' : 'class="compose"'), id);
          target.value = step.value;
          events[step.event]({ target });
        }
      } else {
        const a = step.action ?? step;
        assert.ok((stage.innerHTML + element('#rail').innerHTML).includes('data-a="' + a + '"'), id + ' → ' + a);
        const target = { dataset: { a }, closest: s => s === '[inert]' ? null : target };
        events.click({ target });
      }
      n = step.to ?? n;
      assert.equal(ctx.mock.read().scene, index(n), id);
    }
    const { state } = ctx.mock.read();
    if (c.state === 'over-cap') assert.match(stage.innerHTML, /data-a="approve"[^>]*disabled[^>]*>Autorizza 51,90 €/);
    if (c.state === 'sent') assert.equal(state.phase, 'sent', id);
    if (c.n === 19 && c.state === 'sent-copy') assert.match(state.outcome.description, /Posta inviata/);
    if (c.state === 'before-dispatch') assert.equal(state.phase, 'approved');
    if (c.state === 'stop-after') assert.equal(state.stoppedAfter, true);
    if (c.state === 'stop-before') assert.equal(state.stoppedAfter, false);
    if (c.state === 'pause-pending') assert.equal(state.waiting, 'Pausa');
    if (c.state === 'paused') assert.equal(state.paused, true);
    if (c.n === 21 && /^\d+$/.test(c.state)) assert.ok(stage.innerHTML.includes('aria-valuenow="' + c.state + '"'), id);
    if (c.state === 'retained-draft') assert.ok(stage.innerHTML.includes('Bozza conservata · «Bozza»'));
  }
});

test('CU-REF-12 · manca un elemento essenziale o il prezzo non è bloccato già nel riferimento', async () => {
  const { verificaScena } = await riferimenti();
  const c = await caso(5, 'over-cap');
  const dati = { ...letto(c), receipt: { disabled: true, amount: '51,90 €', cap: '50,00 €' } };
  verificaScena(c, dati, true);
  for (const modifica of [{ disabled: false }, { amount: '42,90 €' }, { cap: '52,00 €' }]) {
    assert.throws(() => verificaScena(c, { ...dati, receipt: { ...dati.receipt, ...modifica } }, true), /scontrino/i);
  }
  assert.throws(() => verificaScena(c, letto(c), true), { message: 'Scontrino o tetto non conforme' });
});

test('CU-REF-13 · due tagli identici e stati ARIA invertiti in inglese non sono parità', async () => {
  const { confronta, verificaCoppia } = await confronto();
  const a = await campione();
  const rotto = { ...a, png: PNG.sync.write(immagine(99)) };
  assert.equal(confronta(rotto, rotto).ok, false);
  assert.throws(() => verificaCoppia(rotto, rotto), { message: 'Catture indipendenti discordanti o vuote · png' });
  const raw = { ...a, raw: rotto.png };
  assert.throws(() => verificaCoppia(raw, raw), { message: 'Catture indipendenti discordanti o vuote · raw' });
  a.geometry.controls[0].aria = ['true', 'true', null, null, null, '68', '68 su 100'];
  const b = { ...a, geometry: structuredClone(a.geometry) };
  b.geometry.language = 'en';
  b.geometry.text = 'Stop';
  b.geometry.controls[0].aria[6] = '68 of 100';
  assert.ok(confronta(a, b, { english: true }).ok);
  b.geometry.controls[0].aria[0] = 'false';
  assert.equal(confronta(a, b, { english: true }).ok, false);
});

test('CU-REF-14 · solo asset statici del prodotto, inclusi dizionari e font presenti nel checkout', async () => {
  const { risorsa } = await import('../cu/scena-prodotto.mjs');
  const prova = (url, method = 'GET') => risorsa({
    request: () => ({ url: () => url, method: () => method }), abort: () => false, fulfill: o => o.body.length > 0,
  });
  for (const path of ['i18n/pannello.en.js', 'styles/fonts/instrument-sans-latin-400-normal.woff2', 'components/computer-use/carte.js']) {
    assert.ok(await prova('https://cu.invalid/src/' + path));
  }
  for (const url of ['https://altro.invalid/src/i18n/en.js', 'https://cu.invalid/src/i18n/%2e%2e/test.js',
    'https://cu.invalid/src/i18n/../other.js', 'https://cu.invalid/src/styles/private.json']) assert.equal(await prova(url), false);
  assert.equal(await prova('https://cu.invalid/src/i18n/en.js', 'POST'), false);
});

test('CU-REF-15 · la semantica della barra non incorpora il negozio sullo sfondo', async () => {
  const { areaMisura } = await confronto();
  const doc = (...selettori) => ({ querySelector: s => selettori.includes(s) });
  for (const selector of ['#stage .screen .hud', '#stage .cu-bolla']) {
    assert.deepEqual(areaMisura(doc(selector, '#stage .browser')), { root: '#stage', content: selector });
  }
  const pane = '#stage .pane .scroll';
  assert.deepEqual(areaMisura(doc(pane)), { root: pane, content: pane });
});

test('CU-REF-16 · una ricetta troncata che resta sulla scena corretta deve fallire', async () => {
  const { verificaScena } = await riferimenti();
  for (const [n, nome, evidence] of [
    [11, 'reconnect', { synced: true, offline: false }],
    [12, 'second', { turn: 1, buyMark: true }],
    [12, 'wrong', { turn: 0, alert: '«Rapida» costa 5,00 € in più. Prova «Standard».' }],
  ]) {
    const c = await caso(n, nome);
    const senza = { ...letto(c), evidence: { turn: 0, offline: false, synced: false } };
    assert.throws(() => verificaScena(c, senza, true), /Stato/);
    verificaScena(c, { ...letto(c), evidence }, true);
  }
});

test('CU-REF-17 · modalità predefinita offline senza caricare un browser e filtri chiusi', async () => {
  const { esegui } = await import('../cu/esegui.mjs');
  const r = await esegui(['--package', '01']);
  assert.equal(r.mode, 'offline');
  assert.equal(r.defaults, 88);
  assert.equal(r.cases, 708);
  await assert.rejects(esegui(['--package', '02']), { message: 'Il banco accetta solo --package 01' });
  await assert.rejects(esegui(['--scene', '23']), { message: 'Scena fuori manifesto' });
  await assert.rejects(esegui(['--scene', '02', '--state', 'over-cap']), { message: 'Nessuna scena disponibile per la selezione' });
});

test('CU-REF-18 · impostazione, consenso e bolla con segno usano i componenti del worktree', async () => {
  const { montaProdotto } = await import('../cu/scena-prodotto.mjs');
  const modules = Object.assign({}, ...await Promise.all(['computer-use-impostazione', 'computer-use/carte',
    'computer-use/bolla', 'computer-use/segno'].map(s => import('../../src/components/' + s + '.js'))));
  for (const n of [1, 2, 3]) {
    const doc = documento();
    doc.getElementById = id => doc.body.querySelectorAll('div').find(el => el.id === id);
    const finestra = Object.assign(new EventTarget(), { location: { origin: 'https://cu.invalid' } });
    const handle = await montaProdotto({ ...await caso(n), target: [120, 180] }, doc.body, modules, doc, finestra);
    try {
      if (n === 1) assert.equal(doc.body.querySelector('input').checked, false);
      if (n === 2) assert.match(doc.body.querySelector('.cs').textContent, /sonora\.example/);
      if (n === 3) {
        assert.ok(doc.body.querySelector('.cursore'));
        assert.ok(doc.body.querySelector('.guarda'));
        assert.ok(doc.body.querySelector('[data-ferma]'));
      }
    } finally { handle?.chiudi(); }
  }
});

test('CU-REF-19 · due acquisizioni prive dello stesso controllo critico non diventano un riferimento', async () => {
  const { verificaCritici } = await riferimenti();
  const g = {
    controls: [{ id: 'stop' }, { id: 'cancel' }, { id: 'approve', disabled: true }],
    regions: ['notice', 'total', 'cap'].map(name => ({ name })),
  };
  const c = await caso(5, 'over-cap');
  verificaCritici(c, g);
  for (const key of ['controls', 'regions']) {
    for (let i = 0; i < g[key].length; i++) {
      const copy = structuredClone(g);
      const tolto = copy[key].splice(i, 1)[0];
      const atteso = key === 'controls' ? `Comando mancante · ${tolto.id}` : `Regione mancante · ${tolto.name}`;
      assert.throws(() => verificaCritici(c, copy), { message: atteso });
    }
  }
  assert.throws(() => verificaCritici(c, { ...g, controls: [...g.controls.slice(0, 2), { id: 'approve', disabled: false }] }),
    { message: 'Autorizzazione oltre tetto' });
  const live = { controls: [{ id: 'stop' }], regions: [{ name: 'notice' }, { name: 'target' }, { name: 'cursor' }], halo: true };
  verificaCritici(await caso(), live);
  for (const [patch, messaggio] of [[{ halo: false }, 'Alone assente'], [{ regions: live.regions.slice(0, 1) }, 'Regione mancante · target']]) {
    const active = await caso();
    assert.throws(() => verificaCritici(active, { ...live, ...patch }), { message: messaggio });
  }
});

test('CU-REF-20 · soglia inclusiva dello 0,20% sui pixel di ogni singola regione', async () => {
  const { confronta } = await confronto();
  const a = await campione();
  a.geometry.regions[0].edges = [0, 0, 25, 20];
  for (const count of [1, 2]) {
    const p = immagine();
    for (let i = 0; i < count; i++) p.data[i * 4 + 1] = 0;
    const r = confronta(a, { ...a, png: PNG.sync.write(p) });
    assert.equal(r.ok, count === 1);
    assert.deepEqual(r.regions[0], { name: 'stop', changed: count, pixels: 500 });
  }
});

test('CU-REF-21 · la terza fonte è documentale e non si apre come scena', async () => {
  const { catturaRiferimento, leggiFonti } = await riferimenti();
  const { W } = await leggiFonti();
  let called = false;
  const browser = { newContext() { called = true; throw new Error('inatteso'); } };
  await assert.rejects(catturaRiferimento(browser, { ...await caso(), source: 'W' }, W), /fonte|manifesto/i);
  assert.equal(called, false);
});

test('CU-REF-22 · replay e prodotto inglese lasciano intatti tutti i byte approvati', async () => {
  const { eseguiCaso } = await import('../cu/01.spec.mjs');
  const { percorso } = await manifest();
  const dir = new URL('../../artifacts/cu-approved/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await using tmp = await mkdtempDisposable(new URL('unit-', dir));
  const root = tmp.path;
  const c = await caso();
  const a = await campione(c.width, c.height);
  const base = join(root, percorso(c));
  const capture = async () => a;
  await eseguiCaso(c, { root, capture, freeze: true });
  const prove = () => Promise.all(['reference.png', 'raw.png', 'reference.json'].map(f => readFile(join(base, f))));
  const locked = await prove();
  const product = async () => ({ ...a, whole: a.png, geometry: { ...a.geometry, language: 'en', text: 'Stop' } });
  assert.equal((await eseguiCaso(c, { root, capture, product, english: true })).mode, 'product-en');
  assert.deepEqual(await readFile(join(base, 'en', 'whole.png')), a.png);
  const geometry = structuredClone(a.geometry);
  geometry.halo = false;
  const r = await eseguiCaso(c, { root, capture: async () => ({ ...a, geometry }) });
  assert.equal(r.ok, false);
  assert.deepEqual(await prove(), locked);
});

test('CU-REF-23 · lo stesso fotogramma non copre deriva del tempo virtuale o del consenso ricordato', async () => {
  const { verificaCoppia } = await confronto();
  const a = { ...await campione(), snapshot: { clock: 2400, config: { remember: false } } };
  verificaCoppia(a, a);
  for (const patch of [{ clock: 2401 }, { config: { remember: true } }]) {
    assert.throws(() => verificaCoppia(a, { ...a, snapshot: { ...a.snapshot, ...patch } }), /stato/i);
  }
});

test('CU-REF-24 · pixelmatch a 0,05 distingue due grigi ai lati della soglia', async () => {
  const { confronta } = await confronto();
  const a = await campione();
  // Il pixel (1, 0) è bianco e appartiene alla regione Stop di 100 pixel.
  for (const [delta, changed] of [[13, 0], [14, 1]]) {
    const p = immagine();
    p.data.fill(255 - delta, 4, 7);
    const r = confronta(a, { ...a, png: PNG.sync.write(p) });
    assert.equal(r.global.changed, changed, 'delta ' + delta);
    assert.equal(r.regions[0].changed, changed);
    assert.deepEqual(r.errors, changed ? ['pixel stop'] : []);
  }
});

test('CU-REF-25 · includeAA conta anche il singolo pixel sul bordo antialias', async () => {
  const { confronta } = await confronto();
  const a = await campione();
  const p = immagine();
  // Una colonna grigia tra due campi uniformi nero e bianco.
  p.data.fill(255);
  const grigio = (x, y, v) => {
    const i = 4 * (y * p.width + x);
    p.data.fill(v, i, i + 3);
  };
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < 5; x++) grigio(x, y, 0);
    grigio(5, y, 128);
  }
  a.png = PNG.sync.write(p);
  grigio(5, 5, 200);
  const r = confronta(a, { ...a, png: PNG.sync.write(p) });
  assert.equal(r.global.changed, 1);
  assert.deepEqual(r.regions[0], { name: 'stop', changed: 1, pixels: 100 });
  assert.deepEqual(r.errors, ['pixel stop']);
});

test('CU-REF-26 · il riepilogo offline motiva i cinque rinvii nei rispettivi pacchetti', async () => {
  const { esegui } = await import('../cu/esegui.mjs');
  const { rinviati } = await esegui(['--package', '01']);
  for (const [pacchetto, stato] of [
    ['P03', 'expanded'], ['P04', 'changed window'], ['P06', 'missing origin'],
    ['P06', 'changed shipping'], ['P07', 'hidden Bcc'],
  ]) {
    assert.match(rinviati[pacchetto], new RegExp(stato + ' — [^.]+[.]'), pacchetto + ' / ' + stato);
  }
});

test('CU-REF-27 · la selezione parte dalla scena iniziale della ricetta in entrambi i temi', async () => {
  const { preparaSelezione } = await import('../cu/selezione.mjs');
  const { matrice } = await manifest();
  for (const c of matrice()) {
    const dark = c.theme === 'dark';
    assert.deepEqual(preparaSelezione(c), c.start <= 11
      ? { index: c.start - 1, variants: { 0: 'A', 1: 'A' }, dark }
      : { index: c.start, variants: { 12: 'A', 13: 'A', 21: 'A' }, dark, theme: c.theme });
  }
});

test('CU-REF-28 · la callback di seleziona applica varianti e tema prima di go con l’indice esatto', async () => {
  const { runInNewContext } = await import('node:vm');
  const { seleziona } = await riferimenti();
  const { matrice } = await manifest();
  for (const c of matrice().filter(c => c.width === 1280 && (c.state === 'default' || c.start !== c.n))) {
    const a = c.source === 'A';
    const index = a ? c.start - 1 : c.start;
    const opposto = c.theme === 'dark' ? 'light' : 'dark';
    const dataset = { talosMode: opposto };
    const chiamate = [];
    const ctx = {
      variants: a ? ['B', 'B'] : { 12: 'B', 13: 'B', 21: 'B' },
      dark: opposto === 'dark', document: { documentElement: { dataset } },
      go(index) {
        chiamate.push({ index, variants: { ...ctx.variants }, dark: ctx.dark, theme: dataset.talosMode });
      },
    };
    // Eseguire la funzione senza accesso alle closure di Node. Per la sola
    // rilettura successiva a go() simulare i dati iniziali come in CU-REF-02…04.
    let letture = 0;
    const page = { evaluate(fn, arg) {
      if (chiamate.length) {
        letture++;
        return letto({ ...c, index });
      }
      ctx.arg = arg;
      return runInNewContext(`(${fn})(arg)`, ctx);
    } };
    await seleziona(page, c);
    assert.deepEqual(chiamate, [{
      index, variants: a ? { 0: 'A', 1: 'A' } : { 12: 'A', 13: 'A', 21: 'A' },
      dark: c.theme === 'dark', theme: a ? opposto : c.theme,
    }], [c.source, c.n, c.state, c.theme].join('/'));
    assert.equal(letture, 1);
  }
});

test('CU-REF-29 · le opzioni pixelmatch della SPEC restano esatte e immutabili', async () => {
  const { OPZIONI_PIXELMATCH } = await confronto();
  assert.deepEqual(OPZIONI_PIXELMATCH, { threshold: 0.05, includeAA: true, diffMask: true });
  assert.ok(Object.isFrozen(OPZIONI_PIXELMATCH));
});
