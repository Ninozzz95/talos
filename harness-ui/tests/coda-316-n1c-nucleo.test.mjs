/*
 * Riga 316, lotto N1c: il taglio all'ultimo passo, il taglio col percorso nativo Anthropic attraverso l'adattatore, il motivo dello
 * sfondo letto dal modello, e l'impostazione `messageDuringRun` (file e rotta).
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';

import { createHttpApp } from '../src/http-app.mjs';
import { creaImpostazioneMessaggiDuranteIlLavoro } from '../src/impostazione-messaggi-durante-il-lavoro.mjs';
import { chiHaMessoInSfondo, creaCorrezioneDelGiro, MOTIVO_SFONDO_DEL_MESSAGGIO } from '../src/kernel/correzione-del-giro.mjs';
import { MOTIVO_SFONDO_DELLA_RIGA, talosLavora } from '../src/kernel/talosHarness.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const enc = new TextEncoder();
/** I passi sono pezzi già scritti o funzioni; dopo l'ultimo il flusso resta muto finché non lo taglia qualcuno. */
function flusso(...passi) {
  let i = 0;
  return () => new Response(new ReadableStream({
    pull(c) {
      while (i < passi.length) {
        const passo = passi[i]; i += 1;
        if (typeof passo !== 'function') { c.enqueue(enc.encode(passo)); return undefined; }
        passo(c);
      }
      return new Promise(() => {});
    },
  }, { highWaterMark: 0 }), { headers: { 'content-type': 'text/event-stream' } });
}
const riga = (f) => `data: ${typeof f === 'string' ? f : JSON.stringify(f)}\n\n`;
const testo = (t) => riga({ choices: [{ delta: { content: t } }] });
const intero = (t) => flusso(testo(t), riga({ choices: [{ delta: {}, finish_reason: 'stop' }] }), riga('[DONE]'));
const evento = (type, dati = {}) => `event: ${type}\ndata: ${JSON.stringify({ type, ...dati })}\n\n`;
const scritto = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
const volte = (corpo, frase) => corpo.messages.filter((m) => scritto(m).includes(frase)).length;

function vai(b, extra) {
  return talosLavora({
    cartella: cartellaDiProva('talos-316-n1c-nucleo-'), task: { consegna: 'riepiloga il lavoro' }, modello: 'x', chiave: 'y', attesaRitentaMassimaMs: 1,
    onDelta: () => {}, codaMessaggiFn: () => b.coda.shift() ?? null, correzioneDelGiro: b.correzione,
    fetchDiRete: async (_url, init) => {
      b.corpi.push(JSON.parse(init.body));
      return (b.risposte[b.corpi.length - 1] ?? assert.fail(`richiesta ${b.corpi.length} non prevista`))();
    },
    ...extra,
  });
}
const nuovo = (risposte) => {
  const b = { coda: [], corpi: [], esiti: [], correzione: creaCorrezioneDelGiro() };
  b.correggi = (voce) => () => { b.coda.push(voce); b.esiti.push(b.correzione.chiedi()); };
  b.risposte = risposte(b);
  return b;
};

test('N1C-K1 — taglio all’ULTIMO passo: il messaggio letto ha la sua risposta', async () => {
  const b = nuovo((k) => [flusso(testo('Parte uno'), k.correggi('cambia strada')), intero('Strada nuova.')]);
  const esito = await vai(b, { _giriMassimiInterno: 1 });
  assert.deepEqual(b.esiti, ['tagliata']);
  assert.equal(b.corpi.length, 2, 'il modello lo legge');
  assert.equal(volte(b.corpi[1], 'cambia strada'), 1);
  assert.equal(esito.detto, 'Strada nuova.');
});

test('N1C-K2 — AL CONTRARIO: ogni messaggio consegnato vale un passo per rispondere, non un tetto tolto', async () => {
  const chiama = (id) => flusso(riga({ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name: 'elenca', arguments: '{"percorso":"."}' } }] } }] }),
    riga({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] }), riga('[DONE]'));
  const b = nuovo((k) => [flusso(testo('Parte uno'), k.correggi('guarda la cartella')), chiama('c1'), chiama('c2'), chiama('c3'), intero('basta'), intero('basta')]);
  await vai(b, { _giriMassimiInterno: 1 });
  const passiConStrumenti = b.corpi.at(-1).messages.filter((m) => m.role === 'tool').length;
  assert.ok(passiConStrumenti <= 1, `il tetto vale ancora: ${passiConStrumenti} passi in più`);
});

test('N1C-K8 — il tetto dei passi lo alza SOLO la persona: uscite di sfondo a ripetizione si fermano al tetto, un suo messaggio ha risposta', async () => {
  const chiama = () => flusso(riga({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'elenca', arguments: '{"percorso":"."}' } }] } }] }),
    riga({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] }), riga('[DONE]'));
  const sfondo = 'exit 0 — un comando in sfondo è finito';
  const risposte = (passo) => () => Array.from({ length: 12 }, passo);
  /** Una voce per passo, per otto passi: ben oltre il tetto di 2, ma la prova finisce anche col guasto. */
  const aOgniPasso = (b, voce) => { const dati = new Set(); return () => { const n = b.corpi.length; if (n > 8 || dati.has(n)) return null; dati.add(n); return voce; }; };
  /** Al primo passo un'uscita di sfondo tiene aperto il giro, al secondo (l'ultimo) si guarda `b.coda`. */
  const alSecondo = (b) => { let primo = true; return () => {
    if (b.corpi.length === 1 && primo) { primo = false; return 'exit 0 — il primo sfondo'; }
    return b.corpi.length === 2 ? b.coda.shift() ?? null : null;
  }; };
  for (const [nome, passo] of [['fine turno', () => intero('visto')], ['fra gli strumenti', chiama]]) {
    for (const voce of [sfondo, { testo: sfondo }, { testo: sfondo, dallaPersona: false }]) {
      const b = nuovo(risposte(passo));
      await vai(b, { _giriMassimiInterno: 2, codaMessaggiFn: aOgniPasso(b, voce) });
      assert.equal(b.corpi.length, 2, `${nome}: ${JSON.stringify(voce)}`);
    }
    const b = nuovo(risposte(passo));
    b.coda.push({ testo: 'e questo?', dallaPersona: true });
    await vai(b, { _giriMassimiInterno: 2, codaMessaggiFn: alSecondo(b) });
    assert.equal(b.corpi.length, 3, `${nome}: un messaggio della persona all’ultimo passo vale un passo, uno solo`);
    assert.equal(volte(b.corpi[2], 'e questo?'), 1);
  }
  // «Invia ora» sul risultato di uno sfondo, senza segno della persona: è una correzione, quindi ha la sua risposta.
  for (const [nome, passo] of [['fine turno', () => intero('visto')], ['fra gli strumenti', chiama]]) {
    const b = nuovo(risposte(passo));
    let chiesta = false;
    await vai(b, { _giriMassimiInterno: 2, codaMessaggiFn: alSecondo(b),
      onGiro: (e) => { if (e.tipo === 'risposta' && b.corpi.length === 2 && !chiesta) { chiesta = true; b.correggi(sfondo)(); } } });
    assert.deepEqual(b.esiti, ['aspetta'], nome);
    assert.equal(b.corpi.length, 3, `${nome}: correzione in attesa`);
    assert.equal(volte(b.corpi[2], sfondo), 1);
  }
});

test('N1C-K3 —percorso nativo Anthropic attraverso l’adattatore: testo e ragionamento firmato a metà, consumo depositato una volta', async () => {
  const consumi = []; const valori = new Map(); const uscite = [];
  const store = createProviderCredentialStore({ env: { ANTHROPIC_API_KEY: 'finta' }, keyring: {
    get: (s, p) => valori.get(s + p) ?? null, set: (s, p, v) => valori.set(s + p, v), remove: (s, p) => valori.delete(s + p),
  } });
  const inizio = (id, entrati) => evento('message_start', { message: { id, type: 'message', role: 'assistant', model: 'claude-haiku-4-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: entrati, output_tokens: 1 } } });
  const b = nuovo((k) => [
    flusso(inizio('m1', 17),
      evento('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }),
      evento('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'RAGIONO-A-META' } }),
      evento('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'FIRMA-A-META' } }),
      evento('content_block_stop', { index: 0 }),
      evento('content_block_start', { index: 1, content_block: { type: 'text', text: '' } }),
      evento('content_block_delta', { index: 1, delta: { type: 'text_delta', text: 'Parte uno' } }),
      // il taglio arriva quando il ciclo ha già letto il testo: lo dice `onDelta`, sotto
    ),
    flusso(inizio('m2', 23),
      evento('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
      evento('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Strada nuova.' } }),
      evento('content_block_stop', { index: 0 }),
      evento('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 4 } }),
      evento('message_stop'), (c) => c.close()),
  ]);
  const rete = async (_url, init) => {
    uscite.push(JSON.parse(init.body));
    return (b.risposte[uscite.length - 1] ?? assert.fail(`richiesta ${uscite.length} non prevista`))();
  };
  const esito = await vai(b, {
    modello: 'anthropic:claude-haiku-4-5', chiave: 'finta',
    onDelta: (d) => { if (d.tipo === 'testo' && b.esiti.length === 0) { b.esiti.push('in volo'); queueMicrotask(() => { b.coda.push('cambia strada'); b.esiti[0] = b.correzione.chiedi(); }); } },
    fetchDiRete: creaFetchMultiProvider(rete, {
      providerStore: store, dipendenze: { leggiChiave: (p) => store.getKey(p), leggiRuntime: (p) => store.getRuntime(p) },
      onConsumoFornitore: (e) => consumi.push(e),
    }),
  });
  assert.deepEqual(b.esiti, ['tagliata']);
  assert.equal(uscite.length, 2, 'nessun secondo tentativo');
  const seconda = JSON.stringify(uscite[1].messages);
  assert.doesNotMatch(seconda, /RAGIONO-A-META|FIRMA-A-META/u, 'un ragionamento a metà non torna mai, nemmeno firmato');
  assert.equal(seconda.split('Parte uno').length - 1, 1);
  assert.equal(seconda.split('cambia strada').length - 1, 1);
  assert.equal(uscite[1].messages.at(-1).role, 'user', 'nessun prefill');
  assert.equal(esito.detto, 'Strada nuova.');
  assert.deepEqual(consumi.map((c) => [c.provider, c.esito]), [['anthropic', 'interrotto'], ['anthropic', consumi[1]?.esito]], 'una volta per richiesta');
  assert.notEqual(consumi[1].esito, 'interrotto');
  assert.equal(consumi[0].usage, null, 'il conto di un flusso interrotto non arriva dall’adattatore: nessun numero inventato');
  assert.match(JSON.stringify(consumi[1].usage), /23/u);
});

test('N1C-K4 — chi ha messo in sfondo si legge dal segnale; un motivo sconosciuto resta quello di sempre', () => {
  const con = (motivo) => { const c = new AbortController(); c.abort(motivo); return chiHaMessoInSfondo(c.signal); };
  assert.equal(con(MOTIVO_SFONDO_DEL_MESSAGGIO), 'messaggio');
  assert.equal(con(MOTIVO_SFONDO_DELLA_RIGA), 'persona');
  assert.equal(con(undefined), 'persona');
  assert.equal(chiHaMessoInSfondo(null), 'persona');
});

test('N1C-K5 — l’impostazione: di serie «subito», si salva, si rilegge, e un valore ignoto sul disco vale «subito»', async () => {
  const file = join(cartellaDiProva('talos-316-n1c-imp-'), 'm.json');
  const avvisi = [];
  const nuova = () => creaImpostazioneMessaggiDuranteIlLavoro({ file, avvisa: (a) => avvisi.push(a) });
  assert.equal(nuova().valore(), 'subito');
  assert.deepEqual(avvisi, [], 'un file che non c’è ancora non è un guasto');
  const una = nuova();
  assert.deepEqual(await una.scrivi({ messageDuringRun: 'fine' }), { messageDuringRun: 'fine' });
  assert.equal(una.valore(), 'fine');
  assert.equal(nuova().valore(), 'fine', 'dopo il riavvio');
  await assert.rejects(una.scrivi({ messageDuringRun: 'domani' }), { code: 'QUERY_INVALID' });
  assert.equal(una.valore(), 'fine');
  writeFileSync(file, readFileSync(file, 'utf8').replace('"fine"', '"domani"'));
  assert.equal(nuova().valore(), 'subito');
  writeFileSync(file, 'non è json');
  assert.deepEqual(await nuova().leggi(), { messageDuringRun: 'subito' });
  assert.equal(avvisi.length, 2);
});

test('N1C-K6 — GET e POST /api/v1/message-during-run-settings; corpo sbagliato 400, altra origine 403, senza archivio 503', async (t) => {
  const impostazioneMessaggi = creaImpostazioneMessaggiDuranteIlLavoro({ file: join(cartellaDiProva('talos-316-n1c-http-'), 'm.json'), avvisa: () => {} });
  const apri = async (opzioni) => {
    const server = createServer(createHttpApp({ senzaGettone: 'prove', ...opzioni }));
    await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
    t.after(() => new Promise((r) => { server.close(r); }));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const origine = await apri({ impostazioneMessaggi });
  const base = `${origine}/api/v1/message-during-run-settings`;
  const manda = (corpo, da = { origin: origine, 'sec-fetch-site': 'same-origin' }) => fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', ...da }, body: JSON.stringify(corpo) });
  assert.deepEqual((await (await fetch(base)).json()).data, { messageDuringRun: 'subito' });
  const salvata = await manda({ messageDuringRun: 'fine' });
  assert.equal(salvata.status, 200);
  assert.deepEqual((await salvata.json()).data, { messageDuringRun: 'fine' });
  for (const corpo of [{}, { messageDuringRun: 'domani' }, { messageDuringRun: true }, { messageDuringRun: 'subito', altro: 1 }, { acceso: true }]) {
    assert.equal((await manda(corpo)).status, 400, JSON.stringify(corpo));
  }
  assert.equal((await manda({ messageDuringRun: 'subito' }, { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal(impostazioneMessaggi.valore(), 'fine');
  const senza = await fetch(`${await apri({})}/api/v1/message-during-run-settings`);
  assert.equal(senza.status, 503);
  assert.equal((await senza.json()).error.code, 'CHAT_SETTINGS_UNAVAILABLE');
});

test('N1C-K7 — la rotta /queue/invia passa `consegna` com’è, e quando manca la risposta è quella di prima', async (t) => {
  let esito = { ok: true, modo: 'reindirizzato', coda: { voci: [], inPausa: false }, consegna: 'dopo-il-passo' };
  const server = createServer(createHttpApp({ senzaGettone: 'prove', sessionRegistry: { inviaDallaCoda: async () => esito } }));
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  t.after(() => new Promise((r) => { server.close(r); }));
  const origine = `http://127.0.0.1:${server.address().port}`;
  const manda = async () => (await (await fetch(`${origine}/api/v1/sessions/s1/queue/invia`, { method: 'POST',
    headers: { 'content-type': 'application/json', origin: origine, 'sec-fetch-site': 'same-origin' }, body: '{"id":"v1"}' })).json()).data;
  assert.deepEqual(await manda(), esito);
  esito = { ok: true, modo: 'ripreso', coda: { voci: [], inPausa: false } };
  assert.deepEqual(await manda(), esito);
});
