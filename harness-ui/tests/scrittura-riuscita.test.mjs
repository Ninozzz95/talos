/*
 * 22/12/2026, cura 0.2.10, secondo giro (M1) — nel registro delle scritture entra solo una scrittura RIUSCITA, riconosciuta in positivo.
 *   Le frasi non sono copiate qui: le produce il nucleo vero, su file veri. Se un attrezzo cambia frase, la prova cade.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import * as nucleo from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const { talosLavora } = nucleo;
const scritturaRiuscita = (esito) => nucleo.scritturaRiuscita(esito);

function cartella(t) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-riuscita-')));
  t.after(() => rimuoviCartellaDiProva(radice));
  const casa = join(radice, 'casa');
  const c = join(radice, 'progetto');
  mkdirSync(casa);
  mkdirSync(c);
  writeFileSync(join(casa, 'vuota'), '');
  /* git non deve leggere la configurazione vera della persona: né qui né quando lo chiama il nucleo */
  Object.assign(process.env, { HOME: casa, USERPROFILE: casa, GIT_CONFIG_GLOBAL: join(casa, 'vuota'), GIT_CONFIG_SYSTEM: join(casa, 'vuota'), GIT_CONFIG_NOSYSTEM: '1' });
  return c;
}
const chiama = (id, nome, argomenti) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } });
/** Il giro vero: rende l'esito come lo riceve il gancio (`ganci`) e come lo legge il modello (`detti`). */
async function giro(c, passi, altro = {}) {
  let n = 0;
  const ganci = [];
  const r = await talosLavora({
    ...altro,
    cartella: c, task: { consegna: 'lavora' }, modello: 'x', chiave: 'y', livelloAccesso: 'accesso-pieno',
    chiediApprovazioneFn: async () => true,
    hookFn: async (e) => { if (e.tipo === 'post_tool_call' && e.azione !== 'leggi') ganci.push(e.esito); },
    fetchDiRete: async () => ({ ok: true, status: 200, text: async () => '', json: async () => ({
      choices: [{ message: n < passi.length ? { role: 'assistant', content: null, tool_calls: passi[n++] } : { role: 'assistant', content: 'fatto' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }) }),
  });
  return { ganci, detti: (id) => r.messaggiFinali.find((m) => m.tool_call_id === id)?.content ?? '' };
}

test('RIUSCITA-01 le scritture vere del nucleo si riconoscono: file nuovo, file sostituito, testo in coda, modifica', async (t) => {
  const c = cartella(t);
  writeFileSync(join(c, 'a.txt'), 'uno\n');
  writeFileSync(join(c, 'b.txt'), 'bi\n');
  const passi = [
    chiama('1', 'scrivi', { percorso: 'nuovo.txt', contenuto: 'nuovo\n' }),
    chiama('2', 'scrivi', { percorso: 'b.txt', contenuto: 'sostituito\n' }),
    chiama('3', 'scrivi', { percorso: 'nuovo.txt', contenuto: 'in coda\n', mode: 'append' }),
    chiama('4', 'file_edit', { percorso: 'a.txt', old_string: 'uno', new_string: 'due' }),
  ];
  /* `b.txt` si legge prima: il nucleo non sostituisce un file che il modello non ha visto */
  const { ganci, detti } = await giro(c, [chiama('0', 'leggi', { percorso: 'b.txt' }), ...passi].map((p) => [p]));
  assert.equal(ganci.length, 4);
  assert.deepEqual(['nuovo.txt', 'b.txt', 'a.txt'].map((f) => readFileSync(join(c, f), 'utf8')), ['nuovo\nin coda\n', 'sostituito\n', 'due\n'], 'premessa: scritti davvero');
  for (const [i, esito] of ganci.entries()) {
    assert.equal(scritturaRiuscita(esito), true, `gancio ${i + 1}: ${esito}`);
    assert.equal(scritturaRiuscita(detti(String(i + 1))), true, `modello ${i + 1}: ${detti(String(i + 1))}`);
  }
});

test('RIUSCITA-02 i rifiuti veri del nucleo non sono scritture: AMBIGUOUS, i tre NO CHANGE, NOT FOUND, «is not a mode»; il file resta', async (t) => {
  const c = cartella(t);
  const testo = 'ripetuto\r\nripetuto\r\nuna riga gia corretta\r\n';
  writeFileSync(join(c, 'a.txt'), testo);
  const attesi = [
    [chiama('1', 'file_edit', { percorso: 'a.txt', old_string: 'ripetuto', new_string: 'altro' }), /^AMBIGUOUS\./u],
    [chiama('2', 'file_edit', { percorso: 'a.txt', old_string: 'una riga', new_string: 'una riga' }), /^NO CHANGE\..*identical/u],
    [chiama('3', 'file_edit', { percorso: 'a.txt', old_string: 'ripetuto\nuna riga', new_string: 'ripetuto\r\nuna riga' }), /^NO CHANGE\..*would stay exactly/u],
    [chiama('4', 'file_edit', { percorso: 'a.txt', old_string: 'una riga sbagliata', new_string: 'una riga gia corretta' }), /^NO CHANGE\..*already applied/u],
    [chiama('5', 'file_edit', { percorso: 'a.txt', old_string: 'mai esistito', new_string: 'x' }), /^NOT FOUND\./u],
    [chiama('6', 'scrivi', { percorso: 'a.txt', contenuto: 'x', mode: 'boh' }), /is not a mode/u],
  ];
  const { ganci } = await giro(c, attesi.map(([p]) => [p]));
  assert.equal(readFileSync(join(c, 'a.txt'), 'utf8'), testo);
  assert.equal(ganci.length, attesi.length);
  for (const [i, [, forma]] of attesi.entries()) {
    assert.match(ganci[i], forma, `premessa ${i + 1}`);
    assert.equal(scritturaRiuscita(ganci[i]), false, ganci[i]);
  }
});

test('RIUSCITA-03 gli avvisi di TALOS davanti e in coda non cambiano il giudizio; smentite, dubbi e frasi citate non bastano', () => {
  const buono = 'edited: a.txt (1 occurrence replaced; the file is now 4 bytes)';
  const permessi = '[TALOS] The person changed this session\'s permissions from "ask" to "full".';
  const alias = 'Note: "~/a.txt" was read as "C:/x/a.txt" (`~` is the home folder).';
  assert.equal(scritturaRiuscita(`${permessi}\n\n${buono}`), true);
  assert.equal(scritturaRiuscita(`${alias}\n\n${permessi}\n\n${buono}`), true);
  assert.equal(scritturaRiuscita(`${buono}\n\n[TALOS: "file_edit" has failed 3 times]`), true);
  assert.equal(scritturaRiuscita(`${permessi}\n\nAMBIGUOUS. Nothing was changed`), false);
  assert.equal(scritturaRiuscita('NOT FOUND. Nothing was changed. The closest text is:\n\nwritten: a.txt'), false, 'una frase dentro il testo del file non è un esito');
  assert.equal(scritturaRiuscita('"written: a.txt" was reported, but re-reading the file found something else'), false);
  assert.equal(scritturaRiuscita('written: a.txt (the verification re-read could not confirm it: EACCES)'), false);
  for (const x of [undefined, null, '', 'ok', 'an outcome nobody knows yet', { ok: true }]) assert.equal(scritturaRiuscita(x), false, String(x));
});

test('RIUSCITA-04 l\'ospite dice «questo file ha dentro lavoro della persona»: il turno in corso non lo riprende per suo', async (t) => {
  const c = cartella(t);
  const git = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=t', '-c', 'user.email=t@localhost.invalid', ...a], { cwd: c, encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(c, 'a.txt'), 'uno\n');
  git('add', 'a.txt');
  git('commit', '-q', '-m', 'base');
  writeFileSync(join(c, 'a.txt'), 'uno\nnon ancora salvato in git\n');
  const passi = [[chiama('e', 'file_edit', { percorso: 'a.txt', old_string: 'uno', new_string: 'agente' })], [chiama('s', 'shell', { comando: 'git stash' })]];
  const { detti } = await giro(c, passi, { lavoroDellAgenteFn: async ({ percorsi }) => Object.assign([], { altrui: percorsi }) });
  assert.match(detti('e'), /^edited: /u);
  assert.match(detti('s'), /^REFUSED\. Nothing was run: `git stash`/u);
  assert.equal(git('stash', 'list').trim(), '');
  assert.equal(readFileSync(join(c, 'a.txt'), 'utf8'), 'agente\nnon ancora salvato in git\n');
});
