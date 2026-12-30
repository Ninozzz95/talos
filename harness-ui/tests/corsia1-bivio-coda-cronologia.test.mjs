/*
 * ⛔⛔⛔ CORSIA 1 — SI ACCODA, E NON PARTE UN REINDIRIZZAMENTO.
 *
 * Il difetto, segnalato dall'owner due volte (11/09 «funziona malissimo», 13/09 «adesso quasi
 * inutilizzabile»): scrive mentre il modello lavora, vuole ACCODARE, e parte un REINDIRIZZAMENTO.
 *
 * ⛔ PREMESSA ACCERTATA PRIMA DI CURARE, e non solo nel sorgente. Le due cause stavano anche nel
 *   pacchetto servito `public/app.js`, cioè in ciò che l'owner ha davvero sotto le dita:
 *     · `[data-bivio="indirizza"]` prendeva il fuoco all'apertura del bivio
 *       (sorgente 9945, bundle 26494) ⇒ il secondo Invio — il gesto più naturale dopo il primo —
 *       attivava «Indirizza ora», perché un <button> col fuoco si attiva con Invio e con Spazio;
 *     · `redirectRunButton.hidden = !(attivo && haTesto)` (sorgente 9311) ⇒ il pulsante si scopre
 *       da solo mentre si scrive, dentro la barra del composer, e il clic parte senza chiedere.
 *   Le due rotte sono separate e vive (POST .../queue e POST .../redirect): la coda c'è, partiva
 *   l'altra.
 *
 * ⛔ QUANTE COSE GUARDA QUESTA MISURA — dichiarato, perché «verde» senza un numero non dice niente:
 *     · `decidiInvio` su 24 combinazioni (6 testi × 2 stati del giro × 2 stati di Ctrl). ⛔ I 24
 *       sono tutte le combinazioni di QUEI SEI testi, non tutte le stringhe possibili: i sei sono
 *       scelti per coprire le forme che il campo produce (vuoto, soli spazi, messaggio, comando
 *       `!`, comando muto `!!`). Il numero dice quanto guarda — non che guardi tutto;
 *     · la cronologia su 13 prove, migrazione e tetto compresi;
 *     · il cablaggio nel monolite VERO, letto dal testo di `frontend/src/legacy/app.js`.
 *
 * Riga 316 (owner 24/12/2026): via il bivio «indirizza o accoda» e il pulsante «Reindirizza». A giro vivo l'Invio accoda sempre,
 *   anche con una domanda aperta: il cancello del reindirizzamento non serve più, perché dal compositore non ne parte nessuno.
 *
 * ⛔ PROVATO NEL VERSO CHE DEVE FALLIRE, rompendo il codice di produzione e guardando il rosso —
 *   il resoconto della corsia porta i comandi e l'esito di ognuna delle rotture.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TESTI } from '../frontend/src/i18n/testi/index.js'; // corsia A della lingua (03/10/2026): il sorgente porta le chiavi, le frasi stanno nel dizionario

import {
  AZIONE_ACCODA, AZIONE_COMANDO, AZIONE_INVIA,
  CHIAVE_CRONOLOGIA_V1, CHIAVE_CRONOLOGIA_V2, TETTO_CRONOLOGIA,
  creaCronologiaComposer, decidiInvio,
} from '../frontend/src/legacy/invio-durante-il-giro.js';

const QUI = dirname(fileURLToPath(import.meta.url));
const MONOLITE = readFileSync(join(QUI, '..', 'frontend', 'src', 'legacy', 'app.js'), 'utf8');

/* ───────────────────── 1. L'Invio non produce MAI un reindirizzamento ───────────────────── */

test('⛔ NESSUNO dei 24 ingressi possibili dell Invio produce un reindirizzamento', () => {
  const testi = ['', '   ', 'ciao', 'accoda questo', '!echo ciao', '!!echo muto'];
  let visti = 0;
  for (const testo of testi) {
    for (const giroAttivo of [true, false]) {
      for (const conCtrl of [true, false]) {
        const azione = decidiInvio({ testo, giroAttivo, conCtrl });
        visti += 1;
        assert.notEqual(azione, 'indirizza', `«${testo}» giro=${giroAttivo} ctrl=${conCtrl} ha prodotto un reindirizzamento`);
        assert.ok([AZIONE_COMANDO, AZIONE_ACCODA, AZIONE_INVIA].includes(azione), `azione sconosciuta: ${azione}`);
      }
    }
  }
  assert.equal(visti, 24, 'la misura deve guardare tutte e 24 le combinazioni, non un sottoinsieme');
});

test('a giro acceso l Invio ACCODA SUBITO, senza domande, e Ctrl+Invio fa lo stesso', () => {
  assert.equal(decidiInvio({ testo: 'correggi il test', giroAttivo: true }), AZIONE_ACCODA);
  assert.equal(decidiInvio({ testo: 'correggi il test', giroAttivo: true, conCtrl: true }), AZIONE_ACCODA);
});

test('a giro spento l Invio manda e basta, col Ctrl o senza', () => {
  assert.equal(decidiInvio({ testo: 'ciao', giroAttivo: false }), AZIONE_INVIA);
  assert.equal(decidiInvio({ testo: 'ciao', giroAttivo: false, conCtrl: true }), AZIONE_INVIA);
});

test('⛔ un comando ! non è né un indirizzo né una coda, nemmeno a giro acceso', () => {
  assert.equal(decidiInvio({ testo: '!npm test', giroAttivo: true }), AZIONE_COMANDO);
  assert.equal(decidiInvio({ testo: '!npm test', giroAttivo: true, conCtrl: true }), AZIONE_COMANDO);
  assert.equal(decidiInvio({ testo: '!!npm test', giroAttivo: false }), AZIONE_COMANDO);
});

test('un campo vuoto a giro acceso non accoda niente', () => {
  assert.equal(decidiInvio({ testo: '', giroAttivo: true }), AZIONE_INVIA);
});

/* ───────────────────── 2. PO-21 — la freccia in su ───────────────────── */

function cronologiaFinta(iniziale = {}) {
  const deposito = { ...iniziale };
  return {
    deposito,
    cronologia: creaCronologiaComposer({
      leggi: (k) => (k in deposito ? deposito[k] : null),
      scrivi: (k, v) => { deposito[k] = v; },
    }),
  };
}

test('↑ ripesca i MESSAGGI normali, non solo i comandi', () => {
  const { cronologia } = cronologiaFinta();
  cronologia.ricorda('correggi il test instabile');
  assert.equal(cronologia.scorri(-1, { campoVuoto: true }), 'correggi il test instabile');
});

test('⛔ ↑ NON ruba il tasto a campo pieno: si scrive un messaggio lungo senza sorprese', () => {
  const { cronologia } = cronologiaFinta();
  cronologia.ricorda('un messaggio di ieri');
  assert.equal(cronologia.scorri(-1, { campoVuoto: false }), null, 'a campo pieno la freccia resta al cursore');
});

test('⛔ una volta partito lo scorrimento, ↑ continua anche se il campo ora è pieno', () => {
  const { cronologia } = cronologiaFinta();
  cronologia.ricorda('primo');
  cronologia.ricorda('secondo');
  assert.equal(cronologia.scorri(-1, { campoVuoto: true }), 'secondo');
  assert.equal(cronologia.scorri(-1, { campoVuoto: false }), 'primo');
});

test('⛔⛔ un messaggio ripescato NON diventa un comando di shell', () => {
  const { cronologia } = cronologiaFinta();
  cronologia.ricorda('spiega cosa hai fatto');
  const ripescato = cronologia.scorri(-1, { campoVuoto: true });
  assert.equal(ripescato, 'spiega cosa hai fatto');
  assert.ok(!ripescato.startsWith('!'), 'la vecchia cronologia rimetteva ! davanti a OGNI voce');
});

test('un comando ripescato resta un comando, col suo !', () => {
  const { cronologia } = cronologiaFinta();
  cronologia.ricorda('!npm test');
  assert.equal(cronologia.scorri(-1, { campoVuoto: true }), '!npm test');
});

test('⛔ le voci v1 (comandi salvati senza !) si migrano, non si fraintendono', () => {
  const { cronologia } = cronologiaFinta({ [CHIAVE_CRONOLOGIA_V1]: JSON.stringify(['npm test', 'git status']) });
  assert.deepEqual(cronologia.voci(), ['!npm test', '!git status']);
});

test('la v2, quando c è, vince sulla v1', () => {
  const { cronologia } = cronologiaFinta({
    [CHIAVE_CRONOLOGIA_V1]: JSON.stringify(['vecchio']),
    [CHIAVE_CRONOLOGIA_V2]: JSON.stringify(['nuovo verbatim']),
  });
  assert.deepEqual(cronologia.voci(), ['nuovo verbatim']);
});

test('↓ oltre il più recente torna al foglio bianco', () => {
  const { cronologia } = cronologiaFinta();
  cronologia.ricorda('unico');
  assert.equal(cronologia.scorri(-1, { campoVuoto: true }), 'unico');
  assert.equal(cronologia.scorri(+1, { campoVuoto: true }), '');
});

test('niente ripetizioni consecutive, e il tetto dichiarato tiene', () => {
  const { cronologia, deposito } = cronologiaFinta();
  cronologia.ricorda('stesso');
  cronologia.ricorda('stesso');
  assert.deepEqual(cronologia.voci(), ['stesso']);
  for (let i = 0; i < TETTO_CRONOLOGIA + 10; i += 1) cronologia.ricorda(`messaggio ${i}`);
  assert.equal(cronologia.voci().length, TETTO_CRONOLOGIA);
  assert.equal(JSON.parse(deposito[CHIAVE_CRONOLOGIA_V2]).length, TETTO_CRONOLOGIA);
});

test('il più recente sta per primo', () => {
  const { cronologia } = cronologiaFinta();
  cronologia.ricorda('vecchio');
  cronologia.ricorda('recente');
  assert.deepEqual(cronologia.voci(), ['recente', 'vecchio']);
});

test('⛔ un deposito che LANCIA non impedisce di mandare un messaggio', () => {
  /*
   * In una finestra privata, o coi dati di sito bloccati, `localStorage` LANCIA invece di
   * restituire vuoto. La prova che conta è che l'eccezione non esca: una cronologia assente non
   * deve mai impedire di mandare un messaggio.
   * ⭐ E la lettura in memoria resta buona per la sessione in corso — è il comportamento vero,
   *   misurato qui, non quello che avevo dato per scontato scrivendo la prova: ciò che si perde è
   *   solo la sopravvivenza a un F5, che è esattamente ciò che il deposito rotto non può dare.
   */
  const cronologia = creaCronologiaComposer({
    leggi: () => { throw new Error('finestra privata'); },
    scrivi: () => { throw new Error('finestra privata'); },
  });
  assert.doesNotThrow(() => cronologia.ricorda('un messaggio'));
  assert.equal(cronologia.scorri(-1, { campoVuoto: true }), 'un messaggio', 'la sessione in corso ricorda comunque');
});

test('⛔ col deposito rotto e niente ancora scritto, la freccia non consuma il tasto', () => {
  const cronologia = creaCronologiaComposer({
    leggi: () => { throw new Error('finestra privata'); },
    scrivi: () => { throw new Error('finestra privata'); },
  });
  assert.equal(cronologia.scorri(-1, { campoVuoto: true }), null);
});

test('una cronologia vuota non consuma il tasto', () => {
  const { cronologia } = cronologiaFinta();
  assert.equal(cronologia.scorri(-1, { campoVuoto: true }), null);
});

/* ───────────────────── 3. Il cablaggio nel monolite VERO ───────────────────── */

test('⛔ il monolite usa la regola estratta, e non una sua copia rimasta indietro', () => {
  assert.ok(MONOLITE.includes("from './invio-durante-il-giro.js'"), 'app.js non importa il modulo estratto');
  assert.ok(MONOLITE.includes('decidiInvio('), 'l Invio non passa dalla regola del modulo');
  for (const via of ['data-bivio', 'bivioInvio', 'redirectRunButton', 'reindirizzoConsentito']) assert.ok(!MONOLITE.includes(via), `il bivio è ancora nel monolite: ${via}`);
  assert.ok(!MONOLITE.includes('`!${lista[prossimo]}`'), 'la vecchia cronologia rimette ! davanti a ogni voce ripescata');
});

test('⛔ dal compositore non parte nessun reindirizzamento: la rotta /redirect non si chiama più', () => {
  for (const via of ['/redirect', 'reindirizzaSessioneReale(', 'chiediReindirizzamento(']) assert.ok(!MONOLITE.includes(via), `il monolite chiama ancora il reindirizzamento: ${via}`);
});

test('⛔ nessun segnaposto del composer promette che l Invio REINDIRIZZI', () => {
  /*
   * 13/09, trovato in review: a giro SPENTO il segnaposto diceva «Scrivi… Invio indirizza il giro
   * in corso». A riposo non c'è nessun giro da indirizzare, e `decidiInvio` non restituisce un
   * reindirizzamento in nessuno dei 24 ingressi: erano le parole sullo schermo a smentire la regola
   * di questo modulo, una riga sotto la cura — ed è il modello mentale sbagliato da cui nasce il
   * difetto segnalato dall'owner. La regola giusta nel codice non basta se la UI insegna l'altra.
   *
   * ⛔⛔ QUESTA GUARDIA È NATA INERTE, e vale più della cura che protegge. Prima versione scritta
   *   con una regex, arrivata nel file senza le sue barre rovesce (le classi tipo «spazio» ridotte
   *   a lettere normali): non poteva più trovare NIENTE, e un cancello che guarda il vuoto passa
   *   sempre. Una regex che perde gli escape non protesta — TACE. L'unica ragione per cui si è
   *   vista è l'asserzione «ho trovato almeno un segnaposto», che qui vale quanto la guardia.
   * ⇒ Niente regex: si taglia per testo, e il cancello dichiara quanti segnaposto ha in mano.
   */
  /* Corsia A della lingua (03/10/2026): il sorgente porta le chiavi `tr('…')`; il cancello legge la frase italiana che la
     persona vede al loro posto. Anche qui per testo, senza regex. */
  const chiaviIn = (pezzo) => pezzo.split("tr('").slice(1).map((parte) => parte.slice(0, parte.indexOf("')")));
  const conLeFrasi = (pezzo) => pezzo.split("tr('").map((parte, i) => {
    if (i === 0) return parte;
    const fine = parte.indexOf("')");
    return `'${TESTI.it[parte.slice(0, fine)]}'${parte.slice(fine + 2)}`;
  }).join('');
  const sorgenti = MONOLITE.split('composerInput.placeholder')
    .slice(1)
    .map((pezzo) => pezzo.slice(0, pezzo.indexOf(';')));
  const chiavi = sorgenti.flatMap(chiaviIn);
  assert.ok(chiavi.every((k) => typeof TESTI.it[k] === 'string' && typeof TESTI.en[k] === 'string'), 'ogni segnaposto ha la sua frase in italiano e in inglese');
  const segnaposto = sorgenti.map(conLeFrasi);
  assert.ok(segnaposto.length >= 1, 'nessun segnaposto trovato: il cancello starebbe guardando il vuoto');
  assert.ok(segnaposto.some((r) => r.includes('Scrivi')), 'il cancello non ha in mano i segnaposto veri del composer');
  /* Riga 316 (24/12/2026): cade l'eccezione della domanda aperta (R4-ASK-COMPOSER-REDIRECT). L'Invio accoda anche lì. */
  for (const riga of segnaposto) assert.ok(!riga.includes('Invio indirizza'), `un segnaposto promette che l'Invio reindirizza: ${riga.trim()}`);
  for (const k of chiavi) {
    assert.ok(!TESTI.en[k].includes('redirect'), `in inglese un segnaposto promette che l'Invio reindirizza: ${TESTI.en[k]}`);
  }
});
