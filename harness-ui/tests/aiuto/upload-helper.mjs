/*
 * The native upload helper (`native/talos-chat-upload.exe`) is built with the verified Go and is not in git. A PC without it cannot run the
 * tests that save a real attachment: they are skipped and say why. On GitHub Actions the workflow builds the helper before the tests
 * (`ci.yml`, `npm run build:chat-upload`), so there a missing helper is a fault and the tests run and turn red. Only `GITHUB_ACTIONS` counts:
 * our local scripts set `CI` too (see `chat-files.test.mjs`). A helper that is present but wrong is never skipped.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const UPLOAD_HELPER = fileURLToPath(new URL('../../native/talos-chat-upload.exe', import.meta.url));

/** `false` = run the test; a text = skip it, with the reason. */
export function skipWithoutUploadHelper({ platform = process.platform, env = process.env, helper = UPLOAD_HELPER } = {}) {
  if (platform !== 'win32' || env.GITHUB_ACTIONS === 'true' || existsSync(helper)) return false;
  return 'the native upload helper is not built on this PC (npm run build:chat-upload, needs Go); GitHub Actions builds it and runs this test';
}
