/*
 * 0.2.10: prima di un input del mouse vero il server fa togliere la barra del computer use dal bersaglio (`barra-fuori-strada.mjs`). Qui il cliente avvolto
 *   da `creaDisegniGuscio`, col guscio finto; lo spostamento vero sta in `desktop/tests/bolla-scansa.test.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { creaDisegniGuscio } from '../src/computer-use/disegni-guscio.mjs';

const ZONA = { x: 960, y: 1000, w: 80, h: 24 };
const CONOSCE = { tipo: 'cu-disegni-pronti', segno: false, barra: 7100 };

/** `guscio(m, p)` risponde ai messaggi della barra; `pronti`: che cosa dice quando i disegni sono pronti. */
function banco({ guscio = () => {}, pronti = CONOSCE, attesaBarraMs = 40 } = {}) {
  const diario = []; const processo = new EventEmitter();
  let disegni = true; const seguaci = [];
  processo.send = (m) => {
    if (m.tipo === 'cu-disegni') { if (m.attivi) setImmediate(() => processo.emit('message', pronti)); return true; }
    diario.push(m.finita ? 'finita' : 'evita'); guscio(m, processo); return true;
  };
  let compiti = 0; let vivo = false;
  const cliente = {
    stato: () => ({ vivo, compiti }), chiudi() { vivo = false; }, async apri() { vivo = true; return { ok: true }; },
    compito() { compiti += 1; return () => { compiti -= 1; }; },
    async chiama(...a) { diario.push(`input:${a[0]}`); return { ok: true, argomenti: a }; },
  };
  const impostazione = { disegni: () => disegni, quandoCambia: (f) => { seguaci.push(f); } };
  const avvolto = creaDisegniGuscio({ impostazione, processo, ambiente: {}, attesaMs: 60, attesaBarraMs }).avvolgi(cliente);
  return { avvolto, diario, processo, spegni() { disegni = false; for (const f of seguaci) f(); }, async comincia() { const fine = avvolto.compito(); await avvolto.apri(); return fine; } };
}
const libera = (m, p) => { if (!m.finita) setImmediate(() => p.emit('message', { tipo: 'cu-barra-pronta', id: m.id, libero: true, barra: 7100 })); };

test('CU-BARRA-01 l input parte solo dopo la risposta del guscio, e dopo si dice «finita»; gli argomenti passano intatti', async () => {
  const chieste = []; const b = banco({ guscio: (m, p) => { chieste.push(m); libera(m, p); } }); await b.comincia();
  const controlla = () => true; const s = new AbortController().signal;
  const r = await b.avvolto.chiama('click', { a: 1 }, s, controlla, ZONA);
  assert.deepEqual(b.diario, ['evita', 'input:click', 'finita']);
  assert.deepEqual(r.argomenti, ['click', { a: 1 }, s, controlla]);
  assert.deepEqual(chieste[0].evita, ZONA); assert.equal(chieste[0].id, chieste[1].id);
  assert.equal(b.avvolto.barra(), 7100);
});

test('CU-BARRA-02 senza zona, fuori da un compito o a disegni spenti non si chiede niente e l input parte subito', async () => {
  const b = banco({ guscio: libera });
  await b.avvolto.chiama('click', {}, undefined, undefined, ZONA); assert.equal(b.avvolto.barra?.(), null, 'nessun compito');
  await b.comincia();
  await b.avvolto.chiama('press_key', {}); await b.avvolto.chiama('click', {}, undefined, undefined, null);
  b.spegni(); await b.avvolto.chiama('click', {}, undefined, undefined, ZONA);
  assert.deepEqual(b.diario, ['input:click', 'input:press_key', 'input:click', 'input:click']); assert.equal(b.avvolto.barra(), null);
});

test('CU-BARRA-03 un guscio di prima di questa cura non risponde: si aspetta una volta sola e il compito non fallisce mai', async () => {
  const b = banco({ pronti: { tipo: 'cu-disegni-pronti', segno: false } }); await b.comincia();
  for (let i = 0; i < 3; i += 1) assert.equal((await b.avvolto.chiama('click', {}, undefined, undefined, ZONA)).ok, true);
  assert.deepEqual(b.diario, ['evita', 'input:click', 'finita', 'input:click', 'input:click']); assert.equal(b.avvolto.barra(), null, 'e la guardia di prima resta');
});

test('CU-BARRA-04 un guscio che risponde sempre e questa volta tace o dice no: l input NON parte, senza contare come fallimento, e si chiude con «finita»', async () => {
  for (const guscio of [() => {}, (m, p) => { if (!m.finita) p.emit('message', { tipo: 'cu-barra-pronta', id: m.id, libero: false, barra: 7100 }); }]) {
    const b = banco({ guscio }); await b.comincia();
    assert.deepEqual(await b.avvolto.chiama('click', {}, undefined, undefined, ZONA), { ok: false, errore: 'barra-in-mezzo', dispatched: false, barra: true });
    assert.deepEqual(b.diario, ['evita', 'finita']);
  }
});

test('CU-BARRA-05 Esc (o il tempo) durante l attesa: subito fermo e niente input; disegni spenti durante l attesa: l input parte', async () => {
  const ferma = new AbortController(); const b = banco({ guscio: (m) => { if (!m.finita) setImmediate(() => ferma.abort()); }, attesaBarraMs: 5000 }); await b.comincia();
  assert.deepEqual(await b.avvolto.chiama('click', {}, ferma.signal, undefined, ZONA), { ok: false, errore: 'aborted', dispatched: false });
  assert.deepEqual(b.diario, ['evita', 'finita']);
  const c = banco({ guscio: (m) => { if (!m.finita) setImmediate(() => c.spegni()); }, attesaBarraMs: 5000 }); await c.comincia();
  assert.equal((await c.avvolto.chiama('click', {}, undefined, undefined, ZONA)).ok, true);
});

test('CU-BARRA-06 dove arriva il mouse vero: clic, scorrimento e testo su un elemento; niente per i tasti e per il sottofondo', async () => {
  const { zonaDellInput } = await import('../src/computer-use/barra-fuori-strada.mjs');
  const finestra = { x: 100, y: 100, width: 800, height: 600 }; const davanti = { delivery_mode: 'foreground' };
  const tutta = { x: 100, y: 100, w: 800, h: 600, ovunque: true };
  assert.deepEqual(zonaDellInput('click', davanti, { x: 300, y: 200 }, finestra), { x: 300, y: 200, w: 0, h: 0 });
  assert.deepEqual(zonaDellInput('click', davanti, { x: 300, y: 200, w: 50, h: 20 }, finestra), { x: 300, y: 200, w: 50, h: 20 });
  assert.deepEqual(zonaDellInput('click', davanti, { x: 300, y: 2000, w: 50, h: 20 }, finestra), tutta, 'fuori: cua lo porta in vista, il punto vero non si sa');
  assert.deepEqual(zonaDellInput('click', davanti, null, finestra), tutta);
  assert.deepEqual(zonaDellInput('scroll', davanti, null, finestra), { x: 500, y: 400, w: 0, h: 0 });
  assert.deepEqual(zonaDellInput('type_text', { ...davanti, element_token: 's1' }, { x: 300, y: 200, w: 5, h: 5 }, finestra), { x: 300, y: 200, w: 5, h: 5 });
  for (const [nome, args] of [['type_text', davanti], ['press_key', davanti], ['hotkey', davanti], ['list_windows', {}], ['click', { delivery_mode: 'background' }]]) assert.equal(zonaDellInput(nome, args, null, finestra), null, nome);
});
