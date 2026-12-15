import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as browser from '../../src/components/browser.js';

/*
 * ⛔ 0.2.7, giro 2 della cura della sonda (revisore ROSSO; giudice 10/12 18:36: «un indirizzo interno senza il segno NON apre MAI
 *   il Chromium pilotato»). Col giro 1 la sonda stretta rifiutava l'interno, il server sceglieva `via: 'vivo'` e `apriPaginaVivaBrowser`
 *   apriva il pilotato: il modello scrive un collegamento http://192.168.1.1/, la persona lo clicca, la pagina interna si apre nel
 *   Chromium pilotato e `browser_page` ne legge il testo senza carta. Qui la cura si ESEGUE: `apriPaginaVivaBrowser` e
 *   `corniceDellaLettura` si estraggono dal sorgente e girano con le loro dipendenze finte (come `bc41-giri-in-corso.test.mjs`).
 */

const togliCommenti = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const APP = togliCommenti(readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8'));
const BROWSER = togliCommenti(readFileSync(new URL('../../src/components/browser.js', import.meta.url), 'utf8'));

/** La dichiarazione intera di una funzione: parametri (anche con graffe di destrutturazione) e corpo, fino alla graffa che lo chiude. */
function dichiarazione(sorgente, firma) {
  const inizio = sorgente.indexOf(firma);
  if (inizio === -1) return null;
  let i = inizio + firma.length - 1; // la parentesi che apre i parametri
  for (let livello = 0; i < sorgente.length; i += 1) {
    if (sorgente[i] === '(') livello += 1;
    else if (sorgente[i] === ')') { livello -= 1; if (livello === 0) break; }
  }
  const apertura = sorgente.indexOf('{', i);
  for (let j = apertura, livello = 0; j < sorgente.length; j += 1) {
    if (sorgente[j] === '{') livello += 1;
    else if (sorgente[j] === '}') { livello -= 1; if (livello === 0) return sorgente.slice(inizio, j + 1); }
  }
  return null;
}

const APRI = dichiarazione(APP, 'async function apriPaginaVivaBrowser(');
const CORNICE_LETTURA = dichiarazione(BROWSER, 'function corniceDellaLettura(');

/** Un pannello finto: la sonda risponde `esito` (o `esito(voce)`), il pilotato si conta. */
function pannello(esito) {
  const state = { realSession: { browserVive: [], browserAnnotazioni: {}, browserAttiva: null } };
  const conti = { pilotato: [], rotte: [] };
  const dipendenze = {
    state,
    MASSIMO_SCHEDE_BROWSER: 12,
    schedeBrowser: () => state.realSession.browserVive,
    toast: () => {},
    tr: (k) => k,
    localeAnnotabile: browser.localeAnnotabile,
    corniceAmmessa: browser.corniceAmmessa,
    pilotatoAmmesso: browser.pilotatoAmmesso,
    renderizzaBrowser: () => {},
    chiediIncorniciabileConRitentativi: async (voce) => { conti.rotte.push(browser.rottaSonda(voce)); return typeof esito === 'function' ? esito(voce) : esito; },
    smontaVistaViva: () => {},
    apriNelBrowserVivo: async (voce) => { conti.pilotato.push(voce.url); return true; },
    CLIENT_GUASTI: new Set(['timeout', 'dns', 'rifiuto', 'certificato', 'rete', 'indirizzo']),
    messaggioErroreUtente: (_e, ripiego) => ripiego,
  };
  const nomi = Object.keys(dipendenze);
  // eslint-disable-next-line no-new-func
  const apri = new Function(...nomi, `${APRI}\nreturn apriPaginaVivaBrowser;`)(...nomi.map((n) => dipendenze[n]));
  return { apri, state, conti };
}

/* Gli esiti come li manda il server: quello del giro 1 (rifiuto + via «vivo») e quello di oggi (rifiuto + via «cornice»). */
const rifiuto = (via) => (voce) => ({ url: voce.url, incorniciabile: false, motivo: 'Address refused by the public-address rule (TALOS_WEB_URL_BLOCKED:address)', stato: null, titolo: null, genere: 'indirizzo', dettagli: { codice: 'TALOS_WEB_URL_BLOCKED:address' }, via, percheVia: 'x' });

test('ESTRAIBILE: la cura vive in funzioni che la prova esegue davvero', () => {
  assert.ok(APRI && APRI.includes('apriNelBrowserVivo'), 'apriPaginaVivaBrowser estratta da legacy/app.js');
  assert.ok(CORNICE_LETTURA && CORNICE_LETTURA.includes('chiediCornice'), 'corniceDellaLettura estratta da components/browser.js');
  assert.equal(typeof browser.pilotatoAmmesso, 'function');
});

test('PILOTATO-SENZA-SEGNO (caso del revisore): un collegamento della chat a un indirizzo interno non apre MAI il pilotato', async () => {
  for (const via of ['vivo', 'cornice', undefined]) {
    for (const url of ['http://192.168.1.1/', 'http://10.0.0.8/admin', 'http://169.254.169.254/latest/meta-data/', 'http://stampante.local/', 'http://router/',
      'https://interno.esempio.org/' /* un nome che la sonda rifiuta perché RISOLVE all'interno */]) {
      const { apri, state, conti } = pannello(rifiuto(via));
      await apri(url); // il clic sul collegamento della chat: `apriPaginaVivaBrowser(indirizzo)`, senza segno
      const voce = state.realSession.browserVive[0];
      assert.deepEqual(conti.pilotato, [], `${url} (via ${via}): nessuna apertura del pilotato`);
      assert.equal(voce.viaVista, undefined, `${url}: nessuna corsia`);
      assert.equal(voce.stato, 'irraggiungibile', `${url}: la scheda mostra il rifiuto`);
      assert.equal(voce.genere, 'indirizzo');
      assert.match(voce.motivo, /public-address rule/);
      assert.ok(!conti.rotte[0].includes('locale=1'), `${url}: la sonda senza il segno`);
    }
  }
  // un interno che il server non avesse rifiutato (difesa in profondità): senza segno niente pilotato lo stesso
  const { apri, conti } = pannello({ incorniciabile: false, genere: 'xfo-deny', motivo: 'X-Frame-Options: DENY', via: 'vivo' });
  await apri('http://192.168.1.1/');
  assert.deepEqual(conti.pilotato, []);
});

test('PILOTATO, al contrario: localhost passa dal proxy come nella 0.2.6; il pubblico e lo scritto a mano aprono il pilotato', async () => {
  const locale = pannello(rifiuto('cornice'));
  await locale.apri('http://localhost:3000/');
  const scheda = locale.state.realSession.browserVive[0];
  assert.equal(scheda.viaVista, 'proxy', 'localhost:3000 senza segno: dal proxy');
  assert.equal(scheda.stato, 'pronta');
  assert.deepEqual(locale.conti.pilotato, []);

  const pubblico = pannello({ incorniciabile: false, genere: null, motivo: 'login', via: 'vivo' });
  await pubblico.apri('https://accounts.esempio.org/login');
  assert.deepEqual(pubblico.conti.pilotato, ['https://accounts.esempio.org/login'], 'una pagina pubblica che vieta la cornice va nel vero');

  const amano = pannello({ incorniciabile: false, genere: 'xfo-deny', motivo: 'X-Frame-Options: DENY', via: 'vivo' });
  await amano.apri('http://192.168.1.1/', null, { scrittaAMano: true });
  assert.deepEqual(amano.conti.pilotato, ['http://192.168.1.1/'], 'scritto a mano nella barra: come prima');
  assert.ok(amano.conti.rotte[0].endsWith('&locale=1'));

  const cornice = pannello({ incorniciabile: false, genere: 'xfo-deny', via: 'cornice' });
  await cornice.apri('https://esempio.org/');
  assert.deepEqual(cornice.conti.pilotato, [], 'via «cornice» dal server: mai il pilotato (come prima)');
});

test('SEGNO-EREDITÀ (prova (a)): un collegamento allo STESSO indirizzo di una scheda scritta a mano non eredita il segno', async () => {
  const { apri, state, conti } = pannello((voce) => (voce.scrittaAMano
    ? { incorniciabile: false, genere: 'xfo-deny', motivo: 'X-Frame-Options: DENY', via: 'vivo' }
    : rifiuto('vivo')(voce)));
  await apri('http://192.168.1.1/', null, { scrittaAMano: true }); // la persona lo scrive nella barra
  const voce = state.realSession.browserVive[0];
  assert.equal(voce.scrittaAMano, true);
  assert.equal(conti.pilotato.length, 1);
  await apri(voce.url, voce.id); // «rileggi» la stessa scheda: eredita
  assert.equal(voce.scrittaAMano, true, 'la stessa scheda per id eredita il segno');
  assert.ok(conti.rotte[1].endsWith('&locale=1'));
  await apri('http://192.168.1.1/'); // poi il modello scrive lo stesso indirizzo in chat e la persona lo clicca
  assert.equal(state.realSession.browserVive.length, 1, 'stesso indirizzo, stessa scheda');
  assert.equal(voce.scrittaAMano, false, 'il collegamento della chat riscrive il segno a «no»');
  assert.ok(!conti.rotte[2].includes('locale=1'), 'la sonda parte senza il segno');
  assert.equal(conti.pilotato.length, 2, 'e il pilotato non si riapre');
});

test('LETTURA-INTERNA (difesa in profondità): anche se la sonda dicesse «incorniciabile», una lettura interna non va in cornice né chiede la sonda', () => {
  const crea = () => {
    const conti = { chiesta: [], modi: {} };
    const dipendenze = {
      corniceAmmessa: browser.corniceAmmessa,
      modoDi: (id) => conti.modi[id] ?? 'pagina',
      impostaModo: (id, modo) => { conti.modi[id] = modo; },
      azioni: { chiediCornice: (s) => conti.chiesta.push(s.url) },
      stato: { modiChiesti: {} },
      frasePerGenere: browser.frasePerGenere,
      t: (k) => k,
    };
    const nomi = Object.keys(dipendenze);
    // eslint-disable-next-line no-new-func
    const fn = new Function(...nomi, `${CORNICE_LETTURA}\nreturn corniceDellaLettura;`)(...nomi.map((n) => dipendenze[n]));
    return { fn, conti };
  };
  for (const incorniciabile of [undefined, true]) {
    const { fn, conti } = crea();
    assert.equal(fn({ id: 'lettura-1', url: 'http://192.168.1.1/', incorniciabile }), '');
    assert.deepEqual(conti.chiesta, [], `incorniciabile ${incorniciabile}: nessuna sonda per una lettura interna`);
    assert.equal(conti.modi['lettura-1'], 'testo', `incorniciabile ${incorniciabile}: la scheda passa al testo, non alla cornice`);
  }
  const { fn, conti } = crea();
  fn({ id: 'lettura-2', url: 'https://esempio.org/' });
  assert.deepEqual(conti.chiesta, ['https://esempio.org/'], 'al contrario: una lettura pubblica chiede la sonda');
  assert.equal(conti.modi['lettura-2'], undefined);
});

test('PILOTATO-AMMESSO: la regola pura', () => {
  const p = browser.pilotatoAmmesso;
  const viva = (url, scrittaAMano) => ({ id: 'viva-1', tipo: 'viva', origine: 'tu', url, scrittaAMano });
  assert.equal(p(viva('http://192.168.1.1/'), { via: 'vivo', genere: 'indirizzo' }), false);
  assert.equal(p(viva('https://interno.esempio.org/'), { via: 'vivo', genere: 'indirizzo' }), false, 'un nome rifiutato dal server');
  assert.equal(p(viva('http://192.168.1.1/'), { via: 'vivo', genere: 'xfo-deny' }), false, 'un letterale interno senza rifiuto');
  assert.equal(p(viva('http://192.168.1.1/', 'si'), { via: 'vivo', genere: 'indirizzo' }), false, 'solo true è il segno');
  assert.equal(p(viva('http://192.168.1.1/', true), { via: 'vivo', genere: 'xfo-deny' }), true);
  assert.equal(p(viva('https://esempio.org/'), { via: 'vivo', genere: 'xfo-deny' }), true);
  assert.equal(p(viva('https://esempio.org/'), { via: 'cornice', genere: 'xfo-deny' }), false);
  assert.equal(p(viva('http://192.168.1.1/', true), { via: 'cornice' }), false);
  assert.equal(p(viva('https://esempio.org/'), null), true, 'un server senza `via` (vecchio): come prima');
  assert.equal(p(null, { via: 'vivo' }), false);
});
