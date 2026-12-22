/*
 * TALOS Cyber B5, cablaggio (16/12/2026): la Console Kali del server VERO.
 * Prima `createHttpApp` sapeva creare il servizio Kali (`kaliConfig`), ma `server.mjs` non gli passava niente: nel prodotto le rotte
 * `/api/v1/cyber/kali/*` non avevano né il servizio né l'interruttore. Qui i pezzi che il server ha già:
 *   - la CARTELLA DATI di TALOS (`TALOS_DESKTOP_DATA_DIR`, la stessa di note, modelli e impostazioni): registro e ambiti in `.cyber/`;
 *   - la COPPIA DELLE RICEVUTE (`config.firmaRicevute`, da `TALOS_HARNESS_RECEIPT_KEY_ID` e `..._PRIVATE_KEY_B64`, vedi
 *     `harness-receipt-keypair.mjs`): la pubblica si ricava dalla privata. Giro 2: nessun lanciatore la imposta, quindi senza la
 *     coppia nell'ambiente il server la carica o la crea DA SOLO in `<dati>/.cyber/chiavi-ricevute.env`, con lo STESSO formato e la
 *     stessa validazione di `harness-receipt-keypair.mjs` (file 0600, cartella 0700; su Windows vale la protezione del profilo),
 *     solo alla prima domanda con le funzioni accese, e mai stampata (le proprietà del portachiavi non sono enumerabili).
 *   - l'INTERRUTTORE delle funzioni cyber: il file `.cyber-impostazione.json` nella cartella dati, `{"acceso": true}` e nient'altro.
 *     Spento di serie: file assente, illeggibile o con un valore diverso da `true` ⇒ spento. Giro 2: spento anche se il file è un
 *     collegamento (fisico, simbolico) o se `.cyber` è un collegamento o una giunzione (`motivo: 'collegamento'`), o se supera 4 KB
 *     (`motivo: 'troppo-grande'`). Si rilegge solo quando cambia (lstat: data, dimensione, nodo), così spegnere ha effetto subito.
 *     La riga in Impostazioni › Sicurezza e privacy lo scrive con `impostazioneCyber` (rotta `/api/v1/cyber/settings`).
 * Il nucleo è uno: `server.mjs` è lo stesso file per PC e telefono. Sul telefono (non Windows) la casa Kali risponde «niente WSL».
 */
import { createPublicKey, randomUUID } from 'node:crypto';
import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chiaviRicevuteDelServerSync } from './harness-receipt-keypair.mjs';

export const FILE_INTERRUTTORE_CYBER = '.cyber-impostazione.json';
export const CARTELLA_CYBER = '.cyber';
export const FILE_CHIAVI_KALI = 'chiavi-ricevute.env';
export const TETTO_INTERRUTTORE = 4 * 1024;

/** Un collegamento sul percorso `.cyber` (o sulle sue cartelle `kali`, `ambiti`)? Una cartella che non c'è ancora va bene. */
export function cartellaCyberCollegata(cartellaCyber) {
  for (const p of [cartellaCyber, join(cartellaCyber, 'kali'), join(cartellaCyber, 'ambiti')]) {
    let s;
    try { s = lstatSync(p); } catch (e) { if (e?.code === 'ENOENT') continue; return true; }
    if (s.isSymbolicLink() || !s.isDirectory()) return true;
  }
  return false;
}

function leggiInterruttore(file, cartellaCyber, cache) {
  if (typeof file !== 'string' || !file) return { acceso: false, motivo: null };
  if (cartellaCyberCollegata(cartellaCyber)) return { acceso: false, motivo: 'collegamento' };
  let s;
  try { s = lstatSync(file, { bigint: true }); } catch { cache.firma = null; return { acceso: false, motivo: null }; }
  if (s.isSymbolicLink() || s.nlink > 1n) return { acceso: false, motivo: 'collegamento' };
  if (!s.isFile()) return { acceso: false, motivo: null };
  if (s.size > BigInt(TETTO_INTERRUTTORE)) return { acceso: false, motivo: 'troppo-grande' };
  const firma = `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
  if (cache.firma === firma) return cache.esito;
  let fd;
  let esito = { acceso: false, motivo: null };
  try {
    fd = openSync(file, 'r');
    const f = fstatSync(fd, { bigint: true });
    if (f.ino !== s.ino || f.dev !== s.dev || f.nlink > 1n || !f.isFile()) esito = { acceso: false, motivo: 'collegamento' };
    else if (f.size > BigInt(TETTO_INTERRUTTORE)) esito = { acceso: false, motivo: 'troppo-grande' };
    else {
      const buf = Buffer.alloc(Number(f.size));
      let letti = 0;
      while (letti < buf.length) { const n = readSync(fd, buf, letti, buf.length - letti, letti); if (n <= 0) break; letti += n; }
      cache.letture += 1;
      const v = JSON.parse(buf.subarray(0, letti).toString('utf8'));
      esito = { acceso: Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && v.acceso === true, motivo: null };
    }
  } catch { esito = { acceso: false, motivo: null }; } finally { if (fd !== undefined) closeSync(fd); }
  cache.firma = firma; cache.esito = esito;
  return esito;
}

/**
 * L'interruttore delle funzioni cyber: vero SOLO con il file `{"acceso": true}` (una chiave, un booleano vero), non collegato, ≤ 4 KB,
 * e con `.cyber` non collegata. `cartellaCyber`: di serie `.cyber` accanto al file. La funzione ha `motivo()` (null, 'collegamento',
 * 'troppo-grande', dall'ultima lettura) e `letture` (quante volte il file è stato davvero letto).
 */
export function interruttoreCyber(file, { cartellaCyber = typeof file === 'string' && file ? join(dirname(file), CARTELLA_CYBER) : null } = {}) {
  const cache = { firma: null, esito: null, letture: 0 };
  let ultimo = { acceso: false, motivo: null };
  const f = () => { ultimo = leggiInterruttore(file, cartellaCyber, cache); return ultimo.acceso === true; };
  return Object.defineProperties(f, {
    motivo: { value: () => ultimo.motivo },
    leggi: { value: () => { f(); return ultimo.motivo ? { acceso: false, motivo: ultimo.motivo } : { acceso: ultimo.acceso === true }; } },
    letture: { get: () => cache.letture },
  });
}

/** La riga di Impostazioni › Sicurezza e privacy: legge e scrive l'interruttore (scrittura atomica, mai sopra un collegamento). */
export function impostazioneCyber(file, interruttore = interruttoreCyber(file)) {
  const cartellaCyber = join(dirname(file), CARTELLA_CYBER);
  return Object.freeze({
    leggi: () => interruttore.leggi(),
    scrivi({ acceso }) {
      if (typeof acceso !== 'boolean') throw Object.assign(new Error('Invalid body'), { code: 'QUERY_INVALID' });
      const prima = interruttore.leggi();
      if (prima.motivo === 'collegamento' || cartellaCyberCollegata(cartellaCyber)) {
        throw Object.assign(new Error('The cyber switch or the .cyber folder is a link'), { code: 'KALI_CYBER_COLLEGAMENTO' });
      }
      const temporaneo = `${file}.tmp-${process.pid}-${randomUUID()}`;
      try {
        writeFileSync(temporaneo, JSON.stringify({ acceso }), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
        renameSync(temporaneo, file);
      } catch (e) { rmSync(temporaneo, { force: true }); throw e; }
      return interruttore.leggi();
    },
  });
}

/** Le chiavi del registro Kali dalla coppia delle ricevute (`{ chiavePrivata: PEM, keyId }`), o null se la coppia non c'è. */
export function chiaviKaliDalleRicevute(firmaRicevute) {
  if (!firmaRicevute || typeof firmaRicevute.chiavePrivata !== 'string' || typeof firmaRicevute.keyId !== 'string' || !firmaRicevute.keyId) return null;
  const chiavePubblica = createPublicKey(firmaRicevute.chiavePrivata).export({ format: 'pem', type: 'spki' }).toString();
  return Object.freeze({ chiavePrivata: firmaRicevute.chiavePrivata, chiavePubblica, keyId: firmaRicevute.keyId });
}

/**
 * Il portachiavi del server: la coppia dell'ambiente se c'è; altrimenti quella di `<dati>/.cyber/chiavi-ricevute.env`, caricata o
 * creata alla prima lettura (mai prima: con le funzioni spente non nasce niente). Proprietà NON enumerabili: JSON e stampe non la
 * mostrano. Se `.cyber` è un collegamento o il file è rotto, le proprietà restano vuote (la Console dice «mancano le chiavi»).
 * Giro 3: un file che c'è ma è vuoto, a byte nulli, parziale o non valido NON si riscrive (`chiaviRicevuteDelServerSync`): `problema()`
 * dà il motivo (`chiavi-vuote`, `chiavi-parziali`, `chiavi-non-valide`, `chiavi-illeggibili`) e il registro risponde 503
 * `KALI_CHIAVI_ROTTE`. Un contenuto rotto si ricorda finché il file non cambia (data, dimensione, nodo); illeggibile o non protetto si riprova.
 */
export function chiaviKaliDelServer({ cartellaDati, firmaRicevute = null } = {}) {
  const dallAmbiente = chiaviKaliDalleRicevute(firmaRicevute);
  if (dallAmbiente) return dallAmbiente;
  const cartella = join(cartellaDati, CARTELLA_CYBER);
  const file = join(cartella, FILE_CHIAVI_KALI);
  let pronte = null;
  let rifiuto = null; // { firma, motivo }: l'ultimo file rotto visto
  const firmaDelFile = () => { try { const s = lstatSync(file, { bigint: true }); return `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}`; } catch { return null; } };
  const prendi = () => {
    if (pronte) return pronte;
    if (rifiuto && rifiuto.firma !== null && rifiuto.firma === firmaDelFile()) return null;
    rifiuto = null;
    try {
      if (cartellaCyberCollegata(cartella)) return null;
      mkdirSync(cartella, { recursive: true, mode: 0o700 });
      if (cartellaCyberCollegata(cartella)) return null;
      const { keypair } = chiaviRicevuteDelServerSync(file);
      pronte = chiaviKaliDalleRicevute({ keyId: keypair.keyId, chiavePrivata: Buffer.from(keypair.privateKeyBase64, 'base64').toString('utf8') });
    } catch (e) {
      pronte = null;
      const motivo = e?.code === 'KALI_CHIAVI_ROTTE' && typeof e.reason === 'string' ? e.reason : 'chiavi-illeggibili';
      /* Giro 4 (verifica-b5r3, C20): si ricorda solo un CONTENUTO rotto. Illeggibile (ACL, antivirus) o non protetto: si riprova alla
         domanda dopo, solo in lettura (un file che c'è non si riscrive mai, `chiaviRicevuteDelServerSync`). */
      rifiuto = { firma: motivo === 'chiavi-illeggibili' || motivo === 'chiavi-non-protette' ? null : firmaDelFile(), motivo };
    }
    return pronte;
  };
  const portachiavi = {};
  Object.defineProperty(portachiavi, 'problema', { enumerable: false, value: () => (prendi() ? null : rifiuto?.motivo ?? null) });
  for (const nome of ['chiavePrivata', 'chiavePubblica', 'keyId']) Object.defineProperty(portachiavi, nome, { enumerable: false, get: () => prendi()?.[nome] });
  return Object.freeze(portachiavi);
}

/** La `kaliConfig` di `createHttpApp`, dai pezzi del server. `casa`: la casa Kali (`creaCasaKali`), iniettabile nelle prove. */
export function kaliConfigDelServer({ cartellaDati, firmaRicevute = null, casa = null } = {}) {
  if (typeof cartellaDati !== 'string' || !cartellaDati) throw new Error('Kali: the TALOS data folder is required');
  const cartella = join(cartellaDati, CARTELLA_CYBER);
  return {
    percorsoRegistro: join(cartella, 'kali', 'registro.jsonl'),
    cartellaAmbiti: join(cartella, 'ambiti'),
    chiavi: chiaviKaliDelServer({ cartellaDati, firmaRicevute }),
    casa,
    /* Giro 4 (verifica avversaria R3, 16/12/2026): «Ferma tutto» spegne TALOS-Kali (comandi, shell della console, rete) e ferma
       l'installazione al passo dopo: `casa.ferma()`. Senza una casa che sa fermarsi, niente: la pagina lo dice dall'esito. */
    alFermaTutto: casa && typeof casa.ferma === 'function' ? () => casa.ferma() : null,
  };
}
