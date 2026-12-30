// @ts-check
/*
 * EV-1, lotto D (forma FORMA-CODICE-EV1-027-2026-12-06.md, righe 50-53): magazzino, registro, firme.
 * In `<dati>/evoluzione/`: `oggetti/sha256-…` (temporaneo + rinomina), `creazioni/<id>/storia.jsonl` in sola aggiunta (divisa solo
 * su `\n`), `registro.jsonl` a catena; impronta ricontrollata a ogni lettura → quarantena e ultima buona ATTIVA; mai cancellate v1,
 * attiva, ultima buona. Firme: formato, verifica e porta del firmatore; senza firmatore `firma: null`; mai la chiave `.env`.
 * Fonti: hermes-agent-2026-12-02/tools/skill_ledger.py:1-8 (registro JSONL, blob sha256, ritorno indietro).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, realpathSync, truncateSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { creaMagazzino, ErroreDelMagazzino } from '../src/evoluzione/magazzino.mjs';
import { creaRegistro, verificaCatena, righeIntere } from '../src/evoluzione/registro.mjs';
import { firmaDelManifesto, verificaFirma, chiaveDelDispositivo, contenutoFirmato } from '../src/evoluzione/firme.mjs';
import { impronta, improntaDelManifesto } from '../src/evoluzione/impronte.mjs';
import { TETTI } from '../src/evoluzione/tetti.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { manifestoV1 } from './aiuto/manifesto-v1.mjs';

function cartella(t) {
  const c = realpathSync(mkdtempSync(join(tmpdir(), 'talos-ev1-dm-')));
  t.after(() => rimuoviCartellaDiProvaAttesa(c));
  return c;
}
const ID = 'crz_prova01';
const manifesto = (v, extra = {}) => manifestoV1({ id: ID, versione: v, nome: `prova ${v}`, ...extra });

test('EVD-M-01: un oggetto si scrive per impronta in oggetti/sha256-…, senza file temporanei rimasti, e si rilegge', async (t) => {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati });
  const imp = await m.metti('ciao mondo');
  assert.match(imp, /^sha256:[0-9a-f]{64}$/u);
  assert.deepEqual(readdirSync(join(dati, 'evoluzione', 'oggetti')), [`sha256-${imp.slice(7)}`]);
  assert.equal(m.prendi(imp).toString('utf8'), 'ciao mondo');
  assert.equal(await m.metti('ciao mondo'), imp, 'stesso contenuto, stesso oggetto');
  const j = await m.mettiJson({ b: 1, a: [1, 2] });
  assert.equal(j, impronta({ a: [1, 2], b: 1 }), 'l oggetto JSON ha l impronta canonica');
  assert.deepEqual(m.prendiJson(j), { a: [1, 2], b: 1 });
});

test('EVD-M-02 rossa: un byte cambiato in un oggetto → errore alla lettura, la versione va in quarantena e l ultima buona torna ATTIVA', async (t) => {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati });
  const v1 = await m.aggiungiVersione(ID, { manifesto: manifesto(1), documento: { root: 'a' } });
  await m.segnaAttiva(ID, v1.versione, { origine: 'carta' });
  await m.segnaBuona(ID, v1.versione);
  const v2 = await m.aggiungiVersione(ID, { manifesto: manifesto(2), documento: { root: 'b' } });
  await m.segnaAttiva(ID, v2.versione, { origine: 'carta' });
  assert.equal(m.puntatori(ID).attiva, 2);
  const file = join(dati, 'evoluzione', 'oggetti', `sha256-${v2.impronta.slice(7)}`);
  const byte = readFileSync(file);
  byte[2] ^= 1;
  writeFileSync(file, byte);
  assert.throws(() => m.prendi(v2.impronta), (e) => e instanceof ErroreDelMagazzino && e.codice === 'improntaDiversa');
  const letta = (await m.leggiVersione(ID, 2));
  assert.equal(letta.ok, false);
  assert.equal(letta.codice, 'improntaDiversa');
  const p = m.puntatori(ID);
  assert.deepEqual(p.quarantena, [2]);
  assert.equal(p.attiva, 1, 'l ultima buona torna ATTIVA');
  assert.equal(p.ultimaBuona, 1);
  const ultima = m.storia(ID).voci.at(-1);
  assert.equal(ultima.tipo, 'attiva');
  assert.equal(ultima.origine, 'ritorno-automatico');
  assert.equal((await m.leggiVersione(ID, 1)).ok, true);
  assert.deepEqual((await m.leggiVersione(ID, 1)).documento, { root: 'a' });
  /* una quarantena è già scritta: rileggere non la ripete */
  const prima = m.storia(ID).voci.length;
  (await m.leggiVersione(ID, 2));
  assert.equal(m.storia(ID).voci.length, prima);
});

test('EVD-M-03 rossa: storia tagliata a metà → letta fino all ultima riga intera; la prossima aggiunta resta leggibile', async (t) => {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati });
  await m.aggiungiVersione(ID, { manifesto: manifesto(1, { descrizione: 'a b' }) });
  await m.aggiungiVersione(ID, { manifesto: manifesto(2) });
  const file = join(dati, 'evoluzione', 'creazioni', ID, 'storia.jsonl');
  const intero = statSync(file).size;
  truncateSync(file, intero - 7);
  const s = m.storia(ID);
  assert.equal(s.voci.length, 1);
  assert.equal(s.troncata, true);
  assert.equal(m.puntatori(ID).versioni.length, 1);
  await m.aggiungiVersione(ID, { manifesto: manifesto(2) });
  const dopo = m.storia(ID);
  assert.equal(dopo.voci.length, 2);
  assert.equal(dopo.troncata, false);
  assert.equal(dopo.scartate, 0);
});

test('EVD-M-04: v1, attiva e ultima buona non si possono togliere; il magazzino non ha un cancella', async (t) => {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati });
  for (let v = 1; v <= 4; v += 1) await m.aggiungiVersione(ID, { manifesto: manifesto(v) });
  await m.segnaAttiva(ID, 2, { origine: 'carta' });
  await m.segnaBuona(ID, 2);
  await m.segnaAttiva(ID, 3, { origine: 'carta' });
  assert.deepEqual([1, 2, 3, 4].map((v) => m.puoRimuovere(ID, v).ok), [false, false, false, true]);
  assert.equal(m.puoRimuovere(ID, 1).codice, 'versioneProtetta');
  assert.equal(Object.keys(m).some((k) => /cancell|rimuovi|elimina|delete|remove/iu.test(k) && k !== 'puoRimuovere'), false);
});

test('EVD-M-05: id non valido rifiutato; magazzino pieno rifiutato; avviso all 80 per cento', async (t) => {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati, tetti: { ...TETTI, magazzinoByte: 100 } });
  assert.throws(() => m.storia('../fuori'), (e) => e instanceof ErroreDelMagazzino && e.codice === 'idNonValido');
  await assert.rejects(async () => await m.aggiungiVersione('crz_a/b', { manifesto: manifesto(1) }), (e) => e.codice === 'idNonValido');
  await m.metti('x'.repeat(79));
  assert.equal(m.occupazione().avviso, false);
  await m.metti('y'.repeat(2));
  assert.equal(m.occupazione().avviso, true);
  await assert.rejects(async () => await m.metti('z'.repeat(30)), (e) => e instanceof ErroreDelMagazzino && e.codice === 'magazzinoPieno');
  assert.equal(TETTI.magazzinoByte, 5 * 1024 ** 3);
  assert.equal(TETTI.avvisoMagazzino, 0.8);
});

test('EVD-R-01 rossa: registro a catena; una riga cambiata → verificaCatena la indica', async (t) => {
  const dati = cartella(t);
  const r = creaRegistro({ cartellaDati: dati });
  for (let i = 0; i < 4; i += 1) await r.aggiungi({ tipo: 'prova', i, testo: i === 1 ? 'a b' : 'x' });
  const file = join(dati, 'evoluzione', 'registro.jsonl');
  const v = verificaCatena(readFileSync(file, 'utf8'));
  assert.deepEqual(v, { ok: true, righe: 4, rotte: [], troncata: false });
  const righe = readFileSync(file, 'utf8').split('\n');
  assert.equal(JSON.parse(righe[0]).precedente, null);
  righe[2] = righe[2].replace('"i":2', '"i":7');
  writeFileSync(file, righe.join('\n'));
  const rotta = r.verifica();
  assert.equal(rotta.ok, false);
  assert.deepEqual(rotta.rotte, [2, 3], 'la riga cambiata e la successiva che non la riconosce');
  /* chi riscrive la riga ricalcolando la sua impronta non sfugge: la riga dopo non la riconosce */
  const falsa = JSON.parse(righe[2]);
  const { propria: _p, firma: _f, ...corpo } = falsa;
  righe[2] = JSON.stringify({ ...corpo, propria: impronta(corpo), firma: null });
  writeFileSync(file, righe.join('\n'));
  assert.deepEqual(r.verifica().rotte, [3]);
});

test('EVD-R-02: registro tagliato a metà → righe intere lette, coda segnata, la prossima aggiunta si attacca all ultima intera', async (t) => {
  const dati = cartella(t);
  const r = creaRegistro({ cartellaDati: dati });
  await r.aggiungi({ tipo: 'a' });
  await r.aggiungi({ tipo: 'b' });
  const file = join(dati, 'evoluzione', 'registro.jsonl');
  truncateSync(file, statSync(file).size - 5);
  assert.deepEqual(verificaCatena(readFileSync(file, 'utf8')), { ok: true, righe: 1, rotte: [], troncata: true });
  await r.aggiungi({ tipo: 'c' });
  assert.deepEqual(r.verifica(), { ok: true, righe: 2, rotte: [], troncata: false });
  assert.deepEqual(r.leggi().righe.map((x) => x.evento.tipo), ['a', 'c']);
  /* si divide solo su \n: U+2028 e \r restano dentro la riga */
  assert.deepEqual(righeIntere('a b\r\nc\nd'), { intere: ['a b\r', 'c'], coda: 'd' });
  appendFileSync(file, '\n');
  assert.equal(r.verifica().ok, false, 'una riga vuota in mezzo non è una riga valida');
});

test('EVD-F-01: senza firmatore il manifesto è «senza firma» e vale la catena delle impronte', () => {
  assert.equal(firmaDelManifesto(manifesto(1), null), null);
  assert.equal(verificaFirma({ ...manifesto(1), firma: null }), 'senza-firma');
});

test('EVD-F-02: con la porta del firmatore: Ed25519 sull impronta del manifesto, qui, altrove, sconosciuta, non valida', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const altra = generateKeyPairSync('ed25519');
  const chiave = chiaveDelDispositivo(publicKey);
  assert.match(chiave, /^dispositivo:[A-Za-z0-9+/=]+$/u);
  const firmatore = { chiave, firma: (byte) => sign(null, byte, privateKey) };
  const m = manifesto(1);
  const firma = firmaDelManifesto(m, firmatore);
  assert.equal(firma?.alg, 'Ed25519');
  assert.equal(firma?.chiave, chiave);
  // giudice 16/12 09:15, condizione 1: la firma copre anche l'algoritmo (etichetta + alg + custodia, poi l'impronta)
  assert.ok(sign(null, contenutoFirmato('Ed25519', undefined, Buffer.from(improntaDelManifesto(m), 'utf8')), privateKey).equals(Buffer.from(firma.valore, 'base64')));
  assert.ok(!sign(null, Buffer.from(improntaDelManifesto(m), 'utf8'), privateKey).equals(Buffer.from(firma.valore, 'base64')), 'mai i byte nudi');
  const firmato = { ...m, firma };
  assert.equal(verificaFirma(firmato, { chiaviDiQuestoPC: [chiave] }), 'firmata-qui');
  assert.equal(verificaFirma(firmato, { chiaviConosciute: [chiave] }), 'firmata-altrove');
  assert.equal(verificaFirma(firmato, {}), 'chiave-sconosciuta');
  assert.equal(verificaFirma({ ...firmato, nome: 'cambiato' }, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida');
  assert.equal(verificaFirma({ ...firmato, impronte: { x: 1 } }, { chiaviDiQuestoPC: [chiave] }), 'firmata-qui', 'impronte e firma fuori dal firmato');
  const falsa = { ...firmato, firma: { ...firma, chiave: chiaveDelDispositivo(altra.publicKey) } };
  assert.equal(verificaFirma(falsa, { chiaviDiQuestoPC: [falsa.firma.chiave] }), 'firma-non-valida');
  assert.throws(() => firmaDelManifesto(m, { chiave: 'x' }), TypeError);
});

test('EVD-F-03: il registro firma le righe con la stessa porta; la firma non entra nella catena delle impronte', async (t) => {
  const dati = cartella(t);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const chiave = chiaveDelDispositivo(publicKey);
  const r = creaRegistro({ cartellaDati: dati, firmatore: { chiave, firma: (b) => sign(null, b, privateKey) } });
  await r.aggiungi({ tipo: 'a' });
  const riga = r.leggi().righe[0];
  assert.equal(riga.firma.alg, 'Ed25519');
  assert.equal(r.verifica({ chiaviDiQuestoPC: [chiave] }).ok, true);
});

test('EVD-F-04: nessun file di Evolution tocca la chiave .env delle ricevute', () => {
  for (const nome of ['magazzino', 'registro', 'firme']) {
    const testo = readFileSync(new URL(`../src/evoluzione/${nome}.mjs`, import.meta.url), 'utf8');
    assert.doesNotMatch(testo, /harness-receipt-keypair|\.env\b|process\.env/u, nome);
  }
});
