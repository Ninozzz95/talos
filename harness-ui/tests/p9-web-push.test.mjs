import { creaAdattatorePortachiaviInMemoria } from '../src/adattatore-keyring.mjs';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

test('P9 · creare il coordinatore remoto senza inviare notifiche non carica web-push', async t => {
  let caricamenti = 0;
  const gancio = registerHooks({
    resolve(nome, contesto, continua) {
      if (nome === 'web-push') caricamenti++;
      return continua(nome, contesto);
    },
  });
  t.after(() => gancio.deregister());
  const { creaRemoto } = await import('../src/remoto/index.mjs');
  const coordinatore = creaRemoto({ keyring: creaAdattatorePortachiaviInMemoria(), fileTelefoni: 'telefoni.json', fileImpostazioni: 'impostazioni.json' });
  assert.equal(typeof coordinatore.stato, 'function');
  assert.equal(caricamenti, 0);
});
