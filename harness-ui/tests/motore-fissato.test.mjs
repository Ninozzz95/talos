/*
 * The pinned llama.cpp (owner 26/11/2026 09:46, request row 12; rule 239 «always up to date, as stable as possible»; owner 01/11 «latest
 * stable that is at least 7 days old»). The release dates are the ones GitHub gave on 29/11/2026 for ggml-org/llama.cpp.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { loadConfig } from '../src/config.mjs';
import { MOTORE_FISSATO } from '../src/motore-fissato.mjs';
import { verdettoVersione } from '../scripts/controlla-versione-motore.mjs';
import { LLAMA, LLAMA_VERSIONE } from '../desktop/scripts/prepara-pacchetto.mjs';

const stabile = (tag, published_at) => ({ tag_name: tag, prerelease: false, draft: false, published_at });
const RILASCI_29_11 = [
  stabile('v1.1.0', '2026-11-26T09:16:47Z'),
  stabile('v1.0.0', '2026-11-13T10:20:19Z'),
  stabile('v0.9.0', '2026-11-04T13:08:06Z'),
  stabile('v0.8.0', '2026-10-28T12:47:51Z'),
];

test('MF-1 on 29/11/2026 the pin is the newest stable that is at least 7 days old', () => {
  const ora = Date.parse('2026-11-29T12:00:00Z');
  const v = verdettoVersione(RILASCI_29_11, MOTORE_FISSATO, ora);
  assert.equal(v.esito, 'aggiornata', `pinned v${MOTORE_FISSATO.versione}, newer mature stable: ${v.candidata?.tag}`);
  const nostra = RILASCI_29_11.find(r => r.tag_name === `v${MOTORE_FISSATO.versione}`);
  assert.ok(nostra && ora - Date.parse(nostra.published_at) >= 7 * 86_400_000, 'the pinned stable is at least 7 days old');
  assert.match(MOTORE_FISSATO.commit, /^[0-9a-f]{40}$/u);
});

test('MF-2 a development clone that still has the previous pin keeps it, not the August build', () => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-motore-fissato-'));
  for (const cartella of ['b11669', 'b10517']) {
    mkdirSync(join(radice, '.local-runtime', cartella), { recursive: true });
    writeFileSync(join(radice, '.local-runtime', cartella, 'llama-server.exe'), '');
  }
  const { llamaServerPath } = loadConfig({}, pathToFileURL(join(radice, 'server.mjs')), { sondaMotore: () => ({ status: 1 }) });
  assert.equal(llamaServerPath, join(radice, '.local-runtime', 'b11669', 'llama-server.exe'));
});

test('MF-3 when the pinned build is there too, its GPU variant wins over the CPU one and over the previous pin', () => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-motore-fissato-'));
  for (const cartella of [`b${MOTORE_FISSATO.build}-vulkan`, `b${MOTORE_FISSATO.build}`, 'b11669-vulkan', 'b11669']) {
    mkdirSync(join(radice, '.local-runtime', cartella), { recursive: true });
    writeFileSync(join(radice, '.local-runtime', cartella, 'llama-server.exe'), '');
  }
  const sondaMotore = () => ({ status: 0, stdout: 'Available devices:\n  Vulkan0: AMD Radeon RX 9070 XT (16304 MiB, 15419 MiB free)\n', stderr: '' });
  const { llamaServerPath } = loadConfig({}, pathToFileURL(join(radice, 'server.mjs')), { sondaMotore });
  assert.equal(llamaServerPath, join(radice, '.local-runtime', `b${MOTORE_FISSATO.build}-vulkan`, 'llama-server.exe'));
});

/* Review 01/12 (G1): nothing tied release.yml and the archive digests to the pin, which is how the CI cache stayed on b10517. The digests
 * and the commit are the ones the GitHub API gave on 01/12/2026 for tag b12359 (= v1.0.0). */
test('MF-4 the pin is consistent: release.yml caches exactly the zips prepara-pacchetto fetches, and their version follows MOTORE_FISSATO', () => {
  assert.equal(LLAMA_VERSIONE, `b${MOTORE_FISSATO.build}`);
  const yml = readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
  for (const a of LLAMA) {
    assert.ok(yml.includes(`harness-ui/desktop/.cache-r02/${a.nome}`), `release.yml does not cache ${a.nome}`);
    assert.match(a.sha256, /^[0-9a-f]{64}$/u);
  }
  assert.deepEqual(Object.fromEntries(LLAMA.map(a => [a.variante, a.sha256])), {
    cpu: '837c1655e87df3b66989f4be33a792a1399c785bf259038dc75c900096683e69',
    vulkan: 'e8d18c6e4210cca87e7307c2ea78363ac8d158e4e1397358ec96ab70b53a0d5e',
  });
  assert.equal(MOTORE_FISSATO.build, 12359);
  assert.equal(MOTORE_FISSATO.commit, 'b1b770d90d94cad9e9ea5b993bdbc383a522fb28');
});

/* Row 292 (11/12/2026): the PC README still named b10517 after the pin moved to v1.0.0 = b12359. What the public page says about the
 * engine follows MOTORE_FISSATO, like release.yml and prepara-pacchetto in MF-4. */
test('MF-5 the desktop README names the pinned engine, and no other llama.cpp build', () => {
  const readme = readFileSync(new URL('../desktop/README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes(`llama.cpp v${MOTORE_FISSATO.versione} engine (build b${MOTORE_FISSATO.build}`), 'the engine line names the pin');
  const build = [...readme.matchAll(/\bb(1\d{4})\b/gu)].map(m => Number(m[1]));
  assert.ok(build.length > 0);
  assert.deepEqual([...new Set(build)], [MOTORE_FISSATO.build], 'every llama.cpp build the README names is the pinned one');
});
