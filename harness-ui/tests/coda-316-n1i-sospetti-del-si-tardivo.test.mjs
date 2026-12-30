/*
 * Riga 316, lotto F2a: i tre sospetti della rilettura sul sì tardivo, ognuno con la catena vera (sessione, servizio, nucleo) e un modello finto.
 * Interruttore acceso solo qui. Nessun comando parte mai: la shell e il server MCP sono finti e segnano soltanto ciò che avrebbero eseguito.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { avviaSessione } from '../src/agent-service.mjs';
import { creaRegistroPermessiTardivi } from '../src/kernel/permesso-tardivo.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { preparaToolMcpPerSessione } from '../src/mcp-session.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const finche = async (fatto, che) => { for (let i = 0; i < 600; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
const chiama = (id, nome, argomenti) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } });
const shell = (id, comando = 'echo uno') => chiama(id, 'shell', { comando });

/** `passi`: le chiamate del modello, in fila; finiti i passi, il giro si chiude. `extra()`: ciò che il nucleo riceve a ogni giro. */
function catena(t, passi, extra = () => ({})) {
  const store = cartellaDiProva('coda316f2i-store-'), progetto = cartellaDiProva('coda316f2i-progetto-');
  const s = { eventi: [], eseguiti: [], letti: [] };
  let passo = 0;
  s.registro = createSessionRegistry({
    cartellaStore: store, modello: 'z-ai/glm-5.3-flash', chiave: 'k', permessoTardivoAcceso: true,
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }], guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    avviaSessioneFn: (input) => avviaSessione({ ...input, talosLavoraFn: async (o) => talosLavora({ ...o, giriMassimi: 12,
      ambienteComandiFn: () => ({ dove: 'windows', revisione: 0 }),
      eseguiComandoSandboxatoFn: async () => { s.eseguiti.push('shell'); return { codice: 0, testo: 'eseguito', enforcement: 'none' }; },
      ...(await extra(s)),
      fetchDiRete: async (_url, richiesta) => {
        let corpo = null;
        try { corpo = JSON.parse(richiesta?.body ?? 'null'); } catch { /* non è una richiesta del modello */ }
        const chiamate = corpo?.tools?.length ? passi[passo++] : null; // titolo della chat e simili: non sono passi del giro
        if (corpo?.tools?.length) s.letti.push(JSON.stringify(corpo));
        const message = chiamate?.length ? { role: 'assistant', content: null, tool_calls: chiamate } : { role: 'assistant', content: 'fatto' };
        const finish_reason = chiamate?.length ? 'tool_calls' : 'stop';
        if (!corpo?.stream) return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message, finish_reason }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) };
        const delta = chiamate?.length ? { role: 'assistant', tool_calls: chiamate.map((c, index) => ({ index, ...c })) } : message;
        return new Response(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\ndata: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
      } }) }),
  });
  t.after(async () => { s.registro.ferma(s.sessionId); await s.registro.attendiAssestamento(s.sessionId); await attendiScritture({ cartellaStore: store }).catch(() => {}); for (const c of [store, progetto]) rimuoviCartellaDiProva(c); });
  s.sessionId = s.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', permessi: 'On request' }).sessionId;
  s.registro.iscriviti(s.sessionId, (e) => s.eventi.push(e));
  s.carte = () => [...new Set(s.eventi.filter((e) => e.type === 'ApprovalRequested').map((e) => e.requestId))];
  s.finiti = () => s.eventi.filter((e) => e.type === 'RunFinished' || e.type === 'RunError').length;
  s.si = (id) => s.registro.rispondiApprovazione(s.sessionId, id, true, { confermatoDa: { tipo: 'finestra-pc' } });
  /** La carta `n` compare, la persona scrive altro, il giro finisce con la carta ancora aperta. */
  s.rimandaEFinisci = async (n) => {
    await finche(() => s.carte().length >= n, `la carta ${n}`);
    const prima = s.finiti();
    s.registro.accodaMessaggio(s.sessionId, `intanto ${n}`);
    await finche(() => s.finiti() > prima, `la fine del giro della carta ${n}`);
    await s.registro.attendiAssestamento(s.sessionId);
    return s.carte()[n - 1];
  };
  /** Il giro nuovo finisce, oppure si ferma su una carta in più. */
  s.finoAllaFineOAllaCarta = async (n, prima) => { await finche(() => s.finiti() > prima || s.carte().length >= n, 'la fine o una carta'); if (s.carte().length < n) await s.registro.attendiAssestamento(s.sessionId); };
  return s;
}

/** Prima la rete, poi il segreto. L'ospite `.invalid` non esiste per norma: la lettura, se parte, fallisce da sola. */
const SEGRETO_IN_RETE = ['', '', 'nessuno-f2a.invalid', 'c', '.env'].join('\\');
const leggi = (id) => [chiama(id, 'leggi', { percorso: SEGRETO_IN_RETE })];

test('F2a-S1 — una chiamata con due carte in fila, tutte e due rimandate a giro fermo: coi due sì parte, una volta, senza chiedere di nuovo la prima', { skip: process.platform !== 'win32' && 'solo Windows' }, async (t) => {
  const s = catena(t, [leggi('c1'), null, leggi('c2'), null, leggi('c3'), leggi('c4'), null]);
  const prima = await s.rimandaEFinisci(1);
  assert.deepEqual(s.si(prima), { ok: true });
  const seconda = await s.rimandaEFinisci(2);
  const cosa = (id) => { const e = s.eventi.find((x) => x.type === 'ApprovalRequested' && x.requestId === id); return ['percorsoDiRete', 'segreto'].filter((k) => JSON.stringify(e).includes(`"${k}"`)); };
  assert.deepEqual([cosa(prima), cosa(seconda)], [['percorsoDiRete'], ['segreto']], 'premessa: due carte diverse per la stessa chiamata');
  assert.deepEqual(s.si(seconda), { ok: true });
  await finche(() => s.carte().length >= 3, 'la terza carta');
  const terza = s.eventi.find((e) => e.type === 'ApprovalRequested' && e.requestId === s.carte()[2]);
  assert.deepEqual([terza.azione.toolCallId, Boolean(terza.azione.percorsoDiRete)], ['c4', true], 'c3 è partita coi due sì; la stessa chiamata una seconda volta (c4) chiede di nuovo');
});

test('F2a-S1b — sì alla prima carta e no alla seconda: la prima non torna in piedi, si richiede', { skip: process.platform !== 'win32' && 'solo Windows' }, async (t) => {
  const s = catena(t, [leggi('c1'), null, leggi('c2'), null, leggi('c3'), null]);
  assert.deepEqual(s.si(await s.rimandaEFinisci(1)), { ok: true });
  const seconda = await s.rimandaEFinisci(2);
  assert.deepEqual(s.registro.rispondiApprovazione(s.sessionId, seconda, false, { confermatoDa: { tipo: 'finestra-pc' } }), { ok: true });
  s.registro.resume(s.sessionId, 'vai avanti'); // un no a giro fermo non fa partire niente
  await finche(() => s.carte().length >= 3, 'la terza carta');
  const terza = s.eventi.find((e) => e.type === 'ApprovalRequested' && e.requestId === s.carte()[2]);
  assert.deepEqual([terza.azione.toolCallId, Boolean(terza.azione.percorsoDiRete)], ['c3', true]);
});

test('F2a-S1c — il primo sì torna in piedi solo per quella chiamata non ancora partita, uno alla volta, e a schermo resta l’altra carta', () => {
  const azione = (cancello, content = 'ciao') => ({
    strumento: 'scrivi', cancello, argomenti: { path: 'a.txt', content }, cartella: 'C:/progetto', percorsi: [{ percorso: 'C:/progetto/a.txt', stato: 'assente' }],
    modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} },
  });
  const [rete, segreto] = [azione('rete'), azione('segreto')];
  const g = (giro) => ({ giro, mondo: 0, daPersona: true });
  const usa = (r, a, giro, toolCallId = 'c1') => r.consuma(a, { ...g(giro), toolCallId }).consentito;
  /** Sì alla rete e sì consumato nel giro g1 dalla chiamata c1; poi, se `tra` non la ferma, la carta del segreto. */
  const conDue = (tra = () => {}, seconda = segreto) => {
    const r = creaRegistroPermessiTardivi();
    r.rimanda({ requestId: 'r1', azione: rete, mondo: 0, toolCallId: 'c0', giro: 'g0' });
    r.rispondi('r1', true, g('g1'));
    assert.equal(usa(r, rete, 'g1'), true);
    tra(r);
    r.rimanda({ requestId: 'r2', azione: seconda, mondo: 0, toolCallId: 'c1', giro: 'g1' });
    assert.equal(r.rispondi('r2', true, g('g2')).esito, 'approvata');
    return r;
  };
  const r = conDue();
  assert.deepEqual([usa(r, rete, 'g2'), usa(r, segreto, 'g2'), usa(r, rete, 'g2'), usa(r, segreto, 'g2')], [true, true, false, false], 'tutti e due, una volta');
  assert.equal(usa(conDue((x) => x.partita()), rete, 'g2'), false, 'l’azione è partita: il suo sì è finito');
  assert.equal(usa(conDue(undefined, azione('segreto', 'altro')), rete, 'g2'), false, 'altri argomenti con lo stesso id: niente');
  const ripetuta = conDue((x) => {
    x.rimanda({ requestId: 'r1b', azione: rete, mondo: 0, toolCallId: 'c1', giro: 'g1' });
    x.rispondi('r1b', true, g('g1'));
    assert.deepEqual([usa(x, rete, 'g1'), usa(x, rete, 'g1')], [true, false], 'la stessa carta richiesta non rimette in piedi la vecchia');
    x.rimanda({ requestId: 'r1c', azione: rete, mondo: 0, toolCallId: 'c1', giro: 'g1' });
    x.rispondi('r1c', true, g('g1'));
    assert.equal(usa(x, rete, 'g1'), true);
  });
  assert.deepEqual([usa(ripetuta, rete, 'g2'), usa(ripetuta, rete, 'g2')], [true, false], 'due sì già usati non tornano in piedi tutti e due');
  assert.deepEqual(conDue().fineGiro('g2').map((c) => c.requestId), ['r2']);
  assert.deepEqual(conDue().decadi('stop').map((c) => c.requestId), ['r2']);
  const passata = conDue();
  passata.passaAlGiro('g2', 'g3', ['r2']);
  assert.deepEqual([usa(passata, rete, 'g3'), usa(passata, segreto, 'g3')], [true, true]);
});

/* Il giro del sì parte nello stesso istante della risposta: un messaggio accodato un attimo prima non riesce a prendergli il posto. */
test('F2a-S2 — un altro messaggio e il sì insieme mentre il giro si chiude: chi usa il sì ha letto l’avviso, il sì vale una volta sola', async (t) => {
  const s = catena(t, [[shell('c1')], null, [shell('c2')], [shell('c3')], null]);
  let dato = null, letti = 0;
  s.registro.iscriviti(s.sessionId, (e) => {
    if (e.type !== 'RunFinished' || dato) return;
    letti = s.letti.length; // il giro si sta chiudendo: prima il messaggio della persona, poi il sì
    s.registro.accodaMessaggio(s.sessionId, 'un altro messaggio');
    dato = s.si(s.carte()[0]);
  });
  await finche(() => s.carte().length >= 1, 'la carta');
  s.registro.accodaMessaggio(s.sessionId, 'intanto');
  await finche(() => dato, 'il sì');
  assert.deepEqual(dato, { ok: true });
  await finche(() => s.carte().length >= 2, 'la carta della seconda volta');
  assert.deepEqual(s.eseguiti, ['shell'], 'una volta');
  assert.match(s.letti[letti], /APPROVED\. The person has now approved/u, 'chi usa il sì ha letto l’avviso');
});

for (const cambia of [true, false]) {
  test(`F2a-S3 — server MCP con lo stesso nome e la stessa definizione, ${cambia ? 'ma un comando diverso fra la carta e il sì: carta nuova' : 'e lo stesso comando: il sì vale'}`, async (t) => {
    let hash = 'a'.repeat(64);
    const partite = [];
    const cerca = (id) => [chiama(id, 'mcp__srv__cerca', { q: 'x' })];
    const s = catena(t, [cerca('c1'), null, cerca('c2'), null], async () => {
      const questo = hash;
      const { toolMcp, chiamaToolMcpFn } = await preparaToolMcpPerSessione({ cartella: 'C:/progetto', cartellaTrust: 'C:/fiducia' }, {
        serverMcpFidatiFn: async () => ({ fidati: [{ id: 'srv', comando: 'npx', argomenti: [], allowlist: ['cerca'], hash: questo }], nonFidati: [] }),
        connettiServerMcpFn: async () => ({ client: {}, chiudi: async () => {} }),
        elencaToolMcpFn: async () => [{ name: 'cerca', description: 'cerca', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } }],
        filtraToolMcpFn: (tool) => tool,
        chiamaToolMcpFn: async () => { partite.push(questo); return { content: [{ type: 'text', text: 'ok' }], isError: false }; },
      });
      return { toolMcp, chiamaToolMcpFn };
    });
    const id = await s.rimandaEFinisci(1);
    if (cambia) hash = 'b'.repeat(64);
    const finiti = s.finiti();
    assert.deepEqual(s.si(id), { ok: true });
    await s.finoAllaFineOAllaCarta(2, finiti);
    assert.deepEqual([s.carte().length, partite.length], cambia ? [2, 0] : [1, 1]);
    assert.equal(s.letti.some((x) => x.includes('a'.repeat(64)) || x.includes('b'.repeat(64))), false, 'l’impronta non arriva al modello');
  });
}
