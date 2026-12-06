/*
 * Un ALTRO processo TALOS vero sullo stesso archivio, per `tests/affitto-attesa-orfana.test.mjs` (21/11/2026).
 * argv: <cartellaStore> <sessionId>. Prende la chat (`allineaSessione`), stampa `PRONTO`; a «elimina» sullo stdin la elimina,
 * stampa `ELIMINATA <esito>`, chiude e stampa `FINE`.
 */
import { createInterface } from 'node:readline';
import { attivaAffittiArchivio, disattivaAffittiArchivio } from '../../src/session-store.mjs';
import { createSessionRegistry } from '../../src/session-registry.mjs';

const [cartellaStore, sessionId] = process.argv.slice(2);
console.warn = () => {};
attivaAffittiArchivio(cartellaStore, { etichetta: 'the other TALOS', battitoMs: 50, rilascioDopoMs: 100_000 });
const registro = createSessionRegistry({
  cartellaStore, affittoFraProcessi: { etichetta: 'the other TALOS' }, guardaWorkspaceFn: () => () => {}, ritentaCodaAffittataMs: 50,
  preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
  modello: 'm', chiave: 'k', avviaSessioneFn: async () => ({ ok: true, esito: { detto: 'x', comeFinita: 'concluso' } }),
});
await registro.ripristina();
const presa = await registro.allineaSessione(sessionId, { scrivere: true });
process.stdout.write(`PRONTO ${JSON.stringify({ presa: presa?.stato ?? null, esiste: registro.esiste(sessionId) })}\n`);
for await (const riga of createInterface({ input: process.stdin })) {
  if (riga.trim() !== 'elimina') continue;
  const esito = await registro.elimina(sessionId);
  process.stdout.write(`ELIMINATA ${JSON.stringify(esito)}\n`);
  await registro.chiudi({ attesaMassimaMs: 1000 }).catch(() => {});
  disattivaAffittiArchivio(cartellaStore);
  process.stdout.write('FINE\n', () => process.exit(0));
}
