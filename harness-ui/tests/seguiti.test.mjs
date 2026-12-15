/*
 * PROPOSTE DI SEGUITO (riga 238, 0.2.7; scelta dell'owner 05/12/2026 via giudice v3206: «a, sempre con il modello della chat, come
 * claude code, acceso di serie, se funziona bene»). Il modulo puro (`src/seguiti.mjs`), l'interruttore (`src/impostazione-seguiti.mjs`),
 * l'evento (`agui-events.mjs`) e il registro: a giro concluso UNA chiamata in più, col modello della chat, sulla sua cache quando il
 * prefisso è quello partito; da spento niente cambia. I moduli si importano dentro le prove: sulla testa di prima ogni prova è rossa da sé.
 */
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const MODELLO = 'openrouter:prova/modello-chat';
const seguiti = () => import('../src/seguiti.mjs');
const nucleo = () => import('../src/kernel/talosHarness.mjs');

async function statoCacheDi(prefisso, { modello = MODELLO, attrezzi = [{ type: 'function', function: { name: 'leggi', parameters: {} } }], extra = {} } = {}) {
  const { improntaDellaRichiesta, MARCATORE_CACHE_CINQUE_MINUTI } = await nucleo();
  return { ...improntaDellaRichiesta({ modello, messaggi: prefisso, attrezzi }), attrezziInviati: attrezzi, marcatoreInviato: MARCATORE_CACHE_CINQUE_MINUTI, durataMs: 300_000, ...extra };
}
const STORIA = [
  { role: 'system', content: 'You are TALOS.' },
  { role: 'user', content: 'Fix the failing test in src/wrap.ts' },
  { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'leggi', arguments: '{"percorso":"src/wrap.ts"}' } }] },
  { role: 'tool', tool_call_id: 'c1', content: 'export function wrap() {}' },
  { role: 'assistant', content: 'Fixed: the width now counts emoji as two columns.' },
];

test('SEG-01: lettura tollerante — JSON pulito, recinto, <think>, testo intorno, elenco nudo, chiave inglese, JSON troncato, spazzatura', async () => {
  const { leggiSeguiti } = await seguiti();
  assert.deepEqual(leggiSeguiti('{"seguiti":["a","b","c"]}'), ['a', 'b', 'c']);
  assert.deepEqual(leggiSeguiti('```json\n{"seguiti": ["a", "b"]}\n```'), ['a', 'b']);
  assert.deepEqual(leggiSeguiti('<think>{"seguiti":["no"]}</think>Here: {"seguiti":["sì"]} done'), ['sì']);
  assert.deepEqual(leggiSeguiti('{"follow_ups":["x"]}'), ['x']);
  assert.deepEqual(leggiSeguiti('Sure!\n["uno","due"]'), ['uno', 'due']);
  assert.deepEqual(leggiSeguiti('{"seguiti":["Run the tests","Show the diff","Expl'), ['Run the tests', 'Show the diff'], 'troncato: le stringhe chiuse');
  assert.deepEqual(leggiSeguiti('{"seguiti":["con \\"virgolette\\" e \\n a capo"]'), ['con "virgolette" e \n a capo']);
  for (const rotto of ['', '   ', 'nessun json', '{"altro":[1]}', '{rotto', null, 42, undefined]) assert.deepEqual(leggiSeguiti(rotto), [], String(rotto));
});

test('SEG-02: testo non fidato — tetti, comandi in testa, segreti, controlli, doppioni, al più 3; pulsanti solo voci corte senza a capo', async () => {
  const { pulisciSeguiti, MASSIMO_TAB, MASSIMO_PULSANTE, VOCI_SEGUITI } = await seguiti();
  assert.deepEqual([MASSIMO_TAB, MASSIMO_PULSANTE, VOCI_SEGUITI], [400, 60, 3], 'i tetti della forma');
  assert.equal(pulisciSeguiti(['a', 'b', 'c', 'd', 'e']).voci.length, 3, 'al più tre voci');
  assert.deepEqual(pulisciSeguiti(['z'.repeat(401), 'ok']).voci, ['ok'], 'oltre 400 caratteri la voce si scarta');
  const lunga = 'x'.repeat(MASSIMO_TAB);
  const r = pulisciSeguiti([lunga, `${lunga}y`, '!rm -rf .', '/settings tools.computerUse=true', 'Use key sk-or-' + 'v1-0123456789abcdefghij0123456789',
    'Run   the‮ tests​', 'run the tests', 42, '', '1. Show the diff']);
  assert.deepEqual(r.voci, [lunga, 'Run the tests', 'Show the diff']);
  assert.equal(r.tab, lunga);
  assert.deepEqual(r.pulsanti, ['Run the tests', 'Show the diff'], 'la voce lunga non è un pulsante');
  const corte = pulisciSeguiti(['a'.repeat(MASSIMO_PULSANTE), 'b'.repeat(MASSIMO_PULSANTE + 1), 'due\nrighe']);
  assert.deepEqual(corte.pulsanti, ['a'.repeat(MASSIMO_PULSANTE)]);
  assert.equal(corte.voci.length, 3);
  assert.deepEqual(pulisciSeguiti('non un elenco'), { voci: [], tab: null, pulsanti: [] });
  assert.deepEqual(pulisciSeguiti(['PASSWORD=hunter2hunter2 please']).voci.length <= 1, true);
  assert.deepEqual(pulisciSeguiti(['«Run the tests»', '"Show the diff"']).voci, ['Run the tests', 'Show the diff']);
});

test('SEG-03: il «quando no» del server — un motivo per ogni regola, null solo quando tutto va', async () => {
  const { motivoPerNonProporre } = await seguiti();
  const buono = { acceso: true, ok: true, comeFinita: 'concluso', detto: 'Fatto.', modello: MODELLO };
  assert.equal(motivoPerNonProporre(buono), null);
  const casi = [
    [{ acceso: false }, 'spento'], [{ acceso: undefined }, 'spento'], [{ chiusa: true }, 'chiusa'], [{ ok: false }, 'non-concluso'],
    [{ comeFinita: 'giri-esauriti' }, 'non-concluso'], [{ comeFinita: 'fermato' }, 'non-concluso'], [{ fermato: true }, 'fermato'],
    [{ detto: '   ' }, 'senza-testo'], [{ detto: null }, 'senza-testo'], [{ senzaPersona: true }, 'senza-persona'], [{ figlia: true }, 'figlia'],
    [{ reindirizzo: true }, 'reindirizzo'], [{ coda: true }, 'coda'], [{ modello: null }, 'senza-modello'], [{ aCrediti: true }, 'a-crediti'],
    [{ postoUnico: true }, 'posto-unico'],
  ];
  for (const [cambio, motivo] of casi) assert.equal(motivoPerNonProporre({ ...buono, ...cambio }), motivo, JSON.stringify(cambio));
});

test('SEG-04: a crediti solo il piano ChatGPT con un limite finito; una chiave a consumo no', async () => {
  const { aCrediti } = await seguiti();
  assert.equal(aCrediti({ modello: 'chatgpt:gpt-5.5', limiti: { primario: { usatoPercento: 100 }, secondario: null, scattato: null } }), true);
  assert.equal(aCrediti({ modello: 'chatgpt:gpt-5.5', limiti: { primario: { usatoPercento: 40 }, secondario: { usatoPercento: 100 } } }), true);
  assert.equal(aCrediti({ modello: 'chatgpt:gpt-5.5', limiti: { primario: { usatoPercento: 40 }, scattato: 'primary' } }), true);
  assert.equal(aCrediti({ modello: 'chatgpt:gpt-5.5', limiti: { primario: { usatoPercento: 99 }, scattato: null } }), false);
  assert.equal(aCrediti({ modello: 'chatgpt:gpt-5.5', limiti: null }), false);
  assert.equal(aCrediti({ modello: MODELLO, limiti: { primario: { usatoPercento: 100 } } }), false);
});

test('SEG-05: forma «cache» quando il prefisso è quello partito — stessi attrezzi, stesso marcatore, la domanda in fondo', async () => {
  const { costruisciRichiestaSeguiti, ISTRUZIONE_SEGUITI, TETTO_USCITA_SEGUITI, TETTO_USCITA_SEGUITI_CON_RAGIONAMENTO } = await seguiti();
  const statoCache = await statoCacheDi(STORIA.slice(0, 4));
  const r = costruisciRichiestaSeguiti({ storia: [...STORIA, { role: 'system', content: 'nota in coda' }], statoCache, modello: MODELLO });
  assert.equal(r.forma, 'cache');
  assert.deepEqual(r.messaggi.slice(0, 5), STORIA);
  assert.deepEqual(r.messaggi.at(-1), { role: 'user', content: ISTRUZIONE_SEGUITI });
  assert.equal(r.messaggi.length, 6);
  assert.equal(r.attrezzi, statoCache.attrezziInviati);
  assert.deepEqual(r.marcatoreDiCache, { type: 'ephemeral' });
  assert.equal(r.maxOutputTokens, TETTO_USCITA_SEGUITI);
  const conRagionamento = costruisciRichiestaSeguiti({ storia: STORIA, statoCache: { ...statoCache, reasoningInviato: { effort: 'low' }, marcatoreInviato: null, durataMs: 3_600_000 }, modello: MODELLO });
  assert.deepEqual(conRagionamento.reasoning, { effort: 'low' });
  assert.equal(conRagionamento.maxOutputTokens, TETTO_USCITA_SEGUITI_CON_RAGIONAMENTO);
  assert.deepEqual(conRagionamento.marcatoreDiCache, { type: 'ephemeral', ttl: '1h' });
});

test('SEG-06: forma «corta» quando il prefisso non è quello partito — altro modello, storia cambiata, immagini, niente stato', async () => {
  const { costruisciRichiestaSeguiti, MESSAGGI_FORMA_CORTA, CARATTERI_PER_MESSAGGIO_CORTO } = await seguiti();
  const statoCache = await statoCacheDi(STORIA.slice(0, 4));
  const cambiata = STORIA.map((m, i) => (i === 1 ? { ...m, content: 'altro' } : m));
  const conImmagine = STORIA.map((m, i) => (i === 3 ? { ...m, talos_immagini: [] } : m));
  for (const [storia, stato, modello] of [[STORIA, statoCache, 'openrouter:altro/m'], [cambiata, statoCache, MODELLO], [conImmagine, statoCache, MODELLO], [STORIA, null, MODELLO],
    [STORIA, { ...statoCache, attrezziInviati: [] }, MODELLO]]) {
    const r = costruisciRichiestaSeguiti({ storia, statoCache: stato, modello });
    assert.equal(r.forma, 'corta');
    assert.deepEqual(r.attrezzi, []);
    assert.equal(r.marcatoreDiCache, null);
    assert.equal(r.messaggi.length, 1);
    assert.match(r.messaggi[0].content, /^<chat_history>\nUser: (?:Fix the failing test|altro)/u);
    assert.match(r.messaggi[0].content, /Assistant: Fixed: the width/u);
  }
  const lunghe = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i} ${'z'.repeat(CARATTERI_PER_MESSAGGIO_CORTO + 10)}` }));
  const r = costruisciRichiestaSeguiti({ storia: lunghe, modello: MODELLO });
  const righe = r.messaggi[0].content.split('\n</chat_history>')[0].replace(/^<chat_history>\n/u, '').split('\n\n');
  assert.equal(righe.length, MESSAGGI_FORMA_CORTA);
  assert.match(righe.at(-1), /^Assistant: m19 /u);
  assert.ok(righe.every((x) => x.endsWith('…')));
});

test('SEG-07: niente richiesta quando il giro chiude con un attrezzo o senza testo (Claude Code CHANGELOG.md:2331)', async () => {
  const { costruisciRichiestaSeguiti } = await seguiti();
  assert.equal(costruisciRichiestaSeguiti({ storia: STORIA.slice(0, 3), modello: MODELLO }), null);
  assert.equal(costruisciRichiestaSeguiti({ storia: STORIA.slice(0, 4), modello: MODELLO }), null);
  assert.equal(costruisciRichiestaSeguiti({ storia: [...STORIA.slice(0, 4), { role: 'assistant', content: '  ' }], modello: MODELLO }), null);
  assert.equal(costruisciRichiestaSeguiti({ storia: [], modello: MODELLO }), null);
  assert.equal(costruisciRichiestaSeguiti({ storia: null, modello: MODELLO }), null);
});

test('SEG-08: una chiamata, una risposta letta; una chiamata d\'attrezzo nella risposta vale niente; la misura dei token', async () => {
  const { chiediSeguiti, costruisciRichiestaSeguiti, misuraUso } = await seguiti();
  const richiesta = costruisciRichiestaSeguiti({ storia: STORIA, statoCache: await statoCacheDi(STORIA.slice(0, 4)), modello: MODELLO });
  const chiamate = [];
  const usage = { prompt_tokens: 5200, completion_tokens: 40, prompt_tokens_details: { cached_tokens: 5000 }, cost: 0.0004 };
  const r = await chiediSeguiti({ richiesta, chiama: async (o) => { chiamate.push(o); return { scelta: { content: '{"seguiti":["Run the full test suite and show me failures","Show the diff","Commit it"]}' }, usage }; } });
  assert.equal(chiamate.length, 1);
  assert.equal(chiamate[0].attrezzi, richiesta.attrezzi);
  assert.deepEqual(chiamate[0].marcatoreDiCache, { type: 'ephemeral' });
  assert.equal(r.tab, 'Run the full test suite and show me failures');
  assert.deepEqual(r.pulsanti, ['Run the full test suite and show me failures', 'Show the diff', 'Commit it']);
  assert.deepEqual(r.misura, { ingresso: 5200, uscita: 40, daCache: 5000, costo: 0.0004 });
  assert.equal(r.motivo, null);
  const attrezzo = await chiediSeguiti({ richiesta, chiama: async () => ({ scelta: { content: '{"seguiti":["a"]}', tool_calls: [{ id: 'x' }] }, usage: null }) });
  assert.deepEqual([attrezzo.voci, attrezzo.motivo], [[], 'attrezzo']);
  const rotta = await chiediSeguiti({ richiesta, chiama: async () => ({ scelta: { content: 'boh' }, usage: null }) });
  assert.deepEqual([rotta.voci, rotta.motivo], [[], 'illeggibile']);
  assert.deepEqual(misuraUso({ input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 8 }), { ingresso: 10, uscita: 2, daCache: 8, costo: null });
  assert.deepEqual(misuraUso({ prompt_tokens: 10, cached_tokens: 3 }), { ingresso: 10, uscita: null, daCache: 3, costo: null });
  assert.deepEqual(misuraUso(null), { ingresso: null, uscita: null, daCache: null, costo: null });
});

test('SEG-09: l\'evento talos.seguiti — la stessa forma per finestra, CLI e telefono', async () => {
  const { seguitiProposti } = await import('../src/agui-events.mjs');
  const e = seguitiProposti({ threadId: 's', runId: 'r', giro: 2, voci: ['a'], tab: 'a', pulsanti: ['a'], forma: 'cache', misura: { ingresso: 1 }, at: 'x' });
  assert.deepEqual(e, { type: 'CUSTOM', name: 'talos.seguiti', value: { schema: 'talos.seguiti.v1', threadId: 's', runId: 'r', giro: 2, voci: ['a'], tab: 'a', pulsanti: ['a'], forma: 'cache', misura: { ingresso: 1 }, at: 'x' } });
});

test('SEG-IMP-01: l\'interruttore è SPENTO di serie; si salva, si rilegge, un corpo sbagliato non cambia niente, un file rotto vale il di serie', async () => {
  const { creaImpostazioneSeguiti, ACCESO_DI_SERIE } = await import('../src/impostazione-seguiti.mjs');
  assert.equal(ACCESO_DI_SERIE, false, 'spento di serie finché l\'owner non lo accende dopo la prova dal vivo');
  const dir = await mkdtemp(join(tmpdir(), 'seg-imp-'));
  const file = join(dir, 'seguiti.json');
  const a = creaImpostazioneSeguiti({ file, avvisa: () => {} });
  assert.equal(a.acceso(), false);
  assert.deepEqual(await a.leggi(), { acceso: false });
  assert.deepEqual(await a.scrivi({ acceso: true }), { acceso: true });
  assert.equal(a.acceso(), true);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).schema, 'talos.follow-up-settings.v1');
  for (const sbagliato of [{}, { acceso: 'si' }, { acceso: true, altro: 1 }, null, []]) await assert.rejects(() => a.scrivi(sbagliato), { code: 'QUERY_INVALID' });
  assert.equal(a.acceso(), true);
  const b = creaImpostazioneSeguiti({ file, avvisa: () => {} });
  assert.equal(b.acceso(), true, 'riletto dal disco');
  await writeFile(file, '{rotto');
  const avvisi = [];
  const c = creaImpostazioneSeguiti({ file, avvisa: (m) => avvisi.push(m) });
  assert.equal(c.acceso(), false);
  assert.equal(avvisi.length, 1);
});

test('SEG-IMP-02: GET e POST /api/v1/follow-up-settings — un campo solo, sì o no; corpo sbagliato 400; senza archivio 503', async (t) => {
  const http = await import('node:http');
  const { createHttpApp } = await import('../src/http-app.mjs');
  const { creaImpostazioneSeguiti } = await import('../src/impostazione-seguiti.mjs');
  const impostazioneSeguiti = creaImpostazioneSeguiti({ file: join(await mkdtemp(join(tmpdir(), 'seg-http-')), 's.json'), avvisa: () => {} });
  const server = http.createServer(createHttpApp({ senzaGettone: 'prove', impostazioneSeguiti }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1/follow-up-settings`;
  const leggi = async () => { const r = await fetch(base); assert.equal(r.status, 200); return (await r.json()).data; };
  const origine = `http://127.0.0.1:${server.address().port}`;
  const manda = (corpo, intestazioni = { origin: origine, 'sec-fetch-site': 'same-origin' }) => fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', ...intestazioni }, body: JSON.stringify(corpo) });
  assert.deepEqual(await leggi(), { acceso: false });
  const ok = await manda({ acceso: true });
  assert.equal(ok.status, 200);
  assert.deepEqual((await ok.json()).data, { acceso: true });
  for (const corpo of [{}, { acceso: 'true' }, { acceso: true, altro: 1 }]) assert.equal((await manda(corpo)).status, 400, JSON.stringify(corpo));
  assert.equal((await manda({ acceso: false }, { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' })).status, 403, 'la guardia della finestra');
  assert.deepEqual(await leggi(), { acceso: true });
  assert.equal(impostazioneSeguiti.acceso(), true);
  const spento = http.createServer(createHttpApp({ senzaGettone: 'prove' }));
  await new Promise((r) => spento.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => spento.close(r)));
  const r = await fetch(`http://127.0.0.1:${spento.address().port}/api/v1/follow-up-settings`);
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error.code, 'CHAT_SETTINGS_UNAVAILABLE');
});

test('SEG-IMP-03: seconda porta — `chat.followUps` in app_settings, dietro la carta; il telefono con app-settings.apply', async () => {
  const { voceDelCatalogo } = await import('../src/impostazioni/catalogo-impostazioni.mjs');
  const { creaFontiDelServer } = await import('../src/impostazioni/fonti-impostazioni.mjs');
  const { creaServizioImpostazioni } = await import('../src/impostazioni/servizio-impostazioni.mjs');
  const { creaImpostazioneSeguiti } = await import('../src/impostazione-seguiti.mjs');
  const v = voceDelCatalogo('chat.followUps');
  assert.deepEqual([v.sezione, v.ambito, v.dove, v.tipo, v.gruppo, v.testo.chiave], ['chat', 'app', 'server', 'sino', 'costo', 'seguiti.settings.title']);
  assert.deepEqual([v.testo.en, v.testo.it], ['Suggest next messages', 'Proponi i prossimi messaggi']);
  const impostazioneSeguiti = creaImpostazioneSeguiti({ file: join(await mkdtemp(join(tmpdir(), 'seg-cat-')), 's.json'), avvisa: () => {} });
  const s = creaServizioImpostazioni({ fonti: creaFontiDelServer({ impostazioneSeguiti }) });
  assert.equal(creaServizioImpostazioni({ fonti: creaFontiDelServer({}) }).voci().some((x) => x.chiave === 'chat.followUps'), false, 'senza archivio no');
  const fn = s.perLaSessione({ sessionId: null });
  const elenco = (await fn('app_settings', { action: 'list', section: 'chat' }, { fase: 'esegui' })).testo;
  assert.match(elenco, /chat\.followUps/u);
  const rev = Number(/Revision (\d+)/u.exec(elenco)?.[1]);
  const arg = { action: 'set', expected_revision: rev, changes: [{ key: 'chat.followUps', value: true }] };
  const anteprima = await fn('app_settings', arg, { fase: 'anteprima', toolCallId: 'c1' });
  assert.equal(anteprima.carta, true, 'dietro la carta');
  assert.equal(impostazioneSeguiti.acceso(), false, 'la carta da sola non scrive');
  const fatto = await fn('app_settings', arg, { fase: 'esegui', toolCallId: 'c1' });
  assert.equal(fatto.ok, true, JSON.stringify(fatto));
  assert.equal(impostazioneSeguiti.acceso(), true);
  const dalTelefono = await s.applicaDallaPersona({ changes: [{ key: 'chat.followUps', value: false }], origine: { tipo: 'dispositivo', dispositivoId: 'padnino0001aaaa' } });
  assert.deepEqual(dalTelefono.cambi.map((c) => [c.chiave, c.prima, c.dopo]), [['chat.followUps', true, false]]);
  assert.equal(impostazioneSeguiti.acceso(), false);
});
