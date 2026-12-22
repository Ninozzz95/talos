import { randomUUID } from 'node:crypto';

export function richiediHud(azione, dati, proc = process, limite = azione === 'prepara' ? 4500 : 800) {
  const id = randomUUID();
  const no = { ok: false };
  if (!proc.connected || !proc.send) return Promise.resolve(no);
  return new Promise(resolve => {
    const fine = r => {
      clearTimeout(timer);
      proc.off('message', ricevi);
      proc.off('disconnect', perso);
      resolve(r);
    };
    const perso = () => fine(no);
    const ricevi = msg => {
      if (msg?.tipo === 'cu-hud-esito' && msg.version === 1 && msg.id === id) fine(msg.ok === true ? msg : no);
    };
    const timer = setTimeout(perso, limite);
    proc.on('message', ricevi);
    proc.once('disconnect', perso);
    try { proc.send({ tipo: 'cu-hud', version: 1, id, azione, dati }, err => { if (err) perso(); }); }
    catch { perso(); }
  });
}

// Una risposta proveniente dal processo padre, correlata alla singola verifica.
export async function verificaBarra(proc = process, limite = 1500) {
  if (!proc.connected || !proc.send) return false;
  const id = randomUUID();
  return new Promise(resolve => {
    const fine = ok => {
      clearTimeout(timer);
      proc.off('message', ricevi);
      resolve(ok);
    };
    const ricevi = msg => {
      if (msg?.tipo === 'cu-esito-barra' && msg.id === id) fine(msg.ok === true);
    };
    const timer = setTimeout(() => fine(false), limite);
    proc.on('message', ricevi);
    try { proc.send({ tipo: 'cu-prova-barra', id }, e => { if (e) fine(false); }); }
    catch { fine(false); }
  });
}
