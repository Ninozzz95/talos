/* GENERATED from harness-ui/src/segnalazione-comune.mjs by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:23d880e5369d76f027fbee22c469e7290a367239623d4f39a4a1e5a20ad74e5b */
/*
 * ⭐ SEGNALAZIONI, NUCLEO COMUNE (riga 86 del registro, lotto N0; FORMA-SEGNALAZIONI-86.md §6). Una funzione sola per i tre prodotti
 *   (PC, CLI, telefono): `preparaSegnalazione` prende ciò che la persona ha scelto e restituisce l anteprima, l indirizzo di GitHub e il
 *   file. NON apre niente, NON scrive file, NON usa la rete: lo fa l ospite (PC `apriIndirizzo`, CLI `openInBrowser`, telefono
 *   `openTalosLinkOnce(url, 'system_browser')`), che prima di aprire ricontrolla l indirizzo con `indirizzoAmmesso`.
 * ⛔ JS puro: nessun import di node:, del DOM o della rete. Importa solo `forme-di-segreto.mjs` (che importa solo `segreti-viste.mjs`, senza import). CLI e telefono non
 *   importano harness-ui/src: avranno una copia GENERATA con la prova d impronta (lotto N1). Chi cambia questo file rigenera le copie.
 * La segnalazione su GitHub è PUBBLICA. Ordine fisso del mascheramento su OGNI campo (titolo, descrizione, diagnostica, ogni messaggio):
 *   0. testo invisibile e caratteri di controllo tolti PRIMA di tutto (cura 1, pezzo 3: prima si toglievano per ultimi);
 *   1. i valori noti dell ospite (`segretiNoti`, le chiavi configurate) → `[redacted]`; i valori non finiscono mai nell esito;
 *   2. la vista unita (chiavi spezzate da a capo, spazi, markdown), `oscuraFormeDiSegreto` e le forme delle sole segnalazioni;
 *   3. cartella di casa → ~, percorsi (salvo `percorsi: true`), email, nome utente, nome del PC, IP non locali, telefoni.
 *   Poi il controllo residuo (forme, vista unita, valori noti, rete di sicurezza): se resta qualcosa, `bloccata` col nome del campo e
 *   l indice (`bloccoDove`), niente URL né file.
 * Concorrenti: Gemini CLI apre un URL che le impostazioni possono sovrascrivere (bugCommand.ts:107-108) e senza mascheramento; qui base e
 *   modelli sono costanti congelate. Claude Code e Codex caricano sui loro server; qui niente parte: la persona invia col suo account.
 */
import { conIPercorsiInteri, oscuraFormeDiSegreto, formaDiSegretoNelTesto, FORME_DI_SEGRETO, SEGRETO_OSCURATO } from './forme-di-segreto.mjs';

export const PRODOTTI = Object.freeze(['desktop', 'cli', 'mobile']);
export const TIPI_DI_SEGNALAZIONE = Object.freeze(['bug', 'wrong_answer', 'idea']);
export const INDIRIZZO_NUOVA_SEGNALAZIONE = 'https://github.com/Ninozzz95/talos/issues/new';
/* Il limite di GitHub non è documentato (solo il 414): ~6.000 caratteri codificati stanno larghi sotto gli 8 KB delle righe di richiesta. */
export const TETTO_INDIRIZZO = 6000;
/* Fisse e in inglese: sono per chi legge le segnalazioni sul repo. Il tipo va nel TITOLO (`labels=` vuole un permesso: 404). */
export const ETICHETTE_DEL_TIPO = Object.freeze({ bug: '[Bug]', wrong_answer: '[Wrong answer]', idea: '[Idea]' });
/* Gli `id` dei campi nei modelli .github/ISSUE_TEMPLATE/<prodotto>.yml (desktop.yml :18 cosa, :34 diagnostica; `estratto` dal lotto N1). */
export const CAMPI_DEL_MODELLO = Object.freeze({ descrizione: 'what', diagnostica: 'diagnostics' }); // cura 3: niente più estratto
/* Le intestazioni dell anteprima: le stesse etichette del modello (desktop.yml :20 «What happened», :36 «Diagnostics»). */
const INTESTAZIONI = Object.freeze({ descrizione: 'What happened', diagnostica: 'Diagnostics' });
/* Sotto questa lunghezza una descrizione non dice più niente: se per tenere la diagnostica bisognerebbe accorciarla di più, esce la
   diagnostica, non la descrizione (la regola della finestra del PC dal 29/10). */
const DESCRIZIONE_UTILE = 600;
const VALORE_NOTO_MINIMO = 4;

const prodottoValido = (prodotto) => {
  if (typeof prodotto !== 'string' || !PRODOTTI.includes(prodotto)) throw new TypeError(`prodotto must be one of ${PRODOTTI.join(', ')}`);
  return prodotto;
};
export const modelloDelProdotto = (prodotto) => `${prodottoValido(prodotto)}.yml`;
/*
 * Cura 2, pezzo C: il TITOLO di una issue si vede negli elenchi e nelle notifiche. Una riga sola, «#1», «Closes #3» e «@nome» tra apici
 *   (niente collegamenti né menzioni), tetto di lunghezza; un segnaposto tagliato a metà si toglie intero.
 */
export const TETTO_TITOLO = 120;
export function titoloInnocuo(titolo) {
  let t = String(titolo ?? '').replace(/\s+/gu, ' ').trim();
  t = t.replace(/(?<![\p{L}\p{N}_`/.@-])@([A-Za-z0-9][A-Za-z0-9-]{0,38}(?:\/[A-Za-z0-9_.-]+)?)/gu, '`@$1`')
    .replace(/(?<![\p{L}\p{N}_`&])((?:[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+)?#\d+)/gu, '`$1`')
    .replace(/(?<![\p{L}\p{N}_`])(GH-\d+)/giu, '`$1`');
  if ([...t].length > TETTO_TITOLO) t = `${[...t].slice(0, TETTO_TITOLO).join('').replace(/\[[^\]]*$/u, '').replace(/`[^`]*$/u, '').trimEnd()}...`;
  return t;
}
export const titoloCompleto = (tipo, titolo) => `${ETICHETTE_DEL_TIPO[tipo] ?? ETICHETTE_DEL_TIPO.bug} ${String(titolo ?? '').trim()}`;

/** L indirizzo di GitHub con i campi del modulo. La base e il modello NON vengono dai parametri: solo il prodotto (dall elenco) li sceglie. */
/** La lista CHIUSA dei parametri dell indirizzo (R7): nient altro (labels, assignees, projects, milestone...) e nessuna chiave ripetuta. */
export const PARAMETRI_AMMESSI = Object.freeze(['template', 'title', ...Object.values(CAMPI_DEL_MODELLO)]);
export function indirizzoConCampi(prodotto, campi = {}) {
  const q = new URLSearchParams({ template: modelloDelProdotto(prodotto) });
  for (const [nome, valore] of Object.entries(campi)) if (typeof valore === 'string' && nome !== 'template' && PARAMETRI_AMMESSI.includes(nome)) q.set(nome, valore);
  return `${INDIRIZZO_NUOVA_SEGNALAZIONE}?${q}`;
}

/** Il ricontrollo dell ospite prima di aprire: https, github.com senza credenziali né porta, il percorso del repo, un modello dell elenco. */
export function indirizzoAmmesso(url) {
  if (typeof url !== 'string' || !url.startsWith(`${INDIRIZZO_NUOVA_SEGNALAZIONE}?template=`)) return false;
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.host !== 'github.com' || u.hash) return false;
  if (`${u.origin}${u.pathname}` !== INDIRIZZO_NUOVA_SEGNALAZIONE) return false;
  const chiavi = [...u.searchParams.keys()];
  if (chiavi.some((k) => !PARAMETRI_AMMESSI.includes(k)) || new Set(chiavi).size !== chiavi.length) return false;
  return PRODOTTI.some((p) => u.searchParams.get('template') === `${p}.yml`);
}

/* ---------- mascheramento (parti pure spostate da segnalazione-problema.mjs) ---------- */
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/*
 * I percorsi ASSOLUTI (Windows con la lettera, UNC, POSIX, `~/`, `file://`) e i pezzi uniti dalla barra rovesciata: dicono come si chiama
 *   la persona e come è fatto il suo disco. I percorsi RELATIVI con la barra dritta restano (`src/kernel/a.mjs`, `z-ai/glm-5`).
 */
export const PERCORSI = Object.freeze([
  /\bfile:\/\/\/?[^\s"'<>]*/giu,
  /(?<![\p{L}\p{N}_])[A-Za-z]:[\\/][^\s"'<>|]*/gu,
  /\\\\[^\s\\"'<>|]+\\[^\s"'<>|]*/gu,
  /(?<![\p{L}\p{N}_.:/~-])~[\\/][^\s"'<>|]*/gu,
  /(?<![\p{L}\p{N}_.:/~-])\/(?:[^\s/"'<>|]+\/)+[^\s/"'<>|]*/gu,
  /* niente spazi dentro un pezzo: «Rossi\Documenti e cartella» si mangerebbe la frase */
  /(?<![\p{L}\p{N}_])[\p{L}\p{N}_.-]+(?:\\[\p{L}\p{N}_.-]*)+/gu,
]);
/* il dominio finisce con lettere: «electron@33.2.1» e «@babel+core@7.26.0» sono versioni, non email (cura 1, pezzo 3) */
/* cura 2, pezzo C: «nome [at] dominio [dot] it» (anche con le tonde) */
const EMAIL_SCRITTA = /[\p{L}\p{N}._%+-]+\s*[[(]at[\])]\s*[\p{L}\p{N}-]+(?:\s*(?:[[(]dot[\])]|\.)\s*[\p{L}\p{N}-]+)+/giu;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(?![\p{L}\p{N}-])/gu;

/* ---------- riga 86, cura 1, pezzo 3: passo 0, forme delle sole segnalazioni, vista unita, rete di sicurezza, dati personali ----------
 * La verifica avversaria (sonda s1): su 41 forme 9 passavano in chiaro e il blocco finale non scattava mai. Le forme qui sotto valgono
 *   SOLO per le segnalazioni pubbliche: `forme-di-segreto.mjs` serve anche la shell, i commit e il flusso, e il suo comportamento non cambia.
 */
/* Passo 0: controlli bidi, larghezza zero e invisibili (U+200B-200F, U+2060-2064, U+FEFF, U+00AD, U+180E) e i caratteri di controllo. */
const INVISIBILI = /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/gu;
const CONTROLLI = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu;
export const togliTestoInvisibile = (testo) => String(testo ?? '').replace(INVISIBILI, '');
/** Passo 0, PRIMA delle forme: una forma non si ferma più al carattere nascosto lasciando fuori il resto della chiave. */
export const normalizzaTesto = (testo) => togliTestoInvisibile(testo).replace(CONTROLLI, '');

const PAROLE_DI_SEGRETO = "password|passwd|pwd|passphrase|parola d'ordine|secret|segreto|token|api[_ -]?key|apikey|access[_-]?key|chiave(?: api)?";
const DOPO_LA_PAROLA = "(?:\\s*[:=]\\s*|\\s+(?:è|e'|é|era|is|was)\\s+)";
/* [forma, sostituzione]: il gruppo 1, se c è, resta (il nome); il resto diventa [redacted]. */
export const FORME_DELLA_SEGNALAZIONE = Object.freeze([
  [/\b((?:Account|SharedAccess)Key\s*=\s*)[^;\s"'`]+/giu, `$1${SEGRETO_OSCURATO}`], // Azure
  [/\b(SharedAccessSignature\s*=\s*)[^;\s"'`]+/giu, `$1${SEGRETO_OSCURATO}`],
  [/([?&;]sig=)[^&;\s"'`]+/giu, `$1${SEGRETO_OSCURATO}`],
  [/(?:(?<=\/bot)|(?<![\p{L}\p{N}_]))\d{6,12}:[A-Za-z0-9_-]{30,}/gu, SEGRETO_OSCURATO], // bot di Telegram (anche in api.telegram.org/bot…)
  [/(https?:\/\/(?:[\w-]+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/)[\w-]+/giu, `$1${SEGRETO_OSCURATO}`],
  [/(https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/)[\w/-]+/giu, `$1${SEGRETO_OSCURATO}`],
  [/MII[A-Za-z0-9+/]{20,}={0,2}/gu, SEGRETO_OSCURATO], // corpo PEM senza intestazione
  [/\b((?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver):\/\/[^:\s/@]*:)[^@\s]+@/giu, `$1${SEGRETO_OSCURATO}@`],
  [new RegExp(`(?<![\\p{L}\\p{N}])((?:${PAROLE_DI_SEGRETO})${DOPO_LA_PAROLA}["'\`]?)(?!\\[)[^\\s"'\`,;)]{3,}`, 'giu'), `$1${SEGRETO_OSCURATO}`],
  /* cura 2 (verifica 2, R1): Mailgun, Shopify, SendGrid, PyPI, webhook di Stripe */
  [/(?<![\p{L}\p{N}_-])key-[0-9a-f]{32}(?![\p{L}\p{N}])/giu, SEGRETO_OSCURATO],
  [/(?<![\p{L}\p{N}])shp(?:at|ss|ca|pa)_[0-9a-fA-F]{32}(?![\p{L}\p{N}])/gu, SEGRETO_OSCURATO],
  [/(?<![\p{L}\p{N}])SG\.[\w-]{22}\.[\w-]{43}/gu, SEGRETO_OSCURATO],
  [/(?<![\p{L}\p{N}])pypi-[\w-]{50,}/gu, SEGRETO_OSCURATO],
  [/(?<![\p{L}\p{N}])whsec_[A-Za-z0-9+/=]{24,}/gu, SEGRETO_OSCURATO],
]);
/* base64 lungo: 40 o più, con maiuscole, minuscole e cifre insieme (una parola lunga o un esadecimale non lo sono) */
const BASE64_LUNGO = /(?<![A-Za-z0-9+/=.:@-])[A-Za-z0-9+/]{40,}={0,2}(?![A-Za-z0-9+/=])/gu;
/* ...e non un percorso fatto di parole («src/components/SegnalaProblema/index3»): vedi `composta` sotto */
const sembraBase64 = (s) => /[A-Z]/u.test(s) && /[a-z]/u.test(s) && /\d/u.test(s) && !composta(s);

function oscuraFormeDellaSegnalazione(testo, conta) {
  const prima = testo.split(SEGRETO_OSCURATO).length;
  let fuori = oscuraFormeDiSegreto(testo);
  for (const [forma, con] of FORME_DELLA_SEGNALAZIONE) fuori = fuori.replace(forma, con);
  fuori = fuori.replace(BASE64_LUNGO, (m) => (sembraBase64(m) ? SEGRETO_OSCURATO : m));
  conta(fuori.split(SEGRETO_OSCURATO).length - prima);
  return fuori;
}


/*
 * La rete di sicurezza: dopo il mascheramento, una sequenza senza spazi di 24 o più caratteri con tre classi fra maiuscole, minuscole,
 *   cifre e simboli rari (o, da 32, con entropia stimata oltre SOGLIA_ENTROPIA) blocca il campo. Escluse, una per una nella prova
 *   SEGN-P3-05: SHA esadecimali (7-64) e UUID, identificativi di richiesta dei fornitori, URL senza credenziali né query lunga,
 *   percorsi, pacchetti, versioni, nomi di modelli e identificatori fatti di parole (camelCase, snake_case, kebab-case).
 */
export const LUNGHEZZA_DELLA_RETE = 24;
export const SOGLIA_ENTROPIA = 4.3;
const ESADECIMALE = /^(?:0x)?[0-9a-f]{7,64}$/iu;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const ID_DI_RICHIESTA = /^(?:req|msg|msgbatch|toolu|srvtoolu|chatcmpl|call|run|thread|asst|resp|evt)[_-][A-Za-z0-9]{8,40}$/u;
const SEPARATORI = /[-_.:/\\@~+#=,;()[\]{}<>'"`!?&%*^$|]+/u;
const SIMBOLO_RARO = /[^A-Za-z0-9\-_.:/\\@~+]/u;
const parolaComposta = (p) => {
  if (!/^[A-Za-z]+$/u.test(p)) return false;
  const parti = p.match(/[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+/gu) ?? [];
  return parti.every((x) => x.length >= 2) && p.length / parti.length >= 3;
};
const numerosa = (p) => p.length <= 10 && /^[A-Za-z]{0,6}\d{1,8}[A-Za-z]{0,3}$/u.test(p);
const corta = (p) => p.length <= 8 && /^[A-Za-z0-9]+$/u.test(p);
function composta(t) {
  const parti = t.split(SEPARATORI).filter(Boolean);
  let corte = 0;
  for (const p of parti) {
    if (ESADECIMALE.test(p) || parolaComposta(p) || numerosa(p)) continue;
    if (corta(p)) { corte += p.length; continue; }
    return false;
  }
  return corte * 2 <= parti.join('').length && parti.some((p) => parolaComposta(p) || numerosa(p) || ESADECIMALE.test(p));
}
function entropia(s) {
  const n = new Map();
  for (const c of s) n.set(c, (n.get(c) ?? 0) + 1);
  let h = 0;
  for (const v of n.values()) h -= (v / s.length) * Math.log2(v / s.length);
  return h;
}
function urlInnocuo(t) {
  let u;
  try { u = new URL(t); } catch { return null; }
  const decodifica = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  /* una credenziale già oscurata ([redacted]) non è più una credenziale */
  if ([u.username, u.password].some((c) => c !== '' && decodifica(c) !== SEGRETO_OSCURATO)) return false;
  if (u.search.length + u.hash.length > 60) return false;
  for (const v of u.searchParams.values()) if (v.length >= LUNGHEZZA_DELLA_RETE && !innocua(v)) return false;
  let percorso = u.pathname;
  try { percorso = decodeURIComponent(percorso); } catch { /* resta codificato */ }
  return percorso.split('/').every((p) => p.length < LUNGHEZZA_DELLA_RETE || innocua(p));
}
function innocua(t) {
  if (t.length < LUNGHEZZA_DELLA_RETE) return true;
  if (ESADECIMALE.test(t) || UUID.test(t) || ID_DI_RICHIESTA.test(t)) return true;
  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(t)) return urlInnocuo(t) === true;
  /* nome=valore, a:b, a,b: ogni pezzo lungo deve essere innocuo da solo («requestId=req_011C…») */
  if (/[=,;]/u.test(t)) return t.split(/[=,;]+/u).every((c) => c.length < LUNGHEZZA_DELLA_RETE || innocua(c));
  return composta(t);
}
const classi = (s) => [/[A-Z]/u, /[a-z]/u, /\d/u, SIMBOLO_RARO].filter((r) => r.test(s)).length;
/** L indice della prima sequenza che sembra una chiave, o -1. */
export function reteDiSicurezza(testo) {
  /* i pezzi si tagliano anche sui caratteri che nessuna chiave contiene (parentesi, virgolette, markdown, non ASCII) */
  for (const m of String(testo ?? '').matchAll(/[^\s()[\]{}<>"'`*!|^$\P{ASCII}]+/gu)) {
    const t = m[0].replace(/[.,;:?]+$/u, '');
    if (t.length < LUNGHEZZA_DELLA_RETE || innocua(t)) continue;
    if (classi(t) >= 3 || (t.length >= 32 && entropia(t) >= SOGLIA_ENTROPIA)) return m.index;
  }
  return -1;
}

/* ---------- dati personali (passo 3) ---------- */
/* la cartella di casa: C:\Users\NOME, /home/NOME, /Users/NOME → ~ (anche col nome che ha spazi, se dopo viene una barra) */
const CASA = /(?:\b[A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+|(?<![\p{L}\p{N}_.-])\/(?:mnt\/[A-Za-z]\/(?:Users|home)|home|Users)\/)(?:[^\\/"'<>|:\r\n]{1,64}?(?=[\\/])|[^\\/\s"'<>|:]+)/giu;
const IPV4 = /(?<![\p{L}\p{N}_.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\p{N}_]|\.\d)/gu;
/* cura 2, pezzo C: le reti private (10., 172.16-31, 192.168) dicono com e fatta la rete di casa o dell ufficio: si nascondono anche loro */
const ipv4Locale = (a, b) => a === 0 || a === 127 || (a === 169 && b === 254) || a >= 224;
const IPV6 = /(?<![\p{L}\p{N}_:.])(?:[0-9a-f]{1,4}:){1,7}(?::|(?::[0-9a-f]{1,4}){1,6}|[0-9a-f]{1,4})(?![\p{L}\p{N}_:])/giu;
const ipv6Vero = (s) => (s.includes('::') && s.split(':').filter(Boolean).length >= 2) || s.split(':').length === 8;
const ipv6Locale = (s) => /^(?:::1|fe[89ab][0-9a-f]?:|f[cd][0-9a-f]{0,2}:)/iu.test(s);
const TELEFONI = [
  /(?<![\p{L}\p{N}_+])\+\d{1,3}[ .-]?(?:\(?\d{1,4}\)?[ .-]?){2,4}\d{2,4}(?![\p{L}\p{N}_])/gu,
  /(?<![\p{L}\p{N}_.:/-])3\d{2}[ .]\d{3}[ .]?\d{3,4}(?![\p{L}\p{N}_.:/-])/gu,
  /\(\d{3}\)[ ]?\d{3}-\d{4}(?![\p{N}])/gu,
  /* cura 2, pezzo C: tutto attaccato (+39 o 00 davanti, 9-13 cifre), il cellulare italiano senza spazi, 00 e il fisso con gli spazi */
  /(?<![\p{L}\p{N}_.:/+-])(?:\+|00)\d{9,13}(?![\p{L}\p{N}_.:/-])/gu,
  /(?<![\p{L}\p{N}_.:/+-])3\d{8,9}(?![\p{L}\p{N}_.:/-])/gu,
  /(?<![\p{L}\p{N}_.:/+-])0\d{1,3}[ .-]\d{2,4}[ .-]\d{3,4}(?:[ .-]\d{3,4})?(?![\p{L}\p{N}_.:/-])/gu,
];
/* il codice fiscale italiano: 16 caratteri ancorati (con le lettere dell omocodia al posto delle cifre) */
const CODICE_FISCALE = /(?<![\p{L}\p{N}_])[A-Z]{6}[0-9LMNP-V]{2}[ABCDEHLMPRST][0-9LMNP-V]{2}[A-Z][0-9LMNP-V]{3}[A-Z](?![\p{L}\p{N}_])/giu;
const MAC = /(?<![\p{L}\p{N}_:-])[0-9a-f]{2}([:-])[0-9a-f]{2}(?:\1[0-9a-f]{2}){4}(?![\p{L}\p{N}_:-])/giu;
/* «OneDrive - Nome Azienda» nel percorso: il nome dell azienda si nasconde anche con la spunta dei percorsi */
const ONEDRIVE = /\b(OneDrive - )[^\\/\r\n"'<>|:]{1,80}?(?=[\\/]|$)/gmu;
/* con la spunta dei percorsi la radice di una condivisione (\\server\cartella, \\server\Users\NOME) resta nascosta */
const RADICE_UNC = /\\\\[^\s\\"'<>|]+\\(?:(?:Users|home)\\[^\\"'<>|\r\n]{1,64}?(?=[\\]|\s|$)|[^\s\\"'<>|]+)/gimu;

/**
 * Passi 2 e 3: forme di chiave, percorsi (salvo `percorsi`), email, nome utente e nome del PC (`nomi.utente`, `nomi.pc`, `nomi.altri`),
 *   IP non locali e numeri di telefono. Un nome sotto i tre caratteri non si cerca (spezzerebbe le parole). `conta` riceve quante cose
 *   sono state nascoste.
 */
export function ripulisciTestoComune(testo, { nomi, percorsi = false, conta = () => {} } = {}) {
  if (typeof testo !== 'string' || testo === '') return '';
  let fuori = oscuraFormeDellaSegnalazione(testo, conta);
  const conto = (con) => (...a) => { conta(1); return typeof con === 'function' ? con(...a) : con; };
  fuori = fuori.replace(CASA, conto('~'));
  fuori = fuori.replace(ONEDRIVE, conto((_, p) => `${p}[org]`));
  if (!percorsi) fuori = conIPercorsiInteri(testo.replace(CASA, '~').replace(ONEDRIVE, '$1[org]'), fuori, PERCORSI, '[path]');
  if (percorsi) fuori = fuori.replace(RADICE_UNC, conto('[path]'));
  if (!percorsi) for (const forma of PERCORSI) fuori = fuori.replace(forma, conto('[path]'));
  fuori = fuori.replace(EMAIL, conto('[email]'));
  fuori = fuori.replace(EMAIL_SCRITTA, conto('[email]'));
  const sostituisci = (nome, segnaposto) => {
    if (typeof nome !== 'string') return;
    const n = nome.trim();
    if (n.length < 3) return;
    /* cura 2, pezzo C: «Mario\nRossi» e «Mario  Rossi» sono lo stesso nome */
    fuori = fuori.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${n.split(/\s+/u).map(escape).join('\\s+')}(?![\\p{L}\\p{N}_])`, 'giu'), conto(segnaposto));
  };
  sostituisci(nomi?.utente, '[user]');
  sostituisci(nomi?.pc, '[pc]');
  for (const altro of Array.isArray(nomi?.altri) ? nomi.altri : []) sostituisci(altro, '[pc]');
  fuori = fuori.replace(CODICE_FISCALE, conto('[taxid]'));
  fuori = fuori.replace(MAC, conto('[mac]'));
  fuori = fuori.replace(IPV4, (m, a, b, c, d) => ([a, b, c, d].some((x) => Number(x) > 255) || ipv4Locale(Number(a), Number(b)) ? m : (conta(1), '[ip]')));
  fuori = fuori.replace(IPV6, (m) => (!ipv6Vero(m) || ipv6Locale(m) ? m : (conta(1), '[ip]')));
  for (const forma of TELEFONI) fuori = fuori.replace(forma, conto('[phone]'));
  return fuori;
}

const valoriNoti = (segretiNoti) => [...new Set((Array.isArray(segretiNoti) ? segretiNoti : [])
  .filter((v) => typeof v === 'string' && v.length >= VALORE_NOTO_MINIMO))].sort((a, b) => b.length - a.length);

/*
 * Cura 2, chiavi configurate: il confronto si fa su una vista SENZA spazi, a capo e trattini (indice riportato all originale) e, per un
 *   valore di 8 o più, su OGNI suo pezzo di 8 (prefisso, suffisso, metà), senza badare a maiuscole. Il tratto diventa [redacted]: mai
 *   rivelabile.
 */
const PEZZO_DEL_NOTO = 8;
const senzaSpazi = (s) => s.replace(/[\s-]+/gu, '');
function aghiDelNoto(v) {
  const n = senzaSpazi(v);
  if (n.length < PEZZO_DEL_NOTO) return n.length >= VALORE_NOTO_MINIMO ? [[n, false]] : [];
  const aghi = new Set([n.toLowerCase()]);
  for (let i = 0; i + PEZZO_DEL_NOTO <= n.length; i += 1) aghi.add(n.slice(i, i + PEZZO_DEL_NOTO).toLowerCase());
  return [...aghi].map((a) => [a, true]);
}
function trattiDeiNoti(testo, noti) {
  const vista = [];
  const mappa = [];
  for (let i = 0; i < testo.length; i += 1) if (!/[\s-]/u.test(testo[i])) { vista.push(testo[i]); mappa.push(i); }
  const esatta = vista.join('');
  const bassa = esatta.toLowerCase();
  const tratti = [];
  for (const v of noti) {
    for (const [ago, senzaMaiuscole] of aghiDelNoto(v)) {
      const dove = senzaMaiuscole ? bassa : esatta;
      for (let k = dove.indexOf(ago); k >= 0; k = dove.indexOf(ago, k + 1)) tratti.push([mappa[k], mappa[k + ago.length - 1] + 1]);
    }
  }
  return unisciTratti(tratti);
}
function unisciTratti(tratti) {
  const uniti = [];
  for (const [da, a, tipo] of [...tratti].sort((x, y) => x[0] - y[0] || y[1] - x[1])) {
    const ultimo = uniti.at(-1);
    if (ultimo && da < ultimo[1]) ultimo[1] = Math.max(ultimo[1], a); else uniti.push([da, a, tipo]);
  }
  return uniti;
}
const sostituisciTratti = (testo, tratti, con) => {
  let fuori = testo;
  for (const t of [...tratti].reverse()) fuori = `${fuori.slice(0, t[0])}${typeof con === 'function' ? con(t, testo.slice(t[0], t[1])) : con}${fuori.slice(t[1])}`;
  return fuori;
};
function nascondiValoriNoti(testo, noti, conta) {
  const tratti = trattiDeiNoti(testo, noti);
  conta(tratti.length);
  return sostituisciTratti(testo, tratti, SEGRETO_OSCURATO);
}
/** Vero se nel testo c è un valore noto o un suo pezzo di 8 (anche spezzato da spazi, a capo, trattini). */
export const contieneValoreNoto = (testo, segretiNoti) => trattiDeiNoti(String(testo ?? ''), valoriNoti(segretiNoti)).length > 0;
/*
 * ---------- cura 3 (owner 17/12 09:26, «chat in un file sul PC») ----------
 * Tre verifiche avversarie di fila hanno mostrato che nascondere i segreti DENTRO un testo libero non converge (l ultima: 65 forme su
 *   124 in chiaro). Il corpo pubblico quindi NON porta più la conversazione (niente estratto, niente «mostra», niente [hidden N]) e i
 *   dati tecnici sono una LISTA CHIUSA in positivo (`datiTecniciChiusi`). Sul testo che la persona scrive (titolo e descrizione) resta
 *   SOLO il blocco duro: una chiave configurata in TALOS (anche a pezzi) o una forma nota ad alta certezza ferma l invio. Nessuna
 *   promessa di mascheramento automatico: la finestra dice «sarà pubblica» e mostra l anteprima intera.
 * Come gemini-cli (bugCommand.ts:85-93 la chat in un file locale, :104 la issue coi soli metadati) e Hermes (debug_summary.py:5-7,
 *   lista chiusa perché la redazione per sottrazione non riconosce i testi).
 */
/** l indice del primo resto vietato nel campo, o -1: una forma nota ad alta certezza o una chiave configurata */
/* un gettone spezzato da un a capo (incollato da un terminale stretto) si ricompone: ogni coppia di righe vicine unita senza spazi */
function spezzatoDaUnACapo(testo) {
  const ricomposto = (pezzi) => pezzi.some((p, i) => i + 1 < pezzi.length && formaDiSegretoNelTesto(`${p.trimEnd()}${pezzi[i + 1].trimStart()}`) !== null);
  /* cura 029 (VERIFICA-4 §5): la stessa ricomposizione per UNO spazio o tab dentro la riga */
  return ricomposto(testo.split(/\r?\n/u)) || ricomposto(testo.split(/(?<=\S)[ \t](?=\S)/u));
}
function resto(testo, noti) {
  if (formaDiSegretoNelTesto(testo) !== null || spezzatoDaUnACapo(testo)) return 0;
  const noto = trattiDeiNoti(testo, noti)[0];
  return noto ? noto[0] : -1;
}
const conPercorso = (testo) => PERCORSI.some((forma) => new RegExp(forma.source, forma.flags.replace('g', '')).test(testo));

/* ---------- neutralizzazione (§7) ---------- */
/** La descrizione va in un campo markdown: menzioni, riferimenti ad altri repo, link, immagini, HTML ed entità diventano testo. */
export function neutralizzaMarkdown(testo) {
  return String(testo ?? '')
    .replace(/&(?=#?[A-Za-z0-9]+;)/gu, '&amp;')
    .replace(/!\[([^\]\n]*)\]\(\s*([^)\s]*)[^)\n]*\)/gu, '$1 ($2)')
    .replace(/\[([^\]\n]*)\]\(\s*([^)\s]*)[^)\n]*\)/gu, '$1 ($2)')
    .replace(/</gu, '&lt;')
    .replace(/(?<![\p{L}\p{N}_`/.@-])@([A-Za-z0-9][A-Za-z0-9-]{0,38}(?:\/[A-Za-z0-9_.-]+)?)/gu, '`@$1`')
    .replace(/(?<![\p{L}\p{N}_`/.-])([A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+#\d+)/gu, '`$1`')
    // R6: immagini e link per riferimento: la definizione «[x]: url» (anche in citazioni ed elenchi) perde le parentesi e non vale piu
    .replace(/^((?:[ \t]*(?:>|[-*+]|\d{1,9}[.)])(?=[ \t]|$))*[ \t]*)\[([^\]\n]+)\]:/gmu, '$1$2:')
    .replace(/!\[([^\]\n]*)\](?=\[|[^(]|$)/gu, '$1')
    // R6: per ultimo (le menzioni aggiungono ` vicino a ``): ``` e ~~~ spezzati, nessun recinto aperto inghiotte la struttura
    .replace(/`{3,}|~{3,}/gu, (m) => m.split('').join(' '));
}
/** Diagnostica ed estratto vanno in campi `render: text` (un blocco di codice): le sequenze ``` si spezzano perché non escano dal blocco. */
export const spezzaRecinti = (testo) => String(testo ?? '').replace(/`{3,}/gu, (m) => m.split('').join(' '));

/* ---------- anteprima ---------- */
const recinto = (testo) => `\`\`\`text\n${testo}\n\`\`\``;
/** Il markdown che la persona legge: composto SOLO dai valori che l indirizzo porta (prova 10: anteprima === anteprimaDaIndirizzo(url)). */
export function componiAnteprima({ title, cosa = '', diagnostica = null }) {
  const parti = [`# ${title}`];
  if (cosa) parti.push(`### ${INTESTAZIONI.descrizione}\n\n${cosa}`);
  if (diagnostica) parti.push(`### ${INTESTAZIONI.diagnostica}\n\n${recinto(diagnostica)}`);
  return parti.join('\n\n');
}
export function anteprimaDaIndirizzo(url) {
  const q = new URL(url).searchParams;
  return componiAnteprima({
    title: q.get('title') ?? '', cosa: q.get(CAMPI_DEL_MODELLO.descrizione) ?? '',
    diagnostica: q.get(CAMPI_DEL_MODELLO.diagnostica),
  });
}

/* ---------- tetto (l accorciamento della finestra del PC, dal 29/10) ---------- */
/** I primi `n` caratteri VERI (punti di codice): una coppia di surrogati non si spezza. */
const primi = (caratteri, n) => (n >= caratteri.length ? caratteri.join('') : `${caratteri.slice(0, n).join('')}…`);
/**
 * L indirizzo entro il tetto CODIFICATO: prima si accorcia la descrizione (il meno possibile); se per tenere la diagnostica bisognerebbe
 *   ridurla sotto una lunghezza utile, esce la diagnostica. `diagnostica` null ⇒ il campo non c è. L estratto NON passa di qui: non si
 *   accorcia mai (un pezzo di conversazione tagliato inganna).
 * @returns {{url:string, tagliata:boolean, diagnosticaFuori:boolean, descrizione:string, diagnostica:string|null}}
 */
export function indirizzoAccorciato({ prodotto, title, descrizione = '', diagnostica = null, tetto = TETTO_INDIRIZZO }) {
  const costruisci = (desc, diag) => indirizzoConCampi(prodotto, {
    title, [CAMPI_DEL_MODELLO.descrizione]: desc, ...(typeof diag === 'string' && diag ? { [CAMPI_DEL_MODELLO.diagnostica]: diag } : {}),
  });
  const esito = (n, diag, diagnosticaFuori) => {
    const desc = primi(caratteri, n);
    return { url: costruisci(desc, diag), tagliata: n < caratteri.length, diagnosticaFuori, descrizione: desc, diagnostica: diag || null };
  };
  const caratteri = Array.from(String(descrizione ?? ''));
  const intero = costruisci(caratteri.join(''), diagnostica);
  if (intero.length <= tetto) return esito(caratteri.length, diagnostica, false);
  /* il più lungo che entra, con la ricerca binaria sul numero di caratteri */
  const piuLungo = (diag) => {
    let basso = 0;
    let alto = caratteri.length;
    if (costruisci(primi(caratteri, 0), diag).length > tetto) return -1;
    while (basso < alto) {
      const mezzo = Math.ceil((basso + alto) / 2);
      if (costruisci(primi(caratteri, mezzo), diag).length <= tetto) basso = mezzo; else alto = mezzo - 1;
    }
    return basso;
  };
  const conDiagnostica = typeof diagnostica === 'string' && diagnostica ? piuLungo(diagnostica) : -1;
  if (conDiagnostica >= Math.min(DESCRIZIONE_UTILE, caratteri.length) && conDiagnostica >= 0) return esito(conDiagnostica, diagnostica, false);
  const senza = piuLungo(null);
  return esito(Math.max(0, senza), null, typeof diagnostica === 'string' && diagnostica !== '');
}

/*
 * I DATI TECNICI a lista chiusa (cura 3): ogni riga ha un NOME FISSO e un valore che passa una forma stretta IN POSITIVO; un valore che
 *   non la passa non entra (riga omessa), mai «ripulito». Modello e fornitore escono SOLO come una parola degli elenchi qui sotto, o
 *   «other» / «local»: mai un nome libero, un indirizzo, un percorso, un nome utente. Dei codici d errore entra solo un codice
 *   dell elenco che dà l ospite (`codiciNoti`), mai il testo; senza elenco solo il numero. Un testo (client vecchio) non entra mai.
 */
export const FORNITORI_NOTI = Object.freeze(['anthropic', 'openai', 'google', 'gemini', 'vertex', 'bedrock', 'azure', 'mistral', 'deepseek',
  'xai', 'groq', 'openrouter', 'moonshot', 'zhipu', 'together', 'fireworks', 'cerebras', 'perplexity', 'cohere']);
export const FORNITORI_LOCALI = Object.freeze(['local', 'locale', 'llamacpp', 'llama.cpp', 'llama-cpp', 'ollama', 'lmstudio', 'lm-studio', 'vllm']);
export const FAMIGLIE_DI_MODELLI = Object.freeze(['claude', 'gpt', 'o1', 'o3', 'o4', 'gemini', 'gemma', 'llama', 'mistral', 'mixtral',
  'codestral', 'deepseek', 'qwen', 'grok', 'phi', 'kimi', 'glm', 'fable']);
const SISTEMI = Object.freeze(['windows', 'macos', 'linux', 'android']);
const NOMI_DI_SISTEMA = Object.freeze(['Windows 11', 'Windows 10', 'Windows', 'macOS', 'Linux']);
/** Android: solo la cifra, la stringa intera (`Android 15`, `Android 14.1`); un modello o una build dopo la cifra danno null. */
const NOME_ANDROID = /^Android \d{1,2}(?:\.\d{1,2})?$/u;
const nomeDiSistema = (v) => dallElenco(v, NOMI_DI_SISTEMA) ?? (typeof v === 'string' && NOME_ANDROID.test(v) ? v : null);
const ARCHITETTURE = Object.freeze(['x64', 'arm64', 'ia32', 'arm']);
const SFORZI = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
const PERMESSI = Object.freeze(['Read only', 'Research', 'On request', 'Workspace write', 'Full access']);
const VERSIONE = /^\d{1,4}\.\d{1,4}\.\d{1,6}$/u;
const CODICE = /^[A-Z][A-Z0-9_]{1,63}$/u;
const CODICI_MASSIMI = 5;
const dallElenco = (v, elenco) => (typeof v === 'string' && elenco.includes(v) ? v : null);
const siNo = (v) => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : null);
function fornitoreChiuso(v) {
  const f = typeof v === 'string' ? v.toLowerCase() : '';
  if (FORNITORI_LOCALI.includes(f)) return 'local';
  return FORNITORI_NOTI.includes(f) ? f : 'other';
}
function famigliaChiusa(modello, fornitore) {
  if (fornitore === 'local') return 'local';
  const m = typeof modello === 'string' ? modello.toLowerCase() : '';
  return FAMIGLIE_DI_MODELLI.find((f) => new RegExp(`^(?:[a-z0-9-]{1,40}/)?${f}(?![a-z])`, 'u').test(m)) ?? 'other';
}
/**
 * @param {object|null} d la diagnostica in forma (`costruisciDiagnosticaSegnalazione` del PC, o la stessa forma dagli altri ospiti)
 * @param {{prodotto?:string, codiciNoti?:string[]}} [opzioni]
 * @returns {string} le righe «Nome: valore», vuoto se niente passa
 */
export function datiTecniciChiusi(d, { prodotto = 'desktop', codiciNoti = [] } = {}) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return '';
  const s = d.sessione && typeof d.sessione === 'object' && !Array.isArray(d.sessione) ? d.sessione : null;
  const sis = d.sistema && typeof d.sistema === 'object' && !Array.isArray(d.sistema) ? d.sistema : {};
  const fornitore = s ? fornitoreChiuso(s.fornitore) : null;
  const errori = Array.isArray(d.errori) ? d.errori : null;
  const noti = Array.isArray(codiciNoti) ? codiciNoti : [];
  const codici = errori ? [...new Set(errori.map((e) => e?.codice).filter((c) => typeof c === 'string' && CODICE.test(c) && noti.includes(c)))].slice(0, CODICI_MASSIMI) : [];
  const righe = [
    ['Product', dallElenco(prodotto, PRODOTTI)],
    ['Version', typeof d.versione === 'string' && VERSIONE.test(d.versione) ? d.versione : null],
    ['Installed', siNo(d.installata)],
    ['OS', dallElenco(sis.piattaforma, SISTEMI)],
    ['OS name', nomeDiSistema(sis.nome)],
    ['Arch', dallElenco(sis.arch, ARCHITETTURE)],
    ['Provider', fornitore],
    ['Model family', s ? famigliaChiusa(s.modello, fornitore) : null],
    ['Reasoning', s ? dallElenco(s.sforzo, SFORZI) : null],
    ['Permission', s ? dallElenco(s.permesso, PERMESSI) : null],
    ['Terminal open', s ? siNo(s.terminale) : null],
    ['Local engine', siNo(d.motoreLocale)],
    ['Remote access', siNo(d.remoto)],
    ['Errors', errori ? String(Math.min(errori.length, 99)) : null],
    ['Error codes', codici.length ? codici.join(', ') : null],
  ];
  return righe.filter(([, v]) => v !== null).map(([nome, v]) => `${nome}: ${v}`).join('\n');
}
const due = (n) => String(n).padStart(2, '0');
function nomeDelFile(adesso) {
  const d = adesso instanceof Date && !Number.isNaN(adesso.getTime()) ? adesso : new Date();
  return `talos-report-${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}-${due(d.getHours())}${due(d.getMinutes())}.md`;
}

/* ---------- la funzione ---------- */
/**
 * La segnalazione pronta da mostrare: SOLO titolo, descrizione della persona e dati tecnici a lista chiusa (cura 3). Niente
 *   conversazione: un `estratto` o una `diagnostica` di testo passati da un ospite vecchio sono ignorati.
 * @param {{prodotto:'desktop'|'cli'|'mobile', tipo:'bug'|'wrong_answer'|'idea', titolo:string, descrizione?:string,
 *   diagnostica?:object|null, codiciNoti?:string[], percorsi?:boolean, segretiNoti?:string[], offline?:boolean, tetto?:number, adesso?:Date}} ingresso
 * @returns {{stato:'pronta'|'troppo-lunga'|'solo-file'|'bloccata', anteprima:string|null, url:string|null, urlVuoto:string|null,
 *   file:{nome:string,testo:string}|null, bloccoIn:string[], bloccoDove:{campo:string,indice:number}[], avvisi:string[]}}
 */
export function preparaSegnalazione({
  prodotto, tipo, titolo, descrizione = '', diagnostica = null, codiciNoti = [],
  percorsi = false, segretiNoti = [], offline = false, tetto = TETTO_INDIRIZZO, adesso,
} = {}) {
  prodottoValido(prodotto);
  if (!TIPI_DI_SEGNALAZIONE.includes(tipo)) throw new TypeError(`tipo must be one of ${TIPI_DI_SEGNALAZIONE.join(', ')}`);
  const noti = valoriNoti(segretiNoti);
  const avvisi = ['pubblica'];
  const campi = {
    titolo: normalizzaTesto(String(titolo ?? '')).replace(/\s+/gu, ' ').trim(),
    descrizione: normalizzaTesto(String(descrizione ?? '')).trim(),
  };
  const bloccoDove = Object.keys(campi).filter((k) => campi[k]).map((campo) => ({ campo, indice: resto(campi[campo], noti) }))
    .filter((b) => b.indice >= 0);
  const bloccoIn = bloccoDove.map((b) => b.campo);
  if (bloccoIn.length) return { stato: 'bloccata', anteprima: null, url: null, urlVuoto: null, file: null, bloccoIn, bloccoDove, avvisi };
  if (percorsi === true && Object.values(campi).some(conPercorso)) avvisi.push('percorso');

  const title = titoloCompleto(tipo, titoloInnocuo(campi.titolo));
  const cosa = neutralizzaMarkdown(campi.descrizione);
  const diag = spezzaRecinti(datiTecniciChiusi(diagnostica, { prodotto, codiciNoti })) || null;
  const intera = componiAnteprima({ title, cosa, diagnostica: diag });
  const file = { nome: nomeDelFile(adesso), testo: intera };
  const esito = (stato, anteprima, url, urlVuoto) => ({ stato, anteprima, url, urlVuoto, file: { ...file, testo: anteprima }, bloccoIn: [], bloccoDove: [], avvisi });

  if (offline === true) { avvisi.push('offline'); return esito('solo-file', intera, null, null); }
  const vuoto = () => { const u = indirizzoConCampi(prodotto, { title }); return u.length <= tetto ? u : null; };
  const corto = indirizzoAccorciato({ prodotto, title, descrizione: cosa, diagnostica: diag, tetto });
  if (corto.url.length > tetto) { avvisi.push('troppo-lunga'); return esito('troppo-lunga', intera, null, vuoto()); }
  if (corto.tagliata) avvisi.push('tagliata');
  if (corto.diagnosticaFuori) avvisi.push('diagnostica-fuori');
  return esito('pronta', componiAnteprima({ title, cosa: corto.descrizione, diagnostica: corto.diagnostica }), corto.url, null);
}
