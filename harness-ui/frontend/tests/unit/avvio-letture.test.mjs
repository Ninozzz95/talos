/* 0.2.10, fast start, second round: the reads of the start travel once, and never bring old data after it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDIRIZZO_SESSIONI as ELENCO, anticipaSessioni, chiudiLettureAvvio, conLettureAvvio, unaInVolo } from '../../src/services/letture-avvio.js';
import { riapriConversazione } from '../../src/app/riapertura.js';

/** A page whose server counts the requests and answers with the state of that moment. */
function pagina({ stato = 200, rotto = false, ...resto } = {}) {
  const p = { chieste: [], versione: 1, ...resto };
  p.fetch = async (url, init) => {
    p.chieste.push(`${init?.method ?? 'GET'} ${url}`);
    const corpo = JSON.stringify({ versione: p.versione });
    if (rotto && p.chieste.length === 1) throw new TypeError('rete');
    return new Response(corpo, { status: p.chieste.length === 1 ? stato : 200 });
  };
  return p;
}
const letto = async (r) => (await (await r).json()).versione;

test('the start asks for the list once, whoever asks for it', async () => {
  const p = pagina(); anticipaSessioni(p); anticipaSessioni(p);
  const chiama = conLettureAvvio({ finestra: p });
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => letto(chiama(ELENCO)))), [1, 1, 1]);
  assert.deepEqual(p.chieste, [`GET ${ELENCO}`]);
  await chiama('/api/v1/notifications'); assert.equal(p.chieste.length, 2, 'the other addresses are not touched');
});
test('after the start an update asked by an event is a new request with the new data; a write closes the start too', async () => {
  for (const fine of [async (p) => chiudiLettureAvvio(p), async (p, chiama) => { await chiama('/api/v1/sessions/a/runs', { method: 'POST' }); }]) {
    const p = pagina(); anticipaSessioni(p); const chiama = conLettureAvvio({ finestra: p });
    assert.equal(await letto(chiama(ELENCO)), 1);
    await fine(p, chiama); p.versione = 2;
    assert.equal(await letto(chiama(ELENCO)), 2, 'old data after the start');
  }
});
test('a refused or broken early read is thrown away: the normal request decides', async () => {
  for (const guasto of [{ stato: 401 }, { stato: 500 }, { rotto: true }]) {
    const p = pagina(guasto); anticipaSessioni(p);
    assert.equal((await conLettureAvvio({ finestra: p })(ELENCO)).status, 200); assert.equal(p.chieste.length, 2);
  }
});
test('the phone and the pages with another server never ask early; who cancelled gets its own error', async () => {
  for (const altro of [{ __talosHarnessHost: {} }, { __talosHarnessApiBase: 'http://x' }]) { const p = pagina(altro); anticipaSessioni(p); assert.deepEqual(p.chieste, []); }
  const p = pagina(); anticipaSessioni(p); const c = new AbortController(); c.abort();
  await assert.rejects(conLettureAvvio({ finestra: p })(ELENCO, { signal: c.signal }), { name: 'AbortError' });
});
test('four cards, one request, four readable copies; the next one is fresh', async () => {
  const p = pagina(); const chiama = unaInVolo(p.fetch);
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map(() => letto(chiama('/c')))), [1, 1, 1, 1]); assert.equal(p.chieste.length, 1);
  p.versione = 2; assert.equal(await letto(chiama('/c')), 2);
  const altri = unaInVolo(p.fetch); p.chieste.length = 0; const c = new AbortController();
  await Promise.all([altri('/a'), altri('/b'), altri('/a', { signal: c.signal })]); assert.equal(p.chieste.length, 3);
});
test('a read that left before or during a write is never handed to who asks after it', async () => {
  const aperte = []; let versione = 1;
  const chiama = unaInVolo((url, init) => { const v = versione; return new Promise((ok) => aperte.push(() => ok(new Response(JSON.stringify({ versione: init?.method ? 0 : v }))))); });
  const prima = chiama('/c'); const scrittura = chiama('/c', { method: 'POST' }); const durante = chiama('/c');
  versione = 2; aperte[1](); await scrittura;
  const dopo = chiama('/c'); assert.equal(aperte.length, 4); aperte.forEach((f) => f());
  assert.deepEqual([await letto(prima), await letto(durante), await letto(dopo)], [1, 1, 2]);
});
test('a failed shared read fails for all and is not kept', async () => {
  let n = 0; const chiama = unaInVolo(async () => { n += 1; if (n === 1) throw new Error('giu'); return new Response('{"versione":7}'); });
  const esiti = await Promise.allSettled([chiama('/c'), chiama('/c')]); assert.deepEqual(esiti.map((e) => e.status), ['rejected', 'rejected']);
  assert.equal(await letto(chiama('/c')), 7);
});

/** The reopening, with the two answers in the hands of the test. */
function scena({ attuale = () => true } = {}) {
  const s = { aperte: [], completate: [], chiesti: [] };
  const elenco = Promise.withResolvers(); const esiste = Promise.withResolvers(); const respiro = Promise.withResolvers();
  Object.assign(s, { elenco, esiste, respiro, esito: riapriConversazione({ id: 'a', leggiElenco: () => elenco.promise, esiste: (id) => { s.chiesti.push(id); return esiste.promise; },
    attuale, apri: (r) => s.aperte.push(r), completa: (r) => s.completate.push(r), respiro: () => respiro.promise }) });
  return s;
}
const RIGA = { sessionId: 'a', nome: 'uno' }; const giro = () => new Promise((ok) => setTimeout(ok, 5));

test('the conversation opens from its identifier before the list arrives, and the row completes it', async () => {
  const s = scena(); s.respiro.resolve(); s.esiste.resolve({});
  assert.equal(await s.esito, 'aperta'); assert.deepEqual([s.aperte, s.completate], [[null], []]);
  s.elenco.resolve({ items: [{ sessionId: 'b' }, RIGA] }); await giro();
  assert.deepEqual([s.aperte, s.completate], [[null], [RIGA]], 'opened once, completed once');
});
test('a list already here opens with its row and asks nothing more', async () => {
  const s = scena(); s.elenco.resolve({ items: [RIGA] });
  assert.equal(await s.esito, 'aperta'); assert.deepEqual([s.aperte, s.completate, s.chiesti], [[RIGA], [], []]);
});
test('a conversation that no longer exists never opens: the list decides, as before', async () => {
  const s = scena(); s.respiro.resolve(); await giro(); s.esiste.reject(Object.assign(new Error('404'), { status: 404 })); await giro();
  assert.deepEqual(s.aperte, []); s.elenco.resolve({ items: [{ sessionId: 'b' }] });
  assert.equal(await s.esito, 'sparita'); assert.deepEqual([s.aperte, s.completate], [[], []]);
});
test('an unreadable list is the error of before; after an early opening it closes nothing', async () => {
  const s = scena(); s.respiro.resolve(); await giro(); s.esiste.reject(new Error('x')); s.elenco.reject(new Error('giu'));
  await assert.rejects(s.esito, /giu/u); assert.deepEqual(s.aperte, []);
  const t = scena(); t.respiro.resolve(); t.esiste.resolve({}); assert.equal(await t.esito, 'aperta');
  t.elenco.reject(new Error('giu')); await giro(); assert.deepEqual([t.aperte, t.completate], [[null], []]);
});
test('who has already gone elsewhere is not brought back', async () => {
  const s = scena({ attuale: () => false }); s.respiro.resolve(); s.esiste.resolve({});
  assert.equal(await s.esito, 'superata'); assert.deepEqual(s.aperte, []);
});
test('the page uses them: early read in the head, closed at the start, cards on one shared read', () => {
  const leggi = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
  assert.match(leggi('avvio.js'), /anticipaSessioni\(/u);
  const app = leggi('legacy/app.js'); assert.match(app, /fetchFn: conLettureAvvio\(\)/u); assert.match(app, /void aggiornaElencoSessioniReali\(\);\r?\n\s*chiudiLettureAvvio\(\);/u, 'the start is closed in the same task that asked for the list'); assert.match(app, /await riapriConversazione\(/u);
  assert.match(leggi('main.js'), /const fetchCarte = unaInVolo\(/u);
});
