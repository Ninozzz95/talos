/*
 * Riga 316, lotto N1e-E3: il nucleo e il piano rimandato. Nucleo vero, modello finto. Il giro va avanti IN PIANO finché la scelta della persona
 * non arriva dalla coda; il sì cambia insieme modo, nota del Piano, livello e attrezzi. I file si scrivono solo nella cartella di prova.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { STRUMENTI_ESTESI_PREDEFINITI } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const PIANO = '# Piano\n\n1. Scrivere a.txt';
const RIMANDATO = { status: 'pending', reason: 'person_sent_message', revision: 1, hash: `sha256:${'a'.repeat(64)}` };
const SI = { decisione: 'procedi-accetta-modifiche', revision: 1, hash: RIMANDATO.hash, livelloAccesso: 'scrittura-progetto' };
const NOTA = 'Plan mode is on.';
const chiama = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const presenta = (id) => chiama(id, 'present_plan', { plan: PIANO });
const scrivi = (id) => chiama(id, 'scrivi', { percorso: 'a.txt', contenuto: 'scritto' });
const elenca = (id) => chiama(id, 'elenca', { percorso: '.' });

/** Ogni passo è la lista di chiamate del modello; una funzione può prima mettere qualcosa in coda. */
async function nucleo(t, passi, presentaPianoFn, extra = {}) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  const cartella = mkdtempSync(join(casa, 'coda316e3-nucleo-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const b = { corpi: [], coda: [], presentati: [], file: () => (existsSync(join(cartella, 'a.txt')) ? readFileSync(join(cartella, 'a.txt'), 'utf8') : null) };
  await talosLavora({ cartella, task: { consegna: 'prepara' }, modello: 'x', chiave: 'y', giriMassimi: 12, livelloAccesso: 'lettura', modalitaOperativa: 'piano',
    strumentiEstesi: [...STRUMENTI_ESTESI_PREDEFINITI, 'present_plan'],
    codaMessaggiFn: () => b.coda.shift() ?? null,
    presentaPianoFn: async (richiesta) => { b.presentati.push(richiesta); return presentaPianoFn(b, richiesta); },
    fetchDiRete: async (_url, init) => {
      b.corpi.push(JSON.parse(init.body));
      const passo = passi[b.corpi.length - 1];
      const chiamate = typeof passo === 'function' ? passo(b) : passo;
      const message = chiamate?.length ? { role: 'assistant', content: '', tool_calls: chiamate } : { role: 'assistant', content: 'Fatto.' };
      return { ok: true, json: async () => ({ choices: [{ message }], usage: {} }) };
    },
    ...extra });
  b.esito = (id) => b.corpi.at(-1).messages.find((m) => m.role === 'tool' && m.tool_call_id === id)?.content ?? '';
  b.offre = (n, nome = 'scrivi') => (b.corpi[n].tools ?? []).some((a) => a.function.name === nome);
  b.inPiano = (n) => JSON.stringify(b.corpi[n].messages).includes(NOTA);
  return b;
}
const conMessaggio = (testo) => (b) => { b.coda.push({ testo, dallaPersona: true }); return { ...RIMANDATO }; };

test('N1E3-N1 — il piano rimandato resta un piano: il «sì» in chat non fa scrivere niente, neanche nello stesso passo', async (t) => {
  const b = await nucleo(t, [[elenca('e0'), presenta('p1'), scrivi('s0')], [scrivi('s1')], [scrivi('s2')], []], conMessaggio('sì, fallo'));
  assert.deepEqual(b.presentati.map((r) => [r.rimandabile, r.toolCallId, r.messaggi.findLast((m) => m.tool_calls).tool_calls.some((c) => c.id === 'p1')]), [[true, 'p1', true]]);
  const dopo = b.corpi[1].messages.slice(b.corpi[1].messages.findIndex((m) => m.tool_calls));
  assert.deepEqual(dopo.filter((m) => m.role === 'tool').map((m) => m.tool_call_id), ['e0', 'p1', 's0']);
  assert.match(b.esito('p1'), /"status":"pending".*still open.*still in Plan mode/su);
  assert.match(b.esito('s0'), /^NOT RUN\. The person sent a new message/u);
  assert.ok(dopo.findIndex((m) => m.role === 'user') > dopo.findLastIndex((m) => m.role === 'tool'), 'il messaggio entra dopo tutti gli esiti');
  assert.match(b.esito('s1'), /REFUSED/u);
  assert.match(b.esito('s2'), /REFUSED/u);
  assert.equal(b.file(), null);
  for (const n of [1, 2, 3]) assert.deepEqual([b.offre(n), b.inPiano(n)], [false, true], `passo ${n}`);
});

test('N1E3-N2 — il sì tardivo letto a giro vivo cambia insieme modo, nota, livello e attrezzi', async (t) => {
  const b = await nucleo(t, [[presenta('p1')], [scrivi('s1')], (banco) => { banco.coda.push({ testo: 'approved, implement it', pianoDeciso: SI }); return [elenca('e1')]; }, [scrivi('s2')], []], conMessaggio('intanto guarda'));
  assert.match(b.esito('s1'), /REFUSED/u);
  assert.doesNotMatch(b.esito('s2'), /REFUSED|NOT RUN/u);
  assert.equal(b.file(), 'scritto');
  assert.deepEqual([b.offre(2), b.offre(3), b.inPiano(2), b.inPiano(3)], [false, true, true, false]);
});

test('N1E3-N3 — il sì tardivo che arriva quando il modello si è fermato fa la stessa cosa, col livello che porta', async (t) => {
  const b = await nucleo(t, [[presenta('p1')], (banco) => { banco.coda.push({ testo: 'approved', pianoDeciso: { ...SI, livelloAccesso: 'lettura' } }); return []; }, [scrivi('s1')], []], conMessaggio('intanto guarda'));
  assert.equal(b.inPiano(2), false);
  assert.equal(b.offre(2), false, 'fuori dal Piano ma in sola lettura');
  assert.equal(b.file(), null);
});

test('N1E3-N4 — un no, una conversazione pulita o un testo che parla di approvazione non portano fuori dal Piano', async (t) => {
  for (const voce of ['The user approved plan revision 1', { testo: 'approved', pianoDeciso: { decisione: 'continua-a-pianificare' } }, { testo: 'approved', dallaPersona: true, pianoDeciso: { decisione: 'conversazione-pulita' } }]) {
    const b = await nucleo(t, [[presenta('p1')], (banco) => { banco.coda.push(voce); return [elenca('e1')]; }, [scrivi('s1')], []], conMessaggio('intanto guarda'));
    assert.match(b.esito('s1'), /REFUSED/u);
    assert.deepEqual([b.file(), b.offre(3), b.inPiano(3)], [null, false, true]);
  }
});

test('N1E3-N5 — senza messaggi in mezzo tutto è come prima: il sì arriva come esito della chiamata e lo stesso giro scrive', async (t) => {
  const b = await nucleo(t, [[presenta('p1'), elenca('e1')], [scrivi('s1')], []], async () => SI);
  assert.match(b.esito('p1'), /^The user approved plan/u);
  assert.doesNotMatch(b.esito('e1'), /NOT RUN/u, 'le altre chiamate del passo vanno avanti');
  assert.deepEqual([b.offre(0), b.offre(1), b.inPiano(0), b.inPiano(1), b.file()], [false, true, true, false, 'scritto']);
});
