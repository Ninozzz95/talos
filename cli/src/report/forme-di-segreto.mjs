/* GENERATED from harness-ui/src/forme-di-segreto.mjs by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:25d0dba9d4cff056dee76f9361d27ea5f92e9e33acbd1a290b7d1f2fcb1f2c26 */
/*
 * ⭐ 14/10/2026, owner (regola unica per desktop e CLI): «I file con .example, .sample o .template si leggono senza chiedere, ma
 *   se dentro c'è qualcosa che sembra una chiave vera, TALOS chiede lo stesso.» Qui le FORME di una chiave vera.
 *
 * Sono le stesse della CLI, `cli/src/diagnostics/redact.ts:20-36` (Gate E12, owner 24/09/2026), portate in JavaScript senza
 * cambiarne una: confine sui due lati (un pezzo incollato ad altri caratteri da token non conta), un minimo di lunghezza e un tetto
 * a OGNI quantificatore (la nota ReDoS dello scanner di Qwen). `sk-` vuole una cifra, così `sk-your-key-here` e
 * `sk-learn-compatible-…` (un nome) restano leggibili; `ASIA` c'è perché Hermes, il sanificatore di Codex e Gemini la mancano.
 * Fonti della CLI: Hermes `agent/redact.py:148-207`, Codex `doctor/output.rs:915-945` (22/09/2026), prefissi dei token GitLab
 * (doc del 23/09/2026). Hermes il CONTENUTO dei file d'esempio non lo guarda affatto (`agent/file_safety.py:409` manda a leggere
 * `.env.example` «instead»): questa è la parte in più.
 * ⛔ Il segnaposto non è una chiave: senza una cifra, sotto la lunghezza minima o incollato ad altro testo non scatta. Una forma
 *   vera di aspetto ma finta (`sk-proj-0000…` lunga) fa chiedere: una domanda in più, mai un blocco.
 * ⛔ Limite DICHIARATO (nota di Nino2, 14/10/2026): si cercano solo FORME riconoscibili. Una coppia `PASSWORD=valore` (o
 *   `DB_PASS: hunter2`) con un valore senza forma non scatta: è una scelta, non un buco — una regola sul NOME della variabile
 *   farebbe chiedere su ogni `.env.example` scritto bene (`PASSWORD=changeme`), e un sì cliccato senza leggere non protegge.
 */
import {
  SEGRETO_OSCURATO, AVVISO_ESECUZIONE, HA_UN_A_CAPO_SCRITTO, SEPARATORE_PEM_DI_PRIMA, SINTASSI, conACapoVeri, conSpazi, oscuraPemNelComando,
  conIPercorsiInteri, maiMenoDi, piuCoperto, rileggiGliACapoScritti, unisciLeLetture,
} from './segreti-viste.mjs';

const T = 'A-Za-z0-9_\\-'; // caratteri da token: una corrispondenza non può essere incollata ad altri sui due lati
const confinata = (sorgente) => new RegExp(`(?<![${T}])(?:${sorgente})(?![${T}])`, 'u');
const DASH5 = '-{5}';
const ETICHETTA_PRIVATA = '[A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?';

export const FORME_DI_SEGRETO = Object.freeze([
  // l'inizio di un blocco PEM privato basta: un blocco tagliato prima della sua fine resta una chiave privata
  new RegExp(`${DASH5}BEGIN ${ETICHETTA_PRIVATA}${DASH5}`, 'u'),
  confinata('eyJ[A-Za-z0-9_-]{8,4096}\\.eyJ[A-Za-z0-9_-]{8,8192}\\.[A-Za-z0-9_-]{10,4096}'), // JWT: tre segmenti base64url
  confinata('sk-(?=[A-Za-z0-9_-]{0,255}\\d)[A-Za-z0-9_-]{20,256}'), // OpenAI, Anthropic, OpenRouter
  confinata('gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{30,255}'),
  confinata('gl(?:pat|oas|dt|rtr|rt|cbt|ptt|ft|imt|agent|wt|soat|ffct)-[A-Za-z0-9_-]{20,255}'),
  confinata('xox[abprs]-[A-Za-z0-9-]{10,255}|xapp-[A-Za-z0-9-]{10,255}'),
  confinata('AIza[A-Za-z0-9_-]{35,64}'),
  confinata('(?:AKIA|ASIA)[A-Z0-9]{16}'),
  confinata('hf_[A-Za-z0-9]{30,255}|npm_[A-Za-z0-9]{36,255}'),
  /* REV-ESEMPI-06 (revisione del bugfixer, 14/10/2026): `BEARER` di `redact.ts:39` — 20+ caratteri token68 con una cifra dopo
     «Bearer», così «the bearer of bad news» resta prosa. */
  /(?<![A-Za-z0-9])bearer\s+(?=[A-Za-z0-9._~+/-]{0,4095}\d)[A-Za-z0-9._~+/-]{20,4096}=*(?![A-Za-z0-9._~+/=-])/iu,
  /* Riserva della stessa revisione: forme che la CLI non ha e Hermes sì (`agent/redact.py:141-215`, clone 2026-10-07), coi confini e
     i tetti della CLI. Da proporre anche alla CLI: la regola è una per tutti e due. */
  confinata('gsk_[A-Za-z0-9]{20,255}'), // Groq
  confinata('(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,255}'), // Stripe
  confinata('xai-[A-Za-z0-9]{30,255}'), // xAI
  /* Revisione D del 29/10/2026 («Segnala un problema», concordata con la CLI): la chiave di Z.AI — 32 esadecimali, un punto, 16-64
     caratteri (la usiamo noi). Confinata e col tetto, come le altre. */
  confinata('[0-9a-f]{32}\\.[A-Za-z0-9]{16,64}'), // Z.AI
]);
/* Le chiavi d'ESEMPIO della documentazione, che stanno proprio nei file d'esempio: la chiave d'accesso di AWS
   (docs.aws.amazon.com, «AKIAIOSFODNN7 + EXAMPLE») e il token d'esempio di jwt.io. Non sono chiavi vere: non fanno chiedere.
   join e non +: esbuild unisce le stringhe col + e la chiave intera in public/app.js la ferma la push protection di GitHub (21/12). */
const SEGNAPOSTO_NOTI = Object.freeze([['AKIAIOSFODNN7', 'EXAMPLE'].join('')]);
const CARICO_DI_JWT_IO = '.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.';
const eUnSegnapostoNoto = (trovato) => SEGNAPOSTO_NOTI.includes(trovato) || trovato.includes(CARICO_DI_JWT_IO);

/*
 * Revisione del 20/10/2026 (D2, ripiego del riassunto): le stesse forme, OSCURATE nel testo invece che solo riconosciute — come
 *   Hermes passa il suo ripiego in `_redact_compaction_text` (`agent/context_compressor.py:3709`). In più le credenziali dentro un
 *   indirizzo (`https://utente:password@…`).
 * ⛔ Revisione D del 29/10/2026 («Segnala un problema», concordata con la CLI), tre cure misurate forma per forma
 *   (`tests/forme-di-segreto-oscura.test.mjs`):
 *   1. i segnaposto della documentazione SI OSCURANO: l'eccezione serve a non DOMANDARE su un file d'esempio
 *      (`formaDiSegretoNelTesto`, sotto, la tiene); per oscurare non costa niente, e in una pagina pubblica un segnaposto non si
 *      distingue da una chiave vera. `AKIAIOSFODNN7` + `EXAMPLE` passava intero, da solo e dopo `AWS_ACCESS_KEY_ID=`. La CLI non lo esclude
 *      (`redact.ts`, SECRET_VALUE_PATTERNS);
 *   2. il blocco PEM si toglie INTERO, anche tagliato prima della riga END: prima si toglieva la sola riga BEGIN e il corpo base64
 *      restava. Le due forme sono quelle della CLI (`redact.ts`, le prime due di SECRET_VALUE_PATTERNS);
 *   3. il valore dopo un NOME di segreto (`OPENROUTER_API_KEY=…`, `export X_TOKEN='…'`, `db-password: …`): ogni identificatore che
 *      FINISCE col nome di un segreto; «key» da sola solo attaccata a un prefisso con `_` o `-` (la prosa «the key: Enter» resta). ⛔ I
 *      contatori restano leggibili (`MAX_TOKENS=4096`, `total_tokens: 1234`): un `tokens` al PLURALE è un contatore, come COUNTER_KEY
 *      della CLI (`redact.ts:3`). Solo qui: per DOMANDARE la regola sul nome non vale (vedi il «Limite DICHIARATO» in testa).
 */
export { SEGRETO_OSCURATO, AVVISO_ESECUZIONE, conIPercorsiInteri, maiMenoDi, piuCoperto };
/* Famiglia di comandoDiShell, anche se il connettore normalizza la chiave. Non usare il valore
   di un argomento «shell» per decidere come interpretare le virgolette di un altro argomento. */
export const CHIAVI_DEL_COMANDO = Object.freeze(['comando', 'command', 'cmd']);
export const eIlComando = (k) => typeof k === 'string'
  && CHIAVI_DEL_COMANDO.includes(k.normalize('NFKC').replace(/[\p{Cf}\s]/gu, '').toLowerCase());
/* Carte native e dal testo. Lascia tab e LF, rende espliciti controlli e direzione.
   JSON ha già protetto le barre. La sostituzione nativa evita una chiamata per ogni barra. */
const INVISIBILE_SULLA_CARTA = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\p{Bidi_Control}\p{Default_Ignorable_Code_Point}]/gu;
export function testoInerte(valore, { json = false } = {}) {
  const testo = String(valore);
  return (json ? testo : testo.replaceAll('\\', '\\\\')).replace(INVISIBILE_SULLA_CARTA, (c) => {
    const codice = c.codePointAt(0);
    return codice > 0xffff ? `\\u{${codice.toString(16)}}` : `\\u${codice.toString(16).padStart(4, '0')}`;
  });
}
const BLOCCHI_PEM = Object.freeze([
  new RegExp(`${DASH5}BEGIN ${ETICHETTA_PRIVATA}${DASH5}(?:(?!${DASH5})[\\s\\S]){0,16384}${DASH5}END ${ETICHETTA_PRIVATA}${DASH5}`, 'gu'),
  /* ⛔ ogni riga del corpo deve FINIRE lì (`(?=\r?\n|$)`): senza, la prima parola della riga dopo il blocco tagliato («il resto…»)
     passava per base64 e spariva. La CLI ha la stessa forma senza il confine: da riportare a lei. */
  /* Cura gemella della 0.2.2, giro 5 (revisore 1, ROSSO 4): il corpo di un blocco tagliato si toglie anche quando è UNA riga lunga
     (fino a 16.384, il tetto del blocco intero), attaccato all'intestazione senza a capo, o con gli a capo scritti come `\n` dentro un
     testo JSON (la `private_key` di un file di servizio); una riga finisce a un a capo, a una virgoletta o alla fine del testo, mai a
     uno spazio, così «il resto…» della riga dopo resta. Prima restavano in chiaro il corpo su una riga e quello attaccato. */
  new RegExp(String.raw`${DASH5}BEGIN ${ETICHETTA_PRIVATA}${DASH5}(?:(?:\r?\n|(?:\\r)?\\n)?(?:[A-Za-z0-9+/=]{1,16384}|[A-Za-z][A-Za-z-]{0,31}: [^\r\n\\]{0,128})(?=\r?\n|(?:\\r)?\\n|$|["'])){0,1024}`, 'gu'),
]);
/* Lo stesso blocco con gli a capo scritti da più barre: si AGGIUNGE alla lettura di prima, mai al suo posto (si prendeva un nome). */
const BLOCCO_A_PIU_BARRE = new RegExp(String.raw`${DASH5}BEGIN ${ETICHETTA_PRIVATA}${DASH5}(?:(?:\r?\n|(?:\\+r)?\\+n)?(?:[A-Za-z0-9+/=]{1,16384}|[A-Za-z][A-Za-z-]{0,31}: [^\r\n\\]{0,128})(?=\r?\n|(?:\\+r)?\\+n|$|["'])){0,1024}`, 'gu');
/* I NOMI di un segreto, in UN posto (cura gemella della 0.2.2, giro 3, giudice v1853 punto 2): li usano il valore dopo un nome nel
   testo, il campo JSON dentro un testo e il nome di un CAMPO (`nomeDiCampoSegreto`: la carta di un connettore nel nucleo e la carta
   «dal testo» nella pagina).
 * Giro 5 (revisore 1, ROSSO 4; giudice v1878, condizione 2), come Hermes E OLTRE:
 *   - come Hermes `agent/redact.py:748-761` (`_is_python_repr_secret_key`, suffisso letto senza maiuscole): la parola del segreto alla
 *     FINE del nome, anche attaccata (`clientsecret`, `dbpassword`, `githubtoken`); i nomi interi di Hermes (`:451`, `_JSON_KEY_NAMES`:
 *     `bearer`, `secret_value`, `raw_secret`, `secret_input`, `key_material`);
 *   - in più di Hermes: `passphrase`, `privatekey`/`private_key`, `cookie(s)`, i plurali `secrets`, `passwords`, `api_keys` (un
 *     `secrets: {db: …}` si oscura intero), i caratteri invisibili tolti prima di leggere il nome (`pass\u200bword` è `password`) e gli
 *     spazi ai lati;
 *   - ⛔ i nomi onesti restano leggibili perché la parola deve FINIRE il nome: `token_limit`, `password_hint`, `cookie_policy`,
 *     `secretary`; `tokens`, `max_tokens` sono contatori (il plurale di «token» non è nell'elenco); «key» da sola solo dopo `_` o `-`
 *     (`monkey`, `keyboard` restano). `cookie` è un segreto, `cookie_policy` no: è lo stesso confine di `token` e `token_limit`. */
const SUFFISSI_DI_SEGRETO = 'api[_-]?keys?|token|secrets?|passwords?|passwd|passphrase|private[_-]?keys?|credentials?|cookies?';
const NOMI_INTERI_DI_SEGRETO = 'pwd|bearer|secret[_-]?value|raw[_-]?secret|secret[_-]?input|key[_-]?material';
/* ⛔ Giro 5 (revisore 1, ROSSO 1): il riconoscitore era QUADRATICO. Guardava a sinistra solo `[A-Za-z0-9]`, quindi ripartiva dopo ogni
   «_» o «-» e rileggeva il resto del nome: 4 valori «a-»×50.000 costavano 2.821 ms. Ora un nome parte solo dove a sinistra non c'è un
   carattere da nome (`[A-Za-z0-9_-]`), i trattini in testa e i separatori doppi stanno DENTRO il nome, e ogni pezzo è «lettere poi
   separatori» (due classi disgiunte, un solo modo di dividere): ogni nome si legge una volta, lineare. Il motore di V8 senza
   ritorni indietro non copre gli sguardi a sinistra (proposta TC39 «linear matching», letta il 14/11/2026): la linearità sta nella forma. */
/* Nel TESTO la parola del segreto chiude un nome diviso da `_` o `-` (`DB_PASSWORD`, `x-api-key`), mai attaccata: misurato il 14/11 sullo
   stesso corpus (47.200 righe di codice e note), la forma attaccata oscurava `finestraToken = null`, `primoToken: {…}` in ogni riassunto. */
/* (0.2.4, blocco 1: la forma NOME_SEPARATO è sostituita dalle parole di `segretoNelNome`, sotto: stessa regola nel testo, parola in ogni punto) */
/* Il valore, la forma della base (0.2.1): fra virgolette fino alla virgoletta che chiude; senza la virgoletta che chiude si ferma a uno
   spazio, a `;` o a `,`, come un valore senza virgolette (Hermes `agent/redact.py:249`, `(\S+)`).
 * ⛔ Giro 6, strada stretta (revisore 1 dopo il giro 5, ROSSO 2; owner 14/11 17:03): la coda del giro 5 `(?:"|$)` prendeva tutto fino alla
 *   FINE del testo quando la virgoletta non chiude: `token="` seguito da un a capo nascondeva sulla carta il resto dell'argomento, senza il
 *   segno del taglio, e nel riassunto senza modello le azioni dopo. Torna il limite DICHIARATO del giro 3: di una password fra virgolette
 *   con spazi più lunga della finestra della carta resta in chiaro ciò che passa la prima parola (curato nella 0.2.3).
 * (nel testo libero non `credentials`: «credentials: see the docs» è prosa; come nome di campo sì)
 * ⛔ Giro 6: tornano i due nomi attaccati della base, `accessToken` e `authToken` (anche `_authToken=` di un `.npmrc`): il giro 5 li aveva
 *   persi, misurato sul corpus del giro 6 (`{ accessToken: accesso }`, `authToken: gettone`: oscurati nella base, in chiaro nel giro 5). */
/* (0.2.4, blocco 1: VALORE_DOPO_UN_NOME_DI_SEGRETO è sostituita da `oscuraValoriDopoUnNome`, sotto, con le stesse tre forme del valore) */
/* Giro 6 (revisore 1 dopo il giro 5, ROSSO 3): un valore sì/no (`true`, `false`, `yes`, `no`) sotto un nome che la BASE 0.2.1 non oscurava
   resta leggibile: `clear_cookies=true`, `include_secrets: true`, `list_api_keys: false`, i falsi positivi nati dai nomi nuovi del giro 5.
   Sotto un nome che la base oscurava già (`password: true`, `is_password: true`) resta oscurato come prima: nessun testo torna in chiaro.
   La regola della base è quella della pagina 0.2.1 (`carta-dal-testo.js`), letta sul nome com'è e col camelCase diviso. */
const VALORE_SI_NO = /^(?:true|false|yes|no)[)\]}]*$/iu;
const NOME_SEGRETO_DELLA_BASE = /(?:^|[_-])(?:api[_-]?key|access[_-]?token|auth[_-]?token|token|secret|password|passwd|pwd)$|[_-]key$/iu;
export function siNoLeggibile(nome, valore) {
  const siNo = typeof valore === 'boolean' || (typeof valore === 'string' && VALORE_SI_NO.test(valore));
  if (!siNo || typeof nome !== 'string') return false;
  return !nomeDellaBase(nome);
}
/* un nome che la base 0.2.1 oscurava già: sotto di lui niente torna in chiaro (nemmeno un `null`, 0.2.4 blocco 1) */
function nomeDellaBase(nome) {
  const n = nome.replace(INVISIBILI, '').trim();
  return NOME_SEGRETO_DELLA_BASE.test(n) || NOME_SEGRETO_DELLA_BASE.test(n.replace(/([a-z0-9])([A-Z])/gu, '$1_$2'));
}
/* Il campo JSON (o Python) dentro un testo con un valore SENZA virgolette, per un nome diviso da `_` o `-` (`"pin_password": 1234`).
 * ⛔ Giro 6, strada stretta (revisore 1 dopo il giro 5, ROSSO 1): il campo col valore FRA virgolette del giro 5 (CAMPO_TRA_VIRGOLETTE, la
 *   forma di Hermes `agent/redact.py:451-456` col riferimento all'indietro sulle barre) è tolto: su una scala di campi `\\…\"password\\…\":
 *   \\…\"x` con le barre che calano rileggeva la riga per ogni campo (~D³): 37,6 ms su una finestra della carta, ~10 s su 246 KB letti dal
 *   telefono. Un `{"password": "…"}` dentro un testo torna come nella base: in chiaro, limite dichiarato curato nella 0.2.3. Questa forma
 *   parte solo dalla prima barra di una fila e il nome si legge una volta: lineare. */
/* Il nome di un campo di argomenti è già un nome di segreto: il valore si oscura intero, qualunque forma abbia (Hermes
   `tools/mcp_tool_handlers.py:87` `_mask_secret_fields`, che usa `agent/redact.py:462-503` `is_secret_field_name`). Per un campo,
   come Hermes, anche `authorization`; il camelCase si legge come `_` (`clientSecret` = `client_Secret`). */
const NOME_DI_CAMPO_SEGRETO = new RegExp(`(?:${SUFFISSI_DI_SEGRETO}|authorization)$|(?:^|[_-])(?:${NOMI_INTERI_DI_SEGRETO})$|[_-]key$`, 'iu');
const INVISIBILI = /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}]/gu;
/*
 * ⛔ 0.2.4, blocco 1 (voci 1, 3, 4; limiti noti della 0.2.3 «A field named `tokens` is read as a counter», «names with a number after the
 *   secret word, such as `DB_PASSWORD_2`», «the short name `pass`», e della 0.2.2 «`password_confirmation` or `apiKeyValue`»). La parola
 *   del segreto si cerca in QUALUNQUE punto del nome, a confine di parola, come Hermes `agent/redact.py:374-396`
 *   (`_has_word_bounded_keyword`: bordo, non-lettera o camelCase; una «s» finale assorbita). In più di Hermes, che tiene leggibili i nomi
 *   «dato» solo per suffisso (`:748-761`, TOKEN_COUNT, PASSWORD_POLICY, SECRET_NAME): una parola-DATO in qualunque punto DOPO la parola del
 *   segreto la rende un dato sul segreto (`password_hint`, `token_limit`, `secret_name`, `password_min_length`, `token_type`), mai il segreto.
 *   Le parole si leggono una volta, da destra: lineare anche su un nome di 100.000 caratteri.
 * ⛔ `tokens` al plurale è AMBIGUO (un contatore o una lista di gettoni): dopo `access_`, `refresh_`, `id_`… è un segreto; dopo `max_`,
 *   `total_`, `prompt_`… un contatore; da solo decide il VALORE, come Hermes per i nomi ambigui (`_looks_like_opaque_credential`, `:404`):
 *   un numero, un testo di sole cifre, una lista di numeri o un oggetto (si scende: `usage: {tokens: 12}`) restano leggibili, il resto no.
 *   `pass` è un segreto come nome di un campo; nel TESTO, da solo, è ambiguo allo stesso modo («pass: 3, fail: 0» è il conto di una prova).
 */
const PAROLE_DI_SEGRETO = new Set(['password', 'passwords', 'passwd', 'passphrase', 'passphrases', 'pwd', 'pass', 'secret', 'secrets', 'token',
  'credential', 'credentials', 'cookie', 'cookies', 'authorization', 'bearer', 'apikey', 'apikeys', 'privatekey', 'privatekeys',
  'pgpassword', 'accesstoken', 'accesstokens', 'authtoken', 'authtokens', 'keymaterial', 'secretvalue', 'rawsecret', 'secretinput']);
/* nel testo libero «credentials: see the docs» e «Authorization: …» sono prosa (la forma `Bearer` ha la sua regola) */
const SOLO_NEI_CAMPI = new Set(['credential', 'credentials', 'authorization']);
const PAROLE_DATO = new Set(['policy', 'policies', 'hint', 'hints', 'limit', 'limits', 'length', 'len', 'count', 'counts', 'name', 'names', 'type',
  'types', 'kind', 'enabled', 'disabled', 'required', 'min', 'max', 'minimum', 'maximum', 'expiry', 'expires', 'expiration', 'expire', 'expired',
  'ttl', 'timeout', 'url', 'uri', 'path', 'file', 'filename', 'dir', 'folder', 'field', 'fields', 'label', 'prompt', 'mode', 'format', 'version',
  'id', 'ids', 'rule', 'rules', 'strength', 'size', 'header', 'param', 'endpoint', 'pattern', 'regex', 'rate', 'through', 'domain', 'secure',
  'samesite', 'httponly', 'manager', 'store', 'helper', 'provider', 'source', 'env', 'var', 'scope', 'scopes', 'used', 'remaining', 'budget',
  'usage', 'index', 'prefix', 'suffix', 'location']);
const PRIMA_DI_GETTONI_SEGRETI = new Set(['access', 'auth', 'refresh', 'id', 'session', 'bearer', 'api', 'oauth', 'csrf', 'xsrf', 'personal', 'device']);
const PRIMA_DI_UN_CONTATORE = new Set(['max', 'min', 'total', 'prompt', 'completion', 'input', 'output', 'cached', 'cache', 'reasoning', 'num',
  'number', 'used', 'remaining', 'context', 'response', 'request', 'thinking', 'budget', 'estimated', 'batch', 'chunk', 'per', 'count']);
const SEPARA_PAROLE = /[^a-z0-9]+|(?<=[a-z])(?=[0-9])|(?<=[0-9])(?=[a-z])/u;
/* Giro 2 (revisore, giallo 3, rumore; decisione 375): cinque nomi che tengono un COMANDO o un PERCORSO, non il segreto (`token_command:
   "gh auth token"`, `secret_mount: "/run/secrets"`, `cookie_jar: "/tmp/cookies.txt"`): leggibili, come lo erano nella 0.2.3. Solo queste
   coppie esatte, non le parole da sole: `secret_json` o `token_mount` restano segreti. Il valore passa comunque dalle forme dei segreti. */
const COPPIE_DATO = new Set(['token command', 'password command', 'secret mount', 'credentials json', 'cookie jar']);
/* true: un segreto; 'contatore': decide il valore; false: un nome onesto. `campo`: il nome di un campo (camelCase diviso, anche le parole
   che nel testo libero sono prosa); altrimenti un nome scritto in un testo (solo `_` e `-` dividono: `finestraToken = null` resta). */
function segretoNelNome(nome, campo) {
  const pulito = nome.replace(INVISIBILI, '').trim();
  const parole = (campo ? pulito.replace(/([a-z0-9])([A-Z])/gu, '$1_$2') : pulito).toLowerCase().split(SEPARA_PAROLE).filter(Boolean);
  let datoDopo = false;
  let ambiguo = false;
  for (let i = parole.length - 1; i >= 0; i -= 1) {
    const p = parole[i];
    if (PAROLE_DATO.has(p)) { datoDopo = true; continue; }
    if (datoDopo) continue;
    if (i + 1 < parole.length && COPPIE_DATO.has(`${p} ${parole[i + 1]}`)) { datoDopo = true; continue; }
    const prima = i > 0 ? parole[i - 1] : null;
    if (p === 'tokens') {
      if (prima !== null && PRIMA_DI_GETTONI_SEGRETI.has(prima)) return true;
      if (prima === null || !PRIMA_DI_UN_CONTATORE.has(prima)) ambiguo = true;
      continue;
    }
    if ((p === 'key' || p === 'keys') && (prima !== null || parole[i + 1] === 'material')) return true;
    if (!PAROLE_DI_SEGRETO.has(p) || (!campo && SOLO_NEI_CAMPI.has(p))) continue;
    if (p === 'pass' && !campo && parole.length === 1) { ambiguo = true; continue; }
    return true;
  }
  return ambiguo ? 'contatore' : false;
}
/* un valore che un contatore può avere: un numero, un testo di sole cifre, una lista di numeri, un oggetto (lo si scende) */
const CIFRE = /^\s*-?\d[\d_.,]*\s*$/u;
function valoreDaContatore(valore) {
  if (typeof valore === 'number' || typeof valore === 'bigint') return true;
  if (typeof valore === 'string') return CIFRE.test(valore);
  if (Array.isArray(valore)) return valore.every((x) => typeof x === 'number' || (typeof x === 'string' && CIFRE.test(x)));
  return valore !== null && typeof valore === 'object';
}
export function nomeDiCampoSegreto(chiave) {
  if (typeof chiave !== 'string') return false;
  return NOME_DI_CAMPO_SEGRETO.test(chiave.replace(INVISIBILI, '').trim().replace(/([a-z0-9])([A-Z])/gu, '$1_$2')) || segretoNelNome(chiave, true) === true;
}
/** Il valore di questo campo si mostra «[redacted]»? Il nome, e per un nome ambiguo (`tokens`) il valore; un vuoto e un sì/no onesto mai. */
export function campoSegreto(nome, valore) {
  if (typeof nome !== 'string' || valore === null || valore === undefined || valore === '' || siNoLeggibile(nome, valore)) return false;
  if (nomeDiCampoSegreto(nome)) return true;
  return segretoNelNome(nome, true) === 'contatore' && !valoreDaContatore(valore);
}
/*
 * Il valore dopo un nome dentro un TESTO (voci 3 e 4): UN lettore lineare al posto delle due forme di prima (CAMPO_TRA_VIRGOLETTE_NUDO e
 *   VALORE_DOPO_UN_NOME_DI_SEGRETO). Due candidati: un nome fra virgolette, anche protette (`"password": …`, `\"api_key\": \"…\"`, la stessa
 *   fila di barre per nome e valore come Hermes `agent/redact.py:456`), letto come nome di CAMPO; o un nome nudo seguito da `:` o `=`, letto
 *   come nome nel testo. Il candidato parte solo dove la fila di barre o il nome comincia (sguardo a sinistra), il nome ha un tetto di 256 e
 *   la decisione la prende `segretoNelNome`: ogni carattere si legge un numero limitato di volte. Un nome onesto non consuma il suo valore:
 *   la lettura riprende dopo i due punti, così `foo: password=x` oscura `x`.
 * Il valore: fra virgolette fino a quella che chiude (con la stessa fila di barre); un oggetto o una lista fino alla parentesi che li chiude
 *   (`secrets: { db: … }`, entro 16.384 caratteri; le coppie si trovano UNA volta per testo, con una pila); altrimenti, come nella base, fino
 *   a uno spazio, `;` o `,` (un valore che non chiude nasconde la sua parola e il resto della riga resta: G6-R2).
 */
const CANDIDATO_DI_NOME = /(?<!\\)(\\*)(["'])([A-Za-z0-9_-]{1,256})\1\2(\s*:\s*)|(?<![A-Za-z0-9_-])([A-Za-z0-9_-]{1,256})(?![A-Za-z0-9_-])(\s*[:=]\s*)/gu;
const TETTO_DEL_VALORE = 16_384;
/* un valore che non c'è (`null` di JSON, `None` di Python, `undefined`) non è un segreto: resta, e il JSON resta JSON (G7-M-04) */
const VALORE_NULLO = /^(?:null|none|undefined|nil)[)\]},]*$/iu;
const PAROLA_DEL_VALORE = /[^\s;,]+/uy;
const PAROLA_DEL_VALORE_JSON = /[^\s,;}\]]+/uy;
function coppieDiParentesi(testo) {
  const chiude = new Int32Array(testo.length).fill(-1);
  const pile = { '{': [], '[': [] };
  for (let i = 0; i < testo.length; i += 1) {
    const c = testo[i];
    if (c === '{' || c === '[') pile[c].push(i);
    else if (c === '}' && pile['{'].length) chiude[pile['{'].pop()] = i;
    else if (c === ']' && pile['['].length) chiude[pile['['].pop()] = i;
  }
  return chiude;
}
function oscuraValoriDopoUnNome(testo, soloSeSembraUnSegreto = false) {
  let fuori = '';
  let da = 0;
  let coppie = null;
  CANDIDATO_DI_NOME.lastIndex = 0;
  for (let m = CANDIDATO_DI_NOME.exec(testo); m !== null; m = CANDIDATO_DI_NOME.exec(testo)) {
    const virgolettato = m[3] !== undefined;
    const nome = virgolettato ? m[3] : m[5];
    const inizio = m.index + m[0].length;
    const esito = segretoNelNome(nome, virgolettato);
    CANDIDATO_DI_NOME.lastIndex = inizio;
    if (esito === false || inizio >= testo.length) continue;
    const chiusura = virgolettato ? `${m[1]}${m[2]}` : null;
    let fine = -1;
    let dentro = null; // un valore fra virgolette protette tiene le sue virgolette
    const c = testo[inizio];
    if (chiusura !== null && testo.startsWith(chiusura, inizio)) {
      /* la virgoletta che chiude si cerca SOLO entro il tetto (una finestra, non il resto del testo): sulla scala di barre che calano del
         revisore del giro 6 la ricerca senza tetto rileggeva il testo per ogni campo (1 MB: 189 ms) */
      const da0 = inizio + chiusura.length;
      const j = testo.substring(da0, da0 + TETTO_DEL_VALORE).indexOf(chiusura);
      if (j !== -1) { fine = da0 + j + chiusura.length; dentro = chiusura; }
    } else if (chiusura === null && (c === '"' || c === "'")) {
      const j = testo.indexOf(c, inizio + 1);
      if (j !== -1) fine = j + 1;
    } else if (c === '{' || c === '[') {
      coppie ??= coppieDiParentesi(testo);
      const j = coppie[inizio];
      if (j !== -1 && j - inizio <= TETTO_DEL_VALORE) fine = j + 1;
    }
    if (fine === -1) { // un valore senza virgolette, o che non chiude: la sua parola, come nella base
      const parola = virgolettato ? PAROLA_DEL_VALORE_JSON : PAROLA_DEL_VALORE;
      parola.lastIndex = inizio;
      if (!parola.test(testo)) continue;
      fine = parola.lastIndex;
    }
    const valore = dentro !== null ? testo.slice(inizio + dentro.length, fine - dentro.length) : testo.slice(inizio, fine);
    if (valore === '' || eGiaCoperto(valore) || (VALORE_NULLO.test(valore) && !nomeDellaBase(nome)) || siNoLeggibile(nome, valore) || (esito === 'contatore' && CIFRE.test(valore.replace(/^["']|["']$/gu, ''))) || (soloSeSembraUnSegreto && !valoreCheSembraUnSegreto(valore, nome, dentro !== null || c === '"' || c === "'"))) continue;
    fuori += testo.slice(da, inizio) + (dentro !== null ? `${dentro}${SEGRETO_OSCURATO}${dentro}` : SEGRETO_OSCURATO);
    da = fine;
    CANDIDATO_DI_NOME.lastIndex = fine;
  }
  return da === 0 ? testo : fuori + testo.slice(da);
}
/* Cura gemella della 0.2.2, giro 7 (revisore della pagina, punto 1; revisore 3, ROSSO 1): le maschere della carta di un connettore
   (`argomentiPerLaCarta`, talosHarness.mjs) su un valore intero, senza tagli, per chi MOSTRA degli argomenti fuori da quella carta: la riga
   dell'attrezzo nella conversazione, la carta della chiamata scritta come testo, la riga del terminale. Scende negli oggetti e nelle liste
   a ogni profondità: un nome di segreto con un valore non vuoto diventa «[redacted]» (un sì/no sotto un nome che la base non oscurava
   resta, `siNoLeggibile`), ogni testo e ogni nome passano da `oscuraFormeDiSegreto`. Come Hermes `tools/mcp_tool_handlers.py:89-93`
   (`_mask_secret_fields`, ricorsivo su dict e list). Un nome che dopo l'oscuramento ripete uno già scritto prende «(2)», come sulla
   carta. Oltre 64 livelli il resto è «…» (si legge, non si esplora; la carta ne mostra 8). Sempre un oggetto NUOVO.
 * ⛔ Giro 8 (revisore 1 dopo il giro 7, ROSSO H2 e oggetto condiviso; owner 14/11 23:49, giudice v1917-v1920): un BILANCIO di lavoro unico
 *   per chiamata. Prima il «(n)» si cercava da 2 per ogni nome (369 KB di nomi uguali dopo l'oscuramento: 77 s sulla riga, la base 5,3 ms) e
 *   un figlio condiviso si visitava una volta per strada (22 livelli 95 s, 30 livelli la memoria finita). Ora:
 *   - il «(n)» riparte da dove era arrivato per quel nome (una mappa per oggetto): lineare;
 *   - ogni nodo visitato costa 1 (ogni valore e ogni nome), ogni carattere di un testo o di un nome costa 1. Tetti: 10.000 nodi e 1.000.000
 *     di caratteri. Perché: è lavoro, non ciò che si vede (la riga mostra un valore oltre 400 caratteri chiuso, la carta tutto); un milione
 *     tiene intero il caso di 1 MB già misurato sulla carta (28,7 ms), 10.000 nodi sono cento volte la carta da 100 valori. Hermes mostra
 *     1.200 caratteri e oscura una finestra di 4 volte (`tools/mcp_tool_handlers.py:78`, `:105-108`), DeepSeek ne mostra 20.000
 *     (`JsonBlock.tsx:6`): noi oscuriamo ciò che si vede, intero, e il bilancio taglia solo un argomento molto più grande;
 *   - ⛔ oltre il tetto si ferma e scrive «…» (riga 8 del giudice, v1920: il taglio crea un valore tronco): un testo o un nome che non sta
 *     INTERO nel bilancio non si mostra a pezzi, diventa «…» tutto, come un valore ancora aperto. Un segreto riconosciuto dalla FORMA vuole
 *     il token intero: un pezzo tagliato lo mostrerebbe a metà. Dopo il taglio, in un oggetto o in una lista una voce «…» dice che il
 *     resto non c'è. Entro i tetti l'uscita è quella di prima, senza «…».
 *   Per le prove il bilancio si passa (`{ nodi, caratteri }`); i chiamanti non lo passano. */
const PROFONDITA_DA_MOSTRARE = 64;
export const TETTO_NODI_DA_MOSTRARE = 10_000;
export const TETTO_CARATTERI_DA_MOSTRARE = 1_000_000;
const TAGLIATO = '…';
/* Rilettura avversaria, ALTO 1: di base anche il comando si copre intero (righe dell attività del PC e della CLI). La forma «solo la
   chiave» si chiede con `comandi: true`, solo per la carta. */
export function oscuraPerStruttura(valore, { nodi = TETTO_NODI_DA_MOSTRARE, caratteri = TETTO_CARATTERI_DA_MOSTRARE, ricorda = false, comandi = false } = {}) {
  return scendi(valore, 0, { nodi, caratteri, comandi, finito: false, oscura: ricorda ? oscuraFormeDiSegretoRicordando : oscuraFormeDiSegreto });
}
/* spende dal bilancio, o lo chiude: dopo il primo no, tutto è «…» */
function spendi(bilancio, caratteri) {
  if (bilancio.finito || bilancio.nodi < 1 || caratteri > bilancio.caratteri) { bilancio.finito = true; return false; }
  bilancio.nodi -= 1;
  bilancio.caratteri -= caratteri;
  return true;
}
function metti(fuori, nome, valore) {
  Object.defineProperty(fuori, nome, { value: valore, enumerable: true, writable: true, configurable: true });
}
/* il primo nome libero: il nome com'è, poi «(2)», «(3)»… ripartendo da dove si era arrivati per quel nome */
function nomeLibero(fuori, prossimo, nome) {
  if (!Object.hasOwn(fuori, nome)) return nome;
  let n = prossimo.get(nome) ?? 2;
  while (Object.hasOwn(fuori, `${nome}(${n})`)) n += 1;
  prossimo.set(nome, n + 1);
  return `${nome}(${n})`;
}
function scendi(valore, profondita, bilancio, comando = false) {
  if (!spendi(bilancio, typeof valore === 'string' ? valore.length : 0)) return TAGLIATO;
  // La memoria delle righe contiene solo la forma larga. Mai riusarla sul comando o viceversa.
  if (comando && typeof valore === 'string') return oscuraFormeDiSegreto(valore, { soloLaChiave: true });
  // Reperto E: la riga d attività del PC legge il comando con lo stesso lettore di parole della carta, poi la forma larga.
  // La seconda passata legge un testo già coperto, dove un nome o l inizio di un valore può non esserci più: resta coperto anche ciò che coprono le due passate senza viste
  // e le credenziali lette sul testo di partenza (non i nomi: coprirebbero il comando accodato, «X_TOKEN="a"&echo ok»).
  if (comando === null && typeof valore === 'string') {
    const prima = comandoPerIlRegistro(valore), oggi = bilancio.oscura(prima), { letto } = testoLetto(valore);
    const dueVolte = oscuraComeScritto(oscuraComandoComeScritto(valore, undefined, 'evento', false), false);
    return piuCoperto(letto, piuCoperto(letto, oggi, dueVolte), oscuraCredenzialiDegliStrumenti(letto));
  }
  if (typeof valore === 'string') return bilancio.oscura(valore);
  if (valore === null || typeof valore !== 'object') return valore;
  if (profondita >= PROFONDITA_DA_MOSTRARE) return TAGLIATO;
  if (Array.isArray(valore)) {
    const fuori = [];
    for (const x of valore) {
      if (bilancio.finito) { if (fuori.at(-1) !== TAGLIATO) fuori.push(TAGLIATO); break; } // un «…» solo: il valore tagliato lo dice già
      fuori.push(scendi(x, profondita + 1, bilancio));
    }
    return fuori;
  }
  const fuori = {};
  const prossimo = new Map();
  for (const [k, x] of Object.entries(valore)) {
    if (!spendi(bilancio, k.length)) { metti(fuori, nomeLibero(fuori, prossimo, TAGLIATO), TAGLIATO); break; }
    const nome = nomeLibero(fuori, prossimo, bilancio.oscura(k));
    const segreto = campoSegreto(k, x); // 0.2.4 blocco 1: anche `tokens` con un valore che non è un contatore
    metti(fuori, nome, segreto ? SEGRETO_OSCURATO : scendi(x, profondita + 1, bilancio, profondita === 0 && eIlComando(k) ? (bilancio.comandi || null) : false));
  }
  return fuori;
}
/* Giro 8: le forme con la «g» costruite UNA volta (prima ogni testo ne costruiva 17: su 10.000 nomi corti era metà del costo). `replace`
   con una espressione globale riparte sempre da 0 (lastIndex azzerato dalla specifica), quindi condividerle non cambia niente. */
const FORME_GLOBALI = Object.freeze(FORME_DI_SEGRETO.map((forma) => new RegExp(forma.source, `${forma.flags}g`)));
/*
 * 0.2.4, blocco 1, voce 5 (L 1: «la maschera si rifà sull'oggetto intero a ogni pezzo», +0,72 ms per fotogramma a 10 KB): INCREMENTALE.
 *   Mentre gli argomenti arrivano, ogni testo già CHIUSO è identico da un fotogramma all'altro e ripassava dalle 17 forme ogni volta. Il
 *   risultato (la funzione è pura) si ricorda per i testi di almeno 64 caratteri: al fotogramma dopo costa una ricerca nella mappa e ripassa
 *   dalle forme solo il pezzo nuovo. Tetti: 512 testi e 4 milioni di caratteri in tutto, poi si dimentica il più vecchio. Solo per la riga
 *   che arriva (`oscuraPerStruttura(…, { ricorda: true })`, `leggiArgomentiDellaRiga`): `oscuraFormeDiSegreto` resta senza memoria, così le
 *   misure di tempo dei giri 5-8 misurano sempre il lavoro vero.
 */
const MEMORIA_MINIMO = 64;
const MEMORIA_VOCI = 512;
const MEMORIA_CARATTERI = 4_000_000;
const memoria = new Map();
let caratteriInMemoria = 0;
export function oscuraFormeDiSegretoRicordando(testo) {
  if (typeof testo !== 'string' || testo.length < MEMORIA_MINIMO || testo.length > MEMORIA_CARATTERI / 4) return oscuraFormeDiSegreto(testo);
  const ricordato = memoria.get(testo);
  if (ricordato !== undefined) return ricordato;
  const fuori = oscuraFormeDiSegreto(testo);
  memoria.set(testo, fuori);
  caratteriInMemoria += testo.length + fuori.length;
  while (memoria.size > MEMORIA_VOCI || caratteriInMemoria > MEMORIA_CARATTERI) {
    const [vecchio, suo] = memoria.entries().next().value;
    memoria.delete(vecchio);
    caratteriInMemoria -= vecchio.length + suo.length;
  }
  return fuori;
}
/* `dubbio: false`: chi rilegge un testo già coperto dal nucleo (il frontend) non aggiunge l avviso di dubbio; lo mette solo il nucleo,
   che legge il comando originale (giro 3, P029-01). */
export function oscuraFormeDiSegreto(testo, { soloLaChiave = false, shell, dubbio = true } = {}) {
  if (soloLaChiave && typeof testo === 'string' && testo !== '') return oscuraComando(testo, shell, 'carta', dubbio);
  return oscura(testo, false);
}
/*
 * Revisione avversaria dell'eb43a9623 (BASSO, 11/12/2026): per la PROSA che si conserva (una memoria), il valore dopo un nome di segreto
 *   si oscura solo se ha la forma di un segreto: senza spazi, almeno 8 caratteri, non una parola (solo lettere, fino a 15). «the secret:
 *   always run tests first», «Use token: Bearer flow», «DB_PASSWORD=env var» restano; «DB_PASSWORD=Hunter2Hunter2» no. Come Hermes, che
 *   per i nomi ambigui guarda la forma del valore (`agent/redact.py:445-457`, `_looks_like_opaque_credential`) e oscura `KEY=valore`
 *   solo per un valore senza spazi (`:230`, `(\S+)`). Le forme delle chiavi vere (sk-, ghp_, Bearer lungo, PEM, credenziali in un
 *   indirizzo) si oscurano sempre.
 * Revisione avversaria del 2109b946f (R8): una frase segreta fra virgolette, con gli spazi («password: "correct horse battery staple"»),
 *   restava in chiaro. Ora un valore FRA VIRGOLETTE di almeno 8 caratteri, anche con gli spazi, si oscura dopo un nome di password
 *   (pass, pwd) o un nome composto (`DB_PASSWORD`, `api_key`, `apiKey`); dopo un nome semplice e ambiguo («the secret: "keep the
 *   main branch green"») resta, perché lì è prosa. Limite dichiarato: un valore di meno di 8 caratteri, o senza virgolette con gli spazi,
 *   o di sole lettere dopo un nome resta in chiaro.
 */
export function oscuraFormeDiSegretoNellaProsa(testo) {
  return oscura(testo, true);
}
const PAROLA_COMUNE = /^\p{L}[\p{L}'-]{0,14}$/u;
const NOME_DI_PASSWORD = /pass|pwd/iu;
const NOME_COMPOSTO = /[_-]|[a-z][A-Z]/u;
function valoreCheSembraUnSegreto(valore, nome = '', fraVirgolette = false) {
  const v = valore.replace(/^["']|["']$/gu, '');
  if (v.length < 8) return false;
  if (fraVirgolette && /\s/u.test(v)) return NOME_DI_PASSWORD.test(nome) || NOME_COMPOSTO.test(nome); // una frase segreta fra virgolette
  return !/\s/u.test(v) && !PAROLA_COMUNE.test(v);
}
/*
 * rev5-7 (publish guard receipt): the credentials that the publishing tools take on the command line. A PyPI token (`pypi-…`, everywhere),
 *   an `Authorization: basic|bearer|token …` header value (`git -c http.extraHeader=…`), and, in a command segment that names one of these
 *   tools, the value after `--token`, `--password`, `--api-key`, `--pat`, `--otp` (…), and the short ones of CORTE_PER_STRUMENTO: `-p`
 *   (twine upload, poetry/uv publish, maturin, vsce, ovsx, oras; docker, podman, buildah, skopeo, helm, crane, regctl only in a `login`
 *   segment), `-t` (uv publish), `-k` (dotnet nuget, nuget), `--key` (gem).
 *   Not in the prose mode (a memory), where these words are ordinary text; the PyPI shape is. Declared limits: an attached short value
 *   (`-pSECRET`) and the streaming tail (`INIZI_DI_FORMA` does not hold back a `pypi-` start).
 * rev6 (11/12): also the token after `cargo login`; `--creds`, `--src-creds`, `--dest-creds` (skopeo, podman, buildah), `--auth`,
 *   `--http-password`, `--proxy-password`; `hatch publish -a`, `pdm publish -P`, `curl -u|-U|--user|--proxy-user`; the value of a
 *   secret key after `npm|pnpm|yarn|bun config set` (`//host/:_authToken`, `_auth`, `_password`) and the password after `poetry config
 *   http-basic.<repo> <user>`; a `-P`/`-D` build property or an `ORG_GRADLE_PROJECT_` variable whose name says secret
 *   (`-PsigningPassword=…`); `--token` of vercel, netlify, firebase. Hermes agent/redact.py:246 (CLI secret flags) and :283 (`name=value` by a
 *   secret name) redact the same way.
 *   `docker run -p 8080:80` and `uv -p 3.12` stay as they are. Declared limit: `cargo login` also hides a registry name.
 * rev7-M1 (11/12): curl `-u`/`-U` at the end of a short cluster or with the value attached (`-su`, `-kubob:..`, `-fsSU`); a build
 *   property after `-P`/`-D` with a space and after `--project-prop`/`--system-prop` (`=` or a space); `vercel -t`. Hermes
 *   (hermes-agent-2026-10-22/agent/redact.py:269-275) masks a namespaced secret `key=value` wherever it stands, the gradle flag
 *   included; no Hermes clone has a curl short-cluster rule (2026-12-02 neither), so that one is ours.
 */
const PYPI_GLOBALE = new RegExp(`(?<![${T}])pypi-[A-Za-z0-9_-]{32,1024}(?![${T}])`, 'gu');
const AUTORIZZAZIONE = /(authorization\s{0,16}:\s{0,16}(?:basic|bearer|token|digest)\s{1,16})([^\s"';]{1,4096})/giu;
const STRUMENTI_CON_CREDENZIALI = /(?<![\w.-])(twine|poetry|uv|hatch|pdm|maturin|flit|cargo|gem|docker|podman|buildah|skopeo|helm|oras|crane|regctl|vsce|ovsx|dotnet|nuget|deno|jsr|glab|npm|pnpm|yarn|bun|vercel|netlify|ntl|firebase|curl|wget|mariadb[\w-]*|mysql[\w-]*|hydra|medusa|smbclient|rpcclient|smbmap|crackmapexec|netexec|nxc|wpscan|nmap|sshpass|evil-winrm|xfreerdp3?|wfreerdp|sdl-freerdp3?|ldapsearch|ldapmodify|ldapadd|ldapdelete|ldapwhoami|ldappasswd|snmpwalk|snmpbulkwalk|snmpget|snmpset|msfconsole|sqlmap|redis-cli|enum4linux(?:-ng)?|rdesktop|ncrack|kerbrute|ssh-keygen|openssl|gpg2?|7z[ar]?|zip|unzip|impacket-[a-z0-9-]{1,40}|(?:psexec|smbexec|wmiexec|dcomexec|atexec|secretsdump|mssqlclient|gettgt|getst|getuserspns|getnpusers|lookupsid|smbclient)\.py)(?:\.exe|\.cmd)?(?![\w.-])/giu;
/* giro 6: tutti i client di mysql e mariadb (mysqlsh, mysqlbinlog, mysql_upgrade, mariadb-backup...) leggono -p attaccato,
   anche in un gruppo di opzioni senza argomento (-Bp), e mysql può arrivare da una variabile (M=mysql; $M -p...) */
const DELLA_FAMIGLIA_MYSQL = (strumento) => /^(?:mysql|mariadb)/u.test(strumento);
/* rev10-R: a shell word as the shells read it: a here-string `@'..'@`/`@".."@`, `$'..'` with its `\'`, double quotes with `\"` or
   `` `" ``, single quotes, and outside quotes an escaped character (`\;`, `` `; ``, `^&`); a quote spans lines. Where bash and PowerShell
   read an escape differently the longer reading wins: more is hidden, never less (Hermes `approval/detection/git_options.py:41` reads a
   quoted string as one atom with `\\[\s\S]` inside, `:45-52` joins the escaped characters to the word) */
/* rev11: `$(..)` (one level nested) is one piece of the word: `-p $(echo S)` hides all of it */
/* Giro 3: dentro $( e ${ gli apici contano, $(echo ")") e ${X:-"}"} si chiudono dopo l apice e non prima */
const PEZZO_DI_SHELL = `\\$\\((?:"(?:\\\\[\\s\\S]|[^"\\\\])*"|'[^']*'|[^()"']|\\([^()]*\\))*\\)?|\\$\\{(?:"[^"]*"|'[^']*'|[^{}"'])*\\}?|@'\\r?\\n[\\s\\S]*?(?:\\n'@|$)|@"\\r?\\n[\\s\\S]*?(?:\\n"@|$)|\\$'(?:\\\\[\\s\\S]|[^'\\\\])*'?|"(?:[\\\\\`][\\s\\S]|[^"\\\\\`])*"?|'[^']*'?|[\\\\\`^][\\s\\S]?`;
const VALORE_DI_OPZIONE = `((?:${PEZZO_DI_SHELL}|[^\\s"'\\\\\`^;&|])+)`;
const NOME_OPZIONE_LUNGA = /(?<![\w-])(--(?:token|password|pass|api-key|apikey|auth-token|api-token|pat|registry-token|otp|creds|src-creds|dest-creds|auth|http-password|proxy-password)|-apikey)/iu;
const OPZIONE_LUNGA = new RegExp(`${NOME_OPZIONE_LUNGA.source}(=|\\s+)${VALORE_DI_OPZIONE}`, 'giu');
/* rev6-M1: a build property with a secret in its name, in any command (`gradle -PsigningPassword=..`, `mvn -Dserver.apiToken=..`,
   `java -DkeyStorePassword=..`, `ORG_GRADLE_PROJECT_signingPassword=..`); a yes/no or an empty value stays readable */
const NOME_PROPRIETA = /(?<![\w.-])(-[PD]\s{0,16}|--(?:project|system)-prop(?:=|\s{1,16})|ORG_GRADLE_PROJECT_)([A-Za-z_][\w.-]{0,255})=/u;
const PROPRIETA_DI_COSTRUZIONE = new RegExp(NOME_PROPRIETA.source + VALORE_DI_OPZIONE, 'gu');
const proprietaSegreta = (nome, valore) => segretoNelNome(nome, true) === true
  && !/^["']?(?:true|false|yes|no|on|off|null|none)?["']?$/iu.test(valore);
const oscuraLaProprieta = (tutto, prefisso, nome, valore) => proprietaSegreta(nome, valore) ? `${prefisso}${nome}=${SEGRETO_OSCURATO}` : tutto;
/* rev6-M1: the values that a tool takes by position: everything after `cargo login` (a registry name included: more is safer), and
   after a secret key of `npm|pnpm|yarn|bun|poetry config|set` (`//r/:_authToken`, `//r/:_auth`, `npmAuthToken`, `pypi-token.x`);
   `poetry config http-basic.<repo> <user> <password>` keeps the user */
function oscuraPosizionali(segmento, carta = null) {
  const pezzi = segmento.split(/(\s+)/u);
  let strumento = null, configura = false, segreto = false, salta = 0, pos = 0;
  for (let i = 0; i < pezzi.length; i += 2) {
    if (i > 0) pos += pezzi[i - 2].length + pezzi[i - 1].length;
    if (carta && i > 0 && A_CAPO.test(pezzi[i - 1])) break;
    const n = pezzi[i].replace(/^["']|["']$/gu, '');
    const basso = n.toLowerCase().replace(/^.*[\\/]/u, '').replace(/\.(?:exe|cmd)$/u, '');
    if (n === '') continue;
    if (segreto) {
      if (carta && strumento === 'cargo' && n === '--registry') { salta = 1; continue; }
      if (n.startsWith('-') || (salta -= 1) >= 0) continue;
      if (carta) {
        // In una carta la posizione identifica un solo valore. Il seguito può già essere un comando.
        const stato = statoApici(segmento, carta)(pos);
        const fine = fineLetterale(segmento, pos, carta, stato);
        const intero = valoreConSostituzioni(segmento, pos, fine, carta, stato);
        if (intero) return segmento.slice(0, pos) + intero.coperto + segmento.slice(intero.fine);
        return fine > pos ? segmento.slice(0, pos) + coperto(segmento.slice(pos, fine), carta) + segmento.slice(fine) : segmento;
      }
      pezzi[i] = SEGRETO_OSCURATO;
      continue;
    }
    if (strumento === null) { if (/^(?:cargo|npm|pnpm|yarn|bun|poetry)$/u.test(basso)) strumento = basso; continue; }
    if (strumento === 'cargo') { segreto = basso === 'login'; continue; }
    if (basso === 'config' || basso === 'set') { configura = true; continue; }
    if (!configura) continue;
    if (basso.startsWith('http-basic.')) { segreto = true; salta = 1; }
    else segreto = /:_auth$/u.test(basso) || segretoNelNome(n, true) === true;
  }
  return pezzi.join('');
}
/* the short options that carry a credential, per tool, with the word the segment must also hold (`null`: any segment); `uv -p` is
   otherwise `--python`, `docker run -p` a port */
const ALLA_PAROLA = (parola) => new RegExp(`(?<![\\w-])(?:${parola})(?![\\w-])`, 'iu');
const LOGIN = ALLA_PAROLA('login');
const CORTE_PER_STRUMENTO = Object.freeze({ twine: [['-p'], ALLA_PAROLA('upload|register')], poetry: [['-p'], ALLA_PAROLA('publish')],
  uv: [['-p', '-t'], ALLA_PAROLA('publish')], maturin: [['-p'], ALLA_PAROLA('upload|publish')], vsce: [['-p'], null], ovsx: [['-p'], null],
  oras: [['-p'], null], dotnet: [['-k'], ALLA_PAROLA('nuget')], nuget: [['-k'], null], gem: [['--key'], null], docker: [['-p'], LOGIN],
  podman: [['-p'], LOGIN], buildah: [['-p'], LOGIN], skopeo: [['-p'], LOGIN], helm: [['-p'], LOGIN], crane: [['-p'], LOGIN],
  regctl: [['-p'], LOGIN], hatch: [['-a'], ALLA_PAROLA('publish')], pdm: [['-P'], ALLA_PAROLA('publish')], // rev6-M1
  curl: [['-u', '--user', '-U', '--proxy-user'], null], vercel: [['-t'], null], // rev7-M1: `vercel -t`
  /* Console Kali giro 4 (verifica avversaria R1, 16/12/2026): gli attrezzi di Kali con la password in un'opzione corta. `mysql -pX` (attaccata;
     `-p X` e il nome del database, ma oscurarlo costa poco), `hydra|medusa -p X` e `-P lista`, `smbclient|rpcclient -U utente%X`,
     `smbmap -p X`, `crackmapexec|netexec|nxc -p X -H hash`, `wpscan -P lista` (la `--api-token` sta in OPZIONE_LUNGA) */
  mysql: [['-p'], null], mariadb: [['-p'], null], mysqldump: [['-p'], null], mysqladmin: [['-p'], null], hydra: [['-p', '-C'], null],
  medusa: [['-p', '-C'], null], smbclient: [['-U', '--user', '--password'], null], rpcclient: [['-U', '--user', '--password'], null],
  smbmap: [['-p'], null], crackmapexec: [['-p', '-H'], null], netexec: [['-p', '-H'], null], nxc: [['-p', '-H'], null], wpscan: [['-P'], null],
  /* Console Kali giro 5 (verifica K1, 16/12/2026): `sshpass -p`, `evil-winrm -p|-H`, `ldapsearch -w` (e la famiglia ldap*), `snmpwalk -c`
     (la community; `-A`/`-X` le frasi di SNMPv3), `hydra -C login:pass`, impacket `-hashes`. `xfreerdp /p:`, impacket `dom/u:P@h` e
     msfconsole `set PASSWORD X` hanno una forma loro (sotto); `SSHPASS=` e le sorelle in VARIABILI_DI_PASSWORD. Solo nel segmento dello
     strumento: `ssh -p 2222`, `grep -w`, `bash -c` altrove restano come sono */
  sshpass: [['-p'], null], 'evil-winrm': [['-p', '-H'], null], ldapsearch: [['-w'], null], ldapmodify: [['-w'], null], ldapadd: [['-w'], null],
  ldapdelete: [['-w'], null], ldapwhoami: [['-w'], null], ldappasswd: [['-w', '-s', '-a'], null], snmpwalk: [['-c', '-A', '-X'], null],
  snmpbulkwalk: [['-c', '-A', '-X'], null], snmpget: [['-c', '-A', '-X'], null], snmpset: [['-c', '-A', '-X'], null], impacket: [['-hashes'], null],
  /* Console Kali giro 6 (verifica K1-a/K1-b, 16/12/2026): `sqlmap --auth-cred u:P` e `--cookie`, `redis-cli -a|--pass`, `enum4linux -p`,
     `rdesktop -p`, `ncrack --pass`, `ssh-keygen -N|-P` (le passphrase), `openssl -k|-pass|-passin|-passout`. `hydra|medusa -P` NO: e un
     file di parole (rockyou.txt), il nome della lista resta nel registro. kerbrute passwordspray ha la password come ultimo posizionale
     (sotto). openssl non prende il valore attaccato: `-keyform` non e `-k eyform` */
  sqlmap: [['--auth-cred', '--cookie'], null], 'redis-cli': [['-a', '--pass'], null], enum4linux: [['-p'], null], 'enum4linux-ng': [['-p'], null],
  rdesktop: [['-p'], null], ncrack: [['--pass'], null], 'ssh-keygen': [['-N', '-P'], null], openssl: [['-k', '-pass', '-passin', '-passout'], null],
  /* Console Kali giro 7 (verifica 6, K1-c): `gpg --passphrase P`, `7z x -pP` (solo attaccato: `7z x -p a.7z` chiede la password e
     `a.7z` e un file), `zip -P P`, `unzip -P P` */
  gpg: [['--passphrase'], null], '7z': [['-p'], null], zip: [['-P', '--password'], null], unzip: [['-P'], null] });
const SENZA_VALORE_ATTACCATO = new Set(['openssl']);
const SOLO_VALORE_ATTACCATO = new Set(['7z']);
/* kerbrute passwordspray [opzioni] <utenti> <password>: l'ultimo posizionale e la password (le opzioni con valore si saltano) */
const OPZIONI_DI_KERBRUTE = /^(?:-d|--domain|--dc|-t|--threads|-o|--output|--delay)$/u;
function oscuraKerbrute(pezzo) {
  const m = /(?<![\w-])passwordspray(?![\w-])/iu.exec(pezzo);
  if (!m) return pezzo;
  const inizio = m.index + m[0].length;
  const posizionali = [];
  let salta = false;
  for (const p of pezzo.slice(inizio).matchAll(/'[^']*'|"[^"]*"|\S+/gu)) {
    if (salta) { salta = false; continue; }
    if (p[0].startsWith('-')) { salta = OPZIONI_DI_KERBRUTE.test(p[0]); continue; }
    posizionali.push(p);
  }
  if (posizionali.length < 2) return pezzo;
  const u = posizionali.at(-1);
  const q = /^['"]/u.test(u[0]) ? u[0][0] : '';
  const da = inizio + u.index;
  return `${pezzo.slice(0, da)}${q}${SEGRETO_OSCURATO}${q}${pezzo.slice(da + u[0].length)}`;
}
/* Console Kali giro 4 (R1): `nmap --script-args creds.global=utente:password,altro=..` (nselib/creds.lua): il valore fino alla virgola */
/* giro 5 (K1): anche le chiavi con «pass|pwd» nel nome (`passdb=`, `http-form-brute.passvar=`, `mysql.password=`) */
const CREDENZIALI_NMAP = /(?<![\w.-])(creds\.[\w.-]{1,64}|[\w.-]{0,64}(?:pass|pwd)[\w.-]{0,64})(=)([^\s,"'}]{1,4096})/giu;
const VARIABILI_DI_PASSWORD = new RegExp(`(?<![\\w-])(SSHPASS|PGPASSWORD|MYSQL_PWD|SMBPASS|LDAPPASSWORD)(=)${VALORE_DI_OPZIONE}`, 'gu');
const PASSWORD_DI_FREERDP = new RegExp(`(?<![^\\s'"])(/(?:p|pth|gp|gatewaypassword|password):)()${VALORE_DI_OPZIONE}`, 'giu');
const CREDENZIALI_DI_IMPACKET = /(?<![^\s'"])((?:[^\s'"/:@]{1,256}\/)?[^\s'"/:@]{1,256}:)()([^\s'"@]{1,4096})(?=['"]?@)/gu; // giro 6: anche 'dom/u:P'@h
const SET_DI_METASPLOIT = /(?<![\w-])(setg?\s{1,16}[A-Za-z_]{0,64}(?:pass|pwd)[A-Za-z_]{0,64})(\s{1,16})([^\s;"']{1,4096})/giu;
const nomeDelloStrumento = (s) => (/^impacket-|\.py$/u.test(s) ? 'impacket' : /freerdp/u.test(s) ? 'xfreerdp' : /^7z/u.test(s) ? '7z' : s === 'gpg2' ? 'gpg' : s);
/* giro 7 (K1-c): `echo P | sudo -S id` (anche printf, -kS, --stdin, doas): gli argomenti di echo/printf sono la password */
const PASSWORD_A_SUDO_S = /(?<![\w-])((?:echo|printf)(?:\s+-[neE]{1,3})*\s+)()((?:'[^'\n]*'|"[^"\n]*"|[^|;&\n'"])+?)(?=\s*['"]?\|['"]?\s*(?:sudo|doas)\s(?:[^;&|\n]*\s)?(?:-[A-Za-z]*S[A-Za-z]*|--stdin)(?![\w-]))/gu;
/* rev7-M1: curl reads a short cluster (`-su user:pass`, `-kuuser:pass`): `-u`/`-U` last in it takes the rest or the next word */
const NOME_OPZIONE_CURL = /(?<![\w-])(-[A-Za-z0-9]{0,16}?[uU])/u;
const CURL_IN_GRUPPO = new RegExp(`${NOME_OPZIONE_CURL.source}(\\s{0,16})${VALORE_DI_OPZIONE}`, 'gu');
// mysql -p senza valore chiede la password, -P indica la porta.
const DOPO_MYSQL = /(?<![\w-])(-[ABCEGHNXnqrstvVwy]*p)(?=[^\s;&|<>])/gu;
const PASSWORD_MYSQL = new RegExp(DOPO_MYSQL.source + VALORE_DI_OPZIONE, 'gu');
const SEGMENTI_DELLA_RICEVUTA = new RegExp(`(?:${PEZZO_DI_SHELL}|[^;&|\\n"'\\\\\`^])+|[;&|\\n]+`, 'gu');
const oscuraIlValore = (_, opzione, legame) => `${opzione}${legame}${SEGRETO_OSCURATO}`;
function oscuraCredenzialiDegliStrumenti(testo, carta = null) {
  let fuori = testo.replace(PYPI_GLOBALE, SEGRETO_OSCURATO);
  if (carta) {
    fuori = copriDopo(fuori, DOPO_AUTORIZZAZIONE, carta);
    fuori = copriDopo(fuori, DOPO_PROPRIETA, carta, (m, v) => proprietaSegreta(m[2], v));
    fuori = copriDopo(fuori, DOPO_OPZIONE_LUNGA, carta);
  } else fuori = fuori.replace(AUTORIZZAZIONE, `$1${SEGRETO_OSCURATO}`).replace(PROPRIETA_DI_COSTRUZIONE, oscuraLaProprieta);
  fuori = fuori.replace(VARIABILI_DI_PASSWORD, oscuraIlValore).replace(PASSWORD_A_SUDO_S, oscuraIlValore);
  if (!STRUMENTI_CON_CREDENZIALI.test(fuori)) return fuori;
  STRUMENTI_CON_CREDENZIALI.lastIndex = 0;
  const mysql = [...fuori.matchAll(STRUMENTI_CON_CREDENZIALI)].some((m) => DELLA_FAMIGLIA_MYSQL(m[1].toLowerCase()));
  /* rev8-M6: the command is cut at `; & | \n` outside quotes only: a quoted value with a separator inside (`-p 'Ab;secret'`) stays
     whole and is hidden whole (Hermes `agent/redact_command_segments.py:4-16` splits on unquoted separators too) */
  /* rev10-R: and an escaped separator (`a\;b`, `` a`;b ``, `a^&b`), `$'..'`, a here-string and a quote over lines stay in the word */
  return (fuori.match(SEGMENTI_DELLA_RICEVUTA) ?? []).map((segmento) => {
    if (/^[;&|\n]+$/u.test(segmento)) return segmento;
    const strumenti = [...segmento.matchAll(STRUMENTI_CON_CREDENZIALI)].map((m) => nomeDelloStrumento(m[1].toLowerCase()));
    if (strumenti.length === 0) return !mysql ? segmento : carta ? copriDopo(segmento, DOPO_MYSQL, carta) : segmento.replace(PASSWORD_MYSQL, '$1' + SEGRETO_OSCURATO);
    const corteDi = (s) => {
      const [opzioni, parola] = CORTE_PER_STRUMENTO[s] ?? [[], null];
      return parola === null || parola.test(segmento) ? opzioni : [];
    };
    const corte = new Set(strumenti.filter((s) => !SOLO_VALORE_ATTACCATO.has(s)).flatMap(corteDi));
    const corteAttaccabili = new Set(strumenti.filter((s) => !SENZA_VALORE_ATTACCATO.has(s)).flatMap(corteDi));
    if (carta) {
      let pezzo = oscuraPosizionali(segmento, carta);
      if (mysql) pezzo = copriDopo(pezzo, DOPO_MYSQL, carta);
      if (strumenti.includes('curl')) pezzo = copriDopo(pezzo, DOPO_CURL, carta);
      /* porto 0.2.9: le guardie della candidata valgono anche nella carta, con la loro copertura intera (la più severa) */
      if (strumenti.includes('nmap')) pezzo = pezzo.replace(CREDENZIALI_NMAP, oscuraIlValore);
      if (strumenti.includes('xfreerdp')) pezzo = pezzo.replace(PASSWORD_DI_FREERDP, oscuraIlValore);
      if (strumenti.includes('impacket')) pezzo = pezzo.replace(CREDENZIALI_DI_IMPACKET, oscuraIlValore);
      if (strumenti.includes('msfconsole')) pezzo = pezzo.replace(SET_DI_METASPLOIT, oscuraIlValore);
      if (strumenti.includes('kerbrute')) pezzo = oscuraKerbrute(pezzo);
      const nomi = [...[...corte].map((o) => `${o}(?:=|[ \\t]+)`),
        ...[...corteAttaccabili].filter((o) => /^-[A-Za-z]$/u.test(o)).map((o) => `${o}(?=[^\\s=])`)];
      if (!nomi.length) return pezzo;
      return copriDopo(pezzo, new RegExp(`(?<![\\w-])(?:${nomi.join('|')})`, 'gu'), carta);
    }
    let pezzo = oscuraPosizionali(segmento.replace(OPZIONE_LUNGA, oscuraIlValore));
    if (mysql) pezzo = pezzo.replace(PASSWORD_MYSQL, '$1' + SEGRETO_OSCURATO);
    if (strumenti.includes('curl')) pezzo = pezzo.replace(CURL_IN_GRUPPO, oscuraIlValore);
    if (strumenti.includes('nmap')) pezzo = pezzo.replace(CREDENZIALI_NMAP, oscuraIlValore);
    if (strumenti.includes('xfreerdp')) pezzo = pezzo.replace(PASSWORD_DI_FREERDP, oscuraIlValore);
    if (strumenti.includes('impacket')) pezzo = pezzo.replace(CREDENZIALI_DI_IMPACKET, oscuraIlValore);
    if (strumenti.includes('msfconsole')) pezzo = pezzo.replace(SET_DI_METASPLOIT, oscuraIlValore);
    if (strumenti.includes('kerbrute')) pezzo = oscuraKerbrute(pezzo);
    if (corte.size > 0 || corteAttaccabili.size > 0) {
      const nomi = [...corte].join('|'); // only '-' and letters: literal outside a class
      if (nomi !== '') pezzo = pezzo.replace(new RegExp(`(?<![\\w-])(${nomi})(=|\\s+)${VALORE_DI_OPZIONE}`, 'gu'), oscuraIlValore);
      /* rev11: a one-letter option with its value attached (`twine upload -pS`, `docker login -pS`) */
      const attaccate = [...corteAttaccabili].filter((o) => /^-[A-Za-z]$/u.test(o)).join('|');
      if (attaccate !== '') pezzo = pezzo.replace(new RegExp(`(?<![\\w-])(${attaccate})()(?=[^\\s=])${VALORE_DI_OPZIONE}`, 'gu'), oscuraIlValore);
    }
    return pezzo;
  }).join('');
}

const A_CAPO = /[\r\n\u2028\u2029]/u;
/* G6: nella forma prudente un valore su più righe si copre riga per riga: niente in chiaro, e si vede quante righe copre. */
const coperto = (valore, carta) => (carta.prudente && A_CAPO.test(valore) ? valore.replace(/[^\r\n\u2028\u2029]+/gu, SEGRETO_OSCURATO) : SEGRETO_OSCURATO);
const OPERATORI_CMD = /[&|<>]/u;
/* Giro 3: anche un `Bearer <valore>` da solo in testa a un intestazione (`-H "Bearer abc$(id)def"`, `X-Api: Bearer …`) si copre con le
   stesse regole: la sostituzione vera resta visibile, il resto del valore no. */
const DOPO_AUTORIZZAZIONE = /(?:authorization[ \t]{0,16}:[ \t]{0,16}(?:basic|bearer|token|digest)|(?<=(?:["':=][ \t]{0,16}|(?<![\w-])(?:-H|--header)[ \t]{1,16}))bearer)[ \t]{1,16}/giu;
const DOPO_PROPRIETA = new RegExp(NOME_PROPRIETA.source, 'gu');
const DOPO_OPZIONE_LUNGA = new RegExp(`${NOME_OPZIONE_LUNGA.source}(?:=|[ \\t]+)`, 'giu');
const DOPO_CURL = new RegExp(`${NOME_OPZIONE_CURL.source}[ \\t]{0,16}`, 'gu');
const URL_CON_CREDENZIALI = /(\b[a-z][a-z0-9+.-]{1,20}:\/\/)([^\s/@:"']{1,256}:[^\s/@"']{1,256})@/giu;
const NOME_NEL_COMANDO = /(?<!\\)(\\*)(["'])([A-Za-z0-9_-]{1,256})\1\2[ \t]*:[ \t]*|(?<![A-Za-z0-9_-])(?:\$\{(?:env:)?([A-Za-z0-9_-]{1,256})\}|([A-Za-z0-9_-]{1,256}))[ \t]*[:=][ \t]*/giu;

/* L'interprete viene dall'ospite. Per un connettore ignoto non si deduce dal sistema
   della persona. Una shell esplicita con uno script delimitato vale solo per quello
   script, mai per un comando accodato. In cmd.exe gli apici non proteggono & | < >. */
const SCRIPT_ESPLICITO = /[ \t]*(?:\/(?:usr\/)?bin\/)?(bash|sh|pwsh|powershell)(?:\.exe)?[ \t]+(?:-\w+[ \t]+)*-(?:lc|c|command)[ \t]+"[^"]*"[ \t]*(?:[;&|\r\n]+|$)/iyu;
/* Giro 4 (ALTO 1, giudice 18/12): la carta e il consenso leggono con la shell VERA (talosHarness shellDellaCarta). La shell ignota resta
   alle righe da mostrare (PC, registro senza shell), che non danno consensi: lì si copre l UNIONE di ciò che coprirebbe ogni lettura
   (sh, cmd, PowerShell e la lettura ignota), così nessuna lettura lascia in chiaro un pezzo di segreto. Niente avviso di dubbio. */
const LETTURE_DELL_IGNOTA = ['sh', 'cmd', 'powershell', undefined];
/* cmd toglie dei «^», e la sua copia può non allinearsi al testo. In una vista si allinea al testo che quella lettura ha letto: lì si può solo
   coprire di più. Il testo di partenza che non si allinea si copre tutto, come prima, anche se non sembra avere segreti. */
const comeSiLeggevaPrima = (testo, shell, destinazione) => {
  let fuori = '';
  perOgniParte(testo, shell, (parte, sua) => { fuori += oscuraParteDelComando(parte, sua, destinazione, testo, false, true); });
  return fuori;
};
function oscuraConLaShellIgnota(testo, destinazione, vista) {
  const letture = LETTURE_DELL_IGNOTA.map((shell) => {
    const { letto, tolti } = testoLetto(testo, shell);
    return [oscuraComando(testo, shell, destinazione, false, true), letto, tolti];
  });
  /* Ciò che si copriva per intero resta coperto per intero: una chiave letta meglio può far allineare la copia, e il resto tornerebbe in chiaro. */
  if (!vista && letture.some(([, , tolti], i) => tolti.length > 0 && unisciLeLetture(testo, [[comeSiLeggevaPrima(testo, LETTURE_DELL_IGNOTA[i], destinazione)]]) === null)) return SEGRETO_OSCURATO;
  return unisciLeLetture(testo, vista ? letture : letture.map(([copia]) => [copia])) ?? SEGRETO_OSCURATO;
}
/* Giro 1d (giudice 27/12): in cmd si copre un testo a cui sono già stati tolti dei «^» (senzaCaretInutili), e una copia si allinea solo su
   quello. leggi dà il testo letto davvero e la posizione di ogni «^» tolto. Una vista può perderne altri (un a capo vero chiude le doppie):
   ogni tratto torna prima alle posizioni di partenza, uguali per tutte, e poi a quelle del testo letto. */
function testoLetto(testo, shell) {
  const tolti = [];
  let letto = '';
  perOgniParte(testo, shell, (parte, sua, da) => {
    letto += interpreteDellaCarta(parte, sua).cmd ? senzaCaretInutili(parte, (dove) => tolti.push(da + dove)) : parte;
  });
  return { letto, tolti };
}
function oscuraComando(testo, shell, destinazione = 'carta', dubbio = true, unaLettura = false) {
  if (unaLettura) return oscuraComandoComeScritto(testo, shell, destinazione, dubbio, true);
  const avviso = `${AVVISO_DUBBIO}\n`;
  const senzaAvviso = (s) => (s.startsWith(avviso) ? s.slice(avviso.length) : s);
  const { cambiato, rimetti } = conISegniCambiati(senzaAvviso(testo));
  /* giudice 27/12: fuori dalla carta, se un nostro segno già scritto faceva coprire tutto, si copre ancora tutto */
  if (destinazione !== 'carta' && cambiato !== senzaAvviso(testo)) {
    const conISegni = oscuraComandoComeScritto(testo, shell, destinazione, dubbio);
    if (senzaAvviso(conISegni) === SEGRETO_OSCURATO) return conISegni;
  }
  const coperto = oscuraComandoComeScritto((testo.startsWith(avviso) ? avviso : '') + cambiato, shell, destinazione, dubbio);
  if (!HA_UN_A_CAPO_SCRITTO.test(coperto)) return rimetti(coperto);
  /* se una lettura non si allinea, il registro rilegge il testo coperto; la carta resta com'era, perché deve mostrare ciò che si esegue */
  return rimetti((coperto.startsWith(avviso) ? avviso : '') + rileggiGliACapoScritti(cambiato, senzaAvviso(coperto), [conSpazi, conACapoVeri],
    (vista) => senzaAvviso(oscuraComandoComeScritto(vista, shell, destinazione, dubbio, false, true)), destinazione === 'carta', (t) => testoLetto(t, shell)));
}
/* Uno script esplicito in testa si legge con la sua shell, il resto con quella del comando: fai riceve la parte, la sua shell e dove comincia. */
function perOgniParte(testo, shell, fai) {
  let da = 0;
  SCRIPT_ESPLICITO.lastIndex = 0;
  for (let m = SCRIPT_ESPLICITO.exec(testo); m; m = SCRIPT_ESPLICITO.exec(testo)) {
    fai(m[0], m[1].toLowerCase(), da);
    da = SCRIPT_ESPLICITO.lastIndex;
  }
  fai(testo.slice(da), shell, da);
}
function oscuraComandoComeScritto(testo, shell, destinazione, dubbio, unaLettura = false, vista = false) {
  let fuori = '';
  const giaDetto = testo.startsWith(`${AVVISO_DUBBIO}\n`);
  const letto = giaDetto ? testo.slice(AVVISO_DUBBIO.length + 1) : testo;
  const lettura = interpreteDellaCarta(testo, shell);
  if (!unaLettura && destinazione !== 'carta' && !lettura.cmd && !lettura.ps && !lettura.posix) {
    return (giaDetto ? `${AVVISO_DUBBIO}\n` : '') + oscuraConLaShellIgnota(letto, destinazione, vista);
  }
  const prudente = destinazione === 'carta' && dubbio && letturaDubbia(letto, lettura);
  perOgniParte(testo, shell, (parte, sua) => { fuori += oscuraParteDelComando(parte, sua, destinazione, testo, prudente); });
  return prudente && !giaDetto ? `${AVVISO_DUBBIO}\n${fuori}` : fuori;
}
/* La parola della shell che parte in da: fin dove la shell la prende, -1 se resta aperta. */
function fineParola(testo, da, carta) {
  let i = da;
  while (i < testo.length) {
    if (escapeDellaShell(testo, i, carta)) { if (i + 1 >= testo.length) return -1; i += 2; continue; }
    if (apreUnPezzo(testo, i, carta)) { const k = finePezzo(testo, i, carta); if (k < 0) return -1; i = k; continue; }
    if (/[\s;&|<>]/u.test(testo[i]) || (carta.posix && /[()]/u.test(testo[i]))) break;
    i++;
  }
  return i;
}
function interpreteDellaCarta(testo, shell) {
  if (shell === 'cmd.exe' || /(?:^|[\s;&|/\\"])cmd(?:\.exe)?[ \t]+\/[cdksqv]/iu.test(testo)) shell = 'cmd';
  return { cmd: shell === 'cmd', ps: shell === 'powershell' || shell === 'pwsh',
    posix: shell === 'bash' || shell === 'sh',
    // Reperto E: con la shell ignota un $env: dice PowerShell, e le sue virgolette curve sono apici.
    curve: !shell && /\$env:/iu.test(testo) };
}

/* Il cursore appartiene al segmento e avanza solo in avanti, anche per molte opzioni.
   Un delimitatore già aperto prima del nome appartiene al contenitore del valore. */
function apice(c, carta) {
  if (c === "'" || c === '"') return c;
  // G7 (A4): PowerShell legge come apici anche U+201A e U+201B, e come doppia U+201E.
  if ((carta.ps || carta.curve) && /[‘’‚‛]/u.test(c)) return "'";
  if ((carta.ps || carta.curve) && /[“”„]/u.test(c)) return '"';
  return '';
}
function protetto(testo, i, q, carta) {
  if (q === "'") return carta.ps && apice(testo[i], carta) === "'" && apice(testo[i + 1], carta) === "'";
  if (carta.ps) return testo[i] === '\x60';
  if (carta.cmd) return !q && testo[i] === '^';
  return testo[i] === '\\' && (!q || /["\\$`]/u.test(testo[i + 1]));
}
const apiceConDollaro = (testo, i) => testo[i] === '$' && /["']/u.test(testo[i + 1]);
function statoApici(testo, carta) {
  let pos = 0, q = '', script = false, ansi = false;
  return (fino) => {
    while (pos < fino) {
      if (ansi) {
        if (testo[pos] === '\\') { pos += 2; continue; }
        if (testo[pos++] === q) { ansi = false; q = ''; }
        continue;
      }
      if (protetto(testo, pos, q, carta)) { pos += 2; continue; }
      if (!q && apiceConDollaro(testo, pos)) {
        ansi = true; script = false; q = testo[pos + 1]; pos += 2; continue;
      }
      const c = apice(testo[pos++], carta);
      if (c && !q) script = /(?:-[a-z]*c|-command|\/c|eval)[ \t]+$/iu.test(testo.slice(Math.max(0, pos - 40), pos - 1));
      if (c) q = q === c ? '' : q || c;
    }
    return { aperto: q, script, ansi };
  };
}
function fineLetterale(testo, da, carta, { json = false, aperto = '', script = false, barre = '', eseguito = false, ansi = false, set = false, unito = false } = {}) {
  const espandibile = aperto === '"';
  // TOKEN='a'"b" è una parola sola anche in PowerShell, dove diventa il nome di un comando.
  const adiacenti = (unito || eseguito || !carta.ps) && !aperto && !json;
  // Forma prudente: una parola aperta o su più righe (G5) si copre fino al primo separatore vero (; & | < > a capo);
  // fuori dagli apici si ferma anche a uno spazio, a $( e ${ o a un segno della shell (` { } ( )), che restano visibili.
  const parola = carta.prudente && !json ? fineParola(testo, da, carta) : 0;
  // G6 (reperto 1): una parola fra apici chiusa su più righe, senza sostituzioni, dopo un tratto letto con certezza, si copre intera
  // (riga per riga, vedi coperto); le righe fuori dagli apici restano visibili.
  // G8: solo per un valore che comincia fuori dagli apici; dentro le doppie un ' è testo e il suo «compagno» non chiude nulla.
  if (carta.prudente && !json && !aperto && parola > da && !carta.cmd && A_CAPO.test(testo.slice(da, parola))
    && !/\$[({]|\x60/u.test(testo.slice(da, parola)) && !letturaDubbia(`${testo.slice(0, parola)}\n`, carta)) return parola;
  if (carta.prudente && !json && (parola < 0 || A_CAPO.test(testo.slice(da, parola)))) {
    let k = da, q = '';
    while (k < testo.length) {
      const c = testo[k];
      if (/[;&|<>]/u.test(c) || A_CAPO.test(c)) break;
      if (escapeDellaShell(testo, k, carta) && k + 1 < testo.length && !A_CAPO.test(testo[k + 1])) { k += 2; continue; }
      if (!q && (/[\s{}()]/u.test(c) || (!carta.ps && c === '\x60') || (c === '$' && /[({]/u.test(testo[k + 1] ?? '')))) break;
      const a = apice(c, carta);
      if (a) q = q === a ? '' : q || a;
      k++;
    }
    return k;
  }
  // Giro 3 (reperto C): un here-string di PowerShell all inizio del valore è un valore solo, fino alla sua chiusura.
  if (!carta.posix && !carta.cmd && !json && !aperto && /^@["']\r?\n/u.test(testo.slice(da, da + 4))) {
    const k = finePezzo(testo, da, { ...carta, ps: true });
    return k < 0 ? testo.length : k;
  }
  // Reperto B: dentro doppie già aperte ; & | < > ( ) e gli spazi sono testo; ci si ferma solo alla chiusura o a una sostituzione vera.
  const dentroLeDoppie = aperto === '"' && !script && !json && !set;
  if (!carta.mostraEseguiti && !aperto && !json && !apice(testo[da], carta)) {
    // Una sostituzione con spazi (`rm -rf /`) si legge intera: da sola resta leggibile, con una coda letterale si copre tutta.
    if (!carta.cmd && apreSostituzione(testo, da, carta)) {
      const dopo = fineSostituzione(testo, da, carta);
      const coda = parolaDellaRicevuta(testo, dopo);
      return coda ? dopo + coda.length : da;
    }
    // Anche senza virgolette una sostituzione ($( ${ `) può avere una coda letterale.
    // Fuori da PowerShell `id` è una sostituzione e non un escape: il ; dopo di lei resta un separatore visibile.
    const fineShell = carta.ps ? -1 : fineParola(testo, da, carta);
    const parola = fineShell > da ? testo.slice(da, fineShell) : parolaDellaRicevuta(testo, da);
    if (/\$[({]|\x60/u.test(parola) && !/^(?:\$\([^()]*\)|\$\{[^{}]*\}|\x60[^\x60]*\x60)$/u.test(parola)) return da + parola.length;
  }
  let i = da;
  while (i < testo.length) {
    const primo = testo[i];
    const dollaro = apiceConDollaro(testo, i);
    const q = apice(dollaro ? testo[i + 1] : primo, carta);
    if (dentroLeDoppie && q !== '"' && i !== da) {
      if (!carta.cmd && apreSostituzione(testo, i, carta)) {
        if (carta.mostraEseguiti && !eseguito) break;
        i = fineSostituzione(testo, i, carta);
        continue;
      }
      if (protetto(testo, i, aperto, carta)) { i += 2; continue; }
      if (avvisoDiEsecuzioneIn(testo, i)) break;
      i++;
      continue;
    }
    if (q) {
      if (q === aperto && !json) break; // echo 'TOKEN=abc' finisce PRIMA dell'apice
      if (i !== da && !adiacenti && !dollaro) break;
      if (dollaro) i++;
      const inizio = ++i;
      let dubbio = -1;
      for (; i < testo.length; i++) {
        const c = testo[i];
        // Reperto C: un valore fra apici continua oltre l a capo; cmd chiude la riga, e sulla carta anche la shell ignota.
        if (A_CAPO.test(c) && (carta.cmd || (carta.mostraEseguiti && !carta.posix && !carta.ps))) break;
        if (q === "'") {
          if (dollaro && c === '\\') { i++; continue; }
          if (!dollaro && protetto(testo, i, q, carta)) { i++; continue; }
          if (apice(c, carta) === q) break;
          if (espandibile && (c === '"' || c === '\x60' || (c === '$' && /[({]/u.test(testo[i + 1])))) break;
          if (!carta.disco && !carta.posix && !carta.ps && OPERATORI_CMD.test(c)) break;
          if (dubbio < 0 && SINTASSI.test(c)) dubbio = i;
        } else {
          // JSON inviato come concatenazione di stringhe della shell.
          if (json && aperto === "'" && c === "'" && apiceConDollaro(testo, i + 1)) {
            const fine = fineLetterale(testo, i + 1, carta, { json: true });
            if (testo[fine] !== "'") break;
            i = fine;
            continue;
          }
          // La carta mostra sempre la sostituzione. Nel registro una password
          // mista resta coperta sino alla chiusura, compresa la coda letterale.
          // Dentro le doppie $' non apre nulla: è testo letterale (bash §3.1.2.5).
          // Sulla carta, dentro le doppie, ; & | < > ( ) sono testo: la copertura si ferma solo a una sostituzione vera ($( ${ `),
          // mai in cmd, dove le doppie proteggono tutto fino alla chiusura (rilettura avversaria, ALTO 2).
          if (!eseguito && (carta.mostraEseguiti ? !carta.cmd && apreSostituzione(testo, i, carta)
            : SINTASSI.test(c) && !(c === '$' && /^\$'[^'"]*'/u.test(testo.slice(i, i + 4096))) && i === inizio && SOLA_SOSTITUZIONE.test(testo.slice(i)))) break;
          if (c === '\\' && testo[i + 1] === '"' && barre && testo.startsWith(barre, i + 1 - barre.length)) return i + 2;
          if (dollaro ? c === '\\' : protetto(testo, i, q, carta)) { i++; continue; }
          // Reperto A: una sostituzione vera dentro le doppie si salta intera, con i suoi apici ("a$(echo ")")b").
          if (!dollaro && !carta.cmd && apreSostituzione(testo, i, carta)) { const k = finePezzo(testo, i, carta); if (k > 0) { i = k - 1; continue; } }
          if (apice(c, carta) === q) break;
        }
      }
      if (apice(testo[i], carta) !== q) {
        if (dubbio >= 0) i = dubbio;
        return i === inizio ? i - (dollaro ? 2 : 1) : i;
      }
      i++;
      if (!adiacenti) break;
    } else {
      if (ansi && primo === '\\') { i += 2; continue; }
      // Reperto D: con la shell nota l escape (\ in posix, il backtick in PowerShell, ^ in cmd) prende sempre il carattere dopo;
      // con la shell ignota mai un separatore o un a capo, che restano visibili.
      if (protetto(testo, i, aperto, carta) && (carta.posix || carta.ps || carta.cmd || apice(testo[i + 1], carta)
        || (i + 1 < testo.length && !SINTASSI.test(testo[i + 1])))) { i += 2; continue; }
      // In posix lo spazio è solo spazio, tab e a capo: gli spazi Unicode (U+00A0, U+2028, U+3000) fanno parte della parola.
      if ((carta.posix ? /[$\x60{}();&|<>\r\n]/u : SINTASSI).test(primo) || (!set && (!aperto || json || script) && (carta.posix ? /[ \t\n]/u : /\s/u).test(primo))
        || (json && /[,\]]/u.test(primo))) break;
      if (avvisoDiEsecuzioneIn(testo, i)) break;
      i++;
    }
  }
  return i;
}

/* Sulla carta il valore di un opzione o di una posizione si legge intero, anche dopo una sostituzione (-u "ab$(id)cd"): di lui restano
   in chiaro solo le sostituzioni vere, mai la coda letterale. `null` se il valore non ha sostituzioni (allora vale la fine letterale). */
function valoreConSostituzioni(testo, inizio, fine, carta, stato) {
  if (!carta.mostraEseguiti || carta.cmd || carta.prudente) return null;
  const eseguito = { ...stato, eseguito: true };
  const tutta = codaDopoLeSostituzioni(testo, Math.max(fine, fineLetterale(testo, inizio, carta, eseguito)), carta, eseguito);
  const coperto = tutta > inizio ? copriIlValore(testo.slice(inizio, tutta), carta, stato.aperto) : null;
  return coperto ? { fine: tutta, coperto } : null;
}
function copriDopo(testo, prefisso, carta, accetta = null) {
  const finoA = statoApici(testo, carta);
  let da = 0, fuori = '';
  prefisso.lastIndex = 0;
  let m;
  while ((m = prefisso.exec(testo)) !== null) {
    const inizio = prefisso.lastIndex;
    const stato = finoA(inizio);
    const fine = fineLetterale(testo, inizio, carta, stato);
    const intero = valoreConSostituzioni(testo, inizio, fine, carta, stato);
    if (intero && (!accetta || accetta(m, testo.slice(inizio, intero.fine)))) {
      if (intero.coperto !== testo.slice(inizio, intero.fine)) { fuori += testo.slice(da, inizio) + intero.coperto; da = intero.fine; }
      prefisso.lastIndex = intero.fine;
      continue;
    }
    if (fine <= inizio || (accetta && !accetta(m, testo.slice(inizio, fine)))) continue;
    fuori += testo.slice(da, inizio) + SEGRETO_OSCURATO;
    da = prefisso.lastIndex = fine;
  }
  return da ? fuori + testo.slice(da) : testo;
}

const SOLA_SOSTITUZIONE = /^\$\([^()\r\n]*\)"/u;
const PAROLA_DELLA_RICEVUTA = new RegExp(VALORE_DI_OPZIONE, 'uy');
function parolaDellaRicevuta(testo, da) {
  PAROLA_DELLA_RICEVUTA.lastIndex = da;
  return PAROLA_DELLA_RICEVUTA.exec(testo)?.[0] ?? '';
}
/* Giro 6 (174, 177, 179). Una lista delle forme di rilettura non converge (cinque giri). Sulla carta un valore assegnato resta
   coperto solo se ha la FORMA di un segreto, e allora non può nascondere un comando nemmeno se viene eseguito: una parola sola,
   senza spazi né metacaratteri della shell (; | & $ ` ( ) < > { } % ! ^ a capo), lunga almeno 12, con un inizio noto
   (INIZI_DI_FORMA) o con entropia alta. Apici, $'…' e $"…" sono solo quotatura; un \x.. o \n di $'…' no. Ogni altro valore si
   mostra con l'avviso. Se il nome ricompare intero (${X//q/ }, $X) o il comando tocca IFS si mostra anche il valore con la forma:
   una trasformazione visibile può farne un comando. Le copie durevoli non passano di qui e coprono sempre. */
const QUOTATURA = /\$(?=['"])|\\(?=[^A-Za-z0-9])|['"‘’“”]/gu;
const NUCLEO_DI_SEGRETO = /^(?![-./])(?!.*\.\.)[A-Za-z0-9_+=./-]{12,}$/u;
const SOGLIA_DI_ENTROPIA = 3; // bit per carattere: Zq9sint174R4 3.4, una chiave casuale di 16 oltre 3.5, hunter2hunter2 2.8
function entropia(testo) {
  const conti = new Map();
  for (const c of testo) conti.set(c, (conti.get(c) ?? 0) + 1);
  let bit = 0;
  for (const n of conti.values()) bit -= (n / testo.length) * Math.log2(n / testo.length);
  return bit;
}
function haLaFormaDiUnSegreto(valore) {
  const nucleo = valore.replace(QUOTATURA, '');
  if (!NUCLEO_DI_SEGRETO.test(nucleo)) return false;
  if (INIZI_DI_FORMA.some((inizio) => nucleo.startsWith(inizio))) return true;
  const classi = [/[a-z]/u, /[A-Z]/u, /[0-9]/u].filter((r) => r.test(nucleo)).length;
  return classi >= 2 && entropia(nucleo) >= SOGLIA_DI_ENTROPIA;
}
/* In un valore mostrato resta coperto il pezzo fra apici con la forma di un segreto: $(echo $'S'), `echo 'S'`. */
const PEZZO_FRA_APICI = /(?<=['"])[A-Za-z0-9_+=./-]{12,}(?=['"\\])/gu;
const copriIPezzi = (valore) => valore.replace(PEZZO_FRA_APICI, (p) => haLaFormaDiUnSegreto(p) ? SEGRETO_OSCURATO : p);
const TOCCA_IFS = /(?<![\w-])IFS(?![\w-])/u;
const RILETTURA_INDIRETTA = /\$\{!([A-Za-z0-9_]*)([*@]?)\}/gu;
/* Cartacura 5 (giudice 18/12): il nome si rilegge anche senza comparire intero. Codice costruito al volo (eval, iex), elenchi
   dell ambiente (printenv, env, set, declare -p, compgen -v) e, in PowerShell, i drive env: e variable:, Get-Variable,
   PSVariable e GetEnvironmentVariable. Il nome spezzato da apici ('$GH_''TOKEN', 'API_'+'KEY') conta come il nome intero.
   eval e iex contano solo se costruiscono un nome ($ protetto, $'\x..'); eval "$ALTRO" legge un altro nome. */
const RILETTURA_DINAMICA = new RegExp([
  String.raw`(?<![\w-])(?:eval|iex|invoke-expression)[ \t][^;&|\n]*(?:\\\$|\x60\$|'\$|\$'\\)`,
  String.raw`(?<![\w-])(?:printenv|compgen[ \t]+-v|(?:declare|typeset|export)[ \t]+-p)(?![\w-])`,
  String.raw`(?:^|[;&|(\n]|\b(?:do|then)\b)[ \t]*(?:env|set)[ \t]*(?=$|[;&|)\n>])`,
  String.raw`(?<![$\w{])(?:env|variable):`,
  String.raw`(?<![\w-])(?:get-variable|gv|psvariable|getenvironmentvariables?)(?![\w-])`,
].join('|'), 'iu');
const ELENCO_CMD = /(?:^|[\s;&|('"(])set[ \t]+"?[A-Za-z_]\w*"?[ \t]*(?=$|['")&|\n])/iu;
const senzaApici = (t) => t.replace(/(["'‘’“”])[ \t]*\+[ \t]*(["'‘’“”])/gu, '').replace(/["'‘’“”]/gu, '');
function nomeRiletto(testo, carta) {
  const intero = carta.intero ?? testo;
  const minuscole = !carta.posix;
  const nel = minuscole ? testo.toLowerCase() : testo;
  const tutto = minuscole ? intero.toLowerCase() : intero;
  const confine = (n) => new RegExp(String.raw`(?<!\w)${n.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?!\w)`, 'gu');
  return (nome, da, fino) => {
    if (TOCCA_IFS.test(intero) || RILETTURA_DINAMICA.test(intero)) return true;
    if (!carta.posix && !carta.ps && ELENCO_CMD.test(intero)) return true;
    const n = minuscole ? nome.toLowerCase() : nome;
    // ${!PREFISSO*} e ${!PREFISSO@} elencano i nomi, ${!nome} rilegge il valore di un nome qualunque: contano come rilettura.
    for (const [, p, tutti] of tutto.matchAll(RILETTURA_INDIRETTA)) if (!tutti || n.startsWith(p)) return true;
    const parola = confine(n);
    const conta = (t) => (t.match(parola) ?? []).length;
    if (conta(tutto) > conta(nel)) return true; // ricompare in un'altra parte del comando
    if (conta(senzaApici(tutto)) > conta(tutto)) return true; // ricompare spezzato da apici
    for (const k of Array.from(nel.matchAll(parola), (x) => x.index)) {
      if (k >= da && k < fino) continue;
      // Due etichette quotate, come echo 'TOKEN=a' e poi echo 'TOKEN=b', non si richiamano a vicenda.
      if (/["']/u.test(testo[k - 1] ?? '') && testo[k + n.length] === '=' && !/[\w-]/u.test(testo[k - 2] ?? '')) continue;
      return true;
    }
    return false;
  };
}

/* Le sostituzioni vere: $( e ${ ovunque tranne cmd, il backtick fuori da PowerShell (lì è l escape). */
function apreSostituzione(testo, i, carta) {
  return (testo[i] === '$' && (testo[i + 1] === '(' || testo[i + 1] === '{')) || (!carta.ps && testo[i] === '\x60');
}
/* Giro 3 (reperto A). Il lettore dei pezzi della shell: dove finisce il pezzo che apre in i (apici, $'..', here-string, backtick,
   $( e ${ con apici, escape e annidamenti), -1 se resta aperto. Le parentesi contano solo fuori dagli apici. */
const PROFONDITA_DEI_PEZZI = 64;
function escapeDellaShell(testo, i, carta) {
  return carta.ps ? testo[i] === '\x60' : carta.cmd ? testo[i] === '^' : testo[i] === '\\';
}
function apreUnPezzo(testo, i, carta) {
  if (carta.cmd) return testo[i] === '"';
  if (carta.ps && testo[i] === '@' && /^@["']\r?\n/u.test(testo.slice(i, i + 4))) return true;
  return Boolean(apice(testo[i], carta)) || apreSostituzione(testo, i, carta) || (!carta.ps && apiceConDollaro(testo, i));
}
function finePezzo(testo, i, carta, prof = 0) {
  if (prof > PROFONDITA_DEI_PEZZI) return -1;
  const c = testo[i];
  if (carta.cmd) {
    if (c !== '"') return i + 1;
    for (let k = i + 1; k < testo.length; k++) { if (A_CAPO.test(testo[k])) return -1; if (testo[k] === '"') return k + 1; }
    return -1;
  }
  if (carta.ps && c === '@') {
    const q = testo[i + 1], k = testo.indexOf(`\n${q}@`, i + 2);
    return k < 0 ? -1 : k + 3;
  }
  if (c === '$' && testo[i + 1] === "'" && !carta.ps) {
    for (let k = i + 2; k < testo.length; k++) { if (testo[k] === '\\') { k++; continue; } if (testo[k] === "'") return k + 1; }
    return -1;
  }
  if (c === '$' && testo[i + 1] === '"') return finePezzo(testo, i + 1, carta, prof + 1);
  const q = apice(c, carta);
  if (q === "'") {
    for (let k = i + 1; k < testo.length; k++) {
      if (apice(testo[k], carta) !== "'") continue;
      if (carta.ps && apice(testo[k + 1], carta) === "'") { k++; continue; }
      return k + 1;
    }
    return -1;
  }
  if (q === '"') {
    for (let k = i + 1; k < testo.length;) {
      if (escapeDellaShell(testo, k, carta)) { if (k + 1 >= testo.length) return -1; k += 2; continue; }
      if (apice(testo[k], carta) === '"') { if (carta.ps && apice(testo[k + 1], carta) === '"') { k += 2; continue; } return k + 1; }
      if (apreSostituzione(testo, k, carta)) { k = finePezzo(testo, k, carta, prof + 1); if (k < 0) return -1; continue; }
      k++;
    }
    return -1;
  }
  if (c === '\x60' && !carta.ps) {
    for (let k = i + 1; k < testo.length; k++) {
      if (testo[k] === '\\') { k++; continue; }
      if (commentoDentro(testo, k, carta)) return -1;
      if (testo[k] === '\x60') return k + 1;
    }
    return -1;
  }
  if (c === '$' && (testo[i + 1] === '(' || testo[i + 1] === '{')) {
    const apre = testo[i + 1], chiude = apre === '(' ? ')' : '}';
    for (let k = i + 2, profondita = 1; k < testo.length;) {
      if (escapeDellaShell(testo, k, carta)) { if (k + 1 >= testo.length) return -1; k += 2; continue; }
      if (apre === '(' && (commentoDentro(testo, k, carta) || (carta.rigida && carta.posix && testo[k] === '\n'))) return -1;
      if (apreUnPezzo(testo, k, carta)) { k = finePezzo(testo, k, carta, prof + 1); if (k < 0) return -1; continue; }
      if (testo[k] === apre) profondita++;
      else if (testo[k] === chiude && --profondita === 0) return k + 1;
      k++;
    }
    return -1;
  }
  return i + 1;
}
/* Dove finisce la sostituzione che apre in i; aperta fino in fondo copre fino in fondo. */
function fineSostituzione(testo, i, carta = {}) { const k = finePezzo(testo, i, carta); return k < 0 ? testo.length : k; }
/* La forma prudente: la carta non riesce a leggere tutto il comando (un apice, una sostituzione o un here-string restano aperti, un
   escape non ha seguito). Allora copre solo il segreto, mostra tutto il resto, lo dice e non offre il sì per la sessione. */
const AVVISO_DUBBIO = '[la carta non riesce a leggere tutto questo comando: controllalo]';
/* Cura 029 (righe 174, 177, 179): dentro $( o fra backtick, con sh, un # a inizio parola apre un commento di bash che la
   carta non segue; la sostituzione continua sulle righe dopo. La carta lo dice e basta, senza imitare i commenti.
   G5 (giudice 19/12): anche dopo ) < > (e { } in PowerShell); fuori dai pezzi, un commento o un here-doc seguiti da un a capo. */
const commentoQui = (testo, k, carta) => testo[k] === '#' && (carta.posix ? /[\s()<>;|&\x60]/u : /[\s(){};|&,]/u).test(testo[k - 1] ?? ' ');
const commentoDentro = (testo, k, carta) => Boolean(carta.rigida && carta.posix && commentoQui(testo, k, carta));
const hereDoc = (testo, i, carta) => carta.posix && testo.startsWith('<<', i) && testo[i - 1] !== '<' && testo[i + 2] !== '<';
/* G6 (reperto 2): powershell -enc (ogni prefisso di -EncodedCommand, e -ec) è un blocco che la carta non sa leggere.
   G7 (M1): PowerShell accetta come trattino anche U+2013, U+2014 e U+2015; in cmd i ^ si tolgono tutti prima (pow^ershell -e^nc).
   G7: il filtro del prezzo (commenti e here-doc «innocui» saltati) è tolto: un commento o un here-doc su più righe restano dubbi;
   i falsi dubbi sono un prezzo accettato, la riprogettazione è nella 0.2.10. */
const COMANDO_CIFRATO = /(?:^|[^\w.-])(?:powershell|pwsh)(?:\.exe)?["']?(?=[ \t])([^\r\n;&|]*)/giu;
const opzioneCifrata = (p) => { const o = /^["']?(?:[-–—―]{1,2}|\/)([a-z]+)/iu.exec(p)?.[1]?.toLowerCase() ?? ''; return o === 'ec' || (o[0] === 'e' && 'encodedcommand'.startsWith(o)); };
const cifrato = (testo) => [...testo.matchAll(COMANDO_CIFRATO)].some((m) => m[1].split(/[ \t]+/u).some(opzioneCifrata));
/* G6 (reperto 4): in cmd un ^ fuori dalle doppie davanti a un carattere comune non cambia il comando (c^url è curl): si toglie prima.
   tolto riceve la posizione di ogni ^ che se ne va. */
const senzaCaretInutili = (testo, tolto = () => {}) => testo.replace(/\^([\p{L}\p{N}_.:@/=+-])|\^[\s\S]|"[^"\r\n]*"?/gu, (m, c, dove) => {
  if (c === undefined) return m;
  tolto(dove);
  return c;
});
function letturaDubbia(comando, cartaDelComando) {
  const carta = { ...cartaDelComando, rigida: true };
  if (cifrato(carta.cmd ? comando.replace(/\^/gu, '') : comando)) return true;
  const testo = carta.cmd ? senzaCaretInutili(comando) : comando;
  for (let i = 0; i < testo.length;) {
    if ((((carta.posix || carta.ps) && commentoQui(testo, i, carta)) || hereDoc(testo, i, carta)) && testo.includes('\n', i)) return true;
    if (escapeDellaShell(testo, i, carta)) { if (i + 1 >= testo.length) return true; i += 2; continue; }
    if (apreUnPezzo(testo, i, carta)) { const k = finePezzo(testo, i, carta); if (k < 0) return true; i = k; continue; }
    i++;
  }
  return false;
}
export const AVVISO_LETTURA_DUBBIA = AVVISO_DUBBIO;
/* Lotto 1c (giudice 27/12): i segni che mettiamo noi possono essere già scritti nel testo, e allora una lettura non si allinea. Prima di
   tutte le letture l ultima «t» di ogni segno già scritto diventa un carattere privato che nel testo non c è, a pari lunghezza; alla fine
   torna «t». Dell avviso si cambia la parte fra le quadre: lo spazio davanti può nascere da un a capo scritto. Chi riconosce un segno
   apposta (valore già coperto, avviso già detto) accetta anche quello cambiato. Se i caratteri privati sono tutti presi, resta com è. */
const conUnAltraT = (segno, t) => { const k = segno.lastIndexOf('t'); return segno.slice(0, k) + t + segno.slice(k + 1); };
const SEGNI_NOSTRI = [SEGRETO_OSCURATO, AVVISO_ESECUZIONE.trim(), AVVISO_DUBBIO];
const comeForma = (segno) => conUnAltraT(segno.replace(/[[\]]/gu, '\\$&'), '[t\\uE000-\\uF8FF]');
const SEGNO_COPERTO = new RegExp(`^${comeForma(SEGRETO_OSCURATO)}$`, 'u');
const AVVISO_QUI = new RegExp(comeForma(AVVISO_ESECUZIONE), 'uy');
const AVVISO_IN_FONDO = new RegExp(`${comeForma(AVVISO_ESECUZIONE)}$`, 'u');
const eGiaCoperto = (valore) => valore.length === SEGRETO_OSCURATO.length && SEGNO_COPERTO.test(valore);
function avvisoDiEsecuzioneIn(testo, i) {
  if (testo[i] !== ' ' || testo[i + 1] !== '[') return false;
  AVVISO_QUI.lastIndex = i;
  return AVVISO_QUI.test(testo);
}
function conISegniCambiati(testo) {
  const comeEra = { cambiato: testo, rimetti: (s) => s };
  if (!SEGNI_NOSTRI.some((segno) => testo.includes(segno))) return comeEra;
  const presenti = new Set(testo.match(/[\uE000-\uF8FF]/gu));
  let n = 0xe000;
  while (n <= 0xf8ff && presenti.has(String.fromCharCode(n))) n++;
  if (n > 0xf8ff) return comeEra;
  const libero = String.fromCharCode(n);
  let cambiato = testo;
  for (const segno of SEGNI_NOSTRI) cambiato = cambiato.replaceAll(segno, conUnAltraT(segno, libero));
  return { cambiato, rimetti: (s) => s.replaceAll(libero, 't') };
}
export function letturaDelComandoDubbia(testo, shell) {
  // Giro 4 (giudice 18/12): la shell della DOMANDA in attesa, quella vera della carta; nessuna lettura multipla.
  return typeof testo === 'string' && letturaDubbia(testo, interpreteDellaCarta(testo, shell));
}
function codaDopoLeSostituzioni(testo, fine, carta, opzioni) {
  if (carta.cmd || carta.prudente) return fine;
  while (fine < testo.length && apreSostituzione(testo, fine, carta)) {
    const dopo = fineSostituzione(testo, fine, carta);
    fine = Math.max(dopo, fineLetterale(testo, dopo, carta, opzioni));
  }
  return fine;
}
/* Il valore con le sole sostituzioni vere in chiaro e ogni pezzo letterale coperto; null se non ce n è: allora si copre intero.
   Fra apici singoli (sh, PowerShell) niente è una sostituzione; in cmd nemmeno. Dentro doppie esterne (echo "X='a$(id)'") l apice
   singolo è testo e la sostituzione resta vera. */
function copriIlValore(valore, carta, aperto = '') {
  if (carta.cmd || carta.prudente) return null;
  let fuori = '', q = '', letterale = false, trovate = false;
  for (let i = 0; i < valore.length;) {
    const c = valore[i];
    if (q !== "'" && apreSostituzione(valore, i, carta)) {
      const k = fineSostituzione(valore, i, carta);
      // La sostituzione resta leggibile, ma un pezzo fra apici con la forma di un segreto dentro di lei no (G6).
      fuori += copriIPezzi(valore.slice(i, k)); i = k; letterale = false; trovate = true; continue;
    }
    if ((c === '"' || (c === "'" && aperto !== '"')) && (!q || q === c)) { q = q ? '' : c; fuori += c; letterale = false; i++; continue; }
    if (!letterale) fuori += SEGRETO_OSCURATO;
    letterale = true;
    i += c === '\\' || (carta.ps && c === '\x60') ? 2 : 1;
  }
  return trovate ? fuori : null;
}

function oscuraNomiNelComando(testo, carta) {
  const riletto = carta.mostraEseguiti ? nomeRiletto(testo, carta) : null;
  const finoA = statoApici(testo, carta);
  let da = 0, fuori = '';
  for (const m of testo.matchAll(NOME_NEL_COMANDO)) {
    if (m.index < da) continue;
    const json = m[3] !== undefined;
    const nome = m[3] ?? m[4] ?? m[5];
    const esito = segretoNelNome(nome, json);
    if (!esito) continue;
    const inizio = m.index + m[0].length;
    const conDollaro = !json && (m[4] !== undefined || /\$(?:env:)?$/iu.test(testo.slice(Math.max(0, m.index - 5), m.index)));
    // Il lato destro non quotato di $env:NOME= o $NOME= è un comando PowerShell: resta coperto su carta, registro e disco, e sulla
    // carta porta l avviso. Restano leggibili solo @( e @{, che aprono una sottoespressione vera.
    const quotato = apiceConDollaro(testo, inizio);
    // Reperto C: @"…"@ e @'…'@ sono un valore quotato, non un comando.
    const eseguitoPs = conDollaro && !quotato && !/["'‘’“”]/u.test(testo[inizio]) && !/^@["']\r?\n/u.test(testo.slice(inizio, inizio + 4));
    if (eseguitoPs && /^@[({]/u.test(testo.slice(inizio))) continue;
    if (!conDollaro && !json && /=[ \t]+$/u.test(m[0]) && !quotato && !/["']/u.test(testo[inizio])) continue;
    const barre = json && testo.startsWith(m[1] + m[2], inizio) ? m[1] : '';
    const stato = finoA(inizio);
    // In cmd, SET include gli spazi fino all'operatore, anche dentro /c "...".
    const set = !json && !carta.posix && !carta.ps && /\bset[ \t]+"?$/iu.test(testo.slice(Math.max(0, m.index - 32), m.index));
    const opzioni = { ...stato, json, barre, set, unito: !json && m[0].includes('=') };
    // Sulla carta il valore di NOME= si legge intero, fin dove la shell lo prende, e si decide sulla sua forma.
    const allaForma = Boolean(riletto && !json && m[0].includes('='));
    let fine = fineLetterale(testo, inizio + barre.length, carta, allaForma ? { ...opzioni, eseguito: true } : opzioni);
    // TOKEN=abc$(id)def: la coda letterale dopo una sostituzione non quotata è dello stesso valore e si copre con lui.
    if (allaForma) fine = codaDopoLeSostituzioni(testo, fine, carta, { ...opzioni, eseguito: true });
    if (fine <= inizio + barre.length) {
      // Sul disco una sostituzione pura resta leggibile, ma non il pezzo fra apici con la forma di un segreto.
      const tutta = !json && m[0].includes('=') ? fineLetterale(testo, inizio, carta, { ...opzioni, eseguito: true }) : inizio;
      const pezzo = testo.slice(inizio, tutta);
      if (copriIPezzi(pezzo) !== pezzo) { fuori += testo.slice(da, inizio) + copriIPezzi(pezzo); da = tutta; }
      continue;
    }
    const q = json && testo.startsWith(barre + m[2], inizio) ? barre + m[2] : '';
    const chiuso = q && testo.slice(fine - q.length, fine) === q;
    const valore = testo.slice(inizio + q.length, chiuso ? fine - q.length : fine);
    if (!valore || eGiaCoperto(valore.replace(QUOTATURA, '')) || siNoLeggibile(nome, valore)
      || (VALORE_NULLO.test(valore) && !nomeDellaBase(nome))
      || (esito === 'contatore' && CIFRE.test(valore.replace(/^["']|["']$/gu, '')))) continue;
    const rilegge = allaForma && (eseguitoPs || riletto(nome, m.index, fine));
    // Rilettura avversaria, ALTO 1: un valore dopo un nome segreto è SEMPRE coperto, qualunque forma abbia (Summer2024!, frasi con
    // spazi). Restano visibili solo il valore che il comando rilegge ed esegue (R6) e le sostituzioni vere dentro il valore; l avviso
    // compare solo allora, mai su una variabile che resta una variabile (PASSWORD=x psql).
    // R6 (giudice 18/12): anche il valore riletto resta coperto; l avviso dice che la variabile si rilegge, e di lui si vedono solo
    // le sostituzioni vere.
    const sostituzioni = allaForma ? copriIlValore(valore, carta, stato.aperto) : null;
    if (rilegge || sostituzioni) {
      fuori += testo.slice(da, inizio) + (sostituzioni ?? q + coperto(valore, carta) + (chiuso ? q : ''));
      // In cmd il valore di set arriva fino a & e può già finire con l avviso: una seconda lettura non lo ripete.
      // Giro 3: le doppie che racchiudono il valore si tolgono prima, PASSWORD="$(id)" vale come PASSWORD=$(id).
      const nudo = valore.length > 1 && valore.startsWith('"') && valore.endsWith('"') ? valore.slice(1, -1) : valore;
      const solaSostituzione = !rilegge && sostituzioni === valore && !/["']/u.test(nudo);
      if (!solaSostituzione && !avvisoDiEsecuzioneIn(testo, fine) && !AVVISO_IN_FONDO.test(valore)) fuori += AVVISO_ESECUZIONE;
    } else fuori += testo.slice(da, inizio) + q + coperto(valore, carta) + (chiuso ? q : '');
    da = fine;
  }
  return da ? fuori + testo.slice(da) : testo;
}

/* Inizio e fine del blocco di una chiave privata: il lettore delle righe sta in segreti-viste.mjs e li riceve da qui. */
const INIZIO_PEM = new RegExp(FORME_DI_SEGRETO[0].source, 'gu');
const FINE_PEM = new RegExp(`${DASH5}END ${ETICHETTA_PRIVATA}${DASH5}`, 'uy');

function oscuraParteDelComando(comando, shell, destinazione, intero = comando, prudente = false, comePrima = false) {
  const carta = interpreteDellaCarta(comando, shell);
  const testo = carta.cmd ? senzaCaretInutili(comando) : comando;
  carta.intero = intero;
  carta.mostraEseguiti = destinazione === 'carta';
  // Con la shell ignota un $env: dice PowerShell: il registro e la riga del PC lo leggono così; la carta resta alla lettura che mostra i separatori.
  carta.curve = carta.curve && !carta.mostraEseguiti;
  if (carta.curve) carta.ps = true;
  carta.prudente = carta.mostraEseguiti && prudente;
  carta.disco = destinazione === 'disco';
  if (comePrima) return oscuraDopoLeChiavi(oscuraPemNelComando(testo, INIZIO_PEM, FINE_PEM, SEPARATORE_PEM_DI_PRIMA), carta);
  const senzaChiavi = oscuraPemNelComando(testo, INIZIO_PEM, FINE_PEM), oggi = oscuraDopoLeChiavi(senzaChiavi, carta);
  return senzaChiavi === testo ? oggi : piuCoperto(testo, oggi, oscuraDopoLeChiavi(testo, carta));
}
/* `PASSWORD=` passa per una riga di chiave privata, e il valore dopo resta senza nome: col blocco di una chiave si legge anche il testo di
   partenza e si uniscono i tratti (qui e in oscuraComeScritto). La riga resta coperta, perché una chiave può finire per caso con un nome. */
function oscuraDopoLeChiavi(testo, carta) {
  let fuori = testo;
  for (const forma of FORME_DEL_COMANDO) fuori = fuori.replace(forma, SEGRETO_OSCURATO);
  fuori = oscuraCredenzialiDegliStrumenti(fuori, carta);
  fuori = oscuraNomiNelComando(fuori, carta);
  const finoA = statoApici(fuori, carta);
  return fuori.replace(URL_CON_CREDENZIALI, (_, schema, credenziali, pos) => schema + credenzialiCoperte(credenziali, carta, finoA(pos).aperto) + '@');
}
/* Giro 4 (ALTO 2): «utente:password@» si copre fino alla @. Sulla carta restano visibili solo le sostituzioni VERE ($( ${ e il backtick in
   posix o con la shell ignota, $( ${ in PowerShell): fra apici e in cmd il $ è testo. Il registro e la riga del PC coprono tutto. */
function credenzialiCoperte(credenziali, carta, aperto) {
  /* Fuori dagli apici un separatore vero chiude le credenziali: da lì in poi è un comando, visibile come prima del giro 4. */
  const taglio = aperto ? -1 : credenziali.search(/[;&|<>\r\n]/u);
  if (taglio >= 0) return credenzialiCoperte(credenziali.slice(0, taglio), carta, aperto) + credenziali.slice(taglio);
  if (!credenziali) return '';
  if (!carta.mostraEseguiti || carta.cmd || aperto === "'") return SEGRETO_OSCURATO;
  const apre = carta.ps ? /\$[({]/gu : /\$[({]|\x60/gu;
  let fuori = '', da = 0;
  for (let m = apre.exec(credenziali); m; m = apre.exec(credenziali)) {
    const fine = Math.max(fineSostituzione(credenziali, m.index, carta), m.index + 1);
    fuori += (m.index > da ? SEGRETO_OSCURATO : '') + credenziali.slice(m.index, fine);
    da = apre.lastIndex = fine;
  }
  return fuori + (da < credenziali.length ? SEGRETO_OSCURATO : '');
}
/** La copia che può restare su disco non contiene l'eccezione visiva R6. */
export function comandoPerIlRegistro(testo, shell) {
  return oscuraComando(testo, shell, 'evento');
}

export function domandaPerIlDisco(record) {
  if (record?.type !== 'ApprovalRequested' || !record.azione) return record;
  const azione = { ...record.azione };
  // MEDIO 3: gli argomenti possono arrivare già passati dalla carta; l avviso è solo per la vista e non va su disco.
  const copri = s => oscuraComando(s.split(`${AVVISO_DUBBIO}\n`).join(''), azione.shellDellaCarta, 'disco').split(AVVISO_ESECUZIONE).join('');
  function argomenti(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v).map(([k, s]) => [k, eIlComando(k) && typeof s === 'string' ? copri(s) : s]));
  }
  for (const k of ['comando', 'comandoEsatto', 'command', 'exactCommand', 'cmd']) {
    if (typeof azione[k] === 'string') azione[k] = copri(azione[k]);
  }
  if (azione.argomenti) azione.argomenti = argomenti(azione.argomenti);
  if (Array.isArray(azione.gruppo?.chiamate)) {
    azione.gruppo = { ...azione.gruppo, chiamate: azione.gruppo.chiamate.map(c =>
      c?.argomenti ? { ...c, argomenti: argomenti(c.argomenti) } : c) };
  }
  return { ...record, azione };
}

/* 0.2.10 (rilettura avversaria delle maschere del PC): nella PROSA (un file letto, una memoria) anche `Authorization: Basic <base64>`,
   l intestazione di un curl o di un file .http, resta un segreto: utente:password in base64. Solo un valore con la forma di un segreto
   (`valoreCheSembraUnSegreto`): «Authorization: Basic authentication» resta prosa. Hermes copre le intestazioni ovunque (`hermes-agent-2026-12-02/agent/redact.py:1576`). */
const AUTORIZZAZIONE_BASIC = /(authorization["']?\s{0,16}:\s{0,16}["']?basic\s{1,16})([A-Za-z0-9+/]{8,4096}={0,2})(?![A-Za-z0-9+/=])/giu;
const copriBasic = (tutto, davanti, valore) => (valoreCheSembraUnSegreto(valore) ? `${davanti}${SEGRETO_OSCURATO}` : tutto);

/* 0.2.10, coda 149: `Basic` e `token` senza «Authorization:» davanti. Solo qui, dove si copre: in FORME_DI_SEGRETO farebbero nascere domande
   nuove sui file. `Basic`: base64 di utente:password a ogni lunghezza, o 20+ con lettere e cifre. `token`: 20+ con lettere e cifre (uno sha
   si copre); resta solo un percorso fatto di parole, con un'estensione in fondo. */
const SCHEMA_BASIC = /(?<![A-Za-z0-9])(basic\s+)([A-Za-z0-9+/]+={0,2})/giu;
const SCHEMA_TOKEN = /(?<![A-Za-z0-9])(token\s+)([A-Za-z0-9._~+/-]+=*)/giu;
const PEZZO_DI_PERCORSO = /^(?:\.{0,2}|~|[A-Za-z]{1,24}\d{0,3}(?:[._-](?:[A-Za-z]{1,24}\d{0,3}|\d{1,4}))*)$/u;
const lungoConCifre = (v) => v.length >= 20 && /[A-Za-z]/u.test(v) && /\d/u.test(v);
const percorsoDiParole = (v) => v.includes('/') && /\.[A-Za-z]{1,5}\d?$/u.test(v) && v.split('/').every((p) => PEZZO_DI_PERCORSO.test(p));
const ALFABETO_BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function utenteEPassword(base64) {
  const nudo = base64.replace(/=+$/u, '');
  if (nudo.length % 4 === 1 || (nudo !== base64 && base64.length % 4 !== 0)) return false;
  let resto = 0, bit = 0, ottetti = '';
  for (const c of nudo) {
    resto = ((resto << 6) | ALFABETO_BASE64.indexOf(c)) & 0xfff;
    bit += 6;
    if (bit >= 8) { bit -= 8; ottetti += `%${((resto >> bit) & 255).toString(16).padStart(2, '0')}`; }
  }
  try {
    const letto = decodeURIComponent(ottetti);
    return letto.includes(':') && !/\p{Cc}/u.test(letto);
  } catch { return false; }
}
const copriSchemaBasic = (tutto, davanti, v) => (lungoConCifre(v) || utenteEPassword(v) ? `${davanti}${SEGRETO_OSCURATO}` : tutto);
const copriSchemaToken = (tutto, davanti, v) => (lungoConCifre(v) && !percorsoDiParole(v) ? `${davanti}${SEGRETO_OSCURATO}` : tutto);

function oscura(testo, soloSeSembraUnSegreto) {
  if (typeof testo !== 'string' || testo === '') return testo;
  const coperta = oscuraComeScritto(testo, soloSeSembraUnSegreto);
  if (!HA_UN_A_CAPO_SCRITTO.test(coperta)) return coperta;
  const { cambiato, rimetti } = conISegniCambiati(testo);
  return rimetti(rileggiGliACapoScritti(cambiato, cambiato === testo ? coperta : oscuraComeScritto(cambiato, soloSeSembraUnSegreto), [conACapoVeri],
    (vista) => oscuraComeScritto(vista, soloSeSembraUnSegreto)));
}
/* Un a capo vero fra «Bearer» e il valore resta: si copre solo il valore, e il testo tiene le sue righe. */
const BEARER_E_A_CAPO = /^bearer[^\S\r\n\u2028\u2029]*[\r\n\u2028\u2029]\s*/iu;
const copriLaForma = (tutto) => (BEARER_E_A_CAPO.exec(tutto)?.[0] ?? '') + SEGRETO_OSCURATO;
/* Su un comando un a capo vero dopo «bearer» apre un altro comando, che la carta deve mostrare: lì solo spazi e tabulazioni. */
const FORME_DEL_COMANDO = Object.freeze(FORME_GLOBALI.map((forma) => new RegExp(forma.source.replace('bearer\\s+', () => 'bearer[ \\t]+'), forma.flags)));
function oscuraComeScritto(testo, soloSeSembraUnSegreto) {
  let senzaChiavi = testo;
  for (const blocco of BLOCCHI_PEM) senzaChiavi = senzaChiavi.replace(blocco, SEGRETO_OSCURATO);
  const oggi = oscuraFormeENomi(senzaChiavi, soloSeSembraUnSegreto);
  /* una forma coperta può essersi presa il nome che le sta attaccato: credenziali e nomi si leggono anche sul testo di partenza */
  if (oggi === testo) return oggi;
  return piuCoperto(testo, piuCoperto(testo, oggi, oscuraCredenzialiENomi(testo, soloSeSembraUnSegreto)), testo.replace(BLOCCO_A_PIU_BARRE, SEGRETO_OSCURATO));
}
function oscuraCredenzialiENomi(testo, soloSeSembraUnSegreto) {
  const fuori = soloSeSembraUnSegreto ? testo.replace(PYPI_GLOBALE, SEGRETO_OSCURATO).replace(AUTORIZZAZIONE_BASIC, copriBasic) : oscuraCredenzialiDegliStrumenti(testo);
  return oscuraValoriDopoUnNome(fuori, soloSeSembraUnSegreto);
}
function oscuraFormeENomi(testo, soloSeSembraUnSegreto) {
  let fuori = testo;
  for (const forma of FORME_GLOBALI) fuori = fuori.replace(forma, copriLaForma);
  fuori = oscuraCredenzialiENomi(fuori, soloSeSembraUnSegreto).replace(URL_CON_CREDENZIALI, `$1${SEGRETO_OSCURATO}@`);
  return fuori.replace(SCHEMA_BASIC, copriSchemaBasic).replace(SCHEMA_TOKEN, copriSchemaToken);
}
/** La lettura di prima del 27/12/2026: chi unisce più letture la aggiunge, e ciò che copriva resta coperto per costruzione. */
export function oscuraFormeComePrima(testo) {
  const senzaChiavi = [...BLOCCHI_PEM, ...FORME_DEL_COMANDO].reduce((fuori, forma) => fuori.replace(forma, SEGRETO_OSCURATO), testo);
  return oscuraCredenzialiENomi(senzaChiavi, false).replace(URL_CON_CREDENZIALI, `$1${SEGRETO_OSCURATO}@`);
}

/** Il testo contiene qualcosa che ha la forma di una chiave vera? Il NOME della forma, o `null`. */
export function formaDiSegretoNelTesto(testo) {
  if (typeof testo !== 'string' || testo === '') return null;
  return formaComeScritta(testo) ?? (HA_UN_A_CAPO_SCRITTO.test(testo) ? formaComeScritta(conACapoVeri(testo)) : null);
}
function formaComeScritta(testo) {
  for (const forma of FORME_DI_SEGRETO) {
    for (const trovato of testo.matchAll(new RegExp(forma.source, `${forma.flags}g`))) {
      if (!eUnSegnapostoNoto(trovato[0])) return forma.source.slice(0, 40);
    }
  }
  return null;
}

/*
 * 0.2.4, blocco 1, voce 5 (L 1, la «prima voce» della 0.2.3 rimasta in parte): mentre gli argomenti ARRIVANO a pezzi, un segreto spezzato
 *   fra due pezzi si vedeva per un attimo — `sk-proj-…` sotto la lunghezza minima, `Bearer …` prima dei 20 caratteri, il valore di
 *   `password=` a metà — perché la forma riconosce solo il token intero. Come le guardie di flusso (si trattiene SOLO la coda che può ancora
 *   diventare un segreto, e l'uscita non dipende da dove cade il taglio) e come Hermes che oscura solo righe intere
 *   (`gateway/session_managed_worker_log.py:70-80`): l'ultima parola ancora aperta diventa «…» se comincia come una forma di chiave, se
 *   viene dopo `Bearer` o dopo un nome di segreto. Il resto passa dalle stesse maschere di sempre. La coda si legge da destra, una volta,
 *   entro 20.000 caratteri (più del JWT più lungo che le forme conoscono): lineare.
 */
/* gli inizi delle forme di FORME_DI_SEGRETO: una coda che comincia con uno di loro, o che ne è ancora l'inizio (da 2 caratteri), si trattiene */
const INIZI_DI_FORMA = Object.freeze(['sk-', 'sk_', 'rk_', 'ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_', 'github_pat_', 'glpat-', 'gloas-', 'gldt-', 'glrtr-',
  'glrt-', 'glcbt-', 'glptt-', 'glft-', 'glimt-', 'glagent-', 'glwt-', 'glsoat-', 'glffct-', 'xoxa-', 'xoxb-', 'xoxp-', 'xoxr-', 'xoxs-', 'xapp-',
  'AIza', 'AKIA', 'ASIA', 'hf_', 'npm_', 'gsk_', 'xai-', 'eyJ', '-----BEGIN']);
const apreUnaForma = (coda) => INIZI_DI_FORMA.some((inizio) => coda.startsWith(inizio) || (coda.length >= 2 && inizio.startsWith(coda)));
const CARATTERE_DI_TOKEN = /[A-Za-z0-9_.+/=~-]/u;
const CODA_MASSIMA = 20_000;
/* 0.2.10, coda 149: il separatore prima della coda (spazi, a capo veri o scritti) si salta all'indietro; oltre il tetto (-1) si trattiene. */
const TETTO_DEL_SEPARATORE = 4096;
const SCHEMA_PRIMA_DELLA_CODA = /(?:^|[_-])(?:basic|token)$|bearer$/iu;
const eUnaLetteraDiACapo = (testo, i) => i > 0 && testo[i - 1] === '\\' && /[nrt]/u.test(testo[i] ?? '');
function primaDelSeparatore(testo, fine) {
  let i = fine;
  while (i > 0 && fine - i <= TETTO_DEL_SEPARATORE) {
    if (/\s/u.test(testo[i - 1])) i -= 1;
    else if (eUnaLetteraDiACapo(testo, i - 1)) {
      i -= 1;
      while (i > 0 && testo[i - 1] === '\\' && fine - i <= TETTO_DEL_SEPARATORE) i -= 1;
    } else return i;
  }
  return i > 0 ? -1 : 0;
}
function primaDellaVirgoletta(testo, fine) {
  if (!/["']/u.test(testo[fine - 1] ?? '')) return fine;
  let i = fine - 1;
  while (i > 0 && testo[i - 1] === '\\' && fine - i <= TETTO_DEL_SEPARATORE) i -= 1;
  return i;
}
/* la parola che finisce lì; se comincia con la lettera di un a capo scritto, anche senza quella lettera */
function paroleCheFinisconoA(testo, fine) {
  const parola = /[A-Za-z0-9_-]{1,256}$/u.exec(testo.slice(Math.max(0, fine - 257), fine))?.[0];
  if (parola === undefined) return [];
  return eUnaLetteraDiACapo(testo, fine - parola.length) && parola.length > 1 ? [parola, parola.slice(1)] : [parola];
}
function siTrattiene(testo, i) {
  if (apreUnaForma(testo.slice(i))) return true;
  const primaDi = primaDelSeparatore(testo, i);
  if (primaDi === -1) return true;
  if (primaDi < i && paroleCheFinisconoA(testo, primaDi).some((parola) => SCHEMA_PRIMA_DELLA_CODA.test(parola))) return true;
  const uguale = primaDelSeparatore(testo, primaDellaVirgoletta(testo, primaDi));
  if (uguale === -1) return true;
  if (!/[:=]/u.test(testo[uguale - 1] ?? '')) return false;
  const nome = primaDelSeparatore(testo, uguale - 1);
  return nome === -1 || paroleCheFinisconoA(testo, primaDellaVirgoletta(testo, nome)).some((parola) => segretoNelNome(parola, false) !== false);
}
export function oscuraTestoInArrivo(testo) {
  if (typeof testo !== 'string' || testo === '') return testo;
  let i = testo.length;
  const limite = Math.max(0, testo.length - CODA_MASSIMA);
  while (i > limite && CARATTERE_DI_TOKEN.test(testo[i - 1])) i -= 1;
  if (i === testo.length) return oscuraFormeDiSegreto(testo);
  /* `\nsk-…`: la coda comincia dopo la lettera dell'a capo scritto; ma `\npm_…` può anche essere una barra e poi la chiave: si provano tutte e due */
  const inizi = eUnaLetteraDiACapo(testo, i) && i + 1 < testo.length ? [i, i + 1] : [i];
  const taglio = inizi.find((da) => siTrattiene(testo, da));
  return taglio === undefined ? oscuraFormeDiSegreto(testo) : `${oscuraFormeDiSegreto(testo.slice(0, taglio))}${TAGLIATO}`;
}
