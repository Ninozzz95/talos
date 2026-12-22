/*
 * CY-IMP — TALOS Cyber B5, giro 2 (16/12/2026): la riga «Funzioni cyber» in Impostazioni → Sicurezza e privacy, l'interruttore VERO della
 * Console Kali. Stessa carta di «Catalogo pubblico dei modelli», subito dopo. Lo stato a schermo lo scrive SOLO la risposta del server
 * (`GET/POST /api/v1/cyber/settings`); se l'interruttore o `.cyber` sono un collegamento la riga resta spenta e lo dice.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { montaCyberImpostazione } from '../../src/components/cyber-impostazione.js';

const attesa = () => new Promise((r) => setImmediate(r));

function finestra() {
  const doc = documento();
  const pannello = doc.createElement('div');
  pannello.setAttribute('id', 'setting-panel-privacy');
  const sorella = doc.createElement('div');
  sorella.dataset.settingsCard = 'privacy-public-catalog';
  sorella.after = (n) => { const c = pannello.childNodes; if (n.parentNode) n.remove(); c.splice(c.indexOf(sorella) + 1, 0, n); n.parentNode = pannello; };
  Object.defineProperty(sorella, 'nextElementSibling', { get: () => pannello.childNodes[pannello.childNodes.indexOf(sorella) + 1] ?? null });
  const azioni = doc.createElement('div');
  azioni.className = 'talos-settings__actions';
  pannello.append(sorella, azioni);
  const cerca = pannello.querySelector.bind(pannello);
  pannello.querySelector = (s) => (s === ':scope > [data-settings-card="privacy-public-catalog"]' ? sorella : s.startsWith(':scope') ? null : cerca(s));
  doc.body.append(pannello);
  doc.getElementById = (id) => (id === 'setting-panel-privacy' ? pannello : null);
  doc.addEventListener = () => {};
  doc.removeEventListener = () => {};
  const lingua = [];
  doc.documentElement = { addEventListener(tipo, f) { if (tipo === 'talos:lingua') lingua.push(f); }, removeEventListener() {} };
  return { doc, pannello, sorella, lingua };
}
function server(stato = { acceso: false }) {
  const chiamate = [];
  const s = { rifiuta: false, rotto: false };
  s.fetchFn = async (url, opzioni = {}) => {
    chiamate.push({ url, metodo: opzioni.method ?? 'GET', corpo: opzioni.body ? JSON.parse(opzioni.body) : null });
    if (s.rotto || (opzioni.method === 'POST' && s.rifiuta)) return { ok: false, status: 409, json: async () => ({ ok: false, error: { code: 'KALI_CYBER_COLLEGAMENTO' } }) };
    if (opzioni.method === 'POST') stato = JSON.parse(opzioni.body);
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { ...stato } }) };
  };
  s.chiamate = chiamate;
  return s;
}
const scheda = (pannello) => pannello.querySelector('[data-settings-card="privacy-cyber"]');
const interruttore = (pannello) => scheda(pannello).querySelector('input.talos-switch');

test('CY-IMP-01 la carta sta in Sicurezza e privacy dopo «Catalogo pubblico», spenta di serie, e legge la rotta cyber', async () => {
  impostaLingua('it');
  const { doc, pannello, sorella } = finestra();
  const srv = server({ acceso: false });
  montaCyberImpostazione({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  assert.ok(scheda(pannello), 'la carta è nel pannello');
  assert.equal(pannello.childNodes.indexOf(scheda(pannello)), pannello.childNodes.indexOf(sorella) + 1, 'subito dopo il catalogo pubblico');
  assert.equal(srv.chiamate[0].url, '/api/v1/cyber/settings');
  assert.equal(srv.chiamate[0].metodo, 'GET');
  assert.match(scheda(pannello).querySelector('h3').textContent, /Funzioni cyber/u);
  assert.equal(interruttore(pannello).checked, false);
  assert.equal(interruttore(pannello).disabled, false);
});

test('CY-IMP-02 accendere manda POST {acceso:true} e lo stato a schermo viene dalla risposta; un rifiuto rimette com era', async () => {
  impostaLingua('it');
  const { doc, pannello } = finestra();
  const srv = server({ acceso: false });
  montaCyberImpostazione({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  const sw = interruttore(pannello);
  sw.checked = true; sw.dispatchEvent(new Event('change'));
  await attesa(); await attesa();
  assert.deepEqual(srv.chiamate.at(-1), { url: '/api/v1/cyber/settings', metodo: 'POST', corpo: { acceso: true } });
  assert.equal(interruttore(pannello).checked, true);
  srv.rifiuta = true;
  sw.checked = false; sw.dispatchEvent(new Event('change'));
  await attesa(); await attesa();
  assert.equal(interruttore(pannello).checked, true, 'il server non ha salvato: resta accesa');
  assert.match(scheda(pannello).querySelector('#settingsHelp-cyberFeaturesToggle').textContent, /non salvat/iu);
});

test('CY-IMP-03 interruttore o .cyber collegati: riga spenta, bloccata, e il perché in chiaro (it/en)', async () => {
  impostaLingua('it');
  const { doc, pannello, lingua } = finestra();
  montaCyberImpostazione({ documento: doc, fetchFn: server({ acceso: false, motivo: 'collegamento' }).fetchFn });
  await attesa();
  assert.equal(interruttore(pannello).disabled, true);
  assert.equal(interruttore(pannello).checked, false);
  const aiuto = () => scheda(pannello).querySelector('#settingsHelp-cyberFeaturesToggle').textContent;
  assert.match(aiuto(), /collegamento/iu);
  impostaLingua('en'); lingua.forEach((f) => f());
  assert.match(aiuto(), /link/iu);
  assert.match(scheda(pannello).querySelector('h3').textContent, /Cyber features/u);
  impostaLingua('it');
});

test('CY-IMP-04 rotta assente o rotta (CLI, server vecchio): riga bloccata con «non disponibile»', async () => {
  impostaLingua('it');
  const { doc, pannello } = finestra();
  const srv = server(); srv.rotto = true;
  montaCyberImpostazione({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  assert.equal(interruttore(pannello).disabled, true);
  assert.match(scheda(pannello).querySelector('#settingsHelp-cyberFeaturesToggle').textContent, /non (è )?disponibil/iu);
});

test('CY-IMP-05 (mutante U4) doppio clic mentre salva: un solo POST, e la riga resta bloccata finché il server non risponde', async () => {
  impostaLingua('it');
  const { doc, pannello } = finestra();
  const srv = server({ acceso: false });
  let libera = null;
  const lenta = async (url, opzioni = {}) => {
    if (opzioni.method === 'POST') await new Promise((r) => { libera = r; });
    return srv.fetchFn(url, opzioni);
  };
  montaCyberImpostazione({ documento: doc, fetchFn: lenta });
  await attesa();
  const sw = interruttore(pannello);
  sw.checked = true; sw.dispatchEvent(new Event('change'));
  await attesa();
  assert.equal(interruttore(pannello).disabled, true, 'mentre salva la riga è bloccata');
  sw.checked = true; sw.dispatchEvent(new Event('change'));
  sw.checked = false; sw.dispatchEvent(new Event('change'));
  await attesa();
  assert.equal(typeof libera, 'function', 'il primo POST è partito');
  libera();
  await attesa(); await attesa(); await attesa();
  const post = srv.chiamate.filter((c) => c.metodo === 'POST');
  assert.equal(post.length, 1, `un solo POST: ${JSON.stringify(post)}`);
  assert.deepEqual(post[0].corpo, { acceso: true });
  assert.equal(interruttore(pannello).checked, true);
  assert.equal(interruttore(pannello).disabled, false);
});
