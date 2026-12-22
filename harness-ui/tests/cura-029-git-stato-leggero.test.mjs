/*
 * CURA-029 B (LISTA riga 91): aprendo una chat la cui cartella non è un repository, la lettura leggera dello stato git
 *   (frontend/src/legacy/app.js, `leggiStatoGitPerIlConto`) riceveva un 409 e la console del browser scriveva
 *   «Failed to load resource: 409 (Conflict)». Ora SOLO quella lettura chiede `?leggera=1` e riceve 200 con l'esito
 *   «niente repository»; il frontend lo tratta come il 409 di prima (nessun nuovo tentativo, stessa interfaccia).
 *   AL CONTRARIO: la stessa rotta senza `leggera=1` resta 409 (la scheda Git, le altre rotte), un repository vero dà lo
 *   stato vero, una chiave diversa resta QUERY_INVALID.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { createHttpApp } from '../src/http-app.mjs';
import { creaServizioGit } from '../src/git-service.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const PORTA = Number(process.env.CURA029_PORTA_GIT || 5141);

async function servi(t, cartella) {
  const app = createHttpApp({ senzaGettone: 'prove',
    staticHandler: async () => null,
    sessionRegistry: { cartellaDi: () => cartella },
    gitService: creaServizioGit({ cartellaDiSessione: () => cartella }),
  });
  const server = createServer(app);
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(PORTA, '127.0.0.1', ok); });
  t.after(() => new Promise((ok) => server.close(ok)));
  return `http://127.0.0.1:${PORTA}`;
}

function cartella(t, prefisso) {
  const base = mkdtempSync(join(tmpdir(), prefisso));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return base;
}

test('CURA029-B1: the light read of a folder that is not a repository answers 200 with "no repository"', async (t) => {
  const url = await servi(t, cartella(t, 'talos-029-non-repo-'));
  const risposta = await fetch(`${url}/api/v1/sessions/s1/git/status?leggera=1`);
  assert.equal(risposta.status, 200);
  const corpo = await risposta.json();
  assert.equal(corpo.data.repository, false);
  assert.equal(corpo.data.code, 'GIT_NOT_A_REPOSITORY');
  assert.equal('voci' in corpo.data, false, 'never an empty list that reads as «all committed»');
});

test('CURA029-B2 AL CONTRARIO: without leggera=1 the same route stays 409, and another key stays QUERY_INVALID', async (t) => {
  const url = await servi(t, cartella(t, 'talos-029-non-repo-'));
  const piena = await fetch(`${url}/api/v1/sessions/s1/git/status`);
  assert.equal(piena.status, 409);
  assert.equal((await piena.json()).error.code, 'GIT_NOT_A_REPOSITORY');
  for (const q of ['leggera=0', 'altro=1', 'leggera=1&leggera=1', 'leggera=1&altro=1']) {
    const r = await fetch(`${url}/api/v1/sessions/s1/git/status?${q}`);
    assert.equal(r.status, 400, q);
    assert.equal((await r.json()).error.code, 'QUERY_INVALID', q);
  }
  const ramo = await fetch(`${url}/api/v1/sessions/s1/git/branch?leggera=1`);
  assert.equal(ramo.status, 400, 'only the status read knows leggera');
});

test('CURA029-B3: in a real repository the light read gives the real status, like the full one', async (t) => {
  const base = cartella(t, 'talos-029-repo-');
  execFileSync('git', ['init', '-q'], { cwd: base });
  const url = await servi(t, base);
  const leggera = await fetch(`${url}/api/v1/sessions/s1/git/status?leggera=1`);
  assert.equal(leggera.status, 200);
  const dati = (await leggera.json()).data;
  assert.notEqual(dati.repository, false);
  const piena = (await (await fetch(`${url}/api/v1/sessions/s1/git/status`)).json()).data;
  assert.deepEqual(Object.keys(dati).sort(), Object.keys(piena).sort());
});

test('CURA029-B4: the frontend light read asks leggera=1 and turns "no repository" into the same GIT_NOT_A_REPOSITORY as before', () => {
  const app = readFileSync(join(QUI, '../frontend/src/legacy/app.js'), 'utf8');
  const inizio = app.indexOf('const promessa = apiGet(`${percorsoGitSessione(id, \'status\')}?leggera=1`)');
  assert.ok(inizio > 0, 'the light read is there');
  const pezzo = app.slice(inizio, inizio + 900);
  assert.match(pezzo, /percorsoGitSessione\(id, 'status'\)\}\?leggera=1`|'status'\) \+ '\?leggera=1'/u);
  assert.match(pezzo, /repository === false/u);
  assert.match(pezzo, /code: 'GIT_NOT_A_REPOSITORY'/u);
  /* the tab (caricaSchedaGithub) still asks the full route without leggera */
  assert.match(app, /const stato = leggera \?\? apiGet\(percorsoGitSessione\(id, 'status'\)\);/u);
});
