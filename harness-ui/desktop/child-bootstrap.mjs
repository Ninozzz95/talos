// Eseguito dal Node incluso in Electron, prima del vero server. Solo IPC privato.
// Su Windows SIGTERM da ChildProcess.kill forza la terminazione: il messaggio
// permette invece al server esistente di chiudere PTY e risorse con il suo handler.
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { writeFileSync } from 'node:fs';
import { enableCompileCache, flushCompileCache } from 'node:module';
import { USCITA_FIGLIO_MS } from './lifecycle.mjs';

let chiusura = false; let uscita = null; let uscitaAlle = Infinity;
/* 22/12/2026: at the end of the Windows session the shell gives less time (`entroMs`). A later request can only bring the exit forward. */
function chiudi(chiesto) {
  const entroMs = chiesto > 0 && chiesto < USCITA_FIGLIO_MS ? chiesto : USCITA_FIGLIO_MS;
  const alle = performance.now() + entroMs;
  if (alle < uscitaAlle) { clearTimeout(uscita); uscitaAlle = alle; uscita = setTimeout(() => process.exit(0), entroMs); uscita.unref(); }
  if (chiusura) return;
  chiusura = true;
  if (process.listenerCount('SIGTERM')) process.emit('SIGTERM', { entroMs });
  else process.exit(0);
}
/* «Save now» closes nothing: the server waits for the lines already in the queue, then the receipt (a file: the shell cannot read messages meanwhile). */
function salva(ricevuta) {
  const fatto = () => { try { writeFileSync(ricevuta, ''); } catch { /* the shell stops waiting by itself */ } };
  if (!process.emit('talos:salva', fatto)) fatto(); // no server yet: nothing in the queue
}
process.on('message', messaggio => {
  if (messaggio?.tipo === 'chiudi') chiudi(messaggio.entroMs);
  if (messaggio?.tipo === 'salva' && typeof messaggio.ricevuta === 'string') salva(messaggio.ricevuta);
  if (messaggio?.tipo === 'misura' && process.connected) process.send({ tipo: 'misura', pid: process.pid, versions: process.versions, memoria: process.memoryUsage() }, () => {});
  // Giudice v1790: il segno di TALOS smette di vedersi (protezione rifiutata). L'aiutante del computer use lo rilegge al prossimo avvio (aiutante-mcp.mjs).
  if (messaggio?.tipo === 'segno') { if (messaggio.acceso === true) process.env.TALOS_SEGNO_ACCESO = '1'; else delete process.env.TALOS_SEGNO_ACCESO; }
  // Sopra-talos (giudice v3146 b): le finestre del segno, che lasciano passare i clic; il computer use le rilegge a ogni clic (attrezzo.mjs).
  if (messaggio?.tipo === 'segno') { const n = messaggio.acceso === true && Array.isArray(messaggio.finestre) ? messaggio.finestre.filter(x => Number.isSafeInteger(x) && x > 0).slice(0, 16) : []; if (n.length) process.env.TALOS_SEGNO_FINESTRE = n.join(','); else delete process.env.TALOS_SEGNO_FINESTRE; }
});
process.once('disconnect', () => chiudi());
// Non propagare la modalità speciale alle shell aperte dal Terminale.
delete process.env.ELECTRON_RUN_AS_NODE;
/*
 * AVVIO FULMINE (20/12/2026). 1) Il codice compilato del server si tiene da un avvio all'altro (Node, `module.enableCompileCache`): la cartella la sceglie
 * il guscio, nei dati dell'app; la variabile si toglie subito, così non arriva ai comandi lanciati dal server. 2) Quando il server ascolta davvero sulla
 * porta chiesta lo dice al guscio sul canale privato (canale di diagnostica di Node, nessuna modifica al server); il guscio controlla comunque tutto.
 */
const cartellaCodice = process.env.TALOS_CACHE_CODICE; delete process.env.TALOS_CACHE_CODICE;
if (cartellaCodice) { try { enableCompileCache(cartellaCodice); } catch { /* senza, si compila come prima */ } }
const CANALE_ASCOLTO = 'tracing:net.server.listen:asyncEnd';
function ascolta({ server }) {
  const dove = server?.address?.();
  if (dove?.address !== '127.0.0.1' || String(dove.port) !== process.env.TALOS_HARNESS_UI_PORT) return;
  unsubscribe(CANALE_ASCOLTO, ascolta);
  if (process.connected) process.send({ tipo: 'pronto', host: dove.address, port: dove.port }, () => {});
  /* la porta si apre PRIMA che l'applicazione sia pronta (`src/ascolto-anticipato.mjs`): 10 secondi, così dentro ci sono anche i suoi moduli.
     La cache si scrive a server fermo, mai durante l'avvio: all'uscita il guscio può dover forzare la chiusura e Node non la scriverebbe */
  if (cartellaCodice) setTimeout(() => { try { flushCompileCache(); } catch { /* si riprova al prossimo avvio */ } }, 10000).unref();
}
subscribe(CANALE_ASCOLTO, ascolta);
