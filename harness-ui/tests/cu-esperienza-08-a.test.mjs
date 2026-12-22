/**
 * P08-a: the send review fails CLOSED on an unknown answer from its port. «libero» (send without review) only for the exact
 * values decisioneInvio can return for a free send; the card only for the exact 'chiedi'; anything else stops the run with its
 * own reason and nothing reaches the executor. Same closed lists for the person's choice and the fingerprint at the click.
 * Fake ports only: no mail, no clicks, no network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { creaRevisioneInvio, decisioneInvio } from '../src/computer-use/conferma-invio.mjs';

const { pcNormale: NORMALE, pcAccessoPieno: PIENO } = POLITICHE;
const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const bozza = () => ({ frenoArmato: true, app: 'outlook', titolo: 'Posta', elementi: [
  el('h', 'intestazione', 'Nuovo messaggio'), el('a', 'campo', 'A', { valore: 'marta@onda.example' }), el('m', 'campo', 'Messaggio', { valore: 'ciao' }), el('inv', 'pulsante', 'Invia')] });
const msg = () => ({ complete: true, bccReadable: true, from: 'acquisti@studio.example', app: 'Chrome', origin: 'https://posta.example',
  recipients: [{ role: 'to', name: 'Marta Riva', address: 'marta@onda.example' }],
  subject: 'Preventivo audio', body: 'Buongiorno, in allegato trovate la proposta.', attachments: [] });

// Ten unknown answers; the rejected promise is built at call time so it never floats unhandled.
const SCONOSCIUTI = [() => undefined, () => null, () => 'boh', () => ({ decisione: 'procedi' }), () => Promise.reject(new Error('x')),
  () => 'Procedi', () => ' procedi ', () => 'libero', () => true, () => ['procedi']];

function banco({ pieno = false, leggi = () => msg(), azioni = ['send'], chiedi = null } = {}) {
  const revisione = creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu-p08a-')), 'pending')) });
  const rev = { pieno, revisione, carte: [], letture: 0,
    decidi: (d, { sospetto }) => decisioneInvio(d, { attiva: true, sempre: true, livello: pieno ? 'accesso-pieno' : 'normale', sospetto }),
    leggi: async (s) => { rev.letture += 1; return leggi(rev.letture, s); },
    chiedi: chiedi ?? (async ({ card, approvalToken }) => {
      rev.carte.push(card);
      const action = azioni[rev.carte.length - 1];
      return action ? { requestId: card.requestId, revision: card.revision, fingerprint: card.fingerprint, action, approvalToken } : null;
    }),
    rifiuto: () => {}, lasciaLaMano: () => {} };
  return rev;
}
async function gira(rev, { politica = NORMALE } = {}) {
  const p = { eseguite: [], fine: null };
  let k = 0;
  const porte = {
    guarda: async () => bozza(),
    chiedi: async () => (++k <= 1 ? { azioni: [{ tipo: 'premi', ref: 'inv' }] } : { fine: { riuscito: true } }),
    agisci: async (azione, bersaglio, segnale, partita) => { partita?.(); p.eseguite.push(azione.tipo); return { esito: 'non-verificabile', modo: 'sottofondo', dispatched: true }; },
    bersaglio: (azione, s) => s.elementi.find((e) => e.ref === azione.ref) ?? null,
    chiediPersona: async () => 'si', attendi: async () => {}, emetti: () => {}, adesso: (() => { let t = 0; return () => (t += 10); })(),
    revisioneInvio: rev,
  };
  p.fine = await eseguiCompito({ testoDellaPersona: 'manda la mail a marta@onda.example', politica, porte });
  return p;
}

test('P08A-01 · decidi: ten unknown answers never send and stop with their own reason', async () => {
  for (const politica of [NORMALE, PIENO]) {
    for (const [n, f] of SCONOSCIUTI.entries()) {
      const rev = Object.assign(banco({ pieno: politica === PIENO }), { decidi: f });
      const p = await gira(rev, { politica });
      assert.deepEqual([p.eseguite.length, rev.carte.length, p.fine.esito, p.fine.motivo ?? p.fine.reason],
        [0, 0, 'fermato', 'revisione-risposta-sconosciuta'], `${politica.nome} #${n}`);
    }
  }
});

test('P08A-02 · decidi: the exact known answers still work', async () => {
  for (const d of ['procedi', 'procedi-e-segna']) {
    const rev = Object.assign(banco({ pieno: true }), { decidi: () => d });
    const p = await gira(rev, { politica: PIENO });
    assert.deepEqual([p.eseguite.length, rev.carte.length, rev.letture], [1, 0, 0], `${d} is «libero»: no card, no read`);
  }
  const ferma = Object.assign(banco(), { decidi: () => 'ferma' });
  assert.equal((await gira(ferma)).eseguite.length, 0, 'ferma never sends');
  const rev = banco();
  const p = await gira(rev);
  assert.deepEqual([p.eseguite.length, rev.carte.length, rev.revisione.stato().status], [1, 1, 'dispatched'], 'card + yes + same fingerprint = one send');
});

test('P08A-03 · the person\'s choice: ten unknown answers never send', async () => {
  for (const [n, f] of SCONOSCIUTI.entries()) {
    const rev = banco({ chiedi: async ({ card }) => { rev.carte.push(card); return f(); } });
    const p = await gira(rev);
    assert.deepEqual([p.eseguite.length, rev.carte.length], [0, 1], `#${n}`);
    assert.notEqual(rev.revisione.stato().status, 'dispatched');
  }
});

test('P08A-04 · the fingerprint at the click: ten unknown reads and ten unknown checks never send', async () => {
  for (const [n, f] of SCONOSCIUTI.entries()) {
    const rev = banco({ leggi: (k) => (k === 1 ? msg() : f()) });
    const p = await gira(rev);
    assert.equal(p.eseguite.length, 0, `read #${n}`);
    const rev2 = banco();
    rev2.revisione = { ...rev2.revisione, primaDellInvio: f };
    const p2 = await gira(rev2);
    assert.equal(p2.eseguite.length, 0, `check #${n}`);
  }
});
