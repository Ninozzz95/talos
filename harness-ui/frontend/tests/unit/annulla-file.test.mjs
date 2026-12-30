import test from 'node:test';
import assert from 'node:assert/strict';
import * as ui from '../../src/components/annulla-file.js';
import { creaAnnullaFile, diffPerFile,esitoDetto, includibile, motivoDelSaltato, pianoDalMessaggio } from '../../src/components/annulla-file.js';
import { TESTI } from '../../src/i18n/testi/index.js';

/*
 * 18/10/2026 — R5.11 «Annulla le modifiche ai file», le due parti pure della finestra: quale punto vale per un messaggio della
 * persona, e il diff diviso file per file.
 */
test('ANN-UI-01 il punto di un messaggio è il primo nato a quel turno o dopo (sequenza del RunStarted)', () => {
  const punti = [{ turno: 3, seqAvvio: 40, annullabile: true }, { turno: 1, seqAvvio: 5, annullabile: true }, { turno: 5, seqAvvio: 90, annullabile: false }];
  assert.equal(pianoDalMessaggio(punti, 5).turno, 1, 'il messaggio stesso');
  assert.equal(pianoDalMessaggio(punti, 6).turno, 3, 'un messaggio senza scritture: il primo dopo');
  assert.equal(pianoDalMessaggio(punti, 41).turno, 5, 'anche un punto non annullabile si sceglie: la finestra dice perché');
  assert.equal(pianoDalMessaggio(punti, 91), null, 'dopo l\'ultimo punto TALOS non ha scritto niente');
});

test('ANN-UI-02 al contrario: punti senza sequenza (nati prima di questa versione) e argomenti storti non valgono', () => {
  assert.equal(pianoDalMessaggio([{ turno: 1, annullabile: true }], 1), null);
  assert.equal(pianoDalMessaggio(null, 1), null);
  assert.equal(pianoDalMessaggio([{ turno: 1, seqAvvio: 3 }], Number.NaN), null);
});

test('ANN-UI-03 il diff di più file si divide per percorso: modificato, nuovo, cancellato, con spazi e lettere accentate', () => {
  const testo = [
    'diff --git a/src/a.txt b/src/a.txt', 'index 1..2 100644', '--- a/src/a.txt', '+++ b/src/a.txt', '@@ -1 +1 @@', '-uno', '+due',
    'diff --git a/nuovo file.txt b/nuovo file.txt', 'new file mode 100644', '--- /dev/null', '+++ b/nuovo file.txt\t', '@@ -0,0 +1 @@', '+ciao',
    'diff --git a/città.md b/città.md', 'deleted file mode 100644', '--- a/città.md', '+++ /dev/null', '@@ -1 +0,0 @@', '-via',
    '',
  ].join('\n');
  const d = diffPerFile(testo);
  assert.deepEqual([...d.keys()], ['src/a.txt', 'nuovo file.txt', 'città.md']);
  assert.match(d.get('src/a.txt'), /-uno\n\+due/);
  assert.doesNotMatch(d.get('src/a.txt'), /ciao/, 'ogni pezzo ha solo il suo file');
  assert.equal(diffPerFile('').size, 0);
});

/* 22/12/2026, cura 0.2.10: un annullo che non si può fare si dice, e un file senza copia non si offre da includere */
test('ANN-UI-04 un file che non era nella copia: motivo suo e niente casella «includi»; gli altri come prima', () => {
  assert.equal(includibile({ motivo: 'non-nella-foto' }), false);
  assert.equal(includibile({ motivo: 'persona' }), true);
  assert.equal(includibile({ motivo: 'non-di-talos' }), true);
  const detti = ['persona', 'non-di-talos', 'non-nella-foto'].map((motivo) => motivoDelSaltato({ motivo }));
  assert.equal(new Set(detti).size, 3, 'tre motivi, tre frasi');
  assert.equal(detti.every((d) => d && !d.startsWith('annulla.')), true, 'frasi, non chiavi');
});

test('ANN-UI-05 l\'esito nomina i file rimasti com\'erano; oltre cinque dice quanti altri', () => {
  const pulito = esitoDetto({ ripristinati: ['a'] });
  const detto = esitoDetto({ ripristinati: ['a'], nonTolti: ['chiuso.txt'], senzaCopia: ['1', '2', '3', '4', '5', '6', '7'] });
  assert.equal(detto.startsWith(pulito), true);
  assert.match(detto, /chiuso\.txt/);
  assert.match(detto, /1, 2, 3, 4, 5 \(\+2\)/);
  assert.doesNotMatch(pulito, /undefined|\. /);
});

test('ANN-UI-06 «Rifai» rifiutato dal server (ok:false) è un guasto detto, mai «Rifatto»', async () => {
  const toast = [];
  const pagina = (r) => creaAnnullaFile({ api: { rifai: async () => r }, toast: (...x) => toast.push(x), document: {} });
  await pagina({ ok: false, motivo: 'copia-di-sicurezza-fallita' }).rifai();
  await pagina({ ok: true, rifatti: ['a.txt'], saltati: [] }).rifai();
  assert.equal(toast.length, 2);
  assert.equal(toast[0][2]?.tono, 'guasto');
  assert.notEqual(toast[0][0], toast[1][0], 'il titolo del guasto non è quello di «Rifatto»');
  assert.notEqual(toast[1][2]?.tono, 'guasto');
});

test('ANN-UI-08 un file che git non ha rimesso si nomina insieme a quelli non tolti', () => {
  const detto = esitoDetto({ ripristinati: ['a'], nonTolti: ['chiuso.txt'], nonRimessi: ['fermo.txt'] });
  assert.match(detto, /chiuso\.txt, fermo\.txt/);
  assert.equal(esitoDetto({ ripristinati: ['a'], nonTolti: [], nonRimessi: [] }), esitoDetto({ ripristinati: ['a'] }));
});

test('ANN-UI-09 (B1, B4) senza nemmeno un file rimesso: niente «Rifai», un titolo che non dice «Annullate», e i file rimasti per nome', () => {
  const fatto = ui.avvisoDellAnnullo({ ripristinati: ['a.txt'], saltati: [] });
  const niente = ui.avvisoDellAnnullo({ ripristinati: [], saltati: ['mio.txt', 'copia.txt'], senzaCopia: ['copia.txt'], nonTolti: [], nonRimessi: [] });
  assert.deepEqual([fatto.rifai, niente.rifai], [true, false]);
  assert.notEqual(niente.titolo, fatto.titolo);
  assert.match(niente.corpo, /mio\.txt/);
  assert.equal(niente.corpo.split('copia.txt').length, 2, 'un file si nomina una volta sola');
  for (const x of [fatto.titolo, fatto.corpo, niente.titolo, niente.corpo]) assert.doesNotMatch(x, /annulla\.|undefined/);
  assert.equal(ui.avvisoDellAnnullo({}).rifai, false);
});

test('ANN-UI-10 un\'altra conversazione e un annullo interrotto hanno il motivo loro, e si possono includere', () => {
  const voci = ['persona', 'non-di-talos', 'non-nella-foto', 'altra-chat', 'interrotto'].map((motivo) => ({ percorso: 'a', motivo }));
  const detti = voci.map(motivoDelSaltato);
  assert.equal(new Set(detti).size, 5, 'cinque motivi, cinque frasi');
  assert.equal(detti.every((d) => d && !d.startsWith('annulla.')), true, 'frasi, non chiavi');
  assert.deepEqual(voci.map(includibile), [true, true, false, true, true]);
});

test('ANN-UI-12 un file bloccato e uno di un altro archivio: motivo loro, niente «includi», e l\'esito li nomina una volta sola', () => {
  const voci = ['non-di-talos', 'non-nella-foto', 'bloccato', 'altro-archivio'].map((motivo) => ({ percorso: 'a', motivo }));
  assert.equal(new Set(voci.map(motivoDelSaltato)).size, 4, 'quattro motivi, quattro frasi');
  assert.deepEqual(voci.map(includibile), [true, false, false, false]);
  const lasciati = { saltati: ['mio.txt', 'chiuso.xlsx', 'sub/x.txt'], bloccati: ['chiuso.xlsx'], altroArchivio: ['sub/x.txt'] };
  for (const r of [{ ripristinati: ['a.txt'], ...lasciati }, { ripristinati: [], ...lasciati }]) {
    const { corpo } = ui.avvisoDellAnnullo(r);
    for (const nome of ['chiuso.xlsx', 'sub/x.txt']) assert.equal(corpo.split(nome).length, 2, `${nome}: ${corpo}`);
    assert.doesNotMatch(corpo, /annulla\.|undefined|\{/);
  }
  const [uno, due] = [['a.xlsx'], ['a.xlsx', 'b.xlsx']].map((bloccati) => ui.avvisoDellAnnullo({ saltati: bloccati, bloccati }).corpo);
  assert.notEqual(uno.replace('a.xlsx', ''), due.replace('a.xlsx, b.xlsx', ''), 'singolare e plurale');
});

test('ANN-UI-11 senza un punto: se l\'elenco vecchio non si leggeva lo si dice, invece di «TALOS non ha cambiato file»', async () => {
  const toast = [];
  const apri = (r) => creaAnnullaFile({ api: { punti: async () => r }, toast: (...x) => toast.push(x), document: {} }).apri({ sequenza: 3 });
  await apri({ ok: true, punti: [] });
  await apri({ ok: true, punti: [], daParte: true });
  const testi = Object.values(TESTI).map((l) => [l['annulla.noPoint'], l['annulla.noPointSetAside']]);
  assert.ok(testi.some(([niente, daParte]) => toast[0][1] === niente && toast[1][1] === daParte && niente !== daParte), JSON.stringify(toast));
});

test('ANN-UI-13 un file che non si legge: il motivo dice tutte e due le cause, in italiano e in inglese, e a mano non si include', () => {
  const voci = ['non-di-talos', 'bloccato', 'illeggibile'].map((motivo) => ({ percorso: 'a', motivo }));
  assert.equal(new Set(voci.map(motivoDelSaltato)).size, 3, 'tre motivi, tre frasi');
  assert.deepEqual(voci.map(includibile), [true, false, false]);
  for (const k of ['reason.locked', 'reason.unreadable', 'done.lockedOne', 'done.lockedMany']) {
    assert.match(TESTI.it[`annulla.${k}`], /in un altro programma o senza permesso di lettura/, k);
    assert.match(TESTI.en[`annulla.${k}`], /in another program or no permission to read/, k);
  }
});

test('ANN-UI-14 «Rifai» che lascia indietro dei file: non dice «Rifatto», li nomina una volta sola e si può riprovare', async () => {
  const toast = [];
  const rifai = (r) => creaAnnullaFile({ api: { rifai: async () => r }, toast: (...x) => toast.push(x), document: {} }).rifai();
  await rifai({ ok: true, rifatti: ['a.txt'], saltati: ['mio.txt', 'chiuso.xlsx'], bloccati: ['chiuso.xlsx'], nonTolti: [], nonRimessi: [] });
  await rifai({ ok: true, rifatti: ['chiuso.xlsx'], saltati: ['mio.txt'], bloccati: [], nonTolti: [], nonRimessi: [] });
  const [[titolo, corpo, opzioni], finito] = toast;
  assert.ok(['it', 'en'].some((l) => titolo === TESTI[l]['annulla.redone.unfinished'] && finito[0] === TESTI[l]['annulla.redone.title']), `${titolo} / ${finito[0]}`);
  for (const nome of ['chiuso.xlsx', 'mio.txt']) assert.equal(corpo.split(nome).length, 2, corpo);
  assert.doesNotMatch(corpo, /annulla\.|undefined|\{/);
  const dentro = (x) => (x && typeof x === 'object' ? Object.values(x).flatMap(dentro) : [x]);
  assert.ok(dentro(opzioni).some((x) => typeof x === 'function'), 'c\'è come riprovare');
  assert.ok(!dentro(opzioni).includes('guasto'));
  assert.equal(finito[2], undefined, 'finito: niente da riprovare');
});

test('ANN-UI-07 ogni frase nuova c\'è in italiano e in inglese, diversa', () => {
  for (const k of ['reason.unreadable', 'redone.unfinished', 'redone.missing', 'reason.otherChat', 'reason.interrupted', 'done.nothingTitle', 'done.left', 'reason.notInPhoto','reason.copiaFallita', 'reason.giaRifatto', 'reason.nonRimessi', 'done.failedPaths', 'done.noCopy', 'noPointSetAside']) {
    const [it, en] = ['it', 'en'].map((l) => TESTI[l][`annulla.${k}`]);
    assert.ok(it && en && it !== en, k);
  }
});
