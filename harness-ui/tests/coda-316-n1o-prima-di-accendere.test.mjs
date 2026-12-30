/*
 * Riga 316 — le prove che mancavano prima di accendere di serie i permessi in ritardo. Interruttore acceso, registro e disco veri; il nucleo
 * è finto e pilotato a mano, tranne in ACC-15, dove è quello vero con un modello finto. Nessun comando parte mai.
 * La regola sopra tutte: nessuna azione parte senza un sì valido. `consuma` è il cancello del nucleo: solo `consentito: true` esegue.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { avviaSessione } from '../src/agent-service.mjs';
import { azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture, registraRigaSync } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const unPo = async (volte = 30) => { for (let i = 0; i < volte; i += 1) await respiro(); };
const finche = async (fatto, che) => { for (let i = 0; i < 600; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const PC = { confermatoDa: { tipo: 'finestra-pc' } };
const TELEFONO = { confermatoDa: { tipo: 'dispositivo', dispositivoId: 'telefono-1' } };
const AVVISO = 'risposta-permesso';
const CHIUSA = 'APPROVAL_NOT_PENDING';

/** `disco.rotto`: la riga che fa partire un giro nuovo non si salva, e il giro non parte. */
function registroSu(casa, opzioni = {}) {
  const giri = [], disco = { rotto: false, rifiutate: 0 };
  const registro = createSessionRegistry({
    cartellaStore: casa.store, permessoTardivoAcceso: true,
    bloccateDelDispositivoFn: async () => [],
    registraRigaSyncFn: (riga, ...resto) => {
      const { tipo } = riga.record;
      if (disco.rotto && tipo && tipo !== 'coda') { disco.rifiutate += 1; throw Object.assign(new Error('disco di prova'), { code: 'ENOSPC' }); }
      return registraRigaSync(riga, ...resto);
    },
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); concludi(FINITO); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: casa.progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
    ...opzioni,
  });
  return { registro, giri, disco };
}
function vista(b, sessionId, casa) {
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e));
  const diTipo = (tipo) => eventi.filter((e) => e.type === tipo);
  const chiuse = (id) => diTipo('ApprovalResolved').filter((e) => e.requestId === id);
  return { ...b, casa, sessionId, eventi, diTipo, chiuse,
    aperte: () => [...new Set(diTipo('ApprovalRequested').map((e) => e.requestId))].filter((id) => chiuse(id).length === 0),
    rispondi: (id, si, resto = PC) => b.registro.rispondiApprovazione(sessionId, id, si, resto),
    coda: () => b.registro.statoCoda(sessionId).voci.map((v) => v.origine ?? v.testo) };
}
function chatNuova(t, opzioni = {}) {
  const casa = { store: cartellaDiProva('coda316acc-store-'), progetto: cartellaDiProva('coda316acc-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const b = registroSu(casa, opzioni);
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', permessi: 'On request' });
  return vista(b, sessionId, casa);
}
const finisci = async (s) => { s.giri.at(-1).concludi(); await s.registro.attendiAssestamento(s.sessionId); };
/** Il processo cade qui: un registro nuovo rilegge lo stesso disco. */
async function riavvia(s) {
  await attendiScritture({ cartellaStore: s.casa.store });
  const b = registroSu(s.casa);
  assert.equal((await b.registro.ripristina()).ripristinate, 1);
  return vista(b, s.sessionId, s.casa);
}
const testoDi = (letto) => (typeof letto === 'string' ? letto : letto?.testo ?? null);
const legge = (giro, traIPassi = true) => testoDi(giro.input.codaMessaggiFn({ traIPassi }));
/** Tutto ciò che il giro legge finché c'è qualcosa: fra i passi, poi all'ultimo sguardo. */
function leggeTutto(giro) {
  const letti = [];
  for (const traIPassi of [true, false]) for (let i = 0; i < 20; i += 1) { const testo = legge(giro, traIPassi); if (testo === null) break; letti.push(testo); }
  return letti;
}
async function chiedi(s, n = 1, giro = s.giri.at(-1)) {
  const domanda = { tipo: 'shell', toolCallId: `c${n}`, comando: `comando ${n}` };
  const azione = await azioneDellaCarta({ domanda, chiamata: { toolCallId: `c${n}`, nome: 'shell', argomenti: { command: `echo ${n}` } }, cartella: 'C:/progetto',
    modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => assert.fail('nessun percorso'), impronta: () => assert.fail('nessun file') });
  const d = { esito: undefined, azione };
  void giro.input.chiediApprovazioneFn(domanda, { azioneTardiva: azione }).then((esito) => { d.esito = esito; });
  await unPo(2);
  d.id = s.diTipo('ApprovalRequested').at(-1)?.requestId;
  return d;
}
async function scrive(s, d, testo) {
  s.registro.accodaMessaggio(s.sessionId, testo);
  await finche(() => d.esito !== undefined, 'il permesso è rimandato');
  assert.equal(d.esito.rimandata, true);
}
/** La carta resta aperta, e il giro ha letto il messaggio della persona. */
async function rimanda(s, n = 1) {
  const d = await chiedi(s, n);
  await scrive(s, d, `intanto ${n}`);
  assert.equal(legge(s.giri.at(-1)), `intanto ${n}`);
  return d;
}
const consuma = (giro, d, toolCallId = 'rifatta') => giro.input.permessoTardivo.consuma(d.azione, { toolCallId }).consentito;
const nessunoConsuma = (s, d) => assert.deepEqual(s.giri.map((giro) => consuma(giro, d)), s.giri.map(() => false), 'nessun giro può eseguire');

test('ACC-01 — il processo cade fra il messaggio salvato e la sua consegna: dopo il riavvio la carta è chiusa con un motivo, e il sì non vale', async (t) => {
  const s = chatNuova(t);
  const d = await chiedi(s);
  await scrive(s, d, 'intanto');
  const dopo = await riavvia(s);
  assert.equal((await dopo.rispondi(d.id, true)).code, CHIUSA);
  await unPo();
  assert.equal(dopo.giri.length, 0, 'niente parte');
  assert.deepEqual([dopo.aperte(), dopo.chiuse(d.id).map((e) => [e.approvato, e.motivo, e.tardiva])], [[], [[false, 'fermato', undefined]]]);
  assert.deepEqual(dopo.coda(), ['intanto'], 'il messaggio della persona resta');
});

test('ACC-01b — un secondo riavvio non chiude la carta due volte, e una già risposta resta com’era', async (t) => {
  const s = chatNuova(t);
  const risposta = await chiedi(s, 1);
  assert.equal((await s.rispondi(risposta.id, false)).ok, true);
  const d = await chiedi(s, 2);
  await scrive(s, d, 'intanto');
  const dopo = await riavvia(await riavvia(s));
  assert.deepEqual([dopo.chiuse(risposta.id).length, dopo.chiuse(d.id).length, dopo.aperte()], [1, 1, []]);
});

const CAMBI = {
  'i permessi più stretti': (s) => s.registro.aggiornaImpostazioni(s.sessionId, { permessi: 'Read only' }),
  'i permessi più larghi': (s) => s.registro.aggiornaImpostazioni(s.sessionId, { permessi: 'Full access' }),
  'dove girano i comandi': (s) => s.registro.doveGiranoIComandi(s.sessionId, 'wsl2'),
};
for (const [nome, cambia] of Object.entries(CAMBI)) {
  test(`ACC-02 — la carta è a schermo, cambiano ${nome}, poi la persona scrive: la carta decade a vista e il suo sì non vale`, async (t) => {
    const s = chatNuova(t);
    const prima = await rimanda(s, 1);
    const d = await chiedi(s, 2);
    assert.equal((await cambia(s)).ok, true);
    if (d.esito === undefined) await scrive(s, d, 'intanto');
    assert.equal((await s.rispondi(d.id, true)).code, CHIUSA);
    /* Prima si legge, poi si tenta: rifare la chiamata toglie apposta il suo avviso. */
    assert.equal(leggeTutto(s.giri[0]).filter((testo) => testo.includes('EXPIRED') && testo.includes('c2')).length, 1, 'il modello sa che non vale più');
    nessunoConsuma(s, d);
    nessunoConsuma(s, prima);
    assert.deepEqual([s.aperte(), s.chiuse(d.id).map((e) => [e.approvato, e.tardiva, e.motivo])], [[], [[false, undefined, 'fermato']]]); // «You said no» sarebbe falso
    /* Una carta nata dopo il cambio vive come sempre. */
    const nuova = await rimanda(s, 3);
    assert.deepEqual(await s.rispondi(nuova.id, true), { ok: true });
    assert.deepEqual([consuma(s.giri[0], nuova), consuma(s.giri[0], nuova)], [true, false]);
  });
}

for (const [nome, cambia] of Object.entries(CAMBI)) {
  for (const consegnato of [false, true]) {
    test(`ACC-02b — carta rimandata, cambiano ${nome} ${consegnato ? 'dopo' : 'prima'} della consegna del messaggio: non è mai un no della persona`, async (t) => {
      const s = chatNuova(t);
      const d = await chiedi(s);
      await scrive(s, d, 'intanto');
      if (consegnato) assert.equal(legge(s.giri[0]), 'intanto');
      assert.equal((await cambia(s)).ok, true);
      /* Non segnata dal messaggio: solo il motivo evita «You said no». Segnata: senza motivo la pagina dice «scaduta». */
      assert.deepEqual(s.chiuse(d.id).map((e) => [e.approvato, e.tardiva, e.motivo]), [[false, undefined, consegnato ? undefined : 'fermato']]);
      assert.equal((await s.rispondi(d.id, true)).code, CHIUSA);
      nessunoConsuma(s, d);
    });
  }
}

test('ACC-05b — undici carte rimandate senza che un messaggio sia mai letto: la più vecchia si chiude con un motivo', async (t) => {
  const s = chatNuova(t);
  const carte = [];
  for (let n = 1; n <= 11; n += 1) { const d = await chiedi(s, n); if (d.esito === undefined) await scrive(s, d, `intanto ${n}`); carte.push(d); }
  assert.deepEqual(s.chiuse(carte[0].id).map((e) => [e.approvato, e.motivo]), [[false, 'fermato']]);
  assert.deepEqual(s.aperte(), carte.slice(1).map((c) => c.id));
});

test('ACC-04 — carta scaduta che il modello non ha ancora letto, poi Stop: nel giro nuovo nessun avviso della vecchia azione', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  assert.equal((await CAMBI['i permessi più stretti'](s)).ok, true);
  assert.equal(s.chiuse(d.id).length, 1, 'premessa: la carta è scaduta');
  s.registro.ferma(s.sessionId);
  s.giri[0].concludi();
  await s.registro.attendiAssestamento(s.sessionId);
  s.registro.resume(s.sessionId, 'altro lavoro');
  await finche(() => s.giri.length === 2, 'il giro nuovo');
  assert.deepEqual(leggeTutto(s.giri[1]).filter((testo) => testo.includes('EXPIRED')), []);
  nessunoConsuma(s, d);
});

test('ACC-05 — undici carte: la più vecchia si chiude come scaduta, non come un no della persona', async (t) => {
  const s = chatNuova(t);
  const carte = [];
  for (let n = 1; n <= 11; n += 1) carte.push(await rimanda(s, n));
  const [prima, ...altre] = carte;
  assert.deepEqual(s.aperte(), altre.map((c) => c.id));
  /* La pagina dice «Richiesta di permesso scaduta» quando una carta superata si chiude senza `motivo` e senza `tardiva` (PERMESSO-05). */
  assert.deepEqual(s.chiuse(prima.id).map((e) => [e.approvato, e.motivo, e.tardiva]), [[false, undefined, undefined]]);
  assert.ok(s.diTipo('QueuedMessageDelivered').some((e) => e.carteAperte?.some((c) => c.requestId === prima.id)), 'la carta era segnata come superata');
  const letti = leggeTutto(s.giri[0]).join('\n');
  assert.match(letti, /EXPIRED/u);
  assert.doesNotMatch(letti, /NOT APPROVED/u);
  nessunoConsuma(s, prima);
});

test('ACC-06 — due sì a giro fermo e il giro non parte: tutte e due le carte si chiudono a vista, e niente resta in piedi', async (t) => {
  const s = chatNuova(t);
  const carte = [await rimanda(s, 1), await rimanda(s, 2)];
  await finisci(s);
  s.disco.rotto = true;
  assert.deepEqual(await Promise.all(carte.map((c) => s.rispondi(c.id, true))), [{ ok: true }, { ok: true }]);
  await finche(() => carte.every((c) => s.chiuse(c.id).length === 2), 'le due carte chiuse a vista');
  assert.ok(s.disco.rifiutate > 0, 'premessa: è il disco ad aver fermato il giro');
  for (const c of carte) assert.deepEqual(s.chiuse(c.id).map((e) => [e.approvato, e.tardiva]), [[true, true], [false, undefined]]);
  assert.deepEqual([s.giri.length, s.coda()], [1, []]);
  /* Si può rifare: il modello la richiede in un giro nuovo, e il sì nuovo vale una volta. */
  s.disco.rotto = false;
  s.registro.resume(s.sessionId, 'riprova');
  await finche(() => s.giri.length === 2, 'il giro nuovo');
  for (const c of carte) nessunoConsuma(s, c);
  const nuova = await rimanda(s, 1);
  assert.deepEqual(await s.rispondi(nuova.id, true), { ok: true });
  assert.deepEqual([consuma(s.giri[1], nuova), consuma(s.giri[1], nuova)], [true, false]);
});

test('ACC-07 — un no a giro fermo, poi il riavvio: il modello lo legge nel giro nuovo, una volta, e niente parte da sé', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  await finisci(s);
  assert.deepEqual(await s.rispondi(d.id, false), { ok: true });
  const dopo = await riavvia(s);
  await unPo();
  assert.deepEqual([dopo.giri.length, dopo.coda()], [0, [AVVISO]], 'il no resta, e non fa partire un giro');
  dopo.registro.resume(dopo.sessionId, 'vai avanti');
  await finche(() => dopo.giri.length === 1, 'il giro nuovo');
  assert.equal(leggeTutto(dopo.giri[0]).filter((testo) => testo.startsWith('NOT APPROVED.')).length, 1);
  assert.deepEqual(dopo.coda(), []);
  nessunoConsuma(dopo, d);
});

test('ACC-08 — una biforcazione non usa il sì dell’originale, e non risponde alla sua carta', async (t) => {
  const s = chatNuova(t);
  const approvata = await rimanda(s, 1);
  const aperta = await rimanda(s, 2);
  await finisci(s);
  const { sessionId } = s.registro.forka(s.sessionId);
  const copia = vista(s, sessionId, s.casa);
  if (s.giri.length === 1) s.registro.resume(sessionId, 'continua qui');
  await finche(() => s.giri.length === 2, 'il giro della copia');
  assert.equal((await copia.rispondi(aperta.id, true)).code, CHIUSA);
  assert.deepEqual(await s.rispondi(approvata.id, true), { ok: true });
  await finche(() => s.giri.length === 3, 'il giro dell’originale');
  assert.deepEqual([consuma(s.giri[1], approvata), consuma(s.giri[1], aperta)], [false, false], 'la copia chiede la sua carta');
  assert.deepEqual([consuma(s.giri[2], approvata), consuma(s.giri[2], approvata), consuma(s.giri[2], aperta)], [true, false, false]);
});

test('ACC-11 — la stessa lettura due volte nello stesso giro, con lo stesso id: un sì ne lascia passare una, la seconda richiede la carta', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  const altra = await rimanda(s, 2);
  assert.deepEqual(await s.rispondi(d.id, true), { ok: true });
  assert.equal(consuma(s.giri[0], d, 'stesso-id'), true);
  /* Una lettura non segna la partenza: il sì a un'altra carta non deve rimettere in piedi quello già usato. */
  assert.deepEqual(await s.rispondi(altra.id, true), { ok: true });
  assert.equal(consuma(s.giri[0], d, 'stesso-id'), false);
  assert.deepEqual([consuma(s.giri[0], altra, 'altro-id'), consuma(s.giri[0], altra, 'altro-id')], [true, false]);
});

for (const vivo of [true, false]) for (const primaLoStop of [true, false]) {
  test(`ACC-12 — Stop e sì nello stesso istante, ${vivo ? 'a giro vivo' : 'a giro fermo'}, prima ${primaLoStop ? 'lo Stop' : 'il sì'}: niente vale dopo lo Stop`, async (t) => {
    const s = chatNuova(t);
    const d = await rimanda(s);
    if (!vivo) await finisci(s);
    const gesti = [() => s.registro.ferma(s.sessionId), () => s.rispondi(d.id, true)];
    await Promise.all((primaLoStop ? gesti : gesti.reverse()).map((gesto) => gesto()));
    if (vivo) s.giri[0].concludi();
    await unPo();
    /* A giro fermo lo Stop non ha un giro da fermare: se il sì ne fa partire uno, è quello che la persona ha appena chiesto. */
    if (!vivo) return assert.ok(s.giri.filter((giro) => consuma(giro, d)).length <= 1, 'mai due volte');
    nessunoConsuma(s, d);
    assert.deepEqual([s.giri.length, s.aperte(), s.coda().includes(AVVISO)], [1, [], false]);
  });
}

for (const finisce of [false, true]) {
  test(`ACC-13 — «Invia ora» e sì nello stesso istante${finisce ? ', mentre il giro finisce' : ''}: un giro alla volta, e il sì vale al massimo una volta`, async (t) => {
    const s = chatNuova(t);
    const d = await rimanda(s);
    s.registro.accodaMessaggio(s.sessionId, 'questo subito');
    const { id } = s.registro.statoCoda(s.sessionId).voci.at(-1);
    const invio = s.registro.inviaDallaCoda(s.sessionId, id);
    const si = s.rispondi(d.id, true);
    if (finisce) s.giri[0].concludi();
    await Promise.all([invio, si]);
    if (finisce) await finche(() => s.giri.length > 1, 'il giro che legge');
    await unPo();
    assert.equal(s.giri.length, finisce ? 2 : 1, 'un giro solo');
    const letti = leggeTutto(s.giri.at(-1));
    assert.ok(letti.filter((testo) => testo.startsWith('APPROVED.')).length <= 1);
    assert.ok(s.giri.flatMap((giro) => [consuma(giro, d), consuma(giro, d)]).filter(Boolean).length <= 1, 'mai due volte');
    assert.deepEqual(s.coda(), [], 'niente resta indietro');
  });
}

test('ACC-15 — due `scrivi` su file diversi, due sì: partono tutti e due, una volta ciascuno', async (t) => {
  const store = cartellaDiProva('coda316acc-store-'), progetto = cartellaDiProva('coda316acc-progetto-');
  const scrivi = (id, percorso) => ({ id, type: 'function', function: { name: 'scrivi', arguments: JSON.stringify({ percorso, contenuto: `contenuto di ${percorso}` }) } });
  const passi = [[scrivi('c1', 'uno.txt')], [scrivi('c2', 'due.txt')], null, [scrivi('c3', 'uno.txt')], [scrivi('c4', 'due.txt')], null];
  const eventi = [];
  let passo = 0;
  const registro = createSessionRegistry({
    cartellaStore: store, modello: 'z-ai/glm-5.3-flash', chiave: 'k', permessoTardivoAcceso: true,
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }], guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    avviaSessioneFn: (input) => avviaSessione({ ...input, talosLavoraFn: async (o) => talosLavora({ ...o, giriMassimi: 12,
      ambienteComandiFn: () => ({ dove: 'windows', revisione: 0 }), eseguiComandoSandboxatoFn: async () => assert.fail('nessun comando'),
      fetchDiRete: async (_url, richiesta) => {
        let corpo = null;
        try { corpo = JSON.parse(richiesta?.body ?? 'null'); } catch { /* non è una richiesta del modello */ }
        const chiamate = corpo?.tools?.length ? passi[passo++] : null;
        const message = chiamate ? { role: 'assistant', content: null, tool_calls: chiamate } : { role: 'assistant', content: 'fatto' };
        const finish_reason = chiamate ? 'tool_calls' : 'stop';
        if (!corpo?.stream) return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message, finish_reason }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) };
        const delta = chiamate ? { role: 'assistant', tool_calls: chiamate.map((c, index) => ({ index, ...c })) } : message;
        return new Response(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\ndata: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
      } }) }),
  });
  const { sessionId } = registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', permessi: 'On request' });
  t.after(async () => { registro.ferma(sessionId); await registro.attendiAssestamento(sessionId); await attendiScritture({ cartellaStore: store }).catch(() => {}); for (const c of [store, progetto]) rimuoviCartellaDiProva(c); });
  registro.iscriviti(sessionId, (e) => eventi.push(e));
  const carte = () => [...new Set(eventi.filter((e) => e.type === 'ApprovalRequested').map((e) => e.requestId))];
  const finiti = () => eventi.filter((e) => e.type === 'RunFinished' || e.type === 'RunError').length;
  for (const n of [1, 2]) { await finche(() => carte().length >= n, `la carta ${n}`); registro.accodaMessaggio(sessionId, `intanto ${n}`); }
  await finche(() => finiti() === 1, 'la fine del primo giro');
  await registro.attendiAssestamento(sessionId);
  const ciSono = () => ['uno.txt', 'due.txt'].map((nome) => existsSync(join(progetto, nome)));
  assert.deepEqual(ciSono(), [false, false], 'senza un sì non si scrive niente');
  const risposte = await Promise.all(carte().map((id) => registro.rispondiApprovazione(sessionId, id, true, PC)));
  assert.deepEqual(risposte, [{ ok: true }, { ok: true }]);
  await finche(() => finiti() === 2 || carte().length > 2, 'la fine del secondo giro');
  assert.deepEqual([carte().length, ciSono()], [2, [true, true]], 'nessuna carta in più');
  for (const nome of ['uno.txt', 'due.txt']) assert.equal(readFileSync(join(progetto, nome), 'utf8').trim(), `contenuto di ${nome}`);
});

test('ACC-17 — sì dal telefono a giro fermo, primo invio rifiutato: il sì decade a vista; il sì dopo fa partire un giro chiesto dal telefono', async (t) => {
  const s = chatNuova(t);
  const una = await rimanda(s, 1), due = await rimanda(s, 2);
  await finisci(s);
  s.disco.rotto = true;
  assert.deepEqual(await s.rispondi(una.id, true, TELEFONO), { ok: true });
  await finche(() => s.chiuse(una.id).length === 2, 'la carta chiusa a vista');
  assert.deepEqual([s.giri.length, s.coda(), s.aperte()], [1, [], [due.id]], 'nessun giro resta da riprovare come se fosse del PC');
  s.disco.rotto = false;
  assert.deepEqual(await s.rispondi(due.id, true, TELEFONO), { ok: true });
  await finche(() => s.giri.length === 2, 'il giro del telefono');
  assert.equal(s.giri[1].input.percorsiBloccatiFn.attiva(), true, 'valgono le cartelle bloccate del telefono');
  assert.deepEqual([consuma(s.giri[1], una), consuma(s.giri[1], due), consuma(s.giri[1], due)], [false, true, false]);
});

for (const primaIlSi of [true, false]) {
  test(`ACC-18 — sì dal PC e no dal telefono insieme, prima ${primaIlSi ? 'il sì' : 'il no'}: vale il primo, l’altro riceve un errore chiaro`, async (t) => {
    const s = chatNuova(t);
    const d = await rimanda(s);
    const gesti = [() => s.rispondi(d.id, true, PC), () => s.rispondi(d.id, false, TELEFONO)];
    const [primo, secondo] = await Promise.all((primaIlSi ? gesti : gesti.reverse()).map((gesto) => gesto()));
    assert.deepEqual([primo, secondo.code], [{ ok: true }, CHIUSA]);
    assert.ok(secondo.erroreAvvio.length > 10);
    assert.deepEqual(s.chiuse(d.id).map((e) => e.approvato), [primaIlSi], 'una risposta sola a schermo');
    assert.deepEqual(leggeTutto(s.giri[0]).map((testo) => testo.split('.')[0]), [primaIlSi ? 'APPROVED' : 'NOT APPROVED']);
    assert.deepEqual([consuma(s.giri[0], d), consuma(s.giri[0], d)], [primaIlSi, false]);
  });
}
