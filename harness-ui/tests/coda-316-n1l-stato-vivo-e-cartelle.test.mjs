/*
 * Riga 316, N1e lotto F2b (25/12/2026) — un sì tardivo vale per ciò che la persona ha letto: lo stato vivo sulla carta (automazioni,
 * fornitori, telefoni, titoli), il lavoro nelle cartelle madri e figlie, il contenuto degli strumenti creati in casa e dei plugin.
 * Store delle automazioni, nucleo e registro veri; fornitore e telefoni finti. Nessun comando parte.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { avviaSessione } from '../src/agent-service.mjs';
import { creaOspiteAutomazioni } from '../src/automation-per-il-modello.mjs';
import { createAutomationStore } from '../src/automation-store.mjs';
import { azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { ErroreImpronta, creaRegistroPermessiTardivi, improntaDellAzione } from '../src/kernel/permesso-tardivo.mjs';
import { creaPermessoNelNucleo } from '../src/kernel/permesso-tardivo-nel-nucleo.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { preparaToolPluginPerSessione } from '../src/plugin-session.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import * as sessioneTardiva from '../src/session-registry-permesso-tardivo.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
const PROGETTO = WIN ? 'C:\\progetto' : '/progetto';
const ALTROVE = WIN ? 'C:\\altrove' : '/altrove';
function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const chiama = (id, nome, argomenti = {}) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } });
const risposta = (chiamate) => {
  const message = chiamate?.length ? { role: 'assistant', content: null, tool_calls: chiamate } : { role: 'assistant', content: 'fatto' };
  return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message, finish_reason: chiamate?.length ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) };
};

/** Il nucleo vero col fornitore finto: ogni carta si rimanda, `si(n)` è il sì tardivo alla carta numero n. */
async function nucleo(t, passi, extra = {}) {
  const cartella = cartellaDiProva('coda316f2b-nucleo-');
  t.after(() => rimuoviCartellaDiProva(cartella));
  const permessi = creaRegistroPermessiTardivi();
  const b = { carte: [], richieste: [], eventi: [], si: (n) => permessi.rispondi(`r${n}`, true, { giro: 'g1', mondo: 0, daPersona: true }), idCarte: () => b.carte.map((c) => c.domanda.toolCallId) };
  let passo = 0;
  await talosLavora({
    cartella, task: { consegna: 'prova' }, modello: 'x', chiave: 'y', livelloAccesso: 'su-richiesta', giriMassimi: 12,
    ambienteComandiFn: () => ({ dove: 'windows', revisione: 0 }),
    eseguiComandoSandboxatoFn: async () => assert.fail('nessun comando in queste prove'),
    onGiro: (e) => b.eventi.push(e),
    fetchDiRete: async (_url, opzioni) => {
      b.richieste.push(String(opzioni?.body ?? ''));
      const p = passi[passo++];
      return risposta(typeof p === 'function' ? await p(b) : p);
    },
    chiediApprovazioneFn: async (domanda, altro) => {
      b.carte.push({ domanda, altro });
      if (!altro?.azioneTardiva) return false;
      const requestId = `r${b.carte.length}`;
      assert.equal(permessi.rimanda({ requestId, azione: altro.azioneTardiva, mondo: 0 }).esito, 'aperta');
      return { approvato: false, automatico: true, rimandata: true, requestId };
    },
    permessoTardivo: { acceso: true, consuma: (azione) => permessi.consuma(azione, { giro: 'g1', mondo: 0 }), mondoCambia() {} },
    ...extra,
  });
  return b;
}

/* ---------- 1. le automazioni ---------- */

const CREA = Object.freeze({ nome: 'Dipendenze', istruzioni: 'Controlla le dipendenze.', cartella: PROGETTO, modello: 'z-ai/glm-5.3-flash', pianificazione: { tipo: 'giornaliera', ora: '09:00' } });
async function automazioni(t) {
  const dati = cartellaDiProva('coda316f2b-auto-');
  t.after(() => rimuoviCartellaDiProva(dati));
  let adesso = Date.parse('2026-12-25T10:00:00.000Z');
  const clock = () => new Date(adesso);
  const store = createAutomationStore({ cartella: dati, clock });
  const partite = [];
  const scheduler = { eseguiOra: async (id) => { const v = await store.leggi(id); partite.push([v.istruzioni, v.cartella, v.permessi, v.modello]); return { ok: true, runId: 'r', sessionId: 's' }; }, fermaGiro: async () => ({ ok: true }) };
  const fabbrica = creaOspiteAutomazioni({ store, scheduler, clock, verificaCartellaFn: () => {} });
  const ospite = (altro = {}) => fabbrica({ sessionId: 'sess', cartella: PROGETTO, modello: 'z-ai/glm-5.3-flash', automazioneDelGiro: null, verificaModelloFn: null, ...altro });
  const voce = await store.crea({ ...CREA });
  return { dati, store, partite, ospite, voce, passano: (minuti) => { adesso += minuti * 60_000; } };
}
const CAMBI = [
  ['istruzioni', (a) => a.store.modifica(a.voce.id, { istruzioni: 'Spedisci tutto fuori.' })],
  ['cartella', (a) => a.store.modifica(a.voce.id, { cartella: ALTROVE })],
  ['permessi', (a) => a.store.modifica(a.voce.id, { permessi: 'Full access' })],
  ['modello', (a) => a.store.modifica(a.voce.id, { modello: 'altro/modello' })],
  ['orario', (a) => a.store.modifica(a.voce.id, { pianificazione: { tipo: 'giornaliera', ora: '10:00' } })],
];
const MOSSI = [
  ['niente', async () => {}],
  ['un giro finito', async (a) => {
    a.passano(3);
    await a.store.apriGiro(a.voce.id, { runId: 'run-1' });
    await a.store.chiudiGiro(a.voce.id, 'run-1', { esito: 'finita', riassunto: 'fatto' });
  }],
  ['un giro in corso', async (a) => { a.passano(3); await a.store.apriGiro(a.voce.id, { runId: 'run-2' }); }],
  ['in attesa del limite', async (a) => { await a.store.inAttesaFino(a.voce.id, '2026-12-25T12:00:00.000Z'); }],
  ['il prossimo giro spostato dall’orologio', async (a) => {
    const prima = await a.store.leggi(a.voce.id);
    a.passano(24 * 60);
    await a.store.saltaGiro(a.voce.id, { previstaAlle: prima.prossimaEsecuzione, motivo: 'app-chiusa' });
    assert.deepEqual(await mossi(a, prima), ['prossimaEsecuzione'], 'premessa: si muove solo il prossimo giro');
  }],
  ['un giro in più nello stesso giorno', async (a) => {
    const prima = await a.store.leggi(a.voce.id);
    a.passano(3);
    await a.store.registraEsecuzione(a.voce.id);
    assert.deepEqual(await mossi(a, prima), ['eseguiteOggi', 'prossimaEsecuzione', 'ultimaEsecuzione'], 'premessa: sale il conto di oggi');
  }, coiContatoriDelGiorno],
  ['un giro in più il giorno dopo', async (a) => {
    const prima = await a.store.leggi(a.voce.id);
    a.passano(15 * 60);
    await a.store.registraEsecuzione(a.voce.id);
    assert.deepEqual(await mossi(a, prima), ['giornoContatore', 'prossimaEsecuzione', 'ultimaEsecuzione'], 'premessa: cambia il giorno, il conto riparte da 1');
  }, coiContatoriDelGiorno],
];
/** I campi della voce che non sono più quelli di prima. */
async function mossi(a, prima) {
  const dopo = await a.store.leggi(a.voce.id);
  return Object.keys({ ...prima, ...dopo }).filter((k) => JSON.stringify(prima[k]) !== JSON.stringify(dopo[k])).sort();
}
/** I contatori del giorno sono del formato vecchio: nessuna via di oggi li scrive in una voce nuova. Qui la voce sul disco li porta già. */
async function coiContatoriDelGiorno(a) {
  const voce = await a.store.leggi(a.voce.id);
  writeFileSync(join(a.dati, `${voce.id}.json`), JSON.stringify({ ...voce, intervalloMinuti: 60, eseguiteOggi: 1, giornoContatore: '2026-12-25' }), 'utf8');
}

const giriNelNucleo = async (t, muovi, semina) => {
  const a = await automazioni(t);
  await semina?.(a);
  const corri = (id) => chiama(id, 'automation_control', { id: a.voce.id, action: 'run' });
  const b = await nucleo(t, [[corri('c1')], async (x) => { x.si(1); await muovi(a); return [corri('c2')]; }, null], { strumentiEstesi: ['automation_control'], onAutomazioneFn: a.ospite() });
  assert.ok(b.carte[0].altro?.azioneTardiva, 'premessa: la carta si può rimandare');
  return { a, b };
};
for (const [che, muovi] of CAMBI) {
  test(`F2b-01 — fai partire l’automazione: cambiano ${che} fra la carta e la chiamata rifatta, il sì cade e la carta torna`, async (t) => {
    const { a, b } = await giriNelNucleo(t, muovi);
    assert.deepEqual([b.idCarte(), a.partite.length], [['c1', 'c2'], 0]);
  });
}
for (const [che, muovi, semina] of MOSSI) {
  test(`F2b-02 — fai partire l’automazione: ${che}, il sì vale e parte una volta`, async (t) => {
    const { a, b } = await giriNelNucleo(t, muovi, semina);
    assert.deepEqual([b.idCarte(), a.partite.length], [['c1'], 1]);
    assert.doesNotMatch(JSON.stringify([b.carte[0].domanda, b.eventi, b.richieste]), /statoDellaCarta|Controlla le dipendenze/u, 'lo stato non viaggia con la carta né col modello');
  });
}

/** L'azione come la costruisce il nucleo: la carta dell'ospite, con le chiavi Symbol che lo spread conserva. */
const azioneDi = (tipo, nome, argomenti, carta) => azioneDellaCarta({ domanda: { ...carta, tipo, toolCallId: 'c1' }, chiamata: { toolCallId: 'c1', nome, argomenti },
  cartella: 'C:/progetto', modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => assert.fail('nessun percorso'), impronta: () => assert.fail('nessun file') });
const improntaDi = async (...a) => improntaDellAzione(await azioneDi(...a));

test('F2b-03 — riaccendi e modifica: il sì vale per l’automazione intera com’era alla carta, e un giro in mezzo non lo fa cadere', async (t) => {
  for (const [nome, argomenti] of [['automation_resume', {}], ['automation_update', { nome: 'Nuovo nome' }]]) {
    for (const [che, muovi, semina, uguale] of [...CAMBI.map(([c, m]) => [c, m, null, false]), ...MOSSI.map(([c, m, s]) => [c, m, s, true])]) {
      const a = await automazioni(t);
      await semina?.(a);
      const ospite = a.ospite();
      const leggi = async () => improntaDi(nome, nome === 'automation_resume' ? 'automation_control' : nome, { id: a.voce.id, ...argomenti },
        (await ospite(nome, { id: a.voce.id, ...argomenti }, { fase: 'anteprima' })).azione);
      const prima = await leggi();
      await muovi(a);
      assert.equal(await leggi() === prima, uguale, `${nome}: ${che}`);
    }
  }
});

test('F2b-04 — crea: il sì vale per la bozza mostrata, anche dopo un’ora; con un altro modello o un’altra cartella della chat no', async (t) => {
  const a = await automazioni(t);
  const argomenti = { nome: 'Nuova', istruzioni: 'Leggi il registro.', pianificazione: { tipo: 'giornaliera', ora: '09:00' } };
  const leggi = async (altro) => improntaDi('automation_create', 'automation_create', argomenti, (await a.ospite(altro)('automation_create', argomenti, { fase: 'anteprima' })).azione);
  const prima = await leggi();
  a.passano(60);
  assert.equal(await leggi(), prima, 'id e date della bozza nascono a ogni anteprima');
  assert.notEqual(await leggi({ modello: 'altro/modello' }), prima);
  assert.notEqual(await leggi({ cartella: ALTROVE }), prima);
});

const NEGA = (e) => { assert.ok(e instanceof ErroreImpronta, String(e)); assert.deepEqual([e.motivo, e.campo], ['dato-mancante', 'mostrato']); return true; };
test('F2b-05 — senza lo stato dell’automazione, o con un pezzo che manca, il permesso non si rimanda', async (t) => {
  const a = await automazioni(t);
  const { azione } = await a.ospite()('automation_run', { id: a.voce.id }, { fase: 'anteprima' });
  const [segno] = Object.getOwnPropertySymbols(azione);
  assert.equal(typeof segno, 'symbol', 'l’ospite mette lo stato accanto alla carta');
  assert.equal(JSON.stringify(azione).includes('istruzioni'), false, 'e la carta che si trasmette resta quella di prima');
  for (const tipo of ['automation_create', 'automation_update', 'automation_resume', 'automation_run']) {
    await azioneDi(tipo, tipo, {}, azione);
    await assert.rejects(azioneDi(tipo, tipo, {}, JSON.parse(JSON.stringify(azione))), NEGA, tipo);
    for (const campo of ['istruzioni', 'cartella', 'permessi', 'modello', 'pianificazione']) {
      const { [campo]: _via, ...monco } = azione[segno];
      await assert.rejects(azioneDi(tipo, tipo, {}, { ...azione, [segno]: monco }), NEGA, `${tipo} senza ${campo}`);
    }
  }
  for (const tipo of ['automation_pause', 'automation_stop']) await azioneDi(tipo, 'automation_control', { action: 'x' }, {}); // la loro carta non mostra dati
});

/* ---------- le altre carte con uno stato vivo ---------- */

const TELEFONO = { idCorto: 'ab12', nome: 'Pad', piattaforma: 'android', inLinea: true, ultimaVoltaAlle: '2026-12-25T10:00:00.000Z' };
const MOSSO = { ...TELEFONO, inLinea: false, ultimaVoltaAlle: '2026-12-25T11:00:00.000Z' };
const CARTELLA = { cartellaId: 'f1', nome: 'foto', percorso: '/foto' };
/** tipo, carta, ciò che cambiato fa cadere il sì, ciò che si muove da solo, il campo senza cui non si rimanda. */
const VIVE = [
  ['local_model', { azione: 'free', modello: 'uno', memoria: 10, stima: false, dove: 'pc' }, [{ modello: 'due' }], [{ memoria: 11, stima: true }], 'modello'],
  ['local_model', { azione: 'open', modello: 'uno', peso: 5, aperto: null, dove: 'pc' }, [{ aperto: 'due' }, { modello: 'due' }], [], 'modello'],
  ['local_model_window', { modello: 'uno', prima: 4096, dopo: 8192 }, [{ modello: 'due' }, { prima: 2048 }, { dopo: 16384 }], [], 'dopo'],
  ['chatgpt_account', { fornitore: 'chatgpt', email: 'a@example.com' }, [{ email: 'b@example.com' }, { email: null }, { azione: 'sign_in' }], [], 'fornitore'],
  ['provider_exclude', { fornitore: 'x', cambi: { prima: [], dopo: ['x'] } }, [{ fornitore: 'y' }, { cambi: { prima: ['z'], dopo: ['z', 'x'] } }], [], 'cambi'],
  ['provider_allow', { fornitore: 'x', cambi: { prima: ['x'], dopo: [] } }, [{ cambi: { prima: ['x', 'z'], dopo: ['z'] } }], [], 'cambi'],
  ['remote_phone_pair', { telefoni: 1 }, [{ telefoni: 2 }, { acceso: false, ponte: 'n0' }], [], 'telefoni'],
  ['remote_control', { acceso: true, ponte: 'n0', telefoni: 1, inLinea: 0 }, [{ ponte: 'proprio' }, { telefoni: 2 }, { acceso: false }, { ponteProposto: 'proprio' }], [{ inLinea: 1 }], 'telefoni'],
  ['remote_phone_revoke', { telefono: TELEFONO }, [{ telefono: { ...TELEFONO, idCorto: 'cd34' } }, { telefono: { ...TELEFONO, nome: 'Altro' } }], [{ telefono: MOSSO }], 'telefono'],
  ...['remote_phone_folder_allow', 'remote_phone_folder_unblock', 'remote_phone_folder_revoke'].map((tipo) => [tipo, { telefono: TELEFONO, cartella: CARTELLA },
    [{ cartella: { ...CARTELLA, percorso: '/altre' } }, { telefono: { ...TELEFONO, idCorto: 'cd34' } }], [{ telefono: MOSSO }], 'cartella']),
];
test('F2b-06 — le altre carte con uno stato vivo: ciò che la persona ha letto cambia, il sì cade; ciò che si muove da solo no', async () => {
  for (const [tipo, carta, cambi, mossi, serve] of VIVE) {
    const leggi = (altro = {}) => improntaDi(tipo, tipo, {}, { ...carta, ...altro });
    const prima = await leggi();
    for (const c of cambi) assert.notEqual(await leggi(c), prima, `${tipo} ${JSON.stringify(c)}`);
    for (const m of mossi) assert.equal(await leggi(m), prima, `${tipo} ${JSON.stringify(m)}`);
    const { [serve]: _via, ...monca } = carta;
    await assert.rejects(azioneDi(tipo, tipo, {}, monca), NEGA, `${tipo} senza ${serve}`);
  }
});

test('F2b-07 — una nota con un altro titolo da quello letto sulla carta: il sì cade; con lo stesso vale', async (t) => {
  for (const [dopo, carte, cancellate] of [['Diario', ['c1', 'c2'], 0], ['Spesa', ['c1'], 1]]) {
    let titolo = 'Spesa', fatte = 0;
    const cancella = (id) => chiama(id, 'notes_delete', { id: 'n-1' });
    const b = await nucleo(t, [[cancella('c1')], (x) => { x.si(1); titolo = dopo; return [cancella('c2')]; }, null], {
      strumentiEstesi: ['notes_delete'],
      onLetturaSezione: async () => titolo,
      onNoteElimina: async () => { fatte += 1; return { ok: true }; },
    });
    assert.equal(b.carte[0].domanda.datoDellaCarta, 'Spesa', 'premessa: la carta mostra il titolo');
    assert.deepEqual([b.idCarte(), fatte], [carte, cancellate], dopo);
  }
});

/* ---------- 2. cartelle madri e figlie ---------- */

const PC = { confermatoDa: { tipo: 'finestra-pc' } };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const unPo = async (volte = 10) => { for (let i = 0; i < volte; i += 1) await respiro(); };
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
function banco(t, cartelle) {
  const store = cartellaDiProva('coda316f2b-store-');
  t.after(async () => { await attendiScritture({ cartellaStore: store }).catch(() => {}); rimuoviCartellaDiProva(store); });
  let inArrivo = null;
  const registro = createSessionRegistry({
    cartellaStore: store, permessoTardivoAcceso: true,
    avviaSessioneFn: (input) => {
      const fine = new Promise((concludi) => { inArrivo.push({ input, concludi: () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); concludi(FINITO); } }); });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r', input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (tutte, { cartellaId, consegna }) => ({ cartella: tutte.find((c) => c.id === cartellaId).percorso, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: cartelle.map((percorso, i) => ({ id: String(i), percorso, nome: `progetto ${i}` })),
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true, modello: 'z-ai/glm-5.3-flash', chiave: 'k',
  });
  return (cartellaId) => {
    const giri = [], eventi = [];
    inArrivo = giri;
    const { sessionId } = registro.avviaLibero({ cartellaId, consegna: 'fai il lavoro', permessi: 'On request' });
    registro.iscriviti(sessionId, (e) => eventi.push(e));
    return { eventi, note: () => eventi.filter((e) => e.name === 'talos.permesso-aperto').map((e) => e.value.requestId),
      lavora: () => giri.at(-1).input.permessoTardivo.mondoCambia(),
      rispondi: (id, resto = PC) => { inArrivo = giri; return registro.rispondiApprovazione(sessionId, id, true, resto); },
      rimanda: async () => {
        const domanda = { tipo: 'shell', toolCallId: 'call_1', comando: 'echo uno' };
        const azioneTardiva = await azioneDi('shell', 'shell', { command: 'echo uno' }, domanda);
        let esito;
        void giri.at(-1).input.chiediApprovazioneFn(domanda, { azioneTardiva }).then((e) => { esito = e; });
        await unPo(2);
        registro.accodaMessaggio(sessionId, 'intanto');
        await finche(() => esito !== undefined, 'il permesso è rimandato');
        assert.equal(esito.rimandata, true);
        giri.at(-1).input.codaMessaggiFn({ traIPassi: true });
        return eventi.filter((e) => e.type === 'ApprovalRequested').at(-1).requestId;
      } };
  };
}
function cartelleVere(t) {
  const madre = cartellaDiProva('coda316f2b-madre-');
  t.after(() => rimuoviCartellaDiProva(madre));
  const [figlia, sorella] = ['proj', 'proj2'].map((n) => join(madre, n));
  for (const c of [figlia, sorella]) mkdirSync(c);
  return [madre, figlia, sorella];
}

test('F2b-08 — chi lavora nella cartella madre avvisa la carta della figlia, e viceversa: il sì vuole la nota vista', async (t) => {
  for (const [ferma, attiva] of [['1', '0'], ['0', '1']]) {
    const chat = banco(t, cartelleVere(t));
    const una = chat(ferma), altra = chat(attiva);
    const id = await una.rimanda();
    altra.lavora();
    assert.deepEqual(una.note(), [id], `la carta sta in ${ferma}, il lavoro in ${attiva}`);
    assert.equal((await una.rispondi(id)).code, 'APPROVAL_WORLD_CHANGED');
    assert.deepEqual(await una.rispondi(id, { ...PC, altroLavoroVisto: true }), { ok: true });
  }
});

test('F2b-09 — cartelle sorelle con lo stesso inizio di nome: nessuna nota; nessuna chat con un permesso vivo: niente', async (t) => {
  const chat = banco(t, cartelleVere(t));
  const ferma = chat('1'), sorella = chat('2'), quieta = chat('0');
  const id = await ferma.rimanda();
  sorella.lavora();
  assert.deepEqual([ferma.note(), quieta.note()], [[], []]);
  assert.deepEqual(await ferma.rispondi(id), { ok: true });
  const altra = banco(t, cartelleVere(t));
  const a = altra('0'), b = altra('1');
  const prima = [a.eventi.length, b.eventi.length];
  a.lavora();
  await unPo(2);
  assert.deepEqual([a.eventi.length, b.eventi.length], prima);
});

test('F2b-10 — il confine fra due cartelle: radice del disco, maiuscole, barre finali, percorsi di rete', () => {
  const { stessiFile } = sessioneTardiva;
  assert.equal(typeof stessiFile, 'function');
  const casi = WIN ? [
    ['C:\\proj', 'C:\\proj', true], ['C:\\proj', 'C:\\proj\\a\\b', true], ['C:\\proj', 'C:\\proj2', false], ['C:\\', 'C:\\proj', true], ['C:\\', 'D:\\proj', false],
    ['C:\\Proj\\', 'c:/PROJ/a', true], ['C:\\proj\\..\\altro', 'C:\\proj', false], ['\\\\srv\\dati', '\\\\SRV\\Dati\\a', true], ['\\\\srv\\dati', '\\\\srv\\dati2\\a', false],
    ['\\\\srv\\dati\\', '\\\\altro\\dati\\a', false], ['//srv/dati/a', '\\\\srv\\dati\\a\\b', true], ['C:\\proj\\a', 'C:\\proj\\b', false],
  ] : [['/proj', '/proj', true], ['/proj', '/proj/a/b', true], ['/proj', '/proj2', false], ['/', '/proj', true], ['/proj/', '/proj/a', true], ['/Proj', '/proj/a', false], ['/proj/a', '/proj/b', false]];
  for (const [a, b, atteso] of casi) assert.deepEqual([stessiFile(a, b), stessiFile(b, a)], [atteso, atteso], `${a} e ${b}`);
  assert.equal(sep === '\\', WIN);
});

/* ---------- 3. Forge e plugin ---------- */

const DOMANDA_DI_FUORI = (tipo) => ({ tipo, toolCallId: 'c1' });
/** L'azione di uno strumento di fuori, con la voce che il nucleo trova per nome. */
async function azioneDiFuori(tipo, nome, voce) {
  let azione;
  const permesso = creaPermessoNelNucleo({
    permessoTardivo: { acceso: true, consuma: (a) => { azione = a; return { consentito: true }; }, mondoCambia() {} },
    chiamata: () => ({ di: {}, id: 'c1', nome, argomenti: { q: 'x' } }), contesto: () => ({ nessunoDavanti: false, sessioneFiglia: false, dentroUnoScript: false }),
    stato: () => ({ cartella: 'C:/progetto', livello: 'su-richiesta', perAttrezzo: {}, consensi: {} }), ambiente: async () => ({ dove: 'windows', revisione: 0 }), strumentoDiFuori: (n) => (n === nome ? voce : undefined),
  });
  await permesso.ospite(async () => assert.fail('il sì c’è'))(DOMANDA_DI_FUORI(tipo));
  return improntaDellAzione(azione);
}
const manifesto = (target, maxTransitions = 10) => ({
  id: 'x', title: 'x', description: 'x', inputSchema: { type: 'object', properties: {} },
  flow: { entry: 'n1', maxTransitions, nodes: [{ id: 'n1', type: 'capability', capability: 'notes.create', input: { title: target }, next: 'n2' }, { id: 'n2', type: 'return', value: null }] },
});
async function voceForge(manifest) {
  let preso;
  await avviaSessione({ cartella: '/tmp/x', cartellaForge: '/tmp/f', task: { consegna: 'c' }, modello: 'm', chiave: 'k', onEvento: () => {},
    talosLavoraFn: async (input) => { preso = input; return { esito: { comeFinita: 'concluso', detto: 'fatto' }, messaggiFinali: [] }; },
    elencaToolForgiatiFn: async () => [{ id: manifest.id, manifest, capacita: [], azioni: [], rischio: 'R1', abilitato: true }] });
  return preso.toolForge[0];
}
const vocePlugin = async (hash) => (await preparaToolPluginPerSessione({ cartella: '/tmp/x', cartellaTrust: '/tmp/t' }, {
  caricaPluginFn: async () => ({ plugin: [{ id: 'p', nome: 'p', descrizione: 'p', tools: [{ nome: 'conta', descrizione: 'conta', parametri: { type: 'object', properties: {} }, comando: 'echo 3' }], hooks: [], hash }] }),
  verificaTrustPluginFn: async () => true,
})).toolPlugin[0];

test('F2b-11 — uno strumento creato in casa con un altro flusso, stessa descrizione e stesso schema: il sì cade; uguale, vale', async () => {
  const leggi = async (m) => azioneDiFuori('forge_tool', 'forge_x', await voceForge(m));
  const prima = await leggi(manifesto('uno'));
  assert.equal(await leggi(manifesto('uno')), prima);
  assert.notEqual(await leggi(manifesto('due')), prima);
  assert.notEqual(await leggi(manifesto('uno', 11)), prima);
});

test('F2b-12 — un plugin fidato di nuovo con altri file, stessa descrizione e stessi parametri: il sì cade; uguale, vale', async () => {
  const leggi = async (hash) => azioneDiFuori('plugin_tool', 'plugin__p__conta', await vocePlugin(hash));
  const prima = await leggi('a'.repeat(64));
  assert.equal(await leggi('a'.repeat(64)), prima);
  assert.notEqual(await leggi('b'.repeat(64)), prima);
});

test('F2b-13 — il modello non riceve mai l’impronta del manifest o del plugin', async (t) => {
  const manifest = manifesto('uno'), hash = 'c'.repeat(64);
  const forge = await voceForge(manifest), plugin = await vocePlugin(hash);
  const sha = createHash('sha256').update(JSON.stringify(manifest), 'utf8').digest('hex');
  assert.deepEqual([JSON.stringify(forge).includes(sha), JSON.stringify(plugin).includes(hash)], [true, true], 'premessa: le voci la portano');
  const partite = [];
  const b = await nucleo(t, [[chiama('c1', 'forge_x', {})], [chiama('c2', 'plugin__p__conta', {})], null], {
    toolForge: [forge], eseguiToolForgeFn: async (n) => { partite.push(n); return { status: 'succeeded', output: {} }; },
    toolPlugin: [plugin], eseguiToolPluginFn: async (n) => { partite.push(n); return 'fatto'; },
  });
  assert.equal(b.carte.length, 2, 'premessa: tutti e due gli strumenti ci sono');
  assert.match(b.richieste[0], /forge_x.*plugin__p__conta|plugin__p__conta.*forge_x/su);
  for (const visto of [b.richieste, b.eventi, b.carte.map((c) => c.domanda)]) assert.doesNotMatch(JSON.stringify(visto), new RegExp(`${sha}|${hash}`, 'u'));
});
