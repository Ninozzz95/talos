/*
 * ⛔⛔ TALOS Cyber, fase B1 (owner 15/12/2026, giudice/ricerche/PIANO-CYBER-B-KALI.md «B1» e
 *   DECISIONE-OWNER-2026-12-15-TALOS-CYBER.md) — il gestore della distro WSL «TALOS-Kali».
 *
 * Una distro PROPRIA di TALOS, separata da quelle dell'utente e da Orca, installata solo quando l'utente accende le funzioni cyber.
 *   · Immagine: la `.wsl` ufficiale di Kali 2026.3 amd64, con l'impronta FISSATA in questa versione di TALOS (lo stampo è
 *     `casa-linux-binari.mjs`, BINARI_CASA_LINUX + verificaArchivio), scaricata solo in HTTPS. Accanto all'immagine Kali pubblica
 *     soltanto `SHA256SUMS`, senza `.gpg` (misurato dal piano): la riga di SHA256SUMS deve tornare col valore fissato, E la copia
 *     scaricata deve tornare col valore fissato. Se una delle due non torna, niente `--import`.
 *     Letto il 15/12/2026 da https://kali.download/wsl-images/kali-2026.3/SHA256SUMS (Content-Length 251988805).
 *   · Nome: ESATTAMENTE «TALOS-Kali», confronto per uguaglianza (mai startsWith/includes/minuscole). ⛔ WSL invece confronta i nomi
 *     SENZA maiuscole: `wsl --unregister TALOS-Kali` toglierebbe una «talos-kali» dell'utente. Perciò ogni comando che cambia
 *     qualcosa parte solo se nell'elenco c'è la riga col nome identico, e un nome uguale a meno delle maiuscole è un CONFLITTO:
 *     non si installa e non si disinstalla niente.
 *   · /etc/wsl.conf: automount, interop e appendWindowsPath spenti; utente predefinito `talos`, non root. Root solo per la persona
 *     con la carta, mai per il modello (`utenteConsoleKali`).
 *   · Mai `--set-default`: l'unico punto da cui passa wsl.exe (`argomentiWslAmmessi`) lo rifiuta. Se TALOS-Kali è l'unica distro,
 *     `--import` la renderebbe predefinita: per questo `distroWslPredefinita` dell'harness passa da `distroPredefinitaDaElenco`.
 * ⛔ Giro 2 (verifica avversaria VERIFICA-A1-B1.md, B1-a/b/c, 15/12/2026):
 *   · B1-a: `argomentiWslAmmessi` è un elenco CHIUSO delle sole forme che questo file usa; ogni altra opzione (anche
 *     `--distribution=Ubuntu`, `--name`, `-uroot`, `-dUbuntu`) è rifiutata, invece di un elenco di quelle vietate.
 *   · B1-b: una TALOS-Kali che TALOS non ha creato non si adotta e non si disinstalla. All'installazione TALOS scrive una MARCA di
 *     proprietà (un valore casuale) in `%LOCALAPPDATA%\TALOS\kali\talos-kali.owner` e in `/etc/talos-kali.owner` dentro la distro;
 *     prima di adottare o togliere si confrontano. Senza la marca locale TALOS non entra nemmeno nella distro: conflitto, si chiede
 *     alla persona.
 *   · B1-c: niente redirect (`redirect: 'error'`, e una risposta `redirected` o con un altro `url` è rifiutata), solo host
 *     dell'elenco chiuso; la cartella d'installazione non è una giunzione/collegamento né sta sotto uno.
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const NOME_DISTRO_KALI = 'TALOS-Kali';
export const UTENTE_KALI = 'talos';

export const IMMAGINE_KALI = Object.freeze({
  versione: '2026.3',
  archivio: 'kali-linux-2026.3-wsl-rootfs-amd64.wsl',
  url: 'https://kali.download/wsl-images/kali-2026.3/kali-linux-2026.3-wsl-rootfs-amd64.wsl',
  urlSomme: 'https://kali.download/wsl-images/kali-2026.3/SHA256SUMS',
  sha256: '894b95fd3de5589388479cce8d7a609380b994b873c25e5687e418295ca4f098',
});

/** B1-c: gli unici host da cui si scarica (SHA256SUMS e immagine); nessun redirect seguito. Misurato il 15/12/2026: 200 diretto, nessun Location. */
export const HOST_IMMAGINE_AMMESSI = Object.freeze(['kali.download']);
/** B1-b: la marca di proprietà, nella cartella di TALOS e dentro la distro: stesso valore, scritto da TALOS all'installazione. */
export const FILE_MARCA_LOCALE = 'talos-kali.owner';
export const FILE_MARCA_DISTRO = '/etc/talos-kali.owner';

export const WSL_CONF_KALI = [
  '[automount]', 'enabled = false', 'mountFsTab = false', '',
  '[interop]', 'enabled = false', 'appendWindowsPath = false', '',
  '[user]', `default = ${UTENTE_KALI}`, '',
].join('\n');

/** Il nome è il nostro? Uguaglianza esatta, maiuscole comprese: «talos-kali» o «TALOS-Kali2» sono dell'utente. */
export function eNomeKali(nome) {
  return nome === NOME_DISTRO_KALI;
}

/** `wsl -l -v` (UTF-16LE o UTF-8) → `[{ nome, predefinita, stato, versione }]`. */
export function leggiElencoWsl(testo) {
  const righe = String(testo ?? '').replace(/[\uFEFF\0]/g, '').split(/\r?\n/);
  const distro = [];
  for (const riga of righe) {
    const predefinita = riga.trim().startsWith('*');
    const campi = riga.replace('*', ' ').trim().split(/\s+/).filter(Boolean);
    if (campi.length < 1 || (campi[0] === 'NAME' && !predefinita)) continue;
    distro.push({ nome: campi[0], predefinita, stato: campi[1] ?? null, versione: campi[2] ?? null });
  }
  return distro;
}

/** La predefinita (la riga con «*»), ma MAI TALOS-Kali: per l'harness, in quel caso non c'è una distro dell'utente da usare. */
export function distroPredefinitaDaElenco(testo) {
  const predefinita = leggiElencoWsl(testo).find((d) => d.predefinita);
  if (!predefinita || eNomeKali(predefinita.nome)) return null;
  return predefinita.nome;
}

/** La riga di SHA256SUMS per QUEL file, per nome esatto (anche nella forma binaria «*nome»). `null` se manca. */
export function sommaDaSHA256SUMS(testo, archivio) {
  for (const riga of String(testo ?? '').split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(\S+)\s*$/.exec(riga.trim());
    if (m && m[2] === archivio) return m[1].toLowerCase();
  }
  return null;
}

/** Con che utente si apre la console: root SOLO per la persona che ha la carta di root, mai per il modello. */
export function utenteConsoleKali({ chiamante, cartaRoot } = {}) {
  return chiamante === 'persona' && cartaRoot === true ? 'root' : UTENTE_KALI;
}

export function argomentiConsoleKali(opzioni = {}) {
  return ['-d', NOME_DISTRO_KALI, '-u', utenteConsoleKali(opzioni), '--cd', '~'];
}

const UTENTI_CONSOLE = new Set([UTENTE_KALI, 'root']);
const percorsoAssoluto = (p) => typeof p === 'string' && /^[A-Za-z]:\\[^"\0]*$/.test(p);

/** `-d TALOS-Kali` [`-u talos|root`] [`--cd ~`] [`--exec <programma Linux> …`]: ogni coppia una volta, nient'altro. */
function codaDellaConsoleAmmessa(resto) {
  let utente = false; let cd = false;
  for (let i = 0; i < resto.length; i += 2) {
    const opzione = resto[i]; const valore = resto[i + 1];
    if (opzione === '--exec') return i + 1 < resto.length; // da qui in poi sono argomenti del programma Linux
    if (opzione === '-u' && !utente && UTENTI_CONSOLE.has(valore)) { utente = true; continue; }
    if (opzione === '--cd' && !cd && valore === '~') { cd = true; continue; }
    return false;
  }
  return true;
}

/**
 * Il collo di bottiglia, B1-a: un elenco CHIUSO delle forme che TALOS dà a wsl.exe. Il nome è sempre il secondo argomento ed è
 * esattamente TALOS-Kali; nessuna «--x=valore», nessun `--distribution`/`--name`/`--user`, mai --set-default né comandi globali.
 */
export function argomentiWslAmmessi(argomenti) {
  if (!Array.isArray(argomenti) || argomenti.length === 0 || !argomenti.every((a) => typeof a === 'string')) return false;
  const [comando, nome, ...resto] = argomenti;
  if (comando === '-l') return argomenti.length === 2 && nome === '-v';
  if (!eNomeKali(nome)) return false;
  switch (comando) {
    case '--terminate': case '--unregister': return resto.length === 0;
    case '--import': return resto.length === 4 && percorsoAssoluto(resto[0]) && percorsoAssoluto(resto[1]) && resto[2] === '--version' && resto[3] === '2';
    case '-d': return codaDellaConsoleAmmessa(resto);
    default: return false;
  }
}

/**
 * B1-c: il percorso o uno dei suoi antenati è una giunzione o un collegamento? (lstat: su Windows una giunzione è un symlink)
 * Giro 3 (MB4): un errore di lstat diverso da ENOENT (accesso negato, I/O, ciclo) vale come collegamento: chi non vede si ferma.
 */
export async function collegamentoSulPercorso(percorso, lstatFn = lstat) {
  let p = resolve(percorso);
  for (;;) {
    try { if ((await lstatFn(p)).isSymbolicLink()) return true; } catch (e) { if (e?.code !== 'ENOENT') return true; }
    const su = dirname(p);
    if (su === p) return false;
    p = su;
  }
}

/** B1-c: solo HTTPS (controllo a parte) e solo un host dell'elenco chiuso, senza porta né credenziali. */
const hostAmmesso = (url) => {
  try { const u = new URL(url); return HOST_IMMAGINE_AMMESSI.includes(u.hostname) && u.port === '' && !u.username && !u.password; } catch { return false; }
};
async function scaricaSenzaRedirect(fetchFn, url, timeout) {
  const risposta = await fetchFn(url, { redirect: 'error', signal: AbortSignal.timeout(timeout) });
  if (risposta.redirected || (risposta.url && risposta.url !== url) || (risposta.status >= 300 && risposta.status < 400)) {
    throw new Error(`Refused: ${url} answered with a redirect; TALOS downloads the Kali image only straight from ${HOST_IMMAGINE_AMMESSI.join(', ')}.`);
  }
  return risposta;
}

const decodifica = (buffer) => (buffer.includes(0) ? buffer.toString('utf16le') : buffer.toString('utf8'));

/**
 * Il gestore. `spawnFn`, `fetchFn`, `env` e `piattaforma` si iniettano (le prove non lanciano mai wsl.exe vero).
 * La cartella è `%LOCALAPPDATA%\TALOS\kali`: lì vanno il disco della distro e, per il tempo dell'import, l'archivio.
 */
export function creaCasaKali({ spawnFn = spawn, fetchFn = globalThis.fetch, env = process.env, immagine = IMMAGINE_KALI, piattaforma = process.platform, attesaElencoMs = 30000, lstatFn = lstat } = {}) {
  const radiceSistema = env.SystemRoot || 'C:\\Windows';
  const wslExe = join(radiceSistema, 'System32', 'wsl.exe');
  const cartella = env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'TALOS', 'kali') : null;
  /* SPAWN-AMBIENTE-01: wsl.exe non ha bisogno di niente del server; WSL_UTF8 per un'uscita leggibile. */
  const ambiente = { SystemRoot: radiceSistema, ...(env.LOCALAPPDATA ? { LOCALAPPDATA: env.LOCALAPPDATA } : {}), ...(env.USERPROFILE ? { USERPROFILE: env.USERPROFILE } : {}), WSL_UTF8: '1' };

  function eseguiWsl(argomenti, { stdin = null, attesaMs = 0 } = {}) {
    if (!argomentiWslAmmessi(argomenti)) return Promise.reject(new Error(`Refused: wsl.exe ${argomenti.join(' ')} — TALOS only touches the distro named exactly ${NOME_DISTRO_KALI}.`));
    return new Promise((ok, no) => {
      const figlio = spawnFn(wslExe, argomenti, { env: ambiente, windowsHide: true, shell: false, stdio: [stdin === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
      const uscita = []; const errori = [];
      figlio.stdout?.on('data', (d) => uscita.push(Buffer.from(d)));
      figlio.stderr?.on('data', (d) => errori.push(Buffer.from(d)));
      figlio.once('error', (e) => no(new Error(`wsl.exe did not start: ${e.message}`)));
      figlio.once('close', (codice) => ok({ codice, stdout: decodifica(Buffer.concat(uscita)), stderr: decodifica(Buffer.concat(errori)) }));
      if (stdin !== null) figlio.stdin?.end(stdin);
      /* giro 3, B1R2-5: un WSL che non risponde non resta appeso per sempre; chi chiama lo tratta come un errore */
      if (attesaMs > 0) {
        const timer = setTimeout(() => { try { figlio.kill?.(); } catch { /* già chiuso */ } no(new Error(`wsl.exe ${argomenti.join(' ')} did not answer within ${attesaMs} ms`)); }, attesaMs);
        timer.unref?.();
        figlio.once('close', () => clearTimeout(timer));
      }
    });
  }

  async function stato() {
    if (piattaforma !== 'win32') return { wsl: false, installata: false };
    let elenco;
    try { elenco = await eseguiWsl(['-l', '-v'], { attesaMs: attesaElencoMs }); } catch { return { wsl: false, installata: false, nonRisponde: true }; }
    if (elenco.codice !== 0) return { wsl: false, installata: false, nonRisponde: true };
    const distro = leggiElencoWsl(elenco.stdout);
    const nostra = distro.find((d) => eNomeKali(d.nome)) ?? null;
    const conflitto = nostra ? null : (distro.find((d) => d.nome.toLowerCase() === NOME_DISTRO_KALI.toLowerCase())?.nome ?? null);
    return { wsl: true, installata: Boolean(nostra), stato: nostra?.stato ?? null, versione: nostra?.versione ?? null, predefinita: Boolean(nostra?.predefinita), conflitto, cartella };
  }

  async function scaricaVerificata(file) {
    if (!/^https:\/\//.test(immagine.url) || !/^https:\/\//.test(immagine.urlSomme)) throw new Error('Kali image: HTTPS only.');
    if (!hostAmmesso(immagine.url) || !hostAmmesso(immagine.urlSomme)) throw new Error(`Kali image: only from ${HOST_IMMAGINE_AMMESSI.join(', ')}.`);
    const risposteSomme = await scaricaSenzaRedirect(fetchFn, immagine.urlSomme, 60_000);
    if (!risposteSomme.ok) throw new Error(`SHA256SUMS: HTTP ${risposteSomme.status}`);
    const pubblicata = sommaDaSHA256SUMS(await risposteSomme.text(), immagine.archivio);
    if (pubblicata !== immagine.sha256) throw new Error(`SHA256SUMS does not list the digest pinned in this TALOS version for ${immagine.archivio}: nothing is installed.`);
    const parziale = `${file}.partial`;
    try {
      const risposta = await scaricaSenzaRedirect(fetchFn, immagine.url, 1_800_000);
      if (!risposta.ok || !risposta.body) throw new Error(`HTTP ${risposta.status}`);
      const hash = createHash('sha256');
      const corpo = Readable.fromWeb(risposta.body);
      corpo.on('data', (pezzo) => hash.update(pezzo));
      await pipeline(corpo, createWriteStream(parziale, { flags: 'w' }));
      if (hash.digest('hex') !== immagine.sha256) throw new Error(`Digest mismatch for ${immagine.archivio}: the copy is corrupt or is not the published one; nothing is installed.`);
      await rename(parziale, file);
    } finally { await rm(parziale, { force: true }); }
  }

  /** B1-b: la marca nella cartella di TALOS (mai sotto una giunzione), o `null`. */
  async function marcaLocale() {
    if (!cartella || await collegamentoSulPercorso(cartella, lstatFn)) return null;
    try {
      const marca = JSON.parse(await readFile(join(cartella, FILE_MARCA_LOCALE), 'utf8'));
      return marca?.nome === NOME_DISTRO_KALI && /^[0-9a-f]{32}$/.test(marca.token ?? '') ? marca.token : null;
    } catch { return null; }
  }

  /** B1-b: TALOS-Kali è nostra solo se la marca locale c'è E la distro porta lo stesso valore. Senza la locale non si entra nella distro. */
  async function eDiTalos() {
    const token = await marcaLocale();
    if (!token) return false;
    let dentro;
    try { dentro = await eseguiWsl(['-d', NOME_DISTRO_KALI, '-u', UTENTE_KALI, '--exec', '/bin/cat', FILE_MARCA_DISTRO]); } catch { return false; }
    if (dentro.codice !== 0 || dentro.stdout.trim() !== token) return false;
    return true;
  }

  const nonDiTalos = () => Object.assign(new Error(`A distro named ${NOME_DISTRO_KALI} already exists but TALOS did not create it (no matching ownership mark): TALOS will not adopt or remove it. Ask the person: it may hold their data.`), { code: 'KALI_NON_DI_TALOS', chiediAllaPersona: true });
  const suGiunzione = () => new Error(`Refused: ${cartella} is, or is under, a junction or link; TALOS installs ${NOME_DISTRO_KALI} only in a real folder.`);

  /* Giro 4 della Console Kali (verifica avversaria R3, 16/12/2026): «Ferma tutto». `ferma()` spegne SOLO TALOS-Kali (`wsl --terminate`,
     il nome esatto: argomentiWslAmmessi): muoiono tutti i suoi processi, i comandi del modello e le shell della console, e con la
     distro spenta la sua rete e chiusa. Un'installazione in corso si ferma al passo dopo (prima del download, dell'import, della
     configurazione); un download gia partito finisce e il file si cancella. Ripartire = un comando o «Installa» di nuovo. */
  let fermate = 0;
  async function ferma() {
    fermate += 1;
    if (piattaforma !== 'win32') return { spenta: false, motivo: 'non-windows' };
    try {
      const r = await eseguiWsl(['--terminate', NOME_DISTRO_KALI], { attesaMs: attesaElencoMs });
      return { spenta: r.codice === 0 };
    } catch { return { spenta: false, motivo: 'wsl-non-risponde' }; }
  }

  /** Solo quando l'utente ha acceso le funzioni cyber (`funzioniCyberAccese: true`, nient'altro). */
  async function installa({ funzioniCyberAccese = false } = {}) {
    if (funzioniCyberAccese !== true) throw new Error('TALOS-Kali is installed only when the user turns on the cyber features.');
    const mia = fermate;
    const controllaFermata = () => { if (fermate !== mia) throw Object.assign(new Error('Stopped by «Stop everything»: TALOS-Kali was not installed.'), { code: 'KALI_FERMATA' }); };
    if (piattaforma !== 'win32') throw new Error('TALOS-Kali needs WSL 2 on Windows.');
    if (!cartella) throw new Error('LOCALAPPDATA is not set.');
    if (await collegamentoSulPercorso(cartella, lstatFn)) throw suGiunzione();
    const prima = await stato();
    controllaFermata();
    if (!prima.wsl) throw new Error('WSL is not available.');
    if (prima.conflitto) throw new Error(`A distro named «${prima.conflitto}» already exists: WSL names ignore case, so TALOS will not install ${NOME_DISTRO_KALI} next to it.`);
    if (prima.installata) {
      if (await eDiTalos()) return { installata: true, giaPresente: true };
      throw nonDiTalos();
    }
    await mkdir(cartella, { recursive: true });
    if (await collegamentoSulPercorso(cartella, lstatFn)) throw suGiunzione();
    const file = join(cartella, immagine.archivio);
    const token = randomBytes(16).toString('hex');
    try {
      await scaricaVerificata(file);
      controllaFermata();
      const importa = await eseguiWsl(['--import', NOME_DISTRO_KALI, cartella, file, '--version', '2']);
      if (importa.codice !== 0) throw new Error(`wsl --import failed (${importa.codice}): ${importa.stderr.trim() || importa.stdout.trim()}`);
    } finally { await rm(file, { force: true }); }
    const script = [
      'set -e',
      `id -u ${UTENTE_KALI} >/dev/null 2>&1 || useradd -m -s /bin/bash ${UTENTE_KALI}`,
      "cat > /etc/wsl.conf <<'TALOS_WSL_CONF'",
      WSL_CONF_KALI.trimEnd(),
      'TALOS_WSL_CONF',
      `printf '%s\\n' '${token}' > ${FILE_MARCA_DISTRO}`,
      `chmod 644 ${FILE_MARCA_DISTRO}`,
      '',
    ].join('\n');
    if (fermate !== mia) { await eseguiWsl(['--unregister', NOME_DISTRO_KALI]).catch(() => null); controllaFermata(); }
    const configura = await eseguiWsl(['-d', NOME_DISTRO_KALI, '-u', 'root', '--exec', '/bin/sh'], { stdin: script });
    if (configura.codice !== 0) {
      /* l'abbiamo appena importata noi, in questa chiamata: senza marca non resta una TALOS-Kali che poi nessuno può togliere */
      await eseguiWsl(['--unregister', NOME_DISTRO_KALI]).catch(() => null);
      throw new Error(`TALOS-Kali setup failed (${configura.codice}): ${configura.stderr.trim()}`);
    }
    await writeFile(join(cartella, FILE_MARCA_LOCALE), `${JSON.stringify({ nome: NOME_DISTRO_KALI, token, creata: new Date().toISOString() })}\n`, 'utf8');
    /* wsl.conf vale dal prossimo avvio: si spegne SOLO la nostra distro. */
    await eseguiWsl(['--terminate', NOME_DISTRO_KALI]);
    return { installata: true, giaPresente: false };
  }

  /** Toglie TALOS-Kali e la sua cartella. Nessun altro nome: un argomento diverso dal nostro è un errore, prima di wsl.exe. */
  async function disinstalla(nome = NOME_DISTRO_KALI) {
    if (!eNomeKali(nome)) throw new Error(`Refused: TALOS uninstalls only ${NOME_DISTRO_KALI}, never «${nome}».`);
    const prima = await stato();
    /* giro 3, B1R2-5: senza una risposta di WSL non si sa se la distro è ancora registrata; il suo disco sta in questa cartella: fermarsi */
    if (!prima.wsl) throw Object.assign(new Error(`WSL did not answer (wsl -l -v failed or timed out), so TALOS cannot tell whether ${NOME_DISTRO_KALI} is still registered: nothing was removed. Try again when WSL responds.`), { code: 'KALI_WSL_NON_RISPONDE' });
    const giunzione = cartella ? await collegamentoSulPercorso(cartella, lstatFn) : false;
    let tolta = false;
    if (prima.installata) {
      /* B1-b: senza la marca di TALOS non si toglie niente, nemmeno la cartella: si chiede alla persona */
      if (!(await eDiTalos())) return { tolta: false, conflitto: NOME_DISTRO_KALI, nonDiTalos: true, chiediAllaPersona: true };
      await eseguiWsl(['--terminate', NOME_DISTRO_KALI]);
      const via = await eseguiWsl(['--unregister', NOME_DISTRO_KALI]);
      if (via.codice !== 0) throw new Error(`wsl --unregister failed (${via.codice}): ${via.stderr.trim()}`);
      tolta = true;
    }
    /* giro 3: mai rm senza marca. Distro tolta ⇒ la marca è già stata verificata dentro e fuori; distro assente ⇒ serve la marca locale valida */
    const marcaVista = tolta || (cartella && !giunzione ? Boolean(await marcaLocale()) : false);
    const cartellaLasciata = Boolean(cartella) && existsSync(cartella) && !prima.conflitto && !giunzione && !marcaVista;
    if (cartella && !prima.conflitto && !giunzione && marcaVista) await rm(cartella, { recursive: true, force: true });
    return { tolta, conflitto: prima.conflitto ?? null, ...(giunzione ? { giunzione: true } : {}), ...(cartellaLasciata ? { cartellaLasciata: true } : {}) };
  }

  return { stato, installa, disinstalla, ferma, cartella };
}
