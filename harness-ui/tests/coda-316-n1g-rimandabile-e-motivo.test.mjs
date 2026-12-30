/*
 * Riga 316, lotto F1b: un sì tardivo vale solo per l'indirizzo e per il contenuto che la carta mostrava; la carta dice da sé se si può
 * rimandare (`rimandabile`); le altre dicono che trattengono un messaggio (`aspettaLaCarta: 'permesso'`). Registro e disco veri, nucleo
 * finto pilotato a mano, interruttore acceso solo qui. Nessun comando parte e nessuna rete si tocca: sono solo testi.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { approvalRequested } from '../src/agui-events.mjs';
import { CARTE_BLOCCANTI, CARTE_RIMANDABILI, azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { ErroreImpronta, creaRegistroPermessiTardivi, improntaDellAzione } from '../src/kernel/permesso-tardivo.mjs';
import { motivoDellAttesa } from '../src/session-registry-carte-aperte.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const SEGRETO = 'SEGRETO-FINTO-316f1b';
const NEGA = (e) => { assert.ok(e instanceof ErroreImpronta, String(e)); assert.equal(e.campo, 'mostrato'); assert.doesNotMatch(String(e.message), /SEGRETO|nas/u); return true; };

/* ---------- punto 4: la stessa chiamata, un'altra carta ---------- */

const azione = (tipo, segni, argomenti) => azioneDellaCarta({
  domanda: { tipo, toolCallId: 'c1', ...segni }, chiamata: { toolCallId: 'c1', nome: tipo, argomenti },
  cartella: 'C:/progetto', modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} },
});
const SI = { giro: 'g1', mondo: 0, daPersona: true };
/** Sì alla prima, poi arriva la seconda: parte senza una carta nuova? */
async function valePer(prima, seconda) {
  const r = creaRegistroPermessiTardivi();
  assert.equal(r.rimanda({ requestId: 'r1', azione: await prima, mondo: 0 }).esito, 'aperta');
  assert.equal(r.rispondi('r1', true, SI).esito, 'approvata');
  return r.consuma(await seconda, SI).consentito;
}

const rete = (percorsoDiRete) => ({ percorso: 'link/a.txt', percorsoDiRete });
const dove = (cambi = {}) => ({ ospite: 'nas', via: 'stringa', frase: 'f', fraseChiave: 'k', fraseParams: {}, ...cambi });
const link = (collegamento, ospite = 'nas') => dove({ ospite, via: 'collegamento', fraseParams: { ospite, collegamento } });

for (const tipo of ['leggi', 'elenca', 'cerca']) {
  const carta = (d) => azione(tipo, rete(d), { percorso: 'link/a.txt' });
  test(`F1b-01 ${tipo}: un sì per un computer di rete non vale per un altro, né per un altro link o un'altra strada`, async () => {
    assert.equal(await valePer(carta(dove()), carta(dove())), true, 'premessa: la stessa carta vale');
    assert.equal(await valePer(carta(link('C:/p/uno')), carta(link('C:/p/uno'))), true, 'premessa: lo stesso link vale');
    assert.equal(await valePer(carta(dove()), carta(dove({ frase: 'in un altra lingua', fraseChiave: 'z' }))), true, 'le parole della carta non contano');
    assert.equal(await valePer(carta(dove()), carta(dove({ ospite: 'altro' }))), false, 'ospite');
    assert.equal(await valePer(carta(link('C:/p/uno')), carta(link('C:/p/due'))), false, 'link');
    assert.equal(await valePer(carta(link('C:/p/uno')), carta(link('C:/p/uno', 'altro'))), false, 'il link porta altrove');
    assert.equal(await valePer(carta(dove()), carta(dove({ via: 'cartella' }))), false, 'strada');
    assert.equal(await valePer(azione(tipo, {}, { percorso: 'link/a.txt' }), carta(dove())), false, 'la carta senza rete non apre la rete');
  });
  test(`F1b-02 ${tipo}: un indirizzo che manca o non si legge non si rimanda`, async () => {
    for (const guasto of [true, 'nas', [], {}, dove({ ospite: null }), dove({ ospite: '' }), dove({ ospite: undefined }), dove({ ospite: 7 }), dove({ via: undefined }),
      dove({ via: 'altra' }), dove({ via: 'collegamento' }), dove({ via: 'collegamento', fraseParams: undefined }), link(''), link(null), link({ p: 'C:/p' })]) {
      await assert.rejects(carta(guasto), NEGA, JSON.stringify(guasto));
    }
  });
}

const DIFF = 'diff --git a/a.txt b/a.txt\nindex 1111111..2222222 100644\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-uno\n+due\n';
const annulla = (cambi = {}) => azione('file_changes_undo', { turno: 1, alle: '2026-12-25T10:00:00.000Z', ripristina: [{ stato: 'M', percorso: 'a.txt' }], salta: [], inclusi: [],
  fuori: [], troppoGrandi: [], diff: DIFF, troncato: false, ...cambi }, { turns_back: 1 });

test('F1b-03 — annulla modifiche: il sì vale per il contenuto mostrato, e per nessun altro', async () => {
  assert.equal(await valePer(annulla(), annulla()), true, 'premessa');
  const cambi = {
    diff: DIFF.replace('+due', '+tre'), turno: 2, alle: '2026-12-25T11:00:00.000Z', ripristina: [{ stato: 'A', percorso: 'a.txt' }],
    salta: [{ stato: 'M', percorso: 'b.txt', motivo: 'persona' }], fuori: ['c.txt'], troppoGrandi: ['d.bin'],
  };
  for (const [campo, valore] of Object.entries(cambi)) assert.equal(await valePer(annulla(), annulla({ [campo]: valore })), false, campo);
  const due = { salta: [{ stato: 'M', percorso: 'b.txt', motivo: 'persona' }], diff: DIFF + DIFF.replaceAll('a.txt', 'b.txt') };
  assert.equal(await valePer(annulla(due), annulla({ ...due, inclusi: ['b.txt'] })), false, 'un file in più, scelto a mano');
});

test('F1b-04 — annulla modifiche: un contenuto tagliato, illeggibile, incompleto o assente non si rimanda', async () => {
  const guasti = {
    tagliato: { troncato: true }, 'taglio non detto': { troncato: undefined }, 'senza diff': { diff: undefined }, 'diff vuoto': { diff: '' }, 'diff non testo': { diff: [DIFF] },
    binario: { diff: 'diff --git a/a.txt b/a.txt\nindex 1111111..2222222 100644\nBinary files a/a.txt and b/a.txt differ\n' },
    'byte non leggibili': { diff: DIFF.replace('+due', '+du\uFFFD') },
    'manca un file': { ripristina: [{ stato: 'M', percorso: 'a.txt' }, { stato: 'M', percorso: 'b.txt' }] },
    'manca un file scelto': { inclusi: ['b.txt'], salta: [{ stato: 'M', percorso: 'b.txt' }] },
    'il conto dentro il testo': { ripristina: [{ stato: 'M', percorso: 'a.txt' }, { stato: 'M', percorso: 'b.txt' }], diff: DIFF.replace('+due', '+\rdiff --git a/b.txt b/b.txt') },
    ...Object.fromEntries(['turno', 'alle', 'ripristina', 'salta', 'inclusi', 'fuori', 'troppoGrandi'].flatMap((c) => [[`${c} assente`, { [c]: undefined }], [`${c} nullo`, { [c]: null }]])),
  };
  for (const [nome, cambi] of Object.entries(guasti)) await assert.rejects(annulla(cambi), NEGA, nome);
  await assert.doesNotReject(annulla({ diff: DIFF.replace('+due', '+Binary files x and y differ') }), 'la frase dentro un file di testo non è un binario');
});

test('F1b-05 — le altre carte restano senza il campo, e il contenuto non esce dall impronta', async () => {
  assert.equal('mostrato' in await azione('shell', { comando: 'echo uno' }, { command: 'echo uno' }), false);
  const a = await annulla({ diff: DIFF.replace('+due', `+${SEGRETO}`) });
  assert.doesNotMatch(JSON.stringify(a), new RegExp(SEGRETO, 'u'));
  assert.notEqual(improntaDellAzione(a), improntaDellAzione(await annulla()));
  assert.throws(() => improntaDellAzione({ ...a, mostrato: 'a.txt' }), NEGA);
});

/* ---------- punti 5 e 6: la sessione, con registro e disco veri ---------- */

const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const unPo = async (volte = 30) => { for (let i = 0; i < volte; i += 1) await respiro(); };
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
function chatNuova(t, opzioni = {}, avvio = {}) {
  const store = cartellaDiProva('coda316f1b-store-'), progetto = cartellaDiProva('coda316f1b-progetto-');
  t.after(async () => { await attendiScritture({ cartellaStore: store }).catch(() => {}); rimuoviCartellaDiProva(store); rimuoviCartellaDiProva(progetto); });
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: store, permessoTardivoAcceso: true,
    avviaSessioneFn: (input) => {
      giri.push(input);
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return new Promise(() => {});
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true, modello: 'z-ai/glm-5.3-flash', chiave: 'k', ...opzioni,
  });
  const { sessionId } = registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', ...avvio });
  const vista = (id, giro) => {
    const eventi = [];
    registro.iscriviti(id, (e) => eventi.push(e));
    return { registro, giro, eventi, sessionId: id, stato: () => registro.statoCoda(id), scrive: () => registro.accodaMessaggio(id, 'intanto'),
      carte: () => eventi.filter((e) => e.type === 'ApprovalRequested'),
      rilette: () => { const e = []; registro.iscriviti(id, (x) => e.push(x))?.(); return e.filter((x) => x.type === 'ApprovalRequested'); },
      disco: async () => { await attendiScritture({ cartellaStore: store }); return readFileSync(join(store, `${id}.jsonl`), 'utf8').split('\n').filter((r) => r.includes('"ApprovalRequested"')).map((r) => JSON.parse(r)).map((r) => r.evento ?? r).filter((e) => e.type === 'ApprovalRequested'); } };
  };
  return { ...vista(sessionId, giri[0]), giri, vista };
}
const AZIONE = await azione('shell', {}, { command: `echo ${SEGRETO}` });
/** Il nucleo chiede: `tardiva` è l'azione che passa accanto alla carta, solo quando l'interruttore è acceso e la carta si può dire. */
async function chiedi(s, domanda, tardiva = AZIONE) {
  const d = { esito: undefined };
  void s.giro.chiediApprovazioneFn({ toolCallId: 'c1', ...domanda }, ...(tardiva ? [{ azioneTardiva: tardiva }] : [])).then((e) => { d.esito = e; });
  await unPo(2);
  return d;
}
const SHELL = { tipo: 'shell', comando: 'echo mascherato' };

test('F1b-06 — rimandabile e l effetto vero vanno insieme: chi lo porta lascia passare il messaggio, chi non lo porta lo trattiene e lo dice', async (t) => {
  const casi = {
    'un comando': [SHELL, AZIONE, true], 'annulla modifiche': [{ tipo: 'file_changes_undo' }, AZIONE, true],
    'il nucleo non sa dire l azione': [SHELL, null, false], 'chiamata scritta come testo': [{ ...SHELL, emulata: true }, AZIONE, false],
    'dentro uno script': [{ ...SHELL, toolCallId: 'c1#2' }, AZIONE, false], 'tipo mai visto': [{ tipo: 'mai_visto' }, AZIONE, false],
    ...Object.fromEntries(Object.keys(CARTE_BLOCCANTI).map((tipo) => [tipo, [{ tipo }, AZIONE, false]])),
  };
  for (const [nome, [domanda, tardiva, atteso]] of Object.entries(casi)) {
    const s = chatNuova(t);
    const d = await chiedi(s, domanda, tardiva);
    assert.equal(s.carte().length, 1, nome);
    assert.deepEqual([s.carte()[0].rimandabile, 'rimandabile' in s.carte()[0]], atteso ? [true, true] : [undefined, false], nome);
    s.scrive();
    if (atteso) await finche(() => d.esito !== undefined, `${nome}: rimandata`);
    else await unPo();
    assert.equal(d.esito?.rimandata === true, atteso, nome);
    assert.equal(s.stato().aspettaLaCarta, atteso ? undefined : domanda.tipo === 'abbonamento' ? 'abbonamento' : 'permesso', nome);
  }
});

test('F1b-07 — in una figlia e senza nessuno davanti la carta non si dice rimandabile', async (t) => {
  const s = chatNuova(t);
  const { childId } = await s.giro.onDelega('controlla il contratto');
  const figlia = s.vista(childId, s.giri[1]);
  await chiedi(figlia, SHELL);
  assert.deepEqual(figlia.carte().map((e) => 'rimandabile' in e), [false]);
  assert.deepEqual(s.carte().filter((e) => 'rimandabile' in e), [], 'nemmeno la bolla verso la chat madre');
  figlia.scrive();
  assert.equal(figlia.stato().aspettaLaCarta, 'permesso');
  const sola = chatNuova(t, {}, { senzaInterfacciaNelGiro: true });
  await chiedi(sola, SHELL);
  assert.deepEqual(sola.carte().filter((e) => 'rimandabile' in e), []);
});

test('F1b-08 — il segno si rilegge dal disco, da chi apre dopo e nel promemoria; gli argomenti veri non escono mai', async (t) => {
  const s = chatNuova(t, { attesaSilenzioPrimaMs: 20, attesaSilenzioRipetiMs: 20 });
  await chiedi(s, SHELL);
  await finche(() => s.carte().some((e) => e.rigiocoAttesa), 'il promemoria');
  const disco = await s.disco();
  assert.equal(disco.length, 1, 'sul disco la carta c è una volta sola');
  for (const [dove2, carte] of Object.entries({ vive: s.carte(), rilette: s.rilette(), disco })) {
    assert.ok(carte.length >= 1, dove2);
    assert.deepEqual([...new Set(carte.map((e) => e.rimandabile))], [true], dove2);
    assert.doesNotMatch(JSON.stringify(carte), new RegExp(SEGRETO, 'u'), dove2);
    assert.equal(carte.some((e) => 'azioneTardiva' in e), false, dove2);
  }
});

test('F1b-09 — l evento: solo true scrive il campo', () => {
  assert.deepEqual(approvalRequested({ requestId: 'r', azione: SHELL, rimandabile: true }), { type: 'ApprovalRequested', requestId: 'r', azione: SHELL, rimandabile: true });
  for (const rimandabile of [undefined, false, null, 1, 'true', {}]) assert.deepEqual(approvalRequested({ requestId: 'r', azione: SHELL, rimandabile }), { type: 'ApprovalRequested', requestId: 'r', azione: SHELL });
});

test('F1b-10 — interruttore spento: nessuna carta dice rimandabile, il giro aspetta; di nuovo c è solo il motivo, che va via con la carta', async (t) => {
  for (const tipo of CARTE_RIMANDABILI.slice(0, 6)) {
    const s = chatNuova(t, { permessoTardivoAcceso: false });
    assert.notEqual(s.giro.permessoTardivo?.acceso, true, 'premessa: il nucleo non passa mai l azione');
    const d = await chiedi(s, { ...SHELL, tipo }, null);
    assert.deepEqual(s.carte(), [{ ...s.carte()[0], type: 'ApprovalRequested' }]);
    assert.equal('rimandabile' in s.carte()[0], false, tipo);
    assert.equal('aspettaLaCarta' in s.stato(), false, 'senza un messaggio la coda è quella di prima');
    s.scrive();
    await unPo();
    assert.equal(d.esito, undefined, 'il giro si ferma come oggi');
    assert.equal(s.stato().aspettaLaCarta, 'permesso');
    assert.deepEqual(s.registro.rispondiApprovazione(s.sessionId, s.carte()[0].requestId, true, { confermatoDa: { tipo: 'finestra-pc' } }), { ok: true });
    await finche(() => d.esito !== undefined, 'il sì arriva');
    assert.equal('aspettaLaCarta' in s.stato(), false);
  }
});

test('F1b-13 — una carta che si rimanda non dice mai che trattiene, nemmeno per un attimo, né prima né dopo il messaggio', async (t) => {
  const code = (s) => s.eventi.filter((e) => Array.isArray(e.value?.voci));
  const dopo = chatNuova(t);
  const a = await chiedi(dopo, SHELL);
  dopo.scrive();
  assert.equal(a.esito, undefined, 'premessa: la carta è ancora aperta, il messaggio non è ancora sul disco');
  assert.equal('aspettaLaCarta' in dopo.stato(), false);
  await finche(() => a.esito !== undefined, 'rimandata');
  const prima = chatNuova(t);
  prima.scrive();
  await unPo(4);
  const annunci = code(prima).length;
  const b = await chiedi(prima, SHELL);
  await finche(() => b.esito !== undefined, 'rimandata');
  await unPo(4);
  assert.equal(code(prima).length, annunci, 'la coda non è cambiata: nessun annuncio in più');
  for (const s of [dopo, prima]) assert.deepEqual(code(s).filter((e) => 'aspettaLaCarta' in e.value), []);
});

test('F1b-11 — il motivo si annuncia da sé quando la carta arriva dopo il messaggio, e i motivi di prima vengono prima', async (t) => {
  const s = chatNuova(t);
  s.scrive();
  const prima = s.stato();
  await chiedi(s, { tipo: 'giri-in-tondo' });
  await unPo(2);
  assert.equal(s.eventi.filter((e) => Array.isArray(e.value?.voci)).at(-1).value.aspettaLaCarta, 'permesso');
  assert.ok(s.stato().revisione > prima.revisione);
  const viva = (carta, codaMessaggi = [{ id: 'm', testo: 'ciao' }], siRimanda) => motivoDellAttesa({ conclusa: false, codaMessaggi, ...carta }, () => 'subito', siRimanda);
  const permesso = { approvazionePendente: { azione: { tipo: 'shell' } } };
  assert.equal(viva(permesso), 'permesso');
  assert.equal(viva(permesso, undefined, () => false), 'permesso');
  assert.equal(viva(permesso, undefined, () => true), null);
  assert.equal(viva(permesso, []), null);
  assert.equal(viva({}), null);
  assert.equal(viva({ ...permesso, elicitazionePendente: { requestId: 'e' } }), 'mcp');
  assert.equal(viva({ ...permesso, domandaPendente: { bloccante: 'uso-del-computer' } }), 'uso-del-computer');
  assert.equal(viva({ approvazionePendente: { azione: { tipo: 'abbonamento' } } }, undefined, () => false), 'abbonamento');
});
