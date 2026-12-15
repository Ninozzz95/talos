// @ts-check
/*
 * EV-1, lotto B: il compilatore deterministico da «TALOS pagine» (`lettore.mjs`) a un documento A2UI 1.0 (architettura, cap. 1, strato
 * «Documento»: lo scrive il compilatore del nucleo, i disegnatori di PC, telefono e terminale lo leggono senza il lettore).
 *
 * - `createSurface` con `version: "1.0"` e `catalogId`, MAI `theme` («A v1.0 `createSurface` that carries `theme` is invalid.»,
 *   `a2ui-2026-11-27/specification/v1_0/docs/a2ui_protocol.md:39`); componenti in lista piatta, con `"id": "root"` per la radice (`:180`);
 * - `surfaceId = <idCreazione>.<superficie>.<versione>.<posto>.<istanza>`: la stessa superficie si apre in più posti insieme, e un id doppio
 *   è un errore d'integrità per A2UI (`:178`);
 * - i legami ai dati sono `{"@path": …}` (JSON Pointer, `:128`): `$x` → `/stato/x`, una `Query` → `/dati/<nome>`, l'esito di una `Mutation`
 *   → `/esiti/<nome>`; dentro `@Each` il modello ripetuto usa percorsi relativi (`:131`, «template … componentId … path»);
 * - le azioni: `{"event": …}` verso il server (`@Run` di una `Mutation` col NOME DICHIARATO dell'azione, `@ToAssistant`), `{"functionCall": …}`
 *   per ciò che resta nel disegnatore (`@Set`, `@Reset`, `@OpenUrl`, che A2UI esegue solo dopo un gesto vero, `:889`);
 * - ternario, confronti e logica diventano chiamate di funzione del catalogo (`talos_se`, `talos_confronta`, `talos_e`, `talos_o`,
 *   `talos_non`): le funzioni non sono mai codice («avoid sending raw executable code across the wire», `a2ui_protocol.md:302`).
 * Le letture (`Query`) e le azioni (`Mutation`) non stanno nel documento: escono a parte (`letture`, `azioni`) perché le esegue il SERVER,
 * mai il disegnatore (cap. 5). Un componente della persona si espande nella base dentro un involucro col suo `@catalogId` (cap. 2,
 * «mixable catalogs», `a2ui_protocol.md:513`), così chi non lo conosce disegna il contenuto di base.
 * Determinismo: niente ore, niente caso, ordine fisso (visita in profondità): due compilazioni uguali sono uguali byte per byte.
 * Nel modo `parziale` (anteprima mentre il modello scrive) un riferimento irrisolto NON compare (cap. 3, punto 4; `src/blocchi/lettore.mjs:15-16`).
 */
import { ID_CATALOGO_BASE, bloccoDalComponente, componenteDiBase, controlloSenzaTetti } from './catalogo-base.mjs';
import { CATALOGO_PERSONA_VUOTO } from './catalogo-persona.mjs';
import { improntaDiTesto } from './impronte.mjs';
import { TETTI } from './tetti.mjs';

export const VERSIONE_DEL_COMPILATORE = 'tep-1.0.0';
const ASSENTE = Symbol('assente');

class Rotto {
  /** @param {string} codice @param {string} [campo] */
  constructor(codice, campo) { this.codice = codice; this.campo = campo; }
}
const rompi = (codice, campo) => { throw new Rotto(codice, campo); };
const ePercorso = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && typeof v['@path'] === 'string' && Object.keys(v).length === 1;
const puntatore = (campo) => campo.replace(/~/gu, '~0').replace(/\//gu, '~1');
const unisciPercorso = (p, campo) => (p === '.' ? puntatore(campo) : `${p}/${puntatore(campo)}`);

/** @param {{ idCreazione: string, superficie: string, versione: number, posto: string, istanza: number }} p */
export function surfaceIdDi({ idCreazione, superficie, versione, posto, istanza }) {
  return `${idCreazione}.${superficie}.${versione}.${posto}.${istanza}`;
}

/** Vero se un valore compilato contiene un legame o una chiamata: allora si controlla quando si disegna, non qui. */
function eDinamico(v) {
  if (v === null || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.some(eDinamico);
  if (Object.hasOwn(v, '@path') || Object.hasOwn(v, '@call')) return true;
  return Object.values(v).some(eDinamico);
}

/** Un dato contro uno schema dei blocchi senza tetti: tipi, obbligatori, `minimo`, campi fuori schema. */
export function validaDato(v, s, percorso) {
  switch (s?.t) {
    case 'testo': if (typeof v !== 'string' || v.trim() === '') rompi('valoreNonValido', percorso); return;
    case 'numero': if (typeof v !== 'number' || !Number.isFinite(v)) rompi('valoreNonValido', percorso); return;
    case 'logico': if (typeof v !== 'boolean') rompi('valoreNonValido', percorso); return;
    case 'scelta': if (!s.valori.includes(v)) rompi('valoreNonValido', percorso); return;
    case 'testo-o-numero': if (!(typeof v === 'number' && Number.isFinite(v)) && !(typeof v === 'string' && v.trim() !== '')) rompi('valoreNonValido', percorso); return;
    case 'cella': if (v !== null && typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) rompi('valoreNonValido', percorso); return;
    case 'lista':
      if (!Array.isArray(v)) rompi('valoreNonValido', percorso);
      if (v.length < (s.minimo ?? 0)) rompi('valoreNonValido', percorso);
      v.forEach((x, i) => validaDato(x, s.di, `${percorso}[${i}]`));
      return;
    case 'oggetto':
      if (v === null || typeof v !== 'object' || Array.isArray(v)) rompi('valoreNonValido', percorso);
      for (const k of Object.keys(v)) if (!s.campi.some((c) => c.nome === k)) rompi('campoFuoriSchema', `${percorso}.${k}`);
      for (const c of s.campi) {
        if (v[c.nome] === undefined || v[c.nome] === null) { if (c.obbligatorio) rompi('campoMancante', `${percorso}.${c.nome}`); continue; }
        validaDato(v[c.nome], c.schema, `${percorso}.${c.nome}`);
      }
      return;
    default: rompi('erroreInterno', percorso);
  }
}

let numeroDiProgramma = 0;
const idDeiProgrammi = new WeakMap();
const idDelProgramma = (istr) => { if (!idDeiProgrammi.has(istr)) idDeiProgrammi.set(istr, (numeroDiProgramma += 1)); return idDeiProgrammi.get(istr); };
const perNome = (istruzioni) => { const m = new Map(); for (const x of istruzioni) m.set(x.nome, x); return m; };

/**
 * @typedef {{ idCreazione?: string, superficie?: string, versione?: number, posto?: string, istanza?: number, catalogoPersona?: any,
 *   parziale?: boolean, tetti?: typeof TETTI }} Opzioni
 */

/**
 * Compila un programma letto (`lettore.mjs`, completo; o l'istantanea con `parziale: true`).
 * @param {any} programma
 * @param {Opzioni} [opzioni]
 */
export function compila(programma, opzioni = {}) {
  const { idCreazione = 'crz_anteprima', superficie = 'principale', versione = 0, posto = 'pagina', istanza = 1,
    catalogoPersona = CATALOGO_PERSONA_VUOTO, parziale = false, tetti = TETTI } = opzioni;
  if (programma?.stato === 'rotto') return { ok: false, codice: programma.motivo.codice, campo: programma.motivo.campo, riga: programma.motivo.riga };
  if (!parziale && programma?.stato !== 'completo') return { ok: false, codice: 'bloccoIncompleto' };
  const ctx = { componenti: [], ids: new Set(), avvisi: [], letture: [], azioni: [], stato: {}, dati: {}, esiti: {}, aperti: new Set(),
    espansioni: 0, pila: [], inizio: performance.now(), parziale, catalogoPersona, tetti, gradini: new Set(['L0']), dellaPersona: new Map(), riga: 0 };
  try {
    const istr = perNome(programma.istruzioni ?? []);
    const env = { istr, params: null, loop: null };
    for (const x of istr.values()) {
      ctx.riga = x.riga;
      if (x.tipo === 'stato') ctx.stato[x.nome.slice(1)] = statico(x.espr);
      else if (x.tipo === 'query') {
        const capacita = nomeLetterale(x.espr.capacita, 'Query');
        const ogni = x.espr.aggiornaOgni;
        if (ogni !== null && !(ogni.k === 'lett' && Number.isFinite(ogni.v) && ogni.v > 0)) rompi('valoreNonValido', `${x.nome}.aggiornaOgni`);
        ctx.letture.push({ id: x.nome, capacita, argomenti: valore(x.espr.argomenti, env, ctx), aggiornaOgni: ogni === null ? null : ogni.v, riga: x.riga });
        ctx.dati[x.nome] = statico(x.espr.ripiego);
      } else if (x.tipo === 'mutation') {
        ctx.azioni.push({ id: x.nome, azione: nomeLetterale(x.espr.azione, 'Mutation'), argomenti: valore(x.espr.argomenti, env, ctx), riga: x.riga });
        ctx.esiti[x.nome] = { status: 'idle' };
      }
    }
    const radice = istr.get('root') ?? [...istr.values()].find((x) => x.tipo === 'valore' && x.espr.k === 'comp' && x.espr.nome === 'Pagina');
    if (!radice) {
      if (!parziale) rompi('nessunaRadice');
    } else {
      ctx.riga = radice.riga;
      ctx.aperti.add(`${idDelProgramma(istr)}:${radice.nome}`);
      const id = figlio(radice.espr, env, ctx, 'root', true);
      if (id === ASSENTE && !parziale) rompi('riferimentoMancante', 'root');
    }
    const documento = { version: '1.0', createSurface: { surfaceId: surfaceIdDi({ idCreazione, superficie, versione, posto, istanza }), catalogId: ID_CATALOGO_BASE,
      components: ctx.componenti, dataModel: { stato: ctx.stato, dati: ctx.dati, esiti: ctx.esiti } } };
    return { ok: true, documento, letture: ctx.letture, azioni: ctx.azioni, avvisi: ctx.avvisi, gradini: [...ctx.gradini].sort(),
      componentiDellaPersona: [...ctx.dellaPersona.values()], compilatore: VERSIONE_DEL_COMPILATORE };
  } catch (e) {
    if (e instanceof Rotto) return { ok: false, codice: e.codice, campo: e.campo, riga: ctx.riga };
    if (e instanceof RangeError) return { ok: false, codice: 'troppoGrande', riga: ctx.riga };
    return { ok: false, codice: 'erroreInterno', riga: ctx.riga };
  }
}

/** Un nome di capacità o di azione: SOLO un testo scritto nel sorgente, mai calcolato da un dato (cap. 5, regola 4: `azioneDaDato`). */
function nomeLetterale(espr, dove) {
  if (espr?.k !== 'lett' || typeof espr.v !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.]{0,80}$/u.test(espr.v)) rompi('azioneDaDato', dove);
  return espr.v;
}

/** Un valore che si conosce senza dati (default di uno stato, ripiego di una lettura): letterali, liste, oggetti. */
function statico(espr) {
  switch (espr?.k) {
    case 'lett': return espr.v;
    case 'lista': return espr.voci.map(statico);
    case 'oggetto': return Object.fromEntries(espr.voci.map(([k, v]) => [k, statico(v)]));
    default: return rompi('espressioneNonAmmessa', 'valore di partenza');
  }
}

function tempo(ctx) {
  if (performance.now() - ctx.inizio > ctx.tetti.msDiCompilazione) rompi('troppoGrande', 'tempo');
}

/** Dove porta un nome: la variabile di un `@Each`, un parametro di un componente della persona, un'istruzione del programma. */
function risolvi(nome, env, ctx) {
  if (env.loop && env.loop.nome === nome) return { tipo: 'loop', loop: env.loop };
  if (env.loopEsterni?.has(nome)) rompi('valoreNonValido', nome); // A2UI: i percorsi relativi vedono solo l'ultimo modello ripetuto
  if (env.params?.has(nome)) return { tipo: 'param', ...env.params.get(nome) };
  const x = env.istr.get(nome);
  if (x) return { tipo: 'istr', x };
  if (ctx.parziale) return null;
  return rompi('riferimentoMancante', nome);
}

function conIstruzione(env, ctx, x, fn) {
  const chiave = `${idDelProgramma(env.istr)}:${x.nome}`;
  if (ctx.aperti.has(chiave)) rompi('riferimentoCircolare', x.nome);
  ctx.aperti.add(chiave);
  /* la riga dell'errore è quella dell'istruzione in cui nasce (nel programma, non dentro un composto); dopo un errore resta lì */
  const prima = ctx.riga;
  if (!env.params && Number.isInteger(x.riga)) ctx.riga = x.riga;
  try {
    const fuori = fn();
    ctx.riga = prima;
    return fuori;
  } finally { ctx.aperti.delete(chiave); }
}

function valore(espr, env, ctx) {
  switch (espr.k) {
    case 'lett': return espr.v;
    case 'lista': return espr.voci.map((v) => valore(v, env, ctx)).filter((v) => v !== ASSENTE);
    case 'oggetto': {
      const o = {};
      for (const [k, v] of espr.voci) { const x = valore(v, env, ctx); if (x !== ASSENTE) o[k.startsWith('@') ? `@${k}` : k] = x; }
      return o;
    }
    case 'stato': return { '@path': `/stato/${puntatore(espr.nome.slice(1))}` };
    case 'rif': {
      const r = risolvi(espr.nome, env, ctx);
      if (!r) return ASSENTE;
      if (r.tipo === 'loop') return r.loop.statico ? r.loop.valore : { '@path': '.' };
      if (r.tipo === 'param') return valore(r.espr, r.env, ctx);
      const x = r.x;
      if (x.tipo === 'query') return { '@path': `/dati/${puntatore(x.nome)}` };
      if (x.tipo === 'mutation') return { '@path': `/esiti/${puntatore(x.nome)}` };
      return conIstruzione(env, ctx, x, () => valore(x.espr, env, ctx));
    }
    case 'membro': {
      const base = valore(espr.di, env, ctx);
      if (base === ASSENTE) return ASSENTE;
      if (ePercorso(base)) return { '@path': unisciPercorso(base['@path'], espr.campo) };
      if (base !== null && typeof base === 'object' && !Array.isArray(base) && !eDinamico(base)) return Object.hasOwn(base, espr.campo) ? base[espr.campo] : null;
      return rompi('espressioneNonAmmessa', espr.campo);
    }
    case 'tern': return chiamata('talos_se', { se: valore(espr.se, env, ctx), allora: valore(espr.allora, env, ctx), altrimenti: valore(espr.altrimenti, env, ctx) });
    case 'conf': return chiamata('talos_confronta', { op: espr.op, a: valore(espr.a, env, ctx), b: valore(espr.b, env, ctx) });
    case 'logico': return chiamata(espr.op === '&&' ? 'talos_e' : 'talos_o', { a: valore(espr.a, env, ctx), b: valore(espr.b, env, ctx) });
    case 'non': return chiamata('talos_non', { valore: valore(espr.di, env, ctx) });
    default: return rompi('valoreNonValido', espr.k);
  }
}

function chiamata(nome, args) {
  for (const k of Object.keys(args)) if (args[k] === ASSENTE) return ASSENTE;
  return { '@call': nome, args };
}

/** Un componente in un posto che ne vuole uno: il suo id, o ASSENTE (parziale). */
function figlio(espr, env, ctx, id, radice = false) {
  switch (espr.k) {
    case 'comp': return componente(espr, env, ctx, id, radice);
    case 'rif': {
      const r = risolvi(espr.nome, env, ctx);
      if (!r) return ASSENTE;
      if (r.tipo === 'param') return figlio(r.espr, r.env, ctx, id, radice);
      if (r.tipo !== 'istr' || r.x.tipo !== 'valore') return rompi('valoreNonValido', espr.nome);
      return conIstruzione(env, ctx, r.x, () => figlio(r.x.espr, env, ctx, radice ? id : r.x.nome, radice));
    }
    case 'tern': {
      const se = valore(espr.se, env, ctx);
      const out = { id: unico(ctx, id), component: 'Se' };
      ctx.componenti.push(out);
      const allora = figlio(espr.allora, env, ctx, `${out.id}_allora`);
      const altrimenti = figlio(espr.altrimenti, env, ctx, `${out.id}_altrimenti`);
      if (se === ASSENTE || allora === ASSENTE || altrimenti === ASSENTE) { ctx.componenti.splice(ctx.componenti.indexOf(out), 1); ctx.ids.delete(out.id); return ASSENTE; }
      Object.assign(out, { se, allora, altrimenti });
      return out.id;
    }
    default: return rompi('valoreNonValido', espr.k);
  }
}

/** Una lista di componenti: ids, oppure il modello ripetuto di A2UI `{ componentId, path }` per un `@Each` sui dati. */
function figli(espr, env, ctx, idBase) {
  if (espr.k === 'rif') {
    const r = risolvi(espr.nome, env, ctx);
    if (!r) return [];
    if (r.tipo === 'param') return figli(r.espr, r.env, ctx, idBase);
    if (r.tipo !== 'istr' || r.x.tipo !== 'valore') return rompi('valoreNonValido', espr.nome);
    if (r.x.espr.k === 'comp' || r.x.espr.k === 'tern') { const id = figlio(espr, env, ctx, idBase); return id === ASSENTE ? [] : [id]; }
    return conIstruzione(env, ctx, r.x, () => figli(r.x.espr, env, ctx, idBase));
  }
  if (espr.k === 'each') return ripetuti(espr, env, ctx, idBase);
  if (espr.k !== 'lista') { const id = figlio(espr, env, ctx, idBase); return id === ASSENTE ? [] : [id]; }
  const fuori = [];
  espr.voci.forEach((v, i) => {
    if (v.k === 'each') {
      const r = ripetuti(v, env, ctx, `${idBase}_${i}`);
      if (!Array.isArray(r)) { if (espr.voci.length !== 1) rompi('valoreNonValido', '@Each'); fuori.push(r); return; }
      fuori.push(...r);
      return;
    }
    const id = figlio(v, env, ctx, `${idBase}_${i}`);
    if (id !== ASSENTE) fuori.push(id);
  });
  return fuori.length === 1 && !Array.isArray(fuori[0]) && typeof fuori[0] === 'object' ? fuori[0] : fuori;
}

function ripetuti(espr, env, ctx, idBase) {
  const lista = valore(espr.lista, env, ctx);
  if (lista === ASSENTE) return [];
  const esterni = new Set(env.loopEsterni ?? []);
  if (env.loop) esterni.add(env.loop.nome);
  esterni.delete(espr.variabile);
  if (Array.isArray(lista) && !eDinamico(lista)) {
    /* una lista scritta nel sorgente si espande qui: nessun dato, nessun modello ripetuto */
    return lista.map((elemento, i) => figlio(espr.modello, { ...env, loop: { nome: espr.variabile, statico: true, valore: elemento }, loopEsterni: esterni }, ctx, `${idBase}_${i}`))
      .filter((id) => id !== ASSENTE);
  }
  if (!ePercorso(lista)) return rompi('valoreNonValido', '@Each');
  const modello = figlio(espr.modello, { ...env, loop: { nome: espr.variabile, statico: false }, loopEsterni: esterni }, ctx, `${idBase}_modello`);
  if (modello === ASSENTE) return [];
  return { componentId: modello, path: lista['@path'] };
}

function azione(espr, env, ctx) {
  switch (espr.k) {
    case 'azioni': return { functionCall: { '@call': 'talos_sequenza', args: { azioni: espr.voci.map((a) => azione(a, env, ctx)) } } };
    case 'rif': {
      const r = risolvi(espr.nome, env, ctx);
      if (!r) return ASSENTE;
      if (r.tipo === 'param') return azione(r.espr, r.env, ctx);
      if (r.tipo !== 'istr' || r.x.tipo !== 'valore') return rompi('valoreNonValido', espr.nome);
      return conIstruzione(env, ctx, r.x, () => azione(r.x.espr, env, ctx));
    }
    case 'azione': break;
    default: return rompi('valoreNonValido', 'azione');
  }
  const a = espr.arg;
  switch (espr.nome) {
    case 'Run': {
      /* il bersaglio è un NOME di istruzione (il lettore lo vuole riferimento): una Mutation dichiarata o una Query da rifare */
      const x = env.istr.get(a[0].nome);
      if (!x && ctx.parziale) return ASSENTE;
      if (!x) rompi('riferimentoMancante', a[0].nome);
      if (x.tipo === 'mutation') {
        const dichiarata = ctx.azioni.find((m) => m.id === x.nome);
        return { event: { name: dichiarata.azione, context: { talos_istruzione: x.nome, argomenti: dichiarata.argomenti } } };
      }
      if (x.tipo === 'query') return { event: { name: 'talos_aggiorna', context: { fonte: x.nome } } };
      return rompi('azioneDaDato', a[0].nome);
    }
    case 'Set': return { functionCall: { '@call': 'talos_imposta', args: { percorso: `/stato/${puntatore(a[0].nome.slice(1))}`, valore: valore(a[1], env, ctx) } } };
    case 'Reset': return { functionCall: { '@call': 'talos_azzera', args: { percorsi: a.map((s) => `/stato/${puntatore(s.nome.slice(1))}`) } } };
    case 'ToAssistant': {
      const context = { testo: valore(a[0], env, ctx) };
      if (a[1]) context.contesto = valore(a[1], env, ctx);
      return { event: { name: 'talos_chat_send', context } };
    }
    default: return { functionCall: { '@call': 'openUrl', args: { url: valore(a[0], env, ctx) } } };
  }
}

function unico(ctx, base) {
  let id = /^[A-Za-z_][A-Za-z0-9_]*$/u.test(base) ? base : `c_${String(base).replace(/[^A-Za-z0-9_]/gu, '_')}`;
  if (ctx.ids.has(id)) { let n = 2; while (ctx.ids.has(`${id}_${n}`)) n += 1; id = `${id}_${n}`; }
  ctx.ids.add(id);
  return id;
}

function componente(espr, env, ctx, idSuggerito, radice = false) {
  tempo(ctx);
  const def = componenteDiBase(espr.nome);
  if (!def) return componenteDellaPersona(espr, env, ctx, idSuggerito);
  if (espr.arg.length > def.argomenti.length) rompi('campoFuoriSchema', `${espr.nome} argomento ${def.argomenti.length + 1}`);
  const id = unico(ctx, radice ? 'root' : idSuggerito);
  const out = { id, component: def.nome };
  ctx.componenti.push(out);
  if (def.gradino !== 'L0') ctx.gradini.add(def.gradino);
  def.argomenti.forEach((a, i) => {
    const v = espr.arg[i];
    const dove = `${def.nome}.${a.nome}`;
    if (v === undefined || (v.k === 'lett' && v.v === null)) { if (a.obbligatorio && !ctx.parziale) rompi('campoMancante', dove); return; }
    let x;
    switch (a.tipo) {
      case 'figli': x = figli(v, env, ctx, `${id}_${a.nome}`); break;
      case 'figlio': x = figlio(v, env, ctx, `${id}_${a.nome}`); break;
      case 'azione': x = azione(v, env, ctx); break;
      case 'legame': if (v.k !== 'stato') rompi('valoreNonValido', dove); x = valore(v, env, ctx); break;
      case 'scelta': if (v.k !== 'lett' || !a.valori.includes(v.v)) rompi('valoreNonValido', dove); x = v.v; break;
      default: {
        x = valore(v, env, ctx);
        if (x === ASSENTE || eDinamico(x)) break;
        if (a.tipo === 'testo' || a.tipo === 'indirizzo') { if (typeof x !== 'string' || x === '') rompi('valoreNonValido', dove); } else if (a.tipo === 'numero') {
          if (typeof x !== 'number' || !Number.isFinite(x)) rompi('valoreNonValido', dove);
        } else if (a.tipo === 'logico') { if (typeof x !== 'boolean') rompi('valoreNonValido', dove); } else if (a.tipo === 'blocco') validaDato(x, a.schema, dove);
      }
    }
    if (x !== ASSENTE) out[a.nome] = x;
  });
  if (def.tipoDelBlocco && !ctx.parziale && !eDinamico(out)) controllaIlBlocco(out);
  if (def.tipoDelBlocco && out.fonte !== undefined && def.interattivo) out.gesti = false; // regola dell'owner del 31/10 (`lettore.mjs:19` dei blocchi)
  if (def.interattivo) {
    const etichetta = def.etichetta ? out[def.etichetta] : undefined;
    if (!(typeof etichetta === 'string' && etichetta !== '') && !(Array.isArray(etichetta) && etichetta.length)) {
      /* strato 6 del cancello: l'etichetta per le tecnologie d'aiuto la completa la cornice, e la carta «Attiva» lo dice; mai una rottura */
      out['@accessibility'] = { label: def.nome };
      ctx.avvisi.push({ codice: 'etichettaCompletata', percorso: id });
    }
  }
  return id;
}

function componenteDellaPersona(espr, env, ctx, idSuggerito) {
  const def = ctx.catalogoPersona?.cerca?.(espr.nome);
  if (!def) return rompi('componenteFuoriCatalogo', espr.nome);
  ctx.espansioni += 1;
  if (ctx.espansioni > ctx.tetti.espansioniDiRisorsa || ctx.pila.includes(def.nome)) rompi('troppoGrande', espr.nome); // si richiama senza fine
  if (espr.arg.length > def.parametri.length) rompi('campoFuoriSchema', `${def.nome} argomento ${def.parametri.length + 1}`);
  ctx.dellaPersona.set(def.nome, { id: def.id, nome: def.nome, versione: def.versione, impronta: def.impronta });
  const id = unico(ctx, idSuggerito);
  const out = { id, component: def.nome, '@catalogId': ctx.catalogoPersona.id };
  ctx.componenti.push(out);
  if (def.forma === 'libero') {
    ctx.gradini.add('L1');
    out.parametri = Object.fromEntries(def.parametri.map((p, i) => [p, espr.arg[i] ? valore(espr.arg[i], env, ctx) : null]));
    return id;
  }
  const params = new Map(def.parametri.map((p, i) => [p, { espr: espr.arg[i] ?? { k: 'lett', v: null }, env }]));
  const istr = perNome(def.programma.istruzioni);
  ctx.pila.push(def.nome);
  try {
    const contenuto = figlio(istr.get('root').espr, { istr, params, loop: null }, ctx, `${id}_contenuto`);
    if (contenuto !== ASSENTE) out.contenuto = contenuto;
  } finally { ctx.pila.pop(); }
  if (def.stile !== null) out.stile = improntaDiTesto(def.stile);
  return id;
}

/**
 * Il ramo «da blocco a documento» (cap. 1, «Compatibilità coi blocchi vivi»): un blocco del catalogo v2 diventa una superficie di un solo
 * componente di `talos:catalogo/nucleo/1`, con lo schema senza tetti. Il ripiego testuale resta quello dei blocchi (`ripiegoDelDocumento`).
 * @param {any} blocco l'albero `blocco` del lettore dei blocchi (o un blocco oltre i tetti di ieri)
 * @param {Opzioni} [opzioni]
 */
export function daBloccoADocumento(blocco, opzioni = {}) {
  const { idCreazione = 'crz_blocco', superficie = 'blocco', versione = 0, posto = 'chat', istanza = 1 } = opzioni;
  try {
    const nome = blocco && typeof blocco === 'object' ? componenteDelTipo(blocco.tipo) : null;
    if (!nome) rompi('tipoSconosciuto', 'tipo');
    const def = componenteDiBase(nome);
    for (const k of Object.keys(blocco)) if (k !== 'tipo' && !def.argomenti.some((a) => (a.nome === 'idDelBlocco' ? 'id' : a.nome) === k)) rompi('campoFuoriSchema', k);
    const out = { id: 'root', component: nome };
    for (const a of def.argomenti) {
      const chiave = a.nome === 'idDelBlocco' ? 'id' : a.nome;
      const v = blocco[chiave];
      if (v === undefined || v === null) { if (a.obbligatorio) rompi('campoMancante', chiave); continue; }
      validaDato(v, a.schema, chiave);
      out[a.nome] = v;
    }
    controllaIlBlocco(out);
    if (out.fonte !== undefined && def.interattivo) out.gesti = false;
    const documento = { version: '1.0', createSurface: { surfaceId: surfaceIdDi({ idCreazione, superficie, versione, posto, istanza }), catalogId: ID_CATALOGO_BASE,
      components: [out] } };
    return { ok: true, documento };
  } catch (e) {
    return e instanceof Rotto ? { ok: false, codice: e.codice, campo: e.campo } : { ok: false, codice: 'erroreInterno' };
  }
}

const COMPONENTE_DEL_TIPO = { tabella: 'Tabella', grafico: 'Grafico', scelte: 'Scelte', modulo: 'Modulo', 'chiave-valore': 'ChiaveValore', passi: 'Passi',
  avviso: 'Avviso', cursore: 'Cursore', metriche: 'Metriche', confronto: 'Confronto', diagramma: 'Diagramma' };
const componenteDelTipo = (tipo) => (typeof tipo === 'string' && Object.hasOwn(COMPONENTE_DEL_TIPO, tipo) ? COMPONENTE_DEL_TIPO[tipo] : null);

/** I controlli di senso del blocco senza tetti (`controlloSenzaTetti`): un errore rompe, le righe corte si completano come nei blocchi. */
function controllaIlBlocco(out) {
  const esito = controlloSenzaTetti(bloccoDalComponente(out));
  if (typeof esito.codice === 'string' && !esito.tipo) rompi(esito.codice, `${out.component}.${esito.campo}`);
  if (esito.righe) out.righe = esito.righe;
}
