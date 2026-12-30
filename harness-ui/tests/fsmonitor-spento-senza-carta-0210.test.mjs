/*
 * 0.2.10: `git -c core.fsmonitor=false status` chiedeva un sì anche in Accesso completo, perché la lista chiusa del pavimento non
 * conosceva la chiave. Passa SOLO il valore che la spegne, in forma intera (false, no, off, 0: i booleani falsi di git). Ogni altro
 * valore chiede: `true` avvia il demone, un valore che git non legge come booleano è il programma da eseguire.
 * I comandi sono solo VALUTATI, mai eseguiti.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs';

const cartella = tmpdir();
const chiede = (comando) => bloccoDelPavimento(comando, { cartella }) != null;

const SPENTE = ['false', 'no', 'off', '0', 'FALSE', 'False', 'OFF', 'No'];
/** Valori come li riceve git, già senza gli apici della shell. */
const OSTILI = ['', 'true', 'TRUE', 'yes', 'on', '1', '2', '-1', '00', '0x0', '0k', '+0', 'false;x', 'false x', 'x false', 'false&x', 'false|x', ' false',
  'false ', ' 0', '\tfalse', 'false\t', 'false\n', '\nfalse', 'false\nx', 'x\nfalse', 'false\r', 'falsely', 'nope', 'offline', './false', '/bin/false', 'false.exe',
  'C:/x/false', '"false"', 'false=x', '=false', 'false\u00a0', '\ufefffalse', 'fal\u017fe', 'n\u00f2', 'f', 'n'];

test('FSMONITOR-SPENTO-01: il valore che spegne core.fsmonitor passa senza carta', () => {
  const chieste = [];
  for (const v of SPENTE) {
    for (const c of [`git -c core.fsmonitor=${v} status`, `git -ccore.fsmonitor=${v} status`, `git -c "core.fsmonitor=${v}" diff --stat`, `git -c 'CORE.fsMonitor=${v}' log -3`,
      `git -C . -c core.fsmonitor=${v} -c core.pager=cat log -1`, `git config core.fsmonitor ${v}`, `git config --local core.fsmonitor ${v}`, `git config set core.fsmonitor ${v}`]) {
      if (chiede(c)) chieste.push(c);
    }
  }
  assert.deepEqual(chieste, []);
});

test('FSMONITOR-SPENTO-02: ogni altro valore chiede, con -c e con git config', () => {
  const passate = [];
  for (const v of OSTILI) {
    for (const c of [`git -c 'core.fsmonitor=${v}' status`, `git '-ccore.fsmonitor=${v}' status`, `git config core.fsmonitor '${v}'`, `git config set core.fsmonitor '${v}'`]) {
      if (v === '-1' && c.startsWith('git config')) continue; // lì `-1` è un'opzione sconosciuta: git rifiuta e non scrive niente
      if (!chiede(c)) passate.push(JSON.stringify(c));
    }
  }
  assert.deepEqual(passate, []);
});

test('FSMONITOR-SPENTO-03: senza valore, da variabile, dall ambiente, o con una seconda coppia ostile si chiede', () => {
  const passate = [
    'git -c core.fsmonitor status', 'git -c core.fsmonitor= status', 'git -c core.fsmonitor=$X status', 'git -c core.fsmonitor="$(x)" status', 'git -c core.fsmonitor=false$X status',
    'git -c core.fsmonitor=`x` status', 'git config core.fsmonitor $X', 'git -c "core.fsmonitor=false x" status', 'git -c "core.fsmonitor=false;x" status',
    'git -c core.fsmonitor=false -c core.fsmonitor=./x status', 'git -c core.fsmonitor=./x -c core.fsmonitor=false status', 'git -c core.fsmonitor=false -c core.hooksPath=h status',
    'git -c core.fsmonitor=false -c core.sshCommand=./x fetch', 'git -c core.fsmonitor.x=false status', 'git -c core.fsmonitorHookVersion=false status', 'git -c x.core.fsmonitor=false status',
    'git -c "core.fsmonitor =false" status', 'git -c " core.fsmonitor=false" status', 'git --config-env=core.fsmonitor=X status', 'git --config-env core.fsmonitor=X status',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=./x git status', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=./x git -c core.fsmonitor=false status',
    'GIT_CONFIG_PARAMETERS=x git -c core.fsmonitor=false status', 'GIT_CONFIG_GLOBAL=./x git -c core.fsmonitor=false status', 'env GIT_CONFIG_SYSTEM=./x git -c core.fsmonitor=false status',
    'export GIT_CONFIG_COUNT=1; git -c core.fsmonitor=false status', 'git config --edit core.fsmonitor false', 'git config core.fsmonitor',
  ].filter((c) => !chiede(c));
  assert.deepEqual(passate, ['git config core.fsmonitor'], 'resta libera solo la lettura');
});
