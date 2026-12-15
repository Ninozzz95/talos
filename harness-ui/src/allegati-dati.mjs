/*
 * Decisioni 43 e 47 dell'owner (02/11/2026, reperto D13 del Tester): i file allegati stanno nei dati di TALOS, mai nel progetto, e git non
 *   li vede. Forma chiusa coi ritocchi di Performance, CLI e Mobile: `in-corso/FORMA-ALLEGATI-NEI-DATI-2026-11-02.md`.
 *
 * Nessun concorrente letto scrive nel progetto. Hermes tiene gli allegati nella sua cartella (`agent/context_references.py:490-500`,
 * «the gateway's OWN payload, never a workspace escape»), Open WebUI in `UPLOAD_DIR` (`backend/open_webui/config.py:180`). TALOS è più
 * stretto di Hermes: non è ammessa la cartella intera, solo gli allegati legati a QUELLA conversazione.
 *
 * - Ogni allegato ha un riferimento opaco, `allegatoId`, e al modello arriva un nome corto: `attachments/<id>/<nome>`. Il percorso vero
 *   col nome utente del PC non esce da qui (`percorsoDi` lo chiede solo il server).
 * - Sul disco `<sessioni>/allegati/<id>/allegati/<nome>` più `voce.json`. L'`allegati/` interno è dell'aiutante nativo verificato
 *   (`native/chat-file-upload/main.go:105`): tenerlo evita di ricompilarlo.
 * - Il legame nasce dall'invio: `lega` lo chiama il server con gli id del campo strutturato della bolla, mai leggendo il testo.
 * - Senza `cartella` nessuna scrittura e un errore chiaro, mai un ripiego nel progetto (ritocco 1 della CLI).
 * - I due tetti, spazio e numero di file, più quello per dispositivo, valgono PRIMA di scrivere (ritocco 3 della CLI). Sono provvisori:
 *   vanno misurati, poi decide l'owner (forma, punto 7).
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { MAX_CHAT_FILE_BYTES, accodaPezzo, checkedName, saveChatFile } from './chat-file-upload.mjs';
import { TETTI_ALLEGATI_CONDIVISI } from './allegati-tetti.mjs';
import { impronta } from './vista-allegati.mjs';

/* Riga 8 del registro (PC 0.2.7): da 2 GiB a 20 GiB, sempre 5 GB liberi sul disco, 4 GiB per dispositivo remoto (`allegati-tetti.mjs`). */
export const TETTI_ALLEGATI_DATI = Object.freeze({ byteTotali: TETTI_ALLEGATI_CONDIVISI.byteArchivio, file: 2_000, bytePerDispositivo: TETTI_ALLEGATI_CONDIVISI.bytePerDispositivo,
  filePerDispositivo: 1_000, byteLiberiMinimi: TETTI_ALLEGATI_CONDIVISI.byteLiberiMinimi, bytePerFile: TETTI_ALLEGATI_CONDIVISI.bytePerFile });
const CARICAMENTO = 'caricamento.json';
const PARZIALE = 'parziale';
/* I byte liberi sul volume dell archivio (`fs.statfs`, Node 18.15); un volume che non risponde non ferma il caricamento: decide il tetto dell archivio */
const spazioLiberoDelDisco = async (cartella) => { try { const s = await statfs(cartella); return Number(s.bavail) * Number(s.bsize); } catch { return Number.POSITIVE_INFINITY; } };
/* BD19: una bozza può restare aperta per giorni; il prezzo è poco spazio per una settimana */
const ETA_MASSIMA_SENZA_LEGAME_MS = 7 * 24 * 3_600_000;
const ETA_MASSIMA_ORFANA_MS = 24 * 3_600_000; // una cartella senza voce: un caricamento interrotto
const ETA_MINIMA_PER_SCIOGLIERE_MS = 3_600_000;
const ID_ALLEGATO = /^[0-9a-f]{24}$/u;
const VOCE = 'voce.json';
const DISPOSITIVO_DEL_PC = 'pc';

export const eIdAllegato = (id) => typeof id === 'string' && ID_ALLEGATO.test(id);
export const riferimentoAllegato = (allegatoId, nome) => `attachments/${allegatoId}/${nome}`;
/** La forma esatta del nome corto: tre pezzi, id vero, un nome di file senza barre e senza salite. */
export function eRiferimentoAllegato(testo) {
  if (typeof testo !== 'string') return false;
  const pezzi = testo.split('/');
  return pezzi.length === 3 && pezzi[0] === 'attachments' && eIdAllegato(pezzi[1]) && pezzi[2] !== '' && pezzi[2] !== '.' && pezzi[2] !== '..' && !pezzi[2].includes('\\');
}

/* BD15: un nome di file, non un percorso */
const eNomeDiFile = (nome) => typeof nome === 'string' && nome !== '' && nome !== '.' && nome !== '..' && nome.length <= 255 && !/[/\\\0]/u.test(nome);

/*
 * Revisione del blocco dati, BD2: gli allegati stanno accanto alle sessioni, nella stessa cartella dei giornali. Il 4174 e l'app hanno le stesse
 * sessioni ma non la stessa `TALOS_DESKTOP_DATA_DIR`: con la cartella del programma una chat si apriva da una parte col file rimasto dall'altra.
 * Senza sessioni non c'è cartella: mai accanto al codice.
 */
export const cartellaDegliAllegati = (cartellaStore) => (typeof cartellaStore === 'string' && cartellaStore !== '' ? join(cartellaStore, 'allegati') : null);

const errore = (code, reason, message, stato) => Object.assign(new Error(message), { code, reason, stato });

/*
 * L'elenco degli allegati di una conversazione, dal suo giornale: vale dopo ripresa, riavvio, compattazione e in un'altra finestra (ritocco 2
 * della CLI, ritocco b di Performance). Il percorso vero non è nel giornale: lo sa solo l'archivio.
 */
export const EVENTO_ALLEGATI_LEGATI = 'talos.allegati-legati';
export function allegatiDaEventi(eventi) {
  const allegati = new Map();
  for (const e of Array.isArray(eventi) ? eventi : []) {
    if (e?.type !== 'CUSTOM' || e.name !== EVENTO_ALLEGATI_LEGATI) continue;
    for (const a of Array.isArray(e.value?.allegati) ? e.value.allegati : []) {
      if (!eIdAllegato(a?.allegatoId) || typeof a.riferimento !== 'string') continue;
      allegati.set(a.allegatoId, { allegatoId: a.allegatoId, nome: String(a.nome ?? ''), riferimento: a.riferimento });
    }
  }
  return [...allegati.values()];
}

/*
 * Revisione del blocco dati, BD5: la cartella è comune a tutti i processi che usano le stesse sessioni (il 4174 e l'app), quindi la memoria di un
 * processo può essere vecchia. Il disco decide: una voce si rilegge prima di cambiarla o cancellarla, e un id che qui non c'è si cerca lì.
 * Fra due scritture nello stesso istante vince l'ultima: un legame perso così lo rimette la ripresa della chat, che lo rilegge dal giornale.
 */
export function creaArchivioAllegati({ cartella = null, salva = saveChatFile, accoda = accodaPezzo, clock = () => Date.now(), casuale = (n) => randomBytes(n).toString('hex'), tetti = TETTI_ALLEGATI_DATI, scriviFn = writeFile, spazioLiberoFn = spazioLiberoDelDisco } = {}) {
  const voci = new Map();
  let radice = null;
  let caricamento = null;
  /* Ciò che sta arrivando adesso e non è ancora sul disco (un POST in un colpo, un `apri` prima di `caricamento.json`): conta già. */
  const inVolo = { byte: 0, file: 0, perDispositivo: new Map() };
  /* BD4: una scrittura del legame fallita non ferma la chat: si riprova alla prossima occasione */
  const daRiscrivere = new Set();
  /*
   * Giro 2 (revisore del caricamento, R1 e R3): i caricamenti a pezzi aperti contano nel tetto, e il loro elenco lo dice il DISCO (`caricamento.json`
   * senza `voce.json`), riletto a ogni `allineaElenco`: dopo un riavvio ci sono ancora (R3), tolti dalla pulizia o scaduti non contano più (R1).
   * `n` è il numero dell apertura: un `apri` arrivato mentre una lettura gira (dopo il suo `readdir`) non si perde. Un pezzo alla volta per
   * ciascuno (`occupati`).
   */
  const aperti = new Map();
  let numeroApertura = 0;
  const occupati = new Set();
  /* R5: l annullo arrivato mentre un pezzo scrive vince: il pezzo finisce, poi la cartella se ne va e il file non si pubblica */
  const daAnnullare = new Set();
  const bytePerFile = tetti.bytePerFile ?? MAX_CHAT_FILE_BYTES;
  const prenotaInVolo = (peso, dispositivo, verso) => {
    const suo = inVolo.perDispositivo.get(dispositivo) ?? { byte: 0, file: 0 };
    inVolo.byte += verso * peso; inVolo.file += verso; inVolo.perDispositivo.set(dispositivo, { byte: suo.byte + verso * peso, file: suo.file + verso });
  };
  /* Ciò che è prenotato: in volo più i caricamenti aperti (di un dispositivo, o di tutti con `null`) */
  const prenotati = (dispositivo = null) => {
    const v = dispositivo === null ? inVolo : (inVolo.perDispositivo.get(dispositivo) ?? { byte: 0, file: 0 });
    let byte = v.byte, file = v.file;
    for (const a of aperti.values()) if (dispositivo === null || a.dispositivo === dispositivo) { byte += a.byte; file += 1; }
    return { byte, file };
  };
  /* R4: l età di un caricamento è quella del suo ultimo byte (il parziale), non della cartella: accodare non cambia la data della cartella */
  const ultimaAttivita = async (dove) => {
    let ultima = -Infinity;
    for (const nome of ['', CARICAMENTO, PARZIALE]) {
      try { ultima = Math.max(ultima, (await stat(nome ? join(dove, nome) : dove)).mtimeMs); } catch { /* non c è */ }
    }
    return ultima;
  };

  const disponibile = typeof cartella === 'string' && cartella !== '';
  const usati = (dispositivo = null) => {
    let byte = 0, file = 0;
    for (const v of voci.values()) if (dispositivo === null || v.dispositivo === dispositivo) { byte += v.bytes; file += 1; }
    return { byte, file };
  };
  const scriviVoce = async (voce) => {
    const dove = join(radice, voce.allegatoId, VOCE);
    const temporaneo = `${dove}.tmp-${process.pid}-${casuale(4)}`;
    const { percorso: _nonSiSalva, vistaAlle: _soloInMemoria, ...salvata } = voce;
    await scriviFn(temporaneo, `${JSON.stringify(salvata, null, 2)}\n`);
    await rename(temporaneo, dove);
    daRiscrivere.delete(voce.allegatoId);
  };
  /* BD15: `voce.json` è un file sul disco: il nome deve restare un nome, o il percorso uscirebbe dalla sua cartella e si leggerebbe senza carta */
  const voceDalTesto = (id, testo) => {
    try {
      const dati = JSON.parse(testo);
      if (dati?.allegatoId !== id || !eNomeDiFile(dati.nome) || !Number.isSafeInteger(dati.bytes)) return null;
      return { allegatoId: id, nome: dati.nome, bytes: dati.bytes, creato: Number(dati.creato) || 0, dispositivo: String(dati.dispositivo ?? DISPOSITIVO_DEL_PC),
        ...(typeof dati.sha256 === 'string' && /^[0-9a-f]{64}$/u.test(dati.sha256) ? { sha256: dati.sha256 } : {}),
        legami: Array.isArray(dati.legami) ? dati.legami.filter((s) => typeof s === 'string') : [], ...(dati.scartata === true ? { scartata: true } : {}),
        ...(dati.figlie && typeof dati.figlie === 'object' ? { figlie: Object.fromEntries(Object.entries(dati.figlie).filter(([, l]) => Array.isArray(l) && l.every(eIdAllegato))) } : {}),
        percorso: join(radice, id, 'allegati', dati.nome) };
    } catch { return null; }
  };
  const leggiVoce = async (id) => {
    try { return voceDalTesto(id, await readFile(join(radice, id, VOCE), 'utf8')); } catch { return null; }
  };
  /* La voce com'è sul disco adesso; se sul disco non c'è, non c'è nemmeno qui. */
  const rileggi = async (id) => {
    if (daRiscrivere.has(id) && voci.has(id)) return voci.get(id); // il disco è indietro di un legame che ancora non si è potuto scrivere
    const voce = await leggiVoce(id);
    if (voce) { const vista = voci.get(id)?.vistaAlle; voci.set(id, vista ? { ...voce, vistaAlle: vista } : voce); } else voci.delete(id);
    return voci.get(id) ?? null;
  };
  /* Nomi nuovi sul disco, nomi spariti: un altro processo può aver aggiunto o tolto (BD5) */
  const allineaElenco = async () => {
    const primaDellaLettura = numeroApertura;
    const presenti = new Set((await readdir(radice)).filter(eIdAllegato));
    for (const id of voci.keys()) if (!presenti.has(id)) voci.delete(id);
    const apertiSulDisco = new Map();
    const adesso = clock();
    for (const id of presenti) {
      if (voci.has(id)) continue;
      const voce = await leggiVoce(id);
      if (voce) { voci.set(id, voce); continue; }
      /* R1, R3: un caricamento aperto sul disco conta, finché non scade (la stessa età della pulizia) */
      const dati = await leggiCaricamento(id);
      if (dati && (occupati.has(id) || adesso - (await ultimaAttivita(join(radice, id))) <= ETA_MASSIMA_ORFANA_MS)) apertiSulDisco.set(id, { byte: dati.bytes, dispositivo: dati.dispositivo, n: 0 });
    }
    for (const [id, a] of [...aperti]) if (!apertiSulDisco.has(id) && a.n <= primaDellaLettura) aperti.delete(id);
    for (const [id, a] of apertiSulDisco) if (!aperti.has(id)) aperti.set(id, a);
    return presenti;
  };
  const leggiCaricamento = async (id) => {
    try {
      const dati = JSON.parse(await readFile(join(radice, id, CARICAMENTO), 'utf8'));
      if (!eNomeDiFile(dati?.nome) || !Number.isSafeInteger(dati?.bytes)) return null;
      return { nome: dati.nome, bytes: dati.bytes, dispositivo: String(dati.dispositivo ?? DISPOSITIVO_DEL_PC) };
    } catch { return null; }
  };
  const pronta = () => {
    /* BD10: una partenza fallita (la cartella non si crea) non resta per sempre: si riprova alla prossima */
    caricamento ??= (async () => {
      if (!disponibile) return;
      await mkdir(cartella, { recursive: true });
      radice = await realpath(cartella); // il nucleo confronta col percorso vero: una giunzione più su non deve spegnere gli allegati
      await allineaElenco();
    })().catch((motivo) => { caricamento = null; throw motivo; });
    return caricamento;
  };
  /* BD6: prima la cartella, poi il ricordo: se `rm` fallisce la voce resta, e la pulizia ci riprova */
  const togli = async (id) => {
    await rm(join(radice, id), { recursive: true, force: true });
    voci.delete(id);
  };
  /* Un caricamento aperto se ne va: la cartella, poi la prenotazione (R1) */
  const togliCaricamento = async (id) => {
    await rm(join(radice, id), { recursive: true, force: true });
    aperti.delete(id);
  };
  const riscriviIRimasti = async () => {
    for (const id of [...daRiscrivere]) {
      const voce = voci.get(id);
      if (!voce) { daRiscrivere.delete(id); continue; }
      await scriviVoce(voce).catch(() => {});
    }
  };
  const mettiLegame = async (voce, sessionId) => {
    if (voce.legami.includes(sessionId)) return;
    voce.legami.push(sessionId);
    daRiscrivere.add(voce.allegatoId);
    await scriviVoce(voce).catch(() => {}); // BD4: il legame resta in memoria e nel giornale; `voce.json` si riscrive dopo
  };
  const lasciaLegame = async (voce, tolti) => {
    voce.legami = voce.legami.filter((s) => !tolti.includes(s));
    if (voce.legami.length === 0) voce.scartata = true;
    await scriviVoce(voce);
    if (voce.legami.length === 0) await togli(voce.allegatoId);
  };

  /*
   * Giro 2 (revisore del caricamento, R2 e R2b): ogni attesa (la cartella, l elenco, lo spazio libero del disco) viene PRIMA; il confronto coi tetti
   * e la prenotazione stanno nello stesso giro sincrono, senza un `await` in mezzo: due aperture insieme non passano il tetto in coppia.
   * Ritorna la funzione che toglie la prenotazione in volo.
   */
  const misuraEPrenota = async ({ byte = 0, dispositivo = DISPOSITIVO_DEL_PC, prenotare = true }) => {
    await pronta();
    await allineaElenco();
    const minimi = Number(tetti.byteLiberiMinimi) || 0;
    const liberi = minimi > 0 ? await spazioLiberoFn(radice) : Number.POSITIVE_INFINITY;
    /* — da qui fino alla prenotazione nessun await — */
    const peso = Math.max(0, Number(byte) || 0);
    const delDispositivo = usati(dispositivo);
    const suoi = prenotati(dispositivo);
    const tutti = usati();
    const tuttiPrenotati = prenotati();
    if (tutti.byte + tuttiPrenotati.byte + peso > tetti.byteTotali || tutti.file + tuttiPrenotati.file + 1 > tetti.file
      || delDispositivo.byte + suoi.byte + peso > tetti.bytePerDispositivo
      || delDispositivo.file + suoi.file + 1 > (tetti.filePerDispositivo ?? Number.POSITIVE_INFINITY)) {
      throw errore('ATTACHMENTS_FULL', 'attachments-full', 'The space for attached files is full. Delete a chat that has attachments and try again.', 507);
    }
    /* Riga 8: sul disco restano sempre almeno 5 GB liberi, misurati PRIMA di aprire il caricamento */
    if (minimi > 0 && liberi - tuttiPrenotati.byte - peso < minimi) {
      throw errore('ATTACHMENTS_FULL', 'attachments-disk-low', 'The disk is almost full: TALOS keeps at least 5 GB free, so the file was not saved. Free some space and try again.', 507);
    }
    if (!prenotare) return () => {};
    prenotaInVolo(peso, dispositivo, 1);
    let tolta = false;
    return () => { if (!tolta) { tolta = true; prenotaInVolo(peso, dispositivo, -1); } };
  };

  const archivio = {
    disponibile,
    async pronto() { await pronta(); return archivio; },
    uso() { const { byte, file } = usati(); return { file, byte }; },
    /** Solo per il server e per il nucleo: non esce mai verso il modello o un dispositivo. Sincrona: il nucleo la legge durante una lettura. */
    percorsoDi(allegatoId) {
      const inMemoria = voci.get(allegatoId);
      if (inMemoria) return inMemoria.percorso;
      if (!radice || !eIdAllegato(allegatoId)) return null;
      try {
        const voce = voceDalTesto(allegatoId, readFileSync(join(radice, allegatoId, VOCE), 'utf8'));
        if (voce) voci.set(allegatoId, voce); // arrivato da un altro processo dopo la partenza (BD5)
        return voce?.percorso ?? null;
      } catch { return null; }
    },
    voceDi(allegatoId) {
      const v = voci.get(allegatoId);
      return v ? { allegatoId, nome: v.nome, bytes: v.bytes, riferimento: riferimentoAllegato(allegatoId, v.nome) } : null;
    },
    legamiDi(allegatoId) { return [...(voci.get(allegatoId)?.legami ?? [])]; },
    /*
     * Giro 3 (giudice v3321): la scelta della madre per una figlia delegata, durevole in `voce.json` di ogni allegato scelto (l elenco ORDINATO
     * intero: serve ai nomi numerati della vista). Torna dopo un riavvio senza caricare la figlia; mai alla cieca: vale solo se ogni voce che nomina
     * la figlia dà lo stesso elenco e vi compare, e ogni allegato dell elenco ancora in archivio la nomina. Se ne va con la figlia (`sciogli`).
     */
    async affida(figliaId, ids) {
      await pronta();
      for (const id of ids) {
        const voce = await rileggi(id);
        if (!voce || voce.figlie?.[figliaId]?.join('/') === ids.join('/')) continue;
        voce.figlie = { ...voce.figlie, [figliaId]: [...ids] };
        daRiscrivere.add(id);
        await scriviVoce(voce).catch(() => {}); // BD4: come il legame, si riscrive dopo
      }
    },
    figlieDi(allegatoId) { return Object.keys(voci.get(allegatoId)?.figlie ?? {}); },
    sceltaDellaMadre(figliaId) {
      const liste = [...voci.values()].filter((v) => Array.isArray(v.figlie?.[figliaId])).map((v) => [v.allegatoId, v.figlie[figliaId]]);
      if (liste.length === 0) return null;
      const [, lista] = liste[0];
      if (!liste.every(([id, l]) => l.includes(id) && l.join('/') === lista.join('/'))) return null;
      return lista.every((id) => !voci.has(id) || Array.isArray(voci.get(id).figlie?.[figliaId])) ? [...lista] : null;
    },

    /** I tetti, prima di scrivere e prima che il telefono mandi il file (BD14). Lancia `ATTACHMENTS_FULL`. */
    async controllaSpazio({ byte = 0, dispositivo = DISPOSITIVO_DEL_PC } = {}) {
      await misuraEPrenota({ byte, dispositivo, prenotare: false });
    },

    async salva({ nome, source, previsti = 0, dispositivo = DISPOSITIVO_DEL_PC }) {
      const drena = async () => { for await (const _ of source) { /* il corpo della richiesta si legge comunque, poi si risponde */ } };
      const nonDisponibile = () => errore('ATTACHMENTS_UNAVAILABLE', 'attachments-no-data-folder', 'The TALOS data folder is not available, so the file was not saved.', 503);
      if (!disponibile) { await drena(); throw nonDisponibile(); }
      try { await pronta(); } catch { await drena(); throw nonDisponibile(); }
      let rilascia;
      try { rilascia = await misuraEPrenota({ byte: previsti, dispositivo }); } catch (motivo) { await drena(); throw motivo; }
      const allegatoId = casuale(12);
      const dove = join(radice, allegatoId);
      try {
        await mkdir(dove);
        const ricevuta = await salva({ rootDir: dove, name: nome, source, tetto: bytePerFile });
        const percorsoVero = join(dove, 'allegati', ricevuta.nome);
        /* Condizione a del giudice: l impronta nasce col file, e ogni ricostruzione della vista la confronta */
        const sha256 = typeof ricevuta.sha256 === 'string' && /^[0-9a-f]{64}$/u.test(ricevuta.sha256) ? ricevuta.sha256 : await impronta(percorsoVero);
        const voce = { allegatoId, nome: ricevuta.nome, bytes: ricevuta.bytes, sha256, creato: clock(), dispositivo, legami: [], percorso: percorsoVero };
        await scriviVoce(voce);
        voci.set(allegatoId, voce);
        return { tipo: 'file', nome: voce.nome, bytes: voce.bytes, allegatoId, percorso: riferimentoAllegato(allegatoId, voce.nome) };
      } catch (motivo) {
        await rm(dove, { recursive: true, force: true }).catch(() => {});
        throw motivo;
      } finally {
        rilascia();
      }
    },

    /*
     * Riga 8 del registro (scelta A dell owner, 05/12/2026): il caricamento a pezzi da 8 MiB con ripresa, sul PC e dal telefono remoto.
     *   `apri` controlla nome, tetto per file e spazio PRIMA di ricevere un byte; i pezzi arrivano in ordine in `<id>/parziale`
     *   (`riceviPezzo`); `statoCaricamento` dà l offset vero per riprendere dopo uno stacco; all ultimo byte il file si pubblica in
     *   `<id>/allegati/<nome>` con la sua impronta, come un caricamento in un colpo. Un caricamento abbandonato è una cartella senza
     *   `voce.json`: la pulizia delle 24 ore di sempre la toglie (`pulisci`).
     * Concorrenti: Lobe a pezzi da 32 MiB oltre 64 MiB (`src/services/upload.ts:15-17`), OpenAI Uploads a parti, Hermes un POST solo.
     */
    async apri({ nome, bytes, dispositivo = DISPOSITIVO_DEL_PC }) {
      if (!disponibile) throw errore('ATTACHMENTS_UNAVAILABLE', 'attachments-no-data-folder', 'The TALOS data folder is not available, so the file was not saved.', 503);
      const pulito = checkedName(nome);
      const peso = Number(bytes);
      if (!Number.isSafeInteger(peso) || peso < 0) throw errore('QUERY_INVALID', 'upload-length-invalid', 'The file size is missing or not valid.', 400);
      if (peso > bytePerFile) throw errore('PAYLOAD_LIMIT', 'file-too-large', `The file is too large: at most ${Math.round(bytePerFile / 1024 ** 2)} MiB per file.`, 413);
      const rilascia = await misuraEPrenota({ byte: peso, dispositivo });
      const allegatoId = casuale(12);
      const dove = join(radice, allegatoId);
      try {
        await mkdir(dove);
        await scriviFn(join(dove, CARICAMENTO), `${JSON.stringify({ nome: pulito, bytes: peso, dispositivo, creato: clock() })}\n`);
        /* dalla prenotazione in volo a quella del caricamento aperto, nello stesso giro sincrono */
        numeroApertura += 1;
        aperti.set(allegatoId, { byte: peso, dispositivo, n: numeroApertura });
      } catch (motivo) {
        await rm(dove, { recursive: true, force: true }).catch(() => {});
        throw motivo;
      } finally { rilascia(); }
      return { caricamentoId: allegatoId, offset: 0, bytes: peso, pezzo: TETTI_ALLEGATI_CONDIVISI.bytePerPezzo };
    },
    /**
     * `{ nome, bytes, offset }` o `null` se il caricamento non c è (mai aperto, annullato o pulito). Giro 2 (R7): un caricamento FINITO e non ancora
     * legato a una chat dà `{ finito: true, offset: bytes }`: la risposta all ultimo pezzo può essersi persa, e la schermata rimanda quel pezzo
     * per riavere la ricevuta (`riceviPezzo`), invece di dire errore per un file che c è.
     */
    async statoCaricamento(allegatoId) {
      if (!disponibile || !eIdAllegato(allegatoId)) return null;
      await pronta();
      const dove = join(radice, allegatoId);
      const dati = await leggiCaricamento(allegatoId);
      if (!dati) {
        const voce = await rileggi(allegatoId);
        return voce && voce.legami.length === 0 && !voce.scartata ? { nome: voce.nome, bytes: voce.bytes, offset: voce.bytes, dispositivo: voce.dispositivo, finito: true } : null;
      }
      let offset = 0;
      try { offset = (await stat(join(dove, PARZIALE))).size; } catch { /* nessun byte ancora */ }
      return { ...dati, offset };
    },
    /**
     * Un pezzo: `inizio`-`fine` compresi su `totale` (Content-Range). Fuori ordine, oltre il pezzo da 8 MiB, oltre il totale dichiarato o con
     * un totale diverso: rifiutato, il corpo si legge comunque. Ritorna `{ offset }` o, all ultimo byte, la ricevuta del file.
     */
    async riceviPezzo(allegatoId, { inizio, fine, totale, source }) {
      const drena = async () => { for await (const _ of source) { /* il corpo della richiesta si legge comunque, poi si risponde */ } };
      const stato = await archivio.statoCaricamento(allegatoId);
      if (!stato) { await drena(); throw errore('NOT_FOUND', 'upload-unknown', 'This upload is no longer open. Attach the file again.', 404); }
      /* R7: l ultimo pezzo rimandato dopo una risposta persa ridà la stessa ricevuta, senza scrivere niente */
      if (stato.finito) {
        await drena();
        if (totale !== stato.bytes || fine !== totale - 1) throw Object.assign(errore('UPLOAD_OFFSET_MISMATCH', 'upload-offset-mismatch', 'The file is already complete.', 409), { offset: stato.offset });
        return { tipo: 'file', nome: stato.nome, bytes: stato.bytes, allegatoId, percorso: riferimentoAllegato(allegatoId, stato.nome) };
      }
      if (occupati.has(allegatoId)) { await drena(); throw errore('UPLOAD_OFFSET_MISMATCH', 'upload-busy', 'Another piece of this file is arriving now.', 409); }
      if (totale !== stato.bytes) { await drena(); throw errore('QUERY_INVALID', 'content-range-total', 'The total size in Content-Range does not match the open upload.', 400); }
      if (inizio !== stato.offset) { await drena(); throw Object.assign(errore('UPLOAD_OFFSET_MISMATCH', 'upload-offset-mismatch', `The piece starts at ${inizio}, the file has ${stato.offset} bytes: send from ${stato.offset}.`, 409), { offset: stato.offset }); }
      const lunghezza = fine - inizio + 1;
      if (!Number.isSafeInteger(lunghezza) || lunghezza <= 0 || lunghezza > TETTI_ALLEGATI_CONDIVISI.bytePerPezzo || fine >= totale) {
        await drena(); throw errore('QUERY_INVALID', 'content-range-invalid', 'Content-Range is not valid: one piece of at most 8 MiB inside the declared size.', 400);
      }
      occupati.add(allegatoId);
      const dove = join(radice, allegatoId);
      const annullatoNelFrattempo = async () => {
        if (!daAnnullare.has(allegatoId)) return;
        await togliCaricamento(allegatoId);
        throw errore('NOT_FOUND', 'upload-cancelled', 'This upload was cancelled.', 404);
      };
      try {
        const offset = await accoda({ rootDir: dove, offset: inizio, massimo: lunghezza, source });
        await annullatoNelFrattempo();
        if (offset < totale) return { offset, bytes: totale };
        const finale = join(dove, 'allegati', stato.nome);
        await mkdir(join(dove, 'allegati'), { recursive: true });
        await rename(join(dove, PARZIALE), finale);
        const voce = { allegatoId, nome: stato.nome, bytes: totale, sha256: await impronta(finale), creato: clock(), dispositivo: stato.dispositivo, legami: [], percorso: finale };
        await annullatoNelFrattempo();
        await scriviVoce(voce);
        voci.set(allegatoId, voce);
        aperti.delete(allegatoId); // ora conta come file dell archivio
        await rm(join(dove, CARICAMENTO), { force: true });
        return { tipo: 'file', nome: voce.nome, bytes: voce.bytes, allegatoId, percorso: riferimentoAllegato(allegatoId, voce.nome) };
      } catch (motivo) {
        if (daAnnullare.has(allegatoId)) await togliCaricamento(allegatoId).catch(() => {});
        throw motivo;
      } finally { occupati.delete(allegatoId); daAnnullare.delete(allegatoId); }
    },
    /** Annulla dalla persona («⋯» del chip): la cartella se ne va subito, non fra 24 ore. Un allegato già finito non si tocca da qui. */
    async annulla(allegatoId) {
      if (!disponibile || !eIdAllegato(allegatoId)) return false;
      await pronta();
      if (voci.has(allegatoId) || !(await leggiCaricamento(allegatoId))) return false;
      /* R5: un pezzo sta scrivendo: l annullo lo segna, e il pezzo, finito di scrivere, toglie la cartella invece di pubblicare */
      if (occupati.has(allegatoId)) { daAnnullare.add(allegatoId); return true; }
      await togliCaricamento(allegatoId);
      return true;
    },
    /** Per la vista: gli allegati di questi id, nell ordine dato, col percorso vero e l impronta (solo server). */
    perLaVista(ids) {
      return ids.map((id) => { archivio.percorsoDi(id); const v = voci.get(id); return v ? { allegatoId: id, nome: v.nome, bytes: v.bytes, percorso: v.percorso, ...(v.sha256 ? { sha256: v.sha256 } : {}) } : null; }).filter(Boolean);
    },
    /** Un allegato di prima della 0.2.7 non aveva impronta: la prende alla prima vista (fiducia al primo uso, poi controllata sempre). */
    async registraImpronta(allegatoId, sha256) {
      const voce = await rileggi(allegatoId);
      if (!voce || voce.sha256 || !/^[0-9a-f]{64}$/u.test(String(sha256))) return;
      voce.sha256 = sha256;
      await scriviVoce(voce).catch(() => {});
    },
    /** Impostazioni › Dati e l attrezzo `allegati_spazio`: quanto usa l archivio, il tetto, il disco, e chat per chat (le più pesanti prima). */
    async usoDettagliato() {
      if (!disponibile) return { disponibile: false, byte: 0, file: 0, tetto: tetti.byteTotali, liberiSulDisco: null, liberiMinimi: tetti.byteLiberiMinimi ?? 0, perChat: [], senzaChat: { byte: 0, file: 0 } };
      await pronta();
      await allineaElenco();
      const perChat = new Map();
      const senzaChat = { byte: 0, file: 0 };
      for (const v of voci.values()) {
        if (v.legami.length === 0) { senzaChat.byte += v.bytes; senzaChat.file += 1; continue; }
        for (const s of v.legami) { const c = perChat.get(s) ?? { sessionId: s, byte: 0, file: 0 }; c.byte += v.bytes; c.file += 1; perChat.set(s, c); }
      }
      const { byte, file } = usati();
      const liberi = await spazioLiberoFn(radice);
      return { disponibile: true, byte, file, tetto: tetti.byteTotali, liberiSulDisco: Number.isFinite(liberi) ? liberi : null, liberiMinimi: tetti.byteLiberiMinimi ?? 0,
        perChat: [...perChat.values()].sort((a, b) => b.byte - a.byte), senzaChat };
    },

    /** `null` se tutti gli id si possono legare a questa conversazione; altrimenti il motivo. `sessionId` nullo: la chat sta per nascere. */
    async controlla(sessionId, ids) {
      await pronta();
      for (const id of ids) {
        const voce = await rileggi(id);
        if (!voce || voce.scartata) return { code: 'ATTACHMENT_NOT_AVAILABLE', reason: 'attachment-unknown', message: 'This attached file is no longer available. Attach it again.' };
        if (voce.legami.length > 0 && !voce.legami.includes(sessionId)) return { code: 'ATTACHMENT_NOT_AVAILABLE', reason: 'attachment-of-another-chat', message: 'This attached file belongs to another chat. Attach it again.' };
        voce.vistaAlle = clock(); // BD19: fra il controllo e il legame la pulizia non la tocca
      }
      return null;
    },
    /* BD4: non rifiuta mai per una scrittura: il messaggio è già partito, e un errore qui lo farebbe mandare due volte */
    async lega(sessionId, ids) {
      await pronta();
      for (const id of ids) {
        const voce = await rileggi(id);
        if (voce) await mettiLegame(voce, sessionId);
      }
    },
    /** Una fork eredita gli allegati del padre: il file resta finché una delle due lo usa. */
    async eredita(sessionIdPadre, sessionIdFork) {
      await pronta();
      await allineaElenco();
      for (const id of [...voci.keys()]) {
        const voce = await rileggi(id);
        if (voce?.legami.includes(sessionIdPadre)) await mettiLegame(voce, sessionIdFork);
      }
    },
    /** I file si cancellano con la chat (forma, punto 7); il file resta se un'altra chat della stessa storia lo usa. */
    async sciogli(sessionId) {
      await pronta();
      if (!radice) return;
      await allineaElenco();
      for (const id of [...voci.keys()]) {
        const voce = await rileggi(id);
        if (Array.isArray(voce?.figlie?.[sessionId])) { const { [sessionId]: _via, ...resto } = voce.figlie; voce.figlie = resto; await scriviVoce(voce); }
        if (voce?.legami.includes(sessionId)) await lasciaLegame(voce, [sessionId]);
      }
    },
    /**
     * BD6: i legami verso chat che non ci sono più (un `sciogli` mai arrivato) tengono il file per sempre, e il tetto non si libera. All'avvio, con
     * `esiste` che guarda le sessioni vere. ⛔ Una voce appena nata si lascia stare: la sua chat può star nascendo in un altro processo.
     */
    async sciogliAssenti(esiste) {
      await pronta();
      if (!radice) return;
      const adesso = clock();
      for (const id of [...voci.keys()]) {
        const voce = await rileggi(id);
        if (!voce || voce.legami.length === 0 || adesso - voce.creato < ETA_MINIMA_PER_SCIOGLIERE_MS) continue;
        const assenti = [];
        for (const sessionId of voce.legami) if (!(await esiste(sessionId))) assenti.push(sessionId);
        if (assenti.length > 0) await lasciaLegame(voce, assenti);
      }
    },
    /** Ciò che non è mai stato legato: bozze tolte o mai inviate (ritocco del Mobile); le cartelle orfane di un caricamento interrotto (BD6). */
    async pulisci() {
      await pronta();
      if (!radice) return;
      await riscriviIRimasti();
      const adesso = clock();
      const presenti = await allineaElenco();
      for (const id of [...voci.keys()]) {
        const inMemoria = voci.get(id);
        const dallUltimaVista = adesso - Math.max(inMemoria.creato, inMemoria.vistaAlle ?? 0);
        if (inMemoria.legami.length > 0 && !inMemoria.scartata) continue;
        if (!inMemoria.scartata && dallUltimaVista <= ETA_MASSIMA_SENZA_LEGAME_MS) continue;
        const voce = await rileggi(id); // BD5: un altro processo può averla legata
        if (voce && voce.legami.length === 0) await togli(id).catch(() => {});
      }
      for (const id of presenti) {
        /* R4: mai un caricamento che sta ricevendo un pezzo; l età è quella dell ultimo byte arrivato (il parziale), non della cartella */
        if (voci.has(id) || occupati.has(id)) continue;
        try {
          if (adesso - (await ultimaAttivita(join(radice, id))) > ETA_MASSIMA_ORFANA_MS && !occupati.has(id)) await togliCaricamento(id); // R1: anche la prenotazione
        } catch { /* la riprova il prossimo giro */ }
      }
    },
  };
  return archivio;
}

/** La dimensione dichiarata dalla richiesta. Se non c'è (un invio a pezzi) vale il massimo: il tetto scatta prima di scrivere (BD12). */
export function byteDichiarati(valore) {
  const n = Number(valore);
  return valore !== undefined && valore !== null && valore !== '' && Number.isSafeInteger(n) && n >= 0 ? n : MAX_CHAT_FILE_BYTES;
}
