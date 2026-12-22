/*
 * Cura 0.2.9 (giudice 19/12/2026 08:20): «Risposta interrotta» con Gemini via OpenRouter quando il nucleo manda PIÙ messaggi `system`
 * (diagnosi C:/T/cu-sb/diagnosi-m8, sezione 4: 502 «Provider returned an empty response» 3 su 3 con tre system, 200 2 su 2 con uno).
 * Tre cose: (1) verso Google la testa diventa un system solo; (2) per ogni altro fornitore il corpo resta IDENTICO al byte (le impronte
 * sono quelle misurate sulla candidata d571f997f PRIMA della cura); (3) il messaggio del fornitore arriva coperto ai «Dettagli tecnici».
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { rifiutaPiuSistemi, unisciSistemiDiTesta, dettaglioDelFornitore, dettaglioPerLEvento } from '../src/sistema-unico.mjs';
import { erroreEsitoProviderIncerto } from '../src/provider-retry.mjs';
import { chiamaConRitenta } from '../src/kernel/talosHarness.mjs';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { spiegaErrore } from '../frontend/src/components/errori.js';
import { avviaSessione } from '../src/agent-service.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const CHIAVE = `sk-or-v1-${'a1b2c3d4'.repeat(8)}`;
const TRE = ['Sei TALOS.', 'Mappa della cartella: a.txt', 'Where you are: C:/x'];

test('SU-01: solo gli id di Google rifiutano più system', () => {
  for (const id of ['google/gemini-2.5-flash', 'google/gemini-2.5-flash-lite', 'google/gemma-3-27b-it', 'gemini-2.5-pro', ' Google/Gemini-3 ']) assert.equal(rifiutaPiuSistemi(id), true, id);
  for (const id of ['z-ai/glm-4.7', 'anthropic/claude-sonnet-4.5', 'openai/gpt-5-mini', 'x/google/gemini', 'my-gemini', '', null, undefined, 42]) assert.equal(rifiutaPiuSistemi(id), false, String(id));
});

test('SU-02: la testa di tre system diventa una, nello stesso ordine; il resto non si tocca', () => {
  const coda = [{ role: 'user', content: 'Ciao.' }, { role: 'system', content: 'nota dopo la testa' }];
  const messaggi = [...TRE.map((content) => ({ role: 'system', content })), ...coda];
  const uniti = unisciSistemiDiTesta(messaggi, 'google/gemini-2.5-flash');
  assert.deepEqual(uniti, [{ role: 'system', content: TRE.join('\n\n') }, ...coda]);
  assert.equal(uniti[1], coda[0], 'la coda è la stessa, non una copia');
  // al contrario: un altro modello, un system solo, una lista vuota o non lista ⇒ la STESSA lista
  assert.equal(unisciSistemiDiTesta(messaggi, 'z-ai/glm-4.7'), messaggi);
  const uno = [{ role: 'system', content: 'a' }, { role: 'user', content: 'b' }, { role: 'system', content: 'c' }];
  assert.equal(unisciSistemiDiTesta(uno, 'google/gemini-2.5-flash'), uno);
  assert.deepEqual(unisciSistemiDiTesta([{ role: 'system', content: 'a' }, { role: 'system', content: 'b' }, { role: 'user', content: 'c' }], 'google/gemini-2.5-flash'),
    [{ role: 'system', content: 'a\n\nb' }, { role: 'user', content: 'c' }], 'anche due system in testa diventano uno');
  const assistente = { role: 'assistant', content: 'r' };
  assert.deepEqual(unisciSistemiDiTesta([{ role: 'system', content: 'a' }, { role: 'system', content: 'b' }, assistente], 'google/gemini-2.5-flash'),
    [{ role: 'system', content: 'a\n\nb' }, assistente], 'si uniscono solo i system, non chi viene dopo');
  assert.equal(unisciSistemiDiTesta([], 'google/gemini-2.5-flash').length, 0);
  assert.equal(unisciSistemiDiTesta(undefined, 'google/gemini-2.5-flash'), undefined);
  // un testo vuoto non lascia righe vuote doppie
  assert.deepEqual(unisciSistemiDiTesta([{ role: 'system', content: 'a' }, { role: 'system', content: '' }, { role: 'system', content: 'b' }], 'gemini-2.5-pro'),
    [{ role: 'system', content: 'a\n\nb' }]);
});

test('SU-03: col marcatore di cache del nucleo esce una parte sola col marcatore dell ultima parte che lo aveva', () => {
  const cc = { type: 'ephemeral' };
  const messaggi = [{ role: 'system', content: [{ type: 'text', text: 'lungo', cache_control: cc }] }, { role: 'system', content: 'mappa' },
    { role: 'system', content: [{ type: 'text', text: 'dove', cache_control: { type: 'ephemeral', ttl: '1h' } }] }, { role: 'user', content: 'x' }];
  assert.deepEqual(unisciSistemiDiTesta(messaggi, 'google/gemini-2.5-flash'),
    [{ role: 'system', content: [{ type: 'text', text: 'lungo\n\nmappa\n\ndove', cache_control: { type: 'ephemeral', ttl: '1h' } }] }, { role: 'user', content: 'x' }]);
  // parti senza marcatore: una parte sola, senza marcatore inventato
  const senza = [{ role: 'system', content: [{ type: 'text', text: 'a' }] }, { role: 'system', content: 'b' }];
  assert.deepEqual(unisciSistemiDiTesta(senza, 'google/gemini-2.5-flash'), [{ role: 'system', content: [{ type: 'text', text: 'a\n\nb' }] }]);
});

/** Il corpo che l'adattatore VERO manda alla rete, con tre system in testa. */
async function corpoInviato(sessione, sistemi = TRE) {
  const visti = [];
  const fetchFn = async (url, init) => { visti.push(String(init.body)); return new Response('Service unavailable', { status: 503 }); };
  const valori = new Map();
  const store = createProviderCredentialStore({ env: { ANTHROPIC_API_KEY: 'finta', OPENAI_API_KEY: 'finta', OPENROUTER_API_KEY: 'finta' },
    keyring: { get: (s, p) => valori.get(s + p) ?? null, set: (s, p, v) => valori.set(s + p, v), remove: (s, p) => valori.delete(s + p) } });
  for (const p of ['anthropic', 'openai', 'openrouter']) store.setRuntime(p, { endpoint: `http://127.0.0.1:9/${p}` });
  const trasporto = creaFetchMultiProvider(fetchFn, { providerStore: store, modelloSessione: sessione, fallbackProviders: [],
    onConsumoFornitore: async () => {}, onCambioFornitore: async () => {}, onAvviso: () => {},
    dipendenze: { leggiChiave: (p) => store.getKey(p), leggiRuntime: (p) => store.getRuntime(p) } });
  const messaggi = [...sistemi.map((content) => ({ role: 'system', content })), { role: 'user', content: 'Ciao.' }];
  await chiamaConRitenta({ modello: sessione, chiave: 'unused', messaggi, attrezzi: [], maxOutputTokens: 64, fetchDiRete: trasporto,
    dormi: async () => {}, caso: () => 0, tentativiMassimi: 1 }).catch(() => {});
  assert.equal(visti.length, 1, sessione);
  return visti[0];
}
const impronta = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

/* Le impronte del corpo misurate sulla candidata d571f997f PRIMA della cura (C:/T/cu-sb/cura-029-gemini/prima.json): Anthropic e OpenAI
   con i loro SDK, OpenRouter verso tre famiglie non di Google. Un byte diverso ⇒ la cura ha toccato chi non doveva. */
const PRIMA = {
  'anthropic:claude-sonnet-4-5': 'a65eb2dd9923b254',
  'openai:gpt-5-mini': '4a23942eaf69a6da',
  'openrouter:z-ai/glm-4.7': '6810c7e1a72a53d9',
  'openrouter:anthropic/claude-sonnet-4.5': '401c6f9bd080dbc5',
  'openrouter:openai/gpt-5-mini': 'd2a7150a7e1f2969',
};
const PRIMA_LUNGHI = {
  'anthropic:claude-sonnet-4-5': '463f90e96bce8dc9',
  'openai:gpt-5-mini': 'b5ea520d8e0ad02f',
  'openrouter:z-ai/glm-4.7': 'e994670f6dfaad22',
  'openrouter:anthropic/claude-sonnet-4.5': 'cc1da7690a84a805',
  'openrouter:openai/gpt-5-mini': '40ea84a9d179bd3f',
};

test('SU-04 (byte identico): per Anthropic, OpenAI e OpenRouter non Google il corpo è quello di prima, byte per byte', async () => {
  for (const [sessione, attesa] of Object.entries(PRIMA)) assert.equal(impronta(await corpoInviato(sessione)), attesa, sessione);
  const lungo = 'Regola. '.repeat(2500);
  for (const [sessione, attesa] of Object.entries(PRIMA_LUNGHI)) assert.equal(impronta(await corpoInviato(sessione, [lungo, TRE[1], TRE[2]])), attesa, `${sessione} lungo`);
});

test('SU-05 (prova rossa sulla candidata): verso google/… su OpenRouter parte UN system con i tre testi in ordine', async () => {
  const corpo = JSON.parse(await corpoInviato('openrouter:google/gemini-2.5-flash-lite'));
  assert.equal(corpo.model, 'google/gemini-2.5-flash-lite');
  const sistemi = corpo.messages.filter((m) => m.role === 'system');
  assert.equal(sistemi.length, 1, 'un system solo');
  assert.equal(corpo.messages[0].role, 'system');
  assert.equal(corpo.messages[0].content, TRE.join('\n\n'));
  assert.deepEqual(corpo.messages.slice(1), [{ role: 'user', content: 'Ciao.' }]);
  // la candidata mandava i tre system: il corpo di prima aveva impronta 9d7c6d2ba296854b
  assert.notEqual(impronta(JSON.stringify(corpo)), '9d7c6d2ba296854b');
});

test('SU-06: il dettaglio del fornitore è una riga coperta dai segreti, tagliata, e resta quando il nucleo ricostruisce l esito incerto', () => {
  const errore = { messaggioDelFornitore: `Provider returned an\n empty response (key ${CHIAVE})`, statoNelFlusso: 502, tipoDelFornitore: 'provider_error', causaDiTrasporto: 'PROVIDER_STREAM_ERROR' };
  const d = dettaglioDelFornitore(errore);
  assert.match(d, /^HTTP 502 · provider_error · Provider returned an empty response \(key .+\) · PROVIDER_STREAM_ERROR$/u);
  assert.equal(d.includes(CHIAVE), false, 'la chiave non passa');
  assert.equal(d.includes('a1b2c3d4a1b2c3d4'), false);
  // solo lo stato, solo il messaggio, niente di niente
  assert.equal(dettaglioDelFornitore({ statoNelFlusso: 429 }), 'HTTP 429');
  assert.equal(dettaglioDelFornitore({ messaggioDelFornitore: 'x' }), 'x');
  assert.equal(dettaglioDelFornitore({ causaDiTrasporto: 'PROVIDER_SILENCE' }), null);
  assert.equal(dettaglioDelFornitore(null), null);
  // un tipo o una causa che non sono nomi corti non passano; il messaggio si taglia a 300
  assert.equal(dettaglioDelFornitore({ messaggioDelFornitore: 'm', tipoDelFornitore: 'due parole', causaDiTrasporto: 'not a code' }), 'm');
  assert.equal(dettaglioDelFornitore({ messaggioDelFornitore: 'z'.repeat(500) }).length, 300);
  // la ricostruzione del nucleo (`erroreEsitoProviderIncerto(rotta)`) non lo perde
  const incerto = erroreEsitoProviderIncerto({ code: 'PROVIDER_OUTCOME_UNKNOWN', causaDiTrasporto: 'PROVIDER_STREAM_ERROR', dettaglioDelFornitore: d });
  assert.equal(incerto.dettaglioDelFornitore, d);
  assert.equal(Object.hasOwn(erroreEsitoProviderIncerto({ code: 'PROVIDER_SILENCE' }), 'dettaglioDelFornitore'), false);
  // per l'evento: ricoperto e tagliato a 400; niente campo se manca
  assert.deepEqual(dettaglioPerLEvento({ dettaglioDelFornitore: `boom ${CHIAVE}` }).dettaglioDelFornitore.includes(CHIAVE), false);
  assert.equal(dettaglioPerLEvento({ dettaglioDelFornitore: 'y'.repeat(900) }).dettaglioDelFornitore.length, 400);
  assert.deepEqual(dettaglioPerLEvento({}), {});
  assert.deepEqual(dettaglioPerLEvento({ dettaglioDelFornitore: '   ' }), {});
  assert.deepEqual(dettaglioPerLEvento({ dettaglioDelFornitore: 7 }), {});
});

test('SU-07: «Dettagli tecnici» mostra il dettaglio del fornitore in fondo, coperto, senza doppioni', () => {
  const d = 'HTTP 502 · provider_error · Provider returned an empty response · PROVIDER_STREAM_ERROR';
  const s = spiegaErrore('The provider response was interrupted and the outcome of the request is uncertain.', 'PROVIDER_OUTCOME_UNKNOWN', { dettaglioDelFornitore: d });
  assert.equal(s.id, 'esito-fornitore-incerto');
  assert.ok(s.tecnico.endsWith(` · ${d}`), s.tecnico);
  assert.ok(s.tecnico.startsWith('[PROVIDER_OUTCOME_UNKNOWN]'));
  // senza dettaglio il tecnico è quello di prima
  assert.equal(spiegaErrore('x', 'PROVIDER_OUTCOME_UNKNOWN').tecnico, '[PROVIDER_OUTCOME_UNKNOWN] x');
  // una chiave nel dettaglio non arriva allo schermo
  assert.equal(spiegaErrore('x', 'PROVIDER_OUTCOME_UNKNOWN', { dettaglioDelFornitore: `boom ${CHIAVE}` }).tecnico.includes(CHIAVE), false);
  // anche un errore sconosciuto porta il dettaglio; un dettaglio già nel testo non si ripete
  assert.equal(spiegaErrore('qualcosa di strano', 'NOPE_X', { dettaglioDelFornitore: 'HTTP 500' }).tecnico, 'qualcosa di strano · HTTP 500');
  assert.equal(spiegaErrore('', 'NOPE_X', { dettaglioDelFornitore: 'HTTP 500' }).tecnico, 'HTTP 500');
  assert.equal(spiegaErrore('gia HTTP 500 detto', 'NOPE_X', { dettaglioDelFornitore: 'HTTP 500' }).tecnico, 'gia HTTP 500 detto');
});

test('SU-08: il RunError salvato dalla sessione porta il dettaglio coperto (e niente campo quando manca)', async () => {
  const lancia = (errore) => async () => { throw Object.assign(errore, { messaggiDelGiro: [{ role: 'system', content: 's' }] }); };
  const eventi = [];
  await avviaSessione({ cartella: cartellaDiProva('talos-sistema-unico-'), task: { consegna: 'prova' }, modello: 'm', chiave: 'k', onEvento: (e) => { eventi.push(e); },
    talosLavoraFn: lancia(erroreEsitoProviderIncerto({ code: 'PROVIDER_OUTCOME_UNKNOWN', causaDiTrasporto: 'PROVIDER_STREAM_ERROR', dettaglioDelFornitore: `HTTP 502 · boom ${CHIAVE}` })) }).catch(() => {});
  const fine = eventi.find((e) => e.type === 'RunError');
  assert.equal(fine.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.match(fine.dettaglioDelFornitore, /^HTTP 502 · boom /u);
  assert.equal(fine.dettaglioDelFornitore.includes(CHIAVE), false, 'la chiave non arriva al disco');
  const altri = [];
  await avviaSessione({ cartella: cartellaDiProva('talos-sistema-unico-'), task: { consegna: 'prova' }, modello: 'm', chiave: 'k', onEvento: (e) => { altri.push(e); },
    talosLavoraFn: lancia(erroreEsitoProviderIncerto({ code: 'PROVIDER_SILENCE' })) }).catch(() => {});
  assert.equal(Object.hasOwn(altri.find((e) => e.type === 'RunError'), 'dettaglioDelFornitore'), false);
});
