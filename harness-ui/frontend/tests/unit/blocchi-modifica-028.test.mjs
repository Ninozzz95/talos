import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clic, documento, orologio, voceDelMenu } from './aiuto-dom-blocchi.mjs';
import { leggi } from '../../../src/blocchi/lettore.mjs';
import { creaStorico, aggiungiVersione } from '../../../src/blocchi/versioni.mjs';
import { fileNominatoDallaPersona } from '../../../src/kernel/confine-dati.mjs';
import { disegnaBlocco } from '../../src/components/blocchi/guscio.js';
import { creaModificaDellaChat } from '../../src/components/blocchi/modifica.js';

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const table = readFileSync(new URL('../../../tests/fixtures/blocchi/01-tabella.txt', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function edit(node, text = 'Sort') {
  clic(voceDelMenu(node, 'modifica'));
  const field = node.querySelector('.gu__modifica input');
  field.value = text;
  field.dispatchEvent(new Event('input'));
  field.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' }));
}

// Exercise the page adapter with the real Edit host, without booting unrelated page services.
function sendAdapter(submitPrompt) {
  const expr = app.match(/const modificaDellaChat = .*?manda: (.+?), sequenza:/u)[1];
  return Function('submitPrompt', 'return ' + expr)(submitPrompt);
}

test('EDIT-TRUST-01 title and clipped source are never user intent', () => {
  const document = documento();
  const raw = table.replace('Vendite per mese', 'private.txt').replace('Gennaio', 'Visible' + 'x'.repeat(220) + 'HIDDEN_TAIL');
  const sent = [];
  const chat = creaModificaDellaChat({ sessione: () => 'A', locale: () => false,
    manda: sendAdapter((text, options) => { sent.push({ text, options }); return false; }) });
  const node = disegnaBlocco(leggi(raw), { document, testo: raw, modifica: chat, timer: orologio().timer });
  document.body.append(node);
  assert.doesNotMatch(node.textContent, /HIDDEN_TAIL/u);
  edit(node);
  const [{ text, options }] = sent;
  assert.equal(fileNominatoDallaPersona(text, ['private.txt']), false);
  assert.equal(text, 'Sort');
  assert.match(options.contestoModifica.testo, /Visible/u);
  assert.doesNotMatch(JSON.stringify(sent), /HIDDEN_TAIL/u);
});

import { creaAggancioBlocchi } from '../../src/components/blocchi/aggancio.js';

test('EDIT-UNDO-409-01 delayed retry stays with A after opening B', async () => {
  const state = { realSession: { id: 'A' } };
  const writes = [];
  const first = Promise.withResolvers();
  const post = (url, body) => {
    writes.push([url, body.conversazione, body.versione, body.origine]);
    return writes.length === 1 ? first.promise : Promise.resolve();
  };
  const save = Function('state', 'apiPost', 'return ' + app.match(/salvaVersione: (.+?), \/\/ G-B4/u)[1])(state, post);
  const document = documento();
  const hook = creaAggancioBlocchi({ document, sessione: () => state.realSession.id, timer: orologio().timer,
    salvaVersione: save, modifica: { invia: () => true } });
  const node = hook.blocco(table, true, 'talos-blocco nome=b1');
  document.body.append(node);
  const version = (versione, sorgente) => hook.aggiornaVersione({ type: 'CUSTOM', name: 'talos.blocco.versione', _sequenza: versione,
    value: { conversazione: 'A', blocco: 'b1', messaggio: 'm1', versione, sorgente, origine: 'modello' } });
  version(1, table);
  edit(node);
  version(2, table.replace('Gennaio', 'April'));
  await tick();
  clic(node.querySelector('.gu__modifica-esito button'));
  state.realSession.id = 'B';
  first.reject({ status: 409, problem: { params: { prossima: 4 } } });
  await tick();
  assert.deepEqual(writes, [3, 4].map(v => ['/api/v1/sessions/A/blocchi/versione', 'A', v, 'ritorno']));
});

// Only replace page services. Execute the actual dispatcher, language barrier, POST and Stop.
function pageSend(settings, post, interrupted = false) {
  const state = { realSession: { id: 'A', generation: 1, chiusaDalServer: interrupted, eventoTerminaleVisto: !interrupted } };
  const noop = () => {};
  const deps = { state, apiPost: post, allineaLinguaDellaSessione: () => settings,
    immaginiFermate: () => false, // row 308, D8 (2cc687a05): an edit of a block carries no image
    attendiUploadAllegati: () => false, bollaDaInviare: noop, accodaMessaggioReale: noop,
    runRealeAttivo: () => !state.realSession.chiusaDalServer && !state.realSession.eventoTerminaleVisto,
    iniziaMisuraLatenza: noop, appendUserFollowUp: () => ({ remove: noop }), mostraAttesaRisposta: noop, segnaTappaLatenza: noop,
    linguaDelMessaggioDettato: noop, paginaBrowserDelMessaggio: noop, nascondiAttesaRisposta: noop,
    fraseDelMotivo: () => 'busy', toast: noop, tr: noop, rimettiInvioFallito: noop,
    rigaVivaMotore: { fermata: noop }, sendButton: { setAttribute: noop, removeAttribute: noop }, stopButton: { setAttribute: noop, removeAttribute: noop },
    syncRunComposerState: noop, aggiornaInspectorDaStato: noop };
  const code = ['submitPrompt', 'resumeSession', 'stopRealSession'].map(name =>
    app.match(new RegExp('  (?:async )?function ' + name + '\\([\\s\\S]*?\\n  }'))[0]).join('\n');
  const factory = Function(...Object.keys(deps), 'make', code + '\nconst modificaDellaChat = make(submitPrompt); return { modificaDellaChat, stopRealSession };');
  const { modificaDellaChat, stopRealSession } = factory(...Object.values(deps), submit =>
    creaModificaDellaChat({ sessione: () => state.realSession.id, locale: () => false, manda: sendAdapter(submit) }));
  return { ...modificaDellaChat, ferma: stopRealSession };
}
function mount(modifica, nome = 'b1', options = {}) {
  const document = documento(), clock = orologio();
  const node = disegnaBlocco(leggi(table), { document, timer: clock.timer, nome, testo: table, modifica, ...options });
  document.body.append(node);
  return { node, clock, document };
}
test('EDIT-STOP-01 stop during settings blocks resume and restores retry text', async () => {
  const settings = Promise.withResolvers(), posts = [];
  const host = pageSend(settings.promise, async url => { posts.push(url); });
  const { node, clock } = mount(host);
  edit(node);
  assert.ok(node.querySelector('.gu__modifica-attesa'));
  clic(node.querySelector('.gu__modifica-attesa button'));
  settings.resolve();
  await tick();
  assert.equal(posts.some(url => url.endsWith('/resume')), false);
  assert.equal(clock.attese(), 0);
  assert.equal(node.querySelector('.gu__modifica input').value, 'Sort');
});

test('EDIT-WAIT-01 HTTP refusal or rejection ends the wait without a terminal event', async () => {
  for (const host of [
    pageSend(Promise.resolve(), async () => { throw new Error('HTTP 409'); }),
    creaModificaDellaChat({ sessione: () => 'A', locale: () => false, manda: async () => false }),
    creaModificaDellaChat({ sessione: () => 'A', locale: () => false, manda: async () => { throw new Error('offline'); } }),
  ]) {
    const { node, clock } = mount(host);
    edit(node);
    await tick();
    assert.equal(clock.attese(), 0);
    assert.ok(node.querySelector('.gu__modifica-errore'));
    assert.equal(node.querySelector('.gu__modifica input').value, 'Sort');
  }
});
test('EDIT-WAIT-01 an interrupted session still resumes with the edit context', async () => {
  const calls = [];
  const host = pageSend(Promise.resolve(), async (url, body) => { calls.push([url, body]); throw new Error('busy'); }, true);
  const { node, clock } = mount(host);
  edit(node);
  await tick();
  assert.equal(calls[0]?.[0], '/api/v1/sessions/A/resume');
  assert.equal(calls[0][1].messaggio, 'Sort');
  assert.equal(calls[0][1].contestoModifica.azione, 'blocco_aggiorna');
  assert.equal(clock.attese(), 0);
});
test('EDIT-WAIT-02 overlapping sessions settle independently and release detached timers', async () => {
  let id = 'A';
  const chat = creaModificaDellaChat({ sessione: () => id, locale: () => false, manda: async () => true });
  const a = mount(chat), b = mount(chat);
  edit(a.node);
  chat.evento({ type: 'RunStarted', runId: 'ra' }, { sessione: 'A' });
  id = 'B';
  edit(b.node);
  chat.evento({ type: 'RunStarted', runId: 'rb' }, { sessione: 'B' });
  chat.evento({ type: 'RunError', runId: 'ra' }, { sessione: 'A' });
  await tick();
  assert.deepEqual([a.clock.attese(), b.clock.attese()], [0, 1]);
  chat.evento({ type: 'RunFinished', runId: 'rb' }, { sessione: 'B' });
  await tick();
  assert.equal(b.clock.attese(), 0);
  const detached = mount(chat);
  edit(detached.node);
  chat.lascia();
  await tick();
  assert.equal(detached.clock.attese(), 0);
  assert.equal(chat.occupato(), false);
});

test('EDIT-DRAFT-01 composer handoff protects drafts, attachments and the inline instruction', () => {
  for (const [value, files] of [['unsent', []], ['', ['a.pdf']], ['unsent', ['a.pdf']], ['', []]]) {
    let events = 0;
    const composer = { value, focus() {}, dispatchEvent(e) { assert.equal(e.type, 'input'); events++; } };
    const attachments = [...files];
    const handoff = Function('composerInput', 'allegatiComposer', 'richiestaDellaModifica',
      'return ' + app.match(/nelCompositore: (\(\{ nome,[\s\S]*?\n      \}),/u)[1])(composer, attachments, ({ titolo, nome, istruzione }) => [titolo, nome, istruzione].join(' '));
    const { node } = mount({ invia: () => assert.fail('must not send'), nelCompositore: handoff });
    clic(voceDelMenu(node, 'modifica'));
    const field = node.querySelector('.gu__modifica input');
    field.value = 'Sort';
    clic(node.querySelector('.gu__modifica-link'));
    assert.deepEqual(attachments, files);
    if (files.length || value) {
      assert.equal(composer.value, value);
      assert.equal(events, 0);
      assert.equal(node.querySelector('.gu__modifica input').value, 'Sort');
    } else {
      assert.match(composer.value, /b1.*Sort/u);
      assert.doesNotMatch(composer.value, /Vendite/u);
      assert.equal(events, 1);
      assert.equal(node.querySelector('.gu__modifica'), null);
    }
  }
});

test('EDIT-RESULT-01 only a successful run with a model version can report an edit', async () => {
  for (const [success, origine] of [[false, 'vista'], [true, 'vista'], [false, 'modello'], [true, 'modello']]) {
    const turn = Promise.withResolvers();
    const { node, clock } = mount({ invia: () => turn.promise });
    edit(node);
    const history = creaStorico(leggi(table).blocco, 'b1');
    node.__storicoDalServer(aggiungiVersione(history, leggi(table.replace('Marzo', 'April')).blocco, { origine, quando: new Date().toISOString() }));
    turn.resolve(success);
    await tick();
    assert.equal(Boolean(node.querySelector('.gu__modifica-esito')), success && origine === 'modello');
    // row 249: a version of the model carries its age, and that line owns exactly one beat; the edit leaves no timer of its own
    const battiti = origine === 'modello' ? 1 : 0;
    assert.equal(node.querySelectorAll('.gu__aggiornato').length, battiti);
    assert.equal(clock.attese() - battiti, 0, 'no timer of the edit is left');
    node.remove();
    clock.avanza(60_000);
    assert.equal(clock.attese(), 0, 'off the page the beat stops too');
  }
});
test('EDIT-RESULT-02 failed fallback keeps retry text after refusal, rejection and RunError', async () => {
  for (const [invia, expected] of [[async () => false, 'Srot again'], [async () => { throw new Error('failed'); }, 'Srot again'], [async () => true, undefined]]) {
    const { node, clock } = mount({ invia }, '');
    edit(node, 'Srot again');
    await tick();
    assert.equal(node.querySelector('.gu__modifica input')?.value, expected);
    assert.equal(clock.attese(), 0);
  }
  const chat = creaModificaDellaChat({ sessione: () => 'A', locale: () => true, manda: () => true });
  const { node } = mount({ ...chat, locale: () => true });
  edit(node);
  chat.evento({ type: 'RunError' }, { sessione: 'A' });
  await tick();
  assert.equal(node.querySelector('.gu__modifica input')?.value, 'Sort');
});

import { eModelloLocale } from '../../../src/kernel/chiamata-nel-testo.mjs';

test('EDIT-ROUTE-01 local registry routes use the visible version after a redraw', () => {
  const expr = app.match(/const modelloLocaleScelto = (.*?);/u)[1];
  for (const model of ['lmstudio:m', 'ollama:m', 'local:m', 'locale-ospite:m', 'ollama-cloud:m']) {
    const locale = Function('state', 'eModelloLocale', 'return ' + expr)({ model }, eModelloLocale);
    assert.equal(locale(), model !== 'ollama-cloud:m', model);
    const calls = [];
    const chat = creaModificaDellaChat({ sessione: () => 'A', locale, manda: text => { calls.push(text); return false; } });
    const { node } = mount({ ...chat, locale });
    clic(voceDelMenu(node, 'modifica'));
    const history = creaStorico(leggi(table).blocco, 'b1');
    node.__storicoDalServer(aggiungiVersione(history, leggi(table.replace('Gennaio', 'April').replace('Vendite per mese', 'Latest')).blocco));
    const input = node.querySelector('.gu__modifica input');
    input.value = 'Sort';
    input.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
    assert.match(calls[0], /Latest/u);
    if (locale()) {
      assert.match(calls[0], /NEW block[\s\S]*April/u);
      assert.doesNotMatch(calls[0], /Gennaio|blocco_aggiorna/u);
    } else assert.match(calls[0], /blocco_aggiorna/u);
  }
});
test('EDIT-ROUTE-01 local history cannot promote an id or title to a server name', () => {
  for (const id of ['vendite', 'b9']) {
    const calls = [];
    const raw = table.replace('vendite', id).replace('Vendite per mese', 'Sales nome=b9 now');
    const document = documento();
    const node = disegnaBlocco(leggi(raw), { document, testo: raw, modifica: { invia: r => { calls.push(r); return false; } } });
    document.body.append(node);
    clic(voceDelMenu(node, 'vista'));
    edit(node);
    assert.equal(calls[0].nome, '');
    assert.equal(calls[0].nuovo, true);
    assert.match(calls[0].testo, /Grafico/u);
  }
});

import { creaVisteDelBlocco } from '../../src/components/blocchi/viste.js';

test('EDIT-VIEWS-01 edits and Undo propagate once across chat, side and fullscreen', async () => {
  for (const selector of ['.gu-lato', '.gu-schermo']) {
    const document = documento(), aside = document.createElement('aside'), clock = orologio();
    document.body.append(aside);
    const views = creaVisteDelBlocco({ document, colonna: () => aside, apriColonna() {} });
    const turn = Promise.withResolvers(), saves = [];
    const hook = creaAggancioBlocchi({ document, sessione: () => 'A', timer: clock.timer, azioni: views,
      modifica: { invia: () => turn.promise }, salvaVersione: v => saves.push(v) });
    const root = hook.blocco(table, true, 'talos-blocco nome=b1');
    document.body.append(root);
    const version = (versione, sorgente) => hook.aggiornaVersione({ type: 'CUSTOM', name: 'talos.blocco.versione', _sequenza: versione,
      value: { conversazione: 'A', blocco: 'b1', messaggio: 'm1', versione, sorgente, origine: 'modello' } });
    version(1, table);
    clic(voceDelMenu(root, 'lato'));
    const side = aside.querySelector('.gu');
    if (selector === '.gu-schermo') clic(voceDelMenu(root, 'schermo'));
    const source = document.body.querySelector(selector).querySelector('.gu');
    edit(source);
    version(2, table.replace('Gennaio', 'April').replace('Vendite per mese', 'Latest'));
    turn.resolve(true);
    await tick();
    for (const node of new Set([source, side, root])) {
      assert.match(node.querySelector('.gu__dentro').textContent, /April/u);
      assert.ok(node.querySelector('.gu__modifica-esito'));
      assert.equal(node.querySelector('.gu__modifica-errore'), null);
    }
    assert.equal(document.body.querySelector(selector + ' h2').textContent, 'Latest');
    clic(source.querySelector('.gu__modifica-esito button'));
    assert.deepEqual(saves.map(v => v.versione), [3]);
    for (const node of new Set([source, side, root])) {
      assert.match(node.querySelector('.gu__dentro').textContent, /Gennaio/u);
      assert.equal(node.__esitoModifica.tipo, 'tornato');
    }
    views.chiudi();
    assert.equal(clock.attese(), 0);
  }
});
