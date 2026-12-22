import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { runInNewContext } from 'node:vm';
import { creaSensoreInput } from '../src/computer-use/input-persona.mjs';

// Solo le espressioni booleane del figlio, valide anche in JS. Mai PowerShell,
// Add-Type o Win32. Un cambiamento di sintassi deve far fallire la prova.
export function sensoreSimulato(t, pidDelGuscio = 7001) {
  let script; let fisici = 0; let armato = false; let notificato = false;
  const f = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough(), kill() {} });
  f.stdin.on('data', (b) => {
    const riga = String(b).trim();
    if (riga === '?') { notificato = false; f.stdout.write('fisico:' + fisici + '\n'); }
    if (riga === 'E1') { armato = true; f.stdout.write('gancio-si\n'); }
    if (riga === 'E0') { armato = false; f.stdout.write('gancio-via\n'); }
  });
  const s = creaSensoreInput({ piattaforma: 'win32', pidDelGuscio, spawn(_, args) {
    script = args.at(-1);
    setImmediate(() => f.stdout.write('pronto\n'));
    return f;
  } });
  t.after(() => s.chiudi());

  function input(tipo, { flags = 0, punto = null, davanti = null } = {}) {
    const riga = script.split('\n').find((r) => r.endsWith(' Mano("' + tipo + '");'));
    const condizione = riga?.match(/^\s*if \((.+)\) Mano\(/u)?.[1];
    if (!condizione) throw new Error('Ramo Mano assente per ' + tipo);
    const l = Buffer.alloc(16);
    l.writeInt32LE(flags, tipo === 'tastiera' ? 8 : 12);
    const presa = runInNewContext(condizione, {
      n: 0, Armato: armato, l, Marshal: { ReadInt32: (b, i) => b.readInt32LE(i) },
      GetForegroundWindow: () => davanti,
      Punto: (b) => b, WindowFromPhysicalPoint: (p) => p === l ? punto : null,
      DiTalos(h) {
        if (!h) return false;
        const regola = script.match(/static bool DiTalos\([^}]*\n\s*return (.+);/u)[1];
        return runInNewContext(regola, { pid: h.pid, radice: h, GetWindowLongW: (w) => w.stile ?? 0 });
      },
    });
    if (presa) {
      fisici += 1;
      if (!notificato) { notificato = true; f.stdout.write('mano:' + tipo + '\n'); }
    }
    return presa;
  }
  return { ...s, input, script: () => script };
}
