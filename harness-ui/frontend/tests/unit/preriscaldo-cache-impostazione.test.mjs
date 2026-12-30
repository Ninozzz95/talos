/*
 * PCI — VELOCITA V1.2 (riga 309), cura 4: la carta «Preriscaldo della cache (Anthropic)» in Impostazioni → Strumenti. Accesa di serie,
 * subito dopo CodeMode e prima di «Origine della ricerca web». Lo stato a schermo lo scrive SOLO la risposta del server; ogni lettura e
 * salvataggio riusciti lanciano `talos:preriscaldo-cache` per il preriscaldo al tasto. Il modulo si importa dentro le prove.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';

const attesa = () => new Promise((r) => setImmediate(r));
const monta = async (o) => (await import('../../src/components/preriscaldo-cache-impostazione.js')).montaPreriscaldoCacheImpostazione(o);

function finestra() {
  const doc = documento();
  const pannello = doc.createElement('div');
  pannello.setAttribute('id', 'setting-panel-tools');
  const ricerca = doc.createElement('div');
  ricerca.dataset.settingsCard = 'tools-search';
  ricerca.before = (n) => { const c = pannello.childNodes; if (n.parentNode) n.remove(); c.splice(c.indexOf(ricerca), 0, n); n.parentNode = pannello; };
  pannello.append(ricerca);
  doc.body.append(pannello);
  doc.getElementById = (id) => (id === 'setting-panel-tools' ? pannello : null);
  doc.addEventListener = () => {};
  doc.removeEventListener = () => {};
  const annunci = [];
  doc.documentElement = { addEventListener() {}, removeEventListener() {}, dispatchEvent(e) { annunci.push([e.type, e.detail]); return true; } };
  return { doc, pannello, ricerca, annunci };
}
function server(stato = { acceso: true }) {
  const chiamate = [];
  const s = { rifiuta: false };
  s.fetchFn = async (url, opzioni = {}) => {
    chiamate.push({ url, metodo: opzioni.method ?? 'GET', corpo: opzioni.body ? JSON.parse(opzioni.body) : null });
    if (opzioni.method === 'POST' && s.rifiuta) return { ok: false, status: 503, json: async () => ({ ok: false, error: { code: 'CHAT_SETTINGS_UNAVAILABLE' } }) };
    if (opzioni.method === 'POST') stato = JSON.parse(opzioni.body);
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { ...stato } }) };
  };
  s.chiamate = chiamate;
  return s;
}

test('PCI-01 la carta legge il booleano dal server: accesa di serie, prima della ricerca, coi testi in italiano', async () => {
  impostaLingua('it');
  const { doc, pannello, ricerca, annunci } = finestra();
  const srv = server();
  await monta({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  const scheda = pannello.querySelector('[data-settings-card="tools-cache-prewarm"]');
  assert.ok(scheda, 'la carta e nel pannello');
  assert.equal(pannello.childNodes.indexOf(scheda), pannello.childNodes.indexOf(ricerca) - 1, 'subito prima della ricerca');
  const interruttore = scheda.querySelector('[data-setting-row="cachePrewarmToggle"] input.talos-switch');
  assert.equal(interruttore.getAttribute('role'), 'switch');
  assert.equal(interruttore.checked, true, 'accesa di serie: lo dice il server');
  assert.equal(interruttore.disabled, false);
  assert.equal(scheda.querySelector('h3').textContent, 'Preriscaldo della cache (Anthropic)');
  assert.match(scheda.querySelector('p.talos-setting__help').textContent, /arriva prima e costa poco/u);
  assert.deepEqual(srv.chiamate.map((c) => [c.url, c.metodo]), [['/api/v1/cache-prewarm-settings', 'GET']]);
  assert.deepEqual(annunci, [['talos:preriscaldo-cache', { acceso: true }]], 'il preriscaldo al tasto sa com e l interruttore');
});

test('PCI-02 spegnere scrive il booleano sul server e lo annuncia; un salvataggio rifiutato rimette l interruttore com era', async () => {
  impostaLingua('en');
  const { doc, pannello, annunci } = finestra();
  const srv = server();
  const m = await monta({ documento: doc, fetchFn: srv.fetchFn });
  await attesa();
  const interruttore = pannello.querySelector('[data-setting-row="cachePrewarmToggle"] input');
  assert.equal(pannello.querySelector('[data-settings-card="tools-cache-prewarm"] h3').textContent, 'Cache prewarm (Anthropic)');
  interruttore.checked = false;
  await m.salva();
  assert.deepEqual(srv.chiamate.at(-1), { url: '/api/v1/cache-prewarm-settings', metodo: 'POST', corpo: { acceso: false } });
  assert.equal(interruttore.checked, false);
  assert.deepEqual(annunci.at(-1), ['talos:preriscaldo-cache', { acceso: false }]);
  srv.rifiuta = true;
  interruttore.checked = true;
  await m.salva();
  assert.equal(interruttore.checked, false, 'il server ha rifiutato: resta spenta');
  assert.match(pannello.querySelector('p.talos-setting__help').textContent, /Not saved/u);
  assert.equal(annunci.length, 2, 'un rifiuto non annuncia nulla');
});

/* FORME-07 (28/12/2026): tre carte si mettono da sé prima della ricerca, ognuna quando risponde il suo server. L'ordine a schermo è UNO,
   chiunque risponda prima: si provano tutti e sei gli ordini di arrivo, con le risposte trattenute e lasciate andare una alla volta. */
const CARTE_DA_SE = ['tools-computer-use', 'tools-code-mode', 'tools-cache-prewarm'];
const INDIRIZZI = { '/api/v1/computer-use/settings': CARTE_DA_SE[0], '/api/v1/code-mode-settings': CARTE_DA_SE[1], '/api/v1/cache-prewarm-settings': CARTE_DA_SE[2] };
const permuta = (v) => (v.length < 2 ? [v] : v.flatMap((x, i) => permuta([...v.slice(0, i), ...v.slice(i + 1)]).map((r) => [x, ...r])));
for (const arrivo of permuta(CARTE_DA_SE)) {
  test(`PCI-04 l'ordine delle carte non dipende da chi risponde prima: ${arrivo.map((c) => c.slice(6)).join(', ')}`, async () => {
    impostaLingua('it');
    const { doc, pannello } = finestra();
    const cancelli = {};
    const fetchFn = async (url) => {
      const carta = INDIRIZZI[url];
      assert.ok(carta, `lettura inattesa: ${url}`);
      await new Promise((apri) => { cancelli[carta] = apri; });
      return { ok: true, status: 200, json: async () => ({ ok: true, data: { acceso: true } }) };
    };
    (await import('../../src/components/computer-use-impostazione.js')).montaComputerUseImpostazione({ documento: doc, fetchFn });
    (await import('../../src/components/codemode-impostazione.js')).montaCodeModeImpostazione({ documento: doc, fetchFn });
    await monta({ documento: doc, fetchFn });
    const visti = () => pannello.childNodes.map((n) => n.dataset.settingsCard);
    for (const [i, carta] of arrivo.entries()) {
      cancelli[carta]();
      await attesa(); await attesa();
      const montate = arrivo.slice(0, i + 1);
      assert.deepEqual(visti(), [...CARTE_DA_SE.filter((c) => montate.includes(c)), 'tools-search'], `dopo l'arrivo di ${carta}`);
    }
  });
}

test('PCI-03 i testi della carta esistono in italiano e in inglese', async () => {
  const { TESTI } = await import('../../src/i18n/testi/index.js');
  for (const lingua of ['it', 'en']) {
    for (const k of ['title', 'description', 'label', 'help', 'notSaved', 'unavailable']) {
      const chiave = `varie.cachePrewarm.${k}`;
      const testo = TESTI[lingua]?.[chiave] ?? TESTI[lingua]?.varie?.[`cachePrewarm.${k}`];
      assert.equal(typeof testo, 'string', `${lingua} ${chiave}`);
      assert.ok(testo.length > 0);
    }
  }
});
