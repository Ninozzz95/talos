/*
 * Moved out of `path-policy.mjs` unchanged so the size ratchet holds; `path-policy.mjs` re-exports every name, so callers keep importing
 * from there. Two questions about what a shell command NAMES: the blocked folder (`comandoNominaUnaBloccata`) and, for Evolution, the
 * folder the model may never write (`rifiutoMaiScrivibile` and its parts). The import cycle with `path-policy.mjs` is safe: nothing
 * here reads its bindings while the modules load, only when a function is called.
 */
import { existsSync as esisteSync } from 'node:fs';
import { isAbsolute, resolve as risolvi } from 'node:path';
import { PathPolicyError, SCRITTURE, bloccataDaUnPezzo, luoghiDelComando, perConfronto, percorsoRealeAncheSeManca, pezziDelComando, realpathVero } from './path-policy.mjs';

/**
 * La cartella bloccata che un comando di shell NOMINA (`{ radice }`), o `null`. ⛔ È un innesco, non un confinamento: un comando che ci
 * arriva senza nominarla (`grep -r` da una cartella sopra, uno script che apre i file da sé) non si ferma — Claude Code ha lo stesso
 * limite e lo dice («they don't apply to … arbitrary subprocesses»); la cura sarebbe una sandbox. La frase per la persona lo dichiara.
 */
export function comandoNominaUnaBloccata(comando, { cartella, bloccati, realpathFn = realpathVero } = {}) {
  if (!Array.isArray(bloccati) || !bloccati.some((b) => typeof b === 'string' && b !== '')) return null;
  /* giro 2: i dischi che il comando nomina (`X: && …`, `cd /d X:\`, `pushd`, `Set-Location`), una volta per comando */
  const luoghi = luoghiDelComando(comando, { cartella });
  for (const pezzo of pezziDelComando(comando)) {
    if (pezzo.startsWith('-') && !pezzo.includes('=')) continue;
    if (!/[\\/.]|^[A-Za-z]:/u.test(pezzo) && !(typeof cartella === 'string' && esisteSync(risolvi(cartella, pezzo)))) continue;
    const esito = bloccataDaUnPezzo(pezzo, { cartella, bloccati, realpathFn }, luoghi);
    if (esito && !esito.irrisolvibile) return { radice: esito.radice };
  }
  return null;
}

/*
 * ⛔ EV-1, lotto D (forma FORMA-CODICE-EV1-027-2026-12-06.md, riga 52): «MAI SCRIVIBILE DAL MODELLO».
 * `maiScrivibili` sono cartelle assolute (di Evolution: `<dati>/evoluzione`) in cui il modello non scrive MAI: la risposta è un
 * RIFIUTO, non una carta, e non guarda l'Accesso pieno (queste funzioni non lo ricevono nemmeno). Claude Code fa passare i suoi
 * percorsi protetti col salto dei permessi (claude-code-2026-12-02/CHANGELOG.md:9104); Codex tiene in sola lettura sottocartelle
 * di una radice scrivibile (codex-2026-12-02/codex-rs/protocol/src/permissions.rs:2350-2382). Il confronto è sul percorso ASSOLUTO
 * (nome e percorso vero, con le grafie di Windows di `bloccataDaUnPezzo`), mai sul nome di un segmento: `C:/progetto/evoluzione`
 * resta del progetto, al contrario di `cartelleOvunque`. Spento, cioè di serie, l'elenco è vuoto: `null` senza toccare il disco.
 */
export const MAI_SCRIVIBILE_DAL_MODELLO = 'MAI_SCRIVIBILE_DAL_MODELLO';

const conVociMaiScrivibili = (maiScrivibili) => Array.isArray(maiScrivibili) && maiScrivibili.some((v) => typeof v === 'string' && v !== '');

/** Le radici da confrontare: per ogni voce la forma scritta e il percorso vero; `originale` riporta alla voce dell'elenco. */
function radiciMaiScrivibili(maiScrivibili, realpathFn) {
  const forme = [];
  const originale = new Map();
  for (const voce of maiScrivibili) {
    if (typeof voce !== 'string' || voce === '') continue;
    if (voce.includes('\0') || !isAbsolute(voce)) throw new PathPolicyError('Never-writable folders must be absolute paths', 'MAI_SCRIVIBILI_NON_VALIDI');
    const scritta = risolvi(voce);
    let vera = null;
    try { vera = percorsoRealeAncheSeManca(scritta, realpathFn, [scritta]); } catch { /* resta la forma scritta: il confronto a parole vale */ }
    for (const forma of [scritta, vera]) {
      if (typeof forma !== 'string' || originale.has(perConfronto(forma))) continue;
      originale.set(perConfronto(forma), voce);
      forme.push(forma);
    }
  }
  return { forme, voceDi: (radice) => originale.get(perConfronto(radice)) ?? radice };
}

/**
 * La cartella «mai scrivibile» in cui cade `percorso` (relativo alla cartella della sessione, o assoluto): `{ codice, radice }`, o
 * `null`. Un percorso di cui non si sa dire dove porta è un rifiuto (`irrisolvibile: true`): qui si sbaglia per eccesso.
 */
export function maiScrivibileDa(percorso, { cartella, maiScrivibili, realpathFn = realpathVero } = {}) {
  if (!conVociMaiScrivibili(maiScrivibili)) return null;
  const { forme, voceDi } = radiciMaiScrivibili(maiScrivibili, realpathFn);
  const esito = bloccataDaUnPezzo(percorso, { cartella, bloccati: forme, realpathFn }, null);
  if (!esito) return null;
  return { codice: MAI_SCRIVIBILE_DAL_MODELLO, radice: voceDi(esito.radice), ...(esito.irrisolvibile ? { irrisolvibile: true } : {}) };
}

/* La radice scritta per intero nel testo del comando, in ogni grafia delle barre: dopo, solo la fine del nome (non `evoluzione2`). */
function menzioneDiUnaRadice(comando, forme) {
  const piega = (s) => {
    const t = String(s).replaceAll('\\', '/').replace(/\/{2,}/gu, '/');
    return process.platform === 'win32' ? t.toLowerCase() : t;
  };
  const testo = piega(comando);
  for (const forma of forme) {
    const base = piega(forma).replace(/\/+$/u, '');
    if (base === '' || base === '/') continue;
    const disco = /^([a-z]):(\/.*)$/iu.exec(base);
    const grafie = disco ? [base, `/${disco[1].toLowerCase()}${disco[2]}`, `/mnt/${disco[1].toLowerCase()}${disco[2]}`] : [base];
    for (const grafia of grafie) {
      for (let da = testo.indexOf(grafia); da !== -1; da = testo.indexOf(grafia, da + 1)) {
        const prima = da === 0 ? '' : testo[da - 1];
        if (prima !== '' && /[A-Za-z0-9_]/u.test(prima)) continue;
        if (!disco && prima !== '' && /[-./]/u.test(prima)) continue;
        const dopo = testo.slice(da + grafia.length);
        /* `evoluzione2`, `evoluzione-x`, `evoluzione.bak` sono altri nomi; `evoluzione.`, `evoluzione. /x` (punti e spazi tolti da Win32) no */
        if (/^(?:[A-Za-z0-9_$-]|\.+[A-Za-z0-9_$-])/u.test(dopo)) continue;
        return forma;
      }
    }
  }
  return null;
}

/**
 * La cartella «mai scrivibile» che un comando di shell NOMINA: `{ codice, radice }`, o `null`. Come `comandoNominaUnaBloccata` è un
 * innesco e non un confinamento (uno script che ci arriva senza nominarla non si ferma); in più guarda la radice scritta per
 * intero nel testo e i pezzi relativi anche dalle cartelle in cui il comando si sposta (`cd`, `pushd`, `Set-Location`).
 */
export function comandoNominaUnMaiScrivibile(comando, { cartella, maiScrivibili, realpathFn = realpathVero } = {}) {
  if (!conVociMaiScrivibili(maiScrivibili) || typeof comando !== 'string' || comando.trim() === '') return null;
  const { forme, voceDi } = radiciMaiScrivibili(maiScrivibili, realpathFn);
  const scritta = menzioneDiUnaRadice(comando, forme);
  if (scritta) return { codice: MAI_SCRIVIBILE_DAL_MODELLO, radice: voceDi(scritta) };
  const luoghi = luoghiDelComando(comando, { cartella });
  const basi = [...new Set([cartella, ...(luoghi?.cartelle ?? [])].filter((c) => typeof c === 'string' && c !== ''))];
  for (const pezzo of pezziDelComando(comando)) {
    if (typeof pezzo !== 'string' || pezzo === '' || (pezzo.startsWith('-') && !pezzo.includes('='))) continue;
    const candidati = pezzo.includes('=') ? [pezzo, pezzo.slice(pezzo.indexOf('=') + 1)] : [pezzo];
    for (const candidato of candidati) {
      if (candidato === '') continue;
      for (const base of basi.length > 0 ? basi : [undefined]) {
        const esito = bloccataDaUnPezzo(candidato, { cartella: base, bloccati: forme, realpathFn }, luoghi);
        if (esito && !esito.irrisolvibile) return { codice: MAI_SCRIVIBILE_DAL_MODELLO, radice: voceDi(esito.radice) };
      }
    }
  }
  return null;
}

/**
 * La domanda unica per chi esegue un attrezzo: una scrittura (`scrivi`, `file_edit`) o un comando (`shell`) dentro una cartella
 * «mai scrivibile» → `{ codice: MAI_SCRIVIBILE_DAL_MODELLO, radice }`; una lettura → `null`. Si chiede PRIMA di `motivoDaChiedere`
 * e un esito non `null` è un rifiuto, mai una carta. Il cablaggio nel kernel è del lotto che accende Evolution.
 */
export function rifiutoMaiScrivibile({ tipo, percorso, comando, cartella, maiScrivibili, realpathFn = realpathVero } = {}) {
  if (!conVociMaiScrivibili(maiScrivibili)) return null;
  if (SCRITTURE.has(tipo)) return maiScrivibileDa(percorso, { cartella, maiScrivibili, realpathFn });
  if (tipo === 'shell') return comandoNominaUnMaiScrivibile(comando, { cartella, maiScrivibili, realpathFn });
  return null;
}
