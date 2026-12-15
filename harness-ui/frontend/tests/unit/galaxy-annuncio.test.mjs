/*
 * Galaxy V2, cura 5 dei lotti 5-6 (revisione accesso giro 4, ROSSO r1; giudice v3301, variante A): l'annuncio dopo Avvia dice SOLO ciò che il
 * server ha deciso per la sessione nata. La porta avvia restituisce l'istantanea della sessione nata (`permessi`, `pienoTrattenuto`,
 * `cartellaNonFidata`, come `fiduciaDa` in components/fiducia-cartella.js); il cancello la passa e `annuncioDellaPartenza` ne ricava il testo.
 * (1) istantanea assente o illeggibile: mai un livello, «controlla l'accesso nella barra»; (2) il No del client vale solo come ripiego verso
 * il basso; mai «Avviata in Accesso pieno» se il server non lo dice.
 * Le strade sono tutte in STRADE.md (cartella della cura): qui E1 (lettura della fiducia fallita) ed E2 (cartella utente o disco intero),
 * dove il client salta la carta e il server trattiene (session-registry.mjs:11080, campiDellaFiducia :6761).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PIENO, annuncioDellaPartenza, avviaDallaGalaxy } from '../../src/features/galaxy/cancello.ts';
import * as cancello from '../../src/features/galaxy/cancello.ts';
import testi from '../../src/i18n/testi/galaxy.js';

/* le istantanee come le scrive il server (istantaneaImpostazioni e la riga dell elenco), copiate da server-casa.test.mjs del revisore */
const SERVER = Object.freeze({
  maiChiesta: { permessi: 'On request', fiduciaDaChiedere: true, pienoTrattenuto: true },
  casa: { permessi: 'On request', fiduciaDaChiedere: true, pienoTrattenuto: true, fiduciaSoloConversazione: true },
  no: { permessi: 'On request', cartellaNonFidata: true, pienoTrattenuto: true },
  fidata: { permessi: PIENO },
});
const scelta = (accesso) => ({ modello: 'm1', sforzo: null, accesso });
function passi({ accesso = PIENO, fiducia = { fidata: null }, risposta = 'si', istantanea, leggiErrore = false } = {}) {
  const registro = [];
  return { registro, passi: {
    leggiFiducia: async (c) => { registro.push(['leggi', c]); if (leggiErrore) throw new Error('rete'); return { cartella: c, ...fiducia }; },
    carta: async () => { registro.push(['carta']); return risposta; },
    avvia: async (r) => { registro.push(['avvia', r.accesso]); return istantanea === undefined ? { ok: true } : { ok: true, istantanea }; },
    scelta: () => scelta(accesso), cambiata: () => false,
  } };
}
const avvio = { testo: 'Scrivi le prove', cartella: 'C:/progetti/atlante', nomeCartella: 'atlante', accessoPrima: null };

test('GALAXY-ANN-01 r1 E1: lettura della fiducia fallita, Accesso pieno senza carta: il server trattiene e l annuncio lo dice, mai «Accesso pieno»', async () => {
  const { registro, passi: p } = passi({ leggiErrore: true, istantanea: SERVER.maiChiesta });
  const e = await avviaDallaGalaxy(avvio, p);
  assert.deepEqual(registro.map((x) => x[0]), ['leggi', 'avvia']);
  assert.equal(e.stato, 'partita'); assert.deepEqual(e.istantanea, SERVER.maiChiesta);
  assert.deepEqual(annuncioDellaPartenza(e), { chiave: 'startedHeldAsk' });
});
test('GALAXY-ANN-02 r1 E2: cartella utente o disco intero (soloPerLaConversazione): niente carta, il server trattiene, l annuncio lo dice', async () => {
  const { registro, passi: p } = passi({ fiducia: { fidata: null, soloPerLaConversazione: true }, istantanea: SERVER.casa });
  const e = await avviaDallaGalaxy(avvio, p);
  assert.deepEqual(registro.map((x) => x[0]), ['leggi', 'avvia']);
  assert.deepEqual(annuncioDellaPartenza(e), { chiave: 'startedHeldAsk' });
});
test('GALAXY-ANN-03 l annuncio dall istantanea del server, per ogni decisione', () => {
  const casi = [
    [{ accesso: PIENO, istantanea: SERVER.fidata }, { chiave: 'startedFull' }],
    [{ accesso: PIENO, istantanea: SERVER.no }, { chiave: 'startedHeld' }],
    [{ accesso: PIENO, istantanea: SERVER.maiChiesta }, { chiave: 'startedHeldAsk' }],
    [{ accesso: PIENO, istantanea: SERVER.casa }, { chiave: 'startedHeldAsk' }],
    /* il client crede al No, il server dice fidata (un Sì dato altrove nel frattempo): vince il server */
    [{ accesso: PIENO, trattenuta: true, istantanea: SERVER.fidata }, { chiave: 'startedFull' }],
    /* chiesto Accesso pieno, il server dà Chiede prima senza trattenerlo: si dice il livello vero */
    [{ accesso: PIENO, istantanea: { permessi: 'On request' } }, { chiave: 'startedAt', accesso: 'On request' }],
    /* un livello non pieno uguale a quello chiesto: nessun annuncio, come oggi */
    [{ accesso: 'Workspace write', istantanea: { permessi: 'Workspace write' } }, null],
    [{ accesso: 'Read only', istantanea: { permessi: 'Read only' } }, null],
    [{ accesso: 'Read only', istantanea: { permessi: PIENO } }, { chiave: 'startedFull' }],
  ];
  for (const [e, atteso] of casi) assert.deepEqual(annuncioDellaPartenza({ stato: 'partita', fiducia: 'nessuna', ...e }), atteso, JSON.stringify(e));
});
test('GALAXY-ANN-04 istantanea assente o illeggibile: mai un livello; il No del client solo verso il basso', () => {
  const rotte = [undefined, null, 'Full access', 7, [], {}, { permessi: null }, { permessi: 'Tutto' }, { permessi: PIENO, pienoTrattenuto: 'sì' },
    { permessi: PIENO, cartellaNonFidata: 1 }, { permessi: 'On request', pienoTrattenuto: null }];
  for (const accesso of [PIENO, 'Workspace write', 'Read only']) for (const ist of rotte) {
    const e = { stato: 'partita', fiducia: 'nessuna', accesso, ...(ist === undefined ? {} : { istantanea: ist }) };
    assert.deepEqual(annuncioDellaPartenza(e), { chiave: 'startedCheckBar' }, `${accesso} ${JSON.stringify(ist)}`);
    /* il No del client (G-b) con l istantanea che manca: la sessione è detta trattenuta, il più basso; mai Accesso pieno */
    if (accesso === PIENO) assert.deepEqual(annuncioDellaPartenza({ ...e, trattenuta: true }), { chiave: 'startedHeld' }, `No ${JSON.stringify(ist)}`);
  }
});
test('GALAXY-ANN-05 il cancello passa l istantanea della porta avvia così com è, e solo se c è', async () => {
  for (const ist of [SERVER.fidata, SERVER.no, null, 'rotta']) {
    const { passi: p } = passi({ fiducia: { fidata: true }, istantanea: ist }); const e = await avviaDallaGalaxy(avvio, p);
    assert.deepEqual(e, { stato: 'partita', fiducia: 'gia', accesso: PIENO, istantanea: ist });
  }
  { const { passi: p } = passi({ fiducia: { fidata: true } }); assert.deepEqual(await avviaDallaGalaxy(avvio, p), { stato: 'partita', fiducia: 'gia', accesso: PIENO }); }
  /* il No già dato resta il ripiego (trattenuta) accanto all istantanea */
  { const { passi: p } = passi({ fiducia: { fidata: false }, istantanea: SERVER.no }); assert.deepEqual(await avviaDallaGalaxy(avvio, p), { stato: 'partita', fiducia: 'gia', accesso: PIENO, trattenuta: true, istantanea: SERVER.no }); }
  /* una porta che dice no: fallita, niente istantanea */
  { const p = { ...passi().passi, avvia: async () => ({ ok: false, messaggio: 'non è stato inviato niente', istantanea: SERVER.fidata }) };
    assert.deepEqual(await avviaDallaGalaxy(avvio, p), { stato: 'fallita', messaggio: 'non è stato inviato niente' }); }
});
test('GALAXY-ANN-06 i testi nuovi in inglese e in italiano, chiavi senza trattino, nessun nome tecnico a schermo', () => {
  for (const k of ['startedHeldAsk', 'startedAt', 'startedCheckBar', 'closedNothingStarted']) {
    assert.match(k, /^[A-Za-z]+$/u);
    for (const lingua of ['en', 'it']) { const s = testi[lingua][k]; assert.equal(typeof s, 'string', `${lingua}.${k}`); assert.ok(s.length > 10); assert.doesNotMatch(s, /pienoTrattenuto|cartellaNonFidata|istantanea|snapshot|permessi/u); }
    /* in italiano nessun nome del nucleo (i nomi a schermo li dà la mappa dei permessi; in inglese «Full access» è anche il nome a schermo) */
    assert.doesNotMatch(testi.it[k], /Full access|On request|Workspace write|Read only/u);
  }
  assert.match(testi.it.startedAt, /\{a\}/u); assert.match(testi.en.startedAt, /\{a\}/u);
  assert.match(testi.it.closedNothingStarted, /\{a\}/u); assert.match(testi.en.closedNothingStarted, /\{a\}/u);
  assert.match(testi.en.startedCheckBar, /bar/u); assert.match(testi.it.startedCheckBar, /barra/u);
});

/* ---------- cura 6, G5-1 (giudice v3303): nessuna nascita entro il tempo ⇒ «Non ancora confermata», mai «Avviata» né un livello ---------- */
/* La porta avvia aspetta la nascita al massimo 20 s (`aspettaLaNascita`, cancello.ts). Tre esiti: nata (col sessionId), rifiutata (la chat in
   attesa è tornata: il server ha detto no entro il tempo), non confermata (tempo scaduto: carta della chat senza risposta, rifiuto dopo i 20 s;
   oppure `startCustomSession` tornata vuota SENZA rimettere la chat in attesa: chat lasciata durante la carta o la POST). Il tempo è un
   parametro SOLO per le prove: il prodotto lo chiama con due argomenti, quindi 20000. */
const presto = (ms, v, rifiuta = false) => new Promise((ok, no) => { setTimeout(() => (rifiuta ? no(new Error('rifiuto')) : ok(v)), ms); });
test('GALAXY-ANN-07 G5-1: la porta distingue «nessuna nascita entro il tempo» da «nata» e da «rifiutata»', async () => {
  assert.equal(typeof cancello.aspettaLaNascita, 'function', 'aspettaLaNascita manca in cancello.ts');
  const aspetta = cancello.aspettaLaNascita; const T = 40;
  const mai = new Promise(() => {});
  assert.deepEqual(await aspetta(mai, () => false, T), { esito: 'nonConfermata' }, 'carta della chat senza risposta oltre il tempo');
  assert.deepEqual(await aspetta(mai, () => true, T), { esito: 'nonConfermata' }, 'oltre il tempo non conta la chat tornata dopo');
  assert.deepEqual(await aspetta(presto(5, 'nata-1'), () => false, T), { esito: 'nata', sessionId: 'nata-1' });
  assert.deepEqual(await aspetta(presto(T * 3, null, true), () => true, T), { esito: 'nonConfermata' }, 'rifiuto del server DOPO il tempo');
  assert.deepEqual(await aspetta(presto(T * 3, 'tardi'), () => false, T), { esito: 'nonConfermata' }, 'nascita dopo il tempo: non confermata');
  assert.deepEqual(await aspetta(presto(5, undefined), () => true, T), { esito: 'rifiutata' }, 'la chat in attesa è tornata: il server ha detto no');
  assert.deepEqual(await aspetta(presto(5, null, true), () => true, T), { esito: 'rifiutata' });
  assert.deepEqual(await aspetta(presto(5, undefined), () => false, T), { esito: 'nonConfermata' }, 'chat lasciata durante la carta o la POST');
  assert.deepEqual(await aspetta(presto(5, null, true), () => false, T), { esito: 'nonConfermata' });
  for (const v of ['', 7, {}, null]) assert.deepEqual(await aspetta(presto(5, v), () => false, T), { esito: 'nonConfermata' }, JSON.stringify(v));
  for (const n of [null, undefined]) assert.deepEqual(await aspetta(n, () => true, T), { esito: 'nonConfermata' }, 'nessuna nascita agganciata (comando o chat lasciata prima)');
  /* il tempo scade a T, non prima: una nascita a T/4 è nata */
  assert.deepEqual(await aspetta(presto(T / 4, 'nata-2'), () => false, T), { esito: 'nata', sessionId: 'nata-2' });
});
test('GALAXY-ANN-08 G5-1: il tempo è 20 s e nessuna strada del prodotto lo cambia (un solo richiamo, a due argomenti)', () => {
  assert.equal(cancello.ATTESA_NASCITA_MS, 20000);
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  const chiamate = [...app.matchAll(/aspettaLaNascita\(([^()]*(?:\([^()]*\)[^()]*)*)\)/gu)].map((m) => m[1]);
  assert.equal(chiamate.length, 1, `richiami in app.js: ${chiamate.length}`);
  assert.equal(chiamate[0].split(/,(?![^()]*\))/u).length, 2, `argomenti: ${chiamate[0]}`);
});
test('GALAXY-ANN-09 G5-1: il cancello riferisce «non confermata» senza livello; un eccezione della porta non diventa mai «Avviata»', async () => {
  for (const accesso of [PIENO, 'Workspace write', 'Read only']) for (const fid of [{ fidata: true }, { fidata: false }, { fidata: null }]) {
    const { passi: p } = passi({ accesso, fiducia: fid });
    p.avvia = async () => ({ ok: true, nonConfermata: true, istantanea: SERVER.fidata });
    assert.deepEqual(await avviaDallaGalaxy(avvio, p), { stato: 'nonConfermata' }, `${accesso} ${JSON.stringify(fid)}`);
    p.avvia = async () => { throw new Error('rotta'); };
    assert.deepEqual(await avviaDallaGalaxy(avvio, p), { stato: 'nonConfermata' }, `eccezione ${accesso}`);
  }
  /* una nascita vera resta «partita» con l istantanea (strade 3-10); un no della porta resta «fallita» */
  { const { passi: p } = passi({ fiducia: { fidata: true }, istantanea: SERVER.fidata }); assert.equal((await avviaDallaGalaxy(avvio, p)).stato, 'partita'); }
});
test('GALAXY-ANN-10 i testi nuovi della cura 6: «Avvio…» e «Non ancora confermata», inglese e italiano, senza livello né nomi tecnici', () => {
  for (const k of ['starting', 'notConfirmed']) {
    assert.match(k, /^[A-Za-z]+$/u);
    for (const lingua of ['en', 'it']) {
      const s = testi[lingua][k]; assert.equal(typeof s, 'string', `${lingua}.${k}`);
      assert.doesNotMatch(s, /Full access|On request|Workspace write|Read only|Accesso pieno|Solo lettura|Avviata|Started/u, `${lingua}.${k}: nessun livello, mai «avviata»`);
    }
  }
  assert.equal(testi.en.starting, 'Starting…'); assert.equal(testi.it.starting, 'Avvio…');
  assert.equal(testi.en.notConfirmed, 'Not confirmed yet: check the chat.'); assert.equal(testi.it.notConfirmed, 'Non ancora confermata: guarda nella chat.');
  /* inglese prima dell italiano nel file (la stessa chiave compare prima nella sezione en) */
  const src = readFileSync(new URL('../../src/i18n/testi/galaxy.js', import.meta.url), 'utf8');
  for (const k of ['starting', 'notConfirmed']) { const i = src.indexOf(`'${k}':`); assert.ok(i > 0 && i < src.indexOf(`'${k}':`, i + 1), k); }
});
