/*
 * The labels of the two flow tools (`workflow_run`, `workflow_guide`, G1 flows): their fields, out of `app.js`, and their names
 * and descriptions, out of `varie.js` (20/12/2026, size ratchet). Not an area of its own: `index.js` joins `activity.arg.*` to
 * the area `app` and `tools.*` to the area `varie`, so the public keys stay `app.activity.arg.*` and `varie.tools.*`.
 * ⛔ No imports here, and `app.js` / `varie.js` never import this file: the phone extractor loads each dictionary file alone.
 */
export default {
  it: {
    'activity.arg.argomenti': 'argomenti',
    'activity.arg.argomento': 'argomento',
    'activity.arg.programma': 'programma',
    'tools.name.workflowRun': 'avvio di un workflow',
    'tools.name.workflowGuide': 'guida ai workflow',
    'tools.description.workflowRun': 'Fa lavorare più agenti insieme con un programma scritto dal modello: TALOS prima lo prova a vuoto, poi mostra una carta con le fasi, il numero di agenti e il costo previsto. Con l’Accesso pieno parte senza chiedere.',
    'tools.description.workflowGuide': 'Legge come si scrive il programma di un workflow: funzioni, esempi e limiti.',
  },
  en: {
    'activity.arg.argomenti': 'arguments',
    'activity.arg.argomento': 'topic',
    'activity.arg.programma': 'program',
    'tools.name.workflowRun': 'starting a workflow',
    'tools.name.workflowGuide': 'workflow guide',
    'tools.description.workflowRun': 'Puts several agents to work together with a program written by the model: TALOS first tries it without starting anything, then shows a card with the phases, the number of agents and the expected cost. With Full access it starts without asking.',
    'tools.description.workflowGuide': 'Reads how to write the program of a workflow: functions, examples and limits.',
  },
};
