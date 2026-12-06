/*
 * Computer use, voci g e h del quinto giro (giudice v2846-v2847, 28/11/2026).
 * (g) Quando la chiamata al modello del computer use fallisce, la riga `consumo-di-servizio` e la traccia del giro
 *     (`talos.computer-use-passo`, fase «modello») portano lo stato HTTP e il testo dell'errore ripulito: al massimo 500 caratteri,
 *     mai chiavi, intestazioni o `Authorization`. Un errore di rete senza stato si chiama «rete»; «fermato» resta solo per lo Stop.
 * (h) La chiamata al modello del computer use porta un `max_tokens` fisso e con un nome (`MAX_TOKENS_COMPUTER_USE`).
 * Nessuna prova tocca lo schermo vero, la rete o il disco dell'owner: aiutante finto, modello finto, cartelle temporanee.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';
import { LIMITI_PREDEFINITI } from '../src/computer-use/ciclo.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import * as servizio from '../src/agent-service.mjs';
import * as consumo from '../src/kernel/consumo-di-servizio.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { conPrimoPiano } from './aiutante-primo-piano-finto.mjs';

function png(w, h) {
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
const FINESTRA = { window_id: 101, pid: 4242, app_name: 'Notepad.exe', title: 'Senza titolo - Blocco note', bounds: { x: 0, y: 0, width: 1280, height: 720 }, z_index: 5, is_on_screen: true, minimized: false };
const statoNotepad = () => ({ window_title: FINESTRA.title, app_name: FINESTRA.app_name, window_bounds: FINESTRA.bounds, screenshot_width: 1280, screenshot_height: 720,
  elements: [{ element_index: 1, element_token: 't1', role: 'Document', label: 'Editor di testo', frame: { x: 10, y: 60, w: 1200, h: 600 } }] });
function aiutanteFinto() {
  return {
    async apri() { return { ok: true }; },
    compito() { return () => {}; },
    async chiama(nome) {
      if (nome === 'list_windows') return { ok: true, dati: { windows: [FINESTRA] }, immagine: null, errore: null };
      if (nome === 'get_window_state') return { ok: true, dati: statoNotepad(), immagine: { base64: png(1280, 720).toString('base64'), mime: 'image/png' }, errore: null };
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  };
}
function giriFinti() {
  const giri = [];
  return {
    avviaSessioneFn: async (input) => { let risolvi; const fine = new Promise((ok) => { risolvi = ok; }); giri.push({ input, risolvi }); input.onEvento({ type: 'RunStarted', threadId: 't1', runId: `r${giri.length}` }); return fine; },
    giro: (k) => giri[k],
    chiudiTutti() { giri.forEach((g, k) => { if (!g.risolvi) return; g.input.onEvento({ type: 'RunFinished', threadId: 't1', runId: `r${k + 1}` }); g.risolvi({ ok: true }); g.risolvi = null; }); },
  };
}
async function registroCon(chiediAlModelloUnaVoltaFn, limiti = {}) {
  const radice = await mkdtemp(join(tmpdir(), 'talos-cu-gh-'));
  const progetto = join(radice, 'progetto');
  await mkdir(progetto, { recursive: true });
  const finta = giriFinti();
  const ospite = creaOspiteComputerUse({ aiutante: conPrimoPiano(aiutanteFinto()), limiti: { ...LIMITI_PREDEFINITI, fallimentiDiFila: 2, msAnnullamento: 50, ...limiti } });
  const registro = createSessionRegistry({
    avviaSessioneFn: finta.avviaSessioneFn, modello: 'openai/gpt-x', chiave: 'k', guardaWorkspaceFn: () => () => {},
    preparaEsecuzioneFn: (taskId) => ({ cartella: progetto, comandoProva: 'npm test', task: { id: taskId, consegna: 'apri il blocco note e scrivi ciao' } }),
    chiediAlModelloUnaVoltaFn, ricercaWebFn: () => ({ ricercaWeb: null }), ospiteComputerUseFn: ospite, consumoDiServizioDurevole: true,
  });
  const { sessionId } = registro.avvia('task-vero', { permessiScelto: 'Full access' });
  const eventi = [];
  const smetti = registro.iscriviti(sessionId, (e) => eventi.push(e));
  return { finta, eventi, via: async () => { smetti(); finta.chiudiTutti(); await rimuoviCartellaDiProvaAttesa(radice); } };
}
const righeDiSpesa = (eventi) => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'consumo-di-servizio').map((e) => e.value);
const passiDelModello = (eventi) => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'talos.computer-use-passo' && e.value?.fase === 'modello').map((e) => e.value);
const corri = (b, segnale = new AbortController().signal) => b.finta.giro(0).input.onComputerUseFn(NOME_COMPUTER_USE, { task: 'type hello in Notepad' },
  { fase: 'esegui', toolCallId: 'c1', segnale, livelloAccesso: 'accesso-pieno' });

/* Una chiave intera (forma OpenRouter), una corta che «somiglia» (sk- sotto la lunghezza minima delle forme), un'intestazione
   Authorization e una x-api-key, in un corpo lungo: niente di tutto questo deve restare. */
const CHIAVE_LUNGA = 'sk-or-v1-0123456789abcdef0123456789abcdef0123456789abcdef';
const CHIAVE_CORTA = 'sk-ab12cd';
/* in più: un'intestazione Basic (non è un Bearer né una forma di chiave: la toglie solo la regola delle intestazioni) e un token GitHub
   (non comincia con sk-: lo toglie solo il passaggio dalle forme di chiave) */
const BASIC = 'dXNlcjpwYXNzd29yZA==';
const GITHUB = 'ghp_0123456789abcdefghijABCDEFGHIJ012345';
const corpoOstile = () => `{"error":{"message":"Rate limit exceeded for key ${CHIAVE_LUNGA} (alias ${CHIAVE_CORTA}) repo token ${GITHUB}","echo":"Authorization: Bearer tok3nSegretoDelServer and x-api-key: zzTopSecret9\\nProxy-Authorization: Basic ${BASIC}"}}${' pad'.repeat(400)}`;
const erroreHttp = (stato) => Object.assign(new Error(`HTTP ${stato} after 1 attempt: ${corpoOstile()}`), { stato });
const senzaSegreti = (testo) => {
  assert.equal(typeof testo, 'string');
  assert.ok([...testo].length <= 500, `testo lungo ${[...testo].length}`);
  for (const pezzo of [CHIAVE_LUNGA, CHIAVE_CORTA, 'sk-', 'tok3nSegretoDelServer', 'zzTopSecret9', BASIC.slice(0, 12), GITHUB.slice(0, 12)]) assert.ok(!testo.includes(pezzo), `resta «${pezzo}» in ${testo}`);
  assert.doesNotMatch(testo, /Authorization:\s*Bearer\s+\w/iu, testo);
};

test('CU-G-01: il testo dell errore ripulito: al massimo 500 caratteri, nessuna chiave (anche corta), nessuna intestazione', () => {
  assert.equal(typeof consumo.testoDellErroreRipulito, 'function', 'manca testoDellErroreRipulito nel contratto');
  const t = consumo.testoDellErroreRipulito(erroreHttp(429));
  senzaSegreti(t);
  assert.match(t, /HTTP 429/u, 'lo stato resta leggibile nel testo');
  assert.match(t, /Rate limit exceeded/u, 'il motivo del fornitore resta');
  // un errore di rete di Node: il codice della causa si legge
  const rete = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }) });
  assert.match(consumo.testoDellErroreRipulito(rete), /fetch failed.*ECONNRESET/u);
  assert.equal(consumo.testoDellErroreRipulito(null), '');
});

test('CU-G-02: un 429 del fornitore ⇒ la riga di spesa e la traccia portano lo stato e il testo ripulito; «fermato» no', async () => {
  const b = await registroCon(async (richiesta) => { void richiesta; throw erroreHttp(429); });
  try {
    await corri(b);
    const righe = righeDiSpesa(b.eventi).filter((r) => r.scopo === 'computer-use');
    assert.ok(righe.length >= 1, 'nessuna riga di spesa');
    for (const r of righe) {
      assert.equal(r.esito, 'interrotto', JSON.stringify(r));
      assert.equal(r.httpStatus, 429, JSON.stringify(r));
      assert.equal(r.causaErrore, 'http', JSON.stringify(r));
      senzaSegreti(r.erroreTesto);
      assert.match(r.erroreTesto, /Rate limit exceeded/u);
    }
    const passi = passiDelModello(b.eventi).filter((p) => p.esito === 'errore');
    assert.ok(passi.length >= 1, `nessun passo «modello» in errore nella traccia: ${JSON.stringify(passiDelModello(b.eventi))}`);
    for (const p of passi) { assert.equal(p.httpStatus, 429); assert.equal(p.causaErrore, 'http'); senzaSegreti(p.erroreTesto); }
    // tutta la traccia del giro, serializzata: nessuna chiave da nessuna parte
    const tutto = JSON.stringify(b.eventi);
    for (const pezzo of [CHIAVE_LUNGA, CHIAVE_CORTA, 'tok3nSegretoDelServer', 'zzTopSecret9', BASIC, GITHUB]) assert.ok(!tutto.includes(pezzo), `resta «${pezzo}» negli eventi`);
  } finally { await b.via(); }
});

test('CU-G-03: un errore di rete senza stato si chiama «rete», non «fermato»; lo Stop della persona resta «fermato»', async () => {
  const rete = () => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) });
  const b = await registroCon(async () => { throw rete(); });
  try {
    await corri(b);
    const r = righeDiSpesa(b.eventi).find((x) => x.scopo === 'computer-use');
    assert.ok(r, 'nessuna riga');
    assert.equal(r.esito, 'interrotto');
    assert.equal(r.causaErrore, 'rete', JSON.stringify(r));
    assert.equal('httpStatus' in r, false, 'nessuno stato inventato');
    assert.match(r.erroreTesto, /ECONNRESET/u);
  } finally { await b.via(); }
  // lo Stop del giro durante la chiamata
  const lento = (richiesta) => new Promise((ok, no) => { richiesta.segnaleStop?.addEventListener?.('abort', () => no(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })), { once: true }); });
  const s = await registroCon(lento);
  try {
    const ctl = new AbortController();
    const corsa = corri(s, ctl.signal);
    await new Promise((ok) => setTimeout(ok, 40)); ctl.abort();
    await corsa;
    const r = righeDiSpesa(s.eventi).find((x) => x.scopo === 'computer-use');
    assert.ok(r, 'nessuna riga dopo lo Stop');
    assert.equal(r.esito, 'fermato');
    assert.equal(r.causaErrore, 'fermato', JSON.stringify(r));
  } finally { await s.via(); }
  // la scadenza del passo (nessuno Stop): «scadenza», mai «fermato»
  const t = await registroCon(lento, { msPerPasso: 40 });
  try {
    await corri(t);
    const r = righeDiSpesa(t.eventi).find((x) => x.scopo === 'computer-use');
    assert.ok(r, 'nessuna riga dopo la scadenza');
    assert.equal(r.esito, 'interrotto');
    assert.equal(r.causaErrore, 'scadenza', JSON.stringify(r));
  } finally { await t.via(); }
});

test('CU-G-04: il contratto ripulisce da sé ciò che riceve (un chiamante che dimentica non fa passare una chiave)', () => {
  const v = consumo.valoreConsumoDiServizio({ scopo: 'computer-use', esito: 'interrotto', inPrimoPiano: true, httpStatus: 503, causaErrore: 'http', erroreTesto: `boom ${CHIAVE_LUNGA} ${CHIAVE_CORTA} ${'x'.repeat(900)}` });
  assert.equal(v.httpStatus, 503);
  senzaSegreti(v.erroreTesto);
  // valori fuori contratto non entrano
  const w = consumo.valoreConsumoDiServizio({ scopo: 'computer-use', esito: 'interrotto', inPrimoPiano: true, httpStatus: 42, causaErrore: 'boh', erroreTesto: '' });
  assert.equal('httpStatus' in w, false); assert.equal('causaErrore' in w, false); assert.equal('erroreTesto' in w, false);
  // una chiamata riuscita resta com'era, byte per byte
  const ok = consumo.valoreConsumoDiServizio({ scopo: 'computer-use', esito: 'completato', inPrimoPiano: true, at: '2026-11-28T00:00:00.000Z' });
  assert.deepEqual(Object.keys(ok).sort(), ['at', 'esito', 'inPrimoPiano', 'schema', 'scopo', 'usage']);
});

test('CU-H-01: la chiamata del computer use porta max_tokens = MAX_TOKENS_COMPUTER_USE, fisso e di qualche migliaio', async () => {
  const tetto = servizio.MAX_TOKENS_COMPUTER_USE;
  assert.ok(Number.isSafeInteger(tetto) && tetto >= 2000 && tetto <= 9999, `MAX_TOKENS_COMPUTER_USE = ${tetto}`);
  // sul filo: chiediAlModelloUnaVolta mette max_tokens nel corpo quando lo riceve, e non lo mette quando non lo riceve (giudice, /goal)
  const corpi = [];
  const fetchDiRete = async (_url, init) => { corpi.push(JSON.parse(init.body)); return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message: { role: 'assistant', content: '{}' } }], usage: null }) }; };
  await servizio.chiediAlModelloUnaVolta({ modello: 'openai/gpt-x', chiave: 'k', prompt: 'p', fetchDiRete, maxOutputTokens: tetto });
  await servizio.chiediAlModelloUnaVolta({ modello: 'openai/gpt-x', chiave: 'k', prompt: 'p', fetchDiRete });
  assert.equal(corpi[0].max_tokens, tetto, JSON.stringify(corpi[0]).slice(0, 300));
  assert.equal('max_tokens' in corpi[1], false, 'gli altri chiamanti restano senza tetto');
  // dal registro: ogni passo del computer use chiede col tetto, e la riga di spesa lo dice
  const viste = [];
  const b = await registroCon(async (richiesta) => { viste.push(richiesta.maxOutputTokens); richiesta.onConsumo?.({ prompt_tokens: 10, completion_tokens: 2 }); return '{"done":{"success":true}}'; });
  try {
    await corri(b);
    assert.ok(viste.length >= 1, 'il modello non è stato chiamato');
    assert.deepEqual([...new Set(viste)], [tetto], JSON.stringify(viste));
    const r = righeDiSpesa(b.eventi).find((x) => x.scopo === 'computer-use');
    assert.equal(r?.maxTokensInviato, tetto, JSON.stringify(r));
  } finally { await b.via(); }
});
