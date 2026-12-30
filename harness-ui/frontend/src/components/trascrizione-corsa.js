/*
 * Cura 029 (chat «ciao-27», giudice 19/12/2026) — gli eventi DELLA CORSA nel trascritto esportato (`costruisciTrascrizioneMarkdown`,
 * legacy/app.js, li chiede qui prima del suo switch). Prima la fermata a richiesta usciva come «⛔ ERRORE [fermato]: ⛔ stopped on
 * request: …», in inglese col doppio ⛔, anche quando la persona aveva solo reindirizzato il giro; le domande alla persona, le sue
 * risposte, i comandi in sottofondo e il reindirizzamento uscivano come «Evento non riconosciuto» col JSON grezzo (105 nella chat).
 *
 * Ritorna `null` (l esportatore fa come prima), `{ righe }` o `{ omesso: true }` (fuori, e si conta in fondo).
 * ⛔ Sicurezza: il comando in sottofondo esce con la maschera della riga dell attrezzo (`oscuraPerStruttura`, come
 * `sfondo-per-lo-schermo.mjs`); i testi liberi delle righe nuove con `oscuraFormeDiSegretoNellaProsa`. Mai un segreto in chiaro.
 * Concorrenti: Claude Code dice l interruzione come «Interrupted», mai come errore (CHANGELOG.md:635); Codex la manda come evento a
 * parte, `TurnAborted` (codex-rs/protocol/src/protocol.rs:1731).
 */
import { t } from './lingua.js';
import { puntoNellaLingua } from './errori.js';
import { FERMATA_DEL_KERNEL } from './coda-messaggi.js';
import { spanDiCodice } from './trascrizione-eventi-interni.js';
import { oscuraPerStruttura, oscuraFormeDiSegretoNellaProsa } from '../condivisi/forme-di-segreto.mjs';

/* Contabilità e fasi senza una riga da leggere: fuori dal documento, contati nella riga in fondo. */
export const EVENTI_DELLA_CORSA_OMESSI = Object.freeze(['talos.cache-ricominciata', 'talos.impostazioni-sessione', 'talos.fornitore-evitato',
  'talos.blocco.versione', 'talos.plan', 'talos.allegati-legati', 'talos.permesso-aperto']);

const prosa = (testo) => oscuraFormeDiSegretoNellaProsa(String(testo ?? '').trim());
const comandoCoperto = (comando) => (typeof comando === 'string' && comando.trim() ? oscuraPerStruttura({ command: comando.trim() }).command : null);

/** La fermata a richiesta: «Reindirizzato» se la persona aveva chiesto un reindirizzamento ancora aperto, altrimenti «Fermato». */
function rigaDellaFermata(evento, contesto) {
  const m = FERMATA_DEL_KERNEL.exec(String(evento.message ?? '').split('\n')[0].trim());
  if (!m) return null;
  const tipo = contesto.reindirizzamentoAperto ? 'reindirizzato' : 'fermato';
  contesto.reindirizzamentoAperto = false;
  const frase = m[2] ? t(`trascritto.${tipo}A`, { punto: puntoNellaLingua(m[2]) }) : t(`trascritto.${tipo}`);
  return { righe: [`> ⛔ ${frase}`, ''] };
}

function righeDellaDomanda(evento, contesto) {
  const domande = Array.isArray(evento.questions) ? evento.questions.filter((d) => d && typeof d.question === 'string') : [];
  if (!domande.length) return null;
  (contesto.domande ??= new Map()).set(evento.requestId, domande);
  const righe = [`**❓ ${t('trascritto.domanda')}**`, ''];
  for (const d of domande) {
    righe.push(prosa(d.question));
    for (const o of Array.isArray(d.options) ? d.options : []) {
      const etichetta = typeof o === 'string' ? o : o?.label;
      if (typeof etichetta === 'string' && etichetta.trim()) righe.push(`- ${prosa(etichetta)}`);
    }
    righe.push('');
  }
  return { righe };
}

function righeDellaRisposta(evento, contesto) {
  const domande = contesto.domande?.get(evento.requestId) ?? [];
  const risposte = evento.answers && typeof evento.answers === 'object' ? Object.entries(evento.answers) : [];
  if (evento.status !== 'answered' || !risposte.length) return { righe: [`_${t('trascritto.domandaChiusa')}_`, ''] };
  const righe = [`**${t('trascritto.risposta')}**`, ''];
  for (const [id, valore] of risposte) {
    const testo = prosa(Array.isArray(valore) ? valore.join(', ') : valore);
    const domanda = domande.find((d) => d.id === id)?.question;
    righe.push(domanda ? `- ${prosa(domanda)} → ${testo}` : `- ${testo}`);
  }
  return { righe: [...righe, ''] };
}

/** Un comando in sottofondo finito: una riga, col comando coperto quando c è. */
function rigaDelloSfondo(v) {
  if (!v || typeof v !== 'object' || typeof v.esito !== 'string') return null;
  const tipo = v.fermatoDallaPersona ? 'Fermato' : v.esitoIgnoto ? 'Ignoto' : v.esito === 'riuscito' ? 'Riuscito' : v.esito === 'fallito' ? 'Fallito' : 'Terminato';
  const codice = Number.isSafeInteger(v.codice) ? ` (${t('trascritto.codice', { codice: v.codice })})` : '';
  const comando = comandoCoperto(v.comando);
  return { righe: [`_${t(`trascritto.sfondo${tipo}`)}${comando ? `: ${spanDiCodice(comando)}` : codice}._`, ''] };
}

export function trascriviEventoDellaCorsa(evento, contesto) {
  if (!evento || typeof evento !== 'object' || !contesto) return null;
  switch (evento.type) {
    case 'RunRedirectRequested': contesto.reindirizzamentoAperto = true; return { omesso: true }; // la riga vera è quella applicata
    case 'RunRedirectApplied': return { righe: [`**↪ ${t('trascritto.reindirizzamento')}:**`, '', prosa(evento.testo), ''] };
    case 'RunRedirectCancelled': contesto.reindirizzamentoAperto = false; return { righe: [`_${t('trascritto.reindirizzamentoAnnullato')}_`, ''] };
    case 'RunRedirectFailed': contesto.reindirizzamentoAperto = false; return { righe: [`_${t('trascritto.reindirizzamentoFallito')}_`, ''] };
    case 'RunError': return evento.code === 'fermato' ? rigaDellaFermata(evento, contesto) : null;
    case 'UserQuestionRequested': return righeDellaDomanda(evento, contesto);
    case 'UserQuestionResolved': return righeDellaRisposta(evento, contesto);
    case 'CUSTOM':
      if (EVENTI_DELLA_CORSA_OMESSI.includes(evento.name)) return { omesso: true };
      return evento.name === 'talos.processo-sfondo' ? rigaDelloSfondo(evento.value) : null;
    default: return null;
  }
}
