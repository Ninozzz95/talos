/*
 * Una prova che esce nel repo pubblico non può importare, leggere o lanciare un file che là non esce. Nella 0.2.10 cinque prove
 * portavano sotto `benchmarks/`: qui erano verdi, sul pubblico sarebbero cadute al primo import, e un banco dentro `context-engine/`
 * fermava l'esportazione. La regola di che cosa non esce è `$script:vietati` in scripts/prepara-monorepo-pubblico.ps1: qui ce n'è una
 * copia, perché lo script nel pubblico non c'è, e dove lo script c'è la copia si confronta con lui.
 * Le stringhe si leggono col parser di TypeScript: un import scritto DENTRO una stringa (un repo finto) non è un import.
 * Limite detto: un percorso calcolato mentre la prova gira (variabili, pezzi non scritti in fila) non si vede.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analizza, typescript } from './aiuto/taglie-base/misura.mjs';
import { REGOLE } from './aiuto/taglie-base/regole.mjs';

const RADICE = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const SCRIPT = resolve(RADICE, 'scripts', 'prepara-monorepo-pubblico.ps1');
const VIETATI = String.raw`(^|/)(\.claude|\.agents|\.codex|scratchpad|AGENTS\.md|LEDGER-[A-Z][^/]*|HOTFIX-[A-Z][^/]*|\.chat-images|mockup-originale|labs|benchmarks|node_modules|\.prove|\.staging|dist|test-results|test-results-context)(/|$)`;
const AMMESSI = ['harness-ui/src/kernel/dist/kernelPerIlBanco.js', 'harness-ui/labs/feature-flags.json', 'harness-ui/desktop/scripts/ledger-preview-smoke.mjs'];
/* I file tenuti fuori uno per uno: la copia di `$script:esclusiPerNome`. Chi li importa o li legge resta orfano nel pubblico come chi
   porta a un banco (nella 0.2.10 due prove di `confronto-motori`, uscite senza i due file che importano). */
const ESCLUSI = [
  'cli/competitive/competitive-ledger.json', 'cli/test/contracts/competitive-ledger-freshness.test.ts', 'cli/test/contracts/b0-ledgers.test.ts',
  'cli/scripts/local-gate-windows.ps1', 'cli/test/packaging/local-gate-contract.test.ts', 'cli/test/packaging/workflow-contract.test.ts',
  'cli/test/docs/commands.test.ts',
  'harness-ui/scripts/confronto-motori.mjs', 'harness-ui/scripts/confronto-motori-calcoli.mjs',
  'harness-ui/scripts/confronto-motori-avvio.test.mjs', 'harness-ui/scripts/confronto-motori-calcoli.test.mjs',
  'harness-ui/scripts/confronto-motori-albero.test.mjs', 'harness-ui/scripts/confronto-motori-ripresa.test.mjs',
];
/* Le cartelle delle prove che escono, e il codice che le prove importano: un aiuto che porta a un banco fa cadere la prova lo stesso. */
const PROVE = ['harness-ui/tests', 'harness-ui/scripts', 'harness-ui/frontend/tests', 'harness-ui/desktop/tests', 'context-engine/tests', 'cli/test'];
const CODICE = ['harness-ui/src', 'harness-ui/desktop/scripts', 'context-engine/src', 'cli/src', 'cli/scripts'];
/* Questo file porta gli elenchi: li nomina tutti e non ne legge nessuno. */
const QUESTO = 'harness-ui/tests/prove-esportate-senza-banchi.test.mjs';
/* Queste due NOMINANO il file in un elenco di pacchetti da guardare e saltano da sole quelli che non ci sono: non lo leggono. */
const SOLO_NOMINATI = new Set([
  'harness-ui/desktop/tests/licenza.test.mjs -> harness-ui/benchmarks/autocompact/package.json',
  'harness-ui/desktop/tests/lettore-della-traccia.test.mjs -> harness-ui/benchmarks/autocompact/package.json',
]);

const vietato = new RegExp(VIETATI, 'iu');
/** `dist` e `node_modules` non escono ma sul runner nascono dalla build e da `npm ci`. */
const nasconoSulRunner = /(^|\/)(dist|node_modules)(\/|$)/u;
const nonEsce = (p) => vietato.test(p) && !nasconoSulRunner.test(p) && !AMMESSI.includes(p);
/* Un import conta verso qualunque posto vietato; una stringa (lettura, lancio) solo verso le cartelle col codice dei banchi: `.claude/`,
   `AGENTS.md` e `mockup-originale/` sono quasi sempre il testo di un caso, e chi li legge davvero si salta da solo se mancano. */
const COL_CODICE = /(^|\/)(benchmarks|labs)(\/|$)/iu;
const DI_CARICO = new Set(['import', 'require', 'import()']);

/** Dove portano le stringhe di un file fra ciò che non esce. `esiste(percorso)` separa un percorso vero dal testo di un caso. */
export function versoIlVietato(da, testo, esiste, ts, esclusi = ESCLUSI) {
  const { letterali } = analizza(ts, testo, da, REGOLE);
  const cartella = posix.dirname(da); const sopra = [];
  for (let d = cartella; ; d = posix.dirname(d)) { sopra.push(d); if (d === '.') break; }
  const fuori = new Set(); const nomiEsclusi = new Set(esclusi.map((p) => posix.basename(p)));
  const vero = (p) => { const q = p.replace(/\/$/u, ''); if (!q.startsWith('..') && ((COL_CODICE.test(q) && nonEsce(q)) || esclusi.includes(q)) && esiste(q)) fuori.add(q); };
  letterali.forEach(({ testo: t, forma }, i) => {
    if (!t || t.length > 300 || /[\r\n*<>|"]/u.test(t)) return;
    if (/^\.{1,2}\//u.test(t)) {
      const p = posix.join(cartella, t);
      if (DI_CARICO.has(forma)) { if (nonEsce(p) || esclusi.includes(p)) fuori.add(p); } else vero(p);
    } else if (t.includes('/') && !t.endsWith('/')) { for (const d of sopra) vero(posix.join(d, t)); }
    // join(qui, '..', 'benchmarks', 'velocita', 'x.mjs'): il pezzo vietato e quello dopo, da ogni cartella sopra
    else if (nonEsce(t)) { const dopo = letterali[i + 1]?.testo ?? ''; if (/^[\w.-]+$/u.test(dopo)) for (const d of sopra) vero(posix.join(d, t, dopo)); }
    // join(qui, '..', 'scripts', 'escluso.mjs'): il nome escluso, da solo o col pezzo prima
    else if (nomiEsclusi.has(t)) { const prima = letterali[i - 1]?.testo ?? ''; for (const d of sopra) { vero(posix.join(d, t)); if (/^[\w.-]+$/u.test(prima)) vero(posix.join(d, prima, t)); } }
  });
  return [...fuori];
}

function* fileDi(rel, esclusi) {
  let voci; try { voci = readdirSync(resolve(RADICE, rel), { withFileTypes: true }); } catch { return; }
  for (const v of voci) {
    const p = `${rel}/${v.name}`;
    if ((vietato.test(p) && !AMMESSI.includes(p)) || esclusi.includes(p)) continue;
    if (v.isDirectory()) yield* fileDi(p, esclusi); else if (v.isFile() && /\.[mc]?[jt]sx?$/u.test(v.name)) yield p;
  }
}

/** Le frecce «file che esce -> file che non esce» delle cartelle date, e quante prove ha guardato. */
function cerca(cartelle, esclusi) {
  const ts = typescript(null, RADICE); const esiste = (p) => existsSync(resolve(RADICE, p));
  const parola = new RegExp(VIETATI.replace('(^|/)', '').replace('(/|$)', ''), 'iu'); const nomi = esclusi.map((p) => posix.basename(p));
  const trovati = []; let prove = 0;
  for (const cartella of cartelle) for (const da of fileDi(cartella, esclusi)) {
    if (/\.test\.[mc]?[jt]sx?$/u.test(da)) prove += 1;
    if (da === QUESTO) continue;
    const testo = readFileSync(resolve(RADICE, da), 'utf8');
    if (!parola.test(testo) && !nomi.some((n) => testo.includes(n))) continue;
    for (const verso of versoIlVietato(da, testo, esiste, ts, esclusi)) if (!SOLO_NOMINATI.has(`${da} -> ${verso}`)) trovati.push(`${da} -> ${verso}`);
  }
  return { trovati, prove };
}

test('ESPORTATE-01: nessuna prova che esce porta a un file che non esce', () => {
  const { trovati, prove } = cerca([...PROVE, ...CODICE], ESCLUSI);
  assert.ok(prove > 500, `ho guardato solo ${prove} prove: le cartelle sono cambiate?`);
  assert.deepEqual(trovati, [], 'questi file non escono nel pubblico: ciò che serve alle prove va in una cartella `tests/aiuto/`, e il banco lo importa da lì');
});

test('ESPORTATE-02: import, lettura e lancio di un banco si vedono, il testo di un caso no', () => {
  const ts = typescript(null, RADICE); const banco = 'harness-ui/benchmarks/v/banco.mjs';
  const esiste = (p) => [banco, 'harness-ui/benchmarks/v'].includes(p);
  const vede = (riga) => versoIlVietato('harness-ui/tests/x.test.mjs', riga, esiste, ts);
  assert.deepEqual(vede("import { a } from '../benchmarks/v/banco.mjs';"), [banco]);
  assert.deepEqual(vede("const m = await import('../benchmarks/v/banco.mjs');"), [banco]);
  assert.deepEqual(vede("import '../benchmarks/v/mai-nato.mjs';"), ['harness-ui/benchmarks/v/mai-nato.mjs'], 'un import conta anche se il file non esiste');
  assert.deepEqual(vede("const c = new URL('../benchmarks/v/', import.meta.url);"), ['harness-ui/benchmarks/v']);
  assert.deepEqual(vede("spawnSync(process.execPath, ['benchmarks/v/banco.mjs']);"), [banco]);
  assert.deepEqual(vede("const s = join(qui, '..', 'benchmarks', 'v', 'banco.mjs');"), ['harness-ui/benchmarks/v']);
  assert.deepEqual(vede("scrivi('a.mjs', [\"import '../benchmarks/v/banco.mjs';\"]);"), []);
  assert.deepEqual(vede("const casi = ['../benchmarks/nascosto.mjs'];"), []);
  assert.deepEqual(vede("import k from '../src/kernel/dist/kernelPerIlBanco.js'; // benchmarks/v/banco.mjs"), []);
  // lo stesso per un file escluso per nome, che non sta in una cartella vietata
  const escluso = 'harness-ui/scripts/privato.mjs';
  const vedeEscluso = (riga) => versoIlVietato('harness-ui/tests/x.test.mjs', riga, (p) => p === escluso, ts, [escluso]);
  assert.deepEqual(vedeEscluso("import { a } from '../scripts/privato.mjs';"), [escluso]);
  assert.deepEqual(vedeEscluso("readFileSync(new URL('../scripts/privato.mjs', import.meta.url));"), [escluso]);
  assert.deepEqual(vedeEscluso("spawnSync(process.execPath, ['scripts/privato.mjs']);"), [escluso]);
  assert.deepEqual(vedeEscluso("const s = join(qui, '..', 'scripts', 'privato.mjs');"), [escluso]);
  assert.deepEqual(vedeEscluso("import '../scripts/altro.mjs'; const s = 'privato.mjs non esce';"), []);
});

/* Dove lo script c'è (il repo privato): la copia della regola è la sua, e nessuna cartella che esce ha dentro un file vietato. */
test('ESPORTATE-03: la regola è quella dello script, e ciò che esce non contiene file vietati', { skip: !existsSync(SCRIPT) && 'lo script di esportazione non esce nel pubblico' }, () => {
  const script = readFileSync(SCRIPT, 'utf8');
  assert.equal(/^\$script:vietati = '(.+)'\r?$/mu.exec(script)?.[1], VIETATI);
  assert.deepEqual([.../^\$script:ammessi = @\((.+)\)\r?$/mu.exec(script)[1].matchAll(/'([^']+)'/gu)].map((m) => m[1]), AMMESSI);
  const righe = script.split(/\r?\n/u);
  const elenco = (nome) => { const da = righe.findIndex((r) => r.startsWith(`$script:${nome} = @(`)); assert.notEqual(da, -1, nome); return righe.slice(da + 1, righe.indexOf(')', da)).filter((r) => !/^\s*#/u.test(r)).flatMap((r) => [...r.matchAll(/'([^']+)'/gu)].map((m) => m[1])); };
  assert.deepEqual(elenco('esclusiPerNome'), ESCLUSI, 'gli esclusi per nome dello script sono cambiati: la copia qui sopra si aggiorna con loro');
  const inclusioni = elenco('inclusioni');
  for (const c of ['harness-ui/tests', 'context-engine', 'cli']) assert.ok(inclusioni.includes(c), `${c} non è più fra le inclusioni`);
  const file = execFileSync('git', ['ls-files', '-z', '--', ...inclusioni], { cwd: RADICE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true }).split('\0').filter(Boolean);
  assert.deepEqual(file.filter((p) => vietato.test(p) && !AMMESSI.includes(p)), [], 'BLOCCO PERCORSI: con questi file l\'esportazione si ferma');
});

/* La prova rossa dal vero: senza le due esclusioni della 0.2.10 la guardia nomina le due prove orfane e i file che cercano. */
test('ESPORTATE-04: tolte due esclusioni, le prove orfane di `harness-ui/scripts` si vedono', { skip: !existsSync(SCRIPT) && 'i file esclusi non escono nel pubblico' }, () => {
  const due = ['albero', 'ripresa'].map((n) => `harness-ui/scripts/confronto-motori-${n}.test.mjs`);
  for (const p of due) assert.ok(ESCLUSI.includes(p), p);
  const { trovati } = cerca(['harness-ui/scripts'], ESCLUSI.filter((p) => !due.includes(p)));
  assert.deepEqual(trovati.sort(), due.flatMap((p) => ['-calcoli.mjs', '.mjs'].map((f) => `${p} -> harness-ui/scripts/confronto-motori${f}`)));
});
