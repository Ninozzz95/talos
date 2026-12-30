import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

/* Second merge review 029 (judge, 17/12, REVISIONE-2 section 2): the Evolution branch also changed the arrow keys between the settings
   tabs (`.filter(b => !b.hidden)`), a fix that does not belong to Evolution. The keydown block must be the candidate's (058776c32),
   apart from the Creations tab, which exists only when Evolution registers it (`estensioneCreazioni`): off, `creazioni` is undefined
   and the spread adds nothing. The separate fix is tracked outside this branch. */
const CANDIDATA = '058776c32';
const FILE = 'harness-ui/frontend/src/features/settings/settings-view.ts';
const radice = fileURLToPath(new URL('../../../../', import.meta.url));
const candidata = spawnSync('git', ['-C', radice, 'show', `${CANDIDATA}:${FILE}`], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true});
const salta = candidata.status === 0 ? false : `candidate ${CANDIDATA} missing (copy without history)`;
const lavoro = readFileSync(new URL('../../src/features/settings/settings-view.ts', import.meta.url), 'utf8');

function bloccoFrecce(testo) {
  const inizio = testo.indexOf("list.addEventListener('keydown'");
  assert.ok(inizio >= 0, 'the keydown handler of the tab list is there');
  const fine = testo.indexOf('}, { signal });', inizio);
  assert.ok(fine > inizio);
  return testo.slice(inizio, fine);
}

test('EVV-F1 with Evolution off the arrow keys between settings tabs move as in the candidate', {skip: salta}, () => {
  const ora = bloccoFrecce(lavoro);
  const evoluzione = ', ...(creazioni ? [creazioni.tab] : [])]';
  assert.ok(ora.includes(evoluzione), 'the Creations tab joins the order only through its Evolution guard');
  assert.equal(ora.replace(evoluzione, () => ']'), bloccoFrecce(candidata.stdout));
});
