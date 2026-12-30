// src/avvio-velo.js
var VOCI_PRONTE = Object.freeze(["schermata", "pagina"]);
var RIPIEGO_MS = 1500;
var MASSIMO_MS = 4e3;
var USCITA_MS = 140;
function vitaDelVelo({ finestra, documento, allUscita = () => {
} }) {
  const velo = documento.getElementById("talosAvvio");
  if (!velo) return null;
  const arrivate = /* @__PURE__ */ new Set();
  let tolto = false;
  let uscitaDecisa = false;
  function via() {
    if (tolto) return;
    tolto = true;
    uscitaDecisa = arrivate.has("schermata");
    velo.setAttribute("data-uscita", "si");
    try {
      allUscita(arrivate.has("schermata"));
    } finally {
      finestra.setTimeout(() => velo.remove(), USCITA_MS);
    }
  }
  function pronta(voce) {
    if (!VOCI_PRONTE.includes(voce)) return;
    arrivate.add(voce);
    if (arrivate.size === VOCI_PRONTE.length) via();
    if (tolto && voce === "schermata" && !uscitaDecisa) {
      uscitaDecisa = true;
      allUscita(true);
    }
  }
  const ripiego = () => finestra.setTimeout(via, RIPIEGO_MS);
  if (documento.readyState === "complete") ripiego();
  else finestra.addEventListener("load", ripiego, { once: true });
  finestra.setTimeout(via, MASSIMO_MS);
  return pronta;
}
function creaTastiDiAvvio({ finestra, documento }) {
  let testo = "";
  let inviato = false;
  let consegnato = false;
  let dopo = "";
  const file = [];
  const modificabile = (n) => Boolean(n && (n.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/u.test(n.tagName ?? "")));
  const aggiungi = (t) => {
    if (inviato) dopo += t;
    else testo += t;
  };
  function tasto(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || modificabile(e.target) || sospesa && e.target !== documento.body) return;
    const scritto = inviato ? dopo : testo;
    if (e.key === "Enter") {
      if (!inviato && !e.shiftKey) {
        if (testo.trim() && !e.repeat) inviato = true;
        else return;
      } else if (scritto || !inviato) aggiungi("\n");
    } else if (e.key === "Backspace") {
      const corto = [...scritto].slice(0, -1).join("");
      if (inviato) dopo = corto;
      else testo = corto;
    } else if (e.key.length === 1 && (scritto || e.key !== " ")) aggiungi(e.key);
    else return;
    e.preventDefault();
  }
  function incolla(e) {
    if (modificabile(e.target)) return;
    const incollati = [...e.clipboardData?.files ?? []];
    const t = incollati.length ? "" : e.clipboardData?.getData("text/plain") ?? "";
    file.push(...incollati);
    aggiungi(t);
    if (t || incollati.length) e.preventDefault();
  }
  let cliccato = false;
  let sospesa = false;
  const premuto = (e) => {
    if (e.target?.closest?.("#talosAvvio")) return;
    cliccato = true;
    if (sospesa) finestra.setTimeout(() => consegna(), 0);
  };
  documento.addEventListener("pointerdown", premuto, { capture: true });
  documento.addEventListener("keydown", tasto, { capture: true });
  documento.addEventListener("paste", incolla, { capture: true });
  function consegna(decisa = true) {
    if (consegnato) return;
    if (!decisa && !cliccato) {
      sospesa = true;
      return;
    }
    consegnato = true;
    documento.removeEventListener("pointerdown", premuto, { capture: true });
    documento.removeEventListener("keydown", tasto, { capture: true });
    documento.removeEventListener("paste", incolla, { capture: true });
    const campo = documento.getElementById("composerInput");
    if (!campo) return;
    const scrivi = (valore) => {
      campo.value = valore;
      campo.dispatchEvent(new finestra.Event("input", { bubbles: true }));
    };
    const siVede = () => campo.getClientRects().length > 0 && !campo.disabled && !campo.readOnly;
    let visibile = siVede();
    const gia = campo.value;
    const dialogo = [...documento.querySelectorAll('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]')].some((n) => n.getClientRects().length > 0);
    const libero = !cliccato && !dialogo && (!documento.activeElement || documento.activeElement === documento.body);
    const manda = inviato && visibile && libero && !gia.trim() && !file.length;
    const resto = manda ? "" : dopo && `
${dopo}`;
    const prima = testo.startsWith(gia) ? "" : /\s$/u.test(gia) ? gia : `${gia}
`;
    if (testo.trim()) scrivi(prima + testo + resto);
    if ((testo || file.length) && !visibile && libero) {
      documento.querySelector('#schermoHome [data-home-action="home.conversation"]')?.click();
      visibile = siVede();
    }
    if (visibile && libero && !finestra.__talosHarnessHost && finestra.matchMedia?.("(pointer: fine)").matches) {
      campo.focus({ preventScroll: true });
      campo.setSelectionRange?.(campo.value.length, campo.value.length);
    }
    if (file.length) {
      const dati = new finestra.DataTransfer();
      for (const f of file) dati.items.add(f);
      campo.dispatchEvent(new finestra.ClipboardEvent("paste", { clipboardData: dati, bubbles: true, cancelable: true }));
    }
    if (!manda) return;
    campo.form?.requestSubmit();
    const posa = (giri) => {
      if (campo.value === testo && giri > 0) finestra.setTimeout(() => posa(giri - 1), 50);
      else scrivi(campo.value === testo ? `${testo}
${dopo}` : dopo + campo.value);
    };
    if (dopo) posa(60);
  }
  return consegna;
}
function pezziDaChiedereSubito({ salvate = null, lingueBrowser = [] } = {}) {
  let scelta;
  try {
    const archivio = JSON.parse(salvate ?? "null");
    scelta = archivio?.appearance?.uiLanguage ?? archivio?.uiLanguage;
  } catch {
    scelta = void 0;
  }
  if (!["it", "en"].includes(scelta)) scelta = lingueBrowser.map((l) => String(l || "").slice(0, 2).toLowerCase()).find((l) => l === "it" || l === "en");
  return [...scelta === "it" ? ["/lingua-it.js"] : [], "/desktop-scenes.js"];
}
function chiediSubito({ finestra, documento }) {
  let salvate = null;
  try {
    salvate = finestra.localStorage.getItem("talos.harness.desktop.settings.v1");
  } catch {
    salvate = null;
  }
  for (const href of pezziDaChiedereSubito({ salvate, lingueBrowser: finestra.navigator?.languages ?? [] })) {
    const nodo = documento.createElement("link");
    nodo.rel = "modulepreload";
    nodo.href = href;
    documento.head.append(nodo);
  }
}

// src/services/letture-avvio.js
var INDIRIZZO_SESSIONI = "/api/v1/sessions";
var CHIAVE = "__talosLettureAvvio";
function anticipaSessioni(finestra) {
  if (finestra[CHIAVE] || finestra.__talosHarnessHost || finestra.__talosHarnessApiBase || typeof finestra.fetch !== "function") return;
  const risposta = finestra.fetch(INDIRIZZO_SESSIONI, { cache: "no-store", headers: { Accept: "application/json" } }).then((r) => r.ok ? r : null, () => null);
  finestra[CHIAVE] = { risposta };
}

// src/avvio.js
(function ponteDelTema() {
  var TEMI = ["forge", "paper", "terminal", "aurora", "glacier", "ember", "atlas", "noir", "signal", "violet", "claudius", "basicus", "telemetry", "calm"];
  var VERSIONE_SCELTA = 2;
  var modo = "system";
  var tema = "forge";
  try {
    var grezzo = window.localStorage.getItem("talos.harness.desktop.settings.v1");
    if (grezzo) {
      var salvato = JSON.parse(grezzo);
      var aspetto = salvato && salvato.appearance || {};
      modo = aspetto.colorMode || "system";
      if (aspetto.themePresetVersione === VERSIONE_SCELTA && TEMI.indexOf(aspetto.themePreset) !== -1) tema = aspetto.themePreset;
    }
  } catch (errore) {
    modo = "system";
    tema = "forge";
  }
  var chiaro = modo === "light" || modo !== "dark" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches;
  var radice = document.documentElement;
  if (chiaro) radice.setAttribute("data-theme", "light");
  radice.setAttribute("data-talos-theme", tema);
  radice.style.setProperty("color-scheme", chiaro ? "light" : "dark");
})();
function accendiAvvio() {
  if (window.__talosAvvioPronta || !document.getElementById("talosAvvio")) return;
  var consegna = creaTastiDiAvvio({ finestra: window, documento: document });
  window.__talosAvvioPronta = vitaDelVelo({ finestra: window, documento: document, allUscita: consegna });
}
if (window.location.pathname === "/") {
  chiediSubito({ finestra: window, documento: document });
  anticipaSessioni(window);
}
var attesaVelo = new MutationObserver(function() {
  accendiAvvio();
  if (window.__talosAvvioPronta) attesaVelo.disconnect();
});
attesaVelo.observe(document, { childList: true, subtree: true });
document.addEventListener("DOMContentLoaded", function() {
  attesaVelo.disconnect();
  accendiAvvio();
}, { once: true });
