/*
 * Riga 31 (owner, progetto `giudice/corsie/PROGETTO-31-FINESTRA-VERA-2026-12-11.md`, decisioni Q1-Q4 del paragrafo 8): TALOS compatta
 * alla FINESTRA VERA del modello, non piu al tetto fisso di 200.000; la persona puo scegliere per ogni modello una «finestra di lavoro»
 * piu piccola (200k, 400k, 600k, 900k, o la finestra vera se e sotto 900k), che abbassa anche il costo di ogni messaggio.
 * Un numero solo per il registro, il kernel, il motore del contesto e la soglia al bordo (M3): `calcolaSoglie` di
 * `compattazione-desktop.mjs`. Ambiente e CLI possono solo abbassarlo (Q2).
 * Nate ROSSE sulla base `1c86a719d` (paragrafo 5 del progetto, punti 1-9).
 * Fonti: Hermes `agent/context_compressor.py:2634-2638` (`_effective_input_window`: la finestra meno il tetto d'uscita; senza tetto
 *   d'uscita la finestra intera) e `:2641-2660` (`_compute_threshold_tokens`); Codex `protocol/src/openai_models.rs:575-584`.
 */
import assert from 'node:assert/strict';
import { createServer as creaServerTcp } from 'node:net';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import * as compattazione from '../src/kernel/compattazione-desktop.mjs';
import { createImpostazioniContesto, descriviFinestraDiLavoro, finestraAutomaticaPer, FINESTRA_AUTOMATICA_NON_MISURATA } from '../src/impostazioni-contesto.mjs';
import { resolveDesktopDefaultProfile } from '../src/context-runtime.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { avviaSessione } from '../src/agent-service.mjs';
import { TaskCatalogError } from '../src/task-catalog.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { prezzoCacheLetturaPerMilione } from '../src/impostazioni/prezzo-del-modello.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const MILIONE = 'anthropic/claude-sonnet-5';
const DUECENTO = 'z-ai/glm-5.3-flash';
const cartella = (t, nome) => { const d = mkdtempSync(join(tmpdir(), `talos-r31-${nome}-`)); t.after(() => rimuoviCartellaDiProva(d)); return d; };

function senzaTetto(fn) {
  return async (...a) => {
    const prima = process.env.TALOS_COMPACTION_TOKEN_CAP;
    delete process.env.TALOS_COMPACTION_TOKEN_CAP;
    try { return await fn(...a); } finally { if (prima !== undefined) process.env.TALOS_COMPACTION_TOKEN_CAP = prima; }
  };
}

function preparaEsecuzioneFinta(taskId) {
  if (taskId !== 'task-vero') throw new TaskCatalogError(`Task non ammesso: ${taskId}`);
  return { cartella: process.cwd(), comandoProva: null, task: { id: taskId, consegna: 'c' } };
}
/** Il registro VERO e `avviaSessione` VERO; al posto del kernel una spia. `esito` e cio che la spia risponde (un rifiuto, per il punto 7). */
async function giroSpiato(opzioni, modello = MILIONE, { esito = null, attendi = null } = {}) {
  let alKernel = null;
  const registro = createSessionRegistry({ guardaWorkspaceFn: () => () => {},
    avviaSessioneFn: (input) => avviaSessione({ ...input, talosLavoraFn: async (ri) => { alKernel = ri; return { comeFinita: 'concluso', messaggiFinali: [], ...(esito ?? {}) }; } }),
    preparaEsecuzioneFn: preparaEsecuzioneFinta, modello, chiave: 'k', ...opzioni });
  const { sessionId } = registro.avvia('task-vero');
  const fine = Date.now() + 10_000;
  while (!alKernel && Date.now() < fine) await new Promise((r) => { setTimeout(r, 10); });
  let politica = registro.politicaCompattazione(sessionId);
  while (attendi && !attendi(politica) && Date.now() < fine) {
    await new Promise((r) => { setTimeout(r, 20); });
    politica = registro.politicaCompattazione(sessionId);
  }
  registro.ferma?.(sessionId);
  return { alKernel, politica };
}

async function servito(t, opzioni) {
  const server = createServer(createHttpApp({ senzaGettone: 'prove', sessionRegistry: { catenaDelleImpostazioni: () => [] }, ...opzioni }));
  const fascia = /^(\d+)-(\d+)$/u.exec(process.env.TALOS_PROVE_PORTE ?? '');
  let porta = 0;
  if (fascia) {
    for (let p = Number(fascia[1]); p <= Number(fascia[2]) && !porta; p += 1) {
      const s = creaServerTcp();
      if (await new Promise((r) => { s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => r(true)); })) { await new Promise((r) => { s.close(r); }); porta = p; }
    }
  }
  await new Promise((r) => { server.listen(porta, '127.0.0.1', r); });
  t.after(() => new Promise((r) => { server.close(r); }));
  return `http://127.0.0.1:${server.address().port}`;
}

/* ---------- punto 1: la finestra vera, senza tetto ---------- */

test('R31-01 (punto 1): finestra da 1M senza tetto ⇒ 750.000; col limite d\'uscita noto, 75% di (finestra − uscita)', () => {
  const s = compattazione.calcolaSoglie({ finestraToken: 1_000_000 });
  assert.equal(s.soglia, 750_000);
  assert.equal(s.emergenza, 900_000);
  assert.equal(s.warningTokens, 600_000);
  const u = compattazione.calcolaSoglie({ finestraToken: 1_000_000, uscitaToken: 32_000 });
  assert.equal(u.soglia, 726_000, '0,75 × (1.000.000 − 32.000)');
  assert.equal(u.riservaUscita, 32_000);
  /* verso contrario: senza finestra e senza scelta, la CLI e il registro restano al tetto di sempre */
  const ignota = compattazione.calcolaSoglie({});
  assert.equal(ignota.soglia, 200_000);
  assert.equal(ignota.emergenza, 240_000);
  assert.equal(ignota.fonte, 'fallback');
  /* una finestra piccola: la riserva e quella della richiesta vera, un ottavo della finestra (cura r31: era meta finestra) */
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 32_768, uscitaToken: 32_768 }).soglia, Math.floor((32_768 - 4_096) * 0.75));
});

test('R31-01b (punto 1, registro): la politica di un modello da 1M dice 750.000 (726.000 col limite d\'uscita) e niente tetto del motore', senzaTetto(async () => {
  const { politica } = await giroSpiato({ finestraTokenFn: () => 1_000_000, fonteFinestraFn: () => 'catalogo' });
  assert.equal(politica.triggerTokens, 750_000, JSON.stringify(politica));
  assert.equal(politica.emergencyTokens, 900_000);
  assert.equal(Object.hasOwn(politica, 'engineCeiling'), false);
  const conUscita = await giroSpiato({ finestraTokenFn: () => 1_000_000, fonteFinestraFn: () => 'catalogo', limiteUscitaFn: () => 32_000 });
  assert.equal(conUscita.politica.triggerTokens, 726_000);
  assert.equal(conUscita.politica.outputReserveTokens, 32_000);
}));

/* ---------- punto 2: la finestra di lavoro ---------- */

test('R31-02 (punto 2): finestra di lavoro 400k su 1M ⇒ soglia 300.000, emergenza 360.000', () => {
  const s = compattazione.calcolaSoglie({ finestraToken: 1_000_000, finestraDiLavoro: 400_000 });
  assert.equal(s.soglia, 300_000);
  assert.equal(s.emergenza, 360_000);
  assert.equal(s.fonte, 'lavoro');
  assert.equal(s.finestraDiLavoroEffettiva, 400_000);
  assert.equal(s.finestraToken, 1_000_000, 'la finestra del modello resta quella vera');
  /* col limite d'uscita noto e una finestra di lavoro che ci sta: la scelta della persona non si tocca */
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 1_000_000, finestraDiLavoro: 400_000, uscitaToken: 32_000 }).soglia, 300_000);
  /* una scelta piu grande della finestra vera non la supera mai */
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 200_000, finestraDiLavoro: 900_000 }).soglia, 150_000);
  /* senza finestra nota la scelta vale da sola */
  assert.equal(compattazione.calcolaSoglie({ finestraDiLavoro: 400_000 }).soglia, 300_000);
});

test('R31-02b (punto 2, impostazioni): 900k su un modello da 200k si rifiuta; 400k su 1M si salva in un file suo; «auto» toglie la scelta', async (t) => {
  const dir = cartella(t, 'imp');
  const vere = { [MILIONE]: 1_000_000, [DUECENTO]: 200_000, 'deepseek/deepseek-v3.2': 163_840 };
  const imp = createImpostazioniContesto({ file: join(dir, 'impostazioni-contesto.json'), avvisa: () => {}, finestraVeraFn: async (id) => vere[id] ?? null });
  await assert.rejects(() => imp.scrivi({ finestreDiLavoro: { [DUECENTO]: 900_000 } }), { code: 'CTX_SETTINGS_INVALID' });
  for (const no of [50_000, 125_000, 950_000, 1_000_000, 0, -1, 1.5, '400000', true]) {
    await assert.rejects(() => imp.scrivi({ finestreDiLavoro: { [MILIONE]: no } }), { code: 'CTX_SETTINGS_INVALID' }, String(no));
  }
  await assert.rejects(() => imp.scrivi({ finestreDiLavoro: { 'acme/mai-visto': 200_000 } }), { code: 'CTX_SETTINGS_INVALID' }, 'finestra vera ignota');
  await assert.rejects(() => imp.scrivi({ finestreDiLavoro: { 'local:gemma': 200_000 } }), { code: 'CTX_SETTINGS_INVALID' }, 'il motore locale no');
  const salvate = await imp.scrivi({ finestreDiLavoro: { [MILIONE]: 400_000 } });
  assert.deepEqual(salvate.finestreDiLavoro, { [MILIONE]: 400_000 });
  assert.equal(imp.finestraDiLavoroPer(MILIONE), 400_000);
  assert.equal(imp.finestraDiLavoroPer(`openrouter:${MILIONE}`), 400_000, 'l\'id col prefisso del fornitore');
  assert.equal(imp.finestraDiLavoroPer(DUECENTO), null);
  /* la finestra vera sotto 900k e una scelta (Q3) anche se non e multiplo di 50k */
  await imp.scrivi({ finestreDiLavoro: { 'deepseek/deepseek-v3.2': 163_840 } });
  assert.equal(imp.finestraDiLavoroPer('deepseek/deepseek-v3.2'), 163_840);
  /* dopo un riavvio la scelta c'e ancora */
  const dopo = createImpostazioniContesto({ file: join(dir, 'impostazioni-contesto.json'), avvisa: () => {}, finestraVeraFn: async (id) => vere[id] ?? null });
  assert.equal(dopo.finestraDiLavoroPer(MILIONE), 400_000);
  await dopo.scrivi({ finestreDiLavoro: { [MILIONE]: 'auto' } });
  assert.equal(dopo.finestraDiLavoroPer(MILIONE), null);
  assert.equal(dopo.finestraDiLavoroPer('deepseek/deepseek-v3.2'), 163_840, 'le altre scelte restano');
});

test('R31-02c (punto 2, server): POST di 900k su un modello da 200k ⇒ 400 col perche; 400k su 1M ⇒ 200', async (t) => {
  const dir = cartella(t, 'post');
  const vere = { [MILIONE]: 1_000_000, [DUECENTO]: 200_000 };
  const impostazioniContesto = createImpostazioniContesto({ file: join(dir, 'impostazioni-contesto.json'), avvisa: () => {}, finestraVeraFn: async (id) => vere[id] ?? null });
  const base = await servito(t, { impostazioniContesto });
  const invia = (corpo) => fetch(`${base}/api/v1/context-settings`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const no = await invia({ finestreDiLavoro: { [DUECENTO]: 900_000 } });
  assert.equal(no.status, 400);
  assert.match(JSON.stringify(await no.json()), /context-settings-invalid/u);
  const si = await invia({ finestreDiLavoro: { [MILIONE]: 400_000 } });
  assert.equal(si.status, 200);
  assert.deepEqual((await si.json()).data.finestreDiLavoro, { [MILIONE]: 400_000 });
  const letta = await (await fetch(`${base}/api/v1/context-settings`)).json();
  assert.deepEqual(letta.data.finestreDiLavoro, { [MILIONE]: 400_000 });
});

/* ---------- punto 3: il tetto piu basso vince, anche quello della CLI ---------- */

test('R31-03 (punto 3): tetto 150.000 con finestra di lavoro 400k ⇒ vince il piu basso; il `compactAtTokens` della CLI fa lo stesso', () => {
  const s = compattazione.calcolaSoglie({ finestraToken: 1_000_000, finestraDiLavoro: 400_000, tettoToken: 150_000 });
  assert.equal(s.soglia, 150_000);
  assert.equal(s.fonte, 'tetto');
  /* il kernel: il tetto arriva come opzione (la CLI), la finestra di lavoro dal registro */
  const giro = compattazione.soglieDelGiro({ finestraToken: 1_000_000, finestraDiLavoroToken: 400_000, tettoCompattazioneToken: 150_000 }, {});
  assert.equal(giro.soglie.soglia, 150_000);
  const senzaCap = compattazione.soglieDelGiro({ finestraToken: 1_000_000, finestraDiLavoroToken: 400_000, limiteUscitaToken: 32_000 }, {});
  assert.equal(senzaCap.soglie.soglia, 300_000);
  assert.equal(senzaCap.ricalcola(300_000).soglia, Math.floor((300_000 - 32_000) * 0.75), 'la finestra locale che cambia passa dalla stessa funzione');
  /* l'ambiente puo solo abbassare: un tetto di 600.000 non alza una finestra di lavoro di 400k */
  assert.equal(compattazione.soglieDelGiro({ finestraToken: 1_000_000, finestraDiLavoroToken: 400_000 }, { TALOS_COMPACTION_TOKEN_CAP: '600000' }).soglie.soglia, 300_000);
});

test('R31-03b (punto 3, registro): la finestra di lavoro viaggia fino al kernel; il tetto dell\'ospite piu basso vince nella politica', senzaTetto(async () => {
  const { alKernel, politica } = await giroSpiato({ finestraTokenFn: () => 1_000_000, finestraDiLavoroFn: () => 400_000, tettoCompattazioneFn: () => 150_000 });
  assert.equal(alKernel.finestraDiLavoroToken, 400_000, 'agent-service la inoltra');
  assert.equal(politica.triggerTokens, 150_000);
  assert.equal(politica.source, 'explicit-cap');
  const senza = await giroSpiato({ finestraTokenFn: () => 1_000_000 });
  assert.equal(Object.hasOwn(senza.alKernel, 'finestraDiLavoroToken'), false, 'verso contrario: senza scelta il campo non viaggia');
}));

/* ---------- punto 4: il riassunto non supera mai la finestra del SUO modello ---------- */

test('R31-04 (punto 4, guardia): 675.000 token da riassumere con un modello del riassunto da 128k ⇒ nessuna richiesta oltre la finestra del modello scelto', () => {
  const scelta = compattazione.sceltaDelRiassunto({ modelloConversazione: MILIONE, finestraConversazione: 1_000_000, modelloRiassunto: 'piccolo/128k',
    finestraRiassunto: 128_000, tokenDaRiassumere: 675_000, soglia: 675_000 });
  /* cura r31 (piano, punto 7): il modello piccolo non contiene i 675k, si riassume col modello della chat a finestra intera */
  assert.equal(scelta.modello, MILIONE);
  assert.equal(scelta.finestraToken, 1_000_000);
  const messaggi = [{ role: 'system', content: 'riassumi' }];
  for (let i = 0; i < 300; i += 1) messaggi.push({ role: i % 2 ? 'assistant' : 'user', content: `${i} ${'parola '.repeat(1_285)}` });
  messaggi.push({ role: 'user', content: 'Scrivi il riassunto.' });
  const ingresso = compattazione.ingressoRiassuntoPerFinestra(messaggi, { finestraToken: scelta.finestraToken, maxOutputTokens: scelta.budget.maxOutputTokens });
  const caratteri = ingresso.reduce((s, m) => s + String(m.content ?? '').length, 0);
  const uscita = compattazione.tettoUscitaRiassunto(ingresso, { finestraToken: scelta.finestraToken });
  assert.ok(Math.ceil(caratteri / compattazione.CARATTERI_PER_TOKEN_PRUDENTI) + uscita <= scelta.finestraToken, `${caratteri} caratteri + ${uscita} d'uscita`);});

/* ---------- punto 5: motore del contesto e registro dicono lo stesso numero ---------- */

test('R31-05 (punto 5): il motore del contesto e il registro partono dalla stessa finestra di lavoro per lo stesso modello', async () => {
  const casi = [
    { finestra: 1_000_000, lavoro: null, uscita: null },
    { finestra: 1_000_000, lavoro: 400_000, uscita: 32_000 },
    { finestra: 400_000, lavoro: null, uscita: 128_000 },
    { finestra: 163_840, lavoro: null, uscita: 65_536 },
  ];
  for (const c of casi) {
    const profilo = await resolveDesktopDefaultProfile({ provider: 'openrouter', model: MILIONE, finestraFn: () => c.finestra,
      finestraDiLavoroFn: () => c.lavoro, limiteUscitaFn: () => c.uscita, env: {} });
    const soglie = compattazione.calcolaSoglie({ finestraToken: c.finestra, finestraDiLavoro: c.lavoro, uscitaToken: c.uscita });
    assert.equal(profilo.windowTokens, soglie.finestraDiLavoroEffettiva, JSON.stringify(c));
    /* cura r31 (difetti 1 e 4): la riserva del motore e il max_tokens della richiesta: la stessa del registro, mai oltre 32.000 */
    assert.equal(profilo.responseReserve, compattazione.riservaDellaRichiesta({ finestraToken: soglie.finestraDiLavoroEffettiva, uscitaToken: c.uscita }), JSON.stringify(c));
    if (c.uscita !== null) assert.equal(profilo.responseReserve, soglie.riservaUscita, `${JSON.stringify(c)}: motore e registro tolgono la stessa riserva`);
    assert.ok(profilo.responseReserve <= compattazione.RISERVA_RICHIESTA_MASSIMA, `${JSON.stringify(c)}: ${profilo.responseReserve}`);
  }
  /* verso contrario: un modello cloud con la finestra ignota resta al ripiego di oggi */
  assert.equal((await resolveDesktopDefaultProfile({ provider: 'openrouter', model: 'acme/x', finestraFn: () => null, env: {} })).windowTokens, 266_667);
});

/* ---------- punto 6: l'emergenza non supera mai finestra − uscita ---------- */

test('R31-06 (punto 6): uscita 128k su finestra 400k ⇒ l\'emergenza al 90% resta sotto finestra − riserva della richiesta', () => {
  /* cura r31 (difetto 3): la riserva e quella che la richiesta chiede davvero (≤ 32.000), non il limite d'uscita dichiarato */
  const s = compattazione.calcolaSoglie({ finestraToken: 400_000, uscitaToken: 128_000 });
  assert.equal(s.riservaUscita, 32_000);
  assert.ok(s.emergenza <= 400_000 - 32_000, JSON.stringify(s));
  assert.equal(s.emergenza, Math.floor(368_000 * 0.9));
  assert.equal(s.soglia, 276_000);
  for (const [f, u, l] of [[1_000_000, 128_000, 900_000], [1_000_000, 64_000, null], [200_000, 100_000, null], [128_000, 200_000, null]]) {
    const x = compattazione.calcolaSoglie({ finestraToken: f, uscitaToken: u, finestraDiLavoro: l });
    assert.ok(x.emergenza <= f - compattazione.riservaDellaRichiesta({ finestraToken: f, uscitaToken: u }), `${f}/${u}/${l}: ${JSON.stringify(x)}`);
    assert.ok(x.soglia < x.emergenza);
  }
});

/* ---------- punto 7: un rifiuto ricordato piu piccolo vince ---------- */

test('R31-07 (punto 7): un rifiuto del fornitore piu piccolo della finestra di lavoro vince (session-registry, `finestraConRifiuto`)', senzaTetto(async () => {
  const { politica } = await giroSpiato({ finestraTokenFn: () => 1_000_000, fonteFinestraFn: () => 'catalogo', finestraDiLavoroFn: () => 400_000 }, MILIONE,
    { esito: { rifiutoDelFornitore: { finestra: 300_000, scala: 1 } }, attendi: (p) => p.windowTokens === 300_000 });
  assert.equal(politica.windowTokens, 300_000);
  assert.equal(politica.triggerTokens, 225_000, '75% del rifiuto, sotto i 300.000 della finestra di lavoro');
  assert.equal(politica.source, 'route-minimum', 'non e piu la scelta della persona a decidere');
}));

/* ---------- punto 8: la soglia al bordo (M3) segue la stessa funzione ---------- */

test('R31-08 (punto 8): la soglia al bordo e max(40.000, meta della soglia), dalla stessa funzione', senzaTetto(async () => {
  assert.equal(compattazione.SOGLIA_AL_BORDO_MINIMA, 40_000);
  assert.equal(compattazione.FRAZIONE_AL_BORDO, 0.5);
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 1_000_000 }).sogliaAlBordo, 375_000);
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 1_000_000, finestraDiLavoro: 400_000 }).sogliaAlBordo, 150_000);
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 32_768 }).sogliaAlBordo, 40_000);
  const { politica } = await giroSpiato({ finestraTokenFn: () => 1_000_000, finestraDiLavoroFn: () => 400_000 });
  assert.equal(politica.edgeTokens, 150_000);
}));

/* ---------- punto 9: il telefono ---------- */

test('R31-09 (punto 9, Q4): con una finestra di lavoro scelta la politica dice `explicit-cap` per il telefono di oggi — da togliere col telefono nuovo', senzaTetto(async () => {
  const { politica } = await giroSpiato({ finestraTokenFn: () => 1_000_000, fonteFinestraFn: () => 'catalogo', finestraDiLavoroFn: () => 400_000 });
  assert.equal(politica.source, 'explicit-cap', JSON.stringify(politica));
  assert.equal(politica.windowSource, 'working-window');
  assert.equal(politica.workingWindowTokens, 400_000);
  assert.equal(politica.triggerTokens, 300_000);
  assert.equal(politica.windowTokens, 1_000_000);
  assert.equal(Object.hasOwn(politica, 'engineCeiling'), false);
}));

test('R31-09c (0.2.10): la politica dice `workingWindowChosen` solo se la finestra di lavoro che decide l\'ha scelta la persona', senzaTetto(async (t) => {
  const V4 = 'deepseek/deepseek-v4-pro';
  const imp = createImpostazioniContesto({ file: join(cartella(t, 'chi-sceglie'), 'impostazioni-contesto.json'), avvisa: () => {}, finestraVeraFn: async () => 1_000_000 });
  /* lo stesso cablaggio di server.mjs, controllato qui sotto sul suo testo */
  const opzioni = { finestraTokenFn: () => 1_000_000, fonteFinestraFn: () => 'catalogo',
    finestraDiLavoroFn: (m) => imp.finestraDiLavoroDelGiro(m), finestraDiLavoroSceltaFn: (m) => imp.finestraDiLavoroPer(m) };
  const automatica = (await giroSpiato(opzioni, V4)).politica;
  assert.deepEqual([automatica.windowSource, automatica.workingWindowTokens], ['working-window', 400_000], 'la mette TALOS');
  assert.equal(Object.hasOwn(automatica, 'workingWindowChosen'), false, 'nessuno ha scelto');
  /* la persona sceglie: anche lo stesso numero dell'Automatica e una scelta sua */
  for (const token of [400_000, 600_000]) {
    await imp.scrivi({ finestreDiLavoro: { [V4]: token } });
    const scelta = (await giroSpiato(opzioni, V4)).politica;
    assert.deepEqual([scelta.windowSource, scelta.workingWindowTokens, scelta.workingWindowChosen], ['working-window', token, true]);
  }
  /* senza la seconda funzione, o se lancia, non si afferma una scelta */
  for (const finestraDiLavoroSceltaFn of [null, () => { throw new Error('rotta'); }]) {
    const muta = (await giroSpiato({ ...opzioni, finestraDiLavoroSceltaFn }, V4)).politica;
    assert.equal(muta.workingWindowTokens, 600_000);
    assert.equal(Object.hasOwn(muta, 'workingWindowChosen'), false);
  }
  assert.match(readFileSync(new URL('../server.mjs', import.meta.url), 'utf8'), /finestraDiLavoroSceltaFn: \(modello\) => impostazioniContesto\?\.finestraDiLavoroPer\?\.\(modello\) \?\? null/u);
}));

test('R31-09b (punto 9): in «Automatica» il telefono dice il vero «75% della finestra del modello», mai un falso «tetto dell\'installazione»', senzaTetto(async () => {
  for (const finestra of [1_000_000, 400_000, 272_000, 163_840]) {
    const { politica } = await giroSpiato({ finestraTokenFn: () => finestra, fonteFinestraFn: () => 'catalogo' });
    assert.equal(politica.source, 'route-minimum', `${finestra}: ${JSON.stringify(politica)}`);
    assert.equal(politica.windowSource, 'real-window');
    assert.equal(politica.triggerTokens, Math.floor(finestra * 0.75));
    assert.equal(Object.hasOwn(politica, 'engineCeiling'), false);
    assert.equal(Object.hasOwn(politica, 'workingWindowTokens'), false);
  }
  /* l'ambiente che abbassa resta un tetto dell'installazione, vero */
  process.env.TALOS_COMPACTION_TOKEN_CAP = '200000';
  const { politica } = await giroSpiato({ finestraTokenFn: () => 1_000_000, fonteFinestraFn: () => 'catalogo' });
  assert.equal(politica.source, 'explicit-cap');
  assert.equal(politica.windowSource, 'explicit-cap');
  assert.equal(politica.triggerTokens, 200_000);
  /* un tetto d'ambiente sopra il 75% della finestra non decide: niente «tetto dell'installazione» (mutante sr02) */
  process.env.TALOS_COMPACTION_TOKEN_CAP = '900000';
  const { politica: alta } = await giroSpiato({ finestraTokenFn: () => 1_000_000, fonteFinestraFn: () => 'catalogo' });
  assert.deepEqual([alta.source, alta.windowSource, alta.triggerTokens], ['route-minimum', 'real-window', 750_000], JSON.stringify(alta));
}));

/* ---------- la carta: la scelta e il suo costo ---------- */

test('R31-10 (Q1): la carta riceve le scelte col costo di un messaggio alla soglia, a cache fredda e calda', () => {
  const d = descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'catalogo', scelta: 400_000, prezzo: { in: 3, out: 15 }, prezzoCacheLettura: 0.3 });
  assert.equal(d.scelta, 400_000);
  assert.equal(d.token, 400_000);
  assert.equal(d.soglia, 300_000);
  assert.equal(d.emergenza, 360_000);
  assert.equal(d.prezzi, 'noti');
  assert.deepEqual(d.scelte.map((s) => s.valore), ['auto', 200_000, 400_000, 600_000, 900_000]);
  const auto = d.scelte[0];
  assert.equal(auto.token, 1_000_000);
  assert.equal(auto.soglia, 750_000);
  assert.deepEqual(auto.costoPerMessaggio, { freddo: 2.25, caldo: 0.225, valuta: 'USD' });
  /* sotto 900k la finestra vera e l'ultima scelta; le scelte piu grandi della finestra no */
  const ds = descriviFinestraDiLavoro({ finestra: 163_840, fonte: 'catalogo', scelta: null, prezzo: { in: 0.28, out: 0.42 } });
  assert.deepEqual(ds.scelte.map((s) => s.valore), ['auto', 163_840]);
  assert.equal(ds.scelta, 'auto');
  assert.equal(ds.scelte[0].costoPerMessaggio.caldo, null, 'prezzo della cache ignoto: niente numero inventato');
  /* prezzo ignoto, motore locale, finestra ignota */
  assert.equal(descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'catalogo', scelta: null, prezzo: null }).prezzi, 'ignoti');
  assert.equal(descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'catalogo', scelta: null, prezzo: null }).scelte[0].costoPerMessaggio, null);
  assert.equal(descriviFinestraDiLavoro({ finestra: 32_768, fonte: 'motore-locale', scelta: null, prezzo: null }).prezzi, 'locale');
  assert.equal(descriviFinestraDiLavoro({ finestra: 128_000, fonte: 'prudente', scelta: null, prezzo: { in: 1, out: 1 } }).scelte.length, 1, 'finestra non nota: solo Automatica');
  assert.equal(prezzoCacheLetturaPerMilione({ prezzoCacheRead: '0.0000003' }), 0.3);
  assert.equal(prezzoCacheLetturaPerMilione({ prezzoCacheRead: null }), null);
});

test('R31-10b: la rotta della memoria del modello aspetta una risposta asincrona e porta il blocco della finestra di lavoro', async (t) => {
  const dir = cartella(t, 'carta');
  const impostazioniContesto = createImpostazioniContesto({ file: join(dir, 'impostazioni-contesto.json'), avvisa: () => {} });
  const base = await servito(t, { impostazioniContesto,
    finestraDelModelloFn: async (id) => ({ modello: id, finestra: 1_000_000, fonte: 'catalogo', letta: { finestra: 1_000_000, fonte: 'catalogo' },
      finestraDiLavoro: descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'catalogo', scelta: null, prezzo: { in: 3, out: 15 } }) }) });
  const r = await fetch(`${base}/api/v1/context-settings/model-window?model=${encodeURIComponent(MILIONE)}`);
  assert.equal(r.status, 200);
  const { data } = await r.json();
  assert.equal(data.finestra, 1_000_000);
  assert.equal(data.finestraDiLavoro.scelta, 'auto');
  assert.equal(data.finestraDiLavoro.soglia, 750_000);
});

/* ---------- cura r31 (revisione avversaria dell'11/12): i difetti 1, 3, 4, 6 e i mutanti sopravvissuti ---------- */

test('R31-11 (difetti 1 e 4): la riserva del motore, che e il max_tokens della richiesta, non supera mai 32.000 ne il limite d\'uscita', async () => {
  const riserva = async (finestra, uscita, lavoro = null) => (await resolveDesktopDefaultProfile({ provider: 'openrouter', model: MILIONE,
    finestraFn: () => finestra, finestraDiLavoroFn: () => lavoro, limiteUscitaFn: () => uscita, env: {} })).responseReserve;
  assert.equal(await riserva(400_000, 128_000), 32_000, 'era 128.000: max_tokens da 128k a ogni richiesta');
  assert.equal(await riserva(1_000_000, 128_000), 32_000);
  assert.equal(await riserva(1_000_000, 128_000, 400_000), 32_000);
  assert.equal(await riserva(163_840, 163_840), 20_480, 'un ottavo della finestra');
  assert.equal(await riserva(200_000, 8_192), 8_192, 'un limite d\'uscita piu piccolo vince');
  /* verso contrario: i numeri di sempre senza limite d'uscita */
  assert.equal(await riserva(1_000_000, null), 32_000);
  assert.equal(await riserva(32_768, null), 4_096);
  assert.equal(compattazione.riservaDellaRichiesta({}), 0);
  assert.equal(compattazione.riservaDellaRichiesta({ finestraToken: 1_000_000, uscitaToken: 0 }), 32_000, 'un limite d\'uscita zero non conta');
});

test('R31-12 (difetto 3): 200k con limite d\'uscita 131.072 ⇒ soglia al 75% di (finestra − riserva vera), non 75.000', senzaTetto(async () => {
  const s = compattazione.calcolaSoglie({ finestraToken: 200_000, uscitaToken: 131_072 });
  assert.equal(s.riservaUscita, 25_000);
  assert.equal(s.soglia, 131_250);
  assert.equal(s.emergenza, 157_500);
  const { politica } = await giroSpiato({ finestraTokenFn: () => 200_000, fonteFinestraFn: () => 'catalogo', limiteUscitaFn: () => 131_072 }, DUECENTO);
  assert.equal(politica.triggerTokens, 131_250, JSON.stringify(politica));
  assert.equal(politica.outputReserveTokens, 25_000);
}));

test('R31-13 (difetto 6, piano punto 7): un modello del riassunto che non contiene cio che deve riassumere cede al modello della chat', () => {
  const base = { modelloConversazione: MILIONE, finestraConversazione: 1_000_000, modelloRiassunto: 'piccolo/128k', finestraRiassunto: 128_000 };
  const grande = compattazione.sceltaDelRiassunto({ ...base, tokenDaRiassumere: 675_000, soglia: 750_000 });
  assert.equal(grande.modello, MILIONE);
  assert.equal(grande.ausiliario, false);
  assert.equal(grande.ripiego, 'ingresso');
  assert.equal(grande.finestraToken, 1_000_000);
  /* verso contrario: quando ci sta, il modello scelto dalla persona resta */
  const piccolo = compattazione.sceltaDelRiassunto({ ...base, tokenDaRiassumere: 60_000, soglia: 750_000 });
  assert.equal(piccolo.modello, 'piccolo/128k');
  assert.equal(piccolo.ausiliario, true);
  assert.equal(Object.hasOwn(piccolo, 'ripiego'), false);
  /* e quando la chat non ha piu spazio del modello piccolo, cambiare non serve: resta il modello scelto */
  const pari = compattazione.sceltaDelRiassunto({ ...base, finestraConversazione: 128_000, tokenDaRiassumere: 200_000, soglia: 96_000 });
  assert.equal(pari.modello, 'piccolo/128k');
});

test('R31-14 (mutanti sopravvissuti): zero non e un tetto; la fonte guarda la finestra usata; il tetto d\'ambiente vale nel giro; i bordi 100k e 900k', async () => {
  /* cd01: un tetto o una finestra di lavoro a zero non contano */
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 1_000_000, tettoToken: 0 }).soglia, 750_000);
  assert.equal(compattazione.calcolaSoglie({ finestraToken: 1_000_000, finestraDiLavoro: 0 }).soglia, 750_000);
  assert.equal(compattazione.soglieDelGiro({ finestraToken: 1_000_000, tettoCompattazioneToken: 0, finestraDiLavoroToken: 0 }, {}).soglie.soglia, 750_000);
  /* cd15: la finestra di lavoro uguale alla vera, accorciata dalla riserva, non e piu «lavoro» */
  const ds = compattazione.calcolaSoglie({ finestraToken: 163_840, finestraDiLavoro: 163_840, uscitaToken: 65_536 });
  assert.equal(ds.fonte, 'finestra', JSON.stringify(ds));
  assert.equal(ds.finestraPerLeSoglie, 163_840 - 20_480);
  /* cd20: senza tetto nell'opzione, quello dell'ambiente abbassa il giro */
  assert.equal(compattazione.soglieDelGiro({ finestraToken: 1_000_000 }, { TALOS_COMPACTION_TOKEN_CAP: '200000' }).soglie.soglia, 200_000);
  assert.equal(compattazione.soglieDelGiro({ finestraToken: 1_000_000 }, { TALOS_COMPACTION_TOKEN_CAP: '200000' }).tettoDelGiro, 200_000);
  /* ic03, ic04: i due bordi della scelta sono ammessi, appena fuori no */
  const { sceltaDiLavoroAmmessa } = await import('../src/impostazioni-contesto.mjs');
  assert.equal(sceltaDiLavoroAmmessa(100_000, 1_000_000), true);
  assert.equal(sceltaDiLavoroAmmessa(900_000, 1_000_000), true);
  assert.equal(sceltaDiLavoroAmmessa(50_000, 1_000_000), false);
  assert.equal(sceltaDiLavoroAmmessa(950_000, 1_000_000), false);
});

/* ---------- giudice v3578: l'Automatica ridotta di un modello mai misurato ---------- */

test('R31-AUTO-01 (v3578): deepseek-v4-pro senza misura ⇒ Automatica a ~400k, in ogni forma dell id; gli altri modelli no', () => {
  assert.equal(FINESTRA_AUTOMATICA_NON_MISURATA, 400_000);
  for (const id of ['deepseek/deepseek-v4-pro', 'deepseek:deepseek-v4-pro', 'openrouter:deepseek/deepseek-v4-pro', 'deepseek/deepseek-v4-pro:free', ' deepseek/deepseek-v4-pro ']) {
    assert.equal(finestraAutomaticaPer(id), 400_000, id);
  }
  for (const id of ['deepseek/deepseek-v3.2', 'deepseek/deepseek-v4-pro-max', 'deepseek/deepseek-v4', 'z-ai/glm-5.3', MILIONE, 'local:deepseek-v4-pro', '', null, undefined, 42]) {
    assert.equal(finestraAutomaticaPer(id), null, String(id));
  }
});

test('R31-AUTO-02 (v3578): il giro usa la scelta della persona, poi l Automatica ridotta; la scelta salvata resta solo quella della persona', async (t) => {
  const dir = cartella(t, 'auto');
  const V4 = 'deepseek/deepseek-v4-pro';
  const vere = { [V4]: 1_000_000, [MILIONE]: 1_000_000 };
  const imp = createImpostazioniContesto({ file: join(dir, 'impostazioni-contesto.json'), avvisa: () => {}, finestraVeraFn: async (id) => vere[id] ?? null });
  assert.equal(imp.finestraDiLavoroPer(V4), null, 'nessuna scelta della persona');
  assert.equal(imp.finestraDiLavoroDelGiro(V4), 400_000);
  assert.equal(imp.finestraDiLavoroDelGiro(`openrouter:${V4}`), 400_000);
  assert.equal(imp.finestraDiLavoroDelGiro(MILIONE), null, 'gli altri modelli: Automatica = la finestra vera intera');
  await imp.scrivi({ finestreDiLavoro: { [V4]: 600_000 } });
  assert.equal(imp.finestraDiLavoroDelGiro(V4), 600_000, 'la scelta esplicita vince sempre');
  await imp.scrivi({ finestreDiLavoro: { [V4]: 'auto' } });
  assert.equal(imp.finestraDiLavoroPer(V4), null);
  assert.equal(imp.finestraDiLavoroDelGiro(V4), 400_000);
});

test('R31-AUTO-03 (v3578): la carta mostra l Automatica ridotta; un valore pari o sopra la finestra vera, o del motore locale, si ignora', () => {
  const d = descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'catalogo', scelta: null, prezzo: null, automatica: 400_000 });
  assert.equal(d.scelte[0].valore, 'auto');
  assert.equal(d.scelte[0].token, 400_000);
  assert.equal(d.scelte[0].soglia, 300_000);
  const senza = descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'catalogo', scelta: null, prezzo: null });
  assert.equal(senza.scelte[0].token, 1_000_000);
  const sopra = descriviFinestraDiLavoro({ finestra: 163_840, fonte: 'catalogo', scelta: null, prezzo: null, automatica: 400_000 });
  assert.equal(sopra.scelte[0].token, 163_840);
  const locale = descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'motore-locale', scelta: null, prezzo: null, automatica: 400_000 });
  assert.equal(locale.scelte[0].token, 1_000_000);
});
