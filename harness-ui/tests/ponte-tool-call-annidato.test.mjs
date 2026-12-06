import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { talosLavora, ATTREZZI_OPENAI, ATTREZZI_ESTESI_OPENAI } from '../src/kernel/talosHarness.mjs';
import { risolviChiamataDelPonte, chiamataPerChiGuarda } from '../src/kernel/ponte-attrezzi.mjs';
import { STRUMENTI_ESTESI_PREDEFINITI } from '../src/session-registry.mjs';
import { corpoSenzaMarcatori } from './aiuto/corpo-senza-marcatori.mjs';

/*
 * 11d (giudice v2911, 30/11/2026) — `tool_call` tollera UN livello di involucro uguale:
 *   {"arguments":{"name":…,"arguments":{…}}} vale come {"name":…,"arguments":{…}}.
 *   I casi veri vengono dal banco 11c: gemma-4-26B-A4B su llama-server, argomenti grezzi presi dai file di sessione
 *   (`fixtures/tool-call-gemma-11c.json`). Mai due livelli, mai un nome interno diverso dall'esterno, mai altre chiavi
 *   accanto, mai un attrezzo che ha davvero un parametro `arguments`: lì resta l'errore di prima.
 */

const { casi } = JSON.parse(readFileSync(new URL('./fixtures/tool-call-gemma-11c.json', import.meta.url), 'utf8'));
const TUTTI = [...ATTREZZI_OPENAI, ...ATTREZZI_ESTESI_OPENAI];
const NOTA = { type: 'function', function: { name: 'notes_create', parameters: { type: 'object', properties: { title: { type: 'string' }, content: { type: 'string' } }, required: ['title', 'content'] } } };
/* Un attrezzo che ha davvero `name` e `arguments` fra i parametri (come un lanciatore di funzioni): non si srotola mai. */
const LANCIATORE = { type: 'function', function: { name: 'run_function', parameters: { type: 'object', properties: { name: { type: 'string' }, arguments: { type: 'object' } }, required: ['name', 'arguments'] } } };
const OFFERTI = [...TUTTI.filter((a) => a.function.name !== 'notes_create'), NOTA, LANCIATORE];
const SENZA_NOME = /needs `name`/u;

test('ANNIDATO-01: i 6 casi veri di gemma con un involucro in più arrivano all\'attrezzo vero, con gli argomenti di dentro', () => {
  const annidati = casi.filter((c) => c.forma === 'annidato');
  assert.equal(annidati.length, 6);
  for (const c of annidati) {
    const grezzi = JSON.parse(c.grezzi);
    const dentro = grezzi.arguments;
    assert.ok(OFFERTI.some((a) => a.function.name === dentro.name), `l'attrezzo ${dentro.name} è nella lista`);
    const r = risolviChiamataDelPonte(grezzi, OFFERTI);
    if (r.rifiuto) assert.doesNotMatch(r.rifiuto, SENZA_NOME, `${c.id}: non più «needs name»`);
    else assert.deepEqual(r, { nome: dentro.name, argomenti: dentro.arguments }, c.id);
    assert.deepEqual(chiamataPerChiGuarda('tool_call', c.grezzi), { nome: dentro.name, argomenti: JSON.stringify(dentro.arguments) }, `${c.id}: chi guarda vede l'attrezzo vero`);
  }
  const talos = JSON.parse(annidati.find((c) => c.grezzi.includes('talos_help')).grezzi);
  assert.deepEqual(risolviChiamataDelPonte(talos, OFFERTI), { nome: 'talos_help', argomenti: { query: 'tool calling' } });
});

test('ANNIDATO-02: i casi veri che NON sono un livello uguale restano rifiutati come prima (senza nome, piatti)', () => {
  for (const c of casi.filter((x) => x.forma === 'annidato-senza-nome' || x.forma === 'piatto')) {
    assert.match(risolviChiamataDelPonte(JSON.parse(c.grezzi), OFFERTI).rifiuto, SENZA_NOME, `${c.forma} ${c.id}`);
    assert.deepEqual(chiamataPerChiGuarda('tool_call', c.grezzi), { nome: 'tool_call', argomenti: c.grezzi });
  }
  for (const c of casi.filter((x) => x.forma === 'normale')) {
    assert.match(risolviChiamataDelPonte(JSON.parse(c.grezzi), OFFERTI).rifiuto, /tool_search is called directly/u, `normale ${c.id}`);
  }
});

test('ANNIDATO-03: il caso normale resta identico; con il nome fuori uguale a quello dentro si srotola lo stesso', () => {
  const argomenti = { title: 'T', content: 'C' };
  assert.deepEqual(risolviChiamataDelPonte({ name: 'notes_create', arguments: argomenti }, OFFERTI), { nome: 'notes_create', argomenti });
  assert.deepEqual(risolviChiamataDelPonte({ name: 'notes_create', arguments: { name: 'notes_create', arguments: argomenti } }, OFFERTI), { nome: 'notes_create', argomenti });
  assert.deepEqual(risolviChiamataDelPonte({ arguments: { name: ' notes_create ', arguments: argomenti } }, OFFERTI), { nome: 'notes_create', argomenti });
});

test('ANNIDATO-04: al contrario — due livelli, nomi diversi, chiavi in più: resta l\'errore di prima', () => {
  const argomenti = { title: 'T', content: 'C' };
  const due = { arguments: { name: 'notes_create', arguments: { name: 'notes_create', arguments: argomenti } } };
  assert.match(risolviChiamataDelPonte(due, OFFERTI).rifiuto, SENZA_NOME, 'due livelli rifiutati');
  assert.deepEqual(chiamataPerChiGuarda('tool_call', JSON.stringify(due)), { nome: 'tool_call', argomenti: JSON.stringify(due) });
  const dueColNome = { name: 'notes_create', arguments: { name: 'notes_create', arguments: { name: 'notes_create', arguments: argomenti } } };
  assert.match(risolviChiamataDelPonte(dueColNome, OFFERTI).rifiuto, /needs `title`, `content`/u, 'due livelli col nome fuori: come prima');
  const diversi = { name: 'notes_create', arguments: { name: 'tasks_create', arguments: argomenti } };
  assert.match(risolviChiamataDelPonte(diversi, OFFERTI).rifiuto, /needs `title`, `content`/u, 'nome diverso: non si srotola');
  assert.match(risolviChiamataDelPonte({ arguments: { name: 'notes_create', arguments: argomenti }, extra: 1 }, OFFERTI).rifiuto, SENZA_NOME, 'chiave in più fuori');
  assert.match(risolviChiamataDelPonte({ arguments: { name: 'notes_create', arguments: argomenti, titolo: 'x' } }, OFFERTI).rifiuto, SENZA_NOME, 'chiave in più dentro');
  assert.match(risolviChiamataDelPonte({ arguments: { name: 'notes_create', arguments: [argomenti] } }, OFFERTI).rifiuto, SENZA_NOME, 'arguments di dentro non oggetto');
  assert.match(risolviChiamataDelPonte({ arguments: { name: 'notes_create' } }, OFFERTI).rifiuto, SENZA_NOME, 'senza arguments dentro');
  assert.match(risolviChiamataDelPonte({ arguments: { name: 7, arguments: argomenti } }, OFFERTI).rifiuto, SENZA_NOME, 'nome non stringa');
});

test('ANNIDATO-05: un attrezzo con un vero parametro `arguments` non viene srotolato', () => {
  const vero = { name: 'run_function', arguments: { name: 'run_function', arguments: { x: 1 } } };
  assert.deepEqual(risolviChiamataDelPonte(vero, OFFERTI), { nome: 'run_function', argomenti: { name: 'run_function', arguments: { x: 1 } } });
  assert.deepEqual(chiamataPerChiGuarda('tool_call', JSON.stringify(vero)), { nome: 'run_function', argomenti: JSON.stringify(vero.arguments) });
  assert.match(risolviChiamataDelPonte({ arguments: { name: 'run_function', arguments: { x: 1 } } }, OFFERTI).rifiuto, SENZA_NOME);
});

test('ANNIDATO-06: strada vera — il caso annidato dentro talosLavora esegue l\'attrezzo vero, una volta', async () => {
  const note = [];
  const richieste = [];
  let n = 0;
  const copione = [{ chiamate: [['c1', 'tool_call', { arguments: { name: 'notes_create', arguments: { title: 'T', content: 'C' } } }]] }];
  const fetchDiRete = async (_url, init) => {
    richieste.push(corpoSenzaMarcatori(init.body));
    const passo = copione[n] ?? { content: 'fatto' };
    n += 1;
    const message = passo.chiamate
      ? { role: 'assistant', content: null, tool_calls: passo.chiamate.map(([id, name, args]) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })) }
      : { role: 'assistant', content: passo.content };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: passo.chiamate ? 'tool_calls' : 'stop' }] }), { headers: { 'Content-Type': 'application/json' } });
  };
  await talosLavora({
    cartella: mkdtempSync(join(tmpdir(), 'annidato-')), task: { consegna: 'prova' }, modello: 'f', chiave: 'k', giriMassimi: 3, fetchDiRete,
    livelloAccesso: 'accesso-pieno', chiediApprovazioneFn: async () => true, strumentiEstesi: [...STRUMENTI_ESTESI_PREDEFINITI],
    onNoteCrea: async (argomenti) => { note.push(argomenti); return { ok: true, esito: 'saved note-1' }; },
    attrezziDifferiti: true,
  });
  assert.deepEqual(note, [{ title: 'T', content: 'C' }]);
  const esito = richieste.flatMap((r) => r.messages).find((m) => m.role === 'tool' && m.tool_call_id === 'c1')?.content;
  assert.match(String(esito), /saved note-1/u);
});
