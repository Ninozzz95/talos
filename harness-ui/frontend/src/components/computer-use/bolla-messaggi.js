/*
 * FE-072 (Desktop 05/11 17:09): il canale della bolla e il lettore dei suoi messaggi, senza dipendenze. Il segno (una finestra per schermo) li importa da qui e non
 * dal protocollo della bolla, che porta con sé la pillola e le traduzioni di tutta l'app: 1,56 MB minificato per disegnare un cursore. `bolla-protocollo.js` li riesporta.
 * ⛔ Si legge per forma, come ogni ingresso: ciò che non è riconosciuto si scarta.
 */
export const CANALE_BOLLA = 'talos-bolla';
/** L'indirizzo che `setWindowOpenHandler` del guscio riconosce, nega, e usa per portare davanti la finestra principale: stessa forma di `azioneAggiornamenti`. */
export const INDIRIZZO_PORTA_DAVANTI = 'talos-bolla:porta-davanti';
/** FE-074: la pagina del segno chiede con `window.open` la posizione vera del mouse; il guscio nega e risponde con `segno-ripiego` (`segno-finestra.mjs`). */
export const INDIRIZZO_RIPIEGO = 'talos-segno:ripiego';
/** Giro 5 della bolla (owner 14/11): il battito della pagina del segno, DOPO il disegno, ogni MS_BATTITO; il guscio nega e lo conta (`segno-finestra.mjs`,
    stessi valori). Senza battito il guscio rimette il cursore dell'aiutante. */
export const INDIRIZZO_BATTITO = 'talos-segno:battito';
/** Riga 311, giro 4: il mouse entra ed esce dalla X della pillola (`segno-finestra.mjs`, stessi valori): solo sopra la X la finestra del segno prende il clic. */
export const INDIRIZZO_X_SOPRA = 'talos-segno:x-sopra';
export const INDIRIZZO_X_FUORI = 'talos-segno:x-fuori';
export const MS_BATTITO = 500;

const EVENTI = new Set(['talos.computer-use-passo', 'talos.computer-use-annuncio', 'talos.computer-use-guarda', 'talos.computer-use-pausa', 'talos.computer-use-fermato', 'talos.computer-use-esito', 'talos.computer-use-protezione', 'talos.computer-use-permessi', 'talos.computer-use-tela']); // riga 311: la tela
/* reperto 2 (13/11): 'domanda' è la carta del computer use com'è nella chat, con le sue scelte (`ponte-bolla.js`, `cartaComputerUse`) */
const PORTE = new Set(['consenso', 'conferma', 'conferme', 'mano', 'domanda']);
const DI_RIPRESA = new Set(['sessione', 'evento', 'domanda']);
const testoPieno = (x) => typeof x === 'string' && x !== '';
/** Reperto 17 (13/11): il movimento ridotto della persona = il sistema lo chiede O «Riduci movimento» di TALOS è acceso (Claude Code, CHANGELOG.md:1081). */
export const motoRidottoDa = ({ impostazioni = null, mediaRidotto = false } = {}) => mediaRidotto === true || impostazioni?.appearance?.reducedMotion === true;
const oggetto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Il messaggio dalla pagina principale, o `null` se la forma non è nota. */
const MOTIVI_SEGNO = new Set(['windows-vecchio', 'protezione']);
export function leggiMessaggio(m) {
  if (!oggetto(m)) return null;
  if (m.tipo === 'evento') return oggetto(m.evento) && EVENTI.has(m.evento.name) && oggetto(m.evento.value) ? { tipo: 'evento', evento: { name: m.evento.name, value: m.evento.value } } : null;
  if (m.tipo === 'domanda') return testoPieno(m.id) && PORTE.has(m.porta) && oggetto(m.dati) ? { tipo: 'domanda', id: m.id, porta: m.porta, dati: m.dati } : null;
  if (m.tipo === 'chiudi-domanda') return testoPieno(m.id) ? { tipo: 'chiudi-domanda', id: m.id } : null;
  if (m.tipo === 'sessione') return testoPieno(m.sessionId) ? { tipo: 'sessione', sessionId: m.sessionId } : null;
  /* La bolla nata a metà di un compito (`ripresa-bolla.js`): i messaggi di prima, riletti uno per uno. Mai annidata; il segno la ignora (`riduciSegno` vuole `evento`). */
  if (m.tipo === 'ripresa') return Array.isArray(m.messaggi) ? { tipo: 'ripresa', messaggi: m.messaggi.slice(0, 5).map((x) => (DI_RIPRESA.has(x?.tipo) ? leggiMessaggio(x) : null)).filter(Boolean) } : null;
  /* FE-073: il guscio dice che su questo Windows il segno non si disegna (`windows-vecchio`), o che Windows ha rifiutato di tenerlo fuori dalle foto dello schermo
     (`protezione`, segno-finestra.mjs MESSAGGIO_SENZA_PROTEZIONE). Arriva solo dalla finestra stessa (`bolla.js`), mai dal canale. Un altro motivo si scarta. */
  if (m.tipo === 'segno-assente') return MOTIVI_SEGNO.has(m.motivo) ? { tipo: 'segno-assente', motivo: m.motivo } : null;
  return null;
}
