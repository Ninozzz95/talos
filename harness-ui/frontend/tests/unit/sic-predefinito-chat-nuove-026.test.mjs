/*
 * Cura di sicurezza 0.2.6 (03/12/2026, REV-SIC-01, giudice v3116 punti 2-3): con una chat aperta un cambio a mano a uno strumento vale per
 *   lei e non entra nel predefinito delle chat nuove. Le porte che la pagina finta guida (velo, «chiudi le altre vie», migrazione) le prova
 *   `tests/browser/c2b-coordinazione.spec.mjs` (REV-SIC-*); qui si tiene sul sorgente il pannello Strumenti, che la pagina finta non apre
 *   (vuole il catalogo `/tools`), e la forma del salvataggio.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const sorgente = readFileSync(fileURLToPath(new URL('../../src/legacy/app.js', import.meta.url)), 'utf8');
const corpoDi = (nome) => {
  const inizio = sorgente.search(new RegExp(`(?:async )?function ${nome}\\(`, 'u'));
  assert.ok(inizio > 0, `premise: ${nome} exists`);
  return sorgente.slice(inizio, sorgente.indexOf('\n  }\n', inizio));
};

test('SIC026-FE-1: the hand-change save maps no per-tool field; the per-tool default is written only with no chat open, tool by tool', () => {
  const corpo = corpoDi('sincronizzaImpostazioniSessione');
  const riga = corpo.split('\n').find((r) => r.includes('salvaPreferenzeChatDesktop(Object.keys(patch'));
  assert.ok(riga, 'premise: the hand-change save');
  assert.doesNotMatch(riga, /permessiPerAttrezzo/u, 'the open chat\'s per-tool map never reaches the default');
  assert.match(corpo, /const chatAperta = Boolean\(state\.realSession\.id \|\| state\.pendingCustomSession\)/u);
  assert.match(corpo, /if \(!chatAperta && patch && Object\.hasOwn\(patch, 'permessiPerAttrezzo'\)\) salvaAttrezziNelPredefinito\(attrezziCambiati\)/u);
});

test('SIC026-FE-2: the Tools panel never writes the default, not even when the server refuses and the choice rolls back', () => {
  const corpo = corpoDi('salvaPermessoCapability');
  assert.doesNotMatch(corpo, /salvaPreferenzeChatDesktop/u);
  assert.match(corpo, /sincronizzaImpostazioniSessione\(\{ permessiPerAttrezzo: .*\}, \{ attrezziCambiati: \[nome\] \}\)/u);
  assert.equal([...sorgente.matchAll(/salvaPreferenzeChatDesktop\(\['permessiPerAttrezzo'\]\)/gu)].length, 0);
});

test('SIC026-FE-3: a default with no stamp (0.2.5) loses its «always» and keeps «ask» and «deny»; every save stamps it', () => {
  const corpo = corpoDi('normalizzaPreferenzeChatDesktop');
  assert.match(corpo, /const attrezziPuliti = record\.attrezziVersione === ATTREZZI_PREDEFINITO_VERSIONE;/u);
  assert.match(corpo, /\(attrezziPuliti \|\| valore !== 'sempre'\)/u);
  assert.match(corpo, /attrezziVersione: ATTREZZI_PREDEFINITO_VERSIONE,/u);
  assert.match(sorgente, /const ATTREZZI_PREDEFINITO_VERSIONE = 2;/u);
  assert.match(corpoDi('inizializzaPreferenzeChatDesktop'), /\|\| senzaTimbro\) salvaPreferenzeChatDesktop\(\)/u, 'rewritten at start, before any gesture');
});

/*
 * Giro 2 (giudice v3126 punto 4; mutanti F3 e F4 del revisore «mutanti», vivi nel primo giro): il salvataggio del predefinito si ESEGUE sul
 *   sorgente vero, con uno stato diverso dal predefinito. Senza chat aperta lo stato può portare ancora la mappa della chat di prima
 *   (`nuovaGenerazioneSessione` toglie la chat e non la mappa, per esempio dopo un avvio fallito): entra SOLO lo strumento cambiato.
 */
function salvataggioEseguibile() {
  const sorgenteFunzione = `${corpoDi('salvaAttrezziNelPredefinito')}\n  }`;
  const salvati = [];
  const fai = new Function('state', 'leggiImpostazioniDesktop', 'normalizzaPreferenzeChatDesktop', 'salvaImpostazioniDesktop',
    `${sorgenteFunzione}\nreturn salvaAttrezziNelPredefinito;`);
  return { salvati, crea: (state, predefinito) => fai(state, () => ({ chat: { permessiPerAttrezzo: { ...predefinito } } }), (chat) => chat, (documento) => { salvati.push(documento.chat.permessiPerAttrezzo); }) };
}

test('SIC026-FE-4 (F3): no chat open but the state still holds the last chat\'s map: only the changed tool enters the default', () => {
  const { salvati, crea } = salvataggioEseguibile();
  const salva = crea({ permessiPerAttrezzo: { shell: 'sempre', file_edit: 'sempre', scrivi: 'chiedi' } }, { prova: 'chiedi' });
  salva(['scrivi']);
  assert.deepEqual(salvati, [{ prova: 'chiedi', scrivi: 'chiedi' }], 'never the last chat\'s shell «always»');
});

test('SIC026-FE-5 (F4): back to «as the level» with no chat open: the «always» leaves the default', () => {
  const { salvati, crea } = salvataggioEseguibile();
  const salva = crea({ permessiPerAttrezzo: { prova: 'chiedi' } }, { shell: 'sempre', prova: 'chiedi' });
  salva(['shell']);
  assert.deepEqual(salvati, [{ prova: 'chiedi' }]);
});

/*
 * Giro 3 (giudice v3134 punto 3, resto R3/B-05 del revisore; riga 224 dell'owner «una chat nuova non porta niente da un'altra»): il
 *   livello di permesso e il modello scelti con una chat aperta restavano nel predefinito delle chat nuove (`salvaPreferenzeChatDesktop`
 *   con l'elenco dei campi, dal selettore del modello, dal livello, dal modo). Ora, con una chat aperta, un cambio a mano non entra nel
 *   predefinito: si cambia per le chat nuove solo senza chat aperta, come gli strumenti. Si ESEGUE il sorgente vero della funzione.
 */
function salvataggioDelPredefinito(state, predefinito) {
  const salvati = [];
  const fai = new Function('state', 'leggiImpostazioniDesktop', 'normalizzaPreferenzeChatDesktop', 'salvaImpostazioniDesktop', 'mappaPerUnaSessioneNuova',
    `${corpoDi('salvaPreferenzeChatDesktop')}\n  }\nreturn salvaPreferenzeChatDesktop;`);
  const salva = fai(state, () => ({ chat: { ...predefinito } }), (chat) => chat, (documento) => { salvati.push(documento.chat); }, (mappa) => ({ ...mappa }));
  return { salva, salvati };
}
const DELLA_CHAT = { model: 'chat-aperta/modello', effort: 'high', permissions: 'Full access', modalitaOperativa: 'piano', autonomiaScelta: true, permessiPerAttrezzo: { shell: 'sempre' }, mostraRagionamento: true };
const PREDEFINITO = { model: 'predefinito/modello', effort: 'medium', permissions: 'Ask first', modalitaOperativa: 'normale', autonomiaScelta: false, permessiPerAttrezzo: {}, mostraRagionamento: false };

test('SIC026-FE-6 (B-05): with a chat open, a hand change to level, model, effort or mode never reaches the new-chat default', () => {
  for (const aperta of [{ realSession: { id: 's1' } }, { realSession: { id: null }, pendingCustomSession: { cartella: 'x' } }]) {
    for (const campi of [['model'], ['permissions', 'autonomiaScelta'], ['modalitaOperativa'], ['effort'], ['model', 'effort', 'permissions', 'modalitaOperativa']]) {
      const { salva, salvati } = salvataggioDelPredefinito({ ...DELLA_CHAT, ...aperta }, PREDEFINITO);
      salva(campi);
      for (const chiave of campi) assert.equal(salvati.at(-1)?.[chiave] ?? PREDEFINITO[chiave], PREDEFINITO[chiave], `${JSON.stringify(aperta)} ${chiave}`);
    }
  }
  /* «mostra il ragionamento» è della app, non della chat: resta salvato anche con una chat aperta */
  const ragionamento = salvataggioDelPredefinito({ ...DELLA_CHAT, realSession: { id: 's1' } }, PREDEFINITO);
  ragionamento.salva(['mostraRagionamento']);
  assert.equal(ragionamento.salvati.at(-1)?.mostraRagionamento, true);
});

test('SIC026-FE-7 (B-05): with no chat open the same hand change IS the new-chat default; the new-chat window saves everything', () => {
  const { salva, salvati } = salvataggioDelPredefinito({ ...DELLA_CHAT, realSession: { id: null } }, PREDEFINITO);
  salva(['model', 'permissions', 'autonomiaScelta']);
  assert.deepEqual([salvati.at(-1).model, salvati.at(-1).permissions, salvati.at(-1).autonomiaScelta], ['chat-aperta/modello', 'Full access', true]);
  /* la finestra della chat nuova (senza elenco di campi) è la scelta esplicita per le chat nuove: salva tutto, come prima */
  const finestra = salvataggioDelPredefinito({ ...DELLA_CHAT, realSession: { id: null }, pendingCustomSession: { cartella: 'x' } }, PREDEFINITO);
  finestra.salva();
  assert.equal(finestra.salvati.at(-1).model, 'chat-aperta/modello');
});
