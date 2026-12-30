/*
 * ⛔ Cura 0.2.9 (giudice, 19/12/2026 notte) — un comando in sottofondo che finisce mentre l'agente lavora entrava nel banner della coda e
 *   nella nota della chat com'era, coi segreti («curl -H "Authorization: Bearer sk-…" … &: riuscito»). `descriviUscitaSfondo` ora copre il
 *   comando con la maschera della riga dell'attrezzo del PC (`oscuraPerStruttura` sul campo del comando, forme-di-segreto.mjs); il
 *   modello legge il vero dal server.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { descriviUscitaSfondo, descriviVoceDiCoda, normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';

const SEGRETI = [
  ['curl -H "Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz0123" https://x.example &', 'sk-abcdefghijklmnopqrstuvwxyz0123'],
  ['mysql -u root --password hunter2secret db', 'hunter2secret'],
  ['AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY aws s3 ls', 'wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY'],
  ['curl "https://api.example.com/v1?token=abcd1234efgh5678ijkl"', 'abcd1234efgh5678ijkl'],
  ['git clone https://user:Sup3rS3cretPass@host.example/repo.git', 'Sup3rS3cretPass'],
  ['echo {"password":"hun', 'hun'],
  // giro 2 (revisore): il segreto sulla seconda riga, così una maschera che copre solo la prima riga muore
  ['cd x\ncurl -H "Authorization: Bearer sk-zyxwvutsrqponmlkjihgfedcba9876" https://y.example &', 'sk-zyxwvutsrqponmlkjihgfedcba9876'],
];

test('SFM-PC-01: the background exit never shows a secret of the command (title, row, queue banner, stopped-by-you note)', () => {
  for (const [comando, segreto] of SEGRETI) {
    for (const fatti of [{ comando, esito: 'riuscito', codice: 0 }, { comando, esito: 'terminato', fermatoDallaPersona: true }]) {
      const u = descriviUscitaSfondo(fatti);
      assert.doesNotMatch(u.titolo, new RegExp(segreto.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'), comando);
      assert.ok(!u.riga.includes(segreto), comando);
      assert.ok(u.titolo.includes('[redacted]'), comando);
    }
    const [voce] = normalizzaStatoCoda({ voci: [{ id: 'a', testo: `The background command \`${comando}\` completed.`, origine: 'sfondo', toolCallId: 'c', sfondo: { comando, esito: 'riuscito', codice: 0 } }] }).voci;
    assert.ok(!descriviVoceDiCoda(voce).testo.includes(segreto), comando);
    assert.ok(descriviVoceDiCoda(voce).testo.includes('[redacted]'), comando);
  }
});

test('SFM-PC-02: a harmless command is shown unchanged', () => {
  assert.equal(descriviUscitaSfondo({ comando: 'npm test', esito: 'riuscito', codice: 0 }).titolo, 'npm test');
  assert.equal(descriviUscitaSfondo({ comando: '  ls -la | grep x > out.txt ', esito: 'riuscito', codice: 0 }).titolo, 'ls -la | grep x > out.txt');
});
