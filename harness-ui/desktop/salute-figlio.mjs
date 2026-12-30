/*
 * When is the local server ready? (AVVIO FULMINE, 2026-12-20.) The child says it over its private IPC channel the moment it listens
 * (`child-bootstrap.mjs`); the report file stays as the fallback, looked at every 15 ms for the first second and then every 100 ms as before.
 * The message only WAKES the check: address and port still pass `validaHandshake` and the health request still carries the credential.
 * Two different things: the PORT IS OPEN (health says `starting`: the page can be loaded, what it asks waits in the server) and the
 * APPLICATION IS READY (anything else with a 200). Only the second one ends the wait, resets the count of the restarts and is a good start.
 */
import { readFileSync } from 'node:fs';
import { validaHandshake } from './runtime.mjs';

export const RITARDO_FITTO_MS = 15; export const RITARDO_MS = 100; const GIRI_FITTI = 66;

/** Attached to the child right after the spawn, or its message could arrive before anyone listens. */
export function ascoltaPronto(proc) {
  let sveglia; const arrivato = new Promise(r => { sveglia = r; });
  const stato = { dati: null, arrivato };
  const ascolta = m => { if (m?.tipo !== 'pronto' || stato.dati) return; stato.dati = { host: m.host, port: m.port }; proc.off('message', ascolta); sveglia(); };
  proc.on('message', ascolta);
  return stato;
}

/** @returns {Promise<string|null>} the address of the READY server, or null (over the deadline, child gone, shell quitting); `portaAperta` is told once */
export async function attendiServer({ handle, token, fermo, chiedi = fetch, scadenzaMs = 30000, portaAperta = () => {} }) {
  const scadenza = Date.now() + scadenzaMs; const basta = () => fermo() || handle.terminato;
  let aperta = false;
  for (let giro = 0; !basta() && Date.now() < scadenza; giro += 1) {
    const annunciato = handle.pronto?.dati ?? null;
    try {
      const indirizzo = validaHandshake(annunciato ?? JSON.parse(readFileSync(handle.reportFile, 'utf8')), handle.port);
      const risposta = await chiedi(indirizzo + '/api/v1/health', { headers: { cookie: 'talos_token=' + token }, signal: AbortSignal.timeout(1500), redirect: 'error' });
      const inAvvio = risposta.status === 200 && (await risposta.json?.().catch(() => null))?.data?.status === 'starting';
      if (risposta.status === 200 && !basta()) {
        if (!inAvvio) return indirizzo;
        if (!aperta) { aperta = true; portaAperta(indirizzo); }
      }
    } catch { /* handshake not complete, or health not there yet */ }
    let timer; const pausa = new Promise(r => { timer = setTimeout(r, !aperta && giro < GIRI_FITTI ? RITARDO_FITTO_MS : RITARDO_MS); });
    await (annunciato || !handle.pronto ? pausa : Promise.race([pausa, handle.pronto.arrivato]));
    clearTimeout(timer);
  }
  return null;
}
