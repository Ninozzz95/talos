/*
 * 20/12/2026, fast startup (lane B): the security headers of every answer, the CSP nonce of the document and the one function that writes a
 * response, moved here from `http-app.mjs` as they were. The early listener (`ascolto-anticipato.mjs`) serves the page before the
 * application exists: with one copy only, the page it serves cannot have weaker headers than the page the application serves.
 */
import { randomBytes } from 'node:crypto';
import { aliasDiLoopback, nomeDaHost, portaDaHost } from './guardia-origine.mjs';

export const API_SCHEMA = 'talos.harness-ui.api.v1';

export const SECURITY_HEADERS = Object.freeze({
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'", // K-I 06/9: `frame-src` è ciò che NOI incorniciamo (cura 029 privacy (b), 17/12: `https:` lo aggiunge SOLO il documento dell'app, dove vive l'anteprima web; una pagina https; il dev server locale passa dal proxy, `intestazioniDocumentoConNonce`); `frame-ancestors 'none'` resta: nessuno incornicia TALOS
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
});

/*
 * ⛔⛔⛔ 08/9, BH-06 — LA CSP SPEGNEVA IL TERMINALE. `style-src 'self'`, senza nonce né hash,
 * faceva cadere OGNI `<style>` che xterm.js crea a runtime: ~12 violazioni rosse in console a
 * ogni apertura del Terminale, e i colori ANSI del renderer DOM persi — è esattamente il muro
 * che `public/vendor/xterm/README.md` racconta di aver aggirato ripiegando su WebGL, mai
 * rimosso. ⛔ La via vietata era `'unsafe-inline'`: aprirebbe a QUALUNQUE stile iniettato.
 *
 * Ricerca fatta PRIMA di scrivere, 08/09/2026:
 *  · MDN «CSP: style-src» — un hash è confrontato col TESTO ESATTO del foglio, spazi e
 *    maiuscole comprese; e uno stile impostato per proprietà (`el.style.width = ...`) NON è
 *    bloccato dalla CSP, quindi il rumore in console viene solo dagli elementi `<style>`.
 *  · xtermjs/xterm.js#4445 «Latest version requires unsafe-inline due to inline styles»,
 *    tuttora APERTO: xterm non offre nessuna opzione `nonce`. Verificato anche qui, sul
 *    bundle vendorizzato: ZERO occorrenze della parola `nonce` nei 477 KB di
 *    `public/vendor/xterm/xterm.js` (@xterm/xterm 6.0.0).
 *  · MDN «HTMLElement.nonce» — per via del *nonce hiding* il valore va scritto e letto dalla
 *    PROPRIETÀ IDL (`el.nonce`), non dall'attributo, che i browser recenti svuotano.
 *  · Invicti «Static Nonce Identified in CSP» e la guida CSP di Next.js — un nonce deve essere
 *    nuovo a OGNI risposta, e la pagina che lo porta non può essere messa in cache.
 *
 * ⇒ Delle due strade regge SOLO il nonce. L'hash non basta: leggendo il bundle, i quattro
 *   `<style>` di xterm hanno un testo che CAMBIA a runtime — i colori del tema
 *   (`onChangeColors`), l'altezza di cella e il selettore del terminale
 *   (`_dimensionsStyleElement`), font e colori del renderer (`_injectCss`). Un hash fissato
 *   oggi smetterebbe di valere al primo ridimensionamento o cambio di tema.
 * ⇒ E poiché xterm il nonce non se lo mette da solo, non basta metterlo nell'intestazione: il
 *   documento riceve anche la riga che lo timbra sui `<style>` appena creati. Senza quella, il
 *   nonce non toccherebbe mai gli elementi che stiamo cercando di far passare — sarebbe una
 *   cura che si legge bene e non cura niente.
 * ⛔ Il `Cache-Control: no-store` qui sopra è la condizione che rende lecito il nonce: un
 *   documento con nonce finito in cache lo regalerebbe a chiunque lo rilegga.
 */
const BYTE_NONCE_CSP = 16; // 128 bit, la lunghezza minima raccomandata per un nonce CSP

export function creaNonceCsp() {
  return randomBytes(BYTE_NONCE_CSP).toString('base64');
}

/*
 * ⛔ Le sostituzioni passano da una FUNZIONE e non da una stringa: in `String.replace` una
 * stringa di rimpiazzo interpreta `$` (già pagato altrove in questo repo), e un nonce base64
 * arriva da bytes casuali.
 */
/*
 * ⛔⛔ N1 della seconda revisione del gettone (S1, 03/11/2026, `REVISIONE-GETTONE-2-2026-11-03.md`): qui c'era `frame-src … http://localhost:* http://127.0.0.1:*`.
 *   Una cornice diretta su un altro server di loopback (la lettura di `naviga`, un rimando da una pagina pubblica) è lo STESSO sito della finestra: la porta non
 *   conta, e il cookie Strict partiva verso il server di un comando (nell'app installata è il gettone vero). Ora il documento ammette in cornice, in http, solo
 *   l'ALTRO nome alla STESSA porta: è dove `/api/v1/browser/proxy` rimanda la pagina di un dev server, senza cookie. Ogni altra cornice di loopback il browser la rifiuta,
 *   comunque ci si arrivi. Host assente o non di loopback: nessuna cornice http.
 */
export function intestazioniDocumentoConNonce(nonce, host) {
  /* un Host non di loopback non arriva fin qui: la guardia dell'Host lo rifiuta prima (`hostAmmesso`, in testa a `handle`) */
  /* Giro di sicurezza 5 delle anteprime: nel guscio del PC (che apre l'app su 127.0.0.1) ogni pagina resa ha un'origine sua alla stessa porta,
     `<etichetta>.localhost` (`guardia-origine.mjs`). Solo quella porta, e sul nome `localhost` (il browser) no: lì le pagine restano dove erano. */
  const pagine = typeof host === 'string' && nomeDaHost(host) === '127.0.0.1' ? ` http://*.localhost:${portaDaHost(host)}` : '';
  const proxy = typeof host === 'string' && host !== '' ? ` http://${aliasDiLoopback(host)}${pagine}` : '';
  const csp = SECURITY_HEADERS['Content-Security-Policy']
    .replace("script-src 'self'", () => `script-src 'self' 'nonce-${nonce}'`)
    .replace("style-src 'self'", () => `style-src 'self' 'nonce-${nonce}'`)
    .replace("frame-src 'self'", () => `frame-src 'self' https:${proxy}`); // https: solo qui: l'anteprima web incornicia le pagine pubbliche in diretta (`sorgenteDellaCornice`)
  return { 'Content-Security-Policy': csp };
}

/*
 * ⛔ Il timbro deve essere installato PRIMA di xterm (che sta in fondo al body) e prima di
 * qualunque altro codice che crei fogli di stile, quindi entra in fondo al `<head>`. Se il
 * documento non avesse un `</head>` non si inventa un posto: si lascia l'HTML com'è e il
 * nonce resta solo nell'intestazione — meglio una cura che non scatta di una pagina rotta.
 */
/*
 * ⭐⭐⭐ 11/09 — IL SEGNAPOSTO DEL NONCE, e il difetto che il server di prova non poteva mostrare.
 *
 * La schermata d'avvio nuova porta un `<style>` e uno `<script>` INLINE nel documento (devono
 * essere inline: un foglio esterno arriva dopo il primo disegno, cioè dopo il lampo che coprono).
 * Su un server statico funzionavano; sul 4174 **no**, e in silenzio: la CSP di questo server è
 * `style-src 'self' 'nonce-…'`, quindi il browser li scartava senza un errore in pagina. La sonda
 * diceva `regole: []` e `position: static` mentre il file su disco era giusto.
 * ⛔ È la lezione «una misura fatta nell'ambiente sbagliato conferma qualunque cosa»: la prova che
 *   conta è sempre sul server vero.
 *
 * Ricerca 11/09/2026 (MDN «nonce global attribute»; content-security-policy.com «CSP Nonce»;
 * guida CSP di Next.js): il nonce serve proprio per allowlistare UN elemento inline invece di
 * aprire `unsafe-inline`, e la forma raccomandata è «add nonce attributes which will be filled in
 * by the template system».
 *
 * ⛔ Si timbrano SOLO i tag che portano il marcatore, mai tutti gli inline del documento: timbrare
 *   a tappeto equivarrebbe a `unsafe-inline` scritto in un altro modo, e questo file esiste per
 *   NON averlo (vedi BH-06 qui sopra).
 */
const MARCATORE_NONCE = 'data-talos-nonce';

export function iniettaNonceNelDocumento(html, nonce) {
  /* ⛔ `split`/`join` e non `replace`: una stringa di sostituzione con `$` viene interpretata da
     `String.replace`, e un nonce base64 può contenerne — è la lezione «String.replace MANGIA i
     dollari», già pagata tre volte in questo progetto. `split`/`join` non interpreta niente.
     ⛔ E la sostituzione va fatta PRIMA di cercare `</head>`: cercare l'indice e poi cambiare la
     stringa sotto di lui lo lascerebbe puntare al punto sbagliato. */
  const documento = html.split(MARCATORE_NONCE).join(`nonce="${nonce}"`);
  const chiusuraHead = documento.search(/<\/head>/iu);
  if (chiusuraHead < 0) return documento;
  html = documento;
  const timbro = `<script nonce="${nonce}">(function(){var n=${JSON.stringify(nonce)};var c=Document.prototype.createElement;`
    + 'Document.prototype.createElement=function(t){var e=c.apply(this,arguments);'
    + 'try{if(typeof t==="string"&&t.toLowerCase()==="style")e.nonce=n;}catch(_){}return e;};})();</script>';
  return `${html.slice(0, chiusuraHead)}${timbro}${html.slice(chiusuraHead)}`;
}

export function send(res, statusCode, contentType, body, method, extraHeaders = {}) {
  if (res.destroyed || res.writableEnded) return;
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    ...extraHeaders,
    'Content-Type': contentType,
    'Content-Length': payload.length,
  });
  res.end(method === 'HEAD' ? undefined : payload);
}
