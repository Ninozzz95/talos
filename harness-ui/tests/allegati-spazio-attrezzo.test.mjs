/*
 * Riga 8 (PC 0.2.7), giro 2 di cura, revisore della PARITA (punto 7): l attrezzo `allegati_spazio` dice al modello la scheda VERA delle
 * Impostazioni (Security and privacy › Attachment space, come la persona la vede: le due porte coincidono), «1 file» e mai «1 files»,
 * e conta i file caricati e non ancora mandati in una chat. Sul nucleo vero (`talosLavora`), fornitore finto, nessuna chiave.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { togliConfiniDati } from '../src/kernel/confine-dati.mjs';
import { DEFINIZIONE_SPAZIO_ALLEGATI } from '../src/kernel/vista-allegati-shell.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const GiB = 1024 ** 3;
const fornitore = (chiamate) => {
  let n = 0;
  return async () => {
    const c = chiamate[n];
    n += 1;
    const message = c
      ? { role: 'assistant', content: null, tool_calls: [{ id: `c${n}`, type: 'function', function: { name: c[0], arguments: JSON.stringify(c[1]) } }] }
      : { role: 'assistant', content: 'fatto' };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: c ? 'tool_calls' : 'stop' }] }), { headers: { 'Content-Type': 'application/json' } });
  };
};

async function chiedi(t, uso) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-spazio-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const esiti = [];
  await talosLavora({ cartella, task: { consegna: 'quanto spazio usano gli allegati?' }, modello: 'f', chiave: 'k', giriMassimi: 3, livelloAccesso: 'scrittura-progetto',
    fetchDiRete: fornitore([['allegati_spazio', {}]]), spazioAllegatiFn: async () => uso,
    onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(togliConfiniDati(String(e.content))); }, chiediApprovazioneFn: async () => false });
  return esiti.join('\n');
}

test('SPAZIO-G2-01 la descrizione e l esito indicano Settings › Security and privacy › Attachment space, mai «Settings > Data»', async (t) => {
  assert.match(DEFINIZIONE_SPAZIO_ALLEGATI.description, /Settings > Security and privacy > Attachment space/u);
  assert.doesNotMatch(DEFINIZIONE_SPAZIO_ALLEGATI.description, /Settings > Data/u);
  const esito = await chiedi(t, { byte: GiB, tetto: 20 * GiB, file: 1, liberiSulDisco: 100 * GiB, liberiMinimi: 5e9, perChat: [{ titolo: 'Viaggio', file: 1, byte: GiB }], senzaChat: { file: 1, byte: 1024 } });
  assert.match(esito, /To free space the person uses Settings > Security and privacy > Attachment space\./u, esito);
  assert.doesNotMatch(esito, /Settings > Data/u);
  assert.match(esito, /Attachments: 1\.00 GiB used of 20\.00 GiB \(1 file\)\./u, '«1 file», mai «1 files»');
  assert.match(esito, /- Viaggio: 1 file, 1\.00 GiB/u);
  assert.match(esito, /Not in any chat yet: 1 file, /u);
  assert.doesNotMatch(esito, /\b1 files\b/u);
});

test('SPAZIO-G2-02 al contrario: il plurale resta per 0 e per 2', async (t) => {
  const esito = await chiedi(t, { byte: 0, tetto: 20 * GiB, file: 2, liberiSulDisco: null, liberiMinimi: 5e9, perChat: [{ titolo: 'A', file: 2, byte: 10 }], senzaChat: { file: 0, byte: 0 } });
  assert.match(esito, /\(2 files\)\./u, esito);
  assert.match(esito, /- A: 2 files, /u);
  assert.doesNotMatch(esito, /Not in any chat yet/u);
});
