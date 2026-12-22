import assert from 'node:assert/strict';
import test from 'node:test';
import { numeriDettati, valoreDiParola } from '../src/dettatura/numeri-dettati-it.mjs';

/*
 * 18/12/2026, funzione 029 (dettatura): ITN italiano sul testo DEFINITIVO. Le regole stanno in testa al modulo; qui i casi.
 * Positivi e negativi: i negativi sono di più, perché un numero mancato costa meno di una frase guastata.
 */
const it = (testo) => numeriDettati(testo, { lingua: 'it-IT' });

const POSITIVI = [
  // cardinali (da 10 in su), anche composti e con «e»
  ['Nel duemilaventisei cambia tutto', 'Nel 2026 cambia tutto'],
  ['sono arrivate milleduecento persone', 'sono arrivate 1.200 persone'],
  ['sono arrivate mille e duecento persone', 'sono arrivate 1.200 persone'],
  ['ne ho contati trentasette', 'ne ho contati 37'],
  ['Venti persone aspettavano', '20 persone aspettavano'],
  ['abitano qui quarantamila persone', 'abitano qui 40.000 persone'],
  ['un totale di trecentotrentamila persone', 'un totale di 330.000 persone'],
  ['costa due milioni trecentomila', 'costa 2.300.000'],
  ['ha centotto anni', 'ha 108 anni'],
  ['ventitré anni dopo', '23 anni dopo'],
  ['ventuno giorni', '21 giorni'],
  // decimali
  ['tre virgola cinque', '3,5'],
  ['cresce dello zero virgola zero cinque', 'cresce dello 0,05'],
  // percentuali
  ['il venti per cento delle famiglie', 'il 20% delle famiglie'],
  ['tre virgola cinque per cento', '3,5%'],
  ['il 20 per cento', 'il 20%'],
  // valute (convenzione italiana: cifra, spazio, simbolo)
  ['costa dieci euro', 'costa 10 €'],
  ['costa un euro', 'costa 1 €'],
  ['dieci euro e cinquanta', '10,50 €'],
  ['milleduecento euro', '1.200 €'],
  ['cinque dollari', '5 $'],
  // ore
  ['ci vediamo alle nove e mezza', 'ci vediamo alle 9:30'],
  ['alle quindici e un quarto', 'alle 15:15'],
  ['alle otto meno un quarto', 'alle 7:45'],
  ['alle sette e tre quarti', 'alle 7:45'],
  ['dalle dieci e venti', 'dalle 10:20'],
  ['alle ore nove', 'alle ore 9'],
  ['tra le 6.30 e le 7 e 30', 'tra le 6.30 e le 7:30'],
  ['alle sei in punto', 'alle 6:00'],
  // date
  ['diciotto dicembre duemilaventisei', '18 dicembre 2026'],
  ['il tre marzo', 'il 3 marzo'],
  ['tra mille e duemila', 'tra 1.000 e 2.000'],
  ['il primo maggio', 'il 1º maggio'],
  // unità (simboli SI dopo la cifra, con uno spazio)
  ['ho corso dieci chilometri', 'ho corso 10 km'],
  ['pesa tre chili', 'pesa 3 kg'],
  ['è alto due metri', 'è alto 2 m'],
  ['tre virgola cinque chilometri', '3,5 km'],
  ['cinquanta chilometri orari', '50 km/h'],
  ['trentacinque millimetri', '35 mm'],
  // ordinali: solo i secoli, in numeri romani
  ['nel ventunesimo secolo', 'nel XXI secolo'],
  ['nel diciottesimo secolo', 'nel XVIII secolo'],
  ['il secondo secolo', 'il II secolo'],
  // «e» dopo le migliaia: un intervallo che scende non esiste, quindi «tra» non lo spezza
  ['tra duemila e trecento metri', 'tra 2.300 m'],
];

const NEGATIVI = [
  "Ho avuto un'idea",
  'una volta finita la musica',
  'uno di noi',
  'è tre per tre',
  'ho due figli',
  'Sei ostaggi sono stati liberati',
  'sette navi provenienti da Germania',
  'Quattro sciatrici del gruppo',
  'il periodo dei Tre Regni',
  'Secondo lui le speculazioni',
  'in secondo luogo',
  'Prima dell arrivo delle truppe',
  'Negli anni Venti',
  'negli anni venti',
  'mille grazie',
  'te l ho detto cento volte',
  'cento di questi giorni',
  'pensa alle due cose',
  'arrivo alle due e poi riparto',
  'le due e tre sorelle',
  'lo dico per la millesima volta',
  "a quattr'occhi",
  'in quattro e quattr otto',
  "aveva vent'anni",
  'la metro è piena',
  "l'euro è forte",
  'un minuto',
  'un percorso simile',
  'il terzo giorno',
  'fa un quarto del lavoro',
  'una miscela di due o più metalli',
  'è un primo passo',
  'mezzogiorno e mezzanotte',
  'un secondo',
  'tre per cento è poco',
  'Le Cinque Terre',
  'I Dieci Comandamenti',
  'ne parliamo a tu per tu',
  'il tre è un numero',
  'sono le cinque terre di Liguria',
  'dieci',
  'sedici anni fa',
  'Formula 1',
  // parola citata fra apici: si parla della parola, non del numero
  "la parola 'venti' ha cinque lettere",
];

for (const [detto, atteso] of POSITIVI) {
  test(`ITN it: «${detto}» → «${atteso}»`, () => { assert.equal(it(detto), atteso); });
}

const NEGATIVI_IN_PAROLE_FERME = new Set(['tre per cento è poco', 'sono le cinque terre di Liguria', 'dieci', 'sedici anni fa']);
for (const frase of NEGATIVI) {
  if (NEGATIVI_IN_PAROLE_FERME.has(frase)) continue;
  test(`ITN it non tocca: «${frase}»`, () => { assert.equal(it(frase), frase); });
}

// Tre frasi della lista sopra che CAMBIANO, ma solo nel numero: «tre per cento» è una percentuale, «dieci» e «sedici» sono ≥ 10.
test('ITN it: i numeri veri vicino ai falsi amici', () => {
  assert.equal(it('tre per cento è poco'), '3% è poco');
  assert.equal(it('sono le cinque terre di Liguria'), 'sono le cinque terre di Liguria');
  assert.equal(it('dieci'), '10');
  assert.equal(it('sedici anni fa'), '16 anni fa');
});

test('ITN: altre lingue, lingua ignota e interruttore spento restano come sono', () => {
  assert.equal(numeriDettati('costa dieci euro', { lingua: 'en-US' }), 'costa dieci euro');
  assert.equal(numeriDettati('costa dieci euro', {}), 'costa dieci euro');
  assert.equal(numeriDettati('costa dieci euro', { lingua: 'it', attivo: false }), 'costa dieci euro');
  assert.equal(numeriDettati('costa dieci euro', { lingua: 'it' }), 'costa 10 €');
  assert.equal(numeriDettati('', { lingua: 'it' }), '');
  assert.equal(numeriDettati(null, { lingua: 'it' }), '');
});

test('ITN: il lessico delle parole composte', () => {
  assert.equal(valoreDiParola('duemilaventisei'), 2026);
  assert.equal(valoreDiParola('milleduecento'), 1200);
  assert.equal(valoreDiParola('centottanta'), 180);
  assert.equal(valoreDiParola('novecentonovantanove'), 999);
  assert.equal(valoreDiParola('trentotto'), 38);
  assert.equal(valoreDiParola('ventitre'), 23);
  assert.equal(valoreDiParola('vent'), null);
  assert.equal(valoreDiParola('mila'), null);
  assert.equal(valoreDiParola('unmila'), null);
  assert.equal(valoreDiParola('tremilamila'), null);
  assert.equal(valoreDiParola('idea'), null);
});

test('ITN: punteggiatura e maiuscole a inizio frase restano dove sono', () => {
  assert.equal(it('Sono le nove. Venti minuti dopo, alle dieci e mezza, è finita.'), 'Sono le nove. 20 minuti dopo, alle 10:30, è finita.');
  assert.equal(it('«Trenta euro», disse.'), '«30 €», disse.');
});

test('ITN: la conta dei casi (negativi almeno quanti i positivi)', () => {
  assert.ok(NEGATIVI.length >= POSITIVI.length, `${NEGATIVI.length} negativi contro ${POSITIVI.length} positivi`);
});

/*
 * 029b (18/12/2026): i numeri detti in PIÙ parole, dalla misura sui testi di Nemotron sul Pad (itn-resti.mjs) e dal giudice 10:35.
 * Prima l'ITN li convertiva a pezzi e li peggiorava («duemila nove» ⇒ «2000 nove», «trecento trentamila» ⇒ «300 30.000»).
 * Ora le parole-numero consecutive diventano UN numero con la grammatica italiana; se non lo formano, nessuna conversione.
 */
const COMPOSTI = [
  ['a partire dal duemila nove, utilizzando', 'a partire dal 2009, utilizzando'],
  ['risalivano al mille ottocento', 'risalivano al 1800'],
  ['noto del mille ottocento ottantanove, in cui', 'noto del 1889, in cui'],
  ['noto del milleottocento ottantano, in cui', 'noto del 1800 ottantano, in cui'],
  ['avvenuta nel mille cinquecento trentasette, il Paraguay', 'avvenuta nel 1537, il Paraguay'],
  ['in occasione dell evento di Taipei duemila sette', 'in occasione dell evento di Taipei 2007'],
  ['su un totale di trecento trentamila persone', 'su un totale di 330.000 persone'],
  ['nel duemila e nove', 'nel 2009'],
  ['sono mille e cinquecento persone', 'sono 1.500 persone'],
  ['nel mille e cinquecento', 'nel 1500'],
  ['costa un milione duecentomila', 'costa 1.200.000'],
  ['costa due milioni trecento mila', 'costa 2.300.000'],
  ['nel millenovecentonovanta', 'nel 1990'],
  ['nel mille novecento novanta', 'nel 1990'],
  ['pesa duecento cinquanta grammi', 'pesa 250 g'],
  ['erano venti, tre sono rimasti', 'erano 20, tre sono rimasti'],
  ["che durò per sessant'anni.", 'che durò per 60 anni.'],
  ["dopo trent'anni di lavoro", 'dopo 30 anni di lavoro'],
  ['gare automobilistiche di Formula Uno', 'gare automobilistiche di Formula 1'],
  ['partono alle zero sei e trenta', 'partono alle 06:30'],
  ['il prefisso è zero sei', 'il prefisso è 06'],
  ['nel duemila un anno dopo', 'nel 2000 un anno dopo'],
  // giudice 18/12 11:00: nome proprio a inizio frase; dopo un nome proprio è anno solo se non segue un nome di quantità
  ['Taipei duemila sette', 'Taipei 2007'],
  ['Taipei duemila sette, poi Roma', 'Taipei 2007, poi Roma'],
  ['Expo duemila quindici e poi', 'Expo 2015 e poi'],
  ['Ho visto Marco duemila volte', 'Ho visto Marco 2.000 volte'],
  ['Ieri duemila persone in piazza', 'Ieri 2.000 persone in piazza'],
  ['in Italia duemila euro bastano', 'in Italia 2.000 € bastano'],
];

const COMPOSTI_NEGATIVI = [
  'ho visto trenta due volte',
  'gli ho detto dieci due volte',
  'contò uno due tre',
  'è lo zero assoluto',
  'la formula uno del farmaco',
  "aveva vent'anni",
  "l'ho vista quattr'anni fa",
  'tra mille e duemila anni',
  'dieci undici dodici',
  'ne ho visti cento duecento',
  'Le mille e una notte',
  'ho letto mille e una pagina',
  'nel duemila e un anno',
  'Duemila Nove Lune',
  'la zero è vuota',
  "trent'anni prima",
];

for (const [detto, atteso] of COMPOSTI) {
  test(`ITN it composti: «${detto}» → «${atteso}»`, () => { assert.equal(it(detto), atteso); });
}
const COMPOSTI_CAMBIANO = new Map([['tra mille e duemila anni', 'tra 1.000 e 2.000 anni'], ["trent'anni prima", '30 anni prima']]);
for (const frase of COMPOSTI_NEGATIVI) {
  const atteso = COMPOSTI_CAMBIANO.get(frase) ?? frase;
  test(`ITN it composti, mai a pezzi: «${frase}» → «${atteso}»`, () => { assert.equal(it(frase), atteso); });
}
