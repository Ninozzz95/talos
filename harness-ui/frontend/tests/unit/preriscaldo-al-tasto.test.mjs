/*
 * PRT — VELOCITA V1.2 (riga 309), il preriscaldo della cache al tasto. Mentre la persona scrive, l interfaccia chiede al server di
 * preparare la cache del modello (`POST /api/v1/cache-prewarm`): una chiamata dopo 300 ms di quiete, mai entro 4 minuti dall ultimo giro,
 * mai entro 270 s dall ultimo preriscaldo della stessa sessione, mai a interruttore spento, mai senza sessione vera o con la casella vuota.
 * Orologio e timer finti: la prova non aspetta davvero. Il modulo si importa dentro le prove: sulla base ogni prova e rossa per conto suo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const attesa = () => new Promise((r) => setImmediate(r));
const crea = async (o) => (await import('../../src/components/preriscaldo-al-tasto.js')).creaPreriscaldoAlTasto(o);

function banco({ acceso = true, inviaRotto = false } = {}) {
  let adesso = 1_000_000;
  let prossimo = 1;
  const timer = new Map();
  const ascolti = [];
  const inviate = [];
  const letture = [];
  const b = {
    ora: () => adesso,
    imposta: (f, ms) => { const id = prossimo++; timer.set(id, { f, quando: adesso + ms }); return id; },
    annulla: (id) => { timer.delete(id); },
    invia: async (sessionId) => { inviate.push(sessionId); if (inviaRotto) throw new Error('rete giu'); return { esito: 'caldo' }; },
    fetchFn: async (url, opzioni = {}) => { letture.push([url, opzioni.method ?? 'GET']); return { ok: true, json: async () => ({ ok: true, data: { acceso } }) }; },
    documento: { documentElement: { addEventListener(tipo, f) { ascolti.push([tipo, f]); }, removeEventListener() {} } },
    inviate, letture, ascolti,
    /* fa passare il tempo e scatta i timer scaduti */
    scorri(ms) {
      adesso += ms;
      for (const [id, t] of [...timer]) if (t.quando <= adesso) { timer.delete(id); t.f(); }
    },
    cambia(nuovo) { for (const [tipo, f] of ascolti) if (tipo === 'talos:preriscaldo-cache') f({ detail: { acceso: nuovo } }); },
  };
  return b;
}
const scrivi = (p, sessionId, quanti = 10) => { for (let i = 1; i <= quanti; i += 1) p.alTasto({ sessionId, testo: 'ciao'.slice(0, 1 + (i % 4)) }); };

test('PRT-01 dieci tasti fanno una chiamata sola, dopo 300 ms di quiete, con la sessione vera', async () => {
  const b = banco();
  const p = await crea(b);
  await attesa();
  assert.deepEqual(b.letture, [['/api/v1/cache-prewarm-settings', 'GET']], 'l interruttore si legge una volta');
  scrivi(p, 'sess-1');
  b.scorri(299);
  assert.equal(b.inviate.length, 0, 'prima dei 300 ms di quiete nessuna chiamata');
  b.scorri(1);
  await attesa();
  assert.deepEqual(b.inviate, ['sess-1']);
  b.scorri(5_000);
  await attesa();
  assert.equal(b.inviate.length, 1);
  assert.equal(b.letture.length, 1, 'nessuna rilettura dell interruttore a ogni tasto');
});

test('PRT-02 interruttore spento: zero chiamate; riacceso dalla carta delle impostazioni, si riparte', async () => {
  const b = banco({ acceso: false });
  const p = await crea(b);
  await attesa();
  scrivi(p, 'sess-1');
  b.scorri(1_000);
  await attesa();
  assert.equal(b.inviate.length, 0);
  b.cambia(true);
  scrivi(p, 'sess-1');
  b.scorri(300);
  await attesa();
  assert.deepEqual(b.inviate, ['sess-1']);
});

test('PRT-03 giro appena fatto: zero chiamate per 4 minuti; dopo un preriscaldo, niente prima di 270 s', async () => {
  const b = banco();
  const p = await crea(b);
  await attesa();
  p.segnaGiro('sess-1');
  b.scorri(60_000);
  scrivi(p, 'sess-1');
  b.scorri(1_000);
  await attesa();
  assert.equal(b.inviate.length, 0, 'un minuto dopo il giro la cache e ancora calda');
  b.scorri(180_000); // 4 minuti dal giro
  scrivi(p, 'sess-1');
  b.scorri(300);
  await attesa();
  assert.deepEqual(b.inviate, ['sess-1'], 'passati 4 minuti dal giro, si preriscalda');
  b.scorri(250_000); // 250 s dopo il preriscaldo: oltre i 4 minuti, sotto i 270 s
  scrivi(p, 'sess-1');
  b.scorri(300);
  await attesa();
  assert.equal(b.inviate.length, 1, 'tetto di 270 s per sessione');
  b.scorri(20_000);
  scrivi(p, 'sess-1');
  b.scorri(300);
  await attesa();
  assert.deepEqual(b.inviate, ['sess-1', 'sess-1']);
  scrivi(p, 'sess-2');
  b.scorri(300);
  await attesa();
  assert.deepEqual(b.inviate, ['sess-1', 'sess-1', 'sess-2'], 'il tetto vale sessione per sessione');
});

test('PRT-04 casella vuota o nessuna sessione: zero chiamate; un errore della rete si tace', async () => {
  const b = banco({ inviaRotto: true });
  const p = await crea(b);
  await attesa();
  for (let i = 0; i < 5; i += 1) p.alTasto({ sessionId: 'sess-1', testo: '   ' });
  for (let i = 0; i < 5; i += 1) p.alTasto({ sessionId: null, testo: 'ciao' });
  p.alTasto({ sessionId: '', testo: 'ciao' });
  b.scorri(1_000);
  await attesa();
  assert.equal(b.inviate.length, 0);
  scrivi(p, 'sess-1');
  p.alTasto({ sessionId: 'sess-1', testo: '' }); // la persona cancella tutto prima dei 300 ms
  b.scorri(300);
  await attesa();
  assert.equal(b.inviate.length, 0, 'la casella svuotata ferma la chiamata in attesa');
  scrivi(p, 'sess-1');
  assert.doesNotThrow(() => b.scorri(300));
  await attesa();
  assert.deepEqual(b.inviate, ['sess-1'], 'la chiamata parte e il suo errore non esce');
});

test('PRT-05 lettura dell interruttore fallita: nessuna chiamata, nessun errore', async () => {
  const b = banco();
  b.fetchFn = async () => { throw new Error('rete giu'); };
  const p = await crea(b);
  await attesa();
  scrivi(p, 'sess-1');
  b.scorri(1_000);
  await attesa();
  assert.equal(b.inviate.length, 0);
});
