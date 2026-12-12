import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { avviaSessione } from '../src/agent-service.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * Cura F1 PC 0.2.6 (giudice v3031, 01/12/2026) — il lavoro 11 e le cartelle bloccate per il dispositivo del giro.
 *   `document_create { images }` leggeva i percorsi senza passare da `motivoBloccato` (il diniego secco della 0.2.5), e il documento
 *   e l'immagine generata si scrivevano dove dice il titolo o la cartella delle creazioni, anche dentro una bloccata.
 */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const FINITO = { role: 'assistant', content: 'fatto', tool_calls: [] };
const chiamata = (nome, argomenti) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } }] });

function rete(...risposte) {
  const corpi = [];
  return {
    corpi,
    fetch: async (_url, opzioni) => {
      corpi.push(JSON.parse(opzioni.body));
      const scelta = risposte[Math.min(corpi.length - 1, risposte.length - 1)];
      return Response.json({ choices: [{ index: 0, message: scelta, finish_reason: scelta.tool_calls?.length ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
    },
  };
}
const esitoDelloStrumento = (corpi) => corpi[1]?.messages.find((m) => m.role === 'tool')?.content ?? '';

function cartellaConSegreta(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'ib-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  mkdirSync(join(cartella, 'segreta'));
  mkdirSync(join(cartella, 'foto'));
  writeFileSync(join(cartella, 'segreta', 'a.png'), PNG);
  writeFileSync(join(cartella, 'foto', 'b.png'), PNG);
  return cartella;
}

/* Un giro del nucleo con `document_create` acceso (P5) e Accesso pieno: nessuna carta, decide solo il diniego delle bloccate. */
async function giroDelDocumento(cartella, images, percorsiBloccatiFn) {
  const r = rete(chiamata('document_create', { format: 'md', title: 'guida', body: '[image 1]', images }), FINITO);
  const viste = [];
  await talosLavora({ cartella, task: { consegna: 'guida' }, modello: 'x', chiave: 'y', fetchDiRete: r.fetch, livelloAccesso: 'accesso-pieno',
    strumentiEstesi: ['document_create'], strumentiDaSoli: true, percorsiBloccatiFn,
    onDocumento: async (spec) => { viste.push(spec); return { ok: true, esito: 'created' }; } });
  return { viste, esito: esitoDelloStrumento(r.corpi) };
}

test('IB-1: un\'immagine dentro una cartella bloccata ⇒ REFUSED, l\'ospite non la legge; fuori dalle bloccate passa', async (t) => {
  const cartella = cartellaConSegreta(t);
  const bloccate = async () => [join(cartella, 'segreta')];
  const dentro = await giroDelDocumento(cartella, ['foto/b.png', 'segreta/a.png'], bloccate);
  assert.equal(dentro.viste.length, 0, 'onDocumento mai chiamato');
  assert.match(dentro.esito, /^REFUSED\. "segreta\/a\.png" is inside a folder the person blocked .* Nothing was created\.$/su);
  const primo = await giroDelDocumento(cartella, ['segreta/a.png'], bloccate);
  assert.equal(primo.viste.length, 0, 'anche come prima immagine');
  const fuori = await giroDelDocumento(cartella, ['foto/b.png'], bloccate);
  assert.equal(fuori.viste.length, 1, 'fuori dalle bloccate: chiamato');
  assert.deepEqual(fuori.viste[0].images, ['foto/b.png']);
});

test('IB-2: elenco delle bloccate illeggibile ⇒ REFUSED con le immagini; senza immagini il documento passa come prima', async (t) => {
  const cartella = cartellaConSegreta(t);
  const rotto = async () => { throw new Error('consensi illeggibili'); };
  const conImmagini = await giroDelDocumento(cartella, ['foto/b.png'], rotto);
  assert.equal(conImmagini.viste.length, 0);
  assert.match(conImmagini.esito, /^REFUSED\. .*REMOTE_CONSENTS_UNREADABLE.* Nothing was created\.$/su);
  const senza = await giroDelDocumento(cartella, [], rotto);
  assert.equal(senza.viste.length, 1);
});

test('IB-3: una giunzione FUORI dalla bloccata che porta DENTRO ⇒ REFUSED (si guarda il percorso vero)', async (t) => {
  const cartella = cartellaConSegreta(t);
  /* Su Windows un collegamento simbolico vuole un privilegio: la giunzione su una cartella no (e Node la crea con 'junction'). */
  symlinkSync(join(cartella, 'segreta'), join(cartella, 'foto', 'scorciatoia'), 'junction');
  const { viste, esito } = await giroDelDocumento(cartella, ['foto/scorciatoia/a.png'], async () => [join(cartella, 'segreta')]);
  assert.equal(viste.length, 0, 'onDocumento mai chiamato');
  assert.match(esito, /^REFUSED\. .*Nothing was created\.$/su);
});

/* Dall'ospite vero (agent-service + nucleo): dove si SCRIVE il documento e l'immagine generata. */
async function giroDallOspite(cartella, risposta, extra = {}) {
  const r = rete(risposta, FINITO);
  const fine = await avviaSessione({ cartella, task: { consegna: 'prova' }, modello: 'z-ai/glm-5.3-flash', chiave: 'k', onEvento: () => {},
    livelloAccesso: 'accesso-pieno', strumentiEstesi: ['document_create', 'generate_image'], strumentiDaSoli: true,
    percorsiBloccatiFn: async () => [join(cartella, 'segreta')],
    talosLavoraFn: (opzioni) => talosLavora({ ...opzioni, fetchDiRete: r.fetch }), ...extra });
  assert.equal(fine.erroreInterno ?? null, null);
  return esitoDelloStrumento(r.corpi);
}

test('IB-4: document_create non scrive dentro una cartella bloccata (titolo con la cartella, o attraverso una giunzione)', async (t) => {
  const cartella = cartellaConSegreta(t);
  const esito = await giroDallOspite(cartella, chiamata('document_create', { format: 'md', title: 'segreta/nota', body: 'x' }));
  assert.match(esito, /^REFUSED\. .*segreta.* Nothing was created\.$/su);
  assert.deepEqual(readdirSync(join(cartella, 'segreta')), ['a.png'], 'niente di nuovo nella bloccata');
  symlinkSync(join(cartella, 'segreta'), join(cartella, 'porta'), 'junction');
  const accoda = await giroDallOspite(cartella, chiamata('document_create', { format: 'md', title: 'porta/nota', body: 'x' }));
  assert.match(accoda, /^REFUSED\. .*Nothing was created\.$/su);
  assert.deepEqual(readdirSync(join(cartella, 'segreta')), ['a.png']);
  const fuori = await giroDallOspite(cartella, chiamata('document_create', { format: 'md', title: 'note/nota', body: 'x' }));
  assert.match(fuori, /^Created "note\/nota\.md"/u);
});

test('IB-5: generate_image non salva in una cartella delle creazioni bloccata; fuori sì', async (t) => {
  const cartella = cartellaConSegreta(t);
  const immagineFinta = { immagine: { modello: 'm', nativo: true }, generaImmagineFn: async () => ({ mediaType: 'image/png', bytes: PNG, fileStem: 'muro' }) };
  const esito = await giroDallOspite(cartella, chiamata('generate_image', { prompt: 'muro' }), { ...immagineFinta, cartellaCreazioni: join(cartella, 'segreta') });
  assert.match(esito, /^REFUSED\. .*segreta.* Nothing was created\.$/su);
  assert.equal(existsSync(join(cartella, 'segreta', 'muro.png')), false);
  const fuori = await giroDallOspite(cartella, chiamata('generate_image', { prompt: 'muro' }), { ...immagineFinta, cartellaCreazioni: join(cartella, 'foto') });
  assert.doesNotMatch(fuori, /REFUSED/u);
  assert.equal(existsSync(join(cartella, 'foto', 'muro.png')), true);
});

test('IB-6: document_create non scrive in una cartella delle creazioni bloccata (percorso assoluto finale); fuori sì', async (t) => {
  /* Revisore della cura 01/12: IB-4 usava solo la radice; il mutante «percorso relativo» (agent-service, documento) sopravviveva. */
  const cartella = cartellaConSegreta(t);
  const documento = chiamata('document_create', { format: 'md', title: 'nota', body: 'x' });
  const esito = await giroDallOspite(cartella, documento, { cartellaCreazioni: join(cartella, 'segreta') });
  assert.match(esito, /^REFUSED\. .*segreta.* Nothing was created\.$/su);
  assert.deepEqual(readdirSync(join(cartella, 'segreta')), ['a.png'], 'niente di nuovo nella bloccata');
  const fuori = await giroDallOspite(cartella, documento, { cartellaCreazioni: join(cartella, 'foto') });
  assert.doesNotMatch(fuori, /REFUSED/u);
  assert.equal(existsSync(join(cartella, 'foto', 'nota.md')), true);
});

test('IB-7: generate_image con la cartella delle creazioni bloccata non chiama il generatore (non si paga un rifiuto)', async (t) => {
  /* Reperto 10 della revisione Gemini (02/12, riga 290): il controllo F1 stava DOPO `generaImmagineFn`, la generazione a pagamento. */
  const cartella = cartellaConSegreta(t);
  let chiamate = 0;
  const generaImmagineFn = async () => { chiamate += 1; return { mediaType: 'image/png', bytes: PNG, fileStem: 'muro' }; };
  const esito = await giroDallOspite(cartella, chiamata('generate_image', { prompt: 'muro' }),
    { immagine: { modello: 'm', nativo: true }, generaImmagineFn, cartellaCreazioni: join(cartella, 'segreta') });
  assert.match(esito, /^REFUSED\. .*segreta.* Nothing was created\.$/su);
  assert.equal(chiamate, 0, 'il generatore a pagamento non parte per un rifiuto già deciso');
  const rotto = await avviaSessione({ cartella, task: { consegna: 'prova' }, modello: 'z-ai/glm-5.3-flash', chiave: 'k', onEvento: () => {},
    livelloAccesso: 'accesso-pieno', strumentiEstesi: ['generate_image'], strumentiDaSoli: true, immagine: { modello: 'm', nativo: true }, generaImmagineFn,
    cartellaCreazioni: join(cartella, 'foto'), percorsiBloccatiFn: async () => { throw new Error('consensi illeggibili'); },
    talosLavoraFn: (opzioni) => talosLavora({ ...opzioni, fetchDiRete: rete(chiamata('generate_image', { prompt: 'muro' }), FINITO).fetch }) });
  assert.equal(rotto.erroreInterno ?? null, null);
  assert.equal(chiamate, 0, 'elenco delle bloccate illeggibile: si rifiuta prima di pagare');
  const fuori = await giroDallOspite(cartella, chiamata('generate_image', { prompt: 'muro' }),
    { immagine: { modello: 'm', nativo: true }, generaImmagineFn, cartellaCreazioni: join(cartella, 'foto') });
  assert.doesNotMatch(fuori, /REFUSED/u);
  assert.equal(chiamate, 1, 'fuori dalle bloccate si genera una volta');
});
