// @ts-check
/*
 * Secondo giro della cura urgente del computer use (riga 241, giudice v2825, regola R4; revisore, rilievo 4). Il confronto «prima/dopo»
 * di un'azione: la cattura «prima» si prende DOPO `bring_to_front` (il bordo della finestra che diventa attiva cambia i pixel: prima
 * bastava quello per dire «confermata»), e qui il confronto ignora:
 * - una fascia sul bordo della cattura (`BORDO_PX`): il bordo attivo/inattivo e l'ombra della finestra non sono un effetto dell'azione;
 * - un cambio stretto e basso come il cursore di testo che lampeggia (Microsoft Learn, «GetCaretBlinkTime», letto il 27/11/2026: il tempo
 *   lo sceglie la persona; Raymond Chen, The Old New Thing 16/09/2024: 500 ms di serie, non contrattuale): fra la cattura «prima» e
 *   quelle dopo, a 250 e 600 ms, il cursore può accendersi o spegnersi. Un riquadro di pixel cambiati largo al più `CURSORE_LARGO_PX` e
 *   alto al più `CURSORE_ALTO_PX` è il cursore, non lo schermo che cambia.
 * Si decodificano solo i PNG a 8 bit RGB o RGBA senza interlacciamento (W3C, PNG, «Filter Algorithms», letto il 27/11/2026: i cinque
 * filtri None, Sub, Up, Average, Paeth, un byte di filtro per riga, i byte fuori dalla riga valgono 0); un'immagine che non si decodifica
 * (JPEG, il PNG finto delle prove) dà `null` e chi chiama confronta l'impronta.
 * Hermes non confronta i pixel: chiede all'aiutante l'effetto e, se non è confermato, ricattura e controlla prima di riprovare
 * (`hermes-agent-2026-11-27/tools/computer_use/tool.py:480-487`); qui il confronto dà solo un motivo leggibile al modello
 * («schermo-cambiato» / «schermo-uguale»), mai «confermata» (che resta dell'aiutante).
 */
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';

export const BORDO_PX = 8;
export const CURSORE_LARGO_PX = 3;
export const CURSORE_ALTO_PX = 64;
const PIXEL_MASSIMI = 6_000_000; // una cattura più grande del tetto di 1568 px non arriva mai: oltre non si decodifica
const FIRMA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * I pixel di un PNG a 8 bit RGB o RGBA, senza interlacciamento.
 * @param {Buffer} byte
 * @returns {{ larghezza: number, altezza: number, canali: number, dati: Buffer } | null}
 */
export function pixelDaPng(byte) {
  if (!Buffer.isBuffer(byte) || byte.length < 45 || !byte.subarray(0, 8).equals(FIRMA)) return null;
  let o = 8; let larghezza = 0; let altezza = 0; let profondita = 0; let tipo = -1; let interlacciato = -1;
  /** @type {Buffer[]} */
  const idat = [];
  while (o + 8 <= byte.length) {
    const lunghezza = byte.readUInt32BE(o);
    const nome = byte.toString('latin1', o + 4, o + 8);
    const inizio = o + 8;
    if (inizio + lunghezza > byte.length) return null;
    if (nome === 'IHDR') {
      if (lunghezza < 13) return null;
      larghezza = byte.readUInt32BE(inizio); altezza = byte.readUInt32BE(inizio + 4);
      profondita = byte[inizio + 8]; tipo = byte[inizio + 9]; interlacciato = byte[inizio + 12];
    } else if (nome === 'IDAT') idat.push(byte.subarray(inizio, inizio + lunghezza));
    else if (nome === 'IEND') break;
    o = inizio + lunghezza + 4;
  }
  if (profondita !== 8 || interlacciato !== 0 || (tipo !== 2 && tipo !== 6) || !(larghezza > 0) || !(altezza > 0) || idat.length === 0) return null;
  if (larghezza * altezza > PIXEL_MASSIMI) return null;
  const canali = tipo === 6 ? 4 : 3;
  const riga = larghezza * canali;
  let grezzi;
  try { grezzi = inflateSync(Buffer.concat(idat)); } catch { return null; }
  if (grezzi.length < altezza * (riga + 1)) return null;
  const dati = Buffer.alloc(altezza * riga);
  for (let y = 0; y < altezza; y += 1) {
    const filtro = grezzi[y * (riga + 1)];
    const da = y * (riga + 1) + 1; const qui = y * riga; const su = qui - riga;
    for (let i = 0; i < riga; i += 1) {
      const x = grezzi[da + i];
      const a = i >= canali ? dati[qui + i - canali] : 0;
      const b = y > 0 ? dati[su + i] : 0;
      const c = y > 0 && i >= canali ? dati[su + i - canali] : 0;
      let v;
      switch (filtro) {
        case 0: v = x; break;
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        case 4: { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
          v = x + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c)); break; }
        default: return null;
      }
      dati[qui + i] = v & 0xff;
    }
  }
  return { larghezza, altezza, canali, dati };
}

/**
 * Le due catture mostrano lo stesso schermo, a meno del bordo e del cursore che lampeggia? `null` se non si sa (un'immagine che non
 * si decodifica): chi chiama confronta l'impronta.
 *
 * Quinto giro (c), giudice v2843: `zone` sono i rettangoli (pixel della cattura) dove lampeggia un cursore o cambia un'evidenziazione da
 * sola: il campo col fuoco, la casella a discesa che lo contiene, il pulsante appena premuto (il riquadro del fuoco). Lì nessun pixel conta,
 * con MARGINE_ZONA_PX di margine (l'ombra del riquadro). Dal vivo (prova 2 del giro 4) otto «premi» su «Apri» che non chiudevano il
 * dialogo davano «schermo-cambiato» per il solo cursore nel campo «Nome file:» e la sua casella: ora danno «nessun effetto».
 * @param {string} primaBase64
 * @param {string} dopoBase64
 * @param {{ zone?: Array<{x:number,y:number,w:number,h:number}>, soglia?: number }} [opzioni] soglia: fino a quanti pixel cambiati (fuori dalle zone) valgono «uguale»
 * @returns {boolean | null}
 */
export const MARGINE_ZONA_PX = 4;
export function schermateUguali(primaBase64, dopoBase64, { zone = [], soglia = 0 } = {}) {
  if (typeof primaBase64 !== 'string' || typeof dopoBase64 !== 'string') return null;
  if (primaBase64 === dopoBase64) return true;
  const a = pixelDaPng(Buffer.from(primaBase64, 'base64'));
  const b = pixelDaPng(Buffer.from(dopoBase64, 'base64'));
  if (!a || !b) return null;
  if (a.larghezza !== b.larghezza || a.altezza !== b.altezza) return false;
  const w = a.larghezza; const h = a.altezza;
  const fuori = (Array.isArray(zone) ? zone : []).filter((z) => z && [z.x, z.y, z.w, z.h].every(Number.isFinite) && z.w > 0 && z.h > 0)
    .map((z) => ({ x0: z.x - MARGINE_ZONA_PX, y0: z.y - MARGINE_ZONA_PX, x1: z.x + z.w + MARGINE_ZONA_PX, y1: z.y + z.h + MARGINE_ZONA_PX }));
  const inZona = (x, y) => fuori.some((z) => x >= z.x0 && x < z.x1 && y >= z.y0 && y < z.y1);
  let minX = Infinity; let maxX = -1; let minY = Infinity; let maxY = -1; let cambiati = 0;
  for (let y = BORDO_PX; y < h - BORDO_PX; y += 1) {
    for (let x = BORDO_PX; x < w - BORDO_PX; x += 1) {
      if (fuori.length && inZona(x, y)) continue;
      const ia = (y * w + x) * a.canali; const ib = (y * w + x) * b.canali;
      if (a.dati[ia] !== b.dati[ib] || a.dati[ia + 1] !== b.dati[ib + 1] || a.dati[ia + 2] !== b.dati[ib + 2]) {
        cambiati += 1; if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0 || (Number.isFinite(soglia) && soglia > 0 && cambiati <= soglia)) return true; // la soglia: pochi pixel sparsi non sono un effetto
  return maxX - minX + 1 <= CURSORE_LARGO_PX && maxY - minY + 1 <= CURSORE_ALTO_PX;
}

/*
 * Quarto giro, parte 2 (tecnica 3, «impronta di azione, bersaglio, hash della cattura ridotta e titolo»). La cattura RIDOTTA: una griglia
 * di 16×12 celle, ognuna la media della luminosità (a 16 livelli) dei suoi pixel, senza la fascia del bordo. Il cursore che lampeggia e
 * l'ombra del bordo non la cambiano; un dialogo, un testo nuovo o una pagina sì. Un'immagine che non si decodifica dà l'impronta dei byte.
 */
const GRIGLIA_X = 16;
const GRIGLIA_Y = 12;
export function improntaRidotta(base64) {
  if (typeof base64 !== 'string' || !base64) return null;
  const p = pixelDaPng(Buffer.from(base64, 'base64'));
  if (!p || p.larghezza <= 2 * BORDO_PX || p.altezza <= 2 * BORDO_PX) return createHash('sha256').update(base64).digest('hex').slice(0, 24);
  const w = p.larghezza - 2 * BORDO_PX; const h = p.altezza - 2 * BORDO_PX;
  const somme = new Float64Array(GRIGLIA_X * GRIGLIA_Y); const conti = new Uint32Array(GRIGLIA_X * GRIGLIA_Y);
  for (let y = 0; y < h; y += 2) {
    const cy = Math.min(GRIGLIA_Y - 1, Math.floor((y * GRIGLIA_Y) / h));
    for (let x = 0; x < w; x += 2) {
      const i = ((y + BORDO_PX) * p.larghezza + x + BORDO_PX) * p.canali;
      const c = cy * GRIGLIA_X + Math.min(GRIGLIA_X - 1, Math.floor((x * GRIGLIA_X) / w));
      somme[c] += 0.299 * p.dati[i] + 0.587 * p.dati[i + 1] + 0.114 * p.dati[i + 2]; conti[c] += 1;
    }
  }
  const livelli = Array.from(somme, (s, c) => (conti[c] ? Math.floor(s / conti[c] / 16) : 0).toString(16)).join('');
  return createHash('sha256').update(`${p.larghezza}x${p.altezza}:${livelli}`).digest('hex').slice(0, 24);
}
