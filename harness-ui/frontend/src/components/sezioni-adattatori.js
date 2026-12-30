/*
 * sezioni-adattatori.js — le SEI sezioni del lotto C, coi dati veri.
 *
 * Decisione dell'owner, 11/09/2026: «elenco a sinistra e dettaglio a destra, per tutte e sei le
 * pagine, coi dati veri». Qui non c'è nessun dato di esempio: Note, Memoria, Attività, Libreria,
 * Ricerca e Progetti leggono le stesse rotte di prima
 * (`/api/v1/sessions/:id/{notes,memory,tasks,library,research}` e `/api/v1/projects`), e le
 * chiama `legacy/app.js` come le chiamava ieri.
 *
 * ⛔ PERCHE' LE FUNZIONI HANNO GLI STESSI NOMI DI PRIMA.
 *   `montaNote`, `aggiornaPaginaMemoria`, `aggiornaPaginaAttivita`, `aggiornaPaginaLibreria`,
 *   `aggiornaPaginaRicerca`, `montaProgetti` hanno qui la STESSA firma che avevano nei sei
 *   componenti originali. Così l'aggancio in `legacy/app.js` è di SEI RIGHE DI `import`, non di
 *   sei chiamate riscritte: meno superficie toccata nel file che non è mio, e un rollback che è
 *   rimettere sei righe.
 *
 * ⛔ COSA SI RIUSA (niente di questo è stato riscritto):
 *   · `note.js` → `titoloNota`, `quandoNota`, `sommarioNote`;
 *   · `memoria.js` → `genereMemoria`, `testiMemoria`;
 *   · `attivita.js` → `statoAttivita`, `prioritaAttivita`, `testiAttivita`, `riepilogoAttivita`;
 *   · `libreria.js` → `tipoVoceLibreria`, `origineVoceLibreria`, `testiVoceLibreria`,
 *     `azioniLibreria`, `indirizzoFileLibreria` e **la riga vera** `creaLibraryRow`, che vive
 *     dentro il dettaglio con tutte e cinque le sue azioni;
 *   · `ricerca.js` → `riepilogoRicerche` (dall'11/09 le parole degli stati e il dettaglio a cinque
 *     viste stanno in `ricerca-dettaglio.js`: la riga del foglio laterale resta dov'era);
 *   · `progetti.js` → `frasiProgetto`, `sommarioProgetti`, `ultimeSessioni`;
 *   · `plurale.js` → il plurale italiano, che vive in un posto solo.
 *
 * ⛔⛔ 12/09/2026 — QUI C'ERA SCRITTO «COSA NON C'E', E PERCHE' NON PUO' ESSERCI», e la ragione
 *   NON VALE PIU'. Diceva: «sul server vero `notes`, `memory`, `tasks` espongono SOLO GET
 *   (http-app.mjs, righe 762 e 840): un pulsante Modifica o una casella da spuntare sarebbe una
 *   promessa che nessuna rotta può mantenere — la lezione ‹APERTA› non è ‹FATTA›». Era vero
 *   quel giorno; la notte stessa il lotto di backend ha aperto le sette rotte che mancavano
 *   (`.claude/RAPPORTO-CRUD-BACKEND-2026-09-11.md` §3, commit `c6ddfbdc`): `POST`, `GET`, `PATCH`,
 *   `DELETE` per voce e `POST …/tasks/:id/stato`.
 *   ⇒ La premessa era vera quando è stata scritta e oggi è falsa: si riapre, e si scrive perché.
 *   Note, Attività e Memoria hanno il CRUD completo (ordine dell'owner dell'11/09, «non
 *   negotiable»).
 *
 * ⛔⛔ 12/09/2026, SECONDA VOLTA NELLO STESSO GIORNO: qui sotto c'era scritto «Ricerca e Progetti
 *   no, perché per loro quelle rotte non esistono ancora», e per la **Ricerca** non vale più —
 *   il lotto L5 ha aperto `GET`/`DELETE` sulla voce e `POST` su pausa, ripresa e ri-verifica
 *   (`.claude/RAPPORTO-RICERCA-L5-2026-09-12.md` §3), approvate dall'owner. Una premessa vera
 *   quando è stata scritta e falsa oggi si riapre e si scrive perché — è successo due volte in
 *   dodici ore, ed è il segno che una frase «non può esistere» va datata, mai lasciata sospesa.
 *   **Progetti** resta di sola lettura: per quello le rotte non ci sono davvero.
 */
import { t as traduci, tn, linguaCorrenteDiT, EVENTO_LINGUA } from './lingua.js';
const localeUI = () => (linguaCorrenteDiT() === 'en' ? 'en-US' : 'it-IT'); // date e numeri nella lingua dell'interfaccia (it → it-IT, en → en-US), letta a ogni uso
import { titoloNota, quandoNota, sommarioNote } from './note.js';
import { bozzaDelloSchermo } from './bozza-della-nota.js'; // riga 63 (a)
import { genereMemoria, testiMemoria } from './memoria.js';
import { statoAttivita, prioritaAttivita, testiAttivita } from './attivita.js';
import { provenienzaVoceLibreria, tipoVoceLibreria, origineVoceLibreria, testiVoceLibreria, azioniLibreria, indirizzoFileLibreria, creaLibraryRow } from './libreria.js';
import { nomeLeggibileSessione } from './session-item.js'; // BC-38: il nome umano di una sessione è scritto una volta sola
import { magazzinoFileLibreria, montaAnteprimaFile, lettoreFileLibreria } from './libreria-anteprima.js';
import { creaAnteprimaScheda, creaRigaDettaglio, dimenticaAnteprime, iconaSprite, presentazioneFileLibreria } from './libreria-scheda.js'; // ATLAS F3: la card è quella del mobile
import { fonteDaLibreria } from './lettore/fonti.js'; // F5 File reader (26/09/2026): il dettaglio legge il file col lettore
import { riepilogoRicerche } from './ricerca.js';
/* 11/09 lotto L7 — la Ricerca approfondita ha un dentro: parole degli stati, bilancio, cinque
   viste, menu e esportazioni vivono in un file loro, come `libreria.js` per la Libreria. */
import {
  frasiVoce, frasiBilancio, bilancioDaRecord, magazzinoRicerche, articoloData,
  montaDettaglioRicerca, vociMenuRicerca, collegaTastoDestro, scaricaTesto, haRapportoLeggibile,
  /* 12/09 lotto L5 — le azioni di scrittura: quando esistono, come si chiamano le rotte, come si
     dice a una persona che il server ha detto di no, e l'orologio delle ricerche vive. */
  paroleErroreRicerca, governoRicercheVive, frasiRiverifica,
  /* 12/09 L5-bis — la suite di esportazioni: le nove uscite, la loro disponibilità, il pannello. */
  esportazioniRicerca, montaPannelloEsportazioni, indirizzoEsportazione,
} from './ricerca-dettaglio.js';
import { frasiProgetto, sommarioProgetti, ultimeSessioni } from './progetti.js';
import { montaSezione, statoSezione, icona } from './sezione-elenco-dettaglio.js';
/* 12/09 L5 — l'eliminazione di una ricerca è irreversibile: la stessa modale di conferma che usano
   la Libreria e le tre sezioni scrivibili, mai un `confirm()` del browser né una seconda modale. */
import { apriModale, chiudiModale, confermaModale } from './modale-td.js';
import { azioneAnnulla } from './toast.js';
/* 12/09 lotto CRUD — il modulo crea/modifica, la validazione, le parole e la porta di rete stanno
   in un file loro: uno solo per Note, Attività e Memoria, come `magazziniDellaPersona` lato server. */
import {
  SCHEMI, servizioVoci, valoriIniziali, validaValori, corpoCreazione, corpoModifica,
  paroleErroreRete, parolaOrigine, parolaStato, STATI_ATTIVITA,
  costruisciModulo, montaTestoVoce, costruisciStatoAttivita, confermaEliminazione, messaggiVoce,
} from './modulo-voce.js';
import { creaAvanzamentoRicerca } from './ricerca-avanzamento.js'; // 24/09/2026: barra + fase e conteggi della ricerca in corso

/* ------------------------------------------------------------------ utensili comuni, pure */

/** L'anteprima nella scheda: niente cancelletti di Markdown, niente righe vuote in fila. */
export function anteprima(testo, quanti = 240) {
  const pulito = String(testo ?? '').replace(/^#+\s*/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  // `trimEnd`: senza, il taglio dopo un a capo lasciava i puntini su una riga da soli (visto nella foto).
  return pulito.length > quanti ? `${pulito.slice(0, quanti).trimEnd()}…` : pulito;
}

/** Quante parole ha una nota: è il numero che dice se vale la pena aprirla. */
export function conteggioParole(testo) {
  return String(testo ?? '').split(/\s+/).filter(Boolean).length;
}

/** «12 parole» / «1 parola», nella lingua corrente. */
function contaParole(n) {
  return tn('sezioni.notes.words.one', 'sezioni.notes.words.many', n, { n: new Intl.NumberFormat(localeUI()).format(n) });
}

/**
 * La notifica: di default quella della app (`toast`), passata da `legacy/app.js`.
 * ⛔ Senza iniezione NON si inventa un secondo sistema di messaggi: si tace, e l'esito resta dove
 *   già stava (la riga della Libreria lo scrive comunque sotto il nome).
 */
function notificatore(opzioni) {
  return typeof opzioni?.notifica === 'function' ? opzioni.notifica : () => {};
}

function nodo(doc, tag, classe, testo) {
  const el = doc.createElement(tag);
  if (classe) el.className = classe;
  if (testo !== undefined && testo !== null) el.textContent = String(testo);
  return el;
}

/** Un pulsante del dettaglio, nel linguaggio dei bottoni della app. */
function bottone(doc, testo, { variante = 'secondary', esegui, pericolo = false } = {}) {
  const b = nodo(doc, 'button', `talos-button talos-button--${variante} talos-button--sm${pericolo ? ' talos-button--danger' : ''}`, testo);
  b.type = 'button';
  if (esegui) b.addEventListener('click', esegui);
  return b;
}

/**
 * «Esporta» del mockup (`exportText`, riga 6041): il contenuto che hai davanti diventa un file.
 * ⛔ È l'unica scrittura che una sezione in sola lettura può offrire davvero, perché avviene nel
 *   browser e non chiede niente al server.
 */
export function esportaTesto(doc, nome, testo, mime = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([testo], { type: mime }));
  const a = doc.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * La «copertina» di un file (mockup `td-document-cover`, riga 4269) SENZA il contenuto: la rotta
 * della Libreria manda i metadati, non i byte. Quindi si mostra ciò che si sa davvero — l'estensione
 * e il nome — invece di inventare un'anteprima.
 */
export function estensioneFile(nome) {
  const pezzo = String(nome ?? '').split('.').pop();
  return pezzo && pezzo !== String(nome) ? pezzo.toUpperCase().slice(0, 6) : 'FILE';
}

/** Solo la data, per il piede della scheda: l'ora intera vive nel dettaglio. */
/* I conteggi detti nella lingua corrente: passati alle sezioni (`contaVoci`) e usati nelle barre. */
const formattaNumero = (n) => new Intl.NumberFormat(localeUI()).format(n);
const contaRicordi = (n) => tn('sezioni.memory.count.one', 'sezioni.memory.count.many', n, { n: formattaNumero(n) });
const contaAttivita = (n) => tn('sezioni.tasks.count.one', 'sezioni.tasks.count.many', n, { n: formattaNumero(n) });
const contaFile = (n) => tn('sezioni.library.count.one', 'sezioni.library.count.many', n, { n: formattaNumero(n) });
const contaRicerche = (n) => tn('sezioni.research.count.one', 'sezioni.research.count.many', n, { n: formattaNumero(n) });
const contaProgetti = (n) => tn('sezioni.projects.count.one', 'sezioni.projects.count.many', n, { n: formattaNumero(n) });

export function dataBreve(iso) {
  const d = iso ? new Date(iso) : null;
  return d && Number.isFinite(d.getTime()) ? d.toLocaleDateString(localeUI()) : '';
}

function meta(doc, pezzi) {
  const riga = nodo(doc, 'div', 'td-detail-meta');
  riga.append(...pezzi.filter(Boolean));
  return riga;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 * LA SCRITTURA — l'impianto comune di Note, Attività e Memoria (12/09/2026)
 *
 * ⛔ LA TESTATA DI QUESTO FILE DICEVA «COSA NON C'È, E PERCHÉ NON PUÒ ESSERCI», e la sua ragione
 *   NON VALE PIÙ. Diceva: «sul server vero `notes`, `memory`, `tasks` espongono solo GET
 *   (http-app.mjs righe 762 e 840): un pulsante Modifica o una casella da spuntare qui sarebbe una
 *   promessa che nessuna rotta può mantenere». Era vero l'11/09; la notte stessa il lotto di
 *   backend (`.claude/RAPPORTO-CRUD-BACKEND-2026-09-11.md`, commit `c6ddfbdc`) ha aperto le sette
 *   rotte che mancavano — `POST`, `GET`, `PATCH`, `DELETE` per voce e `POST …/tasks/:id/stato`.
 *   ⇒ La premessa era vera quando è stata scritta e oggi è falsa: si riapre, e si scrive perché.
 *   ⛔ La casella dell'attività, che quel commento aveva ridotto a un SEGNO `aria-hidden`, torna a
 *     essere un comando vero — con il suo toast e il suo «Annulla», perché uno stato si disfa.
 *
 * ⛔ DOVE STA IL MODULO, e perché non è una modale come nel mockup. Il mockup crea dentro una
 *   modale (`newItem`, riga 6128) e modifica dentro il dettaglio (`renderDetail`, `v.editing`).
 *   Qui tutti e due stanno nel DETTAGLIO: una modale per creare e un pannello per modificare
 *   sarebbero due posti in cui scrivere la stessa cosa, con due larghezze diverse per lo stesso
 *   testo. Il brief dell'owner lo chiede esplicitamente («→ modulo nel dettaglio»).
 *
 * ⛔ COME CI STA, SENZA TOCCARE L'IMPIANTO. `sezione-elenco-dettaglio.js` apre il dettaglio solo su
 *   una voce SELEZIONATA, e non è un file di questa lane. Quindi la voce in scrittura esiste: è una
 *   BOZZA (`__bozza`) infilata nell'elenco che l'impianto riceve, e la selezione la si aggancia da
 *   fuori con `statoSezione()`, che l'impianto esporta. Nessuna riga sua cambia.
 *   ⛔ La bozza NON entra in nessun conto: ogni filtro la respinge (`quando` la esclude, compreso
 *     «Tutte») e i due sommari contano l'elenco vero. Un «4 note» con tre note sul disco sarebbe la
 *     stessa bugia dei contatori che puntavano a una pagina inesistente.
 *   ⛔ E se la persona apre un'altra scheda o chiude il dettaglio, la selezione cambia sotto il
 *     modulo: quello è il segnale che il modulo va chiuso, e la bozza si tiene da parte invece di
 *     essere buttata.
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

const BOZZA = '__nuova__';
const SCRITTURE = new WeakMap();

/** Lo stato della scrittura di UNA sezione: il modulo aperto, le voci lette per intero, i modi. */
export function magazzinoScrittura(schermo) {
  let m = SCRITTURE.get(schermo);
  if (!m) {
    m = { modulo: null, bozza: null, voci: new Map(), modi: new Map(), selezionaDopo: null, contesto: null };
    SCRITTURE.set(schermo, m);
  }
  return m;
}

/** Il testo di una voce, qualunque sia il nome del campo nella sua risorsa. */
function testoDi(schema, voce) {
  const campo = schema.campi.find((c) => c.tipo === 'testo');
  return String(voce?.[campo.nome] ?? '');
}

function bottoneMenu(doc, titolo, apri) {
  const b = nodo(doc, 'button', 'td-card-azioni');
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-label', traduci("sezioni.common.actionsFor", { name: titolo }));
  b.append(icona(doc, 'more'));
  b.addEventListener('click', (e) => { e.stopPropagation(); apri({ ancoraEl: b }); });
  return b;
}

/**
 * Tutto ciò che serve a una sezione per SCRIVERE. Le tre la chiamano allo stesso modo e ne usano
 * i pezzi dentro la loro `config`: qui non si sa niente di note, attività o ricordi — solo dello
 * schema che arriva.
 */
function scrittura(schermo, { schema, lista, opzioni, ridisegna }) {
  const doc = schermo.ownerDocument || globalThis.document;
  const m = magazzinoScrittura(schermo);
  const avvisa = notificatore(opzioni);
  const servizio = opzioni.servizio || servizioVoci({ schema, sessionId: opzioni.sessionId, rete: opzioni.rete });
  const ricarica = () => (opzioni.onCambiata || opzioni.onAggiorna)?.();
  const titoloDi = (v) => String(v?.titolo ?? '').trim() || schema.senzaTitolo;
  const parole = messaggiVoce(schema); // i messaggi col participio sono per genere: in italiano concorda, in inglese no
  const bozzaSalvata = bozzaDelloSchermo(m, schema.chiave, opzioni.storage, doc); // riga 63 (a): la bozza della nota nuova sopravvive alla ricarica
  const nomeSezione = () => (schema.chiave === 'note' ? traduci('sezioni.notes.name') : schema.chiave === 'attivita' ? traduci('sezioni.tasks.name') : traduci('sezioni.memory.name'));

  /* ---- la voce INTERA: l'elenco non porta formato, origine e data di nascita (backend §6) ---- */
  function letturaDi(id) { return m.voci.get(String(id ?? '')) || null; }
  function voceIntera(v) {
    const letta = letturaDi(v?.id)?.voce;
    return letta ? { ...v, ...letta } : v;
  }
  /** Una sola richiesta per voce aperta, e il pannello si ridisegna da solo quando arriva. */
  function chiediVoceIntera(v) {
    const id = String(v?.id ?? '');
    if (!id || !servizio?.leggi || m.voci.has(id)) return;
    m.voci.set(id, { stato: 'caricando' });
    Promise.resolve()
      .then(() => servizio.leggi(id))
      .then((dati) => { m.voci.set(id, { stato: 'pronto', voce: dati?.[schema.campoRisposta] || null }); })
      .catch((errore) => { m.voci.set(id, { stato: 'errore', errore: errore?.message || traduci('sezioni.common.reasonNotRecorded') }); })
      .then(() => ridisegna());
  }

  /* ------------------------------------- il modulo ------------------------------------- */

  function apriModulo(modo, voce = null) {
    const valori = modo === 'crea'
      ? (m.bozza || (bozzaSalvata?.leggi() ? { ...valoriIniziali(schema), ...bozzaSalvata.leggi() } : valoriIniziali(schema)))
      : valoriIniziali(schema, voceIntera(voce));
    m.modulo = { modo, id: modo === 'crea' ? BOZZA : String(voce?.id ?? ''), originale: modo === 'crea' ? null : voceIntera(voce), valori, errori: {}, inCorso: false, erroreRete: null, appesa: false };
    ridisegna();
  }
  function chiudiModulo({ tieniBozza = false } = {}) {
    if (m.modulo?.modo === 'crea') { m.bozza = tieniBozza ? m.modulo.valori : null; if (!tieniBozza) bozzaSalvata?.cancella(); } // salvata o scartata con «Annulla»: via anche la bozza salvata
    m.modulo = null;
  }

  async function salva() {
    const mod = m.modulo;
    if (!mod || mod.inCorso) return;
    const esito = validaValori(schema, mod.valori);
    mod.errori = esito.errori;
    mod.erroreRete = null;
    /* ⛔ MDN «aria-invalid»: un campo obbligatorio vuoto non si accusa prima che qualcuno abbia
       provato a salvare. Questo è quel momento, e da qui in poi gli errori si vedono. */
    if (!esito.ok) { ridisegna(); return; }
    if (!servizio) { mod.erroreRete = traduci('sezioni.voice.noSession'); ridisegna(); return; }
    mod.inCorso = true;
    ridisegna();
    try {
      if (mod.modo === 'crea') {
        const dati = await servizio.crea(corpoCreazione(schema, mod.valori));
        const nata = dati?.[schema.campoRisposta] || null;
        m.bozza = null;
        chiudiModulo();
        m.selezionaDopo = nata?.id ? String(nata.id) : null;
        if (nata?.id) m.voci.set(String(nata.id), { stato: 'pronto', voce: nata });
        /*
         * ⛔ LA CREAZIONE DI UN RICORDO PUÒ NON CREARE NIENTE: se il titolo esiste già la risposta è
         *   200 con `duplicato:true` e la voce VECCHIA, e il testo nuovo non sovrascrive quello
         *   vecchio (contratto §4). Dirgli «Salvato» sarebbe una bugia con la ricevuta.
         */
        if (dati?.duplicato) {
          avvisa(traduci('sezioni.voice.duplicateTitle'), traduci('sezioni.voice.duplicateBody', { title: titoloDi(nata) }));
        } else {
          avvisa(parole.salvata(), traduci('sezioni.voice.savedBody', { title: titoloDi(nata), section: nomeSezione() }), azioneAnnulla(async () => {
            try { await servizio.elimina(nata?.id); avvisa(parole.annullata(), parole.corpoAnnullata(titoloDi(nata))); }
            catch (errore) { avvisa(parole.nonAnnullata(), paroleErroreRete(errore?.code, schema, { azione: traduci('varie.voice.action.undo') }), { tono: 'errore' }); }
            ricarica();
          }));
        }
        ricarica();
        ridisegna();
        return;
      }
      const { corpo, cambiato } = corpoModifica(schema, mod.valori, mod.originale);
      if (!cambiato) { chiudiModulo(); ridisegna(); return; } // un PATCH vuoto è un 400: qui si sa prima
      const prima = mod.originale;
      const dati = await servizio.modifica(mod.id, corpo);
      const dopo = dati?.[schema.campoRisposta] || null;
      if (dopo?.id) m.voci.set(String(dopo.id), { stato: 'pronto', voce: dopo });
      const indietro = corpoModifica(schema, valoriIniziali(schema, prima), dopo).corpo;
      chiudiModulo();
      avvisa(parole.modificata(), parole.corpoModificata(titoloDi(dopo)), azioneAnnulla(async () => {
        try {
          const tornata = await servizio.modifica(mod.id, indietro);
          if (tornata?.[schema.campoRisposta]?.id) m.voci.set(String(mod.id), { stato: 'pronto', voce: tornata[schema.campoRisposta] });
          avvisa(parole.rimessa(), parole.corpoRimessa(titoloDi(prima)));
        } catch (errore) { avvisa(parole.nonAnnullata(), paroleErroreRete(errore?.code, schema, { azione: traduci('varie.voice.action.undo') }), { tono: 'errore' }); }
        ricarica();
      }));
      ricarica();
      ridisegna();
    } catch (errore) {
      mod.inCorso = false;
      mod.erroreRete = paroleErroreRete(errore?.code, schema);
      /* Una voce sparita sotto le mani non si tiene aperta: l'elenco si rilegge e il dettaglio cade. */
      if (errore?.code === schema.codiceAssente) { chiudiModulo(); ricarica(); }
      ridisegna();
    }
  }

  /*
   * ⛔ ATLAS F2 (24/09/2026) — NON DEPLOYABILE fino a review avversaria e valutazione owner sul 4174.
   *   L'editor della NOTA (voce `NoteEditor` dell'Atlas, `source/atlas.js:37` `editor()`): la riga in fondo porta a
   *   sinistra il conteggio e a destra «Annulla» poi «Salva» con la spunta. Per la decisione Q-10 dell'owner il conteggio
   *   è in PAROLE (quello dell'Atlas è in caratteri) e sta nella riga di stato che il modulo ha già (`notaPiede`), quindi
   *   nessun elemento nuovo: cambia il testo. Si aggiorna mentre si scrive, senza ridisegnare il modulo (il cursore e la
   *   selezione restano dove sono: vedi `costruisciModulo`). Solo la nota: Memoria e Attività sono di un'altra famiglia.
   */
  const contaParoleNelModulo = schema.chiave === 'note';

  /*
   * Dove sta «Nuova nota» (vedi `montaPulsanteNuova`): nella testata della pagina se l'elenco si vede, nella barra in
   * alto se il dettaglio l'ha nascosto. Un nodo solo che si sposta, così i bottoni visibili sono sempre uno.
   */
  function collocaNuova(b) {
    const master = schermo.querySelector('.td-master');
    const intro = schermo.querySelector('.td-intro');
    const topbar = schermo.querySelector('.talos-topbar');
    if (!b || !master || !intro) return;
    const metti = () => {
      const elencoNascosto = master.getClientRects().length === 0;
      if (elencoNascosto && topbar) {
        let strumenti = topbar.querySelector('.td-tools');
        if (!strumenti) { strumenti = nodo(doc, 'div', 'td-tools'); topbar.append(strumenti); }
        if (b.parentNode !== strumenti) strumenti.append(b);
      } else if (b.parentNode !== intro) {
        intro.append(b);
      }
    };
    metti();
    const Osservatore = doc.defaultView?.ResizeObserver;
    if (typeof Osservatore === 'function' && m.nuovaOsservata !== master) {
      m.osservatoreNuova?.disconnect();
      m.osservatoreNuova = new Osservatore(() => collocaNuova(schermo.querySelector('[data-nuova]')));
      m.osservatoreNuova.observe(master);
      m.nuovaOsservata = master;
    }
  }
  function notaPiede() {
    if (!m.modulo) return null;
    const stato = m.modulo.inCorso
      ? traduci('sezioni.voice.saving')
      : (m.modulo.modo === 'crea' ? parole.nonSalvataAncora() : traduci('sezioni.voice.unsavedChanges'));
    return contaParoleNelModulo ? `${contaParole(conteggioParole(m.modulo.valori?.contenuto))} · ${stato}` : stato;
  }

  function nodiModulo(doc2) {
    const mod = m.modulo;
    const titolo = nodo(doc2, 'h2', '', mod.modo === 'crea' ? schema.titoloNuova : schema.titoloModifica);
    const onCambia = contaParoleNelModulo
      ? () => { const riga = schermo.querySelector('.td-detail-footer > .td-save-status'); if (riga) riga.textContent = notaPiede(); if (mod.modo === 'crea') bozzaSalvata?.cambia(mod.valori); }
      : undefined;
    return [titolo, ...costruisciModulo(doc2, { schema, stato: mod, onSalva: salva, onCambia })];
  }

  function azioniModulo(doc2) {
    const mod = m.modulo;
    const salvaBtn = bottone(doc2, mod.inCorso ? traduci('sezioni.voice.saveBusy') : traduci('sezioni.common.save'), { variante: 'primary', esegui: () => salva() });
    salvaBtn.disabled = Boolean(mod.inCorso);
    /* ATLAS F2: nella nota «Annulla» è il bottone di serie dell'Atlas (`button('Annulla',…,'tiny')`, non fantasma) e viene
       PRIMA di «Salva», anche nell'ordine del DOM — l'ordine di lettura e di tabulazione è quello che si vede
       (W3C C27). «Salva» porta la spunta dell'Atlas (`icon('check')`). Le altre sezioni restano com'erano. */
    const annullaBtn = bottone(doc2, traduci('sezioni.common.cancel'), { variante: contaParoleNelModulo ? 'secondary' : 'ghost', esegui: () => { chiudiModulo(); ridisegna(); } });
    annullaBtn.disabled = Boolean(mod.inCorso);
    if (contaParoleNelModulo) {
      salvaBtn.prepend(icona(doc2, 'check'));
      return [annullaBtn, salvaBtn];
    }
    return [salvaBtn, annullaBtn];
  }

  /* ------------------------------------- le azioni ------------------------------------- */

  async function copia(v) {
    const intera = voceIntera(v);
    const testo = `${titoloDi(intera)}\n\n${testoDi(schema, intera)}`.trim();
    /* ⛔ Chi inietta `copia` ha già il SUO messaggio d'esito (`copyText` della app lo mostra da
       solo): aggiungerne un secondo darebbe due toast per un gesto solo — lo stesso difetto delle
       due verità a 170 px di distanza. Il messaggio lo scrive chi fa il lavoro. */
    if (typeof opzioni.copia === 'function') { await opzioni.copia(testo); return; }
    try {
      await globalThis.navigator?.clipboard?.writeText?.(testo);
      avvisa(parole.copiata(), traduci('sezioni.voice.copiedBody', { title: titoloDi(intera) }));
    } catch { avvisa(parole.nonCopiata(), traduci('sezioni.voice.clipboardUnavailable'), { tono: 'errore' }); }
  }

  function esporta(v) {
    const intera = voceIntera(v);
    const nome = `${titoloDi(intera).replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)}.md`;
    esportaTesto(doc, nome, `# ${titoloDi(intera)}\n\n${testoDi(schema, intera)}`);
    avvisa(parole.esportata(), traduci('sezioni.voice.exportedBody', { name: nome }));
  }

  function elimina(v) {
    const intera = voceIntera(v);
    confermaEliminazione({
      schema,
      voce: intera,
      titolo: titoloDi(intera),
      servizio,
      document: doc,
      avvisa,
      ricarica,
      dopo: () => m.voci.delete(String(intera.id)),
    });
  }

  /** Lo stato di un'attività: una porta sua, e un annullamento perché uno stato si disfa. */
  async function cambiaStato(v, nuovo, { conAnnulla = true } = {}) {
    const intera = voceIntera(v);
    const prima = intera?.stato;
    if (!servizio?.cambiaStato || prima === nuovo) return;
    try {
      const dati = await servizio.cambiaStato(intera.id, nuovo);
      const dopo = dati?.[schema.campoRisposta] || null;
      if (dopo?.id) m.voci.set(String(dopo.id), { stato: 'pronto', voce: dopo });
      if (conAnnulla && prima) {
        avvisa(parole.aggiornata(), traduci('sezioni.voice.statusBody', { title: titoloDi(intera), status: parolaStato(nuovo).toLocaleLowerCase(linguaCorrenteDiT()) }), azioneAnnulla(async () => {
          await cambiaStato(intera, prima, { conAnnulla: false });
          avvisa(parole.rimessa(), traduci('sezioni.voice.statusBody', { title: titoloDi(intera), status: parolaStato(prima).toLocaleLowerCase(linguaCorrenteDiT()) }));
        }));
      }
    } catch (errore) {
      avvisa(parole.nonAggiornata(), paroleErroreRete(errore?.code, schema, { azione: traduci('varie.voice.action.changeStatus') }), { tono: 'errore' });
    }
    ricarica();
    ridisegna();
  }

  /**
   * Le azioni di una voce, in UN posto solo: il menu «⋯» della scheda, il tasto destro e il
   * pulsante del dettaglio aprono questo stesso elenco.
   * ⛔ Regola dell'owner del 10/09: più di due azioni su un oggetto ⇒ menu overflow + tasto destro,
   *   mai cinque bottoni affiancati.
   */
  function vociMenu(v) {
    if (!servizio) return [];
    const intera = voceIntera(v);
    const voci = [
      { chiave: 'modifica', etichetta: traduci('sezioni.common.edit'), icona: 'i-edit', aziona: () => apriModulo('modifica', intera) },
    ];
    if (schema.risorsa === 'tasks') {
      for (const stato of STATI_ATTIVITA) {
        if (stato === intera?.stato) continue;
        voci.push({ chiave: `stato-${stato}`, etichetta: traduci('sezioni.voice.markAs', { status: parolaStato(stato) }), icona: stato === 'done' ? 'i-check' : stato === 'doing' ? 'i-clock' : 'i-list', aziona: () => void cambiaStato(intera, stato) });
      }
    }
    voci.push({ chiave: 'copia', etichetta: traduci('sezioni.voice.copyText'), icona: 'i-copy', aziona: () => void copia(intera) });
    if (schema.risorsa === 'notes') voci.push({ chiave: 'esporta', etichetta: traduci('sezioni.voice.exportMarkdown'), icona: 'i-download', aziona: () => esporta(intera) });
    voci.push({ chiave: 'elimina', etichetta: traduci('sezioni.common.delete'), icona: 'i-trash', pericolo: true, separaPrima: true, aziona: () => elimina(intera) });
    return voci;
  }

  function apriMenu(v, dove) {
    const voci = vociMenu(v);
    /* Il menu lo disegna `legacy/app.js` (`apriMenuAzioniLibreria`), lo stesso dell'albero dei file,
       della Libreria e della Ricerca: qui si sa QUALI azioni ha una voce, non come si apre un menu. */
    if (typeof opzioni.onMenu === 'function' && voci.length) opzioni.onMenu(voci, dove);
  }
  /*
   * ⛔ IL TASTO DESTRO SI LEGA UNA VOLTA SOLA, e le sue funzioni invecchiano.
   *   `collegaTastoDestro` si aggancia al PRIMO disegno e non più (ha la sua guardia `collegato`):
   *   passargli direttamente `trovaVoce` e `apriMenu` vorrebbe dire congelare l'elenco e le
   *   iniezioni di quel momento — dopo un ricarico, il tasto destro su una nota NUOVA non
   *   troverebbe niente e il menu non si aprirebbe, in silenzio. Quindi l'aggancio legge dal
   *   magazzino, che ogni disegno aggiorna. È lo stesso difetto della `const` letta in anticipo:
   *   funziona finché nessuno ricarica.
   */
  m.contesto = { trovaVoce: (id) => lista.find((v) => String(v?.id) === String(id)) || null, apriMenu };
  collegaTastoDestro(schermo, {
    trovaVoce: (id) => m.contesto.trovaVoce(id),
    apriMenu: (voce, dove) => m.contesto.apriMenu(voce, dove),
  });
  /*
   * ⛔ BUG-11 (owner 05/10/2026) — IL PULSANTE «Nuova …» SI LEGA UNA VOLTA SOLA, e la sua chiusura invecchia.
   *   `montaPulsanteNuova` crea il bottone al primo disegno e poi lo RIUSA (cerca `:scope > [data-nuova]`,
   *   r.~610): il suo `addEventListener` resta quello del primo giro. Per Memoria e Attività il primo giro
   *   è la passata di CARICAMENTO (`mostra([], { caricamento: true })` di `caricaPannelloMemoria` /
   *   `caricaPannelloAttivita` in legacy/app.js ~6127/~6062), quindi l'`apriModulo` della chiusura vecchia
   *   chiama il `ridisegna` che chiude sull'array VUOTO di allora: ogni click su «Nuovo ricordo»/
   *   «Nuova attività» ridisegna la sezione da zero e la lista sparisce. Per Note il difetto è ritardato:
   *   il primo giro porta i dati veri, ma ogni ricarico sostituisce l'array e il bottone resta fermo al primo.
   *   È lo STESSO difetto del tasto destro qui sopra (`m.contesto`): ciò che si lega una volta sola deve
   *   leggere dal magazzino, che ogni disegno aggiorna. ⇒ `m.giro` è il giro CORRENTE: ogni `scrittura`
   *   lo riscrive e il bottone — legato una volta — vi passa sempre dall'ultima versione, così il modulo
   *   si apre e si ridisegna con l'elenco attuale e la lista resta a schermo.
   */
  m.giro = { apriModulo };

  /* ------------------------------ i pezzi che la config usa ------------------------------ */

  const inModulo = (v) => Boolean(m.modulo) && (v?.__bozza === true || String(m.modulo.id) === String(v?.id));

  return {
    servizio,
    ricarica,
    modulo: m.modulo,
    inModulo,
    voceIntera,
    chiediVoceIntera,
    letturaDi,
    modi: m.modi,
    nodiModulo,
    azioniModulo,
    apriModulo,
    apriMenu,
    cambiaStato,
    titoloDi,
    /** L'elenco che l'impianto riceve: quello vero, più la bozza quando si sta creando. */
    vociConBozza: () => (m.modulo?.modo === 'crea' ? [{ id: BOZZA, __bozza: true, titolo: '', aggiornataAlle: null }, ...lista] : lista),
    /** ⛔ Ogni filtro respinge la bozza, «Tutte» compreso: non è una voce, è un modulo aperto. */
    filtriSenzaBozza: (filtri) => filtri.map((f) => ({ ...f, quando: f.quando ? (v) => !v?.__bozza && f.quando(v) : (v) => !v?.__bozza })),
    adorno: (v, doc2) => (servizio && !v?.__bozza ? bottoneMenu(doc2, titoloDi(voceIntera(v)), (dove) => apriMenu(v, dove)) : null),
    /** La riga «scritta da te / da TALOS», solo quando la GET della voce l'ha davvero portata. */
    origine: (v, doc2) => {
      const parola = parolaOrigine(voceIntera(v)?.origine, schema);
      return parola ? nodo(doc2, 'span', 'td-origine', parola) : null;
    },
    azioniVoce: (v, doc2) => (servizio ? [
      bottone(doc2, traduci('sezioni.common.edit'), { esegui: () => apriModulo('modifica', v) }),
      bottone(doc2, traduci("sezioni.common.allActions"), { esegui: (e) => apriMenu(v, { ancoraEl: e?.currentTarget || null }) }),
    ] : []),
    /**
     * Dopo il montaggio: aggancia la selezione al modulo, o chiude il modulo se la selezione è
     * cambiata sotto (la persona ha aperto un'altra scheda o chiuso il dettaglio).
     * @returns {boolean} vero se serve un secondo giro di disegno
     */
    sincronizza: () => {
      const st = statoSezione(schermo);
      if (!st) return false;
      if (m.selezionaDopo) {
        const esiste = lista.some((v) => String(v?.id) === m.selezionaDopo);
        if (esiste) { st.selezione = m.selezionaDopo; m.selezionaDopo = null; return true; }
      }
      if (!m.modulo) return false;
      const voluta = String(m.modulo.id);
      const corrente = st.selezione === null || st.selezione === undefined ? null : String(st.selezione);
      if (corrente === voluta) return false;
      if (m.modulo.appesa) { chiudiModulo({ tieniBozza: true }); return true; }
      m.modulo.appesa = true;
      st.selezione = voluta;
      return true;
    },
    /**
     * Il pulsante primario «Nuova …» nella testata della sezione, dove lo mette il mockup
     * (`initSection`, riga 6063: `<div class="td-tools">${button(icon('plus')+' '+meta[k].create,
     * 'new','primary')}…`). La testata è del prodotto e `montaSezione` non la tocca — sostituisce
     * `.talos-page` — quindi il pulsante ci sta senza toccare l'impianto.
     * ⛔ Senza sessione o senza rete NON compare: un comando che non può funzionare non si mostra.
     */
    /*
     * ⛔ ATLAS F2 (24/09/2026) — NON DEPLOYABILE fino a review avversaria e valutazione owner sul 4174.
     *   `nellaTesta`: il pulsante va nella testata della PAGINA, a destra del titolo, piccolo e primario — dove lo mette
     *   l'Atlas (`source/atlas.js:146` `pageHeader`, e :148 `button('Nuova nota','new-note','','primary tiny','plus')`).
     *   Owner 29/10/2026 («A · come Note», una testata per tutte le sezioni): anche Memoria e Attività, non più nella barra in alto.
     *   Stesso gestore, stesso stato spento a modulo aperto: cambia il posto e la taglia, non il comportamento.
     */
    /*
     * ⛔ REVIEW AVVERSARIA 24/09 sera (NON DEPLOYABILE fino a review e 4174) — quando la sezione è stretta e c'è un
     *   dettaglio aperto, l'elenco si nasconde (`mockup-td.css:364-368`) e con lui la testata: «Nuova nota» spariva, e
     *   prima di F2 stava nella barra in alto, sempre raggiungibile (regola owner «mai sotto la UI originale»). L'Atlas
     *   non lo dice (le sue pagine non nascondono mai l'elenco). ⇒ SCELTA MIA, per non perdere la funzione, DA
     *   CONFERMARE CON L'OWNER: lo STESSO bottone (un nodo solo, un solo gestore) si sposta nella barra in alto finché
     *   l'elenco è nascosto, e torna nella testata quando riappare. Chi guarda se l'elenco c'è è un ResizeObserver
     *   sull'elenco: la specifica lo fa scattare quando l'elemento passa a `display:none` e quando torna ad avere una
     *   misura (W3C «Resize Observer Module Level 1», ED 22/11/2022; MDN «ResizeObserver», agg. 07/11/2025).
     */
    montaPulsanteNuova: ({ nellaTesta = false } = {}) => {
      let ospite;
      if (nellaTesta) {
        ospite = schermo.querySelector('.td-intro');
        const giaFatto = schermo.querySelector('.td-intro > [data-nuova], .talos-topbar .td-tools > [data-nuova]');
        if (giaFatto || !servizio) {
          if (!servizio) { giaFatto?.remove(); return null; }
          giaFatto.disabled = Boolean(m.modulo);
          collocaNuova(giaFatto);
          return giaFatto;
        }
      } else {
        const topbar = schermo.querySelector('.talos-topbar');
        if (!topbar) return null;
        ospite = topbar.querySelector('.td-tools');
        if (!ospite && servizio) { ospite = nodo(doc, 'div', 'td-tools'); topbar.append(ospite); }
      }
      let b = ospite?.querySelector(':scope > [data-nuova]') || null;
      if (!servizio) { b?.remove(); return null; }
      if (!ospite) return null;
      if (!b) {
        b = nodo(doc, 'button', `talos-button talos-button--primary${nellaTesta ? ' talos-button--sm' : ''}`);
        b.type = 'button';
        b.dataset.nuova = '';
        b.append(icona(doc, 'plus'), nodo(doc, 'span', '', schema.titoloNuova));
        /* BUG-11 (05/10/2026): il bottone si crea una volta sola e il suo listener invecchia — passa
           dal giro corrente del magazzino (`m.giro`, scritto a ogni `scrittura`), non dalla chiusura
           di questo giro, che dopo un ricarico porta l'array del suo tempo e svuota la lista. */
        b.addEventListener('click', () => m.giro.apriModulo('crea'));
        /* riga 21 (04/11/2026): il bottone nasce una volta e il ramo «già fatto» qui sopra non passa dalla riga che riscrive la parola;
           cambiata la lingua stando sulla pagina, si ridice da solo (un ascolto per bottone). Misurato nel browser: restava «Nuova nota». */
        const bottone = b;
        doc.documentElement?.addEventListener?.(EVENTO_LINGUA, () => {
          const s = bottone.querySelector(':scope > span');
          if (s && s.textContent !== schema.titoloNuova) s.textContent = schema.titoloNuova;
        });
        ospite.append(b);
      }
      b.disabled = Boolean(m.modulo);
      /* Revisione UX del 04/11/2026, riga 21: il bottone nasce una volta; la sua parola si riscrive a ogni giro (cambio di lingua) */
      const parola = b.querySelector(':scope > span');
      if (parola && parola.textContent !== schema.titoloNuova) parola.textContent = schema.titoloNuova;
      if (nellaTesta) collocaNuova(b);
      return b;
    },
    /** «Note / Dettaglio» diventa «Note / Modifica» mentre si scrive, come nel mockup. */
    parolaTesta: (nome) => {
      const testa = schermo.querySelector('.td-detail-head > span:first-child');
      if (!testa) return;
      /* ⛔ «Nuova voce» era una parola di sistema: chi guarda sta scrivendo una NOTA, non «una
         voce». Il nome lo porta lo schema, che è lo stesso del pulsante da cui si è arrivati. */
      if (m.modulo) testa.textContent = `${nome} / ${m.modulo.modo === 'crea' ? schema.titoloNuova : traduci('sezioni.common.edit')}`;
    },
    notaPiede,
  };
}

/**
 * Il giro completo di una sezione scrivibile: monta, aggancia il modulo, e se qualcosa è cambiato
 * rimonta una volta sola. ⛔ La ricorsione finisce sempre: al secondo giro la selezione combacia.
 */
function montaScrivibile(schermo, scrivi, config, ridisegna) {
  const quante = montaSezione(schermo, config);
  scrivi.montaPulsanteNuova({ nellaTesta: Boolean(config.nuovaNellaTesta) });
  scrivi.parolaTesta(config.nome);
  if (scrivi.sincronizza()) return ridisegna();
  return quante;
}

/* ------------------------------------------------------------------------------------ NOTE */

export function montaNote(schermo, note, opzioni = {}) {
  /*
   * ⛔ `cerca` arrivava da `#cercaNota`, il campo che stava nella pagina vecchia: adesso il campo di
   *   ricerca è dentro la sezione e lo stato della ricerca vive lì, quindi un ridisegno NON lo
   *   azzera più. Il parametro resta accettato — la firma non cambia — e vale come ricerca iniziale.
   */
  const { cerca = '', onCopia = null, adesso = new Date() } = opzioni;
  const avvisa = notificatore(opzioni);
  const lista = Array.isArray(note) ? note : [];
  const ridisegna = () => montaNote(schermo, note, opzioni);
  const scrivi = scrittura(schermo, { schema: SCHEMI.note, lista, opzioni, ridisegna });
  const magazzino = magazzinoScrittura(schermo);
  return montaScrivibile(schermo, scrivi, {
    chiave: 'note',
    nome: traduci('sezioni.notes.name'),
    icona: 'sticky-note',
    famiglia: 'td-note',
    sostantivo: 'nota',
    nuovaNellaTesta: true, // ATLAS F2: «Nuova nota» nella testata della pagina (vedi `montaPulsanteNuova`)
    voci: scrivi.vociConBozza(),
    stato: { errore: opzioni.errore || null, caricamento: Boolean(opzioni.caricamento) },
    caricando: traduci('sezioni.notes.loading'),
    onAggiorna: opzioni.onAggiorna,
    eliminaInBlocco: scrivi.servizio?.eliminaInBlocco,
    onBatchCompletato: scrivi.ricarica,
    // Una sola famiglia di note sul disco: nessun filtro finto per riempire la riga.
    filtri: scrivi.filtriSenzaBozza([{ id: 'tutte', etichetta: traduci('sezioni.common.filterAllF') }]),
    queryIniziale: cerca,
    idDi: (n) => n?.id ?? titoloNota(n),
    titoloDi: (n) => (n?.__bozza ? SCHEMI.note.titoloNuova : titoloNota(n)),
    quandoDi: (n) => n?.aggiornataAlle ?? n?.quando ?? n?.creataAlle ?? n?.createdAt ?? null,
    cercaIn: (n) => `${n?.titolo ?? ''} ${n?.contenuto ?? ''}`,
    /* Revisione UX del 04/11/2026, riga 23: il conteggio sta UNA volta, sotto il titolo (`sommarioStato`); la testa dice solo ciò che succede */
    sommarioBarra: (_n, { errore, caricamento }) => (errore ? traduci('sezioni.notes.unavailable') : caricamento ? traduci('sezioni.notes.loading') : ''),
    /* ⛔ I due sommari contano l'elenco VERO: la bozza è un modulo aperto, non una nota. */
    sommarioStato: (visibili) => (visibili === lista.length ? sommarioNote(lista.length) : traduci('sezioni.notes.filteredOfTotal', { shown: sommarioNote(visibili), total: sommarioNote(lista.length) })),
    scheda: (n, { doc, icona: ic }) => ({
      alto: [ic('doc'), nodo(doc, 'span', '', traduci('sezioni.notes.card.kind'))],
      corpo: [nodo(doc, 'p', 'td-excerpt', anteprima(n?.contenuto))],
      basso: [
        /* ATLAS F2 (NON DEPLOYABILE fino a review e 4174): la data col suo orologio, come il piede della card dell'Atlas
           (`source/atlas.js:36` `noteCard`: `icon('clock')` + data). Il secondo pezzo resta il dato vero di oggi (le
           parole): la «Nota locale» dell'Atlas non ha una sorgente ed è la NC-05, che decide l'owner. */
        (() => { const q = nodo(doc, 'span', 'td-card-quando'); q.append(ic('clock'), nodo(doc, 'span', '', quandoNota(n?.aggiornataAlle ?? n?.creataAlle, adesso) || traduci('sezioni.notes.card.noDate'))); return q; })(),
        nodo(doc, 'span', '', contaParole(conteggioParole(n?.contenuto))),
      ],
      adorno: scrivi.adorno(n, doc),
    }),
    dettaglio: (n, { doc, etichetta }) => {
      if (scrivi.inModulo(n)) return scrivi.nodiModulo(doc);
      scrivi.chiediVoceIntera(n);
      const intera = scrivi.voceIntera(n);
      const pezzi = [
        meta(doc, [etichetta(traduci('sezioni.notes.detail.kind')), nodo(doc, 'span', '', quandoNota(intera?.aggiornataAlle ?? intera?.creataAlle, adesso) || traduci('sezioni.common.dateNotRecordedLower')), scrivi.origine(n, doc)]),
        nodo(doc, 'h2', '', titoloNota(intera)),
      ];
      /*
       * ⛔ ORDINE DELL'OWNER: «le note, se sono markdown, devono essere renderizzate in markdown».
       *   Il formato NON sta nell'elenco (rapporto backend §6): arriva con la GET della voce, e
       *   finché non è arrivato il testo si mostra com'è scritto invece di indovinare. È la stessa
       *   regola della Libreria — un interruttore con una scelta sola non è un interruttore.
       */
      pezzi.push(...montaTestoVoce(doc, {
        testo: intera?.contenuto,
        formato: intera?.formato,
        titoloGiaDetto: titoloNota(intera),
        rendiMarkdown: opzioni.rendiMarkdown,
        modo: magazzino.modi.get(String(n?.id ?? '')) || null,
        onModo: (modo) => magazzino.modi.set(String(n?.id ?? ''), modo),
      }));
      return pezzi;
    },
    azioniDettaglio: (n, { doc }) => {
      if (scrivi.inModulo(n)) return scrivi.azioniModulo(doc);
      const azioni = scrivi.azioniVoce(n, doc);
      /* Senza rete restano le due azioni che vivono nel browser e non promettono niente al server. */
      if (azioni.length) return azioni;
      return [
        bottone(doc, traduci('sezioni.common.copy'), { esegui: () => onCopia?.(n) }),
        bottone(doc, traduci('sezioni.common.export'), {
          esegui: () => {
            esportaTesto(doc, `${titoloNota(n).replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)}.md`, `# ${titoloNota(n)}\n\n${n?.contenuto ?? ''}`);
            avvisa(messaggiVoce(SCHEMI.note).esportata(), traduci('sezioni.notes.exportedBody', { title: titoloNota(n) }));
          },
        }),
      ];
    },
    notaPiede: () => scrivi.notaPiede() || traduci('sezioni.notes.footerNote'),
    vuoto: { titolo: traduci('sezioni.notes.empty.title'), testo: traduci('sezioni.notes.empty.text') },
  }, ridisegna);
}

/* --------------------------------------------------------------------------------- MEMORIA */

/* ⛔ Le etichette dei filtri si leggono a ogni disegno (funzione), non alla creazione del modulo: seguono il cambio di lingua. */
const generiFiltro = () => [
  ['tutti', traduci('sezioni.common.filterAllF'), null],
  ['preference', traduci('sezioni.memory.filter.preferences'), 'preference'],
  ['project_fact', traduci('sezioni.memory.filter.facts'), 'project_fact'],
  ['procedure', traduci('sezioni.memory.filter.procedures'), 'procedure'],
  ['policy_note', traduci('sezioni.memory.filter.rules'), 'policy_note'],
];

export function aggiornaPaginaMemoria(schermo, memorie, opzioni = {}) {
  const avvisa = notificatore(opzioni);
  const lista = Array.isArray(memorie) ? memorie : [];
  const ridisegna = () => aggiornaPaginaMemoria(schermo, memorie, opzioni);
  const scrivi = scrittura(schermo, { schema: SCHEMI.memory, lista, opzioni, ridisegna });
  return montaScrivibile(schermo, scrivi, {
    chiave: 'memoria',
    nome: traduci('sezioni.memory.name'),
    icona: 'book-marked',
    famiglia: 'td-memory',
    sostantivo: 'ricordo',
    nuovaNellaTesta: true, // owner 29/10/2026 («A · come Note»): «Nuovo ricordo» a destra del titolo, come «Nuova nota»
    voci: scrivi.vociConBozza(),
    stato: { errore: opzioni.errore || null, caricamento: Boolean(opzioni.caricamento) },
    caricando: traduci('sezioni.memory.loading'),
    onAggiorna: opzioni.onAggiorna,
    eliminaInBlocco: scrivi.servizio?.eliminaInBlocco,
    onBatchCompletato: scrivi.ricarica,
    filtri: scrivi.filtriSenzaBozza(generiFiltro().map(([id, etichetta, genere]) => ({ id, etichetta, quando: genere ? (m) => m?.genere === genere : null }))),
    idDi: (m) => m?.id,
    titoloDi: (m) => (m?.__bozza ? SCHEMI.memory.titoloNuova : testiMemoria(m).titolo),
    quandoDi: (m) => m?.aggiornataAlle ?? null,
    cercaIn: (m) => `${testiMemoria(m).titolo} ${testiMemoria(m).contenuto} ${genereMemoria(m?.genere).testo}`,
    /* Revisione UX del 04/11/2026, riga 23: il conteggio sta UNA volta, sotto il titolo (`sommarioStato`); la testa dice solo ciò che succede */
    sommarioBarra: (_n, { errore, caricamento }) => (errore ? traduci('sezioni.memory.unavailable') : caricamento ? traduci('sezioni.memory.loading') : ''),
    sommarioStato: (visibili) => (visibili === lista.length ? contaRicordi(lista.length) : traduci('sezioni.common.shownOfTotal', { shown: visibili, total: contaRicordi(lista.length) })),
    scheda: (m, { doc, icona: ic, etichetta }) => {
      const g = genereMemoria(m?.genere);
      const segno = nodo(doc, 'span', 'td-memory-mark');
      segno.append(ic(g.icona));
      return {
        /* ⛔ Il genere si dice UNA volta: il segno col simbolo, e l'etichetta col tono. Scriverlo
           anche come testo in mezzo ai due («Regola  [Regola]») era un doppione visto nella foto. */
        alto: [segno, etichetta(g.testo, g.tono || 'accent')],
        corpo: [nodo(doc, 'p', 'td-excerpt', anteprima(testiMemoria(m).contenuto))],
        /* Nella scheda la data e basta: l'ora intera sta nel dettaglio e qui si troncava. */
        basso: [nodo(doc, 'span', '', dataBreve(m?.aggiornataAlle) || traduci('sezioni.common.dateNotRecorded'))],
        adorno: scrivi.adorno(m, doc),
      };
    },
    dettaglio: (m, { doc, etichetta }) => {
      if (scrivi.inModulo(m)) return scrivi.nodiModulo(doc);
      scrivi.chiediVoceIntera(m);
      const intera = scrivi.voceIntera(m);
      const t = testiMemoria(intera);
      const g = genereMemoria(intera?.genere);
      return [
        /* ⛔ L'origine era un `h3 Origine` col valore grezzo (`persona`/`modello`) scritto sotto:
           un nome di campo a schermo. Adesso è una parola, accanto alla data, dove la si legge. */
        meta(doc, [etichetta(g.testo, g.tono || 'accent'), nodo(doc, 'span', '', t.aggiornata || traduci('sezioni.common.dateNotRecordedLower')), scrivi.origine(m, doc)]),
        nodo(doc, 'h2', '', t.titolo),
        nodo(doc, 'div', 'td-prose', t.contenuto),
      ];
    },
    azioniDettaglio: (m, { doc }) => {
      if (scrivi.inModulo(m)) return scrivi.azioniModulo(doc);
      const azioni = scrivi.azioniVoce(m, doc);
      if (azioni.length) return azioni;
      return [bottone(doc, traduci('sezioni.common.copy'), {
        esegui: async () => {
          const t = testiMemoria(m);
          try { await navigator.clipboard.writeText(`${t.titolo}\n\n${t.contenuto}`); avvisa(messaggiVoce(SCHEMI.memory).copiata(), traduci('sezioni.voice.copiedBody', { title: t.titolo })); }
          catch { avvisa(traduci('sezioni.memory.copyFailed'), traduci('sezioni.common.noClipboardAccess')); }
        },
      })];
    },
    notaPiede: () => scrivi.notaPiede() || traduci('sezioni.memory.footerNote'),
    vuoto: { titolo: traduci('sezioni.memory.empty.title'), testo: traduci('sezioni.memory.empty.text') },
  }, ridisegna);
}

/* -------------------------------------------------------------------------------- ATTIVITA' */

export function aggiornaPaginaAttivita(schermo, attivita, opzioni = {}) {
  const lista = Array.isArray(attivita) ? attivita : [];
  const ridisegna = () => aggiornaPaginaAttivita(schermo, attivita, opzioni);
  const scrivi = scrittura(schermo, { schema: SCHEMI.tasks, lista, opzioni, ridisegna });
  return montaScrivibile(schermo, scrivi, {
    chiave: 'attivita',
    nome: traduci('sezioni.tasks.name'),
    icona: 'list-todo',
    famiglia: 'td-task',
    sostantivo: 'attività',
    nuovaNellaTesta: true, // owner 29/10/2026 («A · come Note»): «Nuova attività» a destra del titolo, come «Nuova nota»
    voci: scrivi.vociConBozza(),
    stato: { errore: opzioni.errore || null, caricamento: Boolean(opzioni.caricamento) },
    caricando: traduci('sezioni.tasks.loading'),
    onAggiorna: opzioni.onAggiorna,
    eliminaInBlocco: scrivi.servizio?.eliminaInBlocco,
    onBatchCompletato: scrivi.ricarica,
    filtri: scrivi.filtriSenzaBozza([
      { id: 'tutte', etichetta: traduci('sezioni.common.filterAllF') },
      { id: 'todo', etichetta: traduci('sezioni.tasks.status.todo'), quando: (a) => a?.stato === 'todo' },
      { id: 'doing', etichetta: traduci('sezioni.tasks.status.doing'), quando: (a) => a?.stato === 'doing' },
      { id: 'done', etichetta: traduci('sezioni.tasks.filter.done'), quando: (a) => a?.stato === 'done' },
    ]),
    idDi: (a) => a?.id,
    titoloDi: (a) => (a?.__bozza ? SCHEMI.tasks.titoloNuova : testiAttivita(a).titolo),
    quandoDi: (a) => a?.aggiornataAlle ?? null,
    cercaIn: (a) => `${testiAttivita(a).titolo} ${testiAttivita(a).descrizione} ${statoAttivita(a?.stato).testo}`,
    /* Revisione UX del 04/11/2026, riga 23: il conteggio sta UNA volta, sotto il titolo (`sommarioStato`); la testa dice solo ciò che succede */
    sommarioBarra: (_n, { errore, caricamento }) => (errore ? traduci('sezioni.tasks.unavailable') : caricamento ? traduci('sezioni.tasks.loading') : ''),
    sommarioStato: (visibili) => (visibili === lista.length ? contaAttivita(lista.length) : traduci('sezioni.common.shownOfTotal', { shown: visibili, total: contaAttivita(lista.length) })),
    scheda: (a, { doc, icona: ic, etichetta }) => {
      const s = statoAttivita(a?.stato);
      const t = testiAttivita(a);
      /*
       * ⛔⛔ LA CASELLA TORNA A ESSERE UN COMANDO. Fino all'11/09 qui c'era un SEGNO `aria-hidden`
       *   e il commento diceva «`/tasks` è solo GET: una casella premibile prometterebbe una
       *   scrittura che non esiste». Da stanotte quella scrittura esiste
       *   (`POST …/tasks/:id/stato`), quindi la casella si preme davvero — con il suo toast e il
       *   suo «Annulla», perché uno stato è la cosa più reversibile che ci sia.
       * ⛔ `role="checkbox"` e non un bottone qualunque: dice fatta/non fatta, e lo stato in mezzo
       *   («In corso») si sceglie nel dettaglio, dove ci sono tutte e tre le caselle.
       */
      const fatta = a?.stato === 'done';
      const segno = nodo(doc, 'button', 'td-task-toggle');
      segno.type = 'button';
      segno.dataset.fatta = String(fatta);
      if (scrivi.servizio && !a?.__bozza) {
        segno.setAttribute('role', 'checkbox');
        segno.setAttribute('aria-checked', String(fatta));
        segno.setAttribute('aria-label', fatta ? traduci("sezioni.tasks.card.reopenLabel", { title: t.titolo }) : traduci("sezioni.tasks.card.markDoneLabel", { title: t.titolo }));
        segno.addEventListener('click', (e) => { e.stopPropagation(); void scrivi.cambiaStato(a, fatta ? 'todo' : 'done'); });
      } else {
        segno.disabled = true;
        segno.setAttribute('aria-hidden', 'true');
        segno.tabIndex = -1;
      }
      if (fatta) segno.append(ic('check'));
      const menu = scrivi.adorno(a, doc);
      const adorni = nodo(doc, 'span', 'td-task-adorni');
      adorni.append(segno, ...(menu ? [menu] : []));
      return {
        dati: { done: String(fatta), comandabile: String(Boolean(scrivi.servizio)) },
        alto: [etichetta(s.testo, s.tono || ''), ...(a?.priorita === 'high' ? [nodo(doc, 'span', 'td-priority', traduci('sezioni.tasks.card.highPriority'))] : [])],
        corpo: [nodo(doc, 'p', 'td-excerpt', anteprima(t.descrizione, 130) || traduci('sezioni.tasks.row.noDescription'))],
        basso: [
          nodo(doc, 'span', '', prioritaAttivita(a?.priorita)),
          nodo(doc, 'span', '', dataBreve(a?.aggiornataAlle) || traduci('sezioni.common.dateNotRecorded')),
        ],
        adorno: adorni,
      };
    },
    dettaglio: (a, { doc, etichetta }) => {
      if (scrivi.inModulo(a)) return scrivi.nodiModulo(doc);
      scrivi.chiediVoceIntera(a);
      const intera = scrivi.voceIntera(a);
      const s = statoAttivita(intera?.stato);
      const t = testiAttivita(intera);
      const pezzi = [
        meta(doc, [etichetta(s.testo, s.tono || ''), nodo(doc, 'span', '', prioritaAttivita(intera?.priorita)), nodo(doc, 'span', '', t.aggiornata || traduci('sezioni.common.dateNotRecordedLower')), scrivi.origine(a, doc)]),
        nodo(doc, 'h2', '', t.titolo),
      ];
      if (scrivi.servizio) {
        pezzi.push(nodo(doc, 'h3', '', traduci('sezioni.tasks.detail.status')));
        pezzi.push(costruisciStatoAttivita(doc, { stato: intera?.stato, onScegli: (nuovo) => void scrivi.cambiaStato(a, nuovo) }));
      }
      pezzi.push(nodo(doc, 'h3', '', traduci('sezioni.tasks.detail.description')));
      pezzi.push(nodo(doc, 'div', 'td-prose', t.descrizione || traduci('sezioni.tasks.row.noDescription')));
      return pezzi;
    },
    azioniDettaglio: (a, { doc }) => {
      if (scrivi.inModulo(a)) return scrivi.azioniModulo(doc);
      const azioni = scrivi.azioniVoce(a, doc);
      return azioni.length ? azioni : null;
    },
    /* ⛔ VISTO NELLA FOTO: qui c'era «Le attività vivono in .tasks-store/», e l'introduzione due
       centimetri più in su dice già la stessa identica frase. Due volte la stessa cosa nella stessa
       schermata non è ridondanza innocua: è spazio tolto a ciò che non è ancora stato detto. */
    notaPiede: () => scrivi.notaPiede() || traduci('sezioni.tasks.footerNote'),
    vuoto: { titolo: traduci('sezioni.tasks.empty.title'), testo: traduci('sezioni.tasks.empty.text') },
  }, ridisegna);
}

/* --------------------------------------------------------------------------------- LIBRERIA */

/* ATLAS F3: per il tasto destro sulla card, registrato UNA volta per schermata, le voci e l'apertura del menu più
   recenti (ogni aggiornamento della pagina le rifà). */
const ULTIMA_LIBRERIA = new WeakMap();

export function aggiornaPaginaLibreria(schermo, voci, opzioni = {}) {
  const avvisa = notificatore(opzioni);
  const sessionId = opzioni.sessionId || '';
  const servizioVero = opzioni.azioni || azioniLibreria({ sessionId });
  const eliminaInBlocco = sessionId && typeof opzioni.rete?.post === 'function'
    ? (ids) => opzioni.rete.post(`/api/v1/sessions/${encodeURIComponent(sessionId)}/library/batch`, { azione: 'elimina', ids })
    : null;
  /*
   * ⛔ LOTTO E, l'annullamento del mockup su un'azione VERA.
   *   La rinomina è l'unica scrittura reversibile che il server offre: si rinomina di nuovo col
   *   nome di prima. Quindi, invece di una conferma davanti, un toast dietro con «Annulla» —
   *   NN/g e Joel Pascual, 11/09/2026. L'eliminazione resta con la sua conferma, perché il
   *   server cancella il file davvero e non c'è nessun cestino.
   *   Il punto d'innesto è l'iniezione `azioni` che `creaLibraryRow` già accetta: non una riga
   *   nuova dentro la riga della Libreria, che non è mia da riscrivere.
   */
  /*
   * ⛔⛔ 11/09/2026 — IL DETTAGLIO NON MOSTRAVA IL FILE. Foto dell'owner sul 4174: nome, tre
   *   metadati, «Azioni sul file» e un riquadro. Del file, niente. Owner: «il file non viene
   *   visualizzato come nel mockup, sia renderizzato che in versione testuale».
   *   Il mockup lo fa in due punti (riga 6078, il `<pre>` del dettaglio; riga 6309 `fileCover`, la
   *   resa per tipo): qui i due modi stanno su un interruttore, e il come sta in
   *   `libreria-anteprima.js`. Qui resta la sola COLLA fra i dati e l'impianto, come per le altre.
   */
  const magazzinoFile = magazzinoFileLibreria(schermo);
  /*
   * ⭐⭐⭐ BC-38 — DOVE VIVE e CHI L'HA FATTO. La lettura è PURA e vive in `libreria.js` accanto
   *   alla riga: qui resta la sola colla, come per ogni altra sezione.
   * ⛔ `nomeSessione` è iniettato da chi ha l'elenco vivo delle sessioni (la app). Assente ⇒ si
   *   usa il nome congelato nel `meta.json` al momento della scrittura, e se manca anche quello
   *   il nome leggibile ricavato dall'id: mai un identificatore grezzo come testo principale.
   */
  const prov = (v) => provenienzaVoceLibreria(v, { nomeSessione: opzioni.nomeSessione });
  const ridisegna = () => aggiornaPaginaLibreria(schermo, voci, opzioni);
  const leggiFile = typeof opzioni.leggiFile === 'function' ? opzioni.leggiFile : lettoreFileLibreria(sessionId);
  const servizio = servizioVero && {
    ...servizioVero,
    rinomina: async (id, nome) => {
      const prima = (Array.isArray(voci) ? voci : []).find((v) => v?.id === id);
      const nomeVecchio = testiVoceLibreria(prima).nome;
      const esito = await servizioVero.rinomina(id, nome);
      if (esito?.ok && nomeVecchio && nomeVecchio !== nome) {
        avvisa(traduci('sezioni.library.toast.renamed'), traduci('sezioni.library.toast.renamedBody', { previous: nomeVecchio, current: nome }), azioneAnnulla(async () => {
          const indietro = await servizioVero.rinomina(id, nomeVecchio);
          if (indietro?.ok) opzioni.onCambiata?.();
        }));
      }
      return esito;
    },
  };
  /*
   * ⛔ «Apri» è la rotta POST `/library/:voceId/apri` del 10/09, la stessa del menu «⋯»: il
   *   pannello del contenuto non ne inventa una seconda. E se il server dice di no, l'esito si
   *   VEDE — un bottone che sembra aver funzionato è peggio di uno che dice perché non ha.
   */
  async function apriConSistema(v) {
    const esito = await servizioVero.apri(v?.id);
    if (!esito?.ok) avvisa(traduci('sezioni.library.toast.notOpened'), esito?.motivo || traduci('sezioni.library.server.noReply'), { tono: 'errore' });
  }
  /*
   * F5 File reader (26/09/2026) — il dettaglio mostra il file col LETTORE, lo stesso della scheda File del rail
   *   (`components/lettore/`): quattro famiglie di formati invece del solo testo. La app inietta ciò che vive in lei
   *   (`opzioni.lettore`: blocco di codice della chat, caricatore delle rese Office, copia con conferma); senza, il
   *   dettaglio resta l'anteprima di prima (`montaAnteprimaFile`), che è anche ciò che provano i test senza browser.
   * ⛔ Il dettaglio si ridisegna per intero a ogni `disegna` (filtro, spunta, «Espandi»): il lettore si TIENE per voce
   *   nel magazzino dello schermo, o ogni ridisegno rileggerebbe il file dal server. Cambia la voce, o il file cambia
   *   nome o data ⇒ il lettore vecchio si smonta e se ne fa uno nuovo.
   * ⛔ Il suo menu «⋯» porta solo «Copia il testo»: le azioni sul file stanno nella riga qui sotto, e due menu con le
   *   stesse voci nello stesso pannello sono una scelta in più senza una cosa in più.
   */
  function lettoreDellaVoce(v, doc, versione = null) {
    const iniezione = opzioni.lettore;
    if (!iniezione || typeof iniezione.crea !== 'function' || !sessionId || !v?.id) return null;
    // la sessione nella chiave: la Libreria è per progetto, e due progetti possono avere una voce con lo stesso id e nome
    const chiave = `${sessionId}|${v.id}|${testiVoceLibreria(v).nome}|${v?.aggiornatoIl ?? ''}|${versione ?? ''}|${magazzinoFile.revisioni?.get(v.id) ?? 0}`;
    const tenuto = magazzinoFile.lettore;
    if (tenuto?.chiave === chiave) return tenuto.istanza;
    tenuto?.istanza?.distruggi?.();
    const istanza = iniezione.crea({
      doc,
      fonte: fonteDaLibreria({ sessionId, voce: v, nome: testiVoceLibreria(v).nome, ...(versione ? { versione } : {}) }),
      apriFuori: servizioVero?.apri ? () => { void apriConSistema(v); } : undefined,
    });
    istanza?.elemento?.classList?.add('td-lettore-libreria');
    magazzinoFile.lettore = istanza ? { chiave, istanza } : null;
    return istanza;
  }
  /*
   * ⭐ 24/10/2026 — LE VERSIONI DI UN ARTEFATTO nel dettaglio (owner: «vedere e ripristinare», «si tengono tutte»; bozzetto
   *   approvato). Solo per gli artefatti (HTML generati) con più di una versione: per tutto il resto il dettaglio resta
   *   com'era («semplice a primo sguardo»). L'elenco si legge una volta per voce e data (`aggiornatoIl`: una versione nuova la
   *   cambia); la versione che si sta guardando vive nel magazzino dello schermo, così un ridisegno non la perde.
   * ⛔ «Ripristina» non riscrive la storia: il server aggiunge una versione nuova col contenuto scelto.
   */
  const versioniDi = (magazzinoFile.versioni ??= new Map());
  const versioneVista = (magazzinoFile.versioneVista ??= new Map());
  /* ⛔ Dopo un ripristino l'elenco NON si ricarica (`onCambiata` lo svuota e lo rilegge, e il dettaglio aperto restava quello di
     prima: misurato il 24/10 con la prova ARTEFATTI-VERSIONI-02). Una revisione per voce, dentro le chiavi delle versioni e del
     lettore, basta a rileggere ciò che è cambiato: l'elenco delle versioni e il contenuto, che ora è la versione ripristinata. */
  const revisioni = (magazzinoFile.revisioni ??= new Map());
  /* l'elemento dell'elenco non porta `mediaType` (solo `fileType`, e un HTML è un «document»): la pagina si riconosce dal nome */
  const eArtefatto = (v) => v?.origine === 'generated' && (/\.html?$/iu.test(testiVoceLibreria(v).nome) || /^text\/html\b/u.test(v?.mediaType ?? '')) && Boolean(sessionId);
  const chiaveVersioni = (v) => `${v.id}|${v?.aggiornatoIl ?? ''}|${revisioni.get(v.id) ?? 0}`;
  const indirizzoVersioni = (v) => `/api/v1/sessions/${encodeURIComponent(sessionId)}/library/${encodeURIComponent(v.id)}/versions`;
  function caricaVersioni(v) {
    const chiave = chiaveVersioni(v);
    if (versioniDi.has(chiave)) return;
    versioniDi.set(chiave, { caricamento: true });
    void (async () => {
      try {
        const r = await globalThis.fetch(indirizzoVersioni(v), { credentials: 'same-origin' });
        const corpo = await r.json().catch(() => null);
        if (!r.ok) throw new Error(corpo?.error?.message || `HTTP ${r.status}`);
        versioniDi.set(chiave, { versioni: Array.isArray(corpo?.data?.versioni) ? corpo.data.versioni : [] });
      } catch (errore) {
        versioniDi.set(chiave, { errore: errore instanceof Error ? errore.message : String(errore) });
      }
      ridisegna();
    })();
  }
  /* revisione a blocco 3 (24/10/2026, S4): «Today 10:42», «Yesterday 16:20» come il bozzetto approvato (prima la data intera, e la
     banda andava su tre righe); più indietro, giorno e mese (l'anno solo se è un altro). `inFrase` per la banda «Stai guardando…» */
  const quandoVersione = (iso, { inFrase = false, adesso = new Date() } = {}) => {
    const d = new Date(iso ?? '');
    if (!Number.isFinite(d.getTime())) return '';
    const lingua = linguaCorrenteDiT();
    const time = new Intl.DateTimeFormat(lingua, { hour: '2-digit', minute: '2-digit' }).format(d);
    const ieri = new Date(adesso); ieri.setDate(ieri.getDate() - 1);
    if (d.toDateString() === adesso.toDateString()) return traduci(inFrase ? 'sezioni.library.versions.todayInline' : 'sezioni.library.versions.today', { time });
    if (d.toDateString() === ieri.toDateString()) return traduci(inFrase ? 'sezioni.library.versions.yesterdayInline' : 'sezioni.library.versions.yesterday', { time });
    const date = new Intl.DateTimeFormat(lingua, { day: 'numeric', month: 'short', ...(d.getFullYear() === adesso.getFullYear() ? {} : { year: 'numeric' }), hour: '2-digit', minute: '2-digit' }).format(d);
    return inFrase ? traduci('sezioni.library.versions.dateInline', { date }) : date;
  };
  function sezioneVersioni(v, doc, versioni) {
    const vista = versioneVista.get(v.id) ?? null;
    const ultima = versioni[versioni.length - 1]?.n;
    const sezione = nodo(doc, 'section', 'td-lib-versioni');
    sezione.setAttribute('aria-label', traduci('sezioni.library.versions.title'));
    sezione.append(nodo(doc, 'h4', '', traduci('sezioni.library.versions.title')));
    for (const ver of [...versioni].reverse()) {
      const riga = nodo(doc, 'button', 'td-lib-versione');
      riga.type = 'button';
      riga.dataset.versione = String(ver.n);
      if ((vista ?? ultima) === ver.n) riga.setAttribute('aria-current', 'true');
      const sotto = ver.ripristinoDi ? traduci('sezioni.library.versions.restoredFrom', { n: ver.ripristinoDi })
        : ver.sessionNome ? traduci('sezioni.library.versions.fromChat', { chat: ver.sessionNome }) : '';
      const quando = [quandoVersione(ver.creataIl), ver.modello ? String(ver.modello).split('/').pop() : ''].filter(Boolean).join(' · ');
      const testo = nodo(doc, 'span', '', quando);
      if (sotto) testo.append(nodo(doc, 'small', '', sotto));
      riga.append(nodo(doc, 'b', '', `v${ver.n}`), testo, ver.n === ultima ? nodo(doc, 'span', 'td-lib-versione-ultima', traduci('sezioni.library.versions.latest')) : nodo(doc, 'span', ''));
      riga.addEventListener('click', () => {
        if (ver.n === ultima) versioneVista.delete(v.id); else versioneVista.set(v.id, ver.n);
        ridisegna();
      });
      sezione.append(riga);
    }
    return sezione;
  }
  function bandaVersione(v, doc, ver) {
    const banda = nodo(doc, 'div', 'td-lib-banda');
    banda.setAttribute('role', 'status');
    banda.append(nodo(doc, 'span', 'talos-grow', traduci('sezioni.library.versions.looking', { n: ver.n, when: quandoVersione(ver.creataIl, { inFrase: true }) })));
    const ripristina = nodo(doc, 'button', 'talos-button talos-button--primary talos-button--sm', traduci('sezioni.library.versions.restore'));
    ripristina.type = 'button';
    ripristina.dataset.azione = 'ripristina-versione';
    ripristina.addEventListener('click', async () => {
      ripristina.disabled = true;
      try {
        const r = await globalThis.fetch(`${indirizzoVersioni(v)}/${ver.n}/restore`, { method: 'POST', credentials: 'same-origin' });
        const corpo = await r.json().catch(() => null);
        if (!r.ok) throw new Error(corpo?.error?.message || `HTTP ${r.status}`);
        versioneVista.delete(v.id);
        revisioni.set(v.id, (revisioni.get(v.id) ?? 0) + 1);
        dimenticaAnteprime(sessionId); // l'anteprima della card è quella della versione di prima
        ridisegna();
      } catch (errore) {
        ripristina.disabled = false;
        avvisa(traduci('sezioni.library.versions.restore'), traduci('sezioni.library.versions.restoreFailed', { message: errore instanceof Error ? errore.message : String(errore) }), { tono: 'errore' });
      }
    });
    const torna = nodo(doc, 'button', 'talos-button talos-button--ghost talos-button--sm', traduci('sezioni.library.versions.backToLatest'));
    torna.type = 'button';
    torna.addEventListener('click', () => { versioneVista.delete(v.id); ridisegna(); });
    banda.append(ripristina, torna);
    return banda;
  }
  /*
   * ATLAS F3 (27/09/2026) — i «⋯» della card, e il tasto destro sulla card, aprono il menu della riga VERA che il
   *   dettaglio ospita: così «Rinomina» ed «Elimina», che lavorano in linea dentro quella riga, accadono dove si vedono.
   *   Se il dettaglio non è su questa voce lo si apre prima, con lo stesso clic che farebbe la persona (il ridisegno è
   *   sincrono: subito dopo, la riga c'è). Il menu si ancora ai «⋯» della card NUOVA, perché quella di prima il ridisegno
   *   l'ha sostituita.
   */
  function apriMenuDellaVoce(v, ancora) {
    if (typeof opzioni.onMenu !== 'function' || !v?.id) return;
    const sezione = schermo.querySelector('.td-section[data-section="libreria"]');
    const cardDi = () => [...(sezione?.querySelectorAll('.td-card') ?? [])].find((c) => c.dataset.item === String(v.id));
    const card = cardDi();
    if (card && card.dataset.selected !== 'true') card.querySelector('.td-card-open')?.click();
    const riga = sezione?.querySelector('.td-detail .td-riuso-riga > .talos-list-row');
    const voci = riga?.vociMenu?.();
    if (!voci?.length) return;
    /* ⛔ Revisione Codex 27/09, rilievo 1: sotto 850 px di sezione, col dettaglio aperto, l'elenco è `display:none`
       (`mockup-td.css`, container query) e i puntini della card hanno un rettangolo nullo: il menu finiva fuori schermo.
       Si ancora al primo che si VEDE — i puntini della card, poi «Tutte le azioni» nel piede del dettaglio. */
    const siVede = (el) => Boolean(el?.isConnected) && el.getBoundingClientRect().width > 0;
    const ancoraVisibile = [cardDi()?.querySelector('.td-lib-menu'), sezione?.querySelector('.td-detail .td-riuso-riga [data-azione="menu"]'), ancora?.ancoraEl]
      .find(siVede) ?? null;
    opzioni.onMenu(voci, (ancora?.ancoraEl || !siVede(cardDi())) && ancoraVisibile ? { ancoraEl: ancoraVisibile } : ancora);
  }
  ULTIMA_LIBRERIA.set(schermo, { voci: Array.isArray(voci) ? voci : [], apriMenuDellaVoce });
  if (!schermo.dataset.menuContestualeLibreria) {
    schermo.dataset.menuContestualeLibreria = 'si';
    schermo.addEventListener('contextmenu', (e) => {
      const card = e.target.closest?.('.td-section[data-section="libreria"] .td-card');
      if (!card) return;
      const ultima = ULTIMA_LIBRERIA.get(schermo);
      const v = ultima?.voci.find((x) => String(x?.id) === card.dataset.item);
      if (!v) return;
      e.preventDefault();
      ultima.apriMenuDellaVoce(v, { x: e.clientX, y: e.clientY });
    });
  }
  return montaSezione(schermo, {
    chiave: 'libreria',
    nome: traduci('sezioni.library.name'),
    icona: 'library',
    famiglia: 'td-document',
    sostantivo: 'file',
    contaVoci: contaFile,
    voci: Array.isArray(voci) ? voci : [],
    stato: { errore: opzioni.errore || null, caricamento: Boolean(opzioni.caricamento), avviso: opzioni.avviso || null }, // riga 22: «apri una sessione» è un avviso, non un errore
    caricando: traduci('sezioni.library.loading'),
    /* Revisione Codex 27/09, rilievo 9: un file cambiato FUORI da TALOS (Mostra nella cartella) non cambia la sua data nella
       Libreria, quindi la sua anteprima in memoria resterebbe quella vecchia. «Aggiorna» è il gesto di chi vuole la verità:
       dimentica le anteprime di questa sessione. */
    onAggiorna: typeof opzioni.onAggiorna === 'function' ? () => { dimenticaAnteprime(sessionId); opzioni.onAggiorna(); } : opzioni.onAggiorna,
    eliminaInBlocco,
    onBatchCompletato: opzioni.onCambiata || opzioni.onAggiorna,
    filtri: [
      { id: 'tutte', etichetta: traduci('sezioni.common.filterAllM') },
      { id: 'uploaded', etichetta: traduci('sezioni.library.filter.uploaded'), quando: (v) => v?.origine === 'uploaded' },
      { id: 'generated', etichetta: traduci('sezioni.library.filter.generated'), quando: (v) => v?.origine === 'generated' },
    ],
    idDi: (v) => v?.id,
    titoloDi: (v) => testiVoceLibreria(v).nome,
    quandoDi: (v) => v?.aggiornatoIl ?? null,
    cercaIn: (v) => `${testiVoceLibreria(v).nome} ${tipoVoceLibreria(v?.fileType).testo} ${origineVoceLibreria(v?.origine)}`,
    sommarioBarra: (n, { errore, caricamento }) => (errore ? traduci('sezioni.library.unavailable') : caricamento ? traduci('sezioni.library.loading') : traduci('sezioni.library.topbarSummary', { count: contaFile(n) })),
    /*
     * ⛔⛔⛔ ATLAS F3 (27/09/2026) — LA CARD È QUELLA DEL MOBILE. Owner: «le carte devono essere identiche alla versione
     *   mobile, non negoziabile». Riferimento `TalosMobileLibraryFileTile.vue` (ramo `lane/talos-mobile-allineamento`):
     *   in alto l'anteprima a tutta larghezza, sotto il nome (al massimo due righe) e la riga «Generato · EXT», i tre
     *   puntini in basso a destra FUORI dal bottone che apre. La parte pura e l'anteprima stanno in `libreria-scheda.js`.
     * ⛔ Data e cartella NON stanno più nella card (owner 27/09, supera Q-09/BC-38 per la card): restano nel dettaglio.
     */
    filtriATendina: true,
    scheda: (v, { doc, icona, etichetta, vista }) => {
      /* La vista a ELENCO resta quella di prima (owner 27/09: «solo le card»): stessi pezzi di sempre. */
      if (vista === 'elenco') {
        const tipo = tipoVoceLibreria(v?.fileType);
        const t = testiVoceLibreria(v);
        const copertina = nodo(doc, 'div', 'td-file-preview');
        copertina.dataset.kind = estensioneFile(t.nome).toLowerCase();
        copertina.append(nodo(doc, 'strong', '', estensioneFile(t.nome)), nodo(doc, 'span', '', t.nome));
        return {
          alto: [icona(tipo.icona), nodo(doc, 'span', '', tipo.testo), etichetta(origineVoceLibreria(v?.origine), v?.origine === 'generated' ? 'accent' : '')],
          corpo: [copertina],
          /* ⭐ BC-38, owner: «nella card/riga SOLO la cartella» — nella riga dell'elenco vale ancora. */
          basso: [
            nodo(doc, 'span', '', t.dataBreve),
            ...(prov(v).cartellaBreve ? [nodo(doc, 'span', '', traduci('sezioni.library.row.inFolder', { folder: prov(v).cartellaBreve }))] : []),
          ],
        };
      }
      const menu = nodo(doc, 'button', 'td-lib-menu');
      menu.type = 'button';
      menu.setAttribute('aria-label', traduci("sezioni.common.actionsFor", { name: testiVoceLibreria(v).nome }));
      menu.setAttribute('aria-haspopup', 'menu');
      menu.append(iconaSprite(doc, 'i-more'));
      menu.addEventListener('click', (e) => { e.stopPropagation(); apriMenuDellaVoce(v, { ancoraEl: menu }); });
      /* La spunta del cerchio di selezione (lucide `Check`, come il mobile) è un elemento vero, non un disegno del CSS:
         la colora il testo-sull'accento del tema, e compare solo sulla card scelta. `display: contents` sul contenitore:
         spunta e puntini si posizionano sulla card. */
      const adorni = nodo(doc, 'span', 'td-lib-adorni');
      const spunta = nodo(doc, 'span', 'td-lib-spunta');
      spunta.setAttribute('aria-hidden', 'true');
      spunta.append(iconaSprite(doc, 'i-check'));
      adorni.append(spunta, ...(typeof opzioni.onMenu === 'function' ? [menu] : []));
      return {
        dati: { forma: 'mobile' },
        alto: [creaAnteprimaScheda(doc, v, { sessionId, indirizzoFile: indirizzoFileLibreria })],
        basso: [creaRigaDettaglio(doc, v)],
        adorno: adorni,
      };
    },
    /*
     * ATLAS F3 (27/09/2026, owner: «schema Atlas, dati di oggi») — il dettaglio prende la composizione di `page-detail`
     *   (`atlas.js` `case'library'`): una testata col riquadro del tipo, il nome e l'origine (al posto di «Demo»), poi il
     *   contenuto, poi le righe etichetta/valore (`.spec-row`), e in fondo «Copia percorso» + «Tutte le azioni»
     *   (`azioniDettaglio`). Il nome grande sparisce: è già in testata.
     */
    dettaglio: (v, { doc, etichetta }) => {
      const t = testiVoceLibreria(v);
      const testata = nodo(doc, 'header', 'td-lib-testata');
      const sinistra = nodo(doc, 'span', 'td-lib-testata-nome');
      sinistra.append(nodo(doc, 'span', 'td-lib-simbolo', presentazioneFileLibreria(t.nome, v?.mediaType).estensione), nodo(doc, 'strong', '', t.nome));
      testata.append(sinistra, etichetta(origineVoceLibreria(v?.origine), v?.origine === 'generated' ? 'accent' : ''));
      const pezzi = [testata];
      /* 24/10/2026: le versioni di un artefatto, sotto la testata (bozzetto approvato) */
      let versioneGuardata = null;
      if (eArtefatto(v)) {
        const stato = versioniDi.get(chiaveVersioni(v));
        if (!stato) caricaVersioni(v);
        else if (stato.errore) pezzi.push(nodo(doc, 'p', 'td-subtle', traduci('sezioni.library.versions.loadFailed', { message: stato.errore })));
        else if (stato.versioni?.length > 1) {
          pezzi.push(sezioneVersioni(v, doc, stato.versioni));
          const n = versioneVista.get(v.id);
          const ver = n ? stato.versioni.find((x) => x.n === n) : null;
          if (ver) { versioneGuardata = ver.n; pezzi.push(bandaVersione(v, doc, ver)); }
        }
      }
      /*
       * ⛔ IL CONTENUTO STA SOPRA LE AZIONI. Una persona apre un file per LEGGERLO: le cinque cose
       *   che gli si possono fare vengono dopo aver visto che cos'è. (Nel mockup le azioni stanno
       *   addirittura nel piede del pannello, sotto tutto — riga 6083.)
       */
      const lettore = lettoreDellaVoce(v, doc, versioneGuardata);
      if (lettore) {
        // ATLAS F3: il contenuto è il corpo (`.doc-body`), senza titoletto — l'Atlas non ne ha uno.
        pezzi.push(lettore.elemento);
      } else {
        pezzi.push(...montaAnteprimaFile(v, {
          doc,
          magazzino: magazzinoFile,
          ridisegna,
          opzioni: {
            leggiFile,
            rendiMarkdown: opzioni.rendiMarkdown,
            onApri: servizioVero?.apri ? apriConSistema : undefined,
          },
        }));
      }
      /*
       * ⭐⭐⭐ BC-38 (12/09/2026), owner: «nel dettaglio sidebar anche da chi sono stati creati e da
       *   quale sessione». Qui c'era una frase segnaposto — «Il file vive in .harness-ui-library/,
       *   dentro il progetto» — che diceva la stessa cosa per TUTTI i file e non serviva a nessuno:
       *   è la cartella interna, uguale per ogni voce, e non si può né incollare né riconoscere.
       *   La stessa frase sta già due volte nella pagina (introduzione e stato vuoto).
       * ⛔ `dl.td-andata` e non tre paragrafi: è la griglia etichetta/valore che la Ricerca
       *   approfondita usa già (`ricerca-dettaglio.js`, `vistaAndata`), e il suo `dd` ha già
       *   `overflow-wrap: anywhere` — cioè esattamente ciò che serve a un percorso lungo.
       * ⛔ Il percorso NON si accorcia: si manda a capo. Un percorso con i puntini non si incolla,
       *   e questo valore esiste per essere copiato (VS Code, «Copy Breadcrumbs Path»).
       */
      /* ATLAS F3 (27/09/2026): le righe `.spec-row` dell'Atlas («Cartella», «Dimensione»), coi dati veri di oggi e senza
         titoletto: Cartella · Creato da · Sessione · Aggiornato. La data sta qui perché dalla card è uscita (owner 27/09).
         Resta un `<dl>`: etichetta e valore sono una coppia anche per chi legge con uno screen reader. */
      const p = prov(v);
      const righe = nodo(doc, 'dl', 'td-lib-righe');
      const rigaKV = (etichettaTesto, valore) => {
        if (!valore) return;
        const riga = nodo(doc, 'div', 'td-lib-riga');
        const dd = nodo(doc, 'dd', '');
        dd.append(typeof valore === 'string' ? doc.createTextNode(valore) : valore);
        riga.append(nodo(doc, 'dt', '', etichettaTesto), dd);
        righe.append(riga);
      };
      if (p.cartella) {
        /*
         * ⛔ VISTO NELLA FOTO (01/… dark, 12/09): il percorso andava a capo in mezzo a una parola
         *   — «…Desktop.harnes / s-ui-library…» — perché `overflow-wrap: anywhere` spezza dove
         *   capita. Spezzare DOPO un separatore è l'unico punto in cui un percorso resta leggibile.
         * ⛔ `<wbr>` e non un carattere invisibile infilato nel testo: `<wbr>` è a larghezza zero e
         *   NON entra in ciò che si copia, quindi il valore resta incollabile carattere per
         *   carattere in Esplora file. `overflow-wrap: anywhere` resta nel CSS come rete: un
         *   segmento più largo della colonna (una cartella con un nome lunghissimo) deve comunque
         *   stare dentro, non sfondare il pannello.
         */
        const codice = nodo(doc, 'code', 'td-percorso');
        codice.dataset.cartella = p.cartella;
        const segmenti = p.cartella.split(/(?<=[\\/])/u);
        segmenti.forEach((segmento, i) => {
          codice.append(doc.createTextNode(segmento));
          if (i < segmenti.length - 1) codice.append(doc.createElement('wbr'));
        });
        rigaKV(traduci('sezioni.library.detail.folder'), codice);
      } else {
        /* ⛔ Stato onesto: la rotta non lo manda (server più vecchio del pannello). Si dice dov'è
           la cartella, che resta vero, invece di mostrare un percorso inventato. */
        rigaKV(traduci('sezioni.library.detail.folder'), traduci('sezioni.library.detail.folderNotRecorded')); // PO-26 (24/09): non più dentro il progetto
      }
      rigaKV(traduci('sezioni.library.detail.createdBy'), `${p.creatoDa.chi}, ${p.creatoDa.dettaglio}`);
      if (p.sessione) {
        const nome = p.sessione.nome || nomeLeggibileSessione(p.sessione.id);
        if (typeof opzioni.onApriSessione === 'function') {
          /* ⛔ VISTO NELLA FOTO: l'incavo del bottone spingeva il nome 10px più a destra di
             «Percorso» e «Creato da», e una colonna di valori fuori squadra si legge come un
             errore. `td-vai-sessione` lo riporta in riga (mockup-td.css). */
          const vai = nodo(doc, 'button', 'talos-button talos-button--ghost talos-button--sm td-vai-sessione', nome);
          vai.type = 'button';
          vai.dataset.azione = 'apri-sessione';
          vai.setAttribute('aria-label', traduci("sezioni.library.detail.openConversationLabel", { name: nome }));
          /* ⛔ `({id, nome})` e non due argomenti: è la STESSA forma che la Ricerca approfondita
             già riceve (`legacy/app.js:5295`, `onApriSessione: ({ id }) => passaASessione(id)`).
             Due firme diverse per la stessa iniezione sarebbero due cose da tenere allineate. */
          vai.addEventListener('click', () => opzioni.onApriSessione({ id: p.sessione.id, nome }));
          rigaKV(traduci('sezioni.library.detail.session'), vai);
        } else {
          /* ⛔ Senza chi la sappia aprire NON si disegna un bottone: sarebbe una promessa vuota
             (stessa regola della riga, che non disegna le azioni senza sessione). */
          rigaKV(traduci('sezioni.library.detail.session'), nome);
        }
      } else {
        rigaKV(traduci('sezioni.library.detail.session'), traduci('sezioni.library.detail.sessionNotRecorded'));
      }
      rigaKV(traduci('sezioni.library.detail.updated'), t.aggiornata || traduci('sezioni.common.dateNotRecorded'));
      pezzi.push(righe);
      return pezzi;
    },
    /*
     * ATLAS F3 — il piede del dettaglio (`page-detail footer` dell'Atlas: «Copia titolo», per l'owner «Copia percorso»),
     *   più «Tutte le azioni»: la riga VERA della Libreria, ospitata e compatta, con la sua rinomina in linea, la conferma
     *   d'eliminazione e l'esito (10/09: rifarla vorrebbe dire due copie da tenere allineate).
     * ⛔ Nel menu di QUESTA riga «Copia percorso» non c'è: sta già come bottone accanto, e riga e menu nello stesso posto
     *   hanno intersezione vuota (owner 13/09). Il menu della CARD, invece, la porta: lì è l'unica strada.
     */
    azioniDettaglio: (v, { doc }) => {
      const pezzi = [];
      const p = prov(v);
      if (p.percorso && typeof opzioni.copia === 'function') {
        const copia = nodo(doc, 'button', 'talos-button talos-button--secondary talos-button--sm');
        copia.type = 'button';
        copia.dataset.azione = 'copia-percorso-dettaglio';
        copia.append(iconaSprite(doc, 'i-copy'), doc.createTextNode(traduci("sezioni.library.action.copyPath")));
        copia.setAttribute('aria-label', traduci("sezioni.library.action.copyPathLabel", { name: testiVoceLibreria(v).nome }));
        copia.addEventListener('click', () => { void opzioni.copia(p.percorso); });
        pezzi.push(copia);
      }
      const ospite = nodo(doc, 'div', 'td-riuso-riga');
      const riga = creaLibraryRow(v, {
        document: doc,
        aperta: true,
        sessionId,
        azioni: servizio,
        onCambiata: opzioni.onCambiata,
        onMenu: typeof opzioni.onMenu === 'function'
          ? (voci, ancora) => opzioni.onMenu(voci.filter((voce) => voce.chiave !== 'copia-percorso'), ancora)
          : null,
        nomeSessione: opzioni.nomeSessione,
        copia: opzioni.copia,
      });
      riga.querySelector('[data-azione="menu"]')?.prepend(doc.createTextNode(traduci("sezioni.common.allActions")));
      ospite.append(riga);
      pezzi.push(ospite);
      return pezzi;
    },
    vuoto: { titolo: traduci('sezioni.library.empty.title'), testo: traduci('sezioni.library.empty.text') },
  });
}

/* ---------------------------------------------------------------------------------- RICERCA */

/*
 * ⛔⛔ 11/09/2026, lotto L7 — LA SEZIONE AVEVA UN ELENCO E NESSUN DENTRO.
 *
 *   Fino a stasera qui c'erano due frasi false e una promessa vuota:
 *     · «Il rapporto è stato scritto in .harness-ui-research/» — in quella cartella c'è SOLO la
 *       scheda della ricerca; il testo è una voce di Libreria (`research-orchestrator.mjs:132`);
 *     · «Da qui non si consultano ancora» — e infatti il dettaglio mostrava tre metadati;
 *     · «Conclusa» su una ricerca che non aveva prodotto nessun rapporto.
 *   Il guasto completo, con la catena dei cinque difetti che lo produce, sta in
 *   `.claude/DISEGNO-RICERCA-APPROFONDITA-2026-09-11.md` §1-§2.
 *
 * ⛔ Adesso la rotta manda ANCHE `reportLibraryId`, `motivo`, `conclusaAlle`, `padreId`, `nome` e
 *   `ultimoMessaggio`, e gli stati sono otto invece di cinque. Le parole, i verdetti, il bilancio
 *   e le esportazioni vivono in `ricerca-dettaglio.js`: qui resta la sola COLLA fra i dati e
 *   l'impianto elenco+dettaglio, come per le altre cinque sezioni.
 *
 * ⛔ Il ripiego su `titolo` resta: una sezione che legge un solo nome mostrerebbe «Ricerca senza
 *   domanda» su tutto l'archivio il giorno in cui la rotta cambia parola.
 */

/** Copia negli appunti: quella della app quando c'è, altrimenti quella del browser. */
function copiatore(opzioni) {
  if (typeof opzioni?.copia === 'function') return opzioni.copia;
  return (testo) => globalThis.navigator?.clipboard?.writeText?.(testo);
}

/**
 * ⭐⭐⭐ L5 (12/09/2026) — LA PORTA DI RETE DELLA RICERCA APPROFONDITA.
 *
 * ⛔ La forma delle rotte sta QUI, una volta sola, come `servizioVoci` per Note/Attività/Memoria:
 *   nessun indirizzo ricostruito dentro un gestore di click. `rete` sono le funzioni della app
 *   (`apiPost`/`apiDelete`/`apiGet`), che aprono già la busta `{ok,data}` e lanciano un `Error`
 *   con `.code` — e il `.code` è l'unica parte VERA che esce da un 400/404/409, perché il
 *   messaggio lo riscrive `public-problem.mjs`.
 * ⛔ Senza sessione o senza rete torna `null`, e le quattro voci di menu non si disegnano: un
 *   comando che non può funzionare non si mostra.
 * ⛔ Le tre azioni mandano il corpo `{}`: la rotta rifiuta con 400 QUALUNQUE chiave (allowlist
 *   vuota, `http-app.mjs:1416-1436`), e `{}` è la forma che il contratto dichiara lecita.
 */
export function servizioRicerche({ sessionId, rete } = {}) {
  if (!sessionId || typeof rete?.post !== 'function' || typeof rete?.elimina !== 'function') return null;
  const base = `/api/v1/sessions/${encodeURIComponent(sessionId)}/research`;
  const voceUrl = (id) => `${base}/${encodeURIComponent(String(id ?? ''))}`;
  return {
    leggi: typeof rete.leggi === 'function' ? (id) => rete.leggi(voceUrl(id)) : null,
    pausa: (id) => rete.post(`${voceUrl(id)}/pausa`, {}),
    ripresa: (id) => rete.post(`${voceUrl(id)}/ripresa`, {}),
    riverifica: (id) => rete.post(`${voceUrl(id)}/riverifica`, {}),
    elimina: (id) => rete.elimina(voceUrl(id)),
    eliminaInBlocco: (ids) => rete.post(`${base}/batch`, { azione: 'elimina', ids }),
  };
}

export function aggiornaPaginaRicerca(schermo, ricerche, opzioni = {}) {
  const elenco = Array.isArray(ricerche) ? ricerche : [];
  const magazzino = magazzinoRicerche(schermo);
  const avvisa = notificatore(opzioni);
  const copia = copiatore(opzioni);
  const ridisegna = () => aggiornaPaginaRicerca(schermo, ricerche, opzioni);
  const trovaVoce = (id) => elenco.find((r) => String(r?.id) === String(id)) || null;
  /*
   * ⛔ Il rapporto si legge dalla rotta che ESISTE GIÀ: `GET /library/:voceId/file` (la stessa che
   *   scarica un file della Libreria, `http-app.mjs:2023`). Quindi al chiamante basta passare
   *   `sessionId` — nessuna rotta nuova, nessun secondo modo di leggere lo stesso file.
   *   Chi vuole leggerlo in un altro modo (un test, il laboratorio) passa `leggiRapporto` e vince.
   * ⛔ Se non arriva né l'uno né l'altro NON si finge un'attesa: il dettaglio lo dice.
   */
  const leggiRapporto = typeof opzioni.leggiRapporto === 'function' ? opzioni.leggiRapporto
    : (opzioni.sessionId ? async (voce) => {
      const indirizzo = indirizzoFileLibreria(opzioni.sessionId, voce?.reportLibraryId);
      if (!indirizzo) throw new Error(traduci('sezioni.research.reportError.noReport'));
      const risposta = await fetch(indirizzo);
      if (!risposta.ok) throw new Error(traduci('sezioni.research.reportError.notOpening', { status: risposta.status }));
      return risposta.text();
    } : null);

  function letturaDi(voce) {
    const chiave = String(voce?.reportLibraryId ?? '');
    return chiave ? magazzino.rapporti.get(chiave) || null : null;
  }
  /* ⛔ 12/09 (foto del 4174): la scheda del dettaglio è la SECONDA strada per arrivare al testo di
     una ricerca — è lì che vive `contenutoRespinto`, cioè quello che il cancello di consegna ha
     rifiutato e che in Libreria non arriva mai. Il menu e il pannello la devono vedere. */
  function dettaglioDi(voce) {
    return magazzino.dettagli.get(String(voce?.id ?? '')) || null;
  }

  /* ------------------------------------ L5 (12/09): le quattro azioni di scrittura ------------ */

  const servizio = servizioRicerche({ sessionId: opzioni.sessionId, rete: opzioni.rete });
  /* ⛔ Il dettaglio si legge dalla rotta di L5 quando c'è, e si può scavalcare (test, laboratorio):
     stessa iniezione di `leggiRapporto`, così il banco non finge una rete. */
  const leggiDettaglio = typeof opzioni.leggiDettaglio === 'function' ? opzioni.leggiDettaglio
    : (servizio?.leggi ? async (voce) => (await servizio.leggi(voce?.id))?.ricerca ?? null : null);

  /**
   * Ricarica l'elenco. `onAggiorna` è la via vera (la app rifà la GET); `ridisegna` è il ripiego
   * per il laboratorio e per i test, dove nessuno ricarica niente.
   * ⛔ Si fa SEMPRE, anche dopo un errore: uno schermo che mostra lo stato di prima di un rifiuto
   *   è la stessa bugia che questo lotto sta togliendo.
   */
  function ricarica() {
    if (typeof opzioni.onAggiorna === 'function') return opzioni.onAggiorna();
    return ridisegna();
  }

  /**
   * ⛔⛔ LA RISPOSTA DELL'AZIONE È LA VOCE AGGIORNATA (contratto L5 §4.3), e si scrive **subito**
   *   nella riga che la persona sta guardando invece di aspettare il giro di ricarica: senza,
   *   fra il «fatto» del messaggio e il ridisegno c'è una finestra in cui il timbro dice ancora
   *   lo stato vecchio. Il ricaricamento resta, ed è quello che comanda.
   * ⛔ Si scrive nello STESSO oggetto che l'elenco tiene (`Object.assign`): una copia nuova non
   *   sarebbe quella che `montaSezione` ridisegna.
   */
  function aggiornaVoceInElenco(aggiornata) {
    if (!aggiornata?.id) return;
    const vecchia = trovaVoce(aggiornata.id);
    if (vecchia) Object.assign(vecchia, aggiornata);
    /* La scheda intera appena letta vale anche come dettaglio: niente seconda GET. */
    magazzino.dettagli.set(String(aggiornata.id), { stato: 'pronto', ricerca: aggiornata });
  }

  function guasto(errore, azione) {
    avvisa(traduci('sezioni.common.failed'), paroleErroreRicerca(errore?.code, azione), { tono: 'errore' });
  }

  /*
   * ⛔⛔⛔ LA PAUSA È UNA RICHIESTA, NON UN FATTO — contratto L5 §4.3, verbatim: «Il frontend non
   *   deve promettere "in pausa" sulla risposta: deve mostrare ciò che la voce dice». Il passaggio
   *   a «in pausa» avviene al punto sicuro, perché in mezzo c'è del denaro. ⇒ il messaggio dice
   *   quello che lo `stato` della voce dice DAVVERO, e sono due frasi diverse.
   */
  async function pausa(voce) {
    try {
      const dati = await servizio.pausa(voce?.id);
      aggiornaVoceInElenco(dati?.ricerca);
      avvisa(dati?.ricerca?.stato === 'paused' ? traduci('sezioni.research.toast.paused') : traduci('sezioni.research.toast.pauseRequested'),
        dati?.ricerca?.stato === 'paused'
          ? traduci('sezioni.research.toast.pausedBody')
          : traduci('sezioni.research.toast.pauseRequestedBody'));
    } catch (errore) { guasto(errore, 'pausa'); }
    ricarica();
  }

  async function riprendi(voce) {
    try {
      const dati = await servizio.ripresa(voce?.id);
      aggiornaVoceInElenco(dati?.ricerca);
      avvisa(traduci('sezioni.research.toast.resumed'), traduci('sezioni.research.toast.resumedBody'));
    } catch (errore) { guasto(errore, 'ripresa'); }
    ricarica();
  }

  /*
   * ⛔⛔ LA RI-VERIFICA ESCE IN RETE e può durare: apre fino a venti pagine, una alla volta. Quindi
   *   si dichiara PRIMA («sto rileggendo…»), si apre la vista Fonti dove l'esito comparirà, e si
   *   ridisegna subito — altrimenti la persona preme e non succede niente per mezzo minuto.
   * ⛔ L'esito NON è persistito dal server (rapporto L5 §6.2): vive qui, nel magazzino dello
   *   schermo, e sparisce alla prossima apertura. Detto qui perché nessuno lo scambi per un dato
   *   salvato — «l'esito dell'ultima ri-verifica con la data» è ancora da fare.
   */
  async function riverifica(voce) {
    const id = String(voce?.id);
    magazzino.viste.set(id, 'fonti');
    magazzino.riverifiche.set(id, { stato: 'in-corso' });
    ridisegna();
    /*
     * ⛔⛔ TROVATO GUARDANDO LE FOTO (12/09, `riverifica-dark-1440` e `riverifica_no-light-1440`):
     *   il toast ripeteva PAROLA PER PAROLA la frase che il pannello aveva appena scritto, e per
     *   giunta ci finiva sopra — il messaggio copriva l'esito che annunciava. Due volte la stessa
     *   cosa non è il doppio dell'informazione: è metà dello schermo in meno.
     * ⇒ Il messaggio si manda SOLO quando quella ricerca non è quella aperta nel dettaglio, cioè
     *   quando l'azione è partita dal tasto destro su una scheda e l'esito non si vedrebbe da
     *   nessuna parte. Quando il pannello c'è, l'annuncio lo fa lui: è un `role="status"`, che
     *   WCAG 2.2 SC 4.1.3 considera proprio l'annuncio dell'esito di un'azione.
     */
    const aperta = String(statoSezione(schermo)?.selezione ?? '') === id;
    try {
      const dati = await servizio.riverifica(id);
      magazzino.riverifiche.set(id, { stato: 'pronto', esito: dati?.riverifica || null });
      if (!aperta) avvisa(traduci('sezioni.research.toast.sourcesReread'), frasiRiverifica(dati?.riverifica));
    } catch (errore) {
      const parole = paroleErroreRicerca(errore?.code, 'riverifica');
      magazzino.riverifiche.set(id, { stato: 'errore', errore: parole });
      if (!aperta) avvisa(traduci('sezioni.common.failed'), parole, { tono: 'errore' });
    }
    ridisegna();
  }

  /*
   * ⛔⛔⛔ L'ELIMINAZIONE È IRREVERSIBILE, E LA CONSEGUENZA È DOPPIA. NN/g «Confirmation Dialogs
   *   Can Prevent User Errors» (letta il 12/09/2026): la conferma serve alle azioni con
   *   conseguenze gravi, deve dire con precisione che cosa sta per succedere, e i pulsanti devono
   *   nominare l'azione invece di rispondere «sì/no».
   * ⛔ «e il rapporto in Libreria» non è una frase di colore: `elimina()` dell'orchestratore
   *   cancella PRIMA la voce di Libreria e poi la cartella della ricerca
   *   (`research-orchestrator.mjs:1083-1094`). Verificato nel codice, non dedotto dal nome.
   * ⛔ Niente toast con «Annulla», e non per dimenticanza: l'annullamento sostituisce la conferma
   *   quando l'azione si può disfare, e questa no — non c'è un cestino, e il rapporto se n'è
   *   andato con la cartella.
   */
  function elimina(voce) {
    const titolo = frasiVoce(voce).domanda;
    /* ⛔ VISTO NELLA FOTO (`elimina-light-1024`): una domanda lunga occupava tre righe della modale
       e spingeva la conseguenza — la riga che conta — sotto il bordo dell'attenzione. Si cita
       quanto basta a riconoscere quale ricerca è, non tutto il testo. */
    const citato = titolo.length > 110 ? `${titolo.slice(0, 110).trimEnd()}…` : titolo;
    confermaModale({
      document: schermo.ownerDocument || globalThis.document,
      titolo: traduci("sezioni.research.delete.title"),
      domanda: traduci('sezioni.research.delete.question', { title: citato }),
      conseguenza: traduci('sezioni.research.delete.consequence'),
      etichettaConferma: traduci('sezioni.research.menu.delete'),
      onConferma: async () => {
        try {
          await servizio.elimina(voce?.id);
          const dove = elenco.findIndex((r) => String(r?.id) === String(voce?.id));
          if (dove >= 0) elenco.splice(dove, 1);
          /* ⛔ Il dettaglio aperto era QUELLO: lasciarlo aperto mostrerebbe una scheda di una cosa
             che non esiste più. Si chiude, e l'elenco torna quello vero. */
          const st = statoSezione(schermo);
          if (st && String(st.selezione) === String(voce?.id)) st.selezione = null;
          magazzino.dettagli.delete(String(voce?.id));
          magazzino.riverifiche.delete(String(voce?.id));
          avvisa(traduci('sezioni.research.toast.deleted'), traduci('sezioni.research.toast.deletedBody', { title: titolo }));
        } catch (errore) { guasto(errore, 'elimina'); }
        ricarica();
      },
    });
  }

  /*
   * ⭐⭐⭐ LA SUITE DI ESPORTAZIONI — ordine dell'owner del 12/09: «completa».
   *
   * ⛔ SI APRE UN LINK, NON SI FA UN `fetch`: la rotta risponde con `Content-Disposition:
   *   attachment`, cioè dice già al browser di salvare invece di navigare (MDN, letta il
   *   12/09/2026). Passare da `fetch` + `Blob` vorrebbe dire tenere in memoria un PDF intero per
   *   riottenere ciò che il browser fa da solo, e perdere la barra dei download.
   * ⛔ `download` SENZA valore, e non è una dimenticanza: quando l'intestazione porta un `filename`
   *   quello **vince** sull'attributo (MDN, stesso giorno) ⇒ un nome messo qui sarebbe ignorato dal
   *   server e creduto da noi. Il nome lo decide chi scrive il file.
   * ⛔ IL 409 NON SI RAGGIUNGE quasi mai, perché le uscite che il server rifiuterebbe sono già
   *   SPENTE nel pannello, con scritto il motivo (`esportazioniRicerca`). Resta un caso che non
   *   copro: se il record sparisse fra l'apertura del pannello e il clic, il browser aprirebbe la
   *   busta JSON invece di scaricare. Dichiarato nel rapporto, non nascosto.
   */
  async function esportazioni(voce) {
    const doc = schermo.ownerDocument || globalThis.document;
    /*
     * ⛔⛔ LA SCHEDA SI LEGGE PRIMA DI APRIRE IL PANNELLO, e non è un'ottimizzazione al contrario.
     *   Dal tasto destro su una scheda dell'elenco il dettaglio non è mai stato chiesto: senza
     *   questa riga il pannello elencherebbe undici uscite giudicate su ciò che l'ELENCO sa, e
     *   l'elenco non porta né `contenutoRespinto` né le affermazioni ⇒ su una ricerca respinta
     *   spegnerebbe tutto tranne la copia, cioè rifarebbe il difetto della foto un livello più in
     *   basso. Il menu può permettersi di essere approssimativo (dice solo «c'è qualcosa»); un
     *   elenco di undici righe con i motivi accanto no.
     * ⛔ Una volta sola: il magazzino tiene la scheda, e il secondo clic non richiede niente.
     */
    const id = String(voce?.id ?? '');
    if (id && !dettaglioDi(voce) && typeof leggiDettaglio === 'function') {
      magazzino.dettagli.set(id, { stato: 'caricando' });
      try {
        const ricerca = await leggiDettaglio(voce);
        magazzino.dettagli.set(id, ricerca ? { stato: 'pronto', ricerca } : { stato: 'errore', errore: traduci('sezioni.research.detailUnavailable') });
      } catch (errore) {
        magazzino.dettagli.set(id, { stato: 'errore', errore: errore?.message || traduci('sezioni.common.reasonNotRecorded') });
      }
      ridisegna();
    }
    const elenco = esportazioniRicerca(voce, letturaDi(voce), dettaglioDi(voce));
    apriModale(traduci('sezioni.research.exportTitle'), montaPannelloEsportazioni(doc, elenco, {
      onScegli: (uscita) => { chiudiModale(); esegui(voce, uscita); },
    }), { document: doc });
  }

  function esegui(voce, uscita) {
    if (uscita.chiave === 'copia') {
      Promise.resolve(copia(uscita.testo)).then(
        () => avvisa(traduci('sezioni.research.toast.copied'), traduci('sezioni.research.toast.copiedReport')),
        () => avvisa(traduci('sezioni.research.toast.notCopied'), traduci('sezioni.voice.clipboardUnavailable'), { tono: 'errore' }),
      );
      return;
    }
    const doc = schermo.ownerDocument || globalThis.document;
    const a = doc.createElement('a');
    a.href = indirizzoEsportazione(opzioni.sessionId, voce?.id, uscita.formato, uscita.tono);
    a.download = '';
    a.rel = 'noopener';
    doc.body?.append(a);
    a.click();
    a.remove();
    /*
     * ⛔ Il messaggio nomina il FORMATO, non un nome di file: quello lo sceglie il server (vedi
     *   sopra), e annunciarne uno diverso da quello salvato è una bugia gratuita. L'azione si
     *   chiama come la riga che è stata premuta, dall'inizio alla fine.
     */
    avvisa(traduci('sezioni.research.toast.exported'), traduci('sezioni.research.toast.exportedFormat', { format: uscita.etichetta }));
  }

  function apriMenu(voce, dove) {
    const voci = vociMenuRicerca(voce, {
      lettura: letturaDi(voce),
      dettaglio: dettaglioDi(voce),
      /* La suite vuole la rotta, cioè la sessione: senza, il menu resta quello di ieri. */
      onEsportazioni: opzioni.sessionId ? esportazioni : null,
      onApriSessione: opzioni.onApriSessione,
      onPausa: servizio ? pausa : null,
      onRiprendi: servizio ? riprendi : null,
      onRiverifica: servizio ? riverifica : null,
      onElimina: servizio ? elimina : null,
      onCopia: (prosa, quale) => {
        /* ⛔ Anche il messaggio d'esito diceva «rapporto» su un file che rapporto non è: la parola
           si decide in un posto solo, e questo è uno dei quattro posti dov'era sbagliata. */
        Promise.resolve(copia(prosa)).then(
          () => avvisa(traduci('sezioni.research.toast.copied'), haRapportoLeggibile(quale ?? voce) ? traduci('sezioni.research.toast.copiedReport') : traduci('sezioni.research.toast.copiedFiled')),
          () => avvisa(traduci('sezioni.research.toast.notCopied'), traduci('sezioni.voice.clipboardUnavailable'), { tono: 'errore' }),
        );
      },
      onEsporta: (nome, testo, mime) => {
        scaricaTesto(schermo.ownerDocument || globalThis.document, nome, testo, mime);
        avvisa(traduci('sezioni.research.toast.exported'), traduci('sezioni.voice.exportedBody', { name: nome }));
      },
    });
    /* ⛔ Il menu lo disegna `legacy/app.js` (`apriMenuAzioniLibreria`), lo stesso dell'albero dei
       file e della Libreria: qui si sa QUALI azioni ha una ricerca, non come si apre un menu.
       Senza iniezione non compare un secondo menu: il pulsante resta, e non fa niente di sbagliato. */
    if (typeof opzioni.onMenu === 'function' && voci.length) opzioni.onMenu(voci, dove);
  }

  collegaTastoDestro(schermo, { trovaVoce, apriMenu });

  /* Il vecchio ripiego che cercava nel TESTO del modello la frase provvisoria «non è ancora disponibile» è stato tolto: il modello porta già la frase vera, e confrontare un testo che si traduce non è un modo di decidere. */

  const visibili = montaSezione(schermo, {
    chiave: 'ricerca',
    nome: traduci('sezioni.research.name'),
    icona: 'telescope',
    famiglia: 'td-research',
    /* 01/11/2026 — ricerca a due porte (bozzetto approvato il 22/10, foto E): «Nuova ricerca», la porta della sezione. Il bozzetto la
       metteva nella barra in alto; la decisione dell'owner del 29/10 sulle testate («A · come Note»: «Nuova…» a destra del titolo,
       ovunque) la mette in testa, lo stesso pulsante di «Nuova nota». La modale e l'invio li fa la app (`apriNuovaRicercaDallaSezione`). */
    azioneTesta: typeof opzioni.onNuovaRicerca === 'function'
      ? { etichetta: traduci('chat.research.modal.title'), icona: 'globe', esegui: opzioni.onNuovaRicerca, spento: Boolean(opzioni.nuovaRicercaSpenta) } : null,
    /* ⛔ La parola è UNA: la barra in alto dice «5 ricerche elencate» (`riepilogoRicerche`), quindi
       la riga di stato non può dire «5 rapporti». Il rapporto è ciò che una ricerca PRODUCE. */
    sostantivo: 'ricerca',
    pluraleEsplicito: 'ricerche',
    contaVoci: contaRicerche,
    voci: elenco,
    stato: { errore: opzioni.errore || null, caricamento: Boolean(opzioni.caricamento), avviso: opzioni.avviso || null }, // riga 22
    caricando: traduci('sezioni.research.loading'),
    onAggiorna: opzioni.onAggiorna,
    eliminaInBlocco: servizio?.eliminaInBlocco,
    onBatchCompletato: ricarica,
    /*
     * ⛔ QUATTRO filtri e non otto. Gli stati sono otto, ma un filtro per ognuno darebbe una riga
     *   di bottoni che nessuno legge, e quattro di essi direbbero sempre zero. Le domande che una
     *   persona si fa davvero sono: cosa sta lavorando, cosa ha prodotto un rapporto, cosa no.
     *   ⛔⛔ CORRETTO L'11/09 SULLA FOTO DEL 4174. Qui c'era scritto «"Col rapporto" guarda il
     *   RAPPORTO, non lo stato», e guardava `reportLibraryId`: sulla ricerca `d2a453a8` i filtri
     *   dicevano «Col rapporto 1 · Senza rapporto 0» mentre il timbro della scheda diceva «Senza
     *   rapporto». La distinzione del cancello di consegna NON è «c'è un file in Libreria»: è
     *   proprio lo STATO — se il cancello avesse accettato quel file la ricerca sarebbe `done`.
     *   La regola sta in `haRapportoLeggibile`, una funzione sola per filtro, piede e pannello.
     */
    filtri: [
      { id: 'tutte', etichetta: traduci('sezioni.common.filterAllF') },
      { id: 'vive', etichetta: traduci('sezioni.research.filter.running'), quando: (r) => r?.stato === 'running' || r?.stato === 'paused' },
      { id: 'con-rapporto', etichetta: traduci('sezioni.research.filter.withReport'), quando: (r) => haRapportoLeggibile(r) },
      { id: 'senza-rapporto', etichetta: traduci('sezioni.research.filter.withoutReport'), quando: (r) => !haRapportoLeggibile(r) && r?.stato !== 'running' && r?.stato !== 'paused' },
    ],
    idDi: (r) => r?.id,
    titoloDi: (r) => frasiVoce(r).domanda,
    /* Una ricerca finita si ordina per quando è FINITA; una viva non è ancora finita e vale l'avvio. */
    quandoDi: (r) => r?.conclusaAlle ?? r?.avviataAlle ?? null,
    cercaIn: (r) => {
      const f = frasiVoce(r);
      return `${f.domanda} ${f.parola} ${f.nome || ''}`;
    },
    sommarioBarra: (n, { errore, caricamento }) => (errore ? traduci('sezioni.research.unavailable') : caricamento ? traduci('sezioni.research.loading') : riepilogoRicerche(elenco)),
    scheda: (r, { doc, icona, etichetta }) => {
      const f = frasiVoce(r);
      const lettura = letturaDi(r);
      /*
       * ⛔ La scheda guida col BILANCIO quando lo sappiamo, col PERCHÉ quando non c'è un rapporto —
       *   mai col numero delle fonti (§6.7: una risposta sembra buona anche quando le prove non ci
       *   sono). Il bilancio si sa solo dopo aver letto quel rapporto: la rotta manda l'elenco, non
       *   i bilanci, e leggere venti file all'apertura della sezione sarebbe venti richieste per
       *   una riga di testo. ⇒ finché non l'hai aperta, la scheda dice la frase dello stato.
       */
      const riga = lettura?.stato === 'pronto' && lettura.record
        ? frasiBilancio(bilancioDaRecord(lettura.record))
        : f.spiegazione;
      return {
        alto: [icona('telescope'), etichetta(f.parola, f.tono)],
        corpo: [
          nodo(doc, 'p', 'td-excerpt', riga),
          /* 24/09/2026, decisione owner («Barra + fase e conteggi»): una ricerca in corso dice a che punto è, nella scheda
             stessa (il server manda `avanzamento` nell'elenco per le sole ricerche in corso). */
          ...(r?.stato === 'running' && r?.avanzamento ? [creaAvanzamentoRicerca(doc, r.avanzamento, { etichetta: traduci("sezioni.research.row.progressLabel", { title: f.domanda }) })].filter(Boolean) : []),
        ],
        /*
         * ⛔ TROVATO NELLA FOTO: «Avviata il 11/09/20…» e «Rapporto disponibi…», tutti e due
         *   troncati. `.td-card-bottom span` taglia con i puntini, e in 250 px di scheda due frasi
         *   lunghe non ci stanno. ⇒ a destra si scrive solo quando AGGIUNGE qualcosa: su una
         *   conclusa col rapporto lo dice già il timbro, mentre «Conclusa senza rapporto» è
         *   un'anomalia che deve saltare all'occhio, e un rapporto su una ricerca non conclusa è
         *   una cosa che chi guarda vuole sapere.
         */
        basso: [
          nodo(doc, 'span', '', f.avviata ? traduci('sezioni.research.row.started', { article: articoloData(r?.avviataAlle), date: dataBreve(r?.avviataAlle) }) : traduci('sezioni.common.dateNotRecorded')),
          /* ⛔ CORRETTO L'11/09: qui «Col rapporto» compariva su ogni ricerca NON conclusa che
             avesse un file in Libreria — cioè contraddiceva il timbro «Senza rapporto» due
             centimetri più in alto. Adesso a destra si scrive solo l'anomalia che il timbro non
             dice già: una conclusa che il rapporto non ce l'ha. */
          nodo(doc, 'span', '', r?.stato === 'done' && !f.haRapporto ? traduci('sezioni.research.card.noReport') : ''),
        ],
        adorno: (() => {
          /* ⛔ Un solo bottone, non cinque affiancati (owner 10/09): le azioni stanno nel menu, e
             il tasto destro sulla scheda apre lo stesso elenco. */
          const b = nodo(doc, 'button', 'td-card-azioni');
          b.type = 'button';
          b.setAttribute('aria-haspopup', 'menu');
          b.setAttribute('aria-label', traduci("sezioni.common.actionsFor", { name: f.domanda }));
          const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
          const use = doc.createElementNS('http://www.w3.org/2000/svg', 'use');
          svg.setAttribute('class', 'i');
          svg.setAttribute('aria-hidden', 'true');
          use.setAttribute('href', '#i-more');
          svg.append(use);
          b.append(svg);
          b.addEventListener('click', (e) => { e.stopPropagation(); apriMenu(r, { ancoraEl: b }); });
          return b;
        })(),
      };
    },
    dettaglio: (r, { doc }) => montaDettaglioRicerca(r, {
      doc,
      magazzino,
      ridisegna,
      apriMenu,
      opzioni: {
        leggiRapporto,
        leggiDettaglio,
        onApriSessione: opzioni.onApriSessione,
        rendiMarkdown: opzioni.rendiMarkdown,
      },
    }),
    vuoto: {
      titolo: traduci('sezioni.research.empty.title'),
      testo: traduci('sezioni.research.empty.text'),
    },
  });

  /*
   * ⭐⭐⭐ 12/09 — LA SCHEDA CHE RESTAVA «IN CORSO». Dopo aver disegnato, si guarda se qualcosa può
   *   ancora cambiare da solo: se sì, fra trenta secondi si richiede l'elenco; se no, l'orologio
   *   si spegne. ⛔ Dopo `montaSezione` e non prima: `governoRicercheVive` cancella il timer
   *   precedente a ogni giro, e un disegno che finisse in eccezione lascerebbe un orologio armato
   *   su dati che nessuno ha mostrato.
   * ⛔ `onAggiorna` e non `ridisegna`: ridisegnare gli STESSI dati non cambierebbe niente e
   *   ripartirebbe il timer all'infinito — il punto è richiedere l'elenco al server.
   */
  governoRicercheVive(schermo, { elenco, aggiorna: opzioni.onAggiorna });
  return visibili;
}

/* --------------------------------------------------------------------------------- PROGETTI */

export function montaProgetti(schermo, progetti, opzioni = {}) {
  const { onApriSessione = null, quanteRecenti = 3 } = opzioni;
  return montaSezione(schermo, {
    chiave: 'progetti',
    nome: traduci('sezioni.projects.name'),
    icona: 'folder',
    famiglia: 'td-project',
    sostantivo: 'progetto',
    pluraleEsplicito: 'progetti',
    contaVoci: contaProgetti,
    voci: Array.isArray(progetti) ? progetti : [],
    stato: { errore: opzioni.errore || null, caricamento: Boolean(opzioni.caricamento) },
    caricando: traduci('sezioni.projects.loading'),
    onAggiorna: opzioni.onAggiorna,
    /* owner 29/10/2026 (bozzetto delle testate) + revisione della Frontend 30/10: «Apri un progetto» a destra del titolo, la stessa
       azione e le stesse parole della Home (`home.openAProject`, icona `folder-open`, `workspace-chrome.ts:105`) */
    azioneTesta: typeof opzioni.onApriProgetto === 'function'
      ? { etichetta: traduci('home.openAProject'), icona: 'folder-open', esegui: opzioni.onApriProgetto } : null,
    filtri: [{ id: 'tutti', etichetta: traduci('sezioni.common.filterAllM') }],
    idDi: (p) => p?.id,
    titoloDi: (p) => p?.nome ?? '',
    // `ultimaAlle` è già un numero di millisecondi (progetti.js, `quandoUltima`): niente da convertire.
    quandoDi: (p) => (Number.isFinite(p?.ultimaAlle) && p.ultimaAlle > 0 ? new Date(p.ultimaAlle) : null),
    cercaIn: (p) => `${p?.nome ?? ''} ${(p?.sessioni || []).map((s) => s?.nome ?? '').join(' ')}`,
    sommarioBarra: (n, { errore, caricamento }) => (errore ? traduci('sezioni.projects.unavailable') : caricamento ? traduci('sezioni.projects.loading') : sommarioProgetti(n)),
    scheda: (p, { doc, icona }) => {
      const chips = nodo(doc, 'div', 'td-source-chips');
      for (const s of ultimeSessioni(p, quanteRecenti)) chips.append(nodo(doc, 'span', '', s?.nome || s?.sessionId || traduci('sezioni.projects.card.sessionUntitled')));
      return {
        alto: [icona('folder'), nodo(doc, 'span', '', traduci('sezioni.projects.card.workingFolder'))],
        corpo: [nodo(doc, 'p', 'td-excerpt', frasiProgetto(p)), chips],
        /* Il conteggio sta già nel corpo (`frasiProgetto`): qui va il QUANDO, che è l'altra metà. */
        basso: [nodo(doc, 'span', '', p?.ultimaAlle ? traduci('sezioni.projects.card.lastTime', { date: new Date(p.ultimaAlle).toLocaleDateString(localeUI()) }) : traduci('sezioni.projects.card.neverOpened'))],
      };
    },
    dettaglio: (p, { doc, etichetta }) => {
      const pezzi = [
        meta(doc, [etichetta(traduci('sezioni.projects.detail.kind')), nodo(doc, 'span', '', frasiProgetto(p))]),
        nodo(doc, 'h2', '', p?.nome ?? ''),
        nodo(doc, 'h3', '', traduci('sezioni.projects.detail.recentSessions')),
      ];
      const recenti = ultimeSessioni(p, quanteRecenti);
      if (!recenti.length) pezzi.push(nodo(doc, 'p', 'td-subtle', traduci('sezioni.projects.detail.noSessions')));
      for (const s of recenti) {
        const riga = nodo(doc, 'div', 'td-source');
        const apri = bottone(doc, s?.nome || s?.sessionId || traduci('sezioni.projects.sessionUntitled'), { variante: 'ghost', esegui: () => onApriSessione?.(s) });
        riga.append(apri);
        if (s?.avviataAlle) riga.append(nodo(doc, 'span', '', traduci('sezioni.projects.detail.startedOn', { date: new Date(s.avviataAlle).toLocaleString(localeUI()) })));
        pezzi.push(riga);
      }
      return pezzi;
    },
    vuoto: { titolo: traduci('sezioni.projects.empty.title'), testo: traduci('sezioni.projects.empty.text') },
  });
}
