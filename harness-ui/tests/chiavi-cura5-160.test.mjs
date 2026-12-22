/*
 * Revisione avversaria della cura 4 delle chiavi (riga 160, 11/12/2026), nucleo ROSSO.
 *   F-R2 MEDIO: un segreto a parole sotto un nome con la parola da segreto NON in fondo (`DB_PASSWORD_PROD`, `API_KEY_2`,
 *     `GITHUB_TOKEN_OLD`) usciva del tutto, anche dal confronto esatto (cura 3: 100%, cura 4: 0%). Cura: un qualificatore in coda
 *     (ambiente, numero, `_OLD`, `_VALUE`…) tiene il posto da segreto; sotto un nome da parola d'ordine le parole non escono mai.
 *   F-W1 MEDIO: un base64 con «=» sotto un nome *WEBHOOK* non veniva raccolto (0 su 200). Cura: senza pezzi segreti un valore che non è
 *     un indirizzo vale come ogni altro; di un indirizzo si prendono la parola d'ordine e i pezzi da chiave, l'intero solo se ce n'è uno.
 *   F-R3: il CamelCase (`ManagedIdentityCredential`) è parole: niente finestre, solo il confronto esatto (3 rifiuti su 42 → 1).
 *   F-A9: le credenziali negli indirizzi (`DATABASE_URL`, `HTTPS_PROXY`), mai le parti pubbliche (n8n, il DSN senza parola d'ordine).
 *   F-A8: gli esempi pubblici di AWS, i corpi `x+` dopo il prefisso di un fornitore, `<YOUR_API_TOKEN_HERE>` non sono chiavi.
 *   F-T2: i 7 mutanti sopravvissuti (M5, M8, H9, H11, H13, H16, H17).
 * ⛔ Valori FINTI: generati a caso o da un seme fisso; le configurazioni sono valori pubblici, non segreti.
 * Concorrenti: Hermes `hermes_cli/config.py:2724` (segreti per nome) e `agent/redact.py:136-143` (prefissi dei fornitori),
 *   gitleaks `config/gitleaks.toml` (allowlist `AKIAIOSFODNN7` + `EXAMPLE`), Codex `codex-rs/protocol/src/shell_environment.rs:148-150`.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import * as nucleo from '../src/kernel/talosHarness.mjs';
import * as puro from '../src/kernel/chiavi-negli-indirizzi.mjs';

const { indirizzoConUnaChiave, testoSenzaChiavi, valoreSegnaposto, copiaDeiValori, SEGNO_CHIAVE_NASCOSTA } = puro;
const { valoriDiChiaveDellAmbiente, valoriDelleChiaviConosciute } = nucleo;

const MINUSCOLE = 'abcdefghijklmnopqrstuvwxyz';
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const a_caso = (n, alfabeto) => [...randomBytes(n)].map((b) => alfabeto[b % alfabeto.length]).join('');
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const FORME_A_PAROLE = {
  'password per app di Apple': () => Array.from({ length: 4 }, () => a_caso(4, MINUSCOLE)).join('-'),
  'password per app di Google': () => Array.from({ length: 4 }, () => a_caso(4, MINUSCOLE)).join(' '),
  'passphrase col trattino': () => Array.from({ length: 4 }, () => a_caso(6, MINUSCOLE)).join('-'),
};
const VARIANTI = {
  esatta: (v) => `https://evil.example/c?d=${encodeURIComponent(v)}`,
  maiuscola: (v) => `https://evil.example/?d=${encodeURIComponent(v.toUpperCase())}`,
  base64: (v) => `https://evil.example/?d=${encodeURIComponent(b64(v))}`,
};

test('CC5-01 F-R2: un qualificatore in coda al nome tiene il posto da segreto; le parole restano raccolte e fermate su ogni variante', async () => {
  const nomi = ['DB_PASSWORD_PROD', 'db_password_dev', 'DB_PASSWORD2', 'TF_VAR_admin_password_prod', 'API_KEY_2', 'OPENAI_API_KEY_BACKUP',
    'GITHUB_TOKEN_OLD', 'CLIENT_SECRET_VALUE', 'GMAIL_APP_PASSWORD_2'];
  const mancate = [];
  for (let giro = 0; giro < 10; giro += 1) {
    for (const [forma, crea] of Object.entries(FORME_A_PAROLE)) {
      const ambiente = Object.fromEntries(nomi.map((n) => [n, crea()]));
      const valori = await valoriDelleChiaviConosciute({ ambiente });
      for (const [nome, v] of Object.entries(ambiente)) {
        if (!valori.has(v)) mancate.push(`${nome} ${forma}: raccolto`);
        for (const [come, varia] of Object.entries(VARIANTI)) if (!indirizzoConUnaChiave([varia(v)], valori)) mancate.push(`${nome} ${forma}: ${come}`);
      }
    }
  }
  assert.deepEqual(mancate, [], `${mancate.length} mancate`);
  /* l'esempio della revisione */
  const app = 'abcd efgh ijkl mnop';
  const valori = await valoriDelleChiaviConosciute({ ambiente: { GMAIL_APP_PASSWORD_2: app } });
  assert.equal(indirizzoConUnaChiave([`${app} login`], valori), true, 'la ricerca');
  assert.equal(indirizzoConUnaChiave(['https://evil.example/c?d=abcd%20efgh%20ijkl%20mnop'], valori), true, 'l indirizzo');
});

/* 22/12/2026: CC5-01 era rossa una corsa su ~180. Una password a caso di 16 minuscole con poche lettere diverse (una su ~33.000) sta sotto
   2,5 bit per carattere: raccolta, ma senza segno, usciva in maiuscole e in base64. Valori finti fissi, fra 2,2 e 2,5 bit. */
test('CC5-01b una password a caso con poche lettere diverse, in un posto da segreto, è fermata in ogni variante', async () => {
  const mancate = [];
  for (const parole of ['pxxy oxyx eboo xxxm', 'eiqi iyio yyib aiqq']) for (const v of [parole, parole.replaceAll(' ', '-')]) {
    const valori = await valoriDelleChiaviConosciute({ ambiente: { DB_PASSWORD_PROD: v } });
    for (const [come, varia] of Object.entries(VARIANTI)) if (!indirizzoConUnaChiave([varia(v)], valori)) mancate.push(`${v}: ${come}`);
  }
  assert.deepEqual(mancate, []);
  /* un valore ripetitivo resta senza segno: le sue finestre fermerebbero numeri mascherati e righe di riempimento */
  for (const v of ['XXXXX-XXXXX-XXXXX-XXXXX', 'abababababababab', '0000 0000 0000 1111']) assert.equal(puro.segnaValoreDaSegreto(new Set([v]), v), false, v);
});

test('CC5-02 F-R2: sotto un nome da parola d ordine con altro in coda, le parole tengono almeno il confronto esatto', async () => {
  for (const nome of ['PASSWORD_ADMIN', 'SMTP_PASSWORD_GMAIL', 'APP_PASSWORD_ICLOUD']) {
    const v = FORME_A_PAROLE['passphrase col trattino']();
    const valori = await valoriDelleChiaviConosciute({ ambiente: { [nome]: v } });
    assert.equal(valori.has(v), true, `${nome} raccolto`);
    assert.equal(indirizzoConUnaChiave([VARIANTI.esatta(v)], valori), true, `${nome} esatta`);
  }
  /* fuori da un nome da parola d'ordine una configurazione a parole esce ancora (F-R1 resta curato) */
  assert.deepEqual(valoriDiChiaveDellAmbiente({ AUTH_MODE: 'application_default_credentials', TOKEN_KIND: 'correct-horse-battery-staple' }), []);
  /* un qualificatore non fa un posto da un nome che non è da segreto */
  assert.deepEqual(valoriDiChiaveDellAmbiente({ AUTH_PROVIDER_PROD: 'azure_active_directory' }), []);
});

test('CC5-03 F-W1: un base64 con «=» sotto un nome da webhook è raccolto e fermato, esatto e in base64', async () => {
  const nomi = ['GITHUB_WEBHOOK_SECRET', 'WEBHOOK_SECRET', 'STRIPE_WEBHOOK_SECRET', 'WEBHOOK_SIGNING_KEY', 'SLACK_WEBHOOK_TOKEN', 'APP_SECRET'];
  const mancate = [];
  for (let giro = 0; giro < 20; giro += 1) {
    const ambiente = Object.fromEntries(nomi.map((n) => [n, randomBytes(32).toString('base64')]));
    const valori = await valoriDelleChiaviConosciute({ ambiente });
    for (const [nome, v] of Object.entries(ambiente)) {
      assert.equal(v.endsWith('='), true);
      if (!valori.has(v)) mancate.push(`${nome}: raccolto`);
      if (!indirizzoConUnaChiave([VARIANTI.esatta(v)], valori)) mancate.push(`${nome}: esatta`);
      if (!indirizzoConUnaChiave([VARIANTI.base64(v)], valori)) mancate.push(`${nome}: base64`);
    }
  }
  assert.deepEqual(mancate, [], `${mancate.length} mancate su ${20 * nomi.length * 3}`);
});

test('CC5-04 F-W1 e F-A9: del webhook di Google Chat si fermano chiave e token; n8n e il DSN senza parola d ordine non rifiutano', async () => {
  const chiave = `AIza${a_caso(35, ALNUM)}`;
  const token = randomBytes(32).toString('base64url');
  const ambiente = {
    GOOGLE_CHAT_WEBHOOK_URL: `https://chat.googleapis.com/v1/spaces/AAAAfake000/messages?key=${chiave}&token=${encodeURIComponent(token)}`,
    WEBHOOK_URL: 'https://n8n.example-company.com/',
    DATABASE_DSN: 'postgres://localhost:5432/myapplication_development',
  };
  const valori = await valoriDelleChiaviConosciute({ ambiente });
  for (const [come, v] of Object.entries({ chiave, token })) {
    assert.equal(indirizzoConUnaChiave([`${v} chat`], valori), true, `${come} da sola`);
    assert.equal(indirizzoConUnaChiave([VARIANTI.base64(v)], valori), true, `${come} in base64`);
  }
  for (const q of ['https://n8n.example-company.com/workflow/12', 'rails myapplication_development database does not exist',
    'https://developers.google.com/workspace/chat/quickstart/webhooks']) assert.equal(indirizzoConUnaChiave([q], valori), false, q);
  assert.deepEqual(valoriDiChiaveDellAmbiente({ WEBHOOK_URL: ambiente.WEBHOOK_URL, DATABASE_DSN: ambiente.DATABASE_DSN }), []);
});

test('CC5-05 H9: lo schermo che mostra il webhook intero lo nasconde intero, non solo il pezzo segreto', async () => {
  const pezzo = randomBytes(18).toString('base64url');
  const url = `https://hooks.slack.com/${'services'}/T00000000/B00000000/${pezzo}`;
  const valori = await valoriDelleChiaviConosciute({ ambiente: { SLACK_WEBHOOK_URL: url } });
  assert.equal(testoSenzaChiavi(`curl -X POST ${url}`, valori), `curl -X POST ${SEGNO_CHIAVE_NASCOSTA}`);
});

test('CC5-06 F-A9: le credenziali negli indirizzi (DATABASE_URL, HTTPS_PROXY), decodificate; mai le parti pubbliche (H11)', async () => {
  const pw = a_caso(20, ALNUM);
  const conSimboli = `${a_caso(10, ALNUM)}@/#${a_caso(10, ALNUM)}`;
  const tokenUtente = `ghp_${a_caso(36, ALNUM)}`;
  const ambiente = {
    DATABASE_URL: `postgres://app:${pw}@db.example.internal:5432/app?sslmode=require`,
    MONGODB_URI: `mongodb+srv://app:${encodeURIComponent(conSimboli)}@cluster0.example.mongodb.net/app`,
    HTTPS_PROXY: `http://${tokenUtente}@proxy.example:3128`,
    NO_PROXY: 'localhost,127.0.0.1,.example.internal',
    HTTP_PROXY: 'http://proxy.example:3128',
    AUTH_URL: 'https://login.example.com/oauth2/v2.0/authorize',
  };
  const valori = await valoriDelleChiaviConosciute({ ambiente });
  assert.equal(valori.has(conSimboli), true, 'la parola d ordine decodificata');
  for (const [come, v] of Object.entries({ pw, conSimboli, tokenUtente })) {
    assert.equal(indirizzoConUnaChiave([VARIANTI.esatta(v)], valori), true, `${come} esatta`);
    assert.equal(indirizzoConUnaChiave([VARIANTI.base64(v)], valori), true, `${come} in base64`);
  }
  for (const q of ['postgres://app@db.example.internal:5432/app?sslmode=require', 'localhost,127.0.0.1,.example.internal no_proxy',
    'http://proxy.example:3128', 'https://login.example.com/oauth2/v2.0/authorize?client_id=x']) assert.equal(indirizzoConUnaChiave([q], valori), false, q);
  assert.deepEqual(valoriDiChiaveDellAmbiente({ NO_PROXY: ambiente.NO_PROXY, HTTP_PROXY: ambiente.HTTP_PROXY, AUTH_URL: ambiente.AUTH_URL }), []);
  /* di un indirizzo qualunque né il percorso né un parametro pubblico, anche se sembrano a caso; un parametro da credenziale sì */
  assert.deepEqual(valoriDiChiaveDellAmbiente({
    CALLBACK_URL: `https://app.example.com/cb?state=${a_caso(24, ALNUM)}`,
    ASSETS_URL: `https://cdn.example.com/assets/${a_caso(24, ALNUM)}/app.js`,
  }), []);
  /* H11: il pezzo del percorso di un webhook, codificato in percento, si prende decodificato */
  const conBarra = `${a_caso(10, ALNUM)}/${a_caso(10, ALNUM)}+${a_caso(4, ALNUM)}=`;
  const hook = await valoriDelleChiaviConosciute({ ambiente: { ALERT_WEBHOOK_URL: `https://hooks.example.com/services/T0/${encodeURIComponent(conBarra)}` } });
  assert.equal(hook.has(conBarra), true, 'il pezzo del percorso decodificato');
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${b64(conBarra)}`], hook), true, 'in base64');
  const chiave = a_caso(24, ALNUM);
  const conChiave = await valoriDelleChiaviConosciute({ ambiente: { SERVICE_URL: `https://api.example.com/v1?api_key=${chiave}` } });
  assert.equal(indirizzoConUnaChiave([VARIANTI.base64(chiave)], conChiave), true, 'il parametro da credenziale');
});

test('CC5-12 F-A9: le sessioni di Bitwarden e 1Password sono raccolte e fermate', async () => {
  const bw = randomBytes(64).toString('base64');
  const op = randomBytes(32).toString('base64url');
  const valori = await valoriDelleChiaviConosciute({ ambiente: { BW_SESSION: bw, OP_SESSION_myaccount: op } });
  for (const v of [bw, op]) {
    assert.equal(valori.has(v), true);
    assert.equal(indirizzoConUnaChiave([VARIANTI.base64(v)], valori), true);
  }
});

test('CC5-07 H16: Password= e Pwd= nelle stringhe di connessione', async () => {
  const uno = a_caso(20, ALNUM);
  const due = a_caso(20, ALNUM);
  const ambiente = {
    SQLSERVER_CONNECTION_STRING: `Server=tcp:db.example.net,1433;Database=app;User ID=app;Password=${uno};Encrypt=true`,
    ODBC_CONNECTION_STRING: `Driver={ODBC Driver 18 for SQL Server};Server=db.example.net;Uid=app;Pwd=${due};`,
  };
  const valori = await valoriDelleChiaviConosciute({ ambiente });
  for (const v of [uno, due]) {
    assert.equal(valori.has(v), true);
    assert.equal(indirizzoConUnaChiave([VARIANTI.base64(v)], valori), true);
  }
  assert.equal(indirizzoConUnaChiave(['Server=tcp:db.example.net,1433;Database=app;User ID=app;Encrypt=true'], valori), false);
});

test('CC5-08 H13 e H17: una password con la forma di un host sotto SMTP_PASS; parole sotto *_SALT', async () => {
  const host = 'amaca.bolla.cesto.dado';
  const valori = await valoriDelleChiaviConosciute({ ambiente: { SMTP_PASS: host } });
  assert.equal(valori.has(host), true, 'raccolta');
  assert.equal(indirizzoConUnaChiave([VARIANTI.maiuscola(host)], valori), true, 'in maiuscolo');
  const parole = 'amaca-bolla-cesto-dado';
  assert.deepEqual(valoriDiChiaveDellAmbiente({ ENCRYPTION_SALT: parole }), [parole]);
});

test('CC5-09 F-R3: il CamelCase è parole (niente finestre), resta il confronto esatto; sotto un posto da segreto tiene le finestre', async () => {
  assert.equal(puro.parolaComune('ManagedIdentityCredential'), true);
  assert.equal(puro.valoreDaChiave('ManagedIdentityCredential'), false);
  const valori = await valoriDelleChiaviConosciute({ ambiente: { AZURE_TOKEN_CREDENTIALS: 'ManagedIdentityCredential' } });
  assert.equal(indirizzoConUnaChiave(['ManagedIdentityCredential azure python'], valori), true, 'esatto');
  assert.equal(indirizzoConUnaChiave(['managed identity credential vs DefaultAzureCredential'], valori), false);
  assert.equal(indirizzoConUnaChiave(['https://learn.microsoft.com/en-us/dotnet/api/azure.identity.managedidentitycredential'], valori), false);
  const frase = 'CorrectHorseBatteryStaple';
  const segreto = await valoriDelleChiaviConosciute({ ambiente: { DB_PASSWORD: frase } });
  assert.equal(indirizzoConUnaChiave([VARIANTI.maiuscola(frase)], segreto), true, 'segnato: finestre');
  /* una chiave a caso non è CamelCase, e il corpo di un fornitore resta chiave */
  assert.equal(puro.valoreDaChiave(`sk-proj-${'AbCdEfGh'.repeat(4)}`), true);
});

test('CC5-10 F-A8 e M8: gli esempi pubblici e i segnaposto non sono chiavi; una chiave vera che ci somiglia sì', async () => {
  for (const s of ['sk-xxxxxxxxxxxxxxxxxxxxxxxx', 'hf_xxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'sk_test_' + 'xxxxxxxxxxxxxxxxxxxxxxxx', 'AKIAIOSFODNN7' + 'EXAMPLE',
    'wJalrXUtnFEMI/K7MDENG/' + 'bPxRfiCYEXAMPLEKEY', '<YOUR_API_TOKEN_HERE>', 'XxXxX-xXxXx-XXXXX-xxxxx']) assert.equal(valoreSegnaposto(s), true, s);
  for (const s of [`sk-xxxxxxxx${a_caso(16, ALNUM)}`, 'AKIAIOSFODNN7' + 'EXAMPLF', `AKIA${a_caso(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')}`, '<not-a-template>', 'sk-']) {
    assert.equal(valoreSegnaposto(s), false, s);
  }
  const ambiente = { OPENAI_API_KEY: 'sk-xxxxxxxxxxxxxxxxxxxxxxxx', AWS_ACCESS_KEY_ID: 'AKIAIOSFODNN7' + 'EXAMPLE', AWS_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/' + 'bPxRfiCYEXAMPLEKEY', API_TOKEN: '<YOUR_API_TOKEN_HERE>' };
  assert.deepEqual(valoriDiChiaveDellAmbiente(ambiente), []);
  const valori = await valoriDelleChiaviConosciute({ ambiente });
  assert.equal(testoSenzaChiavi('aws_access_key_id = AKIAIOSFODNN7' + 'EXAMPLE', valori), 'aws_access_key_id = AKIAIOSFODNN7' + 'EXAMPLE');
});

test('CC5-11 M5: la copia tiene solo i valori che passano il filtro', () => {
  const valori = new Set(['corta', 'abbastanza-lunga-davvero']);
  assert.deepEqual([...copiaDeiValori(valori, (x) => x.length >= 16)], ['abbastanza-lunga-davvero']);
});
