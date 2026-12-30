/*
 * Cure 029 (judge 18/12/2026). cli/src/report/forme-di-segreto.mjs is a GENERATED copy of harness-ui/src/forme-di-segreto.mjs
 * (harness-ui/scripts/genera-copie-segnalazione.mjs). The kernel gained the command forms of the consent card (e51197d4f) and the
 * mysql family `-p` glued in an option group, and nobody regenerated the copy: a /bug report of the CLI kept `mysqlsh -Bpqwerty77`
 * readable where the PC report covers it. These tests hold the copy to its source and the two reports to the same masks.
 * Competitors: Codex fails its own test suite when a vendored generated file drifts from its generator
 * (codex-rs/app-server-protocol/src/schema_fixtures_tests.rs:18, typescript_schema_fixtures_match_generated); here the CLI suite,
 * run on every commit, holds the copy, where before only the release run of harness-ui/tests/segnalazione-copie.test.mjs did.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {copieAttese} from '../../../harness-ui/scripts/genera-copie-segnalazione.mjs';
import {ripulisciTestoComune as ripulisciCli} from '../../src/report/segnalazione-comune.mjs';
import {ripulisciTestoComune as ripulisciPc} from '../../../harness-ui/src/segnalazione-comune.mjs';
import {maskArgumentText,maskToolArguments} from '../../src/tui/tools/argument-masks.ts';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','..','..');
const read=(rel:string)=>readFileSync(path.join(ROOT,rel),'utf8').replace(/\r\n/gu,'\n');

test('the CLI copies of the report core and the secret forms match their kernel source byte for byte', () => {
  const cli=copieAttese().filter(({rel})=>rel.startsWith('cli/'));
  assert.deepEqual(cli.map(({rel})=>rel),['cli/src/report/segnalazione-comune.mjs','cli/src/report/forme-di-segreto.mjs','cli/src/report/segreti-viste.mjs']);
  for(const {rel,testo} of cli)assert.equal(read(rel)===testo,true,`${rel} is stale: run node harness-ui/scripts/genera-copie-segnalazione.mjs`);
});

test('a CLI defect report masks the same command secrets as the PC report', () => {
  for(const text of ['mysqlsh -Bpqwerty77 x','mysql -u root -pS3cretPw9 db','curl -H "Authorization: Bearer abc123def456" https://h','git clone https://user:pass@host/x']){
    assert.deepEqual(ripulisciCli(text),ripulisciPc(text),text);
  }
  assert.equal(JSON.stringify(ripulisciCli('mysqlsh -Bpqwerty77 x')).includes('qwerty77'),false);
});

test('the CLI argument masks cover a Bearer header and the credentials of a URL as the PC does', () => {
  const command='curl -H "Authorization: Bearer abc123def456" https://user:pass@host/x';
  const masked=maskToolArguments({command}).command;
  assert.equal(masked.includes('abc123def456'),false,masked);
  assert.equal(masked.includes('user:pass'),false,masked);
  assert.match(masked,/^curl -H "Authorization: Bearer \[redacted\]" https:\/\/\[redacted\]@host\/x$/u);
  const text=maskArgumentText(command);
  assert.equal(text.includes('abc123def456')||text.includes('user:pass'),false,text);
});
