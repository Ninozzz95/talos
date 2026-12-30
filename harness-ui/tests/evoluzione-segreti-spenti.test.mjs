// @ts-check
/*
 * Merge review 029, second pass (judge, 17/12, REVISIONE-2 section 2): `segreti-da-stdin.mjs` took TALOS_FINESTRA_PC out of the
 * secrets and validated it ALWAYS, also with Evolution off. With Evolution off the function must give, on the same input, exactly
 * what the reference build (fa2075d79, the one on the 4174, same blob as the 0.2.7 candidate) gives: same result, same error code
 * and message. The reference module is read with `git show` and loaded from a data: URL (it has no imports), never from the branch.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { git } from './aiuto/oracolo-evoluzione.mjs';
import { leggiSegretiDaStdin } from '../src/segreti-da-stdin.mjs';
import { porteEvoluzione, registraPorteEvoluzione } from '../src/porta-evoluzione.mjs';

const RIFERIMENTO = 'fa2075d79';
const FILE = 'harness-ui/src/segreti-da-stdin.mjs';
const sorgente = git(['show', `${RIFERIMENTO}:${FILE}`]);
const salta = sorgente.status === 0 ? false : `reference ${RIFERIMENTO} missing (copy without history)`;

const stdin = (testo) => Object.assign(Readable.from([Buffer.from(testo)]), { isTTY: false });
const env = { TALOS_HARNESS_UI_SEGRETI_DA: 'stdin' };
const TOKEN = `TALOS_HARNESS_UI_TOKEN=${'a'.repeat(64)}\n`;
const GETTONE = 'b'.repeat(64);
/** Same inputs for both: without the line, with a good one, a bad one, one next to a keychain secret, one without token. */
const INGRESSI = Object.freeze([
  ['without TALOS_FINESTRA_PC', env, TOKEN],
  ['with a well formed TALOS_FINESTRA_PC', env, `${TOKEN}TALOS_FINESTRA_PC=${GETTONE}\n`],
  ['with a malformed TALOS_FINESTRA_PC', env, `${TOKEN}TALOS_FINESTRA_PC=corto\n`],
  ['with TALOS_FINESTRA_PC and a keychain secret', env, `OPENROUTER_API_KEY=x\n${TOKEN}TALOS_FINESTRA_PC=${GETTONE}\n`],
  ['with TALOS_FINESTRA_PC and no token', env, `TALOS_FINESTRA_PC=${GETTONE}\n`],
  ['with TALOS_FINESTRA_PC in the environment too', { ...env, TALOS_FINESTRA_PC: GETTONE }, `${TOKEN}TALOS_FINESTRA_PC=${GETTONE}\n`],
  ['without the stdin mode', {}, `${TOKEN}TALOS_FINESTRA_PC=${GETTONE}\n`],
]);

/** What a call gives, comparable: the value (with its keys and frozen flag) or the error code and message. */
async function esito(funzione, ambiente, testo, extra = {}) {
  try {
    const r = await funzione({ env: ambiente, stdin: stdin(testo), ...extra });
    return { valore: r, chiavi: Object.keys(r), congelato: Object.isFrozen(r.perIlPortachiavi) };
  } catch (e) {
    return { codice: e?.code, messaggio: e?.message };
  }
}

const riferimento = salta ? null
  : (await import(`data:text/javascript;base64,${sorgente.stdout.toString('base64')}`)).leggiSegretiDaStdin;

test('EVV-S1 Evolution off: same result as the reference build on every input, with and without TALOS_FINESTRA_PC', { skip: salta }, async () => {
  assert.equal(porteEvoluzione().acceso, false, 'precondition: no Evolution ports registered in this process');
  for (const [nome, ambiente, testo] of INGRESSI) {
    assert.deepEqual(await esito(leggiSegretiDaStdin, ambiente, testo), await esito(riferimento, ambiente, testo), nome);
  }
});

test('EVV-S2 Evolution off by the explicit option: the same as the reference build', { skip: salta }, async () => {
  for (const [nome, ambiente, testo] of INGRESSI) {
    assert.deepEqual(await esito(leggiSegretiDaStdin, ambiente, testo, { evoluzione: false }), await esito(riferimento, ambiente, testo), nome);
  }
});

test('EVV-S3 Evolution on: the third token is taken out and validated, never in the keychain', async () => {
  const s = await leggiSegretiDaStdin({ env, stdin: stdin(`${TOKEN}TALOS_FINESTRA_PC=${GETTONE}\n`), evoluzione: true });
  assert.equal(s.finestraPC, GETTONE);
  assert.equal('TALOS_FINESTRA_PC' in s.perIlPortachiavi, false);
  assert.equal('TALOS_FINESTRA_PC' in s.perR4, false);
  await assert.rejects(leggiSegretiDaStdin({ env, stdin: stdin(`${TOKEN}TALOS_FINESTRA_PC=corto\n`), evoluzione: true }), { code: 'SECRETS_STDIN_MALFORMED' });
  const senza = await leggiSegretiDaStdin({ env, stdin: stdin(TOKEN), evoluzione: true });
  assert.deepEqual(Object.keys(senza).sort(), ['perIlPortachiavi', 'perR4']);
});

/* Last on purpose: it registers the ports for the rest of this process. */
test('EVV-S4 by default the switch follows the registered Evolution ports (the shell --import runs before the server reads stdin)', async () => {
  registraPorteEvoluzione({ acceso: true });
  const s = await leggiSegretiDaStdin({ env, stdin: stdin(`${TOKEN}TALOS_FINESTRA_PC=${GETTONE}\n`) });
  assert.equal(s.finestraPC, GETTONE);
  assert.equal('TALOS_FINESTRA_PC' in s.perIlPortachiavi, false);
});
