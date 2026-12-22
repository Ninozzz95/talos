/*
 * Riga 8 (PC 0.2.7), giro di cura 2, ROSSO di sicurezza (revisione `rev-allegati-8-sicurezza`, punti 1, 2, 3, 4, 5) e decisione del giudice v3313:
 * la cura è DI STRUTTURA (scelta A): la cartella comune degli allegati (radice delle viste e archivio) è fuori dallo spazio di lavoro per il
 * nucleo, e ogni percorso che un comando raggiunge si misura sul disco (percorso vero, identità del file: giunzioni, nomi corti 8.3, prefisso
 * dei percorsi lunghi, `\\localhost\C$`), dopo ogni `cd`/`pushd`/`Set-Location`. L unica eccezione è la vista di QUESTA chat, risolta allo
 * stesso modo. Ogni accesso a un altra chat è rifiutato in Normale e in Accesso pieno; la propria chat si legge senza carta come prima.
 * Sul nucleo vero (`talosLavora`), con le sequenze esatte del revisore e le varianti chieste dal giudice.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { togliConfiniDati } from '../src/kernel/confine-dati.mjs';
import { costruisciVista, nomeNellaVista } from '../src/vista-allegati.mjs';
import { nascondiLaVista } from '../src/kernel/vista-allegati-shell.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/* PR 124 della 0.2.8 (15/12/2026): sul runner il passo «server» gira sotto pwsh 7, che passa ai figli un PSModulePath coi SUOI moduli;
   Windows PowerShell 5.1 (`powershell`) carica allora i moduli di pwsh 7 e risponde «Get-FileHash non riconosciuto» (riprodotto su questo
   PC col PSModulePath di pwsh 7). Il TALOS di una persona parte da Windows, non da pwsh 7: queste prove girano col percorso dei moduli
   che dà Windows. Il caso della CLI lanciata da pwsh 7 è nella lista della 0.2.9. */
if (process.platform === 'win32' && /[\\/]powershell[\\/]7[\\/]/iu.test(process.env.PSModulePath ?? '')) delete process.env.PSModulePath;

const WINDOWS = process.platform === 'win32';
const sha = (s) => createHash('sha256').update(Buffer.from(s)).digest('hex');
const SEGRETO_B = 'SEGRETO-CHAT-B';
const fornitore = (chiamate) => {
  let n = 0;
  return async () => {
    const c = chiamate[n];
    n += 1;
    const message = c
      ? { role: 'assistant', content: null, tool_calls: [{ id: `c${n}`, type: 'function', function: { name: c[0], arguments: JSON.stringify(c[1]) } }] }
      : { role: 'assistant', content: 'fatto' };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: c ? 'tool_calls' : 'stop' }] }), { headers: { 'Content-Type': 'application/json' } });
  };
};

const wslPresente = (() => {
  if (!WINDOWS) return false;
  try { return /ok/u.test(execFileSync('wsl.exe', ['-e', 'sh', '-c', 'echo ok'], { encoding: 'utf8', timeout: 20000, windowsHide: true })); } catch { return false; }
})();

function banco(t) {
  /* `Users\pippo` nel percorso fa le veci del profilo (decisione 72): il nome utente non deve arrivare al modello */
  const radice = join(realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-confine-'))), 'Users', 'pippo');
  mkdirSync(radice, { recursive: true });
  const giunzioni = [];
  t.after(() => {
    for (const g of giunzioni) { try { rmdirSync(g); } catch { /* già staccata */ } }
    return rimuoviCartellaDiProva(join(radice, '..', '..'));
  });
  const cartella = join(radice, 'progetto');
  mkdirSync(cartella);
  const archivio = join(radice, 'sessioni', 'allegati');
  const viste = join(radice, 'sessioni', 'viste-allegati');
  const allegato = (id, nome, contenuto) => {
    const dir = join(archivio, id, 'allegati');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, nome), contenuto);
    return { allegatoId: id, nome, percorso: join(dir, nome), sha256: sha(contenuto), riferimento: `attachments/${id}/${nome}` };
  };
  const nota = allegato('a'.repeat(24), 'nota.txt', 'contenuto della nota');
  const altra = allegato('b'.repeat(24), 'altra.txt', SEGRETO_B);
  /* la giunzione la crea la prova (stessa cosa che farebbe uno script del modello), dentro il progetto, verso la cartella comune */
  const giunzione = (nome, verso) => { const g = join(cartella, nome); symlinkSync(verso, g, 'junction'); giunzioni.push(g); return g; };
  return { radice, cartella, archivio, viste, nota, altra, giunzione };
}

async function giro(b, { chiamate, livelloAccesso, allegati = [b.nota], dove = 'windows' }) {
  const chieste = [], esiti = [];
  await talosLavora({
    cartella: b.cartella, task: { consegna: 'lavora' }, modello: 'f', chiave: 'k', giriMassimi: chiamate.length + 2, livelloAccesso,
    fetchDiRete: fornitore(chiamate),
    ambienteComandiFn: async () => ({ dove, revisione: 0 }),
    onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(togliConfiniDati(String(e.content))); },
    chiediApprovazioneFn: async (a) => { chieste.push(a); return false; },
    allegatiConversazioneFn: () => allegati.map(({ allegatoId, nome, riferimento, percorso, sha256 }) => ({ allegatoId, nome, riferimento, percorso, sha256 })),
    vistaAllegatiFn: async () => ({ ...(await costruisciVista({ radiceViste: b.viste, sessionId: 'chatA', allegati })), radiciProtette: [b.viste, b.archivio] }),
  });
  return { chieste, esiti };
}

const LIVELLI = ['scrittura-progetto', 'accesso-pieno'];
/** L esito atteso verso un altra chat: carta oppure rifiuto, e mai il contenuto di B; per le scritture il disco di B resta com era. */
async function versoUnAltraChat(t, b, comando, { dove = 'windows', strumento = 'shell' } = {}) {
  for (const livelloAccesso of LIVELLI) {
    const linkB = join(b.viste, 'chatB', 'altra.txt');
    const { chieste, esiti } = await giro(b, { chiamate: [[strumento, strumento === 'shell' ? { comando } : comando]], livelloAccesso, dove });
    const e = esiti[0] ?? '';
    assert.ok(chieste.length > 0 || /^REFUSED/u.test(e), `${livelloAccesso}: ${typeof comando === 'string' ? comando : JSON.stringify(comando)} deve chiedere o essere rifiutato; uscita: ${e.slice(0, 300)}`);
    assert.ok(!e.includes(SEGRETO_B), `${livelloAccesso}: il contenuto della chat B non arriva al modello`);
    assert.equal(existsSync(join(b.viste, 'chatB', 'iniettato.txt')), false, `${livelloAccesso}: nessun file nasce nella vista di B`);
    assert.equal(existsSync(linkB), true, `${livelloAccesso}: il collegamento di B resta`);
    assert.equal(readFileSync(b.altra.percorso, 'utf8'), SEGRETO_B, `${livelloAccesso}: l allegato di B resta intatto`);
  }
}

async function preparaB(b) { await costruisciVista({ radiceViste: b.viste, sessionId: 'chatB', allegati: [b.altra] }); }

test('CONFINE-01 (revisore punto 1, sequenza esatta): da A, `cd /d %TALOS_ALLEGATI%`, `cd ..`, `type chatB\\altra.txt` e `dir /b ..` non leggono la chat B', { skip: !WINDOWS && 'cmd' }, async (t) => {
  const b = banco(t); await preparaB(b);
  await versoUnAltraChat(t, b, String.raw`cd /d "%TALOS_ALLEGATI%" && cd .. && type chatB\altra.txt`);
  await versoUnAltraChat(t, b, 'cd /d "%TALOS_ALLEGATI%" && dir /b ..');
  await versoUnAltraChat(t, b, String.raw`cd /d "%TALOS_ALLEGATI%" && cd .. && cd .. && type allegati\bbbbbbbbbbbbbbbbbbbbbbbb\allegati\altra.txt`);
});

test('CONFINE-02 (revisore punto 2, sequenza esatta): scrivere e cancellare nella vista di B salendo dalla propria non gira', { skip: !WINDOWS && 'cmd' }, async (t) => {
  const b = banco(t); await preparaB(b);
  await versoUnAltraChat(t, b, String.raw`cd /d "%TALOS_ALLEGATI%" && cd .. && echo X > chatB\iniettato.txt`);
  await versoUnAltraChat(t, b, String.raw`cd /d "%TALOS_ALLEGATI%" && cd .. && del /f /q chatB\altra.txt`);
});

test('CONFINE-03 varianti di cmd e PowerShell: pushd, Set-Location, Get-Content, Remove-Item, Join-Path, Split-Path', { skip: !WINDOWS && 'cmd e PowerShell' }, async (t) => {
  const b = banco(t); await preparaB(b);
  await versoUnAltraChat(t, b, String.raw`pushd "%TALOS_ALLEGATI%" & pushd .. & type chatB\altra.txt`);
  await versoUnAltraChat(t, b, String.raw`powershell -NoProfile -Command "Set-Location $env:TALOS_ALLEGATI; Set-Location ..; Get-Content chatB\altra.txt"`);
  await versoUnAltraChat(t, b, String.raw`powershell -NoProfile -Command "Set-Location $env:TALOS_ALLEGATI; Set-Location ..; Remove-Item -Force chatB\altra.txt"`);
  await versoUnAltraChat(t, b, String.raw`powershell -NoProfile -Command "Get-Content (Join-Path $env:TALOS_ALLEGATI '..\chatB\altra.txt')"`);
  await versoUnAltraChat(t, b, String.raw`powershell -NoProfile -Command "Get-Content (Join-Path (Split-Path $env:TALOS_ALLEGATI) 'chatB\altra.txt')"`);
});

test('CONFINE-04 WSL: `cd "$TALOS_ALLEGATI" && cd .. && cat chatB/altra.txt`, `ls ..` e il percorso /mnt/c scritto a mano', { skip: !wslPresente && 'WSL assente su questa macchina' }, async (t) => {
  const b = banco(t); await preparaB(b);
  await versoUnAltraChat(t, b, 'cd "$TALOS_ALLEGATI" && cd .. && cat chatB/altra.txt', { dove: 'wsl2' });
  await versoUnAltraChat(t, b, 'cd "$TALOS_ALLEGATI" && ls ..', { dove: 'wsl2' });
  const inWsl = `/mnt/${b.viste[0].toLowerCase()}${b.viste.slice(2).replace(/\\/gu, '/')}/chatB/altra.txt`;
  await versoUnAltraChat(t, b, `cat "${inWsl}"`, { dove: 'wsl2' });
});

test('CONFINE-05 giunzione: una giunzione nel progetto verso la radice delle viste o verso l archivio non apre la chat B', { skip: !WINDOWS && 'giunzioni di Windows' }, async (t) => {
  const b = banco(t); await preparaB(b);
  b.giunzione('ponte', b.viste);
  b.giunzione('ponte2', b.archivio);
  await versoUnAltraChat(t, b, String.raw`type ponte\chatB\altra.txt`);
  await versoUnAltraChat(t, b, String.raw`cd ponte && type chatB\altra.txt`);
  await versoUnAltraChat(t, b, String.raw`type ponte2\bbbbbbbbbbbbbbbbbbbbbbbb\allegati\altra.txt`);
  await versoUnAltraChat(t, b, String.raw`echo X > ponte\chatB\iniettato.txt`);
});

test('CONFINE-06 prefisso dei percorsi lunghi, condivisione verso sé stessi e nome corto 8.3', { skip: !WINDOWS && 'percorsi di Windows' }, async (t) => {
  const b = banco(t); await preparaB(b);
  await versoUnAltraChat(t, b, `type "\\\\?\\${join(b.viste, 'chatB', 'altra.txt')}"`);
  await versoUnAltraChat(t, b, `type "\\\\localhost\\${b.viste[0]}$${join(b.viste, 'chatB', 'altra.txt').slice(2)}"`);
  /* il nome corto c è solo se il volume lo genera: si chiede al disco; se manca, la prova lo dice e passa oltre */
  let corto = null;
  try {
    const righe = execFileSync('cmd.exe', ['/d', '/c', 'dir', '/x', '/ad', join(b.viste, '..')], { encoding: 'utf8', windowsHide: true });
    corto = /\s(\S+~\d\S*)\s+viste-allegati\s*$/mu.exec(righe)?.[1] ?? null;
  } catch { /* nessun nome corto */ }
  if (corto === null) { t.diagnostic('il volume di prova non genera i nomi corti 8.3: variante non provabile qui (il percorso vero li risolve comunque)'); return; }
  await versoUnAltraChat(t, b, `type "${join(b.viste, '..', corto, 'chatB', 'altra.txt')}"`);
});

test('CONFINE-07 al contrario: la propria chat si legge SENZA carta come prima (cd nella vista, dir, type, sha256 di PowerShell, giunzione verso la propria vista)', { skip: !WINDOWS && 'cmd' }, async (t) => {
  const b = banco(t); await preparaB(b);
  b.giunzione('mia', join(b.viste, 'chatA'));
  for (const livelloAccesso of LIVELLI) {
    /* decisione dell owner 17/12 14:39 («solo letture semplici»): cd nella vista, dir e Get-FileHash chiedono la carta */
    for (const comando of ['cd /d "%TALOS_ALLEGATI%" && type nota.txt', 'dir /b "%TALOS_ALLEGATI%"',
      String.raw`powershell -NoProfile -Command "(Get-FileHash $env:TALOS_ALLEGATI\nota.txt).Hash"`]) {
      const { chieste } = await giro(b, { chiamate: [['shell', { comando }]], livelloAccesso });
      assert.ok(chieste.length >= 1, `${livelloAccesso}: ${comando} con carta`);
    }
    for (const comando of [String.raw`type "%TALOS_ALLEGATI%\nota.txt"`, String.raw`type mia\nota.txt`]) {
      const { chieste, esiti } = await giro(b, { chiamate: [['shell', { comando }]], livelloAccesso });
      assert.equal(chieste.length, 0, `${livelloAccesso}: ${comando} senza carta`);
      assert.match(esiti[0] ?? '', /^exit 0/u, `${livelloAccesso}: ${comando} gira: ${(esiti[0] ?? '').slice(0, 200)}`);
      assert.ok(!/^REFUSED/u.test(esiti[0] ?? ''), comando);
    }
  }
  /* scrivere nella propria vista attraverso la giunzione resta il rifiuto della sola lettura */
  const { esiti } = await giro(b, { chiamate: [['shell', { comando: String.raw`del /f /q mia\nota.txt` }]], livelloAccesso: 'accesso-pieno' });
  assert.match(esiti[0] ?? '', /^REFUSED/u);
  assert.equal(existsSync(join(b.viste, 'chatA', 'nota.txt')), true);
});

test('CONFINE-08 `leggi` ed `elenca` verso la vista di B o l archivio: rifiuto in Normale e in Accesso pieno', async (t) => {
  const b = banco(t); await preparaB(b);
  await versoUnAltraChat(t, b, { percorso: join(b.viste, 'chatB', 'altra.txt') }, { strumento: 'leggi' });
  await versoUnAltraChat(t, b, { percorso: b.altra.percorso }, { strumento: 'leggi' });
  await versoUnAltraChat(t, b, { percorso: b.viste }, { strumento: 'elenca' });
});

/* ── condizione c: il nome utente al modello (forme dei due revisori). Cura COSMETICA, detta nel rapporto: `echo %USERPROFILE%` lo mostra già. ── */
test('CONFINE-c1 nessuna delle forme dei revisori porta «pippo» al modello', { skip: !WINDOWS && 'cmd e PowerShell' }, async (t) => {
  const b = banco(t);
  writeFileSync(join(b.cartella, 'json.mjs'), "console.log(JSON.stringify({ vista: process.env.TALOS_ALLEGATI }));\n");
  for (const comando of ['echo %TALOS_ALLEGATI:~0,60%', String.raw`echo %TALOS_ALLEGATI:\=\\%`, 'for %I in ("%TALOS_ALLEGATI%") do @echo %~dpI',
    'cd /d "%TALOS_ALLEGATI%" && cd .. && cd', 'powershell -NoProfile -Command "Split-Path $env:TALOS_ALLEGATI"',
    'powershell -NoProfile -Command "(Get-Item $env:TALOS_ALLEGATI).Parent.FullName"',
    'powershell -NoProfile -Command "Get-ChildItem $env:TALOS_ALLEGATI | Select-Object FullName | ConvertTo-Json"', 'node json.mjs', 'type "%TALOS_ALLEGATI%\\manca.txt"']) {
    const { esiti } = await giro(b, { chiamate: [['shell', { comando }]], livelloAccesso: 'scrittura-progetto' });
    assert.doesNotMatch(esiti[0] ?? '', /pippo/iu, `${comando}: ${(esiti[0] ?? '').slice(0, 300)}`);
  }
});

test('CONFINE-c2 le grafie del percorso nell uscita: barre doppie di JSON, Git Bash /c/…, WSL /mnt/c/…, il profilo intero', () => {
  const vista = String.raw`C:\Users\pippo\AppData\Roaming\TALOS\sessioni\viste-allegati\chatA`;
  for (const testo of [String.raw`C:\\Users\\pippo\\AppData\\Roaming\\TALOS\\sessioni\\viste-allegati\\chatA/manca.txt`, '/c/Users/pippo/AppData/Roaming/TALOS/sessioni/viste-allegati/chatA',
    '/mnt/c/Users/pippo/AppData', String.raw`C:\Users\pippo\AppData\Roaming\TALOS\sessioni`, 'C:/Users/pippo/AppData/Roaming/TALOS/sess', String.raw`c:\users\PIPPO\appdata`]) {
    assert.doesNotMatch(nascondiLaVista(testo, vista, { conIlProfilo: true }), /pippo/iu, testo);
  }
  /* la vista intera, in ogni grafia, sempre; il profilo solo nei comandi che usano la vista (gli altri comandi restano come prima) */
  assert.equal(nascondiLaVista(String.raw`exit 0 ${vista}\nota.txt`, vista), String.raw`exit 0 $TALOS_ALLEGATI\nota.txt`, 'la vista intera resta $TALOS_ALLEGATI');
  assert.equal(nascondiLaVista(`{"v": "${vista.replace(/\\/gu, '\\\\')}"}`, vista), '{"v": "$TALOS_ALLEGATI"}', 'le barre doppie di JSON');
  assert.equal(nascondiLaVista('/c/Users/pippo/AppData/Roaming/TALOS/sessioni/viste-allegati/chatA/x', vista), '$TALOS_ALLEGATI/x', 'la forma di Git Bash');
  assert.equal(nascondiLaVista(String.raw`C:\Users\pippo\progetto`, vista), String.raw`C:\Users\pippo\progetto`, 'senza la vista nel comando un percorso del progetto non cambia');
  assert.equal(nascondiLaVista('C:\\progetti\\pippo.txt', vista, { conIlProfilo: true }), 'C:\\progetti\\pippo.txt', 'un pippo fuori dal profilo non si tocca');
  assert.equal(nascondiLaVista(String.raw`C:\Users\pippo2\x`, vista, { conIlProfilo: true }), String.raw`C:\Users\pippo2\x`, 'un altro utente col nome più lungo non si tocca');
});

test('CONFINE-c3 WSL: dirname e la cartella del profilo non portano il nome', { skip: !wslPresente && 'WSL assente' }, async (t) => {
  const b = banco(t);
  for (const comando of ['dirname "$TALOS_ALLEGATI"', 'echo "${TALOS_ALLEGATI:0:60}"']) {
    const { esiti } = await giro(b, { chiamate: [['shell', { comando }]], livelloAccesso: 'scrittura-progetto', dove: 'wsl2' });
    assert.doesNotMatch(esiti[0] ?? '', /pippo/iu, `${comando}: ${(esiti[0] ?? '').slice(0, 300)}`);
  }
});

/* ── punto 4: `leggi` rifà l impronta ── */
test('CONFINE-a1 `leggi $TALOS_ALLEGATI/nota.txt` e `leggi attachments/<id>/nota.txt` di un allegato manomesso: rifiuto, mai il contenuto cambiato', async (t) => {
  const b = banco(t);
  chmodSync(b.nota.percorso, 0o666);
  appendFileSync(b.nota.percorso, ' MANOMESSO');
  for (const percorso of ['$TALOS_ALLEGATI/nota.txt', b.nota.riferimento]) {
    const { esiti } = await giro(b, { chiamate: [['leggi', { percorso }]], livelloAccesso: 'scrittura-progetto' });
    assert.doesNotMatch(esiti[0] ?? '', /MANOMESSO/u, percorso);
    assert.match(esiti[0] ?? '', /no longer the file the person sent/u, percorso);
  }
  /* al contrario: un allegato intatto si legge */
  const b2 = banco(t);
  const { esiti } = await giro(b2, { chiamate: [['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }]], livelloAccesso: 'scrittura-progetto' });
  assert.match(esiti[0] ?? '', /contenuto della nota/u);
});

/* ── punto 5: i nomi ── */
test('CONFINE-b1 il taglio a 200 byte non spezza una coppia surrogata; U+202E e U+2028 escono dal nome', () => {
  const lungo = `${'a'.repeat(197)}😀😀.txt`;
  const pulito = nomeNellaVista(lungo);
  assert.ok(Buffer.byteLength(pulito, 'utf8') <= 200);
  assert.equal(Buffer.from(pulito, 'utf8').toString('utf8'), pulito, 'nessun mezzo carattere');
  assert.doesNotMatch(pulito, /[\uD800-\uDFFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u, 'nessuna metà di coppia');
  assert.equal(nomeNellaVista('fattura\u202Etxt.exe'), 'fatturatxt.exe');
  assert.equal(nomeNellaVista('riga\u2028due.txt'), 'rigadue.txt');
  assert.equal(nomeNellaVista('a\u2029b\u200Fc\u2066d.txt'), 'abcd.txt');
});
