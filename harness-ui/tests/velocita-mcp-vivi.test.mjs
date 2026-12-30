/**
 * VELOCITÀ V1, cura 1 (18/12/2026): i client MCP di una sessione restano vivi fra i turni (`src/mcp-cache.mjs`), e il riuso
 * ricontrolla a ogni turno cartella, impronta della dichiarazione e fiducia. Server MCP stdio VERO e minimo (`aiuto/mcp-finto.mjs`,
 * lo stesso del banco misura-sessione, che scrive il suo PID in un file), registro e fiducia veri in una cartella temporanea.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, unlinkSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { preparaToolMcpPerSessione, nomeEspostoMcp } from '../src/mcp-session.mjs';
import { avviaSessione } from '../src/agent-service.mjs';
import * as moduloCache from '../src/mcp-cache.mjs';
import { caricaServerMcp, fidaServerMcp } from '../src/mcp-registry.mjs';
import { scriviMcpFinto, ATTREZZI_FINTI } from './aiuto/mcp-finto.mjs';

const { creaCacheMcp } = moduloCache;
const ATTREZZI = [...ATTREZZI_FINTI];

const banchi = new Set(); // giro 2: ogni banco si pulisce anche in `after`, mai un processo appeso dopo la prova
after(() => { for (const b of banchi) b.pulisci(); });

async function preparaBanco({ server = 1, sorgenteServer = null, attrezzi = ATTREZZI } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'talos-mcp-vivi-'));
  const progetto = join(base, 'progetto'); const fiducia = join(base, 'fiducia');
  mkdirSync(progetto, { recursive: true }); mkdirSync(fiducia, { recursive: true });
  const filePid = join(base, 'pid.txt');
  const sorgente = sorgenteServer ? join(base, 'mcp-finto-lento.mjs') : scriviMcpFinto(base);
  if (sorgenteServer) writeFileSync(sorgente, sorgenteServer, 'utf8');
  const fileRisposte = join(base, 'risposte.txt'); // il server finto lento scrive qui le risposte alle sue elicitazioni
  const dichiara = async (extra = []) => {
    const dichiarati = Array.from({ length: server }, (_, i) => ({ id: `finto${i + 1}`, comando: process.execPath,
      argomenti: [sorgente, filePid, ...(sorgenteServer ? [fileRisposte] : []), ...extra], allowlist: attrezzi }));
    writeFileSync(join(progetto, '.harness-ui-mcp.json'), JSON.stringify({ server: dichiarati }), 'utf8');
    const { server: letti } = await caricaServerMcp({ cartella: progetto });
    for (const s of letti) await fidaServerMcp({ cartellaTrust: fiducia, serverId: s.id, hash: s.hash, cartella: progetto });
  };
  await dichiara();
  const pid = () => (existsSync(filePid) ? readFileSync(filePid, 'utf8').split('\n').filter(Boolean).map(Number) : []);
  const turno = (cacheMcp, extra = {}) => preparaToolMcpPerSessione({ cartella: progetto, cartellaTrust: fiducia, ...(cacheMcp ? { cacheMcp } : {}), ...extra });
  /* un processo rimasto vivo (un codice rotto) si ferma qui: la prova fallisce sulle sue asserzioni invece di restare appesa */
  const pulisci = () => {
    for (const p of pid()) { try { process.kill(p); } catch { /* già uscito */ } }
    try { rmSync(base, { recursive: true, force: true }); } catch { /* un file ancora aperto: resta la cartella temporanea */ }
  };
  const risposte = () => (existsSync(fileRisposte) ? readFileSync(fileRisposte, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)) : []);
  const banco = { base, progetto, fiducia, pid, dichiara, turno, pulisci, risposte };
  banchi.add(banco);
  return banco;
}

const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function aspettaChe(condizione, ms = 5000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) { if (condizione()) return true; await new Promise((ok) => setTimeout(ok, 50)); }
  return condizione();
}
async function giro(b, cache) { const p = await b.turno(cache); await p.chiudiTutti(); return p; }

test('(a) tre turni nella stessa sessione: un solo processo per server', async () => {
  const b = await preparaBanco({ server: 2 }); const cache = creaCacheMcp();
  try {
    for (let i = 0; i < 3; i++) { const p = await giro(b, cache); assert.equal(p.toolMcp.length, 6); assert.equal(p.falliti.length, 0); }
    assert.equal(b.pid().length, 2, 'due server, due PID in tutto');
    assert.ok(b.pid().every(vivo), 'vivi fra un turno e l altro');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(b) fiducia revocata fra il turno 1 e il 2: al turno 2 il server manca e il suo processo è chiuso', async () => {
  const b = await preparaBanco(); const cache = creaCacheMcp();
  try {
    await giro(b, cache);
    const [primo] = b.pid();
    assert.ok(vivo(primo), 'premessa: vivo dopo il turno 1');
    unlinkSync(join(b.fiducia, primoFile(b.fiducia)));
    const p = await giro(b, cache);
    assert.equal(p.toolMcp.length, 0, 'nessun attrezzo dal server revocato');
    assert.equal(cache.dimensione, 0);
    assert.ok(await aspettaChe(() => !vivo(primo)), 'il processo del server revocato è chiuso');
    assert.equal(b.pid().length, 1, 'nessun processo nuovo');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(c) dichiarazione cambiata: il processo vecchio si chiude, se ne accende uno nuovo', async () => {
  const b = await preparaBanco(); const cache = creaCacheMcp();
  try {
    await giro(b, cache);
    const [primo] = b.pid();
    await b.dichiara(['--altro']); // argomenti diversi, impronta diversa (e fidata di nuovo)
    const p = await giro(b, cache);
    assert.equal(p.toolMcp.length, 3);
    assert.equal(b.pid().length, 2, 'un processo nuovo');
    assert.ok(await aspettaChe(() => !vivo(primo)), 'il vecchio è chiuso');
    assert.ok(vivo(b.pid()[1]));
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(d) processo ucciso: al turno dopo riparte', async () => {
  const b = await preparaBanco(); const cache = creaCacheMcp();
  try {
    await giro(b, cache);
    const [primo] = b.pid();
    process.kill(primo);
    await aspettaChe(() => !vivo(primo));
    const p = await giro(b, cache);
    assert.equal(p.toolMcp.length, 3, 'gli attrezzi ci sono ancora');
    assert.equal(p.falliti.length, 0);
    assert.equal(b.pid().length, 2, 'riacceso');
    assert.ok(vivo(b.pid()[1]));
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(e) chiusura della sessione: zero processi vivi', async () => {
  const b = await preparaBanco({ server: 2 }); const cache = creaCacheMcp();
  try {
    await giro(b, cache); await giro(b, cache);
    assert.ok(b.pid().every(vivo));
    await cache.chiudiTutti();
    assert.equal(cache.dimensione, 0);
    assert.ok(await aspettaChe(() => b.pid().every((p) => !vivo(p))), 'nessun processo vivo dopo la chiusura');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(f) inattività: dopo il tempo senza turni i client si chiudono', async () => {
  const b = await preparaBanco(); const cache = creaCacheMcp({ inattivitaMs: 150 });
  try {
    await giro(b, cache);
    const [primo] = b.pid();
    assert.ok(vivo(primo));
    assert.ok(await aspettaChe(() => cache.dimensione === 0 && !vivo(primo)), 'chiuso dopo l inattività');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(g) senza cache: come prima, un processo per turno, chiuso alla fine del turno', async () => {
  const b = await preparaBanco();
  try {
    for (let i = 0; i < 3; i++) await giro(b, null);
    assert.equal(b.pid().length, 3);
    assert.ok(await aspettaChe(() => b.pid().every((p) => !vivo(p))));
  } finally { b.pulisci(); }
});

test('(h) elicitazioni: il client riusato le manda al gestore del turno in corso, fra i turni si annullano', async () => {
  const cache = creaCacheMcp();
  const chiavi = new Map();
  const turno1 = await cache.inizioTurno({ chiavi, onElicitazione: (r) => ({ turno: 1, ...r }) });
  assert.deepEqual(await cache.elicita({ server: 's' }), { turno: 1, server: 's' });
  await cache.fineTurno(); // giro 3, reperto 4: senza il turno non chiude nulla
  assert.deepEqual(await cache.elicita({ server: 's' }), { turno: 1, server: 's' });
  await cache.fineTurno(turno1);
  assert.deepEqual(await cache.elicita({ server: 's' }), { action: 'cancel' });
  await cache.inizioTurno({ chiavi, onElicitazione: (r) => ({ turno: 2, ...r }) });
  assert.deepEqual(await cache.elicita({ server: 's' }), { turno: 2, server: 's' });
  await cache.chiudiTutti();
});

/*
 * GIRO 2 (rilettura avversaria di e54324d06). Un server finto con due attrezzi in più: `chiedi` risponde subito e INTANTO manda
 * un'elicitazione, di cui scrive la risposta (argv[3]); `lento` non risponde mai (un attrezzo in corso quando il turno finisce).
 */
const ATTREZZI_LENTI = ['uno', 'chiedi', 'lento'];
const SORGENTE_MCP_LENTO = `import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
appendFileSync(process.argv[2], process.pid + '\\n');
const attrezzi = ${JSON.stringify(ATTREZZI_LENTI)}.map((name) => ({ name, description: 'fake ' + name, inputSchema: { type: 'object', properties: {} } }));
const scrivi = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n');
createInterface({ input: process.stdin }).on('line', (riga) => {
  let m; try { m = JSON.parse(riga); } catch { return; }
  if (m.id === 'eli-1' && !m.method) { appendFileSync(process.argv[3], JSON.stringify(m.result ?? { errore: m.error?.message ?? 'x' }) + '\\n'); return; }
  if (m.method === 'notifications/cancelled') { appendFileSync(process.argv[3], JSON.stringify({ annullata: m.params?.requestId ?? null }) + '\\n'); return; }
  if (m.id === undefined || m.id === null) return;
  if (m.method === 'initialize') scrivi({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mcp-lento', version: '1.0.0' } } });
  else if (m.method === 'tools/list') scrivi({ id: m.id, result: { tools: attrezzi } });
  else if (m.method === 'ping') scrivi({ id: m.id, result: {} });
  else if (m.method === 'tools/call' && m.params?.name === 'lento') { /* mai una risposta */ }
  else if (m.method === 'tools/call' && m.params?.name === 'chiedi') {
    scrivi({ id: m.id, result: { content: [{ type: 'text', text: 'ok' }] } });
    scrivi({ id: 'eli-1', method: 'elicitation/create', params: { mode: 'form', message: 'Nome?', requestedSchema: { type: 'object', properties: { nome: { type: 'string' } } } } });
  } else if (m.method === 'tools/call') scrivi({ id: m.id, result: { content: [{ type: 'text', text: 'ok' }] } });
  else scrivi({ id: m.id, error: { code: -32601, message: 'method not found' } });
});
process.stdin.on('end', () => process.exit(0));
`;
const T = { timeout: 20000 };

test('(i) due turni sovrapposti che accendono lo stesso server: zero processi orfani', T, async () => {
  const b = await preparaBanco(); const cache = creaCacheMcp();
  try {
    const [p1, p2] = await Promise.all([b.turno(cache), b.turno(cache)]);
    await p1.chiudiTutti(); await p2.chiudiTutti();
    assert.equal(cache.dimensione, 1);
    await cache.chiudiTutti();
    assert.ok(b.pid().length >= 1);
    assert.ok(await aspettaChe(() => b.pid().every((p) => !vivo(p))), `orfani: ${b.pid().filter(vivo).join(',')}`);
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(j) la sessione chiusa mentre un turno sta connettendo: il client che arriva dopo si chiude subito', T, async () => {
  const b = await preparaBanco({ server: 2 }); const cache = creaCacheMcp();
  try {
    const turno = b.turno(cache);
    await cache.chiudiTutti({ sessioneFinita: true }); // eliminazione della sessione, senza attendere il turno
    const p = await turno; await p.chiudiTutti();
    assert.equal(cache.dimensione, 0, 'nessun client tenuto dopo la fine della sessione');
    assert.ok(await aspettaChe(() => b.pid().length === 2 && b.pid().every((x) => !vivo(x))), `vivi: ${b.pid().filter(vivo).join(',')}`);
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(k) elicitazione pendente a fine turno: annullata, la risposta tardiva non arriva al server', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const cache = creaCacheMcp();
  try {
    let tardiva = null; let chiesta = false;
    const p = await b.turno(cache, { onElicitazione: () => { chiesta = true; return new Promise((ok) => { tardiva = ok; }); } });
    await p.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'chiedi'), {});
    assert.ok(await aspettaChe(() => chiesta), 'la persona riceve la domanda');
    await p.chiudiTutti(); // la fine del turno
    assert.ok(await aspettaChe(() => b.risposte().length === 1), 'il server riceve l annullo alla fine del turno');
    tardiva({ action: 'accept', content: { nome: 'tardi' } });
    await new Promise((ok) => setTimeout(ok, 400));
    assert.deepEqual(b.risposte().map((r) => r.action), ['cancel'], 'la risposta tardiva è scartata');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(l) fine turno (Stop, errore o fine normale) con un attrezzo MCP in corso: client tolto e processo chiuso', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const cache = creaCacheMcp();
  try {
    const p = await b.turno(cache);
    const [pid] = b.pid();
    const inCorso = p.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'lento'), {}).then(() => 'risposta', () => 'interrotta');
    await new Promise((ok) => setTimeout(ok, 200));
    await p.chiudiTutti();
    assert.equal(cache.dimensione, 0, 'il client con la chiamata in volo esce dalla cache');
    assert.ok(await aspettaChe(() => !vivo(pid)), 'il suo processo è chiuso');
    assert.equal(await inCorso, 'interrotta');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

const talosLavoraFinto = async () => ({ comeFinita: 'concluso', detto: 'fatto' });

test('(m) eccezione dopo la preparazione di MCP e prima del try: la fine del turno arriva lo stesso', T, async () => {
  const b = await preparaBanco();
  try {
    let chiusi = 0;
    const preparaToolMcpPerSessioneFn = async () => ({ toolMcp: [], chiamaToolMcpFn: null, falliti: [],
      esiti: [{ serverId: 'finto1', esito: 'collegato' }], chiudiTutti: async () => { chiusi += 1; } });
    const onEvento = (ev) => { if (ev?.name === 'talos.mcp-avvio') throw new Error('evento rotto'); };
    await avviaSessione({ cartella: b.progetto, task: { consegna: 'prova' }, modello: 'finto', chiave: 'finta', onEvento,
      talosLavoraFn: talosLavoraFinto, cartellaMemoria: join(b.base, 'memorie'), cartellaTrustMcp: b.fiducia,
      preparaToolMcpPerSessioneFn }).catch(() => null);
    assert.equal(chiusi, 1, 'chiudiTutti (e quindi fineTurno) chiamato una volta');
  } finally { b.pulisci(); }
});

test('(n) «No» sulla cartella (nessuna cartella della fiducia al turno): i processi in cache si chiudono', T, async () => {
  const b = await preparaBanco({ server: 2 }); const cache = creaCacheMcp();
  try {
    await giro(b, cache);
    assert.ok(b.pid().every(vivo));
    await avviaSessione({ cartella: b.progetto, task: { consegna: 'prova' }, modello: 'finto', chiave: 'finta', onEvento: () => {},
      talosLavoraFn: talosLavoraFinto, cartellaMemoria: join(b.base, 'memorie'), cacheMcp: cache });
    assert.equal(cache.dimensione, 0);
    assert.ok(await aspettaChe(() => b.pid().every((p) => !vivo(p))), 'nessun processo vivo dopo il «No»');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(o) la lettura della fiducia lancia un errore: tutti i client in cache si chiudono', T, async () => {
  const b = await preparaBanco({ server: 2 }); const cache = creaCacheMcp();
  try {
    await giro(b, cache);
    const p = await preparaToolMcpPerSessione({ cartella: b.progetto, cartellaTrust: b.fiducia, cacheMcp: cache },
      { serverMcpFidatiFn: async () => { throw new Error('fiducia illeggibile'); } });
    await p.chiudiTutti();
    assert.equal(p.toolMcp.length, 0);
    assert.equal(cache.dimensione, 0);
    assert.ok(await aspettaChe(() => b.pid().every((x) => !vivo(x))));
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

/** La fiducia di un server è un file nella cartella della fiducia: la revoca lo toglie. */
function primoFile(cartella) {
  for (const nome of readdirSync(cartella)) {
    const p = join(cartella, nome);
    if (statSync(p).isFile()) return nome;
    const dentro = primoFile(p); if (dentro) return join(nome, dentro);
  }
  return null;
}

/*
 * GIRO 3 (seconda rilettura avversaria di 41441791c): i buchi delle prove e i reperti 1-4.
 * Il registro intero è troppo pesante per questa prova: le sue due righe sulla cache stanno in due funzioni esportate e
 * il registro le usa così come sono (`cacheMcpPerIlGiro` in `mcp-cache.mjs`, `apriElicitazioneMcp`).
 */
const registro = await import('../src/session-registry.mjs');

test('(p) «No» sulla cartella nel registro: la cache della voce chiude i suoi processi e non passa al giro', T, async () => {
  const b = await preparaBanco({ server: 2 }); const cache = creaCacheMcp();
  try {
    await giro(b, cache);
    assert.ok(b.pid().length === 2 && b.pid().every(vivo));
    const voce = { cacheMcp: cache };
    assert.deepEqual(moduloCache.cacheMcpPerIlGiro(voce, false), { cacheMcp: cache }, 'cartella fidata: la stessa cache');
    assert.deepEqual(moduloCache.cacheMcpPerIlGiro(voce, true), {}, 'col «No» la cache non passa');
    assert.ok(await aspettaChe(() => b.pid().every((p) => !vivo(p))), `vivi dopo il «No»: ${b.pid().filter(vivo).join(',')}`);
    assert.equal(cache.dimensione, 0);
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(q) fine del turno con una carta di elicitazione aperta: la carta si ritira e la voce si libera', T, async () => {
  const cache = creaCacheMcp(); const voce = { elicitazionePendente: null }; const ritirate = [];
  const annulla = (v, motivo) => { const p = v.elicitazionePendente; v.elicitazionePendente = null; ritirate.push(motivo); p.resolve({ action: 'cancel' }); };
  const turno = await cache.inizioTurno({ chiavi: new Map(), onElicitazione: (richiesta, { segnale }) =>
    registro.apriElicitazioneMcp(voce, { requestId: 'r1', richiesta, segnale, annulla, annuncia: () => {} }) });
  const risposta = cache.elicita({ server: 's' });
  assert.ok(await aspettaChe(() => voce.elicitazionePendente !== null), 'la carta è aperta');
  await cache.fineTurno(turno);
  assert.equal(voce.elicitazionePendente, null, 'la voce è libera');
  assert.deepEqual(ritirate, ['fine-turno']);
  assert.deepEqual(await risposta, { action: 'cancel' });
  await cache.chiudiTutti();
});

test('(r) chiamata finita, poi fine del turno: il client resta vivo e il turno dopo lo riusa', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const cache = creaCacheMcp();
  try {
    const p1 = await b.turno(cache);
    await p1.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'uno'), {});
    await p1.chiudiTutti();
    assert.equal(cache.dimensione, 1, 'il client resta in cache');
    const [pid] = b.pid();
    assert.ok(vivo(pid));
    const p2 = await b.turno(cache);
    await p2.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'uno'), {});
    await p2.chiudiTutti();
    assert.deepEqual(b.pid(), [pid], 'nessun processo nuovo');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(s) metti con una voce morta o con un altra chiave: la vecchia si chiude e lascia il posto', async () => {
  const cache = creaCacheMcp(); const chiusi = [];
  const client = (nome) => ({ nome, onclose: null });
  const c1 = client('c1'); const c2 = client('c2'); const c3 = client('c3'); const c4 = client('c4');
  cache.metti('s', { chiave: 'k1', client: c1, chiudi: () => chiusi.push('c1') });
  c1.onclose(); // il trasporto si chiude: voce morta
  assert.equal(cache.metti('s', { chiave: 'k1', client: c2, chiudi: () => chiusi.push('c2') }).client, c2, 'la voce morta lascia il posto');
  assert.equal(cache.metti('s', { chiave: 'k2', client: c3, chiudi: () => chiusi.push('c3') }).client, c3, 'un altra chiave lascia il posto');
  assert.equal(cache.metti('s', { chiave: 'k2', client: c4, chiudi: () => chiusi.push('c4') }).client, c3, 'la voce viva con la stessa chiave resta');
  await new Promise((ok) => setTimeout(ok, 10));
  assert.deepEqual(chiusi.sort(), ['c1', 'c2', 'c4']);
  await cache.chiudiTutti();
});

test('(t) due turni sovrapposti: A fermato con una chiamata in volo, B continua a chiamare lo stesso server', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const cache = creaCacheMcp();
  try {
    const pA = await b.turno(cache);
    const pB = await b.turno(cache);
    const inVolo = pA.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'lento'), {}).then(() => 'risposta', () => 'interrotta');
    await new Promise((ok) => setTimeout(ok, 200));
    await pA.chiudiTutti(); // Stop di A
    const [pid] = b.pid();
    assert.ok(vivo(pid), 'B usa ancora il processo');
    const esito = await pB.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'uno'), {});
    assert.ok(esito, 'B chiama senza errore');
    await pB.chiudiTutti();
    await cache.chiudiTutti();
    assert.equal(await inVolo, 'interrotta');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(u) eccezione in filtraToolMcpFn dopo inizioTurno: il turno si chiude', T, async () => {
  const b = await preparaBanco(); const cache = creaCacheMcp();
  try {
    await assert.rejects(preparaToolMcpPerSessione({ cartella: b.progetto, cartellaTrust: b.fiducia, cacheMcp: cache,
      onElicitazione: () => ({ action: 'accept' }) }, { filtraToolMcpFn: () => { throw new Error('filtro rotto'); } }), /filtro rotto/);
    assert.deepEqual(await cache.elicita({ server: 'finto1' }), { action: 'cancel' }, 'nessun turno resta aperto');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(v) l elicitazione va al turno che ha la chiamata in volo su quel client, non all ultimo aperto', async () => {
  const cache = creaCacheMcp(); const cX = { onclose: null };
  cache.metti('s', { chiave: 'k', client: cX, chiudi: () => {} });
  const chiavi = new Map([['s', 'k']]);
  const turnoA = await cache.inizioTurno({ chiavi, onElicitazione: () => 'A' });
  const turnoB = await cache.inizioTurno({ chiavi, onElicitazione: () => 'B' });
  const finita = cache.chiamataInVolo(turnoA, cX);
  assert.equal(await cache.elicita({ server: 's' }), 'A');
  finita();
  assert.equal(await cache.elicita({ server: 's' }), 'B', 'senza chiamate in volo: l ultimo turno aperto');
  await cache.fineTurno(turnoA); await cache.fineTurno(turnoB); await cache.chiudiTutti();
});

/*
 * GIRO 4 (21/12/2026, la cura portata sulla 0.2.10 e riletta sul codice di oggi). Tre difetti:
 *  1. lo Stop vero (`segnaleStop`) non arrivava alla chiamata MCP: il nucleo la aspettava fino al tetto dell'SDK (60 s) e solo
 *     dopo il turno finiva; la prova (l) chiudeva il turno a mano e non lo vedeva;
 *  2. una chat chiusa e poi ripresa si teneva la cache CHIUSA: ogni server MCP si accendeva e si chiudeva subito, per sempre;
 *  3. la rilettura dal disco cambia la voce del registro e la cache restava sulla voce vecchia: chiusura, eliminazione e
 *     spegnimento non la trovavano più, e i suoi processi restavano vivi.
 */
const entro = (promessa, ms) => { let t; return Promise.race([promessa, new Promise((ok) => { t = setTimeout(() => ok('scaduta'), ms); })]).finally(() => clearTimeout(t)); };

test('(w) Stop vero con un attrezzo MCP in volo: la chiamata si interrompe subito, il server è avvisato e il suo processo si chiude', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const cache = creaCacheMcp();
  try {
    const stop = new AbortController(); let partita = false; let errore = null;
    const giroVero = avviaSessione({ cartella: b.progetto, task: { consegna: 'prova' }, modello: 'finto', chiave: 'finta', onEvento: () => {},
      segnaleStop: stop.signal, cartellaMemoria: join(b.base, 'memorie'), cartellaTrustMcp: b.fiducia, cacheMcp: cache,
      talosLavoraFn: async ({ chiamaToolMcpFn }) => { // come il nucleo: aspetta la chiamata, l'errore diventa l'esito dell'attrezzo
        partita = true;
        try { await chiamaToolMcpFn(nomeEspostoMcp('finto1', 'lento'), {}); } catch (e) { errore = e; }
        return { comeFinita: 'fermato', detto: '' };
      } });
    assert.ok(await aspettaChe(() => partita), 'premessa: la chiamata è partita');
    await new Promise((ok) => setTimeout(ok, 200));
    const [pid] = b.pid(); assert.ok(vivo(pid));
    stop.abort();
    assert.notEqual(await entro(giroVero, 3000), 'scaduta', 'il giro finisce subito dopo lo Stop');
    assert.ok(errore, 'la chiamata è interrotta');
    assert.equal(cache.dimensione, 0, 'il client con la chiamata fermata esce dalla cache');
    assert.ok(await aspettaChe(() => !vivo(pid)), 'il suo processo è chiuso');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(x) due turni sovrapposti, Stop di A con una chiamata in volo: il server riceve l annullamento, B continua', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const cache = creaCacheMcp();
  try {
    const stop = new AbortController();
    const pA = await b.turno(cache, { segnaleStop: stop.signal });
    const pB = await b.turno(cache);
    const inVolo = pA.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'lento'), {}).then(() => 'risposta', () => 'interrotta');
    await new Promise((ok) => setTimeout(ok, 200));
    stop.abort();
    assert.equal(await entro(inVolo, 3000), 'interrotta', 'la chiamata di A finisce con lo Stop');
    await pA.chiudiTutti();
    assert.ok(await aspettaChe(() => b.risposte().some((r) => 'annullata' in r)), 'il server sa che la richiesta è annullata');
    assert.ok(vivo(b.pid()[0]), 'B usa ancora il processo');
    assert.ok(await pB.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'uno'), {}));
    await pB.chiudiTutti();
    assert.equal(cache.dimensione, 1, 'nessuna chiamata di B in volo: il client resta per il turno dopo');
    await assert.rejects(pA.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'uno'), {}), 'a Stop dato nessuna chiamata nuova parte');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

/** Un registro vero col motore finto: tiene ciò che il registro passa a ogni giro e lo finisce quando la prova lo dice. */
function registroDiProva(b, extra = {}) {
  const giri = [];
  const reg = registro.createSessionRegistry({
    modello: 'm', chiave: 'k', cartellaTrustMcp: b.fiducia, guardaWorkspaceFn: () => () => {},
    avviaSessioneFn: (input) => new Promise((ok) => {
      const n = giri.length + 1;
      giri.push({ input, finisci: () => { input.onEvento({ type: 'RunFinished', threadId: `t${n}`, runId: `r${n}`, outcome: { type: 'success' }, result: { detto: 'ok' } }); ok({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso' } }); } });
      input.onEvento({ type: 'RunStarted', threadId: `t${n}`, runId: `r${n}` });
    }),
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    ...extra,
  });
  return { reg, giri };
}

test('(y) chat chiusa e poi ripresa: il giro nuovo ha una cache viva, i server MCP funzionano', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const { reg, giri } = registroDiProva(b);
  try {
    const { sessionId } = reg.avviaLibero({ cartellaLibera: b.progetto, consegna: 'lavora', permessi: 'Full access' });
    assert.ok(await aspettaChe(() => giri.length === 1));
    const prima = giri[0].input.cacheMcp; assert.ok(prima, 'premessa: il registro passa la cache');
    await giro(b, prima);
    giri[0].finisci(); await reg.attendiAssestamento?.(sessionId);
    assert.equal(reg.chiudiSessione(sessionId).ok, true);
    assert.ok(await aspettaChe(() => b.pid().every((p) => !vivo(p))), 'chiusa: nessun processo vivo');
    assert.equal(reg.resume(sessionId, 'ancora').erroreAvvio, undefined);
    assert.ok(await aspettaChe(() => giri.length === 2), 'il secondo giro parte');
    const p = await b.turno(giri[1].input.cacheMcp);
    const esito = await p.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'uno'), {});
    assert.ok(esito, 'l attrezzo risponde');
    await p.chiudiTutti(); giri[1].finisci();
    await reg.chiudi({ attesaMassimaMs: 1000 });
    assert.ok(await aspettaChe(() => b.pid().every((x) => !vivo(x))), 'registro spento: nessun processo vivo');
  } finally { for (const g of giri) await g.input.cacheMcp?.chiudiTutti({ sessioneFinita: true }); await reg.chiudi({ attesaMassimaMs: 500 }); b.pulisci(); }
});

test('(z) chat riletta dal disco (scritta da un altro processo): la cache passa alla voce nuova e la chiusura la trova', T, async () => {
  const { attivaAffittiArchivio, disattivaAffittiArchivio, attendiScritture } = await import('../src/session-store.mjs');
  const b = await preparaBanco(); const store = join(b.base, 'store'); mkdirSync(store);
  const affitti = attivaAffittiArchivio(store, { etichetta: 'this test', battitoMs: 0, rilascioDopoMs: 0 });
  const { reg, giri } = registroDiProva(b, { cartellaStore: store, affittoFraProcessi: { etichetta: 'this test' } });
  try {
    const { sessionId } = reg.avviaLibero({ cartellaLibera: b.progetto, consegna: 'lavora', permessi: 'Full access' });
    assert.ok(await aspettaChe(() => giri.length === 1));
    await attendiScritture({ cartellaStore: store });
    const cache = giri[0].input.cacheMcp; assert.ok(cache, 'premessa: il registro passa la cache');
    await giro(b, cache);
    const [pid] = b.pid(); assert.ok(vivo(pid));
    affitti.rilascia(sessionId);
    appendFileSync(join(store, `${sessionId}.jsonl`), `${JSON.stringify({ tipo: 'nota-altrove', n: 1 })}\n`);
    let sparita = false; const guarda = setInterval(() => { if (!reg.esiste(sessionId)) sparita = true; }, 0);
    giri[0].finisci();
    await aspettaChe(() => sparita, 3000); clearInterval(guarda);
    await reg.allineaSessione(sessionId, { scrivere: false });
    assert.ok(sparita && reg.esiste(sessionId), 'premessa: la chat è stata riletta dal disco');
    assert.ok(vivo(pid), 'la rilettura non spegne il server');
    assert.equal(reg.chiudiSessione(sessionId).ok, true);
    assert.ok(await aspettaChe(() => !vivo(pid)), 'chiusa la chat riletta, il processo MCP di prima è chiuso');
  } finally { await giri[0]?.input.cacheMcp?.chiudiTutti({ sessioneFinita: true }); await reg.chiudi({ attesaMassimaMs: 1000 }); disattivaAffittiArchivio(store); b.pulisci(); }
});

test('(za) una chiamata fallita da sola, senza Stop, non costa il client: il turno dopo riusa lo stesso processo', T, async () => {
  const b = await preparaBanco(); const cache = creaCacheMcp(); // il server minimo risponde «method not found» a tools/call
  try {
    const p = await b.turno(cache, { segnaleStop: new AbortController().signal });
    await assert.rejects(p.chiamaToolMcpFn(nomeEspostoMcp('finto1', ATTREZZI[0]), {}), /method not found/);
    await p.chiudiTutti();
    assert.equal(cache.dimensione, 1, 'il client resta vivo');
    await giro(b, cache);
    assert.equal(b.pid().length, 1, 'nessun processo nuovo');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(zb) una chiamata chiesta a Stop già dato non parte e non costa il client', T, async () => {
  const b = await preparaBanco({ sorgenteServer: SORGENTE_MCP_LENTO, attrezzi: ATTREZZI_LENTI }); const cache = creaCacheMcp();
  try {
    const stop = new AbortController();
    const p = await b.turno(cache, { segnaleStop: stop.signal });
    stop.abort();
    await assert.rejects(p.chiamaToolMcpFn(nomeEspostoMcp('finto1', 'uno'), {}), { name: 'AbortError' }); // the reason of the Stop itself, thrown before any call
    await p.chiudiTutti();
    assert.equal(cache.dimensione, 1, 'nessuna chiamata era in volo: il client resta vivo');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

/*
 * GIRO 5 (21/12/2026, rilettura avversaria): «Riconnetti» che non riconnetteva, chiamata scaduta contata come finita, elenco senza
 * tetto e preso dalla cache dell'SDK, nessun tetto ai processi fermi, scritture in coda a un server MCP, chiusura sotto un altro turno.
 */
/** Il server lento con l'elenco contato (`risposte.txt`), una scadenza lunga dell'elenco e, se c'è il file `.muto`, nessuna risposta. */
const SORGENTE_MCP_ELENCO = SORGENTE_MCP_LENTO.replace("import { appendFileSync }", "import { appendFileSync, existsSync }")
  .replace("scrivi({ id: m.id, result: { tools: attrezzi } });", `{ appendFileSync(process.argv[3], JSON.stringify({ elenco: 1 }) + '\\n');
    if (!existsSync(process.argv[3] + '.muto')) scrivi({ id: m.id, result: { tools: attrezzi, ttlMs: 600000, cacheScope: 'private' } }); }`);
/** Il server che non esce quando il suo ingresso si chiude. */
const SORGENTE_MCP_SORDO = SORGENTE_MCP_LENTO.replace("process.stdin.on('end', () => process.exit(0));", 'setInterval(() => {}, 1000);');
const lento = (sorgenteServer = SORGENTE_MCP_LENTO, extra = {}) => preparaBanco({ sorgenteServer, attrezzi: ATTREZZI_LENTI, ...extra });
const ammutolisci = (b) => writeFileSync(join(b.base, 'risposte.txt.muto'), '');
const turnoCon = (b, cacheMcp, extra, deps) => preparaToolMcpPerSessione({ cartella: b.progetto, cartellaTrust: b.fiducia, cacheMcp, ...extra }, deps);
const fintoClient = () => ({ onclose: null });
const UNO = nomeEspostoMcp('finto1', 'uno'); const LENTO = nomeEspostoMcp('finto1', 'lento');

test('(zc) «Riconnetti» riuscito: il turno dopo usa un processo nuovo, il vecchio si chiude; fallito: resta quello di prima', T, async () => {
  const b = await lento(); const { reg, giri } = registroDiProva(b);
  try {
    const { sessionId } = reg.avviaLibero({ cartellaLibera: b.progetto, consegna: 'lavora', permessi: 'Full access' });
    assert.ok(await aspettaChe(() => giri.length === 1));
    const cache = giri[0].input.cacheMcp;
    await giro(b, cache);
    const [primo] = b.pid(); assert.ok(vivo(primo), 'premessa: vivo dopo il turno 1');
    const r = await reg.provaServerMcp(sessionId, 'finto1');
    assert.equal(r.esito, 'collegato');
    assert.ok(await aspettaChe(() => !vivo(primo)), 'il processo di prima è chiuso');
    await giro(b, cache);
    assert.equal(b.pid().length, 3, 'turno 1, prova, turno 2');
    const terzo = b.pid()[2]; assert.ok(vivo(terzo));
    const { provaUnServerMcp } = await import('../src/mcp-session.mjs');
    const no = await provaUnServerMcp({ cartella: b.progetto, cartellaTrust: b.fiducia, serverId: 'finto1', cacheMcp: cache },
      { connettiServerMcpFn: async () => { throw new Error('non parte'); } });
    assert.equal(no.esito.esito, 'non-partito');
    assert.equal(cache.dimensione, 1, 'una prova fallita non toglie il client che funziona');
    assert.ok(vivo(terzo));
  } finally { for (const g of giri) { await g.input.cacheMcp?.chiudiTutti({ sessioneFinita: true }); g.finisci(); } await reg.chiudi({ attesaMassimaMs: 500 }); b.pulisci(); }
});

test('(zd) «Riconnetti» mentre un turno usa il server: quel turno continua, il client vecchio si chiude alla sua fine', T, async () => {
  const { provaUnServerMcp } = await import('../src/mcp-session.mjs');
  const b = await lento(); const cache = creaCacheMcp();
  try {
    const p = await b.turno(cache); const [primo] = b.pid();
    await provaUnServerMcp({ cartella: b.progetto, cartellaTrust: b.fiducia, serverId: 'finto1', cacheMcp: cache });
    assert.ok(await p.chiamaToolMcpFn(UNO, {}), 'il turno in corso chiama ancora');
    assert.ok(vivo(primo));
    assert.equal(cache.dimensione, 0, 'il prossimo turno non lo trova');
    await p.chiudiTutti();
    assert.ok(await aspettaChe(() => !vivo(primo)), 'chiuso alla fine del turno');
    await giro(b, cache); assert.ok(vivo(b.pid().at(-1)) && b.pid().at(-1) !== primo);
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(ze) una chiamata scaduta (tetto dell SDK) vale come lo Stop: a fine turno il client esce e il processo si chiude', T, async () => {
  const b = await lento(); const cache = creaCacheMcp();
  try {
    const p = await turnoCon(b, cache, { segnaleStop: new AbortController().signal },
      { chiamaToolMcpFn: ({ client }, name, args) => client.callTool({ name, arguments: args }, { timeout: 200 }) });
    const [pid] = b.pid();
    await assert.rejects(p.chiamaToolMcpFn(LENTO, {}), (e) => e.code === 'REQUEST_TIMEOUT');
    assert.ok(vivo(pid), 'durante il turno il client resta');
    await p.chiudiTutti();
    assert.equal(cache.dimensione, 0);
    assert.ok(await aspettaChe(() => !vivo(pid)), 'l attrezzo non lavora dopo il turno');
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(zf) l elenco di un client riusato che non risponde: oltre il tetto si riapre un client nuovo, senza aspettare il vecchio', T, async () => {
  const b = await lento(SORGENTE_MCP_ELENCO); const cache = creaCacheMcp();
  try {
    await giro(b, cache); const [primo] = b.pid();
    ammutolisci(b);
    /* il client nuovo risponde: il file sparisce appena il vecchio è stato interrogato */
    const interrogato = aspettaChe(() => b.risposte().filter((r) => r.elenco).length >= 2).then(() => unlinkSync(join(b.base, 'risposte.txt.muto')));
    const da = Date.now(); const p = await entro(b.turno(cache), 8000); const ms = Date.now() - da;
    await interrogato;
    assert.notEqual(p, 'scaduta', 'il turno parte');
    assert.ok(ms >= 1900 && ms < 5000, `tetto 2-3 s, misurati ${ms} ms`);
    assert.equal(p.toolMcp.length, 3); assert.equal(p.falliti.length, 0);
    assert.equal(b.pid().length, 2, 'un processo nuovo');
    await p.chiudiTutti();
    assert.ok(await aspettaChe(() => !vivo(primo)), 'quello che non risponde è chiuso');
    assert.equal(cache.dimensione, 1);
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(zg) lo Stop durante l elenco di un client riusato: il turno esce subito, nessun processo nuovo, nessun «non partito»', T, async () => {
  const b = await lento(SORGENTE_MCP_ELENCO); const cache = creaCacheMcp(); const stop = new AbortController();
  try {
    await giro(b, cache); ammutolisci(b);
    const turno = b.turno(cache, { segnaleStop: stop.signal });
    assert.ok(await aspettaChe(() => b.risposte().filter((r) => r.elenco).length === 2));
    stop.abort();
    const p = await entro(turno, 2000); // qui pochi ms; senza lo Stop il turno aspetterebbe il tetto dell elenco, 2.500 ms
    assert.notEqual(p, 'scaduta');
    assert.equal(p.falliti.length, 0); assert.equal(b.pid().length, 1);
    await p.chiudiTutti();
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(zh) il server dà una scadenza lunga all elenco: al riuso l elenco si chiede comunque al server', T, async () => {
  const b = await lento(SORGENTE_MCP_ELENCO); const cache = creaCacheMcp();
  try {
    await giro(b, cache); await giro(b, cache); await giro(b, cache);
    assert.equal(b.risposte().filter((r) => r.elenco).length, 3, 'una domanda al server per turno');
    assert.equal(b.pid().length, 1);
  } finally { await cache.chiudiTutti(); b.pulisci(); }
});

test('(zi) conversazione figlia (delega, sotto-agente, confutatore, passo di un flusso): a fine turno nessun server resta', T, async () => {
  for (const segno of [{ padreId: 'madre' }, { legameWorkflow: { rootSessionId: 'madre' } }]) {
    const b = await lento(SORGENTE_MCP_LENTO, { server: 2 }); const voce = { ...segno };
    try {
      const { cacheMcp } = moduloCache.cacheMcpPerIlGiro(voce, false);
      const p = await b.turno(cacheMcp);
      assert.ok(await p.chiamaToolMcpFn(UNO, {})); assert.ok(b.pid().every(vivo), 'premessa: vivi durante il turno');
      await p.chiudiTutti();
      assert.ok(await aspettaChe(() => b.pid().every((x) => !vivo(x))), `vivi: ${b.pid().filter(vivo).join(',')}`);
      assert.equal((await giro(b, moduloCache.cacheMcpPerIlGiro(voce, false).cacheMcp)).toolMcp.length, 6, 'un altro turno della figlia riparte');
    } finally { await voce.cacheMcp?.chiudiTutti(); b.pulisci(); }
  }
});

test('(zj) tetto globale ai client fermi: si chiudono i più vecchi, mai uno in uso', async () => {
  const deposito = moduloCache.creaDepositoFermi(3); const chiusi = [];
  const nuova = (nome) => {
    const cache = creaCacheMcp({ deposito }); const client = fintoClient(); const chiavi = new Map([['s', 'k']]);
    const inizia = async () => { const t = await cache.inizioTurno({ chiavi }); const v = await cache.prendi('s', 'k', t); if (!v) cache.usa(t, cache.metti('s', { chiave: 'k', client, chiudi: () => chiusi.push(nome) }).client); return t; };
    return { cache, inizia };
  };
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(nuova);
  const inUso = await a.inizia(); // il più vecchio, in uso per tutta la prova
  for (const x of [b, c, d]) await x.cache.fineTurno(await x.inizia());
  assert.deepEqual(chiusi, [], 'tre fermi: nel tetto');
  await b.cache.fineTurno(await b.inizia()); // b riusato: ora il più vecchio fermo è c
  await e.cache.fineTurno(await e.inizia());
  assert.deepEqual(chiusi, ['c'], 'il più vecchio fermo');
  assert.equal(c.cache.dimensione, 0);
  const dDiNuovo = await d.inizia(); // d è in uso: esce dal conto e non si chiude
  await a.cache.fineTurno(inUso);
  assert.deepEqual(chiusi, ['c'], 'b, e, a: nel tetto');
  await d.cache.fineTurno(dDiNuovo);
  assert.deepEqual(chiusi, ['c', 'b']);
  assert.equal(deposito.dimensione, 3);
  for (const x of [a, b, c, d, e]) await x.cache.chiudiTutti();
  assert.equal(deposito.dimensione, 0, 'chi si chiude esce dal conto');
  assert.ok(moduloCache.CLIENT_FERMI_MASSIMI >= 2 && moduloCache.CLIENT_FERMI_MASSIMI <= 16);
});

test('(zk) spegnimento con un server MCP che non esce: le scritture non lo aspettano, tutto sta nel tetto, il processo è terminato', T, async () => {
  const b = await lento(SORGENTE_MCP_SORDO); const store = join(b.base, 'store'); mkdirSync(store);
  let serverVivoAlloScarico = null; let sordo = null;
  const { attendiScritture } = await import('../src/session-store.mjs');
  const { reg, giri } = registroDiProva(b, { cartellaStore: store, attendiScrittureFn: (o) => { if (sordo && serverVivoAlloScarico === null) serverVivoAlloScarico = vivo(sordo); return attendiScritture(o); } });
  try {
    reg.avviaLibero({ cartellaLibera: b.progetto, consegna: 'lavora', permessi: 'Full access' });
    assert.ok(await aspettaChe(() => giri.length === 1));
    // Chi termina il server lo dice `termina`, che è solo nostra (l SDK chiude per conto suo, dopo almeno 2.000 ms, e non la chiama mai): si guarda
    // se è stata chiamata e se il server era ancora vivo, non a che ora è morto. Un computer carico sposta l ora, non chi è stato.
    const cacheMcp = giri[0].input.cacheMcp; const mettiVera = cacheMcp.metti; const nostre = [];
    cacheMcp.metti = (id, voce) => mettiVera.call(cacheMcp, id, { ...voce, termina: () => { nostre.push(vivo(sordo)); return voce.termina(); } });
    await giro(b, cacheMcp); const [pid] = b.pid(); assert.ok(vivo(pid)); giri[0].finisci();
    sordo = pid; const da = Date.now();
    const esito = await reg.chiudi({ attesaMassimaMs: 1500 }); const ms = Date.now() - da;
    assert.equal(esito.scaduta, false, 'le scritture sono sul disco');
    assert.equal(serverVivoAlloScarico, true, 'lo scarico delle scritture parte col server ancora vivo: non lo aspetta');
    assert.deepEqual(nostre, [true], 'il processo del server è terminato da noi mentre era vivo, non dall SDK');
    assert.ok(ms < 5_000, `tutto in ${ms} ms`); // 1.500 ms più il ritardo di un computer carico: chi aspetta l SDK è già rosso qui sopra
    assert.ok(await aspettaChe(() => !vivo(pid), 10_000), 'il processo del server non c è più');
  } finally { for (const g of giri) await g.input.cacheMcp?.chiudiTutti({ sessioneFinita: true }); b.pulisci(); }
});

test('(zl) due turni sulla stessa cache, chiave cambiata: il client dell altro turno si chiude solo alla sua fine; fiducia tolta: subito', async () => {
  for (const via of ['inizioTurno', 'metti']) {
    const cache = creaCacheMcp(); const chiusi = []; const c1 = fintoClient(); const c2 = fintoClient();
    const tA = await cache.inizioTurno({ chiavi: new Map([['s', 'k1']]), onElicitazione: () => 'A' });
    cache.metti('s', { chiave: 'k1', client: c1, chiudi: () => chiusi.push('c1') }); cache.usa(tA, c1);
    const tB = await cache.inizioTurno({ chiavi: new Map([['s', via === 'metti' ? 'k1' : 'k2']]), onElicitazione: () => 'B' });
    assert.equal(cache.metti('s', { chiave: 'k2', client: c2, chiudi: () => chiusi.push('c2') }).client, c2); cache.usa(tB, c2);
    assert.deepEqual(chiusi, [], `${via}: A lo usa ancora`);
    assert.equal(await cache.elicita({ server: 's' }, c1), 'A', 'la domanda del client ritirato va al suo turno');
    assert.equal(await cache.elicita({ server: 's' }, c2), 'B');
    await cache.fineTurno(tA);
    assert.deepEqual(chiusi, ['c1'], `${via}: chiuso alla fine di A`);
    const tC = await cache.inizioTurno({ chiavi: new Map() });
    assert.deepEqual(chiusi, ['c1', 'c2'], 'fiducia tolta: chiuso subito anche se B lo usa');
    await cache.fineTurno(tB); await cache.fineTurno(tC); await cache.chiudiTutti();
  }
});
