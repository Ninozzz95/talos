import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import test, { mock } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * PROVA ORO del registro delle sessioni (decisione owner 18/12/2026, riga 310: i file giganti si dividono, il secondo è
 * session-registry.mjs). Stesso stile di oro-http-rotte.test.mjs: fotografa il comportamento di OGGI visto da fuori, così
 * dopo il taglio si vede subito se qualcosa è cambiato.
 *
 * - Le fotografie stanno in tests/oro/registro-sessioni.json, una riga per passo: il diff dice scenario e passo.
 * - TALOS_ORO_RISCRIVI=1 riscrive il file (mai in CI).
 * - TALOS_ORO_REGISTRO=<percorso> prova un altro modulo al posto di src/session-registry.mjs (serve ai mutanti).
 * - TALOS_ORO_ADATTATORE=<percorso> lo stesso per src/runtime-owner-adapter.mjs, che scrive il consumo delle richieste.
 *
 * Cosa fotografa:
 *   export     : i nomi esportati, il tipo, gli argomenti, il valore delle costanti; i metodi dell oggetto registro.
 *   funzioni   : le funzioni pure esportate, su una tabella fissa di eventi.
 *   scenari    : vita di una sessione col motore finto (eventi in ordine, righe sul disco, riavvio) e un giro col motore
 *                vero e il MODELLO finto (una risposta scritta qui, nessuna rete).
 *   ignota / conclusa / inCorso : OGNI metodo del registro chiamato col solo id, su una sessione che non esiste, su una
 *                conclusa e su una al lavoro: esito o errore, eventi nuovi, righe nuove sul disco.
 *
 * Nessuna rete e nessun processo: fetch e child_process sono finti e segnano chi li chiama. Cartelle temporanee, home e
 * configurazione git finte, orologio fermo. Id, impronte, percorsi e orari veri escono normalizzati.
 */

const QUI = fileURLToPath(new URL('.', import.meta.url));
const RADICE_UI = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]+$/, '');
const PERCORSO_ORO = join(QUI, 'oro', 'registro-sessioni.json');
const PERCORSO_MODULO = process.env.TALOS_ORO_REGISTRO || join(RADICE_UI, 'src', 'session-registry.mjs');
const PERCORSO_ADATTATORE = process.env.TALOS_ORO_ADATTATORE || join(RADICE_UI, 'src', 'runtime-owner-adapter.mjs');
const RISCRIVI = process.env.TALOS_ORO_RISCRIVI === '1' && !process.env.CI;
const ADESSO = Date.UTC(2030, 0, 1);
const IGNOTA = 'sessione-che-non-esiste';
const TESTO_MASSIMO = 400;

const RADICE = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-oro-registro-')));
const CASA = join(RADICE, 'casa');
mkdirSync(CASA, { recursive: true });
writeFileSync(join(CASA, 'gitconfig'), '');
/* A repository of its own with one skill: a relative folder must not be looked up from where the tests were started, or the photo
 * counts the skills of this repository (one in the private tree, none in the public one). */
const CON_UNA_SKILL = join(RADICE, 'con-una-skill');
mkdirSync(join(CON_UNA_SKILL, '.git'), { recursive: true });
mkdirSync(join(CON_UNA_SKILL, '.claude', 'skills', 'finta'), { recursive: true });
writeFileSync(join(CON_UNA_SKILL, '.claude', 'skills', 'finta', 'SKILL.md'), '---\nname: finta\ndescription: skill finta\n---\n\nNiente.\n');
Object.assign(process.env, {
  HOME: CASA, USERPROFILE: CASA, APPDATA: join(CASA, 'appdata'), LOCALAPPDATA: join(CASA, 'localappdata'),
  XDG_CONFIG_HOME: join(CASA, 'config'), GIT_CONFIG_GLOBAL: join(CASA, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
});
delete process.env.TALOS_ATTREZZI_DIFFERITI;

/* ---------- niente processi e niente rete ---------- */

const chiesti = [];
const processiVeri = {};
const fetchVero = globalThis.fetch;
function spegniProcessiERete() {
  for (const nome of ['spawn', 'exec', 'execFile', 'fork', 'spawnSync', 'execSync', 'execFileSync']) {
    processiVeri[nome] = childProcess[nome];
    childProcess[nome] = (comando) => {
      chiesti.push(`${nome} ${basename(String(comando))}`);
      throw Object.assign(new Error('prova oro: nessun processo'), { code: 'ENOENT' });
    };
  }
  syncBuiltinESMExports();
  globalThis.fetch = async (indirizzo) => {
    chiesti.push(`fetch ${String(indirizzo?.url ?? indirizzo).split('?')[0]}`);
    throw new Error('prova oro: nessuna rete');
  };
}
function riaccendi() {
  Object.assign(childProcess, processiVeri);
  syncBuiltinESMExports();
  globalThis.fetch = fetchVero;
}

/* ---------- normalizzazione ---------- */

function creaNormalizzatore() {
  const nomi = new Map();
  const nomeDi = (specie, valore) => {
    const chiave = `${specie}:${valore}`;
    if (!nomi.has(chiave)) nomi.set(chiave, `<${specie}-${[...nomi.keys()].filter((k) => k.startsWith(`${specie}:`)).length + 1}>`);
    return nomi.get(chiave);
  };
  const radici = [[RADICE, '<tmp>'], [RADICE_UI, '<ui>'], [process.cwd(), '<cwd>']]
    .flatMap(([vera, segno]) => [vera, vera.split('\\').join('/'), JSON.stringify(vera).slice(1, -1), encodeURI(vera.split('\\').join('/'))].map((v) => [v, segno]))
    .sort((a, b) => b[0].length - a[0].length);
  const testo = (valore) => {
    let t = valore;
    for (const [vera, segno] of radici) {
      for (let da = t.toLowerCase().indexOf(vera.toLowerCase()); da >= 0; da = t.toLowerCase().indexOf(vera.toLowerCase())) {
        t = t.slice(0, da) + segno + t.slice(da + vera.length);
      }
    }
    t = t.replace(/<(?:tmp|ui|cwd)>[^\s"'`<>|*?]*/g, (p) => p.replace(/\\+/g, '/'));
    t = t.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (v) => nomeDi('id', v));
    t = t.replace(/\b[0-9a-f]{64}\b/gi, (v) => nomeDi('impronta', v));
    /* il recinto dei dati ha un id casuale: apertura e chiusura devono restare uguali fra loro */
    t = t.replace(/(TALOS_DATA id=)([0-9a-f]{12})\b/g, (_, prima, v) => prima + nomeDi('recinto', v));
    t = t.replace(/\b\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z\b/g, (v) => (v.startsWith('2030-01-01T') ? v : '<ora-vera>'));
    return t.length > TESTO_MASSIMO ? `${t.slice(0, TESTO_MASSIMO)}... <${t.length} caratteri>` : t;
  };
  const valore = (v, visti = new Set()) => {
    if (v === undefined) return '<undefined>';
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'string') return testo(v);
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return `<${v}>`;
      return v > 1.6e12 && v < 1.89e12 ? '<ms-veri>' : v;
    }
    if (typeof v === 'function') return '<funzione>';
    if (typeof v !== 'object') return `<${typeof v}>`;
    if (visti.has(v)) return '<giro>';
    const dentro = new Set(visti).add(v);
    if (v instanceof Error) return erroreIn(v);
    if (Array.isArray(v)) return v.map((x) => valore(x, dentro));
    if (v instanceof Date) return testo(v.toISOString());
    if (ArrayBuffer.isView(v)) return `<${v.constructor.name} ${v.byteLength}>`;
    if (v instanceof Map) return { '<Map>': [...v].map((x) => valore(x, dentro)) };
    if (v instanceof Set) return { '<Set>': [...v].map((x) => valore(x, dentro)) };
    const nome = v.constructor?.name;
    if (nome && nome !== 'Object') return `<${nome}>`;
    /* il testo di sistema cambia con ogni ritocco al prompt e non è del registro: resta solo che c era */
    if (v.role === 'system' && typeof v.content === 'string') return { ...valore({ ...v, content: '' }, dentro), content: '<testo di sistema>' };
    const uscita = {};
    for (const chiave of Object.keys(v)) uscita[testo(chiave)] = valore(v[chiave], dentro);
    /* le istruzioni contengono la cartella temporanea della corsa: la loro impronta cambia ogni volta */
    if (/^[0-9a-f]{12}$/.test(uscita.istruzioni)) uscita.istruzioni = '<impronta-istruzioni>';
    return uscita;
  };
  const erroreIn = (e) => ({ '<errore>': e?.name ?? typeof e, ...(e?.code !== undefined ? { code: valore(e.code) } : {}), message: testo(String(e?.message ?? e)) });
  return { testo, valore, erroreIn };
}

/* ---------- il motore finto ---------- */

const PER_CHIAMATA = (n) => `c${n}`;
const STORIA = (n) => Array.from({ length: n }, (_, i) => [
  { role: 'user', content: `domanda ${i + 1}` }, { role: 'assistant', content: `risposta ${i + 1}` },
]).flat();

/* Il motore resta fermo finché la prova non lo conclude; lo stop lo chiude come il kernel vero (RunError «fermato»). */
function motoreFinto() {
  const giri = [];
  return {
    giri,
    avviaSessioneFn(input) {
      let risolvi;
      const promessa = new Promise((ok) => { risolvi = ok; });
      const n = giri.length + 1;
      const giro = {
        input, n,
        emetti: (evento) => input.onEvento(evento),
        concludi(risposta = `risposta ${n}`, storia = STORIA(n)) {
          input.onEvento({ type: 'TextMessageStart', messageId: `m${n}`, role: 'assistant' });
          input.onEvento({ type: 'TextMessageContent', messageId: `m${n}`, delta: risposta });
          input.onEvento({ type: 'TextMessageEnd', messageId: `m${n}` });
          input.onEvento({ type: 'RunFinished', threadId: 't1', runId: `r${n}` });
          risolvi({ ok: true, esito: { comeFinita: 'concluso', messaggiFinali: storia } });
        },
        fallisci(message = 'guasto finto', code = 'GUASTO') {
          input.onEvento({ type: 'RunError', message, code });
          risolvi({ ok: false, errore: message });
        },
        abbandona: () => risolvi({ ok: false }),
      };
      giri.push(giro);
      input.segnaleStop?.addEventListener('abort', () => {
        input.onEvento({ type: 'RunError', message: 'Fermato', code: 'fermato' });
        risolvi({ ok: true, esito: { comeFinita: 'fermato', messaggiFinali: [...(input.messaggiIniziali ?? [{ role: 'user', content: `domanda ${n}` }]), { role: 'assistant', content: 'lasciata a metà' }] } });
      }, { once: true });
      input.onEvento({ type: 'RunStarted', threadId: 't1', runId: `r${n}` });
      return promessa;
    },
  };
}

/* ---------- le scritture ancora in volo ---------- */

/* Su un disco lento i file tacciono anche mentre una scrittura è in corso: si contano le operazioni aperte (un file aperto vale fino
   alla sua chiusura), e la quiete comincia solo quando non ce n è più nessuna (GitHub, 30/12). */
let inVolo = 0;
const discoVero = {};
function contaLeScritture() {
  for (const [nome, vera] of Object.entries(fs.promises)) {
    if (typeof vera !== 'function' || nome === 'watch') continue;
    discoVero[nome] = vera;
    fs.promises[nome] = async (...argomenti) => {
      inVolo += 1;
      let tenuto = false;
      try {
        const esito = await vera.apply(fs.promises, argomenti);
        if (nome === 'open') {
          tenuto = true;
          esito.once('close', () => { inVolo -= 1; });
        }
        return esito;
      } finally { if (!tenuto) inVolo -= 1; }
    };
  }
  syncBuiltinESMExports();
}
function smettiDiContare() {
  Object.assign(fs.promises, discoVero);
  syncBuiltinESMExports();
}

/* ---------- il banco: un registro nuovo con le sue cartelle ---------- */

let numeroBanco = 0;
function apriBanco(crea) {
  numeroBanco += 1;
  const base = join(RADICE, `banco-${numeroBanco}`);
  const cartella = join(base, 'progetto');
  const store = join(base, 'store');
  mkdirSync(join(cartella, 'src'), { recursive: true });
  mkdirSync(store, { recursive: true });
  writeFileSync(join(cartella, 'README.md'), '# progetto finto\n');
  writeFileSync(join(cartella, 'src', 'app.js'), 'export const uno = 1;\n');
  const aperti = [];
  const chiamateOspite = [];
  const segna = (nome, esito) => async (...argomenti) => { chiamateOspite.push([nome, ...argomenti.filter((a) => typeof a !== 'function')]); return esito; };
  const banco = {
    base, cartella, store, chiamateOspite,
    nuovo(opzioni = {}) {
      const motore = motoreFinto();
      const registro = crea({
        cartellaStore: store, modello: 'finto/modello', chiave: 'chiave-finta',
        avviaSessioneFn: motore.avviaSessioneFn,
        preparaEsecuzioneFn(taskId) {
          if (taskId !== 'task-vero') throw Object.assign(new Error(`Task non ammesso: ${taskId}`), { name: 'TaskCatalogError', code: 'TASK_NOT_FOUND' });
          return { cartella, comandoProva: 'npm test', task: { id: taskId, consegna: 'consegna del task' } };
        },
        cartelleProgetto: [{ id: '0', percorso: cartella, nome: 'progetto' }],
        guardaWorkspaceFn: () => () => {},
        cartelleFrequentiFn: () => [],
        rivelaInEsploraFileFn: segna('rivela', { ok: true }),
        apriFileConProgrammaPredefinitoFn: segna('apri', { ok: true }),
        apriInEsploraFileFn: segna('esplora', { ok: true }),
        eseguiComandoDirettoFn: segna('comando', { codice: 0, uscita: 'uscita finta', testo: 'uscita finta' }),
        eseguiComandoDellaProvaFn: segna('prova', { codice: 0, uscita: 'prova finta', testo: 'prova finta' }),
        chiediSeguitiFn: segna('seguiti', []),
        rispondiALatoFn: segna('a lato', { ok: false }),
        riassumiPerCompattazioneFn: async () => ({ scelta: { role: 'assistant', content: '## Riassunto\nriassunto finto' }, finishReason: 'stop', usage: null }),
        fetchModelloFn: () => globalThis.fetch,
        fidaSkillDelProgettoFn: async ({ cartella: chiesta, ...resto }) => (await import('../src/skill-registry.mjs'))
          .fidaSkillDelProgetto({ ...resto, cartella: typeof chiesta === 'string' ? resolve(CON_UNA_SKILL, chiesta) : chiesta }),
        riassuntoDiFineGiro: false,
        cartellaMemoria: join(base, 'memoria'), cartellaNote: join(base, 'note'), cartellaAttivita: join(base, 'attivita'),
        cartellaForge: join(base, 'forge'), cartellaTrustHook: join(base, 'fiducia-hook'), cartellaTrustMcp: join(base, 'fiducia-mcp'),
        cartellaTrustPlugin: join(base, 'fiducia-plugin'), cartellaTrustSkill: join(base, 'fiducia-skill'),
        ...opzioni,
      });
      aperti.push({ registro, motore });
      return { registro, motore };
    },
    righe: (sessionId) => {
      const percorso = join(store, `${sessionId}.jsonl`);
      return existsSync(percorso) ? readFileSync(percorso, 'utf8').split('\n').filter(Boolean).map((r) => { try { return JSON.parse(r); } catch { return { '<riga rotta>': r }; } }) : null;
    },
    archivio: () => alberoDi(store),
    async chiudi() {
      for (const { registro, motore } of aperti) {
        for (const giro of motore.giri) giro.abbandona();
        await conTetto(() => registro.chiudi({ attesaMassimaMs: 1_000 }), 2_000);
      }
      rimuoviCartellaDiProva(base);
    },
  };
  return banco;
}

const aspetta = (ms) => new Promise((ok) => setTimeout(ok, ms));

function alberoDi(cartella, prefisso = '') {
  if (!existsSync(cartella)) return [];
  return readdirSync(cartella, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((v) => (v.isDirectory() ? [`${prefisso}${v.name}/`, ...alberoDi(join(cartella, v.name), `${prefisso}${v.name}/`)] : [`${prefisso}${v.name}`]));
}
function pesoDi(cartella) {
  return alberoDi(cartella).filter((p) => !p.endsWith('/')).map((p) => { try { return `${p}:${statSync(join(cartella, p)).size}`; } catch { return p; } }).join('|');
}

/* Aspetta che eventi e file smettano di muoversi: cinque giri uguali di fila, senza scritture in volo. Conta i giri, perché l orologio è fermo. */
async function quiete(banco, registro, ids = []) {
  let prima = null;
  let uguali = 0;
  for (let i = 0; i < 2_000 && uguali < 5; i += 1) {
    await aspetta(6);
    const ora = `${pesoDi(banco.base)}#${ids.map((id) => registro.esporta(id)?.eventi.length ?? '-').join(',')}`;
    uguali = ora === prima && inVolo === 0 ? uguali + 1 : 0;
    prima = ora;
  }
}

/* Un disco lento può tacere più di cinque giri prima di scrivere: qui si aspetta la riga attesa, poi la quiete.
   Senza, il conto di partenza è corto e le righe di prima finiscono addosso al metodo in prova (GitHub, 30/12). */
async function rigaSulDisco(banco, id, tipo) {
  for (let i = 0; i < 2_000; i += 1) {
    if (banco.righe(id)?.some((r) => (r.tipo ?? r.type) === tipo)) return;
    await aspetta(6);
  }
  assert.fail(`la riga ${tipo} non è mai arrivata sul disco`);
}

/* «In attesa» vuol dire che il metodo aspetta qualcuno, non il disco: finché una scrittura è in volo il tempo non scade. */
async function conTetto(fn, ms) {
  let timer;
  try {
    return await Promise.race([
      (async () => ({ esito: await fn() }))().catch((errore) => ({ errore })),
      new Promise((ok) => { let giri = 0; const scade = () => { giri += 1; if (inVolo > 0 && giri < 200) timer = setTimeout(scade, 50); else ok({ inAttesa: true }); }; timer = setTimeout(scade, ms); }),
    ]);
  } finally { clearTimeout(timer); }
}

/* ---------- export e forma ---------- */

function formaDi(valore, n) {
  if (typeof valore === 'function') return `${valore.constructor.name}(${valore.length})`;
  return { tipo: Array.isArray(valore) ? 'array' : typeof valore, ...(valore && typeof valore === 'object' ? { congelato: Object.isFrozen(valore) } : {}), valore: n.valore(valore) };
}

function fotoExport(modulo) {
  const n = creaNormalizzatore();
  const foto = {};
  for (const nome of Object.keys(modulo).sort()) foto[nome] = formaDi(modulo[nome], n);
  return foto;
}

async function fotoMetodi(modulo) {
  const banco = apriBanco(modulo.createSessionRegistry);
  try {
    const { registro } = banco.nuovo();
    const n = creaNormalizzatore();
    const foto = { '<oggetto congelato>': Object.isFrozen(registro) };
    for (const nome of Object.keys(registro).sort()) foto[nome] = formaDi(registro[nome], n);
    return foto;
  } finally { await banco.chiudi(); }
}

/* ---------- funzioni pure ---------- */

const EVENTI = Object.freeze([
  { type: 'RunStarted', threadId: 't1', runId: 'r1' },
  { type: 'CUSTOM', name: 'talos.messaggio-utente', value: { testo: 'fai la prova' } },
  { type: 'ReasoningMessageStart', messageId: 'p1' },
  { type: 'ReasoningMessageContent', messageId: 'p1', delta: 'penso' },
  { type: 'ReasoningMessageEnd', messageId: 'p1' },
  { type: 'TextMessageStart', messageId: 'm1', role: 'assistant' },
  { type: 'TextMessageContent', messageId: 'm1', delta: 'Guardo ' },
  { type: 'TextMessageContent', messageId: 'm1', delta: 'il file.' },
  { type: 'TextMessageEnd', messageId: 'm1' },
  { type: 'ToolCallStart', toolCallId: 'c1', toolCallName: 'shell' },
  { type: 'ToolCallArgs', toolCallId: 'c1', delta: '{"comando":"npm test"}' },
  { type: 'ToolCallEnd', toolCallId: 'c1' },
  { type: 'ToolCallResult', toolCallId: 'c1', content: 'codice 0\nok' },
  { type: 'ToolCallStart', toolCallId: 'c2', toolCallName: 'scrivi' },
  { type: 'ToolCallArgs', toolCallId: 'c2', delta: '{"percorso":"src/app.js","contenuto":"x"}' },
  { type: 'ToolCallEnd', toolCallId: 'c2' },
  { type: 'ToolCallResult', toolCallId: 'c2', content: 'scritto' },
  { type: 'ToolCallStart', toolCallId: 'c3', toolCallName: 'shell' },
  { type: 'ToolCallArgs', toolCallId: 'c3', delta: '{"comando":"npm run dev"}' },
  { type: 'ToolCallEnd', toolCallId: 'c3' },
  { type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, prompt_tokens_details: { cached_tokens: 100 } } }] },
  { type: 'RunFinished', threadId: 't1', runId: 'r1' },
].map((e, i) => Object.freeze({ ...e, _sequenza: i + 1 })));
const ISTANTI = new Map(EVENTI.map((e, i) => [e._sequenza, ADESSO - 60_000 + i * 1_000]));

const FUNZIONI = Object.freeze({
  usageSessioneDaEventi: (m) => m.usageSessioneDaEventi(EVENTI),
  metricheDaEventi: (m) => m.metricheDaEventi(EVENTI, { istanti: ISTANTI, adesso: ADESSO }),
  'metricheDaEventi vuoto': (m) => m.metricheDaEventi([]),
  processiDaEventi: (m) => m.processiDaEventi(EVENTI, { istanti: ISTANTI, adesso: ADESSO }),
  'guardiaDiStallo ferma da un giorno': (m) => m.guardiaDiStallo(EVENTI.slice(0, -2), { istanti: ISTANTI, adesso: ADESSO + 86_400_000 }),
  'guardiaDiStallo appena partita': (m) => m.guardiaDiStallo(EVENTI.slice(0, 5), { istanti: ISTANTI, adesso: ADESSO - 55_000 }),
  durateRagionamentoDaEventi: (m) => m.durateRagionamentoDaEventi(EVENTI, { istanti: ISTANTI }),
  ragionamentiInCorsoDaEventi: (m) => m.ragionamentiInCorsoDaEventi(EVENTI.slice(0, 4), { istanti: ISTANTI, adesso: ADESSO }),
  etaDellEvento: (m) => [m.etaDellEvento(3, { istanti: ISTANTI, adesso: ADESSO }), m.etaDellEvento(999, { istanti: ISTANTI, adesso: ADESSO })],
  consumoDellaFigliaInCloud: (m) => m.consumoDellaFigliaInCloud(EVENTI),
  registriSfondoDaEventi: (m) => m.registriSfondoDaEventi([...EVENTI, { type: 'ToolCallResult', toolCallId: 'c3', content: '', fileSfondo: 'sfondo/uno.log' }]),
  ordinaPerSequenza: (m) => m.ordinaPerSequenza([EVENTI[4], EVENTI[0], EVENTI[2]]).map((e) => e._sequenza),
  testoDelMessaggioAssistente: (m) => [m.testoDelMessaggioAssistente(EVENTI, 'm1'), m.testoDelMessaggioAssistente(EVENTI, 'assente')],
  'eventiSenzaMessaggio m1': (m) => m.eventiSenzaMessaggio(EVENTI, 'm1')?.map?.((e) => e._sequenza) ?? m.eventiSenzaMessaggio(EVENTI, 'm1'),
  posizioneDelMessaggio: (m) => [m.posizioneDelMessaggio(EVENTI, 'm1'), m.posizioneDelMessaggio(EVENTI, 'assente')],
  messaggiSenzaMessaggio: (m) => m.messaggiSenzaMessaggio(STORIA(2), { posizione: 1, ruolo: 'assistant', testo: 'risposta 2' }),
  percorsoScrittoDaEvento: (m) => [{ type: 'StateDelta', delta: [{ op: 'add', path: '/file/src/app.js', value: 'x' }] }, ...EVENTI].map((e) => m.percorsoScrittoDaEvento(e)).filter(Boolean),
  messaggiDopoUnGiroFallito: (m) => [false, true].map((turnoRifiutato) => m.messaggiDopoUnGiroFallito({ primaDelGiro: STORIA(1), archiviati: STORIA(2), turnoRifiutato })),
  raccontoDelComando: (m) => [m.raccontoDelComando({ comando: 'npm test', codice: 1, testo: 'errore' }), m.raccontoDelComando({ comando: 'x', codice: 0, testo: 'y'.repeat(20_000) }).length],
  nomeDerivatoDalCompito: (m) => [m.nomeDerivatoDalCompito('libero:0', { consegnaCorta: 'Correggi il titolo della pagina\ne poi altro' }), m.nomeDerivatoDalCompito('libero:0', null), m.nomeDerivatoDalCompito('task-vero', { consegnaCorta: 'Correggi' })],
  nomeDiNascita: (m) => [m.nomeDiNascita('task-vero', { consegna: 'Correggi il titolo' }, null), m.nomeDiNascita('delega:madre', { consegnaCorta: 'Correggi il titolo' }, 'madre'), m.nomeDiNascita('confutatore:madre', { consegnaCorta: 'Correggi il titolo' }, 'madre')],
  nomeCortoDaConsegna: (m) => m.nomeCortoDaConsegna('Per favore, correggi il titolo della pagina principale e controlla che tutte le prove siano verdi'),
  esitoFigliaPerModello: (m) => m.esitoFigliaPerModello({ stato: 'concluso', testo: 'fatto', sessionId: 'figlia' }),
  percorsoNellEsitoInvio: (m) => m.percorsoNellEsitoInvio('src/app.js'),
  fattiUscitaSfondo: (m) => m.fattiUscitaSfondo({ comando: 'npm run dev', codice: 1, uscita: 'boom', toolCallId: 'c3' }),
  modelloDellaFiglia: (m) => m.modelloDellaFiglia({ modello: 'finto/modello', provider: 'cloud', reasoning: 'high' }),
  candidatiGiudice: (m) => m.candidatiGiudice('anthropic/claude-finto'),
  origineSempreValida: (m) => [{ shell: 'persona', scrivi: 'persona' }, { shell: 3 }, 'sempre', null].map((o) => m.origineSempreValida(o, { shell: 'sempre', scrivi: 'chiedi' })),
  statoJournalNuovo: (m) => m.statoJournalNuovo(),
  'pianificaRecordDiStoria e rilettura': (m) => {
    const stato = m.statoJournalNuovo();
    const primo = m.pianificaRecordDiStoria(stato, STORIA(1), { versioneGiro: 1 });
    return { primo };
  },
  'ricostruisciStoriaDaRecord dal formato di prima': (m) => m.ricostruisciStoriaDaRecord([{ tipo: 'intestazione' }, { tipo: 'messaggi-finali', versioneGiro: 1, messaggiFinali: STORIA(2) }]),
  'storiaPerIlMotore dal formato di prima': (m) => m.storiaPerIlMotore([{ tipo: 'intestazione' }, { tipo: 'messaggi-finali', versioneGiro: 1, messaggiFinali: STORIA(2) }]),
});

function fotoFunzioni(modulo) {
  const n = creaNormalizzatore();
  const foto = {};
  for (const [nome, fn] of Object.entries(FUNZIONI)) {
    try { foto[nome] = n.valore(fn(modulo)); } catch (errore) { foto[nome] = n.erroreIn(errore); }
  }
  return foto;
}

/* ---------- scenari ---------- */

/* Quaderno dei passi: ogni passo ha un nome e una fotografia normalizzata; lo stesso id ha lo stesso nome in tutto lo scenario. */
function quaderno() {
  const n = creaNormalizzatore();
  const passi = {};
  return {
    passi,
    scrivi(nome, valore) { passi[nome] = n.valore(valore); },
    async prova(nome, fn) {
      const r = await conTetto(fn, 5_000);
      passi[nome] = r.errore ? n.erroreIn(r.errore) : r.inAttesa ? '<in attesa>' : n.valore(r.esito);
      return r.esito;
    },
  };
}
const eventiDi = (registro, id) => registro.esporta(id)?.eventi ?? null;
const formaInput = (input) => Object.fromEntries(Object.keys(input).sort().map((k) => [k, typeof input[k] === 'function' ? 'funzione' : input[k] === null ? 'null' : Array.isArray(input[k]) ? 'array' : typeof input[k]]));

const DOMANDA = [{ id: 'scelta', question: 'Quale?', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] }];

const SCENARI = {
  async 'vita: crea, eventi, fine, secondo giro, chiusura'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const nato = await q.prova('01 avvia', () => registro.avvia('task-vero'));
    const id = nato.sessionId;
    const dalVivo = [];
    const stacca = registro.iscriviti(id, (e) => dalVivo.push(e));
    q.scrivi('02 cosa riceve il motore', formaInput(motore.giri[0].input));
    q.scrivi('03 riga in elenco al lavoro', registro.elenca());
    for (const e of EVENTI.slice(5, 17)) { const { _sequenza, ...evento } = e; motore.giri[0].emetti(evento); }
    motore.giri[0].concludi();
    await quiete(banco, registro, [id]);
    q.scrivi('04 eventi dal vivo in ordine', dalVivo);
    q.scrivi('05 riga in elenco conclusa', registro.elenca());
    q.scrivi('06 righe sul disco', banco.righe(id));
    await q.prova('07 secondo giro', () => registro.resume(id, 'domanda 2'));
    q.scrivi('08 storia mandata al motore', motore.giri[1]?.input.messaggiIniziali);
    motore.giri[1]?.concludi();
    await quiete(banco, registro, [id]);
    const tardi = [];
    const staccaTardi = registro.iscriviti(id, (e) => tardi.push(e._sequenza ?? null), 10);
    q.scrivi('09 iscritto tardi dalla sequenza 10', tardi);
    staccaTardi?.();
    stacca?.();
    const primaDiStaccare = dalVivo.length;
    await q.prova('10 chiudi la sessione', () => registro.chiudiSessione(id));
    await quiete(banco, registro, [id]);
    q.scrivi('11 chi si è staccato non riceve più', { ricevutiDopo: dalVivo.length - primaDiStaccare });
    q.scrivi('12 tipi degli eventi alla fine', eventiDi(registro, id).map((e) => `${e._sequenza} ${e.type}${e.name ? ` ${e.name}` : ''}`));
    q.scrivi('13 esporta, senza eventi', { ...registro.esporta(id), eventi: '<sopra>' });
    q.scrivi('14 file nell archivio', banco.archivio());
    await q.prova('15 elimina', () => registro.elimina(id));
    await quiete(banco, registro);
    q.scrivi('16 dopo elimina', { esiste: registro.esiste(id), elenco: registro.elenca(), archivio: banco.archivio() });
  },

  async 'libera: chat senza task'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const nato = await q.prova('01 avviaLibero', () => registro.avviaLibero({ cartellaId: '0', consegna: 'Correggi il titolo', autore: 'persona' }));
    const id = nato?.sessionId;
    q.scrivi('02 cosa riceve il motore', motore.giri[0] && formaInput(motore.giri[0].input));
    motore.giri[0]?.concludi();
    await quiete(banco, registro, [id]);
    q.scrivi('03 elenco', registro.elenca());
    q.scrivi('04 righe sul disco', banco.righe(id));
  },

  async 'stop a metà giro e ripresa'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    motore.giri[0].emetti({ type: 'ToolCallStart', toolCallId: 'c1', toolCallName: 'shell' });
    motore.giri[0].emetti({ type: 'ToolCallArgs', toolCallId: 'c1', delta: '{"comando":"npm run dev"}' });
    motore.giri[0].emetti({ type: 'ToolCallEnd', toolCallId: 'c1' });
    await q.prova('01 ferma', () => registro.ferma(id));
    q.scrivi('02 segnale al motore', { interrotto: motore.giri[0].input.segnaleStop.aborted });
    await quiete(banco, registro, [id]);
    q.scrivi('03 eventi', eventiDi(registro, id));
    await q.prova('04 ferma una seconda volta', () => registro.ferma(id));
    await q.prova('05 riprendi', () => registro.resume(id, 'vai avanti'));
    q.scrivi('06 storia mandata al motore', motore.giri[1]?.input.messaggiIniziali);
    motore.giri[1]?.concludi();
    await quiete(banco, registro, [id]);
    q.scrivi('07 righe sul disco', banco.righe(id));
  },

  async 'giro fallito e ripresa'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    motore.giri[0].fallisci();
    await quiete(banco, registro, [id]);
    q.scrivi('01 eventi', eventiDi(registro, id));
    q.scrivi('02 elenco', registro.elenca());
    await q.prova('03 riprova', () => registro.resume(id, 'riprova'));
    q.scrivi('04 storia mandata al motore', motore.giri[1]?.input.messaggiIniziali);
    motore.giri[1]?.concludi();
    await quiete(banco, registro, [id]);
    q.scrivi('05 righe sul disco', banco.righe(id));
  },

  async 'coda dei messaggi durante il giro'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    await q.prova('01 accoda uno', () => registro.accodaMessaggio(id, 'primo in coda'));
    await q.prova('02 accoda due', () => registro.accodaMessaggio(id, 'secondo in coda'));
    await q.prova('03 stato', () => registro.statoCoda(id));
    await q.prova('04 togli l ultimo', () => registro.svuotaCoda(id));
    await q.prova('05 resume mentre lavora', () => registro.resume(id, 'no'));
    /* il motore vero svuota la coda dentro il giro, un messaggio alla volta */
    await q.prova('06 il motore tira il primo dalla coda', () => motore.giri[0].input.codaMessaggiFn());
    await q.prova('06 il motore trova la coda vuota', () => motore.giri[0].input.codaMessaggiFn());
    motore.giri[0].concludi();
    await quiete(banco, registro, [id]);
    q.scrivi('07 eventi', eventiDi(registro, id));
    await q.prova('08 accoda a sessione conclusa', () => registro.accodaMessaggio(id, 'tardi'));
  },

  async 'coda sul disco e dopo un riavvio'(banco, q) {
    const prima = banco.nuovo();
    const { sessionId: id } = prima.registro.avvia('task-vero');
    prima.registro.accodaMessaggio(id, 'primo in coda');
    prima.registro.accodaMessaggio(id, 'secondo in coda');
    await quiete(banco, prima.registro, [id]);
    q.scrivi('01 righe della coda sul disco', banco.righe(id).filter((r) => r.tipo === 'coda'));
    /* il primo registro resta com è, come un programma ucciso a metà giro */
    const dopo = banco.nuovo();
    await q.prova('02 ripristina', () => dopo.registro.ripristina());
    await quiete(banco, dopo.registro, [id]);
    await q.prova('03 stato della coda dopo il riavvio', () => dopo.registro.statoCoda(id));
    q.scrivi('04 giri partiti da soli', dopo.motore.giri.length);
  },

  async 'stop con la domanda aperta'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    const risposta = motore.giri[0].input.chiediDomandaFn(DOMANDA, { toolCallId: PER_CHIAMATA(1) });
    risposta?.catch?.(() => {});
    await quiete(banco, registro, [id]);
    const chiesta = eventiDi(registro, id).find((e) => e.type === 'UserQuestionRequested');
    await q.prova('01 ferma', () => registro.ferma(id));
    q.scrivi('02 in attesa subito dopo lo stop', registro.domandaInAttesa(id));
    await quiete(banco, registro, [id]);
    const alMotore = await conTetto(() => risposta, 200);
    q.scrivi('03 al motore', alMotore.inAttesa ? '<in attesa>' : alMotore.esito ?? alMotore.errore);
    await q.prova('04 risposta dopo lo stop', () => registro.rispondiDomanda(id, chiesta?.requestId, { status: 'answered', answers: { scelta: 'A' } }));
    q.scrivi('05 eventi', eventiDi(registro, id));
  },

  async 'reindirizza durante il giro'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    await q.prova('01 reindirizza', () => registro.reindirizza(id, 'cambia strada'));
    await quiete(banco, registro, [id]);
    q.scrivi('02 giri e storia', { giri: motore.giri.length, storia: motore.giri[1]?.input.messaggiIniziali });
    motore.giri[1]?.concludi();
    await quiete(banco, registro, [id]);
    q.scrivi('03 eventi', eventiDi(registro, id));
  },

  async 'approvazioni'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero', { permessiScelto: 'On request' });
    const chiedi = motore.giri[0].input.chiediApprovazioneFn;
    const chiesta = () => eventiDi(registro, id).filter((e) => e.type === 'ApprovalRequested').at(-1);
    for (const [passo, approvato, percorso] of [['01', true, 'nuovo.txt'], ['02', false, 'altro.txt']]) {
      const risposta = chiedi({ tipo: 'scrivi', percorso });
      await quiete(banco, registro, [id]);
      q.scrivi(`${passo}a chiesta`, chiesta());
      await q.prova(`${passo}b risposta ${approvato}`, () => registro.rispondiApprovazione(id, chiesta().requestId, approvato));
      await q.prova(`${passo}c al motore`, () => risposta);
    }
    await q.prova('03 risposta doppia', () => registro.rispondiApprovazione(id, chiesta().requestId, true));
    await q.prova('04 risposta che non è un sì o un no', () => registro.rispondiApprovazione(id, chiesta().requestId, 'forse'));
    const appesa = chiedi({ tipo: 'scrivi', percorso: 'terzo.txt' });
    appesa?.catch?.(() => {});
    await quiete(banco, registro, [id]);
    registro.ferma(id);
    await q.prova('05 carta aperta quando arriva lo stop', () => appesa);
    await quiete(banco, registro, [id]);
    q.scrivi('06 eventi', eventiDi(registro, id));
  },

  async 'domanda alla persona'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    const risposta = motore.giri[0].input.chiediDomandaFn(DOMANDA, { toolCallId: PER_CHIAMATA(1) });
    risposta?.catch?.(() => {});
    await quiete(banco, registro, [id]);
    const chiesta = eventiDi(registro, id).find((e) => e.type === 'UserQuestionRequested');
    q.scrivi('01 chiesta', chiesta);
    q.scrivi('02 in attesa', registro.domandaInAttesa(id));
    await q.prova('03 risposta storta', () => registro.rispondiDomanda(id, chiesta?.requestId, { status: 'boh' }));
    await q.prova('04 risposta buona', () => registro.rispondiDomanda(id, chiesta?.requestId, { status: 'answered', answers: { scelta: 'A' } }));
    await q.prova('04 risposta doppia', () => registro.rispondiDomanda(id, chiesta?.requestId, { status: 'answered', answers: { scelta: 'B' } }));
    await quiete(banco, registro, [id]);
    const alMotore = await conTetto(() => risposta, 200);
    q.scrivi('05 al motore', alMotore.inAttesa ? '<in attesa>' : alMotore.esito ?? alMotore.errore);
    q.scrivi('06 righe sul disco', banco.righe(id));
  },

  async 'nome, spillo, impostazioni, fork, messaggio tolto'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    motore.giri[0].concludi();
    await quiete(banco, registro, [id]);
    await q.prova('01 rinomina', () => registro.rinomina(id, '  Nome nuovo  '));
    await q.prova('02 rinomina vuoto', () => registro.rinomina(id, '   '));
    await q.prova('03 fissa', () => registro.fissa(id, true));
    await q.prova('04 fissa storto', () => registro.fissa(id, 'si'));
    await q.prova('05 impostazioni buone', () => registro.aggiornaImpostazioni(id, { permessi: 'Read only' }));
    await q.prova('06 impostazioni storte', () => registro.aggiornaImpostazioni(id, { permessi: 'Tutto' }));
    await q.prova('07 impostazioni ignote', () => registro.aggiornaImpostazioni(id, { inventata: 1 }));
    await q.prova('08 impostazioni correnti', () => registro.impostazioniCorrenti(id));
    const ramo = await q.prova('09 fork', () => registro.forka(id));
    await quiete(banco, registro, [id, ramo?.sessionId].filter(Boolean));
    q.scrivi('10 elenco col ramo', registro.elenca());
    for (const giro of motore.giri.slice(1)) giro.concludi();
    await quiete(banco, registro, [id, ramo?.sessionId].filter(Boolean));
    if (ramo?.sessionId) q.scrivi('11 righe del ramo', banco.righe(ramo.sessionId));
    await q.prova('12 togli un messaggio che non c è', () => registro.rimuoviMessaggio(id, 'assente'));
    await q.prova('13 togli la risposta', () => registro.rimuoviMessaggio(id, 'm1'));
    await quiete(banco, registro, [id]);
    q.scrivi('14 righe della sessione', banco.righe(id));
  },

  async 'obiettivo in un app che non li ha'(banco, q) {
    const { registro, motore } = banco.nuovo();
    const { sessionId: id } = registro.avvia('task-vero');
    motore.giri[0].concludi();
    await quiete(banco, registro, [id]);
    await q.prova('01 imposta', () => registro.impostaObiettivo(id, 'Prove tutte verdi', { autore: 'persona' }));
    await q.prova('02 stato', () => registro.statoObiettivo(id));
  },

  async 'obiettivo'(banco, q) {
    const { registro, motore } = banco.nuovo({ obiettiviNellaChat: true });
    const { sessionId: id } = registro.avvia('task-vero');
    motore.giri[0].concludi();
    await quiete(banco, registro, [id]);
    await q.prova('01 imposta', () => registro.impostaObiettivo(id, 'Prove tutte verdi', { autore: 'persona' }));
    await q.prova('02 stato', () => registro.statoObiettivo(id));
    await q.prova('03 pausa', () => registro.pausaObiettivo(id));
    await q.prova('04 togli', () => registro.togliObiettivo(id));
    await q.prova('05 stato', () => registro.statoObiettivo(id));
    await q.prova('06 vuoto', () => registro.impostaObiettivo(id, ''));
    await quiete(banco, registro, [id]);
    q.scrivi('07 righe sul disco', banco.righe(id));
  },

  async 'riavvio: conclusa, a metà, rovinata, di un altra versione'(banco, q) {
    const prima = banco.nuovo();
    const conclusa = prima.registro.avvia('task-vero').sessionId;
    prima.motore.giri[0].concludi();
    await quiete(banco, prima.registro, [conclusa]);
    await prima.registro.rinomina(conclusa, 'La conclusa');
    const aMeta = prima.registro.avvia('task-vero').sessionId;
    prima.motore.giri[1].emetti({ type: 'ToolCallStart', toolCallId: 'c1', toolCallName: 'shell' });
    const domanda = prima.motore.giri[1].input.chiediDomandaFn(DOMANDA, { toolCallId: 'c1' });
    domanda?.catch?.(() => {});
    await quiete(banco, prima.registro, [conclusa, aMeta]);
    /* il registro di prima resta com è, come un programma ucciso; sul disco si aggiunge il danno */
    const intestazione = banco.righe(conclusa)[0];
    writeFileSync(join(banco.store, 'rovinata.jsonl'), `${JSON.stringify({ ...intestazione, sessionId: 'rovinata' })}\n{"type":"RunStar`);
    writeFileSync(join(banco.store, 'futura.jsonl'), `${JSON.stringify({ ...intestazione, sessionId: 'futura', schemaVersione: 999, schemaSessione: 999, schema: 999 })}\n`);
    writeFileSync(join(banco.store, 'vuota.jsonl'), '');
    appendFileSync(join(banco.store, `${conclusa}.jsonl`), '');
    const righePrima = { conclusa: banco.righe(conclusa).length, aMeta: banco.righe(aMeta).length };

    const dopo = banco.nuovo();
    q.scrivi('01 prima di ripristinare', dopo.registro.elenca());
    await q.prova('02 ripristina', () => dopo.registro.ripristina());
    await quiete(banco, dopo.registro, [conclusa, aMeta]);
    q.scrivi('03 stato della persistenza', dopo.registro.statoPersistenza());
    /* due nate nello stesso istante (orologio fermo) e altre rovinate: l ordine qui è quello degli id casuali, quindi si riordina */
    const nomeDi = { [conclusa]: '1', [aMeta]: '2' };
    q.scrivi('04 elenco', dopo.registro.elenca().sort((a, b) => ((nomeDi[a.sessionId] ?? a.sessionId) < (nomeDi[b.sessionId] ?? b.sessionId) ? -1 : 1)));
    q.scrivi('05 eventi della conclusa', eventiDi(dopo.registro, conclusa));
    q.scrivi('06 eventi della sessione a metà', eventiDi(dopo.registro, aMeta));
    q.scrivi('07 righe aggiunte sul disco dal riavvio', { conclusa: banco.righe(conclusa).slice(righePrima.conclusa), aMeta: banco.righe(aMeta).slice(righePrima.aMeta) });
    for (const id of ['rovinata', 'futura', 'vuota']) await q.prova(`08 esporta ${id}`, () => dopo.registro.esporta(id));
    await q.prova('09 riprendi la conclusa', () => dopo.registro.resume(conclusa, 'dopo il riavvio'));
    q.scrivi('10 storia mandata al motore', dopo.motore.giri[0]?.input.messaggiIniziali);
    dopo.motore.giri[0]?.concludi('di nuovo qui', STORIA(2));
    await quiete(banco, dopo.registro, [conclusa]);
    const giriPrima = dopo.motore.giri.length;
    await q.prova('11 riprendi quella a metà', () => dopo.registro.resume(aMeta, 'continua'));
    q.scrivi('12 storia mandata al motore', dopo.motore.giri[giriPrima]?.input.messaggiIniziali);
    dopo.motore.giri[giriPrima]?.concludi('ripresa', STORIA(2));
    await quiete(banco, dopo.registro, [conclusa, aMeta]);

    const terzo = banco.nuovo();
    await terzo.registro.ripristina();
    await quiete(banco, terzo.registro, [conclusa, aMeta]);
    q.scrivi('13 secondo riavvio: gli eventi sono gli stessi', {
      conclusa: JSON.stringify(eventiDi(terzo.registro, conclusa)) === JSON.stringify(eventiDi(dopo.registro, conclusa)),
      aMeta: JSON.stringify(eventiDi(terzo.registro, aMeta)) === JSON.stringify(eventiDi(dopo.registro, aMeta)),
    });
    q.scrivi('14 file nell archivio', banco.archivio().filter((f) => !f.includes('.lock')).sort((a, b) => ((nomeDi[a.slice(0, 36)] ?? a) < (nomeDi[b.slice(0, 36)] ?? b) ? -1 : 1)));
  },

  async 'errori: avvio, disco pieno, dopo la chiusura'(banco, q) {
    const { registro } = banco.nuovo();
    await q.prova('01 task ignoto', () => registro.avvia('task-inventato'));
    await q.prova('02 permessi storti', () => registro.avvia('task-vero', { permessiScelto: 'Tutto' }));
    await q.prova('03 libera senza cartella', () => registro.avviaLibero({ consegna: 'ciao' }));
    await q.prova('04 libera con cartella ignota', () => registro.avviaLibero({ cartellaId: '99', consegna: 'ciao' }));
    await q.prova('05 libera senza consegna', () => registro.avviaLibero({ cartellaId: '0', consegna: '' }));
    q.scrivi('06 niente sessioni a metà', { elenco: registro.elenca(), archivio: banco.archivio() });

    const senzaCartella = banco.nuovo({ cartellaEsisteFn: () => false });
    await q.prova('07 cartella del progetto sparita', () => senzaCartella.registro.avvia('task-vero'));

    const pieno = () => { throw Object.assign(new Error('ENOSPC: disco pieno'), { code: 'ENOSPC' }); };
    const discoPieno = banco.nuovo({ registraIntestazioneSyncFn: pieno });
    await q.prova('08 intestazione che non si scrive', () => discoPieno.registro.avvia('task-vero'));
    q.scrivi('09 il motore non è partito', { giri: discoPieno.motore.giri.length, elenco: discoPieno.registro.elenca() });

    const rotto = banco.nuovo({ avviaSessioneFn: async () => { throw Object.assign(new Error('motore rotto'), { code: 'MOTORE' }); } });
    const nata = await q.prova('10 motore che lancia', () => rotto.registro.avvia('task-vero'));
    await quiete(banco, rotto.registro, [nata?.sessionId].filter(Boolean));
    q.scrivi('11 eventi', nata?.sessionId ? eventiDi(rotto.registro, nata.sessionId) : null);

    await q.prova('12 chiudi il registro', () => registro.chiudi({ attesaMassimaMs: 500 }));
    await q.prova('13 avvia dopo la chiusura', () => registro.avvia('task-vero'));
    await q.prova('14 libera dopo la chiusura', () => registro.avviaLibero({ cartellaId: '0', consegna: 'ciao' }));
  },

  /* Il motore è quello vero (agent-service e kernel): solo il MODELLO è finto. */
  async 'motore vero, modello finto'(banco, q) {
    const { avviaSessione } = await import('../src/agent-service.mjs');
    const motore = await import('../src/kernel/talosHarness.mjs');
    const { createOwnerRuntimeAdapter } = await import(pathToFileURL(PERCORSO_ADATTATORE).href);
    const risposte = [
      [{ choices: [{ delta: { content: 'Leggo il file.' } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'leggi', arguments: '{"percorso":"README.md"}' } }] }, finish_reason: 'tool_calls' }] },
        { choices: [], usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 } }],
      [{ choices: [{ delta: { content: 'È un progetto finto.' }, finish_reason: 'stop' }] },
        { choices: [], usage: { prompt_tokens: 130, completion_tokens: 8, total_tokens: 138 } }],
      [{ choices: [{ delta: { content: 'Seconda risposta.' }, finish_reason: 'stop' }] }],
    ];
    const richieste = [];
    const modelloFinto = async (_indirizzo, opzioni) => {
      richieste.push(JSON.parse(opzioni.body).messages);
      const pezzi = risposte[richieste.length - 1] ?? risposte.at(-1);
      return new Response(`${pezzi.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('')}data: [DONE]\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    /* come server.mjs: il motore sta dietro l adattatore dell ospite, che scrive `consumo-fornitore`. Portachiavi e chiave finti. */
    const adattatore = createOwnerRuntimeAdapter({
      importFn: async () => motore,
      openRouterRuntimeFn: () => ({ timeoutSeconds: 0 }),
      providerStore: { scegliChiave: () => ({ chiave: 'chiave-finta', impronta: 'impronta-finta' }), hasKey: () => true, elencaPool: () => [], mettiInPanchina: () => {}, getRuntime: () => ({ timeoutSeconds: 0 }) },
      destinazioneModelloDeps: { leggiChiave: () => 'chiave-finta', leggiRuntime: () => ({ endpoint: 'https://openrouter.ai/api/v1', timeoutSeconds: 0 }) },
    });
    const { registro } = banco.nuovo({
      avviaSessioneFn: (input) => avviaSessione({ ...input, talosLavoraFn: (runtime) => adattatore.talosLavora({ ...runtime, fetchDiRete: modelloFinto }) }),
    });
    const finita = async (id, quanti) => {
      for (let i = 0; i < 600; i += 1) {
        if (eventiDi(registro, id).filter((e) => e.type === 'RunFinished' || e.type === 'RunError').length >= quanti) break;
        await aspetta(20);
      }
      await quiete(banco, registro, [id]);
    };
    const { sessionId: id } = registro.avvia('task-vero');
    await finita(id, 1);
    q.scrivi('01 eventi', eventiDi(registro, id));
    q.scrivi('02 messaggi mandati al modello', richieste.map((r) => r.map((m) => ({ role: m.role, ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}), ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}) }))));
    await q.prova('03 secondo giro', () => registro.resume(id, 'e poi?'));
    await finita(id, 2);
    q.scrivi('04 tipi degli eventi', eventiDi(registro, id).map((e) => `${e.type}${e.name ? ` ${e.name}` : ''}`));
    /* gli eventi hanno un ordine; le righe di servizio (messaggi-delta, tempi-giro...) si infilano fra loro dove capita */
    const righe = banco.righe(id);
    q.scrivi('05 righe sul disco: eventi in ordine', righe.filter((r) => !r.tipo).map((r) => r.type));
    q.scrivi('05 righe sul disco: specie di servizio', [...new Set(righe.filter((r) => r.tipo).map((r) => r.tipo))].sort());
    const consumo = registro.rapportoConsumo(id);
    q.scrivi('06 consumo', consumo);
    /* detto anche qui e non solo nella fotografia: due richieste misurate, la terza senza `usage` */
    assert.deepEqual({ chiamate: consumo.chiamate, eventiScartati: consumo.eventiScartati }, { chiamate: 2, eventiScartati: 1 });
  },
};

/* ---------- ogni metodo del registro, col solo id ---------- */

/* `chiudi` spegne il registro: qui va sempre su un registro tutto suo, come gli altri. `apriPagina…` e simili passano dai finti dell ospite. */
async function fotoDiOgniMetodo(modulo, stato) {
  const nomi = await (async () => {
    const banco = apriBanco(modulo.createSessionRegistry);
    try { const { registro } = banco.nuovo(); return Object.keys(registro).filter((k) => typeof registro[k] === 'function').sort(); } finally { await banco.chiudi(); }
  })();
  const foto = {};
  for (const nome of nomi) {
    const n = creaNormalizzatore();
    const banco = apriBanco(modulo.createSessionRegistry);
    try {
      const { registro, motore } = banco.nuovo();
      let id = IGNOTA;
      if (stato !== 'ignota') {
        id = registro.avvia('task-vero').sessionId;
        if (stato === 'conclusa') motore.giri[0].concludi();
        await rigaSulDisco(banco, id, stato === 'conclusa' ? 'RunFinished' : 'RunStarted');
        await quiete(banco, registro, [id]);
      }
      n.valore(id);
      const eventiPrima = eventiDi(registro, id)?.length ?? 0;
      const righePrima = banco.righe(id)?.length ?? 0;
      const chiamate = stato === 'ignota' ? { id, oggetto: { sessionId: id } } : { id };
      const riga = {};
      for (const [come, argomento] of Object.entries(chiamate)) {
        const r = await conTetto(() => registro[nome](argomento), 700);
        riga[come] = r.errore ? n.erroreIn(r.errore) : r.inAttesa ? '<in attesa>' : n.valore(r.esito);
      }
      await quiete(banco, registro, [id]);
      const eventi = eventiDi(registro, id)?.slice(eventiPrima) ?? [];
      const righe = banco.righe(id)?.slice(righePrima) ?? [];
      if (eventi.length) riga.eventi = n.valore(eventi);
      if (righe.length) riga.disco = righe.map((r) => r.tipo ?? r.type ?? '?');
      if (banco.chiamateOspite.length) riga.ospite = n.valore(banco.chiamateOspite);
      foto[nome] = riga;
    } finally { await banco.chiudi(); }
  }
  return foto;
}

/* ---------- il file oro ---------- */

async function scattaScenari(modulo, conta) {
  const foto = {};
  for (const [nome, scenario] of Object.entries(SCENARI)) {
    const banco = apriBanco(modulo.createSessionRegistry);
    const q = quaderno();
    try { await scenario(banco, q); } finally { await banco.chiudi(); }
    foto[nome] = q.passi;
    conta?.();
  }
  return foto;
}

/* Una riga per passo, e una per elemento quando il passo è un elenco: i diff dopo il taglio dicono il punto a colpo d occhio. */
function scriviRigaPerRiga(foto) {
  const passo = (v) => (Array.isArray(v) && v.length > 1 ? `[\n        ${v.map((x) => JSON.stringify(x)).join(',\n        ')}\n      ]` : JSON.stringify(v));
  const gruppo = (g, livello) => Object.entries(g).map(([k, v]) => `${livello}${JSON.stringify(k)}: ${passo(v)}`).join(',\n');
  const sezioni = Object.entries(foto).map(([nome, sezione]) => (nome === 'scenari'
    ? `  "scenari": {\n${Object.entries(sezione).map(([s, passi]) => `    ${JSON.stringify(s)}: {\n${gruppo(passi, '      ')}\n    }`).join(',\n')}\n  }`
    : `  ${JSON.stringify(nome)}: {\n${gruppo(sezione, '    ')}\n  }`));
  return `{\n${sezioni.join(',\n')}\n}\n`;
}

function confronta(sezione, oggi, oro) {
  const diverse = [];
  for (const chiave of new Set([...Object.keys(oro), ...Object.keys(oggi)])) {
    const prima = JSON.stringify(oro[chiave]) ?? 'assente';
    const dopo = JSON.stringify(oggi[chiave]) ?? 'assente';
    if (prima === dopo) continue;
    let da = 0;
    while (da < prima.length && prima[da] === dopo[da]) da += 1;
    const inizio = Math.max(0, da - 80);
    diverse.push(`${sezione} > ${chiave}\n    oro:  ...${prima.slice(inizio, da + 160)}\n    oggi: ...${dopo.slice(inizio, da + 160)}`);
  }
  assert.equal(diverse.length, 0, `${diverse.length} fotografie diverse:\n${diverse.slice(0, 25).join('\n')}`);
}

const nuovo = {};
const oro = RISCRIVI ? null : JSON.parse(existsSync(PERCORSO_ORO) ? readFileSync(PERCORSO_ORO, 'utf8') : 'null');

test('ORO-REGISTRO il registro delle sessioni si comporta come nella fotografia di oggi', { timeout: 840_000 }, async (t) => {
  if (!RISCRIVI) assert.ok(oro, 'manca tests/oro/registro-sessioni.json: lancia una volta con TALOS_ORO_RISCRIVI=1');
  const modulo = await import(pathToFileURL(PERCORSO_MODULO).href);
  mock.timers.enable({ apis: ['Date'], now: ADESSO });
  spegniProcessiERete();
  contaLeScritture();
  const zitti = ['log', 'warn', 'error', 'info'].map((k) => [k, console[k]]);
  for (const [k] of zitti) console[k] = () => {};
  try {
    const sezioni = {
      export: () => fotoExport(modulo),
      metodi: () => fotoMetodi(modulo),
      funzioni: () => fotoFunzioni(modulo),
      scenari: () => scattaScenari(modulo),
      ignota: () => fotoDiOgniMetodo(modulo, 'ignota'),
      conclusa: () => fotoDiOgniMetodo(modulo, 'conclusa'),
      inCorso: () => fotoDiOgniMetodo(modulo, 'inCorso'),
      processiERete: () => ({ chiesti: [...new Set(chiesti)].sort() }),
    };
    for (const [nome, scatta] of Object.entries(sezioni)) {
      await t.test(`ORO-REGISTRO ${nome}`, async () => {
        const oggi = JSON.parse(JSON.stringify(await scatta()));
        nuovo[nome] = oggi;
        if (RISCRIVI) return;
        if (nome !== 'scenari') return confronta(nome, oggi, oro[nome]);
        assert.deepEqual(Object.keys(oggi), Object.keys(oro.scenari));
        confronta(nome, ...[oggi, oro.scenari].map((s) => Object.fromEntries(Object.entries(s).flatMap(([k, passi]) => Object.entries(passi).map(([p, v]) => [`${k} > ${p}`, v])))));
      });
    }
    if (RISCRIVI) {
      mkdirSync(join(QUI, 'oro'), { recursive: true });
      writeFileSync(PERCORSO_ORO, scriviRigaPerRiga(nuovo));
    }
  } finally {
    for (const [k, fn] of zitti) console[k] = fn;
    riaccendi();
    smettiDiContare();
    mock.timers.reset();
    rimuoviCartellaDiProva(RADICE);
  }
});
