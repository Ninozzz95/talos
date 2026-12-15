/*
 * Galaxy V2, lotto 2, giro 2 (revisione del 06/12, punto 4): le righe che entrano nella chat per le strade dell'affitto tengono anche
 * i campi della Galaxy. Prima saltavano `aggiornaCampiGalaxy`, e su una chat tenuta da un altro TALOS attrezzi in corso e ora
 * dell'ultimo evento restavano vecchi:
 * - le righe dell'ALTRO TALOS adottate dentro un giro di qui (`adottaRigheAltrui`), come RG-01 di affitto-mai-riscrivere-mutanti;
 * - la riga che arriva mentre l'altro tiene la chat e va nel file di attesa (`mettiInAttesa`), come il caso di affitto-attesa-su-disco.
 * Solo cartelle del TEMP (finto, portachiavi in memoria).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';

import { affittiDellArchivio, attendiScritture, attivaAffittiArchivio, disattivaAffittiArchivio } from '../src/session-store.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { CARTELLA_AFFITTI } from '../src/session-lease.mjs';

const cartellaTemp = () => mkdtempSync(join(tmpdir(), 'gaf-'));
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
const altroScrive = (store, id, record) => appendFileSync(join(store, `${id}.jsonl`), record.map((r) => `${JSON.stringify(r)}\n`).join(''));
const affittoDellAltro = (store, id, pid) => {
  mkdirSync(join(store, CARTELLA_AFFITTI), { recursive: true });
  writeFileSync(join(store, CARTELLA_AFFITTI, `${id}.json`), JSON.stringify({ istanza: '99999999-9999-4999-8999-999999999999', pid, host: hostname(), avviatoIl: '2026-12-06T08:00:00.000Z', presoIl: '2026-12-06T08:01:00.000Z', etichetta: 'the other TALOS' }));
};
function registroDi(store, avviaSessioneFn) {
  return createSessionRegistry({
    cartellaStore: store, affittoFraProcessi: { etichetta: 'gaf' }, guardaWorkspaceFn: () => () => {}, ritentaCodaAffittataMs: 60_000,
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    modello: 'm', chiave: 'k', avviaSessioneFn,
  });
}

test('GALAXY-AFFITTO-01 un attrezzo partito nell\'altro TALOS, adottato dentro un giro di qui, è «in corso» nella riga', async (t) => {
  const store = cartellaTemp();
  attivaAffittiArchivio(store, { etichetta: 'gaf', battitoMs: 0, rilascioDopoMs: 0 });
  t.after(() => disattivaAffittiArchivio(store));
  const stato = { id: null, riga: null, adottate: null };
  let fatto;
  const fine = new Promise((ok) => { fatto = ok; });
  const registro = registroDi(store, async (input) => {
    while (!stato.id) await pausa(5);
    input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' });
    await attendiScritture({ cartellaStore: store, sessionId: stato.id });
    altroScrive(store, stato.id, [{ type: 'ToolCallStart', toolCallId: 'altro-1', toolCallName: 'grep', parentMessageId: 'mx', _sequenza: 2 }]);
    input.onEvento({ type: 'CUSTOM', name: 'talos.nota', value: { id: 'nostra' } });
    await attendiScritture({ cartellaStore: store, sessionId: stato.id });
    stato.adottate = registro.esporta(stato.id).eventi.filter((e) => e.type === 'ToolCallStart').map((e) => e.toolCallId);
    stato.riga = registro.elenca().find((s) => s.sessionId === stato.id);
    input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r', outcome: { type: 'success' }, result: { detto: 'ok' } });
    fatto();
    return { ok: true, esito: { detto: 'ok', comeFinita: 'concluso' } };
  });
  t.after(() => registro.chiudi({ attesaMassimaMs: 500 }));
  const { sessionId } = registro.avviaLibero({ cartellaLibera: cartellaTemp(), consegna: 'scrivi', permessi: 'Full access' });
  stato.id = sessionId;
  await fine;
  await registro.attendiAssestamento(sessionId);
  assert.deepEqual(stato.adottate, ['altro-1'], 'premessa: la riga dell\'altro è adottata nella memoria di qui');
  assert.deepEqual(stato.riga.attrezziInCorso, ['grep'], `la riga dice l'attrezzo dell'altro: ${JSON.stringify(stato.riga.attrezziInCorso)}`);
});

test('GALAXY-AFFITTO-02 una riga che arriva mentre l\'altro TALOS tiene la chat (file di attesa) muove ora dell\'ultimo evento e attrezzi', async (t) => {
  const store = cartellaTemp();
  attivaAffittiArchivio(store, { etichetta: 'gaf', battitoMs: 0, rilascioDopoMs: 0 });
  t.after(() => disattivaAffittiArchivio(store));
  const stato = { id: null, onEvento: null };
  let fatto;
  const fine = new Promise((ok) => { fatto = ok; });
  const registro = registroDi(store, async (input) => {
    while (!stato.id) await pausa(5);
    stato.onEvento = input.onEvento; // la chiusura del giro resta in mano a chi l'ha avuta: le righe tardive arrivano da qui
    input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' });
    input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r', outcome: { type: 'success' }, result: { detto: 'ok' } });
    fatto();
    return { ok: true, esito: { detto: 'ok', comeFinita: 'concluso' } };
  });
  t.after(() => registro.chiudi({ attesaMassimaMs: 500 }));
  const { sessionId: id } = registro.avviaLibero({ cartellaLibera: cartellaTemp(), consegna: 'scrivi', permessi: 'Full access' });
  stato.id = id;
  await fine;
  await registro.attendiAssestamento(id);
  await attendiScritture({ cartellaStore: store, sessionId: id });
  affittiDellArchivio(store).rilascia(id);
  affittoDellAltro(store, id, process.pid); // l'altro TALOS (vivo) tiene la chat
  const prima = registro.elenca().find((s) => s.sessionId === id).ultimoEventoAlle;
  assert.ok(Number.isFinite(prima), 'premessa: c\'è l\'ora del giro');
  await pausa(30);
  await stato.onEvento({ type: 'ToolCallStart', toolCallId: 'tardo-1', toolCallName: 'shell', parentMessageId: 'm1' });
  await pausa(20);
  assert.equal(registro.righeInAttesa(id).length, 1, 'premessa: la riga aspetta nel file di attesa');
  const riga = registro.elenca().find((s) => s.sessionId === id);
  assert.ok(riga.ultimoEventoAlle > prima, `l'ora dell'ultimo evento si muove: ${prima} → ${riga.ultimoEventoAlle}`);
  assert.deepEqual(riga.attrezziInCorso, ['shell']);
  /* giro 3 (revisione del giro 2, punto 4): sulla strada tenuta contano anche la fine dell'attrezzo e un giro che parte, non solo ToolCallStart */
  await pausa(5);
  await stato.onEvento({ type: 'ToolCallResult', toolCallId: 'tardo-1', messageId: 'm2', content: 'ok' });
  await pausa(20);
  const dopoRisultato = registro.elenca().find((s) => s.sessionId === id);
  assert.equal(dopoRisultato.attrezziInCorso, undefined, `l'attrezzo finito non è più in corso: ${JSON.stringify(dopoRisultato.attrezziInCorso)}`);
  assert.ok(dopoRisultato.ultimoEventoAlle > riga.ultimoEventoAlle, `ToolCallResult muove l'ora: ${riga.ultimoEventoAlle} → ${dopoRisultato.ultimoEventoAlle}`);
  await stato.onEvento({ type: 'ToolCallStart', toolCallId: 'tardo-2', toolCallName: 'grep', parentMessageId: 'm3' });
  await pausa(5);
  await stato.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r2' });
  await pausa(20);
  const dopoGiro = registro.elenca().find((s) => s.sessionId === id);
  assert.equal(registro.righeInAttesa(id).length, 4, 'premessa: le quattro righe aspettano nel file di attesa');
  assert.equal(dopoGiro.attrezziInCorso, undefined, `un giro che parte svuota gli attrezzi: ${JSON.stringify(dopoGiro.attrezziInCorso)}`);
  assert.ok(dopoGiro.ultimoEventoAlle > dopoRisultato.ultimoEventoAlle, 'RunStarted muove l\'ora');
  /* giro 4 (revisione del giro 3, mutante G2-via-maestra-effimero): un avviso di fine sulla chat tenuta (RunError senza giro aperto qui) è
     effimero, passa dalla strada principale senza numero e non diventa l'ultimo errore della riga */
  await stato.onEvento({ type: 'RunError', code: 'avviso-affitto', message: 'This chat is open in another TALOS' });
  await pausa(20);
  const dopoAvviso = registro.elenca().find((s) => s.sessionId === id);
  assert.equal(registro.righeInAttesa(id).length, 4, 'premessa: l\'avviso non va nel file di attesa');
  assert.equal(dopoAvviso.ultimoErrore, undefined, `l'avviso effimero non è un errore della sessione: ${JSON.stringify(dopoAvviso.ultimoErrore)}`);
});
