// @ts-check
/*
 * EV-1, lotto C: la provenienza, strato 3 e 3b del cancello (architettura, cap. 3 tabella degli strati; cap. 5 regola 4; cap. 10 M4, M12, M16).
 * «Un dato non diventa mai un'azione, e un dato letto non esce mai.» Ogni valore porta etichette:
 * - `costante` (scritto nel sorgente), `digitato` (scritto dalla persona in un campo legato a uno `$stato`),
 * - `letto:<id>` (ogni risultato che torna da una capacità: una `Query`, ma anche l'esito di una `Mutation`, di `tool.run`, di `mcp.call`),
 * - `letto:talos` (messo dalla cornice in un rivestimento: il riferimento libero `talos`, solo con `rivestimento: true`),
 * - `segreto` (il valore di un campo che sembra chiedere un segreto: quarto argomento vero, o etichetta/nome con password, token, chiave…).
 * Le etichette passano per `$stato` (punto fisso su ogni `@Set` e ogni campo legato; un campo che sceglie fra opzioni, come `Selettore`,
 * dà al suo legame anche le etichette delle opzioni), per i riferimenti, per i campi (`a.b`), per `@Each`,
 * per i parametri dei componenti della persona (che non lavano niente) e per i rami di un ternario (scegliere fra due costanti con un dato
 * letto lascia uscire un bit). Una `Query` che riparte quando cambia `$x` è coperta: i suoi argomenti si guardano con le etichette di `$x`.
 * Le uscite e i codici:
 * - verso fuori (argomenti di `web.get`, di `mcp.read`, di `tool.run` e di `mcp.call`): un `letto` è `datoLettoVersoFuori`, rifiuto SEMPRE (Q12);
 * - indirizzi (`@OpenUrl`, `Collegamento`, `Immagine`): un `letto` è `indirizzoDaDato`; una costante che non è `https:` (o un'immagine
 *   `data:image/`) è `indirizzoNonValido`;
 * - un `segreto` non ha nessuna destinazione: uscite, `@ToAssistant`, scritture interne, letture, parametri di un componente libero, di una
 *   `VistaAperta` o di una `Creazione` incastrata: `datoSegretoVersoFuori`; e nello stato esportato (`esportabile`);
 * - scritture interne (`notes.create`…) con un `letto`: passano, con la carta SEMPRE (avviso `cartaSempre`, Q3);
 * - `@ToAssistant` con un `letto`: passa avvolto come testo esterno (avviso `testoEsterno`, regola 6);
 * - nome dell'attrezzo di `tool.run`/`mcp.call`/`mcp.read` da un dato: `azioneDaDato`; attrezzo fuori per costruzione: `AUTORITA_NON_DISPONIBILE`;
 * - `Query`/`Mutation` fuori dal manifesto (id e capacità devono combaciare, e `web.get` su un dominio dichiarato): `capacitaNonDichiarata`.
 * È più della regola dei blocchi, che toglie i tipi interattivi da una `fonte` esterna (`src/blocchi/catalogo.mjs:18-20`).
 */
import { attrezzoFuoriPerCostruzione, capacitaDi, origineHttps } from './capacita.mjs';
import { componenteDiBase } from './catalogo-base.mjs';
import { CATALOGO_PERSONA_VUOTO } from './catalogo-persona.mjs';

const COSTANTE = 'costante';
const DIGITATO = 'digitato';
const SEGRETO = 'segreto';
const eLetto = (e) => e.startsWith('letto:');
/** Un riferimento che non si risolve: si chiude (vale come letto da una fonte ignota), mai un insieme vuoto che lascia passare (S1). */
const LETTO_IGNOTO = 'letto:?';
/**
 * Il giro di un `@Each`: la variabile prende le etichette della lista, calcolate quando servono (lo stato cresce fino al punto fisso);
 * `su` è il giro che lo contiene, così una variabile di un giro esterno si trova anche dentro uno interno.
 */
const giroDi = (espr, env) => ({ nome: espr.variabile, lista: espr.lista, env, su: env.loop });
const cercaGiro = (env, nome) => { for (let g = env.loop; g; g = g.su) if (g.nome === nome) return g; return null; };
/** Etichetta o nome di un campo che sembra chiedere un segreto (cap. 5, regola 4: non vietati, ma il valore prende `segreto`). */
const SEMBRA_SEGRETO = /pass(?:word|wd|phrase)|api[\s_-]?key|token|secret|segret|chiave|\bpin\b|otp|credenzial|credential/iu;

/**
 * @param {any} programma il risultato completo di `lettore.mjs`
 * @param {{ capacita?: { legge?: any[], fa?: any[], rete?: string[] }, catalogoPersona?: any, rivestimento?: boolean }} [opzioni]
 */
export function analizzaProvenienza(programma, opzioni = {}) {
  const istr = new Map();
  for (const x of programma?.istruzioni ?? []) istr.set(x.nome, x);
  const catalogoPersona = opzioni.catalogoPersona ?? CATALOGO_PERSONA_VUOTO;
  const dichiarate = opzioni.capacita ?? {};
  const legge = new Map((dichiarate.legge ?? []).map((v) => [v.id, v]));
  const fa = new Map((dichiarate.fa ?? []).map((v) => [v.id, v]));
  const rete = new Set(dichiarate.rete ?? []);
  const errori = [];
  const avvisi = [];
  const visti = new Set();
  const errore = (codice, percorso, riga, messaggio) => {
    const k = `${codice} ${percorso}`;
    if (visti.has(k)) return;
    visti.add(k);
    errori.push({ codice, percorso, riga, messaggio });
  };
  const avviso = (codice, percorso, riga) => {
    const k = `avviso ${codice} ${percorso}`;
    if (visti.has(k)) return;
    visti.add(k);
    avvisi.push({ codice, percorso, riga });
  };

  /** @type {Map<string, Set<string>>} le etichette degli `$stato`, che crescono fino al punto fisso */
  const stato = new Map();
  for (const x of istr.values()) if (x.tipo === 'stato') stato.set(x.nome, new Set([COSTANTE]));
  const radice = { istr, params: null, loop: null };

  // ---- etichette di un'espressione ----
  function etichette(espr, env, aperti = new Set()) {
    const fuori = new Set();
    const unisci = (s) => { for (const e of s) fuori.add(e); };
    const giu = (e, en = env) => unisci(etichette(e, en, aperti));
    switch (espr?.k) {
      case 'lett': fuori.add(COSTANTE); break;
      case 'lista': espr.voci.forEach((v) => giu(v)); if (!espr.voci.length) fuori.add(COSTANTE); break;
      case 'oggetto': espr.voci.forEach(([, v]) => giu(v)); if (!espr.voci.length) fuori.add(COSTANTE); break;
      case 'stato': unisci(stato.get(espr.nome) ?? new Set([COSTANTE])); break;
      case 'rif': {
        const g = cercaGiro(env, espr.nome);
        if (g) { giu(g.lista, g.env); break; }
        if (env.params?.has(espr.nome)) { const p = env.params.get(espr.nome); giu(p.espr, p.env); break; }
        const x = env.istr.get(espr.nome);
        if (!x) { fuori.add(opzioni.rivestimento && espr.nome === 'talos' ? 'letto:talos' : LETTO_IGNOTO); break; }
        if (x.tipo === 'query' || x.tipo === 'mutation') { fuori.add(`letto:${x.nome}`); break; }
        const chiave = `${env === radice ? '' : 'p:'}${x.nome}`;
        if (aperti.has(chiave)) break;
        aperti.add(chiave);
        giu(x.espr);
        aperti.delete(chiave);
        break;
      }
      case 'membro': giu(espr.di); break;
      case 'tern': giu(espr.se); giu(espr.allora); giu(espr.altrimenti); break;
      case 'conf': case 'logico': giu(espr.a); giu(espr.b); break;
      case 'non': giu(espr.di); break;
      case 'comp': espr.arg.forEach((a) => giu(a)); break;
      case 'each': giu(espr.lista); giu(espr.modello, { ...env, loop: giroDi(espr, env) }); break;
      default: break; // azioni: non sono dati
    }
    return fuori;
  }

  /**
   * Un argomento seguito lungo i riferimenti (parametri di un composto e valori nominati) fino all'espressione che il compilatore userà
   * (S5): un legame o un quarto argomento di `CampoTesto` passato per riferimento vale come quello scritto lì.
   */
  function fino(espr, env) {
    let e = espr;
    let en = env;
    for (let passi = 0; e?.k === 'rif' && passi < 64; passi += 1) {
      if (cercaGiro(en, e.nome)) break;
      if (en.params?.has(e.nome)) { const p = en.params.get(e.nome); e = p.espr; en = p.env; continue; }
      const x = en.istr.get(e.nome);
      if (!x || x.tipo !== 'valore') break;
      e = x.espr;
    }
    return { espr: e, env: en };
  }
  /** Segreto dal quarto argomento: vero scritto o risolto; ogni valore che non si risolve in un letterale vale segreto (si chiude). */
  const quartoSegreto = (arg, env) => {
    if (arg === undefined) return false;
    const r = fino(arg, env).espr;
    return r?.k === 'lett' ? r.v === true : true;
  };
  const etichettaSegreta = (arg, env) => {
    const r = fino(arg, env).espr;
    return r?.k === 'lett' && typeof r.v === 'string' && SEMBRA_SEGRETO.test(r.v);
  };

  // ---- le scritture negli `$stato`: @Set e campi legati, fino al punto fisso ----
  const scritture = [];
  function raccogli(espr, env, aperti = new Set()) {
    if (!espr || typeof espr !== 'object') return;
    switch (espr.k) {
      case 'azione':
        if (espr.nome === 'Set') scritture.push({ verso: espr.arg[0].nome, espr: espr.arg[1], env });
        espr.arg.forEach((a) => raccogli(a, env, aperti));
        return;
      case 'azioni': espr.voci.forEach((a) => raccogli(a, env, aperti)); return;
      case 'comp': {
        const base = componenteDiBase(espr.nome);
        if (base) {
          /* Un valore scelto fra opzioni (`Selettore` e ogni componente con un legame e un argomento `dati`) porta nel legame anche le
             etichette delle opzioni: con opzioni lette la scelta è un dato letto (revisione EV-1 giro 2, N2). */
          const opzioni = base.argomenti.flatMap((a, i) => (a.tipo === 'dati' && espr.arg[i] ? [espr.arg[i]] : []));
          base.argomenti.forEach((a, i) => {
            const v = a.tipo === 'legame' && espr.arg[i] ? fino(espr.arg[i], env).espr : null;
            if (v?.k === 'stato') {
              const segreto = espr.nome === 'CampoTesto' && (quartoSegreto(espr.arg[3], env) || [espr.arg[0], espr.arg[1]].some((t) => t && etichettaSegreta(t, env)));
              scritture.push({ verso: v.nome, fisse: segreto ? [DIGITATO, SEGRETO] : [DIGITATO] });
              for (const o of opzioni) scritture.push({ verso: v.nome, espr: o, env });
            }
          });
          espr.arg.forEach((a) => raccogli(a, env, aperti));
          return;
        }
        espr.arg.forEach((a) => raccogli(a, env, aperti));
        const def = catalogoPersona?.cerca?.(espr.nome);
        if (def?.programma && !aperti.has(def.nome)) {
          aperti.add(def.nome);
          const sotto = envDelComposto(def, espr, env);
          for (const x of sotto.istr.values()) raccogli(x.espr, sotto, aperti);
          aperti.delete(def.nome);
        }
        return;
      }
      case 'lista': espr.voci.forEach((v) => raccogli(v, env, aperti)); return;
      case 'oggetto': espr.voci.forEach(([, v]) => raccogli(v, env, aperti)); return;
      case 'tern': raccogli(espr.se, env, aperti); raccogli(espr.allora, env, aperti); raccogli(espr.altrimenti, env, aperti); return;
      case 'each': raccogli(espr.lista, env, aperti); raccogli(espr.modello, { ...env, loop: giroDi(espr, env) }, aperti); return;
      default:
    }
  }
  for (const x of istr.values()) if (x.tipo === 'valore') raccogli(x.espr, radice);
  for (let giro = 0, cambiato = true; cambiato && giro < 1000; giro += 1) {
    cambiato = false;
    for (const s of scritture) {
      const verso = stato.get(s.verso) ?? new Set([COSTANTE]);
      const nuove = s.fisse ? new Set(s.fisse) : etichette(s.espr, s.env);
      for (const e of nuove) if (!verso.has(e)) { verso.add(e); cambiato = true; }
      stato.set(s.verso, verso);
    }
  }

  // ---- le uscite ----
  const controllaVersoFuori = (et, percorso, riga) => {
    if (et.has(SEGRETO)) errore('datoSegretoVersoFuori', percorso, riga, 'A secret value has no destination.');
    else if ([...et].some(eLetto)) errore('datoLettoVersoFuori', percorso, riga, 'A value read from a capability never goes outside.');
  };
  const controllaIndirizzo = (espr, env, percorso, riga, immagine = false) => {
    const et = etichette(espr, env);
    if (et.has(SEGRETO)) { errore('datoSegretoVersoFuori', percorso, riga, 'A secret value has no destination.'); return; }
    if ([...et].some(eLetto)) { errore('indirizzoDaDato', percorso, riga, 'An address is never built from data read by the creation.'); return; }
    if (espr?.k === 'lett') {
      const ok = typeof espr.v === 'string' && (origineHttps(espr.v) !== null || (immagine && /^data:image\//iu.test(espr.v)));
      if (!ok) errore('indirizzoNonValido', percorso, riga, 'A constant address must be https (or a data: image).');
    }
  };
  // Giro 4 (v3256): le chiavi si cercano con la stessa piega del lettore (lettore.mjs:405), così `Server` è il server che il
  // cancello confronta col manifesto; la piega è univoca perché il lettore rifiuta già le chiavi doppie con le maiuscole.
  const piega = (k) => String(k).toUpperCase().toLowerCase();
  const attrezzo = (argomenti, chiave) => (argomenti?.k === 'oggetto' ? argomenti.voci.find(([k]) => piega(k) === chiave)?.[1] : undefined);
  const controllaBersaglio = (x, def, dichiarata, percorso, cap) => {
    if (!def.bersaglio) return;
    const a = attrezzo(x.espr.argomenti, 'attrezzo');
    if (!a || a.k !== 'lett' || typeof a.v !== 'string') { errore('azioneDaDato', `${percorso}/attrezzo`, x.riga, 'The tool name is written in the source, never taken from data.'); return; }
    if (attrezzoFuoriPerCostruzione(a.v, cap)) { errore('AUTORITA_NON_DISPONIBILE', `${percorso}/attrezzo`, x.riga, `The tool ${a.v} is outside every creation.`); return; }
    if (dichiarata && dichiarata.attrezzo !== a.v) errore('capacitaNonDichiarata', `${percorso}/attrezzo`, x.riga, 'The tool differs from the one in the manifest.');
    const s = attrezzo(x.espr.argomenti, 'server');
    if (dichiarata && (dichiarata.server !== undefined || s !== undefined) && !(s?.k === 'lett' && s.v === dichiarata.server)) {
      errore('capacitaNonDichiarata', `${percorso}/server`, x.riga, 'The server differs from the one in the manifest.');
    }
  };
  const argomentiSenzaNomi = (argomenti) => (argomenti?.k === 'oggetto'
    ? { k: 'oggetto', voci: argomenti.voci.filter(([k]) => piega(k) !== 'attrezzo' && piega(k) !== 'server') } : argomenti);

  for (const x of istr.values()) {
    const percorso = `/istruzioni/${x.nome}`;
    if (x.tipo === 'query' || x.tipo === 'mutation') {
      const nomeCap = x.espr[x.tipo === 'query' ? 'capacita' : 'azione'];
      const cap = nomeCap?.k === 'lett' ? nomeCap.v : null;
      const def = capacitaDi(cap);
      if (cap === null) { errore('azioneDaDato', percorso, x.riga, 'The capability is written in the source, never taken from data.'); continue; }
      if (!def) { errore('AUTORITA_NON_DISPONIBILE', percorso, x.riga, `The capability ${cap} is outside talos:capacita/1.`); continue; }
      const dichiarata = (x.tipo === 'query' ? legge : fa).get(x.nome);
      const tipoGiusto = x.tipo === 'query' ? def.tipo === 'lettura' : def.tipo !== 'lettura';
      if (!dichiarata || dichiarata.capacita !== cap || !tipoGiusto) {
        errore('capacitaNonDichiarata', percorso, x.riga, `${x.nome} uses ${cap} without declaring it in the manifest.`);
      }
      controllaBersaglio(x, def, dichiarata, percorso, cap);
      const et = etichette(argomentiSenzaNomi(x.espr.argomenti), radice);
      if (def.rete) {
        const url = attrezzo(x.espr.argomenti, 'url');
        const etUrl = url ? etichette(url, radice) : new Set();
        if (url?.k === 'lett') {
          const origine = origineHttps(url.v);
          if (!origine || !rete.has(origine) || (dichiarata && dichiarata.dominio !== origine)) {
            errore('capacitaNonDichiarata', `${percorso}/url`, x.riga, 'A web read goes only to a declared domain.');
          }
        } else if (![...etUrl].some(eLetto) && !etUrl.has(SEGRETO)) {
          errore('capacitaNonDichiarata', `${percorso}/url`, x.riga, 'A web read needs a constant address on a declared domain.');
        }
      }
      if (def.esce) controllaVersoFuori(et, `${percorso}/argomenti`, x.riga);
      else if (et.has(SEGRETO)) errore('datoSegretoVersoFuori', `${percorso}/argomenti`, x.riga, 'A secret value has no destination.');
      else if (def.interna && [...et].some(eLetto)) avviso('cartaSempre', `${percorso}/argomenti`, x.riga);
      continue;
    }
    if (x.tipo === 'valore') uscite(x.espr, radice, percorso, x.riga, new Set());
  }

  function uscite(espr, env, percorso, riga, aperti) {
    if (!espr || typeof espr !== 'object') return;
    switch (espr.k) {
      case 'azione': {
        const a = espr.arg;
        if (espr.nome === 'OpenUrl') controllaIndirizzo(a[0], env, `${percorso}/@OpenUrl`, riga);
        if (espr.nome === 'ToAssistant') {
          const et = new Set([...etichette(a[0], env), ...(a[1] ? etichette(a[1], env) : [])]);
          if (et.has(SEGRETO)) errore('datoSegretoVersoFuori', `${percorso}/@ToAssistant`, riga, 'A secret value never goes to the model.');
          else if ([...et].some(eLetto)) avviso('testoEsterno', `${percorso}/@ToAssistant`, riga);
        }
        return;
      }
      case 'azioni': espr.voci.forEach((v, i) => uscite(v, env, `${percorso}/${i}`, riga, aperti)); return;
      case 'lista': espr.voci.forEach((v, i) => uscite(v, env, `${percorso}/${i}`, riga, aperti)); return;
      case 'oggetto': espr.voci.forEach(([k, v]) => uscite(v, env, `${percorso}/${k}`, riga, aperti)); return;
      case 'tern': uscite(espr.allora, env, percorso, riga, aperti); uscite(espr.altrimenti, env, percorso, riga, aperti); return;
      case 'each': uscite(espr.modello, { ...env, loop: giroDi(espr, env) }, percorso, riga, aperti); return;
      case 'rif': {
        if (env.params?.has(espr.nome)) { const p = env.params.get(espr.nome); uscite(p.espr, p.env, percorso, riga, aperti); return; }
        const x = env.istr.get(espr.nome);
        const chiave = `${env === radice ? '' : 'p:'}${espr.nome}`;
        if (!x || x.tipo !== 'valore' || aperti.has(chiave)) return;
        aperti.add(chiave);
        uscite(x.espr, env, percorso, riga, aperti);
        aperti.delete(chiave);
        return;
      }
      case 'comp': break;
      default: return;
    }
    const base = componenteDiBase(espr.nome);
    const dove = `${percorso}/${espr.nome}`;
    if (base) {
      base.argomenti.forEach((a, i) => {
        const v = espr.arg[i];
        if (!v) return;
        if (a.tipo === 'indirizzo') controllaIndirizzo(v, env, `${dove}/${a.nome}`, riga, espr.nome === 'Immagine');
        else if (a.nome === 'parametri' && ['VistaAperta', 'Scena3D', 'Creazione'].includes(espr.nome)) parametriLiberi(v, env, `${dove}/${a.nome}`, riga);
        else uscite(v, env, `${dove}/${a.nome}`, riga, aperti);
      });
      return;
    }
    const def = catalogoPersona?.cerca?.(espr.nome);
    if (!def) return;
    if (def.forma === 'libero') { espr.arg.forEach((v, i) => parametriLiberi(v, env, `${dove}/${def.parametri[i] ?? i}`, riga)); return; }
    espr.arg.forEach((v, i) => uscite(v, env, `${dove}/${def.parametri[i] ?? i}`, riga, aperti));
    if (aperti.has(`persona:${def.nome}`)) return;
    aperti.add(`persona:${def.nome}`);
    const sotto = envDelComposto(def, espr, env);
    const root = sotto.istr.get('root');
    if (root) uscite(root.espr, sotto, dove, riga, aperti);
    aperti.delete(`persona:${def.nome}`);
  }

  function parametriLiberi(v, env, percorso, riga) {
    const et = etichette(v, env);
    if (et.has(SEGRETO)) errore('datoSegretoVersoFuori', percorso, riga, 'A secret value never reaches a free view or another creation.');
    else if ([...et].some(eLetto)) avviso('vistaLetta', percorso, riga);
  }

  const tutte = new Map();
  for (const x of istr.values()) tutte.set(x.nome, x.tipo === 'stato' ? stato.get(x.nome) : etichette(x.espr, radice));
  for (const x of istr.values()) if (x.tipo === 'query' || x.tipo === 'mutation') tutte.set(x.nome, new Set([`letto:${x.nome}`]));
  const statoSegreto = [...stato.entries()].filter(([, e]) => e.has(SEGRETO)).map(([n]) => n).sort();
  return { errori, avvisi, etichette: tutte, statoSegreto };
}

/** L'ambiente di un composto della persona: le sue istruzioni, coi parametri legati agli argomenti (con l'ambiente di chi lo usa). */
function envDelComposto(def, espr, env) {
  const istr = new Map();
  for (const x of def.programma.istruzioni) istr.set(x.nome, x);
  const params = new Map(def.parametri.map((p, i) => [p, { espr: espr.arg[i] ?? { k: 'lett', v: null }, env }]));
  return { istr, params, loop: null };
}

/**
 * Lo stato privato da salvare o esportare (`.talos-creazione`): un valore `segreto` vive solo in memoria (cap. 5, regola 4; M16).
 * @param {Record<string, unknown>} statoPrivato
 * @param {{ statoSegreto: string[] }} analisi
 */
export function esportabile(statoPrivato, analisi) {
  for (const k of Object.keys(statoPrivato ?? {})) {
    if (analisi.statoSegreto.includes(`$${k}`)) return { ok: false, codice: 'datoSegretoVersoFuori', campo: k };
  }
  return { ok: true, stato: statoPrivato };
}
