/*
 * Riga 95 (22/12/2026, 0.2.10): ogni carta dice che cosa TALOS vuole fare, con un dato pulito. Il modulo si chiama da solo; dell'ospite e
 *   della pagina si legge il sorgente; CARTA-10…12 fanno girare il nucleo vero con un fornitore finto, su una cartella di prova.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { approvabileFuori, datoDellAzione } from '../src/approvabile-fuori.mjs';
import { ATTESA_TITOLO_MS, FRASI_DELLA_CARTA, TETTO_TESTO, TETTO_TITOLO, VARIANTI_DELLE_FRASI, chiediConLaFrase, datiDellaCarta, datoPulito } from '../src/kernel/frasi-della-carta.mjs';
import { talosLavora, verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { testoDelCampo } from '../frontend/src/components/testo-server.js';
import { spanDiCodice } from '../frontend/src/components/trascrizione-eventi-interni.js';
import { creaScrittoriNotifiche } from '../src/notifiche-scrittori.mjs';
import { italianoNelBundle } from '../frontend/src/i18n/lingue-a-richiesta.js';
import permessi from '../frontend/src/i18n/testi/permessi.js';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const leggi = (percorso) => readFileSync(new URL(percorso, import.meta.url), 'utf8');
const NUCLEO = leggi('../src/kernel/talosHarness.mjs');
const PAGINA = leggi('../frontend/src/legacy/app.js');
const TITOLI = { notes: 'Lista della spesa', tasks: 'Chiamare Bianchi', memory: 'Preferisce il tè' };
const ospite = { onLibreriaOrigine: async ({ id }) => ({ nome: `${id}.pdf` }), onLetturaSezione: async (nome, { section }) => (nome === 'card_title' ? TITOLI[section] : null) };
/* costruita a pezzi: nel sorgente non c'è nessuna chiave, nemmeno finta */
const CHIAVE = ['ghp', '_', 'aB3dE5fG7h'.repeat(4).slice(0, 36)].join('');

/* attrezzo, argomenti, chiave della frase, dato */
const CASI = [
  ['generate_image', { prompt: 'un faro' }, 'generate_image', 'un faro'],
  ['library_rename', { id: 'f1', name: 'nuovo.pdf' }, 'library_rename', 'f1.pdf → nuovo.pdf'],
  ['library_delete', { id: 'f1' }, 'library_delete', 'f1.pdf'],
  ['library_delete', { id: 'f1', ids: ['f1', 'f2', 'f3'] }, 'library_delete_many', '3'],
  ['library_export', { reference: 'f1' }, 'library_export', 'f1.pdf'],
  ['notes_create', { title: 'Idee', content: 'x' }, 'notes_create', 'Idee'],
  ['notes_update', { id: 'n1', content: 'x' }, 'notes_update', 'Lista della spesa'],
  ['notes_delete', { id: 'n1' }, 'notes_delete', 'Lista della spesa'],
  ['tasks_create', { title: 'Pagare' }, 'tasks_create', 'Pagare'],
  ['tasks_update', { id: 't1', title: 'Chiamare Rossi' }, 'tasks_update', 'Chiamare Bianchi → Chiamare Rossi'],
  ['tasks_delete', { id: 't1' }, 'tasks_delete', 'Chiamare Bianchi'],
  ['tasks_complete', { id: 't1', status: 'todo' }, 'task_todo', 'Chiamare Bianchi'],
  ['tasks_complete', { id: 't1', status: 'done' }, 'task_done', 'Chiamare Bianchi'],
  ['tasks_complete', { id: 't1', status: 'boh' }, 'tasks_complete', 'Chiamare Bianchi'],
  ['memory_write', { content: 'beve tè' }, 'memory_write', 'beve tè'],
  ['memory_update', { id: 'm1', content: 'x' }, 'memory_update', 'Preferisce il tè'],
  ['memory_delete', { id: 'm1' }, 'memory_delete', 'Preferisce il tè'],
  ['research_rename', { id: 'r1', title: 'Vele' }, 'research_rename', 'r1 → Vele'],
  ['research_pause', { id: 'r1' }, 'research_pause', 'r1'],
  ['research_resume', { id: 'r1' }, 'research_resume', 'r1'],
  ['research_cancel', { id: 'r1' }, 'research_cancel', 'r1'],
  ['research_delete', { id: 'r1' }, 'research_delete', 'r1'],
  ['research_deposit', { id: 'r1' }, 'research_deposit', undefined],
  ['tool_create', { id: 'x', title: 'Contatore' }, 'tool_create', 'Contatore'],
  ['computer_use_places_remove', { name: 'esempio.it' }, 'computer_use_places_remove', 'esempio.it'],
  ['library_context_policy_update', { action: 'set_mode', mode: 'agentic_on_demand_v1' }, 'policy_mode', undefined],
  ['library_context_policy_update', { action: 'set_enabled', enabled: false }, 'policy_off', undefined],
  ['library_context_policy_update', { action: 'include_files', file_ids: ['a', 'b', 'b'] }, 'policy_include', '2'],
  ['library_context_policy_update', { action: 'exclude_files' }, 'policy_exclude', '0'],
  ['library_context_policy_update', { action: 'undo', receipt_id: 'x' }, 'policy_undo', undefined],
  ['library_context_policy_update', { action: 'altro' }, 'library_context_policy_update', 'altro'],
];

test('CARTA-01: ogni attrezzo dice la sua frase e il suo dato, con nomi di campo che non accendono altre strade', async () => {
  for (const [nome, argomenti, chiave, dato] of CASI) {
    const campi = await datiDellaCarta(nome, argomenti, ospite);
    assert.equal(campi.fraseChiave, `server.perm.${chiave}`, nome);
    assert.equal(campi.datoDellaCarta, dato, nome);
    assert.deepEqual(Object.keys(campi).filter((c) => !['frase', 'fraseChiave', 'fraseParams', 'datoDellaCarta'].includes(c)), [], nome);
  }
  assert.deepEqual(await datiDellaCarta('shell', { comando: 'x' }), {});
  assert.deepEqual(await datiDellaCarta('toString', {}), {});
});

test('CARTA-02: argomenti che mancano o di un altro tipo non fermano la carta; una chiave interna non è un attrezzo', async () => {
  for (const nome of Object.keys(FRASI_DELLA_CARTA)) {
    for (const argomenti of [undefined, null, 7, 'x', [], {}, { id: null, title: 5, content: {}, ids: [null, 3], file_ids: 'x', prompt: [] }]) {
      const campi = await datiDellaCarta(nome, argomenti, ospite);
      assert.ok(campi.frase && !/undefined|null|\[object|\{/u.test(`${campi.frase}${campi.datoDellaCarta ?? ''}`), `${nome} ${JSON.stringify(argomenti)}`);
    }
  }
  assert.ok(Object.keys(VARIANTI_DELLE_FRASI).length >= 15);
  for (const interna of Object.keys(VARIANTI_DELLE_FRASI)) assert.deepEqual(await datiDellaCarta(interna, { id: 'n1' }, ospite), {}, interna);
});

test('CARTA-03: il dato è una riga sola, senza invisibili, coi segreti oscurati, tagliata per caratteri veri', () => {
  assert.equal(datoPulito('a\nb\r\n\tc\u0000\u202Ed\u200B\u{E0041}e\u3164'), 'a b cde');
  assert.equal(datoPulito('\u202E\u200B\n'), '');
  assert.ok(!datoPulito(`nota ${CHIAVE}`, TETTO_TESTO).includes(CHIAVE));
  assert.ok(!datoPulito(`nota ${CHIAVE.slice(0, 12)}\u200B${CHIAVE.slice(12)}`, TETTO_TESTO).includes(CHIAVE.slice(12)), 'un invisibile in mezzo non la nasconde');
  const lungo = datoPulito('parola '.repeat(2000), TETTO_TESTO);
  assert.ok([...lungo].length <= TETTO_TESTO && lungo.endsWith('…'));
  const faccine = datoPulito('\u{1F600}'.repeat(100));
  assert.equal([...faccine].length, TETTO_TITOLO);
  assert.ok(faccine.isWellFormed() && faccine.endsWith('…'));
});

test('CARTA-04: il titolo che non arriva, che manca o che dà errore lascia l’id, e la carta parte', async () => {
  const casi = [() => new Promise(() => {}), async () => null, async () => { throw new Error('rotto'); }, () => { throw new Error('rotto'); }];
  for (const lettura of casi) {
    let guardia;
    const inizio = Date.now();
    const campi = await Promise.race([datiDellaCarta('notes_delete', { id: 'n1' }, { onLetturaSezione: lettura }),
      new Promise((risolvi) => { guardia = setTimeout(risolvi, ATTESA_TITOLO_MS + 2000, { datoDellaCarta: 'BLOCCATA' }); })]);
    clearTimeout(guardia);
    assert.equal(campi.datoDellaCarta, 'n1', `${Date.now() - inizio} ms`);
  }
  assert.equal((await datiDellaCarta('library_delete', { id: 'f1' })).datoDellaCarta, 'f1');
});

test('CARTA-05: ogni tipo che il nucleo passa al cancello ha una frase, o una carta sua già specifica; il testo si calcola in un punto solo', () => {
  const GIA_SPECIFICHE = ['research_start', 'elenca', 'leggi', 'scrivi', 'file_edit', 'prova', 'shell', 'document_create', 'workflow_run', 'delega_sottotask'];
  const chiamate = [...NUCLEO.matchAll(/verificaPermessoConBarriera\(\s*\{\s*tipo: '([a-z_]+)'/gu)];
  assert.ok(chiamate.length >= 30, `trovate ${chiamate.length}`);
  for (const [, tipo] of chiamate) {
    if (!GIA_SPECIFICHE.includes(tipo)) assert.ok(Object.hasOwn(FRASI_DELLA_CARTA, tipo), `${tipo} non ha una frase`);
  }
  assert.equal(NUCLEO.split('datiDellaCarta(').length, 1, 'nessuna riga del cancello calcola il testo prima di sapere se la carta serve');
  assert.equal(NUCLEO.split('chiediConLaFrase(permessoDelNucleo.ospite(chiediApprovazioneDellOspite)').length, 2);
});

test('CARTA-06: i campi nuovi non cambiano che cosa si approva da fuori', async () => {
  for (const [nome, argomenti] of CASI) {
    const prima = { tipo: nome, toolCallId: 'c1', ...(nome === 'research_deposit' ? { percorso: 'ricerche/r1/a.md' } : {}) };
    const dopo = { ...prima, ...await datiDellaCarta(nome, argomenti, ospite) };
    assert.deepEqual(datoDellAzione(dopo), datoDellAzione(prima), nome);
    assert.equal(approvabileFuori(dopo, datoDellAzione(dopo)), approvabileFuori(prima, datoDellAzione(prima)), nome);
  }
});

test('CARTA-07: la pagina ha ogni frase nelle due lingue, e l’inglese è quello del nucleo; l’italiano non sta nel pezzo inglese', () => {
  const attese = Object.fromEntries(Object.entries({ ...FRASI_DELLA_CARTA, ...VARIANTI_DELLE_FRASI }).map(([chiave, frase]) => [`perm.${chiave}`, frase]));
  assert.deepEqual({ ...permessi.en }, attese);
  assert.deepEqual(Object.keys(permessi.it), Object.keys(permessi.en));
  for (const chiave of Object.keys(permessi.it)) assert.equal(italianoNelBundle(`server.${chiave}`), false, chiave);
});

test('CARTA-08: la pagina scrive frase e dato, come testo e mai come HTML; un evento vecchio resta com’era', async () => {
  const ramo = PAGINA.match(/\n {4}return (String\(azione\?\.fraseChiave[^\n]*wantsChangeSomething'\));[^\n]*\n {2}\}\n/u)?.[1];
  assert.ok(ramo, 'il ramo è l’ultimo di descriviAzioneApprovazione');
  const descrivi = new Function('azione', 'testoDelCampo', 'tr', `return ${ramo};`);
  const dillo = (azione) => descrivi(azione, testoDelCampo, (chiave) => chiave);
  const brutto = '<img src=x onerror=alert(1)>';
  const nota = await datiDellaCarta('notes_create', { title: brutto });
  const modo = await datiDellaCarta('library_context_policy_update', { action: 'set_mode', mode: 'broad_compat_v1' });
  try {
    impostaLingua('it');
    assert.equal(dillo(nota), `Vuole creare una nota: ${brutto}`);
    assert.equal(dillo(modo), 'Vuole cambiare come la Libreria entra nel contesto: tutti i file');
    impostaLingua('en');
    assert.equal(dillo(nota), `It wants to create a note: ${brutto}`);
    assert.equal(dillo(modo), modo.frase);
  } finally { impostaLingua('it'); }
  assert.equal(dillo({ tipo: 'notes_create' }), 'app.approval.wantsChangeSomething');
  const usi = PAGINA.split('\n').filter((riga) => riga.includes('descriviAzioneApprovazione('));
  assert.ok(usi.length >= 4);
  for (const riga of usi) assert.doesNotMatch(riga, /innerHTML|outerHTML|insertAdjacentHTML/u);
});

test('CARTA-09: l’ospite legge il titolo da un file solo, quello dell’id', async () => {
  const corpo = leggi('../src/agent-service.mjs').match(/case 'card_title': (\{.*?\?\.titolo; \})/u)?.[1];
  assert.ok(corpo);
  const Asincrona = (async () => {}).constructor;
  const lette = [];
  const lettore = (nome) => async (richiesta) => { lette.push([nome, richiesta]); return { titolo: `titolo ${nome}` }; };
  const caso = new Asincrona('argomenti', 'leggiNotaFn', 'cartellaNote', 'leggiAttivitaFn', 'cartellaAttivita', 'leggiMemoriaFn', 'cartellaMemoria', corpo);
  for (const [section, nome] of [['notes', 'nota'], ['tasks', 'attivita'], ['memory', 'memoria']]) {
    assert.equal(await caso({ section, id: 'x1' }, lettore('nota'), 'N', lettore('attivita'), 'A', lettore('memoria'), 'M'), `titolo ${nome}`);
  }
  assert.deepEqual(lette, [['nota', { cartella: 'N', id: 'x1' }], ['attivita', { cartella: 'A', id: 'x1' }], ['memoria', { cartella: 'M', id: 'x1' }]]);
});

/** Un giro del nucleo vero: il modello chiama `notes_delete` una volta, poi finisce. */
async function giro(t, extra) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-carta-95-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const visto = { letture: [], carte: [], eliminate: [] };
  let n = 0;
  await talosLavora({
    cartella, task: { consegna: 'prova' }, modello: 'f', chiave: 'k', giriMassimi: 3, strumentiEstesi: ['notes_delete'], livelloAccesso: 'accesso-pieno',
    onLetturaSezione: async (...richiesta) => { visto.letture.push(richiesta); return 'Lista della spesa'; },
    onNoteElimina: async (richiesta) => { visto.eliminate.push(richiesta); return { ok: true }; },
    chiediApprovazioneFn: async (azione) => { visto.carte.push(azione); return true; },
    fetchDiRete: async () => {
      const message = n++ === 0
        ? { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'notes_delete', arguments: '{"id":"n1"}' } }] }
        : { role: 'assistant', content: 'fatto' };
      return new Response(JSON.stringify({ choices: [{ message, finish_reason: n === 1 ? 'tool_calls' : 'stop' }] }), { headers: { 'Content-Type': 'application/json' } });
    },
    ...extra,
  });
  return visto;
}

test('CARTA-10: in Accesso completo la nota si elimina senza carta e senza leggere nessun titolo', async (t) => {
  const visto = await giro(t, {});
  assert.equal(visto.eliminate.length, 1, 'l’attrezzo è partito');
  assert.deepEqual(visto.carte, []);
  assert.deepEqual(visto.letture, [], 'zero letture dell’ospite');
});

test('CARTA-11: con la carta la lettura è una sola, e l’ospite riceve frase e titolo nello stesso oggetto', async (t) => {
  const visto = await giro(t, { permessiPerAttrezzo: { notes_delete: 'chiedi' } });
  assert.deepEqual(visto.letture, [['card_title', { section: 'notes', id: 'n1' }]]);
  assert.equal(visto.carte.length, 1);
  const { tipo, toolCallId, frase, fraseChiave, datoDellaCarta } = visto.carte[0];
  assert.deepEqual({ tipo, toolCallId, frase, fraseChiave, datoDellaCarta },
    { tipo: 'notes_delete', toolCallId: 'c1', frase: 'It wants to delete a note', fraseChiave: 'server.perm.notes_delete', datoDellaCarta: 'Lista della spesa' });
  assert.equal(visto.eliminate.length, 1, 'il sì della persona vale come prima');
});

test('CARTA-12: un titolo lento non trattiene lo stop, e dopo lo stop nessuna carta si apre', async () => {
  const stop = new AbortController();
  const carte = [];
  let letture = 0;
  const chiedi = chiediConLaFrase((azione) => { carte.push(azione); return true; }, () => ({ id: 'c1', nome: 'notes_delete', argomenti: { id: 'n1' } }),
    { onLetturaSezione: () => { letture += 1; return new Promise(() => {}); } }, stop.signal);
  const attesa = verificaPermessoScrittura({ tipo: 'notes_delete', toolCallId: 'c1' },
    { livelloAccesso: 'accesso-pieno', permessiPerAttrezzo: { notes_delete: 'chiedi' }, chiediApprovazioneFn: chiedi, segnaleStop: stop.signal });
  await new Promise((risolvi) => { setTimeout(risolvi, 20); });
  assert.equal(letture, 1, 'la lettura è in corso');
  const inizio = performance.now();
  stop.abort();
  const esito = await attesa;
  assert.ok(performance.now() - inizio < ATTESA_TITOLO_MS / 2, 'lo stop risponde subito');
  assert.equal(esito.consentito, false);
  await new Promise((risolvi) => { setTimeout(risolvi, ATTESA_TITOLO_MS + 100); });
  assert.deepEqual(carte, []);
});

test('CARTA-14: fermata durante la lettura: nessuna carta, niente eliminato, e il giornale dice «fermato», non «rifiutato»', async (t) => {
  const casi = [['il titolo non arriva mai', () => new Promise(() => {})], ['il titolo arriva insieme allo stop', () => 'Lista della spesa']];
  for (const [caso, risposta] of casi) {
    const stop = new AbortController();
    const carte = [];
    const onLetturaSezione = () => { stop.abort(); return risposta(); };
    const chiedi = chiediConLaFrase((azione) => { carte.push(azione); return true; }, () => ({ id: 'c1', nome: 'notes_delete', argomenti: { id: 'n1' } }), { onLetturaSezione }, stop.signal);
    const esito = await verificaPermessoScrittura({ tipo: 'notes_delete', toolCallId: 'c1' },
      { livelloAccesso: 'accesso-pieno', permessiPerAttrezzo: { notes_delete: 'chiedi' }, chiediApprovazioneFn: chiedi, segnaleStop: stop.signal });
    assert.equal(esito.consentito, false, caso);
    assert.equal(esito.via, 'fermato-su-richiesta', caso);
    assert.match(esito.motivo, /stopped on request/u, caso);
    assert.doesNotMatch(esito.motivo, /did not approve/u, caso);

    const fermo = new AbortController();
    const visto = await giro(t, { permessiPerAttrezzo: { notes_delete: 'chiedi' }, segnaleStop: fermo.signal, onLetturaSezione: () => { fermo.abort(); return risposta(); } });
    await new Promise((risolvi) => { setTimeout(risolvi, ATTESA_TITOLO_MS + 50); });
    assert.deepEqual([carte, visto.carte, visto.eliminate], [[], [], []], caso);
  }
});

test('CARTA-15: due strumenti di fila nello stesso giro: ogni carta porta il suo titolo', async (t) => {
  const nomi = { n1: 'Lista della spesa', n2: 'Idee per il viaggio' };
  let n = 0;
  const chiama = (id, nota) => ({ id, type: 'function', function: { name: 'notes_delete', arguments: JSON.stringify({ id: nota }) } });
  const visto = await giro(t, {
    permessiPerAttrezzo: { notes_delete: 'chiedi' },
    onLetturaSezione: async (_nome, { id }) => nomi[id],
    fetchDiRete: async () => {
      const primo = n++ === 0;
      const message = primo ? { role: 'assistant', content: null, tool_calls: [chiama('c1', 'n1'), chiama('c2', 'n2')] } : { role: 'assistant', content: 'fatto' };
      return new Response(JSON.stringify({ choices: [{ message, finish_reason: primo ? 'tool_calls' : 'stop' }] }), { headers: { 'Content-Type': 'application/json' } });
    },
  });
  assert.deepEqual(visto.carte.map((carta) => [carta.toolCallId, carta.datoDellaCarta]), [['c1', nomi.n1], ['c2', nomi.n2]]);
  assert.equal(visto.eliminate.length, 2);
});

test('CARTA-16: un titolo scritto come HTML non entra nella notifica, e nell’esportazione resta testo in uno span di codice', async () => {
  const brutto = '<img src=x onerror=alert(1)>';
  const nota = { tipo: 'notes_delete', toolCallId: 'c1', ...await datiDellaCarta('notes_delete', { id: 'n1' }, { onLetturaSezione: async () => brutto }) };
  assert.equal(nota.datoDellaCarta, brutto);

  const scritte = [];
  const scrittori = creaScrittoriNotifiche({ registro: { scrivi: async (voce) => { scritte.push(voce); }, risolvi: async () => {}, voce: async () => null }, segnala: (errore) => { throw errore; } });
  scrittori.evento({ sessionId: 's1', nome: 'Una chat' }, { type: 'ApprovalRequested', requestId: 'q1', azione: nota });
  await new Promise((risolvi) => { setTimeout(risolvi, 20); });
  assert.equal(scritte.length, 1);
  assert.equal(scritte[0].azione, 'notes_delete');
  assert.doesNotMatch(JSON.stringify(scritte), /<img|onerror/u);

  const argomento = PAGINA.match(/tr\('app\.transcript\.approvalRequested', \{ azione: (descriviAzioneApprovazione\([^\n]*\)) \}\), ''\);/u)?.[1];
  assert.ok(argomento);
  const esporta = new Function('evento', 'descriviAzioneApprovazione', 'spanDiCodice', `return ${argomento};`);
  const dillo = (azione) => [testoDelCampo(azione, 'frase'), azione.datoDellaCarta].filter(Boolean).join(': ');
  assert.equal(esporta({ azione: nota }, dillo, spanDiCodice), `Vuole eliminare una nota: \`${brutto}\``);
  assert.equal(esporta({ azione: { ...nota, datoDellaCarta: 'a`<b>' } }, dillo, spanDiCodice), 'Vuole eliminare una nota: ``a`<b>``', 'un apice inverso nel titolo non chiude lo span');
  assert.equal(esporta({ azione: { ...nota, datoDellaCarta: undefined } }, dillo, spanDiCodice), 'Vuole eliminare una nota');
});

test('CARTA-13: chi non ha una frase, o l’ha già, passa com’era; gli argomenti di un’altra chiamata non si usano', async () => {
  const viste = [];
  let argomentiLetti = 0;
  const chiedi = chiediConLaFrase((azione) => { viste.push(azione); return 'risposta'; },
    () => { argomentiLetti += 1; return { id: 'altra', nome: 'notes_delete', argomenti: { id: 'n9' } }; }, ospite);
  const shell = { tipo: 'shell', comando: 'x', toolCallId: 'c1' };
  const luogo = { tipo: 'computer_use_places_remove', fraseChiave: 'server.perm.computer_use_places_remove', toolCallId: 'c1' };
  assert.equal(chiedi(shell), 'risposta', 'nella stessa chiamata, senza attese');
  assert.equal(chiedi(luogo), 'risposta');
  assert.ok(viste[0] === shell && viste[1] === luogo && argomentiLetti === 0);
  assert.equal(await chiedi({ tipo: 'notes_delete', toolCallId: 'c1' }), 'risposta');
  assert.equal(viste[2].fraseChiave, 'server.perm.notes_delete');
  assert.equal('datoDellaCarta' in viste[2], false);
});
