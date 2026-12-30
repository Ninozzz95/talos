/*
 * R5.11 — «Annulla le modifiche ai file», dal PC e dal telefono (owner 18/10/2026: «Come Hermes, PC e telefono»).
 *
 * Il disegno è quello di Hermes (`tools/checkpoint_manager.py`, clone 2026-10-07), letto nel codice e adattato:
 *   · un archivio git OMBRA, nudo, fuori dal progetto: `GIT_DIR` = l'archivio, `GIT_WORK_TREE` = il progetto, un indice suo
 *     (`_git_env`, righe 316-355). Il `.git` del progetto non si tocca mai, e un progetto senza git funziona uguale;
 *   · la configurazione dell'utente NON entra (`GIT_CONFIG_GLOBAL`/`GIT_CONFIG_SYSTEM` = un file vuoto, `GIT_CONFIG_NOSYSTEM=1`, righe
 *     335-346): una firma GPG o un helper delle credenziali aprirebbero finestre a metà giro;
 *   · UNA foto per turno, prima del primo attrezzo che scrive (`ensure_checkpoint`, righe 918-946, `new_turn` 803-805);
 *   · `add -A` → `write-tree` → `commit-tree` → `update-ref`, e nessuna foto se l'albero è uguale al precedente (`_take`,
 *     righe 1416-1560);
 *   · il REGISTRO delle scritture dell'agente: l'impronta sha256 di ogni file che TALOS ha scritto (`record_agent_write`, 825-851);
 *   · il ripristino SICURO: si rimette solo un file il cui contenuto di adesso è ancora quello che l'agente ha scritto; uno toccato
 *     dopo dalla persona si SALTA e si dice (`_safe_restore_plan`, righe 853-916);
 *   · una foto prima di ripristinare, per poter annullare l'annullamento (riga ~1259);
 *   · le esclusioni di serie (dipendenze, build, cache, binari, segreti `.env`) e i tetti: 10 MB per file, 50.000 file.
 *
 * ⭐ Dove facciamo di più (e perché):
 *   · Hermes, a registro VUOTO, ripiega sul ripristino PIENO (`ledger_empty`, riga 1215): rimetterebbe anche file mai scritti
 *     dall'agente. Qui no: ciò che TALOS non ha scritto si salta sempre, e la persona lo può includere a mano, file per file.
 *   · I file si rimettono BYTE PER BYTE: `info/attributes` spegne conversioni di fine riga, filtri (LFS) e codifiche del progetto,
 *     che altrimenti potrebbero cambiare il contenuto all'andata o al ritorno.
 *   · Le scritture FUORI dal progetto (con «Full access») non si possono annullare: si contano e si dicono, non si tacciono.
 *   · Il conteggio dei file salta le cartelle escluse (Hermes conta anche `node_modules`, e un progetto JavaScript sfora per quello).
 *
 * ⛔ Un servizio di supporto: NON blocca mai un giro (owner 12/10, «errori di compattazione non fermano mai la chat», per legge
 *   su ogni servizio di supporto). Ogni guasto diventa «per questo turno non si può annullare», col motivo, mai un'eccezione.
 *
 * Codex ha tolto il suo annulla (`codex-rs/features/src/lib.rs:440-443`); Claude Code fotografa solo Write/Edit, non i comandi.
 * Qui la foto copre anche ciò che fa un comando della shell: si annulla però solo se la persona lo sceglie (TALOS non sa che cosa
 * un comando ha scritto, quindi non lo dà per suo).
 */

import { createHash } from 'node:crypto';
import { constants as fsc } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';

import { eseguiGit } from './kernel/guardie-attese-e-lavoro.mjs';
import { createProcessPolicy } from './process-policy.mjs';
import { SENZA_COPIA, aggiungi, cambiatiDaAllora, catenaDi, fra, fuoriFoto, ignorati, pezziZ, righeCambiate, scriviAtomico, senzaFiltri, senzaProgrammi } from './punti-di-ripristino-foto.mjs';

export const ESCLUSIONI_DI_SERIE = Object.freeze([
  'node_modules/', 'dist/', 'build/', 'target/', 'out/', '.next/', '.nuxt/',
  '__pycache__/', '*.pyc', '*.pyo', '.cache/', '.pytest_cache/', '.mypy_cache/', '.ruff_cache/', 'coverage/', '.coverage',
  '.venv/', 'venv/', 'env/',
  '.git/', '.hg/', '.svn/', '.worktrees/',
  '*.so', '*.dylib', '*.dll', '*.o', '*.a', '*.jar', '*.class', '*.exe', '*.obj', '*.node',
  '*.mp4', '*.mov', '*.mkv', '*.webm', '*.zip', '*.tar', '*.tar.gz', '*.tgz', '*.7z', '*.rar', '*.iso',
  '.env', '.env.*',
  '.DS_Store', 'Thumbs.db', '*.log',
]);
/** I nomi di cartella che il conteggio salta (le esclusioni di serie che finiscono con `/`). */
const CARTELLE_ESCLUSE = new Set(ESCLUSIONI_DI_SERIE.filter((x) => x.endsWith('/')).map((x) => x.slice(0, -1)));

export const MASSIMO_FILE = 50_000;
export const MASSIMO_BYTE_PER_FILE = 10 * 1024 * 1024;
export const PUNTI_PER_SESSIONE = 20;
export const VOCI_DEL_REGISTRO = 2_000;
export const TETTO_DIFF_BYTE = 200 * 1024; // il filo verso il telefono ha un tetto di 1 MiB per messaggio
const TIMEOUT_GIT_MS = 60_000;
const RIF_ULTIMO = 'refs/talos/ultimo';
const GIT_MINIMO = [2, 25]; // `--pathspec-from-file` (2.25) e `git restore` (2.23)

const AMBIENTE = Object.freeze([
  'PATH', 'Path', 'PATHEXT', 'SystemRoot', 'WINDIR', 'COMSPEC', 'TMP', 'TEMP', 'LANG', 'LC_ALL',
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM', 'GIT_CONFIG_NOSYSTEM',
  'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_TERMINAL_PROMPT', 'GIT_OPTIONAL_LOCKS', 'GIT_DEFAULT_HASH',
]);

const ID_SESSIONE = /^[A-Za-z0-9_-]{1,128}$/;
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** Il percorso relativo in forma git (barre in avanti), o null se esce dal progetto. */
export function relativoAlProgetto(progetto, assoluto) {
  const r = relative(progetto, assoluto);
  if (!r || r.startsWith('..') || isAbsolute(r)) return null;
  return r.split(sep).join('/');
}

/** Una cartella troppo larga per fotografarla (Hermes: `/` e la home, riga 929). */
export function cartellaTroppoLarga(cartella) {
  const p = resolve(cartella);
  const radice = parse(p).root;
  const uguale = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  return uguale(p, radice) || uguale(p.replace(/[\\/]+$/, ''), radice.replace(/[\\/]+$/, '')) || uguale(p, resolve(homedir()));
}

async function improntaDelFile(assoluto) {
  try {
    const h = createHash('sha256');
    const fh = await fsp.open(assoluto, fsc.O_RDONLY);
    try {
      for await (const pezzo of fh.createReadStream()) h.update(pezzo);
    } finally { await fh.close().catch(() => {}); }
    return h.digest('hex');
  } catch { return null; }
}

/** Conta i file fino a `tetto`, saltando le cartelle escluse; torna `tetto + 1` appena lo supera. */
export async function contaFile(cartella, tetto = MASSIMO_FILE) {
  let n = 0;
  const pila = [cartella];
  while (pila.length) {
    const d = pila.pop();
    let voci;
    try { voci = await fsp.readdir(d, { withFileTypes: true }); } catch { continue; }
    for (const v of voci) {
      if (v.isDirectory()) { if (!CARTELLE_ESCLUSE.has(v.name)) pila.push(join(d, v.name)); }
      else if (++n > tetto) return n;
    }
  }
  return n;
}

/** Un oggetto (coi `punti`, se `vuoto` li ha). Un contenuto guasto si mette da parte, mai buttato, e si riparte da `vuoto`: nel registro i file
 *  tornano «non di TALOS», la scelta prudente. Un file che c'è ma non si lascia leggere o spostare (EBUSY) è un errore, non un file vuoto: chi scrive dopo lo coprirebbe. */
async function leggiJson(file, vuoto) {
  let letto;
  try { letto = await fsp.readFile(file, 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return vuoto; throw e; }
  try { letto = JSON.parse(letto); } catch { letto = null; }
  if (letto && typeof letto === 'object' && !Array.isArray(letto) && (!vuoto.punti || Array.isArray(letto.punti))) return letto;
  await fsp.rename(file, `${file}.illeggibile-${Date.now()}`).catch((e) => { if (e?.code !== 'ENOENT') throw e; });
  return vuoto;
}

/** Un git ucciso lascia il lucchetto del riferimento, solo nel NOSTRO archivio: più vecchio del tempo dato a git non è di nessuno. */
async function togliIlLucchettoVecchio(store) {
  const f = join(store, 'repo', ...`${RIF_ULTIMO}.lock`.split('/'));
  await fsp.stat(f).then((st) => Date.now() - st.mtimeMs > TIMEOUT_GIT_MS && fsp.rm(f, { force: true })).catch(() => {});
}

const testo = (r) => r.stdout.toString('utf8').trim();
const indiceDi = (store, nome) => join(store, 'indici', `${process.pid}-${nome}.index`);
const fileSessione = (store, sessionId) => join(store, 'sessioni', `${sessionId}.json`);
const fileRegistro = (store) => join(store, 'registro-scritture.json');

/*
 * 22/12/2026, cura 0.2.10 — l'annullo non deve MAI far perdere un file della persona. Le regole, tutte qui sotto:
 *   1. senza la foto di com'è adesso non si tocca niente (`copia-di-sicurezza-fallita`);
 *   2. una scrittura rifiutata o fallita non è una scrittura di TALOS; se intanto il file è cambiato, il lavoro è della persona;
 *   3. un file che TALOS ha trovato diverso da come l'aveva lasciato (la persona, fra un turno e l'altro) non torna più indietro;
 *   4. un file che c'era ma non era nella foto (troppo grande, ignorato allora) non si cancella e non si forza (`non-nella-foto`);
 *   5. ogni file si riguarda poco prima di toccarlo: se i suoi byte non sono nella foto di sicurezza, resta com'è; e un collegamento
 *      (simbolico o giunzione) lungo il percorso non si attraversa mai. ⚠ «Poco prima» non è «nello stesso istante»: i file si
 *      riguardano a gruppi di `FILE_PER_LOTTO` e poi git li scrive, quindi un salvataggio della persona che cade proprio in quel mezzo
 *      (il tempo di un comando git su al massimo dieci file) si sovrascrive e nell'archivio non c'è. Chiuderlo del tutto non si può:
 *      né git né il sistema offrono un «scrivi solo se è ancora uguale»;
 *   6. il lavoro della persona che TALOS ha trovato sotto una sua scrittura resta scritto nel registro (`sopra`), e un file scritto per
 *      ultimo da un'altra conversazione non è di questa (`altra-chat`);
 *   7. un ripristino interrotto a metà si riconosce al giro dopo (`inCorso`): il file rimasto monco si dice e si può rimettere.
 */
const FILE_PER_LOTTO = 10;
const TETTO_CONFRONTO_RIGHE = 8 * 1024 * 1024;
const CONTENUTI_SOPRA = 40; // per file, i più recenti: oltre, nel dubbio si chiede

/**
 * Com'è un file adesso, con una lettura sola: l'impronta sha256 (il registro) e l'identità git del contenuto (le foto; i byte entrano
 * nell'archivio così come sono, vedi `senzaFiltri`). `id` nullo se il file è cambiato mentre lo si leggeva. Con `conLf` anche `idLf`:
 * l'identità dello stesso testo con gli a capo di Unix, cioè come Git per Windows lo tiene nel deposito (`core.autocrlf`).
 */
async function statoDelFile(assoluto, { conLf = false } = {}) {
  let fh = null;
  try {
    if (!(await fsp.stat(assoluto)).isFile()) return { tipo: 'altro', sha: null, id: null };
    fh = await fsp.open(assoluto, fsc.O_RDONLY);
    const misura = (await fh.stat()).size;
    const sha = createHash('sha256');
    const id = createHash('sha1').update(`blob ${misura}\0`);
    let letti = 0;
    const tenuti = conLf && misura <= TETTO_CONFRONTO_RIGHE ? [] : null;
    for await (const pezzo of fh.createReadStream()) { sha.update(pezzo); id.update(pezzo); letti += pezzo.length; tenuti?.push(pezzo); }
    const lf = tenuti && Buffer.from(Buffer.concat(tenuti).toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
    return {
      tipo: 'file', sha: sha.digest('hex'), id: letti === misura ? id.digest('hex') : null,
      ...(lf ? { idLf: createHash('sha1').update(`blob ${lf.length}\0`).update(lf).digest('hex') } : {}),
    };
  } catch (e) {
    return { tipo: e?.code === 'ENOENT' || e?.code === 'ENOTDIR' ? 'assente' : 'illeggibile', sha: null, id: null };
  } finally { await fh?.close().catch(() => {}); }
}

/** Cambia il punto di un turno nel file della sessione; se quel punto non c'è, niente. */
async function cambiaIlPunto(store, sessionId, turno, cambia) {
  const f = fileSessione(store, sessionId);
  const s = await leggiJson(f, { punti: [] });
  const p = (s.punti ?? []).findLast((x) => x.turno === turno) ?? null;
  if (!p || cambia(p) === false) return;
  await scriviAtomico(f, JSON.stringify(s, null, 1));
}

/** I punti di `elenco`. `daParte`, sull'elenco reso: ce n'era uno che non si leggeva, messo da parte, e i suoi punti qui mancano. */
async function elencoDeiPunti(file) {
  const s = await leggiJson(file, { punti: [] });
  return Object.defineProperty((s.punti ?? []).filter((p) => Number.isSafeInteger(p.turno)).map((p) => ({
    turno: p.turno, ...(Number.isSafeInteger(p.seqAvvio) ? { seqAvvio: p.seqAvvio } : {}), alle: p.alle, annullabile: Boolean(p.commit), ...(p.motivo ? { motivo: p.motivo } : {}), fuori: p.fuori?.length ?? 0,
  })), 'daParte', { value: (await fsp.readdir(dirname(file)).catch(() => [])).some((x) => x.startsWith(`${basename(file)}.illeggibile-`)) });
}

/** Coi file tornati indietro torna anche ciò che il registro diceva di loro: nullo ⇒ non ne diceva niente, assente ⇒ non è mai cambiato. */
async function rimettiLeVoci(store, percorsi, voci) {
  const reg = await leggiJson(fileRegistro(store), {});
  for (const rel of percorsi.filter((x) => Object.hasOwn(voci ?? {}, x))) {
    delete reg[rel];
    if (voci[rel]) reg[rel] = voci[rel];
  }
  await scriviAtomico(fileRegistro(store), JSON.stringify(reg));
}

/** Revisione del Desktop 29/10: i file che qualcun altro ha cambiato durante il turno, prima che TALOS li riscrivesse. */
const annotaAltri = (store, sessionId, turno, rel, motivo) => cambiaIlPunto(store, sessionId, turno, (p) => { p.altri = { ...(p.altri ?? {}), [rel]: motivo }; });

/**
 * Ciò che TALOS sta per coprire non è suo (la persona, un comando): la voce del registro lo ricorda in `sopra`, e il ricordo passa alle
 * scritture dopo, finché quel lavoro non è in git (`salvatoInGit`). `sopra.id`: il contenuto trovato e quelli che TALOS ci ha scritto sopra
 * (`ora`), anche con gli a capo di Unix. Una voce nata prima di questa versione non sa dirlo: vale come allora.
 */
async function lavoroSotto(assoluto, prima, precedente, ora) {
  if (prima?.tipo === 'assente') return {};
  const suo = prima?.tipo === 'file' && prima.sha === precedente?.sha256;
  if (suo && !precedente.sopra) return {};
  const testa = await inTesta(assoluto); // ciò che era già in HEAD non prova che il lavoro di sotto sia stato salvato
  const id = [...new Set([...(suo ? precedente.sopra.id : [prima?.id, prima?.idLf]), ...[ora.id, ora.idLf].filter((x) => x !== testa)])].filter(Boolean);
  return { sopra: { id: [...id.slice(0, 2), ...id.slice(2).slice(2 - CONTENUTI_SOPRA)] } }; // i primi due: com'era prima di TALOS
}

/** L'identità del file in HEAD, nel deposito della persona; niente, se non c'è, o se è un clone parziale e andrebbe scaricato (un programma del remoto). */
const inTesta = async (assoluto) => /^\d+ blob ([0-9a-f]+)\t/u.exec((await eseguiGit(dirname(assoluto), ['--literal-pathspecs', 'ls-tree', 'HEAD', '--', basename(assoluto)], { GIT_NO_LAZY_FETCH: '1' })).stdout)?.[1];

/** Il lavoro ricordato in `sopra` è al sicuro nel deposito della persona? Solo se HEAD contiene proprio uno di quei contenuti. */
const salvatoInGit = async (assoluto, sopra) => sopra.id.includes(await inTesta(assoluto));

/** Di chi è il file che TALOS trova prima di scrivere: nullo se è di questa conversazione (o di una voce senza conversazione). */
function autoreTrovato({ tipo, sha }, voce, sessionId, altrimenti) {
  if (tipo !== 'file' || !voce || voce.sha256 !== sha) return altrimenti;
  return voce.sessionId && voce.sessionId !== sessionId ? 'altra-chat' : null;
}

/**
 * Dopo un attrezzo: nel registro entra solo ciò che TALOS ha scritto davvero. `voci`: percorso assoluto → `{ prima, sessionId, turno }`.
 * L'esito vale per l'ULTIMO percorso segnato; uno rimasto da un attrezzo mai concluso è dubbio. Fallita o dubbia: file uguale a prima ⇒
 * non è successo niente (`invariata`); cambiato ⇒ non si sa di chi è, quindi è della persona.
 */
async function registraLeScritture(store, progetto, voci, { riuscita, alle, invariata }) {
  const reg = await leggiJson(fileRegistro(store), {});
  const ultima = [...voci.keys()].at(-1);
  for (const [assoluto, voce] of voci) {
    const rel = relativoAlProgetto(progetto, assoluto);
    if (rel === null) continue;
    const ora = await statoDelFile(assoluto, { conLf: true });
    if (riuscita && assoluto === ultima && ora.tipo !== 'illeggibile') {
      const precedente = reg[rel];
      /* la prima del turno: che cosa diceva il registro del file com'è nella foto (`rimettiLeVoci`) */
      await cambiaIlPunto(store, voce.sessionId, voce.turno, (p) => !Object.hasOwn(p.voci ?? {}, rel) && (p.voci = { ...p.voci, [rel]: precedente ?? null }));
      delete reg[rel];
      reg[rel] = { sha256: ora.sha, alle: alle(), sessionId: voce.sessionId, turno: voce.turno, ...await lavoroSotto(assoluto, voce.prima, precedente, ora) }; // sha256 null = l'agente l'ha cancellato
      continue;
    }
    const { prima } = voce;
    if (prima && prima.tipo !== 'illeggibile' && prima.tipo === ora.tipo && prima.sha === ora.sha) { invariata(voce, rel); continue; }
    await annotaAltri(store, voce.sessionId, voce.turno, rel, 'persona');
  }
  const chiavi = Object.keys(reg);
  for (const k of chiavi.slice(0, Math.max(0, chiavi.length - VOCI_DEL_REGISTRO))) delete reg[k];
  await fsp.mkdir(store, { recursive: true });
  await scriviAtomico(fileRegistro(store), JSON.stringify(reg));
}

/** Il contenuto che TALOS ha trovato prima di scrivere e che non era il suo: serve a `motiviPerLasciare`. */
const annotaEstraneo = (store, sessionId, turno, rel, { id, motivo }) => cambiaIlPunto(store, sessionId, turno, (p) => {
  const gia = p.estranei?.[rel];
  p.estranei = { ...(p.estranei ?? {}), [rel]: { id: [...new Set([...(gia?.id ?? []), id])], motivo: gia?.motivo === 'persona' ? 'persona' : motivo } };
});

/** Tutto ciò che c'è in una foto: percorso → `{ tipo: 'file' | 'archivio' | 'altro', id }` (`archivio`: un altro archivio git; `altro`: un collegamento). */
async function elencoFoto(a, store, progetto, commit) {
  const foto = new Map();
  for (const riga of pezziZ(await a.gitOk(store, progetto, ['ls-tree', '-r', '-z', '--full-tree', commit]))) {
    const taglio = riga.indexOf('\t');
    const [modo, , id] = riga.slice(0, taglio).split(' ');
    foto.set(riga.slice(taglio + 1), { tipo: modo.startsWith('100') ? 'file' : modo === '160000' ? 'archivio' : 'altro', id });
  }
  return foto;
}

const eUnGitignore = (rel) => rel === '.gitignore' || rel.endsWith('/.gitignore');

/**
 * Fra i file nuovi rispetto alla foto, quelli che ALLORA erano ignorati: c'erano già, forse, e la foto non poteva vederli. Si guarda solo
 * se un `.gitignore` è cambiato. Le regole di allora si rimettono in una cartella nostra e vuota e si chiedono a git (`ignorati`).
 */
async function ignoratiAllora(a, store, foto, cambiati) {
  const nuovi = cambiati.filter((c) => c.stato === 'A').map((c) => c.percorso);
  if (!nuovi.length || !cambiati.some((c) => eUnGitignore(c.percorso))) return [];
  const regole = await fsp.mkdtemp(join(store, 'indici', 'regole-'));
  try {
    for (const [rel, voce] of foto) {
      if (voce.tipo !== 'file' || !eUnGitignore(rel)) continue;
      const dove = join(regole, rel);
      await fsp.mkdir(dirname(dove), { recursive: true });
      await fsp.writeFile(dove, (await a.gitOk(store, regole, ['cat-file', 'blob', voce.id])).stdout);
    }
    return await ignorati(a, store, regole, nuovi);
  } finally { await fsp.rm(regole, { recursive: true, force: true }).catch(() => {}); }
}

/** Perché un file cambiato si lascia com'è, prima ancora di guardare il registro: percorso → `{ motivo, durante? }`. */
async function motiviPerLasciare(a, { store, progetto, punti, cambiati, foto, archivi, illeggibili }) {
  const motivi = new Map();
  if (!cambiati.length) return motivi;
  const fuoriDallaFoto = new Set([...(punti[0].grandi ?? []), ...await ignoratiAllora(a, store, foto, cambiati)]);
  /* cambiati da qualcun altro durante un turno, prima che TALOS li riscrivesse (`annotaAltri`): la versione di TALOS li contiene */
  const altri = Object.assign({}, ...punti.map((p) => (p.altri && typeof p.altri === 'object' ? p.altri : {})));
  /* lo stesso fra un turno e l'altro (`annotaEstraneo`): ciò che TALOS ha trovato non era suo e non è nemmeno nella foto scelta */
  const estranei = new Map();
  for (const p of punti) {
    for (const [rel, e] of Object.entries(p.estranei ?? {})) {
      const id = Array.isArray(e?.id) ? e.id : [null];
      if (id.every((x) => x !== null && x === foto.get(rel)?.id)) continue;
      if (estranei.get(rel) !== 'persona') estranei.set(rel, e?.motivo);
    }
  }
  for (const { percorso } of cambiati) {
    const durante = Object.hasOwn(altri, percorso);
    const chi = durante ? altri[percorso] : estranei.get(percorso);
    let motivo = null;
    if (fra(archivi, percorso)) motivo = 'altro-archivio';
    else if (fuoriDallaFoto.has(percorso) || fra(punti[0].illeggibili ?? [], percorso) || (chi === 'persona' && !foto.has(percorso))) motivo = 'non-nella-foto';
    else if (fra(illeggibili, percorso)) motivo = 'bloccato';
    /* limite: nei punti nati prima della 0.2.10 `persona` può voler dire «non si sa»; il file resta comunque fuori */
    else if (chi) motivo = chi === 'persona' || chi === 'altra-chat' ? chi : 'non-di-talos';
    if (motivo) motivi.set(percorso, { motivo, ...(durante ? { durante: true } : {}) });
  }
  return motivi;
}

/** Un ripristino fermato a metà (la corrente, git ucciso) lascia il file che git stava scrivendo assente, o col solo inizio (e zeri dove il
 *  disco non aveva ancora i dati). `voci`: i contenuti che potevano essere in arrivo. Nel dubbio no. */
async function eMonco(a, store, progetto, rel, voci) {
  const inArrivo = voci.filter((v) => v?.tipo === 'file');
  if (await ancoraQuello(progetto, rel, null)) return inArrivo.length > 0;
  const { id } = await statoDelFile(join(progetto, rel));
  if (!id || !(await ancoraQuello(progetto, rel, { tipo: 'file', id }))) return false;
  const byte = await fsp.readFile(join(progetto, rel));
  let n = byte.length;
  while (n > 0 && byte[n - 1] === 0) n -= 1;
  const interi = await Promise.all(inArrivo.map(async (v) => (await a.gitOk(store, progetto, ['cat-file', 'blob', v.id])).stdout));
  return interi.some((intero) => n < intero.length && byte.length <= intero.length && intero.subarray(0, n).equals(byte.subarray(0, n)));
}

/** I ripristini rimasti a metà, dal più recente: `(rel)` → la foto col file com'era prima, se è rimasto monco per colpa loro; se no nullo. */
async function ripristiniInterrotti(a, store, progetto, punti) {
  const sospesi = punti.filter((x) => x.inCorso && x.da && Array.isArray(x.file)).reverse();
  const foto = await Promise.all(sospesi.map((p) => Promise.all([p.da, p.commit].map((c) => elencoFoto(a, store, progetto, c)))));
  return async (rel) => {
    for (const [i, p] of sospesi.entries()) if (p.file.includes(rel) && !p.bloccati?.includes(rel) && await eMonco(a, store, progetto, rel, foto[i].map((f) => f.get(rel))).catch(() => false)) return { commit: p.commit, foto: foto[i][1] };
    return null;
  };
}

/** Perché un file cambiato non torna indietro da solo, a guardare il registro: nullo se l'ultima scrittura è di questa conversazione. */
function motivoDalRegistro(voce, adesso, sessionId) {
  if (!voce) return 'non-di-talos';
  if (adesso.tipo === 'illeggibile' || adesso.sha !== voce.sha256) return 'persona';
  return voce.sessionId && voce.sessionId !== sessionId ? 'altra-chat' : null;
}

/** Il piano di un annullamento (vedi `anteprima`). Senza diff porta anche `visti`: il contenuto su cui ha deciso, file per file. */
async function pianifica(a, store, progetto, sessionId, turno, { conDiff }) {
  const s = await leggiJson(fileSessione(store, sessionId), { punti: [] });
  const punti = (s.punti ?? []).filter((p) => Number.isSafeInteger(p.turno) && p.turno >= turno);
  const punto = punti[0] ?? null;
  if (!punto) return { ok: false, motivo: 'nessun-punto' };
  if (!punto.commit) return { ok: false, motivo: punto.motivo ?? 'nessun-punto', turno: punto.turno };
  const fuori = [...new Set(punti.flatMap((p) => p.fuori ?? []))];
  const indice = indiceDi(store, 'anteprima');
  const reg = await leggiJson(fileRegistro(store), {});
  let cambiati, grandi, motivi, interrotto;
  try {
    const { illeggibili, ...adesso } = await a.fotografaNellIndice(store, progetto, indice, punto.commit);
    grandi = adesso.grandi;
    const foto = await elencoFoto(a, store, progetto, punto.commit);
    const righe = await righeCambiate(a, store, progetto, indice, punto.commit);
    const dette = cambiatiDaAllora({ righe, foto, illeggibili, reg, sessionId, turno });
    cambiati = dette.cambiati;
    motivi = await motiviPerLasciare(a, { store, progetto, punti, cambiati, foto, archivi: dette.archivi, illeggibili });
    for (const rel of dette.incerti) if (motivi.get(rel)?.motivo === 'bloccato') motivi.get(rel).motivo = 'illeggibile';
    interrotto = await ripristiniInterrotti(a, store, progetto, s.punti);
  } catch (e) { return { ok: false, motivo: 'git', dettaglio: String(e?.message ?? e).slice(0, 300) }; }
  const ripristina = [];
  const salta = [];
  const visti = new Map();
  for (const c of cambiati) {
    let lasciato = motivi.get(c.percorso);
    if (!lasciato) {
      const adesso = await statoDelFile(join(progetto, c.percorso));
      const motivo = motivoDalRegistro(reg[c.percorso], adesso, sessionId);
      if (!motivo) { ripristina.push(c); visti.set(c.percorso, adesso.id); continue; }
      lasciato = { motivo };
    }
    if (!SENZA_COPIA.has(lasciato.motivo) && await interrotto(c.percorso)) lasciato = { motivo: 'interrotto' };
    salta.push({ ...c, ...lasciato });
  }
  let diff = '';
  let troncato = false;
  if (conDiff && cambiati.length) {
    const d = await a.git(store, progetto, ['diff', '--cached', '--no-color', '--no-renames', '--no-ext-diff', '--no-textconv', '--submodule=short', punto.commit], { indice });
    const b = d.stdout;
    troncato = b.length > TETTO_DIFF_BYTE;
    diff = (troncato ? b.subarray(0, TETTO_DIFF_BYTE) : b).toString('utf8');
  }
  return {
    ok: true, turno: punto.turno, commit: punto.commit, alle: punto.alle,
    ripristina, salta, fuori, troppoGrandi: grandi, ...(conDiff ? { diff, troncato } : { visti, interrotto, voci: Object.assign({}, ...punti.map((p) => p.voci).reverse()) }), // vince il punto più vecchio
  };
}

/**
 * Il file è ancora quello che la foto `voce` dice (nullo = non c'era)? Ogni cartella del percorso si guarda con `lstat`: un collegamento
 * simbolico, una giunzione o un file al posto di una cartella ⇒ no, perché scrivere lì toccherebbe un altro posto. No anche nel dubbio.
 */
async function ancoraQuello(progetto, rel, voce) {
  const parti = rel.split('/');
  let qui = progetto;
  for (const [i, parte] of parti.entries()) {
    qui = join(qui, parte);
    let st;
    try { st = await fsp.lstat(qui); } catch (e) { return e?.code === 'ENOENT' && !voce; }
    if (st.isSymbolicLink()) return false;
    if (i < parti.length - 1) { if (!st.isDirectory()) return false; } else if (!st.isFile()) return false;
  }
  return voce?.tipo === 'file' && (await statoDelFile(qui)).id === voce.id;
}

async function rimetti(a, store, progetto, commit, percorsi) {
  const elenco = join(store, 'indici', `${process.pid}-rimetti.txt`);
  await fsp.writeFile(elenco, `${percorsi.join('\0')}\0`);
  return a.git(store, progetto, [...await senzaFiltri(a, store, progetto), '--literal-pathspecs', 'restore', `--source=${commit}`, '--worktree',
    `--pathspec-from-file=${elenco}`, '--pathspec-file-nul'], { indice: indiceDi(store, 'rimetti') });
}

/**
 * Porta i `percorsi` allo stato della foto `verso`, per «Annulla» e per «Rifai». `da` è la foto che contiene ciò che c'è adesso: un file si
 * tocca solo se poco prima era ancora uguale a lì (un lotto alla volta: il limite è detto alla regola 5). Mai un'eccezione: chi chiama
 * riceve, file per file, che cosa è tornato (`fatti`), che cosa è rimasto com'era (`saltati`, `nonTolti`), che cosa non è tornato
 * (`nonRimessi`) e, fra questi, che cosa non è nemmeno più com'era (`monchi`).
 */
async function portaAllaFoto(a, store, progetto, { verso, da, percorsi }) {
  const fatti = [];
  const saltati = [];
  const nonTolti = [];
  const nonRimessi = [];
  const monchi = [];
  const intatto = (rel) => ancoraQuello(progetto, rel, da.foto.get(rel) ?? null).catch(() => false);
  for (const rel of percorsi.filter((p) => !verso.foto.has(p))) {
    if (!(await intatto(rel))) { saltati.push(rel); continue; }
    try { await fsp.rm(join(progetto, rel), { force: true }); fatti.push(rel); } catch { nonTolti.push(rel); }
  }
  const daRimettere = percorsi.filter((p) => verso.foto.has(p));
  for (let i = 0; i < daRimettere.length; i += FILE_PER_LOTTO) {
    const lotto = [];
    for (const rel of daRimettere.slice(i, i + FILE_PER_LOTTO)) (await intatto(rel) ? lotto : saltati).push(rel);
    if (!lotto.length) continue;
    const r = await rimetti(a, store, progetto, verso.commit, lotto).catch(() => null);
    if (r?.codice === 0) { fatti.push(...lotto); continue; }
    /* git si è fermato a metà: si guarda quali sono tornati, e uno sparito o rimasto monco si riprende dalla foto di com'era */
    for (const rel of lotto) {
      if (await ancoraQuello(progetto, rel, verso.foto.get(rel)).catch(() => false)) { fatti.push(rel); continue; }
      nonRimessi.push(rel);
      if (!da.foto.has(rel) || !(await eMonco(a, store, progetto, rel, [verso.foto.get(rel)]).catch(() => false))) continue;
      await rimetti(a, store, progetto, da.commit, [rel]).catch(() => null);
      if (!(await intatto(rel))) monchi.push(rel);
    }
  }
  /* saltati perché non si leggono (o si sono liberati proprio adesso), non perché cambiati: si può riprovare */
  const bloccati = [];
  for (const rel of saltati) if ((await statoDelFile(join(progetto, rel))).tipo === 'illeggibile' || await intatto(rel)) bloccati.push(rel);
  return { fatti, saltati, bloccati, nonTolti, nonRimessi, monchi };
}

/** «Annulla» dentro la fila dell'archivio (vedi `ripristina`). */
async function annullaDalPunto(a, { store, progetto, sessionId, turno, includi }) {
  const piano = await pianifica(a, store, progetto, sessionId, turno, { conDiff: false });
  if (!piano.ok) return piano;
  const nominati = new Set((Array.isArray(includi) ? includi : []).filter((x) => typeof x === 'string'));
  /* ciò che non è nella foto non si può rimettere, nemmeno su richiesta: si potrebbe solo cancellare */
  const scelti = piano.salta.filter((s) => !SENZA_COPIA.has(s.motivo) && nominati.has(s.percorso)).map((s) => s.percorso);
  const lasciati = piano.salta.filter((s) => !scelti.includes(s.percorso));
  const nomi = (voci) => voci.map((s) => s.percorso);
  /* `durante`: i saltati perché cambiati da qualcun altro mentre il turno lavorava (chi chiama lo dice per nome) */
  const per = (motivo) => nomi(lasciati.filter((s) => s.motivo === motivo));
  const detti = { durante: nomi(lasciati.filter((s) => s.durante)), senzaCopia: per('non-nella-foto'), bloccati: [...per('bloccato'), ...per('illeggibile')], altroArchivio: per('altro-archivio'), fuori: piano.fuori };
  const bersagli = [...nomi(piano.ripristina), ...scelti];
  if (!bersagli.length) return { ok: true, ripristinati: [], saltati: nomi(lasciati), ...detti };
  /* una foto PRIMA: l'annullamento si può annullare (Hermes, «pre-rollback snapshot»). Senza, o senza il punto che la ritrova, non si tocca niente */
  const chiave = `a${a.clock()}`;
  let verso, da, chiusi, file;
  try {
    /* un file scelto ma monco torna prima intero: se no la foto terrebbe il pezzo, e «Rifai» non arriverebbe più al lavoro della persona */
    for (const rel of scelti) {
      const intero = await piano.interrotto(rel);
      if (intero && fra((await a.scatta(store, progetto, `TALOS: before making ${rel} whole again`)).illeggibili, rel)) throw new Error(`no copy of ${rel}`); // un pezzo di git, o la persona che l'ha accorciato: non si sa
      if (intero && !intero.foto.has(rel)) await fsp.rm(join(progetto, rel), { force: true });
      else if (intero && (await rimetti(a, store, progetto, intero.commit, [rel])).codice !== 0) throw new Error(`not whole again: ${rel}`);
    }
    const { commit, illeggibili } = await a.scatta(store, progetto, `TALOS: before undoing to turn ${piano.turno} of ${sessionId}`);
    chiusi = bersagli.filter((rel) => fra(illeggibili, rel)); // bloccati dopo il piano: di com'è adesso non c'è una copia, quindi non si toccano
    file = bersagli.filter((rel) => !chiusi.includes(rel));
    da = { commit, foto: await elencoFoto(a, store, progetto, commit) };
    verso = { commit: piano.commit, foto: await elencoFoto(a, store, progetto, piano.commit) };
    /* `da` e `file`: ciò che serve a «Rifai» per sapere che cosa ha cambiato l'annullamento, e verso quale stato; `registro`: di chi erano
       quei file, per rimettere anche quello; `inCorso`: se TALOS si spegne adesso, al giro dopo si sa che il lavoro è rimasto a metà */
    const reg = await leggiJson(fileRegistro(store), {});
    /* `segue`: si ripreme «Annulla» dopo aver chiuso il programma che bloccava un file. È lo stesso annullamento, e «Rifai» li rifà insieme */
    const u = (await leggiJson(fileSessione(store, sessionId), { punti: [] })).punti?.at(-1);
    const continua = u?.tipo === 'prima-di-annullare' && u.da === piano.commit && !u.rifatto && !u.inCorso;
    await a.annotaPunto(store, progetto, sessionId, {
      chiave, turno: null, tipo: 'prima-di-annullare', commit, da: piano.commit, file, alle: new Date(a.clock()).toISOString(),
      registro: Object.fromEntries(file.map((rel) => [rel, reg[rel] ?? null])), inCorso: true, ...(continua ? { segue: u.chiave } : {}),
    });
  } catch (e) {
    a.avvisa({ tipo: 'foto', motivo: 'copia-di-sicurezza-fallita', dettaglio: String(e?.message ?? e).slice(0, 300) });
    return { ok: false, motivo: 'copia-di-sicurezza-fallita', causa: e?.motivo ?? 'git', turno: piano.turno };
  }
  /* cambiato fra il piano e la foto: la foto ce l'ha, ma il piano aveva deciso su un altro contenuto */
  const mossi = new Set([...piano.visti].filter(([rel, id]) => !chiusi.includes(rel) && (da.foto.get(rel)?.id ?? null) !== id).map(([rel]) => rel));
  const r = await portaAllaFoto(a, store, progetto, { verso, da, percorsi: file.filter((rel) => !mossi.has(rel)) });
  try {
    await chiudiIlPunto(a, store, progetto, sessionId, chiave, r);
    await rimettiLeVoci(store, r.fatti, piano.voci);
  } catch (e) { a.avvisa({ tipo: 'registro', motivo: e?.message }); }
  const esito = { nonTolti: r.nonTolti, nonRimessi: r.nonRimessi, saltati: [...nomi(lasciati), ...chiusi, ...mossi, ...r.saltati], ...detti, bloccati: [...detti.bloccati, ...chiusi] };
  if (!r.fatti.length && r.nonRimessi.length) return { ok: false, motivo: 'non-rimessi', turno: piano.turno, ripristinati: [], ...esito };
  return { ok: true, ripristinati: r.fatti, ...esito };
}

/** Il punto «prima di annullare» dice solo ciò che l'annullamento ha cambiato davvero; se non ha cambiato niente se ne va. Con un file rimasto
 *  monco resta aperto (`inCorso`). Un annullamento interrotto prima non risponde più dei file che questo ha rimesso. */
async function chiudiIlPunto(a, store, progetto, sessionId, chiave, { fatti: rimessi, monchi }) {
  const fatti = [...rimessi, ...monchi];
  const f = fileSessione(store, sessionId);
  const s = await leggiJson(f, { punti: [] });
  const p = (s.punti ?? []).findLast((x) => x.chiave === chiave); // l'ultimo: a orologio fermo due annullamenti hanno la stessa chiave
  if (!p) return;
  if (!monchi.length) delete p.inCorso;
  for (const x of s.punti) if (x !== p && x.inCorso && Array.isArray(x.file)) x.file = x.file.filter((rel) => !rimessi.includes(rel));
  if (fatti.length) p.file = fatti;
  else s.punti = s.punti.filter((x) => x !== p);
  await scriviAtomico(f, JSON.stringify(s, null, 1));
  if (!fatti.length) await a.git(store, progetto, ['update-ref', '-d', `refs/talos/punti/${sessionId}/${chiave}`]);
}

/** «Rifai» dentro la fila dell'archivio (vedi `rifai`). */
async function rifaiLUltimo(a, { store, progetto, sessionId }) {
  const f = fileSessione(store, sessionId);
  const s = await leggiJson(f, { punti: [] });
  const annulli = (s.punti ?? []).filter((x) => x.tipo === 'prima-di-annullare');
  /* rifatto l'ultimo, resta ciò che un annullamento interrotto prima aveva già cambiato */
  const p = annulli.at(-1)?.rifatto ? annulli.findLast((x) => x.inCorso && x.file?.length) ?? annulli.at(-1) : annulli.at(-1);
  if (!p?.commit || !p.da || !Array.isArray(p.file)) return { ok: false, motivo: 'niente-da-rifare' };
  if (p.rifatto) return { ok: false, motivo: 'gia-rifatto' };
  const salva = () => scriviAtomico(f, JSON.stringify(s, null, 1));
  const lette = async (commit) => ({ commit, foto: await elencoFoto(a, store, progetto, commit) });
  const passi = [];
  try {
    for (const x of catenaDi(annulli, p)) passi.push({ x, verso: await lette(x.commit), da: await lette(x.da) }); // `da`: com'era il file dopo l'annullamento
  } catch (e) { return { ok: false, motivo: 'git', dettaglio: String(e?.message ?? e).slice(0, 300) }; }
  /* un annullamento (o un «Rifai») rimasto a metà: un file già a posto, o rimasto monco, si riprende da com'è adesso */
  for (const { x, verso, da } of passi) {
    for (const rel of x.inCorso ? x.file.filter((n) => !x.bloccati?.includes(n)) : []) { // un bloccato non l'ha toccato nessuno: se è corto, l'ha accorciato la persona
      if (!(await ancoraQuello(progetto, rel, verso.foto.get(rel) ?? null)) && !(await eMonco(a, store, progetto, rel, [da.foto.get(rel), verso.foto.get(rel)]).catch(() => false))) continue;
      const { id } = await statoDelFile(join(progetto, rel));
      if (id) da.foto.set(rel, { tipo: 'file', id }); else da.foto.delete(rel);
    }
  }
  for (const { x } of passi) { x.inCorso = true; delete x.bloccati; } // tutti prima di cominciare: se TALOS si spegne, il prossimo «Rifai» trova anche quelli non iniziati
  await salva();
  const r = { fatti: [], saltati: [], bloccati: [], nonTolti: [], nonRimessi: [] };
  for (const { x, verso, da } of passi) {
    const uno = await portaAllaFoto(a, store, progetto, { verso, da, percorsi: x.file });
    /* i file tornano quelli di prima e il registro dice di loro ciò che diceva prima: uno che non era di TALOS non lo diventa */
    await rimettiLeVoci(store, uno.fatti, x.registro);
    const resta = [...uno.bloccati, ...uno.nonTolti, ...uno.nonRimessi]; // ciò che non è tornato si può riprovare, e si riprova solo quello
    uno.saltati.push(...(x.lasciati ?? [])); // lasciati alla persona da un «Rifai» fallito, di cui la pagina ha mostrato solo il motivo: si dicono, non si riprovano
    delete x.lasciati;
    x.rifatto = resta.length === 0;
    if (x.rifatto) delete x.inCorso; else Object.assign(x, { file: resta, bloccati: uno.bloccati });
    const lasciati = x.rifatto || uno.fatti.length ? [] : [...new Set(uno.saltati)].filter((rel) => !resta.includes(rel));
    if (lasciati.length) x.lasciati = lasciati;
    await salva();
    for (const k of Object.keys(r)) r[k].push(...uno[k]);
  }
  const [saltati, bloccati] = [r.saltati, r.bloccati].map((nomi) => [...new Set(nomi)].filter((rel) => !r.fatti.includes(rel)));
  const esito = { rifatti: r.fatti, saltati, bloccati, nonTolti: r.nonTolti, nonRimessi: r.nonRimessi };
  return !r.fatti.length && r.nonRimessi.length ? { ok: false, motivo: 'non-rimessi', ...esito } : { ok: true, ...esito };
}

/**
 * `cartellaDelloStore(progetto)` → la cartella dove vive l'archivio di QUEL progetto (fuori dal progetto: il server passa la
 * cartella dati del progetto, PO-26). `eseguiGitFn` solo per le prove.
 */
export function creaPuntiDiRipristino({
  cartellaDelloStore,
  eseguiGitFn = null,
  clock = () => Date.now(),
  contaFileFn = contaFile,
  avvisa = () => {},
} = {}) {
  if (typeof cartellaDelloStore !== 'function') throw new TypeError('creaPuntiDiRipristino: cartellaDelloStore is required.');
  const code = new Map(); // store → la fine dell'ultima operazione: un archivio, un'operazione alla volta
  const fatti = new Set(); // `${sessione}:${turno}` già fotografati (o rinunciati) in questo processo
  const inSospeso = new Map(); // progetto → percorsi assoluti che un attrezzo sta scrivendo
  let versioneGit = null; // null = da misurare; { ok, motivo }
  /* PERF 29/10/2026: `${sessione}:${turno}` → la foto partita all'inizio del giro ({ progetto, esito }), finché la prima scrittura non
     la prende. Un turno senza scritture la lascia qui e non diventa un punto; il turno dopo della stessa sessione la scavalca. */
  const anticipate = new Map();

  /**
   * Il file è cambiato (o è nato) da quando la foto è partita? Un file che non c'è, no: la foto dice già che mancava. I 10 ms: su
   * Windows la data di un file scritto PRIMA di `Date.now()` esce fino a 1,2 ms dopo (misurato, due orologi diversi); e ciò che cambia
   * nei primi 10 ms la foto lo vede lo stesso, perché `add -A` legge i file solo dopo almeno due processi git.
   */
  async function cambiatoDopo(assoluto, dalle) {
    const st = await fsp.stat(assoluto).catch(() => null);
    return Boolean(st) && Math.max(st.mtimeMs, st.ctimeMs) > dalle + 10;
  }

  function inFila(store, lavoro) {
    const prima = code.get(store) ?? Promise.resolve();
    const dopo = prima.then(lavoro, lavoro);
    code.set(store, dopo.catch(() => {}));
    return dopo;
  }

  async function git(store, progetto, argomenti, { indice = null, cwd = progetto, senzaArchivio = false, ingresso = null } = {}) {
    /* un git ucciso lascia il lucchetto del suo indice. `indice` viene da `indiceDi`: è nostro (archivio e pid) e si usa in fila, quindi è un resto */
    /* limite: con l'involucro `cmd\git.exe` il tempo scaduto uccide solo l'involucro, e il git vero può usarlo ancora per un momento */
    if (indice) await fsp.rm(`${indice}.lock`, { force: true }).catch(() => {});
    if (eseguiGitFn) return eseguiGitFn({ store, progetto, argomenti, indice, cwd, ingresso });
    const env = {
      /* `init --bare` rifiuta GIT_WORK_TREE (Hermes, `_init_store`, righe 529-531): lì non si danno né l'uno né l'altro */
      ...(senzaArchivio ? {} : { GIT_DIR: join(store, 'repo'), GIT_WORK_TREE: progetto }),
      ...(indice ? { GIT_INDEX_FILE: indice } : {}),
      GIT_CONFIG_GLOBAL: join(store, 'config-vuota'), GIT_CONFIG_SYSTEM: join(store, 'config-vuota'), GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'TALOS', GIT_AUTHOR_EMAIL: 'talos@localhost.invalid',
      GIT_COMMITTER_NAME: 'TALOS', GIT_COMMITTER_EMAIL: 'talos@localhost.invalid',
      GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_DEFAULT_HASH: 'sha1', // `statoDelFile` calcola l'identità in sha1
    };
    const policy = createProcessPolicy({ allowedExecutables: ['git'], cwdRoot: cwd, envAllowlist: AMBIENTE });
    return new Promise((esci) => {
      /* `core.quotepath=false`: i percorsi del diff restano leggibili (la finestra lo divide file per file) */
      policy.execFile('git', ['-c', 'core.longpaths=true', '-c', 'core.autocrlf=false', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...senzaProgrammi(store), ...argomenti], {
        cwd, env, encoding: 'buffer', timeout: TIMEOUT_GIT_MS, maxBuffer: 64 * 1024 * 1024, windowsHide: true,
      }, (errore, stdout, stderr) => {
        esci({
          codice: errore ? (typeof errore.code === 'number' ? errore.code : -1) : 0,
          stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(String(stdout ?? '')),
          stderr: Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr ?? ''),
          assente: errore?.code === 'ENOENT',
        });
      }).stdin?.end(ingresso); // gli errori di questo canale li ascolta già `process-policy.mjs`
    });
  }
  async function gitOk(store, progetto, argomenti, opzioni) {
    const r = await git(store, progetto, argomenti, opzioni);
    if (r.codice !== 0) throw Object.assign(new Error(`git ${argomenti[0]}: ${r.stderr.trim().slice(0, 300) || r.codice}`), { codiceGit: r.codice });
    return r;
  }

  async function gitDisponibile(store, progetto) {
    if (versioneGit) return versioneGit;
    const r = await git(store, progetto, ['--version'], { cwd: progetto });
    if (r.assente) return (versioneGit = { ok: false, motivo: 'git-assente' });
    /* 19/10/2026: un errore che non è l'assenza (un timeout, un processo che non parte) NON si ricorda: si riprova la prossima volta.
       Ricordato, avrebbe tolto «Annulla» dal PC per tutta la vita del processo (`gitPresente`, session-registry). */
    if (r.codice !== 0) return { ok: false, motivo: 'git-assente' };
    const m = /(\d+)\.(\d+)/.exec(testo(r));
    const [a, b] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
    return (versioneGit = (a > GIT_MINIMO[0] || (a === GIT_MINIMO[0] && b >= GIT_MINIMO[1])) ? { ok: true } : { ok: false, motivo: 'git-vecchio' });
  }

  /* PERF 29/10/2026: le cartelle e l'archivio si preparano in due passi, perché fra i due si misura git. Prima `init --bare` partiva
     a ogni turno anche senza git (Mobile, (g)): falliva, avvisava, e al turno dopo ci riprovava. */
  async function preparaCartelle(progetto) {
    const store = await cartellaDelloStore(progetto);
    await fsp.mkdir(join(store, 'indici'), { recursive: true });
    await fsp.mkdir(join(store, 'sessioni'), { recursive: true });
    /* la configurazione «vuota» è un file vero: Git per Windows rifiuta `\\.\nul` («unable to access … Invalid argument», misurato) */
    await fsp.writeFile(join(store, 'config-vuota'), '', { flag: 'a' });
    return store;
  }

  async function preparaArchivio(store, progetto) {
    const repo = join(store, 'repo');
    try { await fsp.access(join(repo, 'HEAD')); } catch {
      await gitOk(store, progetto, ['init', '--bare', '--quiet', repo], { cwd: store, senzaArchivio: true });
      await fsp.mkdir(join(repo, 'info'), { recursive: true });
      await fsp.writeFile(join(repo, 'info', 'exclude'), `${ESCLUSIONI_DI_SERIE.join('\n')}\n`, 'utf8');
      await gitOk(store, progetto, ['config', 'gc.auto', '0'], { cwd: store });
    }
  }

  /** Mette nell'indice lo stato di adesso del progetto, senza i file oltre il tetto (torna quali ha tolto). */
  async function fotografaNellIndice(store, progetto, indice, base) {
    /*
     * PERF 29/10/2026 (sessione Talos performance, revisione del Desktop) — l'indice resta fra una foto e l'altra e si riallinea alla base
     * con `read-tree -m`: la fusione a un albero tiene le date di ogni voce uguale alla base, così `add -A` rilegge solo i file cambiati.
     * Prima l'indice si cancellava e `read-tree` senza `-m` perdeva tutte le date ⇒ ogni foto rileggeva l'intero progetto (Hermes fa lo
     * stesso, `checkpoint_manager.py` `_take`). Il «racy git» (un file cambiato nello stesso istante in cui l'indice è stato scritto) lo
     * copre git da sé e le prove lo cercano (IDX-03). Un indice che git non accetta si butta e si rifà come prima.
     * ⛔ Limite dichiarato, lo stesso di `git status`/`git diff` (accettato dal Desktop il 29/10): un file riscritto con la STESSA misura e
     *   con la data riportata a un secondo PIÙ VECCHIO non si vede. Provato: data vecchia di 10 s ⇒ cambio perso (prima di questa leva la
     *   rilettura completa lo prendeva). Succede con `cp -p`, `rsync -t` o unzip solo se anche la misura coincide; editor, scritture di
     *   TALOS, `git checkout` e npm mettono sempre la data di adesso.
     */
    const filtri = await senzaFiltri(a, store, progetto); // prima di `read-tree`, che rilegge un file toccato da poco, col suo filtro
    if (!base) await fsp.rm(indice, { force: true });
    else if ((await git(store, progetto, [...filtri, 'read-tree', '-m', base], { indice })).codice !== 0) {
      await fsp.rm(indice, { force: true });
      await gitOk(store, progetto, [...filtri, 'read-tree', base], { indice });
    }
    const illeggibili = await aggiungi(a, store, progetto, filtri, indice);
    const cambiati = pezziZ(await gitOk(store, progetto, base
      ? ['diff', '--cached', '--name-only', '--no-renames', '-z', base]
      : ['ls-files', '-z'], { indice }));
    const grandi = [];
    for (const rel of cambiati) {
      const st = await fsp.stat(join(progetto, rel)).catch(() => null);
      if (st && st.size > MASSIMO_BYTE_PER_FILE) grandi.push(rel);
    }
    if (grandi.length) {
      const elenco = join(store, 'indici', `${process.pid}-grandi.txt`);
      await fsp.writeFile(elenco, `${grandi.join('\0')}\0`);
      /* oltre il tetto: nell'indice resta com'era nel punto di partenza (o non c'è), così non risulta né cambiato né cancellato */
      await gitOk(store, progetto, base
        ? [...filtri, '--literal-pathspecs', 'reset', '--quiet', base, `--pathspec-from-file=${elenco}`, '--pathspec-file-nul']
        : [...filtri, '--literal-pathspecs', 'rm', '--cached', '--quiet', '--ignore-unmatch', `--pathspec-from-file=${elenco}`, '--pathspec-file-nul'], { indice });
    }
    return { grandi, illeggibili, filtri };
  }

  async function ultimo(store, progetto) {
    const r = await git(store, progetto, ['rev-parse', '--verify', '--quiet', `${RIF_ULTIMO}^{commit}`]);
    return r.codice === 0 && SHA.test(testo(r)) ? testo(r) : null;
  }

  /** La foto vera (Hermes `_take`). Torna lo sha del punto: nuovo, o il precedente se non è cambiato niente. */
  async function scatta(store, progetto, messaggio) {
    const n = await contaFileFn(progetto, MASSIMO_FILE);
    if (n > MASSIMO_FILE) throw Object.assign(new Error('too many files'), { motivo: 'troppi-file' });
    const prima = await ultimo(store, progetto);
    const indice = indiceDi(store, 'foto');
    const { grandi, illeggibili, filtri } = await fotografaNellIndice(store, progetto, indice, prima);
    const albero = testo(await gitOk(store, progetto, [...filtri, 'write-tree'], { indice })); // riscrive l'indice: anche lui può rileggere un file
    if (prima) {
      const alberoPrima = testo(await gitOk(store, progetto, ['rev-parse', `${prima}^{tree}`]));
      if (alberoPrima === albero) return { commit: prima, grandi, illeggibili };
    }
    const commit = testo(await gitOk(store, progetto, ['commit-tree', albero, ...(prima ? ['-p', prima] : []), '-m', messaggio], { indice }));
    await togliIlLucchettoVecchio(store);
    const cas = await git(store, progetto, ['update-ref', RIF_ULTIMO, commit, ...(prima ? [prima] : [])]);
    if (cas.codice !== 0) await gitOk(store, progetto, ['update-ref', RIF_ULTIMO, commit]); // un altro processo è passato prima: vince l'ultimo, la catena resta raggiungibile dai riferimenti delle sessioni
    return { commit, grandi, illeggibili };
  }

  async function annotaPunto(store, progetto, sessionId, voce) {
    const f = fileSessione(store, sessionId);
    const { punti } = await leggiJson(f, { punti: [] });
    punti.push(voce);
    const via = punti.splice(0, Math.max(0, punti.length - PUNTI_PER_SESSIONE));
    if (voce.commit) await gitOk(store, progetto, ['update-ref', `refs/talos/punti/${sessionId}/${voce.chiave}`, voce.commit]);
    for (const v of via) if (v.commit) await git(store, progetto, ['update-ref', '-d', `refs/talos/punti/${sessionId}/${v.chiave}`]);
    await scriviAtomico(f, JSON.stringify({ punti }, null, 1));
  }

  /** Tutti, senza taglio: chi legge ne dice il numero, e il numero deve essere quello vero. */
  const annotaFuori = (store, sessionId, turno, assoluto) => cambiaIlPunto(store, sessionId, turno, (p) => { p.fuori = [...new Set([...(p.fuori ?? []), assoluto])]; });

  /*
   * PERF 29/10/2026, revisione del Desktop — con la foto in anticipo la finestra fra la foto e la scrittura copre anche il tempo in cui
   * il modello pensa (anche minuti). Se la persona cambia X in quel tempo e poi TALOS lo modifica (la modifica della persona finisce DENTRO
   * la versione di TALOS), annullare rimetterebbe la X di inizio turno e la modifica della persona sparirebbe in silenzio. ⇒ A OGNI
   * scrittura del turno, PRIMA che l'attrezzo scriva: X già scritto da TALOS in questo turno ⇒ cambiato da altri se l'impronta di adesso
   * non è quella registrata; mai scritto ⇒ cambiato da altri se la sua data è dopo l'inizio della foto. `persona` se nel turno non è
   * girata la shell; con la shell non si sa chi è stato (`non-di-talos`, la scelta prudente). Annullare li salta e lo dice.
   */
  const turni = new Map(); // `${sessione}:${turno}` → { progetto, dalle, scritti: Set(rel), shell }
  function turnoDi(chiave, progetto, dalle) {
    turni.delete(chiave);
    while (turni.size >= 500) turni.delete(turni.keys().next().value);
    const t = { progetto, dalle, scritti: new Set(), shell: false };
    turni.set(chiave, t);
    return t;
  }
  async function cambiatoDaAltri(t, progetto, rel, assoluto) {
    if (!t.scritti.has(rel)) return cambiatoDopo(assoluto, t.dalle);
    const store = await cartellaDelloStore(progetto);
    const voce = (await leggiJson(fileRegistro(store), {}).catch(() => ({})))[rel];
    if (!voce) return cambiatoDopo(assoluto, t.dalle); // la scrittura di TALOS non è arrivata in fondo: conta la data
    return (await improntaDelFile(assoluto)) !== voce.sha256;
  }

  const valida = (sessionId) => typeof sessionId === 'string' && ID_SESSIONE.test(sessionId);
  const a = { git, gitOk, scatta, annotaPunto, fotografaNellIndice, clock, avvisa };

  /**
   * 22/12/2026 — com'è il file un istante prima che l'attrezzo scriva: dopo la foto del turno, così dice ciò che TALOS trova davvero.
   * Serve a sapere se una scrittura fallita ha cambiato qualcosa, e se il file di partenza era di qualcun altro (`annotaEstraneo`: in fila
   * ma senza aspettarla; la registrazione della scrittura si accoda dopo, quindi il registro letto qui è ancora quello di prima).
   */
  const conIlPrima = (fotografa) => async (richiesta = {}) => {
    const { sessionId, turno, progetto, percorso, cartellaAttrezzo = progetto, chiamante = sessionId } = richiesta;
    let rel = null;
    let assoluto = null;
    if (typeof progetto === 'string' && progetto && typeof percorso === 'string' && percorso) {
      assoluto = resolve(cartellaAttrezzo, percorso);
      rel = relativoAlProgetto(progetto, assoluto);
    }
    const primaVolta = !turni.get(`${sessionId}:${turno}`)?.scritti.has(rel);
    const esito = await fotografa(richiesta);
    const voce = rel === null ? null : inSospeso.get(`${progetto}\0${chiamante}`)?.get(assoluto);
    if (!voce) return esito;
    try {
      Object.assign(voce, { prima: await statoDelFile(assoluto, { conLf: true }), sessionId, turno, primaVolta });
      const { tipo, id } = voce.prima;
      if (tipo !== 'file' && tipo !== 'illeggibile') return esito;
      const motivo = [...turni.values()].some((t) => t.progetto === progetto && t.shell) ? 'non-di-talos' : 'persona';
      const store = await cartellaDelloStore(progetto);
      inFila(store, async () => {
        const chi = autoreTrovato(voce.prima, (await leggiJson(fileRegistro(store), {}).catch(() => ({})))[rel], sessionId, motivo);
        if (chi) await annotaEstraneo(store, sessionId, turno, rel, { id, motivo: chi });
      }).catch((e) => avvisa({ tipo: 'registro', motivo: e?.message }));
    } catch (e) { avvisa({ tipo: 'registro', motivo: e?.message }); }
    return esito;
  };

  return {
    /**
     * 19/10/2026 (trovato dal Mobile: sul telefono git non c'è e `file_changes_undo` si offriva lo stesso) — sincrono, per chi lega
     * gli attrezzi: `false` SOLO quando git è già stato misurato e manca (o è troppo vecchio); `null` finché non si è misurato.
     */
    gitPresente() { return versioneGit ? versioneGit.ok : null; },
    /** La misura di git, fatta una volta (il server la lancia all'avvio). `cartella`: una cartella che esiste, per il cwd. */
    async misuraGit(cartella) { return gitDisponibile(cartella, cartella); },
    /**
     * PERF 29/10/2026 (owner, sessione Talos performance) — la foto del turno parte all'INIZIO del giro, mentre il modello pensa, e la
     * prima scrittura la trova fatta: su un progetto grande erano ~5,2 s di git davanti alla prima scrittura (micro-scrittura, modello
     * finto). OpenCode `packages/core/src/session/runner/step.ts:74-76`: «The start snapshot only has to exist before local tools
     * run… captured while the provider request is in flight instead of delaying it». Sincrona e mai un'eccezione: chi la chiama non la
     * aspetta (la catena d'avvio della sessione è sincrona, P-13). `pronta` serve alle prove.
     */
    anticipa({ sessionId, turno, progetto } = {}) {
      const niente = { pronta: Promise.resolve(false) };
      if (!valida(sessionId) || !Number.isSafeInteger(turno) || typeof progetto !== 'string' || !progetto) return niente;
      if (versioneGit && !versioneGit.ok) return niente;
      if (cartellaTroppoLarga(progetto)) return niente;
      const chiave = `${sessionId}:${turno}`;
      if (fatti.has(chiave)) return niente;
      const gia = anticipate.get(chiave);
      if (gia) return { pronta: gia.esito.then(() => true) };
      for (const k of anticipate.keys()) if (k.startsWith(`${sessionId}:`)) anticipate.delete(k);
      while (anticipate.size >= 200) anticipate.delete(anticipate.keys().next().value);
      const dalle = Date.now(); // orologio vero: si confronta con le date dei file
      const esito = (async () => {
        const store = await preparaCartelle(progetto);
        return inFila(store, async () => {
          const disp = await gitDisponibile(store, progetto);
          if (!disp.ok) return { motivo: disp.motivo };
          await preparaArchivio(store, progetto);
          return { foto: await scatta(store, progetto, `TALOS: before turn ${turno} of ${sessionId}`), dalle };
        });
      })().catch((e) => ({ motivo: e?.motivo ?? 'git' }));
      anticipate.set(chiave, { progetto, esito });
      return { pronta: esito.then(() => true) };
    },
    /**
     * Prima di un attrezzo che scrive (`scrivi`, `file_edit`, `shell`): la foto del turno, una volta sola. `turno` è il numero
     * del turno della persona nella conversazione RADICE (le figlie scrivono dentro il turno della madre). Mai un'eccezione.
     */
    primaDiScrivere: conIlPrima(async ({ sessionId, turno, seqAvvio = null, progetto, percorso = null, cartellaAttrezzo = progetto, chiamante = sessionId } = {}) => {
      if (!valida(sessionId) || !Number.isSafeInteger(turno) || typeof progetto !== 'string' || !progetto) return { fatto: false, motivo: 'argomenti' };
      const assoluto = typeof percorso === 'string' && percorso ? resolve(cartellaAttrezzo, percorso) : null;
      if (assoluto) {
        /* per chiamante: due conversazioni nello stesso progetto non si mescolano le scritture in corso */
        const k = `${progetto}\0${chiamante}`;
        const s = inSospeso.get(k) ?? new Map();
        s.delete(assoluto); s.set(assoluto, { prima: null }); inSospeso.set(k, s); // l'ultimo segnato è quello dell'attrezzo in corso
      }
      const chiave = `${sessionId}:${turno}`;
      const giaFatto = fatti.has(chiave);
      const rel = assoluto ? relativoAlProgetto(progetto, assoluto) : null;
      if (giaFatto && !(assoluto && rel === null)) {
        const t = turni.get(chiave);
        if (t?.progetto === progetto) {
          if (!assoluto) t.shell = true;
          else {
            const altro = await cambiatoDaAltri(t, progetto, rel, assoluto).catch(() => false);
            t.scritti.add(rel);
            if (altro) {
              const motivo = t.shell ? 'non-di-talos' : 'persona';
              cartellaDelloStore(progetto).then((store) => inFila(store, () => annotaAltri(store, sessionId, turno, rel, motivo)))
                .catch((e) => avvisa({ tipo: 'registro', motivo: e?.message }));
            }
          }
        }
        return { fatto: false, motivo: 'gia-fatto' };
      }
      if (!giaFatto) {
        fatti.add(chiave);
        if (fatti.size > 5_000) fatti.delete(fatti.values().next().value); // i turni crescono: i più vecchi non tornano
        const t = turnoDi(chiave, progetto, Date.now()); // prima della foto: la data è al più presto quella vera, mai dopo
        if (!assoluto) t.shell = true;
        else if (rel !== null) t.scritti.add(rel);
      }
      if (cartellaTroppoLarga(progetto)) return { fatto: false, motivo: 'cartella-troppo-larga' };
      /* la foto in anticipo di questo turno, se c'è e se è dello stesso progetto: si aspetta (può essere ancora in corso) */
      const anticipo = giaFatto ? null : anticipate.get(chiave);
      if (anticipo) anticipate.delete(chiave);
      const pronto = anticipo && anticipo.progetto === progetto ? await anticipo.esito : null;
      let store;
      try { store = await preparaCartelle(progetto); } catch (e) { avvisa({ tipo: 'store', motivo: e?.message }); return { fatto: false, motivo: 'store' }; }
      return inFila(store, async () => {
        if (giaFatto) { // solo per dire che una scrittura è uscita dal progetto
          await annotaFuori(store, sessionId, turno, assoluto).catch(() => {});
          return { fatto: false, motivo: 'gia-fatto' };
        }
        const disp = await gitDisponibile(store, progetto);
        const alle = new Date(clock()).toISOString();
        const fuori = assoluto && relativoAlProgetto(progetto, assoluto) === null ? [assoluto] : [];
        /* la sequenza del RunStarted del turno: il messaggio della persona a schermo la porta (`giro:<sequenza>`) */
        const seq = Number.isSafeInteger(seqAvvio) ? { seqAvvio } : {};
        if (!disp.ok) {
          await annotaPunto(store, progetto, sessionId, { chiave: `t${turno}`, turno, ...seq, commit: null, motivo: disp.motivo, alle, fuori }).catch(() => {});
          return { fatto: false, motivo: disp.motivo };
        }
        /* il file da scrivere cambiato DOPO l'inizio della foto (la persona, un altro programma): la foto non lo ha com'è adesso, se ne
           scatta una nuova come prima del 29/10. Per gli altri file la finestra in più è quella fra l'inizio del giro e la prima
           scrittura (OpenCode fa lo stesso, `step.ts:74-76`), e il ripristino resta quello sicuro: rimette solo ciò che TALOS ha scritto. */
        const fresca = pronto?.foto && !(assoluto && await cambiatoDopo(assoluto, pronto.dalle));
        if (fresca) {
          const t = turni.get(chiave);
          if (t) t.dalle = Math.min(t.dalle, pronto.dalle); // la foto è di inizio giro: da lì si guarda chi altro cambia i file
          const { commit, ...manca } = pronto.foto;
          try {
            await annotaPunto(store, progetto, sessionId, { chiave: `t${turno}`, turno, ...seq, commit, alle, fuori, ...fuoriFoto(manca) });
            return { fatto: true, commit };
          } catch { /* sotto: la foto si rifà nel modo di sempre */ }
        }
        try {
          await preparaArchivio(store, progetto);
          const { commit, ...manca } = await scatta(store, progetto, `TALOS: before turn ${turno} of ${sessionId}`);
          await annotaPunto(store, progetto, sessionId, { chiave: `t${turno}`, turno, ...seq, commit, alle, fuori, ...fuoriFoto(manca) });
          return { fatto: true, commit };
        } catch (e) {
          const motivo = e?.motivo ?? 'git';
          avvisa({ tipo: 'foto', motivo, dettaglio: String(e?.message ?? e).slice(0, 300) });
          await annotaPunto(store, progetto, sessionId, { chiave: `t${turno}`, turno, ...seq, commit: null, motivo, alle, fuori }).catch(() => {});
          return { fatto: false, motivo };
        }
      });
    }),

    /**
     * Dopo l'attrezzo: l'impronta di ciò che TALOS ha appena scritto, nel registro (Hermes `record_agent_write`). `fallita` è il giudizio di
     * chi chiama sulla frase del kernel (`scritturaRiuscita`); senza, la scrittura vale come riuscita.
     */
    async dopoLaScrittura({ progetto, chiamante, fallita = false } = {}) {
      const k = `${progetto}\0${chiamante}`;
      const s = inSospeso.get(k);
      if (!s?.size) return;
      inSospeso.delete(k);
      let store;
      try { store = await cartellaDelloStore(progetto); } catch { return; }
      /* una scrittura rifiutata che era la prima del turno su quel file non conta fra quelle fatte (`cambiatoDaAltri`) */
      const invariata = (voce, rel) => { if (voce.primaVolta) turni.get(`${voce.sessionId}:${voce.turno}`)?.scritti.delete(rel); };
      await inFila(store, () => registraLeScritture(store, progetto, s, { riuscita: !fallita, alle: clock, invariata }))
        .catch((e) => avvisa({ tipo: 'registro', motivo: e?.message }));
    },

    /**
     * R-26 B (owner 29/10/2026 notte) — fra i percorsi assoluti dati, quelli che TALOS ha scritto (il registro qui sopra) e che da allora
     *   nessuno ha cambiato: l'impronta di adesso è quella registrata. Il kernel lascia passare `git stash`/`reset --hard`/… solo su
     *   modifiche tutte dell'agente. ⛔ Ciò che ha scritto un comando della shell non è nel registro (TALOS non sa che cosa ha scritto),
     *   quindi conta come della persona: la scelta prudente, la stessa del ripristino sicuro. `altrui`, sull'elenco reso: i file che
     *   TALOS ha scritto SOPRA un lavoro non suo e non ancora in git (0.2.10): per quelli si chiede, come per un file della persona. */
    async dellAgente({ progetto, assoluti = [] } = {}) {
      if (typeof progetto !== 'string' || !Array.isArray(assoluti) || assoluti.length === 0) return [];
      let store;
      try { store = await cartellaDelloStore(progetto); } catch { return []; }
      const reg = await leggiJson(fileRegistro(store), {}).catch(() => ({}));
      const [suoi, altrui] = [[], []];
      for (const assoluto of assoluti) {
        const rel = relativoAlProgetto(progetto, assoluto);
        const voce = rel === null ? null : reg[rel];
        if (!voce || typeof voce.sha256 !== 'string') continue;
        if ((await improntaDelFile(assoluto)) === voce.sha256) (voce.sopra && !(await salvatoInGit(assoluto, voce.sopra)) ? altrui : suoi).push(assoluto);
      }
      return Object.defineProperty(suoi, 'altrui', { value: altrui });
    },

    /** I punti di una conversazione, dal più vecchio: `{ turno, alle, annullabile, motivo?, fuori }`. */
    async elenco({ sessionId, progetto } = {}) {
      if (!valida(sessionId) || typeof progetto !== 'string') return [];
      let store;
      try { store = await cartellaDelloStore(progetto); } catch { return []; }
      return elencoDeiPunti(fileSessione(store, sessionId));
    },

    /**
     * Che cosa cambierebbe annullando dal turno `turno` in poi: il primo punto a quel turno o dopo. Per ogni file cambiato da
     * allora: si rimette (`ripristina`) solo se il contenuto di adesso è ancora quello che TALOS ha scritto; altrimenti si salta
     * (`salta`, motivo `persona` = toccato dopo, `non-di-talos` = mai scritto da TALOS: un comando, o la persona; `non-nella-foto` =
     * non c'è una copia da rimettere, `bloccato`, `altro-archivio`: questi tre non si includono nemmeno a mano, vedi `SENZA_COPIA`).
     */
    async anteprima({ sessionId, progetto, turno } = {}) {
      if (!valida(sessionId) || typeof progetto !== 'string' || !Number.isSafeInteger(turno)) return { ok: false, motivo: 'argomenti' };
      let store;
      try { store = await cartellaDelloStore(progetto); } catch { return { ok: false, motivo: 'store' }; }
      return inFila(store, () => pianifica(a, store, progetto, sessionId, turno, { conDiff: true }));
    },

    /** Annulla dal turno `turno` in poi. `includi`: file saltati che la persona ha scelto di rimettere lo stesso. */
    async ripristina({ sessionId, progetto, turno, includi = [] } = {}) {
      if (!valida(sessionId) || typeof progetto !== 'string' || !Number.isSafeInteger(turno)) return { ok: false, motivo: 'argomenti' };
      let store;
      try { store = await cartellaDelloStore(progetto); } catch { return { ok: false, motivo: 'store' }; }
      return inFila(store, () => annullaDalPunto(a, { store, progetto, sessionId, turno, includi }));
    },

    /**
     * «Rifai»: rimette com'erano prima dell'ULTIMO annullamento i file che quell'annullamento aveva cambiato. Stessa prudenza
     * dell'annullamento: un file toccato DOPO l'annullamento (il suo contenuto non è più quello che l'annullamento aveva messo)
     * si salta e si dice. Un annullamento si rifà una volta sola.
     */
    async rifai({ sessionId, progetto } = {}) {
      if (!valida(sessionId) || typeof progetto !== 'string') return { ok: false, motivo: 'argomenti' };
      let store;
      try { store = await cartellaDelloStore(progetto); } catch { return { ok: false, motivo: 'store' }; }
      return inFila(store, () => rifaiLUltimo(a, { store, progetto, sessionId }));
    },

    /** Per le prove e per lo spegnimento: aspetta che ogni archivio abbia finito. */
    async fermo() {
      /* le foto in anticipo prima: una può non essere ancora in fila (aspetta la cartella dello store) */
      await Promise.all([...anticipate.values()].map((a) => a.esito));
      await Promise.all([...code.values()]);
    },
  };
}
