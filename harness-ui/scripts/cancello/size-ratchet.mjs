#!/usr/bin/env node
/**
 * Size ratchet: at most 1,500 lines per source file and 200 lines per function (owner decision 18/12/2026 22:05,
 * `giudice/DECISIONE-OWNER-2026-12-18-2205-FILE-GRANDI-E-LINGUA.md`, section 1).
 *
 * Every file that is already over a cap today gets a ceiling equal to its length today, in
 * `size-ratchet-baseline.json` next to this script, and that ceiling can only go down.
 * Same shape as Hermes (`AGENTS.md:105-107`: «units already over may only go down»; the exceptions live in
 * `scripts/boundary_lint_baseline.json` and only `--update` rewrites them), with two TALOS one-ups:
 *   - tighter caps (Hermes: 2,000 per file, 300 per function);
 *   - the rewrite only LOWERS: it never adds a file and never raises a value, so a growth cannot be blessed by
 *     rerunning the writer.
 *
 * What is measured, for every file tracked by git under the SOURCE_ROOTS below
 * (.mjs .js .cjs .jsx .ts .mts .cts .tsx, and the <script> blocks of .vue files):
 *   - `lines`: the file's lines (as `wc -l` counts them when the file ends with a newline);
 *   - `longestFunction`: the length in lines, first token to last, of its longest function. Declarations,
 *     expressions, arrows, methods, constructors and accessors all count; a nested function counts on its own too.
 * Measured with the TypeScript compiler's parser (`ts.createSourceFile`), never with regular expressions.
 * Generated files are skipped only when BOTH hold: their first 512 bytes carry a «GENERATED … do not edit» header,
 * and the path is in the baseline's explicit "generated" list with a reason (they are governed through their source).
 * A header outside the list fails, so a header alone can never lift a cap; a listed path that is gone fails too.
 *
 * The baseline stores, per file, only the metrics that are over the cap today. A metric absent from an entry is
 * bound by the cap like any other file.
 *
 * Usage (from the repository root or anywhere inside it):
 *   node harness-ui/scripts/cancello/size-ratchet.mjs --check           exit 1 on any violation
 *   node harness-ui/scripts/cancello/size-ratchet.mjs --lower-baseline  rewrite the baseline, lowering only
 *   node harness-ui/scripts/cancello/size-ratchet.mjs --report [N]      top N files and functions by length
 *   node harness-ui/scripts/cancello/size-ratchet.mjs --init            write the first baseline (refuses if one exists)
 *   options: --root <repository root> --baseline <file>
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const FILE_CAP = 1500;
export const FUNCTION_CAP = 200;
export const SOURCE_ROOTS = Object.freeze([
  'harness-ui/src',
  'harness-ui/frontend/src',
  'cli/src',
  'mobile/src',
  'context-engine/src',
]);
const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_BASELINE = join(HERE, 'size-ratchet-baseline.json');
export const LOWER_COMMAND = 'node harness-ui/scripts/cancello/size-ratchet.mjs --lower-baseline';

const SCRIPT_KINDS = new Map([
  ['.mjs', ts.ScriptKind.JS],
  ['.js', ts.ScriptKind.JS],
  ['.cjs', ts.ScriptKind.JS],
  ['.jsx', ts.ScriptKind.JSX],
  ['.ts', ts.ScriptKind.TS],
  ['.mts', ts.ScriptKind.TS],
  ['.cts', ts.ScriptKind.TS],
  ['.tsx', ts.ScriptKind.TSX],
]);
const MEASURED_EXTENSIONS = new Set([...SCRIPT_KINDS.keys(), '.vue']);
const GENERATED_HEADER = /\bGENERATED\b[\s\S]{0,300}?\bdo not edit\b/i;

export function countLines(text) {
  if (text.length === 0) return 0;
  const newlines = text.split('\n').length - 1;
  return text.endsWith('\n') ? newlines : newlines + 1;
}

export function isGenerated(text) {
  return GENERATED_HEADER.test(text.slice(0, 512));
}

/** The top-level <script> blocks of a Vue single-file component: their content, the line they start on, the lang. */
export function vueScriptBlocks(text) {
  const blocks = [];
  let from = 0;
  for (;;) {
    const open = text.indexOf('<script', from);
    if (open < 0) break;
    const tagEnd = text.indexOf('>', open);
    if (tagEnd < 0) break;
    const close = text.indexOf('</script>', tagEnd);
    if (close < 0) break;
    const tag = text.slice(open, tagEnd + 1);
    const lang = /\blang\s*=\s*["']([a-z]+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? 'js';
    blocks.push({
      content: text.slice(tagEnd + 1, close),
      lineOffset: countLines(text.slice(0, tagEnd + 1)) - 1,
      lang,
    });
    from = close + '</script>'.length;
  }
  return blocks;
}

function functionName(node, parent, sf) {
  if (node.name) return node.name.getText(sf);
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  if (parent && (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent))) {
    return parent.name.getText(sf);
  }
  return '<anonymous>';
}

function isMeasuredFunction(node) {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node)
  ) && node.body !== undefined;
}

/** Every function of one script with its length in lines. `lineOffset` maps a .vue block back to the file. */
export function functionsOf(code, scriptKind, lineOffset = 0, fileName = 'source') {
  const sf = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, false, scriptKind);
  const found = [];
  const visit = (node, parent) => {
    if (isMeasuredFunction(node)) {
      const start = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
      const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line;
      found.push({ name: functionName(node, parent, sf), line: start + 1 + lineOffset, lines: end - start + 1 });
    }
    ts.forEachChild(node, (child) => visit(child, node));
  };
  visit(sf, undefined);
  return found;
}

/** Measures one file's text. Returns null for a generated file. */
export function measureText(path, text) {
  if (isGenerated(text)) return null;
  const ext = extname(path).toLowerCase();
  let functions;
  if (ext === '.vue') {
    functions = vueScriptBlocks(text).flatMap((b) =>
      functionsOf(b.content, b.lang === 'tsx' ? ts.ScriptKind.TSX : b.lang === 'ts' ? ts.ScriptKind.TS : ts.ScriptKind.JS, b.lineOffset, path));
  } else {
    functions = functionsOf(text, SCRIPT_KINDS.get(ext) ?? ts.ScriptKind.JS, 0, path);
  }
  let longest = { name: null, line: 0, lines: 0 };
  for (const f of functions) if (f.lines > longest.lines) longest = f;
  return { lines: countLines(text), longestFunction: longest.lines, longestName: longest.name, longestLine: longest.line };
}

export function repositoryRoot(from = HERE) {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: from, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`not inside a git repository: ${from}`);
  return r.stdout.trim();
}

export function trackedSources(root, roots = SOURCE_ROOTS) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', '--', ...roots], {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`git ls-files failed in ${root}: ${r.stderr}`);
  return r.stdout.split('\0').filter((p) => p && MEASURED_EXTENSIONS.has(extname(p).toLowerCase())).sort();
}

/** { measured: Map<path, metrics>, generated: string[] } over the tracked sources of `root`. */
export function measureTree(root, roots = SOURCE_ROOTS) {
  const measured = new Map();
  const generated = [];
  for (const path of trackedSources(root, roots)) {
    const full = join(root, path);
    if (!existsSync(full)) continue; // deleted in the working tree, not yet committed
    const m = measureText(path, readFileSync(full, 'utf8'));
    if (m === null) generated.push(path);
    else measured.set(path, m);
  }
  return { measured, generated };
}

/** The metrics of one measurement that are over the caps: what a baseline entry holds. */
export function overCaps(m) {
  const entry = {};
  if (m.lines > FILE_CAP) entry.lines = m.lines;
  if (m.longestFunction > FUNCTION_CAP) entry.longestFunction = m.longestFunction;
  return entry;
}

export function readBaseline(file = DEFAULT_BASELINE) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  return data.files ?? {};
}

/** The explicit list of generated files: path -> reason. Only the files listed here may skip the measure. */
export function readGeneratedList(file = DEFAULT_BASELINE) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  return data.generated ?? {};
}

/**
 * The generated list against the files that carry a generated header. A header alone never removes a cap (judge,
 * 18/12: a header put on talosHarness.mjs would have); every listed path must exist and still carry its header.
 */
export function compareGenerated(measured, generated, generatedList) {
  const violations = [];
  const withHeader = new Set(generated);
  for (const path of generated) {
    if (!Object.hasOwn(generatedList, path)) {
      violations.push(`${path}: carries a generated header but is not in the generated list: add it to the generated list with a reason (the "generated" object of the baseline), or remove the header`);
    }
  }
  for (const path of Object.keys(generatedList)) {
    if (withHeader.has(path)) continue;
    violations.push(measured.has(path)
      ? `${path}: in the generated list but no longer carries a generated header: it leaves the list. Run: ${LOWER_COMMAND}`
      : `${path}: in the generated list but no longer exists: it leaves the list. Run: ${LOWER_COMMAND}`);
  }
  return violations;
}

/**
 * Compares a measurement with a baseline. `violations` fail the check; `lowerable` are entries that shrank but are
 * still over the cap (the writer can lower them, the check does not fail on them).
 */
export function compare(measured, baseline, generated = [], generatedList = {}) {
  const violations = compareGenerated(measured, generated, generatedList);
  const lowerable = [];
  const describe = (m) => (m.longestName ? ` (longest function ${m.longestName} at line ${m.longestLine})` : '');
  for (const [path, m] of measured) {
    const entry = baseline[path] ?? {};
    for (const [metric, cap] of [['lines', FILE_CAP], ['longestFunction', FUNCTION_CAP]]) {
      const value = m[metric];
      const ceiling = entry[metric];
      const what = metric === 'lines' ? 'file lines' : 'longest function lines';
      if (ceiling === undefined) {
        if (value > cap) {
          violations.push(`${path}: ${what} ${value} is over the cap of ${cap}${metric === 'longestFunction' ? describe(m) : ''}; split it (the baseline only takes files that were over the cap on 18/12/2026)`);
        }
      } else if (value > ceiling) {
        violations.push(`${path}: ${what} grew from ${ceiling} to ${value}${metric === 'longestFunction' ? describe(m) : ''}; the ratchet only goes down`);
      } else if (value <= cap) {
        violations.push(`${path}: ${what} is ${value}, now within the cap of ${cap}: the file leaves the baseline. Run: ${LOWER_COMMAND}`);
      } else if (value < ceiling) {
        lowerable.push(`${path}: ${what} ${ceiling} -> ${value}`);
      }
    }
  }
  for (const path of Object.keys(baseline)) {
    if (!measured.has(path)) {
      violations.push(`${path}: in the baseline but no longer a measured source file (moved, deleted or generated): it leaves the baseline. Run: ${LOWER_COMMAND}`);
    }
  }
  return { violations, lowerable };
}

/** The lowered baseline: never a new file, never a higher value; entries back within the caps leave. */
export function lowered(measured, baseline) {
  const next = {};
  for (const [path, entry] of Object.entries(baseline)) {
    const m = measured.get(path);
    if (!m) continue;
    const kept = {};
    for (const metric of ['lines', 'longestFunction']) {
      if (entry[metric] === undefined) continue;
      const cap = metric === 'lines' ? FILE_CAP : FUNCTION_CAP;
      const value = Math.min(entry[metric], m[metric]);
      if (value > cap) kept[metric] = value;
    }
    if (Object.keys(kept).length > 0) next[path] = kept;
  }
  return next;
}

/** The lowered generated list: entries may leave (file gone or header gone), none is ever added. */
export function loweredGenerated(generated, generatedList) {
  const withHeader = new Set(generated);
  return Object.fromEntries(Object.entries(generatedList).filter(([path]) => withHeader.has(path)));
}

export function serializeBaseline(files, generatedList = {}) {
  const sortedKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
  return JSON.stringify({
    description: `Size ratchet (owner decision 18/12/2026 22:05): files over ${FILE_CAP} lines or with a function over ${FUNCTION_CAP} lines on that day. Each value is a ceiling that only goes down. Lower with: ${LOWER_COMMAND}. "generated" lists, each with its reason, the only files that may skip the measure; a generated header outside it fails.`,
    fileCap: FILE_CAP,
    functionCap: FUNCTION_CAP,
    generated: sortedKeys(generatedList),
    files: sortedKeys(files),
  }, null, 2) + '\n';
}

function writeAtomically(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, file);
}

function top(measured, metric, n) {
  return [...measured].sort((a, b) => b[1][metric] - a[1][metric]).slice(0, n);
}

function main(argv) {
  const opt = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const root = resolve(opt('--root') ?? repositoryRoot());
  const baselineFile = resolve(opt('--baseline') ?? DEFAULT_BASELINE);
  const t0 = performance.now();
  const { measured, generated } = measureTree(root);
  const ms = Math.round(performance.now() - t0);

  if (argv.includes('--init')) {
    if (existsSync(baselineFile)) {
      console.error(`${baselineFile} exists already: --init writes only the first baseline; use --lower-baseline`);
      return 1;
    }
    const files = {};
    for (const [path, m] of measured) {
      const entry = overCaps(m);
      if (Object.keys(entry).length > 0) files[path] = entry;
    }
    writeAtomically(baselineFile, serializeBaseline(files));
    console.log(`wrote ${baselineFile}: ${Object.keys(files).length} files over the caps, ${measured.size} measured, ${generated.length} generated skipped (${ms} ms)`);
    return 0;
  }
  if (argv.includes('--lower-baseline')) {
    const before = readBaseline(baselineFile);
    const beforeList = readGeneratedList(baselineFile);
    const next = lowered(measured, before);
    const nextList = loweredGenerated(generated, beforeList);
    writeAtomically(baselineFile, serializeBaseline(next, nextList));
    console.log(`lowered ${baselineFile}: ${Object.keys(before).length} -> ${Object.keys(next).length} files, ${Object.keys(beforeList).length} -> ${Object.keys(nextList).length} generated`);
    const { violations } = compare(measured, next, generated, nextList);
    for (const v of violations) console.error(`still failing: ${v}`);
    return violations.length > 0 ? 1 : 0;
  }
  if (argv.includes('--report')) {
    const n = Number(opt('--report')) || 10;
    console.log(`${measured.size} files measured in ${ms} ms; generated, skipped: ${generated.join(', ') || 'none'}`);
    console.log(`\nTop ${n} files by lines:`);
    for (const [p, m] of top(measured, 'lines', n)) console.log(`  ${m.lines}\t${p}`);
    console.log(`\nTop ${n} functions by lines:`);
    for (const [p, m] of top(measured, 'longestFunction', n)) console.log(`  ${m.longestFunction}\t${m.longestName}\t${p}:${m.longestLine}`);
    return 0;
  }
  const { violations, lowerable } = compare(measured, readBaseline(baselineFile), generated, readGeneratedList(baselineFile));
  for (const l of lowerable) console.log(`can be lowered: ${l} (${LOWER_COMMAND})`);
  for (const v of violations) console.error(v);
  console.log(`size ratchet: ${measured.size} files, ${violations.length} violations (${ms} ms)`);
  return violations.length > 0 ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
