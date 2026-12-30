/* The skip of the tests that need the native upload helper: only on a Windows PC without it, never on GitHub Actions, never when it is there. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { skipWithoutUploadHelper } from './aiuto/upload-helper.mjs';

const present = fileURLToPath(import.meta.url);
const missing = `${present}.missing`;

test('UPLOAD-HELPER-SKIP-01: skipped only on Windows, outside GitHub Actions, with no helper', () => {
  assert.match(String(skipWithoutUploadHelper({ platform: 'win32', env: {}, helper: missing })), /not built on this PC/u);
  assert.match(String(skipWithoutUploadHelper({ platform: 'win32', env: { CI: '1' }, helper: missing })), /not built on this PC/u);
  assert.equal(skipWithoutUploadHelper({ platform: 'win32', env: { GITHUB_ACTIONS: 'true' }, helper: missing }), false);
  assert.equal(skipWithoutUploadHelper({ platform: 'win32', env: {}, helper: present }), false);
  assert.equal(skipWithoutUploadHelper({ platform: 'linux', env: {}, helper: missing }), false);
});

test('UPLOAD-HELPER-SKIP-02: the CI job that runs the server tests builds the helper first', () => {
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const build = ci.indexOf('run build:chat-upload');
  const server = ci.indexOf("'tests/!(");
  assert.ok(build > 0 && server > build, `build at ${build}, server tests at ${server}`);
});
