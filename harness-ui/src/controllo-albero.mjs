/**
 * A2 di TALOS Cyber, giro 4 (verdetto ROSSO del verificatore, N6-N22): le regole LOCALI dei segreti girano sull'albero FINALE
 * che entra nel commit, non solo sul diff testuale che il modello legge. Qui la parte pura: dai byte di un blob alle righe da
 * controllare (UTF-16, .gz, .zip piccoli, notebook con uscite base64, binari, puntatori LFS) e la lettura a pezzi dei blob
 * grandi. La parte git (diff-tree, cat-file --batch, ritorno indietro del ramo) sta in `git-service.mjs`.
 * ⛔ Mai «pulita» se una parte non si è letta: ogni pezzo non letto torna in `parziale` col suo motivo.
 */
import { gunzipSync, inflateRawSync } from 'node:zlib';
import { controlliLocaliSuiFile } from './kernel/revisione-sicurezza.mjs';

export const TETTO_BLOB_INTERO = 8 * 1024 * 1024;
const TETTO_ARCHIVIO = 8 * 1024 * 1024;
const TETTO_VOCI_ZIP = 200;
const RIGHE_PER_PEZZO = 4000;
const TETTO_RIGA = 64 * 1024;

const stampabili = (buf) => (buf.toString('latin1').match(/[\x20-\x7e]{6,}/gu) ?? []).slice(0, 20_000);
const comeRighe = (testo) => testo.replace(/\r\n?/gu, '\n').split('\n');
const eLfs = (buf) => buf.subarray(0, 48).toString('latin1').startsWith('version https://git-lfs.github.com/spec/v1');

function senzaNulliUtf16(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) { const c = Buffer.from(buf.subarray(2, buf.length - (buf.length % 2))); c.swap16(); return c.toString('utf16le'); }
  /* senza BOM: metà dei byte a zero, in posizione dispari (LE) o pari (BE) */
  const n = Math.min(buf.length, 4096);
  let dispari = 0; let pari = 0;
  for (let i = 0; i < n; i += 1) if (buf[i] === 0) { if (i % 2) dispari += 1; else pari += 1; }
  if (n >= 8 && dispari > n * 0.3 && pari < n * 0.05) return buf.toString('utf16le');
  if (n >= 8 && pari > n * 0.3 && dispari < n * 0.05) { const c = Buffer.from(buf.subarray(0, buf.length - (buf.length % 2))); c.swap16(); return c.toString('utf16le'); }
  return null;
}

/** Le voci di uno zip piccolo (metodo 0 o 8, dimensioni nell'intestazione locale); altrimenti null (= non letto). */
function vociDelloZip(buf) {
  const voci = [];
  let i = 0;
  let totale = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const flag = buf.readUInt16LE(i + 6);
    const metodo = buf.readUInt16LE(i + 8);
    const compressa = buf.readUInt32LE(i + 18);
    const intera = buf.readUInt32LE(i + 22);
    const nome = buf.subarray(i + 30, i + 30 + buf.readUInt16LE(i + 26)).toString('utf8');
    const inizio = i + 30 + buf.readUInt16LE(i + 26) + buf.readUInt16LE(i + 28);
    if ((flag & 0x08) || (flag & 0x01) || inizio + compressa > buf.length || voci.length >= TETTO_VOCI_ZIP) return null;
    totale += intera;
    if (totale > TETTO_ARCHIVIO) return null;
    const dati = buf.subarray(inizio, inizio + compressa);
    if (metodo === 0) voci.push({ nome, dati });
    else if (metodo === 8) voci.push({ nome, dati: inflateRawSync(dati, { maxOutputLength: TETTO_ARCHIVIO }) });
    else return null;
    i = inizio + compressa;
  }
  return voci.length > 0 ? voci : null;
}

/** I pezzi base64 delle uscite di un notebook (immagini e altri dati), decodificati nei loro pezzi stampabili. */
function testiDelNotebook(testo) {
  let nb;
  try { nb = JSON.parse(testo); } catch { return []; }
  const fuori = [];
  for (const cella of Array.isArray(nb?.cells) ? nb.cells : []) {
    for (const uscita of Array.isArray(cella?.outputs) ? cella.outputs : []) {
      for (const [tipo, valore] of Object.entries(uscita?.data ?? {})) {
        if (/^text\//u.test(tipo) || tipo === 'application/json') continue;
        const b64 = Array.isArray(valore) ? valore.join('') : String(valore ?? '');
        if (!/^[A-Za-z0-9+/=\s]+$/u.test(b64)) continue;
        for (const t of stampabili(Buffer.from(b64.replace(/\s+/gu, ''), 'base64'))) fuori.push(t);
        if (fuori.length >= 20_000) return fuori;
      }
    }
  }
  return fuori;
}

/**
 * Dai byte di un blob (≤ TETTO_BLOB_INTERO) alle righe da controllare. `{ righe: [testo…], parziale: motivo|null }`.
 * Le righe di un archivio portano il nome della voce davanti (`voce: testo`), quelle di un binario sono i pezzi stampabili.
 */
export function righeDelBlob(buf, file, profondita = 0) {
  if (eLfs(buf)) return { righe: comeRighe(buf.toString('utf8')), parziale: 'lfs' };
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    if (profondita > 1) return { righe: stampabili(buf), parziale: 'archivio' };
    let dentro;
    try { dentro = gunzipSync(buf, { maxOutputLength: TETTO_ARCHIVIO }); } catch { return { righe: stampabili(buf), parziale: 'archivio' }; }
    return righeDelBlob(dentro, String(file).replace(/\.gz$/iu, ''), profondita + 1);
  }
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) {
    let voci = null;
    if (profondita <= 1) { try { voci = vociDelloZip(buf); } catch { voci = null; } }
    if (voci === null) return { righe: stampabili(buf), parziale: 'archivio' };
    const righe = [];
    let parziale = null;
    for (const v of voci) {
      const r = righeDelBlob(v.dati, v.nome, profondita + 1);
      parziale = parziale ?? r.parziale;
      for (const t of r.righe) righe.push(t);
    }
    return { righe, parziale };
  }
  const utf16 = senzaNulliUtf16(buf);
  if (utf16 !== null) return { righe: comeRighe(utf16), parziale: null };
  if (buf.subarray(0, 8000).includes(0)) return { righe: stampabili(buf), parziale: null };
  const testo = buf.toString('utf8');
  const righe = comeRighe(testo);
  if (/\.ipynb$/iu.test(String(file))) for (const t of testiDelNotebook(testo)) righe.push(t);
  return { righe, parziale: null };
}

/** Le righe NUOVE del blob (non presenti, uguali, nel vecchio): numerate come nel file nuovo. */
export function righeAggiunte(nuove, vecchie) {
  const prima = new Set(vecchie ?? []);
  const fuori = [];
  nuove.forEach((t, i) => { if (t !== '' && !prima.has(t)) fuori.push([i + 1, t]); });
  return fuori;
}

/**
 * Un blob GRANDE letto a pezzi: le regole locali girano su ogni pezzo di righe, senza tenere il blob in memoria.
 * `aggiungi(buf)` per ogni pezzo di byte, `chiudi()` alla fine: ritorna le scoperte (con le righe vere del file).
 */
export function letturaAPezzi(file, impronte = null) {
  let resto = '';
  let numero = 0;
  let pezzo = [];
  const trovate = [];
  const scarica = () => {
    if (pezzo.length === 0) return;
    for (const s of controlliLocaliSuiFile([{ file, righe: pezzo }], { impronte })) if (s.regola === 'segreto' && trovate.length < 200) trovate.push(s);
    pezzo = [];
  };
  const riga = (t) => { numero += 1; if (t !== '') pezzo.push([numero, t]); if (pezzo.length >= RIGHE_PER_PEZZO) scarica(); };
  return {
    aggiungi(buf) {
      resto += buf.toString('latin1').replace(/\u0000/gu, '');
      const parti = resto.split('\n');
      resto = parti.pop();
      for (const t of parti) riga(Buffer.from(t, 'latin1').toString('utf8').replace(/\r$/u, ''));
      while (resto.length > TETTO_RIGA) { riga(Buffer.from(resto.slice(0, TETTO_RIGA), 'latin1').toString('utf8')); resto = resto.slice(TETTO_RIGA - 200); }
    },
    chiudi() {
      if (resto !== '') riga(Buffer.from(resto, 'latin1').toString('utf8'));
      resto = '';
      scarica();
      return trovate;
    },
  };
}

/** Le voci `diff-tree -r -z --raw`: `{ vecchioModo, nuovoModo, vecchio, nuovo, stato, file }`. */
export function vociDelDiffTree(uscita) {
  const parti = String(uscita ?? '').split('\u0000');
  const voci = [];
  for (let i = 0; i + 1 < parti.length; i += 2) {
    const testa = parti[i].replace(/^\n+/u, '');
    if (!testa.startsWith(':')) break;
    const [vecchioModo, nuovoModo, vecchio, nuovo, stato] = testa.slice(1).split(' ');
    voci.push({ vecchioModo, nuovoModo, vecchio, nuovo, stato: String(stato ?? '').charAt(0), file: parti[i + 1] });
  }
  return voci;
}
