/*
 * EV firmatore (Q16, giudice 16/12 09:15): ES256 accanto a Ed25519, con le condizioni 1-3 del giudice.
 *  1. l'algoritmo sta DENTRO il contenuto firmato: scambiarlo rende la firma non valida;
 *  2. un algoritmo sconosciuto rende la firma non valida; 3. mai `none`, mai la firma vuota.
 * In più: la chiave deve essere del tipo dell'algoritmo, la custodia è firmata anche lei, lo schema del manifesto accetta i due.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, sign } from 'node:crypto';

import { validaManifesto } from '../src/evoluzione/schema.mjs';
import * as F from '../src/evoluzione/firme.mjs';

// per nome, così ogni prova è rossa da sola sul codice di prima (che non aveva contenutoFirmato)
const { chiaveDelDispositivo, firmaDiByte, verificaFirmaDiByte } = F;
const contenutoFirmato = (...a) => /** @type {any} */ (F).contenutoFirmato(...a);

const BYTE = Buffer.from('impronta-del-manifesto', 'utf8');

function p256() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const chiave = chiaveDelDispositivo(publicKey);
  return { chiave, privateKey, firmatore: { chiave, custodia: 'tpm', firma: (b) => sign('sha256', b, { key: privateKey, dsaEncoding: 'ieee-p1363' }) } };
}
function ed() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const chiave = chiaveDelDispositivo(publicKey);
  return { chiave, privateKey, firmatore: { chiave, firma: (b) => sign(null, b, privateKey) } };
}

/** Firma P1363 con S bassa (cura C5: la verifica rifiuta S alta, il gemello malleabile (r, n − s)). */
const N_P256 = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
function sBassa(valore) {
  const s = BigInt(`0x${valore.subarray(32).toString('hex')}`);
  if (s <= N_P256 >> 1n) return valore;
  return Buffer.concat([valore.subarray(0, 32), Buffer.from((N_P256 - s).toString(16).padStart(64, '0'), 'hex')]);
}

test('EVS-01: ES256 firma e verifica (64 byte r||s P1363), qui e altrove', () => {
  const { chiave, firmatore } = p256();
  const firma = firmaDiByte(BYTE, firmatore);
  assert.equal(firma.alg, 'ES256');
  assert.equal(firma.custodia, 'tpm');
  assert.equal(Buffer.from(firma.valore, 'base64').length, 64);
  assert.equal(verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [chiave] }), 'firmata-qui');
  assert.equal(verificaFirmaDiByte(BYTE, firma, { chiaviConosciute: [chiave] }), 'firmata-altrove');
  assert.equal(verificaFirmaDiByte(Buffer.from('altro'), firma, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida');
});

test('EVS-02 (condizione 1): la firma copre l algoritmo; firmare i byte nudi o con un altro alg non vale', () => {
  const { chiave, privateKey } = p256();
  const nudi = sign('sha256', BYTE, { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64');
  assert.equal(verificaFirmaDiByte(BYTE, { alg: 'ES256', chiave, valore: nudi }, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida', 'byte nudi');
  const conAltroAlg = sign('sha256', contenutoFirmato('Ed25519', undefined, BYTE), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64');
  assert.equal(verificaFirmaDiByte(BYTE, { alg: 'ES256', chiave, valore: conAltroAlg }, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida', 'alg diverso nel contenuto');
  const buono = sBassa(sign('sha256', contenutoFirmato('ES256', undefined, BYTE), { key: privateKey, dsaEncoding: 'ieee-p1363' })).toString('base64');
  assert.equal(verificaFirmaDiByte(BYTE, { alg: 'ES256', chiave, valore: buono }, { chiaviDiQuestoPC: [chiave] }), 'firmata-qui');
  assert.ok(contenutoFirmato('ES256', 'tpm', BYTE).includes(Buffer.from('\nES256\ntpm\n')), 'alg e custodia dentro il firmato');
});

test('EVS-03 (condizione 1): scambio di alg fra Ed25519 ed ES256 nei due versi = non valida', () => {
  const e = ed();
  const fe = firmaDiByte(BYTE, e.firmatore);
  assert.equal(fe.alg, 'Ed25519');
  assert.equal(verificaFirmaDiByte(BYTE, fe, { chiaviDiQuestoPC: [e.chiave] }), 'firmata-qui');
  assert.equal(verificaFirmaDiByte(BYTE, { ...fe, alg: 'ES256' }, { chiaviDiQuestoPC: [e.chiave] }), 'firma-non-valida');
  const p = p256();
  const fp = firmaDiByte(BYTE, p.firmatore);
  assert.equal(verificaFirmaDiByte(BYTE, { ...fp, alg: 'Ed25519' }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida');
  // la custodia è firmata: dire «tpm» di una firma software (o toglierla) la rompe
  assert.equal(verificaFirmaDiByte(BYTE, { ...fp, custodia: 'software' }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida');
  const { custodia: _c, ...senza } = fp;
  assert.equal(verificaFirmaDiByte(BYTE, senza, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida');
  assert.equal(verificaFirmaDiByte(BYTE, { ...fp, custodia: 'hsm' }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida');
});

test('EVS-04 (condizione 2): algoritmo sconosciuto o di un altra famiglia = non valida', () => {
  const p = p256();
  const fp = firmaDiByte(BYTE, p.firmatore);
  for (const alg of ['ES384', 'es256', 'RS256', 'HS256', 'EdDSA', 'ed25519', 'toString', '__proto__', '', 7, null, undefined]) {
    assert.equal(verificaFirmaDiByte(BYTE, { ...fp, alg }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida', String(alg));
  }
  // una chiave P-384 non passa nemmeno se l alg dice ES256
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-384' });
  assert.throws(() => chiaveDelDispositivo(publicKey), TypeError);
  // confusione di curva: secp256k1 fa firme P1363 di 64 byte con SHA-256 come ES256, ma la chiave non è P-256
  const k1 = generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
  const chiaveK1 = `dispositivo:${k1.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`;
  const firmaK1 = sign('sha256', contenutoFirmato('ES256', undefined, BYTE), { key: k1.privateKey, dsaEncoding: 'ieee-p1363' });
  assert.equal(firmaK1.length, 64);
  assert.equal(verificaFirmaDiByte(BYTE, { alg: 'ES256', chiave: chiaveK1, valore: firmaK1.toString('base64') }, { chiaviDiQuestoPC: [chiaveK1] }), 'firma-non-valida', 'secp256k1');
  assert.throws(() => firmaDiByte(BYTE, { chiave: chiaveK1, firma: (b) => sign('sha256', b, { key: k1.privateKey, dsaEncoding: 'ieee-p1363' }) }), TypeError, 'firmatore secp256k1');
  // l elenco è chiuso: due algoritmi, nessun altro
  assert.deepEqual(F.ALGORITMI_AMMESSI, ['Ed25519', 'ES256']);
});

test('EVS-05 (condizione 3): alg «none» e firma vuota = non valida; il firmatore che rende 0 byte è rifiutato', () => {
  const p = p256();
  const fp = firmaDiByte(BYTE, p.firmatore);
  for (const alg of ['none', 'None', 'NONE']) assert.equal(verificaFirmaDiByte(BYTE, { ...fp, alg }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida', alg);
  assert.equal(verificaFirmaDiByte(BYTE, { ...fp, alg: 'none', valore: '' }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida');
  assert.equal(verificaFirmaDiByte(BYTE, { ...fp, valore: '' }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida');
  assert.equal(verificaFirmaDiByte(BYTE, { ...fp, valore: Buffer.alloc(64).toString('base64') }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida', 'zeri');
  // DER al posto di P1363 (lunghezza diversa da 64) non passa
  const der = sign('sha256', contenutoFirmato('ES256', 'tpm', BYTE), p.privateKey).toString('base64');
  assert.equal(verificaFirmaDiByte(BYTE, { ...fp, valore: der }, { chiaviDiQuestoPC: [p.chiave] }), 'firma-non-valida', 'DER');
  assert.throws(() => firmaDiByte(BYTE, { ...p.firmatore, firma: () => Buffer.alloc(0) }), TypeError);
  assert.throws(() => firmaDiByte(BYTE, { ...p.firmatore, custodia: 'chissà' }), TypeError);
});

const H = (c) => `sha256:${c.repeat(64)}`;
function manifesto(sopra = {}) {
  return {
    schema: 'talos.evoluzione.creazione.v1',
    protocollo: { tep: '1.0', a2ui: '1.0', catalogo: 'talos:catalogo/nucleo/1', capacita: 'talos:capacita/1' },
    id: 'crz_01JDX4M7Q8', versione: 1, precedente: null, gradino: 'L0',
    origine: { tipo: 'fatta-qui', richiesta: { sessionId: 's_1', messageId: 'm_1' }, autore: { modello: 'prova', costruttore: null }, importataDa: null },
    testi: { voce: { en: 'Deploys', it: 'Deploy' } },
    posti: [{ tipo: 'voce-barra', etichetta: 'voce', icona: 'i-globe', apre: { superficie: 'principale' } }, { tipo: 'pagina', superficie: 'principale' }],
    ritocchi: [], componentiDellaPersona: [],
    superfici: [{ id: 'principale', sorgente: H('a'), documento: H('b'), compilatore: 'tep-1.0.0' }],
    capacita: { legge: [], fa: [], rete: [] },
    tetti: { statoPrivatoByte: 1048576, lettureInsieme: 4 },
    prove: { fascicolo: null, esito: 'nessuna', controlli: 0 },
    impronte: { manifesto: H('c') }, firma: null, ...sopra,
  };
}

test('EVS-06: lo schema del manifesto accetta ES256 con custodia e rifiuta none e custodie inventate', () => {
  assert.equal(validaManifesto(manifesto()).ok, true, JSON.stringify(validaManifesto(manifesto())));
  const p = p256();
  const firma = firmaDiByte(BYTE, p.firmatore);
  assert.equal(validaManifesto(manifesto({ firma })).ok, true, JSON.stringify(validaManifesto(manifesto({ firma }))));
  assert.equal(validaManifesto(manifesto({ firma: firmaDiByte(BYTE, ed().firmatore) })).ok, true);
  assert.equal(validaManifesto(manifesto({ firma: { ...firma, alg: 'none' } })).ok, false);
  assert.equal(validaManifesto(manifesto({ firma: { ...firma, custodia: 'hsm' } })).ok, false);
});
