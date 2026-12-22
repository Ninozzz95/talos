import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CARTELLE_PUBBLICHE, DESTINAZIONI_PRIVACY, DOCUMENTI_PUBBLICI, documentiDaControllare, documentiMancanti, HOST_CONOSCIUTI, hostNeiSorgenti, hostSconosciuti, NON_DOCUMENTI, destinazioniMancanti, contaFornitoriCloud, nomiInterni, shaNelTesto, dataDelChangelog, linkRelativiRotti, primaSezioneRilasciata,
  rigaItaliana, righeItaliane, versioniDeiProdotti, versioniSbagliate, VOCI_FORNITORE, VOCI_IDENTIFICATIVO, vociFornitoreMancanti,
} from './aiuto/documenti-pubblici.mjs';
import { REGISTRO_FORNITORI } from '../src/provider-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * The public documents of the three apps are in English only, name no internal commit or internal note, say the
 * version that the product really has, and link only to files that exist. A listed document that is missing is a
 * failure, not a skip: a rename must update the list. The version comes from the product (package.json of the
 * PC app and of the CLI, the newest mobile-v section of the root CHANGELOG for the phone), never from git, so the
 * test gives the same answer on any clone. TALOS_DOCUMENTI_RADICE points it at another copy (used to show it red).
 */
const QUI = dirname(fileURLToPath(import.meta.url));
const RADICE = process.env.TALOS_DOCUMENTI_RADICE ? resolve(process.env.TALOS_DOCUMENTI_RADICE) : resolve(QUI, '..', '..');
const leggi = f => readFileSync(join(RADICE, f), 'utf8');
const presenti = DOCUMENTI_PUBBLICI.filter(f => existsSync(join(RADICE, f)));
const { controllati, saltati } = documentiDaControllare(RADICE);
// DOC-02 and DOC-03 only: say what was left out, never skip in silence.
const dichiaraSaltati = t => {
  if (saltati.length) t.diagnostic(`not checked here, the published phone still follows an older PC: ${saltati.join(', ')}`);
};
const italianeIn = (radice, elenco) => elenco
  .flatMap(f => righeItaliane(readFileSync(join(radice, f), 'utf8')).map(r => `${f}:${r.riga} ${r.testo}`));
const rottiIn = (radice, elenco) => elenco
  .flatMap(f => linkRelativiRotti(radice, f, readFileSync(join(radice, f), 'utf8')).map(r => `${f}:${r.riga} -> ${r.link}`));

test('DOC-00 every listed public document exists and every document of the public folders is listed', () => {
  assert.deepEqual(documentiMancanti(RADICE), [], 'listed public documents missing');
  const nonElencati = [];
  for (const { cartella, filtro } of CARTELLE_PUBBLICHE) {
    const dir = join(RADICE, cartella);
    if (!existsSync(dir)) continue;
    for (const nome of readdirSync(dir)) {
      const f = cartella === '.' ? nome : `${cartella}/${nome}`;
      if (filtro.test(nome) && statSync(join(dir, nome)).isFile() && !DOCUMENTI_PUBBLICI.includes(f) && !(f in NON_DOCUMENTI)) nonElencati.push(f);
    }
  }
  assert.deepEqual(nonElencati, [], 'public documents not in DOCUMENTI_PUBBLICI');
});

// The public export has README.md only (README-MONOREPO.md renamed): DOC-00 must hold there and still see a real missing file.
test('DOC-00b on the public export README-MONOREPO.md is not expected, every other listed document still is', () => {
  const tutti = dir => { for (const f of DOCUMENTI_PUBBLICI) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), 'x\n'); } };
  const dir = mkdtempSync(join(tmpdir(), 'doc00b-'));
  try {
    tutti(dir);
    writeFileSync(join(dir, '.gitignore-pubblico'), 'x\n');
    assert.deepEqual(documentiMancanti(dir), [], 'private tree with every document');
    rmSync(join(dir, 'README-MONOREPO.md'));
    assert.deepEqual(documentiMancanti(dir), ['README-MONOREPO.md'], 'private tree (.gitignore-pubblico kept): the lost file is red');
    rmSync(join(dir, '.gitignore-pubblico'));
    assert.deepEqual(documentiMancanti(dir), ['README-MONOREPO.md'], 'no .gitignore either: not the export, still red');
    writeFileSync(join(dir, '.gitignore'), 'x\n');
    assert.deepEqual(documentiMancanti(dir), [], 'the public export: README.md only');
    rmSync(join(dir, 'README.md'));
    rmSync(join(dir, 'PRIVACY.md'));
    assert.deepEqual(documentiMancanti(dir), ['README.md', 'PRIVACY.md'], 'the public export: a real missing document is red');
  } finally { rimuoviCartellaDiProva(dir); }
});

test('DOC-01 the heuristic: an Italian sentence is caught, English prose and code are not', () => {
  assert.equal(rigaItaliana('Ora chiede prima di una cancellazione critica.'), true);
  assert.equal(rigaItaliana('La carta mostra il comando esatto e aspetta la tua risposta della sessione.'), true);
  assert.equal(rigaItaliana('The card shows the exact command and waits for your answer, per project.'), false);
  assert.equal(rigaItaliana('Run `rm -rf ../[!P]rogetto` from mobile/docs/immagini/ only in a test folder.'), false);
  assert.equal(rigaItaliana('Fine guilloché rings around the mark.'), true, 'the word alone is caught...');
  assert.deepEqual(righeItaliane('Fine guilloché rings around the mark.'), [], '...and the exception list lets it through');
  // Italian with no accent at all: a heading, a label, a short sentence.
  for (const it of ['### Limiti noti', '### In italiano', '#### Corretto', 'Telemetria: nessuna.',
    '- Solo Windows. Il controllo non prevede ogni modifica.', 'Il pulsante viene mostrato solo per la sessione.',
    'Questo vale anche degli altri file nella cartella.', 'Run `il controllo non prevede ogni modifica` first.',
    'In a session, *Riavvia ora* asks first.']) {
    assert.equal(rigaItaliana(it), true, it);
  }
  for (const en of ['### Known limits', '#### Fixed', 'Telemetry: none.', '- Windows only. The check does not foresee every edit.',
    'Use `per-project` mode, a non-interactive run, or `solo` for one agent.', 'Press `Ctrl+Del` in the terminal.',
    'Run `npm run build:win` then `node scripts/check.mjs`.', 'Tests that prove the goal is reached.']) {
    assert.equal(rigaItaliana(en), false, en);
  }
  // a quoted label or a label with its English next to it is not Italian prose
  assert.deepEqual(righeItaliane('A page titled «Cassa - Negozio» or «Acquista\nora» counts.'), []);
  assert.deepEqual(righeItaliane('Then pick **Apri questa cartella in TALOS** ("Open this folder in\nTALOS").'), []);
  assert.deepEqual(righeItaliane('Then pick **Apri questa cartella in TALOS** to open it.').map(r => r.riga), [1]);
});

test('DOC-02 public documents are in English only', t => {
  dichiaraSaltati(t);
  assert.ok(presenti.length >= 9, `public documents found: ${presenti.join(', ')}`);
  const fuori = italianeIn(RADICE, controllati);
  assert.deepEqual(fuori.slice(0, 40), [], `${fuori.length} Italian lines in public documents`);
});

test('DOC-02c phone documents wait only on the public export whose published phone follows an older PC', () => {
  const dir = mkdtempSync(join(tmpdir(), 'doc02c-'));
  const scrivi = (f, testo) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), testo); };
  const pin = testo => scrivi('mobile/nucleo-del-pc-uscito.json', testo);
  const versioni = (telefono, pc) => { pin(JSON.stringify({ pc: telefono })); scrivi('harness-ui/desktop/package.json', JSON.stringify({ version: pc })); };
  const delTelefono = ['CHANGELOG.md', 'mobile/README.md', 'mobile/SECURITY.md', 'mobile/CONTRIBUTING.md', 'mobile/docs/upstream-provenance.md'];
  const aspetta = caso => {
    const d = documentiDaControllare(dir);
    assert.deepEqual(d.saltati, delTelefono, caso);
    assert.deepEqual(d.controllati, DOCUMENTI_PUBBLICI.filter(f => f !== 'README-MONOREPO.md' && !delTelefono.includes(f)), caso);
  };
  const controllaTutto = caso => {
    const d = documentiDaControllare(dir);
    assert.deepEqual(d.saltati, [], caso);
    assert.deepEqual(d.controllati, DOCUMENTI_PUBBLICI.filter(f => existsSync(join(dir, f))), caso);
  };
  try {
    for (const f of DOCUMENTI_PUBBLICI) if (f !== 'README-MONOREPO.md') scrivi(f, 'All good here.\n');
    scrivi('.gitignore', 'x\n');
    for (const [telefono, pc] of [['0.2.6', '0.2.9'], ['0.2.9', '0.2.10'], ['0.9.9', '1.0.0'], ['0.2.10', '0.3.0']]) {
      versioni(telefono, pc);
      aspetta(`phone on ${telefono}, PC ${pc}`);
    }
    for (const [telefono, pc] of [['0.2.9', '0.2.9'], ['0.2.10', '0.2.9'], ['1.0.0', '0.9.9'], ['0.3.0', '0.2.10']]) {
      versioni(telefono, pc);
      controllaTutto(`phone on ${telefono}, PC ${pc}`);
    }
    for (const testo of ['', 'not json', 'null', '{}', '{"pc":["0.2.6"]}', '{"pc":"0.2"}', '{"pc":"v0.2.6"}', '{"pc":"0.2.6-rc1"}']) {
      versioni('0.2.6', '0.2.9');
      pin(testo);
      controllaTutto(`unreadable pin: ${testo}`);
    }
    versioni('0.2.6', '0.2.9');
    rmSync(join(dir, 'mobile/nucleo-del-pc-uscito.json'));
    controllaTutto('no pin');
    versioni('0.2.6', 'next');
    controllaTutto('unreadable PC version');

    versioni('0.2.6', '0.2.9');
    for (const segno of ['README-MONOREPO.md', '.gitignore-pubblico']) {
      scrivi(segno, 'x\n');
      controllaTutto(`private tree (${segno})`);
      rmSync(join(dir, segno));
    }
    rmSync(join(dir, '.gitignore'));
    controllaTutto('no .gitignore: not the export');
    scrivi('.gitignore', 'x\n');

    // On the waiting export a bad phone document is left for the phone, any other bad document is still caught.
    const male = 'Il pulsante viene mostrato solo per la sessione. [x](lost.md)\n';
    for (const f of ['CHANGELOG.md', 'mobile/README.md', 'README.md', 'harness-ui/desktop/CHANGELOG.md']) scrivi(f, male);
    const presi = () => {
      const { controllati: elenco } = documentiDaControllare(dir);
      return [italianeIn(dir, elenco), rottiIn(dir, elenco)].map(righe => righe.map(r => r.split(':')[0]));
    };
    const altri = ['README.md', 'harness-ui/desktop/CHANGELOG.md'];
    assert.deepEqual(presi(), [altri, altri]);
    versioni('0.2.9', '0.2.9');
    const tutti = ['README.md', 'CHANGELOG.md', 'harness-ui/desktop/CHANGELOG.md', 'mobile/README.md'];
    assert.deepEqual(presi(), [tutti, tutti]);
  } finally { rimuoviCartellaDiProva(dir); }
});

test('DOC-02b public documents name no commit hash and no internal note, branch or role', () => {
  const sha = presenti.flatMap(f => shaNelTesto(leggi(f), f).map(r => `${f}:${r.riga} ${r.testo}`));
  assert.deepEqual(sha, [], `${sha.length} commit hashes in public documents`);
  const interni = presenti.flatMap(f => nomiInterni(leggi(f)).map(r => `${f}:${r.riga} ${r.testo}`));
  assert.deepEqual(interni, [], `${interni.length} internal names in public documents`);
  // fixture: what must be caught and what must not
  assert.deepEqual(shaNelTesto('fixed in (bb6d3799a) and `e942fa2d2`; 20261216, 0.2.8, deadbeef, #1a2b3c').map(r => r.testo),
    ['bb6d3799a', 'e942fa2d2']);
  assert.deepEqual(shaNelTesto('sha256 of the zip: 3f2a1b4c5d6e7f80'), []);
  assert.deepEqual(shaNelTesto('upstream commit 3f2a1b4c5d6e', 'THIRD_PARTY_NOTICES.md'), []);
  assert.deepEqual(shaNelTesto('upstream commit 3f2a1b4c5d6e', 'README.md').map(r => r.testo), ['3f2a1b4c5d6e']);
  // the upstream provenance log keeps its upstream pins (attribution); the exception does not reach other mobile docs
  assert.deepEqual(shaNelTesto('commit `620d2225c`', 'mobile/docs/upstream-provenance.md'), []);
  assert.deepEqual(shaNelTesto('commit `620d2225c`', 'mobile/README.md').map(r => r.testo), ['620d2225c']);
  assert.deepEqual(nomiInterni('see RICERCA-X-2026, audit R7, T-04 gate, row 999, the giudice, funzione/x-1, cura/a1')
    .map(r => r.testo), ['RICERCA-X-2026', 'audit R7', 'T-04', 'row 999', 'giudice', 'funzione/x-1']);
});

test('DOC-03 relative links point at files that exist', t => {
  dichiaraSaltati(t);
  assert.deepEqual(rottiIn(RADICE, controllati), []);
});

test('DOC-04 versions and dates written in the documents are the versions of the products', () => {
  const versioni = versioniDeiProdotti(RADICE);
  assert.match(versioni.pc ?? '', /^\d+\.\d+\.\d+$/);
  assert.match(versioni.cli ?? '', /^\d+\.\d+\.\d+$/);
  assert.match(versioni.telefono ?? '', /^\d+\.\d+\.\d+$/);
  const changelogPc = leggi('harness-ui/desktop/CHANGELOG.md');
  const changelogCli = leggi('cli/CHANGELOG.md');
  const changelogTelefono = leggi('CHANGELOG.md');
  const sbagliate = [];
  if (primaSezioneRilasciata(changelogPc, 'desktop-v') !== versioni.pc) {
    sbagliate.push(`harness-ui/desktop/CHANGELOG.md newest section ${primaSezioneRilasciata(changelogPc, 'desktop-v')} != package.json ${versioni.pc}`);
  }
  if (primaSezioneRilasciata(changelogCli, 'talos-cli-v') !== versioni.cli) {
    sbagliate.push(`cli/CHANGELOG.md newest section ${primaSezioneRilasciata(changelogCli, 'talos-cli-v')} != cli/package.json ${versioni.cli}`);
  }
  const date = {
    pc: dataDelChangelog(changelogPc, `desktop-v${versioni.pc}`),
    cli: dataDelChangelog(changelogCli, `talos-cli-v${versioni.cli}`),
    telefono: dataDelChangelog(changelogTelefono, `mobile-v${versioni.telefono}`),
  };
  for (const f of presenti.filter(f => !/CHANGELOG\.md$/.test(f))) {
    for (const s of versioniSbagliate(leggi(f), versioni, { date })) sbagliate.push(`${f}:${s.riga} wrote ${s.scritto}, the product says ${s.vero}`);
  }
  assert.deepEqual(sbagliate, []);
});

test('DOC-05 a wrong version, a wrong date and a broken link are caught (fixture)', () => {
  const versioni = { pc: '0.2.8', cli: '0.7.3', telefono: '0.1.53' };
  const date = { pc: '16 December 2026', cli: '12 December 2026', telefono: null };
  const riga = '| Latest release | **0.2.8** (15 December 2026) | **0.7.2** (12 December 2026) | **0.1.53** (9 December 2026) |';
  const trovate = versioniSbagliate(`${riga}\n[x](https://github.com/o/r/releases/tag/mobile-v0.1.52)\n- **PC 0.2.7.** text`, versioni, { date });
  assert.deepEqual(trovate.map(t => t.scritto), ['15 December 2026', '0.7.2', 'mobile-v0.1.52', 'PC 0.2.7']);
  assert.equal(dataDelChangelog('## desktop-v0.2.8 — 2026-12-16\n', 'desktop-v0.2.8'), '16 December 2026');
  assert.deepEqual(linkRelativiRotti(RADICE, 'README.md', '[a](README.md) [b](NO-SUCH-FILE.md) [c](#x) [d](https://x)')
    .map(r => r.link), ['NO-SUCH-FILE.md']);
});

test('DOC-06 the number of cloud providers in the README follows the registry and its written rule', () => {
  // Rule (see contaFornitoriCloud): distinct key pages of the registry entries whose address is not on this computer.
  const vero = contaFornitoriCloud(REGISTRO_FORNITORI);
  assert.ok(vero >= 5, `cloud providers counted: ${vero}`);
  for (const f of ['README.md', 'README-MONOREPO.md'].filter(f => existsSync(join(RADICE, f)))) {
    const scritti = [...leggi(f).matchAll(/OpenAI, Anthropic, Google Gemini, DeepSeek, OpenRouter and (\d+) more cloud providers/g)];
    assert.ok(scritti.length > 0, `${f} names the cloud providers`);
    for (const m of scritti) assert.equal(5 + Number(m[1]), vero, `${f}: 5 named + ${m[1]} more != ${vero} in the registry`);
  }
});

test('DOC-07 PRIVACY.md covers the three products and names the version each one has now', () => {
  const versioni = versioniDeiProdotti(RADICE);
  const testo = leggi('PRIVACY.md');
  const mancanti = [];
  for (const [chiave, titolo] of [['pc', 'TALOS Desktop'], ['cli', 'TALOS CLI'], ['telefono', 'TALOS for Android']]) {
    const riga = new RegExp(`^## ${titolo} ${String(versioni[chiave]).replace(/\./g, '\\.')}$`, 'm');
    if (!riga.test(testo)) mancanti.push(`PRIVACY.md has no section "## ${titolo} ${versioni[chiave]}"`);
  }
  if (/checked against the source code of the desktop \d/.test(testo)) mancanti.push('PRIVACY.md still names an old checked version');
  assert.deepEqual(mancanti, []);
});

test('DOC-08 PRIVACY.md names every network destination of the closed list in the test helper', () => {
  assert.ok(DESTINAZIONI_PRIVACY.length >= 16);
  assert.deepEqual(destinazioniMancanti(leggi('PRIVACY.md')), [], 'PRIVACY.md does not name these destinations');
});

test('DOC-08b every host written in the source of the three products (http, https, ws, wss, or a host followed by a path) is a known host, with its reason', () => {
  for (const g of HOST_CONOSCIUTI) assert.ok(typeof g.privacy === 'boolean' && /^(Declared|Not in PRIVACY)/.test(g.perche), g.perche);
  assert.deepEqual(hostSconosciuti(RADICE), [], 'hosts in the source that tests/aiuto/documenti-pubblici.mjs does not know');
});

// A fake git repository: a tracked clean file, an ignored folder (leftovers of a test run) with a host, and optionally a
// tracked file with a new host. Only the tracked files are the source that ships.
const repoFinto = (conHostTracciato) => {
  const dir = mkdtempSync(join(tmpdir(), 'doc08c-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
  git('init', '-q');
  mkdirSync(join(dir, 'harness-ui', 'desktop', 'resti-locali', 'backend-x'), { recursive: true });
  writeFileSync(join(dir, 'harness-ui', 'desktop', '.gitignore'), 'resti-locali/\n');
  writeFileSync(join(dir, 'harness-ui', 'desktop', 'pulito.mjs'), "export const a = 'b';\n");
  writeFileSync(join(dir, 'harness-ui', 'desktop', 'resti-locali', 'backend-x', 'resto.mjs'), "fetch('https://host-ignorato.example.com/x');\n");
  if (conHostTracciato) writeFileSync(join(dir, 'harness-ui', 'desktop', 'nuovo.mjs'), "fetch('https://host-tracciato.example.com/x');\n");
  git('add', '.');
  return dir;
};

test('DOC-08c the host scan reads only the files git tracks: an ignored folder is not source', () => {
  const dir = repoFinto(false);
  try {
    assert.ok(existsSync(join(dir, 'harness-ui', 'desktop', 'resti-locali', 'backend-x', 'resto.mjs')));
    assert.ok(!hostNeiSorgenti(dir).has('host-ignorato.example.com'), 'a host in an ignored folder was read');
  } finally { rimuoviCartellaDiProva(dir); }
});

test('DOC-08d a new host in a tracked file is still seen (red for hostSconosciuti)', () => {
  const dir = repoFinto(true);
  try {
    assert.deepEqual(hostSconosciuti(dir), ['host-tracciato.example.com (harness-ui/desktop/nuovo.mjs)']);
  } finally { rimuoviCartellaDiProva(dir); }
});

test('DOC-08e a one-file host exception covers that file only: the same host in another tracked file is still unknown', () => {
  const dir = repoFinto(false);
  try {
    const marca = "const m = 'version https://git-lfs.github.com/spec/v1';\n";
    mkdirSync(join(dir, 'harness-ui', 'src'), { recursive: true });
    writeFileSync(join(dir, 'harness-ui', 'src', 'controllo-albero.mjs'), marca);
    writeFileSync(join(dir, 'harness-ui', 'desktop', 'altro.mjs'), marca);
    execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
    assert.deepEqual(hostSconosciuti(dir), ['git-lfs.github.com (harness-ui/desktop/altro.mjs)']);
  } finally { rimuoviCartellaDiProva(dir); }
});

test('DOC-09 PRIVACY.md says, for each of the three products, what the model provider receives (closed list in the test helper)', () => {
  assert.ok(Object.values(VOCI_FORNITORE).every(v => v.length >= 8));
  assert.deepEqual(vociFornitoreMancanti(leggi('PRIVACY.md')), [], 'PRIVACY.md does not say these');
  const finto = '## TALOS Desktop 1\n### What the model provider receives\n- your messages\n### Next\nplatform\n';
  assert.ok(vociFornitoreMancanti(finto).includes('TALOS Desktop: platform'), 'a word outside the section must not count');
});

test('DOC-10 the three provider sections name the conversation identifier sent for caching (closed list in the test helper)', () => {
  assert.deepEqual(vociFornitoreMancanti(leggi('PRIVACY.md'), VOCI_IDENTIFICATIVO), [], 'PRIVACY.md does not say these');
  const finto = '## TALOS for Android 1\n### What the model provider receives\n- a key\n### Next\n`prompt_cache_key`\n';
  assert.ok(vociFornitoreMancanti(finto, { 'TALOS for Android': VOCI_IDENTIFICATIVO['TALOS for Android'] })
    .includes('TALOS for Android: cache key'), 'a word outside the section must not count');
});
