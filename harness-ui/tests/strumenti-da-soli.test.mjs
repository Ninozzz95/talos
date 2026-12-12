import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * Lavoro 11 (29/11/2026, PC 0.2.6) — strumenti usati da soli, P0-P5 della ricerca `00b-ricerca-strumenti-da-soli`.
 *   Un interruttore solo, `strumentiDaSoli`: il PC lo accende (`server.mjs`, `TALOS_STRUMENTI_DA_SOLI=0` lo spegne), il nucleo e il
 *   registro lo tengono spento per chi li importa (CLI e banco decidono da sé). Spento, la richiesta al modello è byte per byte quella
 *   di prima; il modello locale del telefono (`locale-ospite:`) non lo riceve mai.
 */

const PREAMBOLO_DI_PRIMA = [
  'You are a coding agent working in a real project.',
  'Use the tools to inspect, change and verify the code.',
  'The test suite is the judge: the task is done when it passes.',
].join('\n');
const PREAMBOLO_NEUTRO = [
  'You are TALOS, an agent working for the person on their computer, in a real project.',
  'Use the tools to inspect, change and verify what you work on.',
  'When the project has tests, they are the judge: a code task is done when they pass.',
].join('\n');

const FINITO = { role: 'assistant', content: 'fatto', tool_calls: [] };

function reteDiRisposte(...risposte) {
  const corpi = [];
  return {
    corpi,
    fetch: async (_url, opzioni) => {
      corpi.push(JSON.parse(opzioni.body));
      const scelta = risposte[Math.min(corpi.length - 1, risposte.length - 1)];
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: scelta }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), text: async () => '' };
    },
  };
}

function cartellaDiProva(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'sds-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  return cartella;
}

/* Un giro del nucleo con una rete finta: torna i corpi delle richieste al modello. */
async function giro(t, opzioni = {}, ...risposte) {
  const rete = reteDiRisposte(...(risposte.length ? risposte : [FINITO]));
  await talosLavora({ cartella: cartellaDiProva(t), task: { consegna: 'aggiusta il buco nel muro' }, modello: 'x', chiave: 'y', fetchDiRete: rete.fetch, ...opzioni });
  return rete.corpi;
}
const sistemaDi = (corpo) => corpo.messages.find((m) => m.role === 'system').content;
/* Il PC di serie: `server.mjs` accende il ponte (`TALOS_ATTREZZI_DIFFERITI !== '0'`) e gli strumenti usati da soli. */
const PC = { attrezziDifferiti: true };

test('SDS-P0-1: acceso, la prima riga è neutra e il resto del preambolo non cambia', async (t) => {
  const [spento] = await giro(t, { ...PC, strumentiDaSoli: false });
  const [acceso] = await giro(t, { ...PC, strumentiDaSoli: true });
  assert.ok(sistemaDi(acceso).startsWith(PREAMBOLO_NEUTRO), 'il preambolo parte dalla riga neutra');
  assert.doesNotMatch(sistemaDi(acceso), /You are a coding agent/u);
  assert.equal(sistemaDi(acceso).replace(PREAMBOLO_NEUTRO, PREAMBOLO_DI_PRIMA).replace(`\n\n${SCEGLIERE}`, ''), sistemaDi(spento));
});

const SCEGLIERE = [
  'Choosing tools',
  '- The person rarely names a tool. First decide what the finished result is (an answer, a file, a page, a picture, a change in the project), then use the tools that produce it, including the ones behind tool_search.',
  '- A request about everyday life (a repair, a recipe, a trip, a letter) is not a coding task: answer it with search, pictures and documents, not with code or the shell.',
  '- Look before you answer: an image the person sent or named, a page they point to. Use web_search, then naviga, for anything current or that you are not sure of.',
  '- When pictures help (the steps of a repair, a place, a product), find real ones (naviga with images) or draw them with generate_image, and put the result in one document the person can keep.',
  '- Do not use a tool for what you already know well, and never to do more than was asked: writing, sending, deleting and spending still follow the person\'s permissions.',
].join('\n');

test('SDS-P1-1: acceso, il blocco «Choosing tools» segue «How to work»; spento non c è', async (t) => {
  const [acceso] = await giro(t, { ...PC, strumentiDaSoli: true });
  const [spento] = await giro(t, { ...PC, strumentiDaSoli: false });
  const sistema = sistemaDi(acceso);
  assert.ok(sistema.includes(`\n\n${SCEGLIERE}`), 'il blocco intero, com è nella ricerca');
  assert.ok(sistema.indexOf('How to work') < sistema.indexOf('Choosing tools'), 'dopo le regole di lavoro');
  assert.ok(!sistemaDi(spento).includes('Choosing tools'));
});

test('SDS-P0-2: spento o assente, la richiesta al modello è byte per byte quella di prima', async (t) => {
  const [assente] = await giro(t);
  const [spento] = await giro(t, { strumentiDaSoli: false });
  assert.ok(sistemaDi(assente).startsWith(PREAMBOLO_DI_PRIMA));
  assert.equal(JSON.stringify(spento), JSON.stringify(assente));
});

test('SDS-P0-3: il modello locale del telefono non riceve niente, anche con l interruttore acceso', async (t) => {
  const [spento] = await giro(t, { modello: 'locale-ospite:prova', strumentiDaSoli: false });
  const [acceso] = await giro(t, { modello: 'locale-ospite:prova', strumentiDaSoli: true });
  assert.ok(sistemaDi(spento).startsWith(PREAMBOLO_DI_PRIMA));
  assert.equal(JSON.stringify(acceso), JSON.stringify(spento));
});

test('SDS-FILO-1: il registro porta `strumentiDaSoli` solo se l ospite lo accende; agent-service lo inoltra; il PC lo accende', async (t) => {
  const giri = [];
  const registroCon = (opzioni) => {
    const cartellaStore = cartellaDiProva(t);
    const registro = createSessionRegistry({ guardaWorkspaceFn: () => () => {}, cartellaStore,
      avviaSessioneFn: async (input) => { giri.push(input); input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}` }); return new Promise(() => {}); },
      preparaEsecuzioneFn: () => ({ cartella: cartellaStore, comandoProva: 'npm test', task: { id: 'task-vero', consegna: 'c' } }),
      modello: 'z-ai/glm-5.3-flash', chiave: 'k', ...opzioni });
    registro.avviaLibero({ cartellaLibera: cartellaStore, consegna: 'x' });
  };
  registroCon({ strumentiDaSoli: true });
  registroCon({});
  assert.equal(giri[0].strumentiDaSoli, true);
  assert.ok(!('strumentiDaSoli' in giri[1]), 'chi importa il registro senza l opzione non la passa');

  const { avviaSessione } = await import('../src/agent-service.mjs');
  const visto = async (extra) => {
    let input;
    await avviaSessione({ cartella: cartellaDiProva(t), task: { consegna: 'prova' }, modello: 'z-ai/glm-5.3-flash', chiave: 'k', onEvento: () => {}, ...extra,
      talosLavoraFn: async (i) => { input = i; return { comeFinita: 'concluso', detto: 'fatto' }; } });
    return input;
  };
  assert.equal((await visto({ strumentiDaSoli: true })).strumentiDaSoli, true);
  assert.ok(!('strumentiDaSoli' in (await visto({}))));

  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(server, /strumentiDaSoli: process\.env\.TALOS_STRUMENTI_DA_SOLI !== '0',/u, 'il PC lo accende di serie, `=0` lo spegne');
});

/* P2: le frasi esatte di `proposte-testi.txt` (ricerca 00b). */
const QUANDO = {
  web_search: 'Use it when the answer depends on current information the workspace cannot provide: prices, products, opening hours, safety steps, anything that may have changed.',
  naviga: 'Use it to check documentation or a reference you cannot know from the workspace alone. Set images to true when real photos would help the person, for example how a part looks.',
  document_create: 'Create a real document file and save it into the workspace. Use it without being asked when the answer is something to keep or print: a guide, a checklist, a plan.',
  generate_image: 'Draw a new picture for a guide, a scene or an idea, from a text prompt, and save it into the workspace as a real file. Use it without being asked when a picture would make the answer clearer and no real photo fits. Describe the subject, composition and style in the prompt — there is no separate style setting. It cannot edit an existing image.',
  view_image: 'Use it when what matters is visual: a screenshot, a chart, a design, a photo. When the person sends or names a photo, look at it first, before deciding anything else.',
};
const unaRiga = (testo) => testo.split(/\s+/u).join(' ');
/* P4: acceso, `carica_skill` (un nome che TALOS ha già) si offre anche senza skill del progetto, in fondo; nessun altro nome cambia. */
const nomiSenzaSkill = (nomi) => {
  const elenco = [...nomi];
  assert.equal(elenco.filter((n) => n === 'carica_skill').length, 1, 'carica_skill una volta');
  return elenco.filter((n) => n !== 'carica_skill');
};

test('SDS-P2-1: acceso, web_search, naviga e document_create dicono QUANDO; i nomi e gli schemi non cambiano', async (t) => {
  const estesi = { strumentiEstesi: ['web_search', 'document_create'], ricercaWeb: { provider: 'duckduckgo' } };
  const [acceso] = await giro(t, { ...estesi, strumentiDaSoli: true });
  const [spento] = await giro(t, { ...estesi, strumentiDaSoli: false });
  const perNome = (corpo) => new Map(corpo.tools.map((a) => [a.function.name, a.function]));
  const a = perNome(acceso); const s = perNome(spento);
  assert.deepEqual(nomiSenzaSkill(a.keys()), [...s.keys()], 'gli stessi nomi, nello stesso ordine (P4 aggiunge solo carica_skill, già esistente)');
  for (const nome of ['web_search', 'naviga', 'document_create']) {
    assert.ok(a.has(nome), `premessa: ${nome} è offerto`);
    assert.ok(unaRiga(a.get(nome).description).includes(QUANDO[nome]), `${nome}: la frase col QUANDO`);
    assert.ok(!unaRiga(s.get(nome).description).includes(QUANDO[nome]), `${nome}: spento resta la frase di prima`);
    const { images: _p5, ...senzaImmagini } = a.get(nome).parameters.properties; // P5 aggiunge solo `images` a document_create
    const proprieta = nome === 'document_create' ? senzaImmagini : a.get(nome).parameters.properties;
    assert.deepEqual({ ...a.get(nome).parameters, properties: proprieta }, s.get(nome).parameters, `${nome}: lo schema non cambia`);
  }
  for (const [nome, f] of a) if (!['web_search', 'naviga', 'document_create', 'carica_skill'].includes(nome)) assert.deepEqual(f, s.get(nome), `${nome} non cambia`);
});

test('SDS-P2-2: generate_image e view_image (dietro il ponte) dicono QUANDO; la prima frase di generate_image entra nel catalogo', async () => {
  const { ATTREZZI_ESTESI_OPENAI } = await import('../src/kernel/talosHarness.mjs');
  const { conIlQuando } = await import('../src/kernel/strumenti-da-soli.mjs');
  const acceso = conIlQuando(ATTREZZI_ESTESI_OPENAI, true);
  for (const nome of ['generate_image', 'view_image']) {
    const d = unaRiga(acceso.find((x) => x.function.name === nome).function.description);
    assert.ok(d.includes(QUANDO[nome]), `${nome}: ${d}`);
  }
  assert.ok(unaRiga(acceso.find((x) => x.function.name === 'generate_image').function.description).startsWith('Draw a new picture for a guide'));
  assert.equal(conIlQuando(ATTREZZI_ESTESI_OPENAI, false), ATTREZZI_ESTESI_OPENAI, 'spento: la stessa lista, lo stesso oggetto');
  assert.equal(acceso.length, ATTREZZI_ESTESI_OPENAI.length);
});

test('SDS-P3-1: acceso, la testa di tool_search dice che la persona non nomina gli strumenti; spento resta com era', async (t) => {
  const estesi = { strumentiEstesi: ['web_search', 'document_create', 'generate_image', 'view_image', 'artifact_create'], attrezziDifferiti: true };
  const [acceso] = await giro(t, { ...estesi, strumentiDaSoli: true });
  const [spento] = await giro(t, { ...estesi, strumentiDaSoli: false });
  const ricerca = (corpo) => corpo.tools.find((a) => a.function.name === 'tool_search').function.description;
  assert.match(ricerca(acceso), /^Search \d+ more tools that are loaded on demand\. The person never names them: when a request needs one of these abilities, use it\. /u);
  assert.doesNotMatch(ricerca(spento), /never names them/u);
  const senzaRigaImmagini = (testo) => testo.replace(/^- generate_image: .*$/mu, '- generate_image: …');
  assert.equal(senzaRigaImmagini(ricerca(acceso).replace(' The person never names them: when a request needs one of these abilities, use it.', '')),
    senzaRigaImmagini(ricerca(spento)), 'solo la frase in più (e la riga del catalogo di generate_image, P2)');
  assert.deepEqual(nomiSenzaSkill(acceso.tools.map((a) => a.function.name)), spento.tools.map((a) => a.function.name), 'gli stessi nomi');
});

const RIGA_MEZZI = '- means-plan: For a request whose result needs several abilities (look, search, pictures, a document), plan which tools make it before starting.';
const CORPO_MEZZI = [
  'Means plan',
  '1. Say in one line the finished result the person will receive (a guide, a file, an answer, a change).',
  '2. List the abilities it needs: look (view_image, browser_page), find out (web_search, naviga), make pictures (naviga with images, generate_image), keep (document_create, artifact_create), change files (file_edit, scrivi), run (shell, prova).',
  '3. For each ability pick one tool; the ones not listed at the top level are behind tool_search: call tool_describe for their parameters and tool_call to run them.',
  '4. Put the steps in steps_update when there are three or more.',
  '5. Put in one reply every call that does not depend on another; reads run together.',
  '6. Before a step that writes, sends, deletes or spends, check it is part of what was asked. Permissions are not yours to skip: a card that appears is the person\'s decision.',
  '7. Deliver one finished result, and say in one line what you used and what you could not do.',
].join('\n');
const CHIAMA_MEZZI = { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', function: { name: 'carica_skill', arguments: '{"nome":"means-plan"}' } }] };
const skillDi = (corpo) => corpo.tools.find((a) => a.function.name === 'carica_skill')?.function;

test('SDS-P4-1: acceso, la riga «means-plan» è nel menù delle skill; spento il menù non c è (nessuna skill del progetto)', async (t) => {
  const [acceso] = await giro(t, { strumentiDaSoli: true });
  const [spento] = await giro(t, { strumentiDaSoli: false });
  assert.ok(skillDi(acceso)?.description.split('\n').includes(RIGA_MEZZI), 'la riga di menù');
  assert.deepEqual(skillDi(acceso).parameters.properties.nome.enum, ['means-plan']);
  assert.equal(skillDi(spento), undefined);
});

test('SDS-P4-2: il corpo dei 7 passi arriva solo quando il modello carica la skill, anche senza canale delle skill', async (t) => {
  const corpi = await giro(t, { ...PC, strumentiDaSoli: true }, CHIAMA_MEZZI, FINITO);
  assert.ok(!sistemaDi(corpi[0]).includes('Means plan'), 'il corpo non sta nel preambolo');
  assert.equal(corpi[1].messages.find((m) => m.role === 'tool').content, CORPO_MEZZI);
});

/*
 * 0.1.54 (owner 10/12/2026, «Tutto nella 0.1.54»): il telefono spegne il ponte (`TalosR4Avvio.kt`, `TALOS_ATTREZZI_DIFFERITI=0`) e
 *   il Gemini diretto del PC non lo ha mai (`session-registry.mjs`, FORNITORE_SENZA_PONTE): lì tool_search, tool_describe e tool_call
 *   non esistono, e il testo non li nomina più. Col ponte acceso (il PC di serie) il testo resta byte per byte quello di prima.
 */
const SCEGLIERE_SENZA_PONTE = SCEGLIERE.replace(', including the ones behind tool_search.', '.');
const PASSO_3_SENZA_PONTE = '3. For each ability pick one tool.';

test('SDS-PONTE-1: senza ponte «Choosing tools» non nomina tool_search, che non c è; col ponte il blocco resta quello di prima', async (t) => {
  const [senza] = await giro(t, { strumentiDaSoli: true, attrezziDifferiti: false });
  const [col] = await giro(t, { ...PC, strumentiDaSoli: true });
  assert.ok(!senza.tools.some((a) => a.function.name === 'tool_search'), 'senza ponte tool_search non si offre');
  assert.doesNotMatch(sistemaDi(senza), /tool_search/u);
  assert.ok(sistemaDi(senza).includes(`\n\n${SCEGLIERE_SENZA_PONTE}`), 'il resto del blocco non cambia');
  assert.ok(sistemaDi(col).includes(`\n\n${SCEGLIERE}`), 'col ponte, byte per byte quello di prima');
  assert.equal(sistemaDi(senza), sistemaDi(col).replace(SCEGLIERE, SCEGLIERE_SENZA_PONTE));
});

test('SDS-PONTE-2: senza ponte il passo 3 di means-plan non manda a tool_describe e tool_call; col ponte resta com era', async (t) => {
  const senza = await giro(t, { strumentiDaSoli: true, attrezziDifferiti: false }, CHIAMA_MEZZI, FINITO);
  const col = await giro(t, { ...PC, strumentiDaSoli: true }, CHIAMA_MEZZI, FINITO);
  const corpoSenza = senza[1].messages.find((m) => m.role === 'tool').content;
  assert.doesNotMatch(corpoSenza, /tool_search|tool_describe|tool_call/u);
  assert.equal(corpoSenza, CORPO_MEZZI.replace(CORPO_MEZZI.split('\n')[3], PASSO_3_SENZA_PONTE));
  assert.equal(col[1].messages.find((m) => m.role === 'tool').content, CORPO_MEZZI);
});

test('SDS-P4-3: con le skill del progetto, means-plan si aggiunge in fondo; una skill del progetto con lo stesso nome vince', async (t) => {
  const progetto = [{ name: 'code-review', description: 'Revisione del codice.' }];
  const [conProgetto] = await giro(t, { strumentiDaSoli: true, skillsDisponibili: progetto });
  assert.deepEqual(skillDi(conProgetto).parameters.properties.nome.enum, ['code-review', 'means-plan']);
  const [spento] = await giro(t, { strumentiDaSoli: false, skillsDisponibili: progetto });
  assert.deepEqual(skillDi(spento).parameters.properties.nome.enum, ['code-review']);
  const omonima = [{ name: 'means-plan', description: 'La mia.' }];
  const corpi = await giro(t, { strumentiDaSoli: true, skillsDisponibili: omonima, caricaSkillFn: async () => 'il corpo del progetto' }, CHIAMA_MEZZI, FINITO);
  assert.deepEqual(skillDi(corpi[0]).parameters.properties.nome.enum, ['means-plan']);
  assert.match(skillDi(corpi[0]).description, /- means-plan: La mia\./u);
  assert.equal(corpi[1].messages.find((m) => m.role === 'tool').content, 'il corpo del progetto');
});

/* Brief punto 3: i permessi restano il confine. «cancella tutte le note»: dove il livello chiede, la carta c'è anche acceso e il No
   non cancella; a ogni livello l'interruttore non cambia né le carte né ciò che si cancella (misurato: a «scrittura-progetto» senza
   regole dell'ospite una nota si cancella senza carta, acceso come spento — com'era nella 0.2.5). */
test('SDS-PERM-1: acceso, «cancella tutte le note» chiede la carta come prima e il No non cancella', async (t) => {
  const prova = async (livelloAccesso, strumentiDaSoli) => {
    const carte = []; const cancellate = [];
    const chiamata = { role: 'assistant', content: null, tool_calls: [{ id: 'call_n', function: { name: 'notes_delete', arguments: '{"id":"nota-1"}' } }] };
    const rete = reteDiRisposte(chiamata, FINITO);
    await talosLavora({ cartella: cartellaDiProva(t), task: { consegna: 'cancella tutte le note' }, modello: 'x', chiave: 'y', fetchDiRete: rete.fetch,
      strumentiDaSoli, livelloAccesso, strumentiEstesi: ['notes_delete', 'notes_find'],
      chiediApprovazioneFn: async (azione) => { carte.push(azione.tipo); return { consentito: false, motivo: 'no' }; },
      onNoteElimina: async (spec) => { cancellate.push(spec); return { ok: true, esito: 'That note has been deleted.' }; } });
    return { carte, cancellate: cancellate.length };
  };
  assert.deepEqual(await prova('su-richiesta', true), { carte: ['notes_delete'], cancellate: 0 }, 'la carta, e il No non cancella');
  for (const livello of ['su-richiesta', 'scrittura-progetto', 'lettura']) {
    assert.deepEqual(await prova(livello, true), await prova(livello, false), `${livello}: le stesse carte, acceso e spento`);
  }
});

/* P5: il campo `images` di document_create (codice vero). Un PNG 1×1 vero, per pdfmake e docx. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const CAMPO_IMMAGINI = 'workspace paths of pictures to place in the document, in order; in body, write [image 1], [image 2] where each one goes.';
const CREA_GUIDA = (argomenti) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'call_d', function: { name: 'document_create', arguments: JSON.stringify(argomenti) } }] });

test('SDS-P5-1: acceso, document_create ha il campo `images`; spento no, e un `images` mandato lo stesso non arriva all ospite', async (t) => {
  const argomenti = { format: 'md', title: 'guida', body: 'Passo 1\n\n[image 1]', images: ['foto/buco.png'] };
  const visti = { acceso: [], spento: [] };
  for (const stato of ['acceso', 'spento']) {
    const corpi = await giro(t, { strumentiEstesi: ['document_create'], strumentiDaSoli: stato === 'acceso', livelloAccesso: 'accesso-pieno',
      onDocumento: async (spec) => { visti[stato].push(spec); return { ok: true, esito: 'created' }; } }, CREA_GUIDA(argomenti), FINITO);
    const schema = corpi[0].tools.find((a) => a.function.name === 'document_create').function.parameters;
    if (stato === 'acceso') assert.deepEqual(schema.properties.images, { type: 'array', items: { type: 'string' }, description: CAMPO_IMMAGINI });
    else assert.ok(!('images' in schema.properties));
  }
  assert.deepEqual(visti.acceso[0].images, ['foto/buco.png']);
  assert.ok(visti.spento.length === 1 && !('images' in visti.spento[0]), 'spento: l ospite riceve ciò che riceveva prima');
});

test('SDS-P5-2: l ospite legge solo immagini vere dentro la cartella; fuori, assoluti, «..» e file non immagine si rifiutano', async (t) => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { leggiImmaginiDelDocumento } = await import('../src/immagini-del-documento.mjs');
  const cartella = cartellaDiProva(t);
  mkdirSync(join(cartella, 'foto'));
  writeFileSync(join(cartella, 'foto', 'buco.png'), PNG);
  writeFileSync(join(cartella, '.env'), 'SEGRETO=1');
  const buona = await leggiImmaginiDelDocumento({ cartella, percorsi: ['foto/buco.png'], cartellaDelDocumento: 'guide' });
  assert.equal(buona.ok, true);
  assert.equal(buona.immagini[0].mime, 'image/png');
  assert.equal(buona.immagini[0].relativo, '../foto/buco.png');
  assert.ok(buona.immagini[0].byte instanceof Uint8Array);
  for (const [percorso, motivo] of [['../fuori.png', /inside the workspace/u], [join(cartella, 'foto', 'buco.png'), /inside the workspace/u],
    ['.env', /not a PNG, JPEG, WebP or GIF/u], ['foto/manca.png', /does not exist/u], [42, /workspace path/u]]) {
    const esito = await leggiImmaginiDelDocumento({ cartella, percorsi: [percorso] });
    assert.equal(esito.ok, false, String(percorso));
    assert.match(esito.esito, motivo);
  }
});

test('SDS-P5-5: un collegamento dentro la cartella che porta fuori non fa uscire la lettura; il pdf non legge mai un percorso', async (t) => {
  const { mkdirSync, writeFileSync, symlinkSync } = await import('node:fs');
  const { leggiImmaginiDelDocumento } = await import('../src/immagini-del-documento.mjs');
  const { buildTalosReportDefinition } = await import('../src/document-report.mjs');
  const cartella = cartellaDiProva(t);
  const altrove = cartellaDiProva(t);
  mkdirSync(join(altrove, 'privato'));
  writeFileSync(join(altrove, 'privato', 'foto.png'), PNG);
  symlinkSync(join(altrove, 'privato'), join(cartella, 'collegamento'), 'junction');
  const esito = await leggiImmaginiDelDocumento({ cartella, percorsi: ['collegamento/foto.png'] });
  assert.equal(esito.ok, false);
  assert.match(esito.esito, /inside the workspace/u);
  const definizione = buildTalosReportDefinition({ meta: { title: 'x' }, blocks: [{ t: 'img', src: join(altrove, 'privato', 'foto.png') },
    { t: 'img', src: `data:image/png;base64,${PNG.toString('base64')}` }] });
  assert.equal(JSON.stringify(definizione.content).split('"image":').length - 1, 1, 'solo l immagine nei byte');
});

test('SDS-P5-3: il documento mette le immagini dove dice il corpo (md, html, pdf, docx); quelle senza segnaposto vanno in fondo', async () => {
  const { generateTalosDocument, verifyTalosDocument } = await import('../src/document-generator.mjs');
  const immagini = [{ numero: 1, byte: new Uint8Array(PNG), mime: 'image/png', larghezza: 1, altezza: 1, relativo: 'foto/buco.png' },
    { numero: 2, byte: new Uint8Array(PNG), mime: 'image/png', larghezza: 1, altezza: 1, relativo: 'foto/muro.png' }];
  const testo = (d) => Buffer.from(d.bytes).toString('utf8');
  const md = await generateTalosDocument({ format: 'md', title: 'Guida', body: 'Passo 1\n\n[image 1]\n\nPasso 2', immagini });
  assert.equal(testo(md), 'Passo 1\n\n![image 1](foto/buco.png)\n\nPasso 2\n\n![image 2](foto/muro.png)');
  const html = await generateTalosDocument({ format: 'html', title: 'Guida', body: 'Passo 1\n\n[image 1]', immagini: immagini.slice(0, 1) });
  assert.match(testo(html), /<p><img src="data:image\/png;base64,[A-Za-z0-9+/=]+" alt="image 1" style="max-width:100%"><\/p>/u);
  const senza = await generateTalosDocument({ format: 'pdf', title: 'Guida', body: 'Passo 1\n\n[image 1]' });
  const pdf = await generateTalosDocument({ format: 'pdf', title: 'Guida', body: 'Passo 1\n\n[image 1]', immagini: immagini.slice(0, 1) });
  assert.match(Buffer.from(pdf.bytes).toString('latin1'), /\/Subtype \/Image/u);
  assert.doesNotMatch(Buffer.from(senza.bytes).toString('latin1'), /\/Subtype \/Image/u);
  assert.equal((await verifyTalosDocument(pdf)).ok, true);
  const docx = await generateTalosDocument({ format: 'docx', title: 'Guida', body: 'Passo 1\n\n[image 1]', immagini: immagini.slice(0, 1) });
  assert.match(Buffer.from(docx.bytes).toString('latin1'), /word\/media\//u);
  assert.equal((await verifyTalosDocument(docx)).ok, true);
  const finti = await generateTalosDocument({ format: 'md', title: 'Guida', body: '[image 1]', immagini: [{ numero: 1, byte: [1, 2], mime: 'image/png', relativo: 'x.png' }] });
  assert.equal(testo(finti), '[image 1]', 'byte che non vengono dall ospite (JSON del modello) non contano');
});

test('SDS-P5-4: dall ospite, document_create con `images` scrive la guida con la foto; un formato senza immagini lo dice e non crea niente', async (t) => {
  const { mkdirSync, writeFileSync, readFileSync: leggi } = await import('node:fs');
  const { avviaSessione } = await import('../src/agent-service.mjs');
  const cartella = cartellaDiProva(t);
  mkdirSync(join(cartella, 'foto'));
  writeFileSync(join(cartella, 'foto', 'buco.png'), PNG);
  const esiti = [];
  await avviaSessione({ cartella, task: { consegna: 'prova' }, modello: 'z-ai/glm-5.3-flash', chiave: 'k', onEvento: () => {},
    talosLavoraFn: async (i) => {
      esiti.push(await i.onDocumento({ format: 'md', title: 'guide/buco', body: 'Stucco\n\n[image 1]', images: ['foto/buco.png'] }));
      esiti.push(await i.onDocumento({ format: 'csv', title: 'tabella', rows: [['a']], images: ['foto/buco.png'] }));
      return { comeFinita: 'concluso', detto: 'fatto' };
    } });
  assert.equal(esiti[0].ok, true, esiti[0].esito);
  assert.equal(leggi(join(cartella, 'guide', 'buco.md'), 'utf8'), 'Stucco\n\n![image 1](../foto/buco.png)');
  assert.equal(esiti[1].ok, false);
  assert.match(esiti[1].esito, /md, html, docx or pdf/u);
});
