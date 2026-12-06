/*
 * The llama.cpp version TALOS pins, in one place (01/11/2026, form agreed with Desktop, Mobile, CLI and Performance). Read by the package
 * (`desktop/scripts/prepara-pacchetto.mjs`), the context engine (`context-embedding-runtime.mjs`) and the running server
 * (`versione-del-motore.mjs`). Same idea as Ollama's single `LLAMA_CPP_VERSION` file (`llama/server/CMakeLists.txt:115`).
 * ⛔ Data only, no imports: `harness-ui/src` is copied into the phone package (`copia-r4.mjs:28`). The phone's own pin is its submodule.
 * 29/11/2026 (owner 26/11 09:46, row 12; rule 239): v1.0.0 = build b12359, published 13/11, the newest stable at least 7 days old
 *   (owner 01/11). v1.1.0 (b12774, 26/11) matures on 03/12: `scripts/controlla-versione-motore.mjs` will name it then.
 */
export const MOTORE_FISSATO = Object.freeze({ versione: '1.0.0', build: 12359, commit: 'b1b770d90d94cad9e9ea5b993bdbc383a522fb28' });
