/*
 * La barra del computer use si toglie da sola da sotto le mani del modello (0.2.10). La barra sta sopra a tutto e prende i clic: se TALOS deve premere un
 * pulsante che le sta sotto, il clic colpirebbe la barra, o il compito si fermerebbe con «sopra-talos». Prima di ogni input fisico il server dice dove va a
 * finire (`{ tipo: 'cu-barra', id, evita }`, `src/computer-use/barra-fuori-strada.mjs`); qui la barra va in un posto libero dello stesso schermo e solo dopo
 * si risponde. Se non c'è posto si nasconde per quella sola azione e torna a `{ finita: true }`, o da sola dopo `RITORNO_MS`. Esc ferma sempre: è
 * dell'aiutante, non della barra.
 *
 * Gli altri: UI-TARS tiene la sua scheda in un angolo fisso (`apps/ui-tars/src/main/window/ScreenMarker.ts:169`) e non la sposta mai; Hermes toglie l'app
 * intera (`apps/desktop/electron/main.ts:12684`). Qui si muove solo la barra, solo se copre, e «Ferma» resta sotto gli occhi.
 *
 * ⛔ Due misure diverse: `evita` è in PIXEL FISICI (come l'aiutante), le finestre di Electron sono in DIP. Si confronta sempre in fisici, con la conversione
 *   del sistema (`fisico`), perché a 125, 150 e 200% e con schermi di scala diversa i numeri non coincidono.
 */

/** Pixel fisici fra la barra e il bersaglio. */
export const SPAZIO = 8;
/** Un bersaglio più grande di ogni posto libero (un campo a tutta finestra): il clic va al suo centro, basta lasciare libero quello, con questo raggio. */
export const RAGGIO_CENTRO = 24;
export const RITORNO_MS = 30_000;
const MARGINE = 24; // DIP, come `MISURA_BOLLA.margine`
const TOLLERANZA = 2; // DIP: a scale non intere Windows arrotonda

/** `evita` dal server, letto per forma: `{ x, y, w, h, ovunque }` o `null`. */
export function leggiZona(z) {
  if (!z || typeof z !== 'object') return null;
  const { x, y, w, h } = z;
  if (![x, y, w, h].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6) || w < 0 || h < 0) return null;
  return { x, y, w, h, ovunque: z.ovunque === true };
}

const tocca = (r, z, spazio) => r.x < z.x + z.w + spazio && r.x + r.width > z.x - spazio && r.y < z.y + z.h + spazio && r.y + r.height > z.y - spazio;
const vicini = (a, b) => Boolean(a && b) && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= TOLLERANZA);
const fra = (n, minimo, massimo) => Math.max(minimo, Math.min(n, massimo));

/** I posti dove la barra può stare, in DIP: prima il suo, poi in alto e in basso al centro, poi gli angoli. */
export function postiPossibili({ width, height }, area, casa = null) {
  const sinistra = area.x + MARGINE; const destra = area.x + area.width - MARGINE - width; const centro = area.x + (area.width - width) / 2;
  const alto = area.y + MARGINE; const basso = area.y + area.height - MARGINE - height;
  return [...(casa ? [[casa.centro - width / 2, casa.fondo - height]] : []), [centro, alto], [centro, basso], [sinistra, alto], [destra, alto], [sinistra, basso], [destra, basso]]
    .map(([x, y]) => ({ x: Math.round(fra(x, area.x, area.x + area.width - width)), y: Math.round(fra(y, area.y, area.y + area.height - height)), width, height }));
}

/** Dove mettere la barra perché non copra `zona`: i confini di adesso se vanno già bene, altri, o `null` se nessun posto va bene. */
export function scegliPosto({ attuali, area, casa = null, zona, fisico }) {
  const posti = [attuali, ...postiPossibili(attuali, area, casa)];
  const libero = posti.find((r) => !tocca(fisico(r), zona, SPAZIO));
  if (libero || zona.ovunque) return libero ?? null;
  const centro = { x: zona.x + zona.w / 2, y: zona.y + zona.h / 2, w: 0, h: 0 };
  return posti.find((r) => !tocca(fisico(r), centro, RAGGIO_CENTRO)) ?? null;
}

/**
 * @param {{ finestra: () => any, area: (confini: object) => object, fisico: (finestra: any, confini: object) => object, appari: (finestra: any) => void, ritornoMs?: number }} o
 *   `appari`: mostra la barra senza rubare il fuoco (`bolla-finestra.mjs`, che ricontrolla la protezione dalle foto).
 */
export function creaScansa({ finestra, area, fisico, appari, ritornoMs = RITORNO_MS }) {
  let corrente = null; // l'azione in corso: { id, zona }
  let nascosta = false; // tolta di mezzo da qui, per quell'azione
  let casa = null; // il posto della persona, prima del primo spostamento: { centro, fondo }
  let nostro = null; // i confini messi da qui: non si salvano come scelta della persona
  let timer = null;

  const viva = () => { const w = finestra(); return w && !w.isDestroyed() ? w : null; };
  const postoDi = (b) => ({ centro: b.x + b.width / 2, fondo: b.y + b.height });

  function metti(w, confini) {
    casa ??= postoDi(w.getBounds());
    w.setBounds(confini);
    nostro = w.getBounds();
    const qui = postoDi(nostro);
    if (Math.abs(qui.centro - casa.centro) <= TOLLERANZA && Math.abs(qui.fondo - casa.fondo) <= TOLLERANZA) casa = null; // tornata a casa
  }

  /** ⇒ la barra, dov'è adesso o dopo uno spostamento, non copre il bersaglio. Si rilegge il posto vero: il sistema può averlo cambiato. */
  function fattiInLa(w) {
    if (!corrente) return true;
    const scegli = () => { const attuali = w.getBounds(); return { attuali, posto: scegliPosto({ attuali, area: area(attuali), casa, zona: corrente.zona, fisico: (r) => fisico(w, r) }) }; };
    const { attuali, posto } = scegli();
    if (!posto) return false;
    if (vicini(posto, attuali)) return true;
    metti(w, posto);
    const dopo = scegli();
    return Boolean(dopo.posto) && vicini(dopo.posto, dopo.attuali);
  }

  function chiudiAzione() {
    clearTimeout(timer); timer = null; corrente = null;
    if (!nascosta) return;
    nascosta = false;
    const w = viva();
    if (w) appari(w);
  }

  return {
    /** Prima dell'input. ⇒ vero quando la barra non può più prendere il clic. */
    evita(id, zona) {
      clearTimeout(timer);
      corrente = { id, zona };
      timer = setTimeout(chiudiAzione, ritornoMs); timer.unref?.();
      const w = viva();
      if (!w || !w.isVisible() || fattiInLa(w)) return true;
      w.hide(); nascosta = true;
      return !w.isVisible();
    },
    /** L'input è partito (o non partirà): la barra nascosta torna. Una fine vecchia non tocca l'azione di adesso. */
    finita(id) { if (corrente && corrente.id === id) chiudiAzione(); },
    /** Il server è uscito: nessuno dirà «finita». */
    abbandona: chiudiAzione,
    /** Chi vuole mostrarla (pagina pronta, scorciatoia) a metà di un'azione: solo dove non copre; altrimenti la mostra la fine dell'azione. */
    puoComparire(w) {
      if (nascosta) return false;
      if (fattiInLa(w)) return true;
      nascosta = true;
      return false;
    },
    /** La pagina ha cambiato misura: `nuovi` tiene fermo il fondo, ma una barra spostata in alto cresce verso il basso. Cresciuta sopra il bersaglio, si riscansa. */
    ridimensiona(w, attuali, nuovi) {
      const a = area(attuali);
      const inAlto = casa !== null && attuali.y + attuali.height / 2 < a.y + a.height / 2;
      const confini = inAlto ? { ...nuovi, y: fra(attuali.y, a.y, a.y + a.height - nuovi.height) } : nuovi;
      const spostata = casa !== null;
      w.setBounds(confini);
      if (spostata) nostro = w.getBounds();
      if (corrente && !nascosta && w.isVisible() && !fattiInLa(w)) { w.hide(); nascosta = true; }
    },
    /** La finestra si è mossa. ⇒ vero se l'ha mossa la persona: solo quel posto si salva, e diventa la casa nuova. */
    mossaDallaPersona(confini) {
      if (vicini(confini, nostro)) return false;
      casa = null; nostro = null;
      return true;
    },
    /** Il compito è finito e la barra resta (`--talos-bolla`): torna dov'era. */
    torna() {
      chiudiAzione();
      const w = viva();
      if (!w || !casa) return;
      const attuali = w.getBounds();
      metti(w, postiPossibili(attuali, area(attuali), casa)[0]);
    },
    /** Una finestra nuova nasce al suo posto. */
    azzera() { casa = null; nostro = null; nascosta = false; },
  };
}
