/*
 * F8 L3 (riga 62, owner decision of 11/11/2026 13:08, point 1): the second engine agent, re-checked at today's file:line.
 *   R62-4  the local engine that does not start in time, in the server's ENGLISH words («llama-server did not become ready within 36 s
 *          (12.0 GB model)»), gets its own card with the numbers, never «this form of error is not translated yet»
 *   R62-7  a failed model download never shows an internal code as its title: every code the transfer can leave becomes a sentence
 *          in both languages, the code stays in the details
 *   R62-14 the 64 GiB cap of a local import is said with its number, never as «the allowed space»
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spiegaErrore } from '../../src/components/errori.js';
import { datiDownload, motivoUmano, ripresaDelDownload } from '../../src/components/download-coda.js';
import { TESTI } from '../../src/i18n/testi/index.js';

test('R62-4 the engine that does not start in time, in the server\'s English words, gets its card with size and seconds', () => {
  const s = spiegaErrore('llama-server did not become ready within 36 s (12.0 GB model)', 'RUNTIME_HEALTH_TIMEOUT');
  assert.equal(s.id, 'runtime-non-pronto');
  assert.match(s.perche, /12\.0 GB/u);
  assert.match(s.perche, /36 secondi/u);
  /* the Italian form of before still works */
  const it = spiegaErrore('llama-server non è diventato pronto entro 36 s (modello di 12 GB)', 'internal-error');
  assert.equal(it.id, 'runtime-non-pronto');
  assert.match(it.perche, /12 GB/u);
});

test('R62-7 every code a failed download can leave becomes a sentence in both languages, never the code', () => {
  const codici = ['HF_DOWNLOAD_FAILED', 'HF_REDIRECT_HOST_REJECTED', 'HF_PATH_REJECTED', 'HF_REPOSITORY_GATED', 'HF_RATE_LIMITED', 'HF_HUB_UPSTREAM',
    'HF_TRANSFER_COLLISION', 'ENOSPC', 'EPERM', 'UND_ERR_SOCKET'];
  for (const codice of codici) {
    const frase = motivoUmano(codice);
    /* round 2: HF_TOKEN is the one name the person must type (the gated text), never an error code */
    assert.doesNotMatch(frase.replace(/HF_TOKEN/gu, ""), /[A-Z]{2,}_[A-Z]|^E[A-Z]+$/u, `${codice} → ${frase}`);
    assert.ok(frase.length > 12, `${codice} → ${frase}`);
  }
  assert.equal(motivoUmano('ENOSPC'), TESTI.it['modelli.download.diskFull']);
  assert.equal(motivoUmano('HF_HUB_UPSTREAM'), TESTI.it['modelli.download.httpError']);
  assert.equal(motivoUmano('HF_REPOSITORY_GATED'), TESTI.it['modelli.download.gated']);
  assert.equal(motivoUmano('HF_RATE_LIMITED'), TESTI.it['modelli.download.rateLimited']);
  assert.equal(motivoUmano('HF_DOWNLOAD_FAILED'), TESTI.it['modelli.download.failedGeneric']);
  for (const lingua of ['it', 'en']) {
    for (const chiave of ['modelli.download.rateLimited', 'modelli.download.failedGeneric', 'modelli.download.failedFromStart', 'modelli.download.failedNoRetry']) {
      assert.equal(typeof TESTI[lingua][chiave], 'string', `${chiave} ${lingua}`);
      assert.doesNotMatch(TESTI[lingua][chiave], /HF_|_[A-Z]{3}|partial/u);
    }
    assert.ok(TESTI[lingua]['modelli.download.failedGeneric'].includes(TESTI[lingua]['modelli.download.resume']), `${lingua} names the Resume button`);
  }
  /* a sentence the server already wrote stays as it is; the old reasons keep their texts */
  assert.equal(motivoUmano('La connessione è caduta a metà'), 'La connessione è caduta a metà');
  assert.equal(motivoUmano('HF_DOWNLOAD_STALLED'), TESTI.it['modelli.download.stalled']);
  assert.equal(motivoUmano('PAUSED_BY_OWNER'), TESTI.it['modelli.download.pausedByOwner']);
});

/*
 * Round 2 (review point 2): no sentence promises more than Resume gives.
 *   · gated: Resume fails again until the conditions are accepted AND TALOS has a Hugging Face token, which it reads only from HF_TOKEN
 *     (`config.mjs:691`, no screen for it): the text says both, and never «press Resume» (pi-mono `docs/llama-cpp.md:98`)
 *   · CHECKSUM_MISMATCH deletes the .partial (`hf-direct-transfer.mjs:74`), a file that fails the check after the rename is fetched
 *     again: «starts again from zero», never «from where it stopped»
 *   · HF_TRANSFER_COLLISION and HF_PATH_REJECTED fail again at once: neither title nor explanation offers to continue
 */
test('R62-7b each failure says what Resume can really do: from the saved point, from zero, or not at all', () => {
  for (const lingua of ['it', 'en']) {
    const gated = TESTI[lingua]['modelli.download.gated'];
    assert.match(gated, /HF_TOKEN/u, `${lingua}: the only way TALOS gets a token today`);
    assert.match(gated, lingua === 'it' ? /condizioni/u : /conditions/u);
    assert.doesNotMatch(gated, new RegExp(TESTI[lingua]['modelli.download.resume'], 'u'), `${lingua}: Resume alone fails again`);
  }
  const casi = [
    ['HF_DOWNLOAD_FAILED', 'punto', 'failedGeneric'], ['HF_DOWNLOAD_INCOMPLETE', 'punto', 'interrupted'], ['EPERM', 'punto', 'failedGeneric'],
    ['CHECKSUM_MISMATCH', 'zero', 'hashMismatch'], ['MODEL_FILE_UNREADABLE', 'zero', 'failedFromStart'],
    ['HF_TRANSFER_COLLISION', 'mai', 'failedNoRetry'], ['HF_PATH_REJECTED', 'mai', 'failedNoRetry'], ['HF_REPOSITORY_GATED', 'mai', 'gated'],
  ];
  const spiegazione = { punto: 'failedExplanation', zero: 'failedExplanationFromStart', mai: 'failedExplanationNoRetry' };
  for (const [codice, ripresa, titolo] of casi) {
    assert.equal(ripresaDelDownload(codice), ripresa, codice);
    assert.equal(motivoUmano(codice), TESTI.it[`modelli.download.${titolo}`], codice);
    const riga = datiDownload({ id: 'x', state: 'failed', reason: codice, bytes: 2 * 2 ** 30, totalBytes: 4 * 2 ** 30, request: { repo: 'a/b' } });
    assert.equal(riga.errore.testo, TESTI.it[`modelli.download.${spiegazione[ripresa]}`].replace('{size}', riga.ricevuti), codice);
    assert.equal(riga.errore.dettagli.includes(codice), true, `${codice}: the code stays in the details`);
    const promessa = /da dove era arrivato|dal punto salvato|ultimo blocco salvato/u;
    if (ripresa === 'punto') assert.match(`${riga.errore.titolo} ${riga.errore.testo} ${riga.errore.dettagli}`, /punto salvato|da dove era arrivato|interrott|fallit|errore/u, codice);
    else assert.doesNotMatch(`${riga.errore.titolo} ${riga.errore.testo} ${riga.errore.dettagli}`, promessa, `${codice}: nothing promises the saved point`);
  }
  for (const lingua of ['it', 'en']) {
    for (const chiave of ['failedExplanationFromStart', 'failedExplanationNoRetry', 'failedFromStart', 'failedNoRetry']) {
      const testo = TESTI[lingua][`modelli.download.${chiave}`];
      assert.equal(typeof testo, 'string', `${lingua} ${chiave}`);
      assert.doesNotMatch(testo, /da dove era arrivato|dal punto salvato|from where it stopped|from the saved point/u, `${lingua} ${chiave}`);
    }
  }
});

test('R62-14 the cap of a local import is said with its number in both languages, never as «the allowed space»', () => {
  for (const lingua of ['it', 'en']) {
    const testo = TESTI[lingua]['errori.LOCAL_IMPORT_TOO_LARGE.message'];
    assert.match(testo, /64 GiB/u, `${lingua}: ${testo}`);
    assert.doesNotMatch(testo, /consentito|allowed space/u, `${lingua}: ${testo}`);
  }
});
