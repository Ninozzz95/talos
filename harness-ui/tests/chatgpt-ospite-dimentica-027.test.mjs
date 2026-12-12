/* Giudice 10/12/2026 20:57 (difetto trovato dal lavoro del telefono): `dimentica()` della custodia ospite di ChatGPT non chiudeva le
   attese aperte di `attendiTokenNuovo`. Un rinnovo fallito («Scollega» o rifiuto dell'app, rotta /access/remove) chiudeva il giro solo
   allo scadere dei 10 s invece che subito. Ora `dimentica()` rifiuta subito ogni attesa con CHATGPT_TOKEN_DA_RINNOVARE e toglie timer e
   ascoltatore di «Ferma». Il telefono usa questo file byte per byte. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { creaAccessoChatgptOspite, CODICE_DA_RINNOVARE } from '../src/chatgpt-accesso-ospite.mjs';

const ORA = 1_000_000_000;
const UNA_ORA = 60 * 60 * 1000;

test('OSP-DIM-01 — dimentica() during a wait: the wait is refused at once with CHATGPT_TOKEN_DA_RINNOVARE, not after 10 s', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  const inizio = performance.now();
  const attesa = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 10_000 });
  ospite.dimentica();
  await assert.rejects(attesa, (e) => e.code === CODICE_DA_RINNOVARE);
  assert.ok(performance.now() - inizio < 1000, 'refused at once, not at the 10 s deadline');
  assert.equal(ospite.stato().collegato, false);
});

test('OSP-DIM-02 — two waits open: dimentica() refuses both; a token pushed later does not reopen them and is kept', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  const esiti = [];
  const inizio = performance.now();
  const a = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 10_000 }).then((t) => esiti.push(`a:${t}`), (e) => esiti.push(`a:${e.code}`));
  const b = ospite.attendiTokenNuovo({ rifiutato: 'ALTRO', entroMs: 10_000 }).then((t) => esiti.push(`b:${t}`), (e) => esiti.push(`b:${e.code}`));
  ospite.dimentica();
  await Promise.all([a, b]);
  assert.ok(performance.now() - inizio < 1000, 'both refused at once');
  assert.deepEqual(esiti.sort(), [`a:${CODICE_DA_RINNOVARE}`, `b:${CODICE_DA_RINNOVARE}`]);
  assert.equal(ospite.ricevi({ accessToken: 'NUOVO', scadeAlle: ORA + UNA_ORA }), null);
  assert.deepEqual(esiti.length, 2, 'the refused waits stay refused');
  assert.equal(await ospite.tokenDiAccesso(), 'NUOVO');
});

test('OSP-DIM-03 (giudice) — a wait already resolved is not touched by dimentica()', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  const attesa = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 10_000 });
  ospite.ricevi({ accessToken: 'NUOVO', scadeAlle: ORA + UNA_ORA });
  assert.equal(await attesa, 'NUOVO');
  ospite.dimentica();
  assert.equal(await attesa, 'NUOVO', 'still resolved with the token it got');
  assert.equal(ospite.stato().collegato, false);
});

test('OSP-DIM-04 (giudice) — dimentica() twice, with and without open waits, throws nothing', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  assert.doesNotThrow(() => { ospite.dimentica(); ospite.dimentica(); });
  const inizio = performance.now();
  const attesa = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 10_000 });
  assert.doesNotThrow(() => { ospite.dimentica(); ospite.dimentica(); });
  await assert.rejects(attesa, (e) => e.code === CODICE_DA_RINNOVARE);
  assert.ok(performance.now() - inizio < 1000, 'refused once, at once');
});

test('OSP-DIM-05 — after dimentica() the Stop listener is gone: a later Stop does not change the refusal', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  const c = new AbortController();
  const attesa = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 10_000, signal: c.signal });
  ospite.dimentica();
  c.abort();
  await assert.rejects(attesa, (e) => e.code === CODICE_DA_RINNOVARE && e.name !== 'AbortError');
});

test('OSP-DIM-06 AL CONTRARIO — without dimentica() the wait still ends at its own deadline with the same code, and Stop still stops it', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  await assert.rejects(ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 30 }), (e) => e.code === CODICE_DA_RINNOVARE);
  const c = new AbortController();
  const fermata = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 10_000, signal: c.signal });
  c.abort();
  await assert.rejects(fermata, (e) => e.name === 'AbortError');
});

test('OSP-DIM-07 — the timer of a wait closed by dimentica() is gone: a token pushed afterwards survives the old deadline', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  const attesa = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 40 });
  ospite.dimentica();
  await assert.rejects(attesa, (e) => e.code === CODICE_DA_RINNOVARE);
  assert.equal(ospite.ricevi({ accessToken: 'NUOVO', scadeAlle: ORA + UNA_ORA }), null);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(await ospite.tokenDiAccesso(), 'NUOVO', 'the old deadline must not forget the new token');
});

test('OSP-DIM-08 — the closed wait is really gone: the app pushing back the SAME token after dimentica() keeps it past the old deadline', async () => {
  const ospite = creaAccessoChatgptOspite({ clock: () => ORA });
  const attesa = ospite.attendiTokenNuovo({ rifiutato: 'VECCHIO', entroMs: 40 });
  ospite.dimentica();
  await assert.rejects(attesa, (e) => e.code === CODICE_DA_RINNOVARE);
  assert.equal(ospite.ricevi({ accessToken: 'VECCHIO', scadeAlle: ORA + UNA_ORA }), null);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(await ospite.tokenDiAccesso(), 'VECCHIO', 'a wait left armed would forget it at its deadline');
});
