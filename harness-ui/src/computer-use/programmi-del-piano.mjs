/*
 * I programmi del PIANO che il modello dichiara (cura dei luoghi, giro 2, giudice v3146-v3147, 03/12/2026). Il giro 1 li ricavava dalla frase
 * della persona, e la revisione l'ha trovato ROSSO (una negazione o un allegato citato aprivano). Ora il modello li elenca in `apps` accanto a
 * `task`, la carta del compito li mostra uno per riga col nome e il file, e solo quelli che la persona ha visto e consentito entrano nei
 * luoghi. Qui: la pulizia dell'elenco, le righe della carta e il confronto col file vero del processo. Come Claude Code, la cui carta del
 * computer use elenca ogni app con il suo accesso (`claude-code-2026-12-02/CHANGELOG.md:1247`), e Codex, che riconosce le app di Windows
 * dall'eseguibile (`codex-2026-12-02/codex-rs/config/src/browser_computer_use_requirements.rs:101-112`, `binary_name`).
 */
import { open } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BROWSER_CONOSCIUTI } from './protezioni.mjs';
import { LIMITI_DOMANDA_UTENTE } from '../user-question-contract.mjs';

const MASSIMO = 5;
/* Giro 4 (giudice v3152): i programmi da console non entrano mai, li ferma `sottosistemaGrafico` sul file VERO del processo. Per FAMIGLIA
   restano solo i programmi GRAFICI che eseguono script o comandi, col nome o col nome più una versione o un suffisso (wezterm-gui,
   AutoHotkeyU64, powershell_ise), e ogni nome con «browser» o «webview»: terminali grafici (Codex `codex-2026-12-02/codex-rs/
   terminal-detection/src/lib.rs:49-73`, più MSYS2 e Git), motori di script con finestra, strumenti di sistema che eseguono (LOLBAS, letto
   il 03/12/2026; explorer resta: è Esplora file), i browser conosciuti e TALOS; il prefisso come Hermes (`hermes_cli/browser_connect.py:122`). */
const FAMIGLIE_MAI = new RegExp(`^(?:${['windowsterminal', 'wt', 'openconsole', 'conhost', 'mintty', 'git', 'msys2', 'mingw', 'ucrt', 'clang', 'wezterm',
  'alacritty', 'kitty', 'ghostty', 'hyper', 'tabby', 'conemu', 'cmder', 'putty', 'mobaxterm', 'powershell', 'pythonw', 'pyw', 'javaw', 'javaws', 'rubyw',
  'wish', 'rgui', 'autohotkey', 'autohotkeyu', 'autohotkeya', 'autoit', 'nircmd', 'electron', 'nw', 'wscript', 'mshta', 'hh', 'rundll32', 'regsvr32',
  'msiexec', 'mmc', 'cmstp', 'odbcconf', 'wusa', 'taskmgr', 'control', 'msconfig', 'eventvwr', 'regedit', 'regedt32', 'pcalua', 'msdt', 'iexplore',
  'chromium', 'arc', 'yandex', 'thorium', 'librewolf', 'waterfox', 'floorp', 'zen', 'palemoon', 'seamonkey', 'tor', 'mullvadbrowser', 'talos',
  ...BROWSER_CONOSCIUTI].join('|')})(?:[\\d._-][\\w.-]*)?$|browser|webview`, 'u');

/**
 * Il file ha il sottosistema GRAFICO di Windows nell'intestazione PE: si leggono solo pochi byte. Microsoft «PE Format» (learn.microsoft.com/
 * windows/win32/debug/pe-format): `e_lfanew` a 0x3C, la firma «PE\0\0», 20 byte d'intestazione COFF, poi l'intestazione opzionale (Magic
 * 0x10B o 0x20B) col campo Subsystem a 68; IMAGE_SUBSYSTEM_WINDOWS_GUI = 2. Un file che manca, corto, con firme sbagliate o che non si legge:
 * no, la carta. Come Hermes, che legge la firma a `e_lfanew` (`hermes-agent-2026-12-02/hermes_cli/main_desktop.py:428-437`).
 * @param {unknown} percorso @returns {Promise<boolean>}
 */
export async function sottosistemaGrafico(percorso) {
  let f = null;
  try {
    f = await open(String(percorso || '\0'), 'r');
    const dos = Buffer.alloc(64); const testa = Buffer.alloc(94);
    if ((await f.read(dos, 0, 64, 0)).bytesRead < 64 || dos.readUInt16LE(0) !== 0x5a4d) return false;
    if ((await f.read(testa, 0, 94, dos.readUInt32LE(0x3c))).bytesRead < 94 || testa.readUInt32LE(0) !== 0x4550) return false;
    return [0x10b, 0x20b].includes(testa.readUInt16LE(24)) && testa.readUInt16LE(92) === 2;
  } catch { return false; } finally { await f?.close().catch(() => {}); }
}

/** I browser che Windows registra (`HKLM` e `HKCU\SOFTWARE\Clients\StartMenuInternet`, learn.microsoft.com/windows/win32/shell/start-menu-reg),
    per nome del file senza `.exe`, più msedgewebview2. Una radice che non si legge non aggiunge niente. */
export async function browserRegistrati(esegui = (exe, a, o) => promisify(execFile)(exe, a, o)) {
  const nomi = new Set(['msedgewebview2']);
  for (const radice of ['HKLM', 'HKCU']) {
    try {
      const { stdout } = await esegui('reg.exe', ['query', `${radice}\\SOFTWARE\\Clients\\StartMenuInternet`, '/s'], { windowsHide: true, timeout: 5000 });
      for (const m of String(stdout).matchAll(/([^\\/"\s,]+)\.exe\b/giu)) nomi.add(m[1].toLowerCase());
    } catch { /* nessuna chiave: nessun browser in più */ }
  }
  return nomi;
}

/** Un percorso di Windows confrontabile: barre rovesciate, niente barre doppie, minuscolo, forma NFC. */
const percorsoCanonico = (p) => String(p ?? '').normalize('NFC').trim().replace(/\//gu, '\\').replace(/\\{2,}/gu, '\\').toLowerCase();

/**
 * Il file VERO del processo combacia col file del piano: un percorso intero (con l'unità) vale solo per lo stesso file; una coda di
 * cartelle per un percorso vero che finisce così subito dopo una barra. «..» e i nomi corti (PROGRA~1) non combaciano mai: la carta.
 * @param {string} vero il percorso del processo (dall'aiutante) @param {string} scritto il percorso del piano @returns {boolean}
 */
export function percorsoCombacia(vero, scritto) {
  const v = percorsoCanonico(vero); const n = percorsoCanonico(scritto);
  if (!v.endsWith('.exe') || !n.endsWith('.exe')) return false;
  return /^[a-z]:\\/u.test(n) ? v === n : v.endsWith(`\\${n}`);
}

/**
 * L'elenco `apps` del modello, pulito: `{ nome, app, percorso, file }` fra le PRIME cinque voci del modello (giro 3: la sesta non entra mai). Solo un file `.exe` (mai
 * .bat, .cmd, .lnk, «calc.exe.evil», un flusso «a.exe:s», una cartella di rete) con un nome semplice; `app` è il nome del processo come lo
 * dà l'osservazione (minuscolo, senza `.exe`); `percorso` solo se il modello ha scritto le cartelle. Mai `FAMIGLIE_MAI`.
 * @param {unknown} voci @returns {{ nome: string, app: string, percorso: string|null, file: string }[]}
 */
export function programmiDelPiano(voci) {
  const fuori = []; const viste = new Set();
  for (const v of Array.isArray(voci) ? voci.slice(0, MASSIMO) : []) {
    const nome = typeof v?.name === 'string' ? v.name.normalize('NFC').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 60).trim() : '';
    const file = typeof v?.exe === 'string' ? v.exe.normalize('NFC').trim().replace(/\//gu, '\\') : '';
    if (!nome || !file || file.length > 260 || /[\p{Cc}"<>|?*]/u.test(file) || file.startsWith('\\\\') || file.slice(2).includes(':')) continue;
    const base = file.split('\\').at(-1);
    const app = base.toLowerCase().slice(0, -4);
    // il nome del processo va anche fra i luoghi della carta: lettere, cifre, spazi e pochi segni, mai un segno di Markdown
    if (!/\.exe$/iu.test(base) || !/^[\p{L}\p{N}][\p{L}\p{N} ._+-]{0,39}$/u.test(app) || FAMIGLIE_MAI.test(app)) continue;
    const percorso = file.includes('\\') ? file : null;
    const chiave = `${app}\u0000${percorso ? percorsoCanonico(percorso) : ''}`;
    if (viste.has(chiave)) continue;
    viste.add(chiave);
    fuori.push({ nome, app, percorso, file: percorso ?? base });
  }
  // il solo nome vale già in qualsiasi cartella: un percorso dello stesso programma non restringe niente
  const soloNome = new Set(fuori.filter((p) => !p.percorso).map((p) => p.app));
  return fuori.filter((p) => !p.percorso || !soloNome.has(p.app));
}

/** Le righe della carta, una per programma («nome: file»). L'anteprima si disegna in Markdown come in chat: ogni segno di punteggiatura ASCII
    si scrive col suo escape (CommonMark 0.31.2 §2.4), così un nome scelto dal modello non diventa un link, un'immagine o un grassetto. */
export const righeDeiProgrammi = (programmi) => programmi.map((p) => `${p.nome}: ${p.file}`.replace(/[!-/:-@[-`{-~]/gu, '\\$&')).join('\n\n');

/** I programmi che stanno INTERI accanto alle scelte (caratteri e righe contati come il canale delle domande, `user-question-contract.mjs:95-96`):
    uno che non ci sta non va sulla carta, quindi non entra nei luoghi (mai una riga tagliata). Giro 3 (G1): `sopra` è la frase che può salire
    in testa all'anteprima, e il suo posto si tiene sempre. */
export function programmiSullaCarta(programmi, sopra = '') {
  const sulla = [];
  for (const p of programmi) {
    const righe = `${sopra}\n\n${righeDeiProgrammi([...sulla, p])}`;
    if (righe.length > LIMITI_DOMANDA_UTENTE.anteprimaMax || righe.split('\n').length > LIMITI_DOMANDA_UTENTE.anteprimaRigheMax) break;
    sulla.push(p);
  }
  return sulla;
}
