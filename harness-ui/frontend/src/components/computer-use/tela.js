/*
 * Riga 311 (PC 0.2.10, fase 1): la tela sullo schermo, nella pagina del segno (una finestra per schermo, mouse passante, sempre in cima, esclusa dalle catture:
 * `desktop/segno-finestra.mjs`). Copiata dal bozzetto approvato (giudice/bozzetti/BOZZETTO-TELA-SULLO-SCHERMO-0210.html: `.tela`, `.alone`, `.tratto`,
 * `.evid`, `.scritta`, `.pillola`, e le funzioni `cerchio`, `riquadro`, `evidenzia`, `freccia`, `frecciaDa`, `scritta`).
 * ⛔ Si legge per forma, come ogni ingresso del canale: al più 8 forme, frase al più 140 caratteri, 30 s al massimo; il resto si scarta.
 * ⛔ Solo `textContent`, mai HTML del modello. Niente prende il mouse (`pointer-events:none`) tranne la X della pillola (giro 4, owner 20/12 «X subito nella
 *   0.2.10»): entrando e uscendo la pagina lo dice al guscio (`x.sopra`, `x.fuori`: solo lì la finestra prende il clic), il clic chiama `talosTela.togli()`
 *   del preload minimo (`desktop/segno-preload.cjs`), che toglie tutti i disegni come Esc.
 * ⛔ Pausa (Esc), Stop ed esito tolgono tutto subito.
 */
import { rettangoloLocale } from './segno.js';
import areaComputer from '../../i18n/testi/computer-segno.js'; // le frasi della pillola, dall'area `computer`, come il segno (FE-072)

export const EVENTO_TELA = 'talos.computer-use-tela';
export const TELA_MS = 30_000;
export const TELA_FORME_MAX = 8;
export const TELA_FRASE_MAX = 140;
const TIPI = new Set(['cerchio', 'riquadro', 'freccia', 'scritta', 'evidenziatore']);
const SPEGNE = new Set(['talos.computer-use-pausa', 'talos.computer-use-fermato', 'talos.computer-use-esito']);
const NS = 'http://www.w3.org/2000/svg';
const oggetto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const numero = (x) => typeof x === 'number' && Number.isFinite(x);
const testo = (x, max) => (typeof x === 'string' && x.trim() ? [...x.replace(/[\p{Cc}\p{Cf}\u115F\u1160\u3164\uFFA0]/gu, ' ').trim()].slice(0, max).join('') : null);

/** Una forma del canale, o null. */
export function leggiForma(f) {
  if (!oggetto(f) || !TIPI.has(f.tipo) || typeof f.id !== 'string' || !/^t\d{1,6}$/u.test(f.id)) return null;
  const r = f.rettangolo;
  if (!oggetto(r) || ![r.x, r.y, r.w, r.h].every(numero) || r.w <= 0 || r.h <= 0) return null;
  if (!oggetto(f.nome) || typeof f.nome.nome !== 'string' || typeof f.nome.ruolo !== 'string') return null; // senza il nome vero non si disegna
  const frase = f.frase === null || f.frase === undefined ? null : testo(f.frase, TELA_FRASE_MAX);
  if (f.tipo === 'scritta' && !frase) return null;
  const restanti = numero(f.restanti) ? Math.min(Math.max(f.restanti, 0), TELA_MS) : TELA_MS;
  return { id: f.id, tipo: f.tipo, rettangolo: { x: r.x, y: r.y, w: r.w, h: r.h }, frase, nome: { ruolo: testo(f.nome.ruolo, 30) ?? '', nome: testo(f.nome.nome, 120) ?? '' }, restanti };
}

/** Lo stato della tela dopo un messaggio già letto dal canale: `{ forme }`. */
export function riduciTela(stato, m) {
  if (!oggetto(m) || m.tipo !== 'evento' || !oggetto(m.evento)) return stato;
  const { name, value } = m.evento;
  if (SPEGNE.has(name)) return { forme: [] };
  if (name !== EVENTO_TELA || !oggetto(value) || !Array.isArray(value.forme)) return stato;
  return { forme: value.forme.slice(0, TELA_FORME_MAX).map(leggiForma).filter(Boolean) };
}

/* giro 4, cura d: il nome UIA sempre tra virgolette, e le sue virgolette non chiudono le nostre: la pagina non prende in prestito la voce di TALOS */
const traVirgolette = (n) => `«${String(n).replace(/[«»]/gu, (c) => (c === '«' ? '‹' : '›'))}»`;
/* Giro 3, cura 1: la targhetta resta dentro lo schermo. Margine, larghezza massima e misure stimate dai font del bozzetto (13px la frase, 11px il nome). */
const MARGINE = 8; const LARGA = 360;
function postoDellaTarga({ r, alto, basso, W, H, frase, nome }) {
  const stima = Math.max(120, Math.min(LARGA, 18 + Math.max(7.2 * [...`TALOS · ${frase ?? ''}`].length, 6.4 * [...nome].length)));
  const ax = Math.min(Math.max(r.x + r.w, MARGINE), W - MARGINE);
  const aSinistra = ax - MARGINE >= stima; // di serie a sinistra dell'angolo destro (il bozzetto); senza posto si gira a destra
  const left = aSinistra ? ax : Math.max(MARGINE, Math.min(r.x, W - MARGINE - stima));
  const larga = Math.max(0, Math.min(LARGA, aSinistra ? ax - MARGINE : W - MARGINE - left));
  const alta = 6 + 18 + 15 * Math.min(4, Math.max(1, Math.ceil((6.4 * [...nome].length) / Math.max(1, larga - 18))));
  const sopra = alto - 18 - alta >= MARGINE; // di serie sopra (il bozzetto); senza posto si gira sotto
  const top = sopra ? Math.min(alto - 18, H - MARGINE) : Math.max(MARGINE, Math.min(basso + 18, H - MARGINE - alta));
  return { left, top, larga, classi: `${aSinistra ? '' : ' scritta--destra'}${sopra ? '' : ' scritta--sotto'}` };
}

/** Il disegno di questo schermo: svg delle forme, targhette, pillola. `forme` in pixel fisici globali; `schermo` come `leggiSchermo`. */
export function disegnaTela({ document: doc, schermo, forme, lingua = 'it', primo = true, x = null }) {
  const strato = doc.createElement('div');
  strato.className = 'tela-strato';
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'tela');
  strato.append(svg);
  const nodo = (tag, a, padre) => { const e = doc.createElementNS(NS, tag); for (const k of Object.keys(a)) e.setAttribute(k, String(a[k])); padre.append(e); return e; };
  const gruppo = (cls) => nodo('g', { class: `forma forma--${cls} entra` }, svg);
  const doppio = (g, tag, a) => { nodo(tag, { ...a, class: 'alone' }, g); nodo(tag, { ...a, class: 'tratto' }, g); };
  if (!schermo) return { nodo: strato, qui: 0 };
  const W = schermo.fw / schermo.scala; const H = schermo.fh / schermo.scala;
  let qui = 0;
  for (const f of forme) {
    const r = rettangoloLocale(f.rettangolo, schermo);
    if (r.x + r.w < 0 || r.y + r.h < 0 || r.x > W || r.y > H) continue; // la forma è su un altro schermo
    qui += 1;
    const cx = r.x + r.w / 2; const cy = r.y + r.h / 2;
    let bordo = { cx, cy, rx: r.w / 2, ry: r.h / 2, box: true };
    if (f.tipo === 'cerchio') { bordo = { cx, cy, rx: r.w / 2 + 15, ry: r.h / 2 + 9 }; doppio(gruppo('cerchio'), 'ellipse', bordo); }
    else if (f.tipo === 'riquadro') { doppio(gruppo('riquadro'), 'rect', { x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12, rx: 10 }); bordo = { cx, cy, rx: r.w / 2 + 6, ry: r.h / 2 + 6, box: true }; }
    else if (f.tipo === 'evidenziatore') {
      const g = gruppo('evidenziatore');
      nodo('rect', { x: r.x - 4, y: r.y - 2, width: r.w + 8, height: r.h + 4, rx: 3, class: 'evid' }, g);
      nodo('line', { x1: r.x - 4, y1: r.y + r.h + 3, x2: r.x + r.w + 4, y2: r.y + r.h + 3, class: 'evid-riga' }, g);
    } else if (f.tipo === 'freccia') {
      // dal bozzetto (`frecciaDa`): parte in alto a sinistra dell'elemento (o a destra, se lì non c'è posto) e si ferma sul suo bordo
      const a = { x: cx - 150 < 8 ? cx + 150 : cx - 150, y: cy - 90 < 8 ? cy + 90 : cy - 90 };
      const an = Math.atan2(a.y - cy, a.x - cx);
      let b = { x: cx + (bordo.rx + 9) * Math.cos(an), y: cy + (bordo.ry + 9) * Math.sin(an) };
      b = { x: Math.max(cx - bordo.rx - 9, Math.min(cx + bordo.rx + 9, b.x)), y: Math.max(cy - bordo.ry - 9, Math.min(cy + bordo.ry + 9, b.y)) };
      const g = gruppo('freccia'); const dx = b.x - a.x; const dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1;
      const c = { x: (a.x + b.x) / 2 - dy / L * L * 0.16, y: (a.y + b.y) / 2 + dx / L * L * 0.16 };
      let ux = b.x - c.x; let uy = b.y - c.y; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
      doppio(g, 'path', { d: `M${a.x},${a.y} Q${c.x},${c.y} ${b.x - ux * 8},${b.y - uy * 8}` });
      const p = nodo('g', { class: 'punta' }, g);
      const pts = `${b.x},${b.y} ${b.x - ux * 15 - uy * 8},${b.y - uy * 15 + ux * 8} ${b.x - ux * 15 + uy * 8},${b.y - uy * 15 - ux * 8}`;
      nodo('polygon', { points: pts, class: 'alone' }, p); nodo('polygon', { points: pts, class: 'tratto' }, p);
    }
    // la targhetta «TALOS ·»: la frase del modello e, sotto, il NOME VERO dell'elemento (mai solo il testo del modello)
    const scritto = `${f.nome.ruolo}: ${traVirgolette(f.nome.nome)}`;
    const posto = postoDellaTarga({ r, alto: f.tipo === 'cerchio' ? cy - bordo.ry : r.y, basso: f.tipo === 'cerchio' ? cy + bordo.ry : r.y + r.h, W, H, frase: f.frase, nome: scritto });
    const targa = doc.createElement('div');
    targa.className = `scritta entra${posto.classi}`;
    targa.dataset.forma = f.id;
    const riga = doc.createElement('div'); riga.className = 'scritta__riga'; // «TALOS ·» intera, poi la frase che si taglia con l'ellissi
    const frase = doc.createElement('span'); frase.className = 'scritta__frase'; frase.textContent = f.frase ?? '';
    riga.append(frase);
    const nome = doc.createElement('small'); nome.className = 'scritta__nome'; nome.textContent = scritto; // il nome vero va a capo, mai tagliato
    targa.append(riga, nome);
    targa.style.left = `${Math.round(posto.left)}px`;
    targa.style.top = `${Math.round(posto.top)}px`;
    targa.style.maxWidth = `${Math.floor(posto.larga)}px`;
    strato.append(targa);
  }
  if (qui && primo) {
    const t = areaComputer[lingua === 'it' ? 'it' : 'en'];
    const [chi, togli, etichetta] = [t['canvas.pointing'], t['canvas.escToClear'], t['canvas.clearAll']];
    const p = doc.createElement('div'); p.className = 'pillola entra';
    const s1 = doc.createElement('span'); s1.textContent = chi;
    const s2 = doc.createElement('span'); s2.textContent = '·';
    const s3 = doc.createElement('span'); const k = doc.createElement('kbd'); k.textContent = 'Esc'; s3.append(k, ` ${togli}`);
    p.append(s1, s2, s3);
    /* la X del bozzetto (`pillola`: `<button aria-label="Togli tutti i disegni">✕</button>`): l'unico punto che prende il mouse */
    if (x) { // senza il guscio (nessun canale) una X morta non si disegna
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'pillola__x'; b.setAttribute('aria-label', etichetta); b.textContent = '✕';
      b.addEventListener('mouseenter', () => x.sopra());
      b.addEventListener('mouseleave', () => x.fuori());
      b.addEventListener('click', () => x.togli());
      p.append(b);
    }
    strato.append(p);
  }
  return { nodo: strato, qui };
}

/** La tela viva della pagina del segno: ascolta il canale, ridisegna, scade da sola. */
export function creaTela({ document: doc, canale, schermo, leggi, timer, lingua = () => 'it', ridotto = false, x = null }) {
  let stato = { forme: [] };
  const radice = doc.createElement('div');
  radice.className = `tela-radice${ridotto ? ' reduce-motion' : ''}`;
  const orologi = new Map();
  const ferma = () => { for (const o of orologi.values()) timer.clearTimeout(o); orologi.clear(); };
  /* giro 4: il mouse sopra la X lo sa il guscio; ridisegnando la X vecchia sparisce senza `mouseleave`, quindi prima si torna passanti */
  let sopra = false;
  const xViva = x && { sopra: () => { if (sopra) return; sopra = true; x.sopra(); }, fuori: () => { sopra = false; x.fuori(); }, togli: () => { sopra = false; x.togli(); } };
  /* prova dal vivo 21/12: col mouse FERMO Chromium non ricalcola lo `:hover` quando la X arriva sotto di lui. La pagina tiene l'ultima posizione nota
     (con la finestra passante i movimenti arrivano lo stesso, `forward`) e ricontrolla dopo ogni ridisegno, al fotogramma dopo e a fine animazione */
  let mouse = null;
  const sottoIlMouse = (b) => {
    if (mouse && typeof doc.elementFromPoint === 'function') { const e = doc.elementFromPoint(mouse.x, mouse.y); return !!e && b.contains(e); }
    return b.matches(':hover');
  };
  const ricontrolla = () => {
    if (!xViva) return;
    const b = radice.querySelector('.pillola__x');
    const qui = !!b && sottoIlMouse(b);
    if (qui && !sopra) xViva.sopra(); else if (!qui && sopra && mouse) xViva.fuori(); // uscita di un salto, senza `mouseleave`
  };
  const muovi = (e) => { mouse = { x: e.clientX, y: e.clientY }; ricontrolla(); };
  const fotogramma = (f) => { const v = doc.defaultView; if (typeof v?.requestAnimationFrame === 'function') v.requestAnimationFrame(f); };
  if (xViva) { doc.addEventListener?.('mousemove', muovi, true); radice.addEventListener?.('animationend', ricontrolla); }
  const mostra = () => {
    if (sopra) xViva.fuori();
    const { nodo, qui } = disegnaTela({ document: doc, schermo, forme: stato.forme, lingua: lingua(), x: xViva });
    radice.replaceChildren(nodo);
    /* giro 6: col mouse fermo sulla X ridisegnata, o sulla X appena comparsa, nessun `mouseenter`: senza questo la finestra resterebbe passante */
    if (xViva && nodo.querySelector('.pillola__x')) { ricontrolla(); fotogramma(ricontrolla); }
    doc.body?.classList.toggle('tela-attiva', qui > 0); // un solo avviso: la pillola; il bordo «guarda» resta sottile e senza scritta
  };
  const scade = (id) => { orologi.delete(id); stato = { forme: stato.forme.filter((g) => g.id !== id) }; mostra(); }; // gli altri orologi restano: nessuna forma vive oltre i suoi 30 s
  const disegna = () => {
    ferma();
    mostra();
    for (const f of stato.forme) orologi.set(f.id, timer.setTimeout(() => scade(f.id), f.restanti));
  };
  const ascolta = (e) => { const m = leggi(e?.data); if (!m) return; const dopo = riduciTela(stato, m); if (dopo !== stato) { stato = dopo; disegna(); } };
  /* lo STESSO canale del segno e lo stesso ascoltatore: chi c'era prima (il segno) riceve per primo e come prima, poi la tela */
  const prima = typeof canale.onmessage === 'function' ? canale.onmessage : null;
  canale.onmessage = prima ? (e) => { prima(e); ascolta(e); } : ascolta;
  return {
    nodo: radice,
    stato: () => stato,
    moto(r) { radice.classList.toggle('reduce-motion', r === true); },
    chiudi() { canale.onmessage = prima; ferma(); stato = { forme: [] }; if (sopra) xViva.fuori(); if (xViva) doc.removeEventListener?.('mousemove', muovi, true); radice.replaceChildren(); }, // il segno resta in ascolto
  };
}
