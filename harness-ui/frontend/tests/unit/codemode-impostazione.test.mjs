/*
 * CM-IMP — la carta «Unisci i passi in un piccolo programma» / «Combine steps into a small program» in Impostazioni → Strumenti (CodeMode,
 * decisione 265, rifatto sulla 0.2.6). Spenta di serie. Stessa carta con riga-interruttore di «Uso del computer» (`computer-use-impostazione.js`),
 * senza segno. Lo stato a schermo lo scrive SOLO la risposta del server; un salvataggio fallito rimette l'interruttore com'era e lo dice.
 * Il modulo si importa dentro le prove: sulla base ogni prova è rossa per conto suo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { TESTI } from '../../src/i18n/testi/index.js';

const attesa = () => new Promise((r) => setImmediate(r));
const monta = async (o) => (await import('../../src/components/codemode-impostazione.js')).montaCodeModeImpostazione(o);

function finestra() {
  const doc = documento();
  const pannello = doc.createElement('div');
  pannello.setAttribute('id', 'setting-panel-tools');
  const ricerca = doc.createElement('div');
  ricerca.dataset.settingsCard = 'tools-search';
  ricerca.before = (n) => { const c = pannello.childNodes; if (n.parentNode) n.remove(); c.splice(c.indexOf(ricerca), 0, n); n.parentNode = pannello; };
  const azioni = doc.createElement('div');
  azioni.className = 'talos-settings__actions';
  pannello.append(ricerca, azioni);
  doc.body.append(pannello);
  doc.getElementById = (id) => (id === 'setting-panel-tools' ? pannello : null);
  const clic = [];
  doc.addEventListener = (tipo, f) => { if (tipo === 'click') clic.push(f); };
  doc.removeEventListener = () => {};
  const lingua = [];
  doc.documentElement = { addEventListener(tipo, f) { if (tipo === 'talos:lingua') lingua.push(f); }, removeEventListener() {} };
  return { doc, pannello, ricerca, clic, lingua };
}
function server(stato = { acceso: false }) {
  const chiamate = [];
  const s = { rifiuta: false, rotto: false };
  s.fetchFn = async (url, opzioni = {}) => {
    chiamate.push({ url, metodo: opzioni.method ?? 'GET', corpo: opzioni.body ? JSON.parse(opzioni.body) : null });
    if (s.rotto || (opzioni.method === 'POST' && s.rifiuta)) return { ok: false, status: 503, json: async () => ({ ok: false, error: { code: 'CODE_MODE_SETTINGS_UNAVAILABLE' } }) };
    if (opzioni.method === 'POST') stato = JSON.parse(opzioni.body);
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { ...stato } }) };
  };
  s.chiamate = chiamate;
  return s;
}

test('CM-IMP-01 la carta sta nel pannello degli strumenti prima di «Origine della ricerca web», spenta di serie, coi testi in italiano', async () => {
  impostaLingua('it');
  const { doc, pannello, ricerca } = finestra();
  const srv = server();
  await monta({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  const scheda = pannello.querySelector('[data-settings-card="tools-code-mode"]');
  assert.ok(scheda, 'la carta è nel pannello');
  assert.equal(pannello.childNodes.indexOf(scheda), pannello.childNodes.indexOf(ricerca) - 1, 'subito prima della ricerca');
  const riga = scheda.querySelector('[data-setting-row="codeModeToggle"]');
  assert.ok(riga.classList.contains('talos-setting'));
  const interruttore = riga.querySelector('input.talos-switch');
  assert.equal(interruttore.getAttribute('role'), 'switch');
  assert.equal(interruttore.checked, false, 'spenta di serie: lo dice il server');
  assert.equal(interruttore.disabled, false);
  assert.equal(scheda.querySelector('h3').textContent, 'Unisci i passi in un piccolo programma');
  assert.equal(riga.querySelector('label.talos-setting__label').textContent, 'Lascia che il modello unisca i passi');
  assert.match(riga.querySelector('p.talos-setting__help').textContent, /stessi permessi/u);
  assert.deepEqual(srv.chiamate.map((c) => [c.url, c.metodo]), [['/api/v1/code-mode-settings', 'GET']]);
});

test('CM-IMP-02 accendere passa dal server; un salvataggio rifiutato rimette l\'interruttore com\'era e lo dice', async () => {
  impostaLingua('en');
  const { doc, pannello } = finestra();
  const srv = server();
  const m = await monta({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  const interruttore = pannello.querySelector('[data-setting-row="codeModeToggle"] input');
  interruttore.checked = true;
  await m.salva();
  assert.deepEqual(srv.chiamate.at(-1), { url: '/api/v1/code-mode-settings', metodo: 'POST', corpo: { acceso: true } });
  assert.equal(interruttore.checked, true);
  srv.rifiuta = true;
  interruttore.checked = false;
  await m.salva();
  assert.equal(interruttore.checked, true, 'torna com\'era');
  assert.equal(pannello.querySelector('[data-setting-row="codeModeToggle"] p').textContent, 'Not saved: the switch is back where it was. Try again.');
});

test('CM-IMP-03 la rotta che non risponde spegne la riga e lo dice; riaprire la scheda «Strumenti» rilegge', async () => {
  impostaLingua('en');
  const { doc, pannello, clic } = finestra();
  const srv = server();
  srv.rotto = true;
  await monta({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  const interruttore = pannello.querySelector('[data-setting-row="codeModeToggle"] input');
  assert.equal(interruttore.disabled, true);
  assert.equal(pannello.querySelector('[data-setting-row="codeModeToggle"] p').textContent, 'This setting is not available right now.');
  srv.rotto = false;
  for (const f of clic) f({ target: { closest: (s) => (s === '[data-settings-tab="tools"]' ? {} : null) } });
  await attesa();
  assert.equal(interruttore.disabled, false);
  assert.equal(pannello.querySelector('h3').textContent, 'Combine steps into a small program');
});

test('CM-IMP-04 la carta si monta all\'avvio; lo strumento a schermo ha un nome umano nelle due lingue, senza il nome tecnico', async () => {
  const main = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /^montaCodeModeImpostazione\(\);/mu);
  const { nomeUmanoAttrezzo } = await import('../../src/components/nomi-attrezzi.js');
  for (const [lingua, atteso] of [['en', 'small program'], ['it', 'piccolo programma']]) {
    impostaLingua(lingua);
    assert.equal(nomeUmanoAttrezzo('run_script'), atteso);
    for (const k of ['title', 'description', 'label', 'help', 'notSaved', 'unavailable']) assert.ok(TESTI[lingua][`varie.codeMode.${k}`], `${lingua} ${k}`);
  }
});
