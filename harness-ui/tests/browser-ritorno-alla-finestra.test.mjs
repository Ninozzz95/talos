import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

import { createHttpApp } from '../src/http-app.mjs';
import { creaGestoreBrowserVivo } from '../src/browser-sessione-viva.mjs';
import { avviaBrowserVivo, creaClientCdp, trovaChromium } from '../src/browser-vivo.mjs';
import { creaCollegamentoBrowser } from '../frontend/src/components/browser-collegamento.js';

/*
 * Browser, fase 1, punto 1 (20/12/2026) — il percorso VERO: un Chromium di sistema senza finestra, la rotta vera, il filo vero della
 *   pagina di TALOS (`creaCollegamentoBrowser`). Di finto ci sono solo il documento che dice «nascosta/visibile» e un `EventSource`
 *   minimo su `fetch`, perché Node non lo ha. La persona scrive in un modulo, copre la finestra, torna: il modulo è ancora pieno.
 */
const trovato = trovaChromium();
const aspettaChe = async (cosa, che, ms = 15_000) => {
  const fine = Date.now() + ms;
  for (;;) {
    const esito = await cosa();
    if (esito) return esito;
    if (Date.now() > fine) throw new Error(`non è successo: ${che}`);
    await new Promise((ok) => setTimeout(ok, 50));
  }
};
const ascolta = async (t, mano) => {
  const server = createServer(mano);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }));
  return `http://127.0.0.1:${server.address().port}`;
};
function bersaglio(extra = {}) {
  const mani = new Map();
  return {
    ...extra,
    addEventListener: (tipo, f) => mani.set(tipo, [...(mani.get(tipo) || []), f]),
    removeEventListener: (tipo, f) => mani.set(tipo, (mani.get(tipo) || []).filter((x) => x !== f)),
    lancia: (tipo) => (mani.get(tipo) || []).forEach((f) => f({ type: tipo })),
  };
}
const classeFlusso = (base) => class {
  constructor(url) {
    this.stop = new AbortController();
    (async () => {
      const risposta = await fetch(base + url, { signal: this.stop.signal });
      const testo = new TextDecoder(); let resto = '';
      for await (const pezzo of risposta.body) {
        resto += testo.decode(pezzo, { stream: true });
        const eventi = resto.split('\n\n'); resto = eventi.pop();
        for (const e of eventi) {
          const dati = e.split('\n').filter((r) => r.startsWith('data:')).map((r) => r.slice(5).trim()).join('\n');
          if (dati) this.onmessage?.({ data: dati });
        }
      }
    })().catch(() => { if (!this.stop.signal.aborted) this.onerror?.(); });
  }
  close() { this.stop.abort(); }
};

test('BV-RITORNO-01: modulo compilato, finestra coperta e riaperta: stessa scheda, testo intatto, nessuna chiusura; `pagehide` chiude', { skip: trovato ? false : 'nessun Chromium su questo computer', timeout: 90_000 }, async (t) => {
  const cartellaProfilo = await mkdtemp(join(tmpdir(), 'talos-prova-ritorno-'));
  let caricamenti = 0;
  const sito = await ascolta(t, (req, res) => {
    if (req.url !== '/modulo') { res.writeHead(404).end(); return; }
    caricamenti += 1;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Modulo</title><input id="nome" autofocus style="position:fixed;left:0;top:0;width:400px;height:80px">');
  });
  let cdp = null;
  const gestore = creaGestoreBrowserVivo({
    cartellaProfilo,
    avviaFn: avviaBrowserVivo,
    clientFn: (socket) => { cdp = creaClientCdp(socket); return cdp; },
    connettiFn: (wsUrl) => new Promise((ok, ko) => {
      const socket = new WebSocket(wsUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
      socket.once('open', () => ok(socket)); socket.once('error', ko);
    }),
  });
  t.after(async () => { await gestore.spegni(); await rm(cartellaProfilo, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}); });

  const richieste = [];
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, browserVivo: gestore });
  const base = await ascolta(t, (req, res) => { richieste.push(`${req.method} ${req.url.split('?')[0].split('/').pop()}`); app(req, res); });
  const manda = async (rotta, corpo) => {
    const r = await fetch(`${base}/api/v1/browser/vivo/${rotta}?sessione=s1`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify(corpo) });
    assert.equal(r.status < 300, true, `${rotta}: ${r.status} ${await r.clone().text()}`);
    return r.json();
  };

  const documento = bersaglio({ visibilityState: 'visible' });
  const finestra = bersaglio();
  const fotogrammi = []; let assenti = 0; const usciti = [];
  const filo = creaCollegamentoBrowser({
    sessione: 's1', documento, finestra, EventSourceFn: classeFlusso(base),
    navigatore: { sendBeacon: (url) => { usciti.push(fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', origin: base } })); return true; } },
    suMessaggio: (m) => { if (m.dati) fotogrammi.push(m); }, suAssente: () => { assenti += 1; },
  });
  t.after(() => filo.chiudi());

  await manda('apri', { url: `${sito}/modulo`, larghezza: 800, altezza: 600 });
  filo.avvia();
  await aspettaChe(() => fotogrammi.length > 0, 'il primo fotogramma');
  const scheda = () => cdp.invia('Target.getTargets').then((x) => x.targetInfos.filter((y) => y.type === 'page' && y.url.endsWith('/modulo')).map((y) => y.targetId));
  const prima = await scheda();
  assert.equal(prima.length, 1);

  await manda('gesto', { tipo: 'clic', x: 100, y: 40 });
  for (const lettera of 'ciao') await manda('gesto', { tipo: 'tasto', chiave: lettera, testo: lettera });
  // si legge da un collegamento proprio di lettura alla STESSA scheda, senza passare da TALOS
  const { sessionId } = await cdp.invia('Target.attachToTarget', { targetId: prima[0], flatten: true });
  const valore = async () => (await cdp.invia('Runtime.evaluate', { expression: 'document.getElementById("nome").value', returnByValue: true }, sessionId)).result.value;
  assert.equal(await aspettaChe(valore, 'il testo scritto'), 'ciao');

  documento.visibilityState = 'hidden'; documento.lancia('visibilitychange');
  await aspettaChe(() => gestore.stato().schede[0]?.trasmette === false, 'la trasmissione si ferma');
  const aFermo = fotogrammi.length;
  await new Promise((ok) => setTimeout(ok, 400));
  assert.equal(fotogrammi.length, aFermo, 'nascosta: nessun fotogramma');

  documento.visibilityState = 'visible'; documento.lancia('visibilitychange');
  await aspettaChe(() => fotogrammi.length > aFermo, 'i fotogrammi riprendono');
  assert.deepEqual(await scheda(), prima, 'la stessa scheda, non una nuova');
  assert.equal(await valore(), 'ciao', 'il modulo è come lo si era lasciato');
  assert.equal(caricamenti, 1, 'la pagina non è stata ricaricata');
  assert.equal(assenti, 0);
  assert.deepEqual(richieste.filter((r) => r.endsWith('chiudi')), [], 'nessuna richiesta di chiusura');
  assert.equal(richieste.filter((r) => r === 'GET schermo').length, 2);

  finestra.lancia('pagehide');
  await Promise.all(usciti);
  assert.deepEqual(richieste.filter((r) => r.endsWith('chiudi')), ['POST chiudi']);
  await aspettaChe(() => gestore.stato().finestraAperta === false, 'il Chromium si chiude');
});
