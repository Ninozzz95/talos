/*
 * Riga 316, lotto N1e-E5b: un permesso rimandato resta rispondibile, e il suo sì vale una volta sola. Registro e disco veri, nucleo finto
 * pilotato a mano: la carta mostra un comando coperto, `azioneTardiva` porta quello vero (un segreto finto). Nessun comando parte mai.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { creaRegistroPermessiTardivi } from '../src/kernel/permesso-tardivo.mjs';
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
/** Aspetta un fatto; dopo un po' lo dice, invece di restare appesa. */
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const SEGRETO = 'SEGRETO-FINTO-316e5b';
const PC = { confermatoDa: { tipo: 'finestra-pc' } };
const TELEFONO = { confermatoDa: { tipo: 'dispositivo', dispositivoId: 'telefono-1' } };
const ORIGINE = 'risposta-permesso';

function registroSu(casa, opzioni = {}) {
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: casa.store,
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
    ...opzioni,
  });
  return { registro, giri };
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
function chatNuova(t, opzioni = {}, avvio = {}) {
  const casa = { store: cartellaDiProva('coda316e5-store-'), progetto: cartellaDiProva('coda316e5-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const b = registroSu(casa, opzioni);
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', ...avvio });
  return vista(b, sessionId, casa);
}
const disco = async (s) => { await attendiScritture({ cartellaStore: s.casa.store }); return readFileSync(join(s.casa.store, `${s.sessionId}.jsonl`), 'utf8'); };
const finisci = async (s) => { s.giri.at(-1).concludi(); await s.registro.attendiAssestamento(s.sessionId); };
/** Ciò che il giro legge fra un passo e l'altro. Un avviso del sistema arriva come testo nudo, un messaggio della persona come voce. */
const legge = (giro) => { const letto = giro.input.codaMessaggiFn({ traIPassi: true }); return typeof letto === 'string' ? { testo: letto, delSistema: true } : letto; };

const azioneVera = (n = 1, domanda = { tipo: 'shell', toolCallId: `c${n}` }) => azioneDellaCarta({ domanda,
  chiamata: { toolCallId: domanda.toolCallId, nome: 'shell', argomenti: { command: `echo ${SEGRETO} ${n}` } }, cartella: 'C:/progetto', modalita: 'normale',
  permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => assert.fail('nessun percorso'), impronta: () => assert.fail('nessun file') });
/** Il nucleo chiede un permesso. `interruttore: false` è il nucleo di oggi, che non passa `azioneTardiva`. */
async function chiedi(s, { n = 1, giro = s.giri.at(-1), interruttore = true, altro = {} } = {}) {
  const domanda = { tipo: 'shell', toolCallId: `c${n}`, comando: `comando coperto ${n}`, ...altro };
  const azione = await azioneVera(n, domanda);
  const d = { esito: undefined, azione };
  void giro.input.chiediApprovazioneFn(domanda, interruttore ? { azioneTardiva: azione } : undefined).then((esito) => { d.esito = esito; });
  await unPo(2);
  d.id = s.diTipo('ApprovalRequested').at(-1)?.requestId;
  return d;
}
/** Un permesso che la persona ha lasciato aperto scrivendo altro; il giro ha letto il messaggio. */
async function rimanda(s, opzioni = {}) {
  const d = await chiedi(s, opzioni);
  s.registro.accodaMessaggio(s.sessionId, `intanto ${opzioni.n ?? 1}`);
  await finche(() => d.esito !== undefined, 'il permesso è rimandato');
  assert.deepEqual(d.esito, { approvato: false, automatico: true, rimandata: true, requestId: d.id });
  assert.equal(legge(s.giri.at(-1))?.testo, `intanto ${opzioni.n ?? 1}`);
  return d;
}
const consuma = (giro, d) => giro.input.permessoTardivo.consuma(d.azione);

test('N1E5b-1 — chi non passa `azioneTardiva` non vede niente di diverso: il messaggio aspetta, il sì di sempre sblocca il giro', async (t) => {
  const s = chatNuova(t);
  const d = await chiedi(s, { interruttore: false });
  s.registro.accodaMessaggio(s.sessionId, 'intanto');
  await unPo();
  assert.deepEqual([d.esito, s.aperte(), s.coda()], [undefined, [d.id], ['intanto']]);
  const risposta = await s.rispondi(d.id, true, {});
  assert.equal(risposta.ok, true, 'anche senza dire chi conferma, come fa la CLI');
  await finche(() => d.esito !== undefined, 'il giro riparte');
  assert.equal(d.esito === true || d.esito?.approvato === true, true);
  const [chiusa, ...altre] = s.chiuse(d.id);
  assert.deepEqual([altre.length, chiusa.approvato, 'tardiva' in chiusa], [0, true, false]);
  assert.deepEqual(s.coda(), ['intanto'], 'nessun avviso in coda');
});

test('N1E5b-2 — un messaggio scioglie l’attesa, la carta resta; il sì a giro vivo mette un avviso solo e vale una volta', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  assert.deepEqual([s.aperte(), s.chiuse(d.id)], [[d.id], []], 'la carta resta aperta, nessuna chiusura');
  assert.deepEqual(consuma(s.giri[0], d), { consentito: false, motivo: 'ancora-aperta', requestId: d.id });
  assert.deepEqual(await s.rispondi(d.id, true), { ok: true });
  const [chiusa] = s.chiuse(d.id);
  assert.deepEqual([chiusa.approvato, chiusa.tardiva], [true, true]);
  assert.deepEqual(s.coda(), [ORIGINE], 'una voce sola, e non è parola della persona');
  assert.equal((await s.rispondi(d.id, true)).code, 'APPROVAL_NOT_PENDING', 'il secondo sì');
  assert.deepEqual([s.chiuse(d.id).length, s.coda()], [1, [ORIGINE]]);
  const avviso = legge(s.giri[0]);
  assert.match(avviso.testo, /^APPROVED\..*"shell"/u);
  assert.equal(avviso.delSistema, true);
  assert.equal(s.diTipo('QueuedMessageDelivered').at(-1).origine, ORIGINE, 'anche nella storia è un avviso, non un messaggio della persona');
  assert.deepEqual([legge(s.giri[0])?.testo, s.giri.length], [undefined, 1]);
  assert.equal(consuma(s.giri[0], await chiediAzione(2)).consentito, false, 'un’altra azione no');
  assert.equal(consuma(s.giri[0], d).consentito, true);
  assert.equal(consuma(s.giri[0], d).consentito, false, 'una volta sola');
});
const chiediAzione = async (n) => ({ azione: await azioneVera(n) });

test('N1E5b-3 — il sì a giro fermo fa partire un giro solo, e vale in quello', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  await finisci(s);
  assert.deepEqual(s.aperte(), [d.id], 'il giro è finito, la carta no');
  assert.deepEqual(await s.rispondi(d.id, true), { ok: true });
  await finche(() => s.giri.length === 2 && s.diTipo('RunStarted').length === 2, 'il giro nuovo');
  const { origine, codaId } = s.diTipo('RunStarted')[1].input;
  assert.deepEqual([origine, codaId], [ORIGINE, d.id]);
  assert.match(JSON.stringify(s.giri[1].input.task), /APPROVED/u);
  assert.equal(consuma(s.giri[0], d).consentito, false, 'il giro vecchio non lo usa');
  assert.equal(consuma(s.giri[1], d).consentito, true);
  await unPo();
  assert.deepEqual([s.giri.length, s.coda()], [2, []]);
});

test('N1E5b-4 — il giro non parte: il sì decade e la carta si chiude a vista', async () => {
  /* La porta del registro non si può far rifiutare a comando: qui il modulo da solo, con una coda che dice subito «non è partito». */
  const { creaPermessiTardivi } = await import('../src/session-registry-permesso-tardivo.mjs');
  const eventi = [];
  const permessi = creaPermessiTardivi({ broadcast: (_, e) => eventi.push(e), rifiuto: (code) => ({ code }), nessunoDavanti: () => false, inFinestraDiChiusura: () => false,
    annunciaCoda: () => {}, mettiInCoda: (voce, item, _, { parte, seNonParte }) => { voce.codaMessaggi.push(item); if (parte) seNonParte(); } });
  const voce = { sessionId: 's', conclusa: true, versioneGiro: 1, codaMessaggi: [{ testo: 'altro' }] };
  const { azione } = await chiediAzione(1);
  voce.approvazionePendente = { requestId: 'p1', azione: { tipo: 'shell', toolCallId: 'c1' }, azioneTardiva: azione, mondo: 0, resolve: () => {} };
  assert.equal(permessi.sciogliIlPermesso(voce), true);
  assert.deepEqual(permessi.rispondiAlPermessoTardivo(voce, 'p1', true, PC), { ok: true });
  assert.deepEqual([eventi.map((e) => e.approvato), voce.codaMessaggi, permessi.permessiAperti(voce)], [[true, false], [{ testo: 'altro' }], []]);
  permessi.nasceIlGiro(voce);
  assert.equal(permessi.permessiDelGiro(voce).consuma(azione).consentito, false);
});

test('N1E5b-5 — il sì non usato finisce col suo giro', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  await s.rispondi(d.id, true);
  legge(s.giri[0]);
  await finisci(s);
  s.registro.resume(s.sessionId, 'avanti');
  await finche(() => s.giri.length === 2, 'il giro dopo');
  assert.deepEqual([consuma(s.giri[0], d).consentito, consuma(s.giri[1], d).consentito], [false, false]);
});

test('N1E5b-6 — il no chiude la carta e lo dice al modello; a giro fermo non fa partire niente', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  assert.deepEqual(await s.rispondi(d.id, false, {}), { ok: true });
  assert.deepEqual([s.chiuse(d.id).map((e) => [e.approvato, e.tardiva]), s.coda()], [[[false, true]], [ORIGINE]]);
  assert.match(legge(s.giri[0]).testo, /^NOT APPROVED\..*Do not make this call again/u);
  assert.equal(consuma(s.giri[0], d).consentito, false);
  const altra = await rimanda(s, { n: 2 });
  await finisci(s);
  await unPo(); // la coda di fine giro è già passata: da qui niente la svuota da sé
  assert.deepEqual(await s.rispondi(altra.id, false), { ok: true });
  await unPo();
  assert.deepEqual([s.giri.length, s.coda()], [1, [ORIGINE]]);
});

test('N1E5b-7 — un sì automatico, largo o senza nome si rifiuta e la carta resta aperta', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  const rifiutati = [{}, { confermatoDa: null }, { confermatoDa: { tipo: 'inventato' } }, { ...PC, motivo: 'regola' }, { ...PC, motivo: 'classificatore' },
    ...['sessione', 'sempre', 'progetto', 'cartella', 'forma', ''].map((ambito) => ({ ...PC, ambito })),
    { ...PC, automazioneModificata: 'a1' }, { ...PC, obiettivoModificato: 'ob-12345678' }, { ...PC, domandaModificata: 'altro' }];
  for (const resto of rifiutati) assert.equal((await s.rispondi(d.id, true, resto)).code, 'APPROVAL_ANSWER_FORBIDDEN', JSON.stringify(resto));
  assert.equal((await s.rispondi(d.id, true, { ...PC, rispostoDa: 'un-altra-chat' })).code, 'APPROVAL_ANSWER_FORBIDDEN');
  assert.deepEqual([s.aperte(), s.coda()], [[d.id], []]);
  assert.deepEqual(await s.rispondi(d.id, true, { ...TELEFONO, ambito: 'volta' }), { ok: true }, 'la carta non si è consumata; una persona al telefono vale');
});

test('N1E5b-8 — una carta che si approva solo dal PC non prende il sì del telefono', async (t) => {
  const chiesti = [];
  const s = chatNuova(t, { rifiutoDelSiFn: (azione, chi) => { chiesti.push(chi?.tipo); return chi?.tipo === 'finestra-pc' ? null : { ok: false, code: 'SOLO_DAL_PC' }; } });
  const d = await rimanda(s, { altro: { soloSuQuestoPC: true } });
  const no = await s.rispondi(d.id, true, TELEFONO);
  assert.ok(no.code && no.ok !== true, JSON.stringify(no));
  assert.deepEqual([s.aperte(), s.coda()], [[d.id], []]);
  assert.deepEqual(await s.rispondi(d.id, true), { ok: true });
});

test('N1E5b-9 — lo Stop chiude la carta aperta e toglie il sì non usato', async (t) => {
  const s = chatNuova(t);
  const usato = await rimanda(s);
  await s.rispondi(usato.id, true);
  const d = await rimanda2(s);
  s.registro.ferma(s.sessionId);
  assert.deepEqual([s.aperte(), s.chiuse(d.id).map((e) => [e.approvato, e.motivo])], [[], [[false, 'fermato']]]);
  assert.equal((await s.rispondi(d.id, true)).code, 'APPROVAL_NOT_PENDING');
  assert.equal(consuma(s.giri[0], usato).consentito, false);
  assert.equal(s.coda().includes(ORIGINE), false, 'l’avviso di un sì che non vale più non resta in coda');
});
/** Un secondo permesso mentre in coda c'è l'avviso non letto del primo: lo scioglie il messaggio, che resta in coda. */
async function rimanda2(s) {
  const d = await chiedi(s, { n: 2 });
  s.registro.accodaMessaggio(s.sessionId, 'altro');
  await finche(() => d.esito !== undefined, 'il secondo permesso è rimandato');
  return d;
}

test('N1E5b-10 — dopo un riavvio la carta è chiusa a vista e il sì vecchio non vale', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  await finisci(s);
  await disco(s);
  const b = registroSu(s.casa);
  assert.equal((await b.registro.ripristina()).ripristinate, 1);
  const dopo = vista(b, s.sessionId, s.casa);
  assert.deepEqual([dopo.aperte(), dopo.chiuse(d.id).map((e) => e.approvato), dopo.registro.domandaInAttesa(s.sessionId) ?? null], [[], [false], null]);
  assert.equal((await dopo.rispondi(d.id, true)).code, 'APPROVAL_NOT_PENDING');
  assert.deepEqual([dopo.giri.length, dopo.coda()], [0, []]);
});

test('N1E5b-11 — in una figlia e in un’automazione il permesso aspetta come oggi', async (t) => {
  const s = chatNuova(t);
  const { childId } = await s.giri[0].input.onDelega('controlla il contratto');
  const figlia = vista(s, childId, s.casa);
  const d = await chiedi(figlia, { giro: s.giri[1] });
  s.registro.accodaMessaggio(childId, 'intanto');
  await unPo();
  assert.deepEqual([d.esito, figlia.aperte()], [undefined, [d.id]]);
  const sola = chatNuova(t, {}, { senzaInterfacciaNelGiro: true });
  const a = await chiedi(sola);
  sola.registro.accodaMessaggio(sola.sessionId, 'intanto');
  await unPo();
  assert.notEqual(a.esito?.rimandata, true);
});

test('N1E5b-12 — se il disco rifiuta il messaggio, il permesso aspetta', async (t) => {
  let rotto = false;
  const coda = (riga) => rotto && riga.record?.tipo === 'coda';
  const s = chatNuova(t, {
    registraRigaSyncFn: (riga, ...r) => { if (coda(riga)) throw Object.assign(new Error('occupato'), { code: 'SESSION_STORE_BUSY' }); return registraRigaSync(riga, ...r); },
    registraRigaFn: (riga, ...r) => (coda(riga) ? Promise.reject(Object.assign(new Error('disco pieno'), { code: 'ENOSPC' })) : registraRiga(riga, ...r)),
  });
  const d = await chiedi(s);
  rotto = true;
  s.registro.accodaMessaggio(s.sessionId, 'intanto');
  await unPo();
  assert.deepEqual([d.esito, s.aperte()], [undefined, [d.id]]);
  rotto = false;
});

test('N1E5b-13 — gli argomenti veri non escono: né eventi, né giornale, né coda, né rifiuti', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  const rifiuto = await s.rispondi(d.id, true, {});
  await s.rispondi(d.id, true);
  const coda = JSON.stringify(s.registro.statoCoda(s.sessionId));
  const letto = JSON.stringify(legge(s.giri[0]));
  await finisci(s);
  for (const [dove, testo] of Object.entries({ eventi: JSON.stringify(s.eventi), giornale: await disco(s), coda, letto, rifiuto: JSON.stringify(rifiuto), esito: JSON.stringify(d.esito) })) {
    assert.equal(testo.includes(SEGRETO), false, dove);
  }
  assert.ok(JSON.stringify(s.eventi).includes('comando coperto 1'), 'premessa: la carta mostrata c’è');
});

test('N1E5b-14 — undici permessi: il più vecchio si chiude, gli altri dieci restano', async (t) => {
  const s = chatNuova(t);
  const ids = [];
  for (let n = 1; n <= 11; n += 1) ids.push((await rimanda(s, { n })).id);
  assert.deepEqual([s.aperte(), s.chiuse(ids[0]).map((e) => e.approvato)], [ids.slice(1), [false]]);
  assert.equal((await s.rispondi(ids[0], true)).code, 'APPROVAL_NOT_PENDING');
  assert.deepEqual(await s.rispondi(ids[10], true), { ok: true });
});

test('N1E5b-15 — «Invia ora» scioglie il permesso come un messaggio, e la storia che torna a prima chiude la carta', async (t) => {
  const s = chatNuova(t);
  const d = await chiedi(s, { interruttore: true });
  s.registro.accodaMessaggio(s.sessionId, 'intanto');
  await finche(() => d.esito !== undefined, 'il permesso è rimandato');
  const { voci } = s.registro.statoCoda(s.sessionId);
  assert.equal(voci.length, 1);
  assert.notEqual((await s.registro.inviaDallaCoda(s.sessionId, voci[0].id)).code, 'APPROVAL_PENDING');
  await finisci(s);
  const { _sequenza } = s.diTipo('RunStarted')[0];
  if (s.giri.length > 1) await finisci(s);
  assert.equal((await s.registro.rimuoviMessaggio(s.sessionId, `giro:${_sequenza}`)).ok, true);
  assert.deepEqual([s.aperte(), s.chiuse(d.id).map((e) => e.approvato)], [[], [false]]);
});

test('N1E5b-16 — un no mentre il giro si chiude: dopo l’evento finale aspetta il prossimo giro, appena prima ne fa partire uno', async (t) => {
  /* Dentro l'ascoltatore dell'evento finale: la chiusura è annunciata e non assestata. Nessun tempo fisso: se un giro inutile partisse, il
     messaggio della persona non troverebbe la strada libera o sarebbe il terzo. */
  const s = chatNuova(t);
  const d = await rimanda(s);
  let risposta;
  s.registro.iscriviti(s.sessionId, (e) => { if (e.type === 'RunFinished' && !risposta) risposta = s.rispondi(d.id, false); });
  await finisci(s);
  assert.deepEqual([await risposta, s.chiuse(d.id).map((e) => [e.approvato, e.tardiva])], [{ ok: true }, [[false, true]]]);
  s.registro.resume(s.sessionId, 'avanti');
  await finche(() => s.giri.length >= 2, 'il giro della persona');
  assert.match(JSON.stringify(s.giri[1].input.task), /avanti/u);
  assert.equal(JSON.stringify(s.giri[1].input.task).includes('NOT APPROVED'), false, 'il no non ha un giro suo');
  assert.match(legge(s.giri[1]).testo, /^NOT APPROVED\./u, 'lo legge il giro dopo');
  await finisci(s);
  assert.deepEqual([s.giri.length, s.coda()], [2, []]);

  /* Il giro ha già guardato la coda per l'ultima volta, ma non ha ancora detto di aver finito: per il registro è vivo. L'avviso non letto fa
     partire un giro, come ogni voce liberata: un giro in più che non serve, e non perde niente. */
  const u = chatNuova(t);
  const prima = await rimanda(u);
  assert.equal(legge(u.giri[0]) ?? null, null, 'l’ultimo sguardo alla coda');
  assert.deepEqual(await u.rispondi(prima.id, false), { ok: true });
  await finisci(u);
  await finche(() => u.giri.length === 2 && u.diTipo('RunStarted').length === 2, 'il giro in più');
  assert.equal(u.diTipo('RunStarted')[1].input.origine, ORIGINE);
  assert.match(JSON.stringify(u.giri[1].input.task), /NOT APPROVED/u);
  assert.equal(consuma(u.giri[1], prima).consentito, false);
  await finisci(u);
  assert.deepEqual([u.giri.length, u.coda()], [2, []], 'uno solo');
});

/* ─── N1e-E5d: il sì mai letto, le scadenze, il mondo che cambia fuori dal nucleo ─── */

test('E5D-A4a — il sì arrivato dopo l’ultimo sguardo alla coda passa al giro che lo legge, e vale lì una volta', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  assert.equal(legge(s.giri[0]) ?? null, null, 'l’ultimo sguardo alla coda');
  assert.deepEqual(await s.rispondi(d.id, true), { ok: true });
  assert.deepEqual(s.coda(), [ORIGINE]);
  await finisci(s);
  await finche(() => s.giri.length === 2, 'il giro che legge il sì');
  assert.match(JSON.stringify(s.giri[1].input.task), /APPROVED\./u);
  assert.equal(consuma(s.giri[0], d).consentito, false, 'il giro finito no');
  assert.equal(consuma(s.giri[1], d).consentito, true);
  assert.equal(consuma(s.giri[1], d).consentito, false, 'una volta sola');
  await finisci(s);
  assert.deepEqual([s.giri.length, s.coda()], [2, []]);
});

test('E5D-A4b — il sì già letto e non usato, o mai letto in un giro caduto, decade: nessun avviso resta e nessun giro parte per lui', async (t) => {
  const letto = chatNuova(t);
  const d = await rimanda(letto);
  await letto.rispondi(d.id, true);
  assert.match(legge(letto.giri[0]).testo, /^APPROVED\./u);
  await finisci(letto);
  await unPo();
  assert.deepEqual([letto.giri.length, letto.coda()], [1, []]);
  letto.registro.resume(letto.sessionId, 'avanti');
  await finche(() => letto.giri.length === 2, 'il giro della persona');
  assert.equal(consuma(letto.giri[1], d).consentito, false, 'letto e non usato: finito col suo giro');

  const caduto = chatNuova(t);
  const c = await rimanda(caduto);
  await caduto.rispondi(c.id, true);
  assert.deepEqual(caduto.coda(), [ORIGINE], 'premessa: l’avviso non è letto');
  caduto.giri[0].cade();
  await caduto.registro.attendiAssestamento(caduto.sessionId);
  await unPo();
  assert.deepEqual([caduto.giri.length, caduto.coda()], [1, []], 'dopo un errore il sì non passa e l’avviso se ne va');
  caduto.registro.resume(caduto.sessionId, 'riprova');
  await finche(() => caduto.giri.length === 2, 'il giro della persona dopo l’errore');
  assert.equal(consuma(caduto.giri[1], c).consentito, false);
});

test('E5D-A4c — il registro passa un sì al giro dopo una volta sola, e il giro sbagliato non lo tiene vivo', async () => {
  const azione = await azioneVera(1);
  const pronto = () => {
    const r = creaRegistroPermessiTardivi();
    r.rimanda({ requestId: 'r1', azione, mondo: 0 });
    r.rispondi('r1', true, { giro: 'g1', mondo: 0, daPersona: true });
    return r;
  };
  const r = pronto();
  assert.equal(Boolean(r.passaAlGiro('g1', 'g2', ['altro'])), false, 'solo i sì il cui avviso è in coda');
  assert.equal(Boolean(r.passaAlGiro('g1', 'g2', ['r1'])), true);
  assert.equal(Boolean(r.passaAlGiro('g2', 'g3', ['r1'])), false, 'non due volte');
  assert.equal(r.fineGiro('g1').length, 0);
  assert.equal(r.fineGiro('g2').length, 1, 'finisce col giro nuovo');
  assert.equal(r.consuma(azione, { giro: 'g3', mondo: 0 }).consentito, false);
});

test('E5D-A4d — dopo un riavvio l’avviso di un sì non usato non torna in coda', async (t) => {
  const s = chatNuova(t);
  const d = await rimanda(s);
  await s.rispondi(d.id, true);
  assert.deepEqual(s.coda(), [ORIGINE]);
  await disco(s);
  const b = registroSu(s.casa);
  assert.equal((await b.registro.ripristina()).ripristinate, 1);
  const dopo = vista(b, s.sessionId, s.casa);
  await unPo();
  assert.deepEqual([dopo.giri.length, dopo.coda(), dopo.aperte()], [0, [], []]);
});

/** Ogni cambio che toglie valore a un permesso rimandato. `prima` prepara la chat, `opzioni` il registro. */
const imposta = (patch) => (s) => s.registro.aggiornaImpostazioni(s.sessionId, patch);
const CAMBI = {
  'permessi più stretti': { cambia: imposta({ permessi: 'Read only' }) },
  'permessi più larghi': { cambia: imposta({ permessi: 'Full access' }) },
  'il permesso di un attrezzo, ritoccato sul posto': { prima: imposta({ permessiPerAttrezzo: { shell: 'chiedi' } }), cambia: imposta({ permessiPerAttrezzo: { shell: 'sempre' } }) },
  'dove girano i comandi': { cambia: (s) => s.registro.doveGiranoIComandi(s.sessionId, 'wsl2') },
  'la fiducia della cartella': { conFiducia: true, cambia: (s) => { s.fiducia.data = false; s.registro.riapplicaFiducia(); return { ok: true }; } },
  'un consenso nuovo da un’altra carta': { cambia: async (s) => {
    const altra = await chiedi(s, { n: 9, interruttore: false, altro: { comandoEsatto: 'echo sempre' } });
    return s.rispondi(altra.id, true, { ...PC, ambito: 'comando' });
  } },
};
for (const [nome, { prima, cambia, conFiducia }] of Object.entries(CAMBI)) {
  test(`E5D-B1 — ${nome}: la carta rimandata si chiude a vista e il sì non usato non vale più`, async (t) => {
    const nuova = async () => {
      const fiducia = { data: true };
      const s = chatNuova(t, conFiducia ? { fiduciaDellaCartellaFn: () => fiducia.data } : {}, { permessi: 'On request' });
      if (prima) assert.equal((await prima(s)).ok, true);
      return { ...s, fiducia };
    };
    const s = await nuova();
    const d = await rimanda(s);
    assert.deepEqual(s.aperte(), [d.id], 'premessa: la carta è aperta');
    assert.equal((await cambia(s)).ok, true);
    assert.deepEqual([s.aperte(), s.chiuse(d.id).map((e) => e.approvato)], [[], [false]]);
    assert.equal((await s.rispondi(d.id, true)).code, 'APPROVAL_NOT_PENDING');

    const u = await nuova();
    const usato = await rimanda(u);
    await u.rispondi(usato.id, true);
    assert.deepEqual(u.coda(), [ORIGINE]);
    assert.equal((await cambia(u)).ok, true);
    assert.deepEqual(u.coda(), [], 'l’avviso non è più vero');
    assert.equal(consuma(u.giri[0], usato).consentito, false);
  });
}

/* Il modo cambia solo a giro fermo: lì un sì non usato non c'è più, resta la carta aperta. */
for (const [da, a] of [['normale', 'piano'], ['piano', 'normale']]) {
  test(`E5D-B1 — da ${da} a ${a}: la carta rimandata, ancora aperta a giro finito, si chiude a vista`, async (t) => {
    const s = chatNuova(t, {}, { permessi: 'On request' });
    if (da === 'piano') {
      await finisci(s);
      assert.equal((await imposta({ modalitaOperativa: 'piano' })(s)).ok, true);
      s.registro.resume(s.sessionId, 'prosegui');
      await finche(() => s.giri.length === 2, 'il giro in Piano');
    }
    const d = await rimanda(s);
    await finisci(s);
    assert.deepEqual(s.aperte(), [d.id], 'premessa: la carta è aperta');
    assert.equal((await imposta({ modalitaOperativa: a })(s)).ok, true);
    assert.deepEqual([s.aperte(), s.chiuse(d.id).map((e) => e.approvato)], [[], [false]]);
    assert.equal((await s.rispondi(d.id, true)).code, 'APPROVAL_NOT_PENDING');
  });
}

test('E5D-B2 — un annuncio senza cambi, o un cambio che non tocca i permessi, non chiude niente', async (t) => {
  const s = chatNuova(t, { fiduciaDellaCartellaFn: () => true }, { permessi: 'On request' });
  const d = await rimanda(s);
  assert.equal((await imposta({ permessi: 'On request' })(s)).ok, true);
  s.registro.riapplicaFiducia();
  assert.equal((await s.registro.comandiNellaConversazione(s.sessionId, true)).ok, true);
  assert.deepEqual(s.aperte(), [d.id]);
  assert.deepEqual(await s.rispondi(d.id, true), { ok: true });
  assert.equal(consuma(s.giri[0], d).consentito, true);
});

const FUORI = {
  'il comando `!` della persona': (s) => s.registro.shell(s.sessionId, 'echo uno'),
  'l’annullo di un file': (s) => s.registro.annullaModifiche(s.sessionId, 'azione-1'),
};
for (const [nome, agisce] of Object.entries(FUORI)) {
  test(`E5D-B3 — ${nome} cambia il mondo: il sì a un comando non vale più; a permesso tardivo spento non conta niente`, async (t) => {
    for (const acceso of [true, false]) {
      const s = chatNuova(t, { permessoTardivoAcceso: acceso, eseguiComandoDirettoFn: async () => ({ ok: true }) });
      const d = await rimanda(s);
      await s.rispondi(d.id, true);
      await agisce(s);
      assert.equal(consuma(s.giri[0], d).consentito, !acceso, `acceso: ${acceso}`);
    }
  });
}
