/*
 * Owner 28/12/2026, «Interruttore, acceso»: la parte del server dei disegni sullo schermo. L'impostazione (di serie accesa, spenta dalla persona, file vecchio,
 *   file illeggibile), la sua rotta, e che cosa si dice al guscio e quando: a riposo niente, un compito li accende, la fine li spegne.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaDisegniGuscio } from '../src/computer-use/disegni-guscio.mjs';
import { creaImpostazioneComputerUse, SCHEMA_IMPOSTAZIONE_COMPUTER_USE as schema } from '../src/computer-use/impostazione.mjs';
import { porteDelComputerUse } from '../src/computer-use/interruttore.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const URL_IMP = '/api/v1/computer-use/settings';
const giro = () => new Promise((r) => setImmediate(r));
const file = (t, testo) => {
  const c = mkdtempSync(join(tmpdir(), 'talos-cu-disegni-'));
  t.after(() => rimuoviCartellaDiProva(c));
  const f = join(c, 'imp.json');
  if (testo !== undefined) writeFileSync(f, testo);
  return f;
};

/** Il processo del server visto da qui: `risponde` è il guscio, che riceve ogni messaggio. */
function guscioFinto(risponde = () => {}) {
  const p = new EventEmitter();
  p.mandati = [];
  p.send = (m) => { p.mandati.push(m); risponde(m, p); return true; };
  return p;
}
/** Un aiutante finto che conta: `compiti` in corso, `vivo`, e l'ambiente con cui è partito. */
function aiutanteFinto(ambiente, { vivo = false, fallisce = false } = {}) {
  const a = { vivo, compiti: 0, avvii: [], chiusure: 0 };
  a.cliente = {
    stato: () => ({ vivo: a.vivo, compiti: a.compiti }),
    chiudi() { a.chiusure += 1; a.vivo = false; },
    async apri() { if (fallisce) throw new Error('impronta'); if (!a.vivo) { a.vivo = true; a.avvii.push(ambiente.TALOS_SEGNO_ACCESO === '1' ? 'senza cursore' : 'col suo cursore'); } return { ok: true }; },
    compito() { a.compiti += 1; let fatto = false; return () => { if (!fatto) { fatto = true; a.compiti -= 1; } }; },
    altro: () => 'intatto',
  };
  return a;
}
function impostazioneFinta(valore = true) {
  const seguaci = [];
  return { disegni: () => valore, quandoCambia: (f) => { seguaci.push(f); }, cambia(v) { valore = v; for (const f of seguaci) f(); } };
}
/** Il guscio vero in breve: segno pronto, e il primo battito mette l'ambiente come fa `child-bootstrap.mjs`. */
const guscioCheDisegna = (ambiente) => (m, p) => {
  if (m.tipo !== 'cu-disegni') return;
  setImmediate(() => {
    if (!m.attivi) { delete ambiente.TALOS_SEGNO_ACCESO; return; }
    p.emit('message', { tipo: 'cu-disegni-pronti', segno: true });
    setImmediate(() => { ambiente.TALOS_SEGNO_ACCESO = '1'; p.emit('message', { tipo: 'segno', acceso: true }); });
  });
};

test('CU-DISEGNI-01 di serie accesi; un file vecchio senza il campo vale acceso; un file illeggibile lascia i disegni accesi e l uso del computer spento', async (t) => {
  const mai = creaImpostazioneComputerUse({ file: file(t), avvisa: () => assert.fail('nessun avviso') });
  assert.deepEqual([mai.disegni(), mai.acceso()], [true, false]);
  const vecchio = creaImpostazioneComputerUse({ file: file(t, JSON.stringify({ schema, acceso: true })), avvisa: () => assert.fail('nessun avviso') });
  assert.deepEqual([vecchio.disegni(), vecchio.acceso()], [true, true]);
  assert.deepEqual(await vecchio.leggi(), { acceso: true, disegni: true });
  for (const testo of ['{rotto', JSON.stringify({ schema, acceso: true, disegni: 'no' }), JSON.stringify({ schema, disegni: false })]) {
    const rotto = creaImpostazioneComputerUse({ file: file(t, testo), avvisa: () => {} });
    assert.deepEqual([rotto.disegni(), rotto.acceso()], [true, false], testo);
  }
});

test('CU-DISEGNI-02 la scelta della persona resta dopo un riavvio e non tocca l altra; da accesi il file è quello di sempre', async (t) => {
  const f = file(t);
  const imp = creaImpostazioneComputerUse({ file: f });
  const cambi = []; imp.quandoCambia((v) => cambi.push(v));
  await imp.scrivi({ acceso: true });
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { schema, acceso: true });
  assert.deepEqual(await imp.scrivi({ disegni: false }), { acceso: true, disegni: false });
  assert.deepEqual(cambi, [{ acceso: true, disegni: true }, { acceso: true, disegni: false }], 'chi segue lo sa subito');
  const dopo = creaImpostazioneComputerUse({ file: f });
  assert.deepEqual([dopo.acceso(), dopo.disegni()], [true, false]);
  await dopo.scrivi({ acceso: false });
  assert.deepEqual([dopo.acceso(), dopo.disegni()], [false, false], 'spegnere l uso del computer non riaccende i disegni');
  await dopo.scrivi({ disegni: true });
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { schema, acceso: false });
  await assert.rejects(dopo.scrivi({ disegni: 'false' }), { code: 'QUERY_INVALID' });
});

test('CU-DISEGNI-03 la rotta: un campo per volta; spegnere i disegni vuole la persona (toglie la barra con «Ferma»), riaccenderli no', async (t) => {
  const apri = async (opzioni) => {
    const s = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, ...opzioni }));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    t.after(() => new Promise((r) => { s.closeAllConnections(); s.close(r); }));
    const base = `http://127.0.0.1:${s.address().port}`;
    return async (corpo, altre = {}) => {
      const r = await fetch(base + URL_IMP, { method: 'POST', headers: { origin: base, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...altre }, body: JSON.stringify(corpo) });
      return { stato: r.status, json: await r.json().catch(() => null) };
    };
  };
  const imp = creaImpostazioneComputerUse({ file: file(t) });
  const persona = await apri({ token: 'gettone-disegni', impostazioneComputerUse: imp });
  const cookie = { Cookie: 'talos_token=gettone-disegni' };
  const spenti = await persona({ disegni: false }, cookie);
  assert.deepEqual([spenti.stato, spenti.json.data], [200, { acceso: false, disegni: false }]);
  for (const male of [{ acceso: false, disegni: true }, { disegni: 'true' }, { disegni: 1 }, { altro: true }]) {
    const r = await persona(male, cookie);
    assert.deepEqual([r.stato, r.json?.error?.code], [400, 'QUERY_INVALID'], JSON.stringify(male));
  }
  assert.equal(imp.disegni(), false, 'nessun corpo strano ha cambiato niente');
  const imp2 = creaImpostazioneComputerUse({ file: file(t) });
  const senza = await apri({ impostazioneComputerUse: imp2 });
  const no = await senza({ disegni: false });
  assert.deepEqual([no.stato, no.json?.error?.code, imp2.disegni()], [403, 'PC_CONFIRMATION_REQUIRED', true]);
  assert.equal((await senza({ disegni: true })).stato, 200);
});

test('CU-DISEGNI-04 a riposo il guscio non sente niente; un compito accende, la fine spegne, e l aiutante parte senza il suo cursore', async () => {
  const ambiente = {}; const processo = guscioFinto(guscioCheDisegna(ambiente)); const a = aiutanteFinto(ambiente);
  const cliente = creaDisegniGuscio({ impostazione: impostazioneFinta(), processo, ambiente, attesaMs: 2000 }).avvolgi(a.cliente);
  await giro();
  assert.deepEqual(processo.mandati, []);
  assert.equal(cliente.altro(), 'intatto', 'il resto del cliente non cambia');
  assert.deepEqual(await cliente.apri(), { ok: true });
  const rilascia = cliente.compito();
  await giro(); await giro();
  assert.deepEqual(a.avvii, ['senza cursore'], 'si aspetta il primo battito: mai due cursori');
  assert.deepEqual(processo.mandati, [{ tipo: 'cu-disegni', attivi: true }], 'uno solo: fra apri e compito non si spengono');
  rilascia(); rilascia();
  assert.deepEqual(processo.mandati.slice(1), [{ tipo: 'cu-disegni', attivi: false }]);
});

test('CU-DISEGNI-05 spenti dalla persona: nessun messaggio, nessuna attesa, l aiutante col suo cursore come oggi', async () => {
  const ambiente = {}; const processo = guscioFinto(); const a = aiutanteFinto(ambiente);
  const cliente = creaDisegniGuscio({ impostazione: impostazioneFinta(false), processo, ambiente, attesaMs: 60_000 }).avvolgi(a.cliente);
  await cliente.apri(); cliente.compito()();
  await giro();
  assert.deepEqual([processo.mandati, a.avvii], [[], ['col suo cursore']]);
});

test('CU-DISEGNI-06 l interruttore vale subito: spento a compito in corso toglie tutto all istante, riacceso li rimette', async () => {
  const ambiente = {}; const processo = guscioFinto(guscioCheDisegna(ambiente)); const imp = impostazioneFinta(); const a = aiutanteFinto(ambiente);
  const cliente = creaDisegniGuscio({ impostazione: imp, processo, ambiente, attesaMs: 2000 }).avvolgi(a.cliente);
  await cliente.apri(); const rilascia = cliente.compito(); await giro();
  imp.cambia(false);
  assert.deepEqual(processo.mandati.at(-1), { tipo: 'cu-disegni', attivi: false, subito: true });
  imp.cambia(true);
  assert.deepEqual(processo.mandati.at(-1), { tipo: 'cu-disegni', attivi: true });
  rilascia();
  assert.deepEqual(processo.mandati.at(-1), { tipo: 'cu-disegni', attivi: false });
  const quanti = processo.mandati.length;
  imp.cambia(true);
  assert.equal(processo.mandati.length, quanti, 'accenderli a riposo non accende niente sullo schermo');
});

test('CU-DISEGNI-07 un guscio muto o un segno che non può vedersi non fermano il compito', async () => {
  const ambiente = {}; const muto = guscioFinto(); const a = aiutanteFinto(ambiente);
  const inizio = Date.now();
  await creaDisegniGuscio({ impostazione: impostazioneFinta(), processo: muto, ambiente, attesaMs: 80 }).avvolgi(a.cliente).apri();
  assert.ok(Date.now() - inizio < 1500, 'scaduta l attesa si va avanti');
  assert.deepEqual(a.avvii, ['col suo cursore']);
  const senzaSegno = guscioFinto((m, p) => setImmediate(() => p.emit('message', { tipo: 'cu-disegni-pronti', segno: false }))); const b = aiutanteFinto(ambiente);
  const prima = Date.now();
  await creaDisegniGuscio({ impostazione: impostazioneFinta(), processo: senzaSegno, ambiente, attesaMs: 60_000 }).avvolgi(b.cliente).apri();
  assert.ok(Date.now() - prima < 5000, 'il guscio ha detto di no: nessuna attesa');
  assert.deepEqual(b.avvii, ['col suo cursore']);
});

test('CU-DISEGNI-08 un aiutante a riposo col suo cursore si chiude e riparte senza; uno al lavoro non si tocca', async () => {
  const ambiente = {}; const processo = guscioFinto(guscioCheDisegna(ambiente)); const a = aiutanteFinto(ambiente, { vivo: true });
  const cliente = creaDisegniGuscio({ impostazione: impostazioneFinta(), processo, ambiente, attesaMs: 2000 }).avvolgi(a.cliente);
  await cliente.apri();
  assert.deepEqual([a.chiusure, a.avvii], [1, ['senza cursore']]);
  const rilascia = cliente.compito(); await giro();
  delete ambiente.TALOS_SEGNO_ACCESO;
  await cliente.apri();
  assert.equal(a.chiusure, 1, 'un secondo giro a compito in corso passa dritto');
  rilascia();
});

test('CU-DISEGNI-09 un aiutante che non parte non lascia i disegni accesi; senza un guscio non c è niente da fare', async () => {
  const ambiente = {}; const processo = guscioFinto(guscioCheDisegna(ambiente)); const a = aiutanteFinto(ambiente, { fallisce: true });
  const cliente = creaDisegniGuscio({ impostazione: impostazioneFinta(), processo, ambiente, attesaMs: 2000 }).avvolgi(a.cliente);
  await assert.rejects(cliente.apri(), /impronta/u);
  await giro(); await giro();
  assert.deepEqual(processo.mandati.at(-1), { tipo: 'cu-disegni', attivi: false });
  assert.equal(creaDisegniGuscio({ impostazione: impostazioneFinta(), processo: new EventEmitter() }), null, 'il server da solo o nel browser');
});

test('CU-DISEGNI-10 montato: il server dà l impostazione alle porte e un compito chiesto con l uso del computer SPENTO non dice niente al guscio', async (t) => {
  const f = file(t); const imp = creaImpostazioneComputerUse({ file: f });
  const processo = guscioFinto(); const a = aiutanteFinto({});
  const porte = porteDelComputerUse({ fileLuoghi: `${f}.luoghi`, acceso: imp.acceso, aiutante: a.cliente, disegni: imp, guscio: processo });
  const sessione = { testoDellaPersona: 'apri', chiediModello: async () => { throw new Error('mai'); }, chiediDomanda: async () => null, emetti: () => {}, fermato: () => null };
  const esito = await porte.perNucleo.ospiteComputerUseFn('computer_use', { task: 'open Notepad' }, { fase: 'esegui', toolCallId: 'x', livelloAccesso: 'accesso-pieno', sessione });
  await giro();
  assert.deepEqual([esito.ok, processo.mandati, a.avvii], [false, [], []]);
  assert.equal(processo.listenerCount('message'), 1, 'le porte ascoltano il guscio');
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(server, /disegni: impostazioneComputerUse/u);
});
