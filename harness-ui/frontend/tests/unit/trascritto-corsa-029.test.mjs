/*
 * Cura 029 (chat «ciao-27», righe 4-5 della segnalazione): il trascritto esportato scriveva la fermata e il reindirizzamento come
 * «⛔ ERRORE [fermato]: ⛔ stopped on request: …» (inglese, doppio ⛔) e 105 eventi come «Evento non riconosciuto» col JSON grezzo.
 * L esportatore vero vive in `legacy/app.js` (`costruisciTrascrizioneMarkdown`): qui lo si imita con lo stesso ordine del collegamento
 * (prima la corsa, poi gli eventi interni, poi il JSON), e una prova sul sorgente tiene il collegamento al suo posto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { impostaLingua, t } from '../../src/components/lingua.js';
import { creaContestoTrascrizione, trascriviEventoInterno } from '../../src/components/trascrizione-eventi-interni.js';

const corsa = await import('../../src/components/trascrizione-corsa.js').catch(() => ({}));
const dellaCorsa = corsa.trascriviEventoDellaCorsa ?? (() => null);

/** L esportatore in miniatura: le righe e il conto degli eventi lasciati fuori, come `costruisciTrascrizioneMarkdown`. */
function esporta(eventi) {
  const righe = [];
  let omessi = 0;
  const contesto = creaContestoTrascrizione();
  for (const evento of eventi) {
    const c = dellaCorsa(evento, contesto);
    if (c) { omessi += c.omesso ? 1 : 0; righe.push(...(c.righe ?? [])); continue; }
    if (evento.type === 'RunError') { righe.push(t('app.transcript.error', { codice: evento.code ? ` [${evento.code}]` : '', messaggio: evento.message })); continue; }
    if (evento.type === 'CUSTOM') {
      const interno = trascriviEventoInterno(evento, contesto);
      if (interno?.testo) { righe.push(`_${interno.testo}_`); continue; }
      if (Array.isArray(interno?.righe)) { righe.push(...interno.righe); continue; }
      if (interno?.omesso) { omessi += 1; continue; }
    }
    righe.push(t('app.transcript.unknownEvent', { tipo: evento.type }), JSON.stringify(evento));
  }
  return { testo: righe.join('\n'), omessi };
}

const fermata = (testo = '⛔ stopped on request: while the model was answering, at round 2.') => ({ type: 'RunError', code: 'fermato', message: testo });
const SEGRETO = 'sk-ant-' + 'api03-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGh';

test('TRASCRITTO-029-01 — la fermata a richiesta: una riga nella lingua scelta, un solo ⛔, mai «ERRORE»', () => {
  impostaLingua('it');
  const { testo } = esporta([fermata()]);
  assert.doesNotMatch(testo, /ERRORE|stopped on request/u, testo);
  assert.match(testo, /^> ⛔ Fermato su richiesta: /u, testo);
  assert.equal((testo.match(/⛔/gu) ?? []).length, 1, testo);
  impostaLingua('en');
  assert.match(esporta([fermata('⛔ stopped on request.')]).testo, /^> ⛔ Stopped on request\.$/mu);
});

test('TRASCRITTO-029-02 — con un reindirizzamento in corso la fermata si chiama «Reindirizzato»; dopo, si torna a «Fermato»', () => {
  impostaLingua('it');
  const { testo } = esporta([{ type: 'RunRedirectRequested', redirectId: 'r1', testo: 'fai prima i test' }, fermata(), fermata()]);
  const [prima, seconda] = testo.split('\n').filter((r) => r.startsWith('> ⛔'));
  assert.match(prima, /^> ⛔ Reindirizzato: /u, testo);
  assert.match(seconda, /^> ⛔ Fermato su richiesta: /u, testo);
  /* un errore vero resta un errore */
  assert.match(esporta([{ type: 'RunError', code: 'provider', message: 'boom' }]).testo, /ERRORE \[provider\]/u);
});

const EVENTI_CIAO_27 = [
  { type: 'CUSTOM', name: 'talos.cache-ricominciata', value: { schema: 'talos.cache-ricominciata.v1', motivo: 'storia-riscritta', tokenDaRileggere: 9000 } },
  { type: 'CUSTOM', name: 'talos.processo-sfondo', value: { toolCallId: 'c1', esito: 'riuscito', codice: 0, segnale: null, finitoAlle: '2026-11-10T10:00:00Z' } },
  { type: 'CUSTOM', name: 'talos.processo-sfondo', value: { toolCallId: 'c2', esito: 'terminato', fermatoDallaPersona: true, comando: `curl -H "Authorization: Bearer ${SEGRETO}" https://x.example &` } },
  { type: 'UserQuestionRequested', requestId: 'q1', questions: [{ id: 'scelta', question: 'Come procedo?', options: [{ label: 'Veloce' }, { label: 'Sicuro' }] }] },
  { type: 'UserQuestionResolved', requestId: 'q1', status: 'answered', answers: { scelta: 'Sicuro' }, da: 'persona' },
  { type: 'UserQuestionRequested', requestId: 'q2', questions: [{ id: 'x', question: 'Ancora?' }] },
  { type: 'UserQuestionResolved', requestId: 'q2', status: 'cancelled' },
  { type: 'CUSTOM', name: 'talos.blocco.versione', value: { nome: 'tabella', versione: 2 } },
  { type: 'CUSTOM', name: 'talos.impostazioni-sessione', value: { modello: 'm' } },
  { type: 'CUSTOM', name: 'talos.plan', value: { schema: 'talos.plan.v1', status: 'proposed' } },
  { type: 'RunRedirectRequested', redirectId: 'r1', testo: 'usa la cartella giusta' },
  { type: 'RunRedirectApplied', redirectId: 'r1', testo: 'usa la cartella giusta' },
  { type: 'RunRedirectCancelled', redirectId: 'r2' },
  { type: 'RunRedirectFailed', redirectId: 'r3', message: 'too late' },
  { type: 'CUSTOM', name: 'talos.allegati-legati', value: { allegati: [] } },
  { type: 'CUSTOM', name: 'talos.fornitore-evitato', value: { fornitore: 'Wafer' } },
];

test('TRASCRITTO-029-03 — gli eventi della chat ciao-27: 0 «non riconosciuti», domande e risposte leggibili, sfondo e reindirizzo in una riga', () => {
  impostaLingua('it');
  const { testo, omessi } = esporta(EVENTI_CIAO_27);
  assert.doesNotMatch(testo, /Evento non riconosciuto|"type"/u, testo);
  assert.match(testo, /Domanda alla persona[\s\S]*Come procedo\?[\s\S]*- Veloce[\s\S]*- Sicuro/u);
  assert.match(testo, /Risposta della persona[\s\S]*Come procedo\? → Sicuro/u);
  assert.match(testo, /Domanda chiusa senza risposta/u);
  assert.match(testo, /^_Comando in sottofondo finito \(codice 0\)\._$/mu);
  assert.match(testo, /^_Comando in sottofondo fermato da te: `curl /mu);
  assert.match(testo, /Reindirizzamento della persona:\*\*\n\nusa la cartella giusta/u);
  assert.match(testo, /Reindirizzamento annullato/u);
  assert.match(testo, /Reindirizzamento non riuscito/u);
  assert.equal(omessi, 7, 'cache, impostazioni, fornitore evitato, versione del blocco, piano, allegati, la richiesta di reindirizzo: fuori e contati');
});

test('TRASCRITTO-029-04 — SICUREZZA: il comando in sottofondo esce mascherato, mai il segreto in chiaro', () => {
  impostaLingua('en');
  const { testo } = esporta(EVENTI_CIAO_27);
  assert.ok(!testo.includes(SEGRETO), testo);
  assert.match(testo, /Background command stopped by you: `curl [^`]*\[redacted\]/u, testo);
  assert.match(testo, /Question for you[\s\S]*Your answer/u);
});

test('TRASCRITTO-029-05 — il collegamento in legacy/app.js: la corsa prima dello switch, col conto degli omessi', () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  assert.match(app, /import \{[^}]*trascriviEventoDellaCorsa[^}]*\} from '\.\.\/components\/trascrizione-corsa\.js'/u);
  assert.match(app, /const dellaCorsa = trascriviEventoDellaCorsa\(evento, contestoTrascrizione\);[^\n]*continue; \}\n\s+switch \(evento\.type\) \{/u);
});
