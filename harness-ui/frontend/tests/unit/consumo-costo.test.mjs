import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { documento, orologio } from './aiuto-dom-blocchi.mjs';
import * as PANNELLO from '../../src/components/consumo-pannello.js';
import { creaPaginaConsumo } from '../../src/components/consumo-pagina.js';
import { impostaLingua } from '../../src/components/lingua.js';
import TESTI from '../../src/i18n/testi/consumo.js';

// 16/12/2026 — 029, prova dal vivo di Consumo: il costo a schermo era sempre «0,00 USD» (il vero 0,0026 $), «Richieste più
// care 5» sembrava un totale, il grafico diceva «50k» in italiano, un «·» restava in coda a capo, «Applica / presto» su due
// righe, e con una conversazione nuova in attesa la pagina mostrava la sessione precedente.

const chiamata = (o) => ({ nonInCache: 0, cacheLetta: 0, cacheScritta: 0, usciti: 0, ...o, ingresso: (o.nonInCache ?? 0) + (o.cacheLetta ?? 0) });
function rapporto(costo, care = 0) {
  return { chiamate: 6, chiamateLocali: 0, totali: chiamata({ nonInCache: 59_527, cacheLetta: 28_032, usciti: 362 }), tassoCache: 0.32,
    peso: { totale: 1, quote: {} }, costoDichiarato: costo, rotture: [],
    piuCare: Array.from({ length: care }, (_, k) => ({ origine: 'sessione', model: 'm', alle: 1_000 + k, peso: 1, quota: 0.2, ...chiamata({ nonInCache: 1000 - k }) })),
    sottoAgenti: { numero: 0, chiamate: 0, peso: 0, quota: 0, elenco: [] }, serie: { intervalloMs: 300_000, senzaIstante: 0, punti: [] }, consigli: [], modelli: [],
    riassunto: { chiamate: 6, tassoCache: 0.32, peso: 1, primaAlle: 1_000, ultimaAlle: 2_000, costoDichiarato: costo, rotture: 0, consigli: 0, quotaSottoAgenti: 0 } };
}
const spazi = (s) => (s == null ? s : String(s).replace(/[  ]/gu, ' '));
const costoDi = (c) => spazi(PANNELLO.vistaConsumo(rapporto(c)).costo);

test('CONSUMO-COSTO: le soglie, in italiano', () => {
  impostaLingua('it');
  assert.equal(costoDi(0), '0,00 USD', 'lo zero vero resta zero');
  assert.equal(costoDi(0.00005), 'meno di 0,0001 USD');
  assert.equal(costoDi(0.0026043), '0,0026 USD', 'il costo vero della prova dal vivo');
  assert.equal(costoDi(0.01), '0,01 USD');
  assert.equal(costoDi(1.234), '1,23 USD');
  assert.equal(costoDi(null), null, 'nessun costo dichiarato: niente costo, mai «0,00»');
});

test('CONSUMO-COSTO: le soglie, in inglese', () => {
  impostaLingua('en');
  assert.equal(costoDi(0), '$0.00');
  assert.equal(costoDi(0.00005), 'less than $0.0001');
  assert.equal(costoDi(0.0026043), '$0.0026');
  assert.equal(costoDi(0.01), '$0.01');
  assert.equal(costoDi(1.234), '$1.23');
  impostaLingua('it');
});

test('CONSUMO-COSTO: mai «0,00» quando il costo vero non è zero, per ogni ordine di grandezza', () => {
  impostaLingua('it');
  for (let e = -9; e <= 2; e++) for (const m of [1, 2.6, 9.99]) {
    const c = m * 10 ** e;
    assert.doesNotMatch(costoDi(c), /^0,00 USD$/u, String(c));
  }
});

test('CONSUMO-COSTO: una sola funzione, esportata, e nessun altro formato di valuta nelle superfici di Consumo', () => {
  assert.equal(typeof PANNELLO.fmtCosto, 'function');
  for (const f of ['consumo-pannello.js', 'consumo-pagina.js']) {
    const s = readFileSync(fileURLToPath(new URL(`../../src/components/${f}`, import.meta.url)), 'utf8');
    assert.ok((s.match(/style: 'currency'/gu) ?? []).length <= (f === 'consumo-pannello.js' ? 1 : 0), f);
  }
});

test('CONSUMO-CARE: il titolo dice quante sono nell elenco, non sembra un totale', () => {
  impostaLingua('it');
  assert.equal(typeof PANNELLO.titoloCare, 'function');
  assert.equal(PANNELLO.titoloCare(PANNELLO.vistaConsumo(rapporto(1, 5))), 'Le 5 richieste più care');
  assert.equal(PANNELLO.titoloCare(PANNELLO.vistaConsumo(rapporto(1, 1))), 'La richiesta più cara');
  impostaLingua('en');
  assert.equal(PANNELLO.titoloCare(PANNELLO.vistaConsumo(rapporto(1, 3))), 'The 3 most expensive requests');
  impostaLingua('it');
});

test('CONSUMO-GRAFICO: in italiano «mila» come il resto della pagina; in inglese «k» come il resto della pagina', () => {
  assert.equal(TESTI.it['grafico.mila'], '{n} mila');
  assert.equal(TESTI.it['grafico.mila'].replace('{n}', ''), TESTI.it['num.mila'].replace('{n}', ''));
  assert.equal(TESTI.en['grafico.mila'], TESTI.en['num.mila']);
});

test('CONSUMO-A-CAPO: nel pannello ogni «·» sta col pezzo che segue, mai in coda; la riga del piede resta com era', () => {
  impostaLingua('it');
  const doc = documento();
  const v = PANNELLO.vistaConsumo(rapporto(1));
  const r = PANNELLO.riassunto(doc, v, { aCapo: true });
  const figli = [...r.children];
  assert.equal(figli.at(-1).classList.contains('sep'), false);
  for (const f of figli) if (f.classList.contains('sep')) assert.fail('un «·» sciolto fra i pezzi');
  assert.deepEqual([...r.querySelectorAll('.pezzo')].map((p) => p.children[0]?.classList.contains('sep')), [true, true]);
  const riga = PANNELLO.riassunto(doc, v);
  assert.equal([...riga.children].filter((c) => c.classList.contains('sep')).length, 2);
  const css = readFileSync(fileURLToPath(new URL('../../src/styles/consumo-pannello.css', import.meta.url)), 'utf8');
  assert.match(css, /\.riassunto\{[^}]*clip-path:inset\(/u);
  assert.match(css, /\.btn-applica\{[^}]*white-space:nowrap/u);
  assert.doesNotMatch(css, /\.btn-applica\{[^}]*flex-direction:column/u);
});

test('CONSUMO-PAGINA-NUOVA: con una conversazione nuova in attesa, lo stato vuoto e nessuna lettura della sessione precedente', async () => {
  impostaLingua('it');
  const doc = documento();
  const schermo = doc.createElement('section');
  const radice = doc.createElement('div');
  schermo.append(radice);
  doc.body.append(schermo);
  const letture = [];
  const chat = [];
  const p = creaPaginaConsumo({ documento: doc, schermo, radice, timer: orologio().timer,
    leggi: async (id) => { letture.push(id); return rapporto(1); },
    sessioni: () => [{ sessionId: 's-prima', nome: 'Sessione di prima', avviataAlle: new Date().toISOString() }],
    sessioneCorrente: () => null, chatNuova: () => true, apriChat: (s) => chat.push(s.sessionId) });
  await p.apri(null);
  assert.deepEqual(letture, []);
  assert.match(radice.textContent, /Questa conversazione non ha ancora richieste/u);
  assert.doesNotMatch(radice.textContent, /Sessione di prima/u);
  assert.match(radice.querySelector('.scegli')?.textContent ?? '', /Conversazione nuova/u);
  radice.querySelector('[data-consumo-apri-chat]').dispatchEvent(new Event('click', { bubbles: true }));
  assert.deepEqual(chat, ['']);
  await p.apri('s-prima');
  assert.deepEqual(letture, ['s-prima'], 'scelta a mano, la sessione di prima si apre come sempre');
});
