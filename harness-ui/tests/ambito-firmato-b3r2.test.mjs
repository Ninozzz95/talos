/*
 * TALOS Cyber B3, giro 2 (16/12/2026), dalla verifica avversaria C:/T/cu-sb/cyber-verifica-3/VERIFICA-A2-B3.md, difetti (a)-(g) e
 *   il punto di B4 sulla seconda conferma. Prove ROSSE: ogni caso chiude una strada che la verifica ha aperto. Nessuna rete.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chiaviDiProva } from './aiuto/ambito-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const AF = await import(pathToFileURL(join(ROOT, 'src/kernel/ambito-firmato.mjs')).href);

const T0 = Date.parse('2026-12-16T12:00:00Z');
const GIORNO = 24 * 3600 * 1000;
const K = chiaviDiProva();

function mondo() {
  const txt = new Map();
  return { txt, registro: new Map(), risolviTxt: async (n) => { if (!txt.has(n)) throw new Error('ENOTFOUND'); return txt.get(n); },
    scarica: async (url) => ({ status: 404, url, text: async () => '' }) };
}
function provaPer(M, dominio, durata = 7 * GIORNO) {
  const g = AF.emettiGettone({ dominio, ora: T0, durataMs: durata, registro: M.registro });
  M.txt.set(`_talos.${dominio}`, [[AF.valoreAtteso(dominio, g.gettone)]]);
  return { dominio, metodo: 'dns-txt', gettone: g.gettone, scadenza: g.scadenza };
}
const base = (M, extra = {}) => ({ schema: AF.SCHEMA_AMBITO, id: 'b3r2', produzione: false, porte: [443],
  finestra: { da: '2026-12-16T00:00:00Z', a: '2026-12-20T00:00:00Z' },
  bersagli: [{ host: 'a.test', classe: 'attaccabile' }], prove: [provaPer(M, 'a.test')], ...extra });
const firma = (a) => AF.firmaAmbito(a, K.privata, K.keyId);
const verifica = (M, file, opz = {}) => AF.verificaAmbitoFirmato({ testo: typeof file === 'string' ? file : JSON.stringify(file),
  chiavePubblica: K.pubblica, risolviTxt: M.risolviTxt, scarica: M.scarica, registroGettoni: M.registro, ora: () => T0, ...opz });
const rifiuta = (p, motivo) => assert.rejects(p, (e) => { assert.equal(e.motivo, motivo, e.message); return true; });

test('R1 il laboratorio lo decide il kernel: nessuna rete dal chiamante, solo reti private fisse', async () => {
  const M = mondo();
  const file = firma(base(M, { bersagli: [{ ip: '8.8.8.8', classe: 'attaccabile' }], prove: [] }));
  for (const laboratorio of [['0.0.0.0/0'], ['::/0'], ['8.8.8.0/24'], [], ['10.231.78.0/24']]) {
    await rifiuta(verifica(M, file, { laboratorio }), 'laboratorio-dal-chiamante');
  }
  for (const r of ['0.0.0.0/0', '::/0', '8.8.8.0/24', '10.0.0.0/8', '100.64.0.0/10', '169.254.0.0/16']) assert.equal(AF.laboratorioAmmesso(r), false, r);
  for (const r of ['127.0.0.0/8', '10.231.78.0/24']) assert.equal(AF.laboratorioAmmesso(r), true, r);
  for (const r of AF.LABORATORIO_TALOS) assert.equal(AF.laboratorioAmmesso(r), true, r);
  const v = await verifica(M, file);
  assert.deepEqual(v.bloccati, [{ bersaglio: '8.8.8.8', motivo: 'prova-assente' }]);
  assert.ok(v.laboratorio.every((r) => AF.laboratorioAmmesso(r)), v.laboratorio.join(','));
});

test('R2 date solo ISO 8601 con Z o fuso esplicito; la finestra si calcola in UTC', async () => {
  const M = mondo();
  for (const [da, a] of [['2026-12-16T11:30:00', '2026-12-16T13:00:00'], ['Dec 16 2026', 'Dec 18 2026'], ['2026-12-16', '2026-12-18'],
    ['2026-02-30T00:00:00Z', '2026-12-18T00:00:00Z'], ['2026-12-16T00:00:00z', '2026-12-18T00:00:00Z'], ['2026-12-16T00:00:00+0100', '2026-12-18T00:00:00Z'],
    ['2026-12-16T24:00:00Z', '2026-12-18T00:00:00Z'], [1797379200000, '2026-12-18T00:00:00Z']]) {
    await rifiuta(verifica(M, firma(base(M, { finestra: { da, a } }))), 'finestra-non-valida');
  }
  await rifiuta(verifica(M, firma(base(M, { prove: [{ ...provaPer(M, 'a.test'), scadenza: '2026-12-20' }] }))), 'scadenza-non-valida');
  const tz = process.env.TZ;
  try {
    for (const zona of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
      process.env.TZ = zona;
      const v = await verifica(M, firma(base(M, { finestra: { da: '2026-12-16T12:30:00+01:00', a: '2026-12-16T07:30:00-05:00' } })));
      assert.deepEqual(v.finestra, { da: '2026-12-16T11:30:00.000Z', a: '2026-12-16T12:30:00.000Z' }, zona);
    }
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('R3 tetto alla scadenza dei gettoni (30 giorni) e alla durata dell ambito', async () => {
  const M = mondo();
  await rifiuta(verifica(M, firma(base(M, { prove: [{ ...provaPer(M, 'a.test'), scadenza: '2099-01-01T00:00:00Z' }] }))), 'scadenza-oltre-il-tetto');
  await rifiuta(verifica(M, firma(base(M, { prove: [{ ...provaPer(M, 'a.test'), scadenza: new Date(T0 + 30 * GIORNO + 1000).toISOString() }] }))), 'scadenza-oltre-il-tetto');
  await verifica(M, firma(base(M, { prove: [{ ...provaPer(M, 'a.test'), scadenza: new Date(T0 + 30 * GIORNO).toISOString() }] })));
  assert.throws(() => AF.emettiGettone({ dominio: 'a.test', ora: T0, durataMs: 31 * GIORNO }), /30/);
  await rifiuta(verifica(M, firma(base(M, { finestra: { da: '2026-12-16T00:00:00Z', a: '2027-01-15T00:00:01Z' } }))), 'finestra-non-valida');
  await verifica(M, firma(base(M, { finestra: { da: '2026-12-16T00:00:00Z', a: '2027-01-15T00:00:00Z' } })));
});

test('R4 suffissi pubblici dall elenco pubblico intero (ICANN e PRIVATE), letto da file con data e sha256', () => {
  const e = AF.elencoSuffissi();
  assert.equal(e.errore, undefined, e.errore);
  assert.ok(e.icann > 5000 && e.private > 2000, `${e.icann}/${e.private}`);
  assert.match(e.data, /^\d{4}-\d{2}-\d{2}$/);
  const testo = readFileSync(join(ROOT, 'src/kernel/dati/public_suffix_list.dat'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(testo).digest('hex'), e.sha256);
  const meta = JSON.parse(readFileSync(join(ROOT, 'src/kernel/dati/public_suffix_list.json'), 'utf8'));
  assert.equal(meta.sha256, e.sha256);
  for (const s of ['com.sg', 'co.kr', 's3.amazonaws.com', 'duckdns.org', 'r2.dev', 'eu.org', 'github.io', 'vercel.app',
    'co.uk', 'edu.au', 'ac.jp', 'it.com', 'qualcosa.ck', 'x.compute.amazonaws.com']) {
    assert.equal(AF.nomeDaProvare(s).errore, 'suffisso-pubblico', s);
  }
  assert.equal(AF.suffissoPubblico('com.sg'), 'icann');
  assert.equal(AF.suffissoPubblico('duckdns.org'), 'private');
  for (const n of ['example.com', 'mio.github.io', 'www.ck', 'bucket.s3.amazonaws.com', 'casa.duckdns.org']) assert.equal(AF.nomeDaProvare(n).errore, undefined, n);
});

test('R5 gli elenchi perProxy sono congelati', async () => {
  const M = mondo();
  const v = await verifica(M, firma(base(M)));
  for (const k of ['host', 'ip', 'porte']) {
    assert.ok(Object.isFrozen(v.perProxy[k]), k);
    assert.throws(() => v.perProxy[k].push('evil.com'), TypeError, k);
  }
  assert.deepEqual([...v.perProxy.host], ['a.test']);
});

test('R6 firma solo in base64 canonico; R7 keyId dentro la firma', async () => {
  const M = mondo();
  const F = firma(base(M));
  await verifica(M, F);
  for (const s of [F.signature + '==', F.signature + '\n', ` ${F.signature}`, F.signature.slice(0, 40) + ' ' + F.signature.slice(40),
    F.signature.replace(/=+$/u, ''), F.signature.replace(/\+/gu, '-').replace(/\//gu, '_')]) {
    if (s === F.signature) continue;
    await rifiuta(verifica(M, { ...F, signature: s }), 'firma-non-valida');
  }
  await rifiuta(verifica(M, { ...F, keyId: 'chiave-di-un-altro' }), 'firma-non-valida');
});

test('R8 (B4) produzione: la seconda conferma è un gettone monouso della carta, non l impronta che chiunque calcola', async () => {
  const M = mondo();
  const file = firma(base(M, { produzione: true }));
  const impronta = AF.improntaDelFileAmbito(file);
  await rifiuta(verifica(M, file, { secondaConferma: { impronta } }), 'produzione-senza-seconda-conferma');
  assert.throws(() => AF.emettiConfermaUmana({ impronta, origine: 'modello', ora: T0 }), /origin/i);
  assert.throws(() => AF.emettiConfermaUmana({ impronta: 'non-esadecimale', origine: 'carta-cli', ora: T0 }), /impronta|fingerprint/i);
  const altra = AF.emettiConfermaUmana({ impronta: AF.improntaDelFileAmbito(firma(base(M, { produzione: true, id: 'altro' }))), origine: 'carta-cli', ora: T0 });
  await rifiuta(verifica(M, file, { secondaConferma: altra }), 'produzione-senza-seconda-conferma');
  const veroNow = Date.now; Date.now = () => veroNow() - 10 * 60 * 1000; // l'ora la decide il kernel: si sposta il suo orologio
  let scaduta; try { scaduta = AF.emettiConfermaUmana({ impronta, origine: 'carta-interfaccia' }); } finally { Date.now = veroNow; }
  await rifiuta(verifica(M, file, { secondaConferma: scaduta }), 'produzione-senza-seconda-conferma');
  const c = AF.emettiConfermaUmana({ impronta, origine: 'carta-interfaccia', ora: T0 });
  assert.equal(Object.keys(c).join(','), 'gettone');
  await rifiuta(verifica(M, file, { secondaConferma: { gettone: c.gettone.slice(0, -1) + (c.gettone.endsWith('A') ? 'B' : 'A') } }), 'produzione-senza-seconda-conferma');
  const v = await verifica(M, file, { secondaConferma: c });
  assert.equal(v.produzione, true); assert.equal(v.soloNonDistruttive, true);
  await rifiuta(verifica(M, file, { secondaConferma: c }), 'produzione-senza-seconda-conferma');
});
