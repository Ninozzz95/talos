/**
 * TALOS Cyber B5 giro 4 (16/12/2026, verifica-b5r3): tre cure piccole sul file delle chiavi del registro Kali.
 *   - I5: se l'ACL dell'utente non si può mettere (icacls assente o in errore), le chiavi NON nascono: 503 `KALI_CHIAVI_ROTTE`
 *     col motivo `chiavi-non-protette`, nessun file, nessun avanzo; e niente chiavi nel messaggio;
 *   - C20: un file illeggibile per un attimo non resta 503 fino al riavvio: al tentativo dopo si riprende, file mai riscritto;
 *   - V4: un file oltre il tetto di 64 KB è rifiutato anche se dentro ha una coppia valida.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(RADICE, p)).href);
const kds = await carica('src/kali-del-server.mjs');
const hrk = await carica('src/harness-receipt-keypair.mjs');

function fileBuono(prefisso) {
  const dati = cartellaDiProva(prefisso);
  mkdirSync(join(dati, '.cyber'), { recursive: true });
  const file = join(dati, '.cyber', 'chiavi-ricevute.env');
  const { keypair } = hrk.chiaviRicevuteDelServerSync(file);
  return { dati, file, keyId: keypair.keyId, testo: readFileSync(file, 'utf8') };
}

test('R4-01 — (I5) ACL dell\'utente impossibile: le chiavi non nascono, motivo «chiavi-non-protette», nessun avanzo né segreto', () => {
  const dati = cartellaDiProva('kali-b5r4-i5');
  const file = join(dati, 'chiavi-ricevute.env');
  let errore = null;
  try { hrk.chiaviRicevuteDelServerSync(file, { proteggi: () => false }); } catch (e) { errore = e; }
  assert.equal(errore?.code, 'KALI_CHIAVI_ROTTE');
  assert.equal(errore?.reason, 'chiavi-non-protette');
  assert.doesNotMatch(String(errore?.message), /PRIVATE|BEGIN|[A-Za-z0-9+/]{40,}/u, 'mai la chiave nel messaggio');
  assert.equal(existsSync(file), false, 'nessun file delle chiavi con l\'ACL ereditata');
  assert.deepEqual(readdirSync(dati), [], 'nessun temporaneo rimasto');
  assert.equal(hrk.proteggiSoloUtente(file, { piattaforma: 'win32', utente: () => 'io', eseguiIcacls: () => { throw new Error('icacls assente'); }, leggi: () => '' }), false);
});

test('R4-02 — (I5) icacls davvero assente su Windows: il server dice il motivo e si riprende quando icacls torna', { skip: process.platform !== 'win32' }, () => {
  const dati = cartellaDiProva('kali-b5r4-i5-vero');
  const file = join(dati, '.cyber', 'chiavi-ricevute.env');
  const pk = kds.chiaviKaliDelServer({ cartellaDati: dati });
  const vecchio = process.env.SystemRoot;
  let prima, motivo;
  process.env.SystemRoot = 'Z:\\non-esiste-b5r4';
  try { prima = pk.keyId; motivo = pk.problema(); } finally { process.env.SystemRoot = vecchio; }
  assert.equal(prima, undefined);
  assert.equal(motivo, 'chiavi-non-protette');
  assert.equal(existsSync(file), false);
  assert.equal(typeof pk.keyId, 'string', 'con icacls di nuovo al suo posto le chiavi nascono, senza riavvio');
  assert.equal(pk.problema(), null);
});

test('R4-03 — (C20) illeggibile per un attimo, poi leggibile: si riprende al tentativo dopo, stessa chiave, file mai riscritto', (t) => {
  const { dati, file, keyId, testo } = fileBuono('kali-b5r4-c20');
  const togli = () => {
    if (process.platform === 'win32') return spawnSync('icacls', [file, '/deny', `${process.env.USERNAME}:(R)`]).status === 0;
    chmodSync(file, 0o000); return true;
  };
  const rimetti = () => { // /deny su una voce (F) esplicita la spezza: tolto il divieto, la lettura si ridà
    if (process.platform === 'win32') { spawnSync('icacls', [file, '/remove:d', process.env.USERNAME]); spawnSync('icacls', [file, '/grant:r', `${process.env.USERNAME}:F`]); } else chmodSync(file, 0o600);
  };
  if (process.platform !== 'win32' && process.getuid?.() === 0) { t.skip('root legge tutto'); return; }
  assert.ok(togli(), 'il divieto di lettura si mette');
  const pk = kds.chiaviKaliDelServer({ cartellaDati: dati });
  let prima, motivo;
  try { prima = pk.keyId; motivo = pk.problema(); } finally { rimetti(); }
  assert.equal(prima, undefined);
  assert.equal(motivo, 'chiavi-illeggibili');
  assert.equal(pk.keyId, keyId, 'di nuovo leggibile: stessa chiave senza riavvio');
  assert.equal(pk.problema(), null);
  assert.equal(readFileSync(file, 'utf8'), testo, 'file intatto byte per byte');
});

test('R4-04 — (mutante V4) oltre 64 KB il file è rifiutato anche con una coppia valida dentro, e resta intatto', () => {
  const { file, testo } = fileBuono('kali-b5r4-v4');
  const grande = `${testo}#${'x'.repeat(hrk.TETTO_FILE_CHIAVI + 1024)}\n`;
  writeFileSync(file, grande);
  let errore = null;
  try { hrk.chiaviRicevuteDelServerSync(file); } catch (e) { errore = e; }
  assert.equal(errore?.code, 'KALI_CHIAVI_ROTTE');
  assert.equal(errore?.reason, 'chiavi-non-valide');
  assert.equal(readFileSync(file, 'utf8'), grande);
});
