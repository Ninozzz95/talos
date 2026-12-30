/*
 * conversazioni-per-il-modello.test.mjs — decisione owner 27/09 (memoria `decisioni-owner-capacita-sezioni-27-09`, punto 3):
 *   Conversazioni + Board in un attrezzo a quattro forme come `session_search` di Hermes. Gli eventi hanno la forma VERA
 *   del journal (misurata sulla sessione 56066b64: RunStarted.input.consegna, TextMessage* per messageId, ToolCall*).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIMITI_CONVERSAZIONI, cercaConversazioni, leggiConversazione, messaggiDaEventi, sfogliaConversazioni, statoDellaConversazione,
} from '../src/conversazioni-per-il-modello.mjs';

const giro = (consegna, risposta, id) => [
  { type: 'RunStarted', input: { consegna } },
  { type: 'TextMessageStart', messageId: id },
  ...risposta.match(/.{1,7}/gsu).map((delta) => ({ type: 'TextMessageContent', messageId: id, delta })),
  { type: 'TextMessageEnd', messageId: id },
  { type: 'RunFinished', outcome: { type: 'success' } },
];
const riga = (sessionId, extra = {}) => ({
  sessionId, taskId: 'workspace', nome: `Sessione ${sessionId}`, avviataAlle: '2026-09-20T10:00:00.000Z', ultimaRispostaAlle: null,
  conclusa: true, interrotta: false, ultimoEsito: 'successo', motivoChiusura: 'fine-lavoro', padreId: null, modello: 'z-ai/glm-5.3-flash', ...extra,
});

const SALUTO = [
  ...giro('cosa fa saluto?', 'Esporta una funzione che restituisce «Ciao, nome!».', 'm1'),
  { type: 'ToolCallStart', toolCallId: 't1', toolCallName: 'leggi' },
  { type: 'ToolCallArgs', toolCallId: 't1', delta: '{"percorso":"saluto.js"}' },
  { type: 'ToolCallResult', toolCallId: 't1', content: 'export const saluto = (nome) => `Ciao, ${nome}!`;' },
  { type: 'ReasoningMessageContent', messageId: 'r1', delta: 'penso alla funzione zanzibar' },
  ...giro('rendila un file html interattivo', 'Ecco Saluto Enterprise Edition, un artefatto HTML.', 'm2'),
];
const VOCI = [
  { riga: riga('a-saluto', { nome: 'Saluto enterprise', ultimaRispostaAlle: '2026-09-27T10:30:00.000Z', usageSessione: { prompt_tokens: 40_000, completion_tokens: 2_000, giri: 3 }, giriFermati: 1, cartella: 'C:/prova/progetto' }), eventi: SALUTO },
  { riga: riga('b-auto', { nome: 'Rapporto notturno', senzaInterfaccia: true, ultimaRispostaAlle: '2026-09-27T11:00:00.000Z' }), eventi: giro('scrivi il rapporto html', 'Rapporto html scritto.', 'm3') },
  { riga: riga('c-figlia', { padreId: 'a-saluto', ultimaRispostaAlle: '2026-09-27T12:00:00.000Z' }), eventi: giro('sotto-compito html', 'fatto html', 'm4') },
  { riga: riga('d-corrente', { conclusa: false, ultimaRispostaAlle: '2026-09-27T12:30:00.000Z' }), eventi: giro('che memorie ho? html', '…', 'm5') },
  { riga: riga('e-attesa', { conclusa: false, inAttesaDomanda: true, ultimaRispostaAlle: '2026-09-26T09:00:00.000Z' }), eventi: [] },
];
const righe = VOCI.map((v) => v.riga);

test('CONVERSAZIONI-01 — i messaggi dal journal: persona, modello, una riga per attrezzo; il ragionamento resta fuori', () => {
  const m = messaggiDaEventi(SALUTO);
  assert.deepEqual(m.map((x) => [x.n, x.ruolo]), [[1, 'person'], [2, 'model'], [3, 'tool'], [4, 'person'], [5, 'model']]);
  assert.equal(m[1].testo, 'Esporta una funzione che restituisce «Ciao, nome!».', 'i pezzi del messaggio si ricompongono');
  assert.match(m[2].testo, /^leggi \{"percorso":"saluto\.js"\} → export const saluto/u);
  assert.ok(!m.some((x) => x.testo.includes('zanzibar')), 'il ragionamento non entra');
});

/* Riga 137 (22/12/2026): un'ALTRA chat si legge con le chiavi coperte; quella in corso resta com'è, byte per byte. */
const CHIAVE_FINTA = `sk-ant-api03-${'aB3dE5fG7h'.repeat(5)}`;
const chatConChiavi = (chiave) => [
  ...giro(`usa la chiave ${chiave} per saluto`, `ho messo ${chiave} nel file`, 'k1'), // il modello la scrive a pezzi di 7 caratteri
  { type: 'ToolCallStart', toolCallId: 'k', toolCallName: 'bash' },
  // a cavallo dei tagli: 160 caratteri per gli argomenti, 200 per il risultato
  { type: 'ToolCallArgs', toolCallId: 'k', delta: `{"comando":"${'x '.repeat(65)}${chiave.slice(0, 20)}` },
  { type: 'ToolCallArgs', toolCallId: 'k', delta: `${chiave.slice(20)}"}` },
  { type: 'ToolCallResult', toolCallId: 'k', content: `${'y '.repeat(90)}${chiave} fine` },
];

test('RIGA 137 — persona, modello, argomenti e risultati di un altra chat: la chiave è coperta prima del taglio', () => {
  const voce = { riga: riga('k-chiavi', { nome: `prova ${CHIAVE_FINTA}` }), eventi: chatConChiavi(CHIAVE_FINTA) };
  const letta = leggiConversazione(voce, { conversation_id: 'k-chiavi', correnteId: 'd-corrente' });
  const cercata = cercaConversazioni([voce], { query: 'chiave saluto', correnteId: 'd-corrente' });
  const sfogliata = sfogliaConversazioni([voce.riga], { correnteId: 'd-corrente' });
  for (const [nome, testo] of Object.entries({ letta, cercata, sfogliata })) assert.ok(!testo.includes('sk-ant-api03'), `${nome}: ${testo}`);
  assert.match(letta, /#1 person: usa la chiave \[redacted\] per saluto/u);
  assert.match(letta, /#2 model: ho messo \[redacted\] nel file/u);
  assert.match(letta, /#3 tool: bash .*\[redacted\].* → y y .*\[redacted\]/u, 'argomenti e risultato');
  assert.match(cercata, /message #1 \(person\): usa la chiave \[redacted\] per saluto/u);
});

test('RIGA 137 — la chat in corso non passa dalla maschera: il modello ritrova il testo vero', () => {
  const voce = { riga: riga('d-corrente', { conclusa: false }), eventi: chatConChiavi(CHIAVE_FINTA) };
  const letta = leggiConversazione(voce, { conversation_id: 'd-corrente', correnteId: 'd-corrente', this_conversation: true });
  assert.equal(letta.split(CHIAVE_FINTA).length - 1, 4, 'persona, modello, argomenti e risultato, interi');
  assert.ok(!letta.includes('[redacted]'));
  const cercata = cercaConversazioni([voce], { query: 'chiave saluto', correnteId: 'd-corrente', this_conversation: true });
  assert.ok(cercata.includes(CHIAVE_FINTA));
});

test('CONVERSAZIONI-02 — SFOGLIA è la Board: dalla più recente, stato come la Board, niente figlie né la corrente', () => {
  const out = sfogliaConversazioni(righe, { correnteId: 'd-corrente' });
  assert.match(out, /^Conversations: showing 3 of 3, most recent first\./u);
  const ordine = [...out.matchAll(/— id (\S+)/gu)].map((x) => x[1]);
  assert.deepEqual(ordine, ['b-auto', 'a-saluto', 'e-attesa']);
  assert.match(out, /\[Saluto enterprise\]\(talos:\/\/conversazione\/a-saluto\) — done · model z-ai\/glm-5\.3-flash · 4 turns · 42\.0k tokens · closed: finished the work/u);
  assert.match(out, /Rapporto notturno.*automation/u);
  assert.match(out, /a-saluto\) — [^\n]*· project progetto — id a-saluto/u, 'il nome della cartella, non il percorso');
  assert.match(sfogliaConversazioni([riga('w', { cartella: 'C:\\Users\\x\\Progetto Win\\' })]), /· project Progetto Win — id w/u, 'anche coi separatori di Windows');
  assert.doesNotMatch(out, /C:\/prova/u, 'il percorso intero non esce');
  assert.match(out, /\(talos:\/\/conversazione\/e-attesa\) — waiting for the person/u);
  assert.equal(statoDellaConversazione(VOCI[4].riga), 'waiting for the person');
});

test('CONVERSAZIONI-03 — SFOGLIA coi filtri: stato e cartella; uno stato sconosciuto si dice', () => {
  assert.match(sfogliaConversazioni(righe, { status: 'waiting' }), /showing 1 of 1[\s\S]*e-attesa/u);
  assert.match(sfogliaConversazioni(righe, { folder: 'c:\\prova' }), /showing 1 of 1[\s\S]*a-saluto/u);
  assert.match(sfogliaConversazioni(righe, { status: 'dormiente' }), /unknown status «dormiente»/u);
  assert.match(sfogliaConversazioni(righe, { status: 'error' }), /No conversation matches these filters/u);
  assert.equal(sfogliaConversazioni([], {}), 'There are no other conversations yet.');
});

test('CONVERSAZIONI-04 — CERCA per parole: estratto del messaggio migliore, automazioni in coda, figlia e corrente escluse', () => {
  const out = cercaConversazioni(VOCI, { query: 'html', correnteId: 'd-corrente', limit: 10 });
  const ordine = [...out.matchAll(/— id (\S+)/gu)].map((x) => x[1]);
  assert.deepEqual(ordine, ['a-saluto', 'b-auto'], 'l’automazione, più recente, va in coda; figlia e corrente non ci sono');
  assert.match(out, /message #4 \(person\): rendila un file html interattivo/u);
  assert.equal(cercaConversazioni(VOCI, { query: '*' }), null, '«*» vuol dire sfogliare');
  assert.equal(cercaConversazioni(VOCI, { query: '' }), null);
});

test('CONVERSAZIONI-05 — AL CONTRARIO: una parola che non c’è non trova niente e lo dice; il ragionamento non si cerca', () => {
  assert.match(cercaConversazioni(VOCI, { query: 'zanzibar' }), /^No conversation contains «zanzibar»\. Try other or fewer words/u);
});

test('CONVERSAZIONI-06 — LEGGI a pagine e SCORRI intorno a un messaggio; la corrente e le figlie non si leggono', () => {
  const tutta = leggiConversazione(VOCI[0], { conversation_id: 'a-saluto' });
  assert.match(tutta, /^Conversation \[Saluto enterprise\]\(talos:\/\/conversazione\/a-saluto\) — done · model z-ai\/glm-5\.3-flash · 5 messages\./u);
  assert.match(tutta, /#1 person: cosa fa saluto\?/u);
  assert.match(tutta, /Showing messages 1-5 of 5: the end of the conversation\./u);
  const intorno = leggiConversazione(VOCI[0], { conversation_id: 'a-saluto', around_message: 4, window: 1 });
  assert.match(intorno, /Showing messages 3-5 of 5, around #4\./u);
  assert.doesNotMatch(intorno, /#1 person/u);
  assert.match(leggiConversazione(VOCI[3], { conversation_id: 'd-corrente', correnteId: 'd-corrente' }), /that is the current conversation/u);
  assert.match(leggiConversazione(VOCI[2], { conversation_id: 'c-figlia' }), /no conversation with id «c-figlia»/u);
  assert.match(leggiConversazione(null, { conversation_id: 'x' }), /no conversation with id «x»/u);
});

test('CONVERSAZIONI-07 — i tetti: un messaggio lungo si taglia dicendo quanto manca, la pagina si ferma e dice da dove continuare', () => {
  const lungo = 'parola '.repeat(1_000); // 7.000 caratteri
  const eventi = [];
  for (let i = 0; i < 8; i += 1) eventi.push(...giro(`domanda ${i}`, lungo, `l${i}`));
  const voce = { riga: riga('f-lunga'), eventi };
  const pagina = leggiConversazione(voce, { conversation_id: 'f-lunga' });
  assert.match(pagina, /\[4999 more characters\]/u, 'lettura: 2.000 per messaggio (6.999 caratteri, tolto lo spazio finale)');
  const fine = /Showing messages 1-(\d+) of 16\. Continue with from=(\d+)\./u.exec(pagina);
  assert.ok(fine, pagina.slice(-200));
  assert.equal(Number(fine[2]), Number(fine[1]) + 1);
  assert.ok(pagina.length < LIMITI_CONVERSAZIONI.caratteriPerPagina + 3_000);
  const scorrendo = leggiConversazione(voce, { conversation_id: 'f-lunga', around_message: 2, window: 1 });
  assert.match(scorrendo, /#2 model: (parola ){20}/u);
  assert.doesNotMatch(scorrendo.split('\n').find((l) => l.startsWith('#2')), /more characters/u, 'scorrendo 7.000 caratteri stanno interi');
});

test('CONVERSAZIONI-08 — quando: l’età come la Board e l’orario marcato UTC (il modello aveva detto «ieri» di un’ora prima)', async () => {
  const { quando } = await import('../src/conversazioni-per-il-modello.mjs');
  const adesso = Date.parse('2026-09-27T12:30:00.000Z');
  assert.equal(quando('2026-09-27T10:30:00.000Z', adesso), '2 hours ago (2026-09-27 10:30 UTC)');
  assert.equal(quando('2026-09-27T12:29:30.000Z', adesso), 'just now (2026-09-27 12:29 UTC)');
  assert.equal(quando('2026-09-27T12:25:00.000Z', adesso), '5 minutes ago (2026-09-27 12:25 UTC)');
  assert.equal(quando('2026-09-24T12:30:00.000Z', adesso), '3 days ago (2026-09-24 12:30 UTC)');
  assert.equal(quando('non una data', adesso), '');
  const board = sfogliaConversazioni([riga('x', { ultimaRispostaAlle: '2026-09-27T10:30:00.000Z' })], { adesso });
  assert.match(board, /· last activity 2 hours ago \(2026-09-27 10:30 UTC\) — id x/u);
});

// C3 tappa 4 (09/10/2026, review Y-4B-1 del bugfixer): una delega in pausa non è un «error» per il modello; al contrario un
// errore vero resta «error» e una fermata resta «stopped by the person».
test('C3-CONVERSAZIONE-PAUSA — a paused delegation reads «paused» to the model, not «error»', () => {
  const base = { conclusa: true, interrotta: false, ultimoEsito: 'errore' };
  assert.equal(statoDellaConversazione({ ...base, motivoChiusura: 'in-pausa' }), 'paused');
  assert.equal(statoDellaConversazione({ ...base, motivoChiusura: 'errore' }), 'error');
  assert.equal(statoDellaConversazione({ ...base, motivoChiusura: 'fermata' }), 'stopped by the person');
});


/* Il lotto 9 vale a Galaxy accesa (revisione L7, ROSSO 2): queste prove passano l interruttore acceso come ultimo argomento, come farebbe la costante. */
const statoG = (r, adesso = Date.now()) => statoDellaConversazione(r, adesso, true);
const sfogliaG = (righe, o = {}) => sfogliaConversazioni(righe, o, true);
const cercaG = (voci, o = {}) => cercaConversazioni(voci, o, true);

/*
 * Galaxy V2, lotto 9 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, riga 40): `conversation_search` dice gli stessi stati della Galaxy, dalla
 * STESSA funzione del lotto 1 (`src/galaxy-stati.mjs`, che `frontend/src/features/galaxy/stati.ts` riesporta), e la riga dice il motivo
 * dell'attesa. Le parole che il modello riceve già restano; si aggiungono «new» e i filtri «paused» e «new».
 */
test('GALAXY-L9-01 gli stati della Galaxy: «new» per la chat che aspetta il primo messaggio, «paused» filtrabile, gli agenti al lavoro sono «running»', async () => {
  const { DA_BOARD, classeDellaRiga, statoGalaxyDellaRiga } = await import('../src/galaxy-stati.mjs');
  const base = { conclusa: true, interrotta: false };
  assert.equal(statoG({ ...base, primoMessaggioAtteso: true }), 'new');
  assert.equal(statoG({ ...base, ultimoEsito: 'successo', discendentiAlLavoro: 2 }), 'running', 'i suoi agenti lavorano ancora');
  assert.equal(statoG({ ...base, ultimoEsito: 'errore', motivoChiusura: 'in-pausa' }), 'paused');
  assert.equal(statoG({ ...base, inAttesaRichiestaMcp: true }), 'waiting for the person');
  assert.equal(statoG({ ...base, inAttesaDiscendente: true }), 'waiting for the person');
  assert.equal(statoG({ conclusa: false, inizioGiroAlle: '2026-12-07T09:00:00Z', ultimoEventoAlle: 0 }), 'running', 'muta resta «running»');
  assert.equal(statoG({ ...base }), 'unknown', 'senza esito la parola di oggi resta');
  /* una sola fonte: per ogni classe della Bacheca la parola segue lo stato della Galaxy */
  const PAROLE = { serve: 'waiting for the person', errore: 'error', lavoro: 'running', agenti: 'running', muta: 'running', pausa: 'paused',
    interrotta: 'interrupted', fermata: 'stopped by the person', nuova: 'new', finita: 'done' };
  const righe = [{ inAttesaApprovazione: true }, { interrotta: true }, { conclusa: false }, { conclusa: true, discendentiAlLavoro: 1 }, { conclusa: true, primoMessaggioAtteso: true },
    { conclusa: true, ultimoEsito: 'errore', motivoChiusura: 'fermata' }, { conclusa: true, ultimoEsito: 'errore', motivoChiusura: 'in-pausa' }, { conclusa: true, ultimoEsito: 'errore' },
    { conclusa: true, ultimoEsito: 'successo' }];
  for (const r of righe) assert.equal(statoG(r), PAROLE[DA_BOARD[classeDellaRiga(r)]], JSON.stringify(r));
  assert.equal(statoGalaxyDellaRiga({ conclusa: false, ultimoEventoAlle: 1_000 }, 1_000 + 120_000), 'muta');
  const out = sfogliaG([riga('n1', { primoMessaggioAtteso: true, ultimoEsito: null }), riga('p1', { ultimoEsito: 'errore', motivoChiusura: 'in-pausa' }), riga('d1')], { status: 'new' });
  assert.match(out, /^Conversations: showing 1 of 1/u); assert.match(out, /— new · .* — id n1/u);
  assert.match(sfogliaG([riga('p1', { ultimoEsito: 'errore', motivoChiusura: 'in-pausa' }), riga('d1')], { status: 'paused' }), /showing 1 of 1[\s\S]*— id p1/u);
  assert.match(sfogliaG([riga('d1')], { status: 'sleeping' }), /Use one of: running, waiting, done, error, stopped, interrupted, paused, new\./u);
});

test('GALAXY-L9-02 la riga dice PERCHÉ aspetta: il permesso con l attrezzo e cosa, la domanda, il piano, il server MCP, un agente', async () => {
  const att = (extra) => sfogliaG([riga('w', { conclusa: false, ultimoEsito: null, ...extra })]);
  assert.match(att({ inAttesaApprovazione: true, motivoAttesa: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' } }), /— waiting for the person · waiting for: permission for Bash \(npm test\) · /u);
  assert.match(att({ inAttesaApprovazione: true }), /waiting for: a permission · /u, 'senza il campo nuovo non si inventa l attrezzo');
  assert.match(att({ inAttesaDomanda: true, motivoAttesa: { tipo: 'domanda', testo: 'Quale cartella?' } }), /waiting for: an answer to «Quale cartella\?» · /u);
  assert.match(att({ inAttesaDomanda: true, motivoAttesa: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'x' } }), /waiting for: an answer to a question · /u, 'un motivo di un altro tipo non vale');
  assert.match(att({ inAttesaPiano: true }), /waiting for: approval of a plan · /u);
  assert.match(att({ inAttesaRichiestaMcp: true }), /waiting for: an MCP server request · /u);
  assert.match(att({ inAttesaDiscendente: true }), /waiting for: one of its agents needs the person · /u);
  assert.doesNotMatch(sfogliaG([riga('d')]), /waiting for:/u, 'chi non aspetta non ha motivo');
  const cerca = cercaG([{ riga: riga('w', { nome: 'login', conclusa: false, ultimoEsito: null, inAttesaApprovazione: true, motivoAttesa: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' } }), eventi: [] }], { query: 'login' });
  assert.match(cerca, /— waiting for the person · waiting for: permission for Bash \(npm test\) · last activity/u, 'anche cercando');
});

/*
 * Revisione L7 del 07/12, ROSSO 2 (giudice v3281: a interruttore spento il prodotto è quello di oggi). Owner 18/12 13:23: di serie ACCESO,
 * quindi qui lo spento si passa esplicito (`false`) e il di serie deve dare le parole della Galaxy. Con `GALAXY_V2_ACCESO` spento il
 * modello riceve le stesse parole e le stesse ASSEGNAZIONI di prima del lotto 9 (la funzione di 206f3b50a, copiata qui sotto), senza
 * «waiting for:» e coi sei filtri di prima. Il lotto 9 vale solo a Galaxy accesa.
 */
function statoDi206f3b50a(r) {
  if (r.inAttesaApprovazione || r.inAttesaDomanda || r.inAttesaPiano) return 'waiting for the person';
  if (r.interrotta) return 'interrupted';
  if (!r.conclusa) return 'running';
  if (r.ultimoEsito === 'errore' && r.motivoChiusura === 'fermata') return 'stopped by the person';
  if (r.ultimoEsito === 'errore' && r.motivoChiusura === 'in-pausa') return 'paused';
  if (r.ultimoEsito === 'errore') return 'error';
  if (r.ultimoEsito === 'successo') return 'done';
  return 'unknown';
}
test('GALAXY-L9-SPENTA a Galaxy spenta il modello riceve le assegnazioni di prima, riga per riga; di serie (accesa) le parole della Galaxy', async () => {
  const m = await import('../src/conversazioni-per-il-modello.mjs');
  const { GALAXY_V2_ACCESO } = await import('../src/galaxy-campi-elenco.mjs');
  assert.equal(GALAXY_V2_ACCESO, true, 'di serie accesa (owner 18/12 13:23)');
  const si = [undefined, true]; const esiti = [null, 'successo', 'errore']; const motivi = [null, 'fermata', 'in-pausa', 'errore'];
  let righe = 0;
  for (const inAttesaApprovazione of si) for (const inAttesaDomanda of si) for (const inAttesaRichiestaMcp of si) for (const inAttesaDiscendente of si)
    for (const interrotta of [false, true]) for (const conclusa of [false, true]) for (const ultimoEsito of esiti) for (const motivoChiusura of motivi)
      for (const primoMessaggioAtteso of si) for (const discendentiAlLavoro of [0, 2]) {
        const r = { inAttesaApprovazione, inAttesaDomanda, inAttesaRichiestaMcp, inAttesaDiscendente, interrotta, conclusa, ultimoEsito, motivoChiusura, primoMessaggioAtteso, discendentiAlLavoro };
        assert.equal(m.statoDellaConversazione(r, Date.now(), false), statoDi206f3b50a(r), JSON.stringify(r)); righe += 1;
      }
  assert.equal(righe, 3072);
  const aspetta = riga('w', { conclusa: false, ultimoEsito: null, inAttesaApprovazione: true, motivoAttesa: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' } });
  assert.doesNotMatch(m.sfogliaConversazioni([aspetta], {}, false), /waiting for:/u);
  assert.match(m.sfogliaConversazioni([aspetta]), /waiting for: permission for Bash \(npm test\)/u, 'di serie (accesa): il motivo c è');
  const voce = { riga: { ...aspetta, nome: 'login' }, eventi: [] };
  assert.match(m.cercaConversazioni([voce], { query: 'login' }, false), /— waiting for the person · last activity/u, 'cercando: niente motivo a Galaxy spenta');
  assert.doesNotMatch(m.leggiConversazione(voce, { conversation_id: 'w' }, false), /waiting for:/u, 'leggendo: niente motivo a Galaxy spenta');
  assert.match(m.leggiConversazione(voce, { conversation_id: 'w' }, true), /waiting for: permission for Bash \(npm test\)/u, 'acceso, il motivo c è');
  assert.match(m.sfogliaConversazioni([riga('d1')], { status: 'sleeping' }, false), /Use one of: running, waiting, done, error, stopped, interrupted\./u);
  assert.match(m.sfogliaConversazioni([riga('d1')], { status: 'sleeping' }), /Use one of: running, waiting, done, error, stopped, interrupted, paused, new\./u, 'di serie (accesa): otto filtri');
  assert.match(m.sfogliaConversazioni([riga('p1', { ultimoEsito: 'errore', motivoChiusura: 'in-pausa' })], { status: 'paused' }, false), /unknown status «paused»/u);
  assert.match(m.sfogliaConversazioni([riga('n1', { primoMessaggioAtteso: true })], { status: 'new' }, false), /unknown status «new»/u);
});
