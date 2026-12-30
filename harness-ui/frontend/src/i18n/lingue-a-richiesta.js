/*
 * Languages on request (0.2.10, weight of `app.js`): what of the dictionaries `app.js` carries and what arrives later as a piece.
 *
 * `app.js` carries ENGLISH, the fallback of every stable key (`lingua.js`, `t()`), so it never shows a raw key. Italian is the
 * fixed-name piece `/lingua-it.js`, written by the build from the very same area files (`i18n/testi/*.js`, unchanged: the
 * language gate keeps reading Italian and English side by side), and loaded with an `import()` by address:
 *   · at start, BEFORE the monolith draws anything, when the saved preference or the browser says Italian
 *     (`preparaLinguaDiAvvio`, called by `main.js`);
 *   · on a live switch, where `applicaLingua` keeps the old language on screen until the piece is there, then switches in one go.
 * The same idea as goose (`ui/desktop/src/i18n/index.ts:104-113`: English lives in the code, every other catalogue is a dynamic
 * `import()` so it is code-split), Hermes (`apps/desktop/src/i18n/registry.ts:130`, `registerAppLocale` adds a language at run
 * time without switching to it; `context.tsx:191`, a saved choice wins over the machine) and the Vite guide («Dynamic Import»,
 * vitejs.dev/guide/features): what is not needed for the first paint is a separate chunk fetched on demand.
 *
 * ⛔ Italian that `app.js` keeps anyway: the text the code RECOGNISES whatever the language is. The template and the fragments are
 *   written in Italian, and `applicaLingua` rewrites a `data-t` only while it still says the template's phrase
 *   (`ancoraDelModello`), so every key named by a `data-t`/`data-t-attr` in the sources stays (collected by the build, see
 *   `chiaviDeiModelli` in `scripts/build.mjs`); plus the keys below, read as `TESTI.it[…]` by the code
 *   (`tests/unit/lingue-a-richiesta.test.mjs` fails when a new one is not covered).
 */
export const LINGUA_NEL_BUNDLE = 'en';

/** The pieces of the languages that are not in `app.js`, by address (the server serves them: `static-files.mjs`). */
export const PEZZI_DELLE_LINGUE = Object.freeze({ it: '/lingua-it.js' });

/** Italian kept in `app.js` because the code recognises it (`context-compactor.js`, `legacy/app.js`), by prefix and by key. */
export const ITALIANO_NEL_BUNDLE = Object.freeze({
  prefissi: Object.freeze(['chat.context.label.']),
  chiavi: Object.freeze([
    'chat.common.close', 'chat.common.model', 'chat.context.compactNow', // the template labels of the compactor
    'app.attachments.promptDescribeImage', 'app.attachments.promptHeader', 'app.attachments.promptFileLine', // what was sent to the model
    'app.sessions.none',
  ]),
});

/**
 * Areas whose texts travel with a piece of their own instead of `app.js` (both languages): Evolution's texts arrive with
 * `/evoluzione-pezzo.js`. The keys listed stay in `app.js` because code outside the piece uses them with Evolution off.
 */
export const AREE_NEI_PEZZI = Object.freeze({
  evoluzione: Object.freeze(['manage.title', 'session.today', 'used.yesterdayShort', 'session.turnsOne', 'session.turnsMany']),
});

/** Whether the Italian of `chiave` (`area.nome`) stays in `app.js`, given the keys named by the templates. */
export function italianoNelBundle(chiave, chiaviDeiModelli = new Set()) {
  return chiaviDeiModelli.has(chiave) || ITALIANO_NEL_BUNDLE.chiavi.includes(chiave) || ITALIANO_NEL_BUNDLE.prefissi.some((p) => chiave.startsWith(p));
}
