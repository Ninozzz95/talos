/*
 * Riga 316, lotto N1b: il segnale di correzione. Si taglia SOLO la richiesta al modello in corso; il testo già scritto resta in
 * storia, la coda viene consegnata, lo stesso giro continua. Fornitore finto, nessun tempo fisso: il flusso è pilotato passo per
 * passo (il passo dopo gira solo quando il nucleo ha digerito quello prima) e un flusso muto lo chiudono solo il taglio o lo Stop.
 */
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import test from 'node:test';

import {
  creaCorrezioneDelGiro, FRASE_CHIAMATA_CORRETTA, NOTA_CONTINUA_DOPO_CORREZIONE,
} from '../src/kernel/correzione-del-giro.mjs';
import { chiamaConRitenta, talosLavora } from '../src/kernel/talosHarness.mjs';
import { nativeProviderResponse } from '../src/native-provider-adapter.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const enc = new TextEncoder();
const riga = (f) => enc.encode(`data: ${typeof f === 'string' ? f : JSON.stringify(f)}\n\n`);
const testo = (t) => ({ choices: [{ delta: { content: t } }] });
const fine = { choices: [{ delta: {}, finish_reason: 'stop' }] };
const FATTO = '[DONE]';
const traffico = () => Object.assign(new Error('Troppo traffico presso il fornitore.'), { code: 'PROVIDER_REQUEST_ERROR', classe: 'traffico', transitorio: true });

/** Un passo è un fotogramma, oppure una funzione che gira in quel punto del flusso. Finiti i passi, il flusso resta muto. */
function flusso(...passi) {
  let i = 0;
  return () => new Response(new ReadableStream({
    pull(c) {
      while (i < passi.length) {
        const passo = passi[i]; i += 1;
        if (typeof passo !== 'function') { c.enqueue(riga(passo)); return undefined; }
        passo(c);
      }
      return new Promise(() => {});
    },
  }, { highWaterMark: 0 }));
}
const intero = (t) => flusso(testo(t), fine, FATTO);

/** Un giro con la sua coda, la sua correzione e la rete finta. */
function banco(costruisci, extra = {}) {
  const b = { coda: [], corpi: [], eventi: [], delta: [], esiti: [], correzione: creaCorrezioneDelGiro(), cartella: cartellaDiProva('talos-correzione-') };
  b.correggi = (voce) => { if (voce) b.coda.push(voce); b.esiti.push(b.correzione.chiedi()); };
  const risposte = costruisci(b);
  b.vai = () => talosLavora({
    cartella: b.cartella, task: { consegna: 'riepiloga il lavoro' }, modello: 'x', chiave: 'y', attesaRitentaMassimaMs: 1,
    onDelta: (d) => b.delta.push(d), onGiro: (e) => b.eventi.push(e), codaMessaggiFn: () => b.coda.shift() ?? null,
    correzioneDelGiro: b.correzione,
    fetchDiRete: async (_url, opzioni) => {
      b.corpi.push(JSON.parse(opzioni.body));
      const risposta = risposte[b.corpi.length - 1];
      assert.ok(risposta, `richiesta ${b.corpi.length} non prevista`);
      return risposta();
    },
    ...extra,
  });
  return b;
}
const storia = (corpo) => corpo.messages.filter((m) => m.role !== 'system');
const scritto = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
const volte = (messaggi, frase) => messaggi.filter((m) => scritto(m).includes(frase)).length;
const nessunRitentativo = (b) => assert.deepEqual(b.eventi.filter((e) => e.tipo === 'provider-retry'), []);

/** La storia vale per il formato compatibile: niente vuoti, niente chiamate orfane, l'ultima parola non è del modello. */
function storiaValida(corpo) {
  const m = storia(corpo);
  assert.notEqual(m.at(-1).role, 'assistant', 'nessun prefill');
  for (const voce of m) if (!voce.tool_calls) assert.ok(scritto(voce).trim(), `messaggio vuoto: ${JSON.stringify(voce)}`);
  const chieste = m.flatMap((v) => (v.tool_calls ?? []).map((c) => c.id));
  assert.deepEqual(m.filter((v) => v.role === 'tool').map((v) => v.tool_call_id).sort(), chieste.sort());
}
/** Lo stesso corpo come esce davvero verso Anthropic e verso OpenAI Responses. */
async function fili(corpo) {
  const usciti = {};
  for (const [provider, model] of [['anthropic', 'claude-haiku-4-5'], ['openai', 'gpt-5.5']]) {
    await assert.rejects(nativeProviderResponse({
      provider, model, apiKey: 'finta', body: { messages: corpo.messages, stream: false },
      fetchFn: async (_url, init) => { usciti[provider] = JSON.parse(init.body); throw new Error('solo cattura'); },
    }), { name: 'Error', message: 'solo cattura' }); // solo l'errore della rete finta: un corpo che non si costruisce è rosso
  }
  return usciti;
}

test('CORREZIONE-META: taglia a metà testo, il parziale resta una volta sola, la coda parte, lo stesso giro continua', async () => {
  const b = banco((k) => [
    flusso(testo('Parte uno'), testo(' e due'), () => k.correggi('cambia strada'), testo('MAI-VISTO')),
    intero('Strada nuova.'),
  ]);
  const esito = await b.vai();
  assert.deepEqual(b.esiti, ['tagliata']);
  assert.equal(b.corpi.length, 2);
  assert.equal(esito.comeFinita, 'concluso', 'non è un giro interrotto');
  const [parziale, voce] = storia(b.corpi[1]).slice(-2);
  assert.equal(parziale.role, 'assistant');
  assert.equal(parziale.content, 'Parte uno e due');
  assert.equal(voce.role, 'user');
  assert.match(scritto(voce), /cambia strada/u);
  assert.equal(volte(esito.messaggiFinali, 'Parte uno'), 1);
  assert.equal(volte(esito.messaggiFinali, 'cambia strada'), 1);
  assert.equal(JSON.stringify([esito.messaggiFinali, b.delta]).includes('MAI-VISTO'), false, 'dopo il taglio non entra più niente');
  assert.equal(b.eventi.filter((e) => e.tipo === 'risposta' && e.risposta.content === 'Parte uno e due').length, 1);
  nessunRitentativo(b);
  storiaValida(b.corpi[1]);
  assert.equal(b.correzione.chiedi(), 'niente', 'a giro finito non c\'è più niente da tagliare');
});

test('CORREZIONE-STESSO-PEZZO: chiesta mentre si legge un pezzo, i fotogrammi dopo nello stesso pezzo non entrano', async () => {
  const b = banco((k) => [
    flusso((c) => c.enqueue(enc.encode(['uno', 'DUE-MAI'].map((t) => `data: ${JSON.stringify(testo(t))}\n\n`).join('') + 'data: [DONE]\n\n'))),
    intero('ok'),
  ], { onDelta: (d) => { if (d.tipo === 'testo' && b.esiti.length === 0) b.correggi('subito'); } });
  const esito = await b.vai();
  assert.deepEqual(b.esiti, ['tagliata']);
  assert.equal(storia(b.corpi[1]).at(-2).content, 'uno');
  assert.equal(JSON.stringify(esito.messaggiFinali).includes('DUE-MAI'), false);
});

test('CORREZIONE-RAGIONAMENTO: un ragionamento a metà (anche firmato) si toglie intero', async () => {
  const pensiero = { choices: [{ delta: { reasoning: 'PENSIERO-A-META', reasoning_details: [{ type: 'reasoning.text', text: 'PENSIERO-A-META', signature: 'FIRMA-A-META', index: 0 }] } }] };
  for (const [nome, passi, atteso] of [['solo ragionamento', [pensiero], null], ['ragionamento e testo', [pensiero, testo('Visibile')], 'Visibile']]) {
    const b = banco((k) => [flusso(...passi, () => k.correggi('fermo, altro')), intero('ok')]);
    const esito = await b.vai();
    assert.deepEqual(b.esiti, ['tagliata'], nome);
    for (const uscita of [b.corpi[1], esito.messaggiFinali]) assert.doesNotMatch(JSON.stringify(uscita), /PENSIERO-A-META|FIRMA-A-META/u, nome);
    const assistenti = storia(b.corpi[1]).filter((m) => m.role === 'assistant').map((m) => m.content);
    assert.deepEqual(assistenti, atteso ? [atteso] : [], nome);
    storiaValida(b.corpi[1]);
  }
});

test('CORREZIONE-CHIAMATA-A-META: la chiamata incompleta non entra in storia, non parte, e a schermo si annulla dicendo perché', async () => {
  const b = banco((k) => [
    flusso(testo('Scrivo.'), { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'scrivi', arguments: '{"percorso":"a.txt","contenuto":"x' } }] } }] }, () => k.correggi('non scrivere')),
    intero('Non scrivo.'),
  ]);
  await b.vai();
  assert.deepEqual(b.esiti, ['tagliata']);
  assert.equal(JSON.stringify(b.corpi[1].messages).includes('call_1'), false);
  assert.equal(existsSync(join(b.cartella, 'a.txt')), false);
  const annullata = b.delta.find((d) => d.tipo === 'tool-annullato');
  assert.equal(annullata?.toolCallId, 'call_1');
  assert.equal(annullata.motivo, FRASE_CHIAMATA_CORRETTA);
  storiaValida(b.corpi[1]);
});

test('CORREZIONE-STRUMENTO-PARTITO: con una lettura già partita non si taglia; la risposta finisce, poi parte la coda', async () => {
  const lettura = (index, percorso) => ({ choices: [{ delta: { tool_calls: [{ index, id: `call_${index}`, function: { name: 'leggi', arguments: JSON.stringify({ percorso }) } }] } }] });
  const b = banco((k) => [
    flusso(lettura(0, 'a.txt'), lettura(1, 'b.txt'), () => k.correggi('guarda anche c'), { choices: [{ delta: {}, finish_reason: 'tool_calls' }] }, FATTO),
    intero('Letti.'),
  ]);
  writeFileSync(join(b.cartella, 'a.txt'), 'alfa\n'); writeFileSync(join(b.cartella, 'b.txt'), 'beta\n');
  const esito = await b.vai();
  assert.deepEqual(b.esiti, ['aspetta']);
  assert.equal(b.corpi.length, 2);
  assert.deepEqual(storia(b.corpi[1]).slice(-4).map((m) => m.role), ['assistant', 'tool', 'tool', 'user']);
  assert.match(scritto(storia(b.corpi[1]).at(-1)), /guarda anche c/u);
  assert.equal(volte(esito.messaggiFinali, 'guarda anche c'), 1);
  storiaValida(b.corpi[1]);
});

test('CORREZIONE-VUOTO: tagliata prima di ogni parola, nessun messaggio vuoto in storia', async () => {
  for (const passi of [[{ choices: [{ delta: { role: 'assistant' } }] }], [testo('  \n')], []]) {
    const b = banco((k) => [flusso(...passi, () => k.correggi('eccomi')), intero('ok')]);
    await b.vai();
    assert.deepEqual(b.esiti, ['tagliata']);
    assert.deepEqual(storia(b.corpi[1]).map((m) => m.role), [...storia(b.corpi[0]).map((m) => m.role), 'user']);
    storiaValida(b.corpi[1]);
  }
});

test('CORREZIONE-STOP: lo Stop vince prima, insieme, dopo il taglio e fra una voce e l\'altra; la coda resta alla persona', async () => {
  for (const quando of ['prima', 'insieme', 'dopo', 'fra le voci']) {
    const ferma = new AbortController();
    const b = banco((k) => [flusso(testo('A metà'), () => {
      if (quando === 'prima') ferma.abort();
      k.coda.push('una', 'due'); k.correggi();
      if (quando === 'insieme') ferma.abort();
    })], {
      segnaleStop: ferma.signal,
      onGiro: (e) => { if (quando === 'dopo' && e.tipo === 'risposta') ferma.abort(); },
      ...(quando === 'fra le voci' ? { codaMessaggiFn: () => { ferma.abort(); return b.coda.shift() ?? null; } } : {}),
    });
    const esito = await b.vai();
    assert.deepEqual(b.esiti, [quando === 'prima' ? 'niente' : 'tagliata'], quando);
    assert.equal(esito.comeFinita, 'fermato', quando);
    assert.equal(b.corpi.length, 1, `${quando}: nessuna richiesta dopo lo Stop`);
    assert.deepEqual(b.coda, quando === 'fra le voci' ? ['due'] : ['una', 'due'], quando);
    assert.equal(volte(esito.messaggiFinali, NOTA_CONTINUA_DOPO_CORREZIONE), 0, quando);
  }
});

test('CORREZIONE-DOPPIA: due vicine, una sola richiesta tagliata e nessuna persa; una più tardi taglia la richiesta nuova', async () => {
  const b = banco((k) => [
    flusso(testo('Uno'), () => { k.correggi('prima voce'); k.correggi('seconda voce'); }),
    flusso(testo('Due'), () => k.correggi('terza voce')),
    intero('Tre'),
  ]);
  const esito = await b.vai();
  assert.deepEqual(b.esiti, ['tagliata', 'aspetta', 'tagliata']);
  assert.equal(b.corpi.length, 3);
  assert.deepEqual(storia(b.corpi[1]).slice(-3).map((m) => m.role), ['assistant', 'user', 'user']);
  const ordine = ['Uno', 'prima voce', 'seconda voce', 'Due', 'terza voce', 'Tre'];
  assert.deepEqual(ordine.map((f) => volte(esito.messaggiFinali, f)), ordine.map(() => 1));
  const dove = ordine.map((f) => esito.messaggiFinali.findIndex((m) => scritto(m).includes(f)));
  assert.deepEqual(dove, [...dove].sort((x, y) => x - y));
  nessunRitentativo(b);
});

test('CORREZIONE-GIA-FINITA: risposta completa, non si taglia; le voci in attesa partono insieme nella richiesta dopo', async () => {
  const b = banco((k) => [
    flusso(testo('Tutto detto.'), fine, () => { k.correggi('ancora uno'); k.correggi('ancora due'); }, FATTO),
    intero('ok'),
  ]);
  const esito = await b.vai();
  assert.deepEqual(b.esiti, ['aspetta', 'aspetta']);
  assert.equal(b.corpi.length, 2);
  assert.deepEqual(storia(b.corpi[1]).slice(-3).map((m) => m.role), ['assistant', 'user', 'user']);
  assert.equal(volte(esito.messaggiFinali, 'Tutto detto.'), 1);
});

test('CORREZIONE-SENZA-CODA: niente da consegnare, il modello riprende e la storia non finisce su una risposta a metà', async () => {
  for (const extra of [{}, { codaMessaggiFn: undefined }, { codaMessaggiFn: () => { throw new Error('coda rotta'); } }]) {
    const b = banco((k) => [flusso(testo('Comincio'), () => k.correggi()), intero('e finisco')], extra);
    const esito = await b.vai();
    assert.deepEqual(b.esiti, ['tagliata']);
    assert.equal(esito.comeFinita, 'concluso');
    assert.equal(b.corpi.length, 2);
    assert.equal(storia(b.corpi[1]).at(-1).content, NOTA_CONTINUA_DOPO_CORREZIONE);
    storiaValida(b.corpi[1]);
  }
  const vuoto = banco((k) => [flusso(() => k.correggi()), intero('ok')]);
  await vuoto.vai();
  assert.deepEqual(vuoto.corpi[1].messages, vuoto.corpi[0].messages, 'niente scritto e niente in coda: la stessa richiesta');
});

test('CORREZIONE-NON-E-RETE: dodici tagli non consumano i tentativi, e una caduta nello stesso istante resta una correzione', async () => {
  const b = banco((k) => [
    ...Array.from({ length: 12 }, (_, i) => flusso(testo(`pezzo-${i}.`), () => k.correggi(`voce-${i}.`))),
    intero('fine'),
  ]);
  const esito = await b.vai();
  assert.equal(b.corpi.length, 13);
  assert.equal(esito.comeFinita, 'concluso');
  nessunRitentativo(b);

  const caduta = banco((k) => [flusso(testo('A metà'), (c) => { c.error(traffico()); k.correggi('cambia'); }), intero('ok')]);
  assert.equal((await caduta.vai()).comeFinita, 'concluso');
  assert.deepEqual(caduta.esiti, ['tagliata']);
  assert.equal(caduta.corpi.length, 2);
  nessunRitentativo(caduta);
});

test('CORREZIONE-PRIMA-DEL-FLUSSO: chiesta a richiesta partita ma flusso non aperto, taglia appena si apre', async () => {
  const b = banco((k) => [
    () => { k.correggi('ho cambiato idea'); return flusso(testo('MAI-VISTO'))(); },
    intero('ok'),
  ]);
  const esito = await b.vai();
  assert.deepEqual(b.esiti, ['aspetta']);
  assert.equal(b.corpi.length, 2);
  assert.match(scritto(storia(b.corpi[1]).at(-1)), /ho cambiato idea/u);
  assert.equal(JSON.stringify([esito.messaggiFinali, b.delta]).includes('MAI-VISTO'), false);
});

test('CORREZIONE-FORMATI: la storia dopo il taglio vale per Anthropic e per OpenAI Responses', async () => {
  const pensiero = { choices: [{ delta: { reasoning: 'PENSIERO-A-META', reasoning_details: [{ type: 'reasoning.text', text: 'PENSIERO-A-META', signature: 'FIRMA-A-META', index: 0 }] } }] };
  const casi = [
    ['testo, due voci', (k) => [flusso(pensiero, testo('Visibile'), () => { k.correggi('voce-uno'); k.correggi('voce-due'); }), intero('ok')], ['Visibile', 'voce-uno', 'voce-due']],
    ['vuoto', (k) => [flusso(pensiero, () => k.correggi('voce-uno')), intero('ok')], ['voce-uno']],
    ['senza coda', (k) => [flusso(testo('Visibile'), () => k.correggi()), intero('ok')], ['Visibile', 'cut off mid-stream to deliver']],
  ];
  for (const [nome, costruisci, frasi] of casi) {
    const b = banco(costruisci);
    await b.vai();
    const { anthropic, openai } = await fili(b.corpi[1]);
    const ruoli = anthropic.messages.map((m) => m.role);
    assert.equal(ruoli[0], 'user', nome); assert.equal(ruoli.at(-1), 'user', nome);
    ruoli.forEach((r, i) => assert.notEqual(r, ruoli[i - 1], `${nome}: ruoli alternati, ${ruoli}`));
    const voci = openai.input.filter((v) => v.role === 'user' || v.role === 'assistant');
    assert.equal(voci.at(-1).role, 'user', nome);
    for (const filo of [anthropic.messages, voci]) {
      const uscito = JSON.stringify(filo);
      const dove = frasi.map((f) => uscito.indexOf(f));
      assert.ok(dove.every((d) => d >= 0), `${nome}: ${uscito}`);
      assert.deepEqual(dove, [...dove].sort((x, y) => x - y), nome);
      assert.doesNotMatch(uscito, /PENSIERO-A-META|FIRMA-A-META/u, nome);
      assert.doesNotMatch(uscito, /"text":""/u, nome);
    }
  }
});

test('CORREZIONE-ADATTATORE: il consumo si conta come un flusso caduto, senza riserva, panchina né secondo tentativo', async (t) => {
  const richieste = []; const eventi = []; const consumi = []; const valori = new Map();
  const server = createServer(async (req, res) => {
    for await (const _ of req) { /* il corpo non serve */ }
    richieste.push(req.url);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(riga({ choices: [{ delta: { content: 'Parte uno' } }], usage: { prompt_tokens: 17, completion_tokens: 3 } }));
    // poi muto: lo chiude solo il taglio
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise((risolvi) => { server.closeAllConnections(); server.close(risolvi); }));
  const store = createProviderCredentialStore({ env: { DEEPSEEK_API_KEY: 'finta-deepseek', ZAI_API_KEY: 'finta-zai' }, keyring: {
    get: (s, p) => valori.get(s + p) ?? null, set: (s, p, v) => valori.set(s + p, v), remove: (s, p) => valori.delete(s + p),
  } });
  for (const p of ['deepseek', 'zai']) store.setRuntime(p, { endpoint: `http://127.0.0.1:${server.address().port}/${p}` });
  const f = creaFetchMultiProvider(fetch, {
    providerStore: store, dipendenze: { leggiChiave: (p) => store.getKey(p), leggiRuntime: (p) => store.getRuntime(p) },
    fallbackProviders: [{ provider: 'zai', model: 'glm-4.7-flash' }],
    onCambioFornitore: (e) => eventi.push(e), onAvviso: (e) => eventi.push(e), onConsumoFornitore: (e) => consumi.push(e),
  });
  const correzione = creaCorrezioneDelGiro();
  const esiti = [];
  const chiamata = { modello: 'deepseek:deepseek-chat', chiave: 'finta', messaggi: [{ role: 'user', content: 'ciao' }], attrezzi: [], dormi: async () => {}, caso: () => 0,
    correzioneDelGiro: correzione, onDelta: (d) => { if (d.tipo === 'testo') queueMicrotask(() => esiti.push(correzione.chiedi())); } };
  await assert.rejects(f.eseguiConFallback((aggiunte) => chiamaConRitenta({ ...chiamata, ...aggiunte }), chiamata), (errore) => {
    assert.equal(errore.correzioneDelGiro, true, 'l\'errore passa intatto fino al ciclo');
    assert.equal(errore.parziale.content, 'Parte uno');
    return true;
  });
  assert.deepEqual(esiti, ['tagliata']);
  assert.equal(richieste.length, 1);
  assert.deepEqual(eventi, []);
  assert.deepEqual(consumi.map((c) => [c.provider, c.esito]), [['deepseek', 'interrotto']]);
  assert.match(JSON.stringify(consumi[0].usage), /17/u);
  assert.equal(store.scegliChiave('deepseek')?.chiave, 'finta-deepseek', 'la chiave non va in panchina');
});
