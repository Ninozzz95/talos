import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { scegliPortaPersistente } from '../runtime.mjs';

function profilo(t, storica = false) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-porta-029-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'desktop-origin.json');
  if (storica) writeFileSync(join(dir, 'registro.log'), '2026-09-27T10:00:00.000Z Servizio locale avviato: pid 123, porta 53735, generazione 1.\n');
  else writeFileSync(file, JSON.stringify({ version: 1, port: 53735 }));
  return { dir, file, leggi: () => JSON.parse(readFileSync(file, 'utf8')) };
}

const nega = code => { throw Object.assign(new Error('listen ' + code), { code }); };
const pagina = 'http://127.0.0.1:';
const esclusioni = 'Porta iniziale   Porta finale\r\n 53698  53797  *\r\n 38000 38001\r\n 65000 38002\r\n';

for (const codice of ['EACCES', 'EADDRINUSE']) {
  test('PORTA-029-' + codice + ' cambia solo dopo la copia, una sola riga e riavvio stabile', async t => {
    const { file, dir, leggi } = profilo(t);
    const prima = statSync(file).ino;
    const tentativi = [], copie = [], righe = [];
    const opzioni = {
      inizio: 38000, leggiEsclusioni: async () => codice === 'EACCES' ? esclusioni : '',
      tentaLegameFn: async p => { tentativi.push(p); if (p === 53735) nega(codice); },
      migra: async (da, a) => { copie.push([da, a]); assert.equal(leggi().port, da); },
      registro: r => righe.push(r),
    };
    const scelta = await scegliPortaPersistente(file, opzioni);
    assert.deepEqual(tentativi, [53735, codice === 'EACCES' ? 38002 : 38000]);
    assert.deepEqual(copie, [[53735, scelta]]);
    assert.deepEqual(leggi(), { version: 1, port: scelta });
    assert.notEqual(statSync(file).ino, prima, 'sostituzione atomica, mai troncamento del file corrente');
    assert.deepEqual(readdirSync(dir), ['desktop-origin.json']);
    assert.equal(await scegliPortaPersistente(file, opzioni), scelta);
    assert.equal(tentativi.at(-1), scelta);
    assert.equal(copie.length, 1);
    const motivo = codice === 'EACCES' ? 'riservata da Windows' : 'già in uso';
    assert.deepEqual(righe, ['porta 53735 non disponibile (' + motivo + '): uso ' + scelta]);
  });
}

test('PORTA-029-LEGACY anche il registro storico passa per il legame, senza netsh', async t => {
  const { file, leggi } = profilo(t, true);
  const tentativi = [], righe = [], copie = [];
  const port = await scegliPortaPersistente(file, {
    leggiEsclusioni: async () => nega('ENOENT'),
    tentaLegameFn: async p => {
      tentativi.push(p);
      if (tentativi.length === 1) nega('EACCES');
      if (tentativi.length === 2) nega('EADDRINUSE');
    },
    migra: async (da, a) => copie.push([da, a]), registro: r => righe.push(r),
  });
  assert.equal(tentativi[0], 53735);
  assert.equal(tentativi.length, 3);
  assert.equal(new Set(tentativi).size, 3);
  assert.ok(tentativi.slice(1).every(p => p >= 1024 && p < 49152 && p !== 4174));
  assert.deepEqual(copie, [[53735, port]]);
  assert.equal(leggi().port, port);
  assert.equal(righe.length, 1);
  assert.match(righe[0], /accesso negato/u);
  assert.doesNotMatch(righe[0], /riservata da Windows/u);
});

test('PORTA-029-BLOCCO senza netsh i tentativi raggiungono anche la parte alta della fascia', async t => {
  const { file } = profilo(t);
  const port = await scegliPortaPersistente(file, {
    inizio: 38000, leggiEsclusioni: async () => nega('ENOENT'),
    tentaLegameFn: async p => { if (p === 53735 || p < 47000) nega('EACCES'); },
    migra: async () => {}, registro: () => {},
  });
  assert.ok(port >= 47000 && port < 49152);
});

test('PORTA-029-STABILE la porta salvata funziona anche nella fascia dinamica', async t => {
  const { file } = profilo(t);
  const eventi = [];
  const port = await scegliPortaPersistente(file, {
    tentaLegameFn: async p => eventi.push(p), leggiEsclusioni: () => eventi.push('netsh'),
    registro: () => eventi.push('registro'), migra: () => eventi.push('copia'),
  });
  assert.equal(port, 53735);
  assert.deepEqual(eventi, [53735]);
});

test('PORTA-029-ERRORE un guasto diverso dal conflitto non sposta il profilo', async t => {
  const { file, leggi } = profilo(t);
  const tentativi = [];
  await assert.rejects(scegliPortaPersistente(file, {
    tentaLegameFn: async p => { tentativi.push(p); if (p === 53735) nega('EMFILE'); },
    leggiEsclusioni: () => { tentativi.push('netsh'); return ''; },
  }), { code: 'EMFILE' });
  assert.deepEqual(tentativi, [53735]);
  assert.equal(leggi().port, 53735);
});

test('PORTA-029-LIMITE se nessuna porta è libera si ferma, senza copia né riscrittura', async t => {
  const { file, leggi } = profilo(t);
  let numero = 0;
  await assert.rejects(scegliPortaPersistente(file, {
    leggiEsclusioni: () => '', tentaLegameFn: async () => { numero++; if (numero > 65) nega('TROPPE'); nega('EADDRINUSE'); },
    migra: assert.fail, registro: assert.fail,
  }), /Nessuna porta/u);
  assert.ok(numero > 1 && numero <= 65);
  assert.equal(leggi().port, 53735);
});

test('PORTA-029-COPIA un errore nelle preferenze lascia intatti origine e registro', async t => {
  const { file, leggi } = profilo(t);
  const righe = [];
  await assert.rejects(scegliPortaPersistente(file, {
    leggiEsclusioni: () => '', tentaLegameFn: async p => { if (p === 53735) nega('EADDRINUSE'); },
    migra: async () => nega('QUOTA'), registro: r => righe.push(r),
  }), { code: 'QUOTA' });
  assert.equal(leggi().port, 53735);
  assert.deepEqual(righe, []);
});

test('PORTA-029-PIN se un altro avvio cambia il pin durante la copia, il suo pin resta intatto', async t => {
  const { dir, file } = profilo(t);
  const concorrente = JSON.stringify({ version: 1, port: 38112 });
  const righe = [];
  await assert.rejects(scegliPortaPersistente(file, {
    portaManuale: '38111', tentaLegameFn: async () => {},
    migra: async () => writeFileSync(file, concorrente), registro: r => righe.push(r),
  }), { message: 'Origine Desktop cambiata durante l’avvio.' });
  assert.equal(readFileSync(file, 'utf8'), concorrente);
  assert.deepEqual(readdirSync(dir), ['desktop-origin.json']);
  assert.deepEqual(righe, []);
});

test('PORTA-029-TMP a disco pieno il pin resta intatto e non rimane il temporaneo', async t => {
  const { dir, file } = profilo(t);
  const prima = readFileSync(file);
  const scrivi = fs.writeFileSync;
  const guasto = Object.assign(new Error('write ENOSPC'), { code: 'ENOSPC' });
  const scrittura = t.mock.method(fs, 'writeFileSync', (nome, dati, opzioni) => {
    if (typeof nome !== 'string' || !nome.startsWith(file + '.') || !nome.endsWith('.tmp')) return scrivi(nome, dati, opzioni);
    scrivi(nome, dati.slice(0, 1), opzioni);
    throw guasto;
  });
  try {
    syncBuiltinESMExports();
    await assert.rejects(scegliPortaPersistente(file, {
      portaManuale: '38111', tentaLegameFn: async () => {}, migra: async () => {}, registro: assert.fail,
    }), errore => errore === guasto);
  } finally {
    scrittura.mock.restore();
    syncBuiltinESMExports();
  }
  assert.deepEqual(readFileSync(file), prima);
  assert.deepEqual(readdirSync(dir), ['desktop-origin.json']);
});

test('PORTA-029-CAMBIO senza registro o senza migra il cambio si ferma prima della copia e del salvataggio', async t => {
  for (const presente of ['migra', 'registro']) {
    const { dir, file } = profilo(t);
    const prima = readFileSync(file);
    const inode = statSync(file).ino;
    const effetti = [];
    await assert.rejects(scegliPortaPersistente(file, {
      portaManuale: '38111', tentaLegameFn: async () => {}, [presente]: () => effetti.push(presente),
    }), { name: 'Error', message: 'Cambio porta interrotto per conservare le preferenze Desktop.' });
    assert.deepEqual(effetti, []);
    assert.equal(statSync(file).ino, inode);
    assert.deepEqual(readFileSync(file), prima);
    assert.deepEqual(readdirSync(dir), ['desktop-origin.json']);
  }
});

test('MANUALE-029 una sola porta, istruzioni su come liberarla, niente ripiego o pin sovrascritto', async t => {
  const { file, leggi } = profilo(t);
  for (const codice of ['EACCES', 'EADDRINUSE']) {
    const tentativi = [];
    await assert.rejects(scegliPortaPersistente(file, {
      portaManuale: '38111', tentaLegameFn: async p => { tentativi.push(p); nega(codice); },
      leggiEsclusioni: assert.fail, migra: assert.fail,
    }), { code: 'PORTA_MANUALE', message: /38111.*TALOS_HARNESS_UI_PORT/u });
    assert.deepEqual(tentativi, [38111]);
    assert.equal(leggi().port, 53735);
  }
  for (const portaManuale of ['4174', '0', '80', '70000', '3e4']) {
    await assert.rejects(scegliPortaPersistente(file, { portaManuale, tentaLegameFn: assert.fail }), { code: 'PORTA_MANUALE' });
  }
});

test('MANUALE-029-FETCH un listener TCP bloccato dal browser non deve diventare l’origine', async t => {
  const { file, leggi } = profilo(t);
  for (const portaManuale of ['6000', '6667', '10080']) {
    await assert.rejects(scegliPortaPersistente(file, {
      portaManuale, tentaLegameFn: assert.fail, migra: assert.fail,
    }), { code: 'PORTA_MANUALE', message: /browser.*TALOS_HARNESS_UI_PORT/u });
    assert.equal(leggi().port, 53735);
  }
});

test('MANUALE-029-OK la scelta della persona passa per la copia e il registro', async t => {
  const { file, leggi } = profilo(t);
  const eventi = [];
  assert.equal(await scegliPortaPersistente(file, {
    portaManuale: '38111', tentaLegameFn: async p => eventi.push(p), leggiEsclusioni: assert.fail,
    migra: async (da, a) => eventi.push([da, a]), registro: r => eventi.push(r),
  }), 38111);
  assert.deepEqual(eventi.slice(0, 2), [38111, [53735, 38111]]);
  assert.match(eventi[2], /53735.*TALOS_HARNESS_UI_PORT.*38111/u);
  assert.equal(leggi().port, 38111);
});

// Gli script di Electron girano davvero in due contesti JS isolati. Nessun server sulla vecchia origine.
function browser({ errata = 0, scritturaPersa = false } = {}) {
  const dati = new Map([
    ['talos.harness.desktop.settings.v1', '{"appearance":{"colorMode":"dark"}}'],
    ['talos.desktop.workspace.v2', '"); throw Error("test"); //'],
    ['talos-harness-panel-widths', ''], ['talos.harness.desktop.settings.copy.pending.v1', '1'], ['estranea', 'privata'],
  ]);
  const nuovi = new Map([['altra', 'intatta']]);
  const caricate = [];
  const sessione = { flushStorageData() { sessione.salvata = true; } };
  class WebContentsView {
    constructor({ webPreferences: w }) {
      assert.equal(w.session, sessione);
      assert.equal(w.nodeIntegration, false);
      assert.equal(w.contextIsolation, true);
      assert.equal(w.sandbox, true);
      let contesto;
      this.webContents = {
        async loadURL(url, { baseURLForDataURL }) {
          assert.match(url, /^data:text\/html,/u);
          assert.match(decodeURIComponent(url), /default-src 'none'/u);
          const origin = new URL(baseURLForDataURL).origin;
          caricate.push(origin);
          const archivio = origin === pagina + 53735 ? dati : nuovi;
          const localStorage = {
            get length() { return archivio.size; }, key: i => [...archivio.keys()][i],
            getItem: k => archivio.get(k) ?? null,
            removeItem: k => archivio.delete(k),
            setItem: (k, v) => { if (!scritturaPersa) archivio.set(k, v); },
          };
          contesto = { self: { origin: caricate.length === errata ? 'null' : origin }, localStorage };
        },
        async executeJavaScript(s) { return runInNewContext(s, contesto); },
        close() { sessione.chiusa = true; },
      };
    }
  }
  return { WebContentsView, sessione, dati, nuovi, caricate };
}

test('ORIGINE-029 solo TALOS, lettura verificata, originale intatto e zero navigazioni di rete', async () => {
  const { migraPreferenzeOrigine } = await import('../preferenze-origine.mjs');
  const b = browser();
  const prima = new Map(b.dati);
  await migraPreferenzeOrigine(53735, 38002, b);
  assert.deepEqual(b.caricate, [pagina + 53735, pagina + 38002]);
  assert.deepEqual(b.dati, prima);
  prima.delete('estranea');
  assert.deepEqual(b.nuovi, new Map([...prima, ['altra', 'intatta']]));
  assert.equal(b.sessione.salvata, true);
  assert.equal(b.sessione.chiusa, true);
});

test('ORIGINE-029-RITORNO non riattiva la fiducia rimossa su una porta usata in passato', async () => {
  const { migraPreferenzeOrigine } = await import('../preferenze-origine.mjs');
  const b = browser();
  b.nuovi.set('talos.harness.desktop.link-fidati.v1', '["example.invalid"]');
  b.nuovi.set('talos-harness-modal-sizes-v1', '{}');
  b.nuovi.set('talos.desktop.workspace.v2', 'vecchia');
  await migraPreferenzeOrigine(53735, 38002, b);
  assert.equal(b.nuovi.has('talos.harness.desktop.link-fidati.v1'), false);
  assert.equal(b.nuovi.has('talos-harness-modal-sizes-v1'), false);
  assert.equal(b.nuovi.get('talos.desktop.workspace.v2'), b.dati.get('talos.desktop.workspace.v2'));
  assert.equal(b.nuovi.get('altra'), 'intatta');
});

test('ORIGINE-029-STOP origine opaca o sbagliata, oppure scrittura persa, impediscono la pubblicazione', async () => {
  const { migraPreferenzeOrigine } = await import('../preferenze-origine.mjs');
  for (const opzioni of [{ errata: 1 }, { errata: 2 }, { scritturaPersa: true }]) {
    const b = browser(opzioni);
    await assert.rejects(migraPreferenzeOrigine(53735, 38002, b), /preferenze/u);
    assert.equal(b.sessione.chiusa, true);
    assert.equal(b.nuovi.size, 1);
    assert.equal(b.sessione.salvata, undefined);
  }
});
