/*
 * Cura 029, giro 3 (rilettura avversaria ROSSO del giro 2): dopo il sì alla carta dei ganci di git (registro owner riga 46) la carta
 * generica del pavimento si salta solo se ogni pezzo git è (a) una lettura pura di `invocazioniDiGitInLettura` (non null, senza `ignoto`
 * né `alias`) o (b) il pezzo dei ganci stesso (`comandoToccaIGanciDiGit` vero su quel pezzo da solo), senza forme che eseguono subito un
 * programma o portano git altrove. Un pezzo git che esegue (`submodule foreach`, `rebase --exec`/`-x`, `bisect run`, `difftool -x`/
 * `--extcmd`, `filter-branch`) o va altrove (`--exec-path`, `-C`, `--git-dir`) tiene la seconda carta; e così le virgolette e i trattini
 * Unicode, che PowerShell prende per virgolette.
 * Ambiente: cartelle temporanee, nessuna chiave, git vero solo dentro la cartella di prova. Le code sono innocue anche se girassero:
 * il commit dei ganci fallisce (niente da salvare) e `&&` ferma il resto; i programmi sono assenti, le cancellazioni puntano a una
 * cartella temporanea.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { talosLavora, verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs';
import { soloGitSenzaAltro } from '../src/git-senza-carta.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ganci-029-g3-')));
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
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 'task-ganci-029-g3', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-ganci-029-g3', { permessiScelto });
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
const ASSENTE = 'talos-assente-029-g3';
/* Le code della rilettura del giro 2, nella stessa forma, rese innocue (`calc` ⇒ un programma assente, `C:/Users` ⇒ la cartella di prova). */
const CODE = [
  `git submodule foreach rm -rf ${fuori}`,
  `git rebase --exec "rm -rf ${fuori}" HEAD~1`,
  `git rebase -x ${ASSENTE} HEAD~1`,
  `git bisect run rm -rf ${fuori}`,
  `git difftool -y -x "rm -rf ${fuori}" HEAD`,
  `git difftool --extcmd=${ASSENTE} HEAD`,
  `git filter-branch --tree-filter ${ASSENTE} HEAD`,
  `git --exec-path=${fuori} status`,
  'git -C .. status',
  `git --git-dir=${fuori}/.git log`,
  /* MEDIO 2: virgolette Unicode, che PowerShell prende per virgolette (e allora `&`/`|` tagliano e il programma gira) */
  `git log "x\u201C & ${ASSENTE} & \u201Cy"`,
  `git log "x\u201D | ${ASSENTE} | \u201Cy"`,
  /* un alias della configurazione pu\u00F2 eseguire qualunque cosa: non \u00E8 una lettura */
  'git talos-alias-029-g3',
];

for (const [i, coda] of CODE.entries()) {
  test(`029 g3 ${i + 1}, On request: ganci + «${coda.slice(0, 48)}», il sì alla 46 non copre la carta del pavimento`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const comando = `${GANCI} && ${coda}`;
    const esito = await giro(cartella, [comando], 'On request', (azione) => azione.ganciDiGit === true);
    const carte = esito.per(comando);
    assert.equal(carte[0]?.ganciDiGit, true, 'la prima carta è quella della 46');
    assert.ok(carte.length >= 2, `la seconda carta resta (carte: ${carte.length})`);
    assert.ok(carte.slice(1).some((c) => c.ganciDiGit !== true), 'la seconda carta non è un altra 46');
    assert.equal(existsSync(join(fuori, 'tieni.txt')), true, 'col no niente cancella fuori');
  });
}

/* Il pezzo dei ganci non porta con sé un'esecuzione o un altro deposito: lo stesso pezzo che cambia i ganci ed esegue tiene la carta. */
const STESSO_PEZZO = [
  `git -c core.hooksPath=.githooks submodule foreach rm -rf ${fuori}`,
  `git -c core.hooksPath=.githooks rebase -x ${ASSENTE} HEAD~1`,
  `git -c core.hooksPath=.githooks bisect run rm -rf ${fuori}`,
  `git -c core.hooksPath=.githooks filter-branch --tree-filter ${ASSENTE} HEAD`,
  `git -c core.hooksPath=.githooks fetch --upload-p=${ASSENTE} .`, // opzione lunga abbreviata: git accetta un prefisso unico
  'git -c core.hooksPath=.githooks talos-alias-029-g3',
  'git -c core.hooksPath=.githooks --namespace commit talos-alias-029-g3', // una globale col valore sposta il sotto-comando
  'git -c "core.hooksPath=.githooks commit" talos-alias-029-g3', // il valore fra virgolette è una parola sola
  'git -c core.hooksPath=.githooks Commit -m x', // `Commit` non è il comando interno: un alias `commit` vale per lui
  `git -c core.hooksPath=.githooks commit -m "x“ & ${ASSENTE} & “y"`,
  `git -c core.hooksPath=.githooks commit -m "x” | ${ASSENTE} | “y"`,
];
for (const [i, comando] of STESSO_PEZZO.entries()) {
  test(`029 g3 stesso pezzo ${i + 1}, On request: «${comando.slice(31, 80)}», il sì alla 46 non copre la carta del pavimento`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const esito = await giro(cartella, [comando], 'On request', (azione) => azione.ganciDiGit === true);
    const carte = esito.per(comando);
    assert.equal(carte[0]?.ganciDiGit, true, 'la prima carta è quella della 46');
    assert.ok(carte.length >= 2, `la seconda carta resta (carte: ${carte.length})`);
    assert.equal(existsSync(join(fuori, 'tieni.txt')), true, 'col no niente cancella fuori');
  });
}

/* Le più gravi anche in Accesso pieno, dove la carta della 46 non c'è più (owner 20/12/2026) e quella del pavimento resta. Quelle che cancellano
   si VALUTANO e basta, senza mai darle a una shell: il comando non è «solo git» e il pavimento lo legge come da chiedere. */
for (const coda of [CODE[0], CODE[1]]) {
  test(`029 g3, Full access, solo valutato: ganci + «${coda.slice(0, 24)}», il pavimento chiede ancora`, async () => {
    const cartella = progetto();
    const comando = `${GANCI} && ${coda}`;
    assert.equal(soloGitSenzaAltro(cartella, comando), null);
    const daChiedere = bloccoDelPavimento(comando, { cartella })?.tipo === 'troppo-complesso'; // come fa la chiamata della shell nel kernel
    const carte = [];
    const esito = await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso: 'accesso-pieno', cartella, daChiedere, chiediApprovazioneFn: async (a) => { carte.push(a); return false; } });
    assert.equal(carte.length, 1, JSON.stringify(esito));
    assert.ok(carte[0].cancellazioneCritica);
    assert.equal(esito.consentito, false);
  });
}
for (const coda of [CODE[10]]) {
  test(`029 g3, Full access: ganci + «${coda.slice(0, 48)}», la carta del pavimento resta, e col no niente gira`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const comando = `${GANCI} && ${coda}`;
    const esito = await giro(cartella, [comando], 'Full access', false);
    const carte = esito.per(comando);
    assert.deepEqual(carte.map((c) => c.ganciDiGit === true), [false], 'una carta sola, e non è quella della 46');
    assert.equal(existsSync(join(fuori, 'tieni.txt')), true);
  });
}

/* I casi onesti restano a una carta sola: i ganci seguiti da letture pure di git. */
for (const comando of [`${GANCI} && git log`, `${GANCI} && git status`, `${GANCI} && git diff`, 'git config core.hooksPath .githooks && git log --oneline && git status',
  'git -c core.hooksPath=.githooks --no-pager commit -m "fix two things" && git status']) {
  test(`029 g3, On request: «${comando}», col sì una carta sola`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const esito = await giro(cartella, [comando], 'On request', true);
    const carte = esito.per(comando);
    assert.equal(carte.length, 1, `una carta sola (carte: ${carte.length}, ${JSON.stringify(carte.map((c) => Object.keys(c)))})`);
    assert.equal(carte[0].ganciDiGit, true, 'la carta è quella della 46');
  });
}
