/*
 * Che cosa ogni ospite passa all'archivio degli allegati. Il nucleo resta uno, ogni ospite salva a modo suo (forma COD-248 del Mobile, 03/11/2026).
 * `TALOS_LOCALE_OSPITE_DIR` è lo stesso segno del telefono di `aiuto-del-server.mjs`. Il PC non passa niente: `saveChatFile` e i tetti di sempre.
 *
 * ⛔ I tetti del telefono sono provvisori: vanno misurati, poi decide l'owner (forma degli allegati, punto 7).
 */
import { accodaSenzaAiutante, salvaAllegatoSenzaAiutante } from './allegato-senza-aiutante.mjs';

export const TETTI_ALLEGATI_TELEFONO = Object.freeze({
  byteTotali: 512 * 1024 ** 2, file: 500, bytePerDispositivo: 512 * 1024 ** 2, filePerDispositivo: 500,
  /* riga 8 (PC 0.2.7): il PC passa a 256 MiB per file, il telefono resta a 100 MiB (tetti del telefono invariati, decide il Mobile) */
  bytePerFile: 100 * 1024 ** 2,
});

export function allegatiDellOspite(env) {
  const telefono = typeof env?.TALOS_LOCALE_OSPITE_DIR === 'string' && env.TALOS_LOCALE_OSPITE_DIR.trim() !== '';
  return telefono ? { salva: salvaAllegatoSenzaAiutante, accoda: accodaSenzaAiutante, tetti: TETTI_ALLEGATI_TELEFONO } : {};
}
