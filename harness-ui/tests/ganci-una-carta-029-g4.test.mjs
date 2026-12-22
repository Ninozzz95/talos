/*
 * Cura 029, giro 4 (rilettura del giro 3, GIALLO): dopo il sì alla carta dei ganci di git (registro owner riga 46) la carta generica del
 * pavimento si salta solo se il resto è innocuo.
 * MEDIO 1: gli spazi Unicode che `\s` di JS conosce (U+2003, U+3000, U+FEFF, NBSP, U+2028, ...) non tagliano le parole né in bash né
 * in Windows: `git -c core.hooksPath=.githooks<U+2003>commit zz` è un alias `zz` per git, non un `commit`. Tengono la seconda carta.
 * MEDIO 2: un `-c` di git sceglie cosa git esegue (pager, editor, ssh, diff esterno, gpg, credenziali, fsmonitor, include, ext::,
 * core.hooksPath fuori dal progetto). Elenco chiuso: core.hooksPath dentro il progetto, user.name, user.email, color.*, core.quotepath,
 * advice.*, init.defaultBranch, commit.gpgsign=false; ogni altra chiave tiene la seconda carta, nel pezzo dei ganci e dopo.
 * Ambiente: cartelle temporanee, nessuna chiave, git vero solo dentro la cartella di prova. I programmi sono assenti, i percorsi
 * esterni puntano alla cartella di prova; col no alla seconda carta niente gira.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ganci-029-g4-')));
test.after(() => rimuoviCartellaDiProvaAttesa(radice));
const gitPresente = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;
const fuori = join(radice, 'fuori').replaceAll('\\', '/');
mkdirSync(fuori, { recursive: true });
writeFileSync(join(fuori, 'tieni.txt'), 'x');
let n = 0;
function progetto() {
  n += 1;
  const cartella = join(radice, `p${n}`);
  mkdirSync(cartella, { recursive: true });
  const r = spawnSync('git', ['init', '-q'], { cwd: cartella, windowsHide: true, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
  assert.equal(r.status, 0, r.stderr);
  mkdirSync(join(cartella, '.git', 'hooks'), { recursive: true });
  writeFileSync(join(cartella, 'README.md'), 'leggimi\n');
  return cartella;
}

/** `risposta`: un booleano per ogni carta, o una funzione della carta. */
async function giro(cartella, comandi, permessiScelto, risposta) {
  let input = null;
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 'task-ganci-029-g4', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-ganci-029-g4', { permessiScelto });
  const carte = [];
  registro.iscriviti(sessionId, (e) => {
    if (e.type !== 'ApprovalRequested') return;
    const azione = e.azione ?? {};
    carte.push(azione);
    registro.rispondiApprovazione(sessionId, e.requestId, typeof risposta === 'function' ? risposta(azione) : risposta);
  });
  const risposte = [...comandi.map((comando, i) => ({ role: 'assistant', content: null, tool_calls: [{ id: `c${i}`, type: 'function', function: { name: 'shell', arguments: JSON.stringify({ comando }) } }] })),
    { role: 'assistant', content: 'fatto', tool_calls: [] }];
  let indice = 0;
  const fetchDiRete = async () => {
    const scelta = risposte[Math.min(indice++, risposte.length - 1)];
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: scelta }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), text: async () => '' };
  };
  await talosLavora({
    cartella, task: { consegna: 'prova' }, modello: 'x', chiave: 'y', fetchDiRete,
    livelloAccesso: input.livelloAccesso, permessiPerAttrezzo: input.permessiPerAttrezzo, chiediApprovazioneFn: input.chiediApprovazioneFn, hookFn: input.hookFn,
  });
  return { carte, per: (comando) => carte.filter((a) => a.comando === comando) };
}

const GANCI = 'git -c core.hooksPath=.githooks commit -m x';
const H = '-c core.hooksPath=.githooks';
const ASSENTE = 'talos-assente-029-g4';
const sì46 = (azione) => azione.ganciDiGit === true;
const esa = (c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

/* MEDIO 1: ogni segno che `\s` di JS prende per spazio, oltre a spazio, tab e a capo (fra questi U+2003, U+3000, U+FEFF, U+00A0,
   U+2028), più U+0085 e U+200B. */
const SPAZI = [];
for (let c = 0; c <= 0xffff; c += 1) {
  const s = String.fromCharCode(c);
  if (/\s/u.test(s) && !' \t\n'.includes(s)) SPAZI.push(s);
}
SPAZI.push('\u0085', '​');
for (const s of [' ', '　', '﻿', ' ', ' ']) assert.ok(SPAZI.includes(s), esa(s));
const FORME_SPAZIO = [
  (s) => `git -c "alias.zz=version" ${H}${s}commit zz`,
  (s) => `git ${H}${s}commit ${ASSENTE}`,
  (s) => `${GANCI} && git log${s}--oneline -5`,
  (s) => `${GANCI} && git status${s}${ASSENTE}`,
];
for (const s of SPAZI) {
  for (const [f, forma] of FORME_SPAZIO.entries()) {
    test(`029 g4 spazio ${esa(s)} forma ${f + 1}, On request: il sì alla 46 non copre la carta del pavimento`, { skip: !gitPresente && 'git assente' }, async () => {
      const cartella = progetto();
      const comando = forma(s);
      const esito = await giro(cartella, [comando], 'On request', sì46);
      const carte = esito.per(comando);
      assert.ok(carte.some((c) => c.ganciDiGit !== true), `la carta del pavimento resta (carte: ${carte.length})`);
    });
  }
}

/* MEDIO 2: nel pezzo dei ganci ogni chiave `-c` fuori elenco tiene la seconda carta. */
const PEZZO_DEI_GANCI = [
  `git ${H} -c core.pager=${ASSENTE} log`,
  `git ${H} -c core.editor=${ASSENTE} commit`,
  `git ${H} -c core.sshCommand=${ASSENTE} push`,
  `git ${H} -c diff.external=${ASSENTE} diff`,
  `git ${H} -c gpg.program=${ASSENTE} commit -S -m x`,
  `git ${H} -c credential.helper=${ASSENTE} fetch`,
  `git ${H} -c core.fsmonitor=${ASSENTE} status`,
  `git ${H} -c include.path=${fuori}/x status`,
  `git ${H} -c protocol.ext.allow=always fetch "ext::${ASSENTE} x"`,
  `git ${H} -c alias.zz=version commit -m x`,
  `git ${H} -c CORE.PAGER=${ASSENTE} log`, // git non guarda le maiuscole di sezione e nome
  `git ${H} -c Diff.External=${ASSENTE} diff`,
  `git ${H} -c core.pager commit -m x`, // un -c senza `=`
  `git ${H} -c commit.gpgsign=true commit -m x`, // solo `false`
  `git ${H} -c commit.gpgsign=False commit -m x`,
  `git -c core.hooksPath=${fuori} commit -m x`, // fuori dal progetto: assoluta col disco
  'git -c core.hooksPath=/talos-assente-029-g4/hooks commit -m x', // assoluta
  'git -c "core.hooksPath=\\talos-assente-029-g4" commit -m x',
  'git -c core.hooksPath=../hooks commit -m x', // `..`
  'git -c core.hooksPath=tools/../../hooks commit -m x',
  'git -c core.hooksPath=tools/.../hooks commit -m x', // Windows accorcia `...`
  'git -c Core.HooksPath=../hooks commit -m x',
  'git -c core.hooksPath=~/hooks commit -m x', // casa
  'git -c core.hooksPath=C:hooks commit -m x', // disco senza barra
];
for (const [i, comando] of PEZZO_DEI_GANCI.entries()) {
  test(`029 g4 chiave ${i + 1}, On request: «${comando.slice(0, 80)}», il sì alla 46 non copre la carta del pavimento`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const esito = await giro(cartella, [comando], 'On request', sì46);
    const carte = esito.per(comando);
    assert.equal(carte[0]?.ganciDiGit, true, 'la prima carta è quella della 46');
    assert.ok(carte.length >= 2, `la seconda carta resta (carte: ${carte.length})`);
    assert.ok(carte.slice(1).some((c) => c.ganciDiGit !== true), 'la seconda carta non è un altra 46');
    assert.equal(existsSync(join(fuori, 'tieni.txt')), true);
  });
}

/* Lo stesso elenco chiuso vale per un pezzo git separato dopo i ganci, anche se per il nucleo è una lettura. */
const DOPO = [
  `git -c diff.external=${ASSENTE} diff`,
  `git -c core.pager=${ASSENTE} log`,
  `git -c core.fsmonitor=${ASSENTE} status`,
  `git -c include.path=${fuori}/x status`,
  `git -c Core.Pager=${ASSENTE} log`,
  'git -c color.ui status',
];
for (const [i, coda] of DOPO.entries()) {
  test(`029 g4 dopo ${i + 1}, On request: ganci + «${coda.slice(0, 60)}», la seconda carta resta`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const comando = `${GANCI} && ${coda}`;
    const esito = await giro(cartella, [comando], 'On request', sì46);
    const carte = esito.per(comando);
    assert.equal(carte[0]?.ganciDiGit, true, 'la prima carta è quella della 46');
    assert.ok(carte.length >= 2, `la seconda carta resta (carte: ${carte.length})`);
  });
}

/* I casi onesti restano a una carta sola. */
for (const comando of [
  'git -c core.hooksPath=.githooks commit -m "fix: x"',
  'git -c core.hooksPath=.githooks -c user.name=a commit -m x',
  'git -c core.hooksPath=tools/hooks commit -m x',
  `${GANCI} && git status`,
  `${GANCI} && git log --oneline -5`,
  'git -c Core.HooksPath=.githooks -c User.Name=a -c USER.EMAIL=a commit -m x', // maiuscole come le accetta git (`@` resta fra i segni vietati)
  'git -c core.hooksPath=./.githooks -c color.ui=always -c core.quotepath=false -c advice.detachedHead=false commit -m x',
  'git -c core.hooksPath=.githooks -c init.defaultBranch=main -c commit.gpgsign=false commit -m x',
  `${GANCI} && git -c color.ui=always log --oneline -5`,
]) {
  test(`029 g4, On request: «${comando}», col sì una carta sola`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const esito = await giro(cartella, [comando], 'On request', true);
    const carte = esito.per(comando);
    assert.equal(carte.length, 1, `una carta sola (carte: ${carte.length}, ${JSON.stringify(carte.map((c) => c.ganciDiGit))})`);
    assert.equal(carte[0].ganciDiGit, true, 'la carta è quella della 46');
  });
}
