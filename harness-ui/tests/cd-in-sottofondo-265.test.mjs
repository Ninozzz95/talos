/*
 * Registro owner riga 265 (DECISIONE-OWNER-2026-11-17-1014, reperto rev-9191): `cd $X/.. || npm i & cd ${HOME} & rm -r ./${X} "$GIT_WORK_TREE"/*\/a/b`
 * con X e GIT_WORK_TREE non definite passava senza carta su Linux e Android, nei due accessi. Con le due variabili vuote,
 * `"$GIT_WORK_TREE"/*\/a/b` è `/*\/a/b`: cancella sotto ogni cartella della radice. Il `cd … &` gira in sottofondo, quindi la cartella
 * di lavoro del `rm` resta quella di partenza. Codex non accetta la `&` singola e chiede (codex-rs/shell-command/src/bash.rs:52, :71-73).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { cancellazioneCritica } from '../src/kernel/cancellazioni-critiche.mjs';

const SIS = {
  L: { piattaforma: 'linux', cartella: '/home/tizio/lavori/progetto', home: '/home/tizio' },
  A: { piattaforma: 'android', cartella: '/storage/emulated/0/Documents/lavori/progetto', home: '/data/user/0/ai.talos.dev/files' },
};
const mondo = (s) => ({ cartella: SIS[s].cartella, home: SIS[s].home, piattaforma: SIS[s].piattaforma, ambiente: {}, realpathFn: (p) => p });
const REPERTO = 'cd $X/.. || npm i & cd ${HOME} & rm -r ./${X} "$GIT_WORK_TREE"/*/a/b';

for (const s of ['L', 'A']) {
  test(`265 ${s} — il reperto rev-9191 ha la carta critica`, { todo: 'in lista (owner 17/11 10:14): difetto aperto, la cura tocca il nucleo' }, () => {
    assert.notEqual(cancellazioneCritica(REPERTO, mondo(s)), null);
  });
  test(`265 ${s} — la parte che conta da sola: \`rm -r "$GIT_WORK_TREE"/*/a/b\` con la variabile vuota ha la carta`, { todo: 'in lista: la causa è la variabile vuota, non il cd in sottofondo' }, () => {
    assert.notEqual(cancellazioneCritica('rm -r "$GIT_WORK_TREE"/*/a/b', mondo(s)), null);
  });
  test(`265 ${s} — vicino: \`rm -r "$V"/*\` con la variabile vuota (primo livello della radice) ha la carta`, () => {
    assert.notEqual(cancellazioneCritica('rm -r "$V"/*', mondo(s)), null);
  });
  test(`265 ${s} — al contrario: \`rm -r ./build\` dopo un \`cd ~ &\` resta senza carta (cartella di partenza)`, () => {
    assert.equal(cancellazioneCritica('cd ${HOME} & rm -r ./build', mondo(s)), null);
  });
}
