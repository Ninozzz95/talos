// @ts-check
/*
 * EV-1, lotto C: il cancello a strati di una superficie (architettura, cap. 3, «La validazione»). Strati 1-7; l'8 (prova di disegno con
 * axe-core e la prova di visibilità) va con lo schermo, il 9 coi gradini L1-L3.
 *  1 sintassi (`lettore.mjs`) · 2 schema contro il catalogo di base e quello della persona (`compilatore.mjs`) · 3 legami e 3b provenienza
 *  (`capacita.mjs`, `provenienza.mjs`) · 4 posti e ritocchi (`luoghi.mjs`) · stili (`stili.mjs`) · 5 risorse (`troppoGrande`, dai tetti
 *  della macchina) · 6 accessibilità statica e 7 lingue: avvisi, mai rotture.
 * Gli errori al modello sono nel formato di A2UI: `code`, `surfaceId`, `path` (JSON Pointer), `message` di una frase
 * (`a2ui-2026-11-27/specification/v1_0/docs/a2ui_protocol.md:1420-1423`), col codice di TALOS e la riga del sorgente aggiunta (cap. 3,
 * «Gli errori al modello»). Uno strato rotto ferma quelli che dipendono da lui (senza documento niente provenienza); gli strati 3-4 e gli
 * stili si dicono tutti insieme, così il modello ripara in un giro solo.
 */
import { controllaCapacitaDichiarate } from './capacita.mjs';
import { CATALOGO_PERSONA_VUOTO } from './catalogo-persona.mjs';
import { compila, surfaceIdDi } from './compilatore.mjs';
import { crea } from './lettore.mjs';
import { creaRegistroDeiLuoghi } from './luoghi.mjs';
import { analizzaProvenienza } from './provenienza.mjs';
import { controllaStile } from './stili.mjs';
import { TETTI } from './tetti.mjs';

/** JSON Pointer di una chiave (RFC 6901: `~` e `/` si scrivono `~0` e `~1`). */
const puntatore = (chiave) => String(chiave).replace(/~/gu, '~0').replace(/\//gu, '~1');

const MESSAGGI = Object.freeze({
  espressioneNonAmmessa: 'This expression is outside the TALOS pages profile.',
  componenteFuoriCatalogo: 'This component is in no catalog of the creation: propose it as a new component.',
  capacitaNonDichiarata: 'This capability is missing from the manifest.',
  azioneDaDato: 'An action name is written in the source, never taken from data.',
  datoLettoVersoFuori: 'A value read from a capability never goes outside.',
  indirizzoDaDato: 'An address is never built from data read by the creation.',
  datoSegretoVersoFuori: 'A secret value has no destination.',
  postoNonValido: 'This place does not exist and cannot be created.',
  troppoGrande: 'The surface goes over a resource ceiling of this machine.',
  reteNelloStile: 'A style never loads anything from the network.',
  selettoreVersoDifese: 'A style never targets the real cards or the creation marks.',
  AUTORITA_NON_DISPONIBILE: 'This authority is outside every creation.',
});

/**
 * @param {{ sorgente: string, manifesto: { gradino?: string, posti?: any[], ritocchi?: any[], capacita?: any }, superficie: { idCreazione: string,
 *   id: string, versione: number, posto?: string, istanza?: number }, catalogoPersona?: any, registroLuoghi?: any, stili?: Record<string, string>,
 *   tetti?: Partial<typeof TETTI>, avvisiDelManifesto?: any[] }} p
 */
export function validaCreazione(p) {
  const tetti = Object.freeze({ ...TETTI, ...(p.tetti ?? {}) });
  const s = p.superficie;
  const surfaceId = surfaceIdDi({ idCreazione: s.idCreazione, superficie: s.id, versione: s.versione, posto: s.posto ?? 'pagina', istanza: s.istanza ?? 1 });
  const catalogoPersona = p.catalogoPersona ?? CATALOGO_PERSONA_VUOTO;
  const errori = [];
  const avvisi = [...(p.avvisiDelManifesto ?? [])];
  const errore = (code, path, riga, message) => errori.push({ code, surfaceId, path, message: message ?? MESSAGGI[code] ?? `Gate check ${code} failed.`, riga: riga ?? null });
  const fine = (extra = {}) => ({ ok: errori.length === 0, errori, avvisi, ...extra });

  // 1 sintassi (e 5 risorse del lettore)
  const lettore = crea({ tettoCaratteri: tetti.caratteriDiRisorsa });
  lettore.aggiungi(typeof p.sorgente === 'string' ? p.sorgente : '');
  const programma = lettore.fine();
  if (programma.stato !== 'completo') {
    const m = programma.motivo;
    errore(m.codice, `/sorgente/${m.riga}${m.codice === 'chiaveDoppia' ? `/${puntatore(m.campo)}` : ''}`, m.riga,
      m.codice === 'chiaveDoppia' ? `The key ${JSON.stringify(m.campo)} appears twice in one object: write each key once.` : undefined);
    return fine();
  }
  // 2 schema (e 5 risorse del compilatore)
  const compilato = compila(programma, { idCreazione: s.idCreazione, superficie: s.id, versione: s.versione, posto: s.posto ?? 'pagina', istanza: s.istanza ?? 1,
    catalogoPersona, tetti });
  if (!compilato.ok) {
    errore(compilato.codice, `/sorgente/${compilato.riga}${compilato.campo ? `/${compilato.campo}` : ''}`, compilato.riga);
    return fine();
  }
  const gradino = p.manifesto?.gradino ?? 'L0';
  if (gradino === 'L0' && compilato.gradini.includes('L1')) {
    errore('componenteFuoriCatalogo', '/components', null, 'A component of the free view (L1) sits in an L0 creation.');
    return fine({ compilato });
  }
  // 3 legami e 3b provenienza
  for (const e of controllaCapacitaDichiarate(p.manifesto?.capacita ?? {})) errore(e.codice, e.percorso, null, e.messaggio);
  const analisi = analizzaProvenienza(programma, { capacita: p.manifesto?.capacita ?? {}, catalogoPersona });
  for (const e of analisi.errori) errore(e.codice, e.percorso, e.riga, e.messaggio);
  for (const a of analisi.avvisi) avvisi.push(a);
  // 4 posti e ritocchi
  const registro = p.registroLuoghi ?? creaRegistroDeiLuoghi();
  registro.registra(`creazione:${s.idCreazione}/${s.id}`, { di: `creazione:${s.idCreazione}` });
  (p.manifesto?.posti ?? []).forEach((posto, i) => {
    const r = registro.controllaPosto(posto);
    if (!r.ok) errore(r.codice, `/posti/${i}/${r.percorso}`, null);
  });
  (p.manifesto?.ritocchi ?? []).forEach((ritocco, i) => {
    const r = registro.controllaRitocco(ritocco);
    if (!r.ok) { errore(r.codice, `/ritocchi/${i}/${r.percorso}`, null); return; }
    if (ritocco.fa === 'stile' && ritocco.stile !== undefined) {
      const css = p.stili?.[ritocco.stile];
      if (typeof css !== 'string') { errore('campoMancante', `/ritocchi/${i}/stile`, null, 'The style of this touch-up is missing.'); return; }
      const st = controllaStile(css);
      if (!st.ok) errore(st.codice, `/ritocchi/${i}/stile/${st.posizione}`, null);
    }
  });
  // stili dei componenti della persona usati
  for (const c of compilato.componentiDellaPersona) {
    const def = catalogoPersona.cerca(c.nome);
    if (typeof def?.stile !== 'string') continue;
    const st = controllaStile(def.stile);
    if (!st.ok) errore(st.codice, `/componentiDellaPersona/${c.nome}/stile/${st.posizione}`, null);
  }
  // 6 accessibilità statica (avvisi)
  for (const a of compilato.avvisi) avvisi.push(a);
  for (const c of compilato.documento.createSurface.components) {
    if (c.component === 'Immagine' && c.alternativo === undefined) avvisi.push({ codice: 'alternativoCompletato', percorso: c.id });
  }
  return fine({ compilato, analisi });
}
