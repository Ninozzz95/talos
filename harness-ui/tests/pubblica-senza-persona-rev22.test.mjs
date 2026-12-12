/*
 * Cura rev22 (corsia STABILE, 12/12/2026): i reperti del revisore finale rev22 sulla guardia «pubblica senza persona», con le attese
 *   rovesciate. b (CURA): GIT_CONFIG_PARAMETERS, GIT_CONFIG_COUNT o un GIT_CONFIG_KEY_n che non esegue da solo (`alias.st`) e git
 *   scritto in una forma che il testo grezzo non mostra (`g\it`, `"gi"t`, `g''it`, `g`it`, `g^it`): git legge l'alias dall'ambiente e
 *   pubblica in un solo comando (provato in bash con un gh finto). a (vicini, vecchi quanto la guardia): `docker builder` (alias di
 *   buildx), `docker-buildx` da solo, `buildah manifest push`, `podman artifact push`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';

let sbagliati = [];
const rifiuta = (c) => { if (!/nobody is here/u.test(motivoDellaPubblicazioneSenzaPersona(c) ?? '')) sbagliati.push(`passes: ${c}`); };
const passa = (c) => { if (motivoDellaPubblicazioneSenzaPersona(c) !== null) sbagliati.push(`refused: ${c}`); };
const gruppo = (nome, corpo) => test(nome, () => { sbagliati = []; corpo(); assert.deepEqual(sbagliati, [], `${sbagliati.length} wrong`); });
const BT = '`';

gruppo('PSP-152 rev22 b: un alias di git dato dall ambiente con git scritto in forma nascosta si rifiuta', () => {
  /* the reviewer's exact inputs (casi-b2) */
  for (const c of [`export GIT_CONFIG_PARAMETERS="'alias.st=push'"; g\\it st`, `export GIT_CONFIG_PARAMETERS="'alias.st'='push'"; g\\it st`,
    `GIT_CONFIG_PARAMETERS="'alias.st=push'" g\\it st`, `GIT_CONFIG_PARAMETERS="'alias.st=push'" "gi"t st`,
    `GIT_CONFIG_PARAMETERS="'alias.st=push'" g''it st`, `GIT_CONFIG_PARAMETERS="'alias.st=!gh pr create'" g\\it st`,
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.st GIT_CONFIG_VALUE_0=push g\\it st',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.st GIT_CONFIG_VALUE_0=push "git" st',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.st GIT_CONFIG_VALUE_0=push git st', `GIT_CONFIG_PARAMETERS="'alias.st=push'" git st`,
    'g\\it -c alias.st=push st', `export GIT_CONFIG_PARAMETERS="'remote.origin.pushurl=x'"; g\\it st`,
    `$env:GIT_CONFIG_PARAMETERS="'alias.st=push'"; & ('gi'+'t') st`, `$env:GIT_CONFIG_PARAMETERS="'alias.st=push'"; g${BT}it st`,
    "set GIT_CONFIG_PARAMETERS='alias.st=push'&& g^it st"]) rifiuta(c);
  /* each name alone is enough (the mutants the reviewer added: KEY_n alone, COUNT alone) */
  for (const c of ['GIT_CONFIG_KEY_0=alias.st g\\it st', 'GIT_CONFIG_COUNT=1 g\\it st', `GIT_CONFIG_PARAMETERS="'x.y=z'" "gi"t st`]) rifiuta(c);
});

gruppo('PSP-153 rev22 b: le stesse variabili senza git restano libere', () => {
  for (const c of ['GIT_CONFIG_COUNT=1 ls', 'GIT_CONFIG_KEY_0=x ls', `GIT_CONFIG_PARAMETERS="'alias.st=push'" npm test`,
    'export GIT_CONFIG_COUNT=0; ls -la', 'GIT_CONFIG_PARAMETERS= g\\it status', 'GIT_CONFIG_KEY_0= g\\it status']) passa(c);
});

gruppo('PSP-154 rev22 a: i vicini di imagetools create e di manifest push si rifiutano', () => {
  for (const c of ['docker builder imagetools create -t r/x:1 r/x:a', 'docker-buildx imagetools create -t r/x:1 r/x:a',
    'docker-buildx build --push -t r/x:1 .', 'buildah manifest push m docker://r/x:1', 'podman artifact push r/x:1']) rifiuta(c);
  /* what already refused stays refused */
  for (const c of ['docker buildx imagetools create -t r/x:1 r/x:a', 'podman manifest push m', 'podman image push r/x:1',
    'sudo docker buildx imagetools create -t r/x:1 r/x:a', 'docker --config /tmp/c buildx imagetools create -t r/x:1 r/x:a']) rifiuta(c);
});

gruppo('PSP-155 rev22 a: i comandi di lettura degli stessi programmi restano liberi', () => {
  for (const c of ['docker builder ls', 'docker builder prune -f', 'podman artifact ls', 'buildah manifest create m', 'docker-buildx version',
    'docker-buildx imagetools inspect r/x:1', 'docker-buildx build -t x .']) passa(c);
});
