/*
 * The second fake conversation of the interface bench: the same 2,000 messages as the long one, but with what a real working
 * session leaves behind (permissions, steps of the plan, written files, shell runs, sub-agents, one artifact). A chat made only
 * of prose hides the cost of the cards.
 */
import { applicaPassi, EVENTO_PASSI } from '../../src/passi-del-giro.mjs';

/* One recipe every eight turns, so each kind comes back 125 times in 1,000 turns. */
const RICETTE = ['prosa', 'lettura', 'permesso', 'passi', 'scrittura', 'shell', 'sottoagente', 'lettura'];
const PASSI = ['Leggo la configurazione', 'Correggo il calcolo', 'Lancio le prove'];

/** @returns {{ eventi: object[], messaggi: object[] }} events without `_sequenza` (the bench numbers them) */
export function eventiMisti({ id, giri, prosa, risposta }) {
  const eventi = []; const messaggi = []; const aCheOra = Date.UTC(2026, 10, 2);
  const attrezzo = (nome, i, argomenti, esito, inMezzo = []) => {
    const toolCallId = `${id}-${nome}${i}`;
    eventi.push({ type: 'ToolCallStart', toolCallId, toolCallName: nome }, { type: 'ToolCallArgs', toolCallId, delta: JSON.stringify(argomenti) }, { type: 'ToolCallEnd', toolCallId },
      ...inMezzo, { type: 'ToolCallResult', messageId: `${toolCallId}-e`, toolCallId, content: esito, role: 'tool' });
  };
  const file = (i) => {
    const prima = `${prosa(i, 9)}\n${prosa(i + 1, 9)}\n`; const percorso = `src/file${i}.js`;
    return { percorso, delta: { type: 'StateDelta', delta: [{ op: 'replace', path: `/file/${percorso}`, prima, value: `${prima}${prosa(i + 2, 9)}\n` }] } };
  };
  const fai = {
    prosa: () => {},
    lettura: (i) => attrezzo('leggi', i, { percorso: `src/file${i}.js` }, prosa(i, 60)),
    permesso: (i) => {
      const requestId = `${id}-p${i}`; const comando = `npm run controlla-${i}`;
      attrezzo('shell', i, { comando }, `${prosa(i, 20)}\nexit 0`, [
        { type: 'ApprovalRequested', requestId, azione: { tipo: 'shell', comando, toolCallId: `${id}-shell${i}` } },
        { type: 'ApprovalResolved', requestId, approvato: true, ambito: 'una-volta' }]);
    },
    passi: (i) => {
      let stato = { revisione: 0, voci: [] };
      for (let p = 0; p <= PASSI.length; p += 1) {
        const voci = PASSI.map((testo, k) => ({ testo: `${testo} ${i}`, stato: k < p ? 'completed' : k === p ? 'in_progress' : 'pending' }));
        ({ stato } = applicaPassi(stato, { voci }, aCheOra + i * 60_000 + p * 5_000));
        eventi.push({ type: 'CUSTOM', name: EVENTO_PASSI, value: stato });
      }
    },
    scrittura: (i) => { const f = file(i); attrezzo('scrivi', i, { percorso: f.percorso, contenuto: prosa(i, 27) }, 'scritto', [f.delta]); eventi.push({ type: 'WorkspaceChanged', percorsi: [f.percorso] }); },
    shell: (i) => attrezzo('shell', i, { comando: `node prova-${i}.mjs` }, `${Array.from({ length: 12 }, (_, r) => prosa(i + r, 8)).join('\n')}\nexit 0`),
    sottoagente: (i) => attrezzo('delega_sottotask', i, { task: `Controlla ${prosa(i, 6)}` }, prosa(i, 40)),
  };
  for (let i = 0; i < giri; i += 1) {
    const consegna = `Domanda ${i}: ${prosa(i, 12)}?`; const testo = risposta(i);
    eventi.push({ type: 'RunStarted', input: i ? { consegna, seguito: true } : { consegna } });
    fai[RICETTE[i % RICETTE.length]](i);
    if (i === Math.floor(giri / 2)) eventi.push({ type: 'ArtifactCreated', messageId: `${id}-r${i}`, id: `${id}-artefatto`, titolo: 'Rapporto del banco', versione: 1 });
    eventi.push({ type: 'TextMessageContent', messageId: `${id}-r${i}`, delta: testo }, { type: 'TextMessageEnd', messageId: `${id}-r${i}` }, { type: 'RunFinished' });
    messaggi.push({ role: 'user', content: consegna }, { role: 'assistant', content: testo });
  }
  return { eventi, messaggi };
}
