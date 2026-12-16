// @ts-check
/*
 * EV-1, lotto B: il catalogo della persona, `talos:catalogo/persona/<n>` (architettura, cap. 2, «Il secondo piano»). Cresce senza un tetto su
 * quanti componenti né su quali (vincolo assoluto dell'owner, 27/11, punto 1). Tre forme, dalla più portabile alla più libera:
 * - `composto`: un nome nuovo coi suoi parametri, fatto di componenti della base e di altri della persona; si riduce alla base, quindi il
 *   ripiego testuale c'è già;
 * - `con-stile`: un composto più un foglio di stile suo (il cancello degli stili è `stili.mjs`, lotto C);
 * - `libero`: HTML, CSS e JS del modello, che girano nella vista libera L1 in cornice (capitolo 6): in una creazione L0 il cancello lo rifiuta.
 * Le difese stanno su ciò che un componente legge, fa, chiama e fa girare, mai sul suo aspetto: un componente della persona non ha capacità
 * sue, chiama solo le azioni dichiarate della creazione che lo ospita (cap. 2, «Le regole del catalogo della persona»).
 * Il sorgente di un composto è un programma «TALOS pagine» (`lettore.mjs`) con `root`; i parametri sono riferimenti liberi del programma.
 */
import { componenteDiBase } from './catalogo-base.mjs';
import { eImpronta, impronta } from './impronte.mjs';
import { leggi } from './lettore.mjs';

export const FORME = Object.freeze(['composto', 'con-stile', 'libero']);
const NOME = /^[A-Z][A-Za-z0-9]{0,63}$/u;
const PARAMETRO = /^[a-z_][A-Za-z0-9_]{0,63}$/u;
const ID = /^crz_[0-9A-Za-z]{6,40}$/u;

/**
 * @typedef {{ id: string, nome: string, forma: string, versione: number, impronta: string, parametri: readonly string[],
 *   programma: any, stile: string|null, html: string|null }} ComponenteDellaPersona
 */

/**
 * L'impronta di un componente della persona, ricalcolata dal suo contenuto (JSON canonico RFC 8785 di `impronte.mjs`): è quella che
 * `componentiDellaPersona` blocca nel manifesto, quindi non si prende mai sulla parola (revisione EV-1, S6).
 * @param {{ id: string, nome: string, forma: string, versione: number, parametri?: readonly string[], sorgente?: string, stile?: string, html?: string }} c
 */
export function improntaDelComponente(c) {
  return impronta({ id: c.id, nome: c.nome, forma: c.forma, versione: c.versione, parametri: [...(c.parametri ?? [])], sorgente: c.sorgente ?? null,
    stile: c.stile ?? null, html: c.html ?? null });
}

/**
 * Un'`impronta` dichiarata deve essere quella del contenuto (`valoreNonValido` altrimenti); senza, si calcola.
 * @param {{ numero?: number, componenti?: any[] }} [p]
 * @returns {{ ok: true, catalogo: { id: string, nomi: readonly string[], cerca: (nome: string) => ComponenteDellaPersona|undefined } }
 *   | { ok: false, codice: string, percorso: string }}
 */
export function creaCatalogoPersona({ numero = 1, componenti = [] } = {}) {
  if (!Number.isSafeInteger(numero) || numero < 1) return { ok: false, codice: 'valoreNonValido', percorso: 'numero' };
  if (!Array.isArray(componenti)) return { ok: false, codice: 'valoreNonValido', percorso: 'componenti' };
  /** @type {Map<string, ComponenteDellaPersona>} */
  const perNome = new Map();
  for (let i = 0; i < componenti.length; i += 1) {
    const c = componenti[i];
    const p = `componenti[${i}]`;
    const no = (codice, campo) => ({ ok: /** @type {false} */ (false), codice, percorso: `${p}.${campo}` });
    if (c === null || typeof c !== 'object' || Array.isArray(c)) return { ok: false, codice: 'valoreNonValido', percorso: p };
    for (const k of Object.keys(c)) if (!['id', 'nome', 'forma', 'versione', 'impronta', 'parametri', 'sorgente', 'stile', 'html'].includes(k)) return no('campoFuoriSchema', k);
    if (typeof c.id !== 'string' || !ID.test(c.id)) return no('valoreNonValido', 'id');
    /* un nome uguale a uno della base, nel sorgente, sarebbe sempre il componente della base: non si definisce */
    if (typeof c.nome !== 'string' || !NOME.test(c.nome) || componenteDiBase(c.nome) || c.nome === 'Action' || c.nome === 'Query' || c.nome === 'Mutation') return no('valoreNonValido', 'nome');
    if (perNome.has(c.nome)) return no('valoreNonValido', 'nome');
    if (!FORME.includes(c.forma)) return no('valoreNonValido', 'forma');
    if (!Number.isSafeInteger(c.versione) || c.versione < 1) return no('valoreNonValido', 'versione');
    const parametri = c.parametri ?? [];
    if (!Array.isArray(parametri) || parametri.some((x) => typeof x !== 'string' || !PARAMETRO.test(x)) || new Set(parametri).size !== parametri.length) return no('valoreNonValido', 'parametri');
    let programma = null;
    let html = null;
    let stile = null;
    if (c.forma === 'libero') {
      if (typeof c.html !== 'string' || c.html === '') return no('campoMancante', 'html');
      if (c.sorgente !== undefined) return no('campoFuoriSchema', 'sorgente');
      html = c.html;
    } else {
      if (c.html !== undefined) return no('campoFuoriSchema', 'html');
      if (typeof c.sorgente !== 'string') return no('campoMancante', 'sorgente');
      programma = leggi(c.sorgente);
      if (programma.stato !== 'completo') return no(programma.motivo.codice, 'sorgente');
      if (!programma.istruzioni.some((x) => x.nome === 'root')) return no('nessunaRadice', 'sorgente');
      /* nessuna capacità sua e nessuno stato suo: legge e fa solo ciò che la creazione che lo ospita gli passa */
      if (programma.istruzioni.some((x) => x.tipo === 'query' || x.tipo === 'mutation')) return no('capacitaNonDichiarata', 'sorgente');
      if (programma.istruzioni.some((x) => x.tipo === 'stato')) return no('valoreNonValido', 'sorgente');
    }
    if (c.forma === 'con-stile') {
      if (typeof c.stile !== 'string') return no('campoMancante', 'stile');
      stile = c.stile;
    } else if (c.stile !== undefined) return no('campoFuoriSchema', 'stile'); // lo stile di un libero sta nel suo HTML, in cornice
    const vera = improntaDelComponente({ ...c, parametri });
    if (c.impronta !== undefined && (!eImpronta(c.impronta) || c.impronta !== vera)) return no('valoreNonValido', 'impronta');
    perNome.set(c.nome, Object.freeze({ id: c.id, nome: c.nome, forma: c.forma, versione: c.versione, impronta: vera, parametri: Object.freeze([...parametri]), programma, stile, html }));
  }
  const id = `talos:catalogo/persona/${numero}`;
  return { ok: true, catalogo: Object.freeze({ id, nomi: Object.freeze([...perNome.keys()]), cerca: (nome) => perNome.get(nome) }) };
}

/** Il catalogo vuoto (una creazione senza componenti della persona). */
export const CATALOGO_PERSONA_VUOTO = /** @type {any} */ (creaCatalogoPersona()).catalogo;
