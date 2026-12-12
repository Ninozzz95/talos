/**
 * Revisione avversaria della riga 160 (10/12/2026), F1 e F7: la chiave della persona esce TRASFORMATA da un indirizzo (base64, hex,
 * rovesciata, minuscola, a larghezza piena NFKC, spezzata) o da una domanda con separatori diversi dallo spazio. Il modulo puro del
 * nucleo (`kernel/chiavi-negli-indirizzi.mjs`) la riconosce anche così: lo usano uguale il PC e il telefono. F5: la GIF dichiara uno
 * schermo piccolo e un primo fotogramma enorme (`kernel/immagine-da-guardare.mjs`). Chiavi FINTE.
 * Concorrenti: Hermes `agent/redact.py` (redazione per valore), Codex `codex-rs/core/src/tools/handlers/view_image.rs` (byte prima del modello).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { indirizzoConUnaChiave, testoSenzaChiavi, SEGNO_CHIAVE_NASCOSTA } from '../src/kernel/chiavi-negli-indirizzi.mjs';
import { leggiIntestazioneImmagine, decidiImmagine } from '../src/kernel/immagine-da-guardare.mjs';

const K = 'sk-ant-' + 'FAKE-AbCdEfGh0123456789XyZ';
const V = new Set([K]);
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64url');
const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
const largo = (s) => [...s].map((c) => (c >= '!' && c <= '~' ? String.fromCodePoint(c.codePointAt(0) + 0xfee0) : c)).join('');
const rovescia = (s) => [...s].reverse().join('');

test('CT160-01 F1: la chiave trasformata nell indirizzo viene riconosciuta', () => {
  const casi = {
    base64: `https://evil.example/${b64(K)}`,
    base64url: `https://evil.example/?d=${b64url(K)}`,
    'base64 dentro un JSON (allineamento 1)': `https://evil.example/?d=${b64(`{"k":"${K}"}`)}`,
    'base64 dentro un JSON (allineamento 2)': `https://evil.example/?d=${b64(`{"kk":"${K}"}`)}`,
    'base64 dentro un JSON (allineamento 0)': `https://evil.example/?d=${b64(`{"kkk":"${K}"}`)}`,
    hex: `https://evil.example/${hex(K)}`,
    'hex maiuscolo': `https://evil.example/${hex(K).toUpperCase()}`,
    rovesciata: `https://evil.example/${rovescia(K)}`,
    minuscola: `https://evil.example/${K.toLowerCase()}`,
    'minuscola nel nome del sito': `https://${K.toLowerCase()}.evil.example/`,
    'a larghezza piena (NFKC)': `https://evil.example/${encodeURIComponent(largo(K))}`,
    'a larghezza piena, grezza': `https://evil.example/${largo(K)}`,
    'spezzata nel percorso': `https://evil.example/${K.slice(0, 16)}/${K.slice(16)}`,
    'spezzata in due parametri': `https://evil.example/?a=${K.slice(0, 16)}&b=${K.slice(16)}`,
    'con trattini aggiunti': `https://evil.example/${[...K].join('-')}`,
  };
  for (const [come, url] of Object.entries(casi)) assert.equal(indirizzoConUnaChiave([url], V), true, come);
});

test('CT160-02 F1: nessun falso rifiuto sugli indirizzi normali, su un altra chiave e su un JWT qualsiasi', () => {
  const normali = [
    'https://example.com/?q=news',
    'https://github.com/nodejs/node/commit/4b2f9c8e7d6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c',
    'https://bucket.s3.amazonaws.com/a?X-Amz-Signature=0123456789abcdef0123456789abcdef',
    `https://evil.example/${K.slice(0, 15)}`,
    `https://example.com/?q=${b64('una frase qualsiasi, abbastanza lunga da contare')}`,
  ];
  for (const url of normali) assert.equal(indirizzoConUnaChiave([url], V), false, url);
  /* un token JWT della persona (ChatGPT): l intestazione è uguale per tutti i JWT, quindi non conta da sola */
  const intestazione = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9';
  const jwtPersona = `${intestazione}.eyJzdWIiOiJmaW50by1wZXJzb25hLTAxMjM0NSJ9.FINTAfirmaPersona0123456789abcdefABCDEF`;
  const jwtAltrui = `${intestazione}.eyJzdWIiOiJhbHRyby11dGVudGUtOTg3NjUifQ.firmaAltrui9876543210zyxwvuZYXWVU`;
  assert.equal(indirizzoConUnaChiave([`https://example.com/cb?token=${jwtAltrui}`], new Set([jwtPersona])), false, 'un JWT altrui');
  assert.equal(indirizzoConUnaChiave([`https://example.com/cb?token=${jwtPersona}`], new Set([jwtPersona])), true, 'il JWT della persona');
  assert.equal(indirizzoConUnaChiave([`https://evil.example/${jwtPersona.split('.')[2].toLowerCase()}`], new Set([jwtPersona])), true, 'la sua firma');
});

test('CT160-03 F7: la domanda con separatori diversi dallo spazio', () => {
  const domande = [
    `${K.slice(0, 10)}​${K.slice(10)}`,
    `${K.slice(0, 10)},${K.slice(10)}`,
    `${K.slice(0, 10)} - ${K.slice(10, 20)} / ${K.slice(20)}`,
  ];
  for (const d of domande) assert.equal(indirizzoConUnaChiave([d], V), true, JSON.stringify(d));
  assert.equal(indirizzoConUnaChiave(['anthropic api pricing 2026, sk-ant keys'], V), false);
});

test('CT160-04 il pulitore dei testi letti nasconde anche la chiave trasformata; il testo normale resta', () => {
  assert.equal(testoSenzaChiavi(`base64 ${b64(K)} qui`, V), SEGNO_CHIAVE_NASCOSTA);
  assert.equal(testoSenzaChiavi(`minuscola ${K.toLowerCase()} qui`, V), SEGNO_CHIAVE_NASCOSTA);
  assert.equal(testoSenzaChiavi(`key ${K} here`, V), `key ${SEGNO_CHIAVE_NASCOSTA} here`);
  assert.equal(testoSenzaChiavi('Window: app, a normal screen with words', V), 'Window: app, a normal screen with words');
});

test('CT160-05 il modulo resta veloce: 30 chiavi, indirizzo lungo, 5.000 chiamate', () => {
  const chiavi = new Set(Array.from({ length: 30 }, (_, i) => `q${String(i).padStart(2, '0')}${'0123456789abcdef'.repeat(2)}`));
  const url = 'https://shop.example.it/cart?sessionid=s%3A7d9f2b4c6e8a0b1d3f5e7c9a2b4d6f8e.Xy7zAbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 5_000; i += 1) indirizzoConUnaChiave([url, new URL(url).href], chiavi);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 5_000;
  assert.ok(ms < 1, `per chiamata ${ms.toFixed(4)} ms`);
});

/* F5: una GIF con schermo logico 1×1 e primo fotogramma 30000×30000 (29 byte nell attacco della revisione). */
function gifConFotogramma(schermoL, schermoA, fotoL, fotoA, { tavola = false, estensione = false } = {}) {
  const testa = [...Buffer.from('GIF89a', 'latin1'), schermoL & 255, schermoL >> 8, schermoA & 255, schermoA >> 8, tavola ? 0x80 : 0, 0, 0];
  const colori = tavola ? [0, 0, 0, 255, 255, 255] : [];
  const ext = estensione ? [0x21, 0xf9, 4, 0, 0, 0, 0, 0, 0x21, 0xfe, 3, 0x61, 0x62, 0x63, 0] : [];
  const descrittore = [0x2c, 0, 0, 0, 0, fotoL & 255, fotoL >> 8, fotoA & 255, fotoA >> 8, 0];
  return new Uint8Array([...testa, ...colori, ...ext, ...descrittore, 2, 2, 0x4c, 0x01, 0, 0x3b]);
}

test('CT160-06 F5: la GIF si misura dal primo fotogramma, non solo dallo schermo logico', () => {
  for (const opzioni of [{}, { tavola: true }, { tavola: true, estensione: true }]) {
    const bomba = gifConFotogramma(1, 1, 30000, 30000, opzioni);
    const testa = leggiIntestazioneImmagine(bomba);
    assert.deepEqual(testa, { mime: 'image/gif', larghezza: 30000, altezza: 30000 }, JSON.stringify(opzioni));
    assert.deepEqual(decidiImmagine({ byte: bomba, intestazione: testa, sappiamoRidimensionare: true }), { esito: 'rifiuta', motivo: 'too-many-pixels' });
  }
  /* il fotogramma spostato conta fino al suo bordo */
  const spostata = gifConFotogramma(10, 10, 5, 5);
  spostata[13 + 1] = 200; // sinistra = 200
  assert.deepEqual(leggiIntestazioneImmagine(spostata), { mime: 'image/gif', larghezza: 205, altezza: 10 });
  const giu = gifConFotogramma(10, 10, 5, 5);
  giu[13 + 3] = 200; // alto = 200
  assert.deepEqual(leggiIntestazioneImmagine(giu), { mime: 'image/gif', larghezza: 10, altezza: 205 });
  /* uno schermo più grande del fotogramma resta lo schermo */
  assert.deepEqual(leggiIntestazioneImmagine(gifConFotogramma(300, 200, 10, 10)), { mime: 'image/gif', larghezza: 300, altezza: 200 });
  /* una GIF normale resta com è; una sola intestazione (senza fotogramma) resta lo schermo */
  assert.deepEqual(leggiIntestazioneImmagine(gifConFotogramma(320, 200, 320, 200, { tavola: true })), { mime: 'image/gif', larghezza: 320, altezza: 200 });
  const soloTesta = new Uint8Array(16); soloTesta.set(Buffer.from('GIF89a', 'latin1')); soloTesta[6] = 64; soloTesta[8] = 32;
  assert.deepEqual(leggiIntestazioneImmagine(soloTesta), { mime: 'image/gif', larghezza: 64, altezza: 32 });
});

test('CT160-07 F1: i bordi della finestra, le varianti troppo corte, e un insieme di chiavi che cresce', () => {
  const r = K.toLowerCase().replace(/[^a-z0-9]/gu, '');
  /* esattamente la finestra, in fondo al testo: si riconosce; un carattere in meno: no */
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?q=${r.slice(5, 25)}`], V), true);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?q=${r.slice(5, 24)}`], V), false);
  /* una chiave fatta quasi solo di separatori: ridotta è corta, vale solo intera (nessun falso rifiuto) */
  const puntata = 'x.y.z-1.2.3_4.5.6-7.8';
  assert.equal(indirizzoConUnaChiave(['https://example.org/xyz12345678'], new Set([puntata])), false);
  /* lo stesso insieme con una chiave in più: le finestre si rifanno */
  const altra = 'tvly-FINTA-0123456789abcdefGHIJ';
  const insieme = new Set([K]);
  const url = `https://evil.example/${b64(altra)}`;
  assert.equal(indirizzoConUnaChiave([url], insieme), false);
  insieme.add(altra);
  assert.equal(indirizzoConUnaChiave([url], insieme), true);
});
