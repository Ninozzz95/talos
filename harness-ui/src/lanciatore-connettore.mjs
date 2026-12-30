/*
 * What starts a local connector (22/12/2026, connector trust review). The connector runs in the project folder, and its launcher reads
 * things from there that the command line does not show:
 *   - `npx`, `pnpm dlx`, `uvx`, `docker run`, `node_modules/.bin`… run a package TALOS has not read: the card says so
 *     (`avvisiDelConnettore`);
 *   - npm, pnpm, yarn, bun and uv read their settings from the project folder and from the folders above it (an `.npmrc` chooses the
 *     registry `npx` downloads from): those files are part of the fingerprint and the card names them (`configurazioniDelLanciatore`);
 *   - `python -m X` looks for X in the current folder first: a `json.py` of the project ran in place of `json.tool`
 *     (`ambienteDelLanciatore`).
 * ⛔ Above the project folder only the folders of the same repository count, up to the one with `.git`: they came with the project. What is
 *   further up, or in the home folder, is the person's own.
 * ⛔ The files NAMED INSIDE those settings (`yarnPath`, a `--require`, a bun preload) are not followed, and the card says so.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, promises as fsp, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const DI_PNPM = ['.npmrc', '.pnpmfile.cjs', '.pnpmfile.mjs', 'pnpm-workspace.yaml'], DI_YARN = ['.yarnrc.yml', '.yarnrc', '.npmrc'];
const DI_BUN = ['bunfig.toml', '.npmrc'], DI_UV = ['pyproject.toml', 'uv.toml'];
/** the settings each launcher reads from the project */
const CONFIGURAZIONI = new Map(Object.entries({
  npx: ['.npmrc'], npm: ['.npmrc'], pnpm: DI_PNPM, pnpx: DI_PNPM, yarn: DI_YARN, yarnpkg: DI_YARN, bun: DI_BUN, bunx: DI_BUN, uvx: DI_UV, uv: DI_UV,
}));
/** a settings file is small; beyond this it is not read, and the connector is not trusted */
const MAX_BYTE_CONFIGURAZIONE = 1024 * 1024;

/** The commands inside the text given to a shell, each a list of words: quotes kept together, `VAR=x`, `exec` and the like set aside. */
function comandiDelTesto(testo) {
  const comandi = [[]];
  for (const [, parola, separatore] of testo.matchAll(/((?:"[^"]*"|'[^']*'|[^\s"'`;&|(){}])+)|([\n`;&|(){}])/gu)) {
    if (separatore) comandi.push([]);
    else comandi.at(-1).push(parola.replace(/["']/gu, ''));
  }
  return comandi;
}
/** The text a shell is asked to run, or null: `cmd /c …`, `sh -c "…"`, `powershell -Command …`. */
function testoPerLaShell(nome, argomenti) {
  const unisci = (parole) => parole.map((a, i) => (/\s/u.test(a) && (i > 0 || /^[^"&|;]*\.(?:exe|cmd|bat)$/iu.test(a)) ? `"${a}"` : a)).join(' ');
  const dopo = (vale) => { const k = argomenti.findIndex(vale); return k < 0 ? null : unisci(argomenti.slice(k + 1)); };
  if (nome === 'cmd') return dopo((a) => /^\/[ck]$/iu.test(a));
  if (nome === 'powershell' || nome === 'pwsh') return dopo((a) => a.length > 1 && '-command'.startsWith(a.toLowerCase()));
  if (!/^(?:ba|z|da|a|k)?sh$/u.test(nome)) return null;
  for (let i = 0; i < argomenti.length && /^[-+]/u.test(argomenti[i]); i += 1) {
    if (/^-[A-Za-z]*c[A-Za-z]*$/u.test(argomenti[i])) return argomenti[i + 1] ?? null;
    if (/^[-+][A-Za-z]*o$/u.test(argomenti[i])) i += 1;
  }
  return null;
}
/**
 * The programs really started, in order, with their arguments: `cmd /c npx …` and `sh -c "cd app && npx …"` start npx. The name is lower
 * case, without folder and extension. ⛔ It reads what is written, not what a shell computes: a variable or an alias stays unseen.
 */
function lanciatoriDi(comando, argomenti = [], livello = 0) {
  const parole = [String(comando), ...argomenti];
  while (parole.length > 1 && /^(?:[A-Za-z_]\w*=.*|exec|call|command|env|nohup)$/su.test(parole[0])) parole.shift();
  const nome = (parole[0] ?? '').split(/[\\/]/u).pop().toLowerCase().replace(/\.(?:exe|cmd|bat|com|ps1)$/u, '');
  const testo = livello < 4 ? testoPerLaShell(nome, parole.slice(1)) : null;
  if (!testo?.trim()) return [{ nome, argomenti: parole.slice(1) }];
  return comandiDelTesto(testo).filter((c) => c.length).flatMap((c) => lanciatoriDi(c[0], c.slice(1), livello + 1));
}

const SEMPRE_UN_PACCHETTO = new Set(['npx', 'pnpx', 'uvx', 'bunx']);
const VERBI_DEL_PACCHETTO = new Map(Object.entries({
  npm: ['exec', 'x'], pnpm: ['dlx', 'exec'], yarn: ['dlx', 'exec'], yarnpkg: ['dlx', 'exec'], bun: ['x'], uv: ['tool'], pipx: ['run'], docker: ['run'], podman: ['run'],
}));
/** Does it run a package or an image? The first verb decides: `npm run exec` runs a script of the project that is called exec. */
function lanciaUnPacchetto({ nome, argomenti }) {
  if (SEMPRE_UN_PACCHETTO.has(nome)) return true;
  const parole = argomenti.filter((a) => !a.startsWith('-'));
  const k = parole.findIndex((a) => /^(?:run|run-script|start|test|exec|x|dlx|tool)$/u.test(a));
  return k >= 0 && (VERBI_DEL_PACCHETTO.get(nome) ?? []).includes(parole[k]) && (parole[k] !== 'tool' || parole[k + 1] === 'run');
}

/** The prefixes of the folders the launcher reads settings from: the project, then those above it in the same repository. */
function cartelleDelDeposito(radice) {
  const prefissi = [];
  const casa = path.resolve(homedir());
  for (let qui = path.resolve(radice), su = ''; prefissi.length < 64 && (su === '' || qui !== casa); qui = path.dirname(qui), su += '../') {
    prefissi.push(su);
    if (existsSync(path.join(qui, '.git'))) return prefissi;
    if (path.dirname(qui) === qui) break;
  }
  return [''];
}

/**
 * The launcher's settings present in the project, for the fingerprint: `[{ path, sha256 }]`, empty when there are none (then the
 * fingerprint is the one of before). A file that is there but cannot be read, or is too big, gets a value that is never the same twice:
 * no yes can match it, so the connector stays not trusted, and only that connector.
 */
export async function configurazioniDelLanciatore(radice, comando, argomenti) {
  const righe = [];
  const nomi = [...new Set(lanciatoriDi(comando, argomenti).flatMap((l) => CONFIGURAZIONI.get(l.nome) ?? []))];
  for (const nome of nomi.length ? cartelleDelDeposito(radice).flatMap((su) => nomi.map((n) => su + n)) : []) {
    const file = path.join(radice, nome);
    try {
      const stato = await fsp.stat(file);
      if (!stato.isFile() || stato.size > MAX_BYTE_CONFIGURAZIONE) throw new Error('not a readable settings file');
      righe.push({ path: nome, sha256: createHash('sha256').update(await fsp.readFile(file)).digest('hex') });
    } catch (errore) {
      /* a link to nothing answers ENOENT as well: the launcher finds nothing there either */
      if (errore?.code !== 'ENOENT') righe.push({ path: nome, sha256: `unreadable:${randomUUID()}`, illeggibile: true });
    }
  }
  return righe;
}

const FRASI = {
  'server.mcp.notice.packageNotChecked': () => 'TALOS does not check what is inside this package, and it may change after you say yes.',
  'server.mcp.notice.launcherConfig': ({ file }) => `It also reads settings from the project: ${file}. If they change, TALOS asks you again. Files named inside them are not checked.`,
  'server.mcp.notice.launcherConfigUnreadable': ({ file }) => `Its settings in the project (${file}) cannot be read or are too large, so it stays off.`,
};
const avviso = (fraseChiave, fraseParams = {}) => ({ frase: FRASI[fraseChiave](fraseParams), fraseChiave, fraseParams });

/** What the card says before the yes, besides the command: `[{ frase, fraseChiave, fraseParams }]`. */
export async function avvisiDelConnettore({ comando, argomenti = [] }, radice) {
  if (typeof comando !== 'string') return [];
  const avvisi = [];
  if (lanciatoriDi(comando, argomenti).some(lanciaUnPacchetto) || [comando, ...argomenti].some((a) => /(?:^|[\\/])node_modules[\\/]+\.bin[\\/]/iu.test(a))) avvisi.push(avviso('server.mcp.notice.packageNotChecked'));
  const file = await configurazioniDelLanciatore(radice, comando, argomenti);
  const nomi = (righe) => righe.map((r) => r.path).join(', ');
  const letti = file.filter((r) => !r.illeggibile), illeggibili = file.filter((r) => r.illeggibile);
  if (letti.length) avvisi.push(avviso('server.mcp.notice.launcherConfig', { file: nomi(letti) }));
  if (illeggibili.length) avvisi.push(avviso('server.mcp.notice.launcherConfigUnreadable', { file: nomi(illeggibili) }));
  return avvisi;
}

/** The rows of the page, each not trusted one with its `noteFiducia` when it has any. */
export function conNoteFiducia(righe, radice) {
  return Promise.all(righe.map(async (riga) => {
    const noteFiducia = riga.fidato ? [] : await avvisiDelConnettore(riga, radice);
    return noteFiducia.length ? { ...riga, noteFiducia } : riga;
  }));
}

/** the X of `python … -m X`, or null; `-I` already keeps the current folder out */
function moduloPython(comando, argomenti) {
  /* only the FIRST program starts in the project folder: in `cd srv && python -m server` the module is looked for in srv */
  const vero = lanciatoriDi(comando, argomenti)[0] ?? { nome: '', argomenti: [] };
  if (!/^(?:pythonw?|pypy|py)[\d.]*$/u.test(vero.nome)) return null;
  for (let i = 0; i < vero.argomenti.length; i += 1) {
    const a = vero.argomenti[i];
    if (a === '-W' || a === '-X' || a === '--check-hash-based-pycs') { i += 1; continue; }
    if (!a.startsWith('-') || a === '-' || /^-[A-Za-z]*c/u.test(a)) return null;
    if (/^-[WX\d-]/u.test(a)) continue;
    const conModulo = /^-([A-Za-z]*?)m(.*)$/u.exec(a);
    if ((conModulo ? conModulo[1] : a).includes('I')) return null;
    if (conModulo) return conModulo[2] || (vero.argomenti[i + 1] ?? null);
  }
  return null;
}
/** the entries of a folder, or nothing: a folder that cannot be read shadows nothing Python could read either */
const voci = (cartella) => { try { return readdirSync(cartella); } catch { return []; } };
const importabile = (nome, file) => {
  const f = file.toLowerCase(), n = nome.toLowerCase();
  return f.startsWith(`${n}.`) && /^(?:[\w-]+\.)?(?:pyw?|pyc|pyd|so)$/u.test(f.slice(n.length + 1));
};

/**
 * What the environment of the connector needs because of its launcher: `PYTHONSAFEPATH=1` for `python -m X` when X is not a module of
 * the project, so nothing in the project folder is imported in place of an installed module.
 * ⛔ Python reads the variable only from 3.11 on. A file or package of the project with the name of X itself is therefore refused
 *   whatever the version; one with the name of a module imported LATER is stopped by the variable alone.
 * X of the project stays as it is: its files are in the fingerprint (`script-del-progetto.mjs`).
 */
export function ambienteDelLanciatore({ comando, argomenti = [], cwd }) {
  const modulo = moduloPython(comando, argomenti);
  if (!modulo) return {};
  const radice = cwd ?? process.cwd();
  const pezzi = modulo.split('.');
  const base = path.resolve(radice, ...pezzi);
  if ([`${base}.py`, path.join(base, '__main__.py'), path.join(base, '__init__.py')].some((f) => existsSync(f))) return {};
  const ombra = voci(radice).find((f) => importabile(pezzi[0], f))
    ?? voci(path.join(radice, pezzi[0])).filter((f) => importabile('__init__', f)).map((f) => `${pezzi[0]}/${f}`)[0];
  if (ombra) {
    throw Object.assign(new Error(`"${ombra}" in the project folder has the same name as the Python module "${modulo}" and would run in its place, so the connector was not started. Rename or remove that file.`),
      { code: 'MCP_PYTHON_SHADOWED', chiave: 'server.program.pythonShadowed', params: { file: ombra, module: modulo } });
  }
  return { PYTHONSAFEPATH: '1' };
}
