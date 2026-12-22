import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { connect } from 'node:tls';
import { decodifica, incornicia, sequenza } from './protocollo.mjs';

export function configurazione() {
  const file = join(process.env.LOCALAPPDATA, 'TALOS', 'Chrome', 'config.json');
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function opzioniTls({ id, key, instance }, server) {
  if (!/^[a-p]{32}$/.test(id) || !/^[a-f0-9]{64}$/.test(key) || !/^[a-f0-9]{32}$/.test(instance)) throw Error('configuration');
  const psk = Buffer.from(key, 'hex');
  // La suite ammette esclusivamente PSK. Nessun certificato o negoziazione anonima.
  return {
    path: '\\\\.\\pipe\\talos-chrome-' + instance,
    minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', ciphers: 'PSK-AES128-GCM-SHA256',
    ...(server ? { handshakeTimeout: 4000, pskCallback: (_, identity) => identity === id ? psk : null }
      : { rejectUnauthorized: false, pskCallback: () => ({ identity: id, psk }) }),
  };
}

// Mai log su stdout. Un errore da qualunque capo chiude entrambi, senza riconnessione.
export function avviaHost({ config, origin, input = process.stdin, output = process.stdout }) {
  let socket, closed = false;
  function close() {
    if (closed) return;
    closed = true;
    input.destroy();
    socket?.destroy();
    output.end();
  }
  function inoltra(from, to, lato) {
    const validate = sequenza(lato);
    const reader = decodifica(msg => {
      if (!to.write(incornicia(validate(msg)))) {
        from.pause();
        to.once('drain', () => { if (!closed) from.resume(); });
      }
    });
    from.on('data', chunk => { try { reader.push(chunk); } catch { close(); } });
    from.once('end', close);
    from.once('close', close);
    from.once('error', close);
  }
  try {
    if (origin !== 'chrome-extension://' + config.id + '/') return close();
    output.once('error', close);
    socket = connect(opzioniTls(config, false));
    socket.setTimeout(5000, close);
    socket.once('secureConnect', () => socket.setTimeout(0));
    inoltra(socket, output, 'desktop');
    inoltra(input, socket, 'panel');
  } catch { close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { avviaHost({ config: configurazione(), origin: process.argv[2] }); }
  catch { process.exitCode = 1; }
}
