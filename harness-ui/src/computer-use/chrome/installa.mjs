// Solo su richiesta dell'installatore per utente. Non invocato dal server.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

export function preparaHost(dir, id) {
  if (typeof id !== 'string' || !/^[a-p]{32}$/.test(id)) throw Error('Invalid Chrome extension ID');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'talos-chrome.cmd');
  const manifest = join(dir, 'com.talos.chrome.json');
  const host = fileURLToPath(new URL('./host.mjs', import.meta.url));
  const options = { flag: 'wx', mode: 0o600 };
  writeFileSync(path, '@echo off\r\n"' + process.execPath + '" "' + host + '" "%~1"\r\n', options);
  writeFileSync(manifest, JSON.stringify({ name: 'com.talos.chrome', type: 'stdio', description: 'TALOS',
    path, allowed_origins: ['chrome-extension://' + id + '/'] }), options);
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ id, instance: randomBytes(16).toString('hex'),
    key: randomBytes(32).toString('hex') }), options);
  return { manifest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.platform !== 'win32') throw Error('Windows only');
    const { manifest } = preparaHost(join(process.env.LOCALAPPDATA, 'TALOS', 'Chrome'), process.argv[2]);
    execFileSync(join(process.env.SystemRoot, 'System32', 'reg.exe'), ['add',
      'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.talos.chrome', '/ve', '/t', 'REG_SZ', '/d', manifest],
    { windowsHide: true, stdio: 'ignore', timeout: 5000, env: { SystemRoot: process.env.SystemRoot } }); // mai l'ambiente intero (chiavi comprese)
  } catch {
    console.error('TALOS Chrome: check the extension ID, existing per-user installation and HKCU permissions.');
    process.exitCode = 1;
  }
}
