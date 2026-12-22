/*
 * ⭐ «SEGNALA UN PROBLEMA» (owner 29/10/2026, quattro risposte sul bozzetto interattivo https://claude.ai/artifact/328gdp9tLvvczoP29Yb73P).
 *   Due porte, una finestra sola:
 *   · dal menu della finestra (il menu nativo del guscio, `desktop/segnalazione.mjs`): la finestra vuota, con la diagnostica pronta;
 *   · dalla chat: il modello chiama `report_problem`, in chat arriva la carta «Bozza di segnalazione · <tipo>» (evento
 *     `talos.segnalazione-bozza`, già ripulito dal server) con «Rivedi e apri» e «Scarta»; «Rivedi e apri» apre la STESSA finestra,
 *     compilata con la bozza.
 *   «Apri su GitHub» apre il browser del sistema su `issues/new` del repo pubblico, con il modello `desktop.yml` e i campi già scritti:
 *   la persona invia col suo account. TALOS non manda niente a nessuno.
 * Come Codex (`codex-rs/tui/src/bottom_pane/feedback_view.rs:17-18`, `BASE_CLI_BUG_ISSUE_URL = …/issues/new?template=3-cli.yml`, e
 *   `:113-133`, `issue_url_for_category`: un campo del modulo precompilato nell'indirizzo). Le differenze, volute: Codex carica i log sui
 *   suoi server prima di dare l'indirizzo (`:219`, `feedback_upload_consent_params`); qui niente parte, la diagnostica è solo quella che la
 *   persona legge per intero, e si toglie con una casella. E Codex sceglie fra cinque categorie (`:144-184`); qui tre (owner).
 * ⛔ GitHub («Creating an issue from a URL query», docs.github.com, letta il 29/10/2026): `labels=` vuole il permesso di mettere etichette
 *   — chi non ce l'ha riceve 404 — quindi il tipo va nel TITOLO (`[Bug]`…); un indirizzo oltre il limite riceve 414 «URI Too Long»: il
 *   tetto è sul corpo CODIFICATO (nota (b) della CLI, 29/10), e il taglio si dice nella finestra.
 * ⛔ Pezzi esistenti, nessuna veste nuova (come `annulla-file.js`): la modale è `apriModale`, i tipi sono le pillole `talos-filtro`, i
 *   campi `talos-field`/`talos-textarea`, la casella `talos-checkbox`, i pulsanti `talos-button`.
 */
import { t, linguaCorrenteDiT } from './lingua.js';
import { apriModale } from './modale-td.js';
import { sembraChiave, sembraChiaveOPercorso, togliChiaviDalTesto } from './segnala-forme.js'; // revisione D (F3): l'avviso, mai la riscrittura
/* Riga 86, lotto N0: indirizzo, modello, tetto, etichette e accorciamento dal NUCLEO COMUNE con CLI e telefono (una forma sola). */
import * as nucleo from '../../../src/segnalazione-comune.mjs';

export const INDIRIZZO_NUOVA_SEGNALAZIONE = nucleo.INDIRIZZO_NUOVA_SEGNALAZIONE;
export const MODELLO_GITHUB = nucleo.modelloDelProdotto('desktop');
/* Il limite di GitHub non è documentato (solo il 414): ~6.000 caratteri codificati, il tetto del nucleo. */
export const TETTO_INDIRIZZO = nucleo.TETTO_INDIRIZZO;
export const TIPI = nucleo.TIPI_DI_SEGNALAZIONE;
/* Fisse e in inglese: sono per chi legge le segnalazioni sul repo, non per la persona (il tipo a schermo è nella sua lingua). */
export const ETICHETTE_DEL_TIPO = nucleo.ETICHETTE_DEL_TIPO;
const titoloCompleto = nucleo.titoloCompleto;

/**
 * L'indirizzo di GitHub per la segnalazione. `diagnostica` null ⇒ il campo non c'è (casella tolta). Il tetto vale sull'indirizzo intero
 *   CODIFICATO: prima si accorcia la descrizione (il meno possibile), e se per tenere la diagnostica bisognerebbe ridurla sotto una
 *   lunghezza utile, esce la diagnostica (`indirizzoAccorciato` del nucleo).
 * @returns {{url:string, tagliata:boolean, diagnosticaFuori:boolean}}
 */
export function indirizzoSegnalazione({ tipo, titolo, descrizione = '', diagnostica = null, tetto = TETTO_INDIRIZZO } = {}) {
  const r = nucleo.indirizzoAccorciato({ prodotto: 'desktop', title: titoloCompleto(tipo, titolo), descrizione, diagnostica, tetto });
  return { url: r.url, tagliata: r.tagliata, diagnosticaFuori: r.diagnosticaFuori };
}

/** Il ricontrollo dell'ospite (FORMA §6): si apre solo l'indirizzo del repo con un modello dell'elenco. */
export function apriSeAmmesso(url, apri) {
  if (!nucleo.indirizzoAmmesso(url)) return false;
  apri(url);
  return true;
}

/* Registro owner riga 65 (11/11 13:08 e 13:50): con una chiave «Apri su GitHub» non apre; «Togli per me», premuto dalla persona, la
   sostituisce sotto i suoi occhi. Niente cambia da solo. */
export const chiaveNeiDati = ({ titolo, descrizione, diagnostica } = {}) => [titolo, descrizione, diagnostica].some(sembraChiave);
export const togliLeChiavi = (testo) => togliChiaviDalTesto(testo, t('segnala.keyRemoved'));

/** Il testo che «Copia il testo» mette negli appunti: INTERO, senza tagli. */
export function testoDaCopiare({ tipo, titolo, descrizione = '', diagnostica = null }) {
  const parti = [titoloCompleto(tipo, titolo), String(descrizione ?? '').trim()].filter(Boolean);
  if (typeof diagnostica === 'string' && diagnostica) parti.push(`${t('segnala.diag.heading')}\n${diagnostica}`);
  return parti.join('\n\n');
}

const PERMESSI = Object.freeze({ 'Read only': 'readOnly', Research: 'research', 'On request': 'onRequest', 'Workspace write': 'workspaceWrite', 'Full access': 'fullAccess' });
const SFORZI = new Set(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
/** Il motivo del server (una parola dell'elenco) → la chiave del testo, senza trattino. */
const MOTIVI_NIPOTI = Object.freeze({ assente: 'assente', impronta: 'impronta', 'non-fissato': 'nonFissato', bloccato: 'bloccato', shell: 'shell', job: 'job', morto: 'morto', appeso: 'appeso', incerto: 'incerto', wsl: 'wsl', altro: 'altro' });
const acceso = (v) => t(v === true ? 'segnala.diag.on' : v === false ? 'segnala.diag.off' : 'segnala.diag.unknown');
const ora = (iso) => {
  const d = new Date(iso ?? '');
  return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString(linguaCorrenteDiT() === 'en' ? 'en-GB' : 'it-IT', { hour: '2-digit', minute: '2-digit' });
};

/** Le righe della diagnostica (dati del server, già ripuliti), nella lingua dell'interfaccia: ciò che la finestra mostra e che va su GitHub. */
export function righeDiagnostica(d) {
  const sistema = [d?.sistema?.nome, d?.sistema?.arch].filter(Boolean).join(', ') || t('segnala.diag.systemUnknown');
  const chiaveApp = d?.versione ? (d?.installata ? 'segnala.diag.app' : 'segnala.diag.appSource') : (d?.installata ? 'segnala.diag.appUnknown' : 'segnala.diag.appUnknownSource');
  const righe = [t(chiaveApp, { versione: d?.versione ?? '', sistema })];
  const s = d?.sessione;
  if (s) {
    const ignoto = t('segnala.diag.unknown');
    righe.push(t('segnala.diag.model', {
      modello: s.modello || ignoto, fornitore: s.fornitore || ignoto,
      sforzo: SFORZI.has(s.sforzo) ? t(`app.modelPicker.effort.${s.sforzo}`) : (s.sforzo || ignoto),
    }));
    righe.push(t('segnala.diag.access', { permesso: PERMESSI[s.permesso] ? t(`chat.foot.permission.${PERMESSI[s.permesso]}`) : ignoto, terminale: acceso(s.terminale) }));
  }
  else righe.push(t('segnala.diag.noSession'));
  /* lo stesso codice si dice una volta, con quante volte e le ore: «SHELL_TIMEOUT ×2 (11:42, 11:47)» (il bozzetto) */
  const gruppi = new Map();
  for (const e of Array.isArray(d?.errori) ? d.errori : []) {
    if (typeof e?.codice !== 'string') continue;
    const g = gruppi.get(e.codice) ?? { n: 0, ore: [] };
    g.n += 1;
    const h = ora(e.alle);
    if (h) g.ore.push(h);
    gruppi.set(e.codice, g);
  }
  righe.push(gruppi.size
    ? t('segnala.diag.errors', { errori: [...gruppi].map(([codice, g]) => `${codice}${g.n > 1 ? ` ×${g.n}` : ''}${g.ore.length ? ` (${g.ore.join(', ')})` : ''}`).join(' · ') })
    : t('segnala.diag.errorsNone'));
  righe.push(t('segnala.diag.services', { motore: acceso(d?.motoreLocale), remoto: acceso(d?.remoto) }));
  /* decisione 374 R1 (§10.6): su Windows, se i programmi che un comando lascia accesi sono seguiti (e fermati con lui), e se no perché */
  if (d?.sistema?.piattaforma === 'windows' && typeof d?.nipoti?.seguiti === 'boolean') {
    /* giro piccolo dopo il controllore (12/11): seguiti, ma Windows ha rifiutato l'appoggio per un comando fermato al primissimo istante;
       giro 3 (13/11): seguiti, ma Windows non li ha lasciati andare dopo la ripartenza (si fermano anche quando TALOS si chiude) */
    const seguiti = d.nipoti.sgancio === false ? 'segnala.diag.leftRunningOnTied'
      : d.nipoti.appoggio === false ? 'segnala.diag.leftRunningOnNoSafety' : 'segnala.diag.leftRunningOn';
    righe.push(d.nipoti.seguiti ? t(seguiti)
      : t('segnala.diag.leftRunningOff', { motivo: t(`segnala.diag.leftRunningWhy.${MOTIVI_NIPOTI[d.nipoti.motivo] ?? 'altro'}`) }));
  }
  return righe;
}

function nodo(doc, tag, classe, testo) {
  const n = doc.createElement(tag);
  if (classe) n.className = classe;
  if (testo !== undefined) n.textContent = testo;
  return n;
}
const tipoValido = (k) => (TIPI.includes(k) ? k : 'bug');
const CAMPI_A_SCHERMO = Object.freeze({ titolo: 'segnala.field.title', descrizione: 'segnala.field.description', diagnostica: 'segnala.diag.heading' });
const nomeDelCampo = (campo) => t(CAMPI_A_SCHERMO[campo] ?? 'segnala.field.description').replace(/:$/u, '');

/**
 * La carta della bozza in chat (seconda porta). `scartata` ⇒ al posto dei pulsanti la riga che lo dice (anche rigiocando la storia).
 * @param {{toolCallId?:string, kind:string, title:string}} bozza
 */
export function creaCartaBozza(doc, bozza, { onRivedi, onScarta, scartata = false } = {}) {
  const carta = nodo(doc, 'div', 'talos-segnala-carta');
  carta.setAttribute('role', 'group');
  carta.setAttribute('aria-label', t('segnala.card.label'));
  carta.dataset.segnalazioneBozza = String(bozza?.toolCallId ?? '');
  const tipo = tipoValido(bozza?.kind);
  carta.append(nodo(doc, 'strong', 'talos-segnala-carta__titolo', t('segnala.card.title', { tipo: t(`segnala.kind.short.${tipo}`) })));
  carta.append(nodo(doc, 'span', 'td-subtle talos-segnala-carta__bozza', t('segnala.card.quoted', { titolo: String(bozza?.title ?? '') })));
  const azioni = nodo(doc, 'div', 'talos-segnala-carta__azioni');
  const scarta = () => {
    azioni.replaceChildren(nodo(doc, 'span', 'td-subtle', t('segnala.card.discarded')));
    azioni.setAttribute('role', 'status');
    carta.dataset.scartata = 'si';
  };
  if (scartata) scarta();
  else {
    const rivedi = nodo(doc, 'button', 'talos-button talos-button--primary talos-button--sm', t('segnala.card.review'));
    rivedi.type = 'button';
    rivedi.dataset.segnalaRivedi = '';
    rivedi.addEventListener('click', () => onRivedi?.());
    const via = nodo(doc, 'button', 'talos-button talos-button--secondary talos-button--sm', t('segnala.card.discard'));
    via.type = 'button';
    via.dataset.segnalaScarta = '';
    via.addEventListener('click', () => { scarta(); onScarta?.(); });
    azioni.append(rivedi, via);
  }
  carta.append(azioni);
  return carta;
}

/**
 * La finestra della segnalazione.
 * @param {{leggiDiagnostica:(sessionId:string|null)=>Promise<object>, apriIndirizzo:(url:string)=>void, copia:(testo:string)=>Promise<void>,
 *   salvaFile?:(nome:string,testo:string)=>void, document?:Document}} deps
 *   `salvaFile` salva il file .md della segnalazione quando non entra in un link o TALOS è fuori linea.
 * Riga 86, cura 3 (owner 17/12): la pagina pubblica porta SOLO la lista chiusa e la descrizione, con l avviso «sarà pubblica» e
 *   l anteprima completa (identica al corpo che parte). La chat non entra MAI nella pagina: `salvaConversazione(sessionId)`
 *   (POST /api/v1/segnalazione/conversazione) la scrive in un file nello store e rende il percorso, che la persona copia e allega da sé.
 */
/*
 * Riga 86, cura 1, pezzo 2 (giudice 16/12): `preparaSulServer(ingresso)` (POST /api/v1/segnalazione/prepara) prepara TUTTA la segnalazione
 *   coi valori delle chiavi della persona e TALOS_OFFLINE, che la finestra non conosce. La finestra non costruisce più l indirizzo: mostra,
 *   copia, salva e apre SOLO ciò che torna. Mentre il server prepara non si invia; se non risponde non si invia niente (chiuso).
 */
export function creaSegnalaProblema({ leggiDiagnostica, apriIndirizzo, copia, salvaFile, preparaSulServer, salvaConversazione, document: doc = globalThis.document } = {}) {
  return {
    /** `bozza` (dalla carta) ⇒ compilata; senza ⇒ vuota, dal menu. */
    async apri({ bozza = null, sessionId = null } = {}) {
      let tipo = tipoValido(bozza?.kind);
      let diagnostica = null; // il testo delle righe, quando è arrivato
      let allega = true;

      const origine = nodo(doc, 'p', 'td-subtle talos-segnala__origine', t(bozza ? 'segnala.origin.chat' : 'segnala.origin.menu'));

      const campoTipo = nodo(doc, 'div', 'talos-field--stack');
      const etichettaTipo = nodo(doc, 'span', 'talos-field__label', t('segnala.kind.label'));
      etichettaTipo.id = `segnala-tipo-${Math.random().toString(36).slice(2, 8)}`;
      const pillole = nodo(doc, 'div', 'talos-segnala__tipi');
      pillole.setAttribute('role', 'group');
      pillole.setAttribute('aria-labelledby', etichettaTipo.id);
      for (const k of TIPI) {
        const b = nodo(doc, 'button', 'talos-filtro', t(`segnala.kind.${k}`));
        b.type = 'button';
        b.dataset.segnalaTipo = k;
        b.setAttribute('aria-pressed', String(k === tipo));
        b.addEventListener('click', () => {
          tipo = k;
          for (const x of pillole.children) x.setAttribute('aria-pressed', String(x.dataset.segnalaTipo === k));
          aggiorna();
        });
        pillole.append(b);
      }
      campoTipo.append(etichettaTipo, pillole);

      const campoTitolo = nodo(doc, 'label', 'talos-field--stack');
      const titolo = nodo(doc, 'input', 'talos-field__input');
      titolo.type = 'text';
      titolo.maxLength = 120;
      titolo.value = String(bozza?.title ?? '');
      titolo.dataset.segnalaTitolo = '';
      campoTitolo.append(nodo(doc, 'span', 'talos-field__label', t('segnala.field.title')), titolo);

      const campoDescrizione = nodo(doc, 'label', 'talos-field--stack');
      const descrizione = nodo(doc, 'textarea', 'talos-textarea talos-segnala__descrizione');
      descrizione.maxLength = 4000;
      descrizione.value = String(bozza?.description ?? '');
      descrizione.dataset.segnalaDescrizione = '';
      /* cura 3: l avviso sopra la descrizione; nessuna frase promette che i segreti si nascondano da soli */
      const avvisoPubblico = nodo(doc, 'p', 'talos-inspector__hint talos-segnala__pubblica', t('segnala.publicWarning'));
      avvisoPubblico.dataset.segnalaPubblica = '';
      /* cura 029 (VERIFICA-4 §2): titolo e descrizione scritti dal MODELLO (report_problem) non partono finche la persona non li
       *   rilegge: la riga lo dice, e «Apri»/«Copia» restano spenti finche non cambia il testo o spunta «L ho riletta» */
      let daRileggere = Boolean(bozza && (String(bozza.title ?? '') || String(bozza.description ?? '')));
      const rigaBozza = nodo(doc, 'p', 'talos-inspector__hint talos-segnala__bozza-modello', t('segnala.modelDraft'));
      rigaBozza.dataset.segnalaBozzaModello = '';
      const riletta = nodo(doc, 'input', 'talos-checkbox');
      riletta.type = 'checkbox';
      riletta.dataset.segnalaRiletta = '';
      const rigaRiletta = nodo(doc, 'label', 'talos-segnala__allega');
      rigaRiletta.append(riletta, doc.createTextNode(t('segnala.modelDraftRead')));
      rigaBozza.hidden = rigaRiletta.hidden = !daRileggere;
      const letta = () => { daRileggere = false; rigaBozza.hidden = rigaRiletta.hidden = true; };
      campoDescrizione.append(nodo(doc, 'span', 'talos-field__label', t('segnala.field.description')), rigaBozza, rigaRiletta, avvisoPubblico, descrizione);

      /* la diagnostica: sempre visibile per intero (owner), togliibile con la casella */
      const blocco = nodo(doc, 'section', 'talos-segnala__diagnostica');
      const riga = nodo(doc, 'label', 'talos-segnala__allega');
      /* la casella con la spunta disegnata del sistema (`input.talos-checkbox`, design-system/controls.css), come la scheda Git */
      const casella = nodo(doc, 'input', 'talos-checkbox');
      casella.type = 'checkbox';
      casella.checked = true;
      casella.dataset.segnalaAllega = '';
      casella.disabled = true; // finché la diagnostica non è arrivata
      riga.append(casella, doc.createTextNode(t('segnala.diag.attach')));
      const righe = nodo(doc, 'pre', 'talos-segnala__righe', t('segnala.diag.loading'));
      righe.dataset.segnalaDiagnostica = '';
      blocco.append(riga, righe);
      casella.addEventListener('change', () => {
        allega = casella.checked;
        blocco.dataset.tolta = allega ? 'no' : 'si';
        aggiorna();
      });

      /* l anteprima COMPLETA, sempre visibile: è byte per byte il corpo che parte (`anteprima` del server = corpo dell indirizzo) */
      const bloccoAnteprima = nodo(doc, 'section', 'talos-segnala__diagnostica');
      bloccoAnteprima.append(nodo(doc, 'span', 'talos-field__label', t('segnala.excerpt.preview')));
      const anteprima = nodo(doc, 'pre', 'talos-segnala__righe');
      anteprima.dataset.segnalaAnteprima = '';
      anteprima.setAttribute('aria-label', t('segnala.excerpt.preview'));
      bloccoAnteprima.append(anteprima);

      /* cura 3, pezzo 3: la conversazione in un file locale, solo al clic; qui solo il percorso da copiare */
      const bloccoConversazione = nodo(doc, 'section', 'talos-segnala__conversazione');
      bloccoConversazione.dataset.segnalaConversazione = '';
      bloccoConversazione.hidden = typeof salvaConversazione !== 'function' || typeof sessionId !== 'string' || sessionId === '';
      const salvaConvBtn = nodo(doc, 'button', 'talos-button talos-button--secondary talos-button--sm', t('segnala.conversation.save'));
      salvaConvBtn.type = 'button';
      salvaConvBtn.dataset.segnalaSalvaConversazione = '';
      const notaConv = nodo(doc, 'p', 'td-subtle talos-segnala__nota-conversazione');
      notaConv.setAttribute('aria-live', 'polite');
      notaConv.hidden = true;
      const percorsoConv = nodo(doc, 'input', 'talos-field__input talos-segnala__percorso');
      percorsoConv.type = 'text';
      percorsoConv.readOnly = true;
      percorsoConv.dataset.segnalaPercorso = '';
      percorsoConv.setAttribute('aria-label', t('segnala.conversation.path'));
      percorsoConv.hidden = true;
      const copiaPercorsoBtn = nodo(doc, 'button', 'talos-button talos-button--secondary talos-button--sm', t('segnala.conversation.copyPath'));
      copiaPercorsoBtn.type = 'button';
      copiaPercorsoBtn.dataset.segnalaCopiaPercorso = '';
      copiaPercorsoBtn.hidden = true;
      bloccoConversazione.append(salvaConvBtn, notaConv, percorsoConv, copiaPercorsoBtn);
      salvaConvBtn.addEventListener('click', async () => {
        salvaConvBtn.disabled = true;
        notaConv.hidden = false;
        notaConv.textContent = t('segnala.conversation.saving');
        try {
          const r = await salvaConversazione(sessionId);
          if (typeof r?.percorso !== 'string' || r.percorso === '') throw new Error('no path');
          percorsoConv.value = r.percorso;
          percorsoConv.hidden = false;
          copiaPercorsoBtn.hidden = false;
          notaConv.textContent = [t('segnala.conversation.saved'),
            r.troncata ? t('segnala.conversation.cut', { n: r.messaggi, totali: r.totali }) : null].filter(Boolean).join(' ');
        } catch {
          percorsoConv.value = '';
          percorsoConv.hidden = true;
          copiaPercorsoBtn.hidden = true;
          notaConv.textContent = t('segnala.conversation.failed');
        } finally { salvaConvBtn.disabled = false; }
      });
      copiaPercorsoBtn.addEventListener('click', async () => {
        try { await copia(percorsoConv.value); notaConv.textContent = t('segnala.copied'); }
        catch { percorsoConv.select?.(); notaConv.textContent = t('segnala.copyFailed'); }
      });

      const privacy = nodo(doc, 'p', 'td-subtle talos-segnala__privacy', t('segnala.privacy'));
      const avviso = nodo(doc, 'p', 'talos-inspector__hint talos-segnala__taglio');
      avviso.setAttribute('aria-live', 'polite');
      avviso.hidden = true;
      /* Revisione D (F3): ciò che la persona scrive NON si riscrive — è suo. Se ha la forma di una chiave o di un percorso assoluto
         (le forme della pulizia del server, `segnala-forme.js`), una riga lo dice sopra i pulsanti; «Apri su GitHub» resta attivo per un percorso, non per una chiave (riga 65, sotto). */
      const avvisoPrivato = nodo(doc, 'p', 'talos-inspector__hint talos-segnala__privato', t('segnala.privateWarning'));
      avvisoPrivato.setAttribute('aria-live', 'polite');
      avvisoPrivato.dataset.segnalaPrivato = '';
      avvisoPrivato.hidden = true;
      /* registro owner riga 65: con una chiave «Apri su GitHub» non apre, e «Togli per me» la toglie quando la persona lo preme */
      const togliBtn = nodo(doc, 'button', 'talos-button talos-button--secondary talos-button--sm', t('segnala.removeForMe'));
      togliBtn.type = 'button';
      togliBtn.dataset.segnalaTogli = '';
      togliBtn.hidden = true;

      const piede = nodo(doc, 'div', 'td-detail-footer talos-segnala__piede');
      const esito = nodo(doc, 'p', 'td-subtle talos-segnala__esito');
      esito.setAttribute('role', 'status');
      const copiaBtn = nodo(doc, 'button', 'talos-button talos-button--secondary', t('segnala.copy'));
      copiaBtn.type = 'button';
      copiaBtn.dataset.segnalaCopia = '';
      const apriBtn = nodo(doc, 'button', 'talos-button talos-button--primary', t('segnala.open'));
      apriBtn.type = 'button';
      apriBtn.dataset.segnalaApri = '';
      piede.append(esito, copiaBtn, apriBtn);

      const dati = () => ({ tipo, titolo: titolo.value, descrizione: descrizione.value.trim(), diagnostica: allega ? diagnostica : null });
      const bloccata = (p) => t('segnala.excerpt.blocked', { campo: nomeDelCampo(p.campo ?? 'descrizione') });
      /* pezzo 2: l ultima risposta del server per i campi di ORA; `giro` scarta le risposte di campi già cambiati */
      let pronta = null;
      let nonPreparata = false;
      let giro = 0;
      function mostra() {
        const p = pronta;
        const frasi = nonPreparata ? [t('segnala.serverUnavailable')] : !p ? [] : [
          p.avvisi.includes('offline') ? t('segnala.offlineBefore') : null,
          p.avvisi.includes('troppo-lunga') ? t('segnala.excerpt.tooLongBefore') : null, p.avvisi.includes('tagliata') ? t('segnala.cut') : null,
          p.avvisi.includes('diagnostica-fuori') ? t('segnala.diagOut') : null].filter(Boolean);
        avviso.textContent = frasi.join(' ');
        avviso.hidden = frasi.length === 0;
        anteprima.textContent = nonPreparata ? t('segnala.serverUnavailable') : !p ? t('segnala.preparing') : (p.anteprima ?? bloccata(p));
        apriBtn.disabled = !p || daRileggere;
        copiaBtn.disabled = !p || daRileggere;
      }
      function prepara() {
        const mio = ++giro;
        pronta = null;
        nonPreparata = false;
        const d = dati();
        const ingresso = { tipo: d.tipo, titolo: d.titolo, descrizione: d.descrizione, diagnostica: d.diagnostica ?? null };
        mostra();
        return Promise.resolve()
          .then(() => { if (typeof preparaSulServer !== 'function') throw new Error('no server'); return preparaSulServer(ingresso); })
          .then((p) => {
            if (mio !== giro) return;
            if (!p || typeof p.stato !== 'string' || !Array.isArray(p.avvisi)) throw new Error('bad answer');
            pronta = p;
            mostra();
          })
          .catch(() => { if (mio !== giro) return; nonPreparata = true; mostra(); });
      }
      function aggiorna() {
        const d = dati();
        avvisoPrivato.hidden = ![d.titolo, d.descrizione, d.diagnostica].some(sembraChiaveOPercorso);
        togliBtn.hidden = !chiaveNeiDati(d);
        return prepara();
      }
      titolo.addEventListener('input', () => { letta(); return aggiorna(); });
      descrizione.addEventListener('input', () => { letta(); return aggiorna(); });
      riletta.addEventListener('change', () => { if (riletta.checked) { letta(); mostra(); } });
      togliBtn.addEventListener('click', () => {
        titolo.value = togliLeChiavi(titolo.value);
        descrizione.value = togliLeChiavi(descrizione.value);
        if (diagnostica) { diagnostica = togliLeChiavi(diagnostica); righe.textContent = diagnostica; }
        esito.textContent = '';
        aggiorna();
      });

      /* ciò che non è pronto non parte: in preparazione, server muto o bloccata */
      const nonInviabile = () => {
        if (daRileggere) { esito.textContent = t('segnala.modelDraft'); return true; }
        if (nonPreparata) { esito.textContent = t('segnala.serverUnavailable'); return true; }
        if (!pronta) { esito.textContent = t('segnala.preparing'); return true; }
        if (pronta.stato === 'bloccata') { esito.textContent = bloccata(pronta); return true; }
        return false;
      };
      copiaBtn.addEventListener('click', async () => {
        if (nonInviabile()) return;
        try { await copia(pronta.file.testo); esito.textContent = t('segnala.copied'); }
        catch { esito.textContent = t('segnala.copyFailed'); }
      });
      apriBtn.addEventListener('click', () => {
        if (!titolo.value.trim()) { esito.textContent = t('segnala.needTitle'); titolo.focus(); return; }
        if (chiaveNeiDati(dati())) { esito.textContent = t('segnala.keyBlocked'); return; }
        if (nonInviabile()) return;
        const p = pronta;
        if (p.stato === 'fuori-linea') {
          if (typeof salvaFile === 'function') salvaFile(p.file.nome, p.file.testo);
          esito.textContent = t('segnala.offline');
          return;
        }
        if (p.stato === 'ripiego-file') {
          if (typeof salvaFile === 'function') salvaFile(p.file.nome, p.file.testo);
          if (p.url) apriSeAmmesso(p.url, apriIndirizzo);
          esito.textContent = t('segnala.excerpt.tooLong');
          return;
        }
        if (p.stato !== 'pronta' || !apriSeAmmesso(p.url, apriIndirizzo)) { esito.textContent = t('segnala.serverUnavailable'); return; }
        esito.textContent = t('segnala.opened');
      });

      const aperta = apriModale(t('segnala.title'), [origine, campoTipo, campoTitolo, campoDescrizione, blocco, bloccoAnteprima, privacy, avviso, avvisoPrivato, togliBtn, bloccoConversazione, piede], { document: doc });
      aperta?.dialogo?.setAttribute('data-segnala-problema', bozza ? 'chat' : 'menu');
      (bozza ? apriBtn : titolo).focus?.({ preventScroll: true });
      aggiorna();
      try {
        const d = await leggiDiagnostica(sessionId);
        diagnostica = righeDiagnostica(d).join('\n');
        righe.textContent = diagnostica;
        casella.disabled = false;
      } catch {
        allega = false;
        casella.checked = false;
        righe.textContent = t('segnala.diag.unavailable');
        blocco.dataset.tolta = 'si';
      }
      aggiorna();
      return aperta;
    },
  };
}
