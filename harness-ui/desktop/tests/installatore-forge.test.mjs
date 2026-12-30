import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { root } from './support.mjs';

/*
 * Riga 13 dell'owner (bozzetto Forge approvato il 19/12/2026, schermata «Installatore classico (Forge)»): l'installatore NSIS
 * di oggi nei colori Forge. Solo grafica: questa prova guarda i colori della configurazione, il seme da cui vengono e le
 * immagini generate. Il comportamento (installa, aggiorna, disinstalla) lo guardano disinstallazione.test.mjs e installer.spec.mjs.
 */
const nsh = readFileSync(join(root, 'assets', 'installer.nsh'), 'utf8');
const generatore = readFileSync(join(root, 'scripts', 'genera-immagini-installer.mjs'), 'utf8');
const temi = readFileSync(join(root, '..', 'frontend', 'src', 'styles', 'temi.css'), 'utf8');
const pacchetto = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const definito = (nome) => {
  const m = nsh.match(new RegExp(`^!define ${nome} "([^"]*)"`, 'mu'));
  assert.ok(m, `${nome} assente da installer.nsh`);
  return m[1];
};
const seme = (nome) => {
  const riga = temi.split('\n').find((r) => r.startsWith(':root[data-talos-theme="forge"]'));
  assert.ok(riga, 'seme Forge assente da temi.css');
  const m = riga.match(new RegExp(`--talos-seme-${nome}:#([0-9a-f]{6})`, 'u'));
  assert.ok(m, `--talos-seme-${nome} assente dal seme Forge`);
  return m[1].toUpperCase();
};
const costante = (nome) => {
  const m = generatore.match(new RegExp(`^const ${nome} = '#([0-9a-f]{6})';`, 'mu'));
  assert.ok(m, `${nome} assente dal generatore`);
  return m[1].toUpperCase();
};

/** Legge una BMP a 24 bit (BITMAPINFOHEADER, righe dal basso): misure e conteggio dei colori. */
function leggiBmp(file) {
  const b = readFileSync(join(root, 'assets', file));
  const larghezza = b.readInt32LE(18);
  const altezza = b.readInt32LE(22);
  const inizio = b.readUInt32LE(10);
  const riga = Math.ceil((larghezza * 3) / 4) * 4;
  const colori = new Map();
  for (let y = 0; y < altezza; y += 1) {
    for (let x = 0; x < larghezza; x += 1) {
      const s = inizio + y * riga + x * 3;
      const k = [b[s + 2], b[s + 1], b[s]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
      colori.set(k, (colori.get(k) ?? 0) + 1);
    }
  }
  const angolo = [b[inizio + 2], b[inizio + 1], b[inizio]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  return {
    firma: b.subarray(0, 2).toString('ascii'), bit: b.readUInt16LE(28), compressione: b.readUInt32LE(30),
    larghezza, altezza, lunghezza: b.length, attesa: inizio + riga * altezza, colori, angolo,
  };
}

test('NSIS-FORGE-01 — i colori NSIS sono quelli del seme Forge di temi.css', () => {
  const fondo = seme('fondo');
  const accento = seme('accento');
  assert.equal(fondo, '080B11');
  assert.equal(accento, 'C98B32');
  assert.equal(definito('MUI_BGCOLOR'), fondo);
  assert.equal(definito('MUI_TEXTCOLOR'), 'F3F1EC', 'il testo del bozzetto approvato (.nsis .dx)');
  assert.equal(definito('MUI_INSTFILESPAGE_COLORS'), `${accento} ${fondo}`);
  assert.equal(definito('MUI_INSTFILESPAGE_PROGRESSBAR'), 'colored', 'senza «colored» la barra ignora i colori');
  assert.equal(definito('MUI_LICENSEPAGE_BGCOLOR'), fondo, 'anche il riquadro della licenza nel corpo Forge');
  assert.doesNotMatch(nsh, /1E1F22|C08B3C/iu, 'nessun colore Calm rimasto in installer.nsh');
});

test('NSIS-FORGE-02 — il generatore delle immagini usa gli stessi colori dell’installer', () => {
  assert.equal(costante('FONDO'), definito('MUI_BGCOLOR'));
  assert.equal(costante('ACCENTO'), seme('accento'));
  assert.equal(costante('TESTO'), definito('MUI_TEXTCOLOR'));
  assert.equal(costante('SMORZATO'), 'A4A8AD', 'il tenue Forge: color-mix(#edf2f7 68%, #080b11), temi.css:118');
});

test('NSIS-FORGE-03 — le BMP sono rigenerate: 24 bit, misure di Modern UI 2, fondo Forge e marchio nell’accento', () => {
  for (const [file, larghezza, altezza] of [['installerSidebar.bmp', 164, 314], ['installerHeader.bmp', 150, 57]]) {
    const bmp = leggiBmp(file);
    assert.equal(bmp.firma, 'BM', file);
    assert.equal(bmp.bit, 24, `${file}: 24 bit`);
    assert.equal(bmp.compressione, 0, `${file}: BI_RGB, non compressa`);
    assert.deepEqual([bmp.larghezza, bmp.altezza], [larghezza, altezza], file);
    assert.equal(bmp.lunghezza, bmp.attesa, `${file}: lunghezza coerente con l’intestazione`);
    assert.equal(bmp.angolo, '080B11', `${file}: il fondo è quello della pagina NSIS`);
    assert.ok(bmp.colori.get('080B11') > (larghezza * altezza) / 2, `${file}: fondo Forge dominante`);
    assert.equal(bmp.colori.get('1E1F22') ?? 0, 0, `${file}: nessun pixel del fondo Calm`);
  }
  const lato = leggiBmp('installerSidebar.bmp');
  assert.ok((lato.colori.get('C98B32') ?? 0) > 0, 'il marchio nell’accento Forge');
  assert.ok((lato.colori.get('F3F1EC') ?? 0) > 0, 'la scritta TALOS nel testo del bozzetto');
});

test('NSIS-FORGE-04 — le quattro immagini di Modern UI 2 sono tutte Forge (installazione e disinstallazione)', () => {
  const nsis = pacchetto.build.nsis;
  assert.equal(nsis.installerHeader, 'assets/installerHeader.bmp');
  assert.equal(nsis.installerSidebar, 'assets/installerSidebar.bmp');
  assert.equal(nsis.uninstallerSidebar, nsis.installerSidebar, 'il benvenuto della disinstallazione è la stessa immagine Forge');
  // l'intestazione della disinstallazione: MUI_HEADERIMAGE_UNBITMAP ricade su MUI_HEADERIMAGE_BITMAP (Modern UI 2)
  assert.doesNotMatch(nsh, /MUI_HEADERIMAGE_UNBITMAP|MUI_UNWELCOMEFINISHPAGE_BITMAP/u, 'nessuna immagine di disinstallazione a parte');
});

// Giro 4 Forge (19/12/2026): i cinque difetti trovati nelle foto della Windows Sandbox del giro 3.
const lingua = (nome, lang) => {
  const m = nsh.match(new RegExp(`^\\s*LangString ${nome} \\$\\{LANG_${lang}\\} "(.*)"\\s*$`, 'mu'));
  assert.ok(m, `${nome} ${lang} assente`);
  return m[1];
};
const corpo = (nome) => {
  const inizio = nsh.indexOf(`!macro ${nome}\n`);
  assert.ok(inizio > -1, `macro ${nome} assente`);
  return nsh.slice(inizio, nsh.indexOf('!macroend', inizio));
};

test('NSIS-FORGE-05 — il benvenuto della disinstallazione dice «Questo programma» con la nostra frase, senza toccare NSIS', () => {
  const it = lingua('TalosDisBenvenutoTesto', 'ITALIAN');
  assert.match(it, /^Questo programma /u);
  assert.doesNotMatch(it, /Questa programma/u);
  assert.match(lingua('TalosDisBenvenutoTesto', 'ENGLISH'), /^This program /u);
  const un = corpo('customUnWelcomePage');
  const testo = un.indexOf('!define MUI_WELCOMEPAGE_TEXT "$(TalosDisBenvenutoTesto)"');
  assert.ok(testo > -1 && testo < un.indexOf('!insertmacro MUI_UNPAGE_WELCOME'), 'la frase va definita prima della pagina');
});

test('NSIS-FORGE-06 — la pagina dei dati: scura, «Tieni» di serie, ed eliminare dice che cosa si perde', () => {
  const un = corpo('customUnWelcomePage');
  assert.match(un, /nsDialogs::Create 1018[\s\S]*?\$\{NSD_Check\} \$TalosDatiTieni[\s\S]*?nsDialogs::Show/u);
  assert.match(un, /SetCtlColors \$TalosDatiTieni F3F1EC 080B11/u);
  assert.match(un, /SetCtlColors \$TalosDatiElimina F3F1EC 080B11/u);
  assert.match(un, /Function un\.TalosDatiCrea[\s\S]*?!insertmacro TalosCorpoForge[\s\S]*?nsDialogs::Show/u, 'la pagina senza il corpo Forge');
  assert.equal(lingua('TalosDatiTieni', 'ITALIAN'), 'Tieni i miei dati (chat, impostazioni e chiavi)');
  assert.equal(lingua('TalosDatiTieni', 'ENGLISH'), 'Keep my data (chats, settings and keys)');
  for (const lang of ['ENGLISH', 'ITALIAN']) {
    const perdita = lingua('TalosDomandaDati', lang);
    assert.match(perdita, /%APPDATA%\\TALOS/u);
    assert.doesNotMatch(perdita, /«Sì»|«Yes»/u, 'la frase parla ancora del pulsante della vecchia finestra');
  }
  /* 0.2.10: la voce di Windows si chiama «Gestione credenziali», senza articolo */
  assert.match(lingua('TalosDomandaDati', 'ITALIAN'), /salvati da TALOS in Gestione credenziali di Windows .*Si cancella anche la cartella dati/u);
});

test('NSIS-FORGE-07 — con /S i dati restano: nessuna domanda prima delle pagine, default 0, doppia guardia', () => {
  assert.match(corpo('customUnInit'), /StrCpy \$PulisciDatiUtente "0"/u);
  assert.doesNotMatch(corpo('customUnInit'), /MessageBox|PulisciDatiUtente "1"/u);
  assert.match(corpo('customUnInstall'), /"--updated"[\s\S]*?\/S[\s\S]*?PulisciDatiUtente == "1"/u);
});

test('NSIS-FORGE-08 — avanzamento della disinstallazione dipinto dalla prima sezione, marchio e licenza curati', () => {
  const un = corpo('customUnWelcomePage');
  assert.match(un, /Section "-un\.TalosAvanzamentoForge"[\s\S]*?\$\{IfNot\} \$\{Silent\}[\s\S]*?Call un\.TalosBarraForge/u);
  assert.doesNotMatch(corpo('customUnInstall'), /TalosBarraForge/u, 'il dipinto tardivo del giro 3 è rimasto');
  const corpoForge = corpo('TalosCorpoForge');
  assert.match(corpoForge, /GetDlgItem \$1 \$HWNDPARENT 1028/u, 'il corpo non si ferma sopra «TALOS»');
  const welcome = corpo('customWelcomePage');
  const licenza = welcome.slice(welcome.indexOf('Function TalosLicenzaForge'), welcome.indexOf('FunctionEnd', welcome.indexOf('Function TalosLicenzaForge')));
  assert.match(licenza, /0xFFFFFDFF/u, 'il bordo in rilievo della licenza resta');
  assert.match(licenza, /SetWindowTheme\(p r1, w "DarkMode_Explorer"/u, 'la barra di scorrimento chiara resta');
});
