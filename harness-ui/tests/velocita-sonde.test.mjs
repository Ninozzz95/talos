import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { calcolaRapporto, percentile } from './aiuto/rapporto-sonde.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const qui = dirname(fileURLToPath(import.meta.url));
const SONDE = pathToFileURL(join(qui, '..', 'src', 'velocita', 'sonde.mjs')).href;
const SEGRETO = 'SEGRETO-DEL-PROMPT-zq81 testo della persona';

function corri(codice, { accese }) {
  const cartella = mkdtempSync(join(tmpdir(), 'sonde-vel-'));
  const dir = join(cartella, 'velocita');
  const env = { ...process.env, TALOS_SONDE_DIR: dir };
  delete env.TALOS_SONDE_VELOCITA;
  if (accese) env.TALOS_SONDE_VELOCITA = '1';
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import * as s from ${JSON.stringify(SONDE)};\n${codice}`], { env, encoding: 'utf8', timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
  const righe = existsSync(dir)
    ? readdirSync(dir).flatMap((n) => readFileSync(join(dir, n), 'utf8').split('\n').filter(Boolean).map((l) => ({ l, e: JSON.parse(l) })))
    : null;
  rimuoviCartellaDiProva(cartella);
  return righe;
}

const TURNO_FINTO = `
s.segnaTappa('sess1', null, 'sessione-inizio');
s.segnaTappa('sess1', 0, 'infer-inviato', { testo: ${JSON.stringify(SEGRETO)}, strumento: ${JSON.stringify(SEGRETO)} });
s.segnaTappaUnaVolta('sess1', 0, 'primo-delta');
s.segnaTappaUnaVolta('sess1', 0, 'primo-delta');
s.segnaTappa('sess1', 0, 'risposta-finita', { tokens: 12 });
s.segnaTappa('sess1', 0, 'strumento-inizio', { strumento: 'leggi', indice: 0 });
s.segnaTappa('sess1', 0, 'strumento-fine', { strumento: 'leggi', indice: 0, ok: true });
s.segnaTappa(${JSON.stringify(SEGRETO)}, 1, ${JSON.stringify(SEGRETO)});
s.segnaTappa('sess1', null, 'sessione-fine');
await s.svuotaSonde();
`;

test('spente: nessun file e nessuna scrittura', () => {
  const righe = corri(`${TURNO_FINTO}\nif (s.sondeAccese() || s.fileDelleSonde() !== null || s.idDelleSonde() !== '') process.exit(3);`, { accese: false });
  assert.equal(righe, null);
});

test('accese: le tappe di un turno finto vanno nel JSONL in ordine, senza testo', () => {
  const righe = corri(TURNO_FINTO, { accese: true });
  const tappe = righe.map((r) => r.e.tappa).filter((t) => t !== 'ciclo-riassunto' && t !== 'blocco');
  assert.deepEqual(tappe, ['sessione-inizio', 'infer-inviato', 'primo-delta', 'risposta-finita', 'strumento-inizio', 'strumento-fine', '?', 'sessione-fine']);
  const tempi = righe.map((r) => r.e.t);
  assert.deepEqual(tempi, [...tempi].sort((a, b) => a - b));
  for (const { l } of righe) assert.ok(!l.includes('SEGRETO'), `testo nel giornale: ${l}`);
  assert.equal(righe.find((r) => r.e.tappa === 'strumento-fine').e.strumento, 'leggi');
  assert.equal(righe.find((r) => r.e.tappa === 'risposta-finita').e.tokens, 12);
});

test('il rilevatore segnala un blocco finto da 300 ms', () => {
  const righe = corri(`
s.segnaTappa('sess2', 3, 'prepare-inizio');
await new Promise((r) => setTimeout(r, 120));
const fine = performance.now() + 300; while (performance.now() < fine) { /* blocco finto */ }
await new Promise((r) => setTimeout(r, 150));
await s.svuotaSonde();`, { accese: true });
  const blocchi = righe.filter((r) => r.e.tappa === 'blocco');
  assert.ok(blocchi.length >= 1, 'nessun blocco');
  assert.ok(blocchi[0].e.durata >= 200 && blocchi[0].e.durata < 1000, `durata ${blocchi[0].e.durata}`);
  assert.equal(blocchi[0].e.ultimaTappa, 'prepare-inizio');
});

test('accese: un turno finto di talosLavora lascia giro-inizio, infer-inviato, primo-delta e risposta-finita in ordine', () => {
  const NUCLEO = pathToFileURL(join(qui, '..', 'src', 'kernel', 'talosHarness.mjs')).href;
  const AIUTO = pathToFileURL(join(qui, 'aiuto', 'rimuovi-cartella-di-prova.mjs')).href;
  const righe = corri(`
import { talosLavora } from ${JSON.stringify(NUCLEO)};
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rimuoviCartellaDiProva } from ${JSON.stringify(AIUTO)};
const cartella = mkdtempSync(join(tmpdir(), 'sonde-turno-'));
const flusso = (testo) => new Response(['data: ' + JSON.stringify({ choices: [{ delta: { content: testo } }] }), 'data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }), 'data: [DONE]'].join('\\n\\n') + '\\n\\n', { headers: { 'Content-Type': 'text/event-stream' } });
const esito = await talosLavora({ cartella, modello: 'local:fixture', chiave: 'fixture', task: { consegna: ${JSON.stringify(SEGRETO)} },
  livelloAccesso: 'accesso-pieno', chiediApprovazioneFn: async () => true, onDelta() {}, fetchDiRete: async () => flusso(${JSON.stringify(SEGRETO)}) });
rimuoviCartellaDiProva(cartella);
if (!esito) process.exit(4);
await s.svuotaSonde();`, { accese: true });
  assert.ok(righe, 'nessun giornale');
  const tappe = righe.map((r) => r.e.tappa);
  const indici = ['giro-inizio', 'infer-inviato', 'primo-delta', 'risposta-finita'].map((t) => tappe.indexOf(t));
  assert.ok(indici.every((i) => i >= 0), `tappe mancanti: ${tappe.join(',')}`);
  assert.deepEqual(indici, [...indici].sort((a, b) => a - b));
  assert.equal(tappe.filter((t) => t === 'primo-delta').length, 1);
  assert.match(righe[indici[0]].e.sessione, /^k\d+-\d+$/);
  for (const { l } of righe) assert.ok(!l.includes('SEGRETO'), `testo nel giornale: ${l}`);
});

test('il rapportatore calcola p50/p95 giusti su dati fissi', () => {
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50), 5);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  const eventi = [];
  for (let i = 1; i <= 20; i++) {
    const base = i * 10_000;
    eventi.push({ t: base, sessione: 'a', giro: i, tappa: 'infer-inviato' }, { t: base + i * 10, sessione: 'a', giro: i, tappa: 'primo-delta' });
    eventi.push({ t: base + 500, sessione: 'a', giro: i, tappa: 'strumento-inizio', indice: 0 }, { t: base + 500 + i, sessione: 'a', giro: i, tappa: 'strumento-fine', indice: 0 });
  }
  eventi.push({ t: 1, sessione: null, giro: null, tappa: 'blocco', durata: 300 }, { t: 2, sessione: null, giro: null, tappa: 'blocco', durata: 250 });
  const r = calcolaRapporto(eventi);
  assert.deepEqual(r['invio-primo-delta'], { p50: 100, p95: 190, max: 200, n: 20 });
  assert.deepEqual(r.strumento, { p50: 10, p95: 19, max: 20, n: 20 });
  assert.equal(r['fine-strumento-infer-successivo'].n, 19);
  assert.deepEqual(r['blocchi-del-ciclo'], { p50: 250, p95: 300, max: 300, n: 2 });
});
