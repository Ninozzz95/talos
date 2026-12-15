/**
 * browser-proxy-universale.mjs — M3 (07/09/2026): la CORSIA VELOCE del Browser.
 * Fa vedere dentro TALOS anche le pagine che vietano la cornice (github risponde
 * `X-Frame-Options: DENY` e nella cornice resta un rettangolo grigio), senza
 * dover avviare un browser vero. Il browser vero (la corsia B, CDP) resta per
 * quello che il proxy non può dare: accesso già fatto, pagine che si difendono
 * davvero, JavaScript che parla solo col suo stesso server.
 *
 * ⛔ PERCHÉ UN'ORIGINE SEPARATA, E NON LA NOSTRA — è il punto di tutto il file.
 * Una pagina servita da noi diventa, per il browser, CODICE DELLA NOSTRA
 * ORIGINE: la same-origin policy le apre `localStorage`, `IndexedDB`, i cookie e
 * ogni rotta `/api/*` di TALOS come se fossero roba sua (MDN «Same-origin
 * policy», letto il 07/09/2026: l'origine è schema+host+PORTA, e ciò che
 * condivide l'origine condivide lo storage). Un proxy che serve siti di terzi
 * dalla propria origine mette per giunta tutti i siti proxati nello STESSO
 * barattolo: lo script di un sito legge quello che ci ha lasciato un altro
 * (proxyorb.com, «Same-Origin Policy and Web Proxies», letto il 07/09/2026). E
 * la pagina di terzi è SEMPRE contenuto non affidabile — l'indirect prompt
 * injection su Comet dimostrata da Brave.
 * ⇒ Il proxy vive su una PORTA SUA (origine diversa) e non sa niente di TALOS.
 *
 * ⛔ La porta separa l'origine, NON i cookie. I cookie si scelgono per HOST, la
 * porta non entra nel confronto: una pagina servita da `127.0.0.1:4301` sta nello
 * stesso barattolo di TALOS su `127.0.0.1:4174` — e `talos_token`
 * (`src/http-app.mjs:1193`, HttpOnly SameSite=Strict) resta illeggibile da JS ma
 * VIENE SPEDITO, perché per SameSite due porte dello stesso host sono lo stesso
 * sito. Per questo il proxy si lega di default a un OSPITE diverso, `127.0.0.2`:
 * host diverso ⇒ barattolo diverso ⇒ da lì non parte nessun cookie di TALOS.
 * Dove quell'indirizzo non si può legare (macOS vuole un alias esplicito su
 * `lo0`) si ripiega su `127.0.0.1` e lo si DICHIARA (`cookieCondiviso: true`),
 * invece di fingere un isolamento che non c'è.
 *
 * ⛔ SSRF: il proxy va a prendere pagine per conto di chi chiede, quindi è la
 * classica leva verso l'interno. Indirizzi privati, loopback, link-local (dentro
 * cui sta `169.254.169.254`, le credenziali IAM di una macchina cloud) e
 * multicast si rifiutano, in IPv4 e in IPv6 — comprese le forme mascherate
 * `[::ffff:169.254.169.254]`, che alcune librerie Node lasciano passare
 * (appsecbrief.com «SSRF in 2026» e vulnsy.com «SSRF Cheat Sheet 2026», letti il
 * 07/09/2026). Il controllo si ripete a OGNI salto di reindirizzamento, perché il
 * primo indirizzo può essere pubblico e il secondo no. Dal 10/12 anche un NOME
 * si risolve e si controllano tutte le risposte (`motivoDelNome`); resta il
 * rebinding fra quella risposta e la connessione: la cura vera è agganciare il
 * socket all'indirizzo controllato, da fare prima di accendere il proxy.
 *
 * ⛔ La CSP si RISCRIVE, non si butta. Via `X-Frame-Options` (intero: dice solo
 * chi può incorniciare) e via la SOLA direttiva `frame-ancestors`; `script-src`,
 * `object-src` e le altre restano in piedi. Buttare tutta la CSP toglierebbe a
 * una pagina non affidabile ogni difesa contro i suoi stessi XSS proprio mentre
 * la ospitiamo noi (OWASP «Clickjacking Defense Cheat Sheet» e usamaejaz.com
 * «Securely bypassing X-Frame-Options», letti il 07/09/2026: si modifica la
 * direttiva, non si cancella l'intestazione).
 *
 * ⛔ `integrity` non si tocca. Con `<base>` sull'origine vera una sottorisorsa
 * che prima era same-origin diventa cross-origin: e una risorsa cross-origin con
 * `integrity` DEVE viaggiare in CORS, cioè vuole `crossorigin` nel markup,
 * altrimenti il browser riceve una risposta opaca, non può calcolare l'impronta e
 * blocca lo script (MDN «Subresource Integrity», letto il 07/09/2026). Quindi si
 * AGGIUNGE `crossorigin="anonymous"` dove manca, e non si toglie mai l'impronta:
 * toglierla spegnerebbe in silenzio una difesa sulla catena di fornitura. Per lo
 * stesso motivo il proxy passa SOLO il documento: se riscrivessimo anche le
 * sottorisorse, ogni byte cambiato sarebbe un'impronta che non torna.
 */
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';

import { urlAmmesso, MILLISECONDI_MASSIMI } from './browser-frame.mjs';

export const BYTE_MASSIMI = 5 * 1024 * 1024;
export const SALTI_MASSIMI = 5;
export const OSPITE_SEPARATO = '127.0.0.2';
export const OSPITE_RIPIEGO = '127.0.0.1';
const AGENTE = 'TALOS-Harness-Desktop/0.1 (proxy universale)';

/* Mai inoltrate al browser. `set-cookie`: i cookie del sito non entrano nel
 * barattolo del proxy. `strict-transport-security` e `clear-site-data`
 * parlerebbero dell'origine NOSTRA. `cross-origin-resource-policy` e i due
 * `cross-origin-*-policy` bloccherebbero proprio la cornice che stiamo
 * costruendo. `content-encoding`/`content-length`/gli hop-by-hop descrivono un
 * corpo che abbiamo già decodificato e riscritto. `x-frame-options` è il motivo
 * per cui questo file esiste. */
export const INTESTAZIONI_MAI_INOLTRATE = [
  'set-cookie', 'set-cookie2', 'strict-transport-security', 'clear-site-data', 'public-key-pins',
  'cross-origin-resource-policy', 'cross-origin-opener-policy', 'cross-origin-embedder-policy',
  'content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'upgrade',
  'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'x-frame-options',
];

const NOMI_SONDATI = ['content-type', 'content-security-policy', 'content-security-policy-report-only', 'x-frame-options', 'set-cookie', 'cache-control', 'content-length', 'content-encoding', 'strict-transport-security', 'cross-origin-resource-policy', 'cross-origin-opener-policy', 'cross-origin-embedder-policy', 'x-content-type-options', 'location'];

/* Lo script che entra nella pagina proxata. Vive sull'origine del PROXY — mai su
 * quella di TALOS: una richiesta verso 4174 partirebbe col cookie di sessione. */
export const SCRIPT_OVERLAY_PREDEFINITO = `(() => {
  const dove = (document.currentScript && document.currentScript.dataset.talosUrl) || location.href;
  const manda = (tipo, dati) => { try { parent.postMessage(Object.assign({ talos: 'browser-proxy', tipo, url: dove }, dati), '*'); } catch { /* il genitore puo' essere andato via */ } };
  addEventListener('error', (e) => manda('errore', { messaggio: String((e && e.message) || 'errore'), riga: (e && e.lineno) || null }), true);
  addEventListener('unhandledrejection', (e) => manda('errore', { messaggio: String((e && e.reason && e.reason.message) || (e && e.reason) || 'promessa rifiutata') }));
  addEventListener('DOMContentLoaded', () => manda('pronta', { titolo: document.title || null }));
})();`;

/* ─────────────── gli indirizzi che il proxy non tocca ─────────────── */

function gruppiIpv6(host) {
  const testo = String(host).replace(/^\[|\]$/g, '');
  if (!testo.includes(':')) return null;
  let corpo = testo;
  const conV4 = /^(.*:)((?:\d{1,3}\.){3}\d{1,3})$/.exec(testo);
  if (conV4) {
    const ottetti = conV4[2].split('.').map(Number);
    if (ottetti.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    corpo = `${conV4[1]}${((ottetti[0] << 8) | ottetti[1]).toString(16)}:${((ottetti[2] << 8) | ottetti[3]).toString(16)}`;
  }
  const parti = corpo.split('::');
  if (parti.length > 2) return null;
  const sinistra = parti[0] ? parti[0].split(':').filter(Boolean) : [];
  const destra = parti.length === 2 ? (parti[1] ? parti[1].split(':').filter(Boolean) : []) : null;
  const buchi = destra === null ? 0 : 8 - sinistra.length - destra.length;
  if (buchi < 0) return null;
  const pezzi = destra === null ? sinistra : [...sinistra, ...Array(buchi).fill('0'), ...destra];
  if (pezzi.length !== 8) return null;
  const gruppi = pezzi.map((p) => (/^[0-9a-f]{1,4}$/i.test(p) ? parseInt(p, 16) : NaN));
  return gruppi.some((n) => Number.isNaN(n)) ? null : gruppi;
}

function ottettiIpv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(host));
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.some((n) => n > 255) ? null : o;
}

function motivoIpv4(ottetti) {
  const [a, b, c] = ottetti;
  if (a === 127) return 'Loopback address (127.0.0.0/8)';
  if (a === 0) return '"This network" address (0.0.0.0/8)';
  if (a === 10) return 'Private network address (10.0.0.0/8)';
  if (a === 172 && b >= 16 && b <= 31) return 'Private network address (172.16.0.0/12)';
  if (a === 192 && b === 168) return 'Private network address (192.168.0.0/16)';
  if (a === 169 && b === 254) return 'Link-local address (169.254.0.0/16: this is where a cloud machine\'s metadata service answers)';
  if (a === 100 && b >= 64 && b <= 127) return 'Carrier-shared address (100.64.0.0/10)';
  if (a === 192 && b === 0 && c === 0) return 'IETF-reserved address (192.0.0.0/24)';
  if (a === 198 && (b === 18 || b === 19)) return 'Network benchmarking address (198.18.0.0/15)';
  if (a >= 224) return 'Multicast or reserved address (224.0.0.0/4 and above)';
  return null;
}

/**
 * Dice PERCHÉ un host non si può proxare, o `null` se è un indirizzo pubblico.
 * @param {string} host l'hostname come l'ha normalizzato `new URL` (IPv6 fra parentesi)
 * @returns {string|null}
 */
export function indirizzoLocale(host) {
  const nudo = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!nudo) return 'Address without a host';
  if (nudo === 'localhost' || nudo.endsWith('.localhost') || nudo.endsWith('.local') || nudo.endsWith('.internal') || nudo.endsWith('.home.arpa')) {
    return 'Name that points to your computer or your home network';
  }
  const v4 = ottettiIpv4(nudo);
  if (v4) return motivoIpv4(v4);
  const g = gruppiIpv6(nudo);
  if (g) {
    if (g.every((n) => n === 0)) return 'Unspecified address (::)';
    if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return 'Loopback address (::1)';
    /*
     * IPv4 travestito da IPv6: `::ffff:169.254.169.254` è lo stesso bersaglio, scritto come molti controlli non lo riconoscono.
     * 10/12 (giudice 14:41, stessa regola del telefono 20a35ecc2 e del nucleo `indirizzoPubblico`): anche la forma compatibile
     * `::a.b.c.d` (::/96, che `new URL` scrive `[::7f00:1]`) e il NAT64 `64:ff9b::a.b.c.d` portano un IPv4 da ricontrollare;
     * il resto dell'IPv6 è pubblico SOLO dentro 2000::/3, meno i blocchi speciali (RFC 6890, registro IANA dei blocchi speciali).
     */
    const v4dentro = () => [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff];
    if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return motivoIpv4(v4dentro());
    if (g.slice(0, 6).every((n) => n === 0)) return motivoIpv4(v4dentro()) ?? 'Deprecated IPv4-compatible IPv6 address (::/96)';
    if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0)) return motivoIpv4(v4dentro());
    if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return 'Local-use NAT64 address (64:ff9b:1::/48)';
    if ((g[0] & 0xfe00) === 0xfc00) return 'IPv6 local network address (fc00::/7)';
    if ((g[0] & 0xffc0) === 0xfe80) return 'IPv6 link-local address (fe80::/10)';
    if ((g[0] & 0xe000) !== 0x2000) return 'IPv6 address outside global unicast (2000::/3)';
    if (g[0] === 0x2001 && (g[1] & 0xfe00) === 0) return 'IPv6 special-purpose address (2001::/23: Teredo, benchmarking, ORCHID)';
    if ((g[0] === 0x2001 && g[1] === 0x0db8) || (g[0] === 0x3fff && (g[1] & 0xf000) === 0)) return 'IPv6 documentation address (2001:db8::/32, 3fff::/20)';
    if (g[0] === 0x2002) return 'IPv6 6to4 address (2002::/16): it carries an IPv4 address';
  }
  return null;
}

/**
 * Chi il proxy può andare a prendere. Riusa `urlAmmesso` di `browser-frame.mjs`
 * (solo http/https, mai credenziali nell'indirizzo) e ne tiene la FORMA
 * `{ok:true} | {ok:false, motivo}`, aggiungendoci il filtro SSRF.
 * `locale:true` distingue «non lo tocca il proxy» da «non lo tocca nessuno»: un
 * dev server sul computer lo apre benissimo il browser vero, che gira lì.
 * @param {URL} url
 * @returns {{ok:true}|{ok:false, motivo:string, locale?:boolean}}
 */
export function bersaglioAmmesso(url) {
  const base = urlAmmesso(url);
  if (!base.ok) return base;
  const motivo = indirizzoLocale(url.hostname);
  if (motivo) return { ok: false, motivo, locale: true };
  return { ok: true };
}

/* ─────────────── quale delle tre vie ─────────────── */

const SEGNI_NEL_PERCORSO = /(^|\/)(login|log-in|signin|sign-in|accedi|auth|oauth|oauth2|sso|session|account|accounts)(\/|$)/i;
const SEGNI_NEL_MOTIVO = /(401|403|login|sign.?in|accesso|autentic|credenzial|credential|sessione|session|cookie|non autorizzat|unauthori[sz]ed)/i;

/**
 * Riconosce una pagina che senza cookie non mostrerebbe niente di utile. Il
 * proxy non inoltra credenziali per costruzione, quindi lì farebbe vedere solo
 * il muro dell'accesso: quella pagina è del browser vero, che ha un profilo suo.
 * @param {{url?:string, motivo?:string|null}} dati
 */
export function dietroLogin({ url = '', motivo = null } = {}) {
  if (motivo && SEGNI_NEL_MOTIVO.test(String(motivo))) return true;
  let indirizzo;
  try { indirizzo = new URL(String(url)); } catch { return false; }
  if (SEGNI_NEL_PERCORSO.test(indirizzo.pathname)) return true;
  return /^(accounts?|login|auth|signin|sso|my)\./i.test(indirizzo.hostname);
}

/**
 * La scelta della corsia. Regola d'oro: la via più economica che funziona.
 * ⛔ 0.2.7 (giudice 10/12 18:36): un indirizzo che la sonda ha rifiutato (`genere: 'indirizzo'`) non ha corsie: niente browser
 *   pilotato, la cui pagina `browser_page` legge senza carta. Senza il segno `&locale=1` è la regola dei pubblici a rifiutare un interno;
 *   col segno la sonda larga dà `indirizzo` solo per ciò che non è http(s) o porta credenziali, che non ha corsie comunque.
 *   Come Hermes `tools/browser_url_policy.py:124-127`: anche il browser rifiuta i privati se non lo si sceglie.
 * @param {{incorniciabile?:boolean, motivo?:string|null, url?:string, proxyDisponibile?:boolean, vivoDisponibile?:boolean, genere?:string|null}} dati
 * @returns {{via:'cornice'|'proxy'|'vivo', perche:string}}
 */
export function decidiVia({ incorniciabile, motivo = null, url = '', proxyDisponibile = true, vivoDisponibile = false, genere = null } = {}) {
  if (genere === 'indirizzo') {
    return { via: 'cornice', perche: `${motivo || 'Address refused'}: no lane opens a refused address; one on your network opens only if you type it in the Browser address bar` };
  }
  if (incorniciabile === true) {
    return { via: 'cornice', perche: 'The page can be framed: it is the cheapest way — no proxy to go through, no browser to start' };
  }
  let bersaglio = null;
  try { bersaglio = new URL(String(url)); } catch { bersaglio = null; }
  const ammesso = bersaglio ? bersaglioAmmesso(bersaglio) : { ok: false, motivo: 'Invalid address' };
  if (!ammesso.ok) {
    if (ammesso.locale && vivoDisponibile) return { via: 'vivo', perche: `${ammesso.motivo}: the proxy does not touch private addresses, but the real browser runs on your computer and can reach it` };
    if (ammesso.locale) return { via: 'cornice', perche: `${ammesso.motivo}: the proxy does not touch it and the real browser is not available` };
    return { via: 'cornice', perche: `${ammesso.motivo}: no lane improves it` };
  }
  if (dietroLogin({ url, motivo })) {
    if (vivoDisponibile) return { via: 'vivo', perche: 'It looks like a page behind a login: the proxy does not forward your cookies, so it would only show the login form — the real browser has a profile of its own where you can sign in' };
    if (proxyDisponibile) return { via: 'proxy', perche: 'It looks like it is behind a login and the real browser is not available: the proxy will show it the way someone who has not signed in sees it' };
    return { via: 'cornice', perche: 'It looks like it is behind a login and there is neither the proxy nor the real browser' };
  }
  if (proxyDisponibile) return { via: 'proxy', perche: `${motivo || 'The page forbids framing'}: we pass it through the proxy, on an origin separate from ours` };
  if (vivoDisponibile) return { via: 'vivo', perche: `${motivo || 'The page forbids framing'}: the proxy is not available, the real browser opens it` };
  return { via: 'cornice', perche: `${motivo || 'The page forbids framing'}: without a proxy or the real browser the frame will almost certainly stay empty` };
}

/* ─────────────── le intestazioni ─────────────── */

function coppieDa(intestazioni) {
  if (!intestazioni) return [];
  if (typeof intestazioni.entries === 'function') return [...intestazioni.entries()];
  if (typeof intestazioni.get === 'function') return NOMI_SONDATI.map((n) => [n, intestazioni.get(n)]).filter(([, v]) => v != null && v !== '');
  return Object.entries(intestazioni).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v)]);
}

/** Legge una singola intestazione da una qualunque delle tre forme (Headers, `{get}`, oggetto). */
export function prendiIntestazione(intestazioni, nome) {
  const cercato = String(nome).toLowerCase();
  const trovata = coppieDa(intestazioni).find(([k]) => String(k).toLowerCase() === cercato);
  return trovata ? String(trovata[1]) : null;
}

/**
 * Toglie la SOLA direttiva `frame-ancestors`, lasciando in piedi tutto il resto.
 * Una intestazione CSP può portare più politiche separate da virgola: si
 * trattano una per una, e nel browser continuano a intersecarsi.
 * @returns {{csp:string, tolta:boolean}}
 */
export function senzaFrameAncestors(valore) {
  const testo = String(valore || '');
  let tolta = false;
  const csp = testo.split(',').map((politica) => {
    const direttive = politica.split(';').map((d) => d.trim()).filter(Boolean);
    const restano = direttive.filter((d) => {
      const eLei = /^frame-ancestors\b/i.test(d);
      if (eLei) tolta = true;
      return !eLei;
    });
    return restano.join('; ');
  }).filter(Boolean).join(', ');
  return { csp, tolta };
}

/**
 * Aggiunge UNA origine esatta alle sorgenti di script, così l'overlay può
 * partire anche dentro una pagina con una CSP severa. È un allargamento minimo e
 * dichiarato — l'opposto di cancellare la politica.
 * ⛔ Con `strict-dynamic` in politica il browser ignora le sorgenti per host: lì
 * l'overlay non parte, e quella pagina è del browser vero.
 */
export function permettiScriptDa(csp, origine) {
  const testo = String(csp || '').trim();
  if (!testo) return testo;
  let org = String(origine || '').trim();
  try { org = new URL(org).origin; } catch { /* accettiamo anche un'origine già nuda */ }
  if (!org) return testo;
  return testo.split(',').map((politica) => {
    const direttive = politica.split(';').map((d) => d.trim()).filter(Boolean);
    let toccata = false;
    for (let i = 0; i < direttive.length; i += 1) {
      if (/^script-src(-elem)?\b/i.test(direttive[i])) {
        if (!direttive[i].toLowerCase().includes(org.toLowerCase())) direttive[i] = `${direttive[i]} ${org}`;
        toccata = true;
      }
    }
    if (!toccata) {
      const predefinita = direttive.find((d) => /^default-src\b/i.test(d));
      /* `script-src` non eredita da `default-src` una volta che esiste: si copia il valore e ci si aggiunge la nostra origine, così nient'altro cambia */
      if (predefinita) direttive.push(`script-src ${predefinita.replace(/^default-src\s*/i, '').trim()} ${org}`.trim());
    }
    return direttive.join('; ');
  }).join(', ');
}

/**
 * @param {Headers|{get:Function}|Record<string,string>} headers
 * @returns {{tolte:string[], tenute:Record<string,string>}}
 */
export function intestazioniDaTogliere(headers) {
  const tolte = [];
  const tenute = {};
  for (const [nome0, valore0] of coppieDa(headers)) {
    const nome = String(nome0).toLowerCase();
    const valore = Array.isArray(valore0) ? valore0.join(', ') : String(valore0);
    if (INTESTAZIONI_MAI_INOLTRATE.includes(nome)) { tolte.push(nome); continue; }
    if (nome === 'content-security-policy' || nome === 'content-security-policy-report-only') {
      const { csp, tolta } = senzaFrameAncestors(valore);
      if (tolta) tolte.push(`${nome}: frame-ancestors`);
      if (csp) tenute[nome] = csp;
      else if (tolta) tolte.push(nome); /* c'era solo frame-ancestors: non resta niente da mandare */
      else tenute[nome] = valore;
      continue;
    }
    tenute[nome] = valore;
  }
  return { tolte, tenute };
}

/* ─────────────── il documento ─────────────── */

const virgolette = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/* ⛔ `String.replace` con una stringa mangia i `$` (lezione 02/09): qui i sostituti sono SEMPRE funzioni. */
function riscriviTagConIntegrity(html) {
  return html.replace(/<(script|link)\b[^>]*>/gi, (tag) => {
    if (!/\sintegrity\s*=/i.test(tag)) return tag;
    if (/\scrossorigin(\s*=|[\s/>])/i.test(tag)) return tag;
    return tag.replace(/\s*(\/?)>$/, (_fine, barra) => ` crossorigin="anonymous"${barra ? ' /' : ''}>`);
  });
}

function riscriviMetaCsp(html, origineScript) {
  return html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, (tag) => tag.replace(/(content\s*=\s*)("([^"]*)"|'([^']*)')/i, (_intero, prefisso, _tutto, dop, sing) => {
    const valore = dop !== undefined ? dop : (sing || '');
    const nuovo = permettiScriptDa(senzaFrameAncestors(valore).csp, origineScript);
    return `${prefisso}"${virgolette(nuovo)}"`;
  }));
}

/**
 * Prepara il documento per la cornice: `<base>` sull'origine vera (così le
 * sottorisorse continuano a caricarsi dal sito, e nessun byte loro passa da noi
 * a rompere le impronte `integrity`), l'overlay in testa, `frame-ancestors`
 * fuori anche dal `<meta>` — dove per giunta il browser la ignora già (MDN «CSP
 * frame-ancestors», letto il 07/09/2026: in un meta tag la direttiva non ha
 * effetto, la decisione sulla cornice è già stata presa) — e `crossorigin`
 * aggiunto dove c'è `integrity`.
 * @param {string} html
 * @param {{urlPagina:string, origineProxy?:string}} dati
 */
export function riscriviHtml(html, { urlPagina, origineProxy = '' } = {}) {
  let s = String(html);
  s = riscriviMetaCsp(s, origineProxy);
  s = riscriviTagConIntegrity(s);
  const base = /<base\b[^>]*href\s*=/i.test(s) ? '' : `<base href="${virgolette(urlPagina)}">`;
  const overlay = origineProxy ? `<script src="${virgolette(String(origineProxy).replace(/\/+$/, ''))}/annota.js" data-talos-url="${virgolette(urlPagina)}"></script>` : '';
  const iniezione = `${base}${overlay}`;
  if (!iniezione) return s;
  if (/<head\b[^>]*>/i.test(s)) return s.replace(/<head\b[^>]*>/i, (apertura) => `${apertura}${iniezione}`);
  if (/<html\b[^>]*>/i.test(s)) return s.replace(/<html\b[^>]*>/i, (apertura) => `${apertura}<head>${iniezione}</head>`);
  return `${iniezione}${s}`;
}

/** L'indirizzo con cui la cornice chiede una pagina al proxy. Un bersaglio che il proxy non tocca non deve nemmeno avere un link: qui si alza un errore. */
export function urlProxato(origineProxy, url) {
  const base = String(origineProxy || '').replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+/i.test(base)) throw new Error('Invalid proxy origin');
  let bersaglio;
  try { bersaglio = new URL(String(url)); } catch { throw new Error('Invalid address'); }
  const ammesso = bersaglioAmmesso(bersaglio);
  if (!ammesso.ok) throw new Error(ammesso.motivo);
  return `${base}/vai?u=${encodeURIComponent(bersaglio.href)}`;
}

/* ─────────────── chi va a prendere la pagina ─────────────── */

/**
 * Il lettore predefinito. Segue i reindirizzamenti A MANO, un salto per volta,
 * ricontrollando l'indirizzo a ogni salto: con `redirect: 'follow'` vedremmo solo
 * la destinazione finale, e un 302 verso `169.254.169.254` sarebbe già partito.
 * Niente cookie e niente credenziali: `fetch` di Node non ha un barattolo, e lo
 * diciamo comunque con `credentials: 'omit'`.
 */
/**
 * 10/12 (giudice 14:42): un NOME può portare a un indirizzo interno (`127.0.0.1.nip.io`, un record A verso 10.x).
 * Si risolve e si controllano TUTTE le risposte; un indirizzo letterale l'ha già controllato `ammesso`.
 * ⛔ Resta il rebinding fra questa risposta e quella che userà `fetch` (TTL 0): il proxy oggi è SPENTO
 * (`http-app.mjs`, `proxyDisponibile: false`); prima di accenderlo la connessione va agganciata all'indirizzo
 * controllato, come fa `ricercaPubblica` nel nucleo (`lookup` di node:http).
 */
async function motivoDelNome(url, risolviFn) {
  const nome = url.hostname.replace(/^\[|\]$/g, '');
  if (ottettiIpv4(nome) || gruppiIpv6(nome)) return null;
  let risposte;
  try { risposte = await risolviFn(nome); } catch { risposte = []; }
  if (!Array.isArray(risposte) || risposte.length === 0) return { motivo: `${nome} does not resolve to any address`, locale: false };
  for (const risposta of risposte) {
    /* Chiuso su ciò che non si legge, come `indirizzoPubblico` nel nucleo: si toglie la zona (`fe80::1%12`),
     * e una risposta che non è un IPv4 o un IPv6 scritto per esteso (stringa nuda, `0127.0.0.1`) non passa. */
    const address = String(typeof risposta === 'string' ? risposta : risposta?.address ?? '').replace(/%.*$/, '');
    if (!ottettiIpv4(address) && !gruppiIpv6(address)) return { motivo: `${nome} resolves to an unreadable address (${address || 'empty'})`, locale: true };
    // la parte punteggiata, anche in coda a un IPv6 (::ffff:012.0.0.1): uno zero in testa a un ottetto si leggerebbe in ottale
    const punteggiata = /(?:^|:)((?:\d{1,3}\.){3}\d{1,3})$/.exec(address)?.[1] ?? '';
    if (/(?:^|\.)0\d/.test(punteggiata)) return { motivo: `${nome} resolves to an unreadable address (${address})`, locale: true };
    const motivo = indirizzoLocale(address);
    if (motivo) return { motivo: `${nome} resolves to ${address}: ${motivo}`, locale: true };
  }
  return null;
}

/* Il nome si risolve DENTRO il tetto di tempo del lettore: un DNS appeso non tiene ferma la pagina oltre i suoi secondi. */
function entroIlTetto(promessa, segnale) {
  if (segnale.aborted) return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
  return new Promise((risolvi, rifiuta) => {
    const ferma = () => rifiuta(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    segnale.addEventListener('abort', ferma, { once: true });
    promessa.then(risolvi, rifiuta).finally(() => segnale.removeEventListener('abort', ferma));
  });
}

const risolviTutti = (nome) => lookup(nome, { all: true, verbatim: true });

export async function leggiPagina(indirizzo, { fetchFn = globalThis.fetch, millisecondi = MILLISECONDI_MASSIMI, saltiMassimi = SALTI_MASSIMI, ammesso = bersaglioAmmesso, risolviFn = risolviTutti } = {}) {
  let url;
  try { url = new URL(String(indirizzo)); } catch { return { ok: false, motivo: 'Invalid address' }; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), millisecondi);
  try {
    for (let salto = 0; salto <= saltiMassimi; salto += 1) {
      const via = ammesso(url);
      if (!via.ok) return { ok: false, motivo: via.motivo, locale: via.locale === true };
      if (controller.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' }); // a tetto scaduto il DNS non parte
      const delNome = await entroIlTetto(motivoDelNome(url, risolviFn), controller.signal);
      if (delNome) return { ok: false, motivo: delNome.motivo, locale: delNome.locale };
      const risposta = await fetchFn(url.href, { method: 'GET', redirect: 'manual', credentials: 'omit', signal: controller.signal, headers: { accept: 'text/html,*/*;q=0.5', 'user-agent': AGENTE } });
      const stato = Number(risposta.status || 0);
      if (stato >= 300 && stato < 400) {
        const dove = prendiIntestazione(risposta.headers, 'location');
        try { await risposta.body?.cancel?.(); } catch { /* niente da liberare */ }
        if (!dove) return { ok: false, motivo: `Redirect without a destination (${stato})` };
        try { url = new URL(dove, url); } catch { return { ok: false, motivo: 'Redirect to an invalid address' }; }
        continue;
      }
      const tipo = String(prendiIntestazione(risposta.headers, 'content-type') || '');
      if (!/text\/html/i.test(tipo)) {
        try { await risposta.body?.cancel?.(); } catch { /* niente da liberare */ }
        return { ok: true, url: url.href, stato, intestazioni: risposta.headers, corpo: '', tipo };
      }
      const testo = await risposta.text();
      if (testo.length > BYTE_MASSIMI) return { ok: false, motivo: 'The page is over 5 MB' };
      return { ok: true, url: url.href, stato, intestazioni: risposta.headers, corpo: testo, tipo };
    }
    return { ok: false, motivo: `More than ${saltiMassimi} redirects` };
  } catch (errore) {
    return { ok: false, motivo: errore?.name === 'AbortError' ? `No answer within ${Math.round(millisecondi / 1000)} seconds` : 'The page is not responding' };
  } finally {
    clearTimeout(timer);
  }
}

/* ─────────────── il server sulla porta sua ─────────────── */

async function ascolta(server, porta, ospite, ripiego) {
  const prova = (indirizzo) => new Promise((risolvi, rifiuta) => {
    const suErrore = (e) => { server.removeListener('listening', suAscolto); rifiuta(e); };
    const suAscolto = () => { server.removeListener('error', suErrore); risolvi(indirizzo); };
    server.once('error', suErrore);
    server.once('listening', suAscolto);
    server.listen(porta, indirizzo);
  });
  try {
    return { ospite: await prova(ospite), cookieCondiviso: false };
  } catch (errore) {
    if (ospite === ripiego) throw errore;
    /* macOS non lega 127.0.0.2 senza un alias su lo0: si ripiega, e lo si DICE a chi chiama */
    return { ospite: await prova(ripiego), cookieCondiviso: true };
  }
}

/**
 * Accende il proxy su una porta sua. `leggi` è iniettato: i test non toccano la
 * rete. La chiave nel percorso non cambia l'origine (quella la fa la porta): serve
 * solo perché un altro programma sul computer non possa usarci come proxy aperto.
 * @param {{porta?:number, leggi:Function, ammesso?:Function, ospite?:string, origineOspite?:string|null, scriptOverlay?:string, chiave?:string}} opzioni
 * @returns {Promise<{porta:number, origine:string, ospite:string, cookieCondiviso:boolean, chiave:string, chiudi:()=>Promise<void>}>}
 */
export async function creaServerProxy({ porta = 0, leggi, ammesso = bersaglioAmmesso, ospite = OSPITE_SEPARATO, origineOspite = null, scriptOverlay = SCRIPT_OVERLAY_PREDEFINITO, chiave = randomBytes(16).toString('hex') } = {}) {
  if (typeof leggi !== 'function') throw new TypeError('creaServerProxy requires "leggi": the function that fetches the page');
  const prefisso = `/s/${chiave}`;
  let origine = '';

  const server = http.createServer((req, res) => {
    const rispondi = (stato, testo) => {
      res.writeHead(stato, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      res.end(testo);
    };
    (async () => {
      if (req.method !== 'GET') return rispondi(405, 'The proxy only answers GET');
      let percorso;
      try { percorso = new URL(req.url, 'http://proxy.invalido'); } catch { return rispondi(400, 'Invalid request'); }
      if (!percorso.pathname.startsWith(`${prefisso}/`)) return rispondi(404, 'There is nothing here');
      const resto = percorso.pathname.slice(prefisso.length);
      if (resto === '/annota.js') {
        res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
        res.end(scriptOverlay);
        return undefined;
      }
      if (resto !== '/vai') return rispondi(404, 'There is nothing here');
      const chiesto = percorso.searchParams.get('u');
      if (!chiesto) return rispondi(400, 'The address to show is missing');
      let bersaglio;
      try { bersaglio = new URL(chiesto); } catch { return rispondi(400, 'Invalid address'); }
      const via = ammesso(bersaglio);
      if (!via.ok) return rispondi(403, via.motivo);
      let pagina;
      try { pagina = await leggi(bersaglio.href); } catch { pagina = { ok: false, motivo: 'The page is not responding' }; }
      if (!pagina || pagina.ok === false) return rispondi(502, pagina?.motivo || 'The page is not responding');
      const tipo = String(pagina.tipo || prendiIntestazione(pagina.intestazioni, 'content-type') || '');
      if (!/text\/html/i.test(tipo)) return rispondi(415, 'The proxy only passes the HTML document: scripts, styles and images load from the real site thanks to <base>');
      const { tolte, tenute } = intestazioniDaTogliere(pagina.intestazioni);
      const html = riscriviHtml(String(pagina.corpo || ''), { urlPagina: pagina.url || bersaglio.href, origineProxy: origine });
      const intestazioni = {
        ...tenute,
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
        'x-talos-tolte': tolte.join(', ') || 'nessuna',
        'x-talos-origine': pagina.url || bersaglio.href,
      };
      const delSito = tenute['content-security-policy'] ? permettiScriptDa(tenute['content-security-policy'], origine) : null;
      /* due politiche CSP si INTERSECANO nel browser: quella del sito (senza frame-ancestors) resta in piedi, la nostra dice soltanto chi può incorniciare */
      const nostra = origineOspite ? `frame-ancestors 'self' ${origineOspite}` : null;
      if (delSito && nostra) intestazioni['content-security-policy'] = [delSito, nostra];
      else if (delSito) intestazioni['content-security-policy'] = delSito;
      else if (nostra) intestazioni['content-security-policy'] = nostra;
      res.writeHead(200, intestazioni);
      res.end(html);
      return undefined;
    })().catch(() => {
      try { rispondi(500, 'Proxy error'); } catch { /* risposta già chiusa */ }
    });
  });

  const legato = await ascolta(server, porta, ospite, OSPITE_RIPIEGO);
  const portaVera = server.address().port;
  origine = `http://${legato.ospite}:${portaVera}${prefisso}`;
  return {
    porta: portaVera,
    origine,
    ospite: legato.ospite,
    cookieCondiviso: legato.cookieCondiviso,
    chiave,
    chiudi: () => new Promise((risolvi) => { server.close(() => risolvi()); }),
  };
}
