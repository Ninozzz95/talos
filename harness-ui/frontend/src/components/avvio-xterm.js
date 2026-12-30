/* The same local UMD scripts as the old HTML tags. Start the three downloads together.
   A failed renderer still leaves the DOM terminal usable. A failed core can be retried. */
function script(doc, nome, presente) {
  if (presente()) return Promise.resolve(true);
  return new Promise(resolve => {
    const nodo = doc.createElement('script');
    nodo.async = false;
    nodo.src = './vendor/xterm/' + nome + '.js';
    nodo.onload = () => resolve(Boolean(presente()));
    nodo.onerror = () => { nodo.remove(); resolve(false); };
    doc.head.append(nodo);
  });
}

/** The controls that open a terminal: the pill below the chat and the tab of every view. */
const PORTE = '#pillTerminale, [role="tab"][data-vaia="terminale"]';

/** One in-flight load per desktop. A new selection supersedes the pending selection.
 * A hot terminal takes the original synchronous path, including keyboard focus. */
export function creaAvvioXterm(doc, nonDisponibile) {
  const win = doc.defaultView;
  let pronto = false;
  let inVolo = null;
  let ultima;
  async function carica() {
    try {
      const [terminale, misura] = await Promise.all([
        script(doc, 'xterm', () => win.Terminal),
        script(doc, 'addon-fit', () => win.FitAddon?.FitAddon),
        script(doc, 'addon-webgl', () => win.WebglAddon?.WebglAddon),
      ]);
      pronto = terminale && misura;
    } catch { pronto = false; }
    inVolo = null;
    if (pronto) ascolti.abort();
    // Nobody has opened the terminal yet: a failed preparation stays silent and the next approach retries.
    if (!ultima) return pronto;
    const { valida, riprendi } = ultima;
    ultima = null;
    if (!valida()) return false;
    if (pronto) riprendi();
    else nonDisponibile();
    return pronto;
  }
  /* The pointer or the focus reaching a control that opens the terminal starts the download, so the click
     finds it ready. Never at startup: a chat that never goes near the terminal still loads no script. */
  const ascolti = new AbortController();
  const avvicina = ({ target }) => { if (target.closest?.(PORTE)) inVolo ??= carica(); };
  for (const evento of ['pointerover', 'focusin']) doc.addEventListener(evento, avvicina, { passive: true, signal: ascolti.signal });
  return {
    get attesa() { return inVolo; },
    disponibile(valida, riprendi) {
      if (pronto) return true;
      ultima = { valida, riprendi };
      inVolo ??= carica();
      return false;
    },
  };
}
