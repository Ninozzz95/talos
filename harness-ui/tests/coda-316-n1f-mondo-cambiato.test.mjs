/*
 * Riga 316, lotto F1a: TALOS ha lavorato dopo la carta, e la persona non lo sa. Finché la nota non è scritta e vista, il suo sì tardivo si
 * rifiuta e la carta resta aperta. Registro e disco veri, nucleo finto pilotato a mano, interruttore acceso solo qui. Nessun comando parte.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { CARTE_RIMANDABILI, azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { creaRegistroPermessiTardivi } from '../src/kernel/permesso-tardivo.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture, registraRiga, registraRigaSync } from '../src/session-store.mjs';
import { OPERAZIONI_HTTP } from '../src/remoto/operazioni.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const FRASE = 'TALOS kept working after this request: files may have changed.';
const NOTA = 'talos.permesso-aperto';
const PC = { confermatoDa: { tipo: 'finestra-pc' } };
const VISTO = { ...PC, altroLavoroVisto: true };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };

/* ---------- il registro puro ---------- */

const G = { giro: 'g1', mondo: 5, daPersona: true };
const azioneCon = (percorsi) => ({ strumento: 'scrivi', cancello: 'scrivi', argomenti: { path: 'a.txt', content: 'ciao' }, cartella: 'C:/progetto', percorsi,
  modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} } });
const FORME = { ignoti: 'ignoti', 'nessun file': [], 'un file': [{ percorso: 'C:/progetto/a.txt', stato: 'assente' }] };
const rimandata = (percorsi, mondo = 5) => {
  const r = creaRegistroPermessiTardivi();
  assert.deepEqual(r.rimanda({ requestId: 'r1', azione: azioneCon(percorsi), mondo }), { esito: 'aperta', requestId: 'r1' });
  return r;
};

test('F1-R1a — mondo cambiato fra la carta e il sì: rifiutato per ogni carta rimandata, che resta aperta', () => {
  for (const [nome, percorsi] of Object.entries(FORME)) {
    for (const altroLavoroVisto of [undefined, false, 'true', 1, null, {}]) {
      const r = rimandata(percorsi);
      assert.deepEqual(r.rispondi('r1', true, { ...G, mondo: 6, altroLavoroVisto }), { esito: 'rifiutata', motivo: 'mondo-cambiato' }, `${nome} ${String(altroLavoroVisto)}`);
      assert.deepEqual(r.consuma(azioneCon(percorsi), { ...G, mondo: 6 }), { consentito: false, motivo: 'ancora-aperta', requestId: 'r1' }, nome);
      assert.equal(r.rispondi('r1', true, { ...G, mondo: 6, altroLavoroVisto: true }).esito, 'approvata', nome);
      assert.equal(r.consuma(azioneCon(percorsi), { ...G, mondo: 6 }).consentito, true, nome);
    }
  }
});

test('F1-R1b — visto il lavoro, il confronto riparte da lì: un cambio dopo il sì lo brucia ancora', () => {
  const r = rimandata('ignoti');
  assert.equal(r.rispondi('r1', true, { ...G, mondo: 6, altroLavoroVisto: true }).esito, 'approvata');
  assert.equal(r.consuma(azioneCon('ignoti'), { ...G, mondo: 7 }).motivo, 'mondo-cambiato');
});

test('F1-R1c — stesso mondo: il sì vale come prima, col campo o senza', () => {
  for (const altro of [{}, { altroLavoroVisto: true }]) assert.equal(rimandata('ignoti').rispondi('r1', true, { ...G, ...altro }).esito, 'approvata');
});

test('F1-R1d — una carta senza il suo mondo non si rimanda', () => {
  for (const mondo of [undefined, null, -1, 1.5, NaN, '5', 2 ** 53]) {
    const r = creaRegistroPermessiTardivi();
    assert.deepEqual(r.rimanda({ requestId: 'r1', azione: azioneCon('ignoti'), mondo }), { esito: 'rifiutata', motivo: 'mondo-non-valido' }, String(mondo));
    assert.deepEqual(r.elenco(), []);
  }
});

test('F1-R1e — un no passa sempre: mondo cambiato, ambito largo, nessun dato', () => {
  for (const resto of [undefined, {}, { ...G, mondo: 9 }, { ambito: 'strumento' }, { ambito: 'risposta', mondo: 9 }]) {
    assert.equal(rimandata('ignoti').rispondi('r1', false, resto).esito, 'negata', JSON.stringify(resto));
  }
});

test('F1-R1f — il sì largo si rifiuta prima di guardare il mondo, anche a chi ha visto', () => {
  const r = rimandata('ignoti');
  assert.equal(r.rispondi('r1', true, { ...G, mondo: 6, altroLavoroVisto: true, ambito: 'strumento' }).motivo, 'ambito-largo');
  assert.equal(r.elenco()[0].stato, 'aperta');
});

/* ---------- la sessione, con registro e disco veri ---------- */

const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const unPo = async (volte = 30) => { for (let i = 0; i < volte; i += 1) await respiro(); };
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
function chatNuova(t, opzioni = {}) {
  const store = cartellaDiProva('coda316f1-store-'), progetto = cartellaDiProva('coda316f1-progetto-');
  t.after(async () => { await attendiScritture({ cartellaStore: store }).catch(() => {}); rimuoviCartellaDiProva(store); rimuoviCartellaDiProva(progetto); });
  const giri = [], eventi = [];
  const registro = createSessionRegistry({
    cartellaStore: store, permessoTardivoAcceso: true,
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); concludi(FINITO); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true, modello: 'z-ai/glm-5.3-flash', chiave: 'k', ...opzioni,
  });
  const { sessionId } = registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro' });
  registro.iscriviti(sessionId, (e) => eventi.push(e));
  const chiuse = (id) => eventi.filter((e) => e.type === 'ApprovalResolved' && e.requestId === id);
  return { registro, giri, eventi, sessionId, chiuse,
    note: () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === NOTA).map((e) => e.value),
    aperte: () => [...new Set(eventi.filter((e) => e.type === 'ApprovalRequested').map((e) => e.requestId))].filter((id) => chiuse(id).length === 0),
    lavora: (giro = giri.at(-1)) => giro.input.permessoTardivo.mondoCambia(),
    rispondi: (id, si, resto = PC) => registro.rispondiApprovazione(sessionId, id, si, resto),
    coda: () => registro.statoCoda(sessionId).voci.map((v) => v.origine ?? v.testo),
    disco: async () => { await attendiScritture({ cartellaStore: store }); return readFileSync(join(store, `${sessionId}.jsonl`), 'utf8'); } };
}
const azioneVera = (n, domanda) => azioneDellaCarta({ domanda, chiamata: { toolCallId: domanda.toolCallId, nome: domanda.tipo, argomenti: domanda.tipo === 'shell' ? { command: `echo ${n}` } : { path: 'a.txt', content: String(n) } },
  cartella: 'C:/progetto', modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => 'C:/progetto/a.txt', impronta: () => ({ stato: 'assente' }) });
async function chiedi(s, { n = 1, interruttore = true, altro = {}, azione } = {}) {
  const domanda = { tipo: 'shell', toolCallId: `c${n}`, comando: `comando ${n}`, ...altro };
  const d = { esito: undefined, azione: azione ?? (interruttore ? await azioneVera(n, domanda) : undefined) };
  void s.giri.at(-1).input.chiediApprovazioneFn(domanda, interruttore ? { azioneTardiva: d.azione } : undefined).then((esito) => { d.esito = esito; });
  await unPo(2);
  d.id = s.eventi.filter((e) => e.type === 'ApprovalRequested').at(-1)?.requestId;
  return d;
}
async function lasciaAperta(s, d) {
  s.registro.accodaMessaggio(s.sessionId, 'intanto');
  await finche(() => d.esito !== undefined, 'il permesso è rimandato');
  assert.equal(d.esito.rimandata, true);
  s.giri.at(-1).input.codaMessaggiFn({ traIPassi: true });
}
const rimanda = async (s, opzioni) => { const d = await chiedi(s, opzioni); await lasciaAperta(s, d); return d; };
const consuma = (s, d) => s.giri.at(-1).input.permessoTardivo.consuma(d.azione);
const superato = (esito) => assert.deepEqual([esito.code, esito.reason, esito.erroreAvvio], ['APPROVAL_WORLD_CHANGED', 'permission-world-changed', FRASE]);

for (const [nome, altro] of [['un comando', {}], ['la scrittura di un file', { tipo: 'scrivi', percorso: 'a.txt' }]]) {
  test(`F1-S1 — ${nome}: TALOS ha lavorato dopo la carta, il sì senza la nota vista si rifiuta e la carta resta aperta`, async (t) => {
    const s = chatNuova(t);
    const d = await rimanda(s, { altro });
    assert.deepEqual(s.note(), [], 'nessun lavoro, nessuna nota');
    s.lavora();
    assert.deepEqual(s.note(), [{ requestId: d.id, altroLavoro: true }], 'la nota esce appena il mondo cambia');
    superato(s.rispondi(d.id, true));
    superato(s.rispondi(d.id, true, { ...PC, altroLavoroVisto: 'true' }));
    assert.deepEqual([s.aperte(), s.coda(), consuma(s, d).motivo], [[d.id], [], 'ancora-aperta']);
    assert.deepEqual(s.rispondi(d.id, true, VISTO), { ok: true });
    assert.equal(consuma(s, d).consentito, true);
    assert.equal(consuma(s, d).consentito, false, 'una volta sola');
  });
}

test('F1-S2 — la nota esce una volta per carta, e si rilegge dalla storia', async (t) => {
  const s = chatNuova(t);
  const uno = await rimanda(s);
  s.lavora(); s.lavora();
  const due = await rimanda(s, { n: 2 });
  assert.deepEqual(s.note().map((n) => n.requestId), [uno.id], 'la seconda carta è nata dopo quel lavoro');
  assert.deepEqual(s.rispondi(due.id, true), { ok: true }, 'la seconda non è superata');
  const tre = await rimanda(s, { n: 3 });
  s.lavora(); s.lavora();
  assert.deepEqual(s.note().map((n) => n.requestId), [uno.id, tre.id]);
  superato(s.rispondi(tre.id, true));
  const righe = (await s.disco()).split('\n').filter((r) => r.includes(NOTA)).map((r) => JSON.parse(r));
  assert.deepEqual(righe.map((r) => (r.evento ?? r).value), s.note(), 'salvata');
  const riletti = [];
  s.registro.iscriviti(s.sessionId, (e) => riletti.push(e));
  assert.deepEqual(riletti.filter((e) => e.name === NOTA).map((e) => e.value), s.note(), 'chi apre la chat dopo la vede');
});

test('F1-S3 — il disco rifiuta la nota: il sì resta rifiutato anche a chi dice di averla vista, finché la nota non è scritta', async (t) => {
  let rotto = true;
  const guasta = (riga) => rotto && riga.record?.name === NOTA;
  const s = chatNuova(t, { registraRigaSyncFn: (riga, ...r) => { if (guasta(riga)) throw Object.assign(new Error('disco pieno'), { code: 'ENOSPC' }); return registraRigaSync(riga, ...r); } });
  const d = await rimanda(s);
  s.lavora();
  assert.deepEqual(s.note(), [], 'una nota non scritta non si mostra');
  superato(s.rispondi(d.id, true, VISTO));
  rotto = false;
  superato(s.rispondi(d.id, true, VISTO));
  assert.deepEqual([s.note(), s.aperte()], [[{ requestId: d.id, altroLavoro: true }], [d.id]], 'scritta adesso: la persona la vede adesso');
  assert.deepEqual(s.rispondi(d.id, true, VISTO), { ok: true });
});

test('F1-S4 — il disco è occupato e poi rifiuta: la nota accodata non conta come scritta', async (t) => {
  let rotto = true;
  const nota = (riga) => rotto && riga.record?.name === NOTA;
  const s = chatNuova(t, {
    registraRigaSyncFn: (riga, ...r) => { if (nota(riga)) throw Object.assign(new Error('occupato'), { code: 'SESSION_STORE_BUSY' }); return registraRigaSync(riga, ...r); },
    registraRigaFn: (riga, ...r) => (nota(riga) ? Promise.reject(Object.assign(new Error('disco pieno'), { code: 'ENOSPC' })) : registraRiga(riga, ...r)),
  });
  const d = await rimanda(s);
  s.lavora();
  superato(s.rispondi(d.id, true, VISTO));
  await unPo(5);
  superato(s.rispondi(d.id, true, VISTO));
  await unPo(5);
  rotto = false;
  superato(s.rispondi(d.id, true, VISTO));
  assert.deepEqual(s.rispondi(d.id, true, VISTO), { ok: true });
});

test('F1-S5 — il lavoro partito mentre la carta fermava ancora il giro conta: la nota esce quando la carta si scioglie', async (t) => {
  const s = chatNuova(t);
  const d = await chiedi(s);
  s.lavora();
  assert.deepEqual(s.note(), [], 'una carta che ferma il giro non ha la nota');
  await lasciaAperta(s, d);
  assert.deepEqual(s.note(), [{ requestId: d.id, altroLavoro: true }]);
  superato(s.rispondi(d.id, true));
});

test('F1-S6 — un sì largo si rifiuta prima di toccare qualunque cosa, su una carta superata e no; il no largo chiude', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  const decisioni = () => JSON.stringify(s.registro.impostazioniCorrenti(s.sessionId));
  assert.match(decisioni(), /permessi/u, 'la fotografia dei permessi è vera');
  const prima = [decisioni(), s.eventi.length];
  for (const lavoro of [false, true]) {
    if (lavoro) { s.lavora(); prima[1] = s.eventi.length; }
    for (const ambito of ['strumento', 'cartella', 'percorso', 'comando', 'flusso', 'risposta', 'sessione']) {
      assert.equal(s.rispondi(d.id, true, { ...VISTO, ambito }).code, 'APPROVAL_ANSWER_FORBIDDEN', ambito);
      assert.deepEqual([[decisioni(), s.eventi.length], s.aperte(), s.coda()], [prima, [d.id], []], ambito);
    }
  }
  assert.equal((await chiedi(s, { n: 2 })).esito, undefined, 'la chiamata dopo chiede ancora: nessun consenso è rimasto');
  assert.deepEqual(s.rispondi(d.id, false, { ambito: 'strumento' }), { ok: true });
  assert.equal(s.chiuse(d.id)[0].approvato, false);
});

test('F1-S7 — un no passa sempre, anche dopo altro lavoro e con la nota mai scritta', async (t) => {
  for (const resto of [{}, PC, { ambito: 'risposta' }, { ambito: 'strumento' }, { automazioneModificata: 'a1' }, { obiettivoModificato: 'ob-12345678' }]) {
    const s = chatNuova(t, { registraRigaSyncFn: (riga, ...r) => { if (riga.record?.name === NOTA) throw Object.assign(new Error('disco pieno'), { code: 'ENOSPC' }); return registraRigaSync(riga, ...r); } });
    const d = await rimanda(s);
    s.lavora();
    assert.deepEqual(s.rispondi(d.id, false, resto), { ok: true }, JSON.stringify(resto));
    assert.deepEqual([s.aperte(), consuma(s, d).consentito], [[], false]);
  }
});

test('F1-S8 — obiettivo, Evolution e ogni carta che ferma il giro: né nota né rifiuto', async (t) => {
  for (const tipo of ['goal_create', 'goal_confirm', 'creazione.attiva', 'creazione.spegni', 'computer_use']) {
    assert.equal(CARTE_RIMANDABILI.includes(tipo), false, tipo);
    const s = chatNuova(t);
    const altra = await azioneVera(1, { tipo: 'shell', toolCallId: 'c1' });
    const d = await chiedi(s, { altro: { tipo }, azione: altra }); // anche se qualcuno passasse l'azione
    s.registro.accodaMessaggio(s.sessionId, 'intanto');
    s.lavora();
    await unPo(10);
    assert.deepEqual([d.esito, s.note()], [undefined, []], tipo);
    const esito = await s.rispondi(d.id, true);
    assert.notEqual(esito.code, 'APPROVAL_WORLD_CHANGED', tipo);
    assert.deepEqual([esito.ok, s.note()], [true, []], tipo);
  }
});

test('F1-S9 — interruttore spento a richiesta: nessuna nota, nessun rifiuto, e il campo non cambia niente', async (t) => {
  for (const resto of [{}, PC, VISTO]) {
    const s = chatNuova(t, { permessoTardivoAcceso: false });
    assert.equal(s.giri[0].input.permessoTardivo.acceso, false);
    const d = await chiedi(s, { interruttore: false });
    s.registro.accodaMessaggio(s.sessionId, 'intanto');
    await unPo(10);
    assert.equal(d.esito, undefined, 'il permesso ferma il giro come oggi');
    assert.equal((await s.rispondi(d.id, true, resto)).ok, true);
    await finche(() => d.esito !== undefined, 'il giro riparte');
    assert.deepEqual([d.esito?.approvato ?? d.esito, s.note(), 'tardiva' in s.chiuse(d.id)[0]], [true, [], false]);
  }
});

test('F1-S10 — un sì rifiutato a giro fermo non fa partire giri; quello di chi ha visto sì, e vale lì', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  s.lavora();
  s.giri[0].concludi();
  await s.registro.attendiAssestamento(s.sessionId);
  superato(s.rispondi(d.id, true));
  await unPo(5);
  assert.deepEqual([s.giri.length, s.aperte()], [1, [d.id]], 'nessun giro parte per un sì rifiutato');
  assert.deepEqual(s.rispondi(d.id, true, VISTO), { ok: true });
  await finche(() => s.giri.length === 2, 'il giro del sì parte');
  assert.equal(consuma(s, d).consentito, true);
});

test('F1-H1 — la rotta /approve: 409 con la carta aperta, `altroLavoroVisto` solo `true`, il no passa', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  s.lavora();
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: s.registro }));
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => { server.close(resolve); }));
  const approva = async (corpo) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/sessions/${s.sessionId}/approve`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: d.id, approvato: true, ...corpo }) });
    return [r.status, (await r.json()).error];
  };
  const [stato, errore] = await approva({});
  assert.deepEqual([stato, errore.code, errore.message, s.aperte()], [409, 'APPROVAL_WORLD_CHANGED', FRASE, [d.id]]);
  for (const altroLavoroVisto of [false, 'true', 1, null]) {
    const [no, perche] = await approva({ altroLavoroVisto });
    assert.deepEqual([no, perche.code, s.aperte()], [400, 'QUERY_INVALID', [d.id]], String(altroLavoroVisto));
  }
  const [largo, motivo] = await approva({ altroLavoroVisto: true, ambito: 'strumento' });
  assert.deepEqual([largo, motivo.code, s.aperte()], [403, 'APPROVAL_ANSWER_FORBIDDEN', [d.id]]);
  assert.equal((await approva({ altroLavoroVisto: true }))[0], 200);
  assert.equal(consuma(s, d).consentito, true);
  const altra = await rimanda(s, { n: 2 });
  s.lavora();
  assert.equal((await approva({ requestId: altra.id, approvato: false, altroLavoroVisto: true }))[0], 200);
  assert.deepEqual(s.aperte(), []);
});

test('F1-H2 — il comando remoto porta il campo alla stessa rotta, così com’è', () => {
  const corpo = { requestId: 'r1', approvato: true, altroLavoroVisto: true };
  const voce = OPERAZIONI_HTTP['session.approve'], args = { sessionId: 's1', corpo };
  assert.deepEqual([voce.corpo(args), voce.percorso(args)], [corpo, '/api/v1/sessions/s1/approve']);
});
