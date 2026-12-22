/*
 * 22/12/2026 (public check of 0.2.9): one red test left something open in its process, the file never ended, and `node --test`
 * waited for it until the workflow was cancelled 20 minutes later: no later file was shown and the red had no error text.
 * `--test-timeout` does not help: it limits the tests, not a file whose tests are over (measured on Node 24.18.0).
 *
 * run-tests.mjs preloads this in every test file. Once the file's last test is over the process has LIMIT_MS to end by itself;
 * if it does not, the file ends RED and says what was still open. Nothing is hidden: `--test-force-exit` would end it green.
 * The timer is unref'd, so a file that closes everything is not kept a moment longer.
 */
import path from 'node:path';

const LIMIT_MS = Number(process.env.TALOS_TEST_STUCK_MS) || 30_000;

/** The open handles by name, with the program of a child process and the address of a socket: no content, no environment. */
export function openHandles(proc = process) {
  const name = handle => {
    if ([proc.stdin, proc.stdout, proc.stderr].includes(handle)) return null;
    const kind = handle?.constructor?.name ?? 'unknown';
    if (typeof handle?.spawnfile === 'string') return `${kind} ${path.basename(handle.spawnfile)} (pid ${handle.pid})`;
    return handle?.remotePort ? `${kind} to ${handle.remoteAddress}:${handle.remotePort}` : kind;
  };
  return {handles: (proc._getActiveHandles?.() ?? []).map(name).filter(Boolean), resources: proc.getActiveResourcesInfo()};
}

/* Only in a test file's own process: `node --test` marks it, and a child the test starts inherits the mark but not this preload. */
if (process.env.NODE_TEST_CONTEXT && /\.test\.[cm]?[jt]s$/u.test(process.argv[1] ?? '')) {
  const {after} = await import('node:test');
  after(() => {
    setTimeout(() => {
      const {handles, resources} = openHandles();
      process.stderr.write(`stuck test file: ${path.basename(process.argv[1])} did not end ${LIMIT_MS} ms after its last test; still open: ${JSON.stringify(handles)} ${JSON.stringify(resources)}\n`);
      process.exit(1);
    }, LIMIT_MS).unref();
  });
}
