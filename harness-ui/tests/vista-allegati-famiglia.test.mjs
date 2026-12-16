/*
 * Riga 8, giro 3 (giudice v3320, punto 2): una madre e le sue figlie (fork o delegate) vedono lo STESSO file d archivio, ognuna dalla sua vista,
 * quindi il file ha più di due nomi (nlink 3 con due viste). `leggi` lo accetta SOLO se i collegamenti noti della famiglia, con lo stesso volume
 * e numero del file, sono esattamente nlink. Basta un collegamento non riconosciuto (nel progetto, ovunque) e `leggi` rifiuta.
 * Le voci noti si calcolano come le scrive `costruisciVista` (stessa numerazione dei nomi uguali), da `collegamentiNelleViste`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { identitaDellAllegato, stessoAllegato } from '../src/kernel/confine-allegati.mjs';
import { collegamentiNelleViste, costruisciVista } from '../src/vista-allegati.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const prepara = (t) => {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-famiglia-')));
  t.after(() => rimuoviCartellaDiProva(base));
  const archivio = join(base, 'allegati', 'a1', 'allegati');
  mkdirSync(archivio, { recursive: true });
  const file = join(archivio, 'nota.txt');
  writeFileSync(file, 'contenuto della nota');
  const viste = join(base, 'viste-allegati');
  for (const s of ['madre', 'figlia', 'figlia2']) mkdirSync(join(viste, s), { recursive: true });
  const progetto = join(base, 'progetto');
  mkdirSync(progetto);
  return { base, file, viste, progetto, madre: join(viste, 'madre', 'nota.txt'), figlia: join(viste, 'figlia', 'nota.txt') };
};

test('FAMIGLIA-01 madre e figlia hanno la vista: nlink 3, le due voci note ⇒ `leggi` accetta (prima: rifiutava ogni nlink diverso da 1 e 2)', async (t) => {
  const b = prepara(t);
  linkSync(b.file, b.madre);
  linkSync(b.file, b.figlia);
  const id = await identitaDellAllegato(b.file, b.madre, async () => [b.figlia]);
  assert.ok(id, 'la famiglia intera è nota: si legge');
  assert.equal(await stessoAllegato(id), true, 'dopo la lettura è ancora lo stesso file, con la stessa famiglia');
});

test('FAMIGLIA-02 un collegamento ESTRANEO in più (nel progetto) ⇒ `leggi` rifiuta, anche con tutta la famiglia nota', async (t) => {
  const b = prepara(t);
  linkSync(b.file, b.madre);
  linkSync(b.file, b.figlia);
  linkSync(b.file, join(b.progetto, 'copia.txt'));
  assert.equal(await identitaDellAllegato(b.file, b.madre, async () => [b.figlia]), null, 'nlink 4, noti 3: rifiuta');
  assert.equal(await identitaDellAllegato(b.file, b.madre), null, 'senza la famiglia: rifiuta');
});

test('FAMIGLIA-03 mai contato due volte, mai alla cieca: la stessa voce ripetuta, una voce che non è lo stesso file, la famiglia senza la propria vista', async (t) => {
  const b = prepara(t);
  linkSync(b.file, b.madre);
  linkSync(b.file, join(b.progetto, 'copia.txt'));
  assert.equal(await identitaDellAllegato(b.file, b.madre, async () => [b.madre, b.madre.toUpperCase()]), null, 'la stessa voce due volte conta una');
  writeFileSync(b.figlia, 'contenuto della nota');
  assert.equal(await identitaDellAllegato(b.file, b.madre, async () => [b.figlia]), null, 'un file uguale ma non lo stesso non conta');
  assert.equal(await identitaDellAllegato(b.file, b.madre, async () => [b.file]), null, 'il file d archivio non conta come suo collegamento');
  assert.equal(await identitaDellAllegato(b.file, b.madre, async () => { throw new Error('ospite rotto'); }), null, 'una famiglia illeggibile: rifiuta');
});

test('FAMIGLIA-04 dopo la lettura un collegamento estraneo in più ⇒ `stessoAllegato` dice no', async (t) => {
  const b = prepara(t);
  linkSync(b.file, b.madre);
  linkSync(b.file, b.figlia);
  const id = await identitaDellAllegato(b.file, b.madre, async () => [b.figlia]);
  assert.ok(id);
  linkSync(b.file, join(b.progetto, 'dopo.txt'));
  assert.equal(await stessoAllegato(id), false);
});

test('FAMIGLIA-05 `collegamentiNelleViste` dà le voci che `costruisciVista` scrive davvero (nomi uguali numerati), solo nelle viste che hanno l allegato', async (t) => {
  const b = prepara(t);
  const altro = join(b.base, 'allegati', 'a2', 'allegati');
  mkdirSync(altro, { recursive: true });
  const omonimo = join(altro, 'nota.txt');
  writeFileSync(omonimo, 'altra nota');
  const A1 = { allegatoId: 'a1', nome: 'nota.txt', percorso: b.file };
  const A2 = { allegatoId: 'a2', nome: 'nota.txt', percorso: omonimo };
  /* il più recente tiene il nome pulito: nella madre a1 è il più vecchio e diventa «nota (2).txt» */
  const viste = [{ sessionId: 'madre', allegati: [A1, A2] }, { sessionId: 'figlia', allegati: [A1] }, { sessionId: 'figlia2', allegati: [A2] }, { sessionId: '..', allegati: [A1] }];
  const noti = collegamentiNelleViste({ radiceViste: b.viste, allegatoId: 'a1', viste });
  for (const v of viste.slice(0, 3)) await costruisciVista({ radiceViste: b.viste, sessionId: v.sessionId, allegati: v.allegati });
  assert.equal(noti.length, 2, 'madre e figlia; figlia2 non ha a1; `..` non è una chat');
  assert.equal(noti[0], join(b.viste, 'madre', 'nota (2).txt'), 'la voce numerata, come la scrive la vista');
  const id = await identitaDellAllegato(b.file, noti[0], async () => noti.slice(1));
  assert.ok(id, 'le voci calcolate sono proprio i collegamenti fatti dalla vista: nlink 3 accettato');
});
