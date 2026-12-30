// src/components/computer-use/bolla-messaggi.js
var CANALE_BOLLA = "talos-bolla";
var INDIRIZZO_RIPIEGO = "talos-segno:ripiego";
var INDIRIZZO_BATTITO = "talos-segno:battito";
var INDIRIZZO_X_SOPRA = "talos-segno:x-sopra";
var INDIRIZZO_X_FUORI = "talos-segno:x-fuori";
var MS_BATTITO = 500;
var EVENTI = /* @__PURE__ */ new Set(["talos.computer-use-passo", "talos.computer-use-annuncio", "talos.computer-use-guarda", "talos.computer-use-pausa", "talos.computer-use-fermato", "talos.computer-use-esito", "talos.computer-use-protezione", "talos.computer-use-permessi", "talos.computer-use-tela"]);
var PORTE = /* @__PURE__ */ new Set(["consenso", "conferma", "conferme", "mano", "domanda"]);
var DI_RIPRESA = /* @__PURE__ */ new Set(["sessione", "evento", "domanda"]);
var testoPieno = (x) => typeof x === "string" && x !== "";
var motoRidottoDa = ({ impostazioni = null, mediaRidotto = false } = {}) => mediaRidotto === true || impostazioni?.appearance?.reducedMotion === true;
var oggetto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
var MOTIVI_SEGNO = /* @__PURE__ */ new Set(["windows-vecchio", "protezione"]);
function leggiMessaggio(m) {
  if (!oggetto(m)) return null;
  if (m.tipo === "evento") return oggetto(m.evento) && EVENTI.has(m.evento.name) && oggetto(m.evento.value) ? { tipo: "evento", evento: { name: m.evento.name, value: m.evento.value } } : null;
  if (m.tipo === "domanda") return testoPieno(m.id) && PORTE.has(m.porta) && oggetto(m.dati) ? { tipo: "domanda", id: m.id, porta: m.porta, dati: m.dati } : null;
  if (m.tipo === "chiudi-domanda") return testoPieno(m.id) ? { tipo: "chiudi-domanda", id: m.id } : null;
  if (m.tipo === "sessione") return testoPieno(m.sessionId) ? { tipo: "sessione", sessionId: m.sessionId } : null;
  if (m.tipo === "ripresa") return Array.isArray(m.messaggi) ? { tipo: "ripresa", messaggi: m.messaggi.slice(0, 5).map((x) => DI_RIPRESA.has(x?.tipo) ? leggiMessaggio(x) : null).filter(Boolean) } : null;
  if (m.tipo === "segno-assente") return MOTIVI_SEGNO.has(m.motivo) ? { tipo: "segno-assente", motivo: m.motivo } : null;
  return null;
}

// src/condivisi/volo-del-cursore.mjs
var DURATA_VOLO_MS = 150;
var PROPORZIONE_ANELLO = 420 / 850;

// src/i18n/testi/computer-segno.js
var computer_segno_default = {
  en: {
    "checkout.waiting": "Waiting for your decision",
    "checkout.checking": "Checking",
    "hud.active": "TALOS is using the computer",
    "hud.paused": "TALOS paused",
    "recover.notice": "TALOS paused · your help is needed",
    "handoff.notice": "You're in control · TALOS isn't watching",
    "handoff.returned": "Control returned · paused",
    /* quarto giro del computer use, parte 2 (voce 9): la scritta sul bordo della finestra guardata */
    "mark.notice": "TALOS is using the computer · Esc to stop",
    // M-1: the same words as the Italian one
    /* the pill of the canvas on the screen (`tela.js`, row 311): words of the approved mockup */
    "canvas.pointing": "TALOS is pointing",
    "canvas.escToClear": "to clear",
    "canvas.clearAll": "Clear all drawings"
  },
  it: {
    "checkout.waiting": "In attesa della tua scelta",
    "checkout.checking": "Verifica in corso",
    "hud.active": "TALOS sta usando il computer",
    "hud.paused": "TALOS in pausa",
    "recover.notice": "TALOS in pausa · serve il tuo intervento",
    "handoff.notice": "Controlli tu · TALOS non guarda",
    "handoff.returned": "Controllo restituito · in pausa",
    "mark.notice": "TALOS sta usando il computer · Esc per fermare",
    "canvas.pointing": "TALOS sta indicando",
    "canvas.escToClear": "per togliere",
    "canvas.clearAll": "Togli tutti i disegni"
  }
};

// src/components/computer-use/segno.js
var DURATA_CURSORE = DURATA_VOLO_MS;
var DURATA_MINIMA_CURSORE = DURATA_VOLO_MS;
var ANDAMENTO_CURSORE = "cubic-bezier(.3,.7,.2,1)";
var inizioAnello = (durata) => Math.round(durata * PROPORZIONE_ANELLO);
var RITARDO_ANELLO = inizioAnello(DURATA_CURSORE);
var DURATA_ANELLO = 650;
var TARDI_OLTRE = 220;
var durataDa = (d) => numero(d) ? Math.min(DURATA_CURSORE, Math.max(DURATA_MINIMA_CURSORE, d)) : DURATA_CURSORE;
var PUNTA_CURSORE = Object.freeze({ x: 4, y: 2 });
var PUNTA_MIO = Object.freeze({ x: 11 / 3, y: 11 / 6 });
var SCARTO_ANELLO = 1;
var SVG = "http://www.w3.org/2000/svg";
var MODI = /* @__PURE__ */ new Set(["sottofondo", "preso"]);
var SPEGNE = /* @__PURE__ */ new Set(["talos.computer-use-pausa", "talos.computer-use-fermato", "talos.computer-use-esito"]);
var NUMERO_SEMPLICE = /^-?\d+(?:\.\d+)?$/u;
var CLIC = /* @__PURE__ */ new Set(["clic", "click", "premi", "press", "scegli", "select"]);
var ESEGUITI = /* @__PURE__ */ new Set(["confermata", "non-verificabile", "probabilmente-a-vuoto"]);
var FINE_COMPITO = /* @__PURE__ */ new Set(["talos.computer-use-fermato", "talos.computer-use-esito"]);
var oggetto2 = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
var numero = (x) => typeof x === "number" && Number.isFinite(x);
var punto = (p) => oggetto2(p) && numero(p.x) && numero(p.y) ? { x: p.x, y: p.y } : null;
var rettangolo = (r) => oggetto2(r) && numero(r.x) && numero(r.y) && numero(r.w) && numero(r.h) && r.w > 0 && r.h > 0 ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
function leggiSchermo(query) {
  const q = typeof query === "string" ? new URLSearchParams(query) : query;
  const v = {};
  for (const k of ["fx", "fy", "fw", "fh", "scala"]) {
    const testo2 = q?.get?.(k);
    if (typeof testo2 !== "string" || !NUMERO_SEMPLICE.test(testo2)) return null;
    v[k] = Number(testo2);
  }
  return v.fw > 0 && v.fh > 0 && v.scala > 0 ? v : null;
}
var inLocale = (p, s) => ({ x: (p.x - s.fx) / s.scala, y: (p.y - s.fy) / s.scala });
function rettangoloLocale(r, s) {
  const o = inLocale(r, s);
  return { x: o.x, y: o.y, w: r.w / s.scala, h: r.h / s.scala };
}
function intersezioneLocale(r, s) {
  if (!rettangolo(r) || !s || ![s.fx, s.fy, s.fw, s.fh, s.scala].every(numero) || s.scala <= 0) return null;
  const x = Math.max(s.fx, r.x), y = Math.max(s.fy, r.y);
  const w = Math.min(s.fx + s.fw, r.x + r.w) - x, h = Math.min(s.fy + s.fh, r.y + r.h) - y;
  return w > 0 && h > 0 ? rettangoloLocale({ x, y, w, h }, s) : null;
}
function segnoHud({ document: doc, schermo, stato, lingua = "it", ridotto = false, precedente: precedente2 }) {
  const el = (tag, classe, text) => {
    const n = doc.createElement(tag);
    if (classe) n.className = classe;
    if (text) n.textContent = text;
    return n;
  };
  const rect = (n, r) => Object.assign(n.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
  const attivo = stato.phase === "active" || stato.phase === "working";
  const root = el("div", "segni-hud");
  const zona = intersezioneLocale(stato.finestra, schermo);
  if (!zona) return root;
  const screen = el("div", "screen" + (attivo ? " halo" : ""));
  rect(screen, zona);
  root.append(screen);
  if (stato.phase === "private") screen.className = "screen private";
  if (["recovery", "payment"].includes(stato.phase) || stato.phase === "review" && !stato.reading) screen.append(el("div", "shade"));
  if (stato.principale !== false) {
    const t = computer_segno_default[lingua === "it" ? "it" : "en"];
    const notice = el("div", "notice" + (attivo ? "" : " idle"));
    const key = stato.phase === "private" ? "handoff.notice" : stato.phase === "review" ? "handoff.returned" : stato.phase === "payment" ? stato.paymentStatus === "requested" ? "checkout.waiting" : "checkout.checking" : stato.phase === "recovery" ? "recover.notice" : attivo ? "hud.active" : "hud.paused";
    notice.append(el("span", "dot"), t[key]);
    screen.append(notice);
  }
  if (!attivo) return root;
  const box = intersezioneLocale(stato.bersaglio, schermo);
  let target;
  if (box) {
    target = el("div", "target");
    const interno = box.x >= zona.x && box.y >= zona.y && box.x + box.w <= zona.x + zona.w && box.y + box.h <= zona.y + zona.h;
    rect(target, interno ? { ...box, x: box.x - zona.x, y: box.y - zona.y } : box);
    (interno ? screen : root).append(target);
  }
  const p = punto(stato.punto);
  if (!p || p.x < schermo.fx || p.y < schermo.fy || p.x >= schermo.fx + schermo.fw || p.y >= schermo.fy + schermo.fh) return root;
  const c = el("span", "pointer");
  const svg = doc.createElementNS(SVG, "svg");
  for (const [k, v] of [["width", "26"], ["height", "26"], ["viewBox", "0 0 24 24"]]) svg.setAttribute(k, v);
  const path = doc.createElementNS(SVG, "path");
  for (const [k, v] of [["d", "M4 2l15 12-7 1-3 7z"], ["fill", "#dfa442"], ["stroke", "#1b1407"], ["stroke-width", "1.4"], ["stroke-linejoin", "round"]]) path.setAttribute(k, v);
  svg.append(path);
  c.append(svg, el("b", "", "TALOS"));
  const q = inLocale(p, schermo);
  const dentro = box && q.x >= box.x && q.y >= box.y && q.x < box.x + box.w && q.y < box.y + box.h;
  c.style.left = q.x - (dentro ? box.x : 0) - PUNTA_CURSORE.x + "px";
  c.style.top = q.y - (dentro ? box.y : 0) - PUNTA_CURSORE.y + "px";
  (dentro ? target : root).append(c);
  if (!ridotto && punto(precedente2) && stato.durata > 0 && stato.durata <= DURATA_CURSORE && c.animate) {
    const da = inLocale(precedente2, schermo);
    const delta = Math.max(0, Date.now() - stato.t0);
    if (delta < stato.durata) c.animate(
      [{ transform: trasla(da.x - q.x, da.y - q.y) }, { transform: trasla(0, 0) }],
      { duration: stato.durata, delay: -delta, easing: ANDAMENTO_CURSORE }
    );
  }
  return root;
}
function leggiRipiego(m) {
  if (!oggetto2(m) || m.tipo !== "segno-ripiego") return null;
  const p = punto(m.punto);
  return p ? { tipo: "segno-ripiego", punto: p } : null;
}
var STATO_INIZIALE_SEGNO = Object.freeze({ annuncio: null, guarda: null });
var AVVISO_DEL_SEGNO = Object.freeze({ en: computer_segno_default.en["mark.notice"], it: computer_segno_default.it["mark.notice"] });
var avvisoDelSegno = (lingua) => String(lingua ?? "").toLowerCase().startsWith("it") ? AVVISO_DEL_SEGNO.it : AVVISO_DEL_SEGNO.en;
function linguaDelSegno({ salvate = null, lingueBrowser = [] } = {}) {
  let preferenza;
  try {
    preferenza = JSON.parse(salvate ?? "null")?.uiLanguage;
  } catch {
    preferenza = void 0;
  }
  if (typeof preferenza === "string" && preferenza !== "sistema" && Object.hasOwn(AVVISO_DEL_SEGNO, preferenza)) return preferenza;
  for (const voce of Array.isArray(lingueBrowser) ? lingueBrowser : [lingueBrowser]) {
    const codice = String(voce || "").slice(0, 2).toLowerCase();
    if (Object.hasOwn(AVVISO_DEL_SEGNO, codice)) return codice;
  }
  return "en";
}
function riduciSegno(stato, m) {
  if (!oggetto2(m) || m.tipo !== "evento" || !oggetto2(m.evento)) return stato;
  const { name, value } = m.evento;
  if (SPEGNE.has(name)) return STATO_INIZIALE_SEGNO;
  if (!oggetto2(value)) return stato;
  if (name === "talos.computer-use-guarda") {
    const finestra = rettangolo(value.finestra);
    return finestra ? { ...stato, guarda: finestra } : stato;
  }
  if (name === "talos.computer-use-annuncio") {
    const finestra = value.finestra === null ? null : rettangolo(value.finestra);
    const p = punto(value.punto);
    const modo2 = value.modo === void 0 ? "sottofondo" : value.modo;
    if (!finestra && value.finestra !== null || !p || !numero(value.t0) || !MODI.has(modo2)) return stato;
    const ora = stato.annuncio;
    if (ora && ora.t0 === value.t0 && ora.punto.x === p.x && ora.punto.y === p.y && ora.modo === modo2) return stato;
    return { annuncio: { finestra, punto: p, t0: value.t0, durata: durataDa(value.durata), modo: modo2, da: stato.annuncio ? stato.annuncio.punto : null }, guarda: finestra ?? stato.guarda };
  }
  return stato;
}
var trasla = (x, y) => `translate(${x}px, ${y}px)`;
function creaBattito({ nodo, batti, fotogramma, timer, ms }) {
  let vivo = true;
  let id = null;
  let attesa = null;
  const uno = () => {
    if (vivo && nodo.isConnected && !nodo.hidden) batti();
  };
  const parti = () => {
    if (!vivo || id !== null) return;
    timer.clearTimeout(attesa);
    attesa = null;
    uno();
    id = timer.setInterval(uno, ms);
  };
  fotogramma(() => fotogramma(parti));
  attesa = timer.setTimeout(parti, ms);
  return { ferma() {
    vivo = false;
    timer.clearTimeout(attesa);
    attesa = null;
    if (id !== null) timer.clearInterval(id);
    id = null;
  } };
}
function creaSegno({
  document: document2,
  canale: canale2,
  schermo,
  adesso,
  timer,
  anima,
  ridotto = false,
  chiedi = () => {
  },
  lingua = () => document2.documentElement?.lang || globalThis.navigator?.language
}) {
  const nodo = document2.createElement("div");
  nodo.className = "segno";
  nodo.setAttribute("aria-hidden", "true");
  let fermo = false;
  const moto = (r) => {
    fermo = r === true;
    nodo.classList.toggle("reduce-motion", fermo);
  };
  moto(ridotto);
  if (!schermo) {
    nodo.hidden = true;
    return { nodo, stato: () => STATO_INIZIALE_SEGNO, ripiego() {
    }, chiudi() {
    }, moto };
  }
  let stato = STATO_INIZIALE_SEGNO;
  let cursore = null, mio = null, bordo = null, animazione = null, attesaAnello = null;
  const anelli = /* @__PURE__ */ new Map();
  const elemento = (tag, classe) => {
    const e = document2.createElement(tag);
    e.className = classe;
    e.setAttribute("aria-hidden", "true");
    return e;
  };
  function nuovoCursore() {
    const c = elemento("span", "cursore");
    const svg = document2.createElementNS(SVG, "svg");
    for (const [k, v] of [["width", "24"], ["height", "24"], ["viewBox", "0 0 24 24"]]) svg.setAttribute(k, v);
    const path = document2.createElementNS(SVG, "path");
    for (const [k, v] of [["d", "M4 2l15 12-7 1-3 7z"], ["fill", "#c98b32"], ["stroke", "#1b1407"], ["stroke-width", "1.4"], ["stroke-linejoin", "round"]]) path.setAttribute(k, v);
    svg.append(path);
    const b = document2.createElement("b");
    b.textContent = "TALOS";
    c.append(svg, b);
    return c;
  }
  function nuovoMio() {
    const m = elemento("span", "mio mio--preso");
    const b = document2.createElement("b");
    b.textContent = "TALOS";
    m.append(b);
    return m;
  }
  const togliAnello = (a) => {
    timer.clearTimeout(anelli.get(a));
    anelli.delete(a);
    a.remove();
  };
  function anello(p, gia = 0) {
    const l = inLocale(p, schermo);
    const a = elemento("span", "anello");
    a.style.left = `${l.x + SCARTO_ANELLO}px`;
    a.style.top = `${l.y + SCARTO_ANELLO}px`;
    if (gia > 0) a.style.animationDelay = `-${gia}ms`;
    nodo.append(a);
    anelli.set(a, timer.setTimeout(() => togliAnello(a), DURATA_ANELLO - gia));
  }
  const inizio = (a) => fermo ? 0 : inizioAnello(a.durata);
  const curvaInCorso = () => Boolean(stato.annuncio) && adesso() - stato.annuncio.t0 < inizio(stato.annuncio) + DURATA_ANELLO;
  function fermaCurva() {
    animazione?.cancel();
    animazione = null;
    if (attesaAnello !== null) timer.clearTimeout(attesaAnello);
    attesaAnello = null;
  }
  function spegni() {
    fermaCurva();
    for (const a of [...anelli.keys()]) togliAnello(a);
    cursore?.remove();
    mio?.remove();
    bordo?.remove();
    cursore = mio = bordo = null;
  }
  function muovi(a) {
    fermaCurva();
    const preso = a.modo === "preso";
    if (preso) {
      cursore?.remove();
      cursore = null;
      if (!mio) {
        mio = nuovoMio();
        nodo.append(mio);
      }
    } else {
      mio?.remove();
      mio = null;
      if (!cursore) {
        cursore = nuovoCursore();
        nodo.append(cursore);
      }
    }
    const el = preso ? mio : cursore;
    const punta = preso ? PUNTA_MIO : PUNTA_CURSORE;
    const verso = (p) => {
      const l = inLocale(p, schermo);
      return trasla(l.x - punta.x, l.y - punta.y);
    };
    const trascorso = adesso() - a.t0;
    el.style.transform = verso(a.punto);
    if (a.da && !fermo && trascorso < a.durata) {
      animazione = anima(el, [{ transform: verso(a.da) }, { transform: verso(a.punto) }], { duration: a.durata, easing: ANDAMENTO_CURSORE, fill: "forwards" });
      animazione.currentTime = Math.max(0, trascorso);
    }
    const parte = inizio(a);
    if (trascorso > a.durata + TARDI_OLTRE || trascorso >= parte + DURATA_ANELLO) return;
    if (trascorso >= parte) anello(a.punto, trascorso - parte);
    else attesaAnello = timer.setTimeout(() => {
      attesaAnello = null;
      anello(a.punto);
    }, parte - trascorso);
  }
  function disegna(prima) {
    if (stato === prima) return;
    if (!stato.annuncio && !stato.guarda) {
      spegni();
      return;
    }
    if (stato.guarda) {
      if (!bordo) {
        bordo = elemento("span", "guarda");
        const avviso = elemento("b", "guarda__avviso");
        avviso.textContent = avvisoDelSegno(lingua());
        bordo.append(avviso);
        nodo.append(bordo);
      }
      const r = rettangoloLocale(stato.guarda, schermo);
      Object.assign(bordo.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
    if (stato.annuncio && stato.annuncio !== prima.annuncio) muovi(stato.annuncio);
  }
  let curva = false;
  let ultimoEsito = null;
  function forseRipiego(prima, m) {
    const { name, value } = m.evento;
    if (FINE_COMPITO.has(name)) {
      curva = false;
      ultimoEsito = null;
      return;
    }
    if (name === "talos.computer-use-annuncio") {
      if (stato.annuncio !== prima.annuncio) curva = true;
      return;
    }
    if (name !== "talos.computer-use-passo" || !oggetto2(value) || value.fase !== "esito" || !numero(value.n) || value.n === ultimoEsito) return;
    ultimoEsito = value.n;
    const conCurva = curva;
    curva = false;
    if (!conCurva && CLIC.has(value.tipo) && ESEGUITI.has(value.esito) && value.modo === "preso" && !curvaInCorso()) chiedi();
  }
  const ricevi = (m) => {
    const prima = stato;
    stato = riduciSegno(stato, m);
    disegna(prima);
    if (m.tipo === "evento" && oggetto2(m.evento)) forseRipiego(prima, m);
  };
  canale2.onmessage = (e) => {
    const m = leggiMessaggio(e?.data);
    if (m) ricevi(m);
  };
  return {
    nodo,
    stato: () => stato,
    ripiego(m) {
      const r = leggiRipiego(m);
      if (r && !curvaInCorso()) anello(r.punto);
    },
    chiudi() {
      canale2.onmessage = null;
      spegni();
      stato = STATO_INIZIALE_SEGNO;
    },
    moto
  };
}

// src/components/computer-use/tela.js
var EVENTO_TELA = "talos.computer-use-tela";
var TELA_MS = 3e4;
var TELA_FORME_MAX = 8;
var TELA_FRASE_MAX = 140;
var TIPI = /* @__PURE__ */ new Set(["cerchio", "riquadro", "freccia", "scritta", "evidenziatore"]);
var SPEGNE2 = /* @__PURE__ */ new Set(["talos.computer-use-pausa", "talos.computer-use-fermato", "talos.computer-use-esito"]);
var NS = "http://www.w3.org/2000/svg";
var oggetto3 = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
var numero2 = (x) => typeof x === "number" && Number.isFinite(x);
var testo = (x, max) => typeof x === "string" && x.trim() ? [...x.replace(/[\p{Cc}\p{Cf}\u115F\u1160\u3164\uFFA0]/gu, " ").trim()].slice(0, max).join("") : null;
function leggiForma(f) {
  if (!oggetto3(f) || !TIPI.has(f.tipo) || typeof f.id !== "string" || !/^t\d{1,6}$/u.test(f.id)) return null;
  const r = f.rettangolo;
  if (!oggetto3(r) || ![r.x, r.y, r.w, r.h].every(numero2) || r.w <= 0 || r.h <= 0) return null;
  if (!oggetto3(f.nome) || typeof f.nome.nome !== "string" || typeof f.nome.ruolo !== "string") return null;
  const frase = f.frase === null || f.frase === void 0 ? null : testo(f.frase, TELA_FRASE_MAX);
  if (f.tipo === "scritta" && !frase) return null;
  const restanti = numero2(f.restanti) ? Math.min(Math.max(f.restanti, 0), TELA_MS) : TELA_MS;
  return { id: f.id, tipo: f.tipo, rettangolo: { x: r.x, y: r.y, w: r.w, h: r.h }, frase, nome: { ruolo: testo(f.nome.ruolo, 30) ?? "", nome: testo(f.nome.nome, 120) ?? "" }, restanti };
}
function riduciTela(stato, m) {
  if (!oggetto3(m) || m.tipo !== "evento" || !oggetto3(m.evento)) return stato;
  const { name, value } = m.evento;
  if (SPEGNE2.has(name)) return { forme: [] };
  if (name !== EVENTO_TELA || !oggetto3(value) || !Array.isArray(value.forme)) return stato;
  return { forme: value.forme.slice(0, TELA_FORME_MAX).map(leggiForma).filter(Boolean) };
}
var traVirgolette = (n) => `«${String(n).replace(/[«»]/gu, (c) => c === "«" ? "‹" : "›")}»`;
var MARGINE = 8;
var LARGA = 360;
function postoDellaTarga({ r, alto, basso, W, H, frase, nome }) {
  const stima = Math.max(120, Math.min(LARGA, 18 + Math.max(7.2 * [...`TALOS · ${frase ?? ""}`].length, 6.4 * [...nome].length)));
  const ax = Math.min(Math.max(r.x + r.w, MARGINE), W - MARGINE);
  const aSinistra = ax - MARGINE >= stima;
  const left = aSinistra ? ax : Math.max(MARGINE, Math.min(r.x, W - MARGINE - stima));
  const larga = Math.max(0, Math.min(LARGA, aSinistra ? ax - MARGINE : W - MARGINE - left));
  const alta = 6 + 18 + 15 * Math.min(4, Math.max(1, Math.ceil(6.4 * [...nome].length / Math.max(1, larga - 18))));
  const sopra = alto - 18 - alta >= MARGINE;
  const top = sopra ? Math.min(alto - 18, H - MARGINE) : Math.max(MARGINE, Math.min(basso + 18, H - MARGINE - alta));
  return { left, top, larga, classi: `${aSinistra ? "" : " scritta--destra"}${sopra ? "" : " scritta--sotto"}` };
}
function disegnaTela({ document: doc, schermo, forme, lingua = "it", primo = true, x = null }) {
  const strato = doc.createElement("div");
  strato.className = "tela-strato";
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("class", "tela");
  strato.append(svg);
  const nodo = (tag, a, padre) => {
    const e = doc.createElementNS(NS, tag);
    for (const k of Object.keys(a)) e.setAttribute(k, String(a[k]));
    padre.append(e);
    return e;
  };
  const gruppo = (cls) => nodo("g", { class: `forma forma--${cls} entra` }, svg);
  const doppio = (g, tag, a) => {
    nodo(tag, { ...a, class: "alone" }, g);
    nodo(tag, { ...a, class: "tratto" }, g);
  };
  if (!schermo) return { nodo: strato, qui: 0 };
  const W = schermo.fw / schermo.scala;
  const H = schermo.fh / schermo.scala;
  let qui = 0;
  for (const f of forme) {
    const r = rettangoloLocale(f.rettangolo, schermo);
    if (r.x + r.w < 0 || r.y + r.h < 0 || r.x > W || r.y > H) continue;
    qui += 1;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    let bordo = { cx, cy, rx: r.w / 2, ry: r.h / 2, box: true };
    if (f.tipo === "cerchio") {
      bordo = { cx, cy, rx: r.w / 2 + 15, ry: r.h / 2 + 9 };
      doppio(gruppo("cerchio"), "ellipse", bordo);
    } else if (f.tipo === "riquadro") {
      doppio(gruppo("riquadro"), "rect", { x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12, rx: 10 });
      bordo = { cx, cy, rx: r.w / 2 + 6, ry: r.h / 2 + 6, box: true };
    } else if (f.tipo === "evidenziatore") {
      const g = gruppo("evidenziatore");
      nodo("rect", { x: r.x - 4, y: r.y - 2, width: r.w + 8, height: r.h + 4, rx: 3, class: "evid" }, g);
      nodo("line", { x1: r.x - 4, y1: r.y + r.h + 3, x2: r.x + r.w + 4, y2: r.y + r.h + 3, class: "evid-riga" }, g);
    } else if (f.tipo === "freccia") {
      const a = { x: cx - 150 < 8 ? cx + 150 : cx - 150, y: cy - 90 < 8 ? cy + 90 : cy - 90 };
      const an = Math.atan2(a.y - cy, a.x - cx);
      let b = { x: cx + (bordo.rx + 9) * Math.cos(an), y: cy + (bordo.ry + 9) * Math.sin(an) };
      b = { x: Math.max(cx - bordo.rx - 9, Math.min(cx + bordo.rx + 9, b.x)), y: Math.max(cy - bordo.ry - 9, Math.min(cy + bordo.ry + 9, b.y)) };
      const g = gruppo("freccia");
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const L = Math.hypot(dx, dy) || 1;
      const c = { x: (a.x + b.x) / 2 - dy / L * L * 0.16, y: (a.y + b.y) / 2 + dx / L * L * 0.16 };
      let ux = b.x - c.x;
      let uy = b.y - c.y;
      const l = Math.hypot(ux, uy) || 1;
      ux /= l;
      uy /= l;
      doppio(g, "path", { d: `M${a.x},${a.y} Q${c.x},${c.y} ${b.x - ux * 8},${b.y - uy * 8}` });
      const p = nodo("g", { class: "punta" }, g);
      const pts = `${b.x},${b.y} ${b.x - ux * 15 - uy * 8},${b.y - uy * 15 + ux * 8} ${b.x - ux * 15 + uy * 8},${b.y - uy * 15 - ux * 8}`;
      nodo("polygon", { points: pts, class: "alone" }, p);
      nodo("polygon", { points: pts, class: "tratto" }, p);
    }
    const scritto = `${f.nome.ruolo}: ${traVirgolette(f.nome.nome)}`;
    const posto = postoDellaTarga({ r, alto: f.tipo === "cerchio" ? cy - bordo.ry : r.y, basso: f.tipo === "cerchio" ? cy + bordo.ry : r.y + r.h, W, H, frase: f.frase, nome: scritto });
    const targa = doc.createElement("div");
    targa.className = `scritta entra${posto.classi}`;
    targa.dataset.forma = f.id;
    const riga = doc.createElement("div");
    riga.className = "scritta__riga";
    const frase = doc.createElement("span");
    frase.className = "scritta__frase";
    frase.textContent = f.frase ?? "";
    riga.append(frase);
    const nome = doc.createElement("small");
    nome.className = "scritta__nome";
    nome.textContent = scritto;
    targa.append(riga, nome);
    targa.style.left = `${Math.round(posto.left)}px`;
    targa.style.top = `${Math.round(posto.top)}px`;
    targa.style.maxWidth = `${Math.floor(posto.larga)}px`;
    strato.append(targa);
  }
  if (qui && primo) {
    const t = computer_segno_default[lingua === "it" ? "it" : "en"];
    const [chi, togli, etichetta] = [t["canvas.pointing"], t["canvas.escToClear"], t["canvas.clearAll"]];
    const p = doc.createElement("div");
    p.className = "pillola entra";
    const s1 = doc.createElement("span");
    s1.textContent = chi;
    const s2 = doc.createElement("span");
    s2.textContent = "·";
    const s3 = doc.createElement("span");
    const k = doc.createElement("kbd");
    k.textContent = "Esc";
    s3.append(k, ` ${togli}`);
    p.append(s1, s2, s3);
    if (x) {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "pillola__x";
      b.setAttribute("aria-label", etichetta);
      b.textContent = "✕";
      b.addEventListener("mouseenter", () => x.sopra());
      b.addEventListener("mouseleave", () => x.fuori());
      b.addEventListener("click", () => x.togli());
      p.append(b);
    }
    strato.append(p);
  }
  return { nodo: strato, qui };
}
function creaTela({ document: doc, canale: canale2, schermo, leggi, timer, lingua = () => "it", ridotto = false, x = null }) {
  let stato = { forme: [] };
  const radice = doc.createElement("div");
  radice.className = `tela-radice${ridotto ? " reduce-motion" : ""}`;
  const orologi = /* @__PURE__ */ new Map();
  const ferma = () => {
    for (const o of orologi.values()) timer.clearTimeout(o);
    orologi.clear();
  };
  let sopra = false;
  const xViva = x && { sopra: () => {
    if (sopra) return;
    sopra = true;
    x.sopra();
  }, fuori: () => {
    sopra = false;
    x.fuori();
  }, togli: () => {
    sopra = false;
    x.togli();
  } };
  let mouse = null;
  const sottoIlMouse = (b) => {
    if (mouse && typeof doc.elementFromPoint === "function") {
      const e = doc.elementFromPoint(mouse.x, mouse.y);
      return !!e && b.contains(e);
    }
    return b.matches(":hover");
  };
  const ricontrolla = () => {
    if (!xViva) return;
    const b = radice.querySelector(".pillola__x");
    const qui = !!b && sottoIlMouse(b);
    if (qui && !sopra) xViva.sopra();
    else if (!qui && sopra && mouse) xViva.fuori();
  };
  const muovi = (e) => {
    mouse = { x: e.clientX, y: e.clientY };
    ricontrolla();
  };
  const fotogramma = (f) => {
    const v = doc.defaultView;
    if (typeof v?.requestAnimationFrame === "function") v.requestAnimationFrame(f);
  };
  if (xViva) {
    doc.addEventListener?.("mousemove", muovi, true);
    radice.addEventListener?.("animationend", ricontrolla);
  }
  const mostra = () => {
    if (sopra) xViva.fuori();
    const { nodo, qui } = disegnaTela({ document: doc, schermo, forme: stato.forme, lingua: lingua(), x: xViva });
    radice.replaceChildren(nodo);
    if (xViva && nodo.querySelector(".pillola__x")) {
      ricontrolla();
      fotogramma(ricontrolla);
    }
    doc.body?.classList.toggle("tela-attiva", qui > 0);
  };
  const scade = (id) => {
    orologi.delete(id);
    stato = { forme: stato.forme.filter((g) => g.id !== id) };
    mostra();
  };
  const disegna = () => {
    ferma();
    mostra();
    for (const f of stato.forme) orologi.set(f.id, timer.setTimeout(() => scade(f.id), f.restanti));
  };
  const ascolta = (e) => {
    const m = leggi(e?.data);
    if (!m) return;
    const dopo = riduciTela(stato, m);
    if (dopo !== stato) {
      stato = dopo;
      disegna();
    }
  };
  const prima = typeof canale2.onmessage === "function" ? canale2.onmessage : null;
  canale2.onmessage = prima ? (e) => {
    prima(e);
    ascolta(e);
  } : ascolta;
  return {
    nodo: radice,
    stato: () => stato,
    moto(r) {
      radice.classList.toggle("reduce-motion", r === true);
    },
    chiudi() {
      canale2.onmessage = prima;
      ferma();
      stato = { forme: [] };
      if (sopra) xViva.fuori();
      if (xViva) doc.removeEventListener?.("mousemove", muovi, true);
      radice.replaceChildren();
    }
    // il segno resta in ascolto
  };
}

// src/segno.js
var CHIAVE_IMPOSTAZIONI = "talos.harness.desktop.settings.v1";
var impostazioniSalvate = () => {
  try {
    return JSON.parse(window.localStorage.getItem(CHIAVE_IMPOSTAZIONI) ?? "null");
  } catch {
    return null;
  }
};
var media = matchMedia("(prefers-reduced-motion: reduce)");
var ridottoOra = () => motoRidottoDa({ impostazioni: impostazioniSalvate(), mediaRidotto: media.matches });
var linguaOra = () => {
  let salvate = null;
  try {
    salvate = window.localStorage.getItem(CHIAVE_IMPOSTAZIONI);
  } catch {
    salvate = null;
  }
  const l = linguaDelSegno({ salvate, lingueBrowser: globalThis.navigator?.languages ?? globalThis.navigator?.language ?? [] });
  if (document.documentElement) document.documentElement.lang = l;
  return l;
};
linguaOra();
var canale = new BroadcastChannel(CANALE_BOLLA);
var segno = creaSegno({
  document,
  canale,
  schermo: leggiSchermo(location.search),
  adesso: () => Date.now(),
  timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id) },
  anima: (el, fotogrammi, opzioni) => el.animate(fotogrammi, opzioni),
  ridotto: motoRidottoDa({ impostazioni: impostazioniSalvate(), mediaRidotto: matchMedia("(prefers-reduced-motion: reduce)").matches }),
  lingua: linguaOra,
  chiedi: () => window.open(INDIRIZZO_RIPIEGO)
  // FE-074: il guscio nega la finestra e risponde con la posizione vera del mouse
});
document.body.append(segno.nodo);
var tela = creaTela({
  document,
  canale,
  schermo: leggiSchermo(location.search),
  leggi: leggiMessaggio,
  timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id) },
  lingua: linguaOra,
  ridotto: ridottoOra(),
  /* giro 4 (owner 20/12): la X della pillola. Entrata e uscita con la porta senza ponte del battito; il clic col preload minimo (`talosTela.togli`, solo quello) */
  x: typeof globalThis.talosTela?.togli !== "function" ? null : { sopra: () => window.open(INDIRIZZO_X_SOPRA), fuori: () => window.open(INDIRIZZO_X_FUORI), togli: () => globalThis.talosTela.togli() }
});
document.body.append(tela.nodo);
var motoDelSegno = segno.moto;
segno.moto = (r) => {
  motoDelSegno(r);
  tela.moto(r);
};
var modo = impostazioniSalvate()?.appearance?.colorMode;
if (modo === "light" || modo !== "dark" && matchMedia("(prefers-color-scheme: light)").matches) {
  document.documentElement.setAttribute("data-talos-mode", "light");
}
var approvato = document.createElement("div");
approvato.setAttribute("data-cu-approved", "");
document.body.append(approvato);
var precedente;
var firma;
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin) return;
  if (e.data?.tipo !== "cu-hud-segno") {
    segno.ripiego(e.data);
    return;
  }
  const stato = e.data.stato;
  const key = JSON.stringify(stato);
  if (key === firma) return;
  firma = key;
  segno.nodo.style.visibility = stato ? "hidden" : "";
  approvato.replaceChildren();
  if (stato) {
    approvato.append(segnoHud({
      document,
      schermo: leggiSchermo(location.search),
      stato,
      lingua: linguaOra(),
      ridotto: ridottoOra(),
      precedente
    }));
  }
  precedente = stato?.punto;
});
window.addEventListener("storage", (e) => {
  if (e.key === CHIAVE_IMPOSTAZIONI || e.key === null) segno.moto(ridottoOra());
});
media.addEventListener?.("change", () => segno.moto(ridottoOra()));
creaBattito({
  nodo: segno.nodo,
  batti: () => window.open(INDIRIZZO_BATTITO),
  fotogramma: (f) => requestAnimationFrame(f),
  timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id), setInterval: (f, ms) => setInterval(f, ms), clearInterval: (id) => clearInterval(id) },
  ms: MS_BATTITO
});
