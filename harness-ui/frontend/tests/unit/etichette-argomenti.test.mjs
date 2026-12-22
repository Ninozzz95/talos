import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as etichette from '../../src/components/etichette-argomenti.js';

const { etichettaArgomento } = etichette;
import { impostaLingua } from '../../src/components/lingua.js';
import { AREE } from '../../src/i18n/testi/index.js';

const testiApp = AREE.app; // the whole area: the fields of the flow tools live in `attrezzi-flussi.js`

/*
 * 27/10/2026 (parità col Mobile, T8): il nome di un argomento d'attrezzo nel corpo dell'attività si dice nella lingua dell'interfaccia.
 * I campi si leggono dagli SCHEMI DEL KERNEL (ogni `nome: { type: '…'` di talosHarness.mjs): un campo nuovo senza voce fa diventare
 * rossa questa prova invece di comparire grezzo a schermo. Al contrario: un campo che il kernel non ha (MCP) resta il suo nome.
 */
const kernel = readFileSync(new URL('../../../src/kernel/talosHarness.mjs', import.meta.url), 'utf8');
const CAMPI = [...new Set([...kernel.matchAll(/^\s+([A-Za-z_][A-Za-z0-9_]*): \{ ?type: '/gmu)].map((m) => m[1]))].sort();

test('ARG-ETICHETTE-01 ogni campo degli schemi del kernel ha la sua voce, in inglese e in italiano', () => {
  assert.ok(CAMPI.length >= 100, `premessa: dagli schemi escono ${CAMPI.length} campi, attesi oltre 100 (la lettura degli schemi è rotta?)`);
  for (const lingua of ['en', 'it']) {
    const mancanti = CAMPI.filter((c) => typeof testiApp[lingua][`activity.arg.${c}`] !== 'string' || !testiApp[lingua][`activity.arg.${c}`].trim());
    assert.deepEqual(mancanti, [], `${lingua}: campi del kernel senza la voce app.activity.arg.<campo>`);
  }
});

test('ARG-ETICHETTE-02 il campo si dice nella lingua scelta, qualunque sia la lingua del suo nome', () => {
  impostaLingua('en');
  assert.equal(etichettaArgomento('percorso'), 'path');
  assert.equal(etichettaArgomento('comando'), 'command');
  assert.equal(etichettaArgomento('path'), 'path');
  impostaLingua('it');
  assert.equal(etichettaArgomento('path'), 'percorso');
  assert.equal(etichettaArgomento('contenuto'), 'contenuto');
  assert.equal(etichettaArgomento('phone'), 'dispositivo', 'mai «telefono» (owner 22/10)');
  impostaLingua('en');
});

test('ARG-ETICHETTE-03 AL CONTRARIO: un campo che il kernel non ha (un server MCP) resta il suo nome, mai una chiave grezza', () => {
  impostaLingua('it');
  assert.equal(etichettaArgomento('repo_owner'), 'repo_owner');
  assert.equal(etichettaArgomento('a-b'), 'a-b');
  assert.equal(etichettaArgomento(''), '');
  assert.ok(!/^app\./u.test(etichettaArgomento('qualcosaDiNuovo')));
  impostaLingua('en');
});

/*
 * 11/12/2026, riga 47 (P1): il VALORE di un argomento annidato si legge anche lui. La carta del computer use manda
 *   `apps: [{ name, exe }]` (talosHarness.mjs, schema di computer_use) e il corpo della riga mostrava `[{"name":…,"exe":…}]`.
 *   Ora ogni elemento è «nome: System Information · file del programma: msinfo32.exe», coi nomi dei campi dalle stesse voci.
 *   Al contrario, una forma che non si sa leggere (un server MCP: chiave `a-b`, oggetti dentro oggetti) resta grezza, ma solo
 *   dentro «Dettagli tecnici», chiuso (condizione 2 del giudice): mai JSON in chiaro nel corpo. Hermes tiene il grezzo dietro
 *   un'apertura chiusa di serie (`apps/desktop/src/components/assistant-ui/tool/fallback.tsx:121-124`, clone del 02/12).
 */
test('ARG-ETICHETTE-04 il valore annidato si legge nella lingua dell interfaccia; al contrario una forma MCP resta grezza', () => {
  const { valoreArgomento } = etichette;
  assert.equal(typeof valoreArgomento, 'function', 'etichette-argomenti.js esporta valoreArgomento');
  const apps = [{ name: 'System Information', exe: 'msinfo32.exe' }, { name: 'Notepad', exe: 'notepad.exe' }];
  impostaLingua('it');
  const it = valoreArgomento(apps);
  assert.ok(it.includes('file del programma: msinfo32.exe'), it);
  assert.ok(it.includes('nome: System Information'), it);
  assert.ok(it.includes('file del programma: notepad.exe'), it);
  assert.ok(!it.includes('{"') && !it.includes('"exe"'), `mai JSON a schermo: ${it}`);
  assert.equal(it.split('\n').length, 2, 'un programma per riga');
  impostaLingua('en');
  const en = valoreArgomento(apps);
  assert.ok(en.includes('program file: msinfo32.exe'), en);
  assert.ok(!en.includes('{"'), en);
  assert.equal(valoreArgomento({ name: 'Paint', exe: 'mspaint.exe' }), 'name: Paint · program file: mspaint.exe');
  /* com'era: una stringa resta sé stessa, un numero il suo testo */
  assert.equal(valoreArgomento('ciao'), 'ciao');
  assert.equal(valoreArgomento(3), '3');
  assert.equal(valoreArgomento(true), 'true');
  /* al contrario: le forme che non si sanno leggere restano il JSON di prima */
  impostaLingua('it');
  assert.equal(valoreArgomento({ 'a-b': 1 }), '{"a-b":1}');
  assert.equal(valoreArgomento([{ 'a-b': 1 }]), '[{"a-b":1}]');
  assert.equal(valoreArgomento({ name: { nested: 1 } }), '{"name":{"nested":1}}');
  assert.equal(valoreArgomento([]), '[]');
  assert.equal(valoreArgomento({}), '{}');
  assert.equal(valoreArgomento(['a', 'b', 3]), 'a\nb\n3', 'un elenco di valori semplici: uno per riga');
  assert.equal(valoreArgomento([['a']]), '[["a"]]');
  assert.equal(etichette.valoreGrezzo([]), false, 'un vuoto non è un grezzo da nascondere');
  assert.equal(etichette.valoreGrezzo(['a']), false);
  assert.equal(etichette.valoreGrezzo({ 'a-b': 1 }), true);
  assert.equal(etichette.valoreGrezzo(apps), false);
  assert.equal(etichette.valoreGrezzo('ciao'), false);
  assert.equal(etichette.valoreGrezzo(3), false);
  assert.equal(etichette.valoreGrezzo(null), false, 'un null è un valore, non un grezzo da nascondere');
  /* ogni valore semplice dentro un oggetto si legge: un sì/no e un vuoto non lo fanno tornare JSON */
  const misto = valoreArgomento({ name: 'Paint', zzflag: true, zzvuoto: null });
  assert.equal(misto, 'nome: Paint · zzflag: true · zzvuoto: null');
  impostaLingua('en');
});

/* La stessa cosa nel disegno vero: `renderizzaArgomentiAttrezzo` si ritaglia da app.js (come RIGA-FINE) e gira su un DOM finto. */
const APP = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
function corpoFunzione(sorgente, nome) {
  const inizio = sorgente.search(new RegExp(`function ${nome}\\s*\\(`));
  if (inizio === -1) return null;
  const dopo = /\)\s*\{\s*\n/u.exec(sorgente.slice(inizio));
  const apertura = inizio + dopo.index + dopo[0].indexOf('{');
  let livello = 0;
  for (let i = apertura; i < sorgente.length; i += 1) {
    if (sorgente[i] === '{') livello += 1;
    else if (sorgente[i] === '}') { livello -= 1; if (livello === 0) return sorgente.slice(inizio, i + 1); }
  }
  return null;
}
function elemento(tag) {
  const el = {
    tagName: tag.toUpperCase(), className: '', dataset: {}, children: [], _testo: '', open: false,
    get textContent() { return el.children.length ? el.children.map((c) => c.textContent).join('') : el._testo; },
    set textContent(v) { el.children = []; el._testo = String(v); },
    appendChild(c) { el.children.push(c); return c; },
    append(...c) { el.children.push(...c); },
    replaceChildren(...c) { el.children = [...c]; },
  };
  return el;
}
/** il testo che si vede senza aprire niente: dentro un <details> chiuso si vede solo il <summary> */
function testoAVista(el) {
  if (el.tagName === 'DETAILS' && !el.open) return el.children.filter((c) => c.tagName === 'SUMMARY').map((c) => c.textContent).join('');
  return el.children.length ? el.children.map(testoAVista).join('') : el._testo;
}
function disegna(argomenti) {
  const fonti = ['textElement', 'renderizzaArgomentiAttrezzo'].map((n) => corpoFunzione(APP, n));
  const ambiente = {
    document: { createElement: elemento, createTextNode: (t) => { const n = elemento('#text'); n.textContent = t; return n; } },
    tr: (k) => k, localeUI: () => 'it-IT', etichettaArgomento: etichette.etichettaArgomento,
    valoreArgomento: etichette.valoreArgomento, valoreGrezzo: etichette.valoreGrezzo,
    argomentiDellaRiga: () => null, argomentiGrezziDellaRiga: () => '',
  };
  const nomi = Object.keys(ambiente);
  const { renderizzaArgomentiAttrezzo } = new Function(...nomi, `${fonti.join('\n')}\nreturn { renderizzaArgomentiAttrezzo };`)(...nomi.map((k) => ambiente[k]));
  const contenitore = elemento('div');
  renderizzaArgomentiAttrezzo(contenitore, JSON.stringify(argomenti), argomenti, { finito: true });
  return contenitore;
}

test('ARG-ETICHETTE-05 nel corpo della riga: i programmi si leggono, il JSON di una forma MCP solo dentro «Dettagli tecnici» chiuso', () => {
  impostaLingua('it');
  const cu = disegna({ task: 'Apri le informazioni di sistema', apps: [{ name: 'System Information', exe: 'msinfo32.exe' }] });
  const vistaCu = testoAVista(cu);
  assert.ok(vistaCu.includes('file del programma: msinfo32.exe'), vistaCu);
  assert.ok(!vistaCu.includes('{"'), `mai JSON a vista: ${vistaCu}`);
  const mcp = disegna({ repo_owner: 'talos', filtro: { 'a-b': 1, c: [2] } });
  const vistaMcp = testoAVista(mcp);
  assert.ok(vistaMcp.includes('repo_owner:'), vistaMcp);
  assert.ok(!vistaMcp.includes('{"'), `il grezzo MCP non si vede finché non si apre: ${vistaMcp}`);
  assert.ok(vistaMcp.includes('app.activity.technicalDetails'), `l apertura si chiama «Dettagli tecnici»: ${vistaMcp}`);
  assert.ok(mcp.textContent.includes('{"a-b":1,"c":[2]}'), 'aperto, il grezzo c è tutto (è quello che si incolla in una segnalazione)');
  impostaLingua('en');
});
