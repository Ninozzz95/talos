/*
 * 20/12/2026, fast startup: who may not open the terminal. One function for two callers: the terminal bridge (`terminal-ws.mjs`) and the
 * early listener (`ascolto-anticipato.mjs`), which must refuse at once, in the same order and with the same answer, whoever the bridge would
 * refuse later. Kept apart from `terminal-ws.mjs` because that one loads `ws` and the terminal library.
 */
import { indirizzoDelServer } from './config.mjs';
import { cookieValido, leggiCookie, NOME_COOKIE } from './gettone.mjs';
import { hostAmmesso } from './guardia-origine.mjs';

export const PERCORSO_WS = '/api/v1/terminal/ws';

/** The origins of the window on this port; S8 (PR 20): the page opened on [::1] sends its origin with the square brackets. */
export const originiDelTerminale = (porta) => new Set(['127.0.0.1', '::1', 'localhost'].map((host) => indirizzoDelServer(host, porta)));

/** Closes the socket and says true when the upgrade is refused; says false, and touches nothing, when it may go on. */
export function rifiutaUpgrade(req, socket, { originiConsentite, token }) {
  const chiudi = (stato) => { if (stato) socket.write(`HTTP/1.1 ${stato}\r\n\r\n`); socket.destroy(); return true; };
  let percorso;
  try { percorso = new URL(req.url, 'http://localhost').pathname; } catch { return chiudi(); }
  if (percorso !== PERCORSO_WS) return chiudi();
  /* 0.1.25 (owner 09/10/2026): the same Host guard as `handle()`, which the upgrade does not go through; DNS rebinding carries the
     attacker's name here too (Hermes `host_header_middleware`, GHSA-ppp5-vxwm-4cf7). */
  if (!hostAmmesso(req.headers.host)) return chiudi('400 Bad Request');
  const origine = req.headers.origin;
  if (origine && originiConsentite && !originiConsentite.has(origine)) return chiudi('403 Forbidden');
  /* 04/9, W1-10: the same credential as /api/*, compared in constant time; without it the PTY is not even born. */
  if (token && !cookieValido(leggiCookie(req, NOME_COOKIE), token)) return chiudi('401 Unauthorized');
  return false;
}
