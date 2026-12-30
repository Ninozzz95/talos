/*
 * EV firmatore, giro 8 (cure del giudice sulla verifica del giro 7). Nessuna prova tocca il TPM vero: firmatore.mjs solo con
 * `esegui` finto, mai il .ps1.
 *  H1 (ALTO) il ripiego software non salta mai il TPM: si prova SEMPRE prima il TPM; «software» vale solo dopo un rifiuto del
 *     TPM in QUESTO avvio e mai con una chiave registrata; la scelta sta in memoria, mai in un file che un programma può scrivere
 *     (mutante V25 del giudice, i due percorsi: il file scritto a mano e la chiamata diretta).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure8-'));
function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64');
}
/** Un aiutante finto: le risposte in coda per «crea» (una funzione ⇒ lancia), poi OK; DPAPI finto che ricorda. */
function tpmFinto(errori = [], coppia = generateKeyPairSync('ec', { namedCurve: 'P-256' })) {
  const chiamate = [];
  const coda = [...errori];
  const esegui = async (azione, o = {}) => {
    chiamate.push(azione);
    if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`DPAPI:${o.ingresso}`).toString('base64') };
    if (azione === 'svela') return { ok: true, valore: Buffer.from(o.ingresso, 'base64').toString().slice(6) };
    if (coda.length) { const r = coda.shift(); if (typeof r === 'function') r(); return r; }
    if (azione === 'crea') return { ok: true, creata: true, pubblica: blobDi(coppia.publicKey) };
    return { ok: false, codice: 'errore' };
  };
  return { esegui, chiamate, coppia };
}
const scegliCon = (M) => (dati, finto) => M.scegliFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
const scegli = scegliCon(FIRMATORE);
const registro = (dati) => join(dati, 'evoluzione', 'chiavi-tpm-di-questo-pc.json');
const letto = (dati) => JSON.parse(readFileSync(registro(dati), 'utf8'));
const softwareScritto = (dati) => existsSync(join(dati, 'evoluzione', 'firmatore-software.json'));
const RIFIUTO = { ok: false, codice: 'chiave-non-nel-tpm' };
const azzera = (dati, scelta, M = FIRMATORE) => M.azzeraSegnoTpm({ cartellaDati: dati, scelta, conferma: true });
const codice = (c) => (e) => e instanceof FIRMATORE.ErroreDelFirmatore && e.codice === c;
/** Un avvio nuovo di TALOS: un istanza nuova del modulo (la memoria dell avvio riparte vuota). */
let avvii = 0;
const nuovoAvvio = () => import(`../src/evoluzione/firmatore.mjs?avvio=${(avvii += 1)}`);

// ---------------------------------------------------------------- H1: V25, il file scritto a mano
test('H1-a (V25, file): «sceltaUtente: software» scritto nel registro non salta il TPM sano, con o senza chiave registrata', async () => {
  const conChiave = cartella();
  const primo = await scegli(conChiave, tpmFinto());
  assert.equal(primo.stato, 'tpm');
  const nuovo = cartella();
  mkdirSync(join(nuovo, 'evoluzione'), { recursive: true });
  for (const dati of [conChiave, nuovo]) {
    const chiavi = existsSync(registro(dati)) ? letto(dati).chiavi : [];
    writeFileSync(registro(dati), JSON.stringify({ versione: 1, tpmVisto: true, chiavi, sceltaUtente: 'software' }));
    assert.equal(FIRMATORE.statoRegistroTpm(dati).scelta, undefined, 'la scelta non si legge dal file');
    for (let avvio = 0; avvio < 2; avvio += 1) {
      const f = tpmFinto();
      const s = await scegli(dati, f);
      assert.equal(s.stato, 'tpm', `${dati} avvio ${avvio}`);
      assert.equal(s.firmatore.custodia, 'tpm');
      assert.deepEqual(f.chiamate, ['crea'], 'il TPM si prova sempre per primo');
      assert.ok(!softwareScritto(dati), 'nessuna seconda identità software');
    }
  }
});

test('H1-b (V25, file): «sceltaUtente: software» col TPM che rifiuta non dà il software senza la scelta di QUESTO avvio', async () => {
  const dati = cartella();
  mkdirSync(join(dati, 'evoluzione'), { recursive: true });
  writeFileSync(registro(dati), JSON.stringify({ versione: 1, tpmVisto: true, chiavi: [], sceltaUtente: 'software' }));
  const f = tpmFinto([RIFIUTO]);
  const s = await scegli(dati, f);
  assert.equal(s.stato, 'tpm-errore');
  assert.equal(s.motivo, 'chiave-tpm-rifiutata');
  assert.ok(!f.chiamate.includes('proteggi') && !softwareScritto(dati));
});

// ---------------------------------------------------------------- H1: V25, la chiamata diretta
test('H1-c (V25, chiamata): azzeraSegnoTpm «software» senza un rifiuto in questo avvio è rifiutata, e il TPM sano resta', async () => {
  const dati = cartella();
  assert.throws(() => azzera(dati, 'software'), codice('nessun-rifiuto'));
  const f = tpmFinto();
  const s = await scegli(dati, f);
  assert.equal(s.stato, 'tpm');
  assert.deepEqual(f.chiamate, ['crea']);
  assert.ok(!softwareScritto(dati));
});

test('H1-d (V25, chiamata): con una chiave registrata «software» è rifiutata anche dopo un rifiuto del TPM', async () => {
  const dati = cartella();
  await scegli(dati, tpmFinto());
  const r = await scegli(dati, tpmFinto([RIFIUTO]));
  assert.equal(r.stato, 'tpm-errore');
  assert.deepEqual(r.scelte, ['riprova'], 'con una chiave registrata si può solo riprovare');
  assert.throws(() => azzera(dati, 'software'), codice('chiave-registrata'));
  const f = tpmFinto([RIFIUTO]);
  const s = await scegli(dati, f);
  assert.equal(s.stato, 'tpm-errore');
  assert.ok(!f.chiamate.includes('proteggi') && !softwareScritto(dati));
});

test('H1-e (V25, chiamata): dopo «software» scelto, il TPM si prova lo stesso per primo; sano ⇒ TPM, e il software sparisce', async () => {
  const dati = cartella();
  await scegli(dati, tpmFinto([RIFIUTO]));
  assert.deepEqual(azzera(dati, 'software'), { scelta: 'software' });
  const uno = tpmFinto([RIFIUTO]);
  const s = await scegli(dati, uno);
  assert.equal(s.stato, 'firmatore-software');
  assert.deepEqual(uno.chiamate, ['crea', 'proteggi'], 'prima il TPM, poi il software scelto');
  const due = tpmFinto();
  const t = await scegli(dati, due);
  assert.equal(t.stato, 'tpm', 'il TPM tornato sano vince sulla scelta');
  assert.deepEqual(due.chiamate, ['crea']);
  const tre = tpmFinto([RIFIUTO]);
  const u = await scegli(dati, tre);
  assert.equal(u.stato, 'tpm-errore', 'con la chiave ora registrata mai più il software');
  assert.ok(!tre.chiamate.includes('proteggi'));
});

test('H1-f (V25): la scelta vale solo per questo avvio: un avvio nuovo riparte dal TPM e chiede di nuovo', async () => {
  const dati = cartella();
  await scegli(dati, tpmFinto([RIFIUTO]));
  azzera(dati, 'software');
  assert.equal((await scegli(dati, tpmFinto([RIFIUTO]))).stato, 'firmatore-software');
  const M = await nuovoAvvio();
  assert.throws(() => azzera(dati, 'software', M), (e) => e instanceof M.ErroreDelFirmatore && e.codice === 'nessun-rifiuto');
  const f = tpmFinto([RIFIUTO]);
  const s = await scegliCon(M)(dati, f);
  assert.equal(s.stato, 'tpm-errore');
  assert.deepEqual(s.scelte, ['riprova', 'software']);
  assert.deepEqual(f.chiamate, ['crea']);
});

// ---------------------------------------------------------------- H2: la via d uscita raggiungibile, testi veri
import { creaRotteCreazioni, PREFISSO_ROTTE_CREAZIONI } from '../src/evoluzione/rotte.mjs';
import { creaPorteDellEvoluzione } from '../src/evoluzione/servizio.mjs';

const ROTTA = `${PREFISSO_ROTTE_CREAZIONI}/gestione/firmatore`;
const rotteCon = (firmatore) => creaRotteCreazioni({ servizio: {}, accesoOra: () => true, firmatore });
const portaCon = (dati, finto) => FIRMATORE.creaPortaDelFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });

test('H2-a: la rotta del firmatore: GET dice lo stato e le scelte senza toccare il TPM; POST dalla finestra del PC sceglie', async () => {
  const dati = cartella();
  const f = tpmFinto([RIFIUTO, RIFIUTO]);
  const porta = portaCon(dati, f);
  const rispondi = rotteCon(porta);
  assert.deepEqual((await rispondi({ method: 'GET', percorso: ROTTA })).dati.stato, 'non-scelto');
  assert.deepEqual(f.chiamate, [], 'GET non tocca il TPM');
  await porta.avvia();
  const g = await rispondi({ method: 'GET', percorso: ROTTA });
  assert.equal(g.stato, 200);
  assert.equal(g.dati.stato, 'tpm-errore');
  assert.deepEqual(g.dati.scelte, ['riprova', 'software']);
  assert.deepEqual(g.dati.avviso, FIRMATORE.AVVISO_TPM_RIFIUTATO);
  assert.deepEqual(f.chiamate, ['crea']);
  const p = await rispondi({ method: 'POST', percorso: ROTTA, corpo: { scelta: 'software', conferma: true }, daFinestraPC: true });
  assert.equal(p.stato, 200);
  assert.equal(p.dati.stato, 'firmatore-software');
  assert.equal(p.dati.custodia, 'software');
  assert.deepEqual(p.dati.avviso, FIRMATORE.AVVISO_SOFTWARE_SCELTO);
  assert.deepEqual(f.chiamate, ['crea', 'apri', 'proteggi'], 'il gesto guarda prima il TPM, senza creare');
  assert.equal(porta.firmatore()?.custodia, 'software');
  const r = await rispondi({ method: 'POST', percorso: ROTTA, corpo: { scelta: 'riprova', conferma: true }, daFinestraPC: true });
  assert.equal(r.dati.stato, 'tpm', 'riprova col TPM sano');
});

test('H2-b: il gesto solo dalla finestra del PC, con conferma; gli errori del firmatore sono 409 col loro codice', async () => {
  const dati = cartella();
  const rispondi = rotteCon(portaCon(dati, tpmFinto()));
  const corpo = { scelta: 'software', conferma: true };
  for (const porte of [{}, { daFinestraPC: 'true' }, { daFinestraPC: true, dispositivoId: 'telefono' }]) {
    const r = await rispondi({ method: 'POST', percorso: ROTTA, corpo, ...porte });
    assert.equal(r.stato, 403, JSON.stringify(porte));
    assert.equal(r.errore.code, 'SOLO_SU_QUESTO_PC');
  }
  for (const c of [null, 'software', { scelta: 'software' }, { scelta: 'software', conferma: 'true' }, { scelta: 'SOFTWARE', conferma: true }]) {
    const r = await rispondi({ method: 'POST', percorso: ROTTA, corpo: c, daFinestraPC: true });
    assert.equal(r.stato, 400, JSON.stringify(c));
    assert.equal(r.errore.code, 'SCELTA_NON_VALIDA');
  }
  const n = await rispondi({ method: 'POST', percorso: ROTTA, corpo, daFinestraPC: true });
  assert.equal(n.stato, 409);
  assert.equal(n.errore.code, 'NESSUN_RIFIUTO');
  assert.equal((await rispondi({ method: 'PUT', percorso: ROTTA })).stato, 405);
  assert.equal((await rotteCon(null)({ method: 'GET', percorso: ROTTA })).errore.code, 'FIRMATORE_ASSENTE');
  const spenta = creaRotteCreazioni({ servizio: {}, accesoOra: () => false, firmatore: portaCon(dati, tpmFinto()) });
  assert.equal((await spenta({ method: 'GET', percorso: ROTTA })).stato, 404, 'Evolution spenta: la rotta non c è');
  assert.throws(() => FIRMATORE.creaPortaDelFirmatore({ cartellaDati: '' }), TypeError);
});

test('H2-c: la rotta passa da creaPorteDellEvoluzione: senza porta 404 FIRMATORE_ASSENTE, con la porta risponde', async () => {
  const senza = creaPorteDellEvoluzione({ cartellaDati: cartella(), accesoOra: () => true }).perHttp.creazioni.rispondi;
  const a = await senza({ method: 'GET', percorso: ROTTA });
  assert.equal(a.stato, 404);
  assert.equal(a.errore.code, 'FIRMATORE_ASSENTE');
  const dati = cartella();
  const con = creaPorteDellEvoluzione({ cartellaDati: dati, accesoOra: () => true, firmatore: portaCon(dati, tpmFinto()) }).perHttp.creazioni.rispondi;
  assert.equal((await con({ method: 'GET', percorso: ROTTA })).dati.stato, 'non-scelto');
});

test('H2-d: i testi dicono dove si sceglie, inglese prima e italiano, e il segno «TPM visto» non dice «riavvia»', () => {
  const tutti = ['AVVISO_TPM_RIFIUTATO', 'AVVISO_TPM_RIFIUTATO_REGISTRATO', 'AVVISO_TPM_VISTO', 'AVVISO_SOFTWARE_SCELTO', 'AVVISO_PROFILO_DI_PROVA'];
  for (const nome of tutti) {
    const a = FIRMATORE[nome];
    assert.deepEqual(Object.keys(a), ['en', 'it'], nome);
    assert.ok(Object.isFrozen(a) && a.en.length > 40 && a.it.length > 40, nome);
  }
  for (const nome of ['AVVISO_TPM_RIFIUTATO', 'AVVISO_TPM_VISTO']) {
    assert.match(FIRMATORE[nome].en, /From the TALOS window on this PC \(not from another device\) you can choose: try the TPM again, or use the software signer for this session only/u, nome);
    assert.match(FIRMATORE[nome].it, /Dalla finestra di TALOS su questo PC \(non da un altro dispositivo\) puoi scegliere: riprovare il TPM, oppure usare il firmatore software solo per questa sessione/u, nome);
  }
  assert.doesNotMatch(FIRMATORE.AVVISO_TPM_VISTO.en, /Restart TALOS/u);
  assert.doesNotMatch(FIRMATORE.AVVISO_TPM_VISTO.it, /Riavvia TALOS/u);
  assert.match(FIRMATORE.AVVISO_TPM_VISTO.en, /turn it back on/u);
  assert.doesNotMatch(FIRMATORE.AVVISO_TPM_RIFIUTATO_REGISTRATO.en, /software signer/u, 'con una chiave registrata non si offre il software');
  assert.match(FIRMATORE.AVVISO_TPM_RIFIUTATO_REGISTRATO.en, /you can try the TPM again/u);
  // V39: il ritorno al TPM resta detto
  assert.match(FIRMATORE.AVVISO_SOFTWARE_SCELTO.en, /You can go back to the TPM at any time from the TALOS window on this PC\./u);
  assert.match(FIRMATORE.AVVISO_SOFTWARE_SCELTO.it, /Puoi tornare al TPM quando vuoi dalla finestra di TALOS su questo PC\./u);
  assert.match(FIRMATORE.AVVISO_SOFTWARE_SCELTO.en, /chosen by you for this session/u);
  // V40: il profilo di prova NON tocca il TPM, e lo dice
  assert.match(FIRMATORE.AVVISO_PROFILO_DI_PROVA.en, /does not touch the TPM and does not create a weaker key/u);
  assert.match(FIRMATORE.AVVISO_PROFILO_DI_PROVA.it, /non tocca il TPM e non crea una chiave più debole/u);
});

// ---------------------------------------------------------------- H3: i bassi
test('H3-a (A3, V19): azzeraSegnoTpm non scrive mai il registro: illeggibile resta byte per byte, nessun temporaneo', async () => {
  for (const contenuto of ['{"chiavi": [', '\u0000\u0000\u0000', '{"versione":1,"chiavi":["dispositivo:x"]']) {
    const dati = cartella();
    mkdirSync(join(dati, 'evoluzione'), { recursive: true });
    writeFileSync(registro(dati), contenuto);
    await scegli(dati, tpmFinto([RIFIUTO]));
    assert.deepEqual(azzera(dati, 'riprova'), { scelta: 'riprova' });
    assert.throws(() => azzera(dati, 'software'), codice('registro-illeggibile'));
    assert.equal(readFileSync(registro(dati), 'utf8'), contenuto, 'il registro illeggibile non si tocca');
    assert.deepEqual(readdirSync(join(dati, 'evoluzione')).filter((n) => n.endsWith('.tmp')), []);
  }
  const conChiave = cartella();
  await scegli(conChiave, tpmFinto());
  const prima = readFileSync(registro(conChiave), 'utf8');
  azzera(conChiave, 'riprova');
  assert.equal(readFileSync(registro(conChiave), 'utf8'), prima);
});

test('H3-b (A12): 0x80070005 non segna il TPM: un PC senza TPM che lo riceve tiene il ripiego software', async () => {
  for (const hresult of ['0x80070005', -2147024891, 0x80070005]) {
    const dati = cartella();
    const negato = { ok: false, codice: 'cng', hresult };
    const s = await scegli(dati, tpmFinto([negato, negato, negato]));
    assert.equal(s.stato, 'tpm-errore', String(hresult));
    assert.ok(!existsSync(registro(dati)), `${hresult}: nessun segno`);
    const t = await scegli(dati, tpmFinto([{ ok: false, codice: 'cng', hresult: '0x80090035' }]));
    assert.equal(t.stato, 'firmatore-software', String(hresult));
    assert.equal(t.motivo, 'tpm-assente');
    assert.deepEqual(t.avviso, FIRMATORE.AVVISO_FIRMATORE_SOFTWARE);
  }
});

test('H3-c (V15): registro illeggibile o interrotto + TPM assente ⇒ nessuna scelta; rifiuto col registro illeggibile ⇒ solo «riprova»', async () => {
  const illeggibile = cartella();
  mkdirSync(join(illeggibile, 'evoluzione'), { recursive: true });
  writeFileSync(registro(illeggibile), '{rotto');
  const a = await scegli(illeggibile, tpmFinto([{ ok: false, codice: 'cng', hresult: '0x80090035' }]));
  assert.equal(a.motivo, 'registro-tpm-illeggibile');
  assert.equal(a.scelte, undefined);
  const interrotto = cartella();
  mkdirSync(join(interrotto, 'evoluzione'), { recursive: true });
  writeFileSync(`${registro(interrotto)}.123.tmp`, '');
  const b = await scegli(interrotto, tpmFinto([{ ok: false, codice: 'cng', hresult: '0x80090035' }]));
  assert.equal(b.motivo, 'registro-tpm-interrotto');
  assert.equal(b.scelte, undefined);
  const c = await scegli(illeggibile, tpmFinto([RIFIUTO]));
  assert.equal(c.stato, 'tpm-errore');
  assert.deepEqual(c.scelte, ['riprova']);
  assert.deepEqual(c.avviso, FIRMATORE.AVVISO_TPM_RIFIUTATO_REGISTRATO);
});

test('H3-d (V43): senza cartella dei dati nessuna scelta e nessun ripiego; azzera rifiuta la cartella vuota', async () => {
  for (const cartellaDati of ['', undefined, null]) {
    const f = tpmFinto([RIFIUTO]);
    const s = await FIRMATORE.scegliFirmatore({ cartellaDati, esegui: f.esegui, piattaforma: 'win32', attesaMs: 1 });
    assert.equal(s.stato, 'tpm-errore', String(cartellaDati));
    assert.deepEqual(s.scelte, ['riprova']);
    assert.deepEqual(f.chiamate, ['crea']);
    assert.throws(() => FIRMATORE.azzeraSegnoTpm({ cartellaDati, scelta: 'software', conferma: true }), TypeError);
  }
  // la stessa cartella scritta in due modi è la stessa memoria (percorso risolto)
  const dati = cartella();
  await scegli(dati, tpmFinto([RIFIUTO]));
  azzera(`${dati}/./evoluzione/..`, 'software');
  assert.equal((await scegli(dati, tpmFinto([RIFIUTO]))).stato, 'firmatore-software');
});

test('H3-e (V1, V4, V5): l HRESULT come numero: fuori dai 32 bit nulla, sempre 8 cifre maiuscole', () => {
  const h = (hresult) => new FIRMATORE.ErroreDelFirmatore('x', '', { hresult }).hresult;
  assert.equal(h(-0x80000001), null, 'V1: sotto il minimo di un int32 non è un HRESULT');
  assert.equal(h(-0x100000000 - 0x7ff6ffcb), null);
  assert.equal(h(0x100000000), null);
  assert.equal(h(-0x80000000), '0x80000000');
  assert.equal(h(5), '0x00000005', 'V4: otto cifre');
  assert.equal(h(0x0000abcd), '0x0000ABCD');
  assert.equal(h(0x8009001e), '0x8009001E', 'V5: maiuscole');
  assert.equal(FIRMATORE.eAssenzaDelTpm({ ok: false, hresult: 0x8009001e }), true, 'V5: NTE_PROV_DLL_NOT_FOUND come numero');
  assert.equal(FIRMATORE.eAssenzaDelTpm({ ok: false, hresult: -0x7ff6ffe2 }), true);
});

test('H1-g: la scelta del software cade con «riprova», con un TPM sano e con una chiave che compare', async () => {
  // «riprova» toglie il software: al rifiuto dopo si richiede
  const a = cartella();
  await scegli(a, tpmFinto([RIFIUTO]));
  azzera(a, 'software');
  assert.equal((await scegli(a, tpmFinto([RIFIUTO]))).stato, 'firmatore-software');
  azzera(a, 'riprova');
  const ra = await scegli(a, tpmFinto([RIFIUTO]));
  assert.equal(ra.stato, 'tpm-errore', 'dopo «riprova» il software non riparte da solo');
  assert.deepEqual(ra.scelte, ['riprova', 'software']);
  // un TPM sano cancella la scelta di questo avvio, anche se poi il registro sparisce
  const b = cartella();
  await scegli(b, tpmFinto([RIFIUTO]));
  azzera(b, 'software');
  assert.equal((await scegli(b, tpmFinto())).stato, 'tpm');
  unlinkSync(registro(b));
  const rb = await scegli(b, tpmFinto([RIFIUTO]));
  assert.equal(rb.stato, 'tpm-errore', 'il TPM sano ha cancellato la scelta');
  assert.deepEqual(rb.scelte, ['riprova', 'software']);
  // una chiave TPM registrata dopo la scelta: il software scelto non vale più
  const c = cartella();
  await scegli(c, tpmFinto([RIFIUTO]));
  azzera(c, 'software');
  writeFileSync(registro(c), `${JSON.stringify({ versione: 1, tpmVisto: true, chiavi: ['TALOS-altra'] })}\n`);
  const rc = await scegli(c, tpmFinto([RIFIUTO]));
  assert.equal(rc.stato, 'tpm-errore', 'con una chiave registrata niente software');
  assert.deepEqual(rc.scelte, ['riprova']);
  assert.deepEqual(rc.avviso, FIRMATORE.AVVISO_TPM_RIFIUTATO_REGISTRATO);
});
