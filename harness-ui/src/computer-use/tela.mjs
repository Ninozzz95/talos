/*
 * Riga 311 (PC 0.2.10, fase 1): la tela sullo schermo. L'azione `indica_sullo_schermo` del computer use disegna cerchio, riquadro, freccia, scritta
 * ed evidenziatore sopra un elemento UIA (il suo `ref`) o sopra un rettangolo della finestra del compito; `cancella` e `cancella_tutto` li tolgono.
 * Decisione dell'owner 19/12 17:35 (giudice/DECISIONE-OWNER-2026-12-19-1735-TELA-SULLO-SCHERMO.md) e bozzetto approvato (BOZZETTO-TELA-SULLO-SCHERMO-0210.html).
 * ⛔ Disegna e basta: niente mouse, niente tasti, niente primo piano. Lo stesso computer use, quindi la stessa carta del compito e gli stessi livelli d'accesso.
 * ⛔ Limiti dell'owner: scadenza 30 s, al massimo 8 forme, frase del modello al massimo 140 caratteri, sempre in una targhetta «TALOS ·».
 * ⛔ Mai sopra un campo riservato (le maschere di `segnaRiservati`), mai una frase che imita Windows, mai una chiave nella frase.
 * ⛔ La scritta porta il NOME VERO dell'elemento UIA accanto alla frase del modello (una pagina può spingere il modello a indicare il pulsante sbagliato).
 * La pagina che disegna è quella del segno (`segno-finestra.mjs`: per schermo, mouse passante, sempre in cima, esclusa dalle catture).
 */
import { contenitore } from './protezioni.mjs';

export const TIPO_TELA = 'indica_sullo_schermo';
export const EVENTO_TELA = 'talos.computer-use-tela';
export const TELA_MS = 30_000;
export const TELA_FORME_MAX = 8;
export const TELA_FRASE_MAX = 140;
const NOME_MAX = 120;

const FORME = Object.freeze({
  circle: 'cerchio', cerchio: 'cerchio', box: 'riquadro', riquadro: 'riquadro', arrow: 'freccia', freccia: 'freccia',
  label: 'scritta', scritta: 'scritta', highlight: 'evidenziatore', evidenziatore: 'evidenziatore',
  erase: 'cancella', cancella: 'cancella', erase_all: 'cancella_tutto', cancella_tutto: 'cancella_tutto',
});
/* Niente imitazioni del sistema: i nomi di Windows, delle sue finestre di sicurezza e le richieste di credenziali non entrano nella targhetta. */
export const IMITA_SISTEMA = /\b(?:windows\s+security|sicurezza\s+di\s+windows|user\s+account\s+control|controllo\s+dell['’]account|uac|microsoft\s+defender|windows\s+defender|smartscreen|windows\s+update|ctrl\s*\+\s*alt\s*\+\s*(?:del|canc))\b|\b(?:enter|type|insert|inserisci|digita|scrivi)\s+(?:(?:your|la\s+tua|il\s+tuo|qui\s+la|qui\s+il)\s+)?(?:password|passcode|pin|otp|credenziali|credentials)\b/iu;
/* giro 3, cura 4: controlli e formati invisibili (\p{Cf}: larghezza zero, direzione) e i riempitivi hangul che si vedono come spazi */
const CONTROLLO = /[\p{Cc}\p{Cf}\u115F\u1160\u3164\uFFA0\u2800]/gu; // giro 4, cura c: anche U+2800 (braille vuoto), che si vede come uno spazio
/* I sosia più comuni (cirillico e greco) nelle lettere latine: il confronto con IMITA_SISTEMA si fa dopo NFKC e dopo questa tabella. */
const SOSIA = Object.freeze({ а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ї: 'i', ј: 'j', ѕ: 's', ԁ: 'd', һ: 'h', ԛ: 'q', ԝ: 'w', ı: 'i', օ: 'o', ϲ: 'c', ς: 'c', ɪ: 'i', ɑ: 'a', // giro 4, cura c: i sosia senza punto, armeni, greci lunati e fonetici
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X', І: 'I', Ј: 'J', Ѕ: 'S',
  α: 'a', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' });
const piega = (t) => [...t.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFKC')].map((c) => SOSIA[c] ?? c).join('');
/** Una riga pulita: controlli e invisibili diventano spazi, spazi ripetuti uno solo. La stessa pulizia per la frase del modello e per i nomi UIA. */
const unaRiga = (t) => String(t ?? '').replace(CONTROLLO, ' ').replace(/\s+/gu, ' ').trim();
/* giro 4, cura c: trattino, trattino basso e punto separano le parole come uno spazio («Windows-Security», «Windows.Security») */
const separa = (t) => t.replace(/[-_.]/gu, ' ');
const imita = (t) => IMITA_SISTEMA.test(piega(unaRiga(separa(String(t))))) || IMITA_SISTEMA.test(piega(separa(String(t).replace(CONTROLLO, ''))));
/* giro 4, cura c: una parola che mescola il latino col cirillico, il greco o l'armeno è un'imitazione, anche fuori dalla lista (nessuna frase vera lo fa) */
const LATINO = /\p{Script=Latin}/u; const ALTRE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}\p{Script=Lisu}\p{Script=Coptic}\p{Script=Canadian_Aboriginal}]/u; // giro 6: anche cherokee, lisu, copto e sillabe canadesi, che sembrano latine
const mescola = (t) => (String(t).replace(CONTROLLO, '').normalize('NFKD').replace(/\p{M}/gu, '').match(/\p{L}+/gu) ?? []).some((w) => LATINO.test(w) && ALTRE.test(w));

const numero = (x) => typeof x === 'number' && Number.isFinite(x);
const rettangolo = (r) => (r && numero(r.x) && numero(r.y) && numero(r.w) && numero(r.h) && r.w > 0 && r.h > 0 ? { x: r.x, y: r.y, w: r.w, h: r.h } : null);
const siToccano = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function taglia(a, b) {
  const x = Math.max(a.x, b.x); const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x; const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } : null;
}
const nomeVero = (e) => ({ ruolo: (unaRiga(e.ruolo) || 'altro').slice(0, 30), nome: unaRiga(e.nome).slice(0, NOME_MAX) });
/** L'elemento UIA più piccolo che contiene il rettangolo `r` (un punto se `w` e `h` sono 0, come il clic di `attrezzo.mjs`: il bordo destro e quello basso esclusi), o null. */
export function piuPiccoloChe(elementi, r) {
  const dentro = (elementi ?? []).filter((e) => { const q = e?.rettangolo; return q && r.x >= q.x && r.y >= q.y && r.x < q.x + q.w && r.y < q.y + q.h && r.x + r.w <= q.x + q.w && r.y + r.h <= q.y + q.h; });
  return dentro.sort((a, b) => a.rettangolo.w * a.rettangolo.h - b.rettangolo.w * b.rettangolo.h)[0] ?? null;
}
const segreto = (e) => e?.riservato === true || e?.oscurato === true || e?.sensibile === true;

/** La frase del modello: una riga, senza caratteri di controllo né di direzione, al più 140 caratteri. `null` = nessuna frase. */
export function fraseDellaTela(testo) {
  if (testo === undefined || testo === null) return { frase: null };
  if (typeof testo !== 'string') return { rifiuto: 'text must be a string' };
  const una = unaRiga(testo);
  if (!una) return { frase: null };
  if ([...una].length > TELA_FRASE_MAX) return { rifiuto: `text is longer than ${TELA_FRASE_MAX} characters` };
  if (imita(testo)) return { rifiuto: 'text looks like a Windows message; say it in your own words, never as Windows' };
  if (mescola(testo)) return { rifiuto: 'text mixes alphabets inside one word; write it in one alphabet' };
  return { frase: una };
}

/**
 * L'ancora della forma: l'elemento UIA (`ref`, con ruolo e nome veri) o un rettangolo in pixel della cattura dentro la finestra del compito.
 * `daPixel(p)` converte un punto della cattura in pixel dello schermo (la stessa conversione del clic in `attrezzo.mjs`).
 */
export function ancoraDellaTela(a, { elementi = [], finestra = null, app = null, titolo = null, daPixel = null } = {}) {
  const riservati = elementi.filter((e) => segreto(e) && rettangolo(e.rettangolo));
  const zona = rettangolo(finestra);
  if (typeof a.ref === 'string') {
    const e = elementi.find((x) => x.ref === a.ref) ?? null;
    if (!e) return { rifiuto: `${a.ref} is not on the screen you just read` };
    if (segreto(e)) return { rifiuto: 'that element is a hidden field; TALOS never draws on it' };
    const r = rettangolo(e.rettangolo);
    if (!r) return { rifiuto: `${a.ref} has no position on the screen` };
    const dentro = zona ? taglia(r, zona) : r;
    if (!dentro) return { rifiuto: `${a.ref} is outside the window of the task` };
    if (riservati.some((x) => siToccano(dentro, x.rettangolo))) return { rifiuto: 'that place covers a hidden field; TALOS never draws on it' };
    return { rettangolo: dentro, nome: nomeVero(e) };
  }
  const p = rettangolo(a.rect);
  if (!p) return { rifiuto: 'give "ref" (an element) or "rect" {x,y,w,h} in screenshot pixels' };
  if (!zona || typeof daPixel !== 'function') return { rifiuto: 'no window of the task was read: use "ref"' };
  const a1 = daPixel({ x: p.x, y: p.y }); const a2 = daPixel({ x: p.x + p.w, y: p.y + p.h });
  const r = a1 && a2 ? rettangolo({ x: a1.x, y: a1.y, w: a2.x - a1.x, h: a2.y - a1.y }) : null;
  const dentro = r ? taglia(r, zona) : null;
  if (!dentro) return { rifiuto: 'that rect is outside the window of the task' };
  if (riservati.some((x) => siToccano(dentro, x.rettangolo))) return { rifiuto: 'that place covers a hidden field; TALOS never draws on it' };
  const sotto = piuPiccoloChe(elementi, dentro); // giro 3, cura 2: l'elemento più piccolo che contiene il rettangolo, la stessa ricerca del clic
  /* giro 4, cura b: un contenitore (il Document, un pannello: la regola di `protezioni.mjs`) non nomina niente, quindi conta come «nessun elemento» */
  if (sotto && !contenitore(sotto, elementi)) return { rettangolo: dentro, nome: nomeVero(sotto) };
  const chi = [app, titolo].map(unaRiga).filter(Boolean).join(' · ');
  return { rettangolo: dentro, nome: { ruolo: 'finestra', nome: (chi || 'window').slice(0, NOME_MAX) }, senzaFrase: true }; // nessun elemento: la frase del modello non si mostra
}

/**
 * La tela di un computer use. `emetti(nome, dati)` manda l'evento alla pagina del segno (canale della bolla); ogni cambio manda TUTTE le forme rimaste,
 * ognuna coi millisecondi che le restano: una pagina che perde un messaggio si rimette al successivo, e scade da sola.
 */
export function creaTela({ emetti, adesso = () => Date.now(), timer = { setTimeout, clearTimeout }, ms = TELA_MS, massimo = TELA_FORME_MAX,
  siVede = () => globalThis.process?.env?.TALOS_SEGNO_ACCESO === '1', // giro 3, cura 6: il guscio dice se il segno si vede (anche a ogni cambio)
  guscio = typeof globalThis.process?.send === 'function' ? globalThis.process : null } = {}) { // giro 4: il canale col guscio, solo nel server figlio dell'app
  const forme = new Map();
  let contatore = 0; let chiusa = false; let viva = false;
  /* Giro 4 (owner 20/12, «X subito nella 0.2.10»): finché ci sono disegni il guscio lo sa (`{ tipo: 'tela', viva }`: solo allora la X prende il clic) e questa
     tela ascolta `{ tipo: 'tela-togli' }`, cioè la X premuta: la stessa `cancellaTutto` di Esc e Stop. Senza disegni nessun ascoltatore resta appeso. */
  const dalGuscio = (m) => { if (m?.tipo === 'tela-togli' && !chiusa) cancellaTutto(); };
  const segnala = () => {
    const ora = forme.size > 0 && !chiusa;
    if (!guscio || ora === viva) return;
    viva = ora;
    try { if (ora) guscio.on('message', dalGuscio); else guscio.removeListener('message', dalGuscio); guscio.send({ tipo: 'tela', viva: ora }, () => {}); } catch { /* il guscio è andato */ }
  };
  const manda = () => {
    const ora = adesso();
    try {
      emetti(EVENTO_TELA, { forme: [...forme.values()].map(({ id, tipo, rettangolo: r, frase, nome, scade }) => ({ id, tipo, rettangolo: r, frase, nome, restanti: Math.max(0, scade - ora) })) });
    } catch { /* evento perso: la pagina scade da sola */ }
    segnala();
  };
  const togli = (id) => { const f = forme.get(id); if (!f) return false; timer.clearTimeout(f.orologio); forme.delete(id); return true; };
  const svuota = () => { let tolte = 0; for (const id of [...forme.keys()]) if (togli(id)) tolte += 1; return tolte; };

  /** Un'azione `indica_sullo_schermo` del modello; restituisce la riga per il modello (mai un'eccezione). */
  function esegui(a, contesto = {}) {
    if (chiusa) return 'Drawing refused: the task is over.';
    const tipo = FORME[typeof a?.shape === 'string' ? a.shape.trim().toLowerCase() : ''] ?? null;
    if (!tipo) return 'Drawing refused: "shape" is one of circle, box, arrow, label, highlight, erase, erase_all.';
    if (tipo === 'cancella_tutto') { const n = svuota(); manda(); return `Erased ${n} drawing(s).`; }
    if (tipo === 'cancella') {
      if (!togli(String(a.id ?? ''))) return `Nothing to erase: ${JSON.stringify(String(a.id ?? '').slice(0, 20))} is not on the screen.`;
      manda(); return `Erased ${a.id}.`;
    }
    if (forme.size >= massimo) return `Drawing refused: at most ${massimo} drawings at once; erase one first.`;
    const f = fraseDellaTela(a.text);
    if (f.rifiuto) return `Drawing refused: ${f.rifiuto}.`;
    if (f.frase && typeof contesto.conChiave === 'function' && contesto.conChiave(f.frase)) return 'Drawing refused: text holds a secret.';
    if (tipo === 'scritta' && !f.frase) return 'Drawing refused: a label needs "text".';
    const ancora = ancoraDellaTela(a, contesto);
    if (ancora.rifiuto) return `Drawing refused: ${ancora.rifiuto}.`;
    if (ancora.senzaFrase && tipo === 'scritta') return 'Drawing refused: no element is under that rect, and a label needs one; use "ref".';
    const frase = ancora.senzaFrase ? null : f.frase;
    contatore += 1;
    const id = `t${contatore}`;
    const orologio = timer.setTimeout(() => { if (togli(id)) manda(); }, ms);
    orologio?.unref?.();
    forme.set(id, { id, tipo, rettangolo: ancora.rettangolo, frase, nome: ancora.nome, scade: adesso() + ms, orologio });
    manda();
    return `Drew ${tipo === 'cerchio' ? 'a circle' : tipo === 'riquadro' ? 'a box' : tipo === 'freccia' ? 'an arrow' : tipo === 'scritta' ? 'a label' : 'a highlight'} `
      + `${id} on ${ancora.nome.ruolo} ${JSON.stringify(ancora.nome.nome)}${f.frase && !frase ? ' (no element is there, so your text was not shown)' : ''}; `
      + (siVede() ? `the person sees it for ${Math.round(ms / 1000)} s.` : 'the TALOS mark is off or hidden, so the person does NOT see it: say it in words.') + ' Nothing was clicked.';
  }
  /** Stop, Esc (pausa) o fine del compito: tutto via, subito. */
  function chiudi() { chiusa = true; svuota(); manda(); }
  function cancellaTutto() { if (svuota() > 0) manda(); }
  return { esegui, chiudi, cancellaTutto, quante: () => forme.size };
}

/** La riga del prompt del computer use per l'azione della tela (in `attrezzo.mjs`, prima di Impostazioni di Windows). */
export const RIGA_TELA = '{"type":"indica_sullo_schermo","shape":"circle","ref":"e4","text":"short words"} only SHOWS the person where something is (shape: circle, box, arrow, label, highlight; or "rect":{"x":0,"y":0,"w":0,"h":0} in screenshot pixels; erase with "id", erase_all): it never clicks, 30 s, 8 at most, 140 characters.';

/** La conversione del clic di `attrezzo.mjs`: un punto della cattura nei pixel dello schermo (bordi della finestra, cattura ridotta, scala dell'immagine). */
export function daPixelDi(finestra, immagine) {
  return (p) => {
    const b = finestra?.bounds;
    const k = finestra?.larghezzaCattura && b?.width ? b.width / finestra.larghezzaCattura : 1;
    const sc = immagine?.scala ?? 1;
    return { x: (b?.x ?? 0) + p.x * sc * k, y: (b?.y ?? 0) + p.y * sc * k };
  };
}

/**
 * L'aggancio in `attrezzo.mjs`: avvolge l'`emetti` dell'ospite e restituisce `[emetti, tela]`. Pausa (Esc), fermato (Stop) ed esito svuotano la tela
 * DOPO l'evento, come prima. `tela.lascia(a, avvisi, { s, finestra, immagine, conChiave })` prende l'azione della tela prima del ciclo (la disegna e
 * mette la riga per il modello negli avvisi) e lascia passare le altre: la stessa carta del compito e gli stessi livelli d'accesso del computer use.
 */
export function conLaTela(eventi, emettiBase, opzioni = {}) {
  const tela = creaTela({ emetti: (n, d) => emettiBase(n, d), ...opzioni });
  const svuotano = new Set([eventi?.pausa, eventi?.fermato, eventi?.esito].filter(Boolean));
  const emetti = (nome, dati) => { emettiBase(nome, dati); if (svuotano.has(nome)) tela.cancellaTutto(); };
  const lascia = (a, avvisi, { s = null, finestra = null, immagine = null, conChiave = null } = {}) => {
    if (a?.type !== TIPO_TELA) return true;
    avvisi.push(tela.esegui(a, { elementi: s?.elementi ?? [], finestra: s?.finestra ?? null, app: s?.app, titolo: s?.titolo, conChiave, daPixel: daPixelDi(finestra, immagine) }));
    return false;
  };
  return [emetti, { ...tela, lascia }];
}
