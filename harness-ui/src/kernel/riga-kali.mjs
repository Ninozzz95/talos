/*
 * ⛔⛔ TALOS Cyber, cura B4R2 (verifica 16/12/2026) — la DISCIPLINA DI RIGA della Console Kali. Il registro deve dire il COMANDO
 *   che la shell esegue, mai i tasti premuti. Una shell con readline cambia la riga coi tasti (frecce, Tab, Ctrl-K, Ctrl-A, Ctrl-O…):
 *   contare i tasti dà una riga diversa da quella eseguita. Qui la riga la tiene il backend e la shell vede SOLO ciò che il backend
 *   sa ricostruire:
 *   · caratteri stampabili in coda (al massimo 4096 per riga: oltre si rifiutano, la shell non li riceve), Backspace, Ctrl-U, Ctrl-C;
 *   · Invio (\r, \n, e Ctrl-O che in bash esegue): PRIMA la voce col comando intero, POI '\r' alla shell; se il registro non scrive
 *     non parte niente;
 *   · frecce su/giù: la storia del backend, mandata alla shell come Ctrl-U + riga (la riga della shell resta uguale alla nostra);
 *   · incolla tra parentesi (\e[200~ … \e[201~): le parentesi si tolgono, ogni a capo incollato è un Invio con la sua voce;
 *   · Tab, frecce di lato, Ctrl-A/E/K/W/Y/R/T/V/X, Alt-qualcosa e ogni altra sequenza: rifiutati (campanello), mai inoltrati.
 *   Limiti dichiarati: `bind` e `set -o vi` dentro la shell, e i programmi a pieno schermo (vim, less) perdono frecce e tasti.
 */
export const RIGA_KALI_MASSIMA = 4096;
const STORIA_MASSIMA = 500;
const ESC_MASSIMA = 32;

/** Una disciplina per terminale. `passa(testo)` torna i passi in ordine: ['scrivi', testo] | ['voce', comando] | ['rifiutato', testo]. */
/*
 * Console Kali giro 5 (verifica K2, 16/12/2026): una riga battuta a un prompt che chiede una password (`sudo`, `mysql -p`, `ssh`,
 *   la passphrase di una chiave) e un segreto, non un comando: la voce del registro porta il segnaposto e la storia non la tiene.
 *   Il backend non vede l'eco spento della shell dentro WSL, quindi si legge l'ultima riga mostrata (senza i colori ANSI).
 */
/*
 * Console Kali giro 6 (verifica K2-a, 16/12/2026): il testo del prompt da solo NON basta piu (PS1='Password: ' faceva sparire dal
 *   registro ogni comando dopo). Decide l'ECO: la disciplina inoltra un carattere alla volta, quindi all'Invio il backend sa se i
 *   caratteri battuti prima sono tornati dall'uscita (ecoTornato). Eco assente = riga segreta (sudo, read -s, stty -echo, Token:);
 *   eco presente = comando, anche se il prompt dice «Password:». Il testo del prompt serve solo quando l'eco non si puo ancora
 *   vedere (riga incollata in un pezzo con l'Invio): allora l'Invio aspetta l'eco (pty-terminal.mjs, attesaEcoKaliMs).
 */
/*
 * Console Kali giro 8 (verifica 7, K2-f): le parole dei prompt di segreto vengono dalle traduzioni pubbliche di sudo, Linux-PAM
 *   (passwd, login, su), shadow-utils, cryptsetup e openssh-askpass: si tengono larghe, perche nel dubbio si nasconde. Il prompt
 *   finisce con «:», «：», «?» o «？»; «>» solo subito dopo la parola («Password >»): il prompt di msfconsole col modulo
 *   secrets_dump e un prompt di comandi.
 */
const PAROLE_DI_SEGRETO = [
  'password', 'passwd', 'passphrase', 'pass phrase', 'passcode', 'passwort', 'kennwort', 'mot de passe', 'phrase secr[e\u00e8]te',
  'phrase de passe', 'contrase(?:n|\u00f1)a', 'contrasenya', 'contrasinal', 'clave', 'senha', 'palavra-passe', 'parol', 'parool',
  '\u043f\u0430\u0440\u043e\u043b', '\u043b\u043e\u0437\u0438\u043d\u043a', 'lozink', 'has(?:\u0142|l)o', 'heslo', 'geslo',
  'jelsz(?:o|\u00f3)', 'wachtwoord', 'l(?:o|\u00f6)senord', 'salasana', 'adgangskode', 'passord', 'kodeord', 'slapta\u017eod',
  '(?:\u015f|s)ifre', 'lykilor\u00f0', 'pasahitza', 'm\u1eadt kh\u1ea9u', 'kata (?:sandi|laluan)', '\u03ba\u03c9\u03b4\u03b9\u03ba',
  '\u03c3\u03c5\u03bd\u03b8\u03b7\u03bc\u03b1\u03c4\u03b9\u03ba', '\u0643\u0644\u0645\u0629 (?:\u0627\u0644\u0633\u0631|\u0627\u0644\u0645\u0631\u0648\u0631)',
  '\u0633\u06cc\u0633\u0645|\u05e1\u05d9\u05e1\u05de', '\u06af\u0630\u0631\u0648\u0627\u0698\u0647', '\u0631\u0645\u0632',
  '\u092a\u093e\u0938\u0935\u0930\u094d\u0921', '\u0e23\u0e2b\u0e31\u0e2a\u0e1c\u0e48\u0e32\u0e19', '\u5bc6\u7801', '\u5bc6\u78bc',
  '\u53e3\u4ee4', '\u30d1\u30b9\u30ef\u30fc\u30c9', '\u6697\u8a3c', '\ube44\ubc00\ubc88\ud638', '\uc554\ud638',
  "parola d'ordine", "frase (?:segreta|secreta|d'accesso|di accesso|de contrase)", 'codice (?:di verifica|segreto|otp)',
  'chiave (?:segreta|privata|api)', 'segreto', 'secret', 'token', 'verification code', 'api key', 'one-time code', '2fa code',
  '(?:enter|new|old|current|private|secret|api|encryption|decryption)\\s+key', '(?<![\\p{L}\\p{N}])(?:pin|otp|pwd?)(?![\\p{L}])',
  // giro 9 (verifica 8, R3): eo, sq, ka, az, bn, ta, gu, kn, ur, hy, af, sw, cy, kk, mn (il testo passa da NFKC: NFD e larghezza piena)
  'pasvort', 'fjal\u00ebkalim', '\u10de\u10d0\u10e0\u10dd\u10da', '\u015fifr\u0259', '\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1',
  '\u0b95\u0b9f\u0bb5\u0bc1\u0b9a\u0bcd\u0b9a\u0bca\u0bb2\u0bcd', '\u0aaa\u0abe\u0ab8\u0ab5\u0ab0\u0acd\u0aa1', '\u0caa\u0cbe\u0cb8\u0ccd\u200c?\u0cb5\u0cb0\u0ccd\u0ca1',
  '\u067e\u0627\u0633 ?\u0648\u0631\u0688', '\u0563\u0561\u0572\u057f\u0576\u0561\u0562\u0561\u057c', 'wagwoord', 'nenosiri', 'cyfrinair',
  '\u049b\u04b1\u043f\u0438\u044f\u0441\u04e9\u0437', '\u043d\u0443\u0443\u0446 \u04af\u0433',
];
const PROMPT_DI_PASSWORD = new RegExp(`(?:${PAROLE_DI_SEGRETO.join('|')})(?:[^\\n:\\uff1a?\\uff1f]{0,120}[:\\uff1a?\\uff1f]|\\s*>)\\s*$`, 'iu');
/*
 * Console Kali giro 7 (verifica 6, K2-a/b/c/d): decide il PROMPT DI SEGRETO, non l'eco. Una riga si nasconde solo se dopo l'ultimo
 *   Invio l'uscita ha mostrato un prompt di segreto (password, passphrase, PIN, token, «Enter password:», «[sudo] password», anche
 *   in italiano) o se la riga prima era `read -s`. Lo spegnimento dell'eco da solo non nasconde mai niente (stty -echo, un programma
 *   muto, l'eco lenta). Col prompt la riga si nasconde anche se l'eco c'e (shell inversa con nc). L'eco serve solo a segnare la voce
 *   (`segreto-con-eco`) e si confronta come testo ATTACCATO, tutti i caratteri, dopo ANSI e backspace.
 */
const senzaAnsi = (s) => String(s ?? '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/gu, '').replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/gu, '')
  .replace(/\x1b[()*+][ -~]|\x1b[78=>DEHMc]/gu, '') // giro 9 (R4): tput sgr0 (ESC ( B), ESC 7 / ESC 8
  .replace(/\x1b[P_^X][^\x1b\x07]*(?:\x1b\\|\x07)|\x1bO[ -~]/gu, ''); // giro 12 (V10-1 A5): DCS, APC, PM, SOS e SS3
/** Giro 9 (R1): una coda di stelline o pallini (sudo pwfeedback, sudo-rs, prompt_toolkit) e l'eco mascherata dei tasti battuti. */
const STELLINE = new Set(['*', '\u2022', '\u25cf']);
/** Giro 10 (V9-2): quante stelline o pallini chiudono la riga, contati dalla fine (lineare: la regex con $ era quadratica). */
const stellineInFondo = (s) => { let n = 0; while (n < s.length && STELLINE.has(s[s.length - 1 - n])) n += 1; return n; };
const conBackspace = (s) => { const r = []; for (const c of s) { if (c === '\b' || c === '\x7f') r.pop(); else r.push(c); } return r.join(''); };
/** Vero se i caratteri `battuti` sono tornati TUTTI e ATTACCATI dentro `uscita` (ANSI e backspace applicati). */
export function ecoTornato(uscita, battuti) {
  const b = String(battuti ?? '');
  if (b === '') return true;
  return conBackspace(senzaAnsi(uscita)).includes(b);
}
/*
 * Console Kali giro 8 (verifica 7, K2-g/h/i/j): il prompt di segreto si classifica.
 *   · 'vero': il prompt e l'ultima riga mostrata (tolta l'eco della riga battuta) -> la risposta si nasconde sempre, senza tetto;
 *   · false: nessun prompt; o il prompt e un pezzo di cio che l'utente ha battuto dall'ultimo Invio (Ctrl-U, a capo della riga
 *     lunga); o dopo il prompt e comparso un altro prompt (la shell dopo `echo Password:` o dopo un'uscita lunga, msf6 >);
 *   · 'dubbio': dopo il prompt ci sono righe che non sono un prompt (un job, un'uscita in corso) -> si nasconde col segno.
 *   `battuti`: la riga gia inoltrata, il cui eco (anche parziale) si toglie dalla fine dell'ultima riga. `tasti`: tutto il testo
 *   battuto dall'ultimo Invio, anche cancellato.
 */
const RIGA_DI_PROMPT = /[$#%>]\s*$/u;
export function promptDiSegreto(uscita, battuti = '', tasti = '') {
  const righe = conBackspace(senzaAnsi(uscita)).split(/[\r\n]/u).filter((r) => r.trim() !== '');
  let ultima = righe.pop() ?? '';
  const b = String(battuti ?? '');
  let tolta = false;
  for (let k = b.length; k > 0; k -= 1) if (ultima.endsWith(b.slice(0, k))) { ultima = ultima.slice(0, ultima.length - k); tolta = true; break; }
  const st = tolta ? 0 : stellineInFondo(ultima);
  if (st) ultima = ultima.slice(0, ultima.length - Math.min(st, [...b].length));
  const tutte = [...righe, ultima].filter((r) => r.trim() !== '');
  const t = String(tasti ?? '');
  for (let i = tutte.length - 1; i >= 0; i -= 1) {
    const m = PROMPT_DI_PASSWORD.exec(tutte[i].slice(-300).normalize('NFKC'));
    if (!m || (t !== '' && t.includes(m[0].trim()))) continue;
    if (i === tutte.length - 1) return { tipo: 'vero', testo: tutte[i].trim(), parola: m[0] };
    if (RIGA_DI_PROMPT.test(tutte.at(-1))) return { tipo: false };
    return { tipo: 'dubbio', testo: tutte[i].trim(), parola: m[0] };
  }
  return { tipo: false };
}
/** Vero se l'uscita mostra un prompt di segreto ancora aperto ('vero' o 'dubbio'). */
export function chiedeInputNascosto(uscita, battuti = '', tasti = '') {
  return promptDiSegreto(uscita, battuti, tasti).tipo !== false;
}
/** Il comando prima ha stampato da se il prompt (echo/printf): la risposta si nasconde ma col segno possibile-abuso. */
export function stampaDellUtente(comando) {
  return /(?:^|[;&|({]\s*)(?:echo|printf)\s/u.test(String(comando ?? ''));
}
/** `read -s` legge la riga dopo senza eco e spesso senza prompt: la riga dopo conta come risposta a un prompt di segreto.
 *  Giro 9 (verifica 8, R2-a): solo come COMANDO (inizio, dopo ; & | ( { !, dopo if/while/until/then/do/else/time, dopo VAR=x),
 *  mai in un commento o come argomento (`ls # read -s`, `echo read -s`), e mai con `-t 0` (non legge niente).
 *  Giro 10 (verifica 9, V9-1): anche dopo elif, dopo la ) di case, dopo builtin/command (con opzioni) e dopo VAR="a b" o VAR='';
 *  il valore di VAR= si ferma a ; & | ( ) < > come in bash (cosi resta lineare). */
const READ_COMANDO = /(?:^|[;&|(){!`]|\s-c\s+['"]|\b(?:if|elif|while|until|then|do|else|time(?:\s+-p)?|coproc)\b(?:\s+--(?=\s))?)\s*(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s"';&|()<>])*\s+)*(?:(?:builtin|command)(?:\s+(?:-[A-Za-z]+|--))*\s+)*read((?:\s+[^\s;&|)]+)*)/gu;
/** Giro 11 (V10-3): il commento `#` si toglie solo fuori dalle virgolette (`echo "step #1"; read -s X`). Lineare. */
function senzaCommento(s) {
  let q = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"') i += 1; continue; }
    if (c === '\\') i += 1;
    else if (c === "'" || c === '"') q = c;
    else if (c === '#' && (i === 0 || /\s/u.test(s[i - 1]))) return s.slice(0, i);
  }
  return s;
}
/*  Giro 11 (V10-3): anche dopo `command --`, `builtin --`, `time -p`, coproc, e `\read`, `'read'`, `"read"`, `r''ead` (bash li legge read). */
export function leggeSegretoSenzaPrompt(comando) {
  const c = senzaCommento(String(comando ?? '')).replace(/\\(?=[A-Za-z])/gu, '').replace(/''|""/gu, '').replace(/(['"])read\1/gu, 'read')
    .replace(/(?<=[A-Za-z])(['"])([A-Za-z]+)\1|(['"])([A-Za-z]+)\3(?=[A-Za-z])/gu, '$2$4'); // giro 12 (V9-1): 're'ad, r'e'ad
  for (const m of c.matchAll(READ_COMANDO)) {
    if (/\s-[A-Za-z]*s/u.test(m[1]) && !/\s-[A-Za-z]*t\s*0+(?:\.0*)?(?=\s|$)/u.test(m[1])) return true;
  }
  return false;
}
/** Giro 9 (R2-b): il testo del prompt per il tetto, con cifre normalizzate (PS1 con `\#`, `\t`, `\A` cambia a ogni riga). */
/*  Giro 10 (V9-3): si passa la sola parola di segreto trovata (`parola` di promptDiSegreto), non tutta la riga, senza maiuscole. */
export const chiaveDelPrompt = (testo) => String(testo ?? '').replace(/\p{N}+/gu, '#').toLowerCase();
/** Giro 10 (V9-2, V9-4, V9-5): il prompt di segreto in fondo a `testo`, cioe l'ultima riga non vuota dei suoi ultimi 600
 *  caratteri, '' se non lo e. Una riga `password:` seguita da altre righe (cat di un file) non e un prompt che aspetta. */
export function ultimoPromptIn(testo) {
  const righe = conBackspace(senzaAnsi(String(testo ?? '').slice(-600))).split(/[\r\n]/u);
  let i = righe.length - 1;
  while (i > 0 && righe[i].trim() === '') i -= 1;
  const r = righe[i].slice(-300);
  return PROMPT_DI_PASSWORD.test(r.normalize('NFKC')) ? r : '';
}
/** Giro 11 (V10-1): l'ultimo prompt di segreto fra le righe CHIUSE da un a capo in un pezzo d'uscita: la riga in corso al primo a
 *  capo (`rigaPrima`, lasciata aperta dal pezzo prima, + l'inizio del pezzo: sudo e poi un job nella stessa lettura) e ogni riga
 *  interna a forma di prompt che aspetta (`:` `?` `>` e uno spazio: sudo, su, ssh, passwd). Un `password:` di un file, senza
 *  spazio e non in testa al pezzo, no (V9-4). Lineare: la regex gira solo sulle righe che finiscono come un prompt, al piu 300. */
const FINE_DI_PROMPT = new Set([':', '：', '?', '？', '>']);
export function promptNelPezzo(rigaPrima, pezzo) {
  const righe = conBackspace(senzaAnsi(`${rigaPrima ?? ''}${pezzo ?? ''}`)).split(/[\r\n]/u);
  for (let i = righe.length - 2; i >= 0; i -= 1) {
    const t = righe[i].trimEnd();
    if (i === 0 && !FINE_DI_PROMPT.has(t.at(-1))) { // A8: sudo e un job sulla stessa riga, nello stesso pezzo
      const n = righe[0].slice(0, 300).normalize('NFKC'); const m = PROMPT_SULLA_RIGA.exec(n);
      if (m && /^\[sudo\] /u.test(n) && /\s/u.test(n[m.index + m[0].length] ?? '')) return n.slice(0, m.index + m[0].length);
      continue;
    }
    if (!FINE_DI_PROMPT.has(t.at(-1)) || (i > 0 && t.length === righe[i].length)) continue;
    const r = righe[i].slice(-300);
    if (PROMPT_DI_PASSWORD.test(r.normalize('NFKC'))) return r;
  }
  return '';
}
/** Giro 11 (V10-2): l'uscita prima di ogni tasto aggiunge testo vero (non spazi, non stelline) sulla riga del prompt. */
export const continuaIlPrompt = (testa) => [...conBackspace(senzaAnsi(String(testa ?? '').slice(0, 600)))].some((c) => c.trim() !== '' && !STELLINE.has(c));
/** Giro 11 (V10-2): la riga battuta e tornata come eco in fondo all'uscita (una shell, non un prompt che ha spento l'eco). */
/*  Giro 12 (V11-1): si passa la coda dall Invio (codaUscita); e davanti all'eco, sulla sua riga, c'e il prompt di una shell (❯, $): non la colonna 0 dopo un a capo (nc, job,
 *  `read -p` che continuano la riga del prompt di segreto prima di ogni tasto) e non la riga del prompt di segreto stessa. */
const PROMPT_SULLA_RIGA = new RegExp(`(?:${PAROLE_DI_SEGRETO.join('|')})(?:[^\\n:\\uff1a?\\uff1f]{0,120}[:\\uff1a?\\uff1f]|\\s*>)`, 'iu');
export function ecoInFondo(uscita, battuti) {
  const b = String(battuti ?? '').trimEnd();
  const u = conBackspace(senzaAnsi(String(uscita ?? '').slice(-8192))).trimEnd();
  if (b === '' || !u.endsWith(b)) return false;
  const davanti = u.slice(0, u.length - b.length).split(/[\r\n]/u).at(-1).slice(-300);
  return davanti.trim() !== '' && !PROMPT_SULLA_RIGA.test(davanti.normalize('NFKC'));
}
/** Giro 8: lo STESSO prompt al massimo tante volte di fila (sudo da 3 tentativi); dalla successiva la riga si nasconde col segno
 *  `possibile-abuso` (PS1 finto). Mai in chiaro. */
export const NASCOSTE_DI_FILA_MASSIME = 3;
/** Giro 10 (V9-3): righe nascoste di fila con QUALSIASI prompt (lettere nel PS1, prompt alternati, read -s alternato); oltre, il
 *  segno `possibile-abuso`. 6 lascia passare sudo con due tentativi sbagliati piu passwd (5 prompt di fila). */
export const NASCOSTE_TOTALI_MASSIME = 6;

export function creaRigaKali({ massimo = RIGA_KALI_MASSIMA, nascosta = () => false } = {}) {
  let riga = [];
  let esc = '';
  let dopoCR = false;
  const storia = [];
  let indice = 0;

  function passa(testo) {
    const passi = [];
    const scrivi = (s) => { const u = passi.at(-1); if (u && u[0] === 'scrivi') u[1] += s; else passi.push(['scrivi', s]); };
    const rifiuta = (s) => passi.push(['rifiutato', s]);
    const invio = () => {
      const comando = riga.join('');
      /* nascosta(comando): false (comando), true, 'con-eco' o 'abuso' (giro 8: riga segreta col segno; mai nella storia) */
      const decisione = nascosta(comando);
      const segreta = decisione !== false && decisione !== undefined;
      passi.push(decisione !== false && decisione !== undefined ? ['voce', comando, decisione] : ['voce', comando]);
      scrivi('\r');
      if (!segreta && comando !== '' && storia.at(-1) !== comando) { storia.push(comando); if (storia.length > STORIA_MASSIMA) storia.shift(); }
      indice = storia.length; riga = [];
    };
    const richiama = (nuovoIndice) => {
      if (!storia.length) return;
      indice = Math.max(0, Math.min(storia.length, nuovoIndice));
      const testoStoria = indice < storia.length ? storia[indice] : '';
      riga = [...testoStoria];
      scrivi(`\x15${testoStoria}`);
    };
    const sequenza = (s) => {
      if (s === '\x1b[A' || s === '\x1bOA') richiama(indice - 1);
      else if (s === '\x1b[B' || s === '\x1bOB') richiama(indice + 1);
      else if (s === '\x1b[200~' || s === '\x1b[201~') { /* parentesi dell'incolla: si tolgono */ }
      else rifiuta(s);
    };
    for (const c of String(testo ?? '')) {
      if (esc) {
        esc += c;
        const p = esc.codePointAt(1);
        const completa = esc.length === 2 ? (c !== '[' && c !== 'O')
          : esc[1] === 'O' ? true
            : (p === 0x5b && /[\x40-\x7e]/u.test(c));
        if (completa) { sequenza(esc); esc = ''; } else if (esc.length >= ESC_MASSIMA) { rifiuta(esc); esc = ''; }
        continue;
      }
      const cr = dopoCR; dopoCR = false;
      if (c === '\x1b') { esc = c; continue; }
      if (c === '\r' || c === '\x0f') { invio(); dopoCR = c === '\r'; continue; }
      if (c === '\n') { if (!cr) invio(); continue; }
      if (c === '\x7f' || c === '\b') { if (riga.length) { riga.pop(); scrivi('\x7f'); } continue; }
      if (c === '\x15' || c === '\x03') { riga = []; indice = storia.length; scrivi(c); continue; }
      if (c === '\x04') { if (!riga.length) scrivi(c); else rifiuta(c); continue; }
      if (c === '\x1a' || c === '\x0c') { scrivi(c); continue; }
      const cp = c.codePointAt(0);
      if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) { rifiuta(c); continue; }
      if (riga.length >= massimo) { rifiuta(c); continue; }
      riga.push(c); scrivi(c);
    }
    return passi;
  }

  return { passa, get riga() { return riga.join(''); } };
}
