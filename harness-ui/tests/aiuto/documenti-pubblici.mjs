// Public documents check: English only, no commit hashes or internal names, versions equal to the product versions, relative links that resolve.
// Pure helpers, no git and no network at test time: the source of truth for a version is the product itself
// (harness-ui/desktop/package.json, cli/package.json, and for the phone the newest "## mobile-vX.Y.Z" section of
// the root CHANGELOG.md, because the Android version comes from the release tag and is not stored in a file).

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export const DOCUMENTI_PUBBLICI = Object.freeze([
  'README.md',
  'README-MONOREPO.md',
  'PRIVACY.md',
  'CHANGELOG.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'NOTICE',
  'THIRD_PARTY_NOTICES.md',
  'harness-ui/README.md',
  'harness-ui/THIRD_PARTY_NOTICES.md',
  'harness-ui/desktop/README.md',
  'harness-ui/desktop/CHANGELOG.md',
  'cli/README.md',
  'cli/CHANGELOG.md',
  'mobile/README.md',
  'mobile/SECURITY.md',
  'mobile/CONTRIBUTING.md',
  'mobile/docs/upstream-provenance.md',
  'context-engine/README.md',
  'context-engine/THIRD_PARTY_NOTICES.md',
  '.github/pull_request_template.md',
  '.github/ISSUE_TEMPLATE/config.yml',
  '.github/ISSUE_TEMPLATE/desktop.yml',
  '.github/ISSUE_TEMPLATE/cli.yml',
  '.github/ISSUE_TEMPLATE/mobile.yml',
  '.github/ISSUE_TEMPLATE/bug.yml',
  '.github/ISSUE_TEMPLATE/idea.yml',
]);

// Folders whose documents are public: every file found there must be in the list above, so a new one is covered.
// Files of these folders that are not reader documents, each with its reason, are in NON_DOCUMENTI.
export const CARTELLE_PUBBLICHE = Object.freeze([
  { cartella: '.', filtro: /\.md$/i },
  { cartella: 'mobile', filtro: /\.md$/i },
  { cartella: 'context-engine', filtro: /\.md$/i },
  { cartella: '.github', filtro: /\.md$/i },
  { cartella: '.github/ISSUE_TEMPLATE', filtro: /\.ya?ml$/i },
]);

export const NON_DOCUMENTI = Object.freeze({
  'AGENTS.md': 'instructions for coding agents working in the repository, not a document for users',
  'CLAUDE.md': 'instructions for coding agents working in the repository, not a document for users',
  'README-AVVIO.md': 'readme of the one-click source archive, not published: the public repository is built from the inclusion list of scripts/prepara-monorepo-pubblico.ps1 ($script:inclusioni), which does not name it',
});

// The public export renames README-MONOREPO.md to README.md and .gitignore-pubblico to .gitignore
// (scripts/prepara-monorepo-pubblico.ps1:349), so on the public tree only README.md exists and it is the monorepo one; the
// listed README-MONOREPO.md is not expected there. A tree is the export only by all three marks (same rule as
// release-028.test.mjs), never by the missing file alone: a private tree keeps .gitignore-pubblico, so a lost
// README-MONOREPO.md stays red there, and README.md stays required in both trees.
export const RINOMINATI_NELL_EXPORT = Object.freeze(['README-MONOREPO.md']);
export const eEsportoPubblico = radice => !existsSync(join(radice, 'README-MONOREPO.md'))
  && !existsSync(join(radice, '.gitignore-pubblico')) && existsSync(join(radice, '.gitignore'));
export const documentiMancanti = radice => {
  const esporto = eEsportoPubblico(radice);
  return DOCUMENTI_PUBBLICI.filter(f => !(esporto && RINOMINATI_NELL_EXPORT.includes(f)) && !existsSync(join(radice, f)));
};

// A release publishes the PC first and the phone right after. The PC export leaves the phone documents (the root CHANGELOG.md
// and mobile/) as they already are in public; their new text comes with the phone, which also moves the pin `pc` below.
export const PIN_DEL_TELEFONO = 'mobile/nucleo-del-pc-uscito.json';
export const eDocumentoDelTelefono = f => f === 'CHANGELOG.md' || f.startsWith('mobile/');

/** True only on the public export, when the published phone still follows an older PC. Any doubt is false: check everything. */
export function telefonoSegueUnPcVecchio(radice) {
  if (!eEsportoPubblico(radice)) return false;
  const versione = (file, campo) => {
    const v = JSON.parse(readFileSync(join(radice, file), 'utf8'))[campo];
    return typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null;
  };
  try {
    const pin = versione(PIN_DEL_TELEFONO, 'pc');
    const pc = versione('harness-ui/desktop/package.json', 'version');
    if (!pin || !pc) return false;
    const i = pin.findIndex((n, k) => n !== pc[k]);
    return i !== -1 && pin[i] < pc[i];
  } catch { return false; }
}

/** True only on the public export with no package of the CLI installed: its CI installs harness-ui and context-engine, not cli. */
export const cliNonInstallataSullEsporto = radice => eEsportoPubblico(radice) && !existsSync(join(radice, 'cli', 'node_modules'));

/** The listed documents that exist, split into those to check now and those of a phone that is published next. */
export function documentiDaControllare(radice) {
  const presenti = DOCUMENTI_PUBBLICI.filter(f => existsSync(join(radice, f)));
  const attesa = telefonoSegueUnPcVecchio(radice);
  return {
    controllati: presenti.filter(f => !(attesa && eDocumentoDelTelefono(f))),
    saltati: presenti.filter(f => attesa && eDocumentoDelTelefono(f)),
  };
}

// DOC-08: the closed list of network destinations PRIVACY.md must name. Each entry is a destination the code reaches and the
// words that name it in the text (any one is enough). A new destination in the code is added here first, then to PRIVACY.md.
export const DESTINAZIONI_PRIVACY = Object.freeze([
  { meta: 'models.dev catalogue (desktop and CLI)', parole: ['models.dev'] },
  { meta: 'GitHub API for updates (desktop, CLI, Android)', parole: ['api.github.com'] },
  { meta: 'GitHub downloads of updates (desktop, Android)', parole: ['`github.com`'] },
  { meta: 'number0 relays and discovery for remote control (iroh)', parole: ['number0'] },
  { meta: 'iroh, the remote-control transport', parole: ['iroh'] },
  { meta: 'Google push service for phone notifications', parole: ['Firebase Cloud Messaging'] },
  { meta: 'Google Play services (push and QR code scanner)', parole: ['Google Play services'] },
  { meta: 'Kali Linux image download (TALOS Cyber)', parole: ['kali.download'] },
  { meta: 'cloud providers the person chose', parole: ['provider you chose'] },
  { meta: 'OpenRouter: public list, context window, prices (desktop, CLI, Android)', parole: ['openrouter.ai'] },
  { meta: 'OpenRouter context-window read, on by default', parole: ['/endpoints'] },
  { meta: 'npm registry (CLI update and remote component)', parole: ['registry.npmjs.org'] },
  { meta: 'DuckDuckGo, the default web search', parole: ['DuckDuckGo'] },
  { meta: 'Hugging Face model search and downloads (desktop, Android)', parole: ['huggingface.co', 'Hugging Face'] },
  { meta: 'ChatGPT sign-in (chatgpt.com, auth.openai.com)', parole: ['ChatGPT sign-in'] },
  // cura 029 privacy (b), 17/12/2026: the spell checker is off in every window, and PRIVACY.md says so (no dictionary download)
  { meta: 'spell-check dictionaries of the desktop browser engine: none, the spell checker is off', parole: ['downloads no spell-check dictionaries'] },
  // cura 029 privacy (c), 17/12/2026: Claude Code starts with no usage data or error reports, unless the person chose otherwise
  { meta: 'Claude subscription: usage data and error reports off unless the person chose otherwise', parole: ['DISABLE_TELEMETRY=1', 'DISABLE_ERROR_REPORTING=1', 'your choice always wins'] },
  { meta: 'desktop voice input through the Web Speech API (Google)', parole: ['Web Speech API'] },
  { meta: 'Android voice input through the phone speech recognition service', parole: ["phone's own speech recognition service"] },
  { meta: 'Hugging Face image server for images in messages (Android)', parole: ['cdn-uploads.huggingface.co'] },
  { meta: 'desktop engine rows that apply to the Android Code workspace', parole: ['**Code workspace.**'] },
]);

// DOC-08b: every host written in the source of the three products (http, https, ws, wss, or a host constant without a scheme)
// must be a KNOWN host, with the reason it is or is not in PRIVACY.md. A new host in the code makes the test red until it is added
// here, and to PRIVACY.md when TALOS reaches it. `mobile/android/app` covers the Gradle files, res/ and assets/ of the Android app.
export const RADICI_DEGLI_HOST = Object.freeze(['harness-ui/src', 'harness-ui/desktop', 'harness-ui/frontend/src', 'cli/src',
  'mobile/android/app', 'mobile/src']);
export const HOST_CONOSCIUTI = Object.freeze([
  { privacy: true, perche: 'Declared: reached on its own or after a choice, named in PRIVACY.md.', host: [
    'openrouter.ai', 'models.dev', 'api.github.com', 'github.com', 'kali.download', 'html.duckduckgo.com', 'huggingface.co',
    'registry.npmjs.org', 'chatgpt.com', 'auth.openai.com',
    // Android: the only outside image host the message renderer loads (mobile/src/lib/talosMessageMarkdown.ts:69).
    'cdn-uploads.huggingface.co'] },
  { privacy: true, perche: 'Declared as "the provider you chose": the API of a cloud provider, reached only with its key or sign-in.', host: [
    'api.openai.com', 'api.anthropic.com', 'api.cerebras.ai', 'api.deepinfra.com', 'api.deepseek.com', 'api.fireworks.ai', 'api.groq.com',
    'api.minimax.io', 'api.mistral.ai', 'api.moonshot.ai', 'api.novita.ai', 'api.together.ai', 'api.tokenfactory.nebius.com', 'api.x.ai',
    'api.z.ai', 'open.bigmodel.cn', 'dashscope-intl.aliyuncs.com', 'generativelanguage.googleapis.com', 'router.huggingface.co',
    'tokenhub.tencentmaas.com',
    // Vertex AI, built as `https://${region}-aiplatform.googleapis.com/...` (harness-ui/frontend/src/components/provider-card.js:938).
    'aiplatform.googleapis.com'] },
  { privacy: true, perche: 'Declared as a web search service the person sets (Brave, Tavily).', host: ['api.search.brave.com', 'api.tavily.com'] },
  { privacy: false, perche: 'Not in PRIVACY: a page shown as a link (`paginaChiavi`, where to get a key; `link`) or the source of a fact noted in the code (`fonte`, a provider\'s docs); a link opens in the person\'s browser, TALOS does not fetch it. Each one checked in harness-ui/src/provider-registry.mjs and the search-source list (cura 3).', host: [
    'ai.azure.com', 'ai.google.dev', 'aistudio.google.com', 'api-dashboard.search.brave.com', 'api-docs.deepseek.com', 'app.fireworks.ai',
    'app.tavily.com', 'cloud.cerebras.ai', 'code.claude.com', 'console.anthropic.com', 'console.aws.amazon.com', 'console.cloud.google.com',
    'console.groq.com', 'console.mistral.ai', 'console.x.ai', 'deepinfra.com', 'docs.aws.amazon.com', 'docs.cloud.google.com',
    'docs.deepinfra.com', 'docs.fireworks.ai', 'docs.mistral.ai', 'docs.novita.ai', 'docs.ollama.com', 'docs.together.ai',
    'docs.tokenfactory.nebius.com', 'docs.x.ai', 'docs.z.ai', 'fireworks.ai', 'inference-docs.cerebras.ai', 'learn.microsoft.com',
    'lmstudio.ai', 'modelstudio.console.alibabacloud.com', 'nebius.com', 'novita.ai', 'ollama.com', 'platform.claude.com',
    'platform.deepseek.com', 'platform.kimi.ai', 'platform.minimax.io', 'platform.moonshot.ai', 'platform.openai.com',
    'tokenfactory.nebius.com', 'www.alibabacloud.com', 'z.ai'] },
  { privacy: false, perche: 'Not in PRIVACY: an Android intent link (mobile/src/lib/intenti/registro.ts; wa.me and open.spotify.com also named in comments of TalosDevicePlugin.kt) handed to the app that opens it; TALOS does not fetch it.', host: [
    'calendar.google.com', 'drive.google.com', 'm.me', 'm.uber.com', 'music.youtube.com', 'open.spotify.com', 'play.google.com', 'signal.me',
    't.me', 'wa.me', 'www.amazon.it', 'www.google.com', 'www.instagram.com', 'www.linkedin.com', 'www.netflix.com', 'www.youtube.com'] },
  { privacy: false, perche: 'Not in PRIVACY: the home page of a component in the legal notices (mobile/src/lib/legal/nativeComponents.ts), shown as text.', host: [
    'abseil.io', 'android.googlesource.com', 'c-ares.org', 'icu.unicode.org', 'llvm.org', 'sqlite.org', 'www.openssl.org', 'zlib.net',
    // phone 0.1.54: the source of the bundled speech-embedding model (nativeComponents.ts:65).
    'www.kaggle.com'] },
  { privacy: false, perche: 'Not in PRIVACY: reached only when the installer is built: desktop/scripts/prepara-pacchetto.mjs:434 calls preparaCasaLinux, which downloads Node from nodejs.org (src/casa-linux-binari.mjs:27); crates.io at :465. The server imports only verificaCasaLinux (server.mjs:50), which downloads nothing.', host: [
    'crates.io', 'nodejs.org'] },
  { privacy: false, perche: 'Not in PRIVACY: a placeholder or reserved name (example.org, .invalid) that is never reached.', host: [
    'example.org', 'searx.example.org', 'ricerca-senza-chiave.talos.invalid', 'proxy.invalido', 'relay.esempio.it', 'relay.example.com',
    'search.example.org'] },
  { privacy: false, perche: 'Not in PRIVACY: a link in the generated legal notices (mobile/src/generated/*Licenses.json) or the named source of a bundled data file (public_suffix_list.json), shown as text; TALOS does not fetch it.', host: [
    'blueoakcouncil.org', 'casper.beckman.uiuc.edu', 'chasen.aist-nara.ac.jp', 'chromium.googlesource.com', 'code.google.com',
    'commons.apache.org', 'cordova.apache.org', 'creativecommons.org', 'developer.android.com', 'developers.google.com', 'errorprone.info',
    'fsf.org', 'git.sheetjs.com', 'jelloween.deviantart.com', 'joyent.com', 'jspecify.org', 'kotlinlang.org', 'mathiasbynens.be',
    'microsoft.github.io', 'mozilla.org', 'msteveb.github.io', 'opensource.org', 'publicsuffix.org', 'raw.githubusercontent.com',
    'sindresorhus.com', 'sourceforge.net', 'square.github.io', 'www.apache.org', 'www.gnu.org', 'www.microsoft.com', 'www.npmjs.com',
    'www.openmprtl.org', 'www.sourcelair.com', 'www.unicode.org', 'www.zetetic.net',
    // phone 0.1.54, license texts copied verbatim into npmLicenses.json: the author pages of @noble/ciphers and @noble/hashes
    // (paulmillr.com) and of image-size (netroy.in), and the Python-2.0 license of argparse (hdl.handle.net, www.cnri.reston.va.us,
    // www.cwi.nl, www.opensource.org).
    'hdl.handle.net', 'netroy.in', 'paulmillr.com', 'www.cnri.reston.va.us', 'www.cwi.nl', 'www.opensource.org',
    // phone 0.1.56, androidLicenses.json: the home page of the two UnifiedPush libraries, from their pom files.
    'unifiedpush.org'] },
  { privacy: false, perche: 'Not in PRIVACY: an identifier, not an address TALOS opens: XML namespaces (schemas.android.com, schemas.microsoft.com in cli/src/automations/windows-task.ts:18, www.w3.org in SVG files) and the IPTC term written into file metadata (mobile/src/lib/files/provenance.ts:61).', host: [
    'cv.iptc.org', 'schemas.android.com', 'schemas.microsoft.com', 'www.w3.org'] },
  { privacy: false, perche: 'Not in PRIVACY: text only: the brand-guide source of a provider logo (frontend/src/assets/loghi-fornitori/provenienza.json:36), a link in an error message of the bundled xterm library (frontend/src/assets/xterm), and the name of the user guide shipped inside the app (src/kernel/aiuto-talos.mjs:223, talos-code.com/docs).', host: [
    'developer.mozilla.org', 'moonshotai.github.io', 'talos-code.com'] },
]);

const ESTENSIONI_SORGENTE = /\.(mjs|cjs|js|ts|tsx|vue|json|html|gradle|kts|kt|java|xml)$/;
// `.prove` holds the leftovers of local test runs (ignored by harness-ui/desktop/.gitignore); it only matters when git is not there.
const CARTELLE_ESCLUSE = /^(node_modules|tests?|__tests__|androidTest|fixtures?|dist|build|\.gradle|\.prove)$/;
// A host after a scheme (http, https, ws, wss).
const HOST_CON_SCHEMA = /\b(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
// A host built in pieces: a quoted host with an internet top-level domain followed by a path (`'api.example.com/v1/models'`,
// the default of a variable that later gets `https://` in front). A host alone in quotes is not read: in this code that shape is
// mostly a translation key (`'chat.file.download'`) or a domain in a block list.
const HOST_SENZA_SCHEMA = /(?<=['"`])([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|ai|dev|app|co|cn|me|download|it|eu|de|uk|us|info|xyz|gg|cloud|tech|run|page|site))(?=\/[\w.-])/gi;
// Package metadata and lint baselines list the homes of dependencies and tools; they are not code that runs.
const FILE_ESCLUSI = /^(?:package(?:-lock)?\.json|lint-baseline\.xml)$/;
// Loopback and private network addresses are not internet destinations.
const INDIRIZZO_LOCALE = /^(?:127\.|0\.0\.0\.0$|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

/**
 * The source files under `radici` that git tracks (`git ls-files -z`), relative to `radice` with forward slashes, or null when
 * git is missing or `radice` is not the top of a repository. Files ignored by git (leftovers of test runs) are not source.
 */
function fileTracciati(radice, radici) {
  try {
    const git = (...a) => execFileSync('git', a, { cwd: radice, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    if (git('rev-parse', '--show-prefix').trim() !== '') return null;
    return git('ls-files', '-z', '--', ...radici).split('\0').filter(Boolean);
  } catch { return null; }
}

/** Every host written in the source under `radici` (comment lines, tests, fixtures, node_modules and files git ignores left out): host -> first file. */
// A host allowed in ONE file only, never in general: the same host in any other file is still unknown.
// git-lfs: the v1 pointer spec says parsers compare the version URL as a plain string (git-lfs docs/spec.md).
export const HOST_SOLO_IN_UN_FILE = Object.freeze([
  { file: 'harness-ui/src/controllo-albero.mjs', host: 'git-lfs.github.com', perche: 'LFS pointer marker, never contacted (controllo-albero.mjs:19 compares the first 48 bytes of a file).' },
]);

export function hostNeiSorgenti(radice, radici = RADICI_DEGLI_HOST) {
  const trovati = new Map();
  const escluso = (nome) => !ESTENSIONI_SORGENTE.test(nome) || FILE_ESCLUSI.test(nome) || /\.(test|spec)\.|\.d\.ts$/.test(nome);
  const leggi = (percorso) => {
    let blocco = false;
    for (const riga of readFileSync(percorso, 'utf8').split('\n')) {
      const t = riga.trim();
      if (blocco) { if (t.includes('*/') || t.includes('-->')) blocco = false; continue; }
      if (t.startsWith('/*') || t.startsWith('<!--')) { if (!(t.includes('*/') || t.includes('-->'))) blocco = true; continue; }
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('#')) continue;
      for (const m of [...riga.matchAll(HOST_CON_SCHEMA), ...riga.matchAll(HOST_SENZA_SCHEMA)]) {
        const host = m[1].toLowerCase();
        if (INDIRIZZO_LOCALE.test(host)) continue;
        const rel = relative(radice, percorso).replaceAll('\\', '/');
        if (HOST_SOLO_IN_UN_FILE.some(e => e.host === host && e.file === rel)) continue;
        if (!trovati.has(host)) trovati.set(host, rel);
      }
    }
  };
  const tracciati = fileTracciati(radice, radici);
  if (tracciati) {
    for (const rel of tracciati) {
      const pezzi = rel.split('/');
      if (pezzi.slice(0, -1).some(c => CARTELLE_ESCLUSE.test(c)) || escluso(pezzi.at(-1))) continue;
      const percorso = join(radice, rel);
      if (existsSync(percorso)) leggi(percorso);
    }
    return trovati;
  }
  const visita = (dir) => {
    if (!existsSync(dir)) return;
    for (const nome of readdirSync(dir)) {
      const percorso = join(dir, nome);
      if (statSync(percorso).isDirectory()) { if (!CARTELLE_ESCLUSE.test(nome)) visita(percorso); continue; }
      if (!escluso(nome)) leggi(percorso);
    }
  };
  for (const r of radici) visita(join(radice, r));
  return trovati;
}

/** The hosts of the source that HOST_CONOSCIUTI does not list, as "host (file)". */
export function hostSconosciuti(radice, conosciuti = HOST_CONOSCIUTI, radici = RADICI_DEGLI_HOST) {
  const noti = new Set(conosciuti.flatMap(g => g.host));
  return [...hostNeiSorgenti(radice, radici)].filter(([h]) => !noti.has(h)).map(([h, f]) => `${h} (${f})`).sort();
}

/** The destinations of DESTINAZIONI_PRIVACY that the text does not name. */
export function destinazioniMancanti(testo, elenco = DESTINAZIONI_PRIVACY) {
  return elenco.filter(d => !d.parole.some(p => testo.includes(p))).map(d => d.meta);
}

// Italian words that are not English words. One of them is enough on a short line (a heading, a label); two on a
// longer one; or one plus one of the ambiguous words below.
const PAROLE_ITALIANE = new Set([
  'della', 'delle', 'dello', 'degli', 'nella', 'nelle', 'nello', 'negli', 'sulla', 'sulle', 'dalla', 'dalle',
  'alla', 'alle', 'allo', 'agli', 'sono', 'questo', 'questa', 'questi', 'queste', 'quando', 'anche', 'ancora',
  'sempre', 'perche', 'ogni', 'senza', 'tutto', 'tutti', 'tutte', 'che', 'gli', 'dei', 'nel', 'sul', 'dal',
  'cosa', 'oppure', 'invece', 'quindi', 'mentre', 'fuori', 'dentro', 'hanno', 'essere', 'fare', 'viene', 'tuo',
  'tua', 'tuoi', 'il', 'ora', 'adesso', 'nessuna', 'nessuno', 'niente', 'puoi', 'devi', 'quale', 'quali', 'cioe',
  'italiano', 'limiti', 'noti', 'corretto', 'corretti', 'aggiunto', 'aggiunti', 'cambiato', 'cambiati', 'novita',
  'prova', 'cartella', 'scheda', 'chiave', 'chiavi', 'controllo', 'modifica', 'impostazioni', 'telefono',
]);
// Words Italian uses all the time but English has too: they count only next to a word of the list above.
const PAROLE_AMBIGUE = new Set([
  'non', 'per', 'con', 'come', 'solo', 'pure', 'di', 'la', 'le', 'lo', 'si', 'ne', 'ha', 'una', 'uno', 'del',
  'dove', 'prima', 'dopo', 'chi', 'e', 'a', 'in',
]);
// A word that ends in an accented vowel (più, già, può, perché, così, cioè, città) or the lone verb "è".
const PAROLA_ACCENTATA = /(?:^|[^\p{L}])(?:[\p{L}]{1,}[àèéìòù]|[èàòù])(?=$|[^\p{L}])/u;

// Lines that may keep Italian, each with its reason. Keep this list short.
export const ECCEZIONI_ITALIANO = Object.freeze([
  // "guilloché" is the French word English uses for an engraved ring pattern (cli/CHANGELOG.md, the logo).
  /guilloch[ée]/i,
]);

// Text between backticks is read when it is prose (words and punctuation only, at least two words): a sentence in
// `...` is still a sentence the reader sees. Code (paths, flags, calls, names with dots or slashes) is dropped.
function codiceOProsa(pezzo) {
  const dentro = pezzo.slice(1, -1);
  const prosa = /^[\p{L}\s'’,.;:!?«»"()-]+$/u.test(dentro) && (dentro.match(/\p{L}+/gu) || []).length >= 2
    && !/[a-z]\.[a-z]/i.test(dentro);
  return prosa ? ` ${dentro} ` : ' ';
}

function senzaCodiceELink(riga) {
  return riga
    .replace(/`[^`]*`/g, codiceOProsa)
    .replace(/\]\([^)]*\)/g, '] ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b[\w.-]+\/[\w./-]+/g, ' ');
}

export function rigaItaliana(riga) {
  const pulita = senzaCodiceELink(riga);
  if (PAROLA_ACCENTATA.test(pulita)) return true;
  const parole = pulita.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/\p{L}+/gu) || [];
  const forti = new Set(parole.filter(p => PAROLE_ITALIANE.has(p)));
  const deboli = new Set(parole.filter(p => PAROLE_AMBIGUE.has(p)));
  if (forti.size >= 2) return true;
  if (forti.size === 1 && (deboli.size >= 1 || parole.length <= 4)) return true;
  return false;
}

// A git commit hash written as a word: 7 to 40 hex digits with at least one digit and one letter. The public
// documents tell what changed, not which internal commit did it. Exceptions, each with its reason:
// Third-party notices pin the exact upstream commit of the code they credit: that hash is the attribution itself.
export const FILE_CON_COMMIT_DI_TERZI = Object.freeze([
  'THIRD_PARTY_NOTICES.md', 'harness-ui/THIRD_PARTY_NOTICES.md', 'context-engine/THIRD_PARTY_NOTICES.md',
  // The mobile upstream provenance log pins the exact upstream llama.cpp commits (current pin, previous pins,
  // rollback targets) and the abbreviated fingerprints of the NPU binaries built from them: attribution, as above.
  'mobile/docs/upstream-provenance.md',
]);
export const ECCEZIONI_SHA = Object.freeze([
  // a checksum that the document declares as such (sha256/sha512 of a published package or file)
  /\bsha-?(?:256|384|512)\b|\bchecksum\b|\bintegrity\b/i,
]);
const SHA = /(?<![\w./#-])(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}(?![\w-])/g;

export function shaNelTesto(testo, file = '') {
  const fuori = [];
  if (FILE_CON_COMMIT_DI_TERZI.includes(file)) return fuori;
  testo.split(/\r?\n/).forEach((riga, i) => {
    if (ECCEZIONI_SHA.some(e => e.test(riga))) return;
    const senzaLink = riga.replace(/https?:\/\/\S+/g, ' ');
    for (const m of senzaLink.matchAll(SHA)) fuori.push({ riga: i + 1, testo: m[0] });
  });
  return fuori;
}

// Names that belong to the team's own notes and branches, not to the product: research file names, audit and
// test-case labels, rows of the internal request list, the review role, internal branch prefixes and work folders.
export const NOMI_INTERNI = Object.freeze([
  /\bRICERCA-[\w-]*/,
  /\baudit [A-Z]+-?\d+\b/i,
  /\bT-\d{2,3}\b/,
  /\brows? \d{2,4}\b/i,
  /\bgiudic[ei]\b/i,
  /\b(?:funzione|cura|integra)\/[\w.-]+/,
  /\bgate g-q\d+\b/i,
  /\bC:[\\/]T[\\/]/i,
]);

export function nomiInterni(testo) {
  const fuori = [];
  testo.split(/\r?\n/).forEach((riga, i) => {
    for (const n of NOMI_INTERNI) {
      const m = n.exec(riga);
      if (m) fuori.push({ riga: i + 1, testo: m[0] });
    }
  });
  return fuori;
}

// Text between « and » is a quotation (a label of the app at that time, the words of a web page the app reads),
// even across a line break; an emphasized label followed by its English in ("...") is a declared translation.
function senzaCitazioni(testo) {
  return testo
    .replace(/«[^»]*»/g, c => c.replace(/[^\n]/g, ' '))
    .replace(/(\*{1,2})[^*\n]+\1\s*\("[^"\n]+"\)/g, ' ')
    .replace(/(\*{1,2})[^*\n]+\1\s*\("[^"\n]*$/gm, ' ');
}

export function righeItaliane(testo) {
  const fuori = [];
  const originali = testo.split(/\r?\n/);
  senzaCitazioni(testo).split(/\r?\n/).forEach((riga, i) => {
    if (ECCEZIONI_ITALIANO.some(e => e.test(originali[i] ?? riga))) return;
    if (rigaItaliana(riga)) fuori.push({ riga: i + 1, testo: (originali[i] ?? riga).trim().slice(0, 120) });
  });
  return fuori;
}

export function linkRelativiRotti(radice, file, testo) {
  const rotti = [];
  const base = dirname(join(radice, file));
  const trovaLink = /(?:\]\(|\b(?:href|src|srcset)=")([^)"\s]+)/g;
  testo.split(/\r?\n/).forEach((riga, i) => {
    for (const m of riga.matchAll(trovaLink)) {
      const destinazione = m[1];
      if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(destinazione)) continue;
      const percorso = decodeURIComponent(destinazione.split('#')[0].split('?')[0]);
      if (!percorso) continue;
      if (!existsSync(resolve(base, percorso))) rotti.push({ riga: i + 1, link: destinazione });
    }
  });
  return rotti;
}

export function versioniDeiProdotti(radice) {
  const leggi = f => readFileSync(join(radice, f), 'utf8');
  const pc = JSON.parse(leggi('harness-ui/desktop/package.json')).version;
  const cli = JSON.parse(leggi('cli/package.json')).version;
  const telefono = /^## mobile-v(\d+\.\d+\.\d+)/m.exec(leggi('CHANGELOG.md'))?.[1];
  return { pc, cli, telefono };
}

const MESI = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];

// The date of a released section, from its changelog heading "## <tag> — YYYY-MM-DD", as "16 December 2026".
export function dataDelChangelog(testo, tag) {
  const esc = tag.replace(/[.]/g, '\\.');
  const m = new RegExp(`^## ${esc}\\b[^\\n]*?(\\d{4})-(\\d{2})-(\\d{2})`, 'm').exec(testo);
  if (!m) return null;
  return `${Number(m[3])} ${MESI[Number(m[2]) - 1]} ${m[1]}`;
}

export function primaSezioneRilasciata(testo, prefisso) {
  return new RegExp(`^## ${prefisso}(\\d+\\.\\d+\\.\\d+)`, 'm').exec(testo)?.[1] ?? null;
}

// Every claim of a version that must be the current one: the "Latest release" row, release tag links, the
// "**PC x.y.z.**" headings of "Known limits". Changelogs are history and are checked only on their newest section.
export function versioniSbagliate(testo, versioni, { date } = {}) {
  const sbagliate = [];
  const prodottoDelTag = { 'desktop-v': 'pc', 'talos-cli-v': 'cli', 'mobile-v': 'telefono' };
  const prodottoDelNome = { PC: 'pc', CLI: 'cli', Phone: 'telefono' };
  testo.split(/\r?\n/).forEach((riga, i) => {
    for (const m of riga.matchAll(/releases\/tag\/(desktop-v|talos-cli-v|mobile-v)(\d+\.\d+\.\d+)/g)) {
      const vera = versioni[prodottoDelTag[m[1]]];
      if (m[2] !== vera) sbagliate.push({ riga: i + 1, scritto: m[1] + m[2], vero: m[1] + vera });
    }
    for (const m of riga.matchAll(/\*\*(PC|CLI|Phone) (\d+\.\d+\.\d+)\.\*\*/g)) {
      const vera = versioni[prodottoDelNome[m[1]]];
      if (m[2] !== vera) sbagliate.push({ riga: i + 1, scritto: `${m[1]} ${m[2]}`, vero: `${m[1]} ${vera}` });
    }
    if (/^\|\s*Latest release\s*\|/.test(riga)) {
      const celle = [...riga.matchAll(/\*\*(\d+\.\d+\.\d+)\*\*(?:\s*\(([^)]*)\))?/g)];
      ['pc', 'cli', 'telefono'].forEach((prodotto, k) => {
        const cella = celle[k];
        if (!cella || cella[1] !== versioni[prodotto]) {
          sbagliate.push({ riga: i + 1, scritto: cella?.[1] ?? '(missing)', vero: versioni[prodotto] });
        } else if (date && date[prodotto] && cella[2] !== date[prodotto]) {
          sbagliate.push({ riga: i + 1, scritto: cella[2] ?? '(no date)', vero: date[prodotto] });
        }
      });
    }
  });
  return sbagliate;
}

// Rule for the number of cloud providers written in the README:
// count the distinct key pages ("paginaChiavi") of the entries of harness-ui/src/provider-registry.mjs whose
// address is not on this computer. One key page is one account, so a second door to the same account (the
// Anthropic-compatible ports of Z.AI and MiniMax) counts once; entries with no key page are not cloud providers
// you sign up to with a key (the external agent, the ChatGPT plan sign-in, the on-device models).
export function contaFornitoriCloud(registro) {
  const pagine = new Set();
  for (const voce of Object.values(registro)) {
    const pagina = voce.paginaChiavi;
    if (typeof pagina !== 'string' || !/^https:\/\//.test(pagina)) continue;
    if (typeof voce.baseUrl === 'string' && /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])/i.test(voce.baseUrl)) continue;
    pagine.add(pagina);
  }
  return pagine.size;
}

// DOC-09 (cura 4 della privacy): what the model provider receives, per product. A closed list: each entry was opened in the code of
// the branch (file:line in the comment). The words are searched only inside the "### What the model provider receives" section
// of that product, so a word written elsewhere in PRIVACY.md does not count.
export const TITOLO_FORNITORE = '### What the model provider receives';
const VOCI_COMUNI = [
  { voce: 'messages', parole: ['your messages'] },
  { voce: 'attached files', parole: ['files you attach'] },
  { voce: 'tool results', parole: ['results of the tools'] },
  { voce: 'model name', parole: ['name of the model'] },
];
// agent-service.mjs:3070 + dove-sei.mjs:39-60 (path, platform, shell); contesto-del-progetto.mjs:29-32 (instructions, folder map,
// work sheet); scheda-di-lavoro.mjs:151-188 + :324 (branch, unsaved files, last 3 commits %h %s); agent-service.mjs:99 (memories).
// The CLI runs the same avviaSessione (cli/src/runtime/talos-composition.ts:208).
const VOCI_DEL_PC = [
  { voce: 'files read by the tools', parole: ['files the tools read'] },
  { voce: 'working folder path', parole: ['full path of the working folder'] },
  { voce: 'platform', parole: ['platform'] },
  { voce: 'project instructions', parole: ['AGENTS.md'] },
  { voce: 'folder map', parole: ['map of the folders'] },
  { voce: 'git state', parole: ['Git branch'] },
  { voce: 'last commits', parole: ['last three commits'] },
  { voce: 'saved memories', parole: ['memories'] },
];
// mobile/src/stores/chatController.ts:2778-2787 (tone, model, language), :2791-2803 (memories you select), :4064-4068 (tool list).
const VOCI_DEL_TELEFONO = [
  { voce: 'language', parole: ['language'] },
  { voce: 'selected memories', parole: ['memories'] },
  { voce: 'tool list', parole: ['list of the tools'] },
  { voce: 'phone tool data', parole: ['contact'] },
];
export const VOCI_FORNITORE = Object.freeze({
  'TALOS Desktop': [...VOCI_COMUNI, ...VOCI_DEL_PC],
  'TALOS CLI': [...VOCI_COMUNI, ...VOCI_DEL_PC],
  'TALOS for Android': [...VOCI_COMUNI, ...VOCI_DEL_TELEFONO],
});

/** The text of "### What the model provider receives" inside "## <product> ...", or null. */
export function sezioneFornitore(testo, prodotto) {
  const inizio = testo.search(new RegExp(`^## ${prodotto} `, 'm'));
  if (inizio < 0) return null;
  const resto = testo.slice(inizio + 3);
  const fine = resto.search(/^## /m);
  const prodottoTesto = fine < 0 ? resto : resto.slice(0, fine);
  const titolo = prodottoTesto.indexOf(`${TITOLO_FORNITORE}\n`);
  if (titolo < 0) return null;
  const dopo = prodottoTesto.slice(titolo + TITOLO_FORNITORE.length);
  const fineSezione = dopo.search(/^#{2,3} /m);
  return fineSezione < 0 ? dopo : dopo.slice(0, fineSezione);
}

/** The entries of the closed list that a product's section does not name. */
export function vociFornitoreMancanti(testo, voci = VOCI_FORNITORE) {
  const mancanti = [];
  for (const [prodotto, elenco] of Object.entries(voci)) {
    const sezione = sezioneFornitore(testo, prodotto);
    if (sezione === null) { mancanti.push(`${prodotto}: no "${TITOLO_FORNITORE}" section`); continue; }
    for (const v of elenco) if (!v.parole.some(p => sezione.includes(p))) mancanti.push(`${prodotto}: ${v.voce}`);
  }
  return mancanti;
}

// DOC-10 (cura 5 della privacy): every conversation sends the provider a stable identifier of that conversation, for caching.
// A closed list, each entry opened in the code of the branch:
// - OpenRouter `session_id` = sha256 of the TALOS session id (runtime-owner-adapter.mjs:1217-1218, :2764-2765; the session id is
//   randomUUID(), session-registry.mjs:11313), or the prefix hash without a session (openai-compatible-runtime.mjs:242-259);
// - ChatGPT plan: `prompt_cache_key` = sha256 of model, instructions, tools and messages up to the first user message
//   (chatgpt-richiesta.mjs:55-62, :77), also in the `session-id` and `thread-id` headers (:138-145, :160, :163);
// - OpenAI with a key and the providers that declare it (native-provider-adapter.mjs:338-343; provider-registry.mjs:334, 898, 961,
//   1068, 1276; openai-compatible-runtime.mjs:237-259);
// - phone: OpenAI `prompt_cache_key` from the instructions and the tool names (openAiCompatibleAdapter.ts:521-526), ChatGPT plan key
//   from the start of the conversation (mobile/src/lib/chatgpt/richiesta.ts:51-57, :73).
const VOCI_IDENTIFICATIVO_DEL_PC = [
  { voce: 'conversation identifier', parole: ['identifier of the conversation'] },
  { voce: 'OpenRouter session_id', parole: ['`session_id`'] },
  { voce: 'cache key', parole: ['`prompt_cache_key`'] },
  { voce: 'ChatGPT plan headers', parole: ['`session-id`'] },
  // revisione 6 (A1): the key is a hash of the start of the conversation, so two chats that start alike share it.
  { voce: 'same start, same key', parole: ['begin the same way in the same folder get the same key'] },
  { voce: 'not tied to device or account', parole: ['not tied to your device or your account'] },
];
const VOCI_IDENTIFICATIVO_DEL_TELEFONO = [
  { voce: 'cache key', parole: ['`prompt_cache_key`'] },
  { voce: 'not tied to device or account', parole: ['not tied to your device or your account'] },
];
export const VOCI_IDENTIFICATIVO = Object.freeze({
  'TALOS Desktop': VOCI_IDENTIFICATIVO_DEL_PC,
  'TALOS CLI': VOCI_IDENTIFICATIVO_DEL_PC,
  'TALOS for Android': VOCI_IDENTIFICATIVO_DEL_TELEFONO,
});
