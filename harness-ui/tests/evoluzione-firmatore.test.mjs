/*
 * EV firmatore (Q16, giudice 16/12 09:15), condizioni 4 e 5:
 *  4. la chiave sta nel TPM (Microsoft Platform Crypto Provider, CNG) e NON si esporta;
 *  5. senza TPM si ripiega su una chiave software protetta da DPAPI, con un AVVISO (en + it) nello stato, mai in silenzio.
 * L'aiutante di Windows si sostituisce con un finto (`esegui`) salvo la prova dal vivo, che gira SOLO con
 * TALOS_FIRMATORE_TPM_VERO=1 e usa una chiave «TALOS-PROVA-EV-…» che cancella alla fine.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { firmaDiByteAsincrona, verificaFirmaDiByte } from '../src/evoluzione/firme.mjs';
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const BYTE = Buffer.from('impronta', 'utf8');
const AIUTANTE = new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url);

/** Un TPM finto: tiene la chiave privata P-256 nel test e risponde come `firmatore-windows.ps1`. */
function tpmFinto({ assente = false } = {}) {
  const chiavi = new Map();
  const chiamate = [];
  const esegui = (azione, { nome, ingresso } = {}) => {
    chiamate.push(azione);
    if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`DPAPI:${ingresso}`).toString('base64') };
    if (azione === 'svela') return { ok: true, valore: Buffer.from(ingresso, 'base64').toString().slice(6) };
    if (assente) return { ok: false, codice: 'cng', hresult: '0x80090035', dettaglio: 'NTE_DEVICE_NOT_FOUND' }; // 0x80090030 = not ready, retried (cure-3 K1-b)
    if (azione === 'crea') {
      if (!chiavi.has(nome)) chiavi.set(nome, generateKeyPairSync('ec', { namedCurve: 'P-256' }));
      const jwk = chiavi.get(nome).publicKey.export({ format: 'jwk' });
      const blob = Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
      return { ok: true, creata: true, pubblica: blob.toString('base64') };
    }
    if (azione === 'firma') {
      return { ok: true, valore: sign('sha256', Buffer.from(ingresso, 'base64'), { key: chiavi.get(nome).privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') };
    }
    return { ok: false, codice: 'errore' };
  };
  return { esegui, chiamate };
}

test('EVT-01 (condizione 4): l aiutante crea la chiave nel Platform Crypto Provider con ExportPolicy None, solo per firmare', () => {
  const ps = readFileSync(AIUTANTE, 'utf8');
  assert.match(ps, /New-Object Security\.Cryptography\.CngProvider\('Microsoft Platform Crypto Provider'\)/u);
  assert.match(ps, /\$p\.Provider = \$prov/u);
  assert.match(ps, /\$p\.ExportPolicy = \[Security\.Cryptography\.CngExportPolicies\]::None/u);
  assert.match(ps, /\[Security\.Cryptography\.CngAlgorithm\]::ECDsaP256/u);
  assert.doesNotMatch(ps, /AllowPlaintextExport|AllowExport|AllowArchiving/u);
});

test('EVT-02: il firmatore TPM passa dalla porta: ES256, custodia tpm, verificabile, alg dentro il firmato', async () => {
  const finto = tpmFinto();
  const f = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-finto', esegui: finto.esegui });
  assert.equal(f.custodia, 'tpm');
  const firma = await firmaDiByteAsincrona(BYTE, f);
  assert.equal(firma.alg, 'ES256');
  assert.equal(verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [f.chiave] }), 'firmata-qui');
  assert.deepEqual(finto.chiamate, ['crea', 'firma']);
  assert.ok(!('privata' in f) && Object.keys(f).sort().join() === 'chiave,custodia,firma', 'nessuna chiave privata nella porta');
});

test('EVT-03: un nome che non è «TALOS-…» si rifiuta prima di chiamare l aiutante', async () => {
  const finto = tpmFinto();
  for (const nome of ['', 'altro', 'TALOS-a b', 'TALOS-$(x)', 'TALOS-;rm']) {
    await assert.rejects(FIRMATORE.creaFirmatoreTpm({ nome, esegui: finto.esegui }), TypeError, nome);
  }
  assert.equal(finto.chiamate.length, 0);
});

test('EVT-04 (condizione 5): senza TPM si ripiega sul firmatore software DPAPI CON l avviso in inglese e in italiano', async () => {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'ev-firmatore-'));
  const finto = tpmFinto({ assente: true });
  const s = await FIRMATORE.scegliFirmatore({ cartellaDati, esegui: finto.esegui, piattaforma: 'win32' });
  assert.equal(s.stato, 'firmatore-software');
  assert.equal(s.firmatore.custodia, 'software');
  assert.match(s.avviso.en, /software signer/iu);
  assert.match(s.avviso.en, /TPM/u);
  assert.match(s.avviso.it, /firmatore software/iu);
  assert.match(s.avviso.it, /TPM/u);
  assert.equal(s.motivo, 'tpm-assente');
  const firma = await firmaDiByteAsincrona(BYTE, s.firmatore);
  assert.equal(firma.custodia, 'software', 'il manifesto lo dice anche lui');
  assert.equal(verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [s.firmatore.chiave] }), 'firmata-qui');
  // la chiave software sul disco è solo il blob DPAPI: niente PKCS8 in chiaro
  const file = join(cartellaDati, 'evoluzione', 'firmatore-software.json');
  assert.ok(existsSync(file));
  const scritto = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(scritto.chiave, s.firmatore.chiave);
  assert.ok(!readFileSync(file, 'utf8').includes('PRIVATE KEY'));
  assert.ok(finto.chiamate.includes('proteggi'));
  // la seconda volta rilegge la stessa chiave (svela), non ne crea un altra
  const di_nuovo = await FIRMATORE.scegliFirmatore({ cartellaDati, esegui: finto.esegui, piattaforma: 'win32' });
  assert.equal(di_nuovo.firmatore.chiave, s.firmatore.chiave);
  assert.ok(finto.chiamate.includes('svela'));
});

test('EVT-05: col TPM lo stato è «tpm» senza avviso; fuori da Windows «senza-firma» con avviso, mai in silenzio', async () => {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'ev-firmatore-'));
  const s = await FIRMATORE.scegliFirmatore({ cartellaDati, esegui: tpmFinto().esegui, piattaforma: 'win32' });
  assert.equal(s.stato, 'tpm');
  assert.equal(s.avviso, null);
  assert.ok(!existsSync(join(cartellaDati, 'evoluzione', 'firmatore-software.json')));
  const fuori = await FIRMATORE.scegliFirmatore({ cartellaDati, esegui: tpmFinto().esegui, piattaforma: 'linux' });
  assert.equal(fuori.stato, 'senza-firma');
  assert.equal(fuori.firmatore, null);
  assert.ok(fuori.avviso?.en && fuori.avviso?.it);
});

test('EVT-06: la chiave pubblica dal blob CNG (ECS1) è la stessa del TPM; un blob storto si rifiuta', () => {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const blob = Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  const chiave = FIRMATORE.chiaveDaBlobPubblico(blob.toString('base64'));
  assert.ok(createPublicKey({ key: Buffer.from(chiave.slice(12), 'base64'), format: 'der', type: 'spki' }).equals(publicKey));
  assert.throws(() => FIRMATORE.chiaveDaBlobPubblico(blob.subarray(0, 40).toString('base64')), TypeError);
  const altro = Buffer.from(blob); altro[3] = 0x32; // ECS2 = chiave privata
  assert.throws(() => FIRMATORE.chiaveDaBlobPubblico(altro.toString('base64')), TypeError);
});

test('EVT-LIVE (condizione 4, dal vivo): TPM vero, una chiave «TALOS-PROVA-EV-…», firma verificata, export rifiutato, poi cancellata',
  { skip: process.env.TALOS_FIRMATORE_TPM_VERO === '1' ? false : 'solo con TALOS_FIRMATORE_TPM_VERO=1 (giro 5, D0)' }, async (t) => {
    const nome = `TALOS-PROVA-EV-${randomBytes(4).toString('hex')}`;
    t.diagnostic(`chiave di prova: ${nome}`);
    const esegui = FIRMATORE.eseguiAiutanteWindows;
    let creata = false;
    try {
      const f = await FIRMATORE.creaFirmatoreTpm({ nome, esegui });
      creata = true;
      const firma = await firmaDiByteAsincrona(BYTE, f);
      assert.equal(firma.alg, 'ES256');
      assert.equal(verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [f.chiave] }), 'firmata-qui');
      const esporta = await esegui('esporta', { nome });
      t.diagnostic(`export: ${JSON.stringify(esporta)}`);
      assert.equal(esporta.ok, true);
      assert.equal(esporta.esportata, false, 'la chiave del TPM non deve uscire');
      assert.equal(esporta.fornitore, 'Microsoft Platform Crypto Provider');
      assert.equal(esporta.politica, 'None');
    } catch (e) {
      if (e?.codice === 'tpm-assente' || e?.codice === 'tpm-errore') t.diagnostic(`TPM assente o muto: ${e.message}`);
      throw e;
    } finally {
      const via = await esegui('cancella', { nome });
      FIRMATORE.chiudiAiutanteWindows();
      t.diagnostic(`cancellata: ${JSON.stringify(via)}`);
      if (creata) assert.equal(via.cancellata, true);
    }
  });
