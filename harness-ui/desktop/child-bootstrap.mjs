// Eseguito dal Node incluso in Electron, prima del vero server. Solo IPC privato.
// Su Windows SIGTERM da ChildProcess.kill forza la terminazione: il messaggio
// permette invece al server esistente di chiudere PTY e risorse con il suo handler.
let chiusura = false;
function chiudi() {
  if (chiusura) return;
  chiusura = true;
  const timer = setTimeout(() => process.exit(0), 4500);
  timer.unref();
  if (process.listenerCount('SIGTERM')) process.emit('SIGTERM');
  else process.exit(0);
}
process.on('message', messaggio => {
  if (messaggio?.tipo === 'chiudi') chiudi();
  if (messaggio?.tipo === 'misura' && process.connected) process.send({ tipo: 'misura', pid: process.pid, versions: process.versions, memoria: process.memoryUsage() }, () => {});
  // Giudice v1790: il segno di TALOS smette di vedersi (protezione rifiutata). L'aiutante del computer use lo rilegge al prossimo avvio (aiutante-mcp.mjs).
  if (messaggio?.tipo === 'segno') { if (messaggio.acceso === true) process.env.TALOS_SEGNO_ACCESO = '1'; else delete process.env.TALOS_SEGNO_ACCESO; }
  // Sopra-talos (giudice v3146 b): le finestre del segno, che lasciano passare i clic; il computer use le rilegge a ogni clic (attrezzo.mjs).
  if (messaggio?.tipo === 'segno') { const n = messaggio.acceso === true && Array.isArray(messaggio.finestre) ? messaggio.finestre.filter(x => Number.isSafeInteger(x) && x > 0).slice(0, 16) : []; if (n.length) process.env.TALOS_SEGNO_FINESTRE = n.join(','); else delete process.env.TALOS_SEGNO_FINESTRE; }
});
process.once('disconnect', chiudi);
// Non propagare la modalità speciale alle shell aperte dal Terminale.
delete process.env.ELECTRON_RUN_AS_NODE;
