/*
 * Riga 316, lotto G: un sì dato a giro vivo con la coda in pausa si legge in quel giro, o nel giro dopo se arriva a sguardi finiti. Prima
 * spariva senza dirlo. Stop, errori, permessi cambiati e file cambiati lo chiudono come sempre. ⛔ I messaggi in pausa della persona non
 * partono mai da soli. Registro e disco veri, nucleo finto pilotato a mano: nessun comando parte mai.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture, registraRiga, registraRigaSync } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const unPo = async (volte = 30) => { for (let i = 0; i < volte; i += 1) await respiro(); };
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const PC = { confermatoDa: { tipo: 'finestra-pc' } };
const AVVISO = 'risposta-permesso';
const FERMI = ['due', 'tre'];

function chatNuova(t) {
  const casa = { store: cartellaDiProva('coda316gs-store-'), progetto: cartellaDiProva('coda316gs-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const giri = [], eventi = [];
  const disco = { pieno: false }; // a disco pieno le righe della coda si accodano (sincrona occupata) e poi non atterrano
  const rifiuta = (record, code) => { if (disco.pieno && record?.tipo === 'coda') throw Object.assign(new Error('disco di prova'), { code }); };
  const registro = createSessionRegistry({
    cartellaStore: casa.store,
    registraRigaFn: async (riga, ...resto) => { rifiuta(riga.record, 'ENOSPC'); return registraRiga(riga, ...resto); },
    registraRigaSyncFn: (riga, ...resto) => { rifiuta(riga.record, 'SESSION_STORE_BUSY'); return registraRigaSync(riga, ...resto); },
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); concludi(FINITO); },
        cade: () => { input.onEvento({ type: 'RunError', message: 'rete caduta', code: 'MODEL_ERROR' }); concludi({ ok: false, motivo: 'rete caduta' }); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: casa.progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
  });
  const { sessionId } = registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro' });
  registro.iscriviti(sessionId, (e) => eventi.push(e));
  return { registro, giri, eventi, sessionId,
    /** Come nasce davvero la pausa a giro vivo con le carte aperte: il disco non prende i messaggi accodati, e TALOS li ferma a vista. */
    accodaSenzaDisco: async (testi) => {
      disco.pieno = true;
      for (const testo of testi) registro.accodaMessaggio(sessionId, testo);
      await finche(() => registro.statoCoda(sessionId).inPausa, 'la coda va in pausa');
      await unPo(2);
      disco.pieno = false;
    },
    rispondi: (d, si) => registro.rispondiApprovazione(sessionId, d.id, si, PC),
    coda: () => { const c = registro.statoCoda(sessionId); return [c.inPausa, c.voci.map((v) => v.origine ?? v.testo)]; },
    manda: (testo) => registro.inviaDallaCoda(sessionId, registro.statoCoda(sessionId).voci.find((v) => v.testo === testo).id),
    legge: (traIPassi = true) => { const letto = giri.at(-1).input.codaMessaggiFn({ traIPassi }) ?? null; return letto?.testo ?? letto; },
    consuma: (d, giro = giri.at(-1)) => giro.input.permessoTardivo.consuma(d.azione).consentito,
    assestata: () => registro.attendiAssestamento(sessionId) };
}
async function rimanda(s, n) {
  const domanda = { tipo: 'shell', toolCallId: `c${n}`, comando: `echo ${n}` };
  const azione = await azioneDellaCarta({ domanda, chiamata: { toolCallId: `c${n}`, nome: 'shell', argomenti: { command: `echo ${n}` } }, cartella: 'C:/progetto',
    modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => assert.fail('nessun percorso'), impronta: () => assert.fail('nessun file') });
  let esito;
  void s.giri.at(-1).input.chiediApprovazioneFn(domanda, { azioneTardiva: azione }).then((e) => { esito = e; });
  await unPo(2);
  s.registro.accodaMessaggio(s.sessionId, `intanto ${n}`);
  await finche(() => esito !== undefined, 'il permesso è rimandato');
  assert.equal(esito.rimandata, true);
  assert.equal(s.legge(), `intanto ${n}`);
  return { id: esito.requestId, azione };
}
/** Due carte rimandate, i messaggi fermi per il disco, il giro cade e la persona manda solo «uno»: giro vivo, «due» e «tre» in pausa, carte aperte. */
async function giroVivoInPausa(t) {
  const s = chatNuova(t);
  const carte = [await rimanda(s, 1), await rimanda(s, 2)];
  await s.accodaSenzaDisco(['uno', ...FERMI]);
  s.giri[0].cade();
  await s.assestata();
  assert.deepEqual(s.coda(), [true, ['uno', ...FERMI]], 'premessa: la coda è in pausa e il giro è caduto');
  assert.equal((await s.manda('uno')).ok, true);
  await finche(() => s.giri.length === 2, 'parte il giro di «uno»');
  assert.deepEqual([s.coda(), s.legge()], [[true, FERMI], null], 'premessa: giro vivo, il resto in pausa');
  return { s, carte };
}
/** ⛔ I messaggi in pausa sono ancora lì, e nessun giro in più è partito. */
async function restanoFermi(s, giri) {
  await unPo();
  assert.deepEqual([s.giri.length, s.coda()], [giri, [true, FERMI]], 'i messaggi in pausa non partono mai da soli');
}

test('G-N1-01 — il sì a giro vivo si legge in quel giro, vale una volta, e gli altri messaggi restano in pausa', async (t) => {
  const { s, carte: [una] } = await giroVivoInPausa(t);
  assert.deepEqual(await s.rispondi(una, true), { ok: true });
  assert.deepEqual(s.coda(), [true, [...FERMI, AVVISO]]);
  assert.match(s.legge() ?? 'niente', /^APPROVED\./u);
  assert.deepEqual([s.consuma(una), s.consuma(una), s.legge(), s.legge(false)], [true, false, null, null]);
  s.giri[1].concludi();
  await s.assestata();
  await restanoFermi(s, 2);
});

test('G-N1-02 — il sì arrivato dopo l’ultimo sguardo passa al giro dopo: parte quello, mai il primo messaggio in pausa', async (t) => {
  const { s, carte: [una] } = await giroVivoInPausa(t);
  assert.deepEqual(await s.rispondi(una, true), { ok: true });
  s.giri[1].concludi();
  await s.assestata();
  await finche(() => s.giri.length === 3, 'il giro che legge il sì');
  assert.match(JSON.stringify(s.giri[2].input.task), /APPROVED\./u);
  assert.deepEqual([s.coda(), s.consuma(una, s.giri[1]), s.consuma(una), s.consuma(una)], [[true, FERMI], false, true, false]);
  s.giri[2].concludi();
  await s.assestata();
  await restanoFermi(s, 3);
});

test('G-N1-03 — due sì insieme: a giro vivo si leggono tutti e due lì; dopo l’ultimo sguardo tutti e due nel giro nuovo', async (t) => {
  const { s, carte: [una, due] } = await giroVivoInPausa(t);
  await Promise.all([s.rispondi(una, true), s.rispondi(due, true)]);
  assert.deepEqual([s.legge()?.slice(0, 9), s.legge(false)?.slice(0, 9), s.legge()], ['APPROVED.', 'APPROVED.', null]);
  assert.deepEqual([s.consuma(una), s.consuma(due)], [true, true]);

  const tardi = await giroVivoInPausa(t);
  await Promise.all(tardi.carte.map((d) => tardi.s.rispondi(d, true)));
  tardi.s.giri[1].concludi();
  await tardi.s.assestata();
  await finche(() => tardi.s.giri.length === 3, 'un giro nuovo');
  assert.deepEqual([tardi.s.legge()?.slice(0, 9), tardi.s.legge()], ['APPROVED.', null], 'il secondo si legge nello stesso giro');
  assert.deepEqual(tardi.carte.map((d) => tardi.s.consuma(d)), [true, true]);
  tardi.s.giri[2].concludi();
  await tardi.s.assestata();
  await restanoFermi(tardi.s, 3);
});

test('G-N1-08 — la pausa nasce nello stesso giro delle carte: passa il sì, i messaggi della persona no, né lì né dopo', async (t) => {
  const s = chatNuova(t);
  const [una, due] = [await rimanda(s, 1), await rimanda(s, 2)];
  await s.accodaSenzaDisco(FERMI);
  assert.deepEqual([s.giri.length, s.coda(), s.legge(), s.legge(false)], [1, [true, FERMI], null, null], 'premessa: giro vivo, tutto in pausa');
  await s.rispondi(una, true);
  assert.deepEqual([s.legge()?.slice(0, 9), s.legge(), s.legge(false), s.consuma(una)], ['APPROVED.', null, null, true]);
  await s.rispondi(due, true); // dopo l'ultimo sguardo
  s.giri[0].concludi();
  await s.assestata();
  await finche(() => s.giri.length === 2, 'il giro che legge il sì');
  assert.match(JSON.stringify(s.giri[1].input.task), /APPROVED\./u);
  assert.deepEqual([s.legge(), s.legge(false), s.consuma(due)], [null, null, true]);
  s.giri[1].concludi();
  await s.assestata();
  await restanoFermi(s, 2);
});

test('G-N1-04 — un sì passa di giro una volta sola: mai letto neanche nel secondo, decade', async (t) => {
  const { s, carte } = await giroVivoInPausa(t);
  await Promise.all(carte.map((d) => s.rispondi(d, true)));
  s.giri[1].concludi();
  await s.assestata();
  await finche(() => s.giri.length === 3, 'un giro nuovo');
  s.giri[2].concludi();
  await s.assestata();
  await restanoFermi(s, 3);
  assert.equal((await s.manda('due')).ok, true);
  await finche(() => s.giri.length === 4, 'il giro della persona');
  assert.deepEqual([s.legge(), ...carte.map((d) => s.consuma(d))], [null, false, false]);
});

test('G-N1-05 — AL CONTRARIO: Stop, errore e permessi cambiati chiudono il sì, e niente parte', async (t) => {
  for (const [che, succede] of [
    ['Stop', async (s) => { s.registro.ferma(s.sessionId); s.giri[1].cade(); }],
    ['errore', async (s) => { s.giri[1].cade(); }],
    ['permessi', async (s) => { await s.registro.aggiornaImpostazioni(s.sessionId, { permessi: 'Read only' }); assert.match(s.legge(), /^EXPIRED\./u); s.giri[1].concludi(); }],
  ]) {
    const { s, carte: [una] } = await giroVivoInPausa(t);
    assert.deepEqual(await s.rispondi(una, true), { ok: true }, che);
    await succede(s);
    await s.assestata();
    await restanoFermi(s, 2);
    assert.equal((await s.manda('due')).ok, true, che);
    await finche(() => s.giri.length === 3, `il giro della persona dopo: ${che}`);
    assert.deepEqual([s.consuma(una), s.legge()], [false, null], che);
  }
});

test('G-N1-06 — AL CONTRARIO: i file cambiano fra il sì e la chiamata rifatta, in questo giro o nel successivo: il sì non vale', async (t) => {
  for (const nelGiroDopo of [false, true]) {
    const { s, carte: [una] } = await giroVivoInPausa(t);
    await s.rispondi(una, true);
    if (nelGiroDopo) { s.giri[1].concludi(); await s.assestata(); await finche(() => s.giri.length === 3, 'il giro del sì'); }
    s.giri.at(-1).input.permessoTardivo.mondoCambia();
    assert.equal(s.consuma(una), false, `nel giro dopo: ${nelGiroDopo}`);
  }
});

test('G-N1-07 — AL CONTRARIO: un no in pausa si legge nel giro, e non fa partire niente', async (t) => {
  const { s, carte: [una] } = await giroVivoInPausa(t);
  assert.deepEqual(await s.rispondi(una, false), { ok: true });
  const letto = s.legge();
  assert.equal(typeof letto, 'string', 'il no si legge');
  assert.doesNotMatch(letto, /^APPROVED/u);
  s.giri[1].concludi();
  await s.assestata();
  await restanoFermi(s, 2);
});
