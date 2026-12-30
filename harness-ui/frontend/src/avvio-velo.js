/*
 * 0.2.10, fast start: the life of the splash and the keys typed under it. Bundled into `avvio.js`, which blocks in the `<head>`:
 *   it must stay tiny and import nothing heavy.
 *
 * The logo is whole from the first frame (owner 20/12/2026) and the splash leaves when the APP says it is drawn, not after a fixed
 *   time: the old 650 ms floor alone kept a page that was ready at ~0.4 s covered until ~1.2 s. Two voices are needed, because `load` fires
 *   before the app has drawn (a module with top-level await does not hold it) and would show the bare skeleton:
 *     · `schermata`: the monolith has drawn Home or reopened the last conversation;
 *     · `pagina`: `main.js` has finished mounting, so what is uncovered is the final look.
 *   `load` + RIPIEGO and MASSIMO are the ways out that do not depend on the app (broken script, hanging network).
 */
export const VOCI_PRONTE = Object.freeze(['schermata', 'pagina']);
export const RIPIEGO_MS = 1500;
export const MASSIMO_MS = 4000;
export const USCITA_MS = 140; // the CSS fade is 120 ms (`index.template.html`)

export function vitaDelVelo({ finestra, documento, allUscita = () => {} }) {
  const velo = documento.getElementById('talosAvvio');
  if (!velo) return null;
  const arrivate = new Set();
  let tolto = false; let uscitaDecisa = false;
  function via() {
    if (tolto) return;
    tolto = true; uscitaDecisa = arrivate.has('schermata');
    velo.setAttribute('data-uscita', 'si'); // `pointer-events:none` from this moment: the app below is already usable
    try { allUscita(arrivate.has('schermata')); } finally { finestra.setTimeout(() => velo.remove(), USCITA_MS); }
  }
  function pronta(voce) {
    if (!VOCI_PRONTE.includes(voce)) return;
    arrivate.add(voce);
    if (arrivate.size === VOCI_PRONTE.length) via();
    if (tolto && voce === 'schermata' && !uscitaDecisa) { uscitaDecisa = true; allUscita(true); }
  }
  const ripiego = () => finestra.setTimeout(via, RIPIEGO_MS);
  if (documento.readyState === 'complete') ripiego(); else finestra.addEventListener('load', ripiego, { once: true });
  finestra.setTimeout(via, MASSIMO_MS);
  return pronta;
}

/** Keys typed while the splash covers the page: they land in the composer, and an early Enter sends them ONCE. */
export function creaTastiDiAvvio({ finestra, documento }) {
  let testo = ''; let inviato = false; let consegnato = false;
  let dopo = ''; // typed after the Enter: the next message, kept in the field and never sent by itself
  const file = [];
  const modificabile = (n) => Boolean(n && (n.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/u.test(n.tagName ?? '')));
  const aggiungi = (t) => { if (inviato) dopo += t; else testo += t; };
  function tasto(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || modificabile(e.target) || (sospesa && e.target !== documento.body)) return;
    const scritto = inviato ? dopo : testo;
    if (e.key === 'Enter') {
      if (!inviato && !e.shiftKey) { if (testo.trim() && !e.repeat) inviato = true; else return; }
      else if (scritto || !inviato) aggiungi('\n'); // a second Enter right after the first one is nothing: nothing doubles
    } else if (e.key === 'Backspace') { const corto = [...scritto].slice(0, -1).join(''); if (inviato) dopo = corto; else testo = corto; }
    else if (e.key.length === 1 && (scritto || e.key !== ' ')) aggiungi(e.key);
    else return;
    e.preventDefault();
  }
  function incolla(e) {
    if (modificabile(e.target)) return;
    const incollati = [...(e.clipboardData?.files ?? [])]; const t = incollati.length ? '' : e.clipboardData?.getData('text/plain') ?? '';
    file.push(...incollati); aggiungi(t);
    if (t || incollati.length) e.preventDefault();
  }
  let cliccato = false; // a press on the page itself (not on the splash): the person is already somewhere else
  let sospesa = false; // the splash has gone but the app has not decided yet between Home and the last conversation: the words wait for it
  const premuto = (e) => { if (e.target?.closest?.('#talosAvvio')) return; cliccato = true; if (sospesa) finestra.setTimeout(() => consegna(), 0); };
  documento.addEventListener('pointerdown', premuto, { capture: true });
  documento.addEventListener('keydown', tasto, { capture: true }); documento.addEventListener('paste', incolla, { capture: true });
  /** Once: the composer takes the text. Home has no field of its own: the writing screen opens, so the words are in sight, and they are never sent. */
  function consegna(decisa = true) {
    if (consegnato) return;
    if (!decisa && !cliccato) { sospesa = true; return; }
    consegnato = true;
    documento.removeEventListener('pointerdown', premuto, { capture: true });
    documento.removeEventListener('keydown', tasto, { capture: true }); documento.removeEventListener('paste', incolla, { capture: true });
    const campo = documento.getElementById('composerInput');
    if (!campo) return;
    const scrivi = (valore) => { campo.value = valore; campo.dispatchEvent(new finestra.Event('input', { bubbles: true })); };
    const siVede = () => campo.getClientRects().length > 0 && !campo.disabled && !campo.readOnly;
    let visibile = siVede();
    const gia = campo.value;
    const dialogo = [...documento.querySelectorAll('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]')].some((n) => n.getClientRects().length > 0);
    const libero = !cliccato && !dialogo && (!documento.activeElement || documento.activeElement === documento.body);
    /* An early Enter sends only what the person can still mean: the field free, no kept draft going along, no file still being attached. */
    const manda = inviato && visibile && libero && !gia.trim() && !file.length;
    const resto = manda ? '' : dopo && `\n${dopo}`;
    /* The rule of `unisciBozza` (`app/invio-in-attesa.js`), written here because this file imports nothing: the older words first, on their own line. */
    const prima = testo.startsWith(gia) ? '' : /\s$/u.test(gia) ? gia : `${gia}\n`;
    if (testo.trim()) scrivi(prima + testo + resto);
    if ((testo || file.length) && !visibile && libero) { documento.querySelector('#schermoHome [data-home-action="home.conversation"]')?.click(); visibile = siVede(); }
    /* Never on the phone (the keyboard would jump up) and never over something the person, or the app, has already focused. */
    if (visibile && libero && !finestra.__talosHarnessHost && finestra.matchMedia?.('(pointer: fine)').matches) {
      campo.focus({ preventScroll: true }); campo.setSelectionRange?.(campo.value.length, campo.value.length);
    }
    if (file.length) { // the composer's own road for pasted files
      const dati = new finestra.DataTransfer(); for (const f of file) dati.items.add(f);
      campo.dispatchEvent(new finestra.ClipboardEvent('paste', { clipboardData: dati, bubbles: true, cancelable: true }));
    }
    if (!manda) return;
    campo.form?.requestSubmit();
    /* The next message goes in the field once the app has emptied it; if it never does, under the text still there. */
    const posa = (giri) => {
      if (campo.value === testo && giri > 0) finestra.setTimeout(() => posa(giri - 1), 50);
      else scrivi(campo.value === testo ? `${testo}\n${dopo}` : dopo + campo.value);
    };
    if (dopo) posa(60);
  }
  return consegna;
}

/** The pieces the start will surely ask for, requested NOW instead of after `app.js` has been downloaded and run. */
export function pezziDaChiedereSubito({ salvate = null, lingueBrowser = [] } = {}) {
  let scelta;
  try { const archivio = JSON.parse(salvate ?? 'null'); scelta = archivio?.appearance?.uiLanguage ?? archivio?.uiLanguage; } catch { scelta = undefined; }
  if (!['it', 'en'].includes(scelta)) scelta = lingueBrowser.map((l) => String(l || '').slice(0, 2).toLowerCase()).find((l) => l === 'it' || l === 'en');
  return [...(scelta === 'it' ? ['/lingua-it.js'] : []), '/desktop-scenes.js'];
}
export function chiediSubito({ finestra, documento }) {
  let salvate = null;
  try { salvate = finestra.localStorage.getItem('talos.harness.desktop.settings.v1'); } catch { salvate = null; }
  for (const href of pezziDaChiedereSubito({ salvate, lingueBrowser: finestra.navigator?.languages ?? [] })) {
    const nodo = documento.createElement('link'); nodo.rel = 'modulepreload'; nodo.href = href; documento.head.append(nodo);
  }
}
