// @ts-check
/*
 * EV-1, lotto D (forma FORMA-CODICE-EV1-027-2026-12-06.md, riga 29): FIRME. Formato, verifica e porta del firmatore.
 * Il firmatore vero è il TPM dal guscio (Q16: `firmatore.mjs` + `firmatore-windows.ps1`). Senza firmatore il manifesto dice
 * «senza firma» (`firma: null`) e vale la catena delle impronte. MAI la chiave delle ricevute (sta in un file di ambiente, M9).
 * Formato (architettura cap. 8; ES256 dal giudice 16/12 09:15): `{ alg, chiave: 'dispositivo:<SPKI DER base64>', valore: base64,
 * custodia?: 'tpm' | 'software' }`. Due algoritmi soli: `Ed25519` (64 byte) ed `ES256` (ECDSA P-256 + SHA-256, 64 byte r||s
 * IEEE-P1363 come JWS, RFC 7518 §3.4: il TPM di Windows non fa Ed25519). Le condizioni del giudice:
 *  1. algoritmo e custodia stanno DENTRO il contenuto firmato (`contenutoFirmato`): non si scambia un algoritmo con un altro;
 *  2. un algoritmo sconosciuto rende la firma non valida (elenco chiuso, `Object.hasOwn`);
 *  3. mai `none`, mai la firma vuota: il valore è sempre di 64 byte, in base64 canonico;
 *  e la chiave deve essere del tipo del suo algoritmo (Ed25519 ↔ ed25519, ES256 ↔ ec prime256v1).
 * La porta del firmatore: `{ chiave: string, firma(byte: Buffer) => Buffer | Uint8Array, custodia?: 'tpm' | 'software' }`;
 * l'algoritmo si ricava dalla chiave pubblica, mai da un campo dichiarato. La chiave privata non entra.
 */
import { KeyObject, createPublicKey, verify } from 'node:crypto';

import { improntaDelManifesto } from './impronte.mjs';

const PREFISSO = 'dispositivo:';
/** Gli algoritmi ammessi. Nient'altro passa (né `none`, né `ES384`, né `ed25519` minuscolo). */
const ALGORITMI = Object.freeze({ Ed25519: Object.freeze({ hash: null }), ES256: Object.freeze({ hash: 'sha256' }) });
export const ALGORITMI_AMMESSI = Object.freeze(Object.keys(ALGORITMI));
export const CUSTODIE = Object.freeze(['tpm', 'software']);
const LUNGHEZZA = 64;
const ETICHETTA = 'TALOS-EV-FIRMA/1';

/** I byte che la firma copre davvero: etichetta, algoritmo, custodia, poi i byte. */
export function contenutoFirmato(alg, custodia, byte) {
  return Buffer.concat([Buffer.from(`${ETICHETTA}\n${alg}\n${custodia ?? ''}\n`, 'utf8'), Buffer.from(byte)]);
}

// P-256 (SEC 2 §2.4.2 / FIPS 186-4 D.1.2.3): campo p, ordine n, coefficiente b (a = -3).
const P256_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
const META_N = P256_N >> 1n;
/** SPKI DER fisso: P-256 non compresso (26 byte di testa + 0x04 + X + Y = 91), Ed25519 (12 byte di testa + 32 = 44). */
const TESTA_P256 = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
const TESTA_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
/** Le y (little-endian, bit del segno tolto) dei punti Ed25519 di ordine 1, 2, 4 e 8 (libsodium): chiavi che firmano tutto. */
const ED25519_ORDINE_PICCOLO = new Set(['01', '00', 'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05', 'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a'].map((h) => h.padEnd(64, '0')));
const ED25519_P = 2n ** 255n - 19n;

const modP = (a) => ((a % P256_P) + P256_P) % P256_P;
const numero = (b) => BigInt(`0x${Buffer.from(b).toString('hex')}`);

/**
 * L'algoritmo di una chiave SPKI DER guardando SOLO i byte, prima di darla a OpenSSL (una chiave col punto all'infinito
 * faceva cadere node con un abort nativo, codice 134, dentro `asymmetricKeyDetails`): `'Ed25519'` | `'ES256'` | `null`.
 * P-256: struttura esatta, 0x04 + 64 byte, x e y < p, y² = x³ − 3x + b (mod p). Ed25519: testa, lunghezza, y < p, niente ordine piccolo.
 */
export function algoritmoDiSpki(byte) {
  if (!(byte instanceof Uint8Array)) return null;
  const b = Buffer.from(byte.buffer, byte.byteOffset, byte.byteLength);
  if (b.length === 44 && b.subarray(0, 12).equals(TESTA_ED25519)) {
    const y = Buffer.from(b.subarray(12));
    y[31] &= 0x7f; // y senza il bit del segno: non canonica (y ≥ p) o di ordine piccolo ⇒ rifiutata (verifica 2, B1)
    return ED25519_ORDINE_PICCOLO.has(y.toString('hex')) || numero(Buffer.from(y).reverse()) >= ED25519_P ? null : 'Ed25519';
  }
  if (b.length !== 91 || !b.subarray(0, 26).equals(TESTA_P256) || b[26] !== 0x04) return null;
  const x = numero(b.subarray(27, 59));
  const y = numero(b.subarray(59, 91));
  if (x >= P256_P || y >= P256_P) return null;
  return modP(y * y) === modP(x * x * x - 3n * x + P256_B) ? 'ES256' : null;
}

/** `{ alg, pubblica }` da un testo `dispositivo:<SPKI base64 canonico>` controllato sui byte, o `null`. */
function chiaveDaTesto(chiave) {
  if (typeof chiave !== 'string' || !chiave.startsWith(PREFISSO)) return null;
  const testo = chiave.slice(PREFISSO.length);
  const byte = Buffer.from(testo, 'base64');
  if (byte.toString('base64') !== testo) return null;
  const alg = algoritmoDiSpki(byte);
  if (!alg) return null;
  try {
    return { alg, pubblica: createPublicKey({ key: byte, format: 'der', type: 'spki' }) };
  } catch {
    return null;
  }
}

/** La chiave pubblica del dispositivo (Ed25519 o ECDSA P-256) nel formato del manifesto. */
export function chiaveDelDispositivo(chiavePubblica) {
  const k = chiavePubblica instanceof KeyObject && chiavePubblica.type === 'public' ? chiavePubblica : createPublicKey(chiavePubblica);
  if (k.asymmetricKeyType !== 'ed25519' && k.asymmetricKeyType !== 'ec') throw new TypeError('la chiave del dispositivo è Ed25519 o ECDSA P-256');
  const der = k.export({ type: 'spki', format: 'der' });
  if (!algoritmoDiSpki(der)) throw new TypeError('la chiave del dispositivo è Ed25519 o ECDSA P-256');
  return `${PREFISSO}${der.toString('base64')}`;
}

/** ECDSA: (r, s) e (r, n − s) valgono uguale; si tiene solo la S bassa (s ≤ n/2), come BIP-62 per i portafogli. */
function conSBassa(valore) {
  const s = numero(valore.subarray(32));
  if (s <= META_N) return valore;
  return Buffer.concat([valore.subarray(0, 32), Buffer.from((P256_N - s).toString(16).padStart(64, '0'), 'hex')]);
}

function portaValida(firmatore) {
  if (firmatore === null || firmatore === undefined) return false;
  if (typeof firmatore !== 'object' || typeof firmatore.chiave !== 'string' || !firmatore.chiave.startsWith(PREFISSO) || typeof firmatore.firma !== 'function'
    || (firmatore.custodia !== undefined && !CUSTODIE.includes(firmatore.custodia))) {
    throw new TypeError('porta del firmatore non valida: { chiave: "dispositivo:…", firma(byte), custodia?: "tpm" | "software" }');
  }
  return true;
}

function preparaFirma(byte, firmatore) {
  if (!portaValida(firmatore)) return null;
  const k = chiaveDaTesto(firmatore.chiave);
  if (!k) throw new TypeError('la chiave del firmatore non è Ed25519 né ECDSA P-256');
  return { alg: k.alg, custodia: firmatore.custodia, contenuto: contenutoFirmato(k.alg, firmatore.custodia, byte) };
}

function chiudiFirma({ alg, custodia }, chiave, valore) {
  if (!(valore instanceof Uint8Array) || valore.length !== LUNGHEZZA) throw new TypeError(`il firmatore deve rendere ${LUNGHEZZA} byte (${alg})`);
  const rs = [numero(valore.subarray(0, 32)), numero(valore.subarray(32))];
  if (alg === 'ES256' && rs.some((x) => x === 0n || x >= P256_N)) throw new TypeError('firmatore ES256 rotto: r e s vanno da 1 a n − 1'); // B2
  const v = alg === 'ES256' ? conSBassa(Buffer.from(valore)) : Buffer.from(valore);
  return Object.freeze({ alg, chiave, valore: v.toString('base64'), ...(custodia ? { custodia } : {}) });
}

/** La firma di byte qualunque con una porta SINCRONA, o `null` senza firmatore. Il TPM è asincrono: `firmaDiByteAsincrona`. */
export function firmaDiByte(byte, firmatore) {
  const p = preparaFirma(byte, firmatore);
  if (!p) return null;
  const valore = firmatore.firma(p.contenuto);
  if (valore && typeof valore.then === 'function') {
    valore.then(undefined, () => {});
    throw new TypeError('firmatore asincrono: si usa firmaDiByteAsincrona');
  }
  return chiudiFirma(p, firmatore.chiave, valore);
}

/** La firma di byte qualunque con una porta sincrona o asincrona (`firma(byte)` può rendere una Promise), o `null`. */
export async function firmaDiByteAsincrona(byte, firmatore) {
  const p = preparaFirma(byte, firmatore);
  if (!p) return null;
  return chiudiFirma(p, firmatore.chiave, await firmatore.firma(p.contenuto));
}

/** La firma del manifesto (sull'impronta del manifesto), o `null` («senza firma»). */
export function firmaDelManifesto(manifesto, firmatore) {
  if (!portaValida(firmatore)) return null;
  return firmaDiByte(Buffer.from(improntaDelManifesto(manifesto), 'utf8'), firmatore);
}

/** Come `firmaDelManifesto`, anche con la porta asincrona del TPM. */
export async function firmaDelManifestoAsincrona(manifesto, firmatore) {
  if (!portaValida(firmatore)) return null;
  return firmaDiByteAsincrona(Buffer.from(improntaDelManifesto(manifesto), 'utf8'), firmatore);
}

/** Vero solo per una firma buona: algoritmo ammesso, chiave del suo tipo, 64 byte canonici, contenuto con algoritmo e custodia. */
function firmaBuona(byte, firma) {
  if (!Object.hasOwn(ALGORITMI, firma.alg)) return false;
  if (firma.custodia !== undefined && !CUSTODIE.includes(firma.custodia)) return false;
  const k = chiaveDaTesto(firma.chiave);
  if (!k || k.alg !== firma.alg) return false;
  const pubblica = k.pubblica;
  const valore = Buffer.from(firma.valore, 'base64');
  if (valore.length !== LUNGHEZZA || valore.toString('base64') !== firma.valore) return false;
  if (firma.alg === 'ES256' && numero(valore.subarray(32)) > META_N) return false; // S alta: la gemella malleata
  try {
    const contenuto = contenutoFirmato(firma.alg, firma.custodia, byte);
    const { hash } = ALGORITMI[firma.alg];
    return hash === null
      ? verify(null, contenuto, pubblica, valore)
      : verify(hash, contenuto, { key: pubblica, dsaEncoding: 'ieee-p1363' }, valore);
  } catch {
    return false;
  }
}

/**
 * `'firmata-qui'` | `'firmata-altrove'` | `'chiave-sconosciuta'` | `'firma-non-valida'` per una firma su `byte`.
 * `chiaviDiQuestoPC` e `chiaviConosciute`: chiavi nel formato `dispositivo:…`.
 */
export function verificaFirmaDiByte(byte, firma, { chiaviDiQuestoPC = [], chiaviConosciute = [] } = {}) {
  if (firma === null || typeof firma !== 'object' || typeof firma.alg !== 'string' || !Object.hasOwn(ALGORITMI, firma.alg)
    || typeof firma.chiave !== 'string' || typeof firma.valore !== 'string' || firma.valore === '') return 'firma-non-valida';
  const qui = chiaviDiQuestoPC.includes(firma.chiave);
  if (!qui && !chiaviConosciute.includes(firma.chiave)) return 'chiave-sconosciuta';
  if (!firmaBuona(byte, firma)) return 'firma-non-valida';
  return qui ? 'firmata-qui' : 'firmata-altrove';
}

/** Lo stato della firma di un manifesto: in più `'senza-firma'` quando `firma` è `null`. */
export function verificaFirma(manifesto, chiavi = {}) {
  if (manifesto === null || typeof manifesto !== 'object') return 'firma-non-valida';
  if (manifesto.firma === null || manifesto.firma === undefined) return 'senza-firma';
  return verificaFirmaDiByte(Buffer.from(improntaDelManifesto(manifesto), 'utf8'), manifesto.firma, chiavi);
}

/** I testi della custodia per chi guarda: inglese prima, poi italiano. */
export const TESTI_CUSTODIA = Object.freeze({
  'tpm-trovata': Object.freeze({ en: "TPM (found in this PC's TPM)", it: 'TPM (trovata nel TPM di questo PC)' }),
  'tpm-dichiarata': Object.freeze({ en: "TPM (declared by the signer, not found in this PC's TPM)", it: 'TPM (dichiarata da chi firma, non trovata nel TPM di questo PC)' }),
  'software-dichiarata': Object.freeze({ en: 'Software key (declared by the signer)', it: 'Chiave software (dichiarata da chi firma)' }),
  nessuna: Object.freeze({ en: 'Custody not declared', it: 'Custodia non dichiarata' }),
});

/**
 * Come mostrare la custodia di una firma. La custodia la scrive chi firma e nessuno la attesta: vale «trovata nel TPM di questo
 * PC» (non un attestato) SOLO per una firma buona (`esito === 'firmata-qui'`) di una chiave che il TPM ha reso in QUESTO avvio
 * (`chiaviTpmProvate`: `chiaviTpmProvateInQuestoAvvio()` di `firmatore.mjs`, o `descriviCustodiaDiQuestoPC`). Giro 9: mai dal
 * registro su file (un file che l utente può scrivere): la vecchia opzione `chiaviTpmDiQuestoPC` non si legge più. Ogni altro caso è «dichiarata».
 * Rende `{ livello: 'tpm-trovata' | 'dichiarata' | 'nessuna', custodia, testo: { en, it } }`.
 */
export function descriviCustodia(firma, { esito, chiaviTpmProvate = [] } = {}) {
  const custodia = firma !== null && typeof firma === 'object' && CUSTODIE.includes(firma.custodia) ? firma.custodia : null;
  if (custodia === 'tpm' && esito === 'firmata-qui' && Array.isArray(chiaviTpmProvate) && chiaviTpmProvate.includes(firma.chiave)) {
    return Object.freeze({ livello: 'tpm-trovata', custodia, testo: TESTI_CUSTODIA['tpm-trovata'] });
  }
  if (custodia) return Object.freeze({ livello: 'dichiarata', custodia, testo: TESTI_CUSTODIA[`${custodia}-dichiarata`] });
  return Object.freeze({ livello: 'nessuna', custodia: null, testo: TESTI_CUSTODIA.nessuna });
}
