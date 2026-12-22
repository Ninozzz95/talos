import { lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// Un solo desktop. La creazione esclusiva precede l'input anche in caso di crash.
// Il marcatore non contiene testo, identificativi della persona o dati di pagamento.
export function creaRegistroConsegna(file) {
  let mio = null;
  const pendente = () => {
    if (!file) return mio !== null;
    try { lstatSync(file); return true; } catch (e) { return e.code !== 'ENOENT'; }
  };
  const prenota = () => {
    if (mio) return false;
    const valore = JSON.stringify({ versione: 1, id: randomUUID(), quando: Date.now() });
    try {
      if (file) writeFileSync(file, valore, { flag: 'wx', mode: 0o600, flush: true });
      mio = valore;
      return true;
    } catch { return false; }
  };
  const libera = () => {
    if (!mio) return false;
    try {
      if (file) {
        const st = lstatSync(file);
        if (!st.isFile() || st.size !== mio.length || readFileSync(file, 'utf8') !== mio) return false;
        unlinkSync(file);
      }
      mio = null;
      return true;
    } catch { return false; }
  };
  // Solo una conferma umana distinta può chiudere una consegna rimasta senza esito.
  const riconcilia = async (chiedi) => {
    try {
      if (file) {
        const st = lstatSync(file);
        if (!st.isFile() || st.size > 256) return false;
        const valore = readFileSync(file, 'utf8');
        const record = JSON.parse(valore);
        if (record.versione !== 1 || typeof record.id !== 'string') return false;
        mio = valore;
      }
      return await chiedi() === true && libera();
    } catch { return false; }
  };
  return { pendente, prenota, libera, riconcilia };
}
