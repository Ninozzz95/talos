/*
 * ⭐ 27/09/2026, decisione owner (memoria `decisioni-owner-capacita-sezioni-27-09`, punto 3) — LE CONVERSAZIONI E LA BOARD
 *   PER IL MODELLO, in UN attrezzo a quattro forme, come `session_search` di Hermes (`tools/session_search_tool.py:650-710`,
 *   clone `65ad529`):
 *   - nessun argomento  = SFOGLIA: la Board — le conversazioni più recenti con stato, modello, giri, token, motivo di
 *     chiusura (Hermes: «no args = browse recent sessions», `_list_recent_sessions` :479-505);
 *   - `query`           = CERCA: le conversazioni che contengono quelle parole, la più pertinente prima, con l'estratto del
 *     messaggio migliore (Hermes: discovery FTS5; qui la ricerca per parole di `ricerca-per-parole.mjs`, perché le sessioni
 *     stanno già in memoria nel registro e sono poche — 69 journal, 9,4 MB il 27/09);
 *   - `conversation_id` = LEGGI a pagine;
 *   - `conversation_id` + `around_message` = SCORRI intorno a un messaggio (Hermes: `session_id` + `around_message_id`).
 *
 * Regole portate da Hermes, con la riga:
 *   - la conversazione CORRENTE non c'è (`hidden = {current_session_id, …}`, :495-497);
 *   - le FIGLIE si nascondono (`_HIDDEN_SESSION_SOURCES = ("kanban", "subagent", "tool")`, :20-21);
 *   - le AUTOMAZIONI si cercano ma vanno IN CODA (`_DEMOTED_SESSION_SOURCES = ("cron",)`, :22-31: il loro vocabolario
 *     ripetuto «affama» le conversazioni della persona, #19434);
 *   - i messaggi hanno un TETTO (`_READ_MAX_CONTENT = 2000`, :39) e si dice quanto manca;
 *   - senza risultati si dice come allargare (:379-383).
 *   - il link alla conversazione si scrive così com'è («write its `link` value verbatim», :664-665).
 * PURO: niente I/O. Il registro passa le righe di `elenca()` e gli eventi di ogni voce.
 */
import { chiedeTutto, paroleDellaRicerca, piega, punteggioPerParole } from './ricerca-per-parole.mjs';
import { testoPerLoSchermo } from './kernel/confine-dati.mjs'; // F-027: estratto di un risultato senza impalcatura del confine
import { oscuraFormeDiSegreto } from './forme-di-segreto.mjs'; // riga 137: le chiavi di un'ALTRA chat non arrivano al modello
import { classeDellaRiga, motivoDa, statoGalaxyDellaRiga } from './galaxy-stati.mjs'; // Galaxy V2 L9: gli stati della mappa, una fonte sola
import { GALAXY_V2_ACCESO } from './galaxy-campi-elenco.mjs'; // revisione L7, ROSSO 2: il lotto 9 dietro l'interruttore del server

export const LINK_CONVERSAZIONE = 'talos://conversazione/';
export const LIMITI_CONVERSAZIONI = Object.freeze({
  sfogliaPredefinito: 10, sfogliaMassimo: 30,
  cercaPredefinito: 3, cercaMassimo: 10,
  finestraPredefinita: 5, finestraMassima: 20,
  caratteriPerMessaggio: 2_000, caratteriPerMessaggioScorrendo: 8_000, caratteriPerPagina: 12_000, caratteriEstratto: 240,
});

/*
 * Galaxy V2, lotto 9 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, riga 40): lo stato è quello della Galaxy e della Bacheca, dalla STESSA
 * funzione del lotto 1 (`galaxy-stati.mjs`, riesportata da `frontend/src/features/galaxy/stati.ts`). Le parole che il modello riceve già
 * restano (Codex dà al modello gli stessi stati della persona, `codex-rs/tui/src/app/agents_overview_view.rs:75-80`); si aggiunge «new», la
 * chat che aspetta il primo messaggio. Una riga senza esito resta «unknown» come prima, anche se la mappa la disegna fra le finite.
 */
const PAROLA_DELLO_STATO = Object.freeze({
  serve: 'waiting for the person', errore: 'error', lavoro: 'running', agenti: 'running', muta: 'running', pausa: 'paused',
  interrotta: 'interrupted', fermata: 'stopped by the person', nuova: 'new', finita: 'done', arrivo: 'scheduled',
});
/*
 * Revisione L7 del 07/12, ROSSO 2 (giudice v3281): il lotto 9 sta dietro l'interruttore del server. Spento (di serie) il modello riceve
 * le assegnazioni di prima, con la precedenza della Board di allora; acceso, quelle della Galaxy. L'interruttore arriva come ULTIMO
 * argomento posizionale, che vale `GALAXY_V2_ACCESO` quando manca: il registro chiama con due argomenti, e nessun argomento del modello
 * lo raggiunge (`leggiConversazione` riceve gli argomenti del modello così come sono, `session-registry.mjs:11592`). Nessuno stato nel modulo.
 */
function statoDiPrima(riga) {
  if (riga.inAttesaApprovazione || riga.inAttesaDomanda || riga.inAttesaPiano) return 'waiting for the person';
  if (riga.interrotta) return 'interrupted';
  if (!riga.conclusa) return 'running';
  if (riga.ultimoEsito === 'errore' && riga.motivoChiusura === 'fermata') return 'stopped by the person';
  // C3 tappa 4: una delega in pausa (RunError «in-pausa») non è un errore; si riprende con resume_child
  if (riga.ultimoEsito === 'errore' && riga.motivoChiusura === 'in-pausa') return 'paused';
  if (riga.ultimoEsito === 'errore') return 'error';
  if (riga.ultimoEsito === 'successo') return 'done';
  return 'unknown';
}
/** Stato di una riga dell'elenco: a Galaxy accesa come lo dicono la Galaxy e la Bacheca (`frontend/src/components/session-item.js:77-112`). */
export function statoDellaConversazione(riga, adesso = Date.now(), galaxy = GALAXY_V2_ACCESO) {
  if (galaxy !== true) return statoDiPrima(riga);
  if (classeDellaRiga(riga) === 'ignoto') return 'unknown';
  return PAROLA_DELLO_STATO[statoGalaxyDellaRiga(riga, adesso)] ?? 'unknown';
}
/** Perché aspetta la persona: il motivo della Galaxy (`motivoDa`), con l'attrezzo e il comando o la domanda già tagliati dal lotto 2. */
export function motivoDellAttesa(riga) {
  const m = motivoDa(riga);
  if (m?.tipo === 'permesso') return m.attrezzo ? `permission for ${m.attrezzo}${m.cosa ? ` (${m.cosa})` : ''}` : 'a permission';
  if (m?.tipo === 'domanda') return m.testo ? `an answer to «${m.testo}»` : 'an answer to a question';
  if (m?.tipo === 'piano') return 'approval of a plan';
  if (m?.tipo === 'mcp') return 'an MCP server request';
  if (riga?.inAttesaDiscendente) return 'one of its agents needs the person';
  return null;
}
const statoConMotivo = (r, adesso, galaxy) => {
  const motivo = galaxy === true ? motivoDellAttesa(r) : null;
  return `${statoDellaConversazione(r, adesso, galaxy)}${motivo ? ` · waiting for: ${motivo}` : ''}`;
};

const STATI_FILTRO_DI_PRIMA = Object.freeze({
  running: 'running', waiting: 'waiting for the person', done: 'done', error: 'error',
  stopped: 'stopped by the person', interrupted: 'interrupted',
});
const STATI_FILTRO_GALAXY = Object.freeze({ ...STATI_FILTRO_DI_PRIMA, paused: 'paused', new: 'new' });
const statiFiltro = (galaxy) => (galaxy === true ? STATI_FILTRO_GALAXY : STATI_FILTRO_DI_PRIMA);
/** I filtri di stato che `conversation_search` accetta adesso (il lotto 9 aggiunge «new» solo a Galaxy accesa). */
export function filtriDiStato(galaxy = GALAXY_V2_ACCESO) { return Object.keys(statiFiltro(galaxy)); }

const MOTIVI = Object.freeze({ 'fine-lavoro': 'finished the work', 'giri-finiti': 'ran out of turns', fermata: 'stopped by the person', rifiuto: 'the model refused', errore: 'error' });

const intero = (valore, predefinito, minimo, massimo) => {
  const n = Math.trunc(Number(valore));
  return Number.isFinite(n) ? Math.min(Math.max(n, minimo), massimo) : predefinito;
};
const unaRiga = (testo) => String(testo ?? '').replace(/\s+/g, ' ').trim();
const taglia = (testo, max) => (testo.length > max ? `${testo.slice(0, max)}… [${testo.length - max} more characters]` : testo);
const titoloDi = (riga) => unaRiga(oscuraFormeDiSegreto(String(riga.nome ?? ''))) || unaRiga(riga.taskId) || 'Untitled conversation';
const ultimaAttivita = (riga) => riga.ultimaRispostaAlle || riga.avviataAlle || '';
/*
 * Quando, detto come la Board a schermo («2 min fa», `frontend/src/components/board.js` `tempoBoard`) più l'orario marcato UTC.
 * ⛔ 27/09/2026, collaudo vero sul 4174: col solo ISO troncato («2026-09-27 10:37») il modello ha detto «finita ieri mattina»
 *   di una conversazione di un'ora prima — l'orario era UTC e non lo diceva, e il modello non sa che ore sono.
 */
export function quando(iso, adesso = Date.now()) {
  const t = Date.parse(String(iso ?? ''));
  if (!Number.isFinite(t)) return '';
  const minuti = Math.floor((adesso - t) / 60_000);
  const eta = minuti < 1 ? 'just now'
    : minuti < 60 ? `${minuti} ${minuti === 1 ? 'minute' : 'minutes'} ago`
      : minuti < 48 * 60 ? `${Math.floor(minuti / 60)} ${Math.floor(minuti / 60) === 1 ? 'hour' : 'hours'} ago`
        : `${Math.floor(minuti / 1440)} days ago`;
  return `${minuti < 0 ? 'in the future' : eta} (${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC)`;
}
const link = (id) => `${LINK_CONVERSAZIONE}${id}`;
const migliaia = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
/** I giri come li conta la Board (`frontend/src/components/consumo-sessione.js:82-88`): misurati + fermati; `null` se nessuno dei due. */
function giriDellaRiga(r) {
  const misurati = Number.isFinite(r.usageSessione?.giri) ? r.usageSessione.giri : null;
  const fermati = Number.isSafeInteger(r.giriFermati) && r.giriFermati > 0 ? r.giriFermati : 0;
  return misurati === null && fermati === 0 ? null : (misurati ?? 0) + fermati;
}

/**
 * I messaggi di una conversazione, dagli eventi del journal: la persona (`RunStarted.input.consegna`), il modello
 * (`TextMessage*` per `messageId`) e una riga per ogni attrezzo concluso. Il ragionamento resta fuori. Numerati da 1.
 * @returns {{n:number, ruolo:'person'|'model'|'tool', testo:string}[]}
 */
/* C1 (09/10/2026): `completo` per il RECUPERO dentro la conversazione corrente — l'uscita di un attrezzo intera (gli «aghi»: un
   percorso, un'impronta, un errore stanno quasi sempre lì) e gli argomenti fino a 2.000 caratteri; i tetti si applicano poi a
   ciò che si mostra. Per le ALTRE conversazioni resta l'anteprima di 200 caratteri di sempre.
   Riga 137: per le ALTRE le chiavi si coprono sul testo intero, prima dei tagli; `completo` è la chat in corso, e resta com'è. */
export function messaggiDaEventi(eventi, { completo = false, copri = completo ? (t) => t : oscuraFormeDiSegreto } = {}) {
  const messaggi = [];
  const testi = new Map();
  const attrezzi = new Map();
  for (const e of eventi || []) {
    switch (e?.type) {
      case 'RunStarted': {
        const consegna = e.input?.consegna;
        if (typeof consegna === 'string' && consegna.trim()) messaggi.push({ ruolo: 'person', testo: consegna });
        break;
      }
      case 'TextMessageStart':
        if (!testi.has(e.messageId)) testi.set(e.messageId, messaggi.push({ ruolo: 'model', testo: '' }) - 1);
        break;
      case 'TextMessageContent': {
        let i = testi.get(e.messageId);
        if (i === undefined) { i = messaggi.push({ ruolo: 'model', testo: '' }) - 1; testi.set(e.messageId, i); }
        messaggi[i].testo += typeof e.delta === 'string' ? e.delta : '';
        break;
      }
      case 'ToolCallStart':
        attrezzi.set(e.toolCallId, { nome: e.toolCallName || 'tool', argomenti: '' });
        break;
      case 'ToolCallArgs': {
        const a = attrezzi.get(e.toolCallId);
        if (a) a.argomenti += typeof e.delta === 'string' ? e.delta : '';
        break;
      }
      case 'ToolCallResult': {
        const a = attrezzi.get(e.toolCallId);
        if (!a) break;
        attrezzi.delete(e.toolCallId);
        /* F-027: i 200 caratteri sono del CONTENUTO, non della riga d'apertura del confine; il risultato intero di
           `conversation_search` torna al modello dentro un confine suo (`talosHarness.mjs`, ramo delle sezioni). */
        messaggi.push({ ruolo: 'tool', testo: completo
          ? `${a.nome} ${taglia(unaRiga(a.argomenti), 2_000)} → ${String(testoPerLoSchermo(e.content) ?? '')}`
          : `${a.nome} ${taglia(unaRiga(copri(a.argomenti)), 160)} → ${taglia(unaRiga(copri(String(testoPerLoSchermo(e.content) ?? ''))), 200)}` });
        break;
      }
      default:
    }
  }
  return messaggi.filter((m) => m.testo.trim() !== '').map((m, i) => ({ n: i + 1, ...m, testo: m.ruolo === 'tool' ? m.testo : copri(m.testo) }));
}

/** Le righe che il modello può vedere: niente figlie, niente conversazione corrente. */
function visibili(righe, correnteId) {
  return (righe || []).filter((r) => r && !r.padreId && r.sessionId !== correnteId);
}

/**
 * SFOGLIA: la Board. Dalla più recente; filtri facoltativi per stato e cartella.
 * @param {object[]} righe le righe di `sessionRegistry.elenca()`, con `cartella` e `giri` aggiunti dal registro
 */
export function sfogliaConversazioni(righe, { limit, status, folder, correnteId = null, adesso = Date.now() } = {}, galaxy = GALAXY_V2_ACCESO) {
  const limite = intero(limit, LIMITI_CONVERSAZIONI.sfogliaPredefinito, 1, LIMITI_CONVERSAZIONI.sfogliaMassimo);
  const statoCercato = typeof status === 'string' ? statiFiltro(galaxy)[status] : undefined;
  if (typeof status === 'string' && status && !statoCercato) {
    return `conversation_search: unknown status «${status}». Use one of: ${filtriDiStato(galaxy).join(', ')}.`;
  }
  const cartella = typeof folder === 'string' && folder.trim() ? piega(folder.trim()).replace(/\\/g, '/') : null;
  const tutte = visibili(righe, correnteId)
    .filter((r) => !statoCercato || statoDellaConversazione(r, adesso, galaxy) === statoCercato)
    .filter((r) => !cartella || piega(String(r.cartella ?? '')).replace(/\\/g, '/').includes(cartella))
    .sort((a, b) => String(ultimaAttivita(b)).localeCompare(String(ultimaAttivita(a))));
  if (tutte.length === 0) {
    return statoCercato || cartella
      ? 'No conversation matches these filters. Call conversation_search without arguments to see the most recent ones.'
      : 'There are no other conversations yet.';
  }
  const pagina = tutte.slice(0, limite);
  const righeTesto = pagina.map((r) => {
    const parti = [statoConMotivo(r, adesso, galaxy)];
    if (r.modello) parti.push(`model ${r.modello}`);
    const giri = giriDellaRiga(r);
    if (giri !== null) parti.push(`${giri} ${giri === 1 ? 'turn' : 'turns'}`);
    /* spesa dei riassunti (owner 30/10 sera, «dove c'è già»): lo stesso totale che vede la persona — usageSessione più `servizio` */
    const token = (r.usageSessione?.prompt_tokens ?? 0) + (r.usageSessione?.completion_tokens ?? 0)
      + (r.servizio?.prompt_tokens ?? 0) + (r.servizio?.completion_tokens ?? 0);
    if (token > 0) parti.push(`${migliaia(token)} tokens`);
    if (r.motivoChiusura && MOTIVI[r.motivoChiusura]) parti.push(`closed: ${MOTIVI[r.motivoChiusura]}`);
    if (r.senzaInterfaccia) parti.push('automation');
    if (quando(ultimaAttivita(r), adesso)) parti.push(`last activity ${quando(ultimaAttivita(r), adesso)}`);
    /* Solo il NOME della cartella: il percorso intero legato a una sessione non esce dal registro (`session-registry.mjs`,
       `cartellePiuUsate`: «mai la mappa sessione→cartella»). Il filtro `folder` lavora sul percorso senza stamparlo. */
    const nomeCartella = String(r.cartella ?? '').replace(/[\\/]+$/u, '').split(/[\\/]/u).pop();
    if (nomeCartella) parti.push(`project ${nomeCartella}`);
    return `- [${titoloDi(r)}](${link(r.sessionId)}) — ${parti.join(' · ')} — id ${r.sessionId}`;
  });
  const testa = `Conversations: showing ${pagina.length} of ${tutte.length}, most recent first.`;
  const coda = 'Pass query= to search inside them, or conversation_id= to read one.';
  return [testa, ...righeTesto, coda].join('\n');
}

/** L'estratto intorno alla prima parola trovata. */
function estratto(testo, parole) {
  const piatto = unaRiga(testo);
  const piegato = piega(piatto);
  let at = -1;
  for (const p of parole) { const i = piegato.indexOf(p); if (i >= 0 && (at < 0 || i < at)) at = i; }
  const max = LIMITI_CONVERSAZIONI.caratteriEstratto;
  if (at < 0 || piatto.length <= max) return taglia(piatto, max);
  const inizio = Math.max(0, at - Math.floor(max / 3));
  return `${inizio > 0 ? '…' : ''}${piatto.slice(inizio, inizio + max)}${inizio + max < piatto.length ? '…' : ''}`;
}

/**
 * CERCA: le conversazioni che contengono le parole. Punteggio della conversazione = titolo ×3 + testo di persona e modello
 * ×1 (ogni parola una volta); l'estratto è il messaggio che ne contiene di più. Automazioni in coda.
 * @param {{riga:object, eventi:object[]}[]} voci
 */
/*
 * ⭐ C1, metodo approvato dall'owner il 09/10/2026 sera — IL RECUPERO dentro QUESTA conversazione (`this_conversation: true`).
 *   Dopo una compattazione il riassunto perde gli «aghi»; il modello li ritrova cercando la conversazione stessa, uscite degli
 *   attrezzi comprese. Hermes lo misura come il pezzo che vale di più: «lean + recovery» 68,3% contro 40,0% a libro chiuso
 *   (`evals/compaction/results/SCORECARD-2026-08-15.md`, clone `65ad529`). Là la parte archiviata sta nella sessione madre
 *   (la compattazione apre una figlia); qui resta nella stessa conversazione, quindi la forma è un parametro.
 */
function cercaInQuestaConversazione(voce, { query, limit }) {
  const parole = paroleDellaRicerca(query);
  if (!voce || !parole.length) return 'conversation_search: with this_conversation, give the words to find (query), or read around a message with around_message.';
  const limite = intero(limit, LIMITI_CONVERSAZIONI.cercaPredefinito, 1, LIMITI_CONVERSAZIONI.cercaMassimo);
  const messaggi = messaggiDaEventi(voce.eventi, { completo: true });
  const colpiti = messaggi.map((m) => ({ m, punti: punteggioPerParole({ corpo: m.testo }, parole) })).filter((c) => c.punti > 0)
    .sort((a, b) => b.punti - a.punti || b.m.n - a.m.n);
  if (!colpiti.length) {
    return `In this conversation no message contains ${parole.map((p) => `«${p}»`).join(', ')}. Try other or fewer words `
      + '(an exact path, value or error string works best), or read a stretch with around_message.';
  }
  return [`In this conversation ${colpiti.length} messages contain these words, showing ${Math.min(limite, colpiti.length)}, best first.`,
    ...colpiti.slice(0, limite).map((c) => `message #${c.m.n} (${c.m.ruolo}): ${estratto(c.m.testo, parole)}`),
    'Read the whole message and its neighbours with this_conversation=true and around_message=<number>.'].join('\n');
}

export function cercaConversazioni(voci, { query, limit, correnteId = null, adesso = Date.now(), this_conversation: questa = false } = {}, galaxy = GALAXY_V2_ACCESO) {
  if (questa === true) return cercaInQuestaConversazione(voci.find((v) => v.riga.sessionId === correnteId) ?? null, { query, limit });
  if (chiedeTutto(query)) return null; // chi chiama passa a SFOGLIA
  const limite = intero(limit, LIMITI_CONVERSAZIONI.cercaPredefinito, 1, LIMITI_CONVERSAZIONI.cercaMassimo);
  const parole = paroleDellaRicerca(query);
  const ammesse = new Set(visibili(voci.map((v) => v.riga), correnteId).map((r) => r.sessionId));
  const candidati = voci.filter((v) => ammesse.has(v.riga.sessionId)).map((v) => {
    const messaggi = messaggiDaEventi(v.eventi, { copri: (t) => t }).filter((m) => m.ruolo !== 'tool'); // si copre l'estratto che esce, non tutte le chat
    const corpo = messaggi.map((m) => m.testo).join('\n');
    const punti = punteggioPerParole({ titolo: titoloDi(v.riga), corpo }, parole);
    let migliore = null;
    let puntiMigliore = 0;
    for (const m of messaggi) {
      const p = punteggioPerParole({ corpo: m.testo }, parole);
      if (p > puntiMigliore) { migliore = m; puntiMigliore = p; }
    }
    return { v, punti, migliore };
  });
  const trovate = candidati.filter((c) => c.punti > 0)
    .sort((a, b) => Number(Boolean(a.v.riga.senzaInterfaccia)) - Number(Boolean(b.v.riga.senzaInterfaccia))
      || b.punti - a.punti
      || String(ultimaAttivita(b.v.riga)).localeCompare(String(ultimaAttivita(a.v.riga))));
  if (trovate.length === 0) {
    return `No conversation contains ${parole.map((p) => `«${p}»`).join(', ')}. Try other or fewer words, or call `
      + 'conversation_search without arguments to browse the most recent conversations.';
  }
  const righe = trovate.slice(0, limite).map((c, i) => {
    const r = c.v.riga;
    const testa = `${i + 1}. [${titoloDi(r)}](${link(r.sessionId)}) — ${statoConMotivo(r, adesso, galaxy)}`
      + `${r.senzaInterfaccia ? ' · automation' : ''} · last activity ${quando(ultimaAttivita(r), adesso) || 'unknown'} — id ${r.sessionId}`;
    const corpo = c.migliore
      ? `   message #${c.migliore.n} (${c.migliore.ruolo}): ${estratto(oscuraFormeDiSegreto(c.migliore.testo), parole)}`
      : '   (the words are in the title)';
    return `${testa}\n${corpo}`;
  });
  return [`Conversations: ${trovate.length} contain these words, showing ${Math.min(limite, trovate.length)}, best first.`,
    ...righe,
    'Read one with conversation_id=, or the messages around a hit with conversation_id= and around_message=.'].join('\n');
}

/**
 * LEGGI e SCORRI. Una pagina da `from` fino al tetto di caratteri, oppure la finestra intorno a `around_message`.
 * @param {{riga:object, eventi:object[]}|null} voce
 */
export function leggiConversazione(voce, { conversation_id: id, from, around_message: attorno, window: finestra, correnteId = null, this_conversation: questa = false } = {}, galaxy = GALAXY_V2_ACCESO) {
  // C1: con `this_conversation` si legge la conversazione corrente (anche una figlia: è la sua), con le uscite intere
  const corrente = questa === true && voce?.riga.sessionId === correnteId;
  if (!voce || (voce.riga.padreId && !corrente)) return `conversation_search: no conversation with id «${id}». Browse without arguments to see the ids.`;
  if (voce.riga.sessionId === correnteId && !corrente) return 'conversation_search: that is the current conversation — it is already in front of you.';
  const messaggi = messaggiDaEventi(voce.eventi, { completo: corrente });
  const r = voce.riga;
  const testa = `Conversation [${titoloDi(r)}](${link(r.sessionId)}) — ${statoConMotivo(r, Date.now(), galaxy)}`
    + `${r.modello ? ` · model ${r.modello}` : ''} · ${messaggi.length} messages.`;
  if (messaggi.length === 0) return `${testa}\nIt has no messages yet.`;
  let scelti;
  let nota;
  let tetto = LIMITI_CONVERSAZIONI.caratteriPerMessaggio;
  if (attorno !== undefined && attorno !== null) {
    tetto = LIMITI_CONVERSAZIONI.caratteriPerMessaggioScorrendo; // scorrendo si vede di più, come Hermes (scroll 4.000 contro read 2.000)
    const centro = intero(attorno, 1, 1, messaggi.length);
    const f = intero(finestra, LIMITI_CONVERSAZIONI.finestraPredefinita, 1, LIMITI_CONVERSAZIONI.finestraMassima);
    scelti = messaggi.slice(Math.max(0, centro - 1 - f), centro + f);
    nota = `Showing messages ${scelti[0].n}-${scelti.at(-1).n} of ${messaggi.length}, around #${centro}.`;
  } else {
    const inizio = intero(from, 1, 1, messaggi.length);
    scelti = [];
    let spesi = 0;
    for (const m of messaggi.slice(inizio - 1)) {
      const costo = Math.min(m.testo.length, LIMITI_CONVERSAZIONI.caratteriPerMessaggio);
      if (scelti.length > 0 && spesi + costo > LIMITI_CONVERSAZIONI.caratteriPerPagina) break;
      scelti.push(m);
      spesi += costo;
    }
    const ultimo = scelti.at(-1).n;
    nota = ultimo < messaggi.length
      ? `Showing messages ${scelti[0].n}-${ultimo} of ${messaggi.length}. Continue with from=${ultimo + 1}.`
      : `Showing messages ${scelti[0].n}-${ultimo} of ${messaggi.length}: the end of the conversation.`;
  }
  const corpo = scelti.map((m) => `#${m.n} ${m.ruolo}: ${taglia(m.testo.trim(), tetto)}`);
  return [testa, ...corpo, nota].join('\n');
}
