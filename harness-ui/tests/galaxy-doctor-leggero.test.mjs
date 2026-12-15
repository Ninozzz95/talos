/*
 * Galaxy V2, interruttore UNICO (giudice v3728, MEDIO 2): il client legge lo stato del server dal Doctor per TUTTI, senza un secondo
 * blocco suo. Per non far girare l'intera diagnosi a ogni apertura, `GET /api/v1/doctor?solo=labs` risponde solo con `labs.galaxyV2`,
 * dalla stessa costante del server, e non chiama i controlli. Ogni altra domanda resta rifiutata come prima.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttpApp } from '../src/http-app.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';

const chiamaCon = (opzioni) => creaChiamataInterna({
  httpApp: createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, ...opzioni }), porta: 4991,
});
const risposta = (p) => p.then((r) => r, (e) => e);
const spia = () => { const s = async () => { s.volte += 1; return { labs: { accesi: [], galaxyV2: false }, pesante: true }; }; s.volte = 0; return s; };

test('L10B-M2-S01 rossa: ?solo=labs dice lo stato del server senza far girare la diagnosi', async () => {
  for (const [acceso, opzioni] of [[false, {}], [false, { galaxyV2AccesoFn: () => 'true' }], [true, { galaxyV2AccesoFn: () => true }]]) {
    const diagnosiFn = spia();
    const r = await risposta(chiamaCon({ ...opzioni, diagnosiFn })({ metodo: 'GET', percorso: '/api/v1/doctor?solo=labs' }));
    assert.equal(r.stato, 200, JSON.stringify(r));
    assert.deepEqual(r.dati, { labs: { galaxyV2: acceso } });
    assert.equal(diagnosiFn.volte, 0, 'la diagnosi intera non parte');
  }
});

test('L10B-M2-S02 ogni altra domanda al Doctor resta rifiutata; senza domanda la diagnosi intera come prima', async () => {
  for (const q of ['?altro=1', '?solo=tutto', '?solo=labs&x=1', '?solo=labs&solo=labs']) {
    const r = await risposta(chiamaCon({ diagnosiFn: spia() })({ metodo: 'GET', percorso: `/api/v1/doctor${q}` }));
    assert.equal(r.code, 'QUERY_INVALID', `${q}: ${JSON.stringify(r)}`);
  }
  const diagnosiFn = spia();
  const piena = await risposta(chiamaCon({ diagnosiFn })({ metodo: 'GET', percorso: '/api/v1/doctor' }));
  assert.equal(piena.stato, 200);
  assert.equal(piena.dati.pesante, true);
  assert.equal(diagnosiFn.volte, 1);
});

test('L10B-M2-S03 la lettura leggera passa dallo stesso cancello delle altre /api/v1: senza il cookie giusto 401, col cookie 200', async (t) => {
  const { createServer } = await import('node:http');
  const TOKEN = 'cd'.repeat(32);
  const diagnosiFn = spia();
  const server = createServer(createHttpApp({ token: TOKEN, staticHandler: async () => null, diagnosiFn, galaxyV2AccesoFn: () => true }));
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(0, '127.0.0.1', ok); });
  t.after(() => new Promise((ok) => server.close(ok)));
  const url = `http://127.0.0.1:${server.address().port}/api/v1/doctor?solo=labs`;
  for (const cookie of [undefined, `talos_token=${'x'.repeat(64)}`]) {
    const r = await fetch(url, cookie ? { headers: { cookie } } : {});
    assert.equal(r.status, 401, `cookie ${cookie ?? 'assente'}`);
    assert.equal((await r.json()).error.code, 'AUTH_REQUIRED');
  }
  const buona = await fetch(url, { headers: { cookie: `talos_token=${TOKEN}` } });
  assert.equal(buona.status, 200);
  assert.deepEqual((await buona.json()).data, { labs: { galaxyV2: true } });
  assert.equal(diagnosiFn.volte, 0);
});
