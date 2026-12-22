import { t, tn, linguaCorrenteDiT } from './lingua.js';
import { nomeDiRipiegoAttrezzo, nomeUmanoAttrezzo } from './nomi-attrezzi.js';
import { bloccoDegliArgomenti, bloccoDelTestoProposto, testoInerte } from './carta-dal-testo.js';
import { oscuraFormeDiSegreto, oscuraPerStruttura } from '../condivisi/forme-di-segreto.mjs';

const equivalenti = new Map([
  ['Read', 'leggi'], ['Write', 'scrivi'], ['Edit', 'file_edit'], ['MultiEdit', 'file_edit'], ['NotebookEdit', 'file_edit'], ['Bash', 'shell'], ['PowerShell', 'shell'],
  ['Grep', 'cerca'], ['Glob', 'cerca'], ['WebSearch', 'web_search'], ['WebFetch', 'naviga'],
]);

export function nomeStrumentoEsterno(nome) {
  return nomeUmanoAttrezzo(equivalenti.get(nome));
}

/** Il nome da mostrare per uno strumento senza una carta sua: quello di casa se c'è, sennò le parole del nome («TodoWrite» → «Todo Write»). */
export function nomeLeggibileEsterno(nome) {
  return nomeStrumentoEsterno(nome) || nomeDiRipiegoAttrezzo(nome).replace(/(?<=[a-z0-9])(?=[A-Z])/gu, ' ');
}

const pieno = (v) => typeof v === 'string' && v.trim() !== '';
/* In testa alla carta e nel blocco del codice: le forme di segreto coperte e gli invisibili scritti (`\u202e`), come le righe; la barra di
   un percorso di Windows resta una. */
const visibile = (v) => testoInerte(oscuraFormeDiSegreto(v), { json: true });
const oggetto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const modifica = (m) => ({ testoDelModello: 'modifica', contenutoPrima: m.old_string, contenutoProposto: m.new_string, ...(m.replace_all === true ? { tutte: true } : {}) });
const modificaChiara = (m, chiavi) => oggetto(m) && typeof m.old_string === 'string' && typeof m.new_string === 'string'
  && Object.keys(m).every((k) => chiavi.includes(k)) && (m.replace_all === undefined || typeof m.replace_all === 'boolean');

/**
 * La richiesta di permesso dell'Agente sul PC letta come le carte della chat: lo stesso `tipo` e gli stessi campi di `scrivi`,
 * `file_edit`, `leggi` e `shell`, così la pagina usa le stesse parole e gli stessi pezzi. Ricerche e rete non hanno una carta loro in
 * chat: restano `abbonamento`, col bersaglio in testa. Ogni argomento che il pezzo principale non mostra finisce in `argomenti` (le righe
 * voce/valore). Una forma che non si riconosce non si indovina: `grezzo`, tutto il JSON, per «Dettagli tecnici».
 */
export function vistaDelPermessoEsterno(azione) {
  const nome = typeof azione?.nome === 'string' ? azione.nome : '';
  const dettaglio = typeof azione?.dettaglio === 'string' ? azione.dettaglio : '';
  let a = null;
  try { a = JSON.parse(dettaglio); } catch { a = null; }
  const generica = { tipo: 'abbonamento', badge: 'permesso', bersaglio: nomeLeggibileEsterno(nome), codice: '', proposte: [], argomenti: null,
    grezzo: a === null ? dettaglio : JSON.stringify(oscuraPerStruttura(a), null, 2) };
  if (!oggetto(a)) return generica;
  const resto = (...tolte) => {
    const voci = Object.entries(a).filter(([k]) => !tolte.includes(k));
    return voci.length ? Object.fromEntries(voci) : null;
  };
  const diCasa = (tipo, campo, valore, proposte, tolte) => ({ tipo, [campo]: visibile(valore), bersaglio: visibile(valore), proposte, argomenti: resto(...tolte), grezzo: '' });
  const conBersaglio = (badge, chiave) => ({ tipo: 'abbonamento', badge, bersaglio: visibile(a[chiave]), codice: visibile(a[chiave]), proposte: [], argomenti: resto(chiave), grezzo: '' });
  switch (nome) {
    case 'Write':
      if (!pieno(a.file_path) || typeof a.content !== 'string') return generica;
      return diCasa('scrivi', 'percorso', a.file_path, [{ testoDelModello: 'sostituisce', contenutoProposto: a.content }], ['file_path', 'content']);
    case 'Edit':
      if (!pieno(a.file_path) || typeof a.old_string !== 'string' || typeof a.new_string !== 'string') return generica;
      return diCasa('file_edit', 'percorso', a.file_path, [modifica(a)], ['file_path', 'old_string', 'new_string', ...(typeof a.replace_all === 'boolean' ? ['replace_all'] : [])]);
    case 'MultiEdit':
      if (!pieno(a.file_path) || !Array.isArray(a.edits) || !a.edits.length || !a.edits.every((m) => modificaChiara(m, ['old_string', 'new_string', 'replace_all']))) return generica;
      return diCasa('file_edit', 'percorso', a.file_path, a.edits.map(modifica), ['file_path', 'edits']);
    case 'NotebookEdit':
      return pieno(a.notebook_path) ? diCasa('file_edit', 'percorso', a.notebook_path, [], ['notebook_path']) : generica;
    case 'Read':
      return pieno(a.file_path) ? diCasa('leggi', 'percorso', a.file_path, [], ['file_path']) : generica;
    case 'Bash': case 'PowerShell': // D4: comando nel blocco del codice, descrizione in riga, come la carta della shell di TALOS
      return pieno(a.command) ? diCasa('shell', 'comando', a.command, [], ['command']) : generica;
    case 'Glob': case 'Grep':
      return pieno(a.pattern) ? conBersaglio('cerca', 'pattern') : generica;
    case 'WebSearch':
      return pieno(a.query) ? conBersaglio('cerca', 'query') : generica;
    case 'WebFetch':
      return pieno(a.url) ? conBersaglio('permesso', 'url') : generica;
    default:
      return generica;
  }
}

/**
 * I pezzi sotto la frase della carta, gli stessi delle carte della chat: il testo proposto (`bloccoDelTestoProposto`, uno per modifica),
 * poi gli altri argomenti in righe (`bloccoDegliArgomenti`), coi segreti coperti dalle maschere di quei pezzi. Per una forma non
 * riconosciuta, il JSON intero dentro «Dettagli tecnici»: aperto, perché è ciò che si sta per consentire, e richiudibile.
 */
export function blocchiDelPermessoEsterno(doc, vista) {
  const blocchi = (vista?.proposte ?? []).map((p) => bloccoDelTestoProposto(doc, p)).filter(Boolean);
  if (vista?.argomenti) {
    const righe = bloccoDegliArgomenti(doc, { argomenti: vista.argomenti }, { tutti: true, etichetta: 'chat.approval.toolArguments' });
    if (righe) blocchi.push(righe);
  }
  if (vista?.grezzo) {
    const blocco = doc.createElement('div');
    blocco.className = 'talos-diff-chat';
    blocco.dataset.dettaglioEsterno = '';
    const dettagli = doc.createElement('details');
    dettagli.open = true;
    const titolo = doc.createElement('summary');
    titolo.textContent = t('app.activity.technicalDetails');
    const codice = doc.createElement('pre');
    codice.className = 'talos-approval__codice';
    codice.tabIndex = 0;
    codice.textContent = testoInerte(oscuraFormeDiSegreto(vista.grezzo), { json: true });
    dettagli.append(titolo, codice);
    blocco.append(dettagli);
    blocchi.push(blocco);
  }
  return blocchi;
}

export function indicazioneAccesso(accesso) {
  switch (accesso) {
    case 'api': return t('modelli.abbonamento.api');
    case 'bearer': return t('modelli.abbonamento.bearer');
    case 'oauth': return t('modelli.abbonamento.oauth');
    case 'profilo': return t('modelli.abbonamento.profilo');
    case 'bedrock': return t('modelli.abbonamento.fornitore', { nome: 'Amazon Bedrock' });
    case 'vertex': return t('modelli.abbonamento.fornitore', { nome: 'Google Vertex AI' });
    case 'foundry': return t('modelli.abbonamento.fornitore', { nome: 'Microsoft Foundry' });
    case 'cloud': return t('modelli.abbonamento.cloud');
    default: return '';
  }
}

// Nota del selettore: accesso, guida e, cura 029 privacy (c), niente dati d'uso né segnalazioni d'errore verso Anthropic.
export function notaAbbonamento(accesso = '') {
  return [accesso, t('modelli.abbonamento.accesso'), t('modelli.abbonamento.riservatezza')].filter(Boolean).join(' ');
}

// Cura 029, riga 308, D8: claude riceve solo testo (il ponte rifiuta le immagini con ESTERNO_CONTESTO). Con questo modello un'immagine
// allegata si dice SUBITO, sotto gli allegati, e l'invio resta fermo finché c'è. `allegati` è l'elenco del compositore o già il «c'è».
export const MODELLO_AGENTE_SUL_PC = 'esterno:abbonamento-claude';
export function avvisoImmaginiEsterno(modello, allegati) {
  const conImmagini = allegati === true || (Array.isArray(allegati) && allegati.some(a => a?.tipo === 'immagine'));
  return modello === MODELLO_AGENTE_SUL_PC && conImmagini ? t('modelli.abbonamento.immagini') : '';
}

// Testo anche al rientro nella chat. Nessuna previsione di spesa o quota se manca il dato.
/** Cura 029, D1: il motivo della carta. Una scrittura fuori dalla cartella (solo nei livelli che lo lasciano chiedere) va per prima, col percorso intero. */
export function motivoDelPermessoEsterno(azione) {
  const percorso = azione?.fuoriDalProgetto?.percorso;
  // Giro 2 (rev. c95bfecb5, M1): senza percorso il lettore non sa dove scrive; la carta lo dice, mai come se fosse sicuro.
  // Giro 3: senza percorso, il motivo noto (registro e avvio automatico, dati fuori dal PC, script del progetto) ha il suo testo.
  const motivo = { sistema: 'fuoriSistema', rete: 'fuoriRete', script: 'fuoriScript', eleva: 'fuoriEleva', git: 'fuoriGit' }[azione?.fuoriDalProgetto?.motivo];
  const fuori = !azione?.fuoriDalProgetto ? '' : typeof percorso === 'string' && percorso
    ? t('modelli.abbonamento.fuoriCarta', { percorso }) : t(`modelli.abbonamento.${Object.hasOwn({ fuoriSistema: 1, fuoriRete: 1, fuoriScript: 1, fuoriEleva: 1, fuoriGit: 1 }, motivo) ? motivo : 'fuoriIgnoto'}`);
  return [fuori, t('modelli.abbonamento.unaVolta')].filter(Boolean).join(' ');
}

// D2: col tuo abbonamento nessuna cifra in denaro, nemmeno da un evento salvato prima della cura con costoUsd.
export function rigaAbbonamento({ fase, codice, limite, accesso, percorso, uso } = {}) {
  if (fase === 'sessione') return '';
  if (fase === 'fuori') return t('modelli.abbonamento.fuori', { percorso: typeof percorso === 'string' && percorso ? percorso : '?' });
  if (fase === 'login' || codice === 'ESTERNO_LOGIN') return t('modelli.abbonamento.login');
  if (fase === 'errore') {
    switch (codice) {
      case 'ESTERNO_ASSENTE': return t('modelli.abbonamento.installa');
      case 'ESTERNO_CONTESTO': return t('modelli.abbonamento.contesto');
      case 'ESTERNO_SPENTO': return t('modelli.abbonamento.spento');
      case 'ESTERNO_PROTOCOLLO': return t('modelli.abbonamento.protocollo');
      case 'ESTERNO_TIMEOUT': return t('modelli.abbonamento.tempo');
      case 'ESTERNO_LIMITE': return t('modelli.abbonamento.limite');
      default: return t('modelli.abbonamento.errore');
    }
  }
  const lingua = linguaCorrenteDiT() === 'en' ? 'en-US' : 'it-IT';
  const parti = [fase === 'fine' ? t('modelli.abbonamento.fine') : t('modelli.abbonamento.esegue')];
  const indicazione = indicazioneAccesso(accesso);
  if (indicazione) parti.push(indicazione);
  // D2 (giudice v3999): l'utilizzo del giro in token e giri, mai una cifra in denaro.
  if (fase === 'fine' && Number.isSafeInteger(uso?.token) && uso.token >= 0) {
    parti.push(t('modelli.abbonamento.token', { token: new Intl.NumberFormat(lingua).format(uso.token) }));
    if (Number.isSafeInteger(uso.giri) && uso.giri > 0) parti.push(tn('modelli.abbonamento.giriOne', 'modelli.abbonamento.giriMany', uso.giri));
  }
  if (limite) {
    parti.push(limite.status === 'rejected' ? t('modelli.abbonamento.limite')
      : limite.status === 'allowed_warning' ? t('modelli.abbonamento.avviso') : t('modelli.abbonamento.uso'));
    if (limite.rateLimitType === 'five_hour') parti.push(t('modelli.abbonamento.ore'));
    if (limite.rateLimitType?.startsWith('seven_day')) {
      const modello = limite.rateLimitType === 'seven_day_opus' ? ' Opus' : limite.rateLimitType === 'seven_day_sonnet' ? ' Sonnet' : '';
      parti.push(t('modelli.abbonamento.giorni') + modello);
    }
    if (limite.rateLimitType === 'overage') parti.push(t('modelli.abbonamento.extra'));
    if (Number.isFinite(limite.utilization)) parti.push(new Intl.NumberFormat(lingua, { style: 'percent', maximumFractionDigits: 2 }).format(limite.utilization));
    if (Number.isFinite(limite.resetsAt)) parti.push(t('modelli.abbonamento.ripristino', {
      data: new Date(limite.resetsAt * 1000).toLocaleString(lingua, { dateStyle: 'short', timeStyle: 'short' }),
    }));
    if (limite.overageStatus) {
      parti.push(limite.overageStatus === 'allowed' ? t('modelli.abbonamento.extraAttivo')
        : limite.overageStatus === 'allowed_warning' ? t('modelli.abbonamento.extraAvviso') : t('modelli.abbonamento.extraEsaurito'));
      if (Number.isFinite(limite.overageResetsAt)) parti.push(t('modelli.abbonamento.ripristino', {
        data: new Date(limite.overageResetsAt * 1000).toLocaleString(lingua, { dateStyle: 'short', timeStyle: 'short' }),
      }));
    }
  }
  return parti.join(' · ');
}
