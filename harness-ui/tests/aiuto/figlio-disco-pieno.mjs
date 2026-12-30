/*
 * One chat in a plain Node process (never inside the test runner, which would take the unhandled rejection itself) while the disk
 * refuses ONE durable record. The refusal is made here, by `registraRigaFn`: no real disk is ever filled.
 *
 * node figlio-disco-pieno.mjs <case> <store folder> <work folder>
 * Prints `ESITO {json}` and leaves with 0 only when the case went through. The folders belong to the test, which removes them.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { impronta } from '../../src/blocchi/impronta.mjs';
import { catalogoBlocchiDaAmbiente } from '../../src/blocchi/prompt-del-catalogo.mjs';
import { createSessionRegistry } from '../../src/session-registry.mjs';
import { attendiScritture, attivaAffittiArchivio, disattivaAffittiArchivio, elencaSessioniPersistite, registraRiga } from '../../src/session-store.mjs';

const [, , caso, cartellaStore, cartellaLibera] = process.argv;
const rifiutate = [];
let daRifiutare = null;
const registraRigaFn = (argomenti, ...resto) => {
  if (daRifiutare && argomenti?.record?.type === 'CUSTOM' && argomenti.record.name === daRifiutare) {
    rifiutate.push(argomenti.record.name);
    return Promise.reject(Object.assign(new Error(`ENOSPC: no space left on device, write '${cartellaStore}' CONTENUTO-SEGRETO`), { code: 'ENOSPC' }));
  }
  return registraRiga(argomenti, ...resto);
};
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const finche = async (vero, cosa) => {
  const fine = Date.now() + 15_000;
  while (!vero()) { if (Date.now() > fine) throw new Error(`never happened: ${cosa}`); await pausa(5); }
};
/* a rejection nobody handles ends the process before the next turn of the event loop: a few turns are enough to see it */
const lasciaCadere = async () => { for (let i = 0; i < 5; i += 1) await pausa(5); };

const conRicarica = caso === 'ricarica';
const affitti = conRicarica ? attivaAffittiArchivio(cartellaStore, { etichetta: 'this test', battitoMs: 0, rilascioDopoMs: 0 }) : null;
const cancello = { chiuso: false, apri: null, entrate: 0 };
const giri = [];
const creazione = { type: 'CUSTOM', name: 'talos.creazione.prova', value: { testo: 'CONTENUTO-SEGRETO' } };
const registro = createSessionRegistry({
  cartellaStore, modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, registraRigaFn,
  ...(conRicarica ? { affittoFraProcessi: { etichetta: 'this test' } } : {}),
  catalogoBlocchi: catalogoBlocchiDaAmbiente({}), blocchiViviPerNuoveFn: () => true,
  ospiteCreazioniFn: async (_argomenti, opzioni) => { opzioni.onEvento({ ...creazione }); return { ok: true }; },
  preparaEsecuzioneLiberaFn: (_c, { cartellaLibera: c, consegna }) => ({ cartella: c, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
  async elencaSessioniPersistiteFn(opzioni) {
    if (cancello.chiuso) { cancello.entrate += 1; await new Promise((r) => { cancello.apri = r; }); }
    return elencaSessioniPersistite(opzioni);
  },
  avviaSessioneFn: (input) => new Promise((risolvi) => {
    const n = giri.length;
    giri.push({ input, concludi() {
      input.onEvento({ type: 'RunFinished', threadId: `t${n}`, runId: `r${n}`, outcome: { type: 'success' }, result: { detto: 'ok' } });
      /* a real conversation: with an empty one `resume` answers `no-conversation-to-resume` and no second turn ever starts */
      risolvi({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: input.task?.consegna ?? 'lavora' }, { role: 'assistant', content: 'ok' }] } });
    } });
    input.onEvento({ type: 'RunStarted', threadId: `t${n}`, runId: `r${n}` });
  }),
});
const { sessionId } = registro.avviaLibero({ cartellaLibera, consegna: 'lavora', permessi: 'Full access' });
await finche(() => giri.length === 1, 'the first turn');
const { input } = giri[0];
const processoFinito = () => {
  input.onEvento({ type: 'ToolCallStart', toolCallId: 's1', toolCallName: 'shell' });
  input.onEvento({ type: 'ToolCallResult', toolCallId: 's1', content: 'ok' });
};
const durevole = (name) => input.onEvento({ type: 'CUSTOM', name, value: { testo: 'CONTENUTO-SEGRETO' } }, { durable: true });
const esito = {};

const casi = {
  /* the person removes a finished process: `void broadcast(...)` */
  async togli() {
    processoFinito();
    daRifiutare = 'talos.processo-tolto';
    esito.tolto = registro.togliProcesso(sessionId, 's1');
  },
  /* the same, with nothing refused: the bench itself leaves with 0 */
  async sano() {
    processoFinito();
    esito.tolto = registro.togliProcesso(sessionId, 's1');
  },
  /* the record of a creation, from the turn and from the menu */
  async creazione() {
    daRifiutare = creazione.name;
    await input.onCreazioniFn({ action: 'propose' });
    await lasciaCadere();
    await registro.richiediRipristinoCreazione(sessionId, { id: 'crz_prova1', versione: 1, impronta: 'x' });
  },
  /* a block announced before its text: it waits, and `riprovaV1InAttesa` delivers it when the text arrives */
  async v1() {
    const sorgente = readFileSync(new URL('../fixtures/blocchi/01-tabella.txt', import.meta.url), 'utf8').trim();
    daRifiutare = 'talos.blocco.versione';
    input.onEvento({ type: 'CUSTOM', name: daRifiutare, value: { blocco: 'b1', versione: 1, sorgente, origine: 'modello', impronta: impronta(sorgente) } }, { durable: true });
    esito.primaDelTesto = rifiutate.length;
    input.onEvento({ type: 'TextMessageStart', messageId: 'm1', role: 'assistant' });
    input.onEvento({ type: 'TextMessageContent', messageId: 'm1', delta: `\`\`\`talos-blocco\n${sorgente}\n\`\`\`\n` });
    input.onEvento({ type: 'TextMessageEnd', messageId: 'm1' });
  },
  /* a late record while the chat is being read again from the disk */
  async ricarica() {
    await attendiScritture({ cartellaStore });
    affitti.rilascia(sessionId);
    appendFileSync(join(cartellaStore, `${sessionId}.jsonl`), `${JSON.stringify({ tipo: 'nota-altrove', n: 1 })}\n`);
    cancello.chiuso = true;
    giri[0].concludi();
    await finche(() => cancello.entrate > 0, 'the reload from the disk');
    esito.inRicarica = registro.inRicarica(sessionId);
    daRifiutare = 'talos.prova';
    durevole(daRifiutare);
    esito.primaDellaFine = rifiutate.length;
    cancello.chiuso = false;
    cancello.apri();
    await registro.allineaSessione(sessionId, { scrivere: false });
    await finche(() => rifiutate.length > 0, 'the late record reached the disk');
  },
  /* a record born inside a listener of the end of the turn: it waits in line behind that end */
  async fila() {
    daRifiutare = 'talos.prova';
    const smetti = registro.iscriviti(sessionId, (e) => {
      if (e.type !== 'RunFinished') return;
      durevole(daRifiutare);
      esito.dentroIlTerminale = rifiutate.length;
    });
    giri[0].concludi();
    smetti?.();
  },
};

await casi[caso]();
await lasciaCadere();
daRifiutare = null;

/* the chat still works: one more turn starts and ends */
if (giri.length === 1 && caso !== 'ricarica' && caso !== 'fila') giri[0].concludi();
await finche(() => registro.elenca().find((s) => s.sessionId === sessionId)?.conclusa !== false, 'the first turn over');
let ripresa;
const fine = Date.now() + 15_000;
do { ripresa = registro.resume(sessionId, 'ancora'); if (ripresa?.erroreAvvio) await pausa(10); } while (ripresa?.erroreAvvio && Date.now() < fine);
if (ripresa?.erroreAvvio) throw new Error(`the second turn was refused: ${ripresa.reason ?? ripresa.code ?? ripresa.erroreAvvio}`);
esito.ripresa = 'ok';
await finche(() => giri.length === 2, 'the second turn');
giri[1].concludi();
await lasciaCadere();

esito.rifiutate = rifiutate.length;
await registro.chiudi({ attesaMassimaMs: 2_000 });
await attendiScritture({ cartellaStore });
if (affitti) disattivaAffittiArchivio(cartellaStore);
console.log(`ESITO ${JSON.stringify(esito)}`);
process.exit(0);
