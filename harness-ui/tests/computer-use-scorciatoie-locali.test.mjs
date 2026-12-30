/*
 * CU-V1c, voce 3 (owner 19/12): scorciatoie locali per scroll e find, come «Local shortcuts» di Freefall. Solo le frasi senza dubbio, su
 * una finestra già scelta, diventano il comando senza il modello; la carta e i permessi restano quelli di sempre. Ogni dubbio va al modello.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { scorciatoia, soloFattoIndietro, conScorciatoie } from '../src/computer-use/scorciatoie-locali.mjs';
import { PROGRAMMI } from '../src/computer-use/attrezzo.mjs';
import { appSimulata } from './aiuto/app-simulata.mjs';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from './freno-finto-029.mjs';

const NOMI = { app: 'notepad', programmi: PROGRAMMI }; // CU-V1e: il nome dell'app e i suoi nomi detti, mai il titolo della finestra

async function corsa(testo, { risposte = [{ done: { success: true, note: 'ok' } }], carta = 'Allow' } = {}) {
  const aiutante = appSimulata({ ackMs: 1 });
  let chiamate = 0; let carte = 0; const eventi = [];
  const sessione = {
    testoDellaPersona: testo, motoRidotto: () => true,
    chiediModello: async () => { const r = risposte[Math.min(chiamate, risposte.length - 1)]; chiamate += 1; return { testo: JSON.stringify(r), usage: {} }; },
    chiediDomanda: async (qs) => { carte += 1; return { status: 'answered', answers: Object.fromEntries(qs.map((q) => [q.id, carta])) }; },
    emetti: (nome, d) => { eventi.push([nome, d]); },
  };
  const ospite = creaOspiteComputerUse({ aiutante, pidDiTalos: 1, pidDelGuscio: null });
  const r = await ospite(NOME_COMPUTER_USE, { task: testo }, { fase: 'esegui', toolCallId: 'sl-1', segnale: new AbortController().signal, livelloAccesso: 'scrittura-progetto', sessione });
  return { r, chiamate, carte, eventi, app: aiutante.app, azioni: aiutante.azioni.map((a) => a.nome) };
}

test('SL-01 · frasi senza dubbio, in italiano e in inglese, col nome della finestra scelta', () => {
  for (const [f, tipo] of [['scorri giù', 'scroll'], ['Scroll up please', 'scroll'], ['Nel Blocco note scorri in basso.', 'scroll'], ['vai in cima', 'keys'],
    ['go to the bottom', 'keys'], ['trova', 'keys'], ['Nel Blocco note apri la barra di ricerca.', 'keys'], ['open the find bar', 'keys']]) {
    assert.equal(scorciatoia(f, NOMI)?.actions?.[0]?.type, tipo, f);
  }
  assert.equal(scorciatoia('vai in cima', NOMI).actions[0].keys, 'ctrl+home');
  assert.equal(scorciatoia('scorri su', NOMI).actions[0].direction, 'up');
});

test('SL-02 · negativi e ambigui vanno al modello', () => {
  for (const f of ['trova Jev', 'find Jev on this page', 'non scorrere', 'scorri giù e poi clicca Search', 'scorri giù di tre pagine', 'Nel Paint scorri giù',
    'in e scorri giù', 'scorri', 'apri la barra di ricerca e scrivi Jev', '', 'cerca Jev']) {
    assert.equal(scorciatoia(f, NOMI), null, f);
  }
});

test('SL-03 · scroll senza modello sull ospite vero: 0 chiamate, la carta chiesta come sempre, esito come la via del modello', async () => {
  const c = await corsa('Nel Blocco note scorri in basso.');
  assert.equal(c.chiamate, 0);
  assert.ok(c.app.scrolled > 0);
  assert.deepEqual(c.azioni, ['scroll']);
  assert.ok(c.carte >= 1, 'la carta del compito resta');
  assert.equal(c.r.outcome, 'unverified');
  assert.ok(c.eventi.some(([, d]) => d?.fase === 'locale' && d?.tipo === 'scorciatoia'), 'CU-V1e: la scorciatoia nella traccia del passo');
});

/* CU-V1d: ctrl+f sposta il fuoco, il ciclo chiude il lotto prima del «fatto»; la seconda domanda riceve in locale il solo «fatto». */
test('SL-04 · barra di ricerca senza modello: 0 chiamate, la carta chiesta, esito come lo scroll', async () => {
  const c = await corsa('Nel Blocco note apri la barra di ricerca.');
  assert.equal(c.chiamate, 0);
  assert.equal(c.app.findOpen, true);
  assert.ok(c.carte >= 1, 'la carta del compito resta');
  assert.equal(c.r.outcome, 'unverified');
});

test('SL-07 · il «fatto» locale dopo la barra solo se il tasto è partito e solo il «fatto» è rimasto indietro', () => {
  assert.equal(soloFattoIndietro(['passo 1: tasti → non-verificabile (schermo-cambiato)', 'passo 1: fine → non-eseguita']), true);
  assert.equal(soloFattoIndietro(['passo 1: tasti → confermata', 'passo 1: fine → non-eseguita']), true);
  for (const storia of [[], null, ['passo 1: fine → non-eseguita'], ['passo 1: tasti → rifiutata (carta)', 'passo 1: fine → non-eseguita'],
    ['passo 1: tasti → non-eseguita', 'passo 1: fine → non-eseguita'], ['passo 1: tasti → probabilmente-a-vuoto', 'passo 1: fine → non-eseguita'],
    ['passo 1: tasti → confermata', 'passo 2: fine → non-eseguita'], ['passo 1: clic → confermata', 'passo 1: fine → non-eseguita'],
    ['passo 1: tasti → confermata', 'passo 1: fine → non-eseguita', 'correzione della persona']]) {
    assert.equal(soloFattoIndietro(storia), false, JSON.stringify(storia));
  }
});

test('SL-08 · barra rifiutata dalla carta: niente parte e nessun «fatto» locale', async () => {
  const c = await corsa('apri la barra di ricerca', { carta: 'Deny' });
  assert.equal(c.app.findOpen, false);
  assert.deepEqual(c.azioni, []);
  assert.notEqual(c.r.outcome, 'completed-verified');
  assert.notEqual(c.r.outcome, 'unverified');
});

test('SL-05 · «trova <testo>» e una frase ambigua chiamano il modello', async () => {
  const a = await corsa('trova Jev');
  assert.equal(a.chiamate, 1);
  const b = await corsa('Nel Paint scorri giù');
  assert.equal(b.chiamate, 1);
  assert.equal(b.app.scrolled, 0);
});

test('SL-06 · la carta rifiutata: niente parte, nemmeno con la scorciatoia', async () => {
  const c = await corsa('scorri giù', { carta: 'Deny' });
  assert.equal(c.app.scrolled, 0);
  assert.deepEqual(c.azioni, []);
  assert.notEqual(c.r.outcome, 'completed-verified');
  assert.notEqual(c.r.outcome, 'unverified');
});

/* CU-V1e: l'involucro da solo, con un modello finto che conta le chiamate. */
function involucro({ testo = 'scorri giù', titolo = 'Fixture - Blocco note', app = 'notepad' } = {}) {
  const fatti = { modello: 0, locali: 0, tracce: [] };
  const chiedi = conScorciatoie(async () => { fatti.modello += 1; return 'modello'; }, {
    stato: () => ({ testo, finestra: { pid: 1 }, programmi: PROGRAMMI, parole: 0 }), segna: () => {},
    dalModello: () => { fatti.locali += 1; return 'locale'; }, traccia: (d) => fatti.tracce.push(d) });
  const oss = (extra = {}) => ({ osservazione: { app, titolo, ...extra }, storia: [] });
  return { chiedi, oss, fatti };
}

test('SL-09 · CU-V1e: la scorciatoia vale solo alla prima domanda, comunque vada, e mai con un azione già nella storia', async () => {
  const a = involucro();
  assert.equal(await a.chiedi(a.oss({ cambioFinestra: true })), 'modello');
  assert.equal(await a.chiedi(a.oss()), 'modello', 'la seconda domanda va al modello anche se la prima non ha usato la scorciatoia');
  const b = involucro();
  assert.equal(await b.chiedi({ ...b.oss(), storia: ['passo 1: clic «Search» → confermata'] }), 'modello', 'un azione già fatta');
  const c = involucro();
  assert.equal(await c.chiedi({ ...c.oss(), storia: ['la persona ha consentito il compito sui luoghi del piano'] }), 'locale', 'il solo sì della carta');
  assert.deepEqual(c.fatti.tracce, [{ tipo: 'scorciatoia' }]);
});

test('SL-10 · CU-V1e: «nel <app>» si confronta col solo nome dell app, per intero, mai col titolo della finestra', async () => {
  for (const [testo, app, titolo, atteso] of [
    ['Nel Blocco note scorri giù', 'mspaint', 'Senza titolo - Blocco note', 'modello'],
    ['Nel note scorri giù', 'notepad', 'Fixture - Blocco note', 'modello'],
    ['Nel Fixture scorri giù', 'notepad', 'Fixture - Blocco note', 'modello'],
    ['Nel Fixture Blocco note scorri giù', 'notepad', 'Fixture - Blocco note', 'modello'],
    ['Nel Blocco note scorri giù', 'notepad', 'Paint', 'locale'],
    ['NEL BLOCCO NOTE scorri giù', 'notepad', '', 'locale'],
    ['in notepad scroll down', 'notepad', 'Fixture', 'locale'],
  ]) {
    const x = involucro({ testo, app, titolo });
    assert.equal(await x.chiedi(x.oss()), atteso, `${testo} | ${app} | ${titolo}`);
  }
});
