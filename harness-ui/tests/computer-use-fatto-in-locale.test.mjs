/*
 * CU-V1b, voce 2 (owner 19/12): il «fatto» deciso in locale. Un gesto unico chiesto dalla persona, fatto sull'elemento col suo nome, con
 * la lettura indipendente VERA due volte di fila (la seconda dopo l'attesa di stabilità): il compito si chiude senza la seconda chiamata
 * al modello. Una lettura negativa, assente o una correzione della persona: il modello si richiama come prima.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { eseguiCompito, EVENTI } from '../src/computer-use/ciclo.mjs';
import { gestoUnico, ATTESA_STABILE_MS } from '../src/computer-use/fatto-in-locale.mjs';
import { PIENO_PRIMA_159 } from './computer-use-pieno-prima-159.mjs';

const el = (ref, nome, x, y) => ({ ref, ruolo: 'pulsante', nome, rettangolo: { x, y, w: 20, h: 10 } });
const schermo = () => ({ frenoArmato: true, finestra: { x: 100, y: 50, w: 800, h: 600 }, dominio: 'negozio.example',
  elementi: [el('b1', 'Avanti', 10, 10), el('b3', 'Indietro', 110, 10)] });
async function corsa(testo, { azioni = [{ tipo: 'premi', ref: 'b1' }], esito = 'confermata', incerta, letture = [false, true, true], correzione, lettore } = {}) {
  let chiamate = 0; let t = 0; let lette = 0; const eseguite = []; const attese = []; const eventi = [];
  let orologio = 0; let tClic = null; // l'orologio finto: avanza solo con le attese del ciclo
  const porte = {
    guarda: async () => schermo(),
    chiedi: async () => { chiamate += 1; return chiamate === 1 ? { azioni } : { fine: { riuscito: true } }; },
    agisci: async (azione) => { eseguite.push(azione); tClic ??= orologio; return { esito, modo: 'sottofondo', ...(incerta ? { incerta } : {}) }; },
    bersaglio: (azione, s) => s.elementi.find((e) => e.ref === azione.ref) ?? null,
    chiediPersona: async () => 'si', emetti: (nome, d) => { eventi.push([nome, d]); }, adesso: () => { t += 10; return t; }, motoRidotto: () => true,
    attendi: async (ms) => { attese.push([ms, lette]); orologio += ms; },
    ...(lettore ? { confermaObiettivo: async () => { lette += 1; return lettore({ orologio, tClic }); } }
      : letture ? { confermaObiettivo: async () => letture[Math.min(lette++, letture.length - 1)] } : {}),
    ...(correzione ? { correzione: () => correzione } : {}),
  };
  const r = await eseguiCompito({ testoDellaPersona: testo, politica: PIENO_PRIMA_159, porte });
  return { r, chiamate, eseguite, lette, attese, eventi };
}

test('FL-01 gestoUnico: un solo gesto con un nome, in italiano e in inglese; più gesti, negazioni e altro no', () => {
  assert.deepEqual(gestoUnico('Nel Blocco note fai clic sul pulsante Search.'), { tipo: 'gesto', nome: 'search' });
  assert.deepEqual(gestoUnico('click the Search button'), { tipo: 'gesto', nome: 'search' });
  assert.deepEqual(gestoUnico('attiva A capo automatico'), { tipo: 'gesto', nome: 'a capo automatico' });
  for (const t of ['premi Avanti e poi Indietro', 'non premere Avanti', 'click Search, then type hi', 'scorri in basso', '', null,
    'apri Blocco note e attiva A capo automatico']) assert.equal(gestoUnico(t), null, String(t));
});

test('FL-02 gesto unico, falso prima del clic, lettura VERA due volte dopo: chiuso in locale, una sola chiamata', async () => {
  const { r, chiamate, eseguite, lette, attese } = await corsa('premi Avanti');
  assert.equal(eseguite.length, 1);
  assert.equal(chiamate, 1, 'niente seconda chiamata solo per dire fatto');
  assert.equal(lette, 3, 'una lettura prima del clic e due dopo');
  assert.ok(ATTESA_STABILE_MS >= 1000, 'CU-V1e: la seconda lettura ad almeno 1000 ms dalla prima');
  assert.deepEqual(attese.filter(([ms]) => ms === ATTESA_STABILE_MS).map(([, k]) => k), [2], 'la seconda lettura dopo l attesa di stabilità');
  assert.equal(r.esito, 'riuscito'); assert.equal(r.verificato, true);
});

test('FL-03 CU-GOAL-03: VERO alla prima lettura e falso alla rilettura: il modello si richiama e decide la verifica finale', async () => {
  const { r, chiamate } = await corsa('premi Avanti', { letture: [false, true, false] });
  assert.equal(chiamate, 2);
  assert.equal(r.esito, 'non-riuscito'); assert.equal(r.motivo, 'incompleto');
  for (const letture of [[false], [null], [null, true, true]]) assert.equal((await corsa('premi Avanti', { letture })).chiamate, 2, String(letture));
});

test('FL-04 CU-GOAL-02: senza lettura indipendente, nome diverso, più gesti o esito incerto: il modello, come prima', async () => {
  assert.equal((await corsa('premi Avanti', { letture: null })).chiamate, 2, 'il successo dell aiutante da solo non prova niente');
  assert.equal((await corsa('premi Indietro')).chiamate, 2, 'il nome chiesto è un altro');
  assert.equal((await corsa('premi Avanti e poi Indietro')).chiamate, 2, 'più gesti');
  assert.equal((await corsa('vai avanti')).chiamate, 2, 'nessun gesto unico');
  assert.notEqual((await corsa('premi Avanti', { incerta: true })).r.esito, 'riuscito', 'esito incerto: il ciclo si ferma prima');
  assert.equal((await corsa('premi Avanti', { azioni: [{ tipo: 'premi', ref: 'b1' }, { tipo: 'premi', ref: 'b3' }] })).chiamate, 2, 'lotto di due');
});

test('FL-05 CU-STEER-02: dopo una correzione della persona il fatto lo dice il modello', async () => {
  assert.equal((await corsa('premi Avanti', { correzione: 'no, premi Avanti' })).chiamate, 2);
});

test('FL-06 CU-V1e: un interruttore che si mostra acceso e torna spento dopo 600 ms (Bluetooth, Wi-Fi): niente fatto locale, decide il modello', async () => {
  const { r, chiamate, eseguite } = await corsa('attiva Avanti', { lettore: ({ orologio, tClic }) => tClic !== null && orologio - tClic < 600 });
  assert.equal(eseguite.length, 1);
  assert.equal(chiamate, 2, 'il modello decide');
  assert.notEqual(r.fattoInLocale, true);
});

test('FL-07 CU-V1e: lo stato era già giusto prima del clic: il clic non prova niente, decide il modello', async () => {
  const { r, chiamate } = await corsa('premi Avanti', { letture: [true] });
  assert.equal(chiamate, 2);
  assert.notEqual(r.fattoInLocale, true);
});

test('FL-08 CU-V1e: i legami con le lettere accentate («finché», «perché») fermano il gesto unico', () => {
  for (const t of ['premi Avanti finché appare', 'attiva Wi-Fi perché serve', 'premi Avanti però piano']) assert.equal(gestoUnico(t), null, t);
  assert.deepEqual(gestoUnico('attiva Modalità aereo'), { tipo: 'gesto', nome: 'modalità aereo' });
});

test('FL-09 CU-V1e: la traccia dice il fatto locale, nel passo (fase locale) e nell esito', async () => {
  const { eventi, chiamate } = await corsa('premi Avanti');
  assert.equal(chiamate, 1);
  assert.ok(eventi.some(([nome, d]) => nome === EVENTI.passo && d.fase === 'locale' && d.tipo === 'fatto'), 'passo con fase locale');
  assert.equal(eventi.find(([nome]) => nome === EVENTI.esito)?.[1]?.fattoInLocale, true, 'fattoInLocale nell esito');
  const modello = await corsa('premi Avanti', { letture: [true] });
  assert.equal(modello.eventi.find(([nome]) => nome === EVENTI.esito)?.[1]?.fattoInLocale, undefined, 'la via del modello: l esito di sempre');
});
