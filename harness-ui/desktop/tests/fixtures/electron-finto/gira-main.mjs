/*
 * `main.mjs` VERO fatto girare sotto Node con l'`electron` finto (`registra.mjs`) e il servizio finto (`servizio/`), profilo tutto nella
 * cartella della prova. Prima stava dentro `main-collegamenti.test.mjs`; ora lo usa anche `tests/evoluzione-spenta-byte-dal-vivo.test.mjs`
 * (EV-1, Evolution spenta: niente ascolto delle intestazioni, niente gettone sullo stdin, niente `--import` di Evolution nel figlio).
 * Rende il rapporto del guscio finto (`electron.mjs`) e quello del figlio (`servizio/server.mjs`: execArgv, NOMI dei segreti dello stdin).
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = fileURLToPath(new URL('../../../', import.meta.url));
const registra = new URL('./registra.mjs', import.meta.url);
const servizio = fileURLToPath(new URL('./servizio/', import.meta.url));
const VIETATE = new Set([4174, 4181, 4391, 4392]);

export async function portaLibera() {
  for (;;) {
    const porta = await new Promise((fatto, errore) => {
      const s = createServer();
      s.once('error', errore);
      s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => fatto(p)); });
    });
    if (!VIETATE.has(porta) && porta >= 1024) return porta;
  }
}

const leggi = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

/**
 * @param {string} prove la cartella delle prove (una sottocartella nuova a ogni giro)
 * @param {{ salvata?: number, manuale?: number }} [opzioni] MAIN-029 (porta riservata, daf8f0bb5): la porta salvata nel profilo e quella
 *   chiesta a mano con TALOS_HARNESS_UI_PORT
 */
export async function giraMain(prove, { salvata, manuale, ambiente = {} } = {}) {
  mkdirSync(prove, { recursive: true });
  const cartella = mkdtempSync(join(prove, 'main-collegamenti-'));
  const dati = join(cartella, 'dati');
  mkdirSync(dati, { recursive: true });
  /* la porta del servizio finto la sceglie la prova (mai una di quelle dell'owner) e la scrive dove la cerca `scegliPortaPersistente` */
  writeFileSync(join(dati, 'desktop-origin.json'), JSON.stringify({ version: 1, port: salvata ?? await portaLibera() }));
  const uscita = join(cartella, 'rapporto.json');
  /* come `preparaRuntime`: nessuna chiave e nessuna variabile di TALOS arriva; il profilo è tutto nella cartella della prova */
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSWORD|TALOS_|NODE_OPTIONS|ELECTRON_RUN_AS_NODE|^PROVA_/iu.test(k)));
  Object.assign(env, { APPDATA: join(cartella, 'Roaming'), LOCALAPPDATA: join(cartella, 'Local'), TALOS_DESKTOP_DATA_DIR: dati,
    TALOS_DESKTOP_HARNESS_DIR: servizio.replace(/[\\/]$/u, ''), TALOS_HARNESS_UI_KEYRING: 'memoria', PROVA_USCITA: uscita,
    /* round k (11/11): the explicit test mark the product guard reads, as every rebuilt child env of the tests (MARK-REBUILD) */
    TALOS_PROVA_ISOLATA: '1' });
  Object.assign(env, ambiente);
  if (manuale) env.TALOS_HARNESS_UI_PORT = String(manuale);
  const figlio = spawn(process.execPath, ['--import', registra.href, join(desktop, 'main.mjs')], { cwd: desktop, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let errori = '';
  figlio.stderr.on('data', (d) => { errori = (errori + String(d)).slice(-3000); });
  const tetto = setTimeout(() => { try { figlio.kill(); } catch { /* già uscito */ } }, 40000);
  await once(figlio, 'exit');
  clearTimeout(tetto);
  const rapporto = leggi(uscita);
  const servizioFinto = leggi(uscita + '.figlio.json');
  const evoluzioneCaricata = existsSync(uscita + '.evoluzione');
  const porta = JSON.parse(readFileSync(join(dati, 'desktop-origin.json'), 'utf8')).port;
  const registro = readFileSync(join(dati, 'registro.log'), 'utf8');
  if (process.env.TALOS_PROVE_TIENI !== '1') { try { rmSync(cartella, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* un file ancora aperto */ } }
  return { rapporto, servizio: servizioFinto, evoluzioneCaricata, errori, porta, registro };
}
