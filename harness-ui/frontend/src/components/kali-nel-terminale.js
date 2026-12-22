/*
 * TALOS Cyber B5-UI giro 2 (16/12/2026) — la Console Kali MONTATA nel Terminale, come nel bozzetto approvato
 * `kali-variante-B.html` («B, una colonna»): la scheda «Kali» sta nella striscia accanto alle shell e, aperta, prende il posto
 * del corpo del terminale. Spenta di serie: con le funzioni cyber spente la console dice come accenderle (stato «spenta»).
 * ⛔ Nessuna domanda al server finché la persona non apre la scheda: niente WSL all'avvio di TALOS.
 */
import { montaConsoleKali } from './console-kali.js';

/**
 * @param {Element} pane `.talos-terminal` (striscia, corpo, piede)
 * @param {{api:Function, doc?:Document, modello?:string, scarica?:Function, copia?:Function, archivio?:Storage, cambiato?:(aperta:boolean)=>void}} opzioni
 */
export function montaKaliNelTerminale(pane, { api, doc = pane.ownerDocument, modello, scarica, copia, archivio, cambiato } = {}) {
  let casa = null;
  let console_ = null;
  let aperta = false;
  const corpo = () => pane.querySelector('.talos-terminal__body');
  const piede = () => pane.querySelector('.talos-terminal__foot');
  const mostraShell = (si) => { for (const n of [corpo(), piede()]) if (n) n.hidden = !si; };

  function chiudi() {
    if (!aperta) return;
    aperta = false;
    if (casa) casa.hidden = true;
    mostraShell(true);
    cambiato?.(false);
  }
  async function apri() {
    if (!casa) {
      casa = doc.createElement('div');
      casa.className = 'talos-kali-casa';
      casa.dataset.kaliCasa = '';
      casa.id = 'pannelloKali';
      const c = corpo();
      pane.insertBefore(casa, c ? c.nextSibling : null);
      const opz = { api, doc, modello, incastonata: true, chiudi };
      if (scarica) opz.scarica = scarica;
      if (copia) opz.copia = copia;
      if (archivio !== undefined) opz.archivio = archivio;
      console_ = montaConsoleKali(casa, opz);
    }
    aperta = true;
    casa.hidden = false;
    mostraShell(false);
    cambiato?.(true, { modello: modello ?? 'Claude' });
    await console_.ricarica();
  }
  return {
    apri, chiudi,
    get aperta() { return aperta; },
    mostraRifiuti: (lista) => console_?.mostraRifiuti(lista),
    ricarica: () => console_?.ricarica(),
    /* Giro 3: «Ferma tutto» della striscia del Terminale (bozzetto B). */
    fermaTutto: () => console_?.fermaTutto(),
  };
}
