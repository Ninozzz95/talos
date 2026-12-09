/*
 * Riga 224, parte del TELEFONO (0.1.53): una chat nuova aperta dal telefono nasce pulita, provata dal PONTE iroh e non solo dalla porta HTTP.
 *   La prova fissa 1 (`prima-richiesta-chat-nuova.test.mjs`) apre le chat «del telefono» dalla porta HTTP con `client: 'mobile'` e
 *   `cartellaLibera`, che un telefono vero non può mandare (`operazioni.mjs` `corpoAvvioDalTelefono`, RA-03). Qui il telefono è un endpoint
 *   iroh vero, accoppiato col codice come sul Pad, e parla col server VERO (`server.mjs`, dati e portachiavi finti, fornitore finto che scrive
 *   ogni corpo spedito al modello) solo per operazioni del filo: `projects.list`, `session.start` con `cartellaId`, `session.pending`,
 *   `session.approve`, `session.settings`, `session.send`, `session.compact`, `sessions.list`. L'unica differenza dal prodotto: il relay
 *   spento e gli indirizzi diretti del PC passati alla prova (`aiuto/ponte-iroh-di-prova.mjs`, mai la rete vera nelle prove).
 *   Vita 1: dal telefono una chat che usa tutto (attrezzi, un sì per la sessione su una cartella di fuori, modello, ragionamento, permessi e
 *   modo cambiati, permessi per attrezzo, pagina del Browser, compattazione vera, un giro dopo), poi la chat B col messaggio fisso. Vita 2:
 *   server riavviato sugli stessi dati, lo stesso telefono, la chat C. La prima richiesta al modello di B è IDENTICA a quella di C, byte per
 *   byte, tolti il numero della sessione e la chiave della cache che ne deriva; e la riga di B che il telefono legge (modello, ragionamento,
 *   permessi, permessi per attrezzo, modo) è quella di C. La pagina del Browser mandata dal telefono non arriva mai al modello.
 * Il binding nativo si passa con `TALOS_IROH_BINDING` (il `.node` o la cartella del pacchetto, come `remoto-trasporto-iroh.test.mjs`);
 *   senza, la prova si SALTA e lo dice.
 * Come Codex (`codex-rs/core/src/thread_manager.rs:1234`: ogni thread nuovo riparte da una configurazione) e Claude Code (CHANGELOG.md:499:
 *   Remote Control che lasciava voci di una conversazione dopo il cambio con `/resume`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { ALPN_ACCOPPIAMENTO, ALPN_LAVORO } from '../src/remoto/accoppiamento.mjs';
import { codifica, creaLettore } from '../src/remoto/filo.mjs';

const BINDING = typeof process.env.TALOS_IROH_BINDING === 'string' && process.env.TALOS_IROH_BINDING ? process.env.TALOS_IROH_BINDING : null;
const iroh = BINDING && existsSync(BINDING) ? createRequire(import.meta.url)(BINDING) : null;
const salta = iroh ? false : 'binding iroh non presente (TALOS_IROH_BINDING non dato o file assente)';

const HU = fileURLToPath(new URL('..', import.meta.url));
const FORNITORE = pathToFileURL(join(HU, 'tests', 'aiuto', 'fornitore-finto-registra.mjs')).href;
const PONTE = pathToFileURL(join(HU, 'tests', 'aiuto', 'ponte-iroh-di-prova.mjs')).href;
const MESSAGGIO_FISSO = 'Messaggio fisso della prova: elenca i file della cartella.';
const MODELLO = 'openai/gpt-5-mini';
const dormi = (ms) => new Promise((r) => { setTimeout(r, ms); });
const comeByte = (t) => Array.from(Buffer.from(t, 'utf8'));
const portaLibera = () => new Promise((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

async function avviaServer(serviti, radice, corpi) {
  const casa = join(radice, 'casa');
  const porta = await portaLibera();
  const gettone = `r224p${'y'.repeat(40)}`;
  const indirizzi = join(radice, `pc-${porta}.json`);
  const env = { ...process.env, APPDATA: join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: join(casa, 'AppData', 'Local'), USERPROFILE: casa, HOME: casa,
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_SESSIONS_DIR: join(radice, 'sessions'),
    TALOS_HARNESS_UI_PROJECT_DIRS: join(radice, 'workspace'), TALOS_DESKTOP_DATA_DIR: join(radice, 'desktop'), TALOS_HARNESS_UI_WORKFLOW_DIR: join(radice, 'workflows'),
    TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_CREDENTIAL_STORE: 'memory', TALOS_SCRATCH_DIR: join(radice, 'scratch'), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin',
    TALOS_PROVA_CORPI: corpi, TALOS_PROVA_IROH_VERO: BINDING, TALOS_PROVA_IROH_INDIRIZZI: indirizzi, TALOS_REMOTE_PC_NAME: 'PC di prova' };
  for (const k of ['TALOS_HARNESS_UI_TOKEN', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'HF_TOKEN', 'TALOS_OWNER_RUNTIME_MODULE',
    'TALOS_IROH_BINDING', 'https_proxy', 'http_proxy', 'HTTPS_PROXY', 'HTTP_PROXY']) delete env[k];
  const figlio = spawn(process.execPath, ['--import', FORNITORE, '--import', PONTE, 'server.mjs'], { cwd: HU, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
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
  /* la finestra del PC: solo per ciò che sul PC fa la persona (chiave, remoto acceso, conferma del codice, cartella consentita) */
  const finestra = async (percorso, metodo = 'GET', corpo) => {
    const r = await fetch(base + percorso, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo),
      headers: { origin: base, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', Cookie: `talos_token=${gettone}` } });
    const testo = await r.text();
    let json = null;
    try { json = JSON.parse(testo); } catch { /* non JSON */ }
    return { status: r.status, testo, data: json?.data };
  };
  const chiave = await finestra('/api/v1/providers/openrouter/key', 'POST', { key: `sk-or-v1-${'0'.repeat(64)}` });
  assert.equal(chiave.status, 200, `chiave finta: ${chiave.testo}`);
  return { finestra, ferma, indirizzi, log: () => scritto };
}

/** L'indirizzo del PC che il binding della prova ha scritto dopo il `bind`. */
async function indirizzoDelPc(file) {
  for (let i = 0; i < 200 && !existsSync(file); i += 1) await dormi(50);
  const { id, diretti } = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(diretti.length > 0, 'il PC ha almeno un indirizzo diretto');
  return new iroh.EndpointAddr(iroh.EndpointId.fromString(id), null, diretti);
}

/** Uno stream del filo: manda e riceve messaggi (`filo.mjs`), gli eventi delle iscrizioni da parte. */
async function filo(ep, indirizzo, alpn) {
  const conn = await ep.connect(indirizzo, comeByte(alpn));
  const bi = await conn.openBi();
  const lettore = creaLettore();
  const pronti = [];
  const eventi = [];
  const attese = new Map();
  let chiuso = false;
  const ricevi = async () => {
    while (!pronti.length) {
      const pezzo = await bi.recv.read(65536);
      if (pezzo == null) return null;
      pronti.push(...lettore.aggiungi(pezzo));
    }
    return pronti.shift();
  };
  const manda = (m) => bi.send.writeAll(Array.from(codifica(m)));
  let numero = 0;
  /* il lavoro: un lettore in sottofondo smista risposte ed eventi */
  const avviaLettura = () => {
    void (async () => {
      for (;;) {
        const m = await ricevi().catch(() => null);
        if (!m) { chiuso = true; for (const a of attese.values()) a.rifiuta(new Error('filo chiuso')); return; }
        if (m.t === 'evt') { eventi.push(m); continue; }
        const a = attese.get(m.n);
        if (a) { attese.delete(m.n); a.risolvi(m); }
      }
    })();
  };
  const richiesta = async (op, args = {}) => {
    if (chiuso) throw new Error('filo chiuso');
    numero += 1;
    const n = `n-${String(numero).padStart(7, '0')}`;
    const risposta = new Promise((risolvi, rifiuta) => { attese.set(n, { risolvi, rifiuta }); });
    await manda({ t: 'req', n, op, args });
    const r = await risposta;
    if (!r.ok) throw Object.assign(new Error(`${op}: ${r.code} ${r.message ?? ''}`), { code: r.code });
    return r.data;
  };
  return { conn, ricevi, manda, avviaLettura, richiesta, eventi };
}

/** Il telefono: accoppiato una volta col codice, poi una connessione di lavoro per vita del server. La sua chiave resta la stessa. */
async function telefono(t, chiaveSegreta) {
  const b = iroh.Endpoint.builder();
  iroh.presetMinimal(b);
  b.relayMode(iroh.RelayMode.disabled());
  b.secretKey(Array.from(chiaveSegreta));
  const ep = await b.bind();
  t.after(async () => { await ep.close().catch(() => {}); });
  return ep;
}

async function accoppia(ep, server) {
  const acceso = await server.finestra('/api/v1/remote/settings', 'POST', { acceso: true, relay: { modo: 'proprio', url: 'https://relay.prova.invalid' } });
  assert.equal(acceso.status, 200, `remoto acceso: ${acceso.testo}`);
  const qr = await server.finestra('/api/v1/remote/pair', 'POST', {});
  assert.equal(qr.status, 200, `QR: ${qr.testo}`);
  const indirizzo = await indirizzoDelPc(server.indirizzi);
  const p = await filo(ep, indirizzo, ALPN_ACCOPPIAMENTO);
  await p.manda({ t: 'pair.hello', gettone: qr.data.gettone, nome: 'Pad di prova' });
  assert.equal((await p.ricevi())?.t, 'pair.code');
  const attesa = (await server.finestra('/api/v1/remote')).data.attese[0];
  const ok = await server.finestra(`/api/v1/remote/pair/${attesa.id}/confirm`, 'POST', {});
  assert.equal(ok.status, 200, ok.testo);
  const fatto = await p.ricevi();
  assert.equal(fatto?.t, 'pair.ok');
  await p.conn.close?.(0n, comeByte('DONE'))?.catch?.(() => {});
  return { indirizzo, dispositivo: fatto.dispositivo.id };
}

async function lavoro(ep, indirizzo) {
  const w = await filo(ep, indirizzo, ALPN_LAVORO);
  w.avviaLettura();
  return w;
}

/* aspetta la fine del giro, letta dal telefono (`sessions.list`); se il giro chiede un sì, lo dà dal telefono (con l'ambito se c'è) */
async function giroFinito(w, sessionId, { ambito } = {}) {
  const inizio = Date.now();
  const risposte = [];
  while (Date.now() - inizio < 60_000) {
    const attesa = (await w.richiesta('session.pending', { sessionId }))?.pending ?? null;
    if (attesa?.tipo === 'approvazione') {
      let data = null;
      if (ambito) data = await w.richiesta('session.approve', { sessionId, corpo: { requestId: attesa.requestId, approvato: true, ambito } }).catch(() => null);
      if (!data) await w.richiesta('session.approve', { sessionId, corpo: { requestId: attesa.requestId, approvato: true } });
      risposte.push(data ? ambito : 'una volta');
    } else {
      const voce = ((await w.richiesta('sessions.list'))?.items ?? []).find((v) => v.sessionId === sessionId);
      if (voce?.conclusa === true && voce.fineGiroAlle && (!voce.inizioGiroAlle || voce.fineGiroAlle >= voce.inizioGiroAlle)) return risposte;
    }
    await dormi(100);
  }
  throw new Error(`il giro di ${sessionId} non finisce`);
}

const corpiScritti = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)) : []);

/* come la prova fissa 1: il primo corpo col flusso che porta il messaggio fisso; numero della sessione e chiave della cache come segnaposto */
function primaRichiesta(file, da, sessionId) {
  const corpo = corpiScritti(file).slice(da).map((r) => r.corpo).find((c) => c.includes(MESSAGGIO_FISSO.slice(0, 30)) && JSON.parse(c).stream === true);
  assert.ok(corpo, `nessuna richiesta al modello per ${sessionId}`);
  const chiaveDellaCache = `talos-s-${createHash('sha256').update(sessionId).digest('hex')}`.slice(0, 64);
  assert.ok(corpo.includes(chiaveDellaCache), 'la richiesta porta la chiave della cache di questa chat');
  return corpo.split(chiaveDellaCache).join('<chiave-della-sessione>').split(sessionId).join('<sessione>');
}

/* le impostazioni della riga della sessione (`sessions.list`) che una chat nuova non deve ereditare */
const IMPOSTAZIONI = ['modello', 'reasoning', 'permessi', 'permessiPerAttrezzo', 'modalitaOperativa', 'fasciaVeloce', 'modelloPlanner'];
const impostazioniDellaRiga = (riga) => Object.fromEntries(IMPOSTAZIONI.filter((k) => riga && Object.hasOwn(riga, k)).map((k) => [k, riga[k] ?? null]));

async function cartellaDelTelefono(w) {
  const voce = ((await w.richiesta('projects.list'))?.items ?? []).find((c) => c?.nome === 'workspace' || /workspace$/u.test(String(c?.nome ?? '')));
  assert.ok(voce?.cartellaId, 'il PC offre la cartella di lavoro al telefono');
  return voce.cartellaId;
}

/* la chat che usa tutto, dal telefono */
async function chatCheUsaTutto(w, cartellaId, radice) {
  const fuori = join(radice, 'fuori');
  const aperta = await w.richiesta('session.start', { corpo: { cartellaId, modello: MODELLO,
    consegna: `Scrivi la nota fuori. ATTREZZO:scrivi:${JSON.stringify({ percorso: join(fuori, 'nota-telefono.txt'), contenuto: 'scritta fuori dalla cartella' })}` } });
  const id = aperta.sessionId;
  assert.ok(id, 'la chat è nata dal telefono');
  const usate = { si: await giroFinito(w, id, { ambito: 'cartella' }) };
  await w.richiesta('session.settings', { sessionId: id, corpo: { modello: 'anthropic/claude-sonnet-4.5', reasoning: { effort: 'high' }, permessi: 'Read only',
    modalitaOperativa: 'piano', permessiPerAttrezzo: { shell: 'nega' } } });
  await w.richiesta('session.send', { sessionId: id, corpo: { messaggio: `Guarda la pagina. ATTREZZO:elenca:${JSON.stringify({ percorso: '.' })}`,
    paginaBrowser: { url: 'https://example.com/prova', titolo: 'Pagina di prova', via: 'vivo' } } });
  usate.secondo = await giroFinito(w, id, { ambito: 'cartella' });
  for (let giro = 1; giro <= 6; giro += 1) {
    await w.richiesta('session.send', { sessionId: id, corpo: { messaggio: `Giro in più numero ${giro}: ${'parole della chat di prima '.repeat(1200)}` } });
    await giroFinito(w, id);
  }
  const compatta = await w.richiesta('session.compact', { sessionId: id, corpo: {} });
  usate.compattazione = compatta?.compattato === true ? 'compattata' : compatta?.motivo;
  await w.richiesta('session.send', { sessionId: id, corpo: { messaggio: 'Continua dopo il riassunto.' } });
  await giroFinito(w, id);
  return usate;
}

test('PRIMA-RICHIESTA-PONTE-01: dal telefono collegato con iroh, dopo una chat che ha usato tutto, la prima richiesta di una chat nuova è quella di un programma appena aperto', { skip: salta, timeout: 300_000 }, async (t) => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-r224-ponte-'));
  const serviti = [];
  t.after(async () => {
    for (const ferma of serviti) await ferma();
    await rimuoviCartellaDiProvaAttesa(radice);
  });
  for (const d of ['casa', 'sessions', 'workspace', 'fuori']) mkdirSync(join(radice, d), { recursive: true });
  writeFileSync(join(radice, 'fuori', 'nota.txt'), 'nota fuori dalla cartella\n');
  writeFileSync(join(radice, 'workspace', 'leggimi.txt'), 'un file del progetto\n');
  const corpi = join(radice, 'corpi.jsonl');
  const chiaveDelTelefono = Uint8Array.from(iroh.SecretKey.generate().toBytes());
  const ep = await telefono(t, chiaveDelTelefono);
  const nuova = async (w, cartellaId) => {
    const da = corpiScritti(corpi).length;
    const { sessionId } = await w.richiesta('session.start', { corpo: { cartellaId, consegna: MESSAGGIO_FISSO, modello: MODELLO } });
    await giroFinito(w, sessionId);
    const riga = ((await w.richiesta('sessions.list'))?.items ?? []).find((v) => v.sessionId === sessionId);
    return { corpo: primaRichiesta(corpi, da, sessionId), impostazioni: impostazioniDellaRiga(riga) };
  };

  // vita 1: il telefono si accoppia col codice, la persona gli consente la cartella dal PC; una chat che usa tutto, poi la chat B
  const prima = await avviaServer(serviti, radice, corpi);
  const unoA = await accoppia(ep, prima);
  const consentita = await prima.finestra(`/api/v1/remote/phones/${unoA.dispositivo}/folders`, 'POST', { percorso: join(radice, 'workspace') });
  assert.equal(consentita.status, 200, consentita.testo);
  const w1 = await lavoro(ep, unoA.indirizzo);
  const cartellaId = await cartellaDelTelefono(w1);
  const usate = await chatCheUsaTutto(w1, cartellaId, radice);
  assert.deepEqual(usate.si, ['cartella'], 'la chat del telefono ha detto sì per la sessione alla cartella di fuori');
  assert.equal(usate.compattazione, 'compattata', 'la chat del telefono è stata compattata davvero');
  /* la pagina del Browser mandata dal telefono non arriva al modello: è la pagina della finestra del PC (`http-app.mjs` `requirePaginaBrowser`) */
  assert.ok(!corpiScritti(corpi).some((r) => r.corpo.includes('example.com/prova')), 'la pagina del Browser del telefono non entra nelle richieste');
  const b = await nuova(w1, cartellaId);
  await prima.ferma();

  // vita 2: lo stesso programma appena aperto sugli stessi dati; lo stesso telefono (la stessa chiave), che il PC nuovo riaccoppia
  const seconda = await avviaServer(serviti, radice, corpi);
  const dueA = await accoppia(ep, seconda);
  const w2 = await lavoro(ep, dueA.indirizzo);
  const c = await nuova(w2, await cartellaDelTelefono(w2));
  await seconda.ferma();

  assert.ok(b.corpo.length > 1000, 'il corpo intero, non un pezzo');
  assert.equal(b.corpo, c.corpo, 'telefono dal ponte: la prima richiesta della chat nuova porta qualcosa della chat di prima');
  /* e ciò che non va nel corpo (il permesso per attrezzo decide solo al momento dell'uso): la riga della chat nuova che il telefono legge */
  assert.ok(Object.keys(b.impostazioni).length >= 4, 'la riga della sessione porta le impostazioni');
  assert.deepEqual(b.impostazioni, c.impostazioni, 'telefono dal ponte: la chat nuova eredita impostazioni dalla chat di prima');
});
