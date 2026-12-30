import assert from 'node:assert/strict';
import test from 'node:test';
import { createSessionRegistry } from '../src/session-registry.mjs';

const intervallo = 60_001;
const tettoScritturaAssestamentoMs = 60_002;

function banco(t, lettore, allAvvio = () => {}) {
  const fine = Promise.withResolvers();
  const registro = createSessionRegistry({
    modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: (id) => ({ cartella: '/tmp/' + id, comandoProva: 'npm test', task: { id, consegna: 'prova' } }),
    avviaSessioneFn: input => { allAvvio(input); return fine.promise; }, tettoScritturaAssestamentoMs,
    lettorePorteServerLocali: lettore, intervalloServerLocaliMs: intervallo,
    sondaServerLocaliFn: async () => null,
  });
  const concludi = () => fine.resolve({ ok: true, esito: { detto: 'fine', comeFinita: 'concluso', messaggiFinali: [] } });
  t.after(concludi);
  return { registro, concludi };
}

test('P5-STOP chiudi cancella il timer del monitor una volta sola e non chiude il lettore iniettato', async t => {
  const lettore = { leggi: t.mock.fn(), chiudi: t.mock.fn() };
  const { registro } = banco(t, lettore);
  const { sessionId } = registro.avvia('primo');
  const avvia = t.mock.method(globalThis, 'setInterval');
  const ferma = t.mock.method(globalThis, 'clearInterval');
  const timer = () => avvia.mock.calls.filter(c => c.arguments[1] === intervallo);
  t.after(() => { for (const c of timer()) clearInterval(c.result); });

  assert.deepEqual(registro.serverLocali(sessionId), []);
  registro.serverLocali(sessionId);
  assert.equal(timer().length, 1);
  const handle = timer()[0].result;
  assert.equal(handle.hasRef(), false);
  const esito = await registro.chiudi();
  assert.deepEqual(esito, { scaduta: false, scrittureAttese: 0, giri: 0, sintesiInCorso: 0 });
  await registro.chiudi();
  assert.deepEqual(registro.serverLocali(sessionId), []);
  await registro.campionaServerLocaliOra();
  assert.equal(timer().length, 1);
  assert.equal(ferma.mock.calls.filter(c => c.arguments[0] === handle).length, 1);
  assert.equal(lettore.leggi.mock.callCount(), 0);
  assert.equal(lettore.chiudi.mock.callCount(), 0);
});

test('P5-STOP una chiusura durante il campione non avvia la lettura della sessione successiva', async t => {
  const attesa = Promise.withResolvers();
  const letture = [];
  let sospendi = false;
  const lettore = {
    async leggi({ pid }) {
      letture.push(...pid);
      if (sospendi) await attesa.promise;
      return { perPid: new Map(), perMarcatore: new Map() };
    },
  };
  let prossimoPid = 100;
  const { registro } = banco(t, lettore, input => {
    const pid = prossimoPid++;
    input.registraComandoFermabile({ toolCallId: 'call-' + pid, ferma: () => {}, pid: () => pid });
  });
  registro.avvia('primo');
  registro.avvia('secondo');
  await registro.campionaServerLocaliOra();
  assert.deepEqual(letture, [100, 101]);

  letture.length = 0;
  sospendi = true;
  const giro = registro.campionaServerLocaliOra();
  assert.deepEqual(letture, [100]);
  const chiusura = registro.chiudi();
  attesa.resolve();
  await Promise.all([giro, chiusura]);
  assert.deepEqual(letture, [100]);
});

test('P5-FINE il turno assestato subito libera il timer di sicurezza prima di chiudi', async t => {
  const { registro, concludi } = banco(t, null);
  t.after(() => registro.chiudi());
  const avvia = t.mock.method(globalThis, 'setTimeout');
  const ferma = t.mock.method(globalThis, 'clearTimeout');
  const { sessionId } = registro.avvia('primo');
  concludi();
  await registro.attendiAssestamento(sessionId);

  const timer = avvia.mock.calls.filter(c => c.arguments[1] === tettoScritturaAssestamentoMs);
  assert.equal(timer.length, 1);
  const handle = timer[0].result;
  t.after(() => clearTimeout(handle));
  assert.equal(ferma.mock.calls.filter(c => c.arguments[0] === handle).length, 1);
});
