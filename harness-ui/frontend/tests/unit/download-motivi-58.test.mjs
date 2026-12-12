/* Row 58: the two new reasons of a stopped model download reach the person as a sentence in both languages, never as the code. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { motivoUmano } from '../../src/components/download-coda.js';
import { TESTI } from '../../src/i18n/testi/index.js';

test('DM58-1 a download with no data and one ended early say what happened and that Resume continues', () => {
  assert.equal(motivoUmano('HF_DOWNLOAD_STALLED'), TESTI.it['modelli.download.stalled']);
  assert.equal(motivoUmano('HF_DOWNLOAD_INCOMPLETE'), TESTI.it['modelli.download.interrupted']);
  for (const lingua of ['it', 'en']) {
    for (const chiave of ['modelli.download.stalled', 'modelli.download.interrupted']) {
      assert.equal(typeof TESTI[lingua][chiave], 'string', `${chiave} ${lingua}`);
      assert.ok(TESTI[lingua][chiave].includes(TESTI[lingua]['modelli.download.resume']), `${chiave} ${lingua} names the Resume button`);
      assert.doesNotMatch(TESTI[lingua][chiave], /HF_|_DOWNLOAD|partial/u);
    }
  }
});

test('DM58-2 a disk that cannot be written (HF_DISK_WRITE_FAILED) is a sentence in both languages, never the code', () => {
  assert.equal(motivoUmano('HF_DISK_WRITE_FAILED'), TESTI.it['modelli.download.diskWrite']);
  for (const lingua of ['it', 'en']) {
    assert.equal(typeof TESTI[lingua]['modelli.download.diskWrite'], 'string', lingua);
    assert.ok(TESTI[lingua]['modelli.download.diskWrite'].includes(TESTI[lingua]['modelli.download.resume']), `${lingua} names the Resume button`);
    assert.doesNotMatch(TESTI[lingua]['modelli.download.diskWrite'], /HF_|DISK_|partial/u);
  }
});
