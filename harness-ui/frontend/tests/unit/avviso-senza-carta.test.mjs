/*
 * Owner 20/12/2026 («Permessi in accesso completo»): in Accesso pieno i ganci e la configurazione di git e i file dell'uso del computer si
 *   cambiano senza carta, e la persona lo deve VEDERE nella chat. Qui: la riga, le sue parole, «Annulla» solo dove annulla davvero, una
 *   riga sola per avviso anche alla rigiocata, e il passaggio dalla porta esistente (`avviso-file-computer-use.js`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTO_SENZA_CARTA, leggiAvvisoSenzaCarta, testiAvvisoSenzaCarta } from '../../src/components/avviso-senza-carta.js';
import { leggiAvvisoFileComputerUse, testiAvvisoFileComputerUse, aggiornaRigaAvvisoFileComputerUse } from '../../src/components/avviso-file-computer-use.js';
import { trascriviEventoInterno } from '../../src/components/trascrizione-eventi-interni.js';
import { impostaLingua } from '../../src/components/lingua.js';
import { EVENTO_SENZA_CARTA as EVENTO_DEL_SERVER, SCHEMA_ANNULLA_GIT } from '../../../src/git-senza-carta.mjs';

const ID = 'git-11111111-2222-4333-8444-555555555555';
const evento = (valore = {}) => ({ type: 'CUSTOM', name: EVENTO_SENZA_CARTA, value: { idAvviso: ID, genere: 'git', file: ['.git/hooks/pre-commit'], annulla: ID, testo: 'server words', ...valore } });
const giro = () => new Promise((r) => { setTimeout(r, 0); });

function documentoFinto() {
  const corrisponde = (n, sel) => {
    if (/^[a-z]+$/u.test(sel)) return n.tagName === sel.toUpperCase();
    if (sel === '[data-avviso-senza-carta]') return n.dataset.avvisoSenzaCarta !== undefined;
    return sel.split('.').filter(Boolean).every((c) => n.className.split(' ').includes(c));
  };
  const crea = (tag) => ({
    tagName: tag.toUpperCase(), className: '', dataset: {}, children: [], attributi: {}, ascoltatori: {}, hidden: false, disabled: false, id: '', _testo: '',
    get textContent() { return this._testo || this.children.map((c) => c.testo ?? c.textContent ?? '').join(''); },
    set textContent(v) { this._testo = String(v); this.children = []; },
    set innerHTML(_v) { throw new Error('mai HTML'); },
    setAttribute(k, v) { this.attributi[k] = String(v); }, getAttribute(k) { return this.attributi[k] ?? null; },
    addEventListener(tipo, f) { (this.ascoltatori[tipo] ??= []).push(f); }, click() { return Promise.all((this.ascoltatori.click ?? []).map((f) => f())); },
    append(...figli) { this.children.push(...figli); },
    replaceChildren(...figli) { this._testo = ''; this.children = [...figli]; },
    tutti() { return this.children.filter((c) => c.tagName).flatMap((c) => [c, ...c.tutti()]); },
    querySelectorAll(sel) { return this.tutti().filter((n) => corrisponde(n, sel)); },
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; },
  });
  return { createElement: crea, createTextNode: (testo) => ({ testo }) };
}

/** Una riga disegnata dalla porta esistente, con un server finto che risponde `disponibile` e poi `esiti` in fila. */
async function riga(valore = {}, { disponibile = true, esiti = [] } = {}) {
  impostaLingua('en');
  const doc = documentoFinto();
  const colonna = doc.createElement('div');
  const chiamate = [];
  const annulla = (sessionId) => ({
    anteprima: async (id) => { chiamate.push(['anteprima', sessionId, id]); if (disponibile === 'errore') throw new Error('rete'); return { ok: true, disponibile }; },
    annulla: async (id) => { chiamate.push(['annulla', sessionId, id]); const e = esiti.shift(); if (e instanceof Error) throw e; return e; },
  });
  const disegna = (v = {}, sessionId = 's1') => aggiornaRigaAvvisoFileComputerUse(colonna, leggiAvvisoFileComputerUse(evento({ ...valore, ...v })), { sessionId, document: doc, annulla });
  const gruppo = disegna();
  await giro();
  return { gruppo, colonna, chiamate, disegna, tasto: () => gruppo.querySelector('.talos-senza-carta__annulla'), esito: () => gruppo.querySelector('.talos-senza-carta__esito'), titolo: () => gruppo.querySelector('span').textContent };
}

test('SC-UI-01 lettura: lo stesso nome del server, solo eventi con un id e un genere noti; «Annulla» solo con un id che la rotta accetta', () => {
  assert.equal(EVENTO_SENZA_CARTA, EVENTO_DEL_SERVER);
  assert.equal(SCHEMA_ANNULLA_GIT.test(ID), true, 'l id delle prove è di quelli veri');
  assert.equal(leggiAvvisoSenzaCarta(evento()).annulla, ID);
  for (const valore of [{ annulla: undefined }, { annulla: 'git-../../x' }, { annullato: true }, { genere: 'computer-use' }]) assert.equal(leggiAvvisoSenzaCarta(evento(valore)).annulla, null, JSON.stringify(valore));
  for (const valore of [{ idAvviso: '' }, { idAvviso: 7 }, { genere: 'altro' }]) assert.equal(leggiAvvisoSenzaCarta(evento(valore)), null, JSON.stringify(valore));
  for (const e of [null, { type: 'CUSTOM', name: 'altro', value: evento().value }, { type: 'RunStarted', name: EVENTO_SENZA_CARTA, value: evento().value }, { ...evento(), value: null }]) assert.equal(leggiAvvisoSenzaCarta(e), null);
});

test('SC-UI-02 parole: git, uso del computer, annullato, senza annulla; in inglese e in italiano', () => {
  const di = (valore) => testiAvvisoSenzaCarta(leggiAvvisoSenzaCarta(evento(valore)));
  impostaLingua('en');
  assert.deepEqual(di({}), { riga: 'Full access: git settings changed without asking', dettagli: 'These files can make git run programs later. Changed: .git/hooks/pre-commit.' });
  assert.equal(di({ file: [], annulla: undefined, comando: 'git config --global core.editor x' }).dettagli, 'These files can make git run programs later. TALOS can’t undo this one. Command: git config --global core.editor x');
  assert.deepEqual(di({ annullato: true }), { riga: 'Git settings put back as they were', dettagli: 'Put back: .git/hooks/pre-commit.' });
  const cu = di({ genere: 'computer-use', file: ['.computer-use-luoghi.json'], annulla: undefined });
  assert.equal(cu.riga, 'Full access: computer use settings changed without asking');
  assert.doesNotMatch(cu.dettagli, /undo/u);
  impostaLingua('it');
  assert.equal(di({}).riga, 'Accesso pieno: impostazioni di git cambiate senza chiedere');
  assert.equal(di({ genere: 'computer-use' }).riga, 'Accesso pieno: impostazioni dell’uso del computer cambiate senza chiedere');
  assert.equal(di({ annullato: true }).riga, 'Impostazioni di git rimesse com’erano');
  impostaLingua('en');
});

test('SC-UI-03 la porta esistente la disegna e la esporta; i dettagli si aprono; tutto entra come testo', async () => {
  const comando = 'echo "<img src=x onerror=alert(1)>" > .git/hooks/pre-commit';
  const r = await riga({ comando });
  assert.ok(r.gruppo.className.split(' ').includes('talos-window-note'), 'lo stesso contenitore della riga sorella');
  assert.equal(r.titolo(), 'Full access: git settings changed without asking');
  const dettagli = r.gruppo.querySelector('.talos-senza-carta__dettagli');
  assert.equal(dettagli.hidden, true);
  const apri = r.gruppo.querySelector('button');
  assert.equal(apri.getAttribute('aria-controls'), dettagli.id);
  apri.click();
  assert.deepEqual([dettagli.hidden, apri.getAttribute('aria-expanded')], [false, 'true']);
  assert.ok(dettagli.textContent.includes(comando), 'il comando intero, come testo');
  assert.equal(dettagli.querySelector('pre').textContent, 'server words');
  assert.deepEqual(trascriviEventoInterno(evento(), {}), { testo: 'Full access: git settings changed without asking' });
  assert.equal(testiAvvisoFileComputerUse(leggiAvvisoFileComputerUse(evento())).riga, 'Full access: git settings changed without asking');
});

test('SC-UI-04 «Annulla» si vede solo se il server ha ancora la copia; senza id non si chiede niente', async () => {
  const c = await riga();
  assert.deepEqual([c.tasto().hidden, c.tasto().textContent, c.chiamate], [false, 'Undo', [['anteprima', 's1', ID]]]);
  assert.equal((await riga({}, { disponibile: false })).tasto().hidden, true);
  assert.equal((await riga({}, { disponibile: 'errore' })).tasto().hidden, true);
  for (const valore of [{ annulla: undefined }, { genere: 'computer-use' }, { annullato: true }]) {
    const senza = await riga(valore);
    assert.deepEqual([senza.tasto(), senza.chiamate], [null, []], JSON.stringify(valore));
  }
});

test('SC-UI-05 il clic: annullato riscrive la riga; ogni no dice perché e lascia riprovare, tranne quando la copia non c\'è più', async () => {
  const si = await riga({}, { esiti: [{ ok: true, file: ['.git/hooks/pre-commit'] }] });
  await si.tasto().click();
  assert.deepEqual(si.chiamate.at(-1), ['annulla', 's1', ID]);
  assert.deepEqual([si.titolo(), si.tasto().hidden], ['Git settings put back as they were', true]);
  const no = await riga({}, { esiti: [{ ok: false, perche: 'cambiato-dopo' }, new Error('rete'), { ok: false, perche: 'copia-assente' }] });
  const attesi = [[/changed again after this/u, false], [/^Not undone\. Try again\.$/u, false], [/no longer has the earlier version/u, true]];
  for (const [testo, nascosto] of attesi) {
    await no.tasto().click();
    assert.match(no.esito().textContent, testo);
    assert.deepEqual([no.esito().hidden, no.esito().getAttribute('role'), no.tasto().hidden, no.tasto().disabled], [false, 'status', nascosto, false]);
  }
  assert.equal(no.titolo(), 'Full access: git settings changed without asking', 'niente è stato annullato');
});

test('SC-UI-06 una riga per avviso e per chat: la rigiocata non la raddoppia, «annullato» la aggiorna e la rigiocata di prima non lo cancella', async () => {
  const r = await riga();
  assert.equal(r.disegna(), r.gruppo);
  assert.equal(r.disegna({ annullato: true }), r.gruppo);
  assert.deepEqual([r.titolo(), r.tasto().hidden, r.gruppo.querySelector('.talos-context-separator').getAttribute('aria-label')], ['Git settings put back as they were', true, 'Git settings put back as they were']);
  r.disegna();
  assert.equal(r.titolo(), 'Git settings put back as they were');
  assert.equal(r.colonna.querySelectorAll('[data-avviso-senza-carta]').length, 1);
  r.disegna({ idAvviso: 'altro' }); r.disegna({}, 's2');
  assert.equal(r.colonna.querySelectorAll('[data-avviso-senza-carta]').length, 3);
});
