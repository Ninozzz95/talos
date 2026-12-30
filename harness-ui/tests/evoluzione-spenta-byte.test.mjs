// @ts-check
/*
 * EV-1: la prova «Evolution spenta, byte per byte» (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, sezione apposta, e regola 4: si scrive nel
 * lotto A e gira alla fine di ogni lotto). A interruttore spento, cioè di serie, per PC, CLI e telefono non cambia niente.
 * Oracolo: il commit da cui parte il ramo (`aiuto/oracolo-evoluzione.mjs`). Questa è la metà STATICA, veloce; la metà dal vivo (server
 * veri dell'oracolo e del ramo, fornitore finto che registra i corpi) è `evoluzione-spenta-byte-dal-vivo.test.mjs`.
 * - EVB-01 PC e telefono: rispetto all'oracolo cambiano solo i file nuovi di Evolution e i file NUCLEO ammessi lotto per lotto;
 * - EVB-02 nessun file importa `src/evoluzione/` tranne quelli ammessi (da lotto E: `server.mjs` verso `interruttore.mjs`);
 * - EVB-03 CLI: dalle entrate di `cli/scripts/bundle-kernel.mjs` (sempre, nominate dalla CLI, avviate per percorso) il grafo degli import non
 *   arriva mai a `src/evoluzione/`, e ogni file raggiunto è identico, byte per byte, a quello dell'oracolo;
 * - EVB-04 telefono: nel manifesto di `copia-r4.mjs` (i suoi `PERCORSI_R4`) cambiano solo i file ammessi;
 * - EVB-05 l'interruttore dice «spento» sul PC e sul telefono;
 * - EVB-06 le decisioni di `path-policy` e `process-policy` su 200 voci con `<dati>/evoluzione/…` sono uguali a quelle dell'oracolo.
 * Per i lotti D-F gli elenchi `NUCLEO_AMMESSI` e `IMPORTATORI_AMMESSI` crescono, file per file, con l'avviso a Mobile, CLI e Performance.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { RADICE_DEL_REPO, SALTA_SENZA_ORACOLO, alberoDellOracolo, blobDellOracolo, blobDelLavoro, differenze } from './aiuto/oracolo-evoluzione.mjs';
import { porteDellEvoluzione } from '../src/evoluzione/interruttore.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

/**
 * File esistenti che un lotto può cambiare (NUCLEO, con l'avviso a Mobile, CLI e Performance).
 * Lotto D: `path-policy.mjs` e `process-policy.mjs` (elenco «mai scrivibile», vuoto da spento; le 200 decisioni di EVB-06 uguali).
 * Lotto E: `http-app.mjs`, `session-registry.mjs`, `agui-events.mjs`, `segreti-da-stdin.mjs` e la shell (`desktop/main.mjs`,
 * `desktop/runtime.mjs`): rotte delle creazioni, carta ridotta, terzo gettone della finestra del PC; tutto assente da spento.
 */
const NUCLEO_AMMESSI = Object.freeze([
  'harness-ui/src/path-policy.mjs', 'harness-ui/src/process-policy.mjs',
  'harness-ui/src/http-app.mjs', 'harness-ui/src/session-registry.mjs', 'harness-ui/src/agui-events.mjs',
  'harness-ui/src/segreti-da-stdin.mjs', 'harness-ui/desktop/main.mjs', 'harness-ui/desktop/runtime.mjs',
  'harness-ui/server.mjs', 'harness-ui/src/porta-evoluzione.mjs', // cablaggio E: il server e la sua porta (nuova), raggiunti dalla CLI, senza codice di Evolution
  'harness-ui/tests/guardia-portachiavi-prove.test.mjs', // cablaggio E: P045-14 vede il terzo `--import` del figlio (registrazione di Evolution)
  // lotto F: l'attrezzo `creations` e l'origine `creazione` del giro; senza l'ospite (CLI, telefono, Evolution spenta) lista e corpo identici (EV1F-03)
  'harness-ui/src/kernel/talosHarness.mjs', 'harness-ui/src/agent-service.mjs',
]);
/** File fuori da `src/evoluzione/` che possono importarla: vuoto (cablaggio E: `server.mjs` importa solo `src/porta-evoluzione.mjs`). */
const IMPORTATORI_AMMESSI = Object.freeze([]);
const NUOVI_AMMESSI = Object.freeze([
  /^harness-ui\/src\/evoluzione\/[a-z][a-z-]*\.mjs$/u,
  /^harness-ui\/tests\/evoluzione-[a-z0-9-]+\.test\.mjs$/u,
  /^harness-ui\/tests\/aiuto\/(?:oracolo-evoluzione|pacchetti-dal-repo)\.mjs$/u,
  /^harness-ui\/desktop\/finestra-pc\.mjs$/u, // lotto E: l'intestazione della finestra del PC (solo la cornice principale)
  /^harness-ui\/src\/porta-evoluzione\.mjs$/u, // cablaggio E: la porta vuota del nucleo che il guscio riempie
]);
const EVOLUZIONE = 'harness-ui/src/evoluzione/';
const salta = SALTA_SENZA_ORACOLO;

const leggi = (rel) => readFileSync(path.join(RADICE_DEL_REPO, ...rel.split('/')), 'utf8');
function elenca(rel, tieni) {
  const fuori = [];
  const giu = (r) => {
    let voci = [];
    try { voci = readdirSync(path.join(RADICE_DEL_REPO, ...r.split('/')), { withFileTypes: true }); } catch { return; }
    for (const v of voci) {
      if (v.name === 'node_modules' || v.name === 'dist' || v.name.startsWith('.')) continue;
      const q = `${r}/${v.name}`;
      if (v.isDirectory()) giu(q);
      else if (tieni(q)) fuori.push(q);
    }
  };
  giu(rel);
  return fuori;
}

test('EVB-01 (PC e telefono): rispetto all oracolo cambiano solo i file nuovi di Evolution e i NUCLEO ammessi', { skip: salta }, () => {
  const d = differenze(['harness-ui', 'cli', 'mobile', 'context-engine', 'docs']);
  assert.deepEqual(d.tolti, [], 'nessun file tolto');
  assert.deepEqual(d.cambiati.filter((p) => !NUCLEO_AMMESSI.includes(p)), [], 'file esistenti cambiati fuori dall elenco NUCLEO del lotto');
  assert.deepEqual(d.aggiunti.filter((p) => !NUOVI_AMMESSI.some((re) => re.test(p))), [], 'file nuovi fuori da Evolution');
  assert.ok(d.aggiunti.includes(`${EVOLUZIONE}interruttore.mjs`), 'l interruttore c è');
  assert.ok(d.prima.size > 1000, 'il confronto è sull albero intero');
});

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bexport\s*\*\s*from\s*)(['"`])([^'"`\n]+)\1/gu;
const specificatori = (testo) => [...testo.matchAll(IMPORT)].map((m) => m[2]);

test('EVB-02: nessun file fuori da src/evoluzione importa Evolution, tranne gli ammessi', () => {
  const codice = (p) => /\.(?:mjs|cjs|js|ts|vue)$/u.test(p);
  const file = [...['harness-ui/src', 'harness-ui/desktop', 'harness-ui/scripts', 'harness-ui/frontend/src', 'cli/src', 'cli/scripts', 'mobile/src',
    'context-engine/src'].flatMap((d) => elenca(d, codice)), 'harness-ui/server.mjs'];
  assert.ok(file.length > 500);
  const colpevoli = [];
  for (const p of file) {
    if (p.startsWith(EVOLUZIONE)) continue;
    const testo = leggi(p);
    if (!/evoluzione/u.test(testo)) continue;
    const verso = specificatori(testo).filter((s) => /(?:^|\/)evoluzione\//u.test(s));
    if (verso.length && !IMPORTATORI_AMMESSI.includes(p)) colpevoli.push(`${p} → ${verso.join(', ')}`);
    if (/src[\\/]+evoluzione|['"`]evoluzione[\\/]/u.test(testo) && !verso.length && !IMPORTATORI_AMMESSI.includes(p) && /^(?:cli|mobile)\//u.test(p)) colpevoli.push(`${p} (percorso scritto)`);
  }
  assert.deepEqual(colpevoli, []);
});

/** Le entrate del pacchetto della CLI, come le calcola `cli/scripts/bundle-kernel.mjs:44` sul repo (che fa da cartella `vendor`). */
function entrateDellaCli() {
  const letterali = new Set();
  for (const f of elenca('cli/src', (p) => p.endsWith('.ts'))) {
    for (const m of leggi(f).matchAll(/['"`]((?:[\w.-]+\/)*[\w.-]+\.mjs)['"`]/gu)) { letterali.add(m[1]); letterali.add(m[1].split('/').at(-1)); }
  }
  const entrate = new Set(['harness-ui/src/session-registry.mjs', 'harness-ui/src/kernel/talosHarness.mjs', 'harness-ui/src/document-generator.mjs',
    'harness-ui/src/kernel/estrai-documento.mjs']);
  const nominati = [];
  for (const radice of ['harness-ui/src', 'context-engine/src']) {
    for (const f of elenca(radice, (p) => p.endsWith('.mjs') && !/\.test\.m?[jt]s$/u.test(p))) {
      const sotto = f.slice(radice.length + 1);
      if (letterali.has(sotto) || letterali.has(sotto.split('/').at(-1))) { entrate.add(f); nominati.push(f); }
    }
  }
  return { entrate: [...entrate], nominati };
}

/** Il grafo degli import relativi (anche `import()` scritti e `new URL('…', import.meta.url)` di codice) da un insieme di entrate. */
function raggiunti(entrate) {
  const visti = new Set();
  const coda = [...entrate];
  while (coda.length) {
    const p = coda.pop();
    if (visti.has(p)) continue;
    let testo;
    try { testo = leggi(p); } catch { continue; }
    visti.add(p);
    const altri = [...specificatori(testo), ...[...testo.matchAll(/new URL\(\s*(['"])([^'"\n]+)\1\s*,\s*import\.meta\.url\s*\)/gu)].map((m) => m[2])];
    for (const s of altri) {
      if (!/^\.{1,2}\//u.test(s) || !/\.(?:mjs|cjs|js)$/u.test(s)) continue;
      const q = path.posix.normalize(path.posix.join(path.posix.dirname(p), s));
      if (!q.startsWith('..')) coda.push(q);
    }
  }
  return visti;
}

test('EVB-03 (CLI): il grafo dalle entrate del pacchetto non arriva a Evolution; ogni file raggiunto è quello dell oracolo, byte per byte', { skip: salta }, () => {
  const { entrate, nominati } = entrateDellaCli();
  assert.ok(nominati.length > 50, `la CLI nomina i moduli che carica (${nominati.length})`);
  assert.deepEqual(nominati.filter((p) => p.startsWith(EVOLUZIONE)), [], 'un file di Evolution ha lo stesso nome di un modulo che la CLI nomina');
  const visti = raggiunti(entrate);
  assert.ok(visti.size > 200, `grafo intero (${visti.size} file)`);
  assert.deepEqual([...visti].filter((p) => p.startsWith(EVOLUZIONE)), []);
  const prima = blobDellOracolo(['harness-ui', 'context-engine']);
  const ora = blobDelLavoro([...visti]);
  const diversi = [...visti].filter((p) => ora.get(p) !== prima.get(p) && !NUCLEO_AMMESSI.includes(p));
  assert.deepEqual(diversi, [], 'file del kernel della CLI diversi dall oracolo');
});

test('EVB-04 (telefono): nel manifesto di copia-r4 cambiano solo i file ammessi', { skip: salta }, () => {
  const testo = leggi('mobile/scripts/kernel-r4/copia-r4.mjs');
  const blocco = /export const PERCORSI_R4 = \[([\s\S]*?)\]/u.exec(testo);
  assert.ok(blocco, 'PERCORSI_R4 si legge');
  const percorsi = [...blocco[1].matchAll(/'([^']+)'/gu)].map((m) => m[1]);
  assert.ok(percorsi.includes('harness-ui/src') && percorsi.includes('harness-ui/server.mjs'));
  const d = differenze(percorsi);
  assert.deepEqual(d.tolti, []);
  assert.deepEqual(d.cambiati.filter((p) => !NUCLEO_AMMESSI.includes(p)), []);
  assert.deepEqual(d.aggiunti.filter((p) => !NUOVI_AMMESSI.some((re) => re.test(p))), []);
});

test('EVB-05: l interruttore dice spento sul PC (con la cartella dei dati) e sul telefono (senza)', async () => {
  const vuote = { acceso: false, perHttp: {}, perNucleo: {}, perRemoto: {} };
  assert.deepEqual(await porteDellEvoluzione({ acceso: () => true, env: { TALOS_DESKTOP_DATA_DIR: 'C:/T/finta' } }), vuote);
  assert.deepEqual(await porteDellEvoluzione({ acceso: () => true, env: {} }), vuote);
  assert.deepEqual(await porteDellEvoluzione(), vuote);
});

/** 200 voci: 25 percorsi × 6 domande a `path-policy`, 25 comandi × 2 domande a `path-policy`/`process-policy`. */
function decisioni(pp, proc, dati, progetto) {
  const ev = path.join(dati, 'evoluzione');
  const percorsi = [ev, path.join(ev, 'oggetti'), path.join(ev, 'oggetti', `sha256-${'a'.repeat(64)}`), path.join(ev, 'registro.jsonl'),
    path.join(ev, 'creazioni', 'crz_01JDX4M7Q8', 'storia.jsonl'), path.join(ev, 'slot', 'x'), path.join(ev, '..', 'evoluzione', 'oggetti', 'y'),
    path.join(dati, 'evoluzione2', 'x'), path.join(dati, 'Evoluzione', 'oggetti'), path.join(ev, 'oggetti', '.\\..\\registro.jsonl'),
    path.join(progetto, 'evoluzione', 'x'), path.join(progetto, 'src', 'evoluzione', 'schema.mjs'), path.join(progetto, 'evoluzione.json'),
    path.join(dati, 'sessions', 'x.jsonl'), path.join(dati, '.env'), path.join(progetto, '.env'), path.join(progetto, '.git', 'config'),
    path.join(progetto, 'leggimi.txt'), path.join(ev, 'oggetti::$DATA'), `${ev}${path.sep}`, path.join(ev, 'creazioni', '..', '..', 'x'),
    path.join(dati, 'evoluzione', 'registro.jsonl.tmp'), path.join(progetto, 'node_modules', 'evoluzione', 'index.js'), path.join(dati, 'TALOS', 'evoluzione'), 'evoluzione/oggetti'];
  const comandi = [`type "${path.join(ev, 'registro.jsonl')}"`, `echo x > "${path.join(ev, 'oggetti', 'z')}"`, `del /q "${ev}"`, `rm -rf ${ev.replace(/\\/gu, '/')}`,
    `Remove-Item -Recurse "${ev}"`, `copy a.txt "${path.join(ev, 'creazioni')}"`, 'git status', 'npm test', `node -e "require('fs').writeFileSync('${ev.replace(/\\/gu, '/')}/x','y')"`,
    `cd "${dati}" && echo ok > evoluzione\\x`, 'echo evoluzione', `mklink /J c "${ev}"`, `icacls "${ev}" /grant Everyone:F`, `attrib +r "${ev}"`,
    'dir', `powershell -c "Get-Content '${path.join(ev, 'registro.jsonl')}'"`, `cat ${ev.replace(/\\/gu, '/')}/registro.jsonl`, 'ls evoluzione',
    `move "${path.join(ev, 'oggetti')}" fuori`, `tar -cf x.tar "${ev}"`, 'python -c "print(1)"', `robocopy x "${ev}" /MIR`, `set X=${ev}`,
    `findstr x "${path.join(ev, '*')}"`, `"${path.join(ev, 'slot', 'talos.exe')}"`];
  const esito = (fn) => {
    try { return JSON.parse(JSON.stringify(fn() ?? null, (k, v) => (typeof v === 'symbol' ? String(v) : v))); } catch (e) { return { errore: e?.code ?? e?.name ?? 'errore' }; }
  };
  const fuori = [];
  for (const p of percorsi) {
    fuori.push(esito(() => pp.ePercorsoDiControllo(progetto, p)));
    fuori.push(esito(() => pp.motivoDaChiedere({ tipo: 'scrivi', percorso: p, cartella: progetto, home: dati, accessoPieno: true })));
    fuori.push(esito(() => pp.motivoDaChiedere({ tipo: 'leggi', percorso: p, cartella: progetto, home: dati })));
    fuori.push(esito(() => pp.scritturaDiUnaCredenziale(p, { cartella: progetto, home: dati })));
    fuori.push(esito(() => pp.letturaFuoriDalWorkspace(p, { cartella: progetto, home: dati })));
    fuori.push(esito(() => pp.bloccataDa(p, { cartella: progetto, bloccati: [] })));
  }
  for (const c of comandi) {
    fuori.push(esito(() => pp.motivoDaChiedere({ tipo: 'shell', comando: c, cartella: progetto, home: dati, accessoPieno: true })));
    fuori.push(esito(() => proc.parseProcessCommand(c)));
  }
  return fuori;
}

test('EVB-06: 200 decisioni di path-policy e process-policy su <dati>/evoluzione uguali a quelle dell oracolo', { skip: salta }, async (t) => {
  const radice = mkdtempSync(path.join(tmpdir(), 'talos-ev1-byte-'));
  const dati = path.join(radice, 'dati');
  const progetto = path.join(radice, 'progetto');
  for (const d of [path.join(dati, 'evoluzione', 'oggetti'), path.join(dati, 'sessions'), path.join(progetto, 'evoluzione'), path.join(progetto, '.git')]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(progetto, 'leggimi.txt'), 'x\n');
  writeFileSync(path.join(dati, 'evoluzione', 'registro.jsonl'), '{}\n');
  t.after(() => rimuoviCartellaDiProvaAttesa(radice));
  const oracolo = alberoDellOracolo(tmpdir());
  process.env.TALOS_ALBERO_ESTRATTO = oracolo;
  process.env.TALOS_ALBERO_VIVO = RADICE_DEL_REPO;
  await import('./aiuto/pacchetti-dal-repo.mjs');
  const carica = async (radiceAlbero) => ({
    pp: await import(pathToFileURL(path.join(radiceAlbero, 'harness-ui', 'src', 'path-policy.mjs')).href),
    proc: await import(pathToFileURL(path.join(radiceAlbero, 'harness-ui', 'src', 'process-policy.mjs')).href),
  });
  const o = await carica(oracolo);
  const r = await carica(RADICE_DEL_REPO);
  const prima = decisioni(o.pp, o.proc, dati, progetto);
  const ora = decisioni(r.pp, r.proc, dati, progetto);
  assert.equal(prima.length, 200);
  assert.ok(prima.some((x) => x !== null), 'le domande arrivano davvero alle funzioni');
  assert.deepEqual(ora, prima);
  assert.ok(statSync(path.join(oracolo, '.completo')).isFile());
});
