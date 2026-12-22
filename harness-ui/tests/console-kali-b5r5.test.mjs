/**
 * TALOS Cyber B5 giro 5 (16/12/2026, RAPPORTO-B5R4 «Non misurato»): il ripiego senza link fisici (FAT/exFAT e simili),
 * che crea il nome finale con `wx`, ignorava l'esito di icacls sul file finale. Stesso difetto I5 su un altro ramo:
 * ora, se l'ACL dell'utente non si mette, le chiavi non nascono (`KALI_CHIAVI_ROTTE`, motivo `chiavi-non-protette`),
 * nessun avanzo su disco, nessun segreto nel messaggio.
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const hrk = await import(pathToFileURL(join(RADICE, 'src/harness-receipt-keypair.mjs')).href);

const senzaLink = () => { throw Object.assign(new Error('hard links are not supported on this volume'), { code: 'EPERM' }); };

test('R5-01 — (I5 nel ripiego senza link) icacls fallisce sul file finale: le chiavi non nascono, nessun avanzo né segreto', () => {
  const dati = cartellaDiProva('kali-b5r5-ripiego');
  const file = join(dati, 'chiavi-ricevute.env');
  const toccati = [];
  /* icacls vero simulato: riesce sul temporaneo, fallisce sul nome finale (come su un volume che non regge le ACL). */
  const proteggi = (p) => hrk.proteggiSoloUtente(p, { piattaforma: 'win32', utente: () => 'io', leggi: () => '',
    eseguiIcacls: (argomenti) => { toccati.push(argomenti[0]); if (argomenti[0] === file) throw new Error('icacls: access denied'); } });
  let errore = null;
  try { hrk.chiaviRicevuteDelServerSync(file, { proteggi, collega: senzaLink }); } catch (e) { errore = e; }
  assert.ok(toccati.includes(file), 'il ripiego prova a proteggere il file finale');
  assert.equal(errore?.code, 'KALI_CHIAVI_ROTTE');
  assert.equal(errore?.reason, 'chiavi-non-protette');
  assert.doesNotMatch(String(errore?.message), /PRIVATE|BEGIN|[A-Za-z0-9+/]{40,}/u, 'mai la chiave nel messaggio');
  assert.equal(existsSync(file), false, 'nessun file delle chiavi con l\'ACL della cartella');
  assert.deepEqual(readdirSync(dati), [], 'nessun temporaneo rimasto');
});

test('R5-02 — ripiego senza link con icacls che riesce: le chiavi nascono una volta e poi si rileggono uguali', () => {
  const dati = cartellaDiProva('kali-b5r5-ripiego-ok');
  const file = join(dati, 'chiavi-ricevute.env');
  const primo = hrk.chiaviRicevuteDelServerSync(file, { proteggi: () => true, collega: senzaLink });
  assert.equal(primo.created, true);
  const testo = readFileSync(file, 'utf8');
  const secondo = hrk.chiaviRicevuteDelServerSync(file, { proteggi: () => true, collega: senzaLink });
  assert.equal(secondo.created, false);
  assert.equal(secondo.keypair.keyId, primo.keypair.keyId);
  assert.equal(readFileSync(file, 'utf8'), testo, 'mai riscritto');
  assert.deepEqual(readdirSync(dati), ['chiavi-ricevute.env']);
});

test('R5-03 — (mutante V9) ripiego senza link mentre un altro avvio ha appena scritto le sue chiavi: mai sovrascritte', () => {
  const dati = cartellaDiProva('kali-b5r5-ripiego-corsa');
  const file = join(dati, 'chiavi-ricevute.env');
  const altro = join(cartellaDiProva('kali-b5r5-altro'), 'chiavi.env');
  const suo = hrk.chiaviRicevuteDelServerSync(altro);
  const testoSuo = readFileSync(altro, 'utf8');
  const arrivaPrima = () => { writeFileSync(file, testoSuo, { flag: 'wx' }); senzaLink(); };
  const mio = hrk.chiaviRicevuteDelServerSync(file, { proteggi: () => true, collega: arrivaPrima });
  assert.equal(mio.created, false);
  assert.equal(mio.keypair.keyId, suo.keypair.keyId, 'tutti usano la coppia che c\'è sul disco');
  assert.equal(readFileSync(file, 'utf8'), testoSuo);
  assert.deepEqual(readdirSync(dati), ['chiavi-ricevute.env']);
});
