/*
 * EV firmatore, giro 9 (cure del giudice sulla verifica del giro 8). Nessuna prova tocca il TPM vero: firmatore.mjs solo con
 * `esegui` finto, mai il .ps1.
 *  I1 (mutante N2 vivo) un TPM sano toglie il rifiuto di questo avvio: rifiuto → TPM sano → registro cancellato → «software»
 *     ⇒ `nessun-rifiuto`, dalla chiamata diretta e dalla porta della finestra.
 *  I2 (MEDIO B10; giudice 22/12) registro sparito + TBS_E_SERVICE_DISABLED (0x80284010) ⇒ niente software, nemmeno col gesto:
 *     si può solo riprovare. Il gesto resta per la chiave rifiutata; l assenza vera senza registro resta il ripiego con avviso.
 *  I3 (MEDIO firme.mjs) «trovata nel TPM di questo PC» viene dalla prova del TPM fatta in QUESTO avvio, mai dal registro su file.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';
import * as FIRME from '../src/evoluzione/firme.mjs';

const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure9-'));
function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64');
}
/** Un aiutante finto: le risposte in coda per «crea», poi OK; DPAPI finto che ricorda. */
function tpmFinto(errori = [], coppia = generateKeyPairSync('ec', { namedCurve: 'P-256' })) {
  const chiamate = [];
  const coda = [...errori];
  const esegui = async (azione, o = {}) => {
    chiamate.push(azione);
    if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`DPAPI:${o.ingresso}`).toString('base64') };
    if (azione === 'svela') return { ok: true, valore: Buffer.from(o.ingresso, 'base64').toString().slice(6) };
    if (azione === 'firma') return { ok: true, valore: sign('sha256', Buffer.from(o.ingresso, 'base64'), { key: coppia.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') };
    if (coda.length) return coda.shift();
    if (azione === 'crea') return { ok: true, creata: true, pubblica: blobDi(coppia.publicKey) };
    return { ok: false, codice: 'errore' };
  };
  return { esegui, chiamate, coppia };
}
const scegliCon = (M) => (dati, finto) => M.scegliFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
const scegli = scegliCon(FIRMATORE);
const registro = (dati) => join(dati, 'evoluzione', 'chiavi-tpm-di-questo-pc.json');
const softwareScritto = (dati) => existsSync(join(dati, 'evoluzione', 'firmatore-software.json'));
const RIFIUTO = { ok: false, codice: 'chiave-non-nel-tpm' };
const TBS_SPENTO = { ok: false, codice: 'cng', hresult: '0x80284010', dettaglio: 'TBS_E_SERVICE_DISABLED' };
const TPM_NON_TROVATO = { ok: false, codice: 'cng', hresult: '0x8028400F', dettaglio: 'TBS_E_TPM_NOT_FOUND' };
const azzera = (dati, scelta, M = FIRMATORE) => M.azzeraSegnoTpm({ cartellaDati: dati, scelta, conferma: true });
const codice = (c) => (e) => e instanceof FIRMATORE.ErroreDelFirmatore && e.codice === c;
let avvii = 0;
const nuovoAvvio = () => import(`../src/evoluzione/firmatore.mjs?avvio9=${(avvii += 1)}`);

// ---------------------------------------------------------------- I1: N2
test('I1-a (N2): rifiuto → TPM sano → registro cancellato ⇒ «software» è nessun-rifiuto (chiamata diretta)', async () => {
  const dati = cartella();
  const rifiuto = await scegli(dati, tpmFinto([RIFIUTO]));
  assert.equal(rifiuto.stato, 'tpm-errore');
  assert.deepEqual(rifiuto.scelte, ['riprova', 'software']);
  assert.equal((await scegli(dati, tpmFinto())).stato, 'tpm', 'il TPM sano in questo avvio');
  unlinkSync(registro(dati));
  assert.throws(() => azzera(dati, 'software'), codice('nessun-rifiuto'), 'il TPM sano ha tolto il rifiuto di questo avvio');
  // e il TPM sano dopo resta il TPM
  assert.equal((await scegli(dati, tpmFinto())).stato, 'tpm');
});

test('I1-b (N2): la stessa sequenza dalla porta della finestra: il gesto è rifiutato, nessuna chiave software', async () => {
  const dati = cartella();
  let finto = tpmFinto([RIFIUTO]);
  const porta = FIRMATORE.creaPortaDelFirmatore({ cartellaDati: dati, esegui: (a, o) => finto.esegui(a, o), piattaforma: 'win32', attesaMs: 1 });
  assert.equal((await porta.avvia()).stato, 'tpm-errore');
  finto = tpmFinto();
  assert.equal((await porta.avvia()).stato, 'tpm');
  unlinkSync(registro(dati));
  finto = tpmFinto([RIFIUTO, RIFIUTO, RIFIUTO]);
  await assert.rejects(() => porta.scegli('software'), codice('nessun-rifiuto'));
  assert.ok(!finto.chiamate.includes('proteggi'), 'nessuna chiave software');
  assert.ok(!softwareScritto(dati));
});

// ---------------------------------------------------------------- I2: B10
test('I2-a (B10): registro sparito + 0x80284010 ⇒ niente software: ci si ferma, si può solo riprovare', async () => {
  const dati = cartella();
  for (let volta = 0; volta < 2; volta += 1) {
    const finto = tpmFinto([TBS_SPENTO]);
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', `volta ${volta}`);
    assert.equal(s.firmatore, null);
    assert.equal(s.motivo, 'tpm-servizio-spento');
    assert.deepEqual(s.scelte, ['riprova']);
    assert.deepEqual(s.avviso, FIRMATORE.AVVISO_TPM_SERVIZIO_SPENTO);
    assert.ok(!finto.chiamate.includes('proteggi'), 'nessuna chiave software');
    assert.ok(!softwareScritto(dati));
    assert.ok(!existsSync(registro(dati)), 'il TBS spento non segna il TPM');
  }
  // lo stesso con la cartella evoluzione già fatta ma senza registro (il registro cancellato da un altro processo)
  const vuota = cartella();
  mkdirSync(join(vuota, 'evoluzione'), { recursive: true });
  assert.equal((await scegli(vuota, tpmFinto([TBS_SPENTO]))).motivo, 'tpm-servizio-spento');
  assert.ok(!softwareScritto(vuota));
});

test('I2-b (B10): il gesto della persona dà il software per questo avvio; un avvio nuovo chiede di nuovo', async () => {
  const dati = cartella();
  // senza il rifiuto di questo avvio il gesto non vale
  assert.throws(() => azzera(dati, 'software'), codice('nessun-rifiuto'));
  // 22/12: il servizio TBS spento non è un rifiuto del chip, quindi il gesto non vale nemmeno dopo; la chiave rifiutata sì
  await scegli(dati, tpmFinto([TBS_SPENTO]));
  assert.throws(() => azzera(dati, 'software'), codice('nessun-rifiuto'));
  await scegli(dati, tpmFinto([RIFIUTO]));
  azzera(dati, 'software');
  const finto = tpmFinto([RIFIUTO]);
  const s = await scegli(dati, finto);
  assert.equal(s.stato, 'firmatore-software');
  assert.equal(s.motivo, 'ripiego-scelto');
  assert.deepEqual(s.avviso, FIRMATORE.AVVISO_SOFTWARE_SCELTO);
  assert.equal(finto.chiamate[0], 'crea', 'il TPM si prova sempre per primo');
  const M = await nuovoAvvio();
  const dopo = await scegliCon(M)(dati, tpmFinto([RIFIUTO]));
  assert.equal(dopo.stato, 'tpm-errore', 'un avvio nuovo non eredita la scelta');
  assert.deepEqual(dopo.scelte, ['riprova', 'software']);
  // dalla porta della finestra: il gesto poi l avvio, col TPM sempre per primo
  const d2 = cartella();
  const chip = tpmFinto([TBS_SPENTO, RIFIUTO, RIFIUTO]);
  const porta = FIRMATORE.creaPortaDelFirmatore({ cartellaDati: d2, esegui: chip.esegui, piattaforma: 'win32', attesaMs: 1 });
  assert.equal((await porta.avvia()).motivo, 'tpm-servizio-spento');
  await assert.rejects(() => porta.scegli('software'), codice('nessun-rifiuto'));
  assert.equal((await porta.scegli('riprova')).motivo, 'chiave-tpm-rifiutata');
  assert.equal((await porta.scegli('software')).stato, 'firmatore-software');
  assert.deepEqual(chip.chiamate.slice(0, 4), ['crea', 'crea', 'apri', 'proteggi'], 'anche col gesto il TPM viene prima del software');
});

test('I2-c (B10): l assenza vera (0x8028400F e gli altri) senza registro resta il ripiego con avviso; il testo dice cosa fare', async () => {
  for (const hresult of ['0x8028400F', '0x80090035', '0x8009001E']) {
    const s = await scegli(cartella(), tpmFinto([{ ok: false, codice: 'cng', hresult }]));
    assert.equal(s.stato, 'firmatore-software', hresult);
    assert.equal(s.motivo, 'tpm-assente', hresult);
  }
  // con una chiave registrata anche il TBS spento resta «una sola identità»
  const dati = cartella();
  await scegli(dati, tpmFinto());
  const r = await scegli(dati, tpmFinto([TBS_SPENTO]));
  assert.equal(r.motivo, 'chiave-tpm-registrata');
  assert.equal(r.scelte, undefined);
  const a = FIRMATORE.AVVISO_TPM_SERVIZIO_SPENTO;
  assert.deepEqual(Object.keys(a), ['en', 'it']);
  assert.ok(Object.isFrozen(a));
  assert.match(a.en, /TBS/u);
  assert.match(a.en, /Then try again from the TALOS window on this PC \(not from another device\)/u);
  assert.match(a.it, /Poi riprova dalla finestra di TALOS su questo PC \(non da un altro dispositivo\)/u);
  assert.doesNotMatch(`${a.en} ${a.it}`, /Restart TALOS|Riavvia TALOS/u);
  assert.equal(TPM_NON_TROVATO.hresult, '0x8028400F');
});

// ---------------------------------------------------------------- I3: firme.mjs, custodia dalla prova di questo avvio
/** Una firma «tpm» dichiarata da una chiave software, firmata bene e conosciuta da questo PC. */
function bugiarda() {
  const sw = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const f = { chiave: FIRME.chiaveDelDispositivo(sw.publicKey), custodia: 'tpm', firma: (b) => sign('sha256', b, { key: sw.privateKey, dsaEncoding: 'ieee-p1363' }) };
  const byte = Buffer.from('creazione di prova');
  const firma = FIRME.firmaDiByte(byte, f);
  return { firma, esito: FIRME.verificaFirmaDiByte(byte, firma, { chiaviDiQuestoPC: [f.chiave] }) };
}

test('I3-a: registro manomesso che dice «trovata» col TPM finto che non c è ⇒ la custodia mostrata è «dichiarata»', async () => {
  const dati = cartella();
  const { firma, esito } = bugiarda();
  assert.equal(esito, 'firmata-qui');
  mkdirSync(join(dati, 'evoluzione'), { recursive: true });
  writeFileSync(registro(dati), `${JSON.stringify({ versione: 1, tpmVisto: true, chiavi: [firma.chiave] })}\n`);
  const s = await scegli(dati, tpmFinto([TPM_NON_TROVATO]));
  assert.notEqual(s.stato, 'tpm', 'il TPM finto non c è');
  // la via della finestra: la custodia dalla prova di questo avvio
  assert.equal(FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito }).livello, 'dichiarata');
  // la via vecchia, col registro su file: non basta più a dire «trovata»
  const dalFile = FIRME.descriviCustodia(firma, { esito, chiaviTpmDiQuestoPC: FIRMATORE.leggiChiaviTpmDiQuestoPC(dati) });
  assert.equal(dalFile.livello, 'dichiarata', 'un file scrivibile non dice «trovata nel TPM»');
  assert.ok(!FIRMATORE.chiaviTpmProvateInQuestoAvvio().includes(firma.chiave));
});

test('I3-b: la chiave che il TPM ha reso in questo avvio è «trovata»; in un avvio nuovo senza TPM torna «dichiarata»', async () => {
  const dati = cartella();
  const finto = tpmFinto();
  const s = await scegli(dati, finto);
  assert.equal(s.stato, 'tpm');
  const byte = Buffer.from('creazione vera');
  const firma = await FIRME.firmaDiByteAsincrona(byte, s.firmatore);
  const esito = FIRME.verificaFirmaDiByte(byte, firma, { chiaviDiQuestoPC: [s.firmatore.chiave] });
  const d = FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito });
  assert.equal(d.livello, 'tpm-trovata');
  assert.match(d.testo.en, /found in this PC's TPM/u);
  assert.ok(Object.isFrozen(FIRMATORE.chiaviTpmProvateInQuestoAvvio()));
  // un esito diverso da firmata-qui non diventa mai «trovata», anche con la prova
  assert.equal(FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito: 'firma-non-valida' }).livello, 'dichiarata');
  // una firma che si dichiara software non diventa «trovata nel TPM» nemmeno con la chiave provata (mutante G15 del giro 9)
  const comeSoftware = FIRMATORE.descriviCustodiaDiQuestoPC({ ...firma, custodia: 'software' }, { esito });
  assert.deepEqual([comeSoftware.livello, comeSoftware.custodia], ['dichiarata', 'software']);
  // l ultima prova conta: il TPM che dopo non si trova (o rifiuta) in questo stesso avvio toglie «trovata», il sano la rimette
  for (const errore of [TPM_NON_TROVATO, RIFIUTO]) {
    await scegli(dati, tpmFinto([errore]));
    assert.equal(FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito }).livello, 'dichiarata', errore.codice);
    assert.equal((await scegli(dati, finto)).stato, 'tpm');
    assert.equal(FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito }).livello, 'tpm-trovata');
  }
  // avvio nuovo: il registro su file dice ancora la chiave, ma il TPM ora non si trova ⇒ «dichiarata»
  const M = await nuovoAvvio();
  assert.deepEqual(M.leggiChiaviTpmDiQuestoPC(dati), [s.firmatore.chiave], 'il registro c è ancora');
  const r = await scegliCon(M)(dati, tpmFinto([TPM_NON_TROVATO]));
  assert.equal(r.stato, 'tpm-errore');
  assert.equal(M.descriviCustodiaDiQuestoPC(firma, { esito }).livello, 'dichiarata');
  // e col TPM che torna in quell avvio, di nuovo «trovata»
  assert.equal((await scegliCon(M)(dati, finto)).stato, 'tpm');
  assert.equal(M.descriviCustodiaDiQuestoPC(firma, { esito }).livello, 'tpm-trovata');
});
