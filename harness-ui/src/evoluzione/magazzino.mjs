// @ts-check
/*
 * EV-1, lotto D (forma FORMA-CODICE-EV1-027-2026-12-06.md, righe 51 e 53): il MAGAZZINO di Evolution, in `<dati>/evoluzione/`.
 *   oggetti/sha256-<hex>            un oggetto per impronta, scritto in un temporaneo e poi rinominato (mai mezzo scritto);
 *   creazioni/<id>/storia.jsonl     in sola aggiunta, divisa solo su `\n` (`registro.mjs`): versioni, attiva, buona, quarantena.
 * I puntatori `attiva` e `ultimaBuona` si ricavano dalla storia (nessun file che si riscrive: una scrittura interrotta non può
 * lasciare un puntatore a metà). L'impronta si ricontrolla a OGNI lettura. Solo in uso la versione guasta va in quarantena e, se era
 * l'attiva, l'ultima buona torna ATTIVA (`origine: 'ritorno-automatico'`). v1, attiva e ultima buona non si tolgono mai, e il
 * magazzino senza registro non può cancellare oggetti. La gestione confermata pulisce i soli byte rimasti privi di riferimenti.
 * Fonte: hermes-agent-2026-12-02/tools/skill_ledger.py:1-8 (blob sha256 e ritorno indietro).
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { comprimiOggetto, leggiOggettoCompresso, pubblicaOggetto, ripristinaOggetti, selezionaOggettiComprimibili } from './compressione.mjs';
import { basename, join } from 'node:path';

import { canonicalJson } from '../workflow/canonical-json.mjs';
import { idEliminati } from './eliminazione.mjs';
import { eImpronta, improntaDelManifesto } from './impronte.mjs';
import { aggiungiRiga, creaRegistro, esclusivaFraProcessi, leggiRighe } from './registro.mjs';
import { ripristinaVersione, selezionaBuona } from './versioni.mjs';
import { TETTI } from './tetti.mjs';
import { MESSAGGIO_CREAZIONE_VECCHIA, MESSAGGIO_SUPERFICIE_ALTRUI, MESSAGGIO_SUPERFICIE_NON_VALIDA, MESSAGGIO_TROPPO_GRANDE,
  separaIlRecord, validaManifesto } from './schema.mjs';

/** Lo stesso formato di `schema.mjs:64`. */
const ID_CREAZIONE = /^crz_[0-9A-Za-z]{6,40}$/u;


/**
 * `JSON.parse` tiene in silenzio l'ultima di due chiavi uguali: un file del disco scritto a mano potrebbe così cambiare un campo senza
 * cambiare ciò che si legge. Il magazzino scrive solo JSON canonico, quindi una chiave ripetuta = oggetto guasto. Chiamata solo su testo
 * che `JSON.parse` ha già accettato: ogni stringa seguita da `:` è una chiave dell'oggetto aperto.
 */
function chiaveRipetuta(testo) {
  const pila = [];
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i];
    if (c === '{') pila.push(new Set());
    else if (c === '[') pila.push(null);
    else if (c === '}' || c === ']') pila.pop();
    else if (c === '"') {
      let fine = i + 1;
      while (testo[fine] !== '"') fine += testo[fine] === '\\' ? 2 : 1;
      let dopo = fine + 1;
      while (testo[dopo] === ' ' || testo[dopo] === '\n' || testo[dopo] === '\r' || testo[dopo] === '\t') dopo++;
      const chiavi = pila.at(-1);
      if (chiavi && testo[dopo] === ':') {
        const chiave = JSON.parse(testo.slice(i, fine + 1));
        if (chiavi.has(chiave)) return true;
        chiavi.add(chiave);
      }
      i = fine;
    }
  }
  return false;
}

export class ErroreDelMagazzino extends Error {
  constructor(messaggio, codice) {
    super(messaggio);
    this.name = 'ErroreDelMagazzino';
    this.codice = codice;
    this.code = codice;
  }
}

const shaDi = (byte) => `sha256:${createHash('sha256').update(byte).digest('hex')}`;

function inventarioDelMagazzino(qui) {
  const archivi = new Map(), grezzi = new Map();
  let byte = 0;
  for (const nome of existsSync(qui.oggetti) ? readdirSync(qui.oggetti) : []) {
    const match = /^sha256-([a-f0-9]{64})(\.v1\.gz)?$/u.exec(nome);
    if (!match) continue;
    const stat = lstatSync(join(qui.oggetti, nome));
    if (!stat.isFile()) throw new ErroreDelMagazzino('oggetto non valido', 'oggettoNonValido');
    byte += stat.size;
    (match[2] ? archivi : grezzi).set('sha256:' + match[1], stat.size);
  }
  const tetto = qui.limiteByte();
  if (!Number.isSafeInteger(tetto) || tetto <= 0) throw new ErroreDelMagazzino('limite non valido', 'limiteNonValido');
  return { byte, tetto, grezzi, archivi };
}

function occupazioneDelMagazzino(qui) {
  const { byte, tetto, archivi } = qui.inventario();
  let versioniCompresse = 0;
  if (archivi.size) {
    for (const id of qui.idRegistrati()) {
      for (const v of qui.puntatori(id).versioni)
        if (archivi.has(v.manifesto) || archivi.has(v.documento)) versioniCompresse++;
    }
  }
  return { byte, tetto, percentuale: Math.min(100, byte * 100 / tetto),
    avviso: byte >= tetto * qui.tetti.avvisoMagazzino, pieno: byte >= tetto, versioniCompresse };
}

function prendiDelMagazzino(qui, imp) {
  const file = qui.fileDi(imp);
  let trovato = false;
  for (const percorso of [file, file + '.v1.gz', file]) {
    try {
      if (percorso !== file) return leggiOggettoCompresso(percorso, imp);
      if (!lstatSync(file).isFile()) break;
      const byte = readFileSync(file);
      if (shaDi(byte) === imp) return byte;
      trovato = true;
    } catch (e) { if (e.code !== 'ENOENT') trovato = true; }
  }
  if (trovato) throw new ErroreDelMagazzino('impronta dell’oggetto non valida', 'improntaDiversa');
  throw new ErroreDelMagazzino('oggetto mancante', 'oggettoMancante');
}

function salvaDelMagazzino(qui, insieme) {
  const dati = qui.inventario();
  const nuovi = new Map();
  let crescita = 0;
  for (const [imp, byte] of insieme) {
    if (dati.grezzi.has(imp) || dati.archivi.has(imp)) {
      try { qui.prendi(imp); continue; } catch { /* Ripara soltanto dai byte con la stessa impronta. */ }
    }
    nuovi.set(imp, byte);
    crescita += byte.length - (dati.grezzi.get(imp) ?? 0);
  }
  qui.prenota(dati, crescita);
  for (const [imp, byte] of nuovi) {
    const file = qui.fileDi(imp);
    pubblicaOggetto(file, byte, tmp => {
      if (shaDi(readFileSync(tmp)) !== imp) throw new ErroreDelMagazzino('scrittura incompleta', 'improntaDiversa');
    });
    if (dati.archivi.has(imp)) rmSync(file + '.v1.gz', { force: true });
  }
}

function puntatoriDelMagazzino(qui, id, { voci } = qui.storia(id)) {
  const versioni = [];
  const quarantena = new Set();
  let attiva = null;
  const buone = [];
  for (const voce of voci) {
    if (voce?.tipo === 'versione' && Number.isInteger(voce.versione)) versioni.push(voce);
    else if (voce?.tipo === 'attiva' && Number.isInteger(voce.versione)) attiva = voce.versione;
    else if (voce?.tipo === 'annullata' && attiva === voce.versione) attiva = null;
    else if (voce?.tipo === 'buona' && Number.isInteger(voce.versione)) buone.push(voce.versione);
    else if (voce?.tipo === 'quarantena' && Number.isInteger(voce.versione)) {
      quarantena.add(voce.versione);
      if (attiva === voce.versione) attiva = null;
    }
  }
  const ultimaBuona = [...buone].reverse().find((v) => !quarantena.has(v)) ?? null;
  return { versioni, attiva, ultimaBuona, quarantena: [...quarantena].sort((a, b) => a - b) };
}

function inventarioStorieDelMagazzino(qui) {
  const foto = (qui.registro ?? creaRegistro({ cartellaDati: qui.cartellaDati })).fotografia();
  const rifiuta = () => { throw new ErroreDelMagazzino('registro incompleto', 'REGISTRO_NON_DISPONIBILE'); };
  if (foto?.troncata) rifiuta();
  // A deleted creation names nothing any more: its files may be half gone, and that never stops the others.
  const eliminati = idEliminati(foto);
  return qui.idRegistrati().filter(id => !eliminati.has(id)).map(id => {
    const s = qui.storia(id);
    if (s.troncata || s.scartate) rifiuta();
    const p = qui.puntatori(id, s);
    const oggetti = new Map(), riferimenti = new Set();
    for (const voce of p.versioni) {
      const m = qui.prendiJson(voce.manifesto);
      if (m?.id !== id || m.versione !== voce.versione || m.improntaDocumento !== voce.documento) rifiuta();
      const gruppo = [voce.manifesto, voce.documento, ...(m.superfici ?? []).map(v => v.documento)].filter(Boolean);
      if (!gruppo.every(eImpronta)) rifiuta();
      oggetti.set(voce, gruppo);
      riferimenti.add(voce.manifesto);
      for (const imp of JSON.stringify(m).match(/sha256:[0-9a-f]{64}/gu) ?? []) riferimenti.add(imp);
    }
    return { p, voci: s.voci, eventi: foto?.perId.get(id) ?? [], oggetti, riferimenti };
  });
}

async function rimuoviOggettoDelMagazzino(qui, imp) {
  const file = qui.fileDi(imp);
  await qui.esclusiva(() => {
    if (qui.inventarioStorie().some(s => s.riferimenti.has(imp)))
      throw new ErroreDelMagazzino('oggetto ancora in uso', 'versioneProtetta');
    rmSync(file, { force: true });
    rmSync(file + '.v1.gz', { force: true });
  });
}

function controllaProprietarioDelMagazzino(qui, id, manifesto, documento) {
  const proprietario = (doc) => {
    const valore = doc?.createSurface?.surfaceId;
    return typeof valore === 'string' ? valore.split('.')[0] : id;
  };
  const documenti = [documento];
  for (const s of Array.isArray(manifesto.superfici) ? manifesto.superfici : []) {
    if (s?.id === 'principale' || !eImpronta(s?.documento)) continue;
    try { documenti.push(qui.prendiJson(s.documento)); } catch (e) { if (!(e instanceof ErroreDelMagazzino) && !(e instanceof SyntaxError)) throw e; }
  }
  if (documenti.some((d) => proprietario(d) !== id))
    throw new ErroreDelMagazzino(MESSAGGIO_SUPERFICIE_ALTRUI, 'superficieDiUnAltraCreazione');
}

async function aggiungiVersioneDelMagazzino(qui, id, { manifesto, documento } = {}) {
  qui.idProprio(id);
  if (manifesto === null || typeof manifesto !== 'object' || Array.isArray(manifesto)) throw new ErroreDelMagazzino('manifesto non valido', 'manifestoNonValido');
  if (!Object.hasOwn(manifesto, 'schema')) throw new ErroreDelMagazzino(MESSAGGIO_CREAZIONE_VECCHIA, 'creazioneVecchia');
  qui.controllaAzioni(manifesto);
  qui.controllaProprietario(id, manifesto, documento);
  const nonValido = (e) => new ErroreDelMagazzino(`manifesto non valido: ${e.percorso} (${e.codice})`, 'manifestoNonValido');
  // Oltre il tetto dei nodi del JSON canonico il record è comunque troppo grande: stesso rifiuto chiaro del tetto in byte.
  try { return await qui.salvaVersione(id, manifesto, documento, nonValido); } catch (e) {
    if (/node limit/.test(e?.message) && e?.code === 'WORKFLOW_CANONICAL_JSON_INVALID')
      throw new ErroreDelMagazzino(MESSAGGIO_TROPPO_GRANDE, 'creazioneTroppoGrande');
    throw e;
  }
}

function salvaVersioneDelMagazzino(qui, id, manifesto, documento, nonValido) {
  return qui.esclusiva(async () => {
    const { versioni } = qui.puntatori(id);
    const ultima = versioni.reduce((m, v) => (!m || v.versione > m.versione ? v : m), null);
    const versione = (ultima?.versione ?? 0) + 1;
    if (manifesto.versione !== undefined && manifesto.versione !== versione)
      throw new ErroreDelMagazzino('la versione nuova è ' + versione, 'versioneDiversa');
    const insieme = new Map();
    function prepara(valore) {
      const byte = Buffer.from(canonicalJson(valore));
      const imp = shaDi(byte);
      insieme.set(imp, byte);
      return imp;
    }
    const doc = documento === undefined ? null : prepara(documento);
    const { improntaDocumento: _d, impronte: _i, precedente: _p, richiesta, ...resto } = manifesto;
    const base = { ...resto, id, versione, precedente: ultima?.manifesto ?? null };
    const principale = Array.isArray(base.superfici) ? base.superfici.find((s) => s?.id === 'principale') : undefined;
    if (principale && principale.documento !== doc)
      throw new ErroreDelMagazzino('manifesto non valido: superfici.principale.documento (valoreNonValido)', 'manifestoNonValido');
    const v1 = validaManifesto({ ...base, impronte: { manifesto: shaDi('') } });
    if (!v1.ok) throw nonValido(v1);
    const pulito = { ...v1.pulito, impronte: { manifesto: improntaDelManifesto(v1.pulito) } };
    const record = { ...pulito, richiesta: richiesta ?? pulito.origine.richiesta ?? undefined, improntaDocumento: doc };
    if (record.richiesta === undefined) delete record.richiesta;
    const esito1 = separaIlRecord(record);
    if (!esito1.ok) throw nonValido(esito1);
    const { sorgente: _s, ...senzaSorgente } = record;
    if (Buffer.byteLength(canonicalJson(senzaSorgente)) > (qui.tetti.recordByte ?? TETTI.recordByte))
      throw new ErroreDelMagazzino(MESSAGGIO_TROPPO_GRANDE, 'creazioneTroppoGrande');
    // Ciò che la lettura rifiuterebbe (posti, secondarie mancanti, non JSON o d'un'altra versione) si rifiuta qui, prima di scrivere.
    try { qui.superficiDi(record, documento ?? null); } catch (e) {
      if (!(e instanceof ErroreDelMagazzino) && !(e instanceof SyntaxError)) throw e;
      throw new ErroreDelMagazzino(MESSAGGIO_SUPERFICIE_NON_VALIDA, 'superficieNonValida');
    }
    const impronta = prepara(record);
    qui.salva(insieme);
    await qui.aggiungiAllaStoria(id, { tipo: 'versione', versione, manifesto: impronta, documento: doc });
    const esito = { versione, impronta, documento: doc };
    if (versioni.length >= qui.tetti.versioniPrimaDellArchivio) {
      // Il salvataggio è già durevole. Un archivio guasto non giustifica
      // un secondo append della stessa creazione.
      try { qui.archivia(); }
      catch (e) { esito.avvisoArchivio = e.code ?? 'archivioNonDisponibile'; }
    }
    return esito;
  });
}

function segnaAttivaDelMagazzino(qui, id, versione, { origine, transizione, ricevuta, da } = {}) {
  return qui.esclusiva(async () => {
    if (!qui.versioneDi(id, versione)) throw new ErroreDelMagazzino('versione sconosciuta', 'versioneSconosciuta');
    if (qui.puntatori(id).quarantena.includes(versione)) throw new ErroreDelMagazzino('versione in quarantena', 'versioneInQuarantena');
    const tipo = origine === 'annulla-attivazione' ? 'annullata' : 'attiva';
    return await qui.aggiungiAllaStoria(id, { tipo, versione, origine: typeof origine === 'string' ? origine : null,
      ...(transizione && { transizione }), ...(ricevuta && { ricevuta, da }) });
  });
}

function quarantenaDelMagazzino(qui, id, versione, motivo, politicaCreazione) {
  return qui.esclusiva(async () => {
    const cronologia = qui.storia(id);
    const prima = qui.puntatori(id, cronologia);
    if (!prima.versioni.some((v) => v.versione === versione)) throw new ErroreDelMagazzino('versione sconosciuta', 'versioneSconosciuta');
    if (!prima.quarantena.includes(versione)) {
      const foto = qui.registro?.fotografia();
      const righe = foto ? foto.perId.get(id) ?? [] : null;
      const ritorno = !cronologia.scartate && selezionaBuona({ id, versione, prima, voci: cronologia.voci,
        righe, leggi: qui.ispezionaVersione, politicaCreazione });
      await qui.aggiungiAllaStoria(id, { tipo: 'quarantena', versione, motivo });
      await qui.registro?.aggiungi({ tipo: 'creazione.quarantena', idCreazione: id, versione, motivo }, foto);
      if (ritorno && qui.registro) {
        await ripristinaVersione({ id, da: versione, v: ritorno, origine: 'ritorno-automatico',
          foto: qui.registro.fotografia(), registro: qui.registro, segnaAttiva: qui.segnaAttiva });
      } else if (ritorno) {
        await qui.aggiungiAllaStoria(id, { tipo: 'attiva', versione: ritorno.versione, origine: 'ritorno-automatico', da: versione });
      }
    }
    return qui.puntatori(id);
  });
}

function superficiDiDelMagazzino(qui, m, documento) {
  const rifiuta = () => { throw new ErroreDelMagazzino('superficie non valida', 'improntaDiversa'); };
  const nomi = new Map();
  const valida = (doc, nome) => {
    const valore = doc?.createSurface?.surfaceId;
    if (typeof valore !== 'string' || !Array.isArray(doc.createSurface.components)) rifiuta();
    const [id, superficie, versione, posto, istanza, ...resto] = valore.split('.');
    if (id !== m.id || superficie !== nome || versione !== String(m.versione) || resto.length ||
        !/^[a-z][a-z0-9-]{0,40}$/u.test(posto) || !/^[1-9]\d*$/u.test(istanza)) rifiuta();
  };
  // I depositi storici senza contratto di montaggio restano ispezionabili
  // per indirizzo. L'ospite convalida comunque l'identità ad ogni apertura.
  if ((m.posti !== undefined || m.superfici !== undefined) && documento?.createSurface?.surfaceId !== undefined) valida(documento, 'principale');
  if (m.superfici !== undefined && !Array.isArray(m.superfici)) rifiuta();
  for (const s of m.superfici ?? []) {
    if (typeof s?.id !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(s.id) ||
        ['__proto__', 'prototype', 'constructor'].includes(s.id) || nomi.has(s.id)) rifiuta();
    const doc = s.id === 'principale' ? documento : qui.prendiJson(s.documento);
    if (s.id === 'principale' && s.documento !== m.improntaDocumento) rifiuta();
    valida(doc, s.id);
    nomi.set(s.id, doc);
  }
  const esiste = nome => typeof nome === 'string' && (nome === 'principale'
    ? Array.isArray(documento?.createSurface?.components) : nomi.has(nome));
  if (m.posti !== undefined && !Array.isArray(m.posti)) rifiuta();
  for (const p of m.posti ?? []) {
    if (!p || (p.superficie !== undefined && !esiste(p.superficie)) ||
        (p.apre !== undefined && !esiste(p.apre?.superficie))) rifiuta();
    for (const luogo of [p.luogo, p.prima, p.dopo]) {
      if (typeof luogo !== 'string' || !luogo.startsWith('creazione:')) continue;
      const [proprietario, nome, ...resto] = luogo.split('/');
      if (proprietario !== 'creazione:' + m.id || resto.length || !esiste(nome)) rifiuta();
    }
  }
  return nomi.size ? Object.fromEntries(nomi) : null;
}

function ispezionaVersioneDelMagazzino(qui, id, versione, voce = qui.versioneDi(id, versione)) {
  if (!voce) return { ok: false, codice: 'versioneSconosciuta' };
  let richiesta;
  try {
    const manifesto = qui.prendiJson(voce.manifesto);
    if (manifesto?.id === id && !Object.hasOwn(manifesto, 'versione') && !Object.hasOwn(manifesto, 'improntaDocumento'))
      return { ok: false, codice: 'manifestoNonVincolato', sessionId: manifesto.richiesta?.sessionId };
    if (manifesto?.id !== id || manifesto.versione !== versione || manifesto.improntaDocumento !== voce.documento)
      throw new ErroreDelMagazzino('manifesto e documento non corrispondono', 'improntaDiversa');
    qui.controllaAzioni(manifesto);
    // Conserva l'origine solo se il manifesto è verificato e il guasto riguarda il documento.
    richiesta = manifesto.richiesta;
    const documento = voce.documento === null ? null : qui.prendiJson(voce.documento);
    const superfici = qui.superficiDi(manifesto, documento);
    // Leggibile, mai attivabile: un record senza v1 valido (o con l'impronta del manifesto sbagliata) è una creazione vecchia.
    const v1 = separaIlRecord(manifesto);
    const vecchia = !v1.ok || manifesto.impronte?.manifesto !== improntaDelManifesto(v1.manifesto);
    return { ok: true, versione, manifesto, documento, impronta: voce.manifesto, ...(superfici && { superfici }), ...(vecchia && { vecchia: true }) };
  } catch (errore) {
    if (errore instanceof SyntaxError) return { ok: false, codice: 'oggettoNonValido' };
    if (!(errore instanceof ErroreDelMagazzino)) throw errore;
    return { ok: false, codice: errore.codice, ...(richiesta && { richiesta }) };
  }
}

export function creaMagazzino({ cartellaDati, tetti = TETTI, registro = null, ora = () => new Date().toISOString(),
  limiteByte = () => tetti.magazzinoByte, attesaLockMs = 20000 } = {}) {
  const qui = {
    get oggetti() { return oggetti }, get limiteByte() { return limiteByte }, set limiteByte(v) { limiteByte = v },
    get inventario() { return inventario }, get idRegistrati() { return idRegistrati }, get puntatori() { return puntatori },
    get tetti() { return tetti }, set tetti(v) { tetti = v }, get fileDi() { return fileDi }, get prendi() { return prendi },
    get prenota() { return prenota }, get storia() { return storia }, get registro() { return registro }, set registro(v) { registro = v },
    get cartellaDati() { return cartellaDati }, set cartellaDati(v) { cartellaDati = v }, get prendiJson() { return prendiJson },
    get esclusiva() { return esclusiva }, get inventarioStorie() { return inventarioStorie }, get idProprio() { return idProprio },
    get controllaAzioni() { return controllaAzioni }, get controllaProprietario() { return controllaProprietario },
    get salvaVersione() { return salvaVersione }, get superficiDi() { return superficiDi }, get salva() { return salva },
    get aggiungiAllaStoria() { return aggiungiAllaStoria }, get archivia() { return archivia }, get versioneDi() { return versioneDi },
    get ispezionaVersione() { return ispezionaVersione }, get segnaAttiva() { return segnaAttiva } }
  if (typeof cartellaDati !== 'string' || cartellaDati === '') throw new TypeError('creaMagazzino vuole la cartella dei dati');
  if (!Number.isFinite(attesaLockMs) || attesaLockMs < 0) throw new TypeError('attesaLockMs non valido');
  const radice = join(cartellaDati, 'evoluzione');
  const oggetti = join(radice, 'oggetti');
  const creazioni = join(radice, 'creazioni');

  const fileDi = (imp) => {
    if (!eImpronta(imp)) throw new ErroreDelMagazzino('impronta non valida', 'improntaNonValida');
    return join(oggetti, `sha256-${imp.slice('sha256:'.length)}`);
  };
  const storiaDi = (id) => {
    if (typeof id !== 'string' || !ID_CREAZIONE.test(id)) throw new ErroreDelMagazzino('id di creazione non valido', 'idNonValido');
    return join(creazioni, id, 'storia.jsonl');
  };
  // NTFS e APFS non distinguono maiuscole e minuscole: `crz_ABC…` aprirebbe la
  // cartella di `crz_abc…`. Conta solo il nome vero sul disco. Gli id generati
  // sono misti, quindi abbassarli romperebbe i dati salvati.
  // Una giunzione o un collegamento al posto della cartella non si segue mai: il percorso vero deve essere la cartella stessa dentro
  // `creazioni` (revisione di d3354a564, D4: una giunzione verso `altrove/<id>` passava il solo confronto del nome).
  const cartellaAltrui = (id) => {
    const percorso = join(creazioni, id);
    try {
      if (lstatSync(percorso).isSymbolicLink()) return true;
      const vero = realpathSync.native(percorso);
      return basename(vero) !== id || vero !== join(realpathSync.native(creazioni), id);
    } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return false; throw e; }
  };
  const idProprio = (id) => {
    storiaDi(id);
    if (cartellaAltrui(id)) throw new ErroreDelMagazzino('id di creazione non valido', 'idNonValido');
  };

  // Solo lock fra processi e worker. Nessuna tabella, nessun contatore da
  // ricostruire dopo un arresto. SQLite rilascia il lock anche al crash. L'attesa è asincrona (D3): ogni scrittura rende una promessa.
  async function esclusiva(esegui) {
    mkdirSync(oggetti, { recursive: true });
    return esclusivaFraProcessi(radice, attesaLockMs, esegui);
  }

  function inventario(...a) { return inventarioDelMagazzino(qui, ...a) }

  function occupazione(...a) { return occupazioneDelMagazzino(qui, ...a) }

  function prendi(...a) { return prendiDelMagazzino(qui, ...a) }

  function prenota({ byte, tetto }, crescita) {
    if (crescita > 0 && byte + crescita > tetto)
      throw new ErroreDelMagazzino('Magazzino pieno. Aumenta il limite in Impostazioni.', 'magazzinoPieno');
  }

  function salva(...a) { return salvaDelMagazzino(qui, ...a) }

  async function metti(contenuto) {
    const byte = Buffer.from(contenuto);
    const imp = shaDi(byte);
    await esclusiva(() => salva(new Map([[imp, byte]])));
    return imp;
  }

  const mettiJson = async (valore) => metti(canonicalJson(valore));
  const prendiJson = (imp) => {
    const testo = prendi(imp).toString('utf8');
    const valore = JSON.parse(testo);
    if (chiaveRipetuta(testo)) throw new SyntaxError('chiave ripetuta');
    return valore;
  };

  function storia(id) {
    const file = storiaDi(id);
    if (cartellaAltrui(id)) return { voci: [], troncata: false, scartate: 0 };
    const { righe, troncata, scartate } = leggiRighe(file);
    return { voci: righe, troncata, scartate };
  }

  function puntatori(...a) { return puntatoriDelMagazzino(qui, ...a) }

  const aggiungiAllaStoria = async (id, voce) => {
    const file = storiaDi(id);
    idProprio(id);
    return esclusiva(() => {
      mkdirSync(join(creazioni, id), { recursive: true });
      return aggiungiRiga(file, (_, recuperata) => ({ ...voce, ora: ora(), ...(recuperata && { codaRecuperata: true }) }));
    });
  };
  const versioneDi = (id, versione) => puntatori(id).versioni.find((v) => v.versione === versione) ?? null;

  function controllaAzioni(manifesto) {
    const fa = manifesto?.capacita?.fa ?? [];
    if (!Array.isArray(fa) || fa.some((a) => typeof a?.id !== 'string' || !a.id.trim()))
      throw new ErroreDelMagazzino('azione non valida', 'manifestoNonValido');
    if (new Set(fa.map((a) => a.id)).size !== fa.length)
      throw new ErroreDelMagazzino('id azione duplicato', 'azioneDuplicata');
  }

  function idRegistrati() {
    return existsSync(creazioni) ? readdirSync(creazioni).filter(id => ID_CREAZIONE.test(id)) : [];
  }

  function inventarioStorie(...a) { return inventarioStorieDelMagazzino(qui, ...a) }

  function archivia() {
    const candidati = selezionaOggettiComprimibili(inventarioStorie(), tetti.versioniPrimaDellArchivio);
    let convertiti = 0;
    for (const imp of candidati) if (comprimiOggetto(fileDi(imp), imp)) convertiti++;
    return convertiti;
  }

  function ripristina() {
    const dati = inventario();
    return ripristinaOggetti(dati.archivi, fileDi, crescita => prenota(dati, crescita));
  }

  // La gestione invoca questa porta solo dopo la conferma e la rimozione
  // della storia. Ricontrolla le altre storie nel lock dello scrittore.
  function rimuoviOggetto(...a) { return rimuoviOggettoDelMagazzino(qui, ...a) }

  /**
   * Una superficie nomina il suo proprietario nel primo pezzo del surfaceId (`compilatore.mjs:8`). Quella di un'altra creazione non si
   * legge mai sotto questa (`superficiDi`), quindi si rifiuta già qui, prima di ogni scrittura: la principale (il documento passato)
   * e le secondarie già nel magazzino. Le altre forme sbagliate le rifiuta `superficiDi`, al salvataggio e alla lettura.
   */
  function controllaProprietario(...a) { return controllaProprietarioDelMagazzino(qui, ...a) }

  /**
   * Il record salvato è il manifesto v1 (giudice 16/12 09:15): il magazzino scrive `versione`, `precedente` (l'impronta della versione
   * più alta già salvata) e `impronte.manifesto`, poi lo valida col v1. Senza `schema` = creazione vecchia, rifiutata.
   */
  function aggiungiVersione(...a) { return aggiungiVersioneDelMagazzino(qui, ...a) }

  function salvaVersione(...a) { return salvaVersioneDelMagazzino(qui, ...a) }

  function segnaAttiva(...a) { return segnaAttivaDelMagazzino(qui, ...a) }

  function segnaBuona(id, versione) {
    return esclusiva(async () => {
      if (!versioneDi(id, versione)) throw new ErroreDelMagazzino('versione sconosciuta', 'versioneSconosciuta');
      if (puntatori(id).quarantena.includes(versione)) throw new ErroreDelMagazzino('versione in quarantena', 'versioneInQuarantena');
      return await aggiungiAllaStoria(id, { tipo: 'buona', versione });
    });
  }

  /** In quarantena una volta sola. Nel servizio serve una ricevuta valida con la politica di oggi. */
  function quarantena(...a) { return quarantenaDelMagazzino(qui, ...a) }

  // La verifica SHA da sola non lega un documento secondario alla creazione:
  // il suo surfaceId deve dichiarare anche proprietario, versione e nome.
  function superficiDi(...a) { return superficiDiDelMagazzino(qui, ...a) }

  /** Anche un oggetto F2 deve superare la verifica SHA. Non può autorizzare né esporre il documento. */
  function ispezionaVersione(...a) { return ispezionaVersioneDelMagazzino(qui, ...a) }

  async function leggiVersione(id, versione) {
    const esito = ispezionaVersione(id, versione);
    if (esito.ok || esito.codice === 'versioneSconosciuta') return esito;
    const dopo = await quarantena(id, versione, esito.codice);
    return { ok: false, codice: esito.codice, quarantena: true, attiva: dopo.attiva };
  }

  function puoRimuovere(id, versione) {
    const p = puntatori(id);
    if (versione === 1 || versione === p.attiva || versione === p.ultimaBuona) return { ok: false, codice: 'versioneProtetta' };
    return { ok: true };
  }

  return Object.freeze({
    cartella: radice, metti, mettiJson, prendi, prendiJson, occupazione,
    comprimiStorico: () => esclusiva(archivia), ripristinaOggetti: () => esclusiva(ripristina),
    ...(registro && { rimuoviOggetto }),
    storia, puntatori, aggiungiVersione, segnaAttiva, segnaBuona, quarantena, ispezionaVersione, leggiVersione, puoRimuovere,
  });
}
