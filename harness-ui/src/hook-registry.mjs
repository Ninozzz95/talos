/**
 * hook-registry.mjs — FASE A del piano `elegant-spinning-dongarra.md`
 * ("Harness Desktop al 100%"), owner 28/8. Ricerca fatta prima di
 * scrivere: lo stato dell'arte offre due pattern diversi — hook
 * "universali e attivi di default" su ogni tool, oppure un sistema di
 * *trust* persistito, dove un hook nuovo o modificato non gira finché non
 * è esplicitamente fidato (un flag esplicito esiste solo per bypassarlo).
 * Questo file implementa entrambi i pattern, adattati.
 *
 * ⛔⛔ Due cartelle DIVERSE, per un motivo preciso:
 * - `hooks.json` vive DENTRO il workspace del progetto (`cartella`
 *   della sessione) — un hook è dichiarato "per-progetto", come
 *   AGENTS.md o un file di config di build: chi clona il progetto
 *   vede quali hook esistono.
 * - il registro di TRUST vive FUORI, accanto a `server.mjs` (stesso
 *   pattern già in uso per `.automations/`, verificato in
 *   `automation-store.mjs`/`server.mjs`: `cartella:
 *   fileURLToPath(new URL('.automations/', import.meta.url))`) — il
 *   trust è una decisione dell'OWNER su questa macchina, mai qualcosa
 *   che un progetto clonato può auto-concedersi scrivendo un file.
 *
 * ⛔ Correzione di una nota nel piano madre: quella sezione ipotizzava
 * un trust "accanto a .sessions/" — verificato oggi che `.sessions/`
 * non esiste ancora (le sessioni vivono solo in memoria, dichiarato
 * in `automation-store.mjs`: "diverso da session-registry.mjs
 * apposta"). Il trust usa lo stesso pattern REALE di `.automations/`.
 */
import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { POSIZIONI_CONFIGURAZIONE, primaPerId } from './configurazione-progetto.mjs';
import { consensiSalvati, consensoPer, fidatoAltrove, salvaConsenso } from './fiducia-per-progetto.mjs';
import { createProcessPolicy, parseProcessCommand } from './process-policy.mjs';
import { VARIABILE_DIFESA_RICERCA } from './difesa-ricerca-programmi.mjs';
import { areaDelProgetto, hookCommandTokens, referencedScripts } from './script-del-progetto.mjs';

export class HookRegistryError extends Error {
  constructor(message, code = 'HOOK_INVALID') {
    super(message);
    this.name = 'HookRegistryError';
    this.code = code;
  }
}

const NOME_FILE_HOOKS = '.harness-ui-hooks.json';
/**
 * ⭐ 29/8 — esportata (era locale a caricaHooks) perché FASE G
 * (plugin-registry.mjs) valida gli hook dichiarati DENTRO un
 * plugin.json con la STESSA regola — un import qui, non una seconda
 * lista che potrebbe divergere in silenzio se un evento nuovo si
 * aggiunge un domani.
 */
export const EVENTI_VALIDI = new Set(['pre_tool_call', 'post_tool_call', 'session_start', 'session_end']);

/**
 * Legge `<cartella>/.harness-ui-hooks.json`. Un progetto senza hook è
 * uno stato valido — mai un errore, torna `{ hooks: [] }`. Uno schema
 * malformato invece È un errore dichiarato (`HookRegistryError`, mai
 * un hook fantasma silenziosamente ignorato): un file che l'owner ha
 * scritto a mano e sbagliato deve saperlo, non vedere l'hook
 * semplicemente non funzionare.
 */
/*
 * ⛔⛔⛔ 17/09/2026 — L'IMPRONTA DI UN HOOK COPRE ANCHE I FILE CHE IL SUO COMANDO NOMINA.
 *
 * Misurato prima di scrivere (sonda con le funzioni vere di questo file): un hook
 * `node guardia.mjs`, approvato, restava APPROVATO dopo che `guardia.mjs` era stato riscritto —
 * stessa impronta `b76e9d114849` prima e dopo — e `eseguiHook` faceva girare la versione
 * sostituita. L'impronta era lo sha256 della sola STRINGA del comando: la fiducia era legata al
 * nome del file, non al suo contenuto. `guardia.mjs` è un file qualunque del workspace, che
 * l'agente può scrivere: bastava riscriverlo per far girare codice proprio alla chiamata dopo.
 * È la stessa classe di CVE-2026-25725 (codice in sandbox che si inietta negli hook) e del worm
 * CHAINDROP dell'agosto 2026 — letti il 17/09/2026 (karanb192/claude-code-hooks, thepromptshelf.dev
 * «Claude Code Hooks: Complete Reference 2026»).
 *
 * ⇒ Nell'impronta entrano, oltre al comando, nome relativo e sha256 di OGNI argomento che cade su
 *   un file regolare dentro la cartella del progetto. Un comando che non nomina file (`echo …`,
 *   `node -e "…"`, dove il codice È la stringa) conserva l'impronta di prima, byte per byte: chi
 *   l'aveva approvato non deve riapprovarlo. Chi aveva approvato un `node file.mjs` sì, una volta.
 * ⇒ E si RICONTROLLA ALL'USO (`eseguiHook`): la sessione fotografa gli hook all'avvio, e una foto
 *   senza ricontrollo eseguirebbe per ore un file sostituito a sessione viva.
 * ⛔ Un collegamento non si segue e non si salta: si rifiuta (stessa regola dei pacchetti plugin).
 * ⛔ DOVE NON ARRIVA, detto: copre i file NOMINATI nel comando, non ciò che quei file importano a
 *   loro volta. Una guardia che fa `import './aiuto.mjs'` resta scoperta su `aiuto.mjs`.
 */
export const MAX_BYTE_FILE_HOOK = 8 * 1024 * 1024;

/*
 * ⛔⛔⛔ 17/10/2026 — UNA REGOLA SOLA CON LA CLI (owner: «Curare come gli hook, insieme alla CLI», poi «Stessa regola, una nuova
 *   fiducia»). La regola del 17/09 qui sotto contava solo i file NOMINATI nel comando: misurato dal bugfixer sui casi veri, lasciava
 *   fuori 11 forme su 22 che la CLI contava già — `node guardia` senza estensione, la cartella di uno script, gli import, i valori dei
 *   flag (`--require=./x`), `npm run x`, `python -m pkg`. Ora l'elenco dei file viene dalla regola condivisa
 *   (`script-del-progetto.mjs`, la stessa della CLI 0.6.9), e la FORMA dell'impronta resta quella di prima: un hook il cui elenco non
 *   cambia (un `node guardia.mjs` alla radice, un comando senza file) conserva la sua impronta byte per byte; chi ha un elenco nuovo
 *   riapprova UNA volta, e la carta dice perché (`statoTrustHook`, «regola-precedente»). ⛔ Mai una migrazione silenziosa: la
 *   fiducia vecchia non vale per i file che allora non si guardavano.
 * ⛔ Cambiano due cose della regola del 17/09, perché la regola è quella della CLI: un collegamento a un file si fissa per il file
 *   VERO (prima si rifiutava), e un file oltre 64 MB si fissa per dimensione e data (prima si rifiutava oltre 8 MB).
 */
export async function improntaHook({ comando, cartella }) {
  const base = createHash('sha256').update(comando).digest('hex');
  if (typeof cartella !== 'string' || cartella.length === 0) return base;
  let area;
  try { area = await areaDelProgetto(cartella); } catch { return base; } // una cartella che non c'è non ha file da eseguire
  let scripts;
  try { scripts = await referencedScripts(area, hookCommandTokens(comando)); }
  catch (errore) { throw new HookRegistryError(`the files this guard runs cannot be read (${errore?.code ?? 'error'})`, 'HOOK_FILE_UNREADABLE'); }
  if (scripts.length === 0) return base;
  return createHash('sha256').update(`${comando}\0file\0${scripts.map((s) => `${s.path}\0${s.sha256}`).sort().join('\0')}`).digest('hex');
}

/**
 * La regola del 17/09 (solo i file NOMINATI), tenuta per UN uso: dire PERCHÉ una fiducia è caduta. Se l'impronta salvata è quella che
 * questa regola darebbe oggi, la persona non ha cambiato niente: è TALOS che ora guarda di più. ⛔ Non rende fidato niente.
 */
export async function improntaHookRegolaPrecedente({ comando, cartella }, deps = {}) {
  const lstatFn = deps.lstatFn ?? fsp.lstat;
  const leggiFn = deps.leggiFileHookFn ?? ((percorso) => fsp.readFile(percorso));
  const base = createHash('sha256').update(comando).digest('hex');
  if (typeof cartella !== 'string' || cartella.length === 0) return base;
  let pezzi;
  try { pezzi = parseProcessCommand(comando); } catch { return base; } // un comando che non si analizza non gira comunque
  const radice = resolve(cartella);
  const file = [];
  for (const pezzo of pezzi) {
    if (typeof pezzo !== 'string' || pezzo.length === 0 || pezzo.startsWith('-')) continue;
    const assoluto = resolve(radice, pezzo);
    const relativo = relative(radice, assoluto);
    if (relativo === '' || relativo.startsWith('..') || isAbsolute(relativo)) continue; // fuori dal progetto: non è un file di questo hook
    let stato;
    try { stato = await lstatFn(assoluto); } catch { continue; } // non è un file: è un argomento qualunque
    if (stato.isSymbolicLink()) throw new HookRegistryError(`the command names a link ("${pezzo}"): a hook must name real files`, 'HOOK_FILE_LINK');
    if (!stato.isFile()) continue;
    if (stato.size > MAX_BYTE_FILE_HOOK) throw new HookRegistryError(`the file "${pezzo}" is too large to fit in the hook's digest`, 'HOOK_FILE_TOO_LARGE');
    const contenuto = await leggiFn(assoluto);
    file.push(`${relativo.split('\\').join('/')}\0${createHash('sha256').update(contenuto).digest('hex')}`);
  }
  if (file.length === 0) return base;
  return createHash('sha256').update(`${comando}\0file\0${file.sort().join('\0')}`).digest('hex');
}

/*
 * ⭐ PO-26, parte 2 (owner 24/09/2026) — Gli hook si leggono da DUE posizioni, in ordine di precedenza:
 *   `.talos/hooks.json` e il nome di sempre nella radice del progetto. Il nome vecchio non si sposta e non smette di
 *   valere (`src/configurazione-progetto.mjs`); una voce con lo stesso id in `.talos/` lo sostituisce. Un file
 *   malformato in una delle due posizioni resta un errore dichiarato, col nome del file.
 */
export async function caricaHooks({ cartella }, deps = {}) {
  const perFile = [];
  for (const nomeFile of POSIZIONI_CONFIGURAZIONE.hooks) perFile.push(...(await caricaHooksDaFile({ cartella, nomeFile }, deps)).hooks);
  return { hooks: primaPerId(perFile, (h) => h.id) };
}

async function caricaHooksDaFile({ cartella, nomeFile = NOME_FILE_HOOKS }, deps = {}) {
  const readFileFn = deps.readFileFn ?? fsp.readFile;
  const percorso = join(cartella, nomeFile);
  let testo;
  try {
    testo = await readFileFn(percorso, 'utf8');
  } catch (errore) {
    if (errore?.code === 'ENOENT') return { hooks: [] };
    throw new HookRegistryError(`Cannot read ${nomeFile}: ${errore.message}`, 'HOOK_READ_FAILED');
  }
  let dati;
  try {
    dati = JSON.parse(testo);
  } catch {
    throw new HookRegistryError(`${nomeFile} is not valid JSON`, 'HOOK_MALFORMED');
  }
  if (!dati || !Array.isArray(dati.hooks)) {
    throw new HookRegistryError(`${nomeFile} must have a "hooks" field (array)`, 'HOOK_MALFORMED');
  }
  const hooks = await Promise.all(dati.hooks.map(async (voce, indice) => {
    if (typeof voce?.id !== 'string' || voce.id.length === 0) {
      throw new HookRegistryError(`hooks[${indice}] is missing "id" (a non-empty string)`, 'HOOK_MALFORMED');
    }
    if (!Array.isArray(voce.eventi) || voce.eventi.length === 0 || !voce.eventi.every((e) => EVENTI_VALIDI.has(e))) {
      throw new HookRegistryError(`hooks[${indice}] ("${voce.id}") has an invalid "eventi" — a non-empty array among ${[...EVENTI_VALIDI].join('/')} was expected`, 'HOOK_MALFORMED');
    }
    if (typeof voce.comando !== 'string' || voce.comando.length === 0) {
      throw new HookRegistryError(`hooks[${indice}] ("${voce.id}") is missing "comando" (a non-empty string)`, 'HOOK_MALFORMED');
    }
    const hash = await improntaHook({ comando: voce.comando, cartella });
    return { id: voce.id, eventi: voce.eventi, comando: voce.comando, hash };
  }));
  return { hooks };
}

function percorsoTrust(cartellaTrust, hookId) {
  // ⛔ hookId arriva da un file scritto dall'owner (hooks.json), ma è
  // comunque un input esterno: mai costruire un percorso da una
  // stringa non validata come nome file — stesso principio già in uso
  // in workspace-files.mjs per un "nome, non un percorso".
  if (typeof hookId !== 'string' || hookId.length === 0 || /[\\/]|\.\./.test(hookId)) {
    throw new HookRegistryError('Invalid hookId — a name, not a path', 'HOOK_ID_INVALID');
  }
  return join(cartellaTrust, `${hookId}.json`);
}

/**
 * Un hook è fidato SOLO se il registro persistito porta lo STESSO hash
 * del comando attuale — un hook il cui contenuto è cambiato (hash
 * diverso) torna automaticamente "non fidato", senza bisogno di
 * un'azione esplicita di sfiducia: il trust è legato al CONTENUTO, non
 * al nome. E a UN progetto, `cartella` (`fiducia-per-progetto.mjs`): il sì
 * dato altrove non basta mai.
 */
export async function verificaTrust({ cartellaTrust, hookId, hash, cartella }, deps = {}) {
  if (typeof hash !== 'string') return false;
  try {
    return consensoPer(await consensiSalvati(percorsoTrust(cartellaTrust, hookId), deps), cartella, deps)?.hash === hash;
  } catch {
    return false; // mai fidato per default: un nome o un progetto che non si risolve = non fidato, non un errore
  }
}

/*
 * 17/10/2026 — LE FRASI della fiducia caduta (owner: «la carta lo dice»), come quelle dei plugin (`plugin-registry.mjs`,
 * CLI-REQ-02): a schermo va la `frase`, mai il `motivo`, che è un nome tecnico. Le chiavi sono nel dizionario dell'interfaccia
 * (area `server`), in inglese e in italiano.
 */
const CHIAVI_TRUST_HOOK = Object.freeze({
  'regola-precedente': 'server.hook.trust.scriptsNowCovered',
  'contenuto-cambiato': 'server.hook.trust.contentChanged',
  'altro-progetto': 'server.hook.trust.otherProject',
});
const FRASI_TRUST_HOOK = Object.freeze({
  'regola-precedente': 'This hook was trusted when only the files named in its command were checked. It now also covers the project scripts it runs, which were not checked then: trust it again.',
  'contenuto-cambiato': 'This hook, or a script it runs, has changed since you trusted it.',
  'altro-progetto': 'You trusted this hook before, but not for this project. Trust now counts for one project at a time.',
});

/**
 * Lo stato della fiducia di UN hook, col perché: `fidato`, `mai-approvato`, `regola-precedente` (l'impronta salvata è quella della
 * regola di prima: la persona non ha cambiato niente, TALOS ora guarda anche gli script), `altro-progetto` (lo stesso contenuto ha un
 * sì, ma dato altrove o quando il sì non portava il progetto) o `contenuto-cambiato`. ⛔ Solo il primo è fidato: per gli altri cambia
 * la frase. Non lancia mai: un archivio assente o illeggibile è «mai approvato».
 * @returns {Promise<{fidato:boolean, motivo:string, frase:string|null, fraseChiave:string|null}>}
 */
export async function statoTrustHook({ cartellaTrust, hookId, hash, comando, cartella }, deps = {}) {
  const esito = (motivo) => ({ fidato: motivo === 'fidato', motivo, frase: FRASI_TRUST_HOOK[motivo] ?? null, fraseChiave: CHIAVI_TRUST_HOOK[motivo] ?? null });
  let consensi; let qui;
  try {
    consensi = await consensiSalvati(percorsoTrust(cartellaTrust, hookId), deps);
    qui = consensoPer(consensi, cartella, deps)?.hash;
  } catch { return esito('mai-approvato'); }
  if (qui !== undefined && qui === hash) return esito('fidato');
  if (qui === undefined && fidatoAltrove(consensi, hash)) return esito('altro-progetto');
  const salvato = qui ?? consensi.hash; // a yes saved before the project was part of it still tells the person WHY it no longer counts
  if (typeof salvato !== 'string') return esito('mai-approvato');
  let prima = null;
  try { prima = await improntaHookRegolaPrecedente({ comando, cartella }); } catch { prima = null; }
  return esito(prima !== null && salvato === prima ? 'regola-precedente' : 'contenuto-cambiato');
}

/**
 * Registra il trust — chiamata SOLO da un'azione owner esplicita (la
 * rotta HTTP dedicata, mai automatica dal ciclo dell'agente). `cartella`: il
 * progetto che dichiara l'hook; il sì vale solo lì.
 */
export async function fidaHook({ cartellaTrust, hookId, hash, cartella }, deps = {}) {
  await salvaConsenso(percorsoTrust(cartellaTrust, hookId), { hash, fidatoIl: new Date().toISOString() }, cartella, deps);
  return { fidato: true };
}

/**
 * Esegue un hook come sottoprocesso shell — stesso pattern di
 * `eseguiComandoSandboxato`/`eseguiProva` in talosHarness.mjs (spawn,
 * cwd della sessione, windowsHide, timeout), qui duplicato
 * deliberatamente invece di importato: `hook-registry.mjs` vive nel
 * backend (`harness-ui/`), `talosHarness.mjs` nel kernel benchmarkato
 * (`AVM-harness/`) — repository diversi, la doc di `talosHarness.mjs`
 * vieta esplicitamente una copia del KERNEL stesso ("divergerebbe in
 * silenzio"), ma questa è solo una utility di spawn, non il kernel.
 *
 * Contratto d'uscita, dichiarato non presunto: se stdout è un JSON
 * valido `{consentito, motivo?}`, quello è l'esito. Altrimenti
 * `exit 0` → consentito, qualunque altro codice → rifiutato (stesso
 * principio "un contratto d'uscita chiaro" già usato per
 * `rivelaInEsploraFile`/explorer.exe).
 */
export async function eseguiHook({ hook, evento, cartella }, deps = {}) {
  try {
    /* ⛔ 17/09/2026 — IL RICONTROLLO ALL'USO. Gli hook si fotografano all'avvio della sessione; qui si
       guarda che i file nominati dal comando siano ANCORA quelli dell'impronta approvata. Vale per chi
       porta un'impronta (gli hook di `.harness-ui-hooks.json`); gli hook dei plugin hanno la loro,
       sull'intero pacchetto, e non passano di qui con un `hash`. Chiuso per difetto: se non torna, la
       guardia NON gira e nega — una guardia sostituita che «consente» sarebbe peggio di nessuna. */
    if (typeof hook?.hash === 'string' && hook.hash.length > 0) {
      const adesso = await improntaHook({ comando: hook.comando, cartella });
      if (adesso !== hook.hash) {
        return { consentito: false, motivo: 'A file of this guard has changed since you approved it: I will not run it. Approve it again from the guards settings.', codice: 'HOOK_CHANGED_SINCE_TRUST' };
      }
    }
    const [executable, ...args] = parseProcessCommand(hook.comando);
    const policy = createProcessPolicy({
      allowedExecutables: deps.allowedExecutables ?? ['node', 'node.exe', 'echo', 'echo.exe'],
      capabilities: { hook: cartella },
      /* R1 (CLI 0.6.8): la difesa contro il programma piantato arriva anche all'hook e ai suoi figli (misurato: dentro valeva undefined) */
      envAllowlist: ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'WINDIR', 'COMSPEC', 'TALOS_HOOK_EVENT', VARIABILE_DIFESA_RICERCA],
      spawnFn: deps.spawnFn,
    });
    const result = await policy.runApprovedProcess({
      executable,
      args,
      cwd: cartella,
      capability: 'hook',
      timeoutMs: 10_000,
      envKeys: ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'WINDIR', 'COMSPEC', 'TALOS_HOOK_EVENT', VARIABILE_DIFESA_RICERCA],
      env: { TALOS_HOOK_EVENT: JSON.stringify(evento), [VARIABILE_DIFESA_RICERCA]: '1' },
      captureLimitBytes: 64 * 1024,
    });
    const testoFuori = result.stdout.trim();
    try {
      const dati = JSON.parse(testoFuori);
      if (typeof dati?.consentito === 'boolean') {
        return { consentito: dati.consentito, motivo: typeof dati.motivo === 'string' ? dati.motivo : undefined };
      }
    } catch { /* non è JSON: si ricade sul codice di uscita */ }
    return { consentito: result.code === 0, motivo: result.code === 0 ? undefined : (result.stderr.trim() || testoFuori || `hook exited ${result.code}`) };
  } catch (error) {
    return { consentito: false, motivo: String(error?.message || error) };
  }
}
