/*
 * Il sensore della mano della persona per il computer use del PC (cura «finestra bloccata», punto 3: owner 15/11 11:48, «stop se la
 * persona muove mouse o tastiera»; giudice v1945).
 *
 * Fonte: `GetLastInputInfo` di Windows (`guardia.mjs:11`, «fonte 1»): l'ora dell'ultimo input di mouse, tastiera o tocco della sessione.
 * Microsoft Learn, «GetLastInputInfo function (winuser.h)» e «LASTINPUTINFO»: `dwTime` è il tick (`GetTickCount`) dell'ultimo input, a
 * 32 bit, quindi l'inattività è `GetTickCount() - dwTime` in aritmetica senza segno (giro dei 49,7 giorni compreso).
 * ⚠ Non distingue l'input iniettato: conta anche quello di `SendInput`. I flag che lo distinguerebbero (`LLMHF_INJECTED`,
 *   `LLKHF_INJECTED`) esistono solo dentro un hook di basso livello (`WH_MOUSE_LL` / `WH_KEYBOARD_LL`, Microsoft Learn «MSLLHOOKSTRUCT»),
 *   che cua-driver non installa (cercato il 16/11 nella scorta `cua-0cdcec94`: nessun `SetWindowsHookEx`). La distinzione la fa quindi
 *   l'attrezzo per TEMPO (`attrezzo.mjs`, `manoAdesso`): input dentro un'azione dell'aiutante = dell'aiutante. La strada piena (un hook
 *   nell'aiutante nativo che conta solo gli eventi senza il flag iniettato) è scritta nel rapporto della cura: qui non si inventa.
 *
 * Quarto giro, PARTE 2 (giudice v2838-v2839, voce 10, «Esc globale consumato»): lo STESSO figlio tiene un aggancio di basso livello della
 * tastiera (`SetWindowsHookEx(WH_KEYBOARD_LL)` su un suo filo con il ciclo dei messaggi). Solo mentre un compito è in corso (`armaEsc`,
 * righe «E1»/«E0» su stdin) un Esc della persona — senza `LLKHF_INJECTED` (0x10), quindi mai quello che TALOS stesso manda con SendInput —
 * si CONSUMA (la procedura risponde 1: Microsoft Learn, «LowLevelKeyboardProc»: «If the hook procedure processed the message, it may
 * return a nonzero value to prevent the system from passing the message to the rest of the hook chain or the target window procedure»)
 * e il figlio scrive la riga «esc»: il compito si ferma e l'app sotto non riceve il tasto. Disarmato, ogni tasto passa (`CallNextHookEx`).
 * ⚠ Windows toglie in silenzio un aggancio che non risponde in tempo (LowLevelHooksTimeout): la procedura non fa altro che leggere due
 * campi; la riga si scrive su un altro filo. cua-driver non ha un aggancio (`input-persona.mjs` sopra): è il pezzo che mancava.
 * ⛔ Giudice v2841: l'aggancio c'è SOLO durante un compito. «E1» lo installa (`Arma`, su un filo suo, mai un secondo se il primo è
 *   vivo: come Hermes `apps/desktop/electron/hud-snap-shortcut.ts:26-47`, che libera prima di registrare e non registra due volte);
 *   «E0» manda WM_QUIT a quel filo, che esce dal ciclo e chiama `UnhookWindowsHookEx` (Microsoft Learn, «UnhookWindowsHookEx»: «Removes
 *   a hook procedure installed in a hook chain by the SetWindowsHookEx function»), e scrive «gancio-via». Stdin chiuso (server che
 *   esce) ⇒ `Disarma` prima della fine del figlio. Il compito chiama il disarmo nel suo `finally` (fermata, errore, tetto).
 *
 * Come: un solo PowerShell nascosto per processo, acceso al primo compito e spento dopo `MS_INATTIVO` senza domande o alla chiusura del
 * server (stdin chiuso ⇒ il ciclo del figlio finisce). Il C# si compila una volta (`Add-Type`); poi ogni domanda è una riga su stdin e una
 * riga su stdout (l'inattività in millisecondi). Ambiente del figlio ripulito come quello dell'aiutante (`aiutante-mcp.mjs`,
 * `ambientePulito`). Un sensore che non parte, non risponde in tempo o risponde storto dice `null`: nessuna mano inventata.
 */
import { spawn as spawnReale } from 'node:child_process';
import { ambientePulito } from './aiutante-mcp.mjs';
import { percorsoPowershell } from '../taskkill-di-sistema.mjs';

export const MS_INATTIVO = 5 * 60_000;
const MS_RISPOSTA = 1_000;
const MS_AVVIO = 15_000;

/* Il C# che legge l'inattività: niente virgolette doppie fuori dal testo C#, che sta in una here-string a virgolette singole. */
const SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -TypeDefinition @'",
  'using System; using System.Runtime.InteropServices; using System.Threading;',
  'public static class TalosUltimoInput {',
  '  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }',
  '  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO p);',
  '  [DllImport("kernel32.dll")] static extern uint GetTickCount();',
  '  public static long Inattivo() { var l = new LASTINPUTINFO(); l.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));',
  '    if (!GetLastInputInfo(ref l)) return -1; return (long)unchecked(GetTickCount() - l.dwTime); }',
  '  delegate IntPtr ProcLL(int n, IntPtr w, IntPtr l);',
  '  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w; public IntPtr l; public uint t; public int x; public int y; }',
  '  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, ProcLL p, IntPtr h, uint t);',
  '  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);',
  '  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);',
  '  [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string n);',
  '  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);',
  '  [DllImport("user32.dll")] static extern bool PostThreadMessage(uint t, uint m, IntPtr w, IntPtr l);',
  '  [DllImport("user32.dll")] static extern bool PeekMessage(out MSG m, IntPtr h, uint a, uint b, uint r);',
  '  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();',
  '  static ProcLL tieni; static IntPtr gancio; static Thread filo; static uint idFilo; public static volatile bool Armato;',
  '  static readonly object chiave = new object(); static readonly object giro = new object();',
  '  public static void Scrivi(string r) { lock (chiave) { Console.Out.WriteLine(r); Console.Out.Flush(); } }',
  '  static IntPtr Proc(int n, IntPtr w, IntPtr l) {',
  '    if (n >= 0 && Armato && Marshal.ReadInt32(l) == 0x1B && (Marshal.ReadInt32(l, 8) & 0x10) == 0) {',
  '      int m = w.ToInt32(); if (m == 0x0100 || m == 0x0104) ThreadPool.QueueUserWorkItem(delegate { Scrivi("esc"); });',
  '      return (IntPtr)1; }',
  '    return CallNextHookEx(gancio, n, w, l); }',
  /* E1: the hook goes in on its own thread (a message queue first, PeekMessage, so E0 can post to it), only if none is alive */
  '  public static void Arma() { lock (giro) { Armato = true; if (filo != null && filo.IsAlive) return; var su = new ManualResetEvent(false);',
  '    filo = new Thread(delegate () { MSG m; PeekMessage(out m, IntPtr.Zero, 0, 0, 0); idFilo = GetCurrentThreadId(); tieni = Proc;',
  '      var g = SetWindowsHookEx(13, tieni, GetModuleHandle(null), 0); gancio = g; su.Set(); Scrivi(g == IntPtr.Zero ? "gancio-no" : "gancio-si");',
  '      if (g == IntPtr.Zero) return; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }',
  '      Scrivi(UnhookWindowsHookEx(g) ? "gancio-via" : "gancio-resta"); });',
  '    filo.IsBackground = true; filo.Start(); su.WaitOne(); } }',
  /* E0 (and stdin closed): WM_QUIT to the hook thread, which leaves its loop and calls UnhookWindowsHookEx itself */
  '  public static void Disarma() { lock (giro) { Armato = false; if (filo == null) return;',
  '    PostThreadMessage(idFilo, 0x0012, IntPtr.Zero, IntPtr.Zero); if (filo.Join(2000)) filo = null; } }',
  '}',
  "'@",
  '[TalosUltimoInput]::Scrivi(\'pronto\')',
  'while ($null -ne ($riga = [Console]::In.ReadLine())) {',
  "  if ($riga -eq 'E1') { [TalosUltimoInput]::Arma() } elseif ($riga -eq 'E0') { [TalosUltimoInput]::Disarma() }",
  '  else { [TalosUltimoInput]::Scrivi([string][TalosUltimoInput]::Inattivo()) } }',
  '[TalosUltimoInput]::Disarma()',
].join('\n');
/* Le righe del figlio che non rispondono a una domanda: l'Esc della persona e l'esito dell'aggancio. */
export const RIGA_ESC = 'esc';
const RIGHE_DEL_GANCIO = new Set(['gancio-si', 'gancio-no', 'gancio-via', 'gancio-resta']);
const MS_USCITA_GENTILE = 3_000; // stdin chiuso: il figlio toglie l'aggancio da sé (UnhookWindowsHookEx) ed esce; poi, se serve, kill

/**
 * Dalla riga del figlio all'ora dell'ultimo input (ms dell'epoca), o null. Pura: la provano le prove senza Windows.
 * @param {string} riga @param {number} adesso
 */
export function ultimoInputDaRiga(riga, adesso) {
  const t = String(riga ?? '').trim();
  if (!/^\d{1,10}$/u.test(t) || !Number.isFinite(adesso)) return null;
  const inattivo = Number(t);
  return inattivo <= 0xffffffff ? adesso - inattivo : null;
}

/**
 * @param {{ spawn?: Function, piattaforma?: string, adesso?: () => number, ambiente?: object }} [p]
 * @returns {{ ultimoInput: () => Promise<number|null>, armaEsc: (fn: () => void) => (() => void), gancio: () => boolean|null, chiudi: () => void }}
 */
export function creaSensoreInput({ spawn = spawnReale, piattaforma = process.platform, adesso = () => Date.now(), ambiente = process.env } = {}) {
  let figlio = null; let pronto = null; let resto = ''; let attese = []; let timer = null;
  let alEsc = null; let gancio = null; let figlioPronto = false; // parte 2, voce 10: chi avvisare all'Esc della persona (null = disarmato) e se l'aggancio c'è
  let ganci = 0; // giudice v2841: gli agganci vivi detti dal figlio («gancio-si» meno «gancio-via»): 1 solo durante un compito, 0 fuori
  const scrivi = (riga) => { try { figlio?.stdin?.write(`${riga}\n`); } catch { /* figlio già spento: alla riaccensione si riarma */ } };
  const chiudi = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    const f = figlio; const conGancio = ganci > 0; figlio = null; pronto = null; resto = ''; figlioPronto = false; ganci = 0; if (gancio) gancio = false;
    for (const a of attese.splice(0)) a(null);
    if (!f) return;
    try { f.stdin?.end(); } catch { /* già chiuso */ }
    // con l'aggancio dentro, stdin chiuso basta: il figlio lo toglie (UnhookWindowsHookEx, «Disarma») ed esce; il kill solo se non esce
    if (!conGancio) { try { f.kill(); } catch { /* già uscito */ } return; }
    const k = setTimeout(() => { try { f.kill(); } catch { /* già uscito */ } }, MS_USCITA_GENTILE);
    k.unref?.();
    f.once?.('exit', () => clearTimeout(k));
  };
  const rinvia = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => (alEsc ? rinvia() : chiudi()), MS_INATTIVO); // armato per un compito: il figlio (e l'aggancio) resta
    timer.unref?.();
  };
  const accendi = () => {
    if (pronto) return pronto;
    pronto = new Promise((ok) => {
      let f;
      try {
        // revisore A della 0.2.3: per percorso intero, mai per nome (un powershell.exe piantato prima di System32 nel PATH girava al
        // suo posto e spegneva lo stop alla mano), come gli altri lanci di PowerShell del server (`taskkill-di-sistema.mjs`, G-R5)
        f = spawn(percorsoPowershell(ambiente?.SystemRoot), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', SCRIPT],
          { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: ambientePulito(ambiente) });
      } catch { ok(false); return; }
      figlio = f;
      const tAvvio = setTimeout(() => { ok(false); chiudi(); }, MS_AVVIO);
      tAvvio.unref?.();
      f.on('error', () => { clearTimeout(tAvvio); ok(false); if (figlio === f) chiudi(); });
      f.on('exit', () => { clearTimeout(tAvvio); ok(false); if (figlio === f) chiudi(); });
      f.stdout.setEncoding('utf8');
      f.stdout.on('data', (pezzo) => {
        if (figlio !== f) return; // un figlio già spento: la sua riga in ritardo non va al figlio nuovo
        resto += pezzo;
        let k;
        while ((k = resto.indexOf('\n')) >= 0) {
          const riga = resto.slice(0, k).replace(/\r$/u, ''); resto = resto.slice(k + 1);
          if (riga === 'pronto') { clearTimeout(tAvvio); figlioPronto = true; if (alEsc) scrivi('E1'); ok(true); continue; }
          if (riga === RIGA_ESC) { if (alEsc) { try { alEsc(); } catch { /* chi ascolta dice da sé il suo errore */ } } continue; }
          if (RIGHE_DEL_GANCIO.has(riga)) {
            if (riga === 'gancio-si') ganci += 1; else if (riga === 'gancio-via') ganci = Math.max(0, ganci - 1);
            gancio = ganci > 0; // «gancio-resta» (Unhook rifiutato) e «gancio-no» non cambiano il conto: l'aggancio rifiutato da Unhook resta contato
            continue;
          }
          const a = attese.shift();
          if (a) a(ultimoInputDaRiga(riga, adesso()));
        }
      });
    });
    return pronto;
  };
  const ultimoInput = async () => {
    if (piattaforma !== 'win32') return null;
    rinvia();
    if (!(await accendi()) || !figlio) return null;
    const f = figlio;
    return new Promise((ok) => {
      let fatto = false;
      const fine = (v) => { if (!fatto) { fatto = true; clearTimeout(t); ok(v); } };
      // in ritardo, la riga andrebbe alla domanda dopo: si spegne il figlio e la prossima domanda lo riaccende
      const t = setTimeout(() => { attese = attese.filter((x) => x !== fine); fine(null); chiudi(); }, MS_RISPOSTA);
      attese.push(fine);
      try { f.stdin.write('?\n'); } catch { fine(null); }
    });
  };
  /* Arma l'Esc della persona per un compito; la funzione che torna lo disarma (solo se è ancora quello di questo compito). */
  const armaEsc = (fn) => {
    if (piattaforma !== 'win32' || typeof fn !== 'function') return () => {};
    alEsc = fn;
    rinvia();
    // un figlio già pronto si arma subito; uno che parte si arma alla sua riga «pronto» (mai due «E1»)
    if (figlioPronto) scrivi('E1'); else Promise.resolve(accendi()).catch(() => {});
    return () => { if (alEsc === fn) { alEsc = null; scrivi('E0'); } };
  };
  return { ultimoInput, armaEsc, gancio: () => gancio, ganci: () => ganci, chiudi };
}
