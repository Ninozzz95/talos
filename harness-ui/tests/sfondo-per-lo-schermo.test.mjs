/*
 * ⛔ Cura 0.2.9 (giudice, 19/12/2026 notte) — un comando in sottofondo che finisce mentre l'agente lavora va in coda coi suoi fatti, e la
 *   coda va agli schermi (`talos.coda`, `statoCoda`); il comando fermato dalla persona va anche nel giornale (`talos.processo-sfondo`).
 *   Lì il comando arrivava in chiaro coi segreti. Ora gli schermi ricevono la copia coperta (`sfondo-per-lo-schermo.mjs`), mentre il
 *   MODELLO legge sempre il comando vero: la prova lo controlla anche al contrario.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { comandoSfondoPerLoSchermo, voceDiCodaPerLoSchermo } from '../src/sfondo-per-lo-schermo.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const SEGRETI = [
  ['curl -H "Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz0123" https://x.example &', 'sk-abcdefghijklmnopqrstuvwxyz0123'],
  ['mysql -u root --password hunter2secret db', 'hunter2secret'],
  ['AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY aws s3 ls', 'wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY'],
  ['curl "https://api.example.com/v1?token=abcd1234efgh5678ijkl"', 'abcd1234efgh5678ijkl'],
  ['git clone https://user:Sup3rS3cretPass@host.example/repo.git', 'Sup3rS3cretPass'],
  ['echo {"password":"hun', 'hun'],
  // giro 2 (revisore): il segreto sulla seconda riga, così una maschera che copre solo la prima riga muore
  ['cd x\ncurl -H "Authorization: Bearer sk-zyxwvutsrqponmlkjihgfedcba9876" https://y.example &', 'sk-zyxwvutsrqponmlkjihgfedcba9876'],
];
const [BEARER, TOKEN] = SEGRETI[0];

function runtimeControllabile() {
  const runs = [];
  return {
    runs,
    avviaSessioneFn(input) {
      let resolve;
      const promise = new Promise((r) => { resolve = r; });
      const index = runs.length;
      runs.push({ input, resolve });
      input.onEvento({ type: 'RunStarted', threadId: `t${index}`, runId: `r${index}` });
      return promise;
    },
    fine(index) {
      const run = runs[index];
      run.input.onEvento({ type: 'RunFinished', threadId: `t${index}`, runId: `r${index}` });
      run.resolve({ ok: true, esito: { detto: `risposta ${index}`, comeFinita: 'concluso',
        messaggiFinali: [{ role: 'user', content: 'avvia il server' }, { role: 'assistant', content: 'avviato in sottofondo' }] } });
    },
  };
}
const opzioni = (cartellaStore, runtime) => ({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
  preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'avvia il server' } }),
  modello: 'm', chiave: 'k', cartellaEsisteFn: () => true });
async function conStore(corpo) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-sfondo-schermo-'));
  try { await corpo(cartellaStore); }
  finally {
    try { await attendiScritture({ cartellaStore }); } catch { /* la pulizia serve comunque */ }
    rimuoviCartellaDiProva(cartellaStore);
  }
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

test('SFS-01: the screen copy covers every secret form; a harmless command and a non-background item are unchanged', () => {
  for (const [comando, segreto] of SEGRETI) {
    const coperto = comandoSfondoPerLoSchermo(comando);
    assert.ok(!coperto.includes(segreto), comando);
    assert.ok(coperto.includes('[redacted]'), comando);
    const voce = { id: 'a', testo: `The background command \`${comando}\` completed (exit code 0).`, origine: 'sfondo', sfondo: { comando, esito: 'riuscito', codice: 0 } };
    const schermo = voceDiCodaPerLoSchermo(voce);
    assert.ok(!schermo.testo.includes(segreto) && !schermo.sfondo.comando.includes(segreto), comando);
    assert.equal(voce.sfondo.comando, comando, 'the original item (what the model reads) is never touched');
  }
  assert.equal(comandoSfondoPerLoSchermo('npm test'), 'npm test');
  const innocua = { id: 'b', testo: 'The background command `npm test` completed (exit code 0).', origine: 'sfondo', sfondo: { comando: 'npm test' } };
  assert.equal(voceDiCodaPerLoSchermo(innocua), innocua);
  const persona = { id: 'c', testo: 'curl -H "Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz0123"', origine: null, sfondo: null };
  assert.equal(voceDiCodaPerLoSchermo(persona), persona, 'only the background facts drive the screen copy');
});

test('SFS-02: during a live turn the queue on screen hides the secret; the model still reads the real command', () => conStore(async (cartellaStore) => {
  const runtime = runtimeControllabile();
  const eventi = [];
  const registry = createSessionRegistry(opzioni(cartellaStore, runtime));
  const { sessionId } = registry.avvia('task');
  registry.iscriviti(sessionId, (e) => eventi.push(e));
  runtime.runs[0].input.segnalaUscitaSfondo({ toolCallId: 'call_bg', codice: 0, segnale: null, comando: BEARER, file: null });
  await pausa(70);
  const [voce] = registry.statoCoda(sessionId).voci;
  assert.equal(voce.origine, 'sfondo');
  assert.ok(!voce.sfondo.comando.includes(TOKEN), voce.sfondo.comando);
  assert.ok(!voce.testo.includes(TOKEN), voce.testo);
  assert.ok(voce.sfondo.comando.includes('Bearer [redacted]'));
  const annunci = eventi.filter((e) => e?.name === 'talos.coda');
  assert.ok(annunci.length > 0, 'premise: the queue was announced');
  assert.ok(!JSON.stringify(annunci).includes(TOKEN), 'no talos.coda event carries the token');
  runtime.fine(0);
  await registry.attendiAssestamento(sessionId);
  await pausa(120);
  assert.equal(runtime.runs.length, 2, 'woken once the turn settled');
  const nota = runtime.runs[1].input.messaggiIniziali.at(-1);
  assert.equal(nota.content, `The background command \`${BEARER}\` completed (exit code 0).`, 'AL CONTRARIO: the model reads the real command');
  runtime.fine(1);
  await registry.attendiAssestamento(sessionId);
  await registry.chiudi?.();
}));

test('SFS-03: a command stopped by the person reaches the journal and the screens covered (talos.processo-sfondo)', () => conStore(async (cartellaStore) => {
  const runtime = runtimeControllabile();
  const eventi = [];
  const registry = createSessionRegistry(opzioni(cartellaStore, runtime));
  const { sessionId } = registry.avvia('task');
  registry.iscriviti(sessionId, (e) => eventi.push(e));
  const input = runtime.runs[0].input;
  input.registraComandoFermabile({ toolCallId: 'call_bg', ferma: () => { setTimeout(() => input.segnalaUscitaSfondo({ toolCallId: 'call_bg', codice: null, segnale: 'SIGTERM', comando: BEARER }), 10); } });
  runtime.fine(0);
  await registry.attendiAssestamento(sessionId);
  assert.equal(registry.fermaComando(sessionId, 'call_bg'), 'fermato');
  await pausa(150);
  const uscite = eventi.filter((e) => e?.name === 'talos.processo-sfondo');
  assert.equal(uscite.length, 1, 'premise: the exit was announced');
  assert.equal(uscite[0].value.fermatoDallaPersona, true);
  assert.ok(uscite[0].value.comando.includes('Bearer [redacted]'), uscite[0].value.comando);
  assert.ok(!JSON.stringify(uscite).includes(TOKEN));
  await attendiScritture({ cartellaStore });
  const giornale = readFileSync(join(cartellaStore, `${sessionId}.jsonl`), 'utf8').split('\n').filter((r) => r.includes('talos.processo-sfondo'));
  assert.equal(giornale.length, 1, 'premise: the exit is in the journal');
  assert.ok(!giornale[0].includes(TOKEN), 'the journal line of the exit has no token');
  await registry.chiudi?.();
}));
