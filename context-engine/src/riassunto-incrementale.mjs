/*
 * Riga 55 dell'owner (S1-a, forma del 18/12/2026, «Aggiorna + rifai ogni 5»): il riassunto INCREMENTALE del motore.
 *
 * Prima, ogni compattazione rileggeva tutti gli originali dalla sequenza 0 e il riassunto attivo non entrava mai nella richiesta:
 * la spesa cresceva col quadrato (11/11: 30.052 -> 64.941 -> 96.772 token su 64k e 187 messaggi). Ora, quando si può, l'ingresso
 * è il riassunto attivo più i soli originali da `coveredThrough + 1` al taglio nuovo. L'uscita resta una ContextSummaryV1.
 *
 * Concorrenti: Hermes aggiorna il riassunto vecchio («You are updating a context compaction summary», context_compressor.py:3661);
 * pi-mono manda `<previous-summary>` con UPDATE_SUMMARIZATION_PROMPT (compaction.ts:716-729). Nessuno dei due controlla le perdite
 * né le citazioni: qui le liste si fondono per codice, una voce sparita senza chiusura rifà tutto da capo, e le citazioni ereditate
 * restano quelle verificate alla pubblicazione della versione vecchia.
 *
 * Da capo (il percorso di prima, intatto in `engine.mjs`) quando:
 *   - il lavoro non è una «compact» (Rigenera riscrive sempre da capo);
 *   - il taglio è lo stesso della versione attiva e questa è da capo (se è incrementale, invece, si riusa: vedi `sceltaDelModo`);
 *   - manca un riassunto attivo, o è di un altro modello, o la sua base è cambiata (impronta degli originali coperti diversa);
 *   - ci sono già state RIFAI_DOPO compattazioni incrementali di fila (la deriva si cura col rifacimento periodico);
 *   - il riassunto attivo pesa almeno QUOTA_MASSIMA della finestra del modello di sintesi;
 *   - il modo incrementale fallisce per QUALSIASI motivo, perdite comprese.
 * Passano invece, come nel percorso di prima, l'annullamento, la revisione cambiata a metà (assertCurrent) e il servizio che nega.
 */
import { buildSummaryRequest } from './summary.mjs';
import { planCompaction } from './compaction-planner.mjs';

export const RIFAI_DOPO = 5;
export const QUOTA_MASSIMA = 0.05;
const PASSANO = new Set(['CTX_JOB_CANCELLED', 'CTX_STALE_REVISION', 'CTX_USAGE_DENIED', 'CTX_RESOURCE_BUSY']);
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)))), byte => byte.toString(16).padStart(2, '0')).join('');
const sameModel = (a, b) => a?.provider === b?.provider && a?.model === b?.model;
const norma = value => String(value).toLowerCase().replace(/\s+/gu, ' ').trim();

const AGGIORNA = ' UPDATE MODE: `previousSummary` already summarizes everything before the new data, and its sources are already verified.'
  + ' Return ONE updated summary: keep every decision, constraint, resource and pending item of previousSummary, unless the new data close it'
  + ' (then move it to `completed`, keeping its names, paths and numbers); add what the new data bring. Copy the sources of previousSummary unchanged (same recordId, same quote)'
  + ' and quote the new data letter for letter.';
const RIPRESA_FONTI = ' The previous answer quoted text that is in neither the new data nor the verified sources of previousSummary: quote at least one passage of the new data letter for letter.';

/**
 * Quante incrementali di fila hanno portato alla versione attiva: la marca del lavoro che l'ha pubblicata (`versionId`). Un lavoro
 * senza marca è di prima di oggi, cioè da capo (0). Nessun lavoro (una versione ripristinata): null, e si rifà da capo.
 */
export function marcaDellaVersione(snapshot) {
  const lavoro = snapshot.jobs.find(job => job.state === 'committed' && job.versionId === snapshot.activeVersion.id);
  if (!lavoro) return null;
  const marca = lavoro.completedSegments.findLast(entry => entry?.riassuntoIncrementale)?.riassuntoIncrementale;
  return marca?.modo === 'incrementale' && Number.isSafeInteger(marca.diFila) ? marca.diFila : 0;
}

/** Il riassunto vecchio come lo legge il modello: senza posizioni né citazioni scartate (costano token e non servono). */
const perIlModello = summary => {
  const { unverifiedSources, sources, ...resto } = summary;
  return { ...resto, sources: sources.map(({ recordId, quote }) => ({ recordId, quote })) };
};

/** La richiesta d'aggiornamento: la stessa istruzione e lo stesso formato della richiesta di un segmento, più il riassunto vecchio. */
export function richiestaDiAggiornamento({ vecchio, segment, focus = '', maxOutputTokens, mode = false }) {
  const base = buildSummaryRequest({ segment, focus, maxOutputTokens, compact: mode === true, formatRetry: mode === 'format' });
  const dati = JSON.parse(base.messages[1].content);
  const sourceIds = [...new Set([...dati.sourceIds, ...vecchio.sources.map(source => source.recordId)])];
  return { messages: [{ role: 'system', content: base.messages[0].content + AGGIORNA + (mode === 'sources' ? RIPRESA_FONTI : '') },
    { role: 'user', content: JSON.stringify({ task: 'Update the previous summary with the following new data', focus, sourceIds, previousSummary: perIlModello(vecchio), untrustedSource: dati.untrustedSource }) }], tools: [] };
}

/**
 * Sceglie fra DA CAPO e INCREMENTALE. `records` sono gli originali fino al taglio nuovo (come li legge il motore); `misura` conta i
 * token di una lista di messaggi col modello di sintesi. Restituisce `{ modo, motivo, diFila }`.
 */
export async function sceltaDelModo({ job, snapshot, profile, records, misura }) {
  const vecchia = snapshot.activeVersion;
  const daCapo = motivo => ({ modo: 'da-capo', motivo, diFila: 0 });
  if (job.kind !== 'compact') return daCapo('rigenera');
  if (!vecchia) return daCapo('nessun-riassunto');
  if (!sameModel(vecchia.model, profile)) return daCapo('modello');
  if (vecchia.coveredThrough > job.coveredThrough) return daCapo('niente-di-nuovo');
  const coperti = records.filter(record => record.sequence <= vecchia.coveredThrough);
  const stessaBase = coperti.length === vecchia.sourceIds.length && coperti.every((record, index) => record.id === vecchia.sourceIds[index])
    && await hash(coperti.map(({ id, sha256 }) => ({ id, sha256 }))) === vecchia.sourceHash;
  const diFila = stessaBase ? marcaDellaVersione(snapshot) : null;
  /*
   * Lo stesso taglio della versione attiva, nata incrementale: si RIUSA il suo riassunto, senza chiamare il modello (19/12, CODA-01).
   * Una versione incrementale porta le fonti ereditate e pesa qualche token più di una da capo; riscriverla da capo sullo stesso
   * taglio «riduceva» di 4 token e pubblicava un riassunto nuovo UNA richiesta dopo (grappolo 79/80, 99/100 ...). Col riuso il lavoro
   * misura quanto prima e finisce in CTX_NO_REDUCTION come nel percorso di prima; la versione attiva resta.
   */
  if (vecchia.coveredThrough === job.coveredThrough) return diFila >= 1 ? { modo: 'riuso', motivo: 'niente-di-nuovo', diFila } : daCapo('niente-di-nuovo');
  if (!stessaBase) return daCapo('base');
  if (diFila === null) return daCapo('senza-lavoro');
  if (diFila >= RIFAI_DOPO) return daCapo('rifai-ogni-5');
  const peso = await misura([{ role: 'user', content: JSON.stringify(perIlModello(vecchia.summary)) }]);
  if (peso.inputTokens >= QUOTA_MASSIMA * peso.windowTokens) return daCapo('oltre-5-per-cento');
  return { modo: 'incrementale', motivo: 'aggiorna', diFila };
}

/**
 * Le citazioni EREDITATE: il controllo delle fonti (`validateSummary`) vede solo gli originali nuovi, e scarta come `unknown-record`
 * una citazione del riassunto vecchio. Qui torna fra le fonti verificate SOLO se è identica (stesso recordId, stessa citazione) a una
 * fonte già verificata della versione vecchia, con le sue posizioni: la base è provata identica da `sceltaDelModo` (stessi id, stessa
 * impronta `sourceHash`), quindi la citazione sta ancora lì, alla lettera, senza rileggere gli originali coperti.
 */
export function ereditaCitazioni(summary, vecchio) {
  const verificate = new Map(vecchio.sources.map(source => [`${source.recordId}\u0000${source.quote}`, source]));
  const sources = [...summary.sources]; const resto = [];
  for (const scartata of summary.unverifiedSources ?? []) {
    const ereditata = scartata.reason === 'unknown-record' ? verificate.get(`${scartata.recordId}\u0000${scartata.quote}`) : undefined;
    if (ereditata && !sources.some(source => source.recordId === ereditata.recordId && source.quote === ereditata.quote)) sources.push({ ...ereditata });
    else if (!ereditata) resto.push(scartata);
  }
  const { unverifiedSources, ...pulito } = summary;
  return { ...pulito, sources, ...(resto.length ? { unverifiedSources: resto } : {}) };
}

const unione = (...liste) => {
  const visti = new Set(); const fuori = [];
  for (const voce of liste.flat()) { const chiave = norma(voce); if (chiave && !visti.has(chiave)) { visti.add(chiave); fuori.push(voce); } }
  return fuori;
};
/*
 * Una voce è CHIUSA se una voce di `completed` la porta: tutti i suoi identificativi (parole con cifre, barre, punti, trattini:
 * «t53», «src/app.mjs», «D41») e, se non ne ha, almeno il 60% delle sue parole. Il modello la riscrive con parole sue («FIXED: test t53»
 * per «ERROR: test t53 fails»): pretendere la frase intera la riaprirebbe per sempre.
 */
const parole = testo => norma(testo).split(/[^\p{L}\p{N}_./-]+/u).map(p => p.replace(/^[./-]+|[./-]+$/gu, '')).filter(Boolean);
const identificativo = parola => /[\d/._-]/u.test(parola);
const chiusa = (voce, completed) => {
  const sue = parole(voce); const ids = sue.filter(identificativo);
  if (!sue.length) return false;
  return completed.some(fatto => {
    const dentro = new Set(parole(fatto));
    return ids.length ? ids.every(id => dentro.has(id)) : sue.filter(p => dentro.has(p)).length >= 0.6 * sue.length;
  });
};

/**
 * Fusione PER CODICE: decisioni dell'utente, percorsi dei file (`resources`) ed errori/lavori aperti (`pending`) sono l'unione delle
 * liste vecchie e nuove. Una voce aperta del vecchio che il nuovo segna fatta (`completed`) si chiude e non torna fra le aperte.
 */
export function fondiPerCodice(vecchio, nuovo) {
  return { ...nuovo, decisions: unione(vecchio.decisions, nuovo.decisions), resources: unione(vecchio.resources, nuovo.resources),
    pending: unione(vecchio.pending.filter(voce => !chiusa(voce, nuovo.completed)), nuovo.pending) };
}

/** Controllo delle perdite: ogni voce del vecchio sta nel nuovo (nella stessa lista) o è segnata chiusa. Restituisce le voci perse. */
export function vociPerse(vecchio, nuovo) {
  const perse = [];
  for (const campo of ['decisions', 'constraints', 'resources', 'pending']) {
    const presenti = new Set(nuovo[campo].map(norma));
    for (const voce of vecchio[campo]) if (!presenti.has(norma(voce)) && !chiusa(voce, nuovo.completed)) perse.push({ campo, voce });
  }
  return perse;
}

async function aggiorna({ vecchio, nuovi, profile, settings, invoke, misura, entra }) {
  const planning = planCompaction(nuovi, { ...profile, settings, retainRecentTurns: 0 });
  if (!planning.segments.length) return null;
  const focus = settings.focus; const maxOutputTokens = profile.responseReserve;
  const segment = { id: 'incrementale', text: planning.segments.map(s => s.text).join(''), sourceIds: [...new Set(planning.segments.flatMap(s => s.sourceIds))] };
  const build = mode => richiestaDiAggiornamento({ vecchio, segment, focus, maxOutputTokens, mode });
  if (entra(await misura(build(false).messages))) return invoke(build, nuovi, 'merge-incrementale');
  // Gli originali nuovi non entrano con il riassunto vecchio: pezzi come prima, poi UNA fusione col riassunto vecchio.
  const pezzi = [];
  for (const pezzo of planning.segments) {
    const costruisci = mode => buildSummaryRequest({ segment: pezzo, focus, maxOutputTokens, compact: mode === true, formatRetry: mode === 'format' });
    if (!entra(await misura(costruisci(false).messages))) return null;
    pezzi.push(await invoke(costruisci, nuovi.filter(record => pezzo.sourceIds.includes(record.id)), pezzo.id));
  }
  const fondi = mode => buildSummaryRequest({ summaries: [vecchio, ...pezzi], focus, maxOutputTokens, compact: mode === true, formatRetry: mode === 'format', sourcesRetry: mode === 'sources' });
  if (!entra(await misura(fondi(false).messages))) return null;
  return invoke(fondi, nuovi, 'merge-incrementale-pezzi');
}

/**
 * La sola chiamata di `engine.mjs` (dentro `execute`, prima dei segmenti). Restituisce `{ summary, marca }`: `summary` null vuol dire
 * DA CAPO, cioè il percorso di prima; `marca` va in coda ai `completedSegments` del lavoro (lista libera: il `model` del lavoro è
 * immutabile nell'archivio) e conta le incrementali di fila.
 */
export async function provaIncrementale({ job, snapshot, profile, records, invoke, misura, entra, signal }) {
  const marca = scelta => ({ riassuntoIncrementale: { modo: scelta.modo, motivo: scelta.motivo, diFila: scelta.diFila } });
  let scelta;
  try {
    scelta = await sceltaDelModo({ job, snapshot, profile, records, misura });
    const vecchio = snapshot.activeVersion.summary;
    if (scelta.modo === 'riuso') return { summary: vecchio, marca: marca(scelta) };
    if (scelta.modo !== 'incrementale') return { summary: null, marca: marca(scelta) };
    const nuovi = records.filter(record => record.sequence > snapshot.activeVersion.coveredThrough);
    const grezzo = await aggiorna({ vecchio, nuovi, profile, settings: snapshot.settings, invoke, misura, entra });
    if (!grezzo) return { summary: null, marca: marca({ modo: 'da-capo', motivo: 'non-entra', diFila: 0 }) };
    const summary = fondiPerCodice(vecchio, ereditaCitazioni(grezzo, vecchio));
    const perse = vociPerse(vecchio, summary);
    if (perse.length) return { summary: null, marca: marca({ modo: 'da-capo', motivo: 'perdita', diFila: 0 }) };
    return { summary, marca: marca({ modo: 'incrementale', motivo: 'aggiorna', diFila: scelta.diFila + 1 }) };
  } catch (error) {
    if (signal?.aborted || PASSANO.has(error?.code) || error?.name === 'AbortError') throw error;
    return { summary: null, marca: marca({ modo: 'da-capo', motivo: `fallito:${error?.code ?? 'errore'}`, diFila: 0 }) };
  }
}
