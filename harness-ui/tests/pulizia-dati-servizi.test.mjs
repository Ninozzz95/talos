/*
 * 22/12/2026 (0.2.10): «delete my data too» leaves nothing of the installed app in the system keychain. Before, only the provider and
 * the search entries went away: the ChatGPT sign-in, the remote access keys and the approved-file fingerprints stayed there for good.
 * The keychain here is the REAL adapter over a fake module: the real one is never opened.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { SCOPE_DESKTOP, avvolgiAdattatoreKeyring, creaAdattatorePortachiaviSistema } from '../src/adattatore-keyring.mjs';
import { SERVIZIO_CHATGPT } from '../src/chatgpt-custodia.mjs';
import { SERVIZIO_IMPRONTE_COMPUTER_USE } from '../src/computer-use/file-approvati.mjs';
import { puliziaDatiDesktop } from '../src/pulizia-dati.mjs';
import { SERVIZIO_REMOTO } from '../src/remoto/identita.mjs';
import { SERVIZI_LETTI, SERVIZIO_FORNITORI, SERVIZIO_INDICE_POOL, SERVIZIO_POOL } from '../src/segnalazione-segreti-portachiavi.mjs';
import { KEYRING_SERVICE_RICERCA } from '../src/search-source-store.mjs';

const IMPRONTA = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
/* What each version of the app writes: the ChatGPT ones include the pieces of an older generation that no index names any more. */
const VOCI = [
  [SERVIZIO_CHATGPT, 'registrazione:indice'], [SERVIZIO_CHATGPT, 'registrazione:g1:0'],
  [SERVIZIO_CHATGPT, 'sessione:indice'], [SERVIZIO_CHATGPT, 'sessione:g2:0'], [SERVIZIO_CHATGPT, 'sessione:g2:1'], [SERVIZIO_CHATGPT, 'sessione:orfana-g0:3'],
  [SERVIZIO_REMOTO, 'endpoint'], [SERVIZIO_REMOTO, 'vapid'],
  [SERVIZIO_IMPRONTE_COMPUTER_USE, IMPRONTA],
  [SERVIZIO_POOL, 'fornitore-tolto:0123456789ab'], [SERVIZIO_FORNITORI, 'fornitore-tolto'], [KEYRING_SERVICE_RICERCA, 'fonte-tolta'],
];
const SPAZI_ALTRUI = ['-desktop-preview', '-desktop-sorgente', '-desktop-preview-sorgente', ''];
const chiave = (servizio, account) => `${servizio}\u0000${account}`;
const valoreDi = (servizio, account) => `SEGRETO-FINTO ${servizio} ${account}`;

/** The system module, fake: `findCredentials` also returns the entries of the services that merely CONTAIN the name (the worst case). */
async function portachiavi({ rifiuta = () => false, tace = () => false, elencoRotto = () => false } = {}) {
  const m = new Map();
  for (const spazio of ['-desktop', ...SPAZI_ALTRUI]) for (const [s, a] of VOCI) m.set(chiave(s + spazio, a), valoreDi(s + spazio, a));
  m.set(chiave('altro-programma-desktop', 'conto'), 'di un altro programma');
  class Entry {
    constructor(servizio, account) { this.k = chiave(servizio, account); this.servizio = servizio; this.account = account; }
    getPassword() { return m.get(this.k) ?? null; }
    setPassword(v) { m.set(this.k, v); }
    /* `tace` is what @napi-rs/keyring 1.3.0 really does on any refusal: `false`, the same as for an absent entry, and nothing thrown */
    deletePassword() { if (rifiuta(this.servizio, this.account)) throw new Error(`refused ${this.account} ${m.get(this.k)}`); return tace(this.servizio, this.account) ? false : m.delete(this.k); }
  }
  const findCredentials = (servizio) => {
    if (elencoRotto(servizio)) throw new Error('list refused SEGRETO-FINTO');
    return [...m].map(([k, password]) => ({ servizio: k.split('\u0000')[0], account: k.split('\u0000')[1], password })).filter((v) => v.servizio.includes(servizio));
  };
  const keyring = await creaAdattatorePortachiaviSistema({ env: {}, segno: async () => null, importa: async () => ({ Entry, findCredentials }) });
  const righe = [];
  const logger = { log: (t) => righe.push(String(t)), error: (t) => righe.push(String(t)) };
  return { m, righe, keyring, pulisci: () => puliziaDatiDesktop({ keyring, logger, delPacchetto: () => true }) };
}
const restanti = (m) => VOCI.filter(([s, a]) => m.has(chiave(`${s}-desktop`, a))).map(([s, a]) => `${s} ${a}`);
function altriIntatti(m) {
  for (const spazio of SPAZI_ALTRUI) for (const [s, a] of VOCI) assert.equal(m.get(chiave(s + spazio, a)), valoreDi(s + spazio, a), `${s}${spazio} ${a}`);
  assert.equal(m.get(chiave('altro-programma-desktop', 'conto')), 'di un altro programma');
}
const senzaSegreti = (righe, esito) => assert.doesNotMatch(`${righe.join('\n')}\n${JSON.stringify(esito)}`, /SEGRETO-FINTO|orfana|a1b2c3d4|registrazione:|vapid/u);

test('PULIZIA-SERVIZI-01: every entry of the installed app goes, orphan pieces included; preview, from source, CLI and other programs stay', async () => {
  const { m, righe, pulisci } = await portachiavi();
  const esito = await pulisci();
  assert.deepEqual(restanti(m), []);
  assert.equal(esito.ok, true);
  assert.deepEqual(esito.errori, []);
  altriIntatti(m);
  /* the empty pool index stays: it is the mark that keeps an old key from coming back */
  const sopravvissute = [...m.keys()].filter((k) => /^talos-.*-desktop\u0000/u.test(k));
  assert.ok(sopravvissute.length > 0 && sopravvissute.every((k) => k.startsWith(`${SERVIZIO_INDICE_POOL}-desktop\u0000`)), sopravvissute.join(', '));
  for (const k of sopravvissute) assert.deepEqual(JSON.parse(m.get(k)).chiavi, []);
  senzaSegreti(righe, esito);
});

test('PULIZIA-SERVIZI-02: one refused entry makes the cleanup fail, the others are removed all the same', async () => {
  const { m, righe, pulisci } = await portachiavi({ rifiuta: (s, a) => s === `${SERVIZIO_CHATGPT}-desktop` && a === 'sessione:g2:0' });
  const esito = await pulisci();
  assert.equal(esito.ok, false);
  assert.deepEqual(esito.errori.map((e) => e.id), [SERVIZIO_CHATGPT]);
  assert.match(esito.errori[0].messaggio, /^1 /u);
  assert.deepEqual(restanti(m), [`${SERVIZIO_CHATGPT} sessione:g2:0`]);
  assert.equal(esito.cancellati.some((v) => v.id === SERVIZIO_CHATGPT), false);
  altriIntatti(m);
  senzaSegreti(righe, esito);
});

test('PULIZIA-SERVIZI-03: a service that cannot be listed makes the cleanup fail, the other services are cleaned', async () => {
  const { m, righe, pulisci } = await portachiavi({ elencoRotto: (s) => s.startsWith(SERVIZIO_REMOTO) });
  const esito = await pulisci();
  assert.equal(esito.ok, false);
  assert.deepEqual(esito.errori.map((e) => e.id), [SERVIZIO_REMOTO]);
  assert.deepEqual(restanti(m), [`${SERVIZIO_REMOTO} endpoint`, `${SERVIZIO_REMOTO} vapid`]);
  senzaSegreti(righe, esito);
});

test('PULIZIA-SERVIZI-04: a keychain that cannot list never passes for clean', async () => {
  const esito = await puliziaDatiDesktop({ keyring: { get: () => null, set() {}, remove: () => false }, logger: {} });
  assert.equal(esito.ok, false);
  assert.ok(esito.errori.some((e) => e.id === SERVIZIO_CHATGPT));
});

test('PULIZIA-SERVIZI-06: a removal the platform refuses without a word (`false`, the entry stays) makes the cleanup fail', async () => {
  const { m, righe, pulisci } = await portachiavi({ tace: (s, a) => s === `${SERVIZIO_CHATGPT}-desktop` && a.startsWith('sessione:g2:') });
  const esito = await pulisci();
  assert.equal(esito.ok, false);
  assert.deepEqual(esito.errori.map((e) => [e.id, e.messaggio]), [[SERVIZIO_CHATGPT, '2 keychain entries could not be removed']]);
  assert.deepEqual(restanti(m), [`${SERVIZIO_CHATGPT} sessione:g2:0`, `${SERVIZIO_CHATGPT} sessione:g2:1`]);
  assert.equal(esito.cancellati.some((v) => v.id === SERVIZIO_CHATGPT), false);
  altriIntatti(m);
  senzaSegreti(righe, esito);
});

test('PULIZIA-SERVIZI-07: the provider and search keys their own stores clear go through the same check', async () => {
  const impronta = createHash('sha256').update('SEGRETO-FINTO pool').digest('hex');
  for (const [servizio, account] of [[SERVIZIO_FORNITORI, 'openrouter'], [SERVIZIO_POOL, `openrouter:${impronta}`], [KEYRING_SERVICE_RICERCA, 'brave']]) {
    const { m, righe, pulisci } = await portachiavi({ tace: (s, a) => s === `${servizio}-desktop` && a === account });
    m.set(chiave(`${SERVIZIO_INDICE_POOL}-desktop`, 'openrouter:indice'), JSON.stringify({ version: 1, chiavi: [[impronta, 0, null, null]] }));
    m.set(chiave(`${SERVIZIO_POOL}-desktop`, `openrouter:${impronta}`), 'SEGRETO-FINTO pool');
    m.set(chiave(`${SERVIZIO_FORNITORI}-desktop`, 'openrouter'), 'SEGRETO-FINTO pool');
    m.set(chiave(`${KEYRING_SERVICE_RICERCA}-desktop`, 'brave'), 'SEGRETO-FINTO brave');
    const esito = await pulisci();
    assert.equal(esito.ok, false, servizio);
    assert.deepEqual(esito.errori.map((e) => [e.tipo, e.id, e.messaggio]), [['servizio', servizio, '1 keychain entries could not be removed']]);
    assert.equal(m.has(chiave(`${servizio}-desktop`, account)), true);
    senzaSegreti(righe, esito);
    assert.equal(`${righe.join('\n')}${JSON.stringify(esito)}`.includes(impronta), false);
  }
});

test('PULIZIA-SERVIZI-08: the entries of a service with a longer name stay in the list and never block the cleanup', async () => {
  const { m, righe, pulisci } = await portachiavi();
  const altrui = [...SERVIZI_LETTI, SERVIZIO_IMPRONTE_COMPUTER_USE].map((s) => chiave(`${s}-desktop-preview`, 'solo-della-preview'));
  for (const k of altrui) m.set(k, 'SEGRETO-FINTO della preview');
  const esito = await pulisci();
  assert.deepEqual(esito.errori, []);
  assert.equal(esito.ok, true);
  for (const k of altrui) assert.equal(m.get(k), 'SEGRETO-FINTO della preview');
  altriIntatti(m);
  senzaSegreti(righe, esito);
});

test('PULIZIA-SERVIZI-09: an empty keychain is a clean one', async () => {
  const { m, pulisci } = await portachiavi();
  m.clear();
  const esito = await pulisci();
  assert.deepEqual(esito.errori, []);
  assert.equal(esito.ok, true);
});

test('PULIZIA-SERVIZI-10: what cannot be looked at after the removals never passes for clean', async () => {
  const { m, righe, keyring } = await portachiavi();
  const logger = { log: (t) => righe.push(String(t)), error: (t) => righe.push(String(t)) };
  const visti = new Set();
  /* the list answers once per service, then breaks */
  const elenca = (s) => { if (visti.has(s)) throw new Error('list refused SEGRETO-FINTO'); visti.add(s); return keyring.elenca(s); };
  const muto = await puliziaDatiDesktop({ keyring: { ...keyring, elenca }, logger, delPacchetto: () => true });
  assert.equal(muto.ok, false);
  assert.equal(muto.errori.filter((e) => e.messaggio === 'the keychain does not list its entries').length, 7);
  /* an entry still in the list whose value cannot be read counts as still there */
  m.set(chiave(`${SERVIZIO_REMOTO}-desktop`, 'vapid'), 'SEGRETO-FINTO');
  const chiuso = await puliziaDatiDesktop({ keyring: { ...keyring, remove: () => false, get: (s, a) => { if (a === 'vapid') throw new Error('locked SEGRETO-FINTO'); return null; } }, logger, delPacchetto: () => true });
  assert.deepEqual(chiuso.errori.map((e) => [e.id, e.messaggio]), [[SERVIZIO_REMOTO, '1 keychain entries could not be removed']]);
  senzaSegreti(righe, [muto, chiuso]);
});

test('PULIZIA-SERVIZI-11: `remove` tells what the keychain answered, through the namespace too', async () => {
  const { keyring } = await portachiavi({ tace: (s) => s === `${SERVIZIO_REMOTO}-desktop` });
  const desktop = avvolgiAdattatoreKeyring(keyring, SCOPE_DESKTOP, { delPacchetto: () => true });
  assert.equal(desktop.remove(SERVIZIO_REMOTO, 'vapid'), false);
  assert.equal(desktop.remove(SERVIZIO_CHATGPT, 'sessione:indice'), true);
  assert.equal(desktop.remove(SERVIZIO_CHATGPT, 'sessione:indice'), false, 'an absent entry');
});

test('PULIZIA-SERVIZI-05: a service the app reads its secrets from is a service the cleanup covers', async () => {
  const { pulisci } = await portachiavi();
  const coperti = new Set((await pulisci()).cancellati.filter((v) => v.tipo === 'servizio').map((v) => v.id));
  for (const servizio of [...SERVIZI_LETTI, SERVIZIO_IMPRONTE_COMPUTER_USE]) assert.ok(coperti.has(servizio) || servizio === SERVIZIO_INDICE_POOL, servizio);
});
