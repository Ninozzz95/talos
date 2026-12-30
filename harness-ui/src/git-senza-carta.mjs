/*
 * Decisione dell'owner del 20/12/2026 («Permessi in accesso completo», gruppi 1 e 2): con TUTTA la catena in accesso completo i ganci e
 *   la configurazione di git, e i file dell'uso del computer, si cambiano senza carta. Al posto della carta la chat riceve UN avviso, a
 *   cosa fatta: che cosa è cambiato, dove, e per git «Annulla», solo se il contenuto di prima è stato conservato davvero.
 * Supera, solo per l'accesso completo: 09/11/2026 (registro riga 46, decisione 7c) e 374 giro 8 (decisioni 323 e 370).
 *
 * Come fanno gli altri: Claude Code in `bypassPermissions` scrive i percorsi protetti senza domanda; Codex con `DangerFullAccess` non ha
 *   percorsi protetti. Nessuno dei due mostra un avviso con l'annulla: qui sì.
 *
 * Le copie di prima stanno SOLO in memoria, mai su disco: `.git/config` può contenere una credenziale nell'indirizzo del deposito. Dopo un
 *   riavvio non ci sono più, e il pulsante non si mostra (`disponibile`). «Annulla» rimette solo se il file è ancora come l'azione l'ha
 *   lasciato: un cambio venuto dopo, della persona o di altri, non si copre mai.
 */
import { randomUUID } from 'node:crypto';
import { chmodSync, lstatSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { SEGRETO_OSCURATO, nomeDiCampoSegreto, oscuraPerStruttura } from './forme-di-segreto.mjs';
import { scrittureDelComando } from './kernel/scritture-della-shell.mjs';
import { eGancioOConfigurazioneDiGit } from './path-policy.mjs';
import { percorsoVero } from './vero-percorso.mjs';

export const EVENTO_SENZA_CARTA = 'talos.senza-carta';
export const SCHEMA_ANNULLA_GIT = /^git-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
export const TETTI = Object.freeze({ file: 64, byte: 1_048_576, copie: 100, byteInTutto: 16_777_216 });

const ASSENTE = Object.freeze({ tipo: 'assente' });
/** Il file com'è: il contenuto se è un file normale entro il tetto; altrimenti solo una firma, che dice se è cambiato ma non lo rimette. */
function foto(percorso, resto = TETTI.byte) {
  let s;
  try { s = lstatSync(percorso); } catch (e) { return e?.code === 'ENOENT' || e?.code === 'ENOTDIR' ? ASSENTE : { tipo: 'ignoto', firma: String(e?.code) }; }
  if (s.isDirectory()) return ASSENTE;
  if (!s.isFile() || s.size > resto) return { tipo: 'ignoto', firma: `${s.size}:${s.mtimeMs}:${s.ino}` };
  try { return { tipo: 'file', byte: readFileSync(percorso), modo: s.mode & 0o777 }; } catch (e) { return { tipo: 'ignoto', firma: String(e?.code) }; }
}
const uguali = (a, b) => a.tipo === b.tipo && (a.tipo === 'assente' || (a.tipo === 'file' ? a.modo === b.modo && a.byte.equals(b.byte) : a.firma === b.firma));

/** Il percorso vero, anche di un file che non c'è ancora (la sua cartella vera e il nome), coi nomi 8.3 per esteso: due scritture dello stesso file sono una. */
function vero(percorso) {
  try { return percorsoVero(percorso); } catch { /* non c'è ancora */ }
  const sopra = dirname(percorso);
  return sopra === percorso ? percorso : join(vero(sopra), basename(percorso));
}

/** Le cartelle di git di `cartella`: quella del deposito (o della copia di lavoro) e quella comune. */
function cartelleDiGit(cartella) {
  for (let qui = resolve(cartella); ; qui = dirname(qui)) {
    const punto = join(qui, '.git');
    let s = null;
    try { s = lstatSync(punto); } catch { /* più su */ }
    if (s?.isDirectory()) return { puntatore: null, cartelle: [punto] };
    if (s?.isFile() && s.size < 4_096) {
      const gitdir = /^gitdir:\s*(.+?)\s*$/mu.exec(readFileSync(punto, 'utf8'))?.[1];
      if (!gitdir) return { puntatore: punto, cartelle: [] };
      const sua = resolve(qui, gitdir);
      let comune = null;
      try { comune = resolve(sua, readFileSync(join(sua, 'commondir'), 'utf8').trim()); } catch { /* un sottomodulo non ce l'ha */ }
      return { puntatore: punto, cartelle: comune && comune !== sua ? [sua, comune] : [sua] };
    }
    if (dirname(qui) === qui) return { puntatore: null, cartelle: [] };
  }
}

/** I percorsi di git che un comando può cambiare: quelli del deposito della conversazione e quelli che il comando nomina. In `ganci` le
    cartelle dei ganci guardate: un file che compare lì è nuovo; uno che compare altrove può essere vecchio e non ancora visto. */
function percorsiDiGit(cartella, comando, ganci = new Set()) {
  const tutti = new Set();
  try {
    const { puntatore, cartelle } = cartelleDiGit(vero(cartella));
    if (puntatore) tutti.add(puntatore);
    for (const c of cartelle.map(vero)) {
      for (const nome of ['config', 'config.worktree', 'commondir']) tutti.add(join(c, nome));
      ganci.add(join(c, 'hooks'));
      try {
        if (lstatSync(join(c, 'hooks')).isDirectory()) for (const nome of readdirSync(join(c, 'hooks'))) if (!nome.endsWith('.sample')) tutti.add(join(c, 'hooks', nome));
      } catch { /* senza ganci */ }
    }
  } catch { /* quello che si legge basta: il resto non avrà «Annulla» */ }
  try {
    for (const b of scrittureDelComando(comando, { cartella }).bersagli) {
      for (const p of [b.percorso, ...(b.cartella ? [join(b.percorso, 'config')] : [])]) if (typeof p === 'string' && eGancioOConfigurazioneDiGit(cartella, p)) tutti.add(vero(p));
    }
  } catch { /* come sopra */ }
  return [...tutti];
}

function fotografa(percorsi) {
  const mappa = new Map();
  let resto = TETTI.byte;
  for (const p of percorsi) {
    const f = foto(p, mappa.size < TETTI.file ? resto : -1);
    if (f.tipo === 'file') resto -= f.byte.length;
    mappa.set(p, f);
  }
  return mappa;
}

const nomeDaMostrare = (cartella, percorso) => {
  const r = relative(vero(cartella), percorso);
  return (r && !r.startsWith('..') && !isAbsolute(r) ? r : percorso).replaceAll('\\', '/');
};

/** Un comando che fa SOLO questo: `git config …` con qualunque chiave, o `echo`/`printf` in un file di git. Con altro accanto (`&&`, `|`)
    decide la regola di sempre. Elenco di ciò che è AMMESSO: parole semplici e stringhe che bash, PowerShell e cmd chiudono nello stesso
    punto. Tutto il resto tiene la carta: la barra prima di una virgoletta (`"x\"` per bash è ancora aperta), backtick, `$ % ! ^ & | < >`,
    controlli, a capo, e spazi, trattini e virgolette Unicode (tutti i SEGNI_CHE_LE_SHELL_LEGGONO_DIVERSI fuori dall'ASCII). Delle lettere
    solo maiuscole e minuscole: altre (U+02BA, U+01C0, 表) nelle codifiche vecchie di Windows diventano una virgoletta, `|` o una barra. */
const LETTERE = String.raw`\p{Lu}\p{Ll}\d_`;
const BARRA = String.raw`\\(?=\.?[${LETTERE}])`; // senza virgolette: `C:\a\.git` sì, `.\./` no (per bash è `../`)
const NUDA = String.raw`(?:[${LETTERE}./~:+=\-]|${BARRA})(?:[${LETTERE}./~:+=@,\-]|${BARRA})*`;
const DENTRO = String.raw`[${LETTERE} ./~:+=@,#;()\[\]\{\}*?\-]`;
const PEZZO = String.raw`(?:"(?:${DENTRO}|'|\\(?!"))*"|'(?:${DENTRO}|\\(?!'))*'|${NUDA})`;
const SOLO_GIT_CONFIG = new RegExp(String.raw`^[ \t]*git(?:\.exe)?[ \t]+config(?:[ \t]+${PEZZO})+[ \t]*$`, 'u');
const SOLO_ECHO_IN_UN_FILE = new RegExp(String.raw`^[ \t]*(?:echo|printf)(?:[ \t]+${PEZZO})+[ \t]*>{1,2}[ \t]*(${PEZZO})[ \t]*$`, 'u');
/** `'config'`: si copre così com'è, `--global` compreso. `'scrittura'`: chi chiama guarda ancora dove scrive. `null`: regola di sempre.
    `--edit` apre un programma: fuori. */
export function soloGitSenzaAltro(cartella, comando) {
  const testo = String(comando ?? '');
  if (testo.length > 4_096) return null;
  if (SOLO_GIT_CONFIG.test(testo)) {
    const opzioni = testo.split(/[ \t]+/u).map((p) => p.replace(/["'\\]/gu, '')); // bash toglie la barra: `--\edit` è `--edit`
    if (opzioni.some((p) => /^(?:-[^-\s]*e|--ed|edit$)/iu.test(p))) return null;
    return opzioni.some((p) => /^(?:-[^-\s]*f|--fi)/u.test(p)) ? 'scrittura' : 'config'; // `--file` può puntare fuori dal progetto
  }
  const dove = SOLO_ECHO_IN_UN_FILE.exec(testo)?.[1].replace(/^(["'])(.*)\1$/u, '$2');
  return dove && !/[*?[\]]/u.test(dove) && eGancioOConfigurazioneDiGit(cartella, dove) ? 'scrittura' : null;
}

/** Il comando per l'avviso. Oltre alle forme note si oscura tutto ciò che in un indirizzo sta prima di `@`, e il valore di una chiave che
    porta segreti (`user.password X`, `-c http.extraHeader=X`), fino alla fine di quel comando. Nel dubbio si oscura. */
function comandoDaMostrare(comando) {
  let nascondi = false;
  return oscuraPerStruttura({ testo: comando }).testo.replace(/[&|;\r\n]|(?:"[^"]*"|'[^']*'|[^\s&|;])+/gu, (p) => {
    if (/^[&|;\r\n]/u.test(p)) { nascondi = false; return p; }
    if (nascondi) return SEGRETO_OSCURATO;
    const chiave = p.split('=', 1)[0];
    const nome = chiave.slice(chiave.lastIndexOf('.') + 1).replace(/["']/gu, '');
    const segreta = /.\../su.test(chiave) && (/pass|token|secret|header/iu.test(nome) || nomeDiCampoSegreto(nome));
    if (segreta && chiave !== p) return `${chiave}=${SEGRETO_OSCURATO}`;
    nascondi = segreta;
    const [inizio, fine] = [p.indexOf('://'), p.lastIndexOf('@')];
    return (inizio >= 0 && fine > inizio ? `${p.slice(0, inizio + 3)}${SEGRETO_OSCURATO}${p.slice(fine)}` : p)
      .replace(/(extraheader\s*=\s*)[^\r\n"']+/giu, `$1${SEGRETO_OSCURATO}`);
  });
}

/**
 * `trasmetti(voce, valore)` manda l'evento durevole; `chatDi(voce)` dice le chat che lo mostrano (quella dell'azione e la principale);
 * `voceDi(sessionId)` ritrova una chat all'annulla.
 */
export function creaGitSenzaCarta({ orologio = () => new Date(), nuovoId = randomUUID, trasmetti = async () => {}, chatDi = (voce) => [voce], voceDi = () => null } = {}) {
  const inCorso = new WeakMap(); // voce → la fotografia dell'azione in corso
  const copie = new Map(); // id → { sessioni, file: [{ percorso, nome, prima, dopo }], byte }

  function conserva(id, valore) {
    copie.set(id, valore);
    let byte = 0;
    for (const c of copie.values()) byte += c.byte;
    for (const [vecchio, c] of copie) {
      if (copie.size <= TETTI.copie && byte <= TETTI.byteInTutto) break;
      copie.delete(vecchio); byte -= c.byte;
    }
  }
  function trova(sessionId, id) {
    const c = copie.get(id);
    return c?.sessioni.includes(sessionId) ? c : null;
  }

  return {
    /** Prima di un'azione che in accesso completo passa senza carta. Non lancia mai: senza fotografia non c'è «Annulla», e basta. */
    prima(voce, { genere, percorso = null, comando = null }) {
      const ganci = new Set();
      let vista = new Map();
      try { vista = fotografa(comando === null ? [vero(resolve(voce.cartella, percorso))] : percorsiDiGit(voce.cartella, comando, ganci)); } catch { /* vedi sopra */ }
      inCorso.set(voce, { genere, comando, cartella: voce.cartella, ganci, foto: vista });
    },
    dimentica(voce) { inCorso.delete(voce); },
    /** A fine attrezzo: l'avviso in chat. Un errore qui non ferma mai l'azione, che è già fatta. */
    async avvisa(voce, esito) {
      try {
        const chat = [...new Set(chatDi(voce))];
        const valore = this.dopo(voce, esito, chat.map((v) => v.sessionId));
        if (valore) for (const v of chat) await trasmetti(v, valore);
      } catch { /* manca l'avviso, non il lavoro */ }
    },
    /** Dopo: il valore dell'avviso per la chat, o `null` se non è successo niente. `sessioni`: le chat che lo mostrano. */
    dopo(voce, esito, sessioni) {
      const c = inCorso.get(voce);
      if (!c) return null;
      inCorso.delete(voce);
      const comparsi = c.comando === null ? [] : percorsiDiGit(c.cartella, c.comando).filter((p) => c.ganci.has(dirname(p)));
      const adesso = fotografa(new Set([...c.foto.keys(), ...comparsi]));
      const cambiati = [];
      for (const [percorso, dopo] of adesso) {
        const prima = c.foto.get(percorso) ?? ASSENTE;
        if (!uguali(prima, dopo)) cambiati.push({ percorso, nome: nomeDaMostrare(c.cartella, percorso), prima, dopo });
      }
      if (cambiati.length === 0 && (c.comando === null || /^REFUSED\b/u.test(String(esito ?? '')))) return null;
      const idAvviso = `git-${nuovoId()}`;
      const annulla = c.genere === 'git' && cambiati.length > 0 && cambiati.every((f) => f.prima.tipo !== 'ignoto' && f.dopo.tipo !== 'ignoto' && vero(f.percorso) === f.percorso);
      if (annulla) conserva(idAvviso, { sessioni, file: cambiati, byte: cambiati.reduce((n, f) => n + (f.prima.byte?.length ?? 0) + (f.dopo.byte?.length ?? 0), 0) });
      const file = cambiati.map((f) => f.nome);
      return {
        idAvviso, genere: c.genere, file, at: orologio().toISOString(),
        ...(c.comando === null ? {} : { comando: comandoDaMostrare(c.comando) }),
        ...(annulla ? { annulla: idAvviso } : {}),
        testo: `Full access: ${c.genere === 'git' ? 'git hooks or configuration' : 'computer use files'} changed without asking${file.length > 0 ? ` (${file.join(', ')})` : ''}.`,
      };
    },
    /** Per il pulsante: le copie ci sono ancora? */
    disponibile(sessionId, id) { return { ok: true, disponibile: trova(sessionId, id) !== null }; },
    /** Rimette tutto o niente. `{ ok, file }`, oppure `{ ok: false, perche: 'copia-assente' | 'cambiato-dopo' | 'non-scritto' }`. */
    async annulla(sessionId, id) {
      const c = trova(sessionId, id);
      if (!c) return { ok: false, perche: 'copia-assente' };
      if (!c.file.every((f) => vero(f.percorso) === f.percorso && uguali(foto(f.percorso, Infinity), f.dopo))) return { ok: false, perche: 'cambiato-dopo' };
      const scritti = [];
      try {
        for (const f of c.file) { scritti.push(f); rimetti(f.percorso, f.prima); }
      } catch {
        for (const f of scritti) try { rimetti(f.percorso, f.dopo); } catch { /* la prossima prova dirà «cambiato dopo» */ }
        return { ok: false, perche: 'non-scritto' };
      }
      copie.delete(id);
      const file = c.file.map((f) => f.nome);
      for (const v of c.sessioni.map(voceDi).filter(Boolean)) {
        try { await trasmetti(v, { idAvviso: id, genere: 'git', file, annullato: true, at: orologio().toISOString(), testo: `Undone by the person: ${file.join(', ')}.` }); } catch { /* il file è già com'era */ }
      }
      return { ok: true, file };
    },
  };
}
function rimetti(percorso, stato) {
  if (stato.tipo === 'file') {
    writeFileSync(percorso, stato.byte, { mode: stato.modo });
    if ((lstatSync(percorso).mode & 0o777) !== stato.modo) chmodSync(percorso, stato.modo); // Mac e Linux: `mode` qui sopra vale solo per un file nuovo
  } else try { unlinkSync(percorso); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
}
