/*
 * Galaxy V2, lotto 3: le misure di B13 rifatte sul codice. Ogni fotogramma tracciato dal bozzetto (richieste di nome con le larghezze misurate dal
 * browser, riquadri occupati da zone e corpi, pianeti) si rigioca con `PaginaNomi`; le misure sono quelle di `fili2.mjs` e `ctl-minimal.mjs` di B13
 * (C:/T/galaxy-v2-b13-cura): distanza nome-pianeta, fili che tagliano un altro nome o un altro pianeta (60 passi), pianeti sul disco del sole.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PaginaNomi, limitiDi } from '../../src/features/galaxy/etichette.ts';

const CARTELLA = new URL('../fixtures/galaxy/', import.meta.url);
export const leggiFixture = (nome) => {
  const b = readFileSync(new URL(nome, CARTELLA));
  return JSON.parse((nome.endsWith('.gz') ? gunzipSync(b) : b).toString('utf8'));
};

/** Rigioca un fotogramma nell'ordine di posa del bozzetto; restituisce i riquadri del codice (null = nascosto) e lo scarto dal bozzetto. */
export function rigioca(f) {
  const zone = f.occupati0.slice(0, f.zone.length); const corpi = f.occupati0.slice(f.zone.length);
  const pagina = new PaginaNomi(limitiDi(f.W, f.H), corpi, zone);
  let diversi = 0;
  const posati = f.richieste.map((e) => {
    const p = pagina.posa({ id: `${e.x},${e.y}`, x: e.x, y: e.y, r: e.r, w: e.w, h: e.h, forte: e.forte, sessione: e.sessione, vip: e.vip });
    const box = p ? p.riquadro : null;
    if ((box === null) !== (e.box === null) || (box && box.some((v, k) => Math.abs(v - e.box[k]) > 1e-3))) diversi += 1;
    return { e, box };
  });
  return { posati, diversi };
}

/** Le misure di fili2.mjs su un fotogramma rigiocato. */
export function misuraNomi(f, posati) {
  const pian = f.pianeti.filter((b) => b.x > 0 && b.y > 0 && b.x < f.W && b.y < f.H);
  const dentro = (px, py, [x, y, w, h]) => px > x + 1 && px < x + w - 1 && py > y + 1 && py < y + h - 1;
  const nomi = posati.filter((q) => q.box).map((q) => ({ ...q, pl: pian.find((b) => Math.abs(b.x - q.e.x) < 1e-3 && Math.abs(b.y - q.e.y) < 1e-3) }));
  const fili = [];
  for (const q of nomi) {
    if (!q.pl) continue;
    const [x, y, w, h] = q.box; const cx = Math.max(x, Math.min(q.pl.x, x + w)), cy = Math.max(y, Math.min(q.pl.y, y + h));
    const dc = Math.hypot(cx - q.pl.x, cy - q.pl.y);
    fili.push({ q, d: dc - q.pl.ext, a: [cx, cy], disegnato: dc >= q.pl.ing + 1.6 + 12 });
  }
  let incN = 0, incP = 0;
  for (const fl of fili) {
    if (!fl.disegnato) continue;
    const b = [fl.q.pl.x, fl.q.pl.y]; const punto = (k) => [fl.a[0] + (b[0] - fl.a[0]) * k / 60, fl.a[1] + (b[1] - fl.a[1]) * k / 60];
    for (const o of nomi) if (o !== fl.q) for (let k = 1; k < 60; k += 1) { const [px, py] = punto(k); if (dentro(px, py, o.box)) { incN += 1; break; } }
    for (const o of pian) if (o !== fl.q.pl) for (let k = 1; k < 60; k += 1) { const [px, py] = punto(k); if (Math.hypot(px - o.x, py - o.y) < o.ext + 1) { incP += 1; break; } }
  }
  return { nomi: fili.length, oltre: fili.filter((x) => x.d > 14.5).length, incN, incP, distanze: fili.map((x) => x.d) };
}

/** Tutti i fotogrammi di una traccia: scarti dal bozzetto e misure sommate. */
export function misuraTraccia(traccia) {
  const tot = { fotogrammi: 0, richieste: 0, diversi: 0, nomi: 0, oltre: 0, incN: 0, incP: 0, distanze: [] };
  for (const f of traccia.fotogrammi) {
    const { posati, diversi } = rigioca(f); const m = misuraNomi(f, posati);
    tot.fotogrammi += 1; tot.richieste += f.richieste.length; tot.diversi += diversi;
    tot.nomi += m.nomi; tot.oltre += m.oltre; tot.incN += m.incN; tot.incP += m.incP; tot.distanze.push(...m.distanze);
  }
  tot.distanze.sort((a, b) => a - b);
  return tot;
}
