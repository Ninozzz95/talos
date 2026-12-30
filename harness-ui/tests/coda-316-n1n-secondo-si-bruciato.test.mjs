/*
 * Riga 316, lotto G: quando un'altra azione è partita dopo il sì, TALOS chiede di nuovo e la seconda carta lo dice con un segno suo,
 * `talos.permesso-aperto` con `richiestoDiNuovo: true`, dopo la carta, dal vivo e nella storia. Catena vera (sessione, servizio, nucleo) con
 * il modello finto: nessun comando parte mai, la shell è finta e segna soltanto ciò che avrebbe eseguito.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { avviaSessione } from '../src/agent-service.mjs';
import { creaPermessoNelNucleo } from '../src/kernel/permesso-tardivo-nel-nucleo.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture, registraRiga } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const finche = async (fatto, che) => { for (let i = 0; i < 1000; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
const chiama = (id, nome, argomenti = {}) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } });
const shell = (id, comando) => chiama(id, 'shell', { comando });
const PC = { tipo: 'finestra-pc' };

/** `rifiuta(record)`: il disco non prende quella riga. */
function catena(t, passi, { acceso = true, rifiuta = () => false } = {}) {
  const casa = { store: cartellaDiProva('coda316s5-store-'), progetto: cartellaDiProva('coda316s5-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const s = { casa, eventi: [], eseguiti: [], esiti: new Map(), rifiutate: 0 };
  let passo = 0;
  s.registro = createSessionRegistry({
    registraRigaFn: async (riga, ...resto) => {
      if (rifiuta(riga.record)) { s.rifiutate += 1; throw Object.assign(new Error('disco di prova'), { code: 'ENOSPC' }); }
      return registraRiga(riga, ...resto);
    },
    cartellaStore: casa.store, modello: 'z-ai/glm-5.3-flash', chiave: 'k', permessoTardivoAcceso: acceso,
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: casa.progetto, nome: 'progetto' }], guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    avviaSessioneFn: (input) => avviaSessione({ ...input, talosLavoraFn: (o) => talosLavora({ ...o, giriMassimi: 14,
      ambienteComandiFn: () => ({ dove: 'windows', revisione: 0 }),
      eseguiComandoSandboxatoFn: async (...a) => { s.eseguiti.push(/echo \w+/u.exec(JSON.stringify(a[0]?.comando ?? a[0]))?.[0]); return { codice: 0, testo: 'eseguito', enforcement: 'none' }; },
      fetchDiRete: async (_url, richiesta) => {
        let corpo = null;
        try { corpo = JSON.parse(richiesta?.body ?? 'null'); } catch { /* non è una richiesta del modello */ }
        const risposta = (chiamate) => {
          const message = chiamate?.length ? { role: 'assistant', content: null, tool_calls: chiamate } : { role: 'assistant', content: 'fatto' };
          const finish_reason = chiamate?.length ? 'tool_calls' : 'stop';
          if (!corpo?.stream) return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message, finish_reason }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) };
          const delta = chiamate?.length ? { role: 'assistant', tool_calls: chiamate.map((c, index) => ({ index, ...c })) } : message;
          return new Response(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\ndata: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
        };
        if (!corpo?.tools?.length) return risposta(null);
        for (const m of corpo.messages) if (m.role === 'tool') s.esiti.set(m.tool_call_id, m.content);
        const p = passi[passo++];
        return risposta(typeof p === 'function' ? await p(s) : p);
      } }) }),
  });
  s.sessionId = s.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', permessi: 'On request' }).sessionId;
  s.registro.iscriviti(s.sessionId, (e) => s.eventi.push(e));
  s.diTipo = (tipo) => s.eventi.filter((e) => e.type === tipo);
  s.carta = async (n) => { await finche(() => s.diTipo('ApprovalRequested').length >= n || s.diTipo('RunFinished').length || s.diTipo('RunError').length, `la carta ${n}`);
    assert.ok(s.diTipo('ApprovalRequested').length >= n, `nessuna carta ${n}: ${JSON.stringify(s.eventi).slice(-700)}`); return s.diTipo('ApprovalRequested')[n - 1].requestId; };
  s.rispondi = (id, si, altro = {}) => s.registro.rispondiApprovazione(s.sessionId, id, si, { confermatoDa: PC, ...altro });
  s.scrivi = (testo) => s.registro.accodaMessaggio(s.sessionId, testo);
  s.fine = () => s.registro.attendiAssestamento(s.sessionId);
  s.disco = async () => { await attendiScritture({ cartellaStore: casa.store }); return readFileSync(join(casa.store, `${s.sessionId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)); };
  return s;
}
const segni = (eventi) => eventi.filter((e) => e?.type === 'CUSTOM' && e.name === 'talos.permesso-aperto' && 'richiestoDiNuovo' in (e.value ?? {})).map((e) => e.value);

/** Due carte rimandate, due sì, il primo comando riparte e consuma il mondo: il secondo torna a chiedere. `poi` = i passi dopo. */
function dueSi(t, poi, opzioni) {
  const s = catena(t, [[shell('a1', 'echo uno')], [shell('b1', 'echo due')], async (x) => {
    const [una, due] = [await x.carta(1), await x.carta(2)];
    await x.rispondi(una, true); await x.rispondi(due, true);
    return [chiama('l1', 'elenca', { percorso: '.' })];
  }, [shell('a2', 'echo uno')], ...poi], opzioni);
  return s;
}
async function finoAllaTerza(s) {
  await s.carta(1); s.scrivi('intanto dimmi una cosa');
  await s.carta(2); s.scrivi('e un’altra');
  return s.carta(3);
}

test('G-S5-01 — la seconda carta porta il segno, dopo la carta, dal vivo e nella storia; il sì basta senza altra conferma', async (t) => {
  const s = dueSi(t, [[shell('b2', 'echo due')], null, null]);
  const terza = await finoAllaTerza(s);
  await finche(() => segni(s.eventi).length > 0, 'il segno');
  assert.deepEqual(segni(s.eventi), [{ requestId: terza, richiestoDiNuovo: true }], 'una volta, e solo su quella carta');
  const posto = (eventi, f) => eventi.findIndex(f);
  const dopoLaCarta = (eventi) => { const carta = posto(eventi, (e) => e?.type === 'ApprovalRequested' && e.requestId === terza); const segno = posto(eventi, (e) => e?.value?.richiestoDiNuovo === true); assert.ok(carta >= 0 && segno > carta, `carta ${carta}, segno ${segno}`); };
  dopoLaCarta(s.eventi);
  const riletti = [];
  s.registro.iscriviti(s.sessionId, (e) => riletti.push(e));
  assert.deepEqual(segni(riletti), [{ requestId: terza, richiestoDiNuovo: true }], 'chi apre la chat adesso lo vede');
  dopoLaCarta(riletti);
  assert.deepEqual(s.eseguiti, ['echo uno'], 'il secondo non è partito');
  await s.rispondi(terza, true);
  await s.fine();
  assert.deepEqual(s.eseguiti, ['echo uno', 'echo due']);
  const righe = (await s.disco()).map((r) => r.evento ?? r.event ?? r);
  assert.deepEqual(segni(righe), [{ requestId: terza, richiestoDiNuovo: true }], 'e resta nella storia');
  assert.equal(JSON.stringify(s.eventi).includes('azioneTardiva'), false);
});

test('G-S5-02 — la seconda carta rimandata a sua volta: il sì tardivo vale senza «altro lavoro visto»', async (t) => {
  let terza;
  const s = dueSi(t, [[shell('b2', 'echo due')], async (x) => {
    assert.notEqual((await x.rispondi(terza, true))?.ok, false, 'nessuna seconda conferma');
    return [chiama('l2', 'elenca', { percorso: '.' })];
  }, [shell('b3', 'echo due')], null, null]);
  terza = await finoAllaTerza(s);
  s.scrivi('aspetta');
  await s.fine();
  assert.deepEqual(s.eseguiti, ['echo uno', 'echo due']);
  assert.equal(s.diTipo('ApprovalRequested').length, 3, 'nessuna quarta carta');
  assert.equal(segni(s.eventi).length, 1);
});

test('G-S5-03 — AL CONTRARIO: prima carta, azione diversa e interruttore spento non portano il segno', async (t) => {
  const altra = dueSi(t, [[shell('b2', 'echo tre')], null, null]);
  const terza = await finoAllaTerza(altra);
  await altra.rispondi(terza, false);
  await altra.fine();
  assert.deepEqual(segni(altra.eventi), [], 'un comando diverso è una richiesta nuova');

  const spento = catena(t, [[shell('a1', 'echo uno')], [shell('b1', 'echo uno')], null, null], { acceso: false });
  for (const n of [1, 2]) await spento.rispondi(await spento.carta(n), true);
  await spento.fine();
  assert.deepEqual([spento.eseguiti, segni(spento.eventi)], [['echo uno', 'echo uno'], []]);
});

test('G-S5-04 — la storia riletta dopo un riavvio porta ancora il segno, una volta, dopo la sua carta', async (t) => {
  const s = dueSi(t, [[shell('b2', 'echo due')], null, null]);
  const terza = await finoAllaTerza(s);
  await s.rispondi(terza, false);
  await s.fine();
  await s.disco();
  const nuovo = createSessionRegistry({ cartellaStore: s.casa.store, modello: 'z-ai/glm-5.3-flash', chiave: 'k', permessoTardivoAcceso: true,
    avviaSessioneFn: () => assert.fail('nessun giro parte da solo'), cartelleProgetto: [{ id: '0', percorso: s.casa.progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true });
  assert.ok((await nuovo.ripristina()).ripristinate >= 1, 'premessa: la chat si riapre');
  const riletti = [];
  nuovo.iscriviti(s.sessionId, (e) => riletti.push(e));
  assert.deepEqual(segni(riletti), [{ requestId: terza, richiestoDiNuovo: true }]);
  const carta = riletti.findIndex((e) => e.type === 'ApprovalRequested' && e.requestId === terza);
  assert.ok(carta >= 0 && riletti.findIndex((e) => e.value?.richiestoDiNuovo === true) > carta, 'dopo la sua carta');
});

test('G-S5-05 — AL CONTRARIO: un sì bruciato perché il file è cambiato apre una carta nuova, senza segno', async (t) => {
  const scrivi = (id) => chiama(id, 'scrivi', { percorso: 'a.txt', contenuto: 'nuovo' });
  const s = catena(t, [[scrivi('a1')], async (x) => {
    assert.notEqual((await x.rispondi(await x.carta(1), true))?.ok, false);
    writeFileSync(join(x.casa.progetto, 'a.txt'), 'scritto da altri');
    return [chiama('l1', 'leggi', { percorso: 'a.txt' })]; // senza rileggerlo, il nucleo fermerebbe la scrittura prima della carta
  }, [scrivi('a2')], null, null]);
  await s.carta(1); s.scrivi('intanto dimmi una cosa');
  const seconda = await s.carta(2);
  await s.rispondi(seconda, false);
  await s.fine();
  assert.equal(readFileSync(join(s.casa.progetto, 'a.txt'), 'utf8'), 'scritto da altri', 'il sì di prima non vale più');
  assert.deepEqual(segni(s.eventi), [], 'il file è cambiato, non il mondo: è una richiesta nuova');
});

test('G-S5-06 — il disco rifiuta la riga del segno: la carta resta usabile, e nessun permesso viene dato da solo', async (t) => {
  for (const si of [true, false]) {
    const s = dueSi(t, [[shell('b2', 'echo due')], null, null], { rifiuta: (r) => r?.type === 'CUSTOM' && r.value?.richiestoDiNuovo === true });
    const terza = await finoAllaTerza(s);
    await finche(() => s.rifiutate > 0, 'il disco rifiuta il segno');
    for (let i = 0; i < 10; i += 1) await respiro();
    assert.deepEqual(s.eseguiti, ['echo uno'], 'senza la persona non parte niente');
    assert.deepEqual(s.diTipo('ApprovalResolved').filter((e) => e.requestId === terza), [], 'la carta è ancora aperta');
    assert.notEqual((await s.rispondi(terza, si))?.ok, false, 'e risponde alla persona');
    await s.fine();
    assert.deepEqual(s.eseguiti, si ? ['echo uno', 'echo due'] : ['echo uno']);
    const righe = (await s.disco()).map((r) => r.evento ?? r.event ?? r);
    assert.deepEqual([segni(righe).length, righe.filter((e) => e?.type === 'ApprovalRequested' && e.requestId === terza).length], [0, 1], 'premessa: manca solo il segno');
  }
});

test('G-S5-07 — il nucleo lo dice solo per «mondo cambiato»: per ogni altro motivo il campo non c’è', async () => {
  for (const [motivo, atteso] of [['mondo-cambiato', true], ['azione-cambiata'], ['fine-giro'], ['nessun-si'], ['giro-mancante'], ['consumata'], [undefined]]) {
    const chieste = [];
    const { ospite } = creaPermessoNelNucleo({
      permessoTardivo: { acceso: true, consuma: () => ({ consentito: false, motivo }), mondoCambia() {} },
      chiamata: () => ({ di: chieste, id: 'c1', nome: 'shell', argomenti: { comando: 'echo uno' } }), contesto: () => ({ nessunoDavanti: false, sessioneFiglia: false, dentroUnoScript: false }),
      stato: () => ({ cartella: 'C:/progetto', modalita: 'normale', livello: 'su-richiesta' }), ambiente: () => ({ dove: 'windows' }),
      casaLinux: () => false, strumentoDiFuori: () => null, percorsoAssoluto: (p) => p, improntaDelFile: () => null, posizione: () => null,
    });
    assert.equal(await ospite(async (...a) => { chieste.push(a); return false; })({ tipo: 'shell', toolCallId: 'c1', comando: 'echo uno' }), false);
    assert.ok(chieste[0][1]?.azioneTardiva, 'premessa: la carta si può rimandare');
    assert.deepEqual(['richiestoDiNuovo' in chieste[0][1], chieste[0][1].richiestoDiNuovo], [atteso === true, atteso], String(motivo));
  }
});
