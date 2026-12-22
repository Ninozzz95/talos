/*
 * Galaxy V2 accesa di serie nella 0.2.9 (decisione dell'owner 18/12 13:23) e la scelta (a) del giudice 18/12 13:31: una impostazione VERA
 * della persona, «Galaxy: accesa/spenta», accesa di serie, con due porte (la riga in Impostazioni e la chiave delle Labs, più l'indirizzo
 * `?galaxy-v2=0` che c'era già). Spenta: niente vista, niente ciclo, nessuna domanda al Doctor. Riaccesa: compare senza ricaricare.
 * Hermes ricorda nella memoria del browser cosa la persona toglie dalla barra (`apps/desktop/src/store/agent-sidebar-preferences.ts:17`, `persistentAtom('hermes.desktop.hiddenSidebarAgents.v1', …)`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as interruttore from '../../src/features/galaxy/interruttore.ts';
import testi from '../../src/i18n/testi/galaxy.js';
import varie from '../../src/i18n/testi/varie.js';
import { controlliDoctor } from '../../src/components/doctor.js';

const CHIAVE = 'talos.labs.galaxyV2';
/* Una memoria su una Map: «riavviare» = una memoria nuova sopra la stessa Map, come localStorage dopo un riavvio. */
const memoria = (m = new Map()) => ({ m, getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, String(x)), removeItem: (k) => m.delete(k) });
const doctor = (v) => { const f = async () => { f.volte += 1; return { labs: { galaxyV2: v } }; }; f.volte = 0; return f; };
const contatore = () => { const c = () => { c.volte += 1; }; c.volte = 0; return c; };
/* Conta i fotogrammi chiesti mentre la funzione gira: spenta non ne deve chiedere nessuno. */
async function conRaf(f) {
  const prima = globalThis.requestAnimationFrame; let raf = 0;
  globalThis.requestAnimationFrame = (cb) => { raf += 1; return 0; };
  try { const r = await f(); return { r, raf }; } finally { if (prima) globalThis.requestAnimationFrame = prima; else delete globalThis.requestAnimationFrame; }
}
const avvia = (storage, risposta, search = '') => {
  const chiedi = doctor(risposta); const monta = contatore(); const avvisa = contatore();
  return interruttore.avviaGalaxySeVoluta({ storage, search, chiedi, monta, avvisa }).then((esito) => ({ esito, chiedi, monta, avvisa }));
};

/* Un documento finto quanto basta alla riga delle Impostazioni (la grammatica di oggi: talos-setting + talos-switch). */
function documento({ conAncora = true } = {}) {
  const doc = { messa: null };
  const el = (tag) => ({ tag, children: [], attrs: {}, dataset: {}, ascolti: {}, className: '', textContent: '', checked: false,
    append(...c) { this.children.push(...c); }, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(t, f) { (this.ascolti[t] ??= []).push(f); }, before(x) { doc.messa = x; }, lancia(t) { for (const f of this.ascolti[t] ?? []) f({}); } });
  const ancora = conAncora ? el('div') : null;
  Object.assign(doc, { createElement: el, getElementById: () => null,
    querySelector: (s) => (s === '[data-setting-row="newSessionViewSelect"]' ? ancora : s === '[data-gx-preferenza]' ? doc.messa : null) });
  return doc;
}
const interruttoreDella = (riga) => { const giu = (n) => [n, ...(n.children ?? []).flatMap(giu)]; return giu(riga).find((n) => n.attrs?.role === 'switch'); };

test('GALAXY-PREF-01 di serie è accesa: senza scelta della persona e col server acceso la vista si monta, una volta', async () => {
  assert.equal(interruttore.preferenzaGalaxy({ storage: memoria(), search: '' }), 'di-serie');
  const { esito, chiedi, monta, avvisa } = await avvia(memoria(), true);
  assert.equal(esito.azione, 'monta'); assert.equal(monta.volte, 1); assert.equal(chiedi.volte, 1); assert.equal(avvisa.volte, 0);
});

test('GALAXY-PREF-02 spenta dalla persona: niente vista, nessuna domanda al Doctor, 0 fotogrammi, e decidiGalaxy la rispetta', async () => {
  const m = new Map([[CHIAVE, '0']]);
  const { r, raf } = await conRaf(() => avvia(memoria(m), true));
  assert.equal(r.esito.azione, 'spenta'); assert.equal(r.monta.volte, 0); assert.equal(r.chiedi.volte, 0, 'nessuna sonda'); assert.equal(r.avvisa.volte, 0); assert.equal(raf, 0);
  assert.equal(interruttore.decidiGalaxy('accesa', false, true), 'niente');
  assert.equal(interruttore.decidiGalaxy('accesa', false, false), 'monta');
  /* la porta dell'indirizzo che c'era già: ?galaxy-v2=0 spegne e si ricorda */
  const viaIndirizzo = memoria();
  const r2 = await avvia(viaIndirizzo, true, '?galaxy-v2=0');
  assert.equal(r2.monta.volte, 0); assert.equal(r2.chiedi.volte, 0); assert.equal(viaIndirizzo.m.get(CHIAVE), '0');
});

test('GALAXY-PREF-03 la scelta sopravvive al riavvio: spenta dalla riga delle Impostazioni resta spenta alla partenza dopo', async () => {
  const m = new Map(); const doc = documento(); const cambi = [];
  const riga = interruttore.mettiRigaGalaxy({ doc, storage: memoria(m), T: (k) => `[${k}]`, cambia: (v) => cambi.push(v) });
  assert.ok(riga, 'la riga c è anche a Galaxy non montata'); const sw = interruttoreDella(riga);
  assert.equal(sw.checked, true, 'di serie accesa');
  sw.checked = false; sw.lancia('change');
  assert.deepEqual(cambi, [false]); assert.equal(m.get(CHIAVE), '0');
  const dopo = await avvia(memoria(m), true); /* il riavvio: memoria nuova sopra gli stessi dati */
  assert.equal(dopo.monta.volte, 0); assert.equal(dopo.chiedi.volte, 0);
  assert.equal(interruttore.mettiRigaGalaxy({ doc, storage: memoria(m), T: (k) => k, cambia: () => {} }), riga, 'una riga sola');
});

test('GALAXY-PREF-04 riaccesa: la riga avvisa l app, che monta senza ricaricare; l app legge la scelta PRIMA di montare', async () => {
  const m = new Map([[CHIAVE, '0']]); const doc = documento(); const cambi = [];
  const sw = interruttoreDella(interruttore.mettiRigaGalaxy({ doc, storage: memoria(m), T: (k) => k, cambia: (v) => cambi.push(v) }));
  assert.equal(sw.checked, false);
  sw.checked = true; sw.lancia('change');
  assert.deepEqual(cambi, [true]); assert.equal(m.get(CHIAVE), '1');
  const ora = await avvia(memoria(m), true); assert.equal(ora.monta.volte, 1);
  const app = readFileSync(fileURLToPath(new URL('../../src/legacy/app.js', import.meta.url)), 'utf8');
  const monta = app.slice(app.indexOf('function montaGalaxyApp()'), app.indexOf('function montaGalaxyAccesa()'));
  assert.match(monta, /avviaGalaxySeVoluta\(/u, 'montaGalaxyApp passa dalla scelta della persona');
  assert.doesNotMatch(monta, /galaxyConTetto\(/u, 'nessuna domanda al Doctor prima della scelta');
  assert.match(app, /cambia: \(accesa\) => \{ if \(accesa\) montaGalaxyApp\(\);/u, 'riaccesa: si monta subito');
  assert.match(app, /if \(view === 'settings'\) mettiRigaGalaxyQui\(\);/u, 'la riga c è in Impostazioni anche a Galaxy spenta');
  assert.equal(interruttore.mettiRigaGalaxy({ doc: documento({ conAncora: false }), storage: memoria(), T: (k) => k, cambia: () => {} }), null);
});

test('GALAXY-PREF-05 i testi nuovi in ogni lingua, inglese prima, chiavi senza trattino; la voce delle Labs dice «spenta da te»', () => {
  for (const k of ['settingsOnOff', 'settingsOnOffHint']) {
    assert.equal(k.includes('-'), false);
    assert.ok(testi.en[k] && testi.it[k] && testi.en[k] !== testi.it[k], k);
  }
  assert.ok(Object.keys(testi).indexOf('en') < Object.keys(testi).indexOf('it'));
  assert.ok(varie.en['doctor.check.labs.galaxyOffByYou'] && varie.it['doctor.check.labs.galaxyOffByYou']);
  const prima = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: memoria(new Map([[CHIAVE, '0']])), configurable: true });
  try {
    const riga = controlliDoctor({ chiaveApi: true, shell: 'desktop', git: true, naviga: true, labs: { accesi: [], galaxyV2: true } }).find((v) => v.id === 'labs').riga;
    assert.match(riga, /Galaxy: spenta da te in Impostazioni\.$/u);
  } finally { if (prima) Object.defineProperty(globalThis, 'localStorage', prima); else delete globalThis.localStorage; }
});

/* Giudice 18/12 13:44: spenta a vista aperta va via SUBITO, senza ripartire. Si monta l'aggancio vero (aggancio.ts) su un DOM finto, con una
   schermata finta che fa girare un ciclo di fotogrammi come la vera; spenta: 0 fotogrammi, nessun nodo della Galaxy, la vista di prima. */
test('GALAXY-PREF-06 rossa: spenta a vista aperta va via subito (0 rAF, nessun nodo, vista di prima); riaccesa si rimonta', async () => {
  const { agganciaGalaxy } = await import('../../src/features/galaxy/aggancio.ts');
  const { documento: domFinto } = await import('./aiuto-dom-blocchi.mjs');
  const doc = domFinto(); const coda = new Map(); let prossimo = 0; let richiesti = 0;
  const win = { requestAnimationFrame: (f) => { richiesti++; coda.set(++prossimo, f); return prossimo; }, cancelAnimationFrame: (id) => { coda.delete(id); }, setTimeout: () => 0 };
  const gira = () => { for (let i = 0; i < 5; i++) { const ora = [...coda.values()]; coda.clear(); for (const f of ora) f(); } };
  const pannello = doc.createElement('nav'); const bacheca = doc.createElement('button'); bacheca.after = (n) => pannello.append(n); pannello.append(bacheca); doc.body.append(pannello);
  const casa = doc.createElement('main'); doc.body.append(casa);
  Object.assign(doc, { defaultView: win, querySelector: (s) => (s.includes('data-vaia="board"') ? bacheca : null), getElementById: () => null });
  const schermataFinta = () => { let id = 0; let chiusa = false; const s = { contaServe: () => 0, aggiorna() {}, ridisegna() {}, nascondi() {},
    giro: () => { if (chiusa) return; id = win.requestAnimationFrame(s.giro); }, mostra() { s.giro(); }, chiudi() { chiusa = true; win.cancelAnimationFrame(id); } }; return s; };
  const nodiGalaxy = () => { const tutti = []; const visita = (n) => { for (const f of n.childNodes ?? []) { tutti.push(f); visita(f); } }; visita(doc.body);
    return tutti.filter((n) => String(n.className ?? '').includes('gx-') || n.dataset?.view === 'galaxy' || n.dataset?.gxNav !== undefined).length; };
  const viste = []; const views = [];
  const monta = () => agganciaGalaxy({ doc, porte: { t: (k) => k }, views, setView: (v) => viste.push(v), storage: null, montaSchermata: schermataFinta });
  const primo = monta(); casa.append(primo.sezione);
  assert.ok(nodiGalaxy() >= 2, 'montata: voce e vista ci sono');
  primo.vista('board'); primo.vista('galaxy'); gira(); assert.ok(richiesti > 0, 'a vista aperta il ciclo gira');
  assert.equal(typeof primo.smonta, 'function', 'l aggancio sa smontarsi');
  primo.smonta(); const dopo = richiesti; gira();
  assert.equal(richiesti - dopo, 0, 'spenta: 0 fotogrammi chiesti');
  assert.equal(coda.size, 0, 'nessun fotogramma in coda');
  assert.equal(nodiGalaxy(), 0, 'nessun nodo della Galaxy nel DOM');
  assert.deepEqual(viste, ['board'], 'si torna alla vista di prima');
  assert.equal(views.includes(primo.sezione), false, 'la vista esce dall elenco delle viste');
  primo.vista('galaxy'); primo.aggiorna(); gira(); assert.equal(richiesti - dopo, 0, 'dopo lo smontaggio ogni chiamata è muta');
  const secondo = monta(); assert.ok(nodiGalaxy() >= 2, 'riaccesa: si rimonta'); secondo.vista('galaxy'); gira(); assert.ok(richiesti > dopo);
  const app = readFileSync(fileURLToPath(new URL('../../src/legacy/app.js', import.meta.url)), 'utf8');
  assert.match(app, /cambia: \(accesa\) => \{ if \(accesa\) montaGalaxyApp\(\); else smontaGalaxyApp\(\); \}/u, 'spenta dalla riga: si smonta subito');
  const smonta = app.slice(app.indexOf('function smontaGalaxyApp()'), app.indexOf('function montaGalaxyAccesa()'));
  assert.match(smonta, /galaxyApp = null; galaxyChiesta = null;/u, 'libera la strada a una nuova accensione');
  assert.match(smonta, /app\?\.smonta\(\);/u);
  assert.doesNotMatch(app, /offNextStart/u, 'nessun avviso «alla prossima partenza»');
  const vista = readFileSync(fileURLToPath(new URL('../../src/features/galaxy/vista.ts', import.meta.url)), 'utf8');
  assert.match(vista, /chiudi\(\): void \{ this\.nascondi\(\); this\.ciclo\.chiudi\(\); this\.ro\?\.disconnect\(\); this\.via\.abort\(\); \}/u, 'la schermata vera ferma ciclo, sonda e ascoltatori');
});
