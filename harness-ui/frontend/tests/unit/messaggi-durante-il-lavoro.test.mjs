/* Riga 316, lotto N3a (owner 24/12/2026): «Messaggi mentre TALOS lavora». La riga in Impostazioni → Chat, le parole della chat che la
   seguono, e la coda che non torna indietro. I componenti girano sul DOM finto dei blocchi; i pezzi di `app.js` come sono scritti. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clic, documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua, linguaCorrenteDiT, t as testo } from '../../src/components/lingua.js';
import { normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';
import { creaMessaggiInAttesa } from '../../src/components/messaggi-in-attesa.js';
import { leggeAllaFine, montaMessaggiDuranteIlLavoro, quandoCambiaMomento, segnaMomento, segnapostoAGiroVivo } from '../../src/components/messaggi-durante-il-lavoro.js';

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const URL_ROTTA = '/api/v1/message-during-run-settings';

/* Quello che al DOM finto dei blocchi manca e che qui serve. */
const Nodo = Object.getPrototypeOf(documento().body);
const nuovi = {
  nextElementSibling: { get() { const f = this.parentNode?.children ?? []; return f[f.indexOf(this) + 1] ?? null; } },
  nextSibling: { get() { const f = this.parentNode?.childNodes ?? []; return f[f.indexOf(this) + 1] ?? null; } },
  after: { value(n) { const p = this.parentNode; if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); n.parentNode = p; } },
  insertBefore: { value(n, prima) { if (prima) prima.before(n); else this.append(n); return n; } },
};
for (const [nome, d] of Object.entries(nuovi)) Object.defineProperty(Nodo, nome, { configurable: true, ...d });

const poi = async () => { for (let i = 0; i < 6; i += 1) await new Promise((ok) => setImmediate(ok)); };

function pulito(t, lingua = 'it') {
  const prima = linguaCorrenteDiT();
  impostaLingua(lingua);
  segnaMomento('subito');
  t.after(() => { segnaMomento('subito'); impostaLingua(prima); });
}

/** La scheda Chat com'è: i controlli, con lo Stop in mezzo e una riga dopo. */
function scheda({ conStop = true } = {}) {
  const doc = documento();
  const linguetta = doc.createElement('button');
  linguetta.dataset.settingsTab = 'chat';
  const pannello = doc.createElement('div');
  pannello.dataset.settingsPanel = 'chat';
  const controlli = doc.createElement('div');
  controlli.dataset.settingsChatControls = '';
  for (const id of ['askTimeoutSelect', ...(conStop ? ['stopWithAgentsSelect'] : []), 'liveBlocksToggle']) {
    const riga = doc.createElement('div');
    riga.dataset.settingRow = id;
    controlli.append(riga);
  }
  pannello.append(controlli);
  doc.body.append(linguetta, pannello);
  const ascolti = { click: [], 'talos:lingua': [] };
  doc.addEventListener = (nome, f) => { ascolti[nome].push(f); };
  doc.removeEventListener = () => {};
  doc.documentElement = { addEventListener(nome, f) { ascolti[nome].push(f); }, removeEventListener() {} };
  const righe = () => controlli.children.map((n) => n.dataset.settingRow);
  return { doc, controlli, righe, riga: () => controlli.querySelector('[data-setting-row="messageDuringRunSelect"]'),
    apriScheda: () => ascolti.click.forEach((f) => f({ target: linguetta })), cambiaLingua: (l) => { impostaLingua(l); ascolti['talos:lingua'].forEach((f) => f()); } };
}

/** Un server con la rotta; `modo` decide la prossima risposta. */
function server(valore = 'subito') {
  const s = { valore, modo: 'bene', chiamate: [], attese: [] };
  s.fetchFn = async (url, o = {}) => {
    const corpo = o.body ? JSON.parse(o.body) : null;
    s.chiamate.push([url, o.method, corpo]);
    if (s.modo === 'rete') throw new TypeError('fetch failed');
    if (s.modo === 'vecchio') return { ok: false, status: 404, json: async () => ({ ok: false, error: { code: 'NOT_FOUND' } }) };
    if (s.modo === 'rotto') return { ok: false, status: 500, json: async () => ({ ok: false, error: { code: 'X' } }) };
    const alVia = s.valore;
    if (s.modo === 'lento') await new Promise((ok) => s.attese.push(ok));
    if (o.method === 'POST') s.valore = corpo.messageDuringRun;
    const detto = o.method === 'POST' ? s.valore : alVia;
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { messageDuringRun: detto } }) };
  };
  return s;
}

const scegli = (riga, valore) => { const s = riga.querySelector('select'); s.value = valore; s.dispatchEvent(new Event('change')); return s; };

/* ------------------------------------------------------------- la riga */

test('MOMENTO-01 — la riga sta subito dopo «Stop con agenti al lavoro», con le parole del bozzetto e il valore del server', async (t) => {
  pulito(t);
  const p = scheda();
  const s = server('fine');
  montaMessaggiDuranteIlLavoro({ documento: p.doc, fetchFn: s.fetchFn });
  assert.equal(p.riga(), null, 'prima della risposta la riga non si vede: non si sa se il server ha la rotta');
  await poi();
  assert.deepEqual(p.righe(), ['askTimeoutSelect', 'stopWithAgentsSelect', 'messageDuringRunSelect', 'liveBlocksToggle']);
  const riga = p.riga();
  assert.equal(riga.querySelector('label').textContent, 'Messaggi mentre TALOS lavora');
  assert.equal(riga.querySelector('p').textContent, 'Vale per i messaggi che mandi con Invio. «Invia ora» funziona sempre.');
  assert.deepEqual(riga.querySelectorAll('option').map((o) => [o.getAttribute('value'), o.textContent]),
    [['subito', 'Letti appena finisce il passo in corso'], ['fine', 'Letti alla fine del lavoro']]);
  const menu = riga.querySelector('select');
  assert.equal(menu.value, 'fine');
  assert.equal(riga.querySelector('label').getAttribute('for'), menu.getAttribute('id'), 'l’etichetta è quella del menu');
  assert.equal(menu.getAttribute('aria-describedby'), riga.querySelector('p').getAttribute('id'));
  assert.equal(leggeAllaFine(), true, 'la chat lo sa dalla prima lettura');
  assert.deepEqual(s.chiamate, [[URL_ROTTA, 'GET', null]]);
});

test('MOMENTO-02 — la scelta va al server, e la chat la segue solo quando il server ha risposto', async (t) => {
  pulito(t);
  const p = scheda();
  const s = server();
  montaMessaggiDuranteIlLavoro({ documento: p.doc, fetchFn: s.fetchFn });
  await poi();
  s.modo = 'lento';
  scegli(p.riga(), 'fine');
  await poi();
  assert.deepEqual(s.chiamate.at(-1), [URL_ROTTA, 'POST', { messageDuringRun: 'fine' }]);
  assert.equal(leggeAllaFine(), false, 'non ancora salvata');
  s.attese.splice(0).forEach((ok) => ok());
  await poi();
  assert.equal(leggeAllaFine(), true);
  assert.equal(p.riga().querySelector('select').value, 'fine');
});

test('MOMENTO-03 — salvataggio fallito: il menu torna com’era, la riga lo dice, la chat non cambia; il giro dopo si riprende', async (t) => {
  pulito(t);
  const p = scheda();
  const s = server();
  montaMessaggiDuranteIlLavoro({ documento: p.doc, fetchFn: s.fetchFn });
  await poi();
  for (const modo of ['rotto', 'rete']) {
    s.modo = modo;
    const menu = scegli(p.riga(), 'fine');
    await poi();
    assert.equal(menu.value, 'subito', modo);
    assert.equal(p.riga().querySelector('p').textContent, 'Non salvato: la scelta è tornata com’era. Riprova.');
    assert.equal(leggeAllaFine(), false);
  }
  s.modo = 'bene';
  scegli(p.riga(), 'fine');
  await poi();
  assert.equal(leggeAllaFine(), true);
  assert.match(p.riga().querySelector('p').textContent, /^Vale per i messaggi/u, 'l’avviso se ne va');
});

test('MOMENTO-04 — server vecchio senza la rotta: nessuna riga, e la chat vale «subito»', async (t) => {
  pulito(t);
  const p = scheda();
  const s = server('fine');
  s.modo = 'vecchio';
  montaMessaggiDuranteIlLavoro({ documento: p.doc, fetchFn: s.fetchFn });
  await poi();
  assert.equal(p.riga(), null);
  assert.equal(leggeAllaFine(), false);
  s.modo = 'bene';
  p.apriScheda();
  await poi();
  assert.ok(p.riga(), 'il server aggiornato si vede riaprendo la scheda');
  assert.equal(leggeAllaFine(), true);
  s.modo = 'vecchio';
  p.apriScheda();
  await poi();
  assert.equal(p.riga(), null, 'tornati a un server vecchio la riga esce dalla pagina');
  assert.equal(leggeAllaFine(), false);
});

test('MOMENTO-05 — riaprire la scheda rilegge; se la rete inciampa resta la scelta che si sapeva', async (t) => {
  pulito(t);
  const p = scheda();
  const s = server();
  montaMessaggiDuranteIlLavoro({ documento: p.doc, fetchFn: s.fetchFn });
  await poi();
  s.valore = 'fine'; // dal telefono
  p.apriScheda();
  await poi();
  assert.equal(p.riga().querySelector('select').value, 'fine');
  for (const modo of ['rete', 'rotto']) {
    s.modo = modo;
    p.apriScheda();
    await poi();
    assert.ok(p.riga(), modo);
    assert.equal(leggeAllaFine(), true, modo);
  }
});

test('MOMENTO-06 — due scelte di fila: partono una alla volta e vince l’ultima; una lettura più vecchia non la copre', async (t) => {
  pulito(t);
  const p = scheda();
  const s = server();
  montaMessaggiDuranteIlLavoro({ documento: p.doc, fetchFn: s.fetchFn });
  await poi();
  s.modo = 'lento';
  p.apriScheda(); // legge 'subito', e la risposta tarda
  const menu = scegli(p.riga(), 'fine');
  await poi();
  scegli(p.riga(), 'subito');
  scegli(p.riga(), 'fine');
  await poi();
  assert.deepEqual(s.chiamate.filter(([, m]) => m === 'POST').length, 1, 'la seconda aspetta la prima');
  assert.equal(menu.disabled ?? false, false, 'il menu resta usabile');
  const [lettura, ...scritture] = s.attese.splice(0);
  scritture.forEach((ok) => ok());
  await poi();
  s.attese.splice(0).forEach((ok) => ok());
  await poi();
  lettura();
  await poi();
  assert.deepEqual(s.chiamate.filter(([, m]) => m === 'POST').map(([, , c]) => c.messageDuringRun), ['fine', 'fine']);
  assert.equal(menu.value, 'fine');
  assert.equal(leggeAllaFine(), true, 'la lettura partita prima della scelta non la riporta indietro');
});

test('MOMENTO-07 — il cambio di lingua ridisegna la riga; senza la riga dello Stop va in fondo ai controlli', async (t) => {
  pulito(t);
  const p = scheda({ conStop: false });
  montaMessaggiDuranteIlLavoro({ documento: p.doc, fetchFn: server().fetchFn });
  await poi();
  assert.equal(p.righe().at(-1), 'messageDuringRunSelect');
  p.cambiaLingua('en');
  assert.equal(p.riga().querySelector('label').textContent, 'Messages while TALOS is working');
  assert.deepEqual(p.riga().querySelectorAll('option').map((o) => o.textContent), ['Read as soon as the current step ends', 'Read when the work is done']);
  assert.equal(p.righe().filter((x) => x === 'messageDuringRunSelect').length, 1);
});

/* ------------------------------------------------------------- le parole della chat */

function gruppo(alCambioMomento) {
  const d = documento();
  const chat = d.createElement('main');
  d.body.append(chat);
  const m = creaMessaggiInAttesa({ documento: d, colonna: () => chat, alCambioMomento });
  return { m, server: (n, inPausa = false) => m.disegna(normalizzaStatoCoda({ voci: Array.from({ length: n }, (_, i) => ({ id: `q${i}`, testo: `m${i}`, immagini: 0 })), inPausa }), { sessioneId: 's1' }),
    testata: () => d.body.querySelector('.talos-attesa__testa').children.map((x) => x.textContent), sezione: () => d.body.querySelector('.talos-attesa'),
    riga: () => d.body.querySelector('.talos-attesa__riga') };
}

test('MOMENTO-08 — con «alla fine del lavoro» la testata lo dice, e cambia da sola mentre TALOS lavora', (t) => {
  pulito(t);
  const cambi = [];
  const g = gruppo(() => cambi.push(segnapostoAGiroVivo()));
  g.server(1);
  assert.deepEqual(g.testata(), ['In attesa', 'TALOS lo legge appena finisce il passo in corso']);
  const riga = g.riga();
  segnaMomento('fine');
  assert.deepEqual(g.testata(), ['In attesa', 'TALOS lo legge alla fine del lavoro'], 'senza un nuovo stato della coda');
  assert.equal(g.riga(), riga, 'le righe non si rifanno');
  g.server(3);
  assert.deepEqual(g.testata(), ['3 in attesa', 'TALOS li legge alla fine del lavoro']);
  segnaMomento('subito');
  assert.deepEqual(g.testata(), ['3 in attesa', 'TALOS li legge appena finisce il passo in corso']);
  assert.deepEqual(cambi, ['Scrivi pure: TALOS legge alla fine del lavoro', 'Scrivi pure: TALOS legge e continua'], 'il segnaposto si riscrive nello stesso momento');
});

test('MOMENTO-09 — in pausa valgono le parole della pausa; a coda vuota il cambio non fa ricomparire il gruppo', (t) => {
  pulito(t);
  const g = gruppo();
  segnaMomento('fine');
  g.server(2, true);
  assert.deepEqual(g.testata(), ['In pausa dallo stop', 'Partono solo se li invii tu']);
  segnaMomento('subito');
  assert.deepEqual(g.testata(), ['In pausa dallo stop', 'Partono solo se li invii tu']);
  g.server(0);
  assert.equal(g.sezione().hidden, true);
  segnaMomento('fine');
  assert.equal(g.sezione().hidden, true);
});

test('MOMENTO-10 — chi ascolta è avvisato solo di un cambio vero, e può smettere; un valore ignoto vale «subito»', (t) => {
  pulito(t);
  let quanti = 0;
  const smetti = quandoCambiaMomento(() => { quanti += 1; });
  for (const v of ['subito', null, 'mai', undefined]) segnaMomento(v);
  assert.equal(quanti, 0);
  segnaMomento('fine'); segnaMomento('fine');
  assert.equal(quanti, 1);
  smetti();
  segnaMomento('subito');
  assert.equal(quanti, 1);
});

/** Un pezzo di `app.js`, da `inizio` a `fine` compresa. */
function pezzo(inizio, fine) {
  const da = app.indexOf(inizio);
  assert.ok(da > 0, inizio);
  return app.slice(da, app.indexOf(fine, da) + fine.length);
}

test('MOMENTO-11 — in app.js: il segnaposto a giro vivo segue la scelta, e il cambio lo riscrive', (t) => {
  pulito(t);
  const codice = pezzo('composerInput.placeholder = attivo\n', "tr('app.composer.placeholder')));");
  const segnaposto = (attivo) => {
    const intorno = { composerInput: {}, attivo, segnapostoAGiroVivo, suggerimentoComposerAttivo: '', state: { realSession: { id: 's1' } }, tr: (k) => testo(k) };
    new Function('intorno', `with (intorno) { ${codice} }`)(intorno);
    return intorno.composerInput.placeholder;
  };
  const fermo = segnaposto(false);
  assert.equal(segnaposto(true), 'Scrivi pure: TALOS legge e continua');
  segnaMomento('fine');
  assert.equal(segnaposto(true), 'Scrivi pure: TALOS legge alla fine del lavoro');
  assert.equal(segnaposto(false), fermo, 'a giro fermo la scelta non c’entra');

  let riscritture = 0;
  const porte = {};
  const intorno = { creaMessaggiInAttesa: (o) => { Object.assign(porte, o); return {}; }, annunciaNellaRegioneViva: () => {}, preparaCommentoNelComposer: () => {}, syncRunComposerState: () => { riscritture += 1; } };
  new Function('intorno', `with (intorno) { ${pezzo('const messaggiInAttesa = creaMessaggiInAttesa({', '\n  });')} }`)(intorno);
  porte.alCambioMomento();
  assert.equal(riscritture, 1);
});

/* ------------------------------------------------------------- la coda fuori ordine */

function codaDiApp() {
  const codice = pezzo('  function applicaStatoCoda(valore', '\n  }\n');
  const state = { realSession: { id: 's1', codaMessaggi: [], codaInPausa: false, codaRevisione: null } };
  let disegni = 0;
  const applica = new Function('normalizzaStatoCoda', 'state', 'renderizzaBannerCoda', `${codice}\nreturn applicaStatoCoda;`)(normalizzaStatoCoda, state, () => { disegni += 1; });
  const stato = (id, altro) => ({ voci: [{ id, testo: id, immagini: 0 }], inPausa: false, ...altro });
  return { state, applica: (id, altro) => applica(stato(id, altro)), ids: () => state.realSession.codaMessaggi.map((v) => v.id), disegni: () => disegni };
}

test('MOMENTO-12 — uno stato della coda più vecchio di quello a schermo non lo copre; uguale o più nuovo passa', () => {
  const c = codaDiApp();
  c.applica('a', { revisione: 5 });
  c.applica('vecchio', { revisione: 4, inPausa: true });
  assert.deepEqual(c.ids(), ['a']);
  assert.equal(c.state.realSession.codaInPausa, false);
  assert.equal(c.state.realSession.codaRevisione, 5);
  assert.equal(c.disegni(), 1, 'lo scartato non ridisegna');
  c.applica('stesso', { revisione: 5 });
  assert.deepEqual(c.ids(), ['stesso']);
  c.applica('nuovo', { revisione: 6 });
  assert.deepEqual(c.ids(), ['nuovo']);
  assert.equal(c.state.realSession.codaRevisione, 6);
});

test('MOMENTO-13 — senza revisione passa come prima; un cambio di chat riparte da capo', () => {
  const c = codaDiApp();
  c.applica('a', { revisione: 9 });
  c.applica('senza', {});
  assert.deepEqual(c.ids(), ['senza']);
  c.applica('b', { revisione: 9 });
  // il cambio di chat, com'è scritto in `nuovaGenerazioneSessione`
  const azzera = pezzo('state.realSession.codaMessaggi = []', 'state.realSession.codaRevisione = null;');
  new Function('state', azzera)(c.state);
  assert.equal(c.state.realSession.codaRevisione, null);
  c.applica('altra', { revisione: 1 });
  assert.deepEqual(c.ids(), ['altra'], 'la revisione bassa di un’altra chat passa');
});
