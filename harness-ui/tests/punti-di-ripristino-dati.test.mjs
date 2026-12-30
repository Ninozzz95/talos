import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { scritturaRiuscita } from '../src/kernel/talosHarness.mjs';
import { MASSIMO_BYTE_PER_FILE, creaPuntiDiRipristino } from '../src/punti-di-ripristino.mjs';
import { esitoAnnullaPerIlDispositivo } from '../src/remoto/lista-bianca.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * 22/12/2026, cura 0.2.10 — annullare un turno non deve MAI far perdere un file della persona. Tre difetti trovati leggendo la 0.2.9:
 *   1. senza la foto di com'è adesso l'annullo andava avanti lo stesso, e «Rifai» non aveva niente da rimettere;
 *   2. una scrittura rifiutata o fallita entrava nel registro: il file della persona passava per scritto da TALOS e si riscriveva;
 *   4. un file che c'era ma non era nella foto (troppo grande, ignorato allora) passava per creato da TALOS e si cancellava.
 * Il git è quello vero, su cartelle temporanee, come nelle altre prove dei punti di ripristino.
 */
async function banco(opzioni = {}) {
  const radice = await mkdtemp(join(tmpdir(), 'talos-punti-dati-'));
  const progetto = join(radice, 'progetto');
  const dati = join(radice, 'dati');
  await mkdir(join(progetto, 'src'), { recursive: true });
  await writeFile(join(progetto, 'a.txt'), 'uno\n');
  await writeFile(join(progetto, 'src', 'b.txt'), 'bi\n');
  const avvisi = [];
  let t = Date.parse('2026-12-22T12:00:00Z');
  const punti = creaPuntiDiRipristino({ cartellaDelloStore: async () => dati, clock: () => (t += 1000), avvisa: (a) => avvisi.push(a), ...opzioni });
  /** Un attrezzo: prima, ciò che succede al file mentre lavora (`fai`), dopo col suo esito. */
  const attrezzo = async (turno, rel, fai, esito = {}) => {
    await punti.primaDiScrivere({ sessionId: 's1', turno, progetto, percorso: rel });
    await fai();
    await punti.dopoLaScrittura({ progetto, chiamante: 's1', ...esito });
  };
  const metti = (rel, contenuto) => writeFile(join(progetto, rel), contenuto);
  const scrive = (turno, rel, contenuto) => attrezzo(turno, rel, () => metti(rel, contenuto));
  const annulla = (turno, includi) => punti.ripristina({ sessionId: 's1', progetto, turno, ...(includi ? { includi } : {}) });
  const piano = async (turno) => {
    const p = await punti.anteprima({ sessionId: 's1', progetto, turno });
    assert.equal(p.ok, true, JSON.stringify(p));
    return { torna: p.ripristina.map((x) => x.percorso).sort(), resta: p.salta.map((x) => `${x.percorso}:${x.motivo}`).sort() };
  };
  return {
    radice, progetto, avvisi, punti, attrezzo, metti, scrive, annulla, piano,
    leggi: (rel) => readFile(join(progetto, rel), 'utf8'),
    via: async () => { await punti.fermo(); await rimuoviCartellaDiProvaAttesa(radice); },
  };
}
const manca = (percorso) => stat(percorso).then(() => false, (e) => e.code === 'ENOENT');

test('DATI-01 la foto di sicurezza non riesce: ok:false col motivo e NIENTE è toccato; tornata possibile, lo stesso annullo funziona', async () => {
  let quanti = 3;
  const b = await banco({ contaFileFn: async () => quanti });
  try {
    await b.scrive(1, 'a.txt', 'di talos\n');
    await b.scrive(1, 'nuovo.txt', 'creato\n');
    quanti = 60_000; // da qui la foto non si può più fare (troppi file)
    const r = await b.annulla(1);
    assert.equal(r.ok, false, 'senza foto non si annulla');
    assert.deepEqual([r.motivo, r.causa, r.turno], ['copia-di-sicurezza-fallita', 'troppi-file', 1]);
    assert.equal(await b.leggi('a.txt'), 'di talos\n');
    assert.equal(await b.leggi('nuovo.txt'), 'creato\n');
    assert.equal(b.avvisi.some((a) => a.motivo === 'copia-di-sicurezza-fallita'), true);
    assert.deepEqual(await b.punti.rifai({ sessionId: 's1', progetto: b.progetto }), { ok: false, motivo: 'niente-da-rifare' });
    quanti = 3;
    const poi = await b.annulla(1);
    assert.equal(poi.ok, true, 'il rifiuto non ha consumato il punto né il registro');
    assert.deepEqual([...poi.ripristinati].sort(), ['a.txt', 'nuovo.txt']);
    assert.equal(await b.leggi('a.txt'), 'uno\n');
    assert.equal(await manca(join(b.progetto, 'nuovo.txt')), true);
  } finally { await b.via(); }
});

test('DATI-02 una scrittura RIFIUTATA non prende per di TALOS ciò che la persona scrive intanto, né un file suo nuovo', async () => {
  const b = await banco();
  try {
    await b.attrezzo(1, 'a.txt', () => b.metti('a.txt', 'della persona\n'), { esito: 'REFUSED: the person said no.', fallita: true });
    await b.attrezzo(1, 'appunti.txt', () => b.metti('appunti.txt', 'miei\n'), { esito: 'REFUSED: the person said no.', fallita: true });
    assert.deepEqual(await b.piano(1), { torna: [], resta: ['a.txt:persona', 'appunti.txt:non-nella-foto'] });
    const r = await b.annulla(1, ['appunti.txt']);
    assert.deepEqual([r.ok, r.ripristinati, r.senzaCopia], [true, [], ['appunti.txt']], 'il file nuovo non si cancella nemmeno se nominato');
    assert.equal(await b.leggi('a.txt'), 'della persona\n');
    assert.equal(await b.leggi('appunti.txt'), 'miei\n');
  } finally { await b.via(); }
});

test('DATI-03 rifiutata e file INVARIATO: non è successo niente; ciò che cambia dopo non è di TALOS, e la scrittura riuscita dopo si annulla come sempre', async () => {
  const b = await banco();
  try {
    await b.attrezzo(1, 'a.txt', async () => {}, { esito: 'REFUSED: not allowed.', fallita: true });
    assert.deepEqual(await b.piano(1), { torna: [], resta: [] });
    await b.attrezzo(1, 'src/b.txt', async () => {}, { esito: 'REFUSED: not allowed.', fallita: true });
    await b.scrive(1, 'src/b.txt', 'di talos\n');
    await b.metti('a.txt', 'della persona, dopo\n');
    assert.deepEqual(await b.piano(1), { torna: ['src/b.txt'], resta: ['a.txt:non-di-talos'] });
    const r = await b.annulla(1);
    assert.deepEqual(r.ripristinati, ['src/b.txt']);
    assert.equal(await b.leggi('src/b.txt'), 'bi\n');
    assert.equal(await b.leggi('a.txt'), 'della persona, dopo\n');
  } finally { await b.via(); }
});

test('DATI-04 esito dubbio (la rilettura dice altro, o non è riuscita) con il file cambiato: è lavoro della persona', async () => {
  const dubbi = [
    '"written: a.txt (9 bytes)" was reported, but the file on disk is different.',
    'written: a.txt (9 bytes) — the verification re-read could not confirm it',
  ];
  for (const esito of dubbi) {
    const b = await banco();
    try {
      await b.attrezzo(1, 'a.txt', () => b.metti('a.txt', 'di chi?\n'), { fallita: !scritturaRiuscita(esito) });
      assert.deepEqual(await b.piano(1), { torna: [], resta: ['a.txt:persona'] }, esito);
      await b.annulla(1);
      assert.equal(await b.leggi('a.txt'), 'di chi?\n', esito);
    } finally { await b.via(); }
  }
  const b = await banco();
  try {
    await b.attrezzo(1, 'a.txt', () => b.metti('a.txt', 'di talos\n'), { fallita: !scritturaRiuscita('written: a.txt (9 bytes)') });
    assert.deepEqual(await b.piano(1), { torna: ['a.txt'], resta: [] }, 'un esito pieno si registra come sempre');
  } finally { await b.via(); }
});

test('DATI-05 un file oltre il tetto non è nella foto: riscritto più piccolo da TALOS, l\'annullo NON lo cancella e lo dice', async () => {
  const b = await banco();
  try {
    await b.metti('grosso.bin', '');
    await truncate(join(b.progetto, 'grosso.bin'), MASSIMO_BYTE_PER_FILE + 1);
    await b.scrive(1, 'grosso.bin', 'ora piccolo\n');
    await b.scrive(1, 'nato.txt', 'creato da talos\n');
    assert.deepEqual(await b.piano(1), { torna: ['nato.txt'], resta: ['grosso.bin:non-nella-foto'] });
    const r = await b.annulla(1, ['grosso.bin']);
    assert.deepEqual([r.ripristinati, r.saltati, r.senzaCopia], [['nato.txt'], ['grosso.bin'], ['grosso.bin']]);
    assert.equal(await b.leggi('grosso.bin'), 'ora piccolo\n', 'mai cancellato, nemmeno se nominato');
    assert.equal(await manca(join(b.progetto, 'nato.txt')), true, 'un file nato da TALOS se ne va come sempre');
    assert.deepEqual(esitoAnnullaPerIlDispositivo(r).senzaCopia, ['grosso.bin'], 'il telefono riceve lo stesso elenco');
  } finally { await b.via(); }
});

test('DATI-06 oltre il tetto ma con una versione VECCHIA nell\'archivio: non si rimette quella vecchia al posto di quella persa', async () => {
  const b = await banco();
  try {
    await b.metti('dati.bin', 'versione vecchia\n');
    await b.scrive(1, 'a.txt', 'due\n'); // la foto del turno 1 ha la versione vecchia
    await truncate(join(b.progetto, 'dati.bin'), MASSIMO_BYTE_PER_FILE + 1); // cresce: la foto del turno 2 non può averla
    await b.scrive(2, 'dati.bin', 'riscritto da talos\n');
    assert.deepEqual(await b.piano(2), { torna: [], resta: ['dati.bin:non-nella-foto'] });
    await b.annulla(2);
    assert.equal(await b.leggi('dati.bin'), 'riscritto da talos\n');
  } finally { await b.via(); }
});

test('DATI-07 un file ignorato ALLORA e visibile adesso non si cancella; quello nato da TALOS sì', async () => {
  const b = await banco();
  try {
    await b.metti('.gitignore', 'segreto.txt\n/src/locale.txt\n');
    await b.metti('segreto.txt', 'della persona\n');
    await b.metti('src/locale.txt', 'della persona\n');
    await b.scrive(1, '.gitignore', '# niente\n');
    await b.scrive(1, 'segreto.txt', 'riscritto da talos\n');
    await b.scrive(1, 'src/locale.txt', 'riscritto da talos\n');
    await b.scrive(1, 'src/nato.txt', 'creato da talos\n');
    assert.deepEqual(await b.piano(1), { torna: ['.gitignore', 'src/nato.txt'], resta: ['segreto.txt:non-nella-foto', 'src/locale.txt:non-nella-foto'] });
    const r = await b.annulla(1, ['segreto.txt']);
    assert.deepEqual([...r.ripristinati].sort(), ['.gitignore', 'src/nato.txt']);
    assert.equal(await b.leggi('segreto.txt'), 'riscritto da talos\n');
    assert.equal(await b.leggi('src/locale.txt'), 'riscritto da talos\n');
    assert.equal(await manca(join(b.progetto, 'src', 'nato.txt')), true);
  } finally { await b.via(); }
});

test('DATI-10 ignorato allora ma scritto da TALOS in un turno PRIMA: annullando solo il turno dopo il file c\'era già, quindi resta', async () => {
  const b = await banco();
  try {
    await b.metti('.gitignore', 'locale.txt\n');
    await b.scrive(1, 'locale.txt', 'del primo turno\n');
    await b.scrive(2, '.gitignore', '# niente\n');
    await b.scrive(2, 'locale.txt', 'del secondo turno\n');
    assert.deepEqual(await b.piano(2), { torna: ['.gitignore'], resta: ['locale.txt:non-nella-foto'] });
    await b.annulla(2, ['locale.txt']);
    assert.equal(await b.leggi('locale.txt'), 'del secondo turno\n');
  } finally { await b.via(); }
});

test('DATI-08 il cinquantunesimo file conta come il primo: né i file grandi né quelli fuori dal progetto si tagliano a 50', async () => {
  const b = await banco();
  try {
    const altri = Array.from({ length: 50 }, (_, i) => `g${String(i).padStart(2, '0')}.bin`);
    for (const rel of [...altri, 'z.bin']) {
      await b.metti(rel, '');
      await truncate(join(b.progetto, rel), MASSIMO_BYTE_PER_FILE + 1);
    }
    await b.scrive(1, 'z.bin', 'ora piccolo\n');
    for (const rel of altri) await rm(join(b.progetto, rel)); // il resto della prova non li deve rileggere
    for (let i = 0; i < 60; i += 1) await b.punti.primaDiScrivere({ sessionId: 's1', turno: 1, progetto: b.progetto, percorso: join(b.radice, `fuori-${i}.txt`) });
    assert.deepEqual(await b.piano(1), { torna: [], resta: ['z.bin:non-nella-foto'] });
    assert.equal((await b.annulla(1)).fuori.length, 60);
    assert.equal((await b.punti.elenco({ sessionId: 's1', progetto: b.progetto }))[0].fuori, 60);
    assert.equal(await b.leggi('z.bin'), 'ora piccolo\n');
  } finally { await b.via(); }
});

test('DATI-09 dal gancio del kernel: l\'esito «REFUSED» arriva fin qui, il file della persona resta, quello di TALOS torna', async () => {
  const b = await banco();
  let input = null;
  let risolvi = null;
  const registro = createSessionRegistry({
    avviaSessioneFn: async (i) => {
      input = i;
      i.onEvento({ type: 'RunStarted', threadId: 't1', runId: 'r1' });
      return new Promise((ok) => { risolvi = ok; });
    },
    modello: 'm', chiave: 'k',
    preparaEsecuzioneFn: (taskId) => ({ cartella: b.progetto, comandoProva: 'npm test', task: { id: taskId, consegna: 'c' } }),
    puntiDiRipristino: b.punti,
  });
  const concludi = () => {
    if (!risolvi) return;
    input.onEvento({ type: 'RunFinished', threadId: 't1', runId: 'r1' });
    risolvi({ ok: true });
    risolvi = null;
  };
  try {
    const { sessionId } = registro.avvia('task-vero');
    const giro = async (percorso, contenuto, esito) => {
      await input.hookFn({ tipo: 'pre_tool_call', azione: 'scrivi', argomenti: { percorso }, giro: 1 });
      await b.metti(percorso, contenuto);
      await input.hookFn({ tipo: 'post_tool_call', azione: 'scrivi', esito, giro: 1 });
    };
    await giro('a.txt', 'della persona\n', 'REFUSED: the person did not approve this write.');
    await giro('src/b.txt', 'di talos\n', 'written: src/b.txt (9 bytes)');
    concludi();
    await registro.attendiAssestamento?.(sessionId);
    const r = await registro.annullaModifiche(sessionId, 1);
    assert.deepEqual([r.ok, r.ripristinati, r.saltati], [true, ['src/b.txt'], ['a.txt']]);
    assert.equal(await b.leggi('a.txt'), 'della persona\n');
    assert.equal(await b.leggi('src/b.txt'), 'bi\n');
  } finally { concludi(); await b.via(); }
});
