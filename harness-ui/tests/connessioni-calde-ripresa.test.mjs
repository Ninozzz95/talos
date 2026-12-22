/*
 * VELOCITA V1.2, rischio nuovo (riga 309 dell owner, 18/12/2026): il keep-alive lungo e il socket chiuso dal fornitore.
 *
 * Con 60 s di keep-alive il cliente tiene un socket che il fornitore puo aver deciso di chiudere. Se la chiusura del
 * server incrocia il POST del giro (il FIN e ancora in viaggio quando il giro parte), undici non ripete un POST e il
 * giro cade con «other side closed»: prima, con i 4 s di serie, il socket era gia buttato.
 *
 * Il finto fornitore qui sotto e un server TCP grezzo: chiude un socket inattivo da 5 s nel momento in cui ci arriva
 * una richiesta, cioe il caso peggiore della corsa, in modo deterministico. Con `Keep-Alive: timeout=5` undici deve
 * lasciare il socket da se (keepAliveTimeoutThreshold); senza, deve ripetere UNA volta su un socket nuovo, e solo se
 * del giro non e arrivato ancora niente.
 *
 * Rete esterna bloccata: ogni fetch verso un host che non sia 127.0.0.1 fa cadere la prova.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { dispatcherDiGenerazione } from '../src/generation-idle.mjs';

const fetchVero = globalThis.fetch;
const fetchSoloLocale = (url, init) => {
  const host = new URL(typeof url === 'string' || url instanceof URL ? url : url.url).hostname;
  if (host !== '127.0.0.1') throw new Error(`rete esterna bloccata nella prova: ${host}`);
  return fetchVero(url, init);
};

const CORPO_SSE = 'data: {"ok":true}\n\ndata: [DONE]\n\n';
const INATTIVITA_DEL_SERVER_MS = 5_000;

async function fintoFornitore({ conIntestazione = false, cadeDopoLaTesta = 0, cadeAllaConnessione = 0 } = {}) {
  const stato = { connessioni: 0, ricevute: 0, chiuseInCorsa: 0, corpi: [] };
  const aperti = new Set();
  const server = createServer((socket) => {
    stato.connessioni += 1;
    const numero = stato.connessioni;
    aperti.add(socket);
    socket.on('close', () => aperti.delete(socket));
    let ultima = Date.now();
    let accumulo = Buffer.alloc(0);
    socket.on('error', () => {});
    socket.on('data', (pezzo) => {
      accumulo = Buffer.concat([accumulo, pezzo]);
      for (;;) {
        const fine = accumulo.indexOf('\r\n\r\n');
        if (fine < 0) return;
        const testa = accumulo.subarray(0, fine).toString('latin1');
        const lunghezza = Number(/content-length:\s*(\d+)/i.exec(testa)?.[1] ?? 0);
        if (accumulo.length < fine + 4 + lunghezza) return;
        stato.ricevute += 1;
        stato.corpi.push(accumulo.subarray(fine + 4, fine + 4 + lunghezza).toString());
        accumulo = accumulo.subarray(fine + 4 + lunghezza);
        /* Un socket appena aperto che cade col POST gia tutto in mano al fornitore: forse il giro e partito, e si paga. */
        if (numero === cadeAllaConnessione) { socket.destroy(); return; }
        /* La chiusura per inattivita incrocia la richiesta: il server non risponde e chiude. */
        if (Date.now() - ultima >= INATTIVITA_DEL_SERVER_MS) { stato.chiuseInCorsa += 1; socket.destroy(); return; }
        const keepAlive = conIntestazione ? `keep-alive: timeout=${INATTIVITA_DEL_SERVER_MS / 1000}\r\n` : '';
        if (stato.ricevute === cadeDopoLaTesta) {
          /* Il fornitore ha cominciato a rispondere (quindi il giro e partito e si paga), poi la rete cade. */
          socket.write(`HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncontent-length: 1000\r\n${keepAlive}\r\ndata: {"ok"`);
          setTimeout(() => socket.destroy(), 20);
          return;
        }
        socket.write(`HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncontent-length: ${Buffer.byteLength(CORPO_SSE)}\r\n${keepAlive}\r\n${CORPO_SSE}`);
        ultima = Date.now();
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { stato, origine: `http://127.0.0.1:${server.address().port}`, chiudi: () => new Promise((r) => { for (const s of aperti) s.destroy(); server.close(r); }) };
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function giro(origine, dispatcher, n) {
  const risposta = await fetchSoloLocale(`${origine}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'finto', giro: n }), dispatcher,
  });
  return risposta.text();
}

test('senza Keep-Alive del server: il giro dopo 5,2 s di pausa NON cade, una ripetizione su un socket nuovo', { timeout: 30_000 }, async () => {
  const fornitore = await fintoFornitore();
  try {
    /* Un tetto mai usato da altre prove: un dispatcher nuovo, col suo pool vuoto. */
    const dispatcher = dispatcherDiGenerazione({ limiteMs: 555_000 });
    assert.equal(await giro(fornitore.origine, dispatcher, 1), CORPO_SSE);
    await pausa(INATTIVITA_DEL_SERVER_MS + 200);
    assert.equal(await giro(fornitore.origine, dispatcher, 2), CORPO_SSE, 'il secondo giro deve arrivare');
    assert.equal(fornitore.stato.chiuseInCorsa, 1, 'la corsa e avvenuta davvero');
    assert.equal(fornitore.stato.connessioni, 2);
    /* La ripetizione rimanda lo stesso corpo, byte per byte. */
    assert.deepEqual(fornitore.stato.corpi, ['{"model":"finto","giro":1}', '{"model":"finto","giro":2}', '{"model":"finto","giro":2}']);
  } finally {
    await fornitore.chiudi();
  }
});

test('con Keep-Alive: timeout=5 il cliente lascia il socket da se (keepAliveTimeoutThreshold), nessuna corsa', { timeout: 30_000 }, async () => {
  const fornitore = await fintoFornitore({ conIntestazione: true });
  try {
    const dispatcher = dispatcherDiGenerazione({ limiteMs: 556_000 });
    assert.equal(await giro(fornitore.origine, dispatcher, 1), CORPO_SSE);
    await pausa(INATTIVITA_DEL_SERVER_MS + 200);
    assert.equal(await giro(fornitore.origine, dispatcher, 2), CORPO_SSE);
    assert.equal(fornitore.stato.chiuseInCorsa, 0, 'il cliente non ha riusato un socket scaduto');
    assert.equal(fornitore.stato.ricevute, 2);
  } finally {
    await fornitore.chiudi();
  }
});

test('una risposta gia cominciata NON si ripete mai: il giro e partito, ripeterlo costerebbe due volte', { timeout: 30_000 }, async () => {
  const fornitore = await fintoFornitore({ cadeDopoLaTesta: 1 });
  try {
    const dispatcher = dispatcherDiGenerazione({ limiteMs: 557_000 });
    await assert.rejects(giro(fornitore.origine, dispatcher, 1), { name: 'TypeError', message: 'terminated' });
    await pausa(200);
    assert.equal(fornitore.stato.ricevute, 1, 'un solo POST arrivato al fornitore');
  } finally {
    await fornitore.chiudi();
  }
});

test('una risposta gia cominciata sul socket CALDO non si ripete: conta che il fornitore ha gia cominciato', { timeout: 30_000 }, async () => {
  const fornitore = await fintoFornitore({ cadeDopoLaTesta: 2 });
  try {
    const dispatcher = dispatcherDiGenerazione({ limiteMs: 560_000 });
    assert.equal(await giro(fornitore.origine, dispatcher, 1), CORPO_SSE);
    await pausa(100);
    await assert.rejects(giro(fornitore.origine, dispatcher, 2), { name: 'TypeError', message: 'terminated' });
    await pausa(200);
    assert.equal(fornitore.stato.connessioni, 1, 'premessa: il secondo giro usa il socket del primo');
    assert.equal(fornitore.stato.ricevute, 2, 'due giri, due POST');
  } finally {
    await fornitore.chiudi();
  }
});

/* 20/12/2026: la ripetizione vale solo per la corsa di un socket GIA usato. Su uno nuovo il POST ricevuto e un esito ignoto. */
test('un socket APPENA APERTO che cade dopo il POST NON si ripete: il fornitore puo averlo gia preso', { timeout: 30_000 }, async () => {
  const fornitore = await fintoFornitore({ cadeAllaConnessione: 1 });
  try {
    const dispatcher = dispatcherDiGenerazione({ limiteMs: 558_000 });
    await assert.rejects(giro(fornitore.origine, dispatcher, 1), { name: 'TypeError', message: 'fetch failed' });
    await pausa(200);
    assert.deepEqual(fornitore.stato.corpi, ['{"model":"finto","giro":1}'], 'un solo POST arrivato al fornitore');
    assert.equal(fornitore.stato.connessioni, 1);
  } finally {
    await fornitore.chiudi();
  }
});

test('due giri insieme, uno sul socket caldo e uno su un socket nuovo che cade: quello nuovo non si ripete', { timeout: 30_000 }, async () => {
  const fornitore = await fintoFornitore({ cadeAllaConnessione: 2 });
  try {
    const dispatcher = dispatcherDiGenerazione({ limiteMs: 559_000 });
    assert.equal(await giro(fornitore.origine, dispatcher, 1), CORPO_SSE);
    await pausa(100); // il pool rimette in fila il socket appena liberato solo un attimo dopo la fine della risposta
    const esiti = await Promise.allSettled([giro(fornitore.origine, dispatcher, 2), giro(fornitore.origine, dispatcher, 3)]);
    await pausa(200);
    assert.equal(fornitore.stato.connessioni, 2, 'premessa: il secondo giro ha aperto un socket suo');
    assert.deepEqual(esiti.map((e) => e.status).sort(), ['fulfilled', 'rejected']);
    assert.equal(fornitore.stato.ricevute, 3, 'tre giri, tre POST: nessuno rimandato');
  } finally {
    await fornitore.chiudi();
  }
});
