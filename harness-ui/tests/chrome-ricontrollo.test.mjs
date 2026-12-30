import test from 'node:test';
import assert from 'node:assert/strict';
import { creaScheda, QUIETE_MS, QUIETE_RAPIDA_MS, GUARDIA_MS, PASSO_MS, TETTO_GUARDATI } from '../chrome/scheda.mjs';

// Ricontrollo dopo la scrittura. Il finto esegue il vero `controllo` e la vera funzione di guardia del mondo isolato
// su campi finti; gli eventi della pagina passano per gli ascoltatori che la guardia registra sulla finestra.
const pausa = ms => new Promise(r => setTimeout(r, ms));
async function attendi(fn, ms, cosa) {
  const fine = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > fine) throw Error('attesa scaduta: ' + cosa);
    await pausa(10);
  }
}
class Campo {
  constructor(doc, id) {
    Object.assign(this, {ownerDocument:doc,value:'',type:'text',id,name:id,localName:'input',isConnected:true,readOnly:false,form:null,
      autocomplete:'',placeholder:'',labels:[],attributi:{},maschera:false});
  }
  matches() { return false; } closest() { return null; } getClientRects() { return [1]; } getRootNode() { return this.ownerDocument; }
  getAttribute(k) { return this.attributi[k] ?? null; } dispatchEvent() { return true; }
}
// Un bottone d'invio (o un div role=button) dentro il form: closest('form') dà il form, gli altri selettori il bottone stesso.
function bottone(form, {attributo = true} = {}) {
  const b = {form:attributo ? form : undefined, type:'submit', closest:sel => sel === 'form' ? form : b};
  return b;
}
// `passoFermo`: the one-second round lasts a minute, so only an event can wake the reading and no speed of the computer can blur the two.
function banco({n = 1, settleFinto = false, passoFermo = false} = {}) {
  const tab = {id:7, windowId:3, active:true, url:'https://demo.test/modulo', status:'complete'};
  const registro = () => { const fns = new Set(); return {fns, addListener:fn=>fns.add(fn), removeListener:fn=>fns.delete(fn)}; };
  const onRemoved = registro(), onUpdated = registro(), onActivated = registro(), onDetach = registro();
  const doc = {querySelectorAll:()=>[1], getElementsByName:()=>[1]};
  const campi = Array.from({length:n}, (_, i) => new Campo(doc, 'c' + i));
  const ascolti = [], mondi = new Map(), letture = [], attivazione = {isActive:true};
  const st = {attaccato:false, attach:0, detach:0, guarda:0, guardaCampi:[], attese:[], log:[], ctx:0, uscite:[]};
  const env = (mondo) => ({location:{href:tab.url}, document:doc,
    getComputedStyle:el => { el.stili = (el.stili ?? 0) + 1; return {visibility:'visible', getPropertyValue:() => el.maschera ? 'disc' : 'none'}; },
    HTMLInputElement:Campo, HTMLTextAreaElement:class {}, CSS:{escape:x=>x}, Event:class { constructor(type) { this.type = type; } },
    performance, requestAnimationFrame:fn => setTimeout(fn, 16), setTimeout, clearTimeout,
    addEventListener:(type, fn, cattura) => ascolti.push({type, fn, cattura}),
    removeEventListener:(type, fn) => { const i = ascolti.findIndex(a => a.type === type && a.fn === fn); if (i >= 0) ascolti.splice(i, 1); },
    globalThis:mondo});
  const esegui = (decl, self, args, mondo) => { const e = env(mondo); return new Function(...Object.keys(e), 'return (' + decl + ')')(...Object.values(e)).apply(self, args); };
  const radice = {nodeType:9, nodeName:'#document', children:[{nodeType:1, nodeName:'HTML', localName:'html', backendNodeId:1, attributes:[],
    children:[{nodeType:1, nodeName:'BODY', localName:'body', backendNodeId:2, attributes:[],
      children:campi.map((c, i) => ({nodeType:1, nodeName:'INPUT', localName:'input', backendNodeId:100 + i, attributes:['id', c.id]}))}]}]};
  const oggetto = id => campi[Number(String(id).replace(/^o/, '')) - 100];
  const api = {
    tabs:{query:async () => [tab], onUpdated, onRemoved, onActivated},
    debugger:{onDetach,
      attach:async () => { st.attaccato = true; st.attach++; },
      detach:async () => { st.attaccato = false; st.detach++; },
      sendCommand:async (d, method, args) => {
        if (!st.attaccato) throw Error('Debugger is not attached');
        st.log.push(method);
        if (method === 'Page.getFrameTree') return {frameTree:{frame:{id:'f', loaderId:'l'}}};
        if (method === 'Page.createIsolatedWorld') { st.ctx++; mondi.set(st.ctx, {navigator:{userActivation:attivazione}}); return {executionContextId:st.ctx}; }
        if (method === 'DOM.getDocument') return {root:radice};
        if (method === 'DOM.resolveNode') return {object:{objectId:'o' + args.backendNodeId}};
        if (method === 'Accessibility.getFullAXTree') return {nodes:campi.map((c, i) => ({backendDOMNodeId:100 + i, role:{value:'textbox'}, name:{value:'Campo ' + i}}))};
        if (method !== 'Runtime.callFunctionOn') return {};
        const decl = args.functionDeclaration;
        if (/^function (?:campiInChiaro|documentoSemplice)/.test(decl)) return {result:{value:true}};
        if (/^function guarda/.test(decl)) {
          st.guarda++;
          st.guardaCampi.push(args.arguments.filter(a => a.objectId).length);
          const valori = args.arguments.map(a => a.objectId ? oggetto(a.objectId) : a.value);
          st.attese.push(valori[0]);
          if (passoFermo && valori[0] > 0) valori[0] = 60_000;
          const value = await esegui(decl, undefined, valori, mondi.get(args.executionContextId));
          st.uscite.push(JSON.stringify(value));
          return {result:{value}};
        }
        const valori = args.arguments.map(a => a.value);
        if (settleFinto && valori[2] === 'settle') return {result:{value:{stable:true}}};
        return {result:{value:await esegui(decl, oggetto(args.objectId), valori, mondi.get(1))}};
      }}};
  const s = creaScheda(api, null, r => letture.push({...r, t:Date.now()}));
  // Un evento della pagina: gli ascoltatori in cattura della finestra, poi il gestore della pagina (dopo), come in un dispatch vero.
  const emetti = (type, target, {isTrusted = true, dopo, key = 'Enter'} = {}) => {
    const e = {type, target, isTrusted, key};
    for (const a of [...ascolti]) if (a.type === type) a.fn(e);
    dopo?.();
  };
  async function scrivi(target, items, i, text = 'Trento') {
    return s.esegui({op:'act', target, action:{type:'type', ref:items[i].ref, text}});
  }
  async function apri() {
    const target = await s.esegui({op:'target'});
    const {items} = await s.esegui({op:'read', target});
    return {target, items};
  }
  return {s, st, campi, letture, ascolti, emetti, scrivi, apri, tab, onRemoved, onUpdated, attivazione, doc};
}

test('RC01 costanti: guardia 30 s, un controllo al secondo, quiete breve per campo e tetto ai campi guardati', () => {
  assert.equal(GUARDIA_MS, 30000);
  assert.equal(PASSO_MS, 1000);
  assert.ok(QUIETE_RAPIDA_MS >= 100 && QUIETE_RAPIDA_MS < QUIETE_MS, String(QUIETE_RAPIDA_MS));
  assert.equal(TETTO_GUARDATI, 50);
});

test('RC02 cambio all\'uscita dal campo: rilettura subito, non al giro del secondo', async () => {
  const b = banco({passoFermo:true}), {target, items} = await b.apri();
  const r = await b.scrivi(target, items, 0);
  assert.equal(r.verified, true);
  assert.ok(Number.isSafeInteger(r.guardia), JSON.stringify(r));
  await pausa(60);
  const t0 = Date.now();
  b.campi[0].value = 'Trieste';
  b.emetti('focusout', b.campi[0]);
  const l = await attendi(() => b.letture.find(x => x.stato === 'cambiato'), 5000, 'cambio al blur');
  assert.ok(l.t - t0 < 2000,'reazione ' + (l.t - t0) + ' ms');
  assert.equal(l.id, r.guardia);
  assert.equal(l.valore, 'Trieste');
  assert.equal(l.invio, false);
  b.s.close();
});

test('RC03 cambio fatto dal codice della pagina senza eventi: lo vede il controllo di ogni secondo', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  assert.equal(b.st.attaccato, true, 'il debugger resta attaccato durante la guardia');
  assert.ok(b.st.log.includes('DOM.disable'), 'gli eventi DOM si spengono durante la guardia');
  setTimeout(() => { b.campi[0].value = 'Trieste'; }, 300);
  const l = await attendi(() => b.letture.find(x => x.stato === 'cambiato'), 2500, 'cambio da script');
  assert.equal(l.valore, 'Trieste');
  b.s.close();
  assert.equal(b.st.attaccato, false);
});

test('RC04 all\'invio: rilettura dopo i gestori della pagina, senza bloccare l\'invio', async () => {
  const b = banco(), {target, items} = await b.apri();
  const r = await b.scrivi(target, items, 0);
  await pausa(60);
  { const modulo = {}; b.emetti('click', bottone(modulo)); b.emetti('submit', modulo); }
  const ok = await attendi(() => b.letture.find(x => x.invio), 600, 'invio');
  assert.deepEqual([ok.id, ok.stato, ok.invio], [r.guardia, 'ok', true]);
  // Il gestore della pagina cambia il valore dopo il nostro ascoltatore in cattura: la rilettura vede il valore nuovo.
  await pausa(50);
  { const modulo = {}; b.emetti('click', bottone(modulo)); b.emetti('submit', modulo, {dopo:() => { b.campi[0].value = 'Trieste'; }}); }
  const cambiato = await attendi(() => b.letture.find(x => x.invio && x.stato === 'cambiato'), 600, 'cambio all\'invio');
  assert.equal(cambiato.valore, 'Trieste');
  // L'ascoltatore non annulla e non ritarda niente: non chiama preventDefault né stopPropagation.
  let fermato = false;
  { const modulo = {preventDefault() { fermato = true; }, stopPropagation() { fermato = true; }}; b.emetti('click', bottone(modulo)); b.emetti('submit', modulo); }
  assert.equal(fermato, false);
  b.s.close();
});

test('RC05 campo diventato segreto: mai letto né mostrato, solo «segreto»', async () => {
  for (const muta of [c => { c.type = 'password'; }, c => { c.maschera = true; }, c => { c.attributi['aria-label'] = 'Password'; },
    c => { c.autocomplete = 'cc-number'; }, c => { c.placeholder = 'Codice OTP'; }]) {
    const b = banco(), {target, items} = await b.apri();
    await b.scrivi(target, items, 0);
    await pausa(30);
    muta(b.campi[0]);
    b.campi[0].value = 'Segreto-9';
    b.emetti('focusout', b.campi[0]);
    const l = await attendi(() => b.letture.find(x => x.stato === 'segreto'), 600, 'segreto');
    assert.equal('valore' in l, false);
    assert.doesNotMatch(JSON.stringify(b.letture), /Segreto-9/);
    b.s.close();
  }
});

test('RC06 pagina che spamma: eventi falsi ignorati, eventi veri al massimo dieci letture al secondo', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(30);
  const prima = b.st.guarda;
  for (let i = 0; i < 5000; i++) b.emetti('focusout', b.campi[0], {isTrusted:false});
  await pausa(300);
  assert.ok(b.st.guarda - prima <= 1, 'eventi falsi: ' + (b.st.guarda - prima));
  const inizio = b.st.guarda, timer = setInterval(() => {
    b.campi[0].value = b.campi[0].value === 'A' ? 'B' : 'A';
    for (let i = 0; i < 20; i++) b.emetti('focusout', b.campi[0]);
  }, 2);
  await pausa(1000);
  clearInterval(timer);
  const giri = b.st.guarda - inizio;
  assert.ok(giri <= 13, 'letture in un secondo di spam: ' + giri);
  assert.ok(b.letture.length <= giri + 1, 'avvisi ' + b.letture.length);
  b.s.close();
});

test('RC07 scheda chiusa durante il controllo: guardia finita, debugger staccato, nessuna lettura dopo', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(50);
  for (const fn of b.onRemoved.fns) fn(b.tab.id);
  await attendi(() => !b.st.attaccato, 500, 'stacco');
  const giri = b.st.guarda, quante = b.letture.length;
  await pausa(1300);
  assert.equal(b.st.guarda, giri);
  assert.equal(b.letture.length, quante);
  b.s.close();
});

test('RC08 Rileggi ora: lettura immediata a metà del secondo, al massimo una al secondo, e riaccende la guardia finita', async () => {
  const b = banco(), {target, items} = await b.apri();
  const r = await b.scrivi(target, items, 0);
  await pausa(120);
  b.campi[0].value = 'Trieste';
  const t0 = Date.now(), prima = b.st.attese.length;
  assert.equal(await b.s.rileggi(), true);
  const l = await attendi(() => b.letture.find(x => x.adesso), 5000, 'rileggi');
  // "At once" is read in the request (zero wait), not in the clock: the ceiling below is only wide.
  assert.ok(b.st.attese.slice(prima).includes(0), 'waits asked: ' + b.st.attese.slice(prima));
  assert.ok(l.t - t0 < 2000,'rileggi in ' + (l.t - t0) + ' ms');
  assert.deepEqual([l.id, l.stato, l.valore], [r.guardia, 'cambiato', 'Trieste']);
  const giri = b.st.guarda;
  assert.equal(await b.s.rileggi(), false, 'secondo clic entro un secondo');
  assert.ok(b.st.guarda <= giri + 1);
  // Guardia finita allo scadere: un clic la riaccende con un nuovo attacco.
  const vero = Date.now;
  Date.now = () => vero() + GUARDIA_MS + 2000;
  try {
    await attendi(() => b.letture.find(x => x.fine), 2500, 'fine dei 30 s');
    await attendi(() => !b.st.attaccato, 500, 'stacco alla fine');
    b.campi[0].value = 'Trento';
    const attacchi = b.st.attach;
    assert.equal(await b.s.rileggi(), true);
    const dopo = await attendi(() => b.letture.filter(x => x.adesso).at(-1)?.stato === 'ok' && b.letture.filter(x => x.adesso).at(-1), 800, 'rileggi riacceso');
    assert.equal(dopo.id, r.guardia);
    assert.equal(b.st.attach, attacchi + 1);
    assert.equal(b.st.attaccato, true);
  } finally { Date.now = vero; }
  b.s.close();
});

test('RC09 Stop: guardia ferma, debugger staccato, niente più letture', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(50);
  b.s.ferma();
  await attendi(() => !b.st.attaccato, 500, 'stacco allo Stop');
  const giri = b.st.guarda, quante = b.letture.length;
  b.campi[0].value = 'Trieste';
  b.emetti('focusout', b.campi[0]);
  await pausa(1300);
  assert.equal(b.st.guarda, giri);
  assert.equal(b.letture.length, quante);
  b.s.close();
});

test('RC10 più campi di fila: una sola attesa breve per campo; un campo cambiato nella finestra ferma il passo dopo', async () => {
  const b = banco({n:5}), {target, items} = await b.apri();
  const t0 = Date.now(), attacchi = b.st.attach;
  for (let i = 0; i < 5; i++) assert.equal((await b.scrivi(target, items, i, 'Valore ' + i)).verified, true, 'campo ' + i);
  const ms = Date.now() - t0;
  assert.ok(ms < 5 * QUIETE_MS - 600, 'cinque campi in ' + ms + ' ms');
  assert.equal(b.st.attach, attacchi + 1, 'un solo attacco per tutto il modulo');
  b.s.close();
  const c = banco({n:2}), aperto = await c.apri();
  await c.scrivi(aperto.target, aperto.items, 0);
  // La pagina riscrive il primo campo dopo la quiete breve ma dentro il mezzo secondo: il passo dopo non parte.
  await pausa(QUIETE_RAPIDA_MS + 50);
  c.campi[0].value = 'Trieste';
  await assert.rejects(c.scrivi(aperto.target, aperto.items, 1), /^Error: changed$/);
  assert.equal(c.campi[1].value, '', 'il secondo campo non è stato scritto');
  c.s.close();
});

test('RC11 tetto ai campi guardati: mai più di cinquanta per lettura', async () => {
  const b = banco({n:60, settleFinto:true}), {target, items} = await b.apri();
  for (let i = 0; i < 60; i++) await b.scrivi(target, items, i, 'v' + i);
  await pausa(150);
  b.emetti('focusout', b.campi[59]);
  await pausa(150);
  assert.ok(b.st.guardaCampi.length > 0);
  assert.ok(Math.max(...b.st.guardaCampi) <= TETTO_GUARDATI, String(Math.max(...b.st.guardaCampi)));
  b.s.close();
});

test('RC12 «mostra password»: un campo stato segreto resta segreto anche tornato testo, il valore non esce mai', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(30);
  b.campi[0].type = 'password';
  b.campi[0].value = 'Segreto-9';
  b.emetti('focusout', b.campi[0]);
  await attendi(() => b.letture.find(x => x.stato === 'segreto'), 600, 'segreto');
  b.campi[0].type = 'text';
  b.emetti('focusout', b.campi[0]);
  await pausa(250);
  await b.s.rileggi();
  await pausa(50);
  assert.ok(b.letture.length >= 2, JSON.stringify(b.letture));
  assert.ok(b.letture.every(x => x.stato === 'segreto' && !('valore' in x)), JSON.stringify(b.letture));
  assert.doesNotMatch(JSON.stringify(b.letture), /Segreto-9/);
  // Il valore non esce nemmeno dal mondo isolato verso l'estensione.
  assert.doesNotMatch(b.st.uscite.join(), /Segreto-9/);
  b.s.close();
});

test('RC13 formattatore lento: il primo passo dopo si ferma una volta, poi il campo è confermato e i passi procedono', async () => {
  const b = banco({n:3}), {target, items} = await b.apri();
  await b.scrivi(target, items, 0, 'roma');
  await pausa(QUIETE_RAPIDA_MS + 150);
  b.campi[0].value = 'ROMA';
  await assert.rejects(b.scrivi(target, items, 1, 'Nota0'), /^Error: changed$/);
  assert.equal((await b.scrivi(target, items, 1, 'Nota1')).verified, true);
  assert.equal((await b.scrivi(target, items, 2, 'Nota2')).verified, true);
  assert.ok(b.letture.some(x => x.stato === 'cambiato' && x.valore === 'ROMA'), JSON.stringify(b.letture));
  b.s.close();
});

test('RC14 ultimo campo: la read aspetta il resto della finestra di mezzo secondo e dice changed', async () => {
  const b = banco(), {target, items} = await b.apri();
  const r = await b.scrivi(target, items, 0);
  assert.equal(r.verified, true);
  setTimeout(() => { b.campi[0].value = 'Trieste'; }, 250);
  const t0 = Date.now();
  await assert.rejects(b.s.esegui({op:'read', target}), /^Error: changed$/);
  assert.ok(Date.now() - t0 < QUIETE_MS + 2_000, 'attesa ' + (Date.now() - t0));
  // Confermato: la read dopo passa, la carta ha il cambio.
  assert.ok(Array.isArray((await b.s.esegui({op:'read', target})).items));
  assert.ok(b.letture.some(x => x.stato === 'cambiato' && x.valore === 'Trieste'));
  // Senza cambi la read di fine compito passa, dopo la finestra.
  const c = banco(), aperto = await c.apri();
  await c.scrivi(aperto.target, aperto.items, 0);
  const t1 = Date.now();
  assert.ok(Array.isArray((await c.s.esegui({op:'read', target:aperto.target})).items));
  assert.ok(Date.now() - t1 < QUIETE_MS + 2_000);
  b.s.close(); c.s.close();
});

test('RC15 requestSubmit della pagina senza gesto dell\'utente: non vale come invio', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  const F = {}, G = {};
  b.emetti('submit', F);
  b.emetti('keydown', {form:G}, {key:'a'});
  b.emetti('submit', F);
  b.emetti('keydown', {form:F}, {key:'a'});
  await pausa(400);
  b.emetti('submit', F);
  await pausa(400);
  assert.equal(b.letture.some(x => x.invio), false, JSON.stringify(b.letture));
  const campoF = new Campo(b.doc, 'f');
  campoF.form = F;
  b.emetti('keydown', campoF, {key:'Enter'});
  b.emetti('submit', F);
  await attendi(() => b.letture.find(x => x.invio), 600, 'invio vero');
  b.s.close();
});

test('RC16 segreto da qualunque etichetta: seconda label, aria-labelledby, title', async () => {
  for (const muta of [(c, b) => { c.labels = [{textContent:'Nome'}, {textContent:'Password'}]; },
    (c, b) => { c.attributi['aria-labelledby'] = 'x y'; b.doc.getElementById = id => id === 'y' ? {textContent:'Codice OTP'} : null; },
    c => { c.title = 'PIN'; }]) {
    const b = banco(), {target, items} = await b.apri();
    await b.scrivi(target, items, 0);
    await pausa(30);
    muta(b.campi[0], b);
    b.campi[0].value = 'Segreto-9';
    b.emetti('focusout', b.campi[0]);
    await attendi(() => b.letture.find(x => x.stato === 'segreto'), 600, 'segreto');
    assert.doesNotMatch(JSON.stringify(b.letture), /Segreto-9/);
    b.s.close();
  }
});

test('RC17 Stop durante un passo: gli ascoltatori della guardia non restano sulla pagina', async () => {
  const b = banco({n:2}), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  const p = b.scrivi(target, items, 1, 'Altro');
  await pausa(20);
  b.s.ferma();
  await p.catch(() => {});
  await attendi(() => !b.st.attaccato, 1000, 'stacco');
  assert.equal(b.ascolti.length, 0, JSON.stringify(b.ascolti.map(a => a.type)));
  b.s.close();
});

test('RC18 eventi falsi o non di invio non svegliano la lettura; un campo tolto è «assente»', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  const giri = b.st.guarda;
  b.campi[0].value = 'Trieste';
  b.emetti('focusout', b.campi[0], {isTrusted:false});
  b.emetti('keydown', b.campi[0], {key:'a'});
  await pausa(300);
  assert.equal(b.st.guarda, giri, 'nessuna lettura per un evento falso o un tasto qualunque');
  assert.equal(b.letture.length, 0, JSON.stringify(b.letture));
  b.campi[0].isConnected = false;
  b.emetti('focusout', b.campi[0]);
  await attendi(() => b.letture.find(x => x.stato === 'assente'), 600, 'assente');
  b.s.close();
});

test('RC19 la conferma arriva solo a mezzo secondo chiuso; riscrivere lo stesso campo non è un cambio della pagina', async () => {
  const b = banco({n:3}), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  assert.equal((await b.scrivi(target, items, 1, 'Altro')).verified, true);
  b.campi[0].value = 'Trieste';
  await assert.rejects(b.scrivi(target, items, 2, 'Terzo'), /^Error: changed$/);
  b.s.close();
  const c = banco(), aperto = await c.apri();
  await c.scrivi(aperto.target, aperto.items, 0, 'Trento');
  await pausa(QUIETE_MS);
  await c.scrivi(aperto.target, aperto.items, 0, 'Roma');
  c.emetti('focusout', c.campi[0]);
  await pausa(300);
  assert.equal(c.letture.some(x => x.stato === 'cambiato'), false, JSON.stringify(c.letture));
  c.s.close();
});

test('RC20 «All\'invio: ancora corrisponde» resta finché il campo corrisponde', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  { const modulo = {}; b.emetti('click', bottone(modulo)); b.emetti('submit', modulo); }
  await attendi(() => b.letture.find(x => x.invio), 600, 'invio');
  await pausa(1100);
  await b.s.rileggi();
  await attendi(() => b.letture.find(x => x.adesso), 600, 'rileggi');
  assert.equal(b.letture.at(-1).invio, true, JSON.stringify(b.letture.at(-1)));
  b.s.close();
});

test('RC21 gesto d\'invio solo su un bottone del form o con Invio in un campo: un click o una lettera in un campo non bastano', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  const F = {}, campoF = new Campo(b.doc, 'f');
  campoF.form = F;
  // Click su un campo di testo del form, poi requestSubmit della pagina entro 100 ms: non è un invio dell'utente.
  b.emetti('click', campoF);
  await pausa(100);
  b.emetti('submit', F);
  // Una lettera nel campo, poi requestSubmit: nemmeno. Invio in una textarea non è un gesto d'invio.
  b.emetti('keydown', campoF, {key:'a'});
  b.emetti('submit', F);
  b.emetti('keydown', {form:F, closest:() => null}, {key:'Enter'});
  b.emetti('submit', F);
  await pausa(400);
  assert.equal(b.letture.some(x => x.invio), false, JSON.stringify(b.letture));
  // Un click su un div role=button dentro il form (senza attributo form) è un gesto: il form viene da closest('form').
  b.emetti('click', bottone(F, {attributo:false}));
  b.emetti('submit', F);
  await attendi(() => b.letture.find(x => x.invio), 600, 'invio dal div role=button');
  b.s.close();
});

test('RC22 conta solo l\'evento submit: un click su Invia che la pagina annulla o un Invio senza invio non valgono', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  const F = {}, campoF = new Campo(b.doc, 'f');
  campoF.form = F;
  b.emetti('click', bottone(F));
  b.emetti('keydown', campoF, {key:'Enter'});
  b.emetti('keydown', bottone(F), {key:' '});
  await pausa(1300);
  assert.equal(b.letture.some(x => x.invio), false, JSON.stringify(b.letture));
  b.emetti('keydown', bottone(F), {key:'Enter'});
  b.emetti('submit', F);
  await attendi(() => b.letture.find(x => x.invio), 600, 'invio vero');
  b.s.close();
});

test('RC23 due invii entro un secondo: solo il primo salta l\'attesa tra due letture', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  const F = {};
  b.emetti('click', bottone(F));
  b.emetti('submit', F);
  await attendi(() => b.letture.find(x => x.invio), 600, 'primo invio');
  const t0 = Date.now();
  b.emetti('click', bottone(F));
  b.emetti('submit', F, {dopo:() => { b.campi[0].value = 'Trieste'; }});
  const l = await attendi(() => b.letture.find(x => x.stato === 'cambiato'), 600, 'secondo invio');
  assert.equal(l.invio, true);
  assert.ok(l.t - t0 >= 40, 'il secondo invio entro un secondo non salta la pausa: ' + (l.t - t0) + ' ms');
  b.s.close();
});

test('RC24 autocomplete segreto: il campo è segreto subito, senza leggere stile ed etichette', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  b.campi[0].autocomplete = 'one-time-code';
  b.campi[0].value = '123456';
  const stili = b.campi[0].stili;
  b.emetti('focusout', b.campi[0]);
  const l = await attendi(() => b.letture.find(x => x.stato === 'segreto'), 600, 'segreto');
  assert.equal('valore' in l, false);
  assert.equal(b.campi[0].stili, stili, 'lo stile di un campo con autocomplete segreto non si legge');
  b.s.close();
});

test('RC25 scheda chiusa con una lettura in volo: quella lettura non arriva', async () => {
  const b = banco(), {target, items} = await b.apri();
  await b.scrivi(target, items, 0);
  await pausa(60);
  for (const fn of b.onRemoved.fns) fn(b.tab.id);
  b.campi[0].value = 'Trieste';
  b.emetti('focusout', b.campi[0]);
  await pausa(1300);
  assert.equal(b.letture.some(x => x.stato === 'cambiato'), false, JSON.stringify(b.letture));
  b.s.close();
});

test('RC26 navigazione: la lettura in volo arriva solo entro mezzo secondo', async () => {
  for (const ritardo of [50, 700]) {
    const b = banco(), {target, items} = await b.apri();
    await b.scrivi(target, items, 0);
    await pausa(60);
    const giri = b.st.guarda;
    await attendi(() => b.st.guarda > giri, 1500, 'nuova lettura');
    for (const fn of b.onUpdated.fns) fn(b.tab.id, {status:'loading'});
    setTimeout(() => { b.campi[0].value = 'Trieste'; b.emetti('focusout', b.campi[0]); }, ritardo);
    await pausa(1300);
    assert.equal(b.letture.some(x => x.stato === 'cambiato'), ritardo < 500, ritardo + ' ms ' + JSON.stringify(b.letture));
    b.s.close();
  }
});
