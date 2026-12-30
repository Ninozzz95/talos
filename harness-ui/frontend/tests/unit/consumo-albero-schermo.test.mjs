/*
 * Riga 89 (owner, 12/2026), lo schermo: piede, Bacheca e pannello mostrano LO STESSO numero, sotto-agenti compresi a ogni profondità.
 * Le righe non sono scritte a mano: le fa il server vero (`src/consumo-albero.mjs`), così il contratto si prova da un capo all'altro.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { conDiscendenti, consumoComplessivo as complessivoDelServer } from '../../../src/consumo-albero.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import * as consumo from '../../src/components/consumo-sessione.js';
import { testiUsage, aggiornaPiedeChat, kilo } from '../../src/components/chat-foot.js';
import { testiBoard, creaRigaBoard, selezionaSessioniBoard } from '../../src/components/board.js';
import { compatto, consumoPerModello, riepilogoConsumo } from '../../src/components/costi-consumo.js';
import { progettiConSessioni } from '../../src/components/progetti.js';
import { vistaConsumo, riassunto } from '../../src/components/consumo-pannello.js';
import { montaFasciaObiettivo, aggiornaFasciaObiettivo } from '../../src/components/obiettivo-fascia.js';
import { documento } from './aiuto-dom-blocchi.mjs';

const uso = (prompt_tokens, completion_tokens, cached_tokens = 0) => ({ prompt_tokens, completion_tokens, cached_tokens, giri: 1 });
const usageDi = (eventi) => eventi[0]?.uso ?? null;

/** madre 12.000 · figlia 33.000 · nipote 15.000 ⇒ sotto la madre 48.000, in tutto 60.000. */
function famiglia(altre = []) {
  const voci = [['madre', null, uso(10_000, 2_000, 4_000)], ['figlia', 'madre', uso(30_000, 3_000, 9_000)], ['nipote', 'figlia', uso(14_000, 1_000)], ...altre];
  const sessioni = new Map(voci.map(([sessionId, padreId, u]) => [sessionId, { sessionId, padreId, eventi: [{ uso: u }] }]));
  const righe = voci.map(([sessionId, padreId, u]) => ({
    sessionId, padreId, nome: sessionId, taskId: 'libero:p1', modello: 'm', avviataAlle: '2026-12-22T10:00:00.000Z', conclusa: true, usage: u, usageSessione: { ...u, esecuzioni: 1 },
  })).map(conDiscendenti(sessioni));
  const rapporto = (id) => ({ chiamate: 1, totali: { nonInCache: 500 }, ...complessivoDelServer(sessioni, id, usageDi) });
  return { righe, riga: (id) => righe.find((r) => r.sessionId === id), rapporto };
}
const cellaToken = (riga) => creaRigaBoard(riga, { document: documento() }).children[4];
function piede(dati) {
  const doc = documento();
  const radice = doc.createElement('div');
  const nodo = doc.createElement('span');
  nodo.setAttribute('data-runtime-usage', '');
  radice.append(nodo);
  aggiornaPiedeChat(radice, { modello: 'm', permesso: 'Read only', ...dati });
  return nodo;
}
const vivoDi = (riga) => ({ usage: riga.usage, usageSessione: riga.usageSessione, rigaElenco: riga });

test('ALBERO-SCHERMO-01 — piede = Bacheca = pannello per madre, figlia e nipote', () => {
  impostaLingua('it');
  const { riga, rapporto } = famiglia();
  for (const [id, atteso] of [['madre', 60_000], ['figlia', 48_000], ['nipote', 15_000]]) {
    const r = riga(id);
    assert.equal(consumo.consumoComplessivo(r).token, atteso, `${id}: la funzione`);
    assert.equal(piede(vivoDi(r)).textContent, `${kilo(atteso)} token · 1 richiesta al modello`, `${id}: il piede`);
    assert.equal(testiBoard(r).token, compatto(atteso), `${id}: la Bacheca`);
    assert.ok(cellaToken(r).title.startsWith(`${atteso.toLocaleString('it-IT')} token`), `${id}: il titolo della Bacheca: ${cellaToken(r).title}`);
    assert.equal(vistaConsumo(rapporto(id)).totale, atteso, `${id}: il pannello`);
  }
});

test('ALBERO-SCHERMO-02 — il titolo con 0, 1 e 3 sotto-agenti, in italiano e in inglese, uguale nei tre posti', () => {
  const { riga: due, rapporto: rapportoDue } = famiglia();
  const { riga: tre, rapporto: rapportoTre } = famiglia([['seconda', 'madre', uso(400, 100)]]);
  const casi = [
    ['it', due('nipote'), rapportoDue('nipote'), ''],
    ['it', due('figlia'), rapportoDue('figlia'), 'Di cui 15k di 1 sotto-agente'],
    ['it', tre('madre'), rapportoTre('madre'), 'Di cui 48,5k di 3 sotto-agenti'],
    ['en', due('nipote'), rapportoDue('nipote'), ''],
    ['en', due('figlia'), rapportoDue('figlia'), 'Includes 15k from 1 sub-agent'],
    ['en', tre('madre'), rapportoTre('madre'), 'Includes 48.5k from 3 sub-agents'],
  ];
  try {
    for (const [lingua, riga, rapporto, atteso] of casi) {
      impostaLingua(lingua);
      const dove = `${lingua} ${riga.sessionId}`;
      assert.equal(consumo.consumoComplessivo(riga).titolo, atteso, dove);
      assert.equal(piede(vivoDi(riga)).title || '', atteso, `${dove}: piede`);
      const cella = cellaToken(riga).title;
      if (atteso) assert.ok(cella.endsWith(` · ${atteso}`), `${dove}: Bacheca «${cella}»`);
      else assert.doesNotMatch(cella, /sotto-agent|sub-agent/u, `${dove}: Bacheca`);
      const tot = riassunto(documento(), vistaConsumo(rapporto)).querySelector('.tot');
      assert.equal(tot.getAttribute('title') || '', atteso, `${dove}: pannello`);
    }
    impostaLingua('it');
    assert.equal(consumo.titoloDiscendenti({ numero: 3, prompt: 40_000, completion: 8_000 }), 'Di cui 48k di 3 sotto-agenti');
    impostaLingua('en');
    assert.equal(consumo.titoloDiscendenti({ numero: 3, prompt: 40_000, completion: 8_000 }), 'Includes 48k from 3 sub-agents');
  } finally { impostaLingua('it'); }
});

test('ALBERO-SCHERMO-03 — Costi e Progetti restano invariati: sommano le righe, e `usageDellaSessione` non porta i discendenti', () => {
  const { righe } = famiglia();
  const prima = righe.map(({ discendenti, ...r }) => r);
  for (const [i, r] of righe.entries()) assert.deepEqual(consumo.usageDellaSessione(r), consumo.usageDellaSessione(prima[i]));
  assert.equal(riepilogoConsumo(righe).token, 60_000);
  assert.deepEqual(riepilogoConsumo(righe), riepilogoConsumo(prima));
  assert.deepEqual(consumoPerModello(righe), consumoPerModello(prima));
  const progetti = [{ id: 'p1', nome: 'P' }];
  assert.equal(progettiConSessioni(progetti, righe)[0].token, 60_000);
  assert.equal(progettiConSessioni(progetti, prima)[0].token, 60_000);
});

test('ALBERO-SCHERMO-04 — una riga o un rapporto senza il campo (server o archivio di prima) si mostra come oggi', () => {
  impostaLingua('it');
  const { righe, rapporto } = famiglia();
  const { discendenti, ...vecchia } = righe[0];
  assert.deepEqual(consumo.consumoComplessivo(vecchia), { token: 12_000, titolo: '' });
  assert.equal(testiBoard(vecchia).token, '12 k');
  assert.doesNotMatch(cellaToken(vecchia).title, /sotto-agent/u);
  assert.equal(piede(vivoDi(vecchia)).textContent, '12,0k token · 1 richiesta al modello');
  assert.equal(piede({ usage: uso(900, 100), usageSessione: uso(900, 100), rigaElenco: vecchia }).textContent, '1,0k token · 1 richiesta al modello', 'senza il campo comanda il vivo, come oggi');
  assert.equal(piede({ usage: uso(900, 100), usageSessione: uso(900, 100) }).textContent, '1,0k token · 1 richiesta al modello', 'nessuna riga nell\'elenco');
  const { complessivo, discendenti: d, ...vecchio } = rapporto('madre');
  assert.equal(vistaConsumo(vecchio).totale, 500);
  assert.equal(riassunto(documento(), vistaConsumo(vecchio)).querySelector('.tot').getAttribute('title') || '', '');
  for (const niente of [null, undefined, {}, { discendenti: null }, { discendenti: {} }]) assert.deepEqual(consumo.consumoComplessivo(niente), { token: null, titolo: '' });
  assert.equal(testiBoard({}).token, '—');
  assert.deepEqual(testiUsage(null), { tokenGiri: '', titolo: '', cache: '', giri: null, velocita: '' });
});

test('ALBERO-SCHERMO-05 — il piede non scende durante un giro e segue il numero più nuovo', () => {
  impostaLingua('it');
  const { righe } = famiglia();
  const vecchia = righe[0]; // l'elenco letto all'inizio: propri 12.000, sotto 48.000
  const nuova = { ...vecchia, usageSessione: uso(16_000, 2_000), discendenti: { numero: 3, prompt: 50_000, completion: 5_000, cached: 0 } };
  const passi = [
    [null, vecchia, 60], // la storia non è ancora arrivata
    [uso(1_000, 0), vecchia, 60], // la storia si sta rileggendo: il vivo è più vecchio dell'elenco
    [uso(10_000, 2_000), vecchia, 60],
    [uso(13_000, 2_000), vecchia, 63], // il giro corre: vivo proprio + discendenti dell'ultima riga nota
    [uso(16_000, 2_000), vecchia, 66],
    [uso(16_000, 2_000), nuova, 73], // è finita una figlia e l'elenco è stato riletto
    [uso(18_000, 2_000), nuova, 75],
  ];
  let ultimo = 0;
  for (const [vivo, rigaElenco, atteso] of passi) {
    const visto = Number.parseFloat(piede({ usage: vivo, usageSessione: vivo, rigaElenco }).textContent.replace(',', '.'));
    assert.equal(visto, atteso);
    assert.ok(visto >= ultimo, `sceso da ${ultimo} a ${visto}`);
    ultimo = visto;
  }
  // i riassunti pagati stanno nel vivo proprio, e non si contano due volte quando la riga li ha già
  const conServizio = { ...vecchia, servizio: { prompt_tokens: 700, completion_tokens: 300 } };
  assert.equal(piede({ usage: vecchia.usage, usageSessione: vecchia.usageSessione, tokenServizio: 1_000, rigaElenco: conServizio }).textContent, '61,0k token · 1 richiesta al modello');
  assert.equal(testiBoard(conServizio).token, '61 k');
});

test('ALBERO-SCHERMO-06 — la Bacheca ordina col numero che mostra', () => {
  const { righe } = famiglia([['sola', null, uso(50_000, 0)]]);
  assert.deepEqual(selezionaSessioniBoard(righe, { ordine: 'token' }).map((r) => r.sessionId), ['madre', 'sola', 'figlia', 'nipote']);
});

test('ALBERO-SCHERMO-07 — la fascia dell\'obiettivo dice che i sotto-agenti sono compresi, solo quando mostra dei token', () => {
  const doc = documento();
  doc.getElementById = () => null;
  const fascia = montaFasciaObiettivo({ document: doc });
  const obiettivo = (token) => ({ id: 'o1', testo: 'Fai passare i test', stato: 'attivo', motivo: null, revisione: 1, ciclo: { giri: 2, token } });
  try {
    impostaLingua('it');
    aggiornaFasciaObiettivo(fascia, { obiettivo: obiettivo(182_000) });
    assert.match(fascia.forte.textContent, /token/u);
    assert.equal(fascia.forte.title, 'Compresi i sotto-agenti');
    impostaLingua('en');
    aggiornaFasciaObiettivo(fascia, { obiettivo: obiettivo(182_000) });
    assert.equal(fascia.forte.title, 'Sub-agents included');
    aggiornaFasciaObiettivo(fascia, { obiettivo: obiettivo(0) });
    assert.equal(fascia.forte.title, '');
  } finally { impostaLingua('it'); }
});

test('ALBERO-SCHERMO-08 — la pagina passa al piede la riga dell\'elenco, e ridisegna il piede quando l\'elenco arriva', () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  assert.match(app, /rigaElenco: ultimoElencoSessioniReali\.find\(\(r\) => r\.sessionId === state\.realSession\.id\)/u);
  assert.match(app, /ultimoElencoSessioniReali = elenco; aggiornaPiedeChatDaStato\(\);/u);
  // la riga provvisoria di un ramo copia quella d'origine: non deve portarsi dietro i sotto-agenti dell'altra chat
  assert.match(app, /forkPrimaDelGiro: giro, discendenti: undefined,/u);
});
