/*
 * Riga 316, lotto G: l'avviso di una carta scaduta lo scrive TALOS, non la persona. Il nucleo lo legge, ma un comando o una prova rossa resta
 * rossa e il richiamo prima di chiudere arriva lo stesso. Un messaggio della persona azzera ancora. Nucleo vero, modello e rete finti.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { avvisoDellaScadenza } from '../src/kernel/permesso-tardivo.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const NODE = JSON.stringify(process.execPath);
const chiama = (id, name, argomenti) => ({ tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(argomenti) } }] });
const shell = (id, comando) => chiama(id, 'shell', { comando });
const scrivi = (id) => chiama(id, 'scrivi', { percorso: `f-${id}.txt`, contenuto: 'x' });
const testo = (content) => ({ content });
const AVVISO = avvisoDellaScadenza('shell', 'call_9');
const DI_TALOS = { testo: AVVISO, avvisoDiTalos: true };
const DELLA_PERSONA = { testo: 'lascia stare, va bene così', dallaPersona: true };

/** `inCoda`: `{ dopo, traIPassi, voce }`, la voce che il nucleo trova allo sguardo di quel tipo dopo quella risposta del modello. */
async function giro(risposte, inCoda) {
  const cartella = cartellaDiProva('talos-316g-rossa-');
  writeFileSync(join(cartella, 'rossa.test.mjs'), "console.log('# tests 1'); console.log('# pass 0'); console.log('# fail 1'); process.exit(1);\n");
  writeFileSync(join(cartella, 'esce-uno.mjs'), 'process.exit(1);\n');
  const corpi = [], eventi = [];
  let daDare = inCoda;
  await talosLavora({
    cartella, task: { consegna: 'correggi il difetto' }, modello: 'x', chiave: 'y', permessi: 'bypass',
    codaMessaggiFn: ({ traIPassi = false } = {}) => {
      if (!daDare || daDare.dopo !== corpi.length || Boolean(daDare.traIPassi) !== traIPassi) return null;
      const { voce } = daDare;
      daDare = null;
      return voce;
    },
    onGiro: (e) => eventi.push(e),
    fetchDiRete: async (_url, o) => {
      corpi.push(JSON.parse(o.body));
      const r = risposte[corpi.length - 1] ?? testo('Chiuso.');
      return new Response(JSON.stringify({ choices: [{ index: 0, finish_reason: r.tool_calls ? 'tool_calls' : 'stop',
        message: { role: 'assistant', content: r.content ?? null, ...(r.tool_calls ? { tool_calls: r.tool_calls } : {}) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal(daDare, null, 'premessa: la voce è stata letta');
  return { ripartenze: eventi.filter((e) => e.tipo === 'continuazione').map((e) => e.motivo),
    letto: (frase) => corpi.at(-1).messages.some((m) => m.role === 'user' && m.content === frase) };
}
const PROVA = [scrivi('a'), shell('b', `${NODE} rossa.test.mjs`), shell('c', 'echo fatto'), shell('d', 'echo fatto')];
const COMANDO = [scrivi('a'), shell('b', 'echo fatto'), shell('c', 'echo fatto'), shell('d', `${NODE} esce-uno.mjs`)];

test('G-N5-01 — a fine turno: l’avviso di scadenza si legge e il richiamo sulla prova rossa arriva, una volta sola', async () => {
  const g = await giro([...PROVA, testo('Fatto.'), testo('Ho letto.')], { dopo: 5, voce: DI_TALOS });
  assert.equal(g.letto(AVVISO), true, 'il modello lo legge');
  assert.deepEqual(g.ripartenze, ['prova-rossa']);
});

test('G-N5-02 — a fine turno: lo stesso per un comando rosso che non è una prova', async () => {
  const g = await giro([...COMANDO, testo('Fatto.'), testo('Ho letto.')], { dopo: 5, voce: DI_TALOS });
  assert.deepEqual([g.letto(AVVISO), g.ripartenze], [true, ['comando-rosso']]);
});

test('G-N5-03 — fra un passo e l’altro: l’avviso non fa dimenticare il comando rosso', async () => {
  const g = await giro([...COMANDO, testo('Fatto.')], { dopo: 4, traIPassi: true, voce: DI_TALOS });
  assert.deepEqual([g.letto(AVVISO), g.ripartenze], [true, ['comando-rosso']]);
});

test('G-N5-04 — AL CONTRARIO: un messaggio della persona azzera ancora, a fine turno e fra i passi', async () => {
  for (const [che, risposte, quando] of [
    ['prova, fine turno', [...PROVA, testo('Fatto.'), testo('Ho letto.')], { dopo: 5 }],
    ['comando, fine turno', [...COMANDO, testo('Fatto.'), testo('Ho letto.')], { dopo: 5 }],
    ['comando, fra i passi', [...COMANDO, testo('Fatto.')], { dopo: 4, traIPassi: true }],
  ]) {
    const g = await giro(risposte, { ...quando, voce: DELLA_PERSONA });
    assert.deepEqual([g.letto(DELLA_PERSONA.testo), g.ripartenze], [true, []], che);
  }
});

test('G-N5-05 — AL CONTRARIO: con un comando verde l’avviso non inventa un richiamo', async () => {
  const g = await giro([scrivi('a'), shell('b', 'echo fatto'), shell('c', 'echo fatto'), shell('d', 'echo fatto'), testo('Fatto.'), testo('Ho letto.')], { dopo: 5, voce: DI_TALOS });
  assert.deepEqual([g.letto(AVVISO), g.ripartenze], [true, []]);
});
