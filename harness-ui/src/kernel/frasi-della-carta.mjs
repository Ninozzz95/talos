/*
 * Righe 95 e 108 (22/12/2026, 0.2.10): la carta di permesso dice CHE COSA TALOS vuole fare. Prima note, attività, ricordi, Libreria,
 *   ricerche, immagini e strumenti cadevano tutti in «Vuole cambiare qualcosa». Qui, per ogni attrezzo, la frase (inglese + chiave: la
 *   pagina la dice nella lingua della persona) e il dato: il titolo, il testo, il numero dei file.
 * ⛔ Solo testo: chi chiede, quando, i livelli e le chiavi del consenso non leggono questi campi. Mai chiamarli title, question,
 *   percorso, comando o url: quelli accendono altre strade (approvazione dalle notifiche, consenso per file).
 * ⛔ Il dato viene dal modello o da contenuti di fuori: una riga sola, senza controlli né invisibili, coi segreti oscurati, tagliato.
 *   L'ordine conta: un invisibile in mezzo a una chiave la nasconderebbe alla maschera, un taglio prima la renderebbe irriconoscibile.
 */
import { oscuraFormeDiSegreto } from '../forme-di-segreto.mjs';

export const TETTO_TITOLO = 80;
export const TETTO_TESTO = 120;
export const ATTESA_TITOLO_MS = 300;
export const PREFISSO_FRASI = 'server.perm.';

/** Le frasi inglesi, una per ATTREZZO vero (senza il prefisso). Le stesse parole stanno in `frontend/src/i18n/testi/permessi.js`. */
export const FRASI_DELLA_CARTA = Object.freeze({
  generate_image: 'It wants to generate an image',
  library_rename: 'It wants to rename a Library file',
  library_delete: 'It wants to delete from the Library',
  library_export: 'It wants to export from the Library',
  library_context_policy_update: 'It wants to change how the Library enters the context',
  notes_create: 'It wants to create a note',
  notes_update: 'It wants to edit a note',
  notes_delete: 'It wants to delete a note',
  tasks_create: 'It wants to create a task',
  tasks_update: 'It wants to edit a task',
  tasks_delete: 'It wants to delete a task',
  tasks_complete: "It wants to change a task's status",
  memory_write: 'It wants to save a memory',
  memory_update: 'It wants to edit a memory',
  memory_delete: 'It wants to delete a memory',
  research_rename: 'It wants to rename a research',
  research_pause: 'It wants to pause a research',
  research_resume: 'It wants to resume a research',
  research_cancel: 'It wants to cancel a research',
  research_delete: 'It wants to delete a research',
  research_deposit: "It wants to save a research's files",
  tool_create: 'It wants to create a new tool',
  computer_use_places_remove: 'It wants to remove an always allowed place',
});

/** Le varianti che una frase prende dagli argomenti: chiavi interne, mai nomi di attrezzo. */
export const VARIANTI_DELLE_FRASI = Object.freeze({
  library_delete_many: 'It wants to delete several files from the Library',
  policy_mode: 'It wants to change how the Library enters the context: {modo}',
  policy_on: 'It wants to turn on the Library in the context',
  policy_off: 'It wants to turn off the Library in the context',
  policy_include: 'It wants to add Library files to the context',
  policy_exclude: 'It wants to keep Library files out of the context',
  policy_clear: 'It wants to clear the choices about which Library files enter the context',
  policy_undo: 'It wants to undo a change to how the Library enters the context',
  mode_broad: 'all files',
  mode_smart: 'only relevant files',
  mode_ask: 'asking first',
  mode_demand: 'only when needed',
  task_todo: 'It wants to mark a task as to do',
  task_doing: 'It wants to mark a task as in progress',
  task_done: 'It wants to mark a task as done',
});

const haFrase = (nome) => typeof nome === 'string' && Object.hasOwn(FRASI_DELLA_CARTA, nome);

const DI_RIGA = /[\t\n\v\f\r\u0085\u2028\u2029]/gu;
/* DI = Default_Ignorable_Code_Point: riempitivi, selettori di variante e tag Unicode, anche dove non sono Cf; Cf porta i bidi */
const INVISIBILI = /[\p{Cc}\p{Cf}\p{DI}\ufff0-\ufff8]/gu;
/* oltre questo la persona non vede niente: la maschera non deve leggere un testo di megabyte prima di una carta */
const LETTI = 4000;

/** Una riga pulita, senza segreti, di al più `tetto` caratteri veri (l'ultimo è «…» se è tagliata). `''` se non c'è niente da dire. */
export function datoPulito(grezzo, tetto = TETTO_TITOLO) {
  if (typeof grezzo !== 'string' && !Number.isFinite(grezzo)) return '';
  const riga = String(grezzo).slice(0, LETTI).toWellFormed().replace(DI_RIGA, ' ').replace(INVISIBILI, '').replace(/\s+/gu, ' ').trim();
  const lettere = [...oscuraFormeDiSegreto(riga)];
  return lettere.length <= tetto ? lettere.join('') : `${lettere.slice(0, tetto - 1).join('').trimEnd()}…`;
}

const parole = (chiave) => FRASI_DELLA_CARTA[chiave] ?? VARIANTI_DELLE_FRASI[chiave];
const frase = (chiave, dato = '', params = null) => ({
  frase: params ? parole(chiave).replace(/\{(\w+)\}/gu, (_, nome) => params[nome]) : parole(chiave),
  fraseChiave: `${PREFISSO_FRASI}${chiave}`,
  ...(params ? { fraseParams: params } : {}),
  ...(dato ? { datoDellaCarta: dato } : {}),
});

/** Il titolo dall'ospite, in sola lettura, con un tetto di tempo. Un errore, un ritardo o un titolo che non c'è: `''`, mai un'eccezione. */
async function titoloDallOspite(leggi) {
  let sveglia;
  try {
    const tetto = new Promise((risolvi) => { sveglia = setTimeout(risolvi, ATTESA_TITOLO_MS, ''); });
    return datoPulito(await Promise.race([Promise.resolve().then(leggi), tetto]));
  } catch { return ''; } finally { clearTimeout(sveglia); }
}

const quanti = (elenco) => new Set(elenco.filter((id) => typeof id === 'string' && id)).size;
const MODI = Object.freeze({ broad_compat_v1: 'mode_broad', smart_relevant_v1: 'mode_smart', ask_before_use_v1: 'mode_ask', agentic_on_demand_v1: 'mode_demand' });
const STATI = Object.freeze({ todo: 'task_todo', doing: 'task_doing', done: 'task_done' });
const di = (tabella, chiave) => (typeof chiave === 'string' && Object.hasOwn(tabella, chiave) ? tabella[chiave] : null);

function politicaDellaLibreria(a) {
  const file = Array.isArray(a.file_ids) ? String(quanti(a.file_ids)) : '0';
  const modo = di(MODI, a.mode);
  if (a.action === 'set_mode' && modo) return frase('policy_mode', '', { modo: parole(modo), modoChiave: `${PREFISSO_FRASI}${modo}` });
  if (a.action === 'set_enabled' && typeof a.enabled === 'boolean') return frase(a.enabled ? 'policy_on' : 'policy_off');
  if (a.action === 'include_files') return frase('policy_include', file);
  if (a.action === 'exclude_files') return frase('policy_exclude', file);
  if (a.action === 'clear_overrides') return frase('policy_clear');
  if (a.action === 'undo') return frase('policy_undo');
  return frase('library_context_policy_update', datoPulito(a.action));
}

/**
 * I campi di testo della carta di un attrezzo: `{ frase, fraseChiave, fraseParams?, datoDellaCarta? }`, o `{}` se l'attrezzo ha già la sua
 * carta (o se `nome` non è un attrezzo). Non lancia mai: una carta senza titolo è meglio di una carta che non parte.
 * @param {string} nome l'attrezzo
 * @param {unknown} argomenti quelli del modello, non ancora controllati
 * @param {{ onLibreriaOrigine?: Function, onLetturaSezione?: Function }} [ospite] le letture dei titoli; senza, si mostra l'id
 */
export async function datiDellaCarta(nome, argomenti, ospite = {}) {
  if (!haFrase(nome)) return {};
  const a = argomenti && typeof argomenti === 'object' && !Array.isArray(argomenti) ? argomenti : {};
  const sezione = nome.split('_')[0];
  if (nome === 'library_context_policy_update') return politicaDellaLibreria(a);
  if (nome === 'research_deposit') return frase(nome); // il file lo dice già il percorso della carta
  if (nome === 'generate_image') return frase(nome, datoPulito(a.prompt, TETTO_TESTO));
  if (nome === 'computer_use_places_remove') return frase(nome, datoPulito(a.name));
  if (nome.endsWith('_create') || nome === 'memory_write') return frase(nome, datoPulito(a.title) || datoPulito(a.content ?? a.description, TETTO_TESTO));
  if (nome === 'library_delete' && Array.isArray(a.ids)) {
    const n = quanti([a.id, ...a.ids]);
    if (n > 1) return frase('library_delete_many', String(n));
  }
  const id = nome === 'library_export' ? a.reference : a.id ?? (Array.isArray(a.ids) ? a.ids[0] : undefined);
  let titolo = '';
  if (typeof id === 'string' && id) {
    if (sezione === 'library' && typeof ospite?.onLibreriaOrigine === 'function') titolo = await titoloDallOspite(async () => (await ospite.onLibreriaOrigine({ id }))?.nome);
    /* le ricerche mostrano l'id: la loro lettura apre anche il rapporto e tutto il giornale, troppo per un titolo */
    if (['notes', 'tasks', 'memory'].includes(sezione) && typeof ospite?.onLetturaSezione === 'function') titolo = await titoloDallOspite(() => ospite.onLetturaSezione('card_title', { section: sezione, id }));
  }
  const quale = titolo || datoPulito(id);
  const nuovo = datoPulito(nome === 'library_rename' ? a.name : nome.endsWith('_rename') || nome.endsWith('_update') ? a.title : '');
  return frase(nome === 'tasks_complete' ? di(STATI, a.status) ?? nome : nome, nuovo && nuovo !== quale ? [quale, nuovo].filter(Boolean).join(' → ') : quale);
}

/**
 * La domanda all'ospite, con la frase dentro. È l'ULTIMO passo prima della carta: chi non arriva a chiedere (Accesso completo, un sì già
 * dato, un rifiuto) non legge nessun titolo. Un solo oggetto va all'ospite, quindi il giornale e chi ascolta hanno gli stessi campi.
 * La risposta resta dell'ospite; un attrezzo senza frase passa com'era. Fermato durante la lettura: nessuna carta si apre.
 * @param {(domanda: object) => unknown} chiedi la domanda dell'ospite
 * @param {() => ({ id: string, nome: string, argomenti: unknown } | null)} chiamata quella in corso
 * @param {object} ospite le letture dei titoli, come in `datiDellaCarta`
 * @param {AbortSignal} [segnale] lo stop della persona
 */
export function chiediConLaFrase(chiedi, chiamata, ospite, segnale) {
  return (domanda) => {
    if (!haFrase(domanda?.tipo) || domanda.fraseChiave) return chiedi(domanda);
    const inCorso = chiamata();
    const sua = inCorso?.id === domanda.toolCallId && inCorso?.nome === domanda.tipo;
    return datiDellaCarta(domanda.tipo, sua ? inCorso.argomenti : undefined, ospite)
      .then((dati) => (segnale?.aborted ? false : chiedi({ ...domanda, ...dati })));
  };
}
