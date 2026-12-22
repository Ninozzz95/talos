/**
 * skill-registry.mjs — FASE F del piano `elegant-spinning-dongarra.md`
 * (29/8): cartelle di istruzioni caricate on-demand, dichiarate per
 * workspace. Stesso posto (`hook-registry.mjs`/`mcp-registry.mjs`
 * letti come precedenti diretti) — `.harness-ui-skills/<nome>/SKILL.md`
 * DENTRO il workspace, mai fuori: una skill è una proprietà del
 * progetto, come `AGENTS.md` o `.harness-ui-hooks.json`.
 *
 * ⛔⛔ Riga 117, lotto L2 (owner 16/12/2026; giudice 16/12 21:03) — SUPERA il «nessun cancello» del 29/8: una skill non è
 * testo inerte, porta script e istruzioni che il modello segue (Hermes `agent/skill_utils.py:509-513`: «a prompt-injection
 * vector if auto-sourced from any clone»). UNA sola fiducia, quella del progetto (come hook, MCP e plugin), che tiene
 * dentro l'impronta di ogni skill: un byte cambiato in SKILL.md o in uno script ⇒ la skill torna «da approvare». Le due
 * cartelle di sempre (`.talos/skills`, `.harness-ui-skills`) restano coperte dalla fiducia della cartella che le ha sempre
 * lette. Com'è OGGI (B3, 16/12): il sì sulla carta della cartella fissa le
 * impronte solo quando la cartella passa da non fidata a fidata; in una cartella fidata prima (o per eredità dal genitore)
 * le skill nuove o cambiate non si offrono al modello: le chiede UNA carta in chat per conversazione
 * (`frontend/src/components/fiducia-skill.js`) e restano in Estensioni come «da approvare», col loro sì.
 *
 * Formato verificato EMPIRICAMENTE il 29/8 leggendo quattro `SKILL.md`
 * reali (`~/.claude/plugins/cache/.../SKILL.md`), non da una spec
 * assunta: frontmatter YAML fra due righe `---`, tutte le istanze
 * osservate a chiave singola per riga (`name: ...`, `description: ...`
 * mai spezzato su più righe) — questo modulo parsa quella forma, non
 * lo YAML generale (blocchi multi-riga, liste, nesting). Un file che
 * usa una di quelle forme più ricche è un errore dichiarato
 * (`SkillRegistryError`), mai un parsing silenziosamente sbagliato.
 */
import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { POSIZIONI_CONFIGURAZIONE, primaPerId } from './configurazione-progetto.mjs';
import { scriviAtomico } from './research-store.mjs';

export class SkillRegistryError extends Error {
  constructor(message, code = 'SKILL_INVALID') {
    super(message);
    this.name = 'SkillRegistryError';
    this.code = code;
  }
}

const NOME_CARTELLA_SKILLS = '.harness-ui-skills';
const NOME_FILE_SKILL = 'SKILL.md';

/**
 * Parsa il frontmatter minimo (`chiave: valore`, una riga per coppia,
 * fra due delimitatori `---`) di un SKILL.md. Torna
 * `{campi, corpo}` — `campi` è un oggetto piatto stringa→stringa,
 * `corpo` è tutto ciò che segue il secondo `---` (il markdown vero).
 */
function analizzaSkillMd(testo, skillId) {
  const righe = testo.split('\n');
  if (righe[0]?.trim() !== '---') {
    throw new SkillRegistryError(`${skillId}/SKILL.md must start with "---" frontmatter`, 'SKILL_MALFORMED');
  }
  const fineFrontmatter = righe.findIndex((r, i) => i > 0 && r.trim() === '---');
  if (fineFrontmatter === -1) {
    throw new SkillRegistryError(`${skillId}/SKILL.md has unclosed frontmatter (missing the second "---")`, 'SKILL_MALFORMED');
  }
  const campi = {};
  for (const riga of righe.slice(1, fineFrontmatter)) {
    if (riga.trim() === '') continue;
    const indice = riga.indexOf(':');
    if (indice === -1) {
      throw new SkillRegistryError(`${skillId}/SKILL.md has an invalid frontmatter line (expected "key: value"): "${riga}"`, 'SKILL_MALFORMED');
    }
    const chiave = riga.slice(0, indice).trim();
    const valore = riga.slice(indice + 1).trim();
    campi[chiave] = valore;
  }
  /*
   * ⛔ `/^[\r\n]+/`, non `/^\n+/`: un file con terminatori CRLF (comune
   * su Windows — stesso difetto già visto altrove in questo progetto,
   * `scrivere-un-file-da-python-lo-converte-in-crlf.md` in memoria)
   * lascerebbe un `\r` isolato davanti al corpo altrimenti — verificato
   * dal vivo il 29/8 leggendo un vero SKILL.md con CRLF, non presunto.
   */
  const corpo = righe.slice(fineFrontmatter + 1).join('\n').replace(/^[\r\n]+/, '');
  return { campi, corpo };
}

/**
 * Legge `<cartella>/.harness-ui-skills/*\/SKILL.md`. Un progetto senza
 * skill dichiarate è uno stato valido — mai un errore, torna
 * `{skills: []}`. Una singola skill malformata FERMA l'intero
 * caricamento con un errore dichiarato (mai una skill fantasma
 * ignorata in silenzio, stesso principio di caricaHooks/caricaServerMcp)
 * — l'owner che ha sbagliato a scrivere un file deve saperlo.
 */
/*
 * ⭐ PO-26, parte 2 (owner 24/09/2026) — Le skill si leggono da DUE posizioni, in ordine di precedenza:
 *   `.talos/skills/` e il nome di sempre nella radice del progetto. Il nome vecchio non si sposta e non smette di
 *   valere (`src/configurazione-progetto.mjs`); una voce con lo stesso id in `.talos/` lo sostituisce.
 */
/*
 * Le posizioni delle skill di progetto. `coperta: true` = una cartella che TALOS leggeva già: la fiducia della cartella del
 * progetto l'ha sempre coperta, quindi resta fidata senza carta (giudice 16/12 21:03). Una posizione con `coperta: false`
 * passa dal cancello dell'impronta. `deps.posizioniSkill` le sostituisce (prove).
 */
export const POSIZIONI_SKILL_DI_SEMPRE = Object.freeze(POSIZIONI_CONFIGURAZIONE.skills.map((nome) => Object.freeze({ nome, coperta: true })));

/*
 * ⛔ Riga 117, lotto L1 (owner 16/12/2026, proposta C) — i posti standard delle skill.
 * - Progetto: le due cartelle di sempre nella cartella di lavoro (coperte), più `.agents/skills` e `.claude/skills` in ogni
 *   cartella dalla cartella di lavoro fino alla radice git compresa (Codex `ext/skills/src/host_roots.rs:244-249`; Hermes
 *   `agent/skill_utils.py:517-522`, radice = il `.git` più vicino, cartella o file di un worktree). Senza `.git` solo la
 *   cartella di lavoro: mai le cartelle dei genitori di un posto qualsiasi. Queste passano dall'impronta (`coperta: false`):
 *   finché non è fissata nel registro della radice non si offrono e stanno in Estensioni «da approvare» (e nella carta in chat delle skill).
 * - Utente: `~/.talos/skills` e `~/.agents/skills`, fidate (le ha messe la persona). `~/.claude/skills` no: è di Claude.
 * - Il progetto vince sull'utente solo con le skill fidate; allo stesso livello due skill fidate diverse con lo stesso nome
 *   (o la stessa cartella) si rifiutano entrambe con una frase (Hermes `:507`, «ambiguous»); una copia identica non è un
 *   conflitto (`:501`). Una skill non fidata non spegne mai una fidata: va in `errori` (REV-B 2, 16/12).
 * - Una skill malformata va in `errori` e le altre restano: prima un solo file rotto spegneva tutte le skill.
 * `deps.posizioniSkill` (prove) sostituisce le posizioni del progetto, solo nella cartella di lavoro e senza salire.
 * `deps.casa` sostituisce la casa; `casa: null` spegne le cartelle utente.
 */
export const POSIZIONI_SKILL_STANDARD = Object.freeze(['.agents/skills', '.claude/skills']);
export const POSIZIONI_SKILL_UTENTE = Object.freeze(['.talos/skills', '.agents/skills']);
const TETTO_SALITA = 64;

const stessoPercorso = (a, b) => {
  const [x, y] = [resolve(a), resolve(b)];
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
};

/** Le cartelle dalla cartella di lavoro alla radice git compresa; senza `.git` solo la cartella di lavoro. */
async function cartelleFinoAllaRadice(cartella, deps) {
  const lstatFn = deps.lstatFn ?? fsp.lstat;
  const salita = [];
  let qui = resolve(cartella);
  for (let i = 0; i < TETTO_SALITA; i += 1) {
    salita.push(qui);
    try { await lstatFn(join(qui, '.git')); return { cartelle: salita, radice: qui }; } catch { /* nessun .git qui: si sale */ }
    const su = dirname(qui);
    if (su === qui) break;
    qui = su;
  }
  return { cartelle: [resolve(cartella)], radice: resolve(cartella) };
}

const percorsoDaMostrare = (s) => (s.livello === 'utente' ? `~/${chiaveSkill(s)}` : chiaveSkill(s));

function erroreConflitto(gruppo) {
  const nome = gruppo[0].name;
  const percorsi = gruppo.map(percorsoDaMostrare).join(', ');
  return {
    id: gruppo[0].id, codice: 'SKILL_CONFLICT', livello: gruppo[0].livello,
    frase: `Two different skills are both called "${nome}" (${percorsi}). Rename or remove one of them: until then neither is used.`,
    fraseChiave: 'server.skill.load.conflict', fraseParams: { nome, percorsi },
  };
}

/**
 * Una skill NON fidata che porta il nome (o la cartella) di una che si usa già: non si usa e lo si dice, la fidata resta
 * (REV-B 2 del 16/12: prima bastava una copia mai approvata per spegnere una skill coperta o fidata).
 */
function erroreOmbra(skill, contro) {
  const percorso = percorsoDaMostrare(skill);
  const percorsi = contro.map(percorsoDaMostrare).join(', ');
  return {
    id: skill.id, codice: 'SKILL_CONFLICT', livello: skill.livello,
    frase: `The skill "${skill.name}" (${percorso}) is not trusted and has the same name or folder as a skill already in use (${percorsi}), so it is not used. Rename it or remove it.`,
    fraseChiave: 'server.skill.load.shadowed', fraseParams: { nome: skill.name, percorso, percorsi },
  };
}

/**
 * Allo stesso livello: per nome e poi per cartella. Nei conflitti contano solo le FIDATE (`fidata`): se ce n'è almeno una,
 * le non fidate diverse vanno in `errori` come ombre e le fidate decidono da sole; se nessuna è fidata, il gruppo intero.
 * I gruppi con contenuti diversi si rifiutano tutti; le copie identiche no. Solo un conflitto fra fidate nasconde il nome
 * alle skill dell'utente: una copia mai approvata non spegne nulla (REV-B 2).
 */
function risolviConflitti(lista, fidata = () => true) {
  const errori = [];
  const nascosti = { nomi: new Set(), id: new Set() };
  let resta = lista;
  for (const chiave of [(s) => s.name, (s) => s.id]) {
    const gruppi = new Map();
    for (const s of resta) { const k = chiave(s); if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(s); }
    resta = [];
    for (const gruppo of gruppi.values()) {
      if (gruppo.length === 1) { resta.push(gruppo[0]); continue; }
      const fidateQui = gruppo.filter(fidata);
      const contano = fidateQui.length > 0 ? fidateQui : gruppo;
      const uguale = (s) => typeof s.hash === 'string' && s.hash === contano[0].hash && s.name === contano[0].name;
      if (contano.every(uguale)) resta.push(contano[0]);
      else {
        errori.push(erroreConflitto(contano));
        if (fidateQui.length > 0) for (const s of contano) { nascosti.nomi.add(s.name); nascosti.id.add(s.id); }
      }
      if (fidateQui.length > 0) for (const s of gruppo) if (!fidata(s) && !uguale(s)) errori.push(erroreOmbra(s, contano));
    }
  }
  return { skills: resta, errori, nascosti };
}

/** Per i conflitti: le coperte sono fidate; le altre del progetto solo con l'impronta fissata. Non lancia. */
async function fidataPerIConflitti(skill, cartellaTrust, deps) {
  if (skill.coperta === true) return true;
  if (!cartellaTrust) return false;
  try { return (await statoFiduciaSkill({ cartellaTrust, skill }, deps)).fidato === true; } catch { return false; }
}

/** Il percorso da mostrare in Estensioni: relativo alla radice per il progetto, `~/…` per l'utente. */
export const percorsoSkill = (skill) => (typeof skill?.radice === 'string' && typeof skill?.cartellaSkill === 'string' ? percorsoDaMostrare(skill) : null);

export async function caricaSkill({ cartella, cartellaTrust }, deps = {}) {
  const errori = [];
  const casa = deps.casa === undefined ? homedir() : deps.casa;
  const posizioniUtente = typeof casa === 'string' && casa.length > 0
    ? (deps.posizioniUtente ?? POSIZIONI_SKILL_UTENTE).map((nome) => join(casa, nome)) : [];
  const dellUtente = (percorso) => posizioniUtente.some((p) => stessoPercorso(p, percorso));
  async function leggi(base, nome, extra) {
    if (extra.livello === 'progetto' && dellUtente(join(base, nome))) return []; // la casa come cartella di lavoro: resta dell'utente
    const esito = await caricaSkillDaCartella({ cartella: base, nomeCartella: nome, radice: extra.livello === 'progetto' ? extra.radice : null }, deps);
    errori.push(...esito.errori.map((e) => ({ ...e, livello: extra.livello })));
    return esito.skills.map((s) => ({ ...s, ...extra }));
  }

  const diSempre = [];
  const standard = [];
  for (const { nome, coperta } of deps.posizioniSkill ?? POSIZIONI_SKILL_DI_SEMPRE) {
    (coperta === true ? diSempre : standard).push(...await leggi(cartella, nome, { coperta: coperta === true, radice: cartella, livello: 'progetto' }));
  }
  if (deps.posizioniSkill === undefined) {
    const { cartelle, radice } = await cartelleFinoAllaRadice(cartella, deps);
    for (const qui of cartelle) {
      for (const nome of POSIZIONI_SKILL_STANDARD) standard.push(...await leggi(qui, nome, { coperta: false, radice, livello: 'progetto' }));
    }
  }
  const candidati = [...primaPerId(diSempre, (s) => s.id), ...standard];
  const fidate = new Set();
  for (const s of candidati) if (await fidataPerIConflitti(s, cartellaTrust, deps)) fidate.add(s);
  const progetto = risolviConflitti(candidati, (s) => fidate.has(s));

  const utente = [];
  for (const nome of posizioniUtente.length > 0 ? (deps.posizioniUtente ?? POSIZIONI_SKILL_UTENTE) : []) {
    utente.push(...await leggi(casa, nome, { coperta: false, radice: casa, livello: 'utente' }));
  }
  // Il progetto vince sull'utente solo con le sue skill FIDATE (o con un conflitto fra fidate); una skill del progetto mai
  // approvata con lo stesso nome o la stessa cartella di una dell'utente non la spegne: va in `errori`, l'utente resta (REV-B 2).
  const fidateDelProgetto = progetto.skills.filter((s) => fidate.has(s));
  const nomiDelProgetto = new Set([...fidateDelProgetto.map((s) => s.name), ...progetto.nascosti.nomi]);
  const idDelProgetto = new Set([...fidateDelProgetto.map((s) => s.id), ...progetto.nascosti.id]);
  const utenteVisibile = utente.filter((s) => !nomiDelProgetto.has(s.name) && !idDelProgetto.has(s.id));
  const diUtente = risolviConflitti(utenteVisibile);
  const ombre = [];
  const delProgetto = progetto.skills.filter((s) => {
    if (fidate.has(s)) return true;
    const contro = utenteVisibile.filter((u) => u.name === s.name || u.id === s.id);
    if (contro.length === 0) return true;
    if (!contro.every((u) => typeof s.hash === 'string' && u.hash === s.hash && u.name === s.name)) ombre.push(erroreOmbra(s, contro));
    return false;
  });

  const skills = [...delProgetto, ...diUtente.skills];
  skills.sort((a, b) => a.id.localeCompare(b.id));
  return { skills, errori: [...errori, ...progetto.errori, ...ombre, ...diUtente.errori] };
}

/* Verifica del giro 3 (giudice 17/12, BASSO): la descrizione arriva al modello a ogni giro, quindi ha un tetto. Lo standard
   Agent Skills (agentskills.io/specification) la vuole di 1-1024 caratteri; come Hermes (tools/skills_tool_plugin.py:39-42) una più
   lunga si taglia a 1024 coi puntini invece di buttare la skill. Caratteri veri: mai mezza coppia surrogata. */
const TETTO_DESCRIZIONE = 1024;
function tagliaDescrizione(testo) {
  const caratteri = Array.from(testo);
  return caratteri.length <= TETTO_DESCRIZIONE ? testo : `${caratteri.slice(0, TETTO_DESCRIZIONE - 3).join('')}...`;
}

/* ── Impronta del contenuto ─────────────────────────────────────────────────────────────────────────────────────────── */

const TETTO_FILE = 256;
const TETTO_BYTE = 8 * 1024 * 1024;
const TETTO_PROFONDITA = 8;

/**
 * sha256 di TUTTA la cartella della skill: per ogni file, in ordine di percorso relativo (barre in avanti), il percorso,
 * la dimensione e i byte. Il nome conta (un file spostato cambia l'impronta), un file aggiunto conta. Oltre i tetti, o
 * con una voce che non è né file né cartella (collegamenti), torna `null` = «non verificabile», mai fidabile. Non lancia.
 */
export async function improntaSkill(cartellaSkill, deps = {}, giaLetti = new Map()) {
  const readdirFn = deps.readdirFn ?? fsp.readdir;
  const readFileFn = deps.readFileFn ?? fsp.readFile;
  const file = [];
  async function visita(rel, profondita) {
    if (profondita > TETTO_PROFONDITA) return false;
    const voci = await readdirFn(join(cartellaSkill, rel), { withFileTypes: true });
    for (const voce of voci) {
      const figlio = rel ? `${rel}/${voce.name}` : voce.name;
      if (voce.isDirectory()) { if (!(await visita(figlio, profondita + 1))) return false; }
      else if (voce.isFile()) { file.push(figlio); if (file.length > TETTO_FILE) return false; }
      else return false;
    }
    return true;
  }
  try {
    if (!(await visita('', 0))) return null;
    file.sort();
    const h = createHash('sha256').update('talos-skill-v1\0');
    let totale = 0;
    for (const rel of file) {
      // REV-A 2 (16/12): i byte già letti da chi chiama (SKILL.md) entrano tali e quali, mai riletti dal disco: il corpo che
      // va al modello e l'impronta che lo autorizza vengono dalla STESSA lettura, quindi uno scambio a metà non passa.
      // Giro 3 (giudice N4): UNA chiave sola, così un mutante che salta i byte già letti rilegge il file e la prova REV3-N4 lo vede.
      const giaLetto = giaLetti.get(process.platform === 'win32' && rel.toLowerCase() === 'skill.md' ? NOME_FILE_SKILL : rel);
      const byte = giaLetto ?? await readFileFn(join(cartellaSkill, ...rel.split('/')));
      totale += byte.length;
      if (totale > TETTO_BYTE) return null;
      h.update(rel).update('\0').update(String(byte.length)).update('\0').update(byte);
    }
    return h.digest('hex');
  } catch {
    return null;
  }
}

/* ── La fiducia del progetto, con dentro l'impronta di ogni skill ──────────────────────────────────────────────────── */

function chiaveProgetto(radice) {
  const r = resolve(radice);
  return createHash('sha256').update(process.platform === 'win32' ? r.toLowerCase() : r).digest('hex').slice(0, 40);
}
const fileDelProgetto = (cartellaTrust, radice) => join(cartellaTrust, `${chiaveProgetto(radice)}.json`);
const chiaveSkill = (skill) => relative(resolve(skill.radice), resolve(skill.cartellaSkill)).split(sep).join('/');

async function leggiRegistro(cartellaTrust, radice, deps) {
  const readFileFn = deps.readFileFn ?? fsp.readFile;
  try {
    const dati = JSON.parse(await readFileFn(fileDelProgetto(cartellaTrust, radice), 'utf8'));
    return dati && typeof dati.skills === 'object' && dati.skills !== null && !Array.isArray(dati.skills) ? dati : null;
  } catch {
    return null; // assente o rovinato: «non fidata», mai un errore
  }
}

const FRASI_FIDUCIA = Object.freeze({
  'mai-approvato': ['This skill comes from the project and has not been trusted yet.', 'server.skill.trust.neverApproved'],
  'contenuto-cambiato': ['This skill has changed since you trusted it. Check it before trusting it again.', 'server.skill.trust.contentChanged'],
  'non-verificabile': ['This skill cannot be checked (too large, too deep, or it contains links), so it stays off.', 'server.skill.trust.unverifiable'],
});
const nonFidata = (motivo) => ({ fidato: false, motivo, frase: FRASI_FIDUCIA[motivo][0], fraseChiave: FRASI_FIDUCIA[motivo][1] });

/** Lo stato di fiducia di UNA skill. Le coperte (cartelle di sempre) e quelle dell'utente sono fidate; le altre col registro. */
export async function statoFiduciaSkill({ cartellaTrust, skill }, deps = {}) {
  if (skill?.livello === 'utente' || skill?.coperta === true) return { fidato: true };
  if (typeof skill?.hash !== 'string') return nonFidata('non-verificabile');
  if (!cartellaTrust) return nonFidata('mai-approvato');
  const registro = await leggiRegistro(cartellaTrust, skill.radice, deps);
  const fissata = registro?.skills[chiaveSkill(skill)];
  if (typeof fissata !== 'string') return nonFidata('mai-approvato');
  return fissata === skill.hash ? { fidato: true } : nonFidata('contenuto-cambiato');
}

/** Il sì della persona: fissa l'impronta di queste skill nel registro del loro progetto. Torna quante ne ha fissate. */
async function fissaImpronte({ cartellaTrust, radice, skills }, deps = {}) {
  const daFissare = skills.filter((s) => s.coperta !== true && s.livello !== 'utente' && typeof s.hash === 'string');
  if (!cartellaTrust || daFissare.length === 0) return 0;
  const registro = (await leggiRegistro(cartellaTrust, radice, deps)) ?? { skills: {} };
  const impronte = { ...registro.skills };
  for (const s of daFissare) impronte[chiaveSkill(s)] = s.hash;
  const dati = { progetto: resolve(radice), skills: impronte, fidatoIl: new Date().toISOString() };
  await scriviAtomico(fileDelProgetto(cartellaTrust, radice), JSON.stringify(dati, null, 2), deps);
  return daFissare.length;
}

/** Fida UNA skill (la riga in Estensioni). L'impronta è quella che `skill` porta: chi chiama la rilegge dal disco. */
export async function fidaSkill({ cartellaTrust, skill }, deps = {}) {
  return (await fissaImpronte({ cartellaTrust, radice: skill.radice, skills: [skill] }, deps)) === 1;
}

/** Fida tutte le skill attuali del progetto: è ciò che fa il sì sulla carta della cartella. */
export async function fidaSkillDelProgetto({ cartella, cartellaTrust }, deps = {}) {
  const { skills } = await caricaSkill({ cartella, cartellaTrust }, deps);
  // Riga 117 L1: le skill di una cartella vengono da radici diverse (la cartella di lavoro per quelle di sempre, la radice git
  // per i posti standard): un registro per radice, mai l'impronta di una radice nel registro di un'altra.
  const perRadice = new Map();
  for (const s of skills) { const k = resolve(s.radice); if (!perRadice.has(k)) perRadice.set(k, []); perRadice.get(k).push(s); }
  let fidate = 0;
  for (const [radice, gruppo] of perRadice) fidate += await fissaImpronte({ cartellaTrust, radice, skills: gruppo }, deps);
  return { fidate };
}

/** Ciò che si offre al modello: le fidate; le altre in `nonFidate` col motivo, mai nel menu né nell'indice. */
export async function skillDaOffrire({ cartella, cartellaTrust }, deps = {}) {
  const { skills: tutte, errori = [] } = await caricaSkill({ cartella, cartellaTrust }, deps);
  const skills = [];
  const nonFidate = [];
  for (const s of tutte) {
    const stato = await statoFiduciaSkill({ cartellaTrust, skill: s }, deps);
    if (stato.fidato) skills.push(s); else nonFidate.push({ ...s, ...stato });
  }
  return { skills, nonFidate, errori };
}

/**
 * Giro 3 (giudice R3): `p` sta dentro `radiceVera` (già risolta) dopo aver seguito ogni collegamento? Un percorso che non esiste
 * torna `'manca'`; uno che esce dal progetto `false`. `relative` su win32 confronta senza maiuscole, come il disco.
 */
async function dentroLaRadice(p, radiceVera, realpathFn) {
  let vero;
  try { vero = await realpathFn(p); } catch (errore) { if (errore?.code === 'ENOENT' || errore?.code === 'ENOTDIR') return 'manca'; throw errore; }
  const rel = relative(radiceVera, vero);
  return rel === '' || (!isAbsolute(rel) && rel.split(sep)[0] !== '..');
}

/** Giro 3 (giudice, BASSO): SKILL.md letto con un tetto, mai 20 MB in memoria. Con un lettore iniettato (prove) si usa quello. */
async function leggiSkillMd(percorso, deps) {
  if (deps.readFileFn) return deps.readFileFn(percorso);
  const fh = await fsp.open(percorso, 'r');
  try {
    const { size } = await fh.stat();
    const buf = Buffer.alloc(Math.min(size, TETTO_BYTE) + 1);
    let letti = 0;
    while (letti < buf.length) {
      const { bytesRead } = await fh.read(buf, letti, buf.length - letti, letti);
      if (bytesRead === 0) break;
      letti += bytesRead;
    }
    if (letti > TETTO_BYTE) throw new SkillRegistryError(`${NOME_FILE_SKILL} is larger than ${TETTO_BYTE} bytes`, 'SKILL_READ_FAILED');
    if (letti === buf.length) throw new SkillRegistryError(`${NOME_FILE_SKILL} changed while it was read`, 'SKILL_READ_FAILED');
    return buf.subarray(0, letti);
  } finally {
    await fh.close();
  }
}

/** Giro 3 (giudice, BASSO): nome e descrizione senza sequenze ANSI, caratteri di controllo (NUL compreso) né segni bidi. */
const pulisciRiga = (testo) => String(testo)
  .replace(/\u001b\[[0-?]*[ -/]*[@-~]/gu, '') // eslint-disable-line no-control-regex
  .replace(/[\u0000-\u001f\u007f-\u009f؜‎‏‪-‮⁦-⁩]/gu, '') // eslint-disable-line no-control-regex
  .trim();

async function caricaSkillDaCartella({ cartella, nomeCartella = NOME_CARTELLA_SKILLS, radice = null }, deps = {}) {
  const readdirFn = deps.readdirFn ?? fsp.readdir;
  const realpathFn = deps.realpathFn ?? fsp.realpath;
  const statFn = deps.statFn ?? fsp.stat;
  const cartellaSkills = join(cartella, nomeCartella);
  const errori = [];
  const nonLetta = (id, percorso, errore) => errori.push(erroreDiLettura(id, percorso, errore));
  const fuori = (id, percorso) => nonLetta(id, percorso, new SkillRegistryError(`${percorso} leads outside the project`, 'SKILL_OUTSIDE'));
  /* Giro 3 (giudice R3): nel progetto, `.claude/skills` (o `.agents/skills`) che è una giunzione verso fuori non si segue: la
     radice e la cartella si risolvono entrambe, e la cartella deve restare dentro. Le skill dell'utente restano come prima. */
  let radiceVera = null;
  if (typeof radice === 'string') {
    try { radiceVera = await realpathFn(radice); } catch { radiceVera = resolve(radice); }
    let dentro;
    try { dentro = await dentroLaRadice(cartellaSkills, radiceVera, realpathFn); } catch (errore) {
      nonLetta(nomeCartella, nomeCartella, new SkillRegistryError(`Cannot read ${nomeCartella}: ${errore.message}`, 'SKILL_READ_FAILED'));
      return { skills: [], errori };
    }
    if (dentro === false) { fuori(nomeCartella, nomeCartella.split(sep).join('/')); return { skills: [], errori }; }
  }
  let voci;
  try {
    voci = await readdirFn(cartellaSkills, { withFileTypes: true });
  } catch (errore) {
    if (errore?.code === 'ENOENT' || errore?.code === 'ENOTDIR') return { skills: [], errori };
    nonLetta(nomeCartella, nomeCartella, new SkillRegistryError(`Cannot read ${nomeCartella}: ${errore.message}`, 'SKILL_READ_FAILED'));
    return { skills: [], errori };
  }
  const skills = [];
  for (const voce of voci) {
    const skillId = voce.name;
    const percorso = join(cartellaSkills, skillId, NOME_FILE_SKILL);
    const mostrato = `${nomeCartella}/${skillId}`.split(sep).join('/');
    if (voce.isSymbolicLink?.() === true) {
      /* Giro 3 (giudice R3, mutante N10): una cartella di skill che è un collegamento si segue solo nel progetto e solo se resta
         dentro la radice; fuori dal progetto (le skill dell'utente) i collegamenti non si seguono, come prima. */
      if (radiceVera === null) continue;
      let dentro;
      try { dentro = await dentroLaRadice(join(cartellaSkills, skillId), radiceVera, realpathFn); } catch (errore) { nonLetta(skillId, mostrato, errore); continue; }
      if (dentro === 'manca') continue;
      if (dentro !== true) { fuori(skillId, mostrato); continue; }
      try { if (!(await statFn(join(cartellaSkills, skillId))).isDirectory()) continue; } catch { continue; }
    } else if (!voce.isDirectory()) continue; // un file sciolto dentro .harness-ui-skills/ non è una skill
    let testo;
    let byteSkillMd;
    let campi;
    let corpo;
    try {
      try {
        const letto = await leggiSkillMd(percorso, deps); // REV-A 2: byte, una lettura sola per corpo e impronta
        byteSkillMd = Buffer.isBuffer(letto) ? letto : Buffer.from(String(letto), 'utf8');
        testo = byteSkillMd.toString('utf8');
      } catch (errore) {
        if (errore?.code === 'ENOENT') continue; // una sottocartella senza SKILL.md non è una skill, non è un errore
        throw new SkillRegistryError(`Cannot read ${skillId}/${NOME_FILE_SKILL}: ${errore.message}`, 'SKILL_READ_FAILED');
      }
      ({ campi, corpo } = analizzaSkillMd(testo, skillId));
      for (const k of ['name', 'description']) if (typeof campi[k] === 'string') campi[k] = pulisciRiga(campi[k]);
      if (typeof campi.description === 'string') campi.description = tagliaDescrizione(campi.description);
      if (typeof campi.name !== 'string' || campi.name.length === 0) {
        throw new SkillRegistryError(`${skillId}/SKILL.md is missing "name" in its frontmatter`, 'SKILL_MALFORMED');
      }
      if (typeof campi.description !== 'string' || campi.description.length === 0) {
        throw new SkillRegistryError(`${skillId}/SKILL.md is missing "description" in its frontmatter`, 'SKILL_MALFORMED');
      }
    } catch (errore) {
      nonLetta(skillId, mostrato, errore); // Riga 117 L1: la skill rotta resta detta, le altre si caricano
      continue;
    }
    const cartellaSkill = join(cartellaSkills, skillId);
    /* Giro 3 (punto 7): `allowed-tools` non si applica (ogni attrezzo resta coi suoi permessi), ma non si butta in silenzio:
       viaggia fino alla carta, che lo mostra. */
    const strumentiChiesti = typeof campi['allowed-tools'] === 'string' && campi['allowed-tools'] ? pulisciRiga(campi['allowed-tools']) : null;
    skills.push({ id: skillId, name: campi.name, description: campi.description, corpo, livello: 'progetto', cartellaSkill,
      ...(strumentiChiesti ? { strumentiChiesti } : {}),
      hash: await improntaSkill(cartellaSkill, deps, new Map([[NOME_FILE_SKILL, byteSkillMd]])) });
  }
  // ⭐ ordine deterministico — mai dipendere dall'ordine che il filesystem restituisce (varia per OS).
  skills.sort((a, b) => a.id.localeCompare(b.id));
  return { skills, errori };
}

/** Una skill che non si legge: frase per la persona, il messaggio tecnico in `dettaglio`. */
function erroreDiLettura(id, percorso, errore) {
  const codice = errore instanceof SkillRegistryError ? errore.code : 'SKILL_READ_FAILED';
  const malformata = codice === 'SKILL_MALFORMED';
  if (codice === 'SKILL_OUTSIDE') {
    return {
      id, codice, dettaglio: String(errore?.message ?? errore),
      frase: `The skill folder (${percorso}) leads outside the project, so it is not used.`,
      fraseChiave: 'server.skill.load.outside', fraseParams: { nome: id, percorso },
    };
  }
  return {
    id, codice, dettaglio: String(errore?.message ?? errore),
    frase: malformata
      ? `The skill "${id}" (${percorso}) has a broken SKILL.md, so it is not used. The other skills still work.`
      : `The skill "${id}" (${percorso}) cannot be read, so it is not used. The other skills still work.`,
    fraseChiave: malformata ? 'server.skill.load.malformed' : 'server.skill.load.unreadable',
    fraseParams: { nome: id, percorso },
  };
}
