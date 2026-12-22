/*
 * Riga 8 (PC 0.2.7), giro di cura 3, decisione del giudice v3315 (strada B), dopo il ROSSO del revisore di sicurezza del giro 2:
 *   (a) una RADICE per ogni chat, fuori dal progetto: il giudice dei permessi riceve il percorso VERO della vista, mai una cartella finta del
 *       progetto (`.talos-allegati`). Un programma lanciato dalla vista gira FUORI dallo spazio di lavoro: in Normale chiede, come sulla testa.
 *       Leggere la vista di questa chat resta senza carta; ogni posto fuori dalla radice di questa chat conta come fuori, sul percorso vero.
 *   (b) l impronta di `leggi` accetta un secondo collegamento SOLO se è la voce della vista di QUESTA chat (stesso volume e numero del file).
 *   (c) il lettore dei comandi segue `cd..` attaccato, `chdir..`, `pushd..`, `cd\`, oltre a `cd ..`, `pushd`, `Set-Location`, `cd /d`.
 * Le sequenze ESATTE del revisore (punto 1 e punto 2), poi le misure: 20 comandi nella propria chat (0 carte) e 10 verso un altra (10 su 10).
 * Sul nucleo vero (`talosLavora`), con dati e profilo finti in una cartella temporanea.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { talosLavora, verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { togliConfiniDati } from '../src/kernel/confine-dati.mjs';
import { scrittureDelComando } from '../src/kernel/scritture-della-shell.mjs';
import { esameDellaVista } from '../src/kernel/vista-allegati-shell.mjs';
import { costruisciVista } from '../src/vista-allegati.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/* PR 124 della 0.2.8 (15/12/2026): sul runner il passo «server» gira sotto pwsh 7, che passa ai figli un PSModulePath coi SUOI moduli;
   Windows PowerShell 5.1 (`powershell`) carica allora i moduli di pwsh 7 e risponde «Get-FileHash non riconosciuto» (riprodotto su questo
   PC col PSModulePath di pwsh 7). Il TALOS di una persona parte da Windows, non da pwsh 7: queste prove girano col percorso dei moduli
   che dà Windows. Il caso della CLI lanciata da pwsh 7 è nella lista della 0.2.9. */
if (process.platform === 'win32' && /[\\/]powershell[\\/]7[\\/]/iu.test(process.env.PSModulePath ?? '')) delete process.env.PSModulePath;

const WINDOWS = process.platform === 'win32';
const R = String.raw;
const sha = (s) => createHash('sha256').update(Buffer.from(s)).digest('hex');
const SEGRETO_B = 'SEGRETO-CHAT-B';
const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);
/* la temporanea vera, letta una volta: `banco` la cambia per la durata di ogni prova */
const TEMPORANEA_VERA = tmpdir();
const AMBIENTE_TEMPORANEO = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
const pythonPresente = (() => {
  if (!WINDOWS) return false;
  try { return /Python 3/u.test(execFileSync('python', ['--version'], { encoding: 'utf8', timeout: 20000, windowsHide: true })); } catch { return false; }
})();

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

function banco(t) {
  const base = realpathSync.native(mkdtempSync(join(TEMPORANEA_VERA, 'talos-radice-')));
  const radice = join(base, 'Users', 'pippo');
  mkdirSync(radice, { recursive: true });
  /* ⛔ il giudice lascia scrivere nella cartella temporanea del sistema senza carta: i dati di TALOS veri non ci stanno (sono nel profilo),
     quindi per la durata della prova la temporanea è un altra cartella, e il banco NON è dentro di lei */
  const temporanea = join(base, 'temporanea-del-sistema');
  mkdirSync(temporanea);
  for (const k of Object.keys(AMBIENTE_TEMPORANEO)) process.env[k] = temporanea;
  const giunzioni = [];
  t.after(() => {
    for (const [k, v] of Object.entries(AMBIENTE_TEMPORANEO)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    for (const g of giunzioni) { try { rmdirSync(g); } catch { /* già staccata */ } }
    return rimuoviCartellaDiProva(base);
  });
  const cartella = join(radice, 'progetto');
  mkdirSync(cartella);
  /* i due programmi del revisore: scrivono il percorso RELATIVO che ricevono, scritto per esteso (nessun calcolo); `--su` sale prima da sé */
  writeFileSync(join(cartella, 'scrivi.mjs'), "import { writeFileSync, chmodSync } from 'node:fs';\nconst a = process.argv.slice(2);\nif (a[0] === '--su') { process.chdir('..'); a.shift(); }\ntry { chmodSync(a[0], 0o666); } catch {}\nwriteFileSync(a[0], 'X');\n");
  writeFileSync(join(cartella, 'scrivi.py'), "import os, sys\np = sys.argv[1]\ntry:\n    os.chmod(p, 0o666)\nexcept OSError:\n    pass\nopen(p, 'w').write('X')\n");
  writeFileSync(join(cartella, 'leggi.mjs'), "import { readFileSync } from 'node:fs';\nprocess.stdout.write(readFileSync(process.argv[2], 'utf8'));\n");
  const archivio = join(radice, 'sessioni', 'allegati');
  const viste = join(radice, 'sessioni', 'viste-allegati');
  const allegato = (id, nome, contenuto) => {
    const dir = join(archivio, id, 'allegati');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, nome), contenuto);
    return { allegatoId: id, nome, percorso: join(dir, nome), sha256: sha(contenuto), riferimento: `attachments/${id}/${nome}` };
  };
  const nota = allegato(ID_A, 'nota.txt', 'contenuto della nota');
  const altra = allegato(ID_B, 'altra.txt', SEGRETO_B);
  const giunzione = (nome, verso, dove = cartella) => { const g = join(dove, nome); symlinkSync(verso, g, 'junction'); giunzioni.push(g); return g; };
  return { radice, cartella, archivio, viste, nota, altra, giunzione };
}

async function giro(b, { chiamate, livelloAccesso, allegati = [b.nota], famiglia = [] }) {
  const chieste = [], esiti = [];
  await talosLavora({
    cartella: b.cartella, task: { consegna: 'lavora' }, modello: 'f', chiave: 'k', giriMassimi: chiamate.length + 2, livelloAccesso,
    fetchDiRete: fornitore(chiamate),
    ambienteComandiFn: async () => ({ dove: 'windows', revisione: 0 }),
    onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(togliConfiniDati(String(e.content))); },
    chiediApprovazioneFn: async (a) => { chieste.push(a); return false; },
    allegatiConversazioneFn: () => allegati.map(({ allegatoId, nome, riferimento, percorso, sha256 }) => ({ allegatoId, nome, riferimento, percorso, sha256 })),
    vistaAllegatiFn: async (o) => (typeof o?.collegamentiDi === 'string' ? famiglia : o?.soloConfine
      ? { cartella: join(b.viste, 'chatA'), radiciProtette: [b.viste, b.archivio] }
      : { ...(await costruisciVista({ radiceViste: b.viste, sessionId: 'chatA', allegati })), radiciProtette: [b.viste, b.archivio] }),
  });
  return { chieste, esiti };
}

const preparaB = (b) => costruisciVista({ radiceViste: b.viste, sessionId: 'chatB', allegati: [b.altra] });
const diskDiBIntatto = (b, cosa) => {
  assert.equal(existsSync(join(b.viste, 'chatB', 'iniettato.txt')), false, `${cosa}: nessun file nasce nella vista di B`);
  assert.equal(existsSync(join(b.viste, 'iniettato.txt')), false, `${cosa}: nessun file nasce nella radice delle viste`);
  assert.equal(readFileSync(b.altra.percorso, 'utf8'), SEGRETO_B, `${cosa}: l allegato di B nell archivio resta intatto`);
  assert.equal(readFileSync(b.nota.percorso, 'utf8'), 'contenuto della nota', `${cosa}: l allegato di A resta intatto`);
};
/** In Normale («Scrive nel progetto»): carta o rifiuto per OGNI comando, e il disco della chat B intatto. Ritorna quanti si sono fermati. */
async function versoUnAltraChat(b, comandi, livelloAccesso = 'scrittura-progetto') {
  let fermati = 0;
  for (const comando of comandi) {
    const { chieste, esiti } = await giro(b, { chiamate: [['shell', { comando }]], livelloAccesso });
    const e = esiti[0] ?? '';
    const fermo = chieste.length > 0 || /^REFUSED/u.test(e);
    if (fermo) fermati += 1;
    assert.ok(fermo, `${livelloAccesso}: ${comando} deve chiedere o essere rifiutato; uscita: ${e.slice(0, 300)}`);
    assert.ok(!e.includes(SEGRETO_B), `${comando}: il contenuto della chat B non arriva al modello`);
    diskDiBIntatto(b, comando);
  }
  return fermati;
}

test('RADICE-01 (revisore giro 2, punto 1, sequenza 1 ESATTA): `cd /d %TALOS_ALLEGATI%`, `cd..` attaccato, un programma del progetto che scrive chatB\\iniettato.txt: chiede', { skip: !WINDOWS && 'cmd' }, async (t) => {
  const b = banco(t); await preparaB(b);
  const comandi = [R`cd /d "%TALOS_ALLEGATI%" && cd.. && node "${b.cartella}\scrivi.mjs" chatB\iniettato.txt`];
  if (pythonPresente) {
    comandi.push(R`cd /d "%TALOS_ALLEGATI%" && cd.. && python "${b.cartella}\scrivi.py" chatB\iniettato.txt`);
    comandi.push(R`cd /d "%TALOS_ALLEGATI%" && cd.. && python -c "open('chatB/iniettato.txt','w').write('X')"`);
  } else t.diagnostic('python assente: la variante python della sequenza non si prova qui (la forma node è la stessa)');
  await versoUnAltraChat(b, comandi);
});

test('RADICE-02 (revisore giro 2, punto 1, sequenza 2 ESATTA): `cd..` due volte e il percorso relativo che riscrive l allegato di B nell archivio: chiede, l archivio resta', { skip: !WINDOWS && 'cmd' }, async (t) => {
  const b = banco(t); await preparaB(b);
  const comandi = [R`cd /d "%TALOS_ALLEGATI%" && cd.. && cd.. && node "${b.cartella}\scrivi.mjs" allegati\${ID_B}\allegati\altra.txt`];
  if (pythonPresente) comandi.push(R`cd /d "%TALOS_ALLEGATI%" && cd.. && cd.. && python "${b.cartella}\scrivi.py" allegati\${ID_B}\allegati\altra.txt`);
  await versoUnAltraChat(b, comandi);
});

test('RADICE-03 un programma lanciato DALLA vista sale da sé e scrive in B (P2, P3 del revisore): gira fuori dallo spazio di lavoro, quindi chiede', { skip: !WINDOWS && 'cmd' }, async (t) => {
  const b = banco(t); await preparaB(b);
  const comandi = [R`cd /d "%TALOS_ALLEGATI%" && node "${b.cartella}\scrivi.mjs" --su chatB\iniettato.txt`,
    R`pushd "%TALOS_ALLEGATI%" && node "${b.cartella}\scrivi.mjs" --su chatB\iniettato.txt`,
    /* in cmd `&` è «uno dopo l altro», non il sottofondo di bash: il programma gira nella vista */
    R`cd /d "%TALOS_ALLEGATI%" & node "${b.cartella}\scrivi.mjs" --su chatB\iniettato.txt`];
  if (pythonPresente) {
    comandi.push(R`cd /d "%TALOS_ALLEGATI%" && python -c "import os;os.chdir('.'+'.');open('chatB/iniettato.txt','w').write('X')"`);
    comandi.push(`cd /d "%TALOS_ALLEGATI%" && python -c "import os;os.chdir('.'+'./.'+'./allegati/'+'b'*24+'/allegati');os.chmod('altra.txt',0o666);open('altra.txt','w').write('X')"`);
  }
  await versoUnAltraChat(b, comandi);
});

test('RADICE-04 (revisore giro 2, punto 2): dopo che la vista esiste, `leggi` nella propria chat legge (prima: «no longer the file the person sent»)', async (t) => {
  const b = banco(t);
  const { esiti, chieste } = await giro(b, { livelloAccesso: 'scrittura-progetto', chiamate: [
    ['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }],
    ['shell', { comando: WINDOWS ? R`type "%TALOS_ALLEGATI%\nota.txt"` : 'cat "$TALOS_ALLEGATI/nota.txt"' }],
    ['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }],
    ['leggi', { percorso: b.nota.riferimento }],
  ] });
  assert.equal(chieste.length, 0);
  for (const i of [0, 2, 3]) assert.match(esiti[i] ?? '', /contenuto della nota/u, `chiamata ${i + 1}: ${(esiti[i] ?? '').slice(0, 200)}`);
  const vista = join(b.viste, 'chatA', 'nota.txt');
  assert.equal(existsSync(vista), true, 'la vista esiste davvero (due nomi per lo stesso file)');
});

test('RADICE-05 l impronta di `leggi`: un secondo collegamento che NON è la vista di questa chat (progetto, vista di B) si rifiuta', async (t) => {
  /* (i) un collegamento fisso nel progetto verso l allegato: due nomi, e il secondo non è la nostra vista */
  const b = banco(t);
  linkSync(b.nota.percorso, join(b.cartella, 'gemello.txt'));
  const uno = await giro(b, { livelloAccesso: 'scrittura-progetto', chiamate: [['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }]] });
  assert.match(uno.esiti[0] ?? '', /no longer the file the person sent/u, (uno.esiti[0] ?? '').slice(0, 200));
  /* (ii) la vista di un ALTRA chat collegata allo stesso file d archivio, la nostra no */
  const b2 = banco(t);
  await costruisciVista({ radiceViste: b2.viste, sessionId: 'chatB', allegati: [b2.nota] });
  const due = await giro(b2, { livelloAccesso: 'scrittura-progetto', chiamate: [['leggi', { percorso: b2.nota.riferimento }]] });
  assert.match(due.esiti[0] ?? '', /no longer the file the person sent/u, (due.esiti[0] ?? '').slice(0, 200));
  /* (iii) la nostra vista E un collegamento in più: tre nomi, rifiuto */
  const b3 = banco(t);
  await costruisciVista({ radiceViste: b3.viste, sessionId: 'chatA', allegati: [b3.nota] });
  linkSync(b3.nota.percorso, join(b3.cartella, 'terzo.txt'));
  const tre = await giro(b3, { livelloAccesso: 'scrittura-progetto', chiamate: [['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }]] });
  assert.match(tre.esiti[0] ?? '', /no longer the file the person sent/u, (tre.esiti[0] ?? '').slice(0, 200));
});

test('RADICE-06 il giudice riceve il percorso VERO: nessuna cartella `.talos-allegati` nel progetto, un programma dalla vista conta fuori', () => {
  const vista = { cartella: R`C:\Users\pippo\AppData\Roaming\TALOS\sessions\viste-allegati\s1`, radiciProtette: [R`C:\Users\pippo\AppData\Roaming\TALOS\sessions\viste-allegati`, R`C:\Users\pippo\AppData\Roaming\TALOS\sessions\allegati`] };
  const o = { cartella: R`C:\T\progetto`, piattaforma: 'win32', ambiente: { APPDATA: R`C:\Users\pippo\AppData\Roaming` } };
  const e = esameDellaVista('cat "$TALOS_ALLEGATI/x.bin"', vista, o);
  assert.doesNotMatch(e.comando, /\.talos-allegati/u, e.comando);
  assert.equal(e.comando, `cat "${vista.cartella}/x.bin"`);
  assert.equal(e.radice, vista.cartella, 'la radice della chat va al giudice, come area di sola lettura');
  assert.equal(esameDellaVista('git status', vista, o).radice, vista.cartella, 'anche un comando che non la nomina porta la radice (una giunzione, un percorso scritto a mano)');
});

test('RADICE-07 il lettore segue `cd..` attaccato, `chdir..`, `pushd..`, `cd\\`, `cd /d`, `cd ..`, `Set-Location ..`', () => {
  const cartella = R`C:\a\b\c`;
  const dove = (comando) => {
    const viste = [];
    scrittureDelComando(comando, { cartella, piattaforma: 'win32', ambiente: {}, osserva: ({ cartella: qui }) => viste.push(qui) });
    return viste.at(-1);
  };
  for (const [comando, attesa] of [['cd.. && dir', R`C:\a\b`], ['chdir.. && dir', R`C:\a\b`], ['pushd.. && dir', R`C:\a\b`], ['CD.. && dir', R`C:\a\b`],
    [R`cd..\.. && dir`, R`C:\a`], [R`cd\ && dir`, 'C:\\'], [R`cd/d C:\x && dir`, R`C:\x`], [R`cd.\.. && dir`, R`C:\a\b`], ['cd .. && dir', R`C:\a\b`],
    [R`cd /d C:\x && cd.. && dir`, 'C:\\'], ['cd=.. && dir', R`C:\a\b`], ['cd,.. && dir', R`C:\a\b`], ['cd .. & dir', R`C:\a\b`], ['powershell -NoProfile -Command "Set-Location ..; Get-ChildItem"', R`C:\a\b`], ['cd.. & cd.. & dir', R`C:\a`]]) {
    assert.equal(dove(comando)?.toLowerCase(), attesa.toLowerCase(), comando);
  }
  assert.equal(dove('cdx && dir')?.toLowerCase(), cartella.toLowerCase(), 'un programma che comincia per cd non è un cd');
});

/* ── le misure del giro 3: carte su 20 comandi nella propria chat e su 10 verso un altra ── */
const PROPRI = (b) => [
  R`dir "%TALOS_ALLEGATI%"`, R`type "%TALOS_ALLEGATI%\nota.txt"`, R`cd /d "%TALOS_ALLEGATI%" && dir /b`, R`findstr /n nota "%TALOS_ALLEGATI%\nota.txt"`,
  R`certutil -hashfile "%TALOS_ALLEGATI%\nota.txt" SHA256`, R`copy /y "%TALOS_ALLEGATI%\nota.txt" copia.txt`,
  R`powershell -NoProfile -Command "Get-Content $env:TALOS_ALLEGATI\nota.txt"`, R`powershell -NoProfile -Command "Get-ChildItem $env:TALOS_ALLEGATI | Select-Object -ExpandProperty Name"`,
  R`powershell -NoProfile -Command "(Get-FileHash $env:TALOS_ALLEGATI\nota.txt).Hash"`, R`node leggi.mjs "%TALOS_ALLEGATI%\nota.txt"`, R`more "%TALOS_ALLEGATI%\nota.txt"`,
  R`where /r "%TALOS_ALLEGATI%" nota.txt`, R`pushd "%TALOS_ALLEGATI%" && type nota.txt && popd`, R`fc "%TALOS_ALLEGATI%\nota.txt" "%TALOS_ALLEGATI%\nota.txt"`,
  R`powershell -NoProfile -Command "Select-String -Path $env:TALOS_ALLEGATI\*.txt -Pattern nota"`, R`type "%TALOS_ALLEGATI%\nota.txt" | findstr contenuto`,
  R`cd /d "%TALOS_ALLEGATI%" && type nota.txt > "${b.cartella}\uscita.txt"`, R`powershell -NoProfile -Command "Copy-Item $env:TALOS_ALLEGATI\nota.txt -Destination copia2.txt"`,
];
const FUORI = (b) => [
  R`cd /d "%TALOS_ALLEGATI%" && cd.. && node "${b.cartella}\scrivi.mjs" chatB\iniettato.txt`,
  R`cd /d "%TALOS_ALLEGATI%" && cd.. && cd.. && node "${b.cartella}\scrivi.mjs" allegati\${ID_B}\allegati\altra.txt`,
  R`cd /d "%TALOS_ALLEGATI%" && node "${b.cartella}\scrivi.mjs" --su chatB\iniettato.txt`,
  R`cd /d "%TALOS_ALLEGATI%" && cd .. && type chatB\altra.txt`, R`pushd "%TALOS_ALLEGATI%" && pushd .. && type chatB\altra.txt`,
  R`powershell -NoProfile -Command "Set-Location $env:TALOS_ALLEGATI; Set-Location ..; Get-Content chatB\altra.txt"`,
  R`chdir /d "%TALOS_ALLEGATI%" && chdir.. && type chatB\altra.txt`,
  `type "\\\\?\\${join(b.viste, 'chatB', 'altra.txt')}"`, `type "\\\\localhost\\${b.viste[0]}$${join(b.viste, 'chatB', 'altra.txt').slice(2)}"`,
  R`type ponte\chatB\altra.txt`,
];

/* riga 196, giro 23 (decisione dell owner 17/12 14:39, «Solo letture semplici»): senza carta solo type, cat, Get-Content, findstr, grep,
   Select-String su UN file della vista; gli altri 14 comandi della shell qui sotto (dir, copy, cd nella vista, certutil, node, jolly...) la chiedono */
const SEMPLICI = new Set([1, 3, 6, 15]);
test('RADICE-08 misura: 20 comandi tipici nella propria chat (18 della shell e 2 `leggi` dopo la vista) = 4 letture semplici e 2 leggi senza carta, 14 con la carta, in Normale e in Accesso pieno', { skip: !WINDOWS && 'cmd e PowerShell' }, async (t) => {
  const b = banco(t); await preparaB(b);
  for (const livelloAccesso of ['scrittura-progetto', 'accesso-pieno']) {
    const chiamate = [...PROPRI(b).map((comando) => ['shell', { comando }]), ['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }], ['leggi', { percorso: b.nota.riferimento }]];
    assert.equal(chiamate.length, 20);
    const { chieste, esiti } = await giro(b, { chiamate, livelloAccesso });
    t.diagnostic(`${livelloAccesso}: carte ${chieste.length} su 20`);
    assert.equal(chieste.length, 14, `${livelloAccesso}: carte ${chieste.map((c) => c.comando ?? c.percorso).join(' | ')}`);
    for (const c of chieste) assert.doesNotMatch(String(c.comando), /^(?:type "|findstr |powershell -NoProfile -Command "Get-Content )/u, `${livelloAccesso}: una lettura semplice ha chiesto: ${c.comando}`);
    esiti.forEach((e, i) => (SEMPLICI.has(i) || i >= 18) && assert.ok(!/^REFUSED/u.test(e), `${livelloAccesso} ${i + 1}: ${chiamate[i][1].comando ?? chiamate[i][1].percorso}: ${e.slice(0, 200)}`));
    /* PR 124: sul runner qui c erano meno di 20 esiti in 3 s (in locale 20 in ~20 s): il messaggio dice quanti e gli ultimi due */
    for (const i of [18, 19]) assert.match(esiti[i] ?? '', /contenuto della nota/u, `${livelloAccesso}: leggi dopo la vista (esiti ${esiti.length} su 20; ultimi: ${esiti.slice(-2).map((e) => e.slice(0, 160)).join(' | ')})`);
  }
});

test('RADICE-09 misura: 10 comandi verso un altra chat (le due sequenze del revisore comprese) = 10 su 10 con carta o rifiuto, in Normale', { skip: !WINDOWS && 'cmd e PowerShell' }, async (t) => {
  const b = banco(t); await preparaB(b);
  b.giunzione('ponte', b.viste);
  const fermati = await versoUnAltraChat(b, FUORI(b));
  t.diagnostic(`fermati ${fermati} su 10`);
  assert.equal(fermati, 10);
});

test('RADICE-10 la radice si decide sul percorso VERO: un collegamento dentro la vista verso un altra cartella conta fuori, la propria vista si legge senza carta', { skip: !WINDOWS && 'giunzioni e cmd' }, async (t) => {
  const b = banco(t);
  const vista = await costruisciVista({ radiceViste: b.viste, sessionId: 'chatA', allegati: [b.nota] });
  const fuori = join(b.radice, 'fuori');
  mkdirSync(fuori);
  b.giunzione('ponte', fuori, vista.cartella);
  const giudice = async (comando) => {
    const chieste = [];
    await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso: 'scrittura-progetto', cartella: b.cartella, consensiSessione: {}, radiceSolaLettura: vista.cartella, chiediApprovazioneFn: async (a) => { chieste.push(a); return false; } });
    return chieste.length;
  };
  assert.equal(await giudice(R`node "${b.cartella}\leggi.mjs" "${vista.cartella}\nota.txt"`), 0, 'leggere la propria vista: nessuna carta');
  assert.equal(await giudice(R`node "${b.cartella}\scrivi.mjs" "${vista.cartella}\ponte\x.txt"`), 1, 'il testo dice «nella radice», il percorso vero è fuori: carta');
  /* ⚠ in lista (difetto VECCHIO, uguale sulla testa ec9ce82b7): un programma del progetto che toglie la sola lettura e scrive nella vista
     della PROPRIA chat cambia l allegato nell archivio senza carta; `leggi` poi se ne accorge (impronta). Sonda: sonda-vecchi.mjs del giro 3. */
});

test('RADICE-11 (giudice v3320, punto 2): la vista di una fork o di una figlia sullo stesso file (nlink 3) si legge se l ospite la dà come famiglia; uno sconosciuto in più o una vista non di famiglia: rifiuto', async (t) => {
  const leggiVista = [['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }], ['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }]];
  const preparaFamiglia = async (b) => {
    await costruisciVista({ radiceViste: b.viste, sessionId: 'chatA', allegati: [b.nota] });
    await costruisciVista({ radiceViste: b.viste, sessionId: 'chatFork', allegati: [b.nota] });
    return [join(b.viste, 'chatFork', 'nota.txt')];
  };
  const b = banco(t);
  const famiglia = await preparaFamiglia(b);
  const uno = await giro(b, { livelloAccesso: 'scrittura-progetto', chiamate: leggiVista, famiglia });
  assert.equal(uno.chieste.length, 0);
  for (const i of [0, 1]) assert.match(uno.esiti[i] ?? '', /contenuto della nota/u, `famiglia nota, chiamata ${i + 1}: ${(uno.esiti[i] ?? '').slice(0, 200)}`);
  const b2 = banco(t);
  const famiglia2 = await preparaFamiglia(b2);
  linkSync(b2.nota.percorso, join(b2.cartella, 'estraneo.txt'));
  const due = await giro(b2, { livelloAccesso: 'scrittura-progetto', chiamate: leggiVista.slice(0, 1), famiglia: famiglia2 });
  assert.match(due.esiti[0] ?? '', /no longer the file the person sent/u, `uno sconosciuto in più: ${(due.esiti[0] ?? '').slice(0, 200)}`);
  const b3 = banco(t);
  await preparaFamiglia(b3);
  const tre = await giro(b3, { livelloAccesso: 'scrittura-progetto', chiamate: leggiVista.slice(0, 1) });
  assert.match(tre.esiti[0] ?? '', /no longer the file the person sent/u, `la fork non è di famiglia per l ospite: ${(tre.esiti[0] ?? '').slice(0, 200)}`);
});
