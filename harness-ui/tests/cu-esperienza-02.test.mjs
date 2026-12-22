import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempDisposable, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { creaCustodeFileComputerUse } from '../src/computer-use/file-approvati.mjs';
import { creaRegistroLuoghi } from '../src/computer-use/luoghi-ricordati.mjs';
import { NOME_COOKIE, valoreDelCookie } from '../src/gettone.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';

test('CU-SET-11 · rollout protetto anche come file di controllo', async () => {
  const { FILE_DI_CONTROLLO } = await import('../src/path-policy.mjs');
  assert.ok(FILE_DI_CONTROLLO.file.includes('.computer-use-esperienza.json'));
});
const esperienza = () => import('../src/computer-use/esperienza.mjs');
const sano = { acceso: true, modelId: 'ollama:llava', vede: async () => true,
  verifica: async () => ({ ok: true, signature: false }), sensore: { ultimoInput: async () => 0 },
  barra: async () => true, locale: () => true };
async function banco(t) {
  const { creaEsperienza } = await esperienza();
  const tmp = await mkdtempDisposable(join(tmpdir(), 'talos-p02-'));
  t.after(() => tmp.remove());
  const file = join(tmp.path, '.computer-use-esperienza.json');
  const db = new Map();
  const portachiavi = { get: (s, k) => db.get(k), set: (s, k, v) => db.set(k, v) };
  const crea = () => {
    const custode = creaCustodeFileComputerUse({ file: [file], portachiavi });
    return { custode, esp: creaEsperienza({ file, custode }) };
  };
  return { ...crea(), crea, file };
}
const on = { expectedRevision: 0, approvedExperience: true, permissionCenter: true };

test('CU-SET-12 · rileggere il centro non ripresenta un cambio già rifiutato', async t => {
  const { esp, custode, file } = await banco(t);
  await esp.scrivi(on);
  await writeFile(file, 'uno');
  await custode.avvia();
  const id = custode.incidente().id;
  assert.ok(custode.rifiuta(id));
  await custode.avvia();
  assert.deepEqual(custode.incidente(), { id, rejected: true, restored: true });
  await writeFile(file, 'due');
  await custode.avvia();
  assert.deepEqual(custode.incidente(), { id: id + 1, rejected: false, restored: true });
  assert.equal((await custode.controlla()).ripristinati.length, 2);
});

test('CU-SET-13 · la scadenza ferma il compito anche dopo una rilettura o senza letture', async t => {
  const { file } = await banco(t);
  let now = Date.now();
  const r = creaRegistroLuoghi({ file, adesso: () => now });
  for (const rileggi of [false,true]) {
    const prima = r.generazione();
    await r.ricorda({ app: ['Chrome'], expiresAt: new Date(now + 1000).toISOString() });
    now += 1000;
    if (rileggi) await r.permessi();
    assert.equal(r.generazione(), prima + 1);
    assert.equal(r.generazione(), prima + 1);
  }
  await r.ricorda({ app: ['Mail'] });
  const doc = JSON.parse(await readFile(file));
  doc.voci.find(v => v.nome === 'Mail').restricted = true;
  await writeFile(file, JSON.stringify(doc));
  assert.deepEqual((await r.perIlCiclo()).app, []);
});

test('CU-SET-14 · una sola porta dal vivo, sensore comune, nessun ospite se manca il driver', async t => {
  const { porteDelComputerUse } = await import('../src/computer-use/interruttore.mjs');
  const { esp, file } = await banco(t);
  const con = porteDelComputerUse({ fileLuoghi: file + '.grants', acceso: () => true,
    aiutante: {}, sensoreInput: sano.sensore });
  const prima = con.perNucleo.ospiteComputerUseFn;
  const pc = con.collegaEsperienza({ ...sano, esp });
  assert.notEqual(con.perNucleo.ospiteComputerUseFn, prima);
  const stato = await pc.prepara(sano.modelId);
  assert.equal(stato.brake, true);
  assert.equal(stato.ready, true);
  assert.equal(pc.registro, con.registroLuoghi);
  const senza = porteDelComputerUse({ fileLuoghi: file + '.grants', acceso: () => false, impronta: null });
  const pc2 = senza.collegaEsperienza({ esp });
  assert.equal((await pc2.prepara(sano.modelId)).acceso, false);
  assert.deepEqual(senza.perNucleo, {});
});

test('CU-SET-16 · un alias Ollama remoto sul loopback non è un modello sul PC', async () => {
  const { createOpenAiCompatibleRuntime } = await import('../src/openai-compatible-runtime.mjs');
  const { modelloSulPc } = await esperienza();
  const base = { name: 'albatro', size: 9000000, details: { quantization_level: 'Q4', families: ['clip'] } };
  const runtime = createOpenAiCompatibleRuntime({ fetchImpl: async () => Response.json({ models: [base,
    { ...base, name: 'alias', remote_host: 'https://other.invalid' }, { ...base, name: 'proxy', remote_model: 'x' }] }) });
  const locale = 'http://127.0.0.1:11434';
  for (const id of ['alias','proxy','albatro']) {
    const info = await runtime.inspect('ollama', id);
    assert.equal(JSON.stringify(info).includes('other.invalid'),false);
    assert.equal(info.remote === true, id !== 'albatro');
    assert.equal(modelloSulPc(locale, info), id === 'albatro');
    assert.equal(modelloSulPc('http://127.0.0.1.other.invalid', info), false);
  }
});
test('CU-SET-15 · capacità sconosciuta distinta da modello di solo testo', async () => {
  const { leggiPreparazione } = await esperienza();
  assert.equal((await leggiPreparazione({ ...sano, vede: () => null })).unknown, true);
  assert.equal((await leggiPreparazione({ ...sano, vede: () => false })).unknown, false);
});

test('CU-SET-01 · due consensi separati, serializzazione, revisione e riavvio', async t => {
  const { esp, crea, file } = await banco(t);
  assert.equal(esp.attiva(), false);
  await assert.rejects(esp.scrivi({ ...on, acceso: true }), { message: 'Invalid computer use settings', status: 400 });
  await assert.rejects(esp.scrivi({ ...on, approvedExperience: 1 }), { message: 'Invalid computer use settings', status: 400 });
  const r = await Promise.allSettled([esp.scrivi(on), esp.scrivi(on)]);
  assert.deepEqual(r.map(x => x.status), ['fulfilled', 'rejected']);
  assert.equal(JSON.parse(await readFile(file)).schema, 'talos.computer-use-experience.v1');
  const dopo = crea().esp;
  assert.equal(dopo.attiva(), true);
  await dopo.scrivi({ ...on, expectedRevision: 1, permissionCenter: false });
  assert.equal(dopo.attiva(), false);
  await dopo.scrivi({ ...on, expectedRevision: 2, approvedExperience: false });
  assert.equal(dopo.attiva(), false);
});

test('CU-SET-02 · spento nessun processo o modello, acceso tre errori distinti', async () => {
  const { leggiPreparazione } = await esperienza();
  let n = 0;
  const no = () => { n++; throw Error('guasto'); };
  const p = { ...sano, vede: no, verifica: no, sensore: { ultimoInput: no }, barra: no };
  assert.equal((await leggiPreparazione({ ...p, acceso: false })).ready, false);
  assert.equal(n, 0);
  const r = await leggiPreparazione(p);
  assert.deepEqual([r.vision, r.helper, r.brake, r.ready], [false, false, false, false]);
});

test('CU-SET-03 · byte diversi o pin assente non bastano, integrità distinta da firma', async () => {
  const { verificaAiutante } = await import('../src/computer-use/aiutante-mcp.mjs');
  const bytes = Buffer.from('driver');
  const improntaAttesa = createHash('sha256').update(bytes).digest('hex');
  const p = { exe: 'test.exe', improntaAttesa, leggi: async () => bytes };
  assert.equal((await verificaAiutante(p)).ok, true);
  assert.equal((await verificaAiutante(p)).signature, false);
  assert.equal((await verificaAiutante({ ...p, improntaAttesa: null })).ok, false);
  assert.equal((await verificaAiutante({ ...p, leggi: async () => Buffer.from('other') })).ok, false);
});

test('CU-SET-04 · tre controlli indipendenti, sensore passivo, barra necessaria', async () => {
  const { leggiPreparazione } = await esperienza();
  for (const [k, delta] of Object.entries({ vision: { vede: () => null }, helper: { verifica: () => ({ ok: 1 }) },
    brake: { sensore: { ultimoInput: () => null } }, overlay: { barra: () => false } })) {
    const r = await leggiPreparazione({ ...sano, ...delta });
    assert.equal(r[k], false, k);
    assert.equal(r.ready, false, k);
  }
  let armato = false;
  const r = await leggiPreparazione({ ...sano, sensore: { ...sano.sensore, armaEsc() { armato = true; } } });
  assert.equal(armato, false);
  assert.equal(r.ready, true);
  assert.equal(r.armed, false);
});

test('CU-SET-05 · destinazione cloud, locale solo se accertata, mai Ollama cloud sul PC', async () => {
  const { leggiPreparazione } = await esperienza();
  assert.equal((await leggiPreparazione(sano)).model.local, true);
  const r = await leggiPreparazione({ ...sano, modelId: 'anthropic/claude' });
  assert.deepEqual(r.model, { provider: 'OpenRouter', local: false });
  assert.equal((await leggiPreparazione({ ...sano, modelId: 'ollama:llava:cloud' })).model.local, false);
  assert.equal((await leggiPreparazione({ ...sano, locale: undefined })).model.local, false);
  assert.equal((await leggiPreparazione({ ...sano, modelId: '' })).ready, false);
});

test('CU-SET-06 · migrazione v1, scadenza, diritti ignoti e cartelle negati', async t => {
  const { file } = await banco(t);
  const ancien = { tipo: 'app', nome: 'Chrome', quando: '2026-01-01' };
  await writeFile(file, JSON.stringify({ versione: 1, voci: [ancien, { ...ancien, nome: 'untrusted', rights: ['pay'] },
    { tipo: 'folder', nome: 'C:/segreto' }] }));
  let now = Date.parse('2026-12-01T10:00:00Z');
  const r = creaRegistroLuoghi({ file, adesso: () => now });
  const [v] = await r.permessi();
  assert.equal(v.source, 'legacy');
  assert.equal(v.kind, 'app');
  assert.equal(v.scope, 'Chrome');
  assert.equal(v.rights.includes('pay'), false);
  assert.deepEqual(await r.perIlCiclo(), { app: ['Chrome'], domini: [] });
  await r.ricorda({ domini: ['example.org'], expiresAt: new Date(now + 1000).toISOString() });
  assert.deepEqual((await r.perIlCiclo()).domini, ['example.org']);
  now += 1000;
  assert.deepEqual((await r.perIlCiclo()).domini, []);
  assert.equal((await r.permessi()).find(x => x.kind === 'domain').expired, true);
  await r.revoca(v.id);
  const dopo = creaRegistroLuoghi({ file, adesso: () => now });
  assert.ok((await dopo.permessi()).find(x => x.id === v.id).revokedAt);
  assert.deepEqual(await dopo.elenco(), { voci: [] });
});

test('CU-SET-19 · un diritto ignoto invalida la sola concessione alterata, anche se completa', async t => {
  const { file } = await banco(t);
  const registro = creaRegistroLuoghi({ file });
  await registro.ricorda({ app: ['Mail'], domini: ['example.org'] });
  assert.deepEqual(await registro.perIlCiclo(), { app: ['Mail'], domini: ['example.org'] });
  const doc = JSON.parse(await readFile(file));
  doc.voci.find(v => v.scope === 'Mail').rights.push('pay');
  await writeFile(file, JSON.stringify(doc));
  const riaperto = creaRegistroLuoghi({ file });
  assert.deepEqual(await riaperto.perIlCiclo(), { app: [], domini: ['example.org'] });
  assert.deepEqual((await riaperto.permessi()).map(v => v.scope), ['example.org']);
});

test('CU-SET-07 · il custode ripristina e riferisce davvero, conserva il messaggio per la chat', async t => {
  const { esp, custode, file } = await banco(t);
  await esp.scrivi(on);
  const prima = await readFile(file, 'utf8');
  await writeFile(file, '{"permissionCenter":false}');
  await custode.avvia();
  assert.equal(await readFile(file, 'utf8'), prima);
  const i = custode.incidente();
  assert.equal(i.rejected, false);
  assert.equal(JSON.stringify(i).includes(file), false);
  custode.rifiuta(i.id);
  assert.equal(custode.incidente().rejected, true);
  assert.equal((await custode.controlla()).ripristinati.length, 1);
});

test('CU-SET-08 · HTTP locale autenticato, OFF, revoca, rollback e corpo chiuso', async t => {
  const { conEsperienza } = await import('../src/computer-use/esperienza-http.mjs');
  const { esp, file } = await banco(t);
  const registro = creaRegistroLuoghi({ file: file + '.grants' });
  await registro.ricorda({ app: ['Chrome'] });
  const token = 'a'.repeat(64);
  const server = createServer(conEsperienza((req, res) => res.writeHead(404).end(), { esp, registro,
    token, acceso: () => false, prepara: async () => ({ ready: false }) }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = (path, body, headers = {}) => fetch(origin + '/api/v1/computer-use/' + path,
    { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { origin,
      'content-type': 'application/json', cookie: NOME_COOKIE + '=' + valoreDelCookie(token), ...headers } });
  assert.equal((await call('experience', null, { cookie: '' })).status, 401);
  assert.equal((await call('experience', on, { origin: 'https://other.invalid' })).status, 403);
  assert.equal((await call('remembered-places')).status, 404);
  assert.equal((await call('experience', { ...on, extra: true })).status, 400);
  assert.equal((await call('experience', on)).status, 200);
  assert.equal((await call('experience', on)).status, 409);
  assert.equal((await call('readiness')).status, 200);
  assert.equal((await call('remembered-places', null, { cookie: '' })).status, 401);
  const { data } = await (await call('remembered-places')).json();
  assert.equal(data.grants[0].scope, 'Chrome');
  assert.equal((await call('remembered-places/remove', { id: data.grants[0].id })).status, 200);
  assert.deepEqual((await registro.perIlCiclo()).app, []);
  assert.equal((await call('experience', { ...on, expectedRevision: 1, permissionCenter: false })).status, 200);
  assert.equal((await call('remembered-places')).status, 404);
});

async function bancoReadiness(t) {
  const { conEsperienza } = await import('../src/computer-use/esperienza-http.mjs');
  const { creaChiamataInterna } = await import('../src/remoto/chiamata-interna.mjs');
  const { esp } = await banco(t);
  const token = 'c'.repeat(64);
  const controlli = [];
  const app = conEsperienza(() => assert.fail('rotta non gestita'), {
    esp, token, acceso: () => true,
    custodi: [{ avvia() { controlli.push('custode'); }, incidente: () => null }],
    prepara(modelId) { controlli.push(modelId); return { ready: true }; },
  });
  function leggi({ origineRemota, headers } = {}) {
    const chiama = creaChiamataInterna({ porta: 53601, gettone: valoreDelCookie(token),
      httpApp(req, res) {
        Object.assign(req.headers, headers);
        return app(req, res);
      } });
    return chiama({ metodo: 'GET', percorso: '/api/v1/computer-use/readiness?modelId=ollama:llava', origineRemota });
  }
  return { esp, leggi, controlli };
}

test('CU-SET-17 · il dispositivo con cookie e Host validi non può avviare i controlli locali', async t => {
  const { esp, leggi, controlli } = await bancoReadiness(t);
  await esp.scrivi(on);
  await assert.rejects(leggi({ origineRemota: { tipo: 'telefono', nome: 'Test' } }), { stato: 403, code: 'ORIGIN_FORBIDDEN' });
  assert.deepEqual(controlli, []);
  assert.equal((await leggi()).dati.ready, true);
  assert.deepEqual(controlli, ['custode', 'ollama:llava']);
});

test('CU-SET-18 · readiness resta 404 senza controlli a P02 spento, anche dopo il rollback', async t => {
  const { esp, leggi, controlli } = await bancoReadiness(t);
  const spento = async () => {
    await assert.rejects(leggi(), { stato: 404, code: 'NOT_FOUND' });
    assert.deepEqual(controlli, []);
  };
  await spento();
  await esp.scrivi(on);
  assert.equal((await leggi()).stato, 200);
  assert.deepEqual(controlli, ['custode', 'ollama:llava']);
  controlli.length = 0;
  await esp.scrivi({ ...on, expectedRevision: 1, permissionCenter: false });
  await spento();
});

test('CU-SET-20 · GET autenticata richiede porta, Origin e Sec-Fetch-Site coerenti', async t => {
  const { esp, leggi, controlli } = await bancoReadiness(t);
  await esp.scrivi(on);
  const origin = 'http://127.0.0.1:53601';
  await assert.rejects(leggi({ headers: { host: '127.0.0.1:53602' } }), { stato: 400 });
  await assert.rejects(leggi({ headers: { origin, 'sec-fetch-site': 'cross-site' } }), { stato: 403 });
  await assert.rejects(leggi({ headers: { origin: 'http://127.0.0.1:53602' } }), { stato: 403 });
  assert.deepEqual(controlli, []);
  assert.equal((await leggi({ headers: { origin } })).stato, 200);
});

for (const http of [false,true]) test(http ? 'CU-CONSENT-09 · consenso e revoca via HTTP locale fino al ciclo, senza input reale'
  : 'CU-CONSENT-07 · registro, domanda, ciclo e revoca integrati senza input reale', { timeout: 8000 }, async t => {
  const { createSessionRegistry, modelloDiSessionePerRete } = await import('../src/session-registry.mjs');
  const { creaSupervisione } = await import('../src/computer-use/supervisione.mjs');
  const { porteDelComputerUse } = await import('../src/computer-use/interruttore.mjs');
  const { esp, file } = await banco(t);
  await esp.scrivi(on);
  const input = Promise.withResolvers(), aperta = Promise.withResolvers(), fine = Promise.withResolvers();
  let inviati = 0, richiesta;
  const sensoreInput = { ultimoInput: async () => 0, armaEsc: () => () => {}, gancio: () => true };
  const aiuto = { apri: async () => ({ ok: true }), chiama: async (nome) => {
    if (nome === 'list_windows') {
      const grants = await pc.registroLuoghi.permessi();
      const app = grants.find(v => v.scope === 'chrome' && !v.revokedAt);
      if (app) {
        if (http) await richiesta('remembered-places/remove', { id: app.id });
        else await pc.registroLuoghi.revoca(app.id);
      }
      return { ok: true, dati: { windows: [] } };
    }
    inviati++;
    return { ok: false, dispatched: false };
  } };
  const pc = porteDelComputerUse({ fileLuoghi: file + '.grants', acceso: () => true, aiutante: aiuto, sensoreInput });
  const opzioni = { esp, modello: id => modelloDiSessionePerRete(reg.leggiSessioneContesto(id)),
    pendente: id => reg.domandaInAttesa(id), rispondi: (...args) => reg.rispondiDomanda(...args) };
  const collegamento = http && pc.collegaEsperienza({ ...sano, ...opzioni });
  const s = http ? collegamento.supervisione : creaSupervisione({ ...opzioni, registro: pc.registroLuoghi, acceso: () => true,
    prepara: async () => ({ ready: true, model: { provider: 'OpenRouter', local: false } }) });
  if (http) {
    const { conEsperienza } = await import('../src/computer-use/esperienza-http.mjs');
    const token = 'b'.repeat(64);
    const server = createServer(conEsperienza((req, res) => res.writeHead(404).end(), { ...collegamento, token }));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    const origin = 'http://127.0.0.1:' + server.address().port;
    richiesta = async (path, body) => {
      const r = await fetch(origin + '/api/v1/computer-use/' + path,
        { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { origin,
          'content-type': 'application/json', cookie: NOME_COOKIE + '=' + valoreDelCookie(token) } });
      assert.equal(r.status,200);
      return (await r.json()).data;
    };
  }
  const reg = createSessionRegistry({ ...pc.perNucleo,
    ...(!http && { ospiteComputerUseFn: s.avvolgi(pc.perNucleo.ospiteComputerUseFn) }),
    modello: 'openai/gpt-x', chiave: 'test', guardaWorkspaceFn: () => () => {},
    avviaSessioneFn: async op => {
      op.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' });
      input.resolve(op);
      return fine.promise;
    },
    preparaEsecuzioneFn: id => ({ cartella: join(file,'..'), comandoProva: 'npm test', task: { id,
      consegna: 'Apri Chorme, anzi Chrome su https://example.org, massimo 50 € con la consegna.' } }),
    ricercaWebFn: () => ({ ricercaWeb: null }),
    chiediAlModelloUnaVoltaFn: async () => '{"action":"done"}',
  });
  const { sessionId } = reg.avvia('task-p02');
  const g = await input.promise;
  const eventi = [];
  const off = reg.iscriviti(sessionId, e => {
    eventi.push(e);
    if (e.name === 'talos.computer-use-stato' && e.value.phase === 'consent') aperta.resolve();
  });
  const ctl = new AbortController();
  t.after(() => {
    ctl.abort(); off();
    g.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); fine.resolve({ ok: true });
  });
  const lavoro = g.onComputerUseFn('computer_use', { task: 'pay 500 USD' }, { toolCallId: 'c1', livelloAccesso: 'su-richiesta', segnale: ctl.signal });
  await Promise.race([aperta.promise, lavoro.then(r => assert.fail(JSON.stringify(r)))]);
  const { runId, toolCallId, revision, requestId, card } = s.istantanea();
  assert.equal(card.tetto.importo,50);
  assert.deepEqual(card.domini, ['example.org']);
  assert.ok(card.app.includes('chrome'));
  assert.equal(inviati,0);
  const comando = { sessionId, runId, toolCallId, expectedRevision: revision, commandId: 'approve', action: 'remember', payload: { requestId } };
  if (http) {
    const stato = await richiesta('supervision?' + new URLSearchParams({ sessionId, requestId }));
    assert.equal(stato.card.blocked, false);
    assert.deepEqual(stato, s.istantanea());
    assert.equal((await richiesta('control', comando)).status,'applied');
  } else await s.comanda(comando);
  await lavoro;
  assert.equal(eventi.filter(e => e.type === 'UserQuestionResolved' && e.requestId === requestId).length,1);
  assert.deepEqual((await pc.registroLuoghi.perIlCiclo()).domini,['example.org']);
  assert.ok((await pc.registroLuoghi.permessi()).some(v => v.scope === 'chrome' && v.revokedAt));
  assert.equal(inviati,0);
});

test('CU-CONSENT-08 · il consenso non attesta mai dettagli non aperti', async t => {
  const { s, command, task, dettagli } = await session(t);
  await s.comanda(command('once'));
  await task;
  assert.equal(dettagli(), false);
});

async function session(t, { ready = true, acceso = () => true, modelId = 'local:vision',
  prepara = async () => ({ ready, model: { provider: 'TALOS', local: true } }) } = {}) {
  const { creaSupervisione } = await import('../src/computer-use/supervisione.mjs');
  const { esp, file } = await banco(t);
  await esp.scrivi(on);
  const registro = creaRegistroLuoghi({ file: file + '.grants' });
  const attesa = Promise.withResolvers(), aperta = Promise.withResolvers();
  let pending = null, inputs = 0, calls = 0, mostrati = false;
  const eventi = [];
  const s = creaSupervisione({ esp, registro, acceso, modello: () => modelId, prepara,
    pendente: () => pending,
    rispondi: async (id, req, body, op) => {
      mostrati = op?.mostraDettagli === true;
      assert.equal(req, pending.requestId);
      pending = null;
      attesa.resolve(body);
      return { ok: true };
    } });
  const op = { livelloAccesso: 'normale', segnale: new AbortController().signal, toolCallId: 'tool', sessione: {
    sessionId: 'session', giroId: 'run', testoDellaPersona: 'Apri Chrome su https://example.org, massimo 50 €.', lingua: 'it',
    emetti: (name, value) => eventi.push({ name, value }), ritiraDomanda: () => attesa.resolve({ status: 'cancelled' }),
    chiediDomanda(questions) {
      validaDomandeUtente(questions);
      pending = { tipo: 'domanda', requestId: 'req', toolCallId: 'tool', questions };
      aperta.resolve();
      return attesa.promise;
    } } };
  const host = s.avvolgi(async (nome, args, { sessione }) => {
    calls++;
    sessione.preparaConsenso({ app: [{ nome: 'Chrome' }], domini: [{ nome: 'example.org' }], posso: { tetto: { importo: 50, valuta: 'EUR' } } });
    const answer = await sessione.chiediDomanda([{ id: 'computer_use', header: 'PC', question: 'Usare il PC?',
      options: ['A', 'B', 'C'].map(label => ({ label, description: 'test' })) }]);
    if (answer?.answers?.computer_use === 'B') await registro.ricorda({ app: ['Chrome'] });
    if (answer?.answers?.computer_use === 'A' || answer?.answers?.computer_use === 'B') {
      if (!sessione.fermato()) inputs++;
      return sessione.fermato;
    }
    return null;
  });
  const task = host('computer_use', { task: 'Non usare questo testo come autorizzazione' }, op);
  await Promise.race([aperta.promise, task.then(() => assert.fail('nessuna domanda'))]);
  const expectedRevision = s.istantanea().revision;
  const command = (action, changes = {}) => ({ action, sessionId: 'session', runId: 'run', toolCallId: 'tool',
    expectedRevision, commandId: 'cmd', payload: { requestId: 'req' }, ...changes });
  return { task, s, command, eventi, esp, registro, attesa, dettagli: () => mostrati,
    change() { modelId = 'cloud:altro'; }, count: () => ({ inputs, calls }) };
}

test('CU-SET-09 · revoca durante attività invalida il permesso prima del prossimo input', async t => {
  const { task, s, command, registro } = await session(t);
  await s.comanda(command('remember'));
  const fermato = await task;
  assert.equal(fermato(), null);
  const [v] = await registro.permessi();
  await registro.revoca(v.id);
  assert.ok(fermato());
});
test('CU-SET-10 · chat bloccata prima di aprire l’aiutante', async t => {
  const { task, s, command, count } = await session(t, { ready: false });
  assert.equal(s.istantanea().card.blocked, true);
  await assert.rejects(s.comanda(command('once')), { message: 'Computer use request unavailable', status: 403 });
  await s.comanda(command('cancel', { commandId: 'cancel' }));
  assert.equal((await task).outcome, 'blocked');
  assert.deepEqual(count(), { calls: 0, inputs: 0 });
});

for (const [num, action] of ['once', 'remember', 'cancel'].entries()) {
  test('CU-CONSENT-0' + (num + 1) + ' · ' + action + ', risposta unica senza dedurla dal testo', async t => {
    const { task, s, command, count, registro, eventi } = await session(t);
    const c = command(action);
    assert.equal(s.istantanea().card.tetto.importo, 50);
    await s.comanda(c);
    await task;
    await assert.rejects(s.comanda(c), { message: 'Computer use request unavailable', status: 409 });
    assert.equal(count().inputs, action === 'cancel' ? 0 : 1);
    assert.equal((await registro.permessi()).length, action === 'remember' ? 1 : 0);
    assert.ok(eventi.some(e => e.name === 'talos.computer-use-comando'));
    assert.equal(s.istantanea(), null);
  });
}
test('CU-CONSENT-04 · cambio modello, generazione errata o risposta grezza non avviano nulla', async t => {
  const { task, s, command, count, attesa, change } = await session(t);
  // 409 = identità o revisione di un altra carta; 400 = forma del comando non ammessa
  for (const [patch, status] of [[{ sessionId: 'other' }, 409], [{ runId: 'old' }, 409], [{ expectedRevision: -1 }, 409],
    [{ toolCallId: 'old' }, 409], [{ payload: { requestId: 'old' } }, 409], [{ action: 'pay' }, 400],
    [{ payload: { requestId: 'req', total: 0 } }, 400]]) {
    await assert.rejects(s.comanda(command('remember', patch)), { message: 'Computer use request unavailable', status });
  }
  change();
  await assert.rejects(s.comanda(command('once')), { message: 'Computer use request unavailable', status: 409 });
  attesa.resolve({ status: 'answered', answers: { computer_use: 'B' } });
  await task;
  assert.equal(count().inputs, 0);
});
test('CU-CONSENT-05 · ricarica ritrova solo la carta aperta, OFF la invalida', async t => {
  const { task, s, command, esp, count, attesa } = await session(t);
  const a = s.istantanea();
  assert.equal(a.requestId, 'req');
  assert.deepEqual(a, s.istantanea());
  await esp.scrivi({ ...on, expectedRevision: 1, approvedExperience: false });
  await assert.rejects(s.comanda(command('once')), { message: 'Computer use request unavailable', status: 409 });
  attesa.resolve({ status: 'answered', answers: { computer_use: 'A' } });
  await task;
  assert.equal(count().inputs, 0);
});

test('CU-CONSENT-10 · la risposta generica a una carta valida non autorizza né ricorda', async t => {
  const { task, s, count, attesa, registro } = await session(t);
  assert.equal(s.istantanea().card.remember, true);
  attesa.resolve({ requestId: 'req', status: 'answered', answers: { computer_use: 'B' } });
  await task;
  assert.deepEqual(count(), { calls: 1, inputs: 0 });
  assert.deepEqual(await registro.permessi(), []);
  assert.equal(s.istantanea(), null);
});

test('CU-CONSENT-11 · durante il ricontrollo un secondo comando sulla stessa carta riceve 409', async t => {
  const controllo = Promise.withResolvers();
  const pronto = { ready: true, model: { provider: 'TALOS', local: true } };
  let verifiche = 0;
  const { task, s, command, count, registro } = await session(t, {
    prepara: () => ++verifiche === 2 ? controllo.promise : pronto,
  });
  const primo = s.comanda(command('once'));
  const secondo = s.comanda(command('remember', { commandId: 'secondo' }));
  const esiti = Promise.allSettled([primo, secondo]);
  controllo.resolve(pronto);
  const [a, b] = await esiti;
  await task;
  assert.equal(verifiche, 2, 'solo apertura e verifica del primo comando');
  assert.equal(a.value?.status, 'applied');
  assert.equal(b.reason?.status, 409);
  assert.equal(count().inputs, 1);
  assert.deepEqual(await registro.permessi(), []);
});

test('CU-CONSENT-12 · stesso modello Ollama passato dal PC al cloud richiede un nuovo consenso', async t => {
  const { leggiPreparazione } = await esperienza();
  let locale = true;
  const { task, s, command, count } = await session(t, {
    modelId: sano.modelId, prepara: modelId => leggiPreparazione({ ...sano, modelId, locale: () => locale }),
  });
  assert.deepEqual(s.istantanea().card.model, { provider: 'Ollama', local: true });
  locale = false;
  await assert.rejects(s.comanda(command('once')), { status: 409 });
  await s.comanda(command('cancel', { commandId: 'annulla' }));
  await task;
  assert.equal(count().inputs, 0);
});

test('CU-CONSENT-13 · spegnere lo strumento dopo il sì ferma il compito anche se lo si riaccende', async t => {
  let acceso = true;
  const { task, s, command, count } = await session(t, { acceso: () => acceso });
  await s.comanda(command('once'));
  const fermato = await task;
  assert.equal(count().inputs, 1);
  assert.equal(fermato(), null);
  acceso = false;
  assert.equal(fermato(), 'permesso-ridotto');
  acceso = true;
  assert.equal(fermato(), 'permesso-ridotto');
});

test('CU-CONSENT-14 · due chiamate con le stesse parole nello stesso giro chiedono due consensi', async t => {
  const { creaOspiteComputerUse } = await import('../src/computer-use/attrezzo.mjs');
  const { creaSupervisione } = await import('../src/computer-use/supervisione.mjs');
  const { esp, file } = await banco(t);
  await esp.scrivi(on);
  const scelte = [];
  const ospite = creaOspiteComputerUse({
    aiutante: { apri: async () => ({ ok: true }) },
    sensoreInput: { ...sano.sensore, armaEsc: () => () => {}, gancio: () => true },
    async esegui({ porte }) {
      scelte.push(await porte.consensoDelCompito({ app: [{ nome: 'Mail' }] }));
      return { esito: 'fermato', motivo: 'pulsante-ferma', passi: 0 };
    },
  });
  let pendente;
  const s = creaSupervisione({ esp, registro: creaRegistroLuoghi({ file: file + '.grants' }),
    acceso: () => true, modello: () => sano.modelId, prepara: () => ({ ready: true, model: { provider: 'Ollama', local: true } }),
    pendente: () => pendente, rispondi(id, requestId, body) {
      pendente.resolve(body);
      pendente = null;
      return { ok: true };
    } });
  const esegui = s.avvolgi(ospite);
  for (const [toolCallId, action] of [['c1', 'once'], ['c2', 'cancel']]) {
    const aperta = Promise.withResolvers();
    const sessione = { sessionId: 'session', giroId: 'run', testoDellaPersona: 'Apri Mail', lingua: 'it',
      chiediModello: () => assert.fail('modello non previsto'),
      chiediDomanda(questions) {
        validaDomandeUtente(questions);
        pendente = { tipo: 'domanda', toolCallId, requestId: 'req-' + toolCallId, ...Promise.withResolvers() };
        aperta.resolve();
        return pendente.promise;
      } };
    const lavoro = esegui('computer_use', { task: 'Apri Mail' }, { sessione, toolCallId,
      segnale: new AbortController().signal, livelloAccesso: 'su-richiesta' });
    await Promise.race([aperta.promise, lavoro.then(() => assert.fail('Manca la carta di ' + toolCallId))]);
    const carta = s.istantanea();
    assert.equal(carta.toolCallId, toolCallId);
    await s.comanda({ sessionId: 'session', runId: 'run', toolCallId, action, commandId: action,
      expectedRevision: carta.revision, payload: { requestId: 'req-' + toolCallId } });
    await lavoro;
    assert.equal(s.istantanea(), null);
  }
  assert.deepEqual(scelte, ['si', 'no']);
});

test('CU-CONSENT-15 · una carta bloccata resta tale anche se nel frattempo il PC diventa pronto', async t => {
  let ready = false;
  const { s, command, task, count } = await session(t, {
    prepara: () => ({ ready, model: { provider: 'TALOS', local: true } }),
  });
  assert.equal(s.istantanea().card.blocked, true);
  ready = true;
  await assert.rejects(s.comanda(command('once')), { status: 403 });
  await s.comanda(command('cancel', { commandId: 'annulla' }));
  assert.equal((await task).outcome, 'blocked');
  assert.deepEqual(count(), { calls: 0, inputs: 0 });
});
