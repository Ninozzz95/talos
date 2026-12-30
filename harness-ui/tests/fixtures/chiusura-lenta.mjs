/*
 * Preload for tests/chiusura-salva-le-chat.test.mjs: slow fake ports inside the REAL server process.
 * TALOS_PROVA_CHIUSURA = { risorsaMs, remotoMai, discoMs, discoMai, mcpSordo, diagnosticaMs }: a runtime resource that closes late (an
 * unload), a remote that never stops, a disk that opens the chat journals late or never, a deaf MCP server that takes all the time it is
 * given, a disk that is slow for the resume diagnostics. Text hooks fail loudly when the source no longer matches.
 */
import { promises as fsp } from 'node:fs';
import { registerHooks } from 'node:module';

const { risorsaMs = 0, remotoMai = false, discoMs = 0, discoMai = false, mcpSordo = false, diagnosticaMs = 0 } = JSON.parse(process.env.TALOS_PROVA_CHIUSURA || '{}');
delete process.env.TALOS_PROVA_CHIUSURA;

const SCRIVE_RIGA = 'export async function registraRiga({ cartellaStore, sessionId, record, durable = false, dopoIlRecinto = null }, deps = {}) {';
const CAMBI = [
  // The signal for the tests: this name is in the write queue now. Without it they would have to guess how long ten requests take to arrive.
  ['/src/session-store.mjs', SCRIVE_RIGA, `${SCRIVE_RIGA}\n  if (record?.tipo === 'nome-sessione') process.stdout.write('[scene] name in the queue\\n');`],
  risorsaMs > 0 && ['/src/http-lifecycle.mjs', '  await Promise.all(pending);', `  if (resources.length > 2) pending.push(new Promise((ok) => setTimeout(ok, ${risorsaMs})));\n  await Promise.all(pending);`],
  remotoMai && ['/src/remoto/index.mjs', '    if (t) await t.ferma();', '    await new Promise(() => {});'],
  mcpSordo && ['/src/mcp-cache.mjs', '  return Promise.all([...cache].map((c) => c?.chiudiEntro(ms)));', '  return new Promise((ok) => setTimeout(ok, ms));'],
  diagnosticaMs > 0 && ['/src/local-resume-diagnostics.mjs', 'pending = pending.then(() => write(', `pending = pending.then(() => new Promise((ok) => setTimeout(ok, ${diagnosticaMs}))).then(() => write(`],
].filter(Boolean);
if (CAMBI.length) registerHooks({
  load(url, contesto, avanti) {
    const esito = avanti(url, contesto);
    const cambio = CAMBI.find(([fine]) => url.split('?')[0].endsWith(fine));
    if (!cambio) return esito;
    const testo = String(esito.source instanceof Uint8Array ? Buffer.from(esito.source) : esito.source);
    if (testo.split(cambio[1]).length !== 2) throw new Error(`chiusura-lenta: anchor not found once in ${cambio[0]}`);
    return { ...esito, source: testo.replace(cambio[1], () => cambio[2]) };
  },
});
if (discoMs > 0 || discoMai) {
  const apri = fsp.open;
  fsp.open = async function apriTardi(percorso, ...resto) {
    if (/sessione-[a-z]+\.jsonl$/u.test(String(percorso)) && String(resto[0] ?? 'r').startsWith('a')) await new Promise((ok) => { if (!discoMai) setTimeout(ok, discoMs); });
    return apri.call(this, percorso, ...resto);
  };
}
