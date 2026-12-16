// @ts-check
/*
 * EV-1, lotto B: il lettore del profilo «TALOS pagine» di OpenUI Lang 1.0 (architettura, cap. 3, «Il profilo TALOS pagine»).
 *
 * È un lettore NUOVO, accanto a quello dei blocchi (`src/blocchi/lettore.mjs:83`, `crea`, lineare e non estendibile: «il profilo nuovo è un
 * file nuovo», forma). Dal suo modello prende la regola che conta: LINEARE, ogni carattere si consuma UNA volta (contatore `letti`), da un
 * automa a stati; nessuna rilettura del testo già arrivato. Il parser di OpenUI rifà invece `preprocess(buf)` sull'intero testo a ogni pezzo
 * (`openui-2026-10-30/packages/lang-core/src/parser/parser.ts:520`).
 *
 * Ammessi (cap. 3): il sottoinsieme «dati» (istruzioni `nome = valore`, letterali, liste, oggetti, chiamate di componente, riferimenti anche
 * in avanti), `$stato` con `@Set` e `@Reset`, `Query(capacità, argomenti, ripiego, aggiornaOgni)`, `Mutation(azione, argomenti)` con `@Run`,
 * `@ToAssistant`, `@OpenUrl`, `@Each`, `Action([...])`, il ternario, i confronti, `&&`, `||`, `!` e l'accesso a un campo (`deploy.righe`).
 * Fuori, con `espressioneNonAmmessa`: l'aritmetica (`+ - * / %`: i conti li fa solo il catalogo, `src/blocchi/formula.mjs:1-11`), le
 * funzioni `@Nome` che il profilo non ha, l'indice `a[i]`, i campi con i nomi della macchina (`__proto__`, `constructor`, `prototype`).
 * Le regole di OpenUI tenute (`openui-2026-10-30/spec/language.md`): un'istruzione continua dopo l'a capo dentro parentesi, dentro una
 * stringa o con un ternario aperto, e quando la riga dopo comincia con `?` (§1.4); `Query`/`Mutation` solo come lato destro intero (§2.1);
 * l'ultima definizione di un nome vince (§2.4). Più severo di OpenUI: una riga senza la forma `nome = valore` è `sintassi`, non saltata.
 *
 * Un componente compare quando la sua istruzione è COMPLETA (cap. 3, «Il flusso», punto 4): l'istantanea porta solo le istruzioni chiuse,
 * e il compilatore non disegna un riferimento irrisolto. Nessun tetto d'aspetto: solo i tetti di risorsa di `tetti.mjs` (`troppoGrande`).
 * Puro: niente DOM, disco o rete. Mai lancia: lo stato è «in-arrivo», «completo» o «rotto» con un codice.
 */
import { TETTI } from './tetti.mjs';

export const PROFILO = 'talos-pagine/1';
/** Le funzioni `@` del profilo (cap. 3). `Action` si scrive anche senza `@`, come in OpenUI §1.5. */
export const AZIONI_DEL_PROFILO = Object.freeze(['Set', 'Reset', 'Run', 'ToAssistant', 'OpenUrl', 'Each', 'Action']);
const CAMPI_VIETATI = new Set(['__proto__', 'constructor', 'prototype']);

class Rotto {
  /** @param {string} codice @param {string} [campo] */
  constructor(codice, campo) { this.codice = codice; this.campo = campo; }
}
const rompi = (codice, campo) => { throw new Rotto(codice, campo); };

// modi dell'automa
const NORMALE = 0;
const STRINGA = 1;
const COMMENTO = 2;
const NUMERO = 3;
const NOME = 4;
const BARRA = 5;
const OPERATORE = 6;
const MENO = 7;

const eCifra = (c) => c >= 48 && c <= 57;
const eLettera = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const eEsa = (c) => eCifra(c) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
const PUNTEGGIATURA = new Set(['(', ')', '[', ']', '{', '}', ',', ':', '?', '.']);
/* i primi caratteri degli operatori di due caratteri; `=` è anche l'uguale dell'istruzione */
const DOPPI = new Set(['=', '!', '<', '>', '&', '|']);
const VIETATI = new Set(['+', '*', '%', '^', '~', ';']);

/**
 * Crea un lettore per UN sorgente. Ogni sorgente nuovo vuole un lettore nuovo.
 * @param {{ tettoCaratteri?: number }} [opzioni] il tetto di risorsa sui caratteri (di serie `TETTI.caratteriDiRisorsa`)
 */
export function crea(opzioni = {}) {
  const tettoCaratteri = opzioni.tettoCaratteri ?? TETTI.caratteriDiRisorsa;
  // automa
  let modo = NORMALE;
  let virgolette = 0;
  let testo = '';
  let fuga = 0;
  let esa = '';
  let numero = '';
  let faseNumero = 0;
  let nome = '';
  let prefisso = '';
  let primoOp = '';
  // istruzione in corso (gettoni, non caratteri)
  /** @type {{ k: string, v?: any }[]} */
  let gettoni = [];
  let rigaIstruzione = 1;
  let profondita = 0;
  let duePuntiAttesi = 0;
  let ramoVuoto = false;
  let chiusuraInSospeso = false;
  // risultato
  /** @type {{ nome: string, tipo: string, espr: any, riga: number }[]} */
  const istruzioni = [];
  let righe = 0;
  let letti = 0;
  /** @type {any} */
  let finale = null;

  const rotto = (e) => Object.freeze({ profilo: PROFILO, stato: 'rotto', righe, letti,
    motivo: Object.freeze({ codice: e instanceof Rotto ? e.codice : 'erroreInterno', ...(e instanceof Rotto && e.campo ? { campo: e.campo } : {}), riga: rigaIstruzione }) });

  // ---- istruzioni ----
  function gettone(k, v) {
    if (chiusuraInSospeso) {
      chiusuraInSospeso = false;
      if (k === '?') { /* la riga dopo comincia con «?»: l'istruzione continua (§1.4, regola 3) */ } else chiudiIstruzione();
    }
    if (k === 'acapo') {
      if (gettoni.length === 0) { rigaIstruzione = righe + 1; return; }
      if (profondita === 0 && duePuntiAttesi === 0 && !ramoVuoto) chiusuraInSospeso = true;
      return;
    }
    if (gettoni.length === 0) rigaIstruzione = righe + 1;
    if (k === '(' || k === '[' || k === '{') profondita += 1;
    else if (k === ')' || k === ']' || k === '}') { profondita -= 1; if (profondita < 0) rompi('sintassi'); }
    if (profondita === 0 && (k === '?' || k === '=')) { if (k === '?') duePuntiAttesi += 1; ramoVuoto = true; } else if (profondita === 0 && k === ':') {
      duePuntiAttesi -= 1;
      if (duePuntiAttesi < 0) rompi('sintassi');
      ramoVuoto = true;
    } else if (k !== ',') ramoVuoto = false;
    gettoni.push({ k, v });
  }

  function chiudiIstruzione() {
    const g = gettoni;
    gettoni = [];
    profondita = 0;
    duePuntiAttesi = 0;
    ramoVuoto = false;
    if (g.length === 0) return;
    istruzioni.push(leggiIstruzione(g, rigaIstruzione));
  }

  // ---- automa dei caratteri: ogni carattere si consuma una volta ----
  function chiudiNumero() {
    if (faseNumero === 1 || faseNumero === 3 || faseNumero === 4) rompi('sintassi');
    modo = NORMALE;
    gettone('num', Number(numero));
  }
  function chiudiNome() {
    modo = NORMALE;
    if (prefisso === '$') gettone('stato', `$${nome}`);
    else if (prefisso === '@') gettone('chiocciola', nome);
    else if (nome === 'true' || nome === 'false') gettone('lett', nome === 'true');
    else if (nome === 'null') gettone('lett', null);
    else gettone('nome', nome);
  }
  function chiudiOperatore(c) {
    modo = NORMALE;
    const due = `${primoOp}${String.fromCharCode(c)}`;
    if (['==', '!=', '<=', '>=', '&&', '||'].includes(due)) { gettone(due); return true; }
    if (primoOp === '&' || primoOp === '|') rompi('espressioneNonAmmessa');
    gettone(primoOp);
    return false;
  }

  function fugaFinita(c) {
    const doppie = virgolette === 34;
    switch (c) {
      case 110: testo += '\n'; break;
      case 116: testo += '\t'; break;
      case 114: testo += doppie ? '\r' : 'r'; break;
      case 117: if (doppie) { fuga = 2; esa = ''; return; } testo += 'u'; break;
      default: testo += String.fromCharCode(c);
    }
    fuga = 0;
  }

  function consuma(pezzo) {
    const n = pezzo.length;
    let i = 0;
    while (i < n) {
      const c = pezzo.charCodeAt(i);
      switch (modo) {
        case STRINGA: {
          if (fuga === 1) { if (c === 10) righe += 1; fugaFinita(c); i += 1; letti += 1; continue; }
          if (fuga === 2) {
            if (eEsa(c)) { esa += pezzo[i]; i += 1; letti += 1; if (esa.length === 4) { testo += String.fromCharCode(parseInt(esa, 16)); fuga = 0; } continue; }
            testo += `u${esa}`;
            fuga = 0;
            continue;
          }
          let j = i;
          while (j < n) { const d = pezzo.charCodeAt(j); if (d === virgolette || d === 92) break; if (d === 10) righe += 1; j += 1; }
          testo += pezzo.slice(i, j);
          letti += j - i;
          if (j === n) return;
          i = j + 1;
          letti += 1;
          if (pezzo.charCodeAt(j) === 92) { fuga = 1; continue; }
          modo = NORMALE;
          const fatto = testo;
          testo = '';
          gettone('testo', fatto);
          continue;
        }
        case COMMENTO:
          if (c === 10) { modo = NORMALE; continue; }
          i += 1; letti += 1;
          continue;
        case NUMERO:
          if (eCifra(c)) { numero += pezzo[i]; if (faseNumero === 1) faseNumero = 2; else if (faseNumero === 3 || faseNumero === 4) faseNumero = 5; i += 1; letti += 1; continue; }
          if (c === 46 && faseNumero === 0) { numero += '.'; faseNumero = 1; i += 1; letti += 1; continue; }
          if ((c === 101 || c === 69) && (faseNumero === 0 || faseNumero === 2)) { numero += 'e'; faseNumero = 3; i += 1; letti += 1; continue; }
          if ((c === 43 || c === 45) && faseNumero === 3) { numero += pezzo[i]; faseNumero = 4; i += 1; letti += 1; continue; }
          chiudiNumero();
          continue;
        case NOME:
          if (eLettera(c) || eCifra(c)) { nome += pezzo[i]; i += 1; letti += 1; continue; }
          if (nome === '') rompi('sintassi');
          chiudiNome();
          continue;
        case BARRA:
          if (c === 47) { modo = COMMENTO; i += 1; letti += 1; continue; }
          rompi('espressioneNonAmmessa');
          break;
        case MENO:
          if (!eCifra(c)) rompi('espressioneNonAmmessa');
          modo = NUMERO; numero = '-'; faseNumero = 0;
          continue;
        case OPERATORE:
          if (chiudiOperatore(c)) { i += 1; letti += 1; }
          continue;
        default: break;
      }
      // NORMALE
      i += 1;
      letti += 1;
      if (c === 32 || c === 9 || c === 13) continue;
      if (c === 10) { righe += 1; gettone('acapo'); continue; }
      if (c === 34 || c === 39) { modo = STRINGA; virgolette = c; testo = ''; fuga = 0; continue; }
      if (eCifra(c)) { modo = NUMERO; numero = pezzo[i - 1]; faseNumero = 0; continue; }
      if (eLettera(c)) { modo = NOME; nome = pezzo[i - 1]; prefisso = ''; continue; }
      if (c === 36 || c === 64) { modo = NOME; nome = ''; prefisso = pezzo[i - 1]; continue; }
      if (c === 45) { modo = MENO; continue; }
      if (c === 47) { modo = BARRA; continue; }
      if (c === 35) { modo = COMMENTO; continue; }
      const s = pezzo[i - 1];
      if (DOPPI.has(s)) { modo = OPERATORE; primoOp = s; continue; }
      if (PUNTEGGIATURA.has(s)) { gettone(s); continue; }
      if (VIETATI.has(s)) rompi('espressioneNonAmmessa');
      // ogni altro carattere fuori dalle stringhe si salta, come in OpenUI §1.3
    }
  }

  function chiudiTutto() {
    if (modo === STRINGA) rompi('bloccoIncompleto');
    if (modo === NUMERO) chiudiNumero();
    else if (modo === NOME) { if (nome === '') rompi('sintassi'); chiudiNome(); } else if (modo === BARRA || modo === MENO) rompi('espressioneNonAmmessa');
    else if (modo === OPERATORE) chiudiOperatore(32);
    modo = NORMALE;
    chiusuraInSospeso = false;
    if (profondita !== 0 || duePuntiAttesi !== 0 || (gettoni.length > 0 && ramoVuoto)) rompi('bloccoIncompleto');
    chiudiIstruzione();
    if (istruzioni.length === 0) rompi('nessunaRadice');
    return Object.freeze({ profilo: PROFILO, stato: 'completo', righe, letti, istruzioni: Object.freeze([...istruzioni]) });
  }

  return {
    /** Un pezzo del sorgente. Costo proporzionale al pezzo, mai al testo già letto. */
    aggiungi(pezzo) {
      if (finale) return finale;
      try {
        if (typeof pezzo !== 'string') rompi('pezzoNonValido');
        if (letti + pezzo.length > tettoCaratteri) rompi('troppoGrande');
        consuma(pezzo);
        return Object.freeze({ profilo: PROFILO, stato: 'in-arrivo', righe, letti, chiuse: istruzioni.length });
      } catch (e) { finale = rotto(e); return finale; }
    },
    /** Fine del flusso (la dà l'ospite, OpenUI §4.7): il programma completo o il motivo del rotto. */
    fine() {
      if (finale) return finale;
      try { finale = chiudiTutto(); } catch (e) { finale = rotto(e); }
      return finale;
    },
    /** Le istruzioni GIÀ CHIUSE, per l'anteprima al ritmo del disegno: nessun pezzo a metà, nessun segnaposto. */
    istantanea() {
      if (finale) return finale;
      return Object.freeze({ profilo: PROFILO, stato: 'in-arrivo', righe, letti, istruzioni: Object.freeze([...istruzioni]) });
    },
  };
}

/** Lettura di un sorgente intero, a un pezzo solo. */
export function leggi(testo, opzioni) {
  const l = crea(opzioni);
  l.aggiungi(testo);
  return l.fine();
}

// ---- il parser di UNA istruzione, sui suoi gettoni (ognuno guardato una volta) ----

/**
 * @param {{ k: string, v?: any }[]} g
 * @param {number} riga
 */
function leggiIstruzione(g, riga) {
  let i = 0;
  let livello = 0;
  const guarda = () => g[i] ?? { k: 'fine' };
  const prendi = (k) => { const t = guarda(); if (t.k !== k) rompi('sintassi'); i += 1; return t; };
  const scende = (fn) => { livello += 1; if (livello > TETTI.profonditaDiRisorsa) rompi('troppoGrande'); try { return fn(); } finally { livello -= 1; } };

  const testa = guarda();
  if (testa.k !== 'nome' && testa.k !== 'stato') rompi('sintassi');
  i += 1;
  prendi('=');
  let tipo = testa.k === 'stato' ? 'stato' : 'valore';
  let espr;
  const primo = guarda();
  const secondo = g[i + 1];
  if (primo.k === 'nome' && (primo.v === 'Query' || primo.v === 'Mutation') && secondo?.k === '(') {
    i += 2;
    const arg = argomenti(')');
    tipo = primo.v === 'Query' ? 'query' : 'mutation';
    if (tipo === 'query' && (arg.length < 2 || arg.length > 4)) rompi('valoreNonValido', 'Query');
    if (tipo === 'mutation' && arg.length !== 2) rompi('valoreNonValido', 'Mutation');
    espr = tipo === 'query' ? { k: 'query', capacita: arg[0], argomenti: arg[1], ripiego: arg[2] ?? { k: 'lett', v: null }, aggiornaOgni: arg[3] ?? null }
      : { k: 'mutation', azione: arg[0], argomenti: arg[1] };
  } else {
    espr = espressione();
  }
  if (guarda().k !== 'fine') rompi('sintassi');
  return Object.freeze({ nome: testa.v, tipo, espr, riga });

  function espressione() { return scende(ternario); }
  function ternario() {
    const se = binario(0);
    if (guarda().k !== '?') return se;
    i += 1;
    const allora = scende(ternario);
    prendi(':');
    const altrimenti = scende(ternario);
    return { k: 'tern', se, allora, altrimenti };
  }
  function binario(p) {
    const LIVELLI = [['||'], ['&&'], ['==', '!='], ['>', '<', '>=', '<=']];
    if (p === LIVELLI.length) return unario();
    let a = binario(p + 1);
    while (LIVELLI[p].includes(guarda().k)) {
      const op = guarda().k;
      i += 1;
      const b = scende(() => binario(p + 1));
      a = p < 2 ? { k: 'logico', op, a, b } : { k: 'conf', op, a, b };
    }
    return a;
  }
  function unario() {
    if (guarda().k === '!') { i += 1; return { k: 'non', di: scende(unario) }; }
    let v = primario();
    for (;;) {
      if (guarda().k === '.') {
        i += 1;
        const t = guarda();
        const campo = t.k === 'nome' ? t.v : t.k === 'num' && Number.isInteger(t.v) && t.v >= 0 ? String(t.v) : null;
        if (campo === null || CAMPI_VIETATI.has(campo) || campo.startsWith('__')) rompi('espressioneNonAmmessa', campo ?? '.');
        i += 1;
        if (v.k !== 'rif' && v.k !== 'stato' && v.k !== 'membro') rompi('espressioneNonAmmessa', campo);
        v = { k: 'membro', di: v, campo };
      } else if (guarda().k === '[' && (v.k === 'rif' || v.k === 'stato' || v.k === 'membro')) {
        rompi('espressioneNonAmmessa', '[');
      } else return v;
    }
  }
  function primario() {
    const t = guarda();
    i += 1;
    switch (t.k) {
      case 'testo': case 'num': case 'lett': return { k: 'lett', v: t.v };
      case 'stato': return { k: 'stato', nome: t.v };
      case '(': { const e = espressione(); prendi(')'); return e; }
      case '[': return { k: 'lista', voci: argomenti(']') };
      case '{': return oggetto();
      case 'chiocciola': return chiocciola(t.v);
      case 'nome': {
        if (guarda().k !== '(') return { k: 'rif', nome: t.v };
        const c = t.v.charCodeAt(0);
        if (t.v === 'Query' || t.v === 'Mutation') rompi('espressioneNonAmmessa', t.v);
        if (t.v === 'Action') { i += 1; return azioneMultipla(argomenti(')')); }
        if (!(c >= 65 && c <= 90)) rompi('espressioneNonAmmessa', t.v);
        i += 1;
        return { k: 'comp', nome: t.v, arg: argomenti(')') };
      }
      default: return rompi('sintassi');
    }
  }
  function argomenti(chiusa) {
    return scende(() => {
      const fuori = [];
      for (;;) {
        const t = guarda();
        if (t.k === chiusa) { i += 1; return fuori; }
        if (t.k === 'fine') rompi('bloccoIncompleto');
        if (t.k === ',') { i += 1; continue; }
        fuori.push(espressione());
      }
    });
  }
  /* Ogni chiave una volta sola (`chiaveDoppia`): con due `attrezzo` o due `url` il cancello guarderebbe una voce e il documento ne
   * terrebbe un'altra (revisione EV-1, S2). Le chiavi si confrontano senza badare alle maiuscole (giro 2, N6f): `Attrezzo` accanto ad
   * `attrezzo` è doppia, così un esecutore che legga le chiavi in un modo o nell'altro trova sempre la stessa voce che ha visto il cancello.
   * I nomi della macchina come chiave sono `espressioneNonAmmessa`, come nei campi (S7). */
  function oggetto() {
    return scende(() => {
      const voci = [];
      const viste = new Set();
      for (;;) {
        const t = guarda();
        if (t.k === '}') { i += 1; return { k: 'oggetto', voci }; }
        if (t.k === ',') { i += 1; continue; }
        let chiave;
        if (t.k === 'nome' || t.k === 'testo') chiave = t.v;
        else if (t.k === 'num') chiave = String(t.v);
        else if (t.k === 'stato') chiave = t.v.slice(1);
        else rompi('sintassi');
        if (CAMPI_VIETATI.has(chiave) || chiave.startsWith('__')) rompi('espressioneNonAmmessa', chiave);
        const piegata = chiave.toUpperCase().toLowerCase();
        if (viste.has(piegata)) rompi('chiaveDoppia', chiave);
        viste.add(piegata);
        i += 1;
        prendi(':');
        voci.push([chiave, espressione()]);
      }
    });
  }
  function azioneMultipla(arg) {
    if (arg.length !== 1 || arg[0].k !== 'lista') rompi('valoreNonValido', 'Action');
    for (const a of arg[0].voci) if (a.k !== 'azione') rompi('valoreNonValido', 'Action');
    return { k: 'azioni', voci: arg[0].voci };
  }
  function chiocciola(nomeFunzione) {
    if (!AZIONI_DEL_PROFILO.includes(nomeFunzione)) rompi('espressioneNonAmmessa', `@${nomeFunzione}`);
    prendi('(');
    const arg = argomenti(')');
    switch (nomeFunzione) {
      case 'Action': return azioneMultipla(arg);
      case 'Each':
        if (arg.length !== 3 || arg[1].k !== 'lett' || typeof arg[1].v !== 'string' || !/^[a-z_][A-Za-z0-9_]*$/u.test(arg[1].v)) rompi('valoreNonValido', '@Each');
        return { k: 'each', lista: arg[0], variabile: arg[1].v, modello: arg[2] };
      case 'Set':
        if (arg.length !== 2 || arg[0].k !== 'stato') rompi('valoreNonValido', '@Set');
        return { k: 'azione', nome: 'Set', arg };
      case 'Reset':
        if (arg.length === 0 || arg.some((a) => a.k !== 'stato')) rompi('valoreNonValido', '@Reset');
        return { k: 'azione', nome: 'Reset', arg };
      case 'Run':
        if (arg.length !== 1 || arg[0].k !== 'rif') rompi('azioneDaDato', '@Run');
        return { k: 'azione', nome: 'Run', arg };
      case 'ToAssistant':
        if (arg.length < 1 || arg.length > 2) rompi('valoreNonValido', '@ToAssistant');
        return { k: 'azione', nome: 'ToAssistant', arg };
      default: // OpenUrl
        if (arg.length !== 1) rompi('valoreNonValido', '@OpenUrl');
        return { k: 'azione', nome: 'OpenUrl', arg };
    }
  }
}
