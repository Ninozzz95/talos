/*
 * Riga 316, N1e lotto E5c — IL NUCLEO E IL PERMESSO TARDIVO. Sta fra il nucleo e la carta dell'ospite (`chiediApprovazioneFn`):
 *   prima di mostrare una carta guarda se la persona ha già detto sì, tardi, a questa stessa azione; se la carta viene rimandata, il modello
 *   legge `TESTO_ANCORA_APERTA` e nient'altro. SPENTO finché `permessoTardivo.acceso` non è `true`: allora l'ospite resta quello di sempre,
 *   nessuna azione si costruisce, nessun file si legge.
 *
 * ⛔ Vive DENTRO la domanda: i divieti (Piano, sola lettura, «nega», cartelle bloccate) si decidono prima e una domanda non la fanno nascere,
 *   quindi un sì tardivo non li può saltare. Quelli dopo la carta (ambiente dei comandi, file cambiato sotto, guardia del telefono) restano.
 * ⛔ L'azione porta gli argomenti veri: va all'ospite come SECONDO argomento, mai nella domanda, che si trasmette e si salva.
 */
import { createHash } from 'node:crypto';
import { lstat, stat } from 'node:fs/promises';
import { azioneDellaCarta, cambiaIlMondo, siPuoRimandareIlPermesso } from './azione-della-carta.mjs';
import { TESTO_ANCORA_APERTA } from './permesso-tardivo.mjs';

const SPENTO = Object.freeze({ ospite: (chiedi) => chiedi, conPartenza: (verifica) => verifica, parte() {}, esitoDi: () => null });

/** I sì della sessione che il cancello legge. Per nome: `consensiSessione` di una figlia è una vista, non un oggetto da copiare intero. */
const CONSENSI = Object.freeze(['cartelleFuori', 'segretiConsentiti', 'strumentiEmulatiConsentiti', 'attrezziMcpConsentiti', 'appSenzaPrimoPiano', 'reteCartella', 'rootWsl']);

function permessiDiAdesso({ livello, perAttrezzo, consensi }) {
  const copia = {};
  for (const campo of CONSENSI) {
    const valore = consensi?.[campo];
    if (valore !== undefined && valore !== null) copia[campo] = Array.isArray(valore) ? [...valore] : valore;
  }
  return { livello: livello ?? 'assente', perAttrezzo: { ...(perAttrezzo ?? {}) }, consensi: copia }; // assente è un livello: quello di «Workspace write»
}

/** Di chi è lo strumento di un server MCP, di un plugin o creato in casa: lo stesso nome può passare a un altro, o cambiare definizione. */
function origineDi(voce) {
  if (!voce) return undefined;
  const definizione = JSON.stringify(voce);
  return { server: String(voce.serverId ?? ''), plugin: String(voce.pluginId ?? ''), nome: String(voce.nomeOriginale ?? ''),
    sha256: createHash('sha256').update(definizione, 'utf8').digest('hex') };
}

/**
 * - `chiamata()`: la chiamata in corso, `{ di, id, nome, argomenti }`; `di` è l'oggetto del modello, unico anche se un fornitore riusa gli id;
 * - `contesto()`: ciò che chiede `siPuoRimandareIlPermesso`; `stato()`: cartella, modo e permessi riletti per quella chiamata;
 * - `percorsoAssoluto(percorso)`: dove scrive l'esecutore; `improntaDelFile(percorso)`: lo sha256, o `null`; `casaLinux()`: il file è in WSL;
 * - `posizione(percorso)`: `{ verificato, vero }`, dove finisce davvero; `ambiente()`: dove girano i comandi; `strumentoDiFuori(nome)`: la sua voce, o niente.
 */
export function creaPermessoNelNucleo({ permessoTardivo, chiamata, contesto, stato, percorsoAssoluto, improntaDelFile, casaLinux, posizione, ambiente, strumentoDiFuori, segnale }) {
  if (permessoTardivo?.acceso !== true) return SPENTO;
  const rimandate = new WeakSet(); // le chiamate la cui carta è rimandata, adesso o già da prima
  const partite = new WeakSet();

  /** Assente e illeggibile sono due cose: nel dubbio si torna alla carta bloccante. Solo i file normali: aprire altro può non finire mai. */
  async function impronta(percorso) {
    /* il file vero, coi collegamenti seguiti: la stessa misura del cancello, che un posto di rete lo riconosce senza aprirlo */
    const dove = await posizione(percorso);
    if (dove?.verificato !== true || typeof dove.vero !== 'string') return null;
    const reale = dove.vero;
    if (!casaLinux()) {
      try { await lstat(percorso); } catch (errore) { return errore?.code === 'ENOENT' ? { stato: 'assente', reale } : null; }
      if (!(await stat(percorso)).isFile()) return null;
    }
    const sha256 = await improntaDelFile(percorso);
    return typeof sha256 === 'string' ? { stato: 'presente', sha256, reale } : null;
  }

  /** Dove gira ciò che può toccare il mondo: Windows o WSL, distro, utente. Una lettura o un file non lo guardano. */
  async function ambienteDi(domanda, c) {
    if (c.nome === 'scrivi' || c.nome === 'file_edit' || !cambiaIlMondo(c.nome)) return undefined;
    const radice = domanda.wslRoot ? { distroDellaCarta: String(domanda.wslRoot.distro), utenteDellaCarta: String(domanda.wslRoot.utente) } : {};
    return { ...(await ambiente()), ...radice };
  }

  async function azioneDi(domanda, c) {
    /* ⛔ La carta di rete viene PRIMA di toccare la rete: leggere lì l'impronta del file manderebbe già le credenziali. Resta bloccante. */
    if (domanda?.percorsoDiRete && (c?.nome === 'scrivi' || c?.nome === 'file_edit')) return null;
    if (!c?.di || !siPuoRimandareIlPermesso(domanda, contesto()).si) return null;
    try {
      const dove = await ambienteDi(domanda, c);
      const { cartella, modalita, ...permessi } = stato(); // dopo l'attesa: i permessi di adesso
      return await azioneDellaCarta({ domanda, chiamata: { toolCallId: c.id, nome: c.nome, argomenti: c.argomenti }, cartella, modalita: modalita ?? 'normale',
        permessi: permessiDiAdesso(permessi), ambiente: dove, origine: origineDi(strumentoDiFuori(c.nome)), risolvi: () => percorsoAssoluto(domanda.percorso), impronta });
    } catch { return null; } // non si può dire quale azione è: carta di sempre
  }

  const ancoraAperta = (risposta) => ({ ...risposta, approvato: false, automatico: true, rimandata: true, motivo: TESTO_ANCORA_APERTA });

  /** L'ospite, col permesso tardivo davanti. */
  const ospite = (chiedi) => async (domanda) => {
    const c = chiamata();
    /* seconda domanda della stessa chiamata: è già ferma. I giri in tondo no: lì si chiede alla persona se continuare, non se eseguire */
    if (c?.di && rimandate.has(c.di) && domanda?.toolCallId === c.id && domanda.tipo !== 'giri-in-tondo') return ancoraAperta({});
    const azione = await azioneDi(domanda, c);
    if (!azione) return chiedi(domanda);
    if (segnale?.aborted) return false;
    const tardivo = permessoTardivo.consuma(azione, { toolCallId: c.id });
    /* ⛔ `true` da solo, per il nucleo, su queste due carte vale per tutta la sessione: un sì tardivo vale per questa chiamata e basta */
    if (tardivo?.consentito === true) return domanda.wslRoot || domanda.percorsoDiRete?.ambito === 'sessione' ? { approvato: true, soloQuestaVolta: true } : true;
    if (tardivo?.motivo === 'ancora-aperta') {
      rimandate.add(c.di);
      return ancoraAperta({ requestId: tardivo.requestId });
    }
    /* la persona aveva già detto sì, e un'altra azione l'ha superato: la carta nuova lo dice. Solo un'informazione, mai un sì */
    const risposta = await chiedi(domanda, { azioneTardiva: azione, ...(tardivo?.motivo === 'mondo-cambiato' ? { richiestoDiNuovo: true } : {}) });
    if (risposta?.rimandata !== true) return risposta;
    rimandate.add(c.di);
    return ancoraAperta(risposta);
  };

  /** Parte un'azione: i sì tardivi dati prima non valgono più per ciò che dipende dal mondo. Una volta per chiamata, mai a fine lavoro. */
  function parte(azione) {
    const c = chiamata();
    const sua = Boolean(c?.di) && (azione?.toolCallId === undefined || azione.toolCallId === c.id);
    if (!cambiaIlMondo(sua ? c.nome : azione?.tipo) || (sua && partite.has(c.di))) return;
    if (sua) partite.add(c.di);
    permessoTardivo.mondoCambia();
  }

  /** Il cancello del nucleo: se dice sì, l'azione parte. */
  const conPartenza = (verifica) => async (azione, ...altro) => {
    const permesso = await verifica(azione, ...altro);
    if (permesso?.consentito === true) parte(azione);
    return permesso;
  };

  /** Il testo per il modello di una chiamata rimandata, o `null`. Le altre chiamate dello stesso messaggio non partono: contavano su questa. */
  const esitoDi = (c) => (rimandate.has(c) ? TESTO_ANCORA_APERTA : null);

  return { ospite, conPartenza, parte, esitoDi };
}
