/*
 * Il servizio locale FINTO che `main.mjs` avvia (`TALOS_DESKTOP_HARNESS_DIR` punta qui): ascolta solo su 127.0.0.1, alla porta che gli dà
 * il guscio, scrive la stretta di mano e risponde a `/api/v1/health`. Nessun modello, nessun portachiavi, nessuna chiave.
 * Se ne va quando il guscio se ne va (`child-bootstrap.mjs`, «disconnect») e comunque dopo 60 secondi.
 * EV-1 (Evolution spenta, 16/12/2026): scrive accanto a `PROVA_USCITA` come è nato, cioè i suoi `execArgv` e i NOMI (mai i valori)
 * dei segreti arrivati sullo stdin, e se `TALOS_FINESTRA_PC` gli è arrivato nell'ambiente.
 */
import http from 'node:http';
import { writeFileSync } from 'node:fs';

/* AVVIO FULMINE (20/12/2026): un servizio che non parte, o che parte tardi, così qualcosa può succedere prima che risponda */
if (process.env.PROVA_SERVIZIO === 'morto') process.exit(3);
if (process.env.PROVA_SERVIZIO === 'lento') await new Promise((fatto) => setTimeout(fatto, 1200));
/* 20/12/2026 (lane U): the port opens first and the application later: `a-tappe` gets there, `muore-dopo` falls with the port open */
const tappe = ['a-tappe', 'muore-dopo'].includes(process.env.PROVA_SERVIZIO); let pronta = !tappe;
const porta = Number(process.env.TALOS_HARNESS_UI_PORT);
const stretta = process.env.TALOS_HARNESS_UI_REPORT_FILE;
const uscita = process.env.PROVA_USCITA;
let stdin = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { stdin += d; });
process.stdin.on('end', () => {
  if (!uscita) return;
  const nomiDeiSegreti = stdin.split('\n').filter(Boolean).map((riga) => riga.split('=')[0]);
  writeFileSync(uscita + '.figlio.json', JSON.stringify({ execArgv: process.execArgv, nomiDeiSegreti,
    finestraPCNellAmbiente: Object.hasOwn(process.env, 'TALOS_FINESTRA_PC') }));
});
const server = http.createServer((req, res) => {
  if (req.url === '/api/v1/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(tappe ? JSON.stringify({ ok: true, data: { status: pronta ? 'ok' : 'starting' } }) : '{"ok":true}'); return; }
  res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"ok":false}');
});
const stringi = () => writeFileSync(stretta, JSON.stringify({ host: '127.0.0.1', port: porta }));
server.listen(porta, '127.0.0.1', () => {
  if (!tappe) return stringi();
  setTimeout(() => { if (process.env.PROVA_SERVIZIO === 'muore-dopo') process.exit(3); pronta = true; stringi(); }, process.env.PROVA_SERVIZIO === 'muore-dopo' ? 400 : 1500);
});
process.once('SIGTERM', () => { server.close(); process.exit(0); });
setTimeout(() => process.exit(0), 60000);
