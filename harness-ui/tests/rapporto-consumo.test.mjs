// 029 fase 1a (owner 16/12): il rapporto di consumo della sessione e i consigli a regole.
import assert from 'node:assert/strict';
import test from 'node:test';
import { consigliConsumo, improntePrefisso, PESI_STIMATI, rapportoConsumo, righeRapportoConsumo, testoDellaSpesa, ttlCacheDichiarato } from '../src/rapporto-consumo.mjs';

let seq = 0;
const consumo = (provider, usage, extra = {}) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++seq,
  value: { tipo: 'consumo-fornitore', provider, model: 'm', usage, costoDichiarato: null, esito: 'completato', ...extra } });
const imp = (diversi = {}) => ({ sistema: 'aaa', istruzioni: 'bbb', memoria: 'ccc', strumenti: 'ddd', abilita: 'eee', modello: 'fff', ...diversi });
const anth = (ingresso, letti, scritti, usciti, impronte, extra = {}) => consumo('anthropic', { prompt_tokens: ingresso, completion_tokens: usciti,
  cache_read_input_tokens: letti, cache_creation_input_tokens: scritti }, { impronte, ...extra });

test('029 — Anthropic: totali, tasso di cache, peso stimato e rottura con la CAUSA (pezzo cambiato)', () => {
  const eventi = [
    anth(10_000, 0, 9_000, 100, imp()),
    anth(11_000, 9_000, 1_500, 200, imp()),
    anth(12_000, 0, 11_500, 300, imp({ strumenti: 'XXX' })),
    anth(12_500, 11_500, 500, 100, imp({ strumenti: 'XXX' })),
    anth(13_000, 1_000, 11_800, 100, imp({ strumenti: 'YYY', memoria: 'ZZZ' })),
  ];
  const r = rapportoConsumo(eventi);
  assert.equal(r.chiamate, 5);
  assert.deepEqual(r.totali, { nonInCache: 1_000 + 500 + 500 + 500 + 200, cacheLetta: 21_500, cacheScritta: 34_300, usciti: 800, ingresso: 58_500 });
  assert.equal(r.tassoCache, 21_500 / 58_500);
  assert.equal(r.peso.fonte, 'stima');
  const atteso = 2_700 * 1 + 21_500 * 0.1 + 34_300 * 1.25 + 800 * 5;
  assert.ok(Math.abs(r.peso.totale - atteso) < 1e-6, String(r.peso.totale));
  assert.deepEqual(r.rotture.map((x) => [x.indice, x.causa]), [[2, ['strumenti']], [4, ['memoria', 'strumenti']]]);
  assert.equal(r.rotture[0].tokenPersi, 10_500);
  assert.equal(r.piuCare[0].sequenza, eventi[2]._sequenza);
  assert.ok(r.piuCare.length <= 10);
  const c = r.consigli.find((x) => x.codice === 'rotture-ripetute');
  assert.equal(c.causa, 'strumenti'); assert.equal(c.numero, 2); assert.ok(c.guadagno.quota > 0 && c.guadagno.quota <= 1);
  assert.equal(r.riassunto.rotture, 2);
});

test('029 — prefisso identico e cache persa oltre il TTL = scadenza; impronte assenti = sconosciuta; nessuna rottura sotto soglia', () => {
  assert.deepEqual(rapportoConsumo([anth(10_000, 9_000, 0, 1, imp(), { alle: 1e12 }), anth(10_500, 0, 10_000, 1, imp(), { alle: 1e12 + 600_000 })]).rotture[0].causa, ['scadenza']);
  assert.deepEqual(rapportoConsumo([anth(10_000, 9_000, 0, 1), anth(10_500, 0, 10_000, 1)]).rotture[0].causa, ['sconosciuta']);
  assert.equal(rapportoConsumo([anth(100_000, 90_000, 0, 1, imp()), anth(101_000, 88_500, 2_000, 1, imp())]).rotture.length, 0, 'sotto il 5%');
  assert.equal(rapportoConsumo([anth(100_000, 90_000, 0, 1, imp()), anth(101_000, 87_000, 3_500, 1, imp())]).rotture.length, 0, 'oltre 2.000 token ma sotto il 5%');
  assert.equal(rapportoConsumo([anth(10_000, 9_000, 0, 1, imp()), anth(10_000, 7_100, 2_800, 1, imp())]).rotture.length, 0, 'sotto i 2.000 token');
  assert.equal(rapportoConsumo([anth(10_000, 9_000, 0, 1, imp()), anth(10_000, 7_000, 2_900, 1, imp())], { soglie: { rotturaToken: 1_000 } }).rotture.length, 1, 'soglia configurabile');
  const cambiato = rapportoConsumo([anth(10_000, 9_000, 0, 1, imp()), consumo('openrouter', { prompt_tokens: 10_000, completion_tokens: 1, prompt_tokens_details: { cached_tokens: 0 } })]);
  assert.deepEqual(cambiato.rotture[0].causa, ['fornitore']);
});

test('029 — OpenAI (cache inclusa nel totale, scritture non dichiarate): lettura crollata = rottura; pesi del fornitore', () => {
  const o = (p, letti) => consumo('openai', { prompt_tokens: p, completion_tokens: 50, prompt_tokens_details: { cached_tokens: letti } }, { impronte: imp({ sistema: String(letti > 0) }) });
  const r = rapportoConsumo([o(20_000, 0), o(21_000, 19_000), o(22_000, 0)], { pesiPerFornitore: { openai: { cacheLetta: 0.5, cacheScritta: 1, uscita: 4 } } });
  assert.equal(r.totali.cacheLetta, 19_000); assert.equal(r.totali.nonInCache, 44_000); assert.equal(r.totali.cacheScritta, 0);
  assert.equal(r.peso.fonte, 'fornitore');
  assert.equal(r.peso.totale, 44_000 + 19_000 * 0.5 + 150 * 4);
  assert.equal(r.rotture.length, 1); assert.deepEqual(r.rotture[0].causa, ['sistema']); assert.equal(r.rotture[0].tokenPersi, 19_000);
  assert.ok(r.peso.risparmioCache > 0);
});

test('029 — llama.cpp locale senza cache: nessun prezzo, contato a parte, nessuna rottura', () => {
  const r = rapportoConsumo([consumo('local', { prompt_tokens: 8_000, completion_tokens: 300 }), consumo('local', { prompt_tokens: 9_000, completion_tokens: 300 })]);
  assert.equal(r.chiamate, 2); assert.equal(r.chiamateLocali, 2);
  assert.equal(r.peso.totale, 0); assert.equal(r.peso.fonte, null); assert.equal(r.tassoCache, null);
  assert.equal(r.totaliLocali.ingresso, 17_000); assert.equal(r.rotture.length, 0); assert.deepEqual(r.piuCare, []);
});

test('029 — eventi incompleti o rotti: nessun crash, scartati contati, dedup al replay', () => {
  const buono = anth(1_000, 0, 0, 10);
  const strani = [null, 7, 'x', {}, { type: 'CUSTOM', name: 'consumo-fornitore' }, { type: 'CUSTOM', name: 'consumo-fornitore', value: { usage: 'rotto' } },
    { type: 'CUSTOM', name: 'consumo-fornitore', value: { provider: 'anthropic', usage: { prompt_tokens: -5, completion_tokens: 'mille' } } },
    { type: 'CUSTOM', name: 'consumo-fornitore', value: { esito: 'fermato', usage: null } },
    { type: 'ToolCallArgs', toolCallId: 'mai-iniziata', delta: 'x' }, { type: 'ToolCallResult', toolCallId: 'z', content: { a: 1 } }, buono, buono];
  const r = rapportoConsumo(strani, { figli: [null, { eventi: 'no' }], soglie: { rotturaToken: -1, piuCare: Number.NaN } });
  assert.equal(r.chiamate, 1); assert.equal(r.fermati, 1); assert.equal(r.eventiScartati, 7);
  for (const valore of [undefined, null, 'x', 42, {}]) assert.doesNotThrow(() => rapportoConsumo(valore, valore));
  assert.deepEqual(consigliConsumo(null), []); assert.deepEqual(righeRapportoConsumo(null), ['No consumption data.']);
});

test('029 — attrezzi: chiamate ripetute uguali e risultati enormi diventano consigli; solo impronte, mai contenuti', () => {
  const eventi = [];
  const chiamata = (id, nome, args, content) => eventi.push({ type: 'ToolCallStart', toolCallId: id, toolCallName: nome },
    { type: 'ToolCallArgs', toolCallId: id, delta: args.slice(0, 5) }, { type: 'ToolCallArgs', toolCallId: id, delta: args.slice(5) },
    { type: 'ToolCallResult', toolCallId: id, content });
  for (let i = 0; i < 4; i += 1) chiamata(`r${i}`, 'read_file', '{"path":"C:/segreto/conti.txt"}', 'y'.repeat(4_000));
  chiamata('g', 'bash', '{"command":"npm test"}', 'z'.repeat(50_000));
  chiamata('h', 'bash', '{"command":"npm test -- --x"}', 'ok');
  const r = rapportoConsumo([...eventi, anth(1_000, 0, 0, 10)]);
  assert.equal(r.attrezzi.chiamate, 6); assert.equal(r.attrezzi.ripetizioni, 3);
  assert.equal(r.attrezzi.ripetute[0].nome, 'read_file'); assert.equal(r.attrezzi.ripetute[0].volte, 4);
  assert.equal(r.attrezzi.caratteriRipetuti, 12_000);
  assert.equal(r.attrezzi.risultatiEnormi, 1);
  const codici = r.consigli.map((c) => c.codice);
  assert.ok(codici.includes('ripetizioni') && codici.includes('risultati-enormi'), codici.join());
  assert.equal(r.consigli.find((c) => c.codice === 'ripetizioni').guadagno.token, 3_000);
  assert.equal(r.consigli.find((c) => c.codice === 'risultati-enormi').guadagno.token, 7_500);
  const soglia = [{ type: 'ToolCallStart', toolCallId: 's', toolCallName: 'bash' }, { type: 'ToolCallResult', toolCallId: 's', content: 'w'.repeat(20_000) }];
  assert.equal(rapportoConsumo([...soglia, anth(1_000, 0, 0, 10)]).attrezzi.risultatiEnormi, 1, '20.000 caratteri esatti contano come enormi');
  const testo = JSON.stringify(r);
  assert.ok(!testo.includes('segreto') && !testo.includes('npm test') && !testo.includes('yyyy'), 'nessun contenuto nel rapporto');
});

test('029 — sotto-agenti oltre la soglia, contesto alto rispetto alla finestra, serie a 5 minuti', () => {
  const base = 1_700_000_000_000 - (1_700_000_000_000 % 300_000);
  const padre = [anth(80_000, 70_000, 0, 100, imp(), { alle: base + 1_000 }), anth(90_000, 79_000, 1_000, 100, imp(), { alle: base + 400_000 })];
  const figlio = { id: 'figlio-a', eventi: [anth(50_000, 0, 50_000, 5_000, imp(), { alle: base + 2_000 }), anth(52_000, 0, 52_000, 5_000, imp({ sistema: 'q' }), { alle: base + 3_000 })] };
  const r = rapportoConsumo(padre, { figli: [figlio], finestraToken: 128_000 });
  assert.equal(r.sottoAgenti.numero, 1); assert.equal(r.sottoAgenti.chiamate, 2); assert.ok(r.sottoAgenti.quota > 0.5, String(r.sottoAgenti.quota));
  assert.equal(r.sottoAgenti.elenco[0].id, 'figlio-a');
  assert.deepEqual(r.rotture.map((x) => [x.origine, x.causa]), [['figlio-a', ['sistema']]]);
  assert.equal(r.contesto.medioPerChiamata, 85_000); assert.equal(r.contesto.quotaFinestra, 85_000 / 128_000);
  const codici = r.consigli.map((c) => c.codice);
  assert.ok(codici.includes('sotto-agenti') && codici.includes('contesto-alto'), codici.join());
  assert.equal(r.serie.intervalloMs, 300_000);
  assert.deepEqual(r.serie.punti.map((p) => [p.inizio - base, p.chiamate, p.rotture]), [[0, 3, 1], [300_000, 1, 0]]);
  assert.ok(r.serie.punti[0].pesoSottoAgenti > 0);
  // 1b: l'ora della rottura e delle richieste care, i modelli in ordine d'uso, primo e ultimo istante
  assert.equal(r.rotture[0].alle, base + 3_000); assert.equal(r.rotture[0].istante, undefined);
  assert.ok(r.piuCare.every((c) => Number.isFinite(c.alle)));
  assert.deepEqual(r.modelli.map((m) => [m.provider, m.model, m.chiamate]), [['anthropic', 'm', 4]]);
  assert.equal(r.riassunto.primaAlle, base + 1_000); assert.equal(r.riassunto.ultimaAlle, base + 400_000);
  // istanti dal registro quando l'evento non li porta
  const senza = [anth(1_000, 0, 0, 1)];
  assert.equal(rapportoConsumo(senza, { istanti: new Map([[senza[0]._sequenza, base]]) }).serie.punti[0].inizio, base);
  assert.equal(rapportoConsumo([anth(1_000, 0, 0, 1)]).serie.senzaIstante, 1);
  const righe = righeRapportoConsumo(r);
  assert.ok(righe.some((x) => x.startsWith('Cache breaks: 1')) && righe.some((x) => x.startsWith('Tip: ')) && righe.some((x) => x.startsWith('Subagents: 1')));
});

test('029 — impronte del prefisso: pezzi separati, cache_control ignorato, nessun contenuto', () => {
  const corpo = (memoria, attrezzi = ['bash']) => ({ model: 'anthropic/claude', messages: [
    { role: 'system', content: [{ type: 'text', text: 'BASE segreta', cache_control: { type: 'ephemeral' } }] },
    { role: 'system', content: 'Working sheet — progetto' }, { role: 'system', content: `MEMORY — ${memoria}` }, { role: 'user', content: 'ciao' }],
    tools: [...attrezzi.map((n) => ({ type: 'function', function: { name: n } })), { type: 'function', function: { name: 'carica_skill' } }] });
  const a = improntePrefisso(corpo('uno')); const b = improntePrefisso(corpo('due')); const c = improntePrefisso(corpo('uno', ['bash', 'read']));
  assert.deepEqual(Object.keys(a).sort(), ['abilita', 'istruzioni', 'memoria', 'modello', 'sistema', 'strumenti']);
  assert.ok(Object.values(a).every((v) => /^[0-9a-f]{12}$/.test(v)));
  assert.notEqual(a.memoria, b.memoria); assert.equal(a.sistema, b.sistema); assert.equal(a.strumenti, b.strumenti);
  assert.notEqual(a.strumenti, c.strumenti); assert.equal(a.abilita, c.abilita);
  const senzaSegno = corpo('uno'); senzaSegno.messages[0].content = [{ type: 'text', text: 'BASE segreta' }];
  assert.equal(improntePrefisso(senzaSegno).sistema, a.sistema);
  assert.equal(improntePrefisso(null), null); assert.equal(improntePrefisso({ messages: 'x' }), null);
  assert.ok(!JSON.stringify(a).includes('segreta'));
});

test('029 — 10.000 chiamate con attrezzi in meno di 200 ms', () => {
  const eventi = [];
  for (let i = 0; i < 10_000; i += 1) {
    eventi.push(anth(50_000 + i, i % 50 === 0 ? 0 : 45_000, i % 50 === 0 ? 45_000 : 500, 300, imp({ memoria: String(Math.floor(i / 50)) }), { alle: 1_000_000 + i * 1_000 }));
    eventi.push({ type: 'ToolCallStart', toolCallId: `t${i}`, toolCallName: 'read_file' }, { type: 'ToolCallArgs', toolCallId: `t${i}`, delta: `{"p":${i % 300}}` },
      { type: 'ToolCallResult', toolCallId: `t${i}`, content: 'x'.repeat(100) });
  }
  rapportoConsumo(eventi.slice(0, 400));
  const t0 = performance.now();
  const r = rapportoConsumo(eventi, { finestraToken: 200_000 });
  const ms = performance.now() - t0;
  assert.equal(r.chiamate, 10_000); assert.equal(r.rotture.length, 199); assert.equal(r.piuCare.length, 10);
  assert.ok(ms < 200, `${ms.toFixed(1)} ms`);
  console.log(`[029] 10.000 chiamate: ${ms.toFixed(1)} ms`);
  assert.equal(PESI_STIMATI.cacheScritta, 1.25);
});

test('029 — adapter: il consumo porta le impronte del prefisso e l istante, mai il contenuto', async (t) => {
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  const { creaFetchMultiProvider } = await import('../src/runtime-owner-adapter.mjs');
  const { createProviderCredentialStore } = await import('../src/provider-credential-store.mjs');
  const { chiamaConRitenta } = await import('../src/kernel/talosHarness.mjs');
  const server = createServer(async (req, res) => {
    for await (const _ of req) { /* corpo letto */ }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 60 } } }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const custodia = new Map();
  const store = createProviderCredentialStore({ env: { ZAI_API_KEY: 'chiave-di-prova' },
    keyring: { get: (s, k) => custodia.get(`${s}:${k}`) ?? null, set: (s, k, v) => { custodia.set(`${s}:${k}`, v); return true; }, remove: () => true } });
  store.setRuntime('zai', { endpoint: `http://127.0.0.1:${server.address().port}/zai` });
  const consumi = [];
  const trasporto = creaFetchMultiProvider(fetch, { providerStore: store, onConsumoFornitore: async (e) => { consumi.push(e); },
    dipendenze: { leggiChiave: (p) => store.getKey(p), leggiRuntime: (p) => store.getRuntime(p) } });
  const prima = Date.now();
  await chiamaConRitenta({ modello: 'zai:glm-4.7-flash', chiave: 'unused-local-only', maxOutputTokens: 64, fetchDiRete: trasporto, dormi: async () => {}, caso: () => 0,
    // cura 1a: una conversazione vera (un turno dell assistente prima) e un sistema sopra la soglia di taglia della cache: la richiesta
    // «usa e getta» o troppo corta non porta segni di cache, e allora il TTL non è dichiarato (null, giusto)
    messaggi: [{ role: 'system', content: `SISTEMA riservato ${'regola. '.repeat(3_000)}` }, { role: 'system', content: 'MEMORY — ricordo privato' }, { role: 'user', content: 'Ciao.' },
      { role: 'assistant', content: 'Eccomi.' }, { role: 'user', content: 'Continua.' }], attrezzi: [] });
  assert.equal(consumi.length, 1);
  const { impronte, alle } = consumi[0];
  assert.ok(impronte && /^[0-9a-f]{12}$/.test(impronte.sistema) && /^[0-9a-f]{12}$/.test(impronte.memoria), JSON.stringify(impronte));
  assert.ok(Number.isFinite(alle) && alle >= prima);
  assert.equal(consumi[0].ttlCacheMs, 3_600_000, 'il TTL di un ora che il nucleo dichiara nella richiesta viaggia col consumo');
  assert.ok(!JSON.stringify(consumi[0]).includes('riservato') && !JSON.stringify(consumi[0]).includes('privato'));
  assert.equal(rapportoConsumo([{ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: 1, value: consumi[0] }]).totali.cacheLetta, 60);
});

// ── cura della fase 1a (verifica GIALLO 16/12): cause col tempo vero e col nucleo, fornitori separati, servizio, mutanti ──
const T0 = 1_800_000_000_000;
const nucleo = (motivo) => ({ type: 'CUSTOM', name: 'talos.cache-ricominciata', _sequenza: ++seq, value: { schema: 'talos.cache-ricominciata.v1', motivo } });
const compattata = (compattato = true, fase = 'fine') => ({ type: 'CUSTOM', name: 'talos.compattazione', _sequenza: ++seq, value: { fase, compattato } });
const causaDi = (eventi) => rapportoConsumo(eventi).rotture.map((r) => r.causa);
const rotta = (gap, primaExtra = {}, impAdesso = imp(), tra = []) => [anth(10_000, 9_000, 0, 1, imp(), { alle: T0, ...primaExtra }), ...tra,
  anth(10_500, 0, 10_000, 1, impAdesso, gap === null ? {} : { alle: T0 + gap })];

test('029 cura — scadenza solo col tempo vero oltre il TTL (5 minuti, 1 ora se dichiarata); senza tempo mai «scadenza»', () => {
  assert.deepEqual(causaDi(rotta(6 * 60_000)), [['scadenza']]);
  assert.deepEqual(causaDi(rotta(60_000)), [['persa-dal-fornitore']], 'prefisso uguale dentro il TTL: l ha buttata il fornitore');
  assert.deepEqual(causaDi(rotta(300_000)), [['persa-dal-fornitore']], '5 minuti esatti: ancora dentro');
  assert.deepEqual(causaDi(rotta(300_001)), [['scadenza']]);
  assert.deepEqual(causaDi(rotta(6 * 60_000, { ttlCacheMs: 3_600_000 })), [['persa-dal-fornitore']], 'TTL di un ora dichiarato');
  assert.deepEqual(causaDi(rotta(61 * 60_000, { ttlCacheMs: 3_600_000 })), [['scadenza']]);
  assert.deepEqual(causaDi(rotta(null)), [['sconosciuta']], 'senza istanti non si sa');
  assert.deepEqual(causaDi([anth(10_000, 9_000, 0, 1, undefined, { alle: T0 }), anth(10_500, 0, 10_000, 1, undefined, { alle: T0 + 60_000 })]), [['sconosciuta']]);
  assert.deepEqual(causaDi([anth(10_000, 9_000, 0, 1, undefined, { alle: T0 }), anth(10_500, 0, 10_000, 1, undefined, { alle: T0 + 3_600_000 })]), [['scadenza']]);
  assert.equal(ttlCacheDichiarato({ messages: [{ role: 'system', content: [{ type: 'text', text: 'x', cache_control: { type: 'ephemeral', ttl: '1h' } }] }] }), 3_600_000);
  assert.equal(ttlCacheDichiarato({ messages: [{ role: 'system', content: [{ type: 'text', text: 'x', cache_control: { type: 'ephemeral' } }] }] }), 300_000);
  assert.equal(ttlCacheDichiarato({ messages: [{ role: 'user', content: 'x' }], tools: [{ name: 'a', cache_control: { type: 'ephemeral', ttl: '1h' } }] }), 3_600_000);
  assert.equal(ttlCacheDichiarato({ messages: [{ role: 'user', content: 'x' }] }), null);
  assert.equal(ttlCacheDichiarato(null), null);
});

test('029 cura — compattazione vera fra le due chiamate: causa «compattazione», non scadenza', () => {
  assert.deepEqual(causaDi(rotta(60_000, {}, imp(), [compattata()])), [['compattazione']]);
  assert.deepEqual(causaDi(rotta(60_000, {}, imp({ istruzioni: 'X', memoria: 'Y' }), [compattata()])), [['compattazione']], 'la testa cambia CON il riassunto');
  assert.deepEqual(causaDi(rotta(60_000, {}, imp({ strumenti: 'X' }), [compattata()])), [['strumenti', 'compattazione']]);
  assert.deepEqual(causaDi(rotta(60_000, {}, imp(), [compattata(false)])), [['persa-dal-fornitore']], 'ripiego senza compattare');
  assert.deepEqual(causaDi(rotta(60_000, {}, imp(), [compattata(true, 'inizio')])), [['persa-dal-fornitore']], 'solo l inizio');
});

test('029 cura — la causa del NUCLEO (talos.cache-ricominciata) vince sulle stime, affinata coi pezzi del prefisso', () => {
  assert.deepEqual(causaDi([...rotta(60_000), nucleo('pausa')]), [['scadenza']], 'il nucleo sa la durata vera');
  assert.deepEqual(causaDi([...rotta(10 * 60_000), nucleo('persa-dal-fornitore')]), [['persa-dal-fornitore']]);
  assert.deepEqual(causaDi([...rotta(60_000, {}, imp({ memoria: 'X' })), nucleo('sistema')]), [['memoria']]);
  assert.deepEqual(causaDi([...rotta(60_000, {}, imp()), nucleo('sistema')]), [['sistema']]);
  assert.deepEqual(causaDi([...rotta(60_000, {}, imp({ abilita: 'X' })), nucleo('attrezzi-caricati')]), [['abilita']]);
  assert.deepEqual(causaDi([...rotta(60_000, {}, imp()), nucleo('attrezzi')]), [['persa-dal-fornitore']], 'cura 029: corpo con gli stessi strumenti, niente «strumenti»');
  assert.deepEqual(causaDi([...rotta(60_000, {}, imp({ strumenti: 'X' })), nucleo('attrezzi')]), [['strumenti']]);
  assert.deepEqual(causaDi([...rotta(60_000, {}, imp({ memoria: 'X' })), nucleo('compattazione')]), [['compattazione']]);
  assert.deepEqual(causaDi([...rotta(60_000), nucleo('modello')]), [['modello']]);
  assert.deepEqual(causaDi([...rotta(60_000), nucleo('fornitore')]), [['fornitore']]);
  assert.deepEqual(causaDi([...rotta(null), nucleo('sconosciuto')]), [['sconosciuta']], 'motivo ignoto: si stima da soli');
  assert.deepEqual(causaDi([...rotta(60_000), consumo('anthropic', 'rotto'), nucleo('pausa')]), [['persa-dal-fornitore']], 'il motivo dopo un evento rotto non va alla chiamata di prima');
  assert.deepEqual(causaDi([anth(10_000, 9_000, 0, 1, imp(), { alle: T0 }), nucleo('pausa'), anth(10_500, 0, 10_000, 1, imp(), { alle: T0 + 60_000 })]), [['persa-dal-fornitore']], 'il motivo è della chiamata che lo precede');
});

test('029 cura — serie per fornitore e modello: una chiamata locale in mezzo non nasconde la rottura; cambio di modello = «modello»', () => {
  const locale = consumo('local', { prompt_tokens: 8_000, completion_tokens: 3 });
  const r = rapportoConsumo(rotta(60_000, {}, imp({ memoria: 'X' }), [locale]));
  assert.deepEqual(r.rotture.map((x) => [x.indice, x.causa]), [[2, ['memoria']]]);
  assert.deepEqual(causaDi([anth(10_000, 9_000, 0, 1, imp(), { alle: T0, model: 'a' }), anth(10_500, 0, 10_000, 1, imp(), { alle: T0 + 1_000, model: 'b' })]), [['modello']]);
  const avantiIndietro = rapportoConsumo([anth(10_000, 9_000, 0, 1, imp(), { alle: T0, model: 'a' }), anth(10_500, 0, 10_000, 1, imp(), { alle: T0 + 1_000, model: 'b' }),
    anth(11_000, 9_500, 1_000, 1, imp(), { alle: T0 + 2_000, model: 'a' })]);
  assert.equal(avantiIndietro.rotture.length, 1, 'tornando al modello a la sua cache c è ancora');
  const fornitori = rapportoConsumo([anth(10_000, 9_000, 0, 1, imp(), { alle: T0 }),
    consumo('openrouter', { prompt_tokens: 10_000, completion_tokens: 1, prompt_tokens_details: { cached_tokens: 9_000 } }, { alle: T0 + 1_000 }),
    anth(10_500, 0, 10_000, 1, imp(), { alle: T0 + 2_000 })]);
  assert.deepEqual(fornitori.rotture.map((x) => x.causa), [['persa-dal-fornitore']], 'confronto con la chiamata dello stesso fornitore');
});

test('029 cura — consigli: «pause lunghe» solo per scadenze vere; nessun consiglio per cause sconosciute; righe in inglese', () => {
  const due = (gap, causaPrima = {}, impAdesso = imp()) => [...rotta(gap, causaPrima, impAdesso),
    anth(10_000, 9_500, 0, 1, impAdesso, gap === null ? {} : { alle: T0 + 2 * gap + 1 }), anth(10_500, 0, 10_000, 1, impAdesso, gap === null ? {} : { alle: T0 + 3 * gap + 2 })];
  const scaduta = rapportoConsumo(due(10 * 60_000));
  assert.deepEqual(scaduta.rotture.map((x) => x.causa), [['scadenza'], ['scadenza']]);
  assert.match(scaduta.consigli.find((c) => c.codice === 'rotture-ripetute').testo, /expired 2 times.*long pauses/);
  const persa = rapportoConsumo(due(60_000));
  const consiglio = persa.consigli.find((c) => c.codice === 'rotture-ripetute');
  assert.equal(consiglio.causa, 'persa-dal-fornitore'); assert.doesNotMatch(consiglio.testo, /pause/); assert.match(consiglio.testo, /provider/);
  const ignota = rapportoConsumo(due(null));
  assert.equal(ignota.rotture.length, 2); assert.equal(ignota.consigli.filter((c) => c.codice === 'rotture-ripetute').length, 0);
  assert.ok(!righeRapportoConsumo(ignota).some((x) => /pause/.test(x)));
  assert.ok(righeRapportoConsumo(ignota).includes('Cache breaks: 2 (unknown)'), righeRapportoConsumo(ignota).join('\n'));
  const memoria = rapportoConsumo([anth(10_000, 9_000, 0, 1, imp()), anth(10_500, 0, 10_000, 1, imp({ memoria: 'X' })), anth(10_500, 0, 10_000, 1, imp({ memoria: 'Y' }))]);
  assert.ok(righeRapportoConsumo(memoria).includes('Cache breaks: 2 (memory)'));
  assert.match(memoria.consigli.find((c) => c.codice === 'rotture-ripetute').testo, /because the memory changed/);
});

test('029 cura — attrezzi: nessuna impronta degli argomenti nel rapporto (non si inverte con un dizionario)', async () => {
  const { createHash } = await import('node:crypto');
  const eventi = [];
  for (let i = 0; i < 3; i += 1) eventi.push({ type: 'ToolCallStart', toolCallId: `a${i}`, toolCallName: 'read_file' }, { type: 'ToolCallArgs', toolCallId: `a${i}`, delta: '{"path":"a.txt"}' }, { type: 'ToolCallEnd', toolCallId: `a${i}` });
  const r = rapportoConsumo(eventi);
  assert.deepEqual(r.attrezzi.ripetute, [{ nome: 'read_file', volte: 3 }]);
  const sha = createHash('sha256').update('read_file\u0000{"path":"a.txt"}').digest('hex');
  assert.ok(!JSON.stringify(r).includes(sha.slice(0, 8)));
});

test('029 cura — consumo di SERVIZIO (riassunti, giudice, motore) come voce a parte, stesso schema', () => {
  const servizio = (scopo, fonte, usage, extra = {}) => ({ type: 'CUSTOM', name: 'consumo-di-servizio', _sequenza: ++seq,
    value: { schema: 'talos.consumo-di-servizio.v1', scopo, fonte, modelloRemoto: 'm', usage, esito: 'completato', at: new Date(T0).toISOString(), ...extra } });
  const eventi = [anth(10_000, 0, 9_000, 100, imp()),
    servizio('riassunto', 'anthropic', { prompt_tokens: 50_000, completion_tokens: 2_000, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 0 }, { costoDichiarato: 0.25 }),
    servizio('giudice', 'openrouter', { prompt_tokens: 4_000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 0 } }),
    servizio('motore', 'ollama', { prompt_tokens: 3_000, completion_tokens: 50 }),
    { type: 'CUSTOM', name: 'consumo-di-servizio', _sequenza: ++seq, value: { scopo: 'riassunto', usage: 'rotto' } }];
  const r = rapportoConsumo(eventi);
  assert.equal(r.chiamate, 1, 'il servizio non entra nelle chiamate della sessione');
  const s = r.servizio;
  assert.equal(s.chiamate, 3); assert.equal(s.chiamateLocali, 1); assert.equal(s.eventiScartati, 1);
  assert.deepEqual(s.totali, { nonInCache: 40_000 + 4_000 + 3_000, cacheLetta: 10_000, cacheScritta: 0, usciti: 2_150, ingresso: 57_000 });
  assert.equal(s.totaliLocali.ingresso, 3_000);
  assert.equal(s.tassoCache, 10_000 / 54_000);
  const pesoAtteso = 40_000 + 1_000 + 4_000 + 2_100 * 5;
  assert.ok(Math.abs(s.peso.totale - pesoAtteso) < 1e-6, String(s.peso.totale)); assert.equal(s.peso.fonte, 'stima');
  assert.equal(s.costoDichiarato, 0.25);
  assert.deepEqual(s.perScopo.map((x) => [x.scopo, x.chiamate]), [['riassunto', 1], ['giudice', 1], ['motore', 1]]);
  assert.ok(Math.abs(s.quota - pesoAtteso / (pesoAtteso + r.peso.totale)) < 1e-9);
  assert.equal(r.riassunto.pesoServizio, s.peso.totale);
  assert.ok(righeRapportoConsumo(r).some((x) => x.startsWith('Service: 3 calls')), righeRapportoConsumo(r).join('\n'));
  assert.equal(rapportoConsumo([anth(1_000, 0, 0, 1)]).servizio.chiamate, 0);
  assert.equal(rapportoConsumo([anth(1_000, 0, 0, 1)]).servizio.costoDichiarato, null);
});

test('029 cura — 200.000 chiamate: niente spread sugli argomenti, tempo e memoria misurati', () => {
  const eventi = new Array(200_000);
  for (let i = 0; i < eventi.length; i += 1) eventi[i] = anth(50_000 + (i % 1_000), i % 100 === 0 ? 0 : 45_000, i % 100 === 0 ? 45_000 : 500, 300, imp(), { alle: T0 + i * 1_000 });
  globalThis.gc?.();
  const h0 = process.memoryUsage().heapUsed; const t0 = performance.now();
  const r = rapportoConsumo(eventi, { finestraToken: 200_000 });
  const ms = performance.now() - t0; const mb = (process.memoryUsage().heapUsed - h0) / 1_048_576;
  assert.equal(r.chiamate, 200_000); assert.equal(r.contesto.massimo, 50_999);
  assert.ok(ms < 4_000, `${ms.toFixed(0)} ms`);
  console.log(`[029] 200.000 chiamate: ${ms.toFixed(0)} ms, heap +${mb.toFixed(1)} MB`);
});

test('029 cura — confini che i mutanti della verifica lasciavano vivi', () => {
  // soglie della rottura: 2.000 persi esatti contano; la frazione si misura sull ingresso di ADESSO
  assert.equal(rapportoConsumo([anth(10_000, 9_000, 0, 1, imp()), anth(10_000, 7_000, 2_900, 1, imp())]).rotture.length, 1, '2.000 esatti');
  assert.equal(rapportoConsumo([anth(200_000, 10_000, 0, 1, imp()), anth(40_000, 7_000, 0, 1, imp())]).rotture.length, 1, 'frazione sull ingresso di adesso');
  assert.equal(rapportoConsumo([anth(10_000, 9_000, 0, 1, imp()), consumo('anthropic', { prompt_tokens: 10_000, completion_tokens: 1 }, { impronte: imp() })]).rotture.length, 0, 'senza cache dichiarata niente rottura');
  // letti limitati all ingresso
  const troppi = rapportoConsumo([consumo('openai', { prompt_tokens: 1_000, completion_tokens: 1, prompt_tokens_details: { cached_tokens: 5_000 } })]);
  assert.equal(troppi.totali.cacheLetta, 1_000); assert.equal(troppi.totali.nonInCache, 0);
  // risparmio esatto, costo assente = null
  const una = rapportoConsumo([anth(10_000, 8_000, 1_000, 100)]);
  const peso = 1_000 + 800 + 1_250 + 500; const senza = 10_000 + 500;
  assert.ok(Math.abs(una.peso.risparmioCache - (senza - peso) / senza) < 1e-12, String(una.peso.risparmioCache));
  assert.equal(una.costoDichiarato, null);
  // cache bassa: 5 chiamate cloud bastano, 4 no
  const basse = (n) => rapportoConsumo(Array.from({ length: n }, () => consumo('openai', { prompt_tokens: 1_000, completion_tokens: 1, prompt_tokens_details: { cached_tokens: 0 } })));
  assert.ok(basse(5).consigli.some((c) => c.codice === 'cache-bassa')); assert.ok(!basse(4).consigli.some((c) => c.codice === 'cache-bassa'));
  // contesto alto: metà esatta della finestra basta
  assert.ok(rapportoConsumo([anth(64_000, 0, 0, 1)], { finestraToken: 128_000 }).consigli.some((c) => c.codice === 'contesto-alto'));
  // sotto-agenti: quota esatta sul peso totale, peso dei figli solo nel secchio che li contiene
  const padre = [anth(10_000, 0, 0, 0, imp(), { alle: T0 }), anth(10_000, 0, 0, 0, imp(), { alle: T0 + 600_000 })];
  const figlio = { id: 'f', eventi: [anth(30_000, 0, 0, 0, imp(), { alle: T0 + 1_000 })] };
  const s = rapportoConsumo(padre, { figli: [figlio] });
  assert.equal(s.sottoAgenti.quota, 30_000 / 50_000);
  assert.deepEqual(s.serie.punti.map((p) => p.pesoSottoAgenti), [30_000, 0]);
  // dedup per tipo: stessa _sequenza su due tipi diversi conta due volte
  const doppio = [{ ...anth(1_000, 0, 0, 1), _sequenza: 9_999_999 }, { type: 'ToolCallStart', toolCallId: 'd', toolCallName: 'bash', _sequenza: 9_999_999 }, { type: 'ToolCallEnd', toolCallId: 'd' }];
  const dd = rapportoConsumo(doppio); assert.equal(dd.chiamate, 1); assert.equal(dd.attrezzi.chiamate, 1);
  // impronte: developer è sistema; strumenti coi parametri; la memoria non entra nelle istruzioni
  const dev = improntePrefisso({ model: 'x', messages: [{ role: 'developer', content: 'D' }, { role: 'user', content: 'u' }] });
  assert.ok(/^[0-9a-f]{12}$/.test(dev.sistema));
  const conParametri = (p) => improntePrefisso({ messages: [], tools: [{ type: 'function', function: { name: 'bash', parameters: p } }] }).strumenti;
  assert.notEqual(conParametri({ a: 1 }), conParametri({ b: 2 }));
  const testa = (m) => improntePrefisso({ messages: [{ role: 'system', content: 'S' }, { role: 'system', content: 'Working sheet' }, { role: 'system', content: `MEMORY — ${m}` }] });
  assert.equal(testa('uno').istruzioni, testa('due').istruzioni);
});

// cura dell'unione 029 (verifica 16/12, punto 2): nessuna memoria per fornitore che cresce con le sessioni
test('029 cura unione — 10.000 sessioni con fornitori sempre nuovi: la memoria non cresce', async () => {
  const v8 = await import('node:v8'); const vm = await import('node:vm');
  v8.setFlagsFromString('--expose-gc'); const gc = vm.runInNewContext('gc');
  const giro = (inizio) => { for (let s = 0; s < 10_000; s += 1) {
    const eventi = [];
    for (let k = 0; k < 20; k += 1) eventi.push({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: k + 1,
      value: { tipo: 'consumo-fornitore', provider: k % 2 ? { strano: inizio + s } : `forn-${inizio + s}-${k}`, model: 'm', usage: { prompt_tokens: 10, completion_tokens: 1 } } });
    rapportoConsumo(eventi);
  } };
  giro(0); gc(); const prima = process.memoryUsage().heapUsed;
  giro(1_000_000); gc(); const dopo = process.memoryUsage().heapUsed;
  assert.ok(dopo - prima < 4 * 1024 * 1024, `heap +${((dopo - prima) / 1048576).toFixed(1)} MB`);
});

// cura dell'unione 029 (verifica punto 4): i token persi non superano l'ingresso; la spesa evitabile non supera il vero
test('029 cura unione — rottura dopo una compattazione: persi limitati all ingresso, guadagno solo come spesa e mai oltre il vero', () => {
  const eventi = [
    anth(20_000, 0, 20_000, 100, imp()),
    anth(20_500, 20_000, 0, 100, imp()),
    anth(5_000, 0, 4_500, 100, imp({ memoria: 'm2' })),
    anth(5_200, 4_500, 0, 100, imp({ memoria: 'm2' })),
    anth(6_000, 0, 5_500, 100, imp({ memoria: 'm3' })),
  ];
  const r = rapportoConsumo(eventi);
  assert.deepEqual(r.rotture.map((x) => x.tokenPersi), [5_000, 4_500]);
  for (const x of r.rotture) assert.ok(x.tokenPersi <= eventi[x.indice].value.usage.prompt_tokens);
  const c = r.consigli.find((x) => x.codice === 'rotture-ripetute');
  assert.equal(c.guadagno.token, undefined, 'mai «token in meno»: si rileggono dalla cache, scende solo la spesa');
  // il vero massimo (giro 2): solo i token scritti (1,25 → 0,1); su Anthropic i 500 pieni stanno dopo l'ultimo punto di cache e si pagano comunque
  const vero = (4_500 * 1.15) + (4_500 * 1.15);
  assert.ok(Math.abs(c.guadagno.quota - vero / r.peso.totale) < 1e-9, `${c.guadagno.quota} contro ${vero / r.peso.totale}`);
  assert.doesNotMatch(c.testo, /tokens? (rewritten|fewer|less)/u);
  assert.match(c.testo, /about −\d+% of the spend/u);
  assert.ok(righeRapportoConsumo(r).some((riga) => riga.startsWith('Tip: ') && riga.includes(`about −${Math.round(c.guadagno.quota * 100)}% of the spend`)));
});

// cura dell'unione 029 (mutante M4): una chiamata locale non pesa mai, nemmeno nei figli e nella serie nel tempo
test('029 cura unione — figlio su ollama: peso 0 nei sotto-agenti e nella serie', () => {
  const T0 = 1_800_000_000_000;
  const padre = [anth(10_000, 0, 0, 0, imp(), { alle: T0 })];
  const figlio = { id: 'f-locale', eventi: [consumo('ollama', { prompt_tokens: 40_000, completion_tokens: 2_000 }, { alle: T0 + 1_000 }),
    consumo('ollama', { prompt_tokens: 41_000, completion_tokens: 2_000 }, { alle: T0 + 400_000 })] };
  const r = rapportoConsumo(padre, { figli: [figlio] });
  assert.equal(r.chiamateLocali, 2);
  assert.equal(r.sottoAgenti.elenco[0].peso, 0);
  assert.equal(r.sottoAgenti.peso, 0);
  assert.deepEqual(r.serie.punti.map((p) => [p.peso, p.pesoSottoAgenti]), [[10_000, 0], [0, 0]]);
});

// cura dell'unione 029, giro 2 (verifica: quota 30,9% contro un massimo vero di 29,7%): la sessione finta del verificatore
test('029 cura unione giro 2 — sessione finta del verificatore: la spesa evitabile non supera il massimo vero, la compattazione non promette risparmi', () => {
  const T0 = 1_800_000_000_000;
  const ev = [anth(5_000, 0, 4_500, 100, imp(), { alle: T0 }), anth(10_500, 4_500, 5_500, 100, imp(), { alle: T0 + 60_000 }), compattata(),
    anth(5_000, 0, 4_500, 100, imp(), { alle: T0 + 120_000 }), anth(5_200, 4_500, 0, 100, imp(), { alle: T0 + 180_000 }),
    consumo('ollama', { prompt_tokens: 4_800, completion_tokens: 300 }, { alle: T0 + 190_000 }), compattata(),
    anth(6_000, 0, 5_500, 100, imp(), { alle: T0 + 240_000 })];
  const figli = [{ id: 'f', eventi: [anth(3_000, 0, 0, 160, imp(), { alle: T0 + 1_000 })] }];
  const r = rapportoConsumo(ev, { figli });
  assert.equal(r.rotture.length, 2);
  const tettoVero = r.rotture.reduce((s, x) => s + Math.min(x.tokenPersi, x.cacheScritta), 0) * 1.15;
  const evitabile = r.rotture.reduce((s, x) => s + x.pesoEvitabile, 0);
  assert.ok(evitabile <= tettoVero + 1e-9, `${evitabile / r.peso.totale} contro il massimo vero ${tettoVero / r.peso.totale}`);
  assert.ok(Math.abs(evitabile - tettoVero) < 1e-9, 'su Anthropic la spesa evitabile è proprio quella dei token scritti');
  const c = r.consigli.find((x) => x.codice === 'rotture-ripetute' && x.causa === 'compattazione');
  assert.equal(c.guadagno.quota, null, 'la compattazione è voluta: nessuna quota');
  assert.equal(c.testo, 'The context was rewritten 2 times: this is normal in long sessions.');
  assert.ok(righeRapportoConsumo(r).includes('Tip: The context was rewritten 2 times: this is normal in long sessions.'));
  assert.ok(!righeRapportoConsumo(r).some((riga) => riga.startsWith('Tip: ') && /compact|%/iu.test(riga)));
});

// giro 2: dove le scritture NON si dichiarano (OpenAI) i persi tornano come token pagati pieni, e quelli sì si potevano rileggere
test('029 cura unione giro 2 — OpenAI senza scritture dichiarate: i pieni contano nella spesa evitabile', () => {
  const oai = (ingresso, letti, impronte) => consumo('openai', { prompt_tokens: ingresso, completion_tokens: 50, prompt_tokens_details: { cached_tokens: letti } }, { impronte });
  const r = rapportoConsumo([oai(10_000, 0, imp()), oai(10_500, 9_000, imp()), oai(11_000, 0, imp({ strumenti: 'X' }))]);
  assert.deepEqual(r.rotture.map((x) => [x.indice, x.tokenPersi, x.cacheScritta]), [[2, 9_000, 0]]);
  assert.ok(Math.abs(r.rotture[0].pesoEvitabile - 9_000 * (PESI_STIMATI.ingresso - PESI_STIMATI.cacheLetta)) < 1e-9, String(r.rotture[0].pesoEvitabile));
});

// giro 2 (mutanti V3, V5, V7 sulla copia pulita): pesi del fornitore nella spesa evitabile, arrotondamento della CLI, tetto 1 della quota
test('029 cura unione giro 2 — pesi del fornitore, arrotondamento e tetto della quota', () => {
  const eventi = [anth(5_000, 0, 4_500, 100, imp()), anth(5_200, 4_500, 0, 100, imp()), anth(6_000, 0, 5_500, 100, imp({ memoria: 'm3' }))];
  const r = rapportoConsumo(eventi, { pesi: { ingresso: 1, cacheLetta: 0.5, cacheScritta: 2, uscita: 5 } });
  assert.equal(r.rotture.length, 1);
  assert.ok(Math.abs(r.rotture[0].pesoEvitabile - 4_500 * 1.5) < 1e-9, String(r.rotture[0].pesoEvitabile));
  assert.equal(testoDellaSpesa(0.296), 'about −30% of the spend');
  const finto = { peso: { totale: 100 }, rotture: [{ causa: ['memoria'], tokenPersi: 10, pesoEvitabile: 500 }, { causa: ['memoria'], tokenPersi: 10, pesoEvitabile: 500 }] };
  assert.equal(consigliConsumo(finto).find((c) => c.codice === 'rotture-ripetute').guadagno.quota, 1);
});

// cura dell'unione 029, giro 3 (verifica S8): due cause sulla STESSA rottura davano due consigli da «−56%» ciascuno (112% contro 56%)
test('029 cura unione giro 3 — due cause sulla stessa rottura: la somma dei consigli non supera mai il massimo vero', () => {
  const ev = [];
  for (let n = 0; n < 3; n++) {
    const im = imp({ sistema: `s${n}`, istruzioni: `i${n}` });
    ev.push(anth(20_100, 0, 20_000, 10, im), anth(20_100, 20_000, 0, 10, im));
  }
  const r = rapportoConsumo(ev);
  assert.equal(r.rotture.length, 2);
  assert.ok(r.rotture.every((x) => x.causa.includes('sistema') && x.causa.includes('istruzioni')), JSON.stringify(r.rotture.map((x) => x.causa)));
  const massimo = r.rotture.reduce((s, x) => s + x.pesoEvitabile, 0) / r.peso.totale;
  assert.ok(massimo > 0.5, String(massimo));
  const rotte = r.consigli.filter((c) => c.codice === 'rotture-ripetute');
  assert.equal(rotte.length, 1, 'una rottura conta una volta sola: un consiglio solo con le cause unite');
  assert.deepEqual(rotte[0].cause, ['sistema', 'istruzioni']);
  assert.equal(rotte[0].numero, 2);
  const somma = rotte.reduce((s, c) => s + (c.guadagno.quota ?? 0), 0);
  assert.ok(somma <= massimo + 1e-9, `somma ${somma} contro il massimo vero ${massimo}`);
  const tip = righeRapportoConsumo(r).filter((riga) => riga.startsWith('Tip: ') && /%/u.test(riga));
  assert.equal(tip.length, 1, tip.join(' | '));
  assert.match(tip[0], /system prompt and instructions changed/u);
});

// giro 3: la somma resta sotto il massimo vero anche con cause miste (una rottura a due cause, altre a una)
test('029 cura unione giro 3 — cause miste: ogni rottura entra in un solo consiglio, la compattazione resta a parte', () => {
  const finto = { peso: { totale: 200 }, rotture: [
    { causa: ['sistema', 'istruzioni'], tokenPersi: 10, pesoEvitabile: 30 }, { causa: ['sistema'], tokenPersi: 10, pesoEvitabile: 20 },
    { causa: ['sistema'], tokenPersi: 10, pesoEvitabile: 20 }, { causa: ['istruzioni', 'sistema'], tokenPersi: 10, pesoEvitabile: 25 },
    { causa: ['strumenti', 'compattazione'], tokenPersi: 10, pesoEvitabile: 10 }, { causa: ['strumenti'], tokenPersi: 10, pesoEvitabile: 10 },
    { causa: ['compattazione'], tokenPersi: 10, pesoEvitabile: 0 }, { causa: ['abilita'], tokenPersi: 10, pesoEvitabile: 5 },
    { causa: ['memoria'], tokenPersi: 10, pesoEvitabile: 5 }, { causa: ['abilita', 'memoria'], tokenPersi: 10, pesoEvitabile: 5 }] };
  const rotte = consigliConsumo(finto).filter((c) => c.codice === 'rotture-ripetute');
  assert.deepEqual(rotte.map((c) => [c.causa, c.numero, c.guadagno.quota]).sort(),
    [['abilita', 3, 15 / 200], ['compattazione', 2, null], ['sistema', 4, 95 / 200], ['strumenti', 2, 20 / 200]]);
  assert.deepEqual(rotte.find((c) => c.causa === 'abilita').cause, ['abilita', 'memoria'], 'due gruppi uniti da una rottura comune');
  const somma = rotte.reduce((s, c) => s + (c.guadagno.quota ?? 0), 0);
  assert.ok(somma <= 130 / 200 + 1e-9, String(somma));
});

// giro 3 (mutante H3): Anthropic con cache_creation_input_tokens: 0 DICHIARATO non ha scritto niente: nessun pieno evitabile
test('029 cura unione giro 3 — scritture dichiarate a zero: su Anthropic nessuna spesa evitabile', () => {
  const ev = [anth(9_100, 0, 9_000, 10, imp()), anth(9_100, 0, 0, 10, imp({ sistema: 'b' })),
    anth(9_100, 9_000, 0, 10, imp({ sistema: 'b' })), anth(9_100, 0, 0, 10, imp({ sistema: 'c' }))];
  const r = rapportoConsumo(ev);
  assert.equal(r.rotture.length, 2);
  assert.deepEqual(r.rotture.map((x) => x.pesoEvitabile), [0, 0]);
  assert.equal(r.consigli.find((c) => c.codice === 'rotture-ripetute').guadagno.quota, null);
});

// giro 3 (mutante H6): il singolare nella CLI, per ogni causa
test('029 cura unione giro 3 — CLI: «1 time», mai «1 times»', () => {
  for (const causa of ['scadenza', 'persa-dal-fornitore', 'compattazione', 'modello', 'fornitore', 'memoria']) {
    const c = consigliConsumo({ peso: { totale: 100 }, soglie: { rottureRipetute: 1 }, rotture: [{ causa: [causa], tokenPersi: 10, pesoEvitabile: 5 }] })[0];
    assert.match(c.testo, /\b1 time\b/u, c.testo);
    assert.doesNotMatch(c.testo, /\b1 times\b/u, c.testo);
  }
});

// giro 4 (verifica T1): il modello in testa a un gruppo misto non presta il suo testo fisso al conteggio di tutto il gruppo
test('029 cura unione giro 4 — CLI: modello in testa a un gruppo misto, il testo conta le rotture del gruppo e nomina tutte le cause', () => {
  const c = consigliConsumo({ peso: { totale: 100 }, rotture: [{ causa: ['modello', 'istruzioni'], tokenPersi: 10, pesoEvitabile: 5 },
    { causa: ['modello'], tokenPersi: 10, pesoEvitabile: 5 }, { causa: ['istruzioni'], tokenPersi: 10, pesoEvitabile: 5 }] })
    .filter((x) => x.codice === 'rotture-ripetute');
  assert.equal(c.length, 1); assert.equal(c[0].numero, 3);
  assert.doesNotMatch(c[0].testo, /Switching model/u, c[0].testo);
  assert.match(c[0].testo, /^The cache broke 3 times because the model and instructions changed .*keep them stable/u, c[0].testo);
  const f = consigliConsumo({ peso: { totale: 100 }, rotture: [{ causa: ['fornitore', 'modello'], tokenPersi: 10, pesoEvitabile: 5 },
    { causa: ['fornitore'], tokenPersi: 10, pesoEvitabile: 5 }] }).find((x) => x.codice === 'rotture-ripetute');
  assert.match(f.testo, /^The cache broke 2 times because the provider and model changed/u, f.testo);
  // da solo il modello tiene il suo testo
  const m = consigliConsumo({ peso: { totale: 100 }, rotture: [{ causa: ['modello'], tokenPersi: 10, pesoEvitabile: 5 }, { causa: ['modello'], tokenPersi: 10, pesoEvitabile: 5 }] })[0];
  assert.match(m.testo, /^Switching model restarted the cache 2 times/u, m.testo);
});

// giro 4 (mutanti K4 e K5 della verifica): due gruppi già sopra la soglia si uniscono, e le rotture dopo l unione vanno nel gruppo unito
test('029 cura unione giro 4 — unione di gruppi: un consiglio solo, nessuna rottura persa o contata due volte', () => {
  const r = (causa, pesoEvitabile = 10) => ({ causa, tokenPersi: 10, pesoEvitabile });
  const solo = (rotture) => consigliConsumo({ peso: { totale: 1000 }, rotture }).filter((x) => x.codice === 'rotture-ripetute');
  // K4: [A], [A], [B], [B], [A,B] -> un consiglio con 5, quota = somma dei pesi (mai il gruppo assorbito contato ancora)
  const k4 = solo([r(['sistema']), r(['sistema']), r(['istruzioni']), r(['istruzioni']), r(['sistema', 'istruzioni'])]);
  assert.deepEqual(k4.map((c) => [c.numero, [...c.cause].sort(), c.guadagno.quota]), [[5, ['istruzioni', 'sistema'], 50 / 1000]]);
  // K5: [A], [B], [A,B], [B], [B] -> le due rotture dopo l unione restano nel gruppo unito
  const k5 = solo([r(['sistema']), r(['istruzioni']), r(['sistema', 'istruzioni']), r(['istruzioni']), r(['istruzioni'])]);
  assert.deepEqual(k5.map((c) => [c.numero, c.tokenPersi, c.guadagno.quota]), [[5, 50, 50 / 1000]]);
  // catena A+B, B+C, A: un consiglio solo, somma delle quote sotto il massimo vero
  const catena = solo([r(['sistema', 'istruzioni'], 30), r(['istruzioni', 'strumenti'], 20), r(['sistema'], 10)]);
  assert.deepEqual(catena.map((c) => [c.numero, [...c.cause].sort()]), [[3, ['istruzioni', 'sistema', 'strumenti']]]);
  assert.ok(catena.reduce((s, c) => s + (c.guadagno.quota ?? 0), 0) <= 60 / 1000 + 1e-12);
});
