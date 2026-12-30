/*
 * The atomic write of the remote-control settings file, out of `creaRemoto` (`index.mjs`) so that the size ratchet (owner decision
 * 18/12/2026) does not grow with the Evolution merge. Same steps as before: folder, temporary name with 8 random bytes (REV5-COL-2,
 * like Hermes `apps/desktop/electron/desktop-boot-preference.ts:66`), write with mode 0600, rename, temporary removed on failure.
 * `fs` is the promise API that `creaRemoto` receives (the tests pass their own); `impostazioniOra` reads the settings after the
 * folder exists, as the inline code did, so a newer state written meanwhile is the one saved.
 */
import { randomBytes } from 'node:crypto';
import { dirname } from 'node:path';

export async function scriviImpostazioniRemoto(fs, file, impostazioniOra) {
  await fs.mkdir(dirname(file), { recursive: true });
  const temporaneo = `${file}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    await fs.writeFile(temporaneo, JSON.stringify(impostazioniOra(), null, 1), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(temporaneo, file);
  } catch (e) { await fs.rm(temporaneo, { force: true }).catch(() => {}); throw e; }
}
