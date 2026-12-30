/*
 * 20/12/2026, fast startup: the entrance of the desktop window, `/?token=...`. One function for two callers: the application (`http-app.mjs`)
 * and the early listener (`ascolto-anticipato.mjs`), so the comparison, the cookie and the redirect can never differ between the two.
 */
import { gettoneUguale, NOME_COOKIE } from './gettone.mjs';

/** Right token: the cookie and the way to the page, and true. Anything else: false, and nothing has been written. */
export function entraColGettone(res, offerto, token) {
  if (!gettoneUguale(offerto, token)) return false;
  res.writeHead(302, {
    'Set-Cookie': `${NOME_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/`,
    Location: '/',
    'Cache-Control': 'no-store',
  });
  res.end();
  return true;
}
