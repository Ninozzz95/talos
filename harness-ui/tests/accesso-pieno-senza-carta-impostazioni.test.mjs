/*
 * Owner 20/12/2026 («Permessi in accesso completo», gruppi 1 e 2): in accesso completo `app_settings` non chiede più per nessun gruppo
 * (permessi e fiducia della chat, utente di Ubuntu, coordinamento, catalogo pubblico, uso del computer, aggiornamenti). Negli altri
 * livelli la carta resta, e un sì automatico non basta. L'annulla esiste già: la ricevuta nell'esito e l'azione `undo`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { DEFINIZIONE_IMPOSTAZIONI, NOME_IMPOSTAZIONI } from '../src/kernel/impostazioni-app.mjs';

async function giro(t, { gruppi, livelloAccesso, risposta = false, azione = 'set' }) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-pieno-imp-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const carte = []; const fasi = []; let n = 0;
  const r = await talosLavora({
    cartella, task: { consegna: 'prova' }, modello: 'x', chiave: 'y', livelloAccesso,
    fetchDiRete: async () => {
      n += 1;
      const message = n === 1 ? { role: 'assistant', content: null, tool_calls: [{ id: 's1', type: 'function', function: { name: NOME_IMPOSTAZIONI, arguments: JSON.stringify({ action: azione, receipt_id: 'set-1', changes: [{ key: 'k', value: 'v' }], expected_revision: 1 }) } }] } : { role: 'assistant', content: 'fatto' };
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) };
    },
    chiediApprovazioneFn: async (a) => { carte.push(a); return risposta; },
    onImpostazioniFn: async (_nome, argomenti, { fase }) => {
      fasi.push(fase);
      return fase === 'anteprima'
        ? { ok: true, carta: true, azione: { tipo: NOME_IMPOSTAZIONI, azione: argomenti.action, dove: 'pc', cambi: gruppi.map((gruppo, i) => ({ chiave: `k${i}`, prima: 'a', dopo: 'b', gruppo })) } }
        : { ok: true, testo: 'k: "a" → "b". Receipt set-1.' };
    },
  });
  return { carte, fasi, esito: r.messaggiFinali.find((m) => m.tool_call_id === 's1')?.content ?? '' };
}
const GRUPPI = [['sicurezza'], ['aggiornamenti'], [null, 'sicurezza', 'aggiornamenti']];

for (const gruppi of GRUPPI) for (const azione of ['set', 'undo']) {
  test(`SENZA-CARTA-IMP accesso completo: ${azione} su ${gruppi.join('+')} senza carta, e l'esito lo dice con la ricevuta`, async (t) => {
    const r = await giro(t, { gruppi, livelloAccesso: 'accesso-pieno', azione });
    assert.deepEqual(r.carte, []);
    assert.deepEqual(r.fasi, ['anteprima', 'esegui']);
    assert.match(r.esito, /Full access: done without asking the person\./u);
    assert.match(r.esito, /Receipt set-1/u);
  });
}

for (const livelloAccesso of ['scrittura-progetto', 'su-richiesta', 'sola-lettura']) {
  test(`SENZA-CARTA-IMP al contrario, ${livelloAccesso}: la carta resta per sicurezza e aggiornamenti; col no non cambia niente`, async (t) => {
    for (const gruppi of GRUPPI) {
      const r = await giro(t, { gruppi, livelloAccesso });
      assert.deepEqual(r.carte.length, livelloAccesso === 'sola-lettura' ? r.carte.length : 1);
      assert.equal(r.fasi.includes('esegui'), false, 'niente senza il sì');
    }
  });
}

test('SENZA-CARTA-IMP: la descrizione per il modello dice la regola nuova e non più «some settings always ask»', () => {
  assert.doesNotMatch(DEFINIZIONE_IMPOSTAZIONI.description, /some settings always ask/u);
  assert.match(DEFINIZIONE_IMPOSTAZIONI.description, /in Full access it is done at once and the chat shows it with Undo/u);
});
