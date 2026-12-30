/* GENERATED from harness-ui/src/computer-use/volo-del-cursore.mjs by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:33b815057ae71b7f5db8d1525bedaf9c80e2dabd75609075bc2d6494af641c93 */
/*
 * La durata del volo del cursore ambra di TALOS prima di un'azione nello spazio: UN solo punto per il ciclo del computer use
 * (`ciclo.mjs`, `durataDelVolo`) e per il segno sullo schermo (`frontend/src/components/computer-use/segno.js`, che legge la
 * copia generata in `frontend/src/condivisi/` da `scripts/genera-copie-segnalazione.mjs`).
 *
 * Owner 19/12: volo corto, circa 150 ms, con o senza un punto di partenza noto (prima: da 250 a 850 ms, decisione 252 del 05/11).
 * Il banco CU-V0 misurava circa 880 ms fra annuncio e clic, contro 20-420 di Freefall. Il moto ridotto resta com'è: volo 0.
 * L'anello del clic parte nella stessa proporzione del bozzetto approvato: 420 su 850.
 */
export const DURATA_VOLO_MS = 150;
export const PROPORZIONE_ANELLO = 420 / 850;
