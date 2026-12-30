// @ts-check
/*
 * L'ORACOLO della prova «Evolution spenta, byte per byte» (EV-1, forma `FORMA-CODICE-EV1-027-2026-12-06.md`, sezione «La prova byte per
 * byte»). L'oracolo è il commit di prima dell'unione di Evolution nella 0.2.7 (`PRIMA_DELL_UNIONE_027`; si cambia con
 * `TALOS_EVOLUZIONE_ORACOLO`, per esempio `9f2ee18c7`, da cui partiva il ramo), estratto con `git archive` come fa
 * `tests/aiuto/oracolo-0.2.1.mjs:1-9`: mai i file del ramo.
 *
 * Dà: le impronte git dei file dell'oracolo e del lavoro (anche non ancora committato), l'elenco delle differenze, e un albero estratto
 * per far girare il server dell'oracolo. I pacchetti dell'albero estratto si prendono dal repo con `pacchetti-dal-repo.mjs`
 * (`module.registerHooks`), mai con una giunzione. Senza git o senza il commit l'oracolo non c'è e chi lo usa salta, dicendolo.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RADICE_DEL_REPO = fileURLToPath(new URL('../../../', import.meta.url));
/* Giudice v3261: le guardie confrontano l'unione di Evolution col suo primo genitore, hash fissati: vedono solo ciò che Evolution ha
   portato, anche dopo le unioni che vengono dopo. Riga 92 (0.2.10): basta che i due commit ESISTANO nel deposito, non che siano antenati
   di HEAD (su un'altra linea si finiva a confrontare 9f2ee18c7 col codice di adesso, rosso per cambi che con Evolution non c'entrano).
   Un oracolo diverso entra solo con TALOS_EVOLUZIONE_ORACOLO, e allora il lato è il lavoro di adesso, salvo TALOS_EVOLUZIONE_LATO. */
const UNIONE_027 = '79e6a14d763f1733f01a7de1677e1a13e5f64459';
const PRIMA_DELL_UNIONE_027 = 'f636972688bceab4bf8d2ee997a23ae6499f5022';
export const ORACOLO = process.env.TALOS_EVOLUZIONE_ORACOLO || PRIMA_DELL_UNIONE_027;
/** Il lato confrontato: un commit fissato (sulla 0.2.7, o `TALOS_EVOLUZIONE_LATO`), altrimenti null = il lavoro di adesso. */
export const LATO = process.env.TALOS_EVOLUZIONE_LATO || (process.env.TALOS_EVOLUZIONE_ORACOLO ? null : UNIONE_027);

/** @param {string[]} argomenti @param {string} [ingresso] */
export function git(argomenti, ingresso) {
  const r = spawnSync('git', ['-C', RADICE_DEL_REPO, ...argomenti], { maxBuffer: 512 * 1024 * 1024, windowsHide: true, input: ingresso });
  return { status: r.status, stdout: r.stdout ?? Buffer.alloc(0), stderr: String(r.stderr ?? '') };
}

const commitAssenti = [ORACOLO, LATO].filter((c) => c && git(['cat-file', '-e', `${c}^{commit}`]).status !== 0);
/** `false` se i commit da confrontare ci sono tutti, altrimenti il motivo del salto, col nome di quelli che mancano. */
export const SALTA_SENZA_ORACOLO = commitAssenti.length === 0 ? false : `oracolo di Evolution: commit ${commitAssenti.join(' e ')} assente (copia senza storia)`;

export const conLOracolo = () => SALTA_SENZA_ORACOLO === false;

/** `git ls-tree -r -z`: percorso → impronta del blob, nei percorsi dati. */
export function blobDellOracolo(percorsi, commit = ORACOLO) {
  const r = git(['ls-tree', '-r', '-z', commit, '--', ...percorsi]);
  if (r.status !== 0) throw new Error(`ls-tree dell'oracolo: ${r.stderr}`);
  const fuori = new Map();
  for (const voce of r.stdout.toString('utf8').split('\0')) {
    const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/su.exec(voce);
    if (m) fuori.set(m[2], m[1]);
  }
  return fuori;
}

/** I file del lavoro (tracciati e nuovi non ignorati) nei percorsi dati, con l'impronta git del contenuto di ORA. */
export function blobDelLavoro(percorsi) {
  if (LATO) return blobDellOracolo(percorsi, LATO);
  const elenco = git(['ls-files', '-z', '-co', '--exclude-standard', '--', ...percorsi]);
  if (elenco.status !== 0) throw new Error(`ls-files: ${elenco.stderr}`);
  const file = elenco.stdout.toString('utf8').split('\0').filter((p) => { try { return Boolean(p) && lstatSync(path.join(RADICE_DEL_REPO, p)).isFile(); } catch { return false; } });
  const fuori = new Map();
  if (file.length === 0) return fuori;
  const r = git(['hash-object', '--stdin-paths'], `${file.join('\n')}\n`);
  if (r.status !== 0) throw new Error(`hash-object: ${r.stderr}`);
  const impronte = r.stdout.toString('utf8').trim().split('\n');
  file.forEach((p, i) => fuori.set(p, impronte[i]));
  return fuori;
}

/** Le differenze fra oracolo e lavoro: `{ aggiunti, cambiati, tolti }`, percorsi dal repo con le barre in avanti. */
export function differenze(percorsi) {
  const prima = blobDellOracolo(percorsi);
  /* il lavoro contro l'oracolo come lo vede git (filtri, codifiche e a capo compresi), più i file nuovi non ignorati */
  const d = git(['diff', '--name-status', '--no-renames', '-z', ORACOLO, ...(LATO ? [LATO] : []), '--', ...percorsi]);
  if (d.status !== 0) throw new Error(`git diff: ${d.stderr}`);
  const pezzi = d.stdout.toString('utf8').split('\0').filter(Boolean);
  const aggiunti = [];
  const cambiati = [];
  const tolti = [];
  for (let i = 0; i + 1 < pezzi.length; i += 2) {
    const [stato, p] = [pezzi[i], pezzi[i + 1]];
    (stato === 'A' ? aggiunti : stato === 'D' ? tolti : cambiati).push(p);
  }
  const nuovi = LATO ? { status: 0, stdout: Buffer.alloc(0), stderr: '' } : git(['ls-files', '-z', '-o', '--exclude-standard', '--', ...percorsi]);
  if (nuovi.status !== 0) throw new Error(`ls-files: ${nuovi.stderr}`);
  aggiunti.push(...nuovi.stdout.toString('utf8').split('\0').filter(Boolean));
  return { aggiunti: aggiunti.sort(), cambiati: cambiati.sort(), tolti: tolti.sort(), prima };
}

export const sha256 = (dati) => createHash('sha256').update(dati).digest('hex');

/** Un archivio tar di `git archive` nella cartella `dove` (la stessa lettura di `oracolo-0.2.1.mjs`). */
function estraiTar(archivio, dove) {
  const radice = path.resolve(dove);
  let i = 0;
  let nomeLungo = null;
  while (i + 512 <= archivio.length) {
    const testa = archivio.subarray(i, i + 512);
    if (testa.every((b) => b === 0)) break;
    const campo = (a, b) => testa.subarray(a, b).toString('utf8').replace(/\0[\s\S]*$/u, '');
    let nome = campo(0, 100);
    const prefisso = campo(345, 500);
    if (prefisso) nome = `${prefisso}/${nome}`;
    const dimensione = parseInt(campo(124, 136).trim() || '0', 8);
    const tipo = String.fromCharCode(testa[156]);
    const dati = archivio.subarray(i + 512, i + 512 + dimensione);
    i += 512 + Math.ceil(dimensione / 512) * 512;
    if (tipo === 'g') continue;
    if (tipo === 'x') { nomeLungo = /(?:^|\n)\d+ path=([^\n]*)\n/u.exec(dati.toString('utf8'))?.[1] ?? null; continue; }
    if (nomeLungo) { nome = nomeLungo; nomeLungo = null; }
    const destinazione = path.resolve(radice, ...nome.split('/').filter(Boolean));
    if (!destinazione.startsWith(radice + path.sep)) throw new Error(`fuori dalla cartella dell'oracolo: ${nome}`);
    if (tipo === '5') mkdirSync(destinazione, { recursive: true });
    else if (tipo === '0' || tipo === '\0') { mkdirSync(path.dirname(destinazione), { recursive: true }); writeFileSync(destinazione, dati); }
  }
}

/** Ciò che serve al server, uguale per i due alberi: niente frontend, binari nativi o script (mancano a tutti e due allo stesso modo). */
export const PERCORSI_DEL_SERVER = Object.freeze(['harness-ui/server.mjs', 'harness-ui/package.json', 'harness-ui/src', 'context-engine/package.json',
  'context-engine/src']);

/**
 * L'albero di `commit` (di serie l'oracolo) estratto in `dentro` (si riusa se c'è già, col segno `.completo`).
 * @param {string} dentro
 * @param {string} [commit]
 */
export function alberoDellOracolo(dentro, commit = ORACOLO) {
  const archivio = git(['archive', '--format=tar', commit, ...PERCORSI_DEL_SERVER]);
  if (archivio.status !== 0) throw new Error(`git archive: ${archivio.stderr}`);
  const cartella = path.join(dentro, `oracolo-${commit}-${sha256(archivio.stdout).slice(0, 12)}`);
  if (existsSync(path.join(cartella, '.completo'))) return cartella;
  const mia = `${cartella}-${process.pid}`;
  estraiTar(archivio.stdout, mia);
  writeFileSync(path.join(mia, '.completo'), `${commit}\n`);
  try { renameSync(mia, cartella); return cartella; } catch { return mia; }
}

/**
 * L'albero del ramo, con gli STESSI percorsi copiati dal lavoro: i due server partono da alberi con la stessa forma.
 * Con un lato fissato (LATO) è il commit LATO, come blobDelLavoro: il lavoro di adesso non entra.
 * @param {string} dentro
 */
export function alberoDelRamo(dentro) {
  if (LATO) return alberoDellOracolo(dentro, LATO);
  const cartella = path.join(dentro, `ramo-${process.pid}-${Date.now()}`);
  for (const p of PERCORSI_DEL_SERVER) {
    const da = path.join(RADICE_DEL_REPO, ...p.split('/'));
    if (existsSync(da)) cpSync(da, path.join(cartella, ...p.split('/')), { recursive: true, filter: (f) => !/[\\/]node_modules(?:[\\/]|$)/u.test(f) });
  }
  return cartella;
}

export { os };
