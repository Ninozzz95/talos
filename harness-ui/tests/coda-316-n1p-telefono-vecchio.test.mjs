/*
 * Riga 316 — un telefono collegato che non conosce le carte rimandate. L'app pubblica, dopo un messaggio, mostra una carta rimandata senza
 * poterle dare un sì valido: finché è collegata a quella chat, il permesso ferma il giro come prima. Registro, disco, gestore HTTP e
 * operazioni remote sono veri; solo il nucleo è finto, e nessun comando parte mai.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { CAPACITA_DEI_CLIENT, capacitaDichiarate } from '../src/capacita-dei-client.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { iscriviConRigiocata } from '../src/iscrizione-sessione.mjs';
import { azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { creaOperazioni } from '../src/remoto/operazioni.mjs';
import { unTelefonoVecchioGuarda } from '../src/session-registry-permesso-tardivo.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const CAPACE = ['permesso-tardivo'];
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const unPo = async (volte = 30) => { for (let i = 0; i < volte; i += 1) await respiro(); };
const finche = async (fatto, che) => { for (let i = 0; i < 600; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}

function banco(t) {
  const store = cartellaDiProva('coda316tel-store-'), progetto = cartellaDiProva('coda316tel-progetto-');
  t.after(async () => { await attendiScritture({ cartellaStore: store }).catch(() => {}); rimuoviCartellaDiProva(store); rimuoviCartellaDiProva(progetto); });
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: store, permessoTardivoAcceso: true,
    bloccateDelDispositivoFn: async () => [],
    avviaSessioneFn: (input) => {
      giri.push(input);
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return new Promise(() => {});
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
  });
  const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro });
  const operazioni = creaOperazioni({ chiama: creaChiamataInterna({ httpApp, porta: 4999 }), sessionRegistry: registro, iscriviConRigiocata });
  const { sessionId } = registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', permessi: 'On request' });
  const eventi = [];
  registro.iscriviti(sessionId, (e) => eventi.push(e)); // la finestra del PC, che non dichiara niente
  /** Un telefono vero: ogni connessione ha le sue iscrizioni, e passa solo dalle operazioni remote. */
  const telefono = (id) => {
    const iscrizioni = new Map();
    const contesto = { dispositivo: { id, nome: id }, iscrizioni, iscrivi: (sub, chiudi) => { iscrizioni.set(sub, chiudi); return async () => {}; } };
    const esegui = (op, args) => operazioni.esegui(op, { sessionId, ...args }, contesto);
    return { apre: (altro = {}) => esegui('session.events', { sub: 'chat', ...altro }), chiude: () => esegui('session.unsubscribe', { sub: 'chat' }),
      approva: (requestId) => esegui('session.approve', { corpo: { requestId, approvato: true } }) };
  };
  return { registro, giri, eventi, sessionId, telefono };
}

async function chiedi(b) {
  const domanda = { tipo: 'shell', toolCallId: 'c1', comando: 'comando 1' };
  const azione = await azioneDellaCarta({ domanda, chiamata: { toolCallId: 'c1', nome: 'shell', argomenti: { command: 'echo 1' } }, cartella: 'C:/progetto',
    modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => assert.fail('nessun percorso'), impronta: () => assert.fail('nessun file') });
  const d = { esito: undefined };
  void b.giri[0].chiediApprovazioneFn(domanda, { azioneTardiva: azione }).then((esito) => { d.esito = esito; });
  await finche(() => { d.id = b.eventi.findLast((e) => e.type === 'ApprovalRequested')?.requestId; return d.id; }, 'la carta è a schermo');
  return d;
}
const scrive = (b) => b.registro.accodaMessaggio(b.sessionId, 'intanto');
async function siRimanda(b, d) {
  await scrive(b);
  await finche(() => d.esito !== undefined, 'il permesso è rimandato');
  assert.equal(d.esito.rimandata, true);
}
async function restaFermo(b, d) {
  await scrive(b);
  await unPo();
  assert.equal(d.esito, undefined, 'il giro aspetta la risposta alla carta');
  assert.equal(b.eventi.some((e) => e.type === 'ApprovalResolved'), false, 'la carta è ancora aperta');
}

test('TEL-01 — un telefono che non dichiara la capacità: il permesso ferma il giro, e il suo sì semplice vale', async (t) => {
  const b = banco(t), vecchio = b.telefono('vecchio');
  await vecchio.apre();
  const d = await chiedi(b);
  await restaFermo(b, d);
  await vecchio.approva(d.id);
  await finche(() => d.esito !== undefined, 'il sì del telefono arriva al giro');
  assert.ok(d.esito === true || d.esito?.approvato === true || d.esito?.consentito === true, `il sì vale: ${JSON.stringify(d.esito)}`);
  assert.notEqual(d.esito?.rimandata, true);
  assert.deepEqual(b.eventi.filter((e) => e.type === 'ApprovalResolved').map((e) => [e.requestId, e.approvato, e.tardiva]), [[d.id, true, undefined]]);
});

test('TEL-02 — un telefono che dichiara la capacità: il permesso si rimanda', async (t) => {
  const b = banco(t);
  await b.telefono('nuovo').apre({ capacita: CAPACE });
  await siRimanda(b, await chiedi(b));
});

test('TEL-03 — nessun telefono: la finestra del PC non dichiara niente e il permesso si rimanda', async (t) => {
  const b = banco(t);
  await siRimanda(b, await chiedi(b));
});

test('TEL-04 — due telefoni, uno solo vecchio: il permesso ferma il giro', async (t) => {
  const b = banco(t);
  await b.telefono('vecchio').apre();
  await b.telefono('nuovo').apre({ capacita: CAPACE });
  await restaFermo(b, await chiedi(b));
});

test('TEL-05 — il telefono vecchio si scollega prima del messaggio: il permesso si rimanda', async (t) => {
  const b = banco(t), vecchio = b.telefono('vecchio');
  await vecchio.apre();
  const d = await chiedi(b);
  assert.equal((await vecchio.chiude()).chiusa, true);
  await siRimanda(b, d);
});

const MALFORMATE = { sconosciuta: ['permesso-futuro'], maiuscola: ['Permesso-Tardivo'], numero: 7, nulla: null, oggetto: { 'permesso-tardivo': true },
  annidata: [['permesso-tardivo']], 'che non diventa testo': [{ toString: 1, valueOf: 1 }] };
for (const [nome, capacita] of Object.entries(MALFORMATE)) {
  test(`TEL-06 — capacità ${nome}: vale come un telefono vecchio, e la chat si apre lo stesso`, async (t) => {
    const b = banco(t);
    await b.telefono('strano').apre({ capacita });
    await restaFermo(b, await chiedi(b));
  });
}

const FINTI_SEGNI = ['dispositivo-remoto', 'Symbol(dispositivo-remoto)', 'daDispositivo'];
test('TEL-07 — un telefono non può togliersi il segno di dispositivo', async (t) => {
  const b = banco(t);
  await b.telefono('furbo').apre({ daDispositivo: false, daFinestraPC: true, capacita: FINTI_SEGNI });
  await restaFermo(b, await chiedi(b));
});

test('TEL-08 — chi si collega dal PC non può darsi il segno di dispositivo', async (t) => {
  const b = banco(t);
  t.after(iscriviConRigiocata({ sessionRegistry: b.registro, sessionId: b.sessionId, manda: () => {}, capacita: FINTI_SEGNI.join(',') }));
  await siRimanda(b, await chiedi(b));
  assert.deepEqual([...capacitaDichiarate([...FINTI_SEGNI, ...CAPACITA_DEI_CLIENT])], [...CAPACITA_DEI_CLIENT], 'passa solo la lista chiusa');
});

test('TEL-09 — se il controllo non riesce, il permesso non si rimanda', () => {
  const guasto = () => { throw new Error('guasto di prova'); };
  assert.equal(unTelefonoVecchioGuarda({ ascoltatori: new Set([() => {}]) }, guasto), true);
  assert.equal(unTelefonoVecchioGuarda({ ascoltatori: new Set() }, guasto), false, 'nessuno guarda');
});
