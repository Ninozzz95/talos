import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
// `benchmarks/` non esce nel repo pubblico: qui i conti; lo script intero lo prova `misure-gratis.test.mjs`, accanto al banco.
import { statistiche, leggiArgomenti, rapportoDelTurno } from './aiuto/misure-gratis-conti.mjs';

test('statistiche: p50/p95/max/n giusti su dati fissi (rango più vicino)', () => {
  assert.deepEqual(statistiche([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]), { p50: 5, p95: 10, max: 10, min: 1, n: 10 });
  const venti = Array.from({ length: 20 }, (_, i) => (i + 1) * 1.04);
  assert.deepEqual(statistiche(venti), { p50: 10.4, p95: 19.8, max: 20.8, min: 1, n: 20 });
  assert.deepEqual(statistiche([3, Number.NaN, 1, 2]), { p50: 2, p95: 3, max: 3, min: 1, n: 3 });
  assert.deepEqual(statistiche([]), { p50: null, p95: null, max: null, min: null, n: 0 });
});

test('rapportoDelTurno: preparazione del giro e scarto del riscaldamento sotto la soglia', () => {
  const eventi = [];
  for (let g = 0; g < 10; g++) {
    const base = 1000 + g * 100;
    eventi.push({ t: base, sessione: 's', giro: g, tappa: 'giro-inizio' }, { t: base + g + 1, sessione: 's', giro: g, tappa: 'infer-inviato' });
  }
  eventi.push({ t: 10, sessione: 'w', giro: 0, tappa: 'giro-inizio' }, { t: 900, sessione: 'w', giro: 0, tappa: 'infer-inviato' });
  const r = rapportoDelTurno(eventi, 1000);
  assert.deepEqual(r.preparazioneDelGiro, { p50: 5, p95: 10, max: 10, min: 1, n: 10 });
  assert.equal(r.tappe['giro-inizio'], 10);
});

test('argomenti: senza --out e con meno di 10 ripetizioni c\'è un errore chiaro', () => {
  assert.throws(() => leggiArgomenti([]), /manca --out/);
  assert.throws(() => leggiArgomenti(['--out', 'x', '--ripetizioni', '5']), /almeno 10/);
  assert.equal(leggiArgomenti(['--out', 'x']).ripetizioni, 10);
});

test('misura D: il server MCP finto risponde a initialize e a tools/list con 3 attrezzi, e scrive il suo PID', async () => {
  const { scriviMcpFinto, ATTREZZI_FINTI } = await import('./aiuto/mcp-finto.mjs');
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { spawn } = await import('node:child_process');
  const cartella = mkdtempSync(join(tmpdir(), 'mcp-finto-'));
  const filePid = join(cartella, 'pid.txt');
  const figlio = spawn(process.execPath, [scriviMcpFinto(cartella), filePid], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  try {
    const risposte = [];
    let resto = '';
    const attendi = (n) => new Promise((ok, ko) => {
      const timer = setTimeout(() => ko(new Error('nessuna risposta dal server finto')), 10_000);
      const guarda = () => { if (risposte.length >= n) { clearTimeout(timer); ok(); } };
      figlio.stdout.on('data', (d) => { resto += d; const righe = resto.split('\n'); resto = righe.pop(); for (const r of righe) if (r.trim()) risposte.push(JSON.parse(r)); guarda(); });
    });
    const arrivate = attendi(2);
    figlio.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prova', version: '0' } } }) + '\n');
    figlio.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    figlio.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
    await arrivate;
    assert.equal(risposte[0].id, 1);
    assert.equal(risposte[0].result.protocolVersion, '2025-06-18');
    assert.equal(risposte[0].result.serverInfo.name, 'mcp-finto');
    assert.deepEqual(risposte[1].result.tools.map((t) => t.name), [...ATTREZZI_FINTI]);
    assert.equal(readFileSync(filePid, 'utf8').trim(), String(figlio.pid));
  } finally {
    figlio.stdin.end();
    await new Promise((ok) => { if (figlio.exitCode !== null) ok(); else figlio.once('exit', ok); });
    rmSync(cartella, { recursive: true, force: true });
  }
});
