// @ts-check
/*
 * EV-1, lotto C: il registro dei luoghi, unico e APERTO (architettura, cap. 4). TALOS registra le sue parti nello stesso modo in cui una
 * creazione registra le sue: «every surface in the window — panes, routes, sidebar nav, status-bar items, palette entries, keybinds,
 * themes — registers into one central registry. Core registers its surfaces exactly the way a plugin does»
 * (`hermes-agent-2026-12-02/website/docs/developer-guide/desktop-plugin-sdk.md:9-12`). Nessun tetto di quantità.
 * - le 18 viste di oggi (`frontend/src/domain/navigation.ts:11-14`, `VIEW_BY_DESTINATION`) entrano come `talos:voce/<destinazione>`;
 * - le regioni che TALOS disegna (barra, pannelli, compositore, menu, palette, avvisi, carte vere, segni, indicatori di sicurezza);
 * - `creazione:<id>/<superficie>`: le registra solo la creazione stessa;
 * - `libero`: sempre valido (il posto delle forme che la persona inventa);
 * - fuori dal registro, perché lì nessuna creazione gira: `talos:modo-sicuro` e `talos:prima-accensione` (la strada del ritorno, D3).
 * Le difese stanno sui gesti e sulle carte, non sull'aspetto: sulle carte vere e sul segno si cambia solo la disposizione (posto e misura);
 * uno stile, un rivestimento o un `nascondi` lì è `selettoreVersoDifese`. Gli indicatori di sicurezza si spostano e si ridisegnano, e si
 * nascondono solo con un `nascondi` dichiarato (che la carta «Attiva» elenca).
 */
import { OPERAZIONI_DEI_RITOCCHI } from './schema.mjs';

export const VOCI_DI_TALOS = Object.freeze(['home', 'chat', 'vuota', 'terminale', 'browser', 'review', 'capability', 'board', 'memoria', 'attivita', 'note', 'progetti',
  'impostazioni', 'doctor', 'libreria', 'ricerca', 'officina', 'automazioni']);
export const REGIONI_DI_TALOS = Object.freeze(['talos:finestra', 'talos:barra', 'talos:barra-del-titolo', 'talos:barra-di-stato', 'talos:pannello-destro', 'talos:home',
  'talos:compositore', 'talos:messaggi', 'talos:palette', 'talos:menu/contestuale', 'talos:menu/altro', 'talos:menu/app', 'talos:menu/vassoio', 'talos:notifiche',
  'talos:avvisi', 'talos:impostazioni', 'talos:tema', 'talos:scorciatoie', 'talos:sessioni', 'talos:carte', 'talos:segno', 'talos:indicatori']);
export const LUOGHI_FUORI_DAL_REGISTRO = Object.freeze(['talos:modo-sicuro', 'talos:prima-accensione']);
/** Le difese: sul posto e sulla misura si decide, sull'aspetto no. */
const DIFESE = Object.freeze({ 'talos:carte': ['disposizione', 'sposta'], 'talos:segno': ['disposizione', 'sposta'] });
const TIPI_DI_POSTO = new Set(['voce', 'pagina', 'pannello', 'impostazioni', 'chat', 'comando', 'home', 'barra-del-titolo', 'barra-di-stato', 'finestra', 'regione',
  'libero']);
const LUOGO = /^(?:talos:[a-z][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*|creazione:crz_[0-9A-Za-z]{6,40}\/[A-Za-z_][A-Za-z0-9_]{0,63}|libero)$/u;

/** Un registro nuovo, con le parti di TALOS già dentro. */
export function creaRegistroDeiLuoghi() {
  /** @type {Map<string, { di: string }>} */
  const luoghi = new Map();
  const fuori = new Set(LUOGHI_FUORI_DAL_REGISTRO);
  const registra = (id, { di } = { di: '' }) => {
    if (typeof id !== 'string' || !LUOGO.test(id) || id === 'libero' || fuori.has(id)) return { ok: false, codice: 'postoNonValido' };
    const creazione = /^creazione:(crz_[0-9A-Za-z]{6,40})\//u.exec(id)?.[1];
    if (creazione ? di !== `creazione:${creazione}` : di !== 'talos') return { ok: false, codice: 'postoNonValido' };
    luoghi.set(id, { di });
    return { ok: true };
  };
  for (const v of VOCI_DI_TALOS) registra(`talos:voce/${v}`, { di: 'talos' });
  for (const r of REGIONI_DI_TALOS) registra(r, { di: 'talos' });
  const esiste = (id) => id === 'libero' || (typeof id === 'string' && luoghi.has(id));
  const no = (codice, percorso) => ({ ok: /** @type {false} */ (false), codice, percorso });
  return Object.freeze({
    registra,
    esiste,
    /** I luoghi registrati, in ordine di registrazione. */
    elenco: () => [...luoghi.keys()],
    /** Un posto del manifesto (`schema.mjs`, `POSTO`): il tipo noto, ogni luogo nominato esistente. */
    controllaPosto(posto) {
      if (!posto || typeof posto !== 'object' || !TIPI_DI_POSTO.has(posto.tipo)) return no('postoNonValido', 'tipo');
      for (const k of ['luogo', 'dopo', 'prima']) if (posto[k] !== undefined && !esiste(posto[k])) return no('postoNonValido', k);
      return { ok: true };
    },
    /** Un ritocco del manifesto (`schema.mjs`, `RITOCCO`). */
    controllaRitocco(r) {
      if (!r || typeof r !== 'object' || !OPERAZIONI_DEI_RITOCCHI.includes(r.fa)) return no('valoreNonValido', 'fa');
      if (!esiste(r.luogo) || r.luogo === 'libero') return no('postoNonValido', 'luogo');
      for (const k of ['dopo', 'prima']) if (r[k] !== undefined && !esiste(r[k])) return no('postoNonValido', k);
      if (Object.hasOwn(DIFESE, r.luogo) && !DIFESE[r.luogo].includes(r.fa)) return no('selettoreVersoDifese', 'fa');
      return { ok: true };
    },
  });
}
