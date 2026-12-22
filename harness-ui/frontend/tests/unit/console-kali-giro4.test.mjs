/*
 * TALOS Cyber B5-UI giro 4 (16/12/2026), lato pagina: le cure della verifica avversaria.
 *   R3 il titolo di «Ferma tutto» dice il vero (spegne Kali e la sua rete, ferma l'installazione al passo dopo).
 *   R4 la barra dell'ambito mostra i siti che il kernel tiene chiusi (`bloccati`), invece di un ambito «attivo» muto.
 *   LINGUA-7-04 i plurali dopo un numero: scade, sommario, voci, catena con …One/…Many e tn().
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ambitoPerLaBarra, disegnaConsoleKali } from '../../src/components/console-kali.js';
import { impostaLingua, t } from '../../src/components/lingua.js';

function documentoFinto() {
  const nodo = (tag) => ({ tag, attributi: {}, figli: [], className: '', _testo: null,
    setAttribute(k, v) { this.attributi[k] = v; }, getAttribute(k) { return this.attributi[k]; }, addEventListener() {},
    append(...f) { this.figli.push(...f); },
    get textContent() { return this._testo ?? this.figli.map((f) => f.textContent).join(''); }, set textContent(v) { this._testo = String(v); } });
  return { createElement: nodo, createTextNode: (s) => ({ textContent: s }) };
}
const cerca = (n, prova, fuori = []) => { if (n && typeof n === 'object') { if (prova(n)) fuori.push(n); for (const f of n.figli ?? []) cerca(f, prova, fuori); } return fuori; };
const disegna = (dati) => disegnaConsoleKali(documentoFinto(), { stato: 'pronta', incastonata: true, terminale: [], ...dati });

test('R4 ambitoPerLaBarra tiene i siti bloccati; la barra li mostra', (prova) => {
  prova.after(() => impostaLingua('it'));
  const ambito = ambitoPerLaBarra({ nome: 'Negozio', produzione: false, bloccati: [{ bersaglio: 'shop.esempio.it', motivo: 'prova-assente' }] });
  assert.deepEqual(ambito.bloccati, ['shop.esempio.it']);
  impostaLingua('it');
  const radice = disegna({ ambito });
  const parte = cerca(radice, (n) => n.attributi?.['data-parte'] === 'bloccati');
  assert.equal(parte.length, 1);
  assert.equal(parte[0].textContent, '1 sito chiuso dal kernel: shop.esempio.it');
  impostaLingua('en');
  const due = disegna({ ambito: ambitoPerLaBarra({ nome: 'N', bloccati: [{ bersaglio: 'a.it' }, { bersaglio: 'b.it' }] }) });
  assert.equal(cerca(due, (n) => n.attributi?.['data-parte'] === 'bloccati')[0].textContent, '2 sites closed by the kernel: a.it, b.it');
  const nessuno = disegna({ ambito: ambitoPerLaBarra({ nome: 'N', bloccati: [] }) });
  assert.equal(cerca(nessuno, (n) => n.attributi?.['data-parte'] === 'bloccati').length, 0);
});

test('LINGUA-7-04 plurali: scade, sommario, voci e catena seguono il numero', (prova) => {
  prova.after(() => impostaLingua('it'));
  const ora = Date.parse('2026-12-16T10:00:00');
  const uno = ambitoPerLaBarra({ nome: 'N', finestra: { a: '2026-12-17T12:00:00' } }, ora);
  const molti = ambitoPerLaBarra({ nome: 'N', finestra: { a: '2026-12-20T12:00:00' } }, ora);
  const testo = (dati) => disegna(dati).textContent;
  impostaLingua('en');
  assert.match(testo({ ambito: uno }), /expires in 1 day ·/u);
  assert.match(testo({ ambito: molti }), /expires in 4 days ·/u);
  assert.match(testo({ ambito: uno, registro: { integra: true, totale: 1, voci: [] } }), /Signed log · 1 entry · .*1 entry.*Chain intact: 1 entry, signed/u);
  impostaLingua('it');
  assert.match(testo({ ambito: uno }), /scade tra 1 giorno ·/u);
  assert.match(testo({ ambito: molti, registro: { integra: true, totale: 3, voci: [] } }), /scade tra 4 giorni ·.*Registro firmato · 3 voci · .*Catena integra: 3 voci/u);
  assert.match(testo({ ambito: uno, registro: { integra: true, totale: 1, voci: [] } }), /Registro firmato · 1 voce · .*1 voce.*Catena integra: 1 voce, firmata/u);
});

test('R3 «Ferma tutto» dice il vero: spegne Kali (e la sua rete) e ferma l\'installazione al passo dopo', (prova) => {
  prova.after(() => impostaLingua('it'));
  impostaLingua('en');
  assert.match(t('cyber.barra.fermaTuttoTitolo'), /shuts Kali down/u);
  assert.match(t('cyber.barra.fermaTuttoTitolo'), /installation/u);
  impostaLingua('it');
  assert.match(t('cyber.barra.fermaTuttoTitolo'), /spegne Kali/u);
  assert.match(t('cyber.barra.fermaTuttoTitolo'), /installazione/u);
});
