/*
 * Righe 121, 123 e 124 (22/12/2026): un file rovinato (byte nulli dopo un crash, JSON troncato) non fa perdere il resto. Prima si mette da
 * parte, poi si riscrive; un file che non si LEGGE non si sposta e non si riscrive. File veri in cartelle temporanee, permessi veri.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { creaRegistroLuoghi } from '../src/computer-use/luoghi-ricordati.mjs';
import * as fiducia from '../src/fiducia-cartelle.mjs';
import { createImpostazioniContesto, NOME_FILE_FINESTRE_DEI_MODELLI, NOME_FILE_FINESTRE_DI_LAVORO } from '../src/impostazioni-contesto.mjs';
import { creaRegistroNotifiche } from '../src/notifiche-registro.mjs';
import { createPreferenzeModelli } from '../src/preferenze-modelli.mjs';
import { creaFileDeiDispositivi } from '../src/remoto/file-dispositivi.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';
import { rendiNonLeggibile, rendiNonSpostabile } from './aiuto/file-non-leggibile.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const { creaFiduciaCartelle, opzioniFiduciaPerIlRegistro, voceFiduciaRovinata } = fiducia;
const muto = () => {};
const NULLI = '\0'.repeat(64);
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
function banco(t) {
  const cartella = cartellaDiProva('talos-file-rovinati-');
  mkdirSync(cartella, { recursive: true });
  t.after(() => rimuoviCartellaDiProva(cartella));
  const daParte = (nome) => readdirSync(cartella).filter((n) => n.startsWith(`${nome}.rotto-`));
  /** Il file `nome` è stato messo da parte una volta, col suo contenuto. */
  const conservato = (nome, contenuto) => {
    assert.equal(daParte(nome).length, 1, `${nome}: ${readdirSync(cartella)}`);
    assert.equal(readFileSync(join(cartella, daParte(nome)[0]), 'utf8'), contenuto);
  };
  return { cartella, daParte, conservato, dove: (nome) => join(cartella, nome) };
}
/** Con la lettura negata l'azione si rifiuta e il file resta com'era; ridata la lettura, l'azione riesce senza perdere niente. */
async function negataPoiRidata({ daParte }, file, nome, azione) {
  const prima = readFileSync(file, 'utf8');
  const ridai = rendiNonLeggibile(file);
  try { await assert.rejects(azione(), (e) => { if (e instanceof assert.AssertionError) throw e; return true; }); } finally { ridai(); }
  assert.equal(readFileSync(file, 'utf8'), prima);
  assert.deepEqual(daParte(nome), []);
  await azione();
}

/* ---------- B: preferiti e usati di recente ---------- */
test('ROVINATI-B1: one invalid id drops only itself, the other favourites stay after the next choice', async (t) => {
  const b = banco(t);
  const file = b.dove('p.json');
  writeFileSync(file, JSON.stringify({ preferiti: ['a/1', ' storto ', 'a/2', 7, 'a/3'], recenti: ['r/1', ''] }));
  const prima = readFileSync(file, 'utf8');
  const avvisi = [];
  const store = createPreferenzeModelli({ file, avvisa: (m) => avvisi.push(m) });
  assert.deepEqual(await store.leggi(), { preferiti: ['a/1', 'a/2', 'a/3'], recenti: ['r/1'] });
  assert.equal(avvisi.length, 1);
  await store.applica({ azione: 'usato', modello: 'r/2' });
  assert.deepEqual(json(file).preferiti, ['a/1', 'a/2', 'a/3']);
  assert.deepEqual(json(file).recenti, ['r/2', 'r/1']);
  b.conservato('p.json', prima); // the dropped ids stay in the kept copy
  await store.applica({ azione: 'usato', modello: 'r/3' });
  assert.equal(b.daParte('p.json').length, 1, 'a healed file is not moved again');
});

test('ROVINATI-B5: the kept copy of the model choices never goes into git', () => {
  const radice = new URL('../..', import.meta.url);
  const { status } = spawnSync('git', ['check-ignore', '-q', 'harness-ui/.preferenze-modelli.json.rotto-2026-12-22T10-00-00-000Z'], { cwd: radice, windowsHide: true });
  assert.equal(status, 0);
});

for (const [caso, testo] of [['null bytes', NULLI], ['truncated JSON', '{"preferiti":["a/1","a/2"'], ['not an object', '[]'], ['a list that is not a list', '{"preferiti":"a","recenti":[]}']]) {
  test(`ROVINATI-B2: ${caso}: the file is kept aside before the next write`, async (t) => {
    const b = banco(t);
    writeFileSync(b.dove('p.json'), testo);
    const store = createPreferenzeModelli({ file: b.dove('p.json'), avvisa: muto });
    await store.applica({ azione: 'usato', modello: 'a/b' });
    b.conservato('p.json', testo);
    assert.deepEqual(json(b.dove('p.json')).recenti, ['a/b']);
    await store.applica({ azione: 'usato', modello: 'a/c' });
    assert.equal(b.daParte('p.json').length, 1, 'a healed file is not moved again');
  });
}

test('ROVINATI-B3: favourites that cannot be read are not rewritten, and come back when they can', async (t) => {
  const b = banco(t);
  const file = b.dove('p.json');
  writeFileSync(file, JSON.stringify({ preferiti: ['a/1', 'a/2'], recenti: [] }));
  const store = createPreferenzeModelli({ file, avvisa: muto });
  await negataPoiRidata(b, file, 'p.json', () => store.applica({ azione: 'usato', modello: 'a/b' }));
  assert.deepEqual(await store.leggi(), { preferiti: ['a/1', 'a/2'], recenti: ['a/b'] });
});

test('ROVINATI-B4: a damaged file that cannot be moved is not rewritten', async (t) => {
  const b = banco(t);
  writeFileSync(b.dove('p.json'), NULLI);
  const store = createPreferenzeModelli({ file: b.dove('p.json'), avvisa: muto });
  const ridai = rendiNonSpostabile(b.dove('p.json'));
  try { await assert.rejects(store.applica({ azione: 'usato', modello: 'a/b' }), (e) => ['EPERM', 'EACCES', 'EBUSY'].includes(e.code)); } finally { ridai(); }
  assert.equal(readFileSync(b.dove('p.json'), 'utf8'), NULLI);
});

/* ---------- C: i tre file del contesto ---------- */
const FINESTRE = NOME_FILE_FINESTRE_DEI_MODELLI;
const LAVORO = NOME_FILE_FINESTRE_DI_LAVORO;
const contesto = (b) => createImpostazioniContesto({ file: b.dove('contesto.json'), avvisa: muto, finestraVeraFn: () => 1_000_000 });
const sano = async (b) => {
  await contesto(b).scrivi({ motore: 'legacy', finestreDeiModelli: { 'a/uno': 64_000 }, finestreDiLavoro: { 'a/uno': 200_000 } });
  return Object.fromEntries(['contesto.json', FINESTRE, LAVORO].map((n) => [n, readFileSync(b.dove(n), 'utf8')]));
};

for (const [caso, rovina] of [['null bytes', () => NULLI], ['truncated JSON', (s) => s.slice(0, -10)], ['not an object', () => 'null']]) {
  test(`ROVINATI-C1: ${caso} in each of the three context files: kept aside, and the other two untouched`, async (t) => {
    for (const [nome, modifica] of [['contesto.json', { motore: 'engine' }], [FINESTRE, { finestreDeiModelli: { 'b/due': 32_000 } }], [LAVORO, { finestreDiLavoro: { 'b/due': 300_000 } }]]) {
      const b = banco(t);
      const prima = await sano(b);
      const rotto = rovina(prima[nome]);
      writeFileSync(b.dove(nome), rotto);
      const s = contesto(b);
      await s.scrivi(modifica);
      b.conservato(nome, rotto);
      for (const altro of [FINESTRE, LAVORO]) if (altro !== nome) assert.equal(readFileSync(b.dove(altro), 'utf8'), prima[altro], altro);
      if (nome !== 'contesto.json') assert.equal(json(b.dove('contesto.json')).motore, 'legacy');
      await s.scrivi(modifica);
      assert.equal(b.daParte(nome).length, 1, 'a healed file is not moved again');
    }
  });
}

test('ROVINATI-C2: a damaged file that this change does not write stays where it is, until it is written', async (t) => {
  const b = banco(t);
  await sano(b);
  writeFileSync(b.dove(FINESTRE), NULLI);
  const s = contesto(b);
  await s.scrivi({ motore: 'engine' });
  assert.equal(readFileSync(b.dove(FINESTRE), 'utf8'), NULLI);
  await s.scrivi({ finestreDeiModelli: { 'b/due': 32_000 } });
  b.conservato(FINESTRE, NULLI);
});

test('ROVINATI-C3: a context file that cannot be read is not rewritten, nor are the others in the same save', async (t) => {
  for (const [nome, modifica] of [['contesto.json', { finestreDeiModelli: { 'b/due': 32_000 } }], [FINESTRE, { finestreDeiModelli: { 'b/due': 32_000 } }], [LAVORO, { finestreDiLavoro: { 'b/due': 300_000 } }]]) {
    const b = banco(t);
    const prima = await sano(b);
    const s = contesto(b);
    await negataPoiRidata(b, b.dove(nome), nome, async () => {
      try { await s.scrivi(modifica); } catch (e) {
        for (const altro of [FINESTRE, LAVORO]) if (altro !== nome) assert.equal(readFileSync(b.dove(altro), 'utf8'), prima[altro], altro);
        throw e;
      }
    });
    const dopo = await s.leggi();
    assert.equal(dopo.motore, 'legacy', nome);
    assert.equal(s.finestraScrittaPer('a/uno'), 64_000, nome);
    assert.equal(s.finestraDiLavoroPer('a/uno'), 200_000, nome);
  }
});

/* ---------- E: luoghi ricordati (senza custode) e file dei dispositivi ---------- */
test('ROVINATI-E1: damaged remembered places are kept aside; unreadable ones are not rewritten', async (t) => {
  for (const rotto of [NULLI, '{"versione":1,"voci":[', '{"voci":"x"}']) {
    const b = banco(t);
    writeFileSync(b.dove('luoghi.json'), rotto);
    const luoghi = creaRegistroLuoghi({ file: b.dove('luoghi.json') });
    assert.deepEqual((await luoghi.elenco()).voci, []);
    await luoghi.ricorda({ domini: ['esempio.it'] });
    b.conservato('luoghi.json', rotto);
    assert.equal((await luoghi.elenco()).voci.length, 1);
  }
  const b = banco(t);
  const luoghi = creaRegistroLuoghi({ file: b.dove('luoghi.json') });
  await luoghi.ricorda({ domini: ['uno.it'] });
  await negataPoiRidata(b, b.dove('luoghi.json'), 'luoghi.json', () => luoghi.ricorda({ domini: ['due.it'] }));
  assert.deepEqual((await luoghi.elenco()).voci.map((v) => v.nome).sort(), ['due.it', 'uno.it']);
});

function dispositivi(b, avvisi = []) {
  const progetto = b.dove('progetto');
  mkdirSync(progetto, { recursive: true });
  writeFileSync(join(progetto, 'nota.txt'), 'ciao');
  const file = creaFileDeiDispositivi({ cartella: b.cartella, avvisa: (m) => avvisi.push(m),
    sessionRegistry: { esiste: () => true, cartellaPerChatFile: async () => ({ ok: true, cartella: realpathSync(progetto) }) } });
  return { file, offri: (dispositivoId = 'dA') => file.registraOfferta({ sessionId: 's1', dispositivoId, percorso: 'nota.txt' }) };
}

test('ROVINATI-E2: damaged device files are kept aside at start, and the device files still work', async (t) => {
  for (const rotto of [NULLI, '{"v":1,"offerte":[{', 'null', '{"offerte":"x","caricati":"x","completati":"x"}']) {
    const b = banco(t);
    const nomi = ['offerte.json', 'caricati.json', 'completati.json', 'segreto'];
    for (const n of nomi) writeFileSync(b.dove(n), rotto);
    const avvisi = [];
    const { offri } = dispositivi(b, avvisi);
    for (const n of nomi) b.conservato(n, rotto);
    assert.equal(avvisi.length, 4);
    await offri();
    assert.equal(json(b.dove('offerte.json')).offerte.length, 1);
    assert.match(readFileSync(b.dove('segreto'), 'utf8'), /^[0-9a-f]{64}$/u);
  }
});

test('ROVINATI-E3: device files that cannot be read or moved are never rewritten; TALOS starts and works from memory', async (t) => {
  for (const [nega, contenuto] of [[rendiNonLeggibile, null], [rendiNonSpostabile, NULLI]]) {
    for (const nome of ['offerte.json', 'segreto']) {
      const b = banco(t);
      await dispositivi(b).offri();
      if (contenuto) writeFileSync(b.dove(nome), contenuto);
      const prima = readFileSync(b.dove(nome), 'utf8');
      const ridai = nega(b.dove(nome));
      try {
        const avvisi = [];
        const { offri } = dispositivi(b, avvisi);
        assert.ok((await offri()).fileId);
        assert.equal(avvisi.length, 1);
      } finally { ridai(); }
      assert.equal(readFileSync(b.dove(nome), 'utf8'), prima, nome);
      assert.deepEqual(b.daParte(nome), []);
    }
  }
});

test('ROVINATI-E4: device files busy only at start are read again before the next write, and nothing is lost', async (t) => {
  const b = banco(t);
  const prima = await dispositivi(b).offri();
  writeFileSync(b.dove('caricati.json'), JSON.stringify({ v: 1, caricati: [{ sessionId: 's0', dispositivoId: 'dZ', percorso: b.dove('x.txt') }] }));
  const ridai = ['offerte.json', 'caricati.json'].map((n) => rendiNonLeggibile(b.dove(n)));
  let avviato;
  try {
    avviato = dispositivi(b);
    await avviato.offri('dB');
    await avviato.offri('dA');
  } finally { for (const f of ridai) f(); }
  assert.deepEqual(json(b.dove('offerte.json')).offerte.map((o) => o.offertaId), [prima.offertaId], 'never rewritten while busy');
  await avviato.offri('dC');
  const offerte = json(b.dove('offerte.json')).offerte;
  assert.deepEqual(offerte.map((o) => o.dispositivoId).sort(), ['dA', 'dB', 'dC'], 'one offer per device: the old one of dA gives way to the new one');
  assert.equal(json(b.dove('caricati.json')).caricati[0].sessionId, 's0');

  const c = banco(t);
  await dispositivi(c).offri();
  const libera = rendiNonLeggibile(c.dove('offerte.json'));
  let altro;
  try { altro = dispositivi(c); } finally { libera(); }
  await altro.file.dimenticaDispositivo('dA');
  assert.deepEqual(json(c.dove('offerte.json')).offerte, [], 'a forgotten device leaves no offer behind');
});

/* ---------- F: la fiducia delle cartelle ---------- */
test('ROVINATI-F1: a damaged trust file is kept aside before the next answer, and TALOS says so', async (t) => {
  for (const rotto of [NULLI, '{"schema":"talos.folder-trust.v1","cartelle":{"C:\\\\x":fal', '{}']) {
    const b = banco(t);
    const avvisi = [];
    writeFileSync(b.dove('fiducia.json'), rotto);
    const s = creaFiduciaCartelle({ file: b.dove('fiducia.json'), avvisa: (m) => avvisi.push(m) });
    assert.equal(s.stato(b.dove('altra')), false);
    assert.equal(await s.imposta(b.dove('mia'), true), true);
    b.conservato('fiducia.json', rotto);
    assert.match(avvisi.at(-1), /\.rotto-/u);
    await s.imposta(b.dove('mia'), false);
    assert.equal(b.daParte('fiducia.json').length, 1);
  }
});

test('ROVINATI-F2: a trust file that cannot be read keeps every «no»', async (t) => {
  const b = banco(t);
  const file = b.dove('fiducia.json');
  await creaFiduciaCartelle({ file, avvisa: muto }).imposta(b.dove('no'), false);
  const s = creaFiduciaCartelle({ file, avvisa: muto });
  await negataPoiRidata(b, file, 'fiducia.json', () => s.imposta(b.dove('mia'), true));
  assert.equal(s.stato(b.dove('no')), false);
  assert.equal(Object.keys(json(file).cartelle).length, 2);
});

test('ROVINATI-F3: a damaged trust file that cannot be moved is not rewritten, and nothing becomes trusted', async (t) => {
  const b = banco(t);
  const file = b.dove('fiducia.json');
  writeFileSync(file, NULLI);
  const s = creaFiduciaCartelle({ file, avvisa: muto });
  const ridai = rendiNonSpostabile(file);
  try { await assert.rejects(s.imposta(b.dove('mia'), true), (e) => ['EPERM', 'EACCES', 'EBUSY'].includes(e.code)); } finally { ridai(); }
  assert.equal(readFileSync(file, 'utf8'), NULLI);
  assert.equal(s.stato(b.dove('mia')), false);
});

/* R1 (22/12/2026): dopo un file rotto la prima risposta su un'altra cartella faceva di ogni vecchio «no» un «mai chiesta». */
const DANNI = [['truncated', (s) => s.slice(0, s.indexOf('false', s.indexOf('altro-no')) + 5)], ['a later schema', (s) => s.replace('trust.v1', 'trust.v2')],
  ['null bytes at the end', (s) => s.trimEnd().slice(0, -3) + NULLI], ['one broken line', (s) => s.replace('{', '{ "C:\\q" "": tr,')]];
for (const [caso, rovina] of DANNI) {
  test(`ROVINATI-F4: ${caso}: every «no» that can still be read stays a «no», and no «yes» comes back`, async (t) => {
    const b = banco(t);
    const file = b.dove('fiducia.json');
    const prima = creaFiduciaCartelle({ file, avvisa: muto });
    for (const [n, v] of [['si', true], ['no', false], ['altro-no', false]]) await prima.imposta(b.dove(n), v);
    const rotto = rovina(readFileSync(file, 'utf8'));
    writeFileSync(file, rotto);
    const s = creaFiduciaCartelle({ file, avvisa: muto });
    assert.equal(s.stato(b.dove('si')), false, 'until the first answer nothing is trusted');
    await s.imposta(b.dove('mia'), true);
    b.conservato('fiducia.json', rotto);
    for (const store of [s, creaFiduciaCartelle({ file, avvisa: muto })]) {
      assert.deepEqual(['mia', 'no', 'altro-no', 'si'].map((n) => store.stato(b.dove(n))), [true, false, false, null]);
      assert.equal(opzioniFiduciaPerIlRegistro(store).senzaIstruzioniDelProgettoFn(b.dove('no')), true);
    }
    await s.imposta(b.dove('no'), true);
    assert.equal(s.stato(b.dove('no')), true, 'the person can still change a recovered answer');
  });
}

test('ROVINATI-F5: a byte order mark is not damage: every answer stays, nothing is kept aside', async (t) => {
  const b = banco(t);
  const file = b.dove('fiducia.json');
  const prima = creaFiduciaCartelle({ file, avvisa: muto });
  await prima.imposta(b.dove('si'), true);
  await prima.imposta(b.dove('no'), false);
  writeFileSync(file, `\uFEFF${readFileSync(file, 'utf8')}`);
  const s = creaFiduciaCartelle({ file, avvisa: muto });
  await s.imposta(b.dove('mia'), true);
  assert.deepEqual(['mia', 'no', 'si'].map((n) => s.stato(b.dove(n))), [true, false, true]);
  assert.deepEqual(b.daParte('fiducia.json'), []);
});

test('ROVINATI-F6: the person is told once, in the notifications, when lost answers are written over', async (t) => {
  const b = banco(t);
  const file = b.dove('fiducia.json');
  const registro = creaRegistroNotifiche({ file: b.dove('notifiche.jsonl') });
  writeFileSync(file, NULLI);
  let volte = 0;
  const s = creaFiduciaCartelle({ file, avvisa: muto, suRovinato: () => { volte += 1; return registro.scrivi(voceFiduciaRovinata()); } });
  assert.equal(s.stato(b.dove('mia')), false);
  assert.equal(volte, 0, 'nothing is lost yet: every folder is still not trusted');
  await s.imposta(b.dove('mia'), true);
  await s.imposta(b.dove('altra'), true);
  assert.equal(volte, 1);
  const [voce] = (await registro.elenco({})).voci;
  assert.equal(voce.fatto, 'errore'); // a fact the window already shows and announces
  assert.match(voce.cosa.nome, /^Folder trust file damaged: .*Check .*\.$/u, 'whole, not cut at 120 characters');
  assert.equal(voce.stato.risolto, false);
  assert.match(readFileSync(new URL('../server.mjs', import.meta.url), 'utf8'), /suRovinato: \(\) => registroNotifiche\.scrivi\(voceFiduciaRovinata\(\)\)/u);
});
