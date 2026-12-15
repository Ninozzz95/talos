/* 15/12/2026 (prova 0 della notte, build ROSSA al passo «dist»): b561e49f4 ha portato il helper upload a 0.2.0 in
 * native/chat-file-upload/main.go, ma scripts/build-chat-upload-helper.mjs controllava ancora «talos-chat-upload 0.1.0 go1.27.1»:
 * `npm run dist` della 0.2.8 si fermava con «Identita del helper upload non conforme». Ora la versione attesa si legge da main.go
 * (una sola fonte, come Hermes `hermes_cli/_startup_fast.py:166-180` legge la versione dal file e Codex usa
 * `env!("CARGO_PKG_VERSION")`); go1.27.1 resta fisso perché è fissato anche nei workflow e nelle prove della toolchain. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { GO_DEL_HELPER, controllaIdentitaHelperUpload, identitaAttesaHelperUpload, versioneHelperDaSorgente } from '../scripts/identita-helper-upload.mjs';

const RADICE = dirname(dirname(fileURLToPath(import.meta.url)));
const MAIN_GO = join(RADICE, 'native', 'chat-file-upload', 'main.go');
const COSTRUISCI = join(RADICE, 'scripts', 'build-chat-upload-helper.mjs');
const testoMain = () => readFileSync(MAIN_GO, 'utf8');

test('HELPER-ID-01: lo script di build non fissa a mano la versione del helper upload: nessun «talos-chat-upload <numero>» nel suo testo', () => {
  const testo = readFileSync(COSTRUISCI, 'utf8');
  assert.doesNotMatch(testo, /talos-chat-upload\s+\\?\d|talos-chat-upload \d+\\\.\d/u,
    'build-chat-upload-helper.mjs scrive a mano una versione del helper: diverge da main.go al primo aumento (b561e49f4, 0.1.0 contro 0.2.0)');
  assert.match(testo, /controllaIdentitaHelperUpload\(run\(bozza, \['--version'\]\), readFileSync\(join\(source, 'main\.go'\)/u,
    'lo script di build deve controllare la --version della bozza col modulo che legge l identità da main.go');
});

test('HELPER-ID-02: l identità attesa viene da main.go vero, col Go fissato della toolchain', () => {
  const versione = /fmt\.Printf\("talos-chat-upload (\d+\.\d+\.\d+) %s\\n"/u.exec(testoMain())?.[1];
  assert.ok(versione, 'main.go non stampa più «talos-chat-upload <versione> %s»: la prova va riallineata al sorgente');
  assert.equal(versioneHelperDaSorgente(testoMain()), versione);
  assert.equal(GO_DEL_HELPER, 'go1.27.1');
  assert.equal(identitaAttesaHelperUpload(testoMain()), `talos-chat-upload ${versione} go1.27.1`);
});

test('HELPER-ID-03: il controllo accetta solo la riga esatta e rifiuta versione vecchia, Go diverso e sorgente senza versione', () => {
  const sorgente = 'func main() {\n\tfmt.Printf("talos-chat-upload 7.3.1 %s\\n", runtime.Version())\n}\n';
  assert.equal(identitaAttesaHelperUpload(sorgente), 'talos-chat-upload 7.3.1 go1.27.1');
  assert.doesNotThrow(() => controllaIdentitaHelperUpload('talos-chat-upload 7.3.1 go1.27.1', sorgente));
  for (const uscita of ['talos-chat-upload 0.1.0 go1.27.1', 'talos-chat-upload 7.3.1 go1.26.0', 'talos-chat-upload 7.3.1 go1.27.1 extra', '']) {
    assert.throws(() => controllaIdentitaHelperUpload(uscita, sorgente), /Identita del helper upload non conforme/u, `accettata a torto: «${uscita}»`);
  }
  assert.throws(() => identitaAttesaHelperUpload('package main\nfunc main() {}\n'), /versione del helper upload non trovata/iu);
});

/* Con la toolchain fissata (go sul PATH o TALOS_GO_BINARY) si costruisce il helper in una cartella temporanea e si confronta la sua
 * --version con l identità attesa: è il passo che si fermava nella build della notte. Senza Go si salta, come le M1-M4 di chat-files. */
const go = process.env.TALOS_GO_BINARY || 'go';
const toolchain = process.platform === 'win32'
  && /^go version go1\.27\.1 windows\/amd64$/u.test(`${spawnSync(go, ['version'], { encoding: 'utf8' }).stdout ?? ''}`.trim());

test('HELPER-ID-04: il helper costruito da main.go risponde con l identità attesa (il passo «dist» della notte)', (t) => {
  if (!toolchain) return t.skip('serve go1.27.1 windows/amd64 (go sul PATH o TALOS_GO_BINARY)');
  const cartella = mkdtempSync(join(tmpdir(), 'talos-helper-id-'));
  try {
    const exe = join(cartella, 'helper.exe');
    const env = { ...process.env, GOTOOLCHAIN: 'local', CGO_ENABLED: '0' };
    const build = spawnSync(go, ['build', '-trimpath', '-buildvcs=false', '-o', exe, '.'], { cwd: dirname(MAIN_GO), encoding: 'utf8', env });
    assert.equal(build.status, 0, `go build fallita: ${build.stderr}`);
    const uscita = spawnSync(exe, ['--version'], { encoding: 'utf8' }).stdout.trim();
    assert.doesNotThrow(() => controllaIdentitaHelperUpload(uscita, testoMain()), `il helper dice «${uscita}»`);
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});
