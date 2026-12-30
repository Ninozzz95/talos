import assert from 'node:assert/strict';
import test from 'node:test';

import { creaSorveglianteServerLocali } from '../src/server-locali.mjs';

const processo = { pid: 10, toolCallId: 'avvio' };
const banner = { indirizzi: [{ porta: 5173 }], framework: 'Vite' };
const calma = () => new Promise((resolve) => setImmediate(resolve));

function banco({ richiediPorta = true } = {}) {
  const perPid = new Map([[10, [5173]]]);
  const rispondono = new Set([5173]);
  const sonde = [];
  const annunci = [];
  const s = creaSorveglianteServerLocali({
    richiediPorta,
    lettorePorte: { leggi: async () => ({ perPid, perMarcatore: new Map() }) },
    sonda: async (porta) => {
      sonde.push(porta);
      return rispondono.has(porta) ? `http://127.0.0.1:${porta}` : null;
    },
    onCambio: (id, server) => annunci.push({ id, ...server }),
    ora: () => 1000,
  });
  const campiona = async () => { await s.campiona('A', [processo]); await calma(); };
  return { s, campiona, perPid, rispondono, sonde, annunci };
}

test('P5-HTTP-01 una sola sonda per la porta pronta confermata, anche se il framework arriva dopo', async () => {
  const { s, campiona, sonde, annunci } = banco();
  await campiona();
  for (let i = 0; i < 4; i++) await campiona();
  for (let i = 0; i < 2; i++) {
    s.dallUscita('A', processo, banner, 'npm run dev');
    await calma();
  }
  assert.deepEqual(annunci.map((a) => [a.id, a.stato, a.framework]), [['A', 'pronto', null], ['A', 'pronto', 'Vite']]);
  assert.deepEqual(s.elenco('A'), [{
    porta: 5173, origine: 'http://127.0.0.1:5173', framework: 'Vite', comando: 'npm run dev',
    toolCallId: 'avvio', stato: 'pronto', fonti: ['uscita', 'porta'], aggiornatoAlle: 1000,
  }]);
  assert.deepEqual(sonde, [5173]);
});

test('P5-HTTP-02 appartenenza, tentativi in avvio, lettura incerta e ripartenza richiedono ancora conferma', async () => {
  const { s, campiona, perPid, rispondono, sonde, annunci } = banco();
  s.dallUscita('B', processo, banner);
  await calma();
  assert.equal(s.portaDellaSessione('B', 5173), false);
  s.dimentica('B');
  rispondono.clear();
  await campiona();
  assert.deepEqual(s.elenco('A'), []);
  assert.deepEqual(s.sessioniAttive(), ['A']);
  rispondono.add(5173);
  await campiona();
  assert.equal(s.portaDellaSessione('A', 5173), true);
  perPid.clear();
  await campiona();
  assert.equal(s.portaDellaSessione('A', 5173), true);
  assert.equal(sonde.length, 4);
  rispondono.clear();
  await campiona();
  assert.deepEqual(s.sessioniAttive(), []);
  assert.equal(s.portaDellaSessione('A', 5173), false);
  perPid.set(10, [5173]);
  rispondono.add(5173);
  await campiona();
  assert.equal(sonde.length, 6);
  assert.deepEqual(annunci.map((a) => a.stato), ['pronto', 'fermato', 'pronto']);
});

test('P5-HTTP-03 senza lettore il banner ripetuto non sostituisce il controllo periodico', async () => {
  const { s, campiona, perPid, sonde, rispondono, annunci } = banco({ richiediPorta: false });
  perPid.clear();
  s.dallUscita('A', processo, banner);
  s.dallUscita('A', processo, banner);
  await calma();
  s.dallUscita('A', processo, banner);
  await calma();
  rispondono.clear();
  await campiona();
  assert.deepEqual(annunci.map((a) => a.stato), ['pronto', 'fermato']);
  assert.deepEqual(sonde, [5173, 5173]);
});
