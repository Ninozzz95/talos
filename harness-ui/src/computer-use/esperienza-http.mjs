import { hostname } from 'node:os';
import { ORIGINE_REMOTA } from '../origine-remota.mjs';
import { leggiCookie } from '../http-app.mjs';
import { cookieValido, NOME_COOKIE } from '../gettone.mjs';
import { hostAmmesso, portaDaHost, rifiutoLetturaDaAltroSito, rifiutoScritturaDaAltroSito } from '../guardia-origine.mjs';
import { creaRotteLuoghi, PREFISSO_ROTTE_LUOGHI } from './luoghi-rotte.mjs';

const base = '/api/v1/computer-use/';
const rotte = new Map([
  ['experience', ['GET', 'POST']], ['readiness', ['GET']], ['supervision', ['GET']], ['control', ['POST']],
  ['remembered-places', ['GET']], ['remembered-places/remove', ['POST']], ['remembered-places/clear', ['POST']],
]);
const errore = status => Object.assign(new Error('Computer use request failed'), { status });
const codici = { 400: 'QUERY_INVALID', 401: 'AUTH_REQUIRED', 403: 'ORIGIN_FORBIDDEN', 404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED', 409: 'QUESTION_NOT_PENDING', 413: 'PAYLOAD_LIMIT', 503: 'COMPUTER_USE_UNAVAILABLE' };

async function corpo(req) {
  if (req.method !== 'POST') return null;
  if (!/^application\/json(?:;|$)/iu.test(req.headers['content-type'] ?? '')) throw errore(400);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 4096) { req.resume(); throw errore(413); }
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw errore(400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw errore(400);
  return body;
}

// Solo sul server HTTP locale. Il ponte dei dispositivi continua a ricevere
// l'applicazione originaria e non ha alcuna rotta per attivare P02.
export function conEsperienza(app, { token, esp, registro, prepara, supervisione, custodi = [], acceso }) {
  const incidente = () => {
    const voci = custodi.map((c, i) => {
      const dato = c.incidente();
      return dato && { ...dato, id: i + '-' + dato.id };
    }).filter(Boolean);
    return voci.find(v => !v.rejected) ?? voci[0] ?? null;
  };
  return async (req, res) => {
    const percorso = req.url.split('?')[0];
    const rotta = percorso.startsWith(base) ? percorso.slice(base.length) : '';
    const luoghi = percorso.startsWith(PREFISSO_ROTTE_LUOGHI);
    if (!rotte.has(rotta) || (luoghi && !esp.attiva())) return app(req, res);
    const invia = (status, data) => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
      res.end(JSON.stringify(status === 200 ? { ok: true, data } : { ok: false, error: { code: codici[status] } }));
    };
    try {
      const { method, headers } = req;
      if (!hostAmmesso(headers.host) || Number(portaDaHost(headers.host)) !== req.socket.localPort || req.url.length > 4096) throw errore(400);
      if (!token || !cookieValido(leggiCookie(req, NOME_COOKIE), token)) throw errore(401);
      if (req[ORIGINE_REMOTA] || rifiutoLetturaDaAltroSito(req) || rifiutoScritturaDaAltroSito(req)
        || (headers.origin && headers.origin !== 'http://' + headers.host)
        || (headers['sec-fetch-site'] && !['none','same-origin'].includes(headers['sec-fetch-site']))) throw errore(403);
      if (!rotte.get(rotta).includes(method)) throw errore(405);
      const params = new URL(req.url, 'http://localhost').searchParams;
      const keys = rotta === 'readiness' ? ['modelId'] : rotta === 'supervision' ? ['sessionId','requestId'] : [];
      for (const [k,v] of params) if (!keys.includes(k) || params.getAll(k).length !== 1 || !v || v.length > 256 || /[\x00-\x1f]/u.test(v)) throw errore(400);
      const body = await corpo(req);
      if (rotta === 'experience') {
        if (body) {
          const precedente = esp.leggi();
          const salvata = await esp.scrivi(body);
          if (precedente.floatingBar && !salvata.floatingBar) supervisione?.spegniBarra?.();
        }
        const active = esp.attiva();
        return invia(200, { ...esp.leggi(), active, acceso: acceso() === true, ...(active ? { device: hostname() } : {}) });
      }
      if (!esp.attiva()) throw errore(404);
      if (rotta === 'readiness') {
        await Promise.all(custodi.map(c => c.avvia()));
        const r = await prepara(params.get('modelId'));
        return invia(200, { ...r, incident: incidente() });
      }
      if (rotta === 'supervision') {
        const s = supervisione.istantanea();
        if (s && (s.sessionId !== params.get('sessionId') || (s.requestId ?? null) !== params.get('requestId'))) throw errore(409);
        return invia(200, s);
      }
      if (rotta === 'control') {
        if (body.action === 'rejectChange' && Object.keys(body).length === 2 && typeof body.id === 'string') {
          const i = incidente();
          if (!i || i.id !== body.id || i.rejected || !custodi[Number(i.id.split('-')[0])].rifiuta(Number(i.id.split('-')[1]))) throw errore(409);
          return invia(200, { incident: incidente() });
        }
        return invia(200, await supervisione.comanda(body));
      }
      let data;
      if (rotta === 'remembered-places/remove' && typeof body.id === 'string' && body.id.length <= 64 && Object.keys(body).length === 1) {
        data = await registro.revoca(body.id);
        if (!data.tolti) throw errore(409);
        Object.assign(data, await registro.elenco());
      } else {
        const esito = await creaRotteLuoghi({ registro })({ method, percorso, corpo: body });
        if (esito.stato !== 200) throw errore(esito.stato);
        data = esito.dati;
      }
      return invia(200, { ...data, grants: await registro.permessi() });
    } catch (e) { return invia(Object.hasOwn(codici, e?.status) ? e.status : 503); }
  };
}
