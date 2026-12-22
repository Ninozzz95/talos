#!/usr/bin/env node
/*
 * VELOCITY V1 quick win 1 (18/12/2026): the program entry, bundled as dist/main.js (the `talos` bin). ESM loads and compiles a
 * module's whole static import graph before its body runs, so `talos --version` used to load 146 modules (~420-500 ms) to print
 * one line; Codex answers in ~40-60 ms. Here `--version`, `--help` and `-h`, when they are the only argument, are answered with
 * the same text and exit code as main.ts gives them; every other invocation imports main.ts, which runs as the program.
 * Before that import the V8 compile cache is turned on in TALOS's own cache folder (runtime/compile-cache.ts), so main.ts and
 * what it loads are compiled once per version too. The development log (TALOS_CLI_DEV_LOG_DIR) records every start, so with
 * it set nothing is answered here.
 */
/* Only the two constant modules are imported statically: every bundled file read before the answer costs time (measured on
   18/12: six small chunks, 80 ms; two, see the benchmark). Nothing here runs a program, and the bundle arms the Windows
   defence in the banner of every chunk. */
import {CLI_VERSION} from './version.ts';
import {help} from './help-text.ts';

function quickAnswer(argv:readonly string[],env:Record<string,string|undefined>):string|null{
  if(env.TALOS_CLI_DEV_LOG_DIR||argv.length!==1)return null;
  if(argv[0]==='--version')return `${CLI_VERSION}\n`;
  if(argv[0]==='--help'||argv[0]==='-h')return help();
  return null;
}

const answer=quickAnswer(process.argv.slice(2),process.env);
if(answer!==null){process.stdout.write(answer);process.exitCode=0;}
else{
  /* ⛔ FIRST, in main.ts's order: Windows must never run a program from the project folder in place of the real one, then the
     launch environment is read */
  await import('./security/exe-search-defence.ts');
  await import('./launch-env.ts');
  const [{homedir},{resolveCliPaths},{enableStartupCompileCache}]=await Promise.all([import('node:os'),import('./paths.ts'),import('./runtime/compile-cache.ts')]);
  /* any failure only means the start compiles as before; main.ts turns it on again later (already on: nothing changes) */
  try{enableStartupCompileCache(resolveCliPaths(process.env,process.platform,homedir()));}catch{/* the start goes on */}
  (globalThis as Record<symbol,unknown>)[Symbol.for('talos.cli.started-by-entry')]=true;
  await import('./main.ts');
}
