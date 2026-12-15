// @ts-check
/*
 * EV-1, lotto B: il catalogo di base delle creazioni, `talos:catalogo/nucleo/1` (architettura, cap. 2, «Il primo piano: la base sicura»).
 *
 * Gli 11 tipi dei blocchi (`src/blocchi/catalogo.mjs:15-17`) più i componenti per fare pagine: struttura, contenuto, collegamenti,
 * immagini, elenchi, campi, azioni, incastri. Nomi italiani in PascalCase come i blocchi (`catalogo.mjs:102-183`): sono i nomi che riceve il
 * modello. Lo schema di un componente è l'ordine dei suoi argomenti posizionali, come la LibrarySpec di OpenUI (`catalogo.mjs:5-7`).
 *
 * La base usa lo schema dei blocchi SENZA i tetti di quantità (cap. 2: «senza `LIMITI`, senza i `massimo` di liste e testi e senza
 * `PROFONDITA_MASSIMA`»): restano tipi, campi obbligatori e i `minimo` che danno senso a un componente. Lo schema dei blocchi non si tocca
 * (si legge e si trasforma qui): la CLI e il telefono lo usano com'è. La macchina la proteggono i tetti di risorsa (`tetti.mjs`).
 * `Scena3D` e `VistaAperta` sono di L1 (cap. 6): il cancello li rifiuta in una creazione L0.
 */
import { CATALOGO as CATALOGO_DEI_BLOCCHI, Rotto, TIPI, TIPI_INTERATTIVI, ripiegoTestuale } from '../blocchi/catalogo.mjs';
import { leggiFormula } from '../blocchi/formula.mjs';

export const ID_CATALOGO_BASE = 'talos:catalogo/nucleo/1';

/**
 * Tipi degli argomenti di un componente di pagina:
 * `testo` (o una chiave di `testi`), `numero`, `logico`, `scelta`, `figli` (lista di componenti), `figlio`, `azione`, `legame` (un `$stato`
 * a due vie), `indirizzo`, `dati` (un valore qualunque), `blocco` (un campo dei blocchi, con il suo schema senza tetti).
 * @typedef {{ nome: string, tipo: string, obbligatorio: boolean, valori?: readonly string[], schema?: any }} Argomento
 * @typedef {{ nome: string, famiglia: string, argomenti: readonly Argomento[], interattivo: boolean, gradino: 'L0'|'L1', etichetta?: string,
 *   tipoDelBlocco?: string, radice?: boolean }} Componente
 */
const arg = (nome, tipo, obbligatorio = true, extra = {}) => Object.freeze({ nome, tipo, obbligatorio, ...extra });
const scelta = (nome, valori, obbligatorio = false) => arg(nome, 'scelta', obbligatorio, { valori: Object.freeze(valori) });

/** Lo schema di un blocco senza i tetti: ogni `massimo` diventa infinito, il resto resta com'è. */
export function senzaTetti(schema) {
  switch (schema?.t) {
    case 'testo': case 'testo-o-numero': case 'cella': return Object.freeze({ ...schema, massimo: Number.POSITIVE_INFINITY });
    case 'lista': return Object.freeze({ ...schema, di: senzaTetti(schema.di), massimo: Number.POSITIVE_INFINITY });
    case 'oggetto': return Object.freeze({ ...schema, campi: Object.freeze(schema.campi.map((c) => Object.freeze({ ...c, schema: senzaTetti(c.schema) }))) });
    default: return schema;
  }
}

/** @param {string} nome @param {string} famiglia @param {Argomento[]} argomenti @param {Partial<Componente>} [extra] @returns {Componente} */
const componente = (nome, famiglia, argomenti, extra = {}) => Object.freeze({ nome, famiglia, argomenti: Object.freeze(argomenti), interattivo: false, gradino: 'L0', ...extra });

const DI_PAGINA = [
  componente('Pagina', 'struttura', [arg('titolo', 'testo', false), arg('figli', 'figli')], { radice: true }),
  componente('Colonna', 'struttura', [arg('figli', 'figli')]),
  componente('Riga', 'struttura', [arg('figli', 'figli')]),
  componente('Griglia', 'struttura', [arg('figli', 'figli'), arg('colonne', 'numero', false)]),
  componente('Sezione', 'struttura', [arg('titolo', 'testo', false), arg('figli', 'figli')]),
  componente('Schede', 'struttura', [arg('titoli', 'dati'), arg('figli', 'figli')], { interattivo: true, etichetta: 'titoli' }),
  componente('Separatore', 'struttura', []),
  componente('Testo', 'contenuto', [arg('testo', 'testo'), scelta('forma', ['semplice', 'markdown'])]),
  componente('Titolo', 'contenuto', [arg('testo', 'testo'), arg('livello', 'numero', false)]),
  componente('Icona', 'contenuto', [arg('nome', 'testo'), arg('alternativo', 'testo', false)]),
  componente('Distintivo', 'contenuto', [arg('testo', 'testo'), scelta('tono', ['info', 'attenzione', 'errore', 'ok'])]),
  componente('Vuoto', 'contenuto', [arg('testo', 'testo', false)]),
  componente('InCaricamento', 'contenuto', [arg('testo', 'testo', false)]),
  componente('Collegamento', 'collegamenti', [arg('testo', 'testo'), arg('indirizzo', 'indirizzo')], { interattivo: true, etichetta: 'testo' }),
  componente('Immagine', 'immagini', [arg('indirizzo', 'indirizzo'), arg('alternativo', 'testo', false)]),
  componente('Elenco', 'elenchi', [arg('voci', 'figli')]),
  componente('ElencoConDettaglio', 'elenchi', [arg('voci', 'figli'), arg('dettaglio', 'figlio', false)], { interattivo: true }),
  componente('CampoTesto', 'campi', [arg('campo', 'testo'), arg('etichetta', 'testo', false), arg('valore', 'legame', false), arg('segreto', 'logico', false)],
    { interattivo: true, etichetta: 'etichetta' }),
  componente('Selettore', 'campi', [arg('campo', 'testo'), arg('etichetta', 'testo', false), arg('opzioni', 'dati'), arg('valore', 'legame', false)], { interattivo: true, etichetta: 'etichetta' }),
  componente('Interruttore', 'campi', [arg('campo', 'testo'), arg('etichetta', 'testo', false), arg('valore', 'legame', false)], { interattivo: true, etichetta: 'etichetta' }),
  componente('Data', 'campi', [arg('campo', 'testo'), arg('etichetta', 'testo', false), arg('valore', 'legame', false)], { interattivo: true, etichetta: 'etichetta' }),
  componente('Numero', 'campi', [arg('campo', 'testo'), arg('etichetta', 'testo', false), arg('valore', 'legame', false)], { interattivo: true, etichetta: 'etichetta' }),
  componente('Pulsante', 'azioni', [arg('testo', 'testo'), arg('azione', 'azione', false)], { interattivo: true, etichetta: 'testo' }),
  componente('Azioni', 'azioni', [arg('pulsanti', 'figli')]),
  componente('Creazione', 'incastri', [arg('creazione', 'testo'), arg('superficie', 'testo'), arg('parametri', 'dati', false)], { interattivo: true }),
  componente('VistaAperta', 'incastri', [arg('risorsa', 'testo'), arg('parametri', 'dati', false)], { interattivo: true, gradino: 'L1' }),
  componente('Scena3D', 'incastri', [arg('risorsa', 'testo'), arg('parametri', 'dati', false)], { interattivo: true, gradino: 'L1' }),
];

/* I blocchi: stesso nome di componente, stessi argomenti nello stesso ordine, schemi senza tetti. Il campo `id` del blocco si chiama
   `idDelBlocco` nel documento (in A2UI `id` è quello del componente, `a2ui_protocol.md:497-499`). */
const DEI_BLOCCHI = TIPI.map((tipo) => {
  const voce = CATALOGO_DEI_BLOCCHI[tipo];
  return componente(voce.componente, 'dati', voce.argomenti.map((c) => arg(c.nome === 'id' ? 'idDelBlocco' : c.nome, 'blocco', c.obbligatorio, { schema: senzaTetti(c.schema) })),
    { interattivo: TIPI_INTERATTIVI.includes(tipo), tipoDelBlocco: tipo, etichetta: 'titolo' });
});

const PER_NOME = new Map([...DI_PAGINA, ...DEI_BLOCCHI].map((c) => [c.nome, c]));
export const COMPONENTI_DI_BASE = Object.freeze([...PER_NOME.keys()]);

/** @param {string} nome @returns {Componente|undefined} */
export function componenteDiBase(nome) {
  return PER_NOME.get(nome);
}

/**
 * I controlli di senso dei blocchi (`catalogo.mjs:333-400`: id unici, righe al più lunghe quanto le colonne e completate, opzioni dei campi
 * di scelta, cursore coerente, formula leggibile, torta a una serie, frecce verso nodi che ci sono) SENZA i tetti di quantità (fette, passi).
 * Restituisce il blocco completato (righe corte riempite di `null`, come i blocchi) o `{ codice, campo }`.
 * @param {any} b un blocco coi campi già validati dallo schema
 */
export function controlloSenzaTetti(b) {
  const unici = (ids, percorso) => {
    const visti = new Set();
    for (let i = 0; i < ids.length; i += 1) { if (visti.has(ids[i])) return { codice: 'valoreNonValido', campo: `${percorso}[${i}].id` }; visti.add(ids[i]); }
    return null;
  };
  const tabella = (x) => {
    if (!x.colonne) return x;
    const doppio = unici(x.colonne.map((c) => c.id), 'colonne');
    if (doppio) return doppio;
    if (!x.righe) return x;
    const n = x.colonne.length;
    const lunga = x.righe.findIndex((r) => r.length > n);
    if (lunga >= 0) return { codice: 'valoreNonValido', campo: `righe[${lunga}]` };
    return { ...x, righe: x.righe.map((r) => (r.length === n ? r : [...r, ...Array.from({ length: n - r.length }, () => null)])) };
  };
  switch (b.tipo) {
    case 'tabella': return tabella(b);
    case 'grafico': return b.forma === 'torta' && b.serie?.length > 1 ? { codice: 'valoreNonValido', campo: 'serie' } : b;
    case 'modulo': {
      if (!b.campi) return b;
      for (let i = 0; i < b.campi.length; i += 1) {
        const c = b.campi[i];
        const conOpzioni = c.tipo === 'scelta' || c.tipo === 'piu-scelte';
        if (conOpzioni && !c.opzioni) return { codice: 'campoMancante', campo: `campi[${i}].opzioni` };
        if (!conOpzioni && c.opzioni) return { codice: 'campoFuoriSchema', campo: `campi[${i}].opzioni` };
      }
      return unici(b.campi.map((c) => c.id), 'campi') ?? b;
    }
    case 'cursore': {
      const c = b.cursore;
      if (c && c.min !== undefined && c.max !== undefined) {
        if (!(c.min < c.max)) return { codice: 'valoreNonValido', campo: 'cursore.max' };
        if (c.passo !== undefined && !(c.passo > 0)) return { codice: 'valoreNonValido', campo: 'cursore.passo' };
        if (c.valore !== undefined && (c.valore < c.min || c.valore > c.max)) return { codice: 'valoreNonValido', campo: 'cursore.valore' };
      }
      if (!b.colonne) return b;
      const ids = b.colonne.map((x) => x.id);
      const doppio = unici(ids, 'colonne');
      if (doppio) return doppio;
      if (c && c.id && ids.includes(c.id)) return { codice: 'valoreNonValido', campo: 'cursore.id' };
      if (b.formula !== undefined && c && c.id && leggiFormula(b.formula, [...ids, c.id]) instanceof Rotto) return { codice: 'valoreNonValido', campo: 'formula' };
      return b.righe ? tabella(b) : b;
    }
    case 'diagramma': {
      if (!b.nodi) return b;
      const ids = b.nodi.map((n) => n.id);
      const doppio = unici(ids, 'nodi');
      if (doppio) return doppio;
      const frecce = b.frecce || [];
      for (let i = 0; i < frecce.length; i += 1) {
        if (!ids.includes(frecce[i].da)) return { codice: 'valoreNonValido', campo: `frecce[${i}].da` };
        if (!ids.includes(frecce[i].a)) return { codice: 'valoreNonValido', campo: `frecce[${i}].a` };
      }
      return b;
    }
    default: return b;
  }
}

/** Il blocco dei blocchi da un componente del documento (per il ripiego e per i disegnatori di oggi): `idDelBlocco` torna `id`. */
export function bloccoDalComponente(c) {
  const voce = PER_NOME.get(c?.component);
  if (!voce?.tipoDelBlocco) return null;
  const blocco = { tipo: voce.tipoDelBlocco };
  for (const a of voce.argomenti) if (Object.hasOwn(c, a.nome)) blocco[a.nome === 'idDelBlocco' ? 'id' : a.nome] = c[a.nome];
  return blocco;
}

/**
 * Il ripiego testuale di un documento compilato (CLI, copia del messaggio, lettura ad alta voce): per un componente dei blocchi è
 * ESATTAMENTE quello dei blocchi (`catalogo.mjs:535`, `ripiegoTestuale`), così una chat vecchia dice le stesse parole; per il resto il testo
 * dei componenti in ordine, i figli dopo i genitori. Mai lancia.
 * @param {any} messaggio un `createSurface` di A2UI 1.0
 * @param {{ lingua?: 'en'|'it' }} [opzioni]
 */
export function ripiegoDelDocumento(messaggio, opzioni) {
  try {
    const componenti = messaggio?.createSurface?.components ?? [];
    const perId = new Map(componenti.map((c) => [c.id, c]));
    const parti = [];
    const visti = new Set();
    const giu = (id) => {
      const c = perId.get(id);
      if (!c || visti.has(id)) return;
      visti.add(id);
      const blocco = bloccoDalComponente(c);
      if (blocco) { parti.push(ripiegoTestuale(blocco, opzioni)); return; }
      for (const k of ['titolo', 'testo', 'alternativo']) if (typeof c[k] === 'string') parti.push(c[k]);
      if (typeof c.indirizzo === 'string') parti.push(c.indirizzo);
      for (const k of ['figli', 'voci', 'pulsanti']) if (Array.isArray(c[k])) c[k].forEach(giu);
      for (const k of ['contenuto', 'dettaglio', 'allora', 'altrimenti']) if (typeof c[k] === 'string') giu(c[k]);
    };
    giu('root');
    return parti.filter((p) => p !== '').join('\n\n');
  } catch {
    return '';
  }
}
