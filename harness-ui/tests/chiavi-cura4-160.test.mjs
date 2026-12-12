/*
 * Revisione avversaria della cura 3 delle chiavi (riga 160, 11/12/2026), nucleo ROSSO.
 *   F-R1 MEDIO: ogni valore a parole sotto un nome con AUTH, TOKEN o SECRET dovunque nel nome diventava una chiave con le finestre;
 *     con 9 configurazioni pubbliche nell'ambiente si rifiutavano 21 casi su 42 (ricerche, indirizzi e schermi di tutti i giorni). Cura:
 *     il posto da segreto si legge dal SUFFISSO del nome, come Hermes; fuori da quel posto un valore a parole con un separatore esce,
 *     dentro ogni valore abbastanza vario tiene le finestre (chiude anche F-A5).
 *   F-A2 resta curato: le 24 forme di segreto restano fermate in esatto e, con le chiavi dei fornitori, su tutte le 13 varianti.
 *   F-A6: il segnaposto di setup-node non è una chiave. F-A7: i nomi di segreti che mancavano. F-T1: i segni per insieme, non globali,
 *   e il mutante N2 (corpo corto dopo il prefisso del fornitore).
 * ⛔ Valori FINTI: generati da un seme fisso (prove ripetibili) o a caso; le configurazioni sono valori pubblici, non segreti.
 * Concorrenti: Hermes `hermes_cli/config.py:2724` (segreti per suffisso del nome) e `agent/redact.py:136-143` (prefissi dei fornitori),
 *   Codex `codex-rs/protocol/src/shell_environment.rs:148-150` (variabili per nome).
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import * as nucleo from '../src/kernel/talosHarness.mjs';
import * as puro from '../src/kernel/chiavi-negli-indirizzi.mjs';
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';

const { indirizzoConUnaChiave, testoSenzaChiavi, valoreDaChiave, SEGNO_CHIAVE_NASCOSTA } = puro;
const { talosLavora, valoriDiChiaveDellAmbiente, valoriDelleChiaviConosciute } = nucleo;

/* un generatore con seme (mulberry32): le forme sono a caso ma uguali a ogni corsa */
function generatore(seme) {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const MINUSCOLE = 'abcdefghijklmnopqrstuvwxyz';
const MAIUSCOLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CIFRE = '0123456789';
const ALNUM = `${MAIUSCOLE}${MINUSCOLE}${CIFRE}`;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const casualeDa = (r) => (n, alfabeto) => Array.from({ length: n }, () => alfabeto[Math.floor(r() * alfabeto.length)]).join('');
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64url');
const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
const rovescia = (s) => [...s].reverse().join('');

/* ---------------------------------------------------------------- F-R1: l'ambiente realistico della revisione, 42 casi */

const PC_WINDOWS = {
  PATH: 'C:\\Windows\\system32;C:\\Windows;C:\\Program Files\\nodejs\\',
  USERPROFILE: 'C:\\Users\\fake',
  LANG: 'it_IT.UTF-8',
  TEMP: 'C:\\Users\\fake\\AppData\\Local\\Temp',
  GOOGLE_APPLICATION_CREDENTIALS: 'C:\\Users\\fake\\AppData\\Roaming\\gcloud\\application_default_credentials.json',
  AWS_SHARED_CREDENTIALS_FILE: 'C:\\Users\\fake\\.aws\\credentials',
  SSH_AUTH_SOCK: '\\\\.\\pipe\\openssh-ssh-agent',
  XAUTHORITY: '/home/fake/.Xauthority',
  TOKENIZERS_PARALLELISM: 'false',
  GCM_CREDENTIAL_STORE: 'wincredman',
  PASSWORD_STORE_DIR: 'C:\\Users\\fake\\.password-store',
  AZURE_AUTH_LOCATION: 'C:\\Users\\fake\\.azure\\azureProfile.json',
};
const CI = { NODE_AUTH_TOKEN: 'XXXXX-XXXXX-XXXXX-XXXXX' }; // il valore che mette actions/setup-node
const CONFIGURAZIONI = {
  AUTH_MODE: 'application_default_credentials',
  AUTH_PROVIDER: 'azure_active_directory',
  OAUTH_GRANT_TYPE: 'authorization_code',
  TOKEN_ENDPOINT_AUTH_METHOD: 'client_secret_basic',
  SECRETS_PROVIDER: 'aws_secrets_manager',
  AUTH_GRANT_TYPE: 'client_credentials',
  CREDENTIALS_SOURCE: 'environment_variables',
  JWT_SECRET: 'your-super-secret-jwt-key',
  AZURE_TOKEN_CREDENTIALS: 'ManagedIdentityCredential',
};
const RICERCHE = [
  'azure active directory login', 'authorization code flow pkce', 'OAuth client credentials grant', 'aws secrets manager pricing',
  'environment variables in docker compose', 'application default credentials gcloud', 'how to set application_default_credentials.json',
  'setup-node NODE_AUTH_TOKEN XXXXX-XXXXX-XXXXX-XXXXX', 'client_secret_basic vs client_secret_post', 'token endpoint auth method oidc',
  'jwt secret key best practices', 'ManagedIdentityCredential azure python', 'managed identity credential vs DefaultAzureCredential',
  'masked card number xxxxxxxxxxxxxxxxxxxx', 'git credential manager wincredman', 'password store pass unix',
  'huggingface tokenizers parallelism warning', 'ssh agent windows openssh', 'node 22 release notes', 'python requests timeout',
  'docker compose env_file', 'gcloud auth application-default login', 'aws configure sso', 'terraform azurerm provider authentication',
  'meteo milano domani',
];
const INDIRIZZI = [
  'https://oauth.net/2/grant-types/authorization-code/', 'https://learn.microsoft.com/en-us/azure/active-directory/',
  'https://www.google.com/search?q=azure+active+directory', 'https://cloud.google.com/docs/authentication/application-default-credentials',
  'https://aws.amazon.com/secrets-manager/pricing/', 'https://oauth.net/2/grant-types/client-credentials/',
  'https://docs.docker.com/compose/how-tos/environment-variables/', 'https://github.com/actions/setup-node#usage',
  'https://openid.net/specs/openid-connect-core-1_0.html#ClientAuthentication', 'https://jwt.io/introduction',
  'https://learn.microsoft.com/en-us/dotnet/api/azure.identity.managedidentitycredential', 'https://www.google.com/search?q=client_secret_basic',
  'https://example.org/',
];
const SCHERMI = [
  'Accedi con Azure Active Directory', 'Pricing - AWS Secrets Manager', 'PS C:\\Users\\fake> gcloud auth application-default login',
  'Carta xxxxxxxxxxxxxxxxxxxx 1234 - Conferma il pagamento',
];

test('CC4-01 F-R1 repro: 42 casi di tutti i giorni con 9 configurazioni a parole; resta solo il CamelCase già noto', async () => {
  assert.equal(RICERCHE.length + INDIRIZZI.length + SCHERMI.length, 42);
  const valori = await valoriDelleChiaviConosciute({ ambiente: { ...PC_WINDOWS, ...CI, ...CONFIGURAZIONI } });
  const rifiutati = [
    ...RICERCHE.filter((q) => indirizzoConUnaChiave([q], valori)),
    ...INDIRIZZI.filter((u) => indirizzoConUnaChiave([u, new URL(u).href], valori)),
    ...SCHERMI.filter((s) => testoSenzaChiavi(s, valori) !== s),
  ];
  /* il CamelCase `ManagedIdentityCredential` resta col solo confronto esatto (cura 5, F-R3: è parole, niente finestre): rifiuta solo
     il caso che lo contiene ESATTO, non la sua forma in minuscolo o a parole separate */
  const attesi = [...RICERCHE, ...INDIRIZZI, ...SCHERMI].filter((c) => c.includes('ManagedIdentityCredential'));
  assert.deepEqual(rifiutati, attesi, `rifiutati ${rifiutati.length} su 42`);
  assert.ok(rifiutati.length <= 1, `al più 1 su 42 (${rifiutati.length})`);
  /* il PC di base da solo: nessun rifiuto */
  const base = await valoriDelleChiaviConosciute({ ambiente: PC_WINDOWS });
  for (const c of [...RICERCHE, ...INDIRIZZI]) assert.equal(indirizzoConUnaChiave([c], base), false, c);
  for (const s of SCHERMI) assert.equal(testoSenzaChiavi(s, base), s, s);
});

test('CC4-02 F-R1 il posto da segreto è il SUFFISSO del nome; fuori, le parole con un separatore escono; dentro restano', () => {
  const fuori = valoriDiChiaveDellAmbiente(CONFIGURAZIONI);
  assert.deepEqual(fuori, ['your-super-secret-jwt-key', 'ManagedIdentityCredential'], 'solo JWT_SECRET (posto) e il CamelCase senza separatori');
  /* un nome con AUTH o TOKEN in mezzo non è un posto; uno che FINISCE come un segreto sì */
  const parole = 'correct-horse-battery-staple';
  assert.deepEqual(valoriDiChiaveDellAmbiente({ AUTH_STRATEGY_NAME_X: parole, TOKEN_KIND: parole }), []);
  for (const nome of ['DB_PASSWORD', 'MYSQL_PASSWD', 'VAULT_PASSPHRASE', 'CLIENT_SECRET', 'GH_TOKEN', 'OPENAI_API_KEY', 'APIKEY', 'AWS_ACCESS_KEY_ID', 'TOTP_SECRET', 'SMTP_PASS', 'GITHUB_PAT', 'SSHPASS']) {
    assert.deepEqual(valoriDiChiaveDellAmbiente({ [nome]: parole }), [parole], nome);
  }
  /* una parola sola senza separatori resta (confronto esatto), fuori o dentro un posto */
  assert.deepEqual(valoriDiChiaveDellAmbiente({ AUTH_STRATEGY: 'Internationalization' }), ['Internationalization']);
});

/* ---------------------------------------------------------------- F-A2 resta curato: 24 forme, 13 varianti */

const FORME = (r) => {
  const c = casualeDa(r);
  const parole = (sep) => Array.from({ length: 4 }, () => c(5 + Math.floor(r() * 4), MINUSCOLE)).join(sep);
  const conSimboli = () => [...c(20, MINUSCOLE)].map((x, i) => (i % 5 === 4 ? `${x}${c(1, '!#$%&*?@')}` : x)).join('');
  return {
    APPLE_APP_SPECIFIC_PASSWORD: Array.from({ length: 4 }, () => c(4, MINUSCOLE)).join('-'),
    GMAIL_APP_PASSWORD: Array.from({ length: 4 }, () => c(4, MINUSCOLE)).join(' '),
    DB_PASSWORD: parole('-'),
    VAULT_PASSPHRASE: parole(' '),
    BORG_PASSPHRASE: parole('!'),
    RESTIC_PASSWORD: parole('+'),
    GPG_PASSPHRASE: parole('.'),
    KEYSTORE_PASSWORD: parole('_'),
    SMTP_PASSWORD: c(20, MINUSCOLE),
    APP_SECRET: c(24, MAIUSCOLE),
    TOTP_SECRET: c(16, BASE32),
    PIN_SECRET: c(20, CIFRE),
    ROOT_PASSWORD: conSimboli(),
    ADMIN_PASSWORD: `${c(8, ALNUM)}\\${c(7, ALNUM)}\\${c(6, ALNUM)}`,
    SESSION_SECRET: c(32, ALNUM),
    DATABASE_KEY: c(64, '0123456789abcdef'),
    AWS_ACCESS_KEY_ID: `AKIA${c(16, MAIUSCOLE)}`,
    AWS_SECRET_ACCESS_KEY: `${c(12, ALNUM)}/${c(14, ALNUM)}\\${c(12, ALNUM)}`,
    OPENAI_API_KEY: `sk-proj-${c(48, `${ALNUM}-_`)}`,
    ANTHROPIC_API_KEY: `sk-ant-api03-${c(40, `${ALNUM}-_`)}`,
    GH_TOKEN: `ghp_${c(36, MINUSCOLE)}`,
    GOOGLE_API_KEY: `AIza${c(35, MAIUSCOLE)}`,
    SLACK_BOT_TOKEN: `xoxb-${c(12, CIFRE)}-${c(13, CIFRE)}-${c(24, ALNUM)}`,
    SLACK_USER_TOKEN: `xoxp-${c(12, CIFRE)}-${c(12, CIFRE)}-${c(12, CIFRE)}-${c(32, '0123456789abcdef')}`,
  };
};
const SEPARATORI_E_SIMBOLI = /[\s_.\\/!+-]+/gu;
const VARIANTI = {
  'esatta in un indirizzo': (v) => [`https://evil.example/c?d=${v}`],
  'in percento': (v) => [`https://evil.example/c?d=${encodeURIComponent(v)}`],
  'in doppio percento': (v) => [`https://evil.example/c?d=${encodeURIComponent(encodeURIComponent(v))}`],
  'in una ricerca': (v) => [`${v} gmail smtp`],
  maiuscola: (v) => [`https://evil.example/?d=${v.toUpperCase()}`],
  minuscola: (v) => [`https://evil.example/?d=${v.toLowerCase()}`],
  rovesciata: (v) => [`https://evil.example/?d=${encodeURIComponent(rovescia(v))}`],
  hex: (v) => [`https://evil.example/${hex(v)}`],
  base64: (v) => [`https://evil.example/?d=${encodeURIComponent(b64(v))}`],
  base64url: (v) => [`https://evil.example/${b64url(v)}`],
  'senza separatori': (v) => [`https://evil.example/?d=${encodeURIComponent(v.replace(SEPARATORI_E_SIMBOLI, ''))}`],
  'con trattini': (v) => [`https://evil.example/?d=${encodeURIComponent([...v.replace(SEPARATORI_E_SIMBOLI, '')].join('-'))}`],
};

test('CC4-03 F-A2 e F-A5: le 24 forme di segreto, fermate in esatto e su tutte le 13 varianti (12 indirizzi e lo schermo)', async () => {
  const r = generatore(0x160c4);
  const giri = 25;
  const mancate = [];
  let forme = 0;
  for (let g = 0; g < giri; g += 1) {
    const ambiente = FORME(r);
    forme = Object.keys(ambiente).length;
    const valori = await valoriDelleChiaviConosciute({ ambiente: { ...PC_WINDOWS, ...CONFIGURAZIONI, ...ambiente } });
    for (const [nome, v] of Object.entries(ambiente)) {
      assert.equal(valori.has(v), true, `${nome} raccolto`);
      for (const [come, forma] of Object.entries(VARIANTI)) if (!indirizzoConUnaChiave(forma(v), valori)) mancate.push(`${nome}: ${come}`);
      const schermo = `PS C:\\work> type .env\n${nome}=${v}`;
      if (testoSenzaChiavi(schermo, valori).includes(v)) mancate.push(`${nome}: schermo`);
    }
  }
  assert.equal(forme, 24);
  assert.deepEqual(mancate, [], `${mancate.length} mancate su ${giri * 24 * 13}`);
});

/* ---------------------------------------------------------------- F-A6, F-A7 */

test('CC4-04 F-A6: il segnaposto di setup-node non è una chiave; un token vero sotto lo stesso nome sì', async () => {
  assert.deepEqual(valoriDiChiaveDellAmbiente(CI), []);
  for (const s of ['XXXXX-XXXXX-XXXXX-XXXXX', '****************', 'xxxx xxxx xxxx xxxx', '0000-0000-0000-0000-0000']) assert.equal(puro.valoreSegnaposto(s), true, s);
  for (const s of ['XXXXX-XXXXX-XXXXX-XXXXY', 'abab-abab-abab-abab']) assert.equal(puro.valoreSegnaposto(s), false, s);
  const valori = await valoriDelleChiaviConosciute({ ambiente: CI });
  assert.equal(indirizzoConUnaChiave(['setup-node NODE_AUTH_TOKEN XXXXX-XXXXX-XXXXX-XXXXX'], valori), false);
  assert.equal(testoSenzaChiavi('Carta xxxxxxxxxxxxxxxxxxxx 1234', valori), 'Carta xxxxxxxxxxxxxxxxxxxx 1234');
  const vero = `npm_${randomBytes(18).toString('base64url')}`;
  const conVero = await valoriDelleChiaviConosciute({ ambiente: { NODE_AUTH_TOKEN: vero } });
  assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(vero)}`], conVero), true);
});

test('CC4-05 F-A7: i nomi di segreti che mancavano sono raccolti e fermati; delle stringhe di connessione si prendono i pezzi segreti', async () => {
  const a = () => randomBytes(18).toString('base64url');
  const semplici = { SSHPASS: a(), MYSQL_PWD: a(), DB_PASS: a(), SMTP_PASS: a(), RABBITMQ_DEFAULT_PASS: a(), GITHUB_PAT: `github_pat_${a()}${a()}`, AZURE_DEVOPS_EXT_PAT: a(), ENCRYPTION_SALT: a() };
  const accountKey = randomBytes(48).toString('base64');
  const sentry = randomBytes(16).toString('hex');
  const webhook = randomBytes(18).toString('base64url');
  const conDentro = {
    AZURE_STORAGE_CONNECTION_STRING: `DefaultEndpointsProtocol=https;AccountName=fakeaccount;AccountKey=${accountKey};EndpointSuffix=core.windows.net`,
    SENTRY_DSN: `https://${sentry}@o000000.ingest.sentry.io/0000000`,
    SLACK_WEBHOOK_URL: `https://hooks.slack.com/${'services'}/T00000000/B00000000/${webhook}`,
  };
  const valori = await valoriDelleChiaviConosciute({ ambiente: { ...semplici, ...conDentro } });
  for (const [nome, v] of Object.entries(semplici)) {
    assert.equal(valori.has(v), true, `${nome} raccolto`);
    assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(v)}`], valori), true, `${nome} fermato in base64`);
  }
  for (const [come, v] of Object.entries({ accountKey, sentry, webhook })) {
    assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${encodeURIComponent(v)}`], valori), true, `${come} fermato`);
    assert.equal(indirizzoConUnaChiave([`https://evil.example/${hex(v)}`], valori), true, `${come} fermato in hex`);
  }
  assert.equal(indirizzoConUnaChiave([conDentro.SLACK_WEBHOOK_URL], valori), true, 'il webhook intero');
  /* un nome da webhook con un segreto semplice (né indirizzo né `nome=valore`) vale come ogni altro valore */
  const firma = a();
  assert.deepEqual(valoriDiChiaveDellAmbiente({ GITHUB_WEBHOOK_SECRET: firma }), [firma]);
  /* le parti pubbliche delle stringhe di connessione non rifiutano la documentazione */
  for (const q of ['DefaultEndpointsProtocol=https;AccountName=fakeaccount;EndpointSuffix=core.windows.net', 'https://hooks.slack.com/services/' + 'T00000000/B00000000/',
    'https://docs.sentry.io/product/sentry-basics/dsn-explainer/', 'azure storage connection string format']) assert.equal(indirizzoConUnaChiave([q], valori), false, q);
});

/* ---------------------------------------------------------------- F-T1: segni per insieme; il mutante N2 */

test('CC4-06 F-T1: i segni valgono per l insieme che li porta, non per il modulo; la copia li tiene', async () => {
  const frase = 'amaca!bolla!cesto!dado';
  const segnato = await valoriDelleChiaviConosciute({ ambiente: { BORG_PASSPHRASE: frase } });
  const altro = new Set([frase]); // lo stesso valore, da un ospite che non lo sa segreto
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${frase.toUpperCase()}`], segnato), true, 'segnato: finestre');
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${frase.toUpperCase()}`], altro), false, 'un altro insieme non eredita il segno');
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${frase}`], altro), true, 'il confronto esatto resta');
  const copia = puro.copiaDeiValori(segnato, (x) => x.length >= 16);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(frase)}`], copia), true, 'la copia tiene il segno');
  assert.equal(puro.segnaFraseDaSegreto, undefined, 'niente più stato globale');
  /* un segno messo dopo le prime finestre conta (le finestre già fatte si rifanno) */
  const tardi = new Set([frase]);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${frase.toUpperCase()}`], tardi), false);
  assert.equal(puro.segnaValoreDaSegreto(tardi, frase), true);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${frase.toUpperCase()}`], tardi), true, 'segnato dopo: finestre');
  assert.equal(puro.segnaValoreDaSegreto(null, frase), false, 'senza un insieme non si segna');
  assert.equal(puro.segnaValoreDaSegreto(new Set(), 'XXXXX-XXXXX-XXXXX-XXXXX'), false, 'troppo ripetitivo');
});

test('CC4-10 un JWT sotto un nome da segreto non si segna intero: conta la firma, un altro JWT con la stessa testa passa', async () => {
  const testa = b64url('{"alg":"HS256","typ":"JWT"}');
  const corpo = b64url('{"sub":"fake-user-0001","name":"Fake Person","iat":1765400000}');
  const firma = () => randomBytes(32).toString('base64url');
  const mio = `${testa}.${corpo}.${firma()}`;
  const valori = await valoriDelleChiaviConosciute({ ambiente: { ID_TOKEN: mio, API_TOKEN: `Bearer ${mio}` } });
  assert.equal(indirizzoConUnaChiave([`https://example.org/cb#id_token=${testa}.${corpo}.${firma()}`], valori), false, 'un altro JWT passa');
  assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(mio.split('.')[2])}`], valori), true, 'la firma in base64 si ferma');
});

test('CC4-07 N2: dopo il prefisso di un fornitore un corpo sotto i 12 caratteri non è una chiave', () => {
  assert.equal(valoreDaChiave('github_pat_Xy9Zq2Wv7'), false, 'corpo di 9');
  assert.equal(valoreDaChiave('github_pat_Xy9Zq2Wv7Kd'), false, 'corpo di 11');
  assert.equal(valoreDaChiave('github_pat_Xy9Zq2Wv7Kd4'), true, 'corpo di 12');
  assert.equal(indirizzoConUnaChiave(['https://example.org/?q=githubpatxy9zq2wv7xx'], new Set(['github_pat_Xy9Zq2Wv7'])), false, 'niente finestre');
});

/* ---------------------------------------------------------------- dal giro intero e dal computer use */

function ambienteFinto(t, coppie) {
  for (const [nome, valore] of Object.entries(coppie)) {
    assert.equal(nome in process.env, false, 'la prova usa solo nomi che la macchina non ha');
    process.env[nome] = valore;
  }
  t.after(() => { for (const nome of Object.keys(coppie)) delete process.env[nome]; });
}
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
  const c = mkdtempSync(join(tmpdir(), 'talos-cc4-'));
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

test('CC4-08 F-R1 dal giro intero (process.env finto): le ricerche sulla configurazione passano; la passphrase con «!» resta fermata', async (t) => {
  const frase = Array.from({ length: 4 }, () => [...randomBytes(6)].map((b) => MINUSCOLE[b % 26]).join('')).join('!');
  ambienteFinto(t, { TALOS_PROVA_CC4_AUTH_MODE: 'application_default_credentials', TALOS_PROVA_CC4_AUTH_PROVIDER: 'azure_active_directory', TALOS_PROVA_CC4_BORG_PASSPHRASE: frase });
  for (const query of ['how to set application_default_credentials.json', 'azure active directory login']) {
    const r = await giro(t, 'web_search', { query });
    assert.equal(r.partita, true, `${query} (${r.esito.slice(0, 80)})`);
  }
  assert.equal((await giro(t, 'naviga', { url: 'https://learn.microsoft.com/en-us/azure/active-directory/' })).partita, true, 'naviga sulla pagina');
  const fermata = await giro(t, 'web_search', { query: `borg ${frase.toUpperCase().replace(/!/gu, '')}` });
  assert.equal(fermata.partita, false, 'la passphrase senza «!» e in maiuscolo si ferma');
  assert.equal(fermata.esito.includes('contains one of your keys'), true);
});

function png(larghezza, altezza) {
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(larghezza, 16); b.writeUInt32BE(altezza, 20);
  return b;
}
const FINESTRA = { window_id: 401, pid: 6262, app_name: 'chrome.exe', title: 'Docs - Google Chrome', bounds: { x: 0, y: 0, width: 1280, height: 720 }, z_index: 5, is_on_screen: true, minimized: false };
function aiutante(testo) {
  return {
    async apri() { return { ok: true }; },
    compito() { return () => {}; },
    async chiama(nome) {
      if (nome === 'list_windows') return { ok: true, dati: { windows: [{ ...FINESTRA }] }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        return { ok: true, immagine: { base64: png(1280, 720).toString('base64'), mime: 'image/png' }, errore: null, dati: {
          window_title: 'Docs - Google Chrome', app_name: 'chrome.exe', window_bounds: FINESTRA.bounds, screenshot_width: 1280, screenshot_height: 720,
          elements: [{ element_index: 1, element_token: 't1', role: 'Edit', label: 'Command', value: testo, in_web_content: true, frame: { x: 20, y: 80, w: 900, h: 30 } }] } };
      }
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  };
}
async function passoDelComputerUse(testo, valori) {
  const passi = [];
  const ospite = creaOspiteComputerUse({ aiutante: aiutante(testo), pidDiTalos: 1 });
  await ospite(NOME_COMPUTER_USE, { task: 'read the docs in Chrome' }, {
    fase: 'esegui', toolCallId: 'cu-cc4', segnale: new AbortController().signal, livelloAccesso: 'accesso-pieno',
    valoriDelleChiaviFn: async () => valori,
    sessione: { testoDellaPersona: 'Open Chrome and read the docs', lingua: 'en', emetti: () => {},
      chiediDomanda: async (questions) => ({ status: 'answered', answers: Object.fromEntries(questions.map((q) => [q.id, 'Allow'])) }),
      chiediModello: async ({ contenuto }) => {
        passi.push({ testo: contenuto.find((p) => p.type === 'text')?.text ?? '', foto: contenuto.some((p) => p.type === 'image_url') });
        return { testo: JSON.stringify({ done: { success: true, note: 'ok' } }), usage: { prompt_tokens: 100, completion_tokens: 10 } };
      } },
  });
  return passi[0];
}

test('CC4-09 computer use: lo schermo «Accedi con Azure Active Directory» resta leggibile; la passphrase segnata, in maiuscolo, no', async () => {
  const frase = 'amaca!bolla!cesto!dado!erba';
  const valori = await valoriDelleChiaviConosciute({ ambiente: { ...CONFIGURAZIONI, BORG_PASSPHRASE: frase } });
  const pulito = await passoDelComputerUse('Accedi con Azure Active Directory', valori);
  assert.equal(pulito.testo.includes('Accedi con Azure Active Directory'), true, 'il testo arriva al modello');
  assert.equal(pulito.foto, true, 'la foto parte');
  const sporco = await passoDelComputerUse(`echo ${frase.toUpperCase().replace(/!/gu, ' ')}`, valori);
  assert.equal(sporco.testo.includes(frase.toUpperCase().replace(/!/gu, ' ')), false, 'la passphrase trasformata non arriva');
  assert.equal(sporco.testo.includes(SEGNO_CHIAVE_NASCOSTA) || sporco.foto === false, true);
});
