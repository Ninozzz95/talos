// The flow card shots alone: no TALOS server, no keys, no APPDATA (the spec serves frontend/ itself). The frontend's main config
// starts a test server and only looks in tests/browser, so this folder carries its own:
//   npx playwright test -c lab/carta-flussi/playwright.config.mjs   (from harness-ui/frontend)
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['inquadrature.spec.mjs', 'luoghi.spec.mjs'],
  timeout: 60_000,
  forbidOnly: true,
  retries: 0,
  workers: 2,
  reporter: [['line']],
  use: { channel: 'chrome', headless: true, timezoneId: 'Europe/Rome', locale: 'en-GB' },
});
