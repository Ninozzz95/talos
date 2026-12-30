/* GENERATED from harness-ui/src/risultato-per-lo-schermo.mjs by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:b5e90fbff745448a7a27845bca31cc376ee7ce59a18b0024a74ddfc59b7805cb */
/**
 * Il RISULTATO di un attrezzo (uscita di un comando, file letto) come si MOSTRA: coperto dalle forme di segreto del nucleo.
 * Solo lo schermo: il modello, il giornale e i file restano identici. È la logica del telefono (`mascheraRisultatoR4.ts`,
 * commit 732661400) portata qui, una volta sola, per il PC (copiata nella pagina da `genera-copie-segnalazione.mjs`) e per
 * chi vorrà usarla dal telefono com'è.
 *
 * Quale maschera: piena (`oscuraFormeDiSegreto`) per l'uscita di un comando, per un attrezzo che non si conosce e per un file
 * dal percorso segreto (`percorsoDaCoprire`); la maschera della prosa per il resto, perché un file di codice normale non si
 * riempia di falsi allarmi. Prima del nucleo si coprono i PEM aperti (un corpo di chiave che il nucleo non vede intero), e
 * prima di tutto si tolgono i colori ANSI SOLO se in mezzo c'è un segreto: altrimenti l'uscita resta com'era, colori compresi.
 */
import { oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa, SEGRETO_OSCURATO } from './forme-di-segreto.mjs';
import { percorsoDaCoprire } from './percorsi-segreti.mjs';

const ESCE_DA_UN_COMANDO = Object.freeze(['shell', 'prova', 'process_output', 'workflow_output', 'tool_call']);
const CAMPO_DEL_FILE = new Map([
  ['leggi', 'percorso'], ['scrivi', 'percorso'], ['file_edit', 'percorso'], ['elenca', 'percorso'], ['cerca', 'dentro'], ['view_image', 'path'],
  ['library_export', 'reference'], ['library_read', null], ['remote_device_send_file', 'path'], ['file_changes_undo', 'include'],
]);

function argomentiDi(grezzi) {
  if (grezzi !== null && typeof grezzi === 'object') return Array.isArray(grezzi) ? null : grezzi;
  try {
    const letti = JSON.parse(String(grezzi ?? ''));
    return letti !== null && typeof letti === 'object' && !Array.isArray(letti) ? letti : null;
  } catch {
    return null;
  }
}

const eDaCoprire = (valore) => typeof valore !== 'string' || valore.trim() === '' || percorsoDaCoprire(valore);

/** `conosciuto(nome)`: l'attrezzo è del catalogo? Senza, ogni nome fuori dalla mappa dei file vale «sconosciuto» (piena). */
function vuoleLaPiena(nome, grezzi, conosciuto) {
  if (ESCE_DA_UN_COMANDO.includes(nome) || !conosciuto(nome)) return true;
  const campo = CAMPO_DEL_FILE.get(nome);
  if (campo === undefined) return false;
  const argomenti = argomentiDi(grezzi);
  if (campo === null || argomenti === null) return true;
  const valore = argomenti[campo];
  if (nome === 'cerca' && argomenti.nome !== undefined && eDaCoprire(argomenti.nome)) return true;
  /* una ricerca senza cartella e un'immagine dal web non hanno un file: è il caso normale, non un percorso perso */
  if (valore === undefined && (nome === 'cerca' || (nome === 'view_image' && typeof argomenti.url === 'string'))) return false;
  return Array.isArray(valore) ? valore.length === 0 || valore.some(eDaCoprire) : eDaCoprire(valore);
}

/* I colori: CSI (`ESC [ … lettera`, anche nella forma a un byte 0x9b), OSC (`ESC ] … BEL/ST`) con un tetto, e le ESC corte. */
const ANSI = /(?:\x1b\[|\x9b)[0-?]{0,64}[ -/]{0,16}[@-~]|\x1b\][^\x07\x1b]{0,4096}(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/gu;

/**
 * La maschera di questo risultato. `opzioni.conosciuto`: funzione o insieme dei nomi del catalogo (il PC passa le chiavi di
 * `NOMI_UMANI_ATTREZZI`, il telefono la sua mappa).
 */
export function mascheraDelRisultato(nome, argomenti, { conosciuto = null } = {}) {
  const eConosciuto = typeof conosciuto === 'function' ? conosciuto
    : conosciuto instanceof Set ? (n) => conosciuto.has(n)
      : conosciuto && typeof conosciuto === 'object' ? (n) => Object.hasOwn(conosciuto, n) : () => false;
  const delNucleo = vuoleLaPiena(String(nome ?? ''), argomenti, eConosciuto) ? oscuraFormeDiSegreto : oscuraFormeDiSegretoNellaProsa;
  const coperto = (testo) => delNucleo(copriPemAperti(testo));
  return (testo) => {
    const t = String(testo ?? '');
    if (!t.includes('\x1b') && !t.includes('\x9b')) return coperto(t);
    const pulito = t.replace(ANSI, '');
    const fuori = coperto(pulito);
    return fuori === pulito ? t : fuori; // un segreto sotto i colori: esce pulito e coperto, i colori di quell'uscita si perdono
  };
}

const CORPO_PEM_MASSIMO = 65_536;
const RIGHE_VUOTE_MASSIME = 8;
const APRE_PEM = /-----BEGIN (?:[A-Z0-9]{1,20} ){0,3}PRIVATE KEY(?: BLOCK)?-----/gu;
const CHIUDE_PEM = /-----END (?:[A-Z0-9]{1,20} ){0,3}PRIVATE KEY(?: BLOCK)?-----/yu;
/* Una riga: l'a capo (vero, o scritto `\n` in un JSON), ciò che uno strumento le mette davanti (rientro, segno di diff, file, numero) e
   il corpo. Ogni ripetizione ha un tetto e si parte sempre dal punto esatto (`y`): una riga lunghissima si legge una volta sola. */
const A_CAPO = String.raw`(?:\r?\n|(?:\\{1,4}r)?\\{1,4}n)`;
const DAVANTI = String.raw`[ \t>|+\-]{0,64}(?:[^\s:]{1,300}?[:\-](?=\d))?(?:\d{1,9}[ \t]{0,8}[:|│→\-\t ])?[ \t]{0,64}`;
const FINE_RIGA = String.raw`[ \t]{0,8}(?=${A_CAPO}|["'\x60,]|$)`;
const RIGA_DEL_CORPO = new RegExp(`${A_CAPO}${DAVANTI}(?:[A-Za-z0-9+/]{16,${CORPO_PEM_MASSIMO}}={0,2}|[A-Za-z0-9+/]{1,15}(?:={1,2}|(?=${A_CAPO}${DAVANTI}-----END|$))|(?:Proc-Type|DEK-Info|Version|Comment|Hash|Charset): {0,4}[^\\r\\n\\\\]{0,200})${FINE_RIGA}`, 'yu');
const RIGA_VUOTA = new RegExp(`${A_CAPO}${DAVANTI}(?=${A_CAPO})`, 'yu');

function fineDelPem(testo, daQui) {
  const segno = testo.slice(daQui, daQui + CORPO_PEM_MASSIMO).indexOf('-----');
  if (segno !== -1) {
    CHIUDE_PEM.lastIndex = daQui + segno;
    if (CHIUDE_PEM.test(testo)) return CHIUDE_PEM.lastIndex;
  }
  let fine = daQui;
  let vuote = 0;
  for (let punto = daQui; vuote < RIGHE_VUOTE_MASSIME;) {
    RIGA_DEL_CORPO.lastIndex = RIGA_VUOTA.lastIndex = punto;
    if (RIGA_DEL_CORPO.test(testo)) {
      fine = punto = RIGA_DEL_CORPO.lastIndex;
      vuote = 0;
    } else if (RIGA_VUOTA.test(testo)) {
      punto = RIGA_VUOTA.lastIndex;
      vuote += 1;
    } else break;
  }
  return fine;
}

/** Un PEM privato con il corpo dietro (chiuso o tagliato) diventa `[redacted]` per intero; il solo titolo lo decide il nucleo. */
export function copriPemAperti(testo) {
  let uscita = '';
  let fatto = 0;
  for (const trovato of testo.matchAll(APRE_PEM)) {
    if (trovato.index < fatto) continue;
    const dopoIlTitolo = trovato.index + trovato[0].length;
    const fine = fineDelPem(testo, dopoIlTitolo);
    if (fine === dopoIlTitolo) continue; // solo il titolo, dentro un codice: decide il nucleo
    uscita += testo.slice(fatto, trovato.index) + SEGRETO_OSCURATO;
    fatto = fine;
  }
  return copriCorpiSenzaTitolo(uscita + testo.slice(fatto));
}

/* Il CORPO di una chiave senza il suo titolo (`tail -20 id_rsa`, `sed -n 2,30p id_rsa`): se un `-----END … PRIVATE KEY-----` resta da
   solo, si coprono all indietro le righe del corpo che lo precedono, con le stesse righe di `fineDelPem`. Senza END niente: il base64 di
   un immagine resta com è. Ogni END guarda indietro al più fino al tetto del corpo e mai oltre l END precedente: lineare. */
const CHIUDE_PEM_TUTTI = /-----END (?:[A-Z0-9]{1,20} ){0,3}PRIVATE KEY(?: BLOCK)?-----/gu;
const A_CAPO_TUTTI = new RegExp(A_CAPO, 'gu');
const SOLO_DAVANTI = new RegExp(`^${DAVANTI}$`, 'u');
const CODA_DI_BASE64 = /(?:^|["'\s=:>])([A-Za-z0-9+/]{16,}={0,2})[ \t]{0,8}$/u;
function copriCorpiSenzaTitolo(testo) {
  if (!testo.includes('-----END ')) return testo;
  let uscita = '';
  let fatto = 0;
  for (const trovato of testo.matchAll(CHIUDE_PEM_TUTTI)) {
    const da = Math.max(fatto, trovato.index - CORPO_PEM_MASSIMO);
    const capi = [];
    for (const c of testo.slice(da, trovato.index).matchAll(A_CAPO_TUTTI)) capi.push({ inizio: da + c.index, fine: da + c.index + c[0].length });
    const ultimo = capi.length - 1;
    if (ultimo < 0 || !SOLO_DAVANTI.test(testo.slice(capi[ultimo].fine, trovato.index))) continue;
    let corpo = -1;
    for (let k = ultimo; k >= 0; k -= 1) {
      const fineRiga = capi[k].inizio;
      let ok;
      if (k > 0) {
        RIGA_DEL_CORPO.lastIndex = capi[k - 1].inizio;
        ok = RIGA_DEL_CORPO.test(testo) && RIGA_DEL_CORPO.lastIndex === fineRiga;
      } else {
        const riga = `\n${testo.slice(da, fineRiga)}`; // la prima riga della finestra: un a capo finto davanti
        RIGA_DEL_CORPO.lastIndex = 0;
        ok = da === 0 || da === fatto ? RIGA_DEL_CORPO.test(`${riga}${testo.slice(fineRiga, fineRiga + 80)}`) && RIGA_DEL_CORPO.lastIndex === riga.length : false;
      }
      if (!ok) { // la riga più in alto può avere davanti una chiave JSON o un nome (`{"out":"MIIE…`): si copre il suo pezzo di base64
        const riga = testo.slice(k > 0 ? capi[k - 1].fine : da, fineRiga);
        const coda = CODA_DI_BASE64.exec(riga.slice(-CORPO_PEM_MASSIMO));
        if (coda !== null && corpo !== -1) corpo = fineRiga - coda[1].length;
        break;
      }
      corpo = k > 0 ? capi[k - 1].fine : da;
    }
    if (corpo === -1) continue;
    uscita += testo.slice(fatto, corpo) + SEGRETO_OSCURATO;
    fatto = trovato.index + trovato[0].length;
  }
  return uscita + testo.slice(fatto);
}

export const CARATTERI_ESITO = 120_000;
const MARGINE = 20_000;

/**
 * Le prime `quanteRighe` righe (al massimo `caratteri`) del testo, coperte PRIMA del taglio: si maschera con un margine dopo il
 * bordo, così un segreto spezzato dal taglio si riconosce intero e il bordo non ne lascia uscire la testa.
 */
export function mostraCoperto(testo, quanteRighe, maschera, { caratteri = CARATTERI_ESITO } = {}) {
  const t = String(testo ?? '');
  let righe = 1;
  let taglio = t.length;
  for (let i = t.indexOf('\n'); i !== -1; i = t.indexOf('\n', i + 1)) {
    if (righe === quanteRighe) taglio = i;
    righe += 1;
  }
  const fermoAiCaratteri = taglio > caratteri;
  if (fermoAiCaratteri) taglio = caratteri - (/[\uD800-\uDBFF]/u.test(t.charAt(caratteri - 1)) ? 1 : 0);
  const conMargine = maschera(t.slice(0, taglio + MARGINE));
  if (taglio === t.length) return { testo: conMargine, righe, fermoAiCaratteri };
  const senza = maschera(t.slice(0, taglio));
  return { testo: conMargine.startsWith(senza) ? senza : finoAlSegretoDelBordo(conMargine, senza), righe, fermoAiCaratteri };
}

function finoAlSegretoDelBordo(conMargine, senza) {
  let uguali = 0;
  while (uguali < senza.length && conMargine[uguali] === senza[uguali]) uguali += 1;
  const segno = conMargine.lastIndexOf(SEGRETO_OSCURATO, uguali);
  if (segno !== -1 && segno + SEGRETO_OSCURATO.length >= uguali) uguali = segno;
  return conMargine.slice(0, uguali) + SEGRETO_OSCURATO;
}

/* ---- Le chiamate dello schermo del PC (chat, Processi, Terminale dell'agente): qui la logica, là solo la chiamata. ---- */

const CHIUDE_PEM_OVUNQUE = /-----END (?:[A-Z0-9]{1,20} ){0,3}PRIVATE KEY(?: BLOCK)?-----/u;

/** Dove può cominciare un pezzo del testo senza lasciare il corpo di un PEM privato senza il suo titolo: se prima di
    `inizio` c'è un titolo non ancora chiuso (entro il tetto del corpo), il pezzo comincia dal titolo. */
function inizioSicuro(testo, inizio) {
  if (inizio <= 0) return 0;
  const da = Math.max(0, inizio - CORPO_PEM_MASSIMO);
  const prima = testo.slice(da, inizio);
  let aperto = -1;
  for (const trovato of prima.matchAll(APRE_PEM)) aperto = trovato.index;
  if (aperto === -1 || CHIUDE_PEM_OVUNQUE.test(prima.slice(aperto))) return inizio;
  return da + aperto;
}

/** La maschera di un attrezzo della chat dal suo `info` (nome e argomenti grezzi). */
export const mascheraDellAttrezzo = (info, conosciuto) => mascheraDelRisultato(info?.nome, info?.argomenti, { conosciuto });

/** L'esito come lo legge la chat: coperto PRIMA del taglio a `caratteri`. */
export const esitoCoperto = (testo, maschera, caratteri) => mostraCoperto(testo, Infinity, maschera, { caratteri }).testo;

/** Le prime `righe` righe, coperte prima del taglio: il testo, le righe in tutto e quante restano fuori. */
export function righeCoperte(testo, righe, maschera) {
  const fuori = mostraCoperto(testo, righe, maschera, { caratteri: Infinity });
  return { testo: fuori.testo, totale: fuori.righe, nascoste: Math.max(0, fuori.righe - righe) };
}

/** Gli ultimi `caratteri` del testo, coperti con un margine prima del bordo (e mai un corpo di PEM senza il titolo). */
export function codaCoperta(testo, caratteri, maschera) {
  const t = String(testo ?? '');
  if (t.length <= caratteri) return maschera(t);
  return maschera(t.slice(inizioSicuro(t, t.length - caratteri - MARGINE))).slice(-caratteri);
}

export const RIGHE_DI_MARGINE_VIVO = 200;
/* 0.2.10 (rilettura avversaria): il tetto in caratteri del testo vivo. Senza, un uscita senza a capo (una barra di pip, npm, curl che
   riscrive la riga con `\r`) si teneva tutta e la si ricopriva a ogni pezzo: 1 MB a pezzi da 4 KB costava 3,4 s. Si tiene la coda di
   `caratteri` più un margine, si scarta la prima parola spezzata dal taglio, e si copre con il margine (come `codaCoperta`). */
export const CARATTERI_VIVI = 8_000;
const MARGINE_VIVO = 4_000;
/** Una parola ancora aperta in coda al testo vivo, da questa lunghezza in su, aspetta uno spazio o un a capo: un segreto a metà non
    si vede (sotto gli 8 caratteri nessun valore è un segreto, `valoreCheSembraUnSegreto`). La fine dell uscita è il risultato, intero. */
const PAROLA_APERTA = 8;
const SPAZIO = /\s/u;

/**
 * L'uscita VIVA che arriva a pezzi: si tiene il testo GREZZO accumulato (le ultime `righe` più un margine, al più `caratteri` più un
 * margine, e il titolo di un PEM ancora aperto), così un segreto spezzato fra due pezzi si copre intero; si mostra con `codaVivaCoperta`.
 * Anche `\r` chiude una riga. Il costo è il tetto, non il testo arrivato.
 */
export function trattieniVivo(accumulato, righe, { caratteri = CARATTERI_VIVI } = {}) {
  const t = String(accumulato ?? '');
  const tetto = caratteri + MARGINE_VIVO;
  const fondo = Math.max(0, t.length - tetto);
  let inizio = -1;
  const servono = righe + RIGHE_DI_MARGINE_VIVO;
  for (let i = Number.isFinite(servono) ? t.length - 1 : -1, contate = 0; i >= fondo && contate < servono; i -= 1) { // senza righe: solo il tetto
    const c = t.charCodeAt(i);
    if (c === 10 || (c === 13 && t.charCodeAt(i + 1) !== 10)) {
      contate += 1;
      if (contate === servono) inizio = i + 1;
    }
  }
  if (inizio === -1) {
    if (fondo === 0) return t;
    inizio = fondo;
    let j = inizio;
    while (j < t.length && j < inizio + MARGINE_VIVO && !SPAZIO.test(t[j])) j += 1; // la prima parola spezzata dal taglio se ne va
    if (j < t.length && j < inizio + MARGINE_VIVO) inizio = j;
  }
  return t.slice(inizioSicuro(t, inizio));
}

/** Le ultime `righe` righe dell'uscita viva (al più `caratteri`), coperte sul testo accumulato intero (mai pezzo per pezzo), senza
    l'ultima parola lunga ancora aperta. */
export function codaVivaCoperta(grezzo, righe, maschera, { caratteri = CARATTERI_VIVI } = {}) {
  const g = String(grezzo ?? '');
  let i = g.length;
  while (i > 0 && !SPAZIO.test(g[i - 1])) i -= 1;
  let t = maschera(g.length - i >= PAROLA_APERTA ? g.slice(0, i) : g);
  if (t.length > caratteri) t = t.slice(-caratteri);
  const finale = t.endsWith('\n');
  const parti = (finale ? t.slice(0, -1) : t).split('\n');
  return parti.length <= righe ? t : `${parti.slice(-righe).join('\n')}${finale ? '\n' : ''}`;
}
