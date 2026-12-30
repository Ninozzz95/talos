/*
 * 0.2.10 — i RISULTATI degli attrezzi si mostrano coperti sul PC, come sul telefono (732661400): la chat (esito, flussi,
 * uscita viva, naviga, riassunto del sotto-agente), il Terminale dell'agente (comando, uscita, uscita viva) e la pagina
 * dei Processi. Segreti solo finti. «Scarica», l'esportazione e la copia della trascrizione restano il testo vero, apposta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { schedeAgenteDagliEventi, testoSchedaAgente } from '../../src/components/terminale-agente.js';
import { mascheraDelRisultato, trattieniVivo, codaVivaCoperta, codaCoperta, righeCoperte, esitoCoperto } from '../../src/condivisi/risultato-per-lo-schermo.mjs';

const TOKEN = `ghp_${'A1b2C3d4E5'.repeat(3)}abcdef`; // finto
const PEM = ['-----BEGIN RSA ' + 'PRIVATE KEY-----', ...Array.from({ length: 6 }, (_, i) => `MIIEowIBAAKCAQEA${String(i).repeat(48)}`), '-----END RSA PRIVATE KEY-----'].join('\n');
const avvio = (id) => ({ type: 'ToolCallStart', toolCallId: id, toolCallName: 'shell', giro: 1 });
const argomenti = (id, comando) => ({ type: 'ToolCallArgs', toolCallId: id, delta: JSON.stringify({ comando }) });
const pezzo = (id, delta) => ({ type: 'ToolCallOutput', toolCallId: id, delta });
const shell = mascheraDelRisultato('shell', null);

/** I punti della chat del PC: ognuno chiama la copertura (la logica sta nel modulo). Esportata per i mutanti. */
export function chiamateDellaChat(app) {
  return {
    esito: /const testoEsito = esitoCoperto\(evento\.content, mascheraDellAttrezzo\(info, NOMI_UMANI_ATTREZZI\), 4000\)/u.test(app),
    viva: /info\.uscitaVivaTesto = trattieniVivo\(info\.uscitaVivaTesto \+ evento\.delta, RIGHE_USCITA_VIVA\)/u.test(app)
      && /info\.uscitaViva\.textContent = codaVivaCoperta\(info\.uscitaVivaTesto, RIGHE_USCITA_VIVA, mascheraDellAttrezzo\(info, NOMI_UMANI_ATTREZZI\)\)/u.test(app)
      && !/info\.uscitaViva\.textContent = info\.uscitaVivaTesto/u.test(app),
    flussi: /const vista = righeCoperte\(testo, RIGHE_ESITO_IN_CHAT, mascheraDellAttrezzo\(info, NOMI_UMANI_ATTREZZI\)\)/u.test(app)
      && /textElement\('code', '', vista\.testo\)/u.test(app),
    naviga: /appendBrowserEntry\(url, mascheraDellAttrezzo\(info, NOMI_UMANI_ATTREZZI\)\(String\(evento\.content\)\)\)/u.test(app),
    sottoAgente: /esito: tronca\(esitoCoperto\(testoEsito, mascheraDellAttrezzo\(\{ nome \}, NOMI_UMANI_ATTREZZI\), 100\), 100\)/u.test(app),
    /* il Terminale dell agente tiene il vivo con il tetto di `trattieniVivo` (senza la prima parola spezzata), mai con un `.slice` nudo */
    terminale: /voce\.vivo = trattieniVivo\(voce\.vivo \+ evento\.delta, Infinity, \{ caratteri: USCITA_AGENTE_MAX_CARATTERI \}\)/u.test(app)
      && !/voce\.vivo = \(voce\.vivo \+ evento\.delta\)\.slice/u.test(app),
  };
}

test('la chat del PC chiama la copertura in ogni punto (app.js: solo le chiamate)', () => {
  const punti = chiamateDellaChat(readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8'));
  for (const [punto, c] of Object.entries(punti)) assert.equal(c, true, punto);
});

test('uscita viva: un segreto spezzato fra due pezzi si copre sul testo accumulato', () => {
  for (let taglio = 1; taglio < TOKEN.length; taglio += 1) {
    let grezzo = '';
    for (const delta of [`riga 1\nexport GITHUB_TOKEN=${TOKEN.slice(0, taglio)}`, `${TOKEN.slice(taglio)}\nfatto\n`]) grezzo = trattieniVivo(grezzo + delta, 40);
    const visto = codaVivaCoperta(grezzo, 40, shell);
    assert.ok(!visto.includes(TOKEN.slice(0, 12)) && !visto.includes(TOKEN.slice(-12)), String(taglio));
  }
});

test('uscita viva lunga: il titolo di un PEM aperto resta nel grezzo, il corpo non esce; senza segreti la coda è quella di prima', () => {
  let grezzo = trattieniVivo(`${PEM.split('\n').slice(0, 3).join('\n')}\n`, 40);
  for (let i = 0; i < 400; i += 1) grezzo = trattieniVivo(`${grezzo}MIIEowIBAAKCAQEA${String(i % 10).repeat(48)}\n`, 40);
  const visto = codaVivaCoperta(grezzo, 40, shell);
  assert.ok(!visto.includes('MIIEowIBAAKCAQEA'), visto.slice(0, 200));
  const onesto = Array.from({ length: 300 }, (_, i) => `riga ${i}`).join('\n');
  assert.equal(codaVivaCoperta(trattieniVivo(onesto, 40), 40, shell), onesto.split('\n').slice(-40).join('\n'));
});

test('Terminale dell\'agente: comando, uscita viva a pezzi e uscita finale coperti', () => {
  const eventi = [avvio('a'), argomenti('a', `export GITHUB_TOKEN=${TOKEN}; npm test`), pezzo('a', `GITHUB_TOKEN=${TOKEN.slice(0, 9)}`), pezzo('a', `${TOKEN.slice(9)} ok\n`)];
  const [scheda] = schedeAgenteDagliEventi(eventi, { adesso: 1 });
  assert.ok(!scheda.comandi[0].vivo.includes(TOKEN.slice(9)), scheda.comandi[0].vivo);
  const testo = testoSchedaAgente(scheda);
  assert.ok(!testo.includes(TOKEN.slice(0, 12)) && !testo.includes(TOKEN.slice(9)), testo);
  // Il token nudo scavalca la testa di 2000 caratteri: tagliare prima di coprire ne lascerebbe l'inizio.
  const finito = { comandi: [{ ...scheda.comandi[0], comando: `export GITHUB_TOKEN=${TOKEN}; npm test`, vivo: '', testo: `exit 0\n${' x'.repeat(992)} ${TOKEN}\n${'a '.repeat(40_000)}\nGITHUB_TOKEN=${TOKEN}\n${PEM}\nfine`, stato: 'riuscito' }] };
  const vista = testoSchedaAgente(finito);
  assert.ok(vista.includes(' x x x') && vista.includes('fine'), 'testa e coda si vedono');
  for (const s of [TOKEN.slice(0, 12), 'MIIEowIBAAKCAQEA']) assert.ok(!vista.includes(s), s);
});

test('Processi: la pagina si mostra coperta; i bordi del taglio non lasciano la testa di un segreto', () => {
  const pagina = readFileSync(new URL('../../src/components/process-output.js', import.meta.url), 'utf8');
  assert.match(pagina, /code\.textContent = p\.text === null \? tr\('processi\.output\.pageBinary'\) : VISTA_USCITA\(p\.text\)/u);
  for (let n = 3990; n < 4040; n += 1) {
    const t = `${'b '.repeat(Math.floor((n - 20) / 2))} GITHUB_TOKEN=${TOKEN} coda`;
    assert.ok(!esitoCoperto(t, shell, 4000).includes(TOKEN.slice(0, 12)), String(n));
    assert.ok(!codaCoperta(`testa GITHUB_TOKEN=${TOKEN} ${'c '.repeat(Math.floor((n - 60) / 2))}`, 4000, shell).includes(TOKEN.slice(-12)), String(n));
  }
  const righe = righeCoperte(`${Array.from({ length: 199 }, (_, i) => `r${i}`).join('\n')}\n${PEM}\nfine`, 200, shell);
  assert.ok(!righe.testo.includes('MIIEowIBAAKCAQEA') && righe.totale === 208 && righe.nascoste === 8, JSON.stringify(righe).slice(-160));
});
