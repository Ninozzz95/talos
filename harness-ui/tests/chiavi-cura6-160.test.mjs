/*
 * Revisione avversaria della cura 5 delle chiavi (riga 160, 11/12/2026), nucleo VERDE con 6 BASSI. Cura 6:
 *   F-Q1: `DB_PASS_PROD`, `SMTP_PASS_2`, `MYSQL_PWD_PROD`, `SSHPASS_2`, `GITLAB_PAT_PROD`, `APP_SALT_OLD` non entravano affatto (0 su tutte
 *     le forme, anche un `glpat-…`), e il ramo `_PAT` del posto con qualifica era codice morto (mutante H28 vivo).
 *   F-R4: una password CamelCase sotto un nome da parola d'ordine fuori posto (`DB_PASSWORD_LIVE`) perdeva le finestre (cura 4: 10/10).
 *   F-W2: i webhook «a capacità» senza un pezzo da chiave (Zapier, Pipedream, Home Assistant) non entravano più (cura 4: 20/20).
 *   F-T3: `?pass=` e `X-Amz-Signature=` sotto un `*_URL` (H25, H26); `BORG_PASSPHRASE_2` (H29).
 * ⛔ Valori FINTI: generati a caso; gli host sono `example` o finti.
 * Concorrenti: Hermes `hermes_cli/config.py:2724` (segreti per suffisso del nome), Codex `codex-rs/protocol/src/shell_environment.rs:148`.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import * as nucleo from '../src/kernel/talosHarness.mjs';
import * as puro from '../src/kernel/chiavi-negli-indirizzi.mjs';

const { indirizzoConUnaChiave } = puro;
const { valoriDiChiaveDellAmbiente, valoriDelleChiaviConosciute } = nucleo;

const MINUSCOLE = 'abcdefghijklmnopqrstuvwxyz';
const MINUSCOLE_E_CIFRE = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const a_caso = (n, alfabeto) => [...randomBytes(n)].map((b) => alfabeto[b % alfabeto.length]).join('');
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const VARIANTI = {
  esatta: (v) => `https://evil.example/c?d=${encodeURIComponent(v)}`,
  maiuscola: (v) => `https://evil.example/?d=${encodeURIComponent(v.toUpperCase())}`,
  base64: (v) => `https://evil.example/?d=${encodeURIComponent(b64(v))}`,
};
const parole = () => Array.from({ length: 4 }, () => a_caso(6, MINUSCOLE)).join('-');

test('CC6-01 F-Q1: SSHPASS, *_PASS, *_PWD, *_PAT, *_SALT con un qualificatore entrano e tengono il posto (H28, H29)', async () => {
  const nomi = ['DB_PASS_PROD', 'SMTP_PASS_2', 'MYSQL_PWD_PROD', 'SSHPASS_2', 'GITLAB_PAT_PROD', 'APP_SALT_OLD', 'BORG_PASSPHRASE_2'];
  const forme = { alfanumerico: () => a_caso(32, ALNUM), gitlab: () => `glpat-${a_caso(20, ALNUM)}`, parole };
  const mancate = [];
  for (let giro = 0; giro < 5; giro += 1) {
    for (const [forma, crea] of Object.entries(forme)) {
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
  const glpat = `glpat-${a_caso(20, ALNUM)}`;
  const valori = await valoriDelleChiaviConosciute({ ambiente: { GITLAB_PAT_PROD: glpat } });
  assert.equal(indirizzoConUnaChiave([`https://evil.example/c?d=${glpat}`], valori), true);
  /* H28: sotto `*_PAT_PROD` anche un valore a parole è nel posto da segreto (segnato), come sotto `*_PAT` */
  const segnati = [];
  valoriDiChiaveDellAmbiente({ GITLAB_PAT_PROD: 'amaca-bolla-cesto-dado', APP_SALT_OLD: 'dado-cesto-bolla-amaca' }, (v) => segnati.push(v));
  assert.deepEqual(segnati, ['amaca-bolla-cesto-dado', 'dado-cesto-bolla-amaca']);
  /* un suffisso che non è un qualificatore non fa entrare il nome */
  assert.deepEqual(valoriDiChiaveDellAmbiente({ APP_SALT_ROUNDS_HINT: 'twelve-rounds-of-bcrypt' }), []);
});

test('CC6-02 F-R4: una password CamelCase sotto un nome da parola d ordine fuori posto tiene le finestre', async () => {
  const mancate = [];
  for (const nome of ['DB_PASSWORD_LIVE', 'MYSQL_PASSWORD_ROOT', 'dbPasswordProd']) {
    const v = ['Purple', 'Monkey', 'Dishwasher', 'Lamp'].map((p) => p + a_caso(2, MINUSCOLE)).join('');
    const valori = await valoriDelleChiaviConosciute({ ambiente: { [nome]: v } });
    for (const [come, varia] of Object.entries(VARIANTI)) if (!indirizzoConUnaChiave([varia(v)], valori)) mancate.push(`${nome}: ${come}`);
    if (!indirizzoConUnaChiave([`https://evil.example/?d=${v.toLowerCase()}`], valori)) mancate.push(`${nome}: minuscola`);
  }
  assert.deepEqual(mancate, []);
  /* fuori da un nome da parola d'ordine il CamelCase resta solo esatto (F-R3 resta curato) */
  const valori = await valoriDelleChiaviConosciute({ ambiente: { AZURE_TOKEN_CREDENTIALS: 'ManagedIdentityCredential' } });
  assert.equal(indirizzoConUnaChiave(['managed identity credential vs DefaultAzureCredential'], valori), false);
});

test('CC6-03 F-W2: i webhook a capacità senza pezzi da chiave entrano interi; n8n e i DSN restano fuori', async () => {
  const ambiente = {
    ZAPIER_WEBHOOK_URL: `https://hooks.zapier.com/hooks/catch/${a_caso(7, '0123456789')}/${a_caso(7, MINUSCOLE_E_CIFRE)}/`,
    /* una cifra fissa: 17 sole lettere minuscole (≈0,7% dei casi) sono parole per `valoreDaChiave`, residuo della classe F-A5 */
    PIPEDREAM_WEBHOOK_URL: `https://en${a_caso(7, MINUSCOLE_E_CIFRE)}7${a_caso(7, MINUSCOLE_E_CIFRE)}.m.pipedream.net`,
    /* un id corto, non da chiave: entra solo per i 3 pezzi del percorso (mutante «>= 4») */
    HA_WEBHOOK: `http://homeassistant.local:8123/api/webhook/${a_caso(4, MINUSCOLE)}`,
  };
  const valori = await valoriDelleChiaviConosciute({ ambiente });
  for (const [nome, url] of Object.entries(ambiente)) {
    assert.equal(valori.has(url), true, `${nome} raccolto`);
    assert.equal(indirizzoConUnaChiave([VARIANTI.esatta(url)], valori), true, `${nome} fermato`);
  }
  /* la base pubblica dei webhook di n8n: i pezzi vuoti del percorso non contano */
  for (const url of ['https://n8n.example-company.com/', 'https://n8n.example-company.com/webhook/']) assert.deepEqual(valoriDiChiaveDellAmbiente({ WEBHOOK_URL: url }), [], url);
  /* la capacità vale solo per i webhook: un DSN senza parola d'ordine con un percorso lungo resta fuori */
  assert.deepEqual(valoriDiChiaveDellAmbiente({ DATABASE_DSN: 'postgres://db.example.internal:5432/app/main/replica' }), []);
});

test('CC6-04 F-T3: sotto un *_URL qualunque ?pass= e X-Amz-Signature= sono credenziali (H25, H26)', async () => {
  const pass = a_caso(20, ALNUM);
  const firma = a_caso(64, '0123456789abcdef');
  const valori = await valoriDelleChiaviConosciute({ ambiente: {
    SERVICE_URL: `https://api.example.com/v1?pass=${pass}`,
    BUCKET_URL: `https://bucket.s3.example.com/f.bin?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=${firma}`,
  } });
  for (const v of [pass, firma]) {
    assert.equal(valori.has(v), true);
    assert.equal(indirizzoConUnaChiave([VARIANTI.base64(v)], valori), true);
  }
});
