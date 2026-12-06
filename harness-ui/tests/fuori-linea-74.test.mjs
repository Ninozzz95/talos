/*
 * Riga 74 del registro dell'owner (decisione 11/11/2026 13:56, punto 2): un interruttore unico «niente rete se non serve» per chi
 * installa. `TALOS_OFFLINE=1` spegne insieme le due cose che il PC manda da solo (PRIVACY.md): il controllo degli aggiornamenti e il
 * catalogo pubblico dei modelli. Le due variabili di prima restano. Un valore che nessuno capisce tiene la rete spenta (come pi,
 * `PI_OFFLINE`, packages/coding-agent/src/core/package-manager.ts:84, ma chiuso anche sull'errore di battitura).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig } from '../src/config.mjs';
import { aggiornamentiSpentiDallAmbiente } from '../desktop/aggiornamenti.mjs';

test('74: TALOS_OFFLINE spegne il catalogo pubblico dei modelli', () => {
  for (const v of ['1', 'on', 'true', 'YES', ' 1 ', 'sì']) {
    assert.equal(loadConfig({ TALOS_OFFLINE: v }, import.meta.url).catalogoPubblicoSpento, true, v);
  }
  for (const v of ['', '0', 'off', ' off ', 'false', 'no']) {
    assert.equal(loadConfig({ TALOS_OFFLINE: v }, import.meta.url).catalogoPubblicoSpento, false, v);
  }
  assert.equal(loadConfig({ TALOS_OFFLINE: '0', TALOS_HARNESS_UI_CATALOGO_PUBBLICO: 'off' }, import.meta.url).catalogoPubblicoSpento, true,
    'la variabile di prima vale ancora da sola');
});

test('74: TALOS_OFFLINE spegne il controllo degli aggiornamenti', () => {
  for (const v of ['1', 'on', 'true', 'yes', 'sì']) assert.equal(aggiornamentiSpentiDallAmbiente({ TALOS_OFFLINE: v }), true, v);
  for (const v of ['', '0', 'off', 'false', 'no']) assert.equal(aggiornamentiSpentiDallAmbiente({ TALOS_OFFLINE: v }), false, v);
  assert.equal(aggiornamentiSpentiDallAmbiente({ TALOS_OFFLINE: '0', TALOS_DESKTOP_AGGIORNAMENTI: 'off' }), true);
});
