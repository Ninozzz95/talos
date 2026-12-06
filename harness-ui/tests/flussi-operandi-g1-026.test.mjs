/*
 * G1 e G3 della revisione della versione intera 0.2.6 (giudice v3193, 05/12/2026).
 * G1: la via 31 chiedeva il flusso NTFS anche su OPERANDI testuali (`tests/x.py::test`, `-m "net/http: fix"`, un JSON con «/»): in «Scrive nel
 *   progetto» su Windows una carta «fuori dal progetto, non verificato» a ogni comando, 21 comandi su 90 della sonda del revisore (0.2.5: zero).
 *   Dopo la cura ne restano 2, per ragioni diverse dal flusso (scritte sotto).
 *   Regola del giudice: un operando chiede solo se non ha spazi, il pezzo prima del «:» ha la forma di un percorso senza virgolette né graffe,
 *   e dopo il «:» c'è un nome semplice o `::$TIPO`. Redirezioni e bersagli restano come prima.
 * G3: la carta di una lettura di git che la configurazione della cartella fa eseguire (`gitEsegue`) si approva una per una, mai con «Consenti tutte».
 * ⛔ NESSUNA PROVA ESEGUE UN COMANDO DI SHELL: le stringhe sono testo per il cancello (git serve solo a preparare il deposito).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura, domandaConSegnoForzato } from '../src/kernel/talosHarness.mjs';
import { scrittureDelComando } from '../src/kernel/scritture-della-shell.mjs';
import { approvabileFuori, datoDellAzione } from '../src/approvabile-fuori.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WINDOWS = process.platform === 'win32';

/* la temporanea sta accanto, mai sopra il progetto: la madre del progetto è «fuori», come nella sonda del revisore */
function radice(t) {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-g1-')));
  const progetto = join(r, 'lavori', 'progetto');
  for (const d of [join(progetto, 'src'), join(r, 'casa'), join(r, 'tmp')]) mkdirSync(d, { recursive: true });
  const era = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
  Object.assign(process.env, { HOME: join(r, 'casa'), USERPROFILE: join(r, 'casa'), TEMP: join(r, 'tmp'), TMP: join(r, 'tmp'), TMPDIR: join(r, 'tmp') });
  t.after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return rimuoviCartellaDiProva(r);
  });
  return { r, progetto };
}

async function cancello(azione, opzioni) {
  const domande = [];
  const esito = await verificaPermessoScrittura(azione, { chiediApprovazioneFn: async (d) => { domande.push(d); return false; }, consensiSessione: {}, ...opzioni });
  return { esito, domande };
}

/* 20 dei 22 comandi della sonda del revisore che chiedevano: `pip install requests` chiede perché scrive fuori; il `jq` sotto non chiede più
   per il flusso ma per il jolly (`.items[]` porta alla madre), una ragione diversa che resta */
const JQ = 'jq \'.items[] | select(.url == "https://a/b:c")\' data.json';
const RUMORE = [
  'git commit -m "src/app: fix bug"', 'git commit -m "harness-ui/src: fix the reader"', 'git commit -m "ui/card: 12:30 meeting"',
  'git commit -m "chore: bump to 0.2.6 (see notes/2026-12.md: x)"', 'git commit -m "feat(api/v2): add endpoint"', 'git commit -m "net/http: fix timeout"',
  'git commit -am "cmd/go: update docs"', 'git commit -m "see https://x.y/z: done"', 'gh pr create --title "ui/card: new button" --body "x"',
  'curl -X POST -d \'{"path":"a/b","n":1}\' http://localhost:3000/api',
  'curl -s -H "Content-Type: application/json" -d "{\\"url\\":\\"http://x/y\\",\\"k\\":1}" http://localhost:3000/api',
  'npm run test -- --grep "api/v2: list"',
  'Invoke-RestMethod -Uri http://localhost:3000/api -Method Post -Body \'{"a":"b/c","d":2}\'',
  'python scripts/seed.py --json \'{"dir":"data/raw","limit":5}\'', 'node tools/run.mjs --config \'{"out":"dist/app","mode":"prod"}\'',
  'git log --grep="api/v2: " > log.txt', 'python -m pytest tests/test_api.py::test_list',
  'pytest tests/unit/test_a.py::TestX::test_y -q', 'npx vitest run src/a.test.ts -t "a/b: works"',
];
/* Ritocco v3194: senza la condizione «senza spazi» questo messaggio torna a chiedere. Prima del «:» c'è `Fix crash (see src/app.js` (ha `/`, niente
   virgolette né graffe), dopo il «:» c'è `42)`, che comincia con una cifra: nessuno dei tre casi. È la regola alla lettera; segnalato al giudice. */
const CHIEDE_PER_LA_REGOLA = 'git commit -m "Fix crash (see src/app.js:42)"';

test('G1-01 19 dei 20 comandi del revisore passano in «Scrive nel progetto» su Windows, senza carta; il jq non chiede più per il flusso', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  for (const comando of RUMORE) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    assert.deepEqual([esito.consentito, domande.length], [true, 0], comando);
  }
  const letto = scrittureDelComando(JQ, { cartella: progetto });
  assert.deepEqual([letto.illeggibili, letto.operandi.filter((o) => o.percorso === undefined)], [[], []], JQ);
  const { esito, domande } = await cancello({ tipo: 'shell', comando: CHIEDE_PER_LA_REGOLA }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
  assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'fuori-dal-progetto', 1], CHIEDE_PER_LA_REGOLA);
});

test('G1-02 gli operandi col nome di un flusso chiedono ancora (`d/f:z`, `.\\x:y`, `x/b::$DATA`, `..:x`, `d/f:z:$DATA`)', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  for (const operando of ['d/f:z', '.\\x:y', 'x/b::$DATA', '..:x', 'd/f:z:$DATA', './b:s', 'src\\a.txt:Zone.Identifier']) {
    const comando = `node tools/run.mjs ${operando}`;
    const letto = scrittureDelComando(comando, { cartella: progetto });
    assert.ok(letto.operandi.some((o) => o.scritto === operando && o.come === 'operando' && o.percorso === undefined), `${operando}: ${JSON.stringify(letto.operandi)}`);
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    assert.deepEqual([esito.consentito, esito.via, domande.length, Boolean(domande[0]?.fuoriDalProgetto)], [false, 'fuori-dal-progetto', 1, true], comando);
  }
  /* fra apici il lettore scrive `$` come `_`: `'x/b::$DATA'` resta un flusso */
  for (const operando of ["'x/b::$DATA'", "'d/f:z:$DATA'", "'.\\x::$DATA'"]) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando: `node tools/run.mjs ${operando}` }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, 'fuori-dal-progetto', 1], operando);
  }
});

test('G1-03 gli operandi testuali non sono flussi: virgolette o graffe prima del «:», spazio ASCII in testa al nome, un secondo «:»', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  for (const operando of ['tests/x.py::test', 'tests/a.py::TestX::test_y', '{"p":"a/b"}', 'x/"b":c', 'x/b:c:d', 'x/b::c', 'x/b::', 'x/{b}:c',
    'HEAD:main', 'x/b: c d', 'x/b::$DATA:y']) {
    const letto = scrittureDelComando(`node tools/run.mjs '${operando}'`, { cartella: progetto });
    assert.deepEqual([letto.illeggibili, letto.operandi.filter((o) => o.percorso === undefined)], [[], []], `${operando}: ${JSON.stringify(letto.operandi)}`);
  }
});

/* Ritocco v3194 della regola 3 (giudice, 05/12): «senza spazi» cade; dopo il «:» si chiede SEMPRE, salvo tre casi: il primo carattere è uno spazio
   ASCII o un tab, il primo carattere è una virgoletta, c'è un secondo «:» fuori dalla forma `::$TIPO` (e `nome:$TIPO`). Uno spazio Unicode in
   testa (U+3000, U+00A0) chiede: la revisione ha scritto davvero `d/f:{z}`, `"d/f:a b"` e `d/f:z<U+3000>` con CreateFileW. */
const CHIEDONO_V3194 = [
  'certutil -decode in.txt d/f:{z}', 'sort -o "d/f:a b" in.txt', 'python w.py "d/f:a b"', 'uniq in.txt "d/f:a b"', 'mytool d/f:z\u3000', 'mytool d/f:\u3000z',
  'mytool "d/f:\u00a0z"', 'mytool d/f:z', 'mytool .\\x:y', 'mytool x/b::$DATA', 'mytool ..:x', 'mytool "a/b:c d"', 'mytool "x y/b:c"', 'mytool x/b:{c}',
  'mytool x/b:', 'mytool d/f:z:$DATA',
];

test('G1-05 ritocco v3194: col nome di un flusso dopo il «:» si chiede anche con spazi, graffe o uno spazio Unicode in testa', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  const passano = [];
  for (const comando of CHIEDONO_V3194) {
    const letto = scrittureDelComando(comando, { cartella: progetto });
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    const chiede = letto.operandi.some((o) => o.come === 'operando' && o.percorso === undefined && o.scritto.includes(':'))
      && esito.consentito === false && esito.via === 'fuori-dal-progetto' && domande.length === 1 && domande[0]?.fuoriDalProgetto !== undefined;
    if (!chiede) passano.push(comando);
  }
  assert.deepEqual(passano, [], 'questi comandi scrivono un flusso e passano senza carta');
});

test('G1-06 ritocco v3194: gli esempi testuali del giudice non chiedono', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  for (const comando of ['python -m pytest tests/x.py::test', 'git commit -m "net/http: fix timeout"', 'git commit -m "src/app: fix bug"',
    'npx vitest run src/a.test.ts -t "a/b: works"', 'curl -X POST -d \'{"path":"a/b"}\' http://localhost:3000/api']) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    assert.deepEqual([esito.consentito, domande.length], [true, 0], comando);
  }
});

test('G1-07 LIMITE NOTO (buco ammesso dal giudice v3194): uno spazio ASCII in testa al nome non chiede, anche se Windows scrive il flusso « z»', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  for (const comando of ['mytool "d/f: z"', 'sort -o "d/f: z" in.txt']) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    assert.deepEqual([esito.consentito, domande.length], [true, 0], `${comando}: se ora chiede, il buco è chiuso e questa prova va aggiornata`);
  }
});

/* Ritocco v3195 (giudice, 05/12): dopo il «:» resta esente SOLO lo spazio ASCII in testa. Il lettore dà il valore già tolto dalla shell, quindi una
   virgoletta in testa al nome è LETTERALE e NTFS scrive davvero il flusso `"z` o `'z` (`dir /r` mostra `f:"z:$DATA`, revisione v3194); anche il tab
   in testa scrive (`f:<tab>z`). Le quattro forme del revisore, le loro sorelle e il tab chiedono. */
const CHIEDONO_V3195 = [
  'certutil -decode in.txt \'d/f:"z\'', 'python w.py \'d/f:"secret\'', 'mytool d/f:\\"z', 'mytool "d/f:\\"z"', 'mytool $\'d/f:\\x22z\'',
  'mytool d/f:\\\'z', 'mytool "d/f:\'z"', 'mytool "d/f:\tz"', 'mytool \'x/b:"c"\'', 'node tools/run.mjs \'x/b:"c d"\'',
];

test('G1-08 ritocco v3195: virgoletta (`"` o `\'`) o tab in testa al nome del flusso chiede; lo spazio ASCII resta il solo esente', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  const passano = [];
  for (const comando of CHIEDONO_V3195) {
    const letto = scrittureDelComando(comando, { cartella: progetto });
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    const chiede = letto.operandi.some((o) => o.come === 'operando' && o.percorso === undefined && /:["'\t]/u.test(o.scritto))
      && esito.consentito === false && esito.via === 'fuori-dal-progetto' && domande.length === 1 && domande[0]?.fuoriDalProgetto !== undefined;
    if (!chiede) passano.push(comando);
  }
  assert.deepEqual(passano, [], 'questi comandi scrivono un flusso con una virgoletta o un tab in testa e passano senza carta');
  /* l'apostrofo da solo: se torna fra gli esenti, questa riga lo dice (mutante del revisore v3194 N10) */
  const apostrofo = scrittureDelComando('mytool d/f:\\\'z', { cartella: progetto });
  assert.deepEqual(apostrofo.operandi.filter((o) => o.percorso === undefined).map((o) => o.scritto), ['d/f:\'z'], JSON.stringify(apostrofo));
});

test('G1-04 redirezioni e bersagli chiedono ancora il flusso, anche nelle forme che sugli operandi non chiedono più', { skip: !WINDOWS && 'NTFS solo su Windows' }, async (t) => {
  const { progetto } = radice(t);
  for (const [comando, come] of [['echo hi > a.txt:s', 'redirezione'], ['echo hi > "tests/x.py::t"', 'redirezione'], ['echo hi > "a b:c"', 'redirezione'],
    ['cp a.txt src/f:z', 'cp'], ['cp a.txt "tests/x.py::test"', 'cp'], ['cp a.txt "src/my file:z"', 'cp']]) {
    const letto = scrittureDelComando(comando, { cartella: progetto });
    assert.ok(letto.illeggibili.some((x) => x.come === come), `${comando}: ${JSON.stringify(letto.illeggibili)}`);
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto });
    assert.deepEqual([esito.consentito, domande.length], [false, 1], comando);
  }
});

test('G3-01 la carta di git che la cartella fa eseguire si approva una per una; app senza primo piano e shell che scrive come prima', async (t) => {
  const { progetto } = radice(t);
  const git = (...a) => { const e = spawnSync('git', a, { cwd: progetto, windowsHide: true, encoding: 'utf8' }); assert.equal(e.status, 0, `git ${a.join(' ')}: ${e.stderr}`); };
  git('init', '-q', '.');
  git('config', 'core.pager', 'echo hi > ../fuori.txt');
  writeFileSync(join(progetto, 'a.txt'), 'x');
  const carta = async (comando, opzioni) => {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: progetto, ...opzioni });
    assert.deepEqual([esito.consentito, esito.via, domande.length], [false, opzioni.via, 1], comando);
    return domande[0];
  };
  const diGit = await carta('git log --oneline -5', { via: 'shell-che-scrive' });
  assert.equal(diGit.gitEsegue, true);
  assert.equal(approvabileFuori(diGit, datoDellAzione(diGit)), false, '«Consenti tutte» non la prende');
  assert.equal(domandaConSegnoForzato(diGit), true, 'nei compiti lunghi chiede da sola');
  /* le altre due carte nuove restano approvabili in blocco */
  const scrive = await carta('npm test', { via: 'shell-che-scrive', permessiPerAttrezzo: { shell: 'sempre' } });
  assert.equal(scrive.gitEsegue, undefined);
  assert.equal(approvabileFuori(scrive, datoDellAzione(scrive)), true);
  const app = await carta('start notepad', { via: 'app-senza-primo-piano', consensiSessione: { appSenzaPrimoPiano: ['notepad'] } });
  assert.equal(approvabileFuori(app, datoDellAzione(app)), true);
});
