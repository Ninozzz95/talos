/*
 * Riga 316, N1e lotto F2c (25/12/2026) — un permesso lasciato aperto sa anche del lavoro che non fa il modello: le azioni git della persona
 * (dalla finestra o dal telefono: la stessa rotta) e i comandi in sottofondo ancora vivi quando la carta si rimanda.
 * Rotta HTTP e registro veri; git vero solo in cartelle temporanee di questa prova; nessun comando del modello parte.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { creaServizioGit } from '../src/git-service.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { OPERAZIONI_HTTP } from '../src/remoto/operazioni.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { creaPermessiTardivi } from '../src/session-registry-permesso-tardivo.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const PC = { confermatoDa: { tipo: 'finestra-pc' } };
const VISTO = { ...PC, altroLavoroVisto: true };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const NOTA = 'talos.permesso-aperto';
/** Le azioni del pannello Git: contano quelle che possono muovere file, indice, ramo o commit su cui si lavora. */
const CONTANO = ['stage', 'unstage', 'commit', 'discard', 'commit-staged', 'amend', 'undo-commit', 'switch', 'branch-create', 'branch-rename', 'stash', 'stash-pop', 'hunk', 'pull', 'init'];
const NON_CONTANO = ['branch-delete', 'stash-drop', 'commit-message', 'security-deep', 'security-override', 'fetch', 'fetch-stop', 'push'];

const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const shell = (toolCallId, command) => ({ tipo: 'shell', toolCallId, comando: command });
const azioneDi = (domanda) => azioneDellaCarta({ domanda, chiamata: { toolCallId: domanda.toolCallId, nome: 'shell', argomenti: { command: domanda.comando } },
  cartella: 'C:/progetto', modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => assert.fail('nessun percorso'), impronta: () => assert.fail('nessun file') });

/** Il registro vero col fornitore finto. `chat(cartellaId)` apre una conversazione. */
function banco(t, cartelle, { acceso = true } = {}) {
  const store = cartellaDiProva('coda316f2c-store-');
  t.after(async () => { await attendiScritture({ cartellaStore: store }).catch(() => {}); rimuoviCartellaDiProva(store); });
  let inArrivo = null;
  const registro = createSessionRegistry({
    cartellaStore: store, permessoTardivoAcceso: acceso,
    avviaSessioneFn: (input) => {
      const fine = new Promise((concludi) => { inArrivo.push({ input, concludi: () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); concludi(FINITO); } }); });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r', input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (tutte, { cartellaId, consegna }) => ({ cartella: tutte.find((c) => c.id === cartellaId).percorso, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: cartelle.map((percorso, i) => ({ id: String(i), percorso, nome: `progetto ${i}` })),
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true, modello: 'z-ai/glm-5.3-flash', chiave: 'k',
  });
  const chat = (cartellaId = '0') => {
    const giri = [], eventi = [];
    inArrivo = giri;
    const { sessionId } = registro.avviaLibero({ cartellaId, consegna: 'fai il lavoro', permessi: 'On request' });
    registro.iscriviti(sessionId, (e) => eventi.push(e));
    const input = () => giri.at(-1).input;
    return { sessionId, giri, eventi, input,
      note: () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === NOTA).map((e) => e.value.requestId),
      rispondi: (id, resto = PC) => { inArrivo = giri; return registro.rispondiApprovazione(sessionId, id, true, resto); },
      consuma: async (domanda) => input().permessoTardivo.consuma(await azioneDi(domanda), { toolCallId: domanda.toolCallId }),
      /** Un comando vivo del registro; `inSfondo` è l'esito che il giro riceve quando il comando passa in sottofondo. */
      comando: (toolCallId, { inSfondo, giro = input() } = {}) => {
        giro.onEvento({ type: 'ToolCallStart', toolCallId, toolCallName: 'shell' });
        const esce = giro.registraComandoFermabile({ toolCallId, ferma: () => {} });
        if (inSfondo) giro.onEvento({ type: 'ToolCallResult', toolCallId, content: 'in sottofondo', inSfondo: true });
        return esce;
      },
      rimanda: async (domanda = shell('call_1', 'echo uno')) => {
        const azioneTardiva = await azioneDi(domanda);
        let esito;
        void input().chiediApprovazioneFn(domanda, { azioneTardiva }).then((e) => { esito = e; });
        for (let i = 0; i < 2; i += 1) await respiro();
        registro.accodaMessaggio(sessionId, 'intanto');
        await finche(() => esito !== undefined, 'il permesso è rimandato');
        assert.equal(esito.rimandata, true);
        input().codaMessaggiFn({ traIPassi: true });
        return eventi.filter((e) => e.type === 'ApprovalRequested').at(-1).requestId;
      } };
  };
  return { registro, chat };
}

/** La rotta vera. `posta(sessionId, azione, corpo)` torna `[stato, codice]`. */
async function servi(t, sessionRegistry, gitService) {
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry, gitService }));
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(0, '127.0.0.1', ok); });
  t.after(() => new Promise((ok) => { server.close(ok); }));
  const alPercorso = async (percorso, corpo = {}) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${percorso}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
    return [r.status, (await r.json()).error?.code ?? null];
  };
  return { alPercorso, posta: (sessionId, azione, corpo) => alPercorso(`/api/v1/sessions/${sessionId}/git/${azione}`, corpo) };
}
/** Un servizio git finto: ogni porta chiama `quando()` e poi risponde. Il diff per il modello si rifiuta: nessuna chiamata a un fornitore. */
const gitFinto = (quando) => new Proxy({}, { get: (_o, nome) => (nome === 'then' ? undefined : async () => {
  await quando(String(nome));
  return nome === 'diffPerMessaggio' ? { erroreAvvio: 'Nothing to describe', code: 'GIT_NOTHING_TO_COMMIT' } : { fatto: true };
}) });
function repo(t) {
  const base = mkdtempSync(join(tmpdir(), 'talos-f2c-git-'));
  t.after(() => rimuoviCartellaDiProva(base));
  const g = (...args) => execFileSync('git', args, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q');
  g('config', 'user.email', 'prova@example.invalid');
  g('config', 'user.name', 'Prova');
  writeFileSync(join(base, 'a.txt'), 'uno\n');
  g('add', 'a.txt');
  g('commit', '-q', '-m', 'primo');
  writeFileSync(join(base, 'a.txt'), 'due\n');
  return { base, g };
}
const finte = (quante) => Array.from({ length: quante }, (_, i) => (process.platform === 'win32' ? `C:\\finta\\p${i}x` : `/finta/p${i}x`));

/* ---------- 1. le azioni git della persona ---------- */

test('F2c-01 — ogni azione della rotta git è in una delle due liste, e nessuna in più', () => {
  const rotta = readFileSync(fileURLToPath(new URL('../src/http-app.mjs', import.meta.url)), 'utf8').match(/if \(method === 'POST' && [^\n]*\\\/git\\\/\((stage\|[a-z|-]+)\)\$/)?.[1];
  assert.ok(rotta, 'la rotta c’è');
  assert.deepEqual(rotta.split('|').sort(), [...CONTANO, ...NON_CONTANO].sort());
});

test('F2c-02 — dalla rotta: la nota esce PRIMA dell’azione, solo per le azioni che contano; un sì che arriva mentre lavora si rifiuta', async (t) => {
  const tutte = [...CONTANO, ...NON_CONTANO];
  const { registro, chat } = banco(t, finte(tutte.length));
  let ora = null;
  const rotta = await servi(t, registro, gitFinto(async () => { ora.durante.push([ora.una.note(), ora.siSubito ? (await ora.una.rispondi(ora.id)).code ?? 'ok' : null]); }));
  for (const [i, azione] of tutte.entries()) {
    const una = chat(String(i));
    const id = await una.rimanda();
    ora = { una, id, durante: [], siSubito: i < CONTANO.length };
    await rotta.posta(una.sessionId, azione);
    if (i < CONTANO.length) {
      assert.deepEqual(ora.durante, [[[id], 'APPROVAL_WORLD_CHANGED']], `${azione}: la nota c’è già quando l’azione comincia`);
      assert.deepEqual(await una.rispondi(id, VISTO), { ok: true }, azione);
    } else {
      assert.deepEqual([ora.durante.flatMap(([note]) => note), una.note()], [[], []], `${azione}: nessuna nota`);
      assert.deepEqual(await una.rispondi(id), { ok: true }, azione);
    }
    if (azione !== 'security-override' && azione !== 'security-deep' && azione !== 'commit-message') assert.equal(ora.durante.length, 1, `${azione}: l’azione è arrivata al servizio`);
  }
});

test('F2c-03 — git vero: prepara, scarta, e il ramo cambiato lasciano la nota e fanno il loro lavoro; eliminare un altro ramo no', async (t) => {
  for (const [azione, corpo, fatto, conta] of [
    ['stage', { percorsi: ['a.txt'] }, (r) => r.g('diff', '--cached', '--name-only').trim() === 'a.txt', true],
    ['discard', { percorsi: ['a.txt'] }, (r) => readFileSync(join(r.base, 'a.txt'), 'utf8').trim() === 'uno', true],
    ['branch-create', { ramo: 'nuovo' }, (r) => r.g('branch', '--show-current').trim() === 'nuovo', true],
    ['branch-delete', { ramo: 'vecchio' }, (r) => r.g('branch', '--list', 'vecchio').trim() === '', false],
  ]) {
    const r = repo(t);
    r.g('branch', 'vecchio');
    const { registro, chat } = banco(t, [r.base]);
    const rotta = await servi(t, registro, creaServizioGit({ cartellaDiSessione: (id) => registro.cartellaDi(id) }));
    const una = chat();
    const id = await una.rimanda();
    assert.deepEqual(await rotta.posta(una.sessionId, azione, corpo), [200, null], azione);
    assert.ok(fatto(r), `${azione}: git l’ha fatto`);
    assert.deepEqual(una.note(), conta ? [id] : [], azione);
  }
});

test('F2c-04 — un corpo malformato non segna niente; un registro senza la funzione nuova non ferma la rotta', async (t) => {
  const { registro, chat } = banco(t, finte(1));
  let arrivate = 0;
  const git = gitFinto(async () => { arrivate += 1; });
  const rotta = await servi(t, registro, git);
  const una = chat();
  const id = await una.rimanda();
  for (const corpo of [{ altro: 1 }, { percorsi: ['a.txt'], messaggio: 'x' }, []]) assert.deepEqual(await rotta.posta(una.sessionId, 'stage', corpo), [400, 'QUERY_INVALID']);
  assert.deepEqual([una.note(), arrivate], [[], 0]);
  assert.deepEqual(await rotta.posta('una-che-non-esiste', 'stage', { percorsi: ['a.txt'] }), [200, null], 'una sessione ignota non fa cadere l’avviso');
  assert.deepEqual(una.note(), []);
  assert.deepEqual(await una.rispondi(id), { ok: true });
  for (const vecchio of [{ cartellaDi: () => null }, null]) {
    const senza = await servi(t, vecchio, git);
    assert.deepEqual(await senza.posta('s1', 'discard', { percorsi: ['a.txt'] }), [200, null]);
  }
});

test('F2c-05 — dal telefono: ogni comando git che scrive passa dalla stessa rotta, e la nota esce', async (t) => {
  const { registro, chat } = banco(t, finte(CONTANO.length));
  const rotta = await servi(t, registro, gitFinto(async () => {}));
  const scritture = Object.entries(OPERAZIONI_HTTP).filter(([op, v]) => op.startsWith('session.git.') && v.metodo === 'POST');
  assert.ok(scritture.length >= 15, `comandi letti: ${scritture.length}`);
  for (const [op, voce] of scritture) {
    const azione = op.slice('session.git.'.length);
    assert.ok([...CONTANO, ...NON_CONTANO].includes(azione), op);
    const cartella = CONTANO.indexOf(azione);
    if (cartella < 0) continue;
    const una = chat(String(cartella));
    const id = await una.rimanda();
    await rotta.alPercorso(voce.percorso({ sessionId: una.sessionId }));
    assert.deepEqual(una.note(), [id], op);
  }
});

test('F2c-06 — a interruttore spento le azioni git non lasciano niente nella chat', async (t) => {
  const { registro, chat } = banco(t, finte(1), { acceso: false });
  let arrivate = 0;
  const rotta = await servi(t, registro, gitFinto(async () => { arrivate += 1; }));
  const una = chat();
  await una.rimanda(); // la carta si forza a mano: a interruttore spento il nucleo non la rimanda mai
  const prima = una.eventi.length;
  for (const azione of CONTANO) assert.deepEqual(await rotta.posta(una.sessionId, azione), [200, null], azione);
  assert.deepEqual([arrivate, una.eventi.length, una.note()], [CONTANO.length, prima, []]);
});

/* ---------- 3. i comandi in sottofondo ---------- */

test('F2c-07 — un comando in sottofondo ancora vivo quando la carta si rimanda: la nota esce subito e il sì la vuole vista', async (t) => {
  const una = banco(t, finte(1)).chat();
  una.comando('sotto', { inSfondo: true });
  const id = await una.rimanda();
  assert.deepEqual(una.note(), [id]);
  assert.equal((await una.rispondi(id)).code, 'APPROVAL_WORLD_CHANGED');
  assert.deepEqual(await una.rispondi(id, VISTO), { ok: true });
  assert.equal((await una.consuma(shell('call_1', 'echo uno'))).consentito, true);
});

test('F2c-08 — un comando in primo piano, uno in sottofondo già finito, o quello di un’altra chat: nessuna nota', async (t) => {
  const { chat } = banco(t, finte(4));
  const casi = [
    ['0', (una) => { una.comando('davanti'); }],
    ['1', (una) => { una.comando('sotto', { inSfondo: true })(); }],
    ['2', () => { chat('3').comando('sotto', { inSfondo: true }); }],
  ];
  for (const [cartella, prepara] of casi) {
    if (cartella === '2') prepara();
    const una = chat(cartella);
    if (cartella !== '2') prepara(una);
    const id = await una.rimanda();
    assert.deepEqual(una.note(), [], `caso ${cartella}`);
    assert.deepEqual(await una.rispondi(id), { ok: true }, `caso ${cartella}`);
  }
});

test('F2c-09 — il sottofondo vivo sposta la carta nuova, non il mondo: il sì già dato a un’altra carta resta buono', async (t) => {
  const una = banco(t, finte(1)).chat();
  const prima = shell('call_1', 'echo uno'), seconda = shell('call_2', 'echo due');
  const idPrima = await una.rimanda(prima);
  assert.deepEqual(await una.rispondi(idPrima), { ok: true });
  una.comando('sotto', { inSfondo: true });
  const idSeconda = await una.rimanda(seconda);
  assert.deepEqual(una.note(), [idSeconda]);
  assert.equal((await una.consuma(prima)).consentito, true);
});

/** Il modulo da solo, con le conversazioni scritte a mano: figlie, nipoti e comandi ripresi dopo un riavvio. */
async function daSola({ comandi = {}, eventi = {} }) {
  const voci = Object.fromEntries([['madre', null], ['figlia', 'madre'], ['nipote', 'figlia'], ['estranea', null], ['sua', 'estranea']].map(([sessionId, padreId]) => [sessionId, {
    sessionId, padreId, eventi: eventi[sessionId] ?? [], comandiFermabili: new Map(comandi[sessionId] ?? []), codaMessaggi: [], idDelGiro: '1:g', permessi: 'On request', cartella: null, conclusa: false }]));
  const usciti = [];
  const p = creaPermessiTardivi({ permessoTardivoAcceso: true, sessioni: new Map(Object.entries(voci)), nessunoDavanti: () => false, inFinestraDiChiusura: () => false, annunciaCoda: () => {}, mettiInCoda: () => {},
    broadcast: (_v, e) => { usciti.push(e); return true; }, rifiuto: (code) => ({ code }) });
  const domanda = shell('call_1', 'echo uno');
  voci.madre.approvazionePendente = { requestId: 'r1', azione: domanda, azioneTardiva: await azioneDi(domanda), mondo: 0, resolve: () => {}, fermaOsservatore: () => {} };
  assert.equal(p.sciogliIlPermesso(voci.madre), true, 'premessa: la carta si rimanda');
  return usciti.filter((e) => e.name === NOTA).length;
}
const inSfondo = [{ type: 'ToolCallStart', toolCallId: 'c' }, { type: 'ToolCallResult', toolCallId: 'c', inSfondo: true }];

test('F2c-10 — conta anche il sottofondo di una figlia o di una nipote, e quello ripreso dopo un riavvio; non quello di una chat estranea', async () => {
  const vivo = [['c', { ferma: () => {} }]];
  for (const [chi, attese] of [['madre', 1], ['figlia', 1], ['nipote', 1], ['estranea', 0], ['sua', 0]]) {
    assert.equal(await daSola({ comandi: { [chi]: vivo }, eventi: { [chi]: inSfondo } }), attese, `in sottofondo: ${chi}`);
    assert.equal(await daSola({ comandi: { [chi]: vivo }, eventi: { [chi]: inSfondo.slice(0, 1) } }), 0, `in primo piano: ${chi}`);
    assert.equal(await daSola({ comandi: { [chi]: [['c', { ferma: () => {}, adottato: true }]] } }), attese, `ripreso: ${chi}`);
  }
  assert.equal(await daSola({ eventi: { madre: inSfondo } }), 0, 'non è più tra i vivi');
  assert.equal(await daSola({ comandi: { madre: vivo }, eventi: { madre: [...inSfondo, { type: 'ToolCallStart', toolCallId: 'c' }] } }), 0, 'lo stesso id è ripartito in primo piano');
});

test('F2c-12 — conta il sottofondo vivo di un’altra chat con file in comune: stessa cartella, una che la contiene, una che ci sta dentro', async (t) => {
  const [mia] = finte(1);
  for (const altra of [mia, dirname(mia), join(mia, 'dentro')]) {
    const { chat } = banco(t, [mia, altra]);
    chat('1').comando('sotto', { inSfondo: true });
    const una = chat('0');
    const id = await una.rimanda();
    assert.deepEqual(una.note(), [id], altra);
    assert.equal((await una.rispondi(id)).code, 'APPROVAL_WORLD_CHANGED', altra);
    assert.deepEqual(await una.rispondi(id, VISTO), { ok: true }, altra);
  }
});

test('F2c-13 — il sottofondo vivo in una cartella estranea non conta, neanche con lo stesso inizio di nome; né un primo piano sugli stessi file', async (t) => {
  const [mia] = finte(1);
  for (const [altra, inSfondo] of [[`${mia}-bis`, true], [join(dirname(mia), 'altrove'), true], [mia, false]]) {
    const { chat } = banco(t, [mia, altra]);
    chat('1').comando('sotto', { inSfondo });
    const una = chat('0');
    const id = await una.rimanda();
    assert.deepEqual(una.note(), [], altra);
    assert.deepEqual(await una.rispondi(id), { ok: true }, altra);
  }
});

/* ---------- 4. il sì usato non torna dopo un'azione partita ---------- */

test('F2c-11 — due carte della stessa chiamata: il sì alla seconda riporta il primo solo se nel frattempo non è partito niente', async (t) => {
  for (const [partito, torna] of [[false, true], [true, false]]) {
    const una = banco(t, finte(1)).chat();
    const rete = { ...shell('c1', 'echo uno'), rete: true, rischio: 'rete' }, dopo = { ...shell('c1', 'echo uno'), segreto: true };
    const [a, b] = await Promise.all([azioneDi(rete), azioneDi(dopo)]);
    assert.notEqual(a.cancello, b.cancello, 'premessa: due domande diverse sulla stessa chiamata');
    assert.deepEqual(await una.rispondi(await una.rimanda(rete)), { ok: true });
    assert.equal((await una.consuma(rete)).consentito, true);
    if (partito) una.input().permessoTardivo.mondoCambia();
    assert.deepEqual(await una.rispondi(await una.rimanda(dopo)), { ok: true });
    assert.equal((await una.consuma(rete)).consentito, torna, partito ? 'già usato e partito: serve una carta nuova' : 'la chiamata non era partita');
    assert.equal((await una.consuma(dopo)).consentito, true);
  }
});
