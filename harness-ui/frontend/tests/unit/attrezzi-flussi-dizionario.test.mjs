import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impostaLingua, t } from '../../src/components/lingua.js';
import { AREE } from '../../src/i18n/testi/index.js';
import app from '../../src/i18n/testi/app.js';
import varie from '../../src/i18n/testi/varie.js';
import attrezziFlussi from '../../src/i18n/testi/attrezzi-flussi.js';

const ATTESI = {
  'app.activity.arg.argomenti': ['argomenti', 'arguments'],
  'app.activity.arg.argomento': ['argomento', 'topic'],
  'app.activity.arg.programma': ['programma', 'program'],
  'varie.tools.name.workflowRun': ['avvio di un workflow', 'starting a workflow'],
  'varie.tools.name.workflowGuide': ['guida ai workflow', 'workflow guide'],
  'varie.tools.description.workflowRun': [
    'Fa lavorare più agenti insieme con un programma scritto dal modello: TALOS prima lo prova a vuoto, poi mostra una carta con le fasi, il numero di agenti e il costo previsto. Con l’Accesso pieno parte senza chiedere.',
    'Puts several agents to work together with a program written by the model: TALOS first tries it without starting anything, then shows a card with the phases, the number of agents and the expected cost. With Full access it starts without asking.',
  ],
  'varie.tools.description.workflowGuide': [
    'Legge come si scrive il programma di un workflow: funzioni, esempi e limiti.',
    'Reads how to write the program of a workflow: functions, examples and limits.',
  ],
};

test('FLOW-LABELS-1: the public keys of the flow tools resolve in Italian and in English', (t0) => {
  t0.after(() => impostaLingua('it'));
  for (const [posto, lingua] of ['it', 'en'].entries()) {
    impostaLingua(lingua);
    for (const [chiave, testi] of Object.entries(ATTESI)) assert.equal(t(chiave), testi[posto], `${chiave} (${lingua})`);
  }
});

test('FLOW-LABELS-2: every entry of the file reaches one area, and none hides an entry of that area', () => {
  for (const lingua of ['it', 'en']) {
    const chiavi = Object.keys(attrezziFlussi[lingua]);
    assert.equal(chiavi.length, Object.keys(ATTESI).length);
    for (const chiave of chiavi) {
      assert.equal([AREE.app, AREE.varie].filter((area) => Object.hasOwn(area[lingua], chiave)).length, 1, `${chiave} (${lingua})`);
      assert.equal(Object.hasOwn(app[lingua], chiave) || Object.hasOwn(varie[lingua], chiave), false, `${chiave} (${lingua}) is written twice`);
    }
    assert.equal(Object.keys(AREE.app[lingua]).length + Object.keys(AREE.varie[lingua]).length, Object.keys(app[lingua]).length + Object.keys(varie[lingua]).length + chiavi.length);
  }
});

test('FLOW-LABELS-3: the dictionary files load alone (phone extractor) and each plain import of the index is an area (build)', () => {
  const leggi = (nome) => readFileSync(new URL(`../../src/i18n/testi/${nome}`, import.meta.url), 'utf8');
  for (const nome of ['app.js', 'varie.js', 'attrezzi-flussi.js']) assert.doesNotMatch(leggi(nome), /^\s*import\b|\bimport\(/mu, nome);
  const nomi = [...leggi('index.js').matchAll(/^import (\w+) from '\.\/([\w-]+\.js)';/gmu)].map(([, nome]) => nome);
  assert.ok(nomi.length > 20);
  assert.deepEqual(nomi.filter((nome) => !Object.hasOwn(AREE, nome)), []);
});
