// src/legacy/evoluzione-ponte.js
var CHIAVE = "__talosPonteEvoluzione";
var condivisi = globalThis[CHIAVE];
if (!condivisi) throw new Error(`Evolution piece loaded without the bridge of app.js (globalThis.${CHIAVE})`);
var mancanti = [
  "t",
  "tn",
  "elenco",
  "linguaCorrenteDiT",
  "DURATA_CON_ANNULLA",
  "creaNavItem",
  "impostaConteggioNav",
  "disegnaBlocco",
  "giriDellaSessione",
  "dataBreve",
  "sintesiSessione",
  "registraSezioneCreazioni",
  "SCREEN_BY_VIEW",
  "VIEW_BY_DESTINATION",
  "CATALOGO"
].filter((nome) => !(nome in condivisi));
if (mancanti.length) throw new Error(`Evolution bridge without: ${mancanti.join(", ")}`);
var {
  t,
  tn,
  elenco,
  linguaCorrenteDiT,
  DURATA_CON_ANNULLA,
  creaNavItem,
  impostaConteggioNav,
  disegnaBlocco,
  giriDellaSessione,
  dataBreve,
  sintesiSessione,
  registraSezioneCreazioni,
  SCREEN_BY_VIEW,
  VIEW_BY_DESTINATION,
  CATALOGO
} = condivisi;

// src/components/evoluzione-segno.js
var tracciati = Object.freeze({
  alert: "M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0ZM12 9.5v4.5M12 17.2v.1",
  pausa: "M8.5 5v14M15.5 5v14",
  chat: "M4 5h16v11H9l-5 4z",
  check: "m5 12 5 5 9-10",
  paperclip: "m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551",
  refresh: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5",
  "chevron-right": "m9 6 6 6-6 6",
  file: "M14 3v5h5M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z",
  "book-marked": "M10 2v8l3-3 3 3V2M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20",
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  plus: "M12 5v14M5 12h14",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  wrench: "M15 4a5 5 0 0 0 5 6l-9 9a2 2 0 0 1-3-3l9-9a5 5 0 0 0-2-3z",
  cpu: "M7 7h10v10H7zM10 2v3M14 2v3M10 19v3M14 19v3M2 10h3M2 14h3M19 10h3M19 14h3",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  steth: "M6 3v6a5 5 0 0 0 10 0V3M11 14v3a4 4 0 0 0 8 0v-2",
  blocks: "M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7",
  server: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
  rocket: "M5 19c1-3 3-5 5-6l5-5c2-2 4-3 6-3 0 2-1 4-3 6l-5 5c-1 2-3 4-6 5zM9 15l-3-3",
  coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9h5a2 2 0 0 1 0 4h-4a2 2 0 0 0 0 4h5M12 6v2M12 16v2",
  train: "M6 3h12v13H6zM6 11h12M9 20l-2 2M15 20l2 2M9 14h.01M15 14h.01",
  calc: "M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01",
  book: "M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM4 5v16",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  x: "M6 6l12 12M18 6L6 18",
  back: "M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  down: "M12 4v11M7 10l5 5 5-5M5 20h14",
  up: "M12 20V9M7 14l5-5 5 5M5 4h14",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  menu: "M4 6h16M4 12h16M4 18h16",
  left: "M15 5l-7 7 7 7",
  find: "M15 15l6 6",
  pc: "M12 17v3M8 20h8",
  box: "M3 4h18v5H3zM5 9v11h14V9M10 13h4",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L7 9.5 5 9l-1 3 2 1v2l-2 1 1 3 2-.5 1.5 1.5-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3-2-1z"
});
function svg(tag, attributi) {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributi)) n.setAttribute(k, v);
  return n;
}
var simboliImpostazioni = Object.freeze({
  "image": [["rect", { "x": "3", "y": "4", "width": "18", "height": "16", "rx": "2" }], ["circle", { "cx": "8.5", "cy": "9", "r": "1.5" }], ["path", { "d": "m5 18 5-5 3 3 2-2 4 4" }]],
  "pref-chat": [["path", { "d": "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" }], ["path", { "d": "M7 11h10" }], ["path", { "d": "M7 15h6" }], ["path", { "d": "M7 7h8" }]],
  "settings": [["circle", { "cx": "12", "cy": "12", "r": "3" }], ["path", { "d": "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" }]],
  "shield": [["path", { "d": "M12 3 4.5 6v5.5c0 4.6 3 7.8 7.5 9.5 4.5-1.7 7.5-4.9 7.5-9.5V6L12 3Z" }], ["path", { "d": "m9 12 2 2 4-5" }]],
  "phone": [["rect", { "x": "6.5", "y": "2.5", "width": "11", "height": "19", "rx": "2.5" }], ["path", { "d": "M11 18h2" }]],
  "pref-cpu": [["path", { "d": "M12 20v2" }], ["path", { "d": "M12 2v2" }], ["path", { "d": "M17 20v2" }], ["path", { "d": "M17 2v2" }], ["path", { "d": "M2 12h2" }], ["path", { "d": "M2 17h2" }], ["path", { "d": "M2 7h2" }], ["path", { "d": "M20 12h2" }], ["path", { "d": "M20 17h2" }], ["path", { "d": "M20 7h2" }], ["path", { "d": "M7 20v2" }], ["path", { "d": "M7 2v2" }], ["rect", { "x": "4", "y": "4", "width": "16", "height": "16", "rx": "2" }], ["rect", { "x": "8", "y": "8", "width": "8", "height": "8", "rx": "1" }]],
  "gauge": [["path", { "d": "m12 14 4-4" }], ["path", { "d": "M3.34 19a10 10 0 1 1 17.32 0" }]],
  "folder": [["path", { "d": "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" }]],
  "stethoscope": [["path", { "d": "M11 2v2" }], ["path", { "d": "M5 2v2" }], ["path", { "d": "M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1" }], ["path", { "d": "M8 15a6 6 0 0 0 12 0v-3" }], ["circle", { "cx": "20", "cy": "10", "r": "2" }]],
  "download": [["path", { "d": "M12 4v10" }], ["path", { "d": "M8 11l4 4 4-4" }], ["path", { "d": "M5 19h14" }]],
  "search": [["circle", { "cx": "11", "cy": "11", "r": "7" }], ["path", { "d": "m20 20-4-4" }]],
  "circle-check": [["circle", { "cx": "12", "cy": "12", "r": "10" }], ["path", { "d": "m9 12 2 2 4-4" }]]
});
function spriteCreazioni() {
  const radice = svg("svg", { width: "0", height: "0", "aria-hidden": "true", class: "evo-sprite" });
  for (const [nome, d] of Object.entries(tracciati)) {
    const simbolo3 = svg("symbol", { id: "evo-" + nome, viewBox: "0 0 24 24" });
    if (nome === "find") simbolo3.append(svg("circle", { cx: 10, cy: 10, r: 6.5 }));
    if (nome === "pc") simbolo3.append(svg("rect", { x: 3, y: 4, width: 18, height: 13, rx: 2 }));
    simbolo3.append(svg("path", { d }));
    radice.append(simbolo3);
  }
  for (const [nome, parti] of Object.entries(simboliImpostazioni)) {
    const simbolo3 = svg("symbol", { id: "evo-" + nome, viewBox: "0 0 24 24" });
    for (const [tag, attributi] of parti) simbolo3.append(svg(tag, attributi));
    radice.append(simbolo3);
  }
  return radice;
}
function iconaCreazione(nome) {
  const icona = svg("svg", { class: "evo-icona", "aria-hidden": "true", viewBox: "0 0 24 24" });
  const href = nome === "segno" || nome === "arrow-up" ? "#i-" + nome : "#evo-" + (Object.hasOwn(tracciati, nome) || Object.hasOwn(simboliImpostazioni, nome) ? nome : "grid");
  icona.append(svg("use", { href }));
  return icona;
}
function segnoCreazione(conTesto = false) {
  const segno = document.createElement("span");
  segno.className = "evo-segno";
  segno.title = t("evoluzione.mark.hint");
  segno.setAttribute("role", "img");
  segno.setAttribute("aria-label", t("evoluzione.creation"));
  segno.append(iconaCreazione("segno"));
  if (conTesto) segno.append(t("evoluzione.mark.label"));
  return segno;
}
function pillStato(c) {
  const n = document.createElement("span");
  const acceso = c.statoVisibile === "ACCESA";
  const ritorno = acceso && c.ritornoAutomatico;
  const prova = acceso && c.apertureRiuscite < c.sogliaBuona && c.ultimaBuona !== c.versione;
  const stato = ritorno ? "returned" : prova ? "trial" : {
    ACCESA: "on",
    SPENTA: "off",
    ARCHIVIATA: "archived",
    DA_ATTIVARE: "pending",
    GUASTA: "broken"
  }[c.statoVisibile] ?? "broken";
  n.className = "evo-pill " + ({ on: "ok", trial: "ok", returned: "warn", broken: "warn", pending: "att" }[stato] ?? "");
  n.textContent = t("evoluzione.state." + stato, { versione: c.versione, n: c.apertureRiuscite, totale: c.sogliaBuona });
  return n;
}

// src/components/evoluzione-conversazione.js
function osservaRisposta(c, apri, signal) {
  let canale, timer, avviata, risolvi, finita = false, dalVivo = false, giro;
  const pronta = new Promise((resolve) => {
    avviata = resolve;
  });
  const risposta = new Promise((resolve) => {
    risolvi = resolve;
  });
  const termina = (testo2) => {
    if (finita) return;
    finita = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", chiudi);
    canale?.close();
    avviata();
    risolvi(testo2);
  };
  const chiudi = () => termina(null);
  const id = c.richiesta?.sessionId;
  if (typeof id !== "string" || !id || !apri || signal?.aborted) chiudi();
  else try {
    signal?.addEventListener("abort", chiudi, { once: true });
    canale = apri("/api/v1/sessions/" + encodeURIComponent(id) + "/events");
    timer = setTimeout(chiudi, 4e3);
    canale.onerror = chiudi;
    canale.onmessage = ({ data }) => {
      let e;
      try {
        e = JSON.parse(data);
      } catch {
        return chiudi();
      }
      if (!dalVivo) {
        if (e?.type !== "CUSTOM" || e.name !== "talos.fine-rigiocata") return;
        dalVivo = true;
        clearTimeout(timer);
        timer = setTimeout(chiudi, 12e4);
        avviata();
        return;
      }
      if (!giro && e?.type === "RunStarted") {
        const fonte = e.input?.origineCreazione;
        if (fonte?.tipo === "creazione" && fonte.id === c.id && fonte.versione === c.versione) giro = e.runId;
      }
      if (!giro || e?.runId !== giro) return;
      if (e.type === "RunError") chiudi();
      if (e.type === "RunFinished") {
        const testo2 = e.result?.detto;
        termina(e.outcome?.type === "success" && typeof testo2 === "string" && testo2.trim() ? testo2 : null);
      }
    };
  } catch {
    chiudi();
  }
  return { pronta, risposta, chiudi };
}
function nodo(tag, classe, ...contenuto2) {
  const el8 = document.createElement(tag);
  el8.className = classe;
  el8.append(...contenuto2);
  return el8;
}
function messaggi(domanda, testo2, autore) {
  const p2 = nodo("p", "");
  for (const [i, parte] of testo2.split(/\*\*([^*\n]+)\*\*/gu).entries()) {
    p2.append(i % 2 ? nodo("strong", "", parte) : parte);
  }
  return [nodo("div", "evo-bolla", domanda), nodo("div", "evo-risposta", nodo("b", "", autore), p2)];
}
function mostraRisposta(contenitore, domanda, testo2) {
  const [bolla, risposta] = messaggi(domanda, testo2, t("evoluzione.surface.assistant"));
  risposta.tabIndex = -1;
  contenitore.replaceChildren(nodo("div", "evo-eyebrow", t("home.conversation")), bolla, risposta);
  risposta.focus?.({ preventScroll: true });
}
function inviaDalRiquadro(campo, comando, testo2, destinazione, sessione) {
  if (!destinazione || sessione() !== destinazione || !campo?.isConnected || !campo.form || campo.readOnly || campo.disabled || !comando || comando.disabled || campo.value !== testo2 || !testo2.trim()) return false;
  campo.form.requestSubmit();
  return true;
}
function creaLettura({ info, domanda, risposta, telefono: telefono2, sessione, apriCassetto, espandi }) {
  const campo = document.querySelector("#composerInput");
  const comando = campo?.form?.querySelector("[data-c=SendButton]");
  const data = new Date(info.avviataAlle);
  const testo2 = domanda.querySelector(".talos-message__body p")?.textContent?.trim();
  if (!campo || !comando || campo.readOnly || campo.disabled || !testo2 || !Number.isFinite(data.getTime())) return null;
  const lingua2 = linguaCorrenteDiT();
  const giorno = data.toDateString() === (/* @__PURE__ */ new Date()).toDateString() ? t("evoluzione.session.today") : data.toLocaleDateString(lingua2);
  const ora = data.toLocaleTimeString(lingua2, { hour: "2-digit", minute: "2-digit" });
  const quando2 = nodo("div", "evo-quando", giorno[0].toLocaleUpperCase(lingua2) + giorno.slice(1) + " · " + ora);
  const [bolla, copia] = messaggi(testo2, risposta, "TALOS");
  if (domanda.dataset.allegato) bolla.append(nodo("div", "evo-allegato", iconaCreazione("paperclip"), domanda.dataset.allegato));
  const contenuto2 = nodo("div", "evo-dialogo", quando2, bolla, copia);
  const apri = nodo("a", "", info.nome || t("home.untitledSession"));
  apri.href = "#composerInput";
  apri.title = t("evoluzione.surface.openChat");
  apri.addEventListener("click", (e) => {
    e.preventDefault();
    espandi();
    campo.focus();
  });
  const titolo = nodo("h2", "", apri);
  const testa = nodo("header", "evo-testa-chat");
  if (telefono2) {
    const menu = nodo("button", "", iconaCreazione("menu"));
    menu.type = "button";
    menu.setAttribute("aria-label", t("evoluzione.manage.menu"));
    menu.addEventListener("click", apriCassetto);
    testa.append(menu, titolo, iconaCreazione("chat"));
  } else testa.append(iconaCreazione("chat"), titolo, nodo("p", "", t("home.conversation")));
  const scrivi = nodo("textarea", "");
  scrivi.rows = 2;
  scrivi.setAttribute("aria-label", t("evoluzione.surface.compose"));
  scrivi.placeholder = telefono2 ? t("evoluzione.surface.compose") + "…" : t("evoluzione.surface.placeholder");
  scrivi.value = campo.value;
  const manda = nodo("button", "", iconaCreazione("arrow-up"));
  manda.type = "button";
  manda.setAttribute("aria-label", t("modello.chat.send"));
  let bozza = campo.value;
  const aggiorna = () => {
    manda.disabled = comando.disabled || !scrivi.value.trim();
  };
  aggiorna();
  scrivi.addEventListener("input", () => {
    if (sessione() !== info.sessionId || campo.value !== bozza) return espandi();
    campo.value = bozza = scrivi.value;
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    scrivi.style.height = "auto";
    scrivi.style.height = scrivi.scrollHeight + "px";
    aggiorna();
  });
  const invia = () => {
    if (manda.disabled) return;
    manda.disabled = true;
    inviaDalRiquadro(campo, comando, scrivi.value, info.sessionId, sessione);
    espandi();
    campo.focus();
  };
  manda.addEventListener("click", invia);
  scrivi.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    invia();
  });
  const radice = nodo("div", "evo-chat", testa, nodo("div", "evo-lettura", contenuto2), nodo("div", "evo-scrivi", scrivi, manda));
  return { radice, contenuto: contenuto2, domanda, risposta, telefono: telefono2 };
}

// src/components/evoluzione-superfici.js
var nomeValido = (nome) => typeof nome === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(nome) && !["__proto__", "prototype", "constructor"].includes(nome);
var intero = (n) => Number.isSafeInteger(n) && n > 0;
var testo = (s) => typeof s === "string" && s.trim().length > 0;
function documentoDi(c, nome) {
  if (c.statoVisibile !== "ACCESA" || !nomeValido(nome)) return null;
  const doc = c.superfici && Object.hasOwn(c.superfici, nome) ? c.superfici[nome] : nome === "principale" ? c.documento : null;
  const s = doc?.createSurface;
  if (!Array.isArray(s?.components) || !s.components.some((n) => n?.id === "root") || !s.components.every((n) => testo(n?.id) && testo(n?.component)) || new Set(s.components.map((n) => n.id)).size !== s.components.length) return null;
  if (s.surfaceId === void 0 && nome === "principale") return doc;
  if (typeof s.surfaceId !== "string") return null;
  const [id, superficie, versione, posto2, istanza, ...resto] = s.surfaceId.split(".");
  return id === c.id && superficie === nome && versione === String(c.versione) && /^[a-z][a-z0-9-]{0,40}$/u.test(posto2) && /^[1-9]\d*$/u.test(istanza) && !resto.length ? doc : null;
}
function risolviPosti(c) {
  if (!/^crz_[0-9A-Za-z]{6,40}$/u.test(c?.id) || !intero(c.versione) || !["ACCESA", "SPENTA", "GUASTA"].includes(c.statoVisibile)) return [];
  const posti = c.postiEffettivi ?? c.posti;
  if (!Array.isArray(posti)) return [];
  return posti.filter((p2) => testo(p2?.tipo)).map((p2) => {
    const nome = p2.tipo === "voce" && p2.apre !== void 0 ? p2.apre?.superficie : p2.superficie === void 0 ? "principale" : p2.superficie;
    return { ...p2, superficie: nome, documento: documentoDi(c, nome) };
  });
}
function el(tag, classe, ...figli) {
  const n = document.createElement(tag);
  if (classe) n.className = "evo-riquadro-" + classe;
  n.append(...figli);
  return n;
}
var div = (classe, ...figli) => el("div", classe, ...figli);
var span = (classe, ...figli) => el("span", classe, ...figli);
var nota = (...figli) => span("sotto", ...figli);
var ic = iconaCreazione;
function svg2(tag, attributi) {
  const nodo2 = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributi)) nodo2.setAttribute(k, String(v));
  return nodo2;
}
function spese(r, pagina) {
  const lingua2 = linguaCorrenteDiT();
  const euro = new Intl.NumberFormat(lingua2 === "qps" ? "en" : lingua2, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const breve = new Intl.NumberFormat(lingua2 === "qps" ? "en" : lingua2, { maximumFractionDigits: 2 });
  const totale = r.voci.reduce((t2, [, n]) => t2 + n, 0);
  if (!Number.isFinite(totale)) return null;
  const anello = svg2("svg", { viewBox: "0 0 140 140", "aria-hidden": true, fill: "none", "stroke-width": 12 });
  const archi = svg2("g", { transform: "rotate(-89 70 70)" });
  anello.append(archi);
  const legenda = div("legenda");
  const colori = ["accent", "info", "success", "warning", "danger"];
  let offset = 0;
  for (const [i, [voce, n]] of r.voci.entries()) {
    const colore = "var(--talos-" + colori[i % colori.length] + ")";
    const parte = totale ? n / totale * 100 : 0;
    const tratto = Math.max(0, parte - 0.8);
    if (tratto) archi.append(svg2("circle", {
      cx: 70,
      cy: 70,
      r: 61,
      pathLength: 100,
      stroke: colore,
      "stroke-dasharray": tratto + " " + (100 - tratto),
      "stroke-dashoffset": -offset
    }));
    offset += parte;
    const punto = span("punto");
    punto.style.background = colore;
    legenda.append(div("", punto, voce, el("b", "", euro.format(n) + " €")));
  }
  const centro = div("", nota(t("evoluzione.surface.total")), el("strong", "", breve.format(totale) + " €"));
  const fondo = div("fondo", nota(ic("clock"), r.aggiornato));
  if (pagina) fondo.append(pagina);
  return [
    div("periodo", el("h3", "", r.titolo), nota(r.periodo)),
    div("riepilogo", div("ciambella", anello, centro), legenda),
    fondo
  ];
}
function lettura(r) {
  const sintesi = el("dl", "sintesi");
  for (const [nome, valore] of r.voci) sintesi.append(el("dt", "", nome), el("dd", "", valore));
  return [
    div("documento", div("copertina", ic("book-marked")), div("", el("h3", "", r.titolo), nota(r.periodo))),
    sintesi,
    div("fondo", nota(ic("file"), r.fonte), nota(ic("eye"), t("evoluzione.surface.readOnly")))
  ];
}
function contenuto(posto2, disegnaComponenti2, pagina) {
  const s = posto2.documento?.createSurface;
  if (!s) return null;
  const r = s.dataModel?.riquadro;
  if (r === void 0 || posto2.tipo === "pagina") {
    if (!disegnaComponenti2) return null;
    const nodo2 = disegnaComponenti2(s.components, { dataModel: structuredClone(s.dataModel ?? {}) });
    return nodo2 ? [nodo2] : null;
  }
  if (!testo(r?.titolo) || !testo(r.periodo) || !Array.isArray(r.voci) || !r.voci.every((v) => Array.isArray(v) && v.length === 2 && testo(v[0]))) return null;
  if (r.tipo === "spese" && testo(r.aggiornato) && r.voci.every(([, n]) => Number.isFinite(n) && n >= 0))
    return spese(r, posto2.tipo === "home" ? pagina : null);
  if (r.tipo === "lettura" && testo(r.fonte) && r.voci.every(([, s2]) => testo(s2))) return lettura(r);
  return null;
}
function statoDi(c) {
  if (c.statoVisibile === "GUASTA") return ["bloccata", t("evoluzione.surface.blocked")];
  if (c.statoVisibile === "SPENTA") return ["spenta", t("evoluzione.state.off")];
  if (c.ultimaBuona !== c.versione && c.apertureRiuscite < c.sogliaBuona)
    return ["prova", t("evoluzione.surface.trial", { n: c.apertureRiuscite, totale: c.sogliaBuona })];
  return ["attiva", t("evoluzione.surface.active")];
}
function ferma(c, telefono2, dettagli) {
  const guasta = c.statoVisibile === "GUASTA";
  const errori = guasta && c.recupero?.motivo === "errori-del-disegnatore" && c.recupero.da === c.versione && c.recupero.a == null;
  const titolo = guasta ? errori ? t("evoluzione.surface.failureTitle") : t("evoluzione.surface.blocked") : t("evoluzione.surface.offTitle");
  const frase = guasta ? errori ? t("evoluzione.surface.failureHint", { versione: c.versione }) : t("evoluzione.surface.unavailable") : telefono2 ? t("evoluzione.surface.offPhone") : t("evoluzione.surface.offHint");
  const azione = dettagli(guasta ? t("evoluzione.surface.viewProblem") : t("evoluzione.surface.viewDetails"));
  return div(
    "ferma",
    span("quadro", ic(guasta ? "alert" : "pausa")),
    div("", el("h3", "", titolo), el("p", "", frase), azione)
  );
}
function indisponibile() {
  const messaggio = el("p", "errore", t("evoluzione.surface.unavailable"));
  messaggio.setAttribute("role", "status");
  return messaggio;
}
function creaOspiteSuperfici({
  disegnaComponenti: disegnaComponenti2,
  apriDettagli,
  apriPagina: naviga,
  telefono: telefono2 = () => globalThis.matchMedia?.("(max-width:740px)").matches
} = {}) {
  const montate = /* @__PURE__ */ new Map();
  function smontaSuperficie(nodo2) {
    if (nodo2 === void 0) {
      for (const n of montate.keys()) smontaSuperficie(n);
      return;
    }
    const voce = montate.get(nodo2);
    if (!voce) return;
    montate.delete(nodo2);
    voce.osservatore?.disconnect();
    nodo2.remove();
  }
  function apriPagina(c, posto2) {
    if (posto2?.documento && c.statoVisibile === "ACCESA") return naviga?.(c, posto2);
  }
  function montaSuperficie(c, destinazione, contenitore, { istanza = 1, sessionId, messageId } = {}) {
    if (!contenitore?.append || !intero(istanza) || !["home", "chat", "pagina"].includes(destinazione?.tipo)) return null;
    const posti = risolviPosti(c);
    const posto2 = posti.find((p2) => p2.tipo === destinazione.tipo && p2.superficie === (destinazione.superficie ?? "principale"));
    if (!posto2) return null;
    const tipo = posto2.tipo;
    if (tipo === "chat" && (!testo(sessionId) || !testo(messageId) || c.richiesta?.sessionId !== sessionId || c.richiesta?.messageId !== messageId)) return null;
    const surfaceId = [c.id, posto2.superficie, c.versione, tipo, istanza].join(".");
    for (const [n2, voce] of montate) {
      if (voce.id !== c.id) continue;
      if (voce.versione !== c.versione || voce.stato !== c.statoVisibile || n2.dataset.surfaceId === surfaceId)
        smontaSuperficie(n2);
    }
    const [stato, etichetta2] = statoDi(c);
    const nome = c.nome || c.titolo || t("evoluzione.creation");
    const n = document.createElement("article");
    n.className = "evo-riquadro";
    Object.assign(n.dataset, { posto: tipo, stato, surfaceId });
    n.setAttribute("aria-label", nome + " · " + etichetta2);
    const dentro = div("dentro");
    function pulsante3(azione, esegui, ...figli) {
      const b = el("button", "pulsante", ...figli);
      b.type = "button";
      b.dataset.azione = azione;
      b.disabled = !esegui;
      b.addEventListener("click", async () => {
        if (!esegui || b.disabled || !montate.has(n) || !n.isConnected) return;
        b.disabled = true;
        try {
          await esegui(b);
        } catch {
          if (montate.has(n)) dentro.replaceChildren(indisponibile());
        } finally {
          if (montate.has(n)) b.disabled = false;
        }
      });
      return b;
    }
    const dettagli = (figlio) => pulsante3("dettagli", apriDettagli && ((b) => apriDettagli(c, b)), figlio);
    const altro = dettagli(ic("dots"));
    altro.setAttribute("aria-label", t("evoluzione.surface.details", { nome }));
    n.append(div(
      "striscia",
      segnoCreazione(true),
      span("nome", nome),
      span("versione", "v" + c.versione),
      span("pill", etichetta2),
      altro
    ), dentro);
    if (c.statoVisibile !== "ACCESA") dentro.append(ferma(c, telefono2(), dettagli));
    else {
      const pagina = posto2.apre === void 0 ? posti.find((p2) => p2.tipo === "pagina") : posti.find((p2) => p2.tipo === "pagina" && p2.superficie === posto2.apre?.superficie);
      const apri = pagina?.documento && naviga ? pulsante3(
        "pagina",
        () => apriPagina(c, pagina),
        t("evoluzione.surface.openPage"),
        ic("chevron-right")
      ) : null;
      let nodi;
      try {
        nodi = contenuto(posto2, disegnaComponenti2, apri);
      } catch {
        nodi = null;
      }
      dentro.append(...nodi ?? [indisponibile()]);
      if (nodi && stato === "prova") {
        const restano = c.sogliaBuona - c.apertureRiuscite;
        dentro.append(div("avviso", restano === 1 ? t("evoluzione.surface.lastOpening") : t("evoluzione.surface.remaining", { n: restano })));
      }
    }
    contenitore.append(n);
    const osservatore = globalThis.MutationObserver && new MutationObserver(() => {
      if (montate.has(n) && !n.parentNode && contenitore.isConnected) contenitore.append(n);
    });
    montate.set(n, { id: c.id, versione: c.versione, stato: c.statoVisibile, osservatore });
    osservatore?.observe(contenitore, { childList: true });
    return n;
  }
  return { montaSuperficie, smontaSuperficie, apriPagina };
}

// src/components/evoluzione-ospiti.js
function collegaSuperfici({ sessione, sessioneInfo, apriCassetto, ...opzioni }) {
  const ospite = creaOspiteSuperfici(opzioni);
  const montate = /* @__PURE__ */ new Map();
  let richieste = [], osservatore, generazione = 0, testata = null;
  let lettura2, estesa, compatta;
  const mobile = globalThis.matchMedia?.("(max-width:860px)");
  function configuraHome(attiva) {
    const home = document.querySelector("#schermoHome");
    if (!home?.dataset || home.dataset.riquadri === "1" === attiva) return;
    if (attiva) home.dataset.riquadri = "1";
    else delete home.dataset.riquadri;
    home.dispatchEvent?.(new Event("talos:riquadri"));
  }
  function letturaSemplice(domanda, corpo) {
    const info = sessioneInfo?.();
    if (!info?.conclusa || info.attesaApprovazione || info.inAttesaApprovazione || info.interrotta || estesa === domanda) return null;
    const schermo = document.querySelector("#schermoChat");
    const telefono2 = opzioni.telefono();
    if (!schermo || !telefono2 && document.querySelector("[data-c=Inspector]")?.getClientRects().length) return null;
    const copie = corpo.querySelectorAll(".talos-message__copy .assistant-copy");
    const risposta = copie[0]?.textContent?.trim();
    if (copie.length !== 1 || !risposta || copie[0].querySelector("button,pre,a,table,img") || schermo.querySelector("#conversation.is-restoring,#userQuestionDock:not([hidden]),[data-c=ApprovalCard]")) return null;
    if (!lettura2?.radice.isConnected || lettura2.domanda !== domanda || lettura2.risposta !== risposta || lettura2.telefono !== telefono2) {
      lettura2?.radice.remove();
      lettura2 = creaLettura({
        info,
        domanda,
        risposta,
        telefono: telefono2,
        sessione,
        apriCassetto,
        espandi: () => {
          estesa = domanda;
          colloca();
        }
      });
      if (lettura2) schermo.append(lettura2.radice);
    }
    compatta = lettura2?.contenuto;
    return compatta;
  }
  function bersaglio(c, tipo) {
    if (tipo === "home") return document.querySelector("#schermoHome .workspace-home__columns") ?? document.querySelector("#schermoHome");
    const origine2 = c.richiesta;
    if (!origine2?.messageId || !origine2.sessionId || origine2.sessionId !== sessione?.()) return null;
    const messaggi2 = document.querySelectorAll("#conversation .talos-message--user");
    const domanda = [...messaggi2].find((n) => n.dataset.giro === origine2.messageId && n.dataset.giroDi === origine2.sessionId);
    if (!domanda) return null;
    const turno = domanda.closest?.("[data-turno=utente]");
    const risposta = turno?.nextElementSibling;
    if (risposta?.dataset.turno !== "utente") {
      const testo2 = risposta?.querySelector(".talos-message");
      if (testo2) return messaggi2.length === 1 && letturaSemplice(domanda, testo2) || testo2;
    }
    return turno ?? domanda.parentNode;
  }
  function aggiornaTestata() {
    const hero = document.querySelector("#schermoHome .workspace-home__hero");
    if (!hero || !apriCassetto || !opzioni.telefono?.() || !document.querySelector("#schermoHome .evo-riquadro")) {
      testata?.remove();
      testata = null;
      return;
    }
    if (testata?.isConnected) return;
    testata = document.createElement("div");
    testata.className = "evo-testa-home";
    const menu = document.createElement("button");
    menu.type = "button";
    menu.setAttribute("aria-label", t("evoluzione.manage.menu"));
    menu.append(iconaCreazione("menu"));
    menu.addEventListener("click", () => apriCassetto());
    const titolo = document.createElement("h2");
    titolo.textContent = t("modello.sidebar.home");
    testata.append(menu, titolo, iconaCreazione("home"));
    hero.before(testata);
  }
  function colloca() {
    compatta = null;
    for (const voce of richieste) {
      const { c, posto: posto2, istanza } = voce;
      const dove = bersaglio(c, posto2.tipo);
      const vecchia = montate.get(voce);
      if (vecchia && vecchia.dove === dove && vecchia.nodo?.isConnected) continue;
      if (vecchia) {
        ospite.smontaSuperficie(vecchia.nodo);
        montate.delete(voce);
      }
      if (!dove) continue;
      const nodo2 = ospite.montaSuperficie(c, posto2, dove, { istanza, ...c.richiesta });
      if (nodo2) {
        if (posto2.tipo === "home" && dove.firstChild !== nodo2) {
          nodo2.remove();
          dove.prepend(nodo2);
        }
        montate.set(voce, { dove, nodo: nodo2 });
      }
    }
    if (!compatta && lettura2) {
      lettura2.radice.remove();
      lettura2 = null;
    }
    aggiornaTestata();
  }
  function smonta() {
    testata?.remove();
    testata = null;
    ++generazione;
    osservatore?.disconnect();
    mobile?.removeEventListener?.("change", colloca);
    lettura2?.radice.remove();
    lettura2 = null;
    configuraHome(false);
    ospite.smontaSuperficie();
    montate.clear();
    richieste = [];
  }
  function aggiorna(creazioni) {
    smonta();
    const mia = generazione;
    for (const c of creazioni) {
      for (const [i, posto2] of risolviPosti(c).entries()) {
        if (posto2.tipo === "home" || posto2.tipo === "chat") richieste.push({ c, posto: posto2, istanza: i + 1 });
      }
    }
    if (!richieste.length) return;
    configuraHome(richieste.some((r) => r.posto.tipo === "home"));
    colloca();
    if (!globalThis.MutationObserver) return;
    osservatore = new MutationObserver(() => {
      if (mia === generazione) colloca();
    });
    for (const id of ["#schermoHome", "#conversation"]) {
      const regione = document.querySelector(id);
      if (regione) osservatore.observe(regione, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-giro", "data-giro-di", "class"] });
    }
    const root = document.documentElement;
    if (root) osservatore.observe(root, { attributes: true, attributeFilter: ["data-schermo"] });
    for (const n of [".talos-shell", "#userQuestionDock", "#composerInput"]) {
      const el8 = document.querySelector(n);
      if (el8) osservatore.observe(el8, { attributes: true, attributeFilter: ["class", "hidden", "disabled", "readonly"] });
    }
    mobile?.addEventListener?.("change", colloca);
  }
  return { aggiorna, smonta };
}

// src/components/evoluzione-aspetto.js
var API = "/api/v1/creazioni";
var icone = ["rocket", "coin", "book", "server", "train", "calc", "grid", "clock"];
var ancore = ["workspace", "tools", "sessions"];
var tr = (chiave, parametri) => t("evoluzione." + chiave, parametri);
function el2(tag, classe, ...figli) {
  const n = document.createElement(tag);
  n.className = classe;
  n.append(...figli);
  return n;
}
var div2 = (classe, ...figli) => el2("div", classe, ...figli);
function apriSceltaIcona(origine2, attuale, scegli) {
  const titolo = el2("h2", "", t("evoluzione.appearance.chooseIcon"));
  titolo.tabIndex = -1;
  titolo.setAttribute("autofocus", "");
  const chiudi = el2("button", "evo-tb evo-gh evo-ico", iconaCreazione("x"));
  chiudi.type = "button";
  chiudi.setAttribute("aria-label", t("chat.common.close"));
  const griglia = div2("evo-griglia-icone");
  const foglio2 = el2(
    "dialog",
    "evo-foglio-carta evo-foglio-icone",
    div2("evo-bp", titolo, chiudi),
    div2("evo-corpo", griglia)
  );
  foglio2.setAttribute("aria-label", titolo.textContent);
  function esci() {
    foglio2.close();
    foglio2.remove();
    if (origine2.isConnected) origine2.focus({ preventScroll: true });
  }
  chiudi.addEventListener("click", esci);
  foglio2.addEventListener("cancel", (e) => {
    e.preventDefault();
    esci();
  });
  foglio2.addEventListener("click", (e) => {
    if (e.target !== foglio2) return;
    const r = foglio2.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) esci();
  });
  for (const icona of icone) {
    const n = el2("button", "evo-tb" + (icona === attuale ? " evo-pri" : ""), iconaCreazione(icona));
    n.type = "button";
    n.dataset.ic = icona;
    n.setAttribute("aria-label", tr("appearance.icon." + icona));
    n.setAttribute("aria-pressed", String(icona === attuale));
    n.addEventListener("click", () => {
      if (!foglio2.open) return;
      esci();
      if (icona !== attuale) scegli(icona);
    });
    griglia.append(n);
  }
  origine2.closest(".evo-lato").parentNode.append(foglio2);
  foglio2.showModal();
}
async function salvaAspetto(apiPost, c, modifiche) {
  const { versione, impronta, revisione, revisioneAspetto } = c;
  const { creazione } = await apiPost(
    API + "/" + encodeURIComponent(c.id) + "/gestione/aspetto",
    { versione, impronta, revisione, revisioneAspetto, modifiche }
  );
  if (creazione?.id !== c.id || creazione.versione !== versione || creazione.impronta !== impronta || !creazione.revisioneAspetto || Object.entries(modifiche).some(([k, v]) => creazione.aspetto?.[k] !== v))
    throw new Error("VERSIONE_CAMBIATA");
}
function creaEditorAspetto({ c, tel, bozza, pulsante: pulsante3, modifica, salva }) {
  const attivo = !!c.revisioneAspetto && ["ACCESA", "SPENTA", "DA_ATTIVARE"].includes(c.statoVisibile);
  const nome = el2("input", "evo-campo");
  nome.maxLength = 40;
  nome.value = bozza.nome ?? c.nome;
  nome.setAttribute("aria-label", t("evoluzione.detail.name"));
  nome.dataset.aspetto = "nome";
  const avviso2 = div2("evo-errore evo-errore-nome");
  avviso2.setAttribute("role", "alert");
  const dove = el2("select", "evo-campo evo-sopra");
  dove.dataset.calmNative = "";
  dove.dataset.aspetto = "posto";
  dove.setAttribute("aria-label", t("evoluzione.detail.place"));
  const posti = ["group", "workspace", "homeOnly"];
  if (tel) posti.push("chatTile", "page");
  const postoSingolo = c.posti.length === 1 ? { chat: "chatTile", home: "homeOnly", pagina: "page" }[c.posti[0].tipo] : null;
  const posto2 = c.aspetto?.posto ?? postoSingolo ?? "group";
  for (const k of posti) {
    const op = el2("option", "", t("evoluzione.detail.place") + (tel ? " · " : ": ") + tr("place." + k));
    op.value = k;
    dove.append(op);
  }
  dove.selectedIndex = posti.indexOf(posto2);
  const fuoriElenco = [];
  if (dove.selectedIndex < 0) {
    dove.setAttribute("aria-description", tr("place." + posto2));
    fuoriElenco.push(div2("evo-piccolo evo-spiegazione", t("evoluzione.detail.place") + " · " + tr("place." + posto2)));
  }
  const icona = pulsante3(t("evoluzione.detail.icon"), attivo ? () => {
    if (icona.isConnected && !icona.disabled) apriSceltaIcona(icona, c.icona, (valore) => void invia({ icona: valore }));
  } : null, "evo-icona-aspetto", c.icona);
  icona.dataset.aspetto = "icona";
  icona.setAttribute("aria-haspopup", "dialog");
  nome.disabled = dove.disabled = !attivo;
  async function invia(modifiche) {
    if (nome.disabled || !nome.isConnected) return;
    const focale = document.activeElement;
    nome.disabled = dove.disabled = icona.disabled = true;
    try {
      await salva(modifiche, focale?.dataset?.aspetto);
    } finally {
      if (nome.isConnected) {
        nome.disabled = dove.disabled = icona.disabled = false;
        dove.selectedIndex = posti.indexOf(posto2);
        if (document.activeElement === document.body && focale?.isConnected) focale.focus({ preventScroll: true });
      }
    }
  }
  dove.addEventListener("change", () => {
    if (posti.includes(dove.value) && dove.value !== posto2) void invia({ posto: dove.value });
  });
  function pulisci() {
    avviso2.replaceChildren();
    nome.removeAttribute("aria-invalid");
  }
  function rinomina() {
    const valore = nome.value.trim();
    if (!valore || valore.length > 40 || !valore.isWellFormed() || /[<>\p{Cc}\p{Bidi_Control}]/u.test(valore)) {
      nome.setAttribute("aria-invalid", "true");
      avviso2.textContent = t("evoluzione.appearance.invalidName");
      return;
    }
    pulisci();
    nome.value = valore;
    if (valore !== c.nome) void invia({ nome: valore });
    else delete bozza.nome;
  }
  nome.addEventListener("input", () => {
    bozza.nome = nome.value;
    pulisci();
  });
  nome.addEventListener("change", rinomina);
  nome.addEventListener("keydown", (e) => {
    if (e.isComposing || e.repeat) return;
    if (e.key === "Enter") {
      e.preventDefault();
      rinomina();
    }
    if (e.key === "Escape" && nome.value !== c.nome) {
      e.stopPropagation();
      e.preventDefault();
      nome.value = c.nome;
      delete bozza.nome;
      pulisci();
    }
  });
  const richiesta = el2("input", "evo-campo evo-richiesta-modifica");
  richiesta.dataset.aspetto = "richiesta";
  richiesta.value = bozza.richiesta ?? "";
  richiesta.placeholder = t("evoluzione.detail.request");
  richiesta.setAttribute("aria-label", richiesta.placeholder);
  richiesta.maxLength = 4e3;
  richiesta.disabled = !modifica;
  if (!modifica) richiesta.title = t("evoluzione.manage.unavailable");
  richiesta.addEventListener("input", () => {
    bozza.richiesta = richiesta.value;
  });
  const inviaModifica = () => {
    if (!modifica || !richiesta.isConnected || nome.disabled && attivo) return;
    if (richiesta.value.trim()) modifica(richiesta.value);
    else richiesta.focus();
  };
  const prova = pulsante3(t("evoluzione.detail.try"), modifica ? inviaModifica : null, "evo-prova-modifica");
  richiesta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing && !e.repeat) {
      e.preventDefault();
      inviaModifica();
    }
  });
  const versione = Math.max(...c.versioni.map((v) => v.versione)) + 1;
  return [
    div2("evo-eyebrow", t("evoluzione.detail.appearance")),
    div2("evo-coppia", nome, icona),
    avviso2,
    dove,
    ...fuoriElenco,
    div2("evo-coppia evo-sopra", richiesta, prova),
    div2("evo-piccolo evo-spiegazione", tr(tel ? "detail.nextPhone" : "detail.nextVersion", { versione }))
  ];
}
function spostaVoce({ catalogo, barra, lavoro, invia }) {
  const { ordine, revisioneOrdine } = catalogo ?? {};
  if (!barra || !revisioneOrdine || !Array.isArray(ordine?.group) || !Array.isArray(ordine.workspace)) return;
  const ciclo = new AbortController();
  const ascolta = (n, tipo, fn, capture = false) => n.addEventListener(tipo, fn, { capture, signal: ciclo.signal });
  const testa = barra.querySelector(".evo-barra__testa");
  const tasti = /* @__PURE__ */ new Map();
  const gruppi = /* @__PURE__ */ new Map();
  let gesto, segnale;
  function esegui(voce, gruppo, primaDi) {
    if (voce === "group") {
      if (!ancore.includes(primaDi) || ordine.primaDi === primaDi) return;
    } else {
      const lista = ordine[gruppo];
      const i = lista.indexOf(voce);
      if (voce === primaDi || i >= 0 && (lista[i + 1] ?? null) === primaDi) return;
    }
    void invia({ revisioneOrdine, voce, gruppo, primaDi });
  }
  function tastiera(e, voce, gruppo) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing) return;
    const delta = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    const altro = e.key === "ArrowRight" ? "workspace" : e.key === "ArrowLeft" ? "group" : null;
    if (!delta && (!altro || voce === "group")) return;
    e.preventDefault();
    e.stopPropagation();
    if (voce === "group") {
      const primaDi = ancore[ancore.indexOf(ordine.primaDi) + delta];
      if (primaDi) esegui(voce, gruppo, primaDi);
    } else if (altro) {
      if (altro !== gruppo && lavoro) esegui(voce, altro, null);
    } else {
      const lista = ordine[gruppo].filter((id) => tasti.has(id));
      const i = lista.indexOf(voce);
      if (lista[i + delta]) esegui(voce, gruppo, lista[delta < 0 ? i - 1 : i + 2] ?? null);
    }
  }
  function destinazione(e) {
    const n = document.elementFromPoint(e.clientX, e.clientY);
    if (!n) return;
    const spazio2 = n.closest("#testataGruppoLavoro") || lavoro?.contains(n);
    if (gesto.voce === "group") {
      const primaDi = spazio2 ? "workspace" : n.closest("#testataGruppoStrumenti,#gruppoStrumenti") ? "tools" : n.closest(".talos-sidebar__sessions") ? "sessions" : null;
      if (primaDi) return { gruppo: "sidebar", primaDi, nodo: n.closest("button") ?? n };
      return;
    }
    const riga2 = n.closest(".evo-barra__voce");
    if (riga2) {
      const id = riga2.dataset.creazione;
      const gruppo = gruppi.get(id);
      if (!gruppo || id === gesto.voce || !riga2.contains(tasti.get(id))) return;
      const { top, height } = riga2.getBoundingClientRect();
      const dopo = e.clientY > top + height / 2;
      const lista = ordine[gruppo];
      return { gruppo, primaDi: dopo ? lista[lista.indexOf(id) + 1] ?? null : id, nodo: riga2, dopo };
    }
    if (spazio2 || barra.contains(n)) return { gruppo: spazio2 ? "workspace" : "group", primaDi: null, nodo: n };
  }
  function pulisci() {
    segnale?.classList.remove("evo-ordine-prima", "evo-ordine-dopo");
    segnale = null;
  }
  function termina() {
    pulisci();
    if (!gesto) return;
    const { tasto: tasto2, pointerId } = gesto;
    gesto = null;
    if (tasto2.hasPointerCapture?.(pointerId)) tasto2.releasePointerCapture(pointerId);
  }
  function collega(n, voce, gruppo) {
    if (!n) return;
    tasti.set(voce, n);
    gruppi.set(voce, gruppo);
    const intero2 = voce === "group";
    const aiuto = [t("evoluzione.appearance.moveUp") + " (Alt+↑)", t("evoluzione.appearance.moveDown") + " (Alt+↓)"];
    if (intero2) {
      n.tabIndex = 0;
      n.setAttribute("role", "group");
      n.setAttribute("aria-label", t("evoluzione.section"));
    } else {
      const spazi = gruppo === "group";
      aiuto.push(t("evoluzione.appearance.moveTo", { nome: tr(spazi ? "place.workspace" : "place.group") }) + (spazi ? " (Alt+→)" : " (Alt+←)"));
    }
    n.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown" + (intero2 ? "" : " Alt+ArrowLeft Alt+ArrowRight"));
    n.setAttribute("aria-description", aiuto.join(" · "));
    n.title = aiuto.join(" · ");
    n.classList.add("evo-ordinabile");
    ascolta(n, "keydown", (e) => {
      if (e.target === n) tastiera(e, voce, gruppo);
    });
    let sopprimiClic = false;
    ascolta(n, "click", (e) => {
      if (!sopprimiClic || !e.detail) return;
      sopprimiClic = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    ascolta(n, "pointerdown", (e) => {
      if (e.button !== 0 || e.isPrimary === false || gesto || intero2 && e.target.closest("button")) return;
      sopprimiClic = false;
      gesto = {
        voce,
        tasto: n,
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        sposta: () => {
          sopprimiClic = true;
        }
      };
      n.setPointerCapture?.(e.pointerId);
    });
  }
  if (ordine.group.length) collega(testa, "group", "sidebar");
  for (const [gruppo, contenitore] of [["group", barra], ["workspace", lavoro]]) {
    for (const riga2 of contenitore?.querySelectorAll(".evo-barra__voce") ?? []) {
      const id = riga2.dataset.creazione;
      if (ordine[gruppo].includes(id)) collega(riga2.querySelector(".evo-barra__apri"), id, gruppo);
    }
  }
  ascolta(document, "pointermove", (e) => {
    if (!gesto || e.pointerId !== gesto.pointerId) return;
    if (!gesto.attivo && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) < 5) return;
    gesto.attivo = true;
    gesto.sposta();
    pulisci();
    const d = destinazione(e);
    segnale = d?.nodo;
    segnale?.classList.add(d.dopo ? "evo-ordine-dopo" : "evo-ordine-prima");
  });
  ascolta(document, "pointerup", (e) => {
    if (!gesto || e.pointerId !== gesto.pointerId) return;
    const { voce, attivo } = gesto;
    const d = attivo && destinazione(e);
    termina();
    if (d) esegui(voce, d.gruppo, d.primaDi);
  });
  ascolta(document, "pointercancel", (e) => {
    if (gesto?.pointerId === e.pointerId) termina();
  });
  ascolta(document, "keydown", (e) => {
    if (gesto && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      termina();
    }
  }, true);
  return { fuoco: (voce) => tasti.get(voce)?.focus({ preventScroll: true }), smonta: () => {
    termina();
    ciclo.abort();
  } };
}

// src/components/evoluzione-ritardo.js
function finestra(w) {
  const v = w.visualViewport;
  const top = v?.offsetTop ?? 0, left = v?.offsetLeft ?? 0;
  return { top, left, bottom: top + (v?.height ?? w.innerHeight), right: left + (v?.width ?? w.innerWidth) };
}
function verificaVisibilita(n, area, parziale = false) {
  if (!n.isConnected || n.closest("[inert],[hidden],[aria-hidden=true]") || n.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return false;
  const r = n.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0) || r.left < area.left || r.right > area.right) return false;
  const a = Math.max(area.top, r.top), b = Math.min(area.bottom, r.bottom);
  if (b <= a || !parziale && (a > r.top || b < r.bottom)) return false;
  const passoX = Math.ceil(r.width / 54), passoY = Math.ceil((b - a) / 22);
  const bordo = Math.min(7, r.width / 3, (b - a) / 3);
  for (let i = 0; i <= passoY; i++) {
    for (let j = 0; j <= passoX; j++) {
      const x = r.left + bordo + j * (r.width - 2 * bordo) / passoX;
      const y = a + bordo + i * (b - a - 2 * bordo) / passoY;
      if (!n.contains(n.ownerDocument.elementFromPoint?.(x, y))) return false;
    }
  }
  return true;
}
function creaRitardoAttivazione({ carta, corpo, permessi: permessi2, bottone: bottone2, messaggio, corrente, riepilogo }) {
  const d = carta.ownerDocument, w = d.defaultView;
  bottone2.disabled = true;
  let pausa = false, finito = false, inizio = null, scadenza, fotogramma, letto = 0, lunghi = false;
  const rimuovi = [];
  function osserva(n, evento, fn) {
    if (!n) return;
    n.addEventListener(evento, fn, true);
    rimuovi.push(() => n.removeEventListener(evento, fn, true));
  }
  function scrivi(stato) {
    const testo2 = t("evoluzione.timer." + stato);
    if (messaggio.textContent !== testo2) messaggio.textContent = testo2;
  }
  function azzeraRitardo() {
    if (!bottone2.disabled) bottone2.disabled = true;
    if (inizio === null) return;
    bottone2.classList.remove("conta");
    w?.clearTimeout(scadenza);
    inizio = null;
  }
  function visibili() {
    if (!w || !carta.isConnected || !permessi2.length || !corrente()) return false;
    const v = finestra(w), c = corpo.getBoundingClientRect();
    const area = {
      top: Math.max(c.top, v.top),
      bottom: Math.min(c.bottom, v.bottom),
      left: Math.max(c.left, v.left),
      right: Math.min(c.right, v.right)
    };
    const prima = permessi2[0].getBoundingClientRect().top;
    const ultima = permessi2.at(-1).getBoundingClientRect().bottom;
    const fine = corpo.contains(bottone2) ? bottone2.getBoundingClientRect().bottom : ultima;
    if (riepilogo && (lunghi || fine - prima > area.bottom - area.top)) {
      lunghi = true;
      if (riepilogo.hidden) {
        if (!bottone2.hidden) bottone2.hidden = true;
        const tratto = { ...area, top: Math.max(prima, area.top), bottom: Math.min(ultima, area.bottom) };
        if (tratto.top > prima + letto + 0.5 || tratto.top >= tratto.bottom) return false;
        for (const n of permessi2) {
          const r = n.getBoundingClientRect();
          if (r.bottom > tratto.top && r.top < tratto.bottom && !verificaVisibilita(n, tratto, true)) return false;
        }
        letto = Math.max(letto, tratto.bottom - prima);
        if (letto < ultima - prima) return false;
        riepilogo.hidden = false;
        bottone2.hidden = false;
      }
      return verificaVisibilita(riepilogo, v) && verificaVisibilita(bottone2, v);
    }
    return permessi2.every((n) => verificaVisibilita(n, area)) && verificaVisibilita(bottone2, v);
  }
  function verifica2() {
    if (finito) return false;
    const sfocata = pausa || d.hidden || !d.hasFocus?.();
    if (sfocata || !visibili()) {
      azzeraRitardo();
      scrivi(sfocata ? "blur" : "visible");
      return false;
    }
    const ora = w.performance.now();
    if (inizio === null) {
      inizio = ora;
      void bottone2.offsetWidth;
      bottone2.classList.add("conta");
      scrivi("wait");
      scadenza = w.setTimeout(verifica2, 1e3);
    }
    if (ora - inizio < 1e3) return false;
    if (bottone2.disabled) bottone2.disabled = false;
    scrivi("ready");
    return true;
  }
  function ciclo() {
    verifica2();
    if (!finito) fotogramma = w?.requestAnimationFrame?.(ciclo);
  }
  function ridimensionata() {
    azzeraRitardo();
    letto = 0;
    lunghi = false;
    bottone2.hidden = false;
    if (riepilogo) riepilogo.hidden = true;
    verifica2();
  }
  function smontaRitardo() {
    finito = true;
    azzeraRitardo();
    w?.cancelAnimationFrame?.(fotogramma);
    for (const stacca of rimuovi.splice(0)) stacca();
  }
  osserva(w, "blur", (e) => {
    if (e.target === w) {
      pausa = true;
      verifica2();
    }
  });
  osserva(w, "focus", (e) => {
    if (e.target === w) {
      pausa = false;
      verifica2();
    }
  });
  osserva(w, "resize", ridimensionata);
  osserva(w?.visualViewport, "resize", ridimensionata);
  osserva(w?.visualViewport, "scroll", verifica2);
  osserva(d, "visibilitychange", verifica2);
  osserva(d, "scroll", verifica2);
  osserva(bottone2, "keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && (e.repeat || !verifica2())) e.preventDefault();
  });
  ciclo();
  return { pronto: verifica2, azzera: azzeraRitardo, smonta: smontaRitardo };
}

// src/components/evoluzione-carta.js
var tr2 = (chiave, parametri) => t("evoluzione." + chiave, parametri);
var lingua = () => linguaCorrenteDiT() === "it" ? "it" : "en";
var el3 = (tag, classe, ...figli) => {
  const n = document.createElement(tag);
  n.className = classe;
  n.append(...figli);
  return n;
};
var div3 = (classe, ...figli) => el3("div", classe, ...figli);
var span2 = (classe, ...figli) => el3("span", classe, ...figli);
function tasto(testo2, classe, clic, icona) {
  const n = el3("button", classe, testo2);
  n.type = "button";
  if (icona) n.prepend(iconaCreazione(icona));
  n.addEventListener("click", clic);
  return n;
}
function origine({ creataIl }) {
  const data = new Date(creataIl ?? NaN);
  if (!Number.isFinite(data.getTime())) return t("evoluzione.fromChat");
  return t("evoluzione.card.originWhen", {
    data: data.toDateString() === (/* @__PURE__ */ new Date()).toDateString() ? t("evoluzione.session.today") : data.toLocaleDateString(lingua()),
    ora: data.toLocaleTimeString(lingua(), { hour: "2-digit", minute: "2-digit", hour12: false })
  });
}
function postiDellaCarta(dati) {
  const tipi = dati.posti.map((p2) => p2.luogo?.startsWith("talos:") ? p2.luogo.slice(6) : p2.tipo);
  const voci = tipi.map((tipo) => {
    const nome = {
      voce: "card.oneEntry",
      barra: "card.oneEntry",
      pagina: "card.onePage",
      home: "place.homeTile",
      messaggi: "place.chatTile",
      chat: "place.chatTile",
      compositore: "composer",
      impostazioni: "settings",
      "barra-di-stato": "status"
    }[tipo];
    if (tipo.startsWith("voce/")) return t("evoluzione.view", { nome: tipo.slice(5) });
    return tr2(nome ?? "unknownPlace");
  });
  const coppia = tipi.length === 2 && tipi.includes("pagina") && tipi.some((k) => k === "barra" || k === "voce");
  const testo2 = coppia ? elenco([t("evoluzione.card.oneEntry"), t("evoluzione.card.onePage")]) : elenco(voci);
  return { testo: testo2, titolo: coppia ? t("evoluzione.card.pageEntry") : testo2 };
}
function differenze(dati) {
  const { aggiunte, rimosse, modificate } = dati.differenze;
  const cambiamenti = [[aggiunte, "added"], [rimosse, "removed"], [modificate, "changed"]].filter(([lista]) => lista.length).map(([lista, chiave]) => t("evoluzione.card." + chiave, { voci: elenco(lista) }));
  return [postiDellaCarta(dati).testo, ...cambiamenti].join(" · ");
}
function funzione(v) {
  const chiave = "evoluzione.cap." + v.capacita;
  const nome = t(chiave, { dominio: v.dominio });
  if (v.capacita === "chat.send") return v.testo ? t("evoluzione.sendText", { testo: v.testo }) : t("evoluzione.sendOnly");
  const dominio = v.dominio && !nome.includes(v.dominio) ? v.dominio : "";
  return [nome === chiave ? t("evoluzione.unavailable") : nome, v.server, v.attrezzo, dominio, v.cartella].filter(Boolean).join(" · ");
}
function letture(dati) {
  return elenco(dati.capacita.legge.map((v) => {
    let fonte = funzione(v);
    const s = v.aggiornaOgni;
    if (s) {
      const k = "evoluzione.card." + (s % 60 ? "second" : "minute");
      fonte = tn(k + "One", k + "Many", s % 60 ? s : s / 60, { fonte });
    }
    return t("evoluzione.card.readOnly", { fonte });
  })) || t("evoluzione.readsNothing");
}
function azioni(dati, foglioTelefono = false) {
  const azioni2 = [];
  for (const v of dati.capacita.fa) {
    if (azioni2.length) azioni2.push(el3("br", ""));
    azioni2.push(funzione(v));
    if (v.conferma) {
      if (foglioTelefono) azioni2.push(". ", t("evoluzione.card.confirmCheck"));
      else azioni2.push(": ", el3("b", "", t("evoluzione.card.confirm")));
    }
  }
  return azioni2.length ? azioni2 : [t("evoluzione.doesNothing")];
}
function rete(dati) {
  const domini = elenco(dati.capacita.rete);
  return domini ? t("evoluzione.detail.network", { domini }) : t("evoluzione.detail.noNetwork");
}
function costo({ costruzione, uso: uso2, esempio }) {
  function token(valore, esempio2 = false) {
    if (!Number.isSafeInteger(valore) || valore < 0) return t("evoluzione.card.unknown");
    const k = "evoluzione.card." + (esempio2 ? "example" : "tokens");
    return tn(k + "One", k + "Many", valore, { n: valore.toLocaleString(lingua()) });
  }
  return t("evoluzione.card.costDescription", { costruzione: token(costruzione, esempio), uso: token(uso2) });
}
function esito({ controlli }, breve = false) {
  const n = controlli.esiti.filter((v) => v.esito === "ok").length;
  const ok = n > 0 && n === controlli.superati && n === controlli.esiti.length;
  return span2("evo-pill " + (ok ? "ok" : "warn"), tr2(ok && !breve ? "card.passed" : "card.partial", { n }));
}
function riga(id, chiave, ...valore) {
  const n = div3("", span2("", tr2(chiave)), el3("p", "", ...valore));
  n.dataset.riga = id;
  return n;
}
function creaCartaCorta() {
  return div3(
    "evo-dichiarazioni",
    riga("legge", "card.permissions", t("evoluzione.card.unchanged")),
    riga("rete", "network", t("evoluzione.card.sameNetwork"))
  );
}
function disegnaDichiarazioni(dati, { messaggio, controlli }) {
  if (dati.tipo === "corta") return creaCartaCorta();
  const fonte = [origine(dati.origine)];
  if (messaggio && dati.origine.sessionId && dati.origine.messageId) {
    fonte.push(" · ", tasto(t("evoluzione.card.message"), "evo-link", () => messaggio(dati.origine)));
  }
  const versione = dati.ritorno.versione;
  return div3(
    "evo-dichiarazioni",
    riga("origine", "card.origin", ...fonte),
    riga("aggiunge", "adds", differenze(dati)),
    riga("legge", "reads", letture(dati)),
    riga("fa", "does", ...azioni(dati)),
    riga("mai", "card.never", t("evoluzione.card.prohibited")),
    riga("rete", "network", rete(dati)),
    riga("costo", "card.cost", costo(dati.costo)),
    riga("controlli", "card.checks", esito(dati), " ", tasto(t("evoluzione.detail.checks"), "evo-link", controlli)),
    riga("dove", "card.compatibility", tr2(dati.compatibilita.telefono ? "card.paired" : "card.pcOnly")),
    riga("avvisi", "card.warnings", elenco(dati.avvisi) || t("evoluzione.card.none")),
    riga("ritorno", "card.undo", versione ? t("evoluzione.card.back", { versione }) : t("evoluzione.card.disable"))
  );
}
function foglio(titolo, corpo, chiudi) {
  const x = tasto("", "evo-tb evo-gh evo-ico", chiudi, "x");
  x.setAttribute("aria-label", t("chat.common.close"));
  const intestazione = el3("h2", "", titolo);
  intestazione.tabIndex = -1;
  intestazione.setAttribute("autofocus", "");
  const n = el3("dialog", "evo-foglio-carta", div3("evo-bp", intestazione, x), corpo);
  n.setAttribute("aria-label", titolo);
  n.addEventListener("cancel", (e) => {
    e.preventDefault();
    chiudi();
  });
  n.addEventListener("click", (e) => {
    if (e.target === n && e.clientY < n.getBoundingClientRect().top) chiudi();
  });
  return n;
}
function apriControlli(dati, radice, chiudi, tel = false) {
  const riepilogo = esito(dati, true);
  const titolo = t("evoluzione.card.checks");
  const sommario = el3("summary", "", tel ? riepilogo : titolo);
  if (tel) sommario.setAttribute("aria-label", titolo + " · " + riepilogo.textContent);
  const dettagli = el3("details", "evo-prove", sommario);
  const elencoProve = el3("dl", "evo-dl");
  for (const { id, esito: esito2 } of dati.controlli.esiti) {
    elencoProve.append(el3("dt", "", t("evoluzione.card.check." + id)), el3("dd", "", t("evoluzione.card.check." + esito2)));
  }
  dettagli.append(elencoProve);
  const dl = el3(
    "dl",
    "evo-dl evo-permessi",
    el3("dt", "", t("evoluzione.detail.reads")),
    el3("dd", "", letture(dati)),
    el3("dt", "", t("evoluzione.detail.actions")),
    el3("dd", "", ...azioni(dati, tel)),
    el3("dt", "", t("evoluzione.network")),
    el3("dd", "", rete(dati))
  );
  const tutti = dati.capacita.fa.length && dati.capacita.fa.every((v) => v.conferma);
  const corpo = div3(
    "evo-corpo",
    tel ? dettagli : riepilogo,
    el3("h3", "evo-sopra", dati.nome, " ", segnoCreazione(true)),
    dl,
    el3("p", "evo-sotto", tr2(tutti ? "card.checkHint" : "card.checkOnly"))
  );
  if (!tel) corpo.append(dettagli);
  const n = foglio(t("evoluzione.detail.checks"), corpo, chiudi);
  radice.append(n);
  n.showModal();
  return n;
}
function anteprima(dati, contenuto2, tel, avviso2) {
  const versione = dati.versione;
  const lettura2 = dati.datiReali === true && dati.capacita.legge.length > 0;
  const testo2 = tr2(tel ? "preview.version" : lettura2 ? "preview.real" : "preview.pc", { versione });
  const striscia = div3("evo-striscia", segnoCreazione(true), span2("evo-nome", dati.nome), span2("evo-piccolo", testo2));
  return div3("evo-cornice evo-prova", striscia, div3("evo-dentro", contenuto2, avviso2));
}
function creaAnteprima(dati, frame, carta, tel, indietro) {
  const nome = el3("h2", "evo-tronca", dati.nome);
  const etichetta2 = span2("evo-pill info", t("evoluzione.preview.label"));
  if (!tel) {
    return div3(
      "evo-anteprima evo-main",
      div3("evo-bp", iconaCreazione(dati.icona), nome, etichetta2, el3("p", "", t("evoluzione.preview.explain"))),
      div3("evo-corpo", frame)
    );
  }
  const corpo = div3("evo-corpo", div3("evo-linea-prova", etichetta2, el3("p", "evo-sotto", t("evoluzione.previewHint"))), frame, carta);
  const allaCarta = () => carta.getBoundingClientRect().top < corpo.getBoundingClientRect().top + 155;
  function salto() {
    salta.textContent = tr2(allaCarta() ? "preview.jumpBack" : "preview.jumpCard");
  }
  const salta = tasto(t("evoluzione.preview.jumpCard"), "evo-tb evo-sm evo-salto", () => {
    corpo.scrollTop = allaCarta() ? 0 : corpo.scrollHeight;
    salto();
  });
  corpo.addEventListener("scroll", salto);
  const torna = tasto(t("evoluzione.manage.back"), "evo-tb evo-gh evo-indietro", indietro, "left");
  return div3("evo-anteprima evo-main", div3("evo-bp", torna, nome, salta), corpo);
}
function creaCartaAttiva({
  dati,
  requestId,
  contenuto: contenuto2,
  remoto = false,
  pcStretto = false,
  corrente,
  rispondi,
  messaggio,
  indietro = () => {
  },
  apriMenuAzioni,
  riprova
}) {
  const nodo2 = div3("evo-revisione");
  const media = globalThis.matchMedia?.("(max-width: 860px)");
  const corta = dati.tipo === "corta";
  let tel, carta, ritardo, menu, controlli, messaggioErrore, avviso2, spiegazione;
  let avviata = false, smontata = false, occupata = false, incerta = false;
  let si, no, altro, stato, corpo, riepilogo, permessi2, finestraCorta;
  function valida() {
    return !smontata && avviata && !occupata && carta.isConnected && (remoto || carta.dataset.requestId === requestId) && corrente() === true;
  }
  function spiega(dettaglio) {
    spiegazione = dettaglio;
    const chiave = dettaglio.servizio ? tel ? "preview.restartPhone" : "preview.restart" : dettaglio.testo ? "preview.send" : "preview.ask";
    avviso2.textContent = tr2(chiave, dettaglio);
  }
  function stacca() {
    ritardo?.smonta();
    ritardo = null;
    menu?.chiudi();
    menu = null;
    controlli?.close();
    controlli?.remove();
    controlli = null;
    finestraCorta?.close();
    finestraCorta = null;
  }
  function apriProve() {
    if (smontata || controlli) return;
    ritardo?.azzera();
    controlli = apriControlli(dati, nodo2, () => {
      controlli.close();
      controlli.remove();
      controlli = null;
    }, tel);
  }
  function mostraMenu(e) {
    if (!apriMenuAzioni || occupata || smontata) return;
    e.preventDefault();
    ritardo?.azzera();
    menu?.chiudi();
    const diContesto = e.type === "contextmenu";
    const posizione = diContesto ? { x: e.clientX, y: e.clientY } : { ancoraEl: altro };
    const attuale = carta;
    menu = apriMenuAzioni({
      etichetta: dati.nome,
      classe: "evo-menu",
      posizionamento: { ...posizione, focusElement: altro, fuoco: true },
      voci: [
        { etichetta: t("evoluzione.detail.checks"), icona: "i-eye", azione: apriProve },
        { etichetta: t("evoluzione.detail.export"), icona: "i-download", indisponibile: t("evoluzione.manage.unavailable") },
        ...remoto ? [] : [{
          etichetta: t("evoluzione.card.discard"),
          icona: "i-trash",
          pericoloso: true,
          azione: () => {
            if (carta === attuale) void invia("scarta");
          }
        }]
      ]
    });
  }
  function errore() {
    messaggioErrore.replaceChildren(t("evoluzione.card.uncertain"));
    if (riprova) messaggioErrore.append(" ", tasto(t("evoluzione.manage.retry"), "evo-link", riprova));
  }
  async function invia(esito2) {
    if (!valida() || esito2 === "attiva" && (!si || si.disabled || !ritardo?.pronto())) return;
    occupata = true;
    ritardo?.smonta();
    no.disabled = altro.disabled = true;
    try {
      const esitoConfermato = await rispondi(esito2);
      if (!smontata && esitoConfermato === false) {
        occupata = false;
        disegna();
        messaggioErrore.textContent = t("evoluzione.postFailed");
      }
    } catch {
      incerta = true;
      if (!smontata) errore();
    }
  }
  function disegna() {
    if (smontata) return;
    stacca();
    tel = media?.matches === true;
    const foglioCorto = corta && tel;
    nodo2.classList.toggle("evo-revisione--corta", foglioCorto);
    const locale = !remoto && (!tel || pcStretto);
    const nome = tr2(tel ? "card.phoneTitle" : "card.title", {
      nome: dati.nome,
      versione: dati.versione,
      posti: postiDellaCarta(dati).titolo
    });
    const testo2 = dati.origine?.testo;
    const richiesta = foglioCorto && remoto && typeof testo2 === "string" && testo2.trim();
    const etichetta2 = richiesta && dati.esempioRitocco === true ? "card.shortExample" : corta ? "card.short" : "card.eyebrow";
    const soprattitolo = div3("evo-eyebrow", tr2(etichetta2));
    const testa = foglioCorto ? soprattitolo : div3("evo-carta__testa", soprattitolo, el3("h3", "", nome));
    const righe = disegnaDichiarazioni(dati, { messaggio, controlli: apriProve });
    permessi2 = ["legge", "fa", "mai", "rete"].map((k) => righe.querySelector("[data-riga=" + k + "]")).filter(Boolean);
    corpo = div3("evo-carta__corpo", righe);
    if (corta) corpo.append(el3("p", "evo-sotto evo-sopra", t("evoluzione.card.escalation")));
    const comandi = div3("evo-carta__tasti");
    riepilogo = div3("evo-piccolo evo-riepilogo", t("evoluzione.card.summary", {
      letture: dati.capacita.legge.length,
      azioni: dati.capacita.fa.length,
      destinazioni: dati.capacita.rete.length
    }));
    riepilogo.hidden = true;
    const piede = div3("evo-carta__piede", riepilogo, comandi);
    const attuale = carta = el3("section", foglioCorto ? "evo-carta-corta real-approval-card" : "evo-carta real-approval-card", testa, corpo, piede);
    carta.setAttribute("aria-label", t("evoluzione.card.label"));
    if (!remoto) carta.dataset.requestId = requestId;
    carta.dataset.tipo = dati.tipo;
    carta.dataset.id = dati.id;
    carta.dataset.versione = String(dati.versione);
    const manda = (esito2) => () => {
      if (carta === attuale) void invia(esito2);
    };
    si = null;
    if (locale) {
      si = tasto(t("evoluzione.activate"), "evo-tb evo-pri evo-carta__attiva", manda("attiva"));
      si.disabled = true;
      si.append(span2("evo-riemp"));
      comandi.append(si);
      stato = div3("evo-piccolo evo-carta__messaggio", t("evoluzione.timer.wait"));
      stato.setAttribute("role", "status");
      piede.append(stato);
    } else comandi.append(span2("evo-stato-pc", iconaCreazione("pc"), t("evoluzione.manage.pc")), span2("evo-spazio"));
    no = tasto(t("evoluzione.later"), "evo-tb evo-carta__no" + (tel ? " evo-sm" : ""), manda("non-ora"));
    altro = tasto("", "evo-tb evo-gh evo-ico evo-altro evo-carta__altro", mostraMenu, "dots");
    altro.setAttribute("aria-label", tr2(tel ? "card.phoneMore" : "card.more", { nome: dati.nome }));
    altro.setAttribute("aria-haspopup", "menu");
    no.disabled = altro.disabled = occupata;
    comandi.append(no);
    if (locale) comandi.append(span2("evo-spazio"));
    if (!foglioCorto) {
      comandi.append(altro);
      carta.addEventListener("contextmenu", mostraMenu);
    }
    messaggioErrore = div3("evo-errore");
    messaggioErrore.setAttribute("role", "alert");
    piede.append(messaggioErrore);
    if (incerta) errore();
    avviso2 = div3("evo-avviso-prova");
    avviso2.setAttribute("role", "status");
    if (spiegazione) spiega(spiegazione);
    const frame = anteprima(dati, richiesta ? t("evoluzione.card.quotedRequest", { testo: richiesta }) : contenuto2, tel, avviso2);
    if (foglioCorto) {
      finestraCorta = foglio(t("evoluzione.card.change"), div3("evo-corpo", frame, carta), indietro);
      nodo2.replaceChildren(finestraCorta);
    } else {
      nodo2.replaceChildren(creaAnteprima(dati, frame, carta, tel, indietro));
      if (!tel) nodo2.append(carta);
    }
    if (avviata) arma();
  }
  function arma() {
    if (finestraCorta && !finestraCorta.open) finestraCorta.showModal();
    if (!si || occupata) return;
    const scorrimento = tel ? nodo2.querySelector(".evo-corpo") : corpo;
    ritardo = creaRitardoAttivazione({
      carta,
      corpo: scorrimento,
      permessi: permessi2,
      bottone: si,
      messaggio: stato,
      riepilogo,
      corrente: () => valida() && !controlli && !document.querySelector?.(".talos-menu-azioni.evo-menu")
    });
  }
  function avvia() {
    if (avviata || smontata) return;
    avviata = true;
    media?.addEventListener?.("change", disegna);
    arma();
  }
  function smonta() {
    smontata = true;
    media?.removeEventListener?.("change", disegna);
    stacca();
    nodo2.remove();
  }
  disegna();
  return { nodo: nodo2, get carta() {
    return carta;
  }, avvia, smonta, ritraduci: disegna, occupata: () => occupata, spiega };
}

// src/components/evoluzione-gestione.js
var API2 = "/api/v1/creazioni";
var SELEZIONE = "talos.evoluzione.selezione.v1";
var filtri = { tutte: "all", accese: "on", daAttivare: "pending", spente: "off", archiviate: "archived" };
var tr3 = (chiave, parametri) => t("evoluzione." + chiave, parametri);
var telefono = () => globalThis.matchMedia?.("(max-width: 860px)").matches === true;
function el4(tag, classe, ...figli) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  n.append(...figli);
  return n;
}
var span3 = (classe, ...figli) => el4("span", classe, ...figli);
var div4 = (classe, ...figli) => el4("div", classe, ...figli);
function pulsante(testo2, azione, classe = "", icona) {
  const n = el4("button", "evo-tb " + classe);
  n.type = "button";
  if (icona) n.append(iconaCreazione(icona));
  if (testo2) n.append(testo2);
  if (azione) n.addEventListener("click", azione);
  else {
    n.setAttribute("aria-disabled", "true");
    n.title = t("evoluzione.manage.unavailable");
    n.setAttribute("aria-description", n.title);
  }
  return n;
}
function senzaEsecutore(testo2, classe, icona) {
  const n = pulsante(testo2, null, classe, icona);
  const motivo = t("evoluzione.manage.noExecutor", { comando: testo2 });
  const nota3 = span3("evo-motivo-comando", motivo);
  nota3.setAttribute("role", "status");
  n.setAttribute("aria-description", motivo);
  n.title = motivo;
  const mostra = () => {
    if (n.isConnected && !nota3.isConnected) n.parentNode.append(nota3);
  };
  n.addEventListener("focus", mostra);
  n.addEventListener("click", mostra);
  n.addEventListener("blur", () => nota3.remove());
  n.addEventListener("keydown", (e) => {
    if (e.key === "Escape") nota3.remove();
  });
  return n;
}
function simbolo(icona, titolo, azione, classe) {
  const n = pulsante("", azione, "evo-gh evo-ico " + classe, icona);
  n.setAttribute("aria-label", titolo);
  n.title = titolo;
  return n;
}
function uso(c, breve = false) {
  if (!c.ultimoUso) return breve ? t("evoluzione.used.neverShort") : t("evoluzione.used.never");
  const d = new Date(c.ultimoUso), oggi = /* @__PURE__ */ new Date();
  if (d.toDateString() === oggi.toDateString()) {
    const ora = d.toLocaleTimeString(linguaCorrenteDiT(), { hour: "2-digit", minute: "2-digit" });
    return breve ? t("evoluzione.used.todayShort", { ora }) : t("evoluzione.used.today", { ora });
  }
  oggi.setDate(oggi.getDate() - 1);
  if (d.toDateString() === oggi.toDateString()) return breve ? t("evoluzione.used.yesterdayShort") : t("evoluzione.used.yesterday");
  return breve ? dataBreve(d) : t("evoluzione.used.date", { data: dataBreve(d) });
}
function posto(c) {
  const posti = {
    voce: "place.sidebarEntry",
    pagina: "place.page",
    home: "place.homeTile",
    chat: "place.chatTile",
    compositore: "composer",
    impostazioni: "settings",
    "barra-di-stato": "status",
    barra: "place.sidebarEntry"
  };
  return (c.postiEffettivi ?? c.posti).filter((p2) => !p2.implicita).map(
    (p2) => tr3(p2.gruppo === "workspace" ? "place.workspace" : posti[p2.tipo] ?? "unknownPlace")
  ).join(" · ") || t("evoluzione.unknownPlace");
}
function definizioni(coppie) {
  return el4("dl", "evo-dl", ...coppie.flatMap(([k, v]) => [el4("dt", "", tr3(k)), el4("dd", "", v)]));
}
function permessi(c) {
  const { legge = [], fa = [], rete: rete2 = [] } = c.capacita ?? {};
  function etichetta2(v) {
    const k = "evoluzione.cap." + v.capacita;
    const nome = t(k);
    const testo2 = nome !== k ? nome : v.capacita === "chat.send" ? t("evoluzione.sendOnly") : t("evoluzione.unavailable");
    return [testo2, v.attrezzo, v.dominio].filter(Boolean).join(" · ");
  }
  return definizioni([
    ["detail.reads", elenco(legge.map(etichetta2)) || t("evoluzione.readsNothing")],
    ["detail.actions", elenco(fa.map(etichetta2)) || t("evoluzione.doesNothing")],
    ["network", rete2.length ? t("evoluzione.detail.network", { domini: elenco(rete2) }) : t("evoluzione.detail.noNetwork")]
  ]);
}
function storia(c, precedente) {
  const righe = div4("evo-ver");
  const accesa = c.statoVisibile === "ACCESA";
  const versioni = [...c.versioni].sort((a, b) => Number(b.versione === c.versione) - Number(a.versione === c.versione) || b.versione - a.versione);
  for (const v of versioni) {
    const corrente = c.versione === v.versione;
    const r = div4("evo-v" + (corrente ? " on" : ""), el4("b", "", "v" + v.versione));
    if (corrente) r.append(accesa && v.buona ? span3("evo-pill ok", t("evoluzione.detail.good")) : pillStato(c));
    if (v.statoVersione === "IN_QUARANTENA" && !corrente) r.append(span3("evo-pill warn", t("evoluzione.state.broken")));
    const descrizione = v.descrizione !== c.nome ? v.descrizione : null;
    const data = dataBreve(new Date(v.creataIl));
    const breve = telefono() && !accesa && !descrizione;
    const nota3 = v.versione === 1 ? t("evoluzione.detail.firstVersion") : t("evoluzione.detail.previousVersion");
    r.append(span3("evo-q", breve ? corrente ? uso(c) : nota3 : [data, descrizione].filter(Boolean).join(" · ")));
    if (!corrente && accesa && v.approvata && v.statoVersione !== "IN_QUARANTENA") {
      const torna = v.puoTornare && precedente ? () => precedente(v) : null;
      r.append(pulsante(t(v.versione > c.versione ? "evoluzione.versions.restoreThis" : "evoluzione.detail.restoreVersion"), torna, "evo-sm"));
    }
    righe.append(r);
  }
  return righe;
}
function collegaOrdineDellaGestione(qui, opzioni) {
  qui.ordine?.smonta();
  if (qui.smontato) return;
  qui.ordine = spostaVoce({ ...opzioni, invia: async (corpo) => {
    if (qui.smontato || qui.spostamento) return;
    qui.spostamento = true;
    try {
      const risposta = await qui.apiPost(API2 + "/gestione/ordine", corpo);
      if (!risposta?.ordine || !risposta.revisioneOrdine) throw new Error("ordine");
      if (qui.smontato) return;
      await qui.aggiornaBarra();
      if (qui.smontato) return;
      if (corpo.gruppo === "workspace" && opzioni.lavoro?.hidden) document.querySelector("#testataGruppoLavoro")?.click();
      qui.ordine?.fuoco(corpo.voce);
      qui.toast?.(t("evoluzione.appearance.saved"));
    } catch (e) {
      if (qui.smontato) return;
      const cambiata = e?.status === 409 || e?.code === "VERSIONE_CAMBIATA";
      if (cambiata) {
        await qui.aggiornaBarra();
        if (qui.smontato) return;
        qui.ordine?.fuoco(corpo.voce);
      }
      const chiave = cambiata ? "manage.changed" : "appearance.failed";
      if (qui.toast) qui.toast(tr3(chiave));
      else qui.errore(chiave, qui.aggiornaBarra);
    } finally {
      qui.spostamento = false;
    }
  } });
}
async function modificaAspettoDellaGestione(qui, c, bozza, modifiche, fuoco) {
  if (qui.smontato || qui.pagina || qui.vista.hidden || qui.dettaglio !== c || qui.occupate.has(c.id)) return;
  const mia = qui.selezione;
  qui.occupate.add(c.id);
  try {
    await salvaAspetto(qui.apiPost, c, modifiche);
    if (qui.smontato) return;
    if (modifiche.nome) delete bozza.nome;
    if (mia === qui.selezione) qui.scelto = c.id;
    await qui.aggiornaBarra();
    if (qui.smontato || qui.pagina || qui.vista.hidden || qui.dettaglio?.id !== c.id) return;
    if (fuoco && (!document.activeElement?.isConnected || document.activeElement === document.body))
      qui.vista.querySelector("[data-aspetto=" + fuoco + "]")?.focus({ preventScroll: true });
    qui.toast?.(t("evoluzione.appearance.saved"));
  } catch (e) {
    if (qui.smontato || mia !== qui.selezione) return;
    const cambiata = e?.status === 409 || e?.code === "VERSIONE_CAMBIATA" || e?.message === "VERSIONE_CAMBIATA";
    qui.errore(cambiata ? "manage.changed" : "appearance.failed", cambiata ? qui.aggiornaBarra : () => qui.modificaAspetto(c, bozza, modifiche));
  } finally {
    qui.occupate.delete(c.id);
  }
}
function mostraPaginaDellaGestione(qui, nodo2, sotto) {
  ++qui.generazione;
  ++qui.selezione;
  qui.menu?.chiudi();
  qui.pagina = nodo2;
  if (sotto && telefono() && qui.dettaglio?.id === sotto.id && qui.dettaglio.inAttesa === sotto.versione) {
    const attuale = { ...qui.dettaglio, inAttesa: null, versioni: qui.dettaglio.versioni.filter((v) => v.versione !== sotto.versione) };
    qui.disegnaDettaglio(attuale, false);
    qui.vista.append(nodo2);
  } else qui.vista.replaceChildren(nodo2);
  qui.chiudiCassetto?.();
  qui.setView("creazione");
  qui.gruppo.hidden = true;
  document.querySelector("#testataGruppoStrumenti")?.setAttribute("aria-expanded", "false");
  qui.nav.removeAttribute("aria-current");
}
function sospendiDellaGestione(qui, recupera) {
  qui.recuperaImpostazioni = recupera;
  if (!recupera) return;
  ++qui.generazione;
  ++qui.selezione;
  qui.menu?.chiudi();
  qui.ordine?.smonta();
  qui.dati = qui.dettaglio = qui.pagina = null;
  if (!qui.vista.hidden) qui.setView("home");
  qui.vista.replaceChildren(qui.main, qui.avviso);
  qui.risultati.replaceChildren();
}
function apriGestioneDellaGestione(qui, opzioni = {}) {
  if (qui.recuperaImpostazioni) return qui.recuperaImpostazioni();
  if (qui.pagina) {
    qui.esciPagina();
    qui.pagina = null;
    qui.vista.replaceChildren(qui.main, qui.avviso);
  }
  qui.menu?.chiudi();
  qui.dettaglio = null;
  qui.rimuoviDettaglio();
  qui.risultati.replaceChildren();
  qui.main.hidden = false;
  qui.setView("creazione");
  if (opzioni.creazioneId) qui.scelto = opzioni.creazioneId;
  qui.filtro = opzioni.attesa && telefono() ? "daAttivare" : "tutte";
  qui.ricercaCampo.value = qui.ricerca = "";
  if (qui.gruppo.hidden && !document.documentElement?.matches("[data-sidebar=icone]")) {
    qui.gruppo.hidden = false;
    document.querySelector("#testataGruppoStrumenti")?.setAttribute("aria-expanded", "true");
  }
  qui.chiuso = false;
  qui.apertoSulTelefono = !!opzioni.dettaglio;
  qui.barra.tabIndex = -1;
  qui.barra.focus({ preventScroll: true });
  return qui.aggiornaGestione(null, opzioni.rinviata && !telefono());
}
function intestazioneDellaGestione(qui) {
  const vuota = qui.dati?.conteggi.tutte === 0;
  const crea = () => pulsante(t("evoluzione.manage.new"), qui.nuovaCreazione, "evo-pri", "plus");
  const importa = senzaEsecutore(t("evoluzione.manage.import"), telefono() ? "evo-sm" : "", !telefono() || vuota ? "up" : null);
  const titolo = el4("h2", "", t("evoluzione.manage.title"));
  const sottotitolo = el4("p", "evo-sotto", t("evoluzione.manage.subtitle"));
  qui.barra.replaceChildren(...telefono() ? [simbolo("menu", t("evoluzione.manage.menu"), qui.apriCassetto, "evo-menu-barra"), titolo] : [titolo, sottotitolo, span3("evo-spazio")], importa);
  if (!vuota) qui.barra.append(crea());
  if (vuota) {
    qui.main.classList.add("evo-vuota");
    const nota3 = span3("evo-piccolo", t("evoluzione.manage.emptyImport"));
    nota3.title = t("evoluzione.manage.unavailable");
    qui.corpo.replaceChildren(div4(
      "evo-stato-vuoto",
      div4("evo-icona-vuota", iconaCreazione("segno")),
      el4("h2", "", t("evoluzione.manage.empty")),
      el4("p", "", t("evoluzione.manage.emptyHint")),
      crea(),
      nota3
    ));
    return;
  }
  qui.main.classList.remove("evo-vuota");
  qui.ricercaCampo.placeholder = t("evoluzione.manage.search");
  qui.ricercaCampo.setAttribute("aria-label", qui.ricercaCampo.placeholder);
  qui.chips.setAttribute("aria-label", t("evoluzione.column.status"));
  qui.chips.replaceChildren();
  for (const k of Object.keys(filtri)) {
    const n = pulsante("", () => void qui.scegliFiltro(k), "evo-chip");
    n.className = "evo-chip";
    n.dataset.filtro = k;
    qui.chips.append(n);
  }
  if (telefono()) qui.corpo.replaceChildren(sottotitolo, el4("label", "evo-ricerca", iconaCreazione("find"), qui.ricercaCampo), qui.chips, qui.risultati);
  else {
    qui.chips.append(span3("evo-spazio"), qui.ricercaCampo);
    qui.corpo.replaceChildren(qui.chips, qui.risultati);
  }
}
function rigaDellaGestione(qui, c) {
  const n = div4("evo-riga");
  n.dataset.id = c.id;
  const apri = pulsante("", () => void qui.selezionaCreazione(c.id, true));
  apri.className = "evo-apri";
  const ic2 = span3("evo-ic", iconaCreazione(c.icona));
  const nome = span3("evo-nm", span3("evo-tronca", c.nome), telefono() ? "" : " ", segnoCreazione());
  const dove = span3("evo-dv", posto(c));
  const versione = span3("evo-vv", "v" + c.versione);
  const usata = span3("evo-uu", uso(c));
  if (telefono()) {
    apri.append(ic2, span3("evo-dati", span3("evo-linea", nome, versione), dove, span3("evo-linea", pillStato(c), usata)));
  } else {
    nome.append(dove);
    apri.append(ic2, nome, span3("", pillStato(c)), versione, usata);
  }
  const altro = qui.overflow(c);
  n.append(apri, altro);
  n.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    qui.mostraMenu(c, altro, e);
  });
  return n;
}
function listaDellaGestione(qui) {
  if (!qui.dati) return;
  if (!qui.corpo.contains(qui.chips) || !qui.dati.conteggi.tutte) qui.intestazione();
  for (const chip of qui.chips.querySelectorAll(".evo-chip")) {
    const k = chip.dataset.filtro;
    chip.textContent = t("evoluzione.filter." + filtri[k], { n: qui.dati.conteggi[k] });
    chip.setAttribute("aria-pressed", String(qui.filtro === k));
  }
  if (!qui.dati.creazioni.length) {
    qui.risultati.replaceChildren(div4(
      "evo-stato-vuoto",
      iconaCreazione("find"),
      el4("h3", "", t("evoluzione.manage.noResults")),
      el4("p", "", tr3(qui.ricerca ? "manage.noMatch" : "manage.noState")),
      pulsante(tr3(qui.ricerca ? "manage.clear" : "manage.showAll"), () => {
        void qui.scegliFiltro(qui.ricerca ? qui.filtro : "tutte", true);
        qui.ricercaCampo.focus();
      })
    ));
    return;
  }
  const testo2 = div4(
    "",
    el4("b", "", t("evoluzione.freedom.title")),
    " " + t("evoluzione.freedom.beforeMark") + " ",
    segnoCreazione(true),
    " " + tr3(telefono() ? "freedom.phone" : "freedom.afterMark")
  );
  const titoli = ["", "namePlace", "status", "version", "lastUse", ""].map((k) => span3("", k ? t("evoluzione.column." + k) : ""));
  qui.risultati.replaceChildren(
    ...telefono() ? [] : [div4("evo-intesta", ...titoli)],
    div4("evo-elenco", ...qui.dati.creazioni.map(qui.riga)),
    div4("evo-libero", iconaCreazione("segno"), testo2)
  );
}
async function aggiornaGestioneDellaGestione(qui, catalogo, rinviata = false) {
  if (qui.recuperaImpostazioni) return;
  const mia = ++qui.generazione;
  ++qui.selezione;
  const query = new URLSearchParams();
  if (qui.filtro !== "tutte") query.set("filtro", qui.filtro);
  if (qui.ricerca.trim()) query.set("q", qui.ricerca.trim());
  try {
    const risultato = !query.size && catalogo ? catalogo : await qui.apiGet(API2 + "/gestione" + (query.size ? "?" + query : ""));
    if (mia !== qui.generazione || qui.smontato) return;
    if (risultato?.schema !== "talos.evoluzione.gestione.v1" || !Array.isArray(risultato.creazioni) || !risultato.conteggi)
      throw new Error("gestione");
    qui.dati = risultato;
    impostaConteggioNav(qui.nav, qui.dati.conteggi.tutte);
    if (qui.vista.hidden || qui.pagina) return;
    qui.avviso.replaceChildren();
    qui.lista();
    if (!qui.dati.creazioni.some((c) => c.id === qui.scelto)) qui.scelto = qui.dati.creazioni[0]?.id ?? null;
    const attiva = rinviata && qui.dati.creazioni.find((c) => c.statoVisibile === "ACCESA");
    await qui.selezionaCreazione(qui.scelto, false, attiva?.id);
  } catch {
    if (!qui.smontato && mia === qui.generazione) qui.errore("manage.loadFailed", qui.aggiornaGestione);
  }
}
async function selezionaCreazioneDellaGestione(qui, id, esplicita = false, dettaglioDi) {
  const mia = ++qui.selezione;
  if (esplicita) {
    qui.apertoSulTelefono = telefono();
    qui.chiuso = false;
  }
  qui.scelto = id;
  qui.segna();
  if (id) {
    try {
      qui.storage?.setItem(SELEZIONE, id);
    } catch {
    }
  }
  id = dettaglioDi ?? id;
  const riga2 = qui.dati.creazioni.find((r) => r.id === id);
  const interruttore2 = qui.dettaglio?.id === id && qui.vista.querySelector(".evo-switch");
  const avevaFuoco = interruttore2 && interruttore2 === document.activeElement;
  if (qui.dettaglio?.id !== id || qui.dettaglio?.revisione !== riga2?.revisione || !id || qui.chiuso || telefono() && !qui.apertoSulTelefono) {
    qui.dettaglio = null;
    qui.rimuoviDettaglio();
    qui.main.hidden = false;
  }
  if (!id || qui.chiuso || telefono() && !qui.apertoSulTelefono) return;
  try {
    const risposta = await qui.apiGet(API2 + "/" + encodeURIComponent(id) + "/gestione");
    if (mia !== qui.selezione || qui.smontato || qui.vista.hidden) return;
    const c = risposta?.creazione;
    if (!c || c.id !== id || !Array.isArray(c.versioni)) throw new Error("dettaglio");
    if (c.revisione !== riga2?.revisione) {
      qui.errore("manage.changed", qui.aggiornaGestione);
      return;
    }
    qui.dettaglio = c;
    qui.disegnaDettaglio(c, esplicita);
    if (avevaFuoco && (document.activeElement === document.body || document.activeElement === interruttore2))
      qui.vista.querySelector(".evo-switch")?.focus({ preventScroll: true });
  } catch {
    if (mia === qui.selezione && !qui.smontato) qui.errore("manage.loadFailed", qui.aggiornaGestione);
  }
}
var NELLA_CHAT = ["riprendi", "modifica", "elimina-per-sempre"];
async function comandoDellaGestione(qui, c, operazione, versione = c, testo2) {
  if (qui.smontato || qui.occupate.has(c.id)) return;
  qui.occupate.add(c.id);
  const mia = qui.selezione;
  const target2 = { versione: versione.versione, impronta: versione.impronta, revisione: c.revisione };
  let esito2;
  try {
    if (NELLA_CHAT.includes(operazione)) {
      const id = c.richiesta?.sessionId;
      if (!await qui.apriPerRipresa(id) || qui.smontato || qui.sessione() !== id) return;
      if (operazione === "modifica") target2.testo = testo2;
    }
    esito2 = await qui.apiPost(API2 + "/" + encodeURIComponent(c.id) + "/gestione/" + operazione, target2);
    if (["riprendi", "elimina-per-sempre"].includes(operazione) && (esito2?.id !== c.id || esito2.versione !== versione.versione)) throw new Error(operazione);
    if (operazione === "modifica" && (esito2?.id !== c.id || esito2.sessionId !== c.richiesta.sessionId || esito2.versioneProssima !== Math.max(...c.versioni.map((v) => v.versione)) + 1)) throw new Error("modifica");
  } catch (e) {
    if (qui.smontato) return;
    if (NELLA_CHAT.includes(operazione) && qui.sessione() === c.richiesta?.sessionId) qui.setView("creazione");
    else if (mia !== qui.selezione) return;
    if (e?.code === "CREAZIONE_VECCHIA") qui.errore("versions.old", qui.aggiornaGestione);
    else if (e?.status === 409 || e?.code === "VERSIONE_CAMBIATA") qui.errore("manage.changed", qui.aggiornaGestione);
    else qui.errore("manage.failed", () => qui.comando(c, operazione, versione, testo2));
    return;
  } finally {
    qui.occupate.delete(c.id);
  }
  if (qui.smontato) return;
  if (operazione === "modifica") qui.bozze.delete(c.id);
  if (NELLA_CHAT.includes(operazione)) return;
  if (mia === qui.selezione && esito2?.creazione?.id === c.id) {
    if (operazione === "archivia" || operazione === "ripristina") {
      qui.filtro = operazione === "archivia" ? "archiviate" : "spente";
      qui.ricercaCampo.value = qui.ricerca = "";
      qui.scelto = c.id;
      qui.chiuso = false;
      qui.apertoSulTelefono = telefono();
    }
  }
  await qui.aggiornaBarra();
}
function mostraMenuDellaGestione(qui, c, n, e) {
  qui.menu?.chiudi();
  const archiviata = c.statoVisibile === "ARCHIVIATA";
  const voci = [{ etichetta: t("evoluzione.detail.open"), icona: "i-grid", azione: () => void qui.selezionaCreazione(c.id, true) }];
  if (qui.apriPagina && c.statoVisibile === "ACCESA" && c.postiEffettivi?.some((p2) => p2.tipo === "pagina"))
    voci.push({ etichetta: t("evoluzione.surface.openPage"), icona: "i-eye", azione: () => void qui.apriPagina(c.id) });
  if (c.statoVisibile === "ACCESA") voci.push({ etichetta: t("evoluzione.off"), icona: "i-x", azione: () => void qui.comando(c, "spegni") });
  voci.push({
    etichetta: tr3(archiviata ? "detail.restore" : "detail.archive"),
    icona: archiviata ? "i-undo" : "i-folder",
    azione: () => void qui.comando(c, archiviata ? "ripristina" : "archivia")
  });
  if (archiviata) voci.push({
    etichetta: t("evoluzione.detail.remove"),
    icona: "i-trash",
    ...qui.soloPc() ? { indisponibile: t("evoluzione.detail.removePc") } : { pericoloso: true, azione: () => void qui.comando(c, "elimina-per-sempre") }
  });
  qui.menu = qui.apriMenuAzioni({
    etichetta: c.nome,
    classe: "evo-menu",
    voci,
    posizionamento: { ...e ? { x: e.clientX, y: e.clientY } : { ancoraEl: n }, focusElement: n, fuoco: true }
  });
}
function disegnaDettaglioDellaGestione(qui, c, focus2) {
  const tel = telefono();
  const archiviata = c.statoVisibile === "ARCHIVIATA";
  const accesa = c.statoVisibile === "ACCESA";
  const attesa = c.statoVisibile === "DA_ATTIVARE";
  const rivedere = c.statoVisibile === "SPENTA" && !c.puoRiaccendere && c.puoRiprendere;
  const storico = archiviata || rivedere;
  const lato = el4("aside", "evo-lato");
  lato.dataset.id = c.id;
  lato.dataset.stato = c.statoVisibile;
  lato.setAttribute("aria-label", t("evoluzione.detail.title"));
  const indietro = tel ? pulsante(t("evoluzione.manage.back"), qui.chiudiDettaglio, "evo-gh evo-indietro", "left") : simbolo("x", t("chat.common.close"), qui.chiudiDettaglio, "evo-chiudi");
  const testa = div4("evo-lato-testa", iconaCreazione(c.icona), el4("h3", "", c.nome), segnoCreazione(!tel));
  if (tel) testa.prepend(indietro);
  else testa.append(span3("evo-spazio"));
  testa.append(qui.overflow(c));
  if (!tel) testa.append(indietro);
  const contenuto2 = div4("evo-lato-corpo");
  const piede = div4("evo-lato-piede");
  const archivia = pulsante(t("evoluzione.detail.archive"), () => void qui.comando(c, "archivia"), "evo-archivia" + (rivedere ? "" : " evo-sm evo-gh"));
  const riprendi = (v) => pulsante(
    tr3(rivedere && v.versione === c.versione ? "detail.authorize" : "detail.resume"),
    c.puoRiprendere && !tel ? () => void qui.comando(c, "riprendi", v) : null,
    "evo-sm evo-riprendi"
  );
  if (storico) {
    const descrizione = div4("", div4("evo-titolo", el4("b", "", archiviata ? c.nome : t("evoluzione.detail.restored")), pillStato(c)));
    if (archiviata) {
      const [prima2, dopo] = t("evoluzione.detail.restoreHint", { stato: "{stato}" }).split("{stato}");
      descrizione.append(
        el4("p", "evo-sotto", t("evoluzione.detail.archived")),
        el4("p", "evo-sotto", prima2, el4("b", "", t("evoluzione.state.off").toLocaleLowerCase(linguaCorrenteDiT())), dopo)
      );
      piede.append(pulsante(t("evoluzione.detail.restore"), () => void qui.comando(c, "ripristina"), "evo-pri evo-ripristina", "back"));
    } else {
      descrizione.append(
        el4("p", "evo-sotto", t("evoluzione.detail.restoredHint")),
        tel ? div4("evo-stato-pc evo-sopra", iconaCreazione("pc"), t("evoluzione.manage.pcAgain")) : riprendi(c)
      );
      piede.append(archivia, pulsante(t("evoluzione.detail.viewOff"), () => {
        qui.chiudiDettaglio();
        void qui.scegliFiltro("spente", true);
      }, "evo-pri"));
    }
    contenuto2.append(
      div4("evo-card evo-archivio", iconaCreazione(archiviata ? "box" : "back"), descrizione),
      definizioni([["detail.place", posto(c)], ["column.lastUse", uso(c, true)]])
    );
  } else {
    const stato = div4("evo-imp-riga");
    const interruttore2 = accesa || c.puoRiaccendere;
    const titolo = attesa && tel ? t("evoluzione.manage.pc") : pillStato(c).textContent;
    const suggerimento = attesa ? "manage.pending" : !interruttore2 ? "manage.unverified" : tel ? accesa ? "detail.phoneOn" : "detail.phoneOff" : "detail.switchHint";
    stato.append(div4("", el4("h4", "", titolo), el4("p", "", tr3(suggerimento))));
    if (interruttore2) {
      const sw = pulsante("", accesa || !tel ? () => void qui.comando(c, accesa ? "spegni" : "riaccendi") : null);
      sw.className = "evo-switch";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-label", t("evoluzione.creation") + " " + c.nome);
      sw.setAttribute("aria-checked", String(accesa));
      if (tel && !accesa) sw.title = t("evoluzione.detail.phoneOff");
      sw.append(el4("i"));
      stato.append(sw);
    }
    contenuto2.append(stato);
    if (attesa) stato.append(riprendi(c));
    if (tel && attesa) contenuto2.append(pulsante(t("evoluzione.preview.label"), () => qui.mostraAnteprima(c, c), "evo-sm evo-vedi-prova"));
    const bozza = qui.bozze.get(c.id) ?? {};
    qui.bozze.set(c.id, bozza);
    contenuto2.append(...creaEditorAspetto({
      c,
      tel,
      bozza,
      pulsante,
      salva: (modifiche, fuoco) => qui.modificaAspetto(c, bozza, modifiche, fuoco),
      modifica: accesa && !qui.soloPc() ? (testo2) => void qui.comando(c, "modifica", c, testo2) : null
    }));
    if (c.recupero) contenuto2.append(qui.versioni.mostraRecupero(c));
  }
  const candidata = c.versioni.find((v) => v.versione === c.inAttesa && v.versione !== c.versione);
  if (candidata && c.puoRiprendere) contenuto2.append(riprendi(candidata), " v" + candidata.versione);
  if (tel && candidata) contenuto2.append(pulsante(t("evoluzione.preview.label"), () => qui.mostraAnteprima(c, candidata), "evo-sm evo-vedi-prova"));
  contenuto2.append(
    div4("evo-eyebrow", t("evoluzione.detail.versions")),
    storia(c, tel ? null : (v) => qui.versioni.tornaAVersione(c, v)),
    div4("evo-eyebrow", tr3(storico ? "detail.past" : "detail.permissions")),
    permessi(c)
  );
  const controlli = pulsante(t("evoluzione.detail.checks"), () => {
    if (c.controlli?.esiti?.length) {
      if (lato.querySelector("dialog")) return;
      const foglio2 = apriControlli(c, lato, () => {
        foglio2.close();
        foglio2.remove();
      }, tel);
      return;
    }
    const stato = c.controlli?.esito === "verde" ? "detail.checkPassed" : "detail.checkUnknown";
    riepilogo.textContent = tr3(stato);
    riepilogo.scrollIntoView?.({ block: "nearest" });
  }, "evo-sm");
  if (storico) contenuto2.append(controlli);
  else piede.append(senzaEsecutore(t("evoluzione.detail.export"), "evo-sm", "down"), controlli, archivia);
  const riepilogo = div4("evo-piccolo");
  riepilogo.setAttribute("role", "status");
  contenuto2.append(riepilogo);
  lato.append(testa, contenuto2, piede);
  const prima = qui.vista.querySelector(".evo-lato");
  const scroll = prima?.dataset.id === c.id ? prima.querySelector(".evo-lato-corpo").scrollTop : 0;
  qui.rimuoviDettaglio();
  qui.main.hidden = tel;
  qui.vista.append(lato);
  contenuto2.scrollTop = scroll;
  if (focus2 && tel) indietro.focus({ preventScroll: true });
}
function ritraduciDellaGestione(qui) {
  qui.officina.textContent = t("modello.sidebar.toolWorkshop");
  qui.impostazioni.textContent = t("modello.settings.settings");
  qui.nav.querySelector(".talos-nav-item__label").textContent = t("evoluzione.manage.title");
  qui.tasto.setAttribute("aria-label", t("modello.sidebar.mainNavigation"));
  qui.chiudi.setAttribute("aria-label", t("app.shell.closeNavigation"));
  qui.nuova.replaceChildren(iconaCreazione("plus"), span3("evo-tronca", t("modello.sidebar.newSession")));
  qui.vista.setAttribute("aria-label", t("evoluzione.manage.title"));
  qui.intestazione();
  qui.lista();
  qui.segna();
  if (qui.dati && !qui.vista.hidden && !qui.pagina) void qui.selezionaCreazione(qui.scelto);
}
function smontaGestioneDellaGestione(qui) {
  qui.smontato = true;
  qui.ordine?.smonta();
  ++qui.selezione;
  ++qui.generazione;
  qui.media?.removeEventListener("change", qui.ritraduci);
  qui.menu?.chiudi();
  if (!qui.vista.hidden) qui.setView("home");
  const indice = qui.views.indexOf(qui.vista);
  if (indice !== -1) qui.views.splice(indice, 1);
  for (const n of [qui.vista, qui.nav, qui.sprite, ...qui.extra]) n.remove();
}
function chiudiDettaglioDellaGestione(qui) {
  ++qui.selezione;
  qui.apertoSulTelefono = false;
  qui.chiuso = true;
  qui.dettaglio = null;
  qui.rimuoviDettaglio();
  qui.main.hidden = false;
  qui.risultati.querySelector(".evo-riga.sel .evo-apri")?.focus({ preventScroll: true });
}
function creaGestioneUi({
  views,
  setView,
  storage,
  apiGet,
  apiPost,
  nuovaCreazione,
  apriCassetto,
  chiudiCassetto,
  apriMenuAzioni,
  apriPerRipresa,
  sessione,
  aggiornaBarra,
  versioni,
  esciPagina,
  mostraAnteprima,
  soloPc = telefono,
  toast,
  apriPagina
}) {
  const qui = {
    get ordine() {
      return ordine;
    },
    set ordine(v) {
      ordine = v;
    },
    get smontato() {
      return smontato;
    },
    set smontato(v) {
      smontato = v;
    },
    get spostamento() {
      return spostamento;
    },
    set spostamento(v) {
      spostamento = v;
    },
    get apiPost() {
      return apiPost;
    },
    set apiPost(v) {
      apiPost = v;
    },
    get aggiornaBarra() {
      return aggiornaBarra;
    },
    set aggiornaBarra(v) {
      aggiornaBarra = v;
    },
    get toast() {
      return toast;
    },
    set toast(v) {
      toast = v;
    },
    get errore() {
      return errore;
    },
    get pagina() {
      return pagina;
    },
    set pagina(v) {
      pagina = v;
    },
    get vista() {
      return vista;
    },
    get dettaglio() {
      return dettaglio;
    },
    set dettaglio(v) {
      dettaglio = v;
    },
    get occupate() {
      return occupate;
    },
    get selezione() {
      return selezione;
    },
    set selezione(v) {
      selezione = v;
    },
    get scelto() {
      return scelto;
    },
    set scelto(v) {
      scelto = v;
    },
    get modificaAspetto() {
      return modificaAspetto;
    },
    get generazione() {
      return generazione;
    },
    set generazione(v) {
      generazione = v;
    },
    get menu() {
      return menu;
    },
    set menu(v) {
      menu = v;
    },
    get disegnaDettaglio() {
      return disegnaDettaglio;
    },
    get chiudiCassetto() {
      return chiudiCassetto;
    },
    set chiudiCassetto(v) {
      chiudiCassetto = v;
    },
    get setView() {
      return setView;
    },
    set setView(v) {
      setView = v;
    },
    get gruppo() {
      return gruppo;
    },
    get nav() {
      return nav;
    },
    get recuperaImpostazioni() {
      return recuperaImpostazioni;
    },
    set recuperaImpostazioni(v) {
      recuperaImpostazioni = v;
    },
    get dati() {
      return dati;
    },
    set dati(v) {
      dati = v;
    },
    get main() {
      return main;
    },
    get avviso() {
      return avviso2;
    },
    get risultati() {
      return risultati;
    },
    get esciPagina() {
      return esciPagina;
    },
    set esciPagina(v) {
      esciPagina = v;
    },
    get rimuoviDettaglio() {
      return rimuoviDettaglio;
    },
    get filtro() {
      return filtro;
    },
    set filtro(v) {
      filtro = v;
    },
    get ricercaCampo() {
      return ricercaCampo;
    },
    get ricerca() {
      return ricerca;
    },
    set ricerca(v) {
      ricerca = v;
    },
    get chiuso() {
      return chiuso;
    },
    set chiuso(v) {
      chiuso = v;
    },
    get apertoSulTelefono() {
      return apertoSulTelefono;
    },
    set apertoSulTelefono(v) {
      apertoSulTelefono = v;
    },
    get barra() {
      return barra;
    },
    get aggiornaGestione() {
      return aggiornaGestione;
    },
    get nuovaCreazione() {
      return nuovaCreazione;
    },
    set nuovaCreazione(v) {
      nuovaCreazione = v;
    },
    get apriCassetto() {
      return apriCassetto;
    },
    set apriCassetto(v) {
      apriCassetto = v;
    },
    get corpo() {
      return corpo;
    },
    get chips() {
      return chips;
    },
    get scegliFiltro() {
      return scegliFiltro;
    },
    get selezionaCreazione() {
      return selezionaCreazione;
    },
    get overflow() {
      return overflow;
    },
    get mostraMenu() {
      return mostraMenu;
    },
    get intestazione() {
      return intestazione;
    },
    get riga() {
      return riga2;
    },
    get apiGet() {
      return apiGet;
    },
    set apiGet(v) {
      apiGet = v;
    },
    get lista() {
      return lista;
    },
    get segna() {
      return segna;
    },
    get storage() {
      return storage;
    },
    set storage(v) {
      storage = v;
    },
    get apriPerRipresa() {
      return apriPerRipresa;
    },
    set apriPerRipresa(v) {
      apriPerRipresa = v;
    },
    get sessione() {
      return sessione;
    },
    set sessione(v) {
      sessione = v;
    },
    get comando() {
      return comando;
    },
    get bozze() {
      return bozze;
    },
    get apriPagina() {
      return apriPagina;
    },
    set apriPagina(v) {
      apriPagina = v;
    },
    get apriMenuAzioni() {
      return apriMenuAzioni;
    },
    set apriMenuAzioni(v) {
      apriMenuAzioni = v;
    },
    get chiudiDettaglio() {
      return chiudiDettaglio;
    },
    get mostraAnteprima() {
      return mostraAnteprima;
    },
    set mostraAnteprima(v) {
      mostraAnteprima = v;
    },
    get soloPc() {
      return soloPc;
    },
    set soloPc(v) {
      soloPc = v;
    },
    get versioni() {
      return versioni;
    },
    set versioni(v) {
      versioni = v;
    },
    get officina() {
      return officina;
    },
    get impostazioni() {
      return impostazioni;
    },
    get tasto() {
      return tasto2;
    },
    get chiudi() {
      return chiudi;
    },
    get nuova() {
      return nuova2;
    },
    get media() {
      return media;
    },
    get ritraduci() {
      return ritraduci;
    },
    get views() {
      return views;
    },
    set views(v) {
      views = v;
    },
    get sprite() {
      return sprite;
    },
    get extra() {
      return extra;
    }
  };
  const centro = document.querySelector("#centro");
  const gruppo = document.querySelector("#gruppoStrumenti");
  if (!centro || !gruppo) return null;
  let filtro = "tutte", ricerca = "", scelto = null, dettaglio = null, dati = null;
  let generazione = 0, selezione = 0, smontato = false, menu = null, chiuso = false;
  let apertoSulTelefono = false;
  let pagina = null;
  const bozze = /* @__PURE__ */ new Map();
  const occupate = /* @__PURE__ */ new Set();
  let ordine, spostamento = false, recuperaImpostazioni = null;
  try {
    scelto = storage?.getItem(SELEZIONE);
  } catch {
  }
  const vista = el4("section", "view-pane evo-gestione");
  vista.id = "schermoCreazione";
  vista.dataset.view = "creazione";
  vista.hidden = true;
  const main = div4("evo-main");
  const corpo = div4("evo-corpo");
  const barra = div4("evo-bp");
  const ricercaCampo = el4("input", "evo-campo evo-cerca");
  ricercaCampo.type = "search";
  ricercaCampo.maxLength = 120;
  const chips = div4("evo-filtri");
  chips.setAttribute("role", "group");
  const risultati = div4("evo-risultati");
  risultati.setAttribute("aria-live", "polite");
  const avviso2 = div4("evo-avvertimento");
  avviso2.setAttribute("role", "alert");
  main.append(barra, corpo);
  vista.append(main, avviso2);
  centro.append(vista);
  views.push(vista);
  const nav = creaNavItem({ vaia: "creazione", icona: "i-segno", etichetta: t("evoluzione.manage.title") }, { onApri: apriGestione });
  nav.classList.add("evo-gestione-nav");
  gruppo.append(nav);
  const sprite = spriteCreazioni();
  document.body.append(sprite);
  const extra = [];
  function aggiungi(padre, nodo2) {
    if (padre) {
      padre.append(nodo2);
      extra.push(nodo2);
    }
  }
  const brand = document.querySelector(".talos-brand");
  const tasto2 = pulsante("T", () => {
    const azioni2 = [
      "#notificationsBtn",
      "#telefoniRemoto",
      "#sessionsCollapseBtn",
      "#sessionSelectionToggle",
      '.talos-sidebar__foot [data-vaia="impostazioni"]'
    ].map((s) => document.querySelector(s)).filter(Boolean);
    const campo = document.querySelector(".talos-sidebar__actions input");
    menu?.chiudi();
    menu = apriMenuAzioni({
      etichetta: "TALOS",
      classe: "evo-menu",
      posizionamento: { ancoraEl: tasto2, fuoco: true },
      voci: [{ etichetta: t("modello.sidebar.searchChatTitles"), icona: "i-search", azione: () => {
        campo?.parentNode.classList.add("evo-ricerca-chat");
        campo?.focus();
        campo?.addEventListener("blur", () => campo.parentNode.classList.remove("evo-ricerca-chat"), { once: true });
      } }, ...azioni2.map((n) => ({ etichetta: n.getAttribute("aria-label") || n.title, icona: n.querySelector("use")?.getAttribute("href")?.slice(1), azione: () => n.click() }))]
    });
  }, "evo-logo");
  tasto2.setAttribute("aria-haspopup", "menu");
  aggiungi(brand, tasto2);
  const chiudi = simbolo("x", t("app.shell.closeNavigation"), () => chiudiCassetto(), "evo-chiudi-barra");
  aggiungi(brand, chiudi);
  const nuova2 = pulsante("", nuovaCreazione, "evo-nuova-sessione");
  aggiungi(document.querySelector(".talos-sidebar__actions"), nuova2);
  const officina = span3("evo-officina");
  const impostazioni = span3("evo-voce-impostazioni");
  aggiungi(document.querySelector('.talos-sidebar [data-vaia="officina"]'), officina);
  const piedeBarra = document.querySelector('.talos-sidebar__foot [data-vaia="impostazioni"]');
  aggiungi(piedeBarra, iconaCreazione("gear"));
  aggiungi(piedeBarra, impostazioni);
  for (const [k, i] of Object.entries({ home: "home", modelli: "cpu", capability: "blocks", officina: "wrench", automazioni: "clock", doctor: "steth" })) {
    const n = document.querySelector('.talos-sidebar [data-vaia="' + k + '"]');
    if (n) {
      const ic2 = iconaCreazione(i);
      n.prepend(ic2);
      extra.push(ic2);
    }
  }
  const media = globalThis.matchMedia?.("(max-width: 860px)");
  media?.addEventListener("change", ritraduci);
  vista.addEventListener("keydown", (e) => {
    if (!pagina && e.key === "Escape" && !e.target.closest?.("dialog") && vista.querySelector(".evo-lato")) {
      e.stopPropagation();
      e.preventDefault();
      chiudiDettaglio();
    }
  });
  ricercaCampo.addEventListener("input", () => {
    ricerca = ricercaCampo.value;
    chiuso = false;
    void aggiornaGestione();
  });
  function errore(chiave, azione) {
    avviso2.replaceChildren(span3("", tr3(chiave)), pulsante(t("evoluzione.manage.retry"), () => {
      avviso2.replaceChildren();
      void azione();
    }, "evo-sm evo-riprova"));
  }
  function collegaOrdine(...a) {
    return collegaOrdineDellaGestione(qui, ...a);
  }
  function modificaAspetto(...a) {
    return modificaAspettoDellaGestione(qui, ...a);
  }
  function mostraPagina(...a) {
    return mostraPaginaDellaGestione(qui, ...a);
  }
  function sospendi(...a) {
    return sospendiDellaGestione(qui, ...a);
  }
  function apriGestione(...a) {
    return apriGestioneDellaGestione(qui, ...a);
  }
  function scegliFiltro(k, pulisci = false) {
    filtro = k;
    if (pulisci) ricercaCampo.value = ricerca = "";
    chiuso = false;
    return aggiornaGestione();
  }
  function intestazione(...a) {
    return intestazioneDellaGestione(qui, ...a);
  }
  function riga2(...a) {
    return rigaDellaGestione(qui, ...a);
  }
  function lista(...a) {
    return listaDellaGestione(qui, ...a);
  }
  function segna() {
    for (const r of risultati.querySelectorAll(".evo-riga")) {
      const selezionata = r.dataset.id === scelto;
      r.classList.toggle("sel", selezionata);
      r.querySelector(".evo-apri").setAttribute("aria-pressed", String(selezionata));
    }
  }
  function rimuoviDettaglio() {
    vista.querySelector(".evo-foglio-icone")?.remove();
    vista.querySelector(".evo-lato")?.remove();
  }
  function chiudiDettaglio(...a) {
    return chiudiDettaglioDellaGestione(qui, ...a);
  }
  function aggiornaGestione(...a) {
    return aggiornaGestioneDellaGestione(qui, ...a);
  }
  function selezionaCreazione(...a) {
    return selezionaCreazioneDellaGestione(qui, ...a);
  }
  function comando(...a) {
    return comandoDellaGestione(qui, ...a);
  }
  function overflow(c) {
    const n = simbolo("dots", t("app.common.actionsFor", { nome: c.nome }), () => mostraMenu(c, n), "evo-altro");
    n.setAttribute("aria-haspopup", "menu");
    return n;
  }
  function mostraMenu(...a) {
    return mostraMenuDellaGestione(qui, ...a);
  }
  function disegnaDettaglio(...a) {
    return disegnaDettaglioDellaGestione(qui, ...a);
  }
  function ritraduci(...a) {
    return ritraduciDellaGestione(qui, ...a);
  }
  ritraduci();
  function smontaGestione(...a) {
    return smontaGestioneDellaGestione(qui, ...a);
  }
  return { sospendi, apriGestione, mostraPagina, aggiornaGestione, selezionaCreazione, chiudiDettaglio, ritraduci, smontaGestione, collegaOrdine };
}

// src/components/evoluzione-elimina.js
function cartaElimina(qui, el8, requestId, azione, sessionId) {
  const c = el8("div", "evo-carta real-approval-card");
  c.dataset.requestId = requestId;
  c.setAttribute("role", "alertdialog");
  const testa = el8("div", "evo-carta__titolo", () => t("evoluzione.askDelete", { nome: azione.nome || t("evoluzione.creation") }));
  testa.id = "evo-elimina-titolo-" + requestId;
  const righe = el8("dl", "evo-carta__righe");
  righe.id = "evo-elimina-testo-" + requestId;
  righe.append(el8("dt", "", () => t("evoluzione.removes")), el8("dd", "", () => t("evoluzione.deleteAll")));
  c.setAttribute("aria-labelledby", testa.id);
  c.setAttribute("aria-describedby", righe.id);
  const dettagli = el8("details", "evo-carta__dettagli");
  dettagli.append(el8("summary", "", () => t("evoluzione.details")), el8("code", "", `${azione.idCreazione} · v${azione.versione} · ${azione.impronta ?? ""}`));
  const sì = el8("button", "evo-carta__attiva", () => t("evoluzione.detail.remove"));
  sì.type = "button";
  sì.disabled = true;
  const no = el8("button", "evo-carta__no", () => t("app.common.cancel"));
  no.type = "button";
  const bottoni = el8("div", "evo-carta__bottoni sheet-actions");
  bottoni.append(no, sì);
  const consenso = el8("div", "evo-carta__consenso");
  consenso.append(testa, righe, dettagli, bottoni);
  c.append(consenso);
  let risposta = false, timer, errore;
  const daVedere = [testa, righe, bottoni], inVista = /* @__PURE__ */ new Set();
  const attendi = () => {
    clearTimeout(timer);
    if (inVista.size === daVedere.length && !document.hidden) timer = setTimeout(() => {
      sì.disabled = false;
      ferma2();
    }, 1e3);
  };
  const osservatori = daVedere.map((nodo2) => new IntersectionObserver((voci) => {
    if (voci.at(-1).intersectionRatio >= 0.95) inVista.add(nodo2);
    else inVista.delete(nodo2);
    attendi();
  }, { threshold: 0.95 }));
  function ferma2() {
    clearTimeout(timer);
    for (const o of osservatori) o.disconnect();
    document.removeEventListener("visibilitychange", attendi);
  }
  c._fermaAttivazione = ferma2;
  c._rispostaDataQui = () => risposta;
  const rispondi = async (approvato) => {
    if (risposta || approvato && sì.disabled) return;
    risposta = true;
    no.disabled = true;
    errore?.remove();
    try {
      await qui.apiPost(`/api/v1/sessions/${sessionId}/approve`, { requestId, approvato });
    } catch {
      risposta = no.disabled = false;
      errore = el8("p", "evo-errore", () => t("evoluzione.postFailed"));
      c.append(errore);
      return;
    }
    ferma2();
    c.classList.add("evo-carta--risposta");
    bottoni.remove();
  };
  sì.addEventListener("click", () => void rispondi(true));
  no.addEventListener("click", () => void rispondi(false));
  document.addEventListener("visibilitychange", attendi);
  osservatori.forEach((o, i) => o.observe(daVedere[i]));
  qui.nellaChat(c);
  no.focus();
  return c;
}

// src/components/evoluzione-versioni.js
var tr4 = (chiave, parametri) => t("evoluzione." + chiave, parametri);
var percorso = (c) => "/api/v1/creazioni/" + encodeURIComponent(c.id) + "/gestione";
var identita = (v) => ({ versione: v.versione, impronta: v.impronta });
var target = (c, v = c) => ({ ...identita(v), revisione: c.revisione });
var ammissibile = (v) => v?.approvata && v.statoVersione !== "IN_QUARANTENA" && (v.puoTornare || v.richiedeCarta);
var quando = (v) => v.attivataIl ? new Date(v.attivataIl).getTime() : NaN;
async function segnalaApertura(apiPost, c, esito2 = "completa", aperturaId = crypto.randomUUID()) {
  return apiPost(percorso(c) + "/uso", { ...identita(c), aperturaId, esito: esito2 });
}
function el5(tag, classe, ...figli) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  n.append(...figli);
  return n;
}
var div5 = (classe, ...figli) => el5("div", classe, ...figli);
var span4 = (classe, ...figli) => el5("span", classe, ...figli);
function pulsante2(testo2, azione, classe = "evo-sm", icona) {
  const n = el5("button", "evo-tb " + classe);
  n.type = "button";
  if (icona) n.append(iconaCreazione(icona));
  if (testo2) n.append(testo2);
  if (azione) n.addEventListener("click", () => {
    if (n.isConnected && !n.closest("[hidden]")) azione(n);
  });
  else {
    n.setAttribute("aria-disabled", "true");
    n.title = t("evoluzione.versions.pc");
    n.setAttribute("aria-description", n.title);
  }
  return n;
}
function simbolo2(icona, titolo, azione) {
  const n = pulsante2("", azione, "evo-gh evo-ico", icona);
  n.setAttribute("aria-label", titolo);
  n.title = titolo;
  return n;
}
function nota2(c, v) {
  const d = new Date(v.creataIl);
  const data = Number.isFinite(d.getTime()) ? d.toDateString() === (/* @__PURE__ */ new Date()).toDateString() ? t("evoluzione.used.todayShort", { ora: d.toLocaleTimeString(linguaCorrenteDiT(), { hour: "2-digit", minute: "2-digit" }) }) : d.toLocaleDateString(linguaCorrenteDiT(), { day: "numeric", month: "short" }) : "";
  const descrizione = v.descrizione !== c.nome && v.descrizione || (v.versione === 1 ? t("evoluzione.detail.firstVersion") : "");
  return [data, descrizione].filter(Boolean).join(" · ");
}
function trascorso(v) {
  const inizio = v.primaAttivataIl ?? v.attivataIl;
  const minuti = Math.floor((Date.now() - Date.parse(inizio)) / 6e4);
  if (!Number.isFinite(minuti)) return "";
  return minuti <= 0 ? t("evoluzione.versions.now") : minuti < 60 ? tn("evoluzione.versions.minuteOne", "evoluzione.versions.minuteMany", minuti) : t("evoluzione.versions.since", { data: new Date(inizio).toLocaleString(linguaCorrenteDiT(), { dateStyle: "short", timeStyle: "short" }) });
}
function mostraRecuperoDelleVersioni(qui, c) {
  if (!c?.recupero) return null;
  const { da, a, motivo, puoRiprovare } = c.recupero;
  const guasta = c.versioni?.find((v) => v.versione === da);
  const interrotta = motivo === "errori-del-disegnatore";
  const testo2 = tr4(!a ? "recovery.noFallback" : !interrotta ? "recovery.integrity" : qui.stretto() ? "recovery.reasonPhone" : "recovery.reason", { da, a });
  const titolo = el5("b", "", c.nome);
  const dettagli = div5("evo-piccolo evo-recupero-info", tr4(a && interrotta ? "recovery.story" : "recovery.history", { da, a }));
  dettagli.hidden = true;
  const apri = pulsante2(t("evoluzione.recovery.details"), (n) => {
    if (qui.stretto()) {
      const titolo2 = t("evoluzione.recovery.sheet", { nome: c.nome, da });
      const chiudi = () => {
        foglio2.close();
        foglio2.remove();
        n.setAttribute("aria-expanded", "false");
        if (n.isConnected) n.focus({ preventScroll: true });
      };
      const foglio2 = el5(
        "dialog",
        "evo-foglio-versioni",
        div5("evo-bp", el5("h2", "", titolo2), simbolo2("x", t("chat.common.close"), chiudi)),
        div5("evo-corpo", el5("p", "", dettagli.textContent))
      );
      foglio2.setAttribute("aria-label", titolo2);
      foglio2.setAttribute("aria-modal", "true");
      foglio2.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          chiudi();
        }
      });
      foglio2.addEventListener("cancel", (e) => {
        e.preventDefault();
        chiudi();
      });
      foglio2.addEventListener("click", (e) => {
        if (e.target === foglio2 && e.clientY < foglio2.getBoundingClientRect().top) chiudi();
      });
      const radice = scheda.closest(".evo-versioni-vista") ?? scheda.closest(".evo-lato") ?? scheda;
      radice.append(foglio2);
      foglio2.showModal();
      n.setAttribute("aria-expanded", "true");
      return;
    }
    dettagli.hidden = !dettagli.hidden;
    n.setAttribute("aria-expanded", String(!dettagli.hidden));
  });
  apri.setAttribute("aria-expanded", "false");
  const azioni2 = div5("evo-recupero-azioni", apri);
  if (puoRiprovare && guasta) azioni2.append(pulsante2(t("evoluzione.recovery.retry", { da }), qui.soloPc() ? null : () => qui.riprova(c, guasta)));
  if (qui.ripara && c.richiesta?.sessionId) azioni2.append(pulsante2(t("evoluzione.recovery.repair"), () => qui.operazione(c, () => qui.ripara(c, t("evoluzione.recovery.request", { nome: c.nome, da }))), "evo-gh evo-sm"));
  const scheda = div5("evo-card evo-recupero");
  scheda.dataset.id = c.id;
  if (qui.stretto()) {
    scheda.append(div5(
      "evo-titolo",
      iconaCreazione(c.icona),
      titolo,
      segnoCreazione(true),
      span4("evo-pill warn", a ? "v" + a : t("evoluzione.state.broken"))
    ), el5("p", "", testo2), azioni2, dettagli);
  } else {
    scheda.append(iconaCreazione(c.icona), div5(
      "evo-recupero-testo",
      titolo,
      " ",
      segnoCreazione(true),
      el5("br"),
      span4("evo-piccolo", testo2),
      azioni2,
      dettagli
    ));
  }
  return scheda;
}
function montaLeVersioni(qui, { vista, c, corpo, recuperi = [], sottotitolo = "", pannello: apri = true, notifica = true, anteprima: anteprima2, messaggio }) {
  qui.smonta();
  qui.pagina = { vista, c, corpo, recuperi, sottotitolo, notifica, anteprima: anteprima2, messaggio };
  vista.classList.add("evo-gestione", "evo-versioni-vista");
  vista.dataset.creazione = c.id;
  vista.dataset.impronta = c.impronta;
  const { telaio, avviso: avviso2, conferma } = qui.cornice(qui.pagina);
  vista.classList.toggle("evo-revisione", conferma);
  const contenuto2 = div5("evo-corpo", telaio);
  const principale = div5("evo-main", qui.intestazione(c, sottotitolo, conferma), contenuto2);
  const cap = c.capacita;
  const semplice = qui.stretto() && c.versioni.length === 1 && !conferma && messaggio && cap?.legge?.length === 0 && cap.rete?.length === 0 && cap.fa?.length === 1 && cap.fa[0].capacita === "chat.send";
  vista.classList.toggle("evo-pagina-semplice", !!semplice);
  if (semplice) {
    principale.querySelector(".evo-bp")?.replaceWith(div5(
      "evo-bp",
      simbolo2("menu", t("evoluzione.manage.menu"), () => qui.apriCassetto()),
      el5("h2", "", c.nome),
      span4("evo-pill ok", t("evoluzione.state.on"))
    ));
    telaio.querySelector(".evo-striscia .evo-ico")?.remove();
    const bottone2 = corpo.querySelector(".evo-pulsante");
    if (bottone2 && !bottone2.querySelector("svg")) {
      bottone2.classList.add("evo-tb", "evo-sopra");
      bottone2.prepend(iconaCreazione("chat"));
    }
    const esito2 = div5("evo-conversazione-esito");
    esito2.setAttribute("role", "status");
    contenuto2.append(
      esito2,
      div5("evo-eyebrow", t("evoluzione.detail.permissions")),
      el5(
        "dl",
        "evo-dl",
        el5("dt", "", t("evoluzione.detail.reads")),
        el5("dd", "", t("evoluzione.surface.nothing")),
        el5("dt", "", t("evoluzione.detail.actions")),
        el5("dd", "", t("evoluzione.surface.send", { testo: messaggio })),
        el5("dt", "", t("evoluzione.network")),
        el5("dd", "", t("evoluzione.detail.noNetwork"))
      )
    );
  }
  if (avviso2) {
    if (qui.stretto()) contenuto2.prepend(avviso2);
    else principale.append(avviso2);
  }
  const schede = recuperi.map(qui.mostraRecupero).filter(Boolean);
  if (schede.length) contenuto2.append(div5("evo-eyebrow", t("evoluzione.recovery.title")), ...schede);
  vista.replaceChildren(principale, qui.avvertimento());
  if (qui.chiudiVista && !semplice && !(conferma && qui.stretto())) {
    vista.append(pulsante2(t("chat.common.close"), qui.chiudiVista, "evo-sm evo-chiudi-pagina"));
  }
  vista.addEventListener("keydown", qui.tastiera);
  qui.media?.addEventListener("change", qui.ritraduci);
  if (apri && !conferma && !qui.stretto()) qui.apriVersioni(null, false);
}
function corniceDelleVersioni(qui, { c, corpo, sottotitolo, notifica, anteprima: anteprima2 }) {
  const tel = qui.stretto();
  const attiva = c.versioni.find((v) => v.versione === c.versione);
  const prec = c.versioni.find((v) => v.versione === c.ritornoDisponibile);
  const tornata = prec && prec.versione > c.versione;
  const prima = c.ritornoDisponibile == null && !c.recupero && !c.versioni.some((v) => v.versione !== c.versione && v.attivataIl);
  const conferma = prima && notifica && anteprima2?.id === c.id && anteprima2.versione === c.versione && anteprima2.impronta === c.impronta;
  const prova = conferma && !tel;
  const azione = qui.soloPc() ? null : () => qui.tornaAVersione(c, prec);
  const rimetti = t("evoluzione.versions.putBack", { versione: prec?.versione });
  const undo = t("evoluzione.versions.undo");
  const descrizione = t("evoluzione.versions.number", { versione: c.versione });
  const durata = tornata ? t("evoluzione.versions.back") : prima ? "" : trascorso(attiva);
  const lettura2 = anteprima2?.datiReali === true && (anteprima2.capacita === void 0 || anteprima2.capacita?.legge?.length > 0);
  const stato = prova ? tr4(lettura2 ? "preview.real" : "preview.pc", { versione: c.versione }) : (tel ? "" : "· ") + [descrizione, durata].filter(Boolean).join(" · ");
  const striscia = div5(
    "evo-striscia",
    segnoCreazione(true),
    span4("evo-nome", c.nome),
    span4("evo-piccolo", stato)
  );
  if (ammissibile(prec)) striscia.append(pulsante2(tornata ? rimetti : undo, azione, "evo-sm", tel || !tornata ? "back" : null));
  if (!conferma) striscia.append(simbolo2("dots", tr4(tel ? "versions.others" : "versions.more"), qui.apriVersioni));
  const dentro = div5("evo-dentro");
  if (tel && !conferma && sottotitolo) dentro.append(div5("evo-eyebrow", sottotitolo[0].toLocaleUpperCase(linguaCorrenteDiT()) + sottotitolo.slice(1)));
  dentro.append(corpo);
  if (prova) {
    const esito2 = div5("evo-avviso-prova");
    esito2.setAttribute("role", "status");
    dentro.append(esito2);
  }
  const telaio = div5(prova ? "evo-cornice evo-prova" : "evo-cornice", striscia, dentro);
  let avviso2;
  if (notifica && (prima || ammissibile(prec))) {
    const variazioni = Array.isArray(attiva.variazioni) ? attiva.variazioni.join(", ") : "";
    const parametri = { nome: c.nome, versione: c.versione, da: prec?.versione, variazioni };
    const testo2 = tr4(prima ? "active" : tornata ? "versions.retained" : variazioni ? "versions.changed" : "versions.updated", parametri);
    const bottone2 = pulsante2(tornata ? t("evoluzione.versions.redo") : undo, azione, "evo-sm", tel || !tornata ? "back" : null);
    avviso2 = div5("evo-toast", span4("", testo2), bottone2);
    avviso2.setAttribute("role", "status");
  }
  return { telaio, avviso: avviso2, conferma };
}
function apriVersioniDellaUi(qui, da, fuoco = true) {
  if (!qui.pagina) return;
  if (qui.pannello) {
    qui.pannello.querySelector(".evo-ico").focus();
    return;
  }
  const { c, vista } = qui.pagina;
  const tel = qui.stretto();
  qui.origine = da ?? vista.querySelector(".evo-striscia .evo-ico");
  qui.origine?.setAttribute("aria-expanded", "true");
  qui.pannello = el5(tel ? "dialog" : "aside", tel ? "evo-foglio-versioni" : "evo-lato evo-versioni");
  qui.pannello.setAttribute("aria-label", t("evoluzione.versions.label", { nome: c.nome }));
  const titolo = el5(tel ? "h2" : "h3", "", t("evoluzione.versions.title", { nome: c.nome }));
  const chiudi = simbolo2("x", t("chat.common.close"), () => qui.chiudiPannello());
  const testa = tel ? div5("evo-bp", titolo, chiudi) : div5("evo-lato-testa", iconaCreazione(c.icona), titolo, span4("evo-spazio"), chiudi);
  const spiegazione = div5("evo-libero", iconaCreazione("back"), div5(
    "",
    el5("b", "", t("evoluzione.versions.keep")),
    " ",
    tr4(tel ? "versions.explanationPhone" : "versions.explanation")
  ));
  const elenco2 = div5(
    tel ? "evo-corpo" : "evo-lato-corpo",
    qui.storia(c),
    spiegazione,
    div5("evo-eyebrow", t("evoluzione.versions.goodTitle")),
    el5("p", tel ? "evo-sotto" : "evo-piccolo", t("evoluzione.versions.goodHint"))
  );
  if (qui.soloPc()) elenco2.prepend(div5("evo-stato-pc", iconaCreazione("pc"), t("evoluzione.versions.pc")));
  qui.pannello.append(testa, elenco2);
  vista.append(qui.pannello);
  if (tel) {
    qui.pannello.append(qui.avvertimento());
    qui.pannello.setAttribute("aria-modal", "true");
    qui.pannello.addEventListener("cancel", (e) => {
      e.preventDefault();
      qui.chiudiPannello();
    });
    qui.pannello.addEventListener("click", (e) => {
      if (e.target === qui.pannello && e.clientY < qui.pannello.getBoundingClientRect().top) qui.chiudiPannello();
    });
    qui.pannello.showModal();
  }
  if (fuoco) chiudi.focus({ preventScroll: true });
}
function storiaDelleVersioni(qui, c) {
  const righe = div5("evo-ver");
  const ordine = [...c.versioni].sort((a, b) => Number(b.versione === c.versione) - Number(a.versione === c.versione) || b.versione - a.versione);
  for (const v of ordine) {
    const attiva = v.versione === c.versione;
    const r = div5("evo-v" + (attiva ? " on" : ""), el5("b", "", "v" + v.versione));
    r.dataset.versione = String(v.versione);
    if (attiva) {
      const prova = t("evoluzione.versions.activeTrial", { n: c.apertureRiuscite, totale: c.sogliaBuona });
      r.append(v.buona ? span4("evo-pill ok", t("evoluzione.detail.good")) : span4("evo-pill att", prova));
    } else if (v.statoVersione === "IN_QUARANTENA") r.append(span4("evo-pill warn", t("evoluzione.state.broken")));
    else if (v.buona) r.append(span4("evo-pill ok", t("evoluzione.versions.good")));
    const tornata = attiva && c.ritornoDisponibile > c.versione && Date.now() - quando(v) < 6e4;
    r.append(span4("evo-q", tornata ? t("evoluzione.versions.again") : nota2(c, v)));
    if (!attiva && ammissibile(v)) {
      const titolo = tr4(v.versione > c.versione ? "versions.restoreThis" : "detail.restoreVersion");
      const bottone2 = pulsante2(titolo, qui.soloPc() ? null : () => qui.tornaAVersione(c, v));
      bottone2.setAttribute("aria-label", t("evoluzione.versions.choose", { versione: v.versione }));
      if (v.richiedeCarta && !qui.soloPc()) bottone2.title = t("evoluzione.versions.review");
      r.append(bottone2);
    }
    righe.append(r);
  }
  return righe;
}
function creaVersioniUi({
  apiGet,
  apiPost,
  apriPerRipresa,
  sessione,
  aggiornaBarra,
  riapri,
  apriCassetto,
  chiudiVista,
  ripara,
  soloPc = () => false
}) {
  const qui = {
    get stretto() {
      return stretto;
    },
    get soloPc() {
      return soloPc;
    },
    set soloPc(v) {
      soloPc = v;
    },
    get riprova() {
      return riprova;
    },
    get ripara() {
      return ripara;
    },
    set ripara(v) {
      ripara = v;
    },
    get operazione() {
      return operazione;
    },
    get smonta() {
      return smonta;
    },
    get pagina() {
      return pagina;
    },
    set pagina(v) {
      pagina = v;
    },
    get cornice() {
      return cornice;
    },
    get intestazione() {
      return intestazione;
    },
    get apriCassetto() {
      return apriCassetto;
    },
    set apriCassetto(v) {
      apriCassetto = v;
    },
    get mostraRecupero() {
      return mostraRecupero;
    },
    get avvertimento() {
      return avvertimento;
    },
    get chiudiVista() {
      return chiudiVista;
    },
    set chiudiVista(v) {
      chiudiVista = v;
    },
    get tastiera() {
      return tastiera;
    },
    get media() {
      return media;
    },
    get ritraduci() {
      return ritraduci;
    },
    get apriVersioni() {
      return apriVersioni;
    },
    get tornaAVersione() {
      return tornaAVersione;
    },
    get pannello() {
      return pannello;
    },
    set pannello(v) {
      pannello = v;
    },
    get origine() {
      return origine2;
    },
    set origine(v) {
      origine2 = v;
    },
    get chiudiPannello() {
      return chiudiPannello;
    },
    get storia() {
      return storia2;
    }
  };
  const media = globalThis.matchMedia?.("(max-width: 860px)");
  const stretto = () => media?.matches === true;
  const occupate = /* @__PURE__ */ new Set();
  let pagina = null, pannello = null, origine2 = null, generazione = 0;
  function errore(e, c) {
    const contenitore = pannello?.open ? pannello : pagina?.vista?.isConnected && !pagina.vista.closest("[hidden]") ? pagina.vista : document.querySelector?.("#schermoCreazione");
    const avviso2 = contenitore?.querySelector(".evo-avvertimento");
    if (!avviso2) return;
    const messaggio = e?.code === "CREAZIONE_VECCHIA" ? "versions.old" : e?.status === 403 ? "versions.pc" : e?.status === 409 || e?.code === "VERSIONE_CAMBIATA" ? "manage.changed" : "manage.failed";
    avviso2.replaceChildren(span4("", tr4(messaggio)), pulsante2(t("evoluzione.manage.retry"), async () => {
      try {
        const ora = generazione;
        const { creazione } = await apiGet(percorso(c));
        if (creazione?.id !== c.id || ora !== generazione) return;
        await riapri(creazione, { pannello: !!pannello, notifica: false });
        avviso2.replaceChildren();
      } catch {
        const testo2 = avviso2.querySelector("span");
        if (testo2) testo2.textContent = t("evoluzione.manage.loadFailed");
      }
    }));
  }
  async function operazione(c, esegui) {
    if (occupate.has(c.id)) return;
    const ora = generazione;
    occupate.add(c.id);
    try {
      await esegui(() => ora === generazione);
    } catch (e) {
      if (ora === generazione) errore(e, c);
    } finally {
      occupate.delete(c.id);
    }
  }
  async function preparaChat(c, valida) {
    const id = c.richiesta?.sessionId;
    if (!id) throw new Error("sessionId");
    if (pannello?.open) chiudiPannello(false);
    return await apriPerRipresa(id) && valida() && sessione() === id && !soloPc();
  }
  function tornaAVersione(c, destinazione) {
    if (soloPc() || c.statoVisibile !== "ACCESA") return;
    const v = destinazione && c.versioni.find((r) => r.versione === destinazione.versione && r.impronta === destinazione.impronta);
    if (destinazione ? !ammissibile(v) || v.versione === c.versione : c.ritornoDisponibile != null) return;
    return operazione(c, async (valida) => {
      if (v?.richiedeCarta && !await preparaChat(c, valida)) return;
      const esito2 = v ? await apiPost(percorso(c) + "/torna", { ...target(c), destinazione: identita(v) }) : await apiPost(percorso(c) + "/annulla-attivazione", target(c));
      if (!valida()) return;
      if (esito2?.richiedeCarta && v && esito2.id === c.id && esito2.versione === v.versione) return;
      const nuova2 = esito2?.creazione;
      if (nuova2?.id !== c.id || esito2.da !== c.versione || esito2.a !== (v?.versione ?? null) || v && (nuova2.versione !== v.versione || nuova2.impronta !== v.impronta)) throw new Error("VERSIONE_CAMBIATA");
      const aperto = (!pagina || !!pannello) && !stretto();
      await aggiornaBarra();
      if (valida()) await riapri(nuova2, { pannello: aperto, notifica: true });
    });
  }
  function riprova(c, guasta) {
    if (!c.recupero?.puoRiprovare || !guasta || soloPc()) return;
    return operazione(c, async (valida) => {
      const prova = await apiPost(percorso(c) + "/riprova", { ...target(c), guasta: identita(guasta) });
      if (!valida()) return;
      if (prova?.id !== c.id || prova.origine !== guasta.versione || c.versioni.some((v2) => v2.versione === prova.versioneProssima)) {
        throw new Error("riprova");
      }
      const { creazione } = await apiGet(percorso(c));
      if (!valida()) return;
      const v = creazione?.versioni?.find((r) => r.versione === prova.versioneProssima);
      if (creazione?.id !== c.id || !v?.impronta || creazione.inAttesa !== v.versione || !creazione.puoRiprendere || v.statoVersione === "IN_QUARANTENA" || c.statoVisibile === "ACCESA" && creazione.impronta !== c.impronta) {
        throw new Error("riprova");
      }
      if (!await preparaChat(creazione, valida)) return;
      const esito2 = await apiPost(percorso(c) + "/riprendi", target(creazione, v));
      if (esito2?.id !== c.id || esito2.versione !== v.versione) throw new Error("riprendi");
    });
  }
  function mostraRecupero(...a) {
    return mostraRecuperoDelleVersioni(qui, ...a);
  }
  function storia2(...a) {
    return storiaDelleVersioni(qui, ...a);
  }
  function chiudiPannello(fuoco = true) {
    if (!pannello) return;
    if (pannello.open) pannello.close();
    pannello.remove();
    pannello = null;
    if (fuoco && origine2?.isConnected) origine2.focus({ preventScroll: true });
    origine2?.setAttribute("aria-expanded", "false");
    origine2 = null;
  }
  function avvertimento() {
    const n = div5("evo-avvertimento");
    n.setAttribute("role", "alert");
    return n;
  }
  function apriVersioni(...a) {
    return apriVersioniDellaUi(qui, ...a);
  }
  function intestazione(c, sottotitolo, conferma) {
    const titolo = el5("h2", "", c.nome);
    if (conferma) {
      if (stretto()) return div5(
        "evo-bp",
        pulsante2(t("evoluzione.manage.back"), chiudiVista, "evo-gh evo-indietro", "left"),
        titolo,
        span4("evo-pill ok", t("evoluzione.state.on"))
      );
      return div5(
        "evo-bp",
        iconaCreazione(c.icona),
        titolo,
        span4("evo-pill info", t("evoluzione.preview.label")),
        el5("p", "", t("evoluzione.preview.explain"))
      );
    }
    if (stretto()) return div5(
      "evo-bp",
      simbolo2("menu", t("evoluzione.manage.menu"), () => apriCassetto()),
      titolo,
      pulsante2(t("evoluzione.detail.versions"), apriVersioni)
    );
    const testa = div5("evo-bp", iconaCreazione(c.icona), titolo);
    if (sottotitolo) testa.append(el5("p", "", sottotitolo));
    return testa;
  }
  function cornice(...a) {
    return corniceDelleVersioni(qui, ...a);
  }
  function tastiera(e) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    e.stopPropagation();
    if (pannello) chiudiPannello();
    else chiudiVista?.();
  }
  function monta(...a) {
    return montaLeVersioni(qui, ...a);
  }
  function ritraduci() {
    if (!pagina) return;
    const aperto = !!pannello;
    const foglio2 = pannello?.open;
    const scroll = pagina.vista.querySelector(".evo-corpo").scrollTop;
    monta({ ...pagina, pannello: aperto });
    pagina.vista.querySelector(".evo-corpo").scrollTop = scroll;
    if (foglio2 && stretto()) apriVersioni(pagina.vista.querySelector(".evo-bp .evo-sm"));
  }
  function smonta() {
    ++generazione;
    chiudiPannello(false);
    media?.removeEventListener("change", ritraduci);
    pagina?.vista.removeEventListener("keydown", tastiera);
    pagina?.vista.replaceChildren();
    pagina = null;
  }
  function aggiornaUso(c) {
    if (pagina?.c.id !== c.id || pagina.c.impronta !== c.impronta) return;
    Object.assign(pagina.c, c);
    const riga2 = pannello?.querySelector(".evo-v.on .evo-pill");
    if (riga2) {
      const v = c.versioni.find((v2) => v2.versione === c.versione);
      riga2.className = "evo-pill " + (v.buona ? "ok" : "att");
      riga2.textContent = v.buona ? t("evoluzione.detail.good") : t("evoluzione.versions.activeTrial", { n: c.apertureRiuscite, totale: c.sogliaBuona });
    }
  }
  return { monta, apriVersioni, tornaAVersione, mostraRecupero, ritraduci, smonta, aggiornaUso };
}

// src/components/evoluzione.js
var ATTIVITA = "talos.creazione.costruzione";
var API3 = "/api/v1/creazioni";
var POSTI = /* @__PURE__ */ new Map([
  ["talos:barra", [".talos-sidebar", "evoluzione.sidebar"]],
  ["talos:home", ["#schermoHome", "evoluzione.home"]],
  ["talos:compositore", ["#composerForm", "evoluzione.composer"]],
  ["talos:barra-di-stato", [".talos-statusbar", "evoluzione.status"]],
  ["talos:impostazioni", ["#schermoImpostazioni", "evoluzione.settings"]],
  ["talos:messaggi", ["#schermoChat", "evoluzione.chat"]]
]);
var NOMI_VISTE = {
  home: "modello.sidebar.home",
  chat: "modello.chat.chat",
  vuota: "evoluzione.place.vuota",
  terminale: "modello.chat.terminal",
  browser: "modello.chat.browser",
  review: "modello.chat.review",
  capability: "modello.sidebar.capability",
  board: "modello.sidebar.board",
  memoria: "modello.sidebar.memory",
  attivita: "modello.sidebar.tasks",
  note: "modello.sidebar.notes",
  progetti: "modello.sidebar.projects",
  impostazioni: "home.settings",
  doctor: "modello.sidebar.doctor",
  libreria: "modello.sidebar.library",
  ricerca: "modello.sidebar.deepResearch",
  officina: "modello.sidebar.toolWorkshop",
  automazioni: "modello.sidebar.automations"
};
for (const [nome, vista] of Object.entries(VIEW_BY_DESTINATION)) {
  POSTI.set("talos:voce/" + nome, ["#" + SCREEN_BY_VIEW[vista], "evoluzione.view", NOMI_VISTE[nome]]);
}
var luogoDi = (p2) => p2?.luogo ?? (p2?.tipo === "chat" ? "talos:messaggi" : POSTI.has("talos:" + p2?.tipo) ? "talos:" + p2.tipo : ["voce", "pagina"].includes(p2?.tipo) ? "talos:barra" : null);
var tipiBlocco = new Map(Object.entries(CATALOGO).map(([tipo, voce]) => [voce.componente, tipo]));
function leggi(v, modello, riga2) {
  if (!v || typeof v !== "object") return v;
  const path = v["@path"];
  if (typeof path === "string") {
    if (path === ".") return riga2;
    const assoluto = path.startsWith("/");
    let dato = assoluto ? modello : riga2;
    for (const pezzo of (assoluto ? path.slice(1) : path).split("/")) {
      const k = pezzo.replaceAll("~1", "/").replaceAll("~0", "~");
      if (dato == null || !Object.hasOwn(dato, k)) return null;
      dato = dato[k];
    }
    return dato;
  }
  const risolvi = (x) => leggi(x, modello, riga2);
  const a = v.args;
  switch (v["@call"]) {
    case "talos_se":
      return risolvi(a.se) ? risolvi(a.allora) : risolvi(a.altrimenti);
    case "talos_non":
      return !risolvi(a.valore);
    case "talos_e":
      return risolvi(a.a) && risolvi(a.b);
    case "talos_o":
      return risolvi(a.a) || risolvi(a.b);
    case "talos_confronta": {
      const x = risolvi(a.a), y = risolvi(a.b);
      return { "==": x === y, "!=": x !== y, "<": x < y, ">": x > y, "<=": x <= y, ">=": x >= y }[a.op] === true;
    }
    default:
      return v;
  }
}
var testoDi = (v) => v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
function comandoDi(c, fa) {
  const e = c?.azione?.event;
  if (e?.name === "talos_chat_send") {
    const invii = fa.filter((x) => x.capacita === "chat.send");
    if (invii.length !== 1 || typeof e.context?.testo !== "string" || e.context.contesto !== void 0) return null;
    return { talos_istruzione: invii[0].id, argomenti: { testo: e.context.testo } };
  }
  return e?.context;
}
function etichetta(n, traduci) {
  n.classList.add("evo-i18n");
  n._ritraduci = () => {
    n.textContent = traduci();
  };
  n._ritraduci();
}
function el6(tag, classe, testo2) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  if (typeof testo2 === "function") etichetta(n, testo2);
  else if (testo2 !== void 0) n.textContent = testo2;
  return n;
}
function disegnaComponenti(componenti, { nuovi = /* @__PURE__ */ new Set(), suClic = null, dataModel = {}, fa = [], cambia = null, precedente, spiega, indisponibile: indisponibile2 } = {}) {
  const perId = new Map((Array.isArray(componenti) ? componenti : []).map((c) => [c?.id, c]));
  const fatti = /* @__PURE__ */ new Set();
  const disegna = (id, riga2) => {
    const c = perId.get(id);
    if (!c || fatti.has(id)) return null;
    fatti.add(id);
    const valore = (v) => leggi(v, dataModel, riga2);
    const testo2 = (v) => testoDi(valore(v));
    const figli = (lista) => {
      if (Array.isArray(lista)) return lista.map((f) => disegna(f, riga2)).filter(Boolean);
      if (!lista?.componentId) return [];
      const dati = valore({ "@path": lista.path });
      return Array.isArray(dati) ? dati.map((v) => disegna(lista.componentId, v)).filter(Boolean) : [];
    };
    let n;
    if (c.component === "Pagina") {
      n = el6("section", "evo-pagina");
      n.append(el6("h3", "evo-pagina__titolo", testo2(c.titolo)), ...figli(c.figli));
    } else if (c.component === "Se" || c.contenuto) {
      n = el6("div");
      const figlio = disegna(c.contenuto ?? (valore(c.se) ? c.allora : c.altrimenti), riga2);
      if (figlio) n.append(figlio);
    } else if (c.component === "Schede") {
      n = el6("div");
      const titoli = valore(c.titoli);
      for (const [i, x] of figli(c.figli).entries()) {
        const scheda = el6("details");
        scheda.open = i === 0;
        scheda.append(el6("summary", "", testo2(titoli?.[i]) || String(i + 1)), x);
        n.append(scheda);
      }
    } else if (c.voci && ["Elenco", "ElencoConDettaglio"].includes(c.component)) {
      n = el6("ul");
      for (const x of figli(c.voci)) {
        const li = el6("li");
        li.append(x);
        n.append(li);
      }
      if (c.dettaglio) {
        const li = el6("li");
        li.append(...figli([c.dettaglio]));
        n.append(li);
      }
    } else if (c.component === "Separatore") {
      n = el6("hr");
    } else if (c.figli || c.component === "Azioni") {
      n = el6("div", "evo-" + c.component.toLowerCase());
      if (c.titolo) n.append(el6("h4", "", testo2(c.titolo)));
      if (c.component === "Griglia" && Number.isSafeInteger(valore(c.colonne)) && valore(c.colonne) > 0)
        n.style.gridTemplateColumns = `repeat(${valore(c.colonne)}, minmax(0, 1fr))`;
      n.append(...figli(c.figli ?? c.pulsanti));
    } else if (c.component === "Metrica") {
      n = el6("div", "evo-tile");
      n.append(el6("small", "", testo2(c.etichetta)), el6("b", "", testo2(c.valore)));
    } else if (c.component === "Tabella") {
      n = el6("table", "evo-tabella");
      if (c.titolo) n.append(el6("caption", "", testo2(c.titolo)));
      const testa = el6("tr");
      const colonne = valore(c.colonne), righe = valore(c.righe);
      const prima = precedente?.components?.find((x) => x.component === "Tabella" && (c.idDelBlocco ? x.idDelBlocco === c.idDelBlocco : x.id === id));
      const vecchie = leggi(prima?.colonne, precedente?.dataModel);
      const aggiunte = /* @__PURE__ */ new Set();
      for (const [i, col] of (Array.isArray(colonne) ? colonne : []).entries()) {
        const th = el6("th", "", testo2(col?.titolo ?? col?.id));
        th.dataset.colonna = testo2(col?.id);
        if (Array.isArray(vecchie) && !vecchie.some((x) => x.id === col.id)) {
          aggiunte.add(i);
          th.classList.add("evo-nuovo");
        }
        testa.append(th);
      }
      const thead = el6("thead");
      thead.append(testa);
      n.append(thead);
      const corpo = el6("tbody");
      for (const r of Array.isArray(righe) ? righe : []) {
        const tr5 = el6("tr");
        for (const [i, v] of (Array.isArray(r) ? r : []).entries()) {
          const td = el6("td", aggiunte.has(i) ? "evo-nuovo" : "");
          if (v?.tipo === "stato") td.append(el6("span", "evo-dot" + (v.errore ? " ko" : "")), testo2(v.testo));
          else if (v?.tipo === "azione") {
            const b = el6("button", "evo-tb evo-sm", testo2(v.testo));
            b.type = "button";
            if (!spiega && suClic && v.id && fa.some((x) => x.id === v.id)) {
              b.addEventListener("click", () => suClic(v.id, {}, b));
            } else {
              const motivo = t("evoluzione.manage.noExecutor", { comando: b.textContent });
              b.setAttribute("aria-disabled", "true");
              b.setAttribute("aria-description", motivo);
              b.title = motivo;
              if (spiega) b.addEventListener("click", () => spiega({ servizio: testo2(r[0]) }));
              else if (indisponibile2) b.addEventListener("click", () => indisponibile2(motivo));
              else b.disabled = true;
            }
            td.append(b);
          } else td.textContent = testo2(v);
          tr5.append(td);
        }
        corpo.append(tr5);
      }
      n.append(corpo);
    } else if (tipiBlocco.has(c.component)) {
      const blocco = { tipo: tipiBlocco.get(c.component) };
      for (const { nome } of CATALOGO[blocco.tipo].argomenti) {
        const k = nome === "id" ? "idDelBlocco" : nome;
        if (Object.hasOwn(c, k)) blocco[nome] = valore(c[k]);
      }
      n = disegnaBlocco(suClic ? { stato: "completo", blocco } : { stato: "in-arrivo", parziale: blocco }, { document, soloLettura: true });
      n.removeAttribute("aria-busy");
    } else if (["CampoTesto", "Selettore", "Numero", "Data", "Interruttore"].includes(c.component)) {
      n = el6("label", "evo-campo", testo2(c.etichetta ?? c.campo));
      const campo = el6(c.component === "Selettore" ? "select" : "input");
      if (c.component === "Selettore") {
        for (const op of valore(c.opzioni) ?? []) {
          const option = el6("option", "", testo2(op?.etichetta ?? op));
          option.value = testo2(op?.valore ?? op);
          campo.append(option);
        }
      } else campo.type = { Numero: "number", Data: "date", Interruttore: "checkbox" }[c.component] ?? (c.segreto ? "password" : "text");
      campo.value = testo2(c.valore);
      campo.checked = valore(c.valore) === true;
      campo.disabled = !cambia || !c.valore?.["@path"];
      campo.addEventListener("change", () => cambia?.(c.valore["@path"], campo.type === "checkbox" ? campo.checked : campo.type === "number" ? campo.valueAsNumber : campo.value));
      n.append(campo);
    } else if (c.component === "Pulsante") {
      n = el6("button", "evo-pulsante", testo2(c.testo));
      n.type = "button";
      const ctx = comandoDi(c, fa);
      const f = c.azione?.functionCall;
      if (spiega) n.addEventListener("click", () => {
        const x = fa.find((x2) => x2.id === ctx?.talos_istruzione);
        spiega(x?.testo ? { testo: x.testo } : { azione: testo2(c.testo) });
      });
      else if (suClic && typeof ctx?.talos_istruzione === "string") n.addEventListener("click", () => suClic(ctx.talos_istruzione, ctx.argomenti ?? {}, n));
      else if (cambia && f?.["@call"] === "talos_imposta") n.addEventListener("click", () => cambia(f.args.percorso, valore(f.args.valore)));
      else if (cambia && f?.["@call"] === "talos_azzera") n.addEventListener("click", () => cambia(f.args.percorsi));
      else n.setAttribute("aria-disabled", "true");
    } else {
      const tag = c.component === "Titolo" ? "h" + Math.min(6, Math.max(1, Math.trunc(valore(c.livello)) || 3)) : "div";
      const dato = c.testo ?? c.titolo ?? c.alternativo ?? c.nome ?? c.indirizzo;
      n = el6(tag, "evo-testo", dato == null ? () => t("evoluzione.unavailable") : testo2(dato));
    }
    fatti.delete(id);
    n.dataset.componente = String(id);
    if (nuovi.has(id)) n.classList.add("evo-nuovo");
    return n;
  };
  return disegna("root") ?? el6("p", "evo-vuota", () => t("evoluzione.drawing"));
}
function montaBarraDiEvoluzione(qui, luogo) {
  if (qui.barre.has(luogo)) return qui.barre.get(luogo).barra;
  const posto2 = POSTI.get(luogo);
  const regione = posto2 && document.querySelector(posto2[0]);
  if (!regione) return null;
  const barra = el6("section", "evo-barra");
  barra.setAttribute("aria-label", t("evoluzione.section"));
  const testa = el6("div", "evo-barra__testa", t("evoluzione.section"));
  if (qui.sospese) {
    testa.append(el6("span", "evo-barra__spente", t("evoluzione.settings.offBadge")));
    barra.append(testa, el6("small", "evo-barra__ripresa", t(globalThis.matchMedia?.("(max-width:860px)").matches ? "evoluzione.settings.resumePhone" : "evoluzione.settings.resumeSidebar")));
  } else if (qui.gestione && luogo === "talos:barra") {
    const tutte = el6("button", "evo-tutte", t("evoluzione.manage.allLink"));
    tutte.type = "button";
    tutte.title = t("evoluzione.manage.allHint");
    tutte.addEventListener("click", qui.gestione.apriGestione);
    testa.append(tutte);
  }
  if (!qui.sospese) barra.append(testa);
  function monta() {
    if (barra.isConnected) return;
    const ancora = luogo === "talos:barra" && qui.catalogoVivo?.ordine?.primaDi;
    const id = { workspace: "#testataGruppoLavoro", tools: "#testataGruppoStrumenti" }[ancora];
    const sessioni = id && regione.querySelector(id) || regione.querySelector(".talos-sidebar__sessions");
    if (sessioni) sessioni.before(barra);
    else regione.append(barra);
  }
  monta();
  const osservatore = globalThis.MutationObserver && new MutationObserver(monta);
  osservatore?.observe(regione, { childList: true });
  qui.barre.set(luogo, { barra, osservatore });
  return barra;
}
function disegnaBarraDiEvoluzione(qui) {
  qui.menuAperto?.chiudi();
  qui.menuAperto = null;
  for (const { barra, osservatore } of qui.barre.values()) {
    osservatore?.disconnect();
    barra.remove();
  }
  qui.barre.clear();
  for (const n of qui.lavoro) n.remove();
  qui.lavoro.clear();
  if (qui.gestione) qui.montaBarra("talos:barra");
  const candidati = new Map(qui.elenco);
  const prova = qui.consenso?.ui && qui.consenso.dati;
  if (prova) candidati.set(prova.id, {
    id: prova.id,
    titolo: prova.nome,
    icona: prova.icona,
    luoghi: new Set(prova.posti.map(luogoDi)),
    anteprima: true
  });
  const ordine = qui.catalogoVivo?.ordine;
  const sequenza = [.../* @__PURE__ */ new Set([...ordine?.group ?? [], ...ordine?.workspace ?? [], ...candidati.keys()])];
  for (const id of sequenza) {
    const c = candidati.get(id);
    if (!c) continue;
    for (const luogo of c.luoghi) {
      const inLavoro = luogo === "workspace";
      const b = inLavoro ? document.querySelector("#gruppoLavoro") : qui.montaBarra(luogo);
      if (!b) continue;
      const riga2 = el6("div", "evo-barra__voce");
      riga2.dataset.creazione = c.id;
      if (inLavoro) qui.lavoro.add(riga2);
      const apri = el6("button", "evo-barra__apri", c.titolo);
      if (qui.gestione) {
        const segno = el6("span", "evo-barra__segno");
        segno.append(segnoCreazione());
        apri.replaceChildren(iconaCreazione(c.icona), el6("span", "evo-tronca", c.titolo), segno);
      }
      apri.type = "button";
      if (c.anteprima || qui.pagina?.dataset.creazione === c.id) apri.setAttribute("aria-current", "page");
      if (c.anteprima) {
        apri.append(el6("span", "evo-pill info", t("evoluzione.preview.label")));
        apri.addEventListener("click", () => {
          qui.chiudiCassetto?.();
          qui.setView("creazione");
        });
        riga2.append(apri);
        b.append(riga2);
        continue;
      }
      apri.addEventListener("click", () => void qui.apriVista(c));
      const comando = el6("button", c.ripristino ? "evo-barra__menu" : "evo-barra__annulla", c.ripristino ? "⋯" : t("evoluzione.off"));
      comando.type = "button";
      if (c.ripristino) {
        const nome = t("app.common.actionsFor", { nome: c.titolo });
        comando.setAttribute("aria-label", nome);
        comando.setAttribute("aria-haspopup", "menu");
        const menu = (posizionamento) => {
          qui.menuAperto?.chiudi();
          qui.menuAperto = qui.apriMenuAzioni({ etichetta: nome, classe: "evo-menu", posizionamento, voci: [
            { etichetta: t("evoluzione.restore"), icona: "i-undo", azione: () => void qui.ripristina(c) },
            { etichetta: t("evoluzione.off"), icona: "i-x", azione: () => void qui.spegni(c) }
          ] });
        };
        comando.addEventListener("click", () => menu({ ancoraEl: comando, focusElement: comando, fuoco: true }));
        riga2.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          menu({ x: e.clientX, y: e.clientY, focusElement: comando });
        });
      } else {
        comando.title = t("evoluzione.offHint");
        comando.addEventListener("click", () => void qui.spegni(c));
      }
      riga2.append(apri, comando);
      b.append(riga2);
    }
  }
  qui.gestione?.collegaOrdine({ catalogo: qui.catalogoVivo, barra: qui.barre.get("talos:barra")?.barra, lavoro: document.querySelector("#gruppoLavoro") });
}
function aggiornaOspitiDiEvoluzione(qui) {
  if (!qui.gestione || !qui.attiva || !qui.catalogoVivo) return qui.ospiti?.smonta();
  qui.ospiti ??= collegaSuperfici({
    sessione: qui.sessione,
    sessioneInfo: qui.sessioneInfo,
    apriCassetto: qui.apriCassetto,
    disegnaComponenti,
    apriPagina: (c, posto2) => {
      const voce = qui.elenco.get(c.id);
      if (voce?.impronta === c.impronta) return qui.apriVista(voce, { pannello: false, posto: posto2 });
    },
    apriDettagli: (c) => qui.gestione?.apriGestione({ creazioneId: c.id, dettaglio: true }),
    telefono: () => globalThis.matchMedia?.("(max-width:860px)").matches === true
  });
  const visibili = qui.catalogoVivo.creazioni.filter((c) => ["ACCESA", "SPENTA", "GUASTA"].includes(c.statoVisibile));
  qui.ospiti.aggiorna(visibili.flatMap((c) => {
    const attuale = qui.elenco.get(c.id);
    if (c.statoVisibile !== "ACCESA") return [c];
    return attuale?.impronta === c.impronta ? [{ ...c, documento: attuale.documento, superfici: attuale.superfici }] : [];
  }));
}
function pubblicaDiEvoluzione(qui, nuovo) {
  qui.elenco = nuovo;
  qui.aggiornaOspiti();
  if (qui.pagina && qui.pagina.dataset.impronta !== qui.elenco.get(qui.pagina.dataset.creazione)?.impronta) {
    qui.pagina.hidden = true;
    qui.pagina = null;
  }
  const n = document.querySelector(".evo-vista");
  if (n && qui.elenco.get(n.dataset.creazione)?.impronta !== n.dataset.impronta) n.remove();
  if (qui.notifica && !qui.corrente(qui.notifica.c)) qui.chiudiAvviso();
  if (qui.daRipristinare && !qui.corrente(qui.daRipristinare)) qui.daRipristinare = null;
  qui.disegnaBarra();
}
async function aggiornaDiEvoluzione(qui, attivata) {
  if (qui.sospese) return;
  const mia = ++qui.revisione;
  const nuovo = /* @__PURE__ */ new Map();
  let dati;
  try {
    dati = await qui.apiGet(API3);
  } catch {
    if (mia === qui.revisione) {
      qui.attiva = false;
      qui.pubblica(nuovo);
      await qui.gestione?.aggiornaGestione();
    }
    return;
  }
  let catalogo;
  const icone2 = /* @__PURE__ */ new Map();
  if (qui.gestione && mia === qui.revisione) {
    try {
      catalogo = await qui.apiGet(API3 + "/gestione");
      if (catalogo?.schema === "talos.evoluzione.gestione.v1" && Array.isArray(catalogo.creazioni)) {
        for (const r of catalogo.creazioni) icone2.set(r.id, r);
      }
    } catch {
    }
  }
  for (const s of Array.isArray(dati?.creazioni) ? dati.creazioni : []) {
    if (mia !== qui.revisione) return;
    if (s?.stato !== "ACCESA" || !Number.isSafeInteger(s.attiva)) continue;
    try {
      const d = await qui.leggiDocumento(s.id, s.attiva);
      const impronta = s.versioni?.find?.((v) => v.versione === s.attiva)?.impronta;
      if (!impronta || d.impronta !== impronta || d.versione !== s.attiva || !Array.isArray(d.documento?.createSurface?.components)) continue;
      const meta = icone2.get(s.id);
      const proiezione = meta?.impronta === impronta && meta.versione === s.attiva ? meta : null;
      const posti = d.manifesto?.posti;
      const risolti = proiezione?.postiEffettivi && risolviPosti({ ...proiezione, documento: d.documento, superfici: d.superfici });
      const luoghi = new Set(risolti ? risolti.flatMap((p2) => {
        if (p2.tipo === "chat" || p2.tipo === "home" || p2.tipo === "pagina") return [];
        if (p2.tipo === "voce" && p2.gruppo === "workspace") return ["workspace"];
        return [luogoDi(p2)];
      }) : posti?.length ? posti.map(luogoDi) : ["talos:barra"]);
      const icona = proiezione?.impronta === impronta && proiezione.versione === s.attiva ? proiezione.icona : d.manifesto?.icona ?? posti?.find?.((p2) => p2.icona)?.icona;
      const ripristino = qui.gestione && proiezione?.impronta === impronta ? proiezione.ritornoDisponibile && { versione: proiezione.ritornoDisponibile, revisione: proiezione.revisione } : s.ripristino;
      nuovo.set(s.id, {
        id: s.id,
        versione: s.attiva,
        impronta,
        ripristino,
        icona: typeof icona === "string" ? icona.replace(/^i-/u, "") : "grid",
        titolo: proiezione?.nome || qui.titoloDi(d.documento),
        nome: proiezione?.nome,
        documento: d.documento,
        superfici: d.superfici,
        posti: risolti,
        luoghi,
        fa: d.manifesto?.capacita?.fa ?? []
      });
    } catch {
    }
  }
  if (mia !== qui.revisione) return;
  qui.catalogoVivo = Array.isArray(catalogo?.creazioni) ? catalogo : null;
  qui.attiva = true;
  qui.finestraPC = catalogo?.finestraPC === true;
  qui.recuperi = [...icone2.values()].filter((r) => r.recupero && r.statoVisibile !== "ARCHIVIATA");
  qui.pubblica(nuovo);
  const mancante = [...nuovo.values()].find((c2) => [...c2.luoghi].some((luogo) => luogo === "workspace" ? !document.querySelector("#gruppoLavoro") : !qui.barre.has(luogo)));
  if (mancante && qui.toast) qui.avviso(mancante, "evoluzione.surface.unavailable", true);
  await qui.gestione?.aggiornaGestione(catalogo);
  if (mia !== qui.revisione) return;
  const c = qui.elenco.get(attivata?.idCreazione);
  const anteprima2 = c && qui.conferma?.id === c.id && qui.conferma.impronta === c.impronta ? qui.conferma : null;
  if (attivata) qui.conferma = null;
  if (c && c.versione === attivata.versione) {
    if (qui.gestione) await qui.apriVista(c, { apertura: false, pannello: c.versione > 1, notifica: true, anteprima: anteprima2 });
    else qui.avviso(c, attivata.ripristino ? "evoluzione.restored" : "evoluzione.active");
  }
}
async function apriVistaDiEvoluzione(qui, c, { apertura = true, pannello = true, notifica = false, anteprima: anteprima2 = null, posto: posto2 } = {}) {
  if (!qui.corrente(c)) return;
  const mia = ++qui.sequenza;
  qui.canalePagina?.abort();
  const paginaViva = qui.canalePagina = new AbortController();
  qui.chiudiCassetto?.();
  qui.chiudiAvviso();
  qui.chiudiVista();
  const vista = el6("aside", "evo-vista");
  vista.dataset.creazione = c.id;
  vista.dataset.impronta = c.impronta;
  vista.setAttribute("role", "dialog");
  vista.setAttribute("aria-label", c.titolo);
  const testa = el6("div", "evo-vista__testa");
  const chiudi = el6("button", "evo-vista__chiudi", () => t("chat.common.close"));
  chiudi.type = "button";
  chiudi.addEventListener("click", qui.chiudiVista);
  testa.append(el6("strong", "", c.titolo), chiudi);
  const inviate = /* @__PURE__ */ new Set();
  let origineInvio;
  const suClic = async (istruzione, argomenti, bottone2) => {
    if (!qui.corrente(c) || !bottone2.isConnected || inviate.has(bottone2)) return;
    inviate.add(bottone2);
    bottone2.disabled = true;
    const esito2 = origineInvio && bottone2.closest(".evo-pagina-semplice")?.querySelector(".evo-conversazione-esito");
    const testo2 = String(argomenti?.testo ?? "");
    const canale = esito2 && osservaRisposta(origineInvio, qui.apriEventi, paginaViva.signal);
    const visibile = () => qui.corrente(c) && bottone2.isConnected && mia === qui.sequenza;
    try {
      if (canale) {
        await canale.pronta;
        if (!visibile()) return;
      }
      const ricevuta = await qui.apiPost(`${API3}/${c.id}/azioni`, { impronta: c.impronta, azione: istruzione, testo: testo2 });
      if (!canale) {
        bottone2.textContent = `${bottone2.textContent} ✓`;
        return;
      }
      if (!visibile()) return;
      if (!ricevuta?.inviato) throw new Error("invio");
      bottone2.replaceChildren(iconaCreazione("check"), t(/riepilog|riassum|summar/iu.test(testo2) ? "evoluzione.surface.requested" : "evoluzione.surface.sent"));
      const risposta = await canale.risposta;
      if (!visibile()) return;
      if (risposta) mostraRisposta(esito2, testo2, risposta);
      else esito2.textContent = t("evoluzione.surface.noReply");
    } catch {
      corpo.append(el6("p", "evo-errore", () => t("evoluzione.actionFailed")));
    } finally {
      canale?.chiudi();
    }
  };
  const destinazione = posto2 ?? c.posti?.find((p2) => ["voce", "barra"].includes(p2.tipo)) ?? c.posti?.find((p2) => p2.tipo === "pagina");
  const superficie = (destinazione ? destinazione.documento : c.documento)?.createSurface;
  if (!superficie) return qui.avviso(c, "evoluzione.surface.unavailable", true);
  const dataModel = structuredClone(superficie.dataModel ?? {});
  const corpo = el6("div", "evo-corpo");
  const cambia = (percorso2, valore) => {
    for (const p2 of Array.isArray(percorso2) ? percorso2 : [percorso2]) {
      const nome = /^\/stato\/(\w+)$/u.exec(p2)?.[1];
      if (!nome || !dataModel.stato || !Object.hasOwn(dataModel.stato, nome)) continue;
      dataModel.stato[nome] = Array.isArray(percorso2) ? superficie.dataModel.stato[nome] : valore;
    }
    disegna();
  };
  const confermata = anteprima2 && c.versione === 1 && !globalThis.matchMedia?.("(max-width: 860px)").matches;
  const indisponibile2 = (motivo) => {
    if (!corpo.isConnected) return;
    let info = corpo.querySelector(".evo-indisponibile");
    if (!info) {
      info = el6("p", "evo-indisponibile");
      info.setAttribute("role", "status");
      corpo.append(info);
    }
    info.textContent = motivo;
  };
  const spiega = (dati) => {
    const n = corpo.closest(".evo-dentro")?.querySelector(".evo-avviso-prova");
    if (n) n.textContent = t(dati.servizio ? "evoluzione.preview.restart" : dati.testo ? "evoluzione.preview.send" : "evoluzione.preview.ask", dati);
  };
  const disegna = () => corpo.replaceChildren(disegnaComponenti(superficie.components, {
    dataModel,
    fa: c.fa,
    ...confermata ? { spiega } : { suClic, cambia, indisponibile: indisponibile2 }
  }));
  if (qui.gestione) {
    const valida = () => mia === qui.sequenza && qui.corrente(c) && qui.attiva;
    try {
      disegna();
      if (!corpo.querySelector(".evo-pagina")) throw new Error("disegno");
    } catch {
      try {
        if (valida() && apertura && qui.finestraPC) await segnalaApertura(qui.apiPost, c, "errore");
      } catch {
        if (valida()) qui.avviso(c, "evoluzione.usageFailed", true);
      }
      if (valida()) {
        await qui.aggiorna();
        await qui.gestione?.apriGestione({ creazioneId: c.id });
      }
      return;
    }
    const dettaglio = async (r) => (await qui.apiGet(API3 + "/" + r.id + "/gestione")).creazione;
    try {
      const dati = await dettaglio(c);
      if (!valida() || dati.impronta !== c.impronta || dati.statoVisibile !== "ACCESA") return;
      const soloInvio = c.fa?.length === 1 && c.fa[0].capacita === "chat.send" && c.versione === 1;
      const altri = await Promise.all(qui.recuperi.filter((r) => !soloInvio && (apertura || c.versione > 1) || r.id === c.id).map((r) => r.id === c.id ? dati : dettaglio(r)));
      if (!valida()) return;
      qui.consenso?.ui?.smonta();
      if (qui.consenso) qui.consenso.ui = null;
      qui.pagina = el6("section", "evo-versioni-vista");
      qui.gestione.mostraPagina(qui.pagina);
      const attuale = dati.versioni.find((v) => v.versione === c.versione);
      const recente = Date.now() - Date.parse(attuale?.attivataIl);
      const aggiornata = apertura && dati.ritornoDisponibile && recente >= 0 && recente < 15 * 6e4;
      const comandi = superficie.components.filter((n) => n.component === "Pulsante");
      const messaggio = comandi.length === 1 && c.fa.length === 1 && c.fa[0].capacita === "chat.send" ? comandoDi(comandi[0], c.fa)?.argomenti?.testo : null;
      if (messaggio) origineInvio = dati;
      qui.versioni.monta({
        vista: qui.pagina,
        corpo,
        c: dati,
        messaggio,
        anteprima: confermata ? anteprima2 : null,
        recuperi: altri,
        pannello,
        notifica: notifica || aggiornata,
        sottotitolo: superficie.sottotitolo ?? ""
      });
      qui.disegnaBarra();
      if (apertura && qui.finestraPC && valida() && qui.pagina.isConnected) {
        const uso3 = await segnalaApertura(qui.apiPost, c);
        if (!valida()) return;
        if (uso3?.quarantena) return qui.aggiorna();
        const stato = await dettaglio(c);
        if (!valida() || stato.impronta !== c.impronta || !qui.pagina?.isConnected) return;
        qui.versioni.aggiornaUso(stato);
        await qui.gestione?.aggiornaGestione();
      }
    } catch {
      if (valida()) {
        if (qui.pagina?.isConnected) corpo.append(el6("p", "evo-errore", () => t("evoluzione.usageFailed")));
        else qui.avviso(c, "evoluzione.manage.loadFailed", true);
      }
    }
    return;
  }
  disegna();
  vista.append(testa, corpo);
  document.body.append(vista);
  const uso2 = { versione: c.versione, impronta: c.impronta, aperturaId: crypto.randomUUID(), esito: "completa" };
  try {
    await qui.apiPost(`${API3}/${c.id}/gestione/uso`, uso2);
    if (qui.corrente(c)) await qui.gestione?.aggiornaGestione();
  } catch {
    if (vista.isConnected) vista.append(el6("p", "evo-errore", () => t("evoluzione.usageFailed")));
  }
}
async function apriPerRipresaDiEvoluzione(qui, id) {
  qui.fineRipresa?.(false);
  if (!id) throw new Error("sessionId");
  const pronta = qui.apriChat(id);
  if (qui.sessione() !== id) throw new Error("sessionId");
  if (pronta) return true;
  return new Promise((resolve, reject) => {
    const scadenza = setTimeout(() => {
      qui.fineRipresa = null;
      reject(new Error("talos.fine-rigiocata"));
    }, 3e4);
    qui.fineRipresa = (attiva) => {
      clearTimeout(scadenza);
      qui.fineRipresa = null;
      resolve(attiva && qui.sessione() === id);
    };
  });
}
async function ripristinaDiEvoluzione(qui, c) {
  if (!qui.corrente(c) || qui.inCorso.has(c.id)) return;
  if (qui.gestione && !qui.finestraPC) return qui.avviso(c, "evoluzione.versions.pc", true);
  const { sessionId, versione } = c.ripristino;
  qui.chiudiCassetto?.();
  qui.chiudiAvviso();
  qui.chiudiVista();
  if (qui.gestione) {
    qui.inCorso.add(c.id);
    try {
      const { creazione } = await qui.apiGet(API3 + "/" + c.id + "/gestione");
      if (!qui.corrente(c)) return;
      const destinazione = creazione.versioni.find((v) => v.versione === versione);
      if (creazione.impronta !== c.impronta || creazione.revisione !== c.ripristino.revisione || creazione.ritornoDisponibile !== versione || !destinazione?.puoTornare)
        return qui.avviso(c, "evoluzione.manage.changed", true);
      await qui.versioni.tornaAVersione(creazione, destinazione);
    } catch {
      if (qui.corrente(c)) qui.avviso(c, "evoluzione.restoreFailed", true);
    } finally {
      qui.inCorso.delete(c.id);
    }
    return;
  }
  if (qui.sessione() !== sessionId) {
    const pronta = qui.apriChat(sessionId);
    if (qui.sessione() !== sessionId) return qui.avviso(c, "evoluzione.restoreFailed", true);
    if (!pronta) {
      qui.daRipristinare = c;
      return;
    }
  }
  qui.inCorso.add(c.id);
  try {
    await qui.apiPost(`${API3}/${c.id}/request_rollback`, { impronta: c.impronta, versione, sessionId });
  } catch {
    if (qui.corrente(c)) qui.avviso(c, "evoluzione.restoreFailed", true);
  } finally {
    qui.inCorso.delete(c.id);
  }
}
async function spegniDiEvoluzione(qui, c) {
  if (qui.inCorso.has(c.id) || !qui.corrente(c)) return;
  qui.chiudiCassetto?.();
  qui.inCorso.add(c.id);
  let esito2;
  try {
    esito2 = await qui.apiPost(`${API3}/${c.id}/spegni`, { impronta: c.impronta });
  } catch {
    if (qui.corrente(c)) qui.avviso(c, "evoluzione.offFailed", true);
    return;
  } finally {
    qui.inCorso.delete(c.id);
  }
  if (!qui.corrente(c)) return;
  qui.elenco.delete(c.id);
  qui.pubblica(qui.elenco);
  await qui.aggiorna();
  if (qui.attiva && !qui.elenco.has(c.id) && esito2?.stato === "SPENTA") qui.avviso(c, "evoluzione.inactive");
}
function avvisoDiEvoluzione(qui, c, chiave, errore = false) {
  qui.chiudiAvviso();
  const opzioni = { tono: errore ? "guasto" : "riuscito" };
  if (!errore && qui.corrente(c)) {
    opzioni.durata = DURATA_CON_ANNULLA;
    opzioni.azione = { etichetta: t("evoluzione.off"), esegui: () => void qui.spegni(c) };
  }
  const nodo2 = qui.toast(t(chiave, { nome: c.titolo, versione: c.versione }), "", { chiave: "evo", ...opzioni });
  nodo2.classList.add("evo-avviso");
  if (errore) nodo2.classList.add("evo-errore");
  else if (opzioni.azione && c.ripristino) {
    const torna = el6("button", "talos-button talos-button--secondary talos-button--sm", t("evoluzione.restore"));
    torna.type = "button";
    torna.addEventListener("click", () => void qui.ripristina(c));
    nodo2.querySelector(".talos-toolbar").prepend(torna);
  }
  qui.notifica = { c, chiave, errore, nodo: nodo2 };
}
function anteprimaDiEvoluzione(qui, evento) {
  if (evento.type === "ActivitySnapshot") {
    const cornice = el6("div", "evo-cornice evo-prova");
    cornice.append(el6("div", "evo-striscia", () => t("evoluzione.preview")), el6("div", "evo-corpo"), el6("p", "evo-nota", () => t("evoluzione.previewHint")));
    const stato = { ...evento.content ?? {} };
    qui.anteprime.get(evento.messageId)?.cornice.remove();
    qui.anteprime.set(evento.messageId, { cornice, stato, firme: /* @__PURE__ */ new Map() });
    qui.nellaChat(cornice);
    qui.ridisegna(evento.messageId);
    return;
  }
  const a = qui.anteprime.get(evento.messageId);
  if (!a) return;
  let cambia = false;
  for (const p2 of Array.isArray(evento.patch) ? evento.patch : []) {
    const k = typeof p2?.path === "string" ? p2.path.slice(1) : "";
    if (p2?.op === "replace" && Object.hasOwn(a.stato, k)) {
      a.stato[k] = p2.value;
      if (k === "componenti" || k === "dataModel") cambia = true;
    }
  }
  if (cambia || a.stato.finita) qui.ridisegna(evento.messageId);
}
function ridisegnaDiEvoluzione(qui, messageId) {
  const a = qui.anteprime.get(messageId);
  const componenti = Array.isArray(a.stato.componenti) ? a.stato.componenti : [];
  if (a.stato.finita) qui.anteprime.delete(messageId);
  if (componenti !== a.albero || a.dataModel !== a.stato.dataModel) {
    const firme = new Map(componenti.map(({ id, figli, pulsanti, ...proprie }) => [id, JSON.stringify(proprie)]));
    const nuovi = /* @__PURE__ */ new Set();
    for (const [id, firma] of firme) if (a.firme.get(id) !== firma) nuovi.add(id);
    a.cornice.querySelector(".evo-corpo").replaceChildren(disegnaComponenti(componenti, { nuovi, dataModel: a.stato.dataModel }));
    a.firme = firme;
    a.albero = componenti;
    a.dataModel = a.stato.dataModel;
  }
  a.cornice.classList.toggle("evo-finita", a.stato.finita === true);
}
function revisioneVivaDiEvoluzione(qui, azione, sessionId, requestId) {
  qui.consenso?.ancora._fermaAttivazione();
  const remoto = !requestId;
  const id = azione.idCreazione;
  const percorso2 = API3 + "/" + encodeURIComponent(id) + "/gestione";
  const versione = azione.versione;
  const url2 = percorso2 + "/carta/" + versione;
  const ancora = el6("div", "evo-richiesta");
  if (!remoto) {
    ancora.dataset.requestId = requestId;
    qui.nellaChat(ancora);
  }
  const stato = qui.consenso = { ancora, ui: null };
  let inviata = false, tentativo = 0;
  const valida = () => qui.consenso === stato && !!qui.gestione && (remoto || ancora.isConnected && (!qui.richiestaViva || qui.richiestaViva(sessionId, requestId, ancora)));
  const identica = (d) => d?.schema === "talos.evoluzione.carta.v1" && d.id === id && d.impronta === azione.impronta && d.versione === versione && d.origine?.sessionId === sessionId && d.revisione && (remoto || d.requestId === requestId) && ["corta", "intera"].includes(d.tipo);
  const torna = (attesa, rinviata = false) => qui.gestione?.apriGestione({ creazioneId: id, attesa, rinviata });
  ancora._rispostaDataQui = () => inviata;
  ancora._fermaAttivazione = () => {
    if (qui.consenso !== stato) return;
    qui.consenso = null;
    stato.ui?.smonta();
    ancora.querySelector(".sheet-actions")?.remove();
    if (qui.attiva) qui.disegnaBarra();
  };
  async function rispondi(esito2) {
    if (remoto) {
      ancora._fermaAttivazione();
      await torna(true);
      return;
    }
    if (inviata || !valida()) return;
    inviata = true;
    const differita = esito2 === "non-ora" && !azione.ripristino;
    try {
      if (differita) {
        const d = stato.dati ?? (await qui.apiGet(percorso2)).creazione;
        if (!valida()) return;
        await qui.apiPost(percorso2 + "/non-ora", { requestId, versione, impronta: azione.impronta, revisione: d.revisione });
      } else {
        if (esito2 === "attiva" && stato.dati) {
          const dati = stato.dati;
          qui.conferma = { ...dati, datiReali: dati.datiReali === true && dati.capacita?.legge?.length > 0 };
        }
        await qui.apiPost("/api/v1/sessions/" + encodeURIComponent(sessionId) + "/approve", { requestId, approvato: esito2 === "attiva" });
      }
    } catch (e) {
      qui.conferma = null;
      if (!valida()) return;
      const ora = await qui.apiGet(url2);
      if (!valida() || !identica(ora) || ora.revisione !== stato.dati?.revisione) throw e;
      inviata = false;
      return false;
    }
    if (esito2 !== "attiva") {
      ancora._fermaAttivazione();
      await torna(differita, differita);
    }
  }
  const comandi = el6("div", "sheet-actions");
  const vedi = el6("button", "evo-tb", () => t("evoluzione.preview.label"));
  vedi.type = "button";
  vedi.addEventListener("click", () => void mostra());
  const dopo = el6("button", "evo-carta__no", () => t("evoluzione.later"));
  dopo.type = "button";
  dopo.addEventListener("click", () => void rispondi("non-ora").catch(() => {
    ancora.append(el6("p", "evo-errore", () => t("evoluzione.postFailed")));
  }));
  comandi.append(vedi, dopo);
  ancora.append(el6("strong", "", azione.nome), comandi);
  async function mostra() {
    const mio = ++tentativo;
    try {
      const [d, doc] = await Promise.all([qui.apiGet(url2), qui.leggiDocumento(id, versione)]);
      if (!valida() || mio !== tentativo || inviata && !stato.ui?.occupata()) return;
      const superficie = doc?.documento?.createSurface;
      if (!identica(d) || doc.versione !== versione || doc.impronta !== d.impronta || !Array.isArray(superficie?.components) || !superficie.components.some((x) => x.id === "root" && x.component === "Pagina") || new Set(superficie.components.map((x) => x.id)).size !== superficie.components.length) throw new Error("VERSIONE_CAMBIATA");
      const contenuto2 = disegnaComponenti(superficie.components, {
        dataModel: superficie.dataModel,
        fa: d.capacita.fa,
        precedente: qui.elenco.get(id)?.documento.createSurface,
        spiega: (dati) => stato.ui?.spiega(dati)
      });
      if (!contenuto2.classList.contains("evo-pagina")) throw new Error("disegno");
      qui.esciPagina();
      stato.dati = d;
      inviata = false;
      dopo.remove();
      const ui = stato.ui = creaCartaAttiva({
        dati: d,
        requestId,
        contenuto: contenuto2,
        remoto,
        pcStretto: !remoto,
        corrente: () => valida() && !inviata && stato.ui === ui && identica(d) && !ui.nodo.closest("[hidden]"),
        rispondi,
        indietro: () => void torna(true),
        apriMenuAzioni: qui.apriMenuAzioni,
        riprova: () => void mostra(),
        messaggio: (origine2) => {
          if (!qui.vaiAlMessaggio?.(origine2)) ui.nodo.querySelector(".evo-carta__piede").append(el6("p", "evo-errore", () => t("evoluzione.unavailable")));
        }
      });
      qui.gestione.mostraPagina(ui.nodo, remoto && d.tipo === "corta" ? d : null);
      qui.disegnaBarra();
      ui.avvia();
    } catch {
      if (!valida() || mio !== tentativo) return;
      if (remoto) return torna(true);
      ancora.append(el6("p", "evo-errore", () => t("evoluzione.checkFailed")));
    }
  }
  void mostra();
  return ancora;
}
function cartaDiEvoluzione(qui, requestId, azione, sessionId, inRigiocata = false) {
  const spegnimento = azione?.tipo === "creazione.spegni";
  const ripristino = azione?.ripristino === true;
  const titolo = (nome) => t(spegnimento ? "evoluzione.askOff" : ripristino ? "evoluzione.askRestore" : "evoluzione.askOn", { nome, versione: azione.versione });
  if (inRigiocata || azione?.daAttivareSulPC || azione?.soloSuQuestoPC !== true || !sessionId || typeof requestId !== "string" || !requestId.trim() || !azione.idCreazione || !azione.versione) {
    return qui.nellaChat(el6("div", "evo-carta", () => t(inRigiocata ? "evoluzione.history" : "evoluzione.pcOnly", { nome: azione?.nome || t("evoluzione.creation") })));
  }
  if (azione.tipo === "creazione.elimina") return cartaElimina(qui, el6, requestId, azione, sessionId);
  if (qui.gestione && !spegnimento) return qui.revisioneViva(azione, sessionId, requestId);
  const c = el6("div", "evo-carta real-approval-card");
  c.dataset.requestId = requestId;
  const testa = el6("div", "evo-carta__titolo", () => titolo(azione.nome || t("evoluzione.creation")));
  const consenso = el6("div", "evo-carta__consenso");
  c.append(consenso);
  const righe = el6("dl", "evo-carta__righe");
  const riga2 = (chiave, valore = "…") => {
    righe.append(el6("dt", "", () => t(chiave)), el6("dd", "", valore));
  };
  riga2("evoluzione.source", () => t("evoluzione.fromChat"));
  riga2(spegnimento ? "evoluzione.removes" : ripristino ? "evoluzione.restores" : "evoluzione.adds");
  riga2("evoluzione.reads");
  riga2("evoluzione.does");
  riga2("evoluzione.network");
  riga2("evoluzione.undo", () => t(spegnimento ? "evoluzione.reactivate" : "evoluzione.canDisable"));
  const dettagli = el6("details", "evo-carta__dettagli");
  dettagli.append(el6("summary", "", () => t("evoluzione.details")), el6("code", "", `${azione.idCreazione} · v${azione.versione} · ${azione.impronta ?? ""}`));
  const sì = el6("button", "evo-carta__attiva", () => t(spegnimento ? "evoluzione.off" : ripristino ? "evoluzione.confirmRestore" : "evoluzione.activate"));
  sì.type = "button";
  sì.disabled = true;
  const no = el6("button", "evo-carta__no", () => t("evoluzione.later"));
  no.type = "button";
  const bottoni = el6("div", "evo-carta__bottoni sheet-actions");
  bottoni.append(no, sì);
  consenso.append(testa, righe, dettagli, bottoni);
  let rispostaQui = false;
  let osservatore, timer;
  let inVista = false;
  const visibile = () => inVista && !document.hidden && righe.isConnected && righe.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
  const attendi = () => {
    clearTimeout(timer);
    if (!visibile() || rispostaQui) return;
    timer = setTimeout(() => {
      if (visibile() && !rispostaQui && bottoni.isConnected) {
        sì.disabled = false;
        ferma2();
      }
    }, 1e3);
  };
  function ferma2() {
    clearTimeout(timer);
    osservatore?.disconnect();
    document.removeEventListener("visibilitychange", attendi);
  }
  c._fermaAttivazione = ferma2;
  c._rispostaDataQui = () => rispostaQui;
  const rispondi = async (approvato) => {
    if (rispostaQui || !bottoni.isConnected || approvato && (sì.disabled || document.hidden)) return;
    const pronto = !sì.disabled;
    sì.disabled = true;
    no.disabled = true;
    rispostaQui = true;
    try {
      if (!approvato && qui.gestione && !spegnimento && !ripristino) {
        const percorso2 = API3 + "/" + azione.idCreazione + "/gestione";
        const { creazione } = await qui.apiGet(percorso2);
        await qui.apiPost(percorso2 + "/non-ora", { requestId, versione: azione.versione, impronta: azione.impronta, revisione: creazione.revisione });
        void qui.gestione?.aggiornaGestione();
      } else await qui.apiPost(`/api/v1/sessions/${sessionId}/approve`, { requestId, approvato });
    } catch {
      sì.disabled = !pronto;
      no.disabled = false;
      rispostaQui = false;
      if (!pronto) attendi();
      c.append(el6("p", "evo-errore", () => t("evoluzione.postFailed")));
      return;
    }
    ferma2();
    c.classList.add("evo-carta--risposta");
    bottoni.remove();
  };
  sì.addEventListener("click", () => void rispondi(true));
  no.addEventListener("click", () => void rispondi(false));
  if (azione?.idCreazione && azione?.versione) {
    qui.leggiDocumento(azione.idCreazione, azione.versione).then((d) => {
      const m = d?.manifesto;
      if (d?.versione !== azione.versione || !azione.impronta || d.impronta !== azione.impronta || !Array.isArray(d.documento?.createSurface?.components) || !Array.isArray(m?.posti) || !["legge", "fa", "rete"].every((k) => Array.isArray(m.capacita?.[k])) || m.capacita.rete.some((x) => typeof x !== "string" || !x.trim()) || m.posti.some((x) => typeof x?.tipo !== "string" || !x.tipo.trim()) || [...m.capacita.legge, ...m.capacita.fa].some((x) => typeof x?.capacita !== "string" || !x.capacita.trim())) {
        throw new Error("INVALID_VERSION");
      }
      const componenti = d.documento.createSurface.components;
      if (!componenti.some((x) => x?.id === "root" && x.component === "Pagina") || new Set(componenti.map((x) => x.id)).size !== componenti.length) throw new Error("INVALID_PREVIEW");
      const versione = el6("div", "evo-prova evo-versione");
      const precedente = qui.elenco.get(azione.idCreazione)?.documento.createSurface;
      versione.append(el6("div", "evo-striscia", () => t("evoluzione.frozen")), disegnaComponenti(componenti, { dataModel: d.documento.createSurface.dataModel, precedente }));
      consenso.before(versione);
      etichetta(testa, () => titolo(qui.titoloDi(d.documento)));
      const dd = righe.querySelectorAll("dd");
      const permessi2 = [...m.capacita.legge, ...m.capacita.fa];
      dettagli.append(el6("code", "", permessi2.map((x) => x.capacita).join(" · ")));
      const descrivi = (x) => {
        const chiave = "evoluzione.cap." + x.capacita;
        const nome = t(chiave);
        if (nome === chiave) throw new Error("UNKNOWN_CAPABILITY");
        return [nome, x.attrezzo, x.dominio].filter(Boolean).join(" · ");
      };
      etichetta(dd[1], () => elenco(m.posti.map((p2) => {
        const [, chiave, vista] = POSTI.get(luogoDi(p2)) ?? [];
        if (!chiave) return t("evoluzione.unknownPlace");
        return vista ? t(chiave, { nome: t(vista) }) : t(chiave);
      })) || t("evoluzione.sidebar"));
      etichetta(dd[2], () => elenco(m.capacita.legge.map(descrivi)) || t("evoluzione.readsNothing"));
      etichetta(dd[3], () => elenco(m.capacita.fa.map((x) => {
        if (x.capacita !== "chat.send") return descrivi(x);
        const comando = componenti.map((p2) => comandoDi(p2, m.capacita.fa)).find((p2) => p2?.talos_istruzione === x.id);
        const testo2 = comando?.argomenti?.testo;
        return typeof testo2 === "string" ? t("evoluzione.sendText", { testo: testo2 }) : t("evoluzione.sendOnly");
      })) || t("evoluzione.doesNothing"));
      etichetta(dd[4], () => elenco(m.capacita.rete) || t("evoluzione.never"));
      if (!bottoni.isConnected) return;
      righe.scrollIntoView?.({ behavior: "instant", block: "center", inline: "nearest" });
      osservatore = new IntersectionObserver((voci) => {
        const voce = voci.at(-1);
        inVista = voce.isIntersecting && voce.intersectionRatio >= 0.95;
        attendi();
      }, { threshold: 0.95 });
      document.addEventListener("visibilitychange", attendi);
      osservatore.observe(righe);
    }).catch(() => {
      ferma2();
      c.append(el6("p", "evo-errore", () => t("evoluzione.checkFailed")));
    });
  }
  return qui.nellaChat(c);
}
function esciPaginaDiEvoluzione(qui) {
  ++qui.sequenza;
  qui.canalePagina?.abort();
  qui.versioni.smonta();
  qui.pagina = null;
  qui.conferma = null;
  qui.consenso?.ui?.smonta();
  if (qui.consenso) qui.consenso.ui = null;
  qui.disegnaBarra();
}
function creaEvoluzioneUi({
  apiGet,
  apiPost,
  apriEventi,
  nellaChat,
  chiudiCassetto,
  toast,
  chiudiToast,
  apriMenuAzioni,
  sessione,
  sessioneInfo,
  apriChat,
  views,
  setView,
  storage,
  apriCassetto,
  apriImpostazioni,
  nuovaCreazione,
  vaiAlMessaggio,
  preparaRichiesta,
  richiestaViva
}) {
  const qui = {
    get barre() {
      return barre;
    },
    get sospese() {
      return sospese;
    },
    set sospese(v) {
      sospese = v;
    },
    get gestione() {
      return gestione;
    },
    set gestione(v) {
      gestione = v;
    },
    get catalogoVivo() {
      return catalogoVivo;
    },
    set catalogoVivo(v) {
      catalogoVivo = v;
    },
    get menuAperto() {
      return menuAperto;
    },
    set menuAperto(v) {
      menuAperto = v;
    },
    get lavoro() {
      return lavoro;
    },
    get montaBarra() {
      return montaBarra;
    },
    get elenco() {
      return elenco2;
    },
    set elenco(v) {
      elenco2 = v;
    },
    get pagina() {
      return pagina;
    },
    set pagina(v) {
      pagina = v;
    },
    get consenso() {
      return consenso;
    },
    set consenso(v) {
      consenso = v;
    },
    get chiudiCassetto() {
      return chiudiCassetto;
    },
    set chiudiCassetto(v) {
      chiudiCassetto = v;
    },
    get setView() {
      return setView;
    },
    set setView(v) {
      setView = v;
    },
    get apriVista() {
      return apriVista;
    },
    get apriMenuAzioni() {
      return apriMenuAzioni;
    },
    set apriMenuAzioni(v) {
      apriMenuAzioni = v;
    },
    get ripristina() {
      return ripristina;
    },
    get spegni() {
      return spegni;
    },
    get attiva() {
      return attiva;
    },
    set attiva(v) {
      attiva = v;
    },
    get ospiti() {
      return ospiti;
    },
    set ospiti(v) {
      ospiti = v;
    },
    get sessione() {
      return sessione;
    },
    set sessione(v) {
      sessione = v;
    },
    get sessioneInfo() {
      return sessioneInfo;
    },
    set sessioneInfo(v) {
      sessioneInfo = v;
    },
    get apriCassetto() {
      return apriCassetto;
    },
    set apriCassetto(v) {
      apriCassetto = v;
    },
    get aggiornaOspiti() {
      return aggiornaOspiti;
    },
    get notifica() {
      return notifica;
    },
    set notifica(v) {
      notifica = v;
    },
    get corrente() {
      return corrente;
    },
    get chiudiAvviso() {
      return chiudiAvviso;
    },
    get daRipristinare() {
      return daRipristinare;
    },
    set daRipristinare(v) {
      daRipristinare = v;
    },
    get disegnaBarra() {
      return disegnaBarra;
    },
    get revisione() {
      return revisione;
    },
    set revisione(v) {
      revisione = v;
    },
    get apiGet() {
      return apiGet;
    },
    set apiGet(v) {
      apiGet = v;
    },
    get pubblica() {
      return pubblica;
    },
    get leggiDocumento() {
      return leggiDocumento;
    },
    get titoloDi() {
      return titoloDi;
    },
    get finestraPC() {
      return finestraPC;
    },
    set finestraPC(v) {
      finestraPC = v;
    },
    get recuperi() {
      return recuperi;
    },
    set recuperi(v) {
      recuperi = v;
    },
    get toast() {
      return toast;
    },
    set toast(v) {
      toast = v;
    },
    get avviso() {
      return avviso2;
    },
    get conferma() {
      return conferma;
    },
    set conferma(v) {
      conferma = v;
    },
    get sequenza() {
      return sequenza;
    },
    set sequenza(v) {
      sequenza = v;
    },
    get canalePagina() {
      return canalePagina;
    },
    set canalePagina(v) {
      canalePagina = v;
    },
    get chiudiVista() {
      return chiudiVista;
    },
    get apriEventi() {
      return apriEventi;
    },
    set apriEventi(v) {
      apriEventi = v;
    },
    get apiPost() {
      return apiPost;
    },
    set apiPost(v) {
      apiPost = v;
    },
    get aggiorna() {
      return aggiorna;
    },
    get versioni() {
      return versioni;
    },
    get fineRipresa() {
      return fineRipresa;
    },
    set fineRipresa(v) {
      fineRipresa = v;
    },
    get apriChat() {
      return apriChat;
    },
    set apriChat(v) {
      apriChat = v;
    },
    get inCorso() {
      return inCorso;
    },
    get anteprime() {
      return anteprime;
    },
    get nellaChat() {
      return nellaChat;
    },
    set nellaChat(v) {
      nellaChat = v;
    },
    get ridisegna() {
      return ridisegna;
    },
    get richiestaViva() {
      return richiestaViva;
    },
    set richiestaViva(v) {
      richiestaViva = v;
    },
    get esciPagina() {
      return esciPagina;
    },
    get vaiAlMessaggio() {
      return vaiAlMessaggio;
    },
    set vaiAlMessaggio(v) {
      vaiAlMessaggio = v;
    },
    get revisioneViva() {
      return revisioneViva;
    }
  };
  let gestione = null, catalogoVivo;
  let ospiti;
  const lavoro = /* @__PURE__ */ new Set();
  const apriPagina = (id) => {
    const c = elenco2.get(id);
    if (c) return apriVista(c, { pannello: false, posto: c.posti?.find((p2) => p2.tipo === "pagina") });
  };
  let finestraPC = false, sospese = false;
  let pagina = null, conferma = null, consenso = null, sequenza = 0, recuperi = [];
  const versioni = creaVersioniUi({
    apiGet,
    apiPost,
    apriPerRipresa,
    sessione,
    aggiornaBarra: aggiorna,
    apriCassetto,
    soloPc: () => !finestraPC,
    chiudiVista: () => gestione?.apriGestione(),
    riapri: (d, stato) => {
      const voce = elenco2.get(d.id);
      if (!voce || voce.impronta !== d.impronta) return gestione?.apriGestione({ creazioneId: d.id, attesa: true });
      return apriVista(voce, { ...stato, apertura: false });
    },
    ripara: async (c, testo2) => {
      if (await apriPerRipresa(c.richiesta.sessionId)) preparaRichiesta?.(testo2);
    }
  });
  let canalePagina;
  function esciPagina(...a) {
    return esciPaginaDiEvoluzione(qui, ...a);
  }
  let attiva = null;
  const anteprime = /* @__PURE__ */ new Map();
  let elenco2 = /* @__PURE__ */ new Map();
  let revisione = 0;
  let riattivazione = null;
  const inCorso = /* @__PURE__ */ new Set();
  let daRipristinare = null;
  let fineRipresa = null;
  let menuAperto = null;
  let notifica = null;
  const barre = /* @__PURE__ */ new Map();
  const titoloDi = (doc) => testoDi(leggi(doc?.createSurface?.components?.find?.((c) => c?.id === "root")?.titolo, doc?.createSurface?.dataModel)) || t("evoluzione.creation");
  const leggiDocumento = (id, v) => apiGet(`${API3}/${id}/versioni/${v}/documento`);
  function montaBarra(...a) {
    return montaBarraDiEvoluzione(qui, ...a);
  }
  function disegnaBarra(...a) {
    return disegnaBarraDiEvoluzione(qui, ...a);
  }
  function aggiornaOspiti(...a) {
    return aggiornaOspitiDiEvoluzione(qui, ...a);
  }
  function pubblica(...a) {
    return pubblicaDiEvoluzione(qui, ...a);
  }
  function aggiorna(...a) {
    return aggiornaDiEvoluzione(qui, ...a);
  }
  function chiudiVista() {
    document.querySelector(".evo-vista")?.remove();
  }
  function apriVista(...a) {
    return apriVistaDiEvoluzione(qui, ...a);
  }
  const corrente = (c) => elenco2.get(c.id)?.impronta === c.impronta;
  function apriPerRipresa(...a) {
    return apriPerRipresaDiEvoluzione(qui, ...a);
  }
  function ripristina(...a) {
    return ripristinaDiEvoluzione(qui, ...a);
  }
  function spegni(...a) {
    return spegniDiEvoluzione(qui, ...a);
  }
  function chiudiAvviso() {
    if (notifica) chiudiToast("evo");
    notifica = null;
  }
  function avviso2(...a) {
    return avvisoDiEvoluzione(qui, ...a);
  }
  function anteprima2(...a) {
    return anteprimaDiEvoluzione(qui, ...a);
  }
  function ridisegna(...a) {
    return ridisegnaDiEvoluzione(qui, ...a);
  }
  function revisioneViva(...a) {
    return revisioneVivaDiEvoluzione(qui, ...a);
  }
  function carta(...a) {
    return cartaDiEvoluzione(qui, ...a);
  }
  return Object.freeze({
    ritraduci() {
      for (const n of document.querySelectorAll(".evo-i18n")) n._ritraduci();
      for (const c of elenco2.values()) c.titolo = c.nome || titoloDi(c.documento);
      aggiornaOspiti();
      gestione?.ritraduci();
      consenso?.ui?.ritraduci();
      versioni.ritraduci();
      disegnaBarra();
      if (notifica?.nodo.isConnected && !notifica.nodo.dataset.uscita) avviso2(notifica.c, notifica.chiave, notifica.errore);
    },
    sospese: () => sospese,
    soloPc: () => !finestraPC,
    avvia(accesa, operative = true) {
      const eranoSospese = sospese;
      sospese = accesa === true && !operative;
      if (accesa === true) {
        if (views && !gestione) gestione = creaGestioneUi({
          views,
          setView,
          storage,
          apiGet,
          apiPost,
          nuovaCreazione,
          apriPagina,
          toast,
          soloPc: () => !finestraPC,
          apriCassetto,
          chiudiCassetto,
          apriMenuAzioni,
          apriPerRipresa,
          sessione,
          aggiornaBarra: aggiorna,
          versioni,
          esciPagina,
          mostraAnteprima: (c, v) => revisioneViva({
            idCreazione: c.id,
            versione: v.versione,
            impronta: v.impronta,
            nome: c.nome
          }, c.richiesta.sessionId)
        });
        gestione?.sospendi(sospese ? apriImpostazioni ?? (() => setView("settings")) : null);
        if (!sospese) {
          if (riattivazione?.revisione === revisione) return riattivazione.promessa;
          if (!eranoSospese) return aggiorna();
          const promessa = aggiorna().finally(() => {
            if (riattivazione?.promessa === promessa) riattivazione = null;
          });
          riattivazione = { revisione, promessa };
          return promessa;
        }
        fineRipresa?.(false);
        consenso?.ancora._fermaAttivazione();
        esciPagina();
        ++revisione;
        attiva = false;
        conferma = catalogoVivo = daRipristinare = null;
        recuperi = [];
        anteprime.clear();
        pubblica(/* @__PURE__ */ new Map());
        return;
      }
      fineRipresa?.(false);
      consenso?.ancora._fermaAttivazione();
      esciPagina();
      daRipristinare = null;
      gestione?.smontaGestione();
      gestione = null;
      catalogoVivo = null;
      ++revisione;
      attiva = false;
      anteprime.clear();
      pubblica(/* @__PURE__ */ new Map());
    },
    /** Un evento del giro (dal vivo, mai in rigiocata). */
    evento(e, inRigiocata = false) {
      if (e?.type === "CUSTOM" && e.name === "talos.fine-rigiocata") fineRipresa?.(true);
      if (daRipristinare && e?.type === "CUSTOM" && e.name === "talos.fine-rigiocata") {
        const c = daRipristinare;
        daRipristinare = null;
        if (sessione() === c.ripristino.sessionId) void ripristina(c);
      }
      if (sospese || inRigiocata || !e) return;
      if ((e.type === "ActivitySnapshot" || e.type === "ActivityDelta") && e.activityType === ATTIVITA) {
        try {
          anteprima2(e);
        } catch {
        }
      } else if (e.type === "CUSTOM" && e.name === "talos.creazione.approvazioneFallita") {
        nellaChat(el6("p", "evo-errore", () => t("evoluzione.approvalFailed")));
      } else if (e.type === "CUSTOM" && e.name === "talos.creazione.spenta") {
        const c = elenco2.get(e.value?.idCreazione);
        if (c && c.versione === e.value.versione) {
          elenco2.delete(c.id);
          pubblica(elenco2);
        }
        void aggiorna();
      } else if (e.type === "CUSTOM" && e.name === "talos.creazione.eliminata") {
        if (e.value?.daRipulire) nellaChat(el6("p", "evo-errore", () => t("evoluzione.deletedToClean")));
        void aggiorna();
      } else if (e.type === "CUSTOM" && e.name === "talos.creazione.attivata") {
        void aggiorna(e.value);
      }
    },
    carta,
    attiva: () => attiva
  });
}

// src/components/evoluzione-impostazioni.js
var API4 = "/api/v1/creazioni";
var url = API4 + "/gestione/impostazioni";
var GB = 1024 ** 3;
var limiti = [2, 5, 10];
var intervalli = [300, 900, 3600];
var sezioni = [
  ["appearance", "image"],
  ["chat", "pref-chat"],
  ["tools", "settings"],
  ["memoria", "book-marked"],
  ["privacy", "shield"],
  ["telefoni", "phone"],
  ["models", "pref-cpu"],
  ["costi", "gauge"],
  ["workspace", "folder"],
  ["account", "stethoscope"],
  ["aggiornamenti", "download"],
  ["creazioni", "segno"]
];
function el7(tag, classe, ...figli) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  n.append(...figli);
  return n;
}
var div6 = (classe, ...figli) => el7("div", classe, ...figli);
var p = (...figli) => el7("p", "", ...figli);
var h4 = (...figli) => el7("h4", "", ...figli);
var label = (n, testo2) => n.setAttribute("aria-label", testo2);
var focus = (n) => n?.focus({ preventScroll: true });
var opzione = (valore, testo2) => {
  const n = el7("option", "", testo2);
  n.value = String(valore);
  return n;
};
var nomeSezione = (id) => id === "creazioni" ? t("evoluzione.settings.master") : t("impostazioni.sections." + id + ".title");
var nuova = () => el7("span", "pill info destra", t("evoluzione.settings.new"));
var normalizza = (s) => s.toLowerCase().normalize("NFD").replace(new RegExp("\\p{M}", "gu"), "");
function bottone(classe, fn, ...figli) {
  const b = el7("button", classe, ...figli);
  b.type = "button";
  b.addEventListener("click", () => {
    if (!b.disabled && b.isConnected) fn(b);
  });
  return b;
}
function interruttore(chiave, testo2, acceso, fn) {
  const b = bottone("switch", fn, el7("i"));
  label(b, testo2);
  b.setAttribute("role", "switch");
  b.setAttribute("aria-checked", String(acceso));
  b.dataset.sw = chiave;
  return b;
}
function barraSezioni(mobile, scegli, preferenze) {
  if (mobile) {
    const s = el7("select", "campo", ...sezioni.map(([id]) => opzione(id, nomeSezione(id))));
    s.dataset.calmNative = "";
    s.dataset.sezione = "";
    s.value = "creazioni";
    s.addEventListener("change", () => scegli(s.value));
    return el7("label", "sezione", el7("span", "sotto", t("evoluzione.settings.section")), s, nuova());
  }
  const ricerca = el7("input");
  ricerca.type = "search";
  ricerca.placeholder = t("impostazioni.view.words.placeholder");
  label(ricerca, t("modello.settings.searchASetting"));
  const lista = div6("");
  lista.setAttribute("role", "tablist");
  lista.setAttribute("aria-orientation", "vertical");
  const nessuna = el7("p", "sotto", t("impostazioni.view.words.empty"));
  nessuna.hidden = true;
  const nav = el7("nav", "", el7("label", "cerca", iconaCreazione("search"), ricerca), lista, nessuna);
  label(nav, t("modello.settings.settingsSections"));
  label(lista, t("modello.settings.settingsSections"));
  const gruppi = [el7("span", "eyebrow", t("modello.settings.behavior")), el7("span", "eyebrow", t("modello.settings.infrastructure"))];
  const pulsanti = sezioni.map(([id, icona], i) => {
    if (i === 0 || i === 6) lista.append(gruppi[i / 6]);
    const attiva = id === "creazioni";
    const b = bottone("ni", () => scegli(id), iconaCreazione(icona), el7("span", "lb", nomeSezione(id)));
    b.id = "setting-evo-tab-" + id;
    b.dataset.evoTab = id;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", "setting-evo-pannello");
    b.setAttribute("aria-selected", String(attiva));
    b.tabIndex = attiva ? 0 : -1;
    if (attiva) {
      b.append(nuova());
      b.setAttribute("aria-current", "page");
    }
    lista.append(b);
    return b;
  });
  const visibili = () => pulsanti.filter((b) => !b.hidden);
  const parole = sezioni.map(([id]) => normalizza([nomeSezione(id), ...id === "creazioni" ? [
    t("evoluzione.settings.storage"),
    t("evoluzione.settings.changeLimit"),
    t("evoluzione.settings.proposals"),
    t("evoluzione.settings.refresh"),
    t("evoluzione.settings.homeTile"),
    t("evoluzione.settings.phone"),
    t("evoluzione.settings.resume"),
    t("evoluzione.settings.signature"),
    ...preferenze.map((c) => c.nome)
  ] : [t("impostazioni.sections." + id + ".description"), t("impostazioni.sections." + id + ".scope")]].join(" ")));
  ricerca.addEventListener("input", () => {
    const termini = normalizza(ricerca.value).trim().split(/\s+/u);
    pulsanti.forEach((b, i) => {
      b.hidden = !termini.every((x) => parole[i].includes(x));
    });
    gruppi[0].hidden = pulsanti.slice(0, 6).every((b) => b.hidden);
    gruppi[1].hidden = pulsanti.slice(6).every((b) => b.hidden);
    nessuna.hidden = visibili().length > 0;
    const primo = visibili().find((b) => b.dataset.evoTab === "creazioni") ?? visibili()[0];
    for (const b of pulsanti) b.tabIndex = b === primo ? 0 : -1;
  });
  ricerca.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing && visibili().length) {
      e.preventDefault();
      scegli(visibili()[0].dataset.evoTab);
    }
  });
  lista.addEventListener("keydown", (e) => {
    const voci = visibili(), i = voci.indexOf(e.target);
    if (i < 0) return;
    const indice = { Home: 0, End: voci.length - 1, ArrowDown: (i + 1) % voci.length, ArrowUp: (i + voci.length - 1) % voci.length }[e.key];
    if (!Number.isInteger(indice)) return;
    e.preventDefault();
    for (const b of voci) b.tabIndex = b === voci[indice] ? 0 : -1;
    focus(voci[indice]);
  });
  return nav;
}
var ACCENSIONE = "talos.evoluzione.accensione.v1";
function verificaAccensione(d) {
  if (typeof d.accesa !== "boolean" || d.finestraPC !== true || ![null, "interrotta", "illeggibile"].includes(d.avviso) || d.avviso !== "illeggibile" && !d.revisione) throw new Error("IMPOSTAZIONI_NON_VALIDE");
  return d;
}
function verifica(d) {
  if (d?.schema === ACCENSIONE) return verificaAccensione(d);
  if (d?.schema !== "talos.evoluzione.preferenze.v1" || !d.revisione || ![d.accesa, d.proposte, d.proposteEffettive].every((v) => typeof v === "boolean") || !Number.isSafeInteger(d.fermate) || d.fermate < 0 || !Number.isSafeInteger(d.disco?.byte) || d.disco.byte < 0 || !limiti.includes(d.disco.tetto / GB) || !Array.isArray(d.preferenze) || !d.preferenze.every((c) => /^crz_[a-zA-Z0-9]{6,40}$/u.test(c?.id) && c.revisione && c.impronta && Number.isSafeInteger(c.versione) && c.versione > 0 && typeof c.nome === "string" && (c.aggiornaOgni === void 0 || intervalli.includes(c.aggiornaOgni)) && (c.mostraHome === void 0 || typeof c.mostraHome === "boolean")) || new Set(d.preferenze.map((c) => c.id)).size !== d.preferenze.length) throw new Error("IMPOSTAZIONI_NON_VALIDE");
  return d;
}
function spazio(byte) {
  const lingua2 = linguaCorrenteDiT();
  return (byte / GB).toLocaleString(lingua2 === "qps" ? "en" : lingua2, { maximumFractionDigits: 1 }) + " GB";
}
function avviso(byte, tetto, remoto, anteprima2, ripresi) {
  const percentuale = Math.floor(byte * 100 / tetto);
  const pieno = byte >= tetto;
  if (percentuale < 80 && (anteprima2 || !ripresi)) return null;
  const titolo = byte > tetto ? t("evoluzione.settings.lower") : pieno ? t("evoluzione.settings.full") : percentuale >= 80 ? t("evoluzione.settings.warning", { percentuale }) : t("evoluzione.settings.resume");
  const frase = pieno ? anteprima2 ? t("evoluzione.settings.previewHalt") : t("evoluzione.settings.halt") + " " + (remoto ? t("evoluzione.settings.increaseMobile") : t("evoluzione.settings.increase")) : percentuale >= 80 ? t("evoluzione.settings.remaining", { spazio: spazio(tetto - byte) }) : t("evoluzione.settings.resumeHint");
  const n = div6(
    "avviso" + (pieno ? " fermo" : percentuale < 80 ? " ripresa" : ""),
    iconaCreazione(percentuale < 80 ? "circle-check" : "alert"),
    div6("", el7("b", "", titolo), el7("span", "", frase))
  );
  n.setAttribute("role", pieno ? "alert" : "status");
  return n;
}
function quotaDelleImpostazioni(qui, b, prova = qui.dati.disco.tetto / GB) {
  if (!qui.dati.accesa || qui.occupato) return;
  const azioni2 = div6("azioni");
  for (const n of limiti) {
    const tasto2 = bottone("tb" + (prova === n ? " pri" : ""), () => {
      if (qui.remoto()) {
        qui.quota(b, n);
        focus(qui.foglio.querySelector("[aria-pressed=true]"));
      } else {
        qui.chiudi();
        void qui.cambiaLimite(n);
      }
    }, spazio(n * GB));
    tasto2.dataset.gb = String(n);
    tasto2.dataset.azione = "gb";
    tasto2.setAttribute("aria-pressed", String(n === prova));
    azioni2.append(tasto2);
  }
  const figli = [azioni2, el7("p", "sopra", qui.uso() + ".")];
  if (qui.remoto()) {
    if (prova * GB !== qui.dati.disco.tetto) {
      figli.push(p(el7("b", "", t("evoluzione.settings.previewLimit", { limite: spazio(prova * GB) }))));
      const nota3 = avviso(qui.dati.disco.byte, prova * GB, true, true, false);
      if (nota3) figli.push(nota3);
    }
    const motivo = el7("p", "sotto sopra", t("evoluzione.settings.limitMobile"));
    figli.push(motivo, qui.passaPC(motivo));
  } else figli.push(el7("p", "sotto", t("evoluzione.settings.limitHint")));
  qui.mostra(t("evoluzione.settings.storage"), b, ...figli);
}
function discoDelleImpostazioni(qui, ripresi) {
  const { byte, tetto } = qui.dati.disco;
  const cambia = bottone("tb sm" + (qui.mobile() ? " destra" : ""), (b) => qui.quota(b), t("evoluzione.settings.changeLimit"));
  cambia.dataset.azione = "limite";
  const titolo = h4(t("evoluzione.settings.storage"));
  const n = div6("", qui.mobile() ? div6("linea", titolo, cambia) : titolo, p(qui.uso() + ". " + t("evoluzione.settings.storageHint")));
  const riempimento = el7("i");
  const barra = div6("barretta" + (byte >= tetto ? " piena" : ""), riempimento);
  const percentuale = Math.min(100, Math.round(byte * 1e4 / tetto) / 100);
  riempimento.style.width = percentuale + "%";
  barra.setAttribute("role", "meter");
  label(barra, t("evoluzione.settings.storage"));
  barra.setAttribute("aria-valuenow", String(percentuale));
  barra.setAttribute("aria-valuetext", qui.uso());
  barra.title = byte + " / " + tetto + " B";
  n.append(barra);
  const nota3 = avviso(byte, tetto, qui.remoto(), false, ripresi);
  if (nota3) n.append(nota3);
  const riga2 = div6("imp-riga", n);
  if (!qui.mobile()) riga2.append(cambia);
  return riga2;
}
function preferenzeDelleImpostazioni(qui) {
  const carta = div6("card");
  for (const c of qui.dati.preferenze) {
    let riga2 = function(testo2, controllo) {
      controllo.dataset.preferenza = c.id;
      const titolo = h4(iconaCreazione(c.icona), " " + c.nome + " ", segnoCreazione(true));
      carta.append(div6("imp-riga", div6("", titolo, p(testo2)), controllo));
    };
    if (c.aggiornaOgni !== void 0) {
      const s = el7("select", "campo", ...intervalli.map((n) => opzione(n, n === 3600 ? t("evoluzione.settings.hour") : t("evoluzione.settings.minutes", { minuti: n / 60 }))));
      s.dataset.calmNative = "";
      s.dataset.frequenza = "";
      s.value = String(c.aggiornaOgni);
      label(s, t("evoluzione.settings.refreshLabel", { nome: c.nome }));
      s.addEventListener("change", () => {
        const n = Number(s.value);
        s.value = String(c.aggiornaOgni);
        if (!s.isConnected || !qui.dati.accesa || qui.occupato || !intervalli.includes(n)) return;
        if (qui.remoto()) qui.soloPC(s, t("evoluzione.settings.pcRefresh", { nome: c.nome }));
        else void qui.salvaPreferenza(c, { aggiornaOgni: n });
      });
      riga2(t("evoluzione.settings.refresh"), s);
    }
    if (c.mostraHome !== void 0) riga2(t("evoluzione.settings.homeTile"), interruttore(
      "home",
      t("evoluzione.settings.homeLabel", { nome: c.nome }),
      c.mostraHome,
      () => qui.salvaPreferenza(c, { mostraHome: !c.mostraHome })
    ));
  }
  carta.append(el7("p", "piccolo sopra", t("evoluzione.settings.permissionsHint")));
  return carta;
}
var urlFirma = API4 + "/gestione/firmatore";
var statiDellaFirma = ["non-scelto", "chiave-assente", "tpm", "firmatore-software", "tpm-errore", "senza-firma"];
function verificaFirma(f) {
  if (!statiDellaFirma.includes(f?.stato) || !Array.isArray(f.scelte)) throw new Error("FIRMA_NON_VALIDA");
  return f;
}
function gestoColChip({ stato, scelte, motivo, firmaMancata, chiaveRegistrata }) {
  if (firmaMancata) return "controlla";
  if (stato === "tpm" || motivo === "piattaforma") return null;
  if (stato === "chiave-assente") return "crea";
  if (scelte.includes("software") || stato === "firmatore-software" || stato === "senza-firma") return "riprova";
  return chiaveRegistrata || scelte.includes("riprova") ? "controlla" : "crea";
}
function parlaDellaFirma({ stato, scelte, motivo, firmaMancata, chiaveRegistrata, softwareUsato }) {
  if (firmaMancata) return { segno: "fermo", titolo: t("evoluzione.settings.signatureStopped"), frase: t("evoluzione.settings.signatureStoppedHint") };
  if (stato === "tpm" && motivo === "chiave-comparsa") return {
    segno: "",
    titolo: t("evoluzione.settings.signatureSwitched"),
    frase: softwareUsato === null ? t("evoluzione.settings.signatureSwitchedUnknownHint") : softwareUsato === false ? t("evoluzione.settings.signatureSwitchedFirstHint") : t("evoluzione.settings.signatureSwitchedHint")
  };
  if (stato === "tpm") return { frase: t("evoluzione.settings.signatureChip") };
  if (stato === "firmatore-software") return { segno: "", titolo: t("evoluzione.settings.signatureSoftware"), frase: t("evoluzione.settings.signatureSoftwareHint") };
  if (stato === "senza-firma") return { segno: "", titolo: t("evoluzione.settings.signatureNone"), frase: t("evoluzione.settings.signatureNoneHint") };
  if (stato === "non-scelto" && chiaveRegistrata) return { frase: t("evoluzione.settings.signatureUnchecked") };
  if (stato === "non-scelto" || stato === "chiave-assente") return { frase: t("evoluzione.settings.signatureNoKey") };
  if (!scelte.includes("software"))
    return { segno: "fermo", titolo: t("evoluzione.settings.signatureSilent"), frase: t("evoluzione.settings.signatureSilentHint") };
  if (motivo === "tpm-assente") return { segno: "fermo", titolo: t("evoluzione.settings.signatureNoChip"), frase: t("evoluzione.settings.signatureNoChipHint") };
  const muto = motivo === "tpm-visto" || motivo === "tpm-servizio-spento";
  return {
    segno: "fermo",
    titolo: muto ? t("evoluzione.settings.signatureSilent") : t("evoluzione.settings.signatureRefused"),
    frase: t("evoluzione.settings.signatureRefusedHint")
  };
}
function causaDellaFirma({ causa }) {
  const testo2 = causa?.[linguaCorrenteDiT()];
  return typeof testo2 === "string" ? testo2.trim() : "";
}
function spiegaLeSpente(qui) {
  if (qui.firmaInCorso || !qui.dati) return;
  qui.chiudi();
  qui.esitoFirma = t("evoluzione.settings.signatureOff");
  riempiLaFirma(qui);
  if (qui.nodoFirma?.isConnected) focus(qui.nodoFirma);
}
async function scegliLaFirma(qui, scelta) {
  if (qui.firmaInCorso || !qui.dati?.accesa) return spiegaLeSpente(qui);
  const prima = qui.firma?.stato;
  qui.firmaInCorso = true;
  qui.esitoFirma = null;
  qui.chiudi();
  riempiLaFirma(qui);
  try {
    qui.firma = verificaFirma(await qui.apiPost(urlFirma, { scelta, conferma: true }));
    if (prima === "tpm-errore" && qui.firma.stato === prima) qui.esitoFirma = t("evoluzione.settings.signatureSame");
  } catch {
    qui.esitoFirma = t("evoluzione.settings.signatureFailed");
    try {
      qui.firma = verificaFirma(await qui.apiGet(urlFirma));
    } catch {
    }
  } finally {
    qui.firmaInCorso = false;
  }
  if (!qui.dati || !qui.nodoFirma?.isConnected) return;
  riempiLaFirma(qui);
  focus(qui.nodoFirma.querySelector("button") ?? qui.nodoFirma);
}
var motiviSospetti = ["chiave-tpm-rifiutata", "tpm-visto"];
function confermaLaFirma(qui, b, scelta) {
  const [domanda, spiega, si] = {
    software: () => [t("evoluzione.settings.signatureSoftwareAsk"), t("evoluzione.settings.signatureSoftwareHint"), t("evoluzione.settings.signatureUseSoftware")],
    crea: () => [t("evoluzione.settings.signatureCreateAsk"), t("evoluzione.settings.signatureCreateHint"), t("evoluzione.settings.signatureCreate")],
    riprova: () => [t("evoluzione.settings.signatureRetryAsk"), t("evoluzione.settings.signatureRetryHint"), t("evoluzione.settings.signatureRetry")]
  }[scelta]();
  const sospetta = scelta === "software" && motiviSospetti.includes(qui.firma?.motivo);
  const causa = scelta === "software" ? causaDellaFirma(qui.firma) : "";
  const conferma = bottone(sospetta ? "tb" : "tb pri", () => scegliLaFirma(qui, scelta), si);
  conferma.dataset.azione = "firma-conferma";
  const controlla = sospetta && bottone("tb pri", () => scegliLaFirma(qui, "controlla"), t("evoluzione.settings.signatureCheck"));
  qui.mostra(domanda, b, ...causa ? [p(causa)] : [], p(spiega), div6("azioni sopra", bottone("tb", qui.chiudi, t("chat.common.cancel")), conferma, ...controlla ? [controlla] : []));
  if (controlla) focus(controlla);
}
function riempiLaFirma(qui) {
  const nodo2 = qui.nodoFirma;
  if (!nodo2 || !qui.firma) return;
  const { stato, scelte, firmaMancata } = qui.firma;
  const { segno, titolo, frase } = parlaDellaFirma(qui.firma);
  const n = div6("", h4(t("evoluzione.settings.signature")), p(t("evoluzione.settings.signatureHint")));
  if (titolo) {
    const causa = causaDellaFirma(qui.firma);
    const nota3 = div6("avviso" + (segno ? " " + segno : ""), iconaCreazione("alert"), div6("", el7("b", "", titolo), ...causa ? [el7("span", "", causa + " ")] : [], el7("span", "", frase)));
    nota3.setAttribute("role", segno ? "alert" : "status");
    n.append(nota3);
  } else n.append(p(frase));
  if (qui.esitoFirma) {
    const esito2 = div6("errore", qui.esitoFirma);
    esito2.setAttribute("role", "alert");
    n.append(esito2);
  }
  const tasto2 = (azione, scelta, testo2) => {
    const b = bottone("tb sm", () => {
      if (!qui.dati?.accesa) return;
      return scelta === "controlla" ? scegliLaFirma(qui, scelta) : confermaLaFirma(qui, b, scelta);
    }, testo2);
    b.dataset.azione = azione;
    b.disabled = !!qui.firmaInCorso;
    return b;
  };
  const tasti = [], col = gestoColChip(qui.firma);
  if (col) tasti.push(tasto2(col === "crea" ? "firma-crea" : "firma-controlla", col, qui.firmaInCorso ? t("evoluzione.settings.signatureChecking") : col === "crea" ? t("evoluzione.settings.signatureCreate") : stato === "non-scelto" || firmaMancata ? t("evoluzione.settings.signatureCheck") : t("evoluzione.settings.signatureRetry")));
  if (scelte.includes("software")) tasti.push(tasto2("firma-software", "software", t("evoluzione.settings.signatureUseSoftware")));
  if (tasti.length) n.append(div6("azioni sopra", ...tasti));
  nodo2.dataset.firma = stato;
  nodo2.tabIndex = -1;
  nodo2.replaceChildren(div6("imp-riga", n));
}
async function leggiLaFirma(qui) {
  if (qui.dati?.schema === ACCENSIONE || qui.remoto()) return;
  const mia = qui.generazione;
  try {
    const firma = verificaFirma(await qui.apiGet(urlFirma));
    if (mia !== qui.generazione || qui.firmaInCorso) return;
    qui.firma = firma;
    riempiLaFirma(qui);
  } catch {
  }
}
function firmaDelleImpostazioni(qui) {
  qui.nodoFirma = div6("");
  if (qui.remoto()) {
    qui.nodoFirma.dataset.firma = "pc";
    qui.nodoFirma.append(div6("imp-riga", div6(
      "",
      h4(t("evoluzione.settings.signature")),
      p(t("evoluzione.settings.signatureHint")),
      el7("p", "pc-only", t("evoluzione.settings.pcSignature"))
    )));
  } else riempiLaFirma(qui);
  return qui.nodoFirma;
}
function disegnaPannelloDelleImpostazioni(qui, ripresi = false) {
  const breve = qui.mobile();
  const master = t("evoluzione.settings.master");
  const testo2 = div6("", h4(master));
  if (qui.dati.accesa) testo2.append(p(breve ? t("evoluzione.settings.masterMobile") : t("evoluzione.settings.masterHint")));
  else {
    const conteggio = breve ? t("evoluzione.settings.countMobile", { numero: qui.dati.fermate }) : tn("evoluzione.settings.countOne", "evoluzione.settings.countMany", qui.dati.fermate);
    testo2.append(p(el7("b", "chiaro", t("evoluzione.settings.stopped")), " " + conteggio + " " + (breve ? t("evoluzione.settings.restoreMobile") : t("evoluzione.settings.restoreHint"))));
    if (qui.remoto()) testo2.append(el7("p", "pc-only", t("evoluzione.settings.reactivate")));
  }
  const principale = interruttore("ev", master, qui.dati.accesa, (b) => {
    if (!qui.dati.accesa && qui.remoto()) return qui.soloPC(b, t("evoluzione.settings.pcMaster"));
    void qui.salva(url, { revisione: qui.dati.revisione, modifiche: { accesa: !qui.dati.accesa } }, "[data-sw=ev]");
  });
  const proposte = t("evoluzione.settings.proposals");
  const prop = interruttore("prop", proposte, qui.dati.accesa && qui.dati.proposteEffettive, (b) => {
    if (!qui.dati.accesa) return;
    if (!qui.dati.proposte && qui.remoto()) return qui.soloPC(b, t("evoluzione.settings.pcProposals"));
    void qui.salva(url, { revisione: qui.dati.revisione, modifiche: { proposte: !qui.dati.proposte } }, "[data-sw=prop]");
  });
  const campi = el7(
    "fieldset",
    "",
    div6("imp-riga", div6("", h4(proposte), p(t("evoluzione.settings.proposalsHint"))), prop),
    qui.disco(ripresi),
    firmaDelleImpostazioni(qui),
    div6("imp-riga", div6("", h4(t("evoluzione.settings.phone")), p(breve ? t("evoluzione.settings.phoneMobile") : t("evoluzione.settings.phoneHint")))),
    div6("eyebrow", t("evoluzione.settings.preferences")),
    qui.preferenze()
  );
  campi.disabled = !qui.dati.accesa;
  qui.pannello.replaceChildren(div6("imp-riga", testo2, principale), campi);
}
function disegnaPannelloDaSpenta(qui) {
  const { accesa, avviso: avviso2 } = qui.dati;
  const master = t("evoluzione.settings.master");
  const testo2 = div6("", h4(master), p(accesa ? t("evoluzione.settings.onNextStart") : t("evoluzione.settings.offSinceStart")));
  const principale = interruttore("ev", master, accesa, () => {
    void qui.salva(url, { revisione: qui.dati.revisione, modifiche: { accesa: !qui.dati.accesa } }, "[data-sw=ev]");
  });
  principale.disabled = avviso2 === "illeggibile";
  const nodi = [div6("imp-riga", testo2, principale)];
  if (avviso2) {
    const n = div6("errore", avviso2 === "illeggibile" ? t("evoluzione.settings.choiceUnreadable") : t("evoluzione.settings.choiceInterrupted"));
    n.setAttribute("role", "alert");
    nodi.unshift(n);
  }
  qui.pannello.replaceChildren(...nodi);
}
function creaImpostazioniCreazioni({
  contenitore,
  apiGet,
  apiPost,
  soloPc = () => false,
  scegliSezione,
  aggiornate,
  apriCassetto
}) {
  const qui = {
    get dati() {
      return dati;
    },
    set dati(v) {
      dati = v;
    },
    get occupato() {
      return occupato;
    },
    set occupato(v) {
      occupato = v;
    },
    get remoto() {
      return remoto;
    },
    get quota() {
      return quota;
    },
    get foglio() {
      return foglio2;
    },
    set foglio(v) {
      foglio2 = v;
    },
    get chiudi() {
      return chiudi;
    },
    get cambiaLimite() {
      return cambiaLimite;
    },
    get uso() {
      return uso2;
    },
    get passaPC() {
      return passaPC;
    },
    get mostra() {
      return mostra;
    },
    get mobile() {
      return mobile;
    },
    get soloPC() {
      return soloPC;
    },
    get salvaPreferenza() {
      return salvaPreferenza;
    },
    get salva() {
      return salva;
    },
    get disco() {
      return disco;
    },
    get preferenze() {
      return preferenze;
    },
    get pannello() {
      return pannello;
    },
    set pannello(v) {
      pannello = v;
    },
    get generazione() {
      return generazione;
    },
    apiGet,
    apiPost,
    firma: null,
    nodoFirma: null,
    esitoFirma: null,
    firmaInCorso: false
  };
  const schermo = globalThis.matchMedia?.("(max-width:740px)");
  const mobile = () => !!schermo?.matches;
  let dati, radice, pannello, foglio2, ritorno, generazione = 0, occupato = false;
  const remoto = () => soloPc() || dati?.finestraPC === false;
  const uso2 = () => t("evoluzione.settings.usage", { usato: spazio(dati.disco.byte), limite: spazio(dati.disco.tetto) });
  function chiudi() {
    if (!foglio2) return;
    foglio2.close?.();
    foglio2.remove();
    foglio2 = null;
    if (ritorno?.isConnected) focus(ritorno);
    ritorno = null;
  }
  function mostra(titolo, b, ...figli) {
    if (!foglio2) {
      ritorno = b;
      foglio2 = el7("dialog", "foglio");
      foglio2.setAttribute("role", "dialog");
      foglio2.setAttribute("aria-modal", "true");
      foglio2.addEventListener("cancel", (e) => {
        e.preventDefault();
        chiudi();
      });
      foglio2.addEventListener("click", (e) => {
        if (e.target !== foglio2) return;
        const r = foglio2.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) chiudi();
      });
      radice.append(foglio2);
    }
    const x = bottone("tb gh ico", chiudi, iconaCreazione("x"));
    label(x, t("chat.common.close"));
    x.dataset.azione = "chiudi";
    label(foglio2, titolo);
    foglio2.replaceChildren(div6("bp", el7("h2", "", titolo), x), div6("corpo", ...figli));
    if (!foglio2.open) foglio2.showModal?.();
  }
  function passaPC(nota3) {
    const b = el7("button", "tb sopra", iconaCreazione("pc"), t("evoluzione.settings.goPc"));
    b.type = "button";
    b.disabled = true;
    b.dataset.azione = "passa-pc";
    nota3.id = "evo-motivo-pc";
    nota3.classList.add("evo-motivo-pc");
    b.setAttribute("aria-describedby", nota3.id);
    b.title = t("evoluzione.settings.manualPc");
    return b;
  }
  function soloPC(b, frase) {
    const nota3 = el7("p", "sotto", t("evoluzione.settings.manualPc"));
    const passa = passaPC(nota3);
    passa.className = "tb pri";
    mostra(
      t("evoluzione.settings.pc"),
      b,
      p(frase),
      nota3,
      div6("azioni sopra", bottone("tb", chiudi, t("chat.common.close")), passa)
    );
  }
  function quota(...a) {
    return quotaDelleImpostazioni(qui, ...a);
  }
  function disco(...a) {
    return discoDelleImpostazioni(qui, ...a);
  }
  function preferenze(...a) {
    return preferenzeDelleImpostazioni(qui, ...a);
  }
  function disegnaPannello(...a) {
    return dati.schema === ACCENSIONE ? disegnaPannelloDaSpenta(qui) : disegnaPannelloDelleImpostazioni(qui, ...a);
  }
  function disegna() {
    chiudi();
    const scroll = radice?.querySelector(".corpo")?.scrollTop ?? 0;
    const titolo = el7("h2", "", t("modello.settings.settings"));
    const testa = div6("bp");
    if (mobile()) {
      const menu = bottone("tb gh ico", () => apriCassetto?.(), iconaCreazione("menu"));
      label(menu, t("evoluzione.manage.menu"));
      menu.disabled = !apriCassetto;
      testa.append(menu, titolo, iconaCreazione("gear"));
    } else testa.append(iconaCreazione("gear"), titolo);
    pannello = div6("");
    pannello.id = "setting-evo-pannello";
    pannello.dataset.evoPannello = "";
    if (!mobile()) {
      pannello.setAttribute("role", "tabpanel");
      pannello.setAttribute("aria-labelledby", "setting-evo-tab-creazioni");
    }
    const barra = barraSezioni(mobile(), (id) => {
      if (id === "creazioni") return focus(pannello.querySelector("[data-sw=ev]"));
      if (sezioni.some(([s]) => s === id)) scegliSezione?.(id);
    }, dati.preferenze ?? []);
    disegnaPannello();
    const corpo = mobile() ? div6("corpo", barra, pannello) : div6("corpo", div6("imp", barra, pannello));
    radice = div6("evo-impostazioni", div6("evo-impostazioni-pagina", testa, corpo));
    contenitore.replaceChildren(radice);
    corpo.scrollTop = scroll;
  }
  function errore(n, frase) {
    const messaggio = div6("errore", frase, " ", bottone("tb sm", () => aggiornaImpostazioni(), t("evoluzione.manage.retry")));
    messaggio.setAttribute("role", "alert");
    n.append(messaggio);
  }
  async function salva(percorso2, corpo, selettore) {
    if (occupato || !radice?.isConnected) return;
    const mia = generazione;
    const prima = dati.disco;
    occupato = true;
    pannello.setAttribute("aria-busy", "true");
    try {
      const risposta = await apiPost(percorso2, corpo);
      if (mia !== generazione) return;
      dati = verifica(percorso2.endsWith("/preferenze") ? { ...dati, preferenze: risposta.preferenze } : risposta);
      if (dati.schema === ACCENSIONE) {
        disegnaPannello();
        return focus(pannello.querySelector(selettore));
      }
      const ripresi = prima.byte >= prima.tetto && dati.disco.byte < dati.disco.tetto;
      disegnaPannello(ripresi);
      focus(pannello.querySelector(selettore));
      if (corpo.limiteGB) [...pannello.querySelectorAll(".avviso")].find((n) => !qui.nodoFirma?.contains(n))?.scrollIntoView?.({ block: "nearest" });
      await aggiornate?.(dati);
    } catch {
      if (mia === generazione) {
        disegnaPannello();
        errore(pannello, t("evoluzione.settings.saveFailed"));
        focus(pannello.querySelector(".errore button"));
      }
    } finally {
      if (mia === generazione) {
        occupato = false;
        pannello.removeAttribute("aria-busy");
      }
    }
  }
  function cambiaLimite(limiteGB) {
    if (!dati?.accesa || remoto() || !limiti.includes(limiteGB)) return;
    return salva(API4 + "/gestione/limite", { revisione: dati.revisione, limiteGB }, "[data-azione=limite]");
  }
  function salvaPreferenza(c, modifiche) {
    if (!dati?.accesa || !dati.preferenze.includes(c)) return;
    const { id, versione, impronta, revisione } = c;
    const selettore = modifiche.aggiornaOgni ? "[data-frequenza]" : "[data-sw=home]";
    return salva(
      API4 + "/" + id + "/gestione/preferenze",
      { versione, impronta, revisione, modifiche },
      selettore + '[data-preferenza="' + id + '"]'
    );
  }
  function ridimensiona() {
    if (dati) disegna();
  }
  async function aggiornaImpostazioni() {
    const mia = ++generazione;
    chiudi();
    occupato = true;
    try {
      const risposta = await apiGet(url);
      if (mia !== generazione) return;
      dati = verifica(risposta);
      qui.esitoFirma = null;
      disegna();
      void leggiLaFirma(qui);
      schermo?.addEventListener?.("change", ridimensiona);
    } catch {
      if (mia !== generazione) return;
      dati = null;
      radice = div6("evo-impostazioni");
      errore(radice, t("evoluzione.settings.loadFailed"));
      contenitore.replaceChildren(radice);
    } finally {
      if (mia === generazione) occupato = false;
    }
  }
  function smontaImpostazioni() {
    ++generazione;
    chiudi();
    schermo?.removeEventListener?.("change", ridimensiona);
    radice?.remove();
    dati = radice = pannello = null;
  }
  return { aggiornaImpostazioni, smontaImpostazioni };
}

// src/legacy/evoluzione-nel-monolite.js
function creaEvoluzioneUiDelMonolite(k) {
  const {
    apiGet,
    apiPost,
    nellaChat,
    chiudiCassettoBarra,
    apriCassettoBarra,
    API: API5,
    state,
    views,
    setView,
    createNewSession,
    setSettingsSection,
    $,
    composerInput,
    toast,
    mostraToast,
    apriMenuAzioni,
    apriSessioneDaRiga
  } = k;
  return creaEvoluzioneUi({
    apiGet,
    apiPost,
    nellaChat,
    chiudiCassetto: chiudiCassettoBarra,
    apriEventi: (percorso2) => new EventSource(API5(percorso2)),
    sessioneInfo: () => k.allegati().length || state.realSession.approvazioniPendenti?.size ? null : k.elenco().find((r) => r.sessionId === state.realSession.id),
    views,
    setView,
    apriCassetto: apriCassettoBarra,
    nuovaCreazione: createNewSession,
    apriImpostazioni: () => {
      chiudiCassettoBarra();
      setView("settings");
      setSettingsSection("creazioni");
    },
    richiestaViva: (id, richiesta, scheda) => state.realSession.id === id && state.realSession.approvazioniPendenti.get(richiesta) === scheda && !state.realSession.inRigiocata,
    vaiAlMessaggio: ({ sessionId, messageId }) => {
      if (state.realSession.id !== sessionId) return false;
      const messaggio = [...$("#conversation").querySelectorAll(".talos-message--user")].find((n) => n.dataset.giro === messageId && n.dataset.giroDi === sessionId);
      if (!messaggio) return false;
      setView("chat");
      messaggio.scrollIntoView({ block: "center" });
      messaggio.tabIndex = -1;
      messaggio.focus({ preventScroll: true });
      return true;
    },
    preparaRichiesta: (testo2) => {
      composerInput.value = [composerInput.value, testo2].filter(Boolean).join("\n");
      composerInput.dispatchEvent(new Event("input", { bubbles: true }));
      composerInput.focus();
    },
    storage: { getItem: (chiave) => window.sessionStorage.getItem(chiave), setItem: (chiave, v) => window.sessionStorage.setItem(chiave, v) },
    toast,
    chiudiToast: mostraToast.chiudi,
    apriMenuAzioni,
    sessione: () => state.view === "chat" ? state.realSession.id : null,
    apriChat: (id) => {
      apriSessioneDaRiga(id);
      return !state.realSession.inRigiocata;
    }
  });
}
function sincronizzaEvoluzioneDaElenco(risposta, k) {
  const { $, apiGet, apiPost, setSettingsSection, apriCassettoBarra, state, SETTINGS_SECTION_STORAGE_KEY } = k;
  if (risposta.evoluzione === true) {
    const ui = k.evoluzioneUi();
    const sospese = risposta.creazioniSospese === true;
    if (ui.sospese() !== sospese || !sospese && ui.attiva() !== true) void ui.avvia(true, !sospese);
    const screen = $("#schermoImpostazioni");
    if (screen && !screen.dataset.creazioniDisponibili) {
      registraSezioneCreazioni(screen, {
        icona: () => iconaCreazione("segno"),
        parole: () => [t("evoluzione.settings.proposals"), t("evoluzione.settings.storage"), t("evoluzione.settings.changeLimit")],
        crea: (contenitore) => creaImpostazioniCreazioni({
          contenitore,
          apiGet,
          apiPost,
          soloPc: () => !ui.sospese() && ui.soloPc(),
          scegliSezione: setSettingsSection,
          apriCassetto: apriCassettoBarra,
          aggiornate: (dati) => {
            if (ui === k.viva()) return ui.avvia(true, dati.accesa === true);
          }
        })
      });
      try {
        if (window.localStorage.getItem(SETTINGS_SECTION_STORAGE_KEY) === "creazioni") setSettingsSection("creazioni", { persist: false });
      } catch {
      }
    }
  } else if (k.viva()) {
    registraSezioneCreazioni($("#schermoImpostazioni"), null);
    if (state.settingsSection === "creazioni") setSettingsSection("appearance", { persist: false });
    k.viva().avvia(false);
    k.spegni();
  }
}
export {
  creaEvoluzioneUiDelMonolite,
  sincronizzaEvoluzioneDaElenco,
  sintesiSessione
};
