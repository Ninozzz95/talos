/*
 * C1 (owner 09/10/2026 sera) — L'INTERRUTTORE DEL MOTORE DEL CONTESTO, lato server.
 *
 * Il Context Engine col metodo approvato (livello 1 a regole, livello 2 solo se serve, recupero) è il motore DI SERIE delle
 * conversazioni NUOVE; quelle esistenti restano col legacy. «Motore del contesto» in Impostazioni → Contesto lo spegne: da
 * spento le conversazioni nuove nascono col legacy (come l'auto-compattazione di Claude Code in `/config`).
 * ⛔ Sta sul SERVER, non nelle preferenze del browser: una conversazione nasce anche senza interfaccia (le figlie, i passi dei
 *   Workflow, le automazioni) e deve seguire la stessa scelta. La scelta si legge alla NASCITA e si timbra sulla
 *   conversazione (`session-registry.mjs`, `motoreContesto`): cambiarla non sposta le conversazioni già nate.
 */
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { prontoDaRiscrivere } from './file-rotto.mjs';
import { scriviAtomico } from './research-store.mjs';
import { separaFonteModello } from './model-destination.mjs';
import { FONTE_LOCALE_OSPITE } from './accesso-locale-ospite.mjs';
import { formaDiModelloRiconosciuta } from './kernel/catena-del-riassunto.mjs';
import { controllaFinestraScritta, idSenzaOpenRouter, FINESTRA_SCRITTA_MINIMA, FINESTRA_SCRITTA_MASSIMA } from './finestra-di-ripiego.mjs';
import { calcolaSoglie } from './kernel/compattazione-desktop.mjs';

export const SCHEMA_IMPOSTAZIONI_CONTESTO = 'talos.context-settings.v1';
export const MOTORI_CONTESTO = Object.freeze(['engine', 'legacy']);
/*
 * Contratto C6 «mai aspettare» (CLI e desktop, 27/10/2026) e bozzetto approvato dall'owner il 28/10 (card «Riassunto della conversazione»,
 *   le due scelte in «Avanzate»): il modello che scrive i riassunti e la riserva quando quello è bloccato o non risponde. Di serie NESSUNO:
 *   il modello della conversazione, nessuna riserva — mai indovinati (Hermes `agent/auxiliary_client.py:4627-4640`, contratto §C6).
 *   `null` vuol dire «di serie»; un id è quello del selettore dei modelli (`local:…`, `<fornitore>:…`, `<autore>/<modello>`).
 * R8, prima metà (revisione del Blocco 21, 01/11/2026): la stessa forma del giro (`formaDiModelloRiconosciuta`). Prima la rotta accettava ogni stringa: il giro la
 *   ignorava e la catena stampava «pronto». `conversazione` vale solo per la riserva (`riservaPerLaCatena`, qui sotto). `locale-ospite:` resta ammesso: lo usa il
 *   server del telefono con questo stesso codice, e rifiutarlo su un PC è una decisione da prendere col Mobile.
 */
export const SCELTE_DEL_RIASSUNTO = Object.freeze(['modelloDelRiassunto', 'riservaDelRiassunto']);
const MASSIMO_ID_MODELLO = 256;
/*
 * 11/11/2026 (owner 13:50, v1465, punto 5, «Sì, come Hermes»): la MEMORIA DEI MODELLI scritta dalla persona, `{ <id del modello>: token }`.
 *   Quando la finestra di un modello non si legge TALOS usa una misura prudente (`finestra-di-ripiego.mjs`); qui la persona scrive quella
 *   giusta, e vince su rotta, catalogo e ripiego. Una modifica porta solo i modelli che cambiano (`null` ne toglie uno), gli altri restano.
 *   L'id si salva senza `openrouter:` (lo stesso modello del selettore). Tetto di voci: nessuno ne scrive centinaia, e il file resta piccolo.
 * Giro dopo i revisori (punto 1, MEDIO 1 di A): le memorie stanno nel LORO file, `finestre-dei-modelli.json` accanto a questo. Nel file
 *   delle impostazioni una chiave in più faceva buttare il file intero alla versione di PRIMA (`valida` di `bb7d53e6a` rifiuta ogni chiave
 *   che non conosce): tornando indietro la persona perdeva il motore e il modello del riassunto. E una sola voce storta, scritta a mano,
 *   faceva lo stesso anche qui: ora si scarta SOLO quella voce, con un avviso, come la R8 fa per gli id del riassunto.
 *   I modelli dei motori locali (`local:`, `locale-ospite:`) hanno la finestra VERA del loro motore (`server.mjs`, `finestraDelMotoreLocale`):
 *   una memoria scritta per loro non la userebbe nessuno, e si rifiuta dicendolo.
 */
export const SCHEMA_FINESTRE_DEI_MODELLI = 'talos.model-windows.v1';
export const NOME_FILE_FINESTRE_DEI_MODELLI = 'finestre-dei-modelli.json';
const DEL_MOTORE_LOCALE = /^(?:local|locale-ospite):/iu;
export const CHIAVE_FINESTRE_DEI_MODELLI = 'finestreDeiModelli';
const VOCI_MASSIME_FINESTRE = 200;
/*
 * Riga 31 (owner 11/12/2026, Q1-Q3, progetto PROGETTO-31-FINESTRA-VERA): la FINESTRA DI LAVORO scelta dalla persona, `{ <id>: token }`.
 *   Diversa dalla memoria qui sopra: quella dice quanto e grande la finestra VERA quando non si legge; questa dice fin dove la persona
 *   vuole lavorarci (meno token a messaggio, meno costo), e si sceglie solo DENTRO la finestra vera conosciuta. Di serie nessuna: Automatica,
 *   cioe la finestra vera intera (Q1). Si scrive col valore o con 'auto'/null, che la toglie. Le scelte della carta: 200k/400k/600k/900k e la
 *   finestra vera quando sta sotto 900k (Q3); in Avanzate i passi liberi di 50k da 100k a 900k. Mai piu della finestra vera.
 *   Come Codex (`codex-rs/protocol/src/openai_models.rs`, la finestra effettiva = la finestra x la percentuale, e il tetto dell utente solo
 *   la abbassa) e Hermes (`agent/context_compressor.py`, la soglia dalla finestra vera del modello). Un file suo, come la memoria dei modelli:
 *   una versione di prima non butta le impostazioni per una chiave che non conosce.
 */
export const SCHEMA_FINESTRE_DI_LAVORO = 'talos.working-windows.v1';
export const NOME_FILE_FINESTRE_DI_LAVORO = 'finestre-di-lavoro.json';
export const CHIAVE_FINESTRE_DI_LAVORO = 'finestreDiLavoro';
export const FINESTRA_DI_LAVORO_MINIMA = 100_000;
export const FINESTRA_DI_LAVORO_MASSIMA = 900_000;
export const PASSO_FINESTRA_DI_LAVORO = 50_000;
export const SCELTE_FINESTRA_DI_LAVORO = Object.freeze([200_000, 400_000, 600_000, 900_000]);
/*
 * Riga 31 (Q1 del progetto + giudice v3578, owner 11/12/2026): «Automatica» e la finestra vera intera, TRANNE per i modelli che sul
 *   test dell ago a 600k non hanno fatto almeno 18/20, o che non si sono potuti misurare: per loro Automatica si ferma a ~400k, come
 *   Claude Code (`CHANGELOG.md:134`, il tetto di lavoro sotto la finestra dichiarata). deepseek-v4-pro non si e potuto misurare
 *   (il filtro del conto ha chiuso tutti gli 8 fornitori): resta a 400k finche non lo si misura. Una scelta della persona vince sempre.
 */
export const FINESTRA_AUTOMATICA_NON_MISURATA = 400_000;
export const FINESTRE_AUTOMATICHE = Object.freeze([
  Object.freeze({ modello: /(?:^|[:/])deepseek-v4-pro(?::[a-z0-9._-]+)?$/iu, token: FINESTRA_AUTOMATICA_NON_MISURATA }),
]);
/** La finestra «Automatica» ridotta per questo modello (riga 31), `null` = la finestra vera intera. Mai per i motori locali. */
export function finestraAutomaticaPer(modello) {
  if (typeof modello !== 'string' || !modello.trim() || DEL_MOTORE_LOCALE.test(modello.trim())) return null;
  const id = idSenzaOpenRouter(modello.trim());
  return FINESTRE_AUTOMATICHE.find((v) => v.modello.test(id))?.token ?? null;
}
/* le fonti della finestra vera da cui si puo scegliere: la prudente (finestra ignota) e il motore locale no */
const FONTI_CON_SCELTA = new Set(['persona', 'rotta', 'catalogo']);
const DI_SERIE = Object.freeze({ motore: 'engine', modelloDelRiassunto: null, riservaDelRiassunto: null, finestreDeiModelli: Object.freeze({}), finestreDiLavoro: Object.freeze({}) });
const CHIAVI = new Set(['motore', ...SCELTE_DEL_RIASSUNTO, CHIAVE_FINESTRE_DEI_MODELLI, CHIAVE_FINESTRE_DI_LAVORO]);

const errore = (messaggio) => Object.assign(new Error(messaggio), { code: 'CTX_SETTINGS_INVALID' });

/* R8, seconda metà (forma del Mobile, 01/11/2026): `locale-ospite:` è valido solo dove quella fonte esiste. Su un PC il giro cade con `LOCAL_RUNTIME_NOT_READY`, che non si
   ricorda, e la catena direbbe «pronto» per sempre. `ospitePronto` non serve: dice «nessun modello aperto adesso», e sul telefono una scelta a modello chiuso è valida. */
const dellaFonteOspite = (v) => v.trim().toLowerCase().startsWith(`${FONTE_LOCALE_OSPITE}:`);
const idModello = (k, v, fonteOspite = false) => v === null || (typeof v === 'string' && v.length <= MASSIMO_ID_MODELLO
  && (formaDiModelloRiconosciuta(v) || (k === 'riservaDelRiassunto' && v.trim() === 'conversazione'))
  && (fonteOspite || !dellaFonteOspite(v)));

/**
 * Una modifica: una o più delle tre scelte, nient'altro. Il file salvato si legge con la stessa regola (`completa`): un file di prima
 * di questa card, col solo motore, resta valido e prende le due scelte di serie.
 */
/** Una voce della memoria dei modelli: `{ ok:true, id, valore }` (l'id senza `openrouter:`) o `{ ok:false, motivo, limiti }`. */
function controllaVoceFinestra(id, token) {
  if (typeof id !== 'string' || id.length > MASSIMO_ID_MODELLO || !formaDiModelloRiconosciuta(id) || /\s/u.test(id.trim())) return { ok: false, motivo: `"${String(id).slice(0, 80)}" is not a model id (provider:model or author/model).` };
  if (DEL_MOTORE_LOCALE.test(id.trim())) return { ok: false, motivo: `"${id.trim().slice(0, 80)}" is a local model: TALOS uses the memory its engine opens with, never a written one.` };
  const controllo = controllaFinestraScritta(token);
  if (!controllo.ok) return { ok: false, motivo: controllo.motivo, limiti: true };
  return { ok: true, id: idSenzaOpenRouter(id.trim()), valore: controllo.valore };
}
const AVVISI = Symbol('avvisi');
/**
 * La memoria dei modelli in una SCRITTURA: un oggetto `{ id: token | null }`, tutto o niente. Due id dello stesso modello
 * (`openrouter:a/b` e `a/b`) non si scartano in silenzio: vince l'ultimo e lo si dice (`avvisi`, nella risposta).
 */
function validaFinestre(valore) {
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) throw errore(`${CHIAVE_FINESTRE_DEI_MODELLI} is an object: { "<model id>": tokens or null }.`);
  const voci = Object.entries(valore);
  if (voci.length > VOCI_MASSIME_FINESTRE) throw errore(`${CHIAVE_FINESTRE_DEI_MODELLI} holds at most ${VOCI_MASSIME_FINESTRE} models.`);
  const finestre = {}; const scritteCome = {}; const avvisi = [];
  for (const [id, token] of voci) {
    const voce = controllaVoceFinestra(id, token);
    if (!voce.ok) throw Object.assign(errore(voce.motivo), voce.limiti ? { params: { minimum: FINESTRA_SCRITTA_MINIMA, maximum: FINESTRA_SCRITTA_MASSIMA } } : {});
    if (Object.hasOwn(finestre, voce.id)) {
      avvisi.push(`"${scritteCome[voce.id]}" and "${id}" are the same model (${voce.id}): the last one wins, ${voce.valore === null ? 'automatic' : `${voce.valore.toLocaleString('en-US')} tokens`}.`);
    }
    finestre[voce.id] = voce.valore; scritteCome[voce.id] = id;
  }
  return Object.defineProperty(finestre, AVVISI, { value: avvisi, enumerable: false });
}
/* Riga 31: la FORMA di una finestra di lavoro (sincrona). Se sta dentro la finestra vera lo dice `controllaDentroLaFinestraVera`, dopo. */
const eSceltaAutomatica = (v) => v === null || v === 'auto';
function controllaIdDiLavoro(id) {
  if (typeof id !== 'string' || id.length > MASSIMO_ID_MODELLO || !formaDiModelloRiconosciuta(id) || /\s/u.test(id.trim())) return { ok: false, motivo: `"${String(id).slice(0, 80)}" is not a model id (provider:model or author/model).` };
  if (DEL_MOTORE_LOCALE.test(id.trim())) return { ok: false, motivo: `"${id.trim().slice(0, 80)}" is a local model: its working window is the memory its engine opens with.` };
  return { ok: true, id: idSenzaOpenRouter(id.trim()) };
}
function validaFinestreDiLavoro(valore) {
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) throw errore(`${CHIAVE_FINESTRE_DI_LAVORO} is an object: { "<model id>": tokens or "auto" }.`);
  const voci = Object.entries(valore);
  if (voci.length > VOCI_MASSIME_FINESTRE) throw errore(`${CHIAVE_FINESTRE_DI_LAVORO} holds at most ${VOCI_MASSIME_FINESTRE} models.`);
  const scelte = {};
  for (const [id, token] of voci) {
    const voce = controllaIdDiLavoro(id);
    if (!voce.ok) throw errore(voce.motivo);
    if (!eSceltaAutomatica(token) && !(Number.isSafeInteger(token) && token > 0)) throw errore(`The working window of "${voce.id.slice(0, 80)}" is a whole number of tokens or "auto".`);
    scelte[voce.id] = eSceltaAutomatica(token) ? null : token;
  }
  return scelte;
}
/** Una scelta sta nella carta (Q3): passi di 50k fra 100k e 900k, o la finestra vera quando e sotto 900k; mai oltre la finestra vera. */
export function sceltaDiLavoroAmmessa(token, finestraVera) {
  if (!Number.isSafeInteger(token) || token <= 0 || !Number.isSafeInteger(finestraVera) || finestraVera <= 0 || token > finestraVera) return false;
  if (token === finestraVera && finestraVera < FINESTRA_DI_LAVORO_MASSIMA) return true;
  return token >= FINESTRA_DI_LAVORO_MINIMA && token <= FINESTRA_DI_LAVORO_MASSIMA && token % PASSO_FINESTRA_DI_LAVORO === 0;
}
function valida(valore, fonteOspite = false) {
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) throw errore('Context settings must be an object.');
  const chiavi = Object.keys(valore).filter((k) => k !== 'schema');
  if (!chiavi.length || chiavi.some((k) => !CHIAVI.has(k))) throw errore('Context settings accept only the engine, the two summary choices, the memory of the models and their working windows.');
  if (Object.hasOwn(valore, 'motore') && !MOTORI_CONTESTO.includes(valore.motore)) throw errore('The context engine is "engine" or "legacy".');
  for (const k of SCELTE_DEL_RIASSUNTO) if (Object.hasOwn(valore, k) && !idModello(k, valore[k], fonteOspite)) throw errore(`${k} is a model id (provider:model or author/model, up to ${MASSIMO_ID_MODELLO} characters) or null.`);
  return Object.fromEntries(chiavi.map((k) => [k, k === CHIAVE_FINESTRE_DEI_MODELLI ? validaFinestre(valore[k])
    : k === CHIAVE_FINESTRE_DI_LAVORO ? validaFinestreDiLavoro(valore[k]) : typeof valore[k] === 'string' ? valore[k].trim() : valore[k]]));
}
/* Le memorie si UNISCONO a quelle salvate (una modifica porta solo i modelli che cambiano); un `null` toglie quel modello */
const unisciFinestre = (prima, modifica) => Object.fromEntries(Object.entries({ ...(prima ?? {}), ...(modifica ?? {}) }).filter(([, token]) => token !== null));
const completa = (parziale) => ({ ...DI_SERIE, ...parziale, finestreDeiModelli: unisciFinestre({}, parziale?.finestreDeiModelli),
  finestreDiLavoro: unisciFinestre({}, parziale?.finestreDiLavoro) });
/* Fuori (risposta della rotta e file sul disco) la memoria dei modelli c'è SOLO quando la persona ne ha scritta una: chi non la usa vede
   le tre scelte di prima, byte per byte (il contratto di `GET /api/v1/context-settings` e il file non cambiano per nessun altro).
   Riga 31: la stessa regola per le finestre di lavoro. */
const perFuori = (c) => {
  const { finestreDeiModelli: memorie, finestreDiLavoro: diLavoro, ...resto } = c;
  return { ...resto,
    ...(Object.keys(memorie ?? {}).length ? { finestreDeiModelli: { ...memorie } } : {}),
    ...(Object.keys(diLavoro ?? {}).length ? { finestreDiLavoro: { ...diLavoro } } : {}) };
};
const arrotonda = (n) => Math.round(n * 1e6) / 1e6;
/**
 * Riga 31 (Q1, «il costo accanto alla scelta»): il blocco che la carta della finestra di lavoro riceve. Per ogni scelta i token, la soglia
 *   e l emergenza dalla STESSA funzione del giro (`calcolaSoglie`) e il costo di un messaggio quando la conversazione arriva alla soglia:
 *   a cache fredda (prezzo d ingresso) e calda (prezzo della lettura dalla cache, `null` se il catalogo non lo dice). Dollari, arrotondati.
 *   `prezzi`: 'noti', 'ignoti' (niente numero inventato) o 'locale' (il motore sul PC non costa a messaggio).
 * @param {{ finestra:number|null, fonte:string|null, scelta:number|null, prezzo:{in:number,out:number}|null, prezzoCacheLettura?:number|null, uscita?:number|null }} d
 */
export function descriviFinestraDiLavoro({ finestra, fonte, scelta = null, prezzo = null, prezzoCacheLettura = null, uscita = null, automatica = null } = {}) {
  const vera = Number.isSafeInteger(finestra) && finestra > 0 ? finestra : null;
  const locale = fonte === 'motore-locale';
  /* riga 31, v3578: l Automatica ridotta (`finestraAutomaticaPer`) vale solo se sta sotto la finestra vera, e mai per il motore locale */
  const autoRidotta = !locale && Number.isSafeInteger(automatica) && automatica > 0 && (vera === null || automatica < vera) ? automatica : null;
  const conScelta = vera !== null && FONTI_CON_SCELTA.has(fonte);
  const prezzi = locale ? 'locale' : prezzo && Number.isFinite(prezzo.in) ? 'noti' : 'ignoti';
  const costo = (soglia) => (prezzi !== 'noti' ? null : { freddo: arrotonda((soglia * prezzo.in) / 1e6),
    caldo: Number.isFinite(prezzoCacheLettura) ? arrotonda((soglia * prezzoCacheLettura) / 1e6) : null, valuta: 'USD' });
  const voce = (valore) => {
    const s = calcolaSoglie({ finestraToken: vera, finestraDiLavoro: valore === 'auto' ? autoRidotta : valore, uscitaToken: uscita });
    return { valore, token: s.finestraDiLavoroEffettiva, soglia: s.soglia, emergenza: s.emergenza, costoPerMessaggio: costo(s.soglia) };
  };
  const valori = ['auto'];
  if (conScelta) {
    for (const v of SCELTE_FINESTRA_DI_LAVORO) if (v < vera) valori.push(v);
    if (vera < FINESTRA_DI_LAVORO_MASSIMA) valori.push(vera);
  }
  const scelte = valori.map(voce);
  const attiva = conScelta && sceltaDiLavoroAmmessa(scelta, vera) ? scelta : 'auto';
  const corrente = scelte.find((s) => s.valore === attiva) ?? voce(attiva);
  return { finestra: vera, fonte: fonte ?? null, scelta: attiva, token: corrente.token, soglia: corrente.soglia, emergenza: corrente.emergenza,
    prezzi, scelte, passo: PASSO_FINESTRA_DI_LAVORO, minima: FINESTRA_DI_LAVORO_MINIMA, massima: conScelta ? Math.min(vera, FINESTRA_DI_LAVORO_MASSIMA) : null };
}
/* Banco del 01/11/2026: qui si salva un id, e la catena, il registro e il motore leggono `{ provider, model }` o `'conversazione'`: una riserva
   salvata non la usava nessuno, e un oggetto non si può salvare. Si traduce qui, una volta, per tutte e tre le strade. */
const riservaPerLaCatena = (id) => {
  if (id === null || id === 'conversazione') return id;
  const { fonte, modelloRemoto } = separaFonteModello(id);
  return { provider: fonte, model: modelloRemoto };
};

/**
 * C1, review Y1 (bugfixer, 10/10/2026): QUALI giri passano dai ganci del motore, deciso in modo SINCRONO.
 * Di serie il motore vale per le conversazioni NATE col timbro «engine»; con `TALOS_CONTEXT_TRIAL` solo per quelle della lista.
 * ⛔ Il registro lo chiede PRIMA di andare in asincrono: una conversazione legacy deve partire esattamente come prima di C1,
 *   con `RunStarted` nel buffer al ritorno di `avviaESegui` (`session-registry.mjs`, il contratto delle righe 2385/2527/5976/6114:
 *   «un tick = 148 test, un await = 213»). Lo stesso criterio di `politicaAbilitazione`/`enabledSessionIds` del runtime.
 */
export function giroUsaIlMotore({ trialSessionIds = null } = {}) {
  const lista = Array.isArray(trialSessionIds) ? new Set(trialSessionIds) : null;
  return (sessionId, voce) => (lista ? lista.has(sessionId) : voce?.motoreContesto === 'engine');
}

/**
 * `finestraVeraFn(id)` (riga 31): la finestra VERA del modello, sincrona o asincrona, `null` se ignota. Serve solo a controllare una
 *   finestra di lavoro scritta: senza, nessuna finestra di lavoro si puo salvare (mai una scelta su una finestra che nessuno conosce).
 */
export function createImpostazioniContesto({ file, avvisa = (m) => console.warn(m), fonteOspite = false, finestraVeraFn = null } = {}) {
  if (typeof file !== 'string' || !file) throw errore('The context settings file is required.');
  let corrente = null;
  /* R7 (revisione del Blocco 21, 01/11/2026): chi legge e riscrive sta in fila. La rinomina atomica protegge il file, non l'aggiornamento: due scritture in corsa
     rispondevano 200 tutte e due e la seconda riportava indietro la scelta della prima. Una scrittura fallita non ferma quelle dopo. Come Hermes (`_CONFIG_LOCK` attorno a
     tutto `save_config`, `hermes_cli/config.py:2517`, clone del 24/09). Un processo solo: due server sullo stesso file non si vedono, come prima. */
  let fila = Promise.resolve();
  /* Riga 123 (22/12/2026): per ognuno dei tre file, com'è andata male l'ultima lettura: 'rotto', o l'errore (`file-rotto.mjs`). */
  const guasti = new Map();
  /* R8: un file salvato prima della forma. L'id che nessun giro può usare torna di serie e lo si dice, senza trascinare con sé la scelta del motore. */
  const senzaIdIllegibili = (letto) => {
    if (!letto || typeof letto !== 'object' || Array.isArray(letto)) return letto;
    const pulito = { ...letto };
    for (const k of SCELTE_DEL_RIASSUNTO) {
      if (typeof pulito[k] !== 'string' || idModello(k, pulito[k], fonteOspite)) continue;
      avvisa(`[context-settings] ${file}: ${k} is not a model id: the default applies until it is saved again`);
      pulito[k] = null;
    }
    return pulito;
  };
  const fileFinestre = join(dirname(file), NOME_FILE_FINESTRE_DEI_MODELLI);
  /* Giro dopo i revisori (punto 1): una memoria scritta a mano fuori forma si scarta DA SOLA, con l'avviso; le altre restano */
  const finestreLeggibili = (grezze, da) => {
    if (grezze === undefined || grezze === null) return {};
    if (typeof grezze !== 'object' || Array.isArray(grezze)) { guasti.set(da, 'rotto'); avvisa(`[context-settings] ${da}: ${CHIAVE_FINESTRE_DEI_MODELLI} is not an object: no written memory applies`); return {}; }
    const buone = {};
    for (const [id, token] of Object.entries(grezze).slice(0, VOCI_MASSIME_FINESTRE)) {
      const voce = token === null ? { ok: false, motivo: 'null is not a memory' } : controllaVoceFinestra(id, token);
      if (voce.ok) buone[voce.id] = voce.valore;
      else avvisa(`[context-settings] ${da}: the memory written for "${String(id).slice(0, 80)}" is ignored (${voce.motivo})`);
    }
    return buone;
  };
  const caricaFinestre = () => {
    let testo = null;
    try { testo = readFileSync(fileFinestre, 'utf8'); } catch (e) { if (e?.code !== 'ENOENT') { guasti.set(fileFinestre, e); avvisa(`[context-settings] ${fileFinestre} cannot be read (${e?.code}): no written memory applies`); } }
    if (testo === null) return null;
    try {
      const grezze = JSON.parse(testo)?.[CHIAVE_FINESTRE_DEI_MODELLI] ?? null;
      if (grezze === null) guasti.set(fileFinestre, 'rotto');
      return finestreLeggibili(grezze, fileFinestre);
    } catch (e) {
      guasti.set(fileFinestre, 'rotto');
      avvisa(`[context-settings] ${fileFinestre} is unreadable (${e?.message ?? e}): no written memory applies until it is saved again`);
      return {};
    }
  };
  /* Riga 31: le finestre di lavoro nel loro file. Una voce storta scritta a mano si scarta da sola, con l avviso; le altre restano.
     Qui solo la forma: una scelta piu grande della finestra vera non fa danni, il giro prende il minimo (`calcolaSoglie`). */
  const fileDiLavoro = join(dirname(file), NOME_FILE_FINESTRE_DI_LAVORO);
  const caricaDiLavoro = () => {
    let testo = null;
    try { testo = readFileSync(fileDiLavoro, 'utf8'); } catch (e) { if (e?.code !== 'ENOENT') { guasti.set(fileDiLavoro, e); avvisa(`[context-settings] ${fileDiLavoro} cannot be read (${e?.code}): the working windows are automatic`); } }
    if (testo === null) return {};
    let grezze;
    guasti.set(fileDiLavoro, 'rotto'); // finché non si arriva alle voci
    try { grezze = JSON.parse(testo)?.[CHIAVE_FINESTRE_DI_LAVORO]; } catch (e) {
      avvisa(`[context-settings] ${fileDiLavoro} is unreadable (${e?.message ?? e}): the working windows are automatic until one is saved again`);
      return {};
    }
    if (grezze === undefined || grezze === null) return {};
    if (typeof grezze !== 'object' || Array.isArray(grezze)) { avvisa(`[context-settings] ${fileDiLavoro}: ${CHIAVE_FINESTRE_DI_LAVORO} is not an object: the working windows are automatic`); return {}; }
    guasti.delete(fileDiLavoro);
    const buone = {};
    for (const [id, token] of Object.entries(grezze).slice(0, VOCI_MASSIME_FINESTRE)) {
      const voce = controllaIdDiLavoro(id);
      if (voce.ok && Number.isSafeInteger(token) && token > 0 && token <= FINESTRA_SCRITTA_MASSIMA) buone[voce.id] = token;
      else avvisa(`[context-settings] ${fileDiLavoro}: the working window written for "${String(id).slice(0, 80)}" is ignored`);
    }
    return buone;
  };
  /* Q2: si sceglie solo DENTRO la finestra vera conosciuta; la finestra si chiede fuori dalla fila (puo leggere il catalogo dalla rete) */
  const controllaDentroLaFinestraVera = async (scelte) => {
    for (const [id, token] of Object.entries(scelte ?? {})) {
      if (token === null) continue;
      let vera = null;
      try { vera = typeof finestraVeraFn === 'function' ? await finestraVeraFn(id) : null; } catch { vera = null; }
      if (!Number.isSafeInteger(vera) || vera <= 0) throw errore(`The real window of "${id.slice(0, 80)}" is not known: its working window stays automatic.`);
      if (!sceltaDiLavoroAmmessa(token, vera)) {
        throw Object.assign(errore(`The working window of "${id.slice(0, 80)}" is ${vera < FINESTRA_DI_LAVORO_MASSIMA ?`its real window (${vera.toLocaleString('en-US')} tokens) or ` : ''}a step of ${PASSO_FINESTRA_DI_LAVORO.toLocaleString('en-US')} tokens between ${FINESTRA_DI_LAVORO_MINIMA.toLocaleString('en-US')} and ${Math.min(vera, FINESTRA_DI_LAVORO_MASSIMA).toLocaleString('en-US')}, never more than its real window.`),
        { params: { realWindow: vera, minimum: FINESTRA_DI_LAVORO_MINIMA, maximum: Math.min(vera, FINESTRA_DI_LAVORO_MASSIMA), step: PASSO_FINESTRA_DI_LAVORO } });
      }
    }
  };
  const daTesto = (testo) => {
    try {
      const letto = JSON.parse(testo);
      /* una memoria nel file delle impostazioni (forma provvisoria di questo ramo, mai rilasciata) non fa buttare il resto: si legge a parte */
      const oggetto = letto && typeof letto === 'object' && !Array.isArray(letto);
      const { [CHIAVE_FINESTRE_DEI_MODELLI]: nelFile = undefined, [CHIAVE_FINESTRE_DI_LAVORO]: _diLavoroNelFile = undefined, ...resto } = oggetto ? letto : {};
      const base = completa(valida(senzaIdIllegibili(oggetto ? resto : letto), fonteOspite));
      return { ...base, finestreDeiModelli: finestreLeggibili(nelFile, file) };
    } catch (e) {
      guasti.set(file, 'rotto');
      avvisa(`[context-settings] ${file} is unreadable (${e?.code ?? e?.message ?? e}): the default applies until it is saved again`);
      return { ...DI_SERIE };
    }
  };
  /* Una conversazione nuova nasce in modo SINCRONO nel registro: la prima lettura è sincrona, le scritture aggiornano la copia. */
  const conLeFinestre = (impostazioni) => {
    const dalFile = caricaFinestre();
    const conMemorie = dalFile === null ? impostazioni : { ...impostazioni, finestreDeiModelli: dalFile };
    return { ...conMemorie, finestreDiLavoro: caricaDiLavoro() };
  };
  const daLetto = (testo, mancata) => {
    if (mancata && mancata.code !== 'ENOENT') { guasti.set(file, mancata); avvisa(`[context-settings] ${file} cannot be read (${mancata.code}): the default applies`); }
    return conLeFinestre(testo === null ? { ...DI_SERIE } : daTesto(testo));
  };
  const caricaSincrono = () => {
    if (corrente) return corrente;
    let testo = null;
    let mancata = null;
    try { testo = readFileSync(file, 'utf8'); } catch (e) { mancata = e; }
    corrente = daLetto(testo, mancata);
    return corrente;
  };
  /** Riga 31: la finestra di lavoro scelta per questo modello, sincrona come la memoria; `null` = Automatica (la finestra vera intera). */
  const finestraDiLavoroPer = (modello) => {
    if (typeof modello !== 'string' || !modello) return null;
    const token = caricaSincrono().finestreDiLavoro?.[idSenzaOpenRouter(modello.trim())];
    return Number.isSafeInteger(token) ? token : null;
  };
  return Object.freeze({
    async leggi() {
      if (corrente) return perFuori(corrente);
      let testo = null;
      let mancata = null;
      try { testo = await readFile(file, 'utf8'); } catch (e) { mancata = e; }
      /* ??= (R7): mentre il file si leggeva può essere finita una scrittura, e il testo in mano è quello di prima */
      corrente ??= daLetto(testo, mancata);
      return perFuori(corrente);
    },
    /** Una o più scelte alla volta: le altre restano com'erano (l'interruttore del motore non azzera il modello del riassunto). */
    async scrivi(valore) {
      const modifica = valida(valore, fonteOspite);
      await controllaDentroLaFinestraVera(modifica.finestreDiLavoro);
      const turno = fila.then(async () => {
        if (guasti.size) { corrente = null; guasti.clear(); } // l'ultima lettura era andata male: chi scrive rilegge, il file può essere tornato
        const prima = caricaSincrono();
        const nuovo = completa({ ...prima, ...modifica, finestreDeiModelli: unisciFinestre(prima.finestreDeiModelli, modifica.finestreDeiModelli),
          finestreDiLavoro: unisciFinestre(prima.finestreDiLavoro, modifica.finestreDiLavoro) });
        /* due file (punto 1): le memorie nel loro, e il file delle impostazioni con le sole chiavi che ogni versione sa leggere */
        const daScrivere = [];
        if (Object.hasOwn(modifica, CHIAVE_FINESTRE_DEI_MODELLI)) daScrivere.push([fileFinestre, { schema: SCHEMA_FINESTRE_DEI_MODELLI, finestreDeiModelli: nuovo.finestreDeiModelli }]);
        /* riga 31: e le finestre di lavoro nel loro */
        if (Object.hasOwn(modifica, CHIAVE_FINESTRE_DI_LAVORO)) daScrivere.push([fileDiLavoro, { schema: SCHEMA_FINESTRE_DI_LAVORO, finestreDiLavoro: nuovo.finestreDiLavoro }]);
        const { finestreDeiModelli: _aParte, finestreDiLavoro: _diLavoroAParte, ...perIlFile } = nuovo;
        daScrivere.push([file, { schema: SCHEMA_IMPOSTAZIONI_CONTESTO, ...perIlFile }]);
        /* riga 123: prima si guardano tutti, poi si scrive: un file che non si legge ferma il salvataggio prima che ne cambi uno solo */
        for (const [dove] of daScrivere) prontoDaRiscrivere(dove, guasti.get(dove), avvisa);
        for (const [dove, dato] of daScrivere) {
          await scriviAtomico(dove, `${JSON.stringify(dato, null, 2)}\n`);
          guasti.delete(dove);
        }
        corrente = nuovo;
        const avvisi = modifica.finestreDeiModelli?.[AVVISI] ?? [];
        return { ...perFuori(nuovo), ...(avvisi.length ? { avvisi: [...avvisi] } : {}) };
      });
      fila = turno.catch(() => {});
      return turno;
    },
    motorePerUnaConversazioneNuova: () => caricaSincrono().motore,
    /** Le due scelte del riassunto per un giro, lette in modo sincrono come il motore (il registro le chiede prima di andare in asincrono). */
    riassuntoPerUnGiro: () => { const c = caricaSincrono(); return { modelloDelRiassunto: c.modelloDelRiassunto, riservaDelRiassunto: riservaPerLaCatena(c.riservaDelRiassunto) }; },
    /** La memoria scritta dalla persona per questo modello, sincrona (la chiede la scelta della finestra a ogni giro); `null` = nessuna. */
    finestraScrittaPer: (modello) => {
      if (typeof modello !== 'string' || !modello) return null;
      const token = caricaSincrono().finestreDeiModelli?.[idSenzaOpenRouter(modello.trim())];
      return Number.isSafeInteger(token) ? token : null;
    },
    finestraDiLavoroPer,
    /** Riga 31, v3578: la finestra di lavoro DEL GIRO: la scelta della persona, altrimenti l Automatica ridotta del modello, altrimenti `null`. */
    finestraDiLavoroDelGiro: (modello) => finestraDiLavoroPer(modello) ?? finestraAutomaticaPer(modello),
  });
}
