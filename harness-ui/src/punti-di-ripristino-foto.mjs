/*
 * 22/12/2026, cura 0.2.10 — ciò che serve a `punti-di-ripristino.mjs` per fare una foto di cui fidarsi. `a` è l'oggetto che quel modulo passa
 * alle sue funzioni (`git`, `gitOk`, …).
 */
import * as fsp from 'node:fs/promises';
import { dirname, join } from 'node:path';

/* Gli attributi del progetto non devono cambiare i byte: niente fine riga, niente filtri (LFS), niente codifiche. */
const ATTRIBUTI = '* -text -filter -ident -working-tree-encoding\n';

/** I pezzi di un'uscita `-z` di git. */
export const pezziZ = (r) => r.stdout.toString('utf8').split('\0').filter(Boolean);

export async function scriviAtomico(file, testo) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, testo, { encoding: 'utf8', flush: true }); // sul disco prima del nome nuovo: 50 scritture 0,13 s (22/12/2026)
  await fsp.rename(tmp, file);
}

/**
 * Davanti a ogni git sul nostro archivio: niente ganci, che sono programmi. `HEAD` è un file, quindi la cartella dei ganci non può esistere;
 * quelli scritti nella configurazione (git 2.54+) si spengono evento per evento, e sono questi i tre che i nostri comandi fanno partire.
 */
export const senzaProgrammi = (store) => ['-c', `core.hooksPath=${join(store, 'repo', 'HEAD', 'nessuno')}`,
  ...['post-index-change', 'reference-transaction', 'post-checkout'].flatMap((e) => ['-c', `hook.${e}.enabled=false`])];

/**
 * Un filtro di git (`clean`, `smudge`, `process`) è un programma che parte alla foto o al ritorno. L'archivio è nostro, ma un altro
 * programma può cambiarne `config` e `info/attributes`: misurato il 22/12, alla foto dopo il filtro partiva. Prima di ogni comando che legge o
 * scrive i file del progetto gli attributi tornano i nostri, e ogni filtro che la configurazione nomina si spegne: rende gli argomenti da
 * mettere davanti al comando. Vale anche per Git LFS: il contenuto si salva com'è sul disco. Nel dubbio un errore, cioè niente foto.
 */
export async function senzaFiltri(a, store, progetto) {
  const file = join(store, 'repo', 'info', 'attributes');
  if (await fsp.readFile(file, 'utf8').catch(() => null) !== ATTRIBUTI) {
    await fsp.mkdir(dirname(file), { recursive: true });
    await scriviAtomico(file, ATTRIBUTI);
  }
  const r = await a.git(store, progetto, ['config', '--null', '--name-only', '--get-regexp', '^filter\\.']); // 1 = nessuno
  const nomi = [...new Set(pezziZ(r).map((k) => k.slice('filter.'.length, k.lastIndexOf('.'))))];
  if ((r.codice !== 0 && r.codice !== 1) || nomi.some((n) => n.includes('='))) throw new Error('git filters cannot be turned off'); // con `=` nel nome `-c` non lo spegne
  return nomi.flatMap((n) => ['clean=', 'smudge=', 'process=', 'required=false'].flatMap((v) => ['-c', `filter.${n}.${v}`]));
}

/**
 * Quali `percorsi` git ignora con le regole della cartella `dove`: una domanda sola. Una risposta che non si capisce per intero (un codice
 * strano, un'uscita vuota, troncata o con nomi mai chiesti) vale «tutti ignorati»: un file ignorato resta, uno creduto nuovo si cancella.
 */
export async function ignorati(a, store, dove, percorsi) {
  const chiesti = new Set(percorsi.map((p) => `./${p}`));
  const r = await a.git(store, dove, ['check-ignore', '--no-index', '--stdin', '-z'], { ingresso: `${[...chiesti].join('\0')}\0` });
  if (r.codice === 1 && !r.stdout.length) return [];
  const detti = pezziZ(r);
  const intera = r.codice === 0 && detti.length > 0 && r.stdout.at(-1) === 0 && detti.every((p) => chiesti.has(p));
  return intera ? detti.map((p) => p.slice(2)) : percorsi;
}

/** I motivi per cui di un file non c'è una copia da rimettere, o non si può toccarlo: non si include nemmeno a mano. */
export const SENZA_COPIA = new Set(['non-nella-foto', 'bloccato', 'illeggibile', 'altro-archivio']);

/** `rel` è uno dei `nomi`, o sta sotto uno di loro. */
export const fra = (nomi, rel) => nomi.some((n) => n === rel || rel.startsWith(n.endsWith('/') ? n : `${n}/`));

/** Ciò che un punto ricorda di quello che la foto non ha. */
export const fuoriFoto = ({ grandi, illeggibili }) => ({ ...(grandi.length ? { grandi } : {}), ...(illeggibili.length ? { illeggibili } : {}) });

/**
 * Gli archivi git già nell'indice: `add` ci entrerebbe a guardare i file (`status`), coi filtri della LORO configurazione, che sono programmi.
 * `update-index` ne legge solo il commit, senza entrarci e senza chiedere a `.gitmodules`; poi `add` li salta. Rende gli argomenti per saltarli
 * (`elenco` è il file che li porta) e, se il commit non si legge, i nomi: escono dall'indice col `/` in fondo, come un archivio senza commit.
 */
async function annidatiDaParte(a, store, progetto, filtri, indice) {
  const righe = pezziZ(await a.gitOk(store, progetto, ['ls-files', '--stage', '-z'], { indice })).filter((r) => r.startsWith('160000 '));
  const nomi = righe.map((r) => r.slice(r.indexOf('\t') + 1));
  if (!nomi.length) return { salta: [], persi: [] };
  const aggiorna = (...modo) => a.git(store, progetto, [...filtri, 'update-index', ...modo, '-z', '--stdin'], { indice, ingresso: `${nomi.join('\0')}\0` });
  const letti = (await aggiorna('--add', '--remove')).codice === 0;
  if (!letti && (await aggiorna('--force-remove')).codice !== 0) throw new Error('nested git repositories cannot be set aside');
  const elenco = `${indice}.annidati`;
  await fsp.writeFile(elenco, `.\0${nomi.map((n) => `:(exclude,literal)${n}\0`).join('')}`);
  return { salta: [`--pathspec-from-file=${elenco}`, '--pathspec-file-nul'], persi: letti ? [] : nomi.map((n) => `${n}/`), elenco };
}

/**
 * `add -A` nell'indice. Rende i nomi che git non è riuscito a leggere (codice 1): un file che un altro programma tiene chiuso, o un archivio
 * git senza commit (col suo `/` in fondo). Nell'indice restano com'erano prima. Senza nomi, o con troppi, non si sa che cosa manca: niente foto.
 */
export async function aggiungi(a, store, progetto, filtri, indice) {
  const { salta, persi, elenco } = await annidatiDaParte(a, store, progetto, filtri, indice);
  const r = await a.git(store, progetto, [...filtri, 'add', '-A', '--ignore-errors', ...salta], { indice })
    .finally(() => elenco && fsp.rm(elenco, { force: true }).catch(() => {})); // un resto non ferma la foto: la prossima lo riscrive
  if (r.codice === 0) return persi;
  const chiedi = [...filtri, 'ls-files', '--modified', '--others', '--exclude-standard', '-z'];
  const nomi = r.codice === 1 ? [...new Set([...pezziZ(await a.gitOk(store, progetto, chiedi, { indice })), ...persi])] : [];
  if (!nomi.length || nomi.length > 100) throw new Error(`git add: ${r.codice}, ${nomi.length} unread: ${r.stderr.slice(0, 200)}`);
  return nomi;
}

/** Le righe di `diff --raw` fra la foto e l'indice di adesso, che degli archivi annidati ha già il commit di adesso (`annidatiDaParte`). */
export const righeCambiate = async (a, store, progetto, indice, commit) => pezziZ(await a.gitOk(store, progetto,
  ['diff', '--cached', '--raw', '--no-renames', '--ignore-submodules=none', '-z', commit], { indice }));

/**
 * I file cambiati dalla foto: le `righe` di `diff --raw`, più quelli che git non può dire, cioè quelli che adesso non si leggono e quelli
 * scritti da TALOS, dal `turno` in poi, dentro un altro archivio git (la foto ne tiene solo il commit). `archivi`: dove stanno questi ultimi.
 * Di quelli che non si leggono contano i file scritti da TALOS e quelli che la foto ha: un comando può averli cambiati, e non lo si sa (`incerti`).
 */
export function cambiatiDaAllora({ righe, foto, illeggibili, reg, sessionId, turno }) {
  const cambiati = [];
  const suo = (rel) => reg[rel]?.sessionId === sessionId && reg[rel].turno >= turno;
  const archivi = [...[...foto].filter(([, v]) => v.tipo === 'archivio').map(([rel]) => rel), ...illeggibili.filter((n) => n.endsWith('/'))];
  for (let i = 0; i + 1 < righe.length; i += 2) {
    const [prima, dopo, , , stato] = righe[i].split(' ');
    cambiati.push({ stato: stato[0], percorso: righe[i + 1] });
    if (prima === ':160000' || dopo === '160000') archivi.push(righe[i + 1]);
  }
  const visti = new Set(cambiati.map((c) => c.percorso));
  const chiusi = illeggibili.filter((n) => !n.endsWith('/') && (suo(n) || foto.has(n)));
  const scritti = archivi.length ? Object.keys(reg).filter((rel) => suo(rel) && fra(archivi, rel)) : [];
  for (const rel of [...chiusi, ...scritti]) if (!visti.has(rel)) { visti.add(rel); cambiati.push({ stato: 'M', percorso: rel }); }
  return { cambiati, archivi, incerti: chiusi.filter((n) => !suo(n)) };
}

/** L'ultimo annullamento e quelli che continuava (`segue`), dal più recente. Si cerca solo all'indietro: a orologio fermo le chiavi sono uguali. */
export function catenaDi(annulli, ultimo) {
  const catena = [];
  for (let i = annulli.indexOf(ultimo); i >= 0;) {
    const { segue } = annulli[i];
    catena.push(annulli[i]);
    i = segue ? annulli.slice(0, i).findLastIndex((x) => x.chiave === segue && !x.rifatto && x.commit && x.da && Array.isArray(x.file)) : -1;
  }
  return catena;
}
