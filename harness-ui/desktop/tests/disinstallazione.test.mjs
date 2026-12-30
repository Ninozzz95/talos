import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const qui = dirname(fileURLToPath(import.meta.url));
const nsh = readFileSync(join(qui, '..', 'assets', 'installer.nsh'), 'utf8');
const main = readFileSync(join(qui, '..', 'main.mjs'), 'utf8');

/** Il corpo di una macro installer.nsh: da `!macro <nome>` al `!macroend` che la chiude.
 *  Serve a esaminare SOLO il codice della macro, senza far combaciare le asserzioni con i
 *  commenti che parlano di esse (es. il racconto che cita `${Silent}`). */
function corpoMacro(nome) {
  const inizio = nsh.indexOf(`!macro ${nome}\n`);
  assert.ok(inizio > -1, `macro ${nome} assente da installer.nsh`);
  const fine = nsh.indexOf('!macroend', inizio);
  assert.ok(fine > inizio, `macroend mancante per ${nome}`);
  return nsh.slice(inizio, fine);
}

const unInit = corpoMacro('customUnInit');
const unInstall = corpoMacro('customUnInstall');

/*
 * ⛔ (16/09/2026) — CUSTODIA DELLA DOMANDA ALLA DISINSTALLAZIONE (bug 2, gamba 2b). Il flag
 * anti-recidiva per la FUTURA PR che cambierà l'installer (principalmente UI): se qualcuno
 * tocca installer.nsh e perde una di queste garanzie, il test lo dice PRIMA del rilascio.
 * I fatti misurati sui template app-builder-lib 26.16.1 (documentati nel file .nsh stesso):
 * l'uninstaller one-click si mette in silent da solo (le pagine custom non girano MAI) e
 * all'altezza di customUnInit ${Silent} è sempre vero — il segnale vero è $CMDLINE.
 */

const unBenvenuto = corpoMacro('customUnWelcomePage');

test('R02-DISINSTALLA — la domanda è la nostra pagina dopo il benvenuto, mai un MessageBox in customUnInit (giro 4, 19/12)', () => {
  // La pagina viene DOPO il benvenuto: UninstPage custom dopo MUI_UNPAGE_WELCOME.
  const benvenuto = unBenvenuto.indexOf('!insertmacro MUI_UNPAGE_WELCOME');
  const pagina = unBenvenuto.indexOf('UninstPage custom un.TalosDatiCrea un.TalosDatiLascia');
  assert.ok(benvenuto > -1, 'benvenuto della disinstallazione assente');
  assert.ok(pagina > benvenuto, 'la pagina dei dati non sta dopo il benvenuto');
  assert.match(unBenvenuto, /\$\(TalosDomandaDati\)/, 'la pagina non dice che cosa si perde');
  // customUnInit non chiede più niente: mette solo il default.
  assert.doesNotMatch(unInit, /MessageBox/, 'customUnInit chiede ancora con una finestra di sistema');
  // Con l aggiornamento (--updated) la pagina non compare.
  assert.match(unBenvenuto, /Function un\.TalosDatiCrea[\s\S]*?"--updated"[\s\S]*?Abort/);
});

test('R02-DISINSTALLA — il default è MANTENERE: «Tieni» scelto di serie, solo «Elimina» accende la pulizia', () => {
  // La variabile parte a 0 in customUnInit: /S non mostra pagine (le pagine non girano mai in silenzioso) e resta 0.
  assert.match(unInit, /StrCpy\s+\$PulisciDatiUtente\s+"0"/);
  assert.doesNotMatch(unInit, /PulisciDatiUtente\s+"1"/);
  // «Tieni» è scelto di serie: Invio conserva i dati.
  assert.match(unBenvenuto, /\$\{NSD_Check\}\s+\$TalosDatiTieni/, '«Tieni» non è la scelta di serie');
  assert.doesNotMatch(unBenvenuto, /\$\{NSD_Check\}\s+\$TalosDatiElimina/, '«Elimina» scelto di serie');
  // Solo il bottone «Elimina» porta a 1; ogni altro stato lascia 0.
  const lascia = unBenvenuto.slice(unBenvenuto.indexOf('Function un.TalosDatiLascia'));
  assert.match(lascia, /NSD_GetState\}\s+\$TalosDatiElimina[\s\S]*?BST_CHECKED[\s\S]*?StrCpy\s+\$PulisciDatiUtente\s+"1"[\s\S]*?\$\{Else\}[\s\S]*?StrCpy\s+\$PulisciDatiUtente\s+"0"/);
});

test('R02-DISINSTALLA — doppia guardia in customUnInstall, ExecWait col define, RMDir SOLO a pulizia riuscita', () => {
  // Belt-and-braces: customUnInstall RICONTROLLA entrambi i segnali della riga di comando.
  assert.match(unInstall, /"--updated"[\s\S]*?\/S[\s\S]*?PulisciDatiUtente == "1"/);
  // Nessun nome eseguibile hardcodato: il define di electron-builder segue il productName.
  assert.match(unInstall, /ExecWait\s+'"\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}" --talos-pulizia-dati'/);
  // ⛔ I dati utente si cancellano SOLO se la routine esce 0: un fallimento onesto non si
  // nasconde e non perde dati a metà.
  const rmdir = unInstall.indexOf('RMDir /r "$APPDATA\\${APP_FILENAME}"');
  const esito = unInstall.indexOf('${If} $R9 == 0');
  assert.ok(rmdir > -1, 'RMDir di %APPDATA% mancante');
  assert.ok(esito > -1 && esito < rmdir, 'RMDir fuori dal ramo di successo: cancellerebbe anche a pulizia fallita');
});

test('R02-DISINSTALLA: the texts promise what the cleanup does, in both languages (22/12/2026)', () => {
  const testo = (nome, lingua) => new RegExp(`LangString ${nome} \\$\\{LANG_${lingua}\\} "([^"]*)"`, 'u').exec(nsh)?.[1] ?? '';
  assert.match(testo('TalosDomandaDati', 'ENGLISH'), /the keys and sign-ins TALOS saved in Windows Credential Manager \(providers, search, ChatGPT, remote access\): only empty placeholders stay, with no secrets\./u);
  assert.match(testo('TalosDomandaDati', 'ITALIAN'), /le chiavi e gli accessi salvati da TALOS in Gestione credenziali di Windows \(fornitori, ricerca, ChatGPT, accesso remoto\): restano solo segnaposto vuoti, senza segreti\./u);
  /* the empty pool index stays in the keychain on purpose: no text says that every entry goes */
  for (const nome of ['TalosDomandaDati', 'TalosPuliziaFallita']) assert.doesNotMatch(testo(nome, 'ENGLISH') + testo(nome, 'ITALIAN'), /everything|tutte le voci/iu);
  /* a cleanup that stops halfway has already removed some entries: the message no longer says that the keys are all there */
  assert.match(testo('TalosPuliziaFallita', 'ENGLISH'), /data folder was NOT deleted.*«talos-» and ends with «-desktop»/u);
  assert.match(testo('TalosPuliziaFallita', 'ITALIAN'), /cartella dei dati NON è stata cancellata.*«talos-» e finisce con «-desktop»/u);
  for (const nome of ['TalosDomandaDati', 'TalosPuliziaFallita']) for (const lingua of ['ENGLISH', 'ITALIAN']) assert.ok(testo(nome, lingua).length < 1_000, 'NSIS cuts at 1024');
});

test('R02-DISINSTALLA — il guscio esegue la pulizia PRIMA del lock a istanza singola ed esce col codice della routine', () => {
  const flag = main.indexOf("'--talos-pulizia-dati'");
  const lock = main.indexOf('requestSingleInstanceLock');
  assert.ok(flag > -1, 'flag di pulizia assente dal guscio');
  assert.ok(lock > -1 && flag < lock, 'il ramo di pulizia sta DOPO il lock: una pulizia non è una sessione');
  assert.match(main, /puliziaDatiDesktop/);
  assert.match(main, /esito\.ok \? 0 : 1/, 'il guscio deve uscire col codice onesto della routine');
});
