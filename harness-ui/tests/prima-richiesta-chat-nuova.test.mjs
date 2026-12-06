/*
 * Riga 224, parte 0.2.6, PROVA FISSA 1 (owner 22/11 17:00, punto 3): una chat nuova nasce pulita.
 *   Il server VERO (`server.mjs`, APPDATA, sessioni, scratch e dati finti; portachiavi in memoria; una chiave finta) con un fornitore
 *   finto (`aiuto/fornitore-finto-registra.mjs`) che scrive ogni corpo spedito al modello. Vita 1: la chat A usa tutto (attrezzi, un «sì»
 *   per la sessione su una cartella di fuori, permessi, modello, ragionamento e modo cambiati, permessi per attrezzo, pagina del Browser,
 *   compattazione, un secondo giro); lo stesso fa una chat del telefono (`client: 'mobile'`). Poi le chat B (PC) e B' (telefono) col
 *   messaggio fisso. Vita 2: server riavviato sugli stessi dati, le chat C e C' con lo stesso messaggio. La prima richiesta al modello di
 *   B è IDENTICA, byte per byte, a quella di C (e B' a C'), tolto solo il numero della sessione che il corpo porta (`session_id`).
 *   Come Codex (`codex-rs/core/src/thread_manager.rs:1234`, ogni thread nuovo riparte da una configurazione, non dal thread di prima) e
 *   Claude Code (CHANGELOG.md:7877, «/clear» che lasciava indietro stato della sessione).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const HU = fileURLToPath(new URL('..', import.meta.url));
const FORNITORE = pathToFileURL(join(HU, 'tests', 'aiuto', 'fornitore-finto-registra.mjs')).href;
const MESSAGGIO_FISSO = 'Messaggio fisso della prova: elenca i file della cartella.';
const MODELLO = 'openai/gpt-5-mini';
const dormi = (ms) => new Promise((r) => { setTimeout(r, ms); });

const portaLibera = () => new Promise((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

/* i server si fermano PRIMA che la cartella si tolga: un server vivo tiene i suoi database e la rimozione resterebbe a metà */
async function avviaServer(serviti, radice, corpi) {
  const casa = join(radice, 'casa');
  const porta = await portaLibera();
  const gettone = `r224${'y'.repeat(40)}`;
  const env = { ...process.env, APPDATA: join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: join(casa, 'AppData', 'Local'), USERPROFILE: casa, HOME: casa,
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_SESSIONS_DIR: join(radice, 'sessions'),
    TALOS_HARNESS_UI_PROJECT_DIRS: join(radice, 'workspace'), TALOS_DESKTOP_DATA_DIR: join(radice, 'desktop'), TALOS_HARNESS_UI_WORKFLOW_DIR: join(radice, 'workflows'),
    TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_CREDENTIAL_STORE: 'memory', TALOS_SCRATCH_DIR: join(radice, 'scratch'), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin',
    TALOS_PROVA_CORPI: corpi };
  for (const k of ['TALOS_HARNESS_UI_TOKEN', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'HF_TOKEN', 'TALOS_OWNER_RUNTIME_MODULE',
    'https_proxy', 'http_proxy', 'HTTPS_PROXY', 'HTTP_PROXY']) delete env[k];
  const figlio = spawn(process.execPath, ['--import', FORNITORE, 'server.mjs'], { cwd: HU, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  const uscita = new Promise((r) => { figlio.once('exit', r); });
  let scritto = '';
  figlio.stdout.on('data', (c) => { scritto += c; });
  figlio.stderr.on('data', (c) => { scritto += c; });
  figlio.stdin.end(`TALOS_HARNESS_UI_TOKEN=${gettone}\n`);
  const ferma = async () => {
    if (figlio.exitCode === null && figlio.signalCode === null) { figlio.kill(); await Promise.race([uscita, dormi(15_000)]); }
  };
  serviti.push(ferma);
  for (let i = 0; i < 600 && figlio.exitCode === null && !/Harness UI disponibile/u.test(scritto); i += 1) await dormi(50);
  assert.match(scritto, /Harness UI disponibile/u, `il server non è partito:\n${scritto.slice(-1500)}`);
  const base = `http://127.0.0.1:${porta}`;
  const chiedi = async (percorso, metodo = 'GET', corpo) => {
    const r = await fetch(base + percorso, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo),
      headers: { origin: base, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', Cookie: `talos_token=${gettone}` } });
    const testo = await r.text();
    let json = null;
    try { json = JSON.parse(testo); } catch { /* non JSON */ }
    return { status: r.status, testo, data: json?.data };
  };
  const chiave = await chiedi('/api/v1/providers/openrouter/key', 'POST', { key: `sk-or-v1-${'0'.repeat(64)}` });
  assert.equal(chiave.status, 200, `chiave finta: ${chiave.testo}`);
  return { chiedi, ferma, log: () => scritto };
}

async function voceDellaLista(chiedi, sessionId) {
  const lista = await chiedi('/api/v1/sessions');
  return (lista.data?.items ?? []).find((v) => v.sessionId === sessionId) ?? null;
}

/* aspetta la fine del giro; se il giro chiede un sì, lo dà (con l'ambito per la sessione quando la carta lo ammette) */
async function giroFinito(chiedi, sessionId, { ambito } = {}) {
  const inizio = Date.now();
  const risposte = [];
  while (Date.now() - inizio < 60_000) {
    const attesa = { data: (await chiedi(`/api/v1/sessions/${sessionId}/pending`)).data?.pending ?? null }; // la risposta è `{ pending }`
    if (attesa.data?.tipo === 'approvazione') {
      const conAmbito = ambito ? await chiedi(`/api/v1/sessions/${sessionId}/approve`, 'POST', { requestId: attesa.data.requestId, approvato: true, ambito }) : null;
      const r = conAmbito?.status === 200 ? conAmbito : await chiedi(`/api/v1/sessions/${sessionId}/approve`, 'POST', { requestId: attesa.data.requestId, approvato: true });
      assert.equal(r.status, 200, r.testo);
      risposte.push(conAmbito?.status === 200 ? ambito : 'una volta');
    } else {
      const voce = await voceDellaLista(chiedi, sessionId);
      if (voce?.conclusa === true && voce.fineGiroAlle && (!voce.inizioGiroAlle || voce.fineGiroAlle >= voce.inizioGiroAlle)) return risposte;
    }
    await dormi(100);
  }
  throw new Error(`il giro di ${sessionId} non finisce`);
}

const corpiScritti = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)) : []);

/* il primo corpo col flusso che porta il messaggio fisso, dopo la riga `da`; il numero della sessione diventato segnaposto, e così
   la chiave della cache che ne deriva (`runtime-owner-adapter.mjs`, `talos-s-` + sha256 del numero): calcolata qui dal numero di
   QUESTA chat, così una chiave rimasta da una chat di prima resta diversa e la prova la vede */
function primaRichiesta(file, da, sessionId) {
  const corpo = corpiScritti(file).slice(da).map((r) => r.corpo).find((c) => c.includes(MESSAGGIO_FISSO.slice(0, 30)) && JSON.parse(c).stream === true);
  assert.ok(corpo, `nessuna richiesta al modello per ${sessionId}`);
  const chiaveDellaCache = `talos-s-${createHash('sha256').update(sessionId).digest('hex')}`.slice(0, 64);
  assert.ok(corpo.includes(chiaveDellaCache), 'la richiesta porta la chiave della cache di questa chat');
  return corpo.split(chiaveDellaCache).join('<chiave-della-sessione>').split(sessionId).join('<sessione>');
}

/* la chat che usa tutto: attrezzi, sì per la sessione, impostazioni cambiate, Browser, compattazione, un secondo giro */
async function chatCheUsaTutto(chiedi, radice, client) {
  const fuori = join(radice, 'fuori');
  const aperta = await chiedi('/api/v1/sessions/custom', 'POST', { cartellaLibera: join(radice, 'workspace'), modello: MODELLO, client,
    consegna: `Scrivi la nota fuori. ATTREZZO:scrivi:${JSON.stringify({ percorso: join(fuori, `nota-${client}.txt`), contenuto: 'scritta fuori dalla cartella' })}` });
  assert.equal(aperta.status, 200, aperta.testo);
  const id = aperta.data.sessionId;
  const usate = { si: await giroFinito(chiedi, id, { ambito: 'cartella' }) };
  const impostazioni = await chiedi(`/api/v1/sessions/${id}/settings`, 'POST', { modello: 'anthropic/claude-sonnet-4.5', reasoning: { effort: 'high' }, permessi: 'Read only',
    modalitaOperativa: 'piano', permessiPerAttrezzo: { shell: 'nega' } });
  assert.equal(impostazioni.status, 200, impostazioni.testo);
  const browser = await chiedi(`/api/v1/sessions/${id}/resume`, 'POST', { messaggio: `Guarda la pagina. ATTREZZO:elenca:${JSON.stringify({ percorso: '.' })}`,
    paginaBrowser: { url: 'https://example.com/prova', titolo: 'Pagina di prova', via: 'vivo' } });
  assert.equal(browser.status, 200, browser.testo);
  usate.secondo = await giroFinito(chiedi, id, { ambito: 'cartella' });
  for (let giro = 1; giro <= 6; giro += 1) { // le ultime restano intere, e un riassunto deve liberare almeno il 30%: giri lunghi
    const altro = await chiedi(`/api/v1/sessions/${id}/resume`, 'POST', { messaggio: `Giro in più numero ${giro}: ${'parole della chat di prima '.repeat(1200)}` });
    assert.equal(altro.status, 200, altro.testo);
    await giroFinito(chiedi, id);
  }
  const compatta = await chiedi(`/api/v1/sessions/${id}/compact`, 'POST');
  assert.equal(compatta.status, 200, compatta.testo);
  usate.compattazione = compatta.data?.compattato === true ? 'compattata' : compatta.data?.motivo;
  const terzo = await chiedi(`/api/v1/sessions/${id}/resume`, 'POST', { messaggio: 'Continua dopo il riassunto.' });
  assert.equal(terzo.status, 200, terzo.testo);
  await giroFinito(chiedi, id);
  return usate;
}

test('PRIMA-RICHIESTA-01: dopo chat che hanno usato tutto, la prima richiesta di una chat nuova (PC e telefono) è quella di un programma appena aperto, byte per byte', { timeout: 300_000 }, async (t) => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-r224-prima-'));
  const serviti = [];
  t.after(async () => {
    for (const ferma of serviti) await ferma();
    await rimuoviCartellaDiProvaAttesa(radice);
  });
  for (const d of ['casa', 'sessions', 'workspace', 'fuori']) mkdirSync(join(radice, d), { recursive: true });
  writeFileSync(join(radice, 'fuori', 'nota.txt'), 'nota fuori dalla cartella\n');
  writeFileSync(join(radice, 'workspace', 'leggimi.txt'), 'un file del progetto\n');
  const corpi = join(radice, 'corpi.jsonl');
  const nuova = async (chiedi, client) => {
    const da = corpiScritti(corpi).length;
    const r = await chiedi('/api/v1/sessions/custom', 'POST', { cartellaLibera: join(radice, 'workspace'), consegna: MESSAGGIO_FISSO, modello: MODELLO, client });
    assert.equal(r.status, 200, r.testo);
    await giroFinito(chiedi, r.data.sessionId);
    return primaRichiesta(corpi, da, r.data.sessionId);
  };

  // vita 1: due chat che usano tutto (PC e telefono), poi le chat nuove
  const prima = await avviaServer(serviti, radice, corpi);
  const usatePc = await chatCheUsaTutto(prima.chiedi, radice, 'desktop');
  const usateTel = await chatCheUsaTutto(prima.chiedi, radice, 'mobile');
  assert.deepEqual(usatePc.si, ['cartella'], 'la chat A ha detto sì per la sessione alla cartella di fuori');
  assert.deepEqual(usateTel.si, ['cartella']);
  assert.equal(usatePc.compattazione, 'compattata', 'la chat del PC è stata compattata davvero');
  assert.equal(usateTel.compattazione, 'compattata', 'la chat del telefono è stata compattata davvero');
  const bPc = await nuova(prima.chiedi, 'desktop');
  const bTel = await nuova(prima.chiedi, 'mobile');
  await prima.ferma();

  // vita 2: lo stesso programma appena aperto, sugli stessi dati
  const seconda = await avviaServer(serviti, radice, corpi);
  const cPc = await nuova(seconda.chiedi, 'desktop');
  const cTel = await nuova(seconda.chiedi, 'mobile');
  await seconda.ferma();

  assert.ok(bPc.length > 1000 && bTel.length > 1000, 'il corpo intero, non un pezzo');
  assert.equal(bPc, cPc, 'PC: la prima richiesta della chat nuova porta qualcosa della chat di prima');
  assert.equal(bTel, cTel, 'telefono: la prima richiesta della chat nuova porta qualcosa della chat di prima');
});
