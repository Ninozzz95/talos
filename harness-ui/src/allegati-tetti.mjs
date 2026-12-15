/*
 * Riga 8 del registro dell owner (PC 0.2.7, scelta A del 05/12/2026, giudice v3215): i tetti degli allegati in UN posto solo.
 *   La schermata (`frontend/src/components/allegati.js`) e il server (`chat-file-upload.mjs`, `allegati-dati.mjs`, `allegato-senza-aiutante.mjs`)
 *   li importano da qui; l aiutante Go non può importarli e ripete il numero (`native/chat-file-upload/main.go`, `maxBytes`): la prova
 *   `tests/allegati-tetti-unici.test.mjs` legge il sorgente Go e lo confronta con questo file, così i tre posti non si separano mai.
 * Nessun import di Node: lo legge anche il browser.
 *
 * Concorrenti (05/12/2026): Codex 512 MiB per file (`codex-rs/codex-api/src/files.rs:20`), Hermes 16 MiB in un POST
 *   (`hermes_cli/web_routers/uploads.py:22-55`), Lobe a pezzi oltre 64 MiB (`src/services/upload.ts:15-17`).
 */
const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

export const TETTI_ALLEGATI_CONDIVISI = Object.freeze({
  /** Un file della chat, sul PC e dal telefono remoto verso il PC. */
  bytePerFile: 256 * MiB,
  /** Allegati in un messaggio: la schermata li conta, il server li rifiuta all invio. */
  perMessaggio: 10,
  /** Un pezzo del caricamento a riprese (PUT con Content-Range). */
  bytePerPezzo: 8 * MiB,
  /** L archivio intero nei dati di TALOS. */
  byteArchivio: 20 * GiB,
  /** Sul disco restano sempre almeno questi byte liberi, misurati prima di aprire un caricamento. */
  byteLiberiMinimi: 5 * GiB,
  /** Ciò che un dispositivo remoto può tenere nell archivio. */
  bytePerDispositivo: 4 * GiB,
  /** Immagini che vanno al modello visivo come immagine; oltre, o in un formato non visivo, entrano come file. */
  byteImmagineVisiva: 5 * MiB,
});

/** Megabyte con un decimale, per la riga al modello e per il chip. */
export const megabyte = (byte) => Math.round((Number(byte) || 0) / MiB * 10) / 10;
