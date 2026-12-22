/*
 * Riga 8 del registro (PC 0.2.7), forma degli allegati grandi punti 4-5, condizioni c, d, e del giudice (v3214), sul nucleo vero:
 * - lettura della vista `$TALOS_ALLEGATI` SENZA carta in Normale; scrivere, cancellare, spostare, togliere la sola lettura: rifiuto;
 * - c) il percorso vero della vista (col nome utente) non arriva al modello: nell uscita diventa `$TALOS_ALLEGATI`;
 * - d) dalla chat A la vista della chat B e l archivio vero si rifiutano;
 * - e) `delega_sottotask` senza `allegati` è quella di prima, byte per byte; con `allegati` la figlia riceve solo quelli; un nome ignoto ferma.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { talosLavora, ATTREZZI_ESTESI_OPENAI } from '../src/kernel/talosHarness.mjs';
import { togliConfiniDati } from '../src/kernel/confine-dati.mjs';
import { costruisciVista } from '../src/vista-allegati.mjs';
import { comandoConLaVistaInWsl, esameDellaVista, nascondiLaVista, MOTIVO_VISTA_SOLA_LETTURA, MOTIVO_ALTRA_VISTA } from '../src/kernel/vista-allegati-shell.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const sha = (s) => createHash('sha256').update(Buffer.from(s)).digest('hex');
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
  /* la radice finta fa le veci del profilo: `Users\pippo` nel percorso, come `C:\Users\<nome>` (decisione 72) */
  const radice = join(realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-vista-nucleo-'))), 'Users', 'pippo');
  mkdirSync(radice, { recursive: true });
  t.after(() => rimuoviCartellaDiProva(join(radice, '..', '..')));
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
  const dati = allegato('d'.repeat(24), 'dati.bin', 'binario');
  const altra = allegato('b'.repeat(24), 'altra.txt', 'file della chat B');
  return { radice, cartella, archivio, viste, nota, dati, altra };
}

const vistaFn = (b, sessionId, allegati) => async () => {
  const v = await costruisciVista({ radiceViste: b.viste, sessionId, allegati });
  return { ...v, radiciProtette: [b.viste, b.archivio] };
};

async function giro(b, { chiamate, livelloAccesso = 'scrittura-progetto', allegati = [b.nota, b.dati], conVista = true, onDelega, chiedi = async () => false }) {
  const chieste = [], esiti = [];
  await talosLavora({
    cartella: b.cartella, task: { consegna: 'lavora' }, modello: 'f', chiave: 'k', giriMassimi: chiamate.length + 2, livelloAccesso,
    fetchDiRete: fornitore(chiamate),
    onGiro: (e) => { if (e.tipo === 'tool-esito') esiti.push(togliConfiniDati(String(e.content))); },
    chiediApprovazioneFn: async (a) => { chieste.push(a); return chiedi(a); },
    allegatiConversazioneFn: () => allegati.map(({ allegatoId, nome, riferimento, percorso }) => ({ allegatoId, nome, riferimento, percorso })),
    ...(conVista ? { vistaAllegatiFn: vistaFn(b, 'chatA', allegati) } : {}),
    ...(onDelega ? { onDelega } : {}),
  });
  return { chieste, esiti };
}

const scriptDiProva = (b) => {
  /* script che SOLO leggono, nel progetto: girano uguali in Windows e in WSL (il nucleo sceglie dove, come per ogni comando) */
  writeFileSync(join(b.cartella, 'leggi.mjs'), "import { readFileSync } from 'node:fs'; console.log(readFileSync(process.argv[2], 'utf8'));\n");
  writeFileSync(join(b.cartella, 'elenca.mjs'), "import { readdirSync } from 'node:fs'; console.log(readdirSync(process.argv[2]).join(' '));\n");
  writeFileSync(join(b.cartella, 'variabile.mjs'), "console.log('vista=' + process.env.TALOS_ALLEGATI);\n");
};

test('NUCLEO-VISTA-01: in Normale si legge la vista senza carta (nelle tre grafie della variabile); l uscita dice $TALOS_ALLEGATI, mai il percorso col nome utente', async (t) => {
  const b = banco(t);
  scriptDiProva(b);
  const { chieste, esiti } = await giro(b, { chiamate: [
    ['shell', { comando: 'node leggi.mjs "%TALOS_ALLEGATI%\\nota.txt"' }],
    ['shell', { comando: 'node leggi.mjs "$TALOS_ALLEGATI/nota.txt"' }],
    ['shell', { comando: 'node variabile.mjs' }],
    ['shell', { comando: 'node elenca.mjs "${TALOS_ALLEGATI}"' }],
  ], chiedi: async () => true });
  /* decisione dell owner 17/12 14:39 («solo letture semplici»): uno script del progetto che nomina la vista chiede la carta (qui accettata) */
  assert.equal(chieste.length, 3, 'una carta per ogni script che nomina la vista; node variabile.mjs non la nomina');
  assert.match(esiti[0], /contenuto della nota/u);
  assert.match(esiti[1], /contenuto della nota/u);
  assert.match(esiti[2], /vista=\$TALOS_ALLEGATI/u, 'la variabile c è, e nell uscita si legge col suo nome');
  assert.match(esiti[3], /nota\.txt/u);
  for (const e of esiti) {
    assert.ok(!e.toLowerCase().includes(b.viste.toLowerCase()), `condizione c: niente percorso vero nell uscita: ${e.slice(0, 200)}`);
    assert.ok(!/Users[\\/]pippo/iu.test(e), 'niente nome utente');
  }
});

test('NUCLEO-VISTA-02: al contrario — cancellare, scrivere, spostare, togliere la sola lettura nella vista: rifiuto, e il file resta', async (t) => {
  const b = banco(t);
  const comandi = ['del "%TALOS_ALLEGATI%\\nota.txt"', 'rm "$TALOS_ALLEGATI/nota.txt"', 'echo x > "%TALOS_ALLEGATI%\\nota.txt"',
    'move "%TALOS_ALLEGATI%\\nota.txt" fuori.txt', 'attrib -r "%TALOS_ALLEGATI%\\nota.txt"', 'cd /d "%TALOS_ALLEGATI%" && del nota.txt'];
  const { esiti, chieste } = await giro(b, { livelloAccesso: 'accesso-pieno', chiamate: comandi.map((c) => ['shell', { comando: c }]) });
  assert.equal(chieste.length, 0);
  esiti.forEach((e, i) => assert.ok(e.startsWith(MOTIVO_VISTA_SOLA_LETTURA.slice(0, 40)), `${comandi[i]} → ${e.slice(0, 120)}`));
  assert.equal(readFileSync(b.nota.percorso, 'utf8'), 'contenuto della nota');
});

test('NUCLEO-VISTA-d: dalla chat A la vista della chat B, l archivio vero e la salita da $TALOS_ALLEGATI si rifiutano', async (t) => {
  const b = banco(t);
  await costruisciVista({ radiceViste: b.viste, sessionId: 'chatB', allegati: [b.altra] });
  const comandi = [`type "${join(b.viste, 'chatB', 'altra.txt')}"`, `type "${b.altra.percorso}"`, 'type "%TALOS_ALLEGATI%\\..\\chatB\\altra.txt"',
    `type "${join(b.viste, 'chatB', 'altra.txt').replace(/\\/gu, '/')}"`, `dir "${b.viste}"`];
  const { esiti, chieste } = await giro(b, { livelloAccesso: 'accesso-pieno', chiamate: comandi.map((c) => ['shell', { comando: c }]) });
  assert.equal(chieste.length, 0);
  esiti.forEach((e, i) => {
    assert.ok(e.startsWith(MOTIVO_ALTRA_VISTA.slice(0, 40)), `${comandi[i]} → ${e.slice(0, 120)}`);
    assert.doesNotMatch(e, /file della chat B/u);
  });
});

test('NUCLEO-VISTA-03: `leggi` con $TALOS_ALLEGATI/nome legge senza carta; `scrivi` lì è il rifiuto dell allegato', async (t) => {
  const b = banco(t);
  const { esiti, chieste } = await giro(b, { livelloAccesso: 'su-richiesta', chiamate: [['leggi', { percorso: '$TALOS_ALLEGATI/nota.txt' }], ['scrivi', { percorso: '$TALOS_ALLEGATI/nota.txt', contenuto: 'x' }]] });
  assert.equal(chieste.length, 0);
  assert.match(esiti[0], /contenuto della nota/u);
  assert.match(esiti[1], /REFUSED\. An attached file cannot be changed/u);
});

test('NUCLEO-VISTA-a: un allegato cambiato dopo il caricamento esce dalla vista e il modello lo sa', async (t) => {
  const b = banco(t);
  writeFileSync(b.dati.percorso, 'manomesso');
  scriptDiProva(b);
  const { esiti } = await giro(b, { chiamate: [['shell', { comando: 'node elenca.mjs "$TALOS_ALLEGATI"' }]], chiedi: async () => true });
  assert.match(esiti[0], /WARNING: attached file changed after upload.*dati\.bin/u);
  assert.match(esiti[0], /nota\.txt/u);
  assert.doesNotMatch(esiti[0].split('WARNING')[0], /dati\.bin/u, 'il file cambiato non è nella vista');
});

test('NUCLEO-VISTA-e1: delega_sottotask senza `allegati` chiama l ospite con gli stessi argomenti di prima, con o senza la vista', async (t) => {
  const b = banco(t);
  const visti = [];
  const onDelega = async (...arg) => { visti.push(JSON.stringify(arg)); return { esito: 'avviato', riassunto: 'ok' }; };
  const chiamata = ['delega_sottotask', { task: 'conta le righe', modalita: 'lettura' }];
  await giro(b, { livelloAccesso: 'accesso-pieno', chiamate: [chiamata], onDelega, conVista: false });
  await giro(b, { livelloAccesso: 'accesso-pieno', chiamate: [chiamata], onDelega, conVista: true });
  assert.equal(visti.length, 2);
  assert.equal(visti[0], visti[1], 'byte per byte');
  assert.ok(!/"allegati":/u.test(visti[0]), visti[0]);
  const schema = ATTREZZI_ESTESI_OPENAI.find((a) => a.function.name === 'delega_sottotask').function.parameters;
  assert.deepEqual(schema.required, ['task'], 'il campo è facoltativo');
  assert.equal(schema.properties.allegati.maxItems, 10);
});

test('NUCLEO-VISTA-e2: con `allegati` la figlia riceve solo quelli scelti; un nome ignoto o più di 10 fermano PRIMA di lanciare', async (t) => {
  const b = banco(t);
  const visti = [];
  const onDelega = async (_task, _cartella, opzioni) => { visti.push(opzioni); return { esito: 'avviato', riassunto: 'ok' }; };
  const { esiti } = await giro(b, { livelloAccesso: 'accesso-pieno', onDelega, chiamate: [
    ['delega_sottotask', { task: 'leggi', allegati: ['nota.txt'] }],
    ['delega_sottotask', { task: 'leggi', allegati: ['inesistente.txt'] }],
    ['delega_sottotask', { task: 'leggi', allegati: Array.from({ length: 11 }, () => 'nota.txt') }],
  ] });
  assert.equal(visti.length, 1);
  assert.deepEqual(visti[0].allegati, [{ allegatoId: b.nota.allegatoId, nome: 'nota.txt' }]);
  assert.match(esiti[1], /INVALID\. "inesistente\.txt" is not an attached file of this chat \(attached: nota\.txt, dati\.bin\)/u);
  assert.match(esiti[2], /at most 10/u);
});

test('VISTA-SHELL-01: le funzioni pure — scritture e attributi rifiutati, letture al giudice col percorso vero e la radice della chat, uscita ripulita', () => {
  const vista = { cartella: 'C:\\Users\\pippo\\AppData\\Roaming\\TALOS\\sessions\\viste-allegati\\s1', radiciProtette: ['C:\\Users\\pippo\\AppData\\Roaming\\TALOS\\sessions\\viste-allegati', 'C:\\Users\\pippo\\AppData\\Roaming\\TALOS\\sessions\\allegati'] };
  const o = { cartella: 'C:\\T\\progetto', piattaforma: 'win32', ambiente: { APPDATA: 'C:\\Users\\pippo\\AppData\\Roaming' } };
  /* giro 3 (giudice v3315, strada B): il giudice riceve il percorso vero e la radice della chat, mai una cartella finta del progetto */
  assert.equal(esameDellaVista('cat "$TALOS_ALLEGATI/x.bin"', vista, o).comando, `cat "${vista.cartella}/x.bin"`);
  assert.equal(esameDellaVista('cat "$TALOS_ALLEGATI/x.bin"', vista, o).radice, vista.cartella);
  assert.equal(esameDellaVista('sha256sum "$TALOS_ALLEGATI/x.bin"', vista, o).rifiuto, undefined);
  assert.equal(esameDellaVista('copy "%TALOS_ALLEGATI%\\a.txt" .\\a.txt', vista, o).rifiuto, undefined, 'copiare fuori verso il progetto si può');
  assert.equal(esameDellaVista('git status', vista, o).comando, 'git status', 'un comando che non la nomina resta com era');
  assert.equal(esameDellaVista('icacls "%TALOS_ALLEGATI%\\a.txt" /grant x:F', vista, o).rifiuto, MOTIVO_VISTA_SOLA_LETTURA);
  assert.equal(esameDellaVista('type "%APPDATA%\\TALOS\\sessions\\allegati\\x\\allegati\\a.txt"', vista, o).rifiuto, MOTIVO_ALTRA_VISTA, 'anche scritta con %APPDATA%');
  assert.equal(esameDellaVista('cat "$TALOS_ALLEGATI/../s2/b.txt"', vista, o).rifiuto, MOTIVO_ALTRA_VISTA);
  assert.equal(esameDellaVista('cat /mnt/c/Users/pippo/AppData/Roaming/TALOS/sessions/viste-allegati/s2/b.txt', vista, o).rifiuto, MOTIVO_ALTRA_VISTA, 'anche nella grafia di WSL');
  assert.equal(nascondiLaVista('in C:\\Users\\pippo\\AppData\\Roaming\\TALOS\\sessions\\viste-allegati\\s1\\a.txt e c:/users/PIPPO/appdata/roaming/talos/sessions/viste-allegati/s1/b', vista.cartella),
    'in $TALOS_ALLEGATI\\a.txt e $TALOS_ALLEGATI/b');
  assert.equal(esameDellaVista('cat x', null, o).comando, 'cat x', 'senza vista niente cambia');
  assert.equal(comandoConLaVistaInWsl(`cat "${vista.cartella}\\sotto\\a b.txt" ${vista.cartella}\\c.txt`, vista.cartella),
    "export TALOS_ALLEGATI='/mnt/c/Users/pippo/AppData/Roaming/TALOS/sessions/viste-allegati/s1'\ncat \"/mnt/c/Users/pippo/AppData/Roaming/TALOS/sessions/viste-allegati/s1/sotto/a b.txt\" /mnt/c/Users/pippo/AppData/Roaming/TALOS/sessions/viste-allegati/s1/c.txt");
  assert.equal(comandoConLaVistaInWsl('ls', undefined), 'ls', 'senza vista il comando di WSL è quello di prima');
});
