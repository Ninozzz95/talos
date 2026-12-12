import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { MemoryStoreError, aggiornaMemoria, cercaMemorie, creaMemoria, elencaMemorie, eliminaMemoria, leggiMemoria, trovaMemoriaPerTitolo } from '../src/memory-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaVera() {
  return mkdtempSync(join(tmpdir(), 'talos-memory-store-'));
}

test('⭐⭐⭐ creaMemoria + leggiMemoria: torna un id (a differenza di mobile — vedi la doc), genere default "preference"', async () => {
  const cartella = cartellaVera();
  try {
    const { voce, duplicato } = await creaMemoria({ cartella, title: 'Preferenze risposta', content: 'Risposte brevi' });
    assert.equal(duplicato, false);
    assert.equal(voce.titolo, 'Preferenze risposta');
    assert.equal(voce.contenuto, 'Risposte brevi');
    assert.equal(voce.genere, 'preference');
    assert.ok(voce.id);
    const riletta = await leggiMemoria({ cartella, id: voce.id });
    assert.deepEqual(riletta, voce);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐ creaMemoria: kind esplicito', async () => {
  const cartella = cartellaVera();
  try {
    const { voce } = await creaMemoria({ cartella, title: 'x', content: 'y', kind: 'policy_note' });
    assert.equal(voce.genere, 'policy_note');
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐⭐⭐⭐ creaMemoria: DEDUPLICA per titolo — una seconda chiamata con lo STESSO titolo (case/spazi diversi) torna la voce ESISTENTE, mai una seconda scrittura', async () => {
  const cartella = cartellaVera();
  try {
    const prima = await creaMemoria({ cartella, title: 'Preferenze risposta', content: 'Risposte brevi' });
    assert.equal(prima.duplicato, false);
    const seconda = await creaMemoria({ cartella, title: '  PREFERENZE RISPOSTA  ', content: 'testo diverso, ignorato' });
    assert.equal(seconda.duplicato, true);
    assert.equal(seconda.voce.id, prima.voce.id);
    assert.equal(seconda.voce.contenuto, 'Risposte brevi', 'il contenuto della chiamata duplicata NON sostituisce quello esistente');
    const elenco = await elencaMemorie({ cartella });
    assert.equal(elenco.length, 1, 'una sola voce sul disco, mai due');
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐ trovaMemoriaPerTitolo: case/spazi-insensitive, null se non trovata', async () => {
  const cartella = cartellaVera();
  try {
    await creaMemoria({ cartella, title: 'Preferenze risposta', content: 'x' });
    assert.ok(await trovaMemoriaPerTitolo({ cartella, title: 'preferenze RISPOSTA' }));
    assert.equal(await trovaMemoriaPerTitolo({ cartella, title: 'mai scritta' }), null);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔ leggiMemoria: un id inesistente torna null, mai un\'eccezione', async () => {
  const cartella = cartellaVera();
  try {
    assert.equal(await leggiMemoria({ cartella, id: 'mai-esistita' }), null);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔ elencaMemorie: cartella assente (primo avvio) torna [], mai un errore', async () => {
  const radice = cartellaVera();
  try {
    assert.deepEqual(await elencaMemorie({ cartella: join(radice, 'non-esiste') }), []);
  } finally {
    rimuoviCartellaDiProva(radice);
  }
});

test('⛔⛔ AL CONTRARIO — elencaMemorie: un file .json corrotto non nasconde le altre memorie', async () => {
  const cartella = cartellaVera();
  try {
    await creaMemoria({ cartella, title: 'Buona', content: 'x' });
    mkdirSync(cartella, { recursive: true });
    writeFileSync(join(cartella, 'corrotta.json'), '{ non e\' json valido');
    const elenco = await elencaMemorie({ cartella });
    assert.equal(elenco.length, 1);
    assert.equal(elenco[0].titolo, 'Buona');
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

for (const [campo, valoreCorto, valoreLungo, tetto] of [
  ['title', '', 'x'.repeat(81), 80],
  ['content', '', 'x'.repeat(601), 600],
]) {
  test(`⛔⛔ AL CONTRARIO — creaMemoria: ${campo} vuoto o oltre ${tetto} caratteri è MEMORY_INVALID, mai una scrittura parziale`, async () => {
    const cartella = cartellaVera();
    try {
      const base = { cartella, title: 'ok', content: 'ok' };
      await assert.rejects(() => creaMemoria({ ...base, [campo]: valoreCorto }), (errore) => {
        assert.ok(errore instanceof MemoryStoreError);
        assert.equal(errore.code, 'MEMORY_INVALID');
        return true;
      });
      await assert.rejects(() => creaMemoria({ ...base, [campo]: valoreLungo }), (errore) => {
        assert.equal(errore.code, 'MEMORY_INVALID');
        return true;
      });
      assert.deepEqual(await elencaMemorie({ cartella }), []);
    } finally {
      rimuoviCartellaDiProva(cartella);
    }
  });
}

test('⛔⛔ AL CONTRARIO — creaMemoria: kind fuori dal vocabolario è MEMORY_INVALID', async () => {
  const cartella = cartellaVera();
  try {
    await assert.rejects(() => creaMemoria({ cartella, title: 'x', content: 'y', kind: 'rejected' }), (errore) => {
      // ⛔ 'rejected' esiste nello schema mobile ma NON è nel vocabolario dei 4 kind esposti dal tool (KINDS) — deliberatamente fuori anche qui.
      assert.equal(errore.code, 'MEMORY_INVALID');
      return true;
    });
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐⭐ aggiornaMemoria: solo i campi mandati cambiano', async () => {
  const cartella = cartellaVera();
  try {
    const { voce: creata } = await creaMemoria({ cartella, title: 'Vecchio', content: 'vecchio contenuto', kind: 'preference' });
    const aggiornata = await aggiornaMemoria({ cartella, id: creata.id, content: 'nuovo contenuto' });
    assert.equal(aggiornata.titolo, 'Vecchio', 'title non mandato: resta quello di prima');
    assert.equal(aggiornata.contenuto, 'nuovo contenuto');
    assert.equal(aggiornata.genere, 'preference', 'kind non mandato: resta quello di prima');
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔⛔ AL CONTRARIO — aggiornaMemoria: un id inesistente è MEMORY_NOT_FOUND, mai una memoria creata al volo', async () => {
  const cartella = cartellaVera();
  try {
    await assert.rejects(() => aggiornaMemoria({ cartella, id: 'mai-esistita', title: 'x' }), (errore) => {
      assert.ok(errore instanceof MemoryStoreError);
      assert.equal(errore.code, 'MEMORY_NOT_FOUND');
      return true;
    });
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐ eliminaMemoria: la memoria sparisce davvero dal disco (cancellazione VERA, non un cambio di stato)', async () => {
  const cartella = cartellaVera();
  try {
    const { voce: creata } = await creaMemoria({ cartella, title: 'x', content: 'y' });
    await eliminaMemoria({ cartella, id: creata.id });
    assert.equal(await leggiMemoria({ cartella, id: creata.id }), null);
    assert.deepEqual(await elencaMemorie({ cartella }), []);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔ AL CONTRARIO — eliminaMemoria: un id già assente non lancia, è idempotente', async () => {
  const cartella = cartellaVera();
  try {
    await eliminaMemoria({ cartella, id: 'mai-esistita' }); // non deve lanciare
    assert.deepEqual(await elencaMemorie({ cartella }), []);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⭐⭐⭐ cercaMemorie: sottostringa case-insensitive su titolo O contenuto, pura', () => {
  const memorie = [
    { id: 'mem-1', titolo: 'Preferenze risposta', contenuto: 'Risposte brevi' },
    { id: 'mem-2', titolo: 'Lingua', contenuto: 'Sempre in italiano' },
  ];
  assert.deepEqual(cercaMemorie(memorie, { query: 'RISPOSTA' }).memorie.map((m) => m.id), ['mem-1']);
  assert.deepEqual(cercaMemorie(memorie, { query: 'italiano' }).memorie.map((m) => m.id), ['mem-2'], 'trova anche nel contenuto, non solo nel titolo');
  assert.deepEqual(cercaMemorie(memorie, { query: 'niente di simile' }).memorie, []);
});

test('⭐⭐ cercaMemorie: limit tronca i risultati, ma totale resta il conteggio VERO', () => {
  const memorie = Array.from({ length: 10 }, (_, i) => ({ id: `mem-${i}`, titolo: `nota ${i}`, contenuto: 'x' }));
  const esito = cercaMemorie(memorie, { query: 'nota', limit: 3 });
  assert.equal(esito.memorie.length, 3);
  assert.equal(esito.totale, 10);
});

/*
 * ⛔ 27/09/2026, decisione owner (`decisioni-owner-capacita-sezioni-27-09`): qui c'era «una query vuota torna zero risultati,
 *   mai l'intero elenco». Nella sessione 56066b64 quella regola, insieme alla ricerca per frase intera, ha lasciato il modello
 *   senza nessuna strada per rispondere a «che memorie ho?» (5 memorie nel negozio, due ricerche vuote). La regola nuova è
 *   quella di Hermes (`session_search` senza query = sfoglia) e dell'attrezzo memoria di Claude (`view /memories`): vuota o «*»
 *   vuol dire TUTTE, e lo dice (`tutte: true`).
 */
test('⭐ cercaMemorie: una query vuota, assente o «*» torna TUTTE le memorie, e lo dice', () => {
  const memorie = [{ id: 'mem-1', titolo: 'x', contenuto: 'y' }, { id: 'mem-2', titolo: 'z', contenuto: 'w' }];
  for (const argomenti of [{ query: '' }, {}, { query: '*' }, { query: '  ' }]) {
    const esito = cercaMemorie(memorie, argomenti);
    assert.deepEqual(esito.memorie.map((m) => m.id), ['mem-1', 'mem-2'], JSON.stringify(argomenti));
    assert.equal(esito.tutte, true);
  }
});

test('⛔ AL CONTRARIO — cercaMemorie: parole che non ci sono tornano zero, e non è «tutte»', () => {
  const esito = cercaMemorie([{ id: 'mem-1', titolo: 'x', contenuto: 'y' }], { query: 'memorie salvate dall’utente' });
  assert.deepEqual(esito.memorie, []);
  assert.equal(esito.tutte, false);
});

/*
 * LAB-T14 (pacchetto LAB v4: «memory_search non è letterale: query multi-token con token verbatim presenti → 0 match»). Era la
 * ricerca della FRASE intera; dal 27/09 (decisione owner, memoria «come Hermes») la ricerca è per PAROLE (`ricerca-per-parole.mjs`)
 * e lo schema lo dice al modello («Every word counts on its own»). Qui lo scenario del ticket, con identificatori veri del
 * laboratorio: più parole presenti ma non attaccate, in qualunque ordine, e chi le ha TUTTE viene prima di chi ne ha una.
 */
test('T14-01 — più parole presenti ma separate, in qualunque ordine, trovano la memoria', () => {
  // la memoria sbagliata PRIMA: senza l'ordine per punteggio vincerebbe lei
  const memorie = [
    { id: 'm-altra', titolo: 'Appunto', contenuto: 'Qui c\'è solo la parola token.' },
    { id: 'm-giusta', titolo: 'Prova del laboratorio', contenuto: 'Il file contiene TOKEN_OK_V4 e, più avanti, la riga LINEA_APPEND_V4.' },
  ];
  for (const query of ['TOKEN_OK_V4 LINEA_APPEND_V4', 'LINEA_APPEND_V4 TOKEN_OK_V4', 'linea_append_v4']) {
    const esito = cercaMemorie(memorie, { query });
    assert.equal(esito.memorie[0]?.id, 'm-giusta', `«${query}»: la memoria che contiene le parole viene per prima`);
  }
});

test('T14-02 — AL CONTRARIO: parole che non ci sono non trovano niente, anche se la query è lunga', () => {
  const memorie = [{ id: 'm-1', titolo: 'Prova', contenuto: 'TOKEN_OK_V4' }];
  assert.deepEqual(cercaMemorie(memorie, { query: 'ASSENTE_UNO ASSENTE_DUE' }).memorie, []);
});

test('⛔ creaMemoria e aggiornaMemoria: una chiave nel titolo o nel contenuto non arriva mai in chiaro sul disco (finta)', async () => {
  const cartella = cartellaVera();
  const chiaveFinta = `sk-ant-api03-${'Z9'.repeat(30)}`;
  const githubFinto = `ghp_${'a1B2'.repeat(9)}`;
  try {
    const { voce } = await creaMemoria({ cartella, title: `chiave ${githubFinto}`, content: `la mia chiave è ${chiaveFinta}` });
    assert.ok(!voce.titolo.includes(githubFinto), voce.titolo);
    assert.ok(!voce.contenuto.includes(chiaveFinta), voce.contenuto);
    assert.match(voce.contenuto, /\[redacted\]/u);
    const riletta = await leggiMemoria({ cartella, id: voce.id });
    assert.ok(!JSON.stringify(riletta).includes(chiaveFinta));
    const aggiornata = await aggiornaMemoria({ cartella, id: voce.id, title: `nuova ${chiaveFinta}`, content: `token ${githubFinto}` });
    assert.ok(!JSON.stringify(aggiornata).includes(chiaveFinta));
    assert.ok(!JSON.stringify(aggiornata).includes(githubFinto));
    assert.ok(!JSON.stringify(await leggiMemoria({ cartella, id: voce.id })).includes(githubFinto));
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

/* Revisione avversaria dell'eb43a9623 (BASSO): la maschera dei segreti riscriveva la prosa di una memoria («the secret: always run tests
   first» diventava «the secret: [redacted] run tests first»). In una memoria il valore dopo un nome di segreto si oscura solo se HA la
   forma di un segreto: senza spazi, almeno 8 caratteri, non una parola comune (come Hermes `agent/redact.py:445-457`). Le forme delle
   chiavi vere (sk-ant, ghp_, Bearer con 20+ caratteri) si oscurano sempre. */
test('⛔ memoria: la prosa con un nome di segreto resta com\'è; un valore che ha la forma di un segreto si oscura (finti)', async () => {
  const cartella = cartellaVera();
  try {
    for (const prosa of ['the secret: always run tests first', 'Use token: Bearer flow', 'Prefers DB_PASSWORD=env var', 'password: environment variable only', 'Use token: v2 flow', 'the secret: "keep the main branch green"']) {
      const { voce } = await creaMemoria({ cartella, title: prosa.slice(0, 30), content: prosa });
      assert.equal(voce.contenuto, prosa);
      assert.equal(voce.titolo, prosa.slice(0, 30));
    }
    for (const [segreto, valore] of [['DB_PASSWORD=Hunter2Hunter2', 'Hunter2Hunter2'], ['api_key: 9f8e7d6c5b4a3210', '9f8e7d6c5b4a3210'], ['token = abc123def456ghi', 'abc123def456ghi']]) {
      const { voce } = await creaMemoria({ cartella, title: `t ${valore.slice(0, 4)}`, content: `remember ${segreto} please` });
      assert.ok(!voce.contenuto.includes(valore), voce.contenuto);
      assert.match(voce.contenuto, /\[redacted\]/u);
    }
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('⛔ memoria: due titoli che differiscono solo nella chiave oscurata restano due memorie, non un duplicato (finti)', async () => {
  const cartella = cartellaVera();
  const prima = `ghp_${'a1B2'.repeat(9)}`;
  const seconda = `ghp_${'c3D4'.repeat(9)}`;
  try {
    const uno = await creaMemoria({ cartella, title: `deploy key ${prima}`, content: 'first' });
    const due = await creaMemoria({ cartella, title: `deploy key ${seconda}`, content: 'second' });
    assert.equal(due.duplicato, false);
    assert.notEqual(due.voce.id, uno.voce.id);
    assert.equal((await elencaMemorie({ cartella })).length, 2);
    const ripetuta = await creaMemoria({ cartella, title: 'Plain title', content: 'a' });
    assert.equal((await creaMemoria({ cartella, title: 'plain title', content: 'b' })).voce.id, ripetuta.voce.id, 'un titolo senza segreti si deduplica come prima');
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

/* Revisione avversaria del 6dbb34337 (MEDIO, R8): in una memoria una frase segreta fra virgolette, con gli spazi, restava in chiaro
   («password: "correct horse battery staple"»): la forma del segreto chiedeva un valore senza spazi. Ora un valore fra virgolette di
   almeno 8 caratteri si oscura anche con gli spazi quando il nome è una password (password, passwd, passphrase, pwd) o un nome composto
   (`DB_PASSWORD`, `api_key`). La prosa senza virgolette, e una frase fra virgolette dopo un `secret` o un `token` nudi, restano. */
test('⛔ memoria R8: una frase segreta fra virgolette, con gli spazi, si oscura; la prosa resta (finti)', async () => {
  const cartella = cartellaVera();
  try {
    for (const [testo, valore] of [['password: "correct horse battery staple"', 'correct horse'], ["DB_PASSWORD='my long pass phrase 2024'", 'my long pass'],
      ['api_key="abc def ghi jkl"', 'abc def'], ['{"password": "Tr0ub4dor&3 x"}', 'Tr0ub4dor']]) {
      const { voce } = await creaMemoria({ cartella, title: `r8 ${valore.slice(0, 6)}`, content: `remember ${testo} please` });
      assert.ok(!voce.contenuto.includes(valore), voce.contenuto);
      assert.match(voce.contenuto, /\[redacted\]/u);
    }
    for (const prosa of ['the secret: always run tests first', 'password: see the vault entry', 'Use token: Bearer flow', 'the secret: "keep the main branch green"', 'password: "short"']) {
      const { voce } = await creaMemoria({ cartella, title: `p ${prosa.slice(0, 20)}`, content: prosa });
      assert.equal(voce.contenuto, prosa);
    }
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});
