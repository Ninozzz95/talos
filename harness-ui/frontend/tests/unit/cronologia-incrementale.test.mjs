import test from 'node:test';
import assert from 'node:assert/strict';
import { collegaCronologia, etichettaVoce, larghezzaLente, VOCI_MASSIME, vociDaConversazione } from '../../src/components/cronologia.js';
import { impostaLingua } from '../../src/components/lingua.js';

// Mutations and animation frames are advanced explicitly. Count work, not wall time.
function pagina(n, coperta = false) {
  const lavoro = { turni: 0, bottoni: 0, scansioni: 0, geometria: 0 };
  const azzera = () => { for (const k in lavoro) lavoro[k] = 0; };
  const osservatori = new Map(), coda = new Set();
  const finestra = {
    MutationObserver: class {
      constructor(fn) { this.fn = fn; }
      observe(el) { osservatori.set(el, this.fn); }
      takeRecords() { return []; }
      disconnect() { for (const [el, fn] of osservatori) if (fn === this.fn) osservatori.delete(el); }
    },
    requestAnimationFrame(fn) { coda.add(fn); return fn; },
    cancelAnimationFrame(fn) { coda.delete(fn); },
  };
  const quadro = () => { const prossime = [...coda]; coda.clear(); for (const fn of prossime) fn(); };
  const attributo = (k) => 'data-' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
  class Nodo {
    nodeType = 1;
    ownerDocument = doc;
    figli = [];
    attr = new Map();
    eventi = new Map();
    classi = new Set();
    dataset = new Proxy({}, {
      get: (_, k) => this.attr.get(attributo(k)),
      set: (_, k, v) => { this.attr.set(attributo(k), String(v)); return true; },
      deleteProperty: (_, k) => { this.attr.delete(attributo(k)); return true; },
    });
    classList = {
      contains: c => this.classi.has(c),
      toggle: (c, si) => si ? this.classi.add(c) : this.classi.delete(c),
    };
    style = { getPropertyValue: k => this.style[k] ?? '', setProperty: (k, v) => { this.style[k] = v; } };
    scrollTop = 0;
    clientHeight = 120;
    offsetHeight = 10;
    get scrollHeight() { return this.figli.length * 10; }
    set className(s) { this.classi = new Set(s.split(' ')); }
    get textContent() { return this.testo ?? this.figli.map(f => f.textContent).join(''); }
    set textContent(s) { this.testo = s; }
    getAttribute(k) {
      if (this.matches('.talos-cronologia__voce')) lavoro.bottoni++;
      return k === 'class' ? [...this.classi].join(' ') : this.attr.get(k) ?? null;
    }
    setAttribute(k, v) { this.attr.set(k, String(v)); }
    hasAttribute(k) { return this.attr.has(k); }
    removeAttribute(k) { this.attr.delete(k); }
    set tabIndex(v) { this.setAttribute('tabindex', v); }
    get tabIndex() { return Number(this.attr.get('tabindex')); }
    append(f) { f.padre = this; this.figli.push(f); }
    remove() { this.padre.figli.splice(this.padre.figli.indexOf(this), 1); this.padre = null; }
    replaceChildren() { this.figli = []; }
    matches(sel) { return sel.split(', ').some(c => this.classi.has(c.slice(1))); }
    closest(sel) { return this.matches(sel) ? this : this.padre?.closest(sel); }
    querySelectorAll(sel) {
      if (this === nav && sel === '.talos-cronologia__voce') return lista.figli;
      if (sel === '.talos-turn') lavoro.scansioni++;
      if (this.matches('.talos-turn')) lavoro.turni++;
      return this.figli.filter(f => f.matches(sel));
    }
    querySelector(sel) {
      if (sel === '.talos-message__copy .assistant-copy' || sel === '.talos-message--user .message-bubble p') return this;
      return this.figli.find(f => f.matches(sel)) ?? this.figli[0]?.querySelector(sel);
    }
    getBoundingClientRect() { lavoro.geometria++; return { top: this.top ?? 0, height: 10 }; }
    addEventListener(tipo, fn) { this.eventi.set(tipo, fn); }
    removeEventListener(tipo) { this.eventi.delete(tipo); }
    focus() { doc.activeElement = this; nav.eventi.get('focusin')({ target: this }); }
  }
  const doc = { createElement: () => new Nodo() };
  const nav = new Nodo(), lista = new Nodo(), chat = new Nodo();
  lista.className = 'talos-cronologia__lista';
  nav.append(lista);
  const turno = (i) => {
    const t = new Nodo(), tick = new Nodo();
    t.className = 'talos-turn'; t.dataset.turno = i % 2 ? 'talos' : 'utente';
    t.textContent = 'testo ' + i; t.top = i * 100;
    tick.className = 'talos-turn-spine__tick talos-turn-spine__tick--current';
    t.append(tick); chat.append(t); return t;
  };
  for (let i = 0; i < n; i++) turno(i);
  chat.classList.toggle('is-restoring', coperta);
  const stacca = collegaCronologia(nav, chat, { finestra });
  const segnala = (...records) => osservatori.get(chat)(records);
  const forma = (addedNodes = [], removedNodes = []) => segnala({ type: 'childList', target: chat, addedNodes, removedNodes });
  const classe = (target, oldValue = '') => ({ type: 'attributes', target, attributeName: 'class', oldValue });
  const velo = si => { const prima = chat.getAttribute('class'); chat.classList.toggle('is-restoring', si); segnala(classe(chat, prima)); };
  const verifica = () => {
    const voci = vociDaConversazione(chat);
    assert.equal(lista.figli.length, voci.length);
    let tuoi = 0, sue = 0;
    lista.figli.forEach((b, i) => {
      const v = voci[i], corrente = i === Number(nav.dataset.attivaVera || 0);
      assert.equal(b.dataset.indice, String(i));
      assert.equal(b.dataset.lato, v.lato);
      assert.equal(b.dataset.tono, v.tono || '');
      assert.equal(b.getAttribute('aria-label'), etichettaVoce(v, v.diUtente ? ++tuoi : ++sue));
      assert.equal(b.getAttribute('aria-current'), corrente ? 'location' : null);
      assert.equal(b.tabIndex, corrente ? 0 : -1);
      assert.equal(b.classList.contains('talos-cronologia__voce--attiva'), i === Number(nav.dataset.attiva));
      assert.equal(b.querySelector('.talos-cronologia__linea').style['--lente'], larghezzaLente(i, Number(nav.dataset.attiva)) + 'px');
    });
  };
  quadro(); azzera();
  return { lavoro, azzera, quadro, doc, nav, lista, chat, turno, stacca, segnala, forma, classe, velo, verifica, osservatori };
}

test('replay coperto anche al montaggio, poi una sola ricostruzione delle ultime 400 voci', t => {
  for (const coperta of [false, true]) {
    const p = pagina(4, coperta);
    if (!coperta) p.velo(true);
    for (let i = 4; i < 520; i += 4) {
      p.forma(Array.from({ length: 4 }, (_, j) => p.turno(i + j)));
      p.chat.eventi.get('scroll')(); p.quadro();
    }
    t.diagnostic('replay nascosto ' + JSON.stringify(p.lavoro));
    assert.deepEqual(p.lavoro, { turni: 0, bottoni: 0, scansioni: 0, geometria: 0 });
    p.velo(false); p.quadro();
    assert.equal(p.lavoro.scansioni, 1);
    assert.equal(p.lista.figli.length, VOCI_MASSIME);
    p.verifica(); p.stacca();
  }
});

test('una coda di nuovi turni non rilegge le spine né gli attributi delle righe stabili', t => {
  const p = pagina(300);
  const primo = p.lista.figli[0];
  for (let i = 300; i < 340; i++) { p.forma([p.turno(i)]); p.quadro(); }
  t.diagnostic('40 aggiunte da 300 ' + JSON.stringify(p.lavoro));
  assert.ok(p.lavoro.turni <= 40 * 6);
  assert.ok(p.lavoro.bottoni <= 40 * 20);
  assert.equal(p.lista.figli[0], primo);
  p.verifica();
});

test('più toni nello stesso lotto, righe sostituite, cambio di ruolo e lingua, taglio e ripristino', () => {
  const p = pagina(402);
  const a = p.chat.figli[19].figli[0], b = p.chat.figli[155].figli[0];
  const cambi = [p.classe(a, a.getAttribute('class')), p.classe(b, b.getAttribute('class'))];
  a.className = 'talos-turn-spine__tick talos-turn-spine__tick--danger';
  b.className = 'talos-turn-spine__tick talos-turn-spine__tick--warning';
  p.segnala(...cambi); p.quadro();
  assert.ok(p.lavoro.turni < 10 && p.lavoro.bottoni < 24);
  p.verifica();
  const vecchio = p.lista.figli[100], nuovo = p.doc.createElement('button');
  nuovo.className = 'talos-cronologia__voce'; nuovo.append(vecchio.figli[0]);
  p.lista.figli[100] = nuovo;
  p.forma(); p.quadro(); p.verifica();
  const ruolo = p.chat.figli[80]; ruolo.dataset.turno = 'talos';
  p.segnala({ target: ruolo, type: 'attributes', attributeName: 'data-turno', oldValue: 'utente' });
  p.quadro(); p.verifica();
  try { impostaLingua('en'); p.forma(); p.quadro(); p.verifica(); } finally { impostaLingua('it'); }
  const ultimo = p.chat.figli.pop(); p.forma([], [ultimo]); p.quadro(); p.verifica();
  p.forma([p.turno(401)]); p.quadro(); p.verifica();
});

test('lente e tastiera conservano il fuoco, il fumetto legge il testo vivo e lo scroll riprende all’uscita', () => {
  const p = pagina(40);
  p.lista.figli[8].focus();
  for (const [key, i] of [['ArrowDown', 9], ['ArrowUp', 8], ['End', 39], ['Home', 0]]) {
    p.nav.eventi.get('keydown')({ key, preventDefault() {} });
    assert.ok(p.doc.activeElement === p.lista.figli[i]); p.verifica();
  }
  p.chat.figli[11].textContent = 'risposta aggiornata';
  p.nav.eventi.get('pointerover')({ target: p.lista.figli[11] });
  assert.match(p.nav.figli[1].textContent, /risposta aggiornata/);
  const prima = p.lista.scrollTop;
  for (const t of p.chat.figli) t.top -= 3800;
  p.chat.eventi.get('scroll')(); p.quadro();
  assert.equal(p.lista.scrollTop, prima);
  p.nav.eventi.get('pointerleave')();
  assert.ok(p.lista.scrollTop > prima); p.verifica();
});

test('un bottone rimpiazzato senza figli si ripara e la lente esterna aspetta il prossimo cambio di forma', () => {
  const p = pagina(30);
  const linea = p.lista.figli[16].querySelector('.talos-cronologia__linea');
  linea.style.setProperty('--lente', '99px');
  p.osservatori.get(p.nav)([{ target: linea, type: 'attributes', attributeName: 'style' }]);
  for (const t of p.chat.figli) t.top -= 800;
  p.chat.eventi.get('scroll')(); p.quadro();
  assert.equal(linea.style['--lente'], '99px');
  const nuovo = p.doc.createElement('button');
  nuovo.className = 'talos-cronologia__voce';
  nuovo.setAttribute('title', 'test');
  p.lista.figli[12] = nuovo;
  p.forma(); p.quadro();
  assert.equal(nuovo.getAttribute('title'), null);
  assert.equal(nuovo.type, 'button');
  p.verifica();
});

test('la copertura sopraggiunta blocca i due callback pendenti e il distacco annulla i successivi', () => {
  const p = pagina(18);
  p.forma([p.turno(18)]); p.chat.eventi.get('scroll')();
  p.velo(true); p.quadro();
  assert.equal(p.lavoro.scansioni + p.lavoro.geometria, 0);
  p.velo(false);
  p.stacca(); p.quadro();
  assert.equal(p.lavoro.scansioni + p.lavoro.geometria, 0);
  assert.equal(p.osservatori.size, 0);
});

test('un turno staccato, modificato e reinserito prima del fotogramma non eredita il tono in cache', () => {
  const p = pagina(40);
  const t = p.chat.figli[25];
  t.remove();
  t.figli[0].className = 'talos-turn-spine__tick talos-turn-spine__tick--danger';
  p.chat.figli.splice(25, 0, t); t.padre = p.chat;
  p.forma([t], [t]); p.quadro(); p.verifica();
});
