/*
 * Riga 8 (PC 0.2.7), giro 2 di cura, revisore della PARITA (punti 7 e 8): il chip non offre Riprova dopo 413/507, il pannello dello spazio conta
 * i file non ancora mandati, «1 file» e mai «1 files», la lingua resta dopo una pulizia, la riga al modello usa il nome della vista.
 * Un documento finto e minimo: niente browser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function elemento(tag) {
  const el = {
    tag, className: '', textContent: '', title: '', type: '', dataset: {}, style: {}, attributi: {}, figli: [], ascolti: {},
    classList: { toggle() {} },
    setAttribute(k, v) { this.attributi[k] = v; },
    addEventListener(nome, fn) { this.ascolti[nome] = fn; },
    append(...f) { this.figli.push(...f); },
    prepend(...f) { this.figli.unshift(...f); },
    replaceChildren(...f) { this.figli = f; },
  };
  return el;
}
globalThis.document ??= { createElement: elemento, createElementNS: (_ns, tag) => elemento(tag) };
const testi = (el) => [el.textContent, ...el.figli.flatMap(testi)].filter(Boolean);

const { chipCaricamento, disegnaPannelloAllegati } = await import('../../src/components/allegati-grandi.js');
const { nomeNellaVista } = await import('../../../src/nome-nella-vista.mjs');

test('PARITA-G2-01 dopo un 413 o un 507 il menu del chip offre solo Annulla; dopo una caduta di rete Riprova e Annulla', () => {
  const menu = [];
  const stato = { fase: 'errore', inviati: 5, totale: 10, definitivo: true };
  const chip = chipCaricamento({ nome: 'x.bin', stato, tr: (k) => k, onAnnulla() {}, onRiprova() {}, apriMenu: (_a, voci) => menu.push(voci.map((v) => v.id)) });
  const altro = chip.figli.find((f) => f.className === 'talos-allegati__altro');
  altro.ascolti.click({ stopPropagation() {} });
  stato.definitivo = false;
  altro.ascolti.click({ stopPropagation() {} });
  chip.ascolti.contextmenu({ preventDefault() {}, clientX: 1, clientY: 1 });
  assert.deepEqual(menu, [['annulla'], ['riprova', 'annulla'], ['riprova', 'annulla']]);
});

test('PARITA-G2-02 il pannello: «1 file», i file non ancora mandati contano e si dicono, la lingua resta dopo una pulizia', async () => {
  const GB = 1024 ** 3;
  const uso = { byte: 1.5 * GB, tetto: 20 * GB, file: 1, liberiSulDisco: null, liberiMinimi: 0, perChat: [{ sessionId: 's1', titolo: 'T', file: 1, byte: 1.5 * GB }], senzaChat: { file: 1, byte: 12 } };
  const tr = (k, v = {}) => `${k}${Object.keys(v).length ? ` ${JSON.stringify(v)}` : ''}`;
  const contenitore = elemento('div');
  const opzioni = { apiGet: async () => uso, apiPost: async () => ({}), tr, grandezza: (b) => `${b} B`, conferma: async () => true, locale: 'ar-EG' }; // una lingua che nessuna macchina di prova ha di serie
  await disegnaPannelloAllegati(contenitore, opzioni);
  const prima = testi(contenitore);
  const gb15 = `${new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 }).format(1.5)} GB`;
  assert.ok(prima.some((t) => t.startsWith('app.settings.attachments.usedOne') && t.includes(`"usati":"${gb15}"`)), prima.join('\n'));
  assert.ok(prima.some((t) => t.startsWith('app.settings.attachments.chatSizeOne')), 'una chat con un file: la chiave del singolare');
  assert.ok(prima.some((t) => t.startsWith('app.settings.attachments.notSentOne') && t.includes('"grandezza":"12 B"')), 'i file non ancora mandati si dicono');
  assert.ok(!prima.some((t) => t === 'app.settings.attachments.none'));
  /* la pulizia di una chat ridisegna con la stessa lingua, non con quella della macchina */
  const togli = contenitore.figli.find((f) => f.tag === 'ul').figli[0].figli.find((f) => f.tag === 'button');
  await togli.ascolti.click();
  assert.ok(testi(contenitore).some((t) => t.includes(`"usati":"${gb15}"`)), testi(contenitore).join('\n'));
  /* senza chat e senza file in attesa: «nessuna chat», col plurale per due */
  await disegnaPannelloAllegati(contenitore, { ...opzioni, apiGet: async () => ({ ...uso, file: 2, perChat: [], senzaChat: { file: 0, byte: 0 } }) });
  const vuoto = testi(contenitore);
  assert.ok(vuoto.includes('app.settings.attachments.none'));
  assert.ok(vuoto.some((t) => t.startsWith('app.settings.attachments.usedMany {')));
});

test('PARITA-G2-03 la riga al modello usa il nome che il file ha nella vista (v1..finale.docx, Report...pdf, nul .log, NFD da Mac)', () => {
  const casi = [['v1..finale.docx', 'v1.finale.docx'], ['Report...pdf', 'Report.pdf'], ['nul .log', '_nul .log'], ['Résumé.pdf', 'Résumé.pdf'], ['dati (1).csv', 'dati (1).csv']];
  for (const [archivio, vista] of casi) assert.equal(nomeNellaVista(archivio), vista, archivio);
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  assert.match(app, /perIlModello\('promptAttachmentLine', \{ nome: nomeNellaVista\(a\.nome\),/u, 'la riga «file: $TALOS_ALLEGATI/<nome>» passa dal nome della vista');
});

test('PARITA-G2-04 i testi nuovi in inglese e in italiano; il consiglio del 507 indica la scheda vera delle Impostazioni', () => {
  const dizionario = readFileSync(new URL('../../src/i18n/testi/app.js', import.meta.url), 'utf8');
  for (const chiave of ['attachments.diskLow', 'attachments.openSpace', 'settings.attachments.usedOne', 'settings.attachments.chatSizeOne', 'settings.attachments.notSentMany', 'settings.attachments.notSentOne', 'settings.attachments.usedMany', 'settings.attachments.chatSizeMany']) {
    assert.equal(dizionario.split(`'${chiave}':`).length - 1, 2, chiave);
  }
  assert.match(dizionario, /'attachments\.storeFull': 'The space for attached files is full\. Delete attachments you no longer need in Settings › Security and privacy › Attachment space/u);
  assert.match(dizionario, /'attachments\.storeFull': 'Lo spazio per i file allegati è pieno\. Elimina gli allegati che non servono più in Impostazioni › Sicurezza e privacy › Spazio degli allegati/u);
});
